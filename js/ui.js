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

    // Advanced Linear Segment Creator Mini-GIS State
    this.advMiniMap = null;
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
  }

  setupPopUpSidePanels() {
    const panelUnified = document.getElementById('side-panel-unified');
    const btnClose = document.getElementById('btn-close-unified-panel');
    const btnTabKpi = document.getElementById('btn-tab-kpi');
    const btnTabAnalytics = document.getElementById('btn-tab-analytics');
    const headerTabKpi = document.getElementById('header-tab-kpi');
    const headerTabAnalytics = document.getElementById('header-tab-analytics');

    const tabContentKpi = document.getElementById('tab-content-kpi');
    const tabContentAnalytics = document.getElementById('tab-content-analytics');

    let activeTab = null;

    const setTab = (tabName) => {
      activeTab = tabName;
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
      }
      if (window.beremApp?.map) {
        window.beremApp.map.triggerInvalidateSequence();
      }
    };

    const closePanel = () => {
      panelUnified?.classList.remove('open');
      btnTabKpi?.classList.remove('active');
      btnTabAnalytics?.classList.remove('active');
      activeTab = null;
      if (window.beremApp?.map) {
        window.beremApp.map.triggerInvalidateSequence();
      }
    };

    const togglePanelTab = (tabName) => {
      if (!panelUnified) return;
      const isOpen = panelUnified.classList.contains('open');

      if (isOpen && activeTab === tabName) {
        // Close and hide if clicking the currently active open tab
        closePanel();
      } else {
        // Open panel and switch to the requested tab
        panelUnified.classList.add('open');
        setTab(tabName);
      }
    };

    if (btnTabKpi) btnTabKpi.addEventListener('click', () => togglePanelTab('kpi'));
    if (btnTabAnalytics) btnTabAnalytics.addEventListener('click', () => togglePanelTab('analytics'));

    if (headerTabKpi) headerTabKpi.addEventListener('click', () => setTab('kpi'));
    if (headerTabAnalytics) headerTabAnalytics.addEventListener('click', () => setTab('analytics'));

    if (btnClose) btnClose.addEventListener('click', closePanel);

    this.toggleSidePanelTab = togglePanelTab;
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
      gis: { name: 'Live Web GIS Map', icon: '🌐' },
      kanban: { name: 'Spatial Dispatch & Kanban', icon: '📋' },
      approval: { name: 'QA/QC Verification & Approval Desk', icon: '⚖️' },
      fleet: { name: 'Crew & Fleet Management Hub', icon: '👥' },
      analytics: { name: 'Executive BI & Spatial Analytics', icon: '📊' },
      database: { name: 'Master Road Network Database', icon: '🗄️' },
      audit: { name: 'Audit Trail Ledger', icon: '🛡️' }
    };
    if (breadcrumb) {
      breadcrumb.textContent = viewNames[viewId]?.name || viewId.toUpperCase();
    }
    if (breadcrumbIcon) {
      breadcrumbIcon.textContent = viewNames[viewId]?.icon || '🌐';
    }

    if (this.onViewChange) {
      this.onViewChange(viewId);
    }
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

  // Render View 2: Spatial Dispatcher Kanban Board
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

  // Render View 3: Enhanced QA/QC Approval Desk
  renderApprovalDesk(workLogs) {
    const container = document.getElementById('approval-workspace-list');
    if (!container) return;

    const pendingLogs = workLogs.filter(l => l.status === 'pending_approval');
    const badge = document.getElementById('badge-approval-count');
    if (badge) badge.textContent = pendingLogs.length;

    if (pendingLogs.length === 0) {
      container.innerHTML = `
        <div class="panel-card text-center py-12" style="grid-column: 1 / -1;">
          <div class="text-5xl mb-3">🛡️</div>
          <div class="text-xl font-bold text-white mb-1">Semua Laporan Pengerjaan Tuntas Tervalidasi</div>
          <div class="text-sm text-muted">Tidak ada berkas laporan masuk yang memerlukan tindakan validasi saat ini.</div>
        </div>
      `;
      return;
    }

    container.innerHTML = pendingLogs.map(log => `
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
          <div><strong>GPS Lapangan:</strong> ${log.gpsLat?.toFixed(4)}, ${log.gpsLng?.toFixed(4)} 
            ${log.geofenceValid ? '<span class="text-green font-bold">[Radius Valid ✓]</span>' : '<span class="text-yellow">[Manual]</span>'}
          </div>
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
      // Calculate team stats
      let completedKm = 0;
      let activeTasksCount = 0;
      segments.forEach(s => {
        if ((s.assignedTo || '').includes(team.name.split(' ')[1] || team.name)) {
          if (s.status === 'approved') completedKm += (s.lengthKm || s.lengthMeter / 1000 || 0);
          else if (s.status === 'in_progress' || s.status === 'waiting_approval') activeTasksCount++;
        }
      });

      const efficiency = Math.min(100, Math.round(85 + (completedKm * 4)));

      return `
        <div class="fleet-card">
          <div class="fleet-card-header">
            <div>
              <div class="fleet-name">${team.name}</div>
              <div class="text-xs text-muted">Ketua Regu: <strong>${team.leader}</strong></div>
            </div>
            <span class="badge badge-green">🟢 Siaga</span>
          </div>

          <div class="fleet-stats-grid">
            <div><strong>Personel:</strong> ${team.membersCount} Orang</div>
            <div><strong>Kontak:</strong> ${team.contact}</div>
            <div><strong>Selesai:</strong> <span class="text-green font-mono">${completedKm.toFixed(1)} Km</span></div>
            <div><strong>Tugas Aktif:</strong> <span class="text-yellow font-mono">${activeTasksCount} Segmen</span></div>
            <div style="grid-column: span 2;"><strong>Armada:</strong> ${team.equipment}</div>
          </div>

          <div class="fleet-progress-ring-wrap">
            <div class="text-xs text-secondary">Indeks Efisiensi Kinerja:</div>
            <div class="font-mono text-cyan font-bold">${efficiency}%</div>
          </div>

          <div style="margin-top: auto;">
            <button class="btn-action-primary" style="width: 100%;" onclick="window.beremApp.openAssignModal()">
              📋 Alokasi Tugas Ruas
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  // Render View 6: Master Road Database Table Grid
  renderMasterDatabaseTable(segments) {
    const tbody = document.getElementById('master-database-tbody');
    if (!tbody) return;

    tbody.innerHTML = segments.map(seg => {
      const statusBadge = this.getLogStatusBadge(seg.status);
      const catBadge = this.getCategoryBadge(seg.category);

      return `
        <tr>
          <td class="font-mono text-cyan font-semibold">${seg.id}</td>
          <td><strong class="text-white">${seg.name}</strong></td>
          <td class="font-mono">${seg.staStart}</td>
          <td class="font-mono">${seg.staEnd}</td>
          <td class="font-mono">${(seg.lengthMeter).toLocaleString('id-ID')} m (${(seg.lengthMeter/1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} km)</td>
          <td>${catBadge}</td>
          <td>${statusBadge}</td>
          <td><span class="text-slate-200">${seg.assignedTo || 'Belum Ditugaskan'}</span></td>
          <td class="font-mono text-xs">${seg.lastUpdate || '-'}</td>
          <td class="text-right">
            <button class="btn-table-action" onclick="window.beremApp.openSegmentModal('${seg.id}')" title="Inspeksi Detail">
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

  // Render View 7: Audit Trail Ledger
  renderAuditTrail(auditLogs) {
    const container = document.getElementById('audit-timeline-container');
    if (!container) return;

    if (!auditLogs || auditLogs.length === 0) {
      container.innerHTML = `<div class="text-center text-muted py-6">Belum ada riwayat audit.</div>`;
      return;
    }

    container.innerHTML = auditLogs.map(log => `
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

  // Update Core KPIs
  updateKPIs(segments, workLogs) {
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

    const badgeEl = document.getElementById('header-approval-badge');
    if (badgeEl) {
      badgeEl.textContent = pendingApprovalLogs.length;
      badgeEl.style.display = pendingApprovalLogs.length > 0 ? 'inline-flex' : 'none';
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
          <td class="font-mono text-cyan">${log.id}</td>
          <td>
            <div class="font-semibold text-white">${log.segmentName || 'Ruas Jalan'}</div>
            <div class="text-xs text-muted">${log.staClaim || '-'}</div>
          </td>
          <td>${categoryBadge}</td>
          <td><span class="text-slate-200 font-medium">${log.teamName || '-'}</span></td>
          <td class="font-mono">${(log.distanceMeters || 0).toLocaleString('id-ID')} m</td>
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
    switch (category) {
      case 'Potong Rumput': return '<span class="badge badge-cat-grass">🌱 Rumput</span>';
      case 'Bersih Lumut': return '<span class="badge badge-cat-moss">🧪 Lumut</span>';
      case 'Angkut Sampah': return '<span class="badge badge-cat-trash">🗑️ Sampah</span>';
      default: return `<span class="badge badge-neutral">${category}</span>`;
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

  openRoadDetailSidePanel(seg, isLocked = false) {
    if (!seg) return;
    const panel = document.getElementById('side-panel-road-detail');
    if (!panel) return;

    this.roadDetailLocked = isLocked;
    this.currentInspectedSegId = seg.id;

    // Close unified analytics panel if open
    const unifiedPanel = document.getElementById('side-panel-unified');
    if (unifiedPanel) unifiedPanel.classList.remove('open');

    // Populate data
    this.setText('sp-detail-id', seg.id);
    this.setText('sp-detail-name', seg.name);
    this.setText('sp-detail-roadname', seg.roadName || seg.name);
    
    const statusEl = document.getElementById('sp-detail-status');
    if (statusEl) {
      statusEl.outerHTML = `<span id="sp-detail-status">${this.getLogStatusBadge(seg.status)}</span>`;
    }

    this.setText('sp-detail-sta', `${seg.staStart} ➔ ${seg.staEnd}`);
    const kmText = (seg.lengthMeter / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
    this.setText('sp-detail-length', `${seg.lengthMeter.toLocaleString('id-ID')} m (${kmText} km)`);
    this.setText('sp-detail-team', seg.assignedTo || 'Belum Ditugaskan');
    this.setText('sp-detail-updated', seg.lastUpdate || '-');
    this.setText('sp-detail-remarks', seg.remarks || 'Kondisi bahu jalan siap pemeliharaan rutin.');

    // Render activities
    const actsContainer = document.getElementById('sp-detail-activities');
    if (actsContainer) {
      const acts = seg.activities && seg.activities.length > 0 
        ? seg.activities 
        : (seg.category ? [seg.category] : ['Potong Rumput']);
      actsContainer.innerHTML = acts.map(act => `<span class="badge badge-emerald">🌿 ${act}</span>`).join('');
    }

    // Render photo slider
    const sliderContainer = document.getElementById('sp-detail-slider-container');
    if (sliderContainer) {
      sliderContainer.innerHTML = this.createInteractiveSliderHTML(seg.beforePhoto, seg.afterPhoto, 190);
    }

    // Connect Focus and Assign buttons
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
      <option value="${t.id}">${t.name} - Ketua: ${t.leader} (${t.membersCount} Personel)</option>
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

    teamSelect.innerHTML = teams.map(t => `<option value="${t.name}">${t.name} (${t.leader})</option>`).join('');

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
    const btnUndo = document.getElementById('btn-adv-map-undo');
    const btnClear = document.getElementById('btn-adv-map-clear');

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

      L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        maxZoom: 20,
        subdomains: 'abcd',
        attribution: '&copy; CartoDB'
      }).addTo(this.advMiniMap);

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

  openAddSegmentModal() {
    // Reset form fields
    const nameInput = document.getElementById('adv-seg-name');
    const remarksInput = document.getElementById('adv-seg-remarks');
    if (nameInput) nameInput.value = '';
    if (remarksInput) remarksInput.value = '';

    // Reset activities to Potong Rumput default
    document.querySelectorAll('input[name="adv-activity"]').forEach(cb => {
      cb.checked = (cb.value === 'Potong Rumput');
    });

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
}
