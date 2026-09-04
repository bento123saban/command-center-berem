/**
 * Cloudflare Worker API & Real-Time Event-Driven Push Gateway for Command Center Berem
 * 
 * Features:
 * 1. Server-Sent Events (SSE) Endpoint: /api/events
 * 2. Event Dispatch / Push Broadcast: /api/notify
 * 3. KV Store CRUD: /api/segments, /api/tasks, /api/logs, /api/settings
 * 4. R2 Presigned Upload URL: /api/upload-url (Zero Egress photo storage)
 */

// In-Memory active SSE client stream controllers
const sseClients = new Set();

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const method = request.method;

    // CORS Headers for Cloudflare Pages cross-origin access
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };

    if (method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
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

    // 2. BROADCAST PUSH NOTIFICATION ENDPOINT
    if (url.pathname === '/api/notify' && method === 'POST') {
      const payload = await request.json();
      const { type = 'DATA_UPDATED', data = {} } = payload;

      const message = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
      const encoded = new TextEncoder().encode(message);

      // Broadcast to all active SSE streams
      sseClients.forEach(controller => {
        try {
          controller.enqueue(encoded);
        } catch (err) {
          sseClients.delete(controller);
        }
      });

      return new Response(JSON.stringify({ success: true, clientsNotified: sseClients.size }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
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

    
    // 5. GOOGLE AUTHENTICATION & LOGIN (SUPER STRICT)
    if (url.pathname === '/api/auth/login' && method === 'POST') {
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
      const sessionUser = await env.BEREM_KV.get('session_' + sessionToken, 'json');
      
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

      if (method === 'GET') {
        const val = await env.BEREM_KV.get(key, 'json');
        return new Response(JSON.stringify(val || null), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      if (method === 'PUT' || method === 'POST') {
        const data = await request.json();
        await env.BEREM_KV.put(key, JSON.stringify(data));

        // Auto-broadcast update to all SSE clients
        const eventType = key.toUpperCase().includes('SETTINGS') ? 'SETTINGS_UPDATED' : 'DATA_UPDATED';
        const message = `event: ${eventType}\ndata: ${JSON.stringify({ key, timestamp: new Date().toISOString() })}\n\n`;
        const encoded = new TextEncoder().encode(message);
        sseClients.forEach(c => {
          try { c.enqueue(encoded); } catch (e) { sseClients.delete(c); }
        });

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
