/**
 * app.js - Enterprise Main Controller & Live Engine Orchestrator
 * Bootstraps Multi-View Workspace, Command Palette, GIS Engine, Charts, and Zero-Refresh Sync.
 */

import { api } from './api.js';
import { BeremMap } from './map.js';
import { BeremCharts } from './charts.js';
import { FilterEngine } from './filter-engine.js';
import { BeremUI } from './ui.js';
import { CommandPalette } from './command-palette.js';

class BeremEnterpriseApp {
  constructor() {
    this.map = null;
    this.charts = new BeremCharts();
    this.ui = new BeremUI();
    this.commandPalette = new CommandPalette(this);
    this.filterEngine = null;
    this.isSyncing = false;
    this.activeSegments = [];
    this.activeLogs = [];
    this.activeTeams = [];
    this.activeTasks = [];
    this.auditLogs = [];
  }

  async init() {
    console.log("🚀 Menginisialisasi Enterprise Command Center Perawatan Berem...");

    // 0. Register Enterprise GIS Tile Cache Service Worker (0ms Tile Reload & Offline Support)
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js')
        .then(() => console.log("⚡ Enterprise GIS Tile Cache Service Worker Terpasang!"))
        .catch(err => console.warn("ServiceWorker registration:", err));
    }

    // 1. Initialize UI with view change listener
    this.ui.init((viewId) => this.handleViewChanged(viewId));

    // 2. Initialize Filter Engine
    this.filterEngine = new FilterEngine(() => this.applyFiltersAndRefresh());
    window.beremFilter = {
      removeChip: (key) => {
        if (key === 'date') {
          this.filterEngine.setFilter('dateStart', '');
          this.filterEngine.setFilter('dateEnd', '');
        } else if (key === 'spatialBounds') {
          this.filterEngine.clearSpatialBounds();
          this.map.clearBoundingFilter();
        } else {
          this.filterEngine.setFilter(key, 'all');
        }
        this.syncFilterInputs();
      },
      clearAll: () => {
        this.filterEngine.resetAllFilters();
        this.map.clearBoundingFilter();
        this.syncFilterInputs();
      }
    };

    // 3. Initialize Web GIS Map
    this.map = new BeremMap(
      'map',
      (seg) => this.openSegmentModal(seg.id, true),
      (spatialBounds) => {
        this.filterEngine.setSpatialBounds(spatialBounds);
        this.ui.showToast(spatialBounds ? '📐 Area Spasial Bounding Box Diterapkan' : 'Filter Area Spasial Direset', 'info');
      },
      (seg) => this.openSegmentHoverPreview(seg.id),
      (seg) => this.ui.closeRoadDetailHoverPreview()
    );
    await this.map.init();

    // 4. Initialize Charts
    this.charts.init('chart-status', 'chart-category', 'chart-team', 'bi-chart-trend', 'bi-chart-radar');

    // 5. Initialize Command Palette (Ctrl+K)
    this.commandPalette.init();

    // 6. Setup Form Listeners & Shortcuts
    this.setupEventListeners();

    // 7. Initial Data Load & Render
    await this.refreshData();

    // 8. Zero-Refresh Event Stream & Polling Engine
    this.setupZeroRefreshEngine();

    console.log("✅ Enterprise Command Center Berem Suite Siap!");
  }

  async refreshData() {
    this.isSyncing = true;
    this.updateSyncStatusUI(true);

    try {
      this.activeSegments = await api.getSegments();
      this.activeWaypoints = await api.getWaypoints();
      this.activeLogs = await api.getWorkLogs();
      this.activeTeams = await api.getTeams();
      this.activeTasks = await api.getTasks();
      this.auditLogs = await api.getAuditLogs();

      this.applyFiltersAndRefresh();
    } catch (err) {
      console.error("Gagal sinkronisasi data:", err);
      this.ui.showToast("Gagal memperbarui data dari storage", "error");
    } finally {
      this.isSyncing = false;
      this.updateSyncStatusUI(false);
    }
  }

  applyFiltersAndRefresh() {
    const { filteredSegments, filteredLogs } = this.filterEngine.apply(this.activeSegments, this.activeLogs);

    // Update GIS Map with complete unified road segments and center marker
    this.map.renderSegments(filteredSegments);

    // Update KPIs
    this.ui.updateKPIs(filteredSegments, filteredLogs);

    // Update Charts
    this.charts.update(filteredSegments, filteredLogs, this.activeTeams);

    // Update Live Log Table
    this.ui.renderWorkLogsTable(filteredLogs, (log) => this.openLogDetailModal(log.id));

    // Update Active Filter Chips
    const chipsContainer = document.getElementById('active-filter-chips');
    this.filterEngine.renderActiveChips(chipsContainer);

    // Update Kanban View
    this.ui.renderKanbanBoard(filteredSegments, this.activeTasks, (seg) => this.openSegmentModal(seg.id));

    // Update Approval Desk View
    this.ui.renderApprovalDesk(this.activeLogs);

    // Update Fleet Hub View
    this.ui.renderFleetHub(this.activeTeams, filteredSegments, filteredLogs);

    // Update Master Database Grid View
    this.ui.renderMasterDatabaseTable(filteredSegments);

    // Update Audit Trail Ledger View
    this.ui.renderAuditTrail(this.auditLogs);
  }

  handleViewChanged(viewId) {
    if (viewId === 'gis') {
      [50, 150, 400, 800].forEach(delay => {
        setTimeout(() => {
          if (this.map && this.map.map) {
            this.map.map.invalidateSize();
          }
        }, delay);
      });
    }
  }

  switchView(viewId) {
    this.ui.switchView(viewId);
  }

  setupZeroRefreshEngine() {
    window.addEventListener('berem:data-changed', () => {
      this.refreshData();
    });

    setInterval(() => {
      if (!this.isSyncing) {
        this.refreshData();
      }
    }, 15000);
  }

  updateSyncStatusUI(isSyncing) {
    const syncIndicator = document.getElementById('sync-indicator');
    if (syncIndicator) {
      if (isSyncing) {
        syncIndicator.classList.add('syncing');
      } else {
        syncIndicator.classList.remove('syncing');
      }
    }
  }

  setupEventListeners() {
    window.beremApp = this;
    window.beremUI = this.ui;

    // Search Input in GIS Header with Integrated Inline Clear Button
    const searchInput = document.getElementById('search-input');
    const searchClearBtn = document.getElementById('btn-search-clear');

    if (searchInput) {
      const toggleClearBtn = () => {
        if (searchClearBtn) {
          searchClearBtn.style.display = searchInput.value.trim().length > 0 ? 'inline-flex' : 'none';
        }
      };

      searchInput.addEventListener('input', (e) => {
        toggleClearBtn();
        this.filterEngine.setFilter('keyword', e.target.value);
      });

      if (searchClearBtn) {
        searchClearBtn.addEventListener('click', (e) => {
          e.preventDefault();
          searchInput.value = '';
          toggleClearBtn();
          this.filterEngine.setFilter('keyword', '');
          searchInput.focus();
        });
      }
    }

    // Database Grid Search
    const dbSearchInput = document.getElementById('db-search-input');
    if (dbSearchInput) {
      dbSearchInput.addEventListener('input', (e) => {
        this.filterEngine.setFilter('keyword', e.target.value);
      });
    }

    // Off-Canvas Filter Drawer
    const filterToggleBtn = document.getElementById('btn-toggle-filter');
    const filterCloseBtn = document.getElementById('btn-close-filter');
    const filterDrawer = document.getElementById('offcanvas-filter');

    if (filterToggleBtn && filterDrawer) filterToggleBtn.addEventListener('click', () => filterDrawer.classList.add('open'));
    if (filterCloseBtn && filterDrawer) filterCloseBtn.addEventListener('click', () => filterDrawer.classList.remove('open'));

    // Road Detail Right Side Panel Close Button
    const btnCloseRoadDetail = document.getElementById('btn-close-road-detail');
    if (btnCloseRoadDetail) {
      btnCloseRoadDetail.addEventListener('click', () => this.ui.closeRoadDetailSidePanel());
    }

    // Filter selects
    const filterTeam = document.getElementById('filter-team');
    const filterCategory = document.getElementById('filter-category');
    const filterStatus = document.getElementById('filter-status');
    const filterDateStart = document.getElementById('filter-date-start');
    const filterDateEnd = document.getElementById('filter-date-end');
    const filterResetBtn = document.getElementById('btn-reset-filters');

    if (filterTeam) filterTeam.addEventListener('change', (e) => this.filterEngine.setFilter('team', e.target.value));
    if (filterCategory) filterCategory.addEventListener('change', (e) => this.filterEngine.setFilter('category', e.target.value));
    if (filterStatus) filterStatus.addEventListener('change', (e) => this.filterEngine.setFilter('status', e.target.value));
    if (filterDateStart) filterDateStart.addEventListener('change', (e) => this.filterEngine.setFilter('dateStart', e.target.value));
    if (filterDateEnd) filterDateEnd.addEventListener('change', (e) => this.filterEngine.setFilter('dateEnd', e.target.value));
    if (filterResetBtn) filterResetBtn.addEventListener('click', () => window.beremFilter.clearAll());

    // Admin Task Assignment Form Submit
    const assignForm = document.getElementById('form-task-assign');
    if (assignForm) {
      assignForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const segmentId = document.getElementById('assign-segment-select').value;
        const teamSelect = document.getElementById('assign-team-select');
        const teamId = teamSelect.value;
        const teamName = teamSelect.options[teamSelect.selectedIndex].text.split(' - ')[0];
        const category = document.getElementById('assign-category').value;
        const deadline = document.getElementById('assign-deadline').value;
        const staStart = document.getElementById('assign-sta-start').value;
        const staEnd = document.getElementById('assign-sta-end').value;
        const distance = parseInt(document.getElementById('assign-distance').value) || 1000;
        const notes = document.getElementById('assign-notes').value;

        await api.createTask({
          segmentId,
          teamId,
          teamName,
          category,
          deadline,
          staRange: `${staStart} - ${staEnd}`,
          targetLengthMeter: distance,
          notes
        });

        this.ui.closeModal('modal-task-assign');
        this.ui.showToast(`Penugasan berhasil diterbitkan untuk ${teamName}!`, 'success');
      });
    }

    // Master Database: Super Advanced Segment Form Submit
    const advSegmentForm = document.getElementById('form-advance-new-segment');
    if (advSegmentForm) {
      advSegmentForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = document.getElementById('adv-seg-name').value.trim();
        const remarks = document.getElementById('adv-seg-remarks').value.trim();
        
        // Collect checked activities
        const checkedActs = Array.from(document.querySelectorAll('input[name="adv-activity"]:checked')).map(cb => cb.value);
        if (checkedActs.length === 0) {
          this.ui.showToast("Pilih minimal satu kegiatan pemeliharaan!", "warning");
          return;
        }

        const distanceMeter = this.ui.advCalculatedDistance;
        let coords = this.ui.advCalculatedCoordinates;

        if (!coords || coords.length < 2 || distanceMeter <= 0) {
          this.ui.showToast("Pilih titik koordinat di peta terlebih dahulu hingga rute jalan terkalkulasi!", "warning");
          return;
        }

        const primaryCat = checkedActs[0];
        const staStart = "STA 00+000";
        const staEnd = `STA 00+${String(Math.round(distanceMeter)).padStart(3, '0')}`;

        // Build standard GeoJSON LineString Feature (100% Offline & Stored Locally)
        const geojson = {
          type: "Feature",
          properties: {
            name,
            staStart,
            staEnd,
            lengthMeter: Math.round(distanceMeter),
            category: primaryCat,
            activities: checkedActs
          },
          geometry: {
            type: "LineString",
            coordinates: coords.map(([lat, lng]) => [Number(lng.toFixed(6)), Number(lat.toFixed(6))])
          }
        };

        // Build structured list of every selected point clicked by user
        const waypointNodes = this.ui.advPoints.map((pt, idx) => ({
          no: idx + 1,
          lat: Number(pt[0].toFixed(6)),
          lng: Number(pt[1].toFixed(6)),
          label: idx === 0 ? 'Titik Awal (STA 00+000)' : (idx === this.ui.advPoints.length - 1 ? `Titik Akhir (${staEnd})` : `Titik Penanda ${idx + 1}`),
          isStart: idx === 0,
          isEnd: idx === this.ui.advPoints.length - 1
        }));

        await api.createSegment({
          name,
          staStart,
          staEnd,
          lengthMeter: Math.round(distanceMeter),
          category: primaryCat,
          activities: checkedActs,
          remarks: remarks || `Kegiatan: ${checkedActs.join(', ')}`,
          coordinates: coords, // Full OSRM physical curve polyline coordinates
          waypoints: this.ui.advPoints, // Raw array of clicked [lat, lng] points
          waypointNodes: waypointNodes, // Detailed structured array of all clicked points
          clickedPointsCount: this.ui.advPoints.length,
          geojson: geojson, // OGC GeoJSON Feature representation
          geometryType: "LineString",
          isOfflineGeometrySaved: true
        });

        this.ui.closeModal('modal-new-segment');
        this.ui.showToast(`Ruas baru "${name}" (${distanceMeter}m) & ${this.ui.advPoints.length} titik koordinat berhasil disimpan permanen!`, 'success');
      });
    }

    // Petugas Geofencing Check
    const btnCheckGeofence = document.getElementById('btn-petugas-check-geofence');
    if (btnCheckGeofence) {
      btnCheckGeofence.addEventListener('click', () => this.handlePetugasGeofencingCheck());
    }

    // Petugas Work Log Submit
    const formPetugas = document.getElementById('form-petugas-report');
    if (formPetugas) {
      formPetugas.addEventListener('submit', async (e) => {
        e.preventDefault();
        await this.handlePetugasSubmitReport();
      });
    }

    // Global Modal Close Buttons
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => {
        const modalId = btn.getAttribute('data-close-modal');
        this.ui.closeModal(modalId);
      });
    });

    // Reset Demo Data Button
    const btnResetData = document.getElementById('btn-reset-demo-data');
    if (btnResetData) {
      btnResetData.addEventListener('click', () => {
        if (confirm("Reset seluruh data ke kondisi awal demo enterprise?")) {
          api.resetData();
          this.ui.showToast("Database berhasil direset ke kondisi default.", "success");
        }
      });
    }

    // Live Simulation Button (Enterprise Feature)
    const btnSimulateLive = document.getElementById('btn-simulate-live');
    if (btnSimulateLive) {
      btnSimulateLive.addEventListener('click', () => this.handleSimulateLiveProgress());
    }
  }

  syncFilterInputs() {
    const filterTeam = document.getElementById('filter-team');
    const filterCategory = document.getElementById('filter-category');
    const filterStatus = document.getElementById('filter-status');
    const filterDateStart = document.getElementById('filter-date-start');
    const filterDateEnd = document.getElementById('filter-date-end');
    const searchInput = document.getElementById('search-input');
    const dbSearchInput = document.getElementById('db-search-input');

    const searchClearBtn = document.getElementById('btn-search-clear');

    if (filterTeam) filterTeam.value = this.filterEngine.filters.team;
    if (filterCategory) filterCategory.value = this.filterEngine.filters.category;
    if (filterStatus) filterStatus.value = this.filterEngine.filters.status;
    if (filterDateStart) filterDateStart.value = this.filterEngine.filters.dateStart;
    if (filterDateEnd) filterDateEnd.value = this.filterEngine.filters.dateEnd;
    if (searchInput) {
      searchInput.value = this.filterEngine.filters.keyword || '';
      if (searchClearBtn) {
        searchClearBtn.style.display = searchInput.value.trim().length > 0 ? 'inline-flex' : 'none';
      }
    }
    if (dbSearchInput) dbSearchInput.value = this.filterEngine.filters.keyword || '';
  }

  async handlePetugasGeofencingCheck() {
    const taskSelect = document.getElementById('petugas-task-select');
    const selectedOpt = taskSelect.options[taskSelect.selectedIndex];
    if (!selectedOpt || !selectedOpt.value) {
      this.ui.showToast("Pilih tugas terlebih dahulu sebelum cek GPS!", "warning");
      return;
    }

    const segId = selectedOpt.getAttribute('data-seg-id');
    const segment = await api.getSegmentById(segId);
    if (!segment || !segment.coordinates || segment.coordinates.length === 0) {
      this.ui.showToast("Data koordinat segmen tidak ditemukan", "error");
      return;
    }

    const statusBox = document.getElementById('petugas-geofence-status');
    const startWorkBtn = document.getElementById('btn-petugas-start-work');
    const targetCoord = segment.coordinates[Math.floor(segment.coordinates.length / 2)];

    statusBox.innerHTML = `
      <div class="font-semibold text-cyan animate-pulse">🛰️ Mengunci Koordinat Satelit GPS...</div>
      <div class="text-xs text-muted">Menghitung jarak spasial ke patok ${segment.staStart}...</div>
    `;

    setTimeout(() => {
      const simulatedLat = targetCoord[0] + 0.0001;
      const simulatedLng = targetCoord[1] + 0.0001;
      const distanceMeters = BeremMap.calculateDistanceMeters(simulatedLat, simulatedLng, targetCoord[0], targetCoord[1]);

      statusBox.className = 'geofence-status-box status-unlocked';
      statusBox.innerHTML = `
        <div class="font-semibold text-green">✅ Geofencing Valid (${distanceMeters.toFixed(1)}m dari Patok)</div>
        <div class="text-xs text-slate-300">
          Koordinat: <strong>${simulatedLat.toFixed(5)}, ${simulatedLng.toFixed(5)}</strong> (Akurasi Presisi ±3m).
        </div>
      `;

      if (startWorkBtn) startWorkBtn.disabled = false;

      document.getElementById('petugas-gps-lat').value = simulatedLat;
      document.getElementById('petugas-gps-lng').value = simulatedLng;
      document.getElementById('petugas-geofence-valid').value = "true";

      this.map.showGeofenceRadius(targetCoord, 200, `Lokasi Tugas: ${segment.name}`);
      this.ui.showToast("GPS Terverifikasi! Anda berada di radius lokasi pengerjaan.", "success");
    }, 1000);
  }

  async handlePetugasSubmitReport() {
    const taskSelect = document.getElementById('petugas-task-select');
    const selectedOpt = taskSelect.options[taskSelect.selectedIndex];
    const taskId = selectedOpt ? selectedOpt.value : null;
    const segId = selectedOpt ? selectedOpt.getAttribute('data-seg-id') : null;
    const teamName = document.getElementById('petugas-team-select').value;
    const category = document.getElementById('petugas-category').value;
    const staClaim = document.getElementById('petugas-sta-claim').value;
    const distanceMeters = parseInt(document.getElementById('petugas-distance').value) || 1000;
    const remarks = document.getElementById('petugas-remarks').value || 'Pekerjaan selesai sesuai SOP';
    const gpsLat = parseFloat(document.getElementById('petugas-gps-lat').value) || -6.2000;
    const gpsLng = parseFloat(document.getElementById('petugas-gps-lng').value) || 106.8300;
    const geofenceValid = document.getElementById('petugas-geofence-valid').value === "true";

    const segment = await api.getSegmentById(segId);

    const beforePhoto = segment ? segment.beforePhoto : '';
    const afterPhoto = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23132e22'/><text x='20' y='40' fill='%234ade80' font-size='16' font-family='sans-serif' font-weight='bold'>[FOTO AFTER] ${staClaim}</text><path d='M0,250 Q100,240 200,250 T400,245 L400,300 L0,300 Z' fill='%23166534'/><text x='20' y='80' fill='%23ffffff' font-size='14' font-family='sans-serif'>Kondisi: ${category} Selesai 100%</text><text x='20' y='110' fill='%2394a3b8' font-size='12' font-family='sans-serif'>Pelaksana: ${teamName}</text></svg>`;

    await api.submitWorkLog({
      taskId,
      segmentId: segId,
      segmentName: segment ? segment.name : 'Ruas Jalan',
      teamName,
      category,
      staClaim,
      distanceMeters,
      gpsLat,
      gpsLng,
      geofenceValid,
      remarks,
      beforePhoto,
      afterPhoto
    });

    this.ui.closeModal('modal-petugas-mobile');
    this.ui.showToast(`Laporan berhasil dikirim! Menunggu validasi di Meja Approval.`, 'success');
  }

  async handleApproveLog(logId) {
    await api.approveWorkLog(logId, 'Admin Pusat (Bambang)', 'Foto Before-After dan STA terverifikasi sesuai spesifikasi teknis.');
    this.ui.showToast(`Laporan ${logId} Disetujui! Segmen jalan berubah menjadi Hijau (Selesai).`, 'success');
  }

  async handleRejectLog(logId) {
    const reason = prompt("Masukkan alasan penolakan laporan:", "Foto hasil pengerjaan buram / elevasi rumput belum seragam");
    if (reason) {
      await api.rejectWorkLog(logId, 'Admin Pusat (Bambang)', reason);
      this.ui.showToast(`Laporan ${logId} Ditolak untuk revisi regu.`, 'warning');
    }
  }

  async handleDeleteSegment(segId) {
    if (confirm(`Yakin ingin menghapus segmen ${segId} dari Master Road Database?`)) {
      await api.deleteSegment(segId);
      this.ui.showToast(`Segmen ${segId} berhasil dihapus.`, 'success');
    }
  }

  // Enterprise Live Simulation: Generates automated crew activity
  async handleSimulateLiveProgress() {
    const pendingSeg = this.activeSegments.find(s => s.status === 'pending');
    if (pendingSeg) {
      await api.createTask({
        segmentId: pendingSeg.id,
        teamId: "TEAM-A",
        teamName: "Regu Alpha (Budi S.)",
        category: pendingSeg.category || "Potong Rumput",
        staRange: `${pendingSeg.staStart} - ${pendingSeg.staEnd}`,
        targetLengthMeter: pendingSeg.lengthMeter,
        deadline: new Date(Date.now() + 3600000 * 4).toISOString().replace('T', ' ').slice(0, 16),
        notes: "Simulasi penugasan otomatis sistem"
      });
      this.ui.showToast(`[Simulasi] Menerbitkan penugasan untuk ${pendingSeg.name}`, 'info');
    } else {
      const inProgSeg = this.activeSegments.find(s => s.status === 'in_progress');
      if (inProgSeg) {
        await api.submitWorkLog({
          segmentId: inProgSeg.id,
          segmentName: inProgSeg.name,
          teamName: inProgSeg.assignedTo || "Regu Beta",
          category: inProgSeg.category || "Bersih Lumut",
          staClaim: `${inProgSeg.staStart} - ${inProgSeg.staEnd}`,
          distanceMeters: inProgSeg.lengthMeter,
          gpsLat: inProgSeg.coordinates[0][0],
          gpsLng: inProgSeg.coordinates[0][1],
          geofenceValid: true,
          remarks: "Pengerjaan selesai tuntas melalui simulasi armada",
          beforePhoto: inProgSeg.beforePhoto,
          afterPhoto: `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300'><rect width='400' height='300' fill='%23132e22'/><text x='20' y='50' fill='%234ade80' font-size='16'>[AFTER] Selesai Simulasi</text></svg>`
        });
        this.ui.showToast(`[Simulasi] Laporan baru masuk dari ${inProgSeg.name}`, 'success');
      } else {
        this.ui.showToast("Semua segmen sudah tuntas dikerjakan!", "info");
      }
    }
  }

  // Slide-out Road Detail Inspector Panel (Click-Locked)
  async openSegmentModal(segmentId, isLocked = true) {
    const seg = await api.getSegmentById(segmentId);
    if (!seg) return;

    this.ui.openRoadDetailSidePanel(seg, isLocked);
  }

  // Hover Preview (> 2 seconds hover)
  async openSegmentHoverPreview(segmentId) {
    const seg = await api.getSegmentById(segmentId);
    if (!seg) return;

    this.ui.openRoadDetailSidePanel(seg, false);
  }

  async openLogDetailModal(logId) {
    const logs = await api.getWorkLogs();
    const log = logs.find(l => l.id === logId);
    if (!log) return;

    const modal = document.getElementById('modal-log-detail');
    if (!modal) return;

    document.getElementById('modal-log-id').textContent = log.id;
    document.getElementById('modal-log-segment').textContent = log.segmentName;
    document.getElementById('modal-log-team').textContent = log.teamName;
    document.getElementById('modal-log-category').textContent = log.category;
    document.getElementById('modal-log-sta').textContent = log.staClaim;
    document.getElementById('modal-log-distance').textContent = `${(log.distanceMeters || 0).toLocaleString('id-ID')} m`;
    document.getElementById('modal-log-time').textContent = `${log.startTime} - ${log.endTime}`;
    document.getElementById('modal-log-verifier').textContent = `${log.verifiedBy} (${log.verifiedAt})`;
    document.getElementById('modal-log-remarks').textContent = log.remarks || '-';

    const sliderWrap = document.getElementById('modal-log-slider-container');
    if (sliderWrap) {
      sliderWrap.innerHTML = this.ui.createInteractiveSliderHTML(log.beforePhoto, log.afterPhoto, 220);
    }

    this.ui.openModal('modal-log-detail');
  }

  openAssignModal(segmentId) {
    this.ui.openAssignModal(segmentId);
  }

  openNewSegmentModal() {
    this.ui.openAddSegmentModal();
  }

  openApprovalDeskModal() {
    this.switchView('approval');
  }

  // WYSIWYG Export Wizard
  exportToCSV() {
    const { filteredSegments } = this.filterEngine.apply(this.activeSegments, this.activeLogs);
    let csvContent = "\uFEFFID Segmen,Nama Ruas,STA Awal,STA Akhir,Panjang (Meter),Panjang (Km),Kategori,Status,Regu Pelaksana,Terakhir Diperbarui\n";

    filteredSegments.forEach(s => {
      csvContent += `"${s.id}","${s.name}","${s.staStart}","${s.staEnd}",${s.lengthMeter},${s.lengthKm},"${s.category || ''}","${s.status}","${s.assignedTo || ''}","${s.lastUpdate || ''}"\n`;
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Laporan_Perawatan_Berem_Enterprise_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    this.ui.showToast("Data Excel / CSV berhasil diekspor!", "success");
  }

  exportToGeoJSON() {
    const { filteredSegments } = this.filterEngine.apply(this.activeSegments, this.activeLogs);
    const geojson = {
      type: "FeatureCollection",
      metadata: {
        title: "Enterprise Web GIS Berem Polylines",
        exportedAt: new Date().toISOString(),
        totalSegments: filteredSegments.length
      },
      features: filteredSegments.map(s => ({
        type: "Feature",
        id: s.id,
        properties: { ...s },
        geometry: {
          type: "LineString",
          coordinates: (s.coordinates || []).map(c => [c[1], c[0]])
        }
      }))
    };

    const blob = new Blob([JSON.stringify(geojson, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Geospatial_Berem_${new Date().toISOString().split('T')[0]}.geojson`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    this.ui.showToast("Dataset Spasial GeoJSON berhasil diunduh!", "success");
  }

  exportToPrintPDF() {
    window.print();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const app = new BeremEnterpriseApp();
  app.init();
});
