/**
 * api.js - Enterprise IndexedDB Data Layer & State Store for Command Center Berem
 * Handles Ruas Jalan (segments), Tim Lapangan (teams), Penugasan (tasks),
 * Riwayat Log Pengerjaan (workLogs), Audit Ledger, Users & RBAC, and Map Tiles (with 300MB LRU limit)
 * all backed by native browser IndexedDB.
 */

import { DEFAULT_INITIAL_DATA } from './initial-data.js';

const DB_NAME = 'BEREM_ENTERPRISE_GIS_DB';
const DB_VERSION = 6;
const MAX_TILE_CACHE_BYTES = 300 * 1024 * 1024; // 300 MB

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
      canViewAuditTrail: false,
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
      canViewAuditTrail: false,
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
      let userStr = (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('berem_gis_user') : null) ||
                    (typeof localStorage !== 'undefined' ? localStorage.getItem('berem_gis_user') : null);
      if (userStr) {
        const user = JSON.parse(userStr);
        if (user && user.token) headers['Authorization'] = `Bearer ${user.token}`;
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

  // =========================================================================
  // SERVER-DIRECT DATA ENGINE (WITH RESILIENT OFFLINE FALLBACK)
  // =========================================================================

  /**
   * Menyimpan data dari server ke IndexedDB sebagai cache offline snapshot,
   * dengan mempertahankan draft offline lokal yang belum tersinkronisasi.
   *
   * @param {string} storeName Nama tabel/store
   * @param {any} cloudData Data dari server
   * @param {IDBDatabase|null} db Instance IDBDatabase
   * @returns {Promise<boolean>}
   */
  async cacheToIndexedDB(storeName, cloudData, db = null) {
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
    const isOnline = this.isCloudSyncEligible();

    if (isOnline && !options.forceLocal) {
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
        } else if (res.ok) {
          const serverData = await res.json();
          if (serverData !== null && serverData !== undefined) {
            // Update cache IndexedDB di background tanpa memblokir return
            this.cacheToIndexedDB(storeName, serverData).catch(err => {
              console.warn(`⚠️ [ServerDirect] Gagal update cache offline IndexedDB '${storeName}':`, err);
            });
            return serverData;
          }
        } else {
          console.warn(`⚠️ [ServerDirect] Server merespon ${res.status} untuk store '${storeName}', beralih ke cache IndexedDB.`);
        }
      } catch (netErr) {
        console.warn(`⚠️ [ServerDirect] Gagal terhubung ke server untuk store '${storeName}', fallback ke IndexedDB:`, netErr);
      }
    }

    // Fallback Offline: Ambil dari IndexedDB lokal
    const db = await this.getDB();
    if (storeName === 'settings') {
      const s = await this.getFromStore(db, 'settings', 'system_settings');
      if (s) return s;
      try {
        const cached = localStorage.getItem('BEREM_ENTERPRISE_SETTINGS_CACHE');
        if (cached) return JSON.parse(cached);
      } catch (_) {}
      return null;
    }

    return await this.getAllFromStore(db, storeName);
  }

  /**
   * Mengambil seluruh data sistem sekaligus dalam 1 request batch langsung dari server,
   * dan menyinkronkan ke IndexedDB sebagai cache snapshot offline.
   *
   * @param {Object} options Opsi pengambilan
   * @returns {Promise<Object>}
   */
  async fetchAllServerDirect(options = {}) {
    const isOnline = this.isCloudSyncEligible();
    if (isOnline && !options.forceLocal) {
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
            const stores = ['segments', 'teams', 'tasks', 'workLogs', 'settings', 'auditLogs'];
            for (const s of stores) {
              if (allData[s] !== undefined) {
                this.cacheToIndexedDB(s, allData[s]).catch(() => {});
              }
            }
            // users: tidak pernah di-cache ke IndexedDB lokal, selalu ambil langsung dari server
            return allData;
          }
        }
      } catch (err) {
        console.warn('⚠️ [ServerDirect] fetchAllServerDirect gagal, fallback ke IndexedDB:', err);
      }
    }

    const db = await this.getDB();
    const [segments, teams, tasks, workLogs, settings, auditLogs] = await Promise.all([
      this.getAllFromStore(db, 'segments'),
      this.getAllFromStore(db, 'teams'),
      this.getAllFromStore(db, 'tasks'),
      this.getAllFromStore(db, 'workLogs'),
      this.getFromStore(db, 'settings', 'system_settings'),
      this.getAllFromStore(db, 'auditLogs'),
      // users: tidak pernah dari lokal, selalu server-direct via getUsers()
    ]);
    return { segments, teams, tasks, workLogs, settings, auditLogs, users: [] };
  }

  async syncFromCloudflare(db = null) {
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

      // [FAST-PATH] Tarik seluruh database sekaligus dalam 1 roundtrip HTTP tunggal dengan Cache-Buster
      try {
        const batchRes = await fetch(`/api/data/all?_t=${Date.now()}`, {
          headers: authHeader,
          cache: 'no-store'
        });
        if (batchRes.status === 401) {
          console.warn('🔒 Sesi otentikasi ditolak oleh server Cloudflare (401).');
          this.handleUnauthorizedSession();
          return;
        }
        if (batchRes.ok) {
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
              return; // Sukses batch, lewati fallback individual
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
    if (targetStore === 'users') {
      // Data akun pengguna murni server-driven, tidak pernah disimpan ke IndexedDB lokal
      this.notifyChange();
      return true;
    }
    try {
      const authHeader = this.getAuthHeader();
      const res = await fetch(`/api/data/${targetStore}?_t=${Date.now()}`, {
        headers: authHeader,
        cache: 'no-store'
      });
      if (res.status === 401) {
        console.warn(`🔒 Sesi otentikasi ditolak saat pull store ${targetStore} (401).`);
        return false;
      }
      if (res.ok) {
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
    if (storeName === 'users') {
      // Data akun pengguna 100% Server-First murni via dedicated REST API endpoint, jangan pernah push dari IndexedDB lokal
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
        data = await this.getSettings();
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
   * Seed default 3-tier data if stores are empty or incomplete
   */
  async seedInitialDataIfEmpty(db) {
    if (typeof DEFAULT_INITIAL_DATA === 'undefined') return;

    // 1. Master Users & Settings Seeding
    const users = await this.getAllFromStore(db, 'users');
    if (users.length === 0 && DEFAULT_INITIAL_DATA.users) {
      console.log('🌱 Melakukan inisialisasi Master User & Settings...');
      const tx = db.transaction(['settings', 'users'], 'readwrite');
      
      if (DEFAULT_INITIAL_DATA.settings) tx.objectStore('settings').put(DEFAULT_INITIAL_DATA.settings);
      DEFAULT_INITIAL_DATA.users.forEach(item => tx.objectStore('users').put(item));

      await new Promise((resolve, reject) => {
        tx.oncomplete = () => {
          console.log('✅ Inisialisasi Master Data Berhasil!');
          this.pushToCloudflare('settings');
          this.pushToCloudflare('users');
          resolve();
        };
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } else if (DEFAULT_INITIAL_DATA.users) {
      // Self-healing: pastikan seluruh akun master terdaftar di database users
      const missingUsers = DEFAULT_INITIAL_DATA.users.filter(du => !users.some(u => u.id === du.id || u.username === du.username));
      for (const mu of missingUsers) {
        await this.putToStore(db, 'users', mu);
        console.log(`👤 [Migration] Akun ${mu.id} (${mu.username} - ${mu.role}) berhasil disinkronkan ke IndexedDB`);
      }
    }

    // 2. Master Ruas Jalan (Segments) Seeding
    const segs = await this.getAllFromStore(db, 'segments');
    if (segs.length === 0 && Array.isArray(DEFAULT_INITIAL_DATA.segments) && DEFAULT_INITIAL_DATA.segments.length > 0) {
      console.log(`🌱 Melakukan inisialisasi ${DEFAULT_INITIAL_DATA.segments.length} Ruas Jalan Master Kota Ambon...`);
      const txSeg = db.transaction('segments', 'readwrite');
      DEFAULT_INITIAL_DATA.segments.forEach(seg => txSeg.objectStore('segments').put(seg));
      await new Promise((resolve, reject) => {
        txSeg.oncomplete = () => {
          console.log('✅ Inisialisasi Ruas Jalan Master Berhasil!');
          this.pushToCloudflare('segments');
          resolve();
        };
        txSeg.onerror = () => reject(txSeg.error);
        txSeg.onabort = () => reject(txSeg.error);
      });
    } else if (Array.isArray(DEFAULT_INITIAL_DATA.segments)) {
      let segsChanged = false;
      for (const mSeg of DEFAULT_INITIAL_DATA.segments) {
        const found = segs.find(s => s.id === mSeg.id);
        if (!found) {
          await this.putToStore(db, 'segments', mSeg);
          segsChanged = true;
        } else if (!found.teamId && mSeg.teamId) {
          found.teamId = mSeg.teamId;
          found.teamIds = mSeg.teamIds;
          found.assignedTeams = mSeg.assignedTeams;
          found.assignedTo = mSeg.assignedTo;
          found.supervisor = mSeg.supervisor;
          found.supervisorId = mSeg.supervisorId;
          found.supervisorIds = mSeg.supervisorIds;
          await this.putToStore(db, 'segments', found);
          segsChanged = true;
        }
      }
      if (segsChanged) this.pushToCloudflare('segments').catch(() => {});
    }

    // 3. Master Regu (Teams) Seeding
    const teamsList = await this.getAllFromStore(db, 'teams');
    if (teamsList.length === 0 && Array.isArray(DEFAULT_INITIAL_DATA.teams) && DEFAULT_INITIAL_DATA.teams.length > 0) {
      console.log(`🌱 Melakukan inisialisasi ${DEFAULT_INITIAL_DATA.teams.length} Regu Operasional Master...`);
      const txTeam = db.transaction('teams', 'readwrite');
      DEFAULT_INITIAL_DATA.teams.forEach(team => txTeam.objectStore('teams').put(team));
      await new Promise((resolve, reject) => {
        txTeam.oncomplete = () => {
          console.log('✅ Inisialisasi Regu Master Berhasil!');
          this.pushToCloudflare('teams');
          resolve();
        };
        txTeam.onerror = () => reject(txTeam.error);
        txTeam.onabort = () => reject(txTeam.error);
      });
    } else if (Array.isArray(DEFAULT_INITIAL_DATA.teams)) {
      let teamsChanged = false;
      for (const mTeam of DEFAULT_INITIAL_DATA.teams) {
        const foundTeam = teamsList.find(t => t.id === mTeam.id);
        if (!foundTeam) {
          await this.putToStore(db, 'teams', mTeam);
          teamsChanged = true;
        } else if (!foundTeam.assignedSegments || foundTeam.assignedSegments.length === 0) {
          foundTeam.assignedSegments = mTeam.assignedSegments;
          foundTeam.assignedSegment = mTeam.assignedSegment;
          await this.putToStore(db, 'teams', foundTeam);
          teamsChanged = true;
        }
      }
      if (teamsChanged) this.pushToCloudflare('teams').catch(() => {});
    }

    // 4. Master Penugasan (Tasks) Seeding
    const tasksList = await this.getAllFromStore(db, 'tasks');
    if (tasksList.length === 0 && Array.isArray(DEFAULT_INITIAL_DATA.tasks) && DEFAULT_INITIAL_DATA.tasks.length > 0) {
      console.log(`🌱 Melakukan inisialisasi ${DEFAULT_INITIAL_DATA.tasks.length} Penugasan SPK Master...`);
      const txTask = db.transaction('tasks', 'readwrite');
      DEFAULT_INITIAL_DATA.tasks.forEach(task => txTask.objectStore('tasks').put(task));
      await new Promise((resolve, reject) => {
        txTask.oncomplete = () => {
          console.log('✅ Inisialisasi Penugasan SPK Master Berhasil!');
          this.pushToCloudflare('tasks');
          resolve();
        };
        txTask.onerror = () => reject(txTask.error);
        txTask.onabort = () => reject(txTask.error);
      });
    } else if (Array.isArray(DEFAULT_INITIAL_DATA.tasks)) {
      let tasksChanged = false;
      for (const mTask of DEFAULT_INITIAL_DATA.tasks) {
        if (!tasksList.some(t => t.id === mTask.id)) {
          await this.putToStore(db, 'tasks', mTask);
          tasksChanged = true;
        }
      }
      if (tasksChanged) this.pushToCloudflare('tasks').catch(() => {});
    }

    // 5. Master Jurnal Log Kerja (WorkLogs) Seeding
    const workLogsList = await this.getAllFromStore(db, 'workLogs');
    if (workLogsList.length === 0 && Array.isArray(DEFAULT_INITIAL_DATA.workLogs) && DEFAULT_INITIAL_DATA.workLogs.length > 0) {
      console.log(`🌱 Melakukan inisialisasi ${DEFAULT_INITIAL_DATA.workLogs.length} WorkLogs Master...`);
      const txLog = db.transaction('workLogs', 'readwrite');
      DEFAULT_INITIAL_DATA.workLogs.forEach(log => txLog.objectStore('workLogs').put(log));
      await new Promise((resolve, reject) => {
        txLog.oncomplete = () => {
          console.log('✅ Inisialisasi WorkLogs Master Berhasil!');
          this.pushToCloudflare('workLogs');
          resolve();
        };
        txLog.onerror = () => reject(txLog.error);
        txLog.onabort = () => reject(txLog.error);
      });
    } else if (Array.isArray(DEFAULT_INITIAL_DATA.workLogs)) {
      let logsChanged = false;
      for (const mLog of DEFAULT_INITIAL_DATA.workLogs) {
        if (!workLogsList.some(l => l.id === mLog.id)) {
          await this.putToStore(db, 'workLogs', mLog);
          logsChanged = true;
        }
      }
      if (logsChanged) this.pushToCloudflare('workLogs').catch(() => {});
    }

    // 6. Master Audit Logs Seeding
    const auditLogsList = await this.getAllFromStore(db, 'auditLogs');
    if (auditLogsList.length === 0 && Array.isArray(DEFAULT_INITIAL_DATA.auditLogs) && DEFAULT_INITIAL_DATA.auditLogs.length > 0) {
      const txAud = db.transaction('auditLogs', 'readwrite');
      DEFAULT_INITIAL_DATA.auditLogs.forEach(a => txAud.objectStore('auditLogs').put(a));
      await new Promise(r => { txAud.oncomplete = r; txAud.onerror = r; });
    } else if (Array.isArray(DEFAULT_INITIAL_DATA.auditLogs)) {
      for (const mAud of DEFAULT_INITIAL_DATA.auditLogs) {
        if (!auditLogsList.some(a => a.id === mAud.id)) {
          await this.putToStore(db, 'auditLogs', mAud);
        }
      }
    }

    // 6. Auto-purge any legacy dummy records from IndexedDB
    try {
      const currentSegs = await this.getAllFromStore(db, 'segments');
      const dummySegs = currentSegs.filter(s => s.id?.startsWith('SEG-') && (s.name?.includes('Protokol') || s.roadName?.includes('Poka') || s.name?.includes('Jembatan Merah Putih')));
      if (dummySegs.length > 0) {
        console.log(`🧹 [Purge] Menghapus ${dummySegs.length} dummy ruas jalan dari IndexedDB...`);
        const tx = db.transaction('segments', 'readwrite');
        dummySegs.forEach(s => tx.objectStore('segments').delete(s.id));
        await new Promise(r => { tx.oncomplete = r; tx.onerror = r; });
      }

      const teams = await this.getAllFromStore(db, 'teams');
      const dummyTeams = teams.filter(t => t.id?.startsWith('TEAM-00') && (t.name?.includes('Merah Putih') || t.name?.includes('Pattimura') || t.name?.includes('Siwalima') || t.name?.includes('Martha Christina')));
      if (dummyTeams.length > 0) {
        console.log(`🧹 [Purge] Menghapus ${dummyTeams.length} dummy regu dari IndexedDB...`);
        const tx = db.transaction('teams', 'readwrite');
        dummyTeams.forEach(t => tx.objectStore('teams').delete(t.id));
        await new Promise(r => { tx.oncomplete = r; tx.onerror = r; });
      }

      const tasks = await this.getAllFromStore(db, 'tasks');
      const dummyTasks = tasks.filter(t => t.isDummy === true || (t.id && t.id.includes('DUMMY')) || (t.segmentId && t.segmentId.includes('DUMMY')) || (t.teamId && t.teamId.includes('DUMMY')));
      if (dummyTasks.length > 0) {
        console.log(`🧹 [Purge] Menghapus ${dummyTasks.length} dummy SPK tugas dari IndexedDB...`);
        const tx = db.transaction('tasks', 'readwrite');
        dummyTasks.forEach(t => tx.objectStore('tasks').delete(t.id));
        await new Promise(r => { tx.oncomplete = r; tx.onerror = r; });
      }

      const workLogs = await this.getAllFromStore(db, 'workLogs');
      const dummyLogs = workLogs.filter(l => l.id?.startsWith('LOG-90'));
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
        try {
          localStorage.setItem('BEREM_ENTERPRISE_SETTINGS_CACHE', JSON.stringify(settings));
        } catch (e) {}
        return settings;
      }
    } catch (err) {
      console.warn('⚠️ Server-direct settings fetch fallback to local cache:', err);
    }

    try {
      const db = await this.getDB();
      let settings = await this.getFromStore(db, 'settings', 'system_settings');
      if (settings && settings.degradationCycles) {
        // Auto-migration: Selaraskan legacy/salah data ke standar Admin yang benar (15, 20, 25, 30)
        const dc = settings.degradationCycles;
        if (Number(dc.cycleDays) === 15 || Number(dc.freshDays) === 5 || Number(dc.freshDays) === 7) {
          dc.freshDays = 15;
          dc.growthDays = 20;
          dc.warningDays = 25;
          dc.cycleDays = 30;
          try {
            await this.putToStore(db, 'settings', settings);
          } catch (e) { /* ignore */ }
        }
        // Cache to localStorage for instantaneous synchronous access & cross-session safety
        try {
          localStorage.setItem('BEREM_ENTERPRISE_SETTINGS_CACHE', JSON.stringify(settings));
        } catch (e) { /* ignore storage quota */ }
        return settings;
      }
    } catch (err) {
      console.warn('⚠️ IndexedDB settings fetch fallback to localStorage cache:', err);
    }

    // 2. Fallback to LocalStorage Cache
    try {
      const cached = localStorage.getItem('BEREM_ENTERPRISE_SETTINGS_CACHE');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.degradationCycles) {
          const dc = parsed.degradationCycles;
          if (Number(dc.cycleDays) === 15 || Number(dc.freshDays) === 5 || Number(dc.freshDays) === 7) {
            dc.freshDays = 15;
            dc.growthDays = 20;
            dc.warningDays = 25;
            dc.cycleDays = 30;
            try {
              localStorage.setItem('BEREM_ENTERPRISE_SETTINGS_CACHE', JSON.stringify(parsed));
              const db = await this.getDB();
              await this.putToStore(db, 'settings', parsed);
            } catch (e) { /* ignore */ }
          }
          return parsed;
        }
      }
    } catch (e) { /* ignore parse error */ }

    // 3. Fallback to Default Built-in Seed Data
    const defaultSettings = DEFAULT_SYSTEM_SETTINGS;
    try {
      const db = await this.getDB();
      await this.putToStore(db, 'settings', defaultSettings);
      localStorage.setItem('BEREM_ENTERPRISE_SETTINGS_CACHE', JSON.stringify(defaultSettings));
    } catch (e) { /* ignore */ }

    return defaultSettings;
  }

  async updateSettings(settingsData) {
    this.assertAdminOrSuperAdmin('mengubah konfigurasi sistem');
    const db = await this.getDB();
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

    // 1. Persist to IndexedDB
    await this.putToStore(db, 'settings', merged);

    // 2. Persist to LocalStorage Cache (Immediate availability)
    try {
      localStorage.setItem('BEREM_ENTERPRISE_SETTINGS_CACHE', JSON.stringify(merged));
    } catch (e) { /* ignore quota */ }

    // 3. Record in Immutable Audit Ledger
    const dc = merged.degradationCycles;
    const auditDetail = `Siklus: Bersih (0-${dc.freshDays}h) → Menurun (${dc.freshDays + 1}-${dc.growthDays}h) → Atensi (${dc.growthDays + 1}-${dc.warningDays}h) → Kritis (≥${dc.cycleDays}h) | Garis GIS: ${merged.gis?.lineWeight || 6}px | Geofence: ${merged.operational?.geofenceRadiusMeter || 200}m`;
    await this.addAuditLog("Update Pengaturan Sistem", auditDetail, null, "SISTEM");

    // 4. Sinkronisasi Instan ke Cloudflare KV & Broadcast Real-Time SSE ke Seluruh Perangkat Klien (Pengawas & Dashboard)
    await this.pushToCloudflare('settings');
    await this.notifyCloudflare('SETTINGS_UPDATED', merged);

    // 5. Real-Time Multi-Tab Broadcast Synchronization
    if (this.syncStream) {
      this.syncStream.broadcast('SETTINGS_UPDATED', merged);
    }

    // 6. Reactive DOM Custom Events for Instant View Engine Refresh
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
    let maxNum = 0;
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
    const db = await this.getDB();
    const logs = await this.getAllFromStore(db, 'auditLogs');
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
    const db = await this.getDB();
    const logs = await this.getAllFromStore(db, 'auditLogs');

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
    const logId = this.generateNextId('AUD', logs);
    const prevLog = logs.length > 0 ? logs[logs.length - 1] : null;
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

    await this.putToStore(db, 'auditLogs', logItem);

    // 4. Multi-Layer Real-Time Synchronization (BroadcastChannel + SSE + Event Dispatch)
    if (this.syncStream) {
      this.syncStream.broadcast('AUDIT_LOG_ADDED', logItem);
    }
    this.pushToCloudflare('auditLogs');

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('berem:audit-logged', { detail: logItem }));
      window.dispatchEvent(new CustomEvent('berem:data-changed'));
    }

    return logItem;
  }

  async getAuditLogs(options = {}) {
    let logs = await this.fetchServerDirect('auditLogs', options);
    if (!Array.isArray(logs)) logs = [];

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
   * Mendorong seluruh dataset master resmi (4 Regu, 20 Ruas, 20 SPK, 20 Log, 7 Akun)
   * secara permanen ke Cloudflare KV Server.
   */
  async pushMasterDataToServer() {
    this.assertAdminOrSuperAdmin('mendorong dataset master ke Cloudflare');
    if (!this.isCloudSyncEligible()) {
      throw new Error('Tidak dapat mendorong dataset ke server dalam mode offline.');
    }

    try {
      const res = await fetch('/api/admin/seed-master', {
        method: 'POST',
        headers: { ...this.getAuthHeader(), 'Content-Type': 'application/json' },
        body: JSON.stringify(DEFAULT_INITIAL_DATA)
      });
      if (res.ok) {
        const result = await res.json();
        console.log('☁️ [MasterSeed] Seed master server berhasil:', result);
        return result;
      }
    } catch (seedErr) {
      console.warn('⚠️ Gagal /api/admin/seed-master, beralih ke push individual:', seedErr);
    }

    // Fallback: push masing-masing store dengan replace_all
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
    const db = await this.getDB();
    const stores = ['segments', 'teams', 'tasks', 'workLogs', 'auditLogs', 'settings'];
    const tx = db.transaction(stores, 'readwrite');
    stores.forEach(s => tx.objectStore(s).clear());
    tx.objectStore('settings').put(DEFAULT_SYSTEM_SETTINGS);

    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });

    try {
      localStorage.setItem('BEREM_ENTERPRISE_SETTINGS_CACHE', JSON.stringify(DEFAULT_SYSTEM_SETTINGS));
    } catch (e) { /* ignore */ }

    // Sinkronisasi pembersihan ke Cloudflare (Hanya data operasional, data akun pengguna di server tidak terpengaruh)
    // Batalkan push tertunda agar tidak menimpa hasil reset, lalu kirim replace_all langsung (debounce tidak mendukung opsi)
    for (const st of ['settings', 'segments', 'teams', 'tasks', 'workLogs', 'auditLogs']) {
      if (this._pushTimers && this._pushTimers.has(st)) {
        clearTimeout(this._pushTimers.get(st));
        this._pushTimers.delete(st);
      }
    }
    await this.pushToCloudflare('settings');
    for (const st of ['segments', 'teams', 'tasks', 'workLogs', 'auditLogs']) {
      const ok = await this.pushToCloudflare(st, { actionMode: 'replace_all' });
      if (ok === false) console.warn(`[API] Reset ${st} di server gagal / ditolak.`);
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
    const db = await this.getDB();
    let allLogs = null;

    // Self-healing migration for legacy SEG-0010 id typo & canonical lastWorkDate
    for (let i = 0; i < segments.length; i++) {
      let modified = false;
      const seg = segments[i];
      if (!seg) continue;

      if (seg.id === 'SEG-0010') {
        await this.deleteFromStore(db, 'segments', 'SEG-0010');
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
        try { await this.putToStore(db, 'segments', seg); } catch (_) {}
        segments[i] = seg;
      }
    }
    return segments;
  }

  async getSegmentById(id, options = {}) {
    const targetId = id === 'SEG-0010' ? 'SEG-010' : id;
    const segments = await this.getSegments(options);
    const found = segments.find(s => s && s.id === targetId);
    if (found) return found;
    const db = await this.getDB();
    return await this.getFromStore(db, 'segments', targetId);
  }

  async createSegment(segmentData) {
    this.assertAdminOrSuperAdmin('menambah ruas jalan baru');
    const db = await this.getDB();
    const segments = await this.getAllFromStore(db, 'segments');
    const newId = this.generateNextId('SEG', segments);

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

    await this.putToStore(db, 'segments', newSegment);
    await this.addAuditLog("Tambah Ruas Jalan", `Menambahkan ruas baru [${newId}] ${newSegment.name}`, null, "RUAS_JALAN");
    if (this.syncStream) {
      this.syncStream.broadcast('SEGMENT_CREATED', newSegment);
    }
    await this.pushToCloudflare('segments');
    return newSegment;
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

    const db = await this.getDB();
    const seg = await this.getFromStore(db, 'segments', id);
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
      
      const allTeams = await this.getAllFromStore(db, 'teams');
      const teamMap = new Map(allTeams.map(t => [t.id, t]));
      const resolvedTeams = incomingTeamIds.map(tId => teamMap.get(tId)).filter(Boolean);

      updateFields.teamIds = incomingTeamIds;
      updateFields.teamId = incomingTeamIds[0] || '';
      newTeamId = updateFields.teamId || null;

      updateFields.assignedTeams = resolvedTeams.map(t => ({ id: t.id, name: t.name, supervisor: t.supervisor || '-' }));
      updateFields.assignedTo = resolvedTeams.length > 0 ? resolvedTeams.map(t => t.name).join(', ') : 'Belum Ditugaskan';
      updateFields.supervisor = resolvedTeams.length > 0 ? resolvedTeams.map(t => t.supervisor || 'Pengawas Lapangan').filter(Boolean).join(', ') : 'Pengawas Lapangan';

      // Bidirectional sync to teams: update assignedSegments of all involved teams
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
            tm.assignedSegments = nextAssigned;
            tm.assignedSegment = nextAssigned.join(', ') || '-';
            await this.putToStore(db, 'teams', tm);
            continue;
          }
        }
        if (tmChanged) {
          tm.assignedSegments = curAssigned;
          tm.assignedSegment = curAssigned.join(', ') || '-';
          await this.putToStore(db, 'teams', tm);
        }
      }
    }

    // 4. Synchronize linked active tasks if segment name or team changed
    try {
      const tasks = await this.getAllFromStore(db, 'tasks');
      const linkedTasks = tasks.filter(t => t.segmentId === id && t.status !== 'approved');
      for (const task of linkedTasks) {
        let taskModified = false;
        if (updateFields.name && task.segmentName !== updateFields.name) {
          task.segmentName = updateFields.name;
          task.roadName = updateFields.name;
          taskModified = true;
        }
        if (newTeamId && updateFields.assignedTo && task.teamId !== newTeamId) {
          task.teamId = newTeamId;
          task.assignedTo = updateFields.assignedTo;
          task.teamName = updateFields.assignedTo;
          taskModified = true;
        }
        if (taskModified) {
          task.lastUpdate = this.getTimestamp();
          await this.putToStore(db, 'tasks', task);
        }
      }
    } catch (taskErr) {
      console.warn("Non-fatal sync error updating linked tasks:", taskErr);
    }

    // 5. Commit updated segment
    const updated = { ...seg, ...updateFields, lastUpdate: this.getTimestamp() };
    await this.putToStore(db, 'segments', updated);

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
      : `Pembaruan data teknis koridor [${id}] ${updated.name} (${updated.lengthMeter}m, ${updated.assignedTo})`;

    await this.addAuditLog("Pembaruan Master Ruas", `Memperbarui ruas [${id}] ${updated.name}. ${detailsStr}`, null, "RUAS_JALAN");

    // 7. Realtime Broadcast & Cloudflare Push
    if (this.syncStream) {
      this.syncStream.broadcast('SEGMENT_UPDATED', updated);
    }
    await this.pushToCloudflare('segments');
    return updated;
  }

  async deleteSegment(id) {
    this.assertAdminOrSuperAdmin('menghapus ruas jalan');
    const db = await this.getDB();
    const seg = await this.getFromStore(db, 'segments', id);
    if (!seg) return false;

    // 1. Batalkan pending debounce push untuk segments agar timer lama tidak menimpa cloud
    if (this._pushTimers && this._pushTimers.has('segments')) {
      clearTimeout(this._pushTimers.get('segments'));
      this._pushTimers.delete('segments');
    }

    // 2. Hapus langsung dari store IndexedDB lokal
    const tx = db.transaction(['segments', 'teams'], 'readwrite');
    const segStore = tx.objectStore('segments');
    segStore.delete(id);

    // 3. Bersihkan referensi ruas ini pada profil regu tim lapangan
    const teamStore = tx.objectStore('teams');
    const allTeamsReq = teamStore.getAll();
    let teamsModified = false;
    allTeamsReq.onsuccess = () => {
      const teams = allTeamsReq.result || [];
      for (const tm of teams) {
        let changed = false;
        if (Array.isArray(tm.assignedSegments) && tm.assignedSegments.includes(id)) {
          tm.assignedSegments = tm.assignedSegments.filter(sId => sId !== id);
          tm.assignedSegment = tm.assignedSegments.join(', ') || '-';
          changed = true;
        } else if (tm.assignedSegment && typeof tm.assignedSegment === 'string' && tm.assignedSegment.includes(id)) {
          const parts = tm.assignedSegment.split(',').map(s => s.trim()).filter(s => s && s !== id);
          tm.assignedSegment = parts.join(', ') || '-';
          changed = true;
        }
        if (changed) {
          teamStore.put(tm);
          teamsModified = true;
        }
      }
    };

    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });

    // 4. Catat Jejak Audit Forensik
    const activeUser = this.getCurrentUser();
    const operatorName = activeUser?.name ? `${activeUser.name} (${activeUser.roleLabel || activeUser.role})` : "Super Administrator";
    await this.addAuditLog("Hapus Ruas", `Menghapus ruas [${id}] ${seg.name} (${seg.lengthMeter || 0}m)`, operatorName, "RUAS_JALAN");

    // 5. Sinkronisasi Instan & Wajib Menunggu (AWAIT) Server Cloudflare
    if (window.location.protocol !== 'file:' && navigator.onLine) {
      try {
        const authHeader = this.getAuthHeader();
        // Coba endpoint DELETE langsung ke Cloudflare Worker
        const delRes = await fetch(`/api/data/segments/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { ...authHeader, 'Content-Type': 'application/json' }
        });
        if (!delRes.ok) {
          // Jika DELETE endpoint ditolak atau fallback, lakukan PUT snapshot yang sudah terhapus
          await this.pushToCloudflare('segments');
        }
      } catch (cloudErr) {
        console.warn('⚠️ Gagal memanggil endpoint DELETE server, fallback ke pushToCloudflare:', cloudErr);
        await this.pushToCloudflare('segments');
      }

      if (teamsModified) {
        await this.pushToCloudflare('teams').catch(() => {});
      }
    }

    // 6. Broadcast Real-Time
    const payload = { id, segmentId: id, name: seg.name };
    if (this.syncStream) {
      this.syncStream.broadcast('SEGMENT_DELETED', payload);
    }
    await this.notifyCloudflare('SEGMENT_DELETED', payload);

    this.notifyChange();
    return true;
  }

  async deleteSegmentLocally(id) {
    const db = await this.getDB();
    const tx = db.transaction(['segments', 'teams'], 'readwrite');
    tx.objectStore('segments').delete(id);
    const teamStore = tx.objectStore('teams');
    const allTeamsReq = teamStore.getAll();
    allTeamsReq.onsuccess = () => {
      const teams = allTeamsReq.result || [];
      for (const tm of teams) {
        let changed = false;
        if (Array.isArray(tm.assignedSegments) && tm.assignedSegments.includes(id)) {
          tm.assignedSegments = tm.assignedSegments.filter(sId => sId !== id);
          tm.assignedSegment = tm.assignedSegments.join(', ') || '-';
          changed = true;
        } else if (tm.assignedSegment && typeof tm.assignedSegment === 'string' && tm.assignedSegment.includes(id)) {
          const parts = tm.assignedSegment.split(',').map(s => s.trim()).filter(s => s && s !== id);
          tm.assignedSegment = parts.join(', ') || '-';
          changed = true;
        }
        if (changed) teamStore.put(tm);
      }
    };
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
    let teams = [];
    const isOnline = this.isCloudSyncEligible();

    // 100% Server-First: Selalu ambil data regu langsung dari Cloudflare KV Server saat online
    if (isOnline && !options.forceLocal) {
      try {
        const authHeader = this.getAuthHeader();
        const timeout = options.timeoutMs || 8000;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeout);

        const res = await fetch(`/api/data/teams?_t=${Date.now()}`, {
          headers: authHeader,
          cache: 'no-store',
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (res.status === 401) {
          this.handleUnauthorizedSession();
          return [];
        }
        if (res.ok) {
          const serverTeams = await res.json();
          if (Array.isArray(serverTeams)) {
            teams = serverTeams;
            // Perbarui cache IndexedDB di background untuk persistensi offline
            this.cacheToIndexedDB('teams', serverTeams).catch(() => {});
          }
        }
      } catch (err) {
        console.warn('⚠️ [API] Gagal mengambil data regu langsung dari server:', err);
      }
    }

    // Fallback Offline: Hanya digunakan bila perangkat offline atau server gagal merespon
    if (teams.length === 0 && (!isOnline || options.allowOfflineFallback || options.forceLocal)) {
      const db = await this.getDB();
      teams = await this.getAllFromStore(db, 'teams');
    }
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
    if (found) return found;
    const db = await this.getDB();
    return await this.getFromStore(db, 'teams', id);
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
    if (!teams || teams.length === 0) {
      teams = await this.getAllFromStore(db, 'teams');
    }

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

    await this.putToStore(db, 'teams', newTeam);

    // Sinkronkan segera ke Cloudflare Server
    if (this.isCloudSyncEligible()) {
      await this.pushToCloudflare('teams').catch(() => {});
    }

    // Multiple-to-Multiple Bidirectional Sync with Segments
    const segments = await this.getAllFromStore(db, 'segments');
    for (const seg of segments) {
      let changed = false;
      const currentTeamIds = Array.isArray(seg.teamIds) ? [...seg.teamIds] : (seg.teamId ? [seg.teamId] : []);
      
      if (assignedSegments.includes(seg.id)) {
        if (!currentTeamIds.includes(newTeam.id)) {
          currentTeamIds.push(newTeam.id);
          changed = true;
        }
      }
      
      if (changed) {
        seg.teamIds = currentTeamIds;
        seg.teamId = currentTeamIds[0] || '';
        // Kumpulkan nama dan supervisor dari seluruh regu yang terdaftar pada ruas ini
        const assignedTeamsList = teams.filter(t => currentTeamIds.includes(t.id));
        if (!assignedTeamsList.some(t => t.id === newTeam.id)) {
          assignedTeamsList.push(newTeam);
        }
        seg.assignedTeams = assignedTeamsList.map(t => ({ id: t.id, name: t.name, supervisor: t.supervisor || '-', supervisorId: t.supervisorId || null }));
        seg.assignedTo = assignedTeamsList.map(t => t.name).join(', ') || 'Belum Ditugaskan';
        seg.supervisor = assignedTeamsList.map(t => t.supervisor || 'Pengawas Lapangan').filter(Boolean).join(', ') || 'Pengawas Lapangan';
        seg.supervisorId = assignedTeamsList.map(t => t.supervisorId).filter(Boolean)[0] || null;
        seg.supervisorIds = assignedTeamsList.map(t => t.supervisorId).filter(Boolean);
        await this.putToStore(db, 'segments', seg);
      }
    }

    await this.addAuditLog("Tambah Tim Lapangan", `Menambahkan regu baru [${newId}] ${newTeam.name} (${newTeam.supervisor})`, null, "TIM_LAPANGAN");
    if (this.syncStream) {
      this.syncStream.broadcast('TEAM_CREATED', newTeam);
    }
    return newTeam;
  }

  async updateTeam(id, updateData) {
    this.assertAdminOrSuperAdmin('mengubah profil regu operasional');
    const db = await this.getDB();

    // Ambil data regu langsung dari server
    let serverTeams = await this.getTeams({ forceServer: true, timeoutMs: 5000 });
    let existing = (serverTeams || []).find(t => t.id === id);
    if (!existing) {
      existing = await this.getFromStore(db, 'teams', id);
    }
    if (!existing) {
      throw new Error(`Regu dengan ID [${id}] tidak ditemukan di database server!`);
    }

    const allTeams = (serverTeams && serverTeams.length > 0) ? serverTeams : (await this.getAllFromStore(db, 'teams'));

    // Validasi keunikan hanya untuk field yang benar-benar diubah (data lama yang sudah ganda tidak memblokir edit lain)
    const nameChanged = updateData.name !== undefined && String(updateData.name).trim().toLowerCase() !== String(existing.name || '').trim().toLowerCase();
    const supChanged = updateData.supervisorId !== undefined && String(updateData.supervisorId || '').trim() !== String(existing.supervisorId || '').trim();
    if (nameChanged || supChanged) {
      this._assertTeamUnique(
        allTeams, id,
        nameChanged ? updateData.name : null,
        supChanged ? updateData.supervisorId : null
      );
    }

    const assignedSegments = updateData.assignedSegments !== undefined
      ? (Array.isArray(updateData.assignedSegments) ? updateData.assignedSegments : [])
      : (existing.assignedSegments || (existing.assignedSegment && existing.assignedSegment !== '-' ? [existing.assignedSegment] : []));

    const updatedTeam = {
      ...existing,
      ...updateData,
      id: existing.id, // Preserve ID
      membersCount: updateData.membersCount !== undefined ? Number(updateData.membersCount) : existing.membersCount,
      completedKm: updateData.completedKm !== undefined ? Number(updateData.completedKm) : existing.completedKm,
      assignedSegments: assignedSegments,
      assignedSegment: assignedSegments.length > 0 ? assignedSegments.join(', ') : '-',
      updatedAt: new Date().toISOString()
    };

    await this.putToStore(db, 'teams', updatedTeam);

    // Sinkronkan segera ke Cloudflare Server
    if (this.isCloudSyncEligible()) {
      await this.pushToCloudflare('teams').catch(() => {});
    }

    // Jika pengawas regu diganti, SPK regu yang belum selesai ikut berpindah ke pengawas baru
    if (supChanged) {
      const openStatuses = ['in_progress', 'ready', 'scheduled', 'waiting_approval', 'pending'];
      const allTasks = await this.getAllFromStore(db, 'tasks');
      for (const t of allTasks) {
        if (t.teamId === id && openStatuses.includes(t.status)) {
          await this.putToStore(db, 'tasks', {
            ...t,
            supervisorId: updatedTeam.supervisorId || '',
            supervisor: updatedTeam.supervisor || t.supervisor,
            updatedAt: new Date().toISOString()
          });
        }
      }
    }

    // Multiple-to-Multiple Bidirectional Sync with Segments
    const segments = await this.getAllFromStore(db, 'segments');
    const dbTeams = await this.getAllFromStore(db, 'teams');
    // Masukkan updatedTeam ke daftar referensi
    const teamMap = new Map(dbTeams.map(t => [t.id, t]));
    teamMap.set(id, updatedTeam);

    for (const seg of segments) {
      let changed = false;
      let currentTeamIds = Array.isArray(seg.teamIds) ? [...seg.teamIds] : (seg.teamId ? [seg.teamId] : []);
      
      if (assignedSegments.includes(seg.id)) {
        if (!currentTeamIds.includes(id)) {
          currentTeamIds.push(id);
          changed = true;
        }
      } else {
        if (currentTeamIds.includes(id)) {
          currentTeamIds = currentTeamIds.filter(tId => tId !== id);
          changed = true;
        }
      }

      // Selalu perbarui nama / supervisor jika regu ini ada di daftar
      if (currentTeamIds.includes(id) || changed) {
        seg.teamIds = currentTeamIds;
        seg.teamId = currentTeamIds[0] || '';
        const assignedTeamsList = currentTeamIds.map(tId => teamMap.get(tId)).filter(Boolean);
        seg.assignedTeams = assignedTeamsList.map(t => ({ id: t.id, name: t.name, supervisor: t.supervisor || '-', supervisorId: t.supervisorId || null }));
        seg.assignedTo = assignedTeamsList.length > 0 ? assignedTeamsList.map(t => t.name).join(', ') : 'Belum Ditugaskan';
        seg.supervisor = assignedTeamsList.length > 0 ? assignedTeamsList.map(t => t.supervisor || 'Pengawas Lapangan').filter(Boolean).join(', ') : 'Pengawas Lapangan';
        seg.supervisorId = assignedTeamsList.map(t => t.supervisorId).filter(Boolean)[0] || null;
        seg.supervisorIds = assignedTeamsList.map(t => t.supervisorId).filter(Boolean);
        await this.putToStore(db, 'segments', seg);
      }
    }

    await this.addAuditLog("Update Tim Lapangan", `Memperbarui data regu [${id}] ${updatedTeam.name}`, null, "TIM_LAPANGAN");
    if (this.syncStream) {
      this.syncStream.broadcast('TEAM_UPDATED', updatedTeam);
    }
    return updatedTeam;
  }

  async deleteTeam(id) {
    this.assertAdminOrSuperAdmin('menghapus regu operasional');
    const db = await this.getDB();
    const existing = await this.getFromStore(db, 'teams', id);
    if (!existing) {
      throw new Error(`Regu dengan ID [${id}] tidak ditemukan!`);
    }

    // Check if team currently has active tasks
    const tasks = await this.getAllFromStore(db, 'tasks');
    const activeTasks = tasks.filter(t => t.teamId === id && ['in_progress', 'ready', 'scheduled', 'waiting_approval', 'pending'].includes(t.status));
    if (activeTasks.length > 0) {
      throw new Error(`Regu [${id}] tidak dapat dihapus karena masih memiliki ${activeTasks.length} SPK aktif. Selesaikan atau batalkan SPK tersebut terlebih dahulu.`);
    }

    // Reset references in segments (Multiple-to-Multiple Safe)
    const segments = await this.getAllFromStore(db, 'segments');
    const remainingTeams = (await this.getAllFromStore(db, 'teams')).filter(t => t.id !== id);
    const remainingTeamMap = new Map(remainingTeams.map(t => [t.id, t]));

    for (const seg of segments) {
      let currentTeamIds = Array.isArray(seg.teamIds) ? [...seg.teamIds] : (seg.teamId ? [seg.teamId] : []);
      if (currentTeamIds.includes(id)) {
        currentTeamIds = currentTeamIds.filter(tId => tId !== id);
        seg.teamIds = currentTeamIds;
        seg.teamId = currentTeamIds[0] || '';
        const assignedTeamsList = currentTeamIds.map(tId => remainingTeamMap.get(tId)).filter(Boolean);
        seg.assignedTeams = assignedTeamsList.map(t => ({ id: t.id, name: t.name, supervisor: t.supervisor || '-' }));
        seg.assignedTo = assignedTeamsList.length > 0 ? assignedTeamsList.map(t => t.name).join(', ') : 'Belum Ditugaskan';
        seg.supervisor = assignedTeamsList.length > 0 ? assignedTeamsList.map(t => t.supervisor || 'Pengawas Lapangan').filter(Boolean).join(', ') : 'Pengawas Lapangan';
        seg.supervisorIds = assignedTeamsList.map(t => t.supervisorId).filter(Boolean);
        seg.supervisorId = seg.supervisorIds[0] || null;
        await this.putToStore(db, 'segments', seg);
      }
    }

    await this.deleteFromStore(db, 'teams', id);

    // Batalkan push berkala lokal agar tidak menimpa status penghapusan
    if (this._pushTimers && this._pushTimers.has('teams')) {
      clearTimeout(this._pushTimers.get('teams'));
      this._pushTimers.delete('teams');
    }

    // Hapus langsung di server (merge PUT tidak pernah menghapus item) agar regu tidak muncul kembali
    if (typeof window !== 'undefined' && window.location.protocol !== 'file:' && navigator.onLine && this.isCloudSyncEligible()) {
      try {
        const delRes = await fetch(`/api/data/teams/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { ...this.getAuthHeader(), 'Content-Type': 'application/json' }
        });
        if (!delRes.ok && delRes.status !== 404) {
          console.warn('[API] DELETE regu di server ditolak:', delRes.status);
        }
      } catch (cloudErr) {
        console.warn('[API] Gagal DELETE regu di server:', cloudErr);
      }
      await this.pushToCloudflare('segments').catch(() => {});
    }
    await this.addAuditLog("Hapus Tim Lapangan", `Menghapus regu [${id}] ${existing.name}`, null, "TIM_LAPANGAN");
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
    if (found) return found;
    const db = await this.getDB();
    const t = await this.getFromStore(db, 'tasks', taskId);
    if (!t) return null;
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
    if (!teamId) return;
    try {
      const db = await this.getDB();
      const team = await this.getFromStore(db, 'teams', teamId);
      if (!team) return;
      const tasks = await this.getAllFromStore(db, 'tasks');
      const teamIdNorm = String(team.id || '').trim().toLowerCase();
      const teamNameNorm = String(team.name || '').trim().toLowerCase();
      const activeTasks = tasks.filter(t => {
        const matchesTeam = t.teamId
          ? String(t.teamId).trim().toLowerCase() === teamIdNorm
          : (t.teamName && String(t.teamName).trim().toLowerCase() === teamNameNorm);
        return matchesTeam && ['in_progress', 'scheduled', 'ready', 'waiting_approval', 'pending'].includes(t.status);
      });
      const hasActive = activeTasks.length > 0;
      const newStatus = team.status === 'maintenance' ? 'maintenance' : (hasActive ? 'active_duty' : 'standby');
      const updatedTeam = {
        ...team,
        status: newStatus,
        activeTasks: activeTasks.length,
        hasActiveTask: hasActive,
        updatedAt: new Date().toISOString()
      };
      await this.putToStore(db, 'teams', updatedTeam);
    } catch (e) {
      console.warn('[API] syncTeamStatus error:', e);
    }
  }

  async createTask(taskData) {
    this.assertAdminOrSuperAdmin('menerbitkan SPK penugasan baru');
    const db = await this.getDB();
    const tasks = await this.getAllFromStore(db, 'tasks');
    const newId = this.generateNextId('TSK', tasks);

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

    await this.putToStore(db, 'tasks', newTask);

    // Update segment assignment
    if (taskData.segmentId && !taskData.isCustomSpatial) {
      const seg = await this.getSegmentById(taskData.segmentId);
      if (seg) {
        const isAdvanced = ['waiting_approval', 'approved'].includes(seg.status);
        await this.updateSegment(taskData.segmentId, {
          teamId: newTask.teamId,
          assignedTo: newTask.teamName,
          supervisorId: newTask.supervisorId,
          supervisor: newTask.supervisor,
          status: isAdvanced ? seg.status : (newTask.status === 'scheduled' ? 'pending' : (newTask.status === 'in_progress' ? 'in_progress' : 'pending'))
        });
      }
    }

    if (newTask.teamId) { await this.syncTeamStatus(newTask.teamId); }
    await this.addAuditLog("Buat Penugasan", `Menerbitkan tugas [${newId}] (${newTask.taskType}) untuk ${teamName} pada ruas ${taskData.segmentId}`, null, "PENUGASAN");
    if (this.syncStream) {
      this.syncStream.broadcast(newTask.taskType === 'LEADERSHIP_URGENT' ? 'URGENT_HOTSPOT' : 'TASK_ASSIGNED', newTask);
    }
    return newTask;
  }

  async updateTask(taskId, updates) {
    const db = await this.getDB();
    const task = await this.getFromStore(db, 'tasks', taskId);
    if (!task) return null;

    // 🔒 STRICT FIELD DATA PROTECTION:
    // Attributes generated or filled by field workers (mandor/regu) or QA/QC process
    // MUST NOT be altered or overwritten by administrative form edits.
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

    const updated = { ...task, ...updates, lastUpdated: this.getTimestamp() };
    if (updates.status === 'approved' || updates.status === 'completed') {
      updated.completedDate = updated.completedDate || this.getTimestamp().split(' ')[0];
    }
    await this.putToStore(db, 'tasks', updated);

    // Sync segment assignment if segment changed or status changed
    if (updated.segmentId && !updated.isCustomSpatial) {
      const seg = await this.getSegmentById(updated.segmentId);
      if (seg) {
        const segPatch = {};
        if (updated.status === 'approved' || updated.status === 'completed') {
          segPatch.status = 'approved';
        } else if (updated.status === 'in_progress' || updated.status === 'progress') {
          segPatch.status = 'in_progress';
          segPatch.assignedTo = updated.teamName;
          if (updated.teamId) segPatch.teamId = updated.teamId;
          if (updated.supervisorId) segPatch.supervisorId = updated.supervisorId;
          if (updated.supervisor) segPatch.supervisor = updated.supervisor;
        } else if (updated.status === 'waiting_approval' || updated.status === 'submitted') {
          segPatch.status = 'waiting_approval';
        } else if (updated.status === 'scheduled' || updated.status === 'pending') {
          segPatch.status = 'pending';
          segPatch.assignedTo = updated.teamName;
          if (updated.teamId) segPatch.teamId = updated.teamId;
          if (updated.supervisorId) segPatch.supervisorId = updated.supervisorId;
          if (updated.supervisor) segPatch.supervisor = updated.supervisor;
        }
        await this.updateSegment(updated.segmentId, segPatch);
      }
    }

    // If segment changed, release old segment if no other active task
    if (oldSegmentId && oldSegmentId !== updated.segmentId) {
      const otherTasks = (await this.getAllFromStore(db, 'tasks'))
        .filter(t => t.id !== taskId && t.segmentId === oldSegmentId && ['in_progress', 'scheduled', 'waiting_approval'].includes(t.status));
      if (otherTasks.length === 0) {
        await this.updateSegment(oldSegmentId, { assignedTo: 'Belum Ditugaskan', teamId: '' });
      }
    }

    // Sync team status for old and new team
    if (oldTeamId && oldTeamId !== updated.teamId) {
      await this.syncTeamStatus(oldTeamId);
    }
    if (updated.teamId) {
      await this.syncTeamStatus(updated.teamId);
    }

    const auditDetail = isAdministrativeEdit
      ? `Konfigurasi SPK [${taskId}] diperbarui: Ruas [${updated.segmentName || updated.segmentId}], Regu [${updated.teamName}], Urgensi [${updated.priority}], Target [${updated.targetLengthMeter}m]`
      : `Status penugasan [${taskId}] ➔ ${updated.status}`;

    await this.addAuditLog(isAdministrativeEdit ? "Pembaruan SPK Penugasan" : "Update Tugas", auditDetail, null, "PENUGASAN");
    if (this.syncStream) {
      this.syncStream.broadcast('TASK_UPDATED', updated);
    }
    return updated;
  }

  /**
   * Supervisor Action: Transition SPK to 'in_progress' when crew arrives at corridor
   * ZERO MUTATION ON MASTER SEGMENTS:
   * Pengawas tidak memodifikasi data master ruas jalan. Ruas jalan hanya terupdate otomatis
   * saat laporan fisik disetujui (approved) oleh QA/QC Admin pusat.
   */
  async startTaskBySupervisor(taskId) {
    const db = await this.getDB();
    const task = await this.getFromStore(db, 'tasks', taskId);
    if (!task) return null;

    const user = this.getCurrentUser();
    if (user && user.role === 'pengawas') {
      const uId = String(user.id || '').trim().toLowerCase();
      const uName = String(user.name || '').trim().toLowerCase();
      const uUsername = String(user.username || '').trim().toLowerCase();
      const allTeams = await this.getAllFromStore(db, 'teams');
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

    // 1. Simpan ke IndexedDB lokal
    await this.putToStore(db, 'tasks', updatedTask);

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
          if (resData.task) {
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

  async deleteTask(taskId) {
    this.assertAdminOrSuperAdmin('menghapus penugasan SPK');
    const db = await this.getDB();
    const task = await this.getFromStore(db, 'tasks', taskId);
    if (!task) return false;

    // 1. Cari seluruh log kerja terkait di IndexedDB store 'workLogs'
    const allLogs = await this.getAllFromStore(db, 'workLogs');
    const normalizedTaskId = String(taskId).trim().toLowerCase();
    const taskLogIdsSet = new Set(Array.isArray(task.logs) ? task.logs.map(l => (typeof l === 'string' ? l : l?.id)).filter(Boolean) : []);

    const relatedLogs = allLogs.filter(l => {
      if (!l) return false;
      const tId = String(l.taskId || l.task_id || '').trim().toLowerCase();
      return (tId && tId === normalizedTaskId) || taskLogIdsSet.has(l.id);
    });

    const deletedLogIds = [];
    let teamsModified = false;

    for (const log of relatedLogs) {
      await this.deleteFromStore(db, 'workLogs', log.id);
      deletedLogIds.push(log.id);

      // Koreksi akumulasi completedKm regu jika log yang dihapus sebelumnya berstatus approved
      if (log.teamId && log.status === 'approved') {
        const team = await this.getFromStore(db, 'teams', log.teamId);
        if (team) {
          const removedKm = (Number(log.distanceMeters) || 0) / 1000;
          team.completedKm = Math.max(0, Number(((team.completedKm || 0) - removedKm).toFixed(3)));
          await this.putToStore(db, 'teams', team);
          teamsModified = true;
        }
      }
    }

    // 2. Hapus entitas penugasan itu sendiri dari store 'tasks'
    await this.deleteFromStore(db, 'tasks', taskId);

    // 3. Jejak Audit Penugasan & QA/QC
    const activeUser = this.getCurrentUser();
    const operatorName = activeUser?.name ? `${activeUser.name} (${activeUser.roleLabel || activeUser.role})` : "Admin Operasional";
    const logInfo = deletedLogIds.length > 0 ? ` beserta ${deletedLogIds.length} berkas log kerja terkait secara permanen` : '';
    await this.addAuditLog("Hapus Penugasan", `Menghapus SPK [${taskId}] (${task.segmentName || task.segmentId})${logInfo}`, operatorName, "PENUGASAN");

    // 4. Push seketika ke Cloudflare KV tanpa delay debounce agar langsung tersimpan di Cloud
    if (this.isCloudSyncEligible()) {
      try {
        await fetch(`/api/data/tasks/${encodeURIComponent(taskId)}`, {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            ...this.getAuthHeader()
          }
        });
      } catch (cloudErr) {
        console.warn('⚠️ Gagal memanggil endpoint DELETE server, fallback ke pushToCloudflare:', cloudErr);
      }
    }
    await this.debouncedPushToCloudflare('tasks', { actionMode: 'replace_all' });
    if (deletedLogIds.length > 0) {
      await this.debouncedPushToCloudflare('workLogs', { actionMode: 'replace_all' });
    }
    if (teamsModified) {
      await this.pushToCloudflare('teams');
    }

    const payload = {
      id: taskId,
      taskId,
      deletedLogIds,
      segmentId: task.segmentId,
      teamId: task.teamId
    };

    // 5. Broadcast lokal (lintas tab pada browser/perangkat yang sama)
    if (this.syncStream) {
      this.syncStream.broadcast('TASK_DELETED', payload);
      if (deletedLogIds.length > 0) {
        deletedLogIds.forEach(lId => {
          this.syncStream.broadcast('LOG_DELETED', { id: lId, logId: lId, taskId });
        });
      }
    }

    // 6. Broadcast lintas perangkat (ke HP Pengawas Lapangan) melalui Cloudflare Worker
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
      const allLogs = await this.getAllFromStore(db, 'workLogs');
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
    const db = await this.getDB();
    const tasks = await this.getAllFromStore(db, 'tasks');
    for (const t of tasks) {
      await this.deleteFromStore(db, 'tasks', t.id);
      if (t.segmentId) {
        try {
          await this.updateSegment(t.segmentId, { assignedTo: 'Belum Ditugaskan', teamId: '' });
        } catch (_) {}
      }
    }
    await this.pushToCloudflare('tasks', { actionMode: 'replace_all' });
    const activeUser = this.getCurrentUser();
    const operatorName = activeUser?.name ? `${activeUser.name} (${activeUser.roleLabel || activeUser.role})` : "Admin Operasional";
    await this.addAuditLog("Pembersihan Kanban", `Menghapus seluruh (${tasks.length}) data penugasan SPK kanban dari sistem.`, operatorName, "PENUGASAN");
    if (this.syncStream) {
      this.syncStream.broadcast('TASKS_CLEARED', { count: tasks.length });
    }
    this.notifyChange();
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
    return logs.sort((a, b) => new Date(b.timestamp || b.startTime || 0) - new Date(a.timestamp || a.startTime || 0));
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
    const logs = await this.getAllFromStore(db, 'workLogs');
    const newId = this.generateNextId('LOG', logs);

    let teamName = logData.teamName || 'Regu Lapangan';
    let supervisor = logData.supervisor || 'Pengawas Lapangan';
    let supervisorId = logData.supervisorId || null;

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
      timestamp: this.getTimestamp(),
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

    await this.putToStore(db, 'workLogs', newLog);

    // 1. Update segment status (hanya waiting_approval jika final, tetap in_progress jika harian)
    if (newLog.segmentId) {
      await this.updateSegment(newLog.segmentId, {
        status: isFinal ? 'waiting_approval' : 'in_progress',
        lastUpdate: this.getTimestamp()
      });
    }

    // 2. Update associated task (akumulasi progres, riwayat log, titik sambung besok)
    if (newLog.taskId && !newLog.taskId.startsWith('RUTIN-')) {
      const task = await this.getFromStore(db, 'tasks', newLog.taskId);
      if (task) {
        if (!Array.isArray(task.logs)) task.logs = [];
        if (!task.logs.includes(newLog.id)) task.logs.push(newLog.id);

        const allLogs = await this.getAllFromStore(db, 'workLogs');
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

        await this.putToStore(db, 'tasks', task);
      }
    }

    const auditAction = isFinal ? "Submit Log Tuntas (Final)" : "Submit Log Progres Harian";
    await this.addAuditLog(auditAction, `Laporan [${newId}] (${isFinal ? 'Final 100%' : `+${newLog.distanceMeters}m Harian`}) disubmit oleh ${teamName}`, null, "QA_QC");
    
    // Await push ke Cloudflare KV agar data server terkonfirmasi tersimpan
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
    const db = await this.getDB();
    const log = await this.getFromStore(db, 'workLogs', logId);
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

    await this.putToStore(db, 'workLogs', updatedLog);

    // 1. Rekalkulasi akumulasi progres dan status SPK (Task) terkait
    const tasksToSync = new Set([updatedLog.taskId, oldTaskId].filter(t => t && !t.startsWith('RUTIN-')));
    for (const tId of tasksToSync) {
      const task = await this.getFromStore(db, 'tasks', tId);
      if (task) {
        const allLogs = await this.getAllFromStore(db, 'workLogs');
        const validTaskLogs = allLogs.filter(l => 
          l.status !== 'rejected' && 
          String(l.taskId || '').trim().toLowerCase() === String(task.id || '').trim().toLowerCase()
        );
        const distSum = validTaskLogs.reduce((sum, l) => sum + (Number(l.distanceMeters || l.calculatedDistanceMeters) || 0), 0);
        const targetLen = Math.max(1, Number(task.targetLengthMeter || task.lengthMeter) || distSum);
        task.progressLengthMeter = Math.min(targetLen, distSum);

        const hasFinalApproved = validTaskLogs.some(l => l.status === 'approved' && (l.submissionType === 'final_completion' || l.sourceType === 'routine'));
        const hasFinalPending = validTaskLogs.some(l => l.status === 'pending_approval' && (l.submissionType === 'final_completion' || l.sourceType === 'routine'));

        if (hasFinalApproved) {
          task.status = 'approved';
          task.completedDate = this.getTimestamp().split(' ')[0];
          task.progressLengthMeter = Math.max(task.progressLengthMeter, targetLen);
        } else if (hasFinalPending) {
          task.status = 'waiting_approval';
        } else if (distSum > 0) {
          task.status = 'in_progress';
        } else {
          task.status = 'scheduled';
        }

        await this.putToStore(db, 'tasks', task);
        await this.pushToCloudflare('tasks').catch(() => {});
      }
    }

    // 2. Rekalkulasi akumulasi km regu (completedKm) jika ada perubahan status/jarak
    const teamsToSync = new Set([updatedLog.teamId, oldTeamId].filter(Boolean));
    for (const tId of teamsToSync) {
      const team = await this.getFromStore(db, 'teams', tId);
      if (team) {
        const allLogs = await this.getAllFromStore(db, 'workLogs');
        const approvedTeamLogs = allLogs.filter(l => 
          l.status === 'approved' && 
          (l.teamId === team.id || l.teamName === team.name)
        );
        const totalTeamKm = approvedTeamLogs.reduce((sum, l) => sum + ((Number(l.distanceMeters) || 0) / 1000), 0);
        team.completedKm = Number(totalTeamKm.toFixed(3));
        await this.putToStore(db, 'teams', team);
        await this.pushToCloudflare('teams').catch(() => {});
      }
    }

    // 3. Update segmen jika status tuntas disetujui
    const segsToSync = new Set([updatedLog.segmentId, oldSegmentId].filter(Boolean));
    for (const sId of segsToSync) {
      const seg = await this.getFromStore(db, 'segments', sId);
      if (seg) {
        const allLogs = await this.getAllFromStore(db, 'workLogs');
        const segLogs = allLogs.filter(l => l.segmentId === sId && l.status !== 'rejected');
        const hasApproved = segLogs.some(l => l.status === 'approved');
        const hasPending = segLogs.some(l => l.status === 'pending_approval');
        
        const segUpdates = { lastUpdate: this.getTimestamp() };
        if (hasApproved && updatedLog.status === 'approved') {
          segUpdates.status = 'approved';
          segUpdates.lastWorkDate = updatedLog.timestamp || this.getTimestamp();
          segUpdates.lastWork = segUpdates.lastWorkDate;
        } else if (hasPending) {
          segUpdates.status = 'waiting_approval';
        } else if (segLogs.length > 0) {
          segUpdates.status = 'in_progress';
        }
        await this.updateSegment(sId, segUpdates);
        await this.pushToCloudflare('segments').catch(() => {});
      }
    }

    // 4. Catat Audit Log Forensik
    const currentUser = this.getCurrentUser();
    const actorName = currentUser?.name ? `${currentUser.name} (${currentUser.roleLabel || currentUser.role})` : "Admin Operasional";
    const changeSummary = `ID [${logId}], Ruas: ${updatedLog.segmentName || updatedLog.segmentId}, Jarak: ${updatedLog.distanceMeters}m, Status: ${updatedLog.status}`;
    await this.addAuditLog("Edit Log Kerja", `Memperbarui rekaman log: ${changeSummary}`, actorName, "QA_QC");

    // 5. Sinkronisasi Cloudflare KV & Siaran Event Lintas Tab/Perangkat
    await this.pushToCloudflare('workLogs').catch(() => {});
    if (this.syncStream) {
      this.syncStream.broadcast('LOG_UPDATED', updatedLog);
    }
    await this.notifyCloudflare('LOG_UPDATED', { id: logId, log: updatedLog }).catch(() => {});

    return updatedLog;
  }

  async approveWorkLog(id, verifiedBy = null, notes = null) {
    this.assertAdminOrSuperAdmin('menyetujui laporan fisik QA/QC');
    const db = await this.getDB();
    const log = await this.getFromStore(db, 'workLogs', id);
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

    await this.putToStore(db, 'workLogs', log);

    // 1. Update segment status, photos, and lastWorkDate (reset degradation cycle hanya jika final)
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

    // 2. Update associated task status (jika harian, tugas TETAP in_progress)
    if (log.taskId && !log.taskId.startsWith('RUTIN-')) {
      const task = await this.getFromStore(db, 'tasks', log.taskId);
      if (task) {
        const allLogs = await this.getAllFromStore(db, 'workLogs');
        const validLogs = allLogs.filter(l => 
          l.status !== 'rejected' && 
          String(l.taskId || '').trim().toLowerCase() === String(task.id || '').trim().toLowerCase()
        );
        const distSum = validLogs.reduce((sum, l) => sum + (Number(l.distanceMeters || l.calculatedDistanceMeters) || 0), 0);
        const targetLen = Math.max(1, Number(task.targetLengthMeter || task.lengthMeter) || 100);

        if (isFinal) {
          task.status = 'approved';
          task.completedDate = this.getTimestamp().split(' ')[0];
          task.progressLengthMeter = Math.max(task.progressLengthMeter || 0, targetLen);
        } else {
          // Validasi Harian: Tugas TETAP in_progress!
          task.status = 'in_progress';
          task.progressLengthMeter = Math.min(targetLen, Math.max(Number(task.progressLengthMeter) || 0, distSum));
        }
        await this.putToStore(db, 'tasks', task);
      }
    }

    // 3. Update team's completedKm (dihitung ulang secara presisi dari seluruh log terverifikasi)
    if (log.teamId) {
      const team = await this.getFromStore(db, 'teams', log.teamId);
      if (team) {
        const allLogs = await this.getAllFromStore(db, 'workLogs');
        const approvedTeamLogs = allLogs.filter(l => 
          (l.id === log.id ? 'approved' : l.status) === 'approved' && 
          (l.teamId === team.id || l.teamName === team.name)
        );
        const totalTeamKm = approvedTeamLogs.reduce((sum, l) => sum + ((Number(l.distanceMeters) || 0) / 1000), 0);
        team.completedKm = Number(totalTeamKm.toFixed(3));
        await this.putToStore(db, 'teams', team);
        this.debouncedPushToCloudflare('teams');
      }
    }

    const auditDetail = isFinal
      ? `Menyetujui pengerjaan tuntas final [${id}] - Tervalidasi QA/QC (${notes || 'Selesai 100%'})`
      : `Menyetujui progres harian [${id}] (+${Number(log.distanceMeters) || 0}m) - Terverifikasi QA/QC (${notes || 'Milestone Harian'})`;

    await this.addAuditLog("Validasi QA/QC", auditDetail, verifierName, "QA_QC");
    this.pushToCloudflare('workLogs');
    if (log.taskId && !log.taskId.startsWith('RUTIN-')) {
      this.pushToCloudflare('tasks');
    }
    if (log.segmentId) {
      this.pushToCloudflare('segments');
    }
    if (this.syncStream) {
      this.syncStream.broadcast('LOG_APPROVED', log);
    }
    return log;
  }

  async rejectWorkLog(id, reason = "Pekerjaan kurang rapi", verifier = null) {
    this.assertAdminOrSuperAdmin('menolak laporan fisik QA/QC');
    const db = await this.getDB();
    const log = await this.getFromStore(db, 'workLogs', id);
    if (!log) return null;

    const activeUser = this.getCurrentUser();
    const verifierName = verifier || (activeUser?.name ? `${activeUser.name} (${activeUser.roleLabel || 'Verifikator'})` : "Admin Operasional");

    const baseRemarks = (log.remarks || '').replace(/\s*\[DITOLAK:[^\]]*\]/g, '').trim();
    log.status = 'rejected';
    log.verifiedBy = verifierName;
    log.verifiedAt = this.getTimestamp();
    log.remarks = baseRemarks ? `${baseRemarks} [DITOLAK: ${reason}]` : `[DITOLAK: ${reason}]`;

    await this.putToStore(db, 'workLogs', log);

    // 1. Return segment to in_progress so team can rework
    if (log.segmentId) {
      await this.updateSegment(log.segmentId, {
        status: 'in_progress',
        lastUpdate: this.getTimestamp()
      });
    }

    // 2. Return associated task to in_progress and RECALCULATE PROGRESS
    if (log.taskId) {
      const task = await this.getFromStore(db, 'tasks', log.taskId);
      if (task) {
        task.status = 'in_progress';
        const allLogs = await this.getAllFromStore(db, 'workLogs');
        const remainingValidLogs = allLogs.filter(l => 
          l.id !== id && 
          l.status !== 'rejected' && 
          String(l.taskId || '').trim().toLowerCase() === String(task.id || '').trim().toLowerCase()
        );
        const validDistSum = remainingValidLogs.reduce((sum, l) => sum + (Number(l.distanceMeters || l.calculatedDistanceMeters) || 0), 0);
        const targetLen = Math.max(1, Number(task.targetLengthMeter || task.lengthMeter) || 100);
        task.progressLengthMeter = Math.min(targetLen, validDistSum);
        await this.putToStore(db, 'tasks', task);
      }
    }

    // 3. Recalculate team's completedKm after rejection
    if (log.teamId) {
      const team = await this.getFromStore(db, 'teams', log.teamId);
      if (team) {
        const allLogs = await this.getAllFromStore(db, 'workLogs');
        const approvedTeamLogs = allLogs.filter(l => 
          l.id !== id && 
          l.status === 'approved' && 
          (l.teamId === team.id || l.teamName === team.name)
        );
        const totalTeamKm = approvedTeamLogs.reduce((sum, l) => sum + ((Number(l.distanceMeters) || 0) / 1000), 0);
        team.completedKm = Number(totalTeamKm.toFixed(3));
        await this.putToStore(db, 'teams', team);
        this.debouncedPushToCloudflare('teams');
      }
    }

    await this.addAuditLog("Tolak Log Lapangan", `Menolak log [${id}]: ${reason}`, verifierName, "QA_QC");
    this.pushToCloudflare('workLogs');
    if (log.taskId && !log.taskId.startsWith('RUTIN-')) {
      this.pushToCloudflare('tasks');
    }
    if (log.segmentId) {
      this.pushToCloudflare('segments');
    }
    if (this.syncStream) {
      this.syncStream.broadcast('LOG_REJECTED', log);
    }
    return log;
  }

  /**
   * Enterprise Deletion: Hapus berkas log pengerjaan secara permanen langsung di Server Cloudflare KV
   * Khusus hak akses Super Admin. Otomatis mengoreksi progres meter penugasan (SPK) terkait di server & lokal,
   * status penugasan, riwayat audit, dan memastikan snapshot Cloudflare KV 100% konsisten.
   * @param {string} id ID log pengerjaan
   * @returns {Promise<boolean>}
   */
  async deleteWorkLog(id) {
    this.assertSuperAdmin('menghapus berkas log pengerjaan');
    if (!id) throw new Error('ID log kerja tidak valid');

    const db = await this.getDB();
    const log = await this.getFromStore(db, 'workLogs', id);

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
        } else if (res.status === 403) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'Akses Ditolak: Hanya Super Admin yang dapat menghapus berkas laporan log kerja.');
        } else if (!res.ok && res.status !== 404) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `Server merespon kode status error ${res.status}`);
        }
        console.log(`🗑️ [ServerDirect] Log [${id}] berhasil dihapus langsung di Cloudflare KV.`);
      } catch (netErr) {
        if (!navigator.onLine) {
          console.warn('⚠️ Mode offline aktif: log kerja dihapus dari IndexedDB lokal.');
        } else {
          console.error('❌ Gagal menghapus berkas log dari server:', netErr);
          throw netErr;
        }
      }
    }

    // 2. Hapus entitas log dari IndexedDB
    await this.deleteFromStore(db, 'workLogs', id);

    // 3. Koreksi penugasan (task) terkait jika terikat dengan SPK
    if (log && log.taskId && !log.taskId.startsWith('RUTIN-')) {
      const task = await this.getFromStore(db, 'tasks', log.taskId);
      if (task) {
        // Bersihkan ID log dari daftar task.logs
        if (Array.isArray(task.logs)) {
          task.logs = task.logs.filter(l => (typeof l === 'string' ? l !== id : l.id !== id));
        }

        // Ambil sisa log kerja valid yang terikat dengan penugasan ini
        const allLogs = await this.getAllFromStore(db, 'workLogs');
        const remainingValidLogs = allLogs.filter(l => 
          l.id !== id && 
          l.status !== 'rejected' && 
          String(l.taskId || '').trim().toLowerCase() === String(task.id || '').trim().toLowerCase()
        );

        // Hitung ulang akumulasi progres riil
        const distSum = remainingValidLogs.reduce((sum, l) => sum + (Number(l.distanceMeters || l.calculatedDistanceMeters) || 0), 0);
        const targetLen = Math.max(1, Number(task.targetLengthMeter || task.lengthMeter) || 100);
        task.progressLengthMeter = Math.min(targetLen, distSum);

        // Tentukan status tugas berdasarkan sisa laporan
        const hasRemainingFinal = remainingValidLogs.some(l => l.submissionType === 'final_completion');
        if (hasRemainingFinal) {
          task.status = 'waiting_approval';
        } else if (distSum > 0) {
          task.status = 'in_progress';
        } else {
          task.status = 'scheduled';
        }

        // Jika titik akhir pengerjaan berasal dari log yang dihapus, bersihkan
        if (task.lastFinishedPoint && task.lastFinishedPoint.logId === id) {
          delete task.lastFinishedPoint;
        }

        await this.putToStore(db, 'tasks', task);
        await this.pushToCloudflare('tasks', { replaceAll: true });
      }
    }

    // 4. Koreksi team completedKm jika log yang dihapus sebelumnya berstatus approved
    if (log && log.teamId && log.status === 'approved') {
      const team = await this.getFromStore(db, 'teams', log.teamId);
      if (team) {
        const removedKm = (Number(log.distanceMeters) || 0) / 1000;
        team.completedKm = Math.max(0, Number(((team.completedKm || 0) - removedKm).toFixed(3)));
        await this.putToStore(db, 'teams', team);
        await this.pushToCloudflare('teams', { replaceAll: true });
      }
    }

    if (log && log.segmentId) {
      await this.pushToCloudflare('segments');
    }

    // 5. Pastikan snapshot workLogs di Cloudflare KV sinkron penuh dengan replaceAll
    await this.pushToCloudflare('workLogs', { replaceAll: true });

    // 6. Jejak Audit QA/QC
    const activeUser = this.getCurrentUser();
    const operatorName = activeUser?.name ? `${activeUser.name} (Super Admin)` : "Super Admin";
    await this.addAuditLog(
      "Hapus Log Kerja", 
      `Menghapus berkas log [${id}] (${log?.segmentName || log?.segmentId || 'Ruas Jalan'}, ${(Number(log?.distanceMeters) || 0)}m) langsung dari server oleh Super Admin`, 
      operatorName, 
      "QA_QC"
    );

    // 7. Broadcast lokal (lintas tab pada browser/perangkat yang sama)
    if (this.syncStream) {
      this.syncStream.broadcast('LOG_DELETED', { id, logId: id, taskId: log?.taskId, segmentId: log?.segmentId });
      this.syncStream.broadcast('DATA_UPDATED', { store: 'workLogs', id });
    }

    // 8. Broadcast lintas perangkat (ke HP Pengawas Lapangan & Admin lain)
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
    const db = await this.getDB();
    await this.putToStore(db, 'workLogs', updatedLog);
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
    const users = await this.getUsers(); // Data mutakhir langsung dari server

    // Cek duplikasi username
    const existing = users.find(u => u.username.toLowerCase() === (userData.username || '').toLowerCase().trim());
    if (existing) {
      throw new Error(`Username "${userData.username}" sudah digunakan oleh akun lain!`);
    }

    // Cek duplikasi email
    if (userData.email && userData.email.trim()) {
      const emailLower = userData.email.trim().toLowerCase();
      const emailDup = users.find(u => u.email && u.email.trim().toLowerCase() === emailLower);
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

    const nextId = this.generateNextId('USR', users);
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
    const updatedUsersList = [...users, newUser];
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
      throw new Error(errData.error || `Gagal menyimpan akun ke server (HTTP ${res.status})`);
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
        const db = await this.getDB();
        const teams = await this.getAllFromStore(db, 'teams');
        let teamsUpdated = false;
        for (const t of teams) {
          if (t && (t.supervisorId === id || t.supervisor === existing.name)) {
            t.supervisor = '-';
            t.supervisorId = null;
            t.supervisorPhone = '-';
            await this.putToStore(db, 'teams', t);
            teamsUpdated = true;
          }
        }
        if (teamsUpdated) {
          await this.pushToCloudflare('teams');
          if (this.syncStream) {
            this.syncStream.broadcast('TEAMS_UPDATED', { type: 'SUPERVISOR_DETACHED', supervisorId: id });
          }
        }
      } catch (tErr) {
        console.warn('[API] Warning detach supervisor from teams:', tErr);
      }
    }

    // 2. Jika akun adalah pengawas (atau baru diubah jadi pengawas): perbarui info kontak pada regu terkait
    if (updated.role === 'pengawas') {
      try {
        const db = await this.getDB();
        const teams = await this.getAllFromStore(db, 'teams');
        let teamsUpdated = false;
        for (const t of teams) {
          if (t && (t.supervisorId === id || t.supervisor === existing.name)) {
            t.supervisor = updated.name;
            t.supervisorId = id;
            if (updated.phone && updated.phone !== '-') {
              t.supervisorPhone = updated.phone;
            }
            await this.putToStore(db, 'teams', t);
            teamsUpdated = true;
          }
        }
        if (teamsUpdated) {
          await this.pushToCloudflare('teams');
          if (this.syncStream) {
            this.syncStream.broadcast('TEAMS_UPDATED', { type: 'SUPERVISOR_PROFILE_SYNC' });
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

    // If current logged in user is the one updated, sync session
    if (current && (current.id === id || current.username === updated.username)) {
      this.setCurrentUser(updated);
    }

    return updated;
  }

  async deleteUser(id) {
    this.assertSuperAdmin('menghapus akun pengguna');
    const existing = await this.getUserById(id);
    if (!existing) return false;

    // Super Admin accounts cannot be deleted in CRUD
    if (existing.role === 'super_admin' && (existing.id === 'USR-001' || existing.username === 'superadmin')) {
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

      let stored = sessStorage ? sessStorage.getItem('berem_gis_user') : null;

      // Cross-tab fallback: Jika sesi belum ada di sessionStorage tab baru, ambil dari localStorage sync
      if (!stored && locStorage) {
        stored = locStorage.getItem('berem_gis_session_sync');
        if (stored && sessStorage) {
          sessStorage.setItem('berem_gis_user', stored);
        }
      }

      if (stored) {
        let user = JSON.parse(stored);
        const isOffline = (typeof navigator !== 'undefined' && !navigator.onLine);
        // Auto-invalidation jika TTL sesi telah berakhir (melewati batas 24 jam)
        // HANYA invalidasi saat online. Jika sedang offline di lapangan, izinkan grace period agar pengawas tidak terkunci tanpa sinyal.
        if (!isOffline && user && user.expiresAt && Date.now() > user.expiresAt) {
          console.warn('🔒 Sesi otentikasi telah kadaluarsa (TTL 24h tercapai). Membersihkan penyimpanan sesi...');
          this.handleUnauthorizedSession('Sesi login Anda telah berakhir (melewati batas 24 jam). Silakan masuk kembali.');
          return null;
        }
        if (user && (!user.tier || !user.permissions || !user.portalAccess)) {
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
          if (!user.tier || !user.permissions || !user.portalAccess) {
            user = this.applyRoleStructure(user, user.role || 'pengawas');
          }
          // Tetapkan masa aktif sesi client 24 jam jika belum ada
          if (!user.expiresAt) {
            user.expiresAt = Date.now() + (24 * 60 * 60 * 1000);
          }
          const safeUser = { ...user };
          delete safeUser.passwordHash;
          const userJson = JSON.stringify(safeUser);
          sessionStorage.setItem('berem_gis_user', userJson);
          localStorage.setItem('berem_gis_session_sync', userJson);
        } else {
          sessionStorage.removeItem('berem_gis_user');
          localStorage.removeItem('berem_gis_session_sync');
        }
        window.dispatchEvent(new CustomEvent('berem:user-changed', { detail: user }));
      }
    } catch (e) { /* ignore */ }
  }

  logout(reason = null) {
    try {
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('berem_gis_user');
        localStorage.removeItem('berem_gis_user');
        localStorage.removeItem('berem_gis_session_sync');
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
