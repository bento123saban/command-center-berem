/**
 * command-palette.js - Global Enterprise Command Palette (Ctrl + K)
 * Keyboard-driven navigation, instant omni-search, and quick actions.
 */

import { api } from './api.js';

export class CommandPalette {
  constructor(appInstance) {
    this.app = appInstance;
    this.isOpen = false;
    this.selectedIndex = 0;
    this.items = [];
    this.filteredItems = [];
    this.backdrop = null;
    this.input = null;
    this.resultsContainer = null;
  }

  init() {
    this.backdrop = document.getElementById('command-palette-backdrop');
    this.input = document.getElementById('palette-search-input');
    this.resultsContainer = document.getElementById('palette-results-list');

    if (!this.backdrop || !this.input || !this.resultsContainer) return;

    // Keyboard Shortcuts listener
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.toggle();
      } else if (e.key === 'Escape' && this.isOpen) {
        this.close();
      } else if (this.isOpen) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          this.moveSelection(1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          this.moveSelection(-1);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          this.executeSelected();
        }
      }
    });

    // Close on backdrop click
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close();
    });

    // Input search typing
    this.input.addEventListener('input', () => {
      this.filter(this.input.value);
    });

    // Header Trigger button
    const triggerBtn = document.getElementById('btn-open-palette');
    if (triggerBtn) {
      triggerBtn.addEventListener('click', () => this.open());
    }
  }

  async buildIndex() {
    const segments = await api.getSegments();
    const teams = await api.getTeams();

    this.items = [
      // Quick Navigation Commands
      { icon: '🌐', title: 'Navigasi: Live Web GIS Command Center', cat: 'Navigasi', action: () => this.app.switchView('gis') },
      { icon: '📋', title: 'Navigasi: Spatial Dispatcher & Task Kanban', cat: 'Navigasi', action: () => this.app.switchView('kanban') },
      { icon: '⚖️', title: 'Navigasi: QA/QC Verification & Approval Desk', cat: 'Navigasi', action: () => this.app.switchView('approval') },
      { icon: '👥', title: 'Navigasi: Crew & Fleet Management Hub', cat: 'Navigasi', action: () => this.app.switchView('fleet') },
      { icon: '📊', title: 'Navigasi: Executive BI & Spatial Analytics', cat: 'Navigasi', action: () => this.app.switchView('analytics') },
      { icon: '📝', title: 'Navigasi: Jurnal Log Kerja Lapangan (Data Tabular & Verifikasi)', cat: 'Navigasi', action: () => this.app.switchView('worklogs') },
      { icon: '🗄️', title: 'Navigasi: Master Road Database (CRUD)', cat: 'Navigasi', action: () => this.app.switchView('database') },
      { icon: '🛡️', title: 'Navigasi: Audit Trail Ledger', cat: 'Navigasi', action: () => this.app.switchView('audit') },
      { icon: '⚙️', title: 'Pengaturan: Konfigurasi Sistem & Siklus Degradasi GIS', cat: 'Pengaturan', action: () => this.app.openSettingsModal() },

      // Quick Actions
      { icon: '📊', title: 'Panel: Buka Target & Capaian (Side Panel Kanan)', cat: 'Panel GIS', action: () => { this.app.switchView('gis'); (document.getElementById('btn-tab-unified') || document.getElementById('btn-tab-kpi'))?.click(); } },
      { icon: '📈', title: 'Panel: Buka Analisis & Status (Side Panel Kanan)', cat: 'Panel GIS', action: () => { this.app.switchView('gis'); document.getElementById('btn-tab-analytics')?.click(); } },
      { icon: '➕', title: 'Tindakan: Tambah Ruas Jalan Baru (Web GIS & OSRM/Overpass)', cat: 'Aksi Cepat', action: () => this.app.openNewSegmentModal() },
      { icon: '🚀', title: 'Tindakan: Terbitkan Penugasan Ruas Baru', cat: 'Aksi Cepat', action: () => this.app.openAssignModal() },
      { icon: '📱', title: 'Tindakan: + Input Log Lapangan Baru', cat: 'Aksi Cepat', action: () => this.app.openPetugasSimulatorModal() },
      { icon: '⚖️', title: 'Tindakan: Buka Meja Validasi Laporan', cat: 'Aksi Cepat', action: () => this.app.openApprovalDeskModal() },
      { icon: '🖨️', title: 'Ekspor: Cetak Laporan / PDF Eksekutif', cat: 'Ekspor', action: () => this.app.exportToPrintPDF() },
      { icon: '📊', title: 'Ekspor: Unduh Lembar Kerja Excel / CSV', cat: 'Ekspor', action: () => this.app.exportToCSV() },
      { icon: '🗺️', title: 'Ekspor: Unduh Dataset Spasial GeoJSON', cat: 'Ekspor', action: () => this.app.exportToGeoJSON() },
      { icon: '☁️', title: 'Sistem: Push Master Dataset (4 Regu, 20 Ruas) ke Cloudflare Server', cat: 'Sistem', action: () => this.app.pushMasterDataToServer() },
      { icon: '🔄', title: 'Sistem: Reset Database ke Kondisi Default', cat: 'Sistem', action: () => api.resetData() }
    ];

    // Add segments to omni-search
    segments.forEach(s => {
      this.items.push({
        icon: '🛣️',
        title: `${s.name} (${s.staStart} - ${s.staEnd})`,
        cat: `Ruas [${s.status.toUpperCase()}]`,
        action: () => {
          this.app.switchView('gis');
          setTimeout(() => {
            this.app.map.highlightSegment(s.id);
            this.app.openSegmentModal(s.id);
          }, 200);
        }
      });
    });

    // Add teams
    teams.forEach(t => {
      this.items.push({
        icon: '👥',
        title: `Filter Regu: ${t.name} (Ketua: ${t.leader})`,
        cat: 'Regu',
        action: () => {
          this.app.filterEngine.setFilter('team', t.name.split(' ')[1] || t.name);
          this.app.ui.showToast(`Filter diterapkan: ${t.name}`, 'info');
        }
      });
    });

    this.filteredItems = [...this.items];
  }

  async open() {
    await this.buildIndex();
    this.isOpen = true;
    this.backdrop.classList.add('active');
    this.input.value = '';
    this.selectedIndex = 0;
    this.filter('');
    setTimeout(() => this.input.focus(), 50);
  }

  close() {
    this.isOpen = false;
    this.backdrop.classList.remove('active');
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  fuzzyMatch(text, token) {
    const t = text.toLowerCase();
    const tok = token.toLowerCase();
    if (t.includes(tok)) return true;
    if (tok.length < 4) return false;

    // Typo-tolerant comparison against words
    const words = t.split(/[\s,()\-/[\]]+/);
    for (const w of words) {
      if (Math.abs(w.length - tok.length) <= 1) {
        let diff = 0;
        let pIdx = 0, wIdx = 0;
        while (pIdx < tok.length && wIdx < w.length) {
          if (tok[pIdx] !== w[wIdx]) {
            diff++;
            if (diff > 1) break;
            if (tok.length > w.length) pIdx++;
            else if (w.length > tok.length) wIdx++;
            else { pIdx++; wIdx++; }
          } else {
            pIdx++;
            wIdx++;
          }
        }
        diff += (tok.length - pIdx) + (w.length - wIdx);
        if (diff <= 1) return true;
      }
    }
    return false;
  }

  filter(query) {
    const q = query.toLowerCase().trim();
    if (!q) {
      this.filteredItems = [...this.items];
    } else {
      const tokens = q.split(/\s+/).filter(Boolean);
      const scoredItems = [];

      for (const item of this.items) {
        const fullText = `${item.title} ${item.cat}`;
        const fullTextLower = fullText.toLowerCase();

        // Exact full phrase match
        if (fullTextLower.includes(q)) {
          const isPrefix = item.title.toLowerCase().startsWith(q);
          scoredItems.push({ item, score: isPrefix ? 100 : 80 });
          continue;
        }

        // Multi-token match with fuzzy tolerance
        const allTokensMatch = tokens.every(tok => this.fuzzyMatch(fullText, tok));
        if (allTokensMatch) {
          scoredItems.push({ item, score: 50 });
        }
      }

      scoredItems.sort((a, b) => b.score - a.score);
      this.filteredItems = scoredItems.map(si => si.item);
    }
    this.selectedIndex = 0;
    this.renderResults();
  }

  moveSelection(delta) {
    if (this.filteredItems.length === 0) return;
    this.selectedIndex = (this.selectedIndex + delta + this.filteredItems.length) % this.filteredItems.length;
    this.renderResults();

    const selectedEl = this.resultsContainer.querySelector('.palette-item.selected');
    if (selectedEl) selectedEl.scrollIntoView({ block: 'nearest' });
  }

  executeSelected() {
    if (this.filteredItems.length > 0 && this.filteredItems[this.selectedIndex]) {
      const item = this.filteredItems[this.selectedIndex];
      this.close();
      item.action();
    }
  }

  renderResults() {
    if (this.filteredItems.length === 0) {
      this.resultsContainer.innerHTML = `
        <div class="text-center py-6 text-muted text-sm">
          Tidak ditemukan perintah atau ruas jalan untuk "${this.input.value}"
        </div>
      `;
      return;
    }

    this.resultsContainer.innerHTML = this.filteredItems.map((item, idx) => `
      <div class="palette-item ${idx === this.selectedIndex ? 'selected' : ''}" data-idx="${idx}">
        <span class="palette-item-icon">${item.icon}</span>
        <span class="palette-item-title">${item.title}</span>
        <span class="palette-item-meta">${item.cat}</span>
      </div>
    `).join('');

    this.resultsContainer.querySelectorAll('.palette-item').forEach(el => {
      el.addEventListener('click', () => {
        const idx = parseInt(el.getAttribute('data-idx'));
        this.selectedIndex = idx;
        this.executeSelected();
      });
    });
  }
}
