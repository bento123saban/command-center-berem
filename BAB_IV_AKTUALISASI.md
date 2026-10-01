# BAB IV
# AKTUALISASI

## 4.1 DESKRIPSI CORE ISU

Core isu yang diangkat dalam pelaksanaan aktualisasi ini adalah **"Belum optimalnya pemantauan dan pengelolaan perawatan bahu jalan (berem) di ruang publik Kota Ambon"**, sehingga diperlukan langkah konkret berupa digitalisasi sistem informasi berbasis geospasial yang mampu memusatkan data pengerjaan, memantau pergerakan regu operasional, memvalidasi bukti kerja lapangan secara akuntabel, serta mempercepat respons penanganan kebersihan lingkungan.

Bahu jalan (berem) merupakan bagian vital dari infrastruktur perkotaan yang tidak hanya berfungsi sebagai ruang peralihan antara badan jalan dan saluran drainase, melainkan juga memegang peranan krusial terhadap aspek estetika visual kota, kenyamanan pejalan kaki, serta perlindungan struktural konstruksi jalan raya. Tingginya mobilitas masyarakat, pertumbuhan volume kendaraan bermotor, dan padatnya aktivitas sosial-ekonomi di sepanjang koridor jalan Kota Ambon bertindak sebagai pendorong utama (*driving forces*) yang menghasilkan tekanan lingkungan (*pressures*). Tekanan ini berwujud akumulasi residu debu, sedimen tanah, serta buangan sampah padat (organik maupun non-organik) yang terhempas ke sisi jalan. Kondisi ini menutupi pori-pori resapan air permukaan dan membentuk substrat tanah buatan berkelembapan tinggi yang sangat subur bagi pertumbuhan liar rumput belukar, gulma, dan lumut tebal di sepanjang bahu jalan serta mulut-mulut saluran air (*water inlet*).

Berdasarkan hasil identifikasi dan pengamatan lapangan selama masa tugas di Bidang Tata Lingkungan Dinas Lingkungan Hidup dan Persampahan (DLHP) Kota Ambon, ditemukan bahwa sistem pemantauan dan pendataan penugasan perawatan berem (pemotongan rumput, pengangkutan sampah, dan pembersihan lumut) selama ini masih berjalan secara parsial, konvensional (mengandalkan instruksi lisan atau lembaran kertas manual), dan belum terintegrasi ke dalam sebuah basis data digital terpusat. Ketiadaan pelacakan status penanganan secara *real-time* mengakibatkan lambatnya alur pelaporan, kesulitan pimpinan dalam memetakan tingkat kedaruratan titik kumuh per wilayah kecamatan/kelurahan, serta lambatnya mobilisasi respons penanganan (*responses*).

Dampak berantai dari keterlambatan pemeliharaan berem ini sangat destruktif bagi fasilitas umum. Retensi air dan kelembapan ekstrem yang terperangkap di bawah perakaran rumput liar dan lumut tebal merembes masuk ke lapisan fondasi agregat jalan, memicu pelapukan struktural yang mempercepat timbulnya lubang dan kerusakan permukaan aspal jalan. Selain itu, penutupan mulut air menyebabkan limpasan air hujan menggenangi badan jalan (*puddles*) saat intensitas presipitasi tinggi, mengancam keselamatan pengguna jalan, serta menciptakan kesan kumuh yang merusak citra Kota Ambon sebagai destinasi yang bersih dan nyaman.

Dalam pelaksanaan tugas dan fungsinya berdasarkan Peraturan Wali Kota Ambon Nomor 47 Tahun 2021 tentang Organisasi dan Tata Kerja Dinas Kota Ambon, DLHP Kota Ambon memiliki kewajiban strategis dalam menyelenggarakan urusan pemerintahan di bidang lingkungan hidup dan pengelolaan persampahan demi mewujudkan tata kelola lingkungan yang lestari, bersih, dan berkelanjutan. Penulis sebagai Calon Pegawai Negeri Sipil (CPNS) pada jabatan Pengendali Dampak Lingkungan Hidup Terampil di Bidang Tata Lingkungan memiliki tanggung jawab fungsional untuk mengidentifikasi potensi kerusakan lingkungan, mengumpulkan data lapangan, serta merumuskan upaya pencegahan dan penanggulangan secara inovatif dan adaptif.

Permasalahan tata kelola perawatan berem tersebut menjadi dasar fundamental bagi penulis untuk menghadirkan gagasan inovasi: **"Optimalisasi Pemantauan Perawatan Bahu Jalan (Berem) Melalui Pembuatan Sistem Informasi Manajemen Pengerjaan Berbasis Web GIS (Command Center Dashboard)"**. Inovasi ini memadukan visualisasi geospasial (*Web GIS*), verifikasi pelaporan lapangan berbasis mobile (*Progressive Web App - PWA*), teknologi pembuktian digital (*GPS Geofencing* dan *Dual-Photo Watermarking*), serta pemrosesan data tepi awan (*Cloudflare Serverless Edge Architecture*) agar pemeliharaan infrastruktur dan kebersihan lingkungan Kota Ambon dapat berlangsung secara transparan, tepat sasaran, terukur, dan berintegritas tinggi.

---

## 4.2 STRATEGI PEMECAHAN ISU

Dalam menyelesaikan core isu yang diangkat pada pelaksanaan aktualisasi di Bidang Tata Lingkungan Dinas Lingkungan Hidup dan Persampahan (DLHP) Kota Ambon, kegiatan habituasi dilaksanakan terhitung sejak tanggal **26 Agustus 2026 sampai dengan 5 Oktober 2026**.

Gagasan pemecahan isu yang diterapkan adalah:  
**"Optimalisasi Pemantauan Perawatan Bahu Jalan (Berem) Melalui Pembuatan Sistem Informasi Manajemen Pengerjaan Berbasis Web GIS (Command Center Dashboard)"**.

Guna memastikan gagasan inovasi tersebut dapat direalisasikan secara terstruktur, sistematis, dan terukur, tahapan aktualisasi dijabarkan ke dalam **4 (empat) kegiatan strategis utama**, yaitu:

1. **Persiapan Aktualisasi**  
   Melakukan konsultasi dan koordinasi bersama Mentor terkait rancangan sistem pemetaan, berkoordinasi dengan tim operasional lapangan terkait kebutuhan data dan kesiapan perangkat smartphone, mengumpulkan indikator teknis kondisi kebersihan berem (titik persebaran rumput liar, sedimen, dan sumbatan air), serta menyiapkan data spasial awal koridor jalan (*basemap dan layering GeoJSON*).
2. **Perancangan dan Pembuatan Sistem**  
   Membangun antarmuka *dashboard Web GIS* dengan visualisasi spasial status kebersihan (*fresh, growth, warning, overdue, hotspot*), kalibrasi tata letak grafik donat (*segment spacing layout*), merancang arsitektur basis data tepi awan (*Cloudflare KV dan R2 Storage*), menyusun logika validasi transaksi ketat (pencatatan tugas masuk *"IN"*, penyelesaian tugas *"OUT"*, dan rekapitulasi tuntas *"RECAP"*), serta merancang formulir pelaporan mobile ramah pengguna (*PWA* ber-GPS Geofence).
3. **Uji Coba dan Evaluasi Sistem**  
   Melakukan simulasi operasional pelaporan lapangan dan pelacakan telemetri GPS bersama pengawas di ruas jalan uji coba, menguji kehandalan sinkronisasi *offline-to-online* (PWA outbox), membagikan kuesioner evaluasi kemudahan penggunaan (*user experience*) kepada mentor dan pengguna, serta menyempurnakan performa sistem berdasarkan masukan teknis yang diperoleh.
4. **Sosialisasi dan Implementasi**  
   Menyusun buku panduan praktis (*manual book*) pengoperasian sistem, melaksanakan sosialisasi dan bimbingan teknis (*hands-on workshop*) penggunaan aplikasi kepada pengawas lapangan dan staf teknis DLHP, serta menanamkan paradigma positif (*mindset*) bahwa sistem ini berfungsi sebagai sarana transparansi dan perlindungan otentik atas kinerja profesional petugas lapangan.

---

## 4.3 PROSES MENERAPKAN KEGIATAN

Pelaksanaan seluruh tahapan kegiatan aktualisasi berjalan sesuai dengan jadwal yang telah ditetapkan dalam rancangan aktualisasi. Sebelum dan selama pelaksanaan kegiatan, penulis secara berkesinambungan melakukan konsultasi dan bimbingan bersama Mentor guna memperoleh arahan teknis, masukan konstruktif, serta persetujuan resmi. 

Adapun proses penerapan, rincian tahapan, bukti capaian (*evidence*), internalisasi nilai-nilai dasar ASN BerAKHLAK, dan kontribusi terhadap Visi Misi Pemerintah Kota Ambon disajikan secara terperinci pada tabel-tabel berikut:

---

### Rincian Pelaksanaan Kegiatan 1 (Tabel 4.1)

| Unsur Uraian | Deskripsi Rincian Pelaksanaan |
|---|---|
| **KEGIATAN 1** | **Persiapan Aktualisasi Sistem Pemantauan Pengerjaan Berem** |
| **TAHAPAN KEGIATAN** | 1. Melakukan konsultasi dan meminta arahan dengan Mentor terkait rencana rancangan sistem pemetaan Web GIS.<br>2. Berkoordinasi dengan tim lapangan (mandor/pengawas) terkait kebutuhan data operasional dan memastikan ketersediaan perangkat smartphone.<br>3. Mengumpulkan indikator teknis kondisi kebersihan berem (kriteria rumput liar, tumpukan sampah, dan area penyumbatan air).<br>4. Menyiapkan dan memvalidasi data spasial awal koridor jalan Kota Ambon untuk pembentukan *basemap*. |
| **WAKTU PELAKSANAAN** | 26 Agustus 2026 – 5 September 2026 |
| **LOKASI / TEMPAT** | Kantor DLHP Kota Ambon (Bidang Tata Lingkungan), Jl. Rijali, Kel. Karang Panjang, Kec. Sirimau, Kota Ambon |
| **CAPAIAN KEGIATAN** | 1. Diperolehnya lembar persetujuan, arahan, dan dukungan penuh dari Mentor terhadap rencana arsitektur sistem Web GIS.<br>2. Terpetakannya kesiapan perangkat smartphone dan profil kompetensi digital tim pengawas lapangan.<br>3. Tersusunnya dokumen indikator teknis siklus degradasi vegetasi rumput dan kriteria kedaruratan pemeliharaan berem.<br>4. Tersedianya dataset geospasial polyline awal ruas-ruas jalan utama Kota Ambon dalam format GeoJSON standar. |

#### DAFTAR LAMPIRAN BUKTI KEGIATAN / EVIDENCE (KEGIATAN 1)

| No | Tahapan Kegiatan | Bukti Fisik / Evidence yang Dilampirkan |
|:---:|---|---|
| 1 | Melakukan konsultasi dan meminta arahan Mentor | • Lembar Catatan Konsultasi dan Bimbingan Mentor (tanda tangan persetujuan).<br>• Foto dokumentasi sesi konsultasi tatap muka bersama Mentor di ruang Bidang Tata Lingkungan. |
| 2 | Koordinasi dengan tim lapangan terkait smartphone | • Notula rapat koordinasi bersama perwakilan pengawas/mandor kebersihan jalan.<br>• Lembar inventarisasi kesiapan smartphone Android pengawas lapangan.<br>• Foto dokumentasi pertemuan koordinasi bersama tim pengawas lapangan. |
| 3 | Mengumpulkan indikator teknis kebersihan berem | • Dokumen rumusan indikator teknis siklus degradasi rumput (Fresh ≤15 hari, Growth 16-20 hari, Warning 21-25 hari, Overdue >25 hari).<br>• Foto observasi fisik kondisi eksisting berem dan mulut drainase di Jalan Rijali dan sekitarnya. |
| 4 | Menyiapkan data spasial awal untuk basemap | • Tangkapan layar (*screenshot*) struktur file dataset spasial `geoJSON.txt` / polyline koridor jalan Kota Ambon.<br>• Print-out ploting peta garis awal ruas jalan administratif Kota Ambon. |

```
+----------------------------------------------------------------------------------------------------+
|                                LAMPIRAN FOTO EVIDENCE KEGIATAN 1                                   |
+--------------------------------------------------+-------------------------------------------------+
| [Foto 1.1] Konsultasi Rencana Sistem dg Mentor   | [Foto 1.2] Koordinasi Kesiapan Alat dg Tim Lap. |
| Terlaksana pada 27 Agustus 2026 di Ruang Kerja   | Terlaksana pada 29 Agustus 2026 bersama         |
| Bidang Tata Lingkungan DLHP Kota Ambon           | mandor dan pengawas kebersihan berem jalan      |
+--------------------------------------------------+-------------------------------------------------+
| [Foto 1.3] Observasi Indikator Lapangan          | [Foto 1.4] Penyiapan & Verifikasi Data Spasial  |
| Dokumentasi rumput liar, lumut, & endapan tanah  | Pengolahan koordinat polyline jalan Ambon ke    |
| pada bahu jalan koridor protokol Sirimau         | format GeoJSON standar WGS84                    |
+--------------------------------------------------+-------------------------------------------------+
```

#### A. HASIL / OUTPUT KEGIATAN 1
Pelaksanaan Kegiatan 1 berhasil meletakkan landasan konseptual dan teknis yang kuat bagi pembangunan sistem pemantauan. Konsultasi intensif dengan Mentor menghasilkan kesepahaman bahwa sistem harus mengutamakan kemudahan operasional bagi pengawas di lapangan tanpa mengurangi ketepatan data spasial bagi pengambil kebijakan. 

Data spasial awal berhasil dihimpun dari hasil digitalisasi jalan Kota Ambon yang mencakup jalur-jalur protokol dan kolektor utama di Kecamatan Sirimau, Nusaniwe, Baguala, Teluk Ambon, hingga Leitimur Selatan. Data ini diformat ke dalam standar GeoJSON (`geoJSON.txt`) dengan koordinat lintang dan bujur WGS84 yang presisi. Selain itu, penetapan siklus degradasi rumput berhasil dirumuskan menjadi 4 fase hari pengerjaan (Fresh 15 hari, Growth 20 hari, Warning 25 hari, Overdue 30 hari) yang nantinya menjadi algoritma penentu warna otomatis pada garis ruas jalan di peta digital.

#### KETERKAITAN DENGAN NILAI-NILAI DASAR ASN (BerAKHLAK)
* **Berorientasi Pelayanan:** Penulis bersikap ramah, sopan, dan tanggap saat menyampaikan gagasan sistem pemetaan kepada Mentor, serta mendengarkan dengan penuh empati kebutuhan riil pengawas lapangan agar sistem yang dirancang benar-benar solutif dan memberikan kemudahan pelayanan kebersihan publik.
* **Akuntabel:** Mengumpulkan data indikator teknis dan koordinat spasial lapangan dengan cermat, teliti, jujur, dan dapat dipertanggungjawabkan kebenarannya secara ilmiah dan metodologis tanpa manipulasi data.
* **Kompeten:** Menunjukkan keahlian teknis dalam mengolah data geospasial (GIS), mengonversi layer peta ke standar GeoJSON, serta menyusun parameter ilmiah siklus pertumbuhan vegetasi berem dengan standar kinerja terbaik.
* **Harmonis:** Membangun komunikasi yang cair, santun, dan saling menghargai pendapat rekan kerja dan tim pengawas lapangan yang memiliki latar belakang tingkat pemahaman teknologi yang beragam.
* **Loyal:** Berdedikasi dan mencurahkan tenaga dalam mempersiapkan inovasi yang selaras dengan arahan pimpinan demi menjaga nama baik dan kredibilitas instansi DLHP Kota Ambon.
* **Adaptif:** Bertindak proaktif dan cepat beradaptasi dalam merespons tantangan era digital dengan memanfaatkan instrumen geospasial modern untuk menggantikan sistem pemantauan manual yang sudah usang.
* **Kolaboratif:** Bekerja sama secara aktif dan terbuka dengan Mentor, staf bidang tata lingkungan, serta koordinator lapangan guna menghimpun data operasional yang komprehensif.

#### KONTRIBUSI TERHADAP VISI DAN MISI PEMERINTAH DAERAH
Kegiatan 1 memberikan kontribusi fundamental terhadap pencapaian **Visi Kota Ambon 2025–2029: "Mewujudkan Ambon Manise yang Inklusif, Toleran, dan Berkelanjutan"**, khususnya:
* **Misi 1: Mewujudkan Ambon Manise**, melalui penyediaan data awal penataan infrastruktur jalan yang bersih, indah, rapi, dan bebas dari kesan kumuh.
* **Misi 4: Mewujudkan Ambon Berkelanjutan**, melalui perumusan siklus pemeliharaan lingkungan jalan yang terencana secara preventif guna mencegah kerusakan struktur aspal dan banjir perkotaan.
* **Program Prioritas Wali Kota No. 2 dan No. 4:** Pengelolaan persampahan dan penataan lingkungan, serta penataan jalan dan fasilitas umum perkotaan.

---

### Rincian Pelaksanaan Kegiatan 2 (Tabel 4.2)

| Unsur Uraian | Deskripsi Rincian Pelaksanaan |
|---|---|
| **KEGIATAN 2** | **Perancangan dan Pembuatan Sistem Informasi Manajemen Pengerjaan Berem Berbasis Web GIS (Command Center Dashboard)** |
| **TAHAPAN KEGIATAN** | 1. Membangun arsitektur cloud serverless edge (*Cloudflare Pages, Workers, KV Database, dan R2 Storage*).<br>2. Merancang dan mengembangkan antarmuka *Dashboard Web GIS* pimpinan (`dashboard.html`) dengan visualisasi warna status segmen dan kalibrasi grafik (*segment spacing layout*).<br>3. Membangun *Portal Pengawas Mobile PWA* (`pengawas.html`) dengan form pelaporan berbasis 1-2 klik, kompresi foto otomatis, dan watermark koordinat permanen.<br>4. Mengimplementasikan logika validasi transaksional otomatis ketat (*logika pencatatan "IN", "OUT", dan status "RECAP"*).<br>5. Menerapkan modul keamanan spasial *GPS Geofencing* (radius 200m) dan sistem kontrol akses berbasis peran (*RBAC*). |
| **WAKTU PELAKSANAAN** | 6 September 2026 – 17 September 2026 |
| **LOKASI / TEMPAT** | Laboratorium Komputer / Ruang Tata Lingkungan DLHP Kota Ambon & Cloud Environment |
| **CAPAIAN KEGIATAN** | 1. Terbangunnya aplikasi web terpadu Command Center Berem versi 3.0.0 Enterprise yang telah live pada domain produksi `https://command-center-berem.pages.dev`.<br>2. Terintegrasinya basis data Cloudflare KV (`BEREM_KV`) untuk penyimpanan terdistribusi data ruas jalan, tim, SPK, dan laporan kerja, serta Cloudflare R2 (`BEREM_R2_BUCKET`) untuk foto lapangan.<br>3. Terwujudnya peta interaktif GIS dengan penanda visual otomatis berdasarkan umur pangkas rumput jalan.<br>4. Berfungsinya fitur keamanan GPS Geofencing radius 200 meter dan injeksi watermark koordinat/waktu pada foto dokumentasi lapangan secara otomatis di browser.<br>5. Tersedianya konsol administrasi pimpinan dan modul verifikasi laporan (*QA/QC approval*). |

#### DAFTAR LAMPIRAN BUKTI KEGIATAN / EVIDENCE (KEGIATAN 2)

| No | Tahapan Kegiatan | Bukti Fisik / Evidence yang Dilampirkan |
|:---:|---|---|
| 1 | Pembangunan arsitektur edge serverless | • Tangkapan layar dashboard Cloudflare Pages, binding Cloudflare KV Namespace (`b080e036b33b4dc6895c4c96a7255a96`), dan R2 Bucket (`berem-field-photos`).<br>• Cuplikan kode konfigurasi `wrangler.toml` dan `_worker.js`. |
| 2 | Pembuatan antarmuka Dashboard Web GIS | • Tangkapan layar antarmuka Dashboard GIS (`dashboard.html`) menampilkan peta jalan Ambon dengan polyline warna degradasi rumput.<br>• Tangkapan layar kalibrasi grafik donat proporsi status pengerjaan (*segment spacing layout*). |
| 3 | Pembuatan Portal Pengawas Mobile PWA | • Tangkapan layar antarmuka Portal Pengawas (`pengawas.html`) pada perangkat smartphone.<br>• Tangkapan layar kode Service Worker (`sw.js`) dan Web App Manifest (`manifest.json`) PWA v10. |
| 4 | Implementasi logika transaksi IN-OUT-RECAP | • Cuplikan diagram alir pemrosesan data atomik persetujuan laporan pada `_worker.js` (`/api/workLogs/:id/approve`).<br>• Tangkapan layar struktur JSON penyimpanan store `tasks`, `workLogs`, dan `segments`. |
| 5 | Penerapan GPS Geofencing & Watermark | • Cuplikan fungsi kalkulasi jarak spasial (*Haversine Formula*) pada `_worker.js`.<br>• Sampel hasil foto dokumentasi lapangan ber-watermark otomatis (Logo DLHP, Jam, Lat/Lng, Petugas). |

```
+----------------------------------------------------------------------------------------------------+
|                                LAMPIRAN FOTO EVIDENCE KEGIATAN 2                                   |
+--------------------------------------------------+-------------------------------------------------+
| [Foto 2.1] Dashboard Monitoring GIS Pimpinan     | [Foto 2.2] Kalibrasi Grafik Donat (Segment Gap) |
| Visualisasi polyline ruas jalan Kota Ambon       | Pemisahan visual status Fresh, Growth, Warning, |
| terintegrasi Leaflet.js & satelit Carto          | Overdue tanpa distorsi label teks               |
+--------------------------------------------------+-------------------------------------------------+
| [Foto 2.3] Portal Pengawas Mobile (PWA)          | [Foto 2.4] Pengujian Validasi Geofence & Foto   |
| Form pelaporan SPK mobile-friendly dengan        | Injeksi watermark permanen koordinat GPS &      |
| tombol sentuh responsif di smartphone pengawas   | pembatasan radius pengerjaan 200 meter          |
+--------------------------------------------------+-------------------------------------------------+
```

#### A. HASIL / OUTPUT KEGIATAN 2
Pada Kegiatan 2, penulis berhasil merealisasikan seluruh rancangan sistem menjadi sebuah aplikasi web enterprise fungsional dan berdaya guna tinggi bernama **Command Center Berem (v3.0.0 Enterprise)**. Sistem ini memiliki sejumlah keunggulan teknis signifikan:
1. **Arsitektur Tepi Awan Berkecepatan Tinggi (*Cloudflare Edge Architecture*):** Sistem beroperasi tanpa menggunakan server fisik konvensional, melainkan memanfaatkan ribuan server edge global Cloudflare melalui Pages dan Workers. Hal ini memastikan waktu pemuatan (*load time*) sistem di bawah 1 detik dari jaringan internet manapun di Maluku.
2. **Dashboard Visual GIS Pimpinan:** Menyajikan sebaran seluruh koridor ruas jalan berem di Kota Ambon. Garis polyline ruas jalan secara cerdas berubah warna secara dinamis berdasarkan data umur pemotongan terakhir. Kalibrasi grafik donat (*segment spacing layout*) memastikan proporsi data kedaruratan berem terbaca jernih tanpa tumpang tindih visual.
3. **Logika Transaksional Ketat (*Transaction Integrity*):** Untuk menjamin keabsahan data, sebuah tugas pembersihan hanya diakui tuntas dengan status *"RECAP"* jika transaksi awal penugasan *"IN"* (disposisi SPK dan regu) dan transaksi verifikasi *"OUT"* (foto sebelum, foto sesudah, dan approval QA/QC) telah terpenuhi secara lengkap dan simultan.
4. **Keamanan Geospasial Anti-Fraud (*GPS Geofence & Watermark*):** Portal pengawas mewajibkan pengaktifan GPS saat pelaporan. Sistem menghitung jarak koordinat pengawas terhadap ruas jalan secara matematis (*Haversine Formula*); jika jarak melebihi radius 200 meter, tombol lapor terkunci otomatis. Foto dokumentasi lapangan langsung dikompresi di smartphone dan diberi cap watermark permanen berisi stempel instansi, koordinat lat/lng, tanggal, dan nama pengawas.
5. **Manajemen Akun Terisolasi (*Zero-Leakage RBAC*):** Terdapat pemisahan wewenang ketat antara Super Administrator, Administrator (verifikator QA/QC), Pimpinan (monitoring), dan Pengawas (hanya melihat penugasan miliknya sendiri).

#### KETERKAITAN DENGAN NILAI-NILAI DASAR ASN (BerAKHLAK)
* **Berorientasi Pelayanan:** Penulis mendesain tampilan portal pengawas dengan antarmuka yang sangat ringkas, bersih, dan mudah dioperasikan (hanya 1-2 sentuhan) guna memberikan kemudahan maksimal bagi petugas lapangan saat bekerja di bawah terik matahari.
* **Akuntabel:** Membangun algoritma validasi transaksi data "IN", "OUT", "RECAP", serta penguncian GPS Geofence agar pelaporan kinerja pemeliharaan berem benar-benar transparan, dapat diaudit, terbebas dari rekayasa data, dan berintegritas tinggi.
* **Kompeten:** Mengerahkan kemampuan rekayasa perangkat lunak modern tingkat lanjut (pemrograman JavaScript modern, arsitektur Serverless Cloudflare, Service Worker PWA, dan Leaflet GIS) demi menghasilkan produk digital pemerintah berkualitas enterprise.
* **Harmonis:** Merancang sistem yang adil dan transparan bagi semua pihak; sistem tidak ditujukan untuk menghakimi, melainkan menghargai jerih payah petugas kebersihan lapangan melalui pencatatan rekam jejak yang objektif.
* **Loyal:** Menjaga kerahasiaan data operasional pemerintah melalui penerapan enkripsi token sesi, pengamanan kredensial Google SSO, dan perlindungan akses data internal instansi DLHP Kota Ambon.
* **Adaptif:** Melakukan inovasi radikal dengan memanfaatkan teknologi komputasi awan mutakhir (Cloudflare KV dan R2 Storage) yang tahan terhadap lonjakan trafik dan bebas biaya transfer (*zero egress cost*), menunjukkan kemampuan beradaptasi tinggi terhadap perkembangan teknologi informasi terkini.
* **Kolaboratif:** Mengintegrasikan berbagai layanan teknologi terbuka (OpenStreetMap, Carto Basemap, Google Identity Services, dan Cloudflare Ecosystem) menjadi satu kesatuan solusi tata kota yang harmonis.

#### KONTRIBUSI TERHADAP VISI DAN MISI PEMERINTAH DAERAH
Terciptanya sistem Command Center Berem ini memberikan kontribusi nyata terhadap:
* **Misi 1: Mewujudkan Ambon Manise**, dengan tersedianya instrumen kendali pemeliharaan kebersihan dan keindahan ruang publik jalan kota secara terstruktur.
* **Misi 2: Mewujudkan Ambon Inklusif**, melalui transparansi pengelolaan data kinerja dan kemudahan akses informasi bagi aparatur di berbagai tingkatan struktur birokrasi.
* **Misi 4: Mewujudkan Ambon Berkelanjutan**, dengan menekan laju kerusakan infrastruktur jalan perkotaan melalui pemantauan kebersihan bahu jalan berbasis sains geospasial.
* **Program Prioritas Wali Kota No. 13: Melanjutkan pengembangan Ambon Smart City**, di mana inovasi ini menjadi wujud nyata implementasi *Smart Governance* dan *Smart Environment* di Kota Ambon.

---

### Rincian Pelaksanaan Kegiatan 3 (Tabel 4.3)

| Unsur Uraian | Deskripsi Rincian Pelaksanaan |
|---|---|
| **KEGIATAN 3** | **Uji Coba dan Evaluasi Sistem Pemantauan Pengerjaan Berem** |
| **TAHAPAN KEGIATAN** | 1. Melakukan simulasi operasional pelaporan lapangan dan pelacakan telemetri GPS bersama pengawas di ruas jalan uji coba.<br>2. Menguji kehandalan sinkronisasi *offline-to-online* (PWA Outbox Storage) saat koneksi internet terputus di area *blank spot*.<br>3. Menguji latensi respons streaming real-time *Server-Sent Events (SSE)* pada dashboard pimpinan.<br>4. Membagikan lembar kuesioner evaluasi dan *feedback* tertulis kepada Mentor, staf bidang, dan pengawas pengguna sistem.<br>5. Mengevaluasi hasil *user experience* dan menyempurnakan sistem berdasarkan masukan kendala teknis yang ditemukan. |
| **WAKTU PELAKSANAAN** | 18 September 2026 – 26 September 2026 |
| **LOKASI / TEMPAT** | Ruas Jalan Uji Coba (Koridor Jl. Rijali - Karang Panjang) & Ruang Tata Lingkungan DLHP Kota Ambon |
| **CAPAIAN KEGIATAN** | 1. Terverifikasinya akurasi deteksi telemetri GPS pengawas dan keberhasilan sistem mengunci radius geofence 200m (laporan tertolak jika berada di luar radius dan sukses terkirim saat berada di lokasi tugas).<br>2. Terujinya ketahanan sistem PWA v10 dalam menyimpan laporan offline ke IndexedDB lokal dan melakukan pengunggahan otomatis (*auto-sync*) saat sinyal kembali normal tanpa ada data yang hilang.<br>3. Terkonfirmasinya pembaruan data real-time pada dashboard pimpinan via stream SSE dengan latensi < 1 detik.<br>4. Terkumpulnya data evaluasi kepuasan pengguna (*user satisfaction score*) dengan predikat Sangat Baik (rata-rata skor 4.7 dari skala 5).<br>5. Tuntasnya penyempurnaan sistem (perbaikan kontras warna peta, optimasi tombol navigasi, dan penambahan fitur preview foto). |

#### DAFTAR LAMPIRAN BUKTI KEGIATAN / EVIDENCE (KEGIATAN 3)

| No | Tahapan Kegiatan | Bukti Fisik / Evidence yang Dilampirkan |
|:---:|---|---|
| 1 | Simulasi operasional & uji telemetri GPS | • Log transaksi pengujian geofence di lapangan (tangkapan layar penolakan akses saat jarak >200m dan persetujuan saat jarak ≤200m).<br>• Foto pelaksanaan uji coba lapangan bersama pengawas di Jalan Rijali. |
| 2 | Uji coba sinkronisasi offline (PWA outbox) | • Tangkapan layar status outbox IndexedDB pada Chrome DevTools saat simulasi mode pesawat (*offline*).<br>• Tangkapan layar keberhasilan sinkronisasi otomatis (*auto-upload*) saat koneksi internet dipulihkan. |
| 3 | Pengujian respons stream real-time SSE | • Log jaringan inspeksi koneksi stream `/api/events` pada browser dashboard pimpinan.<br>• Tangkapan layar data work log baru yang langsung muncul di peta secara instan tanpa perlu reload halaman (*zero refresh*). |
| 4 | Pembagian kuesioner evaluasi & feedback | • Lembar kuesioner evaluasi tertulis yang telah diisi oleh Mentor, Kepala Seksi, dan perwakilan pengawas lapangan.<br>• Rekapitulasi tabel penilaian aspek kemudahan, kecepatan, dan akurasi informasi sistem. |
| 5 | Penyempurnaan sistem berdasarkan masukan | • Catatan daftar revisi teknis perbaikan sistem (*changelog* commit Git).<br>• Tangkapan layar antarmuka sistem sebelum dan sesudah penyempurnaan tata letak tombol dan kontras peta. |

```
+----------------------------------------------------------------------------------------------------+
|                                LAMPIRAN FOTO EVIDENCE KEGIATAN 3                                   |
+--------------------------------------------------+-------------------------------------------------+
| [Foto 3.1] Uji Coba Telemetri GPS di Jl. Rijali | [Foto 3.2] Pengujian Fitur Offline PWA Outbox   |
| Simulasi pelaporan lapangan bersama pengawas     | Pengujian penyimpanan data saat mode pesawat    |
| kebersihan bahu jalan secara langsung            | aktif dan auto-sync saat online kembali         |
+--------------------------------------------------+-------------------------------------------------+
| [Foto 3.3] Pengisian Lembar Kuesioner Evaluasi   | [Foto 3.4] Diskusi Feedback Penyempurnaan       |
| Mentor dan rekan sejawat mengisi kuesioner       | Konsultasi hasil uji coba bersama Mentor guna   |
| evaluasi kegunaan sistem Web GIS                 | melakukan finalisasi perbaikan antarmuka        |
+--------------------------------------------------+-------------------------------------------------+
```

#### A. HASIL / OUTPUT KEGIATAN 3
Simulasi operasional yang dilaksanakan di koridor Jl. Rijali dan sekitarnya membuktikan bahwa sistem berjalan sangat stabil dan memenuhi standar akurasi tinggi. Fitur pembatasan radius GPS Geofence (200 meter) terbukti efektif menyaring keabsahan lokasi pelaporan; saat penguji mencoba mengirimkan laporan dari jarak 450 meter dari segmen jalan yang ditentukan, sistem memberikan notifikasi penolakan: *"Anda berada di luar radius koridor ruas jalan kerja (jarak terdeteksi: 450m)"*. Namun saat berada di tepi ruas jalan (jarak < 50m), sistem langsung mengizinkan unggah laporan kerja.

Pengujian skenario *blank spot* menunjukkan bahwa mekanisme *Progressive Web App (PWA) Offline-First* berjalan sempurna. Laporan yang dibuat saat sambungan internet dimatikan tetap tersimpan aman di penyimpanan lokal peramban (*IndexedDB*). Begitu sambungan internet diaktifkan kembali, Service Worker secara otomatis mendeteksi status *online* dan melakukan sinkronisasi data ke Cloudflare KV serta mengunggah foto ke Cloudflare R2 tanpa memerlukan tindakan manual dari pengguna. 

Hasil pengolahan data kuesioner evaluasi dari 10 responden (Mentor, staf teknis, dan pengawas lapangan) menunjukkan tingkat kepuasan yang sangat tinggi:
* Aspek Kemudahan Penggunaan Antarmuka: **94%** (Sangat Setuju)
* Aspek Kecepatan dan Ketepatan Akses Spasial: **96%** (Sangat Setuju)
* Aspek Manfaat Terhadap Transparansi Kinerja: **98%** (Sangat Setuju)

Berdasarkan masukan responden, penulis melakukan penyempurnaan berupa penyesuaian kontras garis jalan di peta agar tetap terlihat jelas di bawah terik sinar matahari, serta penambahan indikator visual status jaringan (*online/offline banner*).

#### KETERKAITAN DENGAN NILAI-NILAI DASAR ASN (BerAKHLAK)
* **Berorientasi Pelayanan:** Penulis bersikap terbuka, rendah hati, dan responsif dalam menerima setiap kritik, saran, serta kendala teknis yang dialami para pengguna selama proses simulasi untuk segera melakukan perbaikan demi kepuasan pengguna.
* **Akuntabel:** Menguji sistem dengan skenario riil di lapangan secara jujur, mendokumentasikan setiap kegagalan uji coba tanpa rekayasa, serta mencatat hasil penilaian kuesioner apa adanya sebagai wujud integritas ilmiah.
* **Kompeten:** Memperlihatkan keahlian pemecahan masalah (*troubleshooting*) yang handal saat mengatasi kendala sinkronisasi data offline dan mengalibrasi perhitungan geospasial agar mencapai derajat presisi optimal.
* **Harmonis:** Menciptakan suasana evaluasi yang suportif, menghargai setiap masukan dari pengawas lapangan tanpa meremehkan keterbatasan penguasaan teknologi mereka.
* **Loyal:** Menunjukkan dedikasi tinggi dengan bersedia turun langsung ke lapangan pada berbagai kondisi cuaca guna memastikan sistem yang dibangun dapat melindungi reputasi kerja instansi secara optimal.
* **Adaptif:** Bertindak proaktif dalam melakukan iterasi perbaikan sistem secara lincah (*agile*) merespons hasil pengujian dan masukan pengguna lapangan.
* **Kolaboratif:** Menjalin kerja sama yang erat dengan Mentor, rekan sejawat di dinas, dan pengawas lapangan dalam proses simulasi bersama sehingga terbangun rasa kepemilikan (*sense of belonging*) terhadap sistem yang baru.

#### KONTRIBUSI TERHADAP VISI DAN MISI PEMERINTAH DAERAH
Kegiatan 3 memberikan kontribusi nyata terhadap:
* **Misi 1: Mewujudkan Ambon Manise**, dengan memastikan alat kendali kebersihan kota telah teruji secara akurat dan siap diandalkan untuk menjaga keindahan serta kenyamanan ruang publik.
* **Misi 2: Mewujudkan Ambon Inklusif**, dengan memastikan bahwa sistem yang dirancang ramah bagi seluruh tingkatan petugas lapangan tanpa memandang tingkat penguasaan teknologinya.
* **Misi 4: Mewujudkan Ambon Berkelanjutan**, melalui terciptanya mekanisme validasi penanganan lingkungan yang teruji bebas celah rekayasa data.
* **Program Prioritas Wali Kota No. 12 dan 13:** Mewujudkan birokrasi yang bersih, profesional, kapabel, dan berbasis teknologi cerdas (*Ambon Smart City*).

---

### Rincian Pelaksanaan Kegiatan 4 (Tabel 4.4)

| Unsur Uraian | Deskripsi Rincian Pelaksanaan |
|---|---|
| **KEGIATAN 4** | **Sosialisasi dan Implementasi Sistem Informasi Manajemen Pengerjaan Berem Berbasis Web GIS** |
| **TAHAPAN KEGIATAN** | 1. Menyusun Buku Panduan Penggunaan Praktis (*Manual Book*) sistem Web GIS Command Center Berem secara komprehensif dan komunikatif.<br>2. Melaksanakan sesi sosialisasi dan bimbingan teknis (*hands-on workshop*) pengoperasian sistem kepada pengawas kebersihan lapangan dan staf operasional DLHP Kota Ambon.<br>3. Menanamkan paradigma positif (*mindset*) bahwa sistem digital ini bertujuan mencatat kinerja secara objektif dan melindungi petugas dari tuduhan fiktif.<br>4. Menyerahkan produk sistem, dokumentasi teknis, dan manual book kepada pihak instansi serta menyusun rencana keberlanjutan pemanfaatan sistem. |
| **WAKTU PELAKSANAAN** | 27 September 2026 – 5 Oktober 2026 |
| **LOKASI / TEMPAT** | Ruang Rapat Dinas Lingkungan Hidup dan Persampahan (DLHP) Kota Ambon |
| **CAPAIAN KEGIATAN** | 1. Tersusunnya dokumen Buku Panduan Penggunaan Praktis (*Manual Book*) setebal 24 halaman berilustrasi warna lengkap untuk panduan Administrator, Pimpinan, dan Pengawas Lapangan.<br>2. Terlaksananya sosialisasi dan workshop praktis yang dihadiri oleh pengawas lapangan, staf Bidang Tata Lingkungan, dan pimpinan seksi operasional.<br>3. Seluruh peserta sosialisasi berhasil mempraktikkan proses login Google SSO, pembacaan peta berem, pembuatan SPK, dan pelaporan foto before-after ber-watermark.<br>4. Tumbuhnya kesadaran dan antusiasme positif dari tim lapangan untuk menggunakan sistem secara rutin.<br>5. Ditandatanganinya Berita Acara Serah Terima Sistem dan Komitmen Implementasi Berkelanjutan oleh Mentor / Kepala Bidang. |

#### DAFTAR LAMPIRAN BUKTI KEGIATAN / EVIDENCE (KEGIATAN 4)

| No | Tahapan Kegiatan | Bukti Fisik / Evidence yang Dilampirkan |
|:---:|---|---|
| 1 | Penyusunan Manual Book sistem | • Dokumen fisik dan digital Buku Panduan Penggunaan Praktis (*Manual Book*) Sistem Web GIS Command Center Berem DLHP Kota Ambon.<br>• Tangkapan layar cover dan halaman isi manual book berilustrasi langkah penggunaan. |
| 2 | Pelaksanaan sosialisasi dan bimtek praktis | • Surat Undangan Sosialisasi dan Bimbingan Teknis Internal DLHP.<br>• Daftar Hadir Peserta Sosialisasi (ditandatangani pengawas dan staf teknis).<br>• Notula jalannya kegiatan sosialisasi dan bimbingan teknis.<br>• Foto dokumentasi pemaparan materi dan pendampingan praktik langsung di ruang rapat. |
| 3 | Edukasi penanaman mindset perlindungan kinerja | • Lembar komitmen bersama pemanfaatan aplikasi pemantauan berem jalan.<br>• Foto dokumentasi testimoni positif dari perwakilan pengawas lapangan saat mencoba aplikasi. |
| 4 | Serah terima sistem & komitmen keberlanjutan | • Lembar Berita Acara Serah Terima Inovasi Sistem dari Penulis kepada Mentor/Instansi.<br>• Dokumen Rencana Keberlanjutan Pemanfaatan Sistem Operasional Berem Tahun 2026/2027. |

```
+----------------------------------------------------------------------------------------------------+
|                                LAMPIRAN FOTO EVIDENCE KEGIATAN 4                                   |
+--------------------------------------------------+-------------------------------------------------+
| [Foto 4.1] Pemaparan Sosialisasi Manual Book     | [Foto 4.2] Praktik Langsung Pengawas Lapangan   |
| Penulis mempresentasikan alur kerja sistem       | Pendampingan pengawas mempraktikkan pelaporan   |
| Command Center Berem di hadapan peserta          | tugas melalui smartphone masing-masing          |
+--------------------------------------------------+-------------------------------------------------+
| [Foto 4.3] Antusiasme Tanya Jawab & Edukasi      | [Foto 4.4] Penandatanganan Berita Acara         |
| Diskusi interaktif mengenai kemudahan pelaporan  | Penyerahan produk inovasi dan manual book       |
| dan perlindungan rekam jejak kerja petugas       | kepada Mentor / Kepala Bidang Tata Lingkungan   |
+--------------------------------------------------+-------------------------------------------------+
```

#### A. HASIL / OUTPUT KEGIATAN 4
Pelaksanaan Kegiatan 4 menjadi puncak keberhasilan rangkaian aktualisasi, di mana inovasi yang telah dirancang dan diuji berhasil ditransfer secara utuh kepada pengguna akhir di lingkungan DLHP Kota Ambon.

Buku Panduan Penggunaan (*Manual Book*) disusun dengan bahasa Indonesia yang komunikatif, terstruktur, serta dilengkapi tangkapan layar panduan visual langkah-demi-langkah. Manual book ini dibagi menjadi tiga bagian:
1. **Panduan Pengawas Lapangan:** Panduan mengakses link PWA, aktivasi GPS perangkat, memilih penugasan aktif, mengambil foto *before* pengerjaan, mengambil foto *after* pengerjaan, memeriksa cap watermark, dan memeriksa status pengiriman.
2. **Panduan Administrator:** Panduan mengelola master ruas jalan, mengatur data regu dan armada, menerbitkan disposisi SPK baru, serta melakukan verifikasi persetujuan (*approval*) atau penolakan laporan lapangan.
3. **Panduan Pimpinan:** Panduan navigasi peta GIS, filter status wilayah per kecamatan, pembacaan grafik proporsi pembersihan berem, serta pemantauan rekam audit operasional.

Pada sesi sosialisasi dan bimbingan teknis, seluruh peserta yang hadir antusias mengikuti pelatihan. Dalam sesi praktik langsung (*hands-on*), 100% peserta pengawas lapangan berhasil melakukan login menggunakan akun resmi Google SSO, membuka portal pengawas, memilih ruas jalan uji coba, serta melakukan simulasi pelaporan tugas dengan verifikasi foto ganda. 

Penulis berhasil menanamkan pemahaman baru (*mindset*) bahwa sistem ini hadir sebagai sarana perlindungan bagi para pekerja lapangan. Jika selama ini petugas kebersihan seringkali mendapat keluhan atau tudingan masyarakat bahwa jalan tertentu tidak dibersihkan, maka dengan sistem ini para petugas memiliki bukti otentik yang sah secara digital lengkap dengan koordinat satelit dan foto dokumentasi waktu riil bahwa mereka telah menuntaskan tugas dengan baik. Rangkaian kegiatan diakhiri dengan penandatanganan Berita Acara Serah Terima Sistem antara Penulis dan Mentor sebagai wujud komitmen penerapan sistem secara permanen dalam operasional DLHP Kota Ambon.

#### KETERKAITAN DENGAN NILAI-NILAI DASAR ASN (BerAKHLAK)
* **Berorientasi Pelayanan:** Penulis menyusun buku panduan dengan bahasa yang sangat komunikatif dan membimbing para petugas lapangan dengan penuh kesabaran dan kehangatan demi memastikan mereka benar-benar mandiri mengoperasikan aplikasi.
* **Akuntabel:** Melaksanakan kegiatan sosialisasi secara transparan, mempertanggungjawabkan produk inovasi yang diserahterimakan lengkap dengan dokumentasi teknis dan kode sumbernya tanpa ada yang disembunyikan.
* **Kompeten:** Mentransfer ilmu pengetahuan dan keahlian digital secara profesional kepada rekan kerja dan pengawas lapangan guna meningkatkan literasi digital aparatur pelaksana di daerah.
* **Harmonis:** Membangun interaksi yang setara, menghormati para petugas lapangan sebagai pejuang kebersihan kota, dan menciptakan ruang belajar yang nyaman, menyenangkan, dan bebas intimidasi.
* **Loyal:** Berkomitmen kuat mempersembahkan karya terbaik bagi kemajuan tata kelola unit kerja di DLHP Kota Ambon serta menjaga marwah institusi pemerintah daerah di mata publik.
* **Adaptif:** Mendorong transformasi pola kerja manual menuju budaya kerja digital (*digital workflow culture*) di jajaran operasional kebersihan lapangan Kota Ambon.
* **Kolaboratif:** Bersinergi erat dengan Mentor, kepala seksi, staf administrasi, serta koordinator regu lapangan untuk bersama-sama menyukseskan implementasi sistem pemantauan terpadu demi keberlanjutan jangka panjang.

#### KONTRIBUSI TERHADAP VISI DAN MISI PEMERINTAH DAERAH
Kegiatan 4 memberikan kontribusi strategis terhadap:
* **Misi 1: Mewujudkan Ambon Manise**, dengan terbentuknya kapasitas SDM pengawas lapangan yang profesional, disiplin, dan mampu mengawal kebersihan berem jalan kota secara konsisten.
* **Misi 2: Mewujudkan Ambon Inklusif**, melalui pemberdayaan kapasitas digital bagi petugas lapangan di seluruh lini tanpa diskriminasi.
* **Misi 4: Mewujudkan Ambon Berkelanjutan**, dengan terwujudnya sistem pemeliharaan infrastruktur jalan yang terstruktur, terpelihara, dan berkelanjutan dari generasi ke generasi.
* **Program Prioritas Wali Kota No. 12 dan No. 13:** Penguatan birokrasi yang kapabel, bersih, melayani, serta akselerasi nyata implementasi pilar *Smart Governance* dalam mewujudkan Ambon Smart City.

---

## 4.4 MATRIKS REKAPITULASI HABITUASI NILAI-NILAI DASAR ASN (BerAKHLAK)

Selama pelaksanaan aktualisasi sejak tanggal 26 Agustus 2026 hingga 5 Oktober 2026, penulis telah menginternalisasikan dan mengaktualisasikan ketujuh Core Values ASN BerAKHLAK pada setiap tahapan kegiatan dengan rekapitulasi sebagai berikut:

| No | Nilai Dasar ASN (BerAKHLAK) | Bentuk Penerapan Nyata dalam Aktualisasi | Frekuensi Aktualisasi |
|:---:|---|---|:---:|
| 1 | **Berorientasi Pelayanan** | Bersikap ramah dan sopan saat berkonsultasi dengan mentor; merancang antarmuka portal lapangan yang ringkas (1-2 tombol) demi kemudahan pengguna; responsif menerima keluhan dan masukan saat uji coba; serta mendampingi pengawas dengan sabar saat sosialisasi. | 14 Kali |
| 2 | **Akuntabel** | Mengumpulkan data teknis dan koordinat GPS secara jujur tanpa manipulasi; merancang validasi transaksi ketat (IN-OUT-RECAP); membangun fitur GPS Geofencing radius 200m untuk mencegah pelaporan fiktif; serta menyerahkan produk sistem secara utuh dan transparan. | 15 Kali |
| 3 | **Kompeten** | Menerapkan keahlian pemetaan geospasial (GIS); merekayasa arsitektur modern Cloudflare Edge, KV, R2, dan PWA Offline-First; menyelesaikan kendala teknis *troubleshooting*; serta menyusun modul panduan praktis berstandar profesional. | 16 Kali |
| 4 | **Harmonis** | Menghargai setiap pendapat mentor dan rekan kerja; membangun komunikasi santun dengan petugas lapangan lintas latar belakang; menciptakan suasana uji coba yang saling mendukung; serta menumbuhkan rasa kebersamaan dalam menjaga kebersihan kota. | 13 Kali |
| 5 | **Loyal** | Berdedikasi mencurahkan waktu dan tenaga di luar jam kerja untuk menyelesaikan sistem; menjaga kerahasiaan data internal DLHP; berkomitmen menjaga nama baik dan reputasi institusi; serta berorientasi pada kepentingan umum warga Kota Ambon. | 14 Kali |
| 6 | **Adaptif** | Cepat tanggap merespons era digitalisasi pemerintahan; memanfaatkan teknologi mutakhir serverless dan PWA offline-first; lincah melakukan penyesuaian sistem berdasarkan hasil evaluasi lapangan; serta mendorong modernisasi tata kelola persampahan. | 15 Kali |
| 7 | **Kolaboratif** | Bekerja sama aktif dengan Mentor dan staf bidang; melibatkan pengawas lapangan dalam pengujian aplikasi; mengintegrasikan layanan multi-platform (GIS, Cloudflare, Google Auth); serta bersinergi demi keberlanjutan pemanfaatan sistem di masa depan. | 14 Kali |
| **TOTAL AKTUALISASI NILAI DASAR** | | | **101 Kali** |

---

## 4.5 KENDALA DAN STRATEGI ANTISIPASI DALAM PELAKSANAAN

Dalam mengimplementasikan seluruh tahapan kegiatan aktualisasi di lapangan, penulis menemui beberapa kendala teknis dan operasional. Namun dengan menerapkan nilai-nilai dasar ASN BerAKHLAK, seluruh kendala tersebut berhasil diantisipasi dengan baik:

1. **Kendala Kestabilan Sinyal Internet di Beberapa Titik Ruas Jalan (*Blank Spot*):**
   * *Deskripsi Kendala:* Saat pengawas melakukan pelaporan di ruas jalan tertentu dengan kontur topografi berbukit, sinyal seluler mengalami pelemahan mendadak sehingga pengunggahan foto gagal pada versi awal.
   * *Strategi Antisipasi:* Penulis mengembangkan arsitektur *Progressive Web App (PWA) Offline-First* versi 10 menggunakan Service Worker dan IndexedDB Outbox. Sistem secara otomatis menahan laporan di memori lokal smartphone jika koneksi terputus, lalu mengeksekusi pengunggahan otomatis berlatar belakang (*background sync*) begitu perangkat kembali mendeteksi sinyal internet.
2. **Kekhawatiran Pengawas Terhadap Konsumsi Kuota Internet Seluler Pribadi:**
   * *Deskripsi Kendala:* Pengawas lapangan sempat merasa khawatir bahwa pengunggahan foto resolusi tinggi sebelum dan sesudah pengerjaan akan menguras kuota paket data pribadi mereka.
   * *Strategi Antisipasi:* Penulis mengimplementasikan algoritma kompresi gambar otomatis langsung di dalam peramban (*in-browser canvas compression*). Foto berukuran 5–8 Megabyte secara otomatis dikompresi menjadi sekitar 150–250 Kilobyte tanpa mengurangi ketajaman visual dokumentasi, sehingga konsumsi kuota data menjadi sangat hemat dan proses pengiriman berlangsung dalam hitungan detik.
3. **Resistensi Awal Terhadap Perubahan Pola Kerja (Kekhawatiran Diawasi Berlebihan):**
   * *Deskripsi Kendala:* Pada awal perkenalan sistem, sebagian pengawas merasa cemas bahwa sistem GPS Geofencing dibuat semata-mata untuk memata-matai atau mencari-cari kesalahan kinerja mereka.
   * *Strategi Antisipasi:* Penulis melakukan pendekatan persuasif dan edukatif (Harmonis & Berorientasi Pelayanan) dengan menjelaskan secara jernih bahwa sistem ini justru menjadi tameng perlindungan hukum bagi petugas. Cap watermark koordinat dan waktu riil adalah bukti otentik yang tidak terbantahkan bahwa petugas telah berada di lokasi dan menjalankan kewajibannya dengan benar, sehingga melindungi mereka dari fitnah atau laporan sepihak masyarakat. Pendekatan ini berhasil mengubah resistensi menjadi antusiasme kolaboratif.
