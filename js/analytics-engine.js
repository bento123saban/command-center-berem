/**
 * analytics-engine.js - Universal Calculation & Analytics Engine for Command Center Berem
 * 
 * Single Source of Truth (SSOT) for all mathematical, geospatial, SLD partitioning,
 * workday burndown projections, grass degradation cycles, and chart data formatting.
 * 
 * Ensures 100% consistency across Admin Portal, Executive Dashboard, and Supervisor Portal.
 */

export class BeremAnalyticsEngine {
  constructor(options = {}) {
    this.freshDays = 15;
    this.growthDays = 20;
    this.warningDays = 25;
    this.cycleDays = 30;
    this.defaultCycleDays = 30;
    this.defaultToleranceMeters = 10;
    
    // Status color palette (consistent across maps, charts, and SLDs)
    this.statusColors = {
      prima: '#10b981',    // Fresh / Bersih
      terawat: '#eab308',  // Growth / Terawat
      waspada: '#f97316',  // Warning / Waspada
      kritis: '#ef4444',   // Overdue / Kritis
      hotspot: '#ec4899',  // Hotspot Urgensi
      pending: '#a855f7'   // Menunggu Approval (Ungu)
    };

    this._cache = new Map();

    if (options.settings) {
      this.setSystemSettings(options.settings);
    }
  }

  /**
   * Mengintegrasikan konfigurasi parameter enterprise dari Admin (IndexedDB / Cloudflare KV)
   * sebagai Single Source of Truth (SSOT).
   */
  setSystemSettings(settings) {
    if (!settings) return;
    this.systemSettings = settings;

    const dc = settings.degradationCycles || settings.cycles || {};
    if (dc.freshDays != null) this.freshDays = Math.max(1, Number(dc.freshDays));
    if (dc.growthDays != null) this.growthDays = Math.max(this.freshDays + 1, Number(dc.growthDays));
    if (dc.warningDays != null) this.warningDays = Math.max(this.growthDays + 1, Number(dc.warningDays));
    if (dc.cycleDays != null) {
      this.cycleDays = Math.max(this.warningDays + 1, Number(dc.cycleDays));
      this.defaultCycleDays = this.cycleDays;
    }

    const colors = settings.colors || {};
    if (colors.fresh) this.statusColors.prima = colors.fresh;
    if (colors.growth) this.statusColors.terawat = colors.growth;
    if (colors.warning) this.statusColors.waspada = colors.warning;
    if (colors.overdue) this.statusColors.kritis = colors.overdue;
    if (colors.hotspot) this.statusColors.hotspot = colors.hotspot;

    const op = settings.operational || {};
    if (op.geofenceRadiusMeter != null) {
      this.defaultToleranceMeters = Number(op.geofenceRadiusMeter);
    }

    this.clearCache();
  }

  clearCache() {
    this._cache.clear();
  }

  // 1. GEOSPATIAL & GEOMETRY CALCULATIONS
  calculateDistanceMeters(lat1, lon1, lat2, lon2) {
    if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return 0;
    const nLat1 = Number(lat1);
    const nLon1 = Number(lon1);
    const nLat2 = Number(lat2);
    const nLon2 = Number(lon2);
    if (isNaN(nLat1) || isNaN(nLon1) || isNaN(nLat2) || isNaN(nLon2)) return 0;
    const R = 6371000;
    const dLat = (nLat2 - nLat1) * Math.PI / 180;
    const dLon = (nLon2 - nLon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(nLat1 * Math.PI / 180) * Math.cos(nLat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  calculateBearingDegrees(lat1, lon1, lat2, lon2) {
    const toRad = Math.PI / 180;
    const toDeg = 180 / Math.PI;
    const y = Math.sin((lon2 - lon1) * toRad) * Math.cos(lat2 * toRad);
    const x = Math.cos(lat1 * toRad) * Math.sin(lat2 * toRad) -
              Math.sin(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.cos((lon2 - lon1) * toRad);
    return (Math.atan2(y, x) * toDeg + 360) % 360;
  }

  normalizeGeoCoordinates(coords) {
    if (!Array.isArray(coords)) return [];
    const normalized = [];
    for (const pt of coords) {
      if (!pt) continue;
      let lat, lng;
      if (Array.isArray(pt)) {
        lat = Number(pt[0]);
        lng = Number(pt[1]);
      } else if (typeof pt === 'object') {
        lat = Number(pt.lat ?? pt.latitude);
        lng = Number(pt.lng ?? pt.lon ?? pt.longitude);
      }
      if (isNaN(lat) || isNaN(lng)) continue;
      // Auto-detect GeoJSON [lng, lat] vs Leaflet [lat, lng]
      if (lat > 90 && lng < 20 && lng > -20) {
        const tmp = lat; lat = lng; lng = tmp;
      }
      normalized.push([lat, lng]);
    }
    return normalized;
  }

  getDistanceToPolylineMeters(lat, lng, rawRoadCoords) {
    const roadCoords = this.normalizeGeoCoordinates(rawRoadCoords);
    if (!roadCoords || roadCoords.length === 0) return { distance: 0, closestPoint: [lat, lng] };
    if (roadCoords.length === 1) {
      const dist = this.calculateDistanceMeters(lat, lng, roadCoords[0][0], roadCoords[0][1]);
      return { distance: dist, closestPoint: roadCoords[0] };
    }

    // 1. Overall Polyline Bounding Box Pre-Check (Early Exit untuk titik di luar koridor)
    let polyMinLat = Infinity, polyMaxLat = -Infinity, polyMinLng = Infinity, polyMaxLng = -Infinity;
    for (let i = 0; i < roadCoords.length; i++) {
      const ptLat = roadCoords[i][0], ptLng = roadCoords[i][1];
      if (ptLat < polyMinLat) polyMinLat = ptLat;
      if (ptLat > polyMaxLat) polyMaxLat = ptLat;
      if (ptLng < polyMinLng) polyMinLng = ptLng;
      if (ptLng > polyMaxLng) polyMaxLng = ptLng;
    }
    const corridorMargin = 0.012; // ~1.3km margin
    if (lat < polyMinLat - corridorMargin || lat > polyMaxLat + corridorMargin ||
        lng < polyMinLng - corridorMargin || lng > polyMaxLng + corridorMargin) {
      const dStart = this.calculateDistanceMeters(lat, lng, roadCoords[0][0], roadCoords[0][1]);
      const dEnd = this.calculateDistanceMeters(lat, lng, roadCoords[roadCoords.length - 1][0], roadCoords[roadCoords.length - 1][1]);
      return dStart < dEnd ? { distance: dStart, closestPoint: roadCoords[0] } : { distance: dEnd, closestPoint: roadCoords[roadCoords.length - 1] };
    }

    const R = 6371000;
    const toRad = Math.PI / 180;
    let minDistance = Infinity;
    let closestPoint = null;

    for (let i = 1; i < roadCoords.length; i++) {
      const aLat = roadCoords[i - 1][0];
      const aLng = roadCoords[i - 1][1];
      const bLat = roadCoords[i][0];
      const bLng = roadCoords[i][1];

      // 2. Segment Bounding Box Fast Filter (Skip sub-segmen jauh tanpa kalkulasi trigonometri berat)
      const segMargin = 0.005; // ~550m
      const minSegLat = Math.min(aLat, bLat) - segMargin;
      const maxSegLat = Math.max(aLat, bLat) + segMargin;
      const minSegLng = Math.min(aLng, bLng) - segMargin;
      const maxSegLng = Math.max(aLng, bLng) + segMargin;
      if (lat < minSegLat || lat > maxSegLat || lng < minSegLng || lng > maxSegLng) {
        continue;
      }

      const segLen = this.calculateDistanceMeters(aLat, aLng, bLat, bLng);
      if (segLen === 0) {
        const d = this.calculateDistanceMeters(lat, lng, aLat, aLng);
        if (d < minDistance) {
          minDistance = d;
          closestPoint = [aLat, aLng];
        }
        continue;
      }

      // Geodesic Great-Circle Cross-Track Calculation (Aviation Formulary standard)
      const d13 = this.calculateDistanceMeters(aLat, aLng, lat, lng);
      const theta13 = this.calculateBearingDegrees(aLat, aLng, lat, lng) * toRad;
      const theta12 = this.calculateBearingDegrees(aLat, aLng, bLat, bLng) * toRad;
      const deltaTheta = theta13 - theta12;

      const dXt = Math.asin(Math.sin(d13 / R) * Math.sin(deltaTheta)) * R;
      const cosArg = Math.max(-1, Math.min(1, Math.cos(d13 / R) / Math.cos(dXt / R)));
      const dAt = Math.acos(cosArg) * R;

      let dist, projLat, projLng;

      if (Math.cos(deltaTheta) < 0 || isNaN(dAt)) {
        // Titik berada di belakang verteks A
        dist = d13;
        projLat = aLat;
        projLng = aLng;
      } else if (dAt > segLen) {
        // Titik berada melewati verteks B
        dist = this.calculateDistanceMeters(lat, lng, bLat, bLng);
        projLat = bLat;
        projLng = bLng;
      } else {
        // Proyeksi tegak lurus jatuh tepat di atas segmen AB
        dist = Math.abs(dXt);
        const fraction = Math.max(0, Math.min(1, dAt / segLen));
        projLat = aLat + fraction * (bLat - aLat);
        projLng = aLng + fraction * (bLng - aLng);
      }

      if (dist < minDistance) {
        minDistance = dist;
        closestPoint = [projLat, projLng];
      }
    }

    // Fallback jika seluruh subsegmen terlewati
    if (minDistance === Infinity) {
      const dStart = this.calculateDistanceMeters(lat, lng, roadCoords[0][0], roadCoords[0][1]);
      return { distance: dStart, closestPoint: roadCoords[0] };
    }

    return { distance: minDistance, closestPoint };
  }

  validateCoordinateOnSegment(lat, lng, segment, toleranceMeters = 200) {
    if (lat == null || lng == null || isNaN(lat) || isNaN(lng)) {
      return { valid: false, distance: Infinity, tolerance: toleranceMeters, reason: 'invalid_coords' };
    }
    
    // Multi-source candidates dari objek segment
    const geometryCandidates = [];
    if (segment) {
      if (Array.isArray(segment.coordinates) && segment.coordinates.length > 0) {
        geometryCandidates.push(segment.coordinates);
      }
      if (segment.geojson?.geometry?.coordinates && Array.isArray(segment.geojson.geometry.coordinates)) {
        geometryCandidates.push(segment.geojson.geometry.coordinates);
      }
      if (Array.isArray(segment.waypoints) && segment.waypoints.length > 0) {
        geometryCandidates.push(segment.waypoints);
      }
    }

    if (geometryCandidates.length === 0) {
      return { valid: true, distance: 0, tolerance: toleranceMeters, noRoadCoords: true, seg: segment };
    }

    let minDistance = Infinity;
    let bestClosestPoint = null;

    for (const candCoords of geometryCandidates) {
      const { distance, closestPoint } = this.getDistanceToPolylineMeters(Number(lat), Number(lng), candCoords);
      if (distance < minDistance) {
        minDistance = distance;
        bestClosestPoint = closestPoint;
      }
    }

    const isValid = minDistance <= toleranceMeters;
    return { valid: isValid, distance: minDistance, tolerance: toleranceMeters, closestPoint: bestClosestPoint, seg: segment };
  }

  getMeterPositionOnRoad(point, roadCoords, totalLen) {
    if (!point || !roadCoords || roadCoords.length < 2) return 0;
    const pLat = Array.isArray(point) ? point[0] : point.lat;
    const pLng = Array.isArray(point) ? point[1] : point.lng;
    if (pLat == null || pLng == null || isNaN(pLat) || isNaN(pLng)) return 0;
    let totalCalc = 0;
    const cumDist = [0];
    for (let i = 1; i < roadCoords.length; i++) {
      const d = this.calculateDistanceMeters(roadCoords[i - 1][0], roadCoords[i - 1][1], roadCoords[i][0], roadCoords[i][1]);
      totalCalc += d;
      cumDist.push(totalCalc);
    }
    if (totalCalc <= 0) return 0;
    const roadLen = Math.max(1, totalLen || totalCalc);
    const scale = roadLen / totalCalc;
    let bestMeter = 0;
    let minDistanceToSegment = Infinity;
    for (let i = 1; i < roadCoords.length; i++) {
      const a = roadCoords[i - 1];
      const b = roadCoords[i];
      const dx = b[1] - a[1];
      const dy = b[0] - a[0];
      const segLenSq = dx * dx + dy * dy;
      let t = 0;
      if (segLenSq > 0) {
        t = ((pLng - a[1]) * dx + (pLat - a[0]) * dy) / segLenSq;
        t = Math.max(0, Math.min(1, t));
      }
      const projLat = a[0] + t * dy;
      const projLng = a[1] + t * dx;
      const distToProj = this.calculateDistanceMeters(pLat, pLng, projLat, projLng);
      if (distToProj < minDistanceToSegment) {
        minDistanceToSegment = distToProj;
        const segMeter = (cumDist[i - 1] + (cumDist[i] - cumDist[i - 1]) * t) * scale;
        bestMeter = Math.max(0, Math.min(roadLen, segMeter));
      }
    }
    return bestMeter;
  }

  sliceCoordinatesByMeters(roadCoords, startM, endM, totalLen) {
    if (!roadCoords || roadCoords.length < 2) return roadCoords;
    if (startM >= endM) return [roadCoords[0], roadCoords[roadCoords.length - 1]];
    let totalCalc = 0;
    const cumDist = [0];
    for (let i = 1; i < roadCoords.length; i++) {
      const d = this.calculateDistanceMeters(roadCoords[i - 1][0], roadCoords[i - 1][1], roadCoords[i][0], roadCoords[i][1]);
      totalCalc += d;
      cumDist.push(totalCalc);
    }
    if (totalCalc <= 0) return roadCoords;
    const roadLen = Math.max(1, totalLen || totalCalc);
    const scale = totalCalc / roadLen;
    const targetStart = startM * scale;
    const targetEnd = endM * scale;
    const result = [];
    let startAdded = false;
    for (let i = 0; i < roadCoords.length - 1; i++) {
      const d1 = cumDist[i];
      const d2 = cumDist[i + 1];
      if (!startAdded && targetStart >= d1 && targetStart <= d2) {
        const segLen = d2 - d1;
        const t = segLen > 0 ? (targetStart - d1) / segLen : 0;
        const pLat = roadCoords[i][0] + t * (roadCoords[i + 1][0] - roadCoords[i][0]);
        const pLng = roadCoords[i][1] + t * (roadCoords[i + 1][1] - roadCoords[i][1]);
        result.push([pLat, pLng]);
        startAdded = true;
      }
      if (startAdded && d2 > targetStart && d2 < targetEnd) {
        result.push(roadCoords[i + 1]);
      }
      if (targetEnd >= d1 && targetEnd <= d2) {
        const segLen = d2 - d1;
        const t = segLen > 0 ? (targetEnd - d1) / segLen : 0;
        const pLat = roadCoords[i][0] + t * (roadCoords[i + 1][0] - roadCoords[i][0]);
        const pLng = roadCoords[i][1] + t * (roadCoords[i + 1][1] - roadCoords[i][1]);
        result.push([pLat, pLng]);
        break;
      }
    }
    return result.length >= 2 ? result : roadCoords;
  }

  getRoadFollowingTrajectory(waypoints, segment) {
    const validPoints = (waypoints || []).filter(p => p.lat !== null && p.lng !== null && !isNaN(p.lat) && !isNaN(p.lng));
    if (validPoints.length < 2) return validPoints.map(p => [p.lat, p.lng]);
    let roadCoords = segment?.coordinates;
    if (!roadCoords || roadCoords.length < 2) return validPoints.map(p => [p.lat, p.lng]);
    roadCoords = roadCoords.map(pt => {
      if (Array.isArray(pt)) return [Number(pt[0]), Number(pt[1])];
      if (pt && typeof pt === 'object' && 'lat' in pt && 'lng' in pt) return [Number(pt.lat), Number(pt.lng)];
      return null;
    }).filter(pt => pt && !isNaN(pt[0]) && !isNaN(pt[1]));
    if (roadCoords.length < 2) return validPoints.map(p => [p.lat, p.lng]);
    const totalLen = Math.max(1, Number(segment.lengthMeter) || 100);
    const fullTrajectory = [];
    for (let i = 0; i < validPoints.length - 1; i++) {
      const ptA = validPoints[i];
      const ptB = validPoints[i + 1];
      const meterA = this.getMeterPositionOnRoad([ptA.lat, ptA.lng], roadCoords, totalLen);
      const meterB = this.getMeterPositionOnRoad([ptB.lat, ptB.lng], roadCoords, totalLen);
      const minM = Math.min(meterA, meterB);
      const maxM = Math.max(meterA, meterB);
      let subCoords = this.sliceCoordinatesByMeters(roadCoords, minM, maxM, totalLen);
      if (!subCoords || subCoords.length < 2) subCoords = [[ptA.lat, ptA.lng], [ptB.lat, ptB.lng]];
      if (meterA > meterB) subCoords = [...subCoords].reverse();
      if (fullTrajectory.length === 0) fullTrajectory.push(...subCoords);
      else fullTrajectory.push(...subCoords.slice(1));
    }
    return fullTrajectory.length >= 2 ? fullTrajectory : validPoints.map(p => [p.lat, p.lng]);
  }

  // 2. SLD & INTERVAL PARTITIONING
  computeSegmentIntervals(segment, workLogs = [], options = {}) {
    if (!segment) return [];
    const totalLen = Math.max(10, Math.round(Number(segment.lengthMeter) || 500));
    const isRoutine = !segment.roadType || segment.roadType === 'routine';
    if (Array.isArray(segment.intervals) && segment.intervals.length > 0) {
      return segment.intervals.map((inv, idx) => {
        const startM = Math.max(0, Math.min(totalLen, Number(inv.startM) || 0));
        const endM = Math.max(startM, Math.min(totalLen, Number(inv.endM) || totalLen));
        const days = this._computeDaysSinceLastWork(segment.id, startM, endM, workLogs, segment.lastWorkDate, idx);
        const statusMeta = this.getIntervalStatusMetadata(days, isRoutine);
        return {
          id: inv.id || (segment.id + '-INV-' + (idx + 1)),
          segmentId: segment.id,
          index: idx,
          startM: Math.round(startM),
          endM: Math.round(endM),
          length: Math.round(endM - startM),
          daysSinceLastWork: days,
          statusCode: statusMeta.code,
          label: statusMeta.label,
          color: statusMeta.color,
          bgStyle: statusMeta.bgStyle,
          isRoutine
        };
      });
    }
    const numPartitions = totalLen >= 2000 ? 5 : (totalLen >= 1000 ? 4 : (totalLen >= 400 ? 3 : 2));
    const partLen = Math.round(totalLen / numPartitions);
    const intervals = [];
    for (let i = 0; i < numPartitions; i++) {
      const startM = i * partLen;
      const endM = i === numPartitions - 1 ? totalLen : (i + 1) * partLen;
      const days = this._computeDaysSinceLastWork(segment.id, startM, endM, workLogs, segment.lastWorkDate, i);
      const statusMeta = this.getIntervalStatusMetadata(days, isRoutine);
      intervals.push({
        id: segment.id + '-INT-' + (i + 1),
        segmentId: segment.id,
        index: i,
        startM,
        endM,
        length: endM - startM,
        daysSinceLastWork: days,
        statusCode: statusMeta.code,
        label: statusMeta.label,
        color: statusMeta.color,
        bgStyle: statusMeta.bgStyle,
        isRoutine
      });
    }
    return intervals;
  }

  _computeDaysSinceLastWork(segmentId, startM, endM, workLogs, defaultDateStr, partitionIndex = 0) {
    const matchingLogs = (workLogs || []).filter(l => {
      if (l.segmentId !== segmentId && l.taskId !== ('RUTIN-' + segmentId)) return false;
      if (l.status === 'rejected') return false;
      return true;
    });
    if (matchingLogs.length > 0) {
      const getLogTime = (l) => {
        const raw = l.verifiedAt || l.executionDate || l.timestampIso || l.timestamp || l.createdAt || l.date || l.startTime || l.clientTimestamp;
        if (!raw) return 0;
        const t = new Date(raw).getTime();
        return isNaN(t) ? 0 : t;
      };
      const sorted = matchingLogs.sort((a, b) => getLogTime(b) - getLogTime(a));
      const latestTime = getLogTime(sorted[0]);
      if (latestTime > 0) {
        const now = Date.now();
        return Math.max(0, Math.floor((now - latestTime) / (1000 * 60 * 60 * 24)));
      }
    }
    if (defaultDateStr) {
      const d = new Date(defaultDateStr);
      if (!isNaN(d.getTime())) {
        return Math.max(0, Math.floor((new Date() - d) / (1000 * 60 * 60 * 24)));
      }
    }
    const seedVariations = [3, 11, 24, 38, 45];
    return seedVariations[partitionIndex % seedVariations.length];
  }

  getIntervalStatusMetadata(days, isRoutine = true) {
    const f = this.freshDays;
    const g = this.growthDays;
    const w = this.warningDays;
    const c = this.cycleDays;

    if (days <= f) {
      return { 
        code: 'prima', 
        label: `Prima (0-${f} Hari)`, 
        color: this.statusColors.prima, 
        bgStyle: 'rgba(16, 185, 129, 0.15)' 
      };
    }
    if (days <= g) {
      return { 
        code: 'terawat', 
        label: `Terawat (${f + 1}-${g} Hari)`, 
        color: this.statusColors.terawat, 
        bgStyle: 'rgba(234, 179, 8, 0.15)' 
      };
    }
    if (days <= w) {
      return { 
        code: 'waspada', 
        label: `Waspada (${g + 1}-${w} Hari)`, 
        color: this.statusColors.waspada, 
        bgStyle: 'rgba(249, 115, 22, 0.15)' 
      };
    }
    return { 
      code: 'kritis', 
      label: `Kritis (≥${c || (w + 1)} Hari)`, 
      color: this.statusColors.kritis, 
      bgStyle: 'rgba(239, 68, 68, 0.15)' 
    };
  }

  getSLDMetrics(segment, intervals = null, workLogs = []) {
    const intList = intervals || this.computeSegmentIntervals(segment, workLogs);
    const totalLen = Math.max(1, intList.reduce((sum, inv) => sum + inv.length, 0));
    let primaMeters = 0, terawatMeters = 0, waspadaMeters = 0, kritisMeters = 0;
    intList.forEach(inv => {
      if (inv.statusCode === 'prima') primaMeters += inv.length;
      else if (inv.statusCode === 'terawat') terawatMeters += inv.length;
      else if (inv.statusCode === 'waspada') waspadaMeters += inv.length;
      else kritisMeters += inv.length;
    });
    const cleanMeters = primaMeters + terawatMeters;
    const cleanPct = Math.round((cleanMeters / totalLen) * 100);
    return {
      segmentId: segment?.id,
      segmentName: segment?.name || segment?.roadName,
      totalMeters: totalLen,
      cleanMeters,
      cleanPercentage: cleanPct,
      breakdown: {
        prima: { meters: primaMeters, pct: Math.round((primaMeters / totalLen) * 100) },
        terawat: { meters: terawatMeters, pct: Math.round((terawatMeters / totalLen) * 100) },
        waspada: { meters: waspadaMeters, pct: Math.round((waspadaMeters / totalLen) * 100) },
        kritis: { meters: kritisMeters, pct: Math.round((kritisMeters / totalLen) * 100) }
      },
      intervals: intList
    };
  }

  // 3. WORKDAY PROJECTIONS & BURNDOWN
  computeSPKProjection(task, segment = null, workLogs = [], team = null) {
    if (!task) return null;
    const targetMeters = Math.max(1, Number(task.targetLengthMeter) || Number(segment?.lengthMeter) || 500);
    const matchingLogs = (workLogs || []).filter(l => (l.taskId === task.id || l.segmentId === task.segmentId) && l.status !== 'rejected');
    const completedMeters = matchingLogs.reduce((sum, l) => sum + (Number(l.distanceMeters) || Number(l.calculatedDistanceMeters) || 0), 0);
    const progressPct = Math.min(100, Math.round((completedMeters / targetMeters) * 100));

    const parseTaskDate = (raw) => {
      if (!raw) return null;
      const d = new Date(raw);
      return isNaN(d.getTime()) ? null : d;
    };

    const startDate = parseTaskDate(task.startDate) || parseTaskDate(task.assignedDate) || parseTaskDate(task.createdAt) || new Date();
    const dueDate = parseTaskDate(task.dueDate) || parseTaskDate(task.targetDate) || parseTaskDate(task.deadline) || new Date(startDate.getTime() + 7 * 24 * 3600 * 1000);
    const now = new Date();
    const totalDaysAllocated = Math.max(1, Math.round((dueDate - startDate) / (1000 * 60 * 60 * 24)));
    const daysElapsed = Math.max(1, Math.round((now - startDate) / (1000 * 60 * 60 * 24)));
    const daysRemaining = Math.max(0, Math.round((dueDate - now) / (1000 * 60 * 60 * 24)));
    const burnRateMetersPerDay = Math.round(completedMeters / daysElapsed);
    const remainingMeters = Math.max(0, targetMeters - completedMeters);
    const requiredRateMetersPerDay = daysRemaining > 0 ? Math.round(remainingMeters / daysRemaining) : remainingMeters;
    let projectedDaysNeeded = 0;
    if (burnRateMetersPerDay > 0) {
      projectedDaysNeeded = Math.ceil(remainingMeters / burnRateMetersPerDay);
    } else {
      projectedDaysNeeded = daysRemaining > 0 ? daysRemaining : 1;
    }
    const projectedFinishDate = new Date(now.getTime() + projectedDaysNeeded * 24 * 3600 * 1000);
    let status = 'on_track', statusLabel = 'Sesuai Jadwal', statusColor = '#10b981';
    if (progressPct >= 100 || task.status === 'completed' || task.status === 'approved') { 
      status = 'completed'; statusLabel = 'Selesai 100%'; statusColor = '#10b981'; 
    } else if (now > dueDate) { 
      status = 'delayed'; statusLabel = 'Terlambat (Overdue)'; statusColor = '#ef4444'; 
    } else if (burnRateMetersPerDay < requiredRateMetersPerDay * 0.75) { 
      status = 'at_risk'; statusLabel = 'Perlu Akselerasi'; statusColor = '#f59e0b'; 
    } else if (burnRateMetersPerDay > requiredRateMetersPerDay * 1.15) { 
      status = 'ahead'; statusLabel = 'Lebih Cepat dari Target'; statusColor = '#38bdf8'; 
    }
    return {
      taskId: task.id,
      segmentId: task.segmentId,
      segmentName: task.segmentName || segment?.name || 'Ruas Jalan',
      teamId: task.teamId || team?.id,
      teamName: task.teamName || team?.name || 'Regu Lapangan',
      targetMeters, completedMeters, remainingMeters, progressPct,
      daysElapsed, daysRemaining, totalDaysAllocated,
      burnRateMetersPerDay, requiredRateMetersPerDay, projectedDaysNeeded,
      projectedFinishDate: projectedFinishDate.toISOString().split('T')[0],
      status, statusLabel, statusColor
    };
  }

  computeGrassDegradation(segment, workLogs = [], cycleDays = 30) {
    if (!segment) return null;
    const sld = this.getSLDMetrics(segment, null, workLogs);
    if (!sld || !sld.intervals || sld.intervals.length === 0) {
      return {
        segmentId: segment.id,
        segmentName: segment.name || segment.roadName,
        daysSinceLastWork: cycleDays,
        cycleDays,
        degradationPct: 100,
        cleanPct: 0,
        nextDueDate: new Date().toISOString().split('T')[0],
        nextDueDaysRemaining: 0,
        isUrgent: true
      };
    }
    const daysSinceLastWork = Math.max(...sld.intervals.map(i => i.daysSinceLastWork));
    const degradationPct = Math.min(100, Math.round((daysSinceLastWork / cycleDays) * 100));
    const nextDueDays = Math.max(0, cycleDays - daysSinceLastWork);
    const nextDueDate = new Date(Date.now() + nextDueDays * 24 * 3600 * 1000);
    return {
      segmentId: segment.id,
      segmentName: segment.name || segment.roadName,
      daysSinceLastWork, cycleDays, degradationPct,
      cleanPct: sld.cleanPercentage,
      nextDueDate: nextDueDate.toISOString().split('T')[0],
      nextDueDaysRemaining: nextDueDays,
      isUrgent: daysSinceLastWork >= cycleDays
    };
  }

  // 4. GLOBAL KPIS & ROAD HEALTH INDEX
  computeGlobalHealthIndex(segments = [], workLogs = []) {
    if (!segments || segments.length === 0) return { score: 100, label: 'Prima', color: '#10b981' };
    let totalWeightMeters = 0, totalHealthyMeters = 0;
    segments.forEach(seg => {
      const sld = this.getSLDMetrics(seg, null, workLogs);
      totalWeightMeters += sld.totalMeters;
      totalHealthyMeters += sld.cleanMeters;
    });
    const score = totalWeightMeters > 0 ? Math.round((totalHealthyMeters / totalWeightMeters) * 100) : 100;
    let label = 'Kondisi Prima', color = '#10b981';
    if (score < 60) { label = 'Kondisi Kritis (Perlu Tindakan)'; color = '#ef4444'; }
    else if (score < 80) { label = 'Kondisi Waspada'; color = '#f59e0b'; }
    else if (score < 90) { label = 'Kondisi Baik'; color = '#38bdf8'; }
    return { 
      score, 
      healthIndex: score, 
      label, 
      color, 
      totalTrackedKm: Number((totalWeightMeters / 1000).toFixed(2)), 
      totalCleanKm: Number((totalHealthyMeters / 1000).toFixed(2)) 
    };
  }

  computeGlobalKPIs({ segments = [], tasks = [], workLogs = [], teams = [] }) {
    const health = this.computeGlobalHealthIndex(segments, workLogs);
    const validLogs = (workLogs || []).filter(l => l.status !== 'rejected');
    const totalPhysicalMeters = validLogs.reduce((s, l) => s + (Number(l.distanceMeters) || Number(l.calculatedDistanceMeters) || 0), 0);
    const approvedLogs = validLogs.filter(l => l.status === 'approved');
    const pendingLogs = validLogs.filter(l => l.status === 'pending_approval' || l.status === 'pending' || l.status === 'waiting_approval');
    const activeTasks = (tasks || []).filter(t => t.status !== 'completed' && t.status !== 'approved' && t.status !== 'cancelled');
    const completedTasks = (tasks || []).filter(t => t.status === 'completed' || t.status === 'approved');
    const teamStats = (teams || []).map(team => {
      const teamLogs = validLogs.filter(l => l.teamId === team.id);
      const teamMeters = teamLogs.reduce((s, l) => s + (Number(l.distanceMeters) || Number(l.calculatedDistanceMeters) || 0), 0);
      return {
        id: team.id,
        name: team.name,
        totalMeters: teamMeters,
        totalKm: Number((teamMeters / 1000).toFixed(2)),
        logCount: teamLogs.length,
        leadName: team.leadName || team.leader || 'Regu Mandiri'
      };
    }).sort((a, b) => b.totalMeters - a.totalMeters);
    return {
      healthIndex: health.score,
      healthLabel: health.label,
      healthColor: health.color,
      totalNetworkKm: health.totalTrackedKm,
      totalDistanceKm: health.totalTrackedKm,
      totalCleanKm: health.totalCleanKm,
      totalPhysicalKm: Number((totalPhysicalMeters / 1000).toFixed(2)),
      totalPhysicalMeters,
      activeSPKCount: activeTasks.length,
      completedSPKCount: completedTasks.length,
      totalSPKCount: (tasks || []).length,
      pendingApprovalCount: pendingLogs.length,
      approvedCount: approvedLogs.length,
      activeTeamCount: (teams || []).length,
      teamRankings: teamStats
    };
  }

  // 5. CHART.JS VISUAL DATA TRANSFORMERS
  transformConditionDistributionForChart(segments = [], workLogs = []) {
    let primaTotal = 0, terawatTotal = 0, waspadaTotal = 0, kritisTotal = 0;
    segments.forEach(seg => {
      const sld = this.getSLDMetrics(seg, null, workLogs);
      primaTotal += sld.breakdown.prima.meters;
      terawatTotal += sld.breakdown.terawat.meters;
      waspadaTotal += sld.breakdown.waspada.meters;
      kritisTotal += sld.breakdown.kritis.meters;
    });
    const f = this.freshDays;
    const g = this.growthDays;
    const w = this.warningDays;
    const c = this.cycleDays;
    return {
      labels: [`Prima (0-${f}d)`, `Terawat (${f + 1}-${g}d)`, `Waspada (${g + 1}-${w}d)`, `Kritis (≥${c || (w + 1)}d)`],
      datasets: [{
        data: [Math.round(primaTotal), Math.round(terawatTotal), Math.round(waspadaTotal), Math.round(kritisTotal)],
        backgroundColor: [this.statusColors.prima, this.statusColors.terawat, this.statusColors.waspada, this.statusColors.kritis],
        borderColor: '#020617',
        borderWidth: 2
      }]
    };
  }

  transformProductivityTrendForChart(workLogs = [], numDays = 7) {
    const days = [], dailyMeters = [];
    const now = new Date();
    for (let i = numDays - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const dayLabel = d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });
      days.push(dayLabel);
      const dayLogs = (workLogs || []).filter(l => {
        if (l.status === 'rejected') return false;
        const rawDate = l.timestamp || l.createdAt || l.date || l.verifiedAt || l.startTime || '';
        const lDate = rawDate.split(' ')[0].split('T')[0];
        return lDate === dateStr;
      });
      const totalM = dayLogs.reduce((sum, l) => sum + (Number(l.distanceMeters) || Number(l.calculatedDistanceMeters) || 0), 0);
      dailyMeters.push(Math.round(totalM));
    }
    return {
      labels: days,
      datasets: [{
        label: 'Realisasi Fisik (Meter)',
        data: dailyMeters,
        borderColor: '#38bdf8',
        backgroundColor: 'rgba(56, 189, 248, 0.15)',
        tension: 0.35,
        fill: true,
        pointBackgroundColor: '#38bdf8',
        pointRadius: 4
      }]
    };
  }

  transformTeamProductivityForChart(teams = [], workLogs = []) {
    const validLogs = (workLogs || []).filter(l => l.status !== 'rejected');
    const teamLabels = [], teamMeters = [], bgColors = [];
    const palette = ['#38bdf8', '#34d399', '#f59e0b', '#a855f7', '#ec4899', '#6366f1'];
    teams.forEach((team, idx) => {
      teamLabels.push(team.name || ('Regu #' + (idx + 1)));
      const tLogs = validLogs.filter(l => l.teamId === team.id);
      const m = tLogs.reduce((sum, l) => sum + (Number(l.distanceMeters) || Number(l.calculatedDistanceMeters) || 0), 0);
      teamMeters.push(Math.round(m));
      bgColors.push(palette[idx % palette.length]);
    });
    return {
      labels: teamLabels,
      datasets: [{
        label: 'Total Panjang Tertangani (Meter)',
        data: teamMeters,
        backgroundColor: bgColors,
        borderRadius: 6
      }]
    };
  }
}

export const analyticsEngine = new BeremAnalyticsEngine();
if (typeof window !== 'undefined') {
  window.beremAnalyticsEngine = analyticsEngine;
}
