/**
 * ui.js - Enterprise UI & Workspace Manager
 * Coordinates Multi-Tab Views, Kanban Board, Interactive Before/After Slider,
 * Master Database Grid, Fleet Hub, Audit Ledger, and Modals.
 */

import { api } from './api.js';
import { osrmService } from './osrm-service.js';

export class BeremUI {
  constructor() {
    this.currentView = 'gis';
    this.currentRole = 'admin';
    this.activeModal = null;
    this.roadDetailLocked = false;
    window.beremUI = this;

    // Advanced Linear Segment Creator Mini-GIS State
    this.advMiniMap = null;
    this.advBaseSatellite = null;
    this.advBaseOsm = null;
    this.advCurrentBasemap = 'satellite';
    this.advPoints = [];
    this.advMarkersLayer = null;
    this.advPolylineLayer = null;
    this.advCalculatedDistance = 0;
    this.advCalculatedCoordinates = [];
  }

  init(onViewChange) {
    this.onViewChange = onViewChange;
    this.setupViewTabs();
    this.setupSidebarToggle();
    this.setupClock();
    this.setupInteractiveSliders();
    this.setupPopUpSidePanels();
    this.setupAdvSegmentModalEvents();
    this.setupDispatchTableSearch();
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

    // --- GLOBAL CLICK OUTSIDE HANDLER ---
    document.addEventListener('click', (e) => {
      // 1. Jika klik di dalam side panel manapun, biarkan
      if (e.target.closest('.side-panel-drawer')) return;
      
      // 2. Jika klik tombol toggle dashboard, biarkan
      if (e.target.closest('#btn-tab-unified')) return;
      
      // 3. Jika klik di peta, biarkan (karena logic marker akan handle open)
      if (e.target.closest('.leaflet-container')) return;
      
      // 4. Jika klik tombol buka detail regu, biarkan
      const btn = e.target.closest('button');
      if (btn && btn.getAttribute('onclick')?.includes('openTeamDetailSidePanel')) return;

      // 5. Tutup semua side panel yang sedang terbuka
      const openPanels = document.querySelectorAll('.side-panel-drawer.open');
      if (openPanels.length > 0) {
        openPanels.forEach(p => p.classList.remove('open'));
        // Sinkronisasi status tombol dashboard jika panelnya ikut tertutup
        if (btnTabUnified) btnTabUnified.classList.remove('active');
        
        // Trigger resize map supaya tidak ada blank space
        if (window.beremApp?.map) {
          window.beremApp.map.triggerInvalidateSequence();
        }
      }
    });
    // ------------------------------------

    const togglePanel = () => {
      if (!panelUnified) return;
      const isOpen = panelUnified.classList.contains('open');

      if (isOpen) {
        panelUnified.classList.remove('open');
        btnTabUnified?.classList.remove('active');
      } else {
        // Close road detail panel if open
        this.closeRoadDetailSidePanel();
        panelUnified.classList.add('open');
        btnTabUnified?.classList.add('active');
      }

      if (window.beremApp?.map) {
        window.beremApp.map.triggerInvalidateSequence();
      }
    };

    const closePanel = () => {
      panelUnified?.classList.remove('open');
      btnTabUnified?.classList.remove('active');
      if (window.beremApp?.map) {
        window.beremApp.map.triggerInvalidateSequence();
      }
    };

    if (btnTabUnified) btnTabUnified.addEventListener('click', togglePanel);
    if (btnClose) btnClose.addEventListener('click', closePanel);

    this.toggleSidePanel = togglePanel;
    this.closeSidePanel = closePanel;
  }

  setupClock() {
    const clockEl = document.getElementById('live-clock');
    const update = () => {
      if (clockEl) {
        const now = new Date();
        const opts = { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' };
        clockEl.textContent = `${now.toLocaleDateString('id-ID', opts)} WIB`;
      }
    };
    update();
    setInterval(update, 1000);
  }

  setupSidebarToggle() {
    const toggleBtn = document.getElementById('btn-toggle-sidebar');
    const sidebar = document.getElementById('enterprise-sidebar');
    if (toggleBtn && sidebar) {
      toggleBtn.addEventListener('click', () => {
        sidebar.classList.toggle('collapsed');
      });
    }
  }

  setupViewTabs() {
    const tabs = document.querySelectorAll('[data-view-tab]');
    tabs.forEach(tab => {
      tab.addEventListener('click', (e) => {
        e.preventDefault();
        const viewId = tab.getAttribute('data-view-tab');
        this.switchView(viewId);
      });
    });
  }

  switchView(viewId) {
    // Seamless alias routing for merged views
    if (viewId === 'fleet') {
      viewId = 'kanban';
      this.setOpsViewMode('fleet');
    } else if (viewId === 'approval') {
      viewId = 'worklogs';
      this.setWorklogsViewMode('cards');
    } else if (viewId === 'audit') {
      viewId = 'settings';
      this.setSettingsViewMode('audit');
    }

    this.currentView = viewId;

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

    // Update Breadcrumb Text & Icon
    const breadcrumb = document.getElementById('breadcrumb-current-view');
    const breadcrumbIcon = document.getElementById('breadcrumb-icon');
    const viewNames = {
      gis: { name: 'LIVE WEB GIS MAP', icon: '🌐' },
      cycles: { name: 'SIKLUS RUTIN & SLD KORIDOR', icon: '🔄' },
      kanban: { name: 'OPERASIONAL & ARMADA REGU', icon: '⚡' },
      worklogs: { name: 'JURNAL LOG & MEJA QA/QC', icon: '📝' },
      analytics: { name: 'EXECUTIVE BI ANALYTICS', icon: '📊' },
      database: { name: 'MASTER GEODATABASE RUAS', icon: '🗄️' },
      settings: { name: 'PENGATURAN & JEJAK AUDIT', icon: '⚙️' }
    };
    if (breadcrumb) {
      breadcrumb.textContent = viewNames[viewId]?.name || viewId.toUpperCase();
    }
    if (breadcrumbIcon) {
      breadcrumbIcon.textContent = viewNames[viewId]?.icon || '🌐';
    }

    if (viewId === 'settings') {
      this.populateSettingsView(
        window.beremApp?.activeSettings,
        window.beremApp?.activeSegments,
        window.beremApp?.activeTeams,
        window.beremApp?.activeLogs
      );
    }

    if (this.onViewChange) {
      this.onViewChange(viewId);
    }
  }

  setOpsViewMode(mode) {
    const isKanban = mode === 'kanban';
    const btnKanban = document.getElementById('btn-subtab-kanban');
    const btnFleet = document.getElementById('btn-subtab-fleet');
    const secKanban = document.getElementById('ops-section-kanban');
    const secFleet = document.getElementById('ops-section-fleet');

    if (btnKanban) btnKanban.classList.toggle('active', isKanban);
    if (btnFleet) btnFleet.classList.toggle('active', !isKanban);
    if (secKanban) secKanban.style.display = isKanban ? 'block' : 'none';
    if (secFleet) secFleet.style.display = isKanban ? 'none' : 'block';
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
    const tabs = ['cycles', 'ops', 'audit', 'backup'];
    tabs.forEach(t => {
      const btn = document.getElementById(`btn-subtab-settings-${t}`);
      const sec = document.getElementById(`settings-section-${t}`);
      const isActive = t === mode;
      if (btn) btn.classList.toggle('active', isActive);
      if (sec) sec.style.display = isActive ? 'block' : 'none';
    });
  }

  // Interactive Before/After Split Slider Handler
  setupInteractiveSliders() {
    document.addEventListener('mousedown', (e) => {
      const divider = e.target.closest('.slider-handle-divider');
      if (!divider) return;

      const container = divider.closest('.interactive-slider-wrapper');
      if (!container) return;

      const afterLayer = container.querySelector('.slider-img-after-layer');
      const rect = container.getBoundingClientRect();

      const onMouseMove = (moveEvent) => {
        let x = moveEvent.clientX - rect.left;
        if (x < 0) x = 0;
        if (x > rect.width) x = rect.width;

        const percent = (x / rect.width) * 100;
        divider.style.left = `${percent}%`;
        if (afterLayer) {
          afterLayer.style.width = `${percent}%`;
        }
      };

      const onMouseUp = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    });
  }

  createInteractiveSliderHTML(beforeImg, afterImg, height = 240) {
    const bImg = beforeImg || "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' fill='%23222'><text x='50' y='150' fill='%23666'>Foto Before</text></svg>";
    const aImg = afterImg || "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300' fill='%23111'><text x='50' y='150' fill='%23666'>Foto After</text></svg>";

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

  // =========================================================================
  // VIEW 2: CORRIDOR CYCLIC LIFECYCLE HUB (STRAIGHT-LINE RIBBON DECK)
  // =========================================================================

  renderCorridorCyclesDeck(segments, tasks, mapInstance, filterKeyword = '', sortMode = 'oldest', presetStatus = 'all', pagination = { page: 1, pageSize: 10 }) {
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

    if (!segments || segments.length === 0) {
      this.renderPaginationControls('cycles-pagination', { currentPage: 1, totalItems: 0, pageSize: 10, scopeName: 'koridor' });
      container.innerHTML = `<div class="text-center text-muted py-12">Tidak ada data koridor ruas jalan.</div>`;
      return;
    }

    // Reference time and time travel offset
    const timeTravelOffsetDays = (mapInstance && mapInstance.timeTravelOffsetDays) ? mapInstance.timeTravelOffsetDays : 0;

    let kpiFresh = { count: 0, lengthM: 0 };
    let kpiGrowth = { count: 0, lengthM: 0 };
    let kpiWarning = { count: 0, lengthM: 0 };
    let kpiOverdue = { count: 0, lengthM: 0 };

    const segmentCardsData = segments.map(segment => {
      // Slices calculation via map engine partition or fallback
      let intervals = [];
      if (mapInstance && mapInstance.partitionRoadIntoIntervals) {
        intervals = mapInstance.partitionRoadIntoIntervals(segment, tasks, timeTravelOffsetDays);
      } else {
        intervals = [{
          startM: 0,
          endM: segment.lengthMeter || 100,
          staStart: segment.staStart,
          staEnd: segment.staEnd,
          lengthM: segment.lengthMeter || 100,
          daysElapsed: 15,
          color: '#ef4444',
          label: 'Waktunya Pengerjaan Ulang (≥15 Hari)',
          statusKey: 'overdue',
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

    this.setText('cycles-kpi-all-count', `${segments.length} Ruas`);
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
      container.innerHTML = `<div class="text-center text-muted py-12">Tidak ada ruas jalan yang sesuai dengan kriteria filter saat ini.</div>`;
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
      pageSizeOptions: [10, 25, 50],
      scopeName: 'koridor'
    });

    container.innerHTML = paginatedItems.map(({ segment, intervals, totalLen, oldestDays, worstStatus, cleanedMeters, cleanedPct }) => {
      const isCustomCycle = segment.cycleConfig && segment.cycleConfig.isCustom;
      const cycleLimit = isCustomCycle ? segment.cycleConfig.cycleDays : 15;
      
      let statusBadge = '';
      if (worstStatus === 'overdue') {
        statusBadge = `<span class="badge badge-red font-bold blink">🔴 OVERDUE (Hari ke-${oldestDays})</span>`;
      } else if (worstStatus === 'warning') {
        statusBadge = `<span class="badge badge-amber font-bold">🟠 MENDEKATI SIKLUS (Hari ke-${oldestDays})</span>`;
      } else if (worstStatus === 'growing') {
        statusBadge = `<span class="badge badge-yellow font-bold">🟡 MULAI TUMBUH (Hari ke-${oldestDays})</span>`;
      } else {
        statusBadge = `<span class="badge badge-green font-bold">🟢 PRIMA & BERSIH (Hari ke-${oldestDays})</span>`;
      }

      const cycleBadge = isCustomCycle
        ? `<span class="badge badge-purple" style="font-size: 0.7rem;" title="Siklus Khusus Ruas Ini">⚡ Siklus: ${cycleLimit} Hari</span>`
        : `<span class="badge badge-neutral" style="font-size: 0.7rem; opacity: 0.7;" title="Mengikuti Siklus Standar Global">🌐 Siklus: ${cycleLimit} Hari (Global)</span>`;

      // Render Straight-Line Ribbon Diagram (SLD)
      const ribbonSlicesHtml = intervals.map(inv => {
        return `
          <div class="sld-slice" style="flex: ${inv.lengthM}; background-color: ${inv.color};" title="${inv.staStart} ➔ ${inv.staEnd} (${inv.lengthM}m) | Usia Siklus: ${inv.daysElapsed} Hari | ${inv.label} | Tim: ${inv.teamName}">
            <div class="sld-slice-label">
              <span class="font-mono">${inv.staStart}</span>
              <span class="font-bold">${inv.daysElapsed}h</span>
            </div>
          </div>
        `;
      }).join('');

      return `
        <div class="corridor-cycle-card ${worstStatus === 'overdue' ? 'is-overdue' : ''}">
          <!-- Card Header -->
          <div class="corridor-cycle-header">
            <div class="corridor-cycle-title-wrap">
              <div class="corridor-id-tag font-mono text-cyan">${segment.id}</div>
              <h3 class="corridor-name" title="${segment.name}">${segment.name}</h3>
              ${cycleBadge}
            </div>
            <div class="corridor-status-group">
              ${statusBadge}
            </div>
          </div>

          <!-- Straight-Line Ribbon Diagram (SLD) -->
          <div class="sld-ribbon-container">
            <div class="sld-ribbon-track">
              ${ribbonSlicesHtml}
            </div>
            <div class="sld-ribbon-scale">
              <span>${segment.staStart || 'STA 00+000'}</span>
              <span class="font-mono text-muted">📏 Total Panjang: ${(totalLen).toLocaleString('id-ID')} Meter</span>
              <span>${segment.staEnd || `STA 00+${totalLen}`}</span>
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
                <span class="metric-lbl">Kondisi Bersih Total:</span>
                <span class="metric-val ${cleanedPct >= 80 ? 'text-green' : 'text-cyan'} font-mono">
                  ${cleanedMeters} m (${cleanedPct}%)
                </span>
              </div>
              <div class="corridor-metric-item">
                <span class="metric-lbl">Regu Bertugas / Terakhir:</span>
                <span class="metric-val text-slate-200">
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

  // Render View 3: Spatial Dispatcher Kanban Board
  renderKanbanBoard(segments, tasks, onCardClick) {
    const colPending = document.getElementById('kanban-col-pending');
    const colProgress = document.getElementById('kanban-col-progress');
    const colSubmitted = document.getElementById('kanban-col-submitted');
    const colApproved = document.getElementById('kanban-col-approved');

    if (!colPending || !colProgress || !colSubmitted || !colApproved) return;

    const cards = { pending: [], progress: [], submitted: [], approved: [] };

    segments.forEach(seg => {
      const categoryBadge = this.getCategoryBadge(seg.category);
      const cardHTML = `
        <div class="kanban-task-card" onclick="window.beremApp.openSegmentModal('${seg.id}')">
          <div class="kanban-card-tag-row">
            <span class="font-mono text-cyan text-xs font-semibold">${seg.id}</span>
            ${categoryBadge}
          </div>
          <div class="kanban-task-title">${seg.name}</div>
          <div class="kanban-task-sta">${seg.staStart} ➔ ${seg.staEnd}</div>
          <div class="kanban-task-meta">
            <span>📏 ${(seg.lengthMeter).toLocaleString('id-ID')} m</span>
            <span>👥 ${seg.assignedTo || 'Belum Ditugaskan'}</span>
          </div>
        </div>
      `;

      if (seg.status === 'approved') cards.approved.push(cardHTML);
      else if (seg.status === 'waiting_approval') cards.submitted.push(cardHTML);
      else if (seg.status === 'in_progress' || seg.status === 'progress') cards.progress.push(cardHTML);
      else cards.pending.push(cardHTML);
    });

    colPending.innerHTML = cards.pending.join('') || '<div class="text-xs text-muted text-center py-4">Kosong</div>';
    colProgress.innerHTML = cards.progress.join('') || '<div class="text-xs text-muted text-center py-4">Kosong</div>';
    colSubmitted.innerHTML = cards.submitted.join('') || '<div class="text-xs text-muted text-center py-4">Kosong</div>';
    colApproved.innerHTML = cards.approved.join('') || '<div class="text-xs text-muted text-center py-4">Kosong</div>';

    // Update Column Badges
    this.setText('kanban-count-pending', cards.pending.length);
    this.setText('kanban-count-progress', cards.progress.length);
    this.setText('kanban-count-submitted', cards.submitted.length);
    this.setText('kanban-count-approved', cards.approved.length);
  }

  // =========================================================================
  // VIEW 4: DAILY WORK LOGS MASTER HUB (ALL LOGS AGGREGATED)
  // =========================================================================

  // =========================================================================
  // VIEW 4: DAILY WORK LOGS MASTER HUB (ALL LOGS AGGREGATED + SMART FILTER)
  // =========================================================================

  renderMasterWorkLogsView(workLogs, segments, teams, filterState = {}, pagination = { page: 1, pageSize: 10 }) {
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

    // 1. Calculate and update KPI Barometer
    const totalLogs = logList.length;
    const totalMeters = logList.reduce((acc, l) => acc + (Number(l.distanceMeters) || 0), 0);
    const pendingLogs = logList.filter(l => l.status === 'pending_approval');
    const approvedLogs = logList.filter(l => l.status === 'approved');

    this.setText('badge-worklogs-count', totalLogs);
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
        (l.staClaim && l.staClaim.toLowerCase().includes(kw)) ||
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
    const triggerBtn = document.getElementById('btn-smart-filter-trigger');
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

    // 6. Render Table Content
    if (filtered.length === 0) {
      this.renderPaginationControls('worklogs-pagination', {
        currentPage: 1,
        totalItems: 0,
        pageSize: pagination.pageSize || 10,
        scopeName: 'log'
      });
      tbody.innerHTML = `
        <tr>
          <td colspan="8" class="text-center text-muted" style="padding: 36px 16px;">
            <div style="font-size: 1.4rem; margin-bottom: 6px;">🔍</div>
            <div style="font-size: 0.9rem; font-weight: 700; color: #f8fafc; margin-bottom: 4px;">Tidak Ada Log Sesuai Kriteria Filter</div>
            <div style="font-size: 0.75rem; color: #94a3b8;">Coba ganti kata kunci pencarian atau klik tombol "Reset" di atas.</div>
          </td>
        </tr>
      `;
      return;
    }

    // Sort newest logs first
    const sorted = [...filtered].sort((a, b) => {
      const dateA = new Date(a.timestamp || a.date || 0);
      const dateB = new Date(b.timestamp || b.date || 0);
      return dateB - dateA;
    });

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
      scopeName: 'log'
    });

    const teamMap = new Map((teams || []).map(t => [t.name, t]));
    const segmentMap = new Map((segments || []).map(s => [s.id, s]));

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
          <td><span class="font-mono text-cyan font-bold">📍 ${log.staClaim || '-'}</span></td>
          <td><span class="font-mono font-bold text-green">${distM.toLocaleString('id-ID')} m</span> <span class="text-xs text-muted font-mono">(${(distM / 1000).toFixed(2)} km)</span></td>
          <td><span class="font-medium text-slate-200">👥 ${log.teamName || '-'}</span> <span class="text-xs text-muted">(${supervisor})</span></td>
          <td>${categoryBadge}</td>
          <td><span class="text-xs text-slate-300" title="${log.remarks || '-'}">${log.remarks || '-'}</span></td>
          <td style="text-align: center;">${statusBadge}</td>
          <td style="text-align: center;">
            <button type="button" class="btn-action-primary" style="padding: 5px 12px; font-size: 0.75rem; font-weight: 600;" onclick="window.beremApp.openLogDetailModal('${log.id}')" title="Buka Detail Log Lengkap & Foto Before-After">
              🔍 Detail
            </button>
          </td>
        </tr>
      `;
    }).join('');
  }

  // Render View 3: Enhanced QA/QC Approval Desk (with Pagination)
  renderApprovalDesk(workLogs, pagination = { page: 1, pageSize: 5 }) {
    const container = document.getElementById('approval-workspace-list');
    if (!container) return;

    const pendingLogs = (workLogs || []).filter(l => l.status === 'pending_approval');
    const badge = document.getElementById('badge-approval-count');
    if (badge) badge.textContent = pendingLogs.length;

    if (pendingLogs.length === 0) {
      this.renderPaginationControls('approval-pagination', { currentPage: 1, totalItems: 0, pageSize: 5, scopeName: 'berkas' });
      container.innerHTML = `
        <div class="panel-card text-center py-12" style="grid-column: 1 / -1;">
          <div class="text-5xl mb-3">🛡️</div>
          <div class="text-xl font-bold text-white mb-1">Semua Laporan Pengerjaan Tuntas Tervalidasi</div>
          <div class="text-sm text-muted">Tidak ada berkas laporan masuk yang memerlukan tindakan validasi saat ini.</div>
        </div>
      `;
      return;
    }

    const pageSize = pagination.pageSize || 5;
    const totalPages = Math.max(1, Math.ceil(pendingLogs.length / pageSize));
    const currentPage = Math.max(1, Math.min(pagination.page || 1, totalPages));
    const startIdx = (currentPage - 1) * pageSize;
    const paginatedPending = pendingLogs.slice(startIdx, startIdx + pageSize);

    this.renderPaginationControls('approval-pagination', {
      currentPage,
      totalItems: pendingLogs.length,
      pageSize,
      pageSizeOptions: [5, 10, 20],
      scopeName: 'berkas'
    });

    container.innerHTML = paginatedPending.map(log => `
      <div class="panel-card approval-card" style="margin-bottom: 0;">
        <div class="approval-card-header">
          <div>
            <span class="font-mono text-cyan font-semibold">${log.id}</span>
            <span class="approval-title">${log.segmentName || 'Ruas Jalan'}</span>
          </div>
          <span class="badge badge-yellow blink">⏳ Menunggu Validasi QA/QC</span>
        </div>

        <div class="approval-meta-grid">
          <div><strong>Regu Pelaksana:</strong> ${log.teamName}</div>
          <div><strong>Kategori:</strong> ${log.category}</div>
          <div><strong>Klaim Jarak:</strong> ${(log.distanceMeters || 0).toLocaleString('id-ID')} m (${log.staClaim})</div>
          <div><strong>Waktu Pengerjaan:</strong> ${log.startTime} s/d ${log.endTime}</div>
          <div><strong>Koordinat GPS:</strong> <span class="font-mono">${log.gpsLat?.toFixed(4)}, ${log.gpsLng?.toFixed(4)}</span></div>
          <div><strong>Catatan Mandor:</strong> <em>"${log.remarks || '-'}"</em></div>
        </div>

        <div style="margin: 12px 0;">
          <div class="text-xs font-semibold text-secondary mb-1">🔍 Perbandingan Split Slider (Geser Handle Putih):</div>
          ${this.createInteractiveSliderHTML(log.beforePhoto, log.afterPhoto, 200)}
        </div>

        <div class="approval-actions">
          <button class="btn-reject" onclick="window.beremApp.handleRejectLog('${log.id}')">
            ✕ Tolak / Minta Perbaikan
          </button>
          <button class="btn-approve" onclick="window.beremApp.handleApproveLog('${log.id}')">
            ✓ Setujui (Approve ke Hijau)
          </button>
        </div>
      </div>
    `).join('');
  }

  // Render View 4: Crew & Fleet Management Hub
  renderFleetHub(teams, segments, workLogs) {
    const container = document.getElementById('fleet-cards-container');
    if (!container) return;

    container.innerHTML = teams.map(team => {
      // Calculate real team stats from unified work logs
      let completedKm = 0;
      let activeTasksCount = 0;
      let hasActiveTask = false;

      // Filter work logs strictly for this team
      const teamLogs = (workLogs || []).filter(log => log.teamId === team.id);

      teamLogs.forEach(log => {
        if (log.status === 'approved') {
          completedKm += (log.distanceMeters || 0) / 1000;
        } else if (log.status === 'in_progress' || log.status === 'waiting_approval') {
          activeTasksCount++;
          hasActiveTask = true;
        }
      });

      // Calculate efficiency base + bonus per completed KM
      const efficiency = Math.min(100, Math.round(85 + (completedKm * 4)));

      // Dynamic Badge State
      const statusBadge = hasActiveTask
        ? `<span class="badge badge-amber blink">⚡ Sedang Bertugas</span>`
        : `<span class="badge badge-green">🟢 Siaga</span>`;

      return `
        <div class="fleet-card ${hasActiveTask ? 'is-active-duty' : ''}">
          <!-- Enterprise Card Header -->
          <div class="fleet-card-header">
            <div class="fleet-header-top">
              <div class="fleet-identity-group">
                <div class="fleet-avatar-box">
                  ${hasActiveTask ? '⚡' : '👷'}
                </div>
                <div class="fleet-title-meta">
                  <span class="fleet-id-tag">${team.id || 'REGU'}</span>
                  <h3 class="fleet-name" title="${team.name}">${team.name}</h3>
                </div>
              </div>
              <div class="fleet-status-badge-wrap">
                ${statusBadge}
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
              <span class="fleet-stat-val font-mono">${team.contact || '-'}</span>
            </div>
            <div class="fleet-stat-item">
              <span class="fleet-stat-label">Cakupan Selesai</span>
              <span class="fleet-stat-val text-green font-mono">${completedKm.toFixed(2)} Km</span>
            </div>
            <div class="fleet-stat-item">
              <span class="fleet-stat-label">Tugas Berjalan</span>
              <span class="fleet-stat-val ${hasActiveTask ? 'text-yellow' : 'text-slate-400'} font-mono">${activeTasksCount} Segmen</span>
            </div>
            <div class="fleet-stat-item fleet-stat-full">
              <span class="fleet-stat-label">Armada & Alat</span>
              <span class="fleet-stat-val text-slate-300" style="font-size: 0.73rem;">🚜 ${team.equipment || '-'}</span>
            </div>
          </div>

          <!-- Performance & Progress Indicator -->
          <div class="fleet-progress-ring-wrap">
            <span class="fleet-progress-label">Indeks Efisiensi Kinerja</span>
            <span class="fleet-progress-val">${efficiency}%</span>
          </div>

          <!-- Action Buttons -->
          <div class="fleet-card-actions">
            <button type="button" class="btn-action-primary" onclick="window.beremApp.openAssignModal()">
              📋 Alokasi Tugas
            </button>
            <button type="button" class="btn-action-emerald" onclick="window.beremUI.openTeamDetailSidePanel('${team.id}')">
              📝 Log
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  // Render View 6: Master Road Database Table Grid (with Pagination)
  renderMasterDatabaseTable(segments, pagination = { page: 1, pageSize: 10 }) {
    const tbody = document.getElementById('master-database-tbody');
    if (!tbody) return;

    const segmentList = segments || [];
    if (segmentList.length === 0) {
      this.renderPaginationControls('database-pagination', { currentPage: 1, totalItems: 0, pageSize: 10, scopeName: 'ruas' });
      tbody.innerHTML = `<tr><td colspan="10" class="text-center text-muted py-6">Tidak ada data segmen ruas jalan.</td></tr>`;
      return;
    }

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
      scopeName: 'ruas'
    });

    tbody.innerHTML = paginatedSegments.map(seg => {
      const statusBadge = this.getLogStatusBadge(seg.status);
      const catBadge = this.getCategoryBadge(seg.category);
      const isCustomCycle = seg.cycleConfig && seg.cycleConfig.isCustom;
      const cycleBadge = isCustomCycle
        ? `<span class="badge badge-purple" style="font-size: 0.68rem; padding: 2px 7px; font-weight: 700;" title="Siklus Khusus Ruas Ini: ${seg.cycleConfig.cycleDays} Hari">⚡ Khusus (${seg.cycleConfig.cycleDays}h)</span>`
        : `<span class="badge badge-cyan" style="font-size: 0.68rem; padding: 2px 7px; font-weight: 600;" title="Mengikuti Siklus Standar Global Kota">🌐 Standar Kota</span>`;

      return `
        <tr>
          <td class="font-mono text-cyan font-semibold">
            ${seg.id}
          </td>
          <td><strong class="text-white">${seg.name}</strong></td>
          <td class="font-mono">${seg.staStart}</td>
          <td class="font-mono">${seg.staEnd}</td>
          <td class="font-mono">${(seg.lengthMeter).toLocaleString('id-ID')} m (${(seg.lengthMeter/1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} km)</td>
          <td>${catBadge}</td>
          <td>${cycleBadge}</td>
          <td>${statusBadge}</td>
          <td><span class="text-slate-200">${seg.assignedTo || 'Belum Ditugaskan'}</span></td>
          <td class="font-mono text-xs">${seg.lastUpdate || '-'}</td>
          <td class="text-right">
            <button class="btn-table-action" onclick="window.beremApp.openSegmentModal('${seg.id}')" title="Inspeksi Detail Ruas">
              🔍
            </button>
            <button class="btn-table-action" onclick="window.beremApp.handleDeleteSegment('${seg.id}')" title="Hapus Segmen" style="color:#ef4444;">
              🗑️
            </button>
          </td>
        </tr>
      `;
    }).join('');
  }

  // Render View 7: Audit Trail Ledger (with Pagination)
  renderAuditTrail(auditLogs, pagination = { page: 1, pageSize: 10 }) {
    const container = document.getElementById('audit-timeline-container');
    if (!container) return;

    const list = auditLogs || [];
    if (list.length === 0) {
      this.renderPaginationControls('audit-pagination', { currentPage: 1, totalItems: 0, pageSize: 10, scopeName: 'audit' });
      container.innerHTML = `<div class="text-center text-muted py-6">Belum ada riwayat audit.</div>`;
      return;
    }

    const pageSize = pagination.pageSize || 10;
    const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
    const currentPage = Math.max(1, Math.min(pagination.page || 1, totalPages));
    const startIdx = (currentPage - 1) * pageSize;
    const paginatedAudits = list.slice(startIdx, startIdx + pageSize);

    this.renderPaginationControls('audit-pagination', {
      currentPage,
      totalItems: list.length,
      pageSize,
      pageSizeOptions: [10, 25, 50],
      scopeName: 'audit'
    });

    container.innerHTML = paginatedAudits.map(log => `
      <div class="audit-item-card">
        <div>
          <div class="audit-action-title">${log.action}</div>
          <div class="audit-action-details">${log.details}</div>
          <div class="text-xs text-muted mt-1">Otorisasi: <strong>${log.operator || 'System'}</strong></div>
        </div>
        <div class="audit-timestamp">${log.timestamp}</div>
      </div>
    `).join('');
  }

  // =========================================================================
  // UNIVERSAL DATA TABLE PAGINATION CONTROLS RENDERER
  // =========================================================================
  renderPaginationControls(containerId, {
    currentPage = 1,
    totalItems = 0,
    pageSize = 10,
    pageSizeOptions = [10, 25, 50, 100],
    scopeName = 'data'
  }) {
    const container = document.getElementById(containerId);
    if (!container) return;

    if (totalItems === 0) {
      container.style.display = 'none';
      container.innerHTML = '';
      return;
    }
    container.style.display = 'flex';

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
        <select class="pagination-select" onchange="window.beremApp.handlePageSizeChange('${scopeName}', Number(this.value))">
          ${pageSizeOptions.map(opt => `<option value="${opt}" ${opt === pageSize ? 'selected' : ''}>${opt}</option>`).join('')}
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
        <button type="button" class="pagination-btn" ${validPage === 1 ? 'disabled' : ''} onclick="window.beremApp.handlePageChange('${scopeName}', 1)" title="Halaman Pertama">«</button>
        <button type="button" class="pagination-btn" ${validPage === 1 ? 'disabled' : ''} onclick="window.beremApp.handlePageChange('${scopeName}', ${validPage - 1})" title="Halaman Sebelumnya">‹</button>
        
        ${pages.map(p => {
          if (p === '...') return `<span class="pagination-ellipsis">...</span>`;
          return `<button type="button" class="pagination-btn ${p === validPage ? 'active' : ''}" onclick="window.beremApp.handlePageChange('${scopeName}', ${p})">${p}</button>`;
        }).join('')}

        <button type="button" class="pagination-btn" ${validPage === totalPages ? 'disabled' : ''} onclick="window.beremApp.handlePageChange('${scopeName}', ${validPage + 1})" title="Halaman Berikutnya">›</button>
        <button type="button" class="pagination-btn" ${validPage === totalPages ? 'disabled' : ''} onclick="window.beremApp.handlePageChange('${scopeName}', ${totalPages})" title="Halaman Terakhir">»</button>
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
      const len = seg.lengthKm || (seg.lengthMeter / 1000) || 0;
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

    // BI View KPIs
    this.setText('bi-kpi-total', `${totalKm.toFixed(1)} Km`);
    this.setText('bi-kpi-done', `${approvedKm.toFixed(1)} Km`);
    this.setText('bi-kpi-rate', `${completionRate}%`);
    this.setText('bi-kpi-pending-tasks', `${pendingApprovalLogs.length} Laporan`);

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

    // Active Crew Deployments Telemetry in Map Side Drawer
    const teamsContainer = document.getElementById('drawer-active-teams-list');
    if (teamsContainer) {
      const teamList = (teams && teams.length > 0) ? teams : (window.beremApp?.teams || []);
      if (teamList.length > 0) {
        teamsContainer.innerHTML = teamList.map(t => {
          const isAssigned = t.assignedSegment && t.assignedSegment !== '-';
          const statusDot = isAssigned 
            ? '<span style="width: 8px; height: 8px; border-radius: 50%; background: #10b981; box-shadow: 0 0 6px #10b981; display: inline-block;"></span>' 
            : '<span style="width: 8px; height: 8px; border-radius: 50%; background: #64748b; display: inline-block;"></span>';
          const statusText = isAssigned 
            ? `<span class="text-cyan font-mono" style="font-weight: 700;">${t.assignedSegment}</span>` 
            : `<span class="text-muted">Standby</span>`;
          return `
            <div class="drawer-team-pill">
              <div style="display: flex; align-items: center; gap: 6px;">
                ${statusDot}
                <span style="font-weight: 600; color: #f1f5f9;">${t.name}</span>
              </div>
              <div>${statusText}</div>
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

    this.setText('badge-kanban-count', (window.beremApp?.tasks?.length || 4));
    this.setText('badge-worklogs-count', pendingApprovalLogs.length > 0 ? `${pendingApprovalLogs.length} QA` : workLogs.length);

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

    tbody.innerHTML = logs.map(log => {
      const statusBadge = this.getLogStatusBadge(log.status);
      const categoryBadge = this.getCategoryBadge(log.category);
      const geoIcon = log.geofenceValid 
        ? '<span class="text-success font-bold" title="GPS Valid Sesuai Radius">✓ Valid</span>' 
        : '<span class="text-warning" title="GPS Manual">⚠️ Manual</span>';

      return `
        <tr class="log-row" data-log-id="${log.id}">
          <td><span class="font-mono text-cyan font-bold">${log.id}</span></td>
          <td><strong class="text-white">${log.segmentName || 'Ruas Jalan'}</strong> <span class="text-xs text-cyan font-mono">(${log.staClaim || '-'})</span></td>
          <td>${categoryBadge}</td>
          <td><span class="text-slate-200 font-medium">${log.teamName || '-'}</span></td>
          <td><span class="font-mono text-green">${(log.distanceMeters || 0).toLocaleString('id-ID')} m</span></td>
          <td>${geoIcon}</td>
          <td>${statusBadge}</td>
          <td class="text-right">
            <button class="btn-table-action" onclick="window.beremApp.openLogDetailModal('${log.id}')" title="Detail & Validasi">
              🔍
            </button>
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

  getCategoryBadge(category) {
    const cat = category || 'Potong Rumput';
    switch (cat) {
      case 'Potong Rumput':
        return '<span class="badge badge-emerald font-bold">🌿 Potong Rumput</span>';
      case 'Cabut Rumput':
        return '<span class="badge badge-green font-bold">🌱 Cabut Rumput</span>';
      case 'Bersihkan Lumut':
      case 'Pembersihan Lumut':
      case 'Bersih Lumut':
        return '<span class="badge badge-cyan font-bold">🧼 Bersihkan Lumut</span>';
      default:
        return `<span class="badge badge-neutral font-semibold">🛠️ ${cat}</span>`;
    }
  }

  showToast(message, type = 'info') {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast toast-${type} animate-slide-in`;
    const icon = type === 'success' ? '✅' : (type === 'error' ? '❌' : (type === 'warning' ? '⚠️' : 'ℹ️'));
    toast.innerHTML = `
      <span class="toast-icon">${icon}</span>
      <span class="toast-text">${message}</span>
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

  openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.add('active');
      this.activeModal = modal;
    }
  }

  closeModal(modalId) {
    const modal = document.getElementById(modalId) || this.activeModal;
    if (modal) {
      modal.classList.remove('active');
      this.activeModal = null;
    }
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
      this.setText('sp-team-id', `${team.id} • Pengawas: ${team.supervisor || '-'}`);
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
                  <div style="color: #f8fafc; font-weight: 600; margin-bottom: 2px;">
                    🛣️ ${roadName}
                  </div>
                  <div class="text-slate-400 font-mono" style="font-size: 0.68rem;">
                    Patok: ${log.staClaim || '-'}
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

    // Query relational data: Team & Work Logs
    const team = await api.getTeamBySegmentId(seg.id) || (seg.teamId ? await api.getTeamById(seg.teamId) : null);
    const workLogs = await api.getWorkLogsBySegmentId(seg.id);

    // 1. Header & ID
    this.setText('sp-detail-id', seg.id);
    const statusEl = document.getElementById('sp-detail-status');
    if (statusEl) {
      statusEl.outerHTML = `<span id="sp-detail-status">${this.getLogStatusBadge(seg.status)}</span>`;
    }

    // 2. Hero Information
    this.setText('sp-detail-name', seg.name);
    this.setText('sp-detail-roadname', seg.roadName || seg.name);
    this.setText('sp-detail-sta', `${seg.staStart} ➔ ${seg.staEnd}`);
    const kmText = (seg.lengthMeter / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
    this.setText('sp-detail-length', `${seg.lengthMeter.toLocaleString('id-ID')} m (${kmText} km)`);
    
    // Team & Supervisor Info
    const teamName = team ? team.name : (seg.assignedTo || 'Belum Ditugaskan');
    const teamId = team ? team.id : (seg.teamId || '-');
    const supervisorName = team ? team.supervisor : (seg.supervisor || 'Belum Ditentukan');
    const supervisorContact = team ? `📞 ${team.contact}` : '📞 -';

    this.setText('sp-detail-team', teamName);
    this.setText('sp-detail-team-id', teamId);
    this.setText('sp-detail-supervisor', supervisorName);
    this.setText('sp-detail-supervisor-contact', supervisorContact);
    this.setText('sp-detail-updated', seg.lastUpdate || '-');
    this.setText('sp-detail-category', `🌿 ${seg.category || 'Potong Rumput'}`);
    this.setText('sp-detail-remarks', seg.remarks || 'Kondisi bahu jalan siap pemeliharaan rutin sesuai standar teknis.');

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
                <span class="font-mono text-slate-300">📏 ${log.distanceMeters || seg.lengthMeter} m (${log.staClaim || seg.staStart + ' - ' + seg.staEnd})</span>
              </div>
              <div class="road-log-meta">
                <span class="text-slate-400">👷 ${log.teamName || teamName}</span>
                <span class="font-mono text-slate-400">🕒 ${log.timestamp || log.startTime || '-'}</span>
              </div>
              ${log.remarks ? `<div class="road-log-remarks">${log.remarks}</div>` : ''}
              <div class="road-log-verifier">
                <span>🛡️ ${log.verifiedBy && log.verifiedBy !== '-' ? log.verifiedBy : (supervisorName ? `Pengawas: ${supervisorName}` : 'Inspeksi Lapangan')}</span>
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

    // 6. Render Tab 3: Profil Tim & Pengawas
    const teamProfileContainer = document.getElementById('sp-detail-team-profile-container');
    if (teamProfileContainer) {
      if (team) {
        teamProfileContainer.innerHTML = `
          <div class="team-profile-row">
            <span class="text-xs text-muted">ID Regu & Nama</span>
            <span class="text-xs font-bold text-cyan font-mono">${team.id} • ${team.name}</span>
          </div>
          <div class="team-profile-row">
            <span class="text-xs text-muted">Pengawas / Korlap</span>
            <span class="text-xs font-bold text-amber">${team.supervisor || supervisorName}</span>
          </div>
          <div class="team-profile-row">
            <span class="text-xs text-muted">Kontak Hotline</span>
            <span class="text-xs font-mono text-white">${team.contact || '-'}</span>
          </div>
          <div class="team-profile-row">
            <span class="text-xs text-muted">Kekuatan Personil</span>
            <span class="text-xs font-bold text-green">${team.membersCount || 6} Personil Lapangan</span>
          </div>
          <div class="team-profile-row" style="flex-direction: column; align-items: flex-start; gap: 4px;">
            <span class="text-xs text-muted">Spesialisasi & Zona</span>
            <span class="text-xs text-slate-200">${team.specialization || 'Pemeliharaan Rutin Koridor Berem'}</span>
          </div>
          <div class="team-profile-row" style="flex-direction: column; align-items: flex-start; gap: 4px; border-bottom: none;">
            <span class="text-xs text-muted">Alat & Armada Kerja</span>
            <span class="text-xs text-slate-300" style="background: rgba(3,7,18,0.6); padding: 6px 8px; border-radius: 6px; width: 100%; border: 1px solid rgba(255,255,255,0.05);">
              🚜 ${team.equipment || '3x Mesin Rumput, 1x Dump Truck Mini, Rambu K3'}
            </span>
          </div>
          <div style="padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.05);">
            <button type="button" class="btn-action-primary" style="width: 100%; padding: 8px; font-size: 0.75rem; font-weight: 600;" onclick="window.beremUI.openTeamDetailSidePanel('${team.id}')">
              📋 Lihat Profil Penuh & Log Kerja Regu
            </button>
          </div>
        `;
      } else {
        teamProfileContainer.innerHTML = `
          <div style="text-align: center; padding: 20px; color: #94a3b8; font-size: 0.76rem;">
            Ruas ini belum memiliki tim atau pengawas yang ditugaskan secara spesifik.
          </div>
        `;
      }
    }

    // 7. Render Tab 4: Activities & Photo Slider
    const actsContainer = document.getElementById('sp-detail-activities');
    if (actsContainer) {
      const acts = seg.activities && seg.activities.length > 0 
        ? seg.activities 
        : (seg.category ? [seg.category] : ['Potong Rumput']);
      actsContainer.innerHTML = acts.map(act => `<span class="badge badge-emerald">🌿 ${act}</span>`).join('');
    }

    const sliderContainer = document.getElementById('sp-detail-slider-container');
    if (sliderContainer) {
      sliderContainer.innerHTML = this.createInteractiveSliderHTML(seg.beforePhoto, seg.afterPhoto, 190);
    }

    // 8. Setup Inner Tab Switching
    this.setupRoadDetailTabEvents();

    // 9. Connect Focus and Assign buttons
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
          'waypoints': document.getElementById('road-tab-pane-waypoints'),
          'team': document.getElementById('road-tab-pane-team'),
          'photos': document.getElementById('road-tab-pane-photos')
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

  async openAssignModal(segmentId = null) {
    const segments = await api.getSegments();
    const teams = await api.getTeams();
    const modal = document.getElementById('modal-task-assign');
    if (!modal) return;

    const segmentSelect = document.getElementById('assign-segment-select');
    const teamSelect = document.getElementById('assign-team-select');
    const staStartInput = document.getElementById('assign-sta-start');
    const staEndInput = document.getElementById('assign-sta-end');
    const distanceInput = document.getElementById('assign-distance');
    const categorySelect = document.getElementById('assign-category');

    segmentSelect.innerHTML = segments.map(s => `
      <option value="${s.id}" ${segmentId === s.id ? 'selected' : ''}>
        ${s.name} (${s.staStart} - ${s.staEnd}) [${s.status.toUpperCase()}]
      </option>
    `).join('');

    teamSelect.innerHTML = teams.map(t => `
      <option value="${t.id}">${t.name} - Pengawas: ${t.supervisor || t.leader || '-'} (${t.membersCount} Personel)</option>
    `).join('');

    const updateFields = () => {
      const selectedSeg = segments.find(s => s.id === segmentSelect.value);
      if (selectedSeg) {
        staStartInput.value = selectedSeg.staStart;
        staEndInput.value = selectedSeg.staEnd;
        distanceInput.value = selectedSeg.lengthMeter;
        if (selectedSeg.category) categorySelect.value = selectedSeg.category;
      }
    };

    segmentSelect.onchange = updateFields;
    updateFields();
    this.openModal('modal-task-assign');
  }

  async openPetugasModal() {
    const tasks = await api.getTasks();
    const teams = await api.getTeams();
    const modal = document.getElementById('modal-petugas-mobile');
    if (!modal) return;

    const teamSelect = document.getElementById('petugas-team-select');
    const taskSelect = document.getElementById('petugas-task-select');
    const staInput = document.getElementById('petugas-sta-claim');
    const distanceInput = document.getElementById('petugas-distance');
    const categorySelect = document.getElementById('petugas-category');

    teamSelect.innerHTML = teams.map(t => `<option value="${t.name}">${t.name} (${t.supervisor || t.leader || 'Regu'})</option>`).join('');

    const refreshTasks = () => {
      const selectedTeam = teamSelect.value;
      const filteredTasks = tasks.filter(t => t.teamName.includes(selectedTeam.split(' ')[0]) && t.status !== 'completed');

      if (filteredTasks.length === 0) {
        taskSelect.innerHTML = `<option value="">(Tidak ada tugas aktif untuk regu ini)</option>`;
      } else {
        taskSelect.innerHTML = filteredTasks.map(t => `
          <option value="${t.id}" data-seg-id="${t.segmentId}" data-sta="${t.staRange}" data-dist="${t.targetLengthMeter}" data-cat="${t.category}">
            ${t.id}: ${t.staRange} (${t.category})
          </option>
        `).join('');
      }
      updateTaskDetails();
    };

    const updateTaskDetails = () => {
      const opt = taskSelect.options[taskSelect.selectedIndex];
      if (opt && opt.value) {
        staInput.value = opt.getAttribute('data-sta') || '';
        distanceInput.value = opt.getAttribute('data-dist') || '';
        categorySelect.value = opt.getAttribute('data-cat') || 'Potong Rumput';
      }
    };

    teamSelect.onchange = refreshTasks;
    taskSelect.onchange = updateTaskDetails;
    refreshTasks();

    const geoStatusEl = document.getElementById('petugas-geofence-status');
    const startWorkBtn = document.getElementById('btn-petugas-start-work');
    if (geoStatusEl) {
      geoStatusEl.className = 'geofence-status-box status-locked';
      geoStatusEl.innerHTML = `
        <div class="font-semibold text-yellow">🔒 Geofencing Terkunci</div>
        <div class="text-xs text-muted">Tekan "Cek Radius GPS" untuk memvalidasi posisi Anda di bahu jalan.</div>
      `;
    }
    if (startWorkBtn) startWorkBtn.disabled = true;

    this.openModal('modal-petugas-mobile');
  }

  openExportWizardModal(filteredSegments, filteredLogs, activeFilters) {
    const modal = document.getElementById('modal-export-wizard');
    if (!modal) return;

    this.setText('export-meta-segments', `${filteredSegments.length} Segmen`);
    this.setText('export-meta-logs', `${filteredLogs.length} Riwayat Laporan`);
    this.setText('export-meta-timestamp', `${new Date().toLocaleString('id-ID')} WIB`);

    const filterStampEl = document.getElementById('export-meta-filters');
    if (filterStampEl) {
      const f = [];
      if (activeFilters.team !== 'all') f.push(`Regu: ${activeFilters.team}`);
      if (activeFilters.category !== 'all') f.push(`Kategori: ${activeFilters.category}`);
      if (activeFilters.status !== 'all') f.push(`Status: ${activeFilters.status}`);
      filterStampEl.textContent = f.length > 0 ? f.join(' | ') : 'Semua Data Aktif';
    }

    this.openModal('modal-export-wizard');
  }

  // ==========================================================================
  // ADVANCED ROAD SEGMENT CREATOR & MINI-GIS ENGINE (PURE LINEAR OSRM)
  // ==========================================================================

  setupAdvSegmentModalEvents() {
    const btnSatellite = document.getElementById('btn-adv-map-satellite');
    const btnUndo = document.getElementById('btn-adv-map-undo');
    const btnClear = document.getElementById('btn-adv-map-clear');

    if (btnSatellite) btnSatellite.addEventListener('click', () => this.toggleAdvSatelliteView());
    if (btnUndo) btnUndo.addEventListener('click', () => this.undoAdvPoint());
    if (btnClear) btnClear.addEventListener('click', () => this.clearAdvMiniMap());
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

      // 1. Basemap Tile Layers (Zero-DOM-Destroy Opacity Switching & Persistent Cache)
      this.advBaseSatellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        keepBuffer: 12,
        updateWhenIdle: false,
        updateWhenZooming: true,
        attribution: '&copy; Esri World Imagery'
      });

      this.advBaseOsm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        keepBuffer: 12,
        updateWhenIdle: false,
        updateWhenZooming: true,
        attribution: '&copy; OpenStreetMap contributors'
      });

      // Mount both layers permanently to map so tile DOM elements are NEVER destroyed when switching
      this.advBaseSatellite.addTo(this.advMiniMap).setOpacity(1);
      this.advBaseOsm.addTo(this.advMiniMap).setOpacity(0);
      this.advCurrentBasemap = 'satellite';

      this.advPolylineLayer = L.layerGroup().addTo(this.advMiniMap);
      this.advMarkersLayer = L.layerGroup().addTo(this.advMiniMap);

      this.advMiniMap.on('click', (e) => this.handleAdvMiniMapClick(e));
      this.advMiniMap.on('mousemove', (e) => {
        const hud = document.getElementById('adv-mini-map-hud');
        if (hud) {
          hud.textContent = `Lat: ${e.latlng.lat.toFixed(5)} | Lng: ${e.latlng.lng.toFixed(5)} | ${this.advPoints.length} Titik Terpilih`;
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
  }

  toggleAdvSatelliteView() {
    if (!this.advMiniMap || !this.advBaseSatellite || !this.advBaseOsm) return;

    const btn = document.getElementById('btn-adv-map-satellite');

    if (this.advCurrentBasemap === 'satellite') {
      // Transition: Satellite -> OSM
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
      this.advBaseOsm.setOpacity(0);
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

  openAddSegmentModal() {
    // Reset form fields
    const nameInput = document.getElementById('adv-seg-name');
    const remarksInput = document.getElementById('adv-seg-remarks');
    if (nameInput) nameInput.value = '';
    if (remarksInput) remarksInput.value = '';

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
      this.advCalculatedCoordinates = this.advPoints;
      this.setText('adv-telemetry-distance', '0 m (0,00 km)');
      this.setText('adv-telemetry-points', `${this.advPoints.length} titik dipilih`);
      this.setText('adv-telemetry-sta', 'STA 00+000 ➔ STA 00+000');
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
      this.advCalculatedDistance = result.distanceMeters;
      this.advCalculatedCoordinates = result.coordinates;

      // Draw glow underlay
      L.polyline(result.coordinates, {
        color: 'rgba(56, 189, 248, 0.4)',
        weight: 12,
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(this.advPolylineLayer);

      // Draw road line
      L.polyline(result.coordinates, {
        color: '#38bdf8',
        weight: 5,
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(this.advPolylineLayer);

      const mFormatted = result.distanceMeters.toLocaleString('id-ID');
      const kmFormatted = (result.distanceMeters / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 3 });

      this.setText('adv-telemetry-distance', `${mFormatted} m (${kmFormatted} km)`);
      this.setText('adv-telemetry-points', `${this.advPoints.length} titik (${result.coordinates.length} simpul jalan)`);
      this.setText('adv-telemetry-sta', `STA 00+000 ➔ STA 00+${String(result.distanceMeters).padStart(3, '0')}`);

      if (statEl) {
        statEl.className = 'badge badge-green';
        statEl.textContent = '✓ OSRM Road Snapped';
      }
    }
  }

  undoAdvPoint() {
    if (this.advPoints.length === 0) return;
    this.advPoints.pop();
    this.recalculateAdvLinearRoute();
  }

  clearAdvMiniMap() {
    this.advPoints = [];
    this.advCalculatedDistance = 0;
    this.advCalculatedCoordinates = [];

    if (this.advMarkersLayer) this.advMarkersLayer.clearLayers();
    if (this.advPolylineLayer) this.advPolylineLayer.clearLayers();

    this.setText('adv-telemetry-distance', '0 m (0,00 km)');
    this.setText('adv-telemetry-points', '0 titik');
    this.setText('adv-telemetry-sta', 'STA 00+000 ➔ STA 00+000');
    const statEl = document.getElementById('adv-telemetry-status');
    if (statEl) {
      statEl.className = 'badge badge-yellow';
      statEl.textContent = 'Menunggu Titik di Peta';
    }
  }

  // =========================================================================
  // ENTERPRISE SYSTEM SETTINGS & AUDIT WORKSPACE
  // =========================================================================

  openSettingsModal() {
    this.switchView('settings');
  }

  populateSettingsView(settings, segments = [], teams = [], workLogs = []) {
    const s = settings || window.beremApp?.activeSettings || {
      cycles: { freshDays: 5, growthDays: 9, warningDays: 14, cycleDays: 15 },
      colors: { fresh: '#10b981', growth: '#eab308', warning: '#f97316', overdue: '#ef4444', hotspot: '#ec4899' },
      gis: { lineWeight: 6, defaultBasemap: 'satellite', defaultZoom: 13 },
      operational: { dailyProductivityMeter: 100, approvalMode: 'manual' }
    };

    const cycles = s.cycles || {};
    const colors = s.colors || {};
    const gis = s.gis || {};
    const op = s.operational || {};

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el && val !== undefined) el.value = val;
    };

    // Tab 1: Cycles & Colors
    setVal('setting-fresh-days', cycles.freshDays || 5);
    setVal('setting-growth-days', cycles.growthDays || 9);
    setVal('setting-warning-days', cycles.warningDays || 14);
    setVal('setting-cycle-days', cycles.cycleDays || 15);

    setVal('setting-color-fresh', colors.fresh || '#10b981');
    setVal('setting-color-growth', colors.growth || '#eab308');
    setVal('setting-color-warning', colors.warning || '#f97316');
    setVal('setting-color-overdue', colors.overdue || '#ef4444');
    setVal('setting-color-hotspot', colors.hotspot || '#ec4899');

    // Tab 2: GIS & Map
    setVal('setting-line-weight', gis.lineWeight || 6);
    setVal('setting-default-basemap', gis.defaultBasemap || 'satellite');
    setVal('setting-default-zoom', gis.defaultZoom || 13);

    // Tab 3: Operational
    setVal('setting-productivity-target', op.dailyProductivityMeter || 100);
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

    this.updateSettingsPreview();

    // Attach real-time input listeners to update preview bar & road simulator live
    ['setting-fresh-days', 'setting-growth-days', 'setting-warning-days', 'setting-cycle-days',
     'setting-color-fresh', 'setting-color-growth', 'setting-color-warning', 'setting-color-overdue',
     'setting-color-hotspot', 'setting-line-weight', 'setting-productivity-target'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.oninput = () => this.updateSettingsPreview();
        el.onchange = () => this.updateSettingsPreview();
      }
    });
  }

  updateSettingsPreview() {
    const freshDays = parseInt(document.getElementById('setting-fresh-days')?.value) || 5;
    const growthDays = parseInt(document.getElementById('setting-growth-days')?.value) || 9;
    const warningDays = parseInt(document.getElementById('setting-warning-days')?.value) || 14;
    const cycleDays = parseInt(document.getElementById('setting-cycle-days')?.value) || 15;

    const colorFresh = document.getElementById('setting-color-fresh')?.value || '#10b981';
    const colorGrowth = document.getElementById('setting-color-growth')?.value || '#eab308';
    const colorWarning = document.getElementById('setting-color-warning')?.value || '#f97316';
    const colorOverdue = document.getElementById('setting-color-overdue')?.value || '#ef4444';
    const colorHotspot = document.getElementById('setting-color-hotspot')?.value || '#ec4899';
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
    const lenOverdue = Math.max(1, Math.round(cycleDays * 0.35));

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

    const staMid = document.getElementById('preview-sta-mid');
    const staEnd = document.getElementById('preview-sta-end');
    if (staMid) staMid.textContent = `Hari ${growthDays}`;
    if (staEnd) staEnd.textContent = `Hari ≥${cycleDays} (Overdue)`;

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
      simHotspot.style.background = `repeating-linear-gradient(45deg, ${colorHotspot}, ${colorHotspot} 8px, #831843 8px, #831843 16px)`;
      simHotspot.style.boxShadow = `0 0 12px ${colorHotspot}cc`;
    }

    // Dynamic Productivity Network Capacity Calculation
    const activeCrews = (window.beremApp?.activeTeams?.length) || 4;
    const dailyTotalM = targetProd * activeCrews;
    const weeklyTotalKm = (dailyTotalM * 5) / 1000;
    this.setText('lbl-sim-daily-total', `${dailyTotalM.toLocaleString('id-ID')} meter per hari`);
    this.setText('lbl-sim-weekly-total', `${weeklyTotalKm.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} km per minggu`);

    this.updateRadioCardStates();
  }

  stepSetting(id, delta, min, max, step = 1) {
    const el = document.getElementById(id);
    if (!el) return;
    let val = parseFloat(el.value) || 0;
    val += delta * step;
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
    document.querySelectorAll('.deluxe-quick-chip-btn').forEach(btn => {
      btn.classList.toggle('active', btn.textContent.includes(String(val)));
    });
    this.updateSettingsPreview();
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
}
