/**
 * tile-cache.js - Super Advance Offline Tile Storage & Hybrid Caching Engine
 * Uses CacheStorage API + IndexedDB for resilient offline GIS basemap tiles.
 * Supports ESRI World Imagery Satellite & OpenStreetMap.
 */

const CACHE_NAME = 'berem-gis-tiles-v2';
const DB_NAME = 'BeremGISOfflineTiles';
const DB_VERSION = 1;
const DB_STORE = 'tiles';

class TileCacheEngine {
  constructor() {
    this.cacheAvailable = typeof caches !== 'undefined';
    this.db = null;
    this.dbReady = this.initIndexedDB();
    this.objectUrls = new Set();
  }

  // Initialize IndexedDB fallback
  async initIndexedDB() {
    if (typeof indexedDB === 'undefined') return null;
    return new Promise((resolve) => {
      try {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(DB_STORE)) {
            db.createObjectStore(DB_STORE, { keyPath: 'url' });
          }
        };
        request.onsuccess = (e) => {
          this.db = e.target.result;
          resolve(this.db);
        };
        request.onerror = () => {
          console.warn('[TileCache] IndexedDB unavailable, continuing with CacheStorage only.');
          resolve(null);
        };
      } catch (err) {
        console.warn('[TileCache] IndexedDB init error:', err);
        resolve(null);
      }
    });
  }

  // Offline SVG fallback grid tile (rendered seamlessly when network is offline and tile is not cached)
  getOfflineFallbackTile(coords = { z: 0, x: 0, y: 0 }) {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
        <rect width="256" height="256" fill="#080e1a"/>
        <path d="M0 0h256v256H0z" fill="none" stroke="rgba(56,189,248,0.12)" stroke-width="1"/>
        <path d="M0 128h256M128 0v256" stroke="rgba(56,189,248,0.06)" stroke-width="1" stroke-dasharray="4,4"/>
        <circle cx="128" cy="128" r="2.5" fill="rgba(56,189,248,0.3)"/>
        <text x="128" y="240" font-family="monospace" font-size="8.5" fill="rgba(148,163,184,0.35)" text-anchor="middle">OFFLINE • z${coords.z} (${coords.x},${coords.y})</text>
      </svg>
    `.trim();
    return 'data:image/svg+xml;base64,' + (typeof btoa !== 'undefined' ? btoa(svg) : Buffer.from(svg).toString('base64'));
  }

  // 1. Fetch from CacheStorage or IndexedDB first, then network
  async getTileBlob(url, coords) {
    // A. Check CacheStorage (Primary)
    if (this.cacheAvailable) {
      try {
        const cache = await caches.open(CACHE_NAME);
        const match = await cache.match(url);
        if (match) {
          return await match.blob();
        }
      } catch (e) {
        // CacheStorage error, fallback to next
      }
    }

    // B. Check IndexedDB (Secondary)
    await this.dbReady;
    if (this.db) {
      try {
        const blobFromDb = await new Promise((resolve) => {
          const tx = this.db.transaction(DB_STORE, 'readonly');
          const store = tx.objectStore(DB_STORE);
          const req = store.get(url);
          req.onsuccess = () => resolve(req.result ? req.result.blob : null);
          req.onerror = () => resolve(null);
        });
        if (blobFromDb) return blobFromDb;
      } catch (e) {
        // IndexedDB read error, continue to network
      }
    }

    // C. Network Fetch (Cache Miss)
    if (typeof fetch !== 'undefined') {
      try {
        const response = await fetch(url, {
          mode: 'cors',
          cache: 'default',
          credentials: 'omit'
        });

        if (response && response.ok) {
          const blob = await response.blob();

          // Asynchronously write to CacheStorage (Primary)
          if (this.cacheAvailable) {
            caches.open(CACHE_NAME).then(cache => {
              try {
                cache.put(url, new Response(blob, {
                  headers: { 'Content-Type': blob.type || 'image/png' }
                }));
              } catch (err) {
                // Ignore write quota errors
              }
            }).catch(() => {});
          } else if (this.db) {
            // Asynchronously write to IndexedDB HANYA jika CacheStorage tidak tersedia
            try {
              const tx = this.db.transaction(DB_STORE, 'readwrite');
              const store = tx.objectStore(DB_STORE);
              store.put({
                url: url,
                blob: blob,
                timestamp: Date.now(),
                type: blob.type
              });
            } catch (err) {
              // Ignore IndexedDB write error
            }
          }

          return blob;
        }
      } catch (networkError) {
        // Network failed (offline or CORS block)
      }
    }

    // D. Return null to trigger fallback
    return null;
  }

  // Get cache statistics
  async getCacheStats() {
    let count = 0;
    if (this.cacheAvailable) {
      try {
        const cache = await caches.open(CACHE_NAME);
        const keys = await cache.keys();
        count = keys.length;
      } catch (e) {}
    }
    return {
      cachedTilesCount: count,
      isOfflineReady: count > 0
    };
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

      const tileUrl = this.getTileUrl(coords);

      // Offline-First Tile Fetching
      BeremTileCache.getTileBlob(tileUrl, coords).then(blob => {
        if (blob) {
          const objectUrl = URL.createObjectURL(blob);
          tile.src = objectUrl;
        } else {
          // If offline and not in cache, render cyber offline grid tile
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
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
      if (tile && tile.src && tile.src.startsWith('blob:')) {
        try { URL.revokeObjectURL(tile.src); } catch (_) {}
      }
      L.TileLayer.prototype._tileOnLoad.call(this, done, tile);
    },

    _tileOnError: function(done, tile, e) {
      if (tile && tile.src && tile.src.startsWith('blob:')) {
        try { URL.revokeObjectURL(tile.src); } catch (_) {}
      }
      // If error loading online tile, fallback to offline grid tile
      if (!tile.dataset.hasFallback) {
        tile.dataset.hasFallback = '1';
        tile.src = BeremTileCache.getOfflineFallbackTile();
        return;
      }
      L.TileLayer.prototype._tileOnError.call(this, done, tile, e);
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
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    {
      attribution: '&copy; OpenStreetMap contributors',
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
