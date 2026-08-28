/**
 * sw.js - Enterprise IndexedDB GIS Tile Engine Service Worker
 * Intercepts all map tile requests and stores them directly into IndexedDB (`BEREM_ENTERPRISE_GIS_DB`)
 * with a strict 300 MB capacity limit and LRU (Least Recently Used) automatic cache eviction.
 */

const DB_NAME = 'BEREM_ENTERPRISE_GIS_DB';
const DB_VERSION = 1;
const STORE_NAME = 'mapTiles';
const MAX_TILE_CACHE_BYTES = 300 * 1024 * 1024; // 300 MB maximum

// Domain patterns for map tiles (Satelit Esri & OpenStreetMap)
const TILE_DOMAINS = [
  'server.arcgisonline.com',
  'tile.openstreetmap.org',
  'openstreetmap.de'
];

let dbInstance = null;

function getIndexedDB() {
  if (dbInstance) return Promise.resolve(dbInstance);

  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'url' });
        store.createIndex('accessedAt', 'accessedAt', { unique: false });
        store.createIndex('timestamp', 'timestamp', { unique: false });
      }
    };
    req.onsuccess = (e) => {
      dbInstance = e.target.result;
      resolve(dbInstance);
    };
    req.onerror = (e) => {
      console.warn('[SW-IndexedDB] Open error:', e.target.error);
      reject(e.target.error);
    };
  });
}

// Helper to get tile blob from IndexedDB
async function getTileFromIDB(url) {
  try {
    const db = await getIndexedDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(url);
      req.onsuccess = () => {
        const record = req.result;
        if (record && record.blob) {
          // Touch accessedAt timestamp for LRU tracking
          record.accessedAt = Date.now();
          store.put(record);
          resolve(record);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch (e) {
    return null;
  }
}

// Helper to save tile blob into IndexedDB with 300MB LRU limit
async function saveTileToIDB(url, blob) {
  try {
    const db = await getIndexedDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    
    const record = {
      url,
      blob,
      size: blob.size,
      contentType: blob.type || 'image/png',
      timestamp: Date.now(),
      accessedAt: Date.now()
    };
    store.put(record);

    tx.oncomplete = () => {
      pruneIDBTilesIfExceeded(db);
    };
  } catch (e) {
    // Silent fail if quota or transaction error
  }
}

// LRU Pruning helper: keeps total storage under 300MB
async function pruneIDBTilesIfExceeded(db) {
  try {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();

    req.onsuccess = () => {
      const allTiles = req.result || [];
      let totalBytes = 0;
      for (let i = 0; i < allTiles.length; i++) {
        totalBytes += (allTiles[i].size || 0);
      }

      if (totalBytes > MAX_TILE_CACHE_BYTES) {
        // Sort ascending by accessedAt (oldest first)
        allTiles.sort((a, b) => (a.accessedAt || a.timestamp) - (b.accessedAt || b.timestamp));

        const targetBytes = MAX_TILE_CACHE_BYTES * 0.85; // Prune to 255MB
        const delTx = db.transaction(STORE_NAME, 'readwrite');
        const delStore = delTx.objectStore(STORE_NAME);

        for (const tile of allTiles) {
          if (totalBytes <= targetBytes) break;
          delStore.delete(tile.url);
          totalBytes -= (tile.size || 0);
        }
      }
    };
  } catch (e) {
    // Ignore prune errors safely
  }
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // Purge any old legacy CacheStorage caches to free browser disk quota
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter(k => k.startsWith('berem-gis-tiles-')).map(k => caches.delete(k))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Check if the request is for a GIS map tile
  const isMapTile = TILE_DOMAINS.some(domain => url.hostname.includes(domain)) ||
                    url.pathname.includes('/MapServer/tile/') ||
                    url.pathname.endsWith('.png') ||
                    url.pathname.endsWith('.jpg');

  if (isMapTile && event.request.method === 'GET') {
    event.respondWith(
      (async () => {
        // 1. Try to serve from IndexedDB (0ms Instant & 100% Offline)
        const cached = await getTileFromIDB(event.request.url);
        if (cached && cached.blob) {
          return new Response(cached.blob, {
            status: 200,
            headers: {
              'Content-Type': cached.contentType || 'image/png',
              'X-Cache-Engine': 'IndexedDB-Berem-GIS'
            }
          });
        }

        // 2. Otherwise fetch from network and store in IndexedDB
        try {
          const networkResponse = await fetch(event.request);
          if (networkResponse && (networkResponse.status === 200 || networkResponse.type === 'opaque')) {
            try {
              const clone = networkResponse.clone();
              const blob = await clone.blob();
              saveTileToIDB(event.request.url, blob);
            } catch (saveErr) {
              // Ignore save error
            }
          }
          return networkResponse;
        } catch (fetchErr) {
          // If offline and not in DB, throw or return empty transparent tile
          throw fetchErr;
        }
      })()
    );
  }
});
