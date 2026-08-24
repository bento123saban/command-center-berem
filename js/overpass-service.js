/**
 * overpass-service.js - OpenStreetMap Overpass API Spatial Extractor
 * Extracts all connected roads, intersections, and alleys inside a bounding polygon / 4-point area.
 * Features:
 * 1. HTTP POST Transmission (eliminates HTTP GET 504 proxy timeouts)
 * 2. Strict Geometric Polygon Clipping (Ray-Casting & Line-Edge Intersection Trimming)
 * 3. 2-Tier Caching (In-Memory L1 + IndexedDB L2 Store)
 */

const OVERPASS_DB_NAME = 'BEREM_GIS_OVERPASS_CACHE_DB';
const OVERPASS_STORE_NAME = 'overpass_roads_cache';

class OverpassIndexedDBCache {
  constructor() {
    this.db = null;
    this.initPromise = this.initDB();
  }

  async initDB() {
    if (typeof window === 'undefined' || !window.indexedDB) return null;

    return new Promise((resolve) => {
      const request = indexedDB.open(OVERPASS_DB_NAME, 1);
      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(OVERPASS_STORE_NAME)) {
          db.createObjectStore(OVERPASS_STORE_NAME, { keyPath: 'cacheKey' });
        }
      };
      request.onsuccess = (event) => {
        this.db = event.target.result;
        resolve(this.db);
      };
      request.onerror = () => resolve(null);
    });
  }

  async get(cacheKey) {
    await this.initPromise;
    if (!this.db) return null;

    return new Promise((resolve) => {
      try {
        const tx = this.db.transaction([OVERPASS_STORE_NAME], 'readonly');
        const store = tx.objectStore(OVERPASS_STORE_NAME);
        const req = store.get(cacheKey);
        req.onsuccess = () => resolve(req.result ? req.result.data : null);
        req.onerror = () => resolve(null);
      } catch (e) {
        resolve(null);
      }
    });
  }

  async set(cacheKey, data) {
    await this.initPromise;
    if (!this.db) return false;

    return new Promise((resolve) => {
      try {
        const tx = this.db.transaction([OVERPASS_STORE_NAME], 'readwrite');
        const store = tx.objectStore(OVERPASS_STORE_NAME);
        store.put({
          cacheKey,
          data,
          createdAt: new Date().toISOString()
        });
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  }
}

export class OverpassService {
  constructor(endpoint = 'https://overpass-api.de/api/interpreter') {
    this.endpoint = endpoint;
    this.cache = new OverpassIndexedDBCache();
    this.memCache = new Map();
  }

  /**
   * Extract and strictly clip all road geometries within polygon points
   * @param {Array<[number, number]>} polygonPoints - Array of [lat, lng] points forming the polygon
   * @param {{ includeHighways: boolean, includeAlleys: boolean }} filterOptions - Road type parameter filters
   * @returns {Promise<{ lines: Array<{ id: number|string, name: string, type: string, coordinates: Array<[number, number]>, lengthMeter: number }>, totalDistanceMeters: number, waysCount: number, source: string }>}
   */
  async extractRoadsInArea(polygonPoints, filterOptions = { includeHighways: true, includeAlleys: true }) {
    if (!polygonPoints || polygonPoints.length < 3) {
      return { lines: [], totalDistanceMeters: 0, waysCount: 0, source: 'invalid_points' };
    }

    // Build filter string based on options
    const highwayTypes = [];
    if (filterOptions.includeHighways) {
      highwayTypes.push('primary', 'secondary', 'tertiary', 'trunk', 'residential', 'unclassified');
    }
    if (filterOptions.includeAlleys) {
      highwayTypes.push('service', 'living_street', 'track', 'pedestrian', 'path', 'footway');
    }

    const filterRegex = highwayTypes.length > 0 ? highwayTypes.join('|') : 'primary|secondary|tertiary|residential|service|unclassified';

    // Calculate Bounding Box coordinates
    let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
    polygonPoints.forEach(([lat, lng]) => {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    });

    const polyString = polygonPoints.map(([lat, lng]) => `${lat.toFixed(6)},${lng.toFixed(6)}`).join(';');
    const cacheKey = `overpass_clipped_v2:${polyString}:${filterRegex}`;

    // 1. Check In-Memory Cache (0ms)
    if (this.memCache.has(cacheKey)) {
      return { ...this.memCache.get(cacheKey), source: 'memory_cache' };
    }

    // 2. Check IndexedDB Persistent Cache (~1ms)
    const idbCached = await this.cache.get(cacheKey);
    if (idbCached) {
      this.memCache.set(cacheKey, idbCached);
      return { ...idbCached, source: 'indexeddb_cache' };
    }

    // 3. Build Overpass QL Query with 15s timeout
    const overpassQuery = `[out:json][timeout:15];
(
  way["highway"~"${filterRegex}"](${minLat.toFixed(6)},${minLng.toFixed(6)},${maxLat.toFixed(6)},${maxLng.toFixed(6)});
);
out geom;`;

    try {
      // Use HTTP POST with AbortController to avoid 504 Gateway Timeouts
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutId = controller ? setTimeout(() => controller.abort(), 12000) : null;

      const response = await fetch(this.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Accept': 'application/json'
        },
        body: `data=${encodeURIComponent(overpassQuery)}`,
        signal: controller ? controller.signal : undefined
      });

      if (timeoutId) clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`Overpass HTTP Status: ${response.status}`);
      }

      const json = await response.json();
      const lines = [];
      let totalMeters = 0;

      if (json && json.elements) {
        json.elements.forEach(el => {
          if (el.type === 'way' && el.geometry && el.geometry.length >= 2) {
            const rawCoords = el.geometry.map(g => [Number(g.lat.toFixed(6)), Number(g.lon.toFixed(6))]);
            
            // STRICT POLYGON CLIPPING: Only retain portions of the road strictly inside the polygon
            const clippedSegments = this.clipPolylineToPolygon(rawCoords, polygonPoints);

            clippedSegments.forEach((segCoords, segIdx) => {
              if (segCoords.length >= 2) {
                let wayLen = 0;
                for (let i = 0; i < segCoords.length - 1; i++) {
                  wayLen += this.calculateHaversine(segCoords[i], segCoords[i + 1]);
                }

                // Discard micro noise (< 2 meters)
                if (wayLen >= 2) {
                  totalMeters += wayLen;
                  const suffix = clippedSegments.length > 1 ? ` (Bagian ${segIdx + 1})` : '';
                  lines.push({
                    id: `${el.id}_${segIdx}`,
                    name: (el.tags?.name || (el.tags?.highway === 'service' ? 'Gang / Lorong Akses' : 'Ruas Jalan Tanpa Nama')) + suffix,
                    type: el.tags?.highway || 'road',
                    coordinates: segCoords,
                    lengthMeter: Math.round(wayLen)
                  });
                }
              }
            });
          }
        });
      }

      const result = {
        lines,
        totalDistanceMeters: Math.round(totalMeters),
        waysCount: lines.length,
        source: 'overpass_live_strictly_clipped'
      };

      // Save to L1 and L2 cache
      this.memCache.set(cacheKey, result);
      await this.cache.set(cacheKey, result);

      console.log(`🌐 Overpass API: ${lines.length} ruas jalan berhasil dipotong presisi di dalam poligon (Total: ${result.totalDistanceMeters} meter)`);
      return result;

    } catch (err) {
      console.warn('Overpass API fetch error, beralih ke perimeter poligon:', err.message);

      // Fallback: Return perimeter of the bounding polygon
      const fallbackLines = [];
      let fallbackMeters = 0;
      for (let i = 0; i < polygonPoints.length; i++) {
        const next = polygonPoints[(i + 1) % polygonPoints.length];
        const dist = this.calculateHaversine(polygonPoints[i], next);
        fallbackMeters += dist;
        fallbackLines.push({
          id: `poly_edge_${i + 1}`,
          name: `Batas Segmen ${i + 1}`,
          type: 'polygon_edge',
          coordinates: [polygonPoints[i], next],
          lengthMeter: Math.round(dist)
        });
      }

      return {
        lines: fallbackLines,
        totalDistanceMeters: Math.round(fallbackMeters),
        waysCount: fallbackLines.length,
        source: 'fallback_polygon'
      };
    }
  }

  /**
   * Ray-casting algorithm to test if a point is strictly inside a polygon
   */
  isPointInPolygon([lat, lng], polygon) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [xi, yi] = polygon[i];
      const [xj, yj] = polygon[j];
      const intersect = ((yi > lng) !== (yj > lng)) &&
        (lat < (xj - xi) * (lng - yi) / (yj - yi) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  /**
   * Line Segment to Line Segment intersection test
   */
  getLineSegmentIntersection([x1, y1], [x2, y2], [x3, y3], [x4, y4]) {
    const denom = (y4 - y3) * (x2 - x1) - (x4 - x3) * (y2 - y1);
    if (Math.abs(denom) < 1e-10) return null;

    const ua = ((x4 - x3) * (y1 - y3) - (y4 - y3) * (x1 - x3)) / denom;
    const ub = ((x2 - x1) * (y1 - y3) - (y2 - y1) * (x1 - x3)) / denom;

    if (ua >= 0 && ua <= 1 && ub >= 0 && ub <= 1) {
      return [
        Number((x1 + ua * (x2 - x1)).toFixed(6)),
        Number((y1 + ua * (y2 - y1)).toFixed(6))
      ];
    }
    return null;
  }

  /**
   * Strictly clips a polyline against a bounding polygon.
   * Returns array of contiguous coordinate sub-lines that lie completely inside the polygon.
   */
  clipPolylineToPolygon(coords, polygon) {
    if (!coords || coords.length < 2 || !polygon || polygon.length < 3) return [];
    const segments = [];
    let currentSegment = [];

    for (let i = 0; i < coords.length - 1; i++) {
      const p1 = coords[i];
      const p2 = coords[i + 1];
      const p1In = this.isPointInPolygon(p1, polygon);
      const p2In = this.isPointInPolygon(p2, polygon);

      // Collect all intersections along (p1, p2)
      const intersections = [];
      for (let j = 0; j < polygon.length; j++) {
        const edge1 = polygon[j];
        const edge2 = polygon[(j + 1) % polygon.length];
        const inter = this.getLineSegmentIntersection(p1, p2, edge1, edge2);
        if (inter) {
          const dx = p2[0] - p1[0];
          const dy = p2[1] - p1[1];
          const t = Math.abs(dx) > Math.abs(dy) ? (inter[0] - p1[0]) / dx : (inter[1] - p1[1]) / dy;
          intersections.push({ pt: inter, t });
        }
      }

      intersections.sort((a, b) => a.t - b.t);

      if (p1In && p2In) {
        // Both endpoints inside
        if (currentSegment.length === 0) currentSegment.push(p1);
        currentSegment.push(p2);
      } else if (p1In && !p2In) {
        // Exiting polygon
        if (currentSegment.length === 0) currentSegment.push(p1);
        if (intersections.length > 0) {
          currentSegment.push(intersections[0].pt);
        }
        segments.push(currentSegment);
        currentSegment = [];
      } else if (!p1In && p2In) {
        // Entering polygon
        if (intersections.length > 0) {
          currentSegment.push(intersections[intersections.length - 1].pt);
        }
        currentSegment.push(p2);
      } else {
        // Both endpoints outside, but may cross through polygon
        if (intersections.length >= 2) {
          segments.push([intersections[0].pt, intersections[intersections.length - 1].pt]);
        }
      }
    }

    if (currentSegment.length >= 2) {
      segments.push(currentSegment);
    }

    return segments;
  }

  calculateHaversine([lat1, lon1], [lat2, lon2]) {
    const R = 6371e3;
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
    const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
}

export const overpassService = new OverpassService();
