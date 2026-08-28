/**
 * api.js - Enterprise IndexedDB Data Layer & State Store for Command Center Berem
 * Handles Ruas Jalan (segments), Tim Lapangan (teams), Penugasan (tasks),
 * Riwayat Log Pengerjaan (workLogs), Audit Ledger, and Map Tiles (with 300MB LRU limit)
 * all backed by native browser IndexedDB.
 */

const DB_NAME = 'BEREM_ENTERPRISE_GIS_DB';
const DB_VERSION = 1;
const MAX_TILE_CACHE_BYTES = 300 * 1024 * 1024; // 300 MB

const DEFAULT_INITIAL_DATA = {
  "segments": [
    {
      "id": "SEG-001",
      "name": "Ruas Jembatan Merah Putih (Koridor Bahu Jalan)",
      "roadName": "Koridor Utama Jembatan Merah Putih",
      "staStart": "STA 00+000",
      "staEnd": "STA 00+097",
      "lengthMeter": 97,
      "lengthKm": 0.097,
      "status": "approved",
      "category": "Potong Rumput",
      "teamId": "TEAM-001",
      "assignedTo": "Regu Merah Putih",
      "supervisor": "Ir. Hendra Saputra, ST",
      "lastUpdate": "2026-08-25 11:00:00",
      "coordinates": [
        [-3.659896, 128.189226],
        [-3.659718, 128.188805],
        [-3.659715, 128.188799],
        [-3.659592, 128.188843],
        [-3.659497, 128.188896],
        [-3.659371, 128.188987],
        [-3.659359, 128.188999]
      ],
      "waypoints": [
        [-3.659896, 128.189226],
        [-3.659592, 128.188843],
        [-3.659359, 128.188999]
      ],
      "waypointNodes": [
        { "no": 1, "lat": -3.659896, "lng": 128.189226, "label": "Titik Awal (Inlet Jembatan)", "isStart": true },
        { "no": 2, "lat": -3.659592, "lng": 128.188843, "label": "Titik Penanda 2 (Bahu Tengah)" },
        { "no": 3, "lat": -3.659359, "lng": 128.188999, "label": "Titik Akhir (STA 00+097)", "isEnd": true }
      ],
      "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16' font-weight='bold'>[BEFORE] Rumput Liar 40cm</text><text x='30' y='80' fill='%2394a3b8' font-size='12'>STA 00+000 s/d 00+097</text></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16' font-weight='bold'>[AFTER] Bersih Tuntas & Rapi</text><text x='30' y='80' fill='%2394a3b8' font-size='12'>Verifikasi Selesai QA/QC</text></svg>"
    }
  ],
  "waypoints": [],
  "teams": [
    {
      "id": "TEAM-001",
      "name": "Regu Merah Putih",
      "supervisor": "Ir. Hendra Saputra, ST",
      "contact": "0812-4411-0001",
      "membersCount": 8,
      "equipment": "3x Mesin Rumput Stihl, 1x Dump Truck Mini, Rambu K3 & APD Lengkap",
      "specialization": "Koridor Utama Jembatan & Arteri",
      "status": "active",
      "assignedSegment": "SEG-001",
      "completedKm": 0.097
    },
    {
      "id": "TEAM-002",
      "name": "Regu Pattimura",
      "supervisor": "Jacob Latuconsina, MT",
      "contact": "0812-4411-0002",
      "membersCount": 7,
      "equipment": "2x Mesin Rumput, 1x Chainsaw, Cangkul & Sekop",
      "specialization": "Bahu Jalan & Pembersihan Saluran",
      "status": "active",
      "assignedSegment": "-",
      "completedKm": 0.0
    },
    {
      "id": "TEAM-003",
      "name": "Regu Siwalima",
      "supervisor": "Ahmad Hehanussa, ST",
      "contact": "0812-4411-0003",
      "membersCount": 6,
      "equipment": "2x Mesin Pemotong Rumput, Rambu Barikade",
      "specialization": "Pemangkasan Ranting & Vegetasi",
      "status": "active",
      "assignedSegment": "-",
      "completedKm": 0.0
    },
    {
      "id": "TEAM-004",
      "name": "Regu Martha Christina",
      "supervisor": "Willem Titaley, S.Tr",
      "contact": "0812-4411-0004",
      "membersCount": 8,
      "equipment": "3x Mesin Rumput, 1x Mobil Pickup Operasional",
      "specialization": "Normalisasi Bahu Jalan & Drainase",
      "status": "active",
      "assignedSegment": "-",
      "completedKm": 0.0
    }
  ],
  "tasks": [
    {
      "id": "TSK-101",
      "segmentId": "SEG-001",
      "teamId": "TEAM-001",
      "teamName": "Regu Merah Putih",
      "supervisor": "Ir. Hendra Saputra, ST",
      "staRange": "STA 00+000 - STA 00+097",
      "targetLengthMeter": 97,
      "category": "Potong Rumput",
      "status": "completed",
      "priority": "Tinggi",
      "assignedDate": "2026-08-25"
    }
  ],
  "workLogs": [
    {
      "id": "LOG-901",
      "taskId": "TSK-101",
      "segmentId": "SEG-001",
      "teamId": "TEAM-001",
      "teamName": "Regu Merah Putih",
      "supervisor": "Ir. Hendra Saputra, ST",
      "category": "Potong Rumput",
      "staClaim": "STA 00+000 - STA 00+097",
      "distanceMeters": 97,
      "status": "approved",
      "gpsLat": -3.6596,
      "gpsLng": 128.1888,
      "startTime": "2026-08-25 08:00:00",
      "endTime": "2026-08-25 10:30:00",
      "timestamp": "2026-08-25 10:30:00",
      "verifiedBy": "Ir. Hendra Saputra, ST (Pengawas Lapangan)",
      "verifiedAt": "2026-08-25 11:00:00",
      "remarks": "Pemotongan rumput liar setinggi 40cm pada bahu jalan sebelah kiri dan kanan tuntas bersih sesuai SOP K3.",
      "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Rumput Liar STA 00+000</text></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Bersih Tervalidasi</text></svg>"
    },
    {
      "id": "LOG-902",
      "taskId": "TSK-101",
      "segmentId": "SEG-001",
      "teamId": "TEAM-001",
      "teamName": "Regu Merah Putih",
      "supervisor": "Ir. Hendra Saputra, ST",
      "category": "Bersih Saluran Drainase",
      "staClaim": "STA 00+000 - STA 00+050",
      "distanceMeters": 50,
      "status": "approved",
      "gpsLat": -3.6597,
      "gpsLng": 128.1889,
      "startTime": "2026-08-25 10:45:00",
      "endTime": "2026-08-25 11:45:00",
      "timestamp": "2026-08-25 11:45:00",
      "verifiedBy": "Ir. Hendra Saputra, ST (Pengawas Lapangan)",
      "verifiedAt": "2026-08-25 12:00:00",
      "remarks": "Pengangkatan endapan sedimentasi dan sampah plastik pada tali air inlet jembatan agar air mengalir lancar.",
      "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23f59e0b' font-size='16'>[BEFORE] Sedimen Saluran</text></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2338bdf8' font-size='16'>[AFTER] Saluran Bersih</text></svg>"
    }
  ],
  "auditLogs": [
    {
      "id": "AUD-001",
      "action": "Inisialisasi Sistem",
      "operator": "System Super Admin",
      "details": "Database IndexedDB BEREM siap dengan relasi 3-Tier ID dan kapasitas cache peta 300MB.",
      "timestamp": "2026-08-25 08:00:00"
    }
  ]
};

class BeremEnterpriseAPI {
  constructor() {
    this.dbPromise = this.initDB();
  }

  /**
   * Initialize IndexedDB with object stores for all entities
   */
  async initDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;

        // 1. Segments Store (Ruas Jalan)
        if (!db.objectStoreNames.contains('segments')) {
          const segStore = db.createObjectStore('segments', { keyPath: 'id' });
          segStore.createIndex('status', 'status', { unique: false });
          segStore.createIndex('teamId', 'teamId', { unique: false });
        }

        // 2. Teams Store (Pengawas & Tim Lapangan)
        if (!db.objectStoreNames.contains('teams')) {
          const teamStore = db.createObjectStore('teams', { keyPath: 'id' });
          teamStore.createIndex('status', 'status', { unique: false });
        }

        // 3. Tasks Store (Penugasan)
        if (!db.objectStoreNames.contains('tasks')) {
          const taskStore = db.createObjectStore('tasks', { keyPath: 'id' });
          taskStore.createIndex('segmentId', 'segmentId', { unique: false });
          taskStore.createIndex('teamId', 'teamId', { unique: false });
        }

        // 4. WorkLogs Store (Riwayat Pengerjaan & Log History)
        if (!db.objectStoreNames.contains('workLogs')) {
          const logStore = db.createObjectStore('workLogs', { keyPath: 'id' });
          logStore.createIndex('segmentId', 'segmentId', { unique: false });
          logStore.createIndex('teamId', 'teamId', { unique: false });
          logStore.createIndex('status', 'status', { unique: false });
        }

        // 5. AuditLogs Store (Buku Audit Aktivitas)
        if (!db.objectStoreNames.contains('auditLogs')) {
          db.createObjectStore('auditLogs', { keyPath: 'id' });
        }

        // 6. MapTiles Store (GIS Tiles Cache up to 300MB)
        if (!db.objectStoreNames.contains('mapTiles')) {
          const tileStore = db.createObjectStore('mapTiles', { keyPath: 'url' });
          tileStore.createIndex('accessedAt', 'accessedAt', { unique: false });
          tileStore.createIndex('timestamp', 'timestamp', { unique: false });
        }
      };

      request.onsuccess = async (event) => {
        const db = event.target.result;
        await this.seedInitialDataIfEmpty(db);
        resolve(db);
      };

      request.onerror = (event) => {
        console.error('IndexedDB Error:', event.target.error);
        reject(event.target.error);
      };
    });
  }

  async getDB() {
    return this.dbPromise;
  }

  /**
   * Seed default 3-tier data if stores are empty
   */
  async seedInitialDataIfEmpty(db) {
    const segments = await this.getAllFromStore(db, 'segments');
    if (segments.length === 0) {
      console.log('🌱 Melakukan inisialisasi awal dataset 3-Tier ke IndexedDB...');
      const tx = db.transaction(['segments', 'teams', 'tasks', 'workLogs', 'auditLogs'], 'readwrite');
      
      DEFAULT_INITIAL_DATA.segments.forEach(item => tx.objectStore('segments').put(item));
      DEFAULT_INITIAL_DATA.teams.forEach(item => tx.objectStore('teams').put(item));
      DEFAULT_INITIAL_DATA.tasks.forEach(item => tx.objectStore('tasks').put(item));
      DEFAULT_INITIAL_DATA.workLogs.forEach(item => tx.objectStore('workLogs').put(item));
      DEFAULT_INITIAL_DATA.auditLogs.forEach(item => tx.objectStore('auditLogs').put(item));

      return new Promise((resolve) => {
        tx.oncomplete = () => {
          console.log('✅ Inisialisasi IndexedDB Berhasil!');
          resolve();
        };
      });
    }
  }

  // =========================================================================
  // GENERIC INDEXEDDB HELPER METHODS
  // =========================================================================

  async getAllFromStore(db, storeName) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async getFromStore(db, storeName, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async putToStore(db, storeName, item) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.put(item);
      req.onsuccess = () => {
        this.notifyChange();
        resolve(item);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async deleteFromStore(db, storeName, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.delete(key);
      req.onsuccess = () => {
        this.notifyChange();
        resolve(true);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async clearStore(db, storeName) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.clear();
      req.onsuccess = () => {
        this.notifyChange();
        resolve(true);
      };
      req.onerror = () => reject(req.error);
    });
  }

  notifyChange() {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('berem:data-changed', { detail: { timestamp: new Date().toISOString() } }));
    }
  }

  getTimestamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  // =========================================================================
  // AUDIT LOGS
  // =========================================================================

  async addAuditLog(action, details, operator = "Admin Command Center") {
    const db = await this.getDB();
    const logs = await this.getAllFromStore(db, 'auditLogs');
    const logItem = {
      id: `AUD-${String(logs.length + 1).padStart(3, '0')}`,
      action,
      operator,
      details,
      timestamp: this.getTimestamp()
    };
    await this.putToStore(db, 'auditLogs', logItem);
    return logItem;
  }

  async getAuditLogs() {
    const db = await this.getDB();
    const logs = await this.getAllFromStore(db, 'auditLogs');
    return logs.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  }

  async getWaypoints() {
    return [];
  }

  // =========================================================================
  // RESET DATASET
  // =========================================================================

  async resetData() {
    const db = await this.getDB();
    await this.clearStore(db, 'segments');
    await this.clearStore(db, 'teams');
    await this.clearStore(db, 'tasks');
    await this.clearStore(db, 'workLogs');
    await this.clearStore(db, 'auditLogs');

    const tx = db.transaction(['segments', 'teams', 'tasks', 'workLogs', 'auditLogs'], 'readwrite');
    DEFAULT_INITIAL_DATA.segments.forEach(item => tx.objectStore('segments').put(item));
    DEFAULT_INITIAL_DATA.teams.forEach(item => tx.objectStore('teams').put(item));
    DEFAULT_INITIAL_DATA.tasks.forEach(item => tx.objectStore('tasks').put(item));
    DEFAULT_INITIAL_DATA.workLogs.forEach(item => tx.objectStore('workLogs').put(item));
    DEFAULT_INITIAL_DATA.auditLogs.forEach(item => tx.objectStore('auditLogs').put(item));

    await new Promise((resolve) => { tx.oncomplete = resolve; });
    await this.addAuditLog("Reset Database IndexedDB", "Seluruh dataset dikembalikan ke kondisi default rute OSRM Kota Ambon", "Admin Root");
    this.notifyChange();
  }

  // =========================================================================
  // ENTITY 1: RUAS JALAN (SEGMENTS) CRUD
  // =========================================================================

  async getSegments() {
    const db = await this.getDB();
    return await this.getAllFromStore(db, 'segments');
  }

  async getSegmentById(id) {
    const db = await this.getDB();
    return await this.getFromStore(db, 'segments', id);
  }

  async createSegment(segmentData) {
    const db = await this.getDB();
    const segments = await this.getAllFromStore(db, 'segments');
    const newId = `SEG-${String(segments.length + 1).padStart(3, '0')}`;
    
    let teamName = segmentData.assignedTo || 'Belum Ditugaskan';
    let supervisorName = segmentData.supervisor || 'Pengawas Lapangan';

    if (segmentData.teamId) {
      const team = await this.getTeamById(segmentData.teamId);
      if (team) {
        teamName = team.name;
        supervisorName = team.supervisor || supervisorName;
      }
    }

    const newSegment = {
      id: newId,
      name: segmentData.name || `Ruas Koridor ${newId}`,
      roadName: segmentData.roadName || segmentData.name || 'Koridor Baru',
      staStart: segmentData.staStart || 'STA 00+000',
      staEnd: segmentData.staEnd || 'STA 00+100',
      lengthMeter: Number(segmentData.lengthMeter) || 100,
      lengthKm: Number(segmentData.lengthKm) || ((Number(segmentData.lengthMeter) || 100) / 1000),
      status: segmentData.status || 'in_progress',
      category: segmentData.category || 'Potong Rumput',
      teamId: segmentData.teamId || 'TEAM-001',
      assignedTo: teamName,
      supervisor: supervisorName,
      lastUpdate: this.getTimestamp(),
      coordinates: segmentData.coordinates || [],
      waypoints: segmentData.waypoints || [],
      waypointNodes: segmentData.waypointNodes || [],
      beforePhoto: segmentData.beforePhoto || "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Kondisi Awal</text></svg>",
      afterPhoto: segmentData.afterPhoto || "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Penanganan Selesai</text></svg>",
      remarks: segmentData.remarks || 'Ruas baru terdaftar melalui Enterprise GIS Route Generator.'
    };

    await this.putToStore(db, 'segments', newSegment);
    await this.addAuditLog("Tambah Ruas Jalan", `Menambahkan ruas baru [${newId}] ${newSegment.name}`, "Operator GIS");
    return newSegment;
  }

  async updateSegment(id, updateFields) {
    const db = await this.getDB();
    const seg = await this.getFromStore(db, 'segments', id);
    if (!seg) return null;

    if (updateFields.teamId) {
      const team = await this.getTeamById(updateFields.teamId);
      if (team) {
        updateFields.assignedTo = team.name;
        updateFields.supervisor = team.supervisor || seg.supervisor;
      }
    }

    const updated = { ...seg, ...updateFields, lastUpdate: this.getTimestamp() };
    await this.putToStore(db, 'segments', updated);
    await this.addAuditLog("Update Ruas", `Memperbarui ruas [${id}] ${updated.name}`, "Operator GIS");
    return updated;
  }

  async deleteSegment(id) {
    const db = await this.getDB();
    const seg = await this.getFromStore(db, 'segments', id);
    if (!seg) return false;
    await this.deleteFromStore(db, 'segments', id);
    await this.addAuditLog("Hapus Ruas", `Menghapus ruas [${id}] ${seg.name}`, "Administrator");
    return true;
  }

  // =========================================================================
  // ENTITY 2: PENGAWAS & TIM LAPANGAN (TEAMS) CRUD
  // =========================================================================

  async getTeams() {
    const db = await this.getDB();
    return await this.getAllFromStore(db, 'teams');
  }

  async getTeamById(id) {
    const db = await this.getDB();
    return await this.getFromStore(db, 'teams', id);
  }

  async getTeamBySegmentId(segmentId) {
    const db = await this.getDB();
    const teams = await this.getAllFromStore(db, 'teams');
    return teams.find(t => t.assignedSegment === segmentId) || null;
  }

  async createTeam(teamData) {
    const db = await this.getDB();
    const teams = await this.getAllFromStore(db, 'teams');
    const newId = `TEAM-${String(teams.length + 1).padStart(3, '0')}`;
    
    const newTeam = {
      id: newId,
      name: teamData.name || `Regu ${newId}`,
      supervisor: teamData.supervisor || 'Pengawas Lapangan',
      contact: teamData.contact || '-',
      membersCount: Number(teamData.membersCount) || 6,
      equipment: teamData.equipment || 'Mesin Potong Rumput, APD',
      specialization: teamData.specialization || 'Pemeliharaan Rutin Berem',
      status: teamData.status || 'active',
      assignedSegment: teamData.assignedSegment || '-',
      completedKm: 0.0
    };

    await this.putToStore(db, 'teams', newTeam);
    await this.addAuditLog("Tambah Tim Lapangan", `Menambahkan regu [${newId}] ${newTeam.name}`, "Admin Operasional");
    return newTeam;
  }

  // =========================================================================
  // ENTITY 3: PENUGASAN & RIWAYAT PENGERJAAN (TASKS & WORKLOGS)
  // =========================================================================

  async getTasks() {
    const db = await this.getDB();
    return await this.getAllFromStore(db, 'tasks');
  }

  async getTasksBySegmentId(segmentId) {
    const db = await this.getDB();
    const tasks = await this.getAllFromStore(db, 'tasks');
    return tasks.filter(t => t.segmentId === segmentId);
  }

  async createTask(taskData) {
    const db = await this.getDB();
    const tasks = await this.getAllFromStore(db, 'tasks');
    const newId = `TSK-${String(tasks.length + 1).padStart(3, '0')}`;

    let teamName = taskData.teamName || 'Regu Terpilih';
    let supervisor = taskData.supervisor || 'Pengawas Lapangan';

    if (taskData.teamId) {
      const team = await this.getTeamById(taskData.teamId);
      if (team) {
        teamName = team.name;
        supervisor = team.supervisor || supervisor;
      }
    }

    const newTask = {
      id: newId,
      segmentId: taskData.segmentId,
      teamId: taskData.teamId || 'TEAM-001',
      teamName: teamName,
      supervisor: supervisor,
      staRange: taskData.staRange || 'STA 00+000 - STA 00+100',
      targetLengthMeter: Number(taskData.targetLengthMeter) || 100,
      category: taskData.category || 'Potong Rumput',
      status: taskData.status || 'in_progress',
      priority: taskData.priority || 'Sedang',
      assignedDate: this.getTimestamp().split(' ')[0]
    };

    await this.putToStore(db, 'tasks', newTask);

    // Update segment assignment
    if (taskData.segmentId) {
      await this.updateSegment(taskData.segmentId, {
        teamId: newTask.teamId,
        assignedTo: newTask.teamName,
        supervisor: newTask.supervisor,
        status: 'in_progress'
      });
    }

    await this.addAuditLog("Buat Penugasan", `Menerbitkan tugas [${newId}] untuk ${teamName} pada ruas ${taskData.segmentId}`, "Dispatcher");
    return newTask;
  }

  async getWorkLogs() {
    const db = await this.getDB();
    const logs = await this.getAllFromStore(db, 'workLogs');
    return logs.sort((a, b) => new Date(b.timestamp || b.startTime) - new Date(a.timestamp || a.startTime));
  }

  async getWorkLogsBySegmentId(segmentId) {
    const db = await this.getDB();
    const logs = await this.getAllFromStore(db, 'workLogs');
    return logs
      .filter(l => l.segmentId === segmentId)
      .sort((a, b) => new Date(b.timestamp || b.startTime) - new Date(a.timestamp || a.startTime));
  }

  async submitWorkLog(logData) {
    const db = await this.getDB();
    const logs = await this.getAllFromStore(db, 'workLogs');
    const newId = `LOG-${String(logs.length + 1).padStart(3, '0')}`;

    let teamName = logData.teamName || 'Regu Lapangan';
    let supervisor = logData.supervisor || 'Pengawas Lapangan';

    if (logData.teamId) {
      const team = await this.getTeamById(logData.teamId);
      if (team) {
        teamName = team.name;
        supervisor = team.supervisor || supervisor;
      }
    }

    const newLog = {
      id: newId,
      taskId: logData.taskId || `TSK-${newId.replace('LOG-', '')}`,
      segmentId: logData.segmentId,
      teamId: logData.teamId || 'TEAM-001',
      teamName: teamName,
      supervisor: supervisor,
      category: logData.category || 'Potong Rumput',
      staClaim: logData.staClaim || 'STA 00+000 - STA 00+100',
      distanceMeters: Number(logData.distanceMeters) || 100,
      status: logData.status || 'pending_approval',
      gpsLat: Number(logData.gpsLat) || -3.6596,
      gpsLng: Number(logData.gpsLng) || 128.1888,
      startTime: logData.startTime || this.getTimestamp(),
      endTime: logData.endTime || this.getTimestamp(),
      timestamp: this.getTimestamp(),
      verifiedBy: logData.verifiedBy || '-',
      verifiedAt: logData.verifiedAt || null,
      remarks: logData.remarks || 'Laporan hasil pengerjaan pemeliharaan rutin di lapangan.',
      beforePhoto: logData.beforePhoto || "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Kondisi Rumput</text></svg>",
      afterPhoto: logData.afterPhoto || "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Selesai Dipotong</text></svg>"
    };

    await this.putToStore(db, 'workLogs', newLog);
    await this.addAuditLog("Submit Log Lapangan", `Laporan pengerjaan [${newId}] disubmit oleh ${teamName}`, "Mandor/Regu");
    return newLog;
  }

  async approveWorkLog(id, verifiedBy = "Ir. Hendra Saputra, ST (Pengawas Lapangan)") {
    const db = await this.getDB();
    const log = await this.getFromStore(db, 'workLogs', id);
    if (!log) return null;

    log.status = 'approved';
    log.verifiedBy = verifiedBy;
    log.verifiedAt = this.getTimestamp();

    await this.putToStore(db, 'workLogs', log);

    // Update segment status and photos
    if (log.segmentId) {
      await this.updateSegment(log.segmentId, {
        status: 'approved',
        beforePhoto: log.beforePhoto,
        afterPhoto: log.afterPhoto
      });
    }

    await this.addAuditLog("Validasi QA/QC", `Menyetujui log pekerjaan [${id}] - Tervalidasi QA/QC`, verifiedBy);
    return log;
  }

  async rejectWorkLog(id, reason = "Pekerjaan kurang rapi", verifier = "Pengawas Lapangan") {
    const db = await this.getDB();
    const log = await this.getFromStore(db, 'workLogs', id);
    if (!log) return null;

    log.status = 'rejected';
    log.verifiedBy = verifier;
    log.verifiedAt = this.getTimestamp();
    log.remarks = `${log.remarks || ''} [DITOLAK: ${reason}]`;

    await this.putToStore(db, 'workLogs', log);
    await this.addAuditLog("Tolak Log Lapangan", `Menolak log [${id}]: ${reason}`, verifier);
    return log;
  }

  // =========================================================================
  // MAP TILES INDEXEDDB CACHE ENGINE (MAX 300 MB)
  // =========================================================================

  async getTileBlob(url) {
    const db = await this.getDB();
    const record = await this.getFromStore(db, 'mapTiles', url);
    if (record) {
      // Update access time for LRU
      record.accessedAt = Date.now();
      await this.putToStore(db, 'mapTiles', record);
      return record.blob;
    }
    return null;
  }

  async saveTileBlob(url, blob) {
    const db = await this.getDB();
    const record = {
      url,
      blob,
      size: blob.size,
      contentType: blob.type || 'image/png',
      timestamp: Date.now(),
      accessedAt: Date.now()
    };
    await this.putToStore(db, 'mapTiles', record);
    await this.pruneMapTilesIfExceeded(db);
    return record;
  }

  async pruneMapTilesIfExceeded(db, maxBytes = MAX_TILE_CACHE_BYTES) {
    try {
      const allTiles = await this.getAllFromStore(db, 'mapTiles');
      let totalSize = allTiles.reduce((acc, t) => acc + (t.size || 0), 0);

      if (totalSize > maxBytes) {
        console.log(`🧹 Cache Tile IndexedDB (${(totalSize / 1024 / 1024).toFixed(1)}MB) melebihi batas 300MB. Membersihkan tile terlama...`);
        // Sort by least recently accessed
        allTiles.sort((a, b) => (a.accessedAt || a.timestamp) - (b.accessedAt || b.timestamp));

        const targetSize = maxBytes * 0.85; // Prune to 255MB
        const tx = db.transaction('mapTiles', 'readwrite');
        const store = tx.objectStore('mapTiles');

        for (const tile of allTiles) {
          if (totalSize <= targetSize) break;
          store.delete(tile.url);
          totalSize -= (tile.size || 0);
        }
      }
    } catch (e) {
      console.warn('Prune tiles IndexedDB error:', e);
    }
  }

  async getMapTilesCacheStats() {
    const db = await this.getDB();
    const allTiles = await this.getAllFromStore(db, 'mapTiles');
    const totalBytes = allTiles.reduce((acc, t) => acc + (t.size || 0), 0);
    return {
      count: allTiles.length,
      totalBytes,
      totalMB: (totalBytes / (1024 * 1024)).toFixed(2),
      maxMB: 300
    };
  }
}

export const api = new BeremEnterpriseAPI();
