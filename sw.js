/**
 * sw.js - Enterprise GIS Tile Cache & Smart Asset Service Worker (v4 FINAL)
 *
 * CACHING STRATEGY:
 * ┌──────────────────┬─────────────────────────┬───────────────────────────────────┐
 * │ Asset Type       │ Strategy                │ Why                               │
 * ├──────────────────┼─────────────────────────┼───────────────────────────────────┤
 * │ Map Tiles        │ IDB Cache-First (LRU)   │ Heavy images, rare changes        │
 * │ Local Files      │ Network-First           │ YOUR code, must always be fresh   │
 * │  (HTML/JS/CSS)   │  (cache as fallback)    │  Fast on localhost anyway          │
 * │ CDN Libraries    │ Stale-While-Revalidate  │ Rarely change, fast load from     │
 * │  (Leaflet, etc)  │                         │  cache + background refresh       │
 * │ Google Auth      │ Network-Only (bypass)   │ Must never be cached              │
 * │ OSRM Routing     │ Network-Only (bypass)   │ Has its own IDB cache             │
 * └──────────────────┴─────────────────────────┴───────────────────────────────────┘
 */

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 1: MAP TILE ENGINE (IndexedDB — untouched, proven stable)
// ═══════════════════════════════════════════════════════════════════════════════

const DB_NAME = 'BEREM_TILE_CACHE_DB';
const DB_VERSION = 1;
const STORE_NAME = 'mapTiles';
const MAX_TILE_CACHE_BYTES = 300 * 1024 * 1024;
const MAX_TILE_COUNT = 3000;
const TARGET_PRUNE_RATIO = 0.85;
const PRUNE_THROTTLE_MS = 10_000;

const CACHE_ZOOM_MIN = 10;
const CACHE_ZOOM_MAX = 19;

const TILE_SOURCES = {
  'server.arcgisonline.com': 'sat',
  'tile.openstreetmap.org': 'osm',
  'openstreetmap.de': 'osm'
};

let dbInstance = null;
let lastPruneTime = 0;
let isPruning = false;

function parseTileUrl(urlStr) {
  try {
    const url = new URL(urlStr);
    let basemap = null;
    for (const [domain, prefix] of Object.entries(TILE_SOURCES)) {
      if (url.hostname.includes(domain)) { basemap = prefix; break; }
    }
    if (!basemap) return null;

    let m = url.pathname.match(/\/tile\/(\d+)\/(\d+)\/(\d+)/);
    if (m) {
      const [, z, y, x] = m.map(Number);
      return { basemap, z, x, y, tileId: `${basemap}_${z}_${x}_${y}` };
    }

    m = url.pathname.match(/\/(\d+)\/(\d+)\/(\d+)\.png/);
    if (m) {
      const [, z, x, y] = m.map(Number);
      return { basemap, z, x, y, tileId: `${basemap}_${z}_${x}_${y}` };
    }

    return null;
  } catch { return null; }
}

function getIndexedDB() {
  if (dbInstance) return Promise.resolve(dbInstance);

  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('accessedAt', 'accessedAt', { unique: false });
        store.createIndex('z', 'z', { unique: false });
      }
    };

    req.onsuccess = (e) => {
      dbInstance = e.target.result;
      resolve(dbInstance);
    };

    req.onerror = (e) => {
      console.warn('[SW-IDB] Tile cache DB open error:', e.target.error);
      reject(e.target.error);
    };
  });
}

async function getTileFromIDB(tileId) {
  try {
    const db = await getIndexedDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(tileId);
      req.onsuccess = () => {
        const record = req.result;
        if (record && record.blob) {
          record.accessedAt = Date.now();
          store.put(record);
          resolve(record);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function saveTileToIDB(tileId, z, blob) {
  if (z < CACHE_ZOOM_MIN || z > CACHE_ZOOM_MAX) return;

  try {
    const db = await getIndexedDB();
    const now = Date.now();

    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record = {
        id: tileId,
        z,
        blob,
        size: blob.size,
        contentType: blob.type || 'image/png',
        timestamp: now,
        accessedAt: now
      };
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.onerror = () => reject(tx.error);
    });

    if (!isPruning && Date.now() - lastPruneTime > PRUNE_THROTTLE_MS) {
      lastPruneTime = Date.now();
      setTimeout(() => pruneIDBTilesSafe(), 250);
    }
  } catch {
    // Silent fail on quota or write error
  }
}

async function pruneIDBTilesSafe() {
  if (isPruning) return;
  isPruning = true;

  try {
    const db = await getIndexedDB();

    const { items, totalBytes, count } = await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('accessedAt');
      const items = [];
      let totalBytes = 0;

      const req = index.openCursor();
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          const { id, size } = cursor.value;
          items.push({ id, size: size || 0 });
          totalBytes += (size || 0);
          cursor.continue();
        } else {
          resolve({ items, totalBytes, count: items.length });
        }
      };
      req.onerror = () => resolve({ items: [], totalBytes: 0, count: 0 });
    });

    if (totalBytes <= MAX_TILE_CACHE_BYTES && count <= MAX_TILE_COUNT) return;

    const targetBytes = MAX_TILE_CACHE_BYTES * TARGET_PRUNE_RATIO;
    const targetCount = Math.floor(MAX_TILE_COUNT * TARGET_PRUNE_RATIO);
    const idsToDelete = [];
    let runningBytes = totalBytes;
    let runningCount = count;

    for (const item of items) {
      if (runningBytes <= targetBytes && runningCount <= targetCount) break;
      idsToDelete.push(item.id);
      runningBytes -= item.size;
      runningCount--;
    }

    if (idsToDelete.length === 0) return;

    await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      let pending = idsToDelete.length;
      const done = () => { if (--pending === 0) resolve(); };
      idsToDelete.forEach(id => {
        const req = store.delete(id);
        req.onsuccess = done;
        req.onerror = done;
      });
      tx.onerror = () => resolve();
    });

    console.log(`[SW-IDB] 🧹 Pruned ${idsToDelete.length} old tiles → ${(runningBytes / 1024 / 1024).toFixed(1)} MB / ${runningCount} tiles remaining`);

  } catch (e) {
    console.warn('[SW-IDB] Prune error:', e);
  } finally {
    isPruning = false;
  }
}


// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 2: SMART ASSET CACHE (Network-First local + SWR for CDN)
// ═══════════════════════════════════════════════════════════════════════════════

const CACHE_NAME = 'berem-smart-cache-v19';

// Domains that should NEVER be cached
const BYPASS_DOMAINS = [
  'accounts.google.com',
  'ssl.gstatic.com',
  'project-osrm.org',
  'router.project-osrm.org'
];

// Domains that are CDN libraries (Stale-While-Revalidate)
const CDN_DOMAINS = [
  'unpkg.com',
  'cdnjs.cloudflare.com',
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'ka-f.fontawesome.com',
  'kit.fontawesome.com',
  'cdn.tailwindcss.com'
];

/**
 * Classify a request into one of: 'bypass' | 'tile' | 'cdn' | 'local'
 */
function classifyRequest(request) {
  if (request.method !== 'GET') return 'bypass';

  try {
    const url = new URL(request.url);

    // Skip non-http
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'bypass';

    // Skip auth & OSRM
    if (BYPASS_DOMAINS.some(d => url.hostname.includes(d))) return 'bypass';

    // ── BYPASS ALL REST API ENDPOINTS (/api/*) — MUST ALWAYS BE LIVE NETWORK ONLY ──
    if (url.pathname.startsWith('/api/') || url.searchParams.has('_t')) return 'bypass';

    // Map tiles handled separately
    if (parseTileUrl(request.url)) return 'tile';

    // CDN libraries
    if (CDN_DOMAINS.some(d => url.hostname.includes(d))) return 'cdn';

    // Everything else is local (same-origin HTML/JS/CSS/images)
    return 'local';
  } catch {
    return 'bypass';
  }
}

/**
 * NETWORK-FIRST strategy for local files (your own code).
 * - Always try the network first (instant on localhost).
 * - Save successful responses to cache.
 * - If network fails (offline), fall back to cache.
 * Result: Updates are ALWAYS immediate. Offline still works.
 */
async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);

  try {
    const networkResponse = await fetch(request, { cache: 'no-cache' });
    if (networkResponse && networkResponse.status === 200) {
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    // Network failed — try cache as offline fallback
    const cached = await cache.match(request);
    if (cached) return cached;

    // Nothing in cache either
    return new Response('Offline — no cached version available', {
      status: 503,
      headers: { 'Content-Type': 'text/plain' }
    });
  }
}

/**
 * STALE-WHILE-REVALIDATE strategy for CDN libraries.
 * - Instantly return cached version (fast load!).
 * - Simultaneously fetch fresh version in background.
 * - Next page load gets the updated version.
 * Result: Blazing fast load + libraries stay updated automatically.
 */
async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);

  // Background refresh — don't await this
  const fetchPromise = fetch(request).then(networkResponse => {
    if (networkResponse && networkResponse.status === 200) {
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  }).catch(() => null);

  // If we have a cached version, return it immediately (FAST!)
  if (cached) return cached;

  // No cache yet — must wait for network (first visit)
  const networkResponse = await fetchPromise;
  if (networkResponse) return networkResponse;

  return new Response('Resource unavailable', { status: 503 });
}


// Offline fallback SVG generator for map tiles
function getOfflineSvgTile(parsed) {
  const z = parsed?.z ?? '?', x = parsed?.x ?? '?', y = parsed?.y ?? '?';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    <rect width="256" height="256" fill="#080e1a"/>
    <path d="M0 0h256v256H0z" fill="none" stroke="rgba(56,189,248,0.15)" stroke-width="1"/>
    <path d="M0 128h256M128 0v256" stroke="rgba(56,189,248,0.08)" stroke-width="1" stroke-dasharray="4,4"/>
    <circle cx="128" cy="128" r="3" fill="rgba(56,189,248,0.4)"/>
    <text x="128" y="240" font-family="monospace" font-size="8.5" fill="rgba(148,163,184,0.4)" text-anchor="middle">OFFLINE - z${z} (${x},${y})</text>
  </svg>`.trim();
}

const PRECACHE_ASSETS = [
  './',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable.png',
  './index.html',
  './dashboard.html',
  './pengawas.html',
  './admin.html',
  './css/style.css',
  './css/enterprise.css',
  './js/app.js',
  './js/api.js',
  './js/map.js',
  './js/ui.js',
  './js/tile-cache.js',
  './js/charts.js',
  './js/command-palette.js',
  './js/overpass-service.js',
  './js/osrm-service.js',
  './js/filter-engine.js',
  './js/analytics-engine.js',
  './js/sync-stream.js'
];

// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 3: SERVICE WORKER LIFECYCLE & BACKGROUND ENGINE
// ═══════════════════════════════════════════════════════════════════════════════

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(PRECACHE_ASSETS).catch(err => {
        console.warn('[SW] Precache minor warning (non-fatal):', err);
      });
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter(k =>
            // Clean up ALL old cache versions EXCEPT map tile caches
            k.startsWith('berem-assets-') ||
            (k.startsWith('berem-smart-cache-') && k !== CACHE_NAME)
          )
          .map(k => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

// Background Sync API for offline queued mutations
self.addEventListener('sync', (event) => {
  console.log('[SW] 🔄 Background sync event fired:', event.tag);
  if (event.tag === 'berem-sync-outbox' || event.tag === 'sync-offline-logs') {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: 'TRIGGER_OFFLINE_SYNC', tag: event.tag });
        });
      })
    );
  }
});

// Native Push Notification Event
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_) {
    data = { title: 'BEREM GIS Alert', body: event.data ? event.data.text() : 'Notifikasi Operasional Masuk' };
  }

  const title = data.title || 'BEREM GIS Command Center';
  const options = {
    body: data.body || 'Pembaruan status pemeliharaan jalan diterima.',
    icon: data.icon || './icons/icon-192.png',
    badge: data.badge || './icons/icon-192.png',
    tag: data.tag || 'berem-push-alert',
    data: data.data || { url: './' },
    vibrate: [200, 100, 200],
    actions: [
      { action: 'open', title: 'Buka Aplikasi' },
      { action: 'dismiss', title: 'Tutup' }
    ]
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Notification Click Handler (Deep Link / Focus Open Tab)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;

  const urlToOpen = (event.notification.data && event.notification.data.url) ? event.notification.data.url : './';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(urlToOpen);
      }
    })
  );
});

// Inter-process messaging
self.addEventListener('message', (event) => {
  if (!event.data) return;

  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (event.data.type === 'PRUNE_TILE_CACHE') {
    if (!isPruning) {
      lastPruneTime = Date.now();
      pruneIDBTilesSafe();
    }
    return;
  }

  if (event.data.type === 'GET_CACHE_INFO') {
    event.ports?.[0]?.postMessage({
      cacheName: CACHE_NAME,
      precacheCount: PRECACHE_ASSETS.length,
      version: '16.0'
    });
  }
});


// ═══════════════════════════════════════════════════════════════════════════════
// SECTION 4: FETCH INTERCEPTOR (The Traffic Controller)
// ═══════════════════════════════════════════════════════════════════════════════

self.addEventListener('fetch', (event) => {
  const type = classifyRequest(event.request);

  // ── BYPASS: Auth, OSRM, non-GET → pass through to network directly ──
  if (type === 'bypass') return;

  // ── MAP TILES: IndexedDB cache engine ──
  if (type === 'tile') {
    const parsed = parseTileUrl(event.request.url);
    if (!parsed) return;

    const { tileId, z } = parsed;
    event.respondWith(
      (async () => {
        // 1. Cek IndexedDB utama (High Performance)
        const cached = await getTileFromIDB(tileId);
        if (cached && cached.blob) {
          return new Response(cached.blob, {
            status: 200,
            headers: {
              'Content-Type': cached.contentType || 'image/png',
              'X-Cache-Engine': `IndexedDB-Berem-GIS-v4 z${z}`
            }
          });
        }

        // 2. Cek CacheStorage fallback
        try {
          const tileCache = await caches.open('berem-gis-tiles-v2');
          const cacheMatch = await tileCache.match(event.request.url);
          if (cacheMatch) return cacheMatch;
        } catch (_) {}

        const tileRequest = new Request(event.request.url, {
          method: 'GET',
          credentials: 'omit',
          mode: 'cors'
        });

        try {
          const networkResponse = await fetch(tileRequest);
          if (networkResponse && (networkResponse.status === 200 || networkResponse.type === 'opaque')) {
            const clone = networkResponse.clone();
            clone.blob().then(blob => {
              if (blob && blob.size > 0) {
                saveTileToIDB(tileId, z, blob);
              }
            }).catch(() => {});
          }
          return networkResponse;
        } catch (fetchErr) {
          // 3. Network Offline & Cache Miss: Render cyber offline grid tile tanpa error
          return new Response(getOfflineSvgTile(parsed), {
            status: 200,
            headers: {
              'Content-Type': 'image/svg+xml',
              'Cache-Control': 'no-store',
              'X-Tile-Status': 'offline-fallback'
            }
          });
        }
      })()
    );
    return;
  }

  // ── CDN LIBRARIES: Stale-While-Revalidate (fast load + auto-update) ──
  if (type === 'cdn') {
    event.respondWith(staleWhileRevalidate(event.request));
    return;
  }

  // ── LOCAL FILES: Network-First (always fresh, cache as offline fallback) ──
  if (type === 'local') {
    event.respondWith(networkFirst(event.request));
    return;
  }
});
