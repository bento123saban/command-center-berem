/**
 * map.js - Super Advanced & Robust Enterprise Web GIS Engine
 * Modules: Leaflet Multi-Basemap Engine, Dynamic Polylines, OSRM Road Matching,
 * Waypoint Pins, STA Markers, Bounding Box Spatial Filter, Live Cursor Coordinates HUD.
 */

import { osrmService } from './osrm-service.js';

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
    this.currentWaypoints = [];
    this.isInitialized = false;
  }

  async init() {
    console.log("🗺️ Menginisialisasi Super Robust Enterprise Web GIS Map with OSRM Routing...");

    // 1. Ensure Leaflet is loaded
    if (typeof L === 'undefined') {
      console.warn("Leaflet library belum terdeteksi di window.L, menunggu hingga termuat...");
      await this.waitForLeaflet();
    }

    const container = document.getElementById(this.mapContainerId);
    if (!container) {
      console.error(`Container peta #${this.mapContainerId} tidak ditemukan di DOM!`);
      return this;
    }

    try {
      // 2. Instantiate Leaflet Map instance centered on the 3 OSRM coordinates
      this.map = L.map(this.mapContainerId, {
        center: [-3.6596, 128.1890],
        zoom: 18,
        zoomControl: false,
        attributionControl: false,
        preferCanvas: true
      });

      // 3. Multi-Basemap Suite (Zero-DOM-Destroy Opacity Switching & Persistent Tile Cache)
      this.baseLayers = {
        'satellite': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
          maxZoom: 19,
          keepBuffer: 12,
          updateWhenIdle: false,
          updateWhenZooming: true,
          attribution: '&copy; Esri World Imagery'
        }),
        'osm': L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          keepBuffer: 12,
          updateWhenIdle: false,
          updateWhenZooming: true,
          attribution: '&copy; OpenStreetMap contributors'
        })
      };

      // Add both basemap layers permanently to map so tiles are never destroyed from DOM/RAM
      this.baseLayers.satellite.addTo(this.map).setOpacity(1);
      this.baseLayers.osm.addTo(this.map).setOpacity(0);
      this.currentBasemapKey = 'satellite';

      // 4. Setup Unified Dock Controls (Zoom In/Out + Basemap Switcher)
      this.setupDockMapControls();

      // 5. Initialize Feature Layers
      this.glowLayer = L.layerGroup().addTo(this.map);
      this.segmentsLayer = L.layerGroup().addTo(this.map);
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

  setupDockMapControls() {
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
  }

  switchBasemap(targetKey) {
    if (!this.baseLayers || !this.baseLayers[targetKey] || this.currentBasemapKey === targetKey) return;

    // Zero-DOM-Destroy Opacity Transition (Instant 0ms)
    Object.keys(this.baseLayers).forEach(key => {
      if (key === targetKey) {
        this.baseLayers[key].setOpacity(1);
        this.baseLayers[key].bringToBack();
      } else {
        this.baseLayers[key].setOpacity(0);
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
    const delays = [50, 150, 350, 700, 1200, 2500];
    delays.forEach(d => {
      setTimeout(() => {
        if (this.map) {
          this.map.invalidateSize();
        }
      }, d);
    });
  }

  setupResizeSentinel() {
    // 1. Window Resize
    window.addEventListener('resize', () => {
      if (this.map) this.map.invalidateSize();
    });

    // 2. ResizeObserver on Map Container
    const container = document.getElementById(this.mapContainerId);
    if (container && window.ResizeObserver) {
      const ro = new ResizeObserver(() => {
        if (this.map) this.map.invalidateSize();
      });
      ro.observe(container);
    }
  }

  setupLiveCoordinateHUD() {
    if (!this.map) return;

    let hud = document.getElementById('map-coord-hud');
    if (!hud) {
      hud = document.createElement('div');
      hud.id = 'map-coord-hud';
      hud.className = 'map-coord-hud';
      hud.style.cssText = `
        position: absolute;
        bottom: 14px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(11, 17, 33, 0.88);
        backdrop-filter: blur(8px);
        border: 1px solid rgba(56, 189, 248, 0.3);
        border-radius: 20px;
        padding: 4px 14px;
        font-size: 0.72rem;
        font-family: 'JetBrains Mono', monospace;
        color: #38bdf8;
        z-index: 500;
        pointer-events: none;
        box-shadow: 0 4px 12px rgba(0,0,0,0.5);
      `;
      hud.innerHTML = `🛰️ Lat: -6.2000 | Lng: 106.8300 | Zoom: 12`;
      const wrapper = document.querySelector('.map-wrapper') || document.getElementById(this.mapContainerId);
      if (wrapper) wrapper.appendChild(hud);
    }

    this.map.on('mousemove', (e) => {
      if (hud) {
        hud.innerHTML = `🛰️ Lat: ${e.latlng.lat.toFixed(5)} | Lng: ${e.latlng.lng.toFixed(5)} | Zoom: ${this.map.getZoom()}`;
      }
    });
  }

  getStatusColor(status) {
    switch (status) {
      case 'approved':
        return { color: '#10B981', glow: 'rgba(16, 185, 129, 0.45)', label: 'Selesai & Valid (Hijau)' };
      case 'in_progress':
        return { color: '#F59E0B', glow: 'rgba(245, 158, 11, 0.45)', label: 'Sedang Dikerjakan (Kuning)' };
      case 'waiting_approval':
        return { color: '#FBBF24', glow: 'rgba(251, 191, 36, 0.7)', label: 'Menunggu Approval (Kuning)' };
      case 'pending':
      default:
        return { color: '#EF4444', glow: 'rgba(239, 68, 68, 0.5)', label: 'Belum Ditangani (Merah)' };
    }
  }

  renderSegments(segments) {
    if (!this.map) return;
    this.currentSegments = segments || [];

    this.glowLayer.clearLayers();
    this.segmentsLayer.clearLayers();
    if (this.waypointsLayer) this.waypointsLayer.clearLayers();
    this.segmentLayersMap.clear();

    const bounds = L.latLngBounds([]);

    this.currentSegments.forEach(seg => {
      const coords = seg.coordinates;
      if (!coords || coords.length === 0) return;

      const style = this.getStatusColor(seg.status);
      coords.forEach(c => bounds.extend(c));

      // 1. Glow Underlay Polyline
      const glowLine = L.polyline(coords, {
        color: style.glow,
        weight: 14,
        opacity: 0.75,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false
      });
      this.glowLayer.addLayer(glowLine);

      // 2. Core Road Polyline (Pure glowing vector line, click to open side panel)
      const isWaiting = seg.status === 'waiting_approval';
      const mainLine = L.polyline(coords, {
        color: style.color,
        weight: 6,
        opacity: 1.0,
        dashArray: isWaiting ? '8, 8' : (seg.status === 'in_progress' ? '12, 6' : null),
        lineCap: 'round',
        lineJoin: 'round',
        className: `berem-polyline ${seg.status}`
      });

      // 3. Floating Road Name Label Badge (Full name, distance subtitle, 70% opacity, 100% on hover)
      const midIdx = Math.floor(coords.length / 2);
      const centerCoord = coords[midIdx];
      const kmText = (seg.lengthMeter / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 3 });

      const labelIcon = L.divIcon({
        className: 'road-floating-label-wrapper',
        html: `
          <div class="road-name-floating-label" style="--road-color: ${style.color};">
            <span class="road-floating-title">${seg.name}</span>
            <span class="road-floating-meta">${seg.lengthMeter.toLocaleString('id-ID')} m (${kmText} km)</span>
          </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      });

      const labelMarker = L.marker(centerCoord, { icon: labelIcon, zIndexOffset: 800 });

      // Hover behavior: hide name label, elevate line, trigger 2-second hover timer
      const handleMouseOver = () => {
        mainLine.setStyle({ weight: 10, opacity: 1.0 });
        glowLine.setStyle({ weight: 22, opacity: 0.98 });
        mainLine.bringToFront();
        glowLine.bringToFront();
        labelMarker.setZIndexOffset(99999);
        
        // Hide name label on hover
        const el = labelMarker.getElement();
        if (el) el.classList.add('hover-hidden');

        // Start 2-second timer for automatic detail preview
        if (this.hoverTimer) clearTimeout(this.hoverTimer);
        this.hoverTimer = setTimeout(() => {
          if (this.onSegmentHover2s) {
            this.onSegmentHover2s(seg);
          }
        }, 2000);
      };

      const handleMouseOut = () => {
        // Clear 2-second timer immediately
        if (this.hoverTimer) {
          clearTimeout(this.hoverTimer);
          this.hoverTimer = null;
        }

        mainLine.setStyle({ weight: 6, opacity: 1.0 });
        glowLine.setStyle({ weight: 14, opacity: 0.75 });
        labelMarker.setZIndexOffset(800);

        // Restore name label
        const el = labelMarker.getElement();
        if (el) el.classList.remove('hover-hidden');

        // Close preview if not locked by click
        if (this.onSegmentHoverEnd) {
          this.onSegmentHoverEnd(seg);
        }
      };

      mainLine.on('mouseover', handleMouseOver);
      mainLine.on('mouseout', handleMouseOut);
      labelMarker.on('mouseover', handleMouseOver);
      labelMarker.on('mouseout', handleMouseOut);

      // Clicking road line or label cancels timer and opens locked side panel
      const handleClick = () => {
        if (this.hoverTimer) {
          clearTimeout(this.hoverTimer);
          this.hoverTimer = null;
        }
        if (this.onSegmentClick) {
          this.onSegmentClick(seg);
        }
      };

      mainLine.on('click', handleClick);
      labelMarker.on('click', handleClick);

      this.segmentsLayer.addLayer(mainLine);
      this.segmentsLayer.addLayer(labelMarker);
      this.segmentLayersMap.set(seg.id, { mainLine, glowLine, labelMarker, seg });
    });

    // Automatically frame all segments on first render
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
      this.map.fitBounds(bounds, { padding: [80, 80], maxZoom: 15 });
      item.mainLine.openPopup();

      // Flash pulse animation
      let count = 0;
      const interval = setInterval(() => {
        item.glowLine.setStyle({ weight: count % 2 === 0 ? 28 : 14, opacity: count % 2 === 0 ? 1 : 0.6 });
        count++;
        if (count > 6) {
          clearInterval(interval);
          item.glowLine.setStyle({ weight: 14, opacity: 0.75 });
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

    const beforeImg = seg.beforePhoto 
      ? `<div class="popup-thumb"><img src="${seg.beforePhoto}" alt="Before"><span class="thumb-lbl">BEFORE</span></div>` 
      : '<div class="popup-thumb no-img"><span>Belum ada foto</span></div>';

    const afterImg = seg.afterPhoto 
      ? `<div class="popup-thumb"><img src="${seg.afterPhoto}" alt="After"><span class="thumb-lbl">AFTER</span></div>` 
      : '<div class="popup-thumb no-img"><span>Menunggu selesai</span></div>';

    return `
      <div class="spatial-inspector-popup">
        <div class="popup-header">
          <div class="popup-title">${seg.name}</div>
          <div class="popup-sta">${seg.staStart} ➔ ${seg.staEnd}</div>
        </div>
        <div class="popup-status-row">
          ${statusMap[seg.status] || ''}
          <span class="popup-len font-mono">📏 ${(seg.lengthMeter).toLocaleString('id-ID')} m (${(seg.lengthMeter/1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} km)</span>
        </div>
        <div class="popup-meta-grid">
          <div><strong>Kategori:</strong> ${seg.category || '-'}</div>
          <div><strong>Regu:</strong> ${seg.assignedTo || 'Belum ada'}</div>
          <div style="grid-column: span 2;"><strong>Pembaruan Terakhir:</strong> ${seg.lastUpdate || '-'}</div>
        </div>
        <div class="popup-photos-row">
          ${beforeImg}
          ${afterImg}
        </div>
        <div style="margin-top: 8px; text-align: center;">
          <button class="btn-action-primary" style="width: 100%; padding: 4px; font-size: 0.72rem;" onclick="window.beremApp.openSegmentModal('${seg.id}')">
            🔍 Inspeksi Split Slider & Data Teknis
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
