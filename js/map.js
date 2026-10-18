/**
 * map.js - Super Advanced & Robust Enterprise Web GIS Engine
 * Modules: Leaflet Multi-Basemap Engine, Dynamic Polylines, OSRM Road Matching,
 * Waypoint Pins, STA Markers, Bounding Box Spatial Filter, Live Cursor Coordinates HUD.
 */

import { osrmService } from './osrm-service.js';
import { createBasemapPair } from './tile-cache.js';

export class BeremMap {
  constructor(mapContainerId, onSegmentClick, onSpatialFilterChange, onSegmentHover2s, onSegmentHoverEnd) {
    this.mapContainerId = mapContainerId;
    this.onSegmentClick = onSegmentClick;
    this.onSpatialFilterChange = onSpatialFilterChange;
    this.onSegmentHover2s = onSegmentHover2s;
    this.onSegmentHoverEnd = onSegmentHoverEnd;
    this.hoverTimer = null;
    this.map = null;
    this.segmentsLayer = null;
    this.waypointsLayer = null;
    this.glowLayer = null;
    this.geofenceLayer = null;
    this.drawLayer = null;
    this.heatmapLayer = null;
    this.spatialBoundingPolygon = null;
    this.isDrawingBoundingBox = false;
    this.drawStartPoint = null;
    this.tempBoundingRect = null;
    this.segmentLayersMap = new Map();
    this.hasFittedBounds = false;
    this.currentSegments = [];
    this.currentTasks = [];
    this.currentWaypoints = [];
    this.roadTypeFilter = 'all';
    this.isInitialized = false;
    this._invalidateTimers = [];
    this._resizeObserver = null;
    this._onResize = null;
    this._moveEndTimer = null;
    this._moveEndHandler = null;

    // ── OPTIMASI: Index & Cache ─────────────────────────────────────────────
    // Index workLogs per segmentId agar filter O(1) bukan O(n) di tiap segmen
    this._workLogsIndexBySegment = new Map(); // segmentId → [logs]
    this._workLogsIndexByTaskId  = new Map(); // taskId    → [logs]
    // Cache hasil partitionRoadIntoIntervals per segmen
    // Key: `${seg.id}__${workLogsVersion}__${timeTravelOffsetDays}`
    this._partitionCache = new Map();
    this._workLogsVersion = 0;  // increment setiap setWorkLogs dipanggil
    // Debounce render agar tidak tumpuk saat filter berubah cepat
    this._renderDebounceTimer = null;
  }

  escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  async init() {
    console.log("🗺️ Menginisialisasi Super Robust Enterprise Web GIS Map with OSRM Routing & Offline Tile Caching...");

    // 1. Ensure Leaflet is loaded
    if (typeof L === 'undefined') {
      console.warn("Leaflet library belum terdeteksi di window.L, menunggu hingga termuat...");
      const loaded = await this.waitForLeaflet();
      if (!loaded || typeof L === 'undefined') {
        console.error("Leaflet library gagal dimuat!");
        return this;
      }
    }

    const container = document.getElementById(this.mapContainerId);
    if (!container) {
      console.error(`Container peta #${this.mapContainerId} tidak ditemukan di DOM!`);
      return this;
    }

    try {
      // 2. Instantiate Leaflet Map instance centered on the 3 OSRM coordinates
      this.map = L.map(this.mapContainerId, {
        center: [-3.65739, 128.19191],
        zoom: 12,
        zoomControl: false,
        attributionControl: false,
        preferCanvas: true
      });

      // 3. Multi-Basemap Suite with Offline-First Tile Caching (ESRI Satelit & CARTO OSM)
      this.baseLayers = createBasemapPair();

      // Add active basemap layer (satellite by default)
      this.baseLayers.satellite.addTo(this.map).setOpacity(1);
      this.currentBasemapKey = 'satellite';

      // 4. Setup Unified Dock Controls (Zoom In/Out + Basemap Switcher)
      this.setupDockMapControls();

      // 5. Initialize Feature Layers
      this.glowLayer = L.layerGroup().addTo(this.map);
      this.segmentsLayer = L.layerGroup().addTo(this.map);
      this.hotspotLayer = L.layerGroup().addTo(this.map);
      
      // MarkerCluster Layer for Pins
      this.markerClusterLayer = L.markerClusterGroup({
        disableClusteringAtZoom: 16, // Disable clustering when zoomed in close enough
        spiderfyOnMaxZoom: false,
        showCoverageOnHover: false,
        maxClusterRadius: 60, // Distance to cluster
        iconCreateFunction: function(cluster) {
          const count = cluster.getChildCount();
          return L.divIcon({
            html: `<div style="background-color: #38bdf8; color: white; width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: bold; border: 2px solid white; box-shadow: 0 0 10px #38bdf8; font-size: 0.8rem;">${count}</div>`,
            className: 'berem-cluster-icon',
            iconSize: [32, 32],
            iconAnchor: [16, 16]
          });
        }
      }).addTo(this.map);

      this.waypointsLayer = L.layerGroup().addTo(this.map);
      this.geofenceLayer = L.layerGroup().addTo(this.map);
      this.drawLayer = L.layerGroup().addTo(this.map);
      this.heatmapLayer = L.layerGroup().addTo(this.map);

      // 6. Setup Interactive Tools
      this.setupBoundingBoxDrawer();
      this.setupLiveCoordinateHUD();
      this.setupResizeSentinel();

      this.isInitialized = true;
      console.log("✅ Super Robust Enterprise Web GIS Map Berhasil Dikonfigurasi!");

      // 7. Staggered Invalidate Size triggers to guarantee zero-blank map
      this.triggerInvalidateSequence();

    } catch (err) {
      console.error("Gagal menginisialisasi Leaflet Map:", err);
    }

    return this;
  }

  waitForLeaflet(maxRetries = 25) {
    return new Promise((resolve) => {
      let retries = 0;
      const interval = setInterval(() => {
        if (typeof L !== 'undefined') {
          clearInterval(interval);
          resolve(true);
        } else if (++retries >= maxRetries) {
          clearInterval(interval);
          console.error("Timeout menunggu pemuatan library Leaflet.js");
          resolve(false);
        }
      }, 150);
    });
  }

  resetToDefaultView() {
    if (this.map) {
      this.map.setView([-3.65739, 128.19191], 12);
      const hud = document.getElementById('map-coord-hud');
      if (hud) hud.innerHTML = '🛰️ Lat: -3.65739 | Lng: 128.19191 | Zoom: 12';
      this.triggerInvalidateSequence();
    }
  }

  setupDockMapControls() {
    const btnDefaultView = document.getElementById('btn-map-default-view');
    if (btnDefaultView) {
      btnDefaultView.onclick = (e) => {
        e.preventDefault();
        this.resetToDefaultView();
      };
    }
    // Zoom In / Out Buttons
    const btnZoomIn = document.getElementById('btn-map-zoom-in');
    const btnZoomOut = document.getElementById('btn-map-zoom-out');

    if (btnZoomIn) {
      btnZoomIn.onclick = (e) => {
        e.preventDefault();
        if (this.map) this.map.zoomIn();
      };
    }

    if (btnZoomOut) {
      btnZoomOut.onclick = (e) => {
        e.preventDefault();
        if (this.map) this.map.zoomOut();
      };
    }

    // Basemap Switcher Buttons
    const basemapButtons = document.querySelectorAll('.btn-dock-basemap');
    basemapButtons.forEach(btn => {
      btn.onclick = (e) => {
        e.preventDefault();
        const key = btn.dataset.basemap;
        if (key) this.switchBasemap(key);
      };
    });

    // Road Type Filter Buttons (Semua / Rutin / Non-Rutin)
    const roadTypeButtons = document.querySelectorAll('.btn-dock-filter[data-roadtype]');
    roadTypeButtons.forEach(btn => {
      btn.onclick = (e) => {
        e.preventDefault();
        const type = btn.dataset.roadtype;
        if (type) {
          if (window.beremApp?.setMapRoadTypeFilter) {
            window.beremApp.setMapRoadTypeFilter(type);
          } else {
            this.setRoadTypeFilter(type);
          }
        }
      };
    });
  }

  setRoadTypeFilter(type = 'all') {
    this.roadTypeFilter = type;
    this.updateRoadTypeFilterUI(type);
    this.renderSegments(this.currentSegments, this.currentTasks, type);
  }

  updateRoadTypeFilterUI(type = 'all') {
    const btnAll = document.getElementById('btn-map-filter-all');
    const btnRoutine = document.getElementById('btn-map-filter-routine');
    const btnNonRoutine = document.getElementById('btn-map-filter-non-routine');
    if (btnAll) btnAll.classList.toggle('active', type === 'all');
    if (btnRoutine) btnRoutine.classList.toggle('active', type === 'routine');
    if (btnNonRoutine) btnNonRoutine.classList.toggle('active', type === 'non_routine');
    const select = document.getElementById('filter-roadtype');
    if (select) select.value = type;
  }

  switchBasemap(targetKey) {
    if (!this.baseLayers || !this.baseLayers[targetKey] || this.currentBasemapKey === targetKey) return;

    // Lazily attach layer to map on first switch so inactive layers don't load tiles at boot
    const targetLayer = this.baseLayers[targetKey];
    if (!this.map.hasLayer(targetLayer)) {
      targetLayer.addTo(this.map);
    }

    // Zero-DOM-Destroy Opacity Transition (Instant 0ms)
    Object.keys(this.baseLayers).forEach(key => {
      const layer = this.baseLayers[key];
      if (key === targetKey) {
        layer.setOpacity(1);
        layer.bringToBack();
      } else {
        if (this.map.hasLayer(layer)) {
          layer.setOpacity(0);
        }
      }
    });

    this.currentBasemapKey = targetKey;

    // Update dock basemap buttons UI
    const buttons = document.querySelectorAll('.btn-dock-basemap');
    buttons.forEach(btn => {
      btn.classList.toggle('active', btn.dataset.basemap === targetKey);
    });
  }

  triggerInvalidateSequence() {
    if (!this.map) return;
    if (this._invalidateTimers) {
      this._invalidateTimers.forEach(id => clearTimeout(id));
    }
    this._invalidateTimers = [];
    const delays = [50, 150, 350, 700, 1200, 2500];
    delays.forEach(d => {
      const timerId = setTimeout(() => {
        if (this.map) {
          this.map.invalidateSize();
        }
      }, d);
      this._invalidateTimers.push(timerId);
    });
  }

  setupResizeSentinel() {
    // 1. Window Resize
    if (this._onResize) {
      window.removeEventListener('resize', this._onResize);
    }
    this._onResize = () => {
      if (this.map) this.map.invalidateSize();
    };
    window.addEventListener('resize', this._onResize);

    // 2. ResizeObserver on Map Container
    const container = document.getElementById(this.mapContainerId);
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    if (container && window.ResizeObserver) {
      this._resizeObserver = new ResizeObserver(() => {
        if (this.map) this.map.invalidateSize();
      });
      this._resizeObserver.observe(container);
    }

    // 3. moveend debounce → trigger SW tile cache prune
    if (this._moveEndHandler) {
      this.map.off('moveend', this._moveEndHandler);
    }
    this._moveEndTimer = null;
    this._moveEndHandler = () => {
      clearTimeout(this._moveEndTimer);
      this._moveEndTimer = setTimeout(() => {
        if (navigator.serviceWorker && navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: 'PRUNE_TILE_CACHE' });
        }
      }, 2000);
    };
    this.map.on('moveend', this._moveEndHandler);
  }

  destroy() {
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    if (this._onResize) {
      window.removeEventListener('resize', this._onResize);
      this._onResize = null;
    }
    if (this._moveEndTimer) {
      clearTimeout(this._moveEndTimer);
      this._moveEndTimer = null;
    }
    if (this._invalidateTimers) {
      this._invalidateTimers.forEach(id => clearTimeout(id));
      this._invalidateTimers = [];
    }
    if (this.map) {
      if (this._moveEndHandler) {
        this.map.off('moveend', this._moveEndHandler);
        this._moveEndHandler = null;
      }
      this.map.remove();
      this.map = null;
    }
  }

  setupLiveCoordinateHUD() {
    if (!this.map) return;

    let hud = document.getElementById('map-coord-hud');
    if (!hud) {
      hud = document.createElement('div');
      hud.id = 'map-coord-hud';
      hud.className = 'map-coord-hud';
      hud.innerHTML = `🛰️ Lat: -3.65739 | Lng: 128.19191 | Zoom: 12`;
      const wrapper = document.querySelector('.map-wrapper') || document.getElementById(this.mapContainerId);
      if (wrapper) wrapper.appendChild(hud);
    }

    this.map.on('mousemove', (e) => {
      if (hud) {
        hud.innerHTML = `🛰️ Lat: ${e.latlng.lat.toFixed(5)} | Lng: ${e.latlng.lng.toFixed(5)} | Zoom: ${this.map.getZoom()}`;
      }
    });
  }

  // =========================================================================
  // TEMPORAL DEGRADATION & 1D LINEAR REFERENCING GIS ENGINE
  // =========================================================================

  setTimeTravelOffset(offsetDays) {
    this.timeTravelOffsetDays = Number(offsetDays) || 0;
    if (this.currentSegments && this.currentSegments.length > 0) {
      this.renderSegments(this.currentSegments, this.currentTasks);
    }
  }

  // 1D Haversine Distance helper (meters)
  getHaversineDistance(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  // Set System Settings and re-evaluate degradation cycles
  setSettings(settings) {
    this.systemSettings = settings;
    if (this.currentSegments && this.currentSegments.length > 0) {
      this.renderSegments(this.currentSegments, this.currentTasks);
    }
  }

  // Inject unified workLogs (from api.getWorkLogs) for unified SLD calculation
  setWorkLogs(workLogs) {
    // Only store approved/completed logs — the only ones that should reset SLD
    this.currentWorkLogs = (workLogs || []).filter(l =>
      l.status === 'approved' || l.status === 'completed'
    );

    // ── OPTIMASI: Bangun index O(n) sekali saat data masuk ─────────────────
    // Setelah ini, lookup per segmen jadi O(1) bukan O(n) di tiap render
    this._workLogsIndexBySegment.clear();
    this._workLogsIndexByTaskId.clear();

    for (const l of this.currentWorkLogs) {
      if (!l) continue;
      // Index by segmentId
      if (l.segmentId !== undefined && l.segmentId !== null) {
        const key = String(l.segmentId);
        if (!this._workLogsIndexBySegment.has(key)) this._workLogsIndexBySegment.set(key, []);
        this._workLogsIndexBySegment.get(key).push(l);
      }
      // Index by taskId
      if (l.taskId !== undefined && l.taskId !== null) {
        const key = String(l.taskId);
        if (!this._workLogsIndexByTaskId.has(key)) this._workLogsIndexByTaskId.set(key, []);
        this._workLogsIndexByTaskId.get(key).push(l);
      }
    }

    // Invalidate partition cache karena data log berubah
    this._workLogsVersion++;
    this._partitionCache.clear();
  }

  // Calculate Degradation Color Based on Days Elapsed & Active Segment Cycle or Global Settings Thresholds
  calculateDegradationColor(daysElapsed, cycleConfig = null) {
    const d = Math.max(0, daysElapsed);

    // 1. Resolve Thresholds: Priority given to Segment's custom cycleConfig, then Global Settings, then Default
    let freshDays = 15;
    let growthDays = 20;
    let warningDays = 25;
    let cycleDays = 30;

    if (cycleConfig && cycleConfig.isCustom) {
      freshDays = Number(cycleConfig.freshDays) || 15;
      cycleDays = Number(cycleConfig.cycleDays) || 30;
      growthDays = Number(cycleConfig.growthDays) || 20;
      warningDays = Number(cycleConfig.warningDays) || 25;
    } else if (this.systemSettings && this.systemSettings.degradationCycles) {
      const g = this.systemSettings.degradationCycles;
      freshDays = Number(g.freshDays) || 15;
      growthDays = Number(g.growthDays) || 20;
      warningDays = Number(g.warningDays) || 25;
      cycleDays = Number(g.cycleDays) || 30;
    }

    // 2. Resolve Palette Colors
    const colors = (this.systemSettings && this.systemSettings.colors) ? this.systemSettings.colors : {
      fresh: '#10b981',
      growth: '#eab308',
      warning: '#f97316',
      overdue: '#ef4444'
    };

    if (d <= freshDays) {
      return {
        color: colors.fresh || '#10b981',
        glow: 'rgba(16, 185, 129, 0.45)',
        label: `Bersih (0–${freshDays} Hari)`,
        statusKey: 'fresh'
      };
    }
    if (d <= growthDays) {
      return {
        color: colors.growth || '#eab308',
        glow: 'rgba(234, 179, 8, 0.45)',
        label: `Menurun (${freshDays + 1}–${growthDays} Hari)`,
        statusKey: 'growing'
      };
    }
    if (d <= warningDays) {
      return {
        color: colors.warning || '#f97316',
        glow: 'rgba(249, 115, 22, 0.45)',
        label: `Atensi (${growthDays + 1}–${warningDays} Hari)`,
        statusKey: 'warning'
      };
    }
    return {
      color: colors.overdue || '#ef4444',
      glow: 'rgba(239, 68, 68, 0.55)',
      label: `Kritis (≥${cycleDays} Hari)`,
      statusKey: 'overdue'
    };
  }

  // Precalculate cumulative scaled distances along coordinates to avoid redundant O(N) distance math across multiple interval slices
  getScaledCumulativeDistances(coordinates, totalDistanceM) {
    if (!coordinates || coordinates.length < 2) return { cumDist: [0], scale: 1, scaledCumDist: [0] };
    const cumDist = [0];
    let totalCalc = 0;
    for (let i = 1; i < coordinates.length; i++) {
      const d = this.getHaversineDistance(
        coordinates[i - 1][0], coordinates[i - 1][1],
        coordinates[i][0], coordinates[i][1]
      );
      totalCalc += d;
      cumDist.push(totalCalc);
    }
    const scale = totalCalc > 0 ? (totalDistanceM / totalCalc) : 1;
    const scaledCumDist = cumDist.map(d => d * scale);
    return { cumDist, scale, scaledCumDist };
  }

  // Linear Referencing Coordinate Slicer: Extracts physical sub-polyline coordinates along [startM, endM]
  sliceCoordinatesByMeters(coordinates, startM, endM, totalDistanceM, precalculatedScaledCumDist = null) {
    if (!coordinates || coordinates.length < 2) return coordinates || [];
    if (startM <= 0 && endM >= totalDistanceM) return coordinates;

    const scaledCumDist = precalculatedScaledCumDist || this.getScaledCumulativeDistances(coordinates, totalDistanceM).scaledCumDist;

    const sM = Math.max(0, Math.min(startM, totalDistanceM));
    const eM = Math.max(sM, Math.min(endM, totalDistanceM));

    const result = [];

    const interpolatePt = (idx, targetM) => {
      const d0 = scaledCumDist[idx - 1];
      const d1 = scaledCumDist[idx];
      const ratio = d1 > d0 ? (targetM - d0) / (d1 - d0) : 0;
      const p0 = coordinates[idx - 1];
      const p1 = coordinates[idx];
      return [
        p0[0] + (p1[0] - p0[0]) * ratio,
        p0[1] + (p1[1] - p0[1]) * ratio
      ];
    };

    let started = false;

    for (let i = 1; i < coordinates.length; i++) {
      const d0 = scaledCumDist[i - 1];
      const d1 = scaledCumDist[i];

      if (!started && sM >= d0 && sM <= d1) {
        result.push(interpolatePt(i, sM));
        started = true;
      }

      if (started && d1 > sM && d1 < eM) {
        result.push(coordinates[i]);
      }

      if (started && eM >= d0 && eM <= d1) {
        result.push(interpolatePt(i, eM));
        break;
      }
    }

    if (result.length < 2) {
      return [coordinates[0], coordinates[coordinates.length - 1]];
    }

    return result;
  }

  // Linear Referencing: Project a lat/lng point onto road coordinates and calculate meter offset [0, totalLen]
  getMeterPositionOnRoad(point, roadCoords, totalLen) {
    if (!point || !roadCoords || roadCoords.length < 2) return 0;
    const pLat = Array.isArray(point) ? Number(point[0]) : Number(point.lat);
    const pLng = Array.isArray(point) ? Number(point[1]) : Number(point.lng);
    if (isNaN(pLat) || isNaN(pLng)) return 0;

    let totalCalc = 0;
    const cumDist = [0];
    for (let i = 1; i < roadCoords.length; i++) {
      const pA = roadCoords[i - 1];
      const pB = roadCoords[i];
      const latA = Array.isArray(pA) ? Number(pA[0]) : Number(pA.lat);
      const lngA = Array.isArray(pA) ? Number(pA[1]) : Number(pA.lng);
      const latB = Array.isArray(pB) ? Number(pB[0]) : Number(pB.lat);
      const lngB = Array.isArray(pB) ? Number(pB[1]) : Number(pB.lng);
      const d = this.getHaversineDistance(latA, lngA, latB, lngB);
      totalCalc += d;
      cumDist.push(totalCalc);
    }
    if (totalCalc <= 0) return 0;
    const roadLen = Math.max(1, totalLen || totalCalc);
    const scale = roadLen / totalCalc;
    let bestMeter = 0;
    let minDistanceToSegment = Infinity;

    for (let i = 1; i < roadCoords.length; i++) {
      const pA = roadCoords[i - 1];
      const pB = roadCoords[i];
      const latA = Array.isArray(pA) ? Number(pA[0]) : Number(pA.lat);
      const lngA = Array.isArray(pA) ? Number(pA[1]) : Number(pA.lng);
      const latB = Array.isArray(pB) ? Number(pB[0]) : Number(pB.lat);
      const lngB = Array.isArray(pB) ? Number(pB[1]) : Number(pB.lng);

      const dx = lngB - lngA;
      const dy = latB - latA;
      const segLenSq = dx * dx + dy * dy;
      let t = 0;
      if (segLenSq > 0) {
        t = ((pLng - lngA) * dx + (pLat - latA) * dy) / segLenSq;
        t = Math.max(0, Math.min(1, t));
      }
      const projLat = latA + t * dy;
      const projLng = lngA + t * dx;
      const distToProj = this.getHaversineDistance(pLat, pLng, projLat, projLng);
      if (distToProj < minDistanceToSegment) {
        minDistanceToSegment = distToProj;
        const segMeter = (cumDist[i - 1] + (cumDist[i] - cumDist[i - 1]) * t) * scale;
        bestMeter = Math.max(0, Math.min(roadLen, segMeter));
      }
    }
    return bestMeter;
  }

  // 1D Interval Partitioning: Slices the road into contiguous intervals with timestamps & degradation colors
  // workLogs: flat approved workLogs array injected from app state — unified source of truth
  partitionRoadIntoIntervals(segment, tasks, timeTravelOffsetDays = 0, workLogs = null) {
    const totalLen = Math.max(1, segment.lengthMeter || 100);
    const cycleConfig = segment.cycleConfig || null;

    // ── CACHE CHECK (LRU) ───────────────────────────────────────────────────
    // Cache key mencakup: segId + versi data log + offset time travel
    const cacheKey = `${segment.id}__${this._workLogsVersion}__${timeTravelOffsetDays}`;
    if (this._partitionCache.has(cacheKey)) {
      const cached = this._partitionCache.get(cacheKey);
      // Re-insert to maintain LRU order (most recently used at the end)
      this._partitionCache.delete(cacheKey);
      this._partitionCache.set(cacheKey, cached);
      return cached;
    }

    // Reference time: waktu sistem saat ini + time travel offset
    const now = Date.now() + (timeTravelOffsetDays * 86400000);

    // Baseline pengerjaan terakhir: gunakan lastWorkDate sebagai acuan tunggal
    const workDateStr = segment.lastWorkDate || segment.lastWork;
    let baseDaysElapsed = 20; // Default: 20 hari lalu (Kritis) untuk data baru
    if (workDateStr) {
      const parsedWorkTime = new Date(workDateStr).getTime();
      if (!isNaN(parsedWorkTime)) {
        baseDaysElapsed = Math.max(0, Math.floor((now - parsedWorkTime) / 86400000));
      } else {
        baseDaysElapsed += timeTravelOffsetDays;
      }
    } else {
      baseDaysElapsed += timeTravelOffsetDays;
    }

    // ── UNIFIED LOG SOURCE (dengan Index O(1)) ──────────────────────────────
    // Gunakan index yang sudah dibangun di setWorkLogs() → lookup O(1) per segmen
    // Fallback ke filter O(n) hanya jika index belum tersedia (edge case)
    let logs = [];
    const segIdStr = String(segment.id);

    const hasIndex = this._workLogsIndexBySegment.size > 0 || this._workLogsIndexByTaskId.size > 0;

    if (hasIndex) {
      // O(1) lookup dari index
      const bySegment = this._workLogsIndexBySegment.get(segIdStr) || [];
      const rutinKey   = `RUTIN-${segIdStr}`;
      const byRutin    = this._workLogsIndexByTaskId.get(rutinKey) || [];

      // Log yang taskId-nya match ke task di segmen ini (via index)
      const segTaskIds = new Set(
        (tasks || [])
          .filter(t => String(t.segmentId) === segIdStr)
          .map(t => String(t.id))
      );
      const byTask = [];
      for (const [tid, tlogs] of this._workLogsIndexByTaskId) {
        if (segTaskIds.has(tid)) byTask.push(...tlogs);
      }

      // Gabungkan & deduplicate by log id (atau referensi objek)
      const seen = new Set();
      for (const l of [...bySegment, ...byRutin, ...byTask]) {
        const uid = l.id || l;
        if (!seen.has(uid)) { seen.add(uid); logs.push(l); }
      }
    } else {
      // Fallback: filter klasik O(n) — hanya jalan saat index belum dibangun
      const sourceLogs = (workLogs && Array.isArray(workLogs) && workLogs.length > 0)
        ? workLogs.filter(l => l && (l.status === 'approved' || l.status === 'completed'))
        : ((typeof window !== 'undefined' && window.beremApp?.activeLogs?.length > 0)
            ? window.beremApp.activeLogs.filter(l => l && (l.status === 'approved' || l.status === 'completed'))
            : (this.currentWorkLogs || []));

      if (sourceLogs.length > 0) {
        logs = sourceLogs.filter(l => {
          if (!l) return false;
          const matchSegment = String(l.segmentId) === segIdStr;
          const matchTask = l.taskId && (
            l.taskId === `RUTIN-${segIdStr}` ||
            (tasks || []).some(t => String(t.id) === String(l.taskId) && String(t.segmentId) === segIdStr)
          );
          return matchSegment || matchTask;
        });
      } else {
        // Fallback: embedded task.logs (always empty in current architecture, kept for safety)
        const segTask = (tasks || []).find(t => String(t.segmentId) === segIdStr);
        const embedded = segTask ? (segTask.logs || []) : [];
        logs = embedded.filter(l => !l.status || l.status === 'approved' || l.status === 'completed');
      }
    }

    if (logs.length === 0) {
      const colorInfo = this.calculateDegradationColor(baseDaysElapsed, cycleConfig);
      const result = [{
        startM: 0,
        endM: totalLen,
        lengthM: totalLen,
        daysElapsed: baseDaysElapsed,
        color: colorInfo.color,
        glow: colorInfo.glow,
        label: colorInfo.label,
        statusKey: colorInfo.statusKey,
        log: null,
        teamName: segment.assignedTo || '-'
      }];
      if (this._partitionCache.size >= 200) {
        const oldestKey = this._partitionCache.keys().next().value;
        if (oldestKey) this._partitionCache.delete(oldestKey);
      }
      this._partitionCache.set(cacheKey, result);
      return result;
    }

    // Sort chronologically (oldest first) — newer logs overwrite older slice state.
    // Use verifiedAt (QA approval time) as canonical reference for degradation reset.
    const sortedLogs = [...logs].sort((a, b) =>
      new Date(a.verifiedAt || a.executionDate || a.timestampIso || a.timestamp || a.startTime || 0) -
      new Date(b.verifiedAt || b.executionDate || b.timestampIso || b.timestamp || b.startTime || 0)
    );

    let intervals = [{
      startM: 0,
      endM: totalLen,
      daysElapsed: baseDaysElapsed,
      log: null
    }];

    let runningSequentialOffset = 0;

    sortedLogs.forEach(log => {
      let lStart = Number(log.startMeter);
      let lEnd = Number(log.endMeter);
      let hasExplicitBounds = !isNaN(lStart) && !isNaN(lEnd) && lEnd > lStart;

      // 1. GPS Cross-Track Projection if segment has coordinates
      if (!hasExplicitBounds && segment.coordinates && segment.coordinates.length >= 2) {
        const startPt = log.startCoords || (log.waypoints && log.waypoints[0] && [log.waypoints[0].lat, log.waypoints[0].lng]);
        const endPt = log.endCoords || (log.waypoints && log.waypoints[log.waypoints.length - 1] && [log.waypoints[log.waypoints.length - 1].lat, log.waypoints[log.waypoints.length - 1].lng]);
        if (startPt && endPt) {
          const mA = this.getMeterPositionOnRoad(startPt, segment.coordinates, totalLen);
          const mB = this.getMeterPositionOnRoad(endPt, segment.coordinates, totalLen);
          if (Math.abs(mA - mB) >= 10) {
            lStart = Math.min(mA, mB);
            lEnd = Math.max(mA, mB);
            hasExplicitBounds = true;
          }
        }
      }

      // 2. Sequential linear progression along corridor
      if (!hasExplicitBounds) {
        const dist = Math.max(1, Number(log.distanceMeters) || totalLen);
        lStart = runningSequentialOffset;
        lEnd = Math.min(totalLen, lStart + dist);
        runningSequentialOffset = (lEnd >= totalLen) ? 0 : lEnd;
      } else {
        runningSequentialOffset = Math.min(totalLen, lEnd);
      }

      lStart = Math.max(0, Math.min(lStart, totalLen));
      lEnd = Math.max(lStart, Math.min(lEnd, totalLen));

      // Canonical timestamp: verifiedAt (QA approval) > executionDate > timestamp (submit) > startTime > now
      const logTime = new Date(log.verifiedAt || log.executionDate || log.timestampIso || log.timestamp || log.startTime || log.endTime || now).getTime();
      const elapsed = Math.max(0, Math.floor((now - logTime) / 86400000));

      const newIntervals = [];

      intervals.forEach(inv => {
        if (inv.endM <= lStart || inv.startM >= lEnd) {
          newIntervals.push(inv);
        } else {
          if (inv.startM < lStart) {
            newIntervals.push({ startM: inv.startM, endM: lStart, daysElapsed: inv.daysElapsed, log: inv.log });
          }
          if (inv.endM > lEnd) {
            newIntervals.push({ startM: lEnd, endM: inv.endM, daysElapsed: inv.daysElapsed, log: inv.log });
          }
        }
      });

      newIntervals.push({
        startM: lStart,
        endM: lEnd,
        daysElapsed: elapsed,
        log: log
      });

      newIntervals.sort((a, b) => a.startM - b.startM);
      intervals = newIntervals;
    });

    const result = intervals.map(inv => {
      const colorInfo = this.calculateDegradationColor(inv.daysElapsed, cycleConfig);
      return {
        startM: Math.round(inv.startM),
        endM: Math.round(inv.endM),
        lengthM: Math.round(inv.endM - inv.startM),
        daysElapsed: inv.daysElapsed,
        color: colorInfo.color,
        glow: colorInfo.glow,
        label: colorInfo.label,
        statusKey: colorInfo.statusKey,
        log: inv.log,
        teamName: inv.log?.teamName || segment.assignedTo || '-'
      };
    });

    // Simpan ke cache sebelum return (LRU Eviction: max 200 items)
    if (this._partitionCache.size >= 200) {
      const oldestKey = this._partitionCache.keys().next().value;
      if (oldestKey) this._partitionCache.delete(oldestKey);
    }
    this._partitionCache.set(cacheKey, result);
    return result;
  }



  // Main GIS Rendering: Multi-Segment Temporal Degradation Lines (Clean solid lines, zero borders)
  // Public entry-point: simpan state sekarang, lalu debounce actual render
  // Debounce 16ms (1 frame) → cegah render tumpuk saat filter berubah rapid-fire
  renderSegments(segments, tasks, roadTypeFilter = null) {
    if (!this.map) return;
    // Update state segera (tidak di-delay)
    this.currentSegments = segments || [];
    if (tasks) this.currentTasks = tasks;
    if (roadTypeFilter !== null) this.roadTypeFilter = roadTypeFilter;

    // Debounce actual DOM render
    if (this._renderDebounceTimer) clearTimeout(this._renderDebounceTimer);
    this._renderDebounceTimer = setTimeout(() => {
      this._renderDebounceTimer = null;
      this._doRenderSegments();
    }, 16);
  }

  // Internal: actual rendering — hanya dipanggil dari renderSegments() setelah debounce
  _doRenderSegments() {
    if (!this.map) return;
    const filter = this.roadTypeFilter || 'all';

    const lineWeight = (this.systemSettings && this.systemSettings.gis && this.systemSettings.gis.lineWeight)
      ? Number(this.systemSettings.gis.lineWeight)
      : 6;

    this.glowLayer.clearLayers();
    this.segmentsLayer.clearLayers();
    if (this.hotspotLayer) this.hotspotLayer.clearLayers();
    if (this.markerClusterLayer) this.markerClusterLayer.clearLayers();

    if (this.waypointsLayer) this.waypointsLayer.clearLayers();
    this.segmentLayersMap.clear();

    const bounds = L.latLngBounds([]);

    this.currentSegments.forEach(seg => {
      const coords = seg.coordinates;
      if (!coords || coords.length === 0) return;

      const isRoutine = !seg.roadType || seg.roadType === 'routine';

      // Filter peruntukan jalur: Rutin vs Non-Rutin
      if (filter === 'routine' && !isRoutine) return;
      if (filter === 'non_routine' && isRoutine) return;

      const segTasks = (this.currentTasks || []).filter(t => String(t.segmentId) === String(seg.id));
      const activeTask = segTasks.find(t => {
        const st = (t.status || '').toLowerCase();
        return st !== 'approved' && st !== 'completed' && st !== 'selesai' && st !== 'valid';
      });

      // Prefer active task, then fallback to most recent task on segment
      const segTask = activeTask || (segTasks.length > 0 ? segTasks[segTasks.length - 1] : null);
      const isTaskFinished = segTask && ['approved', 'completed', 'selesai', 'valid'].includes((segTask.status || '').toLowerCase());
      const hasExecutiveHotspot = segTask && !isTaskFinished && (
        (segTask.executiveDirectives && segTask.executiveDirectives.hasDirective) ||
        segTask.taskType === 'LEADERSHIP_URGENT' ||
        segTask.taskType === 'EMERGENCY_BKO' ||
        !!segTask.directiveIssuedBy
      );

      let hotspotIssuer = 'Admin Pusat Berem';
      if (segTask) {
        const raw = segTask.directiveIssuedBy || segTask.executiveDirectives?.issuedBy;
        if (raw && raw !== 'Kepala Dinas DLHP Kota Ambon' && raw !== 'Pimpinan') {
          hotspotIssuer = raw;
        } else {
          hotspotIssuer = 'Admin Pusat Berem';
        }
      }

      // 1. Partition segment into intervals based on supervisor logs & temporal degradation (Bersih, Menurun, Atensi, Kritis)
      const intervals = this.partitionRoadIntoIntervals(seg, this.currentTasks, this.timeTravelOffsetDays, this.currentWorkLogs);
      const subPolylines = [];
      const segLength = seg.lengthMeter || 100;
      const { scaledCumDist } = this.getScaledCumulativeDistances(coords, segLength);

      intervals.forEach((inv) => {
        const subCoords = this.sliceCoordinatesByMeters(coords, inv.startM, inv.endM, segLength, scaledCumDist);
        if (!subCoords || subCoords.length < 2) return;

        // Clean, crisp degradation polyline (Semua jalur mengikuti warna siklus hari)
        const subLine = L.polyline(subCoords, {
          color: inv.color,
          weight: lineWeight,
          opacity: 1.0,
          dashArray: (!isRoutine && !activeTask) ? '6, 6' : undefined,
          lineCap: 'round',
          lineJoin: 'round',
          className: `berem-polyline degradation-${inv.statusKey} ${!isRoutine ? 'road-non-routine' : 'road-routine'}`
        });

        const typeBadge = isRoutine 
          ? `<span class="badge badge-cyan" style="font-size:0.60rem; padding: 1px 5px;">🔄 Rutin</span>`
          : (activeTask 
              ? `<span class="badge badge-purple" style="font-size:0.60rem; padding: 1px 5px; background: rgba(168,85,247,0.2); border: 1px solid #a855f7; color: #d8b4fe;">⚡ Non-Rutin (SPK: ${activeTask.id})</span>`
              : `<span class="badge badge-purple" style="font-size:0.60rem; padding: 1px 5px; background: rgba(168,85,247,0.15); border: 1px solid rgba(168,85,247,0.4); color: #c084fc;">⚡ Non-Rutin</span>`);

        const hotspotBadge = hasExecutiveHotspot
          ? `<span class="badge badge-red" style="font-size:0.60rem; padding: 1px 5px; background: rgba(239,68,68,0.25); border: 1px solid #ef4444; color: #fca5a5;">🔥 Hotspot (${hotspotIssuer})</span>`
          : '';

        // Hover Tooltip Telemetry
        const tooltipContent = `
          <div class="degradation-telemetry-tooltip">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 3px;">
              <div class="tooltip-title font-bold text-white">${seg.name}</div>
              <div style="display: flex; gap: 4px; align-items: center;">${typeBadge} ${hotspotBadge}</div>
            </div>
            <div class="tooltip-sta font-mono text-cyan">Panjang Segmen: ${inv.lengthM} m (${Math.round(inv.startM)}m - ${Math.round(inv.endM)}m)</div>
            <div class="tooltip-status" style="color: ${inv.color}; font-weight: 700; margin-top: 2px;">
              ⏱️ ${inv.daysElapsed} Hari Lalu • ${inv.label}
            </div>
            <div class="tooltip-team text-xs text-muted">👥 ${inv.teamName}</div>
          </div>
        `;
        subLine.bindTooltip(tooltipContent, {
          sticky: true,
          direction: 'top',
          className: 'berem-custom-map-tooltip',
          offset: [0, -10]
        });

        // Sub-polyline events: clean elevation on hover
        subLine.on('mouseover', () => {
          subLine.setStyle({ weight: lineWeight + 3, opacity: 1.0 });
          subLine.bringToFront();
        });

        subLine.on('mouseout', () => {
          subLine.setStyle({ weight: lineWeight, opacity: 1.0 });
        });

        subLine.on('click', () => {
          if (this.onSegmentClick) this.onSegmentClick(seg);
        });

        this.segmentsLayer.addLayer(subLine);
        subPolylines.push(subLine);
      });

      // 2. Floating Road Name Label Marker
      const midIdx = Math.floor(coords.length / 2);
      const centerCoord = coords[midIdx];
      const lenM = Number(seg.lengthMeter ?? (seg.lengthKm ? seg.lengthKm * 1000 : (seg.length || 0))) || 0;
      const kmText = (lenM / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 3 });

      const labelIcon = L.divIcon({
        className: 'road-floating-label-wrapper',
        html: `
          <div class="road-name-floating-label" style="--road-color: #38bdf8;">
            <span class="road-floating-title">${hasExecutiveHotspot ? '🔥 ' : ''}${seg.name}</span>
            <span class="road-floating-meta">${lenM.toLocaleString('id-ID')} m (${kmText} km)</span>
          </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      });

      const labelMarker = L.marker(centerCoord, { icon: labelIcon, zIndexOffset: 800 });

      labelMarker.on('mouseover', () => {
        const el = labelMarker.getElement();
        if (el) el.classList.add('hover-show');
      });

      labelMarker.on('mouseout', () => {
        const el = labelMarker.getElement();
        if (el) el.classList.remove('hover-show');
      });

      labelMarker.on('click', () => {
        if (this.onSegmentClick) this.onSegmentClick(seg);
      });

      if (this.markerClusterLayer) {
        this.markerClusterLayer.addLayer(labelMarker);
      } else {
        this.segmentsLayer.addLayer(labelMarker);
      }

      this.segmentLayersMap.set(seg.id, { subPolylines, labelMarker, seg });
    });

    // 3. Render Manual / Custom Spatial Line Tasks on GIS Map (Mengikuti Warna Dasar Siklus Hari Bersih/Menurun/Atensi/Kritis)
    if (filter !== 'routine') {
      const customTasks = (this.currentTasks || []).filter(t => t.isCustomSpatial && t.coordinates && t.coordinates.length > 0);
      customTasks.forEach(task => {
        const coords = task.coordinates;
        if (!coords || coords.length < 2) return;

        coords.forEach(c => bounds.extend(c));

        // Hitung degradasi hari untuk Koridor Kustom Manual berdasarkan siklus hari sistem
        const now = Date.now() + ((this.timeTravelOffsetDays || 0) * 86400000);
        let daysElapsed = 0;

        // ── OPTIMASI: O(1) index lookup alih-alih O(n) filter ────────────────
        const taskIdStr = String(task.id);
        const byTaskId  = this._workLogsIndexByTaskId.get(taskIdStr) || [];
        const bySegId   = this._workLogsIndexBySegment.get(taskIdStr) || [];
        const taskLogs  = byTaskId.length > 0 ? byTaskId : bySegId;


        if (taskLogs.length > 0) {
          const latestLog = taskLogs.sort((a, b) => 
            new Date(b.verifiedAt || b.timestamp || b.startTime || 0) - 
            new Date(a.verifiedAt || a.timestamp || a.startTime || 0)
          )[0];
          const logTime = new Date(latestLog.verifiedAt || latestLog.timestamp || latestLog.startTime || now).getTime();
          daysElapsed = Math.max(0, Math.floor((now - logTime) / 86400000));
        } else {
          const taskDateStr = task.lastWorkDate || task.assignedDate || task.startTime || task.createdAt;
          if (taskDateStr) {
            const parsed = new Date(taskDateStr).getTime();
            if (!isNaN(parsed)) {
              daysElapsed = Math.max(0, Math.floor((now - parsed) / 86400000));
            } else {
              daysElapsed = 15;
            }
          } else {
            daysElapsed = 15;
          }
        }

        // Warna dasar degradasi siklus hari: Bersih, Menurun, Atensi, Kritis
        const colorInfo = this.calculateDegradationColor(daysElapsed, task.cycleConfig || null);
        const taskColor = colorInfo.color;

        // Glow Underlay
        const glowLine = L.polyline(coords, {
          color: taskColor,
          weight: lineWeight + 4,
          opacity: 0.35,
          lineCap: 'round',
          lineJoin: 'round'
        });
        this.glowLayer.addLayer(glowLine);

        // Primary Custom Polyline (Dashed to signify custom/non-routine corridor)
        const customPolyline = L.polyline(coords, {
          color: taskColor,
          weight: lineWeight,
          opacity: 1.0,
          dashArray: '8, 6',
          lineCap: 'round',
          lineJoin: 'round',
          className: `berem-custom-spatial-polyline degradation-${colorInfo.statusKey} road-non-routine`
        });

        const tooltipContent = `
          <div class="degradation-telemetry-tooltip">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 3px;">
              <div class="tooltip-title font-bold text-white">${task.segmentName || task.hotspotLocation || 'Koridor Kustom Manual'}</div>
              <span class="badge badge-purple" style="font-size:0.60rem; padding: 1px 5px; background: rgba(168,85,247,0.2); border: 1px solid #a855f7; color: #d8b4fe;">⚡ Non-Rutin (Kustom)</span>
            </div>
            <div class="tooltip-sta font-mono text-cyan">Target: ${task.targetLengthMeter || 0} m • SPK: ${task.id || '-'}</div>
            <div class="tooltip-status" style="color: ${taskColor}; font-weight: 700; margin-top: 2px;">
              ⏱️ ${daysElapsed} Hari Lalu • ${colorInfo.label}
            </div>
            <div class="tooltip-team text-xs text-muted">👥 ${task.teamName || 'Belum Ditugaskan'}</div>
          </div>
        `;
        customPolyline.bindTooltip(tooltipContent, {
          sticky: true,
          direction: 'top',
          className: 'berem-custom-map-tooltip',
          offset: [0, -10]
        });

        customPolyline.on('click', () => {
          if (window.beremApp?.openTaskDetailModal) {
            window.beremApp.openTaskDetailModal(task.id);
          }
        });

        this.segmentsLayer.addLayer(customPolyline);

        // Custom Pin / Label Marker
        const midIdx = Math.floor(coords.length / 2);
        const centerCoord = coords[midIdx];
        const customLabelIcon = L.divIcon({
          className: 'road-floating-label-wrapper',
          html: `
            <div class="road-name-floating-label" style="--road-color: ${taskColor}; border-color: ${taskColor};">
              <span class="road-floating-title">${task.segmentName || '📍 Koridor Kustom'}</span>
              <span class="road-floating-meta">${(task.targetLengthMeter || 0).toLocaleString('id-ID')} m • ${task.teamName || 'Regu'}</span>
            </div>
          `,
          iconSize: [0, 0],
          iconAnchor: [0, 0]
        });
        const customMarker = L.marker(centerCoord, { icon: customLabelIcon, zIndexOffset: 850 });
        customMarker.on('click', () => {
          if (window.beremApp?.openTaskDetailModal) {
            window.beremApp.openTaskDetailModal(task.id);
          }
        });

        if (this.markerClusterLayer) {
          this.markerClusterLayer.addLayer(customMarker);
        } else {
          this.segmentsLayer.addLayer(customMarker);
        }
      });
    }

    if (bounds.isValid() && !this.hasFittedBounds) {
      this.map.fitBounds(bounds, { padding: [50, 50], maxZoom: 18 });
      this.hasFittedBounds = true;
    }

    this.triggerInvalidateSequence();
  }

  fitAllBounds() {
    if (!this.map || !this.currentSegments || this.currentSegments.length === 0) return;
    const bounds = L.latLngBounds([]);
    this.currentSegments.forEach(s => {
      (s.coordinates || []).forEach(c => bounds.extend(c));
    });
    if (bounds.isValid()) {
      this.map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
    }
  }

  highlightSegment(segmentId) {
    this.focusSegment(segmentId);
  }

  focusSegment(segmentId) {
    const item = this.segmentLayersMap.get(segmentId);
    if (!item || !this.map) return;

    const coords = item.seg.coordinates;
    if (coords && coords.length > 0) {
      const bounds = L.latLngBounds(coords);
      this.map.fitBounds(bounds, { padding: [80, 80], maxZoom: 17 });

      // Clean pulse animation on subPolylines
      let count = 0;
      const interval = setInterval(() => {
        const w = count % 2 === 0 ? 10 : 6;
        (item.subPolylines || []).forEach(line => line.setStyle({ weight: w }));
        count++;
        if (count > 6) {
          clearInterval(interval);
          (item.subPolylines || []).forEach(line => line.setStyle({ weight: 6 }));
        }
      }, 250);
    }
  }

  createPopupContent(seg) {
    const statusMap = {
      approved: '<span class="badge badge-green">✓ Selesai & Valid</span>',
      in_progress: '<span class="badge badge-yellow">⚡ Sedang Dikerjakan</span>',
      waiting_approval: '<span class="badge badge-yellow blink">⏳ Menunggu Validasi</span>',
      pending: '<span class="badge badge-red">⚠️ Belum Ditangani</span>'
    };

    const segPhotos = [];
    const addSegP = (p) => {
      if (!p || typeof p !== 'string') return;
      let c = p.trim();
      if (!c) return;
      if (c.includes('photos.berem-gis.id/')) {
        c = `/api/photos?key=${encodeURIComponent(c.split('photos.berem-gis.id/')[1])}`;
      }
      if (!segPhotos.includes(c)) segPhotos.push(c);
    };
    if (Array.isArray(seg.photos)) seg.photos.forEach(addSegP);
    if (Array.isArray(seg.documentationPhotos)) seg.documentationPhotos.forEach(addSegP);
    addSegP(seg.beforePhoto);
    addSegP(seg.photoBefore);
    addSegP(seg.afterPhoto);
    addSegP(seg.photoAfter);

    let photosHtml = '';
    if (segPhotos.length > 0) {
      photosHtml = `
        <div class="popup-photos-row" style="display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px;">
          ${segPhotos.map((p, idx) => {
            const safeUrl = p.replace(/'/g, "\\'");
            return `
              <div class="popup-thumb" style="flex: 1; min-width: 60px; height: 52px; border-radius: 4px; overflow: hidden; position: relative; border: 1px solid rgba(255,255,255,0.15); background: #0f172a; cursor: pointer;" onclick="window.beremApp ? window.beremApp.previewPhotoModal('${safeUrl}', ${idx + 1}, ${segPhotos.length}) : window.open('${safeUrl}', '_blank')">
                <img src="${p}" alt="Foto #${idx + 1}" style="width: 100%; height: 100%; object-fit: cover;">
                <span class="thumb-lbl" style="position: absolute; bottom: 2px; left: 2px; font-size: 7px; background: rgba(0,0,0,0.75); color: #38bdf8; padding: 1px 4px; border-radius: 2px;">#${idx + 1}</span>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else {
      photosHtml = `
        <div class="popup-photos-row">
          <div class="popup-thumb no-img" style="width: 100%;"><span>Belum ada foto dokumentasi</span></div>
        </div>
      `;
    }

    const segLenM = Number(seg.lengthMeter ?? (seg.lengthKm ? seg.lengthKm * 1000 : (seg.length || 0))) || 0;
    const segKmText = (segLenM / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 3 });

    return `
      <div class="spatial-inspector-popup">
        <div class="popup-header">
          <div class="popup-title">${seg.name}</div>
          <div class="popup-sta font-mono">📏 ${segLenM.toLocaleString('id-ID')} Meter</div>
        </div>
        <div class="popup-status-row">
          ${statusMap[seg.status] || ''}
          <span class="popup-len font-mono">📏 ${segLenM.toLocaleString('id-ID')} m (${segKmText} km)</span>
        </div>
        <div class="popup-meta-grid">
          <div><strong>Kategori:</strong> ${seg.category || '-'}</div>
          <div><strong>Regu:</strong> ${seg.assignedTo || 'Belum ada'}</div>
          <div style="grid-column: span 2;"><strong>Pembaruan Terakhir:</strong> ${seg.lastUpdate || '-'}</div>
        </div>
        ${photosHtml}
        <div style="margin-top: 8px; text-align: center;">
          <button class="btn-action-primary" style="width: 100%; padding: 4px; font-size: 0.72rem;" onclick="window.beremApp.openSegmentModal('${seg.id}')">
            🔍 Inspeksi Ruas & Data Teknis
          </button>
        </div>
      </div>
    `;
  }

  showGeofenceRadius(latlng, radiusMeters = 200, label = 'Radius Pengerjaan (200m)') {
    if (!this.map) return;
    this.geofenceLayer.clearLayers();

    const circle = L.circle(latlng, {
      radius: radiusMeters,
      color: '#38bdf8',
      fillColor: '#38bdf8',
      fillOpacity: 0.15,
      weight: 2,
      dashArray: '6, 6'
    }).addTo(this.geofenceLayer);

    const marker = L.circleMarker(latlng, {
      radius: 8,
      color: '#ffffff',
      fillColor: '#0284c7',
      fillOpacity: 1,
      weight: 3
    }).addTo(this.geofenceLayer);

    marker.bindPopup(`<strong>${label}</strong><br>Radius Toleransi: ${radiusMeters} Meter`).openPopup();
    this.map.panTo(latlng);
  }

  clearGeofence() {
    if (this.geofenceLayer) {
      this.geofenceLayer.clearLayers();
    }
  }

  setupBoundingBoxDrawer() {
    if (!this.map) return;

    this.map.on('mousedown', (e) => {
      if (!this.isDrawingBoundingBox) return;
      this.map.dragging.disable();
      this.drawStartPoint = e.latlng;

      if (this.tempBoundingRect) {
        this.drawLayer.removeLayer(this.tempBoundingRect);
      }

      this.tempBoundingRect = L.rectangle([this.drawStartPoint, this.drawStartPoint], {
        color: '#38bdf8',
        weight: 2,
        fillColor: '#38bdf8',
        fillOpacity: 0.2,
        dashArray: '5, 5'
      }).addTo(this.drawLayer);
    });

    this.map.on('mousemove', (e) => {
      if (!this.isDrawingBoundingBox || !this.drawStartPoint || !this.tempBoundingRect) return;
      this.tempBoundingRect.setBounds(L.latLngBounds(this.drawStartPoint, e.latlng));
    });

    this.map.on('mouseup', (e) => {
      if (!this.isDrawingBoundingBox || !this.drawStartPoint) return;
      this.map.dragging.enable();

      const bounds = L.latLngBounds(this.drawStartPoint, e.latlng);
      this.spatialBoundingPolygon = bounds;
      this.drawStartPoint = null;
      this.isDrawingBoundingBox = false;

      const drawBtn = document.getElementById('btn-draw-bounds');
      if (drawBtn) drawBtn.classList.remove('active');

      if (this.onSpatialFilterChange) {
        this.onSpatialFilterChange(bounds);
      }
    });
  }

  setDrawingBoundingMode(enabled) {
    this.isDrawingBoundingBox = enabled;
    if (!this.map) return;
    if (enabled) {
      this.map.getContainer().style.cursor = 'crosshair';
    } else {
      this.map.getContainer().style.cursor = '';
    }
  }

  clearBoundingFilter() {
    this.spatialBoundingPolygon = null;
    if (this.drawLayer) {
      this.drawLayer.clearLayers();
    }
    this.tempBoundingRect = null;
    if (this.onSpatialFilterChange) {
      this.onSpatialFilterChange(null);
    }
  }

  static calculateDistanceMeters(lat1, lon1, lat2, lon2) {
    const R = 6371e3;
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
    const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
  }
}
