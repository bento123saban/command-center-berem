/**
 * filter-engine.js - Off-Canvas Cross-Filtering & Geospatial Bounding Filter
 * Implements Multi-facet filtering, Spatial Polygon intersection, and Active Filter Chips.
 */

export class FilterEngine {
  constructor(onFilterChange) {
    this.onFilterChange = onFilterChange;
    this.filters = {
      roadType: 'all',
      team: 'all',
      category: 'all',
      status: 'all',
      dateStart: '',
      dateEnd: '',
      keyword: '',
      spatialBounds: null
    };
  }

  setFilter(key, value) {
    this.filters[key] = value;
    if (this.onFilterChange) {
      this.onFilterChange(this.filters);
    }
  }

  setSpatialBounds(bounds) {
    this.filters.spatialBounds = bounds;
    if (this.onFilterChange) {
      this.onFilterChange(this.filters);
    }
  }

  clearSpatialBounds() {
    this.filters.spatialBounds = null;
    if (this.onFilterChange) {
      this.onFilterChange(this.filters);
    }
  }

  resetAllFilters() {
    this.filters = {
      roadType: 'all',
      team: 'all',
      category: 'all',
      status: 'all',
      dateStart: '',
      dateEnd: '',
      keyword: '',
      spatialBounds: null
    };
    if (this.onFilterChange) {
      this.onFilterChange(this.filters);
    }
  }

  hasActiveFilters() {
    return (
      (this.filters.roadType && this.filters.roadType !== 'all') ||
      this.filters.team !== 'all' ||
      this.filters.category !== 'all' ||
      this.filters.status !== 'all' ||
      !!this.filters.dateStart ||
      !!this.filters.dateEnd ||
      !!this.filters.keyword ||
      !!this.filters.spatialBounds
    );
  }

  apply(segments, workLogs) {
    // 1. Filter Segments
    const filteredSegments = segments.filter(seg => {
      // Road Type / Peruntukan Jalur filter (Rutin vs Non-Rutin)
      if (this.filters.roadType && this.filters.roadType !== 'all') {
        const isRoutine = !seg.roadType || seg.roadType === 'routine';
        if (this.filters.roadType === 'routine' && !isRoutine) return false;
        if (this.filters.roadType === 'non_routine' && isRoutine) return false;
      }

      // Team filter
      if (this.filters.team !== 'all') {
        const assigned = (seg.assignedTo || '').toLowerCase();
        if (!assigned.includes(this.filters.team.toLowerCase())) return false;
      }

      // Category filter
      if (this.filters.category !== 'all') {
        if (seg.category !== this.filters.category) return false;
      }

      // Status filter
      if (this.filters.status !== 'all') {
        if (this.filters.status === 'in_progress_all') {
          if (seg.status !== 'in_progress' && seg.status !== 'waiting_approval') return false;
        } else if (seg.status !== this.filters.status) {
          return false;
        }
      }

      // Keyword / Search filter (Search in segment name or ID)
      if (this.filters.keyword) {
        const kw = this.filters.keyword.toLowerCase().trim();
        const matchName = (seg.name || '').toLowerCase().includes(kw);
        const matchId = (seg.id || '').toLowerCase().includes(kw);
        if (!matchName && !matchId) return false;
      }

      // Spatial Bounding Box Filter
      if (this.filters.spatialBounds) {
        const bounds = this.filters.spatialBounds;
        const coords = seg.coordinates || [];
        const isInside = coords.some(([lat, lng]) => {
          if (window.L && bounds instanceof L.LatLngBounds) {
            return bounds.contains(L.latLng(lat, lng));
          }
          return false;
        });
        if (!isInside) return false;
      }

      return true;
    });

    const segmentRoadTypeMap = new Map();
    (segments || []).forEach(s => {
      segmentRoadTypeMap.set(String(s.id), s.roadType || 'routine');
    });

    // 2. Filter Work Logs
    const filteredLogs = workLogs.filter(log => {
      // Road Type filter based on segment
      if (this.filters.roadType && this.filters.roadType !== 'all') {
        const segType = segmentRoadTypeMap.get(String(log.segmentId)) || 'routine';
        if (this.filters.roadType === 'routine' && segType !== 'routine') return false;
        if (this.filters.roadType === 'non_routine' && segType !== 'non_routine') return false;
      }

      // Team
      if (this.filters.team !== 'all') {
        const team = (log.teamName || '').toLowerCase();
        if (!team.includes(this.filters.team.toLowerCase())) return false;
      }

      // Category
      if (this.filters.category !== 'all') {
        if (log.category !== this.filters.category) return false;
      }

      // Status
      if (this.filters.status !== 'all') {
        if (this.filters.status === 'approved' && log.status !== 'approved') return false;
        if (this.filters.status === 'waiting_approval' && log.status !== 'pending_approval') return false;
      }

      // Date Range
      if (this.filters.dateStart) {
        const logDate = (log.startTime || '').split(' ')[0];
        if (logDate && logDate < this.filters.dateStart) return false;
      }
      if (this.filters.dateEnd) {
        const logDate = (log.startTime || '').split(' ')[0];
        if (logDate && logDate > this.filters.dateEnd) return false;
      }

      // Keyword
      if (this.filters.keyword) {
        const kw = this.filters.keyword.toLowerCase().trim();
        const matchSeg = (log.segmentName || '').toLowerCase().includes(kw);
        const matchSta = (log.staClaim || '').toLowerCase().includes(kw);
        const matchTeam = (log.teamName || '').toLowerCase().includes(kw);
        if (!matchSeg && !matchSta && !matchTeam) return false;
      }

      // Spatial Bounding Box (check log GPS coord)
      if (this.filters.spatialBounds && log.gpsLat && log.gpsLng) {
        if (window.L && this.filters.spatialBounds instanceof L.LatLngBounds) {
          if (!this.filters.spatialBounds.contains(L.latLng(log.gpsLat, log.gpsLng))) {
            return false;
          }
        }
      }

      return true;
    });

    return {
      filteredSegments,
      filteredLogs,
      activeFiltersCount: this.countActiveFilters()
    };
  }

  countActiveFilters() {
    let count = 0;
    if (this.filters.roadType && this.filters.roadType !== 'all') count++;
    if (this.filters.team !== 'all') count++;
    if (this.filters.category !== 'all') count++;
    if (this.filters.status !== 'all') count++;
    if (this.filters.dateStart || this.filters.dateEnd) count++;
    if (this.filters.keyword) count++;
    if (this.filters.spatialBounds) count++;
    return count;
  }

  renderActiveChips(containerEl, onClearFilter, onClearAll) {
    if (!containerEl) return;

    if (!this.hasActiveFilters()) {
      containerEl.innerHTML = '';
      containerEl.style.display = 'none';
      return;
    }

    containerEl.style.display = 'flex';
    const chips = [];

    if (this.filters.roadType && this.filters.roadType !== 'all') {
      const roadTypeLabels = {
        routine: '🔄 Jalur Rutin',
        non_routine: '⚡ Jalur Non-Rutin'
      };
      chips.push(`
        <div class="filter-chip">
          <span>🛣️ ${roadTypeLabels[this.filters.roadType] || this.filters.roadType}</span>
          <button type="button" class="chip-remove" onclick="window.beremFilter.removeChip('roadType')">&times;</button>
        </div>
      `);
    }

    if (this.filters.team !== 'all') {
      chips.push(`
        <div class="filter-chip">
          <span>👥 Regu: ${this.filters.team}</span>
          <button type="button" class="chip-remove" onclick="window.beremFilter.removeChip('team')">&times;</button>
        </div>
      `);
    }

    if (this.filters.category !== 'all') {
      chips.push(`
        <div class="filter-chip">
          <span>🛠️ ${this.filters.category}</span>
          <button type="button" class="chip-remove" onclick="window.beremFilter.removeChip('category')">&times;</button>
        </div>
      `);
    }

    if (this.filters.status !== 'all') {
      const statusNames = {
        approved: '✓ Selesai Valid',
        in_progress: '⚡ Sedang Dikerjakan',
        waiting_approval: '⏳ Menunggu Approval',
        pending: '⚠️ Belum Ditangani'
      };
      chips.push(`
        <div class="filter-chip">
          <span>📊 Status: ${statusNames[this.filters.status] || this.filters.status}</span>
          <button type="button" class="chip-remove" onclick="window.beremFilter.removeChip('status')">&times;</button>
        </div>
      `);
    }

    if (this.filters.keyword) {
      chips.push(`
        <div class="filter-chip">
          <span>🔍 "${this.filters.keyword}"</span>
          <button type="button" class="chip-remove" onclick="window.beremFilter.removeChip('keyword')">&times;</button>
        </div>
      `);
    }

    if (this.filters.dateStart || this.filters.dateEnd) {
      chips.push(`
        <div class="filter-chip">
          <span>📅 ${this.filters.dateStart || 'Awal'} s/d ${this.filters.dateEnd || 'Akhir'}</span>
          <button type="button" class="chip-remove" onclick="window.beremFilter.removeChip('date')">&times;</button>
        </div>
      `);
    }

    if (this.filters.spatialBounds) {
      chips.push(`
        <div class="filter-chip spatial-chip">
          <span>📐 Area Spasial Aktif</span>
          <button type="button" class="chip-remove" onclick="window.beremFilter.removeChip('spatialBounds')">&times;</button>
        </div>
      `);
    }

    chips.push(`
      <button type="button" class="btn-clear-all-chips" onclick="window.beremFilter.clearAll()">
        ✕ Reset Semua Filter
      </button>
    `);

    containerEl.innerHTML = chips.join('');
  }
}
