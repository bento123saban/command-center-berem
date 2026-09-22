/**
 * sync-stream.js - Enterprise Event-Driven Real-Time Sync Engine
 * 
 * Provides:
 * 1. Server-Sent Events (SSE) stream listener for Cloudflare Worker backend.
 * 2. Cross-Tab & Multi-Window Synchronization via native BroadcastChannel.
 * 3. Native OS Desktop Notifications (Web Push & Notification API).
 * 4. Automatic connection status monitoring (Online / Offline / Reconnecting).
 */

export class BeremSyncStream {
  constructor(options = {}) {
    this.sseEndpoint = options.sseEndpoint || '/api/events';
    this.pollEndpoint = options.pollEndpoint || '/api/events-poll';
    this.eventSource = null;
    this.broadcastChannel = null;
    this.status = 'disconnected'; // 'connected' | 'reconnecting' | 'offline' | 'broadcast_only'
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 5;
    this.reconnectDelayMs = 2000;
    this.onStatusChange = options.onStatusChange || null;
    this.onEventReceived = options.onEventReceived || null;

    // KV polling state (Adaptive Real-Time Failover)
    this._pollTimer = null;
    this._pollIntervalMs = options.pollIntervalMs || 25000; // 25 detik default saat aktif (near real-time)
    this._basePollIntervalMs = this._pollIntervalMs;
    this._lastPollTimestamp = Date.now(); // hanya ambil event setelah ini
    this._pollingActive = false;
    this._isUserIdle = false;

    // [OPTIMASI B] Multi-Tab Leader Election (1 Browser = Cukup 1 Koneksi SSE ke Server)
    this.tabId = 'tab_' + Math.random().toString(36).substring(2, 9);
    this.isLeader = true; // Diperbarui secara reaktif via BroadcastChannel
    this.leaderId = null;
    this._leaderHeartbeatTimer = null;
    this._leaderCheckTimer = null;
    this._lastLeaderHeartbeat = Date.now();
    this._reconnectTimer = null;

    this.initBroadcastChannel();
    this.initNetworkListeners();
    this.initVisibilityAndIdleListeners();
  }

  // 1. Cross-Tab Synchronization via BroadcastChannel dengan [OPTIMASI B] Leader Election
  initBroadcastChannel() {
    if (typeof window === 'undefined' || !('BroadcastChannel' in window)) {
      this.isLeader = true;
      return;
    }

    try {
      this.broadcastChannel = new BroadcastChannel('berem-enterprise-bus');
      this.broadcastChannel.onmessage = (e) => {
        if (!e.data) return;

        // A. Leader Election Protocol
        if (e.data.type === 'LEADER_PING') {
          if (this.isLeader) {
            this.broadcastChannel.postMessage({
              type: 'LEADER_PONG',
              leaderId: this.tabId
            });
          }
          return;
        }

        if (e.data.type === 'LEADER_PONG') {
          if (e.data.leaderId && e.data.leaderId !== this.tabId) {
            this.becomeFollower(e.data.leaderId);
          }
          return;
        }

        if (e.data.type === 'LEADER_HEARTBEAT') {
          if (!this.isLeader && e.data.leaderId) {
            this.leaderId = e.data.leaderId;
            this._lastLeaderHeartbeat = Date.now();
          }
          return;
        }

        if (e.data.type === 'LEADER_RESIGN') {
          if (!this.isLeader) {
            console.log('[SyncStream] 👑 Tab Leader ditutup. Mengadakan pemilihan Leader baru...');
            this.electNewLeader();
          }
          return;
        }

        // B. Relay SSE Events dari Tab Leader ke Tab Follower (0 HTTP Request)
        if (e.data.type === 'SSE_RELAY') {
          this.handleIncomingEvent(e.data.eventType, e.data.payload, 'sse-relay');
          return;
        }

        // C. Standar event antar-tab lokal
        if (e.data.type) {
          this.handleIncomingEvent(e.data.type, e.data.payload, 'broadcast');
        }
      };

      // Tanyakan apakah sudah ada tab lain yang bertindak sebagai Leader
      this.broadcastChannel.postMessage({ type: 'LEADER_PING', tabId: this.tabId });

      // Berikan toleransi 350ms untuk mendeteksi Leader yang sedang aktif
      this._leaderCheckTimer = setTimeout(() => {
        if (!this.leaderId) {
          this.claimLeadership();
        }
      }, 350);

      // Saat tab ini ditutup, jika merupakan Leader, lepas kepemimpinan
      window.addEventListener('beforeunload', () => {
        if (this.isLeader && this.broadcastChannel) {
          this.broadcastChannel.postMessage({ type: 'LEADER_RESIGN', tabId: this.tabId });
        }
      });

      // Watchdog: jika Leader tab crash atau tidak mengirim heartbeat > 12 detik
      setInterval(() => {
        if (!this.isLeader && this.leaderId) {
          const now = Date.now();
          if (now - this._lastLeaderHeartbeat > 12000) {
            console.warn('[SyncStream] ⚠️ Leader tab tidak merespons. Mengambil alih kepemimpinan SSE...');
            this.claimLeadership();
          }
        }
      }, 5000);

    } catch (err) {
      console.warn('[SyncStream] BroadcastChannel not supported or restricted:', err);
      this.isLeader = true;
    }
  }

  claimLeadership() {
    this.isLeader = true;
    this.leaderId = this.tabId;
    console.log(`[SyncStream] 👑 Tab ini terpilih sebagai LEADER (${this.tabId}). Mengelola koneksi SSE tunggal ke server.`);

    if (this._leaderHeartbeatTimer) clearInterval(this._leaderHeartbeatTimer);
    this._leaderHeartbeatTimer = setInterval(() => {
      if (this.isLeader && this.broadcastChannel) {
        this.broadcastChannel.postMessage({ type: 'LEADER_HEARTBEAT', leaderId: this.tabId });
      }
    }, 4000);

    // Konek ke SSE jika belum terkoneksi
    if (!this.eventSource && this.status !== 'connected' && this.status !== 'connecting') {
      this.connect();
    }
  }

  becomeFollower(leaderId) {
    if (this.isLeader) {
      console.log(`[SyncStream] 👥 Tab ini beralih menjadi FOLLOWER (Leader: ${leaderId}). Menutup koneksi SSE langsung.`);
      if (this.eventSource) {
        this.eventSource.close();
        this.eventSource = null;
      }
      if (this._leaderHeartbeatTimer) {
        clearInterval(this._leaderHeartbeatTimer);
        this._leaderHeartbeatTimer = null;
      }
      this.stopKVPolling();
    }
    this.isLeader = false;
    this.leaderId = leaderId;
    this._lastLeaderHeartbeat = Date.now();
    this.updateStatus('connected');
  }

  electNewLeader() {
    const jitter = Math.floor(Math.random() * 250) + 50;
    setTimeout(() => {
      if (!this.isLeader) {
        this.leaderId = null;
        if (this.broadcastChannel) {
          this.broadcastChannel.postMessage({ type: 'LEADER_PING', tabId: this.tabId });
        }
        setTimeout(() => {
          if (!this.leaderId) {
            this.claimLeadership();
          }
        }, 300);
      }
    }, jitter);
  }

  // 2. Network Liveness Listeners (Online / Offline)
  initNetworkListeners() {
    if (typeof window === 'undefined') return;

    window.addEventListener('online', () => {
      console.log('[SyncStream] 🌐 Network online. Reconnecting stream...');
      this.reconnectAttempts = 0;
      this.connect();
    });

    window.addEventListener('offline', () => {
      console.log('[SyncStream] ⚠️ Network offline. Local-first mode active.');
      this.updateStatus('offline');
    });
  }

  // 2b. Page Visibility & User Idle Listeners (Hemat Kuota Request Server Hingga 90%)
  initVisibilityAndIdleListeners() {
    if (typeof document === 'undefined') return;

    // A. Page Visibility API: Hentikan polling sepenuhnya saat tab di background
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        // Tab diminimize / tidak aktif: bersihkan timer polling untuk menghemat request
        if (this._pollTimer) {
          clearTimeout(this._pollTimer);
          this._pollTimer = null;
        }
      } else {
        // Tab aktif kembali: jika dalam mode polling, jalankan sinkronisasi cepat
        if (this._pollingActive) {
          const elapsed = Date.now() - (this._lastPollTimestamp || 0);
          if (elapsed > 15000) {
            this._doPoll();
          } else {
            this._schedulePoll();
          }
        }
      }
    });

    // B. User Idle Detection: Perlambat interval polling ke 5 menit jika user tidak aktif
    let idleTimeout = null;
    const resetIdle = () => {
      this._isUserIdle = false;
      if (this._pollIntervalMs > this._basePollIntervalMs && (!this._consecutivePollErrors || this._consecutivePollErrors < 2)) {
        this._pollIntervalMs = this._basePollIntervalMs; // Kembalikan ke normal 2 menit
      }
      clearTimeout(idleTimeout);
      idleTimeout = setTimeout(() => {
        this._isUserIdle = true;
        // Jika user idle > 3 menit, naikkan interval polling ke 5 menit (300.000 ms)
        if (this._pollingActive) {
          this._pollIntervalMs = 300000;
        }
      }, 180000); // 3 menit tanpa interaksi
    };

    ['mousemove', 'keydown', 'touchstart', 'scroll', 'click'].forEach(evt => {
      window.addEventListener(evt, resetIdle, { passive: true });
    });
    resetIdle();
  }

  // 3. Connect to Cloudflare Worker Server-Sent Events (SSE) Endpoint
  connect(customEndpoint = null) {
    if (customEndpoint) {
      this.sseEndpoint = customEndpoint;
    }
    if (typeof window === 'undefined') return;

    // [OPTIMASI B] Follower Tab tidak membuka koneksi SSE ke server (0 HTTP Request)
    if (!this.isLeader) {
      console.log('[SyncStream] 👥 Tab ini berstatus FOLLOWER. Menerima relay event dari Tab Leader tanpa membuka koneksi server tambahan (100% hemat request).');
      this.updateStatus('connected');
      this.stopKVPolling();
      return;
    }

    if (!navigator.onLine) {
      this.updateStatus('offline');
      return;
    }

    if (window.location.protocol === 'file:') {
      this.updateStatus('broadcast_only');
      console.log('[SyncStream] 🌐 Mode Local Mesh Aktif (file:// protocol via BroadcastChannel).');
      return;
    }

    if (typeof EventSource === 'undefined') {
      this.updateStatus('broadcast_only');
      return;
    }

    // [OPTIMASI C] Smart Connect & Reconnect with Exponential Backoff
    try {
      this.updateStatus('connecting');
      if (this.eventSource) {
        this.eventSource.close();
        this.eventSource = null;
      }

      let sseUrl = this.sseEndpoint;
      try {
        const userStr = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('berem_gis_user') : null;
        if (userStr) {
          const user = JSON.parse(userStr);
          if (user?.token) {
            const sep = sseUrl.includes('?') ? '&' : '?';
            sseUrl += `${sep}token=${encodeURIComponent(user.token)}`;
          }
        }
      } catch (_) {}

      this.eventSource = new EventSource(sseUrl);

      this.eventSource.onopen = () => {
        this.reconnectAttempts = 0;
        this.updateStatus('connected');
        this.stopKVPolling(); // Matikan polling sepenuhnya saat SSE aktif!
        console.log('[SyncStream] ⚡ Connected to Cloudflare SSE Event Stream (LEADER Tab)!');
      };

      this.eventSource.onerror = () => {
        if (this.eventSource) {
          this.eventSource.close();
          this.eventSource = null;
        }

        // [OPTIMASI C] Smart Reconnect dengan Exponential Backoff
        if (this.reconnectAttempts < this.maxReconnectAttempts) {
          this.reconnectAttempts++;
          const delay = Math.min(15000, this.reconnectDelayMs * Math.pow(1.5, this.reconnectAttempts - 1));
          this.updateStatus('reconnecting');
          console.warn(`[SyncStream] ⚠️ Koneksi SSE terputus. Reconnecting attempt #${this.reconnectAttempts}/${this.maxReconnectAttempts} dalam ${Math.round(delay / 1000)}s...`);
          if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
          this._reconnectTimer = setTimeout(() => this.connect(), delay);
        } else {
          // Hanya setelah seluruh kesempatan retry habis baru fallback ke Local Mesh + Adaptive KV Polling
          this.updateStatus('broadcast_only');
          console.log('[SyncStream] ℹ️ Endpoint SSE offline setelah max retries. Berjalan stabil dalam mode Local Mesh + Adaptive KV Polling.');
        }
      };

      // Listen for domain-specific events
      ['LOG_SUBMITTED', 'LOG_APPROVED', 'LOG_REJECTED', 'TASK_ASSIGNED', 'TASK_UPDATED', 'TASK_DELETED', 'URGENT_HOTSPOT', 'SETTINGS_UPDATED', 'SEGMENT_CREATED', 'SEGMENT_UPDATED', 'SEGMENT_DELETED', 'AUDIT_LOG_ADDED'].forEach(eventType => {
        this.eventSource.addEventListener(eventType, (e) => {
          try {
            const data = JSON.parse(e.data);
            this.handleIncomingEvent(eventType, data, 'sse');

            // [OPTIMASI B] Relay event ke seluruh tab follower di browser lokal
            if (this.broadcastChannel && this.isLeader) {
              this.broadcastChannel.postMessage({
                type: 'SSE_RELAY',
                eventType,
                payload: data
              });
            }
          } catch (err) {
            console.error(`[SyncStream] Failed parsing ${eventType} payload:`, err);
          }
        });
      });

      // Heartbeat ping from server (OPTIMASI A)
      this.eventSource.addEventListener('ping', () => {
        this.reconnectAttempts = 0;
      });

    } catch (err) {
      this.updateStatus('broadcast_only');
    }
  }

  setEndpoint(url) {
    this.sseEndpoint = url;
    this.forceRemoteEndpoint = !!(url && url.startsWith('http'));
    this.connect();
  }

  handleDisconnect() {
    this.updateStatus('broadcast_only');
  }

  // 4. Handle Incoming Event (From SSE or BroadcastChannel)
  handleIncomingEvent(type, payload, source = 'local') {
    const isDebug = typeof window !== 'undefined' && !!window.__BEREM_DEBUG__;
    if (isDebug) {
      console.log(`[SyncStream] 📥 Event Received [${type}] from ${source}:`, payload);
    } else {
      console.log(`[SyncStream] 📥 Event Received [${type}] from ${source}`);
    }

    // Trigger internal callbacks
    if (this.onEventReceived) {
      this.onEventReceived(type, payload, source);
    }

    // Dispatch DOM event for reactive components
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('berem:remote-event', {
        detail: { type, payload, source, timestamp: new Date().toISOString() }
      }));
      window.dispatchEvent(new CustomEvent('berem:data-changed'));
    }

    // Trigger OS Desktop Notification if critical
    this.triggerDesktopAlertForEvent(type, payload);
  }

  // 5. Broadcast Event Locally to Other Tabs & Workers
  broadcast(type, payload) {
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage({ type, payload, timestamp: Date.now() });
      } catch (err) {
        console.warn('[SyncStream] Broadcast failed:', err);
      }
    }
  }

  // 6. Native OS Desktop Notifications
  async requestNotificationPermission() {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }

    if (Notification.permission === 'granted') {
      return 'granted';
    }

    if (Notification.permission !== 'denied') {
      const permission = await Notification.requestPermission();
      return permission;
    }

    return 'denied';
  }

  isNotificationEnabled() {
    return typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted';
  }

  showDesktopNotification(title, options = {}) {
    if (!this.isNotificationEnabled()) return;

    const defaultOptions = {
      icon: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="20" fill="%230284c7"/><text x="50" y="65" font-size="50" text-anchor="middle" fill="white">🛣️</text></svg>',
      badge: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="%2310b981"/></svg>',
      vibrate: [200, 100, 200]
    };

    try {
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.ready.then(reg => {
          reg.showNotification(title, { ...defaultOptions, ...options });
        });
      } else {
        new Notification(title, { ...defaultOptions, ...options });
      }
    } catch (err) {
      console.warn('[SyncStream] Notification trigger failed:', err);
    }
  }

  triggerDesktopAlertForEvent(type, payload = {}) {
    if (!this.isNotificationEnabled()) return;

    switch (type) {
      case 'URGENT_HOTSPOT':
        this.showDesktopNotification('🔥 Instruksi Urgensi Pimpinan Diterbitkan!', {
          body: `Ruas: ${payload.segmentName || payload.segmentId || 'Hotspot Prioritas'} - ${payload.instructionNote || 'Segera lakukan pembersihan.'}`,
          tag: 'urgent-hotspot'
        });
        break;
      case 'LOG_SUBMITTED':
        this.showDesktopNotification('📝 Laporan Pengerjaan Baru Masuk', {
          body: `Regu: ${payload.teamName || 'Tim Lapangan'} telah mengirim log baru untuk ruas ${payload.segmentName || payload.segmentId || ''}.`,
          tag: 'log-submitted'
        });
        break;
      case 'LOG_APPROVED':
        this.showDesktopNotification('✅ Laporan Lapangan Disetujui', {
          body: `Laporan ${payload.logId || ''} telah divalidasi oleh ${payload.verifiedBy || 'Admin'}.`,
          tag: 'log-approved'
        });
        break;
      case 'LOG_REJECTED':
        this.showDesktopNotification('⚠️ Laporan Dikembalikan untuk Revisi', {
          body: `Laporan ${payload.logId || ''} perlu diperbaiki: ${payload.reason || 'Periksa foto atau data volume.'}`,
          tag: 'log-rejected'
        });
        break;
      case 'TASK_ASSIGNED':
        this.showDesktopNotification('📋 Surat Perintah Kerja (SPK) Baru', {
          body: `SPK ${payload.taskId || payload.id || ''} ditugaskan kepada ${payload.teamName || 'Regu'}.`,
          tag: 'task-assigned'
        });
        break;
      case 'OFFLINE_SYNC_COMPLETE':
        this.showDesktopNotification('🌐 Sinkronisasi Offline Berhasil', {
          body: `${payload.count || 'Semua'} perubahan offline berhasil disinkronkan ke server.`,
          tag: 'offline-sync-complete'
        });
        break;
      default:
        if (payload.title || payload.message) {
          this.showDesktopNotification(payload.title || 'Pemberitahuan BEREM GIS', {
            body: payload.message || payload.body || 'Pembaruan operasional baru.',
            tag: 'general-alert'
          });
        }
        break;
    }
  }

  getTelemetry() {
    return {
      status: this.status,
      isLeader: this.isLeader,
      leaderId: this.leaderId,
      tabId: this.tabId,
      reconnectAttempts: this.reconnectAttempts,
      lastPollTimestamp: this._lastPollTimestamp,
      notificationPermission: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
      hasController: typeof navigator !== 'undefined' && Boolean(navigator.serviceWorker?.controller)
    };
  }

  async publishEvent(type, payload = {}) {
    this.broadcast(type, payload);
    this.handleIncomingEvent(type, payload, 'self');
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        await fetch('/api/notify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type, payload })
        });
      } catch (_) {}
    }
  }

  updateStatus(newStatus) {
    this.status = newStatus;
    if (this.onStatusChange) {
      this.onStatusChange(newStatus);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('berem:sync-status', { detail: { status: newStatus } }));
    }

    // Kelola KV polling berdasarkan status koneksi
    if (newStatus === 'broadcast_only' || newStatus === 'offline') {
      this.startKVPolling();
    } else if (newStatus === 'connected') {
      this.stopKVPolling();
    }
  }

  // ─── KV EVENT QUEUE POLLING ──────────────────────────────────────────────

  startKVPolling() {
    // [OPTIMASI B] Hanya Tab LEADER yang menjalankan polling ke server
    if (!this.isLeader) return;
    // Jangan start jika: sudah aktif, localhost/file:// (tidak ada Worker), atau tidak online
    if (this._pollingActive) return;
    if (typeof window === 'undefined') return;

    const isMockOffline = (
      window.location.protocol === 'file:' ||
      new URLSearchParams(window.location.search).has('mock_offline')
    );
    if (isMockOffline) return;

    this._pollingActive = true;
    this._lastPollTimestamp = Date.now();
    console.log(`[SyncStream] 🔄 KV Polling dimulai (interval ${this._pollIntervalMs / 1000}s).`);
    this._schedulePoll();
  }

  stopKVPolling() {
    if (!this._pollingActive) return;
    this._pollingActive = false;
    if (this._pollTimer) {
      clearTimeout(this._pollTimer);
      this._pollTimer = null;
    }
    console.log('[SyncStream] ⏹️ KV Polling dihentikan (SSE aktif kembali).');
  }

  _schedulePoll() {
    if (!this._pollingActive) return;
    if (typeof document !== 'undefined' && document.hidden) {
      // Tab di background: jangan jalankan poll timer (hemat kuota request)
      return;
    }
    if (this._pollTimer) {
      clearTimeout(this._pollTimer);
    }
    this._pollTimer = setTimeout(() => this._doPoll(), this._pollIntervalMs);
  }

  async _doPoll() {
    if (!this._pollingActive) return;
    if (typeof document !== 'undefined' && document.hidden) return; // Tab tidak terlihat di layar

    try {
      const since = this._lastPollTimestamp;
      const authHeaders = {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache'
      };
      try {
        const userStr = (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('berem_gis_user') : null) ||
                        (typeof localStorage !== 'undefined' ? localStorage.getItem('berem_gis_user') : null);
        if (userStr) {
          const user = JSON.parse(userStr);
          if (user?.token) authHeaders['Authorization'] = `Bearer ${user.token}`;
        }
      } catch (_) {}

      const res = await fetch(`${this.pollEndpoint}?since=${since}&_t=${Date.now()}`, {
        cache: 'no-store',
        headers: authHeaders
      });
      if (res.ok) {
        this._consecutivePollErrors = 0;
        this._pollIntervalMs = this._isUserIdle ? 300000 : this._basePollIntervalMs;
        const events = await res.json();
        if (Array.isArray(events) && events.length > 0) {
          // Update timestamp ke event terbaru yang diterima
          this._lastPollTimestamp = Math.max(...events.map(e => e.timestamp || 0), since);
          events.forEach(evt => {
            this.handleIncomingEvent(evt.type, evt.payload || {}, 'kv-poll');
          });
        }
      } else {
        this._consecutivePollErrors = (this._consecutivePollErrors || 0) + 1;
        // Jika server mengembalikan non-OK, perlambat polling ke 3 menit
        if (this._consecutivePollErrors >= 2) {
          this._pollIntervalMs = 180000;
        }
      }
    } catch (err) {
      this._consecutivePollErrors = (this._consecutivePollErrors || 0) + 1;
      if (this._consecutivePollErrors >= 3) {
        this._pollIntervalMs = 240000; // Perlambat polling jika server offline
      }
    } finally {
      this._schedulePoll(); // jadwalkan poll berikutnya
    }
  }
}
