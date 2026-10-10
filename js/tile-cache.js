/**
 * tile-cache.js - Super Advanced Offline Tile Storage & Hybrid Caching Engine
 * Uses CacheStorage API + IndexedDB (BEREM_TILE_CACHE_DB) for resilient offline GIS basemap tiles.
 * Fully synchronized with sw.js Service Worker.
 * Supports ESRI World Imagery Satellite & OpenStreetMap.
 */

const CACHE_NAME = 'berem-gis-tiles-v2';
const DB_NAME = 'BEREM_TILE_CACHE_DB';
const DB_VERSION = 1;
const DB_STORE = 'mapTiles';

// Ambon City Geographic Bounding Box for Pre-caching
export const AMBON_BBOX = {
  latMin: -3.7500, // South (Nusaniwe, Amahusu, Latuhalat)
  latMax: -3.6200, // North (Teluk Ambon, JMP, Passo)
  lonMin: 128.1000, // West (Laha, Bandara Pattimura)
  lonMax: 128.2500  // East (Batu Merah, Baguala, Galala)
};

class TileCacheEngine {
  constructor() {
    this.cacheAvailable = typeof caches !== 'undefined';
    this.db = null;
    this.dbReady = this.initIndexedDB();
    this.activeObjectUrls = new Set();
  }

  // Initialize IndexedDB (same database & store as sw.js)
  async initIndexedDB() {
    if (typeof indexedDB === 'undefined') return null;
    return new Promise((resolve) => {
      try {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(DB_STORE)) {
            const store = db.createObjectStore(DB_STORE, { keyPath: 'id' });
            store.createIndex('accessedAt', 'accessedAt', { unique: false });
            store.createIndex('z', 'z', { unique: false });
          }
        };
        request.onsuccess = (e) => {
          this.db = e.target.result;
          resolve(this.db);
        };
        request.onerror = () => {
          console.warn('[TileCache] IndexedDB open error, continuing with CacheStorage fallback.');
          resolve(null);
        };
      } catch (err) {
        console.warn('[TileCache] IndexedDB exception:', err);
        resolve(null);
      }
    });
  }

  // Parse or construct standard tileId (sat_z_x_y or osm_z_x_y)
  getTileId(url, coords) {
    let basemap = 'osm';
    if (url.includes('World_Imagery') || (url.includes('arcgisonline.com') && !url.includes('Street'))) {
      basemap = 'sat';
    }

    if (coords && typeof coords.z === 'number') {
      return `${basemap}_${coords.z}_${coords.x}_${coords.y}`;
    }

    try {
      const u = new URL(url);
      let m = u.pathname.match(/\/tile\/(\d+)\/(\d+)\/(\d+)/);
      if (m) {
        const [, z, y, x] = m.map(Number);
        return `${basemap}_${z}_${x}_${y}`;
      }
      m = u.pathname.match(/\/(\d+)\/(\d+)\/(\d+)(?:@[0-9a-zA-Z]+)?\.png/);
      if (m) {
        const [, z, x, y] = m.map(Number);
        return `${basemap}_${z}_${x}_${y}`;
      }
    } catch (_) {}

    return `${basemap}_${url.replace(/[^a-zA-Z0-9]/g, '_').slice(-40)}`;
  }

  // Offline SVG fallback grid tile
  getOfflineFallbackTile(coords = { z: 0, x: 0, y: 0 }) {
    const z = coords?.z ?? '?';
    const x = coords?.x ?? '?';
    const y = coords?.y ?? '?';
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
        <rect width="256" height="256" fill="#080e1a"/>
        <path d="M0 0h256v256H0z" fill="none" stroke="rgba(56,189,248,0.12)" stroke-width="1"/>
        <path d="M0 128h256M128 0v256" stroke="rgba(56,189,248,0.06)" stroke-width="1" stroke-dasharray="4,4"/>
        <circle cx="128" cy="128" r="2.5" fill="rgba(56,189,248,0.35)"/>
        <text x="128" y="240" font-family="monospace" font-size="8.5" fill="rgba(148,163,184,0.35)" text-anchor="middle">OFFLINE - z${z} (${x},${y})</text>
      </svg>
    `.trim();
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  // Fetch from CacheStorage or IndexedDB first, then network
  async getTileBlob(url, coords) {
    const tileId = this.getTileId(url, coords);
    const z = coords?.z || 12;

    // 1. Check CacheStorage (Fast)
    if (this.cacheAvailable) {
      try {
        const cache = await caches.open(CACHE_NAME);
        const match = await cache.match(url);
        if (match) {
          return await match.blob();
        }
      } catch (e) {
        // CacheStorage error, fallback to IDB
      }
    }

    // 2. Check IndexedDB BEREM_TILE_CACHE_DB
    await this.dbReady;
    if (this.db) {
      try {
        const blobFromDb = await new Promise((resolve) => {
          const tx = this.db.transaction(DB_STORE, 'readonly');
          const store = tx.objectStore(DB_STORE);
          const req = store.get(tileId);
          req.onsuccess = () => {
            const record = req.result;
            if (record && record.blob) {
              resolve(record.blob);
            } else {
              resolve(null);
            }
          };
          req.onerror = () => resolve(null);
        });
        if (blobFromDb) return blobFromDb;
      } catch (e) {
        // IndexedDB read error, continue
      }
    }

    // 3. Network Fetch (Cache Miss)
    if (typeof fetch !== 'undefined') {
      try {
        const response = await fetch(url, {
          mode: 'cors',
          cache: 'default',
          credentials: 'omit'
        });

        if (response && response.ok) {
          const blob = await response.blob();

          // Write to CacheStorage
          if (this.cacheAvailable) {
            caches.open(CACHE_NAME).then(cache => {
              try {
                cache.put(url, new Response(blob, {
                  headers: { 'Content-Type': blob.type || 'image/png' }
                }));
              } catch (_) {}
            }).catch(() => {});
          }

          // Write to IndexedDB BEREM_TILE_CACHE_DB
          if (this.db) {
            try {
              const tx = this.db.transaction(DB_STORE, 'readwrite');
              const store = tx.objectStore(DB_STORE);
              store.put({
                id: tileId,
                z: z,
                blob: blob,
                size: blob.size,
                contentType: blob.type || 'image/png',
                timestamp: Date.now(),
                accessedAt: Date.now()
              });
            } catch (_) {}
          }

          return blob;
        }
      } catch (networkError) {
        // Network failed (offline or CORS block)
      }
    }

    return null;
  }

  // Convert GPS lat/lon to Slippy map tile coordinate (x, y)
  latLonToTile(lat, lon, zoom) {
    const n = Math.pow(2, zoom);
    const x = Math.floor((lon + 180) / 360 * n);
    const latRad = lat * Math.PI / 180;
    const y = Math.floor((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * n);
    return { x, y, z: zoom };
  }

  // Pre-cache tile pack for Kota Ambon (Nusaniwe to Teluk Ambon / Baguala)
  async downloadAmbonTilePack(options = {}) {
    const {
      minZoom = 11,
      maxZoom = 14,
      bbox = AMBON_BBOX,
      basemaps = ['sat', 'osm'],
      onProgress = null
    } = options;

    const urlsToFetch = [];

    for (let z = minZoom; z <= maxZoom; z++) {
      const nw = this.latLonToTile(bbox.latMax, bbox.lonMin, z);
      const se = this.latLonToTile(bbox.latMin, bbox.lonMax, z);

      const minX = Math.min(nw.x, se.x);
      const maxX = Math.max(nw.x, se.x);
      const minY = Math.min(nw.y, se.y);
      const maxY = Math.max(nw.y, se.y);

      for (let x = minX; x <= maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
          if (basemaps.includes('sat')) {
            // ESRI Satellite tile URL: /tile/{z}/{y}/{x}
            urlsToFetch.push({
              url: `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
              coords: { x, y, z },
              type: 'sat'
            });
          }
          if (basemaps.includes('osm')) {
            // CARTO Voyager tile URL: /{z}/{x}/{y}.png
            urlsToFetch.push({
              url: `https://a.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}.png`,
              coords: { x, y, z },
              type: 'osm'
            });
          }
        }
      }
    }

    const total = urlsToFetch.length;
    let completed = 0;
    let totalBytes = 0;
    const startTime = Date.now();

    console.log(`🗺️ [TilePack] Memulai download ${total} tiles peta Kota Ambon (Zoom ${minZoom}-${maxZoom})...`);

    // Worker pool concurrency = 6
    const CONCURRENCY = 6;
    let idx = 0;

    const worker = async () => {
      while (idx < urlsToFetch.length) {
        const item = urlsToFetch[idx++];
        try {
          const blob = await this.getTileBlob(item.url, item.coords);
          if (blob) {
            totalBytes += blob.size;
          }
        } catch (_) {}
        completed++;
        if (typeof onProgress === 'function') {
          const percent = Math.round((completed / total) * 100);
          onProgress({
            current: completed,
            total,
            percent,
            totalBytes,
            totalBytesMb: (totalBytes / (1024 * 1024)).toFixed(1),
            status: completed === total ? 'done' : 'downloading'
          });
        }
      }
    };

    const workers = [];
    for (let i = 0; i < Math.min(CONCURRENCY, total); i++) {
      workers.push(worker());
    }
    await Promise.all(workers);

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`✅ [TilePack] Selesai! ${completed}/${total} tiles (${(totalBytes / (1024 * 1024)).toFixed(1)} MB) tersimpan di IndexedDB dalam ${elapsed}s.`);

    return {
      success: true,
      totalTiles: completed,
      totalBytes,
      totalBytesMb: (totalBytes / (1024 * 1024)).toFixed(1),
      elapsedSec: elapsed
    };
  }

  // Get cache statistics
  async getCacheStats() {
    let count = 0;
    let totalBytes = 0;

    // Check IndexedDB
    await this.dbReady;
    if (this.db) {
      try {
        const idbCount = await new Promise((resolve) => {
          const tx = this.db.transaction(DB_STORE, 'readonly');
          const store = tx.objectStore(DB_STORE);
          const req = store.count();
          req.onsuccess = () => resolve(req.result || 0);
          req.onerror = () => resolve(0);
        });
        count += idbCount;
      } catch (_) {}
    }

    // Check CacheStorage
    if (this.cacheAvailable) {
      try {
        const cache = await caches.open(CACHE_NAME);
        const keys = await cache.keys();
        count = Math.max(count, keys.length);
      } catch (e) {}
    }

    return {
      cachedTilesCount: count,
      isOfflineReady: count > 0,
      totalBytes,
      totalBytesMb: (totalBytes / (1024 * 1024)).toFixed(1)
    };
  }

  // Clear tile cache
  async clearTileCache() {
    if (this.cacheAvailable) {
      try {
        await caches.delete(CACHE_NAME);
      } catch (_) {}
    }
    await this.dbReady;
    if (this.db) {
      try {
        const tx = this.db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).clear();
      } catch (_) {}
    }
  }
}

export const BeremTileCache = new TileCacheEngine();

/**
 * Custom Leaflet Offline Cached TileLayer
 * Intercepts tile creation to check local cache storage first before network fetch.
 */
export function createCachedTileLayer(urlPattern, options = {}) {
  if (typeof L === 'undefined') {
    throw new Error('Leaflet L is not loaded yet');
  }

  const CachedTileLayerClass = L.TileLayer.extend({
    createTile: function(coords, done) {
      const tile = document.createElement('img');

      L.DomEvent.on(tile, 'load', L.Util.bind(this._tileOnLoad, this, done, tile));
      L.DomEvent.on(tile, 'error', L.Util.bind(this._tileOnError, this, done, tile));

      if (this.options.crossOrigin || this.options.crossOrigin === '') {
        tile.crossOrigin = this.options.crossOrigin === true ? '' : this.options.crossOrigin;
      }

      tile.alt = '';
      tile.setAttribute('role', 'presentation');
      tile._coords = coords;

      const tileUrl = this.getTileUrl(coords);

      // Offline-First Tile Fetching
      BeremTileCache.getTileBlob(tileUrl, coords).then(blob => {
        if (blob) {
          const objectUrl = URL.createObjectURL(blob);
          tile.dataset.blobUrl = objectUrl;
          tile.src = objectUrl;
        } else {
          // If offline and not in cache, render cyber offline grid tile
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            tile.removeAttribute('crossorigin');
            tile.src = BeremTileCache.getOfflineFallbackTile(coords);
          } else {
            // Direct fallback to online URL
            tile.src = tileUrl;
          }
        }
      }).catch(() => {
        tile.src = tileUrl;
      });

      return tile;
    },

    _tileOnLoad: function(done, tile) {
      // Retain blobUrl while tile is mounted in Leaflet DOM to prevent blank repaints
      L.TileLayer.prototype._tileOnLoad.call(this, done, tile);
    },

    _tileOnError: function(done, tile, e) {
      // If error loading online tile, fallback to offline grid tile
      if (!tile.dataset.hasFallback) {
        tile.dataset.hasFallback = '1';
        tile.removeAttribute('crossorigin');
        tile.src = BeremTileCache.getOfflineFallbackTile(tile._coords);
        return;
      }
      L.TileLayer.prototype._tileOnError.call(this, done, tile, e);
    },

    _removeTile: function(key) {
      const tile = this._tiles[key]?.el;
      if (tile && tile.dataset && tile.dataset.blobUrl) {
        try {
          URL.revokeObjectURL(tile.dataset.blobUrl);
        } catch (_) {}
      }
      L.TileLayer.prototype._removeTile.call(this, key);
    }
  });

  return new CachedTileLayerClass(urlPattern, {
    maxZoom: 19,
    keepBuffer: 16,
    updateWhenIdle: false,
    updateWhenZooming: true,
    crossOrigin: true,
    ...options
  });
}

/**
 * Creates standardized ESRI World Imagery (Satellite) and OpenStreetMap (OSM)
 * pair with offline caching pre-configured.
 */
export function createBasemapPair(options = {}) {
  const satellite = createCachedTileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {
      attribution: '&copy; Esri World Imagery',
      maxZoom: 19,
      ...options
    }
  );

  const osm = createCachedTileLayer(
    'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
      subdomains: 'abcd',
      maxZoom: 19,
      ...options
    }
  );

  return { satellite, osm };
}

// Expose globally for vanilla scripts
if (typeof window !== 'undefined') {
  window.BeremTileCache = BeremTileCache;
  window.createCachedTileLayer = createCachedTileLayer;
  window.createBasemapPair = createBasemapPair;
}
