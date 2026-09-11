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

class BeremEnterpriseApp {
  constructor() {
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
      users: { page: 1, limit: 10 }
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

    // 0. Register Enterprise GIS Tile Cache Service Worker (0ms Tile Reload & Offline Support)
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js')
        .then(() => console.log("⚡ Enterprise GIS Tile Cache Service Worker Terpasang!"))
        .catch(err => console.warn("ServiceWorker registration:", err));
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
    this.isSyncing = true;
    this.updateSyncStatusUI(true);

    // [CLOUD-FIRST] Selalu tarik data terbaru dari Cloudflare KV saat online
    // agar Admin/Pimpinan tidak melihat data stale dari IndexedDB lokal.
    const isRemote = (
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1' &&
      window.location.protocol !== 'file:'
    );
    if (!options?.localOnly && navigator.onLine && isRemote) {
      try {
        await api.syncFromCloudflare();
        this._lastCloudSyncAt = new Date();
        this._updateCloudSyncIndicator();
      } catch (_syncErr) {
        // Jika cloud pull gagal, lanjutkan dengan data lokal
        console.warn('⚠️ [App] Cloud pull gagal, fallback ke data lokal IndexedDB.');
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
          if (t.directiveIssuedBy === 'Kepala Dinas PUPR Kota Ambon' || t.directiveIssuedBy === 'Pimpinan') {
            t.directiveIssuedBy = 'Admin Pusat Berem';
          }
          if (t.executiveDirectives) {
            if (t.executiveDirectives.issuedBy === 'Kepala Dinas PUPR Kota Ambon' || t.executiveDirectives.issuedBy === 'Pimpinan') {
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
      if (!curr || !curr.role || curr.role === 'Administrator' || !['super_admin', 'admin', 'pengawas', 'pimpinan'].includes(curr.role)) {
        const isLocalStatic = (
          window.location.hostname === '127.0.0.1' ||
          window.location.hostname === 'localhost' ||
          window.location.protocol === 'file:'
        );

        if (!isLocalStatic && !curr?.token) {
          console.warn('🔒 Sesi tidak valid atau telah berakhir. Mengalihkan ke login...');
          window.location.href = './index.html';
          return;
        }

        // Fallback aman khusus lingkungan debug lokal
        curr = this.activeUsers.find(u => u.role === 'super_admin') || {
          id: "USR-001",
          username: "superadmin",
          name: "Super Administrator (Pusat Kendali)",
          role: "super_admin",
          roleLabel: "Super Admin",
          email: "superadmin@berem.ambon.go.id",
          phone: "0811-4400-0001",
          status: "active",
          avatar: "👑",
          department: "Pusat Kendali PUPR",
          token: "local_dev_token_" + Date.now(),
          createdAt: "2026-08-01 08:00:00",
          lastLogin: new Date().toISOString().replace('T', ' ').substring(0, 19)
        };
        api.setCurrentUser(curr);
      }
      this.currentUser = curr;

      // 🔒 Pengawas hanya memiliki hak akses pada portal pengawas.html
      if (this.currentUser && this.currentUser.role === 'pengawas') {
        const currentFile = window.location.pathname.split('/').pop() || '';
        if (currentFile !== 'pengawas.html') {
          console.warn('🔒 Pengawas hanya memiliki izin akses pada Portal Pengawas Lapangan (pengawas.html).');
          window.location.href = './pengawas.html';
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
    } catch (err) {
      console.error("Gagal sinkronisasi data:", err);
      this.ui.showToast("Gagal memperbarui data dari storage", "error");
    } finally {
      this.isSyncing = false;
      this.updateSyncStatusUI(false);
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
      if (this.currentUser && this.currentUser.role !== 'super_admin') {
        this.ui.showToast('Akses Ditolak: Jejak Audit Log hanya dapat diakses oleh Super Admin!', 'error');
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
      sessionStorage.removeItem('berem_gis_user');
      localStorage.removeItem('berem_gis_user');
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

  async openPetugasSimulatorModal(defaultTaskId = null, defaultSegmentId = null) {
    const tasks = this.activeTasks || (await api.getTasks()) || [];
    const segments = this.activeSegments || (await api.getSegments()) || [];
    const teams = this.activeTeams || (await api.getTeams()) || [];

    const taskSelect = document.getElementById('petugas-task-select');
    const segSelect = document.getElementById('petugas-segment-select');
    const teamSelect = document.getElementById('petugas-team-select');

    // 1. Populate Teams
    if (teamSelect) {
      teamSelect.innerHTML = teams.map(t => 
        `<option value="${t.name}" data-team-id="${t.id}" data-supervisor="${t.supervisor || ''}">${t.name} (${t.supervisor || 'Mandor Lapangan'})</option>`
      ).join('');
    }

    // 2. Populate Segments (for direct mode)
    if (segSelect) {
      segSelect.innerHTML = segments.map(s =>
        `<option value="${s.id}" data-len="${s.lengthMeter || 1000}" data-cat="${s.category || 'Potong Rumput'}" data-name="${s.name || s.id}">
          ${s.id}: ${s.name || 'Ruas Jalan'} (${(s.lengthMeter || 1000).toLocaleString('id-ID')} m)
        </option>`
      ).join('');
      if (defaultSegmentId) segSelect.value = defaultSegmentId;
    }

    // 3. Populate SPK / Tasks
    const activeTasks = tasks.filter(t => t.status !== 'approved' && t.status !== 'completed');
    if (taskSelect) {
      if (activeTasks.length > 0) {
        taskSelect.innerHTML = activeTasks.map(t => {
          const seg = segments.find(s => s.id === t.segmentId);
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

    // Determine initial mode: if active tasks exist and no specific segment requested, use 'spk'; else 'direct'
    const initialMode = (activeTasks.length > 0 && !defaultSegmentId) ? 'spk' : 'direct';
    this.setPetugasSourceMode(initialMode);

    // Initial submission type: daily_progress
    this.setPetugasSubmissionType('daily_progress');

    // Initial update of fields based on selection
    if (initialMode === 'spk') {
      this.handlePetugasTaskChange();
    } else {
      this.handlePetugasSegmentChange();
    }

    // Set default remarks if empty
    const remarks = document.getElementById('petugas-remarks');
    if (remarks && !remarks.value.trim()) {
      remarks.value = 'Bahu jalan telah bersih dan rapi sesuai SOP pemeliharaan.';
    }

    // Open Modal
    this.ui.openModal('modal-petugas-mobile');
  }

  openExportWizardModal() {
    this.ui.openModal('modal-export-wizard');
  }

  setApprovalMode(mode) {
    const select = document.getElementById('setting-approval-mode');
    if (select) select.value = mode;

    const cardManual = document.getElementById('card-approval-manual');
    const cardFast = document.getElementById('card-approval-fast_track');
    if (cardManual) cardManual.classList.toggle('active', mode === 'manual');
    if (cardFast) cardFast.classList.toggle('active', mode === 'fast_track');

    if (!this.activeSettings) this.activeSettings = {};
    if (!this.activeSettings.operations) this.activeSettings.operations = {};
    this.activeSettings.operations.approvalMode = mode;
    this.activeSettings.approvalMode = mode;

    this.ui.showToast(`Mode Persetujuan QA/QC diatur ke: ${mode === 'fast_track' ? '⚡ Fast-Track Auto Approval' : '⚖️ Strict Manual Approval'}`, 'info');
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
    const confirmed = await this.ui.showConfirmModal({
      title: 'Persetujuan Massal (Bulk Approval)',
      message: `Apakah Anda yakin ingin menyetujui sekaligus ${pendingLogs.length} berkas laporan pending? Tindakan ini akan memperbarui kemajuan segmen jalan terkait.`,
      confirmText: `Setujui ${pendingLogs.length} Laporan`,
      confirmColor: '#10b981',
      icon: '✅'
    });
    if (!confirmed) return;

    try {
      const approverName = this.currentUser?.name ? `${this.currentUser.name} (${this.currentUser.roleLabel || 'Verifikator'})` : 'Admin Pusat Kendali';
      for (const log of pendingLogs) {
        await api.approveWorkLog(log.id, approverName, 'Persetujuan Massal Meja Kendali (Bulk Approval)');
      }
      this.ui.showToast(`Sukses menyetujui ${pendingLogs.length} berkas laporan kerja!`, 'success');
      await this.refreshData();
      if (this.ui?.currentSelectedDetailTask) {
        await this.refreshOpenTaskDrawerIfMatches(this.ui.currentSelectedDetailTask.id);
      }
    } catch (err) {
      console.error("Gagal batch approve:", err);
      this.ui.showToast('Gagal memproses persetujuan berkas massal', 'error');
    }
  }

  setProductivityQuick(val) {
    this.ui.setProductivityQuick(val);
  }

  switchView(viewId) {
    this._currentView = viewId;
    this.ui.switchView(viewId);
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
          if (store) {
            api.pullStoreFromCloudflare(store).then(() => {
              this.debouncedRefreshData(50);
            }).catch(() => {});
          }
        }
      }
      this.debouncedRefreshData(300);
    });

    // 3. Sync Status Indicator (Connected / Reconnecting / Offline / Broadcast)
    window.addEventListener('berem:sync-status', (e) => {
      const status = e.detail?.status || 'connected';
      this.updateSyncStatusBadge(status);
    });

    // 4. Low-Frequency Fallback Polling (60s instead of aggressive polling since SSE handles real-time)
    setInterval(() => {
      if (!this.isSyncing) {
        this.debouncedRefreshData(100);
      }
    }, 60000);

    // 5. Global Keyboard Shortcuts (Esc closes side panel)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeTaskDetailSidePanel();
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
      await this.refreshData({ localOnly: true }); // Sudah sync, baca lokal saja
      if (this.ui) this.ui.showToast('✅ Sinkronisasi cloud selesai. Data terbaru ditampilkan.', 'success');
    } catch (err) {
      console.error('[App] Force sync gagal:', err);
      if (this.ui) this.ui.showToast('❌ Sinkronisasi cloud gagal. Periksa koneksi internet.', 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '🔄'; }
    }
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
      };
      dbSearchInput.addEventListener('input', (e) => {
        toggleClearBtn();
        this.filterEngine.setFilter('keyword', e.target.value);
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
        this.ui.renderCorridorCyclesDeck(filteredSegments, this.activeTasks, this.map, this.cyclesFilterKeyword, this.cyclesSortMode);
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
        defaultBy: 'Posko Siaga Darurat BKO Dinas PUPR',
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
        const selectedSegIds = Array.from(this.ui.assignSelectedSegmentIds || []);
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
          const primarySegId = selectedSegIds[0] || null;
          const primarySeg = (this.activeSegments || []).find(s => s.id === primarySegId);
          const primaryTeamId = selectedTeamIds[0] || null;
          const primaryTeam = (this.activeTeams || []).find(t => t.id === primaryTeamId);

          const updatedFields = {
            segmentId: primarySegId,
            segmentName: primarySeg ? (primarySeg.name || primarySeg.roadName) : undefined,
            teamId: primaryTeamId,
            teamName: primaryTeam ? primaryTeam.name : undefined,
            priority: priority,
            taskType: taskType,
            category: selectedCategories[0] || 'Potong Rumput',
            categories: selectedCategories,
            assignedDate: startTimeInput ? startTimeInput.split('T')[0] : undefined,
            dueDate: dueDate,
            targetLengthMeter: primarySeg ? (primarySeg.lengthMeter || 1000) : undefined,
            staRange: primarySeg ? `${primarySeg.staStart || 'STA 0'} s/d ${primarySeg.staEnd || ''}` : undefined,
            instructions: notes || directiveNote || '',
            notes: notes || directiveNote || '',
            directiveIssuedBy: (directiveIssuedBy && directiveIssuedBy.trim() && directiveIssuedBy !== 'Kepala Dinas PUPR Kota Ambon') ? directiveIssuedBy.trim() : 'Admin Pusat Berem',
            hotspotLocation: hotspotLocation,
            directiveNote: directiveNote,
            executiveDirectives: {
              hasDirective: taskType === 'LEADERSHIP_URGENT' || taskType === 'EMERGENCY_BKO' || !!directiveIssuedBy,
              issuedBy: (directiveIssuedBy && directiveIssuedBy.trim() && directiveIssuedBy !== 'Kepala Dinas PUPR Kota Ambon') ? directiveIssuedBy.trim() : 'Admin Pusat Berem',
              instructionNote: directiveNote || '',
              hotspotLocation: hotspotLocation || '',
              targetDate: dueDate || ''
            },
            _source: 'admin_edit'
          };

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
                category: categoryLabel,
                categories: selectedCategories,
                priority,
                assignedDate: startTimeInput ? startTimeInput.split('T')[0] : (new Date().toISOString().split('T')[0]),
                startTime: startTimeInput || new Date().toISOString(),
                dueDate: dueDate,
                targetLengthMeter,
                duration: durationLabel,
                directiveIssuedBy: (directiveIssuedBy && directiveIssuedBy.trim() && directiveIssuedBy !== 'Kepala Dinas PUPR Kota Ambon') ? directiveIssuedBy.trim() : 'Admin Pusat Berem',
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
                category: categoryLabel,
                categories: selectedCategories,
                priority,
                assignedDate: startTimeInput ? startTimeInput.split('T')[0] : (new Date().toISOString().split('T')[0]),
                startTime: startTimeInput || new Date().toISOString(),
                dueDate: dueDate,
                targetLengthMeter,
                duration: durationLabel,
                directiveIssuedBy: (directiveIssuedBy && directiveIssuedBy.trim() && directiveIssuedBy !== 'Kepala Dinas PUPR Kota Ambon') ? directiveIssuedBy.trim() : 'Admin Pusat Berem',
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

          await this.refreshData();
          this.ui.closeModal('modal-confirm-assign-spk');
          this.ui.closeModal('modal-task-assign');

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
        const name = document.getElementById('adv-seg-name').value.trim();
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

        const distanceMeter = this.ui.advCalculatedDistance;
        let coords = this.ui.advCalculatedCoordinates;

        if (!coords || coords.length < 2 || distanceMeter <= 0) {
          this.ui.showToast("Pilih titik koordinat di peta terlebih dahulu hingga rute jalan terkalkulasi!", "warning");
          return;
        }

        const primaryCat = checkedActs[0];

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
            coordinates: coords.map(([lat, lng]) => [Number(lng.toFixed(6)), Number(lat.toFixed(6))])
          }
        };

        // Build structured list of every selected point clicked by user
        const waypointNodes = this.ui.advPoints.map((pt, idx) => ({
          no: idx + 1,
          lat: Number(pt[0].toFixed(6)),
          lng: Number(pt[1].toFixed(6)),
          label: idx === 0 ? `STA 0+000 (${subDistrict})` : (idx === this.ui.advPoints.length - 1 ? `STA +${Math.round(distanceMeter)}m (${subDistrict})` : `Titik Penanda ${idx + 1}`),
          isStart: idx === 0,
          isEnd: idx === this.ui.advPoints.length - 1
        }));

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

        const segId = document.getElementById('adv-seg-id')?.value?.trim();
        const selectedTeamId = document.getElementById('adv-seg-team')?.value || null;
        const selectedTeam = selectedTeamId ? (this.activeTeams || []).find(t => t.id === selectedTeamId) : null;

        if (segId) {
          // --- EDIT MODE ---
          const existingSeg = (this.activeSegments || []).find(s => s.id === segId);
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
            updateData.waypoints = this.ui.advPoints;
            updateData.waypointNodes = waypointNodes;
            updateData.clickedPointsCount = this.ui.advPoints.length;
            updateData.geojson = geojson;
          }

          await api.updateSegment(segId, updateData);
          if (selectedTeamId) {
            await api.syncTeamStatus(selectedTeamId);
          }

          this.ui.closeModal('modal-new-segment');
          this.ui.showToast(`Data ruas "${name}" [${segId}] berhasil diperbarui!`, 'success');
          await this.refreshData();
        } else {
          // --- CREATE MODE (Default lastWorkDate 20 hari yang lalu secara otomatis oleh API) ---
          await api.createSegment({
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

          if (selectedTeamId) {
            await api.syncTeamStatus(selectedTeamId);
          }

          this.ui.closeModal('modal-new-segment');
          this.ui.showToast(`Ruas baru "${name}" (${distanceMeter}m - Kec. ${district}, Kel. ${subDistrict}) berhasil disimpan!`, 'success');
          await this.refreshData();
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
          this.ui.showToast('Validasi Gagal: Batas hari harus berurutan (Bersih < Menurun < Atensi <= Kritis)!', 'warning');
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
            lineWeight: parseInt(document.getElementById('setting-line-weight').value) || 6,
            defaultBasemap: document.getElementById('setting-default-basemap').value,
            defaultZoom: parseInt(document.getElementById('setting-default-zoom').value) || 13
          },
          operational: {
            dailyProductivityMeter: parseInt(document.getElementById('setting-productivity-target').value) || 100,
            approvalMode: document.getElementById('setting-approval-mode').value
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
                await api.addAuditLog("Pulihkan Database", `Memulihkan database dari file backup [${file.name}]`, "Admin Root");
                await this.refreshData();
                this.ui.closeModal('modal-system-settings');
                this.ui.showToast('Database berhasil dipulihkan dari backup JSON!', 'success');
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

    const btnResetDemo = document.getElementById('btn-settings-reset-demo');
    if (btnResetDemo) {
      btnResetDemo.addEventListener('click', async () => {
        if (this.currentUser && this.currentUser.role !== 'super_admin') {
          this.ui.showToast('Akses Ditolak: Fitur reset basis data hanya dapat dilakukan oleh Super Admin!', 'error');
          return;
        }
        const confirmed = await this.ui.showConfirmModal({
          title: 'Reset Database Enterprise',
          message: 'PERINGATAN: Seluruh basis data dan akun akan direset ke kondisi awal demo enterprise. Tindakan ini tidak dapat dibatalkan.',
          confirmText: 'Reset Sekarang',
          confirmColor: '#ef4444',
          icon: '⚠️'
        });
        if (confirmed) {
          await api.resetData();
          await this.refreshData();
          this.ui.closeModal('modal-system-settings');
          this.ui.showToast('Database berhasil direset ke kondisi default demo.', 'success');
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

    // Reset Demo Data Button
    const btnResetData = document.getElementById('btn-reset-demo-data');
    if (btnResetData) {
      btnResetData.addEventListener('click', async () => {
        if (this.currentUser && this.currentUser.role !== 'super_admin') {
          this.ui.showToast('Akses Ditolak: Fitur reset basis data hanya dapat dilakukan oleh Super Admin!', 'error');
          return;
        }
        const confirmed = await this.ui.showConfirmModal({
          title: 'Reset Basis Data',
          message: 'Reset seluruh data dan akun ke kondisi awal demo enterprise? Semua perubahan lokal akan dihapus.',
          confirmText: 'Reset Data',
          confirmColor: '#ef4444',
          icon: '⚠️'
        });
        if (confirmed) {
          try {
            this.ui.showToast("Mereset basis data ke kondisi awal...", "info");
            await api.resetData();
            await this.refreshData();
            this.ui.showToast("Database dan akun berhasil direset ke kondisi default.", "success");
          } catch (err) {
            console.error("Gagal mereset data:", err);
            this.ui.showToast(`Gagal mereset database: ${err.message}`, "error");
          }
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
    if (dbSearchInput) {
      dbSearchInput.value = this.filterEngine.filters.keyword || '';
      const dbSearchClearBtn = document.getElementById('btn-clear-db-search');
      if (dbSearchClearBtn) {
        dbSearchClearBtn.style.display = dbSearchInput.value.trim().length > 0 ? 'inline-flex' : 'none';
      }
    }
  }

  // =========================================================================
  // ENTERPRISE WORK LOG CREATOR / PETUGAS SIMULATOR HANDLERS
  // =========================================================================
  setPetugasSourceMode(mode) {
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
    const infoCard = document.getElementById('petugas-task-info-card');
    if (!taskSelect || !taskSelect.options || taskSelect.selectedIndex < 0) return;

    const opt = taskSelect.options[taskSelect.selectedIndex];
    if (!opt || !opt.value) {
      if (infoCard) infoCard.style.display = 'none';
      return;
    }

    const segId = opt.getAttribute('data-seg-id');
    const targetDist = parseInt(opt.getAttribute('data-dist')) || 1000;
    const cat = opt.getAttribute('data-cat') || 'Potong Rumput';
    const assignedTeam = opt.getAttribute('data-team') || '';

    const segment = (this.activeSegments || []).find(s => s.id === segId);
    const segName = segment ? segment.name : segId;

    if (infoCard) {
      infoCard.style.display = 'grid';
      this.ui.setText('petugas-info-segment-name', segName || '-');
      this.ui.setText('petugas-info-target-length', `${targetDist.toLocaleString('id-ID')} m`);
      this.ui.setText('petugas-info-category', cat);
      this.ui.setText('petugas-info-team', assignedTeam || '-');
    }

    const distInput = document.getElementById('petugas-distance');
    if (distInput) {
      distInput.value = targetDist;
      this.updatePetugasDistanceDisplay();
    }

    const catSelect = document.getElementById('petugas-category');
    if (catSelect && cat) catSelect.value = cat;

    const teamSelect = document.getElementById('petugas-team-select');
    if (teamSelect && assignedTeam) {
      for (let i = 0; i < teamSelect.options.length; i++) {
        if (teamSelect.options[i].value.includes(assignedTeam.split(' ')[0])) {
          teamSelect.selectedIndex = i;
          break;
        }
      }
    }

    const staInput = document.getElementById('petugas-sta');
    if (staInput) {
      staInput.value = `STA 00+000 - STA ${(targetDist / 1000).toFixed(3).replace('.', '+')}`;
    }

    this.handlePetugasUseSegmentCoords(segId);
    this.updatePetugasPhotos(segment);
  }

  handlePetugasSegmentChange() {
    const segSelect = document.getElementById('petugas-segment-select');
    if (!segSelect || !segSelect.options || segSelect.selectedIndex < 0) return;

    const opt = segSelect.options[segSelect.selectedIndex];
    if (!opt || !opt.value) return;

    const segId = opt.value;
    const len = parseInt(opt.getAttribute('data-len')) || 1000;
    const cat = opt.getAttribute('data-cat') || 'Potong Rumput';
    const segment = (this.activeSegments || []).find(s => s.id === segId);

    const distInput = document.getElementById('petugas-distance');
    if (distInput) {
      distInput.value = len;
      this.updatePetugasDistanceDisplay();
    }

    const catSelect = document.getElementById('petugas-category');
    if (catSelect && cat) catSelect.value = cat;

    const staInput = document.getElementById('petugas-sta');
    if (staInput) {
      staInput.value = `STA 00+000 - STA ${(len / 1000).toFixed(3).replace('.', '+')}`;
    }

    this.handlePetugasUseSegmentCoords(segId);
    this.updatePetugasPhotos(segment);
  }

  setPetugasSubmissionType(type) {
    const isDaily = (type === 'daily_progress');
    const btnDaily = document.getElementById('btn-sub-type-daily');
    const btnFinal = document.getElementById('btn-sub-type-final');
    const hiddenType = document.getElementById('petugas-submission-type');

    if (btnDaily) btnDaily.classList.toggle('active', isDaily);
    if (btnFinal) btnFinal.classList.toggle('active', !isDaily);
    if (hiddenType) hiddenType.value = type;
  }

  updatePetugasDistanceDisplay() {
    const distInput = document.getElementById('petugas-distance');
    const kmBadge = document.getElementById('petugas-distance-km-badge');
    const summaryPill = document.getElementById('petugas-summary-pill');

    const m = Math.max(1, parseInt(distInput?.value) || 0);
    const km = (m / 1000).toFixed(2);
    if (kmBadge) kmBadge.textContent = `${km} km`;

    const segName = this.getSelectedPetugasSegmentName();
    if (summaryPill) {
      summaryPill.textContent = `${segName ? segName.slice(0, 24) : 'Ruas'} • ${m.toLocaleString('id-ID')} m (${km} km)`;
    }
  }

  getSelectedPetugasSegmentName() {
    const btnSpk = document.getElementById('btn-source-mode-spk');
    const isSpk = btnSpk?.classList.contains('active');
    if (isSpk) {
      const taskSelect = document.getElementById('petugas-task-select');
      const opt = taskSelect?.options[taskSelect.selectedIndex];
      const segId = opt?.getAttribute('data-seg-id');
      const seg = (this.activeSegments || []).find(s => s.id === segId);
      return seg?.name || segId || 'Ruas Jalan';
    } else {
      const segSelect = document.getElementById('petugas-segment-select');
      const opt = segSelect?.options[segSelect.selectedIndex];
      return opt?.getAttribute('data-name') || opt?.value || 'Ruas Jalan';
    }
  }

  applyPetugasDistancePreset(val, isAdd) {
    const distInput = document.getElementById('petugas-distance');
    if (!distInput) return;

    if (val === 'full') {
      const btnSpk = document.getElementById('btn-source-mode-spk');
      const isSpk = btnSpk?.classList.contains('active');
      if (isSpk) {
        const taskSelect = document.getElementById('petugas-task-select');
        const opt = taskSelect?.options[taskSelect.selectedIndex];
        distInput.value = parseInt(opt?.getAttribute('data-dist')) || 1000;
      } else {
        const segSelect = document.getElementById('petugas-segment-select');
        const opt = segSelect?.options[segSelect.selectedIndex];
        distInput.value = parseInt(opt?.getAttribute('data-len')) || 1000;
      }
    } else if (isAdd) {
      const current = parseInt(distInput.value) || 0;
      distInput.value = current + val;
    } else {
      distInput.value = val;
    }
    this.updatePetugasDistanceDisplay();
  }

  handlePetugasUseSegmentCoords(explicitSegId = null) {
    let segId = explicitSegId;
    if (!segId) {
      const btnSpk = document.getElementById('btn-source-mode-spk');
      const isSpk = btnSpk?.classList.contains('active');
      if (isSpk) {
        const taskSelect = document.getElementById('petugas-task-select');
        const opt = taskSelect?.options[taskSelect.selectedIndex];
        segId = opt?.getAttribute('data-seg-id');
      } else {
        const segSelect = document.getElementById('petugas-segment-select');
        segId = segSelect?.value;
      }
    }

    const segment = (this.activeSegments || []).find(s => s.id === segId);
    let lat = -3.6596;
    let lng = 128.1888;

    if (segment && Array.isArray(segment.coordinates) && segment.coordinates.length > 0) {
      const midIdx = Math.floor(segment.coordinates.length / 2);
      const coord = segment.coordinates[midIdx];
      if (Array.isArray(coord)) {
        lat = Number(coord[0]);
        lng = Number(coord[1]);
      }
    }

    const latInput = document.getElementById('petugas-gps-lat');
    const lngInput = document.getElementById('petugas-gps-lng');
    const validFlag = document.getElementById('petugas-geofence-valid');
    const previewEl = document.getElementById('petugas-gps-coords-preview');
    const statusBox = document.getElementById('petugas-geofence-status');
    const statusTitle = document.getElementById('petugas-geofence-title');
    const statusDesc = document.getElementById('petugas-geofence-desc');
    const tag = document.getElementById('petugas-geofence-tag');

    if (latInput) latInput.value = lat;
    if (lngInput) lngInput.value = lng;
    if (validFlag) validFlag.value = "true";

    if (previewEl) previewEl.textContent = `Lat: ${lat.toFixed(5)}, Lng: ${lng.toFixed(5)} (Akurasi Terkunci: ±2m Polyline)`;
    if (statusBox) {
      statusBox.className = 'geofence-status-box status-unlocked';
    }
    if (statusTitle) {
      statusTitle.className = 'font-semibold text-green';
      statusTitle.innerHTML = `<span>✅ Koordinat Ruas Sasaran Terkunci</span>`;
    }
    if (statusDesc) {
      statusDesc.textContent = segment ? `Terkunci pada titik tengah geometri ${segment.name}. Status Geofence Valid.` : 'Koordinat ruas siap digunakan untuk verifikasi.';
    }
    if (tag) {
      tag.className = 'badge badge-green font-mono';
      tag.textContent = 'GEOFENCE VALID';
    }

    const startWorkBtn = document.getElementById('btn-petugas-start-work');
    if (startWorkBtn) startWorkBtn.disabled = false;
  }

  updatePetugasPhotos(segment) {
    const beforePreview = document.getElementById('petugas-preview-before');
    const beforePlaceholder = document.getElementById('petugas-placeholder-before');
    const beforeData = document.getElementById('petugas-data-before');

    const defaultBefore = segment?.beforePhoto || "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%231e293b'/><text x='20' y='50' fill='%23ef4444' font-size='16' font-family='sans-serif' font-weight='bold'>[FOTO BEFORE] Kondisi Awal</text><text x='20' y='90' fill='%2394a3b8' font-size='13' font-family='sans-serif'>Rumput liar & vegetasi bahu jalan</text></svg>";

    if (beforePreview) {
      beforePreview.src = defaultBefore;
      beforePreview.style.display = 'block';
    }
    if (beforePlaceholder) beforePlaceholder.style.display = 'none';
    if (beforeData) beforeData.value = defaultBefore;

    this.handlePetugasGenerateAfterPhoto(segment);
  }

  handlePetugasPhotoFile(input, type) {
    if (!input || !input.files || !input.files[0]) return;
    const file = input.files[0];
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target.result;
      const preview = document.getElementById(`petugas-preview-${type}`);
      const placeholder = document.getElementById(`petugas-placeholder-${type}`);
      const hiddenData = document.getElementById(`petugas-data-${type}`);
      const badge = document.getElementById(`petugas-badge-${type}`);

      if (preview) {
        preview.src = dataUrl;
        preview.style.display = 'block';
      }
      if (placeholder) placeholder.style.display = 'none';
      if (hiddenData) hiddenData.value = dataUrl;
      if (badge) {
        badge.className = 'badge badge-green';
        badge.textContent = 'FOTO CUSTOM';
      }
      this.ui.showToast(`Foto ${type.toUpperCase()} berhasil dimuat!`, 'success');
    };
    reader.readAsDataURL(file);
  }

  handlePetugasGenerateAfterPhoto(explicitSegment = null) {
    const segName = explicitSegment?.name || this.getSelectedPetugasSegmentName();
    const cat = document.getElementById('petugas-category')?.value || 'Potong Rumput';
    const team = document.getElementById('petugas-team-select')?.value || 'Regu Pelaksana';
    const now = new Date().toLocaleString('id-ID');

    const afterSvg = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300'><rect width='400' height='300' fill='%230f281e'/><path d='M0,220 Q100,210 200,220 T400,215 L400,300 L0,300 Z' fill='%2314532d'/><text x='16' y='36' fill='%2334d399' font-size='15' font-family='sans-serif' font-weight='bold'>[FOTO AFTER] HASIL TUNTAS 100%</text><text x='16' y='68' fill='%23f8fafc' font-size='13' font-family='sans-serif'>Ruas: ${segName}</text><text x='16' y='94' fill='%2338bdf8' font-size='12' font-family='sans-serif'>Kegiatan: ${cat}</text><text x='16' y='120' fill='%23e2e8f0' font-size='11' font-family='sans-serif'>Pelaksana: ${team}</text><text x='16' y='280' fill='%23fde047' font-size='10' font-family='monospace'>🕒 ${now} • GPS VALID</text></svg>`;

    const afterPreview = document.getElementById('petugas-preview-after');
    const afterPlaceholder = document.getElementById('petugas-placeholder-after');
    const afterData = document.getElementById('petugas-data-after');
    const badge = document.getElementById('petugas-badge-after');

    if (afterPreview) {
      afterPreview.src = afterSvg;
      afterPreview.style.display = 'block';
    }
    if (afterPlaceholder) afterPlaceholder.style.display = 'none';
    if (afterData) afterData.value = afterSvg;
    if (badge) {
      badge.className = 'badge badge-emerald';
      badge.textContent = 'STEMPEL OTOMATIS';
    }
  }

  handlePetugasResetBeforePhoto() {
    const btnSpk = document.getElementById('btn-source-mode-spk');
    const isSpk = btnSpk?.classList.contains('active');
    let segId = null;
    if (isSpk) {
      const taskSelect = document.getElementById('petugas-task-select');
      segId = taskSelect?.options[taskSelect.selectedIndex]?.getAttribute('data-seg-id');
    } else {
      segId = document.getElementById('petugas-segment-select')?.value;
    }
    const seg = (this.activeSegments || []).find(s => s.id === segId);
    this.updatePetugasPhotos(seg);
    this.ui.showToast('Foto Before dikembalikan ke foto ruas bawaan.', 'info');
  }

  setPetugasQuickRemark(text) {
    const textarea = document.getElementById('petugas-remarks');
    if (textarea) {
      textarea.value = text;
      textarea.focus();
    }
  }

  async handlePetugasGeofencingCheck() {
    const isSpk = document.getElementById('btn-source-mode-spk')?.classList.contains('active');
    let segId = null;

    if (isSpk) {
      const taskSelect = document.getElementById('petugas-task-select');
      const selectedOpt = taskSelect?.options[taskSelect.selectedIndex];
      segId = selectedOpt ? selectedOpt.getAttribute('data-seg-id') : null;
    } else {
      const segSelect = document.getElementById('petugas-segment-select');
      segId = segSelect?.value;
    }

    if (!segId) {
      this.ui.showToast("Pilih ruas jalan atau penugasan terlebih dahulu sebelum cek GPS!", "warning");
      return;
    }

    const segment = (this.activeSegments || []).find(s => s.id === segId) || await api.getSegmentById(segId);
    if (!segment || !segment.coordinates || segment.coordinates.length === 0) {
      this.ui.showToast("Data koordinat segmen tidak ditemukan", "error");
      return;
    }

    const statusBox = document.getElementById('petugas-geofence-status');
    const statusTitle = document.getElementById('petugas-geofence-title');
    const statusDesc = document.getElementById('petugas-geofence-desc');
    const previewEl = document.getElementById('petugas-gps-coords-preview');
    const startWorkBtn = document.getElementById('btn-petugas-start-work');
    const targetCoord = segment.coordinates[Math.floor(segment.coordinates.length / 2)];
    const geofenceRadius = this.activeSettings?.operational?.geofenceRadiusMeter || 200;

    if (statusBox) statusBox.className = 'geofence-status-box';
    if (statusTitle) statusTitle.innerHTML = `<span class="font-semibold text-cyan animate-pulse">🛰️ Mengunci Koordinat Satelit GPS Nyata...</span>`;
    if (statusDesc) statusDesc.textContent = `Meminta akses sensor posisi perangkat & menghitung jarak ke ${segment.name}...`;

    const getDevicePosition = () => {
      return new Promise((resolve, reject) => {
        if (!('geolocation' in navigator)) {
          reject(new Error("Perangkat atau browser tidak mendukung GPS Geolocation"));
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve(pos),
          (err) => reject(err),
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 3000 }
        );
      });
    };

    try {
      const pos = await getDevicePosition();
      const realLat = pos.coords.latitude;
      const realLng = pos.coords.longitude;
      const accuracyM = Math.round(pos.coords.accuracy || 5);

      let minDistance = Infinity;
      let closestPoint = targetCoord;
      for (const coord of segment.coordinates) {
        const d = BeremMap.calculateDistanceMeters(realLat, realLng, coord[0], coord[1]);
        if (d < minDistance) {
          minDistance = d;
          closestPoint = coord;
        }
      }

      const setVal = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.value = v;
      };

      setVal('petugas-gps-lat', realLat);
      setVal('petugas-gps-lng', realLng);

      if (minDistance <= geofenceRadius) {
        if (statusBox) statusBox.className = 'geofence-status-box status-unlocked';
        if (statusTitle) statusTitle.innerHTML = `<span class="font-semibold text-green">✅ GPS Asli Valid (${minDistance.toFixed(1)}m dari Ruas)</span>`;
        if (statusDesc) statusDesc.textContent = `Akurasi: ±${accuracyM}m, Toleransi Geofence: ${geofenceRadius}m. Lokasi sah.`;
        if (previewEl) previewEl.textContent = `Lat: ${realLat.toFixed(5)}, Lng: ${realLng.toFixed(5)} (Sensor Perangkat)`;
        if (startWorkBtn) startWorkBtn.disabled = false;
        setVal('petugas-geofence-valid', "true");
        if (this.map?.showGeofenceRadius) {
          this.map.showGeofenceRadius(closestPoint, geofenceRadius, `Lokasi Tugas: ${segment.name}`);
        }
        this.ui.showToast(`GPS Asli Terverifikasi! Jarak ${minDistance.toFixed(1)}m ke ruas.`, "success");
      } else {
        const distLabel = minDistance >= 1000 ? `${(minDistance / 1000).toFixed(2)} km` : `${minDistance.toFixed(0)} meter`;
        if (statusBox) statusBox.className = 'geofence-status-box status-locked';
        if (statusTitle) statusTitle.innerHTML = `<span class="font-semibold text-red">⚠️ Di Luar Radius Geofence (${distLabel})</span>`;
        if (statusDesc) statusDesc.textContent = `Posisi GPS perangkat berada ${distLabel} dari ruas. Klik "Kunci Koordinat Ruas" jika ingin bypass simulasi.`;
        if (previewEl) previewEl.textContent = `Lat: ${realLat.toFixed(5)}, Lng: ${realLng.toFixed(5)}`;
        if (startWorkBtn) startWorkBtn.disabled = false; // Tetap izinkan pengiriman dengan status peringatan
        setVal('petugas-geofence-valid', "false");
        this.ui.showToast(`Peringatan: Posisi GPS berjarak ${distLabel} dari ruas!`, "warning");
      }
    } catch (geoErr) {
      console.warn("Sensor GPS fisik tidak dapat diakses, beralih ke koordinat ruas sasaran:", geoErr.message);
      this.handlePetugasUseSegmentCoords(segId);
      this.ui.showToast("Mode Pengujian: Koordinat disesuaikan secara presisi ke garis ruas jalan sasaran.", "info");
    }
  }

  async handlePetugasSubmitReport() {
    const submitBtn = document.getElementById('btn-petugas-start-work');
    const submitIcon = document.getElementById('petugas-submit-icon');
    const submitText = document.getElementById('petugas-submit-text');

    try {
      const btnSpk = document.getElementById('btn-source-mode-spk');
      const isSpk = btnSpk?.classList.contains('active');

      let taskId = null;
      let segId = null;
      let segName = 'Ruas Jalan';

      if (isSpk) {
        const taskSelect = document.getElementById('petugas-task-select');
        const opt = taskSelect?.options[taskSelect.selectedIndex];
        if (opt && opt.value) {
          taskId = opt.value;
          segId = opt.getAttribute('data-seg-id');
        }
      } else {
        const segSelect = document.getElementById('petugas-segment-select');
        segId = segSelect?.value;
      }

      if (!segId) {
        this.ui.showToast('Mohon pilih ruas jalan atau penugasan terlebih dahulu!', 'warning');
        return;
      }

      const segment = (this.activeSegments || []).find(s => s.id === segId) || await api.getSegmentById(segId);
      if (segment) segName = segment.name || segment.id;

      const teamSelect = document.getElementById('petugas-team-select');
      const teamOpt = teamSelect?.options[teamSelect.selectedIndex];
      const teamName = teamSelect?.value || 'Regu Lapangan';
      const teamId = teamOpt?.getAttribute('data-team-id') || 'TEAM-001';
      const supervisor = teamOpt?.getAttribute('data-supervisor') || 'Pengawas Lapangan';

      const category = document.getElementById('petugas-category')?.value || 'Potong Rumput';
      const distanceMeters = Math.max(1, parseInt(document.getElementById('petugas-distance')?.value) || 1000);
      const staClaim = document.getElementById('petugas-sta')?.value || `STA 00+000 - STA ${(distanceMeters / 1000).toFixed(3).replace('.', '+')}`;
      const remarks = document.getElementById('petugas-remarks')?.value || 'Pekerjaan selesai sesuai SOP';
      const gpsLat = parseFloat(document.getElementById('petugas-gps-lat')?.value) || -3.6596;
      const gpsLng = parseFloat(document.getElementById('petugas-gps-lng')?.value) || 128.1888;
      const geofenceValid = (document.getElementById('petugas-geofence-valid')?.value === "true");
      const submissionType = document.getElementById('petugas-submission-type')?.value || 'daily_progress';

      const beforePhoto = document.getElementById('petugas-data-before')?.value || segment?.beforePhoto || '';
      const afterPhoto = document.getElementById('petugas-data-after')?.value || '';

      // UI Loading state
      if (submitBtn) submitBtn.disabled = true;
      if (submitIcon) submitIcon.textContent = '⏳';
      if (submitText) submitText.textContent = 'Mendaftarkan Log Lapangan...';

      const result = await api.submitWorkLog({
        taskId: taskId || `TSK-${Date.now().toString().slice(-4)}`,
        sourceType: isSpk ? 'spk' : 'direct',
        submissionType,
        segmentId: segId,
        segmentName: segName,
        teamId,
        teamName,
        supervisor,
        category,
        distanceMeters,
        calculatedDistanceMeters: distanceMeters,
        staClaim,
        gpsLat,
        gpsLng,
        geofenceValid,
        remarks,
        beforePhoto,
        afterPhoto,
        photos: [beforePhoto, afterPhoto].filter(Boolean),
        documentationPhotos: [beforePhoto, afterPhoto].filter(Boolean)
      });

      this.ui.closeModal('modal-petugas-mobile');
      this.ui.showToast(`Laporan [${result?.id || 'BARU'}] berhasil didaftarkan! Menunggu verifikasi QA/QC.`, 'success');
      if (window.beremUI?.playSuccessSound) {
        window.beremUI.playSuccessSound();
      }

      await this.refreshData();

    } catch (err) {
      console.error("Gagal mendaftarkan laporan log:", err);
      this.ui.showToast(`Gagal mengirim log: ${err.message}`, 'error');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
      if (submitIcon) submitIcon.textContent = '📤';
      if (submitText) submitText.textContent = 'Daftarkan & Kirim Log Lapangan';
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
      if (approvedLog?.submissionType === 'daily_progress') {
        const dist = Number(approvedLog.distanceMeters) || 0;
        this.ui.showToast(`Progres Harian [${logId}] Disetujui (+${dist.toLocaleString('id-ID')} m)! Status SPK tetap Berjalan.`, 'success');
      } else {
        this.ui.showToast(`Laporan ${logId} Disetujui! Segmen jalan & SPK tervalidasi tuntas 100%.`, 'success');
      }
      await this.refreshData();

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
        await api.rejectWorkLog(logId, reason, verifierName);
        this.ui.showToast(`Laporan ${logId} Ditolak untuk revisi regu.`, 'warning');
        await this.refreshData();
        if (targetLog?.taskId) {
          await this.refreshOpenTaskDrawerIfMatches(targetLog.taskId);
        }
      } catch (err) {
        console.error("Gagal menolak log:", err);
        this.ui.showToast(`Gagal menolak laporan: ${err.message}`, 'error');
      }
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
        await this.refreshData();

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
      message: `Apakah Anda yakin ingin menghapus segmen ${segId} dari Master Road Database? Seluruh riwayat penugasan dan pelaporan terkait segmen ini akan ikut dihapus.`,
      confirmText: 'Hapus Segmen',
      confirmColor: '#ef4444',
      icon: '🗑️'
    });
    if (confirmed) {
      try {
        await api.deleteSegment(segId);
        this.ui.showToast(`Segmen ${segId} berhasil dihapus.`, 'success');
        await this.refreshData();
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

    this.ui.openRoadDetailSidePanel(seg, isLocked);
  }

  // Hover Preview (> 2 seconds hover)
  async openSegmentHoverPreview(segmentId) {
    const seg = await api.getSegmentById(segmentId);
    if (!seg) return;

    this.ui.openRoadDetailSidePanel(seg, false);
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
    if (this.pagination?.cycles) this.pagination.cycles.page = 1;

    const input = document.getElementById('cycles-search-input');
    if (input) input.value = '';
    const selRoad = document.getElementById('cycles-road-type-select');
    if (selRoad) selRoad.value = 'all';
    const clearBtn = document.getElementById('btn-clear-cycles-search');
    if (clearBtn) clearBtn.style.display = 'none';

    this.applyFiltersAndRefresh();
    this.ui.showToast('Semua filter siklus koridor direset', 'info');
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
  }

  handleAuditCategoryFilter(cat) {
    this.auditFilter.category = cat || 'all';
    this.pagination.audit.page = 1;
    this.ui.renderAuditTrail(this.auditLogs, this.pagination.audit, this.auditFilter);
  }

  async exportAuditLedger(format = 'csv') {
    const list = this.auditLogs || [];
    if (list.length === 0) {
      this.ui.showToast('Tidak ada data jejak audit untuk diekspor.', 'warning');
      return;
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    if (format === 'json') {
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(list, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute("href", dataStr);
      downloadAnchor.setAttribute("download", "berem_audit_ledger_" + timestamp + ".json");
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      this.ui.showToast('Audit Ledger diekspor (' + list.length + ' entri JSON)!', 'success');
    } else {
      // CSV Format
      const headers = ["ID Log", "Timestamp (WIB)", "Kategori", "Aksi", "ID Pengguna", "Username", "Nama Pengguna", "Peran", "Hash Forensik", "Detail"];
      const rows = list.map(item => [
        item.id || '',
        item.timestamp || '',
        item.category || 'OPERASIONAL',
        '"' + (item.action || '').replace(/"/g, '""') + '"',
        item.userId || 'SYS',
        item.username || 'system',
        '"' + (item.actorName || item.operator || 'System').replace(/"/g, '""') + '"',
        '"' + (item.roleLabel || item.userRole || 'Admin').replace(/"/g, '""') + '"',
        item.forensicHash || '-',
        '"' + (item.details || '').replace(/"/g, '""') + '"'
      ]);

      const csvContent = "data:text/csv;charset=utf-8,\uFEFF" + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", "berem_audit_ledger_" + timestamp + ".csv");
      document.body.appendChild(link);
      link.click();
      link.remove();
      this.ui.showToast('Audit Ledger diekspor (' + list.length + ' entri CSV)!', 'success');
    }

    await api.addAuditLog("Ekspor Jejak Audit", "Mengunduh " + list.length + " rekaman audit ledger format " + format.toUpperCase(), null, "SISTEM");
  }

  handlePageChange(scope, newPage) {
    if (this.pagination[scope]) {
      this.pagination[scope].page = Math.max(1, newPage);
      this.applyFiltersAndRefresh();
    }
  }

  handlePageSizeChange(scope, newSize) {
    if (this.pagination[scope]) {
      this.pagination[scope].pageSize = newSize;
      this.pagination[scope].page = 1; // Reset to first page
      this.applyFiltersAndRefresh();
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
        let statusLabel = newStatus;
        if (newStatus === 'in_progress') statusLabel = 'Sedang Dikerjakan';
        else if (newStatus === 'waiting_approval') statusLabel = 'Menunggu Validasi';
        else if (newStatus === 'approved') statusLabel = 'Selesai & Valid';
        else if (newStatus === 'scheduled') statusLabel = 'Terjadwal';

        this.ui.showToast(`Status tugas ${taskId} berhasil diubah ke: ${statusLabel}`, 'success');
        await this.refreshData();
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
        this.ui.closeModal('modal-task-assign');
        this.ui.closeModal('modal-edit-task');
        this.ui.currentEditingTaskId = null;
        this.ui.showToast(`Penugasan [${taskId}] berhasil diperbarui!`, 'success');
        await this.refreshData();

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
        await this.refreshData();
      } catch (err) {
        console.error("[App] Gagal menghapus penugasan:", err);
        this.ui.showToast(`Gagal menghapus penugasan: ${err.message}`, 'error');
      }
    }
  }

  openAssignModal(segmentId = null) {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Penugasan SPK hanya dapat diakses oleh Admin dan Super Admin!', 'error');
      return;
    }
    this.ui.openAssignModal(segmentId);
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

  exportWorkLogsToCSV() {
    const logs = this.activeLogs || [];
    let csvContent = "\uFEFFID Log,ID Penugasan,Ruas Jalan,Panjang (Meter),Panjang (Km),Regu Pelaksana,Kategori,Status Validasi,Waktu Mulai,Waktu Selesai,Geofence Valid,Latitude,Longitude,Catatan Lapangan\n";

    logs.forEach(l => {
      csvContent += `"${l.id}","${l.taskId || ''}","${l.segmentName || l.segmentId || ''}",${l.distanceMeters || 0},${((l.distanceMeters || 0)/1000).toFixed(3)},"${l.teamName || ''}","${l.category || ''}","${l.status || ''}","${l.startTime || ''}","${l.endTime || l.timestamp || ''}","${l.geofenceValid ? 'YA' : 'TIDAK'}",${l.gpsLat || ''},${l.gpsLng || ''},"${(l.remarks || '').replace(/"/g, '""')}"\n`;
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Log_Kerja_Harian_Berem_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    this.ui.showToast("Data Log Kerja Harian berhasil diekspor ke CSV!", "success");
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

    this.applyFiltersAndRefresh();
  }

  setDatabasePreset(preset) {
    ['all', 'routine', 'non_routine'].forEach(p => {
      const el = document.getElementById(`preset-db-${p}`);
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
        const el = document.getElementById(`preset-db-${p}`);
        if (el) el.classList.toggle('active', p === 'all');
      });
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

  openCreateTeamModal() {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Hanya Admin / Super Admin yang berhak menambah data regu!', 'error');
      return;
    }
    api.getUsers().then(users => {
      const pengawasList = (users || []).filter(u => u.role === 'pengawas' && u.status !== 'inactive');
      this.ui.openTeamModal(null, this.activeSegments, pengawasList);
    }).catch(() => {
      this.ui.openTeamModal(null, this.activeSegments, []);
    });
  }

  openEditTeamModal(teamId) {
    if (this.currentUser && !['super_admin', 'admin'].includes(this.currentUser.role)) {
      this.ui.showToast('Akses Ditolak: Hanya Admin / Super Admin yang berhak mengubah data regu!', 'error');
      return;
    }
    const team = (this.activeTeams || []).find(t => t.id === teamId);
    if (!team) {
      this.ui.showToast(`Regu dengan ID [${teamId}] tidak ditemukan!`, 'error');
      return;
    }
    api.getUsers().then(users => {
      const pengawasList = (users || []).filter(u => u.role === 'pengawas' && u.status !== 'inactive');
      this.ui.openTeamModal(team, this.activeSegments, pengawasList);
    }).catch(() => {
      this.ui.openTeamModal(team, this.activeSegments, []);
    });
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
      baseLocation: baseLocation || 'Posko Sektor Sirimau / JL. Pattimura',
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
        // Update existing team
        await api.updateTeam(id, teamData);
        this.ui.showToast(`Profil [${id}] ${name} (${membersCount} Buruh) berhasil diperbarui!`, 'success');
      } else {
        // Create new team
        const newTeam = await api.createTeam(teamData);
        this.ui.showToast(`Regu baru [${newTeam.id}] ${newTeam.name} (${membersCount} Buruh) berhasil didaftarkan!`, 'success');
      }

      this.ui.closeTeamModal();
      await this.refreshData();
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
      await this.refreshData();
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
    this.ui.openUserModal(userId);
  }

  closeUserModal() {
    this.ui.closeUserModal();
  }

  updateRoleCardSelection(role) {
    this.ui.updateRoleCardSelection(role);
  }

  async saveUserForm(event) {
    event.preventDefault();
    if (this.currentUser && this.currentUser.role !== 'super_admin') {
      this.ui.showToast('Akses Ditolak: Hanya Super Admin yang dapat mengubah akun', 'error');
      return;
    }

    try {
      const id = (document.getElementById('user-form-id')?.value || document.getElementById('user-id-input')?.value || '').trim();
      const role = document.querySelector('input[name="user-role-select"]:checked')?.value || 'pengawas';
      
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

      this.closeUserModal();
      await this.refreshData(); // Refresh UI tables
    } catch (err) {
      console.error("Gagal menyimpan data pengguna:", err);
      this.ui.showToast(`Gagal menyimpan pengguna: ${err.message}`, 'error');
    }
  }

  async deleteUserPrompt(userId) {
    if (this.currentUser && this.currentUser.role !== 'super_admin') {
      this.ui.showToast('Akses Ditolak: Hanya Super Admin yang dapat menghapus akun', 'error');
      return;
    }
    const user = this.activeUsers.find(u => u.id === userId);
    if (!user) return;
    
    if (user.role === 'super_admin') {
      this.ui.showToast('Tidak dapat menghapus akun Super Admin utama!', 'error');
      return;
    }

    const confirmed = await this.ui.showConfirmModal({
      title: 'Hapus Akun Pengguna',
      message: `AWAS: Apakah Anda yakin ingin menghapus akun ${user.name} (${user.username}) secara permanen? Akun tidak akan dapat dipulihkan kembali.`,
      confirmText: 'Hapus Pengguna',
      confirmColor: '#ef4444',
      icon: '🗑️'
    });

    if (confirmed) {
      try {
        await api.deleteUser(userId);
        this.ui.showToast(`Akun ${user.username} berhasil dihapus`, 'success');
        await this.refreshData();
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

document.addEventListener('DOMContentLoaded', () => {
  const app = new BeremEnterpriseApp();
  app.init();
});
