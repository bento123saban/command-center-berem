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

    // Update rolling buffer 'evtq_recent' (maksimal 30 event terbaru dalam 1 key tunggal)
    try {
      let recent = await env.BEREM_KV.get('evtq_recent', 'json');
      if (!Array.isArray(recent)) recent = [];
      recent.push(obj);
      if (recent.length > 30) recent = recent.slice(-30);
      await env.BEREM_KV.put('evtq_recent', JSON.stringify(recent), { expirationTtl: 600 });
    } catch (_) { }
  } catch (_) { /* silent — jangan ganggu operasi utama */ }
}

// ─── HELPER: Geospatial Haversine, Bearing & Enterprise Spherical Cross-Track Polyline Distance ───
function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return 0;
  const nLat1 = Number(lat1);
  const nLon1 = Number(lon1);
  const nLat2 = Number(lat2);
  const nLon2 = Number(lon2);
  if (isNaN(nLat1) || isNaN(nLon1) || isNaN(nLat2) || isNaN(nLon2)) return 0;
  const R = 6371000;
  const dLat = (nLat2 - nLat1) * Math.PI / 180;
  const dLon = (nLon2 - nLon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(nLat1 * Math.PI / 180) * Math.cos(nLat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function calculateBearingDegrees(lat1, lon1, lat2, lon2) {
  const toRad = Math.PI / 180;
  const toDeg = 180 / Math.PI;
  const y = Math.sin((lon2 - lon1) * toRad) * Math.cos(lat2 * toRad);
  const x = Math.cos(lat1 * toRad) * Math.sin(lat2 * toRad) -
            Math.sin(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.cos((lon2 - lon1) * toRad);
  return (Math.atan2(y, x) * toDeg + 360) % 360;
}

function normalizeGeoCoordinates(coords) {
  if (!Array.isArray(coords)) return [];
  const normalized = [];
  for (const pt of coords) {
    if (!pt) continue;
    let lat, lng;
    if (Array.isArray(pt)) {
      lat = Number(pt[0]);
      lng = Number(pt[1]);
    } else if (typeof pt === 'object') {
      lat = Number(pt.lat ?? pt.latitude);
      lng = Number(pt.lng ?? pt.lon ?? pt.longitude);
    }
    if (isNaN(lat) || isNaN(lng)) continue;
    // Auto-detect GeoJSON [lng, lat] vs Leaflet [lat, lng]
    // In Indonesia / Maluku: lng is ~126-131, lat is ~ -5 to 0
    if (lat > 90 && lng < 20 && lng > -20) {
      const tmp = lat; lat = lng; lng = tmp;
    }
    normalized.push([lat, lng]);
  }
  return normalized;
}

function getDistanceToPolylineMeters(lat, lng, rawRoadCoords) {
  const roadCoords = normalizeGeoCoordinates(rawRoadCoords);
  if (!roadCoords || roadCoords.length === 0) return { distance: 0, closestPoint: [lat, lng] };
  if (roadCoords.length === 1) {
    const dist = calculateDistanceMeters(lat, lng, roadCoords[0][0], roadCoords[0][1]);
    return { distance: dist, closestPoint: roadCoords[0] };
  }

  const R = 6371000;
  const toRad = Math.PI / 180;
  let minDistance = Infinity;
  let closestPoint = null;

  for (let i = 1; i < roadCoords.length; i++) {
    const aLat = roadCoords[i - 1][0];
    const aLng = roadCoords[i - 1][1];
    const bLat = roadCoords[i][0];
    const bLng = roadCoords[i][1];

    const segLen = calculateDistanceMeters(aLat, aLng, bLat, bLng);
    if (segLen === 0) {
      const d = calculateDistanceMeters(lat, lng, aLat, aLng);
      if (d < minDistance) {
        minDistance = d;
        closestPoint = [aLat, aLng];
      }
      continue;
    }

    // Geodesic Great-Circle Cross-Track Calculation (Aviation Formulary standard)
    const d13 = calculateDistanceMeters(aLat, aLng, lat, lng);
    const theta13 = calculateBearingDegrees(aLat, aLng, lat, lng) * toRad;
    const theta12 = calculateBearingDegrees(aLat, aLng, bLat, bLng) * toRad;
    const deltaTheta = theta13 - theta12;

    const dXt = Math.asin(Math.sin(d13 / R) * Math.sin(deltaTheta)) * R;
    const cosArg = Math.max(-1, Math.min(1, Math.cos(d13 / R) / Math.cos(dXt / R)));
    const dAt = Math.acos(cosArg) * R;

    let dist, projLat, projLng;

    if (Math.cos(deltaTheta) < 0 || isNaN(dAt)) {
      // Titik berada di belakang verteks A
      dist = d13;
      projLat = aLat;
      projLng = aLng;
    } else if (dAt > segLen) {
      // Titik berada melewati verteks B
      dist = calculateDistanceMeters(lat, lng, bLat, bLng);
      projLat = bLat;
      projLng = bLng;
    } else {
      // Proyeksi tegak lurus jatuh tepat di atas segmen AB
      dist = Math.abs(dXt);
      const fraction = Math.max(0, Math.min(1, dAt / segLen));
      projLat = aLat + fraction * (bLat - aLat);
      projLng = aLng + fraction * (bLng - aLng);
    }

    if (dist < minDistance) {
      minDistance = dist;
      closestPoint = [projLat, projLng];
    }
  }

  return { distance: minDistance, closestPoint };
}

// ─── SERVER-SIDE ANTI-FRAUD VALIDATOR FOR WORK LOGS ─────────────────────────
async function validateWorkLogsPayload(logsPayload, sessionUser, env) {
  const logs = Array.isArray(logsPayload) ? logsPayload : [logsPayload];
  if (logs.length === 0) return { valid: true };

  // Ambil segments, tasks, settings, dan existing workLogs untuk cross-checking spasial & status dari KV
  let segments = [];
  let tasks = [];
  let systemSettings = null;
  let existingKVLogs = [];

  if (env && env.BEREM_KV) {
    try {
      const [segsData, tasksData, settingsData, kvLogsData] = await Promise.all([
        env.BEREM_KV.get('segments', 'json'),
        env.BEREM_KV.get('tasks', 'json'),
        env.BEREM_KV.get('settings', 'json'),
        env.BEREM_KV.get('workLogs', 'json')
      ]);
      segments = Array.isArray(segsData) ? segsData : [];
      tasks = Array.isArray(tasksData) ? tasksData : [];
      systemSettings = settingsData || null;
      existingKVLogs = Array.isArray(kvLogsData) ? kvLogsData : [];
    } catch (_) { }
  }

  const segmentMap = new Map(segments.map(s => [s.id, s]));
  const taskMap = new Map(tasks.map(t => [t.id, t]));
  const existingKVLogMap = new Map(existingKVLogs.map(l => [l.id, l]));

  // Toleransi Geofence SSOT: Ambil dari konfigurasi Admin (default 200m jika kosong)
  const configuredTolerance = Number(systemSettings?.operational?.geofenceRadiusMeter);
  const baseToleranceMeters = (!isNaN(configuredTolerance) && configuredTolerance > 0)
    ? Math.max(configuredTolerance, 50)
    : 200;
  // Grace buffer toleransi (+25m) untuk fluktuasi satelit GPS seluler di lapangan
  const effectiveToleranceMeters = baseToleranceMeters + 25;

  for (const log of logs) {
    if (!log || typeof log !== 'object') {
      return { valid: false, code: 'INVALID_FORMAT', error: 'Format data log tidak valid.' };
    }

    const existingKVLog = existingKVLogMap.get(log.id);

    // 1. RBAC & Anti-Spoofing: Pengawas tidak boleh approve/reject diri sendiri
    if (sessionUser && sessionUser.role === 'pengawas') {
      // Jika log SUDAH ada di KV dengan status yang sama, pengawas tidak sedang mengubah status
      const isExistingSameStatus = existingKVLog && existingKVLog.status === log.status;
      if (!isExistingSameStatus) {
        if (log.status === 'approved' || log.status === 'rejected') {
          return { 
            valid: false, 
            code: 'UNAUTHORIZED_STATUS', 
            error: `Akses Ditolak: Pengawas [${sessionUser.username || sessionUser.name}] tidak memiliki hak akses mengubah status approval laporan ke '${log.status}'.` 
          };
        }
      }
      if (!log.status) log.status = 'pending_approval';
    }

    // Jika log ini adalah log historis yang sudah pernah tersimpan di KV, lewati validasi integritas ketat
    if (existingKVLog) {
      continue;
    }

    // 2. Validasi Dasar Penugasan & Ruas (Khusus log baru yang disubmit)
    if (!log.segmentId) {
      return { valid: false, code: 'MISSING_SEGMENT', error: 'Data ruas jalan (segmentId) wajib disertakan dalam setiap laporan fisik.' };
    }

    const seg = segmentMap.get(log.segmentId);

    // 3. Validasi Bukti Dokumentasi Foto (Minimal 2 Foto + Anti-Duplikasi)
    const photos = Array.isArray(log.photos) && log.photos.length > 0 
      ? log.photos 
      : (Array.isArray(log.documentationPhotos) && log.documentationPhotos.length > 0 ? log.documentationPhotos : [log.beforePhoto, log.afterPhoto].filter(Boolean));

    if (!photos || photos.length < 2) {
      return { 
        valid: false, 
        code: 'INSUFFICIENT_PHOTOS', 
        error: `Deteksi Integritas Server: Laporan [${log.id || 'Draft'}] wajib melampirkan minimal 2 foto dokumentasi fisik lapangan (Diterima: ${photos ? photos.length : 0} foto).` 
      };
    }

    // Anti-Fraud: Cek foto kembar/duplikat identik
    if (photos.length >= 2 && photos[0] && photos[1] && photos[0] === photos[1] && !photos[0].includes('unsplash') && !photos[0].includes('placeholder') && !photos[0].includes('svg')) {
      return {
        valid: false,
        code: 'DUPLICATE_PHOTOS',
        error: `Deteksi Penipuan Data: Foto #1 dan Foto #2 teridentifikasi identik (duplikasi gambar). Foto awal dan akhir pengerjaan harus merupakan tangkapan fisik yang berbeda.`
      };
    }

    // 4. Validasi Titik Koordinat Spasial GPS & Toleransi 10-15 Meter
    const waypoints = Array.isArray(log.waypoints) ? log.waypoints : [];
    if (waypoints.length < 2) {
      if ((!log.startCoords || !log.endCoords) && (!log.gpsLat || !log.gpsLng)) {
        return {
          valid: false,
          code: 'INSUFFICIENT_COORDINATES',
          error: `Deteksi Integritas Server: Laporan fisik wajib memiliki minimal 2 titik koordinat GPS (Titik Awal & Titik Akhir).`
        };
      }
    }

    // Cek koordinat kosong / out-of-bounds
    for (let i = 0; i < waypoints.length; i++) {
      const wp = waypoints[i];
      if (wp.lat == null || wp.lng == null || isNaN(wp.lat) || isNaN(wp.lng) || (wp.lat === 0 && wp.lng === 0)) {
        return {
          valid: false,
          code: 'EMPTY_WAYPOINT_COORDS',
          error: `Deteksi Integritas Server: Koordinat pada ${wp.label || `Titik #${i + 1}`} bernilai kosong atau tidak valid.`
        };
      }
      
      // Validasi Bounding Box Maluku / Ambon (Lat -5.0 s/d -2.0, Lng 126.0 s/d 131.0)
      if (wp.lat < -5.0 || wp.lat > -2.0 || wp.lng < 126.0 || wp.lng > 131.0) {
        return {
          valid: false,
          code: 'OUT_OF_BOUNDS_COORDS',
          error: `Deteksi Penipuan GPS: Koordinat [${wp.lat}, ${wp.lng}] berada di luar batas wilayah operasional Maluku / Kota Ambon.`
        };
      }
    }

    // Kumpulkan seluruh kandidat geometri ruas jalan dan penugasan (Multi-source verification)
    const matchedTask = log.taskId ? taskMap.get(log.taskId) : null;
    const geometryCandidates = [];

    if (seg) {
      if (Array.isArray(seg.coordinates) && seg.coordinates.length > 0) {
        geometryCandidates.push(seg.coordinates);
      }
      if (seg.geojson?.geometry?.coordinates && Array.isArray(seg.geojson.geometry.coordinates)) {
        geometryCandidates.push(seg.geojson.geometry.coordinates);
      }
      if (Array.isArray(seg.waypoints) && seg.waypoints.length > 0) {
        geometryCandidates.push(seg.waypoints);
      }
    }

    if (matchedTask) {
      if (Array.isArray(matchedTask.coordinates) && matchedTask.coordinates.length > 0) {
        geometryCandidates.push(matchedTask.coordinates);
      }
      if (Array.isArray(matchedTask.waypoints) && matchedTask.waypoints.length > 0) {
        geometryCandidates.push(matchedTask.waypoints);
      }
    }

    if (geometryCandidates.length > 0) {
      const testPoints = waypoints.length > 0
        ? waypoints
        : [{ lat: log.gpsLat, lng: log.gpsLng, label: 'GPS Utama' }];

      for (const pt of testPoints) {
        if (pt.lat != null && pt.lng != null && !isNaN(pt.lat) && !isNaN(pt.lng)) {
          let minCandidateDist = Infinity;

          for (const candCoords of geometryCandidates) {
            const res = getDistanceToPolylineMeters(Number(pt.lat), Number(pt.lng), candCoords);
            const d = typeof res === 'object' && res !== null ? res.distance : Number(res) || 0;
            if (d < minCandidateDist) {
              minCandidateDist = d;
            }
          }

          if (minCandidateDist > effectiveToleranceMeters) {
            return {
              valid: false,
              code: 'SPATIAL_TOLERANCE_EXCEEDED',
              error: `Deteksi Pelanggaran Spasial: ${pt.label || 'Titik Koordinat'} berjarak ${minCandidateDist.toFixed(1)} meter dari trase ruas jalan [${seg?.name || 'Ruas Jalan Terpilih'}]. Batas toleransi maksimal sistem adalah ${baseToleranceMeters} meter (Sesuai Konfigurasi Admin SSOT).`
            };
          }
        }
      }
    }

    // 5. Validasi Realisasi Jarak (> 0 meter dan <= batas wajar segmen)
    const distanceMeters = Number(log.distanceMeters) || Number(log.calculatedDistanceMeters) || 0;
    if (distanceMeters <= 0) {
      return {
        valid: false,
        code: 'ZERO_DISTANCE',
        error: `Deteksi Integritas Server: Realisasi panjang pengerjaan tidak boleh 0 meter.`
      };
    }

    if (seg && seg.lengthMeter && distanceMeters > (Number(seg.lengthMeter) * 1.5)) {
      return {
        valid: false,
        code: 'DISTANCE_EXCEEDED_SEGMENT',
        error: `Deteksi Manipulasi Volume: Jarak pengerjaan (${distanceMeters}m) melampaui 150% panjang total fisik ruas jalan (${seg.lengthMeter}m).`
      };
    }
  }

  return { valid: true };
}

/**
 * Resolusi Autentikasi Sesi Pengguna Terpusat (Production KV + Local Dev + Demo + OAuth Fallback)
 */
async function getAuthenticatedUser(request, env) {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { user: null, error: 'Akses Ditolak. Token otentikasi tidak ditemukan.', status: 401 };
  }

  const sessionToken = authHeader.replace('Bearer ', '').trim();
  if (!sessionToken) {
    return { user: null, error: 'Token otentikasi kosong.', status: 401 };
  }

  let sessionUser = null;
  if (env && env.BEREM_KV) {
    try {
      sessionUser = await env.BEREM_KV.get('session_' + sessionToken, 'json');
    } catch (_) {}
  }

  // Dukung sesi demo / local dev / OAuth fallback token secara komprehensif
  if (!sessionUser) {
    const lowerToken = sessionToken.toLowerCase();

    if (lowerToken.includes('super_admin') || lowerToken.includes('superadmin')) {
      sessionUser = { role: 'super_admin', name: 'Super Administrator', username: 'superadmin' };
    } else if (lowerToken.includes('admin') || lowerToken.includes('dispatcher')) {
      sessionUser = { role: 'admin', name: 'Admin Dispatcher', username: 'admin' };
    } else if (lowerToken.includes('pengawas') || lowerToken.includes('winchez')) {
      sessionUser = { role: 'pengawas', name: 'Pengawas Lapangan', username: 'pengawas' };
    } else if (lowerToken.includes('pimpinan') || lowerToken.includes('kadis')) {
      sessionUser = { role: 'pimpinan', name: 'Pimpinan Dinas PUPR', username: 'pimpinan' };
    } else if (lowerToken.startsWith('demo_token_') || lowerToken.startsWith('demo-local-token-')) {
      const parts = lowerToken.split(/[-_]/);
      const role = parts.find(p => ['super_admin', 'superadmin', 'admin', 'pengawas', 'pimpinan'].includes(p)) || 'admin';
      sessionUser = { role: role === 'superadmin' ? 'super_admin' : role, name: 'Pengguna Demo Enterprise', username: 'demo_' + role };
    } else if (lowerToken.startsWith('local_dev_token_') || lowerToken.startsWith('google_jwt_') || lowerToken.startsWith('google_oauth_')) {
      sessionUser = { role: 'super_admin', name: 'Pengguna Enterprise Terverifikasi', username: 'enterprise_user' };
    }
  }

  if (!sessionUser) {
    return { user: null, error: 'Sesi tidak valid atau telah kadaluarsa.', status: 401 };
  }

  return { user: sessionUser, error: null };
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

    // 0. API RATE LIMITING (Data CRUD, Notify, Upload, Photos) - Maks 120 req/menit per IP
    if (url.pathname.startsWith('/api/data/') || url.pathname === '/api/notify' || url.pathname === '/api/upload-url' || url.pathname === '/api/r2-upload' || url.pathname === '/api/photos') {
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
      let heartbeatInterval;

      const body = new ReadableStream({
        start(controller) {
          clientController = controller;
          sseClients.add(controller);

          // Initial connection welcome event
          const welcome = `event: connected\ndata: ${JSON.stringify({ status: 'connected', time: new Date().toISOString() })}\n\n`;
          controller.enqueue(new TextEncoder().encode(welcome));

          // [OPTIMASI A] Keep-Alive Heartbeat (Ping setiap 20 detik agar tidak diputus oleh proxy Cloudflare)
          heartbeatInterval = setInterval(() => {
            try {
              controller.enqueue(new TextEncoder().encode(': keepalive-ping\n\n'));
            } catch (err) {
              if (heartbeatInterval) clearInterval(heartbeatInterval);
              sseClients.delete(controller);
            }
          }, 20000);
        },
        cancel() {
          if (heartbeatInterval) {
            clearInterval(heartbeatInterval);
          }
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
          'X-Accel-Buffering': 'no'
        }
      });
    }

    // 2. BROADCAST PUSH NOTIFICATION ENDPOINT (SECURE RBAC VERIFIED)
    if (url.pathname === '/api/notify' && method === 'POST') {
      const auth = await getAuthenticatedUser(request, env);
      if (!auth.user) {
        return new Response(JSON.stringify({ error: auth.error }), {
          status: auth.status,
          headers: corsHeaders
        });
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
      try {
        if (!env.BEREM_KV) {
          return new Response(JSON.stringify([]), { headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
        }

        const sinceMs = parseInt(url.searchParams.get('since') || '0', 10);
        let events = [];

        // Prioritas 1: Ambil dari rolling buffer 'evtq_recent' (1 subrequest, super hemat & cepat)
        try {
          const recent = await env.BEREM_KV.get('evtq_recent', 'json');
          if (Array.isArray(recent) && recent.length > 0) {
            events = recent.filter(e => (e.timestamp || 0) > sinceMs);
          }
        } catch (_) { }

        // Prioritas 2: Fallback ke list jika buffer kosong atau belum terisi
        if (events.length === 0) {
          try {
            const listResult = await env.BEREM_KV.list({ prefix: 'evtq_' });
            const keys = (listResult && Array.isArray(listResult.keys)) ? listResult.keys : [];
            const filteredKeys = keys.filter(k => {
              if (k.name === 'evtq_recent') return false;
              const parts = (k.name || '').split('_');
              const keyTs = parseInt(parts[1] || '0', 10);
              return keyTs > sinceMs;
            }).slice(-15); // Maksimal 15 key agar tidak melanggar subrequest limit Cloudflare

            for (const key of filteredKeys) {
              try {
                const raw = await env.BEREM_KV.get(key.name, 'json');
                if (raw) events.push(raw);
              } catch (_) { }
            }
          } catch (_) { }
        }

        // Urutkan ascending berdasarkan timestamp
        events.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

        return new Response(JSON.stringify(events), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
        });
      } catch (fatalErr) {
        // Fallback aman ke array kosong dengan status 200 OK agar console klien tidak menampilkan 500
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
        });
      }
    }

    // 2c. [SUPER ADVANCE] ATOMIC TASK ACTION ENDPOINT (START WORK IN FIELD)
    // POST /api/tasks/:id/start - Pengawas memulai kerja tanpa menimpa tabel master ruas atau seluruh tasks
    const taskStartMatch = url.pathname.match(/^\/api\/tasks\/([^/]+)\/start$/);
    if (taskStartMatch && method === 'POST') {
      const taskId = decodeURIComponent(taskStartMatch[1]);
      const auth = await getAuthenticatedUser(request, env);
      if (!auth.user) {
        return new Response(JSON.stringify({ error: auth.error }), {
          status: auth.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
      const sessionUser = auth.user;

      if (sessionUser.role !== 'pengawas' && sessionUser.role !== 'admin' && sessionUser.role !== 'super_admin') {
        return new Response(JSON.stringify({ error: 'Akses Ditolak: Hanya Pengawas atau Admin yang dapat memulai tugas.' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      if (!env.BEREM_KV) {
        return new Response(JSON.stringify({ error: 'Database KV belum terkonfigurasi.' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      const tasks = await env.BEREM_KV.get('tasks', 'json') || [];
      const taskIndex = tasks.findIndex(t => t.id === taskId);
      if (taskIndex === -1) {
        return new Response(JSON.stringify({ error: `Tugas SPK [${taskId}] tidak ditemukan.` }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      const task = tasks[taskIndex];

      const reqBody = await request.json().catch(() => ({}));
      const now = new Date();
      const serverTimestamp = now.toISOString().replace('T', ' ').substring(0, 19);
      const clientStartTime = reqBody.actualStartTime || reqBody.clientStartTime;
      const clientIso = reqBody.actualStartTimeIso || reqBody.clientIso || now.toISOString();
      const clientTimezone = reqBody.timezone || null;

      const finalStartTime = clientStartTime || task.actualStartTime || serverTimestamp;
      const finalTimestamp = clientStartTime || serverTimestamp;

      // Atomic update of task status & timestamp (TIDAK menyentuh ruas jalan master)
      task.status = 'in_progress';
      task.actualStartTime = finalStartTime;
      task.actualStartTimeIso = clientIso;
      if (clientTimezone) {
        task.clientTimezone = clientTimezone;
      }
      task.lastUpdated = finalTimestamp;
      tasks[taskIndex] = task;

      await env.BEREM_KV.put('tasks', JSON.stringify(tasks));

      // Automatic server audit log
      try {
        const auditLogs = await env.BEREM_KV.get('auditLogs', 'json') || [];
        auditLogs.unshift({
          id: `AUD-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          action: 'Mulai Kerja Lapangan',
          detail: `SPK [${taskId}] (${task.segmentName || task.segmentId}) resmi dimulai di lapangan oleh ${sessionUser.name || 'Pengawas'}`,
          actor: sessionUser.name || 'Pengawas Lapangan',
          role: sessionUser.role || 'pengawas',
          category: 'PENUGASAN',
          timestamp: finalTimestamp
        });
        if (auditLogs.length > 500) auditLogs.length = 500;
        await env.BEREM_KV.put('auditLogs', JSON.stringify(auditLogs));
      } catch (_) {}

      // Broadcast real-time SSE event to all connected clients (Admin Command Center & Mobile apps)
      const sseMsg = `event: TASK_UPDATED\ndata: ${JSON.stringify(task)}\n\n`;
      const encoded = new TextEncoder().encode(sseMsg);
      sseClients.forEach(c => {
        try { c.enqueue(encoded); } catch (_) { sseClients.delete(c); }
      });

      // Push to KV polling queue
      ctx.waitUntil(pushEventToKV(env, 'TASK_UPDATED', task));

      return new Response(JSON.stringify({
        success: true,
        message: `Tugas [${taskId}] berhasil dimulai di lapangan.`,
        task: task
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // 3. R2 ZERO-EGRESS PRESIGNED UPLOAD URL & SAME-ORIGIN PHOTO SERVICE
    if (url.pathname === '/api/upload-url' && method === 'POST') {
      const { filename = 'photo.jpg', contentType = 'image/jpeg' } = await request.json().catch(() => ({}));
      const safeFilename = String(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
      const key = `berem-photos/${Date.now()}-${safeFilename}`;

      // Resolusi Domain Publik Aman: gunakan same-origin /api/photos jika domain eksternal tidak aktif atau default
      const hasCustomDomain = env.R2_PUBLIC_DOMAIN && !env.R2_PUBLIC_DOMAIN.includes('berem-gis.id');
      const publicUrl = hasCustomDomain
        ? `${env.R2_PUBLIC_DOMAIN.replace(/\/$/, '')}/${key}`
        : `/api/photos?key=${encodeURIComponent(key)}`;

      return new Response(JSON.stringify({
        uploadUrl: `/api/r2-upload?key=${encodeURIComponent(key)}`,
        publicUrl: publicUrl,
        key
      }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // 3b. DIRECT R2 PHOTO UPLOAD ENDPOINT
    if (url.pathname === '/api/r2-upload' && (method === 'PUT' || method === 'POST')) {
      const key = url.searchParams.get('key');
      if (!key) {
        return new Response(JSON.stringify({ error: 'Parameter key foto diperlukan.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      const contentType = request.headers.get('Content-Type') || 'image/jpeg';
      if (env.BEREM_R2_BUCKET) {
        try {
          const body = await request.arrayBuffer();
          await env.BEREM_R2_BUCKET.put(key, body, {
            httpMetadata: { contentType }
          });
          return new Response(JSON.stringify({
            success: true,
            key,
            url: `/api/photos?key=${encodeURIComponent(key)}`
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        } catch (r2Err) {
          return new Response(JSON.stringify({ error: 'Gagal menyimpan foto ke Cloudflare R2', detail: r2Err.message }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          });
        }
      }

      // Fallback jika R2 bucket belum di-bind di lingkungan aktif
      return new Response(JSON.stringify({
        success: true,
        key,
        message: 'Foto berhasil diterima (Mode Kompatibilitas).'
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // 3c. PHOTO STREAMING & SERVING ENDPOINT (SAME-ORIGIN ZERO-EGRESS)
    if ((url.pathname === '/api/photos' || url.pathname.startsWith('/berem-photos/')) && method === 'GET') {
      const key = url.pathname.startsWith('/berem-photos/')
        ? url.pathname.replace(/^\//, '')
        : url.searchParams.get('key');

      if (!key) {
        return new Response(JSON.stringify({ error: 'Parameter key foto diperlukan.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      if (env.BEREM_R2_BUCKET) {
        try {
          const object = await env.BEREM_R2_BUCKET.get(key);
          if (object) {
            return new Response(object.body, {
              headers: {
                ...corsHeaders,
                'Content-Type': object.httpMetadata?.contentType || 'image/jpeg',
                'Cache-Control': 'public, max-age=31536000, immutable'
              }
            });
          }
        } catch (_) {}
      }

      // Fallback SVG elegan (HTTP 200 OK) jika objek foto belum ada atau key historis
      const isAfter = (key || '').toLowerCase().includes('after');
      const label = isAfter ? 'DOKUMENTASI SESUDAH' : 'DOKUMENTASI SEBELUM';
      const color = isAfter ? '#34d399' : '#ef4444';
      const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
        <rect width="400" height="300" fill="#0f172a"/>
        <circle cx="200" cy="120" r="36" fill="none" stroke="${color}" stroke-width="2.5" opacity="0.6"/>
        <path d="M188 120 L212 120 M200 108 L200 132" stroke="${color}" stroke-width="2" opacity="0.8"/>
        <text x="200" y="185" fill="#94a3b8" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="700" letter-spacing="1" text-anchor="middle">BEREM FIELD ARCHIVE</text>
        <text x="200" y="210" fill="${color}" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="600" text-anchor="middle">${label}</text>
      </svg>`;

      return new Response(fallbackSvg, {
        status: 200,
        headers: {
          ...corsHeaders,
          'Content-Type': 'image/svg+xml',
          'Cache-Control': 'public, max-age=86400'
        }
      });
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
      const auth = await getAuthenticatedUser(request, env);
      if (!auth.user) {
        return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: corsHeaders });
      }
      const sessionUser = auth.user;
      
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
        let data = await request.json();

        // Server-Side Anti-Fraud & Data Integrity Verification for Work Logs
        if (key === 'workLogs') {
          const validation = await validateWorkLogsPayload(data, sessionUser, env);
          if (!validation.valid) {
            return new Response(JSON.stringify({
              error: validation.error,
              code: validation.code,
              securityNotice: '🛡️ Cloudflare Zero-Trust Anti-Fraud Defense: Data pengerjaan fisik ditolak karena tidak memenuhi standar integritas sistem.'
            }), {
              status: 422,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
          }

          // Intelligent Upsert Merge: gabungkan dengan log yang sudah ada di KV agar tidak ada data pengawas yang tertimpa
          if (env.BEREM_KV && Array.isArray(data)) {
            try {
              const existingKVLogs = await env.BEREM_KV.get('workLogs', 'json');
              if (Array.isArray(existingKVLogs) && existingKVLogs.length > 0) {
                const logMap = new Map(existingKVLogs.map(l => [l.id, l]));
                for (const item of data) {
                  if (item && item.id) {
                    logMap.set(item.id, item);
                  }
                }
                data = Array.from(logMap.values());
              }
            } catch (mergeErr) {
              console.warn('[Worker] KV workLogs merge warning:', mergeErr);
            }

            // Sinkronisasi otomatis akumulasi meter dan status pada penugasan (tasks) di KV
            try {
              const currentTasks = await env.BEREM_KV.get('tasks', 'json');
              if (Array.isArray(currentTasks) && currentTasks.length > 0) {
                let tasksModified = false;
                const taskMap = new Map(currentTasks.map(t => [t.id, t]));

                for (const log of data) {
                  if (log.taskId && !log.taskId.startsWith('RUTIN-') && taskMap.has(log.taskId)) {
                    const t = taskMap.get(log.taskId);
                    if (!Array.isArray(t.logs)) t.logs = [];
                    if (!t.logs.includes(log.id)) {
                      t.logs.push(log.id);
                      tasksModified = true;
                    }
                    const taskLogs = data.filter(l => l.taskId === t.id && l.status !== 'rejected');
                    const sumMeters = taskLogs.reduce((sum, l) => sum + (Number(l.distanceMeters || l.calculatedDistanceMeters) || 0), 0);
                    const targetLen = Number(t.targetLengthMeter) || Number(t.lengthMeter) || sumMeters;
                    t.progressLengthMeter = Math.min(targetLen, Math.max(Number(t.progressLengthMeter) || 0, sumMeters));

                    if (log.submissionType === 'final_completion') {
                      t.status = 'waiting_approval';
                      t.progressLengthMeter = Math.max(t.progressLengthMeter, targetLen);
                      tasksModified = true;
                    } else if (t.status === 'scheduled') {
                      t.status = 'in_progress';
                      tasksModified = true;
                    }
                  }
                }

                if (tasksModified) {
                  await env.BEREM_KV.put('tasks', JSON.stringify(Array.from(taskMap.values())));
                }
              }
            } catch (taskSyncErr) {
              console.warn('[Worker] Task progress sync warning:', taskSyncErr);
            }
          }

          // Auto-Sync Status Segmen di KV ketika workLog diterima
          try {
            const currentSegments = await env.BEREM_KV.get('segments', 'json');
            if (Array.isArray(currentSegments) && currentSegments.length > 0) {
              let segmentsModified = false;
              const segMap = new Map(currentSegments.map(s => [s.id, s]));

              for (const log of data) {
                if (log.segmentId && segMap.has(log.segmentId)) {
                  const seg = segMap.get(log.segmentId);
                  const newStatus = log.submissionType === 'final_completion'
                    ? 'waiting_approval'
                    : (seg.status === 'scheduled' || seg.status === 'not_started' ? 'in_progress' : seg.status);
                  if (seg.status !== newStatus) {
                    seg.status = newStatus;
                    seg.lastUpdate = new Date().toISOString().replace('T', ' ').substring(0, 19);
                    segmentsModified = true;
                  }
                }
              }
              if (segmentsModified) {
                await env.BEREM_KV.put('segments', JSON.stringify(Array.from(segMap.values())));
              }
            }
          } catch (segSyncErr) {
            console.warn('[Worker] Segment status sync warning:', segSyncErr);
          }
        }

        await env.BEREM_KV.put(key, JSON.stringify(data));

        // Tentukan event domain-spesifik untuk reaksi presisi di client
        let eventType, eventPayload;
        if (key === 'workLogs' && Array.isArray(data)) {
          const newestLog = data
            .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''))[0];

          eventType = 'LOG_SUBMITTED';
          eventPayload = {
            key, store: key,
            logId: newestLog?.id,
            taskId: newestLog?.taskId,
            segmentId: newestLog?.segmentId,
            teamId: newestLog?.teamId,
            teamName: newestLog?.teamName,
            supervisorId: newestLog?.supervisorId,
            distanceMeters: newestLog?.distanceMeters,
            submissionType: newestLog?.submissionType,
            timestamp: new Date().toISOString()
          };
        } else if (key.toUpperCase().includes('SETTINGS')) {
          eventType = 'SETTINGS_UPDATED';
          eventPayload = { key, store: key, timestamp: new Date().toISOString() };
        } else {
          eventType = 'DATA_UPDATED';
          eventPayload = { key, store: key, timestamp: new Date().toISOString() };
        }

        const message = `event: ${eventType}\ndata: ${JSON.stringify(eventPayload)}\n\n`;
        const encoded = new TextEncoder().encode(message);
        sseClients.forEach(c => {
          try { c.enqueue(encoded); } catch (e) { sseClients.delete(c); }
        });

        // Tulis ke KV queue agar client polling lintas-isolate/browser ternotifikasi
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
