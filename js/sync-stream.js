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

    // KV polling state
    this._pollTimer = null;
    this._pollIntervalMs = options.pollIntervalMs || 120000; // default hemat kuota: 2 menit (bukan 1 menit)
    this._basePollIntervalMs = this._pollIntervalMs;
    this._lastPollTimestamp = Date.now(); // hanya ambil event setelah ini
    this._pollingActive = false;
    this._isUserIdle = false;

    this.initBroadcastChannel();
    this.initNetworkListeners();
    this.initVisibilityAndIdleListeners();
  }

  // 1. Cross-Tab Synchronization via BroadcastChannel
  initBroadcastChannel() {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        this.broadcastChannel = new BroadcastChannel('berem-enterprise-bus');
        this.broadcastChannel.onmessage = (e) => {
          if (e.data && e.data.type) {
            this.handleIncomingEvent(e.data.type, e.data.payload, 'broadcast');
          }
        };
      } catch (err) {
        console.warn('[SyncStream] BroadcastChannel not supported or restricted:', err);
      }
    }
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
          if (elapsed > 45000) {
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

    if (!navigator.onLine) {
      this.updateStatus('offline');
      return;
    }

    // Detect if running on local static dev server (Live Server, VSCode port 5500, Vite, localhost, file://)
    // without an active local backend proxy
    const isLocalStatic = (
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === 'localhost' ||
      window.location.protocol === 'file:'
    ) && (this.sseEndpoint.startsWith('/') || this.sseEndpoint.includes('localhost:5500') || this.sseEndpoint.includes('127.0.0.1:5500'));

    if (isLocalStatic && !this.forceRemoteEndpoint) {
      // Graceful fallback to Local Mesh (BroadcastChannel) without firing repeated 404s
      this.updateStatus('broadcast_only');
      console.log('[SyncStream] 🌐 Mode Local Mesh Aktif (Multi-tab sync via BroadcastChannel). Cloudflare SSE Stream akan otomatis aktif saat dideploy ke Worker endpoint.');
      return;
    }

    if (typeof EventSource === 'undefined') {
      this.updateStatus('broadcast_only');
      return;
    }

    // Try connecting to SSE endpoint
    try {
      this.updateStatus('connecting');
      if (this.eventSource) {
        this.eventSource.close();
        this.eventSource = null;
      }

      this.eventSource = new EventSource(this.sseEndpoint);

      this.eventSource.onopen = () => {
        this.reconnectAttempts = 0;
        this.updateStatus('connected');
        console.log('[SyncStream] ⚡ Connected to Cloudflare SSE Event Stream!');
      };

      this.eventSource.onerror = () => {
        // Close EventSource immediately to prevent browser from spamming 404 in console loop
        if (this.eventSource) {
          this.eventSource.close();
          this.eventSource = null;
        }
        this.updateStatus('broadcast_only');
        console.log('[SyncStream] ℹ️ Endpoint SSE offline/404. Berjalan stabil dalam mode Local Mesh (BroadcastChannel).');
      };

      // Listen for domain-specific events
      ['LOG_SUBMITTED', 'LOG_APPROVED', 'LOG_REJECTED', 'TASK_ASSIGNED', 'URGENT_HOTSPOT', 'SETTINGS_UPDATED', 'SEGMENT_CREATED', 'AUDIT_LOG_ADDED'].forEach(eventType => {
        this.eventSource.addEventListener(eventType, (e) => {
          try {
            const data = JSON.parse(e.data);
            this.handleIncomingEvent(eventType, data, 'sse');
          } catch (err) {
            console.error(`[SyncStream] Failed parsing ${eventType} payload:`, err);
          }
        });
      });

      // Heartbeat ping from server
      this.eventSource.addEventListener('ping', () => {
        // Keep-alive heartbeat received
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
    // Jangan start jika: sudah aktif, localhost/file:// (tidak ada Worker), atau tidak online
    if (this._pollingActive) return;
    if (typeof window === 'undefined') return;

    const isLocalStatic = (
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === 'localhost' ||
      window.location.protocol === 'file:'
    );
    if (isLocalStatic) return; // Tidak ada Worker di localhost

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
      const res = await fetch(`${this.pollEndpoint}?since=${since}`, { cache: 'no-store' });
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
        // Jika server mengembalikan non-OK, perlambat polling ke 4 menit
        if (this._consecutivePollErrors >= 2) {
          this._pollIntervalMs = 240000;
        }
      }
    } catch (err) {
      // Diam saja — mungkin offline sesaat
    } finally {
      this._schedulePoll(); // jadwalkan poll berikutnya
    }
  }
}
