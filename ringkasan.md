# DOKUMENTASI LENGKAP & RINGKASAN ARSITEKTUR
# COMMAND CENTER BEREM — ENTERPRISE DLHP KOTA AMBON
**Versi Sistem:** 3.0.0 Enterprise  
**Instansi Pengelola:** Dinas Lingkungan Hidup dan Persampahan (DLHP) Pemerintah Kota Ambon  
**Domain Produksi:** [https://command-center-berem.pages.dev](https://command-center-berem.pages.dev)  
**Repositori GitHub:** [bento123saban/command-center-berem](https://github.com/bento123saban/command-center-berem)  
**Terakhir Diperbarui:** 1 Oktober 2026  

---

## 1. PENDAHULUAN & RINGKASAN EKSEKUTIF

### 1.1 Latar Belakang
**Command Center Berem** adalah platform geospasial dan manajemen operasional terintegrasi kelas enterprise yang dirancang khusus untuk memonitor, mengoordinasikan, dan memvalidasi pekerjaan pemeliharaan bahu jalan (berem), pemotongan rumput, pembersihan drainase, dan penataan ruang hijau di seluruh wilayah Kota Ambon.

Sistem ini mentransformasi proses pengawasan lapangan DLHP Kota Ambon yang sebelumnya berbasis manual/konvensional menjadi ekosistem digital berbasis **Cloud Edge**, **Geographic Information System (GIS)**, dan **Progressive Web App (PWA) Offline-First**.

### 1.2 Tujuan Utama Sistem
1. **Visibilitas Operasional Real-Time:** Memberikan gambaran spasial kondisi seluruh ruas jalan protokol, kolektor, dan lokal di Kota Ambon kepada Kepala Dinas dan Pimpinan secara langsung (*real-time*).
2. **Akuntabilitas & Validasi Kerja Berintegritas:** Menghilangkan laporan fiktif melalui pembuktian berlapis: GPS Geofencing (radius 200 meter dari ruas kerja), verifikasi foto sebelum (*before*) dan sesudah (*after*) pembersihan dengan watermark terenkripsi dan timestamp permanen.
3. **Optimasi Alokasi Regu Lapangan:** Distribusi Surat Perintah Kerja (SPK) berbasis analisis siklus pertumbuhan rumput (degradation cycle) dan penentuan ruas prioritas/hotspot.
4. **Resiliensi Operasi Lapangan:** Mendukung pengawas di wilayah blank spot atau sinyal lemah menggunakan mesin sinkronisasi offline (PWA v10 + IndexedDB buffer) yang melakukan auto-sync saat konektivitas kembali stabil.

---

## 2. ARSITEKTUR TEKNOLOGI & INFRASTRUKTUR

Sistem dibangun di atas arsitektur **Serverless Edge Computing** modern menggunakan ekosistem Cloudflare untuk memastikan ketersediaan tinggi (high availability), latensi ultra-rendah di Maluku, dan tanpa beban biaya pemeliharaan server fisik (zero maintenance).

```
                      +------------------------------------------+
                      |         KLIEN PENGGUNA APLIKASI          |
                      |  - Pimpinan (Dashboard Desktop/Tablet)   |
                      |  - Pengawas (PWA Mobile di Lapangan)     |
                      |  - Administrator (Panel Admin Desktop)   |
                      +--------------------+---------------------+
                                           |
                              HTTPS / WSS / SSE / REST
                                           |
                                           v
                      +--------------------+---------------------+
                      |      CLOUDFLARE GLOBAL EDGE CDN          |
                      |     command-center-berem.pages.dev       |
                      +--------------------+---------------------+
                                           |
                      +--------------------+---------------------+
                      |    CLOUDFLARE WORKERS (_worker.js)       |
                      |  - API Gateway & REST Routing            |
                      |  - Role-Based Access Control (RBAC)      |
                      |  - Server-Sent Events (SSE) Push Bus     |
                      |  - Rate Limiter & Security Shields       |
                      |  - R2 Image Presigned Proxy & Serving    |
                      +--------+------------------------+--------+
                               |                        |
                               v                        v
                +--------------+-------+   +------------+--------------+
                |    CLOUDFLARE KV     |   |      CLOUDFLARE R2        |
                |     (BEREM_KV)       |   |    (BEREM_R2_BUCKET)      |
                |                      |   |                           |
                | - segments           |   | - berem-field-photos/     |
                | - teams              |   |   * Foto Dokumentasi      |
                | - tasks (SPK)        |   |     Sebelum & Sesudah     |
                | - workLogs           |   |   * Penyimpanan S3-API    |
                | - users              |   |     Zero Egress Fee       |
                | - settings           |   |   * Auto Immutability     |
                | - auditLogs          |   |     & Caching 1 Tahun     |
                | - session_* (TTL 24h)|   +---------------------------+
                | - rate_* (Anti-Spam) |
                +----------------------+
```

### 2.1 Spesifikasi Komponen Infrastruktur

| Komponen | Identitas / Binding | Fungsi Utama |
|---|---|---|
| **Cloudflare Pages** | `command-center-berem` | Hosting frontend SPA, asset kompresi Brotli, caching tepi global, SSL otomatis. |
| **Cloudflare Workers** | Entrypoint: `_worker.js` | Edge computing API Gateway, autentikasi session KV, kontrol hak akses, real-time push. |
| **Cloudflare KV** | `BEREM_KV` (`b080e036b33b4dc6895c4c96a7255a96`) | Database NoSQL key-value berlatensi milidetik untuk seluruh entitas sistem. |
| **Cloudflare R2** | `BEREM_R2_BUCKET` (`berem-field-photos`) | Object storage bebas biaya transfer data untuk foto resolusi tinggi lapangan. |
| **Local Development** | `server.js` (Port 5500) | Server Node.js mandiri tanpa dependensi berat untuk pengujian dan pengembangan offline di Termux/PC. |

---

## 3. MODUL & PORTAL APLIKASI

Aplikasi memiliki 4 antarmuka utama yang disesuaikan dengan profil dan peran pengguna:

### 3.1 Portal Monitoring Pimpinan (`/dashboard` / `dashboard.html`)
Dirancang untuk Kepala Dinas, Kepala Bidang, dan pimpinan daerah:
* **GIS Map Interaktif Berem:** Peta vektor dan satelit resolusi tinggi menggunakan Leaflet.js yang memetakan seluruh ruas jalan Kota Ambon.
* **Siklus Degradasi Rumput (Color-Coded Status):**
  * 🟢 **Fresh (Hijau):** Baru dibersihkan (0 - 15 hari).
  * 🟡 **Growth (Kuning):** Mulai tumbuh vegetasi (16 - 20 hari).
  * 🟠 **Warning (Oranye):** Perlu dijadwalkan pemotongan (21 - 25 hari).
  * 🔴 **Overdue (Merah):** Melampaui batas siklus toleransi (> 25 hari).
  * 🟣 **Hotspot (Ungu):** Kawasan prioritas tinggi / event khusus pemda.
* **Ringkasan Eksekutif KPI:** Total kilometer jalan terkelola, rasio ruas bersih, tingkat penyelesaian SPK, dan efisiensi waktu pengerjaan.
* **Panel Kinerja Regu:** Pantauan produktivitas harian masing-masing regu kerja (meter lari rumput terpotong dan tonase sampah berem).
* **Command Palette (Ctrl+K):** Navigasi cepat pencarian ruas jalan, regu, dan nomor SPK dalam hitungan milidetik.

### 3.2 Portal Lapangan Pengawas (`/pengawas` / `pengawas.html`)
Dirancang khusus untuk pengawas dan mandor lapangan menggunakan smartphone:
* **UI/UX Mobile Touch-Friendly:** Tata letak kartu responsif, tombol sentuh besar dengan haptic visual, kontras tinggi di bawah sinar matahari.
* **Pelaporan Kerja Terverifikasi:**
  * Pengawas hanya dapat membuat laporan jika memiliki SPK aktif atau segmen tugas resmi.
  * **GPS Geofence Lock:** Memeriksa posisi koordinat perangkat pengawas terhadap batas koridor ruas jalan kerja (radius toleransi standar 200 meter).
  * **Dual-Photo Proofing:** Kewajiban mengunggah foto dokumentasi kondisi *Sebelum* pengerjaan dan *Sesudah* pengerjaan.
  * **In-Browser Image Processing:** Kompresi gambar otomatis di sisi klien untuk menghemat kuota internet seluler, disertai injeksi watermark permanen (label instansi, tanggal & jam ISO, koordinat Lat/Lng, nama petugas).
* **PWA Engine v10 (Offline-First):**
  * Pelaporan tetap dapat disimpan meskipun sinyal seluler terputus.
  * Laporan masuk ke *Outbox Queue* lokal (IndexedDB) dan diunggah otomatis dengan mekanisme *exponential backoff* begitu koneksi internet terdeteksi pulih.
  * Audit ledger lokal dengan hash SHA-256 untuk memastikan data offline tidak dapat dimanipulasi di sisi perangkat.

### 3.3 Konsol Super Admin & Manajemen (`/admin` / `admin.html`)
Pusat kendali operasional dan konfigurasi sistem:
* **Manajemen Pengguna (User Management):** Pengelolaan akun petugas, pimpinan, pengawas, dan admin. Pembatasan akses berbasis peran (RBAC) ketat dengan akun Super Administrator berstatus root terlindungi.
* **Manajemen Regu Kerja (Fleet & Team Management):** Pengaturan personil tim, supervisor penanggung jawab, kontak darurat, nomor registrasi truk operasional, dan alokasi mesin potong rumput / APD.
* **Penerbitan & Disposisi SPK:** Pembuatan Surat Perintah Kerja penugasan regu ke segmen berem dengan estimasi volume, target batas waktu, dan prioritas jalur.
* **Modul Verifikasi Laporan (QA/QC Approval):** Antarmuka inspeksi laporan lapangan pengawas sebelum disahkan menjadi riwayat permanen. Admin dapat melakukan *Approve* (yang secara otomatis memperbarui tanggal bersih segmen jalan) atau *Reject* dengan catatan perbaikan.
* **Log Audit Sistem:** Rekaman kronologis seluruh perubahan data (siapa, kapan, aksi apa, dan detail modifikasi).
* **Pengaturan Parameter Sistem:** Penyesuaian variabel siklus pertumbuhan rumput, toleransi jarak geofence, default koordinat peta Ambon, dan bobot visual GIS.

### 3.4 Gerbang Masuk & Auth Launchpad (`/` / `index.html`)
* **Google Identity Services:** Integrasi Single Sign-On (SSO) Google OAuth 2.0 terverifikasi.
* **Whitelist Email Organisasi:** Hanya email resmi terdaftar pada KV `users` DLHP Kota Ambon yang diizinkan masuk.
* **Smart Role Dispatcher:** Secara otomatis mendeteksi peran pengguna saat login dan mengarahkan langsung ke portal yang sesuai (`/admin`, `/dashboard`, atau `/pengawas`).

---

## 4. SKEMA DATA & STORE CLOUDFLARE KV

Seluruh data operasional disimpan dalam format JSON terstruktur pada Cloudflare KV:

| Key Store | Tipe Data | Deskripsi Isi |
|---|---|---|
| `segments` | Array of Objects | Master data ruas jalan berem (ID segmen, nama jalan, kecamatan, kelurahan, panjang meter/km, koordinat polyline GeoJSON, status kebersihan, tanggal pembersihan terakhir, prioritas). |
| `teams` | Array of Objects | Master regu kerja lapangan (ID regu, nama tim, supervisor/ketua, jumlah anggota, plat kendaraan truk, daftar peralatan mesin, posko pangkalan, segmen tugas aktif). |
| `tasks` | Array of Objects | Surat Perintah Kerja / SPK (ID task, nomor SPK, ID regu, ID segmen, tanggal mulai, batas target, status: `pending`, `in_progress`, `completed`, `verified`, instruksi khusus). |
| `workLogs` | Array of Objects | Laporan pelaksanaan pekerjaan lapangan (ID log, ID task, ID regu, ID segmen, URL foto sebelum & sesudah di R2, koordinat GPS lapangan, catatan kendala, status verifikasi: `pending`, `approved`, `rejected`, verifikator, timestamp). |
| `users` | Array of Objects | Akun pengguna resmi (ID user, username, nama lengkap, email resmi, role: `super_admin`, `admin`, `pimpinan`, `pengawas`, jabatan/dinas, nomor telepon, status aktif/nonaktif, last login). |
| `settings` | Object | Parameter global sistem (siklus degradasi hari rumput, skema warna GIS, radius geofence meter, jam kerja shift, interval sinkronisasi SSE/polling). |
| `auditLogs` | Array of Objects | Jejak rekam audit integritas seluruh operasi pembaruan, penghapusan, dan persetujuan data di sistem. |
| `session_<uuid>` | Object (TTL 24 Jam) | Token sesi login aktif pengguna hasil validasi Google Auth, menyimpan info profil dan role untuk otentikasi request API. |
| `rate_*` | Counter (TTL 1 Menit) | Bucket rate limiter per IP address untuk proteksi brute force dan flooding request. |

---

## 5. DOKUMENTASI ENDPOINT API (EDGE WORKER)

Semua endpoint dilayani oleh [`_worker.js`](file:///_worker.js) dengan prefix `/api/`:

### 5.1 Endpoint Publik & Monitoring
* **`GET /api/health`**
  * Memeriksa status kesehatan worker, konektivitas Cloudflare KV, R2 bucket, jumlah klien SSE aktif, dan lingkungan deploy.
  * *Response 200:* `{"status":"ok","version":"3.0.0","kv":"connected","r2":"connected",...}`
* **`GET /api/events`**
  * Jalur koneksi real-time stream **Server-Sent Events (SSE)** untuk sinkronisasi pembaruan data seketika ke seluruh layar dashboard yang sedang terbuka.
* **`GET /api/events-poll?since=<ms>`**
  * Jalur polling fallback berbasis KV jika jaringan seluler klien memblokir koneksi streaming SSE panjang.

### 5.2 Endpoint Otentikasi & Pengguna
* **`POST /api/auth/login`**
  * Menerima credential token Google Sign-In, memverifikasi ke Google OAuth API, mencocokkan email terhadap database KV `users`, dan menerbitkan `sessionToken` acak (UUID v4) dengan masa berlaku 24 jam.
* **`POST /api/notify`**
  * Mengirimkan broadcast event notifikasi real-time ke semua klien SSE yang terhubung (hanya Admin/Super Admin).

### 5.3 Endpoint CRUD Data Operasional (Memerlukan Token Sesi)
* **`GET /api/data/all`**
  * Mengambil seluruh data store sekaligus (`segments`, `teams`, `tasks`, `workLogs`, `settings`) dalam 1 roundtrip network. Khusus Admin/Pimpinan juga menerima data `users`.
* **`GET /api/data/:store`**
  * Mengambil seluruh data dari satu store tertentu (`segments`, `teams`, `tasks`, `workLogs`, `settings`, `users`, `auditLogs`).
* **`GET /api/data/:store/:id`**
  * Mengambil detail satu entitas berdasarkan ID.
* **`PUT /api/data/:store`**
  * Mengganti seluruh isi store (hanya Super Admin / Admin).
* **`PATCH /api/data/:store/:id`**
  * Pembaruan parsial satu data tertentu (misalnya update profil sendiri, ubah status segmen, revisi tim).
* **`DELETE /api/data/:store/:id`**
  * Menghapus satu data tertentu (hanya Super Admin untuk segmen dan akun; Admin untuk task dan tim).

### 5.4 Endpoint Khusus SPK & Laporan Lapangan
* **`POST /api/workLogs/:id/approve`**
  * Validasi persetujuan laporan kerja lapangan secara atomik:
    1. Mengubah status log menjadi `approved` beserta nama verifikator dan catatan QA/QC.
    2. Memperbarui status task terkait menjadi `completed`.
    3. Memperbarui status segmen berem terkait menjadi `fresh` (bersih) dan mencatat tanggal pembersihan hari ini.
    4. Memicu push event SSE ke seluruh dashboard pemantau.
* **`POST /api/workLogs/:id/reject`**
  * Menolak laporan lapangan dengan alasan penolakan dan mengembalikan status task ke penugasan ulang.
* **`DELETE /api/workLogs/:id`**
  * Menghapus rekaman laporan kerja (khusus level Admin/Super Admin).
* **`GET /api/workLogs/stats`**
  * Mengembalikan rekapitulasi statistik agregat laporan (total log, disetujui, ditolak, pending, total km berem bersih).
* **`POST /api/tasks/:id/start`**
  * Mengubah status task menjadi `in_progress` saat regu mulai bekerja di lokasi.

### 5.5 Endpoint Penyimpanan Gambar (Cloudflare R2)
* **`POST /api/upload-url`**
  * Membuat endpoint unggah R2 resmi untuk file foto dokumentasi lapangan.
* **`PUT /api/r2-upload?key=berem-photos/...`**
  * Menerima payload biner gambar foto dari pengawas lapangan dan menyimpannya langsung ke Cloudflare R2 bucket.
* **`GET /api/photos?key=berem-photos/...`** atau **`GET /berem-photos/...`**
  * Melayani foto langsung dari Cloudflare R2 dengan header `Cache-Control: public, max-age=31536000, immutable`. Jika foto belum ada di bucket, mengembalikan fallback placeholder SVG resmi DLHP.

---

## 6. SISTEM KEAMANAN & ROLE-BASED ACCESS CONTROL (RBAC)

Sistem menerapkan prinsip *Least Privilege* dengan 4 tingkatan hak akses:

```
+-------------------------------------------------------------------------+
| SUPER ADMINISTRATOR (super_admin)                                       |
| - Kuasa penuh atas seluruh sistem dan database.                         |
| - Mengelola akun administrator, pengawas, dan pimpinan.                 |
| - Mengubah konfigurasi global, membaca log audit sistem.                |
| - Satu-satunya role yang berhak menghapus master ruas jalan & akun.     |
+------------------------------------+------------------------------------+
                                     |
+------------------------------------v------------------------------------+
| ADMINISTRATOR (admin)                                                   |
| - Mengelola regu lapangan, membuat dan mendisposisi SPK.                |
| - Melakukan verifikasi QA/QC laporan lapangan (Approve/Reject).         |
| - Memperbarui status segmen dan tim operasional.                        |
+------------------------------------+------------------------------------+
                                     |
+------------------------------------v------------------------------------+
| PIMPINAN DAERAH / KADIS (pimpinan)                                      |
| - Akses read-only ke seluruh dashboard visual, peta GIS, dan analitik.  |
| - Memantau riwayat laporan kerja, kinerja regu, dan audit log.          |
+------------------------------------+------------------------------------+
                                     |
+------------------------------------v------------------------------------+
| PENGAWAS LAPANGAN (pengawas)                                            |
| - Isolasi data ketat (Zero-Leakage): hanya melihat regu & SPK miliknya. |
| - Membuat laporan kerja lapangan dengan validasi GPS geofence.          |
| - Mengunggah foto dokumentasi sebelum dan sesudah.                      |
+-------------------------------------------------------------------------+
```

---

## 7. STRUKTUR DIREKTORI & CODEBASE

```
command-center-berem/
├── _worker.js                 # Edge API worker Cloudflare Pages (REST, SSE, R2 proxy, RBAC)
├── wrangler.toml              # Konfigurasi Cloudflare Pages, KV namespace, & R2 bucket bindings
├── package.json               # Dependensi proyek (Puppeteer testing / utilities)
├── server.js                  # Standalone local HTTP development server (Node.js port 5500)
├── sw.js                      # Service Worker PWA (offline cache, background sync, network-first)
├── manifest.json              # Web App Manifest PWA untuk instalasi di Android/Desktop
├── index.html                 # Halaman login Google SSO & role redirection launchpad
├── dashboard.html             # Antarmuka monitoring pimpinan & visualisasi GIS peta
├── pengawas.html              # Antarmuka pengawas lapangan mobile PWA untuk pelaporan SPK
├── admin.html                 # Antarmuka panel kendali Super Admin & QA/QC verifikasi
├── geoJSON.txt                # Dataset geospasial polyline ruas jalan & berem Kota Ambon
├── cloudflare/
│   ├── worker.js              # Standalone worker mirror file
│   └── wrangler.toml          # Standalone wrangler configuration
├── css/
│   ├── style.css              # Tema utama UI, layout komponen, responsivitas
│   └── enterprise.css         # Styling khusus dashboard enterprise & visual dark-mode
├── js/
│   ├── api.js                 # Client API client, token handling, error handling, cache guard
│   ├── app.js                 # Inisialisasi aplikasi, state controller, event bus
│   ├── analytics-engine.js    # Mesin kalkulasi metrik analitik, ringkasan km, KPI regu
│   ├── charts.js              # Visualisasi grafik performa dan statistik operasional
│   ├── command-palette.js     # Modal pencarian cepat (Ctrl+K) ruas, regu, dan SPK
│   ├── filter-engine.js       # Mesin filter spasial multi-kriteria (wilayah, status, prioritas)
│   ├── initial-data.js        # Seed konfigurasi bawaan dan akun administratif resmi
│   ├── map.js                 # Handler peta Leaflet, render layer GeoJSON, popup status jalan
│   ├── osrm-service.js        # Integrasi Open Source Routing Machine untuk rute operasional
│   ├── overpass-service.js    # Integrasi OpenStreetMap Overpass API untuk data jalan
│   ├── sync-stream.js         # Client SSE subscriber & KV polling auto-reconnect
│   ├── tile-cache.js          # Cache layer tile peta untuk operasi offline di lapangan
│   └── ui.js                  # DOM renderer, modal handler, notifikasi toast, drawer panel
├── icons/                     # PWA assets (icon.svg, icon-192.png, icon-512.png, maskable)
└── ringkasan.md               # Dokumentasi teknis komprehensif (file ini)
```

---

## 8. PANDUAN PENGEMBANGAN & OPERASIONAL

### 8.1 Menjalankan Server Lokal (Development di Termux / PC)
Untuk menjalankan server lokal tanpa perlu deploy ke Cloudflare:
```bash
# Buka direktori repositori
cd /data/data/com.termux/files/home/storage/shared/Web/Berem/command-center-berem

# Jalankan server lokal
node server.js
```
Akses server lokal melalui browser pada URL: `http://localhost:5500`

### 8.2 Alur Kerja Git & Sinkronisasi
Repositori utama dikelola di GitHub:
```bash
# Memeriksa status perubahan
git status

# Menarik pembaruan terbaru dari GitHub
git pull origin main

# Menyimpan dan mengirim perubahan
git add .
git commit -m "feat/fix: deskripsi perubahan"
git push origin main
```
*Catatan:* Setiap push ke branch `main` pada repositori GitHub akan secara otomatis memicu proses build dan deploy instan di Cloudflare Pages.

### 8.3 Lokasi Repositori di Perangkat Pengguna
1. **Penyimpanan Internal:** `/data/data/com.termux/files/home/storage/shared/Web/Berem/command-center-berem`  
   *(Dapat diakses cepat melalui symlink `~/web/Berem/command-center-berem`)*
2. **SD Card / Eksternal:** `/data/data/com.termux/files/home/storage/external-1/command-center-berem`

---

## 9. CATATAN KINERJA & VERIFIKASI SISTEM

Berdasarkan audit teknis per Oktober 2026:
* ✅ **Cloudflare Pages Production:** HTTP 200 OK di seluruh rute utama (`/`, `/dashboard`, `/pengawas`, `/admin`).
* ✅ **Konektivitas Database KV:** Terhubung stabil (`b080e036b33b4dc6895c4c96a7255a96`).
* ✅ **Penyimpanan Gambar R2:** Terhubung aktif (`berem-field-photos`).
* ✅ **Kepatuhan W3C & Head Tags:** Standar charset, viewport, PWA manifest, dan theme-color telah teroptimasi.
* ✅ **PWA Offline Integrity:** Service Worker v10 aktif melayani aset statis dari cache dan mengamankan outbox laporan saat offline.
* ✅ **Security Posture:** Autentikasi terpusat pada Google OAuth 2.0 dengan proteksi KV Rate Limiter terhadap serangan brute force.
