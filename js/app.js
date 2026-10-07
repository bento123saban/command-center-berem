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
import { analyticsEngine } from './analytics-engine.js';
import { createCachedTileLayer, BeremTileCache } from './tile-cache.js';

class BeremEnterpriseApp {
  constructor() {
    this.api = api;
    if (typeof window !== 'undefined') {
      window.api = api;
    }
    this.analyticsEngine = analyticsEngine;
    this.map = null;
    this.charts = new BeremCharts();
    this.ui = new BeremUI();
    this.commandPalette = new CommandPalette(this);
    this.filterEngine = null;
    this.isSyncing = false;
    this._currentView = 'gis';
    this.activeSegments = [];
    this.activeLogs = [];
    this.activeTeams = [];
    this.activeTasks = [];
    this.auditLogs = [];
    this.activeUsers = [];
    this.currentUser = null;
    this.worklogPhotos = [];
    this.worklogWaypoints = [];
    this.worklogSubmissionType = null;
    this.worklogSourceType = 'spk';
    this.modalMap = null;
    this.modalMapMarkers = [];
    this.modalTrajectoryPolyline = null;
    this.modalSegmentLayersGroup = null;
    this.calculatedDistanceMeters = 0;
    this.activeSelectedTarget = null;
    this.usersFilter = { keyword: '', role: 'all' };
    this.auditFilter = { keyword: '', role: 'all', category: 'all' };
    this.cyclesFilterKeyword = '';
    this.cyclesSortMode = 'oldest';
    this.cyclesStatusFilter = 'all';
    this.cyclesRoadTypeFilter = 'all';
    this.mapRoadTypeFilter = 'all';
    this.worklogsFilter = {
      keyword: '',
      team: 'all',
      status: 'all',
      category: 'all',
      geofence: 'all',
      dateStart: '',
      dateEnd: '',
      preset: 'all'
    };
    this.kanbanFilter = {
      keyword: '',
      urgency: 'all',
      team: 'all',
      taskType: 'all',
      dateStart: '',
      dateEnd: '',
      preset: 'all'
    };
    this.fleetFilter = {
      keyword: '',
      status: 'all',
      minMembers: 'all',
      minEfficiency: 'all',
      preset: 'all'
    };
    this.approvalFilter = {
      keyword: '',
      preset: 'pending'
    };
    this.pagination = {
      cycles: { page: 1, pageSize: 10 },
      worklogs: { page: 1, pageSize: 10 },
      approval: { page: 1, pageSize: 6 },
      database: { page: 1, pageSize: 10 },
      audit: { page: 1, pageSize: 10 },
      users: { page: 1, pageSize: 10, limit: 10 }
    };
    this.tableState = {
      database: {
        sortCol: null,
        sortDir: 'asc',
        filters: {}
      },
      worklogs: {
        sortCol: null,
        sortDir: 'asc',
        filters: {}
      },
      leaderboard: {
        sortCol: 'completedKm',
        sortDir: 'desc',
        filters: {}
      }
    };
    this._refreshDebounceTimer = null;
    window.beremApp = this;
  }

  async init() {
    console.log("🚀 Menginisialisasi Enterprise Command Center Perawatan Berem...");

    // 0. Pastikan Service Worker dan Cache browser nonaktif agar semua aset memuat versi terbaru langsung dari Cloudflare Pages
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then(regs => {
        for (const reg of regs) reg.unregister();
      }).catch(() => {});
    }
    if ('caches' in window) {
      caches.keys().then(names => {
        for (const name of names) {
          if (!name.includes('tiles')) caches.delete(name);
        }
      }).catch(() => {});
    }

    // 1. Initialize UI with view change listener
    this.ui.init((viewId) => this.handleViewChanged(viewId));

    // 2. Initialize Smart Filter Engine with Event Bus
    this.filterEngine = new FilterEngine(() => {
      this.pagination.cycles.page = 1;
      this.pagination.worklogs.page = 1;
      this.pagination.database.page = 1;
      this.applyFiltersAndRefresh();
    });

    window.beremFilter = {
      set: (key, val) => {
        if (key === 'roadType') {
          this.setMapRoadTypeFilter(val);
        } else {
          this.filterEngine.setFilter(key, val);
          this.syncFilterInputs();
        }
      },
      remove: (key) => {
        if (key === 'spatialBounds') {
          this.filterEngine.setSpatialBounds(null);
          this.map.clearBoundingFilter();
        } else if (key === 'date') {
          this.filterEngine.setFilter('dateStart', '');
          this.filterEngine.setFilter('dateEnd', '');
        } else if (key === 'roadType') {
          this.setMapRoadTypeFilter('all');
        } else {
          this.filterEngine.setFilter(key, 'all');
        }
        this.syncFilterInputs();
      },
      removeChip: (key) => {
        window.beremFilter.remove(key);
      },
      clearAll: () => {
        this.mapRoadTypeFilter = 'all';
        if (this.map && typeof this.map.setRoadTypeFilter === 'function') {
          this.map.setRoadTypeFilter('all');
        }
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
    this.charts.init('chart-status', 'chart-category', 'chart-team', 'bi-chart-trend');

    // 5. Initialize Command Palette (Ctrl+K)
    this.commandPalette.init();

    // 6. Setup Form Listeners & Shortcuts
    this.setupEventListeners();

    // 6b. Tampilkan Placeholder Skeleton Shimmer awal sebelum data termuat
    if (this.ui) {
      this.ui.renderTableSkeleton('master-database-tbody', 10, 8);
      this.ui.renderKanbanSkeleton();
      this.ui.renderApprovalSkeleton('approval-workspace-list', 4);
    }

    // 7. Initial Data Load & Render
    await this.refreshData();

    // 8. Zero-Refresh Event Stream & Polling Engine
    this.setupZeroRefreshEngine();

    // 9. Load GIS Map View by default on startup
    this.switchView('gis');
    if (this.map && this.map.resetToDefaultView) {
      this.map.resetToDefaultView();
    }

    console.log("✅ Enterprise Command Center Berem Suite Siap!");
    this.isInitialized = true;
  }

  debouncedRefreshData(delay = 300) {
    if (this._refreshDebounceTimer) {
      clearTimeout(this._refreshDebounceTimer);
    }
    this._refreshDebounceTimer = setTimeout(async () => {
      this._refreshDebounceTimer = null;
      await this.refreshData();
    }, delay);
  }

  async refreshData(options = {}) {
    if (this._refreshDebounceTimer) {
      clearTimeout(this._refreshDebounceTimer);
      this._refreshDebounceTimer = null;
    }
    this.isSyncing = true;
    this.updateSyncStatusUI(true);

    // [SERVER-FIRST] Selalu tarik data terbaru dari Cloudflare KV saat online
    if (navigator.onLine && window.location.protocol !== 'file:') {
      try {
        await api.syncFromCloudflare();
        this._lastCloudSyncAt = new Date();
        this._updateCloudSyncIndicator();
      } catch (_syncErr) {
        console.warn('⚠️ [App] Cloud pull warning:', _syncErr);
      }
    }

    try {
      this.activeSettings = await api.getSettings();
      this.activeSegments = await api.getSegments();
      this.activeWaypoints = await api.getWaypoints();
      this.activeLogs = await api.getWorkLogs();
      this.activeTeams = await api.getTeams();
      this.activeTasks = await api.getTasks();
      if (Array.isArray(this.activeTasks)) {
        this.activeTasks.forEach(t => {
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
        });
      }
      this.auditLogs = await api.getAuditLogs();
      this.activeUsers = await api.getUsers();
      if (this.activeSettings) {
        this.analyticsEngine.setSystemSettings(this.activeSettings);
      } else {
        this.analyticsEngine.clearCache();
      }

      // Resolve active authenticated user session
      let curr = api.getCurrentUser();
      if (!curr || !curr.role || !['super_admin', 'admin', 'pengawas', 'pimpinan'].includes(curr.role) || !curr.token) {
        console.warn('🔒 Sesi tidak valid atau belum masuk. Mengalihkan ke halaman login...');
        const isFile = window.location.protocol === 'file:';
        window.location.href = (isFile ? 'index.html' : '/') + '?reason=' + encodeURIComponent('Sesi otentikasi diperlukan. Silakan masuk terlebih dahulu.');
        return;
      }
      this.currentUser = curr;

      // 🔒 Pengawas hanya memiliki hak akses pada portal pengawas
      if (this.currentUser && this.currentUser.role === 'pengawas') {
        const currentPath = window.location.pathname.toLowerCase();
        if (!currentPath.includes('pengawas')) {
          console.warn('🔒 Pengawas hanya memiliki izin akses pada Portal Pengawas Lapangan.');
          const isFile = window.location.protocol === 'file:';
          window.location.href = isFile ? 'pengawas.html' : '/pengawas';
          return;
        }
      }

      if (this.ui) {
        this.ui.updateUserProfileHeader(this.currentUser);
        this.ui.applyRBACUI(this.currentUser);
      }

      if (this.map && this.map.setSettings) {
        this.map.setSettings(this.activeSettings);
      }
      if (this.map && this.map.setWorkLogs) {
        this.map.setWorkLogs(this.activeLogs);
      }
      if (this.ui && this.ui.setSettings) {
        this.ui.setSettings(this.activeSettings);
      }

      // Tandai sinkronisasi selesai sebelum rendering view agar tidak memicu skeleton loading permanen
      this.isSyncing = false;
      this.updateSyncStatusUI(false);

      this.applyFiltersAndRefresh(true);

      // Auto background pre-cache for Ambon overview tiles (Zoom 11-13)
      if (navigator.onLine && !localStorage.getItem('berem_ambon_tiles_auto_cached')) {
        setTimeout(() => {
          BeremTileCache.downloadAmbonTilePack({ minZoom: 11, maxZoom: 13 })
            .then(() => {
              localStorage.setItem('berem_ambon_tiles_auto_cached', 'true');
              console.log('🗺️ [DashboardPWA] Overview basemap Kota Ambon tersimpan otomatis di IndexedDB!');
            })
            .catch(() => {});
        }, 5000);
      }
    } catch (err) {
      console.error("Gagal sinkronisasi data:", err);
      this.ui.showToast("Gagal memperbarui data dari storage", "error");
    } finally {
      this.isSyncing = false;
      this.updateSyncStatusUI(false);
    }
  }

  // Helper download tile modal
  async downloadAmbonTilesModal() {
    if (!navigator.onLine) {
      this.ui.showToast('⚠️ Tidak dapat mendownload peta baru saat offline. Silakan hubungkan internet terlebih dahulu.', 'warning');
      return;
    }

    const confirmed = confirm('Unduh Cache Peta Kota Ambon Offline?\n\nSistem akan mendownload citra satelit dan jalan Kota Ambon (Zoom 11-14) ke IndexedDB & CacheStorage agar peta tetap dapat dibuka tanpa koneksi internet.');
    if (!confirmed) return;

    this.ui.showToast('📥 Memulai unduhan cache peta Kota Ambon (Zoom 11-14)...', 'info');

    try {
      const res = await BeremTileCache.downloadAmbonTilePack({
        minZoom: 11,
        maxZoom: 14,
        onProgress: (p) => {
          if (p.current % 15 === 0 || p.current === p.total) {
            this.ui.showToast(`📥 Mengunduh peta Ambon: ${p.percent}% (${p.current}/${p.total} tiles)...`, 'info');
          }
        }
      });

      this.ui.showToast(`✅ ${res.totalTiles} tiles peta Kota Ambon (${res.totalBytesMb} MB) berhasil disimpan offline!`, 'success');
    } catch (err) {
      console.error('Download tile error:', err);
      this.ui.showToast('⚠️ Gagal mendownload beberapa tiles peta.', 'warning');
    }
  }

  applyFiltersAndRefresh(forceAll = false) {
    const { filteredSegments, filteredLogs } = this.filterEngine.apply(this.activeSegments, this.activeLogs);

    // Update GIS Map with complete unified road segments and center marker
    if (this.map && this.map.setWorkLogs) {
      this.map.setWorkLogs(this.activeLogs);
    }
    this.map.renderSegments(filteredSegments, this.activeTasks, this.mapRoadTypeFilter || 'all');

    // Update KPIs & Telemetry
    this.ui.updateKPIs(filteredSegments, filteredLogs, this.activeTeams);

    // Update Charts & Leaderboard with Table Sort/Filter State
    this.charts.update(filteredSegments, filteredLogs, this.activeTeams, false, this.tableState.leaderboard, this.activeTasks);

    // Update Active Filter Chips
    const chipsContainer = document.getElementById('active-filter-chips');
    this.filterEngine.renderActiveChips(chipsContainer);

    const activeView = this.currentView;

    // Selective View Rendering: Render the currently active view (or all if forceAll is true)
    if (forceAll || activeView === 'cycles' || activeView === 'gis' || activeView === 'sld') {
      this.ui.renderCorridorCyclesDeck(
        filteredSegments,
        this.activeTasks,
        this.map,
        this.cyclesFilterKeyword,
        this.cyclesSortMode,
        this.cyclesStatusFilter,
        this.pagination.cycles,
        this.cyclesRoadTypeFilter || 'all'
      );
    }

    if (forceAll || activeView === 'kanban') {
      this.ui.renderKanbanBoard(this.activeTasks, (task) => this.openTaskDetailModal(task.id), this.kanbanFilter);
    }

    if (forceAll || activeView === 'worklogs') {
      this.ui.renderMasterWorkLogsView(
        this.activeLogs,
        filteredSegments,
        this.activeTeams,
        this.worklogsFilter,
        this.pagination.worklogs,
        this.tableState.worklogs
      );
    }

    if (forceAll || activeView === 'approval') {
      this.ui.renderApprovalDesk(this.activeLogs, this.pagination.approval, this.approvalFilter);
    }

    if (forceAll || activeView === 'fleet') {
      this.ui.renderFleetHub(this.activeTeams, filteredSegments, filteredLogs, this.fleetFilter, this.activeTasks);
    }

    if (forceAll || activeView === 'database') {
      this.ui.renderMasterDatabaseTable(filteredSegments, this.pagination.database, this.tableState.database);
    }

    if (forceAll || activeView === 'audit') {
      this.ui.renderAuditTrail(this.auditLogs, this.pagination.audit, this.auditFilter);
    }

    if (forceAll || activeView === 'users') {
      this.ui.renderUsersTable(this.activeUsers, this.pagination.users, this.usersFilter);
    }
  }

  get currentView() {
    return this._currentView || this.ui?.currentView || 'gis';
  }

  set currentView(viewId) {
    this._currentView = viewId;
  }

  handleViewChanged(viewId) {
    this._currentView = viewId;
    if (viewId === 'gis') {
      [50, 150, 400, 800].forEach(delay => {
        setTimeout(() => {
          if (this.map && this.map.map) {
            this.map.map.invalidateSize();
          }
        }, delay);
      });
    } else if (viewId === 'sld') {
      this.applyFiltersAndRefresh();
    } else if (viewId === 'kanban') {
      this.ui.renderKanbanBoard(this.activeTasks, (task) => this.openTaskDetailModal(task.id), this.kanbanFilter);
    } else if (viewId === 'fleet') {
      const { filteredSegments, filteredLogs } = this.filterEngine.apply(this.activeSegments, this.activeLogs);
      this.ui.renderFleetHub(this.activeTeams, filteredSegments, filteredLogs, this.fleetFilter, this.activeTasks);
    } else if (viewId === 'worklogs') {
      const { filteredSegments } = this.filterEngine.apply(this.activeSegments, this.activeLogs);
      this.ui.renderMasterWorkLogsView(this.activeLogs, filteredSegments, this.activeTeams, this.worklogsFilter, this.pagination.worklogs, this.tableState.worklogs);
    } else if (viewId === 'approval') {
      this.ui.renderApprovalDesk(this.activeLogs, this.pagination.approval, this.approvalFilter);
    } else if (viewId === 'analytics') {
      [50, 150, 300].forEach(delay => {
        setTimeout(() => {
          if (this.charts) {
            const { filteredSegments, filteredLogs } = this.filterEngine.apply(this.activeSegments, this.activeLogs);
            this.charts.update(filteredSegments, filteredLogs, this.activeTeams, true, this.tableState.leaderboard, this.activeTasks);
          }
        }, delay);
      });
    } else if (viewId === 'database') {
      const { filteredSegments } = this.filterEngine.apply(this.activeSegments, this.activeLogs);
      this.ui.renderMasterDatabaseTable(filteredSegments, this.pagination.database, this.tableState.database);
    } else if (viewId === 'settings') {
      if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
        this.ui.showToast('Akses Ditolak: Pengaturan Sistem hanya dapat diakses oleh Administrator!', 'error');
        this.switchView('gis');
        return;
      }
      this.ui.populateSettingsView(this.activeSettings, this.activeSegments, this.activeTeams, this.activeLogs);
    } else if (viewId === 'audit') {
      if (this.currentUser && !['super_admin', 'admin', 'pimpinan'].includes(this.currentUser.role)) {
        this.ui.showToast('Akses Ditolak: Jejak Audit Log hanya dapat diakses oleh Administrator dan Pimpinan!', 'error');
        this.switchView('gis');
        return;
      }
      this.ui.renderAuditTrail(this.auditLogs, this.pagination.audit, this.auditFilter);
    } else if (viewId === 'users') {
      if (this.currentUser && this.currentUser.role !== 'super_admin') {
        this.ui.showToast('Akses Ditolak: Menu Pengaturan Pengguna hanya untuk Super Admin!', 'error');
        this.switchView('gis');
        return;
      }
      this.ui.renderUsersTable(this.activeUsers, this.pagination.users, this.usersFilter);
    } else {
      this.switchView('kanban');
    }
  }

  setOpsViewMode(mode) {
    this.ui.setOpsViewMode(mode);
  }

  setWorklogsViewMode(mode) {
    this.ui.setWorklogsViewMode(mode);
  }

  setSettingsViewMode(mode) {
    this.ui.setSettingsViewMode(mode);
  }

  toggleSettingsGuide(forceState = null) {
    this.ui.toggleSettingsGuide(forceState);
  }

  resetSettingsForm() {
    this.ui.populateSettingsView(this.activeSettings, this.activeSegments, this.activeTeams, this.activeLogs);
    this.ui.showToast('Pengaturan sistem dikembalikan ke kondisi aktif.', 'info');
  }

  async purgeDatabaseToZeroState() {
    const confirmed = confirm('⚠️ PERINGATAN PEMBERSIHAN TOTAL BASIS DATA:\n\nApakah Anda yakin ingin menghapus seluruh data operasional (Ruas Jalan, Regu, SPK, Log Kerja, Jejak Audit, dan Akun Lain) secara permanen dari server Cloudflare?\n\nHanya Konfigurasi Sistem dan Akun Super Admin yang akan dipertahankan.\n\nTindakan ini bersifat permanen dan tidak dapat dibatalkan!');
    if (!confirmed) return;

    try {
      this.ui.showToast('⏳ Mengosongkan data di server Cloudflare...', 'info');
      const authHeader = api.getAuthHeader();
      const res = await fetch('/api/admin/purge-server-zero-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader }
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }

      // Bersihkan juga cache lokal IndexedDB jika portal pengawas
      if (api.isPengawasPortal()) {
        try {
          const db = await api.getDB();
          const stores = ['segments', 'teams', 'tasks', 'workLogs', 'auditLogs'];
          const tx = db.transaction(stores, 'readwrite');
          stores.forEach(s => tx.objectStore(s).clear());
          await new Promise((resolve, reject) => {
            tx.oncomplete = resolve;
            tx.onerror = () => reject(tx.error);
          });
        } catch (_) {}
      }

      this.ui.showToast('✅ Berhasil! Seluruh data server telah bersih. Memuat ulang sistem...', 'success');
      setTimeout(() => {
        window.location.reload();
      }, 1200);
    } catch (err) {
      console.error('❌ Gagal mengosongkan basis data server:', err);
      this.ui.showToast('Gagal mengosongkan server: ' + err.message, 'error');
    }
  }

  stepSetting(id, delta, min, max, step = 1) {
    this.ui.stepSetting(id, delta, min, max, step);
  }

  setBasemap(mode) {
    this.ui.setBasemap(mode);
  }

  setApprovalPreset(preset) {
    this.approvalFilter.preset = preset;
    this.pagination.approval.page = 1;
    this.ui.renderApprovalDesk(this.activeLogs, this.pagination.approval, this.approvalFilter);
  }

  handleApprovalSearch(keyword) {
    this.approvalFilter.keyword = keyword;
    this.pagination.approval.page = 1;
    this.ui.renderApprovalDesk(this.activeLogs, this.pagination.approval, this.approvalFilter);
  }

  clearApprovalSearch() {
    const input = document.getElementById('approval-search-input');
    if (input) input.value = '';
    this.handleApprovalSearch('');
  }


  showLogoutConfirm() {
    const userStr = sessionStorage.getItem('berem_gis_user');
    let name = 'Administrator', role = 'Admin';
    try {
      const u = JSON.parse(userStr);
      name = u.name || u.email || name;
      const roleMap = { super_admin: 'Super Admin', admin: 'Admin', pimpinan: 'Pimpinan', pengawas: 'Pengawas' };
      role = roleMap[u.role] || u.role || role;
    } catch (_) {}

    let m = document.getElementById('modal-logout-confirm');
    if (!m) {
      m = document.createElement('div');
      m.id = 'modal-logout-confirm';
      m.className = 'modal-backdrop active';
      m.style.cssText = 'position: fixed !important; inset: 0 !important; z-index: 9999999 !important; background: rgba(2, 6, 23, 0.88) !important; backdrop-filter: blur(8px) !important; -webkit-backdrop-filter: blur(8px) !important; display: flex !important; align-items: center !important; justify-content: center !important; opacity: 1 !important; visibility: visible !important; padding: 20px !important;';
      m.innerHTML = `
        <div class="modal-content-card" style="max-width: 420px; width: 100%; border: 1.5px solid rgba(239, 68, 68, 0.45); box-shadow: 0 24px 64px rgba(0, 0, 0, 0.95), 0 0 30px rgba(239, 68, 68, 0.2); border-radius: 16px; overflow: hidden; background: linear-gradient(145deg, rgba(15, 23, 42, 0.98), rgba(2, 6, 23, 1));">
          <div class="modal-header" style="background: linear-gradient(135deg, rgba(239, 68, 68, 0.2), rgba(15, 23, 42, 0.98)); border-bottom: 1px solid rgba(239, 68, 68, 0.3); padding: 16px 20px; display: flex; align-items: center; justify-content: space-between;">
            <div style="display: flex; align-items: center; gap: 10px;">
              <span style="font-size: 1.4rem;">🚪</span>
              <div>
                <div style="font-weight: 700; font-size: 1rem; color: #f8fafc;">Konfirmasi Keluar Sesi</div>
                <div style="font-size: 0.72rem; color: #94a3b8; margin-top: 2px;">Pastikan semua pekerjaan telah tersimpan</div>
              </div>
            </div>
            <button type="button" id="btn-logout-close-x" style="background: none; border: none; color: #94a3b8; font-size: 1.2rem; cursor: pointer; padding: 4px;" title="Tutup">✕</button>
          </div>
          <div style="padding: 20px;">
            <div style="background: rgba(239, 68, 68, 0.08); border: 1px solid rgba(239, 68, 68, 0.2); border-radius: 10px; padding: 14px 16px; margin-bottom: 16px; display: flex; align-items: center; gap: 12px;">
              <span style="font-size: 2rem; line-height: 1;">👤</span>
              <div>
                <div id="logout-modal-name" style="font-weight: 700; font-size: 0.9rem; color: #f8fafc;">${name}</div>
                <div id="logout-modal-role" style="font-size: 0.72rem; color: #94a3b8; margin-top: 2px;">${role}</div>
              </div>
            </div>
            <p style="font-size: 0.82rem; color: #cbd5e1; margin: 0 0 18px; line-height: 1.6;">
              Anda akan <strong style="color: #f87171;">keluar</strong> dari sistem. Sesi aktif akan dihapus dan Anda perlu login kembali untuk mengakses data operasional.
            </p>
            <div style="display: flex; gap: 10px; justify-content: flex-end;">
              <button type="button" id="btn-logout-cancel" style="padding: 9px 20px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.15); background: rgba(255, 255, 255, 0.06); color: #94a3b8; font-size: 0.82rem; font-weight: 600; cursor: pointer; transition: all .2s;">
                Batal
              </button>
              <button type="button" id="btn-logout-confirm" style="padding: 9px 22px; border-radius: 8px; border: none; background: linear-gradient(135deg, #dc2626, #b91c1c); color: #fff; font-size: 0.82rem; font-weight: 700; cursor: pointer; display: flex; align-items: center; gap: 8px; transition: all .2s;">
                <span>🚪</span> Ya, Keluar Sekarang
              </button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(m);

      document.getElementById('btn-logout-cancel')?.addEventListener('click', () => this.closeLogoutConfirm());
      document.getElementById('btn-logout-close-x')?.addEventListener('click', () => this.closeLogoutConfirm());
      document.getElementById('btn-logout-confirm')?.addEventListener('click', () => this.doLogout());
      m.addEventListener('click', (e) => {
        if (e.target === m) this.closeLogoutConfirm();
      });
    }

    const nameEl = document.getElementById('logout-modal-name');
    const roleEl = document.getElementById('logout-modal-role');
    if (nameEl) nameEl.textContent = name;
    if (roleEl) roleEl.textContent = role;

    m.classList.add('active');
    m.style.display = 'flex';
    m.style.opacity = '1';
    m.style.visibility = 'visible';
  }

  closeLogoutConfirm() {
    const m = document.getElementById('modal-logout-confirm');
    if (m) {
      m.classList.remove('active');
      m.style.display = 'none';
      m.style.opacity = '0';
      m.style.visibility = 'hidden';
    }
  }

  doLogout() {
    const btn = document.getElementById('btn-logout-confirm');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span>⏳</span> Mengalihkan...'; }
    try {
      sessionStorage.clear();
      localStorage.removeItem('berem_gis_user');
      localStorage.removeItem('berem_gis_session_sync');
      localStorage.removeItem('berem_just_logged_in');
      if ('BroadcastChannel' in window) {
        const bc = new BroadcastChannel('berem-enterprise-bus');
        bc.postMessage({ type: 'AUTH_SESSION_TERMINATED' });
        setTimeout(() => { try { bc.close(); } catch(_) {} }, 100);
      }
    } catch (_) {}
    api.logout('Anda telah berhasil keluar dari sistem.');
    setTimeout(() => {
      window.location.href = './index.html?reason=' + encodeURIComponent('Anda telah berhasil keluar dari sistem.');
    }, 250);
  }

  /** @deprecated Gunakan showLogoutConfirm() — untuk backward compat */
  logout() {
    this.showLogoutConfirm();
  }


  setCyclesRoadTypeFilter(type) {
    this.cyclesRoadTypeFilter = type || 'all';
    this.pagination.cycles.page = 1;
    const select = document.getElementById('cycles-roadtype-select');
    if (select) select.value = this.cyclesRoadTypeFilter;
    const { filteredSegments } = this.filterEngine.apply(this.activeSegments, this.activeLogs);
    this.ui.renderCorridorCyclesDeck(
      filteredSegments,
      this.activeTasks,
      this.map,
      this.cyclesFilterKeyword,
      this.cyclesSortMode,
      this.cyclesStatusFilter,
      this.pagination.cycles,
      this.cyclesRoadTypeFilter
    );
  }

  setMapRoadTypeFilter(type = 'all') {
    this.mapRoadTypeFilter = type;
    if (this.map && typeof this.map.setRoadTypeFilter === 'function') {
      this.map.setRoadTypeFilter(type);
    }
    if (this.filterEngine && this.filterEngine.filters.roadType !== type) {
      this.filterEngine.setFilter('roadType', type);
    } else {
      const { filteredSegments } = this.filterEngine ? this.filterEngine.apply(this.activeSegments, this.activeLogs) : { filteredSegments: this.activeSegments };
      if (this.map && typeof this.map.renderSegments === 'function') {
        this.map.renderSegments(filteredSegments, this.activeTasks, this.mapRoadTypeFilter);
      }
      this.syncFilterInputs();
    }
    const label = type === 'routine' ? 'Jalur Rutin' : type === 'non_routine' ? 'Jalur Non-Rutin & Kustom' : 'Semua Jalur';
    this.ui.showToast(`Filter Peta GIS: Menampilkan ${label}`, 'info');
  }

  async openPetugasSimulatorModal(defaultTaskId = null, defaultSegmentId = null, defaultSupervisorId = null) {
    const [tasks, segments, teams, users] = await Promise.all([
      (this.activeTasks && this.activeTasks.length > 0) ? this.activeTasks : api.getTasks(),
      (this.activeSegments && this.activeSegments.length > 0) ? this.activeSegments : api.getSegments(),
      (this.activeTeams && this.activeTeams.length > 0) ? this.activeTeams : api.getTeams(),
      (this.activeUsers && this.activeUsers.length > 0) ? this.activeUsers : api.getUsers()
    ]);
    this.activeTasks = tasks || [];
    this.activeSegments = segments || [];
    this.activeTeams = teams || [];
    this.activeUsers = users || [];

    // Reset local worklog state
    this.worklogPhotos = [];
    this.worklogWaypoints = [];
    this.worklogSubmissionType = null;
    this.calculatedDistanceMeters = 0;
    this.activeSelectedTarget = null;
    this.modalMapPickMode = 'add_interim';

    const supSelect = document.getElementById('petugas-supervisor-select');
    const taskSelect = document.getElementById('petugas-task-select');
    const segSelect = document.getElementById('petugas-segment-select');
    const teamSelect = document.getElementById('petugas-team-select');
    const execDateInput = document.getElementById('petugas-execution-date');
    const directApprovalCheckbox = document.getElementById('petugas-admin-direct-approval');

    // Default execution date: today (YYYY-MM-DD)
    if (execDateInput) {
      execDateInput.value = new Date().toISOString().split('T')[0];
    }

    // Default direct approval: unchecked (requires explicit admin intent)
    if (directApprovalCheckbox) {
      directApprovalCheckbox.checked = false;
    }

    // 1. Filter pengawas list and populate Supervisor Select
    const pengawasList = (this.activeUsers || []).filter(u => u.role === 'pengawas' && u.status !== 'inactive');
    const supList = pengawasList.length > 0 ? pengawasList : (this.activeUsers || []).filter(u => u.role === 'pengawas' || u.role === 'admin');

    if (supSelect) {
      if (supList.length > 0) {
        supSelect.innerHTML = supList.map(u => {
          const team = (this.activeTeams || []).find(t => t.supervisorId === u.id || t.supervisor === u.name || u.teamId === t.id);
          const tName = team ? team.name : 'Regu Swakelola';
          return `<option value="${u.id}" data-name="${u.name}" data-team-id="${team?.id || ''}" data-team-name="${tName}">
            👤 ${u.name} • ${tName} (${u.id})
          </option>`;
        }).join('');
      } else {
        supSelect.innerHTML = `<option value="">— Tidak ada data pengawas terdaftar —</option>`;
      }
    }

    // Determine target supervisor to preselect
    let targetSupId = defaultSupervisorId;
    if (!targetSupId && defaultTaskId) {
      const defTask = (this.activeTasks || []).find(t => t.id === defaultTaskId);
      if (defTask) {
        const matchingTeam = (this.activeTeams || []).find(t => t.id === defTask.teamId || t.name === defTask.teamName);
        targetSupId = defTask.supervisorId || matchingTeam?.supervisorId || null;
      }
    } else if (!targetSupId && defaultSegmentId) {
      const matchingTeam = (this.activeTeams || []).find(t => {
        const segs = Array.isArray(t.assignedSegments) ? t.assignedSegments : (typeof t.assignedSegment === 'string' ? t.assignedSegment.split(',') : []);
        return segs.includes(defaultSegmentId);
      });
      targetSupId = matchingTeam?.supervisorId || null;
    }

    if (supSelect && supSelect.options.length > 0) {
      if (targetSupId && Array.from(supSelect.options).some(o => o.value === targetSupId)) {
        supSelect.value = targetSupId;
      } else {
        supSelect.selectedIndex = 0;
      }
    }

    // 2. Populate Teams
    if (teamSelect) {
      teamSelect.innerHTML = (this.activeTeams || []).map(t => 
        `<option value="${t.name}" data-team-id="${t.id}" data-supervisor="${t.supervisor || ''}">${t.name} (${t.supervisor || 'Mandor Lapangan'})</option>`
      ).join('');
    }

    // 3. Populate Segments (for direct mode fallback / drawer)
    if (segSelect) {
      segSelect.innerHTML = (this.activeSegments || []).map(s =>
        `<option value="${s.id}" data-len="${s.lengthMeter || 1000}" data-cat="${s.category || 'Potong Rumput'}" data-name="${s.name || s.id}">
          ${s.id}: ${s.name || 'Ruas Jalan'} (${(s.lengthMeter || 1000).toLocaleString('id-ID')} m)
        </option>`
      ).join('');
      if (defaultSegmentId) segSelect.value = defaultSegmentId;
    }

    // 4. Populate SPK / Tasks (for drawer)
    const activeTasks = (this.activeTasks || []).filter(t => t.status !== 'approved' && t.status !== 'completed');
    if (taskSelect) {
      if (activeTasks.length > 0) {
        taskSelect.innerHTML = activeTasks.map(t => {
          const seg = (this.activeSegments || []).find(s => s.id === t.segmentId);
          const rName = t.segmentName || (seg ? seg.name : t.segmentId);
          return `<option value="${t.id}" data-seg-id="${t.segmentId || ''}" data-dist="${t.targetLengthMeter || 1000}" data-cat="${t.category || 'Potong Rumput'}" data-team="${t.teamName || ''}">
            ${t.id}: ${rName} (${(t.targetLengthMeter || 1000).toLocaleString('id-ID')} m • ${t.teamName || 'Regu'})
          </option>`;
        }).join('');
        if (defaultTaskId) taskSelect.value = defaultTaskId;
      } else {
        taskSelect.innerHTML = `<option value="">(Tidak ada penugasan SPK aktif - Beralih ke Mandiri)</option>`;
      }
    }

    // Initial default waypoints
    this.initDefaultWaypoints();

    // Trigger Supervisor change to filter routes dynamically
    this.handlePetugasSupervisorSelectChange(defaultTaskId, defaultSegmentId);

    // Default remarks if empty
    const remarks = document.getElementById('petugas-remarks');
    if (remarks && !remarks.value.trim()) {
      remarks.value = 'Bahu jalan telah bersih dan rapi sesuai SOP pemeliharaan.';
    }

    // Open Modal
    this.ui.openModal('modal-petugas-mobile');

    // Init Leaflet mini map
    this.initModalMiniMap();

    // Render photo grid
    this.renderWorklogPhotosGrid();

    // Update validation button state
    this.updateSubmitButtonState();
  }

  openExportWizardModal() {
    const { filteredSegments, filteredLogs } = this.filterEngine 
      ? this.filterEngine.apply(this.activeSegments, this.activeLogs) 
      : { filteredSegments: this.activeSegments || [], filteredLogs: this.activeLogs || [] };
    this.ui.openExportWizardModal(filteredSegments, filteredLogs, this.filterEngine?.filters || {});
  }

  setApprovalMode(mode) {
    const select = document.getElementById('setting-approval-mode');
    if (select) select.value = mode;

    const cardManual = document.getElementById('card-approval-manual');
    const cardFast = document.getElementById('card-approval-fast_track');
    if (cardManual) cardManual.classList.toggle('active', mode === 'manual');
    if (cardFast) cardFast.classList.toggle('active', mode === 'fast_track');

    if (!this.activeSettings) this.activeSettings = {};
    if (!this.activeSettings.operational) this.activeSettings.operational = {};
    if (!this.activeSettings.operations) this.activeSettings.operations = {};
    this.activeSettings.operational.approvalMode = mode;
    this.activeSettings.operations.approvalMode = mode;
    this.activeSettings.approvalMode = mode;

    this.ui.showToast(`Mode Persetujuan QA/QC diatur ke: ${mode === 'fast_track' ? '⚡ Fast-Track Auto Approval' : '⚖️ Strict Manual Approval'}`, 'info');
  }

  setGeofenceQuick(val) {
    this.ui.setGeofenceQuick(val);
  }

  async verifyAuditLedgerIntegrity() {
    this.ui.showToast('🔍 Memeriksa integritas SHA-256 rantai buku besar audit...', 'info');
    try {
      const result = await api.verifyLedgerIntegrity();
      this.ui.showLedgerVerificationModal(result);
      if (result.valid) {
        this.ui.showToast(`✅ Seluruh ${result.total} entri ledger terverifikasi sah tanpa modifikasi ilegal!`, 'success');
      } else {
        this.ui.showToast(`⚠️ Terdeteksi ${result.tamperedCount} anomali pada rekaman ledger!`, 'error');
      }
      // Add audit log record for verification action
      await api.addAuditLog("Verifikasi Integritas Ledger", `Pemeriksaan SHA-256 selesai: ${result.total} blok diaudit, ${result.verifiedCount} valid, ${result.tamperedCount} anomali`, null, "SISTEM");
      this.auditLogs = await api.getAuditLogs();
      this.ui.renderAuditTrail(this.auditLogs, this.pagination.audit, this.auditFilter);
    } catch (err) {
      console.error('Error verifying audit ledger:', err);
      this.ui.showToast('Gagal memverifikasi integritas audit ledger: ' + err.message, 'error');
    }
  }

  async approveAllPendingLogs() {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Verifikasi QA/QC hanya dapat dilakukan oleh Admin dan Super Admin!', 'error');
      return;
    }
    const pendingLogs = (this.activeLogs || []).filter(l => l.status === 'pending_approval');
    if (pendingLogs.length === 0) {
      this.ui.showToast('Tidak ada laporan berstatus pending yang perlu disetujui.', 'info');
      return;
    }

    const flaggedLogs = pendingLogs.filter(l => l.geofenceValid === false);
    const validCount = pendingLogs.length - flaggedLogs.length;

    let confirmTitle = 'Persetujuan Massal (Bulk Approval)';
    let confirmMessage = `Apakah Anda yakin ingin menyetujui sekaligus ${pendingLogs.length} berkas laporan pending? Tindakan ini akan memperbarui kemajuan segmen jalan terkait.`;
    let confirmColor = '#10b981';
    let confirmIcon = '✅';

    if (flaggedLogs.length > 0) {
      confirmTitle = '⚠️ Peringatan Integritas Anti-Fraud';
      confirmMessage = `Ditemukan ${flaggedLogs.length} berkas laporan dengan koordinat di luar batas koridor toleransi (indikasi anomali/deviasi lintasan).\n\nTotal berkas: ${pendingLogs.length} (${validCount} valid, ${flaggedLogs.length} berdeviasi).\n\nApakah Anda yakin ingin tetap menyetujui seluruh berkas ini sekaligus?`;
      confirmColor = '#f59e0b';
      confirmIcon = '⚠️';
    }

    const confirmed = await this.ui.showConfirmModal({
      title: confirmTitle,
      message: confirmMessage,
      confirmText: `Setujui ${pendingLogs.length} Laporan`,
      confirmColor: confirmColor,
      icon: confirmIcon
    });
    if (!confirmed) return;

    try {
      const approverName = this.currentUser?.name ? `${this.currentUser.name} (${this.currentUser.roleLabel || 'Verifikator'})` : 'Admin Pusat Kendali';
      
      // Process approvals in controlled parallel batches of 5 to ensure speed and stability
      const chunkSize = 5;
      for (let i = 0; i < pendingLogs.length; i += chunkSize) {
        const chunk = pendingLogs.slice(i, i + chunkSize);
        await Promise.all(
          chunk.map(log => {
            const isFlagged = log.geofenceValid === false;
            const note = isFlagged 
              ? 'Persetujuan Massal Meja Kendali [Peringatan: Deviasi Geofence Disahkan Verifikator]'
              : 'Persetujuan Massal Meja Kendali (Bulk Approval)';
            return api.approveWorkLog(log.id, approverName, note);
          })
        );
      }

      this.ui.showToast(`Sukses menyetujui ${pendingLogs.length} berkas laporan kerja!`, 'success');
      await this.refreshData();
      if (this.ui?.currentSelectedDetailTask) {
        await this.refreshOpenTaskDrawerIfMatches(this.ui.currentSelectedDetailTask.id);
      }
    } catch (err) {
      console.error("Gagal batch approve:", err);
      this.ui.showToast('Gagal memproses persetujuan berkas massal: ' + (err.message || err), 'error');
    }
  }

  setProductivityQuick(val) {
    this.ui.setProductivityQuick(val);
  }

  switchView(viewId) {
    this._currentView = viewId;
    this.ui.switchView(viewId);
  }

  switchWorkspaceView(viewId) {
    return this.switchView(viewId);
  }

  setupZeroRefreshEngine() {
    // 1. Reactive Internal & Cross-Tab Data Invalidation
    window.addEventListener('berem:data-changed', () => {
      this.debouncedRefreshData(300);
    });

        // 1c. Reactive Audit Ledger Sync
    window.addEventListener('berem:audit-logged', (e) => {
      const log = e.detail;
      if (log && !this.auditLogs.some(l => l.id === log.id)) {
        this.auditLogs.unshift(log);
      }
      if (this.currentView === 'audit') {
        this.ui.renderAuditTrail(this.auditLogs, this.pagination.audit, this.auditFilter);
      }
    });

    // 1b. Reactive System Settings Invalidation & Immediate View Recalculation
    const handleSettingsUpdate = (e) => {
      const updated = e.detail;
      if (updated) {
        this.activeSettings = updated;
        if (this.analyticsEngine) this.analyticsEngine.setSystemSettings(this.activeSettings);
        if (this.map && this.map.setSettings) this.map.setSettings(this.activeSettings);
        if (this.ui && this.ui.setSettings) this.ui.setSettings(this.activeSettings);
        this.applyFiltersAndRefresh();
        if (this.currentView === 'settings') {
          this.ui.populateSettingsView(this.activeSettings, this.activeSegments, this.activeTeams, this.activeLogs);
        }
      }
    };
    window.addEventListener('berem:settings-updated', handleSettingsUpdate);
    window.addEventListener('berem:settings-changed', handleSettingsUpdate);

    // 2. Real-Time Remote Events & Notifications
    window.addEventListener('berem:remote-event', (e) => {
      const { type, payload, source } = e.detail || {};
      
      // Jika event berasal dari tab lokal saat ini, abaikan toast (karena handler lokal sudah menampilkan konfirmasi)
      if (source !== 'local') {
        if (type === 'URGENT_HOTSPOT') {
          this.ui.showToast(`🔥 [Instruksi Pimpinan] Hotspot Urgensi baru diterbitkan untuk ${payload?.segmentName || payload?.segmentId || 'Ruas Prioritas'}!`, 'warning');
        } else if (type === 'LOG_SUBMITTED') {
          this.ui.showToast(`📝 [Laporan Baru] Log pengerjaan masuk dari ${payload?.teamName || 'Regu'}`, 'info');
          Promise.all([
            api.pullStoreFromCloudflare('workLogs'),
            api.pullStoreFromCloudflare('tasks'),
            api.pullStoreFromCloudflare('segments')
          ]).then(() => {
            this.debouncedRefreshData(50);
            if (payload?.taskId) this.refreshOpenTaskDrawerIfMatches(payload.taskId);
          }).catch(() => {});
        } else if (type === 'LOG_APPROVED') {
          this.ui.showToast(`✅ [QA/QC Approved] Log ${payload?.id || ''} telah divalidasi!`, 'success');
          Promise.all([
            api.pullStoreFromCloudflare('workLogs'),
            api.pullStoreFromCloudflare('tasks'),
            api.pullStoreFromCloudflare('segments')
          ]).then(() => {
            this.debouncedRefreshData(50);
            if (payload?.taskId) this.refreshOpenTaskDrawerIfMatches(payload.taskId);
          }).catch(() => {});
        } else if (type === 'LOG_REJECTED') {
          this.ui.showToast(`❌ [QA/QC Ditolak] Log ${payload?.id || ''} ditolak untuk revisi`, 'warning');
          Promise.all([
            api.pullStoreFromCloudflare('workLogs'),
            api.pullStoreFromCloudflare('tasks'),
            api.pullStoreFromCloudflare('segments')
          ]).then(() => {
            this.debouncedRefreshData(50);
            if (payload?.taskId) this.refreshOpenTaskDrawerIfMatches(payload.taskId);
          }).catch(() => {});
        } else if (type === 'LOG_UPDATED') {
          this.ui.showToast(`✏️ [Jurnal Log Diperbarui] Log ${payload?.id || ''} telah diperbarui`, 'info');
          if (payload?.log) {
            api.updateWorkLogLocally(payload.log).catch(() => {});
          }
          Promise.all([
            api.pullStoreFromCloudflare('workLogs'),
            api.pullStoreFromCloudflare('tasks'),
            api.pullStoreFromCloudflare('segments'),
            api.pullStoreFromCloudflare('teams')
          ]).then(() => {
            this.debouncedRefreshData(50);
            if (payload?.taskId) this.refreshOpenTaskDrawerIfMatches(payload.taskId);
          }).catch(() => {});
        } else if (type === 'LOG_DELETED') {
          const deletedLogId = payload?.id || payload?.logId;
          if (deletedLogId) {
            api.deleteWorkLogLocally(deletedLogId).catch(() => {});
            this.activeLogs = (this.activeLogs || []).filter(l => String(l.id) !== String(deletedLogId));
            const currentModalLogId = document.getElementById('modal-log-id')?.textContent?.trim();
            if (currentModalLogId === deletedLogId) {
              this.ui.closeModal('modal-log-detail');
            }
          }
          Promise.all([
            api.pullStoreFromCloudflare('workLogs'),
            api.pullStoreFromCloudflare('tasks'),
            api.pullStoreFromCloudflare('segments')
          ]).then(() => {
            this.debouncedRefreshData(50);
            if (payload?.taskId) this.refreshOpenTaskDrawerIfMatches(payload.taskId);
          }).catch(() => {});
        } else if (type === 'TASK_DELETED') {
          const deletedTaskId = payload?.id || payload?.taskId;
          if (deletedTaskId) {
            api.deleteTaskLocally(deletedTaskId, payload?.deletedLogIds).catch(() => {});
            this.activeTasks = (this.activeTasks || []).filter(t => String(t.id) !== String(deletedTaskId));
            const dLogIds = new Set(payload?.deletedLogIds || []);
            this.activeLogs = (this.activeLogs || []).filter(l => 
              String(l.taskId || l.task_id || '').trim().toLowerCase() !== String(deletedTaskId).trim().toLowerCase() &&
              !dLogIds.has(l.id)
            );
            if (this.ui?.currentSelectedDetailTask && String(this.ui.currentSelectedDetailTask.id) === String(deletedTaskId)) {
              this.closeTaskDetailSidePanel();
            }
          }
          Promise.all([
            api.pullStoreFromCloudflare('tasks'),
            api.pullStoreFromCloudflare('workLogs')
          ]).then(() => {
            this.debouncedRefreshData(50);
          }).catch(() => {});
        } else if (type === 'SEGMENT_DELETED') {
          const deletedSegId = payload?.id || payload?.segmentId;
          if (deletedSegId) {
            api.deleteSegmentLocally(deletedSegId).catch(() => {});
            this.activeSegments = (this.activeSegments || []).filter(s => String(s.id) !== String(deletedSegId));
            this.applyFiltersAndRefresh();
          }
        } else if (type === 'TASK_ASSIGNED' || type === 'TASK_UPDATED') {
          Promise.all([
            api.pullStoreFromCloudflare('tasks'),
            api.pullStoreFromCloudflare('segments')
          ]).then(() => {
            this.debouncedRefreshData(50);
            if (payload?.id || payload?.taskId) this.refreshOpenTaskDrawerIfMatches(payload.id || payload.taskId);
          }).catch(() => {});
        } else if (type === 'DATA_UPDATED' || type === 'DATA_MUTATED') {
          const store = payload?.store || payload?.key;
          if (store === 'users') {
            api.getUsers().then(users => {
              this.activeUsers = users;
              if (this.currentView === 'users') {
                this.ui.renderUsersTable(this.activeUsers, this.pagination.users, this.usersFilter);
              }
            }).catch(() => {});
            return;
          } else if (store === 'teams') {
            const updatedItem = payload?.item || payload?.team;
            if (updatedItem && updatedItem.id && Array.isArray(this.activeTeams)) {
              const idx = this.activeTeams.findIndex(t => t.id === updatedItem.id);
              if (idx !== -1) {
                this.activeTeams[idx] = { ...this.activeTeams[idx], ...updatedItem };
              } else {
                this.activeTeams.push(updatedItem);
              }
              const filteredSegments = (typeof this.getFilteredSegments === 'function') ? this.getFilteredSegments() : this.activeSegments;
              const filteredLogs = (typeof this.getFilteredLogs === 'function') ? this.getFilteredLogs() : this.activeLogs;
              this.ui.renderFleetHub(this.activeTeams, filteredSegments, filteredLogs, this.fleetFilter, this.activeTasks);
              this.ui.updateKPIs(filteredSegments, filteredLogs, this.activeTeams);
            } else {
              api.getTeams().then(teams => {
                this.activeTeams = teams;
                const filteredSegments = (typeof this.getFilteredSegments === 'function') ? this.getFilteredSegments() : this.activeSegments;
                const filteredLogs = (typeof this.getFilteredLogs === 'function') ? this.getFilteredLogs() : this.activeLogs;
                this.ui.renderFleetHub(this.activeTeams, filteredSegments, filteredLogs, this.fleetFilter, this.activeTasks);
                this.ui.updateKPIs(filteredSegments, filteredLogs, this.activeTeams);
              }).catch(() => {});
            }
            return;
          } else if (store) {
            api.pullStoreFromCloudflare(store).then(() => {
              this.debouncedRefreshData(50);
            }).catch(() => {});
          }
        } else if (type === 'TEAM_CREATED') {
          const newItem = payload?.item || payload?.team || payload;
          if (newItem && newItem.id && Array.isArray(this.activeTeams)) {
            if (!this.activeTeams.some(t => t.id === newItem.id)) {
              this.activeTeams.push(newItem);
            }
            const filteredSegments = (typeof this.getFilteredSegments === 'function') ? this.getFilteredSegments() : this.activeSegments;
            const filteredLogs = (typeof this.getFilteredLogs === 'function') ? this.getFilteredLogs() : this.activeLogs;
            this.ui.renderFleetHub(this.activeTeams, filteredSegments, filteredLogs, this.fleetFilter, this.activeTasks);
            this.ui.updateKPIs(filteredSegments, filteredLogs, this.activeTeams);
          }
          return;
        } else if (type === 'TEAM_UPDATED') {
          const updatedItem = payload?.item || payload?.team || payload;
          if (updatedItem && updatedItem.id && Array.isArray(this.activeTeams)) {
            const idx = this.activeTeams.findIndex(t => t.id === updatedItem.id);
            if (idx !== -1) {
              this.activeTeams[idx] = { ...this.activeTeams[idx], ...updatedItem };
            } else {
              this.activeTeams.push(updatedItem);
            }
            const filteredSegments = (typeof this.getFilteredSegments === 'function') ? this.getFilteredSegments() : this.activeSegments;
            const filteredLogs = (typeof this.getFilteredLogs === 'function') ? this.getFilteredLogs() : this.activeLogs;
            this.ui.renderFleetHub(this.activeTeams, filteredSegments, filteredLogs, this.fleetFilter, this.activeTasks);
            this.ui.updateKPIs(filteredSegments, filteredLogs, this.activeTeams);
          }
          return;
        } else if (type === 'TEAM_DELETED') {
          const delId = payload?.id || payload?.teamId;
          if (delId && Array.isArray(this.activeTeams)) {
            this.activeTeams = this.activeTeams.filter(t => t.id !== delId);
            const filteredSegments = (typeof this.getFilteredSegments === 'function') ? this.getFilteredSegments() : this.activeSegments;
            const filteredLogs = (typeof this.getFilteredLogs === 'function') ? this.getFilteredLogs() : this.activeLogs;
            this.ui.renderFleetHub(this.activeTeams, filteredSegments, filteredLogs, this.fleetFilter, this.activeTasks);
            this.ui.updateKPIs(filteredSegments, filteredLogs, this.activeTeams);
          }
          return;
        } else if (type === 'USERS_UPDATED') {
          api.getUsers().then(users => {
            this.activeUsers = users;
            if (this.currentView === 'users') {
              this.ui.renderUsersTable(this.activeUsers, this.pagination.users, this.usersFilter);
            }
          }).catch(() => {});
          return;
        }
        this.debouncedRefreshData(300);
      }
    });

    // 3. Sync Status Indicator (Connected / Reconnecting / Offline / Broadcast)
    window.addEventListener('berem:sync-status', (e) => {
      const status = e.detail?.status || 'connected';
      this.updateSyncStatusBadge(status);
    });

    // 3b. Offline Mutation Auto-Resync on Reconnection & SW Background Sync
    window.addEventListener('online', async () => {
      console.log('[App] 🌐 Network online: triggering auto-flush of offline mutations...');
      try {
        const res = await api.flushOfflineQueue();
        if (res && res.count > 0) {
          if (this.ui) this.ui.showToast(`🌐 Koneksi pulih: ${res.count} perubahan offline berhasil disinkronkan!`, 'success');
        }
        await api.syncAllPendingStores();
        this.debouncedRefreshData(100);
      } catch (err) {
        console.warn('[App] Online resync error:', err);
      }
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', async (event) => {
        if (event.data && event.data.type === 'TRIGGER_OFFLINE_SYNC') {
          console.log('[App] 🔄 SW triggered offline sync:', event.data.tag);
          const res = await api.flushOfflineQueue();
          if (res && res.count > 0 && this.ui) {
            this.ui.showToast(`🌐 Background Sync: ${res.count} data disinkronkan!`, 'info');
          }
          this.debouncedRefreshData(100);
        }
      });
    }

    // 3c. PWA BeforeInstallPrompt Handler
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstallPrompt = e;
      window.beremInstallPrompt = e;
      document.querySelectorAll('.btn-install-pwa, #btn-telemetry-install-pwa').forEach(el => {
        el.style.display = 'inline-flex';
      });
    });

    window.addEventListener('appinstalled', () => {
      this.deferredInstallPrompt = null;
      window.beremInstallPrompt = null;
      if (this.ui) this.ui.showToast('🎉 Aplikasi BEREM GIS Berhasil Terpasang!', 'success');
      document.querySelectorAll('.btn-install-pwa, #btn-telemetry-install-pwa').forEach(el => {
        el.style.display = 'none';
      });
    });

    // 4. Low-Frequency Fallback Polling (60s instead of aggressive polling since SSE handles real-time)
    setInterval(() => {
      if (!this.isSyncing) {
        this.debouncedRefreshData(100);
      }
    }, 60000);

    // 5. Global Keyboard Shortcuts (Esc closes side panel, Ctrl+K focuses search)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeTaskDetailSidePanel();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        const dbSearch = document.getElementById('db-search-input');
        if (this.currentView === 'database' && dbSearch) {
          e.preventDefault();
          dbSearch.focus();
          dbSearch.select?.();
        }
      }
    });
  }

  updateSyncStatusBadge(status) {
    const syncIndicator = document.getElementById('sync-indicator');
    if (!syncIndicator) return;

    const statusText = syncIndicator.querySelector('.status-text');

    switch (status) {
      case 'connected':
        syncIndicator.className = 'live-status-pill status-connected';
        if (statusText) statusText.textContent = 'LIVE SSE';
        syncIndicator.title = 'Terhubung ke Real-Time SSE Stream (Cloudflare Worker Edge)';
        break;
      case 'reconnecting':
        syncIndicator.className = 'live-status-pill status-reconnecting';
        if (statusText) statusText.textContent = 'RECONNECT';
        syncIndicator.title = 'Mencoba menyambung kembali ke SSE stream...';
        break;
      case 'offline':
        syncIndicator.className = 'live-status-pill status-offline';
        if (statusText) statusText.textContent = 'OFFLINE DB';
        syncIndicator.title = 'Offline: Bekerja pada IndexedDB lokal browser.';
        break;
      case 'broadcast_only':
      default:
        syncIndicator.className = 'live-status-pill status-broadcast';
        if (statusText) statusText.textContent = 'LOCAL MESH';
        syncIndicator.title = 'Sinkronisasi Multi-Tab Aktif (BroadcastChannel)';
        break;
    }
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

  /**
   * Perbarui tampilan Cloud Sync Indicator di navbar dengan waktu sync terakhir.
   * Dipanggil setiap kali cloud pull berhasil.
   */
  _updateCloudSyncIndicator() {
    const timeStr = this._lastCloudSyncAt
      ? this._lastCloudSyncAt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      : '--:--:--';
    const el = document.getElementById('cloud-sync-indicator');
    if (el) {
      el.innerHTML = `☁️ <span class="cloud-sync-time">${timeStr}</span>`;
      el.title = `Sinkronisasi cloud terakhir: ${timeStr}`;
    }
    document.querySelectorAll('.cloud-sync-time').forEach(node => {
      node.textContent = timeStr;
    });
  }

  /**
   * Force Sync: tarik semua store dari Cloudflare KV secara paksa lalu refresh.
   * Dipanggil dari tombol Force Sync di navbar.
   */
  async forceSyncFromCloud() {
    if (!navigator.onLine) {
      if (this.ui) this.ui.showToast('⚠️ Perangkat sedang offline. Sinkronisasi dibatalkan.', 'warning');
      return;
    }
    const btn = document.getElementById('btn-force-cloud-sync');
    if (btn) { btn.disabled = true; btn.textContent = '⏳'; }
    try {
      if (this.ui) this.ui.showToast('☁️ Menarik data terbaru dari server Cloudflare...', 'info');
      await api.syncFromCloudflare();
      this._lastCloudSyncAt = new Date();
      this._updateCloudSyncIndicator();
      await this.refreshData();
      if (this.ui) this.ui.showToast('✅ Sinkronisasi cloud selesai. Data terbaru ditampilkan.', 'success');
    } catch (err) {
      console.error('[App] Force sync gagal:', err);
      if (this.ui) this.ui.showToast('❌ Sinkronisasi cloud gagal. Periksa koneksi internet.', 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '🔄'; }
    }
  }

  async getSyncTelemetry() {
    const streamTelem = (api && api.syncStream) ? api.syncStream.getTelemetry() : {};
    let offlineCount = 0;
    try {
      offlineCount = await api.getOfflineQueueCount();
    } catch (_) {}

    return {
      ...streamTelem,
      offlineQueueCount: offlineCount,
      lastCloudSyncAt: this._lastCloudSyncAt ? this._lastCloudSyncAt.toISOString() : null,
      isSyncing: this.isSyncing,
      cacheName: 'berem-smart-cache-v10'
    };
  }

  async testPushNotification() {
    if (!api || !api.syncStream) return { success: false, reason: 'No sync stream' };
    const perm = await api.syncStream.requestNotificationPermission();
    if (perm !== 'granted') {
      if (this.ui) this.ui.showToast('⚠️ Izin notifikasi browser belum diberikan.', 'warning');
      return { success: false, permission: perm };
    }
    api.syncStream.showDesktopNotification('🚨 Uji Coba Push Alert BEREM GIS', {
      body: 'Sistem Telemetri & Notifikasi PWA Berjalan Optimal.',
      tag: 'test-push-notification',
      data: { url: window.location.href }
    });
    if (this.ui) this.ui.showToast('🔔 Notifikasi push simulasi berhasil dikirim!', 'success');
    return { success: true, permission: perm };
  }

  async flushOfflineQueue() {
    if (!api) return { success: false };
    const res = await api.flushOfflineQueue();
    if (res && res.count > 0 && this.ui) {
      this.ui.showToast(`✅ Berhasil menyinkronkan ${res.count} mutasi offline!`, 'success');
    }
    return res;
  }

  async installPWA() {
    if (!this.deferredInstallPrompt && !window.beremInstallPrompt) {
      if (this.ui) this.ui.showToast('ℹ️ Aplikasi sudah terpasang atau browser tidak mendukung prompt langsung.', 'info');
      return { success: false, reason: 'no-prompt' };
    }
    const promptEvent = this.deferredInstallPrompt || window.beremInstallPrompt;
    promptEvent.prompt();
    const choiceResult = await promptEvent.userChoice;
    if (choiceResult.outcome === 'accepted') {
      this.deferredInstallPrompt = null;
      window.beremInstallPrompt = null;
      return { success: true, outcome: 'accepted' };
    }
    return { success: false, outcome: 'dismissed' };
  }

  setupEventListeners() {
        // Audit Ledger Search & Filter Listeners
    const auditSearchInput = document.getElementById('audit-search-input');
    const btnClearAuditSearch = document.getElementById('btn-clear-audit-search');
    if (auditSearchInput) {
      auditSearchInput.addEventListener('input', (e) => {
        if (btnClearAuditSearch) {
          btnClearAuditSearch.style.display = e.target.value.trim().length > 0 ? 'inline-flex' : 'none';
        }
        this.handleAuditSearch(e.target.value);
      });
    }
    if (btnClearAuditSearch) {
      btnClearAuditSearch.addEventListener('click', () => {
        if (auditSearchInput) auditSearchInput.value = '';
        btnClearAuditSearch.style.display = 'none';
        this.handleAuditSearch('');
        if (auditSearchInput) auditSearchInput.focus();
      });
    }

    // Search listener for User Management Table
    const userSearchInput = document.getElementById('users-filter-search');
    if (userSearchInput) {
      userSearchInput.addEventListener('input', (e) => {
        this.usersFilter.keyword = e.target.value;
        this.pagination.users.page = 1;
        this.applyFiltersAndRefresh();
      });
    }
    const btnClearUserSearch = document.getElementById('btn-clear-users-search');
    if (btnClearUserSearch) {
      btnClearUserSearch.addEventListener('click', () => {
        if (userSearchInput) userSearchInput.value = '';
        this.usersFilter.keyword = '';
        this.pagination.users.page = 1;
        this.applyFiltersAndRefresh();
      });
    }

    // Close user dropdown when clicking outside
    document.addEventListener('click', (e) => {
      const dropdownWrap = document.querySelector('.user-profile-header-wrap');
      if (dropdownWrap && !dropdownWrap.contains(e.target)) {
        this.ui.toggleUserDropdown(false);
      }
    });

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

    // Database Grid Search & Live Clear
    const dbSearchInput = document.getElementById('db-search-input');
    const btnClearDbSearch = document.getElementById('btn-clear-db-search');
    if (dbSearchInput) {
      const toggleClearBtn = () => {
        if (btnClearDbSearch) {
          btnClearDbSearch.style.display = dbSearchInput.value.trim().length > 0 ? 'inline-flex' : 'none';
        }
        this.updateDatabaseFilterBadge();
      };
      dbSearchInput.addEventListener('input', (e) => {
        toggleClearBtn();
        this.filterEngine.setFilter('keyword', e.target.value);
      });
      dbSearchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          dbSearchInput.value = '';
          toggleClearBtn();
          this.filterEngine.setFilter('keyword', '');
        }
      });
      if (btnClearDbSearch) {
        btnClearDbSearch.addEventListener('click', (e) => {
          e.preventDefault();
          dbSearchInput.value = '';
          toggleClearBtn();
          this.filterEngine.setFilter('keyword', '');
          dbSearchInput.focus();
        });
      }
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

    // Team Detail Right Side Panel Close Button
    const btnCloseTeamDetail = document.getElementById('btn-close-team-panel');
    if (btnCloseTeamDetail) {
      btnCloseTeamDetail.addEventListener('click', () => {
        const teamPanel = document.getElementById('side-panel-team-detail');
        if (teamPanel) teamPanel.classList.remove('open');
      });
    }

    // Filter selects
    const filterRoadType = document.getElementById('filter-roadtype');
    const filterTeam = document.getElementById('filter-team');
    const filterCategory = document.getElementById('filter-category');
    const filterStatus = document.getElementById('filter-status');
    const filterDateStart = document.getElementById('filter-date-start');
    const filterDateEnd = document.getElementById('filter-date-end');
    const filterResetBtn = document.getElementById('btn-reset-filters');

    if (filterRoadType) filterRoadType.addEventListener('change', (e) => this.setMapRoadTypeFilter(e.target.value));
    if (filterTeam) filterTeam.addEventListener('change', (e) => this.filterEngine.setFilter('team', e.target.value));
    if (filterCategory) filterCategory.addEventListener('change', (e) => this.filterEngine.setFilter('category', e.target.value));
    if (filterStatus) filterStatus.addEventListener('change', (e) => this.filterEngine.setFilter('status', e.target.value));
    if (filterDateStart) filterDateStart.addEventListener('change', (e) => this.filterEngine.setFilter('dateStart', e.target.value));
    if (filterDateEnd) filterDateEnd.addEventListener('change', (e) => this.filterEngine.setFilter('dateEnd', e.target.value));
    if (filterResetBtn) filterResetBtn.addEventListener('click', () => window.beremFilter.clearAll());

    // 1. Time-Travel Aging Simulation Slider Listener (1-Line Slider with Floating Bubble)
    const timeTravelSlider = document.getElementById('time-travel-slider');
    const timeTravelBubble = document.getElementById('time-travel-bubble');

    if (timeTravelSlider) {
      const timeTravelChips = document.querySelectorAll('.btn-time-travel-chip');

      const updateBubblePosition = (days) => {
        const d = Number(days) || 0;
        const min = Number(timeTravelSlider.min) || 0;
        const max = Number(timeTravelSlider.max) || 30;
        const pct = ((d - min) / (max - min)) * 100;

        if (timeTravelBubble) {
          timeTravelBubble.style.left = `${pct}%`;
          timeTravelBubble.textContent = d === 0 ? 'Hari Ini (0 Hari)' : `+${d} Hari`;
        }
      };

      const handleTimeTravelChange = (days) => {
        const d = Number(days) || 0;
        timeTravelSlider.value = d;
        updateBubblePosition(d);
        if (timeTravelBubble) {
          timeTravelBubble.classList.add('active');
        }

        // Sync active state on number preset chips
        if (timeTravelChips && timeTravelChips.length > 0) {
          timeTravelChips.forEach(chip => {
            const chipVal = Number(chip.getAttribute('data-days'));
            chip.classList.toggle('active', chipVal === d);
          });
        }

        if (this.map && this.map.setTimeTravelOffset) {
          this.map.setTimeTravelOffset(d);
        }
        // Simultaneously update Straight-Line Ribbon Deck
        const { filteredSegments } = this.filterEngine.apply(this.activeSegments, this.activeLogs);
        this.ui.renderCorridorCyclesDeck(
          filteredSegments,
          this.activeTasks,
          this.map,
          this.cyclesFilterKeyword,
          this.cyclesSortMode,
          this.cyclesStatusFilter || 'all',
          this.pagination.cycles,
          this.cyclesRoadTypeFilter || 'all'
        );
      };

      // Click listener for number preset buttons (0, 5, 10, 15, 20, 30)
      if (timeTravelChips && timeTravelChips.length > 0) {
        timeTravelChips.forEach(chip => {
          chip.addEventListener('click', () => {
            const days = Number(chip.getAttribute('data-days')) || 0;
            handleTimeTravelChange(days);
          });
        });
      }

      timeTravelSlider.addEventListener('input', (e) => {
        handleTimeTravelChange(e.target.value);
      });

      timeTravelSlider.addEventListener('mouseenter', () => {
        updateBubblePosition(timeTravelSlider.value);
        if (timeTravelBubble) timeTravelBubble.classList.add('active');
      });

      timeTravelSlider.addEventListener('mouseleave', () => {
        if (timeTravelBubble) timeTravelBubble.classList.remove('active');
      });

      // Initial position setup
      updateBubblePosition(0);
    }

    // 1c. Super Advance Smart Filter Hub for Worklogs (Single Button Trigger + Flyout + Presets)
    const btnToggleFilter = document.getElementById('btn-toggle-worklogs-filter');
    const btnCloseFlyout = document.getElementById('btn-close-worklogs-flyout');
    const flyout = document.getElementById('worklogs-filter-flyout');

    if (btnToggleFilter && flyout) {
      btnToggleFilter.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = flyout.style.display === 'flex';
        this.toggleWorklogsFilterFlyout(!isOpen);
      });
    }

    if (btnCloseFlyout) {
      btnCloseFlyout.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleWorklogsFilterFlyout(false);
      });
    }

    // Close flyout when clicking outside
    document.addEventListener('click', (e) => {
      if (flyout && flyout.style.display === 'flex') {
        if (!e.target.closest('#worklogs-filter-flyout') && !e.target.closest('#btn-toggle-worklogs-filter')) {
          this.toggleWorklogsFilterFlyout(false);
        }
      }
      const appFlyout = document.getElementById('approval-filter-flyout');
      if (appFlyout && appFlyout.style.display === 'flex') {
        if (!e.target.closest('#approval-filter-flyout') && !e.target.closest('#btn-toggle-approval-filter')) {
          this.toggleApprovalFilterFlyout(false);
        }
      }
    });

    // Live Search & Clear
    const worklogsSearch = document.getElementById('worklogs-search-input');
    const btnClearSearch = document.getElementById('btn-clear-worklogs-search');
    if (worklogsSearch) {
      worklogsSearch.addEventListener('input', (e) => {
        this.setWorklogsFilter('keyword', e.target.value);
      });
    }
    if (btnClearSearch) {
      btnClearSearch.addEventListener('click', () => {
        if (worklogsSearch) worklogsSearch.value = '';
        this.setWorklogsFilter('keyword', '');
      });
    }

    // Quick Presets
    ['all', 'pending', 'approved', 'today'].forEach(p => {
      const btn = document.getElementById(`preset-worklog-${p}`);
      if (btn) {
        btn.addEventListener('click', () => {
          this.setWorklogsFilter('preset', p);
        });
      }
    });

    // Reset All Buttons
    const btnResetAll = document.getElementById('btn-reset-worklogs-all-filters');
    const btnFlyoutReset = document.getElementById('btn-flyout-reset');
    if (btnResetAll) btnResetAll.addEventListener('click', () => this.resetWorklogsFilters());
    if (btnFlyoutReset) btnFlyoutReset.addEventListener('click', () => this.resetWorklogsFilters());

    // Apply Button inside Flyout
    const btnFlyoutApply = document.getElementById('btn-flyout-apply');
    if (btnFlyoutApply) {
      btnFlyoutApply.addEventListener('click', () => {
        this.toggleWorklogsFilterFlyout(false);
        this.ui.showToast('Filter lanjutan berhasil diterapkan', 'info');
      });
    }

    // Form inputs inside flyout
    const worklogsTeam = document.getElementById('worklogs-filter-team');
    const worklogsStatus = document.getElementById('worklogs-filter-status');
    const worklogsCategory = document.getElementById('worklogs-filter-category');
    const worklogsGeofence = document.getElementById('worklogs-filter-geofence');
    const worklogsDateStart = document.getElementById('worklogs-filter-date-start');
    const worklogsDateEnd = document.getElementById('worklogs-filter-date-end');

    if (worklogsTeam) worklogsTeam.addEventListener('change', (e) => this.setWorklogsFilter('team', e.target.value));
    if (worklogsStatus) worklogsStatus.addEventListener('change', (e) => this.setWorklogsFilter('status', e.target.value));
    if (worklogsCategory) worklogsCategory.addEventListener('change', (e) => this.setWorklogsFilter('category', e.target.value));
    if (worklogsGeofence) worklogsGeofence.addEventListener('change', (e) => this.setWorklogsFilter('geofence', e.target.value));
    if (worklogsDateStart) worklogsDateStart.addEventListener('change', (e) => this.setWorklogsFilter('dateStart', e.target.value));
    if (worklogsDateEnd) worklogsDateEnd.addEventListener('change', (e) => this.setWorklogsFilter('dateEnd', e.target.value));

    // =========================================================================
    // KANBAN ADVANCE FILTER LISTENERS
    // =========================================================================
    const kanbanSearch = document.getElementById('kanban-filter-search');
    const btnClearKanban = document.getElementById('btn-clear-kanban-search');
    if (kanbanSearch) {
      kanbanSearch.addEventListener('input', (e) => {
        const val = e.target.value;
        if (btnClearKanban) btnClearKanban.style.display = val ? 'inline-flex' : 'none';
        this.setKanbanFilter('keyword', val);
      });
    }
    if (btnClearKanban) {
      btnClearKanban.addEventListener('click', () => {
        if (kanbanSearch) kanbanSearch.value = '';
        btnClearKanban.style.display = 'none';
        this.setKanbanFilter('keyword', '');
      });
    }

    // Kanban Click Outside to close flyout
    document.addEventListener('click', (e) => {
      const flyout = document.getElementById('kanban-filter-flyout');
      if (flyout && flyout.style.display === 'flex') {
        if (!e.target.closest('#kanban-filter-flyout') && !e.target.closest('#btn-toggle-kanban-filter')) {
          this.toggleKanbanFilterFlyout(false);
        }
      }
    });

    // =========================================================================
    // FLEET ADVANCE FILTER LISTENERS
    // =========================================================================
    const fleetSearch = document.getElementById('fleet-filter-search');
    const btnClearFleet = document.getElementById('btn-clear-fleet-search');
    if (fleetSearch) {
      fleetSearch.addEventListener('input', (e) => {
        const val = e.target.value;
        if (btnClearFleet) btnClearFleet.style.display = val ? 'inline-flex' : 'none';
        this.setFleetFilter('keyword', val);
      });
    }
    if (btnClearFleet) {
      btnClearFleet.addEventListener('click', () => {
        if (fleetSearch) fleetSearch.value = '';
        btnClearFleet.style.display = 'none';
        this.setFleetFilter('keyword', '');
      });
    }

    // Fleet Click Outside to close flyout
    document.addEventListener('click', (e) => {
      const flyout = document.getElementById('fleet-filter-flyout');
      if (flyout && flyout.style.display === 'flex') {
        if (!e.target.closest('#fleet-filter-flyout') && !e.target.closest('#btn-toggle-fleet-filter')) {
          this.toggleFleetFilterFlyout(false);
        }
      }
    });

    // Corridor Cycles View Search, Clear, and Sort Listeners
    const cyclesSearch = document.getElementById('cycles-search-input');
    const btnClearCyclesSearch = document.getElementById('btn-clear-cycles-search');
    const cyclesSort = document.getElementById('cycles-sort-select');

    if (cyclesSearch) {
      cyclesSearch.addEventListener('input', (e) => {
        this.cyclesFilterKeyword = e.target.value;
        this.pagination.cycles.page = 1;
        this.applyFiltersAndRefresh();
      });
    }

    if (btnClearCyclesSearch) {
      btnClearCyclesSearch.addEventListener('click', () => {
        if (cyclesSearch) cyclesSearch.value = '';
        this.cyclesFilterKeyword = '';
        this.pagination.cycles.page = 1;
        this.applyFiltersAndRefresh();
      });
    }

    if (cyclesSort) {
      cyclesSort.addEventListener('change', (e) => {
        this.cyclesSortMode = e.target.value;
        this.pagination.cycles.page = 1;
        this.applyFiltersAndRefresh();
      });
    }

    // 2. Bottom-Right Info Legend Toggle & Popup Handler
    const btnLegendToggle = document.getElementById('btn-legend-info-toggle');
    const legendPopup = document.getElementById('map-legend-popup');
    const btnCloseLegend = document.getElementById('btn-close-legend-popup');

    if (btnLegendToggle && legendPopup) {
      btnLegendToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = legendPopup.style.display === 'block';
        legendPopup.style.display = isOpen ? 'none' : 'block';
        btnLegendToggle.classList.toggle('active', !isOpen);
      });

      if (btnCloseLegend) {
        btnCloseLegend.addEventListener('click', (e) => {
          e.stopPropagation();
          legendPopup.style.display = 'none';
          btnLegendToggle.classList.remove('active');
        });
      }

      // Close when clicking anywhere else on map/document
      document.addEventListener('click', (e) => {
        if (!e.target.closest('#map-legend-container')) {
          legendPopup.style.display = 'none';
          btnLegendToggle.classList.remove('active');
        }
      });
    }

    // 1. Priority Hero Cards (Big High-Contrast Urgensi at Top)
    const prioHeroCards = document.querySelectorAll('.priority-hero-card, .priority-radio-card');
    if (prioHeroCards) {
      prioHeroCards.forEach(card => {
        card.addEventListener('click', () => {
          prioHeroCards.forEach(c => c.classList.remove('active'));
          card.classList.add('active');
          const radio = card.querySelector('input[type="radio"]');
          if (radio) {
            radio.checked = true;
          }
        });
      });
    }

    // 2. Sumber Penugasan (Compact Source Radio Cards) & Dynamic Directive Section Toggle
    const sourceCards = document.querySelectorAll('.source-radio-card, .task-type-radio-card');
    const directiveSection = document.getElementById('assign-directive-section');
    const directiveTitle = document.getElementById('assign-directive-title');
    const directiveBadge = document.getElementById('assign-directive-badge');
    const directiveLabelBy = document.getElementById('assign-directive-label-by');
    const directiveLabelHotspot = document.getElementById('assign-directive-label-hotspot');
    const directiveLabelNotes = document.getElementById('assign-directive-label-notes');
    const directiveInputBy = document.getElementById('assign-directive-by');
    const directiveInputHotspot = document.getElementById('assign-directive-hotspot');
    const directiveInputNotes = document.getElementById('assign-directive-notes');

    const sourceConfig = {
      'LEADERSHIP_URGENT': {
        show: true,
        title: '🏛️ Arahan & Urgensi Pimpinan',
        badge: 'Prioritas Pimpinan',
        badgeClass: 'badge-red',
        themeBorder: 'rgba(239, 68, 68, 0.45)',
        themeBg: 'rgba(239, 68, 68, 0.08)',
        labelBy: 'Pemberi Instruksi',
        defaultBy: 'Admin Pusat Berem',
        labelHotspot: 'Lokasi / Target Hotspot Pimpinan',
        placeholderHotspot: 'mis: Tikungan KM 2 / Jembatan Merah Putih',
        labelNotes: 'Catatan Instruksi Urgensi',
        placeholderNotes: 'Pemangkasan semak menghalangi rambu lalu lintas sebelum agenda peninjauan pimpinan...'
      },
      'CITIZEN_REPORT': {
        show: true,
        title: '📢 Disposisi Pengaduan Masyarakat (SP4N LAPOR!)',
        badge: 'Aduan Publik',
        badgeClass: 'badge-cyan',
        themeBorder: 'rgba(14, 165, 233, 0.45)',
        themeBg: 'rgba(14, 165, 233, 0.08)',
        labelBy: 'Kanal Aduan / Nama Pelapor',
        defaultBy: 'Kanal SP4N LAPOR! Kota Ambon',
        labelHotspot: 'Titik Lokasi Keluhan Warga',
        placeholderHotspot: 'mis: Depan Gereja Poka / Depan Sekolah',
        labelNotes: 'Uraian Keluhan Warga',
        placeholderNotes: 'Rumput liar menutupi saluran drainase dan menghalangi jarak pandang penyeberangan...'
      },
      'EMERGENCY_BKO': {
        show: true,
        title: '⚡ Tanggap Darurat & BKO Lintas Wilayah',
        badge: 'Tanggap Darurat',
        badgeClass: 'badge-purple',
        themeBorder: 'rgba(168, 85, 247, 0.45)',
        themeBg: 'rgba(168, 85, 247, 0.08)',
        labelBy: 'Dasar Perintah / Posko BKO',
        defaultBy: 'Posko Siaga Bidang Tata Lingkungan DLHP',
        labelHotspot: 'Sektor Operasi Tanggap Darurat',
        placeholderHotspot: 'mis: Ruas JMP - Hative Besar',
        labelNotes: 'Instruksi Tanggap Cepat',
        placeholderNotes: 'Pembersihan material ranting pohon dan rumput pasca longsor/bencana...'
      },
      'OTHER_SOURCE': {
        show: true,
        title: '📌 Sumber Penugasan Khusus / Lainnya',
        badge: 'Sumber Lainnya',
        badgeClass: 'badge-teal',
        themeBorder: 'rgba(6, 182, 212, 0.45)',
        themeBg: 'rgba(6, 182, 212, 0.08)',
        labelBy: 'Nama / Jenis Sumber Penugasan (Wajib Diisi)',
        defaultBy: '',
        placeholderBy: 'mis: Temuan Patroli Lapangan / Musrenbang / Forum RT-RW',
        labelHotspot: 'Lokasi / Sasaran Khusus',
        placeholderHotspot: 'mis: Kawasan Permukiman / Area Publik Khusus',
        labelNotes: 'Catatan & Rincian Penugasan Lainnya',
        placeholderNotes: 'Tuliskan rincian dan latar belakang penugasan khusus ini...'
      },
      'INTER_AGENCY_REQUEST': {
        show: true,
        title: '🏢 Permohonan Dukungan Lintas Instansi / Mitra',
        badge: 'Lintas Instansi',
        badgeClass: 'badge-cyan',
        themeBorder: 'rgba(59, 130, 246, 0.45)',
        themeBg: 'rgba(59, 130, 246, 0.08)',
        labelBy: 'Instansi / Mitra Pemohon',
        defaultBy: 'Kantor Kecamatan / Kodim / Polresta Ambon',
        placeholderBy: 'mis: Kantor Kecamatan / Polsek / Kodim',
        labelHotspot: 'Lokasi Fasilitas / Koridor Permohonan',
        placeholderHotspot: 'mis: Depan Mako / Area Kantor Camat / Kompleks Asrama',
        labelNotes: 'Nomor Surat & Uraian Permohonan',
        placeholderNotes: 'Tindak lanjut Surat Permohonan Bantuan perihal pembersihan bahu jalan & saluran lingkungan...'
      },
      'CITY_EVENT': {
        show: true,
        title: '🎪 Sterilisasi Koridor Event & Hari Besar Kota',
        badge: 'Agenda Kota',
        badgeClass: 'badge-indigo',
        themeBorder: 'rgba(99, 102, 241, 0.45)',
        themeBg: 'rgba(99, 102, 241, 0.08)',
        labelBy: 'Panitia Penyelenggara / Protokol',
        defaultBy: 'Protokol Setda Kota Ambon',
        placeholderBy: 'mis: Protokol Setda / Panitia HUT Kota',
        labelHotspot: 'Rute Lintasan / Panggung Acara',
        placeholderHotspot: 'mis: Koridor Rute Kirab Pawai / Lintasan Marathon',
        labelNotes: 'Petunjuk Khusus Sterilisasi',
        placeholderNotes: 'Pembersihan menyeluruh berem dan saluran tepi sebelum gladi bersih & pembukaan acara...'
      }
    };

    if (sourceCards) {
      sourceCards.forEach(card => {
        card.addEventListener('click', () => {
          sourceCards.forEach(c => c.classList.remove('active'));
          card.classList.add('active');
          const radio = card.querySelector('input[type="radio"]');
          if (radio) {
            radio.checked = true;
            const cfg = sourceConfig[radio.value] || { show: false };
            if (directiveSection) {
              directiveSection.style.display = cfg.show ? 'block' : 'none';
              if (cfg.show) {
                if (cfg.themeBorder) directiveSection.style.borderColor = cfg.themeBorder;
                if (cfg.themeBg) directiveSection.style.background = cfg.themeBg;
                if (directiveTitle) directiveTitle.textContent = cfg.title;
                if (directiveBadge) {
                  directiveBadge.textContent = cfg.badge;
                  directiveBadge.className = `badge ${cfg.badgeClass || 'badge-red'}`;
                }
                if (directiveLabelBy) directiveLabelBy.textContent = cfg.labelBy;
                if (directiveLabelHotspot) directiveLabelHotspot.textContent = cfg.labelHotspot;
                if (directiveLabelNotes) directiveLabelNotes.textContent = cfg.labelNotes;
                if (directiveInputBy) {
                  directiveInputBy.value = cfg.defaultBy !== undefined ? cfg.defaultBy : '';
                  directiveInputBy.placeholder = cfg.placeholderBy || '';
                  if (radio.value === 'OTHER_SOURCE') {
                    setTimeout(() => directiveInputBy.focus(), 150);
                  }
                }
                if (directiveInputHotspot) directiveInputHotspot.placeholder = cfg.placeholderHotspot;
                if (directiveInputNotes) directiveInputNotes.placeholder = cfg.placeholderNotes;
              }
            }
          }
        });
      });
    }

    // 3. Admin Task Assignment Form Submit (Enterprise Multi-Dispatch with Confirmation Dialog)
    const assignForm = document.getElementById('form-task-assign');
    const btnConfirmExecuteSpk = document.getElementById('btn-confirm-execute-spk');

    if (assignForm) {
      assignForm.addEventListener('submit', (e) => {
        e.preventDefault();

        // 1. Gather Selected Segments & Custom Spatial Corridors
        const selectedSegIds = Array.from(this.ui.assignSelectedSegmentIds || [])
          .filter(id => id && !String(id).toUpperCase().startsWith('TEAM-'));
        const customCorridors = this.ui.assignCustomCorridors || [];

        if (selectedSegIds.length === 0 && customCorridors.length === 0) {
          this.ui.showToast('Pilih minimal 1 ruas jalan atau tentukan koridor kustom di peta!', 'warning');
          return;
        }

        // 2. Gather Selected Teams
        const selectedTeamIds = Array.from(this.ui.assignSelectedTeamIds || []);
        if (selectedTeamIds.length === 0) {
          this.ui.showToast('Pilih minimal 1 regu pelaksana lapangan!', 'warning');
          return;
        }

        // 3. Gather Selected Categories
        const selectedCategories = Array.from(this.ui.assignSelectedCategories || []);
        if (selectedCategories.length === 0) {
          this.ui.showToast('Pilih minimal 1 kategori pekerjaan!', 'warning');
          return;
        }

        // 4. Gather Schedule & Task Metadata
        const checkedRadio = document.querySelector('input[name="assign-task-type"]:checked');
        const taskType = checkedRadio ? checkedRadio.value : 'LEADERSHIP_URGENT';

        const startTimeInput = document.getElementById('assign-start-time')?.value;
        const priority = document.querySelector('input[name="assign-priority"]:checked')?.value || 'Tinggi';
        const notes = document.getElementById('assign-notes')?.value || '';

        const dueDate = this.ui.assignCalculatedDueDate || (new Date().toISOString().split('T')[0]);
        const durationLabel = this.ui.assignCalculatedDurationLabel || 'Est. 3 Hari Kerja';

        const directiveIssuedBy = document.getElementById('assign-directive-by')?.value || '';
        const hotspotLocation = document.getElementById('assign-directive-hotspot')?.value || '';
        const directiveNote = document.getElementById('assign-directive-notes')?.value || notes || '';

        // Validation for OTHER_SOURCE custom input
        if (taskType === 'OTHER_SOURCE' && !directiveIssuedBy.trim()) {
          this.ui.showToast('⚠️ Harap isi nama / jenis sumber penugasan lainnya terlebih dahulu!', 'warning');
          const inputBy = document.getElementById('assign-directive-by');
          if (inputBy) {
            inputBy.focus();
            inputBy.style.borderColor = '#ef4444';
            setTimeout(() => { if (inputBy) inputBy.style.borderColor = ''; }, 2000);
          }
          return;
        }

        // 5. IF THIS IS AN EDIT OPERATION ON AN EXISTING SPK (Admin Edit Mode)
        if (this.ui.currentEditingTaskId) {
          const editTaskId = this.ui.currentEditingTaskId;
          const currentTask = (this.activeTasks || []).find(t => String(t.id) === String(editTaskId));
          const primarySegId = selectedSegIds[0] || currentTask?.segmentId || null;
          const primarySeg = (this.activeSegments || []).find(s => s.id === primarySegId);
          const primaryTeamId = selectedTeamIds[0] || currentTask?.teamId || null;
          const primaryTeam = (this.activeTeams || []).find(t => t.id === primaryTeamId);

          const updatedFields = {
            priority: priority,
            taskType: taskType,
            category: selectedCategories[0] || currentTask?.category || 'Potong Rumput',
            categories: selectedCategories.length > 0 ? selectedCategories : (currentTask?.categories || ['Potong Rumput']),
            instructions: notes || directiveNote || currentTask?.instructions || '',
            notes: notes || directiveNote || currentTask?.notes || '',
            directiveIssuedBy: (directiveIssuedBy && directiveIssuedBy.trim() && directiveIssuedBy !== 'Kepala Dinas DLHP Kota Ambon') ? directiveIssuedBy.trim() : (currentTask?.directiveIssuedBy || 'Admin Pusat Berem'),
            hotspotLocation: hotspotLocation || currentTask?.hotspotLocation || '',
            directiveNote: directiveNote || currentTask?.directiveNote || '',
            executiveDirectives: {
              hasDirective: taskType === 'LEADERSHIP_URGENT' || taskType === 'EMERGENCY_BKO' || !!directiveIssuedBy,
              issuedBy: (directiveIssuedBy && directiveIssuedBy.trim() && directiveIssuedBy !== 'Kepala Dinas DLHP Kota Ambon') ? directiveIssuedBy.trim() : (currentTask?.directiveIssuedBy || 'Admin Pusat Berem'),
              instructionNote: directiveNote || currentTask?.directiveNote || '',
              hotspotLocation: hotspotLocation || currentTask?.hotspotLocation || '',
              targetDate: dueDate || currentTask?.dueDate || ''
            },
            _source: 'admin_edit'
          };

          if (primarySegId) updatedFields.segmentId = primarySegId;
          if (primarySeg) {
            updatedFields.segmentName = primarySeg.name || primarySeg.roadName;
            if (primarySeg.lengthMeter) updatedFields.targetLengthMeter = primarySeg.lengthMeter;
            if (primarySeg.staStart || primarySeg.staEnd) updatedFields.staRange = `${primarySeg.staStart || 'STA 0'} s/d ${primarySeg.staEnd || ''}`;
          }
          if (primaryTeamId) updatedFields.teamId = primaryTeamId;
          if (primaryTeam) {
            updatedFields.teamName = primaryTeam.name;
            if (primaryTeam.supervisor) updatedFields.supervisor = primaryTeam.supervisor;
          }
          if (startTimeInput) updatedFields.assignedDate = startTimeInput.split('T')[0];
          if (dueDate) updatedFields.dueDate = dueDate;

          this.handleUpdateTaskSubmit(editTaskId, updatedFields);
          this.ui.currentEditingTaskId = null;
          this.ui.closeModal('modal-task-assign');
          return;
        }

        // Combine categories label
        const categoryLabel = selectedCategories.join(' + ');

        // Team map & names
        const teamObjects = selectedTeamIds.map(tId => (this.activeTeams || []).find(t => t.id === tId) || { id: tId, name: `Regu ${tId}` });
        const combinedTeamNames = teamObjects.map(t => t.name).join(', ');
        const totalWorkforce = teamObjects.reduce((acc, t) => acc + (t.membersCount || t.members || 8), 0);

        // Distance & Target calculations
        let totalDistanceMeters = 0;
        selectedSegIds.forEach(sId => {
          const seg = (this.activeSegments || []).find(s => s.id === sId);
          if (seg) totalDistanceMeters += (seg.lengthMeter || 0);
        });
        customCorridors.forEach(c => {
          totalDistanceMeters += (c.distanceMeters || 0);
        });
        const totalKm = (totalDistanceMeters / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

        // Source Title mapping
        const sourceTitles = {
          'LEADERSHIP_URGENT': '🏛️ Arahan Pimpinan',
          'CITIZEN_REPORT': '📢 Aduan Warga',
          'EMERGENCY_BKO': '⚡ Tanggap Darurat',
          'OTHER_SOURCE': '📌 Lainnya',
          'INTER_AGENCY_REQUEST': '🏢 Lintas Instansi',
          'CITY_EVENT': '🎪 Event Kota'
        };
        let sourceDisplayName = sourceTitles[taskType] || '🎯 Sumber SPK';
        if (taskType === 'OTHER_SOURCE' && directiveIssuedBy.trim()) {
          sourceDisplayName = `📌 ${directiveIssuedBy.trim()}`;
        }

        // Targets Summary string
        let targetsSummary = '';
        if (selectedSegIds.length > 0 && customCorridors.length > 0) {
          targetsSummary = `${selectedSegIds.length} Ruas Master + ${customCorridors.length} Koridor Kustom`;
        } else if (selectedSegIds.length > 0) {
          targetsSummary = `${selectedSegIds.length} Ruas Jalan Master`;
        } else {
          targetsSummary = `${customCorridors.length} Koridor Spasial Kustom`;
        }

        // Store payload in instance
        this.pendingSpkPayload = {
          selectedSegIds,
          customCorridors,
          selectedTeamIds,
          selectedCategories,
          taskType,
          startTimeInput,
          priority,
          notes,
          dueDate,
          durationLabel,
          directiveIssuedBy,
          hotspotLocation,
          directiveNote,
          categoryLabel,
          teamObjects,
          combinedTeamNames
        };

        // Populate Confirmation Modal Elements
        const elPriority = document.getElementById('confirm-spk-priority');
        const elSource = document.getElementById('confirm-spk-source');
        const elTargets = document.getElementById('confirm-spk-targets');
        const elDistance = document.getElementById('confirm-spk-distance');
        const elCategories = document.getElementById('confirm-spk-categories');
        const elTeams = document.getElementById('confirm-spk-teams');
        const elEta = document.getElementById('confirm-spk-eta');

        if (elPriority) {
          const pColor = priority === 'Kritis' ? 'text-red' : (priority === 'Tinggi' ? 'text-amber' : 'text-green');
          const pIcon = priority === 'Kritis' ? '⚠️' : (priority === 'Tinggi' ? '🔥' : '🟢');
          elPriority.innerHTML = `<span class="${pColor}">${pIcon} ${priority}</span>`;
        }
        if (elSource) elSource.textContent = sourceDisplayName;
        if (elTargets) elTargets.textContent = targetsSummary;
        if (elDistance) elDistance.textContent = `${totalDistanceMeters.toLocaleString('id-ID')} m (${totalKm} km)`;
        if (elCategories) elCategories.textContent = selectedCategories.join(', ');
        if (elTeams) elTeams.textContent = `${combinedTeamNames} (${totalWorkforce} Personel)`;
        if (elEta) elEta.textContent = `${durationLabel} (Due: ${dueDate})`;

        // Open Confirmation Alert Modal
        this.ui.openModal('modal-confirm-assign-spk');
      });
    }

    // Confirmation Modal Action Submit
    if (btnConfirmExecuteSpk) {
      btnConfirmExecuteSpk.addEventListener('click', async () => {
        if (!this.pendingSpkPayload) return;
        if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
          this.ui.showToast('Akses Ditolak: Penugasan SPK hanya dapat diterbitkan oleh Admin dan Super Admin!', 'error');
          return;
        }

        btnConfirmExecuteSpk.disabled = true;
        btnConfirmExecuteSpk.innerHTML = '⏳ Menerbitkan SPK...';

        try {
          const {
            selectedSegIds,
            customCorridors,
            selectedCategories,
            taskType,
            startTimeInput,
            priority,
            notes,
            dueDate,
            durationLabel,
            directiveIssuedBy,
            hotspotLocation,
            directiveNote,
            categoryLabel,
            teamObjects,
            combinedTeamNames
          } = this.pendingSpkPayload;

          const createdTasks = [];

          // A. Generate tasks for predefined road segments
          for (const segId of selectedSegIds) {
            const seg = (this.activeSegments || []).find(s => s.id === segId);
            const segmentName = seg ? (seg.name || seg.roadName || seg.id) : segId;
            const targetLengthMeter = seg ? (seg.lengthMeter || 500) : 500;

            for (const teamObj of teamObjects) {
              const taskRecord = await api.createTask({
                taskType,
                segmentId: segId,
                segmentName,
                teamId: teamObj.id,
                teamName: teamObj.name,
                supervisorId: teamObj.supervisorId || null,
                supervisor: teamObj.supervisor || null,
                category: categoryLabel,
                categories: selectedCategories,
                priority,
                assignedDate: startTimeInput ? startTimeInput.split('T')[0] : (new Date().toISOString().split('T')[0]),
                startTime: startTimeInput || new Date().toISOString(),
                dueDate: dueDate,
                targetLengthMeter,
                duration: durationLabel,
                directiveIssuedBy: (directiveIssuedBy && directiveIssuedBy.trim() && directiveIssuedBy !== 'Kepala Dinas DLHP Kota Ambon') ? directiveIssuedBy.trim() : 'Admin Pusat Berem',
                hotspotLocation,
                directiveNote,
                notes: notes ? `${notes} (Regu: ${combinedTeamNames})` : `Multi-Dispatch SPK: ${categoryLabel}`
              });
              createdTasks.push(taskRecord);
            }
          }

          // B. Generate tasks for custom spatial corridors
          for (const corr of customCorridors) {
            const corridorName = corr.name || 'Custom Spatial Corridor';
            const targetLengthMeter = corr.distanceMeters || 250;

            for (const teamObj of teamObjects) {
              const taskRecord = await api.createTask({
                taskType,
                segmentId: corr.id || `custom-corr-${Date.now()}`,
                segmentName: `📍 ${corridorName}`,
                teamId: teamObj.id,
                teamName: teamObj.name,
                supervisorId: teamObj.supervisorId || null,
                supervisor: teamObj.supervisor || null,
                category: categoryLabel,
                categories: selectedCategories,
                priority,
                assignedDate: startTimeInput ? startTimeInput.split('T')[0] : (new Date().toISOString().split('T')[0]),
                startTime: startTimeInput || new Date().toISOString(),
                dueDate: dueDate,
                targetLengthMeter,
                duration: durationLabel,
                directiveIssuedBy: (directiveIssuedBy && directiveIssuedBy.trim() && directiveIssuedBy !== 'Kepala Dinas DLHP Kota Ambon') ? directiveIssuedBy.trim() : 'Admin Pusat Berem',
                hotspotLocation: hotspotLocation || corridorName,
                directiveNote,
                isCustomSpatial: true,
                coordinates: corr.coordinates || corr.points || [],
                notes: notes ? `${notes} (Regu: ${combinedTeamNames})` : `Custom Spatial SPK: ${categoryLabel}`
              });
              createdTasks.push(taskRecord);
            }
          }

          // Reset states
          this.ui.assignCustomCorridors = [];
          this.pendingSpkPayload = null;

          if (Array.isArray(this.activeTasks)) {
            this.activeTasks.push(...createdTasks);
          }

          this.ui.closeModal('modal-confirm-assign-spk');
          this.ui.closeModal('modal-task-assign');
          this.applyFiltersAndRefresh();

          const totalTargets = selectedSegIds.length + customCorridors.length;
          this.ui.showToast(`🚀 Sukses! Berhasil menerbitkan ${createdTasks.length} SPK Penugasan untuk ${totalTargets} Target Koridor ke ${teamObjects.length} Regu Lapangan.`, 'success');
        } catch (err) {
          console.error("Error creating SPK:", err);
          this.ui.showToast('Gagal menerbitkan SPK: ' + (err.message || 'Terjadi kesalahan sistem.'), 'error');
        } finally {
          btnConfirmExecuteSpk.disabled = false;
          btnConfirmExecuteSpk.innerHTML = '🚀 Ya, Terbitkan SPK Sekarang';
        }
      });
    }

    // 4. Master Database: Super Advanced Segment Form Submit (with Custom Growth Cycle Override)
    const customCycleCheckbox = document.getElementById('adv-custom-cycle-enable');
    const customCycleFields = document.getElementById('adv-custom-cycle-fields');
    if (customCycleCheckbox && customCycleFields) {
      customCycleCheckbox.addEventListener('change', (e) => {
        customCycleFields.style.display = e.target.checked ? 'block' : 'none';
      });
    }

    const advSegmentForm = document.getElementById('form-advance-new-segment');
    if (advSegmentForm) {
      advSegmentForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
          this.ui.showToast('Akses Ditolak: Hanya Admin / Super Admin yang berhak menambah atau mengubah data ruas jalan!', 'error');
          return;
        }

        const submitBtn = document.getElementById('btn-submit-adv-segment');
        if (submitBtn && submitBtn.disabled) return;
        const origBtnHtml = submitBtn ? submitBtn.innerHTML : '';

        const segId = document.getElementById('adv-seg-id')?.value?.trim();
        let existingSeg = segId ? (this.activeSegments || []).find(s => s.id === segId) : null;
        if (segId && !existingSeg) {
          try {
            existingSeg = await api.getSegmentById(segId);
          } catch (e) {}
        }

        const name = document.getElementById('adv-seg-name').value.trim();
        if (!name) {
          this.ui.showToast("Nama ruas jalan tidak boleh kosong!", "warning");
          return;
        }
        const roadType = document.getElementById('adv-seg-road-type')?.value || 'routine';
        const district = document.getElementById('adv-seg-district')?.value || 'Sirimau';
        const subDistrict = document.getElementById('adv-seg-subdistrict')?.value || 'Honipopu';
        const location = `Kec. ${district} (${subDistrict})`;
        const remarks = document.getElementById('adv-seg-remarks').value.trim();

        // Collect checked activities
        const checkedActs = Array.from(document.querySelectorAll('input[name="adv-activity"]:checked')).map(cb => cb.value);
        if (checkedActs.length === 0) {
          this.ui.showToast("Pilih minimal satu kegiatan pemeliharaan!", "warning");
          return;
        }

        let distanceMeter = Number(this.ui.advCalculatedDistance) || 0;
        let coords = this.ui.advCalculatedCoordinates || [];

        // In edit mode: fallback to existing coordinates & distance if not re-drawn
        if (segId && existingSeg) {
          if (!coords || coords.length < 2 || distanceMeter <= 0) {
            const fallbackSpatial = this.ui.parseSegmentSpatialData(existingSeg);
            if (!coords || coords.length < 2) {
              coords = fallbackSpatial.coordinates;
            }
            if (distanceMeter <= 0) {
              distanceMeter = fallbackSpatial.distanceMeter;
            }
          }
        }

        if (!coords || coords.length < 2 || distanceMeter <= 0) {
          this.ui.showToast("Pilih titik koordinat di peta terlebih dahulu hingga rute jalan terkalkulasi!", "warning");
          return;
        }

        const primaryCat = checkedActs.length > 0 ? checkedActs.join(', ') : 'Potong Rumput';

        // Build standard GeoJSON LineString Feature (100% Offline & Stored Locally)
        const geojson = {
          type: "Feature",
          properties: {
            name,
            roadType,
            lengthMeter: Math.round(distanceMeter),
            category: primaryCat,
            activities: checkedActs,
            location,
            district,
            subDistrict
          },
          geometry: {
            type: "LineString",
            coordinates: coords.map(([lat, lng]) => [Number(Number(lng).toFixed(6)), Number(Number(lat).toFixed(6))])
          }
        };

        // Build structured list of every selected point clicked by user
        let waypointNodes = (this.ui.advPoints || []).map((pt, idx) => ({
          no: idx + 1,
          lat: Number(Number(pt[0]).toFixed(6)),
          lng: Number(Number(pt[1]).toFixed(6)),
          label: idx === 0 ? `STA 0+000 (${subDistrict})` : (idx === this.ui.advPoints.length - 1 ? `STA +${Math.round(distanceMeter)}m (${subDistrict})` : `Titik Penanda ${idx + 1}`),
          isStart: idx === 0,
          isEnd: idx === this.ui.advPoints.length - 1
        }));

        if (segId && (!waypointNodes || waypointNodes.length === 0) && existingSeg) {
          const fallbackSpatial = this.ui.parseSegmentSpatialData(existingSeg);
          waypointNodes = fallbackSpatial.waypointNodes;
        }

        // Custom cycle configuration override per segment
        const isCustomCycle = customCycleCheckbox ? customCycleCheckbox.checked : false;
        const cycleFresh = parseInt(document.getElementById('adv-cycle-fresh')?.value) || 15;
        const cycleTotal = parseInt(document.getElementById('adv-cycle-total')?.value) || 30;
        const cycleConfig = {
          isCustom: isCustomCycle,
          freshDays: cycleFresh,
          growthDays: isCustomCycle ? Math.round(cycleFresh + (cycleTotal - cycleFresh) * 0.33) : 20,
          warningDays: isCustomCycle ? Math.round(cycleFresh + (cycleTotal - cycleFresh) * 0.67) : 25,
          cycleDays: cycleTotal
        };

        const selectedTeamId = document.getElementById('adv-seg-team')?.value || null;
        const selectedTeam = selectedTeamId ? (this.activeTeams || []).find(t => t.id === selectedTeamId) : null;

        // Visual loading state
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.innerHTML = `<span class="spinner-border-mini"></span> Menyimpan...`;
        }

        try {
          if (segId) {
            // --- EDIT MODE ---
            const updateData = {
              name,
              roadName: name,
              roadType,
              lengthMeter: Math.round(distanceMeter),
              lengthKm: Number((distanceMeter / 1000).toFixed(3)),
              category: primaryCat,
              activities: checkedActs,
              status: existingSeg?.status || (selectedTeamId ? 'in_progress' : 'pending'),
              teamId: selectedTeamId,
              assignedTo: selectedTeam ? selectedTeam.name : 'Belum Ditugaskan',
              supervisor: selectedTeam ? (selectedTeam.supervisor || 'Pengawas Lapangan') : 'Pengawas Lapangan',
              remarks: remarks || `Kegiatan: ${checkedActs.join(', ')}`,
              location,
              district,
              subDistrict,
              cycleConfig
            };

            if (coords && coords.length >= 2) {
              updateData.coordinates = coords;
              updateData.waypoints = (this.ui.advPoints && this.ui.advPoints.length > 0) ? this.ui.advPoints : (existingSeg?.waypoints || []);
              updateData.waypointNodes = waypointNodes;
              updateData.clickedPointsCount = updateData.waypoints.length;
              updateData.geojson = geojson;
            }

            const updatedSeg = await api.updateSegment(segId, updateData);
            if (Array.isArray(this.activeSegments)) {
              const sIdx = this.activeSegments.findIndex(s => s && s.id === segId);
              if (sIdx !== -1) {
                this.activeSegments[sIdx] = { ...this.activeSegments[sIdx], ...updatedSeg };
              }
            }
            if (selectedTeamId) {
              await api.syncTeamStatus(selectedTeamId);
            }

            this.ui.closeModal('modal-new-segment');
            this.ui.showToast(`Data ruas "${name}" [${segId}] berhasil diperbarui!`, 'success');
            this.applyFiltersAndRefresh();
          } else {
            // --- CREATE MODE (Default lastWorkDate 20 hari yang lalu secara otomatis oleh API) ---
            const createdSeg = await api.createSegment({
              name,
              roadType,
              lengthMeter: Math.round(distanceMeter),
              category: primaryCat,
              activities: checkedActs,
              status: selectedTeamId ? 'in_progress' : 'pending',
              teamId: selectedTeamId,
              assignedTo: selectedTeam ? selectedTeam.name : 'Belum Ditugaskan',
              supervisor: selectedTeam ? (selectedTeam.supervisor || 'Pengawas Lapangan') : 'Pengawas Lapangan',
              remarks: remarks || `Kegiatan: ${checkedActs.join(', ')}`,
              location,
              district,
              subDistrict,
              cycleConfig,
              coordinates: coords,
              waypoints: this.ui.advPoints,
              waypointNodes: waypointNodes,
              clickedPointsCount: this.ui.advPoints.length,
              geojson: geojson,
              geometryType: "LineString",
              isOfflineGeometrySaved: true
            });

            if (Array.isArray(this.activeSegments)) {
              this.activeSegments.push(createdSeg);
            }

            if (selectedTeamId) {
              await api.syncTeamStatus(selectedTeamId);
            }

            this.ui.closeModal('modal-new-segment');
            this.ui.showToast(`Ruas baru "${name}" (${distanceMeter}m - Kec. ${district}, Kel. ${subDistrict}) berhasil disimpan!`, 'success');
            this.applyFiltersAndRefresh();
          }
        } catch (err) {
          console.error("Gagal menyimpan data ruas:", err);
          this.ui.showToast(`Gagal menyimpan ruas: ${err.message || 'Kesalahan server'}`, 'error');
        } finally {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '💾 Simpan';
          }
        }
      });
    }

    // 5. Enterprise System Settings Open & Submit Handlers
    const btnOpenSettings = document.getElementById('btn-open-settings');
    const navBtnSettings = document.getElementById('nav-btn-settings');
    if (btnOpenSettings) {
      btnOpenSettings.addEventListener('click', (e) => {
        e.preventDefault();
        this.openSettingsModal();
      });
    }
    if (navBtnSettings) {
      navBtnSettings.addEventListener('click', (e) => {
        e.preventDefault();
        this.openSettingsModal();
      });
    }

    const formSettings = document.getElementById('form-system-settings');
    if (formSettings) {
      formSettings.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
          this.ui.showToast('Akses Ditolak: Hanya Administrator yang berhak mengubah pengaturan sistem!', 'error');
          return;
        }
        const freshDays = parseInt(document.getElementById('setting-fresh-days').value) || 15;
        const growthDays = parseInt(document.getElementById('setting-growth-days').value) || 20;
        const warningDays = parseInt(document.getElementById('setting-warning-days').value) || 25;
        const cycleDays = parseInt(document.getElementById('setting-cycle-days').value) || 30;

        if (freshDays >= growthDays || growthDays >= warningDays || warningDays > cycleDays) {
          this.setSettingsViewMode('cycles');
          this.ui.showToast('Validasi Gagal: Batas hari harus berurutan (Bersih < Menurun < Atensi <= Kritis)!', 'warning');
          document.getElementById('setting-fresh-days')?.focus();
          return;
        }

        const newSettings = {
          degradationCycles: {
            freshDays,
            growthDays,
            warningDays,
            cycleDays
          },
          colors: {
            fresh: document.getElementById('setting-color-fresh')?.value || '#10b981',
            growth: document.getElementById('setting-color-growth')?.value || '#eab308',
            warning: document.getElementById('setting-color-warning')?.value || '#f97316',
            overdue: document.getElementById('setting-color-overdue')?.value || '#ef4444',
            hotspot: document.getElementById('setting-color-hotspot')?.value || '#ec4899',
            customSpatial: document.getElementById('setting-color-custom-spatial')?.value || '#a855f7'
          },
          gis: {
            ...(this.activeSettings?.gis || {}),
            lineWeight: parseInt(document.getElementById('setting-line-weight')?.value) || 6,
            defaultBasemap: document.getElementById('setting-default-basemap')?.value || 'satellite',
            defaultZoom: parseInt(document.getElementById('setting-default-zoom')?.value) || 13
          },
          operational: {
            ...(this.activeSettings?.operational || {}),
            dailyProductivityMeter: parseInt(document.getElementById('setting-productivity-target')?.value) || 100,
            geofenceRadiusMeter: parseInt(document.getElementById('setting-geofence-radius')?.value) || 200,
            approvalMode: document.getElementById('setting-approval-mode')?.value || 'manual'
          }
        };

        this.activeSettings = await api.updateSettings(newSettings);
        if (this.analyticsEngine) {
          this.analyticsEngine.setSystemSettings(this.activeSettings);
        }
        if (this.map && this.map.setSettings) {
          this.map.setSettings(this.activeSettings);
        }
        if (this.ui && this.ui.setSettings) {
          this.ui.setSettings(this.activeSettings);
        }

        // Immediately re-render everything with new thresholds and colors across all views!
        this.applyFiltersAndRefresh();
        this.ui.populateSettingsView(this.activeSettings, this.activeSegments, this.activeTeams, this.activeLogs);

        this.ui.showToast('💾 Pengaturan sistem & standar siklus degradasi berhasil disimpan dan disinkronkan ke seluruh modul!', 'success');
      });
    }

    const btnExportJson = document.getElementById('btn-settings-export-json');
    if (btnExportJson) {
      btnExportJson.addEventListener('click', async () => {
        const exportData = {
          exportedAt: new Date().toISOString(),
          settings: this.activeSettings,
          segments: this.activeSegments,
          teams: this.activeTeams,
          tasks: this.activeTasks,
          workLogs: this.activeLogs,
          auditLogs: this.auditLogs
        };
        const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Backup_Berem_Enterprise_${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        this.ui.showToast('Backup snapshot database JSON berhasil diunduh!', 'success');
      });
    }

    // JSON Backup Restore Handler
    const inputRestoreJson = document.getElementById('input-settings-restore-json');
    if (inputRestoreJson) {
      inputRestoreJson.addEventListener('change', async (e) => {
        if (this.currentUser && this.currentUser.role !== 'super_admin') {
          this.ui.showToast('Akses Ditolak: Fitur pemulihan basis data hanya dapat diakses oleh Super Admin!', 'error');
          e.target.value = '';
          return;
        }
        const file = e.target.files && e.target.files[0];
        if (!file) return;

        try {
          const reader = new FileReader();
          reader.onload = async (event) => {
            try {
              const importedData = JSON.parse(event.target.result);
              if (!importedData || (!importedData.segments && !importedData.settings)) {
                this.ui.showToast('Format file backup JSON tidak valid!', 'error');
                return;
              }

              const confirmed = await this.ui.showConfirmModal({
                title: 'Pulihkan Data Cadangan',
                message: 'Pulihkan data dari file backup JSON ini? Seluruh data operasional saat ini akan digantikan dengan data cadangan.',
                confirmText: 'Pulihkan Data',
                confirmColor: '#3b82f6',
                icon: '📥'
              });

              if (confirmed) {
                if (api.isCloudSyncEligible()) {
                  this.ui.showToast('⏳ Mengirim data cadangan langsung ke server Cloudflare...', 'info');
                  const seedRes = await fetch('/api/admin/seed-master', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...api.getAuthHeader() },
                    body: JSON.stringify({ data: importedData })
                  });
                  if (!seedRes.ok) {
                    const errData = await seedRes.json().catch(() => ({}));
                    throw new Error(errData.error || `Gagal memulihkan ke server (HTTP ${seedRes.status}).`);
                  }
                }

                if (api.isPengawasPortal()) {
                  try {
                    const db = await api.getDB();
                    const tx = db.transaction(['segments', 'teams', 'tasks', 'workLogs', 'auditLogs', 'settings'], 'readwrite');
                    if (importedData.segments) {
                      tx.objectStore('segments').clear();
                      importedData.segments.forEach(s => tx.objectStore('segments').put(s));
                    }
                    if (importedData.teams) {
                      tx.objectStore('teams').clear();
                      importedData.teams.forEach(t => tx.objectStore('teams').put(t));
                    }
                    if (importedData.tasks) {
                      tx.objectStore('tasks').clear();
                      importedData.tasks.forEach(t => tx.objectStore('tasks').put(t));
                    }
                    if (importedData.workLogs) {
                      tx.objectStore('workLogs').clear();
                      importedData.workLogs.forEach(w => tx.objectStore('workLogs').put(w));
                    }
                    if (importedData.auditLogs) {
                      tx.objectStore('auditLogs').clear();
                      importedData.auditLogs.forEach(a => tx.objectStore('auditLogs').put(a));
                    }
                    if (importedData.settings) {
                      tx.objectStore('settings').clear();
                      tx.objectStore('settings').put({ ...importedData.settings, id: 'system_settings' });
                    }
                    await new Promise((res) => { tx.oncomplete = res; });
                  } catch (_) {}
                }

                await api.addAuditLog("Pulihkan Database", `Memulihkan database dari file backup [${file.name}]`, "Admin Root");
                await this.refreshData();
                this.ui.showToast('Database berhasil dipulihkan dari backup JSON langsung ke server!', 'success');
              }
            } catch (parseErr) {
              console.error("Parse JSON error:", parseErr);
              this.ui.showToast('Gagal memproses file JSON: format salah!', 'error');
            }
          };
          reader.readAsText(file);
        } catch (err) {
          console.error("Restore error:", err);
          this.ui.showToast('Terjadi kesalahan saat membaca file backup.', 'error');
        } finally {
          inputRestoreJson.value = '';
        }
      });
    }

    // 6. Desktop Windows/OS Notifications Toggle
    const btnEnableNotifications = document.getElementById('btn-enable-notifications');
    if (btnEnableNotifications) {
      btnEnableNotifications.addEventListener('click', async () => {
        if (api.syncStream) {
          const perm = await api.syncStream.requestNotificationPermission();
          if (perm === 'granted') {
            this.ui.showToast('🔔 Notifikasi Desktop Windows Berhasil Diaktifkan!', 'success');
            api.syncStream.showDesktopNotification('Command Center Berem', {
              body: 'Notifikasi Desktop Enterprise telah aktif.',
              tag: 'welcome-notification'
            });
            btnEnableNotifications.textContent = '🔔 Notifikasi Desktop: Aktif';
            btnEnableNotifications.classList.add('btn-action-emerald');
          } else {
            this.ui.showToast('Izin notifikasi tidak diaktifkan oleh browser.', 'warning');
          }
        }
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

    // Live Simulation Button (Enterprise Feature)
    const btnSimulateLive = document.getElementById('btn-simulate-live');
    if (btnSimulateLive) {
      btnSimulateLive.addEventListener('click', () => this.handleSimulateLiveProgress());
    }
  }

  syncFilterInputs() {
    const filterRoadType = document.getElementById('filter-roadtype');
    const filterTeam = document.getElementById('filter-team');
    const filterCategory = document.getElementById('filter-category');
    const filterStatus = document.getElementById('filter-status');
    const filterDateStart = document.getElementById('filter-date-start');
    const filterDateEnd = document.getElementById('filter-date-end');
    const searchInput = document.getElementById('search-input');
    const dbSearchInput = document.getElementById('db-search-input');

    const searchClearBtn = document.getElementById('btn-search-clear');

    const currentRoadType = (this.filterEngine && this.filterEngine.filters.roadType) || this.mapRoadTypeFilter || 'all';
    if (filterRoadType) filterRoadType.value = currentRoadType;
    const btnAll = document.getElementById('btn-map-filter-all');
    const btnRoutine = document.getElementById('btn-map-filter-routine');
    const btnNonRoutine = document.getElementById('btn-map-filter-non-routine');
    if (btnAll) btnAll.classList.toggle('active', currentRoadType === 'all');
    if (btnRoutine) btnRoutine.classList.toggle('active', currentRoadType === 'routine');
    if (btnNonRoutine) btnNonRoutine.classList.toggle('active', currentRoadType === 'non_routine');

    if (filterTeam) {
      if (this.activeTeams && Array.isArray(this.activeTeams)) {
        const curVal = this.filterEngine.filters.team || filterTeam.value || 'all';
        filterTeam.innerHTML = '<option value="all">Semua Regu Pelaksana</option>' +
          this.activeTeams.map(t => `<option value="${t.id}">${t.name}</option>`).join('');
        filterTeam.value = curVal;
      } else {
        filterTeam.value = this.filterEngine.filters.team;
      }
    }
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
    if (dbSearchInput) {
      dbSearchInput.value = this.filterEngine.filters.keyword || '';
      const dbSearchClearBtn = document.getElementById('btn-clear-db-search');
      if (dbSearchClearBtn) {
        dbSearchClearBtn.style.display = dbSearchInput.value.trim().length > 0 ? 'inline-flex' : 'none';
      }
    }
  }

  // =========================================================================
  // =========================================================================
  // ENTERPRISE WORK LOG CREATOR / ADMIN FIELD REPORT HANDLERS
  // (Full 5-Card Pengawas Architecture + Admin Multi-Power Controls)
  // =========================================================================

  toggleWorklogTaskPicker() {
    const drawer = document.getElementById('worklog-task-picker-drawer');
    if (!drawer) return;
    const isHidden = drawer.style.display === 'none' || !drawer.style.display;
    drawer.style.display = isHidden ? 'block' : 'none';
    const btn = document.getElementById('btn-toggle-task-picker');
    if (btn) {
      btn.innerHTML = isHidden ? '<span>✕</span> Tutup Target' : '<span>⇄</span> Ganti Target';
    }
  }

  handlePetugasSupervisorSelectChange(preferredTaskId = null, preferredSegmentId = null) {
    const supSelect = document.getElementById('petugas-supervisor-select');
    if (!supSelect) return;

    const supId = supSelect.value;
    const sup = (this.activeUsers || []).find(u => u.id === supId);
    this.selectedSupervisor = sup || null;

    // Cari regu terkait pengawas ini
    const team = (this.activeTeams || []).find(t => 
      t.supervisorId === supId || 
      (sup && t.supervisor === sup.name) || 
      (sup && sup.teamId === t.id)
    );

    // Update info strip
    const teamInfo = document.getElementById('petugas-supervisor-info-team');
    if (teamInfo) {
      teamInfo.textContent = `👥 Regu: ${team ? team.name : 'Regu Swakelola (Mandiri)'}`;
    }

    // Sinkronkan input nama supervisor dan dropdown regu
    const supNameInput = document.getElementById('petugas-supervisor-name');
    if (supNameInput) {
      supNameInput.value = sup ? (sup.name || sup.username || '') : '';
    }

    const teamSelect = document.getElementById('petugas-team-select');
    if (teamSelect && team) {
      for (let i = 0; i < teamSelect.options.length; i++) {
        if (teamSelect.options[i].value === team.name || teamSelect.options[i].getAttribute('data-team-id') === team.id) {
          teamSelect.selectedIndex = i;
          break;
        }
      }
    }

    // Filter seluruh jalur & SPK yang terkait pengawas ini
    const supTasks = (this.activeTasks || []).filter(t => 
      t.status !== 'approved' && t.status !== 'completed' && (
        (team && (t.teamId === team.id || t.teamName === team.name)) ||
        (sup && (t.supervisorId === sup.id || t.supervisor === sup.name))
      )
    );

    const assignedSegIds = Array.isArray(team?.assignedSegments) 
      ? team.assignedSegments 
      : (typeof team?.assignedSegment === 'string' ? team.assignedSegment.split(',').map(s => s.trim()).filter(Boolean) : []);
    
    const routineSegs = (this.activeSegments || []).filter(s => assignedSegIds.includes(s.id));
    const otherSegs = (this.activeSegments || []).filter(s => !assignedSegIds.includes(s.id));

    const routesCount = document.getElementById('petugas-supervisor-info-routes-count');
    if (routesCount) {
      routesCount.textContent = `${supTasks.length} SPK Aktif • ${routineSegs.length} Jalur Rutin`;
    }

    // Populate dropdown jalur penugasan pengawas ini
    const routeSelect = document.getElementById('petugas-assigned-route-select');
    if (routeSelect) {
      let html = '';
      if (supTasks.length > 0) {
        html += `<optgroup label="📋 SPK Aktif Pengawas (${supTasks.length} Tugas)">`;
        html += supTasks.map(t => {
          const seg = (this.activeSegments || []).find(s => s.id === t.segmentId);
          const rName = t.segmentName || (seg ? seg.name : t.segmentId);
          const len = (t.targetLengthMeter || seg?.lengthMeter || 1000).toLocaleString('id-ID');
          return `<option value="spk:${t.id}" data-mode="spk" data-id="${t.id}">
            📋 [SPK] ${t.id}: ${rName} (${len} m • ${t.category || 'Potong Rumput'})
          </option>`;
        }).join('');
        html += `</optgroup>`;
      }

      if (routineSegs.length > 0) {
        html += `<optgroup label="🔄 Jalur Rutin Regu (${routineSegs.length} Ruas)">`;
        html += routineSegs.map(s => {
          const len = (s.lengthMeter || 1000).toLocaleString('id-ID');
          return `<option value="direct:${s.id}" data-mode="direct" data-id="${s.id}">
            🔄 [RUTIN] ${s.id}: ${s.name} (${len} m • ${s.category || 'Potong Rumput'})
          </option>`;
        }).join('');
        html += `</optgroup>`;
      }

      if (otherSegs.length > 0) {
        const groupLabel = (supTasks.length === 0 && routineSegs.length === 0) 
          ? `🌐 Pilih Ruas Jalan (${otherSegs.length} Ruas Tersedia)` 
          : `🌐 Semua Ruas Bebas Lainnya (${otherSegs.length} Ruas)`;
        html += `<optgroup label="${groupLabel}">`;
        html += otherSegs.map(s => {
          const len = (s.lengthMeter || 1000).toLocaleString('id-ID');
          return `<option value="direct:${s.id}" data-mode="direct" data-id="${s.id}">
            🌐 [RUAS] ${s.id}: ${s.name} (${len} m)
          </option>`;
        }).join('');
        html += `</optgroup>`;
      }

      routeSelect.innerHTML = html;

      // Prioritas seleksi
      if (preferredTaskId && supTasks.some(t => t.id === preferredTaskId)) {
        routeSelect.value = `spk:${preferredTaskId}`;
      } else if (preferredSegmentId) {
        routeSelect.value = `direct:${preferredSegmentId}`;
      } else if (routeSelect.options.length > 0) {
        routeSelect.selectedIndex = 0;
      }
    }

    this.handlePetugasAssignedRouteChange();
  }

  handlePetugasAssignedRouteChange() {
    const routeSelect = document.getElementById('petugas-assigned-route-select');
    if (!routeSelect || !routeSelect.value) return;

    const [mode, id] = routeSelect.value.split(':');
    const badge = document.getElementById('petugas-route-type-badge');

    if (badge) {
      if (mode === 'spk') {
        badge.className = 'badge badge-cyan font-mono';
        badge.textContent = '📋 SPK KHUSUS';
      } else {
        badge.className = 'badge badge-amber font-mono';
        badge.textContent = '🔄 JALUR RUTIN';
      }
    }

    if (mode === 'spk') {
      const taskSelect = document.getElementById('petugas-task-select');
      if (taskSelect) taskSelect.value = id;
      this.setPetugasSourceMode('spk');
    } else {
      const segSelect = document.getElementById('petugas-segment-select');
      if (segSelect) segSelect.value = id;
      this.setPetugasSourceMode('direct');
    }
  }

  setPetugasSourceMode(mode) {
    this.worklogSourceType = mode;
    const spkContainer = document.getElementById('petugas-container-spk');
    const directContainer = document.getElementById('petugas-container-direct');
    const btnSpk = document.getElementById('btn-source-mode-spk');
    const btnDirect = document.getElementById('btn-source-mode-direct');

    const isSpk = (mode === 'spk');
    if (spkContainer) spkContainer.style.display = isSpk ? 'flex' : 'none';
    if (directContainer) directContainer.style.display = isSpk ? 'none' : 'flex';
    if (btnSpk) btnSpk.classList.toggle('active', isSpk);
    if (btnDirect) btnDirect.classList.toggle('active', !isSpk);

    if (isSpk) {
      this.handlePetugasTaskChange();
    } else {
      this.handlePetugasSegmentChange();
    }
  }

  handlePetugasTaskChange() {
    const taskSelect = document.getElementById('petugas-task-select');
    if (!taskSelect || !taskSelect.options || taskSelect.selectedIndex < 0) return;

    const opt = taskSelect.options[taskSelect.selectedIndex];
    if (!opt || !opt.value) {
      this.activeSelectedTarget = null;
      this.updateWorklogProgressHUD();
      return;
    }

    const taskId = opt.value;
    const segId = opt.getAttribute('data-seg-id');
    const task = (this.activeTasks || []).find(t => t.id === taskId);
    const segment = (this.activeSegments || []).find(s => s.id === segId) || (task ? (this.activeSegments || []).find(s => s.id === task.segmentId) : null);

    const targetDist = parseInt(opt.getAttribute('data-dist')) || task?.targetLengthMeter || segment?.lengthMeter || 1000;
    const cat = opt.getAttribute('data-cat') || task?.category || segment?.category || 'Potong Rumput';
    const assignedTeam = opt.getAttribute('data-team') || task?.teamName || '';
    const segName = task?.segmentName || (segment ? segment.name : segId) || 'Ruas Jalan';

    this.activeSelectedTarget = {
      task,
      seg: segment,
      teamName: assignedTeam,
      category: cat,
      targetLength: targetDist,
      segName
    };

    // Sinkronkan selector jalur atas jika belum cocok
    const assignedSelect = document.getElementById('petugas-assigned-route-select');
    if (assignedSelect && assignedSelect.value !== `spk:${taskId}`) {
      const matchOpt = Array.from(assignedSelect.options).find(o => o.value === `spk:${taskId}`);
      if (matchOpt) assignedSelect.value = `spk:${taskId}`;
      const badge = document.getElementById('petugas-route-type-badge');
      if (badge) {
        badge.className = 'badge badge-cyan font-mono';
        badge.textContent = '📋 SPK KHUSUS';
      }
    }

    // Update UI summary card
    const nameEl = document.getElementById('worklog-selected-road-name');
    const metaEl = document.getElementById('worklog-selected-task-meta');
    const badgeEl = document.getElementById('worklog-source-badge');

    if (nameEl) nameEl.textContent = segName;
    if (metaEl) {
      metaEl.innerHTML = `<strong>${taskId}</strong> • Target: <span class="text-cyan font-mono">${targetDist.toLocaleString('id-ID')}m</span> • 👥 ${assignedTeam || 'Regu'}`;
    }
    if (badgeEl) {
      badgeEl.className = 'badge badge-cyan font-mono';
      badgeEl.textContent = '📋 SPK';
    }

    // Set category
    const catSelect = document.getElementById('petugas-category');
    if (catSelect && cat) catSelect.value = cat;

    // Set team & supervisor
    const teamSelect = document.getElementById('petugas-team-select');
    if (teamSelect && assignedTeam) {
      for (let i = 0; i < teamSelect.options.length; i++) {
        if (teamSelect.options[i].value.includes(assignedTeam.split(' ')[0])) {
          teamSelect.selectedIndex = i;
          break;
        }
      }
      this.handlePetugasTeamChange();
    }

    // Initialize waypoints & snap to road geometry for instant admin productivity
    this.initDefaultWaypoints();
    this.snapWaypointsToSegment(segment, targetDist);

    this.renderTrajectoryWaypoints();
    this.updateModalMapTrajectory();
    if (segment) {
      this.drawSegmentGuidelineOnModalMap(segment);
    }
    this.recalculateTrajectoryDistance();
    this.updateWorklogProgressHUD();
    this.updatePetugasSummaryPill();
  }

  handlePetugasSegmentChange() {
    const segSelect = document.getElementById('petugas-segment-select');
    if (!segSelect || !segSelect.options || segSelect.selectedIndex < 0) return;

    const opt = segSelect.options[segSelect.selectedIndex];
    if (!opt || !opt.value) return;

    const segId = opt.value;
    const len = parseInt(opt.getAttribute('data-len')) || 1000;
    const cat = opt.getAttribute('data-cat') || 'Potong Rumput';
    const segName = opt.getAttribute('data-name') || segId;
    const segment = (this.activeSegments || []).find(s => s.id === segId);

    this.activeSelectedTarget = {
      task: null,
      seg: segment,
      teamName: 'Regu Rutin',
      category: cat,
      targetLength: len,
      segName
    };

    // Sinkronkan selector jalur atas jika belum cocok
    const assignedSelect = document.getElementById('petugas-assigned-route-select');
    if (assignedSelect && assignedSelect.value !== `direct:${segId}`) {
      const matchOpt = Array.from(assignedSelect.options).find(o => o.value === `direct:${segId}`);
      if (matchOpt) assignedSelect.value = `direct:${segId}`;
      const badge = document.getElementById('petugas-route-type-badge');
      if (badge) {
        badge.className = 'badge badge-amber font-mono';
        badge.textContent = '🔄 JALUR RUTIN';
      }
    }

    // Update UI summary card
    const nameEl = document.getElementById('worklog-selected-road-name');
    const metaEl = document.getElementById('worklog-selected-task-meta');
    const badgeEl = document.getElementById('worklog-source-badge');

    if (nameEl) nameEl.textContent = segName;
    if (metaEl) {
      metaEl.innerHTML = `Ruas Bebas • Target: <span class="text-cyan font-mono">${len.toLocaleString('id-ID')}m</span> • 🔄 Rutin / Mandiri`;
    }
    if (badgeEl) {
      badgeEl.className = 'badge badge-amber font-mono';
      badgeEl.textContent = '🔄 RUTIN';
    }

    // Set category
    const catSelect = document.getElementById('petugas-category');
    if (catSelect && cat) catSelect.value = cat;

    this.initDefaultWaypoints();
    this.snapWaypointsToSegment(segment, len);

    this.renderTrajectoryWaypoints();
    this.updateModalMapTrajectory();
    if (segment) {
      this.drawSegmentGuidelineOnModalMap(segment);
    }
    this.recalculateTrajectoryDistance();
    this.updateWorklogProgressHUD();
    this.updatePetugasSummaryPill();
  }

  handlePetugasTeamChange() {
    const teamSelect = document.getElementById('petugas-team-select');
    const supInput = document.getElementById('petugas-supervisor-name');
    if (!teamSelect || !supInput) return;
    const opt = teamSelect.options[teamSelect.selectedIndex];
    if (opt) {
      const sup = opt.getAttribute('data-supervisor');
      if (sup) supInput.value = sup;
    }
  }

  initDefaultWaypoints() {
    this.worklogWaypoints = [
      {
        type: 'start',
        label: 'Titik Awal (Start)',
        lat: null,
        lng: null,
        accuracy: null,
        desc: ''
      },
      {
        type: 'finish',
        label: 'Titik Akhir (Finish)',
        lat: null,
        lng: null,
        accuracy: null,
        desc: ''
      }
    ];
  }

  snapWaypointsToSegment(segment, targetDist = 1000) {
    if (!segment || !Array.isArray(segment.coordinates) || segment.coordinates.length === 0) return;
    const coords = segment.coordinates.map(c => {
      if (Array.isArray(c)) return [Number(c[0]), Number(c[1])];
      if (c && typeof c === 'object') return [Number(c.lat), Number(c.lng)];
      return null;
    }).filter(c => c && !isNaN(c[0]) && !isNaN(c[1]));

    if (coords.length === 0) return;

    const startPt = coords[0];
    let finishPt = coords[coords.length - 1];

    if (coords.length > 2 && targetDist < (segment.lengthMeter || 1000)) {
      let accum = 0;
      for (let i = 1; i < coords.length; i++) {
        const d = analyticsEngine.calculateDistanceMeters(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
        accum += d;
        if (accum >= targetDist) {
          finishPt = coords[i];
          break;
        }
      }
    }

    if (!this.worklogWaypoints || this.worklogWaypoints.length < 2) {
      this.initDefaultWaypoints();
    }

    this.worklogWaypoints[0].lat = Number(startPt[0].toFixed(6));
    this.worklogWaypoints[0].lng = Number(startPt[1].toFixed(6));
    this.worklogWaypoints[0].accuracy = 3;
    this.worklogWaypoints[0].desc = 'STA 00+000 (Pangkal Ruas)';

    const lastIdx = this.worklogWaypoints.length - 1;
    this.worklogWaypoints[lastIdx].lat = Number(finishPt[0].toFixed(6));
    this.worklogWaypoints[lastIdx].lng = Number(finishPt[1].toFixed(6));
    this.worklogWaypoints[lastIdx].accuracy = 3;
    this.worklogWaypoints[lastIdx].desc = `STA ${(targetDist / 1000).toFixed(3).replace('.', '+')}`;
  }

  handlePetugasSnapSegmentCoords() {
    const seg = this.activeSelectedTarget?.seg;
    if (!seg) {
      this.ui.showToast('Pilih ruas jalan atau penugasan terlebih dahulu!', 'warning');
      return;
    }
    const targetDist = parseInt(document.getElementById('petugas-distance')?.value) || this.activeSelectedTarget?.targetLength || 1000;
    this.snapWaypointsToSegment(seg, targetDist);
    this.renderTrajectoryWaypoints();
    this.updateModalMapTrajectory();
    this.recalculateTrajectoryDistance();
    this.ui.showToast('📍 Koordinat Start & Finish berhasil diselaraskan ke trase ruas jalan!', 'success');
  }

  resumeFromPreviousFinishPoint() {
    const task = this.activeSelectedTarget?.task;
    const lastPt = task?.lastFinishedPoint;
    if (!lastPt || lastPt.lat == null || lastPt.lng == null) {
      this.ui.showToast('Belum ada data titik akhir kemarin untuk penugasan ini.', 'warning');
      return;
    }

    if (!this.worklogWaypoints || this.worklogWaypoints.length < 1) {
      this.initDefaultWaypoints();
    }

    this.worklogWaypoints[0].lat = Number(lastPt.lat);
    this.worklogWaypoints[0].lng = Number(lastPt.lng);
    this.worklogWaypoints[0].accuracy = lastPt.accuracy || 5;
    this.worklogWaypoints[0].desc = `Lanjut titik kemarin (${lastPt.sta || 'STA'})`;

    const latInput = document.getElementById('wp-lat-0');
    const lngInput = document.getElementById('wp-lng-0');
    const descInput = document.getElementById('wp-desc-0');
    if (latInput) latInput.value = lastPt.lat;
    if (lngInput) lngInput.value = lastPt.lng;
    if (descInput) descInput.value = this.worklogWaypoints[0].desc;

    this.updateModalMapTrajectory();
    this.recalculateTrajectoryDistance();
    this.ui.showToast('📍 Titik Awal berhasil disambung dari titik akhir pengerjaan kemarin!', 'success');
  }

  renderTrajectoryWaypoints() {
    const container = document.getElementById('trajectory-waypoints-container');
    if (!container) return;

    const total = this.worklogWaypoints.length;
    container.innerHTML = this.worklogWaypoints.map((wp, idx) => {
      const isStart = idx === 0;
      const isFinish = idx === total - 1;
      const isInterim = !isStart && !isFinish;
      const hasCoords = wp.lat !== null && wp.lng !== null && !isNaN(wp.lat) && !isNaN(wp.lng) && !(wp.lat === 0 && wp.lng === 0);

      let badgeClass = 'point-interim';
      let badgeHtml = `<span class="badge badge-cyan font-mono" style="font-size: 0.65rem; padding: 2px 6px;">🔵 Belokan #${idx}</span>`;
      let resumeBtnHtml = '';

      if (isStart) {
        badgeClass = 'point-start';
        badgeHtml = `<span class="badge badge-green font-mono" style="font-size: 0.65rem; padding: 2px 6px;">🟢 Titik Awal</span>`;
        if (this.activeSelectedTarget?.task?.lastFinishedPoint) {
          resumeBtnHtml = `
            <button type="button" class="btn-pengawas-action" style="padding: 2px 7px; font-size: 0.63rem; background: rgba(56, 189, 248, 0.18); border: 1px solid #38bdf8; color: #38bdf8; border-radius: 6px; font-weight: 800; display: inline-flex; align-items: center; gap: 3px;" onclick="window.beremApp.resumeFromPreviousFinishPoint()" title="Sambung titik pengerjaan kemarin">
              <span>📍</span> Sambung Kemarin
            </button>
          `;
        }
      } else if (isFinish) {
        badgeClass = 'point-finish';
        badgeHtml = `<span class="badge badge-amber font-mono" style="font-size: 0.65rem; padding: 2px 6px;">🏁 Titik Akhir</span>`;
      }

      const deleteBtnHtml = isInterim ? `
        <button type="button" onclick="window.beremApp.removeWaypoint(${idx})" class="btn-wp-trash" title="Hapus titik belokan ini" style="background: none; border: none; color: #ef4444; cursor: pointer; padding: 2px 5px;">
          ✕
        </button>
      ` : '';

      const latVal = wp.lat !== null && wp.lat !== undefined ? wp.lat : '';
      const lngVal = wp.lng !== null && wp.lng !== undefined ? wp.lng : '';
      const accLabel = wp.accuracy ? `<span class="wp-acc-badge" style="font-size: 0.60rem; color: #34d399; font-family: monospace;">±${wp.accuracy}m</span>` : '';
      const descVal = (wp.desc || '').replace(/"/g, '&quot;');

      return `
        <div class="trajectory-waypoint-item ${badgeClass}" style="background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; padding: 7px 9px; display: flex; flex-direction: column; gap: 5px;">
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px;">
            <div style="display: flex; align-items: center; gap: 5px; flex-wrap: wrap;">
              ${badgeHtml}
              ${accLabel}
              ${resumeBtnHtml}
            </div>
            ${deleteBtnHtml}
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr auto; gap: 6px; align-items: flex-end; background: rgba(0,0,0,0.25); padding: 5px 7px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.05);">
            <div style="display: flex; flex-direction: column; gap: 2px;">
              <label for="wp-lat-${idx}" style="font-size: 0.58rem; font-weight: 700; color: #94a3b8; text-transform: uppercase;">
                Latitude
              </label>
              <input type="number" step="any" id="wp-lat-${idx}" value="${latVal}"
                class="form-control-custom font-mono"
                style="font-size: 0.72rem; padding: 4px 6px; height: 28px; width: 100%; box-sizing: border-box; background: rgba(2,6,23,0.8); border: 1px solid rgba(255,255,255,0.12); color: #fff; border-radius: 5px;"
                placeholder="-3.xxxxxx"
                oninput="window.beremApp.onWaypointCoordInput(${idx}, 'lat', this.value)"
                onchange="window.beremApp.onWaypointCoordChange(${idx})">
            </div>

            <div style="display: flex; flex-direction: column; gap: 2px;">
              <label for="wp-lng-${idx}" style="font-size: 0.58rem; font-weight: 700; color: #94a3b8; text-transform: uppercase;">
                Longitude
              </label>
              <input type="number" step="any" id="wp-lng-${idx}" value="${lngVal}"
                class="form-control-custom font-mono"
                style="font-size: 0.72rem; padding: 4px 6px; height: 28px; width: 100%; box-sizing: border-box; background: rgba(2,6,23,0.8); border: 1px solid rgba(255,255,255,0.12); color: #fff; border-radius: 5px;"
                placeholder="128.xxxxxx"
                oninput="window.beremApp.onWaypointCoordInput(${idx}, 'lng', this.value)"
                onchange="window.beremApp.onWaypointCoordChange(${idx})">
            </div>

            <div style="display: flex; flex-direction: column; gap: 2px; align-items: center;">
              <span style="font-size: 0.58rem; font-weight: 700; color: #94a3b8; text-transform: uppercase;">
                GPS
              </span>
              <button type="button" id="btn-gps-wp-${idx}" class="btn-pengawas-action ${hasCoords ? 'btn-pengawas-secondary' : 'btn-pengawas-primary'}"
                style="width: 28px; height: 28px; min-width: 28px; border-radius: 5px; padding: 0; display: inline-flex; align-items: center; justify-content: center; cursor: pointer;"
                onclick="window.beremApp.captureGPSForWaypoint(${idx})" title="${hasCoords ? 'Perbarui Lokasi GPS' : 'Kunci GPS'}">
                ${hasCoords ? '📍' : '🎯'}
              </button>
            </div>
          </div>

          <div>
            <input type="text" id="wp-desc-${idx}" class="form-control-custom"
              style="font-size: 0.70rem; padding: 4px 7px; height: 26px; border-radius: 5px; width: 100%; box-sizing: border-box; background: rgba(2,6,23,0.6); border: 1px solid rgba(255,255,255,0.08); color: #cbd5e1;"
              placeholder="📍 Patokan fisik (opsional: KM 2+100)..."
              value="${descVal}" oninput="window.beremApp.onWaypointDescInput(${idx}, this.value)">
          </div>
        </div>
      `;
    }).join('');
  }

  onWaypointDescInput(index, value) {
    if (!this.worklogWaypoints[index]) return;
    this.worklogWaypoints[index].desc = (value || '').toString().trim();
  }

  onWaypointCoordInput(index, field, value) {
    if (!this.worklogWaypoints[index]) return;
    const trimmed = (value || '').toString().trim();

    // Multi-coord paste detector (e.g. "-3.623116, 128.248088")
    if (trimmed.includes(',') || (trimmed.includes(' ') && trimmed.split(/\s+/).length >= 2)) {
      const parts = trimmed.split(/[,;\s]+/).map(p => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        const parsedLat = parseFloat(parts[0]);
        const parsedLng = parseFloat(parts[1]);
        if (!isNaN(parsedLat) && !isNaN(parsedLng)) {
          this.worklogWaypoints[index].lat = parsedLat;
          this.worklogWaypoints[index].lng = parsedLng;
          const latInput = document.getElementById(`wp-lat-${index}`);
          const lngInput = document.getElementById(`wp-lng-${index}`);
          if (latInput) latInput.value = parsedLat;
          if (lngInput) lngInput.value = parsedLng;

          this.redrawTrajectoryPolylineOnly();
          this.recalculateTrajectoryDistance();
          return;
        }
      }
    }

    const num = parseFloat(trimmed);
    this.worklogWaypoints[index][field] = (isNaN(num) || trimmed === '') ? null : Number(num);

    this.redrawTrajectoryPolylineOnly();
    this.recalculateTrajectoryDistance();
  }

  onWaypointCoordChange(index) {
    const wp = this.worklogWaypoints[index];
    if (!wp) return;
    this.redrawTrajectoryPolylineOnly();
    this.recalculateTrajectoryDistance();
    this.updateModalMapTrajectory();
  }

  addInterimWaypoint() {
    const total = this.worklogWaypoints.length;
    const insertIdx = total - 1;

    this.worklogWaypoints.splice(insertIdx, 0, {
      type: 'interim',
      label: `Titik #${insertIdx}`,
      lat: null,
      lng: null,
      accuracy: null,
      desc: ''
    });

    this.renderTrajectoryWaypoints();
    this.updateModalMapTrajectory();
    this.recalculateTrajectoryDistance();
  }

  removeWaypoint(index) {
    if (index <= 0 || index >= this.worklogWaypoints.length - 1) return;
    this.worklogWaypoints.splice(index, 1);
    this.renderTrajectoryWaypoints();
    this.updateModalMapTrajectory();
    this.recalculateTrajectoryDistance();
  }

  captureGPSForWaypoint(index) {
    if (!navigator.geolocation) {
      this.ui.showToast('Perangkat tidak mendukung Geolocation GPS', 'warning');
      return;
    }

    const btn = document.getElementById(`btn-gps-wp-${index}`);
    if (btn) btn.innerHTML = '<span>⏳</span>';

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const acc = Math.round(pos.coords.accuracy);

        if (this.worklogWaypoints[index]) {
          this.worklogWaypoints[index].lat = lat;
          this.worklogWaypoints[index].lng = lng;
          this.worklogWaypoints[index].accuracy = acc;
        }

        const latInput = document.getElementById(`wp-lat-${index}`);
        const lngInput = document.getElementById(`wp-lng-${index}`);
        if (latInput) latInput.value = lat;
        if (lngInput) lngInput.value = lng;

        this.renderTrajectoryWaypoints();
        this.updateModalMapTrajectory();
        this.recalculateTrajectoryDistance();
        this.ui.showToast(`GPS Satelit Terkunci (±${acc}m)`, 'success');
      },
      (err) => {
        this.renderTrajectoryWaypoints();
        this.ui.showToast('Gagal membaca GPS: ' + err.message, 'warning');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  recalculateTrajectoryDistance() {
    const seg = this.activeSelectedTarget?.seg;
    const validPoints = this.worklogWaypoints.filter(p => p.lat !== null && p.lng !== null && !isNaN(p.lat) && !isNaN(p.lng));

    let totalMeters = 0;
    if (seg && Array.isArray(seg.coordinates) && seg.coordinates.length >= 2 && validPoints.length >= 2) {
      const curvedPath = analyticsEngine.getRoadFollowingTrajectory(this.worklogWaypoints, seg);
      for (let i = 1; i < curvedPath.length; i++) {
        totalMeters += analyticsEngine.calculateDistanceMeters(curvedPath[i - 1][0], curvedPath[i - 1][1], curvedPath[i][0], curvedPath[i][1]);
      }
    } else {
      for (let i = 0; i < validPoints.length - 1; i++) {
        totalMeters += analyticsEngine.calculateDistanceMeters(validPoints[i].lat, validPoints[i].lng, validPoints[i + 1].lat, validPoints[i + 1].lng);
      }
    }

    this.calculatedDistanceMeters = Math.round(totalMeters);

    const distLabel = document.getElementById('calculated-distance-label');
    const distSub = document.getElementById('calculated-distance-sub');
    const wpCount = document.getElementById('hud-waypoint-count');
    const geofenceStatus = document.getElementById('hud-geofence-status');
    const distInput = document.getElementById('petugas-distance');
    const staInput = document.getElementById('petugas-sta');
    const latHidden = document.getElementById('petugas-gps-lat');
    const lngHidden = document.getElementById('petugas-gps-lng');

    if (distLabel) {
      if (this.calculatedDistanceMeters >= 1000) {
        distLabel.textContent = `${(this.calculatedDistanceMeters / 1000).toFixed(3)} km (${this.calculatedDistanceMeters} m)`;
      } else {
        distLabel.textContent = `${this.calculatedDistanceMeters} m`;
      }
    }

    if (distSub) {
      distSub.textContent = seg?.coordinates ? `Mengikuti Lekukan Ruas (${validPoints.length} Titik)` : `WGS-84 Geodesik (${validPoints.length} Titik)`;
    }

    if (wpCount) {
      wpCount.textContent = `${validPoints.length} Titik`;
    }

    if (distInput && this.calculatedDistanceMeters > 0) {
      distInput.value = this.calculatedDistanceMeters;
    }

    if (staInput) {
      staInput.value = `STA 00+000 - STA ${(this.calculatedDistanceMeters / 1000).toFixed(3).replace('.', '+')}`;
    }

    if (validPoints.length > 0) {
      if (latHidden) latHidden.value = validPoints[0].lat;
      if (lngHidden) lngHidden.value = validPoints[0].lng;
    }

    if (geofenceStatus) {
      geofenceStatus.innerHTML = validPoints.length >= 2 
        ? `<span style="color: #34d399; font-weight: 700;">✓ Trase Terkalibrasi</span>` 
        : `<span>Minimal 2 Titik</span>`;
    }

    this.updatePetugasSummaryPill();
    this.updateWorklogProgressHUD();
  }

  onPetugasManualDistanceInput(val) {
    const num = Math.max(0, parseInt(val) || 0);
    this.calculatedDistanceMeters = num;

    const distLabel = document.getElementById('calculated-distance-label');
    if (distLabel) {
      distLabel.textContent = num >= 1000 ? `${(num / 1000).toFixed(3)} km (${num} m)` : `${num} m`;
    }

    const staInput = document.getElementById('petugas-sta');
    if (staInput) {
      staInput.value = `STA 00+000 - STA ${(num / 1000).toFixed(3).replace('.', '+')}`;
    }

    this.updatePetugasSummaryPill();
    this.updateWorklogProgressHUD();
  }

  applyPetugasDistancePreset(val, isAdd) {
    const distInput = document.getElementById('petugas-distance');
    if (!distInput) return;

    if (val === 'full') {
      const targetLen = this.activeSelectedTarget?.targetLength || 1000;
      distInput.value = targetLen;
    } else if (isAdd) {
      const current = parseInt(distInput.value) || 0;
      distInput.value = current + val;
    } else {
      distInput.value = val;
    }

    this.onPetugasManualDistanceInput(distInput.value);
  }

  updatePetugasSummaryPill() {
    const summaryPill = document.getElementById('petugas-summary-pill');
    if (!summaryPill) return;
    const segName = this.activeSelectedTarget?.segName || 'Ruas Jalan';
    const m = this.calculatedDistanceMeters || 0;
    const km = (m / 1000).toFixed(2);
    summaryPill.textContent = `${segName.slice(0, 24)} • ${m.toLocaleString('id-ID')} m (${km} km)`;
  }

  setModalMapPickMode(mode) {
    this.modalMapPickMode = mode;
    const btnInterim = document.getElementById('btn-map-mode-interim');
    const btnStart = document.getElementById('btn-map-mode-start');
    const btnFinish = document.getElementById('btn-map-mode-finish');
    const hint = document.getElementById('map-picker-status-hint');

    if (btnInterim) btnInterim.classList.toggle('active', mode === 'add_interim');
    if (btnStart) btnStart.classList.toggle('active', mode === 'set_start');
    if (btnFinish) btnFinish.classList.toggle('active', mode === 'set_finish');

    if (hint) {
      if (mode === 'set_start') {
        hint.innerHTML = '🟢 <strong>Mode Set Start:</strong> Klik lokasi di peta untuk memindahkan Titik Awal';
        hint.style.borderColor = 'rgba(16, 185, 129, 0.5)';
        hint.style.color = '#34d399';
      } else if (mode === 'set_finish') {
        hint.innerHTML = '🏁 <strong>Mode Set Finish:</strong> Klik lokasi di peta untuk memindahkan Titik Akhir';
        hint.style.borderColor = 'rgba(245, 158, 11, 0.5)';
        hint.style.color = '#fbbf24';
      } else {
        hint.innerHTML = '➕ <strong>Mode Tambah Belokan:</strong> Klik di peta untuk menambah titik belokan • Drag pin untuk geser';
        hint.style.borderColor = 'rgba(56, 189, 248, 0.4)';
        hint.style.color = '#38bdf8';
      }
    }
  }

  handleModalMapClick(e) {
    if (!e || !e.latlng) return;
    const lat = Number(e.latlng.lat.toFixed(6));
    const lng = Number(e.latlng.lng.toFixed(6));

    if (!this.worklogWaypoints || this.worklogWaypoints.length < 2) {
      this.initDefaultWaypoints();
    }

    const total = this.worklogWaypoints.length;
    const mode = this.modalMapPickMode || 'add_interim';

    if (mode === 'set_start') {
      this.worklogWaypoints[0].lat = lat;
      this.worklogWaypoints[0].lng = lng;
      this.worklogWaypoints[0].accuracy = 3;
      if (!this.worklogWaypoints[0].desc) this.worklogWaypoints[0].desc = 'Titik Start (Manual Peta)';
      this.setModalMapPickMode('add_interim');
      this.ui.showToast(`🟢 Titik Start diletakkan di koordinat [${lat}, ${lng}]`, 'success');
    } else if (mode === 'set_finish') {
      const lastIdx = total - 1;
      this.worklogWaypoints[lastIdx].lat = lat;
      this.worklogWaypoints[lastIdx].lng = lng;
      this.worklogWaypoints[lastIdx].accuracy = 3;
      if (!this.worklogWaypoints[lastIdx].desc) this.worklogWaypoints[lastIdx].desc = 'Titik Finish (Manual Peta)';
      this.setModalMapPickMode('add_interim');
      this.ui.showToast(`🏁 Titik Finish diletakkan di koordinat [${lat}, ${lng}]`, 'success');
    } else {
      // mode: add_interim
      if (this.worklogWaypoints[0].lat === null || isNaN(this.worklogWaypoints[0].lat)) {
        this.worklogWaypoints[0].lat = lat;
        this.worklogWaypoints[0].lng = lng;
        this.worklogWaypoints[0].accuracy = 3;
        this.worklogWaypoints[0].desc = 'Titik Start (Manual Peta)';
        this.ui.showToast(`🟢 Titik Start diletakkan di koordinat [${lat}, ${lng}]`, 'success');
      } else if (this.worklogWaypoints[total - 1].lat === null || isNaN(this.worklogWaypoints[total - 1].lat)) {
        this.worklogWaypoints[total - 1].lat = lat;
        this.worklogWaypoints[total - 1].lng = lng;
        this.worklogWaypoints[total - 1].accuracy = 3;
        this.worklogWaypoints[total - 1].desc = 'Titik Finish (Manual Peta)';
        this.ui.showToast(`🏁 Titik Finish diletakkan di koordinat [${lat}, ${lng}]`, 'success');
      } else {
        const insertIdx = total - 1;
        this.worklogWaypoints.splice(insertIdx, 0, {
          type: 'interim',
          label: `Titik #${insertIdx}`,
          lat: lat,
          lng: lng,
          accuracy: 3,
          desc: `Belokan #${insertIdx} (Manual Peta)`
        });
        this.ui.showToast(`📍 Titik Belokan #${insertIdx} ditambahkan pada peta!`, 'success');
      }
    }

    this.renderTrajectoryWaypoints();
    this.updateModalMapTrajectory();
    this.recalculateTrajectoryDistance();
    this.updateWorklogProgressHUD();
  }

  initModalMiniMap() {
    const mapContainer = document.getElementById('modal-worklog-map');
    if (!mapContainer || typeof L === 'undefined') return;

    if (!this.modalMap) {
      this.modalMap = L.map('modal-worklog-map', {
        zoomControl: true,
        attributionControl: false
      }).setView([-3.695, 128.181], 14);

      if (typeof createCachedTileLayer === 'function') {
        const cachedModalSatellite = createCachedTileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          { maxZoom: 19 }
        );
        cachedModalSatellite.addTo(this.modalMap);
      } else {
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
          maxZoom: 19
        }).addTo(this.modalMap);
      }

      this.modalSegmentLayersGroup = L.featureGroup().addTo(this.modalMap);

      // Listener klik manual pada peta
      this.modalMap.on('click', (e) => this.handleModalMapClick(e));
    }

    this.setModalMapPickMode('add_interim');

    setTimeout(() => {
      if (this.modalMap) {
        this.modalMap.invalidateSize();
        if (this.activeSelectedTarget?.seg) {
          this.drawSegmentGuidelineOnModalMap(this.activeSelectedTarget.seg);
        }
      }
    }, 200);
  }

  createWaypointMarkerIcon(label, color, bg) {
    if (typeof L === 'undefined') return null;
    return L.divIcon({
      className: 'custom-wp-pin',
      html: `
        <div style="background: ${bg}; color: ${color}; border: 1.5px solid ${color}; border-radius: 12px; padding: 2px 7px; font-family: monospace; font-size: 9px; font-weight: 800; white-space: nowrap; box-shadow: 0 4px 10px rgba(0,0,0,0.7); display: flex; align-items: center; gap: 4px; transform: translate(-50%, -100%);">
          <span style="display:inline-block; width:6px; height:6px; border-radius:50%; background:${color};"></span>
          ${label}
        </div>
      `,
      iconSize: [0, 0],
      iconAnchor: [0, 0]
    });
  }

  drawSegmentGuidelineOnModalMap(seg) {
    if (!this.modalMap || !this.modalSegmentLayersGroup || !seg) return;
    this.modalSegmentLayersGroup.clearLayers();

    let coords = seg.coordinates;
    if (!coords || coords.length < 2) return;

    coords = coords.map(pt => {
      if (Array.isArray(pt)) return [Number(pt[0]), Number(pt[1])];
      if (pt && typeof pt === 'object' && ('lat' in pt) && ('lng' in pt)) return [Number(pt.lat), Number(pt.lng)];
      return pt;
    }).filter(pt => Array.isArray(pt) && !isNaN(pt[0]) && !isNaN(pt[1]));

    if (coords.length < 2) return;

    // Shadow casing
    const bgPoly = L.polyline(coords, {
      color: '#020617',
      weight: 7,
      opacity: 0.8,
      lineCap: 'round',
      lineJoin: 'round'
    });
    this.modalSegmentLayersGroup.addLayer(bgPoly);

    // Guideline polyline with click support
    const polyline = L.polyline(coords, {
      color: '#38bdf8',
      weight: 4,
      opacity: 0.9,
      lineCap: 'round',
      lineJoin: 'round',
      dashArray: '5, 5'
    });
    polyline.on('click', (e) => {
      if (typeof L !== 'undefined' && L.DomEvent) {
        L.DomEvent.stopPropagation(e);
      }
      this.handleModalMapClick(e);
    });
    this.modalSegmentLayersGroup.addLayer(polyline);

    if (this.modalSegmentLayersGroup.getLayers().length > 0) {
      const bounds = this.modalSegmentLayersGroup.getBounds();
      this.modalMap.fitBounds(bounds, { padding: [25, 25], maxZoom: 17 });
    }
  }

  updateModalMapTrajectory() {
    if (!this.modalMap || typeof L === 'undefined') return;

    if (this.modalMapMarkers) {
      this.modalMapMarkers.forEach(m => {
        if (m && this.modalMap.hasLayer(m)) this.modalMap.removeLayer(m);
      });
    }
    this.modalMapMarkers = [];

    if (this.modalTrajectoryPolyline) {
      if (this.modalMap.hasLayer(this.modalTrajectoryPolyline)) {
        this.modalMap.removeLayer(this.modalTrajectoryPolyline);
      }
      this.modalTrajectoryPolyline = null;
    }

    const total = this.worklogWaypoints.length;
    this.worklogWaypoints.forEach((wp, idx) => {
      if (wp.lat !== null && wp.lng !== null && !isNaN(wp.lat) && !isNaN(wp.lng)) {
        let pinColor = '#38bdf8';
        let pinBg = 'rgba(15, 23, 42, 0.95)';
        let pinLabel = `#${idx}`;

        if (idx === 0) {
          pinColor = '#10b981';
          pinLabel = 'START';
        } else if (idx === total - 1) {
          pinColor = '#f59e0b';
          pinLabel = 'FINISH';
        }

        const icon = this.createWaypointMarkerIcon(pinLabel, pinColor, pinBg);
        const marker = L.marker([wp.lat, wp.lng], {
          icon: icon,
          draggable: true
        }).addTo(this.modalMap);

        // Dragging listener for manual point repositioning
        marker.on('drag', (e) => {
          const pos = e.target.getLatLng();
          wp.lat = Number(pos.lat.toFixed(6));
          wp.lng = Number(pos.lng.toFixed(6));
          const latInput = document.getElementById(`wp-lat-${idx}`);
          const lngInput = document.getElementById(`wp-lng-${idx}`);
          if (latInput) latInput.value = wp.lat;
          if (lngInput) lngInput.value = wp.lng;
          this.redrawTrajectoryPolylineOnly();
        });

        marker.on('dragend', (e) => {
          const pos = e.target.getLatLng();
          wp.lat = Number(pos.lat.toFixed(6));
          wp.lng = Number(pos.lng.toFixed(6));
          this.recalculateTrajectoryDistance();
          this.renderTrajectoryWaypoints();
          this.updateModalMapTrajectory();
          this.ui.showToast(`📍 Posisi ${pinLabel} diperbarui ke (${wp.lat}, ${wp.lng})`, 'info');
        });

        // Popup untuk menghapus interim waypoint
        if (idx > 0 && idx < total - 1) {
          marker.bindPopup(`
            <div style="font-size: 11px; font-family: sans-serif; text-align: center; padding: 4px; color: #fff;">
              <strong style="color: #38bdf8;">Titik Belokan #${idx}</strong><br>
              <span style="font-family: monospace; font-size: 10px; color: #94a3b8;">${wp.lat.toFixed(6)}, ${wp.lng.toFixed(6)}</span><br>
              <button type="button" style="margin-top: 5px; background: #ef4444; color: #fff; border: none; border-radius: 4px; padding: 3px 8px; font-size: 10px; cursor: pointer; font-weight: bold;"
                onclick="window.beremApp.removeWaypoint(${idx});">
                ✕ Hapus Titik Ini
              </button>
            </div>
          `);
        }

        this.modalMapMarkers.push(marker);
      }
    });

    const seg = this.activeSelectedTarget?.seg;
    const curvedCoords = analyticsEngine.getRoadFollowingTrajectory(this.worklogWaypoints, seg);

    if (curvedCoords.length >= 2) {
      this.modalTrajectoryPolyline = L.polyline(curvedCoords, {
        color: '#34d399',
        weight: 5,
        opacity: 0.95,
        dashArray: '7, 7',
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(this.modalMap);
    }
  }

  redrawTrajectoryPolylineOnly() {
    if (!this.modalMap || typeof L === 'undefined') return;
    const seg = this.activeSelectedTarget?.seg;
    const curvedCoords = analyticsEngine.getRoadFollowingTrajectory(this.worklogWaypoints, seg);

    if (this.modalTrajectoryPolyline) {
      this.modalTrajectoryPolyline.setLatLngs(curvedCoords);
    } else if (curvedCoords.length >= 2) {
      this.modalTrajectoryPolyline = L.polyline(curvedCoords, {
        color: '#34d399',
        weight: 5,
        opacity: 0.95,
        dashArray: '7, 7',
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(this.modalMap);
    }
  }

  toggleWorklogMapSize() {
    const wrap = document.getElementById('modal-map-wrap');
    const icon = document.getElementById('map-size-toggle-icon');
    const label = document.getElementById('map-size-toggle-label');
    if (!wrap) return;

    const isExpanded = wrap.style.height === '380px';
    wrap.style.height = isExpanded ? '200px' : '380px';
    if (icon) icon.textContent = isExpanded ? '⛶' : '🗗';
    if (label) label.textContent = isExpanded ? 'Perbesar' : 'Perkecil';

    setTimeout(() => {
      if (this.modalMap) this.modalMap.invalidateSize();
    }, 150);
  }

  stampPhotoWatermark(ctx, width, height, meta) {
    if (!meta) return;

    const bannerHeight = Math.max(76, Math.round(height * 0.16));
    const bannerY = height - bannerHeight;

    ctx.save();
    // Gradient banner
    const grad = ctx.createLinearGradient(0, bannerY - 12, 0, height);
    grad.addColorStop(0, 'rgba(11, 17, 33, 0)');
    grad.addColorStop(0.25, 'rgba(11, 17, 33, 0.90)');
    grad.addColorStop(1, 'rgba(11, 17, 33, 0.98)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, bannerY - 12, width, bannerHeight + 12);

    // Accent top bar
    ctx.fillStyle = '#10b981';
    ctx.fillRect(0, bannerY - 12, width, 2.5);

    const padX = Math.max(14, Math.round(width * 0.025));
    const fontSizeTitle = Math.max(12, Math.round(width * 0.022));
    const fontSizeText = Math.max(10, Math.round(width * 0.017));
    const lineSpacing = fontSizeText * 1.35;

    // Header
    ctx.font = `bold ${fontSizeTitle}px sans-serif`;
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('COMMAND CENTER BEREM • DLHP KOTA AMBON', padX, bannerY + fontSizeTitle);

    // Line 1: Ruas & STA
    ctx.font = `600 ${fontSizeText}px monospace`;
    ctx.fillStyle = '#ffffff';
    const line1 = `📍 ${meta.roadName || 'Ruas Jalan Kota'} | STA: ${meta.staClaim || '-'}`;
    ctx.fillText(line1, padX, bannerY + fontSizeTitle + lineSpacing);

    // Line 2: Waktu & GPS
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const localDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const localTime = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
    const nowStr = `${localDate} ${localTime} WIT`;
    const gpsStr = meta.gps ? `GPS: ${meta.gps.lat.toFixed(6)}, ${meta.gps.lng.toFixed(6)} (±${meta.gps.acc || 5}m)` : 'GPS: Sinyal Lapangan';
    const line2 = `⏱️ ${nowStr} | ${gpsStr}`;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(line2, padX, bannerY + fontSizeTitle + (lineSpacing * 2));

    // Line 3: Petugas & Status
    const line3 = `👤 Pelaksana: ${meta.supervisor || 'Mandor'} | Regu: ${meta.teamName || 'Regu Swakelola'} [GEOFENCE VALID]`;
    ctx.fillStyle = '#34d399';
    ctx.fillText(line3, padX, bannerY + fontSizeTitle + (lineSpacing * 3));

    ctx.restore();
  }

  compressImageFile(file, maxDimension = 1280, quality = 0.77, watermarkMeta = null) {
    return new Promise((resolve, reject) => {
      const originalKB = Math.round(file.size / 1024);
      const url = URL.createObjectURL(file);
      const img = new Image();

      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Gagal memuat gambar untuk kompresi.'));
      };

      img.onload = () => {
        URL.revokeObjectURL(url);
        let { width, height } = img;
        const longest = Math.max(width, height);
        const scale = longest > maxDimension ? maxDimension / longest : 1;
        width = Math.round(width * scale);
        height = Math.round(height * scale);

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        if (watermarkMeta) {
          this.stampPhotoWatermark(ctx, width, height, watermarkMeta);
        }

        const mimeType = canvas.toDataURL('image/webp').startsWith('data:image/webp')
          ? 'image/webp' : 'image/jpeg';

        canvas.toBlob(blob => {
          if (!blob) { reject(new Error('Canvas toBlob gagal.')); return; }
          const compressedKB = Math.round(blob.size / 1024);
          const reader = new FileReader();
          reader.onload = (ev) => resolve({
            base64: ev.target.result,
            originalKB,
            compressedKB
          });
          reader.readAsDataURL(blob);
        }, mimeType, quality);
      };

      img.src = url;
    });
  }

  async handleWorklogPhotoFileInput(e) {
    const fileList = Array.from(e.target.files || []);
    if (!fileList.length) return;

    if (!this.worklogPhotos) this.worklogPhotos = [];
    const currentCount = this.worklogPhotos.length;

    if (currentCount >= 4) {
      this.ui.showToast('Dokumentasi lapangan sudah mencapai kuota maksimal 4 foto!', 'warning');
      return;
    }

    const slotsRemaining = 4 - currentCount;
    const filesToProcess = fileList.slice(0, slotsRemaining);

    this.ui.showToast(`⏳ Mengompresi & memberi watermark ${filesToProcess.length} foto...`, 'info');

    const target = this.activeSelectedTarget;
    const seg = target?.seg;
    const firstWp = this.worklogWaypoints?.find(w => w.lat !== null && w.lng !== null);
    const teamSelect = document.getElementById('petugas-team-select');
    const supInput = document.getElementById('petugas-supervisor-name');

    const watermarkMeta = {
      roadName: target?.segName || seg?.name || 'Ruas Jalan Kota',
      staClaim: document.getElementById('petugas-sta')?.value || 'STA 00+000',
      supervisor: supInput?.value || this.currentUser?.name || 'Mandor Lapangan',
      teamName: teamSelect?.value || target?.teamName || 'Regu Pelaksana',
      gps: firstWp ? { lat: firstWp.lat, lng: firstWp.lng, acc: firstWp.accuracy } : null
    };

    let successCount = 0;
    for (let i = 0; i < filesToProcess.length; i++) {
      try {
        const { base64, originalKB, compressedKB } = await this.compressImageFile(filesToProcess[i], 1280, 0.77, watermarkMeta);
        this.worklogPhotos.push({
          id: 'PHOTO-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
          base64: base64,
          originalKB: originalKB,
          compressedKB: compressedKB,
          timestamp: `${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIT`
        });
        successCount++;
      } catch (err) {
        console.error('[AdminWorklog] Photo compress error:', err);
      }
    }

    this.renderWorklogPhotosGrid();
    if (successCount > 0) {
      this.ui.showToast(`📸 ${successCount} foto dokumentasi berhasil ditambahkan (${this.worklogPhotos.length}/4)`, 'success');
    }
  }

  handleGenerateSimulatedPhotos() {
    const target = this.activeSelectedTarget;
    const segName = target?.segName || 'Ruas Pemeliharaan Jalan';
    const cat = document.getElementById('petugas-category')?.value || 'Potong Rumput';
    const team = document.getElementById('petugas-team-select')?.value || 'Regu Alpha';
    const sup = document.getElementById('petugas-supervisor-name')?.value || 'Mandor';
    const dist = this.calculatedDistanceMeters || 1000;
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const firstWp = this.worklogWaypoints?.find(w => w.lat !== null && w.lng !== null);
    const gpsText = firstWp ? `GPS: ${firstWp.lat.toFixed(5)}, ${firstWp.lng.toFixed(5)}` : 'GPS: -3.65960, 128.18880';

    // 1. Photo Before Canvas
    const canvasBefore = document.createElement('canvas');
    canvasBefore.width = 800;
    canvasBefore.height = 600;
    const ctxB = canvasBefore.getContext('2d');

    // Background terrain
    ctxB.fillStyle = '#1e293b';
    ctxB.fillRect(0, 0, 800, 600);
    // Grass before: bushy, dark green & brown
    ctxB.fillStyle = '#14532d';
    ctxB.fillRect(0, 260, 800, 340);
    ctxB.fillStyle = '#713f12';
    ctxB.fillRect(200, 270, 400, 50);
    // Road asphalt
    ctxB.fillStyle = '#334155';
    ctxB.beginPath();
    ctxB.moveTo(0, 420);
    ctxB.lineTo(800, 420);
    ctxB.lineTo(800, 600);
    ctxB.lineTo(0, 600);
    ctxB.fill();
    // Kerb line
    ctxB.fillStyle = '#fde047';
    ctxB.fillRect(0, 416, 800, 5);

    // Title overlay
    ctxB.fillStyle = 'rgba(0,0,0,0.6)';
    ctxB.fillRect(20, 20, 760, 80);
    ctxB.font = 'bold 22px sans-serif';
    ctxB.fillStyle = '#ef4444';
    ctxB.fillText('[FOTO BEFORE] KONDISI AWAL SEBELUM PEKERJAAN', 35, 55);
    ctxB.font = '16px monospace';
    ctxB.fillStyle = '#cbd5e1';
    ctxB.fillText(`Ruas: ${segName} • Vegetasi Rumput Lebat (Tinggi: 40-70cm)`, 35, 82);

    this.stampPhotoWatermark(ctxB, 800, 600, {
      roadName: segName,
      staClaim: `STA 00+000 (Awal)`,
      supervisor: sup,
      teamName: team,
      gps: firstWp ? { lat: firstWp.lat, lng: firstWp.lng, acc: 3 } : { lat: -3.6596, lng: 128.1888, acc: 3 }
    });

    const base64Before = canvasBefore.toDataURL('image/jpeg', 0.85);

    // 2. Photo After Canvas
    const canvasAfter = document.createElement('canvas');
    canvasAfter.width = 800;
    canvasAfter.height = 600;
    const ctxA = canvasAfter.getContext('2d');

    // Clean background
    ctxA.fillStyle = '#0f172a';
    ctxA.fillRect(0, 0, 800, 600);
    // Clean trimmed grass lawn
    ctxA.fillStyle = '#15803d';
    ctxA.fillRect(0, 280, 800, 320);
    // Road asphalt
    ctxA.fillStyle = '#1e293b';
    ctxA.beginPath();
    ctxA.moveTo(0, 400);
    ctxA.lineTo(800, 400);
    ctxA.lineTo(800, 600);
    ctxA.lineTo(0, 600);
    ctxA.fill();
    // Clean kerb line
    ctxA.fillStyle = '#34d399';
    ctxA.fillRect(0, 396, 800, 6);

    // Title overlay
    ctxA.fillStyle = 'rgba(0,0,0,0.6)';
    ctxA.fillRect(20, 20, 760, 80);
    ctxA.font = 'bold 22px sans-serif';
    ctxA.fillStyle = '#34d399';
    ctxA.fillText('[FOTO AFTER] HASIL TUNTAS 100% SESUAI SOP', 35, 55);
    ctxA.font = '16px monospace';
    ctxA.fillStyle = '#38bdf8';
    ctxA.fillText(`Ruas: ${segName} • Realisasi: ${dist}m (${cat})`, 35, 82);

    this.stampPhotoWatermark(ctxA, 800, 600, {
      roadName: segName,
      staClaim: `STA 00+000 - STA ${(dist / 1000).toFixed(3).replace('.', '+')}`,
      supervisor: sup,
      teamName: team,
      gps: firstWp ? { lat: firstWp.lat, lng: firstWp.lng, acc: 3 } : { lat: -3.6596, lng: 128.1888, acc: 3 }
    });

    const base64After = canvasAfter.toDataURL('image/jpeg', 0.85);

    this.worklogPhotos = [
      {
        id: 'PHOTO-SIM-BEFORE-' + Date.now(),
        base64: base64Before,
        originalKB: 480,
        compressedKB: 142,
        timestamp: `${timeStr} WIT`
      },
      {
        id: 'PHOTO-SIM-AFTER-' + Date.now(),
        base64: base64After,
        originalKB: 512,
        compressedKB: 156,
        timestamp: `${timeStr} WIT`
      }
    ];

    this.renderWorklogPhotosGrid();
    this.ui.showToast('✨ 2 Foto Simulasi (Before & After) terstempel watermark berhasil digenerate!', 'success');
  }

  handleResetDefaultPhotos() {
    const seg = this.activeSelectedTarget?.seg;
    const defaultBefore = seg?.beforePhoto || "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='20' y='50' fill='%23ef4444' font-size='16' font-weight='bold'>[FOTO BEFORE] Kondisi Awal</text><text x='20' y='90' fill='%2394a3b8' font-size='13'>Vegetasi bahu jalan sebelum pengerjaan</text></svg>";
    const defaultAfter = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%23064e3b'/><text x='20' y='50' fill='%2334d399' font-size='16' font-weight='bold'>[FOTO AFTER] Hasil Tuntas</text><text x='20' y='90' fill='%23a7f3d0' font-size='13'>Bahu jalan rapi & bersih sesuai standar</text></svg>";

    this.worklogPhotos = [
      {
        id: 'PHOTO-DEF-1',
        base64: defaultBefore,
        originalKB: 120,
        compressedKB: 45,
        timestamp: 'Bawaan Ruas'
      },
      {
        id: 'PHOTO-DEF-2',
        base64: defaultAfter,
        originalKB: 120,
        compressedKB: 45,
        timestamp: 'Bawaan Ruas'
      }
    ];

    this.renderWorklogPhotosGrid();
    this.ui.showToast('Foto dokumentasi dikembalikan ke foto ruas bawaan.', 'info');
  }

  removeWorklogPhoto(index) {
    if (!this.worklogPhotos || index < 0 || index >= this.worklogPhotos.length) return;
    this.worklogPhotos.splice(index, 1);
    this.renderWorklogPhotosGrid();
    this.ui.showToast('Foto dokumentasi telah dihapus', 'info');
  }

  renderWorklogPhotosGrid() {
    const grid = document.getElementById('worklog-photo-grid');
    const countBadge = document.getElementById('photo-count-badge');
    if (!grid) return;

    if (!this.worklogPhotos) this.worklogPhotos = [];
    const count = this.worklogPhotos.length;

    if (countBadge) {
      countBadge.textContent = `${count}/4 (Min 2)`;
      countBadge.className = count >= 2 ? 'badge badge-green font-mono' : 'badge badge-amber font-mono';
    }

    let html = '';
    this.worklogPhotos.forEach((photo, idx) => {
      html += `
        <div class="photo-card-enterprise">
          <img src="${photo.base64}" alt="Foto Lapangan #${idx + 1}" class="photo-card-img" onclick="window.beremApp.previewPhotoModal('${photo.base64}', ${idx + 1}, ${count})" title="Klik untuk memperbesar foto">
          <div class="photo-card-badge">Foto #${idx + 1}</div>
          <button type="button" class="photo-card-del-btn" onclick="window.beremApp.removeWorklogPhoto(${idx})" title="Hapus foto #${idx + 1}">✕</button>
          <div class="photo-card-meta">${photo.compressedKB} KB • ${photo.timestamp}</div>
        </div>
      `;
    });

    if (count < 4) {
      html += `
        <div class="photo-card-add-btn" onclick="document.getElementById('file-upload-input').click()" title="Tambah Foto Dokumentasi (+)">
          <div class="photo-add-plus-icon">＋</div>
          <div class="photo-add-title">Tambah Foto</div>
          <div class="photo-add-sub">Slot #${count + 1} / 4</div>
        </div>
      `;
    }

    grid.innerHTML = html;

    const statusEl = document.getElementById('photo-compression-status');
    const sumEl = document.getElementById('photo-compress-summary');
    if (statusEl && sumEl) {
      if (count > 0) {
        const totalKB = this.worklogPhotos.reduce((s, p) => s + p.compressedKB, 0);
        sumEl.textContent = `Total: ${count} Foto (${totalKB >= 1024 ? (totalKB / 1024).toFixed(1) + ' MB' : totalKB + ' KB'})`;
        statusEl.style.display = 'flex';
      } else {
        statusEl.style.display = 'none';
      }
    }

    // Sync legacy hidden inputs
    const beforeHidden = document.getElementById('petugas-data-before');
    const afterHidden = document.getElementById('petugas-data-after');
    if (beforeHidden && this.worklogPhotos[0]) beforeHidden.value = this.worklogPhotos[0].base64;
    if (afterHidden && this.worklogPhotos[1]) afterHidden.value = this.worklogPhotos[1].base64;

    this.updateSubmitButtonState();
  }

  setPetugasQuickRemark(text) {
    const textarea = document.getElementById('petugas-remarks');
    if (textarea) {
      textarea.value = text;
      textarea.focus();
    }
  }

  setPetugasSubmissionType(type) {
    this.worklogSubmissionType = type;
    const isDaily = (type === 'daily_progress');
    const isFinal = (type === 'final_completion');

    const btnDaily = document.getElementById('btn-type-daily');
    const btnFinal = document.getElementById('btn-type-final');
    const hiddenType = document.getElementById('petugas-submission-type');
    const statusBadge = document.getElementById('label-submission-type-status');

    if (btnDaily) btnDaily.classList.toggle('active', isDaily);
    if (btnFinal) btnFinal.classList.toggle('active', isFinal);
    if (hiddenType) hiddenType.value = type || '';

    if (statusBadge) {
      if (isDaily) {
        statusBadge.className = 'badge badge-cyan font-mono';
        statusBadge.textContent = '⚡ PROGRES HARIAN';
      } else if (isFinal) {
        statusBadge.className = 'badge badge-amber font-mono';
        statusBadge.textContent = '🏁 SELESAI 100%';
      } else {
        statusBadge.className = 'badge font-mono';
        statusBadge.style.background = 'rgba(148, 163, 184, 0.15)';
        statusBadge.style.color = '#94a3b8';
        statusBadge.textContent = '⚠️ Belum Dipilih';
      }
    }

    this.updateSubmitButtonState();
  }

  updateWorklogProgressHUD() {
    const hud = document.getElementById('worklog-progress-hud');
    if (!hud) return;

    const target = this.activeSelectedTarget;
    const task = target?.task;
    const seg = target?.seg;

    if (!task && !seg) {
      hud.style.display = 'none';
      this.updateSubmitButtonState();
      return;
    }

    hud.style.display = 'block';

    const targetLen = Math.max(1, Number(task?.targetLengthMeter) || Number(seg?.lengthMeter) || Number(target?.targetLength) || 1000);
    const prevProgress = Number(task?.progressLengthMeter) || 0;
    const todayDist = Math.max(0, Math.round(this.calculatedDistanceMeters || 0));
    const actualAccum = prevProgress + todayDist;
    const totalAccum = Math.min(targetLen, actualAccum);
    const isFullyCovered = actualAccum >= targetLen;
    const totalPct = Math.min(100, Math.round((actualAccum / targetLen) * 100));
    const prevPct = Math.min(100, Math.round((prevProgress / targetLen) * 100));
    const todayPct = Math.min(Math.max(0, 100 - prevPct), Math.round((todayDist / targetLen) * 100));
    const remaining = Math.max(0, targetLen - actualAccum);

    const pctEl = document.getElementById('progress-hud-pct');
    const barPrev = document.getElementById('progress-hud-bar-previous');
    const barCurr = document.getElementById('progress-hud-bar-current');
    const targetEl = document.getElementById('progress-hud-target');
    const prevEl = document.getElementById('progress-hud-prev');
    const todayEl = document.getElementById('progress-hud-today');
    const remEl = document.getElementById('progress-hud-rem');

    if (pctEl) pctEl.textContent = `${totalPct}% (${totalAccum.toLocaleString('id-ID')}m / ${targetLen.toLocaleString('id-ID')}m)`;
    if (barPrev) barPrev.style.width = `${prevPct}%`;
    if (barCurr) barCurr.style.width = `${todayPct}%`;
    if (targetEl) targetEl.textContent = `${targetLen.toLocaleString('id-ID')}m`;
    if (prevEl) prevEl.textContent = `${prevProgress.toLocaleString('id-ID')}m`;
    if (todayEl) todayEl.textContent = `+${todayDist.toLocaleString('id-ID')}m`;
    if (remEl) remEl.textContent = `${remaining.toLocaleString('id-ID')}m`;

    const btnFinal = document.getElementById('btn-type-final');
    const btnFinalSub = document.getElementById('btn-type-final-sub');
    if (btnFinal) {
      if (!isFullyCovered) {
        btnFinal.classList.add('locked');
        if (btnFinalSub) {
          btnFinalSub.innerHTML = `🔒 Sisa ${remaining.toLocaleString('id-ID')}m`;
          btnFinalSub.style.color = '#f87171';
        }
        if (this.worklogSubmissionType === 'final_completion') {
          this.setPetugasSubmissionType(null);
          return;
        }
      } else {
        btnFinal.classList.remove('locked');
        if (btnFinalSub) {
          btnFinalSub.innerHTML = `🏁 100% Tercover`;
          btnFinalSub.style.color = '#34d399';
        }
      }
    }

    this.updateSubmitButtonState();
  }

  checkWorkLogFormCompleteness() {
    const target = this.activeSelectedTarget;
    if (!target) {
      return { isComplete: false, reason: 'Pilih tugas SPK atau ruas jalan yang dikerjakan', step: 'target' };
    }

    if (!this.worklogWaypoints || this.worklogWaypoints.length < 2) {
      return { isComplete: false, reason: 'Minimal 2 titik koordinat lintasan (Start & Finish)', step: 'waypoints' };
    }

    for (let i = 0; i < this.worklogWaypoints.length; i++) {
      const wp = this.worklogWaypoints[i];
      if (wp.lat === null || wp.lng === null || isNaN(wp.lat) || isNaN(wp.lng) || (wp.lat === 0 && wp.lng === 0)) {
        return { isComplete: false, reason: `Koordinat ${wp.label || `Titik #${i + 1}`} belum terisi (Gunakan Snap Trase / GPS)`, step: 'waypoints' };
      }
    }

    if ((this.calculatedDistanceMeters || 0) <= 0) {
      return { isComplete: false, reason: 'Panjang pengerjaan fisik harus lebih dari 0 meter', step: 'distance' };
    }

    const photoCount = (this.worklogPhotos || []).length;
    if (photoCount < 2) {
      return { isComplete: false, reason: `Wajib minimal 2 foto dokumentasi fisik (Terlampir ${photoCount}/4)`, step: 'photos' };
    }

    if (!this.worklogSubmissionType) {
      return { isComplete: false, reason: 'Pilih salah satu Mode Laporan (Progres Harian atau Selesai 100%)', step: 'mode' };
    }

    return { isComplete: true, reason: 'Data lengkap & valid. Siap dikirim!', step: 'ready' };
  }

  updateSubmitButtonState() {
    const submitBtn = document.getElementById('btn-petugas-start-work');
    const submitIcon = document.getElementById('petugas-submit-icon');
    const submitText = document.getElementById('petugas-submit-text');
    const hintBox = document.getElementById('worklog-submit-status-hint');
    const hintIcon = document.getElementById('worklog-submit-hint-icon');
    const hintText = document.getElementById('worklog-submit-hint-text');
    const isDirectApproval = document.getElementById('petugas-admin-direct-approval')?.checked;

    const chk = this.checkWorkLogFormCompleteness();

    if (chk.isComplete) {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.classList.remove('disabled');
        submitBtn.style.opacity = '1';
        submitBtn.style.cursor = 'pointer';
      }
      if (isDirectApproval) {
        if (submitIcon) submitIcon.textContent = '⚡';
        if (submitText) submitText.textContent = 'Validasi & Setujui Langsung';
      } else {
        if (submitIcon) submitIcon.textContent = '📤';
        if (submitText) submitText.textContent = 'Daftarkan Log (Review QA/QC)';
      }
      if (hintBox) {
        hintBox.style.background = 'rgba(16, 185, 129, 0.12)';
        hintBox.style.borderColor = 'rgba(16, 185, 129, 0.35)';
        hintBox.style.color = '#34d399';
      }
      if (hintIcon) hintIcon.textContent = '✅';
      if (hintText) {
        hintText.textContent = isDirectApproval 
          ? 'Siap kirim: Mode Persetujuan Langsung Aktif (QA/QC Bypass).'
          : 'Data pengerjaan fisik lengkap. Siap dikirim ke antrean QA/QC.';
      }
    } else {
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.classList.add('disabled');
        submitBtn.style.opacity = '0.45';
        submitBtn.style.cursor = 'not-allowed';
      }
      if (submitIcon) submitIcon.textContent = '🔒';
      if (submitText) submitText.textContent = 'Lengkapi Data Wajib';
      if (hintBox) {
        hintBox.style.background = 'rgba(239, 68, 68, 0.1)';
        hintBox.style.borderColor = 'rgba(239, 68, 68, 0.25)';
        hintBox.style.color = '#fca5a5';
      }
      if (hintIcon) hintIcon.textContent = '⚠️';
      if (hintText) hintText.textContent = chk.reason;
    }
  }

  async handlePetugasSubmitReport(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (this._isSubmittingWorklog) return;

    const chk = this.checkWorkLogFormCompleteness();
    if (!chk.isComplete) {
      this.ui.showToast(chk.reason, 'warning');
      return;
    }

    const submitBtn = document.getElementById('btn-petugas-start-work');
    const submitIcon = document.getElementById('petugas-submit-icon');
    const submitText = document.getElementById('petugas-submit-text');
    const isDirectApproval = document.getElementById('petugas-admin-direct-approval')?.checked;

    try {
      this._isSubmittingWorklog = true;
      if (submitBtn) submitBtn.disabled = true;
      if (submitIcon) submitIcon.textContent = '⏳';
      if (submitText) submitText.textContent = isDirectApproval ? 'Mengesahkan Langsung...' : 'Mendaftarkan Log...';

      const target = this.activeSelectedTarget;
      const task = target?.task;
      const seg = target?.seg;
      const segId = seg ? seg.id : (task?.segmentId || 'SEG-001');
      const isRoutine = this.worklogSourceType === 'direct';

      const supSelect = document.getElementById('petugas-supervisor-select');
      const supOpt = supSelect?.options[supSelect.selectedIndex];
      const selectedSupervisorId = supSelect?.value || this.selectedSupervisor?.id || null;
      const selectedSupervisorName = supOpt?.getAttribute('data-name') || document.getElementById('petugas-supervisor-name')?.value || this.selectedSupervisor?.name || 'Pengawas Lapangan';

      const teamSelect = document.getElementById('petugas-team-select');
      const teamOpt = teamSelect?.options[teamSelect.selectedIndex];
      const teamName = teamSelect?.value || target?.teamName || supOpt?.getAttribute('data-team-name') || 'Regu Swakelola';
      const teamId = teamOpt?.getAttribute('data-team-id') || supOpt?.getAttribute('data-team-id') || 'TEAM-001';

      const category = document.getElementById('petugas-category')?.value || target?.category || 'Potong Rumput';
      const execDate = document.getElementById('petugas-execution-date')?.value || new Date().toISOString().split('T')[0];
      const distanceMeters = this.calculatedDistanceMeters || 1000;
      const staClaim = document.getElementById('petugas-sta')?.value || `STA 00+000 - STA ${(distanceMeters / 1000).toFixed(3).replace('.', '+')}`;
      const remarks = document.getElementById('petugas-remarks')?.value || `Pengerjaan fisik sepanjang ${distanceMeters} meter berhasil dilaporkan atas nama pengawas ${selectedSupervisorName}.`;
      const submissionType = this.worklogSubmissionType || 'daily_progress';

      const validPoints = this.worklogWaypoints.filter(p => p.lat !== null && p.lng !== null && !isNaN(p.lat) && !isNaN(p.lng));
      const curvedPath = analyticsEngine.getRoadFollowingTrajectory(this.worklogWaypoints, seg);
      const photoList = (this.worklogPhotos || []).map(p => p.base64);
      const defaultFallbackPhoto = seg?.beforePhoto || "https://images.unsplash.com/photo-1590496793929-36417d3117de?auto=format&fit=crop&w=600&q=80";

      // Linear projection along road geometry (matching pengawas.html)
      const segTotalLen = Math.max(1, Number(seg?.lengthMeter) || distanceMeters || 100);
      let logStartMeter = 0;
      let logEndMeter = distanceMeters;
      if (seg?.coordinates && seg.coordinates.length >= 2 && validPoints.length >= 2) {
        try {
          const ptA = [validPoints[0].lat, validPoints[0].lng];
          const ptB = [validPoints[validPoints.length - 1].lat, validPoints[validPoints.length - 1].lng];
          const mA = analyticsEngine.getMeterPositionOnRoad(ptA, seg.coordinates, segTotalLen);
          const mB = analyticsEngine.getMeterPositionOnRoad(ptB, seg.coordinates, segTotalLen);
          if (Math.abs(mA - mB) >= 10) {
            logStartMeter = Math.min(mA, mB);
            logEndMeter = Math.max(mA, mB);
          } else {
            logStartMeter = Math.round(mA);
            logEndMeter = Math.min(segTotalLen, logStartMeter + distanceMeters);
          }
        } catch (e) {
          console.warn('[AdminWorkLog] GPS linear projection fallback:', e);
        }
      }

      const logPayload = {
        taskId: isRoutine ? `RUTIN-${segId}` : (task?.id || `TSK-${Date.now().toString().slice(-4)}`),
        sourceType: this.worklogSourceType || (isRoutine ? 'direct' : 'spk'),
        submissionType: submissionType,
        segmentId: segId,
        segmentName: target?.segName || seg?.name || 'Ruas Jalan Kota',
        teamId: teamId,
        teamName: teamName,
        supervisorId: selectedSupervisorId,
        userId: selectedSupervisorId || this.currentUser?.id || null,
        supervisor: selectedSupervisorName,
        category: category,
        distanceMeters: distanceMeters,
        calculatedDistanceMeters: distanceMeters,
        startMeter: Math.round(logStartMeter),
        endMeter: Math.round(logEndMeter),
        staClaim: staClaim,
        executionDate: execDate,
        startTime: `${execDate} 08:00:00`,
        endTime: `${execDate} 16:30:00`,
        waypoints: validPoints.map((wp, i) => ({
          order: i + 1,
          type: wp.type,
          label: wp.label,
          lat: wp.lat,
          lng: wp.lng,
          accuracy: wp.accuracy || null,
          desc: wp.desc || ''
        })),
        trajectoryCoordinates: curvedPath,
        actualCoordinates: curvedPath,
        startCoords: validPoints.length > 0 ? [validPoints[0].lat, validPoints[0].lng] : null,
        endCoords: validPoints.length > 1 ? [validPoints[validPoints.length - 1].lat, validPoints[validPoints.length - 1].lng] : null,
        gpsLat: validPoints.length > 0 ? validPoints[0].lat : -3.6596,
        gpsLng: validPoints.length > 0 ? validPoints[0].lng : 128.1888,
        supervisorCoords: validPoints.length > 0 ? [validPoints[0].lat, validPoints[0].lng] : null,
        photos: photoList,
        documentationPhotos: photoList,
        photoCount: photoList.length,
        photoBefore: photoList[0] || defaultFallbackPhoto,
        photoAfter: photoList[1] || photoList[0] || defaultFallbackPhoto,
        beforePhoto: photoList[0] || defaultFallbackPhoto,
        afterPhoto: photoList[1] || photoList[0] || defaultFallbackPhoto,
        geofenceValid: true,
        status: isDirectApproval ? 'approved' : 'pending_approval',
        timestampIso: new Date().toISOString(),
        clientTimezone: (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'Asia/Jayapura'),
        remarks: remarks
      };

      const result = await api.submitWorkLog(logPayload);

      // If direct approval was requested, immediately approve with admin bypass note
      if (isDirectApproval && result?.id) {
        const approverName = this.currentUser?.name ? `${this.currentUser.name} (Admin Bypass)` : 'Admin Operasional';
        await api.approveWorkLog(result.id, approverName, `Validasi & Pengesahan Langsung via Admin Console [${remarks}]`);
      }

      // Notify Cloudflare worker broadcast
      if (typeof api.notifyCloudflare === 'function') {
        api.notifyCloudflare('LOG_SUBMITTED', {
          logId: result?.id,
          taskId: logPayload.taskId,
          segmentId: logPayload.segmentId,
          teamId: logPayload.teamId,
          teamName: logPayload.teamName,
          supervisorId: logPayload.supervisorId,
          distanceMeters: logPayload.distanceMeters,
          submissionType: logPayload.submissionType
        }).catch(() => {});
      }

      this.ui.closeModal('modal-petugas-mobile');

      if (isDirectApproval) {
        this.ui.showToast(`⚡ Laporan [${result?.id || 'BARU'}] telah DIVERIFIKASI & DISETUJUI LANGSUNG! Trase jalan terupdate.`, 'success');
      } else {
        this.ui.showToast(`📤 Laporan [${result?.id || 'BARU'}] berhasil didaftarkan! Menunggu verifikasi QA/QC.`, 'success');
      }

      if (window.beremUI?.playSuccessSound) {
        window.beremUI.playSuccessSound();
      }

      await this.refreshData();

    } catch (err) {
      console.error('Gagal mendaftarkan laporan log:', err);
      this.ui.showToast(`Gagal mengirim log: ${err.message}`, 'error');
    } finally {
      this._isSubmittingWorklog = false;
      this.updateSubmitButtonState();
    }
  }

  async handleApproveLog(logId, notes = null) {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Verifikasi QA/QC hanya dapat dilakukan oleh Admin dan Super Admin!', 'error');
      return;
    }
    try {
      const approverName = this.currentUser?.name ? `${this.currentUser.name} (${this.currentUser.roleLabel || 'Verifikator'})` : 'Admin Pusat Kendali';
      const approvedLog = await api.approveWorkLog(logId, approverName, notes || 'Hasil inspeksi lapangan memenuhi standar teknis.');
      if (Array.isArray(this.activeLogs)) {
        const lIdx = this.activeLogs.findIndex(l => l && l.id === logId);
        if (lIdx !== -1) {
          this.activeLogs[lIdx] = { ...this.activeLogs[lIdx], ...approvedLog };
        }
      }
      if (approvedLog?.submissionType === 'daily_progress') {
        const dist = Number(approvedLog.distanceMeters) || 0;
        this.ui.showToast(`Progres Harian [${logId}] Disetujui (+${dist.toLocaleString('id-ID')} m)! Status SPK tetap Berjalan.`, 'success');
      } else {
        this.ui.showToast(`Laporan ${logId} Disetujui! Segmen jalan & SPK tervalidasi tuntas 100%.`, 'success');
      }
      this.applyFiltersAndRefresh();

      // Auto-refresh task detail drawer if currently viewing this SPK
      if (approvedLog?.taskId) {
        await this.refreshOpenTaskDrawerIfMatches(approvedLog.taskId);
      }
    } catch (err) {
      console.error("Gagal menyetujui log:", err);
      this.ui.showToast(`Gagal menyetujui laporan: ${err.message}`, 'error');
    }
  }

  async handleRejectLog(logId) {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Verifikasi QA/QC hanya dapat dilakukan oleh Admin dan Super Admin!', 'error');
      return;
    }
    const reason = await this.ui.showPromptModal({
      title: 'Tolak Berkas Laporan Lapangan',
      message: `Masukkan alasan atau catatan perbaikan untuk berkas laporan [${logId}]. Informasi ini akan dicatat dalam jejak audit QA/QC dan diteruskan ke regu pelaksana:`,
      defaultValue: 'Foto hasil pengerjaan buram / elevasi rumput belum seragam',
      confirmText: '⛔ Tolak Laporan',
      confirmColor: '#ef4444',
      placeholder: 'Tuliskan catatan teknis perbaikan...'
    });

    if (reason) {
      try {
        const targetLog = (this.activeLogs || []).find(l => String(l.id) === String(logId));
        const verifierName = this.currentUser?.name ? `${this.currentUser.name} (${this.currentUser.roleLabel || 'Verifikator'})` : 'Admin Pusat Kendali';
        const rejectedLog = await api.rejectWorkLog(logId, reason, verifierName);
        if (Array.isArray(this.activeLogs)) {
          const lIdx = this.activeLogs.findIndex(l => l && l.id === logId);
          if (lIdx !== -1) {
            this.activeLogs[lIdx] = { ...this.activeLogs[lIdx], ...(rejectedLog || { status: 'rejected' }) };
          }
        }
        this.ui.showToast(`Laporan ${logId} Ditolak untuk revisi regu.`, 'warning');
        this.applyFiltersAndRefresh();
        if (targetLog?.taskId) {
          await this.refreshOpenTaskDrawerIfMatches(targetLog.taskId);
        }
      } catch (err) {
        console.error("Gagal menolak log:", err);
        this.ui.showToast(`Gagal menolak laporan: ${err.message}`, 'error');
      }
    }
  }

  async openEditWorkLogModal(logId) {
    if (!logId) return;
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Hanya Admin / Super Admin yang berhak mengedit data jurnal log kerja!', 'error');
      return;
    }

    const log = (this.activeLogs || []).find(l => String(l.id) === String(logId)) || ((await api.getWorkLogs()) || []).find(l => String(l.id) === String(logId));
    if (!log) {
      this.ui.showToast(`Data log [${logId}] tidak ditemukan!`, 'error');
      return;
    }

    const segments = this.activeSegments || (await api.getSegments()) || [];
    const teams = this.activeTeams || (await api.getTeams()) || [];
    const tasks = this.activeTasks || (await api.getTasks()) || [];

    this.ui.openEditWorkLogModal(log, segments, teams, tasks);
  }

  async handleUpdateWorkLogSubmit(event) {
    if (event) event.preventDefault();
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Hanya Admin / Super Admin yang berhak memperbarui data log kerja!', 'error');
      return;
    }

    const logId = document.getElementById('edit-worklog-id')?.value;
    if (!logId) {
      this.ui.showToast('ID Log tidak valid!', 'error');
      return;
    }

    const submitBtn = document.getElementById('btn-submit-worklog-edit');
    const origBtnHtml = submitBtn ? submitBtn.innerHTML : '';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span>⏳</span> Menyimpan Perubahan...';
    }

    try {
      const segmentSelect = document.getElementById('edit-worklog-segment');
      const taskSelect = document.getElementById('edit-worklog-task');
      const teamSelect = document.getElementById('edit-worklog-team');
      const supervisorInput = document.getElementById('edit-worklog-supervisor');
      const categorySelect = document.getElementById('edit-worklog-category');
      const distanceInput = document.getElementById('edit-worklog-distance');
      const submissionTypeSelect = document.getElementById('edit-worklog-submission-type');
      const statusSelect = document.getElementById('edit-worklog-status');
      const timestampInput = document.getElementById('edit-worklog-timestamp');
      const staInput = document.getElementById('edit-worklog-sta');
      const geofenceSelect = document.getElementById('edit-worklog-geofence');
      const remarksInput = document.getElementById('edit-worklog-remarks');
      const approvalNotesInput = document.getElementById('edit-worklog-approval-notes');

      const selectedSegmentId = segmentSelect?.value;
      const selectedSegmentName = segmentSelect?.selectedOptions[0]?.getAttribute('data-name') || selectedSegmentId;
      const selectedTeamName = teamSelect?.value;
      const selectedTeamId = teamSelect?.selectedOptions[0]?.getAttribute('data-team-id') || '';

      const distanceMeters = Number(distanceInput?.value) || 0;
      if (distanceMeters <= 0) {
        this.ui.showToast('Panjang/Jarak realisasi fisik harus lebih besar dari 0 meter!', 'warning');
        if (submitBtn) { submitBtn.disabled = false; submitBtn.innerHTML = origBtnHtml; }
        return;
      }

      const photos = Array.isArray(this.ui.editingWorkLogPhotos) ? [...this.ui.editingWorkLogPhotos] : [];

      const updates = {
        segmentId: selectedSegmentId,
        segmentName: selectedSegmentName,
        taskId: taskSelect?.value || null,
        teamId: selectedTeamId,
        teamName: selectedTeamName,
        supervisor: supervisorInput?.value?.trim() || selectedTeamName,
        category: categorySelect?.value || 'Potong Rumput',
        distanceMeters: distanceMeters,
        submissionType: submissionTypeSelect?.value || 'daily_progress',
        status: statusSelect?.value || 'pending_approval',
        timestamp: timestampInput?.value?.trim() || new Date().toISOString().replace('T', ' ').slice(0, 19),
        staClaim: staInput?.value?.trim() || null,
        geofenceValid: geofenceSelect?.value === 'true',
        remarks: remarksInput?.value?.trim() || 'Laporan hasil pengerjaan pemeliharaan di lapangan.',
        approvalNotes: approvalNotesInput?.value?.trim() || null,
        photos: photos
      };

      const result = await api.updateWorkLog(logId, updates);
      if (result) {
        if (Array.isArray(this.activeLogs)) {
          const lIdx = this.activeLogs.findIndex(l => l && l.id === logId);
          if (lIdx !== -1) {
            this.activeLogs[lIdx] = { ...this.activeLogs[lIdx], ...result };
          }
        }
        this.ui.closeModal('modal-worklog-edit');
        this.ui.showToast(`Jurnal Log [${logId}] berhasil diperbarui!`, 'success');
        this.applyFiltersAndRefresh();

        if (updates.taskId) {
          await this.refreshOpenTaskDrawerIfMatches(updates.taskId);
        }
      }
    } catch (err) {
      console.error('[App] handleUpdateWorkLogSubmit error:', err);
      this.ui.showToast(`Gagal memperbarui log: ${err.message}`, 'error');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = origBtnHtml;
      }
    }
  }

  addPhotoToEditedWorkLog() {
    const input = document.getElementById('edit-worklog-new-photo-url');
    if (!input) return;
    const url = input.value.trim();
    if (!url) {
      this.ui.showToast('Masukkan tautan URL foto terlebih dahulu!', 'warning');
      return;
    }
    if (!this.ui.editingWorkLogPhotos) this.ui.editingWorkLogPhotos = [];
    this.ui.editingWorkLogPhotos.push(url);
    input.value = '';
    this.ui.renderEditingWorkLogPhotos();
    this.ui.showToast('Foto berhasil ditambahkan ke pratinjau!', 'info');
  }

  handleUploadPhotoToEditedWorkLog(event) {
    const file = event.target?.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      this.ui.showToast('Berkas harus berupa gambar (PNG/JPG)!', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target.result;
      if (!this.ui.editingWorkLogPhotos) this.ui.editingWorkLogPhotos = [];
      this.ui.editingWorkLogPhotos.push(dataUrl);
      this.ui.renderEditingWorkLogPhotos();
      this.ui.showToast('Foto lokal berhasil dimuat!', 'success');
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  }

  removePhotoFromEditedWorkLog(index) {
    if (!this.ui.editingWorkLogPhotos) return;
    if (index >= 0 && index < this.ui.editingWorkLogPhotos.length) {
      this.ui.editingWorkLogPhotos.splice(index, 1);
      this.ui.renderEditingWorkLogPhotos();
    }
  }

  async handleDeleteWorkLog(logId) {
    if (!logId) return;

    // Proteksi RBAC: Khusus Super Admin
    if (this.currentUser && this.currentUser.role !== 'super_admin') {
      this.ui.showToast('Akses Ditolak: Fitur hapus log kerja hanya dapat diakses oleh Super Admin!', 'error');
      return;
    }

    const log = (this.activeLogs || []).find(l => String(l.id) === String(logId)) || { id: logId };
    const distText = log.distanceMeters ? ` (+${(Number(log.distanceMeters) || 0).toLocaleString('id-ID')} m)` : '';
    const segText = log.segmentName || log.segmentId ? ` ruas ${log.segmentName || log.segmentId}` : '';

    const confirmed = await this.ui.showConfirmModal({
      title: 'Hapus Berkas Log Kerja',
      message: `Apakah Anda yakin ingin menghapus berkas log [${logId}]${distText}${segText} secara permanen? Akumulasi meter progres penugasan terkait akan dikoreksi otomatis. Tindakan ini hanya dapat dilakukan oleh Super Admin.`,
      confirmText: '🗑️ Hapus Berkas Log',
      confirmColor: '#ef4444',
      icon: '🗑️'
    });

    if (confirmed) {
      try {
        await api.deleteWorkLog(logId);
        this.activeLogs = (this.activeLogs || []).filter(l => String(l.id) !== String(logId));
        this.ui.showToast(`Berkas log [${logId}] berhasil dihapus permanen.`, 'success');
        this.ui.closeModal('modal-log-detail');
        this.applyFiltersAndRefresh();

        if (log.taskId) {
          await this.refreshOpenTaskDrawerIfMatches(log.taskId);
        }
      } catch (err) {
        console.error("Gagal menghapus berkas log:", err);
        this.ui.showToast(`Gagal menghapus berkas log: ${err.message}`, 'error');
      }
    }
  }

  async handleDeleteSegment(segId) {
    if (this.currentUser && this.currentUser.role !== 'super_admin') {
      this.ui.showToast('Akses Ditolak: Fitur hapus ruas jalan hanya dapat dilakukan oleh Super Admin!', 'error');
      return;
    }
    const confirmed = await this.ui.showConfirmModal({
      title: 'Hapus Ruas Segmen Jalan',
      message: `Apakah Anda yakin ingin menghapus segmen [${segId}] dari Master Road Database? Seluruh riwayat penugasan dan pelaporan terkait segmen ini akan ikut dihapus permanen.`,
      confirmText: 'Hapus Segmen',
      confirmColor: '#ef4444',
      icon: '🗑️'
    });
    if (confirmed) {
      try {
        await api.deleteSegment(segId);
        this.activeSegments = (this.activeSegments || []).filter(s => String(s.id) !== String(segId));
        this.ui.showToast(`Segmen [${segId}] berhasil dihapus permanen.`, 'success');
        this.applyFiltersAndRefresh();
      } catch (err) {
        console.error("Gagal menghapus segmen:", err);
        this.ui.showToast(`Gagal menghapus segmen: ${err.message}`, 'error');
      }
    }
  }

  // Enterprise Live Simulation: Generates automated crew activity
  async handleSimulateLiveProgress() {
    const pendingSeg = this.activeSegments.find(s => s.status === 'pending');
    if (pendingSeg) {
      const activeTeam = (this.activeTeams && this.activeTeams.length > 0) ? this.activeTeams[0] : null;
      const teamId = activeTeam ? activeTeam.id : "TEAM-001";
      const teamName = activeTeam ? `${activeTeam.name} (${activeTeam.supervisor || 'Mandor'})` : "Regu Alpha (Budi S.)";

      await api.createTask({
        segmentId: pendingSeg.id,
        teamId: teamId,
        teamName: teamName,
        category: pendingSeg.category || "Potong Rumput",
        targetLengthMeter: pendingSeg.lengthMeter || 1000,
        deadline: new Date(Date.now() + 3600000 * 4).toISOString().replace('T', ' ').slice(0, 16),
        notes: "Simulasi penerbitan penugasan SPK otomatis"
      });
      this.ui.showToast(`[Simulasi] Menerbitkan penugasan untuk ${pendingSeg.name}`, 'info');
      await this.refreshData();
    } else {
      const inProgSeg = this.activeSegments.find(s => s.status === 'in_progress');
      if (inProgSeg) {
        const activeTeam = (this.activeTeams && this.activeTeams.length > 0) ? (this.activeTeams[1] || this.activeTeams[0]) : null;
        const teamId = activeTeam ? activeTeam.id : "TEAM-002";
        const teamName = inProgSeg.assignedTo || (activeTeam ? activeTeam.name : "Regu Beta");
        const coord = (inProgSeg.coordinates && inProgSeg.coordinates.length > 0)
          ? inProgSeg.coordinates[0]
          : [-3.6950, 128.1810];

        await api.submitWorkLog({
          segmentId: inProgSeg.id,
          segmentName: inProgSeg.name,
          teamId: teamId,
          teamName: teamName,
          category: inProgSeg.category || "Bersih Lumut",
          distanceMeters: inProgSeg.lengthMeter || 1000,
          gpsLat: coord[0],
          gpsLng: coord[1],
          geofenceValid: true,
          remarks: "Pengerjaan selesai tuntas melalui simulasi armada",
          beforePhoto: inProgSeg.beforePhoto || '',
          afterPhoto: `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300'><rect width='400' height='300' fill='%23132e22'/><text x='20' y='50' fill='%234ade80' font-size='16'>Dokumentasi Selesai Simulasi</text></svg>`,
          photos: [inProgSeg.beforePhoto, `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300'><rect width='400' height='300' fill='%23132e22'/><text x='20' y='50' fill='%234ade80' font-size='16'>Dokumentasi Selesai Simulasi</text></svg>`].filter(Boolean),
          documentationPhotos: [inProgSeg.beforePhoto, `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300'><rect width='400' height='300' fill='%23132e22'/><text x='20' y='50' fill='%234ade80' font-size='16'>Dokumentasi Selesai Simulasi</text></svg>`].filter(Boolean)
        });
        this.ui.showToast(`[Simulasi] Laporan baru masuk dari ${inProgSeg.name}`, 'success');
        await this.refreshData();
      } else {
        this.ui.showToast("Semua segmen sudah tuntas dikerjakan!", "info");
      }
    }
  }

  focusSegmentOnMap(segmentId) {
    this.switchView('gis');
    setTimeout(() => {
      if (this.map) {
        this.map.focusSegment(segmentId);
      }
    }, 180);
  }

  // Slide-out Road Detail Inspector Panel (Click-Locked)
  async openSegmentModal(segmentId, isLocked = true) {
    const seg = await api.getSegmentById(segmentId);
    if (!seg) return;

    await this.ui.openRoadDetailSidePanel(seg, isLocked);
  }

  // Hover Preview (> 2 seconds hover)
  async openSegmentHoverPreview(segmentId) {
    const seg = await api.getSegmentById(segmentId);
    if (!seg) return;

    await this.ui.openRoadDetailSidePanel(seg, false);
  }

  toggleWorklogsFilterFlyout(forceState = null) {
    const flyout = document.getElementById('worklogs-filter-flyout');
    const triggerBtn = document.getElementById('btn-toggle-worklogs-filter');
    if (!flyout) return;

    const shouldOpen = forceState !== null ? forceState : (flyout.style.display !== 'flex');
    flyout.style.display = shouldOpen ? 'flex' : 'none';
    if (triggerBtn) triggerBtn.classList.toggle('active', shouldOpen);

    if (shouldOpen) {
      setTimeout(() => {
        const inp = document.getElementById('worklogs-search-input');
        if (inp) inp.focus();
      }, 50);
    }
  }

  setWorklogsFilter(key, val) {
    this.worklogsFilter[key] = val;
    this.pagination.worklogs.page = 1; // Reset to page 1 on filter
    // If setting specific filter, clear preset unless preset was clicked
    if (key !== 'preset' && key !== 'keyword' && this.worklogsFilter.preset !== 'all') {
      this.worklogsFilter.preset = 'all';
    }
    const { filteredSegments } = this.filterEngine.apply(this.activeSegments, this.activeLogs);
    this.ui.renderMasterWorkLogsView(this.activeLogs, filteredSegments, this.activeTeams, this.worklogsFilter, this.pagination.worklogs, this.tableState.worklogs);
  }

  removeWorklogsFilter(key) {
    this.pagination.worklogs.page = 1;
    if (key === 'date') {
      this.worklogsFilter.dateStart = '';
      this.worklogsFilter.dateEnd = '';
      const ds = document.getElementById('worklogs-filter-date-start');
      const de = document.getElementById('worklogs-filter-date-end');
      if (ds) ds.value = '';
      if (de) de.value = '';
    } else if (key === 'keyword') {
      this.worklogsFilter.keyword = '';
      const inp = document.getElementById('worklogs-search-input');
      if (inp) inp.value = '';
    } else if (key === 'preset') {
      this.worklogsFilter.preset = 'all';
    } else {
      this.worklogsFilter[key] = 'all';
      const el = document.getElementById(`worklogs-filter-${key}`);
      if (el) el.value = 'all';
    }
    const { filteredSegments } = this.filterEngine.apply(this.activeSegments, this.activeLogs);
    this.ui.renderMasterWorkLogsView(this.activeLogs, filteredSegments, this.activeTeams, this.worklogsFilter, this.pagination.worklogs, this.tableState.worklogs);
  }

  resetWorklogsFilters() {
    this.pagination.worklogs.page = 1;
    this.worklogsFilter = {
      keyword: '',
      team: 'all',
      status: 'all',
      category: 'all',
      geofence: 'all',
      dateStart: '',
      dateEnd: '',
      preset: 'all'
    };

    // Reset form inputs
    const ids = ['worklogs-search-input', 'worklogs-filter-team', 'worklogs-filter-status', 'worklogs-filter-category', 'worklogs-filter-geofence', 'worklogs-filter-date-start', 'worklogs-filter-date-end'];
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        if (el.tagName === 'SELECT') el.value = 'all';
        else el.value = '';
      }
    });

    const { filteredSegments } = this.filterEngine.apply(this.activeSegments, this.activeLogs);
    this.ui.renderMasterWorkLogsView(this.activeLogs, filteredSegments, this.activeTeams, this.worklogsFilter, this.pagination.worklogs, this.tableState.worklogs);
    this.ui.showToast('Semua filter log kerja direset', 'info');
  }

  handleWorklogsSearch(keyword) {
    this.setWorklogsFilter('keyword', keyword);
  }

  clearWorklogsSearch() {
    this.removeWorklogsFilter('keyword');
  }

  // =========================================================================
  // MEJA VERIFIKASI QA/QC ADVANCE FILTER HANDLERS
  // =========================================================================
  toggleApprovalFilterFlyout(forceState = null) {
    const flyout = document.getElementById('approval-filter-flyout');
    const triggerBtn = document.getElementById('btn-toggle-approval-filter');
    if (!flyout) return;

    const shouldOpen = forceState !== null ? forceState : (flyout.style.display !== 'flex');
    flyout.style.display = shouldOpen ? 'flex' : 'none';
    if (triggerBtn) triggerBtn.classList.toggle('active', shouldOpen);

    if (shouldOpen) {
      setTimeout(() => {
        const inp = document.getElementById('approval-search-input');
        if (inp) inp.focus();
      }, 50);
    }
  }

  resetApprovalFilters() {
    this.approvalFilter = {
      keyword: '',
      preset: 'pending'
    };
    this.pagination.approval.page = 1;
    const inp = document.getElementById('approval-search-input');
    if (inp) inp.value = '';
    const clr = document.getElementById('btn-clear-approval-search');
    if (clr) clr.style.display = 'none';
    this.ui.renderApprovalDesk(this.activeLogs, this.pagination.approval, this.approvalFilter);
    this.toggleApprovalFilterFlyout(false);
    this.ui.showToast('Filter Meja QA/QC direset ke antrean Menunggu', 'info');
  }

  removeApprovalFilter(key) {
    if (key === 'keyword') {
      this.clearApprovalSearch();
    } else if (key === 'preset') {
      this.setApprovalPreset('pending');
    }
  }

  // =========================================================================
  // KANBAN ADVANCE FILTER HANDLERS
  // =========================================================================
  toggleKanbanFilterFlyout(forceState = null) {
    const flyout = document.getElementById('kanban-filter-flyout');
    const triggerBtn = document.getElementById('btn-toggle-kanban-filter');
    if (!flyout) return;
    const shouldOpen = forceState !== null ? forceState : (flyout.style.display !== 'flex');
    flyout.style.display = shouldOpen ? 'flex' : 'none';
    if (triggerBtn) triggerBtn.classList.toggle('active', shouldOpen);
    if (shouldOpen) {
      setTimeout(() => {
        const inp = document.getElementById('kanban-filter-search');
        if (inp) inp.focus();
      }, 60);
    }
  }

  setKanbanFilter(key, val) {
    this.kanbanFilter[key] = val;
    if (key !== 'preset' && key !== 'keyword' && this.kanbanFilter.preset !== 'all') {
      this.kanbanFilter.preset = 'all';
    }
    this.ui.renderKanbanBoard(this.activeTasks, (task) => this.openTaskDetailModal(task.id), this.kanbanFilter);
  }

  setKanbanPreset(preset) {
    this.kanbanFilter.preset = preset;
    this.kanbanFilter.urgency = (preset === 'all') ? 'all' : preset;
    const sel = document.getElementById('kanban-filter-urgency');
    if (sel) sel.value = this.kanbanFilter.urgency;
    this.ui.renderKanbanBoard(this.activeTasks, (task) => this.openTaskDetailModal(task.id), this.kanbanFilter);
  }

  scrollKanbanCol(colKey) {
    if (this.ui && typeof this.ui.scrollKanbanCol === 'function') {
      this.ui.scrollKanbanCol(colKey);
    }
  }

  removeKanbanFilterChip(key) {
    if (key === 'keyword') {
      this.kanbanFilter.keyword = '';
      const inp = document.getElementById('kanban-filter-search');
      if (inp) inp.value = '';
      const clearBtn = document.getElementById('btn-clear-kanban-search');
      if (clearBtn) clearBtn.style.display = 'none';
    } else if (key === 'dateStart' || key === 'dateEnd') {
      this.kanbanFilter[key] = '';
      const el = document.getElementById(`kanban-filter-${key === 'dateStart' ? 'date-start' : 'date-end'}`);
      if (el) el.value = '';
    } else if (key === 'urgency') {
      this.kanbanFilter.urgency = 'all';
      this.kanbanFilter.preset = 'all';
      const el = document.getElementById('kanban-filter-urgency');
      if (el) el.value = 'all';
    } else if (key === 'taskType') {
      this.kanbanFilter.taskType = 'all';
      const el = document.getElementById('kanban-filter-source');
      if (el) el.value = 'all';
    } else {
      this.kanbanFilter[key] = 'all';
      const el = document.getElementById(`kanban-filter-${key}`);
      if (el) el.value = 'all';
    }
    this.ui.renderKanbanBoard(this.activeTasks, (task) => this.openTaskDetailModal(task.id), this.kanbanFilter);
  }

  resetKanbanFilters() {
    this.kanbanFilter = {
      keyword: '',
      urgency: 'all',
      team: 'all',
      taskType: 'all',
      dateStart: '',
      dateEnd: '',
      preset: 'all'
    };

    const ids = ['kanban-filter-search', 'kanban-filter-urgency', 'kanban-filter-team', 'kanban-filter-source', 'kanban-filter-date-start', 'kanban-filter-date-end'];
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        if (el.tagName === 'SELECT') el.value = 'all';
        else el.value = '';
      }
    });
    const clearBtn = document.getElementById('btn-clear-kanban-search');
    if (clearBtn) clearBtn.style.display = 'none';

    this.ui.renderKanbanBoard(this.activeTasks, (task) => this.openTaskDetailModal(task.id), this.kanbanFilter);
    this.ui.showToast('Semua filter papan Kanban direset', 'info');
  }

  // =========================================================================
  // FLEET & CREW ADVANCE FILTER HANDLERS
  // =========================================================================
  toggleFleetFilterFlyout(forceState = null) {
    const flyout = document.getElementById('fleet-filter-flyout');
    const triggerBtn = document.getElementById('btn-toggle-fleet-filter');
    if (!flyout) return;
    const shouldOpen = forceState !== null ? forceState : (flyout.style.display !== 'flex');
    flyout.style.display = shouldOpen ? 'flex' : 'none';
    if (triggerBtn) triggerBtn.classList.toggle('active', shouldOpen);
    if (shouldOpen) {
      setTimeout(() => {
        const inp = document.getElementById('fleet-filter-search');
        if (inp) inp.focus();
      }, 60);
    }
  }

  setFleetFilter(key, val) {
    this.fleetFilter[key] = val;
    if (key !== 'preset' && key !== 'keyword' && this.fleetFilter.preset !== 'all') {
      this.fleetFilter.preset = 'all';
    }
    const { filteredSegments, filteredLogs } = this.filterEngine.apply(this.activeSegments, this.activeLogs);
    this.ui.renderFleetHub(this.activeTeams, filteredSegments, filteredLogs, this.fleetFilter, this.activeTasks);
  }

  setFleetPreset(preset) {
    this.fleetFilter.preset = preset;
    this.fleetFilter.status = (preset === 'all') ? 'all' : preset;
    const sel = document.getElementById('fleet-filter-status');
    if (sel) sel.value = this.fleetFilter.status;
    const { filteredSegments, filteredLogs } = this.filterEngine.apply(this.activeSegments, this.activeLogs);
    this.ui.renderFleetHub(this.activeTeams, filteredSegments, filteredLogs, this.fleetFilter, this.activeTasks);
  }

  removeFleetFilterChip(key) {
    if (key === 'keyword') {
      this.fleetFilter.keyword = '';
      const inp = document.getElementById('fleet-filter-search');
      if (inp) inp.value = '';
      const clearBtn = document.getElementById('btn-clear-fleet-search');
      if (clearBtn) clearBtn.style.display = 'none';
    } else if (key === 'status') {
      this.fleetFilter.status = 'all';
      this.fleetFilter.preset = 'all';
      const el = document.getElementById('fleet-filter-status');
      if (el) el.value = 'all';
    } else if (key === 'minMembers') {
      this.fleetFilter.minMembers = 'all';
      const el = document.getElementById('fleet-filter-members');
      if (el) el.value = 'all';
    } else if (key === 'minEfficiency') {
      this.fleetFilter.minEfficiency = 'all';
      const el = document.getElementById('fleet-filter-efficiency');
      if (el) el.value = 'all';
    } else {
      this.fleetFilter[key] = 'all';
    }
    const { filteredSegments, filteredLogs } = this.filterEngine.apply(this.activeSegments, this.activeLogs);
    this.ui.renderFleetHub(this.activeTeams, filteredSegments, filteredLogs, this.fleetFilter, this.activeTasks);
  }

  resetFleetFilters() {
    this.fleetFilter = {
      keyword: '',
      status: 'all',
      minMembers: 'all',
      minEfficiency: 'all',
      preset: 'all'
    };

    const ids = ['fleet-filter-search', 'fleet-filter-status', 'fleet-filter-members', 'fleet-filter-efficiency'];
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        if (el.tagName === 'SELECT') el.value = 'all';
        else el.value = '';
      }
    });
    const clearBtn = document.getElementById('btn-clear-fleet-search');
    if (clearBtn) clearBtn.style.display = 'none';

    const { filteredSegments, filteredLogs } = this.filterEngine.apply(this.activeSegments, this.activeLogs);
    this.ui.renderFleetHub(this.activeTeams, filteredSegments, filteredLogs, this.fleetFilter, this.activeTasks);
    this.ui.showToast('Semua filter manajemen regu direset', 'info');
  }

  resetCyclesFilters() {
    this.cyclesFilterKeyword = '';
    this.cyclesStatusFilter = 'all';
    this.cyclesRoadTypeFilter = 'all';
    this.cyclesSortMode = 'oldest';
    if (this.pagination?.cycles) this.pagination.cycles.page = 1;

    const input = document.getElementById('cycles-search-input');
    if (input) input.value = '';
    const selRoad = document.getElementById('cycles-roadtype-select') || document.getElementById('cycles-road-type-select');
    if (selRoad) selRoad.value = 'all';
    const selSort = document.getElementById('cycles-sort-select');
    if (selSort) selSort.value = 'oldest';
    const clearBtn = document.getElementById('btn-clear-cycles-search');
    if (clearBtn) clearBtn.style.display = 'none';

    this.applyFiltersAndRefresh();
    this.ui.showToast('Semua filter siklus koridor direset', 'info');
  }

  showSldSliceInfo(segId, segName, startM, endM, days, label, teamName) {
    const team = teamName && teamName !== '-' ? ` • Tim: ${teamName}` : '';
    this.ui.showToast(`Ruas ${segName} [STA ${startM}m–${endM}m]: ${days} Hari (${label})${team}`, 'info');
  }

  setCyclesStatusFilter(status) {
    this.cyclesStatusFilter = status;
    this.pagination.cycles.page = 1;
    this.applyFiltersAndRefresh();
  }

  async openSettingsModal() {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Pengaturan Sistem hanya dapat dibuka oleh Administrator!', 'error');
      return;
    }
    if (!this.activeSettings) {
      this.activeSettings = await api.getSettings();
    }
    this.ui.openSettingsModal(this.activeSettings, this.activeSegments, this.activeTeams, this.activeLogs);
  }

  applyCyclesPreset(preset) {
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val;
    };

    let name = 'Standar Kota (30 Hari)';
    if (preset === 'standard') {
      setVal('setting-fresh-days', 15);
      setVal('setting-growth-days', 20);
      setVal('setting-warning-days', 25);
      setVal('setting-cycle-days', 30);
      name = 'Standar Kota (30 Hari)';
    } else if (preset === 'rainy') {
      setVal('setting-fresh-days', 3);
      setVal('setting-growth-days', 6);
      setVal('setting-warning-days', 9);
      setVal('setting-cycle-days', 10);
      name = 'Musim Hujan (10 Hari)';
    } else if (preset === 'dry') {
      setVal('setting-fresh-days', 7);
      setVal('setting-growth-days', 14);
      setVal('setting-warning-days', 19);
      setVal('setting-cycle-days', 21);
      name = 'Musim Kemarau (21 Hari)';
    } else if (preset === 'protocol') {
      setVal('setting-fresh-days', 2);
      setVal('setting-growth-days', 4);
      setVal('setting-warning-days', 6);
      setVal('setting-cycle-days', 7);
      name = 'Jalur Protokol (7 Hari)';
    }

    document.querySelectorAll('.btn-cycles-preset').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-preset') === preset);
    });

    this.ui.updateSettingsPreview();
    this.ui.showToast(`Preset siklus diterapkan: ${name}`, 'info');
  }

  applyColorTheme(theme) {
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val;
    };

    let name = 'Emerald & Amber (Resmi)';
    if (theme === 'emerald') {
      setVal('setting-color-fresh', '#10b981');
      setVal('setting-color-growth', '#eab308');
      setVal('setting-color-warning', '#f97316');
      setVal('setting-color-overdue', '#ef4444');
      setVal('setting-color-hotspot', '#ec4899');
      setVal('setting-color-custom-spatial', '#a855f7');
      name = 'Emerald & Amber (Resmi Bina Marga)';
    } else if (theme === 'neon') {
      setVal('setting-color-fresh', '#00f5d4');
      setVal('setting-color-growth', '#fee440');
      setVal('setting-color-warning', '#ff006e');
      setVal('setting-color-overdue', '#f72585');
      setVal('setting-color-hotspot', '#7209b7');
      setVal('setting-color-custom-spatial', '#818cf8');
      name = 'Cyberpunk Neon GIS';
    } else if (theme === 'contrast') {
      setVal('setting-color-fresh', '#22c55e');
      setVal('setting-color-growth', '#facc15');
      setVal('setting-color-warning', '#fb923c');
      setVal('setting-color-overdue', '#dc2626');
      setVal('setting-color-hotspot', '#e11d48');
      setVal('setting-color-custom-spatial', '#7c3aed');
      name = 'High Contrast Accessible';
    }

    document.querySelectorAll('.btn-theme-preset').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-theme') === theme);
    });

    this.ui.updateSettingsPreview();
    this.ui.showToast(`Tema warna diterapkan: ${name}`, 'info');
  }

  toggleCyclesFullscreen() {
    const sidebar = document.getElementById('enterprise-sidebar');
    if (sidebar) {
      sidebar.classList.toggle('collapsed');
      const isCollapsed = sidebar.classList.contains('collapsed');
      const btn = document.getElementById('btn-toggle-cycles-fullscreen');
      if (btn) {
        btn.innerHTML = isCollapsed ? '🗗 Kembalikan Ukuran' : '⛶ Lebarkan Viewport';
      }
      this.ui.showToast(isCollapsed ? '⛶ Viewport Siklus Diperlebar Penuh' : '🗗 Tampilan Viewport Normal', 'info');
    }
  }

  handleAuditSearch(keyword) {
    this.auditFilter.keyword = (keyword || '').trim().toLowerCase();
    this.pagination.audit.page = 1;
    this.ui.renderAuditTrail(this.auditLogs, this.pagination.audit, this.auditFilter);
    const ws = document.querySelector('.audit-workspace');
    if (ws) ws.scrollTop = 0;
  }

  handleAuditRoleFilter(role) {
    this.auditFilter.role = role || 'all';
    this.pagination.audit.page = 1;

    document.querySelectorAll('.audit-role-pill').forEach(btn => {
      if (btn.getAttribute('data-role') === role) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    this.ui.renderAuditTrail(this.auditLogs, this.pagination.audit, this.auditFilter);
    const ws = document.querySelector('.audit-workspace');
    if (ws) ws.scrollTop = 0;
  }

  handleAuditCategoryFilter(cat) {
    this.auditFilter.category = cat || 'all';
    this.pagination.audit.page = 1;
    this.ui.renderAuditTrail(this.auditLogs, this.pagination.audit, this.auditFilter);
    const ws = document.querySelector('.audit-workspace');
    if (ws) ws.scrollTop = 0;
  }

  resetAuditFilters() {
    this.auditFilter = { keyword: '', role: 'all', category: 'all' };
    this.pagination.audit.page = 1;

    const input = document.getElementById('audit-search-input');
    if (input) input.value = '';

    const btnClear = document.getElementById('btn-clear-audit-search');
    if (btnClear) btnClear.style.display = 'none';

    const catSelect = document.getElementById('audit-category-select');
    if (catSelect) catSelect.value = 'all';

    document.querySelectorAll('.audit-role-pill').forEach(btn => {
      if (btn.getAttribute('data-role') === 'all') {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    this.ui.renderAuditTrail(this.auditLogs, this.pagination.audit, this.auditFilter);
    this.ui.showToast('Filter jejak audit telah direset ke default.', 'info');

    const ws = document.querySelector('.audit-workspace');
    if (ws) ws.scrollTop = 0;
  }


  getFilteredAuditLogs() {
    let raw = this.auditLogs;
    if (!Array.isArray(raw) || raw.length === 0) {
      if (typeof window !== 'undefined' && Array.isArray(window.DEFAULT_AUDIT_LOGS) && window.DEFAULT_AUDIT_LOGS.length > 0) {
        raw = [...window.DEFAULT_AUDIT_LOGS];
      } else {
        raw = [];
      }
    }
    const filter = this.auditFilter || { keyword: '', role: 'all', category: 'all' };
    let filtered = [...raw];

    if (filter.keyword) {
      const kw = filter.keyword.toLowerCase();
      filtered = filtered.filter(l =>
        (l.id && l.id.toLowerCase().includes(kw)) ||
        (l.action && l.action.toLowerCase().includes(kw)) ||
        (l.details && l.details.toLowerCase().includes(kw)) ||
        (l.actorName && l.actorName.toLowerCase().includes(kw)) ||
        (l.username && l.username.toLowerCase().includes(kw)) ||
        (l.operator && l.operator.toLowerCase().includes(kw))
      );
    }

    if (filter.role && filter.role !== 'all') {
      filtered = filtered.filter(l => {
        if (filter.role === 'super_admin') return l.userRole === 'super_admin' || (l.operator && l.operator.toLowerCase().includes('super'));
        if (filter.role === 'admin') return l.userRole === 'admin' || (l.operator && (l.operator.toLowerCase().includes('admin operasional') || l.operator.toLowerCase().includes('dispatcher')));
        if (filter.role === 'field') return l.userRole === 'pengawas' || (l.operator && (l.operator.toLowerCase().includes('mandor') || l.operator.toLowerCase().includes('lapangan')));
        if (filter.role === 'system') return l.userRole === 'system' || (l.operator && (l.operator.toLowerCase().includes('system') || l.operator.toLowerCase().includes('mesin') || l.operator.toLowerCase().includes('otomatis')));
        return true;
      });
    }

    if (filter.category && filter.category !== 'all') {
      filtered = filtered.filter(l => (l.category || 'OPERASIONAL') === filter.category);
    }

    return filtered;
  }

  async exportAuditLedger(format = 'csv') {
    let list = this.getFilteredAuditLogs();
    if (!list || list.length === 0) {
      if (Array.isArray(this.auditLogs) && this.auditLogs.length > 0) {
        list = [...this.auditLogs];
      } else if (typeof window !== 'undefined' && Array.isArray(window.DEFAULT_AUDIT_LOGS) && window.DEFAULT_AUDIT_LOGS.length > 0) {
        list = [...window.DEFAULT_AUDIT_LOGS];
      }
    }

    if (!list || list.length === 0) {
      this.ui.showToast('Tidak ada data jejak audit untuk diekspor.', 'warning');
      return;
    }

    // Sort chronologically descending (newest first)
    list = [...list].sort((a, b) => (b.id || '').localeCompare(a.id || '', undefined, { numeric: true }));

    const now = new Date();
    const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const dateFormatted = now.toLocaleDateString('id-ID', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    }) + ' WIT';

    const actorName = this.currentUser?.name || 'Administrator Sistem Berem';
    const roleLabel = this.currentUser?.roleLabel || 'Super Admin DLHP';

    const sanitizeHtml = (str) => String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    if (format === 'json') {
      const exportPayload = {
        title: "Buku Besar Jejak Audit & Forensik Data Berem",
        agency: "Dinas Lingkungan Hidup dan Persampahan (DLHP) Kota Ambon",
        exportedAt: now.toISOString(),
        exportedBy: {
          name: actorName,
          role: roleLabel,
          username: this.currentUser?.username || 'admin'
        },
        integrityAlgorithm: "SHA-256 (NIST FIPS 180-4)",
        recordCount: list.length,
        records: list
      };
      const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const downloadAnchor = document.createElement('a');
      downloadAnchor.href = url;
      downloadAnchor.download = `berem_audit_ledger_${timestamp}.json`;
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      document.body.removeChild(downloadAnchor);
      URL.revokeObjectURL(url);
      this.ui.showToast(`Buku besar audit diekspor (${list.length} entri JSON)!`, 'success');

    } else if (format === 'excel' || format === 'xls') {
      // Premium Official HTML-Excel Spreadsheet with Kop Surat & Formatting
      let excelHtml = `
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
  <!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Jejak Audit Forensik</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
  <style>
    body { font-family: 'Calibri', 'Segoe UI', Arial, sans-serif; font-size: 11pt; color: #1e293b; }
    table { border-collapse: collapse; width: 100%; margin-top: 10px; }
    th { background-color: #0f172a; color: #ffffff; font-weight: bold; border: 1px solid #334155; padding: 10px 8px; text-align: center; vertical-align: middle; font-size: 10pt; }
    td { border: 1px solid #cbd5e1; padding: 8px 6px; font-size: 9.5pt; vertical-align: top; }
    tr:nth-child(even) td { background-color: #f8fafc; }
    .mono { font-family: 'Consolas', monospace; font-size: 9pt; }
    .kop-header { text-align: center; font-weight: bold; font-size: 14pt; color: #0f172a; }
    .kop-sub { text-align: center; font-size: 11pt; color: #334155; margin-bottom: 4px; }
    .kop-addr { text-align: center; font-size: 9pt; color: #64748b; font-style: italic; }
    .badge-cat { font-weight: bold; text-align: center; }
    .text-center { text-align: center; }
  </style>
</head>
<body>
  <table>
    <tr><td colspan="10" class="kop-header">PEMERINTAH KOTA AMBON</td></tr>
    <tr><td colspan="10" class="kop-sub">DINAS LINGKUNGAN HIDUP DAN PERSAMPAHAN</td></tr>
    <tr><td colspan="10" class="kop-addr">Sistem Informasi Eksekutif & Komando Operasional Preservasi Berem Jalan (Command Center Berem)</td></tr>
    <tr><td colspan="10" style="text-align: center; font-size: 8.5pt; color: #94a3b8; border-bottom: 2px solid #0f172a; padding-bottom: 8px;">Jl. Pattimura No. 1, Kel. Rijali, Kec. Sirimau, Kota Ambon, Maluku &bull; Kode Pos 97124</td></tr>
    <tr><td colspan="10" style="border:none; height: 12px;"></td></tr>
    <tr><td colspan="10" style="font-size: 12pt; font-weight: bold; color: #0f172a; border: none; text-align: center;">BUKU BESAR REKAM JEJAK AUDIT FORENSIK (IMMUTABLE AUDIT TRAIL)</td></tr>
    <tr><td colspan="10" style="border:none; height: 8px;"></td></tr>
    <tr>
      <td colspan="5" style="border: none; font-size: 9.5pt;"><strong>Tanggal Ekspor:</strong> ${sanitizeHtml(dateFormatted)}</td>
      <td colspan="5" style="border: none; font-size: 9.5pt; text-align: right;"><strong>Total Rekaman:</strong> ${list.length} Baris</td>
    </tr>
    <tr>
      <td colspan="5" style="border: none; font-size: 9.5pt;"><strong>Petugas Operator:</strong> ${sanitizeHtml(actorName)} (${sanitizeHtml(roleLabel)})</td>
      <td colspan="5" style="border: none; font-size: 9.5pt; text-align: right;"><strong>Standar Integritas:</strong> Cryptographic SHA-256 (NIST FIPS 180-4)</td>
    </tr>
    <tr><td colspan="10" style="border:none; height: 10px;"></td></tr>
  </table>

  <table>
    <thead>
      <tr>
        <th style="width: 40px;">No</th>
        <th style="width: 140px;">ID Rekaman</th>
        <th style="width: 150px;">Waktu (WIB)</th>
        <th style="width: 130px;">Kategori</th>
        <th style="width: 190px;">Aksi / Aktivitas</th>
        <th style="width: 180px;">Aktor / Pelaksana</th>
        <th style="width: 130px;">Peran (Role)</th>
        <th style="width: 160px;">Hash Forensik</th>
        <th style="width: 160px;">Hash Blok Lalu</th>
        <th style="width: 380px;">Detail Rincian Aktivitas</th>
      </tr>
    </thead>
    <tbody>`;

      list.forEach((item, idx) => {
        excelHtml += `
      <tr>
        <td class="text-center">${idx + 1}</td>
        <td class="mono text-center"><strong>${sanitizeHtml(item.id)}</strong></td>
        <td class="text-center">${sanitizeHtml(item.timestamp)}</td>
        <td class="badge-cat text-center">${sanitizeHtml(item.category || 'OPERASIONAL')}</td>
        <td><strong>${sanitizeHtml(item.action)}</strong></td>
        <td>${sanitizeHtml(item.actorName || item.operator || 'System')}</td>
        <td class="text-center">${sanitizeHtml(item.roleLabel || item.userRole || 'Admin')}</td>
        <td class="mono text-center">${sanitizeHtml(item.forensicHash || '-')}</td>
        <td class="mono text-center">${sanitizeHtml(item.previousHash || '-')}</td>
        <td>${sanitizeHtml(item.details || '-')}</td>
      </tr>`;
      });

      excelHtml += `
    </tbody>
  </table>
  <br>
  <table style="border: none; width: 100%; margin-top: 20px;">
    <tr>
      <td colspan="5" style="border: none; text-align: center; vertical-align: top; width: 50%;">
        Mengetahui,<br><strong>Kepala Dinas Lingkungan Hidup dan Persampahan<br>Kota Ambon</strong><br><br><br><br><br>
        <u><strong>Alfredo Hehamahua, S.STP., M.Si</strong></u><br>
        NIP. 19810815 200012 1 001
      </td>
      <td colspan="5" style="border: none; text-align: center; vertical-align: top; width: 50%;">
        Kota Ambon, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}<br>
        <strong>Administrator Sistem Command Center Berem</strong><br><br><br><br><br>
        <u><strong>Benhard Yasoban Sabandar, A.Md.Kom</strong></u><br>
        Pengelola Sistem Informasi Preservasi Jalan
      </td>
    </tr>
  </table>
</body>
</html>`;

      const blob = new Blob([excelHtml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `berem_buku_besar_audit_${timestamp}.xls`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      this.ui.showToast(`Buku besar audit diekspor (${list.length} entri Excel .xls)!`, 'success');

    } else if (format === 'print' || format === 'pdf') {
      const printWindow = window.open('', '_blank', 'width=1200,height=800,scrollbars=yes,resizable=yes');
      if (!printWindow) {
        this.ui.showToast('Popup diblokir peramban! Izinkan popup untuk mencetak dokumen audit.', 'error');
        return;
      }

      const totalCount = list.length;
      const superAdminCount = list.filter(l => l.userRole === 'super_admin' || (l.operator && l.operator.toLowerCase().includes('super'))).length;
      const adminCount = list.filter(l => l.userRole === 'admin' || (l.operator && (l.operator.toLowerCase().includes('admin operasional') || l.operator.toLowerCase().includes('dispatcher')))).length;
      const qaCount = list.filter(l => l.category === 'QA_QC' || (l.action && (l.action.includes('QA') || l.action.includes('QC') || l.action.includes('Validasi')))).length;

      const printDoc = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>Buku Besar Jejak Audit & Forensik Data Berem - DLHP Kota Ambon</title>
  <style>
    @page { size: A4 landscape; margin: 10mm 12mm 12mm 12mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: 10pt; line-height: 1.4; color: #0f172a; margin: 0; padding: 20px; background: #ffffff; }
    .kop-wrapper { display: flex; align-items: center; justify-content: center; border-bottom: 3px double #0f172a; padding-bottom: 12px; margin-bottom: 16px; position: relative; }
    .kop-text { text-align: center; }
    .kop-text h2 { margin: 0; font-size: 15pt; font-weight: 800; letter-spacing: 0.5px; color: #0f172a; text-transform: uppercase; }
    .kop-text h3 { margin: 2px 0; font-size: 12.5pt; font-weight: 700; color: #1e293b; text-transform: uppercase; }
    .kop-text h4 { margin: 2px 0; font-size: 10pt; font-weight: 600; color: #0284c7; }
    .kop-text p { margin: 2px 0; font-size: 8.5pt; color: #64748b; }
    .doc-title { text-align: center; margin: 16px 0 12px 0; }
    .doc-title h1 { margin: 0; font-size: 13.5pt; font-weight: 800; text-transform: uppercase; color: #0f172a; text-decoration: underline; }
    .doc-title span { font-size: 9pt; color: #475569; font-weight: 600; }
    .meta-bar { display: flex; justify-content: space-between; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 14px; margin-bottom: 14px; font-size: 8.5pt; }
    .kpi-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px; }
    .kpi-box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; text-align: center; background: #f8fafc; }
    .kpi-box .val { font-size: 14pt; font-weight: 800; font-family: monospace; color: #0284c7; }
    .kpi-box .lbl { font-size: 7.5pt; font-weight: 700; color: #64748b; text-transform: uppercase; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 8.5pt; }
    th { background: #0f172a; color: #ffffff; border: 1px solid #0f172a; padding: 7px 5px; text-align: left; font-weight: 700; font-size: 8.5pt; }
    td { border: 1px solid #cbd5e1; padding: 6px 5px; vertical-align: top; }
    tr:nth-child(even) td { background-color: #f8fafc; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 8pt; }
    .badge { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 7.5pt; font-weight: 700; text-transform: uppercase; }
    .badge-sistem { background: #e0e7ff; color: #3730a3; }
    .badge-qa { background: #dcfce7; color: #166534; }
    .badge-penugasan { background: #fef3c7; color: #92400e; }
    .badge-ruas { background: #e0f2fe; color: #075985; }
    .badge-tim { background: #f3e8ff; color: #6b21a8; }
    .badge-akun { background: #fce7f3; color: #9d174d; }
    .sig-table { width: 100%; margin-top: 25px; border: none; page-break-inside: avoid; }
    .sig-table td { border: none; text-align: center; vertical-align: top; font-size: 9pt; width: 50%; }
    .stamp-badge { display: inline-block; border: 1.5px dashed #0284c7; color: #0284c7; padding: 4px 10px; border-radius: 4px; font-size: 8pt; font-weight: 800; font-family: monospace; margin-top: 8px; }
    .print-actions { margin-bottom: 16px; display: flex; gap: 10px; }
    .btn-print { background: #0284c7; color: #ffffff; border: none; padding: 10px 18px; border-radius: 6px; font-weight: 700; font-size: 10pt; cursor: pointer; }
    @media print {
      .print-actions { display: none !important; }
      body { padding: 0; background: transparent; }
      @page { margin: 8mm; }
    }
  </style>
</head>
<body>
  <div class="print-actions">
    <button class="btn-print" onclick="window.print()">🖨️ Cetak Dokumen / Simpan PDF</button>
    <button class="btn-print" style="background: #475569;" onclick="window.close()">✕ Tutup Jendela</button>
  </div>

  <div class="kop-wrapper">
    <div class="kop-text">
      <h2>Pemerintah Kota Ambon</h2>
      <h3>Dinas Lingkungan Hidup dan Persampahan</h3>
      <h4>COMMAND CENTER & SISTEM INFORMASI PRESERVASI BEREM JALAN KOTA AMBON</h4>
      <p>Jl. Pattimura No. 1, Kel. Rijali, Kec. Sirimau, Kota Ambon, Maluku &bull; Kode Pos 97124 &bull; Email: dlhp@ambon.go.id</p>
    </div>
  </div>

  <div class="doc-title">
    <h1>BUKU BESAR REKAM JEJAK AUDIT &amp; FORENSIK DIGITAL</h1>
    <span>Dokumen Resmi Rekam Jejak Elektronik (Immutable Forensic Audit Trail Ledger)</span>
  </div>

  <div class="meta-bar">
    <div><strong>Tanggal Cetak:</strong> ${sanitizeHtml(dateFormatted)}</div>
    <div><strong>Petugas Pencetak:</strong> ${sanitizeHtml(actorName)} (${sanitizeHtml(roleLabel)})</div>
    <div><strong>Algoritma Hash:</strong> SHA-256 (NIST FIPS 180-4)</div>
    <div><strong>Integritas Rantai:</strong> <span style="color: #166534; font-weight: 700;">100% VALID &amp; TERVERIFIKASI</span></div>
  </div>

  <div class="kpi-row">
    <div class="kpi-box">
      <div class="val">${totalCount}</div>
      <div class="lbl">Total Rekaman Audit</div>
    </div>
    <div class="kpi-box">
      <div class="val" style="color: #d97706;">${superAdminCount}</div>
      <div class="lbl">Aktivitas Super Admin</div>
    </div>
    <div class="kpi-box">
      <div class="val" style="color: #0284c7;">${adminCount}</div>
      <div class="lbl">Admin Operasional</div>
    </div>
    <div class="kpi-box">
      <div class="val" style="color: #16a34a;">${qaCount}</div>
      <div class="lbl">Validasi Mutu QA/QC</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width: 25px; text-align: center;">No</th>
        <th style="width: 120px;">ID Log</th>
        <th style="width: 110px;">Waktu (WIB)</th>
        <th style="width: 95px;">Kategori</th>
        <th style="width: 140px;">Aksi / Kegiatan</th>
        <th style="width: 140px;">Aktor / Pelaksana</th>
        <th style="width: 110px;">Hash Forensik</th>
        <th>Rincian &amp; Keterangan Lengkap</th>
      </tr>
    </thead>
    <tbody>
      ${list.map((item, idx) => `
        <tr>
          <td style="text-align: center;">${idx + 1}</td>
          <td class="mono"><strong>${sanitizeHtml(item.id)}</strong></td>
          <td style="white-space: nowrap;">${sanitizeHtml(item.timestamp)}</td>
          <td><span class="badge badge-${(item.category || 'operasional').toLowerCase()}">${sanitizeHtml(item.category || 'OPERASIONAL')}</span></td>
          <td><strong>${sanitizeHtml(item.action)}</strong></td>
          <td>${sanitizeHtml(item.actorName || item.operator || 'System')}<br><small style="color: #64748b;">${sanitizeHtml(item.roleLabel || item.userRole || 'Admin')}</small></td>
          <td class="mono" style="font-size: 7.5pt; word-break: break-all;">${sanitizeHtml(item.forensicHash || '-')}</td>
          <td>${sanitizeHtml(item.details || '-')}</td>
        </tr>
      `).join('')}
    </tbody>
  </table>

  <table class="sig-table">
    <tr>
      <td>
        Mengetahui,<br>
        <strong>Kepala Dinas Lingkungan Hidup dan Persampahan<br>Kota Ambon</strong><br><br><br><br><br>
        <u><strong>Alfredo Hehamahua, S.STP., M.Si</strong></u><br>
        NIP. 19810815 200012 1 001
      </td>
      <td>
        Kota Ambon, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}<br>
        <strong>Administrator Sistem Command Center Berem</strong><br><br><br><br><br>
        <u><strong>Benhard Yasoban Sabandar, A.Md.Kom</strong></u><br>
        Pengelola Sistem Informasi Preservasi Jalan<br>
        <div class="stamp-badge">DIGITALLY SEALED &bull; SHA-256 IMMUTABLE</div>
      </td>
    </tr>
  </table>

  <script>
    window.addEventListener('load', () => {
      setTimeout(() => {
        try { window.print(); } catch(_) {}
      }, 600);
    });
  <\/script>
</body>
</html>`;

      printWindow.document.open();
      printWindow.document.write(printDoc);
      printWindow.document.close();
      this.ui.showToast('Jendela Cetak / Simpan PDF Buku Besar Audit dibuka!', 'success');

    } else {
      // Default: CSV Format with UTF-8 BOM
      const headers = ["No", "ID Log", "Timestamp (WIB)", "Kategori", "Aksi", "ID Pengguna", "Username", "Nama Pengguna", "Peran", "Hash Forensik SHA-256", "Hash Blok Sebelumnya", "Detail Aktivitas"];
      const rows = list.map((item, idx) => [
        idx + 1,
        item.id || '',
        item.timestamp || '',
        item.category || 'OPERASIONAL',
        '"' + (item.action || '').replace(/"/g, '""') + '"',
        item.userId || 'SYS',
        item.username || 'system',
        '"' + (item.actorName || item.operator || 'System').replace(/"/g, '""') + '"',
        '"' + (item.roleLabel || item.userRole || 'Admin').replace(/"/g, '""') + '"',
        item.forensicHash || '-',
        item.previousHash || 'GENESIS',
        '"' + (item.details || '').replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"'
      ]);

      const csvContent = "\uFEFF" + [headers.join(','), ...rows.map(e => e.join(','))].join('\r\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `berem_audit_ledger_${timestamp}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      this.ui.showToast(`Buku besar audit diekspor (${list.length} entri CSV)!`, 'success');
    }

    try {
      await api.addAuditLog("Ekspor Jejak Audit", `Mengunduh ${list.length} rekaman buku besar audit format ${format.toUpperCase()}`, null, "SISTEM");
    } catch (_) {}
  }

  resolvePaginationScope(scope) {
    const map = {
      'ruas': 'database',
      'database': 'database',
      'koridor': 'cycles',
      'cycles': 'cycles',
      'log': 'worklogs',
      'worklogs': 'worklogs',
      'berkas': 'approval',
      'approval': 'approval',
      'audit': 'audit',
      'pengguna': 'users',
      'users': 'users'
    };
    return map[scope] || scope;
  }

  handlePageChange(scope, newPage) {
    const key = this.resolvePaginationScope(scope);
    if (this.pagination[key]) {
      this.pagination[key].page = Math.max(1, newPage);
      this.applyFiltersAndRefresh();
      if (key === 'audit') {
        const ws = document.querySelector('.audit-workspace');
        if (ws) ws.scrollTop = 0;
      }
      if (key === 'users' && this.ui && typeof this.ui.renderUsersTable === 'function') {
        this.ui.renderUsersTable(this.activeUsers, this.pagination.users, this.usersFilter);
      }
    }
  }

  handlePageSizeChange(scope, newSize) {
    const key = this.resolvePaginationScope(scope);
    if (this.pagination[key]) {
      this.pagination[key].pageSize = newSize;
      this.pagination[key].limit = newSize;
      this.pagination[key].page = 1; // Reset to first page
      this.applyFiltersAndRefresh();
      if (key === 'users' && this.ui && typeof this.ui.renderUsersTable === 'function') {
        this.ui.renderUsersTable(this.activeUsers, this.pagination.users, this.usersFilter);
      }
    }
  }

  async openWorkLogDetailModal(logId) {
    return this.openLogDetailModal(logId);
  }

  async openLogDetailModal(logId) {
    const logs = await api.getWorkLogs();
    const log = logs.find(l => l.id === logId);
    if (!log) return;

    const modal = document.getElementById('modal-log-detail');
    if (!modal) return;

    const segment = this.activeSegments.find(s => s.id === log.segmentId);
    const roadName = log.segmentName || (segment ? segment.name : log.segmentId);

    const distM = Number(log.distanceMeters) || 0;
    const isAppr = log.status === 'approved';
    const isPend = log.status === 'pending_approval';
    const statusTxt = isAppr ? '✓ Disetujui' : (isPend ? '⏳ Menunggu QA' : '✕ Ditolak');

    this.ui.setText('modal-log-id', log.id);
    this.ui.setText('modal-log-segment', roadName);
    this.ui.setText('modal-log-team', `👥 ${log.teamName || '-'}`);
    this.ui.setText('modal-log-category', log.category || '-');
    this.ui.setText('modal-log-distance', `${distM.toLocaleString('id-ID')} m (${(distM / 1000).toFixed(2)} km)`);
    this.ui.setText('modal-log-time', `🕒 ${log.startTime || '-'} s/d ${log.endTime || log.timestamp || '-'}`);
    this.ui.setText('modal-log-verifier', `${statusTxt} • ${log.verifiedBy || log.supervisor || 'Pengawas Lapangan'} (${log.verifiedAt || log.timestamp || '-'})`);

    const gpsCoords = log.gpsLat ? `${Number(log.gpsLat).toFixed(5)}, ${Number(log.gpsLng).toFixed(5)}` : 'Koordinat tidak tercatat';
    this.ui.setText('modal-log-gps', gpsCoords);
    this.ui.setText('modal-log-remarks', log.remarks || 'Pengerjaan fisik selesai sesuai standar teknis operasional.');
    this.ui.setText('modal-log-footer-id', `ID Log: ${log.id} ${log.taskId ? `| SPK: ${log.taskId}` : ''}`);

    const photos = this.ui.extractLogPhotos(log);
    const photoCounterEl = document.getElementById('modal-log-photo-counter');
    if (photoCounterEl) {
      photoCounterEl.textContent = `${photos.length} Foto Terlampir`;
    }

    const sliderWrap = document.getElementById('modal-log-slider-container');
    if (sliderWrap) {
      sliderWrap.innerHTML = this.ui.renderPhotoGalleryHTML(photos, {
        maxThumbHeight: 110,
        showCount: true,
        emptyText: 'Tidak ada foto fisik yang dilampirkan pada laporan log ini.'
      });
    }

    const editBtn = document.getElementById('btn-edit-log-modal');
    if (editBtn) {
      if (!this.currentUser || ['super_admin', 'admin'].includes(this.currentUser?.role)) {
        editBtn.style.display = 'inline-flex';
        editBtn.onclick = () => {
          this.ui.closeModal('modal-log-detail');
          this.openEditWorkLogModal(log.id);
        };
      } else {
        editBtn.style.display = 'none';
        editBtn.onclick = null;
      }
    }

    const deleteBtn = document.getElementById('btn-delete-log-modal');
    if (deleteBtn) {
      if (this.currentUser?.role === 'super_admin') {
        deleteBtn.style.display = 'inline-flex';
        deleteBtn.onclick = () => this.handleDeleteWorkLog(log.id);
      } else {
        deleteBtn.style.display = 'none';
        deleteBtn.onclick = null;
      }
    }

    this.ui.openModal('modal-log-detail');
  }

  async openTaskLogModal(taskId) {
    const tasks = await api.getTasks();
    const task = tasks.find(t => t.id === taskId);
    if (!task) {
      this.ui.showToast('Data penugasan tidak ditemukan!', 'error');
      return;
    }

    if (!task.logs || task.logs.length === 0) {
      if (task.segmentId) this.openSegmentModal(task.segmentId);
      this.ui.showToast(`Penugasan ${task.id} belum memiliki log realisasi lapangan`, 'info');
      return;
    }

    // Load latest log
    const log = task.logs[task.logs.length - 1];
    const logData = {
      id: `${task.id} (Log #${log.logNo || 1})`,
      segmentName: task.segmentName || task.segmentId,
      teamName: task.teamName,
      category: task.category,
      distanceMeters: log.distanceMeters || task.targetLengthMeter,
      startTime: log.startTime || task.assignedDate,
      endTime: log.endTime || log.timestamp || 'Dalam Pengerjaan',
      verifiedBy: log.verifiedBy || (log.status === 'approved' ? task.supervisor : 'Menunggu Verifikasi'),
      verifiedAt: log.verifiedAt || log.timestamp || '-',
      remarks: log.remarks || 'Pengerjaan lapangan tercatat sesuai instruksi.',
      beforePhoto: log.beforePhoto,
      afterPhoto: log.afterPhoto
    };

    const modal = document.getElementById('modal-log-detail');
    if (!modal) {
      this.ui.showToast('Komponen modal log tidak ditemukan pada halaman ini.', 'warning');
      return;
    }

    const setElText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text != null ? String(text) : '-';
    };

    setElText('modal-log-id', logData.id);
    setElText('modal-log-segment', logData.segmentName);
    setElText('modal-log-team', logData.teamName);
    setElText('modal-log-category', logData.category);
    setElText('modal-log-distance', `${(logData.distanceMeters || 0).toLocaleString('id-ID')} m`);
    setElText('modal-log-time', `${logData.startTime} s/d ${logData.endTime}`);
    setElText('modal-log-verifier', `${logData.verifiedBy} (${logData.verifiedAt})`);
    setElText('modal-log-remarks', logData.remarks || '-');

    const sliderWrap = document.getElementById('modal-log-slider-container');
    if (sliderWrap) {
      const photos = this.ui.extractLogPhotos(logData);
      const photoCounterEl = document.getElementById('modal-log-photo-counter');
      if (photoCounterEl) {
        photoCounterEl.textContent = `${photos.length} Foto Terlampir`;
      }
      sliderWrap.innerHTML = this.ui.renderPhotoGalleryHTML(photos, {
        maxThumbHeight: 110,
        showCount: true,
        emptyText: 'Tidak ada foto fisik yang dilampirkan pada log penugasan ini.'
      });
    }

    this.ui.openModal('modal-log-detail');
    this.ui.showToast(`Log penugasan ${task.id} dimuat`, 'success');
  }

  async updateTaskStatus(taskId, newStatus) {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Hanya Admin / Super Admin yang berhak mengubah status penugasan!', 'error');
      return;
    }
    try {
      const updated = await api.updateTask(taskId, { status: newStatus });
      if (updated) {
        if (Array.isArray(this.activeTasks)) {
          const tIdx = this.activeTasks.findIndex(t => t && t.id === taskId);
          if (tIdx !== -1) {
            this.activeTasks[tIdx] = { ...this.activeTasks[tIdx], ...updated };
          }
        }
        let statusLabel = newStatus;
        if (newStatus === 'in_progress') statusLabel = 'Sedang Dikerjakan';
        else if (newStatus === 'waiting_approval') statusLabel = 'Menunggu Validasi';
        else if (newStatus === 'approved') statusLabel = 'Selesai & Valid';
        else if (newStatus === 'scheduled') statusLabel = 'Terjadwal';

        this.ui.showToast(`Status tugas ${taskId} berhasil diubah ke: ${statusLabel}`, 'success');
        this.applyFiltersAndRefresh();
      }
    } catch (e) {
      this.ui.showToast(`Gagal update status tugas: ${e.message}`, 'error');
    }
  }

  async openTaskDetailModal(taskId) {
    let task = this.activeTasks?.find(t => String(t.id) === String(taskId));
    if (!task && typeof api !== 'undefined' && api.getTaskById) {
      try {
        task = await api.getTaskById(taskId);
      } catch (e) {
        console.warn('API getTaskById error:', e);
      }
    }
    if (!task) {
      task = {
        id: taskId,
        segmentName: `Penugasan ${taskId}`,
        priority: 'Normal',
        status: 'scheduled'
      };
    }
    this.ui.openTaskDetailSidePanel(task, this.activeTeams || [], this.activeSegments || []);
  }

  closeTaskDetailSidePanel() {
    this.ui.closeTaskDetailSidePanel();
  }

  async refreshOpenTaskDrawerIfMatches(taskId) {
    if (!taskId || !this.ui?.currentSelectedDetailTask) return;
    const currentId = String(this.ui.currentSelectedDetailTask.id || '').trim().toLowerCase();
    const targetId = String(taskId).trim().toLowerCase();
    if (currentId === targetId) {
      try {
        const refreshedTasks = await api.getTasks();
        const updatedTask = refreshedTasks.find(t => String(t.id).trim().toLowerCase() === targetId);
        if (updatedTask) {
          this.ui.openTaskDetailSidePanel(updatedTask, this.activeTeams || [], this.activeSegments || []);
        }
      } catch (e) {
        console.warn('Gagal merefresh drawer detail penugasan:', e);
      }
    }
  }

  previewPhotoModal(imgSrc, photoIdx = 1, totalCount = 1) {
    if (this.ui && typeof this.ui.previewPhotoModal === 'function') {
      this.ui.previewPhotoModal(imgSrc, photoIdx, totalCount);
    }
  }

  toggleUserDropdown(forceState) {
    if (this.ui && typeof this.ui.toggleUserDropdown === 'function') {
      this.ui.toggleUserDropdown(forceState);
    }
  }

  /**
   * On-Demand Kanban Photo Loader:
   * Mengunduh foto saat diklik atau mengambil dari IndexedDB (maks 100MB),
   * lalu mengganti slot ikon placeholder dengan thumbnail foto aktif.
   */
  async loadAndShowKanbanPhoto(slotId, photoUrl, photoIdx, totalCount) {
    const slot = document.getElementById(slotId);
    if (!slot) return;

    // Tampilkan status memuat
    slot.style.borderStyle = 'solid';
    slot.style.borderColor = '#38bdf8';
    slot.style.background = 'rgba(15, 23, 42, 0.9)';
    slot.innerHTML = `
      <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; color: #38bdf8; font-size: 0.62rem; gap: 3px;">
        <span style="font-size: 0.9rem; animation: spin 1s linear infinite;">⏳</span>
        <span>Memuat...</span>
      </div>
    `;

    try {
      const res = await api.getOrFetchPhoto(photoUrl);
      const imgData = res && res.data ? res.data : photoUrl;
      const fromCache = res ? res.fromCache : false;
      const safeData = typeof imgData === 'string' ? imgData.replace(/'/g, "\\'") : imgData;

      slot.innerHTML = `
        <div style="position: relative; width: 100%; height: 100%; cursor: pointer;"
             onclick="event.stopPropagation(); window.beremApp.previewPhotoModal('${safeData}', ${photoIdx}, ${totalCount})"
             title="Foto #${photoIdx} (${fromCache ? 'Dimuat dari IndexedDB lokal' : 'Diunduh dari Server & Tersimpan di IndexedDB'}). Klik untuk zoom.">
          <img src="${imgData}" alt="Foto #${photoIdx}" style="width: 100%; height: 100%; object-fit: cover; display: block;" onerror="this.src='data:image/svg+xml;utf8,<svg xmlns=\\'http://www.w3.org/2000/svg\\' width=\\'100\\' height=\\'60\\' fill=\\'%231e293b\\'><rect width=\\'100\\' height=\\'60\\'/><text x=\\'20\\' y=\\'35\\' fill=\\'%2394a3b8\\' font-size=\\'11\\'>Foto #${photoIdx}</text></svg>'">
          <span style="position: absolute; bottom: 2px; left: 3px; font-size: 0.52rem; font-family: monospace; background: rgba(0,0,0,0.8); color: #38bdf8; padding: 1px 4px; border-radius: 2px; font-weight: 700;">#${photoIdx}</span>
          <span style="position: absolute; top: 2px; right: 2px; font-size: 0.50rem; background: ${fromCache ? 'rgba(16,185,129,0.85)' : 'rgba(14,165,233,0.85)'}; color: #fff; padding: 1px 3px; border-radius: 2px; font-weight: 600;">
            ${fromCache ? '💾 IDB' : '☁️ R2'}
          </span>
          <span style="position: absolute; top: 2px; left: 2px; font-size: 0.50rem; background: rgba(0,0,0,0.6); color: #fff; padding: 1px 3px; border-radius: 2px; opacity: 0.8;">🔍</span>
        </div>
      `;
      slot.style.borderStyle = 'solid';
      slot.style.borderColor = fromCache ? 'rgba(16,185,129,0.45)' : 'rgba(14,165,233,0.45)';
    } catch (err) {
      console.warn('Gagal memuat foto on-demand:', err);
      slot.innerHTML = `
        <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; color: #f87171; font-size: 0.58rem; text-align: center; padding: 2px;">
          <span>❌ Gagal</span>
          <span style="font-size: 0.50rem; color: #94a3b8; margin-top: 1px;">Klik ulang</span>
        </div>
      `;
      slot.style.borderColor = 'rgba(239, 68, 68, 0.4)';
    }
  }

  async loadAllLogPhotos(cleanLogId, encodedPhotos) {
    try {
      const photos = JSON.parse(decodeURIComponent(encodedPhotos));
      if (!Array.isArray(photos)) return;

      for (let i = 0; i < photos.length; i++) {
        const slotId = `kphoto-slot-${cleanLogId}-${i}`;
        await this.loadAndShowKanbanPhoto(slotId, photos[i], i + 1, photos.length);
      }
    } catch (e) {
      console.warn('Error loadAllLogPhotos:', e);
    }
  }

  focusTaskOnMap() {
    const task = this.ui.currentSelectedDetailTask;
    if (!task) return;
    this.closeTaskDetailSidePanel();
    this.switchView('gis');
    if (task.segmentId) {
      setTimeout(() => {
        this.focusSegmentOnMap(task.segmentId);
      }, 200);
    }
  }

  
  async openEditTaskModal(taskId) {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Hanya Admin / Super Admin yang berhak mengedit data penugasan SPK!', 'error');
      return;
    }

    const task = (this.activeTasks || []).find(t => String(t.id) === String(taskId)) || (await api.getTaskById(taskId));
    if (!task) {
      this.ui.showToast('Data penugasan tidak ditemukan!', 'error');
      return;
    }

    // Segera tutup drawer detail kanban agar form edit terlihat jelas & lapang
    this.closeTaskDetailSidePanel();

    this.ui.openEditTaskModal(task, this.activeSegments || [], this.activeTeams || []);
  }

  async handleUpdateTaskSubmit(taskId, updatedFields) {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Hanya Admin / Super Admin yang berhak memperbarui data penugasan SPK!', 'error');
      return;
    }
    try {
      this.ui.showToast('Menyimpan perubahan penugasan...', 'info');
      // Mark as administrative edit to invoke field data protection filter
      updatedFields._source = 'admin_edit';
      const result = await api.updateTask(taskId, updatedFields);
      if (result) {
        if (Array.isArray(this.activeTasks)) {
          const tIdx = this.activeTasks.findIndex(t => t && t.id === taskId);
          if (tIdx !== -1) {
            this.activeTasks[tIdx] = { ...this.activeTasks[tIdx], ...result };
          }
        }
        this.ui.closeModal('modal-task-assign');
        this.ui.closeModal('modal-edit-task');
        this.ui.currentEditingTaskId = null;
        this.ui.showToast(`Penugasan [${taskId}] berhasil diperbarui!`, 'success');
        this.applyFiltersAndRefresh();

        // If task detail side panel is open, refresh its content
        if (this.ui.currentSelectedDetailTask && String(this.ui.currentSelectedDetailTask.id) === String(taskId)) {
          const refreshed = (this.activeTasks || []).find(t => String(t.id) === String(taskId));
          if (refreshed) {
            this.ui.openTaskDetailSidePanel(refreshed, this.activeTeams, this.activeSegments);
          }
        }
      }
    } catch (err) {
      console.error('[App] handleUpdateTaskSubmit error:', err);
      this.ui.showToast(`Gagal memperbarui penugasan: ${err.message}`, 'error');
    }
  }

  async handleDeleteTask(taskId) {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Hanya Admin / Super Admin yang berhak menghapus penugasan SPK!', 'error');
      return;
    }

    if (!taskId) {
      this.ui.showToast('ID Penugasan tidak valid!', 'error');
      return;
    }

    const task = (this.activeTasks || []).find(t => String(t.id) === String(taskId)) || (await api.getTaskById(taskId));
    if (!task) {
      this.ui.showToast('Data penugasan tidak ditemukan!', 'error');
      return;
    }

    // Hitung seluruh log terkait yang akan ikut terhapus secara permanen
    const taskLogIdsSet = new Set(Array.isArray(task.logs) ? task.logs.map(l => (typeof l === 'string' ? l : l?.id)).filter(Boolean) : []);
    const relatedLogs = (this.activeLogs || []).filter(l => {
      if (!l) return false;
      const tId = String(l.taskId || l.task_id || '').trim().toLowerCase();
      return (tId && tId === String(task.id).trim().toLowerCase()) || taskLogIdsSet.has(l.id);
    });

    const detailsHtml = `
      <div style="background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(239, 68, 68, 0.35); border-radius: 12px; padding: 14px 16px; font-size: 0.84rem;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <span style="color: #94a3b8; font-weight: 500;">Nomor SPK:</span>
          <span style="color: #38bdf8; font-family: monospace; font-weight: 700; background: rgba(56, 189, 248, 0.1); padding: 2px 8px; border-radius: 6px; border: 1px solid rgba(56, 189, 248, 0.2);">${this.ui.escapeHtml(task.id)}</span>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <span style="color: #94a3b8; font-weight: 500;">Ruas Jalan:</span>
          <span style="color: #fff; font-weight: 600; text-align: right; max-width: 65%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${this.ui.escapeHtml(task.segmentName || task.segmentId || '-')}">${this.ui.escapeHtml(task.segmentName || task.segmentId || '-')}</span>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <span style="color: #94a3b8; font-weight: 500;">Regu Ditugaskan:</span>
          <span style="color: #e2e8f0; font-weight: 500;">${this.ui.escapeHtml(task.teamName || task.teamId || '-')}</span>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <span style="color: #94a3b8; font-weight: 500;">Status Terakhir:</span>
          <span style="color: #f59e0b; font-weight: 600; text-transform: uppercase; font-size: 0.78rem;">${this.ui.escapeHtml(task.status || '-')}</span>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <span style="color: #94a3b8; font-weight: 500;">Log Terkait:</span>
          <span style="color: ${relatedLogs.length > 0 ? '#ef4444' : '#10b981'}; font-weight: 700; font-size: 0.8rem;">${relatedLogs.length} Berkas Fisik (Akan Dihapus Permanen)</span>
        </div>
        <div style="padding-top: 10px; border-top: 1px dashed rgba(255,255,255,0.15); color: #fca5a5; font-size: 0.76rem; display: flex; align-items: flex-start; gap: 8px; line-height: 1.45;">
          <span style="font-size: 0.9rem; flex-shrink: 0;">⚠️</span>
          <span>Tindakan ini permanen. Kartu SPK dan <strong>seluruh (${relatedLogs.length}) berkas log kerja terkait</strong> akan dihapus permanen dari sistem, database lokal, dan Cloudflare KV.</span>
        </div>
      </div>
    `;

    const confirmed = await this.ui.showConfirmModal({
      title: 'Hapus Kartu SPK Kanban & Seluruh Log',
      message: 'Apakah Anda yakin ingin menghapus kartu penugasan SPK berikut beserta seluruh berkas log pengerjaan terkait secara permanen?',
      confirmText: '🗑️ Ya, Hapus SPK & Log',
      cancelText: 'Batal',
      confirmColor: 'linear-gradient(135deg, #ef4444, #dc2626)',
      icon: '🗑️',
      detailsHtml: detailsHtml
    });

    if (confirmed) {
      try {
        const deleteRes = await api.deleteTask(task.id);
        const deletedLogCount = (typeof deleteRes === 'object' && deleteRes?.deletedLogCount !== undefined) 
          ? deleteRes.deletedLogCount 
          : relatedLogs.length;

        // Bersihkan seketika dari memori aktif
        this.activeTasks = (this.activeTasks || []).filter(t => String(t.id) !== String(task.id));
        this.activeLogs = (this.activeLogs || []).filter(l => {
          if (!l) return false;
          const tId = String(l.taskId || l.task_id || '').trim().toLowerCase();
          return tId !== String(task.id).trim().toLowerCase() && !taskLogIdsSet.has(l.id);
        });

        this.closeTaskDetailSidePanel();
        const assignModal = document.getElementById('modal-task-assign');
        if (assignModal) assignModal.classList.remove('active', 'open');
        this.ui.currentEditingTaskId = null;

        const logMsg = deletedLogCount > 0 
          ? ` beserta ${deletedLogCount} berkas log kerja terkait berhasil dihapus permanen.` 
          : ` berhasil dihapus.`;
        this.ui.showToast(`Penugasan [${task.id}]${logMsg}`, 'success');
        this.applyFiltersAndRefresh();
      } catch (err) {
        console.error("[App] Gagal menghapus penugasan:", err);
        this.ui.showToast(`Gagal menghapus penugasan: ${err.message}`, 'error');
      }
    }
  }

  async clearAllKanbanTasks() {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Hanya Admin / Super Admin yang berhak membersihkan data kanban!', 'error');
      return;
    }
    const count = (this.activeTasks || []).length;
    if (count === 0) {
      this.ui.showToast('Papan Kanban sudah bersih (tidak ada penugasan SPK aktif).', 'info');
      return;
    }

    const confirmed = await this.ui.showConfirmModal({
      title: 'Hapus Seluruh Data SPK Kanban',
      message: `Apakah Anda yakin ingin menghapus seluruh (${count}) kartu penugasan SPK dari papan kanban secara permanen?`,
      confirmText: '🗑️ Ya, Hapus Semua SPK',
      cancelText: 'Batal',
      confirmColor: 'linear-gradient(135deg, #ef4444, #dc2626)',
      icon: '🗑️'
    });

    if (confirmed) {
      try {
        await api.clearAllTasks();
        this.activeTasks = [];
        this.closeTaskDetailSidePanel();
        this.ui.showToast(`Berhasil menghapus seluruh (${count}) penugasan SPK dari papan kanban.`, 'success');
        this.applyFiltersAndRefresh();
      } catch (err) {
        console.error('[App] clearAllKanbanTasks error:', err);
        this.ui.showToast(`Gagal membersihkan data kanban: ${err.message}`, 'error');
      }
    }
  }

  async openAssignModal(targetId = null, preselectedTeamId = null) {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Penugasan SPK hanya dapat diakses oleh Admin dan Super Admin!', 'error');
      return;
    }
    return await this.ui.openAssignModal(targetId, null, preselectedTeamId);
  }

  async openEditSegmentModal(segmentId) {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Hanya Admin/Super Admin yang dapat mengubah data ruas', 'error');
      return;
    }
    const seg = (this.activeSegments || []).find(s => s.id === segmentId) || await api.getSegmentById(segmentId);
    if (!seg) {
      this.ui.showToast('Data ruas jalan tidak ditemukan!', 'error');
      return;
    }
    this.ui.openEditSegmentModal(seg, this.activeTeams || []);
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
    let csvContent = "\uFEFFID Segmen,Nama Ruas,Panjang (Meter),Panjang (Km),Kategori,Status,Regu Pelaksana,Terakhir Diperbarui\n";

    filteredSegments.forEach(s => {
      csvContent += `"${s.id}","${s.name}",${s.lengthMeter},${s.lengthKm},"${s.category || ''}","${s.status}","${s.assignedTo || ''}","${s.lastUpdate || ''}"\n`;
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Laporan_Perawatan_Berem_Enterprise_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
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
    URL.revokeObjectURL(url);
    this.ui.showToast("Dataset Spasial GeoJSON berhasil diunduh!", "success");
  }

  getFilteredWorkLogs() {
    const logList = this.activeLogs || [];
    const filter = this.worklogsFilter || {};
    const {
      keyword = '',
      team = 'all',
      status = 'all',
      category = 'all',
      geofence = 'all',
      dateStart = '',
      dateEnd = '',
      preset = 'all'
    } = filter;

    let filtered = logList;
    if (preset === 'pending') {
      filtered = filtered.filter(l => l.status === 'pending_approval');
    } else if (preset === 'approved') {
      filtered = filtered.filter(l => l.status === 'approved');
    } else if (preset === 'today') {
      const todayStr = new Date().toISOString().split('T')[0];
      filtered = filtered.filter(l => {
        const logDate = (l.timestamp || l.date || '').split(' ')[0];
        return logDate === todayStr || logDate === '2026-08-28';
      });
    }

    if (keyword) {
      const kw = keyword.toLowerCase();
      filtered = filtered.filter(l => 
        (l.id && l.id.toLowerCase().includes(kw)) ||
        (l.segmentName && l.segmentName.toLowerCase().includes(kw)) ||
        (l.teamName && l.teamName.toLowerCase().includes(kw)) ||
        (l.remarks && l.remarks.toLowerCase().includes(kw))
      );
    }
    if (team !== 'all') {
      filtered = filtered.filter(l => l.teamName === team);
    }
    if (status !== 'all') {
      filtered = filtered.filter(l => l.status === status);
    }
    if (category !== 'all') {
      filtered = filtered.filter(l => l.category === category);
    }
    if (geofence === 'valid') {
      filtered = filtered.filter(l => l.geofenceValid === true);
    } else if (geofence === 'tolerance') {
      filtered = filtered.filter(l => l.geofenceValid === false);
    }
    if (dateStart) {
      filtered = filtered.filter(l => (l.timestamp || l.date || '') >= dateStart);
    }
    if (dateEnd) {
      filtered = filtered.filter(l => (l.timestamp || l.date || '').split(' ')[0] <= dateEnd);
    }
    return filtered;
  }

  exportWorkLogsToCSV() {
    const rawLogs = this.activeLogs || [];
    if (rawLogs.length === 0) {
      this.ui.showToast("Tidak ada data log pengerjaan untuk diekspor.", "info");
      return;
    }

    const filteredLogs = this.getFilteredWorkLogs();
    const isFiltered = filteredLogs.length < rawLogs.length;
    const exportData = filteredLogs;

    let csvContent = "\uFEFFID Log,ID Penugasan,Tipe Pengerjaan,Ruas Jalan,Panjang (Meter),Panjang (Km),Regu Pelaksana,Pengawas/Mandor,Kategori,Status Validasi,Status Geofence,Waktu Mulai,Waktu Selesai,Verifikator QA/QC,Waktu Verifikasi,Latitude,Longitude,Catatan Lapangan\n";

    exportData.forEach(l => {
      const distM = Number(l.distanceMeters) || 0;
      const distKm = (distM / 1000).toFixed(3);
      const subType = l.submissionType === 'daily_progress' ? 'Progres Harian' : (l.submissionType === 'final_completion' ? 'Selesai 100%' : 'Laporan Lapangan');
      const geofenceStatus = l.geofenceValid === false ? 'Deviasi/Di Luar Trase' : 'Valid Sesuai Trase';
      const lat = l.gpsLat || (Array.isArray(l.startCoords) ? l.startCoords[0] : '');
      const lng = l.gpsLng || (Array.isArray(l.startCoords) ? l.startCoords[1] : '');
      const cleanRemarks = (l.remarks || '').replace(/"/g, '""').replace(/\r?\n/g, ' ');

      csvContent += `"${l.id}","${l.taskId || ''}","${subType}","${(l.segmentName || l.segmentId || '').replace(/"/g, '""')}",${distM},${distKm},"${(l.teamName || '').replace(/"/g, '""')}","${(l.supervisor || '').replace(/"/g, '""')}","${l.category || ''}","${l.status || ''}","${geofenceStatus}","${l.startTime || ''}","${l.endTime || l.timestamp || ''}","${(l.verifiedBy || '').replace(/"/g, '""')}","${l.verifiedAt || ''}",${lat},${lng},"${cleanRemarks}"\n`;
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const suffix = isFiltered ? `_Terfilter_${exportData.length}_Baris` : '_Seluruh_Data';
    link.download = `Log_Kerja_Harian_Berem_${new Date().toISOString().split('T')[0]}${suffix}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    this.ui.showToast(`Berhasil mengekspor ${exportData.length} baris log kerja ke CSV!`, "success");
  }

  exportToPrintPDF() {
    window.print();
  }

  // =========================================================================
  // UNIVERSAL INTERACTIVE TABLE COLUMN SORT & FILTER CONTROLLER
  // =========================================================================

  toggleTableSort(tableKey, columnKey) {
    const state = this.tableState[tableKey];
    if (!state) return;

    if (state.sortCol === columnKey) {
      if (state.sortDir === 'asc') {
        state.sortDir = 'desc';
      } else {
        state.sortCol = (tableKey === 'leaderboard' ? 'completedKm' : null);
        state.sortDir = (tableKey === 'leaderboard' ? 'desc' : 'asc');
      }
    } else {
      state.sortCol = columnKey;
      state.sortDir = 'asc';
    }

    this.applyFiltersAndRefresh();
  }

  handleColumnFilter(tableKey, field, value) {
    const state = this.tableState[tableKey];
    if (!state) return;

    state.filters[field] = (value || '').trim();
    if (this.pagination && this.pagination[tableKey]) {
      this.pagination[tableKey].page = 1;
    }

    if (tableKey === 'database') {
      this.updateDatabaseFilterBadge();
    }

    this.applyFiltersAndRefresh();
  }

  setDatabasePreset(preset) {
    ['all', 'routine', 'non_routine'].forEach(p => {
      const el = document.getElementById(`preset-db-${p}`) || document.getElementById(`preset-db-${p.replace('_', '-')}`);
      if (el) el.classList.toggle('active', p === preset);
    });

    const select = document.getElementById('colfilter-db-roadType');
    if (select) {
      select.value = preset;
    }
    this.handleColumnFilter('database', 'roadType', preset);
  }

  clearDatabaseSearch() {
    const dbSearchInput = document.getElementById('db-search-input');
    const btnClearDbSearch = document.getElementById('btn-clear-db-search');
    if (dbSearchInput) dbSearchInput.value = '';
    if (btnClearDbSearch) btnClearDbSearch.style.display = 'none';
    if (this.filterEngine) {
      this.filterEngine.setFilter('keyword', '');
    }
    this.updateDatabaseFilterBadge();
  }

  toggleDatabaseFilterRow() {
    const row = document.getElementById('geodb-column-filter-row');
    const btn = document.getElementById('btn-toggle-geodb-filter');
    if (!row) return;
    const isHidden = row.style.display === 'none' || getComputedStyle(row).display === 'none';
    row.style.display = isHidden ? 'table-row' : 'none';
    if (btn) btn.classList.toggle('active', isHidden);
    if (isHidden) {
      const firstInput = row.querySelector('input, select');
      if (firstInput) firstInput.focus();
    }
  }

  updateDatabaseFilterBadge() {
    const state = this.tableState?.database;
    const badge = document.getElementById('geodb-active-filter-badge');
    const btn = document.getElementById('btn-toggle-geodb-filter');
    const row = document.getElementById('geodb-column-filter-row');
    let count = 0;
    if (state && state.filters) {
      Object.entries(state.filters).forEach(([k, v]) => {
        if (v && v !== 'all') count++;
      });
    }
    const searchVal = document.getElementById('db-search-input')?.value?.trim();
    if (searchVal) count++;

    if (badge) {
      if (count > 0) {
        badge.textContent = count;
        badge.style.display = 'inline-flex';
      } else {
        badge.style.display = 'none';
      }
    }
    if (btn) {
      btn.classList.toggle('has-active-filters', count > 0);
    }
    // If active filters exist, ensure row is visible
    if (count > 0 && row && (row.style.display === 'none' || getComputedStyle(row).display === 'none')) {
      row.style.display = 'table-row';
      if (btn) btn.classList.add('active');
    }
  }

  resetColumnFilters(tableKey) {
    const state = this.tableState[tableKey];
    if (state) {
      state.sortCol = (tableKey === 'leaderboard' ? 'completedKm' : null);
      state.sortDir = (tableKey === 'leaderboard' ? 'desc' : 'asc');
      state.filters = {};
    }

    if (tableKey === 'worklogs') {
      // 1. Reset main worklogs filter state
      this.worklogsFilter = {
        keyword: '',
        team: 'all',
        status: 'all',
        category: 'all',
        geofence: 'all',
        dateStart: '',
        dateEnd: '',
        preset: 'all'
      };

      // 2. Reset top search input & clear button
      const searchInput = document.getElementById('input-search-worklogs');
      if (searchInput) searchInput.value = '';

      const clearSearchBtn = document.getElementById('btn-clear-worklogs-search');
      if (clearSearchBtn) clearSearchBtn.style.display = 'none';

      // 3. Reset flyout drawer inputs
      const flyoutFields = [
        { id: 'worklogs-filter-team', def: 'all' },
        { id: 'worklogs-filter-status', def: 'all' },
        { id: 'worklogs-filter-cat', def: 'all' },
        { id: 'worklogs-filter-geofence', def: 'all' },
        { id: 'worklogs-filter-date-start', def: '' },
        { id: 'worklogs-filter-date-end', def: '' }
      ];
      flyoutFields.forEach(f => {
        const el = document.getElementById(f.id);
        if (el) el.value = f.def;
      });

      const badgeFilter = document.getElementById('worklogs-active-filter-badge');
      if (badgeFilter) badgeFilter.style.display = 'none';
    } else if (tableKey === 'database') {
      const dbSearch = document.getElementById('db-search-input');
      if (dbSearch) dbSearch.value = '';
      const clearBtn = document.getElementById('btn-clear-db-search');
      if (clearBtn) clearBtn.style.display = 'none';
      if (this.filterEngine) {
        this.filterEngine.filters.keyword = '';
      }
      const searchInput = document.getElementById('search-input');
      if (searchInput) searchInput.value = '';
      const searchClearBtn = document.getElementById('btn-search-clear');
      if (searchClearBtn) searchClearBtn.style.display = 'none';
      ['all', 'routine', 'non_routine'].forEach(p => {
        const el = document.getElementById(`preset-db-${p}`) || document.getElementById(`preset-db-${p.replace('_', '-')}`);
        if (el) el.classList.toggle('active', p === 'all');
      });
      this.updateDatabaseFilterBadge();
    }

    if (this.pagination && this.pagination[tableKey]) {
      this.pagination[tableKey].page = 1;
    }

    // Reset DOM inputs in table filter row
    const prefix = tableKey === 'database' ? 'colfilter-db-' : (tableKey === 'worklogs' ? 'colfilter-wl-' : 'colfilter-lb-');
    const filterInputs = document.querySelectorAll(`[id^="${prefix}"]`);
    filterInputs.forEach(el => {
      if (el.tagName === 'SELECT') {
        el.value = 'all';
      } else {
        el.value = '';
      }
    });

    this.applyFiltersAndRefresh();
    this.ui.showToast(`Seluruh filter dan urutan tabel telah dikembalikan ke kondisi awal!`, 'info');
  }

  // =========================================================================
  // CRUD: MANAJEMEN REGU & ARMADA OPERASIONAL (ENTERPRISE TEAM CONTROLLER)
  // =========================================================================

  async openCreateTeamModal() {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Hanya Admin / Super Admin yang berhak menambah data regu!', 'error');
      return;
    }
    try {
      const [users, serverTeams] = await Promise.all([
        api.getUsers(),
        api.getTeams({ forceServer: true })
      ]);
      if (Array.isArray(serverTeams) && serverTeams.length > 0) this.activeTeams = serverTeams;
      const pengawasList = (users || []).filter(u => u.role === 'pengawas' && u.status !== 'inactive');
      this.ui.openTeamModal(null, this.activeSegments, pengawasList);
    } catch (_) {
      this.ui.openTeamModal(null, this.activeSegments, []);
    }
  }

  async openEditTeamModal(teamId) {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Hanya Admin / Super Admin yang berhak mengubah data regu!', 'error');
      return;
    }
    try {
      const [users, serverTeams] = await Promise.all([
        api.getUsers(),
        api.getTeams({ forceServer: true })
      ]);
      if (Array.isArray(serverTeams) && serverTeams.length > 0) this.activeTeams = serverTeams;
      const team = (serverTeams || []).find(t => t.id === teamId) || (this.activeTeams || []).find(t => t.id === teamId);
      if (!team) {
        this.ui.showToast(`Regu dengan ID [${teamId}] tidak ditemukan di server!`, 'error');
        return;
      }
      const pengawasList = (users || []).filter(u => u.role === 'pengawas' && u.status !== 'inactive');
      this.ui.openTeamModal(team, this.activeSegments, pengawasList);
    } catch (err) {
      console.warn('Gagal memuat data server regu:', err);
      const team = (this.activeTeams || []).find(t => t.id === teamId);
      this.ui.openTeamModal(team, this.activeSegments, []);
    }
  }

  async pushMasterDataToServer() {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Hanya Admin / Super Admin yang berhak menyinkronkan data ke server!', 'error');
      return;
    }
    try {
      this.ui.showToast('☁️ Sedang menyinkronkan data lokal ke Cloudflare KV...', 'info');
      const res = await api.pushMasterDataToServer();
      this.ui.showToast('✅ Berhasil: Data tersimpan permanen di Cloudflare Server!', 'success');
      await this.refreshData();
    } catch (err) {
      console.error('Gagal menyinkronkan data ke server:', err);
      this.ui.showToast(`Gagal menyinkronkan ke server: ${err.message}`, 'error');
    }
  }

  closeTeamModal() {
    this.ui.closeTeamModal();
  }

  async saveTeamForm() {
    const assignedSegments = this.ui.getSelectedTeamFormSegments();
    if (assignedSegments.length === 0) {
      // Prompt warning before saving with 0 segments (Floating Pool)
      this.ui.openFloatingWarningModal();
      return;
    }
    await this.proceedSaveTeamForm(false);
  }

  closeFloatingWarningModal() {
    this.ui.closeFloatingWarningModal();
  }

  async proceedSaveTeamForm(bypassWarning = false) {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Hanya Admin / Super Admin yang berhak menambah atau mengubah data regu!', 'error');
      return;
    }
    if (bypassWarning) {
      this.ui.closeFloatingWarningModal();
    }

    const id = document.getElementById('team-form-id')?.value.trim();
    const name = document.getElementById('team-form-name')?.value.trim();
    const specialization = document.getElementById('team-form-specialization')?.value || 'Potong Rumput';
    const baseLocation = document.getElementById('team-form-base')?.value.trim();
    // Read supervisor from select — value = userId, dataset.name = display name
    const supSelect = document.getElementById('team-form-supervisor');
    const supervisorId = supSelect?.value || '';
    const supervisorName = supSelect?.options[supSelect?.selectedIndex]?.dataset?.supervisorName || supervisorId;
    const supervisor = supervisorName;
    const contact = document.getElementById('team-form-contact')?.value.trim();
    const vehicle = document.getElementById('team-form-vehicle')?.value.trim();
    const status = document.getElementById('team-form-status')?.value || 'active';
    const equipment = document.getElementById('team-form-equipment')?.value.trim();
    const assignedSegments = this.ui.getSelectedTeamFormSegments();

    // STRICT VALIDATION ON MANDATORY FIELDS (MIN 3 CHARACTERS)
    if (!name || name.length < 3) {
      this.ui.highlightFormError('team-form-name');
      this.ui.showToast('Peringatan: Nama Regu Operasional minimal harus 3 karakter atau lebih!', 'warning');
      return;
    }

    if (!supervisorId) {
      this.ui.highlightFormError('team-form-supervisor');
      this.ui.showToast('Peringatan: Pilih Pengawas Lapangan dari daftar yang tersedia!', 'warning');
      return;
    }

    // Aturan Bisnis: 1 Pengawas hanya boleh memimpin 1 Regu
    const conflictingTeam = (this.activeTeams || []).find(t => 
      (t.supervisorId === supervisorId || t.supervisor === supervisorName) && (!id || t.id !== id)
    );
    if (conflictingTeam) {
      this.ui.highlightFormError('team-form-supervisor');
      this.ui.showToast(`Peringatan: Pengawas ${supervisorName} sudah memimpin ${conflictingTeam.name}! Satu pengawas hanya boleh memimpin 1 regu.`, 'warning');
      return;
    }

    if (!contact || contact.length < 6) {
      this.ui.highlightFormError('team-form-contact');
      this.ui.showToast('Peringatan: Nomor Kontak / WhatsApp Lapangan wajib diisi dengan benar (min 6 digit)!', 'warning');
      return;
    }

    const memberValidation = this.ui.validateTeamFormMembers();
    if (!memberValidation.valid) {
      if (memberValidation.inputEl) {
        this.ui.highlightInputElement(memberValidation.inputEl);
      }
      this.ui.showToast(`Peringatan: ${memberValidation.error}`, 'warning');
      return;
    }

    const members = memberValidation.members;
    // Format roster string from member list
    const memberRoster = members.map((mName, idx) => `${idx + 1}. ${mName}`).join(', ');
    const membersCount = members.length;

    const teamData = {
      name,
      specialization,
      baseLocation: baseLocation || 'Posko Operasional DLHP',
      supervisor,
      supervisorId,
      contact,
      members,
      membersCount,
      memberRoster,
      vehicle: vehicle || 'Truk Operasional',
      status,
      equipment: equipment || '3x Mesin Potong Rumput, 1x Water Jet, APD & Rambu K3',
      assignedSegments,
      assignedSegment: assignedSegments.length > 0 ? assignedSegments.join(', ') : '-'
    };

    try {
      if (id) {
        // Langsung kirim ke server melalui updateTeam (PATCH) dan ambil data yang diubah saja
        const updatedTeam = await api.updateTeam(id, teamData);
        this.ui.showToast(`Profil [${id}] ${updatedTeam.name || name} (${updatedTeam.membersCount || membersCount} Buruh) berhasil diperbarui!`, 'success');

        // Ambil data yang diubah saja & mutasikan state memori lokal secara presisi
        if (Array.isArray(this.activeTeams)) {
          const idx = this.activeTeams.findIndex(t => t.id === id);
          if (idx !== -1) {
            this.activeTeams[idx] = { ...this.activeTeams[idx], ...updatedTeam };
          } else {
            this.activeTeams.push(updatedTeam);
          }
        }

        // Sinkronkan nama & pengawas regu pada activeTasks yang berada di memori
        if (Array.isArray(this.activeTasks)) {
          this.activeTasks.forEach(t => {
            if (t.teamId === id) {
              if (updatedTeam.name) t.teamName = updatedTeam.name;
              if (updatedTeam.supervisor && ['in_progress', 'ready', 'scheduled', 'waiting_approval', 'pending'].includes(t.status)) {
                t.supervisor = updatedTeam.supervisor;
                if (updatedTeam.supervisorId) t.supervisorId = updatedTeam.supervisorId;
              }
            }
          });
        }

        // Sinkronkan nama regu pada activeSegments yang berada di memori
        if (Array.isArray(this.activeSegments)) {
          this.activeSegments.forEach(seg => {
            if (Array.isArray(seg.assignedTeams)) {
              let segMatched = false;
              seg.assignedTeams.forEach(at => {
                if (at && at.id === id) {
                  if (updatedTeam.name) at.name = updatedTeam.name;
                  if (updatedTeam.supervisor) at.supervisor = updatedTeam.supervisor;
                  if (updatedTeam.supervisorId) at.supervisorId = updatedTeam.supervisorId;
                  segMatched = true;
                }
              });
              if (segMatched) {
                seg.assignedTo = seg.assignedTeams.map(t => t.name).join(', ') || 'Belum Ditugaskan';
              }
            }
          });
        }

        this.ui.closeTeamModal();

        // Re-render UI views dengan data yang diubah saja tanpa trigger full server pull yang basi
        const filteredSegments = (typeof this.getFilteredSegments === 'function') ? this.getFilteredSegments() : this.activeSegments;
        const filteredLogs = (typeof this.getFilteredLogs === 'function') ? this.getFilteredLogs() : this.activeLogs;

        this.ui.renderFleetHub(this.activeTeams, filteredSegments, filteredLogs, this.fleetFilter, this.activeTasks);
        this.ui.updateKPIs(filteredSegments, filteredLogs, this.activeTeams);
        if (this.charts) {
          this.charts.update(filteredSegments, filteredLogs, this.activeTeams, false, this.tableState?.leaderboard, this.activeTasks);
        }
        if (typeof this.ui.renderDrawerActiveTeams === 'function') {
          this.ui.renderDrawerActiveTeams(this.activeTeams, this.activeTasks);
        }
      } else {
        // Create new team: kirim langsung ke server & ambil data yang baru dibuat saja
        const newTeam = await api.createTeam(teamData);
        this.ui.showToast(`Regu baru [${newTeam.id}] ${newTeam.name} (${newTeam.membersCount || membersCount} Buruh) berhasil didaftarkan!`, 'success');
        this.ui.closeTeamModal();

        // Mutasikan state memori lokal secara presisi tanpa trigger full server pull
        if (Array.isArray(this.activeTeams)) {
          if (!this.activeTeams.some(t => t.id === newTeam.id)) {
            this.activeTeams.push(newTeam);
          }
        }
        if (Array.isArray(newTeam.assignedSegments) && Array.isArray(this.activeSegments)) {
          this.activeSegments.forEach(seg => {
            if (newTeam.assignedSegments.includes(seg.id)) {
              if (!Array.isArray(seg.assignedTeams)) seg.assignedTeams = [];
              if (!seg.assignedTeams.some(t => t.id === newTeam.id)) {
                seg.assignedTeams.push({
                  id: newTeam.id,
                  name: newTeam.name,
                  supervisor: newTeam.supervisor || '-',
                  supervisorId: newTeam.supervisorId || null
                });
                seg.assignedTo = seg.assignedTeams.map(t => t.name).join(', ') || 'Belum Ditugaskan';
              }
            }
          });
        }

        const filteredSegments = (typeof this.getFilteredSegments === 'function') ? this.getFilteredSegments() : this.activeSegments;
        const filteredLogs = (typeof this.getFilteredLogs === 'function') ? this.getFilteredLogs() : this.activeLogs;

        this.ui.renderFleetHub(this.activeTeams, filteredSegments, filteredLogs, this.fleetFilter, this.activeTasks);
        this.ui.updateKPIs(filteredSegments, filteredLogs, this.activeTeams);
        if (this.charts) {
          this.charts.update(filteredSegments, filteredLogs, this.activeTeams, false, this.tableState?.leaderboard, this.activeTasks);
        }
        if (typeof this.ui.renderDrawerActiveTeams === 'function') {
          this.ui.renderDrawerActiveTeams(this.activeTeams, this.activeTasks);
        }
      }
    } catch (err) {
      console.error("Gagal menyimpan data regu:", err);
      this.ui.showToast(`Gagal menyimpan regu: ${err.message}`, 'error');
    }
  }

  confirmDeleteTeam(teamId) {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Hanya Admin / Super Admin yang berhak menghapus data regu!', 'error');
      return;
    }
    const team = (this.activeTeams || []).find(t => t.id === teamId);
    if (!team) {
      this.ui.showToast(`Regu [${teamId}] tidak ditemukan!`, 'error');
      return;
    }
    this.ui.openDeleteTeamModal(team);
  }

  closeDeleteTeamModal() {
    this.ui.closeDeleteTeamModal();
  }

  async executeDeleteTeam(teamId) {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Hanya Admin / Super Admin yang berhak menghapus data regu!', 'error');
      return;
    }
    try {
      await api.deleteTeam(teamId);
      this.ui.closeDeleteTeamModal();
      this.ui.showToast(`Regu [${teamId}] berhasil dihapus dari sistem!`, 'success');

      // Mutasikan state memori lokal secara presisi tanpa trigger full server pull
      if (Array.isArray(this.activeTeams)) {
        this.activeTeams = this.activeTeams.filter(t => t.id !== teamId);
      }
      if (Array.isArray(this.activeSegments)) {
        this.activeSegments.forEach(seg => {
          if (Array.isArray(seg.assignedTeams) && seg.assignedTeams.some(t => t && t.id === teamId)) {
            seg.assignedTeams = seg.assignedTeams.filter(t => t && t.id !== teamId);
            seg.assignedTo = seg.assignedTeams.length > 0 ? seg.assignedTeams.map(t => t.name).join(', ') : 'Belum Ditugaskan';
            if (Array.isArray(seg.teamIds)) seg.teamIds = seg.teamIds.filter(id => id !== teamId);
            if (seg.teamId === teamId) seg.teamId = seg.teamIds[0] || '';
          }
        });
      }

      const filteredSegments = (typeof this.getFilteredSegments === 'function') ? this.getFilteredSegments() : this.activeSegments;
      const filteredLogs = (typeof this.getFilteredLogs === 'function') ? this.getFilteredLogs() : this.activeLogs;

      this.ui.renderFleetHub(this.activeTeams, filteredSegments, filteredLogs, this.fleetFilter, this.activeTasks);
      this.ui.updateKPIs(filteredSegments, filteredLogs, this.activeTeams);
      if (this.charts) {
        this.charts.update(filteredSegments, filteredLogs, this.activeTeams, false, this.tableState?.leaderboard, this.activeTasks);
      }
      if (typeof this.ui.renderDrawerActiveTeams === 'function') {
        this.ui.renderDrawerActiveTeams(this.activeTeams, this.activeTasks);
      }
    } catch (err) {
      console.error("Gagal menghapus regu:", err);
      this.ui.showToast(`Gagal menghapus regu: ${err.message}`, 'error');
    }
  }

  /**
   * Hitung metrik kinerja & indeks efisiensi regu secara objektif & tersinkronisasi data riil.
   * Tidak ada formula buatan/offset baseline statis.
   * - 0% (Belum Ada Tugas) jika belum pernah ada tugas/log.
   * - 0% (Dalam Pengerjaan) jika tugas masih berjalan dan belum ada hasil valid.
   * - Sinkron proporsional berdasarkan Tugas Selesai (45%), Capaian Jarak (35%), & Validasi QA/QC (20%).
   */
  calculateTeamPerformance(team, workLogs = null, customTasks = null) {
    if (!team) return { efficiency: 0, completedKm: 0, activeTasksCount: 0, hasActiveTask: false, totalTasks: 0, completedTasks: 0, approvedLogs: 0 };

    const logs = workLogs || this.activeLogs || [];
    const tasks = customTasks || this.activeTasks || [];
    const teamIdNorm = String(team.id || '').trim().toLowerCase();
    const teamNameNorm = String(team.name || '').trim().toLowerCase();

    // 1. Filter tugas yang teralokasi ke regu ini
    const teamTasks = tasks.filter(t => 
      (t.teamId && String(t.teamId).trim().toLowerCase() === teamIdNorm) ||
      (t.teamName && String(t.teamName).trim().toLowerCase() === teamNameNorm)
    );

    const totalTasks = teamTasks.length;
    const completedTasks = teamTasks.filter(t => t.status === 'completed' || t.status === 'approved').length;
    const inProgressTasks = teamTasks.filter(t => ['in_progress', 'scheduled', 'ready', 'waiting_approval', 'pending'].includes(t.status)).length;

    // 2. Filter riwayat log pengerjaan aktual dari lapangan
    const teamLogs = logs.filter(l => 
      (l.teamId && String(l.teamId).trim().toLowerCase() === teamIdNorm) ||
      (l.teamName && String(l.teamName).trim().toLowerCase() === teamNameNorm)
    );

    let completedMeters = 0;
    let approvedLogsCount = 0;
    let pendingLogsCount = 0;

    teamLogs.forEach(l => {
      if (l.status === 'approved') {
        completedMeters += (Number(l.distanceMeters) || 0);
        approvedLogsCount++;
      } else if (l.status === 'in_progress' || l.status === 'waiting_approval' || l.status === 'pending_approval') {
        pendingLogsCount++;
      }
    });

    const completedKm = completedMeters / 1000;
    const activeTasksCount = totalTasks > 0 ? inProgressTasks : pendingLogsCount;
    const hasActiveTask = activeTasksCount > 0;

    // Total target panjang dari penugasan (meter)
    const targetMeters = teamTasks.reduce((sum, t) => sum + (Number(t.targetLengthMeter) || 0), 0);

    // 3. Kalkulasi Indeks Efisiensi Sinkron
    let efficiency = 0;
    let statusText = 'Belum Ada Tugas';
    let subColor = '#64748b';
    let valColor = '#94a3b8';
    let bg = 'rgba(148, 163, 184, 0.05)';
    let border = 'rgba(148, 163, 184, 0.15)';
    let tooltip = 'Regu siaga dan belum menerima alokasi tugas atau log terverifikasi';

    if (totalTasks === 0 && teamLogs.length === 0) {
      // Benar-benar belum ada data tugas maupun pengerjaan
      efficiency = 0;
      statusText = 'Belum Ada Tugas';
      subColor = '#64748b';
      valColor = '#94a3b8';
      bg = 'rgba(148, 163, 184, 0.05)';
      border = 'rgba(148, 163, 184, 0.15)';
      tooltip = 'Regu belum memiliki alokasi penugasan. Indeks efisiensi 0% (Siaga).';
    } else if (totalTasks > 0) {
      const taskRate = completedTasks / totalTasks;
      const distRate = targetMeters > 0 ? Math.min(1.0, completedMeters / targetMeters) : taskRate;
      const qaRate = teamLogs.length > 0 ? (approvedLogsCount / teamLogs.length) : taskRate;

      // Bobot metrik: Tugas Selesai 45%, Capaian Jarak Target 35%, Kualitas QA/QC 20%
      efficiency = Math.min(100, Math.max(0, Math.round((taskRate * 0.45 + distRate * 0.35 + qaRate * 0.20) * 100)));

      if (efficiency === 0) {
        statusText = `${inProgressTasks} Tugas Berjalan`;
        subColor = '#f59e0b';
        valColor = '#fbbf24';
        bg = 'rgba(245, 158, 11, 0.05)';
        border = 'rgba(245, 158, 11, 0.2)';
        tooltip = `${inProgressTasks} tugas aktif sedang dikerjakan. Belum ada capaian selesai.`;
      } else if (efficiency >= 85) {
        statusText = `${completedTasks}/${totalTasks} Selesai • ${completedKm.toFixed(1)} km`;
        subColor = '#10b981';
        valColor = '#34d399';
        bg = 'rgba(16, 185, 129, 0.06)';
        border = 'rgba(16, 185, 129, 0.2)';
        tooltip = `Efisiensi Prima: ${completedTasks} dari ${totalTasks} tugas selesai (${approvedLogsCount} log QA disetujui)`;
      } else {
        statusText = `${completedTasks}/${totalTasks} Selesai • ${completedKm.toFixed(1)} km`;
        subColor = '#38bdf8';
        valColor = '#38bdf8';
        bg = 'rgba(56, 189, 248, 0.06)';
        border = 'rgba(56, 189, 248, 0.2)';
        tooltip = `Efisiensi Sinkron: ${completedTasks} dari ${totalTasks} tugas selesai (${efficiency}%)`;
      }
    } else {
      // Ada log kerja yang masuk mandiri tanpa tiket tugas formal
      const qaRate = approvedLogsCount / teamLogs.length;
      efficiency = Math.min(100, Math.max(0, Math.round(qaRate * 100)));
      statusText = `${approvedLogsCount}/${teamLogs.length} Log Valid`;
      subColor = efficiency >= 85 ? '#10b981' : '#38bdf8';
      valColor = efficiency >= 85 ? '#34d399' : '#38bdf8';
      bg = efficiency >= 85 ? 'rgba(16, 185, 129, 0.06)' : 'rgba(56, 189, 248, 0.06)';
      border = efficiency >= 85 ? 'rgba(16, 185, 129, 0.2)' : 'rgba(56, 189, 248, 0.2)';
      tooltip = `Efisiensi QA Lapangan: ${approvedLogsCount} dari ${teamLogs.length} log disetujui`;
    }

    return {
      efficiency,
      completedKm,
      activeTasksCount,
      totalTasks,
      completedTasks,
      approvedLogsCount,
      totalLogsCount: teamLogs.length,
      hasActiveTask,
      statusText,
      subColor,
      valColor,
      bg,
      border,
      tooltip
    };
  }

  // =========================================================================
  // USER MANAGEMENT (RBAC) ACTIONS
  // =========================================================================

  openUserModal(userId = null) {
    if (this.currentUser && this.currentUser.role !== 'super_admin') {
      this.ui.showToast('Akses Ditolak: Hanya Super Admin yang dapat mengelola akun', 'error');
      return;
    }
    if (userId && this.activeUsers) {
      const user = this.activeUsers.find(u => u.id === userId);
      if (user && user.role === 'super_admin') {
        this.viewUserDetail(userId);
        return;
      }
    }
    this.ui.openUserModal(userId);
  }

  viewUserDetail(userId) {
    if (this.currentUser && this.currentUser.role !== 'super_admin') {
      this.ui.showToast('Akses Ditolak: Hanya Super Admin yang dapat melihat detail akun', 'error');
      return;
    }
    this.ui.viewUserDetail(userId);
  }

  closeUserDetailModal() {
    this.ui.closeUserDetailModal();
  }

  closeUserModal() {
    this.ui.closeUserModal();
  }

  updateRoleCardSelection(role) {
    this.ui.updateRoleCardSelection(role);
  }

  toggleUsersGuide(forceState = null) {
    this.ui.toggleUsersGuide(forceState);
  }

  async saveUserForm(event) {
    if (event && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    const activeUser = this.currentUser || api.getCurrentUser();
    if (!activeUser || activeUser.role !== 'super_admin') {
      this.ui.showToast('Akses Ditolak: Hanya Super Administrator yang dapat mengelola akun', 'error');
      return;
    }

    const submitBtn = (event?.target && event.target.querySelector ? event.target.querySelector('button[type="submit"]') : null) || document.querySelector('.btn-modal-save');
    const originalBtnHtml = submitBtn ? submitBtn.innerHTML : null;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.style.opacity = '0.7';
      submitBtn.innerHTML = '<span>⏳</span>';
    }

    try {
      const id = (document.getElementById('user-form-id')?.value || document.getElementById('user-id-input')?.value || '').trim();
      const role = document.querySelector('input[name="user-role-select"]:checked')?.value || 'pengawas';
      
      // Super Admin accounts cannot be added or created
      if (role === 'super_admin') {
        this.ui.showToast('Akses Ditolak: Akun jenis Super Admin tidak dapat ditambahkan!', 'error');
        return;
      }

      // Super Admin accounts cannot be edited
      if (id) {
        if (id === 'USR-001') {
          this.ui.showToast('Akses Ditolak: Akun Super Admin Utama tidak dapat diedit!', 'error');
          return;
        }
        const targetUser = (this.activeUsers || []).find(u => u.id === id);
        if (targetUser && (targetUser.role === 'super_admin' || targetUser.username === 'superadmin')) {
          this.ui.showToast('Akses Ditolak: Akun Super Admin tidak dapat diedit!', 'error');
          return;
        }
      }
      
      const name = (document.getElementById('user-form-name')?.value || document.getElementById('user-name-input')?.value || '').trim();
      const username = (document.getElementById('user-form-username')?.value || document.getElementById('user-username-input')?.value || '').trim();
      const email = (document.getElementById('user-form-email')?.value || document.getElementById('user-email-input')?.value || '').trim();
      const phone = (document.getElementById('user-form-phone')?.value || document.getElementById('user-phone-input')?.value || '').trim();
      const department = (document.getElementById('user-form-department')?.value || document.getElementById('user-department-input')?.value || '').trim();
      const password = (document.getElementById('user-form-password')?.value || document.getElementById('user-password-input')?.value || '').trim();
      const isStatusActive = document.getElementById('user-form-status') ? document.getElementById('user-form-status').checked : true;

      if (!name || !username) {
        this.ui.showToast('Nama Lengkap dan Username wajib diisi!', 'warning');
        return;
      }

      const usernameRegex = /^[a-zA-Z0-9._-]{3,50}$/;
      if (!usernameRegex.test(username)) {
        this.ui.showToast('Username hanya boleh 3-50 karakter (huruf, angka, titik, underscore, dash)!', 'warning');
        return;
      }

      if (email) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
          this.ui.showToast('Format email tidak valid!', 'warning');
          return;
        }
      }

      const userData = {
        name,
        username,
        email,
        phone,
        department,
        role,
        status: isStatusActive ? 'active' : 'inactive'
      };

      if (id) {
        // Only attach password if user filled it in
        if (password) {
          if (password.length < 6) {
            this.ui.showToast('Password baru minimal 6 karakter!', 'warning');
            return;
          }
          userData.password = password;
        }
        await api.updateUser(id, userData);
        this.ui.showToast(`Akun ${userData.username} berhasil diperbarui!`, 'success');
      } else {
        // For new users, use provided password or system default
        userData.password = password || 'berem2026';
        await api.createUser(userData);
        this.ui.showToast(`Akun ${userData.username} berhasil didaftarkan!`, 'success');
      }

      this.activeUsers = await api.getUsers();
      this.ui.renderUsersTable(this.activeUsers, this.pagination.users, this.usersFilter);
      this.closeUserModal();
    } catch (err) {
      console.error("Gagal menyimpan data pengguna:", err);
      this.ui.showToast(`Gagal menyimpan pengguna: ${err.message}`, 'error');
    } finally {
      if (submitBtn && originalBtnHtml) {
        submitBtn.disabled = false;
        submitBtn.style.opacity = '1';
        submitBtn.innerHTML = originalBtnHtml;
      }
    }
  }

  async deleteUserPrompt(userId) {
    if (this.currentUser && this.currentUser.role !== 'super_admin') {
      this.ui.showToast('Akses Ditolak: Hanya Super Admin yang dapat menghapus akun', 'error');
      return;
    }
    const user = this.activeUsers.find(u => u.id === userId);
    if (!user) return;
    
    // Protect Super Admin root and current active session from deletion
    if (user.role === 'super_admin' && (user.id === 'USR-001' || user.username === 'superadmin')) {
      this.ui.showToast('Akses Ditolak: Akun Super Admin Utama tidak dapat dihapus!', 'error');
      return;
    }
    if (this.currentUser && (user.id === this.currentUser.id || user.username === this.currentUser.username)) {
      this.ui.showToast('Akses Ditolak: Anda tidak dapat menghapus akun Anda sendiri!', 'error');
      return;
    }

    const confirmed = await this.ui.showConfirmModal({
      title: 'Hapus Akun Pengguna',
      message: `AWAS: Apakah Anda yakin ingin menghapus akun ${user.name} (${user.username} - ${user.roleLabel || user.role}) secara permanen? Akun tidak akan dapat dipulihkan kembali.`,
      confirmText: 'Hapus Pengguna',
      confirmColor: '#ef4444',
      icon: '🗑️'
    });

    if (confirmed) {
      try {
        await api.deleteUser(userId);
        this.activeUsers = await api.getUsers();
        this.ui.renderUsersTable(this.activeUsers, this.pagination.users, this.usersFilter);
        this.ui.showToast(`Akun ${user.username} (${user.name}) berhasil dihapus`, 'success');
      } catch (err) {
        console.error("Gagal menghapus pengguna:", err);
        this.ui.showToast(`Gagal menghapus pengguna: ${err.message}`, 'error');
      }
    }
  }

  async resetUserPasswordPrompt(userId) {
    if (this.currentUser && this.currentUser.role !== 'super_admin') return;
    const user = this.activeUsers.find(u => u.id === userId);
    if (!user) return;

    if (user.role === 'super_admin') {
      this.ui.showToast('Akses Ditolak: Password akun Super Admin tidak dapat di-reset!', 'error');
      return;
    }

    const confirmed = await this.ui.showConfirmModal({
      title: 'Reset Password Akun',
      message: `Reset password akun ${user.username} (${user.name}) kembali ke kata sandi bawaan (berem2026)?`,
      confirmText: 'Reset Password',
      confirmColor: '#f59e0b',
      icon: '🔑'
    });

    if (confirmed) {
      try {
        await api.resetUserPassword(userId, 'berem2026');
        this.activeUsers = await api.getUsers();
        this.ui.renderUsersTable(this.activeUsers, this.pagination.users, this.usersFilter);
        this.ui.showToast(`Password ${user.username} berhasil di-reset menjadi berem2026`, 'success');
      } catch (err) {
        console.error("Gagal reset password:", err);
        this.ui.showToast(`Gagal reset password: ${err.message}`, 'error');
      }
    }
  }

  setUsersRolePreset(role) {
    this.usersFilter.role = role;
    this.usersFilter.keyword = '';
    const searchInput = document.getElementById('users-filter-search') || document.getElementById('search-users-input');
    if (searchInput) searchInput.value = '';
    
    // Update pills UI
    ['all', 'super_admin', 'admin', 'pengawas', 'pimpinan'].forEach(r => {
      const el = document.getElementById(`preset-user-${r}`);
      if (el) el.classList.toggle('active', r === role);
    });

    this.pagination.users.page = 1;
    this.ui.renderUsersTable(this.activeUsers, this.pagination.users, this.usersFilter);
  }

  async resetUsersFilters() {
    this.setUsersRolePreset('all');
    const searchInput = document.getElementById('users-filter-search') || document.getElementById('search-users-input');
    if (searchInput) searchInput.value = '';
    const btnClear = document.getElementById('btn-clear-users-search');
    if (btnClear) btnClear.style.display = 'none';
    this.usersFilter.keyword = '';
    this.ui.showToast('Memuat ulang data pengguna...', 'info');
    await this.refreshData();
  }

}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      const app = new BeremEnterpriseApp();
      window.beremApp = app;
      window.downloadAmbonTilesModal = () => app.downloadAmbonTilesModal();
      app.init();
    });
  } else {
    const app = new BeremEnterpriseApp();
    window.beremApp = app;
    window.downloadAmbonTilesModal = () => app.downloadAmbonTilesModal();
    app.init();
  }
}
