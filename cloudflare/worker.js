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
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin'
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

    // 4. CLOUDFLARE KV DATA STORE CRUD
    if (url.pathname.startsWith('/api/data/')) {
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

    // Fallback 404
    return new Response(JSON.stringify({ status: 'Command Center Berem Worker API Active', version: '2.0.0' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
};
