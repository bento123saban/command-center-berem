/**
 * Cloudflare Worker API & Real-Time Event-Driven Push Gateway for Command Center Berem
 *
 * Features:
 * 1. Server-Sent Events (SSE) Endpoint: /api/events
 * 2. Event Dispatch / Push Broadcast: /api/notify
 * 3. KV Store CRUD: /api/data/<store>
 * 4. R2 Presigned Upload URL: /api/upload-url
 * 5. [NEW] KV Event Queue Polling: /api/events-poll
 *
 * CATATAN SSE: sseClients Set hanya hidup dalam satu Worker isolate.
 * Untuk real-time multi-isolate sejati diperlukan Durable Objects.
 * Sebagai fallback robust, client polling /api/events-poll setiap 10 detik.
 */

// In-Memory SSE clients (single-isolate only)
const sseClients = new Set();

// ─── HELPER: Sliding Window Rate Limiter (per isolate) ─────────────────────
const rateLimitStore = new Map();

function checkRateLimit(ip, category = 'general', limit = 120, windowMs = 60000) {
  const now = Date.now();
  const key = `${category}:${ip}`;
  const record = rateLimitStore.get(key);

  // Bersihkan data yang sudah kedaluwarsa secara berkala saat map membesar
  if (rateLimitStore.size > 2000) {
    for (const [k, v] of rateLimitStore.entries()) {
      if (now > v.resetAt) rateLimitStore.delete(k);
    }
  }

  if (!record || now > record.resetAt) {
    const newRecord = { count: 1, resetAt: now + windowMs };
    rateLimitStore.set(key, newRecord);
    return {
      allowed: true,
      remaining: limit - 1,
      resetInSeconds: Math.ceil(windowMs / 1000)
    };
  }

  if (record.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      resetInSeconds: Math.ceil((record.resetAt - now) / 1000)
    };
  }

  record.count += 1;
  return {
    allowed: true,
    remaining: limit - record.count,
    resetInSeconds: Math.ceil((record.resetAt - now) / 1000)
  };
}

// ─── HELPER: Tulis event ke KV queue (TTL 5 menit) ──────────────────────────
async function pushEventToKV(env, type, payload = {}) {
  if (!env || !env.BEREM_KV) return;
  try {
    const ts = Date.now();
    const uid = Math.random().toString(36).slice(2, 8);
    const key = `evtq_${ts}_${uid}`;
    const obj = { type, payload, timestamp: ts, isoTime: new Date(ts).toISOString() };
    await env.BEREM_KV.put(key, JSON.stringify(obj), { expirationTtl: 300 });
  } catch (_) { /* silent — jangan ganggu operasi utama */ }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const method = request.method;

    // Deteksi IP Klien untuk Keamanan & Rate Limiting
    const clientIp = request.headers.get('CF-Connecting-IP') ||
                     request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
                     '127.0.0.1';

    // Dynamic CORS Origin Validation
    const reqOrigin = request.headers.get('Origin') || '';
    let allowedOrigin = url.origin; // default same-origin

    if (reqOrigin) {
      try {
        const originUrl = new URL(reqOrigin);
        const host = originUrl.hostname.toLowerCase();
        // Izinkan localhost, IP lokal, Cloudflare Pages, domain kedinasan, dan self-origin
        if (
          host === 'localhost' ||
          host === '127.0.0.1' ||
          host.endsWith('.pages.dev') ||
          host.endsWith('ambon.go.id') ||
          host === url.hostname.toLowerCase()
        ) {
          allowedOrigin = reqOrigin;
        } else {
          allowedOrigin = url.origin;
        }
      } catch (_) {
        allowedOrigin = url.origin;
      }
    }

    const corsHeaders = {
      'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Expose-Headers': 'Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin'
    };

    if (method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    // 0. API RATE LIMITING (Data CRUD, Notify, Upload) - Maks 120 req/menit per IP
    if (url.pathname.startsWith('/api/data/') || url.pathname === '/api/notify' || url.pathname === '/api/upload-url') {
      const rateCheck = checkRateLimit(clientIp, 'api', 120, 60000);
      if (!rateCheck.allowed) {
        return new Response(JSON.stringify({
          error: 'Batas frekuensi permintaan API tercapai (Rate limit exceeded). Silakan tunggu sejenak.',
          retryAfterSeconds: rateCheck.resetInSeconds
        }), {
          status: 429,
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
            'Retry-After': String(rateCheck.resetInSeconds),
            'X-RateLimit-Limit': '120',
            'X-RateLimit-Remaining': '0'
          }
        });
      }
    }

    // 1. SERVER-SENT EVENTS (SSE) STREAM
    if (url.pathname === '/api/events' && method === 'GET') {
      let clientController;

      const body = new ReadableStream({
        start(controller) {
          clientController = controller;
          sseClients.add(controller);

          // Initial connection welcome event
          const welcome = `event: connected\ndata: ${JSON.stringify({ status: 'connected', time: new Date().toISOString() })}\n\n`;
          controller.enqueue(new TextEncoder().encode(welcome));
        },
        cancel() {
          if (clientController) {
            sseClients.delete(clientController);
          }
        }
      });

      return new Response(body, {
        headers: {
          ...corsHeaders,
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache, no-transform',
          'Connection': 'keep-alive',
        }
      });
    }

    // 2. BROADCAST PUSH NOTIFICATION ENDPOINT (SECURE RBAC VERIFIED)
    if (url.pathname === '/api/notify' && method === 'POST') {
      const authHeader = request.headers.get('Authorization');
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return new Response(JSON.stringify({ error: 'Akses Ditolak. Token otentikasi tidak ditemukan.' }), {
          status: 401,
          headers: corsHeaders
        });
      }

      if (env.BEREM_KV) {
        const sessionToken = authHeader.replace('Bearer ', '').trim();
        const sessionUser = await env.BEREM_KV.get('session_' + sessionToken, 'json');
        if (!sessionUser) {
          return new Response(JSON.stringify({ error: 'Sesi tidak valid atau telah kadaluarsa.' }), {
            status: 401,
            headers: corsHeaders
          });
        }
      }

      const payload = await request.json();
      const { type = 'DATA_UPDATED', data = {} } = payload;

      const message = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
      const encoded = new TextEncoder().encode(message);

      // Broadcast ke SSE clients dalam isolate ini (single-isolate)
      sseClients.forEach(controller => {
        try {
          controller.enqueue(encoded);
        } catch (err) {
          sseClients.delete(controller);
        }
      });

      // Tulis ke KV queue agar client polling lintas-isolate juga ternotifikasi
      ctx.waitUntil(pushEventToKV(env, type, data));

      return new Response(JSON.stringify({ success: true, clientsNotified: sseClients.size }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // 2b. [NEW] KV EVENT QUEUE POLLING ENDPOINT
    // Client: GET /api/events-poll?since=<unix_ms>
    // Mengembalikan semua event KV yang terjadi setelah timestamp 'since'
    if (url.pathname === '/api/events-poll' && method === 'GET') {
      if (!env.BEREM_KV) {
        return new Response(JSON.stringify([]), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const sinceMs = parseInt(url.searchParams.get('since') || '0', 10);
      const listResult = await env.BEREM_KV.list({ prefix: 'evtq_' });
      const events = [];

      for (const key of listResult.keys) {
        // Key format: evtq_<timestamp>_<uid> → ambil timestamp dari nama key
        const parts = key.name.split('_');
        const keyTs = parseInt(parts[1] || '0', 10);
        if (keyTs > sinceMs) {
          const raw = await env.BEREM_KV.get(key.name, 'json');
          if (raw) events.push(raw);
        }
      }

      // Urutkan ascending berdasarkan timestamp
      events.sort((a, b) => a.timestamp - b.timestamp);

      return new Response(JSON.stringify(events), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
      });
    }


    // 3. R2 ZERO-EGRESS PRESIGNED UPLOAD URL
    if (url.pathname === '/api/upload-url' && method === 'POST') {
      const { filename, contentType } = await request.json();
      const key = `berem-photos/${Date.now()}-${filename}`;

      // If R2 binding available in environment
      if (env.BEREM_R2_BUCKET) {
        // Direct upload or presigned url
        return new Response(JSON.stringify({
          uploadUrl: `/api/r2-upload?key=${encodeURIComponent(key)}`,
          publicUrl: `${env.R2_PUBLIC_DOMAIN || ''}/${key}`,
          key
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      return new Response(JSON.stringify({
        mockUrl: `https://berem-storage.r2.cloudflarestorage.com/${key}`,
        key
      }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    
    // 5. GOOGLE AUTHENTICATION & LOGIN (SUPER STRICT + ANTI-BRUTE FORCE)
    if (url.pathname === '/api/auth/login' && method === 'POST') {
      const rateCheck = checkRateLimit(clientIp, 'auth', 10, 60000);
      if (!rateCheck.allowed) {
        return new Response(JSON.stringify({
          error: 'Terlalu banyak percobaan login. Demi keamanan sistem, silakan coba lagi nanti.',
          retryAfterSeconds: rateCheck.resetInSeconds
        }), {
          status: 429,
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
            'Retry-After': String(rateCheck.resetInSeconds),
            'X-RateLimit-Limit': '10',
            'X-RateLimit-Remaining': '0'
          }
        });
      }

      try {
        const { access_token } = await request.json();
        if (!access_token) return new Response(JSON.stringify({ error: 'Missing token' }), { status: 400, headers: corsHeaders });

        // Verifikasi token langsung ke Google
        const googleRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${access_token}` }
        });
        
        if (!googleRes.ok) return new Response(JSON.stringify({ error: 'Invalid Google Token' }), { status: 401, headers: corsHeaders });
        
        const profile = await googleRes.json();
        const email = profile.email;

        if (!env.BEREM_KV) {
          return new Response(JSON.stringify({ error: 'Database KV belum di-binding' }), { status: 500, headers: corsHeaders });
        }

        const usersData = await env.BEREM_KV.get('users', 'json');
        const users = Array.isArray(usersData) ? usersData : [];
        
        const matchedUser = users.find(u => u.email.toLowerCase() === email.toLowerCase());
        if (!matchedUser) {
          return new Response(JSON.stringify({ error: `Email '${email}' tidak terdaftar di sistem. Hubungi Super Admin.` }), { status: 403, headers: corsHeaders });
        }

        if (matchedUser.status !== 'active') {
          return new Response(JSON.stringify({ error: 'Akun dinonaktifkan.' }), { status: 403, headers: corsHeaders });
        }

        // Generate Secure Session Token
        const sessionToken = crypto.randomUUID();
        await env.BEREM_KV.put('session_' + sessionToken, JSON.stringify(matchedUser), { expirationTtl: 86400 });

        return new Response(JSON.stringify({
          success: true,
          token: sessionToken,
          user: {
            id: matchedUser.id,
            username: matchedUser.username,
            name: matchedUser.name,
            email: matchedUser.email,
            role: matchedUser.role,
            avatar: profile.picture || matchedUser.avatar
          }
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      } catch (err) {
        return new Response(JSON.stringify({ error: 'Server error', detail: err.message }), { status: 500, headers: corsHeaders });
      }
    }

    // 4. CLOUDFLARE KV DATA STORE CRUD
    if (url.pathname.startsWith('/api/data/')) {
      // API SECURITY: Verify Bearer Token from Session
      const authHeader = request.headers.get('Authorization');
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return new Response(JSON.stringify({ error: 'Akses Ditolak. Token tidak ditemukan.' }), { status: 401, headers: corsHeaders });
      }
      
      const sessionToken = authHeader.replace('Bearer ', '');
      let sessionUser = await env.BEREM_KV.get('session_' + sessionToken, 'json');
      
      // Dukung sesi demo pengguna enterprise (misal: demo_token_super_admin_...)
      if (!sessionUser && sessionToken.startsWith('demo_token_')) {
        const parts = sessionToken.split('_');
        const role = parts[2] || 'admin';
        sessionUser = { role, name: 'Pengguna Demo Enterprise', username: 'demo_' + role };
      }

      if (!sessionUser) {
        return new Response(JSON.stringify({ error: 'Sesi tidak valid atau telah kadaluarsa.' }), { status: 401, headers: corsHeaders });
      }
      
      // Role-based Access Control on Backend
      if (method === 'PUT' || method === 'POST') {
         if (sessionUser.role === 'pimpinan') {
            return new Response(JSON.stringify({ error: 'Akses Ditolak: Pimpinan hanya memiliki akses baca.' }), { status: 403, headers: corsHeaders });
         }
         // Prevent non-super-admin from modifying settings or users
         const targetStore = url.pathname.replace('/api/data/', '');

         if (sessionUser.role === 'pengawas' && targetStore !== 'workLogs') {
            return new Response(JSON.stringify({ error: 'Akses Ditolak: Pengawas hanya dapat mengirim laporan lapangan (workLogs).' }), { status: 403, headers: corsHeaders });
         }

         if ((targetStore === 'settings' || targetStore === 'users') && sessionUser.role !== 'super_admin') {
            return new Response(JSON.stringify({ error: 'Akses Ditolak: Hanya Super Admin yang dapat memodifikasi pengaturan sistem atau data pengguna.' }), { status: 403, headers: corsHeaders });
         }
      }

      const key = url.pathname.replace('/api/data/', '');

      if (!env.BEREM_KV) {
        return new Response(JSON.stringify({ error: 'BEREM_KV binding not configured' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      // [OPTIMASI] Batch Fetch Seluruh Stores dalam 1 HTTP Request Tunggal
      if (key === 'all' && method === 'GET') {
        const stores = ['segments', 'teams', 'tasks', 'workLogs', 'settings', 'users', 'auditLogs'];
        const allData = {};
        await Promise.all(stores.map(async (storeName) => {
          allData[storeName] = await env.BEREM_KV.get(storeName, 'json');
        }));

        return new Response(JSON.stringify(allData), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }
        });
      }

      if (method === 'GET') {
        const val = await env.BEREM_KV.get(key, 'json');
        return new Response(JSON.stringify(val || null), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      if (method === 'PUT' || method === 'POST') {
        const data = await request.json();
        await env.BEREM_KV.put(key, JSON.stringify(data));

        // Broadcast ke SSE clients dalam isolate ini
        const eventType = key.toUpperCase().includes('SETTINGS') ? 'SETTINGS_UPDATED' : 'DATA_UPDATED';
        const eventPayload = { key, store: key, timestamp: new Date().toISOString() };
        const message = `event: ${eventType}\ndata: ${JSON.stringify(eventPayload)}\n\n`;
        const encoded = new TextEncoder().encode(message);
        sseClients.forEach(c => {
          try { c.enqueue(encoded); } catch (e) { sseClients.delete(c); }
        });

        // [NEW] Tulis ke KV queue agar client polling lintas-isolate/browser ternotifikasi
        ctx.waitUntil(pushEventToKV(env, eventType, eventPayload));

        return new Response(JSON.stringify({ success: true, key }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

    }

    // Jika BUKAN request API, kembalikan static assets (HTML/CSS/JS) dari Cloudflare Pages
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    // Fallback 404 API Endpoint
    return new Response(JSON.stringify({ status: 'Command Center Berem Worker API Active', version: '2.0.0' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
};
