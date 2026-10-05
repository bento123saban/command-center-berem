/**
 * sw.js - Service Worker Disabled (Pure Live Network from Cloudflare Pages)
 * 
 * Skrip ini bertugas secara otomatis menghapus seluruh instalasi Service Worker lama
 * dan membersihkan seluruh wadah cache browser pada semua perangkat klien.
 * Seluruh permintaan aset dan data kini dimuat langsung (100% murni) dari Cloudflare Pages.
 */

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((k) => !k.includes('tiles')).map((k) => caches.delete(k))
    ))
      .then(() => self.registration.unregister())
      .then(() => self.clients.claim())
  );
});

// Tidak melakukan intercept permintaan apa pun: selalu langsung tembus ke jaringan server
self.addEventListener('fetch', () => {});
