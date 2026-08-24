/**
 * api.js - Enterprise Data Layer & State Store for Command Center Berem
 * Seeded with 3 Precise OSRM Route-Snapped Segments in Kota Ambon (Maluku).
 */

const STORAGE_KEY = 'BEREM_GIS_OSRM_AMBON_V8_FULL_CORRIDOR';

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
      "assignedTo": "Regu Merah Putih",
      "lastUpdate": "2026-08-25 01:00:00",
      "coordinates": [
        [
          -3.659896,
          128.189226
        ],
        [
          -3.659718,
          128.188805
        ],
        [
          -3.659715,
          128.188799
        ],
        [
          -3.659592,
          128.188843
        ],
        [
          -3.659497,
          128.188896
        ],
        [
          -3.659371,
          128.188987
        ],
        [
          -3.659359,
          128.188999
        ]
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
      "leader": "Willem Titaley",
      "contact": "0812-4411-0001",
      "membersCount": 6,
      "status": "active",
      "assignedSegment": "SEG-001",
      "completedKm": 0.097
    },
    {
      "id": "TEAM-002",
      "name": "Regu Pattimura",
      "leader": "Jacob Latuconsina",
      "contact": "0812-4411-0002",
      "membersCount": 6,
      "status": "active",
      "assignedSegment": "-",
      "completedKm": 0
    },
    {
      "id": "TEAM-003",
      "name": "Regu Siwalima",
      "leader": "Ahmad Hehanussa",
      "contact": "0812-4411-0003",
      "membersCount": 6,
      "status": "active",
      "assignedSegment": "-",
      "completedKm": 0
    }
  ],
  "tasks": [
    {
      "id": "TSK-101",
      "segmentId": "SEG-001",
      "teamId": "TEAM-001",
      "teamName": "Regu Merah Putih",
      "staRange": "STA 00+000 - STA 00+097",
      "targetLengthMeter": 97,
      "category": "Potong Rumput",
      "status": "completed",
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
      "category": "Potong Rumput",
      "staClaim": "STA 00+000 - STA 00+097",
      "distanceMeters": 97,
      "status": "approved",
      "gpsLat": -3.6596,
      "gpsLng": 128.1888,
      "startTime": "2026-08-25 08:00:00",
      "endTime": "2026-08-25 10:30:00",
      "verifiedBy": "Admin Root",
      "verifiedAt": "2026-08-25 11:00:00",
      "remarks": "Bahu jalan bersih rapi sepanjang 97 meter",
      "beforePhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Rumput Liar STA 00+000</text></svg>",
      "afterPhoto": "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Bersih Tervalidasi</text></svg>"
    }
  ]
};

class BeremEnterpriseAPI {
  constructor() {
    this.data = this.loadData();
  }

  loadData() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.segments && parsed.segments.length >= 1 && parsed.teams && parsed.teams.length >= 1) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Gagal membaca LocalStorage:', e);
    }
    this.saveData(DEFAULT_INITIAL_DATA);
    return JSON.parse(JSON.stringify(DEFAULT_INITIAL_DATA));
  }

  saveData(data) {
    this.data = data;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
      console.error('Gagal menyimpan ke LocalStorage:', e);
    }
    window.dispatchEvent(new CustomEvent('berem:data-changed', { detail: { timestamp: new Date().toISOString() } }));
  }

  resetData() {
    this.saveData(JSON.parse(JSON.stringify(DEFAULT_INITIAL_DATA)));
    this.addAuditLog("Reset Database", "Seluruh dataset dikembalikan ke kondisi rute OSRM 3 titik presisi Kota Ambon", "Admin Root");
    return this.data;
  }

  addAuditLog(action, details, operator = "Admin Command Center") {
    if (!this.data.auditLogs) this.data.auditLogs = [];
    const logItem = {
      id: `AUD-${String(this.data.auditLogs.length + 1).padStart(3, '0')}`,
      action,
      operator,
      details,
      timestamp: this.getTimestamp()
    };
    this.data.auditLogs.unshift(logItem);
    this.saveData(this.data);
    return logItem;
  }

  async getAuditLogs() {
    return JSON.parse(JSON.stringify(this.data.auditLogs || []));
  }

  async getWaypoints() {
    return JSON.parse(JSON.stringify(this.data.waypoints || []));
  }

  // Segments CRUD
  async getSegments() {
    return JSON.parse(JSON.stringify(this.data.segments));
  }

  async getSegmentById(id) {
    return this.data.segments.find(s => s.id === id) || null;
  }

  async createSegment(segData) {
    const newId = `SEG-${String(this.data.segments.length + 1).padStart(3, '0')}`;
    const newSegment = {
      id: newId,
      status: 'pending',
      assignedTo: 'Belum Ditugaskan',
      lastUpdate: this.getTimestamp(),
      lengthKm: Number((segData.lengthMeter / 1000).toFixed(3)),
      beforePhoto: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23222'/><text x='20' y='50' fill='%23ef4444' font-size='16'>[FOTO BARU] Butuh Penanganan</text></svg>",
      afterPhoto: "",
      ...segData
    };
    this.data.segments.push(newSegment);
    this.addAuditLog("Tambah Ruas Master", `Membuat ruas baru ${newSegment.name} (${newSegment.staStart} - ${newSegment.staEnd})`);
    this.saveData(this.data);
    return newSegment;
  }

  async updateSegment(id, updateFields) {
    const idx = this.data.segments.findIndex(s => s.id === id);
    if (idx !== -1) {
      this.data.segments[idx] = { ...this.data.segments[idx], ...updateFields, lastUpdate: this.getTimestamp() };
      this.addAuditLog("Edit Ruas Master", `Memperbarui data teknis segmen ${id}`);
      this.saveData(this.data);
      return this.data.segments[idx];
    }
    throw new Error('Segmen tidak ditemukan');
  }

  async deleteSegment(id) {
    const idx = this.data.segments.findIndex(s => s.id === id);
    if (idx !== -1) {
      const removed = this.data.segments.splice(idx, 1)[0];
      this.addAuditLog("Hapus Ruas Master", `Menghapus segmen ${id} (${removed.name}) dari master data`);
      this.saveData(this.data);
      return true;
    }
    return false;
  }

  // Teams CRUD
  async getTeams() {
    return JSON.parse(JSON.stringify(this.data.teams));
  }

  // Tasks CRUD
  async getTasks() {
    return JSON.parse(JSON.stringify(this.data.tasks));
  }

  async createTask(taskData) {
    const newTask = {
      id: `TSK-${Math.floor(100 + Math.random() * 900)}`,
      status: 'in_progress',
      assignedDate: new Date().toISOString().split('T')[0],
      ...taskData
    };
    this.data.tasks.unshift(newTask);

    const seg = this.data.segments.find(s => s.id === taskData.segmentId);
    if (seg) {
      seg.status = 'in_progress';
      seg.assignedTo = taskData.teamName;
      seg.category = taskData.category;
      seg.lastUpdate = this.getTimestamp();
    }

    this.addAuditLog("Penerbitan Penugasan", `Menugaskan ${taskData.teamName} pada ${taskData.staRange} (${taskData.category})`);
    this.saveData(this.data);
    return newTask;
  }

  // Work Logs
  async getWorkLogs() {
    return JSON.parse(JSON.stringify(this.data.workLogs));
  }

  async submitWorkLog(logData) {
    const newLog = {
      id: `LOG-${Math.floor(900 + Math.random() * 900)}`,
      status: 'pending_approval',
      verifiedBy: '-',
      verifiedAt: '-',
      startTime: logData.startTime || this.getTimestamp(),
      endTime: logData.endTime || this.getTimestamp(),
      ...logData
    };
    this.data.workLogs.unshift(newLog);

    const seg = this.data.segments.find(s => s.id === logData.segmentId);
    if (seg) {
      seg.status = 'waiting_approval';
      seg.lastUpdate = this.getTimestamp();
      if (logData.beforePhoto) seg.beforePhoto = logData.beforePhoto;
      if (logData.afterPhoto) seg.afterPhoto = logData.afterPhoto;
    }

    if (logData.taskId) {
      const tsk = this.data.tasks.find(t => t.id === logData.taskId);
      if (tsk) tsk.status = 'submitted';
    }

    this.addAuditLog("Penerimaan Laporan Kerja", `Laporan masuk dari ${logData.teamName} pada ${logData.staClaim}`);
    this.saveData(this.data);
    return newLog;
  }

  async approveWorkLog(logId, adminName = 'Admin Command Center', remarks = 'Laporan disetujui & tervalidasi') {
    const log = this.data.workLogs.find(l => l.id === logId);
    if (!log) throw new Error('Laporan tidak ditemukan');

    log.status = 'approved';
    log.verifiedBy = adminName;
    log.verifiedAt = this.getTimestamp();
    log.remarks = remarks;

    const seg = this.data.segments.find(s => s.id === log.segmentId);
    if (seg) {
      seg.status = 'approved';
      seg.lastUpdate = this.getTimestamp();
      if (log.afterPhoto) seg.afterPhoto = log.afterPhoto;
    }

    if (log.taskId) {
      const tsk = this.data.tasks.find(t => t.id === log.taskId);
      if (tsk) tsk.status = 'completed';
    }

    this.addAuditLog("QA/QC Approval", `Menyetujui pengerjaan ${log.id} (${log.staClaim}) oleh ${log.teamName}. Ruas jalan tervalidasi Hijau.`, adminName);
    this.saveData(this.data);
    return log;
  }

  async rejectWorkLog(logId, adminName = 'Admin Command Center', reason = 'Bukti foto atau jarak tidak sesuai') {
    const log = this.data.workLogs.find(l => l.id === logId);
    if (!log) throw new Error('Laporan tidak ditemukan');

    log.status = 'rejected';
    log.verifiedBy = adminName;
    log.verifiedAt = this.getTimestamp();
    log.remarks = `Ditolak: ${reason}`;

    const seg = this.data.segments.find(s => s.id === log.segmentId);
    if (seg) {
      seg.status = 'in_progress';
      seg.lastUpdate = this.getTimestamp();
    }

    if (log.taskId) {
      const tsk = this.data.tasks.find(t => t.id === log.taskId);
      if (tsk) tsk.status = 'in_progress';
    }

    this.addAuditLog("QA/QC Penolakan", `Menolak laporan ${log.id} (${log.staClaim}). Alasan: ${reason}`, adminName);
    this.saveData(this.data);
    return log;
  }

  exportDatabaseJSON() {
    return JSON.stringify(this.data, null, 2);
  }

  importDatabaseJSON(jsonString) {
    try {
      const parsed = JSON.parse(jsonString);
      if (parsed.segments && parsed.workLogs) {
        this.saveData(parsed);
        this.addAuditLog("Restore Database", "Database dipulihkan dari file JSON eksternal");
        return true;
      }
    } catch (e) {
      console.error("Format JSON tidak valid:", e);
    }
    return false;
  }

  getTimestamp() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const yyyy = now.getFullYear();
    const mm = pad(now.getMonth() + 1);
    const dd = pad(now.getDate());
    const hh = pad(now.getHours());
    const min = pad(now.getMinutes());
    const ss = pad(now.getSeconds());
    return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
  }
}

export const api = new BeremEnterpriseAPI();
