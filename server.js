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

let localSegmentsCache = null;
try {
  const geoPath = '/storage/emulated/0/Download/Geospatial_Berem_2026-09-12.geojson.json';
  if (fs.existsSync(geoPath)) {
    const geoRaw = JSON.parse(fs.readFileSync(geoPath, 'utf8'));
    localSegmentsCache = geoRaw.features.map(f => f.properties);
  }
} catch (_) {}

let localTeamsCache = [
  {
    id: "TEAM-001",
    name: "Regu Berem Sirimau (Winchez)",
    supervisor: "winchez",
    supervisorId: "USR-003",
    contact: "0812-4411-0003",
    membersCount: 6,
    memberRoster: "Petugas 1, Petugas 2, Petugas 3, Petugas 4, Petugas 5, Petugas 6",
    vehicle: "Truk Operasional DLHP DE-8021-AM",
    equipment: "Mesin Potong Rumput 4 Unit, Sabit, Sapu Lidi, APD Lengkap",
    specialization: "Potong Rumput & Pembersihan Berem",
    baseLocation: "Posko DLHP Sirimau",
    status: "active",
    assignedSegments: ["SEG-001", "SEG-006", "SEG-007", "SEG-008", "SEG-009"],
    assignedSegment: "SEG-001, SEG-006, SEG-007, SEG-008, SEG-009",
    completedKm: 4.115,
    createdAt: "2026-08-01 08:00:00",
    updatedAt: "2026-09-01 08:00:00"
  },
  {
    id: "TEAM-002",
    name: "Regu Berem Baguala & Teluk Ambon",
    supervisor: "Dominggus Pattiasina",
    supervisorId: "USR-005",
    contact: "0812-4411-0005",
    membersCount: 6,
    memberRoster: "Petugas 7, Petugas 8, Petugas 9, Petugas 10, Petugas 11, Petugas 12",
    vehicle: "Truk Operasional DLHP DE-8022-AM",
    equipment: "Mesin Potong Rumput 4 Unit, Cangkul, Karung Sampah",
    specialization: "Potong Rumput & Drainase",
    baseLocation: "Posko DLHP Baguala",
    status: "active",
    assignedSegments: ["SEG-002", "SEG-003", "SEG-004"],
    assignedSegment: "SEG-002, SEG-003, SEG-004",
    completedKm: 15.172,
    createdAt: "2026-08-01 08:00:00",
    updatedAt: "2026-09-01 08:00:00"
  },
  {
    id: "TEAM-003",
    name: "Regu Reaksi Cepat Nusaniwe",
    supervisor: "Marthin Wattimena",
    supervisorId: "USR-006",
    contact: "0812-4411-0006",
    membersCount: 5,
    memberRoster: "Petugas 13, Petugas 14, Petugas 15, Petugas 16, Petugas 17",
    vehicle: "Pickup Hilux DE-8023-AM",
    equipment: "Mesin Potong Rumput 3 Unit, Pemangkas Ranting Teleskopik, APD K3",
    specialization: "Cabut Rumput",
    baseLocation: "Posko Benteng Nusaniwe",
    status: "active",
    assignedSegments: ["SEG-005"],
    assignedSegment: "SEG-005",
    completedKm: 2.500,
    createdAt: "2026-08-01 08:00:00",
    updatedAt: "2026-09-01 08:00:00"
  }
];

let localTasksCache = [
  {
    id: "TSK-001",
    taskType: "ROUTINE_CORRIDOR",
    segmentId: "SEG-001",
    segmentName: "Berem Halong - Jalan PHB Halong Atas",
    teamId: "TEAM-001",
    teamName: "Regu Berem Sirimau (Winchez)",
    supervisorId: "USR-003",
    supervisor: "winchez",
    staRange: "STA 00+000 - STA 01+672",
    targetLengthMeter: 1672,
    progressLengthMeter: 0,
    category: "Potong Rumput",
    categories: ["Potong Rumput", "Cabut Rumput"],
    status: "scheduled",
    priority: "Normal",
    assignedDate: "2026-09-20",
    startTime: "2026-09-20T08:00:00Z",
    dueDate: "2026-09-25",
    completedDate: null,
    duration: "Est. 2 Hari",
    isCustomSpatial: false,
    coordinates: [],
    hotspotLocation: null,
    notes: "Pembersihan rumput berkala Halong",
    directiveIssuedBy: "Admin Pusat Berem"
  },
  {
    id: "TSK-002",
    taskType: "LEADERSHIP_URGENT",
    segmentId: "SEG-002",
    segmentName: "Transit Passo",
    teamId: "TEAM-002",
    teamName: "Regu Berem Baguala & Teluk Ambon",
    supervisorId: "USR-003",
    supervisor: "winchez",
    staRange: "STA 00+000 - STA 01+288",
    targetLengthMeter: 1288,
    progressLengthMeter: 500,
    category: "Potong Rumput",
    categories: ["Potong Rumput"],
    status: "in_progress",
    priority: "Kritis",
    assignedDate: "2026-09-18",
    startTime: "2026-09-18T08:00:00Z",
    dueDate: "2026-09-22",
    completedDate: null,
    duration: "Est. 1 Hari",
    isCustomSpatial: false,
    coordinates: [],
    hotspotLocation: "Simpang Transit Passo",
    notes: "Arahan percepatan pembersihan koridor Transit Passo",
    directiveIssuedBy: "Admin Pusat Berem"
  },
  {
    id: "TSK-003",
    taskType: "ROUTINE_CORRIDOR",
    segmentId: "SEG-006",
    segmentName: "Depan DLHP",
    teamId: "TEAM-001",
    teamName: "Regu Berem Sirimau (Winchez)",
    supervisorId: "USR-003",
    supervisor: "winchez",
    staRange: "STA 00+000 - STA 00+191",
    targetLengthMeter: 191,
    progressLengthMeter: 191,
    category: "Bersihkan Lumut",
    categories: ["Bersihkan Lumut", "Potong Rumput"],
    status: "waiting_approval",
    priority: "Tinggi",
    assignedDate: "2026-09-19",
    startTime: "2026-09-19T08:00:00Z",
    dueDate: "2026-09-21",
    completedDate: null,
    duration: "Est. 1 Hari",
    isCustomSpatial: false,
    coordinates: [],
    hotspotLocation: null,
    notes: "Pembersihan lumut dan trotoar depan kantor DLHP selesai",
    directiveIssuedBy: "Admin Pusat Berem"
  }
];

const localWorkLogsCache = [
  {
    id: "LOG-001",
    taskId: "TSK-003",
    submissionType: "final_completion",
    sourceType: "spk",
    segmentId: "SEG-006",
    segmentName: "Depan DLHP",
    teamId: "TEAM-001",
    teamName: "Regu Berem Sirimau (Winchez)",
    supervisor: "winchez",
    category: "Bersihkan Lumut",
    distanceMeters: 191,
    calculatedDistanceMeters: 191,
    staClaim: "STA 00+000 - STA 00+191",
    status: "pending_approval",
    timestamp: "2026-09-21 15:30:00",
    date: "2026-09-21",
    startTime: "2026-09-21 08:00:00",
    endTime: "2026-09-21 15:30:00",
    gpsLat: -3.6980,
    gpsLng: 128.1820,
    startCoords: [-3.6980, 128.1820],
    endCoords: [-3.6995, 128.1830],
    geofenceValid: true,
    remarks: "Pembersihan lumut dan trotoar sepanjang 191m depan kantor DLHP tuntas 100%. Siap verifikasi QA/QC.",
    beforePhoto: "/api/photos",
    afterPhoto: "/api/photos",
    photoBefore: "/api/photos",
    photoAfter: "/api/photos",
    photos: ["/api/photos", "/api/photos"],
    documentationPhotos: ["/api/photos", "/api/photos"],
    photoCount: 2
  },
  {
    id: "LOG-002",
    taskId: "TSK-002",
    submissionType: "daily_progress",
    sourceType: "spk",
    segmentId: "SEG-002",
    segmentName: "Transit Passo",
    teamId: "TEAM-002",
    teamName: "Regu Berem Baguala & Teluk Ambon",
    supervisor: "winchez",
    category: "Potong Rumput",
    distanceMeters: 500,
    calculatedDistanceMeters: 500,
    staClaim: "STA 00+000 - STA 00+500",
    status: "pending_approval",
    timestamp: "2026-09-22 10:15:00",
    date: "2026-09-22",
    startTime: "2026-09-22 08:00:00",
    endTime: "2026-09-22 10:15:00",
    gpsLat: -3.6450,
    gpsLng: 128.2300,
    startCoords: [-3.6450, 128.2300],
    endCoords: [-3.6490, 128.2330],
    geofenceValid: true,
    remarks: "Progres harian pemotongan rumput koridor Transit Passo mencapai 500 meter.",
    beforePhoto: "/api/photos",
    afterPhoto: "/api/photos",
    photoBefore: "/api/photos",
    photoAfter: "/api/photos",
    photos: ["/api/photos", "/api/photos"],
    documentationPhotos: ["/api/photos", "/api/photos"],
    photoCount: 2
  },
  {
    id: "LOG-003",
    taskId: "TSK-001",
    submissionType: "final_completion",
    sourceType: "spk",
    segmentId: "SEG-001",
    segmentName: "Jl. Rijali",
    teamId: "TEAM-001",
    teamName: "Regu Berem Sirimau (Winchez)",
    supervisor: "winchez",
    category: "Potong Rumput",
    distanceMeters: 350,
    calculatedDistanceMeters: 350,
    staClaim: "STA 00+000 - STA 00+350",
    status: "approved",
    timestamp: "2026-09-17 16:00:00",
    date: "2026-09-17",
    startTime: "2026-09-17 08:00:00",
    endTime: "2026-09-17 16:00:00",
    verifiedAt: "2026-09-17 17:00:00",
    verifiedBy: "Super Administrator (Pusat Kendali)",
    approvalNotes: "Hasil pengerjaan bersih dan memenuhi standar SLA Preservasi.",
    gpsLat: -3.6950,
    gpsLng: 128.1850,
    startCoords: [-3.6950, 128.1850],
    endCoords: [-3.6975, 128.1870],
    geofenceValid: true,
    remarks: "Pemeliharaan rutin berem tuntas dan rapi.",
    beforePhoto: "/api/photos",
    afterPhoto: "/api/photos",
    photoBefore: "/api/photos",
    photoAfter: "/api/photos",
    photos: ["/api/photos", "/api/photos"],
    documentationPhotos: ["/api/photos", "/api/photos"],
    photoCount: 2
  }
];

let localSettingsCache = {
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
    hotspot: "#ec4899",
    customSpatial: "#a855f7"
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
    approvalMode: "manual"
  },
  sync: {
    pollingIntervalSec: 15
  }
};

let localAuditLogsCache = [
  {
    id: "AUD-001",
    action: "Inisialisasi Sistem & Parameter Operasional",
    category: "SISTEM",
    details: "Penerapan baseline konfigurasi siklus degradasi SLD (15-20-25-30 hari), geofence 200m, target produktivitas 100 m/hari, dan basemap satelit",
    userId: "USR-001",
    username: "superadmin",
    actorName: "Super Administrator",
    userRole: "super_admin",
    roleLabel: "Super Admin",
    avatar: "👑",
    operator: "Super Administrator",
    timestamp: "2026-09-01 08:00:00",
    isoTimestamp: "2026-09-01T08:00:00.000Z",
    previousHash: "GENESIS",
    forensicHash: "0x55C45644D3460B31",
    fullForensicHash: "0x55C45644D3460B3133A2EFDCBF598C154A4AF25A3FB51B26D5EC3D21440A5C46",
    hashAlgorithm: "SHA-256"
  },
  {
    id: "AUD-002",
    action: "Seeding Master Geodatabase Ruas Jalan",
    category: "RUAS_JALAN",
    details: "Pendaftaran 10 koridor ruas jalan Kota Ambon (Halong, Transit Passo, Rijali, Ay Patty, Diponegoro, dkk) dengan total panjang 19,29 Km",
    userId: "USR-001",
    username: "superadmin",
    actorName: "Super Administrator",
    userRole: "super_admin",
    roleLabel: "Super Admin",
    avatar: "👑",
    operator: "Super Administrator",
    timestamp: "2026-09-01 08:15:00",
    isoTimestamp: "2026-09-01T08:15:00.000Z",
    previousHash: "0x55C45644D3460B31",
    forensicHash: "0xFD295ECD5A300F28",
    fullForensicHash: "0xFD295ECD5A300F28A808B1883A15050F2B56774E2CCDE44A7247413F75F4BC68",
    hashAlgorithm: "SHA-256"
  },
  {
    id: "AUD-003",
    action: "Pendaftaran Regu & Armada Lapangan",
    category: "TIM_LAPANGAN",
    details: "Registrasi 3 regu operasional: Regu Berem Sirimau (Winchez), Regu Baguala & Teluk Ambon, dan Regu Reaksi Cepat Nusaniwe",
    userId: "USR-002",
    username: "benhard",
    actorName: "Benhard (Admin Ops)",
    userRole: "admin",
    roleLabel: "Admin Operasional",
    avatar: "🛡️",
    operator: "Benhard (Admin Ops)",
    timestamp: "2026-09-01 08:30:00",
    isoTimestamp: "2026-09-01T08:30:00.000Z",
    previousHash: "0xFD295ECD5A300F28",
    forensicHash: "0x90C2B8A415B358BD",
    fullForensicHash: "0x90C2B8A415B358BDC80456EFCA2B2B9F81D3486C468829EE64A03789DBE26EE0",
    hashAlgorithm: "SHA-256"
  },
  {
    id: "AUD-004",
    action: "Penerbitan SPK Penugasan Rutin",
    category: "PENUGASAN",
    details: "Penerbitan SPK TSK-001 (Halong), TSK-002 (Transit Passo), dan TSK-003 (Depan Kantor DLHP) untuk regu pelaksana",
    userId: "USR-001",
    username: "superadmin",
    actorName: "Super Administrator",
    userRole: "super_admin",
    roleLabel: "Super Admin",
    avatar: "👑",
    operator: "Super Administrator",
    timestamp: "2026-09-18 09:00:00",
    isoTimestamp: "2026-09-18T09:00:00.000Z",
    previousHash: "0x90C2B8A415B358BD",
    forensicHash: "0xB3E967143F95D65D",
    fullForensicHash: "0xB3E967143F95D65D8EA4E2952F56C3F022097D850E6A03B64242DDB45DC5D324",
    hashAlgorithm: "SHA-256"
  },
  {
    id: "AUD-005",
    action: "Validasi QA/QC Hasil Pengerjaan",
    category: "QA_QC",
    details: "Menyetujui laporan tuntas LOG-003 pada ruas Jl. Rijali (350 meter) dengan validasi GPS geofence 100% akurat",
    userId: "USR-001",
    username: "superadmin",
    actorName: "Super Administrator",
    userRole: "super_admin",
    roleLabel: "Super Admin",
    avatar: "👑",
    operator: "Super Administrator",
    timestamp: "2026-09-21 16:00:00",
    isoTimestamp: "2026-09-21T16:00:00.000Z",
    previousHash: "0xB3E967143F95D65D",
    forensicHash: "0x15ED6CA2E1CD8A03",
    fullForensicHash: "0x15ED6CA2E1CD8A03306F1190A6A69656B2B5398BB71A88BC2A4C1212D8F32956",
    hashAlgorithm: "SHA-256"
  }
];

let localUsersCache = [
  {
    id: "USR-001",
    username: "superadmin",
    name: "Super Administrator (Pusat Kendali)",
    role: "super_admin",
    roleLabel: "Super Admin",
    avatar: "👑",
    department: "Bidang Tata Lingkungan DLHP Kota Ambon",
    scope: "all",
    portalAccess: "admin",
    portalUrl: "/admin",
    permissions: {
      canManageUsers: true,
      canManageSettings: true,
      canViewAuditTrail: true,
      canManageGeodatabase: true,
      canDeletePermanently: true,
      canVerifyQAQC: true,
      canDispatchTasks: true,
      canInputFieldLogs: true,
      canAccessExecutiveBI: true,
      canAccessPortalPengawas: false
    },
    email: "superadmin@berem.ambon.go.id",
    phone: "0811-4400-0001",
    status: "active",
    createdAt: "2026-08-01 08:00:00"
  },
  {
    id: "USR-002",
    username: "benhard",
    name: "Benhard (Super Admin)",
    role: "super_admin",
    roleLabel: "Super Admin",
    tier: "ROOT",
    avatar: "👑",
    department: "Bidang Tata Lingkungan DLHP Kota Ambon",
    scope: "all",
    portalAccess: "admin",
    portalUrl: "/admin",
    permissions: {
      canManageUsers: true,
      canManageSettings: true,
      canViewAuditTrail: true,
      canManageGeodatabase: true,
      canDeletePermanently: true,
      canVerifyQAQC: true,
      canDispatchTasks: true,
      canInputFieldLogs: true,
      canAccessExecutiveBI: true,
      canAccessPortalPengawas: false
    },
    email: "bendhard16@gmail.com",
    phone: "-",
    status: "active",
    createdAt: "2026-09-04 13:00:00"
  },
  {
    id: "USR-003",
    username: "winchez",
    name: "Winchez (Pengawas Lapangan)",
    role: "pengawas",
    roleLabel: "Pengawas Lapangan",
    tier: "FIELD",
    avatar: "👷",
    department: "Seksi Pengawasan Preservasi Jalan DLHP",
    scope: "field",
    portalAccess: "pengawas",
    portalUrl: "/pengawas",
    permissions: {
      canManageUsers: false,
      canManageSettings: false,
      canViewAuditTrail: false,
      canManageGeodatabase: false,
      canDeletePermanently: false,
      canVerifyQAQC: false,
      canDispatchTasks: false,
      canInputFieldLogs: true,
      canAccessExecutiveBI: false,
      canAccessPortalPengawas: true
    },
    email: "wiwinailiaparwak@gmail.com",
    phone: "0812-4411-0003",
    status: "active",
    createdAt: "2026-08-10 08:00:00"
  }
];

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
      res.writeHead(200);
      res.end(JSON.stringify(req.method === 'GET' ? (localSegmentsCache || []) : { success: true }));
      return;
    }
    if (reqPath === '/api/data/teams') {
      res.writeHead(200);
      res.end(JSON.stringify(req.method === 'GET' ? (localTeamsCache || []) : { success: true }));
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

        const mockUser = {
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

        res.writeHead(200);
        res.end(JSON.stringify({
          success: true,
          user: mockUser,
          token: "mock_jwt_token_local_" + Date.now()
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
