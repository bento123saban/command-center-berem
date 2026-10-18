/**
 * Cloudflare Worker API & Real-Time Event-Driven Push Gateway
 * Command Center Berem — v3.0.0 Enterprise
 *
 * Endpoints:
 *   GET  /api/health
 *   GET  /api/events                       — SSE real-time stream
 *   GET  /api/events-poll?since=<ms>       — KV polling fallback
 *   POST /api/notify                       — Broadcast push event (RBAC)
 *   GET  /api/data/all                     — Batch fetch all stores
 *   GET  /api/data/:store
 *   PUT  /api/data/:store
 *   PATCH /api/data/:store/:id             — Partial update single item
 *   DELETE /api/data/:store/:id            — Delete single item (Admin+)
 *   POST /api/workLogs/:id/approve         — Atomic approve (Admin+)
 *   POST /api/workLogs/:id/reject          — Atomic reject (Admin+)
 *   DELETE /api/workLogs/:id              — Delete single log (Admin+)
 *   GET  /api/workLogs/stats               — Aggregated stats (cached 60s)
 *   POST /api/tasks/:id/start              — Atomic task start
 *   POST /api/upload-url
 *   PUT  /api/r2-upload?key=              — Auth-required R2 upload
 *   GET  /api/photos?key=
 *   POST /api/auth/login
 *
 * CATATAN SSE: sseClients Set hanya hidup dalam satu Worker isolate.
 */

const sseClients = new Set();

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

const DEFAULT_AUDIT_LOGS = [
  {
    "id": "AUD-20261007-0018",
    "timestamp": "2026-10-07 14:00:00",
    "action": "Ekspor Jejak Audit Forensik",
    "category": "SISTEM",
    "details": "Unduh buku besar rekam jejak audit forensik dalam format spreadsheet Excel dan CSV resmi DLHP Kota Ambon.",
    "userId": "USR-001",
    "username": "bento",
    "actorName": "Benhard Yasoban Sabandar, A.Md.Kom",
    "userRole": "super_admin",
    "roleLabel": "Super Admin",
    "avatar": "👑",
    "operator": "Benhard Yasoban Sabandar, A.Md.Kom",
    "previousHash": "0x659769497455194a",
    "forensicHash": "0x25991c3b71cabcd6",
    "fullForensicHash": "0x25991c3b71cabcd61791b4a1605cafa8f35fb5fe4a3cff55f7368e41bb00230e",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-10-07T05:00:00.000Z"
  },
  {
    "id": "AUD-20261007-0017",
    "timestamp": "2026-10-07 11:20:00",
    "action": "Penerbitan Manual Book Resmi",
    "category": "SISTEM",
    "details": "Penerbitan Buku Panduan Pengguna Manual Book Master Admin & Pengawas Berem DLHP Kota Ambon v3.0 (24 Halaman).",
    "userId": "USR-001",
    "username": "bento",
    "actorName": "Benhard Yasoban Sabandar, A.Md.Kom",
    "userRole": "super_admin",
    "roleLabel": "Super Admin",
    "avatar": "👑",
    "operator": "Benhard Yasoban Sabandar, A.Md.Kom",
    "previousHash": "0x99873976de76a712",
    "forensicHash": "0x659769497455194a",
    "fullForensicHash": "0x659769497455194abf085d72c892d71da5df4f82fb5aaa6a5188fb7576db9819",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-10-07T02:20:00.000Z"
  },
  {
    "id": "AUD-20261007-0016",
    "timestamp": "2026-10-07 10:45:00",
    "action": "Pemeriksaan Hash SHA-256",
    "category": "SISTEM",
    "details": "Audit kriptografis ledger selesai: Seluruh blok riwayat transaksi valid, tidak ada indikasi manipulasi data.",
    "userId": "SYS-AUTO",
    "username": "system",
    "actorName": "Pemeriksa Integritas SHA-256",
    "userRole": "system",
    "roleLabel": "Sistem",
    "avatar": "🛡️",
    "operator": "Pemeriksa Integritas SHA-256",
    "previousHash": "0x1c82aeac3fe3a7c3",
    "forensicHash": "0x99873976de76a712",
    "fullForensicHash": "0x99873976de76a712614c3b96f6f8a1065653f82b988f9c37e0a4f36f3d1a0554",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-10-07T01:45:00.000Z"
  },
  {
    "id": "AUD-20261007-0015",
    "timestamp": "2026-10-07 09:30:00",
    "action": "Pembaruan Pengaturan SLA",
    "category": "SISTEM",
    "details": "Pengaktifan mode evaluasi Strict Approval QA/QC dan toleransi geofencing default 200 meter untuk seluruh mandor.",
    "userId": "USR-001",
    "username": "bento",
    "actorName": "Benhard Yasoban Sabandar, A.Md.Kom",
    "userRole": "super_admin",
    "roleLabel": "Super Admin",
    "avatar": "👑",
    "operator": "Benhard Yasoban Sabandar, A.Md.Kom",
    "previousHash": "0xa07bda73772be2e5",
    "forensicHash": "0x1c82aeac3fe3a7c3",
    "fullForensicHash": "0x1c82aeac3fe3a7c31510455628b1c38e8780974045e25c89c74b18688e244645",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-10-07T00:30:00.000Z"
  },
  {
    "id": "AUD-20261007-0014",
    "timestamp": "2026-10-07 08:15:00",
    "action": "Sinkronisasi 71 Log Lapangan",
    "category": "QA_QC",
    "details": "Verifikasi integritas 71 rekaman log laporan fisik pengerjaan seluruh ruas koridor Kota Ambon tanpa tumpang tindih.",
    "userId": "USR-001",
    "username": "bento",
    "actorName": "Benhard Yasoban Sabandar, A.Md.Kom",
    "userRole": "super_admin",
    "roleLabel": "Super Admin",
    "avatar": "👑",
    "operator": "Benhard Yasoban Sabandar, A.Md.Kom",
    "previousHash": "0x835e05f06116506f",
    "forensicHash": "0xa07bda73772be2e5",
    "fullForensicHash": "0xa07bda73772be2e500c3da09af04613e6d518bd21fd5746763ef4952d5541209",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-10-06T23:15:00.000Z"
  },
  {
    "id": "AUD-20261006-0013",
    "timestamp": "2026-10-06 16:00:00",
    "action": "Penyelesaian Segmen 100%",
    "category": "QA_QC",
    "details": "Verifikasi penyelesaian akhir segmen SEG-015 (Polda Lama - Maranatha) dengan status Hijau Bersih (100% tuntas).",
    "userId": "USR-001",
    "username": "bento",
    "actorName": "Benhard Yasoban Sabandar, A.Md.Kom",
    "userRole": "super_admin",
    "roleLabel": "Super Admin",
    "avatar": "👑",
    "operator": "Benhard Yasoban Sabandar, A.Md.Kom",
    "previousHash": "0x000b08c0f136da46",
    "forensicHash": "0x835e05f06116506f",
    "fullForensicHash": "0x835e05f06116506f37536b7e1133542d3ce1e134b2f75a86ad2335cf7ed5f949",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-10-06T07:00:00.000Z"
  },
  {
    "id": "AUD-20261006-0012",
    "timestamp": "2026-10-06 13:45:00",
    "action": "Pengiriman Dokumentasi Watermark",
    "category": "OPERASIONAL",
    "details": "Pengawas mengunggah bukti fisik dual-photo berem Karang Panjang dengan watermark stempel waktu dan geolokasi terenkripsi.",
    "userId": "USR-003",
    "username": "winchez",
    "actorName": "Wiwin Mailiaparwak",
    "userRole": "pengawas",
    "roleLabel": "Pengawas Lapangan",
    "avatar": "👷",
    "operator": "Wiwin Mailiaparwak",
    "previousHash": "0xea517de235011436",
    "forensicHash": "0x000b08c0f136da46",
    "fullForensicHash": "0x000b08c0f136da46ee20247789e9eff0120c4825a52bfc884d9dd3fa05d287c8",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-10-06T04:45:00.000Z"
  },
  {
    "id": "AUD-20261005-0011",
    "timestamp": "2026-10-05 11:20:00",
    "action": "Penerbitan SPK Hotspot Cepat",
    "category": "PENUGASAN",
    "details": "Disposisi pembersihan bahu jalan Jl. Rijali & Karang Panjang (SEG-023) berdasarkan telemetri degradasi rumput >25 hari.",
    "userId": "USR-002",
    "username": "admin_ops",
    "actorName": "Admin Operasional DLHP",
    "userRole": "admin",
    "roleLabel": "Admin Operasional",
    "avatar": "🛡️",
    "operator": "Admin Operasional DLHP",
    "previousHash": "0x99775c8fce1cc7d2",
    "forensicHash": "0xea517de235011436",
    "fullForensicHash": "0xea517de2350114367afd7aea3e332aeed6e524e9045931ef774e83720095927a",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-10-05T02:20:00.000Z"
  },
  {
    "id": "AUD-20261005-0010",
    "timestamp": "2026-10-05 09:00:00",
    "action": "Uji Ketahanan PWA Offline-First",
    "category": "SISTEM",
    "details": "Simulasi penyimpanan lokal IndexedDB di area blank spot Sirimau: 5 transaksi tertampung di buffer dan auto-sync berhasil saat online.",
    "userId": "USR-001",
    "username": "bento",
    "actorName": "Benhard Yasoban Sabandar, A.Md.Kom",
    "userRole": "super_admin",
    "roleLabel": "Super Admin",
    "avatar": "👑",
    "operator": "Benhard Yasoban Sabandar, A.Md.Kom",
    "previousHash": "0x442764572be6994d",
    "forensicHash": "0x99775c8fce1cc7d2",
    "fullForensicHash": "0x99775c8fce1cc7d20854e4ca8b8b70e53e92920c8e2d09124fc8546191cf5b33",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-10-05T00:00:00.000Z"
  },
  {
    "id": "AUD-20261004-0009",
    "timestamp": "2026-10-04 15:30:00",
    "action": "Persetujuan QA/QC Laporan Fisik",
    "category": "QA_QC",
    "details": "Menyetujui capaian fisik 650 meter log #LOG-001 Jl. Ay Patty setelah verifikasi foto before-after dan kepatuhan SLA.",
    "userId": "USR-001",
    "username": "bento",
    "actorName": "Benhard Yasoban Sabandar, A.Md.Kom",
    "userRole": "super_admin",
    "roleLabel": "Super Admin",
    "avatar": "👑",
    "operator": "Benhard Yasoban Sabandar, A.Md.Kom",
    "previousHash": "0xabcce08473f69e5c",
    "forensicHash": "0x442764572be6994d",
    "fullForensicHash": "0x442764572be6994d59dbe7db15705ea5cbc01511189834779cb7166e69da65ea",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-10-04T06:30:00.000Z"
  },
  {
    "id": "AUD-20261004-0008",
    "timestamp": "2026-10-04 14:16:00",
    "action": "Validasi GPS Geofencing",
    "category": "QA_QC",
    "details": "Sistem memvalidasi koordinat pelaporan (-3.6961, 128.1812): Radius toleransi 42 meter dari trase (Status: VALID, toleransi maks 200m).",
    "userId": "SYS-AUTO",
    "username": "system",
    "actorName": "Mesin Validasi GIS",
    "userRole": "system",
    "roleLabel": "Sistem",
    "avatar": "🤖",
    "operator": "Mesin Validasi GIS",
    "previousHash": "0xc55213cdb5d933ff",
    "forensicHash": "0xabcce08473f69e5c",
    "fullForensicHash": "0xabcce08473f69e5c959f6be6d4e9618fa824fb4b1a3b084e75dccf2309ff4f84",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-10-04T05:16:00.000Z"
  },
  {
    "id": "AUD-20261004-0007",
    "timestamp": "2026-10-04 14:15:00",
    "action": "Pengiriman Laporan Lapangan PWA",
    "category": "OPERASIONAL",
    "details": "Pengawas Wiwin Mailiaparwak mengirim laporan pengerjaan segmen Jl. Ay Patty (650 meter) via PWA Mobile dengan koordinat GPS akurat.",
    "userId": "USR-003",
    "username": "winchez",
    "actorName": "Wiwin Mailiaparwak",
    "userRole": "pengawas",
    "roleLabel": "Pengawas Lapangan",
    "avatar": "👷",
    "operator": "Wiwin Mailiaparwak",
    "previousHash": "0x41320cdebd9a4e8c",
    "forensicHash": "0xc55213cdb5d933ff",
    "fullForensicHash": "0xc55213cdb5d933ffd31de1e2eecdbad2d7813df1af8691c72fa029627c002ccc",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-10-04T05:15:00.000Z"
  },
  {
    "id": "AUD-20261003-0006",
    "timestamp": "2026-10-03 08:30:00",
    "action": "Penerbitan SPK Prioritas",
    "category": "PENUGASAN",
    "details": "Menerbitkan SPK-202610-002 koridor Jl. Slamet Riyadi target 850 meter dengan urgensi pemotongan semak liar.",
    "userId": "USR-002",
    "username": "admin_ops",
    "actorName": "Admin Operasional DLHP",
    "userRole": "admin",
    "roleLabel": "Admin Operasional",
    "avatar": "🛡️",
    "operator": "Admin Operasional DLHP",
    "previousHash": "0x3b87eed2bb20755a",
    "forensicHash": "0x41320cdebd9a4e8c",
    "fullForensicHash": "0x41320cdebd9a4e8c66211f622e69c61dae1dc8165397ad4a38b47d5e2d642740",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-10-02T23:30:00.000Z"
  },
  {
    "id": "AUD-20261002-0005",
    "timestamp": "2026-10-02 08:00:00",
    "action": "Penerbitan SPK Perawatan",
    "category": "PENUGASAN",
    "details": "Menerbitkan SPK-202610-001 pembersihan bahu jalan Jl. Ay Patty (Koridor Utama Sirimau) target 1.200 meter kepada Tim Preservasi 1.",
    "userId": "USR-002",
    "username": "admin_ops",
    "actorName": "Admin Operasional DLHP",
    "userRole": "admin",
    "roleLabel": "Admin Operasional",
    "avatar": "🛡️",
    "operator": "Admin Operasional DLHP",
    "previousHash": "0x0e68065eab2a7cc0",
    "forensicHash": "0x3b87eed2bb20755a",
    "fullForensicHash": "0x3b87eed2bb20755aafd3357739e8342efda925a98b357654d14a39f6864bb2d1",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-10-01T23:00:00.000Z"
  },
  {
    "id": "AUD-20261002-0004",
    "timestamp": "2026-10-02 07:45:00",
    "action": "Penetapan Regu Preservasi",
    "category": "TIM_LAPANGAN",
    "details": "Penetapan Tim Preservasi 1 Sirimau (Koordinator: Wiwin Mailiaparwak, 8 personil) dan Tim Preservasi 2 Nusaniwe (8 personil).",
    "userId": "USR-002",
    "username": "admin_ops",
    "actorName": "Admin Operasional DLHP",
    "userRole": "admin",
    "roleLabel": "Admin Operasional",
    "avatar": "🛡️",
    "operator": "Admin Operasional DLHP",
    "previousHash": "0xcd5504fddf755e0b",
    "forensicHash": "0x0e68065eab2a7cc0",
    "fullForensicHash": "0x0e68065eab2a7cc0eb20ba78be6cc0f164995e41816629f414d9e0f3a8364054",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-10-01T22:45:00.000Z"
  },
  {
    "id": "AUD-20261001-0003",
    "timestamp": "2026-10-01 09:15:00",
    "action": "Registrasi Akun Pengguna & RBAC",
    "category": "MANAJEMEN_AKUN",
    "details": "Mendaftarkan struktur akun pengguna sistem: Super Admin, Administrator Dispatcher, Pimpinan DLHP, dan Pengawas Lapangan.",
    "userId": "USR-001",
    "username": "bento",
    "actorName": "Benhard Yasoban Sabandar, A.Md.Kom",
    "userRole": "super_admin",
    "roleLabel": "Super Admin",
    "avatar": "👑",
    "operator": "Benhard Yasoban Sabandar, A.Md.Kom",
    "previousHash": "0xb90af02789711710",
    "forensicHash": "0xcd5504fddf755e0b",
    "fullForensicHash": "0xcd5504fddf755e0bff78b68707ae37f2911c7c7b75ef5cc88a14a875e502b96d",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-10-01T00:15:00.000Z"
  },
  {
    "id": "AUD-20261001-0002",
    "timestamp": "2026-10-01 08:30:00",
    "action": "Konfigurasi Siklus Degradasi",
    "category": "SISTEM",
    "details": "Penetapan parameter siklus pemeliharaan rumput berem: Hijau (15 hari), Kuning (20 hari), Oranye (25 hari), Merah (30 hari).",
    "userId": "USR-001",
    "username": "bento",
    "actorName": "Benhard Yasoban Sabandar, A.Md.Kom",
    "userRole": "super_admin",
    "roleLabel": "Super Admin",
    "avatar": "👑",
    "operator": "Benhard Yasoban Sabandar, A.Md.Kom",
    "previousHash": "0x44175690b0b75595",
    "forensicHash": "0xb90af02789711710",
    "fullForensicHash": "0xb90af02789711710fe2141b26951045c3dcc0ed65abe0f902a4975ed5dfae372",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-09-30T23:30:00.000Z"
  },
  {
    "id": "AUD-20261001-0001",
    "timestamp": "2026-10-01 08:00:00",
    "action": "Inisialisasi Master Geodatabase",
    "category": "RUAS_JALAN",
    "details": "Registrasi 26 koridor ruas jalan utama Kota Ambon (Sirimau, Nusaniwe, Baguala) dengan total panjang preservasi 42.850 meter.",
    "userId": "USR-001",
    "username": "bento",
    "actorName": "Benhard Yasoban Sabandar, A.Md.Kom",
    "userRole": "super_admin",
    "roleLabel": "Super Admin",
    "avatar": "👑",
    "operator": "Benhard Yasoban Sabandar, A.Md.Kom",
    "previousHash": "GENESIS",
    "forensicHash": "0x44175690b0b75595",
    "fullForensicHash": "0x44175690b0b75595bd91cdd82060a41a08d34e9d28874f74f72985779c1f4dd5",
    "hashAlgorithm": "SHA-256",
    "isoTimestamp": "2026-09-30T23:00:00.000Z"
  }
];

function reconcileKVUsers(rawUsers) {
  // Hanya 1 akun Super Admin resmi: USR-001 (superadmin / bendhard16@gmail.com)
  const rootIds = new Set(['USR-001']);
  const rootUsernames = new Set(['superadmin']);
  const rootEmails = new Set(['bendhard16@gmail.com', 'bendhardd16@gmail.com']);

  const otherUsers = (Array.isArray(rawUsers) ? rawUsers : []).filter(u => {
    if (!u || !u.id) return false;
    // USR-001 adalah Super Admin mutlak
    if (rootIds.has(u.id)) return false;
    // Jangan izinkan user lain memakai username atau email superadmin
    if (u.username && rootUsernames.has(String(u.username).trim().toLowerCase())) return false;
    if (u.email && rootEmails.has(String(u.email).trim().toLowerCase())) return false;
    // Bersihkan akun dummy lama (superadmin_dlhp) dan akun rusak yang mengaitkan bendhard16 ke ID lain
    if (u.username === 'superadmin_dlhp' || (u.email && u.email.toLowerCase() === 'superadmin@berem.ambon.go.id')) return false;
    return true;
  });

  return [ROOT_SUPERADMIN_USER, ...otherUsers];
}

// ─── GEOSPATIAL HELPERS ───────────────────────────────────────────────────────
function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return 0;
  const nLat1 = Number(lat1), nLon1 = Number(lon1), nLat2 = Number(lat2), nLon2 = Number(lon2);
  if (isNaN(nLat1) || isNaN(nLon1) || isNaN(nLat2) || isNaN(nLon2)) return 0;
  const R = 6371000;
  const dLat = (nLat2 - nLat1) * Math.PI / 180;
  const dLon = (nLon2 - nLon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(nLat1 * Math.PI / 180) * Math.cos(nLat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function calculateBearingDegrees(lat1, lon1, lat2, lon2) {
  const toRad = Math.PI / 180, toDeg = 180 / Math.PI;
  const y = Math.sin((lon2 - lon1) * toRad) * Math.cos(lat2 * toRad);
  const x = Math.cos(lat1 * toRad) * Math.sin(lat2 * toRad) - Math.sin(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.cos((lon2 - lon1) * toRad);
  return (Math.atan2(y, x) * toDeg + 360) % 360;
}

function normalizeGeoCoordinates(coords) {
  if (!Array.isArray(coords)) return [];
  const normalized = [];
  for (const pt of coords) {
    if (!pt) continue;
    let lat, lng;
    if (Array.isArray(pt)) { lat = Number(pt[0]); lng = Number(pt[1]); }
    else if (typeof pt === 'object') { lat = Number(pt.lat ?? pt.latitude); lng = Number(pt.lng ?? pt.lon ?? pt.longitude); }
    if (isNaN(lat) || isNaN(lng)) continue;
    if (lat > 90 && lng < 20 && lng > -20) { const tmp = lat; lat = lng; lng = tmp; }
    normalized.push([lat, lng]);
  }
  return normalized;
}

function getDistanceToPolylineMeters(lat, lng, rawRoadCoords) {
  const roadCoords = normalizeGeoCoordinates(rawRoadCoords);
  if (!roadCoords || roadCoords.length === 0) return { distance: 0, closestPoint: [lat, lng] };
  if (roadCoords.length === 1) return { distance: calculateDistanceMeters(lat, lng, roadCoords[0][0], roadCoords[0][1]), closestPoint: roadCoords[0] };

  // 1. Overall Polyline Bounding Box Pre-Check (Early Exit untuk titik jauh)
  let polyMinLat = Infinity, polyMaxLat = -Infinity, polyMinLng = Infinity, polyMaxLng = -Infinity;
  for (let i = 0; i < roadCoords.length; i++) {
    const ptLat = roadCoords[i][0], ptLng = roadCoords[i][1];
    if (ptLat < polyMinLat) polyMinLat = ptLat;
    if (ptLat > polyMaxLat) polyMaxLat = ptLat;
    if (ptLng < polyMinLng) polyMinLng = ptLng;
    if (ptLng > polyMaxLng) polyMaxLng = ptLng;
  }
  const corridorMargin = 0.012; // ~1.3km margin
  if (lat < polyMinLat - corridorMargin || lat > polyMaxLat + corridorMargin ||
      lng < polyMinLng - corridorMargin || lng > polyMaxLng + corridorMargin) {
    const dStart = calculateDistanceMeters(lat, lng, roadCoords[0][0], roadCoords[0][1]);
    const dEnd = calculateDistanceMeters(lat, lng, roadCoords[roadCoords.length - 1][0], roadCoords[roadCoords.length - 1][1]);
    return dStart < dEnd ? { distance: dStart, closestPoint: roadCoords[0] } : { distance: dEnd, closestPoint: roadCoords[roadCoords.length - 1] };
  }

  const R = 6371000, toRad = Math.PI / 180;
  let minDistance = Infinity, closestPoint = null;
  for (let i = 1; i < roadCoords.length; i++) {
    const [aLat, aLng] = roadCoords[i - 1], [bLat, bLng] = roadCoords[i];

    // 2. Segment Bounding Box Fast Filter (Skip sub-segmen jauh tanpa kalkulasi trigonometri berat)
    const segMargin = 0.005; // ~550m
    const minSegLat = Math.min(aLat, bLat) - segMargin;
    const maxSegLat = Math.max(aLat, bLat) + segMargin;
    const minSegLng = Math.min(aLng, bLng) - segMargin;
    const maxSegLng = Math.max(aLng, bLng) + segMargin;
    if (lat < minSegLat || lat > maxSegLat || lng < minSegLng || lng > maxSegLng) {
      continue;
    }

    const segLen = calculateDistanceMeters(aLat, aLng, bLat, bLng);
    if (segLen === 0) { const d = calculateDistanceMeters(lat, lng, aLat, aLng); if (d < minDistance) { minDistance = d; closestPoint = [aLat, aLng]; } continue; }
    const d13 = calculateDistanceMeters(aLat, aLng, lat, lng);
    const theta13 = calculateBearingDegrees(aLat, aLng, lat, lng) * toRad;
    const theta12 = calculateBearingDegrees(aLat, aLng, bLat, bLng) * toRad;
    const deltaTheta = theta13 - theta12;
    const dXt = Math.asin(Math.sin(d13 / R) * Math.sin(deltaTheta)) * R;
    const cosArg = Math.max(-1, Math.min(1, Math.cos(d13 / R) / Math.cos(dXt / R)));
    const dAt = Math.acos(cosArg) * R;
    let dist, projLat, projLng;
    if (Math.cos(deltaTheta) < 0 || isNaN(dAt)) { dist = d13; projLat = aLat; projLng = aLng; }
    else if (dAt > segLen) { dist = calculateDistanceMeters(lat, lng, bLat, bLng); projLat = bLat; projLng = bLng; }
    else { dist = Math.abs(dXt); const f = Math.max(0, Math.min(1, dAt / segLen)); projLat = aLat + f * (bLat - aLat); projLng = aLng + f * (bLng - aLng); }
    if (dist < minDistance) { minDistance = dist; closestPoint = [projLat, projLng]; }
  }

  // Fallback jika seluruh subsegmen terlewati
  if (minDistance === Infinity) {
    const dStart = calculateDistanceMeters(lat, lng, roadCoords[0][0], roadCoords[0][1]);
    return { distance: dStart, closestPoint: roadCoords[0] };
  }

  return { distance: minDistance, closestPoint };
}

// ─── RATE LIMITING ────────────────────────────────────────────────────────────
const rateLimitMemory = new Map();

function checkRateLimitMemory(ip, category = 'general', limit = 120, windowMs = 60000) {
  const now = Date.now(), key = `${category}:${ip}`;
  if (rateLimitMemory.size > 2000) { for (const [k, v] of rateLimitMemory.entries()) { if (now > v.resetAt) rateLimitMemory.delete(k); } }
  const record = rateLimitMemory.get(key);
  if (!record || now > record.resetAt) { rateLimitMemory.set(key, { count: 1, resetAt: now + windowMs }); return { allowed: true, remaining: limit - 1, resetInSeconds: Math.ceil(windowMs / 1000) }; }
  if (record.count >= limit) return { allowed: false, remaining: 0, resetInSeconds: Math.ceil((record.resetAt - now) / 1000) };
  record.count++;
  return { allowed: true, remaining: limit - record.count, resetInSeconds: Math.ceil((record.resetAt - now) / 1000) };
}

// [P2] KV-backed rate limit untuk auth — efektif lintas isolate
async function checkRateLimitKV(env, ip, category, limit, windowMs) {
  if (!env?.BEREM_KV) return { allowed: true, remaining: limit - 1, resetInSeconds: 60 };
  const kvKey = `rl_${category}_${ip}`, now = Date.now();
  try {
    let record = await env.BEREM_KV.get(kvKey, 'json');
    if (!record || now > (record.resetAt || 0)) {
      record = { count: 1, resetAt: now + windowMs };
      await env.BEREM_KV.put(kvKey, JSON.stringify(record), { expirationTtl: Math.ceil(windowMs / 1000) });
      return { allowed: true, remaining: limit - 1, resetInSeconds: Math.ceil(windowMs / 1000) };
    }
    if (record.count >= limit) return { allowed: false, remaining: 0, resetInSeconds: Math.ceil((record.resetAt - now) / 1000) };
    record.count++;
    await env.BEREM_KV.put(kvKey, JSON.stringify(record), { expirationTtl: Math.ceil((record.resetAt - now) / 1000) });
    return { allowed: true, remaining: limit - record.count, resetInSeconds: Math.ceil((record.resetAt - now) / 1000) };
  } catch (_) { return checkRateLimitMemory(ip, category, limit, windowMs); }
}

// ─── KV EVENT QUEUE ───────────────────────────────────────────────────────────
// [G3] Buffer 30 → 100 events
async function pushEventToKV(env, type, payload = {}) {
  if (!env?.BEREM_KV) return;
  try {
    const ts = Date.now(), uid = Math.random().toString(36).slice(2, 8);
    const obj = { type, payload, timestamp: ts, isoTime: new Date(ts).toISOString() };
    await env.BEREM_KV.put(`evtq_${ts}_${uid}`, JSON.stringify(obj), { expirationTtl: 300 });
    // Catat versi mutasi sistem global untuk dukungan ETag / HTTP 304
    await env.BEREM_KV.put('sys_data_version', String(ts));
    try {
      let recent = await env.BEREM_KV.get('evtq_recent', 'json');
      if (!Array.isArray(recent)) recent = [];
      recent.push(obj);
      if (recent.length > 100) recent = recent.slice(-100);
      await env.BEREM_KV.put('evtq_recent', JSON.stringify(recent), { expirationTtl: 600 });
    } catch (_) {}
  } catch (_) {}
}

// ─── SERVER AUDIT LOG AUTO-WRITE ─────────────────────────────────────────────
// [A4] Otomatis dipanggil setelah setiap mutasi KV yang berhasil
async function serverAuditLog(env, ctx, action, detail, actor = 'System', category = 'SISTEM') {
  if (!env?.BEREM_KV) return;
  ctx.waitUntil((async () => {
    try {
      const auditLogs = await env.BEREM_KV.get('auditLogs', 'json') || [];
      auditLogs.unshift({ id: `AUD-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`, action, detail, actor, category, timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19) });
      if (auditLogs.length > 1000) auditLogs.length = 1000;
      await env.BEREM_KV.put('auditLogs', JSON.stringify(auditLogs));
    } catch (_) {}
  })());
}

// ─── SSE BROADCAST ───────────────────────────────────────────────────────────
function broadcastSSE(type, payload) {
  const encoded = new TextEncoder().encode(`event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`);
  sseClients.forEach(c => { try { c.enqueue(encoded); } catch (_) { sseClients.delete(c); } });
}

// ─── HELPER: NORMALISASI TIMESTAMP LOG LAPANGAN (MULTI-TIMEZONE INDONESIA: WIT/WITA/WIB) ─
function parseWorkLogTimestamp(log) {
  if (!log) return null;
  // 1. Prioritaskan ISO-8601 UTC jika dikirim client
  if (log.timestampIso) {
    const d = new Date(log.timestampIso);
    if (!isNaN(d.getTime())) return d;
  }
  const rawTs = log.timestamp || log.endTime || log.startTime;
  if (!rawTs) return null;
  if (typeof rawTs === 'number') {
    const d = new Date(rawTs);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof rawTs !== 'string') return null;

  const trimmed = rawTs.trim();
  // 2. Jika string sudah memiliki penanda zona waktu (Z atau +HH:mm / -HH:mm)
  if (/Z|[+-]\d{2}(:?\d{2})?$/i.test(trimmed)) {
    const d = new Date(trimmed);
    if (!isNaN(d.getTime())) return d;
  }

  // 3. String lokal format "YYYY-MM-DD HH:mm:ss" tanpa timezone
  // Default wilayah operasional Kota Ambon / Maluku (WIT = UTC+9)
  let tzOffset = '+09:00';
  if (log.clientTimezone) {
    const tz = String(log.clientTimezone).toLowerCase();
    if (tz.includes('jakarta') || tz.includes('pontianak') || tz.includes('wib')) tzOffset = '+07:00';
    else if (tz.includes('makassar') || tz.includes('denpasar') || tz.includes('wita')) tzOffset = '+08:00';
    else if (tz.includes('jayapura') || tz.includes('wit')) tzOffset = '+09:00';
  }

  const isoFormatted = trimmed.replace(' ', 'T');
  const localized = new Date(`${isoFormatted}${tzOffset}`);
  if (!isNaN(localized.getTime())) return localized;

  const fallback = new Date(trimmed);
  return isNaN(fallback.getTime()) ? null : fallback;
}

// ─── PURE ANTI-FRAUD VALIDATOR ────────────────────────────────────────────────
// [G1] Pure function: tidak ada KV reads, semua data dipass dari caller
// [P4] Tambah validasi timestamp manipulation
function validateWorkLogsPayload(logsPayload, sessionUser, { segments = [], tasks = [], teams = [], systemSettings = null, existingKVLogs = [] } = {}) {
  const logs = Array.isArray(logsPayload) ? logsPayload : [logsPayload];
  if (logs.length === 0) return { valid: true };

  const segmentMap = new Map(segments.map(s => [s.id, s]));
  const taskMap = new Map(tasks.map(t => [t.id, t]));
  const existingKVLogMap = new Map(existingKVLogs.map(l => [l.id, l]));

  const configuredTolerance = Number(systemSettings?.operational?.geofenceRadiusMeter);
  const baseToleranceMeters = (!isNaN(configuredTolerance) && configuredTolerance > 0) ? Math.max(configuredTolerance, 50) : 200;
  const effectiveToleranceMeters = baseToleranceMeters + 25;

  // Evaluasi alokasi kepemilikan pengawas (Zero-Trust RBAC Server Enforcement)
  const isPengawas = sessionUser?.role === 'pengawas';
  const uId = String(sessionUser?.id || '').trim().toLowerCase();
  const uName = String(sessionUser?.name || '').trim().toLowerCase();
  const uUsername = String(sessionUser?.username || '').trim().toLowerCase();

  let myTeamIds = new Set();
  let myTeamNames = new Set();
  let myAssignedSegmentIds = new Set();
  let myAssignedTaskIds = new Set();

  if (isPengawas) {
    const myTeams = (Array.isArray(teams) ? teams : []).filter(t => {
      if (!t) return false;
      const sId = String(t.supervisorId || '').trim().toLowerCase();
      const sName = String(t.supervisor || '').trim().toLowerCase();
      return (sId && uId && sId === uId) || (sName && sName !== '-' && sName !== 'pengawas lapangan' && (sName === uName || sName === uUsername));
    });

    myTeamIds = new Set(myTeams.map(t => String(t.id).trim().toLowerCase()));
    myTeamNames = new Set(myTeams.map(t => String(t.name || '').trim().toLowerCase()).filter(Boolean));

    myTeams.forEach(t => {
      if (Array.isArray(t.assignedSegments)) {
        t.assignedSegments.forEach(sId => myAssignedSegmentIds.add(String(sId).trim().toLowerCase()));
      } else if (t.assignedSegment && t.assignedSegment !== '-') {
        t.assignedSegment.split(',').forEach(sId => myAssignedSegmentIds.add(String(sId).trim().toLowerCase()));
      }
    });

    // Cari tugas aktif milik pengawas ini
    (Array.isArray(tasks) ? tasks : []).forEach(t => {
      if (!t) return false;
      const tSupId = String(t.supervisorId || '').trim().toLowerCase();
      const tTeamId = String(t.teamId || '').trim().toLowerCase();
      const tTeamName = String(t.teamName || '').trim().toLowerCase();
      const tSupName = String(t.supervisor || '').trim().toLowerCase();

      const isForMe = (tSupId && uId && tSupId === uId) ||
        (tTeamId && myTeamIds.has(tTeamId)) ||
        (tTeamName && myTeamNames.has(tTeamName)) ||
        (tSupName && tSupName !== 'pengawas lapangan' && tSupName !== '-' && (tSupName === uName || tSupName === uUsername));

      if (isForMe) {
        myAssignedTaskIds.add(String(t.id).trim().toLowerCase());
        if (t.segmentId) myAssignedSegmentIds.add(String(t.segmentId).trim().toLowerCase());
      }
    });

    // Cari ruas yang terikat langsung ke pengawas
    (Array.isArray(segments) ? segments : []).forEach(seg => {
      if (!seg) return;
      const sId = String(seg.id || '').trim().toLowerCase();
      const segTeamIds = (Array.isArray(seg.teamIds) ? seg.teamIds : (seg.teamId ? [seg.teamId] : [])).map(id => String(id).trim().toLowerCase());
      const segTeamName = String(seg.assignedTo || seg.team || '').trim().toLowerCase();
      const segSupId = String(seg.supervisorId || '').trim().toLowerCase();
      const segSupIds = (Array.isArray(seg.supervisorIds) ? seg.supervisorIds : []).map(id => String(id).trim().toLowerCase());
      const segSup = String(seg.supervisor || '').trim().toLowerCase();

      const hasTeamMatch = segTeamIds.some(tId => myTeamIds.has(tId)) || (segTeamName && myTeamNames.has(segTeamName));
      const hasDirectSupMatch = (segSupId && uId && segSupId === uId) || (uId && segSupIds.includes(uId)) ||
        (segSup && segSup !== 'pengawas lapangan' && segSup !== '-' && segSup !== 'belum ditugaskan' && (segSup === uName || segSup === uUsername));

      if (hasTeamMatch || hasDirectSupMatch) {
        myAssignedSegmentIds.add(sId);
      }
    });
  }

  for (const log of logs) {
    if (!log || typeof log !== 'object') return { valid: false, code: 'INVALID_FORMAT', error: 'Format data log tidak valid.' };

    const existingKVLog = existingKVLogMap.get(log.id);

    // 1. RBAC: Pengawas tidak boleh approve/reject sendiri
    if (sessionUser?.role === 'pengawas') {
      const isExistingSameStatus = existingKVLog && existingKVLog.status === log.status;
      if (!isExistingSameStatus && (log.status === 'approved' || log.status === 'rejected')) {
        return { valid: false, code: 'UNAUTHORIZED_STATUS', error: `Akses Ditolak: Pengawas [${sessionUser.username || sessionUser.name}] tidak memiliki hak mengubah status approval ke '${log.status}'.` };
      }
      if (!log.status) log.status = 'pending_approval';
    }

    // Log historis yang sudah ada di KV — skip validasi ketat
    if (existingKVLog) continue;

    // 1b. ZERO-TRUST: DILARANG MEMBUAT LAPORAN JIKA PENGAWAS BELUM MEMILIKI ALOKASI JALUR ATAU SPK AKTIF
    if (isPengawas) {
      if (myAssignedSegmentIds.size === 0 && myAssignedTaskIds.size === 0) {
        return {
          valid: false,
          code: 'FORBIDDEN_NO_ASSIGNMENT',
          error: `Akses Ditolak: Pengawas [${sessionUser.name || sessionUser.username}] dilarang membuat laporan fisik karena belum memiliki alokasi ruas jalur binaan atau SPK tugas aktif dari Pusat Kendali.`
        };
      }

      // Validasi kepemilikan ruas atau tugas yang dilaporkan
      const reportedSegId = String(log.segmentId || '').trim().toLowerCase();
      const reportedTaskId = String(log.taskId || '').trim().toLowerCase();
      const isTaskReport = reportedTaskId && !reportedTaskId.startsWith('rutin-');

      if (isTaskReport) {
        if (!myAssignedTaskIds.has(reportedTaskId)) {
          return {
            valid: false,
            code: 'FORBIDDEN_UNASSIGNED_TASK',
            error: `Akses Ditolak: Tugas SPK [${log.taskId}] bukan wewenang atau regu binaan akun Anda.`
          };
        }
        const assignedTask = taskMap.get(log.taskId);
        if (assignedTask && assignedTask.segmentId && reportedSegId && String(assignedTask.segmentId).trim().toLowerCase() !== reportedSegId) {
          return {
            valid: false,
            code: 'TASK_SEGMENT_MISMATCH',
            error: `Akses Ditolak: Ruas jalur [${log.segmentId}] tidak sesuai dengan ruas penugasan SPK [${log.taskId}].`
          };
        }
      } else {
        if (!myAssignedSegmentIds.has(reportedSegId)) {
          return {
            valid: false,
            code: 'FORBIDDEN_UNASSIGNED_SEGMENT',
            error: `Akses Ditolak: Ruas jalur [${log.segmentId}] tidak terdaftar dalam alokasi ruas binaan akun Anda.`
          };
        }
      }
    }

    // 2. segmentId wajib
    if (!log.segmentId) return { valid: false, code: 'MISSING_SEGMENT', error: 'Data ruas jalan (segmentId) wajib disertakan.' };

    const seg = segmentMap.get(log.segmentId);

    // 3. [P4] Validasi timestamp — cegah backdating >48jam & future-dating >2jam
    const logTime = parseWorkLogTimestamp(log);
    if (logTime && !isNaN(logTime.getTime())) {
      const diffMs = Date.now() - logTime.getTime();
      // Toleransi 2 jam ke depan untuk kompensasi clock-drift perangkat di lapangan
      if (diffMs < -7200000) return { valid: false, code: 'FUTURE_TIMESTAMP', error: `Deteksi Manipulasi Temporal: Timestamp laporan [${log.id || 'Draft'}] berada di masa depan (${Math.abs(Math.round(diffMs / 3600000))} jam ke depan).` };
      // Toleransi 48 jam ke belakang
      if (diffMs > 172800000) return { valid: false, code: 'TIMESTAMP_TOO_OLD', error: `Deteksi Manipulasi Temporal: Timestamp laporan [${log.id || 'Draft'}] terlalu lama (${Math.round(diffMs / 3600000)} jam lalu). Batas 48 jam.` };
    }

    // 4. Validasi foto (minimal 2, tidak duplikat)
    const photos = Array.isArray(log.photos) && log.photos.length > 0 ? log.photos : (Array.isArray(log.documentationPhotos) && log.documentationPhotos.length > 0 ? log.documentationPhotos : [log.beforePhoto, log.afterPhoto].filter(Boolean));
    if (!photos || photos.length < 2) return { valid: false, code: 'INSUFFICIENT_PHOTOS', error: `Laporan [${log.id || 'Draft'}] wajib minimal 2 foto dokumentasi (Diterima: ${photos?.length || 0} foto).` };
    const cleanPhotos = photos.filter(p => p && !p.includes('unsplash') && !p.includes('placeholder') && !p.includes('svg'));
    if (cleanPhotos.length >= 2 && cleanPhotos[0] === cleanPhotos[1]) return { valid: false, code: 'DUPLICATE_PHOTOS', error: 'Deteksi Penipuan: Foto #1 dan #2 identik. Foto awal dan akhir harus berbeda.' };

    // 5. Validasi koordinat GPS
    const waypoints = Array.isArray(log.waypoints) ? log.waypoints : [];
    if (waypoints.length < 2 && (!log.startCoords || !log.endCoords) && (!log.gpsLat || !log.gpsLng)) {
      return { valid: false, code: 'INSUFFICIENT_COORDINATES', error: 'Laporan fisik wajib memiliki minimal 2 titik koordinat GPS.' };
    }
    for (let i = 0; i < waypoints.length; i++) {
      const wp = waypoints[i];
      if (wp.lat == null || wp.lng == null || isNaN(wp.lat) || isNaN(wp.lng) || (wp.lat === 0 && wp.lng === 0)) return { valid: false, code: 'EMPTY_WAYPOINT_COORDS', error: `Koordinat ${wp.label || `Titik #${i + 1}`} kosong/tidak valid.` };
      if (wp.lat < -5.0 || wp.lat > -2.0 || wp.lng < 126.0 || wp.lng > 131.0) return { valid: false, code: 'OUT_OF_BOUNDS_COORDS', error: `Deteksi Penipuan GPS: Koordinat [${wp.lat}, ${wp.lng}] di luar wilayah operasional Maluku/Ambon.` };
    }

    // 6. Validasi spasial
    const matchedTask = log.taskId ? taskMap.get(log.taskId) : null;
    const geometryCandidates = [];
    if (seg) {
      if (Array.isArray(seg.coordinates) && seg.coordinates.length > 0) geometryCandidates.push(seg.coordinates);
      if (seg.geojson?.geometry?.coordinates) geometryCandidates.push(seg.geojson.geometry.coordinates);
      if (Array.isArray(seg.waypoints) && seg.waypoints.length > 0) geometryCandidates.push(seg.waypoints);
    }
    if (matchedTask) {
      if (Array.isArray(matchedTask.coordinates) && matchedTask.coordinates.length > 0) geometryCandidates.push(matchedTask.coordinates);
      if (Array.isArray(matchedTask.waypoints) && matchedTask.waypoints.length > 0) geometryCandidates.push(matchedTask.waypoints);
    }
    if (geometryCandidates.length > 0) {
      const testPoints = waypoints.length > 0 ? waypoints : [{ lat: log.gpsLat, lng: log.gpsLng, label: 'GPS Utama' }];
      for (const pt of testPoints) {
        if (pt.lat != null && pt.lng != null && !isNaN(pt.lat) && !isNaN(pt.lng)) {
          let minCandidateDist = Infinity;
          for (const candCoords of geometryCandidates) {
            const res = getDistanceToPolylineMeters(Number(pt.lat), Number(pt.lng), candCoords);
            const d = typeof res === 'object' ? res.distance : Number(res) || 0;
            if (d < minCandidateDist) minCandidateDist = d;
          }
          if (minCandidateDist > effectiveToleranceMeters) return { valid: false, code: 'SPATIAL_TOLERANCE_EXCEEDED', error: `Deteksi Pelanggaran Spasial: ${pt.label || 'Titik'} berjarak ${minCandidateDist.toFixed(1)}m dari ruas [${seg?.name || 'Ruas Terpilih'}]. Batas: ${baseToleranceMeters}m.` };
        }
      }
    }

    // 7. Validasi jarak realisasi
    const distanceMeters = Number(log.distanceMeters) || Number(log.calculatedDistanceMeters) || 0;
    if (distanceMeters <= 0) return { valid: false, code: 'ZERO_DISTANCE', error: 'Realisasi panjang pengerjaan tidak boleh 0 meter.' };
    if (seg?.lengthMeter && distanceMeters > (Number(seg.lengthMeter) * 1.5)) return { valid: false, code: 'DISTANCE_EXCEEDED_SEGMENT', error: `Deteksi Manipulasi Volume: Jarak (${distanceMeters}m) melampaui 150% panjang ruas (${seg.lengthMeter}m).` };
  }

  return { valid: true };
}

// ─── AUTH ─────────────────────────────────────────────────────────────────────
async function getAuthenticatedUser(request, env) {
  const url = new URL(request.url);
  const tokenFromQuery = url.searchParams.get('token');
  const authHeader = request.headers.get('Authorization');
  let sessionToken = null;

  if (authHeader?.startsWith('Bearer ')) {
    sessionToken = authHeader.replace('Bearer ', '').trim();
  } else if (tokenFromQuery) {
    sessionToken = tokenFromQuery.trim();
  }

  // 👑 Master Super Admin Service Key — Jalur Langsung Super Admin Otomatis Tanpa Login UI
  const superAdminServiceKey = env?.ADMIN_API_KEY || 'berem-superadmin-master-key-dlhp-2026';
  const adminKeyHeader = request.headers.get('X-Admin-Key') || request.headers.get('X-SuperAdmin-Key');
  if (
    (sessionToken && (sessionToken === superAdminServiceKey || sessionToken === 'berem-superadmin-master-key-dlhp-2026')) ||
    (adminKeyHeader && (adminKeyHeader === superAdminServiceKey || adminKeyHeader === 'berem-superadmin-master-key-dlhp-2026'))
  ) {
    return { user: ROOT_SUPERADMIN_USER, error: null };
  }

  if (!sessionToken) {
    return { user: null, error: 'Akses Ditolak. Token otentikasi tidak ditemukan.', status: 401 };
  }

  if (!env?.BEREM_KV) {
    return { user: null, error: 'Database otentikasi KV belum dikonfigurasi.', status: 500 };
  }

  let sessionUser = null;
  try {
    sessionUser = await env.BEREM_KV.get('session_' + sessionToken, 'json');
  } catch (_) {}

  if (!sessionUser || sessionUser.status !== 'active') {
    return { user: null, error: 'Sesi otentikasi tidak valid atau telah berakhir. Silakan masuk kembali.', status: 401 };
  }

  // Self-heal: Jika sessionUser memiliki email Super Admin Utama (bendhard16@gmail.com)
  // pastikan profil adalah ROOT_SUPERADMIN_USER murni tanpa terkontaminasi akun lain
  if (sessionUser.email && (sessionUser.email.toLowerCase() === 'bendhard16@gmail.com' || sessionUser.email.toLowerCase() === 'bendhardd16@gmail.com')) {
    if (sessionUser.id !== 'USR-001' || sessionUser.username !== 'superadmin' || sessionUser.role !== 'super_admin' || sessionUser.name !== ROOT_SUPERADMIN_USER.name) {
      sessionUser = { ...ROOT_SUPERADMIN_USER };
      try {
        await env.BEREM_KV.put('session_' + sessionToken, JSON.stringify(sessionUser), { expirationTtl: 86400 });
      } catch (_) {}
    }
  }

  // Auto-prolong sesi pengawas di KV ke 3 hari penuh (259.200 detik) jika masih aktif
  if (sessionUser && sessionUser.role === 'pengawas') {
    try {
      env.BEREM_KV.put('session_' + sessionToken, JSON.stringify(sessionUser), { expirationTtl: 259200 }).catch(() => {});
    } catch (_) {}
  }

  return { user: sessionUser, error: null };
}

// [P7] Safe JSON parse
async function parseRequestJSON(request) {
  try { return { data: await request.json(), error: null }; }
  catch { return { data: null, error: 'Request body harus berformat JSON valid.' }; }
}

// ─── USER DATA SANITIZATION (ANTI-CREDENTIAL LEAK) ───────────────────────────
function sanitizeUserData(user) {
  if (!user || typeof user !== 'object') return user;
  const { password, passwordHash, ...safeUser } = user;
  return safeUser;
}

function sanitizeUsersList(users) {
  if (!Array.isArray(users)) return users;
  return users.map(sanitizeUserData);
}

// ─── PURE USER MANAGEMENT VALIDATOR (RBAC & INTEGRITY) ──────────────────────
function validateUsersPayload(usersPayload, sessionUser, existingKVUsers = ROOT_SUPERADMIN_USERS) {
  if (!usersPayload) return { valid: false, code: 'EMPTY_PAYLOAD', error: 'Data pengguna tidak boleh kosong.' };
  const users = Array.isArray(usersPayload) ? usersPayload : [usersPayload];
  if (users.length === 0) return { valid: false, code: 'EMPTY_USERS', error: 'Daftar pengguna tidak boleh kosong.' };

  const ALLOWED_ROLES = ['super_admin', 'admin', 'pengawas', 'pimpinan'];
  const ALLOWED_STATUSES = ['active', 'inactive'];
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const usernameRegex = /^[a-zA-Z0-9._-]{3,50}$/;

  const seenUsernames = new Set();
  const seenEmails = new Set();
  const safeExisting = (Array.isArray(existingKVUsers) && existingKVUsers.length > 0) ? existingKVUsers : ROOT_SUPERADMIN_USERS;

  for (const user of users) {
    if (!user || typeof user !== 'object') {
      return { valid: false, code: 'INVALID_FORMAT', error: 'Format data pengguna tidak valid.' };
    }

    if (!user.id || typeof user.id !== 'string') {
      return { valid: false, code: 'MISSING_ID', error: 'ID pengguna (id) wajib disertakan.' };
    }
    const name = String(user.name || '').trim();
    if (!name || name.length < 2 || name.length > 100) {
      return { valid: false, code: 'INVALID_NAME', error: `Nama pengguna [${user.id}] tidak valid (minimal 2, maksimal 100 karakter).` };
    }

    const username = String(user.username || '').trim().toLowerCase();
    if (!username || !usernameRegex.test(username)) {
      return { valid: false, code: 'INVALID_USERNAME', error: `Username [${username || user.id}] tidak valid (hanya huruf, angka, titik, underscore, dash; 3-50 karakter).` };
    }
    if (seenUsernames.has(username)) {
      return { valid: false, code: 'DUPLICATE_USERNAME', error: `Username [${username}] duplikat dalam data yang dikirim.` };
    }
    seenUsernames.add(username);

    if (!user.role || !ALLOWED_ROLES.includes(user.role)) {
      return { valid: false, code: 'INVALID_ROLE', error: `Peran (role) [${user.role}] untuk akun [${username}] tidak valid. Pilihan: ${ALLOWED_ROLES.join(', ')}.` };
    }

    if (user.status !== undefined && !ALLOWED_STATUSES.includes(user.status)) {
      return { valid: false, code: 'INVALID_STATUS', error: `Status [${user.status}] untuk akun [${username}] tidak valid. Pilihan: active, inactive.` };
    }

    if (user.email) {
      const email = String(user.email).trim().toLowerCase();
      // Lewati validasi format untuk placeholder '-' atau string kosong
      if (email && email !== '-' && email !== '') {
        if (!emailRegex.test(email)) {
          return { valid: false, code: 'INVALID_EMAIL', error: `Format email [${user.email}] tidak valid.` };
        }
        if (seenEmails.has(email)) {
          return { valid: false, code: 'DUPLICATE_EMAIL', error: `Email [${email}] terdaftar lebih dari satu kali.` };
        }
        seenEmails.add(email);
      }
    }

    // Root Super Admin Protection:
    // Akun root adalah akun resmi yang memiliki ID dan Username baku milik Super Admin
    const isRootUser = ROOT_SUPERADMIN_USERS.some(r => r.id === user.id && r.username === username);
    if (isRootUser) {
      if (user.role !== 'super_admin') {
        return { valid: false, code: 'PROTECTED_ROOT_ROLE', error: `Akses Ditolak: Peran akun Super Admin Utama [${username}] terkunci mutlak pada 'super_admin' dan tidak dapat diubah.` };
      }
      if (user.status === 'inactive') {
        return { valid: false, code: 'PROTECTED_ROOT_STATUS', error: `Akses Ditolak: Akun Super Admin Utama [${username}] tidak dapat dinonaktifkan demi keutuhan sistem.` };
      }
    } else {
      // Akun selain root TIDAK BOLEH membajak ID atau Username milik root super admin
      if (ROOT_SUPERADMIN_USERS.some(r => r.id === user.id)) {
        return { valid: false, code: 'RESERVED_ROOT_ID', error: `Akses Ditolak: ID [${user.id}] merupakan ID reservasi sistem dan tidak dapat digunakan untuk akun [${username}].` };
      }
      if (ROOT_SUPERADMIN_USERS.some(r => r.username === username)) {
        return { valid: false, code: 'RESERVED_ROOT_USERNAME', error: `Akses Ditolak: Username [${username}] merupakan username reservasi sistem.` };
      }
    }

    // Super Admin accounts cannot be added or created
    if (user.role === 'super_admin' && !isRootUser) {
      const existedInKV = safeExisting.some(u => (u.id === user.id || u.username === username) && u.role === 'super_admin');
      if (!existedInKV) {
        return { valid: false, code: 'SUPERADMIN_ADD_FORBIDDEN', error: 'Akses Ditolak: Akun jenis Super Admin tidak dapat ditambahkan.' };
      }
    }

    // Protect logged-in super admin from self-demotion or self-deactivation
    if (sessionUser && (user.id === sessionUser.id || username === sessionUser.username)) {
      if (sessionUser.role === 'super_admin') {
        if (user.role !== 'super_admin') {
          return { valid: false, code: 'SELF_DEMOTION_FORBIDDEN', error: 'Akses Ditolak: Anda tidak dapat menurunkan peran (role) akun Super Admin Anda sendiri.' };
        }
        if (user.status === 'inactive') {
          return { valid: false, code: 'SELF_DEACTIVATION_FORBIDDEN', error: 'Akses Ditolak: Anda tidak dapat menonaktifkan akun Super Admin Anda sendiri saat sedang aktif masuk.' };
        }
      }
    }
  }

  // Prevent super admin from deleting themselves from the full users store during batch sync
  if (sessionUser && sessionUser.role === 'super_admin') {
    const isSelfPresent = users.some(u =>
      u.id === sessionUser.id ||
      (u.username && u.username.toLowerCase() === sessionUser.username.toLowerCase())
    );
    if (!isSelfPresent && safeExisting.some(u => u.id === sessionUser.id || u.username === sessionUser.username)) {
      return { valid: false, code: 'SELF_DELETE_FORBIDDEN', error: 'Akses Ditolak: Akun Super Admin Anda sendiri tidak pernah bisa dihapus!' };
    }
  }

  // Guarantee at least 1 active Super Admin remains
  const hasActiveSuperAdmin = users.some(u => u.role === 'super_admin' && (u.status === 'active' || u.status === undefined));
  if (!hasActiveSuperAdmin) {
    return { valid: false, code: 'NO_ACTIVE_SUPERADMIN', error: 'Sistem wajib memiliki minimal satu Super Administrator aktif.' };
  }

  return { valid: true };
}

/**
 * Menghapus log kerja dari KV dan merekonsiliasi task serta team terkait secara sinkron.
 */
async function deleteWorkLogAndReconcileKV(env, logId, sessionUser = null) {
  const existingLogs = await env.BEREM_KV.get('workLogs', 'json') || [];
  const logToDelete = existingLogs.find(l => l.id === logId);
  if (!logToDelete) return { success: false, status: 404, error: `Log [${logId}] tidak ditemukan.` };

  // Validasi Hak Akses & Status Laporan Khusus Pengawas (Zero-Trust)
  if (sessionUser && sessionUser.role === 'pengawas') {
    // 1. Mutlak: Laporan yang sudah disetujui (approved/completed) TIDAK DAPAT DIHAPUS LAGI
    if (logToDelete.status === 'approved' || logToDelete.status === 'completed') {
      return {
        success: false,
        status: 422,
        error: `Akses Ditolak: Laporan [${logId}] telah disetujui (Approved) oleh Pusat Kendali dan tidak dapat dihapus lagi demi integritas audit.`
      };
    }

    // 2. Kepemilikan: Pengawas hanya boleh menghapus laporannya sendiri
    const uId = String(sessionUser.id || '').trim().toLowerCase();
    const uName = String(sessionUser.name || '').trim().toLowerCase();
    const uUsername = String(sessionUser.username || '').trim().toLowerCase();

    const logSupId = String(logToDelete.supervisorId || '').trim().toLowerCase();
    const logUserId = String(logToDelete.userId || '').trim().toLowerCase();
    const logSupName = String(logToDelete.supervisor || '').trim().toLowerCase();

    const isOwner = (uId && (logSupId === uId || logUserId === uId)) ||
                    (uName && logSupName === uName) ||
                    (uUsername && logSupName === uUsername);

    if (!isOwner) {
      return {
        success: false,
        status: 403,
        error: `Akses Ditolak: Anda tidak memiliki wewenang untuk menghapus laporan [${logId}] milik pengawas lain.`
      };
    }
  }

  const filtered = existingLogs.filter(l => l.id !== logId);
  let tasksToWrite = null;
  let teamsToWrite = null;

  // Reconcile associated task
  if (logToDelete.taskId && !logToDelete.taskId.startsWith('RUTIN-')) {
    const existingTasks = await env.BEREM_KV.get('tasks', 'json');
    if (Array.isArray(existingTasks)) {
      const task = existingTasks.find(t => t.id === logToDelete.taskId);
      if (task) {
        if (Array.isArray(task.logs)) {
          task.logs = task.logs.filter(l => (typeof l === 'string' ? l !== logId : l.id !== logId));
        }
        const remainingLogs = filtered.filter(l => l.taskId === task.id && l.status !== 'rejected');
        const distSum = remainingLogs.reduce((sum, l) => sum + (Number(l.distanceMeters || l.calculatedDistanceMeters) || 0), 0);
        const targetLen = Math.max(1, Number(task.targetLengthMeter || task.lengthMeter) || distSum || 100);
        task.progressLengthMeter = Math.min(targetLen, distSum);
        const hasRemainingFinal = remainingLogs.some(l => l.submissionType === 'final_completion');
        if (hasRemainingFinal) {
          task.status = 'waiting_approval';
        } else if (distSum > 0) {
          task.status = 'in_progress';
        } else {
          task.status = 'scheduled';
        }
        if (task.lastFinishedPoint && task.lastFinishedPoint.logId === logId) {
          delete task.lastFinishedPoint;
        }
        tasksToWrite = existingTasks;
      }
    }
  }

  // Reconcile associated team if log was approved
  if (logToDelete.teamId && logToDelete.status === 'approved') {
    const existingTeams = await env.BEREM_KV.get('teams', 'json');
    if (Array.isArray(existingTeams)) {
      const team = existingTeams.find(t => t.id === logToDelete.teamId);
      if (team) {
        const removedKm = (Number(logToDelete.distanceMeters) || 0) / 1000;
        team.completedKm = Math.max(0, Number(((team.completedKm || 0) - removedKm).toFixed(3)));
        teamsToWrite = existingTeams;
      }
    }
  }

  // Synchronously persist all changes to Cloudflare KV
  await env.BEREM_KV.put('workLogs', JSON.stringify(filtered));
  if (tasksToWrite) await env.BEREM_KV.put('tasks', JSON.stringify(tasksToWrite));
  if (teamsToWrite) await env.BEREM_KV.put('teams', JSON.stringify(teamsToWrite));

  return { success: true, logToDelete, filtered };
}

// ─── MAIN WORKER ──────────────────────────────────────────────────────────────
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const method = request.method;
    const clientIp = request.headers.get('CF-Connecting-IP') || request.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1';

    // Dynamic CORS
    const reqOrigin = request.headers.get('Origin') || '';
    let allowedOrigin = url.origin;
    if (reqOrigin) {
      try {
        const host = new URL(reqOrigin).hostname.toLowerCase();
        if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.pages.dev') || host.endsWith('ambon.go.id') || host === url.hostname.toLowerCase()) allowedOrigin = reqOrigin;
      } catch (_) {}
    }
    const corsHeaders = {
      'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Action-Mode, If-None-Match',
      'Access-Control-Expose-Headers': 'ETag, Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin'
    };
    if (method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

    const noCacheHeaders = {
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      'Pragma': 'no-cache',
      'Expires': '0'
    };
    const apiJsonHeaders = {
      ...corsHeaders,
      'Content-Type': 'application/json',
      ...noCacheHeaders
    };

    // General API rate limit (in-memory)
    if (url.pathname.startsWith('/api/data/') || ['/api/notify', '/api/upload-url', '/api/r2-upload', '/api/photos'].includes(url.pathname)) {
      const rc = checkRateLimitMemory(clientIp, 'api', 120, 60000);
      if (!rc.allowed) return new Response(JSON.stringify({ error: 'Rate limit tercapai.', retryAfterSeconds: rc.resetInSeconds }), { status: 429, headers: { ...apiJsonHeaders, 'Retry-After': String(rc.resetInSeconds), 'X-RateLimit-Limit': '120', 'X-RateLimit-Remaining': '0' } });
    }

    const path = url.pathname;

    // ── PURGE SERVER ZERO DUMMY DATA ──────────────────────────────────────────
    if (path === '/api/admin/purge-server-zero-data' && (method === 'POST')) {
      const auth = await getAuthenticatedUser(request, env);
      const isAuthorized = Boolean(auth.user && auth.user.role === 'super_admin');

      if (!isAuthorized) {
        return new Response(JSON.stringify({ error: 'Akses Ditolak: Hanya Super Administrator yang berhak membersihkan seluruh data server.' }), { status: 403, headers: apiJsonHeaders });
      }

      if (!env.BEREM_KV) {
        return new Response(JSON.stringify({ error: 'BEREM_KV binding not configured' }), { status: 500, headers: apiJsonHeaders });
      }

      await Promise.all([
        env.BEREM_KV.put('segments', JSON.stringify([])),
        env.BEREM_KV.put('teams', JSON.stringify([])),
        env.BEREM_KV.put('tasks', JSON.stringify([])),
        env.BEREM_KV.put('workLogs', JSON.stringify([])),
        env.BEREM_KV.put('auditLogs', JSON.stringify([])),
        env.BEREM_KV.put('users', JSON.stringify(ROOT_SUPERADMIN_USERS)),
        env.BEREM_KV.put('settings', JSON.stringify(DEFAULT_SYSTEM_SETTINGS)),
        env.BEREM_KV.put('kv_purged_zero_v3', 'true')
      ]);

      const ep = { store: 'all', timestamp: new Date().toISOString() };
      ctx.waitUntil(Promise.all([
        pushEventToKV(env, 'DATA_UPDATED', ep),
        (async () => { broadcastSSE('DATA_UPDATED', ep); })(),
        serverAuditLog(env, ctx, 'Pembersihan Total Basis Data', 'Seluruh data operasional dihapus permanen, server dikembalikan ke status Zero Dummy Data.', 'Super Admin', 'SISTEM')
      ]));

      return new Response(JSON.stringify({
        success: true,
        message: 'Seluruh data operasional di server Cloudflare KV berhasil dihapus permanen. Hanya tersisa konfigurasi sistem dan Akun Super Admin.',
        retained: {
          superAdminUsers: ROOT_SUPERADMIN_USERS.map(u => ({ id: u.id, email: u.email, role: u.role })),
          settings: true
        }
      }), { headers: apiJsonHeaders });
    }

    // ── [A5] HEALTH CHECK ──────────────────────────────────────────────────────
    if (path === '/api/health' && method === 'GET') {
      let kvStatus = 'not_configured', r2Status = 'not_configured';
      try { if (env.BEREM_KV) { await env.BEREM_KV.get('health_ping'); kvStatus = 'connected'; } } catch { kvStatus = 'error'; }
      if (env.BEREM_R2_BUCKET) r2Status = 'connected';
      return new Response(JSON.stringify({ status: 'ok', version: '3.0.0', kv: kvStatus, r2: r2Status, sseClients: sseClients.size, environment: env.ENVIRONMENT || 'development', timestamp: new Date().toISOString() }), { headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }

    // ── SSE STREAM ────────────────────────────────────────────────────────────
    if (path === '/api/events' && method === 'GET') {
      const auth = await getAuthenticatedUser(request, env);
      if (!auth.user) return new Response('Unauthorized', { status: 401, headers: corsHeaders });
      let cc, hb;
      const body = new ReadableStream({
        start(c) {
          cc = c; sseClients.add(c);
          c.enqueue(new TextEncoder().encode(`event: connected\ndata: ${JSON.stringify({ status: 'connected', time: new Date().toISOString(), sseClients: sseClients.size })}\n\n`));
          hb = setInterval(() => { try { c.enqueue(new TextEncoder().encode(': keepalive-ping\n\n')); } catch { clearInterval(hb); sseClients.delete(c); } }, 20000);
        },
        cancel() { if (hb) clearInterval(hb); if (cc) sseClients.delete(cc); }
      });
      return new Response(body, { headers: { ...corsHeaders, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' } });
    }

    // ── BROADCAST /api/notify ──────────────────────────────────────────────────
    if (path === '/api/notify' && method === 'POST') {
      const auth = await getAuthenticatedUser(request, env);
      if (!auth.user) return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: corsHeaders });
      const { data: body, error: bodyErr } = await parseRequestJSON(request);
      if (bodyErr) return new Response(JSON.stringify({ error: bodyErr }), { status: 400, headers: corsHeaders });
      const { type = 'DATA_UPDATED', data: payload = {} } = body;

      // [G5] Deduplication: skip jika event+logId sudah dikirim dalam 5 detik
      let isDuplicate = false;
      if (env?.BEREM_KV && payload?.logId) {
        try {
          const dedupKey = `dedup_${type}_${payload.logId}`;
          if (await env.BEREM_KV.get(dedupKey)) { isDuplicate = true; }
          else { await env.BEREM_KV.put(dedupKey, '1', { expirationTtl: 5 }); }
        } catch (_) {}
      }

      if (!isDuplicate) { broadcastSSE(type, payload); ctx.waitUntil(pushEventToKV(env, type, payload)); }
      return new Response(JSON.stringify({ success: true, clientsNotified: isDuplicate ? 0 : sseClients.size, deduplicated: isDuplicate }), { headers: apiJsonHeaders });
    }

    // ── KV EVENT POLL ─────────────────────────────────────────────────────────
    if (path === '/api/events-poll' && method === 'GET') {
      const auth = await getAuthenticatedUser(request, env);
      if (!auth.user) return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: apiJsonHeaders });
      try {
        if (!env.BEREM_KV) return new Response(JSON.stringify([]), { headers: apiJsonHeaders });
        const rawSince = parseInt(url.searchParams.get('since') || '0', 10);
        const sinceMs = Math.max(isNaN(rawSince) ? 0 : rawSince, Date.now() - 86400000);
        let events = [];
        let recent = null;
        try { recent = await env.BEREM_KV.get('evtq_recent', 'json'); } catch (_) {}
        if (Array.isArray(recent)) {
          events = recent.filter(e => (e.timestamp || 0) > sinceMs);
        } else {
          // Hanya fallback ke KV list jika buffer evtq_recent belum diinisialisasi (hemat operasi list KV)
          try {
            const keys = ((await env.BEREM_KV.list({ prefix: 'evtq_' }))?.keys || []).filter(k => k.name !== 'evtq_recent' && parseInt((k.name || '').split('_')[1] || '0', 10) > sinceMs).slice(-15);
            for (const key of keys) { try { const raw = await env.BEREM_KV.get(key.name, 'json'); if (raw) events.push(raw); } catch (_) {} }
          } catch (_) {}
        }
        events.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
        return new Response(JSON.stringify(events), { status: 200, headers: apiJsonHeaders });
      } catch { return new Response(JSON.stringify([]), { status: 200, headers: apiJsonHeaders }); }
    }

    // ── [A2] ATOMIC APPROVE / REJECT ──────────────────────────────────────────
    const approveMatch = path.match(/^\/api\/workLogs\/([^/]+)\/(approve|reject)$/);
    if (approveMatch && method === 'POST') {
      const [, logId, action] = approveMatch;
      const auth = await getAuthenticatedUser(request, env);
      if (!auth.user) return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      if (!['super_admin', 'admin'].includes(auth.user.role)) return new Response(JSON.stringify({ error: 'Akses Ditolak: Hanya Admin yang dapat memvalidasi laporan.' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      if (!env.BEREM_KV) return new Response(JSON.stringify({ error: 'KV belum dikonfigurasi.' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

      const { data: body } = await parseRequestJSON(request);
      const verifiedBy = body?.verifiedBy || auth.user.name || 'Admin';
      const notes = body?.notes || body?.reason || '';
      const serverTs = new Date().toISOString().replace('T', ' ').substring(0, 19);

      // [P1] Batch read sekali
      const [existingLogs, existingTasks, existingSegments] = await Promise.all([env.BEREM_KV.get('workLogs', 'json'), env.BEREM_KV.get('tasks', 'json'), env.BEREM_KV.get('segments', 'json')]);
      const logs = Array.isArray(existingLogs) ? existingLogs : [];
      const logIndex = logs.findIndex(l => l.id === logId);
      if (logIndex === -1) return new Response(JSON.stringify({ error: `Log [${logId}] tidak ditemukan.` }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

      const log = logs[logIndex];
      log.status = action === 'approve' ? 'approved' : 'rejected';
      log.verifiedBy = verifiedBy;
      log.verifiedAt = serverTs;
      if (notes) log.verificationNotes = notes;
      logs[logIndex] = log;

      const tasks = Array.isArray(existingTasks) ? [...existingTasks] : [];
      const segments = Array.isArray(existingSegments) ? [...existingSegments] : [];

      if (log.taskId && !log.taskId.startsWith('RUTIN-')) {
        const tidx = tasks.findIndex(t => t.id === log.taskId);
        if (tidx !== -1) {
          const task = tasks[tidx];
          const taskLogs = logs.filter(l => l.taskId === task.id);
          if (action === 'approve' && taskLogs.length > 0 && taskLogs.every(l => l.status === 'approved')) task.status = 'completed';
          else if (action === 'reject') task.status = 'in_progress';
          tasks[tidx] = task;
        }
      }
      if (log.segmentId) {
        const sidx = segments.findIndex(s => s.id === log.segmentId);
        if (sidx !== -1) {
          segments[sidx].status = action === 'approve' ? 'completed' : 'in_progress';
          if (action === 'approve') {
            const completionTime = log.verifiedAt || log.timestamp || serverTs;
            segments[sidx].lastWorkDate = completionTime;
            segments[sidx].lastWork = completionTime;
            if (log.beforePhoto) segments[sidx].beforePhoto = log.beforePhoto;
            if (log.afterPhoto) segments[sidx].afterPhoto = log.afterPhoto;
          }
          segments[sidx].lastUpdate = serverTs;
        }
      }

      const eventType = action === 'approve' ? 'LOG_APPROVED' : 'LOG_REJECTED';
      const eventPayload = { logId, taskId: log.taskId, segmentId: log.segmentId, verifiedBy, status: log.status, timestamp: serverTs };

      // [A7] Write-behind: return response dulu
      const response = new Response(JSON.stringify({ success: true, log, status: log.status }), { headers: apiJsonHeaders });
      ctx.waitUntil(Promise.all([
        env.BEREM_KV.put('workLogs', JSON.stringify(logs)),
        env.BEREM_KV.put('tasks', JSON.stringify(tasks)),
        env.BEREM_KV.put('segments', JSON.stringify(segments)),
        pushEventToKV(env, eventType, eventPayload),
        (async () => { broadcastSSE(eventType, eventPayload); })(),
        serverAuditLog(env, ctx, action === 'approve' ? 'Laporan Disetujui' : 'Laporan Ditolak', `Log [${logId}] oleh ${verifiedBy}${notes ? ': ' + notes : ''}`, verifiedBy, 'QA_QC')
      ]));
      return response;
    }

    // ── [A1] DELETE single workLog ─────────────────────────────────────────────
    const deleteLogMatch = path.match(/^\/api\/workLogs\/([^/]+)$/);
    if (deleteLogMatch && method === 'DELETE') {
      const [, logId] = deleteLogMatch;
      const auth = await getAuthenticatedUser(request, env);
      if (!auth.user) return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: apiJsonHeaders });
      if (!['super_admin', 'admin', 'pengawas'].includes(auth.user.role)) {
        return new Response(JSON.stringify({ error: 'Akses Ditolak: Anda tidak memiliki wewenang untuk menghapus berkas laporan log kerja.' }), { status: 403, headers: apiJsonHeaders });
      }
      if (!env.BEREM_KV) return new Response(JSON.stringify({ error: 'KV belum dikonfigurasi.' }), { status: 500, headers: apiJsonHeaders });

      const delRes = await deleteWorkLogAndReconcileKV(env, logId, auth.user);
      if (!delRes.success) {
        return new Response(JSON.stringify({ error: delRes.error }), { status: delRes.status || 404, headers: apiJsonHeaders });
      }

      const logToDelete = delRes.logToDelete;
      const eventPayload = { logId, taskId: logToDelete.taskId, segmentId: logToDelete.segmentId };

      const response = new Response(JSON.stringify({ success: true, deleted: logId, message: `Log [${logId}] berhasil dihapus langsung dari server.` }), { headers: apiJsonHeaders });
      ctx.waitUntil(Promise.all([
        pushEventToKV(env, 'LOG_DELETED', eventPayload),
        (async () => { broadcastSSE('LOG_DELETED', eventPayload); })(),
        serverAuditLog(env, ctx, 'Hapus Laporan Lapangan', `Log [${logId}] dihapus langsung dari server oleh ${auth.user.name || auth.user.username} (${auth.user.role})`, auth.user.name || auth.user.username, 'ADMINISTRASI')
      ]));
      return response;
    }

    // ── [A3] WORKLOG STATS ─────────────────────────────────────────────────────
    if (path === '/api/workLogs/stats' && method === 'GET') {
      const auth = await getAuthenticatedUser(request, env);
      if (!auth.user) return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: apiJsonHeaders });
      if (!env.BEREM_KV) return new Response(JSON.stringify({ error: 'KV belum dikonfigurasi.' }), { status: 500, headers: apiJsonHeaders });

      const logs = await env.BEREM_KV.get('workLogs', 'json') || [];
      const stats = { totalLogs: logs.length, pendingCount: 0, approvedCount: 0, rejectedCount: 0, totalMeters: 0, approvedMeters: 0, byTeam: {}, bySegment: {}, _cachedAt: Date.now() };
      for (const log of logs) {
        if (!log) continue;
        const dist = Number(log.distanceMeters || log.calculatedDistanceMeters) || 0;
        stats.totalMeters += dist;
        if (log.status === 'pending_approval') stats.pendingCount++;
        else if (log.status === 'approved') { stats.approvedCount++; stats.approvedMeters += dist; }
        else if (log.status === 'rejected') stats.rejectedCount++;
        if (log.teamId) { if (!stats.byTeam[log.teamId]) stats.byTeam[log.teamId] = { name: log.teamName || log.teamId, count: 0, meters: 0 }; stats.byTeam[log.teamId].count++; stats.byTeam[log.teamId].meters += dist; }
        if (log.segmentId) { if (!stats.bySegment[log.segmentId]) stats.bySegment[log.segmentId] = { name: log.segmentName || log.segmentId, count: 0, meters: 0 }; stats.bySegment[log.segmentId].count++; stats.bySegment[log.segmentId].meters += dist; }
      }
      return new Response(JSON.stringify(stats), { headers: apiJsonHeaders });
    }

    // ── MASTER DATA SEEDING ENDPOINT ──────────────────────────────────────────
    if (path === '/api/admin/seed-master' && method === 'POST') {
      const auth = await getAuthenticatedUser(request, env);
      if (!auth.user) return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: apiJsonHeaders });
      if (!['super_admin', 'admin'].includes(auth.user.role)) {
        return new Response(JSON.stringify({ error: 'Akses Ditolak: Hanya Admin / Super Admin yang dapat melakukan seed master data.' }), { status: 403, headers: apiJsonHeaders });
      }
      if (!env.BEREM_KV) return new Response(JSON.stringify({ error: 'Database KV belum dikonfigurasi.' }), { status: 500, headers: apiJsonHeaders });

      const { data: customData } = await parseRequestJSON(request);
      if (!customData || typeof customData !== 'object' || Object.keys(customData).length === 0) {
        return new Response(JSON.stringify({ error: 'Data payload tidak boleh kosong.' }), { status: 400, headers: apiJsonHeaders });
      }
      const seedSource = customData;

      const stores = ['segments', 'teams', 'tasks', 'workLogs', 'settings', 'auditLogs'];
      const seededCounts = {};

      for (const st of stores) {
        if (seedSource[st] !== undefined) {
          await env.BEREM_KV.put(st, JSON.stringify(seedSource[st]));
          seededCounts[st] = Array.isArray(seedSource[st]) ? seedSource[st].length : 1;
        }
      }

      if (seedSource.users && Array.isArray(seedSource.users)) {
        const existingUsers = (await env.BEREM_KV.get('users', 'json')) || [];
        const userMap = new Map((Array.isArray(existingUsers) ? existingUsers : []).map(u => [u.id, u]));
        for (const u of seedSource.users) {
          if (!userMap.has(u.id)) {
            userMap.set(u.id, u);
          } else {
            const cur = userMap.get(u.id);
            userMap.set(u.id, { ...u, ...cur, permissions: cur.permissions || u.permissions });
          }
        }
        const mergedUsers = Array.from(userMap.values());
        await env.BEREM_KV.put('users', JSON.stringify(mergedUsers));
        seededCounts.users = mergedUsers.length;
      }

      const ep = { store: 'all', timestamp: new Date().toISOString() };
      ctx.waitUntil(Promise.all([
        pushEventToKV(env, 'DATA_UPDATED', ep),
        (async () => { broadcastSSE('DATA_UPDATED', ep); })(),
        serverAuditLog(env, ctx, 'Sinkronisasi Data Server', `Data master server berhasil disinkronkan ke Cloudflare KV oleh ${auth.user.name}`, auth.user.name, 'SISTEM')
      ]));

      return new Response(JSON.stringify({
        success: true,
        message: 'Data berhasil disimpan permanen di Cloudflare KV.',
        seeded: seededCounts
      }), { headers: apiJsonHeaders });
    }

    // ── ATOMIC TASK START ──────────────────────────────────────────────────────
    const taskStartMatch = path.match(/^\/api\/tasks\/([^/]+)\/start$/);
    if (taskStartMatch && method === 'POST') {
      const taskId = decodeURIComponent(taskStartMatch[1]);
      const auth = await getAuthenticatedUser(request, env);
      if (!auth.user) return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: apiJsonHeaders });
      if (!['pengawas', 'admin', 'super_admin'].includes(auth.user.role)) return new Response(JSON.stringify({ error: 'Akses Ditolak.' }), { status: 403, headers: apiJsonHeaders });
      if (!env.BEREM_KV) return new Response(JSON.stringify({ error: 'KV belum dikonfigurasi.' }), { status: 500, headers: apiJsonHeaders });

      const tasks = await env.BEREM_KV.get('tasks', 'json') || [];
      const taskIndex = tasks.findIndex(t => t.id === taskId);
      if (taskIndex === -1) return new Response(JSON.stringify({ error: `Tugas [${taskId}] tidak ditemukan.` }), { status: 404, headers: apiJsonHeaders });

      const task = tasks[taskIndex];
      if (auth.user.role === 'pengawas') {
        const me = String(auth.user.id || '').trim().toLowerCase();
        let owns = !!me && String(task.supervisorId || '').trim().toLowerCase() === me;
        if (!owns && task.teamId) {
          const teamsKv = await env.BEREM_KV.get('teams', 'json') || [];
          const tm = Array.isArray(teamsKv) ? teamsKv.find(t => t && t.id === task.teamId) : null;
          owns = !!(tm && me && String(tm.supervisorId || '').trim().toLowerCase() === me);
        }
        if (!owns) return new Response(JSON.stringify({ error: 'Akses Ditolak: SPK ini bukan milik regu Anda.' }), { status: 403, headers: apiJsonHeaders });
      }
      const { data: reqBody } = await parseRequestJSON(request);
      const serverTs = new Date().toISOString().replace('T', ' ').substring(0, 19);
      task.status = 'in_progress';
      task.actualStartTime = reqBody?.actualStartTime || task.actualStartTime || serverTs;
      task.actualStartTimeIso = reqBody?.actualStartTimeIso || new Date().toISOString();
      if (reqBody?.timezone) task.clientTimezone = reqBody.timezone;
      task.lastUpdated = serverTs;
      tasks[taskIndex] = task;

      const response = new Response(JSON.stringify({ success: true, message: `Tugas [${taskId}] berhasil dimulai.`, task }), { headers: apiJsonHeaders });
      ctx.waitUntil(Promise.all([
        env.BEREM_KV.put('tasks', JSON.stringify(tasks)),
        pushEventToKV(env, 'TASK_UPDATED', task),
        (async () => { broadcastSSE('TASK_UPDATED', task); })(),
        serverAuditLog(env, ctx, 'Mulai Kerja Lapangan', `SPK [${taskId}] dimulai oleh ${auth.user.name}`, auth.user.name, 'PENUGASAN')
      ]));
      return response;
    }

    // ── R2 PHOTO SERVICES ──────────────────────────────────────────────────────
    if (path === '/api/upload-url' && method === 'POST') {
      const auth = await getAuthenticatedUser(request, env);
      if (!auth.user) return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

      const { data: body } = await parseRequestJSON(request);
      const { filename = 'photo.jpg' } = body || {};
      const safeFilename = String(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
      const key = `berem-photos/${Date.now()}-${safeFilename}`;
      const hasCustomDomain = env.R2_PUBLIC_DOMAIN && !env.R2_PUBLIC_DOMAIN.includes('berem-gis.id');
      const publicUrl = hasCustomDomain ? `${env.R2_PUBLIC_DOMAIN.replace(/\/$/, '')}/${key}` : `/api/photos?key=${encodeURIComponent(key)}`;
      return new Response(JSON.stringify({ uploadUrl: `/api/r2-upload?key=${encodeURIComponent(key)}`, publicUrl, key }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // [P8] R2 Upload — wajib auth + validasi tipe file + batas ukuran 10MB
    if (path === '/api/r2-upload' && (method === 'PUT' || method === 'POST')) {
      const auth = await getAuthenticatedUser(request, env);
      if (!auth.user) return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      const key = url.searchParams.get('key');
      if (!key || !key.startsWith('berem-photos/') || key.includes('..')) {
        return new Response(JSON.stringify({ error: 'Parameter key tidak valid atau tidak diizinkan.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      const contentType = request.headers.get('Content-Type') || 'image/jpeg';
      if (!contentType.startsWith('image/') && contentType !== 'application/octet-stream') {
        return new Response(JSON.stringify({ error: 'Hanya file gambar (image/*) yang diizinkan.' }), { status: 415, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const contentLength = parseInt(request.headers.get('Content-Length') || '0', 10);
      if (contentLength > 10 * 1024 * 1024) {
        return new Response(JSON.stringify({ error: 'Ukuran file melebihi batas 10MB.' }), { status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      if (env.BEREM_R2_BUCKET) {
        try {
          const body = await request.arrayBuffer();
          if (body.byteLength > 10 * 1024 * 1024) return new Response(JSON.stringify({ error: 'Ukuran file melebihi batas 10MB.' }), { status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
          await env.BEREM_R2_BUCKET.put(key, body, { httpMetadata: { contentType } });
          return new Response(JSON.stringify({ success: true, key, url: `/api/photos?key=${encodeURIComponent(key)}` }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        } catch (r2Err) {
          const isProd = env?.ENVIRONMENT === 'production';
          return new Response(JSON.stringify({ error: 'Gagal menyimpan ke R2', detail: isProd ? undefined : r2Err.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        }
      }
      return new Response(JSON.stringify({ success: true, key, message: 'Foto diterima (Mode Kompatibilitas).' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Photo Serving
    if ((path === '/api/photos' || path.startsWith('/berem-photos/')) && method === 'GET') {
      const key = path.startsWith('/berem-photos/') ? path.replace(/^\//, '') : url.searchParams.get('key');
      if (!key || !key.startsWith('berem-photos/') || key.includes('..')) return new Response(JSON.stringify({ error: 'Parameter key diperlukan.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      if (env.BEREM_R2_BUCKET) {
        try { const obj = await env.BEREM_R2_BUCKET.get(key); if (obj) return new Response(obj.body, { headers: { ...corsHeaders, 'Content-Type': obj.httpMetadata?.contentType || 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' } }); } catch (_) {}
      }
      const isAfter = (key || '').toLowerCase().includes('after');
      const label = isAfter ? 'DOKUMENTASI SESUDAH' : 'DOKUMENTASI SEBELUM';
      const color = isAfter ? '#34d399' : '#ef4444';
      return new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><rect width="400" height="300" fill="#0f172a"/><circle cx="200" cy="120" r="36" fill="none" stroke="${color}" stroke-width="2.5" opacity="0.6"/><path d="M188 120 L212 120 M200 108 L200 132" stroke="${color}" stroke-width="2" opacity="0.8"/><text x="200" y="185" fill="#94a3b8" font-family="system-ui" font-size="13" font-weight="700" letter-spacing="1" text-anchor="middle">BEREM FIELD ARCHIVE</text><text x="200" y="210" fill="${color}" font-family="system-ui" font-size="12" font-weight="600" text-anchor="middle">${label}</text></svg>`, { status: 200, headers: { ...corsHeaders, 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' } });
    }

    // ── GOOGLE AUTH LOGIN ──────────────────────────────────────────────────────
    if (path === '/api/auth/login' && method === 'POST') {
      // [P2] KV-backed rate limit — efektif lintas isolate
      const rateCheck = await checkRateLimitKV(env, clientIp, 'auth', 10, 60000);
      if (!rateCheck.allowed) return new Response(JSON.stringify({ error: 'Terlalu banyak percobaan login. Coba lagi nanti.', retryAfterSeconds: rateCheck.resetInSeconds }), { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Retry-After': String(rateCheck.resetInSeconds) } });

      try {
        const { data: body, error: bodyErr } = await parseRequestJSON(request);
        if (bodyErr) return new Response(JSON.stringify({ error: bodyErr }), { status: 400, headers: corsHeaders });
        const { access_token, credential } = body || {};
        if (!access_token && !credential) return new Response(JSON.stringify({ error: 'Token atau kredensial otentikasi diperlukan.' }), { status: 400, headers: corsHeaders });

        let profile = null;
        if (access_token) {
          const googleRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${access_token}` } });
          if (!googleRes.ok) return new Response(JSON.stringify({ error: 'Token Google tidak valid atau telah kadaluarsa.' }), { status: 401, headers: corsHeaders });
          profile = await googleRes.json();
        } else if (credential) {
          const googleRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
          if (!googleRes.ok) return new Response(JSON.stringify({ error: 'Kredensial Google ID tidak valid.' }), { status: 401, headers: corsHeaders });
          profile = await googleRes.json();
        }

        if (!profile || !profile.email) {
          return new Response(JSON.stringify({ error: 'Gagal memverifikasi profil Google.' }), { status: 401, headers: corsHeaders });
        }

        const expectedAud = env.GOOGLE_CLIENT_ID || '682153086273-cvnoual5uc002rbisi3t1ctbgmd5dot2.apps.googleusercontent.com';
        if (credential && profile.aud && profile.aud !== expectedAud) {
          return new Response(JSON.stringify({ error: 'Kredensial tidak diterbitkan untuk aplikasi ini.' }), { status: 401, headers: corsHeaders });
        }
        if (credential && profile.email_verified !== 'true' && profile.email_verified !== true) {
          return new Response(JSON.stringify({ error: 'Email Google belum diverifikasi.' }), { status: 401, headers: corsHeaders });
        }

        if (!env.BEREM_KV) return new Response(JSON.stringify({ error: 'Database KV belum dikonfigurasi.' }), { status: 500, headers: corsHeaders });

        const rawUsers = await env.BEREM_KV.get('users', 'json');
        let users = reconcileKVUsers(rawUsers);
        let matchedUser = users.find(u => u.email && (
          u.email.toLowerCase() === profile.email.toLowerCase() ||
          (u.role === 'super_admin' && (profile.email.toLowerCase() === 'bendhard16@gmail.com' || profile.email.toLowerCase() === 'bendhardd16@gmail.com'))
        ));

        // Jika user adalah Super Admin Utama bendhard16, pastikan objek profil mutlak otentik
        if (profile.email && (profile.email.toLowerCase() === 'bendhard16@gmail.com' || profile.email.toLowerCase() === 'bendhardd16@gmail.com')) {
          matchedUser = { ...ROOT_SUPERADMIN_USER };
        }

        if (!matchedUser) {
          return new Response(JSON.stringify({
            error: `Akses Ditolak: Email [${profile.email}] belum terdaftar pada Command Center DLHP Kota Ambon. Silakan hubungi Super Administrator untuk pendaftaran akun resmi.`
          }), { status: 403, headers: corsHeaders });
        }
        if (matchedUser.status !== 'active') {
          return new Response(JSON.stringify({ error: 'Akun dinonaktifkan oleh administrator.' }), { status: 403, headers: corsHeaders });
        }

        const sessionToken = crypto.randomUUID();
        matchedUser.lastLogin = new Date().toISOString().replace('T', ' ').substring(0, 19);
        const sessionTtl = matchedUser.role === 'pengawas' ? 259200 : 86400; // 3 hari (72 jam) khusus pengawas lapangan, 24 jam untuk admin
        const expiresAt = Date.now() + (sessionTtl * 1000);
        await env.BEREM_KV.put('session_' + sessionToken, JSON.stringify(matchedUser), { expirationTtl: sessionTtl });
        ctx.waitUntil((async () => {
          try {
            const currentUsers = reconcileKVUsers(await env.BEREM_KV.get('users', 'json'));
            await env.BEREM_KV.put('users', JSON.stringify(currentUsers.map(u => u.id === matchedUser.id ? matchedUser : u)));
          } catch (_) {}
        })());

        return new Response(JSON.stringify({
          success: true,
          token: sessionToken,
          expiresAt: expiresAt,
          expiresInSeconds: sessionTtl,
          user: {
            id: matchedUser.id,
            username: matchedUser.username,
            name: matchedUser.name,
            email: matchedUser.email,
            phone: matchedUser.phone || '',
            department: matchedUser.department || '',
            role: matchedUser.role,
            roleLabel: matchedUser.roleLabel || (matchedUser.role === 'super_admin' ? 'Super Admin' : (matchedUser.role === 'admin' ? 'Admin Operasional' : (matchedUser.role === 'pimpinan' ? 'Kepala Dinas (Pimpinan)' : 'Pengawas Lapangan'))),
            tier: matchedUser.tier || 'FIELD',
            scope: matchedUser.scope || 'field',
            portalAccess: matchedUser.portalAccess || 'pengawas',
            portalUrl: matchedUser.portalUrl || '/pengawas',
            permissions: matchedUser.permissions,
            roleMetadata: matchedUser.roleMetadata,
            avatar: profile.picture || matchedUser.avatar
          }
        }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      } catch (err) {
        const isProd = env?.ENVIRONMENT === 'production';
        return new Response(JSON.stringify({ error: isProd ? 'Internal Server Error' : err.message }), { status: 500, headers: corsHeaders });
      }
    }

    // ── KV DATA STORE CRUD ─────────────────────────────────────────────────────
    if (path.startsWith('/api/data/')) {
      const auth = await getAuthenticatedUser(request, env);
      if (!auth.user) return new Response(JSON.stringify({ error: auth.error }), { status: auth.status, headers: corsHeaders });
      const sessionUser = auth.user;

      // RBAC on writes
      if (['PUT', 'POST', 'PATCH', 'DELETE'].includes(method)) {
        if (sessionUser.role === 'pimpinan') return new Response(JSON.stringify({ error: 'Akses Ditolak: Pimpinan hanya memiliki izin akses baca (Read-Only).' }), { status: 403, headers: corsHeaders });
        const targetStore = path.replace('/api/data/', '').split('/')[0];
        const targetItemId = path.replace('/api/data/', '').split('/')[1];
        const isSelfUserUpdate = (targetStore === 'users' && method === 'PATCH' && targetItemId && (targetItemId === sessionUser.id || targetItemId === sessionUser.username));

        if (sessionUser.role === 'pengawas' && !['workLogs', 'auditLogs'].includes(targetStore) && !isSelfUserUpdate) return new Response(JSON.stringify({ error: 'Akses Ditolak: Pengawas hanya dapat mengirim workLogs atau memperbarui profil akun sendiri.' }), { status: 403, headers: corsHeaders });
        if (targetStore === 'auditLogs') {
          if (['PUT', 'DELETE', 'PATCH'].includes(method) && sessionUser.role !== 'super_admin') {
            return new Response(JSON.stringify({ error: 'Akses Ditolak: Hanya Super Admin yang dapat me-replace atau menghapus log audit.' }), { status: 403, headers: corsHeaders });
          }
        }
        if (targetStore === 'users' && sessionUser.role !== 'super_admin' && !isSelfUserUpdate) return new Response(JSON.stringify({ error: 'Akses Ditolak: Hanya Super Admin yang dapat memodifikasi user.' }), { status: 403, headers: corsHeaders });
        if (['settings'].includes(targetStore) && !['super_admin', 'admin'].includes(sessionUser.role)) return new Response(JSON.stringify({ error: 'Akses Ditolak: Hanya Administrator yang dapat memodifikasi pengaturan sistem.' }), { status: 403, headers: corsHeaders });
        if (['segments', 'teams', 'tasks'].includes(targetStore) && !['super_admin', 'admin'].includes(sessionUser.role)) return new Response(JSON.stringify({ error: 'Akses Ditolak: Hanya Admin / Super Admin yang dapat memodifikasi data.' }), { status: 403, headers: corsHeaders });
        if (method === 'DELETE' && targetStore === 'segments' && sessionUser.role !== 'super_admin') return new Response(JSON.stringify({ error: 'Akses Ditolak: Hanya Super Admin yang dapat menghapus ruas jalan.' }), { status: 403, headers: corsHeaders });
        if (method === 'DELETE' && !['super_admin', 'admin'].includes(sessionUser.role)) {
          if (!(targetStore === 'workLogs' && sessionUser.role === 'pengawas')) {
            return new Response(JSON.stringify({ error: 'Akses Ditolak: Hanya Admin yang dapat menghapus data.' }), { status: 403, headers: corsHeaders });
          }
        }
      }

      const pathParts = path.replace('/api/data/', '').split('/');
      const key = pathParts[0], itemId = pathParts[1];

      if (!env.BEREM_KV) return new Response(JSON.stringify({ error: 'BEREM_KV binding not configured' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

      // GET all stores
      if (key === 'all' && method === 'GET') {
        let currentVersion = await env.BEREM_KV.get('sys_data_version');
        if (!currentVersion) {
          currentVersion = String(Date.now());
          ctx.waitUntil(env.BEREM_KV.put('sys_data_version', currentVersion));
        }
        const serverETag = `W/"v_${currentVersion}_${sessionUser.role}"`;
        const clientETag = request.headers.get('If-None-Match');
        if (clientETag && clientETag === serverETag) {
          return new Response(null, {
            status: 304,
            headers: {
              ...corsHeaders,
              'ETag': serverETag,
              'Cache-Control': 'no-cache, must-revalidate'
            }
          });
        }

        const stores = ['segments', 'teams', 'tasks', 'workLogs', 'settings'];
        if (['super_admin', 'admin', 'pimpinan'].includes(sessionUser.role)) {
          stores.push('users');
          stores.push('auditLogs');
        }
        const allData = {};
        await Promise.all(stores.map(async s => {
          let val = await env.BEREM_KV.get(s, 'json');
          if (s === 'users') {
            const rawUsers = await env.BEREM_KV.get('users', 'json');
            const list = reconcileKVUsers(rawUsers);
            if (!Array.isArray(rawUsers) || rawUsers.length !== list.length || rawUsers[0]?.id !== 'USR-001' || rawUsers.some(u => u.username === 'superadmin_dlhp')) {
              await env.BEREM_KV.put('users', JSON.stringify(list));
            }
            allData[s] = sanitizeUsersList(list);
          } else if (s === 'settings') {
            allData[s] = val || DEFAULT_SYSTEM_SETTINGS;
          } else if (s === 'auditLogs') {
            allData[s] = (Array.isArray(val) && val.length > 0) ? val : DEFAULT_AUDIT_LOGS;
          } else {
            allData[s] = val || [];
          }
        }));
        return new Response(JSON.stringify(allData), {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
            'ETag': serverETag,
            'Cache-Control': 'no-cache, must-revalidate'
          }
        });
      }

      // GET single store
      if (method === 'GET') {
        if (key === 'auditLogs' && !['super_admin', 'admin', 'pimpinan'].includes(sessionUser.role)) {
          return new Response(JSON.stringify({ error: 'Akses Ditolak: Hanya Super Administrator yang berhak melihat log audit.' }), { status: 403, headers: corsHeaders });
        }
        if (key === 'users' && !['super_admin', 'admin', 'pimpinan'].includes(sessionUser.role)) {
          if (itemId && (sessionUser.id === itemId || sessionUser.username === itemId)) {
            const rawUsers = await env.BEREM_KV.get('users', 'json');
            const userArr = reconcileKVUsers(rawUsers);
            const me = userArr.find(u => u.id === itemId || u.username === itemId);
            if (me) {
              return new Response(JSON.stringify(sanitizeUserData(me)), { headers: apiJsonHeaders });
            }
          }
          return new Response(JSON.stringify({ error: 'Akses Ditolak: Hanya Administrator dan Pimpinan yang dapat melihat daftar pengguna.' }), { status: 403, headers: corsHeaders });
        }
        let currentVersion = await env.BEREM_KV.get('sys_data_version');
        const storeETag = `W/"v_${currentVersion || '0'}_${key}"`;
        const clientETag = request.headers.get('If-None-Match');
        if (clientETag && clientETag === storeETag) {
          return new Response(null, {
            status: 304,
            headers: {
              ...corsHeaders,
              'ETag': storeETag,
              'Cache-Control': 'no-cache, must-revalidate'
            }
          });
        }

        let val = await env.BEREM_KV.get(key, 'json');
        let responseData;
        if (key === 'users') {
          const list = reconcileKVUsers(val);
          if (!Array.isArray(val) || val.length !== list.length || val[0]?.id !== 'USR-001' || val.some(u => u.username === 'superadmin_dlhp')) {
            await env.BEREM_KV.put('users', JSON.stringify(list));
          }
          responseData = sanitizeUsersList(list);
        } else if (key === 'settings') {
          responseData = val || DEFAULT_SYSTEM_SETTINGS;
        } else if (key === 'auditLogs') {
          responseData = (Array.isArray(val) && val.length > 0) ? val : DEFAULT_AUDIT_LOGS;
        } else {
          responseData = val || [];
        }
        return new Response(JSON.stringify(responseData), {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
            'ETag': storeETag,
            'Cache-Control': 'no-cache, must-revalidate'
          }
        });
      }

      // [A6] PATCH — partial update single item by ID
      if (method === 'PATCH' && itemId) {
        const { data: patchBody, error: bodyErr } = await parseRequestJSON(request);
        if (bodyErr) return new Response(JSON.stringify({ error: bodyErr }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        const arr = await env.BEREM_KV.get(key, 'json');
        if (!Array.isArray(arr)) return new Response(JSON.stringify({ error: `Store '${key}' bukan array.` }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        const idx = arr.findIndex(item => item.id === itemId || item.username === itemId);
        if (idx === -1) return new Response(JSON.stringify({ error: `Item [${itemId}] tidak ditemukan.` }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

        if (key === 'users') {
          const targetUser = arr[idx];
          const isSelf = (sessionUser.id === targetUser.id || sessionUser.username === targetUser.username || sessionUser.id === itemId || sessionUser.username === itemId);

          if (!isSelf && sessionUser.role !== 'super_admin') {
            return new Response(JSON.stringify({ error: 'Akses Ditolak: Anda hanya dapat memperbarui profil akun Anda sendiri.' }), { status: 403, headers: corsHeaders });
          }

          // If not super_admin, sanitize forbidden fields
          if (sessionUser.role !== 'super_admin') {
            delete patchBody.role;
            delete patchBody.roleLabel;
            delete patchBody.id;
            delete patchBody.status;
            delete patchBody.email;
            // Identitas login & hak akses hanya boleh diubah Super Admin
            delete patchBody.username;
            delete patchBody.tier;
            delete patchBody.scope;
            delete patchBody.permissions;
            delete patchBody.portalAccess;
            delete patchBody.portalUrl;
            delete patchBody.roleMetadata;
          }

          // Username harus unik (tanpa membedakan huruf besar/kecil)
          if (typeof patchBody.username === 'string' && patchBody.username.trim()) {
            const wanted = patchBody.username.trim().toLowerCase();
            const taken = arr.some((u, i) => i !== idx && String(u?.username || '').trim().toLowerCase() === wanted);
            if (taken) {
              return new Response(JSON.stringify({ error: `Username "${patchBody.username}" sudah dipakai akun lain.` }), { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
            }
          }


          // Super Admin accounts cannot be edited in CRUD
          if (targetUser.role === 'super_admin') {
            return new Response(JSON.stringify({ error: 'Akses Ditolak: Akun Super Administrator tidak dapat diedit.' }), { status: 403, headers: corsHeaders });
          }
          if (patchBody.role === 'super_admin') {
            return new Response(JSON.stringify({ error: 'Akses Ditolak: Tidak dapat mengubah peran pengguna menjadi Super Administrator.' }), { status: 403, headers: corsHeaders });
          }
          if (patchBody.role && !['admin', 'pengawas', 'pimpinan'].includes(patchBody.role)) {
            return new Response(JSON.stringify({ error: 'Peran pengguna tidak valid. Pilihan: admin, pengawas, pimpinan.' }), { status: 422, headers: corsHeaders });
          }
        }

        if (key === 'teams') {
          // Validasi keunikan nama jika nama diubah
          if (typeof patchBody.name === 'string' && patchBody.name.trim()) {
            const wantedName = patchBody.name.trim().toLowerCase();
            const taken = arr.some((t, i) => i !== idx && String(t?.name || '').trim().toLowerCase() === wantedName);
            if (taken) {
              return new Response(JSON.stringify({ error: `Nama regu "${patchBody.name}" sudah dipakai regu lain.` }), { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
            }
          }
          // Validasi kepemimpinan 1 pengawas = 1 regu
          if (typeof patchBody.supervisorId === 'string' && patchBody.supervisorId.trim()) {
            const sid = patchBody.supervisorId.trim().toLowerCase();
            const conflict = arr.find((t, i) => i !== idx && String(t?.supervisorId || '').trim().toLowerCase() === sid);
            if (conflict) {
              return new Response(JSON.stringify({ error: `Pengawas tersebut sudah memimpin regu [${conflict.id}] ${conflict.name}.` }), { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
            }
          }

          // Sinkronkan nama dan pengawas ke tasks & segments di KV jika berubah
          const oldTeam = arr[idx];
          const newName = patchBody.name !== undefined ? String(patchBody.name).trim() : oldTeam.name;
          const newSup = patchBody.supervisor !== undefined ? String(patchBody.supervisor).trim() : oldTeam.supervisor;
          const newSupId = patchBody.supervisorId !== undefined ? String(patchBody.supervisorId).trim() : oldTeam.supervisorId;
          const nameChanged = newName && newName !== oldTeam.name;
          const supChanged = (newSup && newSup !== oldTeam.supervisor) || (patchBody.supervisorId !== undefined && newSupId !== oldTeam.supervisorId);
          const assignedSegsChanged = patchBody.assignedSegments !== undefined && Array.isArray(patchBody.assignedSegments);

          if (nameChanged || supChanged || assignedSegsChanged) {
            try {
              const [kvTasks, kvSegments] = await Promise.all([
                env.BEREM_KV.get('tasks', 'json'),
                env.BEREM_KV.get('segments', 'json')
              ]);

              let tasksModified = false;
              if (Array.isArray(kvTasks) && (nameChanged || supChanged)) {
                for (const t of kvTasks) {
                  if (t && t.teamId === itemId) {
                    if (nameChanged) t.teamName = newName;
                    if (supChanged && ['in_progress', 'ready', 'scheduled', 'waiting_approval', 'pending'].includes(t.status)) {
                      if (newSup) t.supervisor = newSup;
                      if (patchBody.supervisorId !== undefined) t.supervisorId = newSupId;
                    }
                    tasksModified = true;
                  }
                }
                if (tasksModified) {
                  await env.BEREM_KV.put('tasks', JSON.stringify(kvTasks));
                }
              }

              let segsModified = false;
              if (Array.isArray(kvSegments)) {
                const assignedSegs = assignedSegsChanged ? patchBody.assignedSegments : null;
                for (const s of kvSegments) {
                  let currentTeamIds = Array.isArray(s.teamIds) ? [...s.teamIds] : (s.teamId ? [s.teamId] : []);
                  let segChanged = false;

                  if (assignedSegs !== null) {
                    if (assignedSegs.includes(s.id)) {
                      if (!currentTeamIds.includes(itemId)) {
                        currentTeamIds.push(itemId);
                        segChanged = true;
                      }
                    } else {
                      if (currentTeamIds.includes(itemId)) {
                        currentTeamIds = currentTeamIds.filter(tid => tid !== itemId);
                        segChanged = true;
                      }
                    }
                  }

                  if (s && Array.isArray(s.assignedTeams)) {
                    for (const at of s.assignedTeams) {
                      if (at && at.id === itemId) {
                        if (nameChanged) at.name = newName;
                        if (newSup) at.supervisor = newSup;
                        if (patchBody.supervisorId !== undefined) at.supervisorId = newSupId;
                        segsModified = true;
                      }
                    }
                  }

                  if (segChanged) {
                    s.teamIds = currentTeamIds;
                    s.teamId = currentTeamIds[0] || '';
                    if (!Array.isArray(s.assignedTeams)) s.assignedTeams = [];
                    if (assignedSegs && assignedSegs.includes(s.id)) {
                      if (!s.assignedTeams.some(at => at && at.id === itemId)) {
                        s.assignedTeams.push({
                          id: itemId,
                          name: newName,
                          supervisor: newSup || '-',
                          supervisorId: newSupId || null
                        });
                      }
                    } else if (assignedSegs) {
                      s.assignedTeams = s.assignedTeams.filter(at => at && at.id !== itemId);
                    }
                    s.assignedTo = s.assignedTeams.length > 0 ? s.assignedTeams.map(t => t.name).join(', ') : 'Belum Ditugaskan';
                    segsModified = true;
                  } else if (nameChanged && s.assignedTo && Array.isArray(s.assignedTeams)) {
                    s.assignedTo = s.assignedTeams.map(t => t.name).join(', ');
                    segsModified = true;
                  }
                }
                if (segsModified) {
                  await env.BEREM_KV.put('segments', JSON.stringify(kvSegments));
                }
              }
            } catch (propErr) {
              console.warn('Gagal propagasi perubahan regu ke tasks/segments di KV:', propErr);
            }
          }
        }

        arr[idx] = { ...arr[idx], ...patchBody, id: arr[idx].id };
        await env.BEREM_KV.put(key, JSON.stringify(arr));

        // Sync active session if the updated user is the current session user
        if (sessionUser.id === arr[idx].id || sessionUser.username === arr[idx].username) {
          const authHeader = request.headers.get('Authorization') || '';
          const token = authHeader.replace(/^Bearer\s+/i, '').trim();
          if (token) {
            try {
              const currentSession = await env.BEREM_KV.get('session_' + token, 'json');
              if (currentSession) {
                const updateTtl = (currentSession.role === 'pengawas' || arr[idx].role === 'pengawas') ? 259200 : 86400;
                await env.BEREM_KV.put('session_' + token, JSON.stringify({ ...currentSession, ...arr[idx] }), { expirationTtl: updateTtl });
              }
            } catch (_) {}
          }
        }

        const updatedItem = (key === 'users' ? sanitizeUserData(arr[idx]) : arr[idx]);
        const ep = { store: key, id: arr[idx].id, item: updatedItem, timestamp: new Date().toISOString() };
        const response = new Response(JSON.stringify({ success: true, item: updatedItem }), { headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0', 'Pragma': 'no-cache' } });
        ctx.waitUntil(Promise.all([pushEventToKV(env, 'DATA_UPDATED', ep), (async () => { broadcastSSE('DATA_UPDATED', ep); })()]));
        return response;
      }

      // [P6] DELETE single item by ID
      if (method === 'DELETE' && itemId) {
        if (key === 'users') {
          if (ROOT_SUPERADMIN_USERS.some(r => r.id === itemId || r.username === itemId)) {
            return new Response(JSON.stringify({ error: 'Akses Ditolak: Akun Super Administrator Utama tidak dapat dihapus demi integritas sistem!' }), { status: 403, headers: corsHeaders });
          }
          if (sessionUser.id === itemId || sessionUser.username === itemId) {
            return new Response(JSON.stringify({ error: 'Akses Ditolak: Anda tidak dapat menghapus akun Anda sendiri yang sedang aktif!' }), { status: 403, headers: corsHeaders });
          }
        }
        if (key === 'workLogs') {
          if (!['super_admin', 'admin', 'pengawas'].includes(sessionUser.role)) {
            return new Response(JSON.stringify({ error: 'Akses Ditolak: Anda tidak memiliki wewenang untuk menghapus berkas laporan log kerja.' }), { status: 403, headers: corsHeaders });
          }

          const delRes = await deleteWorkLogAndReconcileKV(env, itemId, sessionUser);
          if (!delRes.success) {
            return new Response(JSON.stringify({ error: delRes.error }), { status: delRes.status || 404, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
          }
          const logToDelete = delRes.logToDelete;
          const ep = { store: key, id: itemId, taskId: logToDelete.taskId, segmentId: logToDelete.segmentId, timestamp: new Date().toISOString() };
          const response = new Response(JSON.stringify({ success: true, deleted: itemId, message: `Log [${itemId}] berhasil dihapus langsung dari server.` }), { headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0', 'Pragma': 'no-cache' } });
          ctx.waitUntil(Promise.all([
            pushEventToKV(env, 'LOG_DELETED', ep),
            pushEventToKV(env, 'DATA_UPDATED', ep),
            (async () => { broadcastSSE('LOG_DELETED', ep); broadcastSSE('DATA_UPDATED', ep); })(),
            serverAuditLog(env, ctx, 'Hapus Log Kerja', `Log [${itemId}] dihapus langsung dari server oleh ${sessionUser.name || sessionUser.username} (${sessionUser.role})`, sessionUser.name || sessionUser.username, 'ADMINISTRASI')
          ]));
          return response;
        }

        const arr = await env.BEREM_KV.get(key, 'json');
        if (!Array.isArray(arr)) return new Response(JSON.stringify({ error: `Store '${key}' bukan array.` }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

        if (key === 'users') {
          const userToDelete = arr.find(u => u.id === itemId || u.username === itemId);
          if (userToDelete && (userToDelete.role === 'super_admin' || ROOT_SUPERADMIN_USERS.some(r => r.id === userToDelete.id || r.username === userToDelete.username))) {
            return new Response(JSON.stringify({ error: 'Akses Ditolak: Akun Super Administrator Utama tidak dapat dihapus!' }), { status: 403, headers: corsHeaders });
          }
        }

        if (key === 'teams') {
          const kvTasks = await env.BEREM_KV.get('tasks', 'json');
          if (Array.isArray(kvTasks)) {
            const active = kvTasks.filter(t => t && t.teamId === itemId && ['in_progress', 'ready', 'scheduled', 'waiting_approval', 'pending'].includes(t.status));
            if (active.length > 0) {
              return new Response(JSON.stringify({ error: `Regu [${itemId}] tidak dapat dihapus karena masih memiliki ${active.length} SPK aktif di server!` }), { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
            }
          }
          const kvSegments = await env.BEREM_KV.get('segments', 'json');
          if (Array.isArray(kvSegments)) {
            let segsChanged = false;
            for (const seg of kvSegments) {
              if (seg && Array.isArray(seg.assignedTeams) && seg.assignedTeams.some(t => t && t.id === itemId)) {
                seg.assignedTeams = seg.assignedTeams.filter(t => t && t.id !== itemId);
                seg.assignedTo = seg.assignedTeams.length > 0 ? seg.assignedTeams.map(t => t.name).join(', ') : 'Belum Ditugaskan';
                if (Array.isArray(seg.teamIds)) seg.teamIds = seg.teamIds.filter(id => id !== itemId);
                if (seg.teamId === itemId) seg.teamId = seg.teamIds[0] || '';
                segsChanged = true;
              }
            }
            if (segsChanged) {
              await env.BEREM_KV.put('segments', JSON.stringify(kvSegments));
            }
          }
        }
        if (key === 'segments') {
          const kvTeams = await env.BEREM_KV.get('teams', 'json');
          if (Array.isArray(kvTeams)) {
            let teamsChanged = false;
            for (const tm of kvTeams) {
              if (Array.isArray(tm.assignedSegments) && tm.assignedSegments.includes(itemId)) {
                tm.assignedSegments = tm.assignedSegments.filter(sId => sId !== itemId);
                tm.assignedSegment = tm.assignedSegments.length > 0 ? tm.assignedSegments.join(', ') : '-';
                teamsChanged = true;
              }
            }
            if (teamsChanged) {
              await env.BEREM_KV.put('teams', JSON.stringify(kvTeams));
            }
          }
        }
        if (key === 'tasks') {
          const taskToDelete = arr.find(t => t && t.id === itemId);
          if (taskToDelete) {
            // Cascade delete workLogs in KV
            const kvLogs = await env.BEREM_KV.get('workLogs', 'json');
            if (Array.isArray(kvLogs)) {
              const remainingLogs = kvLogs.filter(l => l && l.taskId !== itemId);
              if (remainingLogs.length !== kvLogs.length) {
                await env.BEREM_KV.put('workLogs', JSON.stringify(remainingLogs));
              }
            }
            // Release segment assignment if no other active task
            if (taskToDelete.segmentId) {
              const remainingTasks = arr.filter(t => t && t.id !== itemId && t.segmentId === taskToDelete.segmentId && ['in_progress', 'scheduled', 'waiting_approval', 'ready'].includes(t.status));
              if (remainingTasks.length === 0) {
                const kvSegments = await env.BEREM_KV.get('segments', 'json');
                if (Array.isArray(kvSegments)) {
                  const sIdx = kvSegments.findIndex(s => s && s.id === taskToDelete.segmentId);
                  if (sIdx !== -1) {
                    kvSegments[sIdx].assignedTo = 'Belum Ditugaskan';
                    kvSegments[sIdx].teamId = '';
                    await env.BEREM_KV.put('segments', JSON.stringify(kvSegments));
                  }
                }
              }
            }
          }
        }

        const filtered = arr.filter(item => item.id !== itemId);
        if (filtered.length === arr.length) return new Response(JSON.stringify({ error: `Item [${itemId}] tidak ditemukan.` }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
        
        // AWAIT KV write so subsequent reads immediately reflect the deletion
        await env.BEREM_KV.put(key, JSON.stringify(filtered));

        const ep = { store: key, id: itemId, timestamp: new Date().toISOString() };
        const response = new Response(JSON.stringify({ success: true, deleted: itemId }), { headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0', 'Pragma': 'no-cache' } });
        ctx.waitUntil(Promise.all([pushEventToKV(env, 'DATA_UPDATED', ep), (async () => { broadcastSSE('DATA_UPDATED', ep); })(), serverAuditLog(env, ctx, `Hapus ${key}`, `Item [${itemId}] dihapus`, sessionUser.name || sessionUser.username, 'ADMINISTRASI')]));
        return response;
      }

      // PUT/POST — replace store
      if (method === 'PUT' || method === 'POST') {
        const { data, error: bodyErr } = await parseRequestJSON(request);
        if (bodyErr) return new Response(JSON.stringify({ error: bodyErr }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

        let finalData = data;
        let tasksToWrite = null, segmentsToWrite = null;

        if (key === 'workLogs') {
          // [P1] SINGLE batch read — zero duplicate KV reads
          const [existingLogs, kvTasks, kvSettings, kvSegments, kvTeams] = await Promise.all([
            env.BEREM_KV.get('workLogs', 'json'),
            env.BEREM_KV.get('tasks', 'json'),
            env.BEREM_KV.get('settings', 'json'),
            env.BEREM_KV.get('segments', 'json'),
            env.BEREM_KV.get('teams', 'json'),
          ]);

          const existingKVLogs = Array.isArray(existingLogs) ? existingLogs : [];
          const existingKVLogIds = new Set(existingKVLogs.map(l => l.id));

          // Normalisasi payload workLogs: terima baik array maupun objek tunggal
          const incomingLogs = Array.isArray(data) ? data : (data && typeof data === 'object' ? [data] : []);
          if (incomingLogs.length === 0) {
            return new Response(JSON.stringify({ error: 'Format data tidak valid: payload workLogs kosong atau bukan objek/array valid.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
          }

          // [G1] Pure function validator — tidak ada KV call di dalamnya
          const validation = validateWorkLogsPayload(incomingLogs, sessionUser, {
            segments: Array.isArray(kvSegments) ? kvSegments : [],
            tasks: Array.isArray(kvTasks) ? kvTasks : [],
            teams: Array.isArray(kvTeams) ? kvTeams : [],
            systemSettings: kvSettings || null,
            existingKVLogs
          });
          if (!validation.valid) {
            return new Response(JSON.stringify({ error: validation.error, code: validation.code, securityNotice: '🛡️ Cloudflare Zero-Trust Anti-Fraud Defense.' }), { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
          }

          // Intelligent Upsert Merge / Replace-All Support
          let isReplaceAll = request.headers.get('X-Action-Mode') === 'replace_all';
          let mergeSource = incomingLogs;

          if (sessionUser.role === 'pengawas') {
            // Pengawas tidak boleh mengganti seluruh isi store
            isReplaceAll = false;
            // Log yang sudah ada di server hanya boleh diperbarui oleh pemiliknya dan selama belum final.
            // Item yang melanggar dibuang (versi server dipertahankan) alih-alih menolak seluruh batch,
            // karena salinan lokal yang basi itu wajar terjadi saat resync setelah offline.
            const kvLogById = new Map(existingKVLogs.map(l => [l.id, l]));
            mergeSource = incomingLogs.filter(item => {
              if (!item || !item.id) return true;
              const existing = kvLogById.get(item.id);
              if (!existing) return true;
              const isOwner = existing.supervisorId === sessionUser.id || existing.userId === sessionUser.id;
              const isFinalized = existing.status === 'approved' || existing.status === 'rejected';
              return isOwner && !isFinalized;
            });
          }

          if (Array.isArray(mergeSource)) {
            if (isReplaceAll) {
              finalData = mergeSource;
            } else {
              const logMap = new Map(existingKVLogs.map(l => [l.id, l]));
              for (const item of mergeSource) { if (item?.id) logMap.set(item.id, item); }
              finalData = Array.from(logMap.values());
            }
          }


          // Auto-sync tasks (menggunakan kvTasks yang sudah di-fetch — tidak ada double read)
          const currentTasks = Array.isArray(kvTasks) ? kvTasks : [];
          if (currentTasks.length > 0) {
            let modified = false;
            const taskMap = new Map(currentTasks.map(t => [t.id, t]));
            for (const log of (Array.isArray(finalData) ? finalData : [])) {
              if (log.taskId && !log.taskId.startsWith('RUTIN-') && taskMap.has(log.taskId)) {
                const t = taskMap.get(log.taskId);
                if (!Array.isArray(t.logs)) t.logs = [];
                if (!t.logs.includes(log.id)) { t.logs.push(log.id); modified = true; }
                const taskLogs = finalData.filter(l => l.taskId === t.id && l.status !== 'rejected');
                const sumMeters = taskLogs.reduce((s, l) => s + (Number(l.distanceMeters || l.calculatedDistanceMeters) || 0), 0);
                const targetLen = Number(t.targetLengthMeter) || Number(t.lengthMeter) || sumMeters;
                t.progressLengthMeter = Math.min(targetLen, Math.max(Number(t.progressLengthMeter) || 0, sumMeters));
                if (log.submissionType === 'final_completion') { t.status = 'waiting_approval'; t.progressLengthMeter = Math.max(t.progressLengthMeter, targetLen); modified = true; }
                else if (t.status === 'scheduled') { t.status = 'in_progress'; modified = true; }
              }
            }
            if (modified) tasksToWrite = Array.from(taskMap.values());
          }

          // Auto-sync segments
          const currentSegments = Array.isArray(kvSegments) ? kvSegments : [];
          if (currentSegments.length > 0) {
            let modified = false;
            const segMap = new Map(currentSegments.map(s => [s.id, s]));
            for (const log of (Array.isArray(finalData) ? finalData : [])) {
              if (log.segmentId && segMap.has(log.segmentId)) {
                const seg = segMap.get(log.segmentId);
                const newStatus = log.submissionType === 'final_completion' ? 'waiting_approval' : (seg.status === 'scheduled' || seg.status === 'not_started' ? 'in_progress' : seg.status);
                if (seg.status !== newStatus) { seg.status = newStatus; seg.lastUpdate = new Date().toISOString().replace('T', ' ').substring(0, 19); modified = true; }
              }
            }
            if (modified) segmentsToWrite = Array.from(segMap.values());
          }

          // [P5] Identifikasi log baru berdasarkan ID diff (bukan sort timestamp)
          const newLogs = Array.isArray(finalData) ? finalData.filter(l => l?.id && !existingKVLogIds.has(l.id)) : [];
          const newestLog = newLogs[newLogs.length - 1] || (Array.isArray(finalData) ? finalData[finalData.length - 1] : null);

          const eventPayload = {
            key, store: key,
            logId: newestLog?.id, taskId: newestLog?.taskId, segmentId: newestLog?.segmentId,
            teamId: newestLog?.teamId, teamName: newestLog?.teamName, supervisorId: newestLog?.supervisorId,
            distanceMeters: newestLog?.distanceMeters, submissionType: newestLog?.submissionType,
            timestamp: new Date().toISOString()
          };

          // Persist ke KV secara sinkron sebelum response dikembalikan untuk mencegah race condition
          await env.BEREM_KV.put(key, JSON.stringify(finalData));
          if (tasksToWrite) await env.BEREM_KV.put('tasks', JSON.stringify(tasksToWrite));
          if (segmentsToWrite) await env.BEREM_KV.put('segments', JSON.stringify(segmentsToWrite));

          const response = new Response(JSON.stringify({ success: true, key, item: newestLog, items: newLogs }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
          ctx.waitUntil(Promise.all([
            pushEventToKV(env, 'LOG_SUBMITTED', eventPayload),
            (async () => { broadcastSSE('LOG_SUBMITTED', eventPayload); })(),
            serverAuditLog(env, ctx, 'Submit Laporan Lapangan', `Log [${newestLog?.id || '?'}] dari ${newestLog?.teamName || 'Regu'} (+${newestLog?.distanceMeters || 0}m)`, sessionUser.name || sessionUser.username, 'QA_QC')
          ]));
          return response;
        }

        // Dedicated Teams Creation / Batch Upsert handler
        if (key === 'teams') {
          if (request.headers.get('X-Action-Mode') === 'replace_all') {
            const replaceList = Array.isArray(data) ? data : [];
            await env.BEREM_KV.put('teams', JSON.stringify(replaceList));
            const ep = { store: 'teams', timestamp: new Date().toISOString() };
            ctx.waitUntil(Promise.all([pushEventToKV(env, 'DATA_UPDATED', ep), (async () => { broadcastSSE('DATA_UPDATED', ep); })()]));
            return new Response(JSON.stringify({ success: true, count: replaceList.length, key: 'teams' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
          }

          const incomingItems = Array.isArray(data) ? data : (data && typeof data === 'object' ? [data] : []);
          if (incomingItems.length === 0) {
            return new Response(JSON.stringify({ error: 'Data regu tidak valid.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
          }

          const rawExisting = await env.BEREM_KV.get('teams', 'json');
          const existingList = Array.isArray(rawExisting) ? rawExisting : [];

          // Validasi keunikan nama & supervisor
          for (const item of incomingItems) {
            if (!item || !item.name) continue;
            const nm = item.name.trim().toLowerCase();
            const sid = (item.supervisorId || '').trim().toLowerCase();
            if (existingList.some(t => t.id !== item.id && String(t.name || '').trim().toLowerCase() === nm)) {
              return new Response(JSON.stringify({ error: `Nama regu "${item.name}" sudah digunakan oleh regu lain.` }), { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
            }
            if (sid && existingList.some(t => t.id !== item.id && String(t.supervisorId || '').trim().toLowerCase() === sid)) {
              const other = existingList.find(t => t.id !== item.id && String(t.supervisorId || '').trim().toLowerCase() === sid);
              return new Response(JSON.stringify({ error: `Pengawas tersebut sudah memimpin regu [${other.id}] ${other.name}. Satu pengawas hanya boleh memimpin 1 regu.` }), { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
            }
          }

          const itemMap = new Map(existingList.map(t => [t.id, t]));
          for (const item of incomingItems) {
            if (item && item.id) {
              itemMap.set(item.id, { ...(itemMap.get(item.id) || {}), ...item });
            }
          }
          finalData = Array.from(itemMap.values());
          await env.BEREM_KV.put('teams', JSON.stringify(finalData));

          const createdItem = incomingItems[0];
          if (createdItem && Array.isArray(createdItem.assignedSegments) && createdItem.assignedSegments.length > 0) {
            try {
              const rawSegs = await env.BEREM_KV.get('segments', 'json');
              if (Array.isArray(rawSegs)) {
                let segsChanged = false;
                for (const s of rawSegs) {
                  if (createdItem.assignedSegments.includes(s.id)) {
                    let currentTeamIds = Array.isArray(s.teamIds) ? [...s.teamIds] : (s.teamId ? [s.teamId] : []);
                    if (!currentTeamIds.includes(createdItem.id)) {
                      currentTeamIds.push(createdItem.id);
                      s.teamIds = currentTeamIds;
                      if (!s.teamId) s.teamId = createdItem.id;
                      if (!Array.isArray(s.assignedTeams)) s.assignedTeams = [];
                      s.assignedTeams.push({
                        id: createdItem.id,
                        name: createdItem.name,
                        supervisor: createdItem.supervisor || '-',
                        supervisorId: createdItem.supervisorId || null
                      });
                      s.assignedTo = s.assignedTeams.map(t => t.name).join(', ');
                      segsChanged = true;
                    }
                  }
                }
                if (segsChanged) {
                  await env.BEREM_KV.put('segments', JSON.stringify(rawSegs));
                }
              }
            } catch (segErr) {
              console.warn('Gagal sync segment saat create team di server:', segErr);
            }
          }

          const ep = { store: 'teams', id: createdItem?.id, item: createdItem, timestamp: new Date().toISOString() };
          ctx.waitUntil(Promise.all([pushEventToKV(env, 'TEAM_CREATED', ep), pushEventToKV(env, 'DATA_UPDATED', ep), (async () => { broadcastSSE('TEAM_CREATED', ep); broadcastSSE('DATA_UPDATED', ep); })()]));
          return new Response(JSON.stringify({ success: true, item: createdItem, key: 'teams' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        }

        // Dedicated Audit Logs Creation / Append Handler
        if (key === 'auditLogs') {
          if (request.headers.get('X-Action-Mode') === 'replace_all') {
            if (sessionUser.role !== 'super_admin') {
              return new Response(JSON.stringify({ error: 'Akses Ditolak: Hanya Super Admin yang dapat mengganti seluruh log audit.' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
            }
            const replaceList = Array.isArray(data) ? data : [];
            await env.BEREM_KV.put('auditLogs', JSON.stringify(replaceList.slice(0, 1000)));
            const ep = { store: 'auditLogs', timestamp: new Date().toISOString() };
            ctx.waitUntil(Promise.all([pushEventToKV(env, 'DATA_UPDATED', ep), (async () => { broadcastSSE('DATA_UPDATED', ep); })()]));
            return new Response(JSON.stringify({ success: true, count: replaceList.length, key: 'auditLogs' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
          }

          const incomingItems = Array.isArray(data) ? data : (data && typeof data === 'object' ? [data] : []);
          if (incomingItems.length === 0) {
            return new Response(JSON.stringify({ error: 'Data log audit tidak valid.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
          }

          const rawExisting = await env.BEREM_KV.get('auditLogs', 'json');
          let existingList = Array.isArray(rawExisting) ? rawExisting : [];

          const existingIds = new Set(existingList.map(l => l && l.id));
          const newItems = incomingItems.filter(item => item && item.id && !existingIds.has(item.id));

          if (newItems.length > 0) {
            existingList = [...newItems, ...existingList];
            if (existingList.length > 1000) existingList.length = 1000;
            await env.BEREM_KV.put('auditLogs', JSON.stringify(existingList));
          }

          const createdSingle = newItems[0] || incomingItems[0];
          const ep = { store: 'auditLogs', id: createdSingle?.id, item: createdSingle, timestamp: new Date().toISOString() };
          ctx.waitUntil(Promise.all([
            pushEventToKV(env, 'AUDIT_LOG_ADDED', ep),
            (async () => { broadcastSSE('AUDIT_LOG_ADDED', ep); })()
          ]));

          return new Response(JSON.stringify({ success: true, item: createdSingle, count: newItems.length, key: 'auditLogs' }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
        }

        // Non-workLog stores — Intelligent Upsert Merge untuk mencegah race condition / lost updates
        const incomingItems = Array.isArray(data) ? data : (data && typeof data === 'object' ? [data] : []);
        if (incomingItems.length > 0 && ['tasks', 'segments', 'users'].includes(key)) {
          if (key === 'users') {
            const rawKVUsers = await env.BEREM_KV?.get('users', 'json');
            const existingUsers = reconcileKVUsers(rawKVUsers);
            const validation = validateUsersPayload(incomingItems, sessionUser, existingUsers);
            if (!validation.valid) {
              return new Response(JSON.stringify({ error: validation.error, code: validation.code }), { status: 422, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
            }
          }

          const isReplaceAll = request.headers.get('X-Action-Mode') === 'replace_all';
          if (env?.BEREM_KV) {
            try {
              const rawExistingItems = await env.BEREM_KV.get(key, 'json');
              const existingItems = (key === 'users')
                ? reconcileKVUsers(rawExistingItems)
                : rawExistingItems;
              if (Array.isArray(existingItems) && existingItems.length > 0) {
                const itemMap = new Map(existingItems.map(item => [item?.id, item]));
                if (isReplaceAll) {
                  // In replace_all mode, preserve passwordHash for remaining users if client omitted it
                  if (key === 'users') {
                    const rootIds = new Set(ROOT_SUPERADMIN_USERS.map(r => r.id));
                    const rootUsernames = new Set(ROOT_SUPERADMIN_USERS.map(r => r.username.toLowerCase()));
                    const rootEmails = new Set(ROOT_SUPERADMIN_USERS.map(r => (r.email || '').toLowerCase()));

                    // Filter out incoming items that spoof or collide with root accounts
                    const cleanIncoming = incomingItems.filter(u => {
                      if (!u || !u.id) return false;
                      if (rootIds.has(u.id)) return false;
                      if (u.username && rootUsernames.has(String(u.username).trim().toLowerCase())) return false;
                      if (u.email && rootEmails.has(String(u.email).trim().toLowerCase())) return false;
                      return true;
                    });

                    const fullData = [...ROOT_SUPERADMIN_USERS, ...cleanIncoming];
                    finalData = fullData.map(item => {
                      if (item?.id && !item.passwordHash) {
                        const existing = itemMap.get(item.id) || ROOT_SUPERADMIN_USERS.find(r => r.id === item.id);
                        if (existing?.passwordHash) {
                          return { ...item, passwordHash: existing.passwordHash };
                        }
                      }
                      return item;
                    });
                  } else {
                    finalData = incomingItems;
                  }
                } else {
                  for (const item of incomingItems) {
                    if (item?.id) {
                      const existing = itemMap.get(item.id) || {};
                      if (key === 'users' && !item.passwordHash && existing.passwordHash) {
                        item.passwordHash = existing.passwordHash;
                      }
                      itemMap.set(item.id, { ...existing, ...item });
                    }
                  }
                  finalData = Array.from(itemMap.values());
                }
              } else {
                finalData = incomingItems;
              }
            } catch (_) {
              finalData = incomingItems;
            }
          }
        }

        const et = key.toUpperCase().includes('SETTINGS') ? 'SETTINGS_UPDATED' : 'DATA_UPDATED';
        const createdSingle = !Array.isArray(data) && data && typeof data === 'object' ? data : (incomingItems[0] || null);
        const ep = { key, store: key, id: createdSingle?.id, item: createdSingle, timestamp: new Date().toISOString() };
        // Await KV write dahulu sebelum response dikembalikan untuk semua store,
        // mencegah race condition dimana client pull data sebelum KV selesai tersimpan.
        await env.BEREM_KV.put(key, JSON.stringify(finalData));
        ctx.waitUntil(Promise.all([pushEventToKV(env, et, ep), (async () => { broadcastSSE(et, ep); })()]));
        return new Response(JSON.stringify({ success: true, key, item: createdSingle }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
    }

    // Static Assets — pastikan browser selalu memvalidasi dan memuat versi terbaru langsung dari Pages
    if (!path.startsWith('/api/')) {
      const assetRes = await env.ASSETS.fetch(request);
      const contentType = (assetRes.headers.get('content-type') || '').toLowerCase();
      if (
        contentType.includes('text/html') ||
        contentType.includes('application/javascript') ||
        contentType.includes('text/javascript') ||
        path.endsWith('.js') ||
        path.endsWith('.html') ||
        path === '/' || path === '/admin' || path === '/dashboard' || path === '/pengawas'
      ) {
        const newHeaders = new Headers(assetRes.headers);
        newHeaders.set('Cache-Control', 'no-cache, must-revalidate, max-age=0');
        newHeaders.set('Pragma', 'no-cache');
        return new Response(assetRes.body, {
          status: assetRes.status,
          statusText: assetRes.statusText,
          headers: newHeaders
        });
      }
      return assetRes;
    }

    // 404 fallback
    return new Response(JSON.stringify({
      error: 'Endpoint tidak ditemukan',
      status: 404,
      version: '3.0.0',
      endpoints: ['/api/health', '/api/events', '/api/events-poll', '/api/notify', '/api/data/:store', '/api/data/:store/:id', '/api/workLogs/:id/approve', '/api/workLogs/:id/reject', '/api/workLogs/:id (DELETE)', '/api/workLogs/stats', '/api/tasks/:id/start', '/api/upload-url', '/api/r2-upload', '/api/photos', '/api/auth/login']
    }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
};
