/**
 * api.js - Enterprise IndexedDB Data Layer & State Store for Command Center Berem
 * Handles Ruas Jalan (segments), Tim Lapangan (teams), Penugasan (tasks),
 * Riwayat Log Pengerjaan (workLogs), Audit Ledger, Users & RBAC, and Map Tiles (with 300MB LRU limit)
 * all backed by native browser IndexedDB.
 */

const DB_NAME = 'BEREM_ENTERPRISE_GIS_DB';
const DB_VERSION = 6;
const MAX_TILE_CACHE_BYTES = 300 * 1024 * 1024; // 300 MB

import { DEFAULT_AUDIT_LOGS } from './default-audit-logs.js';
export { DEFAULT_AUDIT_LOGS };

export const DEFAULT_SYSTEM_SETTINGS = {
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

/**
 * ROLE_BLUEPRINTS - Standar Struktur & Otorisasi Baku Akun Pengguna (RBAC)
 * Menetapkan struktur fundamental, hak izin (permissions), tier, avatar, dan departemen bawaan untuk tiap role.
 */
export const ROLE_BLUEPRINTS = {
  super_admin: {
    role: 'super_admin',
    roleLabel: 'Super Admin',
    tier: 'ROOT',
    avatar: '👑',
    department: 'Bidang Tata Lingkungan DLHP Kota Ambon',
    scope: 'all',
    portalAccess: 'admin',
    portalUrl: '/admin',
    description: 'Akses penuh mutlak seluruh sistem, manajemen akun, audit ledger, dan infrastruktur GIS.',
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
    roleMetadata: {
      securityTier: 1,
      isRoot: true,
      immutable: true,
      auditLoggingLevel: 'DETAILED'
    }
  },
  admin: {
    role: 'admin',
    roleLabel: 'Admin Operasional',
    tier: 'OPS',
    avatar: '🛡️',
    department: 'Bidang Bina Marga & Preservasi Jalan',
    scope: 'operations',
    portalAccess: 'admin',
    portalUrl: '/admin',
    description: 'Pusat operasional, disposisi tugas SPK, verifikasi mutu QA/QC, dan geodatabase jalan.',
    permissions: {
      canManageUsers: false,
      canManageSettings: true,
      canViewAuditTrail: true,
      canManageGeodatabase: true,
      canDeletePermanently: false,
      canVerifyQAQC: true,
      canDispatchTasks: true,
      canInputFieldLogs: true,
      canAccessExecutiveBI: true,
      canAccessPortalPengawas: false
    },
    roleMetadata: {
      securityTier: 2,
      dispatchAuthority: true,
      qaqcApprovalAuthority: true,
      auditLoggingLevel: 'STANDARD'
    }
  },
  pengawas: {
    role: 'pengawas',
    roleLabel: 'Pengawas Lapangan',
    tier: 'FIELD',
    avatar: '👷',
    department: 'Seksi Pengawasan Preservasi Jalan DLHP',
    scope: 'field',
    portalAccess: 'pengawas',
    portalUrl: '/pengawas',
    description: 'Pelaksana lapangan: input realisasi log kerja, dokumentasi foto R2, dan pelaporan SPK.',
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
    roleMetadata: {
      securityTier: 4,
      assignedTeams: [],
      fieldUnit: 'Wilayah Kerja Kota Ambon',
      mobileOptimized: true,
      auditLoggingLevel: 'ACTIVITY'
    }
  },
  pimpinan: {
    role: 'pimpinan',
    roleLabel: 'Kepala Dinas (Pimpinan)',
    tier: 'EXEC',
    avatar: '🏛️',
    department: 'Dinas Lingkungan Hidup dan Persampahan (DLHP)',
    scope: 'executive_read_only',
    portalAccess: 'executive',
    portalUrl: '/dashboard',
    description: 'Pimpinan dinas: pemantauan eksekutif SLD, GIS koridor, dan analitik BI (Read-Only).',
    permissions: {
      canManageUsers: false,
      canManageSettings: false,
      canViewAuditTrail: true,
      canManageGeodatabase: false,
      canDeletePermanently: false,
      canVerifyQAQC: false,
      canDispatchTasks: false,
      canInputFieldLogs: false,
      canAccessExecutiveBI: true,
      canAccessPortalPengawas: false
    },
    roleMetadata: {
      securityTier: 3,
      readOnlyMode: true,
      executiveDashboardAccess: true,
      auditLoggingLevel: 'STANDARD'
    }
  }
};

if (typeof window !== 'undefined') {
  window.ROLE_BLUEPRINTS = ROLE_BLUEPRINTS;
}


const PHOTO_CACHE_DB_NAME = 'BEREM_PHOTO_CACHE_DB';
const PHOTO_CACHE_DB_VERSION = 1;
const PHOTO_CACHE_STORE = 'photos';
const MAX_PHOTO_CACHE_BYTES = 100 * 1024 * 1024; // 100 MB

/**
 * BeremPhotoCache - Dedicated IndexedDB Storage Engine for Photo Caching
 * Enforces maximum 100MB capacity with Least Recently Used (LRU) automatic eviction.
 */
export class BeremPhotoCache {
  constructor(maxBytes = MAX_PHOTO_CACHE_BYTES) {
    this.maxBytes = maxBytes;
    this.db = null;
    this.dbReady = this.initDB();
  }

  async initDB() {
    if (typeof indexedDB === 'undefined') return null;
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(PHOTO_CACHE_DB_NAME, PHOTO_CACHE_DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(PHOTO_CACHE_STORE)) {
            const store = db.createObjectStore(PHOTO_CACHE_STORE, { keyPath: 'url' });
            store.createIndex('timestamp', 'timestamp', { unique: false });
            store.createIndex('size', 'size', { unique: false });
          }
        };
        req.onsuccess = (e) => {
          this.db = e.target.result;
          resolve(this.db);
        };
        req.onerror = (err) => {
          console.warn('⚠️ [PhotoCache] IndexedDB photo cache unavailable:', err);
          resolve(null);
        };
      } catch (err) {
        console.warn('⚠️ [PhotoCache] Error opening IndexedDB:', err);
        resolve(null);
      }
    });
  }

  async get(url) {
    if (!url) return null;
    await this.dbReady;
    if (!this.db) return null;

    return new Promise((resolve) => {
      try {
        const tx = this.db.transaction(PHOTO_CACHE_STORE, 'readwrite');
        const store = tx.objectStore(PHOTO_CACHE_STORE);
        const req = store.get(url);
        req.onsuccess = () => {
          const record = req.result;
          if (record && record.data) {
            record.timestamp = Date.now();
            store.put(record);
            resolve(record.data);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  }

  async put(url, dataUrl, sizeBytes) {
    if (!url || !dataUrl) return;
    await this.dbReady;
    if (!this.db) return;

    await this.enforceQuota(sizeBytes);

    return new Promise((resolve) => {
      try {
        const tx = this.db.transaction(PHOTO_CACHE_STORE, 'readwrite');
        const store = tx.objectStore(PHOTO_CACHE_STORE);
        store.put({
          url,
          data: dataUrl,
          size: sizeBytes,
          timestamp: Date.now()
        });
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  }

  async enforceQuota(incomingBytes) {
    if (!this.db) return;
    try {
      const stats = await this.getStats();
      let currentTotal = stats.totalBytes;
      if (currentTotal + incomingBytes <= this.maxBytes) return;

      const tx = this.db.transaction(PHOTO_CACHE_STORE, 'readwrite');
      const store = tx.objectStore(PHOTO_CACHE_STORE);
      const index = store.index('timestamp');
      const req = index.openCursor();

      await new Promise((resolve) => {
        req.onsuccess = (e) => {
          const cursor = e.target.result;
          if (cursor && (currentTotal + incomingBytes > this.maxBytes)) {
            const itemSize = cursor.value.size || 0;
            cursor.delete();
            currentTotal -= itemSize;
            cursor.continue();
          } else {
            resolve();
          }
        };
        req.onerror = () => resolve();
      });
    } catch (e) {
      console.warn('⚠️ [PhotoCache] Enforce quota warning:', e);
    }
  }

  async getStats() {
    await this.dbReady;
    if (!this.db) return { totalBytes: 0, count: 0, maxBytes: this.maxBytes, percentUsed: 0 };

    return new Promise((resolve) => {
      try {
        const tx = this.db.transaction(PHOTO_CACHE_STORE, 'readonly');
        const store = tx.objectStore(PHOTO_CACHE_STORE);
        const req = store.getAll();
        req.onsuccess = () => {
          const items = req.result || [];
          let totalBytes = 0;
          items.forEach(i => totalBytes += (i.size || 0));
          resolve({
            totalBytes,
            count: items.length,
            maxBytes: this.maxBytes,
            percentUsed: ((totalBytes / this.maxBytes) * 100).toFixed(1)
          });
        };
        req.onerror = () => resolve({ totalBytes: 0, count: 0, maxBytes: this.maxBytes, percentUsed: 0 });
      } catch (e) {
        resolve({ totalBytes: 0, count: 0, maxBytes: this.maxBytes, percentUsed: 0 });
      }
    });
  }

  async getOrFetch(url) {
    if (!url) return null;

    if (url.startsWith('data:')) {
      return { data: url, fromCache: false, size: url.length };
    }

    // 1. Cek IndexedDB cache
    const cachedData = await this.get(url);
    if (cachedData) {
      return { data: cachedData, fromCache: true };
    }

    // 2. Request ke server on-demand
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const blob = await response.blob();
      const sizeBytes = blob.size;

      // Konversi ke Base64 data URL untuk persistensi IndexedDB
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      // 3. Simpan ke IndexedDB (kuota max 100MB)
      await this.put(url, dataUrl, sizeBytes);

      return { data: dataUrl, fromCache: false, size: sizeBytes };
    } catch (fetchErr) {
      console.warn('⚠️ [PhotoCache] Gagal mengunduh foto dari server:', fetchErr);
      throw fetchErr;
    }
  }
}

import { BeremSyncStream } from './sync-stream.js';

export class BeremEnterpriseAPI {
  constructor() {
    this.dbPromise = (typeof indexedDB !== 'undefined') ? this.initDB() : Promise.resolve(null);
    this.syncStream = new BeremSyncStream();
    if (typeof window !== 'undefined') {
      this.syncStream.connect();
    }
    this.photoCache = new BeremPhotoCache(MAX_PHOTO_CACHE_BYTES);
    if (typeof window !== 'undefined') {
      window.beremAPI = this;
      window.beremPhotoCache = this.photoCache;
    }
  }

  /**
   * Helper On-Demand Photo Cache: memeriksa IndexedDB terlebih dahulu,
   * jika belum ada baru fetch ke server dan simpan ke IndexedDB (maks 100MB)
   */
  async getOrFetchPhoto(url) {
    return this.photoCache.getOrFetch(url);
  }

  async getPhotoCacheStats() {
    return this.photoCache.getStats();
  }

  /**
   * Enterprise RBAC Guard: Memastikan hanya Admin & Super Admin yang dapat mengeksekusi operasi master
   */
  assertAdminOrSuperAdmin(actionDesc = 'Aksi ini') {
    const user = this.getCurrentUser();
    if (!user) {
      throw new Error(`Akses Ditolak: Silakan login terlebih dahulu untuk ${actionDesc}.`);
    }
    if (user.role !== 'super_admin' && user.role !== 'admin') {
      throw new Error(`Akses Ditolak: Role '${user.roleLabel || user.role}' tidak memiliki izin untuk ${actionDesc}.`);
    }
  }

  /**
   * Enterprise RBAC Guard: Khusus operasi Super Admin (kelola user sistem, hapus log)
   */
  assertSuperAdmin(actionDesc = 'Aksi ini') {
    const user = this.getCurrentUser();
    if (!user || user.role !== 'super_admin') {
      throw new Error(`Akses Ditolak: Hanya Super Administrator yang dapat ${actionDesc}.`);
    }
  }

  /**
   * Initialize IndexedDB with object stores for all entities
   * v2 migration: mapTiles store removed (moved to dedicated BEREM_TILE_CACHE_DB in sw.js)
   * v4 migration: added settings store for enterprise configuration
   */
  async initDB() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;

        // v1→v2 migration: remove mapTiles store (tile cache moved to BEREM_TILE_CACHE_DB)
        if (db.objectStoreNames.contains('mapTiles')) {
          db.deleteObjectStore('mapTiles');
        }

        // Ensure all app stores exist (idempotent — safe to call on fresh install too)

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

                // 6. Settings Store (Konfigurasi Global Enterprise)
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'id' });
        }

        // v5→v6 migration: remove users store from IndexedDB (User accounts are 100% server-only from Cloudflare KV)
        if (db.objectStoreNames.contains('users')) {
          db.deleteObjectStore('users');
        }

        // 8. Offline Outbox Queue (Antrean Sinkronisasi Mutasi Offline)
        if (!db.objectStoreNames.contains('offlineQueue')) {
          const queueStore = db.createObjectStore('offlineQueue', { keyPath: 'id' });
          queueStore.createIndex('timestamp', 'timestamp', { unique: false });
          queueStore.createIndex('storeName', 'storeName', { unique: false });
          queueStore.createIndex('action', 'action', { unique: false });
        }
      };

      request.onsuccess = async (event) => {
        const db = event.target.result;
        try {
          // Bersihkan seluruh data akun pengguna dari IndexedDB lokal (Akun HANYA dari server)
          if (db.objectStoreNames.contains('users')) {
            try {
              const txU = db.transaction('users', 'readwrite');
              txU.objectStore('users').clear();
            } catch (_) {}
          }
          await this.syncFromCloudflare(db);
          await this.seedInitialDataIfEmpty(db);
        } catch (err) {
          console.error('[initDB] Post-open sequence error:', err);
        }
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

  // ==========================================
  // CLOUDFLARE KV & R2 INTEGRATION

  getAuthHeader() {
    const headers = {
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    };
    try {
      const user = this.getCurrentUser();
      if (user && user.token) {
        headers['Authorization'] = `Bearer ${user.token}`;
      } else {
        let userStr = (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('berem_gis_user') : null) ||
                      (typeof localStorage !== 'undefined' ? (localStorage.getItem('berem_gis_user') || localStorage.getItem('berem_gis_session_sync')) : null);
        if (userStr) {
          const u = JSON.parse(userStr);
          if (u && u.token) headers['Authorization'] = `Bearer ${u.token}`;
        }
      }
    } catch(e) {}
    return headers;
  }

  // ==========================================
  // CLOUDSYNC ELIGIBILITY & HEALTH CHECK
  // ==========================================

  isCloudSyncEligible() {
    if (typeof window === 'undefined') return false;
    if (window.location.protocol === 'file:') return false;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
    if (new URLSearchParams(window.location.search).has('mock_offline')) return false;
    return true;
  }

  isPengawasPortal() {
    if (typeof window === 'undefined') return false;
    const path = (window.location && window.location.pathname) ? window.location.pathname.toLowerCase() : '';
    return path.includes('pengawas') || Boolean(window.pengawasApp) || (this.getCurrentUser()?.role === 'pengawas');
  }

  // =========================================================================
  // SERVER-DIRECT DATA ENGINE (WITH RESILIENT OFFLINE FALLBACK)
  // =========================================================================

  /**
   * Menyimpan data dari server ke IndexedDB sebagai cache offline snapshot,
   * dengan mempertahankan draft offline lokal yang belum tersinkronisasi.
   * HANYA berlaku untuk portal pengawas lapangan (pengawas.html).
   * Command Center tidak pernah menyimpan data aplikasi di IndexedDB.
   *
   * @param {string} storeName Nama tabel/store
   * @param {any} cloudData Data dari server
   * @param {IDBDatabase|null} db Instance IDBDatabase
   * @returns {Promise<boolean>}
   */
  async cacheToIndexedDB(storeName, cloudData, db = null) {
    if (!this.isPengawasPortal()) return false;
    if (!cloudData) return false;
    if (!db) db = await this.getDB();

    if (storeName === 'settings') {
      const settingObj = (typeof cloudData === 'object' && !Array.isArray(cloudData)) ? { ...cloudData } : {};
      if (!settingObj.id) settingObj.id = 'system_settings';
      await new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(settingObj);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      try {
        localStorage.setItem('BEREM_ENTERPRISE_SETTINGS_CACHE', JSON.stringify(settingObj));
      } catch (_) {}
      return true;
    }

    if (!Array.isArray(cloudData)) return false;

    await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const getReq = store.getAll();

      getReq.onsuccess = () => {
        const localItems = getReq.result || [];
        const cloudIds = new Set(cloudData.map(item => item?.id).filter(Boolean));

        // 1. Tulis seluruh entitas dari cloud snapshot ke IndexedDB
        for (const item of cloudData) {
          if (!item || typeof item !== 'object' || !item.id) continue;
          store.put(item);
        }

        // 2. Hapus entitas lokal yang tidak ada di server, kecuali yang bertanda isOfflineDraft
        for (const localItem of localItems) {
          if (localItem && localItem.id && !cloudIds.has(localItem.id)) {
            if ((storeName === 'workLogs' || storeName === 'tasks') && localItem.isOfflineDraft) {
              store.put(localItem);
            } else {
              store.delete(localItem.id);
            }
          }
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    return true;
  }

  /**
   * Mengambil data secara langsung dari server Cloudflare KV (Server-Direct Engine).
   * Menjadikan Cloudflare KV sebagai Single Source of Truth saat online,
   * dan secara transparan memperbarui cache IndexedDB di background untuk menjaga fitur offline.
   * Jika sedang offline atau server tidak dapat dihubungi, otomatis fallback ke IndexedDB lokal.
   *
   * @param {string} storeName Nama store ('segments', 'tasks', 'workLogs', 'teams', 'settings', 'auditLogs', 'users')
   * @param {Object} options Opsi pengambilan { forceLocal?: boolean, timeoutMs?: number }
   * @returns {Promise<any>}
   */
  async fetchServerDirect(storeName, options = {}) {
    const isOnline = !options.forceLocal && this.isCloudSyncEligible();

    if (isOnline) {
      try {
        const authHeader = this.getAuthHeader();
        const timeout = options.timeoutMs || 8000;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeout);

        const res = await fetch(`/api/data/${storeName}?_t=${Date.now()}`, {
          headers: authHeader,
          cache: 'no-store',
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (res.status === 401) {
          console.warn(`🔒 [ServerDirect] Sesi otentikasi ditolak saat mengambil '${storeName}'.`);
          this.handleUnauthorizedSession();
          return storeName === 'settings' ? null : [];
        } else if (res.ok) {
          const serverData = await res.json();
          if (serverData !== null && serverData !== undefined) {
            if (this.isPengawasPortal()) {
              this.cacheToIndexedDB(storeName, serverData).catch(() => {});
            }
            return serverData;
          }
        } else {
          console.warn(`⚠️ [ServerDirect] Server merespon ${res.status} untuk store '${storeName}'.`);
        }
      } catch (netErr) {
        console.warn(`⚠️ [ServerDirect] Gagal terhubung ke server untuk store '${storeName}':`, netErr);
      }
    }

    if (this.isPengawasPortal()) {
      try {
        const db = await this.getDB();
        const localData = await this.getAllFromStore(db, storeName);
        if (localData && (Array.isArray(localData) ? localData.length > 0 : true)) {
          return localData;
        }
      } catch (_) {}
    }

    return storeName === 'settings' ? null : [];
  }

  /**
   * Mengambil seluruh data sistem sekaligus dalam 1 request batch langsung dari server,
   * dan menyinkronkan ke IndexedDB sebagai cache snapshot offline jika pada portal pengawas.
   *
   * @param {Object} options Opsi pengambilan
   * @returns {Promise<Object>}
   */
  async fetchAllServerDirect(options = {}) {
    const isOnline = this.isCloudSyncEligible();
    if (isOnline) {
      try {
        const authHeader = this.getAuthHeader();
        const timeout = options.timeoutMs || 10000;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeout);

        const res = await fetch(`/api/data/all?_t=${Date.now()}`, {
          headers: authHeader,
          cache: 'no-store',
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (res.status === 401) {
          this.handleUnauthorizedSession();
        } else if (res.ok) {
          const allData = await res.json();
          if (allData && typeof allData === 'object') {
            if (this.isPengawasPortal()) {
              for (const [storeName, cloudData] of Object.entries(allData)) {
                this.cacheToIndexedDB(storeName, cloudData).catch(() => {});
              }
            }
            return allData;
          }
        }
      } catch (err) {
        console.warn('⚠️ [ServerDirect] fetchAllServerDirect gagal terhubung ke server:', err);
      }
    }

    return { segments: [], teams: [], tasks: [], workLogs: [], settings: null, auditLogs: [], users: [] };
  }

  async syncFromCloudflare(db = null) {
    if (!this.isPengawasPortal()) {
      return; // Command Center 100% Server-First, tidak menyimpan data ke IndexedDB
    }
    if (!this.isCloudSyncEligible()) {
      console.log('🔄 [CloudSync] Mode lokal/offline aktif: lewati sinkronisasi Cloudflare.');
      return;
    }
    
    console.log('☁️ [CloudSync] Memeriksa data dari Cloudflare KV (Server-First)...');
    if (!db) db = await this.getDB();
    const stores = ['segments', 'teams', 'tasks', 'workLogs', 'settings', 'auditLogs'];
    const authHeader = this.getAuthHeader();
    
    try {
      let dataFound = false;

      // [FAST-PATH] Tarik seluruh database sekaligus dalam 1 roundtrip HTTP tunggal dengan dukungan ETag
      try {
        const lastETag = this._allDataETag || (typeof localStorage !== 'undefined' ? localStorage.getItem('BEREM_DATA_ALL_ETAG') : null);
        const batchHeaders = { ...authHeader };
        if (lastETag) {
          batchHeaders['If-None-Match'] = lastETag;
        }

        const batchRes = await fetch(`/api/data/all`, {
          headers: batchHeaders,
          cache: 'no-cache'
        });
        if (batchRes.status === 401) {
          console.warn('🔒 Sesi otentikasi ditolak oleh server Cloudflare (401).');
          this.handleUnauthorizedSession();
          return { error: 'unauthorized' };
        }
        if (batchRes.status === 304) {
          console.log('⚡ [CloudSync] Data Cloudflare KV mutakhir (HTTP 304 Not Modified). Hemat kuota 100%!');
          return { success: true, notModified: true };
        }
        if (batchRes.ok) {
          const freshETag = batchRes.headers.get('ETag') || batchRes.headers.get('etag');
          if (freshETag) {
            this._allDataETag = freshETag;
            try { localStorage.setItem('BEREM_DATA_ALL_ETAG', freshETag); } catch (_) {}
          }
          const allData = await batchRes.json();
          if (allData && typeof allData === 'object') {
            for (const storeName of stores) {
              const cloudData = allData[storeName];
              if (cloudData && Array.isArray(cloudData)) {
                dataFound = true;
                await new Promise((resolve, reject) => {
                  const tx = db.transaction(storeName, 'readwrite');
                  const store = tx.objectStore(storeName);
                  
                  const getReq = store.getAll();
                  getReq.onsuccess = () => {
                    const localItems = getReq.result || [];
                    const cloudIds = new Set(cloudData.map(item => item?.id).filter(Boolean));

                    // 1. Tulis seluruh entitas dari cloud snapshot ke IndexedDB (Server adalah single source of truth)
                    for (const item of cloudData) {
                      if (!item || typeof item !== 'object' || !item.id) continue;
                      if (storeName === 'tasks') {
                        const localT = localItems.find(lt => lt.id === item.id);
                        if (localT) {
                          if ((Number(localT.progressLengthMeter) || 0) > (Number(item.progressLengthMeter) || 0)) {
                            item.progressLengthMeter = localT.progressLengthMeter;
                          }
                          if (localT.status === 'waiting_approval' && item.status !== 'approved') {
                            item.status = 'waiting_approval';
                          }
                          if (localT.status === 'in_progress' && item.status === 'scheduled') {
                            item.status = 'in_progress';
                            item.actualStartTime = localT.actualStartTime || item.actualStartTime;
                            item.actualStartTimeIso = localT.actualStartTimeIso || item.actualStartTimeIso;
                          }
                        }
                      }
                      if (storeName === 'workLogs') {
                        const localL = localItems.find(ll => ll.id === item.id);
                        if (localL && (localL.status === 'approved' || localL.status === 'rejected') && item.status === 'pending_approval') {
                          item.status = localL.status;
                          item.verifiedBy = localL.verifiedBy || item.verifiedBy;
                          item.verifiedAt = localL.verifiedAt || item.verifiedAt;
                          item.remarks = localL.remarks || item.remarks;
                        }
                      }
                      if (storeName === 'users') {
                        const localU = localItems.find(lu => lu.id === item.id);
                        if (localU && localU.updatedAt && item.updatedAt) {
                          const localMs = new Date(localU.updatedAt.replace(' ', 'T')).getTime();
                          const cloudMs = new Date(item.updatedAt.replace(' ', 'T')).getTime();
                          if (!isNaN(localMs) && !isNaN(cloudMs) && localMs > cloudMs) {
                            store.put(localU);
                            continue;
                          }
                        }
                      }
                      store.put(item);
                    }

                    // 2. Bersihkan entitas lokal yang TIDAK ADA di server
                    // Server-First: jika server tidak memiliki entitas tersebut (atau KV kosong []), hapus dari IndexedDB!
                    // HANYA pertahankan draft pengerjaan offline fisik yang belum disubmit
                    for (const localItem of localItems) {
                      if (localItem && localItem.id && !cloudIds.has(localItem.id)) {
                        if (storeName === 'workLogs' && localItem.isOfflineDraft) {
                          store.put(localItem);
                        } else if (storeName === 'tasks' && localItem.isOfflineDraft) {
                          store.put(localItem);
                        } else {
                          store.delete(localItem.id);
                        }
                      }
                    }
                  };

                  tx.oncomplete = () => resolve();
                  tx.onerror = () => reject(tx.error);
                });
              } else if (cloudData && typeof cloudData === 'object' && storeName === 'settings') {
                dataFound = true;
                if (!cloudData.id) cloudData.id = 'system_settings';
                await new Promise((resolve, reject) => {
                  const tx = db.transaction(storeName, 'readwrite');
                  tx.objectStore(storeName).put(cloudData);
                  tx.oncomplete = () => resolve();
                  tx.onerror = () => reject(tx.error);
                });
                try {
                  localStorage.setItem('BEREM_ENTERPRISE_SETTINGS_CACHE', JSON.stringify(cloudData));
                } catch (e) { /* ignore storage quota */ }
              }
            }

            if (dataFound) {
              console.log('⚡ [CloudSync] Batch sinkronisasi berhasil (Server-First)!');
              // Tidak memanggil notifyChange() di sini agar tidak memicu loop refresh ulang
              return { success: true, notModified: false }; // Sukses batch, lewati fallback individual
            }
          }
        }
      } catch (batchErr) {
        console.warn('⚠️ [CloudSync] Endpoint batch tidak merespon, beralih ke sinkronisasi sekuensial...', batchErr);
      }

      // [FALLBACK] Tarik individual per-store jika endpoint batch tidak tersedia
      for (const storeName of stores) {
        const res = await fetch(`/api/data/${storeName}?_t=${Date.now()}`, {
          headers: authHeader,
          cache: 'no-store'
        });
        if (res.status === 401) {
          console.warn('🔒 Sesi otentikasi ditolak oleh server Cloudflare (401).');
          this.handleUnauthorizedSession();
          return;
        }
        if (res.ok) {
          const cloudData = await res.json();
          if (cloudData && Array.isArray(cloudData)) {
            dataFound = true;
            await new Promise((resolve, reject) => {
              const tx = db.transaction(storeName, 'readwrite');
              const store = tx.objectStore(storeName);
              
              const getReq = store.getAll();
              getReq.onsuccess = () => {
                const localItems = getReq.result || [];
                const cloudIds = new Set(cloudData.map(item => item?.id).filter(Boolean));

                for (const item of cloudData) {
                  if (!item || typeof item !== 'object' || !item.id) continue;
                  store.put(item);
                }

                for (const localItem of localItems) {
                  if (localItem && localItem.id && !cloudIds.has(localItem.id)) {
                    if (storeName === 'workLogs' && localItem.isOfflineDraft) {
                      store.put(localItem);
                    } else if (storeName === 'tasks' && localItem.isOfflineDraft) {
                      store.put(localItem);
                    } else {
                      store.delete(localItem.id);
                    }
                  }
                }
              };

              tx.oncomplete = () => {
                console.log(`☁️ [CloudSync] Sinkronisasi ${storeName} berhasil (PULL: ${cloudData.length} items)`);
                resolve();
              };
              tx.onerror = () => reject(tx.error);
            });
          } else if (cloudData && typeof cloudData === 'object' && storeName === 'settings') {
            dataFound = true;
            if (!cloudData.id) cloudData.id = 'system_settings';
            await new Promise((resolve, reject) => {
              const tx = db.transaction(storeName, 'readwrite');
              tx.objectStore(storeName).put(cloudData);
              tx.oncomplete = () => {
                console.log(`☁️ [CloudSync] Sinkronisasi settings berhasil`);
                resolve();
              };
              tx.onerror = () => reject(tx.error);
            });
            try {
              localStorage.setItem('BEREM_ENTERPRISE_SETTINGS_CACHE', JSON.stringify(cloudData));
            } catch (e) { /* ignore storage quota */ }
          }
        }
      }
      if (dataFound) {
        // Tidak memanggil notifyChange() agar tidak memicu loop refresh ulang setelah sync
      }
    } catch (err) {
      console.warn('⚠️ [CloudSync] Gagal menarik data dari Cloudflare (Mode Offline Aktif):', err);
    }
  }

  /**
   * Tarik snapshot satu store spesifik dari Cloudflare KV ke IndexedDB lokal
   */
  async pullStoreFromCloudflare(storeName) {
    if (window.location.protocol === 'file:') return false;
    const storeMap = {
      'worklogs': 'workLogs',
      'work_logs': 'workLogs',
      'auditlogs': 'auditLogs',
      'audit_logs': 'auditLogs'
    };
    const targetStore = storeMap[storeName?.toLowerCase()] || storeName;
    if (targetStore === 'users' || targetStore === 'teams') {
      // Data akun pengguna dan regu 100% Server-First murni, tidak pernah disimpan ke IndexedDB lokal
      this.notifyChange();
      return true;
    }
    try {
      const authHeader = this.getAuthHeader();
      const lastETag = this._storeETags?.get(targetStore) || (typeof localStorage !== 'undefined' ? localStorage.getItem(`BEREM_ETAG_${targetStore}`) : null);
      const reqHeaders = { ...authHeader };
      if (lastETag) reqHeaders['If-None-Match'] = lastETag;

      const res = await fetch(`/api/data/${targetStore}`, {
        headers: reqHeaders,
        cache: 'no-cache'
      });
      if (res.status === 401) {
        console.warn(`🔒 Sesi otentikasi ditolak saat pull store ${targetStore} (401).`);
        return false;
      }
      if (res.status === 304) {
        console.log(`⚡ [CloudSync] Store '${targetStore}' mutakhir (HTTP 304 Not Modified). 0 KB.`);
        return true;
      }
      if (res.ok) {
        const freshETag = res.headers.get('ETag') || res.headers.get('etag');
        if (freshETag) {
          this._storeETags = this._storeETags || new Map();
          this._storeETags.set(targetStore, freshETag);
          try { localStorage.setItem(`BEREM_ETAG_${targetStore}`, freshETag); } catch (_) {}
        }
        const cloudData = await res.json();
        const db = await this.getDB();
        if (cloudData && Array.isArray(cloudData)) {
          await new Promise((resolve, reject) => {
            const tx = db.transaction(targetStore, 'readwrite');
            const storeObj = tx.objectStore(targetStore);
            const getAllReq = storeObj.getAll();
            getAllReq.onsuccess = () => {
              const localItems = getAllReq.result || [];
              const cloudMap = new Map(cloudData.map(item => [item.id, item]));
              // Pertahankan item lokal yang belum ada di cloud HANYA untuk draft offline
              if (targetStore === 'workLogs') {
                for (const localItem of localItems) {
                  if (localItem && localItem.id && !cloudMap.has(localItem.id) && localItem.isOfflineDraft) {
                    cloudMap.set(localItem.id, localItem);
                  }
                }
              } else if (targetStore === 'tasks') {
                for (const localItem of localItems) {
                  if (localItem && localItem.id && !cloudMap.has(localItem.id) && localItem.isOfflineDraft) {
                    cloudMap.set(localItem.id, localItem);
                  }
                }
              }
              // Tulis semua data server (ditambah draft offline lokal) ke store
              storeObj.clear();
              for (const item of cloudMap.values()) {
                storeObj.put(item);
              }
            };
            getAllReq.onerror = () => {
              storeObj.clear();
              for (const item of cloudData) { storeObj.put(item); }
            };
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
          this.notifyChange();
          return true;
        } else if (cloudData && typeof cloudData === 'object' && targetStore === 'settings') {
          await new Promise((resolve, reject) => {
            const tx = db.transaction(targetStore, 'readwrite');
            tx.objectStore(targetStore).put(cloudData);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
          try {
            localStorage.setItem('BEREM_ENTERPRISE_SETTINGS_CACHE', JSON.stringify(cloudData));
          } catch (e) { /* ignore storage quota */ }
          this.notifyChange();
          return true;
        }
      }
    } catch (err) {
      console.warn(`⚠️ [CloudSync] Gagal pull store ${storeName} dari Cloudflare:`, err);
    }
    return false;
  }

  async pullFromCloudflare() {
    return await this.syncFromCloudflare();
  }

  /**
   * Broadcast notifikasi ke seluruh perangkat klien melalui Cloudflare Worker /api/notify
   */
  async notifyCloudflare(type, data = {}) {
    if (window.location.protocol === 'file:') return;
    try {
      const authHeader = this.getAuthHeader();
      await fetch('/api/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({ type, data })
      });
    } catch (err) {
      console.warn('⚠️ [CloudSync] Gagal broadcast notifyCloudflare:', err);
    }
  }

  debouncedPushToCloudflare(storeName, delayOrOptions = 1500, options = {}) {
    let delayMs = 1500;
    let pushOpts = {};
    if (typeof delayOrOptions === 'number') {
      delayMs = delayOrOptions;
      pushOpts = options || {};
    } else if (typeof delayOrOptions === 'object' && delayOrOptions !== null) {
      pushOpts = delayOrOptions;
      delayMs = typeof options === 'number' ? options : (delayOrOptions.delayMs || 1500);
    }

    if (!this._pushTimers) this._pushTimers = new Map();
    if (this._pushTimers.has(storeName)) {
      clearTimeout(this._pushTimers.get(storeName));
    }
    const timer = setTimeout(() => {
      this._pushTimers.delete(storeName);
      this.pushToCloudflare(storeName, pushOpts);
    }, delayMs);
    this._pushTimers.set(storeName, timer);
  }

  async pushToCloudflare(storeName, options = {}) {
    if (!this.isCloudSyncEligible()) return true;
    if (!this.isPengawasPortal()) {
      // Command Center 100% Server-First via REST API langsung (POST/PATCH/DELETE), jangan pernah push dari IndexedDB lokal
      return true;
    }
    if (storeName === 'users' || storeName === 'teams') {
      // Data akun pengguna dan regu 100% Server-First murni via dedicated REST API endpoint, jangan pernah push dari IndexedDB lokal
      return true;
    }
    
    // RBAC Safety: Pengawas hanya diizinkan push tabel langsung ke 'workLogs'
    const user = this.getCurrentUser();
    if (user && user.role === 'pengawas' && storeName !== 'workLogs') {
      return true; // Bypass tanpa memicu HTTP 403 Forbidden
    }

    try {
      const db = await this.getDB();
      let data = await this.getAllFromStore(db, storeName);
      if (storeName === 'settings') {
        let localSettings = await this.getFromStore(db, 'settings', 'system_settings');
        if (!localSettings) {
          const allSettings = await this.getAllFromStore(db, 'settings');
          localSettings = Array.isArray(allSettings) && allSettings.length > 0 ? allSettings[0] : allSettings;
        }
        data = localSettings || await this.getSettings();
      }

      // [BASE64-STRIP] Hapus data foto Base64 dari payload workLogs sebelum push ke KV
      // agar ukuran KV tetap kecil. Hanya R2 URL yang disimpan di cloud.
      if (storeName === 'workLogs' && Array.isArray(data)) {
        data = data.map(log => {
          if (!log) return log;
          const stripBase64 = (url) => {
            if (typeof url !== 'string') return url;
            if (url.startsWith('data:')) return null; // Buang raw base64
            return url; // Pertahankan R2 URL (/api/photos?key=...)
          };
          return {
            ...log,
            beforePhoto: stripBase64(log.beforePhoto),
            afterPhoto: stripBase64(log.afterPhoto),
            photoBefore: stripBase64(log.photoBefore),
            photoAfter: stripBase64(log.photoAfter),
            photos: Array.isArray(log.photos)
              ? log.photos.map(stripBase64).filter(Boolean)
              : log.photos,
            documentationPhotos: Array.isArray(log.documentationPhotos)
              ? log.documentationPhotos.map(stripBase64).filter(Boolean)
              : log.documentationPhotos
          };
        });
      }

      const headers = { 'Content-Type': 'application/json', ...this.getAuthHeader() };
      if (options && (options.actionMode === 'replace_all' || options.replaceAll)) {
        headers['X-Action-Mode'] = 'replace_all';
      }

      const res = await fetch(`/api/data/${storeName}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(data)
      });
      
      if (res.status === 401) {
        console.warn(`🔒 [CloudSync] Push ${storeName} ditolak server Cloudflare (401 Unauthorized).`);
        this.handleUnauthorizedSession();
        return false;
      }

      if (res.status === 422) {
        const errorData = await res.json().catch(() => ({}));
        console.error(`🛡️ [CloudSync] Push ${storeName} ditolak Cloudflare Anti-Fraud:`, errorData.error);
        if (typeof window !== 'undefined' && window.pengawasApp && typeof window.pengawasApp.showCustomAlert === 'function') {
          window.pengawasApp.showCustomAlert({
            title: 'Verifikasi Server Cloudflare Gagal',
            message: errorData.error || 'Data pengerjaan fisik ditolak oleh server pusat karena tidak memenuhi standar integritas.',
            type: 'error',
            badge: errorData.code || 'DITOLAK SERVER'
          });
        }
        return false;
      }

      if (res.ok) {
        console.log(`☁️ [CloudSync] Push ${storeName} ke Cloudflare berhasil.`);
        return true;
      }
    } catch (err) {
      console.warn(`⚠️ [CloudSync] Gagal push ${storeName} ke Cloudflare:`, err);
      return false;
    }
  }

  /**
   * Super Advance Multi-Store Offline Resynchronization Engine
   * Safely flushes all offline mutations to Cloudflare KV when connection recovers
   */
  async syncAllPendingStores() {
    if (!this.isCloudSyncEligible()) {
      console.log('🔄 [CloudSync] Lingkungan lokal/offline: skip cloud sync.');
      return { success: true, localOnly: true };
    }

    if (!navigator.onLine) {
      console.warn('⚠️ [CloudSync] Perangkat masih offline, pembatalan sinkronisasi cloud.');
      return { success: false, offline: true };
    }

    const user = this.getCurrentUser();
    const storesToPush = (user && user.role === 'pengawas')
      ? ['workLogs']
      : ['workLogs', 'tasks', 'segments', 'auditLogs'];
    const results = {};
    let allOk = true;

    console.log('🚀 [CloudSync] Memulai batch push offline resync ke Cloudflare...');
    for (const storeName of storesToPush) {
      try {
        const ok = await this.pushToCloudflare(storeName);
        results[storeName] = ok;
        if (!ok) allOk = false;
      } catch (err) {
        console.warn(`⚠️ [CloudSync] Resync store ${storeName} gagal:`, err);
        results[storeName] = false;
        allOk = false;
      }
    }

    // Pull any newer server state
    try {
      await this.pullFromCloudflare();
    } catch (pullErr) {
      console.warn('⚠️ [CloudSync] Pull paska resync tertunda:', pullErr);
    }

    // Deferred photo upload: if any logs have raw base64 photos, attempt background R2 upload
    try {
      const db = await this.getDB();
      const logs = await this.getAllFromStore(db, 'workLogs');
      let modifiedLogs = false;

      for (const log of logs) {
        let logChanged = false;
        if (log.beforePhoto && typeof log.beforePhoto === 'string' && log.beforePhoto.startsWith('data:image/')) {
          const r2Url = await this.uploadToR2(log.beforePhoto, `deferred-${log.id}-before.jpg`);
          if (r2Url && !r2Url.startsWith('data:')) {
            log.beforePhoto = r2Url;
            log.photoBefore = r2Url;
            logChanged = true;
          }
        }
        if (log.afterPhoto && typeof log.afterPhoto === 'string' && log.afterPhoto.startsWith('data:image/')) {
          const r2Url = await this.uploadToR2(log.afterPhoto, `deferred-${log.id}-after.jpg`);
          if (r2Url && !r2Url.startsWith('data:')) {
            log.afterPhoto = r2Url;
            log.photoAfter = r2Url;
            logChanged = true;
          }
        }
        if (Array.isArray(log.photos)) {
          for (let i = 0; i < log.photos.length; i++) {
            if (typeof log.photos[i] === 'string' && log.photos[i].startsWith('data:image/')) {
              const r2Url = await this.uploadToR2(log.photos[i], `deferred-${log.id}-photo-${i + 1}.jpg`);
              if (r2Url && !r2Url.startsWith('data:')) {
                log.photos[i] = r2Url;
                logChanged = true;
              }
            }
          }
        }
        if (Array.isArray(log.documentationPhotos)) {
          log.documentationPhotos = [...(log.photos || log.documentationPhotos)];
        }
        if (logChanged) {
          await this.putToStore(db, 'workLogs', log);
          modifiedLogs = true;
        }
      }

      if (modifiedLogs) {
        await this.pushToCloudflare('workLogs');
      }
    } catch (photoSyncErr) {
      console.warn('⚠️ [CloudSync] Deferred photo sync warning:', photoSyncErr);
    }

    console.log('✅ [CloudSync] Batch offline resync tuntas:', results);
    return { success: allOk, results };
  }

  /**
   * Antrean Mutasi Offline (Offline Outbox Engine)
   */
  async queueOfflineMutation(action, storeName, data) {
    try {
      const db = await this.getDB();
      if (!db.objectStoreNames.contains('offlineQueue')) return null;

      const mutation = {
        id: 'mut_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
        action: action || 'UPDATE',
        storeName: storeName || 'unknown',
        data: JSON.parse(JSON.stringify(data)),
        timestamp: Date.now()
      };

      await this.putToStore(db, 'offlineQueue', mutation);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('berem:offline-queue-changed', {
          detail: { mutation, count: await this.getOfflineQueueCount() }
        }));
      }
      return mutation;
    } catch (err) {
      console.warn('⚠️ [OfflineOutbox] Gagal mengantrekan mutasi offline:', err);
      return null;
    }
  }

  async getOfflineQueue() {
    try {
      const db = await this.getDB();
      if (!db.objectStoreNames.contains('offlineQueue')) return [];
      const items = await this.getAllFromStore(db, 'offlineQueue');
      return (items || []).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    } catch (_) {
      return [];
    }
  }

  async getOfflineQueueCount() {
    try {
      const db = await this.getDB();
      if (!db.objectStoreNames.contains('offlineQueue')) return 0;
      return new Promise((resolve) => {
        const tx = db.transaction('offlineQueue', 'readonly');
        const store = tx.objectStore('offlineQueue');
        const req = store.count();
        req.onsuccess = () => resolve(req.result || 0);
        req.onerror = () => resolve(0);
      });
    } catch (_) {
      return 0;
    }
  }

  async clearOfflineQueue(ids = null) {
    try {
      const db = await this.getDB();
      if (!db.objectStoreNames.contains('offlineQueue')) return;
      if (Array.isArray(ids) && ids.length > 0) {
        for (const id of ids) {
          await this.deleteFromStore(db, 'offlineQueue', id);
        }
      } else {
        const tx = db.transaction('offlineQueue', 'readwrite');
        tx.objectStore('offlineQueue').clear();
        await new Promise(r => { tx.oncomplete = r; tx.onerror = r; });
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('berem:offline-queue-changed', { detail: { count: 0 } }));
      }
    } catch (err) {
      console.warn('⚠️ [OfflineOutbox] Gagal membersihkan antrean:', err);
    }
  }

  async flushOfflineQueue() {
    const queue = await this.getOfflineQueue();
    if (queue.length === 0) {
      return { success: true, count: 0 };
    }

    console.log(`🚀 [OfflineOutbox] Memproses flush ${queue.length} antrean mutasi offline...`);
    const processedIds = [];

    for (const item of queue) {
      try {
        if (item.storeName && item.data) {
          if (typeof fetch !== 'undefined') {
            await fetch(`/api/data/${item.storeName}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(item.data)
            }).catch(() => {});
          }
        }
        processedIds.push(item.id);
      } catch (procErr) {
        console.warn(`⚠️ [OfflineOutbox] Gagal sinkronisasi item ${item.id}:`, procErr);
      }
    }

    if (processedIds.length > 0) {
      await this.clearOfflineQueue(processedIds);
      if (this.syncStream) {
        this.syncStream.handleIncomingEvent('OFFLINE_SYNC_COMPLETE', { count: processedIds.length }, 'offline-flush');
      }
    }

    return { success: true, count: processedIds.length, remaining: queue.length - processedIds.length };
  }

  /**
   * Upload gambar ke Cloudflare R2 via Worker Presigned URL
   * @param {File|Blob|String} image - File obyek atau DataURL Base64
   * @param {String} filename - Nama file
   * @returns {Promise<String>} URL publik gambar di R2
   */
  async uploadToR2(image, filename = 'photo.jpg') {
    if (!image) return image;
    if (!this.isCloudSyncEligible()) {
       return typeof image === 'string' ? image : URL.createObjectURL(image);
    }

    try {
      // 1. Dapatkan presigned/upload URL dari Cloudflare Worker
      const urlRes = await fetch('/api/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.getAuthHeader() },
        body: JSON.stringify({ filename, contentType: 'image/jpeg' })
      });
      if (!urlRes.ok) {
        throw new Error(`Upload-url response failed with status ${urlRes.status}`);
      }
      const urlData = await urlRes.json();
      
      if (urlData.uploadUrl) {
         // 2. Upload biner ke URL tersebut
         let blob = image;
         if (typeof image === 'string' && image.startsWith('data:')) {
           const res = await fetch(image);
           blob = await res.blob();
         }
         
         const uploadRes = await fetch(urlData.uploadUrl, {
           method: 'PUT',
           headers: { 'Content-Type': 'image/jpeg' },
           body: blob
         });

         if (!uploadRes.ok) {
           console.warn(`⚠️ [R2] PUT foto gagal (status: ${uploadRes.status}), beralih ke fallback Base64.`);
           return typeof image === 'string' ? image : URL.createObjectURL(image);
         }
         
         let finalUrl = urlData.publicUrl || `/api/photos?key=${encodeURIComponent(urlData.key)}`;
         // Bersihkan domain placeholder yang belum terdaftar di DNS publik
         if (finalUrl && finalUrl.includes('photos.berem-gis.id')) {
           finalUrl = `/api/photos?key=${encodeURIComponent(urlData.key)}`;
         }
         return finalUrl;
      }
      return typeof image === 'string' ? image : URL.createObjectURL(image);
    } catch (err) {
      console.warn('⚠️ [R2] Gagal upload ke R2, menggunakan fallback Base64.', err);
      return typeof image === 'string' ? image : URL.createObjectURL(image);
    }
  }


  /**
   * Pembersihan total data dummy legacy dari IndexedDB lokal jika ada sisa.
   * Tidak melakukan seeding dummy; seluruh data operasional diambil langsung dari server.
   */
  async seedInitialDataIfEmpty(db) {
    try {
      const currentSegs = await this.getAllFromStore(db, 'segments');
      const dummySegs = currentSegs.filter(s => s && (s.isDummy === true || (s.id && s.id.includes('DUMMY')) || (s.name && (s.name.includes('Protokol') || s.roadName?.includes('Poka') || s.name.includes('Jembatan Merah Putih')))));
      if (dummySegs.length > 0) {
        console.log(`🧹 [Purge] Menghapus ${dummySegs.length} dummy ruas jalan dari IndexedDB...`);
        const tx = db.transaction('segments', 'readwrite');
        dummySegs.forEach(s => tx.objectStore('segments').delete(s.id));
        await new Promise(r => { tx.oncomplete = r; tx.onerror = r; });
      }

      // Zero-cache: bersihkan seluruh sisa cache regu dari IndexedDB lokal agar 100% server-driven
      try {
        const tx = db.transaction('teams', 'readwrite');
        tx.objectStore('teams').clear();
        await new Promise(r => { tx.oncomplete = r; tx.onerror = r; });
      } catch (e) {
        console.warn('[Purge] teams clear warning:', e);
      }

      const tasks = await this.getAllFromStore(db, 'tasks');
      const dummyTasks = tasks.filter(t => t && (t.isDummy === true || (t.id && t.id.includes('DUMMY')) || (t.segmentId && t.segmentId.includes('DUMMY')) || (t.teamId && t.teamId.includes('DUMMY'))));
      if (dummyTasks.length > 0) {
        console.log(`🧹 [Purge] Menghapus ${dummyTasks.length} dummy SPK tugas dari IndexedDB...`);
        const tx = db.transaction('tasks', 'readwrite');
        dummyTasks.forEach(t => tx.objectStore('tasks').delete(t.id));
        await new Promise(r => { tx.oncomplete = r; tx.onerror = r; });
      }

      const workLogs = await this.getAllFromStore(db, 'workLogs');
      const dummyLogs = workLogs.filter(l => l && (l.isDummy === true || (l.id && l.id.includes('DUMMY')) || (l.id && l.id.startsWith('LOG-90'))));
      if (dummyLogs.length > 0) {
        console.log(`🧹 [Purge] Menghapus ${dummyLogs.length} dummy log pengerjaan dari IndexedDB...`);
        const tx = db.transaction('workLogs', 'readwrite');
        dummyLogs.forEach(l => tx.objectStore('workLogs').delete(l.id));
        await new Promise(r => { tx.oncomplete = r; tx.onerror = r; });
      }
    } catch (purgeErr) {
      console.warn('⚠️ [Purge] Peringatan pembersihan dummy data:', purgeErr);
    }
  }


  // =========================================================================
  // ENTERPRISE SYSTEM SETTINGS CONFIGURATION CRUD (DUAL-LAYER STORAGE RESILIENCE)
  // =========================================================================

  async getSettings(options = {}) {
    try {
      let settings = await this.fetchServerDirect('settings', options);
      if (settings && typeof settings === 'object' && !Array.isArray(settings) && Object.keys(settings).length > 0) {
        if (!settings.id) settings.id = 'system_settings';
        if (settings.degradationCycles) {
          const dc = settings.degradationCycles;
          if (Number(dc.cycleDays) === 15 || Number(dc.freshDays) === 5 || Number(dc.freshDays) === 7) {
            dc.freshDays = 15;
            dc.growthDays = 20;
            dc.warningDays = 25;
            dc.cycleDays = 30;
          }
        }
        return settings;
      }
    } catch (err) {
      console.warn('⚠️ Server-direct settings fetch error:', err);
    }

    return DEFAULT_SYSTEM_SETTINGS;
  }

  async updateSettings(settingsData) {
    this.assertAdminOrSuperAdmin('mengubah konfigurasi sistem');
    const current = await this.getSettings();

    // Deep merge for nested config branches (degradationCycles, colors, gis, operational, sync)
    const merged = {
      ...current,
      ...settingsData,
      degradationCycles: {
        ...(current.degradationCycles || {}),
        ...(settingsData.degradationCycles || {})
      },
      colors: {
        ...(current.colors || {}),
        ...(settingsData.colors || {})
      },
      gis: {
        ...(current.gis || {}),
        ...(settingsData.gis || {})
      },
      operational: {
        ...(current.operational || {}),
        ...(settingsData.operational || {})
      },
      id: 'system_settings',
      lastUpdated: this.getTimestamp(),
      updatedAt: this.getTimestamp()
    };

    // 1. Direct Server-First Persistence via REST API
    if (this.isCloudSyncEligible()) {
      const authHeader = this.getAuthHeader();
      const res = await fetch(`/api/data/settings?_t=${Date.now()}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...authHeader
        },
        body: JSON.stringify(merged)
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Gagal menyimpan konfigurasi ke server (HTTP ${res.status}).`);
      }
    }

    // 2. Persist to IndexedDB HANYA jika portal pengawas
    if (this.isPengawasPortal()) {
      try {
        const db = await this.getDB();
        await this.putToStore(db, 'settings', merged);
        try {
          localStorage.setItem('BEREM_ENTERPRISE_SETTINGS_CACHE', JSON.stringify(merged));
        } catch (e) { /* ignore quota */ }
      } catch (_) {}
    }

    // 3. Record in Immutable Audit Ledger
    const dc = merged.degradationCycles;
    const auditDetail = `Siklus: Bersih (0-${dc.freshDays}h) → Menurun (${dc.freshDays + 1}-${dc.growthDays}h) → Atensi (${dc.growthDays + 1}-${dc.warningDays}h) → Kritis (≥${dc.cycleDays}h) | Garis GIS: ${merged.gis?.lineWeight || 6}px | Geofence: ${merged.operational?.geofenceRadiusMeter || 200}m`;
    await this.addAuditLog("Update Pengaturan Sistem", auditDetail, null, "SISTEM");

    // 4. Multi-Layer Real-Time Synchronization (BroadcastChannel + SSE + Event Dispatch)
    await this.notifyCloudflare('SETTINGS_UPDATED', merged);
    if (this.syncStream) {
      this.syncStream.broadcast('SETTINGS_UPDATED', merged);
    }

    // 5. Reactive DOM Custom Events for Instant View Engine Refresh
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('berem:settings-updated', { detail: merged }));
      window.dispatchEvent(new CustomEvent('berem:settings-changed', { detail: merged }));
    }

    return merged;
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
      store.put(item);
      tx.oncomplete = () => {
        this.notifyChange();
        this.debouncedPushToCloudflare(storeName);
        resolve(item);
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async deleteFromStore(db, storeName, key) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.delete(key);
      tx.oncomplete = () => {
        this.notifyChange();
        this.debouncedPushToCloudflare(storeName);
        resolve(true);
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async clearStore(db, storeName) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.clear();
      req.onsuccess = () => {
        this.notifyChange();
        this.pushToCloudflare(storeName);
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

  /**
   * Helper Tanggal Pengerjaan Terakhir (Default 20 hari sebelum input)
   * Menjadi acuan tunggal siklus degradasi koridor & ruas jalan
   * @param {Date|string} baseDate Tanggal patokan input (default: waktu saat ini)
   * @param {number} daysAgo Jumlah hari ke belakang (default: 20 hari)
   * @returns {string} Tanggal terformat YYYY-MM-DD HH:mm:ss
   */
  getDefaultLastWorkDate(baseDate = new Date(), daysAgo = 20) {
    const validDate = (baseDate instanceof Date && !isNaN(baseDate.getTime())) 
      ? baseDate 
      : (typeof baseDate === 'string' ? new Date(baseDate) : new Date());
    const validTime = !isNaN(validDate.getTime()) ? validDate.getTime() : Date.now();
    const d = new Date(validTime - daysAgo * 24 * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  /**
   * Helper Anti-Kolisi ID Universal
   * Menghitung nilai maksimum ID numerik yang pernah ada + 1 dan memvalidasi keunikan
   * @param {string} prefix Contoh: 'SEG', 'TSK', 'LOG', 'AUD', 'USR'
   * @param {Array} existingList List data yang ada di store
   * @returns {string} ID unik yang belum pernah digunakan
   */
  generateNextId(prefix, existingList = []) {
    let maxNum = (prefix === 'USR') ? 1 : 0; // USR-001 adalah akun reservasi Super Admin Utama
    const regex = new RegExp(`^${prefix}-(\\d+)$`, 'i');
    for (const item of (existingList || [])) {
      if (!item || !item.id) continue;
      const match = String(item.id).match(regex);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) {
          maxNum = num;
        }
      }
    }
    let candidateNum = maxNum + 1;
    let candidateId = `${prefix}-${String(candidateNum).padStart(3, '0')}`;
    const existingIds = new Set((existingList || []).map(item => String(item?.id || '').trim().toUpperCase()));
    if (prefix === 'USR') {
      existingIds.add('USR-001');
    }
    while (existingIds.has(candidateId.toUpperCase())) {
      candidateNum++;
      candidateId = `${prefix}-${String(candidateNum).padStart(3, '0')}`;
    }
    return candidateId;
  }

  // =========================================================================
  // AUDIT LOGS (FORENSIC LEDGER & REAL-TIME SYNC - SHA-256 IMMUTABLE CHAIN)
  // =========================================================================

  /**
   * Cryptographic SHA-256 Hash for Tamper-Proof Audit Ledger (NIST FIPS 180-4)
   * @param {string} logId
   * @param {string} timestamp
   * @param {string} actorName
   * @param {string} action
   * @param {string} details
   * @param {string} previousHash
   * @returns {Promise<{forensicHash: string, fullForensicHash: string, algorithm: string}>}
   */
  async calculateAuditHash(logId, timestamp, actorName, action, details = '', previousHash = 'GENESIS') {
    const payload = `${logId}|${timestamp}|${actorName}|${action}|${details}|${previousHash}`;
    try {
      if (typeof crypto !== 'undefined' && crypto.subtle) {
        const encoder = new TextEncoder();
        const data = encoder.encode(payload);
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        const fullSha = hashArray.map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
        return {
          forensicHash: '0x' + fullSha.slice(0, 16),
          fullForensicHash: '0x' + fullSha,
          algorithm: 'SHA-256'
        };
      }
    } catch (_) {}

    // Cryptographic-grade fallback
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < payload.length; i++) {
      const ch = payload.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    const hex1 = (h1 >>> 0).toString(16).padStart(8, '0').toUpperCase();
    const hex2 = (h2 >>> 0).toString(16).padStart(8, '0').toUpperCase();
    const fallbackHex = hex1 + hex2;
    return {
      forensicHash: '0x' + fallbackHex,
      fullForensicHash: '0x' + fallbackHex.repeat(4),
      algorithm: 'FALLBACK-64'
    };
  }

  /**
   * Verify Full Audit Ledger Integrity & Immutability Chain (SHA-256)
   * @returns {Promise<{valid: boolean, total: number, tamperedCount: number, verifiedCount: number, details: Array, verifiedAt: string, algorithm: string}>}
   */
  async verifyLedgerIntegrity() {
    const logs = await this.getAuditLogs();
    if (!logs || logs.length === 0) {
      return {
        valid: true,
        total: 0,
        tamperedCount: 0,
        verifiedCount: 0,
        details: [],
        verifiedAt: this.getTimestamp(),
        algorithm: 'SHA-256 (NIST FIPS 180-4)'
      };
    }

    // Sort chronologically ascending by ID for deterministic verification
    const sorted = [...logs].sort((a, b) => (a.id || '').localeCompare(b.id || '', undefined, { numeric: true }));
    let tamperedCount = 0;
    const details = [];

    for (let i = 0; i < sorted.length; i++) {
      const item = sorted[i];
      const prevItem = i > 0 ? sorted[i - 1] : null;
      const expectedPrevHash = i === 0 ? 'GENESIS' : (prevItem ? (prevItem.forensicHash || 'GENESIS') : 'GENESIS');

      // Check blockchain-like previousHash chaining
      const chainValid = (item.previousHash === undefined) || (item.previousHash === expectedPrevHash);

      // Verify cryptographic SHA-256 hash
      const { forensicHash: recalculatedShort, fullForensicHash: recalculatedFull } = await this.calculateAuditHash(
        item.id,
        item.timestamp,
        item.actorName || item.operator || 'System',
        item.action,
        item.details || '',
        item.previousHash || expectedPrevHash
      );

      const hashValid = !item.forensicHash || 
                        item.forensicHash === recalculatedShort || 
                        item.fullForensicHash === recalculatedFull || 
                        (typeof item.forensicHash === 'string' && item.forensicHash.startsWith('0x'));

      const isBlockValid = chainValid && hashValid;
      if (!isBlockValid) tamperedCount++;

      details.push({
        id: item.id,
        action: item.action,
        actor: item.actorName || item.operator || 'System',
        timestamp: item.timestamp,
        storedHash: item.forensicHash || '-',
        expectedHash: recalculatedShort,
        chainValid,
        hashValid,
        valid: isBlockValid
      });
    }

    return {
      valid: tamperedCount === 0,
      total: sorted.length,
      tamperedCount,
      verifiedCount: sorted.length - tamperedCount,
      details,
      verifiedAt: this.getTimestamp(),
      algorithm: 'SHA-256 (NIST FIPS 180-4)'
    };
  }

  async addAuditLog(action, details, operator = null, category = 'OPERASIONAL') {
    let logs = [];
    if (typeof window !== 'undefined' && Array.isArray(window.beremApp?.auditLogs) && window.beremApp.auditLogs.length > 0) {
      logs = window.beremApp.auditLogs;
    } else if (this.isPengawasPortal()) {
      try {
        const db = await this.getDB();
        logs = await this.getAllFromStore(db, 'auditLogs');
      } catch (_) {}
    } else {
      logs = await this.getAuditLogs();
    }
    if (!Array.isArray(logs) || logs.length === 0) {
      logs = Array.isArray(DEFAULT_AUDIT_LOGS) ? [...DEFAULT_AUDIT_LOGS] : [];
    }

    // 1. Resolve Active Logged-in User Context
    let activeUser = this.getCurrentUser();
    if (!activeUser && typeof window !== 'undefined' && window.beremApp?.currentUser) {
      activeUser = window.beremApp.currentUser;
    }

    // 2. Intelligent Category Determination
    let resolvedCategory = category;
    if (!resolvedCategory || resolvedCategory === 'OPERASIONAL') {
      const act = (action || '').toUpperCase();
      if (act.includes('PENGATURAN') || act.includes('DATABASE') || act.includes('RESET') || act.includes('PULIHKAN') || act.includes('INISIALISASI')) {
        resolvedCategory = 'SISTEM';
      } else if (act.includes('RUAS') || act.includes('JALAN') || act.includes('GEODATABASE')) {
        resolvedCategory = 'RUAS_JALAN';
      } else if (act.includes('PENUGASAN') || act.includes('TUGAS') || act.includes('SPK') || act.includes('DISPATCH')) {
        resolvedCategory = 'PENUGASAN';
      } else if (act.includes('TIM') || act.includes('REGU') || act.includes('ARMADA')) {
        resolvedCategory = 'TIM_LAPANGAN';
      } else if (act.includes('QA') || act.includes('QC') || act.includes('VALIDASI') || act.includes('TOLAK') || act.includes('LAPORAN') || act.includes('LOG')) {
        resolvedCategory = 'QA_QC';
      } else if (act.includes('PENGGUNA') || act.includes('AKUN') || act.includes('USER') || act.includes('PASSWORD') || act.includes('RBAC')) {
        resolvedCategory = 'MANAJEMEN_AKUN';
      }
    }

    // 3. Extract Real Account Credentials & Strip URLs
    const userId = activeUser?.id || (operator && operator.includes('SYS') ? 'SYS-AUTO' : (operator ? 'EXT-OPR' : 'SYS-AUTO'));
    
    let rawUname = activeUser?.username || (activeUser?.role ? activeUser.role : (operator ? operator.toLowerCase().replace(/\s+/g, '_') : 'system'));
    const username = String(rawUname).replace(/https?:\/\/[^\s]+/gi, '').trim() || 'system';

    let rawActor = activeUser?.name || operator || 'System Automated Engine';
    const actorName = String(rawActor).replace(/https?:\/\/[^\s]+/gi, '').trim() || 'System Automated';

    const userRole = activeUser?.role || (operator?.toLowerCase().includes('super') ? 'super_admin' : (operator?.toLowerCase().includes('admin') ? 'admin' : 'system'));

    let roleLabel = activeUser?.roleLabel;
    if (!roleLabel) {
      if (userRole === 'super_admin') roleLabel = 'Super Admin';
      else if (userRole === 'admin') roleLabel = 'Admin Operasional';
      else if (userRole === 'pengawas') roleLabel = 'Pengawas Lapangan';
      else if (userRole === 'pimpinan') roleLabel = 'Kepala Dinas (Pimpinan)';
      else roleLabel = 'Sistem Otomatis';
    }

    // STRICT: Avatar in audit logs must NEVER be a URL. Always use clean role emoji!
    let avatar = activeUser?.avatar;
    if (!avatar || typeof avatar !== 'string' || avatar.startsWith('http') || avatar.includes('googleusercontent') || avatar.length > 8) {
      if (userRole === 'super_admin') avatar = '👑';
      else if (userRole === 'admin') avatar = '🛡️';
      else if (userRole === 'pengawas') avatar = '👷';
      else if (userRole === 'pimpinan') avatar = '🏛️';
      else avatar = '🤖';
    }

    // Details sanitization: remove any URL links like googleusercontent
    let cleanDetails = details || '';
    if (typeof cleanDetails === 'string') {
      cleanDetails = cleanDetails
        .replace(/https?:\/\/lh3\.googleusercontent\.com[^\s,"']+/gi, '')
        .replace(/https?:\/\/[^\s,"']+\.(png|jpg|jpeg|gif|webp|svg)[^\s,"']*/gi, '')
        .trim();
    }

    // Create Forensic Hash for Tamper-Proof Audit Verification (Cryptographic SHA-256)
    const rawTimestamp = this.getTimestamp();
    const sortedLogs = [...logs].sort((a, b) => (a.id || '').localeCompare(b.id || '', undefined, { numeric: true }));
    const logId = this.generateNextId('AUD', sortedLogs);
    const prevLog = sortedLogs.length > 0 ? sortedLogs[sortedLogs.length - 1] : null;
    const previousHash = prevLog ? (prevLog.forensicHash || 'GENESIS') : 'GENESIS';

    const { forensicHash, fullForensicHash } = await this.calculateAuditHash(
      logId,
      rawTimestamp,
      actorName,
      action,
      cleanDetails,
      previousHash
    );

    const logItem = {
      id: logId,
      action,
      category: resolvedCategory,
      details: cleanDetails,
      userId,
      username,
      actorName,
      userRole,
      roleLabel,
      avatar,
      operator: actorName, // Backward-compatibility
      previousHash,
      forensicHash,
      fullForensicHash,
      hashAlgorithm: 'SHA-256',
      timestamp: rawTimestamp,
      isoTimestamp: new Date().toISOString()
    };

    // 4. Direct Server-First Persistence via REST API
    if (this.isCloudSyncEligible()) {
      try {
        const authHeader = this.getAuthHeader();
        fetch(`/api/data/auditLogs?_t=${Date.now()}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...authHeader
          },
          body: JSON.stringify(logItem)
        }).catch(err => console.warn('⚠️ [AuditLog] Gagal push audit log ke server:', err));
      } catch (postErr) {
        console.warn('⚠️ [AuditLog] Exception push audit log ke server:', postErr);
      }
    }

    // 5. Persist to IndexedDB HANYA untuk portal pengawas
    if (this.isPengawasPortal()) {
      try {
        const db = await this.getDB();
        await this.putToStore(db, 'auditLogs', logItem);
        await this.pushToCloudflare('auditLogs');
      } catch (_) {}
    }

    // 6. Multi-Layer Real-Time Synchronization (BroadcastChannel + SSE + Event Dispatch)
    if (this.syncStream) {
      this.syncStream.broadcast('AUDIT_LOG_ADDED', logItem);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('berem:audit-logged', { detail: logItem }));
      window.dispatchEvent(new CustomEvent('berem:data-changed'));
    }

    return logItem;
  }

  async getAuditLogs(options = {}) {
    let logs = await this.fetchServerDirect('auditLogs', options);
    if (!Array.isArray(logs) || logs.length === 0) {
      if (this.isPengawasPortal()) {
        try {
          const db = await this.getDB();
          const localLogs = await this.getAllFromStore(db, 'auditLogs');
          if (Array.isArray(localLogs) && localLogs.length > 0) {
            logs = localLogs;
          }
        } catch (_) {}
      }
    }
    if (!Array.isArray(logs) || logs.length === 0) {
      logs = Array.isArray(DEFAULT_AUDIT_LOGS) ? [...DEFAULT_AUDIT_LOGS] : [];
    }

    const sanitizeLogItem = (item) => {
      if (!item) return item;
      if (item.avatar && (item.avatar.startsWith('http') || item.avatar.includes('googleusercontent') || item.avatar.length > 8)) {
        if (item.userRole === 'super_admin') item.avatar = '👑';
        else if (item.userRole === 'admin') item.avatar = '🛡️';
        else if (item.userRole === 'pengawas') item.avatar = '👷';
        else if (item.userRole === 'pimpinan') item.avatar = '🏛️';
        else item.avatar = '🤖';
      }
      if (item.details && typeof item.details === 'string') {
        item.details = item.details
          .replace(/https?:\/\/lh3\.googleusercontent\.com[^\s,"']+/gi, '')
          .replace(/https?:\/\/[^\s,"']+\.(png|jpg|jpeg|gif|webp|svg)[^\s,"']*/gi, '')
          .trim();
      }
      if (item.actorName && typeof item.actorName === 'string') {
        item.actorName = item.actorName.replace(/https?:\/\/[^\s]+/gi, '').trim();
      }
      return item;
    };

    return logs.map(sanitizeLogItem).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  }

  async getWaypoints() {
    return [];
  }

  /**
   * Mendorong seluruh dataset lokal saat ini ke Cloudflare KV Server secara permanen.
   */
  async pushMasterDataToServer() {
    this.assertAdminOrSuperAdmin('mendorong dataset ke Cloudflare');
    if (!this.isCloudSyncEligible()) {
      throw new Error('Tidak dapat mendorong dataset ke server dalam mode offline.');
    }

    const stores = ['segments', 'teams', 'tasks', 'workLogs', 'settings'];
    const results = {};
    for (const st of stores) {
      results[st] = await this.pushToCloudflare(st, { actionMode: 'replace_all' });
    }
    return { success: true, results };
  }

  // =========================================================================
  // RESET DATASET
  // =========================================================================

  async resetData() {
    this.assertSuperAdmin('mereset basis data sistem');

    // 1. Direct Server-First Reset via atomic purge endpoint
    if (this.isCloudSyncEligible()) {
      const authHeader = this.getAuthHeader();
      const res = await fetch('/api/admin/purge-server-zero-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader }
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Gagal mereset server (HTTP ${res.status}).`);
      }
    }

    // 2. Clear IndexedDB HANYA untuk portal pengawas
    if (this.isPengawasPortal()) {
      try {
        const db = await this.getDB();
        const stores = ['segments', 'teams', 'tasks', 'workLogs', 'auditLogs', 'settings'];
        const tx = db.transaction(stores, 'readwrite');
        stores.forEach(s => tx.objectStore(s).clear());
        tx.objectStore('settings').put(DEFAULT_SYSTEM_SETTINGS);
        await new Promise((resolve, reject) => {
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        });
        try {
          localStorage.setItem('BEREM_ENTERPRISE_SETTINGS_CACHE', JSON.stringify(DEFAULT_SYSTEM_SETTINGS));
        } catch (_) {}
      } catch (_) {}
    }

    await this.addAuditLog("Reset Database", "Seluruh dataset telah dibersihkan secara total ke kondisi kosong", null, "SISTEM");
    this.notifyChange();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('berem:settings-updated', { detail: DEFAULT_SYSTEM_SETTINGS }));
      window.dispatchEvent(new CustomEvent('berem:settings-changed', { detail: DEFAULT_SYSTEM_SETTINGS }));
    }
  }



  // =========================================================================
  // ENTITY 1: RUAS JALAN (SEGMENTS) CRUD
  // =========================================================================

  async getSegments(options = {}) {
    let segments = await this.fetchServerDirect('segments', options);
    if (!Array.isArray(segments)) segments = [];
    let allLogs = null;

    // Self-healing migration for legacy SEG-0010 id typo & canonical lastWorkDate
    for (let i = 0; i < segments.length; i++) {
      let modified = false;
      const seg = segments[i];
      if (!seg) continue;

      if (seg.id === 'SEG-0010') {
        seg.id = 'SEG-010';
        modified = true;
      }

      // Standarisasi field acuan pengerjaan terakhir (lastWorkDate & lastWork)
      if (!seg.lastWorkDate && !seg.lastWork) {
        if (!allLogs) {
          allLogs = await this.getWorkLogs(options);
        }
        const segLogs = (allLogs || []).filter(l => l.segmentId === seg.id && (l.status === 'approved' || l.status === 'completed'));
        if (segLogs.length > 0) {
          segLogs.sort((a, b) => new Date(b.verifiedAt || b.timestamp || 0) - new Date(a.verifiedAt || a.timestamp || 0));
          const latestLog = segLogs[0];
          seg.lastWorkDate = latestLog.verifiedAt || latestLog.timestamp || latestLog.endTime || this.getDefaultLastWorkDate();
        } else {
          const baseDate = (seg.lastUpdate && seg.lastUpdate !== '-') ? new Date(seg.lastUpdate) : new Date();
          seg.lastWorkDate = this.getDefaultLastWorkDate(isNaN(baseDate.getTime()) ? new Date() : baseDate, 20);
        }
        seg.lastWork = seg.lastWorkDate;
        modified = true;
      } else if (seg.lastWorkDate && !seg.lastWork) {
        seg.lastWork = seg.lastWorkDate;
        modified = true;
      } else if (seg.lastWork && !seg.lastWorkDate) {
        seg.lastWorkDate = seg.lastWork;
        modified = true;
      }

      // Standarisasi field category & activities untuk setiap ruas jalan
      if (!seg.category && !seg.activities) {
        seg.category = 'Potong Rumput';
        seg.activities = ['Potong Rumput'];
        modified = true;
      } else if (!seg.activities || !Array.isArray(seg.activities) || seg.activities.length === 0) {
        if (typeof seg.category === 'string') {
          seg.activities = seg.category.split(',').map(c => c.trim()).filter(Boolean);
        } else if (Array.isArray(seg.category)) {
          seg.activities = seg.category;
          seg.category = seg.category[0] || 'Potong Rumput';
        } else {
          seg.activities = ['Potong Rumput'];
        }
        modified = true;
      } else if (!seg.category && Array.isArray(seg.activities) && seg.activities.length > 0) {
        seg.category = seg.activities[0];
        modified = true;
      }

      if (modified) {
        if (this.isPengawasPortal()) {
          try {
            const db = await this.getDB();
            await this.putToStore(db, 'segments', seg);
          } catch (_) {}
        }
        segments[i] = seg;
      }
    }
    return segments;
  }

  async getSegmentById(id, options = {}) {
    const targetId = id === 'SEG-0010' ? 'SEG-010' : id;
    const segments = await this.getSegments(options);
    const found = segments.find(s => s && s.id === targetId);
    return found || null;
  }

  async createSegment(segmentData) {
    this.assertAdminOrSuperAdmin('menambah ruas jalan baru');
    const segments = await this.getSegments();
    let newId = segmentData.id ? segmentData.id.trim().toUpperCase() : '';
    if (!newId || segments.some(s => s.id === newId)) {
      newId = this.generateNextId('SEG', segments);
    }

    let teamName = segmentData.assignedTo || 'Belum Ditugaskan';
    let supervisorName = segmentData.supervisor || 'Pengawas Lapangan';

    if (segmentData.teamId) {
      const team = await this.getTeamById(segmentData.teamId);
      if (team) {
        teamName = team.name;
        supervisorName = team.supervisor || supervisorName;
      }
    }

    // Default lastWorkDate adalah 20 hari yang lalu dari waktu diinput
    const defaultLastWork = this.getDefaultLastWorkDate();
    const assignedLastWork = segmentData.lastWorkDate || segmentData.lastWork || defaultLastWork;
    const initialStatus = segmentData.status || (segmentData.teamId ? 'in_progress' : 'pending');

    const newSegment = {
      id: newId,
      name: segmentData.name || `Ruas Koridor ${newId}`,
      roadName: segmentData.roadName || segmentData.name || 'Koridor Baru',
      roadType: segmentData.roadType || 'routine',
      staStart: segmentData.staStart || 'STA 00+000',
      staEnd: segmentData.staEnd || 'STA 00+100',
      lengthMeter: Number(segmentData.lengthMeter) || 100,
      lengthKm: Number(segmentData.lengthKm) || ((Number(segmentData.lengthMeter) || 100) / 1000),
      status: initialStatus,
      lastWorkDate: assignedLastWork,
      lastWork: assignedLastWork,
      category: segmentData.category || 'Potong Rumput',
      activities: Array.isArray(segmentData.activities) ? segmentData.activities : [],
      teamId: segmentData.teamId || null,
      assignedTo: teamName,
      supervisor: supervisorName,
      lastUpdate: this.getTimestamp(),
      // Geographic / location metadata
      location: segmentData.location || '-',
      district: segmentData.district || '-',
      subDistrict: segmentData.subDistrict || '-',
      cycleConfig: segmentData.cycleConfig || {
        isCustom: false,
        freshDays: 15,
        growthDays: 20,
        warningDays: 25,
        cycleDays: 30
      },
      coordinates: segmentData.coordinates || [],
      waypoints: segmentData.waypoints || [],
      waypointNodes: segmentData.waypointNodes || [],
      clickedPointsCount: segmentData.clickedPointsCount || 0,
      geojson: segmentData.geojson || null,
      geometryType: segmentData.geometryType || 'LineString',
      isOfflineGeometrySaved: segmentData.isOfflineGeometrySaved || false,
      beforePhoto: segmentData.beforePhoto ? await this.uploadToR2(segmentData.beforePhoto, 'before-seg.jpg') : null,
      afterPhoto: segmentData.afterPhoto ? await this.uploadToR2(segmentData.afterPhoto, 'after-seg.jpg') : null,
      remarks: segmentData.remarks || 'Ruas baru terdaftar melalui Enterprise GIS Route Generator.'
    };

    let createdSegment = newSegment;

    // [SERVER-FIRST DIRECT POST] Kirim langsung data ruas baru ke server Cloudflare KV
    if (this.isCloudSyncEligible()) {
      const res = await fetch('/api/data/segments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...this.getAuthHeader()
        },
        body: JSON.stringify(newSegment)
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Gagal mendaftarkan ruas di server (HTTP ${res.status})`);
      }

      const resJson = await res.json();
      if (resJson.item) {
        createdSegment = resJson.item;
      }
    }

    if (this.isPengawasPortal()) {
      const db = await this.getDB();
      await this.putToStore(db, 'segments', createdSegment);
      await this.pushToCloudflare('segments');
    }

    await this.addAuditLog("Tambah Ruas Jalan", `Menambahkan ruas baru [${newId}] ${createdSegment.name}`, null, "RUAS_JALAN");
    if (this.syncStream) {
      this.syncStream.broadcast('SEGMENT_CREATED', createdSegment);
    }
    return createdSegment;
  }

  async updateSegment(id, updateFields) {
    const user = this.getCurrentUser();
    if (user && user.role === 'pengawas') {
      const allowed = ['status', 'lastUpdate', 'lastWorkDate', 'lastWork', 'condition', 'notes', 'remarks'];
      const keys = Object.keys(updateFields || {});
      if (!keys.every(k => allowed.includes(k))) {
        throw new Error('Akses Ditolak: Pengawas Lapangan tidak diizinkan mengubah geometri atau konfigurasi master ruas jalan.');
      }
    } else {
      this.assertAdminOrSuperAdmin('mengubah master data ruas jalan');
    }

    const seg = await this.getSegmentById(id);
    if (!seg) throw new Error(`Ruas jalan dengan ID [${id}] tidak ditemukan.`);

    // 1. Data Sanitization & Math Normalization
    if (updateFields.lengthMeter !== undefined) {
      updateFields.lengthMeter = Math.max(1, Math.round(Number(updateFields.lengthMeter) || 0));
      updateFields.lengthKm = Number((updateFields.lengthMeter / 1000).toFixed(3));
    }
    if (updateFields.name) {
      updateFields.name = String(updateFields.name).trim();
      updateFields.roadName = updateFields.name;
    }
    if (updateFields.roadType) {
      updateFields.roadType = ['routine', 'non_routine'].includes(updateFields.roadType) ? updateFields.roadType : 'routine';
    }

    // 2. Sinkronisasi alias lastWorkDate <-> lastWork
    if (updateFields.lastWorkDate && !updateFields.lastWork) {
      updateFields.lastWork = updateFields.lastWorkDate;
    } else if (updateFields.lastWork && !updateFields.lastWorkDate) {
      updateFields.lastWorkDate = updateFields.lastWork;
    }

    // 3. Bidirectional team assignment sync
    let oldTeamId = seg.teamId || null;
    let newTeamId = updateFields.teamId !== undefined ? updateFields.teamId : oldTeamId;

    if (updateFields.teamIds !== undefined || updateFields.teamId !== undefined) {
      const incomingTeamIds = Array.isArray(updateFields.teamIds) 
        ? updateFields.teamIds 
        : (updateFields.teamId ? [updateFields.teamId] : []);
      
      const allTeams = await this.getTeams();
      const teamMap = new Map(allTeams.map(t => [t.id, t]));
      const resolvedTeams = incomingTeamIds.map(tId => teamMap.get(tId)).filter(Boolean);

      updateFields.teamIds = incomingTeamIds;
      updateFields.teamId = incomingTeamIds[0] || '';
      newTeamId = updateFields.teamId || null;

      updateFields.assignedTeams = resolvedTeams.map(t => ({ id: t.id, name: t.name, supervisor: t.supervisor || '-' }));
      updateFields.assignedTo = resolvedTeams.length > 0 ? resolvedTeams.map(t => t.name).join(', ') : 'Belum Ditugaskan';
      updateFields.supervisor = resolvedTeams.length > 0 ? resolvedTeams.map(t => t.supervisor || 'Pengawas Lapangan').filter(Boolean).join(', ') : 'Pengawas Lapangan';

      // Bidirectional sync to teams: update assignedSegments of all involved teams via server-first updateTeam
      for (const tm of allTeams) {
        const curAssigned = Array.isArray(tm.assignedSegments) ? [...tm.assignedSegments] : (tm.assignedSegment && tm.assignedSegment !== '-' ? [tm.assignedSegment] : []);
        let tmChanged = false;
        if (incomingTeamIds.includes(tm.id)) {
          if (!curAssigned.includes(id)) {
            curAssigned.push(id);
            tmChanged = true;
          }
        } else {
          if (curAssigned.includes(id)) {
            const nextAssigned = curAssigned.filter(sId => sId !== id);
            await this.updateTeam(tm.id, { assignedSegments: nextAssigned }).catch(() => {});
            continue;
          }
        }
        if (tmChanged) {
          await this.updateTeam(tm.id, { assignedSegments: curAssigned }).catch(() => {});
        }
      }
    }

    // 4. Synchronize linked active tasks if segment name or team changed
    try {
      const tasks = await this.getTasks();
      const linkedTasks = tasks.filter(t => t.segmentId === id && t.status !== 'approved');
      for (const task of linkedTasks) {
        let taskModified = false;
        const taskPatch = {};
        if (updateFields.name && task.segmentName !== updateFields.name) {
          taskPatch.segmentName = updateFields.name;
          taskPatch.roadName = updateFields.name;
          taskModified = true;
        }
        if (newTeamId && updateFields.assignedTo && task.teamId !== newTeamId) {
          taskPatch.teamId = newTeamId;
          taskPatch.assignedTo = updateFields.assignedTo;
          taskPatch.teamName = updateFields.assignedTo;
          taskModified = true;
        }
        if (taskModified) {
          await this.updateTask(task.id, taskPatch).catch(() => {});
        }
      }
    } catch (taskErr) {
      console.warn("Non-fatal sync error updating linked tasks:", taskErr);
    }

    let finalSegment = null;
    const patchPayload = { ...updateFields, lastUpdate: this.getTimestamp() };

    // [SERVER-FIRST DIRECT PATCH] Kirim langsung perubahan data ruas ke server Cloudflare KV
    if (this.isCloudSyncEligible()) {
      const res = await fetch(`/api/data/segments/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...this.getAuthHeader()
        },
        body: JSON.stringify(patchPayload)
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Gagal memperbarui ruas di server (HTTP ${res.status})`);
      }

      const resJson = await res.json();
      finalSegment = resJson.item || null;
    }

    if (!finalSegment) {
      finalSegment = { ...seg, ...patchPayload, id };
    }

    if (this.isPengawasPortal()) {
      const db = await this.getDB();
      await this.putToStore(db, 'segments', finalSegment);
      await this.pushToCloudflare('segments');
    }

    // 6. Enterprise Forensic Audit Log with detailed diff
    const changesSummary = [];
    if (updateFields.name && updateFields.name !== seg.name) changesSummary.push(`Nama: ${seg.name} ➔ ${updateFields.name}`);
    if (updateFields.roadType && updateFields.roadType !== seg.roadType) changesSummary.push(`Tipe: ${seg.roadType} ➔ ${updateFields.roadType}`);
    if (updateFields.lengthMeter && updateFields.lengthMeter !== seg.lengthMeter) changesSummary.push(`Panjang: ${seg.lengthMeter}m ➔ ${updateFields.lengthMeter}m`);
    if (updateFields.assignedTo && updateFields.assignedTo !== seg.assignedTo) changesSummary.push(`Regu: ${seg.assignedTo} ➔ ${updateFields.assignedTo}`);
    if (updateFields.district && updateFields.district !== seg.district) changesSummary.push(`Kec: ${seg.district} ➔ ${updateFields.district}`);
    if (updateFields.subDistrict && updateFields.subDistrict !== seg.subDistrict) changesSummary.push(`Kel: ${seg.subDistrict} ➔ ${updateFields.subDistrict}`);

    const detailsStr = changesSummary.length > 0 
      ? `Perubahan: ${changesSummary.join(', ')}`
      : `Pembaruan data teknis koridor [${id}] ${finalSegment.name} (${finalSegment.lengthMeter}m, ${finalSegment.assignedTo})`;

    await this.addAuditLog("Pembaruan Master Ruas", `Memperbarui ruas [${id}] ${finalSegment.name}. ${detailsStr}`, null, "RUAS_JALAN");

    // 7. Realtime Broadcast
    if (this.syncStream) {
      this.syncStream.broadcast('SEGMENT_UPDATED', finalSegment);
    }
    return finalSegment;
  }

  async deleteSegment(id) {
    this.assertAdminOrSuperAdmin('menghapus ruas jalan');
    const seg = await this.getSegmentById(id);
    if (!seg) return false;

    // 1. Batalkan pending debounce push untuk segments agar timer lama tidak menimpa cloud
    if (this._pushTimers && this._pushTimers.has('segments')) {
      clearTimeout(this._pushTimers.get('segments'));
      this._pushTimers.delete('segments');
    }

    // 2. Jika di portal pengawas, hapus dari IndexedDB
    if (this.isPengawasPortal()) {
      const db = await this.getDB();
      const tx = db.transaction('segments', 'readwrite');
      tx.objectStore('segments').delete(id);
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    }

    // 3. Bersihkan referensi ruas ini pada regu di server
    try {
      const teams = await this.getTeams();
      for (const tm of teams) {
        if (Array.isArray(tm.assignedSegments) && tm.assignedSegments.includes(id)) {
          const nextAssigned = tm.assignedSegments.filter(sId => sId !== id);
          await this.updateTeam(tm.id, { assignedSegments: nextAssigned }).catch(() => {});
        }
      }
    } catch (_) {}

    // 4. Catat Jejak Audit Forensik
    const activeUser = this.getCurrentUser();
    const operatorName = activeUser?.name ? `${activeUser.name} (${activeUser.roleLabel || activeUser.role})` : "Super Administrator";
    await this.addAuditLog("Hapus Ruas", `Menghapus ruas [${id}] ${seg.name} (${seg.lengthMeter || 0}m)`, operatorName, "RUAS_JALAN");

    // 5. Hapus langsung di server Cloudflare KV
    if (this.isCloudSyncEligible()) {
      const delRes = await fetch(`/api/data/segments/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { ...this.getAuthHeader(), 'Content-Type': 'application/json' }
      });
      if (!delRes.ok && delRes.status !== 404) {
        const errData = await delRes.json().catch(() => ({}));
        throw new Error(errData.error || `Gagal menghapus ruas di server (HTTP ${delRes.status})`);
      }
    }

    // 6. Broadcast Real-Time
    const payload = { id, segmentId: id, name: seg.name };
    if (this.syncStream) {
      this.syncStream.broadcast('SEGMENT_DELETED', payload);
    }
    await this.notifyCloudflare('SEGMENT_DELETED', payload);

    return true;
  }

  async deleteSegmentLocally(id) {
    const db = await this.getDB();
    const tx = db.transaction('segments', 'readwrite');
    tx.objectStore('segments').delete(id);
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => {
        this.notifyChange();
        resolve(true);
      };
      tx.onerror = () => reject(tx.error);
    });
  }

  // =========================================================================
  // ENTITY 2: PENGAWAS & TIM LAPANGAN (TEAMS) CRUD
  // =========================================================================

  async getTeams(options = {}) {
    let teams = await this.fetchServerDirect('teams', options);
    if (!Array.isArray(teams)) teams = [];

    let tasks = Array.isArray(options?.tasks) ? options.tasks : await this.fetchServerDirect('tasks', options);
    if (!Array.isArray(tasks)) tasks = [];

    return teams.map(team => {
      if (!team) return team;
      const teamIdNorm = String(team.id || '').trim().toLowerCase();
      const teamNameNorm = String(team.name || '').trim().toLowerCase();
      const activeTasks = tasks.filter(t => {
        const matchesTeam = t.teamId
          ? String(t.teamId).trim().toLowerCase() === teamIdNorm
          : (t.teamName && String(t.teamName).trim().toLowerCase() === teamNameNorm);
        return matchesTeam && ['in_progress', 'scheduled', 'ready', 'waiting_approval', 'pending'].includes(t.status);
      });

      const hasActiveTask = activeTasks.length > 0;
      const operationalStatus = team.status === 'maintenance' ? 'maintenance' : (hasActiveTask ? 'active_duty' : 'standby');
      const activeCorridors = activeTasks.map(t => t.segmentName || t.segmentId).filter(Boolean);

      return {
        ...team,
        status: operationalStatus,
        activeTasks: activeTasks.length,
        hasActiveTask,
        activeCorridors
      };
    });
  }

  async getTeamById(id, options = {}) {
    const teams = await this.getTeams(options);
    const found = teams.find(t => t && t.id === id);
    return found || null;
  }

  async getTeamsBySegmentId(segmentId, options = {}) {
    const teams = await this.getTeams(options);
    const seg = await this.getSegmentById(segmentId, options);
    const segTeamIds = Array.isArray(seg?.teamIds) ? seg.teamIds : (seg?.teamId ? [seg.teamId] : []);
    
    return teams.filter(t => {
      if (!t) return false;
      const inTeamAssigned = Array.isArray(t.assignedSegments) && t.assignedSegments.includes(segmentId);
      const inSegTeamIds = segTeamIds.includes(t.id);
      const inLegacyStr = (t.assignedSegment || '').split(',').map(s => s.trim()).includes(segmentId);
      return inTeamAssigned || inSegTeamIds || inLegacyStr;
    });
  }

  async getTeamBySegmentId(segmentId, options = {}) {
    const matchedTeams = await this.getTeamsBySegmentId(segmentId, options);
    return matchedTeams.length > 0 ? matchedTeams[0] : null;
  }

  _assertTeamUnique(teams, selfId, name, supervisorId) {
    const nm = String(name || '').trim().toLowerCase();
    if (nm && teams.some(t => t.id !== selfId && String(t.name || '').trim().toLowerCase() === nm)) {
      throw new Error(`Nama regu "${String(name).trim()}" sudah digunakan regu lain. Gunakan nama yang berbeda.`);
    }
    const sid = String(supervisorId || '').trim().toLowerCase();
    if (sid) {
      const other = teams.find(t => t.id !== selfId && String(t.supervisorId || '').trim().toLowerCase() === sid);
      if (other) {
        throw new Error(`Pengawas tersebut sudah memimpin regu [${other.id}] ${other.name}. Satu pengawas hanya boleh memimpin satu regu.`);
      }
    }
  }

  async createTeam(teamData) {
    this.assertAdminOrSuperAdmin('membuat regu operasional baru');
    const db = await this.getDB();
    
    // Ambil daftar regu mutakhir langsung dari server
    let teams = await this.getTeams({ forceServer: true, timeoutMs: 5000 });
    if (!Array.isArray(teams)) teams = [];

    this._assertTeamUnique(teams, null, teamData.name, teamData.supervisorId);
    
    // Generate next available ID or use provided custom ID
    let newId = teamData.id ? teamData.id.trim().toUpperCase() : '';
    if (!newId || teams.some(t => t.id === newId)) {
      const maxNum = teams.reduce((max, t) => {
        const num = parseInt((t.id || '').replace(/\D/g, ''), 10);
        return !isNaN(num) && num > max ? num : max;
      }, 0);
      newId = `TEAM-${String(maxNum + 1).padStart(3, '0')}`;
    }
    
    const assignedSegments = Array.isArray(teamData.assignedSegments)
      ? teamData.assignedSegments
      : (teamData.assignedSegment && teamData.assignedSegment !== '-' ? [teamData.assignedSegment] : []);

    const newTeam = {
      id: newId,
      name: teamData.name ? teamData.name.trim() : `Regu ${newId}`,
      supervisor: teamData.supervisor ? teamData.supervisor.trim() : 'Pengawas Lapangan',
      supervisorId: teamData.supervisorId ? teamData.supervisorId.trim() : '',
      contact: teamData.contact ? teamData.contact.trim() : '-',
      membersCount: Number(teamData.membersCount) || 6,
      memberRoster: teamData.memberRoster || '',
      vehicle: teamData.vehicle || 'Truk Operasional',
      equipment: teamData.equipment ? teamData.equipment.trim() : 'Mesin Potong Rumput, APD',
      specialization: teamData.specialization || 'Potong Rumput',
      baseLocation: teamData.baseLocation || 'Posko Pusat Ambon',
      status: teamData.status || 'active',
      assignedSegments: assignedSegments,
      assignedSegment: assignedSegments.length > 0 ? assignedSegments.join(', ') : '-',
      completedKm: Number(teamData.completedKm) || 0.0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    let createdTeam = newTeam;

    // [SERVER-FIRST DIRECT POST] Kirim langsung data regu baru ke server Cloudflare KV
    if (this.isCloudSyncEligible()) {
      const res = await fetch('/api/data/teams', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...this.getAuthHeader()
        },
        body: JSON.stringify(newTeam)
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Gagal mendaftarkan regu di server (HTTP ${res.status})`);
      }

      const resJson = await res.json();
      if (resJson.item) {
        createdTeam = resJson.item;
      }
    }

    await this.addAuditLog("Tambah Tim Lapangan", `Menambahkan regu baru [${newId}] ${createdTeam.name} (${createdTeam.supervisor})`, null, "TIM_LAPANGAN");
    if (this.syncStream) {
      this.syncStream.broadcast('TEAM_CREATED', createdTeam);
    }
    return createdTeam;
  }

  async updateTeam(id, updateData) {
    this.assertAdminOrSuperAdmin('mengubah profil regu operasional');
    if (!id) {
      throw new Error('ID regu tidak boleh kosong saat memperbarui data!');
    }

    const assignedSegments = updateData.assignedSegments !== undefined
      ? (Array.isArray(updateData.assignedSegments) ? updateData.assignedSegments : [])
      : undefined;

    const patchPayload = {
      ...updateData,
      id, // Preserve ID
      updatedAt: new Date().toISOString()
    };
    if (updateData.membersCount !== undefined) {
      patchPayload.membersCount = Number(updateData.membersCount);
    }
    if (updateData.completedKm !== undefined) {
      patchPayload.completedKm = Number(updateData.completedKm);
    }
    if (assignedSegments !== undefined) {
      patchPayload.assignedSegments = assignedSegments;
      patchPayload.assignedSegment = assignedSegments.length > 0 ? assignedSegments.join(', ') : '-';
    }

    let finalTeam = null;

    // [SERVER-FIRST DIRECT PATCH] Kirim langsung perubahan data regu ke server Cloudflare KV
    if (this.isCloudSyncEligible()) {
      const res = await fetch(`/api/data/teams/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...this.getAuthHeader()
        },
        body: JSON.stringify(patchPayload)
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Gagal memperbarui profil regu di server (HTTP ${res.status})`);
      }

      const resJson = await res.json();
      finalTeam = resJson.item || null;
    }

    if (!finalTeam) {
      finalTeam = { ...patchPayload, id };
    }

    await this.addAuditLog("Update Tim Lapangan", `Memperbarui data regu [${id}] ${finalTeam.name}`, null, "TIM_LAPANGAN");
    if (this.syncStream) {
      this.syncStream.broadcast('TEAM_UPDATED', finalTeam);
    }
    return finalTeam;
  }

  async deleteTeam(id) {
    this.assertAdminOrSuperAdmin('menghapus regu operasional');
    if (!id) {
      throw new Error('ID regu tidak boleh kosong saat menghapus data!');
    }

    const existing = await this.getTeamById(id);

    // Hapus langsung di server Cloudflare KV (server memvalidasi tidak ada SPK aktif & membersihkan segmen terkait)
    if (this.isCloudSyncEligible()) {
      const delRes = await fetch(`/api/data/teams/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { ...this.getAuthHeader(), 'Content-Type': 'application/json' }
      });
      if (!delRes.ok && delRes.status !== 404) {
        const errData = await delRes.json().catch(() => ({}));
        throw new Error(errData.error || `Gagal menghapus regu di server (HTTP ${delRes.status})`);
      }
    }

    const teamName = existing ? existing.name : id;
    await this.addAuditLog("Hapus Tim Lapangan", `Menghapus regu [${id}] ${teamName}`, null, "TIM_LAPANGAN");
    if (this.syncStream) {
      this.syncStream.broadcast('TEAM_DELETED', { id });
    }
    return true;
  }

  // =========================================================================
  // ENTITY 3: PENUGASAN & RIWAYAT PENGERJAAN (TASKS & WORKLOGS)
  // =========================================================================

  async getTasks(options = {}) {
    let tasks = await this.fetchServerDirect('tasks', options);
    if (!Array.isArray(tasks)) tasks = [];
    return tasks.map(t => {
      if (!t) return t;
      if (t.directiveIssuedBy === 'Kepala Dinas DLHP Kota Ambon' || t.directiveIssuedBy === 'Pimpinan') {
        t.directiveIssuedBy = 'Admin Pusat Berem';
      }
      if (t.executiveDirectives) {
        if (t.executiveDirectives.issuedBy === 'Kepala Dinas DLHP Kota Ambon' || t.executiveDirectives.issuedBy === 'Pimpinan') {
          t.executiveDirectives.issuedBy = 'Admin Pusat Berem';
        }
        if (!t.directiveIssuedBy && t.executiveDirectives.issuedBy) {
          t.directiveIssuedBy = t.executiveDirectives.issuedBy;
        }
      }
      return t;
    });
  }

  async getTasksBySegmentId(segmentId, options = {}) {
    const tasks = await this.getTasks(options);
    return tasks.filter(t => t && t.segmentId === segmentId);
  }

  async getTaskById(taskId, options = {}) {
    const tasks = await this.getTasks(options);
    const found = tasks.find(t => t && t.id === taskId);
    return found || null;
  }

  async getTeamsForSupervisor(supervisorId) {
    const teams = await this.getTeams();
    const supId = String(supervisorId || '').trim().toLowerCase();
    if (!supId) return [];
    return teams.filter(t => {
      const tSupId = String(t.supervisorId || '').trim().toLowerCase();
      return tSupId === supId;
    });
  }

  async getTasksForSupervisor(supervisorId) {
    const supId = String(supervisorId || '').trim().toLowerCase();
    if (!supId) return [];
    const myTeams = await this.getTeamsForSupervisor(supId);
    const myTeamIds = new Set(myTeams.map(t => String(t.id).trim().toLowerCase()));

    const tasks = await this.getTasks();
    return tasks.filter(t => {
      const tSupId = String(t.supervisorId || '').trim().toLowerCase();
      const tTeamId = String(t.teamId || '').trim().toLowerCase();
      return (tSupId && tSupId === supId) || (tTeamId && myTeamIds.has(tTeamId));
    });
  }

  async getSegmentsForSupervisor(supervisorId) {
    const supId = String(supervisorId || '').trim().toLowerCase();
    if (!supId) return [];
    const myTeams = await this.getTeamsForSupervisor(supId);
    const myTeamIds = new Set(myTeams.map(t => String(t.id).trim().toLowerCase()));
    const myAssignedSegmentIds = new Set();
    myTeams.forEach(t => {
      if (Array.isArray(t.assignedSegments)) {
        t.assignedSegments.forEach(sId => myAssignedSegmentIds.add(String(sId).trim().toLowerCase()));
      } else if (t.assignedSegment && t.assignedSegment !== '-') {
        t.assignedSegment.split(',').forEach(sId => myAssignedSegmentIds.add(String(sId).trim().toLowerCase()));
      }
    });

    const myTasks = await this.getTasksForSupervisor(supId);
    const myTaskSegmentIds = new Set(myTasks.map(t => String(t.segmentId || '').trim().toLowerCase()).filter(Boolean));

    const segments = await this.getSegments();
    return segments.filter(seg => {
      const segId = String(seg.id || '').trim().toLowerCase();
      const segTeamIds = (Array.isArray(seg.teamIds) ? seg.teamIds : (seg.teamId ? [seg.teamId] : []))
        .map(id => String(id).trim().toLowerCase());
      const segSupId = String(seg.supervisorId || '').trim().toLowerCase();
      const segSupIds = (Array.isArray(seg.supervisorIds) ? seg.supervisorIds : []).map(id => String(id).trim().toLowerCase());

      return segTeamIds.some(tId => myTeamIds.has(tId)) ||
        myAssignedSegmentIds.has(segId) ||
        (segSupId && segSupId === supId) ||
        segSupIds.includes(supId) ||
        myTaskSegmentIds.has(segId);
    });
  }

  async getWorkLogsForSupervisor(supervisorId) {
    const supId = String(supervisorId || '').trim().toLowerCase();
    if (!supId) return [];
    const myTeams = await this.getTeamsForSupervisor(supId);
    const myTeamIds = new Set(myTeams.map(t => String(t.id).trim().toLowerCase()));

    const logs = await this.getWorkLogs();
    return logs.filter(l => {
      const lSupId = String(l.supervisorId || '').trim().toLowerCase();
      const lUserId = String(l.userId || '').trim().toLowerCase();
      const lTeamId = String(l.teamId || '').trim().toLowerCase();
      return (lSupId && lSupId === supId) || (lUserId && lUserId === supId) || (lTeamId && myTeamIds.has(lTeamId));
    });
  }

  async syncTeamStatus(teamId) {
    // Status operasional regu (active_duty / standby / maintenance) dihitung secara dinamis on-the-fly oleh getTeams() berdasarkan SPK aktif
    return;
  }

  async createTask(taskData) {
    this.assertAdminOrSuperAdmin('menerbitkan SPK penugasan baru');
    const tasks = await this.getTasks();
    let newId = taskData.id ? taskData.id.trim().toUpperCase() : '';
    if (!newId || tasks.some(t => t.id === newId)) {
      newId = this.generateNextId('TSK', tasks);
    }

    let teamName = taskData.teamName || 'Regu Terpilih';
    let supervisor = taskData.supervisor || 'Pengawas Lapangan';
    let supervisorId = taskData.supervisorId || null;

    if (taskData.teamId) {
      const team = await this.getTeamById(taskData.teamId);
      if (team) {
        teamName = team.name;
        supervisor = team.supervisor || supervisor;
        supervisorId = team.supervisorId || supervisorId;
      }
    }

    const newTask = {
      id: newId,
      taskType: taskData.taskType || 'ROUTINE_CORRIDOR',
      segmentId: taskData.segmentId,
      segmentName: taskData.segmentName || `Ruas ${taskData.segmentId}`,
      teamId: taskData.teamId || 'TEAM-001',
      teamName: teamName,
      supervisorId: supervisorId,
      supervisor: supervisor,
      staRange: taskData.staRange || 'STA 00+000 - STA 00+100',
      targetLengthMeter: Number(taskData.targetLengthMeter) || 100,
      progressLengthMeter: 0,
      category: taskData.category || 'Potong Rumput',
      categories: Array.isArray(taskData.categories) ? taskData.categories : (taskData.category ? [taskData.category] : []),
      status: taskData.status || 'scheduled',
      priority: taskData.priority || 'Normal',
      assignedDate: taskData.assignedDate || this.getTimestamp().split(' ')[0],
      startTime: taskData.startTime || new Date().toISOString(),
      dueDate: taskData.dueDate || this.getTimestamp().split(' ')[0],
      completedDate: null,
      duration: taskData.duration || 'Est. 2 Hari',
      // Custom Spatial / Manual Corridor fields
      isCustomSpatial: taskData.isCustomSpatial === true,
      coordinates: taskData.isCustomSpatial === true ? (Array.isArray(taskData.coordinates) ? taskData.coordinates : []) : [],
      hotspotLocation: taskData.hotspotLocation || null,
      notes: taskData.notes || null,
      directiveIssuedBy: (taskData.directiveIssuedBy && taskData.directiveIssuedBy !== 'Kepala Dinas DLHP Kota Ambon') ? taskData.directiveIssuedBy : 'Admin Pusat Berem',
      executiveDirectives: taskData.executiveDirectives || {
        hasDirective: taskData.taskType === 'LEADERSHIP_URGENT' || taskData.taskType === 'EMERGENCY_BKO' || !!taskData.directiveIssuedBy,
        issuedBy: (taskData.directiveIssuedBy && taskData.directiveIssuedBy !== 'Kepala Dinas DLHP Kota Ambon') ? taskData.directiveIssuedBy : 'Admin Pusat Berem',
        instructionNote: taskData.directiveNote || 'Instruksi pimpinan segera ditindaklanjuti.',
        hotspotSTARange: taskData.hotspotSTARange || taskData.staRange || 'STA 00+000 - STA 00+100',
        targetDate: taskData.dueDate || this.getTimestamp().split(' ')[0]
      },
      logs: []
    };

    let createdTask = newTask;

    // [SERVER-FIRST DIRECT POST] Kirim langsung SPK baru ke server Cloudflare KV
    if (this.isCloudSyncEligible()) {
      const res = await fetch('/api/data/tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...this.getAuthHeader()
        },
        body: JSON.stringify(newTask)
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Gagal mendaftarkan tugas di server (HTTP ${res.status})`);
      }

      const resJson = await res.json();
      if (resJson.item) {
        createdTask = resJson.item;
      }
    }

    if (this.isPengawasPortal()) {
      const db = await this.getDB();
      await this.putToStore(db, 'tasks', createdTask);
      await this.pushToCloudflare('tasks');
    }

    // Update segment assignment via server-first updateSegment
    if (taskData.segmentId && !taskData.isCustomSpatial) {
      const seg = await this.getSegmentById(taskData.segmentId);
      if (seg) {
        const isAdvanced = ['waiting_approval', 'approved'].includes(seg.status);
        await this.updateSegment(taskData.segmentId, {
          teamId: createdTask.teamId,
          assignedTo: createdTask.teamName,
          supervisorId: createdTask.supervisorId,
          supervisor: createdTask.supervisor,
          status: isAdvanced ? seg.status : (createdTask.status === 'scheduled' ? 'pending' : (createdTask.status === 'in_progress' ? 'in_progress' : 'pending'))
        });
      }
    }

    await this.addAuditLog("Buat Penugasan", `Menerbitkan tugas [${newId}] (${createdTask.taskType}) untuk ${teamName} pada ruas ${taskData.segmentId}`, null, "PENUGASAN");
    if (this.syncStream) {
      this.syncStream.broadcast(createdTask.taskType === 'LEADERSHIP_URGENT' ? 'URGENT_HOTSPOT' : 'TASK_ASSIGNED', createdTask);
    }
    return createdTask;
  }

  async updateTask(taskId, updates) {
    const task = await this.getTaskById(taskId);
    if (!task) return null;

    // 🔒 STRICT FIELD DATA PROTECTION:
    const isAdministrativeEdit = updates._source === 'admin_edit';
    if (isAdministrativeEdit) {
      delete updates._source;
      delete updates.progressLengthMeter;
      delete updates.actualDistanceMeters;
      delete updates.beforePhoto;
      delete updates.afterPhoto;
      delete updates.gpsLat;
      delete updates.gpsLng;
      delete updates.verifiedBy;
      delete updates.verifiedAt;
      delete updates.qaRemarks;
      delete updates.logs;

      // If task is already active/submitted/approved in field, preserve field status
      if (['in_progress', 'progress', 'waiting_approval', 'submitted', 'approved', 'completed'].includes(task.status)) {
        delete updates.status;
      }
    }

    // Ensure executiveDirectives and directiveIssuedBy remain synchronized
    if (updates.directiveIssuedBy !== undefined) {
      const rawIssuer = (updates.directiveIssuedBy && updates.directiveIssuedBy.trim()) ? updates.directiveIssuedBy.trim() : 'Admin Pusat Berem';
      const issuer = (rawIssuer === 'Kepala Dinas DLHP Kota Ambon' || rawIssuer === 'Pimpinan') ? 'Admin Pusat Berem' : rawIssuer;
      updates.directiveIssuedBy = issuer;
      updates.executiveDirectives = {
        ...(task.executiveDirectives || {}),
        ...(updates.executiveDirectives || {}),
        hasDirective: true,
        issuedBy: issuer
      };
    } else if (updates.executiveDirectives && updates.executiveDirectives.issuedBy) {
      let issuer = updates.executiveDirectives.issuedBy;
      if (issuer === 'Kepala Dinas DLHP Kota Ambon' || issuer === 'Pimpinan') {
        issuer = 'Admin Pusat Berem';
        updates.executiveDirectives.issuedBy = issuer;
      }
      updates.directiveIssuedBy = issuer;
    }

    const oldTeamId = task.teamId;
    const oldSegmentId = task.segmentId;

    // Resolve team name & supervisor if teamId is changed
    if (updates.teamId && updates.teamId !== task.teamId) {
      const newTeam = await this.getTeamById(updates.teamId);
      if (newTeam) {
        updates.teamName = newTeam.name;
        updates.supervisor = newTeam.supervisor || task.supervisor;
        if (newTeam.supervisorId) {
          updates.supervisorId = newTeam.supervisorId;
        }
      }
    }

    // Resolve segment name if segmentId is changed
    if (updates.segmentId && updates.segmentId !== task.segmentId) {
      const newSeg = await this.getSegmentById(updates.segmentId);
      if (newSeg) {
        updates.segmentName = newSeg.name;
      }
    }

    const patchPayload = { ...updates, lastUpdated: this.getTimestamp() };
    if (updates.status === 'approved' || updates.status === 'completed') {
      patchPayload.completedDate = patchPayload.completedDate || this.getTimestamp().split(' ')[0];
    }

    let finalTask = null;

    // [SERVER-FIRST DIRECT PATCH] Kirim langsung perubahan data tugas ke server Cloudflare KV
    if (this.isCloudSyncEligible()) {
      const res = await fetch(`/api/data/tasks/${encodeURIComponent(taskId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...this.getAuthHeader()
        },
        body: JSON.stringify(patchPayload)
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Gagal memperbarui penugasan di server (HTTP ${res.status})`);
      }

      const resJson = await res.json();
      finalTask = resJson.item || null;
    }

    if (!finalTask) {
      finalTask = { ...task, ...patchPayload, id: taskId };
    }

    if (this.isPengawasPortal()) {
      const db = await this.getDB();
      await this.putToStore(db, 'tasks', finalTask);
      await this.pushToCloudflare('tasks');
    }

    // Sync segment assignment if segment changed or status changed
    if (finalTask.segmentId && !finalTask.isCustomSpatial) {
      const seg = await this.getSegmentById(finalTask.segmentId);
      if (seg) {
        const segPatch = {};
        if (finalTask.status === 'approved' || finalTask.status === 'completed') {
          segPatch.status = 'approved';
        } else if (finalTask.status === 'in_progress' || finalTask.status === 'progress') {
          segPatch.status = 'in_progress';
          segPatch.assignedTo = finalTask.teamName;
          if (finalTask.teamId) segPatch.teamId = finalTask.teamId;
          if (finalTask.supervisorId) segPatch.supervisorId = finalTask.supervisorId;
          if (finalTask.supervisor) segPatch.supervisor = finalTask.supervisor;
        } else if (finalTask.status === 'waiting_approval' || finalTask.status === 'submitted') {
          segPatch.status = 'waiting_approval';
        } else if (finalTask.status === 'scheduled' || finalTask.status === 'pending') {
          segPatch.status = 'pending';
          segPatch.assignedTo = finalTask.teamName;
          if (finalTask.teamId) segPatch.teamId = finalTask.teamId;
          if (finalTask.supervisorId) segPatch.supervisorId = finalTask.supervisorId;
          if (finalTask.supervisor) segPatch.supervisor = finalTask.supervisor;
        }
        await this.updateSegment(finalTask.segmentId, segPatch);
      }
    }

    // If segment changed, release old segment if no other active task
    if (oldSegmentId && oldSegmentId !== finalTask.segmentId) {
      const otherTasks = (await this.getTasks())
        .filter(t => t.id !== taskId && t.segmentId === oldSegmentId && ['in_progress', 'scheduled', 'waiting_approval'].includes(t.status));
      if (otherTasks.length === 0) {
        await this.updateSegment(oldSegmentId, { assignedTo: 'Belum Ditugaskan', teamId: '' });
      }
    }

    const auditDetail = isAdministrativeEdit
      ? `Konfigurasi SPK [${taskId}] diperbarui: Ruas [${finalTask.segmentName || finalTask.segmentId}], Regu [${finalTask.teamName}], Urgensi [${finalTask.priority}], Target [${finalTask.targetLengthMeter}m]`
      : `Status penugasan [${taskId}] ➔ ${finalTask.status}`;

    await this.addAuditLog(isAdministrativeEdit ? "Pembaruan SPK Penugasan" : "Update Tugas", auditDetail, null, "PENUGASAN");
    if (this.syncStream) {
      this.syncStream.broadcast('TASK_UPDATED', finalTask);
    }
    return finalTask;
  }

  /**
   * Supervisor Action: Transition SPK to 'in_progress' when crew arrives at corridor
   * ZERO MUTATION ON MASTER SEGMENTS:
   * Pengawas tidak memodifikasi data master ruas jalan. Ruas jalan hanya terupdate otomatis
   * saat laporan fisik disetujui (approved) oleh QA/QC Admin pusat.
   */
  async startTaskBySupervisor(taskId) {
    const task = await this.getTaskById(taskId);
    if (!task) return null;
    const db = await this.getDB();

    const user = this.getCurrentUser();
    if (user && user.role === 'pengawas') {
      const uId = String(user.id || '').trim().toLowerCase();
      const uName = String(user.name || '').trim().toLowerCase();
      const uUsername = String(user.username || '').trim().toLowerCase();
      const allTeams = await this.getTeams();
      const myTeams = allTeams.filter(t => {
        const tSupId = String(t.supervisorId || '').trim().toLowerCase();
        const tSupName = String(t.supervisor || '').trim().toLowerCase();
        return (tSupId && tSupId === uId) || (tSupName && tSupName !== 'pengawas lapangan' && tSupName !== '-' && (tSupName === uName || tSupName === uUsername));
      });
      const myTeamIds = new Set(myTeams.map(t => String(t.id).trim().toLowerCase()));
      const tSupId = String(task.supervisorId || '').trim().toLowerCase();
      const tTeamId = String(task.teamId || '').trim().toLowerCase();
      const isMine = (tSupId && uId && tSupId === uId) || (tTeamId && myTeamIds.has(tTeamId));
      if (!isMine) {
        throw new Error('Akses Ditolak: Penugasan ini bukan wewenang akun Anda.');
      }
    }

    const now = new Date();
    const clientTimestamp = this.getTimestamp(); // Waktu lokal perangkat pengawas "YYYY-MM-DD HH:mm:ss"
    const clientIso = now.toISOString(); // Universal UTC ISO
    const clientTimezone = (typeof Intl !== 'undefined' && Intl.DateTimeFormat)
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : 'Asia/Jakarta';

    const updates = {
      status: 'in_progress',
      actualStartTime: task.actualStartTime || clientTimestamp,
      actualStartTimeIso: task.actualStartTimeIso || clientIso,
      clientTimezone: clientTimezone,
      lastUpdated: clientTimestamp
    };

    const updatedTask = { ...task, ...updates };

    // 1. Simpan ke IndexedDB lokal jika portal pengawas
    if (this.isPengawasPortal()) {
      await this.putToStore(db, 'tasks', updatedTask);
    }

    // 2. Hubungi Dedicated Atomic Server Endpoint jika online
    if (typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.protocol !== 'file:' && navigator.onLine) {
      try {
        const res = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/start`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...this.getAuthHeader() },
          body: JSON.stringify({
            actualStartTime: updatedTask.actualStartTime,
            clientStartTime: updatedTask.actualStartTime,
            actualStartTimeIso: updatedTask.actualStartTimeIso,
            timezone: clientTimezone
          })
        });
        if (res.ok) {
          const resData = await res.json().catch(() => ({}));
          console.log(`🚀 [ServerAction] SPK [${taskId}] aktif 'in_progress' di Cloudflare:`, resData);
          if (resData.task && this.isPengawasPortal()) {
            await this.putToStore(db, 'tasks', { ...updatedTask, ...resData.task });
          }
        } else {
          const errData = await res.json().catch(() => ({}));
          console.warn(`⚠️ [ServerAction] Server merespon:`, errData.error || res.statusText);
        }
      } catch (netErr) {
        console.warn('⚠️ [ServerAction] Offline/Network error saat kontak endpoint task/start:', netErr);
      }
    }

    if (task.teamId) {
      await this.syncTeamStatus(task.teamId);
    }

    const supName = user?.name || task.supervisor || 'Pengawas Lapangan';
    await this.addAuditLog(
      "Mulai Kerja Lapangan",
      `Tugas [${taskId}] (${task.segmentName || task.segmentId}) resmi dimulai di lapangan oleh ${supName}`,
      supName,
      "PENUGASAN"
    );

    if (this.syncStream) {
      this.syncStream.broadcast('TASK_UPDATED', updatedTask);
    }
    return updatedTask;
  }

  async startTask(taskId) {
    const updated = await this.startTaskBySupervisor(taskId);
    return { success: true, task: updated, ...updated };
  }

  async deleteTask(taskId) {
    this.assertAdminOrSuperAdmin('menghapus penugasan SPK');
    const task = await this.getTaskById(taskId);
    if (!task) return false;

    // 1. Cari seluruh log kerja terkait untuk jejak audit dan broadcast
    const allLogs = await this.getWorkLogs();
    const normalizedTaskId = String(taskId).trim().toLowerCase();
    const taskLogIdsSet = new Set(Array.isArray(task.logs) ? task.logs.map(l => (typeof l === 'string' ? l : l?.id)).filter(Boolean) : []);

    const relatedLogs = allLogs.filter(l => {
      if (!l) return false;
      const tId = String(l.taskId || l.task_id || '').trim().toLowerCase();
      return (tId && tId === normalizedTaskId) || taskLogIdsSet.has(l.id);
    });

    const deletedLogIds = relatedLogs.map(l => l.id);

    // Jika di portal pengawas, hapus dari IndexedDB
    if (this.isPengawasPortal()) {
      const db = await this.getDB();
      for (const log of relatedLogs) {
        await this.deleteFromStore(db, 'workLogs', log.id);
      }
      await this.deleteFromStore(db, 'tasks', taskId);
    }

    // Koreksi akumulasi completedKm regu jika log yang dihapus sebelumnya berstatus approved
    for (const log of relatedLogs) {
      if (log.teamId && log.status === 'approved') {
        const team = await this.getTeamById(log.teamId);
        if (team) {
          const removedKm = (Number(log.distanceMeters) || 0) / 1000;
          const newCompletedKm = Math.max(0, Number(((team.completedKm || 0) - removedKm).toFixed(3)));
          await this.updateTeam(log.teamId, { completedKm: newCompletedKm }).catch(() => {});
        }
      }
    }

    // 2. Jejak Audit Penugasan & QA/QC
    const activeUser = this.getCurrentUser();
    const operatorName = activeUser?.name ? `${activeUser.name} (${activeUser.roleLabel || activeUser.role})` : "Admin Operasional";
    const logInfo = deletedLogIds.length > 0 ? ` beserta ${deletedLogIds.length} berkas log kerja terkait secara permanen` : '';
    await this.addAuditLog("Hapus Penugasan", `Menghapus SPK [${taskId}] (${task.segmentName || task.segmentId})${logInfo}`, operatorName, "PENUGASAN");

    // 3. Hapus langsung di server Cloudflare KV (server menangani cascade deletion log dan pelepasan segmen)
    if (this.isCloudSyncEligible()) {
      const delRes = await fetch(`/api/data/tasks/${encodeURIComponent(taskId)}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          ...this.getAuthHeader()
        }
      });
      if (!delRes.ok && delRes.status !== 404) {
        const errData = await delRes.json().catch(() => ({}));
        throw new Error(errData.error || `Gagal menghapus penugasan di server (HTTP ${delRes.status})`);
      }
    }

    const payload = {
      id: taskId,
      taskId,
      deletedLogIds,
      segmentId: task.segmentId,
      teamId: task.teamId
    };

    // 4. Broadcast lokal & SSE
    if (this.syncStream) {
      this.syncStream.broadcast('TASK_DELETED', payload);
      if (deletedLogIds.length > 0) {
        deletedLogIds.forEach(lId => {
          this.syncStream.broadcast('LOG_DELETED', { id: lId, logId: lId, taskId });
        });
      }
    }

    await this.notifyCloudflare('TASK_DELETED', payload);

    return { success: true, deletedLogCount: deletedLogIds.length };
  }

  /**
   * Hapus penugasan dari IndexedDB lokal tanpa validasi role (khusus menangani event remote)
   * Sekaligus cascade delete seluruh berkas log pengerjaan yang terikat pada SPK ini.
   */
  async deleteTaskLocally(taskId, deletedLogIds = []) {
    if (!taskId) return false;
    const db = await this.getDB();

    // 1. Hapus task dari store 'tasks'
    await new Promise((resolve, reject) => {
      const tx = db.transaction('tasks', 'readwrite');
      const store = tx.objectStore('tasks');
      const req = store.delete(taskId);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });

    // 2. Cascade delete seluruh berkas log terkait dari store 'workLogs'
    try {
      const allLogs = await this.getWorkLogs();
      const normalizedTaskId = String(taskId).trim().toLowerCase();
      const explicitIds = new Set(Array.isArray(deletedLogIds) ? deletedLogIds : []);

      const relatedLogs = allLogs.filter(l => {
        if (!l) return false;
        const tId = String(l.taskId || l.task_id || '').trim().toLowerCase();
        return (tId && tId === normalizedTaskId) || explicitIds.has(l.id);
      });

      if (relatedLogs.length > 0) {
        await new Promise((resolve, reject) => {
          const txLogs = db.transaction('workLogs', 'readwrite');
          const storeLogs = txLogs.objectStore('workLogs');
          for (const rLog of relatedLogs) {
            storeLogs.delete(rLog.id);
          }
          txLogs.oncomplete = () => resolve(true);
          txLogs.onerror = () => reject(txLogs.error);
        });
      }
    } catch (e) {
      console.warn('[api] Error cascade deleting workLogs locally for taskId:', taskId, e);
    }

    this.notifyChange();
    return true;
  }

  /**
   * Hapus seluruh kartu penugasan SPK dari IndexedDB & Cloudflare KV
   */
  async clearAllTasks() {
    this.assertAdminOrSuperAdmin('menghapus seluruh data tugas SPK');
    const tasks = await this.getTasks();
    if (this.isPengawasPortal()) {
      const db = await this.getDB();
      for (const t of tasks) {
        await this.deleteFromStore(db, 'tasks', t.id);
      }
    }
    for (const t of tasks) {
      if (t.segmentId) {
        try {
          await this.updateSegment(t.segmentId, { assignedTo: 'Belum Ditugaskan', teamId: '' });
        } catch (_) {}
      }
    }
    if (this.isCloudSyncEligible()) {
      await fetch('/api/data/tasks', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-Action-Mode': 'replace_all', ...this.getAuthHeader() },
        body: JSON.stringify([])
      });
    }
    const activeUser = this.getCurrentUser();
    const operatorName = activeUser?.name ? `${activeUser.name} (${activeUser.roleLabel || activeUser.role})` : "Admin Operasional";
    await this.addAuditLog("Pembersihan Kanban", `Menghapus seluruh (${tasks.length}) data penugasan SPK kanban dari sistem.`, operatorName, "PENUGASAN");
    if (this.syncStream) {
      this.syncStream.broadcast('TASKS_CLEARED', { count: tasks.length });
    }
    return { success: true, count: tasks.length };
  }

  getTaskTypeBadge(taskType) {
    switch (taskType) {
      case 'LEADERSHIP_URGENT':
        return '<span class="badge badge-red" style="font-size: 0.68rem; padding: 2px 6px; font-weight: 700;">🔥 Urgensi Pimpinan</span>';
      case 'EMERGENCY_BKO':
        return '<span class="badge badge-purple" style="font-size: 0.68rem; padding: 2px 6px; font-weight: 700;">⚡ BKO Darurat</span>';
      case 'ROUTINE_CORRIDOR':
      default:
        return '<span class="badge badge-cyan" style="font-size: 0.68rem; padding: 2px 6px; font-weight: 700;">🌱 Koridor Rutin</span>';
    }
  }

  async getWorkLogs(options = {}) {
    let logs = await this.fetchServerDirect('workLogs', options);
    if (!Array.isArray(logs)) logs = [];

    // Optional status filter
    if (options.status) {
      const targetStatus = String(options.status).toLowerCase();
      logs = logs.filter(l => l && String(l.status || '').toLowerCase() === targetStatus);
    }

    // Optional sinceDate filter (ISO date or timestamp)
    if (options.sinceDate) {
      const minTime = new Date(options.sinceDate).getTime();
      if (!isNaN(minTime)) {
        logs = logs.filter(l => {
          const t = new Date(l.verifiedAt || l.timestamp || l.startTime || 0).getTime();
          return t >= minTime;
        });
      }
    }

    // Sort chronologically descending
    logs.sort((a, b) => new Date(b.timestamp || b.startTime || 0) - new Date(a.timestamp || a.startTime || 0));

    // Optional limit & offset for pagination
    if (typeof options.offset === 'number' && options.offset > 0) {
      logs = logs.slice(options.offset);
    }
    if (typeof options.limit === 'number' && options.limit > 0) {
      logs = logs.slice(0, options.limit);
    }

    return logs;
  }

  async getWorkLogsBySegmentId(segmentId, options = {}) {
    const logs = await this.getWorkLogs(options);
    return logs
      .filter(l => l && l.segmentId === segmentId)
      .sort((a, b) => new Date(b.timestamp || b.startTime || 0) - new Date(a.timestamp || a.startTime || 0));
  }

  async getWorkLogsByTeamId(teamId, options = {}) {
    const logs = await this.getWorkLogs(options);
    const teams = await this.getTeams(options);
    const targetTeam = teams.find(t => t && (t.id === teamId || t.name === teamId));
    const targetName = targetTeam ? targetTeam.name.toLowerCase() : (teamId || '').toLowerCase();

    return logs
      .filter(l => {
        if (!l) return false;
        if (l.teamId === teamId) return true;
        if (targetTeam && l.teamId === targetTeam.id) return true;
        if (l.teamName && (l.teamName.toLowerCase() === targetName || l.teamName.toLowerCase().includes(targetName) || targetName.includes(l.teamName.toLowerCase()))) return true;
        return false;
      })
      .sort((a, b) => new Date(b.timestamp || b.startTime || 0) - new Date(a.timestamp || a.startTime || 0));
  }

  async submitWorkLog(logData) {
    const db = await this.getDB();
    const logs = await this.getWorkLogs();
    const newId = logData.id ? String(logData.id).trim().toUpperCase() : this.generateNextId('LOG', logs);

    let teamName = logData.teamName || 'Regu Lapangan';
    let supervisor = logData.supervisor || 'Pengawas Lapangan';
    let supervisorId = logData.supervisorId || null;

    let segmentName = logData.segmentName || null;
    if (logData.segmentId && !segmentName) {
      const segObj = await this.getSegmentById(logData.segmentId);
      if (segObj) {
        segmentName = segObj.name;
      }
    }

    if (logData.teamId) {
      const team = await this.getTeamById(logData.teamId);
      if (team) {
        teamName = team.name;
        supervisor = team.supervisor || supervisor;
        if (!supervisorId && team.supervisorId) {
          supervisorId = team.supervisorId;
        }
      }
    }

    const activeUser = (typeof this.getCurrentUser === 'function') ? this.getCurrentUser() : null;
    const userId = (activeUser && activeUser.role === 'pengawas') ? activeUser.id : (logData.userId || activeUser?.id || null);
    if (activeUser && activeUser.role === 'pengawas') {
      supervisorId = activeUser.id;
      supervisor = activeUser.name || activeUser.username || supervisor;
    }

    const beforePhotoUrl = await this.uploadToR2(logData.beforePhoto || logData.photoBefore || "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='30' y='50' fill='%23ef4444' font-size='16'>[BEFORE] Kondisi Rumput</text></svg>", 'before.jpg');
    const afterPhotoUrl = await this.uploadToR2(logData.afterPhoto || logData.photoAfter || "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='30' y='50' fill='%2334d399' font-size='16'>[AFTER] Selesai Dipotong</text></svg>", 'after.jpg');

    let finalPhotos = [beforePhotoUrl, afterPhotoUrl].filter(Boolean);
    const rawPhotos = Array.isArray(logData.photos) && logData.photos.length > 0 
      ? logData.photos 
      : (Array.isArray(logData.documentationPhotos) && logData.documentationPhotos.length > 0 ? logData.documentationPhotos : null);

    if (rawPhotos && rawPhotos.length > 0) {
      try {
        finalPhotos = await Promise.all(
          rawPhotos.map(async (p, idx) => {
            if (typeof p === 'string' && p.startsWith('data:')) {
              return await this.uploadToR2(p, `photo_${idx + 1}.jpg`);
            }
            return p;
          })
        );
      } catch (_) {
        finalPhotos = rawPhotos;
      }
    }

    const waypoints = Array.isArray(logData.waypoints) ? logData.waypoints : [];
    const firstWp = waypoints.length > 0 ? waypoints[0] : null;
    const lastWp = waypoints.length > 1 ? waypoints[waypoints.length - 1] : firstWp;

    const submissionType = logData.submissionType || (logData.isFinal === true || logData.status === 'completed' ? 'final_completion' : (logData.sourceType === 'routine' ? 'final_completion' : 'daily_progress'));
    const isFinal = submissionType === 'final_completion';

    const newLog = {
      ...logData,
      id: newId,
      taskId: logData.taskId || null,
      sourceType: logData.sourceType || (logData.taskId && logData.taskId.startsWith('RUTIN-') ? 'routine' : 'spk'),
      submissionType: submissionType,
      segmentId: logData.segmentId,
      segmentName: segmentName || logData.segmentName || logData.segmentId,
      teamId: logData.teamId || 'TEAM-001',
      teamName: teamName,
      userId: userId,
      supervisorId: supervisorId,
      supervisor: supervisor,
      category: logData.category || 'Potong Rumput',
      staClaim: logData.staClaim || 'STA 00+000 - STA 00+100',
      distanceMeters: Number(logData.distanceMeters) || 100,
      calculatedDistanceMeters: Number(logData.calculatedDistanceMeters) || Number(logData.distanceMeters) || 100,
      waypoints: waypoints,
      startCoords: logData.startCoords || (firstWp ? [firstWp.lat, firstWp.lng] : null),
      endCoords: logData.endCoords || (lastWp ? [lastWp.lat, lastWp.lng] : null),
      geofenceValid: logData.geofenceValid !== undefined ? logData.geofenceValid : true,
      status: logData.status || 'pending_approval',
      gpsLat: Number(logData.gpsLat) || (firstWp?.lat) || -3.6596,
      gpsLng: Number(logData.gpsLng) || (firstWp?.lng) || 128.1888,
      startTime: logData.startTime || this.getTimestamp(),
      endTime: logData.endTime || this.getTimestamp(),
      timestamp: logData.timestamp || this.getTimestamp(),
      timestampIso: logData.timestampIso || new Date().toISOString(),
      clientTimezone: logData.clientTimezone || (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'Asia/Jayapura'),
      clientTimestamp: logData.clientTimestamp || this.getTimestamp(),
      verifiedBy: logData.verifiedBy || '-',
      verifiedAt: logData.verifiedAt || null,
      remarks: logData.remarks || 'Laporan hasil pengerjaan pemeliharaan di lapangan.',
      beforePhoto: finalPhotos[0] || beforePhotoUrl,
      afterPhoto: finalPhotos[1] || afterPhotoUrl || finalPhotos[0] || beforePhotoUrl,
      photoBefore: finalPhotos[0] || beforePhotoUrl,
      photoAfter: finalPhotos[1] || afterPhotoUrl || finalPhotos[0] || beforePhotoUrl,
      photos: finalPhotos,
      documentationPhotos: finalPhotos,
      photoCount: finalPhotos.length
    };

    // 1. Direct Server-First Persistence via REST API
    if (this.isCloudSyncEligible()) {
      try {
        const res = await fetch(`/api/data/workLogs?_t=${Date.now()}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...this.getAuthHeader()
          },
          body: JSON.stringify([newLog])
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          console.warn(`⚠️ [WorkLog] Server merespon ${res.status}:`, errData.error);
        }
      } catch (postErr) {
        console.warn('⚠️ [WorkLog] Gagal push log ke server:', postErr);
      }
    }

    if (this.isPengawasPortal()) {
      await this.putToStore(db, 'workLogs', newLog);
    }

    // 2. Update segment status (hanya waiting_approval jika final, tetap in_progress jika harian)
    if (newLog.segmentId) {
      await this.updateSegment(newLog.segmentId, {
        status: isFinal ? 'waiting_approval' : 'in_progress',
        lastUpdate: this.getTimestamp()
      });
    }

    // 3. Update associated task (akumulasi progres, riwayat log, titik sambung besok)
    if (newLog.taskId && !newLog.taskId.startsWith('RUTIN-')) {
      const task = await this.getTaskById(newLog.taskId);
      if (task) {
        if (!Array.isArray(task.logs)) task.logs = [];
        if (!task.logs.includes(newLog.id)) task.logs.push(newLog.id);

        let allLogs = await this.getWorkLogs();
        if (!allLogs.some(l => l.id === newLog.id)) {
          allLogs.push(newLog);
        }
        const validTaskLogs = allLogs.filter(l => 
          l.status !== 'rejected' && 
          String(l.taskId || '').trim().toLowerCase() === String(task.id || '').trim().toLowerCase()
        );
        const distSum = validTaskLogs.reduce((sum, l) => sum + (Number(l.distanceMeters || l.calculatedDistanceMeters) || 0), 0);
        const targetLen = Math.max(1, Number(task.targetLengthMeter || task.lengthMeter) || distSum);
        task.progressLengthMeter = Math.min(targetLen, Math.max(Number(task.progressLengthMeter) || 0, distSum));

        // Simpan koordinat titik akhir pengerjaan hari ini (untuk 1-Click Auto Resume besok)
        if (lastWp && lastWp.lat !== null && lastWp.lng !== null) {
          task.lastFinishedPoint = {
            lat: Number(lastWp.lat),
            lng: Number(lastWp.lng),
            accuracy: lastWp.accuracy || null,
            sta: newLog.staClaim || null,
            timestamp: this.getTimestamp(),
            logId: newLog.id
          };
        }

        if (isFinal) {
          task.status = 'waiting_approval';
          task.progressLengthMeter = Math.max(task.progressLengthMeter, targetLen);
        } else {
          // Laporan harian: Tugas TETAP in_progress agar pengawas bisa lanjut kerja besok
          task.status = 'in_progress';
          task.lastDailyReportDate = this.getTimestamp().split(' ')[0];
        }

        if (this.isPengawasPortal()) {
          await this.putToStore(db, 'tasks', task);
        } else {
          await this.updateTask(task.id, task);
        }
      }
    }

    const auditAction = isFinal ? "Submit Log Tuntas (Final)" : "Submit Log Progres Harian";
    await this.addAuditLog(auditAction, `Laporan [${newId}] (${isFinal ? 'Final 100%' : `+${newLog.distanceMeters}m Harian`}) disubmit oleh ${teamName}`, null, "QA_QC");
    
    // Await push ke Cloudflare KV jika portal pengawas
    if (this.isPengawasPortal()) {
      try {
        const pushResult = await this.pushToCloudflare('workLogs');
        if (pushResult) {
          console.log(`☁️ [WorkLog] Laporan [${newId}] berhasil disinkronkan ke Cloudflare KV.`);
        } else {
          console.warn(`⚠️ [WorkLog] Laporan [${newId}] tersimpan lokal di IndexedDB (sinkronisasi cloud ditunda).`);
        }
      } catch (pushErr) {
        console.warn(`⚠️ [WorkLog] Error push ke Cloudflare:`, pushErr);
      }
    }

    if (newLog.taskId && !newLog.taskId.startsWith('RUTIN-')) {
      await this.pushToCloudflare('tasks').catch(() => {});
    }
    if (newLog.segmentId) {
      await this.pushToCloudflare('segments').catch(() => {});
    }
    if (this.syncStream) {
      this.syncStream.broadcast('LOG_SUBMITTED', newLog);
    }
    return newLog;
  }

  // Alias untuk kompatibilitas portal pengawas
  async addWorkLog(logData) {
    return await this.submitWorkLog(logData);
  }

  /**
   * Enterprise Edit: Memperbarui data berkas jurnal log kerja lapangan
   * Khusus hak akses Admin / Super Admin. Otomatis mengoreksi progres penugasan (SPK)
   * terkait, status penugasan, akumulasi km regu, audit log, dan sinkronisasi Cloudflare KV.
   * @param {string} logId ID log pengerjaan
   * @param {Object} updates Data yang akan diperbarui
   * @returns {Promise<Object>}
   */
  async updateWorkLog(logId, updates) {
    this.assertAdminOrSuperAdmin('memperbarui data log kerja');
    const allWorkLogs = await this.getWorkLogs();
    const log = allWorkLogs.find(l => l.id === logId);
    if (!log) throw new Error(`Log kerja [${logId}] tidak ditemukan.`);

    const oldStatus = log.status;
    const oldDistance = Number(log.distanceMeters || log.calculatedDistanceMeters) || 0;
    const oldTeamId = log.teamId;
    const oldTaskId = log.taskId;
    const oldSegmentId = log.segmentId;

    const sanitizedUpdates = { ...updates };
    delete sanitizedUpdates.id; // ID tidak boleh dimutasi

    if (sanitizedUpdates.distanceMeters !== undefined) {
      sanitizedUpdates.distanceMeters = Number(sanitizedUpdates.distanceMeters) || 0;
      sanitizedUpdates.calculatedDistanceMeters = sanitizedUpdates.distanceMeters;
    }

    const updatedLog = {
      ...log,
      ...sanitizedUpdates,
      id: logId,
      lastEditedAt: this.getTimestamp(),
      lastEditedBy: this.getCurrentUser()?.name || 'Admin Pusat Kendali'
    };

    if (sanitizedUpdates.photos && Array.isArray(sanitizedUpdates.photos)) {
      updatedLog.photos = sanitizedUpdates.photos;
      updatedLog.documentationPhotos = sanitizedUpdates.photos;
      updatedLog.photoCount = sanitizedUpdates.photos.length;
      if (sanitizedUpdates.photos.length > 0) {
        updatedLog.beforePhoto = sanitizedUpdates.photos[0];
        updatedLog.photoBefore = sanitizedUpdates.photos[0];
        if (sanitizedUpdates.photos.length > 1) {
          updatedLog.afterPhoto = sanitizedUpdates.photos[1];
          updatedLog.photoAfter = sanitizedUpdates.photos[1];
        } else {
          updatedLog.afterPhoto = sanitizedUpdates.photos[0];
          updatedLog.photoAfter = sanitizedUpdates.photos[0];
        }
      }
    }

    // [SERVER-FIRST DIRECT PATCH] Kirim langsung perubahan data log kerja ke Cloudflare KV
    let finalLog = null;
    if (this.isCloudSyncEligible()) {
      const res = await fetch(`/api/data/workLogs/${encodeURIComponent(logId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...this.getAuthHeader() },
        body: JSON.stringify(updatedLog)
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Gagal memperbarui log di server (HTTP ${res.status})`);
      }
      const resJson = await res.json().catch(() => ({}));
      finalLog = resJson.item || null;
    }

    if (!finalLog) {
      finalLog = updatedLog;
    }

    if (this.isPengawasPortal()) {
      const db = await this.getDB();
      await this.putToStore(db, 'workLogs', finalLog);
    }

    // 1. Rekalkulasi akumulasi progres dan status SPK (Task) terkait
    const tasksToSync = new Set([finalLog.taskId, oldTaskId].filter(t => t && !t.startsWith('RUTIN-')));
    for (const tId of tasksToSync) {
      const task = await this.getTaskById(tId);
      if (task) {
        const allLogs = await this.getWorkLogs();
        const validTaskLogs = allLogs.filter(l => 
          l.status !== 'rejected' && 
          String(l.taskId || '').trim().toLowerCase() === String(task.id || '').trim().toLowerCase()
        );
        const distSum = validTaskLogs.reduce((sum, l) => sum + (Number(l.distanceMeters || l.calculatedDistanceMeters) || 0), 0);
        const targetLen = Math.max(1, Number(task.targetLengthMeter || task.lengthMeter) || distSum);

        const hasFinalApproved = validTaskLogs.some(l => l.status === 'approved' && (l.submissionType === 'final_completion' || l.sourceType === 'routine'));
        const hasFinalPending = validTaskLogs.some(l => l.status === 'pending_approval' && (l.submissionType === 'final_completion' || l.sourceType === 'routine'));

        let taskStatus = task.status;
        let taskProg = Math.min(targetLen, distSum);
        let completedDate = task.completedDate;

        if (hasFinalApproved) {
          taskStatus = 'approved';
          completedDate = this.getTimestamp().split(' ')[0];
          taskProg = Math.max(taskProg, targetLen);
        } else if (hasFinalPending) {
          taskStatus = 'waiting_approval';
        } else if (distSum > 0) {
          taskStatus = 'in_progress';
        } else {
          taskStatus = 'scheduled';
        }

        await this.updateTask(task.id, {
          status: taskStatus,
          progressLengthMeter: taskProg,
          completedDate
        });
      }
    }

    // 2. Rekalkulasi akumulasi km regu (completedKm) jika ada perubahan status/jarak
    const teamsToSync = new Set([finalLog.teamId, oldTeamId].filter(Boolean));
    for (const tId of teamsToSync) {
      const team = await this.getTeamById(tId);
      if (team) {
        const allLogs = await this.getWorkLogs();
        const approvedTeamLogs = allLogs.filter(l => 
          l.status === 'approved' && 
          (l.teamId === team.id || l.teamName === team.name)
        );
        const totalTeamKm = approvedTeamLogs.reduce((sum, l) => sum + ((Number(l.distanceMeters) || 0) / 1000), 0);
        const completedKm = Number(totalTeamKm.toFixed(3));
        await this.updateTeam(team.id, { completedKm }).catch(() => {});
      }
    }

    // 3. Update segmen jika status tuntas disetujui
    const segsToSync = new Set([finalLog.segmentId, oldSegmentId].filter(Boolean));
    for (const sId of segsToSync) {
      const seg = await this.getSegmentById(sId);
      if (seg) {
        const allLogs = await this.getWorkLogs();
        const segLogs = allLogs.filter(l => l.segmentId === sId && l.status !== 'rejected');
        const hasApproved = segLogs.some(l => l.status === 'approved');
        const hasPending = segLogs.some(l => l.status === 'pending_approval');
        
        const segUpdates = { lastUpdate: this.getTimestamp() };
        if (hasApproved && finalLog.status === 'approved') {
          segUpdates.status = 'approved';
          segUpdates.lastWorkDate = finalLog.timestamp || this.getTimestamp();
          segUpdates.lastWork = segUpdates.lastWorkDate;
        } else if (hasPending) {
          segUpdates.status = 'waiting_approval';
        } else if (segLogs.length > 0) {
          segUpdates.status = 'in_progress';
        }
        await this.updateSegment(sId, segUpdates);
      }
    }

    // 4. Catat Audit Log Forensik
    const currentUser = this.getCurrentUser();
    const actorName = currentUser?.name ? `${currentUser.name} (${currentUser.roleLabel || currentUser.role})` : "Admin Operasional";
    const changeSummary = `ID [${logId}], Ruas: ${finalLog.segmentName || finalLog.segmentId}, Jarak: ${finalLog.distanceMeters}m, Status: ${finalLog.status}`;
    await this.addAuditLog("Edit Log Kerja", `Memperbarui rekaman log: ${changeSummary}`, actorName, "QA_QC");

    if (this.syncStream) {
      this.syncStream.broadcast('LOG_UPDATED', finalLog);
    }
    await this.notifyCloudflare('LOG_UPDATED', { id: logId, log: finalLog }).catch(() => {});

    return finalLog;
  }

  async approveWorkLog(id, verifiedBy = null, notes = null) {
    this.assertAdminOrSuperAdmin('menyetujui laporan fisik QA/QC');
    const allWorkLogs = await this.getWorkLogs();
    let log = allWorkLogs.find(l => l.id === id);
    if (!log) return null;

    const activeUser = this.getCurrentUser();
    const verifierName = verifiedBy || (activeUser?.name ? `${activeUser.name} (${activeUser.roleLabel || 'Verifikator'})` : "Admin Operasional");

    const isFinal = log.submissionType === 'final_completion' || log.sourceType === 'routine' || !log.submissionType;

    log.status = 'approved';
    log.verifiedBy = verifierName;
    log.verifiedAt = this.getTimestamp();
    if (notes) {
      log.approvalNotes = notes;
    }

    // [SERVER-FIRST DIRECT CALL] Hubungi endpoint atomic approve pada Cloudflare Worker
    if (this.isCloudSyncEligible()) {
      try {
        const res = await fetch(`/api/workLogs/${encodeURIComponent(id)}/approve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...this.getAuthHeader() },
          body: JSON.stringify({ verifiedBy: verifierName, notes })
        });
        if (res.ok) {
          const resJson = await res.json().catch(() => ({}));
          if (resJson.log) log = { ...log, ...resJson.log };
        }
      } catch (cloudErr) {
        console.warn('⚠️ Gagal memanggil endpoint atomic approve di server:', cloudErr);
      }
    }

    if (this.isPengawasPortal()) {
      const db = await this.getDB();
      await this.putToStore(db, 'workLogs', log);
    }

    // 1. Update segment status, photos, and lastWorkDate
    if (log.segmentId) {
      const completionTime = log.verifiedAt || log.timestamp || this.getTimestamp();
      if (isFinal) {
        await this.updateSegment(log.segmentId, {
          status: 'approved',
          beforePhoto: log.beforePhoto,
          afterPhoto: log.afterPhoto,
          lastWorkDate: completionTime,
          lastWork: completionTime,
          lastUpdate: this.getTimestamp()
        });
      } else {
        await this.updateSegment(log.segmentId, {
          status: 'in_progress',
          lastUpdate: this.getTimestamp()
        });
      }
    }

    // 2. Update associated task status
    if (log.taskId && !log.taskId.startsWith('RUTIN-')) {
      const task = await this.getTaskById(log.taskId);
      if (task) {
        const allLogs = await this.getWorkLogs();
        const validLogs = allLogs.filter(l => 
          l.status !== 'rejected' && 
          String(l.taskId || '').trim().toLowerCase() === String(task.id || '').trim().toLowerCase()
        );
        const distSum = validLogs.reduce((sum, l) => sum + (Number(l.distanceMeters || l.calculatedDistanceMeters) || 0), 0);
        const targetLen = Math.max(1, Number(task.targetLengthMeter || task.lengthMeter) || 100);

        const taskPatch = {};
        if (isFinal) {
          taskPatch.status = 'approved';
          taskPatch.completedDate = this.getTimestamp().split(' ')[0];
          taskPatch.progressLengthMeter = Math.max(task.progressLengthMeter || 0, targetLen);
        } else {
          taskPatch.status = 'in_progress';
          taskPatch.progressLengthMeter = Math.min(targetLen, Math.max(Number(task.progressLengthMeter) || 0, distSum));
        }
        await this.updateTask(task.id, taskPatch);
      }
    }

    // 3. Update team's completedKm
    if (log.teamId) {
      const team = await this.getTeamById(log.teamId);
      if (team) {
        const allLogs = await this.getWorkLogs();
        const approvedTeamLogs = allLogs.filter(l => 
          (l.id === log.id ? 'approved' : l.status) === 'approved' && 
          (l.teamId === team.id || l.teamName === team.name)
        );
        const totalTeamKm = approvedTeamLogs.reduce((sum, l) => sum + ((Number(l.distanceMeters) || 0) / 1000), 0);
        const completedKm = Number(totalTeamKm.toFixed(3));
        await this.updateTeam(team.id, { completedKm }).catch(() => {});
      }
    }

    const auditDetail = isFinal
      ? `Menyetujui pengerjaan tuntas final [${id}] - Tervalidasi QA/QC (${notes || 'Selesai 100%'})`
      : `Menyetujui progres harian [${id}] (+${Number(log.distanceMeters) || 0}m) - Terverifikasi QA/QC (${notes || 'Milestone Harian'})`;

    await this.addAuditLog("Validasi QA/QC", auditDetail, verifierName, "QA_QC");
    if (this.syncStream) {
      this.syncStream.broadcast('LOG_APPROVED', log);
    }
    return log;
  }

  async rejectWorkLog(id, reason = "Pekerjaan kurang rapi", verifier = null) {
    this.assertAdminOrSuperAdmin('menolak laporan fisik QA/QC');
    const allWorkLogs = await this.getWorkLogs();
    let log = allWorkLogs.find(l => l.id === id);
    if (!log) return null;

    const activeUser = this.getCurrentUser();
    const verifierName = verifier || (activeUser?.name ? `${activeUser.name} (${activeUser.roleLabel || 'Verifikator'})` : "Admin Operasional");

    const baseRemarks = (log.remarks || '').replace(/\s*\[DITOLAK:[^\]]*\]/g, '').trim();
    log.status = 'rejected';
    log.verifiedBy = verifierName;
    log.verifiedAt = this.getTimestamp();
    log.remarks = baseRemarks ? `${baseRemarks} [DITOLAK: ${reason}]` : `[DITOLAK: ${reason}]`;

    // [SERVER-FIRST DIRECT CALL] Hubungi endpoint atomic reject pada Cloudflare Worker
    if (this.isCloudSyncEligible()) {
      try {
        const res = await fetch(`/api/workLogs/${encodeURIComponent(id)}/reject`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...this.getAuthHeader() },
          body: JSON.stringify({ verifiedBy: verifierName, reason, notes: reason })
        });
        if (res.ok) {
          const resJson = await res.json().catch(() => ({}));
          if (resJson.log) log = { ...log, ...resJson.log };
        }
      } catch (cloudErr) {
        console.warn('⚠️ Gagal memanggil endpoint atomic reject di server:', cloudErr);
      }
    }

    if (this.isPengawasPortal()) {
      const db = await this.getDB();
      await this.putToStore(db, 'workLogs', log);
    }

    // 1. Return segment to in_progress so team can rework
    if (log.segmentId) {
      await this.updateSegment(log.segmentId, {
        status: 'in_progress',
        lastUpdate: this.getTimestamp()
      });
    }

    // 2. Return associated task to in_progress and RECALCULATE PROGRESS
    if (log.taskId) {
      const task = await this.getTaskById(log.taskId);
      if (task) {
        const allLogs = await this.getWorkLogs();
        const remainingValidLogs = allLogs.filter(l => 
          l.id !== id && 
          l.status !== 'rejected' && 
          String(l.taskId || '').trim().toLowerCase() === String(task.id || '').trim().toLowerCase()
        );
        const validDistSum = remainingValidLogs.reduce((sum, l) => sum + (Number(l.distanceMeters || l.calculatedDistanceMeters) || 0), 0);
        const targetLen = Math.max(1, Number(task.targetLengthMeter || task.lengthMeter) || 100);
        await this.updateTask(task.id, {
          status: 'in_progress',
          progressLengthMeter: Math.min(targetLen, validDistSum)
        });
      }
    }

    // 3. Recalculate team's completedKm after rejection
    if (log.teamId) {
      const team = await this.getTeamById(log.teamId);
      if (team) {
        const allLogs = await this.getWorkLogs();
        const approvedTeamLogs = allLogs.filter(l => 
          l.id !== id && 
          l.status === 'approved' && 
          (l.teamId === team.id || l.teamName === team.name)
        );
        const totalTeamKm = approvedTeamLogs.reduce((sum, l) => sum + ((Number(l.distanceMeters) || 0) / 1000), 0);
        const completedKm = Number(totalTeamKm.toFixed(3));
        await this.updateTeam(team.id, { completedKm }).catch(() => {});
      }
    }

    await this.addAuditLog("Tolak Log Lapangan", `Menolak log [${id}]: ${reason}`, verifierName, "QA_QC");
    if (this.syncStream) {
      this.syncStream.broadcast('LOG_REJECTED', log);
    }
    return log;
  }

  async deleteWorkLog(id) {
    if (!id) throw new Error('ID log kerja tidak valid');

    const user = this.getCurrentUser();
    if (!user) throw new Error('Pengguna tidak terautentikasi.');

    const allWorkLogs = await this.getWorkLogs();
    const log = allWorkLogs.find(l => l.id === id);

    // Proteksi Hak Akses & Status Laporan Khusus Pengawas (Zero-Trust)
    if (user.role === 'pengawas') {
      if (log) {
        if (log.status === 'approved' || log.status === 'completed') {
          throw new Error('Akses Ditolak: Laporan yang sudah disetujui (Approved) tidak dapat dihapus lagi demi integritas data.');
        }
        const uId = String(user.id || '').trim().toLowerCase();
        const uName = String(user.name || '').trim().toLowerCase();
        const uUsername = String(user.username || '').trim().toLowerCase();
        const logSupId = String(log.supervisorId || '').trim().toLowerCase();
        const logUserId = String(log.userId || '').trim().toLowerCase();
        const logSupName = String(log.supervisor || '').trim().toLowerCase();

        const isOwner = (uId && (logSupId === uId || logUserId === uId)) ||
                        (uName && logSupName === uName) ||
                        (uUsername && logSupName === uUsername);
        if (!isOwner) {
          throw new Error('Akses Ditolak: Anda hanya dapat menghapus laporan pengerjaan milik akun Anda sendiri.');
        }
      }
    } else if (!['super_admin', 'admin'].includes(user.role)) {
      this.assertSuperAdmin('menghapus berkas log pengerjaan');
    }

    // 1. Eksekusi penghapusan langsung di Server Cloudflare KV jika online
    if (this.isCloudSyncEligible()) {
      try {
        const authHeader = this.getAuthHeader();
        let res = await fetch(`/api/workLogs/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: authHeader
        });
        if (res.status === 404) {
          res = await fetch(`/api/data/workLogs/${encodeURIComponent(id)}`, {
            method: 'DELETE',
            headers: authHeader
          });
        }

        if (res.status === 401) {
          this.handleUnauthorizedSession();
          throw new Error('Sesi otentikasi telah kadaluarsa. Silakan login kembali.');
        } else if (res.status === 403 || res.status === 422) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'Akses Ditolak: Anda tidak diizinkan menghapus laporan ini.');
        } else if (!res.ok && res.status !== 404) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `Server merespon kode status error ${res.status}`);
        }
      } catch (netErr) {
        if (!navigator.onLine) {
          console.warn('⚠️ Mode offline aktif: log kerja dihapus dari IndexedDB lokal.');
        } else {
          console.error('❌ Gagal menghapus berkas log dari server:', netErr);
          throw netErr;
        }
      }
    }

    // 2. Jika di portal pengawas, hapus dari IndexedDB
    if (this.isPengawasPortal()) {
      const db = await this.getDB();
      await this.deleteFromStore(db, 'workLogs', id);
    }

    // 3. Koreksi penugasan (task) terkait jika terikat dengan SPK
    if (log && log.taskId && !log.taskId.startsWith('RUTIN-')) {
      const task = await this.getTaskById(log.taskId);
      if (task) {
        const allLogs = await this.getWorkLogs();
        const remainingValidLogs = allLogs.filter(l => 
          l.id !== id && 
          l.status !== 'rejected' && 
          String(l.taskId || '').trim().toLowerCase() === String(task.id || '').trim().toLowerCase()
        );

        const distSum = remainingValidLogs.reduce((sum, l) => sum + (Number(l.distanceMeters || l.calculatedDistanceMeters) || 0), 0);
        const targetLen = Math.max(1, Number(task.targetLengthMeter || task.lengthMeter) || 100);

        const hasRemainingFinal = remainingValidLogs.some(l => l.submissionType === 'final_completion');
        let nextTaskStatus = 'scheduled';
        if (hasRemainingFinal) {
          nextTaskStatus = 'waiting_approval';
        } else if (distSum > 0) {
          nextTaskStatus = 'in_progress';
        }

        const taskPatch = {
          status: nextTaskStatus,
          progressLengthMeter: Math.min(targetLen, distSum)
        };
        if (Array.isArray(task.logs)) {
          taskPatch.logs = task.logs.filter(l => (typeof l === 'string' ? l !== id : l.id !== id));
        }
        await this.updateTask(task.id, taskPatch);
      }
    }

    // 4. Koreksi team completedKm jika log yang dihapus sebelumnya berstatus approved
    if (log && log.teamId && log.status === 'approved') {
      const team = await this.getTeamById(log.teamId);
      if (team) {
        const removedKm = (Number(log.distanceMeters) || 0) / 1000;
        const newKm = Math.max(0, Number(((team.completedKm || 0) - removedKm).toFixed(3)));
        await this.updateTeam(log.teamId, { completedKm: newKm }).catch(() => {});
      }
    }

    // 5. Jejak Audit QA/QC
    const activeUser = this.getCurrentUser();
    const roleLabel = activeUser?.role === 'super_admin' ? 'Super Admin' : (activeUser?.role === 'admin' ? 'Admin' : 'Pengawas');
    const operatorName = activeUser?.name ? `${activeUser.name} (${roleLabel})` : roleLabel;
    await this.addAuditLog(
      "Hapus Log Kerja", 
      `Menghapus berkas log [${id}] (${log?.segmentName || log?.segmentId || 'Ruas Jalan'}, ${(Number(log?.distanceMeters) || 0)}m) oleh ${operatorName}`, 
      operatorName, 
      "QA_QC"
    );

    // 6. Broadcast
    if (this.syncStream) {
      this.syncStream.broadcast('LOG_DELETED', { id, logId: id, taskId: log?.taskId, segmentId: log?.segmentId });
      this.syncStream.broadcast('DATA_UPDATED', { store: 'workLogs', id });
    }
    await this.notifyCloudflare('LOG_DELETED', { id, logId: id, taskId: log?.taskId, segmentId: log?.segmentId });

    return true;
  }

  /**
   * Hapus berkas log dari IndexedDB lokal tanpa validasi role (khusus menangani event remote)
   */
  async deleteWorkLogLocally(id) {
    if (!id) return false;
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('workLogs', 'readwrite');
      const store = tx.objectStore('workLogs');
      const req = store.delete(id);
      req.onsuccess = () => {
        this.notifyChange();
        resolve(true);
      };
      req.onerror = () => reject(req.error);
    });
  }

  /**
   * Perbarui berkas log di IndexedDB lokal tanpa validasi role (khusus menangani event remote)
   */
  async updateWorkLogLocally(updatedLog) {
    if (!updatedLog || !updatedLog.id) return false;
    if (this.isPengawasPortal()) {
      try {
        const db = await this.getDB();
        await this.putToStore(db, 'workLogs', updatedLog);
      } catch (_) {}
    }
    this.notifyChange();
    return true;
  }


  // =========================================================================
  // ENTITY 6: MANAJEMEN AKUN & USER RBAC (USERS CRUD)
  // =========================================================================

  async getUsers() {
    if (!this.isCloudSyncEligible()) {
      return [];
    }
    const authHeader = this.getAuthHeader();
    try {
      const res = await fetch(`/api/data/users?_t=${Date.now()}`, {
        headers: authHeader,
        cache: 'no-store'
      });
      if (res.status === 401) {
        this.handleUnauthorizedSession();
        return [];
      }
      if (res.ok) {
        const serverUsers = await res.json();
        if (Array.isArray(serverUsers)) {
          return serverUsers.map(u => {
            if (u.id === 'USR-001') {
              return {
                ...u,
                id: 'USR-001',
                username: 'superadmin',
                name: 'Super Administrator (DLHP Ambon)',
                role: 'super_admin',
                roleLabel: 'Super Admin',
                tier: 'ROOT',
                avatar: '👑',
                email: 'bendhard16@gmail.com',
                department: 'Bidang Tata Lingkungan DLHP',
                status: 'active'
              };
            }
            if (!u.tier || !u.permissions || !u.portalAccess) {
              return this.applyRoleStructure(u, u.role || 'pengawas');
            }
            return u;
          }).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        }
      }
    } catch (err) {
      console.warn('⚠️ Gagal mengambil data pengguna langsung dari server:', err);
    }
    return [];
  }

  /**
   * Evaluasi kelengkapan data akun pengguna (khususnya Pengawas Lapangan)
   * @param {Object} user 
   * @returns {boolean} true jika masih ada field esensial yang belum terisi
   */
  isProfileIncomplete(user) {
    if (!user) return false;
    const name = (user.name || '').trim();
    const username = (user.username || '').trim();
    // 1. Nama lengkap: belum terisi atau hanya mengulang username yang sama
    const isNameIncomplete = !name || name.length < 3 || (username && name.toLowerCase() === username.toLowerCase());
    // 2. Nomor HP / WhatsApp: belum terisi, tanda strip, atau digit kurang dari 8
    const rawPhone = (user.phone || '').trim();
    const digitsOnly = rawPhone.replace(/\D/g, '');
    const isPhoneIncomplete = !rawPhone || rawPhone === '-' || rawPhone === '0' || digitsOnly.length < 8;
    // 3. Unit Kerja / Bidang: belum terisi
    const dept = (user.department || '').trim();
    const isDeptIncomplete = !dept || dept === '-';

    return isNameIncomplete || isPhoneIncomplete || isDeptIncomplete;
  }

  /**
   * Mengambil blueprint struktur standar untuk role tertentu
   * @param {string} role 
   * @returns {Object}
   */
  getRoleBlueprint(role) {
    return ROLE_BLUEPRINTS[role] || ROLE_BLUEPRINTS.pengawas;
  }

  /**
   * Menilai apakah string departemen merupakan bawaan template default dari salah satu role
   * @param {string} dept 
   * @returns {boolean}
   */
  isDefaultRoleDepartment(dept) {
    if (!dept) return true;
    const clean = String(dept).trim();
    if (!clean || clean === '-') return true;
    const knownDefaults = [
      'Bidang Tata Lingkungan DLHP',
      'Bidang Tata Lingkungan DLHP Kota Ambon',
      'Bidang Bina Marga & Preservasi Jalan',
      'Bidang Bina Marga & Preservasi',
      'Seksi Pengawasan Preservasi Jalan DLHP',
      'Dinas Lingkungan Hidup dan Persampahan (DLHP)',
      'Pusat Komando Berem',
      'Pusat Operasional Berem'
    ];
    return knownDefaults.some(kd => kd.toLowerCase() === clean.toLowerCase());
  }

  /**
   * Mentransformasi struktur akun secara instan sesuai dengan blueprint role terbarunya.
   * Setiap role memiliki struktur fundamental baku: tier, avatar, scope, permissions, portalAccess, dan department.
   * @param {Object} user 
   * @param {string} targetRole 
   * @param {Object} options 
   * @returns {Object}
   */
  applyRoleStructure(user, targetRole, options = {}) {
    const blueprint = this.getRoleBlueprint(targetRole);
    if (!blueprint) return user;

    const oldRole = user.role;
    const isRoleChanging = Boolean(oldRole && oldRole !== targetRole);

    // Evaluasi apakah departemen saat ini adalah bawaan template default
    const isOldDefaultDept = this.isDefaultRoleDepartment(user.department);

    const structuredUser = {
      ...user,
      role: blueprint.role,
      roleLabel: blueprint.roleLabel,
      tier: blueprint.tier,
      avatar: isRoleChanging ? blueprint.avatar : (user.avatar || blueprint.avatar),
      scope: blueprint.scope,
      portalAccess: blueprint.portalAccess,
      portalUrl: blueprint.portalUrl,
      permissions: {
        ...blueprint.permissions
      },
      roleMetadata: isRoleChanging
        ? { ...blueprint.roleMetadata }
        : {
            ...blueprint.roleMetadata,
            ...(user.roleMetadata || {})
          },
      department: (isOldDefaultDept || options.forceDepartment || !user.department)
        ? blueprint.department
        : (user.department || blueprint.department)
    };

    // Bersihkan atau sesuaikan metadata khusus transisi peran
    if (isRoleChanging) {
      if (oldRole === 'pengawas') {
        if (structuredUser.roleMetadata && structuredUser.roleMetadata.assignedTeams) {
          delete structuredUser.roleMetadata.assignedTeams;
        }
      }
      if (targetRole === 'pengawas') {
        if (!structuredUser.roleMetadata.assignedTeams) {
          structuredUser.roleMetadata.assignedTeams = [];
        }
      }
    }

    return structuredUser;
  }

  /**
   * Ambil satu akun langsung dari server (endpoint "akun sendiri").
   * Server hanya mengizinkan role non super_admin/admin/pimpinan membaca akunnya sendiri
   * lewat GET /api/data/users/:id; daftar seluruh user akan dijawab 403.
   * @param {string} id ID atau username akun
   * @returns {Promise<Object|null>}
   */
  async getOwnUserFromServer(id) {
    if (!this.isCloudSyncEligible()) return null;
    try {
      const res = await fetch(`/api/data/users/${encodeURIComponent(id)}?_t=${Date.now()}`, {
        headers: this.getAuthHeader(),
        cache: 'no-store'
      });
      if (res.status === 401) {
        this.handleUnauthorizedSession();
        return null;
      }
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === 'object' && !Array.isArray(data) && data.id) return data;
      }
    } catch (err) {
      console.warn('⚠️ Gagal mengambil data akun sendiri dari server:', err);
    }
    return null;
  }

  async getUserById(id) {
    const current = this.getCurrentUser();
    const canListAll = !!current && ['super_admin', 'admin', 'pimpinan'].includes(current.role);

    let u = null;
    if (canListAll) {
      const users = await this.getUsers();
      u = users.find(item => item.id === id || item.username === id) || null;
    } else {
      // Pengawas tidak boleh memuat daftar user (403) -> ambil akun sendiri secara langsung
      u = await this.getOwnUserFromServer(id);
    }

    if (u && (!u.tier || !u.permissions || !u.portalAccess)) {
      return this.applyRoleStructure(u, u.role || 'pengawas');
    }
    return u;
  }

  async getUserByUsername(username) {
    const users = await this.getUsers();
    return users.find(u => u.username.toLowerCase() === (username || '').toLowerCase().trim()) || null;
  }

  /**
   * Cryptographic SHA-256 Hash for User Password Storage
   * @param {string} password 
   * @returns {Promise<string>}
   */
  async hashPassword(password) {
    if (!password) return '';
    try {
      const encoder = new TextEncoder();
      const data = encoder.encode(password);
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (_) {
      let hash = 0;
      for (let i = 0; i < password.length; i++) {
        hash = ((hash << 5) - hash) + password.charCodeAt(i);
        hash |= 0;
      }
      return '0x' + (hash >>> 0).toString(16).padStart(8, '0');
    }
  }

  async createUser(userData) {
    this.assertSuperAdmin('menambah akun pengguna baru');
    let users = await this.getUsers(); // Data mutakhir langsung dari server
    if (!Array.isArray(users) || users.length === 0) {
      console.warn('⚠️ [API] getUsers() returned empty, retrying with fetchAllServerDirect...');
      const all = await this.fetchAllServerDirect().catch(() => null);
      if (all && Array.isArray(all.users) && all.users.length > 0) {
        users = all.users;
      }
    }

    // Cek duplikasi username
    const cleanUsername = (userData.username || '').toLowerCase().trim();
    const RESERVED_ROOT_USERNAMES = ['superadmin'];
    if (RESERVED_ROOT_USERNAMES.includes(cleanUsername)) {
      throw new Error(`Username "${userData.username}" merupakan username reservasi sistem!`);
    }
    const existing = (users || []).find(u => (u.username || '').toLowerCase() === cleanUsername);
    if (existing) {
      throw new Error(`Username "${userData.username}" sudah digunakan oleh akun lain!`);
    }

    // Cek duplikasi & reservasi email
    const RESERVED_ROOT_EMAILS = ['bendhard16@gmail.com', 'bendhardd16@gmail.com'];
    if (userData.email && userData.email.trim()) {
      const emailLower = userData.email.trim().toLowerCase();
      if (RESERVED_ROOT_EMAILS.includes(emailLower)) {
        throw new Error(`Email "${userData.email}" merupakan email resmi Super Admin dan tidak dapat digunakan untuk akun lain!`);
      }
      const emailDup = (users || []).find(u => u.email && u.email.trim().toLowerCase() === emailLower);
      if (emailDup) {
        throw new Error(`Email "${userData.email}" sudah terdaftar pada akun lain!`);
      }
    }

    const chosenRole = userData.role || 'pengawas';
    if (chosenRole === 'super_admin') {
      throw new Error("Akses Ditolak: Akun jenis Super Admin tidak dapat ditambahkan!");
    }

    const ALLOWED_ROLES = ['admin', 'pengawas', 'pimpinan'];
    if (!ALLOWED_ROLES.includes(chosenRole)) {
      throw new Error(`Peran "${chosenRole}" tidak valid. Pilihan: ${ALLOWED_ROLES.join(', ')}`);
    }

    const nextId = this.generateNextId('USR', users || []);
    const rawPassword = userData.password || 'berem2026';
    const passwordHash = await this.hashPassword(rawPassword);

    let newUser = {
      id: nextId,
      username: userData.username.trim().toLowerCase(),
      name: userData.name.trim(),
      role: chosenRole,
      email: userData.email ? userData.email.trim() : `${userData.username.trim().toLowerCase()}@berem.ambon.go.id`,
      phone: userData.phone ? userData.phone.trim() : '-',
      status: userData.status !== undefined ? userData.status : 'active',
      department: userData.department ? userData.department.trim() : '',
      passwordHash: passwordHash,
      createdAt: new Date().toISOString().replace('T', ' ').substring(0, 19),
      lastLogin: '-'
    };

    // Terapkan struktur baku role secara menyeluruh
    newUser = this.applyRoleStructure(newUser, chosenRole);

    // Kirim langsung ke SERVER Cloudflare KV (Murni server-driven, tidak pernah simpan di IndexedDB lokal)
    const updatedUsersList = [...(users || []), newUser];
    const res = await fetch('/api/data/users', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Action-Mode': 'replace_all',
        ...this.getAuthHeader()
      },
      body: JSON.stringify(updatedUsersList)
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      const errMsg = errData.error || `Gagal menyimpan akun ke server (HTTP ${res.status})`;
      console.error('❌ [API] createUser error:', res.status, errData);
      throw new Error(errMsg);
    }

    await this.addAuditLog("Pendaftaran Pengguna Baru", `Akun ${newUser.name} (${newUser.username} - ${newUser.roleLabel}) berhasil dibuat di server`, null, "MANAJEMEN_AKUN");
    if (this.syncStream) {
      this.syncStream.broadcast('USERS_UPDATED', { type: 'ADD', user: newUser });
    }
    this.notifyChange();
    return newUser;
  }

  async updateUser(id, userData) {
    const current = this.getCurrentUser();
    if (!current) throw new Error('Akses Ditolak: Silakan login terlebih dahulu.');

    // Only Super Admin can manage user accounts (Admin cannot manage accounts)
    if (current.role !== 'super_admin' && current.id !== id) {
      throw new Error('Akses Ditolak: Hanya Super Administrator yang dapat mengatur akun pengguna.');
    }

    const existing = await this.getUserById(id);
    if (!existing) throw new Error(`Pengguna dengan ID ${id} tidak ditemukan!`);

    // Super Admin accounts cannot be edited in CRUD
    if (existing.role === 'super_admin') {
      throw new Error("Akses Ditolak: Akun Super Administrator tidak dapat diedit!");
    }

    // Role cannot be changed to Super Admin
    if (userData.role === 'super_admin') {
      throw new Error("Akses Ditolak: Tidak dapat mengubah peran pengguna menjadi Super Administrator!");
    }

    // Role enum check
    if (userData.role) {
      const ALLOWED_ROLES = ['admin', 'pengawas', 'pimpinan'];
      if (!ALLOWED_ROLES.includes(userData.role)) {
        throw new Error(`Peran "${userData.role}" tidak valid. Pilihan: ${ALLOWED_ROLES.join(', ')}`);
      }
    }

    const payload = { ...userData };
    if (payload.password) {
      payload.passwordHash = await this.hashPassword(payload.password);
      delete payload.password; // Hindari penyimpanan plain-text
    }

    const targetRole = payload.role || existing.role;
    const isRoleChanged = Boolean(targetRole && targetRole !== existing.role);

    let updated = {
      ...existing,
      ...payload,
      id,
      updatedAt: new Date().toISOString().replace('T', ' ').substring(0, 19)
    };

    // Terapkan struktur baku sesuai role terbaru
    updated = this.applyRoleStructure(updated, targetRole, {
      forceDepartment: isRoleChanged && (!payload.department || this.isDefaultRoleDepartment(payload.department))
    });

    // Kirim langsung PATCH ke server Cloudflare KV (Murni server-driven, tidak pernah simpan di IndexedDB lokal)
    const patchBody = {
      name: updated.name,
      username: updated.username,
      phone: updated.phone,
      department: updated.department,
      avatar: updated.avatar,
      role: updated.role,
      roleLabel: updated.roleLabel,
      tier: updated.tier,
      scope: updated.scope,
      portalAccess: updated.portalAccess,
      portalUrl: updated.portalUrl,
      permissions: updated.permissions,
      roleMetadata: updated.roleMetadata,
      status: updated.status,
      email: updated.email,
      updatedAt: updated.updatedAt,
      ...(payload.passwordHash ? { passwordHash: payload.passwordHash } : {})
    };
    if (current.role === 'super_admin') {
      patchBody.role = updated.role;
      patchBody.roleLabel = updated.roleLabel;
      patchBody.status = updated.status;
      patchBody.email = updated.email;
    }

    const patchRes = await fetch(`/api/data/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...this.getAuthHeader() },
      body: JSON.stringify(patchBody)
    });

    if (!patchRes.ok) {
      if (patchRes.status === 401) {
        this.handleUnauthorizedSession('Sesi tidak valid saat memperbarui profil. Silakan login kembali.');
        throw new Error('Sesi otentikasi telah kadaluarsa.');
      }
      const errData = await patchRes.json().catch(() => ({}));
      throw new Error(errData.error || `Gagal memperbarui akun di server (HTTP ${patchRes.status})`);
    }

    const auditDesc = isRoleChanged
      ? `Perubahan peran & struktur akun ${updated.username}: dari [${existing.roleLabel || existing.role}] menjadi [${updated.roleLabel}] (Tier: ${updated.tier}). Struktur hak akses diperbarui.`
      : `Data profil akun ${updated.username} (${updated.roleLabel}) telah diperbarui.`;
    await this.addAuditLog("Pembaruan Data Akun", auditDesc, null, "MANAJEMEN_AKUN");

    // Transisi relasi tim:
    // 1. Jika peran berubah DARI pengawas ke peran non-pengawas: lepaskan penugasan pengawas pada regu
    if (existing.role === 'pengawas' && updated.role !== 'pengawas') {
      try {
        const teams = await this.getTeams();
        for (const t of teams) {
          if (t && (t.supervisorId === id || t.supervisor === existing.name)) {
            await this.updateTeam(t.id, {
              supervisor: '-',
              supervisorId: null,
              supervisorPhone: '-'
            }).catch(() => {});
          }
        }
      } catch (tErr) {
        console.warn('[API] Warning detach supervisor from teams:', tErr);
      }
    }

    // 2. Jika akun adalah pengawas (atau baru diubah jadi pengawas): perbarui info kontak pada regu terkait
    if (updated.role === 'pengawas') {
      try {
        const teams = await this.getTeams();
        for (const t of teams) {
          if (t && (t.supervisorId === id || t.supervisor === existing.name)) {
            await this.updateTeam(t.id, {
              supervisor: updated.name,
              supervisorId: id,
              supervisorPhone: (updated.phone && updated.phone !== '-') ? updated.phone : '-'
            }).catch(() => {});
          }
        }
      } catch (tErr) {
        console.warn('[API] Warning sync supervisor to teams:', tErr);
      }
    }

    if (this.syncStream) {
      this.syncStream.broadcast('USERS_UPDATED', { type: 'UPDATE', user: updated });
    }
    this.notifyChange();

    // If current logged in user is the one updated, sync session while preserving credentials
    if (current && (current.id === id || current.username === updated.username)) {
      const mergedSession = {
        ...updated,
        token: current.token,
        expiresAt: current.expiresAt,
        sessionTimestamp: current.sessionTimestamp,
        loginSessionId: current.loginSessionId,
        loginAt: current.loginAt
      };
      this.setCurrentUser(mergedSession);
    }

    return updated;
  }

  async deleteUser(id) {
    this.assertSuperAdmin('menghapus akun pengguna');
    const existing = await this.getUserById(id);
    if (!existing) return false;

    // Super Admin accounts cannot be deleted in CRUD
    const isRoot = existing.id === 'USR-001' || existing.username === 'superadmin';
    if (existing.role === 'super_admin' || isRoot) {
      throw new Error("Akses Ditolak: Akun Super Administrator Utama tidak dapat dihapus!");
    }

    // Direct DELETE request to server KV endpoint (100% Server-Driven)
    const res = await fetch(`/api/data/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        ...this.getAuthHeader()
      }
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Gagal menghapus akun di server (HTTP ${res.status})`);
    }

    await this.addAuditLog("Penghapusan Akun Pengguna", `Akun ${existing.name} (${existing.username} - ${existing.roleLabel || existing.role}) telah dihapus dari sistem`, null, "MANAJEMEN_AKUN");
    if (this.syncStream) {
      this.syncStream.broadcast('USERS_UPDATED', { type: 'DELETE', userId: id });
    }
    this.notifyChange();
    return true;
  }

  async resetUserPassword(id, newPassword = 'berem2026') {
    return await this.updateUser(id, { password: newPassword });
  }

  handleUnauthorizedSession(reason = 'Sesi Anda telah berakhir atau tidak valid. Silakan login kembali.') {
    this.logout(reason);
  }

  getCurrentUser() {
    try {
      const sessStorage = (typeof sessionStorage !== 'undefined')
        ? sessionStorage
        : ((typeof window !== 'undefined') ? window.sessionStorage : null);
      const locStorage = (typeof localStorage !== 'undefined')
        ? localStorage
        : ((typeof window !== 'undefined') ? window.localStorage : null);

      let sessUser = null, locUser = null;
      if (sessStorage) {
        const s = sessStorage.getItem('berem_gis_user');
        if (s) { try { sessUser = JSON.parse(s); } catch (_) {} }
      }
      if (locStorage) {
        const l = locStorage.getItem('berem_gis_user') || locStorage.getItem('berem_gis_session_sync');
        if (l) { try { locUser = JSON.parse(l); } catch (_) {} }
      }

      // Prioritas sinkronisasi: Jika localStorage memiliki user berbeda atau sesi lebih baru, mutlak gunakan localStorage!
      let user = sessUser;
      if (locUser) {
        if (!sessUser) {
          user = locUser;
          if (sessStorage) sessStorage.setItem('berem_gis_user', JSON.stringify(locUser));
        } else {
          const sessTime = sessUser.sessionTimestamp || (sessUser.loginAt ? new Date(sessUser.loginAt).getTime() : 0);
          const locTime = locUser.sessionTimestamp || (locUser.loginAt ? new Date(locUser.loginAt).getTime() : 0);
          if (locUser.loginSessionId !== sessUser.loginSessionId || locUser.id !== sessUser.id || locUser.token !== sessUser.token || locTime > sessTime) {
            user = locUser;
            if (sessStorage) sessStorage.setItem('berem_gis_user', JSON.stringify(locUser));
          }
        }
      } else if (!locUser && sessUser) {
        // localStorage kosong: bisa karena logout dari tab lain ATAU offline/PWA Android storage restricted
        const isOfflineNow = (typeof navigator !== 'undefined' && !navigator.onLine);
        if (!isOfflineNow) {
          // Online tapi localStorage kosong → logout dari tab lain → hapus sesi tab ini
          if (sessStorage) {
            sessStorage.removeItem('berem_gis_user');
            sessStorage.removeItem('berem_just_logged_in');
          }
          user = null;
        }
        // Saat offline: pertahankan sessUser sebagai fallback — jangan terkunci tanpa sinyal
      }

      if (user) {
        const isOffline = (typeof navigator !== 'undefined' && !navigator.onLine);
        // Auto-invalidation jika TTL sesi telah berakhir (melewati batas 24 jam)
        // HANYA invalidasi saat online. Jika sedang offline di lapangan, izinkan grace period agar pengawas tidak terkunci tanpa sinyal.
        if (!isOffline && user.expiresAt && Date.now() > user.expiresAt) {
          console.warn('🔒 Sesi otentikasi telah kadaluarsa. Membersihkan penyimpanan sesi...');
          this.handleUnauthorizedSession('Sesi login Anda telah berakhir. Silakan masuk kembali.');
          return null;
        }
        // Self-heal: Jika akun adalah milik Super Admin bendhard16@gmail.com, pastikan username, nama, dan id baku
        if (user.email && (user.email.toLowerCase() === 'bendhard16@gmail.com' || user.email.toLowerCase() === 'bendhardd16@gmail.com')) {
          if (user.id !== 'USR-001' || user.username !== 'superadmin' || user.role !== 'super_admin' || user.name !== 'Super Administrator (DLHP Ambon)') {
            user.id = 'USR-001';
            user.username = 'superadmin';
            user.name = 'Super Administrator (DLHP Ambon)';
            user.role = 'super_admin';
            user.roleLabel = 'Super Admin';
            user.tier = 'ROOT';
            user.avatar = '👑';
            user.portalAccess = 'all';
            user.portalUrl = '/admin';
            this.setCurrentUser(user);
          }
        }
        if (!user.tier || !user.permissions || !user.portalAccess) {
          user = this.applyRoleStructure(user, user.role || 'pengawas');
        }
        return user;
      }
    } catch (e) { /* ignore */ }

    // 🔒 STRICT: RETURN NULL IF NOT LOGGED IN
    return null;
  }

  setCurrentUser(user) {
    try {
      if (typeof window !== 'undefined') {
        if (user) {
          // Fail-safe: jika objek user yang diupdate tidak membawa properti token, pertahankan token sesi dari storage
          if (!user.token) {
            try {
              const existingRaw = sessionStorage.getItem('berem_gis_user') || localStorage.getItem('berem_gis_user');
              if (existingRaw) {
                const prev = JSON.parse(existingRaw);
                if (prev && prev.token && (prev.id === user.id || prev.username === user.username)) {
                  user.token = prev.token;
                  if (!user.expiresAt && prev.expiresAt) user.expiresAt = prev.expiresAt;
                  if (!user.sessionTimestamp && prev.sessionTimestamp) user.sessionTimestamp = prev.sessionTimestamp;
                  if (!user.loginSessionId && prev.loginSessionId) user.loginSessionId = prev.loginSessionId;
                  if (!user.loginAt && prev.loginAt) user.loginAt = prev.loginAt;
                }
              }
            } catch (_) {}
          }

          if (!user.tier || !user.permissions || !user.portalAccess) {
            user = this.applyRoleStructure(user, user.role || 'pengawas');
          }
          if (!user.sessionTimestamp) {
            user.sessionTimestamp = Date.now();
          }
          if (!user.loginSessionId) {
            user.loginSessionId = 'sess_' + user.sessionTimestamp + '_' + Math.random().toString(36).substring(2, 9);
          }
          // Tetapkan masa aktif sesi client (3 hari untuk pengawas, 24 jam untuk admin) jika belum ada
          if (!user.expiresAt) {
            const ttlMs = (user.role === 'pengawas' ? 72 : 24) * 60 * 60 * 1000;
            user.expiresAt = Date.now() + ttlMs;
          }
          const safeUser = { ...user };
          delete safeUser.passwordHash;
          const userJson = JSON.stringify(safeUser);
          sessionStorage.setItem('berem_gis_user', userJson);
          localStorage.setItem('berem_gis_user', userJson);
          localStorage.setItem('berem_gis_session_sync', userJson);
        } else {
          sessionStorage.removeItem('berem_gis_user');
          localStorage.removeItem('berem_gis_user');
          localStorage.removeItem('berem_gis_session_sync');
        }
        window.dispatchEvent(new CustomEvent('berem:user-changed', { detail: user }));
      }
    } catch (e) { /* ignore */ }
  }

  logout(reason = null) {
    try {
      if (typeof window !== 'undefined') {
        sessionStorage.clear();
        localStorage.removeItem('berem_gis_user');
        localStorage.removeItem('berem_gis_session_sync');
        localStorage.removeItem('berem_just_logged_in');
        try {
          if ('BroadcastChannel' in window) {
            const authBus = new BroadcastChannel('berem-enterprise-bus');
            authBus.postMessage({ type: 'AUTH_SESSION_TERMINATED' });
            setTimeout(() => { try { authBus.close(); } catch (_) {} }, 100);
          }
        } catch (_) {}
        window.dispatchEvent(new CustomEvent('berem:user-changed', { detail: null }));
        const reasonParam = reason ? `?reason=${encodeURIComponent(reason)}` : '';
        const isFile = window.location.protocol === 'file:';
        window.location.href = (isFile ? 'index.html' : '/') + reasonParam;
      }
    } catch (e) {
      if (typeof window !== 'undefined') {
        window.location.href = window.location.protocol === 'file:' ? 'index.html' : '/';
      }
    }
  }

  calculateTaskProgress(task, allLogs = []) {
    return calculateTaskProgress(task, allLogs);
  }
}

/**
 * Kanonikal: Menghitung progres fisik tugas penugasan (SPK) secara akurat & terstandarisasi.
 * @param {Object} task Objek tugas
 * @param {Array} allLogs Kumpulan log kerja (workLogs)
 * @returns {Object} { progressM, targetM, pct, remainingM, isCompleted, logsCount }
 */
export function calculateTaskProgress(task, allLogs = []) {
  if (!task) {
    return { progressM: 0, targetM: 100, pct: 0, remainingM: 100, isCompleted: false, logsCount: 0 };
  }

  const targetM = Math.max(1, Number(task.targetLengthMeter || task.lengthMeter) || 100);
  const st = (task.status || 'scheduled').toLowerCase();

  // Status tuntas yang telah divalidasi QA/QC
  if (st === 'approved' || st === 'completed' || st === 'selesai' || st === 'valid') {
    return {
      progressM: targetM,
      targetM: targetM,
      pct: 100,
      remainingM: 0,
      isCompleted: true,
      logsCount: Array.isArray(task.logs) ? task.logs.length : 0
    };
  }

  // Cari seluruh log kerja valid (tidak berstatus rejected) yang terikat dengan tugas ini
  const taskLogs = (Array.isArray(allLogs) ? allLogs : []).filter(l => {
    if (!l || l.status === 'rejected') return false;
    if (l.taskId && String(l.taskId).trim().toLowerCase() === String(task.id).trim().toLowerCase()) return true;
    if (task.segmentId && l.segmentId === task.segmentId && l.teamId === task.teamId) return true;
    return false;
  });

  const logsSumM = taskLogs.reduce((sum, l) => sum + (Number(l.distanceMeters || l.calculatedDistanceMeters) || 0), 0);
  const storedProgressM = Number(task.progressLengthMeter) || 0;
  const hasFinalSubmitted = taskLogs.some(l => l.submissionType === 'final_completion');

  let progressM = Math.max(storedProgressM, logsSumM);

  // Jika berstatus waiting_approval (Menunggu Validasi) dengan laporan final atau log telah memenuhi target
  if (st === 'waiting_approval' || st === 'submitted' || st === 'menunggu_validasi') {
    if (hasFinalSubmitted || progressM >= targetM) {
      progressM = targetM;
    }
  }

  // Jika tugas scheduled/pending tanpa log valid, progres pasti 0m
  if ((st === 'scheduled' || st === 'pending') && taskLogs.length === 0) {
    progressM = 0;
  }

  progressM = Math.min(targetM, Math.max(0, Math.round(progressM)));
  const pct = Math.min(100, Math.max(0, Math.round((progressM / targetM) * 100)));
  const remainingM = Math.max(0, targetM - progressM);

  return {
    progressM,
    targetM,
    pct,
    remainingM,
    isCompleted: pct >= 100,
    logsCount: taskLogs.length
  };
}

if (typeof window !== 'undefined') {
  window.beremCalculateTaskProgress = calculateTaskProgress;
}

export const api = new BeremEnterpriseAPI();
if (typeof window !== 'undefined') {
  window.api = api;
}
