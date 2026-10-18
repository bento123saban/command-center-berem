/**
 * sw-pengawas.js - Service Worker Darurat Khusus Portal Pengawas Lapangan (PWA Engine v11)
 * 
 * STRATEGI: TRUE NETWORK-FIRST DENGAN CADANGAN DARURAT OFFLINE
 * 1. Saat Ada Sinyal: 100% WAJIB memuat file versi terbaru langsung dari Cloudflare Pages.
 *    (Tidak ada delay, kode selalu up-to-date setiap ada push GitHub baru).
 * 2. Saat Offline Total (0% Sinyal / Blank Spot di Jalan):
 *    Membuka salinan darurat dari memori HP sehingga halaman tetap bisa dibuka tanpa layar dinosaurus.
 * 3. HANYA berlaku untuk Portal Pengawas (pengawas.html) & PWA Entrypoint (index.html).
 *    Admin, Dashboard, dan seluruh API (/api/*) TIDAK PERNAH dicache.
 */

const CACHE_NAME = 'berem-pengawas-emergency-v8';

// File inti yang mutlak dibutuhkan agar shell PWA pengawas terbuka
const CORE_SHELL = [
  './pengawas.html',
  './index.html',
  './manifest.json',
  './css/style.css',
  './css/enterprise.css',
  './js/api.js',
  './js/tile-cache.js',
  './js/analytics-engine.js',
  './js/sync-stream.js',
  './js/default-audit-logs.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Unduh satu per satu secara resilient: jika ada URL rute 404 (misal ./pengawas), file lain tetap 100% tersimpan!
      for (const item of CORE_SHELL) {
        try {
          await cache.add(item);
        } catch (err) {
          console.warn('[SW-Pengawas] Gagal cache item:', item, err);
        }
      }
      // Duplikasi cache pengawas.html ke rute root dan alias agar match selalu berhasil
      try {
        const pengawasRes = await cache.match('./pengawas.html');
        if (pengawasRes) {
          await cache.put('./pengawas', pengawasRes.clone());
          await cache.put('/pengawas', pengawasRes.clone());
          await cache.put('/pengawas.html', pengawasRes.clone());
        }
        const indexRes = await cache.match('./index.html');
        if (indexRes) {
          await cache.put('./', indexRes.clone());
          await cache.put('/', indexRes.clone());
          await cache.put('/index.html', indexRes.clone());
        }
      } catch (_) {}
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith('berem-pengawas-') && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // 1. MUTLAK BYPASS: API, Auth, Admin, Dashboard
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('admin') ||
    url.pathname.includes('dashboard')
  ) {
    return; // Direct passthrough ke live network
  }

  // 2. Evaluasi apakah permintaan berasal dari Portal Pengawas atau Halaman Utama PWA
  const isPengawasDoc = url.pathname.includes('pengawas');
  const isPengawasReferrer = (event.request.referrer || '').includes('pengawas');
  const isRootDoc = url.pathname === '/' || url.pathname.endsWith('index.html');
  if (!isPengawasDoc && !isPengawasReferrer && !isRootDoc) {
    return; // Passthrough untuk halaman non-pengawas
  }

  // 3. TRUE NETWORK-FIRST (Utamakan Jaringan Pages, Cadangan Darurat saat Offline Total)
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((networkResponse) => {
        // Jika jaringan live berhasil, simpan/perbarui salinan darurat di HP
        if (networkResponse && networkResponse.status === 200) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, clone);
          }).catch(() => {});
        }
        return networkResponse;
      })
      .catch(async () => {
        // Jaringan GAGAL (Kondisi Offline Total / Blank Spot di Lapangan)
        // Buka cadangan darurat dari cache HP agar tidak muncul layar dinosaurus
        // Gunakan ignoreSearch: true agar query string versioning (?v=...) tidak menggagalkan pencarian cache
        let cached = await caches.match(event.request, { ignoreSearch: true });
        if (cached) return cached;

        // Coba periksa apakah url tanpa query ada di cache
        const cleanUrl = url.origin + url.pathname;
        cached = await caches.match(cleanUrl);
        if (cached) return cached;

        // Fallback navigasi dokumen ke pengawas.html (langsung buka portal tanpa dinosaurus)
        if (event.request.mode === 'navigate' || event.request.destination === 'document') {
          const fallbackDoc = (await caches.match('./pengawas.html')) ||
                              (await caches.match('/pengawas.html')) ||
                              (await caches.match('pengawas.html')) ||
                              (await caches.match('./pengawas')) ||
                              (await caches.match('/pengawas')) ||
                              (await caches.match('./index.html')) ||
                              (await caches.match('/index.html')) ||
                              (await caches.match('index.html')) ||
                              (await caches.match('./')) ||
                              (await caches.match('/'));
          if (fallbackDoc) return fallbackDoc;

          // Pencarian mendalam: iterasi seluruh cache jika match spesifik gagal
          const cacheNames = await caches.keys();
          for (const name of cacheNames) {
            if (name.startsWith('berem-pengawas-')) {
              const c = await caches.open(name);
              const doc = (await c.match('pengawas.html', { ignoreSearch: true })) ||
                          (await c.match('/pengawas.html', { ignoreSearch: true })) ||
                          (await c.match('./pengawas.html', { ignoreSearch: true }));
              if (doc) return doc;
            }
          }
        }

        return new Response('Offline: Data tidak tersedia di cache lokal.', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      })
  );
});
