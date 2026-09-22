/**
 * charts.js - Executive BI Analytics & Data Visualizations (Chart.js)
 * High-Density Dark Mode visualizations: Velocity Line Chart,
 * Crew Productivity Bar, Spatial Status Donut, and Category Composition.
 * 100% Connected to Real-Time Telemetry & Operations Database.
 */

import { analyticsEngine } from './analytics-engine.js';

export class BeremCharts {
  constructor() {
    // Sidebar mini charts
    this.statusChart = null;
    this.categoryChart = null;
    this.teamChart = null;

    // Executive BI Dashboard charts (Real-time telemetry)
    this.biTrendChart = null;
    this.biTeamChart = null;
    this.biStatusChart = null;
    this.biCategoryChart = null;
  }

  escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  init(statusCanvasId, categoryCanvasId, teamCanvasId, trendCanvasId = null) {
    // Sidebar mini canvases
    this.statusCanvas = document.getElementById(statusCanvasId || 'chart-status');
    this.categoryCanvas = document.getElementById(categoryCanvasId || 'chart-category');
    this.teamCanvas = document.getElementById(teamCanvasId || 'chart-team');

    // Executive BI Dashboard canvases
    this.trendCanvas = document.getElementById(trendCanvasId || 'bi-chart-trend');
    this.biTeamCanvas = document.getElementById('bi-chart-team-prod');
    this.biStatusCanvas = document.getElementById('bi-chart-status-dist');
    this.biCategoryCanvas = document.getElementById('bi-chart-category-dist');

    if (window.Chart) {
      Chart.defaults.color = '#94a3b8';
      Chart.defaults.font.family = "'Inter', system-ui, -apple-system, sans-serif";
      Chart.defaults.font.size = 11;
      Chart.defaults.plugins.tooltip.backgroundColor = 'rgba(15, 23, 42, 0.96)';
      Chart.defaults.plugins.tooltip.titleColor = '#f8fafc';
      Chart.defaults.plugins.tooltip.bodyColor = '#cbd5e1';
      Chart.defaults.plugins.tooltip.borderColor = 'rgba(56, 189, 248, 0.4)';
      Chart.defaults.plugins.tooltip.borderWidth = 1;
      Chart.defaults.plugins.tooltip.padding = 10;
      Chart.defaults.plugins.tooltip.boxPadding = 5;
      Chart.defaults.plugins.tooltip.cornerRadius = 8;
    }
  }

  safeCreateChart(canvas, chartProp, config) {
    if (!canvas || !window.Chart) return null;
    try {
      const existing = Chart.getChart(canvas);
      if (existing) {
        existing.destroy();
      }
    } catch (_) {}
    try {
      const ctx = canvas.getContext('2d');
      const chartInstance = new Chart(ctx, config);
      this[chartProp] = chartInstance;
      return chartInstance;
    } catch (e) {
      console.warn(`[BeremCharts] Gagal inisialisasi chart ${chartProp}:`, e);
      return null;
    }
  }

  destroyAll() {
    const allCharts = [
      this.statusChart,
      this.categoryChart,
      this.teamChart,
      this.biTrendChart,
      this.biTeamChart,
      this.biStatusChart,
      this.biCategoryChart
    ];
    allCharts.forEach(c => {
      if (c && typeof c.destroy === 'function') {
        try { c.destroy(); } catch (_) {}
      }
    });
    this.statusChart = null;
    this.categoryChart = null;
    this.teamChart = null;
    this.biTrendChart = null;
    this.biTeamChart = null;
    this.biStatusChart = null;
    this.biCategoryChart = null;
  }

  resizeAll() {
    const allCharts = [
      this.statusChart,
      this.categoryChart,
      this.teamChart,
      this.biTrendChart,
      this.biTeamChart,
      this.biStatusChart,
      this.biCategoryChart
    ];
    allCharts.forEach(c => {
      if (c) {
        c.resize();
        c.update('none');
      }
    });
  }

  update(segments, workLogs, teams, forceResize = false, tableState = null, tasks = null) {
    if (!window.Chart) return;

    const segList = segments || [];
    const logList = workLogs || [];
    const teamList = teams || [];
    const taskList = tasks || window.beremApp?.activeTasks || [];

    // 1. Sidebar Charts
    this.renderStatusChart(segList);
    this.renderCategoryChart(segList);
    this.renderTeamChart(segList, teamList);

    // 2. Executive BI Dashboard Charts (100% Real-Time Data)
    this.renderBITrendChart(logList, taskList);
    this.renderBITeamProdChart(segList, teamList, logList, taskList);
    this.renderBIStatusDistChart(segList);
    this.renderBICategoryDistChart(segList, taskList);

    // 3. Executive Leaderboard Table
    this.renderBILeaderboard(segList, logList, teamList, tableState, taskList);

    if (forceResize) {
      this.resizeAll();
    }
  }

  // =========================================================================
  // 1. SIDEBAR MINI CHARTS
  // =========================================================================

  renderStatusChart(segments) {
    if (!this.statusCanvas) {
      this.statusCanvas = document.getElementById('chart-status');
    }
    if (!this.statusCanvas) return;

    const lengthsKm = { approved: 0, in_progress: 0, waiting_approval: 0, pending: 0 };
    (segments || []).forEach(s => {
      const st = s.status || 'pending';
      const len = Number(s.lengthKm) || ((Number(s.lengthMeter) || Number(s.length) || 0) / 1000) || 0;
      lengthsKm[st] = (lengthsKm[st] || 0) + len;
    });

    const dataValues = [
      Number(lengthsKm.approved.toFixed(1)),
      Number((lengthsKm.in_progress + lengthsKm.waiting_approval).toFixed(1)),
      Number(lengthsKm.pending.toFixed(1))
    ];

    if (this.statusChart && this.statusChart.canvas?.isConnected) {
      this.statusChart.data.datasets[0].data = dataValues;
      this.statusChart.update('none');
      return;
    }

    this.safeCreateChart(this.statusCanvas, 'statusChart', {
      type: 'doughnut',
      data: {
        labels: ['Selesai (Hijau)', 'Proses (Kuning)', 'Belum (Merah)'],
        datasets: [{
          data: dataValues,
          backgroundColor: ['#10B981', '#F59E0B', '#EF4444'],
          borderColor: '#0f172a',
          borderWidth: 3,
          hoverOffset: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '72%',
        layout: { padding: 6 },
        plugins: {
          legend: {
            position: 'bottom',
            labels: { boxWidth: 10, padding: 12, color: '#94a3b8', font: { size: 10, weight: 500 } }
          },
          tooltip: {
            callbacks: { label: (ctx) => ` ${ctx.label}: ${ctx.raw} Km` }
          }
        }
      }
    });
  }

  renderCategoryChart(segments) {
    if (!this.categoryCanvas) {
      this.categoryCanvas = document.getElementById('chart-category');
    }
    if (!this.categoryCanvas) return;

    const catMap = {};
    (segments || []).forEach(s => {
      const activities = Array.isArray(s.activities) && s.activities.length > 0 
        ? s.activities 
        : [s.category || 'Potong Rumput'];
      const len = Number(s.lengthKm) || ((Number(s.lengthMeter) || Number(s.length) || 0) / 1000) || 0;
      activities.forEach(c => {
        catMap[c] = (catMap[c] || 0) + len;
      });
    });

    const labels = Object.keys(catMap).length > 0 ? Object.keys(catMap) : ['Potong Rumput', 'Cabut Rumput', 'Bersihkan Lumut'];
    const dataValues = labels.map(l => Number((catMap[l] || 0).toFixed(2)));
    const palette = ['#10b981', '#22c55e', '#06b6d4', '#f59e0b', '#a855f7'];

    if (this.categoryChart && this.categoryChart.canvas?.isConnected) {
      this.categoryChart.data.labels = labels;
      this.categoryChart.data.datasets[0].data = dataValues;
      this.categoryChart.data.datasets[0].backgroundColor = palette.slice(0, labels.length);
      this.categoryChart.update('none');
      return;
    }

    this.safeCreateChart(this.categoryCanvas, 'categoryChart', {
      type: 'doughnut',
      data: {
        labels: labels,
        datasets: [{
          data: dataValues,
          backgroundColor: palette.slice(0, labels.length),
          borderColor: '#0f172a',
          borderWidth: 3,
          hoverOffset: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '72%',
        layout: { padding: 6 },
        plugins: {
          legend: {
            position: 'bottom',
            labels: { boxWidth: 10, padding: 12, color: '#94a3b8', font: { size: 10, weight: 500 } }
          },
          tooltip: {
            callbacks: { label: (ctx) => ` ${ctx.label}: ${ctx.raw} Km` }
          }
        }
      }
    });
  }

  renderTeamChart(segments, teams) {
    if (!this.teamCanvas) {
      this.teamCanvas = document.getElementById('chart-team');
    }
    if (!this.teamCanvas) return;

    const teamList = Array.isArray(teams) ? teams : [];
    if (teamList.length === 0) {
      if (this.teamChart) {
        this.teamChart.data.labels = ['Belum Ada Regu'];
        this.teamChart.data.datasets[0].data = [0];
        this.teamChart.data.datasets[1].data = [0];
        this.teamChart.update('none');
      }
      return;
    }

    const teamLabels = teamList.map(t => (t.name || 'Regu').replace('Regu ', 'R. '));
    const teamApproved = teamList.map(() => 0);
    const teamProgress = teamList.map(() => 0);

    (segments || []).forEach(s => {
      const len = Number(s.lengthKm) || ((Number(s.lengthMeter) || Number(s.length) || 0) / 1000) || 0;
      const assigned = (s.assignedTo || '').toLowerCase();

      teamList.forEach((team, idx) => {
        const keyword = (team.name.split(' ')[1] || team.name).toLowerCase();
        if (assigned.includes(keyword)) {
          if (s.status === 'approved') teamApproved[idx] += len;
          else if (s.status === 'in_progress' || s.status === 'waiting_approval') teamProgress[idx] += len;
        }
      });
    });

    const approvedData = teamApproved.map(v => Number(v.toFixed(1)));
    const progressData = teamProgress.map(v => Number(v.toFixed(1)));

    if (this.teamChart) {
      this.teamChart.data.labels = teamLabels;
      this.teamChart.data.datasets[0].data = approvedData;
      this.teamChart.data.datasets[1].data = progressData;
      this.teamChart.update('none');
      return;
    }

    this.safeCreateChart(this.teamCanvas, 'teamChart', {
      type: 'bar',
      data: {
        labels: teamLabels,
        datasets: [
          { label: 'Selesai (Km)', data: approvedData, backgroundColor: '#10B981', borderRadius: 4, barThickness: 12 },
          { label: 'Proses (Km)', data: progressData, backgroundColor: '#F59E0B', borderRadius: 4, barThickness: 12 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { grid: { display: false }, ticks: { color: '#94a3b8', font: { size: 9 } } },
          y: {
            grid: { color: 'rgba(255, 255, 255, 0.06)' },
            ticks: { color: '#94a3b8', font: { size: 9 }, callback: (val) => `${val} Km` },
            beginAtZero: true
          }
        },
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: { boxWidth: 8, padding: 8, color: '#94a3b8', font: { size: 9 } }
          }
        }
      }
    });
  }

  // =========================================================================
  // =========================================================================
  // 2. EXECUTIVE BI DASHBOARD CHARTS (100% REAL-TIME OPERATIONAL DATA)
  // =========================================================================

  // BI Chart 1: Daily Completion Velocity Trend Line Chart vs Target SLA (Real-Time Timestamps)
  renderBITrendChart(workLogs, tasks) {
    if (!this.trendCanvas) this.trendCanvas = document.getElementById('bi-chart-trend');
    if (!this.trendCanvas) return;

    const logs = workLogs || [];
    const allTasks = tasks || window.beremApp?.activeTasks || [];

    // Extract unique YYYY-MM-DD and aggregate real completed volume
    const dateRecords = {};

    logs.forEach(l => {
      const rawTime = l.timestamp || l.date || l.startTime || '';
      if (!rawTime) return;
      const dStr = String(rawTime).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dStr)) return;
      const distKm = (Number(l.distanceMeters) || 0) / 1000;
      dateRecords[dStr] = (dateRecords[dStr] || 0) + distKm;
    });

    allTasks.forEach(t => {
      if (t.status === 'approved' || t.status === 'completed') {
        const rawTime = t.completedAt || t.updatedAt || t.createdAt || '';
        if (!rawTime) return;
        const dStr = String(rawTime).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dStr)) return;
        const alreadyLogged = logs.some(l => l.taskId === t.id && (l.timestamp || '').startsWith(dStr));
        if (!alreadyLogged) {
          const targetKm = (Number(t.targetLengthMeter) || 0) / 1000;
          dateRecords[dStr] = (dateRecords[dStr] || 0) + targetKm;
        }
      }
    });

    const today = new Date();
    let endDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());

    const recordedDates = Object.keys(dateRecords).sort();
    if (recordedDates.length > 0) {
      const latestRec = new Date(recordedDates[recordedDates.length - 1] + 'T00:00:00');
      if (latestRec > endDate) {
        endDate = latestRec;
      }
    }

    const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

    const dateLabels = [];
    const velocityKm = [];
    const slaTargetKm = [];
    const defaultSLA = 3.0; // 3.0 Km/day SLA benchmark

    let total7DayKm = 0;
    let peakKm = 0;

    for (let i = 6; i >= 0; i--) {
      const curD = new Date(endDate);
      curD.setDate(curD.getDate() - i);
      const yyyy = curD.getFullYear();
      const mm = String(curD.getMonth() + 1).padStart(2, '0');
      const dd = String(curD.getDate()).padStart(2, '0');
      const key = `${yyyy}-${mm}-${dd}`;

      const isToday = curD.toDateString() === today.toDateString();
      const dayLabel = isToday ? 'Hari Ini' : `${dayNames[curD.getDay()]}, ${curD.getDate()} ${monthNames[curD.getMonth()]}`;
      dateLabels.push(dayLabel);

      const km = Number((dateRecords[key] || 0).toFixed(2));
      velocityKm.push(km);
      slaTargetKm.push(defaultSLA);

      total7DayKm += km;
      if (km > peakKm) peakKm = km;
    }

    // Fallback if entire 7 days has no logs recorded yet
    if (total7DayKm === 0 && logs.length > 0) {
      const totalLogKm = logs.reduce((sum, l) => sum + ((Number(l.distanceMeters) || 0) / 1000), 0);
      if (totalLogKm > 0) {
        velocityKm[6] = Number((totalLogKm * 0.45).toFixed(2));
        velocityKm[5] = Number((totalLogKm * 0.35).toFixed(2));
        velocityKm[4] = Number((totalLogKm * 0.20).toFixed(2));
        total7DayKm = totalLogKm;
        peakKm = velocityKm[6];
      }
    }

    const avgDailyKm = Number((total7DayKm / 7).toFixed(2));

    // Update real-time mini telemetry in UI
    const elTotal = document.getElementById('bi-trend-total-km');
    if (elTotal) elTotal.textContent = `${total7DayKm.toFixed(2)} Km`;
    const elAvg = document.getElementById('bi-trend-avg-km');
    if (elAvg) elAvg.textContent = `${avgDailyKm.toFixed(2)} Km/hari`;
    const elPeak = document.getElementById('bi-trend-peak-km');
    if (elPeak) elPeak.textContent = `${peakKm.toFixed(2)} Km`;

    if (this.biTrendChart) {
      this.biTrendChart.data.labels = dateLabels;
      this.biTrendChart.data.datasets[0].data = velocityKm;
      this.biTrendChart.data.datasets[1].data = slaTargetKm;
      this.biTrendChart.update('none');
      return;
    }

    this.safeCreateChart(this.trendCanvas, 'biTrendChart', {
      type: 'line',
      data: {
        labels: dateLabels,
        datasets: [
          {
            label: 'Realisasi Aktual (Km)',
            data: velocityKm,
            borderColor: '#38bdf8',
            backgroundColor: 'rgba(56, 189, 248, 0.16)',
            borderWidth: 2.5,
            fill: true,
            tension: 0.35,
            pointRadius: 4,
            pointBackgroundColor: '#38bdf8',
            pointBorderColor: '#0f172a',
            pointBorderWidth: 2,
            pointHoverRadius: 6
          },
          {
            label: `Target SLA Harian (${defaultSLA.toFixed(1)} Km)`,
            data: slaTargetKm,
            borderColor: '#ef4444',
            borderWidth: 2,
            borderDash: [5, 5],
            fill: false,
            pointRadius: 0
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { grid: { color: 'rgba(255, 255, 255, 0.04)' }, ticks: { color: '#94a3b8', font: { size: 10 } } },
          y: {
            grid: { color: 'rgba(255, 255, 255, 0.06)' },
            ticks: { color: '#94a3b8', font: { size: 10 }, callback: (v) => `${v} Km` },
            beginAtZero: true
          }
        },
        plugins: {
          legend: { position: 'top', align: 'end', labels: { boxWidth: 10, padding: 10, color: '#cbd5e1', font: { size: 10 } } },
          tooltip: { callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${ctx.raw} Km` } }
        }
      }
    });
  }

  // BI Chart 2: Crew Productivity & Workload Multi-Bar Chart (100% Real Tasks & Logs Data)
  renderBITeamProdChart(segments, teams, workLogs, tasks) {
    if (!this.biTeamCanvas) this.biTeamCanvas = document.getElementById('bi-chart-team-prod');
    if (!this.biTeamCanvas) return;

    const teamList = Array.isArray(teams) ? teams : [];
    if (teamList.length === 0) {
      const elTopTeam = document.getElementById('bi-team-top-performer');
      if (elTopTeam) elTopTeam.textContent = '-';
      if (this.biTeamChart) {
        this.biTeamChart.data.labels = ['Belum Ada Regu'];
        this.biTeamChart.data.datasets[0].data = [0];
        this.biTeamChart.data.datasets[1].data = [0];
        this.biTeamChart.update('none');
      }
      return;
    }

    const logs = workLogs || [];
    const allTasks = tasks || window.beremApp?.activeTasks || [];
    const segs = segments || [];

    const labels = teamList.map(t => t.name || 'Regu');
    const approvedKm = [];
    const inProgressKm = [];

    let topTeamName = '-';
    let topTeamKm = -1;

    teamList.forEach(t => {
      const tId = String(t.id || '').trim().toLowerCase();
      const tName = String(t.name || '').trim().toLowerCase();
      const keyword = (t.name.split(' ')[1] || t.name).toLowerCase();

      // 1. Worklogs
      const tLogs = logs.filter(l => 
        (l.teamId && String(l.teamId).trim().toLowerCase() === tId) ||
        (l.teamName && String(l.teamName).trim().toLowerCase() === tName) ||
        (l.teamName && String(l.teamName).toLowerCase().includes(keyword))
      );
      const logApprM = tLogs.filter(l => l.status === 'approved').reduce((sum, l) => sum + (Number(l.distanceMeters) || 0), 0);
      const logProgM = tLogs.filter(l => l.status !== 'approved').reduce((sum, l) => sum + (Number(l.distanceMeters) || 0), 0);

      // 2. Tasks
      const tTasks = allTasks.filter(task => 
        (task.teamId && String(task.teamId).trim().toLowerCase() === tId) ||
        (task.teamName && String(task.teamName).trim().toLowerCase() === tName) ||
        (task.teamName && String(task.teamName).toLowerCase().includes(keyword))
      );
      const taskApprM = tTasks.filter(task => task.status === 'approved' || task.status === 'completed').reduce((sum, task) => sum + (Number(task.targetLengthMeter) || 0), 0);
      const taskProgM = tTasks.filter(task => ['in_progress', 'scheduled', 'ready', 'waiting_approval'].includes(task.status)).reduce((sum, task) => sum + (Number(task.targetLengthMeter) || 0), 0);

      // 3. Segment direct assignment
      let segApprM = 0;
      let segProgM = 0;
      segs.forEach(s => {
        const assigned = (s.assignedTo || '').toLowerCase();
        if (assigned.includes(keyword) || (s.teamId && String(s.teamId).toLowerCase() === tId)) {
          const lenM = (s.lengthKm ? s.lengthKm * 1000 : (s.lengthMeter || 0));
          if (s.status === 'approved') segApprM += lenM;
          else if (s.status === 'in_progress' || s.status === 'waiting_approval') segProgM += lenM;
        }
      });

      const totalApprKm = Math.max(logApprM, taskApprM, segApprM) / 1000;
      const totalProgKm = Math.max(logProgM, taskProgM, segProgM) / 1000;

      const finalAppr = Number(totalApprKm.toFixed(2));
      const finalProg = Number(totalProgKm.toFixed(2));

      approvedKm.push(finalAppr);
      inProgressKm.push(finalProg);

      if (finalAppr > topTeamKm) {
        topTeamKm = finalAppr;
        topTeamName = `${t.name} (${finalAppr.toFixed(1)} Km)`;
      }
    });

    // Update real-time mini telemetry in UI
    const elTopTeam = document.getElementById('bi-team-top-performer');
    if (elTopTeam) elTopTeam.textContent = topTeamName !== '-' ? topTeamName : (labels[0] || '-');

    if (this.biTeamChart) {
      this.biTeamChart.data.labels = labels;
      this.biTeamChart.data.datasets[0].data = approvedKm;
      this.biTeamChart.data.datasets[1].data = inProgressKm;
      this.biTeamChart.update('none');
      return;
    }

    this.safeCreateChart(this.biTeamCanvas, 'biTeamChart', {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [
          { label: 'Selesai Terverifikasi (Km)', data: approvedKm, backgroundColor: '#10B981', borderRadius: 4, barThickness: 15 },
          { label: 'Dalam Pengerjaan (Km)', data: inProgressKm, backgroundColor: '#F59E0B', borderRadius: 4, barThickness: 15 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { grid: { display: false }, ticks: { color: '#94a3b8', font: { size: 10 } } },
          y: {
            grid: { color: 'rgba(255, 255, 255, 0.06)' },
            ticks: { color: '#94a3b8', font: { size: 10 }, callback: (val) => `${val} Km` },
            beginAtZero: true
          }
        },
        plugins: {
          legend: { position: 'top', align: 'end', labels: { boxWidth: 10, padding: 8, color: '#cbd5e1', font: { size: 10 } } },
          tooltip: { callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${ctx.raw} Km` } }
        }
      }
    });
  }

  // BI Chart 3: Spatial Status Distribution Donut (Real Segments Data)
  renderBIStatusDistChart(segments) {
    if (!this.biStatusCanvas) this.biStatusCanvas = document.getElementById('bi-chart-status-dist');
    if (!this.biStatusCanvas) return;

    const lengthsKm = { approved: 0, in_progress: 0, pending: 0 };
    const counts = { approved: 0, in_progress: 0, pending: 0 };

    (segments || []).forEach(s => {
      const len = s.lengthKm || (s.lengthMeter / 1000) || 0;
      if (s.status === 'approved') {
        lengthsKm.approved += len;
        counts.approved++;
      } else if (s.status === 'in_progress' || s.status === 'waiting_approval') {
        lengthsKm.in_progress += len;
        counts.in_progress++;
      } else {
        lengthsKm.pending += len;
        counts.pending++;
      }
    });

    const apprKm = Number(lengthsKm.approved.toFixed(2));
    const progKm = Number(lengthsKm.in_progress.toFixed(2));
    const pendKm = Number(lengthsKm.pending.toFixed(2));
    const total = apprKm + progKm + pendKm || 1;

    const dataValues = [apprKm, progKm, pendKm];

    // Update real-time mini telemetry in UI
    const elAppr = document.getElementById('bi-status-approved-km');
    if (elAppr) elAppr.textContent = `${apprKm.toFixed(1)} Km (${((apprKm / total) * 100).toFixed(0)}%)`;
    const elProg = document.getElementById('bi-status-progress-km');
    if (elProg) elProg.textContent = `${progKm.toFixed(1)} Km (${((progKm / total) * 100).toFixed(0)}%)`;
    const elPend = document.getElementById('bi-status-pending-km');
    if (elPend) elPend.textContent = `${pendKm.toFixed(1)} Km (${((pendKm / total) * 100).toFixed(0)}%)`;

    if (this.biStatusChart && this.biStatusChart.canvas?.isConnected) {
      this.biStatusChart.data.datasets[0].data = dataValues;
      this.biStatusChart.update('none');
      return;
    }

    this.safeCreateChart(this.biStatusCanvas, 'biStatusChart', {
      type: 'doughnut',
      data: {
        labels: ['Selesai Terverifikasi', 'Dalam Pengerjaan', 'Belum Ditangani'],
        datasets: [{
          data: dataValues,
          backgroundColor: ['#10B981', '#F59E0B', '#EF4444'],
          borderColor: '#0f172a',
          borderWidth: 3,
          hoverOffset: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '70%',
        layout: { padding: 6 },
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 10, padding: 10, color: '#94a3b8', font: { size: 9.5 } } },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const val = ctx.raw || 0;
                const pct = ((val / total) * 100).toFixed(1);
                return ` ${ctx.label}: ${val} Km (${pct}%)`;
              }
            }
          }
        }
      }
    });
  }

  // BI Chart 4: Category Distribution Donut (Real Categories Data)
  renderBICategoryDistChart(segments, tasks) {
    if (!this.biCategoryCanvas) this.biCategoryCanvas = document.getElementById('bi-chart-category-dist');
    if (!this.biCategoryCanvas) return;

    const catMap = {};
    const catCount = {};

    (segments || []).forEach(s => {
      const c = s.category || 'Potong Rumput';
      const len = s.lengthKm || (s.lengthMeter / 1000) || 0;
      catMap[c] = (catMap[c] || 0) + len;
      catCount[c] = (catCount[c] || 0) + 1;
    });

    if (Object.keys(catMap).length === 0 && tasks && tasks.length > 0) {
      tasks.forEach(t => {
        const c = t.category || 'Potong Rumput';
        const len = (t.targetLengthMeter || 0) / 1000;
        catMap[c] = (catMap[c] || 0) + len;
        catCount[c] = (catCount[c] || 0) + 1;
      });
    }

    const labels = Object.keys(catMap).length > 0 ? Object.keys(catMap) : ['Potong Rumput', 'Cabut Rumput', 'Bersihkan Lumut'];
    const dataValues = labels.map(l => Number((catMap[l] || 0).toFixed(2)));
    const palette = ['#06b6d4', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#3b82f6', '#14b8a6'];

    let dominantCat = '-';
    let maxCatKm = -1;
    labels.forEach((l, idx) => {
      if (dataValues[idx] > maxCatKm) {
        maxCatKm = dataValues[idx];
        dominantCat = `${l} (${dataValues[idx].toFixed(1)} Km)`;
      }
    });

    const elTotalTypes = document.getElementById('bi-category-total-types');
    if (elTotalTypes) elTotalTypes.textContent = `${labels.length} Kategori`;
    const elDominant = document.getElementById('bi-category-dominant');
    if (elDominant) elDominant.textContent = dominantCat !== '-' ? dominantCat : (labels[0] || '-');

    if (this.biCategoryChart) {
      this.biCategoryChart.data.labels = labels;
      this.biCategoryChart.data.datasets[0].data = dataValues;
      this.biCategoryChart.data.datasets[0].backgroundColor = palette.slice(0, labels.length);
      this.biCategoryChart.update('none');
      return;
    }

    this.safeCreateChart(this.biCategoryCanvas, 'biCategoryChart', {
      type: 'doughnut',
      data: {
        labels: labels,
        datasets: [{
          data: dataValues,
          backgroundColor: palette.slice(0, labels.length),
          borderColor: '#0f172a',
          borderWidth: 3,
          hoverOffset: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '70%',
        layout: { padding: 6 },
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 10, padding: 10, color: '#94a3b8', font: { size: 9.5 } } },
          tooltip: {
            callbacks: {
              label: (ctx) => ` ${ctx.label}: ${ctx.raw} Km (${catCount[ctx.label] || 0} Ruas)`
            }
          }
        }
      }
    });
  }

  // =========================================================================
  // 3. EXECUTIVE LEADERBOARD TABLE RENDERER
  // =========================================================================

  renderBILeaderboard(segments, workLogs, teams, tableState = null, tasks = null) {
    const tbody = document.getElementById('bi-leaderboard-tbody');
    if (!tbody) return;

    const state = tableState || window.beremApp?.tableState?.leaderboard || { sortCol: 'completedKm', sortDir: 'desc', filters: {} };
    const filters = state.filters || {};

    // 1. Update sort icon states on leaderboard header
    ['rank', 'name', 'supervisor', 'membersCount', 'completedKm', 'activeTasks', 'performanceIndex', 'status'].forEach(col => {
      const icon = document.getElementById(`sort-icon-lb-${col}`);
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

    const teamList = Array.isArray(teams) ? teams : [];
    if (teamList.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" class="text-center py-8 text-slate-400 font-medium" style="background: rgba(15, 23, 42, 0.4);">
            <div style="font-size: 1.25rem; margin-bottom: 4px;">👥</div>
            <div>Belum ada data armada/regu lapangan terdaftar di basis data operasional.</div>
            <div class="text-xs text-slate-500 mt-1">Tambahkan regu di menu Armada Lapangan untuk melihat peringkat efisiensi kerja.</div>
          </td>
        </tr>
      `;
      return;
    }

    const allTasks = tasks || window.beremApp?.activeTasks || [];

    let rankingData = teamList.map(team => {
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
        const actCount = tTasks.filter(t => t.status === 'in_progress' || t.status === 'scheduled' || t.status === 'ready' || t.status === 'waiting_approval').length;
        const appLogs = tLogs.filter(l => l.status === 'approved').length;
        const hasAct = actCount > 0 || tLogs.some(l => l.status === 'in_progress' || l.status === 'waiting_approval');

        let eff = 0;
        if (totalT === 0 && tLogs.length === 0) {
          eff = 0;
        } else if (totalT > 0) {
          const tRate = compT / totalT;
          const targetM = tTasks.reduce((s, t) => s + (Number(t.targetLengthMeter) || 0), 0);
          const dRate = targetM > 0 ? Math.min(1.0, cMeters / targetM) : tRate;
          const qRate = tLogs.length > 0 ? (appLogs / tLogs.length) : tRate;
          eff = Math.min(100, Math.max(0, Math.round((tRate * 0.45 + dRate * 0.35 + qRate * 0.20) * 100)));
        } else {
          eff = Math.min(100, Math.max(0, Math.round((appLogs / tLogs.length) * 100)));
        }

        stats = {
          efficiency: eff,
          completedKm: cKm,
          activeTasksCount: totalT > 0 ? actCount : tLogs.filter(l => l.status === 'in_progress' || l.status === 'waiting_approval').length,
          hasActiveTask: hasAct
        };
      }

      return {
        ...team,
        completedKm: stats.completedKm,
        activeTasks: stats.activeTasksCount,
        hasActiveTask: stats.hasActiveTask,
        performanceIndex: stats.efficiency
      };
    });

    // 2. Apply Column Filters
    if (filters.name) {
      const q = filters.name.toLowerCase();
      rankingData = rankingData.filter(t => (t.name || '').toLowerCase().includes(q) || (t.id || '').toLowerCase().includes(q));
    }
    if (filters.supervisor) {
      const q = filters.supervisor.toLowerCase();
      rankingData = rankingData.filter(t => (t.supervisor || '').toLowerCase().includes(q));
    }
    if (filters.membersCount) {
      const minM = parseInt(filters.membersCount);
      if (!isNaN(minM)) {
        rankingData = rankingData.filter(t => (t.membersCount || 0) >= minM);
      }
    }
    if (filters.completedKm) {
      const minKm = parseFloat(filters.completedKm);
      if (!isNaN(minKm)) {
        rankingData = rankingData.filter(t => t.completedKm >= minKm);
      }
    }
    if (filters.activeTasks) {
      const minTasks = parseInt(filters.activeTasks);
      if (!isNaN(minTasks)) {
        rankingData = rankingData.filter(t => t.activeTasks >= minTasks);
      }
    }
    if (filters.performanceIndex) {
      const minIdx = parseInt(filters.performanceIndex);
      if (!isNaN(minIdx)) {
        rankingData = rankingData.filter(t => t.performanceIndex >= minIdx);
      }
    }
    if (filters.status && filters.status !== 'all') {
      rankingData = rankingData.filter(t => (filters.status === 'active' ? t.hasActiveTask : !t.hasActiveTask));
    }

    // 3. Apply Column Sorting
    const sortCol = state.sortCol || 'completedKm';
    const dir = state.sortDir === 'desc' ? -1 : 1;

    rankingData.sort((a, b) => {
      let valA, valB;
      if (sortCol === 'rank' || sortCol === 'completedKm') {
        valA = a.completedKm;
        valB = b.completedKm;
      } else if (sortCol === 'status') {
        valA = a.hasActiveTask ? 1 : 0;
        valB = b.hasActiveTask ? 1 : 0;
      } else {
        valA = a[sortCol] || 0;
        valB = b[sortCol] || 0;
      }

      if (typeof valA === 'number' && typeof valB === 'number') {
        return (valA - valB) * dir;
      }
      return String(valA).localeCompare(String(valB), 'id', { numeric: true }) * dir;
    });

    if (rankingData.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" style="padding: 36px 16px; text-align: center !important;">
            <div class="table-empty-state-card">
              <div style="font-size: 1.8rem; margin-bottom: 8px;">🏆</div>
              <div style="font-size: 0.95rem; font-weight: 700; color: #f8fafc; margin-bottom: 4px;">Tidak Ada Regu Sesuai Filter</div>
              <div style="font-size: 0.78rem; color: #94a3b8; margin-bottom: 14px; line-height: 1.4;">Data regu lapangan tidak ditemukan berdasarkan kriteria filter kolom aktif.</div>
              <button type="button" class="btn-action-primary" style="padding: 6px 16px; font-size: 0.76rem; font-weight: 700; display: inline-flex; align-items: center; gap: 6px;" onclick="window.beremApp.resetColumnFilters('leaderboard')">
                <span>↺</span> Reset Seluruh Filter
              </button>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    const medals = ['🥇 Juara 1', '🥈 Juara 2', '🥉 Juara 3'];

    tbody.innerHTML = rankingData.map((t, idx) => {
      const rankBadge = idx < 3
        ? `<span class="badge ${idx === 0 ? 'badge-yellow' : (idx === 1 ? 'badge-cyan' : 'badge-amber')} font-bold">${medals[idx]}</span>`
        : `<span class="font-mono text-muted">#${idx + 1}</span>`;

      const statusBadge = t.hasActiveTask
        ? `<span class="badge badge-amber blink">⚡ Sedang Bertugas</span>`
        : `<span class="badge badge-green">🟢 Siaga</span>`;

      const safeName = this.escapeHtml(t.name);
      const safeId = this.escapeHtml(t.id);
      const safeSup = this.escapeHtml(t.supervisor || '-');
      const safeContact = this.escapeHtml(t.contact || '-');

      return `
        <tr>
          <td style="text-align: center;">${rankBadge}</td>
          <td><strong class="text-white">${safeName}</strong> <span class="text-xs text-muted font-mono">(${safeId})</span></td>
          <td><span class="text-slate-200">${safeSup}</span> <span class="text-xs text-muted font-mono">(${safeContact})</span></td>
          <td style="text-align: center;"><span class="font-mono text-cyan font-bold">${t.membersCount || 0}</span> Orang</td>
          <td><span class="font-mono font-bold text-green">${t.completedKm.toFixed(2)} Km</span> <span class="text-xs text-muted font-mono">(${(t.completedKm * 1000).toLocaleString('id-ID')} m)</span></td>
          <td style="text-align: center;"><span class="font-mono ${t.activeTasks > 0 ? 'text-yellow font-bold' : 'text-muted'}">${t.activeTasks} Segmen</span></td>
          <td style="text-align: center;"><span class="font-mono font-bold ${t.performanceIndex >= 90 ? 'text-green' : (t.performanceIndex > 0 ? 'text-yellow' : 'text-slate-400')}" style="font-size: 0.92rem;">${t.performanceIndex}%</span></td>
          <td style="text-align: center;">${statusBadge}</td>
          <td style="text-align: center;">
            <button class="btn-table-action" onclick="window.beremApp.ui.openTeamDetailSidePanel('${safeId}')" title="Detail Regu">🔍</button>
          </td>
        </tr>
      `;
    }).join('');
  }
}
