const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = parseInt(process.env.PORT || '5500', 10);
const ROOT = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=UTF-8',
  '.js': 'application/javascript; charset=UTF-8',
  '.mjs': 'application/javascript; charset=UTF-8',
  '.css': 'text/css; charset=UTF-8',
  '.json': 'application/json; charset=UTF-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json; charset=UTF-8'
};

const sseClients = new Set();
const recentServerEvents = [];

const DEFAULT_SYSTEM_SETTINGS = {
  id: "system_settings",
  degradationCycles: {
    freshDays: 15,
    growthDays: 20,
    warningDays: 25,
    cycleDays: 30
  },
  colors: {
    fresh: "#10b981",
    growth: "#eab308",
    warning: "#f97316",
    overdue: "#ef4444",
    hotspot: "#ec4899"
  },
  gis: {
    lineWeight: 6,
    hotspotWeight: 6,
    defaultZoom: 12,
    defaultLat: -3.65739,
    defaultLng: 128.19191,
    defaultBasemap: "satellite"
  },
  operational: {
    geofenceRadiusMeter: 200,
    dailyProductivityMeter: 100,
    shiftHours: "08:00 - 16:00",
    approvalMode: "qa_qc"
  },
  sync: {
    pollingIntervalSec: 15
  }
};

const ROOT_SUPERADMIN_USER = {
  id: "USR-001",
  username: "superadmin",
  name: "Super Administrator (DLHP Ambon)",
  role: "super_admin",
  roleLabel: "Super Admin",
  tier: "ROOT",
  scope: "all",
  portalAccess: "all",
  portalUrl: "/admin",
  email: "bendhard16@gmail.com",
  phone: "0811-4400-0001",
  department: "Bidang Tata Lingkungan DLHP",
  status: "active",
  avatar: "👑",
  permissions: {
    all: true,
    manageUsers: true,
    manageSettings: true,
    manageCycles: true,
    manageTeams: true,
    manageTasks: true,
    verifyWorklogs: true,
    deleteWorklogs: true,
    viewAuditLog: true
  }
};

const ROOT_SUPERADMIN_USERS = [ ROOT_SUPERADMIN_USER ];

// Local in-memory caches (initialized with ONLY system settings & super admin)
let localSegmentsCache = [];
let localTeamsCache = [];
let localTasksCache = [];
let localWorkLogsCache = [];
let localSettingsCache = { ...DEFAULT_SYSTEM_SETTINGS };
let localAuditLogsCache = [];
try {
  const seedAudit = require('./scratch/default_audit_logs.json');
  if (Array.isArray(seedAudit) && seedAudit.length > 0) {
    localAuditLogsCache = [ ...seedAudit ];
  }
} catch (_) {}
let localUsersCache = [ ...ROOT_SUPERADMIN_USERS ];

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  let reqPath = decodeURI(req.url.split('?')[0]);

  if (reqPath === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Local Dev Mock API Responder (eliminates 404 console errors in local testing)
  if (reqPath.startsWith('/api/')) {
    res.setHeader('Content-Type', 'application/json; charset=UTF-8');
    if (reqPath === '/api/health') {
      res.writeHead(200);
      res.end(JSON.stringify({ status: 'ok', environment: 'local_development', version: '3.0.0', time: new Date().toISOString() }));
      return;
    }
    if (reqPath === '/api/cache/clear' || reqPath === '/api/data/clear' || reqPath === '/api/admin/purge-server-zero-data') {
      localSegmentsCache = [];
      localTeamsCache = [];
      localTasksCache = [];
      localWorkLogsCache = [];
      localSettingsCache = { ...DEFAULT_SYSTEM_SETTINGS };
      localAuditLogsCache = [];
      localUsersCache = [ ...ROOT_SUPERADMIN_USERS ];
      res.writeHead(200);
      res.end(JSON.stringify({ success: true, message: 'Semua data operasional dibersihkan. Hanya tersisa konfigurasi sistem dan Super Admin.' }));
      return;
    }
    // Real-Time Server-Sent Events (SSE) Stream
    if (reqPath === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*'
      });
      res.write('event: connected\ndata: ' + JSON.stringify({ status: 'connected', version: '3.0.0', time: new Date().toISOString() }) + '\n\n');

      sseClients.add(res);

      const heartbeat = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch (_) {}
      }, 15000);

      req.on('close', () => {
        clearInterval(heartbeat);
        sseClients.delete(res);
      });
      return;
    }

    if (reqPath === '/api/events-poll') {
      const fullUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const since = parseInt(fullUrl.searchParams.get('since') || '0', 10);
      const filtered = recentServerEvents.filter(e => (e.timestamp || 0) > since);
      res.writeHead(200);
      res.end(JSON.stringify(filtered));
      return;
    }

    if (reqPath === '/api/notify' || reqPath === '/api/events/publish') {
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        let parsed = {};
        try {
          parsed = JSON.parse(body);
        } catch (_) {}

        const eventType = parsed.type || 'NOTIFICATION';
        const eventPayload = parsed.payload || parsed.data || {};
        const eventRecord = {
          id: parsed.id || ('evt_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6)),
          type: eventType,
          payload: eventPayload,
          timestamp: Date.now()
        };

        recentServerEvents.push(eventRecord);
        if (recentServerEvents.length > 100) recentServerEvents.shift();

        // Broadcast to all active SSE clients
        const sseMessage = `event: ${eventType}\ndata: ${JSON.stringify(eventPayload)}\n\n`;
        sseClients.forEach(client => {
          try {
            client.write(sseMessage);
          } catch (_) {
            sseClients.delete(client);
          }
        });

        res.writeHead(200);
        res.end(JSON.stringify({
          success: true,
          clientsNotified: sseClients.size,
          event: eventRecord
        }));
      });
      return;
    }
    if (reqPath === '/api/photos') {
      res.setHeader('Content-Type', 'image/svg+xml');
      res.writeHead(200);
      res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><rect width="400" height="300" fill="#0f172a"/><text x="200" y="150" fill="#38bdf8" font-family="sans-serif" font-size="14" text-anchor="middle">BEREM LOCAL PHOTO ARCHIVE</text></svg>`);
      return;
    }
    if (reqPath === '/api/data/segments') {
      if (req.method === 'GET') {
        res.writeHead(200);
        res.end(JSON.stringify(localSegmentsCache || []));
      } else {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            if (Array.isArray(parsed)) localSegmentsCache = parsed;
            else if (parsed && typeof parsed === 'object' && parsed.id) {
              const idx = (localSegmentsCache || []).findIndex(s => s.id === parsed.id);
              if (idx >= 0) localSegmentsCache[idx] = { ...localSegmentsCache[idx], ...parsed };
              else localSegmentsCache.push(parsed);
            }
          } catch (_) {}
          res.writeHead(200);
          res.end(JSON.stringify({ success: true, segments: localSegmentsCache }));
        });
      }
      return;
    }
    if (reqPath === '/api/data/teams') {
      if (req.method === 'GET') {
        res.writeHead(200);
        res.end(JSON.stringify(localTeamsCache || []));
      } else {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            if (Array.isArray(parsed)) localTeamsCache = parsed;
            else if (parsed && typeof parsed === 'object' && parsed.id) {
              const idx = (localTeamsCache || []).findIndex(t => t.id === parsed.id);
              if (idx >= 0) localTeamsCache[idx] = { ...localTeamsCache[idx], ...parsed };
              else localTeamsCache.push(parsed);
            }
          } catch (_) {}
          res.writeHead(200);
          res.end(JSON.stringify({ success: true, teams: localTeamsCache }));
        });
      }
      return;
    }
    // Atomic Task Start Endpoint
    const taskStartMatch = reqPath.match(/^\/api\/tasks\/([^/]+)\/start$/);
    if (taskStartMatch && req.method === 'POST') {
      const taskId = decodeURIComponent(taskStartMatch[1]);
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        let reqBody = {};
        try { reqBody = JSON.parse(body); } catch (_) {}
        const taskIndex = localTasksCache.findIndex(t => t.id === taskId);
        if (taskIndex === -1) {
          res.writeHead(404);
          res.end(JSON.stringify({ error: `Tugas [${taskId}] tidak ditemukan.` }));
          return;
        }

        const task = localTasksCache[taskIndex];
        const serverTs = new Date().toISOString().replace('T', ' ').substring(0, 19);
        task.status = 'in_progress';
        task.actualStartTime = reqBody?.actualStartTime || task.actualStartTime || serverTs;
        task.actualStartTimeIso = reqBody?.actualStartTimeIso || new Date().toISOString();
        if (reqBody?.timezone) task.clientTimezone = reqBody.timezone;
        task.lastUpdated = serverTs;
        localTasksCache[taskIndex] = task;

        // SSE broadcast
        const sseMessage = `event: TASK_UPDATED\ndata: ${JSON.stringify(task)}\n\n`;
        sseClients.forEach(c => { try { c.write(sseMessage); } catch(_) { sseClients.delete(c); } });

        res.writeHead(200);
        res.end(JSON.stringify({ success: true, message: `Tugas [${taskId}] berhasil dimulai.`, task }));
      });
      return;
    }

    if (reqPath === '/api/data/tasks') {
      if (req.method === 'GET') {
        res.writeHead(200);
        res.end(JSON.stringify(localTasksCache || []));
      } else {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            if (Array.isArray(parsed)) {
              localTasksCache = parsed;
            } else if (parsed && typeof parsed === 'object' && parsed.id) {
              const idx = localTasksCache.findIndex(t => t.id === parsed.id);
              if (idx >= 0) localTasksCache[idx] = { ...localTasksCache[idx], ...parsed };
              else localTasksCache.push(parsed);
            }
          } catch (_) {}
          res.writeHead(200);
          res.end(JSON.stringify({ success: true, tasks: localTasksCache }));
        });
      }
      return;
    }
    if (reqPath === '/api/data/workLogs') {
      if (req.method === 'GET') {
        res.writeHead(200);
        res.end(JSON.stringify(localWorkLogsCache || []));
      } else {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            if (Array.isArray(parsed)) {
              localWorkLogsCache = parsed;
            } else if (parsed && typeof parsed === 'object' && parsed.id) {
              const idx = localWorkLogsCache.findIndex(l => l.id === parsed.id);
              if (idx >= 0) localWorkLogsCache[idx] = { ...localWorkLogsCache[idx], ...parsed };
              else localWorkLogsCache.unshift(parsed);
            }
          } catch (_) {}
          res.writeHead(200);
          res.end(JSON.stringify({ success: true, workLogs: localWorkLogsCache }));
        });
      }
      return;
    }
    if (reqPath === '/api/data/settings') {
      if (req.method === 'GET') {
        res.writeHead(200);
        res.end(JSON.stringify(localSettingsCache || {}));
      } else {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            localSettingsCache = { ...localSettingsCache, ...parsed };
          } catch (_) {}
          res.writeHead(200);
          res.end(JSON.stringify({ success: true, settings: localSettingsCache }));
        });
      }
      return;
    }
    if (reqPath === '/api/data/auditLogs') {
      if (req.method === 'GET') {
        res.writeHead(200);
        res.end(JSON.stringify(localAuditLogsCache || []));
      } else {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            if (Array.isArray(parsed)) {
              localAuditLogsCache = parsed;
            } else if (parsed && typeof parsed === 'object') {
              localAuditLogsCache.unshift(parsed);
            }
          } catch (_) {}
          res.writeHead(200);
          res.end(JSON.stringify({ success: true }));
        });
      }
      return;
    }
    // Users Endpoint (Individual update & list)
    const userUpdateMatch = reqPath.match(/^\/api\/data\/users\/([^/]+)$/);
    if (userUpdateMatch && (req.method === 'PATCH' || req.method === 'PUT' || req.method === 'POST')) {
      const uId = decodeURIComponent(userUpdateMatch[1]);
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        try {
          const patch = JSON.parse(body);
          const uIdx = localUsersCache.findIndex(u => u.id === uId);
          if (uIdx >= 0) {
            localUsersCache[uIdx] = { ...localUsersCache[uIdx], ...patch, updatedAt: new Date().toISOString() };
          }
        } catch (_) {}
        res.writeHead(200);
        res.end(JSON.stringify({ success: true, message: `Akun [${uId}] berhasil diperbarui.` }));
      });
      return;
    }

    if (reqPath === '/api/data/users') {
      if (req.method === 'GET') {
        res.writeHead(200);
        res.end(JSON.stringify(localUsersCache || []));
      } else {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            if (Array.isArray(parsed)) localUsersCache = parsed;
          } catch (_) {}
          res.writeHead(200);
          res.end(JSON.stringify({ success: true, users: localUsersCache }));
        });
      }
      return;
    }

    if (reqPath === '/api/data/all') {
      res.writeHead(200);
      res.end(JSON.stringify(req.method === 'GET' ? {
        segments: localSegmentsCache || [],
        teams: localTeamsCache || [],
        tasks: localTasksCache || [],
        workLogs: localWorkLogsCache || [],
        settings: localSettingsCache || {},
        auditLogs: localAuditLogsCache || [],
        users: localUsersCache || []
      } : { success: true }));
      return;
    }
    // DELETE single item handler across all stores
    const deleteMatch = reqPath.match(/^\/api\/data\/([^/]+)\/([^/]+)$/);
    if (deleteMatch && req.method === 'DELETE') {
      const storeName = decodeURIComponent(deleteMatch[1]);
      const itemId = decodeURIComponent(deleteMatch[2]);
      if (storeName === 'users' && (itemId === 'USR-001' || itemId === 'superadmin')) {
        res.writeHead(403);
        res.end(JSON.stringify({ error: 'Akses Ditolak: Akun Super Administrator Utama tidak dapat dihapus!' }));
        return;
      }
      if (storeName === 'segments') localSegmentsCache = (localSegmentsCache || []).filter(s => s.id !== itemId);
      else if (storeName === 'teams') localTeamsCache = (localTeamsCache || []).filter(t => t.id !== itemId);
      else if (storeName === 'tasks') localTasksCache = (localTasksCache || []).filter(t => t.id !== itemId);
      else if (storeName === 'workLogs') localWorkLogsCache = (localWorkLogsCache || []).filter(l => l.id !== itemId);
      else if (storeName === 'auditLogs') localAuditLogsCache = (localAuditLogsCache || []).filter(a => a.id !== itemId);
      else if (storeName === 'users') localUsersCache = (localUsersCache || []).filter(u => u.id !== itemId && u.username !== itemId);

      res.writeHead(200);
      res.end(JSON.stringify({ success: true, message: `Item [${itemId}] dari store [${storeName}] berhasil dihapus.` }));
      return;
    }

    if (reqPath.startsWith('/api/sync') || reqPath.startsWith('/api/data/')) {
      res.writeHead(200);
      res.end(JSON.stringify(req.method === 'GET' ? null : { success: true }));
      return;
    }
    if (reqPath === '/api/auth/login') {
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        let requestedRole = 'super_admin';
        try {
          const parsed = JSON.parse(body);
          if (parsed.role) requestedRole = parsed.role;
        } catch (_) {}

        let matchedUser = (localUsersCache || []).find(u => u.role === requestedRole);
        if (!matchedUser && requestedRole === 'super_admin') {
          matchedUser = ROOT_SUPERADMIN_USER;
        }
        if (!matchedUser) {
          matchedUser = {
            id: requestedRole === 'pengawas' ? "USR-003" : (requestedRole === 'petugas' ? "USR-006" : "USR-001"),
            username: requestedRole === 'pengawas' ? "winchez" : (requestedRole === 'petugas' ? "petugas1" : "superadmin"),
            name: requestedRole === 'pengawas' ? "Winchez (Pengawas Lapangan)" : (requestedRole === 'petugas' ? "Petugas Lapangan" : "Super Administrator (DLHP Ambon)"),
            role: requestedRole,
            email: requestedRole === 'pengawas' ? "wiwinailiaparwak@gmail.com" : (requestedRole === 'petugas' ? "petugas@berem.ambon.go.id" : "superadmin@berem.ambon.go.id"),
            phone: "0811-4400-0001",
            department: "Bidang Tata Lingkungan DLHP",
            status: "active",
            avatar: requestedRole === 'pengawas' ? "👷" : (requestedRole === 'petugas' ? "🛠️" : "👑")
          };
        }

        const sessionTtl = matchedUser.role === 'pengawas' ? 259200 : 86400;
        const expiresAt = Date.now() + (sessionTtl * 1000);
        res.writeHead(200);
        res.end(JSON.stringify({
          success: true,
          user: matchedUser,
          token: "mock_jwt_token_local_" + Date.now(),
          expiresAt: expiresAt,
          expiresInSeconds: sessionTtl
        }));
      });
      return;
    }
    res.writeHead(200);
    res.end(JSON.stringify({ success: true, localDev: true }));
    return;
  }

  if (reqPath === '/' || reqPath === '') {
    reqPath = '/index.html';
  }

  let filePath = path.join(ROOT, reqPath);

  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('403 Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) && fs.existsSync(filePath + '.html')) {
    filePath = filePath + '.html';
  }

  fs.stat(filePath, (err, stats) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('404 Not Found: ' + reqPath);
      return;
    }

    if (stats.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    fs.readFile(filePath, (readErr, fileContent) => {
      if (readErr) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('500 Internal Server Error: ' + readErr.message);
        return;
      }

      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': ext === '.html' ? 'no-cache' : 'max-age=3600'
      });
      res.end(fileContent);
    });
  });
});

function start(portToTry) {
  const srv = server.listen(portToTry, '0.0.0.0', () => {
    console.log('');
    console.log('========================================================');
    console.log('  Command Center Berem Server Running!');
    console.log('  -> Localhost:       http://localhost:' + portToTry);
    console.log('  -> Landing/Login:   http://127.0.0.1:' + portToTry + '/index.html');
    console.log('  -> Admin Dashboard: http://127.0.0.1:' + portToTry + '/admin.html');
    console.log('========================================================');
    console.log('');
  });

  srv.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log('[WARN] Port ' + portToTry + ' in use, trying ' + (portToTry + 1) + '...');
      start(portToTry + 1);
    } else {
      console.error('Server error:', err);
    }
  });
}

start(PORT);
