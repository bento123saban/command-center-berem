/**
 * ui.js - Enterprise UI & Workspace Manager
 * Coordinates Multi-Tab Views, Kanban Board, Interactive Before/After Slider,
 * Master Database Grid, Fleet Hub, Audit Ledger, and Modals.
 */

import { api } from './api.js';
import { osrmService } from './osrm-service.js';
import { createBasemapPair, BeremTileCache } from './tile-cache.js';

export class BeremUI {
  constructor() {
    this.currentView = 'gis';
    this.currentRole = 'admin';
    this.activeModal = null;
    this.roadDetailLocked = false;
    this.systemSettings = null;
    window.beremUI = this;

    // Task Detail Side Panel Minimap State
    this.taskDetailMiniMap = null;
    this.taskDetailBaseSatellite = null;
    this.taskDetailBaseOsm = null;
    this.taskDetailCurrentBasemap = 'satellite';
    this.taskDetailMiniMapLayer = null;

    // Advanced Linear Segment Creator Mini-GIS State
    this.advMiniMap = null;
    this.advBaseSatellite = null;
    this.advBaseOsm = null;
    this.advCurrentBasemap = 'satellite';
    this.advPoints = [];
    this.advMarkersLayer = null;
    this.advPolylineLayer = null;
    this.advCalculatedDistance = 0;
    this.advTraversedDistance = 0;
    this.advOverlapDistance = 0;
    this.advCalculatedCoordinates = [];
  }

  init(onViewChange) {
    this.onViewChange = onViewChange;
    this.setupViewTabs();
    this.setupSidebarToggle();
    this.setupClock();
    this.setupTelemetryHUD();
    this.setupKanbanMobileScrollSync();
    this.setupInteractiveSliders();
    this.setupPopUpSidePanels();
    this.setupAdvSegmentModalEvents();
    this.setupDispatchTableSearch();
  }

  // ─── SKELETON SHIMMER LOADING SYSTEM ─────────────────────────────────────────
  renderTableSkeleton(tbodyElementOrId, columnCount = 10, rowCount = 6) {
    const tbody = typeof tbodyElementOrId === 'string' ? document.getElementById(tbodyElementOrId) : tbodyElementOrId;
    if (!tbody) return;

    const widths = ['70px', '180px', '90px', '120px', '80px', '95px', '85px', '130px', '95px', '75px'];
    let html = '';
    for (let r = 0; r < rowCount; r++) {
      html += '<tr class="skeleton-table-row">';
      for (let c = 0; c < columnCount; c++) {
        const w = widths[c % widths.length];
        html += `<td><div class="skeleton-shimmer" style="height: 16px; width: ${w};"></div></td>`;
      }
      html += '</tr>';
    }
    tbody.innerHTML = html;
  }

  renderKanbanSkeleton() {
    const cols = [
      document.getElementById('kanban-col-scheduled') || document.getElementById('kanban-col-pending'),
      document.getElementById('kanban-col-progress'),
      document.getElementById('kanban-col-overdue'),
      document.getElementById('kanban-col-submitted')
    ].filter(Boolean);

    cols.forEach(col => {
      let cardsHtml = '';
      for (let i = 0; i < 3; i++) {
        cardsHtml += `
          <div class="skeleton-kanban-card">
            <div style="display: flex; justify-content: space-between; align-items: center;">
              <div class="skeleton-shimmer" style="height: 14px; width: 70px;"></div>
              <div class="skeleton-shimmer" style="height: 14px; width: 50px;"></div>
            </div>
            <div class="skeleton-shimmer" style="height: 18px; width: 85%;"></div>
            <div class="skeleton-shimmer" style="height: 12px; width: 60%;"></div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 4px;">
              <div class="skeleton-shimmer" style="height: 14px; width: 90px;"></div>
              <div class="skeleton-shimmer" style="height: 20px; width: 20px; border-radius: 50%;"></div>
            </div>
          </div>
        `;
      }
      col.innerHTML = cardsHtml;
    });
  }

  renderApprovalSkeleton(containerOrId = 'approval-workspace-list', count = 4) {
    const container = typeof containerOrId === 'string' ? document.getElementById(containerOrId) : containerOrId;
    if (!container) return;

    let html = '';
    for (let i = 0; i < count; i++) {
      html += `
        <div class="skeleton-approval-card">
          <div style="display: flex; justify-content: space-between;">
            <div class="skeleton-shimmer" style="height: 16px; width: 100px;"></div>
            <div class="skeleton-shimmer" style="height: 16px; width: 60px;"></div>
          </div>
          <div class="skeleton-shimmer" style="height: 140px; width: 100%; border-radius: 8px;"></div>
          <div class="skeleton-shimmer" style="height: 16px; width: 75%;"></div>
          <div style="display: flex; gap: 8px; margin-top: 8px;">
            <div class="skeleton-shimmer" style="height: 32px; flex: 1; border-radius: 6px;"></div>
            <div class="skeleton-shimmer" style="height: 32px; flex: 1; border-radius: 6px;"></div>
          </div>
        </div>
      `;
    }
    container.innerHTML = html;
  }

  // Set and propagate System Settings across UI Barometers, Legends, and Decks
  setSettings(settings) {
    this.systemSettings = settings;
    if (!settings) return;

    const dc = settings.degradationCycles || settings.cycles || { freshDays: 15, growthDays: 20, warningDays: 25, cycleDays: 30 };
    const colors = settings.colors || { fresh: '#10b981', growth: '#eab308', warning: '#f97316', overdue: '#ef4444', hotspot: '#ec4899' };

    // 1. Update Map Legend Popup text & color lines
    this.setText('legend-label-fresh', `Bersih (0–${dc.freshDays} Hari)`);
    this.setText('legend-label-growth', `Menurun (${dc.freshDays + 1}–${dc.growthDays} Hari)`);
    this.setText('legend-label-warning', `Atensi (${dc.growthDays + 1}–${dc.warningDays} Hari)`);
    this.setText('legend-label-overdue', `Kritis (≥${dc.cycleDays} Hari)`);

    const lineFresh = document.getElementById('legend-line-fresh');
    if (lineFresh) lineFresh.style.background = colors.fresh || '#10b981';
    const lineGrowth = document.getElementById('legend-line-growth');
    if (lineGrowth) lineGrowth.style.background = colors.growth || '#eab308';
    const lineWarning = document.getElementById('legend-line-warning');
    if (lineWarning) lineWarning.style.background = colors.warning || '#f97316';
    const lineOverdue = document.getElementById('legend-line-overdue');
    if (lineOverdue) lineOverdue.style.background = colors.overdue || '#ef4444';
    const lineHotspot = document.getElementById('legend-line-hotspot');
    if (lineHotspot) {
      lineHotspot.style.background = colors.hotspot || '#ec4899';
      lineHotspot.style.boxShadow = `0 0 8px ${colors.hotspot || '#ec4899'}`;
    }
    const lineCustom = document.getElementById('legend-custom-spatial');
    if (lineCustom) {
      lineCustom.style.background = colors.customSpatial || '#a855f7';
      lineCustom.style.boxShadow = `0 0 8px ${colors.customSpatial || '#a855f7'}`;
    }

    // 2. Update Barometer KPI Card Titles & Glow Indicators in #view-cycles
    this.setText('barometer-title-fresh', `🟢 Bersih (0–${dc.freshDays}h)`);
    this.setText('barometer-title-growth', `🟡 Menurun (${dc.freshDays + 1}–${dc.growthDays}h)`);
    this.setText('barometer-title-warning', `🟠 Atensi (${dc.growthDays + 1}–${dc.warningDays}h)`);
    this.setText('barometer-title-overdue', `🔴 Kritis (≥${dc.cycleDays}h)`);

    const glowFresh = document.getElementById('barometer-glow-fresh');
    if (glowFresh) {
      glowFresh.style.background = colors.fresh || '#10b981';
      glowFresh.style.boxShadow = `0 0 8px ${colors.fresh || '#10b981'}`;
    }
    const glowGrowth = document.getElementById('barometer-glow-growth');
    if (glowGrowth) {
      glowGrowth.style.background = colors.growth || '#eab308';
      glowGrowth.style.boxShadow = `0 0 8px ${colors.growth || '#eab308'}`;
    }
    const glowWarning = document.getElementById('barometer-glow-warning');
    if (glowWarning) {
      glowWarning.style.background = colors.warning || '#f97316';
      glowWarning.style.boxShadow = `0 0 8px ${colors.warning || '#f97316'}`;
    }
    const glowOverdue = document.getElementById('barometer-glow-overdue');
    if (glowOverdue) {
      glowOverdue.style.background = colors.overdue || '#ef4444';
      glowOverdue.style.boxShadow = `0 0 8px ${colors.overdue || '#ef4444'}`;
    }
  }

  // Sub-Tab Switcher for View 2 (Spatial Dispatch: Kanban vs Detailed History Table)
  switchDispatchTab(tabName) {
    const btnKanban = document.getElementById('btn-tab-dispatch-kanban');
    const btnTable = document.getElementById('btn-tab-dispatch-table');
    const paneKanban = document.getElementById('dispatch-pane-kanban');
    const paneTable = document.getElementById('dispatch-pane-table');

    if (tabName === 'kanban') {
      btnKanban?.classList.add('active');
      btnTable?.classList.remove('active');
      if (paneKanban) paneKanban.style.display = 'flex';
      if (paneTable) paneTable.style.display = 'none';
    } else {
      btnKanban?.classList.remove('active');
      btnTable?.classList.add('active');
      if (paneKanban) paneKanban.style.display = 'none';
      if (paneTable) paneTable.style.display = 'flex';
    }
  }

  setupDispatchTableSearch() {
    const searchInput = document.getElementById('dispatch-table-search');
    if (!searchInput) return;

    searchInput.addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase().trim();
      const rows = document.querySelectorAll('#dispatch-history-tbody tr.log-row');
      rows.forEach(r => {
        const text = r.textContent.toLowerCase();
        r.style.display = text.includes(q) ? '' : 'none';
      });
    });
  }

  setupPopUpSidePanels() {
    const panelUnified = document.getElementById('side-panel-unified');
    const btnClose = document.getElementById('btn-close-unified-panel');
    const btnTabUnified = document.getElementById('btn-tab-unified');
    const btnTabKpi = document.getElementById('btn-tab-kpi') || btnTabUnified;
    const btnTabAnalytics = document.getElementById('btn-tab-analytics');
    const headerTabKpi = document.getElementById('header-tab-kpi');
    const headerTabAnalytics = document.getElementById('header-tab-analytics');

    const tabContentKpi = document.getElementById('tab-content-kpi');
    const tabContentAnalytics = document.getElementById('tab-content-analytics');

    let currentActiveTab = 'kpi';

    const setTab = (tabName) => {
      currentActiveTab = tabName;
      if (tabName === 'kpi') {
        tabContentKpi?.classList.add('active');
        tabContentAnalytics?.classList.remove('active');
        btnTabKpi?.classList.add('active');
        btnTabAnalytics?.classList.remove('active');
        headerTabKpi?.classList.add('active');
        headerTabAnalytics?.classList.remove('active');
      } else {
        tabContentAnalytics?.classList.add('active');
        tabContentKpi?.classList.remove('active');
        btnTabAnalytics?.classList.add('active');
        btnTabKpi?.classList.remove('active');
        headerTabAnalytics?.classList.add('active');
        headerTabKpi?.classList.remove('active');

        // Render & resize charts immediately when switching to analytics tab
        if (window.beremApp?.charts) {
          setTimeout(() => {
            const segs = window.beremApp.activeSegments || [];
            const teams = window.beremApp.activeTeams || [];
            window.beremApp.charts.renderStatusChart(segs);
            window.beremApp.charts.renderCategoryChart(segs);
            window.beremApp.charts.renderTeamChart(segs, teams);
            window.beremApp.charts.resizeAll();
          }, 60);
        }
      }
      if (window.beremApp?.map) {
        window.beremApp.map.triggerInvalidateSequence();
      }
    };

    const closePanel = () => {
      panelUnified?.classList.remove('open');
      btnTabKpi?.classList.remove('active');
      btnTabAnalytics?.classList.remove('active');
      if (btnTabUnified && btnTabUnified !== btnTabKpi) btnTabUnified.classList.remove('active');
      if (window.beremApp?.map) {
        window.beremApp.map.triggerInvalidateSequence();
      }
    };

    const togglePanelTab = (tabName = 'kpi') => {
      if (!panelUnified) return;
      const isOpen = panelUnified.classList.contains('open');

      if (isOpen && currentActiveTab === tabName) {
        closePanel();
      } else {
        // Close conflicting road detail and team detail panels
        this.closeRoadDetailSidePanel();
        const teamPanel = document.getElementById('side-panel-team-detail');
        if (teamPanel) teamPanel.classList.remove('open');

        panelUnified.classList.add('open');
        setTab(tabName);
      }
    };

    // Dock tab buttons
    if (btnTabKpi) {
      btnTabKpi.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePanelTab('kpi');
      });
    }
    if (btnTabAnalytics) {
      btnTabAnalytics.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePanelTab('analytics');
      });
    }
    if (btnTabUnified && btnTabUnified !== btnTabKpi) {
      btnTabUnified.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePanelTab('kpi');
      });
    }

    // Side panel header sub-tabs
    if (headerTabKpi) {
      headerTabKpi.addEventListener('click', (e) => {
        e.stopPropagation();
        setTab('kpi');
      });
    }
    if (headerTabAnalytics) {
      headerTabAnalytics.addEventListener('click', (e) => {
        e.stopPropagation();
        setTab('analytics');
      });
    }

    // Close button
    if (btnClose) {
      btnClose.addEventListener('click', (e) => {
        e.stopPropagation();
        closePanel();
      });
    }

    // --- GLOBAL CLICK OUTSIDE HANDLER ---
    document.addEventListener('click', (e) => {
      // 1. Jika klik di dalam side panel manapun, biarkan
      if (e.target.closest('.side-panel-drawer')) return;
      
      // 2. Jika klik tombol toggle dock, biarkan
      if (e.target.closest('#btn-tab-unified') || e.target.closest('#btn-tab-kpi') || e.target.closest('#btn-tab-analytics')) return;
      
      // 3. Jika klik di peta, biarkan (karena logic marker akan handle open)
      if (e.target.closest('.leaflet-container')) return;
      
      // 4. Jika klik tombol buka detail regu, biarkan
      const btn = e.target.closest('button');
      if (btn && btn.getAttribute('onclick')?.includes('openTeamDetailSidePanel')) return;

      // 5. Tutup semua side panel yang sedang terbuka
      const openPanels = document.querySelectorAll('.side-panel-drawer.open');
      if (openPanels.length > 0) {
        openPanels.forEach(p => p.classList.remove('open'));
        if (btnTabUnified) btnTabUnified.classList.remove('active');
        if (btnTabKpi) btnTabKpi.classList.remove('active');
        if (btnTabAnalytics) btnTabAnalytics.classList.remove('active');
        
        // Trigger resize map supaya tidak ada blank space
        if (window.beremApp?.map) {
          window.beremApp.map.triggerInvalidateSequence();
        }
      }
    });
    // ------------------------------------

    this.toggleSidePanel = (tab = 'kpi') => togglePanelTab(tab);
    this.toggleSidePanelTab = togglePanelTab;
    this.closeSidePanel = closePanel;
    this.setSidePanelTab = setTab;

    if (window.beremApp) {
      window.beremApp.toggleUnifiedPanel = (tab = 'kpi') => togglePanelTab(tab);
      window.beremApp.closeSidePanel = closePanel;
    }
  }

  setupClock() {
    const clockEl = document.getElementById('live-clock');
    const mobileClockEl = document.getElementById('mobile-clock-time');
    const popupTimeEl = document.getElementById('telemetry-popup-time');
    const popupDateEl = document.getElementById('telemetry-popup-date');

    const update = () => {
      const now = new Date();
      const opts = { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' };
      const fullStr = `${now.toLocaleDateString('id-ID', opts)} WIB`;
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')} WIB`;
      const compactTimeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

      if (clockEl) {
        clockEl.innerHTML = `<span class="clock-text-full">${fullStr}</span><span class="clock-text-short">${timeStr}</span>`;
      }
      if (mobileClockEl) {
        mobileClockEl.textContent = compactTimeStr;
      }
      if (popupTimeEl) {
        popupTimeEl.textContent = timeStr;
      }
      if (popupDateEl) {
        popupDateEl.textContent = now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      }
    };
    update();
    setInterval(update, 1000);
  }

  setupTelemetryHUD() {
    const toggleBtn = document.getElementById('btn-mobile-telemetry');
    const closeBtn = document.getElementById('btn-close-telemetry-hud');
    const backdrop = document.getElementById('telemetry-hud-backdrop');
    const modal = document.getElementById('modal-telemetry-hud');

    const openHUD = () => {
      // Dynamic hydration of PWA & sync telemetry
      const swEl = document.getElementById('telemetry-sw-status');
      if (swEl) {
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
          swEl.textContent = 'v11 Aktif';
          swEl.className = 'metric-val text-green';
        } else if ('serviceWorker' in navigator) {
          swEl.textContent = 'Terdaftar';
          swEl.className = 'metric-val text-cyan';
        } else {
          swEl.textContent = 'Tidak Ada';
          swEl.className = 'metric-val text-amber';
        }
      }

      const leaderEl = document.getElementById('telemetry-leader-status');
      if (leaderEl) {
        const stream = window.api?.syncStream;
        if (stream) {
          leaderEl.textContent = stream.isLeader ? 'Leader 👑' : 'Follower 👥';
          leaderEl.className = stream.isLeader ? 'metric-val text-green' : 'metric-val text-cyan';
        }
      }

      const outboxEl = document.getElementById('telemetry-outbox-count');
      if (outboxEl && window.api?.getOfflineQueueCount) {
        window.api.getOfflineQueueCount().then(c => {
          outboxEl.textContent = `${c} Item`;
          outboxEl.className = c > 0 ? 'metric-val text-amber' : 'metric-val text-slate';
        }).catch(() => {});
      }

      const installBtn = document.getElementById('btn-telemetry-install-pwa');
      if (installBtn && window.beremInstallPrompt) {
        installBtn.style.display = 'inline-flex';
      }

      if (modal) {
        modal.style.display = 'flex';
        requestAnimationFrame(() => modal.classList.add('active'));
      }
      if (backdrop) {
        backdrop.style.display = 'block';
        requestAnimationFrame(() => backdrop.classList.add('active'));
      }
    };

    const closeHUD = () => {
      if (modal) {
        modal.classList.remove('active');
        setTimeout(() => { if (!modal.classList.contains('active')) modal.style.display = 'none'; }, 250);
      }
      if (backdrop) {
        backdrop.classList.remove('active');
        setTimeout(() => { if (!backdrop.classList.contains('active')) backdrop.style.display = 'none'; }, 250);
      }
    };

    this.openTelemetryHUD = openHUD;
    this.closeTelemetryHUD = closeHUD;

    if (toggleBtn) {
      toggleBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (modal && modal.classList.contains('active')) {
          closeHUD();
        } else {
          openHUD();
        }
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        e.preventDefault();
        closeHUD();
      });
    }

    if (backdrop) {
      backdrop.addEventListener('click', (e) => {
        e.preventDefault();
        closeHUD();
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeHUD();
    });
  }

  setupSidebarToggle() {
    const toggleBtn = document.getElementById('btn-toggle-sidebar');
    const mobileToggleBtn = document.getElementById('btn-mobile-nav-toggle');
    const mobileCloseBtn = document.getElementById('btn-close-sidebar-mobile');
    const backdrop = document.getElementById('sidebar-backdrop');
    const sidebar = document.getElementById('enterprise-sidebar');

    const openMobileSidebar = () => {
      if (sidebar) sidebar.classList.add('mobile-open');
      if (backdrop) backdrop.classList.add('active');
      document.body.classList.add('sidebar-mobile-locked');
    };

    const closeMobileSidebar = () => {
      if (sidebar) sidebar.classList.remove('mobile-open');
      if (backdrop) backdrop.classList.remove('active');
      document.body.classList.remove('sidebar-mobile-locked');
    };

    this.openMobileSidebar = openMobileSidebar;
    this.closeMobileSidebar = closeMobileSidebar;

    // Mobile Hamburger Button in Top Nav
    if (mobileToggleBtn) {
      mobileToggleBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (sidebar && sidebar.classList.contains('mobile-open')) {
          closeMobileSidebar();
        } else {
          openMobileSidebar();
        }
      });
    }

    // Mobile Close 'X' Button in Sidebar Header
    if (mobileCloseBtn) {
      mobileCloseBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        closeMobileSidebar();
      });
    }

    // Backdrop Click to Close
    if (backdrop) {
      backdrop.addEventListener('click', () => {
        closeMobileSidebar();
      });
    }

    // Desktop Collapse Toggle Button in Sidebar
    if (toggleBtn && sidebar) {
      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (window.innerWidth < 1024) {
          closeMobileSidebar();
        } else {
          sidebar.classList.toggle('collapsed');
          setTimeout(() => {
            if (window.beremApp?.map?.map) {
              window.beremApp.map.map.invalidateSize();
            }
          }, 300);
        }
      });
    }

    // Escape Key to Close Mobile Drawer
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeMobileSidebar();
      }
    });

    // Auto-Close Mobile Drawer on Window Resize to Desktop & Invalidate Map Size + Charts Resize
    window.addEventListener('resize', () => {
      if (window.innerWidth >= 1024) {
        closeMobileSidebar();
      }
      if (window.beremApp?.map?.map) {
        window.beremApp.map.map.invalidateSize();
      }
      if (window.beremApp?.charts) {
        window.beremApp.charts.resizeAll();
      }
    });
  }

  setupViewTabs() {
    const tabs = document.querySelectorAll('[data-view-tab]');
    tabs.forEach(tab => {
      tab.addEventListener('click', (e) => {
        e.preventDefault();
        const viewId = tab.getAttribute('data-view-tab');
        this.switchView(viewId);
        // Automatically close drawer on mobile when navigation item is clicked
        if (typeof this.closeMobileSidebar === 'function') {
          this.closeMobileSidebar();
        }
      });
    });
  }

  switchView(viewId) {
    if (viewId === 'cycles') {
      viewId = 'sld';
    }

    const isPimpinan = document.body.classList.contains('role-pimpinan') || (window.beremApp?.currentUser?.role === 'pimpinan');
    if (viewId === 'approval' && isPimpinan) {
      viewId = 'worklogs';
    }

    const isSuperAdmin = document.body.classList.contains('role-super_admin') || (window.beremApp?.currentUser?.role === 'super_admin');
    if (viewId === 'users' && !isSuperAdmin) {
      viewId = 'gis';
    }

    this.currentView = viewId;
    if (window.beremApp) {
      window.beremApp._currentView = viewId;
    }

    // Update Tab Classes
    document.querySelectorAll('[data-view-tab]').forEach(tab => {
      if (tab.getAttribute('data-view-tab') === viewId) {
        tab.classList.add('active');
      } else {
        tab.classList.remove('active');
      }
    });

    // Update Workspace View Containers
    document.querySelectorAll('.workspace-view-container').forEach(view => {
      if (view.id === `view-${viewId}`) {
        view.classList.add('active');
      } else {
        view.classList.remove('active');
      }
    });

    // Update Dock Mode Switchers (GIS vs SLD, Kanban & Fleet)
    document.querySelectorAll('.btn-mode-gis-map').forEach(b => b.classList.toggle('active', viewId === 'gis'));
    document.querySelectorAll('.btn-mode-gis-sld').forEach(b => b.classList.toggle('active', viewId === 'sld'));
    document.querySelectorAll('.btn-ops-mode-kanban').forEach(b => b.classList.toggle('active', viewId === 'kanban'));
    document.querySelectorAll('.btn-ops-mode-fleet').forEach(b => b.classList.toggle('active', viewId === 'fleet'));

    // Update Breadcrumb Text & Icon
    const breadcrumb = document.getElementById('breadcrumb-current-view');
    const breadcrumbIcon = document.getElementById('breadcrumb-icon');
    const viewNames = {
      gis: { name: 'PETA SPASIAL GIS', icon: '🗺️' },
      sld: { name: 'DIAGRAM SIKLUS SLD KORIDOR', icon: '🔄' },
      kanban: { name: 'PAPAN ALUR KANBAN & DISPOSISI SPK', icon: '📋' },
      fleet: { name: 'MANAJEMEN REGU & PROFIL ARMADA', icon: '👥' },
      worklogs: { name: 'JURNAL LOG KERJA LAPANGAN', icon: '📝' },
      approval: { name: 'MEJA VERIFIKASI QA/QC', icon: '⚖️' },
      analytics: { name: 'EXECUTIVE BI ANALYTICS', icon: '📊' },
      database: { name: 'MASTER GEODATABASE RUAS', icon: '🗄️' },
      settings: { name: 'PENGATURAN SISTEM & KEBIJAKAN', icon: '⚙️' },
      audit: { name: 'BUKU BESAR JEJAK AUDIT', icon: '📜' },
      users: { name: 'PENGATURAN AKUN & HAK AKSES', icon: '👤' }
    };
    if (breadcrumb) {
      breadcrumb.textContent = viewNames[viewId]?.name || viewId.toUpperCase();
    }
    if (breadcrumbIcon) {
      breadcrumbIcon.textContent = viewNames[viewId]?.icon || '🌐';
    }

    if (viewId === 'gis') {
      // Ensure map is resized
      if (window.beremApp?.map?.map) {
        [50, 150, 300, 600].forEach(delay => {
          setTimeout(() => window.beremApp.map.map.invalidateSize(), delay);
        });
      }
    } else if (viewId === 'sld') {
      if (window.beremApp) {
        window.beremApp.applyFiltersAndRefresh();
      }
    } else if (viewId === 'kanban') {
      if (window.beremApp && window.beremApp.activeTasks) {
        this.renderKanbanBoard(
          window.beremApp.activeTasks,
          (task) => window.beremApp.openTaskDetailModal(task.id),
          window.beremApp.kanbanFilter
        );
      }
    } else if (viewId === 'fleet') {
      if (window.beremApp && window.beremApp.activeTeams) {
        this.renderFleetHub(
          window.beremApp.activeTeams,
          window.beremApp.activeSegments,
          window.beremApp.activeLogs,
          window.beremApp.fleetFilter,
          window.beremApp.activeTasks
        );
      }
    } else if (viewId === 'worklogs') {
      if (window.beremApp) {
        const { filteredSegments } = window.beremApp.filterEngine?.apply(window.beremApp.activeSegments, window.beremApp.activeLogs) || { filteredSegments: window.beremApp.activeSegments };
        this.renderMasterWorkLogsView(
          window.beremApp.activeLogs,
          filteredSegments,
          window.beremApp.activeTeams,
          window.beremApp.worklogsFilter,
          window.beremApp.pagination?.worklogs,
          window.beremApp.tableState?.worklogs
        );
      }
    } else if (viewId === 'approval') {
      if (window.beremApp) {
        this.renderApprovalDesk(
          window.beremApp.activeLogs,
          window.beremApp.pagination?.approval,
          window.beremApp.approvalFilter
        );
      }
    } else if (viewId === 'analytics') {
      if (window.beremApp) {
        const { filteredSegments, filteredLogs } = window.beremApp.filterEngine?.apply(window.beremApp.activeSegments, window.beremApp.activeLogs) || { filteredSegments: window.beremApp.activeSegments, filteredLogs: window.beremApp.activeLogs };
        this.updateKPIs(filteredSegments, filteredLogs, window.beremApp.activeTeams);
        [50, 150, 300].forEach(delay => {
          setTimeout(() => {
            if (window.beremApp.charts) {
              window.beremApp.charts.update(filteredSegments, filteredLogs, window.beremApp.activeTeams, true, window.beremApp.tableState?.leaderboard, window.beremApp.activeTasks);
            }
          }, delay);
        });
      }
    } else if (viewId === 'database') {
      if (window.beremApp) {
        const { filteredSegments } = window.beremApp.filterEngine?.apply(window.beremApp.activeSegments, window.beremApp.activeLogs) || { filteredSegments: window.beremApp.activeSegments };
        this.renderMasterDatabaseTable(
          filteredSegments,
          window.beremApp.pagination?.database,
          window.beremApp.tableState?.database
        );
      }
    } else if (viewId === 'settings') {
      this.populateSettingsView(
        window.beremApp?.activeSettings,
        window.beremApp?.activeSegments,
        window.beremApp?.activeTeams,
        window.beremApp?.activeLogs
      );
    } else if (viewId === 'audit') {
      this.renderAuditTrail(window.beremApp?.auditLogs, window.beremApp?.pagination?.audit, window.beremApp?.auditFilter);
      const auditWs = document.querySelector('.audit-workspace');
      if (auditWs) auditWs.scrollTop = 0;
    } else if (viewId === 'users') {
      // Security check: Only Super Admin can access users workspace
      const curr = window.beremApp?.currentUser;
      if (curr && curr.role !== 'super_admin') {
        this.showToast('Akses Ditolak: Menu Pengaturan Pengguna hanya dapat diakses oleh Super Admin!', 'error');
        this.switchView('gis');
        return;
      }
      if (window.beremApp) {
        this.renderUsersTable(
          window.beremApp.activeUsers,
          window.beremApp.pagination?.users,
          window.beremApp.usersFilter
        );
      }
    }

    if (this.onViewChange) {
      this.onViewChange(viewId);
    }
  }

  setGisWorkspaceMode(mode) {
    if (mode === 'sld') {
      this.switchView('sld');
    } else {
      this.switchView('gis');
    }
  }

  setOpsWorkspaceMode(mode) {
    if (mode === 'fleet') {
      this.switchView('fleet');
    } else {
      this.switchView('kanban');
    }
  }

  setOpsViewMode(mode) {
    this.setOpsWorkspaceMode(mode);
  }

  setWorklogsViewMode(mode) {
    const isTable = mode === 'table';
    const btnTable = document.getElementById('btn-subtab-worklog-table');
    const btnCards = document.getElementById('btn-subtab-worklog-cards');
    const secTable = document.getElementById('worklogs-section-table');
    const secCards = document.getElementById('worklogs-section-cards');

    if (btnTable) btnTable.classList.toggle('active', isTable);
    if (btnCards) btnCards.classList.toggle('active', !isTable);
    if (secTable) secTable.style.display = isTable ? 'flex' : 'none';
    if (secCards) secCards.style.display = isTable ? 'none' : 'flex';
  }

  setSettingsViewMode(mode) {
    const tabs = ['cycles', 'ops', 'backup'];
    tabs.forEach(t => {
      const btn = document.getElementById(`btn-subtab-settings-${t}`);
      const sec = document.getElementById(`settings-section-${t}`);
      const isActive = t === mode;
      if (btn) btn.classList.toggle('active', isActive);
      if (sec) {
        sec.classList.toggle('active', isActive);
        sec.style.display = isActive ? 'flex' : 'none';
      }
    });
    const workspace = document.querySelector('.settings-workspace');
    if (workspace) workspace.scrollTop = 0;
  }

  // Interactive Before/After Split Slider Handler (Mouse & Touch Enabled)
  setupInteractiveSliders() {
    const handleStart = (e) => {
      const divider = e.target.closest('.slider-handle-divider');
      if (!divider) return;

      const container = divider.closest('.interactive-slider-wrapper');
      if (!container) return;

      if (e.cancelable && e.type === 'touchstart') {
        e.preventDefault();
      }

      const afterLayer = container.querySelector('.slider-img-after-layer');
      let rect = container.getBoundingClientRect();

      const updatePos = (clientX) => {
        rect = container.getBoundingClientRect();
        let x = clientX - rect.left;
        if (x < 0) x = 0;
        if (x > rect.width) x = rect.width;

        const percent = rect.width > 0 ? (x / rect.width) * 100 : 50;
        divider.style.left = `${percent}%`;
        if (afterLayer) {
          afterLayer.style.width = `${percent}%`;
        }
      };

      const onMouseMove = (moveEvent) => {
        updatePos(moveEvent.clientX);
      };

      const onTouchMove = (moveEvent) => {
        if (moveEvent.touches && moveEvent.touches.length > 0) {
          if (moveEvent.cancelable) moveEvent.preventDefault();
          updatePos(moveEvent.touches[0].clientX);
        }
      };

      const onEnd = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onEnd);
        window.removeEventListener('touchmove', onTouchMove);
        window.removeEventListener('touchend', onEnd);
        window.removeEventListener('touchcancel', onEnd);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onEnd);
      window.addEventListener('touchmove', onTouchMove, { passive: false });
      window.addEventListener('touchend', onEnd);
      window.addEventListener('touchcancel', onEnd);
    };

    document.addEventListener('mousedown', handleStart);
    document.addEventListener('touchstart', handleStart, { passive: false });
  }

  createInteractiveSliderHTML(beforeImg, afterImg, height = 240) {
    const sanitizePhoto = (url) => {
      if (!url) return '';
      if (typeof url === 'string' && url.includes('photos.berem-gis.id/')) {
        const key = url.split('photos.berem-gis.id/')[1];
        return `/api/photos?key=${encodeURIComponent(key)}`;
      }
      return url;
    };
    const bImg = sanitizePhoto(beforeImg) || "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' fill='%23222'><text x='50' y='150' fill='%23666'>Foto Before</text></svg>";
    const aImg = sanitizePhoto(afterImg) || "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' fill='%23111'><text x='50' y='150' fill='%23666'>Foto After</text></svg>";

    return `
      <div class="interactive-slider-wrapper" style="height: ${height}px;">
        <span class="slider-tag-before">BEFORE</span>
        <span class="slider-tag-after">AFTER</span>
        <img src="${bImg}" alt="Before" class="slider-img-layer">
        <div class="slider-img-after-layer" style="width: 50%;">
          <img src="${aImg}" alt="After">
        </div>
        <div class="slider-handle-divider" style="left: 50%;">
          <div class="slider-handle-knob">⟷</div>
        </div>
      </div>
    `;
  }

  // Helper untuk mengekstrak seluruh foto unik yang diupload dari log (multi-photo SSOT)
  extractLogPhotos(log) {
    if (!log) return [];
    const list = [];
    const sanitizePhoto = (url) => {
      if (!url || typeof url !== 'string') return null;
      const trimmed = url.trim();
      if (!trimmed) return null;
      if (trimmed.includes('photos.berem-gis.id/')) {
        const key = trimmed.split('photos.berem-gis.id/')[1];
        return `/api/photos?key=${encodeURIComponent(key)}`;
      }
      return trimmed;
    };
    const add = (p) => {
      const s = sanitizePhoto(p);
      if (s && !list.includes(s)) list.push(s);
    };
    if (Array.isArray(log.photos)) log.photos.forEach(add);
    if (Array.isArray(log.documentationPhotos)) log.documentationPhotos.forEach(add);
    add(log.beforePhoto);
    add(log.photoBefore);
    add(log.afterPhoto);
    add(log.photoAfter);
    return list;
  }

  // Render galeri pratinjau semua foto dokumentasi lapangan dengan badge index (#1, #2, ...)
  renderPhotoGalleryHTML(photos, options = {}) {
    const { maxThumbHeight = 65, showCount = true, emptyText = 'Belum ada foto dokumentasi terlampir' } = options;
    if (!photos || photos.length === 0) {
      return `<div style="padding: 10px; border-radius: 6px; background: rgba(15, 23, 42, 0.4); border: 1px dashed rgba(255,255,255,0.1); text-align: center; color: #64748b; font-size: 0.72rem; font-style: italic;">📷 ${emptyText}</div>`;
    }

    const total = photos.length;
    const colWidth = Math.min(95, Math.max(65, Math.floor(280 / Math.min(total, 4))));
    return `
      <div class="berem-photo-gallery" style="display: flex; flex-direction: column; gap: 6px;">
        ${showCount ? `
          <div style="display: flex; align-items: center; justify-content: space-between; font-size: 0.70rem; color: #94a3b8; font-weight: 600;">
            <span style="display: flex; align-items: center; gap: 4px;">📸 <strong style="color: #f1f5f9;">${total} Foto Dokumentasi</strong></span>
            <span style="font-size: 0.62rem; color: #38bdf8;">Klik foto untuk zoom 🔍</span>
          </div>
        ` : ''}
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(${colWidth}px, 1fr)); gap: 6px;">
          ${photos.map((url, idx) => {
            const safeUrl = (url || '').replace(/'/g, "\\'");
            return `
              <div class="berem-photo-card" 
                   style="position: relative; height: ${maxThumbHeight}px; border-radius: 6px; overflow: hidden; border: 1px solid rgba(255,255,255,0.14); background: #0b1121; cursor: pointer; transition: transform 0.15s, border-color 0.15s;" 
                   onmouseover="this.style.transform='scale(1.02)'; this.style.borderColor='#38bdf8';" 
                   onmouseout="this.style.transform='scale(1)'; this.style.borderColor='rgba(255,255,255,0.14)';"
                   onclick="window.beremApp ? window.beremApp.previewPhotoModal('${safeUrl}', ${idx + 1}, ${total}) : (window.beremUI ? window.beremUI.previewPhotoModal('${safeUrl}', ${idx + 1}, ${total}) : window.open('${safeUrl}', '_blank'))">
                <img src="${url}" alt="Dokumentasi #${idx + 1}" style="width: 100%; height: 100%; object-fit: cover; display: block;" onerror="this.src='data:image/svg+xml;utf8,<svg xmlns=\\'http://www.w3.org/2000/svg\\' width=\\'100\\' height=\\'65\\' fill=\\'%231e293b\\'><rect width=\\'100\\' height=\\'65\\'/><text x=\\'20\\' y=\\'38\\' fill=\\'%2394a3b8\\' font-size=\\'11\\'>Foto #${idx + 1}</text></svg>'">
                <span style="position: absolute; bottom: 2px; left: 3px; font-size: 0.58rem; font-family: monospace; background: rgba(0,0,0,0.78); color: #38bdf8; padding: 1px 5px; border-radius: 3px; font-weight: 700;">#${idx + 1}</span>
                <span style="position: absolute; top: 2px; right: 3px; font-size: 0.55rem; background: rgba(0,0,0,0.6); color: #fff; padding: 1px 3px; border-radius: 2px; opacity: 0.8;">🔍</span>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  // Render on-demand photo slots untuk detail Kanban (default hanya icon, klik baru request & simpan ke IndexedDB)
  renderKanbanOnDemandPhotoSlots(log, logPhotos = []) {
    if (!logPhotos || logPhotos.length === 0) {
      return `
        <div style="margin-top: 6px; padding: 6px 10px; border-radius: 6px; background: rgba(15, 23, 42, 0.4); border: 1px dashed rgba(255,255,255,0.08); text-align: center; color: #64748b; font-size: 0.68rem; font-style: italic;">
          📷 Tidak ada foto dokumentasi untuk log ini
        </div>
      `;
    }

    const total = logPhotos.length;
    const encodedPhotos = encodeURIComponent(JSON.stringify(logPhotos));
    const cleanLogId = (log.id || 'LOG').replace(/[^a-zA-Z0-9_-]/g, '_');

    return `
      <div class="kanban-ondemand-container" style="margin-top: 8px; background: rgba(0,0,0,0.22); padding: 8px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.06);">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; font-size: 0.68rem;">
          <span style="color: #94a3b8; font-weight: 600; display: flex; align-items: center; gap: 4px;">
            📸 <strong style="color: #f1f5f9;">${total} Foto Lapangan</strong> 
            <span style="font-size: 0.58rem; background: rgba(56,189,248,0.15); color: #38bdf8; padding: 1px 5px; border-radius: 3px; font-family: monospace;">On-Demand (IDB Cache)</span>
          </span>
          <button type="button" class="btn-action-neutral" style="padding: 2px 7px; font-size: 0.62rem; color: #38bdf8; border-color: rgba(56,189,248,0.3);" 
                  onclick="window.beremApp ? window.beremApp.loadAllLogPhotos('${cleanLogId}', '${encodedPhotos}') : null" 
                  title="Muat dan simpan semua foto ke IndexedDB">
            ⚡ Muat Semua
          </button>
        </div>
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(${Math.min(95, Math.max(70, Math.floor(280 / Math.min(total, 4))))}px, 1fr)); gap: 6px;">
          ${logPhotos.map((url, pIdx) => {
            const slotId = `kphoto-slot-${cleanLogId}-${pIdx}`;
            const safeUrl = encodeURIComponent(url);
            return `
              <div id="${slotId}" class="kanban-photo-slot" 
                   style="position: relative; height: 60px; border-radius: 6px; overflow: hidden; border: 1.5px dashed rgba(255,255,255,0.18); background: #0b1121; display: flex; flex-direction: column; align-items: center; justify-content: center; cursor: pointer; transition: all 0.2s; user-select: none;"
                   onmouseover="this.style.borderColor='#38bdf8'; this.style.background='rgba(56,189,248,0.08)';"
                   onmouseout="this.style.borderColor='rgba(255,255,255,0.18)'; this.style.background='#0b1121';"
                   onclick="window.beremApp ? window.beremApp.loadAndShowKanbanPhoto('${slotId}', decodeURIComponent('${safeUrl}'), ${pIdx + 1}, ${total}) : null"
                   title="Klik untuk request & simpan Foto #${pIdx + 1} ke IndexedDB">
                <span style="font-size: 1.15rem; line-height: 1; margin-bottom: 2px;">📷</span>
                <span style="font-size: 0.60rem; font-weight: 700; color: #cbd5e1;">Foto #${pIdx + 1}</span>
                <span style="font-size: 0.52rem; color: #38bdf8; margin-top: 1px;">Klik muat</span>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  // Enterprise Lightbox Modal untuk pratinjau foto resolusi penuh
  previewPhotoModal(imgSrc, photoIdx = 1, totalCount = 1) {
    let modal = document.getElementById('berem-photo-lightbox-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'berem-photo-lightbox-modal';
      modal.className = 'modal-backdrop';
      modal.style.cssText = 'display: none; position: fixed; inset: 0; z-index: 220000; align-items: center; justify-content: center; background: rgba(2, 6, 23, 0.92); backdrop-filter: blur(12px); padding: 16px;';
      modal.onclick = (e) => {
        if (e.target === modal || e.target.closest('[data-close-lightbox]')) {
          modal.style.display = 'none';
        }
      };
      modal.innerHTML = `
        <div style="position: relative; max-width: 92vw; max-height: 92vh; display: flex; flex-direction: column; align-items: center; background: rgba(15, 23, 42, 0.95); border: 1px solid rgba(255,255,255,0.15); border-radius: 12px; padding: 12px; box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.85);" onclick="event.stopPropagation()">
          <div style="width: 100%; display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; border-bottom: 1px solid rgba(255,255,255,0.08); padding-bottom: 8px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="font-size: 1.1rem;">📸</span>
              <span id="berem-lightbox-title" style="color: #f8fafc; font-size: 0.85rem; font-weight: 700;">Foto Dokumentasi Lapangan</span>
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <a id="berem-lightbox-external" href="#" target="_blank" class="badge badge-cyan" style="text-decoration: none; padding: 4px 8px; font-size: 0.70rem;">Buka Tab Baru ↗</a>
              <button type="button" data-close-lightbox="true" style="background: rgba(239, 68, 68, 0.2); border: 1px solid rgba(239, 68, 68, 0.4); color: #f87171; border-radius: 6px; width: 28px; height: 28px; font-size: 0.9rem; font-weight: 800; cursor: pointer; display: flex; align-items: center; justify-content: center;">✕</button>
            </div>
          </div>
          <div style="position: relative; max-width: 100%; max-height: 78vh; overflow: hidden; display: flex; align-items: center; justify-content: center; background: #020617; border-radius: 8px;">
            <img id="berem-lightbox-img" src="" alt="Preview Foto Lapangan" style="max-width: 100%; max-height: 78vh; object-fit: contain; border-radius: 6px; display: block;">
          </div>
        </div>
      `;
      document.body.appendChild(modal);

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal.style.display === 'flex') {
          modal.style.display = 'none';
        }
      });
    }

    const img = document.getElementById('berem-lightbox-img');
    const title = document.getElementById('berem-lightbox-title');
    const externalLink = document.getElementById('berem-lightbox-external');
    if (img) img.src = imgSrc;
    if (title) title.textContent = totalCount > 1 ? `Foto Dokumentasi Lapangan #${photoIdx} dari ${totalCount}` : `Foto Dokumentasi Lapangan #${photoIdx}`;
    if (externalLink) externalLink.href = imgSrc;
    modal.style.display = 'flex';
  }

  // =========================================================================
  // VIEW 2: CORRIDOR CYCLIC LIFECYCLE HUB (STRAIGHT-LINE RIBBON DECK)
  // =========================================================================

  renderCorridorCyclesDeck(segments, tasks, mapInstance, filterKeyword = '', sortMode = 'oldest', presetStatus = 'all', pagination = { page: 1, pageSize: 10 }, filterRoadType = 'all') {
    const container = document.getElementById('corridor-cycles-deck');
    if (!container) return;

    // Toggle search clear button
    const clearBtn = document.getElementById('btn-clear-cycles-search');
    if (clearBtn) clearBtn.style.display = filterKeyword ? 'block' : 'none';

    // Update Presets UI Active State
    ['all', 'overdue', 'warning', 'growth', 'fresh'].forEach(p => {
      const btn = document.getElementById(`preset-cycle-${p}`);
      if (btn) {
        const targetVal = (p === 'growth') ? 'growing' : p;
        btn.classList.toggle('active', presetStatus === targetVal);
      }
    });

    // Map active tasks to segments
    const activeTasksList = (tasks || []).filter(t => {
      const st = (t.status || '').toLowerCase();
      return st !== 'approved' && st !== 'completed' && st !== 'selesai' && st !== 'valid';
    });
    const activeTaskSegmentMap = new Map();
    activeTasksList.forEach(t => {
      if (t.segmentId) activeTaskSegmentMap.set(String(t.segmentId), t);
    });

    // Filter Segments by Road Type:
    let eligibleSegments = [];
    if (filterRoadType === 'routine') {
      // 1. Khusus Jalur Rutin
      eligibleSegments = (segments || []).filter(s => !s.roadType || s.roadType === 'routine');
    } else if (filterRoadType === 'non_routine') {
      // 2. Seluruh Jalur Non-Rutin (Semua ruas non-rutin di sistem)
      eligibleSegments = (segments || []).filter(s => s.roadType === 'non_routine');
    } else if (filterRoadType === 'non_routine_active') {
      // 3. Jalur Non-Rutin yang ada SPK aktif saja
      eligibleSegments = (segments || []).filter(s => s.roadType === 'non_routine' && activeTaskSegmentMap.has(String(s.id)));
    } else {
      // 4. Default 'all': Semua Jalur Terpantau (Rutin selamanya + Non-Rutin dengan tugas aktif)
      eligibleSegments = (segments || []).filter(seg => {
        const isRoutine = !seg.roadType || seg.roadType === 'routine';
        if (isRoutine) return true;
        return activeTaskSegmentMap.has(String(seg.id));
      });
    }

    if (!eligibleSegments || eligibleSegments.length === 0) {
      if (window.beremApp?.isSyncing && !segments) {
        container.innerHTML = `
          <div style="grid-column: 1 / -1; display: flex; flex-direction: column; gap: 12px; padding: 20px;">
            <div class="skeleton-kanban-card" style="height: 120px;"></div>
            <div class="skeleton-kanban-card" style="height: 120px;"></div>
          </div>
        `;
        return;
      }
      this.renderPaginationControls('cycles-pagination', { currentPage: 1, totalItems: 0, pageSize: 10, scopeName: 'koridor' });
      container.innerHTML = `
        <div class="panel-card text-center py-12" style="grid-column: 1 / -1; background: rgba(15, 23, 42, 0.6); border: 1px dashed rgba(255,255,255,0.15); border-radius: 12px; padding: 40px 20px;">
          <div class="text-4xl mb-3">🔄</div>
          <div class="text-lg font-bold text-white mb-1">Tidak Ada Koridor Ruas Terpantau</div>
          <div class="text-sm text-muted mb-4">Tidak ada koridor ruas jalan pada kriteria tipe jalan saat ini.</div>
          <button type="button" class="btn-action-primary" style="padding: 6px 16px; font-size: 0.78rem; display: inline-flex; align-items: center; gap: 6px; margin: 0 auto;" onclick="window.beremApp.setCyclesRoadTypeFilter('all')">
            <span>↺</span> Tampilkan Semua Koridor
          </button>
        </div>
      `;
      return;
    }

    // Reference time and time travel offset
    const timeTravelOffsetDays = (mapInstance && mapInstance.timeTravelOffsetDays) ? mapInstance.timeTravelOffsetDays : 0;

    let kpiFresh = { count: 0, lengthM: 0 };
    let kpiGrowth = { count: 0, lengthM: 0 };
    let kpiWarning = { count: 0, lengthM: 0 };
    let kpiOverdue = { count: 0, lengthM: 0 };

    const segmentCardsData = eligibleSegments.map(segment => {
      // Slices calculation via map engine partition or fallback
      let intervals = [];
      const sldWorkLogs = (mapInstance && mapInstance.currentWorkLogs && mapInstance.currentWorkLogs.length > 0)
        ? mapInstance.currentWorkLogs
        : (window.beremApp?.activeLogs || []);
      if (mapInstance && mapInstance.partitionRoadIntoIntervals) {
        intervals = mapInstance.partitionRoadIntoIntervals(segment, tasks, timeTravelOffsetDays, sldWorkLogs);
      } else {
        // Fallback: tanpa map engine — hitung dari lastWorkDate dan gunakan systemSettings sebagai acuan
        const dc = (this.systemSettings && this.systemSettings.degradationCycles) || {};
        const cycleDays    = dc.cycleDays    || 30;
        const warningDays  = dc.warningDays  || 25;
        const growthDays   = dc.growthDays   || 20;
        // freshDays tidak perlu cek — jika < growthDays maka fresh
        const sc = (this.systemSettings && this.systemSettings.colors) || {};
        const colOverdue  = sc.overdue  || '#ef4444';
        const colWarning  = sc.warning  || '#f97316';
        const colGrowth   = sc.growth   || '#eab308';
        const colFresh    = sc.fresh    || '#10b981';

        const workDate = segment.lastWorkDate || segment.lastWork;
        let daysElapsed = 20;
        if (workDate) {
          const pt = new Date(workDate).getTime();
          if (!isNaN(pt)) daysElapsed = Math.max(0, Math.floor((Date.now() - pt) / 86400000));
        }
        daysElapsed += timeTravelOffsetDays;
        const isOverdue  = daysElapsed >= cycleDays;
        const isWarning  = daysElapsed >= warningDays;
        const isGrowing  = daysElapsed >= growthDays;
        const statusKey  = isOverdue ? 'overdue' : (isWarning ? 'warning' : (isGrowing ? 'growth' : 'fresh'));
        const color      = isOverdue ? colOverdue : (isWarning ? colWarning : (isGrowing ? colGrowth : colFresh));
        const label      = isOverdue
          ? `Kritis (≥${cycleDays} Hari)`
          : (isWarning ? `Atensi (${daysElapsed} Hari)` : (isGrowing ? `Menurun (${daysElapsed} Hari)` : `Bersih (${daysElapsed} Hari)`));
        intervals = [{
          startM: 0,
          endM: segment.lengthMeter || 100,
          staStart: segment.staStart,
          staEnd: segment.staEnd,
          lengthM: segment.lengthMeter || 100,
          daysElapsed: daysElapsed,
          color: color,
          label: label,
          statusKey: statusKey,
          teamName: segment.assignedTo || '-'
        }];
      }

      const totalLen = Math.max(1, segment.lengthMeter || 100);
      const oldestDays = Math.max(...intervals.map(i => i.daysElapsed || 0));
      const worstStatus = intervals.some(i => i.statusKey === 'overdue') ? 'overdue'
        : intervals.some(i => i.statusKey === 'warning') ? 'warning'
        : intervals.some(i => i.statusKey === 'growing') ? 'growing' : 'fresh';

      // Cleaned / Fresh length
      const cleanedMeters = intervals.filter(i => i.statusKey === 'fresh').reduce((acc, i) => acc + i.lengthM, 0);
      const cleanedPct = Math.min(100, Math.round((cleanedMeters / totalLen) * 100));

      // Aggregate KPIs
      if (worstStatus === 'fresh') { kpiFresh.count++; kpiFresh.lengthM += totalLen; }
      else if (worstStatus === 'growing') { kpiGrowth.count++; kpiGrowth.lengthM += totalLen; }
      else if (worstStatus === 'warning') { kpiWarning.count++; kpiWarning.lengthM += totalLen; }
      else { kpiOverdue.count++; kpiOverdue.lengthM += totalLen; }

      return {
        segment,
        intervals,
        totalLen,
        oldestDays,
        worstStatus,
        cleanedMeters,
        cleanedPct
      };
    });

    // Update KPI Barometer UI
    const formatKm = (m) => `${m.toLocaleString('id-ID')} m (${(m/1000).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} km)`;
    const totalLengthAll = kpiFresh.lengthM + kpiGrowth.lengthM + kpiWarning.lengthM + kpiOverdue.lengthM;

    this.setText('cycles-kpi-all-count', `${eligibleSegments.length} Ruas`);
    this.setText('cycles-kpi-all-val', formatKm(totalLengthAll));

    this.setText('cycles-kpi-fresh-count', `${kpiFresh.count} Ruas`);
    this.setText('cycles-kpi-fresh-val', formatKm(kpiFresh.lengthM));

    this.setText('cycles-kpi-growth-count', `${kpiGrowth.count} Ruas`);
    this.setText('cycles-kpi-growth-val', formatKm(kpiGrowth.lengthM));

    this.setText('cycles-kpi-warning-count', `${kpiWarning.count} Ruas`);
    this.setText('cycles-kpi-warning-val', formatKm(kpiWarning.lengthM));

    this.setText('cycles-kpi-overdue-count', `${kpiOverdue.count} Ruas`);
    this.setText('cycles-kpi-overdue-val', formatKm(kpiOverdue.lengthM));

    // Update active class on filter cards
    ['all', 'fresh', 'growth', 'warning', 'overdue'].forEach(st => {
      const el = document.getElementById(`preset-cycle-${st}`);
      if (el) {
        const isAct = (presetStatus === st) || (st === 'growth' && presetStatus === 'growing');
        el.classList.toggle('active', isAct);
      }
    });

    // Filter by keyword
    let filtered = segmentCardsData;
    if (filterKeyword) {
      const kw = filterKeyword.toLowerCase();
      filtered = filtered.filter(item => 
        item.segment.name.toLowerCase().includes(kw) ||
        item.segment.id.toLowerCase().includes(kw) ||
        (item.segment.roadName && item.segment.roadName.toLowerCase().includes(kw))
      );
    }

    // Filter by preset status
    if (presetStatus && presetStatus !== 'all') {
      filtered = filtered.filter(item => item.worstStatus === presetStatus);
    }

    // Sort cards
    if (sortMode === 'oldest') {
      filtered.sort((a, b) => b.oldestDays - a.oldestDays);
    } else if (sortMode === 'length') {
      filtered.sort((a, b) => b.totalLen - a.totalLen);
    } else if (sortMode === 'name') {
      filtered.sort((a, b) => a.segment.name.localeCompare(b.segment.name));
    }

    if (filtered.length === 0) {
      this.renderPaginationControls('cycles-pagination', {
        currentPage: 1,
        totalItems: 0,
        pageSize: pagination.pageSize || 10,
        scopeName: 'koridor'
      });
      container.innerHTML = `
        <div class="panel-card text-center py-12" style="grid-column: 1 / -1; background: rgba(15, 23, 42, 0.6); border: 1px dashed rgba(255,255,255,0.15); border-radius: 12px; padding: 40px 20px;">
          <div class="text-4xl mb-3">🔍</div>
          <div class="text-lg font-bold text-white mb-1">Tidak Ada Ruas Jalan Sesuai Filter</div>
          <div class="text-sm text-muted mb-4">Tidak ditemukan ruas jalan yang sesuai dengan kata kunci "${this.escapeHtml(filterKeyword)}" atau status siklus yang dipilih.</div>
          <button type="button" class="btn-action-primary" style="padding: 6px 16px; font-size: 0.78rem; display: inline-flex; align-items: center; gap: 6px; margin: 0 auto;" onclick="window.beremApp.resetCyclesFilters()">
            <span>↺</span> Reset Seluruh Filter Siklus
          </button>
        </div>
      `;
      return;
    }

    // Pagination Slicing
    const pageSize = pagination.pageSize || 10;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const currentPage = Math.max(1, Math.min(pagination.page || 1, totalPages));
    const startIdx = (currentPage - 1) * pageSize;
    const paginatedItems = filtered.slice(startIdx, startIdx + pageSize);

    // Render Pagination Controls
    this.renderPaginationControls('cycles-pagination', {
      currentPage,
      totalItems: filtered.length,
      pageSize,
      pageSizeOptions: [10, 25, 50, 100],
      scopeName: 'koridor',
      scopeKey: 'cycles'
    });

    container.innerHTML = paginatedItems.map(({ segment, intervals, totalLen, oldestDays, worstStatus, cleanedMeters, cleanedPct }) => {
      const isCustomCycle = segment.cycleConfig && segment.cycleConfig.isCustom;
      const globalCycleDays = this.systemSettings?.degradationCycles?.cycleDays || 30;
      const cycleLimit = isCustomCycle ? segment.cycleConfig.cycleDays : globalCycleDays;
      
      const colors = this.systemSettings?.colors || { fresh: '#10b981', growth: '#eab308', warning: '#f97316', overdue: '#ef4444' };
      let statusBadge = '';
      if (worstStatus === 'overdue') {
        statusBadge = `<span class="badge font-bold blink" style="background: ${colors.overdue}22; color: ${colors.overdue}; border: 1px solid ${colors.overdue}66;">🔴 KRITIS (Hari ke-${oldestDays})</span>`;
      } else if (worstStatus === 'warning') {
        statusBadge = `<span class="badge font-bold" style="background: ${colors.warning}22; color: ${colors.warning}; border: 1px solid ${colors.warning}66;">🟠 ATENSI (Hari ke-${oldestDays})</span>`;
      } else if (worstStatus === 'growing' || worstStatus === 'growth') {
        statusBadge = `<span class="badge font-bold" style="background: ${colors.growth}22; color: ${colors.growth}; border: 1px solid ${colors.growth}66;">🟡 MENURUN (Hari ke-${oldestDays})</span>`;
      } else {
        statusBadge = `<span class="badge font-bold" style="background: ${colors.fresh}22; color: ${colors.fresh}; border: 1px solid ${colors.fresh}66;">🟢 BERSIH (Hari ke-${oldestDays})</span>`;
      }

      const cycleBadge = isCustomCycle
        ? `<span class="badge badge-purple" style="font-size: 0.7rem;" title="Siklus Khusus Ruas Ini">⚡ Siklus: ${cycleLimit} Hari</span>`
        : `<span class="badge badge-neutral" style="font-size: 0.7rem; opacity: 0.7;" title="Mengikuti Siklus Standar Global">🌐 Siklus: ${cycleLimit} Hari (Global)</span>`;

      const isRoutine = !segment.roadType || segment.roadType === 'routine';
      const activeTask = activeTaskSegmentMap.get(String(segment.id));
      const typeBadge = isRoutine 
        ? `<span class="badge badge-cyan font-mono" style="font-size: 0.65rem; padding: 2px 7px;">🔄 Rutin</span>`
        : `<span class="badge badge-purple font-mono" style="font-size: 0.65rem; padding: 2px 7px; background: rgba(168,85,247,0.2); border: 1px solid #a855f7; color: #d8b4fe;">⚡ Non-Rutin (SPK: ${activeTask ? activeTask.id : 'Aktif'})</span>`;

      // Render Straight-Line Ribbon Diagram (SLD)
      const ribbonSlicesHtml = intervals.map(inv => {
        const isNarrow = inv.lengthM < (totalLen * 0.08);
        const escapedName = (segment.name || '').replace(/'/g, "\\'");
        const escapedLabel = (inv.label || '').replace(/'/g, "\\'");
        const escapedTeam = (inv.teamName || '-').replace(/'/g, "\\'");
        return `
          <div class="sld-slice" 
               style="flex: ${inv.lengthM}; background-color: ${inv.color};" 
               title="Panjang: ${inv.lengthM}m (${Math.round(inv.startM)}m - ${Math.round(inv.endM)}m) | Usia Siklus: ${inv.daysElapsed} Hari (${inv.label}) | Tim: ${inv.teamName}"
               onclick="event.stopPropagation(); window.beremApp?.showSldSliceInfo('${segment.id}', '${escapedName}', ${Math.round(inv.startM)}, ${Math.round(inv.endM)}, ${inv.daysElapsed}, '${escapedLabel}', '${escapedTeam}')">
            <div class="sld-slice-label ${isNarrow ? 'sld-slice-label-compact' : ''}">
              <span class="font-bold font-mono">${inv.daysElapsed}h</span>
              ${!isNarrow ? `<span class="font-mono text-muted">(${inv.lengthM}m)</span>` : ''}
            </div>
          </div>
        `;
      }).join('');

      return `
        <div class="corridor-cycle-card ${worstStatus === 'overdue' ? 'is-overdue' : ''}">
          <!-- Card Header -->
          <div class="corridor-cycle-header">
            <div class="corridor-meta-bar">
              <div class="corridor-meta-tags">
                <span class="corridor-id-tag font-mono text-cyan">${segment.id}</span>
                ${typeBadge}
                ${cycleBadge}
                <span class="badge badge-neutral font-mono sld-length-badge" style="font-size: 0.68rem;" title="Total Panjang Ruas">📏 ${(totalLen).toLocaleString('id-ID')} m</span>
              </div>
              <div class="corridor-status-group">
                ${statusBadge}
              </div>
            </div>
            <h1 class="corridor-name" title="${segment.name}">${segment.name}</h1>
          </div>

          <!-- Straight-Line Ribbon Diagram (SLD) -->
          <div class="sld-ribbon-container">
            <div class="sld-ribbon-track">
              ${ribbonSlicesHtml}
            </div>
            <div class="sld-ribbon-scale">
              <span class="sld-scale-start">STA 0+000 (0 m)</span>
              <span class="sld-scale-mid font-mono">
                <span class="sld-mini-progress" title="Bersih: ${cleanedPct}%"><span class="sld-mini-progress-fill" style="width: ${cleanedPct}%;"></span></span>
                <span>${cleanedMeters.toLocaleString('id-ID')} m (${cleanedPct}%) Bersih</span>
              </span>
              <span class="sld-scale-end">STA Akhir (${(totalLen).toLocaleString('id-ID')} m)</span>
            </div>
          </div>

          <!-- Card Metrics & Actions Footer -->
          <div class="corridor-cycle-footer">
            <div class="corridor-metrics-grid">
              <div class="corridor-metric-item">
                <span class="metric-lbl">Usia Siklus Tertua:</span>
                <span class="metric-val ${worstStatus === 'overdue' ? 'text-red font-bold' : (worstStatus === 'warning' ? 'text-amber' : 'text-slate-200')} font-mono">
                  ${oldestDays} Hari (Batas: ${cycleLimit}h)
                </span>
              </div>
              <div class="corridor-metric-item">
                <span class="metric-lbl">Kondisi Bersih:</span>
                <span class="metric-val ${cleanedPct >= 80 ? 'text-green' : 'text-cyan'} font-mono">
                  ${cleanedMeters.toLocaleString('id-ID')} m (${cleanedPct}%)
                </span>
              </div>
              <div class="corridor-metric-item">
                <span class="metric-lbl">Regu Bertugas:</span>
                <span class="metric-val text-slate-200" title="${segment.assignedTo || 'Belum Ditugaskan'}">
                  👥 ${segment.assignedTo || 'Belum Ditugaskan'}
                </span>
              </div>
            </div>

            <div class="corridor-card-actions">
              <button type="button" class="btn-action-primary" style="padding: 7px 12px; font-size: 0.76rem;" onclick="window.beremApp.focusSegmentOnMap('${segment.id}')">
                🎯 Fokus di Peta
              </button>
              <button type="button" class="btn-action-emerald" style="padding: 7px 14px; font-size: 0.76rem;" onclick="window.beremApp.openAssignModal('${segment.id}')">
                ⚡ + Terbitkan Disposisi
              </button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  // Render View 3: Spatial Dispatcher Kanban Board (Manual Admin Tasks Only with Advance Filters)
  renderKanbanBoard(tasks, onCardClick, filterState = {}) {
    const colScheduled = document.getElementById('kanban-col-scheduled') || document.getElementById('kanban-col-pending');
    const colProgress = document.getElementById('kanban-col-progress');
    const colOverdue = document.getElementById('kanban-col-overdue');
    const colSubmitted = document.getElementById('kanban-col-submitted');

    if (!colScheduled || !colProgress || !colSubmitted) return;

    const {
      keyword = '',
      urgency = 'all',
      team = 'all',
      taskType = 'all',
      dateStart = '',
      dateEnd = '',
      preset = 'all'
    } = filterState;

    // Filter out completed/approved tasks
    const rawList = Array.isArray(tasks) ? tasks : [];
    if (window.beremApp?.isSyncing && !tasks) {
      this.renderKanbanSkeleton();
      return;
    }
    const activeTasks = rawList.filter(task => {
      const st = (task.status || 'scheduled').toLowerCase();
      return !(st === 'approved' || st === 'completed' || st === 'selesai' || st === 'valid');
    });

    // Populate team select dropdown in filter flyout
    const teamSelect = document.getElementById('kanban-filter-team');
    if (teamSelect && window.beremApp?.activeTeams) {
      if (teamSelect.options.length <= 1 && window.beremApp.activeTeams.length > 0) {
        teamSelect.innerHTML = '<option value="all">Semua Regu Pelaksana</option>' +
          window.beremApp.activeTeams.map(tm => `<option value="${tm.id}">${tm.name}</option>`).join('');
        teamSelect.value = team || 'all';
      }
    }

    // Calculate Barometer KPI for preset pills
    let totalKritis = 0, totalTinggi = 0, totalNormal = 0;
    activeTasks.forEach(t => {
      const p = (t.priority || 'Normal').toLowerCase();
      if (p === 'kritis' || p === 'critical' || p === 'darurat') totalKritis++;
      else if (p === 'tinggi' || p === 'high' || p === 'urgent') totalTinggi++;
      else totalNormal++;
    });

    this.setText('kanban-stat-all', `${activeTasks.length} SPK`);
    this.setText('kanban-stat-kritis', `${totalKritis} SPK`);
    this.setText('kanban-stat-tinggi', `${totalTinggi} SPK`);
    this.setText('kanban-stat-normal', `${totalNormal} SPK`);

    // Update preset pills active class
    const effectivePreset = (urgency !== 'all' && preset === 'all') ? urgency : preset;
    ['all', 'kritis', 'tinggi', 'normal'].forEach(pr => {
      const el = document.getElementById(`preset-kanban-${pr}`);
      if (el) el.classList.toggle('active', effectivePreset === pr);
    });

    // Apply Filter Criteria
    const kwLower = keyword.trim().toLowerCase();
    const filteredTasks = activeTasks.filter(task => {
      // 1. Keyword search
      if (kwLower) {
        const idMatch = (task.id || '').toLowerCase().includes(kwLower);
        const nameMatch = (task.segmentName || '').toLowerCase().includes(kwLower);
        const segIdMatch = (task.segmentId || '').toLowerCase().includes(kwLower);
        const teamMatch = (task.teamName || '').toLowerCase().includes(kwLower);
        const supMatch = (task.supervisor || '').toLowerCase().includes(kwLower);
        const refMatch = (task.referenceNumber || task.directiveIssuedBy || '').toLowerCase().includes(kwLower);
        const instMatch = (task.instructions || task.notes || '').toLowerCase().includes(kwLower);
        if (!idMatch && !nameMatch && !segIdMatch && !teamMatch && !supMatch && !refMatch && !instMatch) {
          return false;
        }
      }

      // 2. Urgency filter
      const p = (task.priority || 'Normal').toLowerCase();
      let uLevel = 'normal';
      if (p === 'kritis' || p === 'critical' || p === 'darurat') uLevel = 'kritis';
      else if (p === 'tinggi' || p === 'high' || p === 'urgent') uLevel = 'tinggi';

      if (effectivePreset !== 'all' && uLevel !== effectivePreset) {
        return false;
      }
      if (urgency !== 'all' && uLevel !== urgency) {
        return false;
      }

      // 3. Team filter
      if (team !== 'all') {
        if (task.teamId !== team && task.teamName !== team) return false;
      }

      // 4. Source / TaskType filter
      if (taskType !== 'all') {
        if (task.taskType !== taskType) return false;
      }

      // 5. Date filter
      const taskDate = task.assignedDate || task.dueDate || (task.startTime ? task.startTime.split('T')[0] : '');
      if (dateStart && taskDate && taskDate < dateStart) return false;
      if (dateEnd && taskDate && taskDate > dateEnd) return false;

      return true;
    });

    // Update match count & filter badge
    this.setText('kanban-filter-match-count', filteredTasks.length);

    let activeFilterCount = 0;
    const activeChips = [];
    if (kwLower) {
      activeFilterCount++;
      activeChips.push({ label: `Kata Kunci: "${keyword}"`, key: 'keyword' });
    }
    if (urgency !== 'all') {
      activeFilterCount++;
      activeChips.push({ label: `Urgensi: ${urgency.toUpperCase()}`, key: 'urgency' });
    }
    if (team !== 'all') {
      activeFilterCount++;
      const teamObj = window.beremApp?.activeTeams?.find(t => t.id === team);
      activeChips.push({ label: `Regu: ${teamObj ? teamObj.name : team}`, key: 'team' });
    }
    if (taskType !== 'all') {
      activeFilterCount++;
      const sourceLabels = {
        'LEADERSHIP_URGENT': 'Arahan Pimpinan',
        'CITIZEN_REPORT': 'Aduan Warga',
        'EMERGENCY_BKO': 'Tanggap Darurat',
        'INTER_AGENCY_REQUEST': 'Lintas Instansi',
        'CITY_EVENT': 'Event Kota',
        'ROUTINE_CORRIDOR': 'Siklus Rutin',
        'OTHER_SOURCE': 'Lainnya'
      };
      activeChips.push({ label: `Sumber: ${sourceLabels[taskType] || taskType}`, key: 'taskType' });
    }
    if (dateStart) {
      activeFilterCount++;
      activeChips.push({ label: `Dari: ${dateStart}`, key: 'dateStart' });
    }
    if (dateEnd) {
      activeFilterCount++;
      activeChips.push({ label: `Sampai: ${dateEnd}`, key: 'dateEnd' });
    }

    const badgeEl = document.getElementById('kanban-active-filter-badge');
    if (badgeEl) {
      badgeEl.textContent = activeFilterCount;
      badgeEl.style.display = activeFilterCount > 0 ? 'inline-flex' : 'none';
    }

    const chipsRow = document.getElementById('kanban-active-chips-row');
    const chipsList = document.getElementById('kanban-active-chips-list');
    if (chipsRow && chipsList) {
      if (activeChips.length > 0) {
        chipsRow.style.display = 'flex';
        chipsList.innerHTML = activeChips.map(c => `
          <span class="filter-chip">
            ${c.label}
            <button type="button" class="btn-remove-chip" onclick="window.beremApp.removeKanbanFilterChip('${c.key}')">✕</button>
          </span>
        `).join('') + '<button type="button" class="btn-clear-all-chips" onclick="window.beremApp.resetKanbanFilters()">Hapus Semua</button>';
      } else {
        chipsRow.style.display = 'none';
        chipsList.innerHTML = '';
      }
    }

    // Groups storage
    const scheduledGroups = { kritis: [], tinggi: [], normal: [] };
    const progressGroups = {};
    const overdueGroups = {};
    const submittedGroups = {};

    let countScheduled = 0;
    let countProgress = 0;
    let countOverdue = 0;
    let countSubmitted = 0;

    const sourceTitles = {
      'LEADERSHIP_URGENT': '🏛️ Arahan Pimpinan',
      'CITIZEN_REPORT': '📢 Aduan Warga',
      'EMERGENCY_BKO': '⚡ Tanggap Darurat',
      'OTHER_SOURCE': '📌 Lainnya',
      'INTER_AGENCY_REQUEST': '🏢 Lintas Instansi',
      'CITY_EVENT': '🎪 Event Kota',
      'ROUTINE_CORRIDOR': '🔄 Siklus Rutin'
    };

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    // Date formatting helper for group headers
    const formatGroupDate = (rawDate) => {
      if (!rawDate || rawDate === 'Tanpa Tanggal') return 'Tanpa Tanggal';
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      const yesterdayStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;

      const tomorrow = new Date(now);
      tomorrow.setDate(now.getDate() + 1);
      const tomorrowStr = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;

      const monthsShort = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      let formatted = rawDate;
      if (rawDate.includes('-')) {
        const parts = rawDate.split('-');
        if (parts.length === 3) {
          const d = parseInt(parts[2], 10);
          const m = monthsShort[parseInt(parts[1], 10) - 1] || parts[1];
          formatted = `${d} ${m} ${parts[0]}`;
        }
      }

      if (rawDate === todayStr) return `Hari Ini (${formatted.split(' ')[0]} ${formatted.split(' ')[1]})`;
      if (rawDate === yesterdayStr) return `Kemarin (${formatted.split(' ')[0]} ${formatted.split(' ')[1]})`;
      if (rawDate === tomorrowStr) return `Besok (${formatted.split(' ')[0]} ${formatted.split(' ')[1]})`;
      return formatted;
    };

    filteredTasks.forEach(task => {
      const st = (task.status || 'scheduled').toLowerCase();

      // 1. Urgency Info (Icon & Color for Header)
      const p = (task.priority || 'Normal').trim();
      let urgencyIcon = '🟢';
      let urgencyColor = '#10b981';
      let urgencyBg = 'rgba(16, 185, 129, 0.15)';
      let urgencyBorder = 'rgba(16, 185, 129, 0.4)';
      let urgencyLevel = 'normal';

      if (p.toLowerCase() === 'kritis' || p.toLowerCase() === 'critical' || p.toLowerCase() === 'darurat') {
        urgencyIcon = '⚠️';
        urgencyColor = '#ef4444';
        urgencyBg = 'rgba(239, 68, 68, 0.18)';
        urgencyBorder = 'rgba(239, 68, 68, 0.45)';
        urgencyLevel = 'kritis';
      } else if (p.toLowerCase() === 'tinggi' || p.toLowerCase() === 'high' || p.toLowerCase() === 'urgent') {
        urgencyIcon = '🔥';
        urgencyColor = '#f59e0b';
        urgencyBg = 'rgba(245, 158, 11, 0.18)';
        urgencyBorder = 'rgba(245, 158, 11, 0.45)';
        urgencyLevel = 'tinggi';
      }

      // 2. Road Name
      const roadName = task.segmentName || (task.segmentId ? `Ruas ${task.segmentId}` : 'Ruas Jalan');

      // 3. Source Name & Distance
      let sourceName = sourceTitles[task.taskType] || '🎯 Sumber SPK';
      if (task.taskType === 'OTHER_SOURCE' && task.directiveIssuedBy && task.directiveIssuedBy.trim()) {
        sourceName = `📌 ${task.directiveIssuedBy.trim()}`;
      } else if (task.taskType === 'CITIZEN_REPORT' && task.directiveIssuedBy && task.directiveIssuedBy.trim()) {
        sourceName = `📢 ${task.directiveIssuedBy.trim()}`;
      }
      const distM = Number(task.targetLengthMeter || task.lengthMeter) || 0;

      // 4. Supervisor & Formatted Date
      const teamObj = (window.beremApp?.activeTeams || []).find(t => t.id === task.teamId || t.name === task.teamName);
      const supervisor = task.supervisor || (teamObj ? (teamObj.supervisor || teamObj.leader || teamObj.name) : (task.teamName || 'Mandor'));

      let rawDate = task.assignedDate || task.dueDate || (task.startTime ? task.startTime.split('T')[0] : '');
      let dateFormatted = '-';
      if (rawDate) {
        if (rawDate.includes('-')) {
          const parts = rawDate.split('-');
          if (parts.length === 3) {
            const d = parseInt(parts[2], 10);
            const monthsShort = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
            const m = monthsShort[parseInt(parts[1], 10) - 1] || parts[1];
            dateFormatted = `${d} ${m}`;
          } else {
            dateFormatted = rawDate;
          }
        } else {
          dateFormatted = rawDate;
        }
      }

      // 5. Overdue detection
      const taskDueDate = task.dueDate || (task.assignedDate || '');
      const isOverdue = (st === 'overdue') || ((st === 'scheduled' || st === 'in_progress' || st === 'pending') && taskDueDate && taskDueDate < todayStr);

      // 6. Canonical Progress Calculation for this task
      const allLogs = Array.isArray(window.beremApp?.activeLogs) ? window.beremApp.activeLogs : [];
      const calc = (window.beremCalculateTaskProgress || window.beremAPI?.calculateTaskProgress)
        ? (window.beremCalculateTaskProgress || window.beremAPI?.calculateTaskProgress)(task, allLogs)
        : { progressM: Number(task.progressLengthMeter) || 0, targetM: Number(task.targetLengthMeter || task.lengthMeter) || 100, pct: 0, logsCount: 0 };

      const progressM = calc.progressM;
      const targetLengthM = calc.targetM;
      const progressPct = calc.pct;
      const logsCount = calc.logsCount;

      // Determine progress bar styling & badge
      let barGradient = 'linear-gradient(90deg, #0ea5e9, #38bdf8)';
      let pctBadgeClass = 'badge badge-cyan font-mono';
      let progressStatusText = '⚡ Pengerjaan Berjalan';

      if (st === 'waiting_approval' || st === 'submitted' || st === 'menunggu_validasi') {
        barGradient = 'linear-gradient(90deg, #f59e0b, #d97706)';
        pctBadgeClass = 'badge badge-amber font-mono';
        progressStatusText = '⏳ Menunggu Validasi QA/QC';
      } else if (isOverdue) {
        barGradient = 'linear-gradient(90deg, #ef4444, #f97316)';
        pctBadgeClass = 'badge badge-red font-mono';
        progressStatusText = '🚨 Melewati Tenggat SLA';
      } else if (progressPct >= 100) {
        barGradient = 'linear-gradient(90deg, #10b981, #34d399)';
        pctBadgeClass = 'badge badge-green font-mono';
        progressStatusText = '🏆 Target Tercapai (100%)';
      } else if (progressM === 0 && (st === 'scheduled' || st === 'pending')) {
        barGradient = 'linear-gradient(90deg, #475569, #64748b)';
        pctBadgeClass = 'badge badge-slate font-mono';
        progressStatusText = '📅 Belum Ada Progres';
      }

      const cardHTML = `
        <div class="kanban-task-card" onclick="window.beremApp.openTaskDetailModal('${task.id}')" style="cursor: pointer; border-left: 3.5px solid ${urgencyColor}; padding: 10px 12px;" title="Klik untuk melihat detail penugasan">
          <!-- 1. Header: Logo Urgensi (Square) + Nama Ruas Jalan (Warna Urgensi) -->
          <div class="kanban-card-header" style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px;">
            <div class="kanban-urgency-square" style="background: ${urgencyBg}; border: 1px solid ${urgencyBorder}; font-size: 0.80rem; box-shadow: 0 0 8px ${urgencyBg};" title="Urgensi: ${task.priority || 'Normal'}">
              ${urgencyIcon}
            </div>
            <div class="kanban-task-title" style="font-size: 0.84rem; font-weight: 700; color: ${urgencyColor}; line-height: 1.25; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1;" title="${roadName}">
              ${roadName}
            </div>
            <div class="kanban-card-actions" style="display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0;">
              <button type="button" class="btn-kanban-card-edit" title="Edit Konfigurasi SPK (Admin)" onclick="event.stopPropagation(); window.beremApp.openEditTaskModal('${task.id}')">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 3px;">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                </svg>
                <span>Edit</span>
              </button>
              <button type="button" class="btn-kanban-card-delete" title="Hapus Penugasan SPK (Admin)" onclick="event.stopPropagation(); window.beremApp.handleDeleteTask('${task.id}')">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 2px;">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                  <line x1="10" y1="11" x2="10" y2="17" />
                  <line x1="14" y1="11" x2="14" y2="17" />
                </svg>
                <span>Hapus</span>
              </button>
            </div>
          </div>

          <!-- 2. Sumber & Jarak Target -->
          <div class="kanban-card-row-source-dist" style="display: flex; justify-content: space-between; align-items: center; font-size: 0.70rem; margin-bottom: 5px;">
            <span style="color: #38bdf8; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 62%;" title="${sourceName}">
              ${sourceName}
            </span>
            <span class="font-mono font-bold text-green" style="flex-shrink: 0; font-size: 0.68rem;">
              📏 Target ${distM.toLocaleString('id-ID')} m
            </span>
          </div>

          <!-- 3. Pengawas & Tanggal -->
          <div class="kanban-card-row-supervisor-date" style="display: flex; justify-content: space-between; align-items: center; font-size: 0.67rem; color: #94a3b8;">
            <span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 60%;" title="Pengawas: ${supervisor}">
              👨‍💼 ${supervisor}
            </span>
            <span class="font-mono" style="color: #cbd5e1; flex-shrink: 0;">
              📅 ${dateFormatted}
            </span>
          </div>

          <!-- 4. Progress Gauge: Realisasi Fisik (Meter & Persen) + Visual Mini Bar -->
          <div class="kanban-card-progress-section" style="margin-top: 7px; padding-top: 6px; border-top: 1px dashed rgba(255, 255, 255, 0.08);">
            <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.68rem; margin-bottom: 4px;">
              <span style="color: #94a3b8; display: inline-flex; align-items: center; gap: 4px;">
                <span>⚡ Realisasi:</span>
                <strong class="font-mono" style="color: ${progressM > 0 ? '#38bdf8' : '#64748b'};">${progressM.toLocaleString('id-ID')} / ${targetLengthM.toLocaleString('id-ID')} m</strong>
              </span>
              <span class="${pctBadgeClass}" style="font-size: 0.62rem; padding: 1px 6px;">
                ${progressPct}%
              </span>
            </div>
            <!-- Progress Bar Track -->
            <div style="height: 4.5px; background: rgba(255, 255, 255, 0.08); border-radius: 999px; overflow: hidden; position: relative;">
              <div style="height: 100%; width: ${progressPct}%; background: ${barGradient}; border-radius: 999px; transition: width 0.3s ease;"></div>
            </div>
            <!-- Sub Meta: Status & Laporan Count -->
            <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.64rem; color: #64748b; margin-top: 4px;">
              <span style="font-size: 0.63rem;">${progressStatusText}</span>
              ${logsCount > 0 ? `<span class="font-mono" style="color: #cbd5e1;">📋 ${logsCount} Log</span>` : '<span style="color: #475569;">0 Log</span>'}
            </div>
          </div>
        </div>
      `;

      // Grouping dispatch
      const dateKey = rawDate || 'Tanpa Tanggal';

      if (st === 'waiting_approval' || st === 'submitted' || st === 'menunggu_validasi') {
        if (!submittedGroups[dateKey]) submittedGroups[dateKey] = [];
        submittedGroups[dateKey].push(cardHTML);
        countSubmitted++;
      } else if (isOverdue) {
        if (!overdueGroups[dateKey]) overdueGroups[dateKey] = [];
        overdueGroups[dateKey].push(cardHTML);
        countOverdue++;
      } else if (st === 'in_progress' || st === 'progress' || st === 'sedang_dikerjakan' || progressM > 0) {
        if (!progressGroups[dateKey]) progressGroups[dateKey] = [];
        progressGroups[dateKey].push(cardHTML);
        countProgress++;
      } else {
        scheduledGroups[urgencyLevel].push(cardHTML);
        countScheduled++;
      }
    });

    // Helper: Render Urgency Groups (for Scheduled column) as Accordions
    const renderUrgencySection = (title, icon, color, list) => {
      if (!list || list.length === 0) return '';
      return `
        <div class="kanban-group-accordion">
          <div class="kanban-group-acc-header" onclick="this.closest('.kanban-group-accordion').classList.toggle('collapsed')" role="button" tabindex="0" title="Klik untuk membuka/menutup kelompok ${title}" style="border-left: 3px solid ${color};">
            <div style="display: flex; align-items: center; gap: 6px;">
              <svg class="acc-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M6 9l6 6 6-6"/>
              </svg>
              <span style="font-size: 0.68rem; font-weight: 800; color: ${color}; text-transform: uppercase; letter-spacing: 0.5px;">${icon} ${title}</span>
            </div>
            <span class="badge font-mono" style="font-size: 0.58rem; padding: 1px 6px; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1); color: #cbd5e1;">${list.length}</span>
          </div>
          <div class="kanban-group-acc-body">
            ${list.join('')}
          </div>
        </div>
      `;
    };

    // Helper: Render Date Groups (for Progress, Overdue, Submitted) as Accordions
    const renderDateGroupsSection = (groupsMap, themeColor = '#38bdf8') => {
      const dates = Object.keys(groupsMap);
      if (dates.length === 0) return '';

      // Sort dates
      dates.sort();

      return dates.map(dateKey => {
        const cards = groupsMap[dateKey];
        const displayLabel = formatGroupDate(dateKey);
        return `
          <div class="kanban-group-accordion">
            <div class="kanban-group-acc-header" onclick="this.closest('.kanban-group-accordion').classList.toggle('collapsed')" role="button" tabindex="0" title="Klik untuk membuka/menutup tanggal ${displayLabel}">
              <div style="display: flex; align-items: center; gap: 6px;">
                <svg class="acc-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M6 9l6 6 6-6"/>
                </svg>
                <span style="font-size: 0.68rem; font-weight: 700; color: #cbd5e1;">📅 ${displayLabel}</span>
              </div>
              <span class="badge font-mono" style="font-size: 0.58rem; padding: 1px 6px; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1); color: #94a3b8;">${cards.length}</span>
            </div>
            <div class="kanban-group-acc-body">
              ${cards.join('')}
            </div>
          </div>
        `;
      }).join('');
    };

    // Construct Columns HTML
    const htmlScheduled = [
      renderUrgencySection('Urgensi Kritis', '🚨', '#ef4444', scheduledGroups.kritis),
      renderUrgencySection('Prioritas Tinggi', '🔥', '#f59e0b', scheduledGroups.tinggi),
      renderUrgencySection('Prioritas Normal', '🟢', '#10b981', scheduledGroups.normal)
    ].filter(Boolean).join('');

    const htmlProgress = renderDateGroupsSection(progressGroups, '#eab308');
    const htmlOverdue = renderDateGroupsSection(overdueGroups, '#ef4444');
    const htmlSubmitted = renderDateGroupsSection(submittedGroups, '#f59e0b');

    // Render into Columns or Empty Fallbacks
    const makeEmptyKanbanCard = (icon, title, desc, accentColor = 'rgba(255,255,255,0.08)') => `
      <div style="padding: 22px 14px; text-align: center; background: rgba(15, 23, 42, 0.45); border: 1px dashed ${accentColor}; border-radius: 8px; margin: 6px 0;">
        <div style="font-size: 1.35rem; margin-bottom: 5px;">${icon}</div>
        <div style="font-size: 0.78rem; font-weight: 700; color: #cbd5e1; margin-bottom: 2px;">${title}</div>
        <div style="font-size: 0.68rem; color: #64748b; line-height: 1.3;">${desc}</div>
      </div>
    `;

    const emptyScheduled = makeEmptyKanbanCard('📅', 'Tidak Ada Tugas Antrean', 'Semua SPK telah dialokasikan atau selesai');
    const emptyProgress = makeEmptyKanbanCard('⚡', 'Tidak Ada Penugasan Aktif', 'Belum ada regu lapangan yang berstatus progres');
    const emptyOverdue = makeEmptyKanbanCard('🛡️', 'SLA Terjaga Aman', 'Nol tugas melewati tenggat waktu pengerjaan', 'rgba(16,185,129,0.25)');
    const emptySubmitted = makeEmptyKanbanCard('⚖️', 'Semua Tervalidasi', 'Tidak ada berkas yang tertahan di meja persetujuan');

    colScheduled.innerHTML = htmlScheduled || emptyScheduled;
    colProgress.innerHTML = htmlProgress || emptyProgress;
    if (colOverdue) colOverdue.innerHTML = htmlOverdue || emptyOverdue;
    colSubmitted.innerHTML = htmlSubmitted || emptySubmitted;

    // Update Column Badges
    this.setText('kanban-count-scheduled', countScheduled);
    this.setText('kanban-count-pending', countScheduled);
    this.setText('kanban-count-progress', countProgress);
    this.setText('kanban-count-overdue', countOverdue);
    this.setText('kanban-count-submitted', countSubmitted);

    // Update Mobile Tab Badges (< 1024px)
    this.setText('kanban-m-count-scheduled', countScheduled);
    this.setText('kanban-m-count-progress', countProgress);
    this.setText('kanban-m-count-overdue', countOverdue);
    this.setText('kanban-m-count-submitted', countSubmitted);

    // Update Nav Tab Badge
    const totalActiveTasks = countScheduled + countProgress + countOverdue + countSubmitted;
    this.setText('badge-kanban-count', `${totalActiveTasks} SPK`);
  }

  scrollKanbanCol(colKey) {
    const colMap = {
      'scheduled': 'kanban-column-scheduled',
      'progress': 'kanban-column-progress',
      'overdue': 'kanban-column-overdue',
      'submitted': 'kanban-column-submitted'
    };
    const colId = colMap[colKey];
    const colEl = document.getElementById(colId);
    const grid = document.getElementById('kanban-board-grid') || document.querySelector('.kanban-board-grid');
    if (colEl && grid) {
      grid.scrollTo({
        left: colEl.offsetLeft - grid.offsetLeft - 6,
        behavior: 'smooth'
      });
      document.querySelectorAll('.btn-kanban-mobile-tab').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-col') === colKey);
      });
    }
  }

  setupKanbanMobileScrollSync() {
    const grid = document.getElementById('kanban-board-grid') || document.querySelector('.kanban-board-grid');
    if (!grid) return;

    let scrollTimeout = null;
    grid.addEventListener('scroll', () => {
      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(() => {
        const cols = [
          { key: 'scheduled', el: document.getElementById('kanban-column-scheduled') },
          { key: 'progress', el: document.getElementById('kanban-column-progress') },
          { key: 'overdue', el: document.getElementById('kanban-column-overdue') },
          { key: 'submitted', el: document.getElementById('kanban-column-submitted') }
        ];
        const scrollLeft = grid.scrollLeft;
        let closestKey = 'scheduled';
        let minDiff = Infinity;
        cols.forEach(c => {
          if (c.el) {
            const diff = Math.abs((c.el.offsetLeft - grid.offsetLeft) - scrollLeft);
            if (diff < minDiff) {
              minDiff = diff;
              closestKey = c.key;
            }
          }
        });
        document.querySelectorAll('.btn-kanban-mobile-tab').forEach(b => {
          b.classList.toggle('active', b.getAttribute('data-col') === closestKey);
        });
      }, 50);
    }, { passive: true });
  }

  // =========================================================================
  // TASK DETAIL SIDE PANEL DRAWER (WIDTH 45%)
  // =========================================================================

  openTaskDetailSidePanel(task, activeTeams = [], activeSegments = []) {
    if (!task) return;
    this.currentSelectedDetailTask = task;

    // Immediately open Drawer & Backdrop
    const drawer = document.getElementById('side-panel-task-detail');
    const backdrop = document.getElementById('side-panel-task-backdrop');
    if (drawer) {
      drawer.classList.add('active', 'open');
    }
    if (backdrop) {
      backdrop.classList.add('active', 'open');
    }

    try {
      const sourceTitles = {
        'LEADERSHIP_URGENT': '🏛️ Arahan Pimpinan',
        'CITIZEN_REPORT': '📢 Aduan Warga',
        'EMERGENCY_BKO': '⚡ Tanggap Darurat',
        'OTHER_SOURCE': '📌 Lainnya',
        'INTER_AGENCY_REQUEST': '🏢 Lintas Instansi',
        'CITY_EVENT': '🎪 Event Kota',
        'ROUTINE_CORRIDOR': '🔄 Siklus Rutin'
      };

      // Priority
      const p = (task.priority || 'Normal').trim();
      let urgencyIcon = '🟢';
      let urgencyColor = '#10b981';
      let urgencyBg = 'rgba(16, 185, 129, 0.15)';
      let urgencyBorder = 'rgba(16, 185, 129, 0.4)';
      if (p.toLowerCase() === 'kritis' || p.toLowerCase() === 'critical' || p.toLowerCase() === 'darurat') {
        urgencyIcon = '⚠️';
        urgencyColor = '#ef4444';
        urgencyBg = 'rgba(239, 68, 68, 0.18)';
        urgencyBorder = 'rgba(239, 68, 68, 0.45)';
      } else if (p.toLowerCase() === 'tinggi' || p.toLowerCase() === 'high' || p.toLowerCase() === 'urgent') {
        urgencyIcon = '🔥';
        urgencyColor = '#f59e0b';
        urgencyBg = 'rgba(245, 158, 11, 0.18)';
        urgencyBorder = 'rgba(245, 158, 11, 0.45)';
      }

      // Status
      const st = (task.status || 'scheduled').toLowerCase();

      // Populate Fields
      this.setText('sp-task-id', task.id || 'SPK-XXXX');
      
      const iconBox = document.getElementById('sp-task-urgency-icon-box');
      if (iconBox) {
        iconBox.innerHTML = urgencyIcon;
        iconBox.style.background = urgencyBg;
        iconBox.style.borderColor = urgencyBorder;
      }

      const stBadgeEl = document.getElementById('sp-task-status-badge');
      if (stBadgeEl) {
        if (st === 'in_progress' || st === 'progress' || st === 'sedang_dikerjakan') {
          stBadgeEl.className = 'badge badge-yellow';
          stBadgeEl.textContent = 'Sedang Dikerjakan';
        } else if (st === 'waiting_approval' || st === 'submitted' || st === 'menunggu_validasi') {
          stBadgeEl.className = 'badge badge-amber blink';
          stBadgeEl.textContent = 'Menunggu Validasi';
        } else if (st === 'approved' || st === 'completed' || st === 'selesai' || st === 'valid') {
          stBadgeEl.className = 'badge badge-green';
          stBadgeEl.textContent = 'Selesai & Valid';
        } else if (st === 'overdue') {
          stBadgeEl.className = 'badge badge-red';
          stBadgeEl.textContent = '⚠️ Terlewat / Overdue';
        } else {
          stBadgeEl.className = 'badge badge-cyan';
          stBadgeEl.textContent = 'Terjadwal';
        }
      }

      const prioBadgeEl = document.getElementById('sp-task-priority-badge');
      if (prioBadgeEl) {
        prioBadgeEl.innerHTML = `${urgencyIcon} ${p}`;
        prioBadgeEl.style.background = urgencyBg;
        prioBadgeEl.style.color = urgencyColor;
        prioBadgeEl.style.border = `1px solid ${urgencyBorder}`;
      }

      this.setText('sp-task-created-sub', `Diterbitkan pada ${task.assignedDate || task.createdAt || new Date().toISOString().split('T')[0]}`);
      this.setText('sp-task-road-name', task.segmentName || (task.segmentId ? `Ruas ${task.segmentId}` : 'Ruas Jalan'));
      this.setText('sp-task-segment-id', task.segmentId || '-');
      this.setText('sp-task-sta-range', task.staRange || 'STA 00+000 - Selesai');
      this.setText('sp-task-distance', `${(Number(task.targetLengthMeter || task.lengthMeter) || 0).toLocaleString('id-ID')} m`);
      this.setText('sp-task-category', task.category || 'Potong Rumput & Perapihan Bahu Jalan');

      // Custom Corridors if any
      const corridorsWrap = document.getElementById('sp-task-custom-corridors-wrap');
      const corridorsList = document.getElementById('sp-task-custom-corridors-list');
      if (corridorsWrap && corridorsList) {
        if (Array.isArray(task.spatialCorridors) && task.spatialCorridors.length > 0) {
          corridorsWrap.style.display = 'block';
          corridorsList.innerHTML = task.spatialCorridors.map((c, i) => `
            <span style="font-size: 0.70rem; padding: 2px 8px; border-radius: 4px; background: rgba(56, 189, 248, 0.15); border: 1px solid rgba(56, 189, 248, 0.35); color: #e0f2fe;">
              🛣️ <strong>${c.name || 'Koridor ' + (i+1)}</strong> (${(c.lengthMeter || 0).toLocaleString('id-ID')} m)
            </span>
          `).join('');
        } else {
          corridorsWrap.style.display = 'none';
          corridorsList.innerHTML = '';
        }
      }

      // Source Info
      let sourceLabel = sourceTitles[task.taskType] || '🎯 Sumber SPK';
      if (task.taskType === 'OTHER_SOURCE' && task.directiveIssuedBy && task.directiveIssuedBy.trim()) {
        sourceLabel = `📌 ${task.directiveIssuedBy.trim()}`;
      } else if (task.taskType === 'CITIZEN_REPORT' && task.directiveIssuedBy && task.directiveIssuedBy.trim()) {
        sourceLabel = `📢 ${task.directiveIssuedBy.trim()}`;
      }
      this.setText('sp-task-type-label', sourceLabel);
      this.setText('sp-task-issuer', task.directiveIssuedBy || 'Admin Pusat Berem');
      this.setText('sp-task-ref-no', task.referenceNumber || task.citizenReportId || task.refNo || '-');
      this.setText('sp-task-instructions', task.instructions || task.notes || 'Pembersihan dan pemotongan rumput berkala di sepanjang koridor.');

      // Team & Supervisor Info
      const teamsArr = Array.isArray(activeTeams) ? activeTeams : [];
      const teamObj = teamsArr.find(t => String(t.id) === String(task.teamId) || t.name === task.teamName);
      this.setText('sp-task-team-name', task.teamName || (teamObj ? teamObj.name : 'Regu Belum Ditugaskan'));
      this.setText('sp-task-supervisor', task.supervisor || (teamObj ? (teamObj.supervisor || teamObj.leader || teamObj.name) : 'Mandor Lapangan'));
      this.setText('sp-task-personnel-count', `${teamObj ? (teamObj.personnelCount || (teamObj.personnel && teamObj.personnel.length) || 6) : 6} Personel`);
      this.setText('sp-task-vehicle', teamObj ? (teamObj.vehicle || teamObj.fleetNo || 'Pick-Up Operasional') : 'Pick-Up Operasional');

      // Timeline
      this.setText('sp-task-assigned-date', task.assignedDate || '-');
      this.setText('sp-task-due-date', task.dueDate || task.deadline || '-');
      const effectiveStart = task.actualStartTime || task.startTime;
      this.setText('sp-task-start-time', effectiveStart ? effectiveStart.replace('T', ' ') : '-');
      this.setText('sp-task-end-time', task.endTime ? task.endTime.replace('T', ' ') : '-');

      // Render Task Detail SLD Ribbon
      const segObj = (Array.isArray(activeSegments) ? activeSegments : (window.beremApp?.activeSegments || []))
        .find(s => String(s.id) === String(task.segmentId)) || {
          id: task.segmentId || 'SEG-TASK',
          name: task.segmentName || 'Ruas Penugasan',
          lengthMeter: Number(task.targetLengthMeter || task.lengthMeter) || 100,
          staStart: task.staStart,
          staEnd: task.staEnd,
          lastCleaned: task.assignedDate || task.createdAt
        };
      this.renderTaskDetailSLD(segObj, task);

      // Section 5: Buku Harian Kerja & Timeline Progres Harian SPK
      this.renderTaskWorkLogsBreakdown(task);
    } catch (err) {
      console.warn('Error populating side panel details:', err);
    }

    // Render / Update Leaflet Mini Map in Drawer
    setTimeout(() => {
      this.initOrUpdateTaskDetailMiniMap(task, activeSegments);
    }, 150);
  }

  renderTaskDetailSLD(seg, task) {
    const track = document.getElementById('sp-task-sld-track');
    const scaleStart = document.getElementById('sp-task-sld-scale-start');
    const scaleMid = document.getElementById('sp-task-sld-scale-mid');
    const scaleEnd = document.getElementById('sp-task-sld-scale-end');
    const breakdown = document.getElementById('sp-task-sld-breakdown');
    const statusBadge = document.getElementById('sp-task-sld-status-badge');

    if (!track || !seg) return;

    const totalLen = Math.max(1, Number(task?.targetLengthMeter || seg.lengthMeter) || 100);
    const mapInstance = window.beremApp?.map;
    const tasks = window.beremApp?.activeTasks || [];
    const timeTravelOffsetDays = (mapInstance && mapInstance.timeTravelOffsetDays) ? mapInstance.timeTravelOffsetDays : 0;

    let intervals = [];
    const allWorkLogs = (window.beremApp?.activeLogs && window.beremApp.activeLogs.length > 0)
      ? window.beremApp.activeLogs
      : (mapInstance && mapInstance.currentWorkLogs ? mapInstance.currentWorkLogs : []);

    if (mapInstance && mapInstance.partitionRoadIntoIntervals) {
      intervals = mapInstance.partitionRoadIntoIntervals(seg, tasks, timeTravelOffsetDays, allWorkLogs);
    } else {
      intervals = [{
        startM: 0,
        endM: totalLen,
        lengthM: totalLen,
        daysElapsed: 15,
        color: '#ef4444',
        label: 'Waktunya Pengerjaan Ulang (≥15 Hari)',
        statusKey: 'overdue'
      }];
    }

    // Generate Slices
    const slicesHtml = intervals.map(iv => {
      const sliceWidthPct = Math.max(1, ((iv.lengthM / totalLen) * 100)).toFixed(2);
      const days = iv.daysElapsed || 0;
      const tooltip = `STA ${Math.round(iv.startM)}m - ${Math.round(iv.endM)}m (${Math.round(iv.lengthM)}m) • Usia: ${days} Hari • ${iv.label || ''}`;

      return `
        <div class="sld-slice" 
             style="width: ${sliceWidthPct}%; background: ${iv.color};" 
             title="${tooltip}"
             data-days="${days}">
          ${parseFloat(sliceWidthPct) > 18 ? `<span class="sld-slice-label">${Math.round(iv.lengthM)}m</span>` : ''}
        </div>
      `;
    }).join('');

    track.innerHTML = slicesHtml;

    // Update Scale Text
    const staStartText = seg.staStart ? `STA ${seg.staStart} (0 m)` : `0 m`;
    const staEndText = seg.staEnd ? `STA ${seg.staEnd} (${totalLen.toLocaleString('id-ID')} m)` : `${totalLen.toLocaleString('id-ID')} m`;
    if (scaleStart) scaleStart.textContent = staStartText;
    if (scaleEnd) scaleEnd.textContent = staEndText;
    if (scaleMid) scaleMid.textContent = `📏 Target: ${totalLen.toLocaleString('id-ID')} Meter`;

    // Calculate Breakdown Meters per Status
    const stats = { fresh: 0, growing: 0, warning: 0, overdue: 0 };
    let oldestDays = 0;
    intervals.forEach(iv => {
      const key = iv.statusKey || 'overdue';
      if (stats[key] !== undefined) stats[key] += iv.lengthM;
      if (iv.daysElapsed > oldestDays) oldestDays = iv.daysElapsed;
    });

    if (breakdown) {
      const colors = this.systemSettings?.colors || { fresh: '#10b981', growth: '#eab308', warning: '#f97316', overdue: '#ef4444' };
      const chips = [];
      if (stats.fresh > 0) {
        const pct = Math.round((stats.fresh / totalLen) * 100);
        chips.push(`<span class="badge" style="font-size:0.65rem; padding: 2px 6px; background: ${colors.fresh}22; color: ${colors.fresh}; border: 1px solid ${colors.fresh}66;">🟢 Bersih: ${Math.round(stats.fresh)}m (${pct}%)</span>`);
      }
      if (stats.growing > 0) {
        const pct = Math.round((stats.growing / totalLen) * 100);
        chips.push(`<span class="badge" style="font-size:0.65rem; padding: 2px 6px; background: ${colors.growth}22; color: ${colors.growth}; border: 1px solid ${colors.growth}66;">🟡 Menurun: ${Math.round(stats.growing)}m (${pct}%)</span>`);
      }
      if (stats.warning > 0) {
        const pct = Math.round((stats.warning / totalLen) * 100);
        chips.push(`<span class="badge" style="font-size:0.65rem; padding: 2px 6px; background: ${colors.warning}22; color: ${colors.warning}; border: 1px solid ${colors.warning}66;">🟠 Atensi: ${Math.round(stats.warning)}m (${pct}%)</span>`);
      }
      if (stats.overdue > 0) {
        const pct = Math.round((stats.overdue / totalLen) * 100);
        chips.push(`<span class="badge" style="font-size:0.65rem; padding: 2px 6px; background: ${colors.overdue}22; color: ${colors.overdue}; border: 1px solid ${colors.overdue}66;">🔴 Kritis: ${Math.round(stats.overdue)}m (${pct}%)</span>`);
      }
      breakdown.innerHTML = chips.join('');
    }

    if (statusBadge) {
      const colors = this.systemSettings?.colors || { fresh: '#10b981', growth: '#eab308', warning: '#f97316', overdue: '#ef4444' };
      const dc = this.systemSettings?.degradationCycles || { freshDays: 15, growthDays: 20, warningDays: 25, cycleDays: 30 };
      if (oldestDays >= dc.cycleDays) {
        statusBadge.className = 'badge font-mono';
        statusBadge.style.background = `${colors.overdue}22`;
        statusBadge.style.color = colors.overdue;
        statusBadge.style.border = `1px solid ${colors.overdue}66`;
        statusBadge.textContent = `🔴 Kritis (${oldestDays}h)`;
      } else if (oldestDays > dc.growthDays) {
        statusBadge.className = 'badge font-mono';
        statusBadge.style.background = `${colors.warning}22`;
        statusBadge.style.color = colors.warning;
        statusBadge.style.border = `1px solid ${colors.warning}66`;
        statusBadge.textContent = `🟠 Atensi (${oldestDays}h)`;
      } else if (oldestDays > dc.freshDays) {
        statusBadge.className = 'badge font-mono';
        statusBadge.style.background = `${colors.growth}22`;
        statusBadge.style.color = colors.growth;
        statusBadge.style.border = `1px solid ${colors.growth}66`;
        statusBadge.textContent = `🟡 Menurun (${oldestDays}h)`;
      } else {
        statusBadge.className = 'badge font-mono';
        statusBadge.style.background = `${colors.fresh}22`;
        statusBadge.style.color = colors.fresh;
        statusBadge.style.border = `1px solid ${colors.fresh}66`;
        statusBadge.textContent = `🟢 Bersih (${oldestDays}h)`;
      }
    }
  }

  renderTaskWorkLogsBreakdown(task) {
    if (!task) return;

    const allLogs = Array.isArray(window.beremApp?.activeLogs) ? window.beremApp.activeLogs : [];
    const logMap = new Map();

    // 1. Kumpulkan semua log yang terikat dengan ID penugasan ini
    allLogs.forEach(l => {
      if (l && l.id && l.taskId && String(l.taskId).trim().toLowerCase() === String(task.id).trim().toLowerCase()) {
        logMap.set(l.id, l);
      }
    });

    // 2. Kumpulkan log embedded jika ada pada task (tangani string ID maupun objek)
    if (Array.isArray(task.logs)) {
      task.logs.forEach((tl, idx) => {
        if (typeof tl === 'string') {
          const matched = allLogs.find(l => l && String(l.id).trim().toLowerCase() === tl.trim().toLowerCase());
          if (matched) {
            logMap.set(matched.id, matched);
          } else if (!logMap.has(tl)) {
            logMap.set(tl, { id: tl, taskId: task.id, status: 'approved', distanceMeters: 0 });
          }
        } else if (tl && typeof tl === 'object') {
          const id = tl.id || tl.logId || `${task.id}-LOG-${idx + 1}`;
          if (!logMap.has(id)) {
            logMap.set(id, { ...tl, id, taskId: task.id });
          }
        }
      });
    }

    const taskWorkLogs = Array.from(logMap.values());
    // Urutkan kronologis naik (Hari ke-1 -> Hari ke-N)
    taskWorkLogs.sort((a, b) => {
      const ta = new Date(a.timestamp || a.startTime || a.verifiedAt || 0).getTime();
      const tb = new Date(b.timestamp || b.startTime || b.verifiedAt || 0).getTime();
      return ta - tb;
    });

    // Gunakan fungsi kalkulasi kanonikal agar akurat dan konsisten dengan kartu kanban
    const calc = (window.beremCalculateTaskProgress || window.beremAPI?.calculateTaskProgress)
      ? (window.beremCalculateTaskProgress || window.beremAPI?.calculateTaskProgress)(task, taskWorkLogs)
      : {
          progressM: Number(task.progressLengthMeter) || 0,
          targetM: Math.max(1, Number(task.targetLengthMeter || task.lengthMeter) || 100),
          pct: 0,
          remainingM: 100
        };

    const targetLengthM = calc.targetM;
    const currentProgressM = calc.progressM;
    const progressPct = calc.pct;
    const remainingM = calc.remainingM;

    const validatedLogs = taskWorkLogs.filter(l => l.status === 'approved');
    const validNonRejectedLogs = taskWorkLogs.filter(l => l.status !== 'rejected');

    // Update Percentage Badge di header Section 5
    const pctBadge = document.getElementById('sp-task-progress-pct-badge');
    if (pctBadge) {
      pctBadge.textContent = `${progressPct}% (${currentProgressM.toLocaleString('id-ID')} / ${targetLengthM.toLocaleString('id-ID')} m)`;
      if (progressPct >= 100) {
        pctBadge.className = 'badge badge-green font-mono';
      } else if (progressPct > 0) {
        pctBadge.className = 'badge badge-cyan font-mono';
      } else {
        pctBadge.className = 'badge badge-slate font-mono';
      }
    }

    // Update Progress Bar
    const barWrap = document.getElementById('sp-task-progress-bar-wrap');
    if (barWrap) {
      const barColor = progressPct >= 100 ? '#10b981' : (progressPct >= 50 ? '#0ea5e9' : '#f59e0b');
      barWrap.innerHTML = `
        <div style="background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; padding: 10px;">
          <div style="display: flex; justify-content: space-between; font-size: 0.72rem; margin-bottom: 6px;">
            <span style="color: #94a3b8;">Realisasi Fisik: <strong style="color: #38bdf8; font-family: monospace;">${currentProgressM.toLocaleString('id-ID')} m</strong></span>
            <span style="color: #94a3b8;">Sisa Target: <strong style="color: ${remainingM > 0 ? '#fbbf24' : '#34d399'}; font-family: monospace;">${remainingM.toLocaleString('id-ID')} m</strong></span>
          </div>
          <div style="height: 8px; background: rgba(255,255,255,0.08); border-radius: 999px; overflow: hidden; position: relative;">
            <div style="height: 100%; width: ${progressPct}%; background: linear-gradient(90deg, ${barColor}, #34d399); border-radius: 999px; transition: width 0.4s ease;"></div>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 0.65rem; color: #64748b; margin-top: 5px; font-family: monospace;">
            <span>Target: ${targetLengthM.toLocaleString('id-ID')} m</span>
            <span>${taskWorkLogs.length} Laporan Lapangan (${validatedLogs.length} Tervalidasi QA/QC)</span>
          </div>
        </div>
      `;
    }

    // Update Timeline List
    const timeline = document.getElementById('sp-task-worklogs-timeline');
    if (timeline) {
      if (taskWorkLogs.length === 0) {
        timeline.innerHTML = `
          <div style="text-align: center; padding: 22px 14px; background: rgba(15, 23, 42, 0.4); border-radius: 8px; border: 1px dashed rgba(255,255,255,0.1);">
            <div style="font-size: 1.5rem; margin-bottom: 4px;">📋</div>
            <div style="color: #f1f5f9; font-size: 0.8rem; font-weight: 700; margin-bottom: 2px;">Belum Ada Progres Harian</div>
            <div style="color: #94a3b8; font-size: 0.70rem;">Pengawas lapangan belum mengirimkan log progres untuk penugasan SPK ini.</div>
          </div>
        `;
      } else {
        timeline.innerHTML = taskWorkLogs.map((log, idx) => {
          const isApproved = log.status === 'approved';
          const isPending = log.status === 'pending_approval';
          const isDaily = log.submissionType === 'daily_progress';
          const isFinal = log.submissionType === 'final_completion';

          const typeBadge = isDaily
            ? `<span class="badge" style="background: rgba(14, 165, 233, 0.15); border: 1px solid rgba(14, 165, 233, 0.4); color: #38bdf8; font-size: 0.64rem;">⚡ Progres Harian</span>`
            : (isFinal
              ? `<span class="badge" style="background: rgba(245, 158, 11, 0.15); border: 1px solid rgba(245, 158, 11, 0.4); color: #fbbf24; font-size: 0.64rem;">🏆 Serah Terima Akhir</span>`
              : `<span class="badge badge-slate" style="font-size: 0.64rem;">Laporan Kerja</span>`);

          const statusBadge = isApproved
            ? `<span class="badge badge-green font-mono" style="font-size: 0.64rem;">✅ Tervalidasi QA/QC</span>`
            : (isPending
              ? `<span class="badge badge-yellow blink font-mono" style="font-size: 0.64rem;">⏳ Menunggu QA/QC</span>`
              : `<span class="badge badge-red font-mono" style="font-size: 0.64rem;">❌ Ditolak / Revisi</span>`);

          const borderColor = isApproved ? '#10b981' : (isPending ? '#f59e0b' : '#64748b');
          const distM = Number(log.distanceMeters) || 0;
          const dateStr = log.timestamp ? log.timestamp.split(' ')[0] : (log.date || log.startTime?.split(' ')[0] || `Hari #${idx + 1}`);

          const logPhotos = this.extractLogPhotos(log);

          return `
            <div class="road-log-card" style="background: rgba(15, 23, 42, 0.75); border-radius: 8px; padding: 10px 12px; border: 1px solid rgba(255,255,255,0.06); border-left: 4px solid ${borderColor};">
              <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; flex-wrap: wrap; gap: 4px;">
                <div style="display: flex; align-items: center; gap: 6px;">
                  <span class="font-mono text-cyan font-bold" style="font-size: 0.76rem;">📅 Hari ke-${idx + 1}</span>
                  <span class="text-slate-400 font-mono" style="font-size: 0.68rem;">(${dateStr})</span>
                  ${typeBadge}
                </div>
                <div>${statusBadge}</div>
              </div>

              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4px 8px; font-size: 0.72rem; margin-bottom: 6px; background: rgba(0,0,0,0.25); padding: 6px 8px; border-radius: 6px;">
                <div><span style="color: #94a3b8;">Jarak Hari Ini:</span> <strong style="color: #34d399; font-family: monospace;">+${distM.toLocaleString('id-ID')} m</strong></div>
                <div><span style="color: #94a3b8;">Klaim STA:</span> <span class="font-mono text-slate-200">${log.staClaim || '-'}</span></div>
                <div style="grid-column: span 2;"><span style="color: #94a3b8;">Pengawas/Regu:</span> <span class="text-slate-200">${log.inspectorName || log.teamName || task.teamName || '-'}</span></div>
                ${log.verifiedBy ? `<div style="grid-column: span 2;"><span style="color: #94a3b8;">Diverifikasi oleh:</span> <span class="text-emerald-400 font-semibold">${log.verifiedBy}</span> <span class="font-mono text-slate-400" style="font-size: 0.64rem;">(${log.verifiedAt || '-'})</span></div>` : ''}
                ${log.remarks ? `<div style="grid-column: span 2; border-top: 1px solid rgba(255,255,255,0.05); padding-top: 3px; color: #cbd5e1; font-style: italic;">"${log.remarks}"</div>` : ''}
              </div>

              ${this.renderKanbanOnDemandPhotoSlots(log, logPhotos)}

              <div style="margin-top: 6px; display: flex; justify-content: flex-end;">
                <button type="button" class="btn-action-neutral" style="padding: 3px 8px; font-size: 0.68rem;" onclick="window.beremApp.openLogDetailModal('${log.id}')">
                  🔍 Detail Log Lapangan
                </button>
              </div>
            </div>
          `;
        }).join('');
      }
    }
  }

  closeTaskDetailSidePanel() {
    const drawer = document.getElementById('side-panel-task-detail');
    const backdrop = document.getElementById('side-panel-task-backdrop');
    if (drawer) drawer.classList.remove('active', 'open');
    if (backdrop) backdrop.classList.remove('active', 'open');
  }

  initOrUpdateTaskDetailMiniMap(task, activeSegments = []) {
    const container = document.getElementById('sp-task-mini-map');
    if (!container || typeof L === 'undefined') return;

    try {
      if (container._leaflet_id && !this.taskDetailMiniMap) {
        container._leaflet_id = null;
        container.innerHTML = '';
      }

      if (!this.taskDetailMiniMap) {
        this.taskDetailMiniMap = L.map('sp-task-mini-map', {
          zoomControl: false,
          attributionControl: false,
          dragging: true,
          scrollWheelZoom: true
        }).setView([-3.695, 128.181], 14);

        // Offline-First Basemap Suite (ESRI Satelit & OSM)
        const basemaps = createBasemapPair();
        this.taskDetailBaseSatellite = basemaps.satellite;
        this.taskDetailBaseOsm = basemaps.osm;

        this.taskDetailBaseSatellite.addTo(this.taskDetailMiniMap).setOpacity(1);
        this.taskDetailCurrentBasemap = 'satellite';

        this.taskDetailMiniMapLayer = L.layerGroup().addTo(this.taskDetailMiniMap);
      } else {
        this.taskDetailMiniMap.invalidateSize();
        if (this.taskDetailMiniMapLayer) {
          this.taskDetailMiniMapLayer.clearLayers();
        }
      }

      // Sync Basemap Buttons Active State
      this.syncTaskDetailBasemapButtons();

      // Draw segment or custom corridors polyline
      const bounds = L.latLngBounds();
      let hasCoords = false;

      // Check custom corridors
      if (Array.isArray(task.spatialCorridors) && task.spatialCorridors.length > 0) {
        task.spatialCorridors.forEach(c => {
          if (Array.isArray(c.coordinates) && c.coordinates.length >= 2) {
            const latLngs = c.coordinates.map(pt => [pt.lat || pt[0], pt.lng || pt[1]]);
            const polyline = L.polyline(latLngs, {
              color: c.color || '#38bdf8',
              weight: 5,
              opacity: 0.95
            }).addTo(this.taskDetailMiniMapLayer);
            polyline.bindTooltip(c.name || 'Koridor', { permanent: false });
            latLngs.forEach(ll => bounds.extend(ll));
            hasCoords = true;
          }
        });
      }

      // If not custom, look up segment in activeSegments
      const segArr = Array.isArray(activeSegments) ? activeSegments : [];
      if (!hasCoords && task.segmentId) {
        const seg = segArr.find(s => String(s.id) === String(task.segmentId));
        if (seg && Array.isArray(seg.coordinates) && seg.coordinates.length >= 2) {
          const latLngs = seg.coordinates.map(pt => [pt.lat || pt[0], pt.lng || pt[1]]);
          const polyline = L.polyline(latLngs, {
            color: '#38bdf8',
            weight: 5,
            opacity: 0.95
          }).addTo(this.taskDetailMiniMapLayer);
          polyline.bindTooltip(seg.name || 'Ruas Jalan', { permanent: false });
          latLngs.forEach(ll => bounds.extend(ll));
          hasCoords = true;
        }
      }

      if (hasCoords && bounds.isValid()) {
        this.taskDetailMiniMap.fitBounds(bounds, { padding: [20, 20], maxZoom: 16 });
      } else {
        this.taskDetailMiniMap.setView([-3.695, 128.181], 13);
      }
    } catch (err) {
      console.warn('Mini map init error in task side panel:', err);
    }
  }

  setTaskDetailBasemap(mode) {
    if (!this.taskDetailMiniMap || !this.taskDetailBaseSatellite || !this.taskDetailBaseOsm) return;
    this.taskDetailCurrentBasemap = mode;

    if (mode === 'osm') {
      if (!this.taskDetailMiniMap.hasLayer(this.taskDetailBaseOsm)) {
        this.taskDetailBaseOsm.addTo(this.taskDetailMiniMap);
      }
      this.taskDetailBaseSatellite.setOpacity(0);
      this.taskDetailBaseOsm.setOpacity(1);
    } else {
      this.taskDetailBaseSatellite.setOpacity(1);
      if (this.taskDetailMiniMap.hasLayer(this.taskDetailBaseOsm)) {
        this.taskDetailBaseOsm.setOpacity(0);
      }
    }
    this.syncTaskDetailBasemapButtons();
  }

  syncTaskDetailBasemapButtons() {
    const isSat = this.taskDetailCurrentBasemap === 'satellite';
    const btnSat = document.getElementById('btn-sp-basemap-sat');
    const btnOsm = document.getElementById('btn-sp-basemap-osm');
    if (btnSat) btnSat.classList.toggle('active', isSat);
    if (btnOsm) btnOsm.classList.toggle('active', !isSat);
  }

  // =========================================================================
  // VIEW 4: DAILY WORK LOGS MASTER HUB (ALL LOGS AGGREGATED)
  // =========================================================================

  // =========================================================================
  // VIEW 4: DAILY WORK LOGS MASTER HUB (ALL LOGS AGGREGATED + SMART FILTER)
  // =========================================================================

  renderMasterWorkLogsView(workLogs, segments, teams, filterState = {}, pagination = { page: 1, pageSize: 10 }, tableState = null) {
    const tbody = document.getElementById('worklogs-master-tbody');
    if (!tbody) return;

    const {
      keyword = '',
      team = 'all',
      status = 'all',
      category = 'all',
      geofence = 'all',
      dateStart = '',
      dateEnd = '',
      preset = 'all'
    } = filterState;

    const logList = (workLogs && workLogs.length > 0) ? workLogs : [];
    const tState = tableState || window.beremApp?.tableState?.worklogs || { sortCol: null, sortDir: 'asc', filters: {} };
    const colFilters = tState.filters || {};
    const segmentMap = new Map((segments || []).map(s => [s.id, s]));

    // 0. Update sort icon states on header
    ['id', 'timestamp', 'segmentName', 'distanceMeters', 'teamName', 'category', 'remarks', 'status'].forEach(col => {
      const icon = document.getElementById(`sort-icon-wl-${col}`);
      const th = icon?.closest('th');
      if (icon && th) {
        if (tState.sortCol === col) {
          th.classList.toggle('sort-asc', tState.sortDir === 'asc');
          th.classList.toggle('sort-desc', tState.sortDir === 'desc');
          icon.textContent = tState.sortDir === 'asc' ? '▲' : '▼';
        } else {
          th.classList.remove('sort-asc', 'sort-desc');
          icon.textContent = '↕';
        }
      }
    });

    // 1. Calculate and update KPI Barometer
    const totalLogs = logList.length;
    const totalMeters = logList.reduce((acc, l) => acc + (Number(l.distanceMeters) || 0), 0);
    const pendingLogs = logList.filter(l => l.status === 'pending_approval');
    const approvedLogs = logList.filter(l => l.status === 'approved');

    this.setText('badge-worklogs-count', pendingLogs.length > 0 ? `${pendingLogs.length} QA` : `${totalLogs} Log`);
    this.setText('worklogs-stat-total', `${totalLogs} Log`);
    this.setText('worklogs-stat-meters', totalMeters > 0 ? `${(totalMeters / 1000).toFixed(1)} km` : '0 m');
    this.setText('worklogs-stat-pending', `${pendingLogs.length} Log`);
    this.setText('worklogs-stat-approved', `${approvedLogs.length} Log`);

    // Dynamic badge counter on Meja QA/QC subtab button
    const btnSubtabCards = document.getElementById('btn-subtab-worklog-cards');
    if (btnSubtabCards) {
      btnSubtabCards.innerHTML = pendingLogs.length > 0 
        ? `⚖️ Meja QA/QC <span class="badge badge-yellow blink" style="font-size:0.65rem; padding:1px 6px; margin-left:4px;">${pendingLogs.length}</span>` 
        : `⚖️ Meja QA/QC`;
    }

    // 2. Populate Team Filter Dropdown if needed
    const teamSelect = document.getElementById('worklogs-filter-team');
    if (teamSelect && teamSelect.options.length <= 1 && teams && teams.length > 0) {
      teams.forEach(t => {
        const opt = document.createElement('option');
        opt.value = t.name;
        opt.textContent = `👥 ${t.name}`;
        teamSelect.appendChild(opt);
      });
    }

    // 3. Clear button toggle in Search Bar
    const clearSearchBtn = document.getElementById('btn-clear-worklogs-search');
    if (clearSearchBtn) {
      clearSearchBtn.style.display = keyword ? 'block' : 'none';
    }

    // 4. Filter Logs Logic
    let filtered = logList;

    // Preset filter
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
        (l.remarks && l.remarks.toLowerCase().includes(kw)) ||
        (l.segmentId && segmentMap.get(l.segmentId)?.name && segmentMap.get(l.segmentId).name.toLowerCase().includes(kw))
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

    // Update Flyout Match Count
    this.setText('worklogs-filter-match-count', filtered.length);

    // 5. Active Filter Counter & Chips
    let activeFilterCount = 0;
    const activeChips = [];

    if (keyword) {
      activeFilterCount++;
      activeChips.push({ key: 'keyword', label: `🔍 "${keyword}"` });
    }
    if (team !== 'all') {
      activeFilterCount++;
      activeChips.push({ key: 'team', label: `👥 ${team}` });
    }
    if (status !== 'all') {
      activeFilterCount++;
      activeChips.push({ key: 'status', label: `⚡ Status: ${status === 'approved' ? 'Disetujui' : (status === 'pending_approval' ? 'Menunggu QA' : 'Ditolak')}` });
    }
    if (category !== 'all') {
      activeFilterCount++;
      activeChips.push({ key: 'category', label: `🏷️ ${category}` });
    }
    if (geofence !== 'all') {
      activeFilterCount++;
      activeChips.push({ key: 'geofence', label: geofence === 'valid' ? '🛰️ Hanya GPS Valid' : '🛰️ GPS Toleransi' });
    }
    if (dateStart || dateEnd) {
      activeFilterCount++;
      activeChips.push({ key: 'date', label: `📅 ${dateStart || '...'} s/d ${dateEnd || '...'}` });
    }
    if (preset !== 'all') {
      activeFilterCount++;
      activeChips.push({ key: 'preset', label: `⚡ Preset: ${preset === 'pending' ? 'Menunggu QA' : (preset === 'approved' ? 'Approved' : 'Hari Ini')}` });
    }

    // Update Active Filter Badge on Trigger Button
    const filterBadge = document.getElementById('worklogs-active-filter-badge');
    const triggerBtn = document.getElementById('btn-toggle-worklogs-filter') || document.getElementById('btn-smart-filter-trigger');
    const resetAllBtn = document.getElementById('btn-reset-worklogs-all-filters');
    const chipsRow = document.getElementById('worklogs-active-chips-row');
    const chipsList = document.getElementById('worklogs-active-chips-list');

    if (filterBadge) {
      filterBadge.textContent = activeFilterCount;
      filterBadge.style.display = activeFilterCount > 0 ? 'inline-block' : 'none';
    }
    if (triggerBtn) {
      triggerBtn.classList.toggle('active', activeFilterCount > 0);
    }
    if (resetAllBtn) {
      resetAllBtn.style.display = activeFilterCount > 0 ? 'inline-block' : 'none';
    }

    // Render Chips
    if (chipsRow && chipsList) {
      if (activeChips.length > 0) {
        chipsRow.style.display = 'flex';
        chipsList.innerHTML = activeChips.map(c => `
          <div class="worklog-chip">
            <span>${c.label}</span>
            <span class="worklog-chip-remove" onclick="window.beremApp.removeWorklogsFilter('${c.key}')" title="Hapus filter ini">✕</span>
          </div>
        `).join('');
      } else {
        chipsRow.style.display = 'none';
        chipsList.innerHTML = '';
      }
    }

    // Update Presets UI Active State
    ['all', 'pending', 'approved', 'today'].forEach(p => {
      const btn = document.getElementById(`preset-worklog-${p}`);
      if (btn) {
        btn.classList.toggle('active', preset === p);
      }
    });

    // 5b. Apply In-Table Column Filters
    if (colFilters.id) {
      const q = colFilters.id.toLowerCase();
      filtered = filtered.filter(l => (l.id || '').toLowerCase().includes(q));
    }
    if (colFilters.timestamp) {
      const q = colFilters.timestamp.toLowerCase();
      filtered = filtered.filter(l => (l.timestamp || l.date || '').toLowerCase().includes(q));
    }
    if (colFilters.segmentName) {
      const q = colFilters.segmentName.toLowerCase();
      filtered = filtered.filter(l => (l.segmentName || l.segmentId || '').toLowerCase().includes(q));
    }
    if (colFilters.distanceMeters) {
      const minM = parseFloat(colFilters.distanceMeters);
      if (!isNaN(minM)) {
        filtered = filtered.filter(l => (Number(l.distanceMeters) || 0) >= minM);
      }
    }
    if (colFilters.teamName) {
      const q = colFilters.teamName.toLowerCase();
      filtered = filtered.filter(l => (l.teamName || '').toLowerCase().includes(q));
    }
    if (colFilters.category && colFilters.category !== 'all') {
      filtered = filtered.filter(l => l.category === colFilters.category);
    }
    if (colFilters.remarks) {
      const q = colFilters.remarks.toLowerCase();
      filtered = filtered.filter(l => (l.remarks || '').toLowerCase().includes(q));
    }
    if (colFilters.status && colFilters.status !== 'all') {
      filtered = filtered.filter(l => l.status === colFilters.status);
    }

    // 6. Render Table Content & Empty / Skeleton State
    if (filtered.length === 0) {
      if (window.beremApp?.isSyncing && !workLogs) {
        this.renderTableSkeleton(tbody, 9, 8);
        return;
      }
      this.renderPaginationControls('worklogs-pagination', {
        currentPage: 1,
        totalItems: 0,
        pageSize: pagination.pageSize || 10,
        scopeName: 'log'
      });

      const isFilteredOut = totalLogs > 0;
      tbody.innerHTML = `
        <tr>
          <td colspan="9" style="padding: 36px 16px; text-align: center !important;">
            <div class="table-empty-state-card">
              <div style="font-size: 1.8rem; margin-bottom: 8px;">${isFilteredOut ? '🔍' : '📝'}</div>
              <div style="font-size: 0.95rem; font-weight: 700; color: #f8fafc; margin-bottom: 4px;">
                ${isFilteredOut ? 'Tidak Ada Log Sesuai Kriteria Filter' : 'Belum Ada Berkas Log Pengerjaan'}
              </div>
              <div style="font-size: 0.78rem; color: #94a3b8; margin-bottom: 14px; line-height: 1.4;">
                ${isFilteredOut 
                  ? 'Data log kerja tidak ditemukan berdasarkan kata kunci pencarian atau filter kolom aktif.' 
                  : 'Seluruh berkas log telah dihapus atau belum ada laporan baru dari regu lapangan.'}
              </div>
              ${isFilteredOut ? `
                <button type="button" class="btn-action-primary" style="padding: 6px 16px; font-size: 0.76rem; font-weight: 700; display: inline-flex; align-items: center; gap: 6px;" onclick="window.beremApp.resetColumnFilters('worklogs')">
                  <span>↺</span> Reset Seluruh Filter
                </button>
              ` : `
                <button type="button" class="btn-action-primary" style="padding: 6px 16px; font-size: 0.76rem; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; background: linear-gradient(135deg, #059669, #10b981); border-color: #34d399;" onclick="window.beremApp.openPetugasSimulatorModal()">
                  <span>📱</span> + Input Log Lapangan
                </button>
              `}
            </div>
          </td>
        </tr>
      `;
      return;
    }

    // 7. Sort Logs (Custom column sort or default newest first)
    let sorted = [...filtered];
    if (tState.sortCol) {
      const dir = tState.sortDir === 'desc' ? -1 : 1;
      const col = tState.sortCol;
      sorted.sort((a, b) => {
        let valA, valB;
        if (col === 'distanceMeters') {
          valA = Number(a.distanceMeters) || 0;
          valB = Number(b.distanceMeters) || 0;
        } else if (col === 'timestamp') {
          valA = new Date(a.timestamp || a.date || 0).getTime();
          valB = new Date(b.timestamp || b.date || 0).getTime();
        } else {
          valA = a[col] || '';
          valB = b[col] || '';
        }

        if (typeof valA === 'number' && typeof valB === 'number') {
          return (valA - valB) * dir;
        }
        return String(valA).localeCompare(String(valB), 'id', { numeric: true }) * dir;
      });
    } else {
      sorted.sort((a, b) => {
        const dateA = new Date(a.timestamp || a.date || 0);
        const dateB = new Date(b.timestamp || b.date || 0);
        return dateB - dateA;
      });
    }

    // Pagination Slicing
    const pageSize = pagination.pageSize || 10;
    const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
    const currentPage = Math.max(1, Math.min(pagination.page || 1, totalPages));
    const startIdx = (currentPage - 1) * pageSize;
    const paginatedLogs = sorted.slice(startIdx, startIdx + pageSize);

    // Render Pagination Controls
    this.renderPaginationControls('worklogs-pagination', {
      currentPage,
      totalItems: sorted.length,
      pageSize,
      pageSizeOptions: [10, 25, 50, 100],
      scopeName: 'log',
      scopeKey: 'worklogs'
    });

    const teamMap = new Map((teams || []).map(t => [t.name, t]));

    const isSuperAdmin = (window.beremApp?.currentUser?.role === 'super_admin');
    const canEdit = !window.beremApp?.currentUser || ['super_admin', 'admin'].includes(window.beremApp?.currentUser?.role);

    tbody.innerHTML = paginatedLogs.map(log => {
      const isApproved = log.status === 'approved';
      const isPending = log.status === 'pending_approval';
      const isRejected = log.status === 'rejected';

      const statusBadge = isApproved
        ? '<span class="badge badge-green font-bold">✓ Tervalidasi</span>'
        : (isPending ? '<span class="badge badge-yellow blink font-bold">⏳ Menunggu QA</span>' : '<span class="badge badge-red font-bold">✕ Ditolak</span>');

      const categoryBadge = this.getCategoryBadge(log.category);
      const teamObj = teamMap.get(log.teamName);
      const supervisor = log.supervisor || (teamObj ? teamObj.supervisor : 'Pengawas Lapangan');
      const segment = segmentMap.get(log.segmentId);
      const roadName = log.segmentName || (segment ? segment.name : log.segmentId);

      const geofenceBadge = log.geofenceValid
        ? '<span class="badge badge-green" style="font-size: 0.65rem; padding: 2px 6px;">✅ GPS Valid</span>'
        : '<span class="badge badge-amber" style="font-size: 0.65rem; padding: 2px 6px;">⚠️ Toleransi GPS</span>';

      const distM = Number(log.distanceMeters) || 0;
      const dateStr = log.timestamp || log.date || '-';

      return `
        <tr class="log-row" data-log-id="${log.id}">
          <td><span class="font-mono text-cyan font-bold">${log.id}</span></td>
          <td><span class="font-mono text-muted text-xs">🕒 ${dateStr}</span></td>
          <td><strong class="text-white">${roadName}</strong></td>
          <td><span class="font-mono font-bold text-green">${distM.toLocaleString('id-ID')} m</span> <span class="text-xs text-muted font-mono">(${(distM / 1000).toFixed(2)} km)</span></td>
          <td><span class="font-medium text-slate-200">👥 ${log.teamName || '-'}</span> <span class="text-xs text-muted">(${supervisor})</span></td>
          <td>${categoryBadge}</td>
          <td><span class="text-xs text-slate-300" title="${log.remarks || '-'}">${log.remarks || '-'}</span></td>
          <td style="text-align: center;">${statusBadge}</td>
          <td class="table-actions-cell" style="text-align: center; white-space: nowrap;">
            <div class="table-actions-wrapper">
              <button type="button" class="btn-table-action btn-view-action" onclick="window.beremApp.openLogDetailModal('${log.id}')" title="Buka Detail Log Lengkap & Galeri Foto Lapangan [${log.id}]">
                <span>🔍</span>
              </button>
              ${canEdit ? `
                <button type="button" class="btn-table-action btn-edit-action" onclick="window.beremApp.openEditWorkLogModal('${log.id}')" title="Edit Data Jurnal Log [${log.id}]">
                  <span>✏️</span>
                </button>
              ` : ''}
              ${isSuperAdmin ? `
                <button type="button" class="btn-table-action btn-delete-action" onclick="window.beremApp.handleDeleteWorkLog('${log.id}')" title="Hapus Berkas Log [${log.id}] Secara Permanen (Khusus Super Admin)">
                  <span>🗑️</span>
                </button>
              ` : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  // Render View: Enhanced Dedicated QA/QC Approval Desk (with Presets, Search & Pagination)
  renderApprovalDesk(workLogs, pagination = { page: 1, pageSize: 6 }, filterState = {}) {
    const container = document.getElementById('approval-workspace-list');
    if (!container) return;

    const allLogs = Array.isArray(workLogs) ? workLogs : [];
    const pendingList = allLogs.filter(l => l.status === 'pending_approval');
    const approvedList = allLogs.filter(l => l.status === 'approved');
    const rejectedList = allLogs.filter(l => l.status === 'rejected');

    // Update Badges & Counters
    const badge = document.getElementById('badge-approval-count');
    if (badge) {
      badge.textContent = pendingList.length;
      badge.style.display = pendingList.length > 0 ? 'inline-block' : 'none';
    }

    this.setText('approval-stat-pending', `${pendingList.length} Berkas`);
    this.setText('approval-stat-approved', `${approvedList.length} Valid`);
    this.setText('approval-stat-rejected', `${rejectedList.length} Ditolak`);
    this.setText('approval-stat-total', `${allLogs.length} Berkas`);

    // Extract filter states
    const preset = filterState.preset || 'pending';
    const keyword = (filterState.keyword || '').trim().toLowerCase();

    // Toggle active presets UI
    ['pending', 'approved', 'rejected', 'all'].forEach(p => {
      const el = document.getElementById(`preset-approval-${p}`);
      if (el) el.classList.toggle('active', preset === p);
    });

    // Filter by preset
    let filtered = allLogs;
    if (preset === 'pending') {
      filtered = pendingList;
    } else if (preset === 'approved') {
      filtered = approvedList;
    } else if (preset === 'rejected') {
      filtered = rejectedList;
    }

    // Filter by keyword search
    if (keyword) {
      filtered = filtered.filter(l =>
        (l.id && l.id.toLowerCase().includes(keyword)) ||
        (l.segmentName && l.segmentName.toLowerCase().includes(keyword)) ||
        (l.teamName && l.teamName.toLowerCase().includes(keyword)) ||
        (l.remarks && l.remarks.toLowerCase().includes(keyword))
      );
    }

    // Toggle clear search button
    const clearBtn = document.getElementById('btn-clear-approval-search');
    if (clearBtn) clearBtn.style.display = keyword ? 'block' : 'none';

    // Active Filters & Chips calculation for Meja QA/QC
    let activeFilterCount = 0;
    const activeChips = [];

    if (keyword) {
      activeFilterCount++;
      activeChips.push({ key: 'keyword', label: `🔍 "${keyword}"` });
    }
    if (preset !== 'pending') {
      activeFilterCount++;
      const presetLabels = {
        approved: '✅ Disetujui',
        rejected: '❌ Ditolak',
        all: '📋 Semua Berkas'
      };
      activeChips.push({ key: 'preset', label: `⚖️ ${presetLabels[preset] || preset}` });
    }

    // Update Active Filter Badge, Reset button, and active status display
    const filterBadge = document.getElementById('approval-active-filter-badge');
    const triggerBtn = document.getElementById('btn-toggle-approval-filter');
    const resetAllBtn = document.getElementById('btn-reset-approval-all-filters');
    const chipsRow = document.getElementById('approval-active-chips-row');
    const chipsList = document.getElementById('approval-active-chips-list');
    const activeStatusText = document.getElementById('approval-filter-active-status');

    if (activeStatusText) {
      const statusNames = {
        pending: 'Menunggu QA',
        approved: 'Disetujui',
        rejected: 'Ditolak',
        all: 'Semua Berkas'
      };
      activeStatusText.textContent = statusNames[preset] || 'Menunggu QA';
    }

    if (filterBadge) {
      filterBadge.textContent = activeFilterCount;
      filterBadge.style.display = activeFilterCount > 0 ? 'inline-block' : 'none';
    }
    if (triggerBtn) {
      triggerBtn.classList.toggle('active', activeFilterCount > 0);
    }
    if (resetAllBtn) {
      resetAllBtn.style.display = activeFilterCount > 0 ? 'inline-block' : 'none';
    }

    // Render Approval Chips
    if (chipsRow && chipsList) {
      if (activeChips.length > 0) {
        chipsRow.style.display = 'flex';
        chipsList.innerHTML = activeChips.map(c => `
          <div class="worklog-chip">
            <span>${c.label}</span>
            <span class="worklog-chip-remove" onclick="window.beremApp.removeApprovalFilter('${c.key}')" title="Hapus filter ini">✕</span>
          </div>
        `).join('');
      } else {
        chipsRow.style.display = 'none';
        chipsList.innerHTML = '';
      }
    }

    if (filtered.length === 0) {
      if (window.beremApp?.isSyncing && !workLogs) {
        this.renderApprovalSkeleton(container, 4);
        return;
      }
      this.renderPaginationControls('approval-pagination', {
        currentPage: 1,
        totalItems: 0,
        pageSize: pagination.pageSize || 6,
        scopeName: 'berkas'
      });

      // Tampilan kosong yang kontekstual: beri navigasi cepat ke tab lain jika ada data
      let emptyIcon, emptyTitle, emptyDesc, emptyAction = '';
      if (preset === 'pending') {
        if (approvedList.length > 0 || rejectedList.length > 0) {
          // Ada log tapi bukan pending — bantu admin menemukan mereka
          emptyIcon = '✅';
          emptyTitle = 'Tidak Ada Berkas Menunggu Validasi';
          emptyDesc = keyword
            ? `Tidak ada berkas <em>pending</em> yang cocok dengan kata kunci "<strong>${keyword}</strong>".`
            : 'Semua laporan masuk telah ditindaklanjuti.';
          if (approvedList.length > 0) {
            emptyAction += `<button class="btn-sm btn-outline mt-2 mr-2" style="padding:6px 14px; border-radius:8px; border:1px solid rgba(16,185,129,0.5); color:#10b981; cursor:pointer;" onclick="document.getElementById('preset-approval-approved')?.click()">✅ ${approvedList.length} Disetujui</button>`;
          }
          if (rejectedList.length > 0) {
            emptyAction += `<button class="btn-sm btn-outline mt-2" style="padding:6px 14px; border-radius:8px; border:1px solid rgba(239,68,68,0.5); color:#ef4444; cursor:pointer;" onclick="document.getElementById('preset-approval-rejected')?.click()">❌ ${rejectedList.length} Ditolak</button>`;
          }
        } else {
          emptyIcon = '🛡️';
          emptyTitle = 'Semua Laporan Pengerjaan Tuntas Tervalidasi';
          emptyDesc = 'Tidak ada berkas laporan masuk yang memerlukan tindakan validasi saat ini. Sistem akan memberi notifikasi otomatis saat laporan baru diterima.';
          emptyAction = `<button class="btn-sm btn-outline mt-2" style="padding:6px 14px; border-radius:8px; border:1px solid rgba(59,130,246,0.4); color:#60a5fa; cursor:pointer;" onclick="window.beremApp?.forceSyncFromCloud?.()">☁️ Refresh dari Cloud</button>`;
        }
      } else if (preset === 'approved') {
        emptyIcon = '📋';
        emptyTitle = 'Belum Ada Laporan yang Disetujui';
        emptyDesc = keyword ? `Tidak ada laporan disetujui dengan kata kunci "<strong>${keyword}</strong>".` : 'Laporan yang disetujui akan muncul di sini setelah validasi QA/QC.';
      } else if (preset === 'rejected') {
        emptyIcon = '📋';
        emptyTitle = 'Tidak Ada Laporan Ditolak';
        emptyDesc = keyword ? `Tidak ada laporan ditolak dengan kata kunci "<strong>${keyword}</strong>".` : 'Laporan yang ditolak untuk revisi akan muncul di sini.';
      } else {
        emptyIcon = '🔍';
        emptyTitle = 'Tidak Ada Berkas Sesuai Kriteria Filter';
        emptyDesc = 'Coba ubah preset status atau kata kunci pencarian Anda.';
      }

      container.innerHTML = `
        <div class="panel-card text-center py-12" style="grid-column: 1 / -1; background: rgba(15, 23, 42, 0.6); border: 1px dashed rgba(255,255,255,0.15); border-radius: 10px; padding: 40px 20px;">
          <div class="text-5xl mb-3">${emptyIcon}</div>
          <div class="text-xl font-bold text-white mb-1">${emptyTitle}</div>
          <div class="text-sm text-muted mb-3">${emptyDesc}</div>
          ${emptyAction ? `<div class="flex justify-center gap-2 flex-wrap">${emptyAction}</div>` : ''}
        </div>
      `;
      return;
    }

    const pageSize = pagination.pageSize || 6;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const currentPage = Math.max(1, Math.min(pagination.page || 1, totalPages));
    const startIdx = (currentPage - 1) * pageSize;
    const paginatedLogs = filtered.slice(startIdx, startIdx + pageSize);

    this.renderPaginationControls('approval-pagination', {
      currentPage,
      totalItems: filtered.length,
      pageSize,
      pageSizeOptions: [6, 12, 24, 48],
      scopeName: 'berkas',
      scopeKey: 'approval'
    });

    container.innerHTML = paginatedLogs.map(log => {
      const isPending = log.status === 'pending_approval';
      const isApproved = log.status === 'approved';
      const isDailyProgress = log.submissionType === 'daily_progress';
      const isFinalCompletion = log.submissionType === 'final_completion';
      const distM = Number(log.distanceMeters) || 0;

      const typeBadge = isDailyProgress
        ? `<span class="badge" style="background: rgba(14, 165, 233, 0.2); border: 1px solid #38bdf8; color: #38bdf8; font-size: 0.68rem; font-weight: 700;">⚡ Progres Harian (+${distM.toLocaleString('id-ID')} m)</span>`
        : (isFinalCompletion
          ? `<span class="badge" style="background: rgba(245, 158, 11, 0.2); border: 1px solid #f59e0b; color: #fbbf24; font-size: 0.68rem; font-weight: 700;">🏆 Serah Terima Akhir (100%)</span>`
          : '');

      const statusBadge = isPending 
        ? `<span class="badge badge-yellow blink">⏳ Menunggu Validasi QA/QC</span>`
        : (isApproved 
          ? `<span class="badge badge-emerald">✅ Terverifikasi Valid</span>` 
          : `<span class="badge badge-red">❌ Ditolak / Revisi</span>`);

      return `
        <div class="panel-card approval-card" style="margin-bottom: 0; display: flex; flex-direction: column; justify-content: space-between;">
          <div>
            <div class="approval-card-header" style="display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; margin-bottom: 10px;">
              <div>
                <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                  <span class="font-mono text-cyan font-bold" style="font-size: 0.82rem;">${log.id}</span>
                  ${typeBadge}
                  ${log.taskId ? `<span class="badge badge-slate font-mono" style="font-size: 0.65rem;">SPK: ${log.taskId}</span>` : ''}
                </div>
                <h4 class="approval-title" style="margin: 3px 0 0 0; font-size: 0.95rem; font-weight: 700; color: #f8fafc;">${log.segmentName || 'Ruas Jalan'}</h4>
              </div>
              <div>${statusBadge}</div>
            </div>

            <div class="approval-meta-grid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px; font-size: 0.74rem; background: rgba(0,0,0,0.3); padding: 10px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.06); margin-bottom: 10px;">
              <div><strong style="color: #94a3b8;">👥 Regu:</strong> <span style="color: #fff; font-weight: 600;">${log.teamName || '-'}</span></div>
              <div><strong style="color: #94a3b8;">🏷️ Kategori:</strong> <span style="color: var(--accent-cyan); font-weight: 600;">${log.category || '-'}</span></div>
              <div><strong style="color: #94a3b8;">📏 Realisasi:</strong> <span style="color: #34d399; font-weight: 700;">${distM.toLocaleString('id-ID')} m</span> <span style="font-size: 0.68rem; color: #94a3b8;">(${log.staClaim || '-'})</span></div>
              <div><strong style="color: #94a3b8;">📑 Jenis:</strong> <span style="color: ${isDailyProgress ? '#38bdf8' : '#fbbf24'}; font-weight: 700;">${isDailyProgress ? '⚡ Progres Harian (Lanjut)' : (isFinalCompletion ? '🏆 Serah Terima Akhir' : 'Laporan Lapangan')}</span></div>
              <div style="grid-column: span 2;">
                <strong style="color: #94a3b8;">📍 Lintasan Telemetri:</strong> 
                <span class="font-mono" style="color: #38bdf8;">
                  ${log.startCoords ? `${Number(log.startCoords[0]).toFixed(5)}, ${Number(log.startCoords[1]).toFixed(5)} ➔ ${log.endCoords ? `${Number(log.endCoords[0]).toFixed(5)}, ${Number(log.endCoords[1]).toFixed(5)}` : ''}` : (log.gpsLat ? `${Number(log.gpsLat).toFixed(5)}, ${Number(log.gpsLng).toFixed(5)}` : '-')}
                </span>
                ${log.waypoints && log.waypoints.length > 2 ? `<span class="badge badge-cyan font-mono" style="font-size: 0.62rem; margin-left: 6px;">${log.waypoints.length} Titik Geodesik</span>` : ''}
              </div>
              <div style="grid-column: span 2; border-top: 1px solid rgba(255,255,255,0.05); padding-top: 4px; margin-top: 2px;"><strong style="color: #94a3b8;">📝 Catatan Mandor:</strong> <em style="color: #e2e8f0;">"${log.remarks || '-'}"</em></div>
            </div>

            <div style="margin: 10px 0;">
              ${this.renderPhotoGalleryHTML(this.extractLogPhotos(log), { maxThumbHeight: 85, showCount: true, emptyText: 'Belum ada foto dokumentasi terlampir untuk laporan ini' })}
            </div>
          </div>

          <div class="approval-actions" style="margin-top: 12px; display: flex; gap: 8px;">
            ${isPending ? `
              <button class="btn-reject" onclick="window.beremApp.handleRejectLog('${log.id}')" style="flex: 1; padding: 8px 12px; font-size: 0.78rem; font-weight: 700; border-radius: 6px; background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.4); color: #f87171; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;">
                ✕ Tolak / Minta Revisi
              </button>
              <button class="btn-approve" onclick="window.beremApp.handleApproveLog('${log.id}')" style="flex: 1.3; padding: 8px 14px; font-size: 0.78rem; font-weight: 700; border-radius: 6px; background: ${isDailyProgress ? 'linear-gradient(135deg, #0284c7, #0ea5e9)' : 'linear-gradient(135deg, #059669, #10b981)'}; border: 1px solid ${isDailyProgress ? '#38bdf8' : '#34d399'}; color: #fff; box-shadow: 0 0 12px ${isDailyProgress ? 'rgba(14, 165, 233, 0.35)' : 'rgba(16, 185, 129, 0.35)'}; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;">
                ${isDailyProgress ? `✓ Setujui Progres (+${distM.toLocaleString('id-ID')}m)` : `🏆 Setujui Tuntas 100% (Final)`}
              </button>
            ` : `
              <button class="btn-action-neutral" onclick="window.beremApp.openLogDetailModal('${log.id}')" style="flex: 1; padding: 8px 12px; font-size: 0.78rem;">
                🔍 Lihat Detail Lengkap
              </button>
            `}
          </div>
        </div>
      `;
    }).join('');
  }

  // Render View 4: Crew & Fleet Management Hub with Advance Filters
  renderFleetHub(teams, segments, workLogs, filterState = {}, tasks = null) {
    const container = document.getElementById('fleet-cards-container');
    if (!container) return;

    const {
      keyword = '',
      status = 'all',
      minMembers = 'all',
      minEfficiency = 'all',
      preset = 'all'
    } = filterState;

    const rawTeams = Array.isArray(teams) ? teams : [];
    this.setText('badge-fleet-count', `${rawTeams.length} Regu`);

    const allTasks = tasks || window.beremApp?.activeTasks || [];

    // Precalculate truthful stats & operational status for each team (Synchronized with active tasks & QA logs)
    const enrichedTeams = rawTeams.map(team => {
      let stats;
      if (window.beremApp && typeof window.beremApp.calculateTeamPerformance === 'function') {
        stats = window.beremApp.calculateTeamPerformance(team, workLogs, allTasks);
      } else {
        const tId = String(team?.id || '').trim().toLowerCase();
        const tName = String(team?.name || '').trim().toLowerCase();
        const tTasks = (allTasks || []).filter(t => (t.teamId && String(t.teamId).trim().toLowerCase() === tId) || (t.teamName && String(t.teamName).trim().toLowerCase() === tName));
        const tLogs = (workLogs || []).filter(l => (l.teamId && String(l.teamId).trim().toLowerCase() === tId) || (l.teamName && String(l.teamName).trim().toLowerCase() === tName));
        const cMeters = tLogs.filter(l => l.status === 'approved').reduce((sum, l) => sum + (Number(l.distanceMeters) || 0), 0);
        const cKm = cMeters / 1000;
        const totalT = tTasks.length;
        const compT = tTasks.filter(t => t.status === 'completed' || t.status === 'approved').length;
        const actCount = tTasks.filter(t => ['in_progress', 'scheduled', 'ready', 'waiting_approval', 'pending'].includes(t.status)).length;
        const appLogs = tLogs.filter(l => l.status === 'approved').length;
        const hasAct = actCount > 0 || tLogs.some(l => l.status === 'in_progress' || l.status === 'waiting_approval');

        let eff = 0;
        let statusTxt = 'Belum Ada Tugas';
        let subClr = '#64748b';
        let valClr = '#94a3b8';
        let bgStyle = 'rgba(148, 163, 184, 0.05)';
        let borderStyle = 'rgba(148, 163, 184, 0.15)';
        let tip = 'Regu belum memiliki alokasi penugasan. Indeks efisiensi 0% (Siaga).';

        if (totalT === 0 && tLogs.length === 0) {
          eff = 0;
          statusTxt = 'Belum Ada Tugas';
        } else if (totalT > 0) {
          const tRate = compT / totalT;
          const targetM = tTasks.reduce((s, t) => s + (Number(t.targetLengthMeter) || 0), 0);
          const dRate = targetM > 0 ? Math.min(1.0, cMeters / targetM) : tRate;
          const qRate = tLogs.length > 0 ? (appLogs / tLogs.length) : tRate;
          eff = Math.min(100, Math.max(0, Math.round((tRate * 0.45 + dRate * 0.35 + qRate * 0.20) * 100)));
          if (eff === 0) {
            statusTxt = `${actCount} Tugas Berjalan`;
            subClr = '#f59e0b';
            valClr = '#fbbf24';
            bgStyle = 'rgba(245, 158, 11, 0.05)';
            borderStyle = 'rgba(245, 158, 11, 0.2)';
            tip = `${actCount} tugas aktif sedang dikerjakan. Belum ada capaian selesai.`;
          } else if (eff >= 85) {
            statusTxt = `${compT}/${totalT} Selesai • ${cKm.toFixed(1)} km`;
            subClr = '#10b981';
            valClr = '#34d399';
            bgStyle = 'rgba(16, 185, 129, 0.06)';
            borderStyle = 'rgba(16, 185, 129, 0.2)';
            tip = `Efisiensi Prima: ${compT} dari ${totalT} tugas selesai (${appLogs} log QA disetujui)`;
          } else {
            statusTxt = `${compT}/${totalT} Selesai • ${cKm.toFixed(1)} km`;
            subClr = '#38bdf8';
            valClr = '#38bdf8';
            bgStyle = 'rgba(56, 189, 248, 0.06)';
            borderStyle = 'rgba(56, 189, 248, 0.2)';
            tip = `Efisiensi Sinkron: ${compT} dari ${totalT} tugas selesai (${eff}%)`;
          }
        } else {
          eff = Math.min(100, Math.max(0, Math.round((appLogs / tLogs.length) * 100)));
          statusTxt = `${appLogs}/${tLogs.length} Log Valid`;
          subClr = eff >= 85 ? '#10b981' : '#38bdf8';
          valClr = eff >= 85 ? '#34d399' : '#38bdf8';
          bgStyle = eff >= 85 ? 'rgba(16, 185, 129, 0.06)' : 'rgba(56, 189, 248, 0.06)';
          borderStyle = eff >= 85 ? 'rgba(16, 185, 129, 0.2)' : 'rgba(56, 189, 248, 0.2)';
          tip = `Efisiensi QA Lapangan: ${appLogs} dari ${tLogs.length} log disetujui`;
        }

        stats = {
          efficiency: eff,
          completedKm: cKm,
          activeTasksCount: actCount,
          hasActiveTask: hasAct,
          statusText: statusTxt,
          subColor: subClr,
          valColor: valClr,
          bg: bgStyle,
          border: borderStyle,
          tooltip: tip
        };
      }
      return { team, ...stats };
    });

    // Calculate Barometer KPI for preset pills
    let totalDuty = 0, totalStandby = 0;
    enrichedTeams.forEach(t => {
      if (t.hasActiveTask) totalDuty++;
      else totalStandby++;
    });

    this.setText('fleet-stat-all', `${enrichedTeams.length} Regu`);
    this.setText('fleet-stat-standby', `${totalStandby} Regu`);
    this.setText('fleet-stat-duty', `${totalDuty} Regu`);

    const siagaPill = document.getElementById('fleet-siaga-pill');
    if (siagaPill) {
      if (enrichedTeams.length === 0) {
        siagaPill.innerHTML = `⚪ 0 Regu Terdaftar`;
      } else {
        siagaPill.innerHTML = totalDuty > 0
          ? `⚡ ${totalDuty} Regu Bertugas • ${totalStandby} Siaga`
          : `🟢 ${enrichedTeams.length} Regu Operasional • Siaga 100%`;
      }
    }

    const telemTeams = document.getElementById('telemetry-stat-teams');
    if (telemTeams) {
      telemTeams.textContent = `${rawTeams.length} Regu`;
    }
    const healthTeams = document.getElementById('health-stat-teams');
    if (healthTeams) {
      healthTeams.textContent = `${rawTeams.length} Regu`;
    }

    // Update preset pills active class
    const effectivePreset = (status !== 'all' && preset === 'all') ? status : preset;
    ['all', 'standby', 'duty'].forEach(pr => {
      const el = document.getElementById(`preset-fleet-${pr}`);
      if (el) el.classList.toggle('active', (pr === 'duty' ? 'active_duty' : pr) === effectivePreset);
    });

    // Apply Filter Criteria
    const kwLower = keyword.trim().toLowerCase();
    const filteredTeams = enrichedTeams.filter(({ team, hasActiveTask, efficiency }) => {
      // 1. Keyword search
      if (kwLower) {
        const nameMatch = (team.name || '').toLowerCase().includes(kwLower);
        const idMatch = (team.id || '').toLowerCase().includes(kwLower);
        const supMatch = (team.supervisor || '').toLowerCase().includes(kwLower);
        const eqMatch = (team.equipment || '').toLowerCase().includes(kwLower);
        const specMatch = (team.specialization || '').toLowerCase().includes(kwLower);
        if (!nameMatch && !idMatch && !supMatch && !eqMatch && !specMatch) {
          return false;
        }
      }

      // 2. Status filter
      if (effectivePreset === 'standby' && hasActiveTask) return false;
      if (effectivePreset === 'active_duty' && !hasActiveTask) return false;
      if (status === 'standby' && hasActiveTask) return false;
      if (status === 'active_duty' && !hasActiveTask) return false;

      // 3. Members filter
      const members = team.membersCount || 6;
      if (minMembers === '>=5' && members < 5) return false;
      if (minMembers === '<5' && members >= 5) return false;

      // 4. Efficiency filter
      if (minEfficiency === '>=90' && efficiency < 90) return false;
      if (minEfficiency === '<90' && efficiency >= 90) return false;

      return true;
    });

    // Update match count & filter badge
    this.setText('fleet-filter-match-count', filteredTeams.length);

    let activeFilterCount = 0;
    const activeChips = [];
    if (kwLower) {
      activeFilterCount++;
      activeChips.push({ label: `Kata Kunci: "${keyword}"`, key: 'keyword' });
    }
    if (status !== 'all') {
      activeFilterCount++;
      activeChips.push({ label: `Status: ${status === 'standby' ? 'Siaga' : 'Bertugas'}`, key: 'status' });
    }
    if (minMembers !== 'all') {
      activeFilterCount++;
      activeChips.push({ label: `Personel: ${minMembers}`, key: 'minMembers' });
    }
    if (minEfficiency !== 'all') {
      activeFilterCount++;
      activeChips.push({ label: `Efisiensi: ${minEfficiency}%`, key: 'minEfficiency' });
    }

    const badgeEl = document.getElementById('fleet-active-filter-badge');
    if (badgeEl) {
      badgeEl.textContent = activeFilterCount;
      badgeEl.style.display = activeFilterCount > 0 ? 'inline-flex' : 'none';
    }

    const chipsRow = document.getElementById('fleet-active-chips-row');
    const chipsList = document.getElementById('fleet-active-chips-list');
    if (chipsRow && chipsList) {
      if (activeChips.length > 0) {
        chipsRow.style.display = 'flex';
        chipsList.innerHTML = activeChips.map(c => `
          <span class="filter-chip">
            ${c.label}
            <button type="button" class="btn-remove-chip" onclick="window.beremApp.removeFleetFilterChip('${c.key}')">✕</button>
          </span>
        `).join('') + '<button type="button" class="btn-clear-all-chips" onclick="window.beremApp.resetFleetFilters()">Hapus Semua</button>';
      } else {
        chipsRow.style.display = 'none';
        chipsList.innerHTML = '';
      }
    }

    if (filteredTeams.length === 0) {
      if (rawTeams.length === 0) {
        container.innerHTML = `
          <div style="grid-column: 1 / -1; padding: 48px 24px; text-align: center; background: rgba(15, 23, 42, 0.6); border: 1px dashed rgba(255,255,255,0.12); border-radius: 12px;">
            <div style="font-size: 2.5rem; margin-bottom: 8px;">👥</div>
            <div style="font-weight: 700; color: #f1f5f9; font-size: 1.05rem; margin-bottom: 4px;">Belum Ada Regu Operasional Terdaftar</div>
            <div style="font-size: 0.80rem; color: #94a3b8; margin-bottom: 16px;">Sistem beroperasi murni dengan data server tanpa data dummy lokal. Daftarkan regu baru untuk memulai alokasi armada.</div>
            <button type="button" class="btn-action-primary" style="padding: 8px 20px; font-size: 0.82rem;" onclick="window.beremApp.openCreateTeamModal()">➕ Tambah Regu Baru</button>
          </div>
        `;
      } else {
        container.innerHTML = `
          <div style="grid-column: 1 / -1; padding: 48px 24px; text-align: center; background: rgba(15, 23, 42, 0.6); border: 1px dashed rgba(255,255,255,0.12); border-radius: 12px;">
            <div style="font-size: 2rem; margin-bottom: 8px;">🔍</div>
            <div style="font-weight: 700; color: #f1f5f9; font-size: 0.95rem; margin-bottom: 4px;">Tidak Ada Regu yang Sesuai</div>
            <div style="font-size: 0.78rem; color: #94a3b8; margin-bottom: 14px;">Silakan sesuaikan kata kunci atau kriteria filter lanjutan Anda.</div>
            <button type="button" class="btn-action-primary" style="padding: 6px 16px; font-size: 0.78rem;" onclick="window.beremApp.resetFleetFilters()">↺ Reset Filter</button>
          </div>
        `;
      }
      return;
    }

    const allSegs = (segments && segments.length > 0) ? segments : (window.beremApp?.activeSegments || []);

    container.innerHTML = filteredTeams.map(({ team, completedKm, activeTasksCount, hasActiveTask, efficiency, statusText, subColor, valColor, bg, border, tooltip }) => {
      // Dynamic Operational Status synced with real assigned tasks
      const isDuty = hasActiveTask;
      const isMaintenance = team.status === 'maintenance';
      let statusBadge = '';
      if (isMaintenance) {
        statusBadge = '<span class="badge badge-slate font-mono">🛠️ Perawatan / Off</span>';
      } else if (isDuty) {
        statusBadge = '<span class="badge badge-amber blink font-mono">⚡ Sedang Bertugas</span>';
      } else {
        statusBadge = '<span class="badge badge-green font-mono">🟢 Siaga di Posko</span>';
      }

      const avatarIcon = isMaintenance ? '🛠️' : (isDuty ? '⚡' : '👷');

      // Specialization badge & icon
      const specText = team.specialization || 'Potong Rumput';
      let specIcon = '🌿';
      const specLower = specText.toLowerCase();
      if (specLower.includes('cabut')) specIcon = '🌱';
      else if (specLower.includes('lumut')) specIcon = '🧼';
      else if (specLower.includes('semak') || specLower.includes('tebas')) specIcon = '🪓';
      else if (specLower.includes('saluran') || specLower.includes('drainase')) specIcon = '💧';
      else if (specLower.includes('general') || specLower.includes('multi')) specIcon = '⚡';

      // Clickable phone contact
      const rawContact = (team.contact || '').trim();
      const cleanPhone = rawContact.replace(/[^0-9+]/g, '');
      const contactHtml = rawContact && cleanPhone.length >= 6
        ? `<a href="tel:${cleanPhone}" class="fleet-contact-link" title="Hubungi Mandor via Telepon">📞 ${rawContact}</a>`
        : `<span class="text-slate-400 font-mono">${rawContact || '-'}</span>`;

      // Koridor Binaan - Non-trapping flex-wrap badge flow
      const assignedSegmentsList = Array.isArray(team.assignedSegments)
        ? team.assignedSegments
        : (team.assignedSegment && team.assignedSegment !== '-' ? [team.assignedSegment] : []);

      let corridorsContent = '';
      if (assignedSegmentsList.length > 0) {
        const maxChips = 3;
        const visibleSegments = assignedSegmentsList.slice(0, maxChips);
        const remainingCount = assignedSegmentsList.length - maxChips;

        const chipsHtml = visibleSegments.map(sId => {
          const segObj = allSegs.find(s => s.id === sId);
          const sName = segObj ? (segObj.name || segObj.roadName || sId) : sId;
          return `<span class="fleet-corridor-chip" title="${sName}">${sName}</span>`;
        }).join('');

        const moreChipHtml = remainingCount > 0
          ? `<span class="fleet-corridor-chip fleet-corridor-chip-more" title="${assignedSegmentsList.slice(maxChips).map(sId => {
              const segObj = allSegs.find(s => s.id === sId);
              return segObj ? (segObj.name || segObj.roadName || sId) : sId;
            }).join(', ')}">+${remainingCount} lainnya</span>`
          : '';

        corridorsContent = `
          <div class="fleet-corridors-wrap">
            ${chipsHtml}${moreChipHtml}
          </div>
        `;
      } else {
        corridorsContent = `<span class="fleet-corridor-empty">🌐 Siaga Bebas Seluruh Ruas (Floating Pool)</span>`;
      }

      return `
        <div class="fleet-card ${isDuty ? 'is-active-duty' : ''}" id="fleet-card-${team.id}">
          <!-- Enterprise Card Header -->
          <div class="fleet-card-header">
            <div class="fleet-header-top">
              <div class="fleet-identity-group">
                <div class="fleet-avatar-box">
                  ${avatarIcon}
                </div>
                <div class="fleet-title-meta">
                  <div class="fleet-id-status-row">
                    <span class="fleet-id-tag">${team.id || 'REGU'}</span>
                    ${statusBadge}
                    <span class="badge font-mono fleet-spec-pill" title="Kategori Spesialisasi: ${specText}">
                      ${specIcon} ${specText}
                    </span>
                  </div>
                  <h3 class="fleet-name" title="${team.name}">${team.name}</h3>
                </div>
              </div>
              <div class="fleet-header-actions-tool">
                <button type="button" class="btn-card-icon-action" onclick="window.beremApp.openEditTeamModal('${team.id}')" title="Edit Profil Regu">
                  ✏️
                </button>
                <button type="button" class="btn-card-icon-action btn-del-action" onclick="window.beremApp.confirmDeleteTeam('${team.id}')" title="Hapus Profil Regu">
                  🗑️
                </button>
              </div>
            </div>

            <!-- Dedicated Supervisor Panel (Symmetric & Highly Readable) -->
            <div class="fleet-supervisor-panel">
              <div class="fleet-supervisor-label-group">
                <span class="fleet-supervisor-icon">📋</span>
                <span class="fleet-supervisor-label">Pengawas</span>
              </div>
              <span class="fleet-supervisor-val" title="${team.supervisor || '-'}">
                ${team.supervisor || '-'}
              </span>
            </div>
          </div>

          <!-- Key Metrics Grid -->
          <div class="fleet-stats-grid">
            <div class="fleet-stat-item">
              <span class="fleet-stat-label">Jumlah Personel</span>
              <span class="fleet-stat-val">${team.membersCount || 0} Orang</span>
            </div>
            <div class="fleet-stat-item">
              <span class="fleet-stat-label">Kontak Lapangan</span>
              <span class="fleet-stat-val">${contactHtml}</span>
            </div>
            <div class="fleet-stat-item">
              <span class="fleet-stat-label">Cakupan Selesai</span>
              <span class="fleet-stat-val ${completedKm > 0 ? 'text-green font-bold' : 'text-slate-400'} font-mono">${completedKm.toFixed(2)} Km</span>
            </div>
            <div class="fleet-stat-item">
              <span class="fleet-stat-label">Tugas Berjalan</span>
              <span class="fleet-stat-val ${isDuty ? 'text-yellow font-bold' : 'text-slate-400'} font-mono">${activeTasksCount} Segmen</span>
            </div>
            <div class="fleet-stat-item fleet-stat-full">
              <span class="fleet-stat-label">Armada & Alat</span>
              <span class="fleet-stat-val text-slate-300" style="font-size: 0.73rem;">🚜 ${team.equipment || '-'}</span>
            </div>
            ${team.baseLocation ? `
            <div class="fleet-stat-item fleet-stat-full">
              <span class="fleet-stat-label">Posko Siaga</span>
              <span class="fleet-stat-val text-slate-300" style="font-size: 0.72rem;">📍 ${team.baseLocation}</span>
            </div>
            ` : ''}
            <!-- Koridor Binaan (N:M Multiple Segments - Clean Non-Trapping Flow) -->
            <div class="fleet-stat-item fleet-stat-full fleet-stat-corridors">
              <div class="fleet-corridors-header">
                <span class="fleet-stat-label" style="color: var(--accent-cyan); font-weight: 700;">🛣️ Koridor Binaan</span>
                <span class="badge badge-cyan font-mono" style="font-size: 0.58rem; padding: 1px 5px;">
                  ${assignedSegmentsList.length} Ruas
                </span>
              </div>
              ${corridorsContent}
            </div>
          </div>

          <!-- Performance & Progress Indicator (Synchronized with Real Field Operations) -->
          <div class="fleet-progress-ring-wrap" style="background: ${bg}; border-color: ${border}; transition: all 0.2s ease;" title="${tooltip}">
            <div class="fleet-progress-info">
              <div style="display: flex; flex-direction: column; gap: 1px;">
                <span class="fleet-progress-label">Indeks Efisiensi Kinerja</span>
                <span style="font-size: 0.65rem; color: ${subColor}; font-weight: 600;">${statusText}</span>
              </div>
              <div style="text-align: right;">
                <span class="fleet-progress-val" style="color: ${valColor}; font-size: 0.95rem;">${efficiency}%</span>
              </div>
            </div>
            <div class="fleet-progress-track">
              <div class="fleet-progress-fill" style="width: ${Math.min(100, Math.max(0, efficiency))}%; background: ${valColor}; box-shadow: 0 0 8px ${valColor}66;"></div>
            </div>
          </div>

          <!-- Action Buttons -->
          <div class="fleet-card-actions" style="display: grid; grid-template-columns: 1.2fr 1fr; gap: 8px;">
            <button type="button" class="btn-action-primary" onclick="window.beremApp.openAssignModal(null, '${team.id}')" style="font-size: 0.76rem; padding: 7px 10px;">
              📋 Alokasi Tugas
            </button>
            <button type="button" class="btn-action-emerald" onclick="window.beremUI.openTeamDetailSidePanel('${team.id}')" style="font-size: 0.76rem; padding: 7px 10px;">
              📝 Detail & Log
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  // Render View 6: Master Road Database Table Grid (with Interactive Sorting, Column Filtering & Pagination)
  renderMasterDatabaseTable(segments, pagination = { page: 1, pageSize: 10 }, tableState = null) {
    const tbody = document.getElementById('master-database-tbody');
    if (!tbody) return;

    let segmentList = segments || [];
    const state = tableState || window.beremApp?.tableState?.database || { sortCol: null, sortDir: 'asc', filters: {} };
    const filters = state.filters || {};

    // Update Geodatabase Header HUD Telemetry
    const allSegments = window.beremApp?.activeSegments || segments || [];
    const totalCount = allSegments.length;
    const routineCount = allSegments.filter(s => !s.roadType || s.roadType === 'routine').length;
    const nonRoutineCount = allSegments.filter(s => s.roadType === 'non_routine').length;
    const totalKm = (allSegments.reduce((sum, s) => sum + (Number(s.lengthMeter) || 0), 0) / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const elTotal = document.getElementById('db-stat-total');
    if (elTotal) elTotal.textContent = `${totalCount} Ruas`;
    const elRoutine = document.getElementById('db-stat-routine');
    if (elRoutine) elRoutine.textContent = `${routineCount}`;
    const elNonRoutine = document.getElementById('db-stat-non-routine');
    if (elNonRoutine) elNonRoutine.textContent = `${nonRoutineCount}`;
    const elKm = document.getElementById('db-stat-total-km');
    if (elKm) elKm.textContent = `${totalKm} km`;

    window.beremApp?.updateDatabaseFilterBadge();

    // 1. Update sort icon states on header
    ['id', 'name', 'roadType', 'lengthMeter', 'category', 'cycleDays', 'status', 'assignedTo', 'lastUpdate'].forEach(col => {
      const icon = document.getElementById(`sort-icon-db-${col}`);
      const th = icon?.closest('th');
      if (icon && th) {
        if (state.sortCol === col) {
          th.classList.toggle('sort-asc', state.sortDir === 'asc');
          th.classList.toggle('sort-desc', state.sortDir === 'desc');
          icon.textContent = state.sortDir === 'asc' ? '▲' : '▼';
        } else {
          th.classList.remove('sort-asc', 'sort-desc');
          icon.textContent = '↕';
        }
      }
    });

    // 2. Apply Column-specific filters
    if (filters.id) {
      const q = filters.id.toLowerCase();
      segmentList = segmentList.filter(s => (s.id || '').toLowerCase().includes(q));
    }
    if (filters.name) {
      const q = filters.name.toLowerCase();
      segmentList = segmentList.filter(s => (s.name || '').toLowerCase().includes(q));
    }
    if (filters.roadType && filters.roadType !== 'all') {
      if (filters.roadType === 'non_routine') {
        segmentList = segmentList.filter(s => s.roadType === 'non_routine');
      } else {
        segmentList = segmentList.filter(s => !s.roadType || s.roadType === 'routine');
      }
    }
    if (filters.length) {
      const minLen = parseFloat(filters.length);
      if (!isNaN(minLen)) {
        segmentList = segmentList.filter(s => (s.lengthMeter || 0) >= minLen);
      }
    }
    if (filters.category && filters.category !== 'all') {
      const q = filters.category.toLowerCase();
      segmentList = segmentList.filter(s => {
        const catStr = String(s.category || '').toLowerCase();
        const acts = Array.isArray(s.activities) ? s.activities.map(a => String(a).toLowerCase()) : [];
        const cats = Array.isArray(s.categories) ? s.categories.map(a => String(a).toLowerCase()) : [];
        return catStr.includes(q) || acts.some(a => a.includes(q)) || cats.some(a => a.includes(q));
      });
    }
    if (filters.cycle && filters.cycle !== 'all') {
      if (filters.cycle === 'custom') {
        segmentList = segmentList.filter(s => s.cycleConfig && s.cycleConfig.isCustom);
      } else if (filters.cycle === 'global') {
        segmentList = segmentList.filter(s => !s.cycleConfig || !s.cycleConfig.isCustom);
      }
    }
    if (filters.status && filters.status !== 'all') {
      segmentList = segmentList.filter(s => s.status === filters.status);
    }
    if (filters.assignedTo) {
      const q = filters.assignedTo.toLowerCase();
      segmentList = segmentList.filter(s => (s.assignedTo || '').toLowerCase().includes(q));
    }
    if (filters.lastUpdate) {
      const q = filters.lastUpdate.toLowerCase();
      segmentList = segmentList.filter(s => (s.lastUpdate || '').toLowerCase().includes(q));
    }

    // 3. Apply Column Sorting
    if (state.sortCol) {
      const dir = state.sortDir === 'desc' ? -1 : 1;
      const col = state.sortCol;
      segmentList = [...segmentList].sort((a, b) => {
        let valA, valB;
        if (col === 'cycleDays') {
          const globalDays = this.systemSettings?.degradationCycles?.cycleDays || 30;
          valA = (a.cycleConfig && a.cycleConfig.isCustom) ? Number(a.cycleConfig.cycleDays) : globalDays;
          valB = (b.cycleConfig && b.cycleConfig.isCustom) ? Number(b.cycleConfig.cycleDays) : globalDays;
        } else if (col === 'lengthMeter') {
          valA = Number(a.lengthMeter) || 0;
          valB = Number(b.lengthMeter) || 0;
        } else if (col === 'roadType') {
          valA = a.roadType || 'routine';
          valB = b.roadType || 'routine';
        } else if (col === 'category') {
          const actsA = (Array.isArray(a.activities) && a.activities.length > 0) ? a.activities.join(', ') : (a.category || '');
          const actsB = (Array.isArray(b.activities) && b.activities.length > 0) ? b.activities.join(', ') : (b.category || '');
          valA = actsA;
          valB = actsB;
        } else {
          valA = a[col] || '';
          valB = b[col] || '';
        }

        if (typeof valA === 'number' && typeof valB === 'number') {
          return (valA - valB) * dir;
        }
        return String(valA).localeCompare(String(valB), 'id', { numeric: true }) * dir;
      });
    }

    // 4. Handle Empty State & Skeleton Loading
    if (segmentList.length === 0) {
      if (window.beremApp?.isSyncing && !segments) {
        this.renderTableSkeleton(tbody, 10, 8);
        return;
      }
      this.renderPaginationControls('database-pagination', { currentPage: 1, totalItems: 0, pageSize: 10, scopeName: 'ruas' });
      tbody.innerHTML = `
        <tr>
          <td colspan="10" style="padding: 36px 16px; text-align: center !important;">
            <div class="table-empty-state-card">
              <div style="font-size: 1.8rem; margin-bottom: 8px;">🗄️</div>
              <div style="font-size: 0.95rem; font-weight: 700; color: #f8fafc; margin-bottom: 4px;">Tidak Ada Ruas Jalan Sesuai Filter</div>
              <div style="font-size: 0.78rem; color: #94a3b8; margin-bottom: 14px; line-height: 1.4;">Data ruas jalan tidak ditemukan berdasarkan kata kunci pencarian atau filter kolom aktif.</div>
              <button type="button" class="btn-action-primary" style="padding: 6px 16px; font-size: 0.76rem; font-weight: 700; display: inline-flex; align-items: center; gap: 6px;" onclick="window.beremApp.resetColumnFilters('database')">
                <span>↺</span> Reset Seluruh Filter
              </button>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    // 5. Pagination & Render Rows
    const pageSize = pagination.pageSize || 10;
    const totalPages = Math.max(1, Math.ceil(segmentList.length / pageSize));
    const currentPage = Math.max(1, Math.min(pagination.page || 1, totalPages));
    const startIdx = (currentPage - 1) * pageSize;
    const paginatedSegments = segmentList.slice(startIdx, startIdx + pageSize);

    this.renderPaginationControls('database-pagination', {
      currentPage,
      totalItems: segmentList.length,
      pageSize,
      pageSizeOptions: [10, 25, 50, 100],
      scopeName: 'ruas',
      scopeKey: 'database'
    });

    const isPimpinan = document.body.classList.contains('role-pimpinan') || (window.beremApp?.currentUser?.role === 'pimpinan');
    const isSuperAdmin = (window.beremApp?.currentUser?.role === 'super_admin');

    tbody.innerHTML = paginatedSegments.map(seg => {
      const statusBadge = this.getLogStatusBadge(seg.status);
      const segActivities = (Array.isArray(seg.activities) && seg.activities.length > 0)
        ? seg.activities
        : ((Array.isArray(seg.categories) && seg.categories.length > 0)
          ? seg.categories
          : (seg.category || 'Potong Rumput'));
      const catBadge = this.getCategoryBadge(segActivities);
      const isCustomCycle = seg.cycleConfig && seg.cycleConfig.isCustom;
      const globalCycleDays = this.systemSettings?.degradationCycles?.cycleDays || 30;
      const cycleBadge = isCustomCycle
        ? `<span class="badge badge-purple" style="font-size: 0.68rem; padding: 2px 7px; font-weight: 700;" title="Siklus Khusus Ruas Ini: ${seg.cycleConfig.cycleDays} Hari">⚡ Khusus (${seg.cycleConfig.cycleDays}h)</span>`
        : `<span class="badge badge-cyan" style="font-size: 0.68rem; padding: 2px 7px; font-weight: 600;" title="Mengikuti Siklus Standar Global Kota (${globalCycleDays} Hari)">🌐 Global (${globalCycleDays}h)</span>`;

      const isRoutine = !seg.roadType || seg.roadType === 'routine';
      const roadTypeBadge = isRoutine
        ? `<span class="badge badge-cyan font-mono" style="font-size: 0.68rem; padding: 2px 7px; font-weight: 700;">🔄 Rutin</span>`
        : `<span class="badge badge-amber font-mono" style="font-size: 0.68rem; padding: 2px 7px; font-weight: 700;">⚡ Non-Rutin</span>`;

      return `
        <tr data-segment-id="${seg.id}">
          <td class="font-mono text-cyan font-bold">${seg.id}</td>
          <td>
            <div class="road-name-cell">
              <strong class="text-white">${seg.name || seg.roadName || '-'}</strong>
              ${seg.roadName && seg.roadName !== seg.name ? `<div class="text-slate-400 text-xs" style="margin-top: 2px;">${seg.roadName}</div>` : ''}
              ${seg.district ? `<div style="margin-top: 2px;"><span class="badge badge-slate" style="font-size: 0.58rem; padding: 1px 5px;">${seg.district}</span></div>` : ''}
            </div>
          </td>
          <td>${roadTypeBadge}</td>
          <td class="font-mono">${(Number(seg.lengthMeter ?? (seg.lengthKm ? seg.lengthKm * 1000 : (seg.length || 0))) || 0).toLocaleString('id-ID')} m (${((Number(seg.lengthMeter ?? (seg.lengthKm ? seg.lengthKm * 1000 : (seg.length || 0))) || 0) / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} km)</td>
          <td>${catBadge}</td>
          <td>${cycleBadge}</td>
          <td>${statusBadge}</td>
          <td><span class="text-slate-200">${seg.assignedTo || 'Belum Ditugaskan'}</span></td>
          <td class="font-mono text-xs">${seg.lastUpdate || '-'}</td>
          <td class="table-actions-cell">
            <div class="table-actions-wrapper">
              ${!isPimpinan ? `
              <button type="button" class="btn-table-action btn-edit-action" onclick="window.beremApp.openEditSegmentModal('${seg.id}')" title="Edit Data Ruas [${seg.id}]">
                <span>✏️</span>
              </button>` : ''}
              ${isSuperAdmin ? `
              <button type="button" class="btn-table-action btn-del-action" onclick="window.beremApp.handleDeleteSegment('${seg.id}')" title="Hapus Ruas [${seg.id}]">
                <span>🗑️</span>
              </button>` : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }
  
  // =========================================================================
  // MODAL: EDIT DATA PENUGASAN (SPK) - USES SAME ENTERPRISE FORM AS DISPATCH
  // =========================================================================
  async openEditTaskModal(task, activeSegments = [], activeTeams = []) {
    if (!task) return;
    this.closeTaskDetailSidePanel();
    await this.openAssignModal(null, task);
  }

  // =========================================================================
  // MODAL: EDIT JURNAL LOG KERJA LAPANGAN (ENTERPRISE FORM & PHOTO MANAGER)
  // =========================================================================
  openEditWorkLogModal(log, activeSegments = [], activeTeams = [], activeTasks = []) {
    if (!log) return;
    const modal = document.getElementById('modal-worklog-edit');
    if (!modal) return;

    this.currentEditingLogId = log.id;

    // 1. Identitas Header & Hidden ID
    const idInput = document.getElementById('edit-worklog-id');
    const badgeId = document.getElementById('edit-worklog-badge-id');
    const footerInfo = document.getElementById('edit-worklog-footer-info');
    if (idInput) idInput.value = log.id;
    if (badgeId) badgeId.textContent = log.id;
    if (footerInfo) footerInfo.textContent = `ID Log: ${log.id} • Dibuat: ${log.timestamp || log.startTime || '-'}`;

    // 2. Populasi Dropdown Ruas Jalan
    const segSelect = document.getElementById('edit-worklog-segment');
    const segInfo = document.getElementById('edit-worklog-segment-info');
    if (segSelect) {
      const segs = activeSegments && activeSegments.length > 0 ? activeSegments : [];
      let optionsHtml = '';
      let matchedSeg = null;

      segs.forEach(s => {
        const isSelected = (s.id === log.segmentId);
        if (isSelected) matchedSeg = s;
        const lenFormatted = (Number(s.lengthMeter) || 0).toLocaleString('id-ID');
        optionsHtml += `<option value="${s.id}" data-name="${s.name || s.id}" data-len="${s.lengthMeter || 0}" ${isSelected ? 'selected' : ''}>
          ${s.id}: ${s.name || 'Ruas Jalan'} (${lenFormatted} m)
        </option>`;
      });

      if (!matchedSeg && log.segmentId) {
        optionsHtml = `<option value="${log.segmentId}" data-name="${log.segmentName || log.segmentId}" selected>
          ${log.segmentId}: ${log.segmentName || 'Ruas Jalan'}
        </option>` + optionsHtml;
      }

      segSelect.innerHTML = optionsHtml;

      const updateSegInfo = () => {
        const opt = segSelect.selectedOptions[0];
        if (opt && segInfo) {
          const len = opt.getAttribute('data-len');
          segInfo.textContent = len ? `Panjang Ruas: ${Number(len).toLocaleString('id-ID')} m` : '';
        }
      };
      segSelect.onchange = updateSegInfo;
      updateSegInfo();
    }

    // 3. Populasi Dropdown SPK Penugasan
    const taskSelect = document.getElementById('edit-worklog-task');
    if (taskSelect) {
      const tasks = activeTasks && activeTasks.length > 0 ? activeTasks : [];
      let taskOptions = `<option value="">(Tanpa SPK / Pemeliharaan Mandiri / Rutin)</option>`;

      tasks.forEach(t => {
        const isSelected = (String(t.id).trim().toLowerCase() === String(log.taskId || '').trim().toLowerCase());
        const tLen = (Number(t.targetLengthMeter) || 0).toLocaleString('id-ID');
        taskOptions += `<option value="${t.id}" ${isSelected ? 'selected' : ''}>
          ${t.id}: ${t.segmentName || t.segmentId} (${tLen} m • ${t.teamName || 'Regu'})
        </option>`;
      });

      if (log.taskId && !tasks.some(t => String(t.id).toLowerCase() === String(log.taskId).toLowerCase())) {
        taskOptions += `<option value="${log.taskId}" selected>${log.taskId} (SPK Terlampir)</option>`;
      }

      taskSelect.innerHTML = taskOptions;
    }

    // 4. Populasi Dropdown Regu Pelaksana & Supervisor
    const teamSelect = document.getElementById('edit-worklog-team');
    const supervisorInput = document.getElementById('edit-worklog-supervisor');
    if (teamSelect) {
      const teams = activeTeams && activeTeams.length > 0 ? activeTeams : [];
      let teamOptions = '';
      let matchedTeam = null;

      teams.forEach(t => {
        const isSelected = (t.name === log.teamName || t.id === log.teamId);
        if (isSelected) matchedTeam = t;
        teamOptions += `<option value="${t.name}" data-team-id="${t.id}" data-supervisor="${t.supervisor || ''}" ${isSelected ? 'selected' : ''}>
          👥 ${t.name} (${t.supervisor || 'Mandor Lapangan'})
        </option>`;
      });

      if (!matchedTeam && log.teamName) {
        teamOptions = `<option value="${log.teamName}" data-team-id="${log.teamId || ''}" data-supervisor="${log.supervisor || ''}" selected>
          👥 ${log.teamName}
        </option>` + teamOptions;
      }

      teamSelect.innerHTML = teamOptions;

      teamSelect.onchange = () => {
        const opt = teamSelect.selectedOptions[0];
        if (opt && supervisorInput) {
          const sup = opt.getAttribute('data-supervisor');
          if (sup && (!supervisorInput.value || supervisorInput.value === '-' || supervisorInput.value === 'Pengawas Lapangan')) {
            supervisorInput.value = sup;
          }
        }
      };
    }

    if (supervisorInput) {
      supervisorInput.value = log.supervisor || (log.verifiedBy !== '-' ? log.verifiedBy : '') || '';
    }

    // 5. Kategori Pemeliharaan
    const catSelect = document.getElementById('edit-worklog-category');
    if (catSelect) {
      catSelect.value = log.category || 'Potong Rumput';
      if (!catSelect.value) {
        const opt = document.createElement('option');
        opt.value = log.category;
        opt.textContent = `🛠️ ${log.category}`;
        opt.selected = true;
        catSelect.appendChild(opt);
      }
    }

    // 6. Realisasi Fisik (Meter & Km preview)
    const distInput = document.getElementById('edit-worklog-distance');
    const distKmEl = document.getElementById('edit-worklog-distance-km');
    const distVal = Number(log.distanceMeters || log.calculatedDistanceMeters) || 0;
    if (distInput) {
      distInput.value = distVal;
      const updateKm = () => {
        const m = Number(distInput.value) || 0;
        if (distKmEl) distKmEl.textContent = `${(m / 1000).toFixed(2)} km`;
      };
      distInput.oninput = updateKm;
      updateKm();
    }

    // 7. Jenis Laporan (Submission Type) & Status QA/QC
    const subTypeSelect = document.getElementById('edit-worklog-submission-type');
    if (subTypeSelect) {
      subTypeSelect.value = log.submissionType || (log.isFinal ? 'final_completion' : 'daily_progress');
    }

    const statusSelect = document.getElementById('edit-worklog-status');
    if (statusSelect) {
      statusSelect.value = log.status || 'pending_approval';
    }

    // 8. Waktu, STA, Radius GPS
    const timeInput = document.getElementById('edit-worklog-timestamp');
    if (timeInput) {
      timeInput.value = log.timestamp || log.endTime || '';
    }

    const staInput = document.getElementById('edit-worklog-sta');
    if (staInput) {
      staInput.value = log.staClaim || '';
    }

    const geofenceSelect = document.getElementById('edit-worklog-geofence');
    if (geofenceSelect) {
      geofenceSelect.value = String(log.geofenceValid !== false);
    }

    // 9. Catatan Lapangan & Catatan QA/QC
    const remarksInput = document.getElementById('edit-worklog-remarks');
    if (remarksInput) {
      remarksInput.value = log.remarks || '';
    }

    const approvalNotesInput = document.getElementById('edit-worklog-approval-notes');
    if (approvalNotesInput) {
      approvalNotesInput.value = log.approvalNotes || '';
    }

    // 10. Inisialisasi Koleksi Foto untuk Form Edit
    this.editingWorkLogPhotos = this.extractLogPhotos(log);
    this.renderEditingWorkLogPhotos();

    const newPhotoUrlInput = document.getElementById('edit-worklog-new-photo-url');
    if (newPhotoUrlInput) newPhotoUrlInput.value = '';

    // Buka Modal
    this.openModal('modal-worklog-edit');
  }

  // Render galeri thumbnail interaktif foto pada form edit log (dengan tombol hapus per foto)
  renderEditingWorkLogPhotos() {
    const container = document.getElementById('edit-worklog-photos-container');
    const counter = document.getElementById('edit-worklog-photo-counter');
    if (!container) return;

    const photos = Array.isArray(this.editingWorkLogPhotos) ? this.editingWorkLogPhotos : [];
    if (counter) {
      counter.textContent = `${photos.length} Foto`;
    }

    if (photos.length === 0) {
      container.innerHTML = `
        <div style="width: 100%; padding: 12px 14px; border-radius: 6px; background: rgba(15, 23, 42, 0.4); border: 1px dashed rgba(255, 255, 255, 0.12); text-align: center; color: #94a3b8; font-size: 0.74rem;">
          📷 Belum ada foto dokumentasi terlampir. Tambahkan URL atau unggah berkas di bawah.
        </div>
      `;
      return;
    }

    container.innerHTML = photos.map((url, idx) => {
      const safeUrl = (url || '').replace(/'/g, "\\'");
      return `
        <div class="edit-photo-thumb-card" style="position: relative; width: 88px; height: 66px; border-radius: 6px; overflow: hidden; border: 1px solid rgba(56, 189, 248, 0.35); background: #090e1a; flex-shrink: 0;">
          <img src="${url}" alt="Dokumentasi #${idx + 1}" style="width: 100%; height: 100%; object-fit: cover; cursor: pointer;" 
               onclick="window.beremApp ? window.beremApp.previewPhotoModal('${safeUrl}', ${idx + 1}, ${photos.length}) : window.open('${safeUrl}', '_blank')"
               onerror="this.src='data:image/svg+xml;utf8,<svg xmlns=\\'http://www.w3.org/2000/svg\\' width=\\'88\\' height=\\'66\\' fill=\\'%231e293b\\'><text x=\\'14\\' y=\\'38\\' fill=\\'%2394a3b8\\' font-size=\\'10\\'>Foto #${idx + 1}</text></svg>'">
          <span style="position: absolute; bottom: 2px; left: 3px; font-size: 0.55rem; font-family: monospace; background: rgba(0,0,0,0.8); color: #38bdf8; padding: 1px 4px; border-radius: 3px; font-weight: 700;">#${idx + 1}</span>
          <button type="button" class="edit-photo-delete-btn" onclick="window.beremApp.removePhotoFromEditedWorkLog(${idx})" title="Hapus foto ini dari laporan"
                  style="position: absolute; top: 2px; right: 2px; width: 20px; height: 20px; border-radius: 50%; background: rgba(239, 68, 68, 0.9); color: #ffffff; font-size: 11px; font-weight: bold; display: flex; align-items: center; justify-content: center; border: 1px solid rgba(255,255,255,0.4); cursor: pointer; line-height: 1; padding: 0; box-shadow: 0 2px 4px rgba(0,0,0,0.5);">
            ✕
          </button>
        </div>
      `;
    }).join('');
  }


  // Render View 7: Audit Trail Ledger (with Forensic KPI Barometer, Multi-Filter, & Pagination)
  renderAuditTrail(auditLogs, pagination = { page: 1, pageSize: 10 }, filter = { keyword: '', role: 'all', category: 'all' }) {
    const container = document.getElementById('audit-timeline-container');
    if (!container) return;

    const rawLogs = auditLogs || [];

    // 1. Calculate KPI Statistics (across all raw logs)
    const totalCount = rawLogs.length;
    const superAdminCount = rawLogs.filter(l => l.userRole === 'super_admin' || (l.operator && l.operator.toLowerCase().includes('super'))).length;
    const adminCount = rawLogs.filter(l => l.userRole === 'admin' || (l.operator && (l.operator.toLowerCase().includes('admin operasional') || l.operator.toLowerCase().includes('dispatcher')))).length;
    const qaCount = rawLogs.filter(l => l.category === 'QA_QC' || (l.action && (l.action.includes('QA') || l.action.includes('QC') || l.action.includes('Validasi') || l.action.includes('Tolak')))).length;

    this.setText('audit-stat-total', totalCount);
    this.setText('audit-stat-superadmin', superAdminCount);
    this.setText('audit-stat-admin', adminCount);
    this.setText('audit-stat-qa', qaCount);

    // 2. Filter Logic
    let filtered = [...rawLogs];
    const kw = (filter && filter.keyword ? filter.keyword : '').toLowerCase().trim();
    if (kw) {
      filtered = filtered.filter(l => {
        const idMatch = (l.id || '').toLowerCase().includes(kw);
        const actMatch = (l.action || '').toLowerCase().includes(kw);
        const detMatch = (l.details || '').toLowerCase().includes(kw);
        const nameMatch = (l.actorName || l.operator || '').toLowerCase().includes(kw);
        const userMatch = (l.username || '').toLowerCase().includes(kw);
        const hashMatch = (l.forensicHash || '').toLowerCase().includes(kw);
        return idMatch || actMatch || detMatch || nameMatch || userMatch || hashMatch;
      });
    }

    const roleFilter = filter && filter.role ? filter.role : 'all';
    if (roleFilter !== 'all') {
      if (roleFilter === 'super_admin') {
        filtered = filtered.filter(l => l.userRole === 'super_admin' || (l.operator && l.operator.toLowerCase().includes('super')));
      } else if (roleFilter === 'admin') {
        filtered = filtered.filter(l => l.userRole === 'admin' || (l.operator && (l.operator.toLowerCase().includes('admin operasional') || l.operator.toLowerCase().includes('dispatcher'))));
      } else if (roleFilter === 'field') {
        filtered = filtered.filter(l => l.userRole === 'pengawas' || (l.operator && (l.operator.toLowerCase().includes('mandor') || l.operator.toLowerCase().includes('regu') || l.operator.toLowerCase().includes('pengawas'))));
      } else if (roleFilter === 'system') {
        filtered = filtered.filter(l => l.userRole === 'system' || (l.userId === 'SYS-AUTO') || (l.operator && l.operator.toLowerCase().includes('system')));
      }
    }

    const catFilter = filter && filter.category ? filter.category : 'all';
    if (catFilter !== 'all') {
      filtered = filtered.filter(l => l.category === catFilter);
    }

    const countBadge = document.getElementById('audit-ledger-count-badge');
    if (countBadge) {
      if (filtered.length !== totalCount) {
        countBadge.textContent = `${filtered.length} dari ${totalCount} Rekaman Forensik`;
      } else {
        countBadge.textContent = `${totalCount} Rekaman Forensik`;
      }
    }

    // 3. Handle Empty State
    if (filtered.length === 0) {
      this.renderPaginationControls('audit-pagination', { currentPage: 1, totalItems: 0, pageSize: 10, scopeName: 'audit' });
      container.innerHTML = `
        <div class="audit-empty-state">
          <div class="empty-icon" style="font-size: 2.2rem; margin-bottom: 8px;">🛡️</div>
          <div class="empty-title" style="font-weight: 700; color: #f8fafc; font-size: 0.95rem;">Tidak Ada Rekam Jejak Yang Sesuai</div>
          <div class="empty-desc" style="font-size: 0.76rem; color: #94a3b8; max-width: 420px; margin: 4px auto 14px;">
            ${rawLogs.length === 0 ? 'Belum ada transaksi audit tersimpan dalam ledger.' : 'Tidak ditemukan transaksi yang cocok dengan kata kunci atau filter yang Anda pilih.'}
          </div>
          ${rawLogs.length > 0 ? `
            <button type="button" class="btn-action-outline btn-sm" onclick="window.beremApp.resetAuditFilters()">
              ↺ Reset Semua Filter
            </button>
          ` : ''}
        </div>
      `;
      return;
    }

    // 4. Pagination
    const pageSize = pagination.pageSize || 10;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const currentPage = Math.max(1, Math.min(pagination.page || 1, totalPages));
    const startIdx = (currentPage - 1) * pageSize;
    const paginatedAudits = filtered.slice(startIdx, startIdx + pageSize);

    this.renderPaginationControls('audit-pagination', {
      currentPage,
      totalItems: filtered.length,
      pageSize,
      pageSizeOptions: [10, 25, 50, 100],
      scopeName: 'audit',
      scopeKey: 'audit'
    });

    // 5. Category styling map
    const catMap = {
      SISTEM: { label: 'Sistem & Ledger', icon: '⚙️', badgeClass: 'badge-blue', borderClass: 'cat-sistem' },
      RUAS_JALAN: { label: 'Master Ruas', icon: '🛣️', badgeClass: 'badge-amber', borderClass: 'cat-ruas' },
      PENUGASAN: { label: 'Penugasan & SPK', icon: '📋', badgeClass: 'badge-cyan', borderClass: 'cat-tugas' },
      TIM_LAPANGAN: { label: 'Tim Lapangan', icon: '👥', badgeClass: 'badge-emerald', borderClass: 'cat-tim' },
      QA_QC: { label: 'Validasi QA/QC', icon: '✅', badgeClass: 'badge-purple', borderClass: 'cat-qa' },
      MANAJEMEN_AKUN: { label: 'Manajemen Akun', icon: '👤', badgeClass: 'badge-pink', borderClass: 'cat-akun' },
      OPERASIONAL: { label: 'Operasional', icon: '🛡️', badgeClass: 'badge-slate', borderClass: 'cat-ops' }
    };

    container.innerHTML = paginatedAudits.map(log => {
      const catConfig = catMap[log.category] || catMap.OPERASIONAL;
      
      let roleBadgeClass = 'badge-slate';
      let roleLabel = log.roleLabel || 'Sistem';
      if (log.userRole === 'super_admin' || (log.operator && log.operator.toLowerCase().includes('super'))) {
        roleBadgeClass = 'badge-purple';
        roleLabel = log.roleLabel || 'Super Admin';
      } else if (log.userRole === 'admin' || (log.operator && (log.operator.toLowerCase().includes('admin') || log.operator.toLowerCase().includes('dispatcher')))) {
        roleBadgeClass = 'badge-cyan';
        roleLabel = log.roleLabel || 'Admin Operasional';
      } else if (log.userRole === 'pengawas') {
        roleBadgeClass = 'badge-amber';
        roleLabel = log.roleLabel || 'Pengawas Lapangan';
      } else if (log.userRole === 'pimpinan') {
        roleBadgeClass = 'badge-emerald';
        roleLabel = log.roleLabel || 'Pimpinan / Kadis';
      }

      // 1. Sanitize actor and details: strip any image URLs (e.g. googleusercontent avatar links)
      let rawActor = log.actorName || log.operator || 'System Automated';
      let actorName = String(rawActor).replace(/https?:\/\/[^\s]+/gi, '').trim() || 'Admin';

      let rawDetails = log.details || '';
      let detailsText = String(rawDetails)
        .replace(/https?:\/\/lh3\.googleusercontent\.com[^\s,"']+/gi, '')
        .replace(/https?:\/\/[^\s,"']+\.(png|jpg|jpeg|gif|webp|svg)[^\s,"']*/gi, '')
        .trim();

      let rawUname = log.username || (log.userRole === 'super_admin' ? 'superadmin' : (log.userRole === 'admin' ? 'admin_ops' : 'system'));
      let username = String(rawUname).replace(/https?:\/\/[^\s]+/gi, '').trim() || 'user';

      // 2. Ensure avatar is strictly an emoji, NEVER an image URL
      let avatar = log.avatar;
      if (!avatar || typeof avatar !== 'string' || avatar.startsWith('http') || avatar.includes('googleusercontent') || avatar.length > 8) {
        if (log.userRole === 'super_admin') avatar = '👑';
        else if (log.userRole === 'admin') avatar = '🛡️';
        else if (log.userRole === 'pengawas') avatar = '👷';
        else if (log.userRole === 'pimpinan') avatar = '🏛️';
        else avatar = '🤖';
      }

      const escapedActor = this.escapeHtml(actorName);
      const escapedUsername = this.escapeHtml(username);
      const escapedAction = this.escapeHtml(log.action || 'Aktivitas Sistem');
      const escapedDetails = this.escapeHtml(detailsText);

      return `
        <div class="audit-item-card ${catConfig.borderClass}">
          <div class="audit-category-indicator" title="Kategori: ${catConfig.label}">
            <span class="audit-cat-icon">${catConfig.icon}</span>
          </div>

          <div class="audit-card-body">
            <div class="audit-card-header-row audit-card-top-row">
              <div class="audit-card-tags audit-top-left">
                <span class="badge ${catConfig.badgeClass} audit-cat-badge">${catConfig.label}</span>
                <span class="audit-log-id font-mono">${log.id}</span>
                ${log.forensicHash ? `<span class="audit-forensic-hash font-mono" title="Tamper-proof Cryptographic Checksum">${log.forensicHash}</span>` : ''}
              </div>
              <div class="audit-card-time audit-timestamp font-mono">
                <span class="audit-time-icon">🕒</span>
                <span class="audit-time-val">${log.timestamp}</span>
              </div>
            </div>

            <div class="audit-card-title-row">
              <h5 class="audit-action-title">${escapedAction}</h5>
            </div>

            ${escapedDetails ? `
              <div class="audit-card-details-box audit-action-details">
                <span class="audit-details-icon">📝</span>
                <div class="audit-details-text">${escapedDetails}</div>
              </div>
            ` : ''}

            <div class="audit-card-footer-row audit-top-right">
              <div class="audit-actor-pill badge ${roleBadgeClass}">
                <span class="audit-actor-avatar">${avatar}</span>
                <strong class="audit-actor-name">${escapedActor}</strong>
                <span class="audit-actor-uname font-mono">(@${escapedUsername})</span>
                <span class="audit-actor-role-tag">${roleLabel}</span>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  // =========================================================================
  // UNIVERSAL DATA TABLE PAGINATION CONTROLS RENDERER
  // =========================================================================
  renderPaginationControls(containerId, {
    currentPage = 1,
    totalItems = 0,
    pageSize = 10,
    pageSizeOptions = [10, 25, 50, 100],
    scopeName = 'data',
    scopeKey = null
  }) {
    const container = document.getElementById(containerId);
    if (!container) return;

    if (totalItems === 0) {
      container.style.display = 'none';
      container.innerHTML = '';
      return;
    }
    container.style.display = 'flex';
    container.style.visibility = 'visible';

    const targetKey = scopeKey || scopeName;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const validPage = Math.max(1, Math.min(currentPage, totalPages));
    const startItem = (validPage - 1) * pageSize + 1;
    const endItem = Math.min(validPage * pageSize, totalItems);

    // Build page numbers window
    const pages = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (validPage > 3) pages.push('...');
      const start = Math.max(2, validPage - 1);
      const end = Math.min(totalPages - 1, validPage + 1);
      for (let i = start; i <= end; i++) {
        if (!pages.includes(i)) pages.push(i);
      }
      if (validPage < totalPages - 2) pages.push('...');
      if (!pages.includes(totalPages)) pages.push(totalPages);
    }

    const pageSizeSelectHtml = `
      <div class="pagination-page-size-wrap">
        <label style="font-size: 0.72rem; color: #94a3b8;">Tampilkan:</label>
        <select class="pagination-select" onchange="window.beremApp.handlePageSizeChange('${targetKey}', Number(this.value))">
          ${pageSizeOptions.map(opt => `<option value="${opt}" ${Number(opt) === Number(pageSize) ? 'selected' : ''}>${opt}</option>`).join('')}
        </select>
        <span style="font-size: 0.72rem; color: #94a3b8;">baris</span>
      </div>
    `;

    const infoHtml = `
      <div class="pagination-info-side">
        ${pageSizeSelectHtml}
        <span style="font-size: 0.72rem; color: #64748b;">|</span>
        <span class="font-mono" style="font-size: 0.74rem; color: #cbd5e1;">Menampilkan <strong class="text-white">${startItem}–${endItem}</strong> dari <strong class="text-cyan">${totalItems}</strong> ${scopeName}</span>
      </div>
    `;

    const buttonsHtml = `
      <div class="pagination-controls-side">
        <button type="button" class="pagination-btn" ${validPage === 1 ? 'disabled' : ''} onclick="window.beremApp.handlePageChange('${targetKey}', 1)" title="Halaman Pertama">«</button>
        <button type="button" class="pagination-btn" ${validPage === 1 ? 'disabled' : ''} onclick="window.beremApp.handlePageChange('${targetKey}', ${validPage - 1})" title="Halaman Sebelumnya">‹</button>
        
        ${pages.map(p => {
          if (p === '...') return `<span class="pagination-ellipsis">...</span>`;
          return `<button type="button" class="pagination-btn ${p === validPage ? 'active' : ''}" onclick="window.beremApp.handlePageChange('${targetKey}', ${p})">${p}</button>`;
        }).join('')}

        <button type="button" class="pagination-btn" ${validPage === totalPages ? 'disabled' : ''} onclick="window.beremApp.handlePageChange('${targetKey}', ${validPage + 1})" title="Halaman Berikutnya">›</button>
        <button type="button" class="pagination-btn" ${validPage === totalPages ? 'disabled' : ''} onclick="window.beremApp.handlePageChange('${targetKey}', ${totalPages})" title="Halaman Terakhir">»</button>
      </div>
    `;

    container.innerHTML = infoHtml + buttonsHtml;
  }

  // Update Core KPIs
  updateKPIs(segments, workLogs, teams) {
    let totalKm = 0;
    let approvedKm = 0;
    let inProgressKm = 0;
    let pendingKm = 0;

    segments.forEach(seg => {
      const len = Number(seg.lengthKm) || ((Number(seg.lengthMeter) || Number(seg.length) || 0) / 1000) || 0;
      totalKm += len;
      if (seg.status === 'approved') approvedKm += len;
      else if (seg.status === 'in_progress' || seg.status === 'waiting_approval') inProgressKm += len;
      else pendingKm += len;
    });

    const completionRate = totalKm > 0 ? ((approvedKm / totalKm) * 100).toFixed(1) : 0;
    const pendingApprovalLogs = workLogs.filter(l => l.status === 'pending_approval');

    this.setText('kpi-total-km', `${totalKm.toFixed(1)} Km`);
    this.setText('kpi-approved-km', `${approvedKm.toFixed(1)} Km`);
    this.setText('kpi-progress-km', `${inProgressKm.toFixed(1)} Km`);
    this.setText('kpi-pending-km', `${pendingKm.toFixed(1)} Km`);
    this.setText('kpi-completion-rate', `${completionRate}%`);
    this.setText('kpi-completion-rate-pill', `${completionRate}%`);

    // BI View KPIs (Real-Time Live Operational Telemetry)
    const totalSegmentsCount = segments.length;
    const inProgressSegmentsCount = segments.filter(s => s.status === 'in_progress' || s.status === 'waiting_approval').length;
    const allTasks = window.beremApp?.activeTasks || [];
    const teamList = (teams && teams.length > 0) ? teams : (window.beremApp?.activeTeams || []);

    let activeTeamsCount = 0;
    teamList.forEach(t => {
      const tId = String(t.id || '').trim().toLowerCase();
      const tName = String(t.name || '').trim().toLowerCase();
      const hasTask = allTasks.some(task => 
        ((task.teamId && String(task.teamId).trim().toLowerCase() === tId) ||
         (task.teamName && String(task.teamName).trim().toLowerCase() === tName)) &&
        ['in_progress', 'scheduled', 'ready', 'waiting_approval'].includes(task.status)
      );
      if (hasTask) activeTeamsCount++;
    });

    let slaScore = 100;
    if (allTasks.length > 0) {
      const overdueTasks = allTasks.filter(t => t.deadline && new Date(t.deadline) < new Date() && t.status !== 'approved' && t.status !== 'completed').length;
      slaScore = Math.max(0, Math.round(((allTasks.length - overdueTasks) / allTasks.length) * 100));
    } else if (totalKm > 0) {
      slaScore = Math.min(100, Math.round(Number(completionRate)));
    }

    this.setText('bi-kpi-total', `${totalKm.toFixed(1)} Km`);
    this.setText('bi-kpi-total-segments', `${totalSegmentsCount} Segmen Ruas`);
    this.setText('bi-kpi-done', `${approvedKm.toFixed(1)} Km`);
    this.setText('bi-kpi-rate', `${completionRate}% Selesai`);
    this.setText('bi-kpi-progress', `${inProgressKm.toFixed(1)} Km`);
    this.setText('bi-kpi-progress-segments', `${inProgressSegmentsCount} Segmen Aktif`);
    this.setText('bi-kpi-pending-tasks', `${pendingApprovalLogs.length} Laporan`);
    this.setText('bi-kpi-teams-active', `${activeTeamsCount} / ${teamList.length || 5} Regu`);
    this.setText('bi-kpi-sla-compliance', `${slaScore}%`);

    const barEl = document.getElementById('kpi-progress-bar');
    if (barEl) barEl.style.width = `${completionRate}%`;

    // Dynamic Spatial Status Spectrum Bar
    const segGreenPct = totalKm > 0 ? ((approvedKm / totalKm) * 100).toFixed(1) : 0;
    const segYellowPct = totalKm > 0 ? ((inProgressKm / totalKm) * 100).toFixed(1) : 0;
    const segRedPct = totalKm > 0 ? Math.max(0, (100 - segGreenPct - segYellowPct)).toFixed(1) : 0;
    const elG = document.getElementById('spectrum-seg-green');
    const elY = document.getElementById('spectrum-seg-yellow');
    const elR = document.getElementById('spectrum-seg-red');
    if (elG) elG.style.width = `${segGreenPct}%`;
    if (elY) elY.style.width = `${segYellowPct}%`;
    if (elR) elR.style.width = `${segRedPct}%`;

    this.setText('spectrum-val-green', `${segGreenPct}%`);
    this.setText('spectrum-val-yellow', `${segYellowPct}%`);
    this.setText('spectrum-val-red', `${segRedPct}%`);

    const activeTeamsBadge = document.getElementById('drawer-active-teams-badge');
    if (activeTeamsBadge) {
      activeTeamsBadge.textContent = `${activeTeamsCount} / ${teamList.length || 0} Regu`;
    }

    // Active Crew Deployments Telemetry in Map Side Drawer (Synchronized with Active Tasks)
    const teamsContainer = document.getElementById('drawer-active-teams-list');
    if (teamsContainer) {
      const teamList = (teams && teams.length > 0) ? teams : (window.beremApp?.activeTeams || []);
      const allTasks = window.beremApp?.activeTasks || [];
      if (teamList.length > 0) {
        teamsContainer.innerHTML = teamList.map(t => {
          const tId = String(t.id || '').trim().toLowerCase();
          const tName = String(t.name || '').trim().toLowerCase();
          const teamActiveTasks = allTasks.filter(task => 
            ((task.teamId && String(task.teamId).trim().toLowerCase() === tId) ||
             (task.teamName && String(task.teamName).trim().toLowerCase() === tName)) &&
            ['in_progress', 'scheduled', 'ready', 'waiting_approval', 'pending'].includes(task.status)
          );
          const isAssigned = teamActiveTasks.length > 0;
          const statusDot = isAssigned 
            ? '<span style="width: 8px; height: 8px; border-radius: 50%; background: #f59e0b; box-shadow: 0 0 8px #f59e0b; display: inline-block;"></span>' 
            : '<span style="width: 8px; height: 8px; border-radius: 50%; background: #10b981; display: inline-block;"></span>';
          
          let taskDesc = '🟢 Siaga';
          if (t.status === 'maintenance') {
            taskDesc = '<span class="text-muted">🛠️ Off</span>';
          } else if (isAssigned) {
            const corridorNames = teamActiveTasks.map(tsk => tsk.segmentName || tsk.segmentId).filter(Boolean).slice(0, 1).join(', ');
            taskDesc = `<span class="text-yellow font-mono" style="font-weight: 700;">⚡ ${corridorNames}</span>`;
          }

          return `
            <div class="drawer-team-pill" style="cursor: pointer;" onclick="window.beremUI.openTeamDetailSidePanel('${t.id}')" title="Klik untuk lihat rincian log kerja ${t.name}">
              <div style="display: flex; align-items: center; gap: 6px;">
                ${statusDot}
                <span style="font-weight: 600; color: #f1f5f9;">${t.name}</span>
              </div>
              <div>${taskDesc}</div>
            </div>
          `;
        }).join('');
      }
    }

    // Header and Sidebar Badges Sync
    const badgeEl = document.getElementById('header-approval-badge');
    if (badgeEl) {
      badgeEl.textContent = pendingApprovalLogs.length;
      badgeEl.style.display = pendingApprovalLogs.length > 0 ? 'inline-flex' : 'none';
    }

    this.setText('badge-kanban-count', `${(window.beremApp?.activeTasks?.length || 0)} SPK`);
    this.setText('badge-worklogs-count', pendingApprovalLogs.length > 0 ? `${pendingApprovalLogs.length} QA` : `${workLogs.length} Log`);

    const sidebarApprovalBadge = document.getElementById('badge-approval-count');
    if (sidebarApprovalBadge) {
      sidebarApprovalBadge.textContent = pendingApprovalLogs.length;
      if (pendingApprovalLogs.length > 0) {
        sidebarApprovalBadge.classList.add('blink');
        sidebarApprovalBadge.style.opacity = '1';
      } else {
        sidebarApprovalBadge.classList.remove('blink');
        sidebarApprovalBadge.style.opacity = '0.5';
      }
    }
  }

  renderWorkLogsTable(logs, onRowClick) {
    const tbody = document.getElementById('live-log-tbody');
    if (!tbody) return;

    if (!logs || logs.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted py-4">Tidak ada data pengerjaan.</td></tr>`;
      return;
    }

    const isSuperAdmin = (window.beremApp?.currentUser?.role === 'super_admin');
    const canEdit = !window.beremApp?.currentUser || ['super_admin', 'admin'].includes(window.beremApp?.currentUser?.role);

    tbody.innerHTML = logs.map(log => {
      const statusBadge = this.getLogStatusBadge(log.status);
      const categoryBadge = this.getCategoryBadge(log.category);
      const geoIcon = log.geofenceValid 
        ? '<span class="text-success font-bold" title="GPS Valid Sesuai Radius">✓ Valid</span>' 
        : '<span class="text-warning" title="GPS Manual">⚠️ Manual</span>';

      return `
        <tr class="log-row" data-log-id="${log.id}">
          <td><span class="font-mono text-cyan font-bold">${log.id}</span></td>
          <td><strong class="text-white">${log.segmentName || 'Ruas Jalan'}</strong></td>
          <td>${categoryBadge}</td>
          <td><span class="text-slate-200 font-medium">${log.teamName || '-'}</span></td>
          <td><span class="font-mono text-green">${(log.distanceMeters || 0).toLocaleString('id-ID')} m</span></td>
          <td>${geoIcon}</td>
          <td>${statusBadge}</td>
          <td class="table-actions-cell">
            <div class="table-actions-wrapper">
              <button type="button" class="btn-table-action btn-view-action" onclick="window.beremApp.openLogDetailModal('${log.id}')" title="Detail & Validasi QA/QC [${log.id}]">
                <span>🔍</span>
              </button>
              ${canEdit ? `
                <button type="button" class="btn-table-action btn-edit-action" onclick="window.beremApp.openEditWorkLogModal('${log.id}')" title="Edit Data Jurnal Log [${log.id}]">
                  <span>✏️</span>
                </button>
              ` : ''}
              ${isSuperAdmin ? `
                <button type="button" class="btn-table-action btn-delete-action" onclick="window.beremApp.handleDeleteWorkLog('${log.id}')" title="Hapus Berkas Log [${log.id}] (Khusus Super Admin)">
                  <span>🗑️</span>
                </button>
              ` : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  getLogStatusBadge(status) {
    switch (status) {
      case 'approved': return '<span class="badge badge-green">✓ Valid</span>';
      case 'pending_approval': return '<span class="badge badge-yellow blink">⏳ Verifikasi</span>';
      case 'rejected': return '<span class="badge badge-red">✕ Ditolak</span>';
      default: return `<span class="badge badge-neutral">${status}</span>`;
    }
  }

  getTaskTypeBadge(type) {
    const t = (type || 'routine').toLowerCase();
    switch (t) {
      case 'routine':
      case 'rutin':
        return '<span class="badge badge-cyan font-mono" style="font-size: 0.60rem;">🔄 Rutin</span>';
      case 'complaint':
      case 'pengaduan':
      case 'aduan':
        return '<span class="badge badge-amber font-mono" style="font-size: 0.60rem;">📢 Pengaduan</span>';
      case 'urgent':
      case 'urgensi':
      case 'darurat':
        return '<span class="badge badge-red font-mono" style="font-size: 0.60rem;">🚨 Urgensi</span>';
      default:
        return `<span class="badge badge-slate font-mono" style="font-size: 0.60rem;">📋 ${type || 'Tugas'}</span>`;
    }
  }

  getCategoryBadge(category) {
    if (!category) return '<span class="badge badge-emerald" style="font-size: 0.68rem; padding: 2px 6px;">🌿 Potong Rumput</span>';

    if (Array.isArray(category)) {
      if (category.length === 0) return '<span class="badge badge-emerald" style="font-size: 0.68rem; padding: 2px 6px;">🌿 Potong Rumput</span>';
      return `<div style="display: inline-flex; flex-wrap: wrap; gap: 4px;">${category.map(c => this.getCategoryBadge(c)).join('')}</div>`;
    }

    if (typeof category === 'string' && category.includes(',')) {
      const parts = category.split(',').map(c => c.trim()).filter(Boolean);
      return `<div style="display: inline-flex; flex-wrap: wrap; gap: 4px;">${parts.map(c => this.getCategoryBadge(c)).join('')}</div>`;
    }

    const cat = String(category).trim();
    switch (cat) {
      case 'Potong Rumput':
      case 'Potong':
        return '<span class="badge badge-emerald" style="font-size: 0.68rem; padding: 2px 6px;">🌿 Potong Rumput</span>';
      case 'Cabut Rumput':
      case 'Cabut':
        return '<span class="badge badge-emerald" style="font-size: 0.68rem; padding: 2px 6px;">🌱 Cabut Rumput</span>';
      case 'Bersihkan Lumut':
      case 'Pembersihan Lumut':
      case 'Bersih Lumut':
      case 'Lumut':
        return '<span class="badge badge-cyan" style="font-size: 0.68rem; padding: 2px 6px;">🧼 Bersihkan Lumut</span>';
      default:
        return `<span class="badge badge-neutral" style="font-size: 0.68rem; padding: 2px 6px;">🛠️ ${cat}</span>`;
    }
  }

  playSuccessSound() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12); // A5
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.22);
    } catch (_) {}
  }

  showToast(message, type = 'info') {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    // Automatically strip any leading emojis, symbols, checkmarks from message text to avoid double icons
    const cleanMessage = String(message || '')
      .replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{FE00}-\u{FE0F}\u2713\u2714\u2716\u274C\u26A0\uFE0F\u2705\u2757\u2753\u2139\uFE0F\s]+/u, '')
      .trim();

    if (!cleanMessage) return;

    // Toast Deduplication Guard (Prevent duplicate/redundant toasts within 1500ms)
    if (!this._recentToasts) this._recentToasts = new Map();
    const now = Date.now();
    const dedupeKey = `${type}:${cleanMessage.toLowerCase().slice(0, 50)}`;
    const lastTime = this._recentToasts.get(dedupeKey);
    if (lastTime && (now - lastTime) < 1500) {
      return; // Abaikan kemunculan ganda
    }
    this._recentToasts.set(dedupeKey, now);

    // Bersihkan entri lama pada deduplication map
    if (this._recentToasts.size > 50) {
      for (const [k, ts] of this._recentToasts.entries()) {
        if (now - ts > 10000) this._recentToasts.delete(k);
      }
    }

    const toast = document.createElement('div');
    toast.className = `toast toast-${type} animate-slide-in`;
    const icon = type === 'success' ? '✅' : (type === 'error' ? '❌' : (type === 'warning' ? '⚠️' : 'ℹ️'));
    toast.innerHTML = `
      <span class="toast-icon">${icon}</span>
      <span class="toast-text">${cleanMessage}</span>
      <button class="toast-close">&times;</button>
    `;

    toast.querySelector('.toast-close').addEventListener('click', () => toast.remove());
    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('animate-fade-out');
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  }

  setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  escapeHTML(str) {
    return this.escapeHtml(str);
  }

  syncBodyModalLock() {
    const hasActiveModal = !!document.querySelector('.modal-backdrop.active, .modal.active, #modal-team-editor.active, #modal-team-floating-warning.active, #modal-confirm-delete-team.active');
    if (hasActiveModal) {
      document.body.classList.add('modal-open');
    } else {
      document.body.classList.remove('modal-open');
    }
  }

  openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.add('active');
      this.activeModal = modal;
      this.syncBodyModalLock();
    }
  }

  closeModal(modalId) {
    const modal = document.getElementById(modalId) || this.activeModal;
    if (modal) {
      modal.classList.remove('active');
      this.activeModal = null;
      if (modal.id === 'modal-task-assign') {
        this.currentEditingTaskId = null;
      }
      this.syncBodyModalLock();
    }
  }

  showPromptModal(options = {}) {
    return new Promise((resolve) => {
      const {
        title = 'Konfirmasi Tindakan',
        message = 'Masukkan keterangan atau alasan:',
        defaultValue = '',
        confirmText = 'Kirim',
        confirmColor = '#ef4444',
        placeholder = 'Ketik alasan di sini...'
      } = options;

      let modal = document.getElementById('modal-generic-prompt');
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modal-generic-prompt';
        modal.className = 'modal-backdrop';
        modal.style.zIndex = '100010';
        modal.innerHTML = `
          <div class="modal-card" style="max-width: 480px; width: 90%; background: #0f172a; border: 1px solid rgba(255,255,255,0.15); border-radius: 12px; padding: 24px; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.7); backdrop-filter: blur(16px);">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px;">
              <h3 id="prompt-modal-title" style="margin: 0; font-size: 1.15rem; font-weight: 700; color: #fff; display: flex; align-items: center; gap: 8px;">
                ⚠️ <span>Konfirmasi</span>
              </h3>
              <button type="button" id="btn-close-prompt-modal" style="background: transparent; border: none; color: #94a3b8; font-size: 1.25rem; cursor: pointer; padding: 4px;">✕</button>
            </div>
            <p id="prompt-modal-message" style="margin: 0 0 14px 0; font-size: 0.88rem; color: #cbd5e1; line-height: 1.5;"></p>
            <textarea id="prompt-modal-input" rows="3" style="width: 100%; box-sizing: border-box; background: rgba(2, 6, 23, 0.7); border: 1px solid rgba(255,255,255,0.2); border-radius: 8px; color: #fff; font-family: inherit; font-size: 0.88rem; padding: 10px; resize: vertical; margin-bottom: 18px; outline: none;"></textarea>
            <div style="display: flex; justify-content: flex-end; gap: 10px;">
              <button type="button" id="btn-cancel-prompt-modal" style="padding: 9px 16px; border-radius: 8px; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); color: #cbd5e1; font-size: 0.85rem; font-weight: 600; cursor: pointer;">
                Batal
              </button>
              <button type="button" id="btn-confirm-prompt-modal" style="padding: 9px 18px; border-radius: 8px; background: #ef4444; border: none; color: #fff; font-size: 0.85rem; font-weight: 700; cursor: pointer; display: flex; align-items: center; gap: 6px;">
                Konfirmasi
              </button>
            </div>
          </div>
        `;
        document.body.appendChild(modal);
      }

      const titleEl = modal.querySelector('#prompt-modal-title');
      const msgEl = modal.querySelector('#prompt-modal-message');
      const inputEl = modal.querySelector('#prompt-modal-input');
      const btnConfirm = modal.querySelector('#btn-confirm-prompt-modal');
      const btnCancel = modal.querySelector('#btn-cancel-prompt-modal');
      const btnClose = modal.querySelector('#btn-close-prompt-modal');

      if (titleEl) titleEl.innerHTML = `<span style="color: ${confirmColor};">⚠️</span> <span>${this.escapeHtml(title)}</span>`;
      if (msgEl) msgEl.textContent = message;
      if (inputEl) {
        inputEl.value = defaultValue;
        inputEl.placeholder = placeholder;
        inputEl.style.borderColor = 'rgba(255,255,255,0.2)';
      }
      if (btnConfirm) {
        btnConfirm.textContent = confirmText;
        btnConfirm.style.background = confirmColor;
      }

      const cleanup = () => {
        modal.classList.remove('active');
        btnConfirm.onclick = null;
        btnCancel.onclick = null;
        btnClose.onclick = null;
      };

      btnConfirm.onclick = () => {
        const val = inputEl.value.trim();
        if (!val) {
          inputEl.style.borderColor = '#ef4444';
          inputEl.focus();
          return;
        }
        cleanup();
        resolve(val);
      };

      btnCancel.onclick = () => {
        cleanup();
        resolve(null);
      };

      btnClose.onclick = () => {
        cleanup();
        resolve(null);
      };

      modal.classList.add('active');
      setTimeout(() => inputEl.focus(), 100);
    });
  }

  showConfirmModal(options = {}) {
    return new Promise((resolve) => {
      const {
        title = 'Konfirmasi Tindakan',
        message = 'Apakah Anda yakin ingin melanjutkan tindakan ini?',
        confirmText = 'Ya, Lanjutkan',
        cancelText = 'Batal',
        confirmColor = 'linear-gradient(135deg, #ef4444, #dc2626)',
        icon = '⚠️',
        detailsHtml = ''
      } = options;

      let modal = document.getElementById('modal-generic-confirm');
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modal-generic-confirm';
        modal.className = 'modal-backdrop';
        modal.style.cssText = 'position: fixed; inset: 0; width: 100vw; height: 100vh; background: rgba(2, 6, 23, 0.85); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); z-index: 1000100; display: flex; align-items: center; justify-content: center; opacity: 0; visibility: hidden; transition: opacity 0.2s ease, visibility 0.2s ease; padding: 20px;';
        modal.innerHTML = `
          <div class="modal-card" style="max-width: 480px; width: 100%; background: linear-gradient(145deg, rgba(15, 23, 42, 0.98), rgba(2, 6, 23, 1)); border: 1.5px solid rgba(239, 68, 68, 0.45); border-radius: 16px; padding: 24px; box-shadow: 0 25px 60px -10px rgba(0, 0, 0, 0.95), 0 0 35px rgba(239, 68, 68, 0.22); overflow: hidden; animation: fadeIn 0.2s ease-out; position: relative;">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px;">
              <div style="display: flex; align-items: center; gap: 12px;">
                <div id="confirm-modal-icon-badge" style="width: 42px; height: 42px; border-radius: 10px; background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.35); display: flex; align-items: center; justify-content: center; font-size: 1.3rem; flex-shrink: 0;">
                  <span id="confirm-modal-icon">${icon}</span>
                </div>
                <div>
                  <h3 id="confirm-modal-title" style="margin: 0; font-size: 1.15rem; font-weight: 700; color: #fff; line-height: 1.3;">
                    <span id="confirm-modal-heading-text">${this.escapeHtml(title)}</span>
                  </h3>
                  <div style="font-size: 0.75rem; color: #94a3b8; margin-top: 2px;">Konfirmasi Otoritas Admin Berem</div>
                </div>
              </div>
              <button type="button" id="btn-close-confirm-modal" style="background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); border-radius: 6px; color: #94a3b8; font-size: 1.1rem; cursor: pointer; padding: 4px 8px; line-height: 1; transition: all 0.2s;">✕</button>
            </div>
            
            <p id="confirm-modal-message" style="margin: 0 0 16px 0; font-size: 0.90rem; color: #cbd5e1; line-height: 1.6;"></p>
            
            <div id="confirm-modal-details-container" style="margin-bottom: 20px;"></div>

            <div style="display: flex; justify-content: flex-end; gap: 10px;">
              <button type="button" id="btn-cancel-confirm-modal" style="padding: 10px 18px; border-radius: 8px; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.15); color: #cbd5e1; font-size: 0.85rem; font-weight: 600; cursor: pointer; transition: all 0.2s;">
                ${this.escapeHtml(cancelText)}
              </button>
              <button type="button" id="btn-action-confirm-modal" style="padding: 10px 22px; border-radius: 8px; background: ${confirmColor}; border: none; color: #fff; font-size: 0.85rem; font-weight: 700; cursor: pointer; display: flex; align-items: center; gap: 6px; box-shadow: 0 4px 16px rgba(239, 68, 68, 0.4); transition: all 0.2s;">
                ${this.escapeHtml(confirmText)}
              </button>
            </div>
          </div>
        `;
        document.body.appendChild(modal);
      }

      const headingEl = modal.querySelector('#confirm-modal-heading-text');
      const iconEl = modal.querySelector('#confirm-modal-icon');
      const msgEl = modal.querySelector('#confirm-modal-message');
      const detailsContainer = modal.querySelector('#confirm-modal-details-container');
      const btnConfirm = modal.querySelector('#btn-action-confirm-modal');
      const btnCancel = modal.querySelector('#btn-cancel-confirm-modal');
      const btnClose = modal.querySelector('#btn-close-confirm-modal');

      if (headingEl) headingEl.textContent = title;
      if (iconEl) iconEl.textContent = icon;
      if (msgEl) msgEl.textContent = message;
      if (detailsContainer) {
        if (detailsHtml) {
          detailsContainer.innerHTML = detailsHtml;
          detailsContainer.style.display = 'block';
        } else {
          detailsContainer.innerHTML = '';
          detailsContainer.style.display = 'none';
        }
      }
      if (btnConfirm) {
        btnConfirm.textContent = confirmText;
        btnConfirm.style.background = confirmColor;
      }
      if (btnCancel) {
        btnCancel.textContent = cancelText;
      }

      let keyHandler;
      const cleanup = () => {
        modal.classList.remove('active');
        modal.style.opacity = '0';
        modal.style.visibility = 'hidden';
        btnConfirm.onclick = null;
        btnCancel.onclick = null;
        btnClose.onclick = null;
        if (keyHandler) {
          document.removeEventListener('keydown', keyHandler);
        }
      };

      keyHandler = (e) => {
        if (e.key === 'Escape') {
          cleanup();
          resolve(false);
        }
      };

      btnConfirm.onclick = () => {
        cleanup();
        resolve(true);
      };

      btnCancel.onclick = () => {
        cleanup();
        resolve(false);
      };

      btnClose.onclick = () => {
        cleanup();
        resolve(false);
      };

      document.addEventListener('keydown', keyHandler);
      modal.classList.add('active');
      modal.style.opacity = '1';
      modal.style.visibility = 'visible';
    });
  }

  async openTeamDetailSidePanel(teamId) {
    console.log("Opening team work log side panel for:", teamId);
    if (!teamId) return;
    const panel = document.getElementById('side-panel-team-detail');
    if (!panel) {
      console.error("Panel side-panel-team-detail not found in DOM");
      return;
    }

    // Close other panels unconditionally so they don't overlap
    const unifiedPanel = document.getElementById('side-panel-unified');
    if (unifiedPanel) unifiedPanel.classList.remove('open');
    const roadPanel = document.getElementById('side-panel-road-detail');
    if (roadPanel) roadPanel.classList.remove('open');

    try {
      this.showToast('Memuat log kerja regu...', '⏳');
      const team = await api.getTeamById(teamId);
      if (!team) {
        console.error("Team not found for ID:", teamId);
        this.showToast('Data regu tidak ditemukan!', '❌');
        return;
      }

      this.setText('sp-team-name', `Log Kerja: ${team.name}`);
      const allAppTasks = window.beremApp?.activeTasks || [];
      const sideTeamActiveTasks = allAppTasks.filter(task => 
        ((task.teamId && String(task.teamId).trim().toLowerCase() === String(team.id).trim().toLowerCase()) ||
         (task.teamName && String(task.teamName).trim().toLowerCase() === String(team.name).trim().toLowerCase())) &&
        ['in_progress', 'scheduled', 'ready', 'waiting_approval', 'pending'].includes(task.status)
      );
      const isSideDuty = sideTeamActiveTasks.length > 0;
      const statusTag = isSideDuty ? ` • ⚡ Sedang Bertugas (${sideTeamActiveTasks.length} Tugas)` : ' • 🟢 Siaga di Posko';
      this.setText('sp-team-id', `${team.id}${statusTag} • Pengawas: ${team.supervisor || '-'}`);
      this.setText('sp-team-supervisor', team.supervisor || '-');
      this.setText('sp-team-contact', team.contact || '-');
      this.setText('sp-team-members', `${team.membersCount || 0} Personil`);
      this.setText('sp-team-specialization', team.specialization || '-');
      this.setText('sp-team-equipment', team.equipment || '-');

      // Fetch work logs and segments
      const workLogs = await api.getWorkLogsByTeamId(team.id);
      const segments = await api.getSegments();
      const segmentMap = new Map((segments || []).map(s => [s.id, s]));

      const logsContainer = document.getElementById('sp-team-worklogs-container');
      if (logsContainer) {
        if (!workLogs || workLogs.length === 0) {
          logsContainer.innerHTML = `
            <div style="text-align: center; padding: 28px 16px; background: rgba(15, 23, 42, 0.5); border-radius: 8px; border: 1px dashed rgba(255,255,255,0.12);">
              <div style="font-size: 2rem; margin-bottom: 8px;">📋</div>
              <div style="color: #f1f5f9; font-size: 0.85rem; font-weight: 700; margin-bottom: 4px;">Belum Ada Riwayat Log Kerja</div>
              <div style="color: #94a3b8; font-size: 0.75rem;">Regu ini belum memiliki catatan pengerjaan lapangan yang tersimpan.</div>
            </div>
          `;
        } else {
          logsContainer.innerHTML = workLogs.map(log => {
            const isApproved = log.status === 'approved';
            const isProgress = log.status === 'in_progress';
            const statusBadge = isApproved 
              ? '<span class="badge badge-green">✓ Selesai & Valid</span>'
              : (isProgress ? '<span class="badge badge-amber blink">⚡ Sedang Dikerjakan</span>' : '<span class="badge badge-yellow">⏳ Menunggu Validasi</span>');

            const segment = segmentMap.get(log.segmentId);
            const roadName = segment ? (segment.name || segment.namaJalan || log.segmentId) : log.segmentId;
            const categoryBadge = this.getCategoryBadge(log.category);
            const borderColor = isApproved ? '#10b981' : (isProgress ? '#f59e0b' : '#38bdf8');

            return `
              <div class="road-log-card" style="border-left: 4px solid ${borderColor}; background: rgba(15, 23, 42, 0.85); padding: 12px; margin-bottom: 10px; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.2);">
                <div class="road-log-header" style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px;">
                  <div class="road-log-title-group" style="display: flex; align-items: center; gap: 6px;">
                    <span class="font-mono text-cyan font-bold" style="font-size: 0.82rem;">${log.id}</span>
                    <span class="text-slate-400 font-mono" style="font-size: 0.7rem;">(${log.taskId || '-'})</span>
                  </div>
                  ${statusBadge}
                </div>

                <div style="margin-bottom: 6px; display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                  <div>${categoryBadge}</div>
                  <div class="font-mono text-slate-300" style="font-size: 0.75rem; font-weight: 600;">
                    📏 ${(log.distanceMeters || 0).toLocaleString('id-ID')} m
                  </div>
                </div>

                <div style="background: rgba(0,0,0,0.25); padding: 6px 8px; border-radius: 6px; margin-bottom: 6px; font-size: 0.74rem;">
                  <div style="color: #f8fafc; font-weight: 600;">
                    🛣️ ${roadName}
                  </div>
                </div>

                <div style="display: flex; align-items: center; justify-content: space-between; font-size: 0.7rem; color: #94a3b8; margin-bottom: 6px;">
                  <span>🕒 ${log.timestamp || log.startTime || '-'}</span>
                  ${log.verifiedBy ? `<span style="color: #34d399;">✓ ${log.verifiedBy}</span>` : '<span style="color: #f59e0b;">Belum diverifikasi</span>'}
                </div>

                ${log.remarks ? `
                  <div style="background: rgba(255,255,255,0.03); border-left: 2px solid #64748b; padding: 4px 8px; border-radius: 4px; font-size: 0.72rem; color: #cbd5e1; font-style: italic; margin-bottom: 8px;">
                    "${log.remarks}"
                  </div>
                ` : ''}

                <button type="button" class="btn-action-primary" style="width: 100%; padding: 6px 10px; font-size: 0.72rem; font-weight: 600; display: flex; align-items: center; justify-content: center; gap: 6px;" onclick="window.beremApp.openLogDetailModal('${log.id}')">
                  🔍 Buka Detail Laporan & Slider Foto
                </button>
              </div>
            `;
          }).join('');
        }
      }

      panel.classList.add('open');
      this.showToast(`Log Kerja ${team.name} dibuka`, '✅');
    } catch (err) {
      console.error("Error opening team detail:", err);
      this.showToast('Terjadi kesalahan sistem!', '❌');
    }
  }

  async openRoadDetailSidePanel(seg, isLocked = false) {
    if (!seg) return;
    const panel = document.getElementById('side-panel-road-detail');
    if (!panel) return;

    this.roadDetailLocked = isLocked;
    this.currentInspectedSegId = seg.id;

    // Close other panels if open
    const unifiedPanel = document.getElementById('side-panel-unified');
    if (unifiedPanel) unifiedPanel.classList.remove('open');
    const teamPanel = document.getElementById('side-panel-team-detail');
    if (teamPanel) teamPanel.classList.remove('open');

    panel.classList.add('open');

    // Query relational data: All Teams (Multiple-to-Multiple) & Work Logs
    const assignedTeams = (await api.getTeamsBySegmentId(seg.id)) || [];
    const team = assignedTeams.length > 0 ? assignedTeams[0] : (seg.teamId ? await api.getTeamById(seg.teamId) : null);
    const workLogs = await api.getWorkLogsBySegmentId(seg.id);

    // 1. Header & ID
    this.setText('sp-detail-id', seg.id);

    // 2. Hero Information
    this.setText('sp-detail-name', seg.name);
    this.setText('sp-detail-roadname', seg.roadName || seg.name);

    const locText = typeof seg.location === 'string' 
      ? seg.location 
      : (seg.district && seg.subDistrict 
          ? `Kec. ${seg.district} • ${seg.subDistrict}` 
          : (seg.district ? `Kec. ${seg.district}` : 'Kota Ambon'));
    this.setText('sp-detail-district', `📍 ${locText}`);
    const isRoutine = !seg.roadType || seg.roadType === 'routine';
    const zoneEl = document.getElementById('sp-detail-zone');
    if (zoneEl) {
      zoneEl.style.display = 'inline-flex';
      zoneEl.innerHTML = isRoutine
        ? `<span class="badge badge-cyan" style="font-size:0.65rem; padding: 2px 7px;">🔄 Klasifikasi: Rutin</span>`
        : `<span class="badge badge-purple" style="font-size:0.65rem; padding: 2px 7px; background: rgba(168,85,247,0.2); border: 1px solid #a855f7; color: #d8b4fe;">⚡ Klasifikasi: Non-Rutin</span>`;
    }

    const segLenM = Number(seg.lengthMeter ?? (seg.lengthKm ? seg.lengthKm * 1000 : (seg.length || 0))) || 0;
    const kmText = (segLenM / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
    this.setText('sp-detail-length', `${segLenM.toLocaleString('id-ID')} m (${kmText} km)`);
    
    // Multiple-to-Multiple Teams & Supervisors Info
    let teamNameDisplay = 'Belum Ditugaskan';
    let teamIdDisplay = '-';
    let supervisorDisplay = 'Belum Ditentukan';
    let supervisorContactDisplay = '📞 -';

    if (assignedTeams.length > 0) {
      teamNameDisplay = assignedTeams.map(t => t.name).join(' • ');
      teamIdDisplay = assignedTeams.map(t => t.id).join(', ');
      supervisorDisplay = assignedTeams.map(t => `${t.supervisor || 'Pengawas'} (${t.name})`).join(' • ');
      supervisorContactDisplay = assignedTeams.map(t => `📞 ${t.contact || '-'}`).join(' | ');
    } else if (team) {
      teamNameDisplay = team.name;
      teamIdDisplay = team.id;
      supervisorDisplay = team.supervisor || 'Belum Ditentukan';
      supervisorContactDisplay = team.contact ? `📞 ${team.contact}` : '📞 -';
    } else if (seg.assignedTo && seg.assignedTo !== 'Belum Ditugaskan') {
      teamNameDisplay = seg.assignedTo;
      teamIdDisplay = seg.teamId || '-';
      supervisorDisplay = seg.supervisor || 'Belum Ditentukan';
    }

    this.setText('sp-detail-team', teamNameDisplay);
    this.setText('sp-detail-team-id', `${teamIdDisplay} (N:M Sync: ${assignedTeams.length} Regu)`);
    this.setText('sp-detail-supervisor', supervisorDisplay);
    this.setText('sp-detail-supervisor-contact', supervisorContactDisplay);
    this.setText('sp-detail-updated', seg.lastUpdate || '-');
    this.setText('sp-detail-category', `🌿 ${seg.category || 'Potong Rumput'}`);

    // 2.1 Render Individual Straight-Line Diagram (SLD) for this line
    this.renderIndividualRoadSLD(seg);

    // 3. Tab Counts
    this.setText('sp-tab-count-logs', workLogs.length);
    const waypoints = seg.waypointNodes || (seg.waypoints && seg.waypoints.map((pt, idx) => ({
      no: idx + 1,
      lat: pt[0],
      lng: pt[1],
      label: idx === 0 ? 'Titik Awal' : (idx === seg.waypoints.length - 1 ? 'Titik Akhir' : `Titik ${idx + 1}`)
    }))) || [];
    this.setText('sp-tab-count-wp', waypoints.length);

    // 4. Render Tab 1: Riwayat Pengerjaan (Work Logs Timeline)
    const logsContainer = document.getElementById('sp-detail-worklogs-container');
    if (logsContainer) {
      if (workLogs.length > 0) {
        logsContainer.innerHTML = workLogs.map(log => {
          const isApproved = log.status === 'approved';
          const statusBadge = isApproved 
            ? '<span class="badge badge-green">✨ Tervalidasi QA/QC</span>'
            : (log.status === 'pending_approval' ? '<span class="badge badge-amber">⏳ Menunggu Verifikasi</span>' : '<span class="badge badge-cyan">⚡ Dalam Pengerjaan</span>');
          
          return `
            <div class="road-log-card" style="border-left-color: ${isApproved ? '#10b981' : '#f59e0b'};">
              <div class="road-log-header">
                <div class="road-log-title-group">
                  <span class="font-mono text-cyan font-bold" style="font-size: 0.75rem;">${log.id}</span>
                  <span class="text-slate-400" style="font-size: 0.65rem;">(${log.taskId || 'TSK-Auto'})</span>
                </div>
                ${statusBadge}
              </div>
              <div class="road-log-meta">
                <span class="font-semibold text-white">🌿 ${log.category || 'Pemeliharaan'}</span>
                <span class="font-mono text-slate-300">📏 ${(Number(log.distanceMeters || seg.lengthMeter || (seg.lengthKm ? seg.lengthKm * 1000 : 0)) || 0).toLocaleString('id-ID')} m</span>
              </div>
              <div class="road-log-meta">
                <span class="text-slate-400">👷 ${log.teamName || teamNameDisplay}</span>
                <span class="font-mono text-slate-400">🕒 ${log.timestamp || log.startTime || '-'}</span>
              </div>
              ${log.remarks ? `<div class="road-log-remarks">${log.remarks}</div>` : ''}
              <div class="road-log-verifier">
                <span>🛡️ ${log.verifiedBy && log.verifiedBy !== '-' ? log.verifiedBy : (supervisorDisplay ? `Pengawas: ${supervisorDisplay}` : 'Inspeksi Lapangan')}</span>
              </div>
            </div>
          `;
        }).join('');
      } else {
        logsContainer.innerHTML = `
          <div style="text-align: center; padding: 24px 12px; background: rgba(15, 23, 42, 0.5); border-radius: 8px; border: 1px dashed rgba(255,255,255,0.1);">
            <div style="font-size: 1.8rem; margin-bottom: 6px;">📋</div>
            <div style="color: #94a3b8; font-size: 0.78rem; font-weight: 600; margin-bottom: 8px;">Belum Ada Riwayat Log Pengerjaan</div>
            <button type="button" class="btn-action-emerald" style="padding: 6px 14px; font-size: 0.72rem;" onclick="window.beremUI.closeRoadDetailSidePanel(); window.beremUI.openAssignModal('${seg.id}');">
              ➕ Terbitkan Penugasan Pertama
            </button>
          </div>
        `;
      }
    }

    // 5. Render Tab 2: Titik Pin GPS (Waypoints)
    const wpListEl = document.getElementById('sp-detail-waypoints-list');
    if (wpListEl) {
      if (waypoints.length > 0) {
        wpListEl.innerHTML = waypoints.map(w => `
          <div class="waypoint-item-card">
            <div style="display: flex; align-items: center; gap: 6px;">
              <span class="badge ${w.isStart ? 'badge-green' : (w.isEnd ? 'badge-red' : 'badge-cyan')}" style="font-size: 0.62rem; padding: 2px 6px;">
                #${w.no} ${w.isStart ? 'AWAL' : (w.isEnd ? 'AKHIR' : 'PIN')}
              </span>
              <span style="color: #f1f5f9; font-weight: 600; font-size: 0.72rem;">${w.label || `Titik ${w.no}`}</span>
            </div>
            <span class="font-mono text-cyan" style="font-size: 0.68rem; background: rgba(0,0,0,0.3); padding: 2px 6px; border-radius: 4px;">
              ${Number(w.lat).toFixed(5)}, ${Number(w.lng).toFixed(5)}
            </span>
          </div>
        `).join('');
      } else {
        wpListEl.innerHTML = `
          <div style="text-align: center; padding: 16px; color: #64748b; font-size: 0.74rem;">
            Tidak ada data pin waypoint tersimpan untuk segmen ini.
          </div>
        `;
      }
    }

    // 6. Setup Inner Tab Switching
    this.setupRoadDetailTabEvents();

    // 7. Connect Focus and Assign buttons
    const btnFocus = document.getElementById('btn-sp-focus-map');
    if (btnFocus) {
      btnFocus.onclick = () => {
        if (window.beremApp && window.beremApp.map) {
          window.beremApp.map.focusSegment(seg.id);
        }
      };
    }

    const btnAssign = document.getElementById('btn-sp-assign-team');
    if (btnAssign) {
      btnAssign.onclick = () => {
        this.closeRoadDetailSidePanel();
        this.openAssignModal(seg.id);
      };
    }

    panel.classList.add('open');
  }

  renderIndividualRoadSLD(seg) {
    const track = document.getElementById('sp-detail-sld-track');
    const scaleStart = document.getElementById('sp-detail-sld-scale-start');
    const scaleMid = document.getElementById('sp-detail-sld-scale-mid');
    const scaleEnd = document.getElementById('sp-detail-sld-scale-end');
    const breakdown = document.getElementById('sp-detail-sld-breakdown');
    const statusBadge = document.getElementById('sp-detail-sld-status-badge');

    if (!track || !seg) return;

    const totalLen = Math.max(1, seg.lengthMeter || 100);
    const mapInstance = window.beremApp?.map;
    const tasks = window.beremApp?.activeTasks || [];
    const timeTravelOffsetDays = (mapInstance && mapInstance.timeTravelOffsetDays) ? mapInstance.timeTravelOffsetDays : 0;

    let intervals = [];
    const allWorkLogs = (window.beremApp?.activeLogs && window.beremApp.activeLogs.length > 0)
      ? window.beremApp.activeLogs
      : (mapInstance && mapInstance.currentWorkLogs ? mapInstance.currentWorkLogs : []);

    if (mapInstance && mapInstance.partitionRoadIntoIntervals) {
      intervals = mapInstance.partitionRoadIntoIntervals(seg, tasks, timeTravelOffsetDays, allWorkLogs);
    } else {
      intervals = [{
        startM: 0,
        endM: totalLen,
        lengthM: totalLen,
        daysElapsed: 15,
        color: '#ef4444',
        label: 'Waktunya Pengerjaan Ulang (≥15 Hari)',
        statusKey: 'overdue'
      }];
    }

    // Generate Slices
    const slicesHtml = intervals.map(iv => {
      const sliceWidthPct = Math.max(1, ((iv.lengthM / totalLen) * 100)).toFixed(2);
      const days = iv.daysElapsed || 0;
      const tooltip = `STA ${Math.round(iv.startM)}m - ${Math.round(iv.endM)}m (${Math.round(iv.lengthM)}m) • Usia: ${days} Hari • ${iv.label || ''}`;

      return `
        <div class="sld-slice" 
             style="width: ${sliceWidthPct}%; background: ${iv.color};" 
             title="${tooltip}"
             data-days="${days}">
          ${parseFloat(sliceWidthPct) > 18 ? `<span class="sld-slice-label">${Math.round(iv.lengthM)}m</span>` : ''}
        </div>
      `;
    }).join('');

    track.innerHTML = slicesHtml;

    // Update Scale Text
    const staStartText = seg.staStart ? `STA ${seg.staStart} (0 m)` : `0 m`;
    const staEndText = seg.staEnd ? `STA ${seg.staEnd} (${totalLen.toLocaleString('id-ID')} m)` : `${totalLen.toLocaleString('id-ID')} m`;
    if (scaleStart) scaleStart.textContent = staStartText;
    if (scaleEnd) scaleEnd.textContent = staEndText;
    if (scaleMid) scaleMid.textContent = `📏 Total ${totalLen.toLocaleString('id-ID')} Meter`;

    // Calculate Breakdown Meters per Status
    const stats = { fresh: 0, growing: 0, warning: 0, overdue: 0 };
    let oldestDays = 0;
    intervals.forEach(iv => {
      const key = iv.statusKey || 'overdue';
      if (stats[key] !== undefined) stats[key] += iv.lengthM;
      if (iv.daysElapsed > oldestDays) oldestDays = iv.daysElapsed;
    });

    if (breakdown) {
      const colors = this.systemSettings?.colors || { fresh: '#10b981', growth: '#eab308', warning: '#f97316', overdue: '#ef4444' };
      const chips = [];
      if (stats.fresh > 0) {
        const pct = Math.round((stats.fresh / totalLen) * 100);
        chips.push(`<span class="badge" style="font-size:0.65rem; padding: 2px 6px; background: ${colors.fresh}22; color: ${colors.fresh}; border: 1px solid ${colors.fresh}66;">🟢 Bersih: ${Math.round(stats.fresh)}m (${pct}%)</span>`);
      }
      if (stats.growing > 0) {
        const pct = Math.round((stats.growing / totalLen) * 100);
        chips.push(`<span class="badge" style="font-size:0.65rem; padding: 2px 6px; background: ${colors.growth}22; color: ${colors.growth}; border: 1px solid ${colors.growth}66;">🟡 Menurun: ${Math.round(stats.growing)}m (${pct}%)</span>`);
      }
      if (stats.warning > 0) {
        const pct = Math.round((stats.warning / totalLen) * 100);
        chips.push(`<span class="badge" style="font-size:0.65rem; padding: 2px 6px; background: ${colors.warning}22; color: ${colors.warning}; border: 1px solid ${colors.warning}66;">🟠 Atensi: ${Math.round(stats.warning)}m (${pct}%)</span>`);
      }
      if (stats.overdue > 0) {
        const pct = Math.round((stats.overdue / totalLen) * 100);
        chips.push(`<span class="badge" style="font-size:0.65rem; padding: 2px 6px; background: ${colors.overdue}22; color: ${colors.overdue}; border: 1px solid ${colors.overdue}66;">🔴 Kritis: ${Math.round(stats.overdue)}m (${pct}%)</span>`);
      }
      breakdown.innerHTML = chips.join('');
    }

    if (statusBadge) {
      const colors = this.systemSettings?.colors || { fresh: '#10b981', growth: '#eab308', warning: '#f97316', overdue: '#ef4444' };
      const dc = this.systemSettings?.degradationCycles || { freshDays: 15, growthDays: 20, warningDays: 25, cycleDays: 30 };
      if (oldestDays >= dc.cycleDays) {
        statusBadge.className = 'badge font-mono';
        statusBadge.style.background = `${colors.overdue}22`;
        statusBadge.style.color = colors.overdue;
        statusBadge.style.border = `1px solid ${colors.overdue}66`;
        statusBadge.textContent = `🔴 Kritis (${oldestDays}h)`;
      } else if (oldestDays > dc.growthDays) {
        statusBadge.className = 'badge font-mono';
        statusBadge.style.background = `${colors.warning}22`;
        statusBadge.style.color = colors.warning;
        statusBadge.style.border = `1px solid ${colors.warning}66`;
        statusBadge.textContent = `🟠 Atensi (${oldestDays}h)`;
      } else if (oldestDays > dc.freshDays) {
        statusBadge.className = 'badge font-mono';
        statusBadge.style.background = `${colors.growth}22`;
        statusBadge.style.color = colors.growth;
        statusBadge.style.border = `1px solid ${colors.growth}66`;
        statusBadge.textContent = `🟡 Menurun (${oldestDays}h)`;
      } else {
        statusBadge.className = 'badge font-mono';
        statusBadge.style.background = `${colors.fresh}22`;
        statusBadge.style.color = colors.fresh;
        statusBadge.style.border = `1px solid ${colors.fresh}66`;
        statusBadge.textContent = `🟢 Bersih (${oldestDays}h)`;
      }
    }
  }

  setupRoadDetailTabEvents() {
    const tabButtons = document.querySelectorAll('.btn-road-tab');
    tabButtons.forEach(btn => {
      btn.onclick = (e) => {
        e.preventDefault();
        const targetTab = btn.dataset.roadTab;
        if (!targetTab) return;

        // Update active tab button
        tabButtons.forEach(b => b.classList.toggle('active', b === btn));

        // Switch pane
        const panes = {
          'history': document.getElementById('road-tab-pane-history'),
          'waypoints': document.getElementById('road-tab-pane-waypoints')
        };

        Object.keys(panes).forEach(key => {
          if (panes[key]) {
            panes[key].style.display = (key === targetTab) ? 'flex' : 'none';
          }
        });
      };
    });
  }

  lockRoadDetailSidePanel() {
    this.roadDetailLocked = true;
  }

  closeRoadDetailHoverPreview() {
    if (!this.roadDetailLocked) {
      this.closeRoadDetailSidePanel();
    }
  }

  closeRoadDetailSidePanel() {
    this.roadDetailLocked = false;
    this.currentInspectedSegId = null;
    const panel = document.getElementById('side-panel-road-detail');
    if (panel) panel.classList.remove('open');
  }

  // =========================================================================
  // ENTERPRISE MULTI-DISPATCH TASK ASSIGNMENT ENGINE
  // =========================================================================

  async openAssignModal(preselectedSegmentId = null, taskToEdit = null, preselectedTeamId = null) {
    const segments = await api.getSegments();
    const teams = await api.getTeams();
    const modal = document.getElementById('modal-task-assign');
    if (!modal) return;

    this.assignAvailableSegments = segments || [];
    this.assignAvailableTeams = teams || [];

    // SMART DISPATCH RESOLUTION:
    // If the first argument is actually a Team ID (e.g. from Team card "Alokasi Tugas"),
    // route it correctly to preselectedTeamId and do NOT add it to preselectedSegmentId!
    if (preselectedSegmentId && !preselectedTeamId) {
      const isTeam = (this.assignAvailableTeams || []).some(t => t.id === preselectedSegmentId) ||
                     String(preselectedSegmentId).toUpperCase().startsWith('TEAM-');
      if (isTeam) {
        preselectedTeamId = preselectedSegmentId;
        preselectedSegmentId = null;
      }
    }

    const isEditMode = !!taskToEdit;
    this.currentEditingTaskId = isEditMode ? taskToEdit.id : null;

    // 1. Configure Header & Notice Banner
    const modalTitle = document.getElementById('assign-modal-title');
    const modalBadge = document.getElementById('assign-modal-badge');
    const modalSub = document.getElementById('assign-modal-subtitle');
    const modalIcon = document.getElementById('assign-modal-icon-badge');
    const noticeBanner = document.getElementById('assign-edit-notice-banner');
    const noticeText = document.getElementById('assign-edit-notice-text');
    const submitBtn = document.getElementById('btn-submit-task-assign');

    if (isEditMode) {
      this.closeTaskDetailSidePanel();
      if (modalTitle) modalTitle.textContent = 'Edit Konfigurasi SPK Penugasan Lapangan';
      if (modalBadge) {
        modalBadge.className = 'badge badge-amber font-mono';
        modalBadge.textContent = `Mode Edit SPK [${taskToEdit.id}]`;
      }
      if (modalSub) modalSub.textContent = 'Perbarui parameter operasional penugasan. Data fisik lapangan terjaga aman dari perubahan.';
      if (modalIcon) {
        modalIcon.textContent = '✏️';
        modalIcon.style.background = 'rgba(245, 158, 11, 0.15)';
        modalIcon.style.borderColor = 'rgba(245, 158, 11, 0.35)';
      }
      if (noticeBanner) noticeBanner.style.display = 'flex';
      if (noticeText) {
        const allLogs = Array.isArray(window.beremApp?.activeLogs) ? window.beremApp.activeLogs : [];
        const calc = (window.beremCalculateTaskProgress || window.beremAPI?.calculateTaskProgress)
          ? (window.beremCalculateTaskProgress || window.beremAPI?.calculateTaskProgress)(taskToEdit, allLogs)
          : { progressM: Number(taskToEdit.progressLengthMeter) || 0 };
        const prog = calc.progressM;
        const stLabel = taskToEdit.status ? taskToEdit.status.toUpperCase() : 'SCHEDULED';
        noticeText.textContent = `Memperbarui penugasan #${taskToEdit.id} (${stLabel}). Data riil lapangan (realisasi ${prog.toLocaleString('id-ID')} m, foto dokumentasi, GPS, & verifikasi) dikunci aman dan tidak dapat diubah oleh form admin.`;
      }
      if (submitBtn) {
        submitBtn.innerHTML = `<span id="btn-submit-task-assign-icon">💾</span> <span id="btn-submit-task-assign-text">Simpan Perubahan SPK</span>`;
      }
      const deleteBtn = document.getElementById('btn-delete-task-assign');
      if (deleteBtn) {
        deleteBtn.style.display = 'inline-flex';
      }
    } else {
      if (modalTitle) modalTitle.textContent = 'Penerbitan SPK Penugasan Lapangan';
      if (modalBadge) {
        modalBadge.className = 'badge badge-cyan';
        modalBadge.textContent = 'Enterprise Multi-Dispatch';
      }
      if (modalSub) modalSub.textContent = 'Konfigurasi penugasan terpadu dengan multi-kategori, multi-ruas jalan, alokasi multi-regu, serta durasi operasional presisi.';
      if (modalIcon) {
        modalIcon.textContent = '📋';
        modalIcon.style.background = 'rgba(14, 165, 233, 0.15)';
        modalIcon.style.borderColor = 'rgba(56, 189, 248, 0.35)';
      }
      if (noticeBanner) noticeBanner.style.display = 'none';
      if (submitBtn) {
        submitBtn.innerHTML = `<span id="btn-submit-task-assign-icon">🚀</span> <span id="btn-submit-task-assign-text">Terbitkan SPK Penugasan</span>`;
      }
      const deleteBtn = document.getElementById('btn-delete-task-assign');
      if (deleteBtn) {
        deleteBtn.style.display = 'none';
      }
    }

    // 2. Priority Selection
    const targetPrio = (isEditMode ? (taskToEdit.priority || 'Normal') : 'Tinggi').trim();
    ['normal', 'tinggi', 'kritis'].forEach(p => {
      const card = document.getElementById(`card-prio-${p}`);
      const radio = card?.querySelector('input[name="assign-priority"]');
      const isMatch = (p.toLowerCase() === targetPrio.toLowerCase());
      if (card) card.classList.toggle('active', isMatch);
      if (radio) radio.checked = isMatch;
    });

    // 3. Task Type / Source Selection
    const validTypes = ['LEADERSHIP_URGENT', 'CITIZEN_REPORT', 'EMERGENCY_BKO', 'OTHER_SOURCE', 'INTER_AGENCY_REQUEST', 'CITY_EVENT'];
    let targetType = isEditMode ? (taskToEdit.taskType || 'LEADERSHIP_URGENT') : 'LEADERSHIP_URGENT';
    if (!validTypes.includes(targetType)) targetType = 'LEADERSHIP_URGENT';

    document.querySelectorAll('.source-radio-card').forEach(card => {
      const radio = card.querySelector('input[name="assign-task-type"]');
      const isMatch = radio && radio.value === targetType;
      card.classList.toggle('active', isMatch);
      if (radio) radio.checked = isMatch;
    });

    // Directive inputs
    const dirSection = document.getElementById('assign-directive-section');
    if (dirSection) dirSection.style.display = 'block';
    const dirBy = document.getElementById('assign-directive-by');
    let initialIssuer = isEditMode ? (taskToEdit.directiveIssuedBy || taskToEdit.executiveDirectives?.issuedBy || 'Admin Pusat Berem') : 'Admin Pusat Berem';
    if (initialIssuer === 'Kepala Dinas DLHP Kota Ambon' || initialIssuer === 'Pimpinan') initialIssuer = 'Admin Pusat Berem';
    if (dirBy) dirBy.value = initialIssuer;
    const dirHotspot = document.getElementById('assign-directive-hotspot');
    if (dirHotspot) dirHotspot.value = isEditMode ? (taskToEdit.hotspotLocation || taskToEdit.staRange || '') : '';
    const dirNotes = document.getElementById('assign-directive-notes');
    if (dirNotes) dirNotes.value = isEditMode ? (taskToEdit.directiveNote || taskToEdit.instructions || taskToEdit.notes || '') : '';

    // 4. Categories Selection
    if (isEditMode) {
      let cats = [];
      if (Array.isArray(taskToEdit.categories) && taskToEdit.categories.length > 0) {
        cats = taskToEdit.categories;
      } else if (taskToEdit.category) {
        cats = taskToEdit.category.split(/[+,/]/).map(s => s.trim()).filter(Boolean);
      }
      if (cats.length === 0) cats = ['Potong Rumput', 'Cabut Rumput', 'Bersihkan Lumut'];
      this.assignSelectedCategories = new Set(cats);
    } else {
      this.assignSelectedCategories = new Set(['Potong Rumput', 'Cabut Rumput', 'Bersihkan Lumut']);
    }

    // 5. Segment Selection (ensuring no Team ID is erroneously selected as a segment)
    if (isEditMode) {
      this.assignSelectedSegmentIds = new Set(taskToEdit.segmentId && !String(taskToEdit.segmentId).toUpperCase().startsWith('TEAM-') ? [taskToEdit.segmentId] : []);
    } else if (preselectedSegmentId && !String(preselectedSegmentId).toUpperCase().startsWith('TEAM-')) {
      this.assignSelectedSegmentIds = new Set([preselectedSegmentId]);
    } else {
      this.assignSelectedSegmentIds = new Set();
    }

    // 6. Team Selection
    if (isEditMode) {
      this.assignSelectedTeamIds = new Set(taskToEdit.teamId ? [taskToEdit.teamId] : []);
    } else if (preselectedTeamId) {
      this.assignSelectedTeamIds = new Set([preselectedTeamId]);
    } else {
      this.assignSelectedTeamIds = new Set();
    }

    // 7. Custom Spatial Corridors state
    this.assignCustomCorridors = [];

    // 8. Start Time & Duration
    if (isEditMode) {
      const startInput = document.getElementById('assign-start-time');
      if (startInput) {
        let dStr = taskToEdit.assignedDate || taskToEdit.createdAt || '';
        if (dStr && !dStr.includes('T')) dStr += 'T08:00';
        if (dStr) startInput.value = dStr.slice(0, 16);
      }
      if (taskToEdit.assignedDate && taskToEdit.dueDate) {
        const d1 = new Date(taskToEdit.assignedDate);
        const d2 = new Date(taskToEdit.dueDate);
        const diffDays = Math.max(1, Math.round((d2 - d1) / (1000 * 60 * 60 * 24)));
        const durVal = document.getElementById('assign-duration-val');
        if (durVal) durVal.value = diffDays;
        const durUnit = document.getElementById('assign-duration-unit');
        if (durUnit) durUnit.value = 'days';
        this.assignCalculatedDueDate = taskToEdit.dueDate;
        this.assignCalculatedDurationLabel = `${diffDays} Hari Kerja`;
        const etaText = document.getElementById('assign-eta-text');
        if (etaText) etaText.textContent = `Target: ${taskToEdit.dueDate}`;
        const etaBadge = document.getElementById('assign-eta-badge');
        if (etaBadge) etaBadge.textContent = `${diffDays} Hari Kerja`;
      }
    } else {
      this.initAssignTimeAndDuration();
    }

    // 9. Dispatcher Notes
    const notesEl = document.getElementById('assign-notes');
    if (notesEl) {
      notesEl.value = isEditMode ? (taskToEdit.instructions || taskToEdit.notes || '') : '';
    }

    // Render components
    this.renderAssignCategoriesState();
    this.renderAssignSegmentsList();
    this.renderAssignCustomCorridorsState();
    this.renderAssignTeamsList();
    this.setupAssignModalEvents();
    this.updateAssignSummaryHUD();

    this.openModal('modal-task-assign');
  }

  renderAssignCategoriesState() {
    document.querySelectorAll('input[name="assign-category-cb"]').forEach(cb => {
      cb.checked = this.assignSelectedCategories.has(cb.value);
    });
    const countBadge = document.getElementById('assign-cat-count-badge');
    if (countBadge) {
      countBadge.textContent = `${this.assignSelectedCategories.size} Kategori Dipilih`;
    }
  }

  renderAssignSegmentsList(keyword = '') {
    const grid = document.getElementById('assign-segments-grid');
    if (!grid) return;

    const q = (keyword || '').toLowerCase().trim();
    const filtered = (this.assignAvailableSegments || []).filter(s => {
      if (!q) return true;
      const n = (s.name || s.roadName || '').toLowerCase();
      const d = (s.district || '').toLowerCase();
      const sub = (s.subDistrict || '').toLowerCase();
      return n.includes(q) || d.includes(q) || sub.includes(q);
    });

    if (filtered.length === 0) {
      grid.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 16px; color: #94a3b8; font-size: 0.72rem;">
          Tidak ada ruas jalan yang sesuai dengan pencarian "${keyword}".
        </div>
      `;
      return;
    }

    grid.innerHTML = filtered.map(s => {
      const isChecked = this.assignSelectedSegmentIds.has(s.id);
      const distFormatted = (s.lengthMeter || 0).toLocaleString('id-ID');
      const distKm = ((s.lengthMeter || 0) / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      
      // 1. Nama Jalan Saja
      const roadDisplayName = s.roadName || s.name || 'Ruas Jalan';
      
      // 2. Keterangan Kelurahan / Desa
      let villageText = '';
      if (s.subDistrict) {
        villageText = s.subDistrict.startsWith('Kel.') || s.subDistrict.startsWith('Desa') ? s.subDistrict : `Kel./Desa ${s.subDistrict}`;
      } else if (s.district) {
        villageText = `Kec. ${s.district}`;
      } else {
        villageText = 'Kota Ambon';
      }

      return `
        <div class="road-select-card ${isChecked ? 'active' : ''}" data-seg-id="${s.id}" title="${roadDisplayName} (${villageText})">
          <!-- Top Row: Nama Jalan Saja & Check Status Badge -->
          <div class="road-select-card-header">
            <div class="road-select-card-name" title="${roadDisplayName}">${roadDisplayName}</div>
            <div class="cat-check-badge">✓</div>
          </div>
          
          <!-- Middle Row: Keterangan Kelurahan/Desa & Jarak -->
          <div class="road-select-card-meta">
            <span style="color: #94a3b8; font-size: 0.65rem;" title="${villageText}">🏡 ${villageText}</span>
            <span class="font-mono text-green font-bold" style="font-size: 0.65rem;">📏 ${distFormatted} m (${distKm} km)</span>
          </div>
        </div>
      `;
    }).join('');

    // Attach click listeners to cards
    grid.querySelectorAll('.road-select-card').forEach(card => {
      card.onclick = (e) => {
        e.preventDefault();
        const segId = card.getAttribute('data-seg-id');
        if (this.assignSelectedSegmentIds.has(segId)) {
          this.assignSelectedSegmentIds.delete(segId);
        } else {
          this.assignSelectedSegmentIds.add(segId);
        }
        this.renderAssignSegmentsList(document.getElementById('assign-seg-search')?.value || '');
        this.updateAssignSummaryHUD();
      };
    });

    this.updateAssignSegmentBadges();
  }

  updateAssignSegmentBadges() {
    const countEl = document.getElementById('assign-selected-seg-count');
    const distEl = document.getElementById('assign-selected-seg-dist');

    let totalMeters = 0;
    (this.assignAvailableSegments || []).forEach(s => {
      if (this.assignSelectedSegmentIds.has(s.id)) {
        totalMeters += (s.lengthMeter || 0);
      }
    });

    const kmFormatted = (totalMeters / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (countEl) countEl.textContent = `${this.assignSelectedSegmentIds.size} Ruas Terpilih`;
    if (distEl) distEl.textContent = `${totalMeters.toLocaleString('id-ID')} m (${kmFormatted} km)`;
  }

  renderAssignTeamsList() {
    const grid = document.getElementById('assign-teams-grid');
    const teams = this.assignAvailableTeams || [];
    if (teams.length === 0) {
      grid.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 20px; color: #94a3b8; font-size: 0.75rem; background: rgba(15,23,42,0.4); border: 1px dashed rgba(255,255,255,0.1); border-radius: 8px;">
          ⚠️ Belum ada data regu pelaksana terdaftar di Master Regu DLHP.
        </div>
      `;
      this.updateAssignTeamBadges();
      return;
    }

    const allTasks = window.beremApp?.activeTasks || [];

    grid.innerHTML = teams.map(t => {
      const isChecked = this.assignSelectedTeamIds.has(t.id);
      const supervisor = t.supervisor || t.leader || 'Mandor Lapangan';
      const count = t.membersCount || t.members || 6;

      const tId = String(t.id || '').trim().toLowerCase();
      const tName = String(t.name || '').trim().toLowerCase();
      const teamActiveTasks = allTasks.filter(task => 
        ((task.teamId && String(task.teamId).trim().toLowerCase() === tId) ||
         (task.teamName && String(task.teamName).trim().toLowerCase() === tName)) &&
        ['in_progress', 'scheduled', 'ready', 'waiting_approval', 'pending'].includes(task.status)
      );
      const activeTasksCount = teamActiveTasks.length;
      const hasActive = activeTasksCount > 0;

      let statusBadge = '';
      if (t.status === 'maintenance') {
        statusBadge = '<span class="badge badge-slate" style="font-size: 0.58rem; padding: 2px 6px;">🛠️ Off / Servis</span>';
      } else if (activeTasksCount >= 3) {
        statusBadge = `<span class="badge badge-red font-mono" style="font-size: 0.58rem; padding: 2px 6px; border: 1px solid #ef4444; background: rgba(239, 68, 68, 0.15); color: #f87171;">⚠️ Beban Tinggi (${activeTasksCount} Tugas)</span>`;
      } else if (hasActive) {
        statusBadge = `<span class="badge badge-amber blink" style="font-size: 0.58rem; padding: 2px 6px;">⚡ Bertugas (${activeTasksCount} Tugas)</span>`;
      } else {
        statusBadge = '<span class="badge badge-emerald" style="font-size: 0.58rem; padding: 2px 6px;">🟢 Siap (Siaga)</span>';
      }

      return `
        <label class="assign-team-card ${isChecked ? 'active' : ''}" data-team-id="${t.id}">
          <input type="checkbox" name="assign-team-cb" value="${t.id}" ${isChecked ? 'checked' : ''} style="display: none;">
          <div class="assign-team-card-info">
            <div class="assign-team-card-title">${t.name}</div>
            <div class="assign-team-card-sub">
              <span>👨‍💼 ${supervisor} • 👥 ${count} Personel</span>
            </div>
          </div>
          <div style="display: flex; align-items: center; gap: 8px;">
            ${statusBadge}
            <div class="cat-check-badge">
              ✓
            </div>
          </div>
        </label>
      `;
    }).join('');

    // Attach click listeners to team cards
    grid.querySelectorAll('.assign-team-card').forEach(card => {
      card.onclick = (e) => {
        e.preventDefault();
        const teamId = card.getAttribute('data-team-id');
        if (this.assignSelectedTeamIds.has(teamId)) {
          this.assignSelectedTeamIds.delete(teamId);
        } else {
          this.assignSelectedTeamIds.add(teamId);
        }
        this.renderAssignTeamsList();
        this.updateAssignSummaryHUD();
      };
    });

    this.updateAssignTeamBadges();
  }

  updateAssignTeamBadges() {
    const countEl = document.getElementById('assign-selected-team-count');
    const workforceEl = document.getElementById('assign-selected-team-workforce');

    let totalWorkforce = 0;
    (this.assignAvailableTeams || []).forEach(t => {
      if (this.assignSelectedTeamIds.has(t.id)) {
        totalWorkforce += (t.membersCount || t.members || 8);
      }
    });

    if (countEl) countEl.textContent = `${this.assignSelectedTeamIds.size} Regu Terpilih`;
    if (workforceEl) workforceEl.textContent = `Total ${totalWorkforce} Personel`;
  }

  initAssignTimeAndDuration() {
    const timeInput = document.getElementById('assign-start-time');
    if (timeInput) {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(8, 0, 0, 0);

      const yyyy = tomorrow.getFullYear();
      const mm = String(tomorrow.getMonth() + 1).padStart(2, '0');
      const dd = String(tomorrow.getDate()).padStart(2, '0');
      const hh = String(tomorrow.getHours()).padStart(2, '0');
      const min = String(tomorrow.getMinutes()).padStart(2, '0');

      timeInput.value = `${yyyy}-${mm}-${dd}T${hh}:${min}`;
    }

    this.calculateAndRenderAssignETA();
  }

  calculateAndRenderAssignETA() {
    const timeInput = document.getElementById('assign-start-time');
    const durationInput = document.getElementById('assign-duration-val');
    const unitSelect = document.getElementById('assign-duration-unit');
    const etaTextEl = document.getElementById('assign-eta-text');
    const etaBadgeEl = document.getElementById('assign-eta-badge');
    const hudEtaEl = document.getElementById('hud-summary-eta');

    if (!timeInput || !durationInput) return;

    let startDate = new Date(timeInput.value);
    if (isNaN(startDate.getTime())) {
      startDate = new Date();
    }

    const durationVal = parseFloat(durationInput.value) || 1;
    const unit = unitSelect ? unitSelect.value : 'days';

    const targetDate = new Date(startDate.getTime());
    if (unit === 'hours') {
      targetDate.setHours(targetDate.getHours() + Math.round(durationVal));
    } else {
      targetDate.setDate(targetDate.getDate() + Math.round(durationVal));
      targetDate.setHours(17, 0, 0, 0);
    }

    const daysName = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const monthsName = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

    const dayStr = daysName[targetDate.getDay()];
    const dateNum = targetDate.getDate();
    const monthStr = monthsName[targetDate.getMonth()];
    const yearNum = targetDate.getFullYear();
    const hourStr = String(targetDate.getHours()).padStart(2, '0');
    const minStr = String(targetDate.getMinutes()).padStart(2, '0');

    const formattedETA = `${dayStr}, ${dateNum} ${monthStr} ${yearNum} • ${hourStr}:${minStr} WIT`;
    const durationSummary = unit === 'hours' ? `${durationVal} Jam Kerja` : `${durationVal} Hari Kerja`;

    if (etaTextEl) etaTextEl.textContent = formattedETA;
    if (etaBadgeEl) etaBadgeEl.textContent = durationSummary;
    if (hudEtaEl) hudEtaEl.textContent = `${durationVal} ${unit === 'hours' ? 'Jam' : 'Hari'} (${dateNum} ${monthStr.slice(0, 3)})`;

    this.assignCalculatedDueDate = `${yearNum}-${String(targetDate.getMonth() + 1).padStart(2, '0')}-${String(dateNum).padStart(2, '0')}`;
    this.assignCalculatedDurationLabel = durationSummary;
  }

  setupAssignModalEvents() {
    // 1. Task Type Radio Cards
    document.querySelectorAll('.task-type-radio-card').forEach(card => {
      card.onclick = () => {
        document.querySelectorAll('.task-type-radio-card').forEach(c => c.classList.remove('active'));
        card.classList.add('active');
        const input = card.querySelector('input[type="radio"]');
        if (input) input.checked = true;

        const directiveSection = document.getElementById('assign-directive-section');
        if (directiveSection) {
          directiveSection.style.display = (input && (input.value === 'LEADERSHIP_URGENT' || input.value === 'EMERGENCY_BKO')) ? 'block' : 'none';
        }
      };
    });

    // 2. Category Checkboxes
    document.querySelectorAll('input[name="assign-category-cb"]').forEach(cb => {
      cb.onchange = () => {
        if (cb.checked) {
          this.assignSelectedCategories.add(cb.value);
        } else {
          if (this.assignSelectedCategories.size > 1) {
            this.assignSelectedCategories.delete(cb.value);
          } else {
            cb.checked = true;
            this.showToast('Minimal harus ada 1 kategori pekerjaan terpilih!', 'warning');
            return;
          }
        }
        const countBadge = document.getElementById('assign-cat-count-badge');
        if (countBadge) countBadge.textContent = `${this.assignSelectedCategories.size} Kategori Dipilih`;
        this.updateAssignSummaryHUD();
      };
    });

    // 3. Road Segment Search Input
    const searchInput = document.getElementById('assign-seg-search');
    if (searchInput) {
      searchInput.oninput = (e) => {
        this.renderAssignSegmentsList(e.target.value);
      };
    }

    // 4. "Pilih Semua" & "Reset" Segments Buttons
    const btnSelectAll = document.getElementById('btn-assign-seg-select-all');
    if (btnSelectAll) {
      btnSelectAll.onclick = () => {
        (this.assignAvailableSegments || []).forEach(s => this.assignSelectedSegmentIds.add(s.id));
        this.renderAssignSegmentsList(searchInput ? searchInput.value : '');
        this.updateAssignSummaryHUD();
      };
    }

    const btnClearAll = document.getElementById('btn-assign-seg-clear-all');
    if (btnClearAll) {
      btnClearAll.onclick = () => {
        this.assignSelectedSegmentIds.clear();
        this.renderAssignSegmentsList(searchInput ? searchInput.value : '');
        this.updateAssignSummaryHUD();
      };
    }

    // 5. Open Spatial GIS Modal Shortcut
    const btnSpatialPicker = document.getElementById('btn-assign-open-spatial-picker');
    if (btnSpatialPicker) {
      btnSpatialPicker.onclick = () => {
        const firstSegId = Array.from(this.assignSelectedSegmentIds)[0] || null;
        this.openSpatialRangePickerModal(firstSegId);
      };
    }

    // 6. Time Presets
    document.querySelectorAll('.btn-time-preset').forEach(btn => {
      btn.onclick = () => {
        const preset = btn.getAttribute('data-preset');
        const timeInput = document.getElementById('assign-start-time');
        if (!timeInput) return;

        const target = new Date();
        if (preset === 'today_morning') {
          target.setHours(8, 0, 0, 0);
        } else if (preset === 'tomorrow_morning') {
          target.setDate(target.getDate() + 1);
          target.setHours(7, 30, 0, 0);
        } else if (preset === 'day_after') {
          target.setDate(target.getDate() + 2);
          target.setHours(8, 0, 0, 0);
        }

        const yyyy = target.getFullYear();
        const mm = String(target.getMonth() + 1).padStart(2, '0');
        const dd = String(target.getDate()).padStart(2, '0');
        const hh = String(target.getHours()).padStart(2, '0');
        const min = String(target.getMinutes()).padStart(2, '0');

        timeInput.value = `${yyyy}-${mm}-${dd}T${hh}:${min}`;
        this.calculateAndRenderAssignETA();
      };
    });

    // 7. Duration Presets
    document.querySelectorAll('.btn-duration-preset').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('.btn-duration-preset').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        const days = btn.getAttribute('data-days');
        const durationInput = document.getElementById('assign-duration-val');
        const unitSelect = document.getElementById('assign-duration-unit');
        if (durationInput) durationInput.value = days;
        if (unitSelect) unitSelect.value = 'days';

        this.calculateAndRenderAssignETA();
      };
    });

    // 8. Start Time & Duration input change
    const timeInput = document.getElementById('assign-start-time');
    const durationInput = document.getElementById('assign-duration-val');
    const unitSelect = document.getElementById('assign-duration-unit');

    if (timeInput) timeInput.onchange = () => this.calculateAndRenderAssignETA();
    if (durationInput) durationInput.oninput = () => this.calculateAndRenderAssignETA();
    if (unitSelect) unitSelect.onchange = () => this.calculateAndRenderAssignETA();
  }

  // =========================================================================
  // MULTI-AREA SPATIAL RANGE PICKER GIS ENGINE
  // =========================================================================

  initSpatialRangeMiniMap() {
    const container = document.getElementById('spatial-range-mini-map');
    if (!container) return;

    if (!this.spatialRangeMiniMap && typeof L !== 'undefined') {
      this.spatialRangeMiniMap = L.map('spatial-range-mini-map', {
        center: [-3.6596, 128.1890],
        zoom: 16,
        zoomControl: true,
        attributionControl: false
      });

      // 1. Offline-First Basemap Suite (ESRI Satelit & OSM)
      const basemaps = createBasemapPair();
      this.spatialBaseSatellite = basemaps.satellite;
      this.spatialBaseOsm = basemaps.osm;

      this.spatialBaseSatellite.addTo(this.spatialRangeMiniMap).setOpacity(1);
      this.spatialCurrentBasemap = 'satellite';

      this.spatialPolylineLayer = L.layerGroup().addTo(this.spatialRangeMiniMap);
      this.spatialMarkersLayer = L.layerGroup().addTo(this.spatialRangeMiniMap);

      this.spatialRangeMiniMap.on('click', (e) => this.handleSpatialRangeMapClick(e));

      // Setup POI and search events
      this.setupSpatialRangeSearchAndPOI();
      this.setupSpatialRangeModalButtons();
    }

    if (this.spatialRangeMiniMap) {
      [50, 150, 300, 600].forEach(d => {
        setTimeout(() => {
          if (this.spatialRangeMiniMap) this.spatialRangeMiniMap.invalidateSize();
        }, d);
      });
    }
  }

  setupSpatialRangeModalButtons() {
    const btnSat = document.getElementById('btn-spatial-map-satellite');
    const btnUndo = document.getElementById('btn-spatial-map-undo');
    const btnClear = document.getElementById('btn-spatial-map-clear');
    const btnAddCorridor = document.getElementById('btn-spatial-add-corridor');
    const btnApply = document.getElementById('btn-spatial-apply-to-assign');
    const btnFitAll = document.getElementById('btn-spatial-fit-all');
    const btnLocateMe = document.getElementById('btn-spatial-locate-me');

    if (btnSat) {
      btnSat.onclick = () => {
        if (!this.spatialRangeMiniMap || !this.spatialBaseSatellite || !this.spatialBaseOsm) return;
        if (this.spatialCurrentBasemap === 'satellite') {
          if (!this.spatialRangeMiniMap.hasLayer(this.spatialBaseOsm)) {
            this.spatialBaseOsm.addTo(this.spatialRangeMiniMap);
          }
          this.spatialBaseSatellite.setOpacity(0);
          this.spatialBaseOsm.setOpacity(1);
          this.spatialCurrentBasemap = 'osm';
          btnSat.innerHTML = '🛰️ Satelit';
          btnSat.classList.remove('active');
          this.showToast('Mode OSM Aktif', 'info');
        } else {
          if (this.spatialRangeMiniMap.hasLayer(this.spatialBaseOsm)) {
            this.spatialBaseOsm.setOpacity(0);
          }
          this.spatialBaseSatellite.setOpacity(1);
          this.spatialCurrentBasemap = 'satellite';
          btnSat.innerHTML = '🗺️ OSM';
          btnSat.classList.add('active');
          this.showToast('Mode Satelit Aktif', 'info');
        }
      };
    }

    if (btnUndo) btnUndo.onclick = () => this.undoSpatialPoint();
    if (btnClear) btnClear.onclick = () => this.clearSpatialCorridor();
    if (btnAddCorridor) btnAddCorridor.onclick = () => this.addNewSpatialCorridor();
    if (btnApply) btnApply.onclick = () => this.applySpatialCorridorsToTaskAssign();

    if (btnFitAll) {
      btnFitAll.onclick = () => {
        if (!this.spatialRangeMiniMap) return;
        const allPts = [];
        (this.spatialCorridors || []).forEach(c => {
          if (c.coordinates && c.coordinates.length > 0) {
            c.coordinates.forEach(pt => allPts.push(pt));
          } else if (c.points && c.points.length > 0) {
            c.points.forEach(pt => allPts.push(pt));
          }
        });
        if (allPts.length > 0) {
          const bounds = L.latLngBounds(allPts);
          this.spatialRangeMiniMap.fitBounds(bounds, { padding: [40, 40], maxZoom: 18 });
        } else {
          this.spatialRangeMiniMap.setView([-3.6596, 128.1890], 16);
        }
      };
    }

    if (btnLocateMe) {
      btnLocateMe.onclick = () => {
        if (navigator.geolocation && this.spatialRangeMiniMap) {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              this.spatialRangeMiniMap.setView([pos.coords.latitude, pos.coords.longitude], 18);
              this.showToast('📍 Berhasil mengarahkan ke GPS Anda', 'success');
            },
            () => this.showToast('Gagal membaca GPS browser', 'warning')
          );
        }
      };
    }

    // Active Corridor Box Action Listeners
    const inputActiveName = document.getElementById('spatial-active-corridor-input-name');
    const btnActiveFocus = document.getElementById('btn-spatial-active-focus');
    const btnActiveReset = document.getElementById('btn-spatial-active-reset');
    const btnActiveDel = document.getElementById('btn-spatial-active-del');

    if (inputActiveName) {
      inputActiveName.oninput = () => {
        const val = inputActiveName.value;
        const corr = (this.spatialCorridors || [])[this.activeSpatialCorridorIndex];
        if (corr) {
          corr.name = val;
          corr.userRenamed = true;
          // 1. Live update the corridor card name in the list without recreating DOM / losing focus
          const activeCardName = document.querySelector(`.corridor-list-card[data-corridor-idx="${this.activeSpatialCorridorIndex}"] .corridor-card-name`);
          if (activeCardName) {
            activeCardName.textContent = corr.name || 'Koridor Tanpa Nama';
          }
          // 2. Live update on-line road name tag on the map
          const lineTag = document.querySelector(`.tag-corr-${this.activeSpatialCorridorIndex} .spatial-polyline-tooltip-name`);
          if (lineTag) {
            lineTag.textContent = corr.name || 'Koridor Tanpa Nama';
          }
          // 3. Live update floating HUD label
          const hudActiveLabel = document.getElementById('spatial-hud-active-label');
          if (hudActiveLabel) {
            hudActiveLabel.textContent = `${corr.name || 'Koridor'} (${corr.points.length} Titik)`;
          }
        }
      };
    }

    if (btnActiveFocus) {
      btnActiveFocus.onclick = () => this.focusSpatialCorridor(this.activeSpatialCorridorIndex);
    }

    if (btnActiveReset) {
      btnActiveReset.onclick = () => this.resetSpatialCorridorPoints(this.activeSpatialCorridorIndex);
    }

    if (btnActiveDel) {
      btnActiveDel.onclick = () => this.removeSpatialCorridor(this.activeSpatialCorridorIndex);
    }
  }

  setupSpatialRangeSearchAndPOI() {
    const searchInput = document.getElementById('spatial-map-search-input');
    const clearBtn = document.getElementById('btn-spatial-search-clear');

    document.querySelectorAll('.spatial-poi-chip').forEach(btn => {
      btn.onclick = () => {
        const lat = parseFloat(btn.getAttribute('data-lat'));
        const lng = parseFloat(btn.getAttribute('data-lng'));
        if (this.spatialRangeMiniMap && !isNaN(lat) && !isNaN(lng)) {
          this.spatialRangeMiniMap.flyTo([lat, lng], 17, { duration: 0.8 });
        }
      };
    });

    if (searchInput) {
      let debounceTimer;
      searchInput.oninput = () => {
        clearTimeout(debounceTimer);
        const q = searchInput.value.trim();
        if (clearBtn) clearBtn.style.display = q ? 'block' : 'none';
        if (!q || q.length < 3) return;

        debounceTimer = setTimeout(async () => {
          try {
            const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q + ', Ambon, Maluku, Indonesia')}&limit=1`);
            const data = await res.json();
            if (data && data.length > 0 && this.spatialRangeMiniMap) {
              const lat = parseFloat(data[0].lat);
              const lon = parseFloat(data[0].lon);
              this.spatialRangeMiniMap.flyTo([lat, lon], 17, { duration: 0.8 });
            }
          } catch (e) {}
        }, 500);
      };
    }

    if (clearBtn && searchInput) {
      clearBtn.onclick = () => {
        searchInput.value = '';
        clearBtn.style.display = 'none';
      };
    }
  }

  openSpatialRangePickerModal(segmentId = null) {
    this.closeModal('modal-task-assign');

    const colors = ['#38bdf8', '#10b981', '#f59e0b', '#a855f7', '#f43f5e', '#06b6d4', '#ec4899'];

    // Load existing custom corridors if any, or initialize first corridor
    if (!this.spatialCorridors || this.spatialCorridors.length === 0) {
      this.spatialCorridors = (this.assignCustomCorridors && this.assignCustomCorridors.length > 0)
        ? JSON.parse(JSON.stringify(this.assignCustomCorridors))
        : [{
            id: 'corr-1',
            name: 'Area A - Koridor 1',
            color: colors[0],
            points: [],
            coordinates: [],
            distanceMeters: 0,
            roadName: ''
          }];
    }

    this.activeSpatialCorridorIndex = 0;
    this.openModal('modal-spatial-range-picker');
    this.initSpatialRangeMiniMap();

    // If segmentId passed and corridor is empty, optionally focus that segment's location
    if (segmentId && this.spatialCorridors[0].points.length === 0 && this.assignAvailableSegments) {
      const seg = this.assignAvailableSegments.find(s => s.id === segmentId);
      if (seg && seg.coordinates && seg.coordinates.length > 0) {
        setTimeout(() => {
          if (this.spatialRangeMiniMap) {
            this.spatialRangeMiniMap.setView(seg.coordinates[0], 17);
          }
        }, 200);
      }
    }

    this.renderSpatialCorridorsList();
    this.recalculateSpatialRangeRoutes();
  }

  async handleSpatialRangeMapClick(e) {
    if (!this.spatialCorridors || this.spatialCorridors.length === 0) return;
    const corr = this.spatialCorridors[this.activeSpatialCorridorIndex] || this.spatialCorridors[0];
    if (!corr) return;

    const lat = Number(e.latlng.lat.toFixed(6));
    const lng = Number(e.latlng.lng.toFixed(6));

    corr.points.push([lat, lng]);
    await this.recalculateSpatialRangeRoutes();
  }

  async recalculateSpatialRangeRoutes() {
    if (!this.spatialRangeMiniMap) return;
    this.spatialMarkersLayer.clearLayers();
    this.spatialPolylineLayer.clearLayers();

    let globalPointCounter = 1;
    let totalAccumulatedDistance = 0;
    let totalPointsAcrossAll = 0;

    for (let cIdx = 0; cIdx < this.spatialCorridors.length; cIdx++) {
      const corr = this.spatialCorridors[cIdx];
      const isActive = cIdx === this.activeSpatialCorridorIndex;
      const color = corr.color || '#38bdf8';

      // 1. Draw Numbered Pins with Running Continuous Global Numbers & Drag-to-Edit Capability
      corr.points.forEach((pt, ptIdx) => {
        totalPointsAcrossAll++;
        const pinNum = globalPointCounter++;
        const pin = L.divIcon({
          className: 'osrm-waypoint-pin-wrapper',
          html: `<div class="waypoint-pin-circle" style="border-color:${color}; color:${color}; font-weight:800; background:rgba(3, 7, 18, 0.95); cursor: grab;" title="Geser pin untuk mengubah posisi">${pinNum}</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13]
        });

        const marker = L.marker(pt, { icon: pin, draggable: true }).addTo(this.spatialMarkersLayer);

        marker.on('dragend', async (ev) => {
          const newPos = ev.target.getLatLng();
          corr.points[ptIdx] = [Number(newPos.lat.toFixed(6)), Number(newPos.lng.toFixed(6))];
          this.activeSpatialCorridorIndex = cIdx;
          await this.recalculateSpatialRangeRoutes();
          this.showToast(`📍 Titik #${pinNum} (${corr.name}) berhasil digeser!`, 'info');
        });

        marker.bindPopup(`
          <div style="font-family: inherit; font-size: 0.74rem; min-width: 150px;">
            <div style="font-weight: 700; color: ${color}; margin-bottom: 4px;">📍 Titik #${pinNum}</div>
            <div style="color: #cbd5e1; font-size: 0.68rem; margin-bottom: 2px;">${corr.name}</div>
            <div style="color: #94a3b8; font-size: 0.62rem; margin-bottom: 6px;">Geser pin untuk mengatur ulang jalur jalan.</div>
            <div style="display: flex; gap: 4px;">
              <button type="button" class="btn-input-accessory" onclick="window.beremUI.removeSpatialPoint(${cIdx}, ${ptIdx})" style="padding: 2px 6px; font-size: 0.62rem; color: #ef4444;">🗑️ Hapus Titik Ini</button>
            </div>
          </div>
        `);
      });

      // 2. Perform OSRM Road Snap Routing
      if (corr.points.length >= 2) {
        const result = await osrmService.getSnappedRoute(corr.points, 'route');
        if (result && result.coordinates && result.coordinates.length > 0) {
          const dAnalysis = this.calculateUniqueRoadDistance(result.coordinates);
          corr.distanceMeters = dAnalysis.uniqueMeters;
          corr.coordinates = result.coordinates;

          if (result.primaryRoadName && (!corr.roadName || !corr.userRenamed)) {
            corr.roadName = result.primaryRoadName;
            const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
            corr.name = `Area ${letters[cIdx] || (cIdx+1)} - ${corr.roadName}`;
          }

          // Draw Glow Underlay
          L.polyline(result.coordinates, {
            color: color,
            opacity: isActive ? 0.4 : 0.2,
            weight: isActive ? 12 : 8,
            lineCap: 'round',
            lineJoin: 'round'
          }).addTo(this.spatialPolylineLayer);

          // Draw Primary Polyline
          const polyline = L.polyline(result.coordinates, {
            color: color,
            opacity: isActive ? 1.0 : 0.8,
            weight: isActive ? 5 : 4,
            lineCap: 'round',
            lineJoin: 'round',
            dashArray: isActive ? null : '6, 6'
          }).addTo(this.spatialPolylineLayer);

          // On-line Road Name Badge / Tooltip directly attached to the corridor line
          polyline.bindTooltip(`
            <div class="spatial-polyline-tooltip-content" style="border-left: 3px solid ${color};">
              <span class="spatial-polyline-tooltip-name">${corr.name}</span>
              <span class="spatial-polyline-tooltip-dist">${corr.distanceMeters ? corr.distanceMeters.toLocaleString('id-ID') + ' m' : ''}</span>
            </div>
          `, {
            permanent: true,
            direction: 'center',
            className: `spatial-polyline-name-tag tag-corr-${cIdx}`,
            opacity: 0.96,
            interactive: false
          });

          polyline.on('click', (ev) => {
            if (ev && ev.originalEvent) {
              L.DomEvent.stopPropagation(ev.originalEvent);
            }
            this.selectSpatialCorridor(cIdx);
          });

          totalAccumulatedDistance += dAnalysis.uniqueMeters;
        }
      } else {
        corr.distanceMeters = 0;
        corr.coordinates = corr.points;
      }
    }

    // 3. Update Left Sidebar Telemetry Card
    const totalKm = (totalAccumulatedDistance / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
    this.setText('spatial-telemetry-corridors-count', `${this.spatialCorridors.length} Koridor`);
    this.setText('spatial-telemetry-total-distance', `${totalAccumulatedDistance.toLocaleString('id-ID')} m (${totalKm} km)`);
    this.setText('spatial-telemetry-total-points', `${totalPointsAcrossAll} Titik`);

    // 4. Update Floating HUD
    const activeCorr = this.spatialCorridors[this.activeSpatialCorridorIndex];
    if (activeCorr) {
      this.setText('spatial-hud-active-label', `${activeCorr.name} (${activeCorr.points.length} Titik)`);
    }
    this.setText('spatial-hud-total-points', `${totalPointsAcrossAll} Titik Total`);
    this.setText('spatial-hud-total-distance', `${totalAccumulatedDistance.toLocaleString('id-ID')} m`);

    this.renderSpatialCorridorsList();
    this.syncSpatialActiveCorridorBox();
  }

  syncSpatialActiveCorridorBox() {
    const activeCorr = (this.spatialCorridors || [])[this.activeSpatialCorridorIndex];
    const nameInput = document.getElementById('spatial-active-corridor-input-name');
    const badge = document.getElementById('spatial-active-corridor-badge');

    if (activeCorr) {
      if (nameInput && document.activeElement !== nameInput) {
        nameInput.value = activeCorr.name || '';
      }
      if (badge) {
        badge.textContent = `${activeCorr.points.length} Titik • ${(activeCorr.distanceMeters || 0).toLocaleString('id-ID')} m`;
        badge.style.borderColor = activeCorr.color || '#38bdf8';
        badge.style.color = activeCorr.color || '#38bdf8';
      }
    }
  }

  renderSpatialCorridorsList() {
    const list = document.getElementById('spatial-corridors-list');
    if (!list) return;

    const canDelete = (this.spatialCorridors || []).length > 1;

    list.innerHTML = (this.spatialCorridors || []).map((corr, idx) => {
      const isActive = idx === this.activeSpatialCorridorIndex;
      const color = corr.color || '#38bdf8';
      const ptsCount = corr.points ? corr.points.length : 0;
      const distStr = corr.distanceMeters ? `${corr.distanceMeters.toLocaleString('id-ID')} m` : (ptsCount < 2 ? 'Klik peta...' : '0 m');

      return `
        <div class="corridor-list-card ${isActive ? 'active' : ''}" data-corridor-idx="${idx}" style="${isActive ? `border-left: 4px solid ${color} !important;` : ''}">
          <div class="corridor-card-header">
            <div class="corridor-card-title-wrap">
              <span class="corridor-color-dot" style="background:${color}; color:${color};"></span>
              <strong class="corridor-card-name">${corr.name}</strong>
            </div>
            <div style="display: flex; align-items: center; gap: 5px; flex-shrink: 0;">
              ${isActive ? '<span class="badge badge-cyan font-mono" style="font-size: 0.56rem; padding: 1px 5px;">Aktif</span>' : ''}
              ${canDelete ? `<button type="button" class="btn-corridor-mini-del" data-del-idx="${idx}" title="Hapus Koridor Ini">✕</button>` : ''}
            </div>
          </div>
          <div class="corridor-card-meta">
            <span>📍 ${ptsCount} Titik</span>
            <span class="font-mono text-green font-bold">📏 ${distStr}</span>
          </div>
        </div>
      `;
    }).join('');

    // Attach click events on corridor cards: clicking anywhere activates it
    list.querySelectorAll('.corridor-list-card').forEach(card => {
      card.onclick = (e) => {
        if (e.target.closest('.btn-corridor-mini-del')) return;
        const idx = parseInt(card.getAttribute('data-corridor-idx'), 10);
        this.selectSpatialCorridor(idx);
      };
    });

    list.querySelectorAll('.btn-corridor-mini-del').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.getAttribute('data-del-idx'), 10);
        this.removeSpatialCorridor(idx);
      };
    });
  }

  selectSpatialCorridor(idx) {
    if (!this.spatialCorridors || !this.spatialCorridors[idx]) return;
    this.activeSpatialCorridorIndex = idx;
    this.focusSpatialCorridor(idx);
  }

  focusSpatialCorridor(idx) {
    const corr = this.spatialCorridors[idx];
    if (corr && this.spatialRangeMiniMap) {
      this.activeSpatialCorridorIndex = idx;
      if (corr.coordinates && corr.coordinates.length > 0) {
        this.spatialRangeMiniMap.fitBounds(L.latLngBounds(corr.coordinates), { padding: [40, 40], maxZoom: 18 });
      } else if (corr.points && corr.points.length > 0) {
        this.spatialRangeMiniMap.setView(corr.points[0], 17);
      }
      this.renderSpatialCorridorsList();
      this.recalculateSpatialRangeRoutes();
    }
  }

  editSpatialCorridorName(idx) {
    const corr = this.spatialCorridors[idx];
    if (!corr) return;
    this.selectSpatialCorridor(idx);
    const textarea = document.getElementById('spatial-active-corridor-input-name');
    if (textarea) {
      textarea.value = corr.name;
      textarea.focus();
      textarea.select();
      this.showToast(`✏️ Edit nama/deskripsi pada textarea panel kiri bawah, lalu klik "Simpan"`, 'info');
    }
  }

  resetSpatialCorridorPoints(idx) {
    const corr = this.spatialCorridors[idx];
    if (!corr) return;
    corr.points = [];
    corr.coordinates = [];
    corr.distanceMeters = 0;
    this.activeSpatialCorridorIndex = idx;
    this.recalculateSpatialRangeRoutes();
    this.showToast(`Titik pada "${corr.name}" telah di-reset. Silakan klik peta untuk digitasi ulang.`, 'info');
  }

  removeSpatialPoint(corridorIdx, pointIdx) {
    const corr = this.spatialCorridors[corridorIdx];
    if (corr && corr.points && corr.points.length > pointIdx) {
      corr.points.splice(pointIdx, 1);
      this.activeSpatialCorridorIndex = corridorIdx;
      this.recalculateSpatialRangeRoutes();
      this.showToast('Titik koordinat berhasil dihapus', 'info');
    }
  }

  addNewSpatialCorridor() {
    // 1. Validasi: Cek apakah ada koridor yang namanya kosong / spasi saja
    const emptyNameCorridor = (this.spatialCorridors || []).find(c => !c.name || !c.name.trim());
    if (emptyNameCorridor) {
      const emptyNameIdx = this.spatialCorridors.indexOf(emptyNameCorridor);
      this.showToast(`⚠️ Nama koridor #${emptyNameIdx + 1} masih kosong! Harap ketik nama koridor terlebih dahulu.`, 'warning');
      this.selectSpatialCorridor(emptyNameIdx);
      const textarea = document.getElementById('spatial-active-corridor-input-name');
      if (textarea) {
        textarea.focus();
        textarea.style.borderColor = '#ef4444';
        setTimeout(() => { if (textarea) textarea.style.borderColor = ''; }, 2000);
      }
      return;
    }

    // 2. Validasi: Cek apakah ada koridor yang masih kosong (0 titik)
    const emptyPointsCorridor = (this.spatialCorridors || []).find(c => !c.points || c.points.length === 0);
    if (emptyPointsCorridor) {
      const emptyIdx = this.spatialCorridors.indexOf(emptyPointsCorridor);
      this.showToast(`⚠️ "${emptyPointsCorridor.name}" belum memiliki titik di peta! Harap klik minimal 2 titik untuk membentuk rute garis jalan.`, 'warning');
      if (emptyIdx !== -1) {
        this.selectSpatialCorridor(emptyIdx);
      }
      return;
    }

    // 3. Validasi: Cek apakah ada koridor yang baru memiliki 1 titik (belum membentuk rute)
    const incompleteCorridor = (this.spatialCorridors || []).find(c => c.points && c.points.length === 1);
    if (incompleteCorridor) {
      const incIdx = this.spatialCorridors.indexOf(incompleteCorridor);
      this.showToast(`⚠️ "${incompleteCorridor.name}" baru memiliki 1 titik! Tentukan minimal 2 titik untuk membentuk rute garis jalan sebelum menambah koridor baru.`, 'warning');
      if (incIdx !== -1) {
        this.selectSpatialCorridor(incIdx);
      }
      return;
    }

    const colors = ['#38bdf8', '#10b981', '#f59e0b', '#a855f7', '#f43f5e', '#06b6d4', '#ec4899'];
    const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

    const nextIdx = this.spatialCorridors.length;
    const nextColor = colors[nextIdx % colors.length];
    const letter = letters[nextIdx % letters.length];

    this.spatialCorridors.push({
      id: `corr-${Date.now()}-${nextIdx}`,
      name: `Area ${letter} - Koridor ${nextIdx + 1}`,
      color: nextColor,
      points: [],
      coordinates: [],
      distanceMeters: 0,
      roadName: ''
    });

    this.activeSpatialCorridorIndex = this.spatialCorridors.length - 1;
    this.renderSpatialCorridorsList();
    this.recalculateSpatialRangeRoutes();
    this.showToast(`📍 Area ${letter} (Koridor ${nextIdx + 1}) siap! Silakan klik titik di peta.`, 'info');
  }

  removeSpatialCorridor(idx) {
    if (!this.spatialCorridors || this.spatialCorridors.length <= 1) {
      if (this.spatialCorridors && this.spatialCorridors[0]) {
        this.spatialCorridors[0].points = [];
        this.spatialCorridors[0].coordinates = [];
        this.spatialCorridors[0].distanceMeters = 0;
        this.spatialCorridors[0].name = 'Area A - Koridor 1';
      }
      this.recalculateSpatialRangeRoutes();
      this.showToast('Titik koridor telah dibersihkan', 'info');
      return;
    }

    this.spatialCorridors.splice(idx, 1);
    if (this.activeSpatialCorridorIndex >= this.spatialCorridors.length) {
      this.activeSpatialCorridorIndex = this.spatialCorridors.length - 1;
    }
    this.renderSpatialCorridorsList();
    this.recalculateSpatialRangeRoutes();
    this.showToast('Koridor berhasil dihapus', 'info');
  }

  undoSpatialPoint() {
    const corr = this.spatialCorridors[this.activeSpatialCorridorIndex];
    if (corr && corr.points.length > 0) {
      corr.points.pop();
      this.recalculateSpatialRangeRoutes();
      this.showToast('Titik terakhir dibatalkan', 'info');
    }
  }

  clearSpatialCorridor() {
    const corr = this.spatialCorridors[this.activeSpatialCorridorIndex];
    if (corr) {
      corr.points = [];
      corr.coordinates = [];
      corr.distanceMeters = 0;
      this.recalculateSpatialRangeRoutes();
      this.showToast('Titik pada koridor aktif telah di-reset', 'info');
    }
  }

  applySpatialCorridorsToTaskAssign() {
    // Validasi: Cek nama kosong pada koridor yang memiliki rute
    const activeWithEmptyName = (this.spatialCorridors || []).find(c => c.points && c.points.length >= 2 && (!c.name || !c.name.trim()));
    if (activeWithEmptyName) {
      const idx = this.spatialCorridors.indexOf(activeWithEmptyName);
      this.showToast(`⚠️ Nama koridor #${idx + 1} masih kosong! Harap isi nama koridor terlebih dahulu.`, 'warning');
      this.selectSpatialCorridor(idx);
      const textarea = document.getElementById('spatial-active-corridor-input-name');
      if (textarea) textarea.focus();
      return;
    }

    const validCorridors = (this.spatialCorridors || []).filter(c => c.points && c.points.length >= 2 && c.name && c.name.trim());

    if (validCorridors.length === 0) {
      this.showToast('⚠️ Belum ada koridor yang valid! Harap tentukan nama dan minimal 2 titik rute jalan di peta.', 'warning');
      return;
    }

    const ignoredCount = (this.spatialCorridors || []).length - validCorridors.length;
    this.assignCustomCorridors = validCorridors;

    this.closeModal('modal-spatial-range-picker');
    this.openModal('modal-task-assign');

    this.renderAssignCustomCorridorsState();
    this.updateAssignSummaryHUD();

    if (ignoredCount > 0) {
      this.showToast(`✓ ${validCorridors.length} Koridor diterapkan (${ignoredCount} koridor kosong/tidak lengkap diabaikan).`, 'info');
    } else {
      this.showToast(`✓ ${validCorridors.length} Koridor Spasial berhasil diterapkan ke SPK!`, 'success');
    }
  }

  editCustomCorridorOnMap(idx) {
    this.closeModal('modal-task-assign');
    this.openSpatialRangePickerModal();
    setTimeout(() => {
      this.selectSpatialCorridor(idx);
    }, 250);
  }

  renderAssignCustomCorridorsState() {
    const container = document.getElementById('assign-custom-corridors-container');
    const chipsWrap = document.getElementById('assign-custom-corridors-chips');
    const totalDistEl = document.getElementById('assign-custom-corridors-total-dist');

    if (!container || !chipsWrap) return;

    if (!this.assignCustomCorridors || this.assignCustomCorridors.length === 0) {
      container.style.display = 'none';
      chipsWrap.innerHTML = '';
      return;
    }

    container.style.display = 'block';
    let sumM = 0;
    chipsWrap.innerHTML = this.assignCustomCorridors.map((c, i) => {
      sumM += (c.distanceMeters || 0);
      const color = c.color || '#38bdf8';
      return `
        <div class="assign-corridor-chip">
          <span class="corridor-color-dot" style="background:${color}; color:${color};"></span>
          <span><strong>${c.name}</strong> (${(c.distanceMeters || 0).toLocaleString('id-ID')} m)</span>
          <button type="button" class="btn-edit-assign-corridor" data-corr-idx="${i}" style="background:none; border:none; color:#38bdf8; cursor:pointer; padding:0 3px; font-size:0.75rem;" title="Edit rute garis di peta">✏️</button>
          <button type="button" class="btn-remove-assign-corridor" data-corr-idx="${i}" style="background:none; border:none; color:#ef4444; cursor:pointer; padding:0 3px; font-weight:700; font-size:0.75rem;" title="Hapus koridor ini">🗑️</button>
        </div>
      `;
    }).join('');

    if (totalDistEl) {
      totalDistEl.textContent = `Total: ${sumM.toLocaleString('id-ID')} m (${(sumM / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km)`;
    }

    chipsWrap.querySelectorAll('.btn-edit-assign-corridor').forEach(btn => {
      btn.onclick = () => {
        const idx = parseInt(btn.getAttribute('data-corr-idx'), 10);
        this.editCustomCorridorOnMap(idx);
      };
    });

    chipsWrap.querySelectorAll('.btn-remove-assign-corridor').forEach(btn => {
      btn.onclick = () => {
        const idx = parseInt(btn.getAttribute('data-corr-idx'), 10);
        this.assignCustomCorridors.splice(idx, 1);
        this.renderAssignCustomCorridorsState();
        this.updateAssignSummaryHUD();
        this.showToast('Koridor kustom dihapus dari SPK', 'info');
      };
    });
  }

  updateAssignSummaryHUD() {
    const hudSeg = document.getElementById('hud-summary-segments');
    const hudDist = document.getElementById('hud-summary-distance');
    const hudTeam = document.getElementById('hud-summary-teams');
    const hudCat = document.getElementById('hud-summary-categories');

    let totalMeters = 0;
    (this.assignAvailableSegments || []).forEach(s => {
      if (this.assignSelectedSegmentIds.has(s.id)) {
        totalMeters += (s.lengthMeter || 0);
      }
    });

    let customCorridorsMeters = 0;
    (this.assignCustomCorridors || []).forEach(c => {
      customCorridorsMeters += (c.distanceMeters || 0);
    });
    totalMeters += customCorridorsMeters;

    let totalWorkforce = 0;
    (this.assignAvailableTeams || []).forEach(t => {
      if (this.assignSelectedTeamIds.has(t.id)) {
        totalWorkforce += (t.membersCount || t.members || 8);
      }
    });

    const km = (totalMeters / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const totalTargetsCount = this.assignSelectedSegmentIds.size + (this.assignCustomCorridors ? this.assignCustomCorridors.length : 0);

    if (hudSeg) {
      if (this.assignCustomCorridors && this.assignCustomCorridors.length > 0) {
        hudSeg.textContent = `${this.assignSelectedSegmentIds.size} Ruas + ${this.assignCustomCorridors.length} Koridor Kustom`;
      } else {
        hudSeg.textContent = `${this.assignSelectedSegmentIds.size} Ruas`;
      }
    }
    if (hudDist) hudDist.textContent = `${totalMeters.toLocaleString('id-ID')} m (${km} km)`;
    if (hudTeam) hudTeam.textContent = `${this.assignSelectedTeamIds.size} Regu (${totalWorkforce} Org)`;
    if (hudCat) hudCat.textContent = `${this.assignSelectedCategories.size} Kategori`;

    const submitBtn = document.getElementById('btn-submit-task-assign');
    if (submitBtn) {
      if (this.currentEditingTaskId) {
        submitBtn.innerHTML = `<span id="btn-submit-task-assign-icon">💾</span> <span id="btn-submit-task-assign-text">Simpan Perubahan SPK</span>`;
      } else {
        submitBtn.innerHTML = `<span id="btn-submit-task-assign-icon">🚀</span> <span id="btn-submit-task-assign-text">Terbitkan SPK Penugasan (${totalTargetsCount} Target • ${this.assignSelectedTeamIds.size} Regu)</span>`;
      }
    }
  }

  async openPetugasModal() {
    if (window.beremApp?.openPetugasSimulatorModal) {
      return await window.beremApp.openPetugasSimulatorModal();
    }
    this.openModal('modal-petugas-mobile');
  }

  openExportWizardModal(filteredSegments = [], filteredLogs = [], activeFilters = {}) {
    const modal = document.getElementById('modal-export-wizard');
    if (!modal) return;

    const segs = filteredSegments || [];
    const logs = filteredLogs || [];
    const filters = activeFilters || {};

    this.setText('export-meta-segments', `${segs.length} Segmen`);
    this.setText('export-meta-logs', `${logs.length} Riwayat Laporan`);
    this.setText('export-meta-timestamp', `${new Date().toLocaleString('id-ID')} WIB`);

    const filterStampEl = document.getElementById('export-meta-filters');
    if (filterStampEl) {
      const f = [];
      if (filters.team && filters.team !== 'all') f.push(`Regu: ${filters.team}`);
      if (filters.category && filters.category !== 'all') f.push(`Kategori: ${filters.category}`);
      if (filters.status && filters.status !== 'all') f.push(`Status: ${filters.status}`);
      filterStampEl.textContent = f.length > 0 ? f.join(' | ') : 'Semua Data Aktif';
    }

    this.openModal('modal-export-wizard');
  }

  // ==========================================================================
  // ADVANCED ROAD SEGMENT CREATOR & MINI-GIS ENGINE (PURE LINEAR OSRM)
  // ==========================================================================

  // =========================================================================
  // OSRM SMART ROAD & KECAMATAN / KELURAHAN GEOGRAPHIC ENGINE (KOTA AMBON)
  // =========================================================================

  get AMBON_ADMIN() {
    return {
      'Sirimau': {
        kelurahan: [
          'Kelurahan Ahusen',
          'Kelurahan Amantelu',
          'Kelurahan Batu Gajah',
          'Kelurahan Batu Meja',
          'Kelurahan Honipopu',
          'Kelurahan Karang Panjang',
          'Kelurahan Pandan Kasturi',
          'Kelurahan Rijali',
          'Kelurahan Uritetu',
          'Kelurahan Waihoka'
        ],
        desaNegeri: [
          'Negeri Batu Merah',
          'Negeri Hative Kecil',
          'Negeri Soya',
          'Desa Galala'
        ]
      },
      'Nusaniwe': {
        kelurahan: [
          'Kelurahan Benteng',
          'Kelurahan Kudamati',
          'Kelurahan Mangga Dua',
          'Kelurahan Nusaniwe',
          'Kelurahan Silale',
          'Kelurahan Urimessing',
          'Kelurahan Waihaong',
          'Kelurahan Wainitu'
        ],
        desaNegeri: [
          'Negeri Amahusu',
          'Negeri Latuhalat',
          'Negeri Nusaniwe',
          'Negeri Seilale',
          'Negeri Urimessing'
        ]
      },
      'Baguala': {
        kelurahan: [
          'Kelurahan Lateri'
        ],
        desaNegeri: [
          'Negeri Halong',
          'Negeri Passo',
          'Desa Latta',
          'Desa Nania',
          'Desa Negeri Lama',
          'Desa Waiheru'
        ]
      },
      'Teluk Ambon': {
        kelurahan: [
          'Kelurahan Tihu'
        ],
        desaNegeri: [
          'Desa Hunuth / Durian Patah',
          'Desa Poka',
          'Desa Rumah Tiga',
          'Desa Wayame',
          'Negeri Hative Besar',
          'Negeri Laha',
          'Negeri Tawiri'
        ]
      },
      'Leitimur Selatan': {
        kelurahan: [],
        desaNegeri: [
          'Negeri Ema',
          'Negeri Hatalai',
          'Negeri Hukurila',
          'Negeri Hutumuri',
          'Negeri Kilang',
          'Negeri Leahari',
          'Negeri Naku',
          'Negeri Rutong'
        ]
      }
    };
  }

  populateAdvSubDistricts(districtName, selectedSubDistrict = null) {
    const select = document.getElementById('adv-seg-subdistrict');
    if (!select) return;

    const data = this.AMBON_ADMIN[districtName] || this.AMBON_ADMIN['Sirimau'];
    let html = '';

    if (data.kelurahan && data.kelurahan.length > 0) {
      html += `<optgroup label="🏢 Kelurahan (${data.kelurahan.length})">`;
      data.kelurahan.forEach(name => {
        const cleanQuery = (selectedSubDistrict || '').toLowerCase().replace(/kelurahan|desa|negeri/g, '').trim();
        const isSel = selectedSubDistrict === name || (cleanQuery && name.toLowerCase().includes(cleanQuery));
        html += `<option value="${name}" ${isSel ? 'selected' : ''}>${name}</option>`;
      });
      html += `</optgroup>`;
    }

    if (data.desaNegeri && data.desaNegeri.length > 0) {
      html += `<optgroup label="🌴 Negeri Adat / Desa (${data.desaNegeri.length})">`;
      data.desaNegeri.forEach(name => {
        const cleanQuery = (selectedSubDistrict || '').toLowerCase().replace(/kelurahan|desa|negeri/g, '').trim();
        const isSel = selectedSubDistrict === name || (cleanQuery && name.toLowerCase().includes(cleanQuery));
        html += `<option value="${name}" ${isSel ? 'selected' : ''}>${name}</option>`;
      });
      html += `</optgroup>`;
    }

    select.innerHTML = html;
  }

  classifyAmbonAdminLocation(lat, lng, streetName = '') {
    const sName = (streetName || '').toLowerCase();
    
    // Check specific landmark street names first
    if (sName.includes('jembatan merah putih') || sName.includes('jmp')) {
      return { district: 'Teluk Ambon', subDistrict: 'Desa Poka' };
    }
    if (sName.includes('pattimura') || sName.includes('ay patty') || sName.includes('uritetu')) {
      return { district: 'Sirimau', subDistrict: 'Kelurahan Uritetu' };
    }
    if (sName.includes('honipopu') || sName.includes('sultan hairun') || sName.includes('anthony rebok') || sName.includes('slamet riyadi')) {
      return { district: 'Sirimau', subDistrict: 'Kelurahan Honipopu' };
    }
    if (sName.includes('batu meja')) {
      return { district: 'Sirimau', subDistrict: 'Kelurahan Batu Meja' };
    }
    if (sName.includes('batu gajah')) {
      return { district: 'Sirimau', subDistrict: 'Kelurahan Batu Gajah' };
    }
    if (sName.includes('ahusen')) {
      return { district: 'Sirimau', subDistrict: 'Kelurahan Ahusen' };
    }
    if (sName.includes('rijali')) {
      return { district: 'Sirimau', subDistrict: 'Kelurahan Rijali' };
    }
    if (sName.includes('karang panjang')) {
      return { district: 'Sirimau', subDistrict: 'Kelurahan Karang Panjang' };
    }
    if (sName.includes('waihoka')) {
      return { district: 'Sirimau', subDistrict: 'Kelurahan Waihoka' };
    }
    if (sName.includes('pandan kasturi')) {
      return { district: 'Sirimau', subDistrict: 'Kelurahan Pandan Kasturi' };
    }
    if (sName.includes('batu merah') || sName.includes('sudirman')) {
      return { district: 'Sirimau', subDistrict: 'Negeri Batu Merah' };
    }
    if (sName.includes('galala')) {
      return { district: 'Sirimau', subDistrict: 'Desa Galala' };
    }
    if (sName.includes('soya')) {
      return { district: 'Sirimau', subDistrict: 'Negeri Soya' };
    }
    if (sName.includes('hative kecil')) {
      return { district: 'Sirimau', subDistrict: 'Negeri Hative Kecil' };
    }

    // Nusaniwe
    if (sName.includes('benteng')) {
      return { district: 'Nusaniwe', subDistrict: 'Kelurahan Benteng' };
    }
    if (sName.includes('kudamati')) {
      return { district: 'Nusaniwe', subDistrict: 'Kelurahan Kudamati' };
    }
    if (sName.includes('mangga dua')) {
      return { district: 'Nusaniwe', subDistrict: 'Kelurahan Mangga Dua' };
    }
    if (sName.includes('wainitu')) {
      return { district: 'Nusaniwe', subDistrict: 'Kelurahan Wainitu' };
    }
    if (sName.includes('waihaong')) {
      return { district: 'Nusaniwe', subDistrict: 'Kelurahan Waihaong' };
    }
    if (sName.includes('silale')) {
      return { district: 'Nusaniwe', subDistrict: 'Kelurahan Silale' };
    }
    if (sName.includes('urimessing')) {
      return { district: 'Nusaniwe', subDistrict: 'Kelurahan Urimessing' };
    }
    if (sName.includes('latuhalat')) {
      return { district: 'Nusaniwe', subDistrict: 'Negeri Latuhalat' };
    }
    if (sName.includes('amahusu')) {
      return { district: 'Nusaniwe', subDistrict: 'Negeri Amahusu' };
    }
    if (sName.includes('seilale')) {
      return { district: 'Nusaniwe', subDistrict: 'Negeri Seilale' };
    }

    // Baguala
    if (sName.includes('passo')) {
      return { district: 'Baguala', subDistrict: 'Negeri Passo' };
    }
    if (sName.includes('lateri')) {
      return { district: 'Baguala', subDistrict: 'Kelurahan Lateri' };
    }
    if (sName.includes('halong')) {
      return { district: 'Baguala', subDistrict: 'Negeri Halong' };
    }
    if (sName.includes('waiheru')) {
      return { district: 'Baguala', subDistrict: 'Desa Waiheru' };
    }
    if (sName.includes('nania')) {
      return { district: 'Baguala', subDistrict: 'Desa Nania' };
    }
    if (sName.includes('latta')) {
      return { district: 'Baguala', subDistrict: 'Desa Latta' };
    }
    if (sName.includes('negeri lama')) {
      return { district: 'Baguala', subDistrict: 'Desa Negeri Lama' };
    }

    // Teluk Ambon
    if (sName.includes('poka')) {
      return { district: 'Teluk Ambon', subDistrict: 'Desa Poka' };
    }
    if (sName.includes('rumah tiga') || sName.includes('rumahtiga')) {
      return { district: 'Teluk Ambon', subDistrict: 'Desa Rumah Tiga' };
    }
    if (sName.includes('wayame')) {
      return { district: 'Teluk Ambon', subDistrict: 'Desa Wayame' };
    }
    if (sName.includes('hunuth') || sName.includes('durian patah')) {
      return { district: 'Teluk Ambon', subDistrict: 'Desa Hunuth / Durian Patah' };
    }
    if (sName.includes('laha') || sName.includes('bandara')) {
      return { district: 'Teluk Ambon', subDistrict: 'Negeri Laha' };
    }
    if (sName.includes('tawiri')) {
      return { district: 'Teluk Ambon', subDistrict: 'Negeri Tawiri' };
    }
    if (sName.includes('hative besar')) {
      return { district: 'Teluk Ambon', subDistrict: 'Negeri Hative Besar' };
    }
    if (sName.includes('tihu')) {
      return { district: 'Teluk Ambon', subDistrict: 'Kelurahan Tihu' };
    }

    // Leitimur Selatan
    if (sName.includes('hukurila')) {
      return { district: 'Leitimur Selatan', subDistrict: 'Negeri Hukurila' };
    }
    if (sName.includes('rutong')) {
      return { district: 'Leitimur Selatan', subDistrict: 'Negeri Rutong' };
    }
    if (sName.includes('hutumuri')) {
      return { district: 'Leitimur Selatan', subDistrict: 'Negeri Hutumuri' };
    }
    if (sName.includes('leahari')) {
      return { district: 'Leitimur Selatan', subDistrict: 'Negeri Leahari' };
    }
    if (sName.includes('kilang')) {
      return { district: 'Leitimur Selatan', subDistrict: 'Negeri Kilang' };
    }
    if (sName.includes('ema')) {
      return { district: 'Leitimur Selatan', subDistrict: 'Negeri Ema' };
    }
    if (sName.includes('hatalai')) {
      return { district: 'Leitimur Selatan', subDistrict: 'Negeri Hatalai' };
    }
    if (sName.includes('naku')) {
      return { district: 'Leitimur Selatan', subDistrict: 'Negeri Naku' };
    }

    // Spatial Point-in-BBox Classifiers for Kota Ambon
    if (lat <= -3.705 && lng >= 128.180) {
      return { district: 'Leitimur Selatan', subDistrict: 'Negeri Hukurila' };
    }
    if (lat <= -3.690 && lng <= 128.175) {
      return { district: 'Nusaniwe', subDistrict: 'Kelurahan Benteng' };
    }
    if (lat >= -3.655 && lng >= 128.210) {
      return { district: 'Baguala', subDistrict: 'Negeri Passo' };
    }
    if (lat >= -3.670 && lng <= 128.195) {
      return { district: 'Teluk Ambon', subDistrict: 'Desa Poka' };
    }
    return { district: 'Sirimau', subDistrict: 'Kelurahan Honipopu' };
  }

  syncOsrmRoadAndLocation(force = false) {
    if (!this.advPoints || this.advPoints.length === 0) {
      if (force) this.showToast('Klik titik di peta terlebih dahulu untuk mendeteksi data OSRM!', 'warning');
      return;
    }

    const nameInput = document.getElementById('adv-seg-name');
    const districtSelect = document.getElementById('adv-seg-district');
    const subDistrictSelect = document.getElementById('adv-seg-subdistrict');
    const roadName = this.advCurrentRoadName || '';
    const midPt = this.advPoints[Math.floor(this.advPoints.length / 2)];
    const loc = this.classifyAmbonAdminLocation(midPt[0], midPt[1], roadName);

    if (nameInput && (force || !nameInput.value)) {
      if (roadName) {
        nameInput.value = roadName.startsWith('Jalan') || roadName.startsWith('Jl.') ? roadName : `Jl. ${roadName}`;
      } else if (!nameInput.value) {
        nameInput.value = `Ruas ${loc.district} (${loc.subDistrict})`;
      }
    }

    if (districtSelect && (force || !districtSelect.dataset.manual)) {
      districtSelect.value = loc.district;
      this.populateAdvSubDistricts(loc.district, loc.subDistrict);
      if (subDistrictSelect && loc.subDistrict) {
        subDistrictSelect.value = loc.subDistrict;
      }
    }

    const nameBadge = document.getElementById('adv-osrm-name-badge');
    if (nameBadge) {
      nameBadge.textContent = roadName ? `✓ OSRM: ${roadName}` : '⚡ Auto dari OSRM';
      nameBadge.className = 'badge badge-cyan';
    }

    if (force) {
      this.showToast(`Data OSRM disinkronkan: ${roadName || 'Ruas'} (Kec. ${loc.district} - Kel. ${loc.subDistrict})`, 'success');
    }
  }

  setupAdvSearchAndPOI() {
    const searchInput = document.getElementById('adv-map-search-input');
    const clearBtn = document.getElementById('btn-adv-search-clear');
    const locateBtn = document.getElementById('btn-adv-locate-me');
    const autofillGeoBtn = document.getElementById('btn-adv-autofill-geo');
    const autofillNameBtn = document.getElementById('btn-adv-autofill-name');
    const autofillLocBtn = document.getElementById('btn-adv-autofill-loc');
    const districtSelect = document.getElementById('adv-seg-district');
    const subDistrictSelect = document.getElementById('adv-seg-subdistrict');

    // Dynamic Sub-District filter on District change
    if (districtSelect) {
      districtSelect.onchange = (e) => {
        districtSelect.dataset.manual = 'true';
        this.populateAdvSubDistricts(e.target.value);
      };
    }
    if (subDistrictSelect) {
      subDistrictSelect.onchange = () => {
        if (districtSelect) districtSelect.dataset.manual = 'true';
      };
    }

    // POI Quick Jump Chips
    document.querySelectorAll('.adv-poi-chip').forEach(chip => {
      chip.onclick = () => {
        const lat = parseFloat(chip.getAttribute('data-lat'));
        const lng = parseFloat(chip.getAttribute('data-lng'));
        if (!isNaN(lat) && !isNaN(lng) && this.advMiniMap) {
          this.advMiniMap.flyTo([lat, lng], 17, { duration: 1.2 });
          this.showToast(`Peta beralih ke: ${chip.textContent.trim()}`, 'info');
        }
      };
    });

    // Locate Me GPS
    if (locateBtn) {
      locateBtn.onclick = () => {
        if (!navigator.geolocation) {
          this.showToast('Browser tidak mendukung Geolocation GPS', 'warning');
          return;
        }
        locateBtn.innerHTML = '⏳ GPS...';
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            locateBtn.innerHTML = '🎯 GPS Saya';
            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;
            if (this.advMiniMap) {
              this.advMiniMap.flyTo([lat, lng], 18, { duration: 1.2 });
              L.circleMarker([lat, lng], {
                radius: 8,
                fillColor: '#38bdf8',
                color: '#ffffff',
                weight: 2,
                opacity: 1,
                fillOpacity: 0.9
              }).addTo(this.advMarkersLayer).bindPopup("📍 Posisi GPS Anda Saat Ini").openPopup();
              this.showToast('GPS terdeteksi & peta dipusatkan!', 'success');
            }
          },
          (err) => {
            locateBtn.innerHTML = '🎯 GPS Saya';
            this.showToast('Gagal mengakses GPS: ' + err.message, 'warning');
          },
          { enableHighAccuracy: true, timeout: 8000 }
        );
      };
    }

    // Auto-detect triggers
    if (autofillGeoBtn) autofillGeoBtn.onclick = () => this.syncOsrmRoadAndLocation(true);
    if (autofillNameBtn) autofillNameBtn.onclick = () => this.syncOsrmRoadAndLocation(true);
    if (autofillLocBtn) autofillLocBtn.onclick = () => this.syncOsrmRoadAndLocation(true);

    // Search bar with debounce
    let debounceTimer = null;
    if (searchInput) {
      searchInput.oninput = () => {
        if (clearBtn) clearBtn.style.display = searchInput.value ? 'block' : 'none';
        clearTimeout(debounceTimer);
        const q = searchInput.value.trim();
        if (q.length < 3) return;

        debounceTimer = setTimeout(async () => {
          try {
            const resp = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q + ', Ambon, Maluku')}&viewbox=128.05,-3.78,128.32,-3.60&bounded=1&limit=1`);
            if (resp.ok) {
              const results = await resp.json();
              if (results && results.length > 0) {
                const item = results[0];
                const lat = parseFloat(item.lat);
                const lng = parseFloat(item.lon);
                if (this.advMiniMap) {
                  this.advMiniMap.flyTo([lat, lng], 17, { duration: 1.2 });
                  this.showToast(`Lokasi ditemukan: ${item.display_name.split(',')[0]}`, 'success');
                }
              }
            }
          } catch (e) {
            // fallback
          }
        }, 600);
      };
    }

    if (clearBtn) {
      clearBtn.onclick = () => {
        if (searchInput) searchInput.value = '';
        clearBtn.style.display = 'none';
      };
    }
  }

  setupAdvSegmentModalEvents() {
    const btnSatellite = document.getElementById('btn-adv-map-satellite');
    const btnUndo = document.getElementById('btn-adv-map-undo');
    const btnClear = document.getElementById('btn-adv-map-clear');
    const districtSelect = document.getElementById('adv-seg-district');

    if (btnSatellite) btnSatellite.addEventListener('click', () => this.toggleAdvSatelliteView());
    if (btnUndo) btnUndo.addEventListener('click', () => this.undoAdvPoint());
    if (btnClear) btnClear.addEventListener('click', () => this.clearAdvMiniMap());

    if (districtSelect) {
      districtSelect.addEventListener('change', () => {
        this.populateAdvSubDistricts(districtSelect.value);
      });
    }

    this.setupAdvSearchAndPOI();
  }

  initAdvMiniMap() {
    const container = document.getElementById('adv-segment-mini-map');
    if (!container) return;

    if (!this.advMiniMap && typeof L !== 'undefined') {
      this.advMiniMap = L.map('adv-segment-mini-map', {
        center: [-3.6596, 128.1890],
        zoom: 17,
        zoomControl: true,
        attributionControl: false
      });

      // 1. Offline-First Basemap Suite (ESRI Satelit & OSM)
      const basemaps = createBasemapPair();
      this.advBaseSatellite = basemaps.satellite;
      this.advBaseOsm = basemaps.osm;

      this.advBaseSatellite.addTo(this.advMiniMap).setOpacity(1);
      this.advCurrentBasemap = 'satellite';

      this.advPolylineLayer = L.layerGroup().addTo(this.advMiniMap);
      this.advMarkersLayer = L.layerGroup().addTo(this.advMiniMap);

      this.advMiniMap.on('click', (e) => this.handleAdvMiniMapClick(e));
      this.advMiniMap.on('mousemove', (e) => {
        const coordsEl = document.getElementById('adv-hud-coords');
        if (coordsEl) {
          coordsEl.textContent = `Lat: ${e.latlng.lat.toFixed(5)} | Lng: ${e.latlng.lng.toFixed(5)}`;
        }
      });
    }

    // Invalidate size staggered sequence
    if (this.advMiniMap) {
      [50, 150, 300, 600].forEach(d => {
        setTimeout(() => {
          if (this.advMiniMap) this.advMiniMap.invalidateSize();
        }, d);
      });
    }

    // Dynamic observers to prevent map from getting cut off on scroll or resize
    if (window.ResizeObserver && container && !this._advResizeObserver) {
      this._advResizeObserver = new ResizeObserver(() => {
        if (this.advMiniMap) this.advMiniMap.invalidateSize();
      });
      this._advResizeObserver.observe(container);
    }

    const splitBody = document.querySelector('.advance-segment-split-body');
    if (splitBody && !this._advScrollBound) {
      this._advScrollBound = true;
      let scrollTimer = null;
      splitBody.addEventListener('scroll', () => {
        if (scrollTimer) clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => {
          if (this.advMiniMap) this.advMiniMap.invalidateSize();
        }, 80);
      }, { passive: true });
    }

    if ('IntersectionObserver' in window && container && !this._advMapObserver) {
      this._advMapObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting && this.advMiniMap) {
            this.advMiniMap.invalidateSize();
          }
        });
      }, { threshold: [0.1, 0.5, 1.0] });
      this._advMapObserver.observe(container);
    }
  }

  toggleAdvSatelliteView() {
    if (!this.advMiniMap || !this.advBaseSatellite || !this.advBaseOsm) return;

    const btn = document.getElementById('btn-adv-map-satellite');

    if (this.advCurrentBasemap === 'satellite') {
      // Transition: Satellite -> OSM
      if (!this.advMiniMap.hasLayer(this.advBaseOsm)) {
        this.advBaseOsm.addTo(this.advMiniMap);
      }
      this.advBaseSatellite.setOpacity(0);
      this.advBaseOsm.setOpacity(1);
      this.advBaseOsm.bringToBack();
      this.advCurrentBasemap = 'osm';
      if (btn) {
        btn.innerHTML = '🛰️ Satelit';
        btn.classList.remove('active');
      }
      this.showToast('Mode Tampilan OpenStreetMap Aktif', 'info');
    } else {
      // Transition: OSM -> Satellite
      if (this.advMiniMap.hasLayer(this.advBaseOsm)) {
        this.advBaseOsm.setOpacity(0);
      }
      this.advBaseSatellite.setOpacity(1);
      this.advBaseSatellite.bringToBack();
      this.advCurrentBasemap = 'satellite';
      if (btn) {
        btn.innerHTML = '🗺️ OSM';
        btn.classList.add('active');
      }
      this.showToast('Mode Tampilan Satelit Esri Aktif', 'info');
    }
  }

  parseSegmentSpatialData(seg) {
    if (!seg) return { coordinates: [], waypoints: [], waypointNodes: [], distanceMeter: 0 };

    const normalizeLatLng = (pt) => {
      if (!pt) return null;
      let lat = null, lng = null;
      if (Array.isArray(pt)) {
        if (pt.length >= 2) {
          const v0 = Number(pt[0]);
          const v1 = Number(pt[1]);
          if (isNaN(v0) || isNaN(v1)) return null;
          // Detect GeoJSON [lng, lat] vs Leaflet [lat, lng]
          // In Maluku/Ambon, lng ~ 128, lat ~ -3.7. Globally |lat| <= 90.
          if (Math.abs(v0) > 90 || (v0 > 50 && Math.abs(v1) < 30)) {
            lat = v1;
            lng = v0;
          } else {
            lat = v0;
            lng = v1;
          }
        }
      } else if (typeof pt === 'object') {
        lat = Number(pt.lat ?? pt.latitude ?? pt.y);
        lng = Number(pt.lng ?? pt.lon ?? pt.longitude ?? pt.x);
      }
      if (lat !== null && lng !== null && !isNaN(lat) && !isNaN(lng)) {
        return [Number(lat.toFixed(6)), Number(lng.toFixed(6))];
      }
      return null;
    };

    const tryParseJson = (val) => {
      if (typeof val === 'string') {
        try { return JSON.parse(val); } catch (e) { return null; }
      }
      return val;
    };

    // 1. Extract raw coordinates
    let rawCoords = tryParseJson(seg.coordinates);
    if (!rawCoords || !Array.isArray(rawCoords) || rawCoords.length === 0) {
      const geo = tryParseJson(seg.geojson);
      if (geo) {
        if (geo.geometry && Array.isArray(geo.geometry.coordinates)) {
          rawCoords = geo.geometry.coordinates;
        } else if (Array.isArray(geo.coordinates)) {
          rawCoords = geo.coordinates;
        } else if (Array.isArray(geo.features) && geo.features[0]?.geometry?.coordinates) {
          rawCoords = geo.features[0].geometry.coordinates;
        }
      }
    }
    if ((!rawCoords || !Array.isArray(rawCoords) || rawCoords.length === 0) && seg.geometry) {
      const geom = tryParseJson(seg.geometry);
      if (geom && Array.isArray(geom.coordinates)) {
        rawCoords = geom.coordinates;
      }
    }

    // Flatten in case of MultiLineString or nested array
    if (Array.isArray(rawCoords) && rawCoords.length > 0 && Array.isArray(rawCoords[0]) && Array.isArray(rawCoords[0][0])) {
      rawCoords = rawCoords.flat();
    }

    // 2. Extract waypoints / waypointNodes
    let rawWaypoints = tryParseJson(seg.waypoints);
    let rawWaypointNodes = tryParseJson(seg.waypointNodes);

    // Normalize coordinates: array of [lat, lng]
    const coordinates = (Array.isArray(rawCoords) ? rawCoords : [])
      .map(normalizeLatLng)
      .filter(Boolean);

    // Normalize waypoints: array of [lat, lng]
    let waypoints = [];
    if (Array.isArray(rawWaypointNodes) && rawWaypointNodes.length > 0) {
      waypoints = rawWaypointNodes.map(normalizeLatLng).filter(Boolean);
    } else if (Array.isArray(rawWaypoints) && rawWaypoints.length > 0) {
      waypoints = rawWaypoints.map(normalizeLatLng).filter(Boolean);
    } else if (coordinates.length >= 2) {
      waypoints = [coordinates[0], coordinates[coordinates.length - 1]];
    } else if (coordinates.length === 1) {
      waypoints = [coordinates[0]];
    }

    // Waypoint nodes structured
    let waypointNodes = [];
    if (Array.isArray(rawWaypointNodes) && rawWaypointNodes.length > 0) {
      waypointNodes = rawWaypointNodes;
    } else {
      const distTotal = Number(seg.lengthMeter) || 0;
      waypointNodes = waypoints.map((pt, idx) => ({
        no: idx + 1,
        lat: pt[0],
        lng: pt[1],
        label: idx === 0 ? 'Titik Awal (STA 0+000)' : (idx === waypoints.length - 1 ? `Titik Akhir (${Math.round(distTotal)}m)` : `Titik ${idx + 1}`),
        isStart: idx === 0,
        isEnd: idx === waypoints.length - 1
      }));
    }

    // Calculate or fallback distance
    let distanceMeter = Number(seg.lengthMeter) || 0;
    if (distanceMeter <= 0 && coordinates.length >= 2) {
      let dist = 0;
      for (let i = 0; i < coordinates.length - 1; i++) {
        const [lat1, lng1] = coordinates[i];
        const [lat2, lng2] = coordinates[i + 1];
        const R = 6371000;
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLng = (lng2 - lng1) * Math.PI / 180;
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                  Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                  Math.sin(dLng / 2) * Math.sin(dLng / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        dist += R * c;
      }
      distanceMeter = Math.round(dist);
    }

    return {
      coordinates,
      waypoints,
      waypointNodes,
      distanceMeter
    };
  }

  openEditSegmentModal(seg, teams = []) {
    if (!seg) return;

    // 1. Set Modal Title, Badges & Action Button for Edit Mode
    const titleEl = document.getElementById('adv-modal-title');
    const subtitleEl = document.getElementById('adv-modal-subtitle');
    const iconEl = document.getElementById('adv-modal-icon');
    const submitBtn = document.getElementById('btn-submit-adv-segment');
    const hiddenId = document.getElementById('adv-seg-id');
    const idBadge = document.getElementById('adv-modal-id-badge');
    const statusBadge = document.getElementById('adv-modal-status-badge');

    if (titleEl) titleEl.textContent = 'Edit Data Ruas Jalan';
    if (subtitleEl) subtitleEl.textContent = `Perbarui klasifikasi, alokasi regu, atau koridor spasial ruas ${seg.name || ''}`;
    if (iconEl) iconEl.textContent = '✏️';
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '💾 Simpan';
    }
    if (hiddenId) hiddenId.value = seg.id;

    if (idBadge) {
      idBadge.style.display = 'inline-block';
      idBadge.textContent = seg.id;
    }
    if (statusBadge) {
      statusBadge.style.display = 'inline-block';
      const statusMap = {
        'approved': { text: 'Selesai / Approved', cls: 'badge-emerald' },
        'in_progress': { text: 'Sedang Dikerjakan', cls: 'badge-amber' },
        'waiting_approval': { text: 'Menunggu QA/QC', cls: 'badge-cyan' },
        'pending': { text: 'Belum Ditugaskan', cls: 'badge-neutral' }
      };
      const st = statusMap[seg.status] || { text: seg.status || 'Aktif', cls: 'badge-cyan' };
      statusBadge.textContent = st.text;
      statusBadge.className = `badge ${st.cls}`;
    }

    // 2. Fill Form Fields
    const nameInput = document.getElementById('adv-seg-name');
    if (nameInput) {
      nameInput.value = seg.name || seg.roadName || '';
      nameInput.dataset.manual = 'true';
    }

    const roadType = seg.roadType || 'routine';
    const roadTypeInput = document.getElementById('adv-seg-road-type');
    if (roadTypeInput) roadTypeInput.value = roadType;
    this.selectRoadTypeModal(roadType);

    const districtSelect = document.getElementById('adv-seg-district');
    const targetDistrict = seg.district && ['Sirimau', 'Nusaniwe', 'Baguala', 'Teluk Ambon', 'Leitimur Selatan'].includes(seg.district)
      ? seg.district
      : 'Sirimau';
    if (districtSelect) {
      districtSelect.value = targetDistrict;
      districtSelect.dataset.manual = 'true';
    }
    this.populateAdvSubDistricts(targetDistrict, seg.subDistrict || '');
    const subDistrictSelect = document.getElementById('adv-seg-subdistrict');
    if (subDistrictSelect && seg.subDistrict) {
      subDistrictSelect.value = seg.subDistrict;
    }

    // Activities
    const segActs = Array.isArray(seg.activities) && seg.activities.length > 0 
      ? seg.activities 
      : (typeof seg.category === 'string' ? seg.category.split(',').map(s => s.trim()).filter(Boolean) : [seg.category || 'Potong Rumput']);
    document.querySelectorAll('input[name="adv-activity"]').forEach(cb => {
      cb.checked = segActs.includes(cb.value);
    });

    // Status & Team
    const statusSelect = document.getElementById('adv-seg-status');
    if (statusSelect) statusSelect.value = seg.status || 'in_progress';

    const teamSelect = document.getElementById('adv-seg-team');
    const allTeams = teams.length > 0 ? teams : (window.beremApp?.activeTeams || []);
    if (teamSelect) {
      teamSelect.innerHTML = '<option value="">Belum Ditugaskan</option>' +
        allTeams.map(tm => `<option value="${tm.id}">${tm.name} (${tm.supervisor || 'Mandor'})` + '</option>').join('');
      teamSelect.value = seg.teamId || '';
    }

    const remarksInput = document.getElementById('adv-seg-remarks');
    if (remarksInput) remarksInput.value = seg.remarks || '';

    // Custom Cycle Config
    const cycleCheckbox = document.getElementById('adv-custom-cycle-enable');
    const cycleFields = document.getElementById('adv-custom-cycle-fields');
    const freshInput = document.getElementById('adv-cycle-fresh');
    const totalInput = document.getElementById('adv-cycle-total');
    if (seg.cycleConfig && seg.cycleConfig.isCustom) {
      if (cycleCheckbox) cycleCheckbox.checked = true;
      if (cycleFields) cycleFields.style.display = 'block';
      if (freshInput) freshInput.value = seg.cycleConfig.freshDays || 15;
      if (totalInput) totalInput.value = seg.cycleConfig.cycleDays || 30;
    } else {
      if (cycleCheckbox) cycleCheckbox.checked = false;
      if (cycleFields) cycleFields.style.display = 'none';
      if (freshInput) freshInput.value = 15;
      if (totalInput) totalInput.value = 30;
    }

    // 3. Extract & Normalize Spatial Data
    const spatial = this.parseSegmentSpatialData(seg);
    this.advPoints = spatial.waypoints;
    this.advCalculatedCoordinates = spatial.coordinates.length > 0 ? spatial.coordinates : spatial.waypoints;
    this.advCalculatedDistance = spatial.distanceMeter;

    // Display telemetry right away
    const distKm = (this.advCalculatedDistance / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    this.setText('adv-telemetry-distance', `${this.advCalculatedDistance.toLocaleString('id-ID')} m (${distKm} km)`);
    this.setText('adv-telemetry-points', `${this.advPoints.length || 0} titik terhubung`);
    this.setText('adv-hud-points', `${this.advPoints.length || 0} Titik`);
    this.setText('adv-hud-distance', `${this.advCalculatedDistance.toLocaleString('id-ID')} m (${distKm} km)`);

    const statEl = document.getElementById('adv-telemetry-status');
    if (statEl) {
      if (this.advCalculatedCoordinates.length > 0) {
        statEl.className = 'badge badge-emerald';
        statEl.textContent = '✓ Data Jalur Terbaca';
      } else {
        statEl.className = 'badge badge-yellow';
        statEl.textContent = 'Pilih titik di peta';
      }
    }

    const overlapPill = document.getElementById('adv-hud-overlap-pill');
    if (overlapPill) {
      overlapPill.className = 'badge badge-emerald';
      overlapPill.textContent = '1 Jalur (Tanpa Overlap)';
    }

    // 4. Open Modal & Setup Map
    if (this.advMarkersLayer) this.advMarkersLayer.clearLayers();
    if (this.advPolylineLayer) this.advPolylineLayer.clearLayers();

    this.openModal('modal-new-segment');
    this.initAdvMiniMap();

    // Render spatial route onto map
    const renderSavedRoute = () => {
      if (!this.advMiniMap) return;
      this.advMiniMap.invalidateSize();

      if (this.advCalculatedCoordinates && this.advCalculatedCoordinates.length > 0) {
        if (this.advMarkersLayer && this.advPolylineLayer) {
          this.advMarkersLayer.clearLayers();
          this.advPolylineLayer.clearLayers();

          this.advPoints.forEach((pt, idx) => {
            const isStart = idx === 0;
            const isEnd = idx === this.advPoints.length - 1 && this.advPoints.length > 1;
            const color = isStart ? '#10b981' : (isEnd ? '#38bdf8' : '#f59e0b');

            const pin = L.divIcon({
              className: 'osrm-waypoint-pin-wrapper',
              html: `<div class="waypoint-pin-circle" style="border-color:${color}; color:${color};">${idx + 1}</div>`,
              iconSize: [26, 26],
              iconAnchor: [13, 13]
            });
            L.marker(pt, { icon: pin }).addTo(this.advMarkersLayer);
          });

          // Glow underlay for clear visual path
          L.polyline(this.advCalculatedCoordinates, {
            color: 'rgba(56, 189, 248, 0.4)',
            weight: 12,
            lineCap: 'round',
            lineJoin: 'round'
          }).addTo(this.advPolylineLayer);

          const poly = L.polyline(this.advCalculatedCoordinates, {
            color: '#38bdf8',
            weight: 5,
            opacity: 0.95,
            lineCap: 'round',
            lineJoin: 'round'
          }).addTo(this.advPolylineLayer);

          try {
            const bounds = poly.getBounds();
            if (bounds.isValid()) {
              this.advMiniMap.fitBounds(bounds, { padding: [40, 40], maxZoom: 17 });
            } else if (this.advPoints[0]) {
              this.advMiniMap.setView(this.advPoints[0], 16);
            }
          } catch (err) {
            if (this.advPoints[0]) this.advMiniMap.setView(this.advPoints[0], 16);
          }
        }
      }
    };

    setTimeout(renderSavedRoute, 150);
    setTimeout(renderSavedRoute, 350);
  }

  openAddSegmentModal() {
    // Reset modal title & submit button for Create mode
    const titleEl = document.getElementById('adv-modal-title');
    const subtitleEl = document.getElementById('adv-modal-subtitle');
    const iconEl = document.getElementById('adv-modal-icon');
    const submitBtn = document.getElementById('btn-submit-adv-segment');
    const hiddenId = document.getElementById('adv-seg-id');
    const idBadge = document.getElementById('adv-modal-id-badge');
    const statusBadge = document.getElementById('adv-modal-status-badge');

    if (titleEl) titleEl.textContent = 'Tambah Ruas Jalan Baru';
    if (subtitleEl) subtitleEl.textContent = 'Daftarkan koridor baru dengan kalkulasi rute OSRM dan penandaan titik spasial';
    if (iconEl) iconEl.textContent = '🛣️';
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '💾 Simpan';
    }
    if (hiddenId) hiddenId.value = '';
    if (idBadge) idBadge.style.display = 'none';
    if (statusBadge) statusBadge.style.display = 'none';

    // Populate team select dropdown
    const teamSelect = document.getElementById('adv-seg-team');
    if (teamSelect) {
      const allTeams = window.beremApp?.activeTeams || [];
      teamSelect.innerHTML = '<option value="">Belum Ditugaskan</option>' +
        allTeams.map(tm => `<option value="${tm.id}">${tm.name} (${tm.supervisor || 'Mandor'})` + '</option>').join('');
      teamSelect.value = '';
    }

    const statusSelect = document.getElementById('adv-seg-status');
    if (statusSelect) statusSelect.value = 'in_progress';

    // Reset form fields
    const nameInput = document.getElementById('adv-seg-name');
    const districtSelect = document.getElementById('adv-seg-district');
    const remarksInput = document.getElementById('adv-seg-remarks');
    const searchInput = document.getElementById('adv-map-search-input');
    const clearSearch = document.getElementById('btn-adv-search-clear');

    if (nameInput) {
      nameInput.value = '';
      delete nameInput.dataset.manual;
      nameInput.oninput = () => { nameInput.dataset.manual = 'true'; };
    }
    if (districtSelect) {
      districtSelect.value = 'Sirimau';
      delete districtSelect.dataset.manual;
    }
    this.populateAdvSubDistricts('Sirimau');

    if (remarksInput) remarksInput.value = '';
    if (searchInput) searchInput.value = '';
    if (clearSearch) clearSearch.style.display = 'none';

    this.advCurrentRoadName = '';

    const nameBadge = document.getElementById('adv-osrm-name-badge');
    if (nameBadge) {
      nameBadge.className = 'badge badge-cyan';
      nameBadge.textContent = '⚡ Auto dari OSRM';
    }

    // Reset activities to default (all 3 activities checked)
    document.querySelectorAll('input[name="adv-activity"]').forEach(cb => {
      cb.checked = true;
    });

    // Sync satellite button text with active state
    const btnSatellite = document.getElementById('btn-adv-map-satellite');
    if (btnSatellite) {
      if (this.advCurrentBasemap === 'satellite') {
        btnSatellite.innerHTML = '🗺️ OSM';
        btnSatellite.classList.add('active');
      } else {
        btnSatellite.innerHTML = '🛰️ Satelit';
        btnSatellite.classList.remove('active');
      }
    }

    this.clearAdvMiniMap();
    this.openModal('modal-new-segment');
    this.initAdvMiniMap();
  }

  async handleAdvMiniMapClick(e) {
    const lat = Number(e.latlng.lat.toFixed(6));
    const lng = Number(e.latlng.lng.toFixed(6));

    this.advPoints.push([lat, lng]);
    await this.recalculateAdvLinearRoute();
  }

  async recalculateAdvLinearRoute() {
    if (!this.advMiniMap) return;
    this.advMarkersLayer.clearLayers();
    this.advPolylineLayer.clearLayers();

    // Render Clean Numeric Point Pins (Exact Dead-Center Anchor)
    this.advPoints.forEach((pt, idx) => {
      const isStart = idx === 0;
      const isEnd = idx === this.advPoints.length - 1 && this.advPoints.length > 1;
      const color = isStart ? '#10b981' : (isEnd ? '#38bdf8' : '#f59e0b');

      const pin = L.divIcon({
        className: 'osrm-waypoint-pin-wrapper',
        html: `<div class="waypoint-pin-circle" style="border-color:${color}; color:${color};">${idx + 1}</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      });

      L.marker(pt, { icon: pin }).addTo(this.advMarkersLayer);
    });

    if (this.advPoints.length < 2) {
      this.advCalculatedDistance = 0;
      this.advTraversedDistance = 0;
      this.advOverlapDistance = 0;
      this.advCalculatedCoordinates = this.advPoints;

      this.setText('adv-telemetry-distance', '0 m (0,00 km)');
      this.setText('adv-telemetry-points', `${this.advPoints.length} titik dipilih`);

      // Update Floating Bottom-Left HUD on Map
      this.setText('adv-hud-points', `${this.advPoints.length} Titik`);
      this.setText('adv-hud-distance', '0 m (0,00 km)');

      const overlapPill = document.getElementById('adv-hud-overlap-pill');
      if (overlapPill) {
        overlapPill.className = 'badge badge-emerald';
        overlapPill.textContent = '1 Jalur (Tanpa Overlap)';
      }

      const statEl = document.getElementById('adv-telemetry-status');
      if (statEl) {
        statEl.className = 'badge badge-yellow';
        statEl.textContent = 'Klik minimal 2 titik di peta';
      }
      return;
    }

    const statEl = document.getElementById('adv-telemetry-status');
    if (statEl) {
      statEl.className = 'badge badge-yellow blink';
      statEl.textContent = '⏳ Menghitung OSRM Snap...';
    }

    const result = await osrmService.getSnappedRoute(this.advPoints, 'route');

    if (result && result.coordinates && result.coordinates.length > 0) {
      // 1. Calculate unique physical road corridor distance (deduplicate multiple lines passing the same road segment)
      const distanceAnalysis = this.calculateUniqueRoadDistance(result.coordinates);

      this.advCalculatedDistance = distanceAnalysis.uniqueMeters;
      this.advTraversedDistance = distanceAnalysis.traversedMeters;
      this.advOverlapDistance = distanceAnalysis.overlapMeters;
      this.advCalculatedCoordinates = result.coordinates;

      // 2. Draw glow underlay
      L.polyline(result.coordinates, {
        color: 'rgba(56, 189, 248, 0.4)',
        weight: 12,
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(this.advPolylineLayer);

      // 3. Draw primary road line
      L.polyline(result.coordinates, {
        color: '#38bdf8',
        weight: 5,
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(this.advPolylineLayer);

      const uniqueMFormatted = distanceAnalysis.uniqueMeters.toLocaleString('id-ID');
      const uniqueKmFormatted = (distanceAnalysis.uniqueMeters / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 3 });

      // 4. Extract Road Name and Location from OSRM automatically
      const roadNameFromOsrm = result.primaryRoadName || (result.streetNames && result.streetNames[0]) || '';
      this.advCurrentRoadName = roadNameFromOsrm;
      const midPt = result.coordinates[Math.floor(result.coordinates.length / 2)];
      const loc = this.classifyAmbonAdminLocation(midPt[0], midPt[1], roadNameFromOsrm);

      const nameInput = document.getElementById('adv-seg-name');
      const districtSelect = document.getElementById('adv-seg-district');

      if (nameInput && (!nameInput.dataset.manual || !nameInput.value)) {
        if (roadNameFromOsrm) {
          nameInput.value = roadNameFromOsrm.startsWith('Jalan') || roadNameFromOsrm.startsWith('Jl.') ? roadNameFromOsrm : `Jl. ${roadNameFromOsrm}`;
        }
      }

      if (districtSelect && (!districtSelect.dataset.manual)) {
        districtSelect.value = loc.district;
        this.populateAdvSubDistricts(loc.district, loc.subDistrict);
        const subDistrictSelect = document.getElementById('adv-seg-subdistrict');
        if (subDistrictSelect && loc.subDistrict) {
          subDistrictSelect.value = loc.subDistrict;
        }
      }

      const nameBadge = document.getElementById('adv-osrm-name-badge');
      if (nameBadge) {
        nameBadge.textContent = roadNameFromOsrm ? `✓ OSRM: ${roadNameFromOsrm}` : '⚡ Auto dari OSRM';
        nameBadge.className = 'badge badge-cyan';
      }

      // 5. Update Left Pane Telemetry Card
      this.setText('adv-telemetry-distance', `${uniqueMFormatted} m (${uniqueKmFormatted} km)`);
      this.setText('adv-telemetry-points', `${this.advPoints.length} titik (${result.coordinates.length} simpul jalan)`);

      // 6. Update Floating Bottom-Left HUD on Map
      this.setText('adv-hud-points', `${this.advPoints.length} Titik (${result.coordinates.length} Simpul)`);
      this.setText('adv-hud-distance', `${uniqueMFormatted} m (${uniqueKmFormatted} km)`);

      const overlapPill = document.getElementById('adv-hud-overlap-pill');
      if (overlapPill) {
        if (distanceAnalysis.overlapMeters > 0) {
          overlapPill.className = 'badge badge-amber';
          overlapPill.textContent = `⚠️ 1 Jalur (${distanceAnalysis.overlapMeters.toLocaleString('id-ID')}m overlap diabaikan)`;
        } else {
          overlapPill.className = 'badge badge-emerald';
          overlapPill.textContent = `✨ 1 Jalur (Tanpa Overlap)`;
        }
      }

      if (statEl) {
        statEl.className = 'badge badge-green';
        statEl.textContent = distanceAnalysis.overlapMeters > 0 ? '✓ OSRM (1 Jarak / Overlap Diabaikan)' : '✓ OSRM Road Snapped';
      }
    }
  }

  // Calculate unique physical road corridor distance (deduplicate overlapping/backtracking paths on the same road)
  calculateUniqueRoadDistance(coordinates, spatialToleranceMeters = 8) {
    if (!coordinates || coordinates.length < 2) {
      return {
        traversedMeters: 0,
        uniqueMeters: 0,
        overlapMeters: 0,
        overlapRatio: 0
      };
    }

    const getDist = (lat1, lon1, lat2, lon2) => {
      const R = 6371000;
      const dLat = (lat2 - lat1) * Math.PI / 180;
      const dLon = (lon2 - lon1) * Math.PI / 180;
      const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                Math.sin(dLon / 2) * Math.sin(dLon / 2);
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    let totalTraversed = 0;
    const stepSizeM = 5; // 5 meter micro-sampling for high spatial fidelity
    const spatialGrid = new Map();
    const cellSizeDeg = 0.00018; // ~20m grid bucket

    const getCellKey = (lat, lng) => `${Math.floor(lat / cellSizeDeg)}:${Math.floor(lng / cellSizeDeg)}`;

    let uniqueDistance = 0;
    let globalStepCounter = 0;

    for (let i = 0; i < coordinates.length - 1; i++) {
      const p1 = coordinates[i];
      const p2 = coordinates[i + 1];
      const segDist = getDist(p1[0], p1[1], p2[0], p2[1]);
      totalTraversed += segDist;

      if (segDist === 0) continue;

      const numSteps = Math.max(1, Math.ceil(segDist / stepSizeM));
      const subDist = segDist / numSteps;

      for (let s = 0; s < numSteps; s++) {
        const frac = (s + 0.5) / numSteps;
        const midLat = p1[0] + (p2[0] - p1[0]) * frac;
        const midLng = p1[1] + (p2[1] - p1[1]) * frac;

        const rx = Math.floor(midLat / cellSizeDeg);
        const ry = Math.floor(midLng / cellSizeDeg);

        let isDuplicate = false;

        // Check 3x3 neighboring cells in spatial grid
        for (let dx = -1; dx <= 1 && !isDuplicate; dx++) {
          for (let dy = -1; dy <= 1 && !isDuplicate; dy++) {
            const key = `${rx + dx}:${ry + dy}`;
            const cellSteps = spatialGrid.get(key);
            if (cellSteps) {
              for (let prev of cellSteps) {
                if (globalStepCounter - prev.globalIdx > 3) {
                  const d = getDist(midLat, midLng, prev.lat, prev.lng);
                  if (d <= spatialToleranceMeters) {
                    isDuplicate = true;
                    break;
                  }
                }
              }
            }
          }
        }

        if (!isDuplicate) {
          uniqueDistance += subDist;
          const selfKey = getCellKey(midLat, midLng);
          if (!spatialGrid.has(selfKey)) {
            spatialGrid.set(selfKey, []);
          }
          spatialGrid.get(selfKey).push({
            lat: midLat,
            lng: midLng,
            globalIdx: globalStepCounter
          });
        }

        globalStepCounter++;
      }
    }

    const roundedTraversed = Math.round(totalTraversed);
    const roundedUnique = Math.min(roundedTraversed, Math.round(uniqueDistance));
    const overlapMeters = Math.max(0, roundedTraversed - roundedUnique);
    const overlapRatio = roundedTraversed > 0 ? (overlapMeters / roundedTraversed) : 0;

    return {
      traversedMeters: roundedTraversed,
      uniqueMeters: roundedUnique,
      overlapMeters,
      overlapRatio
    };
  }

  undoAdvPoint() {
    if (this.advPoints.length === 0) return;
    this.advPoints.pop();
    this.recalculateAdvLinearRoute();
  }

  clearAdvMiniMap() {
    this.advPoints = [];
    this.advCalculatedDistance = 0;
    this.advTraversedDistance = 0;
    this.advOverlapDistance = 0;
    this.advCalculatedCoordinates = [];
    this.advCurrentRoadName = '';

    const nameInput = document.getElementById('adv-seg-name');
    const districtSelect = document.getElementById('adv-seg-district');
    if (nameInput) delete nameInput.dataset.manual;
    if (districtSelect) {
      delete districtSelect.dataset.manual;
      districtSelect.value = 'Sirimau';
    }
    this.populateAdvSubDistricts('Sirimau');

    const roadTypeSelect = document.getElementById('adv-seg-road-type');
    if (roadTypeSelect) roadTypeSelect.value = 'routine';
    this.selectRoadTypeModal('routine');

    const nameBadge = document.getElementById('adv-osrm-name-badge');
    if (nameBadge) {
      nameBadge.className = 'badge badge-cyan';
      nameBadge.textContent = '⚡ Auto dari OSRM';
    }

    if (this.advMarkersLayer) this.advMarkersLayer.clearLayers();
    if (this.advPolylineLayer) this.advPolylineLayer.clearLayers();

    this.setText('adv-telemetry-distance', '0 m (0,00 km)');
    this.setText('adv-telemetry-points', '0 titik');

    this.setText('adv-hud-points', '0 Titik');
    this.setText('adv-hud-distance', '0 m (0,00 km)');

    const overlapPill = document.getElementById('adv-hud-overlap-pill');
    if (overlapPill) {
      overlapPill.className = 'badge badge-emerald';
      overlapPill.textContent = '1 Jalur (Tanpa Overlap)';
    }

    const statEl = document.getElementById('adv-telemetry-status');
    if (statEl) {
      statEl.className = 'badge badge-yellow';
      statEl.textContent = 'Menunggu Titik di Peta';
    }
  }

  selectRoadTypeModal(type) {
    const input = document.getElementById('adv-seg-road-type');
    const btnRoutine = document.getElementById('btn-roadtype-routine');
    const btnNonRoutine = document.getElementById('btn-roadtype-non-routine');
    const desc = document.getElementById('adv-seg-road-type-desc');

    const selectedType = (type === 'non_routine') ? 'non_routine' : 'routine';
    if (input) input.value = selectedType;

    if (btnRoutine) btnRoutine.classList.toggle('active', selectedType === 'routine');
    if (btnNonRoutine) btnNonRoutine.classList.toggle('active', selectedType === 'non_routine');

    if (desc) {
      if (selectedType === 'non_routine') {
        desc.style.borderLeftColor = '#a855f7';
        desc.innerHTML = `ℹ️ <strong>Ruas Non-Rutin</strong> selalu terbaca di Peta GIS, dan otomatis muncul di SLD jika ada tugas/SPK aktif.`;
      } else {
        desc.style.borderLeftColor = '#38bdf8';
        desc.innerHTML = `ℹ️ <strong>Ruas Rutin</strong> dipantau siklus penuaan fisiknya selamanya pada Diagram SLD & Dashboard.`;
      }
    }
  }

  handleRoadTypeChange(value) {
    this.selectRoadTypeModal(value);
  }

  // =========================================================================
  // ENTERPRISE SYSTEM SETTINGS & AUDIT WORKSPACE
  // =========================================================================

  openSettingsModal() {
    this.switchView('settings');
  }

  populateSettingsView(settings, segments = [], teams = [], workLogs = []) {
    const s = settings || this.systemSettings || window.beremApp?.activeSettings || {
      degradationCycles: { freshDays: 15, growthDays: 20, warningDays: 25, cycleDays: 30 },
      colors: { fresh: '#10b981', growth: '#eab308', warning: '#f97316', overdue: '#ef4444', hotspot: '#ec4899', customSpatial: '#a855f7' },
      gis: { lineWeight: 6, defaultBasemap: 'satellite', defaultZoom: 12 },
      operational: { dailyProductivityMeter: 100, approvalMode: 'manual' }
    };

    this.systemSettings = s;
    const cycles = s.degradationCycles || s.cycles || {};
    const colors = s.colors || {};
    const gis = s.gis || {};
    const op = s.operational || {};

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el && val !== undefined) el.value = val;
    };

    // Tab 1: Cycles & Colors
    setVal('setting-fresh-days', cycles.freshDays || 15);
    setVal('setting-growth-days', cycles.growthDays || 20);
    setVal('setting-warning-days', cycles.warningDays || 25);
    setVal('setting-cycle-days', cycles.cycleDays || 30);

    setVal('setting-color-fresh', colors.fresh || '#10b981');
    setVal('setting-color-growth', colors.growth || '#eab308');
    setVal('setting-color-warning', colors.warning || '#f97316');
    setVal('setting-color-overdue', colors.overdue || '#ef4444');
    setVal('setting-color-hotspot', colors.hotspot || '#ec4899');
    setVal('setting-color-custom-spatial', colors.customSpatial || '#a855f7');

    // Tab 2: GIS & Map
    setVal('setting-line-weight', gis.lineWeight || 6);
    setVal('setting-default-basemap', gis.defaultBasemap || 'satellite');
    setVal('setting-default-zoom', gis.defaultZoom || 12);

    // Tab 3: Operational
    setVal('setting-productivity-target', op.dailyProductivityMeter || 100);
    setVal('setting-geofence-radius', op.geofenceRadiusMeter || 200);
    setVal('setting-approval-mode', op.approvalMode || 'manual');

    // Tab 4: Storage Health Telemetry
    const segList = segments && segments.length > 0 ? segments : (window.beremApp?.activeSegments || []);
    const teamList = teams && teams.length > 0 ? teams : (window.beremApp?.activeTeams || []);
    const logList = workLogs && workLogs.length > 0 ? workLogs : (window.beremApp?.activeWorkLogs || []);
    const totalDistM = segList.reduce((sum, seg) => sum + (seg.lengthMeter || 0), 0);

    this.setText('health-stat-segments', `${segList.length} Ruas`);
    this.setText('health-stat-distance', `${(totalDistM / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km`);
    this.setText('health-stat-teams', `${teamList.length} Regu`);
    this.setText('health-stat-logs', `${logList.length} Log`);

    // Sync active state on preset buttons
    const curFresh = parseInt(document.getElementById('setting-fresh-days')?.value) || 15;
    const curGrowth = parseInt(document.getElementById('setting-growth-days')?.value) || 20;
    const curWarning = parseInt(document.getElementById('setting-warning-days')?.value) || 25;
    const curCycle = parseInt(document.getElementById('setting-cycle-days')?.value) || 30;

    document.querySelectorAll('.btn-cycles-preset').forEach(btn => {
      const p = btn.getAttribute('data-preset');
      const isMatch = (p === 'standard' && curFresh === 15 && curGrowth === 20 && curWarning === 25 && curCycle === 30) ||
                      (p === 'rainy' && curFresh === 3 && curGrowth === 6 && curWarning === 9 && curCycle === 10) ||
                      (p === 'dry' && curFresh === 7 && curGrowth === 14 && curWarning === 19 && curCycle === 21) ||
                      (p === 'protocol' && curFresh === 2 && curGrowth === 4 && curWarning === 6 && curCycle === 7);
      btn.classList.toggle('active', !!isMatch);
    });

    const curColFresh = (document.getElementById('setting-color-fresh')?.value || '').toLowerCase();
    const curColGrowth = (document.getElementById('setting-color-growth')?.value || '').toLowerCase();
    const curColWarning = (document.getElementById('setting-color-warning')?.value || '').toLowerCase();
    const curColOverdue = (document.getElementById('setting-color-overdue')?.value || '').toLowerCase();

    document.querySelectorAll('.btn-theme-preset').forEach(btn => {
      const t = btn.getAttribute('data-theme');
      const isMatch = (t === 'emerald' && curColFresh === '#10b981' && curColGrowth === '#eab308' && curColWarning === '#f97316' && curColOverdue === '#ef4444') ||
                      (t === 'neon' && curColFresh === '#00f5d4' && curColGrowth === '#fee440' && curColWarning === '#ff006e' && curColOverdue === '#f72585') ||
                      (t === 'contrast' && curColFresh === '#22c55e' && curColGrowth === '#facc15' && curColWarning === '#fb923c' && curColOverdue === '#dc2626');
      btn.classList.toggle('active', !!isMatch);
    });

    this.updateSettingsPreview();

    // Attach real-time input listeners to update preview bar & road simulator live
    ['setting-fresh-days', 'setting-growth-days', 'setting-warning-days', 'setting-cycle-days',
     'setting-color-fresh', 'setting-color-growth', 'setting-color-warning', 'setting-color-overdue',
     'setting-color-hotspot', 'setting-color-custom-spatial', 'setting-line-weight', 'setting-productivity-target',
     'setting-geofence-radius'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.oninput = () => this.updateSettingsPreview();
        el.onchange = () => this.updateSettingsPreview();
      }
    });
  }

  updateSettingsPreview() {
    const freshDays = parseInt(document.getElementById('setting-fresh-days')?.value) || 15;
    const growthDays = parseInt(document.getElementById('setting-growth-days')?.value) || 20;
    const warningDays = parseInt(document.getElementById('setting-warning-days')?.value) || 25;
    const cycleDays = parseInt(document.getElementById('setting-cycle-days')?.value) || 30;

    const colorFresh = document.getElementById('setting-color-fresh')?.value || '#10b981';
    const colorGrowth = document.getElementById('setting-color-growth')?.value || '#eab308';
    const colorWarning = document.getElementById('setting-color-warning')?.value || '#f97316';
    const colorOverdue = document.getElementById('setting-color-overdue')?.value || '#ef4444';
    const colorHotspot = document.getElementById('setting-color-hotspot')?.value || '#ec4899';
    const colorCustom = document.getElementById('setting-color-custom-spatial')?.value || '#a855f7';
    const lineWeight = parseInt(document.getElementById('setting-line-weight')?.value) || 6;
    const targetProd = parseInt(document.getElementById('setting-productivity-target')?.value) || 100;

    // Dot indicators
    const dotFresh = document.getElementById('dot-color-fresh');
    const dotGrowth = document.getElementById('dot-color-growth');
    const dotWarning = document.getElementById('dot-color-warning');
    const dotOverdue = document.getElementById('dot-color-overdue');
    if (dotFresh) dotFresh.style.background = colorFresh;
    if (dotGrowth) dotGrowth.style.background = colorGrowth;
    if (dotWarning) dotWarning.style.background = colorWarning;
    if (dotOverdue) dotOverdue.style.background = colorOverdue;

    // Spectrum Track Slices
    const sliceFresh = document.getElementById('preview-slice-fresh');
    const sliceGrowth = document.getElementById('preview-slice-growth');
    const sliceWarning = document.getElementById('preview-slice-warning');
    const sliceOverdue = document.getElementById('preview-slice-overdue');

    const totalDaysLabel = document.getElementById('settings-preview-total-days');
    if (totalDaysLabel) totalDaysLabel.textContent = `Siklus: ${cycleDays} Hari`;

    const lenFresh = Math.max(1, freshDays);
    const lenGrowth = Math.max(1, growthDays - freshDays);
    const lenWarning = Math.max(1, warningDays - growthDays);
    const lenOverdue = Math.max(1, cycleDays - warningDays);

    if (sliceFresh) {
      sliceFresh.style.flex = lenFresh;
      sliceFresh.style.background = colorFresh;
      sliceFresh.textContent = `0–${freshDays}h`;
    }
    if (sliceGrowth) {
      sliceGrowth.style.flex = lenGrowth;
      sliceGrowth.style.background = colorGrowth;
      sliceGrowth.textContent = `${freshDays + 1}–${growthDays}h`;
    }
    if (sliceWarning) {
      sliceWarning.style.flex = lenWarning;
      sliceWarning.style.background = colorWarning;
      sliceWarning.textContent = `${growthDays + 1}–${warningDays}h`;
    }
    if (sliceOverdue) {
      sliceOverdue.style.flex = lenOverdue;
      sliceOverdue.style.background = colorOverdue;
      sliceOverdue.textContent = `≥${cycleDays}h`;
    }

    const scaleMid = document.getElementById('preview-scale-mid');
    const scaleEnd = document.getElementById('preview-scale-end');
    if (scaleMid) scaleMid.textContent = `Hari ${growthDays}`;
    if (scaleEnd) scaleEnd.textContent = `Hari ≥${cycleDays} (Kritis / Overdue)`;

    // Live Road Polyline Simulator
    const simWeight = Math.max(3, Math.min(14, lineWeight));
    this.setText('simulator-line-weight-lbl', `Ketebalan: ${simWeight}px`);
    this.setText('lbl-color-hotspot', colorHotspot.toUpperCase());
    this.setText('lbl-kpi-target-sim', `${targetProd} meter/hari`);

    const simFresh = document.getElementById('sim-road-fresh');
    const simGrowth = document.getElementById('sim-road-growth');
    const simWarning = document.getElementById('sim-road-warning');
    const simOverdue = document.getElementById('sim-road-overdue');
    const simHotspot = document.getElementById('sim-road-hotspot');
    const simCustom = document.getElementById('sim-road-custom');

    if (simFresh) {
      simFresh.style.height = `${simWeight}px`;
      simFresh.style.background = colorFresh;
      simFresh.style.boxShadow = `0 0 10px ${colorFresh}99`;
    }
    if (simGrowth) {
      simGrowth.style.height = `${simWeight}px`;
      simGrowth.style.background = colorGrowth;
      simGrowth.style.boxShadow = `0 0 10px ${colorGrowth}99`;
    }
    if (simWarning) {
      simWarning.style.height = `${simWeight}px`;
      simWarning.style.background = colorWarning;
      simWarning.style.boxShadow = `0 0 10px ${colorWarning}99`;
    }
    if (simOverdue) {
      simOverdue.style.height = `${simWeight}px`;
      simOverdue.style.background = colorOverdue;
      simOverdue.style.boxShadow = `0 0 10px ${colorOverdue}99`;
    }
    if (simHotspot) {
      simHotspot.style.height = `${simWeight + 2}px`;
      simHotspot.style.background = colorHotspot;
      simHotspot.style.boxShadow = `0 0 14px ${colorHotspot}, 0 0 24px ${colorHotspot}88`;
    }
    if (simCustom) {
      simCustom.style.height = `${simWeight}px`;
      simCustom.style.background = colorCustom;
      simCustom.style.boxShadow = `0 0 10px ${colorCustom}99`;
    }

    // Dynamic Productivity Network Capacity Calculation
    const activeCrews = (window.beremApp?.activeTeams?.length) || 4;
    const dailyTotalM = targetProd * activeCrews;
    const weeklyTotalKm = (dailyTotalM * 5) / 1000;
    this.setText('lbl-sim-daily-total', `${dailyTotalM.toLocaleString('id-ID')} meter per hari`);
    this.setText('lbl-sim-weekly-total', `${weeklyTotalKm.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} km per minggu`);

    // Geofence active chip synchronization
    const curGeo = parseInt(document.getElementById('setting-geofence-radius')?.value) || 200;
    ['100', '200', '300', '500'].forEach(g => {
      const chip = document.getElementById(`chip-geo-${g}`);
      if (chip) chip.classList.toggle('active', curGeo === parseInt(g));
    });

    this.updateRadioCardStates();
  }

  stepSetting(id, delta, min, max, step = 1) {
    const el = document.getElementById(id);
    if (!el) return;
    let val = parseFloat(el.value) || 0;
    const change = (Math.abs(delta) === 1 && step > 1) ? (delta * step) : delta;
    val += change;
    if (min !== undefined && val < min) val = min;
    if (max !== undefined && val > max) val = max;
    el.value = val;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    this.updateSettingsPreview();
  }

  setBasemap(mode) {
    const el = document.getElementById('setting-default-basemap');
    if (el) {
      el.value = mode;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    this.updateRadioCardStates();
  }

  setApprovalMode(mode) {
    const el = document.getElementById('setting-approval-mode');
    if (el) {
      el.value = mode;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    this.updateRadioCardStates();
  }

  setProductivityQuick(val) {
    const el = document.getElementById('setting-productivity-target');
    if (el) {
      el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    ['80', '100', '120', '150'].forEach(p => {
      const chip = document.getElementById(`chip-prod-${p}`);
      if (chip) chip.classList.toggle('active', parseInt(val) === parseInt(p));
    });
    this.updateSettingsPreview();
  }

  setGeofenceQuick(val) {
    const el = document.getElementById('setting-geofence-radius');
    if (el) {
      el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    ['100', '200', '300', '500'].forEach(g => {
      const chip = document.getElementById(`chip-geo-${g}`);
      if (chip) chip.classList.toggle('active', parseInt(val) === parseInt(g));
    });
    this.updateSettingsPreview();
    this.showToast(`Batas toleransi geofence GPS diatur ke: ${val} meter`, 'info');
  }

  showLedgerVerificationModal(result) {
    let modal = document.getElementById('modal-audit-verification');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'modal-audit-verification';
      modal.className = 'modal-backdrop';
      modal.style.cssText = 'position: fixed; inset: 0; width: 100vw; height: 100vh; background: rgba(2, 6, 23, 0.88); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); z-index: 1000100; display: flex; align-items: center; justify-content: center; opacity: 0; visibility: hidden; transition: opacity 0.25s ease, visibility 0.25s ease; padding: 20px;';
      document.body.appendChild(modal);
    }

    const isValid = result?.valid !== false;
    const total = result?.total || 0;
    const tampered = result?.tamperedCount || 0;
    const verified = result?.verifiedCount || (total - tampered);
    const algorithm = result?.algorithm || 'SHA-256 (NIST FIPS 180-4)';
    const verifiedAt = result?.verifiedAt || new Date().toLocaleString('id-ID');

    const statusBadge = isValid
      ? `<span class="badge badge-emerald" style="font-size: 0.8rem; padding: 4px 10px; display: inline-flex; align-items: center; gap: 6px;">
          <span>✅</span>
          <span>100% TERVERIFIKASI &amp; SAH</span>
        </span>`
      : `<span class="badge badge-red" style="font-size: 0.8rem; padding: 4px 10px; display: inline-flex; align-items: center; gap: 6px;">
          <span>⛔</span>
          <span>PERINGATAN: TERDETEKSI ANOMALI HASH</span>
        </span>`;

    modal.innerHTML = `
      <div class="modal-card" style="max-width: 620px; width: 100%; background: linear-gradient(145deg, rgba(15, 23, 42, 0.98), rgba(2, 6, 23, 1)); border: 1.5px solid ${isValid ? 'rgba(16, 185, 129, 0.45)' : 'rgba(239, 68, 68, 0.5)'}; border-radius: 16px; padding: 24px; box-shadow: 0 25px 60px -10px rgba(0, 0, 0, 0.95), 0 0 35px ${isValid ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.3)'}; overflow: hidden; animation: fadeIn 0.2s ease-out; position: relative;">
        <!-- Header -->
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 18px; border-bottom: 1px solid rgba(255, 255, 255, 0.08); padding-bottom: 14px;">
          <div style="display: flex; align-items: center; gap: 12px;">
            <div style="width: 44px; height: 44px; border-radius: 12px; background: ${isValid ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)'}; border: 1px solid ${isValid ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)'}; display: flex; align-items: center; justify-content: center; font-size: 1.5rem; flex-shrink: 0;">
              <span>🛡️</span>
            </div>
            <div>
              <h3 style="margin: 0; font-size: 1.15rem; font-weight: 800; color: #f8fafc; display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                <span>Verifikasi Integritas SHA-256 Ledger</span>
              </h3>
              <div style="font-size: 0.72rem; color: #94a3b8; margin-top: 3px;">Audit Forensik Kriptografis Rantai Blok Jejak Aktivitas</div>
            </div>
          </div>
          <button type="button" id="btn-close-audit-verification" style="background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); border-radius: 8px; color: #94a3b8; font-size: 1rem; cursor: pointer; padding: 6px 10px; line-height: 1; transition: all 0.2s;">✕</button>
        </div>

        <!-- Status Banner -->
        <div style="background: ${isValid ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)'}; border: 1px solid ${isValid ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.25)'}; border-radius: 10px; padding: 12px 16px; margin-bottom: 18px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
          <div>
            <div style="font-size: 0.68rem; color: #94a3b8; text-transform: uppercase; font-weight: 700; letter-spacing: 0.5px; margin-bottom: 2px;">Status Integritas Buku Besar:</div>
            <div>${statusBadge}</div>
          </div>
          <div style="text-align: right;">
            <div style="font-size: 0.68rem; color: #94a3b8; text-transform: uppercase; font-weight: 700; letter-spacing: 0.5px;">Waktu Verifikasi:</div>
            <div class="font-mono text-cyan" style="font-size: 0.76rem; font-weight: 700;">${verifiedAt}</div>
          </div>
        </div>

        <!-- Telemetry Grid -->
        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 18px;">
          <div style="background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(56, 189, 248, 0.2); border-radius: 8px; padding: 10px 12px;">
            <div style="font-size: 0.65rem; color: #94a3b8; font-weight: 600; text-transform: uppercase;">Total Blok Diperiksa</div>
            <div class="font-mono text-cyan" id="ledger-stat-total" style="font-size: 1.1rem; font-weight: 800; margin-top: 2px;">${total} Entri</div>
          </div>
          <div style="background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(16, 185, 129, 0.2); border-radius: 8px; padding: 10px 12px;">
            <div style="font-size: 0.65rem; color: #94a3b8; font-weight: 600; text-transform: uppercase;">Blok Kriptografis Sah</div>
            <div class="font-mono text-green" id="ledger-stat-valid" style="font-size: 1.1rem; font-weight: 800; margin-top: 2px;">${verified} Valid</div>
          </div>
          <div style="background: rgba(15, 23, 42, 0.7); border: 1px solid ${tampered > 0 ? 'rgba(239, 68, 68, 0.3)' : 'rgba(148, 163, 184, 0.2)'}; border-radius: 8px; padding: 10px 12px;">
            <div style="font-size: 0.65rem; color: #94a3b8; font-weight: 600; text-transform: uppercase;">Anomali / Mutasi Ilegal</div>
            <div class="font-mono ${tampered > 0 ? 'text-red' : 'text-slate'}" id="ledger-stat-tampered" style="font-size: 1.1rem; font-weight: 800; margin-top: 2px;">${tampered} Pelanggaran</div>
          </div>
        </div>

        <!-- Cryptographic Specification Box -->
        <div style="background: rgba(6, 11, 24, 0.85); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 8px; padding: 12px 14px; font-size: 0.74rem; color: #cbd5e1; line-height: 1.6; margin-bottom: 20px;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
            <span style="color: #94a3b8;">Algoritma Ringkasan:</span>
            <strong class="font-mono text-white">${algorithm}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
            <span style="color: #94a3b8;">Model Rantai Keamanan:</span>
            <strong class="font-mono text-cyan">Chained Hash Previous-Block Pointer</strong>
          </div>
          <div style="display: flex; justify-content: space-between;">
            <span style="color: #94a3b8;">Sifat Penyimpanan:</span>
            <strong class="font-mono text-emerald">Append-Only Immutable Ledger (WORM)</strong>
          </div>
        </div>

        <!-- Footer Actions -->
        <div style="display: flex; justify-content: flex-end; gap: 10px;">
          <button type="button" id="btn-confirm-audit-verification" style="padding: 10px 22px; border-radius: 8px; background: linear-gradient(135deg, #10b981, #059669); border: none; color: #fff; font-size: 0.82rem; font-weight: 700; cursor: pointer; display: flex; align-items: center; gap: 6px; box-shadow: 0 4px 16px rgba(16, 185, 129, 0.35); transition: all 0.2s;">
            <span>🛡️</span>
            <span>Tutup &amp; Konfirmasi Integritas</span>
          </button>
        </div>
      </div>
    `;

    const closeHandler = () => {
      modal.style.opacity = '0';
      modal.style.visibility = 'hidden';
    };

    modal.querySelector('#btn-close-audit-verification')?.addEventListener('click', closeHandler);
    modal.querySelector('#btn-confirm-audit-verification')?.addEventListener('click', closeHandler);
    modal.onclick = (e) => { if (e.target === modal) closeHandler(); };

    modal.style.visibility = 'visible';
    modal.style.opacity = '1';
  }

  updateRadioCardStates() {
    const basemapVal = document.getElementById('setting-default-basemap')?.value || 'satellite';
    const cardSat = document.getElementById('card-basemap-satellite');
    const cardOsm = document.getElementById('card-basemap-osm');
    if (cardSat) cardSat.classList.toggle('active', basemapVal === 'satellite');
    if (cardOsm) cardOsm.classList.toggle('active', basemapVal === 'osm');

    const apprVal = document.getElementById('setting-approval-mode')?.value || 'manual';
    const cardMan = document.getElementById('card-approval-manual');
    const cardFast = document.getElementById('card-approval-fast_track');
    if (cardMan) cardMan.classList.toggle('active', apprVal === 'manual');
    if (cardFast) cardFast.classList.toggle('active', apprVal === 'fast_track');
  }

  setupSettingsTabs() {
    const tabs = document.querySelectorAll('.btn-settings-nav-item, .btn-settings-tab');
    const panes = document.querySelectorAll('.settings-tab-pane');

    tabs.forEach(tab => {
      tab.onclick = (e) => {
        e.preventDefault();
        const targetId = tab.getAttribute('data-settings-tab');
        tabs.forEach(t => t.classList.remove('active'));
        panes.forEach(p => p.classList.remove('active'));

        tab.classList.add('active');
        const targetPane = document.getElementById(targetId);
        if (targetPane) targetPane.classList.add('active');
      };
    });
  }

  // =========================================================================
  // MODAL: ENTERPRISE TEAM & FLEET EDITOR CRUD HELPERS
  // =========================================================================

  openTeamModal(team = null, segments = [], pengawasList = []) {
    const modal = document.getElementById('modal-team-editor');
    if (!modal) return;

    this.allSegmentsForTeamForm = Array.isArray(segments) ? segments : [];
    this._currentPengawasList = Array.isArray(pengawasList) ? pengawasList : [];

    const titleEl = document.getElementById('modal-team-editor-title');
    const badgeEl = document.getElementById('team-form-mode-badge');
    const idHidden = document.getElementById('team-form-id');
    const idDisplay = document.getElementById('team-form-id-display');
    const nameInput = document.getElementById('team-form-name');
    const specSelect = document.getElementById('team-form-specialization');
    const baseInput = document.getElementById('team-form-base');
    const supInput = document.getElementById('team-form-supervisor');
    const contactInput = document.getElementById('team-form-contact');
    const membersInput = document.getElementById('team-form-members-count');
    const rosterInput = document.getElementById('team-form-roster');
    const vehicleInput = document.getElementById('team-form-vehicle');
    const statusSelect = document.getElementById('team-form-status');
    const equipInput = document.getElementById('team-form-equipment');
    const searchSegInput = document.getElementById('team-form-segment-search');

    if (searchSegInput) searchSegInput.value = '';
    this.clearFormValidationStyles();

    let preselectedSegments = [];
    let initialMembers = [];

    if (team) {
      // EDIT MODE
      if (titleEl) titleEl.textContent = `Edit Profil: ${team.name}`;
      if (badgeEl) {
        badgeEl.textContent = `MODE EDIT [${team.id}]`;
        badgeEl.className = 'badge badge-amber font-mono';
      }
      if (idHidden) idHidden.value = team.id;
      if (idDisplay) idDisplay.textContent = team.id;
      if (nameInput) nameInput.value = team.name || '';
      if (specSelect) specSelect.value = team.specialization || 'Potong Rumput';
      if (baseInput) baseInput.value = team.baseLocation || '';
      // supervisor is now a select — will be populated below
      if (contactInput) contactInput.value = team.contact || '';
      if (vehicleInput) vehicleInput.value = team.vehicle || '';
      if (statusSelect) statusSelect.value = team.status || 'active';
      if (equipInput) equipInput.value = team.equipment || '';

      if (Array.isArray(team.members) && team.members.length > 0) {
        initialMembers = team.members.map(m => typeof m === 'object' ? (m.name || '') : String(m)).filter(Boolean);
      } else if (team.memberRoster) {
        initialMembers = this.parseMemberRosterString(team.memberRoster);
      }

      if (!initialMembers || initialMembers.length === 0) {
        initialMembers = [''];
      }

      if (Array.isArray(team.assignedSegments)) {
        preselectedSegments = team.assignedSegments;
      } else if (team.assignedSegment && team.assignedSegment !== '-') {
        preselectedSegments = team.assignedSegment.split(',').map(s => s.trim()).filter(Boolean);
      }
    } else {
      // CREATE MODE (DEFAULT 0 RUAS / FLOATING POOL & DEFAULT 1 EMPTY MEMBER ROW)
      if (titleEl) titleEl.textContent = 'Tambah Profil Regu Baru';
      if (badgeEl) {
        badgeEl.textContent = 'MODE PENDAFTARAN REGU';
        badgeEl.className = 'badge badge-cyan font-mono';
      }
      if (idHidden) idHidden.value = '';
      if (idDisplay) idDisplay.textContent = 'AUTO-GEN ID';
      if (nameInput) nameInput.value = '';
      if (specSelect) specSelect.value = 'Potong Rumput';
      if (baseInput) baseInput.value = '';
      // supervisor select will be reset in populateSupervisorDropdown below
      if (contactInput) contactInput.value = '';
      if (vehicleInput) vehicleInput.value = 'Truk Engkel Operasional';
      if (statusSelect) statusSelect.value = 'active';
      if (equipInput) equipInput.value = '3x Mesin Potong Rumput, 1x Water Jet, Rambu K3';
      preselectedSegments = []; // Default 0
      
      // Default 1 row only
      initialMembers = [''];
    }

    this.populateTeamFormRoster(initialMembers);
    this.renderTeamFormSegments(this.allSegmentsForTeamForm, preselectedSegments);
    this.updateTeamFormSegmentsBadge();
    this.populateSupervisorDropdown(this._currentPengawasList, team ? (team.supervisorId || team.supervisor || '') : '');

    modal.classList.add('active');
    this.syncBodyModalLock();
  }

  parseMemberRosterString(rosterStr) {
    if (!rosterStr) return [''];
    if (Array.isArray(rosterStr)) {
      return rosterStr.map(m => typeof m === 'object' ? (m.name || '') : String(m)).filter(Boolean);
    }
    if (typeof rosterStr !== 'string') return [''];
    const parts = rosterStr.split(/,|\n/).map(p => p.trim()).filter(Boolean);
    const names = parts.map(p => {
      // Strip "1. ", "2) ", etc. and strip trailing "(Operator ...)"
      const cleaned = p.replace(/^\d+[\.\)]\s*/, '').replace(/\s*\([^)]*\)$/, '').trim();
      return cleaned;
    }).filter(Boolean);
    return names.length > 0 ? names : [''];
  }

  populateTeamFormRoster(names = ['']) {
    const list = document.getElementById('team-form-roster-list');
    if (!list) return;
    list.innerHTML = '';

    if (!names || names.length === 0) {
      names = [''];
    }

    names.forEach(name => {
      this.addTeamFormMemberRow(name, null, false);
    });
  }

  addTeamFormMemberRow(name = '', afterElement = null, autoFocus = false) {
    const list = document.getElementById('team-form-roster-list');
    if (!list) return;

    const row = document.createElement('div');
    row.className = 'team-roster-row';

    const safeName = (name || '').replace(/"/g, '&quot;');

    row.innerHTML = `
      <span class="roster-index-num">1.</span>
      <input type="text" class="search-input-field roster-name-input" placeholder="Ketik nama buruh (Enter untuk baris baru)..." value="${safeName}"
        onkeydown="window.beremUI.handleRosterInputKeydown(event, this)"
        onblur="window.beremUI.handleRosterInputBlur(this)"
        oninput="window.beremUI.updateTeamFormRosterCount()">
      <button type="button" class="btn-card-icon-action btn-del-action" onclick="window.beremUI.removeTeamFormMemberRow(this)" title="Hapus Baris">
        🗑️
      </button>
    `;

    if (afterElement && afterElement.parentNode === list) {
      afterElement.after(row);
    } else {
      list.appendChild(row);
    }

    this.reindexTeamFormMemberRows();

    if (autoFocus) {
      const input = row.querySelector('.roster-name-input');
      if (input) {
        input.focus();
        input.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }

  handleRosterInputBlur(inputEl) {
    const val = (inputEl.value || '').trim();
    const row = inputEl.closest('.team-roster-row');
    const indexSpan = row ? row.querySelector('.roster-index-num') : null;
    const rowNum = indexSpan ? indexSpan.textContent.replace('.', '').trim() : '1';

    if (val.length > 0 && val.length < 3) {
      this.highlightInputElement(inputEl);
      this.showToast(`Peringatan: Nama buruh baris ke-${rowNum} ("${val}") minimal harus 3 karakter atau lebih!`, 'warning');
    } else if (val.length >= 3) {
      inputEl.style.borderColor = 'rgba(56, 189, 248, 0.4)';
      inputEl.style.boxShadow = 'none';
    }
  }

  handleInputBlurValidation(inputEl, fieldType) {
    const val = (inputEl.value || '').trim();
    if (fieldType === 'name') {
      if (val.length > 0 && val.length < 3) {
        this.highlightInputElement(inputEl);
        this.showToast('Peringatan: Nama Regu Operasional minimal harus 3 karakter atau lebih!', 'warning');
      } else if (val.length >= 3) {
        inputEl.style.borderColor = 'rgba(56, 189, 248, 0.4)';
        inputEl.style.boxShadow = 'none';
      }
    } else if (fieldType === 'supervisor') {
      if (val.length > 0 && val.length < 3) {
        this.highlightInputElement(inputEl);
        this.showToast('Peringatan: Nama Mandor / Pengawas minimal harus 3 karakter atau lebih!', 'warning');
      } else if (val.length >= 3) {
        inputEl.style.borderColor = 'rgba(56, 189, 248, 0.4)';
        inputEl.style.boxShadow = 'none';
      }
    } else if (fieldType === 'contact') {
      if (val.length > 0 && val.length < 6) {
        this.highlightInputElement(inputEl);
        this.showToast('Peringatan: Nomor Kontak / WhatsApp minimal 6 digit angka!', 'warning');
      } else if (val.length >= 6) {
        inputEl.style.borderColor = 'rgba(56, 189, 248, 0.4)';
        inputEl.style.boxShadow = 'none';
      }
    }
  }

  handleRosterInputKeydown(event, inputEl) {
    if (event.key === 'Enter') {
      event.preventDefault();
      const val = (inputEl.value || '').trim();
      const currentRow = inputEl.closest('.team-roster-row');
      const indexSpan = currentRow ? currentRow.querySelector('.roster-index-num') : null;
      const rowNum = indexSpan ? indexSpan.textContent.replace('.', '').trim() : '1';

      if (val.length < 3) {
        this.highlightInputElement(inputEl);
        this.showToast(`Peringatan: Nama buruh baris ke-${rowNum} minimal harus 3 karakter atau lebih sebelum menambah baris baru!`, 'warning');
        return; // Segera return jika belum 3 karakter
      }

      this.addTeamFormMemberRow('', currentRow, true);
      return;
    }

    if (event.key === 'Backspace' && inputEl.value === '') {
      const currentRow = inputEl.closest('.team-roster-row');
      const list = document.getElementById('team-form-roster-list');
      if (list && list.querySelectorAll('.team-roster-row').length > 1) {
        event.preventDefault();
        const prevRow = currentRow.previousElementSibling;
        currentRow.remove();
        this.reindexTeamFormMemberRows();
        if (prevRow) {
          const prevInput = prevRow.querySelector('.roster-name-input');
          if (prevInput) {
            prevInput.focus();
            prevInput.setSelectionRange(prevInput.value.length, prevInput.value.length);
          }
        }
        return;
      }
    }

    if (event.key === 'ArrowDown') {
      const nextRow = inputEl.closest('.team-roster-row')?.nextElementSibling;
      if (nextRow) {
        nextRow.querySelector('.roster-name-input')?.focus();
      }
    } else if (event.key === 'ArrowUp') {
      const prevRow = inputEl.closest('.team-roster-row')?.previousElementSibling;
      if (prevRow) {
        prevRow.querySelector('.roster-name-input')?.focus();
      }
    }
  }

  removeTeamFormMemberRow(btn) {
    const row = btn.closest('.team-roster-row');
    if (!row) return;
    const list = document.getElementById('team-form-roster-list');
    if (list && list.querySelectorAll('.team-roster-row').length <= 1) {
      // If only 1 row left, just clear input value instead of removing row completely
      const input = row.querySelector('.roster-name-input');
      if (input) {
        input.value = '';
        input.focus();
      }
      this.updateTeamFormRosterCount();
      return;
    }
    const prevRow = row.previousElementSibling || row.nextElementSibling;
    row.remove();
    this.reindexTeamFormMemberRows();
    if (prevRow) {
      prevRow.querySelector('.roster-name-input')?.focus();
    }
  }

  reindexTeamFormMemberRows() {
    const list = document.getElementById('team-form-roster-list');
    if (!list) return;
    const rows = list.querySelectorAll('.team-roster-row');
    rows.forEach((r, idx) => {
      const idxSpan = r.querySelector('.roster-index-num');
      if (idxSpan) idxSpan.textContent = `${idx + 1}.`;
    });
    this.updateTeamFormRosterCount();
  }

  updateTeamFormRosterCount() {
    const list = document.getElementById('team-form-roster-list');
    const badge = document.getElementById('team-form-roster-count-badge');
    if (!list || !badge) return;

    const rows = list.querySelectorAll('.team-roster-row');
    let filledCount = 0;
    rows.forEach(r => {
      const val = r.querySelector('.roster-name-input')?.value.trim();
      if (val) filledCount++;
    });

    badge.textContent = `${filledCount} Buruh Terdaftar (${rows.length} Baris)`;
    badge.className = filledCount > 0 ? 'badge badge-emerald font-mono' : 'badge badge-amber font-mono';
  }

  getTeamFormMembersData() {
    const list = document.getElementById('team-form-roster-list');
    if (!list) return [];

    const rows = list.querySelectorAll('.team-roster-row');
    const members = [];
    rows.forEach(r => {
      const name = r.querySelector('.roster-name-input')?.value.trim();
      if (name) {
        members.push(name);
      }
    });
    return members;
  }

  validateTeamFormMembers() {
    const list = document.getElementById('team-form-roster-list');
    if (!list) return { valid: false, error: 'Kontainer daftar buruh tidak ditemukan!' };

    const rows = list.querySelectorAll('.team-roster-row');
    if (rows.length === 0) {
      return { valid: false, error: 'Daftar nama buruh / pekerja wajib diisi minimal 1 orang!', inputEl: null };
    }

    const members = [];
    let hasAtLeastOne = false;

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const inputEl = row.querySelector('.roster-name-input');
      const val = inputEl ? inputEl.value.trim() : '';

      if (val.length > 0) {
        if (val.length < 3) {
          return {
            valid: false,
            error: `Nama buruh pada baris ke-${i + 1} ("${val}") minimal harus 3 karakter atau lebih!`,
            inputEl: inputEl
          };
        }
        members.push(val);
        hasAtLeastOne = true;
      }
    }

    if (!hasAtLeastOne || members.length === 0) {
      const firstInput = rows[0]?.querySelector('.roster-name-input');
      return {
        valid: false,
        error: 'Daftar nama buruh wajib diisi minimal 1 orang (minimal 3 karakter)!',
        inputEl: firstInput
      };
    }

    return { valid: true, members: members };
  }

  highlightInputElement(inputEl, errorMsg) {
    if (!inputEl) return;
    inputEl.style.borderColor = '#ef4444';
    inputEl.style.boxShadow = '0 0 12px rgba(239, 68, 68, 0.5)';
    inputEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    inputEl.focus();

    const onInputHandler = () => {
      inputEl.style.borderColor = 'rgba(255, 255, 255, 0.15)';
      inputEl.style.boxShadow = 'none';
      inputEl.removeEventListener('input', onInputHandler);
    };
    inputEl.addEventListener('input', onInputHandler);
  }

  highlightFormError(elementId, errorMsg) {
    const el = document.getElementById(elementId);
    if (!el) return;
    this.highlightInputElement(el, errorMsg);
  }

  clearFormValidationStyles() {
    const inputs = document.querySelectorAll('#modal-team-editor input, #modal-team-editor select');
    inputs.forEach(el => {
      el.style.borderColor = '';
      el.style.boxShadow = '';
    });
  }

  renderTeamFormSegments(segments, preselectedIds = []) {
    const container = document.getElementById('team-form-segments-grid');
    if (!container) return;

    if (!segments || segments.length === 0) {
      container.innerHTML = `
        <div class="team-seg-empty-notice" style="grid-column: 1 / -1; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 260px; color: #94a3b8; font-size: 0.82rem; gap: 8px; text-align: center;">
          <span style="font-size: 2.2rem;">🛣️</span>
          <span style="font-weight: 700; color: #f1f5f9;">Belum Ada Data Ruas Koridor</span>
          <span style="font-size: 0.74rem; color: #64748b;">Silakan sinkronisasi data master ruas jalan di Geodatabase.</span>
        </div>
      `;
      return;
    }

    container.innerHTML = segments.map(seg => {
      const isChecked = preselectedIds.includes(seg.id);
      const roadName = seg.name || seg.roadName || 'Ruas Jalan Tanpa Nama';
      const district = seg.district || seg.subDistrict || 'Kota Ambon';
      const roadType = seg.roadType === 'non_routine' ? 'Non-Rutin' : 'Rutin';
      const lengthKm = seg.lengthKm ? Number(seg.lengthKm) : ((Number(seg.lengthMeter) || 0) / 1000);
      const staStart = seg.staStart || 'STA 0+000';
      const staEnd = seg.staEnd || (lengthKm > 0 ? `STA ${lengthKm.toFixed(2).replace('.', '+')}` : '-');

      return `
        <label class="category-select-card team-seg-select-card ${isChecked ? 'active' : ''}" data-seg-id="${seg.id}">
          <input type="checkbox" name="team-form-seg-cb" value="${seg.id}" ${isChecked ? 'checked' : ''} onchange="window.beremUI.handleTeamFormSegmentChange(this)" style="display: none;">
          <div class="team-seg-card-inner">
            <!-- Card Header: ID Tag + District Badge + Checkbox Indicator -->
            <div class="team-seg-top-row">
              <div class="team-seg-badges-group">
                <span class="team-seg-id font-mono">🛣️ ${seg.id}</span>
                <span class="badge ${roadType === 'Non-Rutin' ? 'badge-amber' : 'badge-cyan'} team-seg-type-badge">${roadType}</span>
                <span class="team-seg-district-pill" title="Kecamatan: ${district}">📍 ${district}</span>
              </div>
              <span class="seg-check-box team-seg-check-box ${isChecked ? 'checked' : ''}">
                ${isChecked ? '✓' : ''}
              </span>
            </div>

            <!-- Card Body: Road Title -->
            <div class="team-seg-title-row">
              <h4 class="team-seg-name" title="${roadName}">${roadName}</h4>
            </div>

            <!-- Card Footer: Metric Badges (STA & Panjang) -->
            <div class="team-seg-footer-row">
              <span class="team-seg-sta-pill" title="Titik Rentang STA">
                🚩 ${staStart} s/d ${staEnd}
              </span>
              <span class="team-seg-len-badge font-mono" title="Panjang Koridor">
                📏 ${lengthKm.toFixed(2)} Km
              </span>
            </div>
          </div>
        </label>
      `;
    }).join('');
  }

  handleTeamFormSegmentChange(checkbox) {
    const card = checkbox.closest('.category-select-card');
    if (card) {
      card.classList.toggle('active', checkbox.checked);
      const box = card.querySelector('.seg-check-box');
      if (box) {
        box.classList.toggle('checked', checkbox.checked);
        box.textContent = checkbox.checked ? '✓' : '';
      }
    }
    this.updateTeamFormSegmentsBadge();
  }

  filterTeamFormSegments(keyword) {
    const kwLower = (keyword || '').trim().toLowerCase();
    const checkboxes = document.querySelectorAll('input[name="team-form-seg-cb"]');
    let visibleCount = 0;
    checkboxes.forEach(cb => {
      const card = cb.closest('.category-select-card');
      if (!card) return;
      const text = card.textContent.toLowerCase();
      const isMatch = !kwLower || text.includes(kwLower);
      card.style.display = isMatch ? 'block' : 'none';
      if (isMatch) visibleCount++;
    });

    let noMatchEl = document.getElementById('team-seg-no-match');
    const container = document.getElementById('team-form-segments-grid');
    if (visibleCount === 0 && kwLower) {
      if (!noMatchEl && container) {
        noMatchEl = document.createElement('div');
        noMatchEl.id = 'team-seg-no-match';
        noMatchEl.style.cssText = 'grid-column: 1 / -1; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 260px; color: #94a3b8; font-size: 0.82rem; gap: 8px; text-align: center;';
        noMatchEl.innerHTML = `
          <span style="font-size: 2rem;">🔍</span>
          <span style="font-weight: 700; color: #f1f5f9;">Ruas Tidak Ditemukan</span>
          <span style="font-size: 0.74rem; color: #64748b;">Tidak ada ruas yang cocok dengan kata kunci "${this.escapeHTML(keyword)}"</span>
        `;
        container.appendChild(noMatchEl);
      }
    } else if (noMatchEl) {
      noMatchEl.remove();
    }
  }

  clearTeamFormSegments() {
    const checkboxes = document.querySelectorAll('input[name="team-form-seg-cb"]');
    checkboxes.forEach(cb => {
      cb.checked = false;
      const card = cb.closest('.category-select-card');
      if (card) {
        card.classList.remove('active');
        const box = card.querySelector('.seg-check-box');
        if (box) {
          box.classList.remove('checked');
          box.textContent = '';
        }
      }
    });
    this.updateTeamFormSegmentsBadge();
  }

  getSelectedTeamFormSegments() {
    const checkboxes = document.querySelectorAll('input[name="team-form-seg-cb"]:checked');
    return Array.from(checkboxes).map(cb => cb.value);
  }

  updateTeamFormSegmentsBadge() {
    const selected = this.getSelectedTeamFormSegments();
    const countBadge = document.getElementById('team-form-segment-count');
    const clearBtn = document.getElementById('btn-team-form-clear-segments');

    if (countBadge) {
      if (selected.length === 0) {
        countBadge.textContent = '0 Ruas (Floating Pool)';
        countBadge.className = 'badge badge-amber font-mono';
      } else {
        countBadge.textContent = `${selected.length} Ruas Terpilih (N:M Sync)`;
        countBadge.className = 'badge badge-emerald font-mono';
      }
    }

    if (clearBtn) {
      clearBtn.style.display = selected.length > 0 ? 'inline-block' : 'none';
    }
  }

  /**
   * Populate supervisor dropdown dari daftar user pengawas aktif
   * @param {Array} pengawasList - list of users with role 'pengawas'
   * @param {string} preselectedValue - supervisorId atau supervisor name untuk preselect
   */
  populateSupervisorDropdown(pengawasList = [], preselectedValue = '') {
    const sel = document.getElementById('team-form-supervisor');
    const hint = document.getElementById('team-form-supervisor-hint');
    if (!sel) return;

    // Bersihkan opsi lama
    sel.innerHTML = '<option value="">— Pilih Pengawas Lapangan —</option>';

    if (!pengawasList || pengawasList.length === 0) {
      // Tidak ada user pengawas terdaftar — tampilkan hint
      if (hint) hint.style.display = 'block';
      const fallbackOpt = document.createElement('option');
      fallbackOpt.value = '';
      fallbackOpt.disabled = true;
      fallbackOpt.textContent = '⚠️ Belum ada Pengawas terdaftar';
      sel.appendChild(fallbackOpt);
      return;
    }

    if (hint) hint.style.display = 'none';

    // Tambah backward compat: jika preselected adalah nama lama (bukan ID) yang tidak cocok di list
    const idsInList = pengawasList.map(u => u.id);
    let legacyOption = null;
    if (preselectedValue && !idsInList.includes(preselectedValue)) {
      // Nilai lama berupa nama bebas — tampilkan sebagai opsi warisan
      legacyOption = document.createElement('option');
      legacyOption.value = preselectedValue;
      legacyOption.dataset.supervisorName = preselectedValue;
      legacyOption.dataset.supervisorPhone = '';
      legacyOption.textContent = `👤 ${preselectedValue} (data lama)`;
      sel.appendChild(legacyOption);
    }

    // Ambil daftar tim yang ada untuk cek kepemimpinan 1 pengawas = 1 regu
    const allTeams = window.beremApp?.activeTeams || [];
    const currentTeamId = document.getElementById('team-form-id')?.value || '';

    // Populate dari daftar pengawas
    pengawasList.forEach(u => {
      const opt = document.createElement('option');
      opt.value = u.id;
      opt.dataset.supervisorName = u.name;
      opt.dataset.supervisorPhone = u.phone || '';
      
      // Cek apakah pengawas ini sudah memimpin regu lain
      const existingTeam = allTeams.find(t => 
        (t.supervisorId === u.id || t.supervisor === u.name) && t.id !== currentTeamId
      );

      if (existingTeam) {
        opt.disabled = true;
        opt.textContent = `⛔ ${u.name} (Sudah memimpin ${existingTeam.name})`;
      } else {
        opt.textContent = `👷 ${u.name}${u.phone && u.phone !== '-' ? '  ·  ' + u.phone : ''}`;
      }

      sel.appendChild(opt);
    });

    // Preselect
    if (preselectedValue) {
      sel.value = preselectedValue;
      // Jika tidak ditemukan, coba cocokkan berdasarkan nama (backward compat)
      if (!sel.value || sel.value === '') {
        const matchByName = pengawasList.find(u => u.name === preselectedValue);
        if (matchByName) sel.value = matchByName.id;
        else if (legacyOption) sel.value = preselectedValue;
      }
    }
  }

  /**
   * Auto-fill nomor kontak saat pengawas dipilih dari dropdown
   */
  onSupervisorSelectChange(selectEl) {
    const opt = selectEl?.options[selectEl?.selectedIndex];
    if (!opt) return;
    const phone = opt.dataset?.supervisorPhone || '';
    const contactInput = document.getElementById('team-form-contact');
    const hint = document.getElementById('team-form-supervisor-hint');

    if (contactInput && phone && phone !== '-' && phone.trim() !== '') {
      contactInput.value = phone;
      // Visual feedback
      contactInput.style.borderColor = 'rgba(16, 185, 129, 0.6)';
      setTimeout(() => { contactInput.style.borderColor = ''; }, 1500);
      if (hint) hint.style.display = 'none';
    } else if (opt.value) {
      if (contactInput && (!contactInput.value || contactInput.value === '-')) {
        contactInput.value = '';
      }
      if (hint) {
        hint.innerHTML = '⚠️ Pengawas ini belum memiliki nomor kontak WhatsApp terdaftar. Anda dapat melengkapinya di <strong>Pengaturan Akun &amp; Hak Akses</strong>.';
        hint.style.display = 'block';
      }
    } else if (hint) {
      hint.style.display = 'none';
    }
  }

  closeTeamModal() {
    const modal = document.getElementById('modal-team-editor');
    if (modal) modal.classList.remove('active');
    this.syncBodyModalLock();
  }

  openFloatingWarningModal() {
    const modal = document.getElementById('modal-team-floating-warning');
    if (modal) modal.classList.add('active');
    this.syncBodyModalLock();
  }

  closeFloatingWarningModal() {
    const modal = document.getElementById('modal-team-floating-warning');
    if (modal) modal.classList.remove('active');
    this.syncBodyModalLock();
  }

  openDeleteTeamModal(team) {
    const modal = document.getElementById('modal-confirm-delete-team');
    if (!modal) return;

    const idEl = document.getElementById('del-team-id');
    const nameEl = document.getElementById('del-team-name');
    const supEl = document.getElementById('del-team-supervisor');
    const confirmBtn = document.getElementById('btn-confirm-delete-team-btn');

    if (idEl) idEl.textContent = team?.id || '-';
    if (nameEl) nameEl.textContent = team?.name || '-';
    if (supEl) supEl.textContent = team?.supervisor || '-';

    if (confirmBtn && team?.id) {
      confirmBtn.onclick = () => window.beremApp.executeDeleteTeam(team.id);
    }

    modal.classList.add('active');
    this.syncBodyModalLock();
  }

  closeDeleteTeamModal() {
    const modal = document.getElementById('modal-confirm-delete-team');
    if (modal) modal.classList.remove('active');
    this.syncBodyModalLock();
  }

  // =========================================================================
  // RBAC & USER MANAGEMENT UI CONTROLLER
  // =========================================================================

  toggleUserDropdown(forceState) {
    const dropdown = document.getElementById('user-profile-dropdown');
    if (!dropdown) return;
    if (typeof forceState === 'boolean') {
      dropdown.style.display = forceState ? 'block' : 'none';
    } else {
      dropdown.style.display = dropdown.style.display === 'none' ? 'block' : 'none';
    }
  }

  updateUserProfileHeader(currentUser) {
    if (!currentUser) return;
    const roleLabels = {
      super_admin: 'Super Admin',
      admin: 'Admin Operasional',
      pengawas: 'Pengawas Lapangan',
      pimpinan: 'Kepala Dinas (Pimpinan)'
    };
    const roleAvatars = {
      super_admin: '👑',
      admin: '🛡️',
      pengawas: '👷',
      pimpinan: '🏛️'
    };

    const roleName = roleLabels[currentUser.role] || currentUser.roleLabel || 'Pengguna';
    const roleAvatar = roleAvatars[currentUser.role] || currentUser.avatar || '👤';

    // Top Header Pill
    const hAvatar = document.getElementById('header-user-avatar');
    const hName = document.getElementById('header-user-name');
    const hRole = document.getElementById('header-user-role');
    if (hAvatar) hAvatar.textContent = roleAvatar;
    if (hName) hName.textContent = currentUser.name ? currentUser.name.split(',')[0].split('(')[0].trim() : currentUser.username;
    if (hRole) {
      hRole.textContent = roleName;
      hRole.className = `user-pill-role badge-role-${currentUser.role}`;
    }

    // Dropdown Details
    const dAvatar = document.getElementById('dropdown-user-avatar');
    const dFullname = document.getElementById('dropdown-user-fullname');
    const dEmail = document.getElementById('dropdown-user-email');
    const dRoleBadge = document.getElementById('dropdown-user-rolebadge');
    if (dAvatar) dAvatar.textContent = roleAvatar;
    if (dFullname) dFullname.textContent = currentUser.name || currentUser.username;
    if (dEmail) dEmail.textContent = currentUser.email || `${currentUser.username}@berem.ambon.go.id`;
    if (dRoleBadge) {
      dRoleBadge.textContent = roleName;
      dRoleBadge.className = `user-dropdown-badge badge-role-${currentUser.role}`;
    }

    // Quick Switcher active states
    ['super_admin', 'admin', 'pengawas', 'pimpinan'].forEach(r => {
      const btn = document.getElementById(`btn-quick-role-${r}`);
      if (btn) btn.classList.toggle('active', currentUser.role === r);
    });
  }

  applyRBACUI(currentUser) {
    if (!currentUser) return;
    const role = currentUser.role || 'pengawas';

    const isSuperAdmin = (role === 'super_admin');
    const isAdmin = (role === 'admin');
    const isPimpinan = (role === 'pimpinan');
    const isPengawas = (role === 'pengawas');

    // 1. Update body class for css level scoping
    document.body.classList.remove('role-super_admin', 'role-admin', 'role-pengawas', 'role-pimpinan');
    document.body.classList.add(`role-${role}`);

    // 2. Executive Read-Only Banner for Pimpinan
    const execBanner = document.getElementById('executive-banner');
    if (execBanner) {
      execBanner.style.display = isPimpinan ? 'block' : 'none';
    }

    // 3. Audit Trail Navigation Access (HANYA SUPER ADMIN!)
    const navAudit = document.getElementById('nav-btn-audit');
    if (navAudit) {
      navAudit.style.display = isSuperAdmin ? 'flex' : 'none';
    }

    // 4. User Management Nav Item & Dropdown Button (HANYA SUPER ADMIN!)
    const navUsers = document.getElementById('nav-tab-users');
    const btnManageUsers = document.getElementById('btn-dropdown-manage-users');
    if (navUsers) navUsers.style.display = isSuperAdmin ? 'flex' : 'none';
    if (btnManageUsers) btnManageUsers.style.display = isSuperAdmin ? 'flex' : 'none';

    // 5. System Settings Navigation & Dropdown (ADMIN & SUPER ADMIN ONLY!)
    const navSettings = document.getElementById('nav-btn-settings');
    const btnTopSettings = document.getElementById('btn-open-settings');
    const btnDropdownSettings = document.getElementById('btn-dropdown-settings');
    if (navSettings) navSettings.style.display = (isSuperAdmin || isAdmin) ? 'flex' : 'none';
    if (btnTopSettings) btnTopSettings.style.display = (isSuperAdmin || isAdmin) ? 'inline-flex' : 'none';
    if (btnDropdownSettings) btnDropdownSettings.style.display = (isSuperAdmin || isAdmin) ? 'flex' : 'none';

    // Governance Section Header (Sembunyikan dari Pimpinan karena semua item di dalamnya tidak dapat diakses)
    const navGovernance = document.getElementById('nav-section-governance');
    if (navGovernance) navGovernance.style.display = (isSuperAdmin || isAdmin) ? 'block' : 'none';

    // 6. Operational & Modification Access Control:
    // PIMPINAN: READ-ONLY MUTLAK (Tidak bisa tambah, edit, hapus, verifikasi QA, ataupun penugasan)
    // ADMIN: Bisa tambah/edit/update segmen, regu, SPK penugasan, verifikasi QA, dan pengaturan. (Tidak bisa user dan log)
    // SUPER ADMIN: Akses penuh ke seluruh fitur dan penghapusan permanen.

    // QA/QC Verification Nav Tab & Workspace (Hanya Admin & Super Admin; Sembunyikan dari Pimpinan & Pengawas)
    const navApproval = document.querySelector('a[data-view-tab="approval"]');
    if (navApproval) navApproval.style.display = (isSuperAdmin || isAdmin) ? 'flex' : 'none';
    const viewApproval = document.getElementById('view-approval');
    if (viewApproval && isPimpinan) viewApproval.style.display = 'none';

    // Tambah Ruas Jalan (Hanya Admin & Super Admin; Sembunyikan dari Pimpinan)
    const btnAddSegGIS = document.getElementById('btn-adv-seg-submit');
    const btnAddSegGeodb = document.querySelector('.btn-geodb-add, .btn-open-new-segment, #btn-open-new-segment');
    if (btnAddSegGIS) btnAddSegGIS.style.display = (isSuperAdmin || isAdmin) ? 'inline-flex' : 'none';
    if (btnAddSegGeodb) btnAddSegGeodb.style.display = (isSuperAdmin || isAdmin) ? 'inline-flex' : 'none';

    // Tambah / Input Log Kerja Lapangan (Sembunyikan dari Pimpinan)
    const btnInputLog = document.querySelector('button[title*="Simulasi Pengiriman Laporan Lapangan Baru"], #btn-input-log, .btn-input-log');
    if (btnInputLog) btnInputLog.style.display = isPimpinan ? 'none' : 'inline-flex';

    // Penugasan SPK & Tim (Sembunyikan dari Pimpinan)
    const btnCreateTask = document.querySelector('.btn-ops-mode-kanban + button, button[title*="SPK"], .btn-create-spk');
    const btnAddTeam = document.querySelector('button[title*="Regu"], .btn-add-team');
    const btnImportGeoJSON = document.getElementById('btn-import-geojson');

    if (btnCreateTask) btnCreateTask.style.display = (isSuperAdmin || isAdmin) ? 'inline-flex' : 'none';
    if (btnAddTeam) btnAddTeam.style.display = (isSuperAdmin || isAdmin) ? 'inline-flex' : 'none';
    if (btnImportGeoJSON) btnImportGeoJSON.style.display = (isSuperAdmin || isAdmin) ? 'inline-flex' : 'none';

    // Geodatabase edit buttons (Admin & Super Admin)
    document.querySelectorAll('.btn-edit-segment, .btn-action-edit, .btn-table-action.btn-edit-action').forEach(btn => {
      btn.style.display = (isSuperAdmin || isAdmin) ? 'inline-flex' : 'none';
    });

    // Geodatabase delete buttons (Khusus Super Admin; Sembunyikan dari Pimpinan & Admin)
    document.querySelectorAll('.btn-delete-segment, .btn-action-delete, .btn-del-action').forEach(btn => {
      btn.style.display = isSuperAdmin ? 'inline-flex' : 'none';
    });

    // Task drawer action buttons
    document.querySelectorAll('.btn-edit-spk, .btn-delete-spk').forEach(btn => {
      btn.style.display = (isSuperAdmin || isAdmin) ? 'inline-flex' : 'none';
    });

    // QA/QC Action buttons (Verifikasi hanya Admin & Super Admin)
    const btnApproveQA = document.getElementById('btn-qa-approve-selected');
    const btnRejectQA = document.getElementById('btn-qa-reject-selected');
    const btnApproveAllQA = document.getElementById('btn-approval-approve-all');
    if (btnApproveQA) btnApproveQA.style.display = (isSuperAdmin || isAdmin) ? 'inline-flex' : 'none';
    if (btnRejectQA) btnRejectQA.style.display = (isSuperAdmin || isAdmin) ? 'inline-flex' : 'none';
    if (btnApproveAllQA) btnApproveAllQA.style.display = (isSuperAdmin || isAdmin) ? 'inline-flex' : 'none';
    document.querySelectorAll('.btn-approve, .btn-reject, .btn-approve-all').forEach(btn => {
      btn.style.display = (isSuperAdmin || isAdmin) ? 'inline-flex' : 'none';
    });

    // Save Settings buttons (Hanya Admin & Super Admin)
    const btnSaveSettings = document.getElementById('form-system-settings-btn-submit');
    const btnSaveSettingsHeader = document.querySelector('button[title="Simpan Seluruh Pengaturan Sistem"]');
    if (btnSaveSettings) btnSaveSettings.style.display = (isSuperAdmin || isAdmin) ? 'inline-flex' : 'none';
    if (btnSaveSettingsHeader) btnSaveSettingsHeader.style.display = (isSuperAdmin || isAdmin) ? 'inline-flex' : 'none';
  }

  renderUsersTable(users = [], pagination = { page: 1, limit: 10 }, filter = { keyword: '', role: 'all' }) {
    const tbody = document.getElementById('users-table-body');
    if (!tbody) return;

    const rawUsers = users || [];

    // KPI Metrics calculation
    const totalCount = rawUsers.length;
    const superAdminCount = rawUsers.filter(u => u.role === 'super_admin').length;
    const adminCount = rawUsers.filter(u => u.role === 'admin').length;
    const pengawasCount = rawUsers.filter(u => u.role === 'pengawas').length;
    const pimpinanCount = rawUsers.filter(u => u.role === 'pimpinan').length;
    const incompletePengawasCount = rawUsers.filter(u => u.role === 'pengawas' && (window.api ? window.api.isProfileIncomplete(u) : false)).length;

    this.setText('users-stat-all', `${totalCount} User`);
    this.setText('users-stat-super_admin', superAdminCount);
    this.setText('users-stat-admin', adminCount);
    this.setText('users-stat-pengawas', incompletePengawasCount > 0 ? `${pengawasCount} (${incompletePengawasCount} ⚠️)` : pengawasCount);
    this.setText('users-stat-pimpinan', pimpinanCount);
    this.setText('badge-users-count', `${totalCount} User`);
    this.setText('users-count-live-badge', `${totalCount} Akun Terdaftar`);

    // Presets Active UI
    ['all', 'super_admin', 'admin', 'pengawas', 'pimpinan'].forEach(p => {
      const el = document.getElementById(`preset-user-${p}`);
      if (el) el.classList.toggle('active', (filter.role || 'all') === p);
    });

    // Filtering
    let filtered = rawUsers;
    if (filter.role && filter.role !== 'all') {
      filtered = filtered.filter(u => u.role === filter.role);
    }
    if (filter.keyword) {
      const kw = filter.keyword.toLowerCase().trim();
      filtered = filtered.filter(u =>
        (u.id || '').toLowerCase().includes(kw) ||
        (u.name || '').toLowerCase().includes(kw) ||
        (u.username || '').toLowerCase().includes(kw) ||
        (u.email || '').toLowerCase().includes(kw) ||
        (u.phone || '').toLowerCase().includes(kw) ||
        (u.department || '').toLowerCase().includes(kw) ||
        (u.roleLabel || '').toLowerCase().includes(kw)
      );
    }

    const clearBtn = document.getElementById('btn-clear-users-search');
    if (clearBtn) clearBtn.style.display = filter.keyword ? 'block' : 'none';

    if (filtered.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" class="text-center text-muted py-12" style="padding: 36px 0;">
            <div style="font-size: 2rem; margin-bottom: 8px;">👤</div>
            <div>Tidak ada akun pengguna yang sesuai dengan kriteria pencarian.</div>
          </td>
        </tr>`;
      const emptyLimit = Number(pagination.pageSize || pagination.limit || 10);
      this.renderPaginationControls('users-pagination', {
        currentPage: 1,
        totalItems: 0,
        pageSize: emptyLimit,
        pageSizeOptions: [10, 25, 50, 100],
        scopeName: 'pengguna',
        scopeKey: 'users'
      });
      return;
    }

    // Pagination
    const page = pagination.page || 1;
    const limit = Number(pagination.pageSize || pagination.limit || 10);
    pagination.pageSize = limit;
    pagination.limit = limit;
    const totalItems = filtered.length;
    const totalPages = Math.ceil(totalItems / limit) || 1;
    const startIndex = (page - 1) * limit;
    const pageUsers = filtered.slice(startIndex, startIndex + limit);

    this.renderPaginationControls('users-pagination', {
      currentPage: page,
      totalPages,
      totalItems,
      pageSize: limit,
      pageSizeOptions: [10, 25, 50, 100],
      scopeName: 'pengguna',
      scopeKey: 'users'
    });

    const roleBadges = {
      super_admin: '<span class="badge badge-role-super_admin">👑 Super Admin</span>',
      admin: '<span class="badge badge-role-admin">🛡️ Admin</span>',
      pengawas: '<span class="badge badge-role-pengawas">👷 Pengawas</span>',
      pimpinan: '<span class="badge badge-role-pimpinan">🏛️ Pimpinan</span>'
    };

    const currentUser = window.beremApp?.currentUser || (window.api ? window.api.getCurrentUser() : null);

    tbody.innerHTML = pageUsers.map(u => {
      const isSelf = !!(currentUser && (
        u.id === currentUser.id ||
        u.username === currentUser.username ||
        (u.email && currentUser.email && u.email.toLowerCase() === currentUser.email.toLowerCase())
      ));
      const isRoot = (u.role === 'super_admin' || u.id === 'USR-001' || u.username === 'superadmin');
      const canDelete = !isSelf && !isRoot;

      const statusBadge = u.status === 'active' || u.status === true
        ? '<span class="badge badge-emerald" style="font-size:0.65rem;">🟢 Aktif</span>'
        : '<span class="badge badge-red" style="font-size:0.65rem;">🔴 Nonaktif</span>';

      let identityBadges = '';
      if (isSelf) {
        identityBadges += '<span class="badge badge-indigo font-mono" style="font-size:0.6rem; padding: 1px 5px; margin-left: 4px;" title="Akun Anda yang sedang aktif digunakan">👤 ANDA</span>';
      }
      if (isRoot) {
        identityBadges += '<span class="badge badge-amber font-mono" style="font-size:0.6rem; padding: 1px 5px; margin-left: 4px;" title="Akun Super Admin Utama (Terkunci Mutlak)">👑 ROOT</span>';
      }

      const safeName = this.escapeHtml(u.name || '');
      const safeUsername = this.escapeHtml(u.username || '');
      const safeEmail = this.escapeHtml(u.email || '-');
      const safePhone = this.escapeHtml(u.phone || '-');
      const safeDept = this.escapeHtml(u.department || 'Bidang Tata Lingkungan DLHP');
      const safeId = this.escapeHtml(u.id || '');
      const safeAvatar = this.escapeHtml(u.avatar || '👤');

      const isPengawas = u.role === 'pengawas';
      const isProfileIncomplete = window.api ? window.api.isProfileIncomplete(u) : false;
      const completenessBadge = isPengawas
        ? (isProfileIncomplete
            ? `<div style="margin-top: 3px;"><span class="badge badge-amber font-mono" style="font-size:0.58rem; cursor:pointer;" onclick="window.beremApp.openUserModal('${safeId}')" title="Data profil pengawas belum lengkap. Klik untuk melengkapi.">⚠️ Belum Lengkap</span></div>`
            : `<div style="margin-top: 3px;"><span class="badge badge-emerald font-mono" style="font-size:0.58rem;" title="Data profil pengawas lengkap">✓ Lengkap</span></div>`)
        : '';

      return `
        <tr>
          <td style="text-align: center;">
            <div class="user-table-avatar-cell">${safeAvatar}</div>
          </td>
          <td>
            <div style="font-weight: 700; color: #fff;">${safeName} ${identityBadges}</div>
            <div class="text-xs text-muted font-mono" style="margin-top: 2px;">ID: ${safeId}</div>
          </td>
          <td>
            <span class="font-mono text-cyan font-bold" style="background: rgba(56, 189, 248, 0.08); padding: 2px 6px; border-radius: 4px;">${safeUsername}</span>
          </td>
          <td>
            ${roleBadges[u.role] || u.roleLabel || u.role}
            ${completenessBadge}
          </td>
          <td>
            <div style="font-size: 0.76rem; color: #e2e8f0;">${safeEmail}</div>
            <div class="text-xs font-mono" style="margin-top: 2px; color: ${(isPengawas && isProfileIncomplete) ? '#fbbf24' : '#94a3b8'};">
              📱 ${safePhone === '-' ? '<span style="color:#f59e0b; font-weight:600;">(Belum diisi)</span>' : safePhone}
            </div>
          </td>
          <td>
            <span style="font-size: 0.74rem; color: #94a3b8;">${safeDept}</span>
          </td>
          <td>${statusBadge}</td>
          <td>
            <span class="font-mono text-xs text-muted">${this.escapeHtml(u.lastLogin || '-')}</span>
          </td>
          <td class="table-actions-cell">
            <div class="table-actions-wrapper">
              ${(u.role === 'super_admin' || isRoot) ? `
              <button type="button" class="btn-table-action btn-view-action btn-detail-action"
                onclick="window.beremApp.viewUserDetail('${safeId}')" title="Lihat Detail Akun Super Admin (${safeName})" aria-label="Lihat Detail">
                <span>👁️</span>
              </button>
              ` : `
              <button type="button" class="btn-table-action btn-edit-action"
                onclick="window.beremApp.openUserModal('${safeId}')" title="Edit Profil Pengguna (${safeName})" aria-label="Edit Profil">
                <span>✏️</span>
              </button>
              <button type="button" class="btn-table-action btn-view-action"
                onclick="window.beremApp.resetUserPasswordPrompt('${safeId}')" title="Reset Password ke Bawaan (berem2026)" aria-label="Reset Password">
                <span>🔑</span>
              </button>
              <button type="button" class="btn-table-action btn-del-action"
                onclick="window.beremApp.deleteUserPrompt('${safeId}')" title="Hapus Pengguna (${safeName})" aria-label="Hapus Pengguna">
                <span>🗑️</span>
              </button>
              `}
            </div>
          </td>
        </tr>`;
    }).join('');
  }

  openUserModal(userId = null) {
    const modal = document.getElementById('modal-user-form');
    if (!modal) return;

    // Pastikan opsi Super Admin tidak tersedia pada form tambah atau edit
    const superAdminRadioCard = document.getElementById('role-label-super_admin');
    if (superAdminRadioCard) superAdminRadioCard.style.setProperty('display', 'none', 'important');
    const superAdminRadioInput = document.querySelector('input[name="user-role-select"][value="super_admin"]');
    if (superAdminRadioInput) superAdminRadioInput.disabled = true;

    const title = document.getElementById('modal-user-title');
    const formId = document.getElementById('user-form-id');
    const formName = document.getElementById('user-form-name');
    const formUsername = document.getElementById('user-form-username');
    const formEmail = document.getElementById('user-form-email');
    const formPhone = document.getElementById('user-form-phone');
    const formPassword = document.getElementById('user-form-password');
    const formDepartment = document.getElementById('user-form-department');
    const formStatus = document.getElementById('user-form-status');
    const pwdHint = document.getElementById('user-form-pwd-hint');

    // Reset password field type & toggle icon
    if (formPassword) {
      formPassword.type = 'password';
      const pwdToggle = document.querySelector('.btn-toggle-pwd');
      if (pwdToggle) pwdToggle.textContent = '👁️';
    }

    const roleRadios = document.querySelectorAll('input[name="user-role-select"]');

    if (userId && window.beremApp?.activeUsers) {
      const user = window.beremApp.activeUsers.find(u => u.id === userId);
      if (user) {
        // Akun Super Admin tidak bisa diedit via CRUD; langsung tampilkan detail modal
        if (user.role === 'super_admin') {
          this.viewUserDetail(userId);
          return;
        }

        if (title) title.innerHTML = `Edit Akun: ${this.escapeHtml(user.name)}`;
        if (formId) formId.value = user.id;
        if (formName) formName.value = user.name || '';
        if (formUsername) {
          formUsername.value = user.username || '';
          formUsername.readOnly = false;
        }
        if (formEmail) formEmail.value = user.email || '';
        if (formPhone) formPhone.value = user.phone || '';
        if (formPassword) formPassword.value = '';
        if (pwdHint) pwdHint.textContent = '(Kosongkan jika tidak ingin mengubah)';
        if (formDepartment) formDepartment.value = user.department || '';
        if (formStatus) {
          formStatus.checked = (user.status === 'active' || user.status === true);
          formStatus.disabled = false;
        }

        // Buka pilihan role untuk non-superadmin (admin, pengawas, pimpinan)
        roleRadios.forEach(r => {
          if (r.value !== 'super_admin') r.disabled = false;
        });

        const statusBadge = document.getElementById('adv-status-badge');
        const headerIcon = document.getElementById('adv-modal-header-icon');
        if (headerIcon) headerIcon.textContent = '✏️';
        if (statusBadge && formStatus) {
          statusBadge.textContent = formStatus.checked ? 'AKTIF' : 'NONAKTIF';
          statusBadge.classList.toggle('inactive', !formStatus.checked);
        }
        this.updateRoleCardSelection(user.role || 'pengawas');
        modal.style.display = 'flex';
        return;
      }
    }

    // New User mode — opsi Super Admin tetap tidak tersedia
    roleRadios.forEach(r => {
      if (r.value !== 'super_admin') r.disabled = false;
    });
    if (formStatus) formStatus.disabled = false;

    if (title) title.textContent = 'Tambah Akun Pengguna Baru';
    if (formId) formId.value = '';
    if (formName) formName.value = '';
    if (formUsername) {
      formUsername.value = '';
      formUsername.readOnly = false;
    }
    if (formEmail) formEmail.value = '';
    if (formPhone) formPhone.value = '';
    if (formPassword) formPassword.value = '';
    if (pwdHint) pwdHint.textContent = '(Min. 6 karakter)';
    if (formDepartment) formDepartment.value = '';
    if (formStatus) formStatus.checked = true;

    const statusBadge = document.getElementById('adv-status-badge');
    const headerIcon = document.getElementById('adv-modal-header-icon');
    if (headerIcon) headerIcon.textContent = '👤';
    if (statusBadge) { statusBadge.textContent = 'AKTIF'; statusBadge.classList.remove('inactive'); }
    this.updateRoleCardSelection('pengawas');
    modal.style.display = 'flex';

    // Anti-autofill guard: cegah browser menempelkan kredensial Super Admin yang tersimpan
    setTimeout(() => {
      if (!document.getElementById('user-form-id')?.value) {
        const uEmail = document.getElementById('user-form-email');
        const uPass = document.getElementById('user-form-password');
        const uUser = document.getElementById('user-form-username');
        const currentU = window.beremApp?.currentUser || window.api?.getCurrentUser();
        if (uEmail && currentU && uEmail.value === currentU.email) {
          uEmail.value = '';
        }
        if (uUser && currentU && uUser.value === currentU.username) {
          uUser.value = '';
        }
        if (uPass && (!uUser || !uUser.value)) {
          uPass.value = '';
        }
      }
    }, 60);
  }

  closeUserModal() {
    const modal = document.getElementById('modal-user-form');
    if (modal) modal.style.display = 'none';
  }

  viewUserDetail(userId) {
    const modal = document.getElementById('modal-user-detail');
    if (!modal) return;
    const user = window.beremApp?.activeUsers?.find(u => u.id === userId);
    if (!user) return;

    const roleBadges = {
      super_admin: '<span class="badge badge-role-super_admin">👑 Super Admin</span>',
      admin: '<span class="badge badge-role-admin">🛡️ Admin</span>',
      pengawas: '<span class="badge badge-role-pengawas">👷 Pengawas</span>',
      pimpinan: '<span class="badge badge-role-pimpinan">🏛️ Pimpinan</span>'
    };

    const isSuperAdmin = user.role === 'super_admin';

    const iconEl = document.getElementById('user-detail-icon');
    const tierEl = document.getElementById('user-detail-badge-tier');
    const titleEl = document.getElementById('user-detail-title');
    const avatarEl = document.getElementById('user-detail-avatar-large');
    const nameEl = document.getElementById('user-detail-name');
    const usernameEl = document.getElementById('user-detail-username');
    const idEl = document.getElementById('user-detail-id');
    const rolePillEl = document.getElementById('user-detail-role-pill');
    const emailEl = document.getElementById('user-detail-email');
    const phoneEl = document.getElementById('user-detail-phone');
    const deptEl = document.getElementById('user-detail-dept');
    const statusEl = document.getElementById('user-detail-status');
    const createdEl = document.getElementById('user-detail-created');
    const lastLoginEl = document.getElementById('user-detail-last-login');
    const bannerEl = document.getElementById('user-detail-security-banner');

    if (iconEl) iconEl.textContent = user.avatar || (isSuperAdmin ? '👑' : '👤');
    if (tierEl) tierEl.textContent = isSuperAdmin ? 'SUPER ADMIN (ROOT)' : (user.tier ? `TIER: ${user.tier}` : 'USER DETAIL');
    if (titleEl) titleEl.textContent = isSuperAdmin ? 'Detail Akun Super Admin' : 'Detail Akun Pengguna';
    if (avatarEl) avatarEl.textContent = user.avatar || (isSuperAdmin ? '👑' : '👤');
    if (nameEl) nameEl.textContent = user.name || '-';
    if (usernameEl) usernameEl.textContent = user.username || '-';
    if (idEl) idEl.textContent = user.id || '-';
    if (rolePillEl) rolePillEl.innerHTML = roleBadges[user.role] || `<span class="badge badge-role-${user.role}">${user.role}</span>`;
    if (emailEl) emailEl.textContent = user.email || '-';
    if (phoneEl) phoneEl.textContent = user.phone && user.phone !== '-' ? user.phone : '(Belum didaftarkan)';
    if (deptEl) deptEl.textContent = user.department || 'Bidang Tata Lingkungan DLHP Kota Ambon';
    if (statusEl) {
      statusEl.innerHTML = (user.status === 'active' || user.status === true)
        ? '<span class="badge badge-emerald" style="font-size:0.7rem;">🟢 Aktif</span>'
        : '<span class="badge badge-red" style="font-size:0.7rem;">🔴 Nonaktif</span>';
    }
    if (createdEl) createdEl.textContent = user.createdAt || '-';
    if (lastLoginEl) lastLoginEl.textContent = user.lastLogin || 'Belum pernah masuk';
    if (bannerEl) {
      bannerEl.style.display = isSuperAdmin ? 'flex' : 'none';
    }

    modal.style.display = 'flex';
  }

  closeUserDetailModal() {
    const modal = document.getElementById('modal-user-detail');
    if (modal) modal.style.display = 'none';
  }

  updateRoleCardSelection(role) {
    const radios = document.querySelectorAll('input[name="user-role-select"]');
    radios.forEach(r => {
      r.checked = (r.value === role);
    });

    const blueprint = (window.api && typeof window.api.getRoleBlueprint === 'function')
      ? window.api.getRoleBlueprint(role)
      : (window.ROLE_BLUEPRINTS ? window.ROLE_BLUEPRINTS[role] : null);

    if (blueprint) {
      const formDepartment = document.getElementById('user-form-department') || document.getElementById('user-department-input');
      if (formDepartment) {
        const curDept = formDepartment.value.trim();
        const isDefault = !curDept || (window.api && typeof window.api.isDefaultRoleDepartment === 'function'
          ? window.api.isDefaultRoleDepartment(curDept)
          : true);
        if (isDefault) {
          formDepartment.value = blueprint.department;
        }
        formDepartment.placeholder = blueprint.department;
      }

      const headerIcon = document.getElementById('adv-modal-header-icon');
      if (headerIcon && blueprint.avatar) {
        headerIcon.textContent = blueprint.avatar;
      }
    }
  }

  toggleUsersGuide(forceState = null) {
    const guide = document.getElementById('users-rbac-guide');
    const btn = document.getElementById('btn-toggle-users-guide');
    if (!guide) return;
    const isCurrentlyOpen = guide.style.display !== 'none';
    const nextState = forceState !== null ? forceState : !isCurrentlyOpen;
    guide.style.display = nextState ? 'block' : 'none';
    if (btn) btn.classList.toggle('active', nextState);
  }

  toggleSettingsGuide(forceState = null) {
    const guide = document.getElementById('settings-guide-drawer');
    const btn = document.getElementById('btn-toggle-settings-guide');
    if (!guide) return;
    const isCurrentlyOpen = guide.style.display !== 'none';
    const nextState = forceState !== null ? forceState : !isCurrentlyOpen;
    guide.style.display = nextState ? 'block' : 'none';
    if (btn) btn.classList.toggle('active', nextState);
  }

}