# Panduan Penggunaan AERIS Dashboard

Selamat datang di **AERIS Dashboard** — pusat kendali dan pemantauan resmi untuk unit penangkap karbon **AERIS** (*Air Emissions Reduction & Capture System*). Dokumen ini disusun sebagai panduan praktis bagi pengguna, mitra operasional, maupun tim penilai untuk memahami fungsi setiap halaman, mengoperasikan alat secara aman, serta membaca hasil penyerapan karbon secara *real-time*.

---

## 1. Pengenalan Singkat AERIS Dashboard

**AERIS Dashboard** tersedia untuk peramban web (desktop maupun ponsel) dan aplikasi Android. Aplikasi ini dirancang untuk menyatukan tiga fungsi utama dalam satu layar yang ringkas:

1. **Pemantauan Kualitas Udara & Kondisi Alat Secara Langsung (*Real-Time*):**  
   Menampilkan kadar $\text{CO}_2$ ruangan, suhu udara sekitar, kelembapan, serta suhu internal pada masing-masing unit tabung penyerap (*Unit 1* dan *Unit 2*).
2. **Kendali Siklus & Optimasi Cerdas:**  
   Memungkinkan pengguna memulai, menghentikan, atau memantau tahapan kerja alat dari jarak jauh, dilengkapi asisten pengoptimal cerdas yang menyesuaikan durasi penyerapan dan pemanasan agar proses penangkapan karbon tetap hemat energi dan aman.
3. **Pencatatan Poin Karbon Transparan (*Carbon Blockchain*):**  
   Mengonversi jumlah $\text{CO}_2$ yang berhasil ditangkap setiap menit menjadi catatan poin karbon (**ACT**) yang tersimpan rapi, dilengkapi jejak verifikasi digital dan ekspor laporan.

---

## 2. Persiapan Awal (Menghubungkan Akun & Alat)

Sebelum memantau atau mengendalikan unit AERIS, pastikan tiga langkah awal berikut sudah dilakukan:

### Langkah 1: Masuk dengan Akun Google
1. Buka aplikasi **AERIS Dashboard** di peramban web atau aplikasi Android.
2. Pada layar masuk, tekan tombol **Masuk dengan Google** dan pilih akun Google Anda.
3. Setelah berhasil masuk, seluruh data perangkat, pengaturan pengoptimal cerdas, riwayat percakapan asisten, dan catatan poin karbon Anda akan otomatis tersinkronisasi lintas perangkat (laptop maupun ponsel).

### Langkah 2: Mendaftarkan ID Perangkat di Menu *Devices*
1. Buka menu **Devices** (ikon perangkat).
2. Temukan kode **ID Perangkat** resmi pada stiker/label di bagian bawah modul kepala (*Crown*) unit AERIS Anda (contoh: **`AERIS-TS5A-BSAK`**).
3. Masukkan ID Perangkat tersebut pada kolom **Tambah Perangkat**, tambahkan label nama jika diperlukan (misalnya *"Unit Lab Utama"*), lalu tekan **Tambah Perangkat**.
4. Pastikan perangkat tersebut terpilih sebagai **Perangkat Aktif** pada daftar perangkat di sisi kanan/bawah.

### Langkah 3: Menyambungkan Alat ke WiFi (*Setup Awal / Pindah Lokasi*)
Saat unit AERIS baru pertama kali dinyalakan di lokasi baru atau jaringan WiFi belum tersimpan:
1. Nyalakan unit AERIS ke sumber listrik. Jika dalam ~25 detik alat belum menemukan WiFi terdaftar, alat akan otomatis membuka jaringan hotspot konfigurasi bernama **`AERIS-SETUP-BSAK`**.
2. Dari ponsel atau laptop Anda, hubungkan WiFi ke **`AERIS-SETUP-BSAK`**.
3. Buka peramban web dan akses alamat **`http://192.168.4.1`**.
4. Pilih nama jaringan WiFi (*SSID*) lokasi Anda, masukkan kata sandi WiFi dengan benar, lalu simpan.
5. Alat akan memulai ulang secara otomatis, terhubung ke internet, dan statusnya di menu **Settings** maupun **Overview** akan berubah menjadi **Aktif**.

---

## 3. Panduan Lengkap Setiap Menu & Halaman

### 3.1. Overview (Ringkasan)
Halaman **Overview** adalah beranda utama untuk melihat kondisi unit AERIS secara sekilas:
- **Grafik Suhu Udara vs Suhu Unit:** Menampilkan perbandingan tren suhu udara sekitar dengan suhu tabung penyerap secara langsung.
- **Kartu Status Utama (Suhu, Fase, Kondisi):**
  - **Suhu:** Suhu udara sekitar terkini.
  - **Fase:** Menampilkan fase kerja yang sedang berlangsung, atau **`IDLE · Standby`** apabila alat sedang siaga menunggu perintah **Start** (seluruh komponen pemanas dan katup dalam keadaan mati).
  - **Kondisi:** Menunjukkan kesegaran data yang diterima — **Aktif** (data terbaru), **Data Lama** (jeda 15–60 detik), atau **Offline** (lebih dari 60 detik tanpa data).
- **3 Kartu Metrik Cepat:** Menampilkan jumlah unit aktif, suhu tertinggi unit penyerap, dan kadar $\text{CO}_2$ ruangan (satuan `ppm`).
- **Model 3D Menara AERIS:**
  - **Putar & Perbesar:** Geser layar/mouse untuk memutar menara 360°, cubit atau gulir untuk memperbesar tampilan.
  - **Tombol *Urai*:** Memisahkan bagian luar dan dalam menara agar komponen internal seperti tabung penyerap dan modul kontrol terlihat jelas. Tekan kembali untuk menyatukannya.
  - **Tombol *Reset* & Layar Penuh:** Mengembalikan posisi kamera ke sudut awal atau memperluas tampilan 3D ke layar penuh.

### 3.2. Live (Pantau Langsung & Kendali Siklus)
Halaman **Live** menyajikan grafik telemetri terperinci sekaligus panel kendali operasi unit dari jarak jauh:
- **Grafik Pemantauan Langsung:** Memuat grafik suhu udara & kelembapan sekitar, perbandingan suhu **Unit 1** dan **Unit 2**, serta grafik kadar $\text{CO}_2$ secara *real-time*.
- **Aturan Kerja Siklus (Siaga Awal & 1 Siklus Penuh):**
  - Saat unit AERIS baru dicolokkan ke listrik, perangkat otomatis berada dalam posisi **IDLE / Siaga** (semua aktuator *OFF*).
  - Tekan tombol **Start** untuk menjalankan **1 siklus penuh** secara berurutan dan otomatis:
    1. **Penyerapan (*Absorb*):** Udara dialirkan melewati material penyerap untuk mengikat $\text{CO}_2$.
    2. **Pemanasan (*Regen*):** Ruang diisolasi dan pemanas aktif secara terkendali untuk melepaskan $\text{CO}_2$ pekat.
    3. **Pendinginan (*Cooling*):** Menurunkan suhu tabung secara bertahap setelah pemanasan selesai.
    4. **Panen Karbon (*Harvest*):** Mengalirkan dan mengumpulkan hasil pelepasan $\text{CO}_2$.
    5. **Istirahat (*Rest*):** Penstabilan akhir sebelum unit berhenti.
    6. **Kembali Siaga (*IDLE*):** Setelah tahap *Rest* selesai, unit berhenti otomatis di posisi **IDLE** hingga Anda menekan tombol **Start** kembali.
- **Fungsi 4 Tombol Kendali Siklus:**
  - **Start:** Memulai 1 siklus penuh dari awal. *(Tombol ini otomatis dinonaktifkan selama siklus sedang berjalan agar tidak terjadi klik ganda).*
  - **Next:** Melompat langsung ke fase berikutnya apabila diperlukan saat pengujian.
  - **Stop:** Menghentikan siklus yang sedang berjalan dan mengembalikan alat ke mode **IDLE**.
  - **Reset:** Mengulang status siklus perangkat ke kondisi awal.

### 3.3. Units (Inspeksi Unit 1 & Unit 2)
Halaman **Units** digunakan untuk memeriksa kesehatan dan aktivitas masing-masing tabung penyerap secara terpisah:
- **Pemilih Unit:** Gunakan tombol tab **Unit 1** atau **Unit 2** di bagian atas untuk berpindah fokus pemeriksaan.
- **Model 3D Unit Interaktif:** Tekan **Urai** lalu ketuk langsung bagian komponen di dalam tabung untuk menampilkan nama dan fungsi komponen tersebut.
- **Fase Operasi Aktif & Riwayat Sesi:** Menampilkan suhu tabung terkini, status pemanas, posisi katup, serta urutan perpindahan fase yang terjadi selama Anda membuka aplikasi.

### 3.4. Health (Kesehatan Alat & Pengoptimal Otomatis)
Halaman **Health** berfokus pada kondisi tiap sensor dan kecerdasan buatan yang mengoptimalkan efisiensi alat:
- **Status Umum & Tiap Sensor:** Memastikan sensor $\text{CO}_2$, sensor suhu/kelembapan udara, sensor suhu Unit 1 & Unit 2, serta sensor tekanan bekerja **Normal**, serta menampilkan daftar **Catatan Gangguan** apabila terjadi kendala.
- **Panel *Optimizer Siklus* (Pengoptimal Cerdas):**
  - **Skor Kesehatan AI (0–100):** Penilaian menyeluruh terhadap margin keamanan suhu, keseimbangan antar-unit, efisiensi serapan karbon, dan konsistensi sensor, lengkap dengan penyebab utama jika skor turun di bawah 85.
  - **Proyeksi Suhu 5–10 Menit & Kejenuhan Penyerap:** Memperkirakan arah suhu Unit 1 dan Unit 2 beberapa menit ke depan serta memberi tahu apabila laju serap $\text{CO}_2$ mulai melambat.
  - **9 Mode Operasi Aman:** Sistem cerdas memilihkan kombinasi durasi penyerapan (35–55 menit) dan target suhu pemanas (88–95 °C atau *Tanpa Pemanas*) terbaik sesuai kondisi udara, dilengkapi **Faktor Utama** alasan pemilihan mode tersebut serta status kematangan belajar (*Cold Start*, *Kalibrasi*, atau *Optimal*).
  - **Tombol *Auto-Pilot* & *Terapkan ke Unit*:** Mengaktifkan penyesuaian mode otomatis selama siklus aktif berlangsung *(saat alat dalam posisi IDLE, Auto-Pilot tetap bersiaga dan tidak akan menyalakan siklus secara tiba-tiba)*. Anda juga dapat menekan **Terapkan ke Unit** secara manual kapan saja, mencoba **Simulasi Siklus**, atau menekan **Reset** jika ingin mengulang memori pembelajaran.

### 3.5. History (Riwayat Data)
Halaman **History** berfungsi untuk meninjau arsip data pemantauan terdahulu:
1. Tentukan rentang tanggal pada kolom **Dari** dan **Sampai**.
2. Tekan **Muat Riwayat** untuk menampilkan grafik tren $\text{CO}_2$ serta ringkasan rata-rata $\text{CO}_2$ per jam pada periode tersebut.
3. Tekan **Ekspor CSV** untuk mengunduh atau membagikan laporan data dalam format tabel yang dapat dibuka langsung di Microsoft Excel atau Google Sheets.
4. Gunakan **Bersihkan Riwayat** (disertai konfirmasi) jika ingin menghapus arsip data lama yang sudah tidak diperlukan.

### 3.6. Carbon Blockchain (Catatan Poin Karbon)
Halaman **Carbon Blockchain** mencatat kontribusi pengurangan karbon secara otomatis dan transparan:
- **Pencatatan Otomatis Tiap 60 Detik:** Selama alat **Online** dan pembacaan sensor $\text{CO}_2$ valid, sistem otomatis mencatat satu blok baru berisi stempel waktu, kadar $\text{CO}_2$, suhu, massa karbon yang tertangkap (gram $\text{CO}_2$), dan perolehan poin **ACT** (dengan rasio `1.000 gram CO₂ = 1,0000 ACT`).
- **Jejak Bukti Digital Aman:** Setiap blok saling terhubung dengan kode verifikasi unik sehingga perubahan data tidak sah dapat langsung terdeteksi. Anda dapat menyalin kode verifikasi maupun mengunduh bukti audit dalam format JSON, serta melihat saldo **ACT** secara sinkron di laptop maupun ponsel.

### 3.7. Devices & Settings (Pengelolaan Alat & Pengaturan)
- **Menu Devices:** Untuk menambah ID Perangkat baru, mengganti perangkat aktif yang sedang dipantau, atau menghapus perangkat dari daftar akun Anda.
- **Menu Settings:**
  - **Jaringan WiFi:** Menampilkan nama WiFi yang sedang digunakan alat dan menyediakan tombol **Ganti WiFi** (saat alat online) untuk memicu ulang portal setup apabila Anda ingin memindahkan alat ke jaringan WiFi baru.
  - **Perangkat Target & Batas Status Data:** Mengganti cepat ID Perangkat aktif serta melihat aturan ambang waktu status data (*Terbaru < 15 detik*, *Data Lama 15–60 detik*, *Offline > 60 detik*).
  - **Akun Google & Informasi Aplikasi:** Menampilkan akun yang sedang masuk, tombol **Keluar**, dan informasi versi aplikasi.

---

## 4. Cara Menggunakan Asisten Pintar (**AERIS AI**)

Di pojok kanan bawah layar terdapat maskot **AERIS AI** yang siap membantu Anda kapan saja:

1. **Membuka & Bertanya Cepat:**  
   Ketuk maskot **AERIS AI** untuk membuka jendela percakapan. Saat percakapan masih kosong, tersedia tombol pertanyaan cepat yang otomatis menyesuaikan dengan halaman yang sedang Anda buka.
2. **Sadar Halaman & Data Langsung:**  
   Anda dapat menanyakan hal-hal praktis seperti *"Jelaskan seluruh fitur halaman ini"*, *"Bagaimana kondisi alat dan skor kesehatan sekarang?"*, atau *"Berapa saldo poin karbon saya?"*. Asisten membaca kondisi langsung dari unit aktif Anda tanpa mengarang angka.
3. **Navigasi Cepat via Percakapan:**  
   Ketik perintah seperti *"Buka halaman Live"* atau *"Pindah ke Carbon Blockchain"*, maka asisten akan langsung mengarahkan layar ke halaman tersebut.
4. **Konfirmasi Aksi Keamanan:**  
   Jika Anda meminta asisten menjalankan perintah alat (seperti memulai/menghentikan siklus atau menerapkan mode rekomendasi), asisten selalu menampilkan **Kartu Konfirmasi** terlebih dahulu. Perintah baru dikirim ke alat setelah Anda menekan **Konfirmasi Jalankan**.
5. **Peringatan Proaktif:**  
   Saat jendela chat tertutup dan terdeteksi gangguan sensor, suhu tinggi, atau alat terputus, gelembung pesan di atas maskot akan memberi tahu Anda. Ketuk gelembung tersebut untuk langsung melihat analisis penyebab dan langkah penanganannya.

---

## 5. Tanya Jawab & Solusi Cepat (*Troubleshooting* Ringan)

| Kendala yang Ditemui | Kemungkinan Penyebab | Solusi Cepat |
| :--- | :--- | :--- |
| **Status alat terus tertulis *Offline*** | Unit belum menyala, kabel daya terlepas, atau WiFi lokasi terputus. | Pastikan unit terhubung ke listrik, periksa apakah jaringan WiFi aktif, atau sambungkan ulang WiFi lewat hotspot **`AERIS-SETUP-BSAK`** (`http://192.168.4.1`). |
| **Tombol *Start*, *Stop*, *Next*, *Reset* tidak bisa ditekan** | Koneksi jaringan aplikasi ke server kendali belum tersambung, atau siklus sedang aktif (khusus tombol *Start*). | Pastikan status koneksi aplikasi **Terhubung**. Jika siklus sedang berjalan, tombol **Start** sengaja dikunci — gunakan **Stop** atau **Reset** untuk kembali ke **IDLE**. |
| **Data sensor masih kosong (`—`) atau bertanda *Data Lama*** | Unit baru menyala dan masih memanaskan sensor awal, atau sinyal WiFi di sekitar alat kurang stabil. | Tunggu 15–30 detik setelah alat terhubung ke WiFi agar paket data pertama masuk. Periksa menu **Health** untuk memastikan tidak ada sensor yang terputus. |
| **ID Perangkat ditolak saat ditambahkan di menu *Devices*** | Salah ketik huruf/angka atau format tidak sesuai standar. | Periksa kembali kode di bagian bawah modul kepala alat dengan format `AERIS-XXXX-XXXX` (contoh: `AERIS-TS5A-BSAK`) tanpa spasi berlebih. |
| **Data di menu *History* tidak muncul** | Rentang tanggal belum sesuai hari alat beroperasi, atau sesi login belum aktif. | Pilih rentang tanggal saat unit pernah menyala dan terhubung ke internet, lalu tekan kembali **Muat Riwayat**. |
