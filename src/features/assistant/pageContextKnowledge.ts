export interface AerisPageFeature {
  readonly name: string;
  readonly description: string;
}

export interface AerisPageFaq {
  readonly question: string;
  readonly answer: string;
}

export interface AerisPageKnowledge {
  readonly routePath: string;
  readonly pageTitle: string;
  readonly purpose: string;
  readonly features: readonly AerisPageFeature[];
  readonly commonQuestions: readonly AerisPageFaq[];
  readonly quickPrompts: readonly string[];
}

export const AERIS_PAGES_KNOWLEDGE: readonly AerisPageKnowledge[] = [
  {
    routePath: '/',
    pageTitle: 'Overview (Ringkasan)',
    purpose:
      'Menampilkan ringkasan kondisi utama perangkat AERIS T2 secara cepat dalam satu layar, memadukan grafik suhu, status operasi, metrik kunci, dan model 3D menara.',
    features: [
      {
        name: 'Grafik Suhu Udara vs Suhu Unit (OverlappingAreaChart)',
        description:
          'Membandingkan tren suhu udara sekitar dengan suhu sorben unit secara real-time, lengkap dengan nilai terkini.',
      },
      {
        name: 'Kartu Status Utama (Suhu, Fase, Kondisi)',
        description:
          'Menampilkan suhu udara terkini, fase siklus berjalan (atau "IDLE · Standby" dengan seluruh aktuator OFF menunggu tombol Start), status koneksi (Aktif / Data Lama / Offline), serta tautan "Lihat grafik lengkap" menuju halaman Live.',
      },
      {
        name: '3 Kartu Metrik Cepat (Unit Aktif, Suhu Unit, Kadar CO₂)',
        description:
          'Menampilkan jumlah unit aktif (C1/C2), suhu tertinggi sorben unit (°C), dan kadar CO₂ ruangan (ppm).',
      },
      {
        name: 'Viewport 3D Menara AERIS (TowerViewer)',
        description:
          'Model 3D interaktif menara AERIS dengan tombol Urai (exploded view), Reset kamera, tombol layar penuh, serta indikator FPS dan status koneksi.',
      },
      {
        name: 'Peringatan Aktif',
        description:
          'Muncul otomatis apabila terdapat payload sensor yang tidak valid atau gangguan pembacaan.',
      },
      {
        name: 'Kartu Manual Book AERIS (Flipbook Interaktif & Unduh PDF)',
        description:
          'Menyediakan tombol "Baca Panduan" untuk membuka Manual Book AERIS dalam tampilan flipbook 3D interaktif langsung di dalam aplikasi (dengan navigasi halaman, indikator halaman, serta kontrol Zoom) dan tombol "Unduh PDF" untuk mengunduh atau membagikan file Manual-Book-AERIS.pdf.',
      },
    ],
    commonQuestions: [
      {
        question: 'Apa fungsi tombol Urai di model 3D?',
        answer:
          'Tombol Urai memisahkan komponen menara secara visual agar bagian dalam seperti unit sorben dan crown terlihat jelas; tekan lagi untuk menyatukannya.',
      },
      {
        question: 'Kenapa status tertulis Data Lama atau Offline?',
        answer:
          'Data Lama berarti paket telemetri terakhir berusia 15–60 detik, sedangkan Offline berarti tidak ada data masuk lebih dari 60 detik atau perangkat tidak terhubung.',
      },
      {
        question: 'Bagaimana cara membaca atau mengunduh Manual Book AERIS?',
        answer:
          'Gulir ke kartu "Manual Book AERIS" di bagian bawah halaman Overview, lalu tekan "Baca Panduan" untuk membukanya dalam flipbook interaktif di dalam aplikasi atau tekan "Unduh PDF" untuk menyimpan Manual-Book-AERIS.pdf.',
      },
    ],
    quickPrompts: [
      'Jelaskan seluruh fitur halaman ini',
      'Apa maksud status Fase dan Kondisi di atas?',
      'Cara pakai model 3D dan tombol Urai?',
    ],
  },
  {
    routePath: '/live',
    pageTitle: 'Live (Pantau Langsung)',
    purpose:
      'Menampilkan telemetri sensor real-time per aliran data dan menyediakan kontrol siklus manual langsung ke perangkat melalui MQTT.',
    features: [
      {
        name: 'Grafik Suhu Udara Sekitar & Kelembapan (TrendArea)',
        description:
          'Memantau suhu udara sekitar (°C) dan kelembapan relatif (%) dari sensor lingkungan beserta status validitasnya.',
      },
      {
        name: 'Grafik Suhu Unit 1 & Unit 2 (OverlappingAreaChart)',
        description:
          'Membandingkan grafik suhu sorben Unit 1 (C1) dan Unit 2 (C2) beserta fase, status pemanas, dan katup masing-masing unit.',
      },
      {
        name: 'Grafik Kadar CO₂ (TrendArea)',
        description:
          'Menampilkan tren kadar CO₂ (ppm) secara langsung dari sensor MH-Z19.',
      },
      {
        name: 'Kartu Kontrol Siklus',
        description:
          'Menampilkan antrean fase (Sebelumnya, Terkini, Selanjutnya), status IDLE / Standby (menunggu tombol Start dengan seluruh aktuator OFF) atau sisa waktu fase aktif (MM:SS), jumlah siklus selesai, serta 4 tombol perintah MQTT: Start, Next, Stop, dan Reset. Setelah 1 siklus penuh (Absorb → Regen → Cooling → Harvest → Rest) selesai, perangkat berhenti di IDLE hingga tombol Start ditekan lagi.',
      },
    ],
    commonQuestions: [
      {
        question: 'Kenapa tombol Start/Stop/Next/Reset tidak bisa ditekan?',
        answer:
          'Tombol Kontrol Siklus hanya aktif saat sumber data MQTT terhubung ke broker. Khusus tombol Start akan otomatis dinonaktifkan selama siklus sedang berlangsung untuk mencegah klik ganda—gunakan Stop atau Reset jika ingin kembali ke IDLE.',
      },
      {
        question: 'Apa beda Start, Stop, Next, dan Reset?',
        answer:
          'Start menjalankan 1 siklus penuh dari fase Absorb hingga Rest lalu berhenti otomatis di IDLE; Stop menghentikan siklus ke mode IDLE; Next melompat ke fase berikutnya; dan Reset mengulang siklus perangkat.',
      },
    ],
    quickPrompts: [
      'Jelaskan seluruh fitur halaman ini',
      'Kenapa tombol Kontrol Siklus tidak aktif?',
      'Bagaimana cara membaca grafik Live di sini?',
    ],
  },
  {
    routePath: '/cells',
    pageTitle: 'Units (Inspeksi Unit)',
    purpose:
      'Memungkinkan inspeksi mendalam tiap modul unit (Unit 1 / C1 dan Unit 2 / C2) dalam tampilan 3D beserta riwayat transisi fasenya.',
    features: [
      {
        name: 'Pemilih Unit (Unit 1 / Unit 2)',
        description:
          'Tombol tab untuk berpindah inspeksi antara Unit 1 (cell_01) dan Unit 2 (cell_02).',
      },
      {
        name: 'Model 3D Unit (CellViewer)',
        description:
          'Menampilkan struktur internal satu unit beserta tombol Urai, Reset kamera, dan tap bagian komponen untuk melihat nama serta fungsinya.',
      },
      {
        name: 'Panel Fase Operasi Aktif',
        description:
          'Menampilkan fase berjalan pada unit yang dipilih, suhu tabung, status pemanas, dan posisi katup.',
      },
      {
        name: 'Panel Riwayat Fase Sesi Ini',
        description:
          'Mencatat urutan perpindahan fase yang terjadi selama sesi pemantauan berlangsung.',
      },
    ],
    commonQuestions: [
      {
        question: 'Bagaimana cara melihat detail komponen dalam unit?',
        answer:
          'Tekan tombol Urai pada model 3D Unit lalu ketuk bagian komponen yang diinginkan untuk menampilkan label keterangannya.',
      },
    ],
    quickPrompts: [
      'Jelaskan seluruh fitur halaman ini',
      'Cara membedakan Unit 1 dan Unit 2 di sini?',
      'Apa arti status pada Fase Operasi Aktif?',
    ],
  },
  {
    routePath: '/health',
    pageTitle: 'Health (Kondisi Alat & Optimizer Siklus)',
    purpose:
      'Memantau kesehatan tiap sensor, catatan gangguan, dan mengendalikan Optimizer Siklus otomatis (AI LinUCB) yang menyesuaikan durasi absorb serta pemanas.',
    features: [
      {
        name: 'Status Umum & Konektivitas',
        description:
          'Menampilkan kondisi internet aplikasi dan status koneksi ke server/broker MQTT.',
      },
      {
        name: 'Panel Optimizer Siklus (LinUCB)',
        description:
          'Menampilkan mode operasi rekomendasi AI saat ini (9 mode aman: durasi Absorb 35–55 menit, Pemanas Aktif 88–95 °C atau Tanpa Pemanas), estimasi hemat energi, kecocokan, jumlah siklus dipelajari, toggle Auto-Pilot MQTT, tombol Terapkan ke Unit, serta simulasi/reset model.',
      },
      {
        name: 'Panel Status Tiap Sensor',
        description:
          'Menampilkan kondisi kesehatan sensor CO₂, suhu/kelembapan lingkungan, Unit 1, Unit 2, dan sensor tekanan.',
      },
      {
        name: 'Panel Catatan Gangguan & Tautan Cepat',
        description:
          'Menampilkan daftar error/gangguan dari perangkat serta tombol navigasi cepat ke halaman Riwayat & Carbon Blockchain.',
      },
    ],
    commonQuestions: [
      {
        question: 'Apa fungsi Auto-Pilot MQTT di Optimizer Siklus?',
        answer:
          'Jika Auto-Pilot diaktifkan saat perangkat online dan sedang menjalankan siklus aktif, dashboard otomatis mengirim setelan mode rekomendasi AI ke perangkat. Saat perangkat dalam mode IDLE, Auto-Pilot berada dalam status Standby dan tidak memicu perintah Start.',
      },
      {
        question: 'Bagaimana jika Safety Guard aktif?',
        answer:
          'Safety Guard membatasi pemilihan mode saat kondisi kritis (misalnya kelembapan tinggi atau CO₂ ekstrem) demi menjaga keamanan sorben dan batas suhu < 110 °C.',
      },
    ],
    quickPrompts: [
      'Jelaskan seluruh fitur halaman ini',
      'Bagaimana cara kerja Optimizer Siklus (LinUCB)?',
      'Apa fungsi tombol Auto-Pilot MQTT di sini?',
    ],
  },
  {
    routePath: '/history',
    pageTitle: 'Riwayat Telemetri',
    purpose:
      'Mengambil, memvisualisasikan, dan mengekspor data historis CO₂ yang tersimpan di Cloud Firestore berdasarkan rentang tanggal.',
    features: [
      {
        name: 'Filter Rentang Tanggal (Dari – Sampai)',
        description:
          'Pemilih tanggal awal dan akhir untuk menarik data telemetri dari Firestore (memerlukan login akun Google).',
      },
      {
        name: 'Tombol Muat Riwayat, Ekspor CSV, dan Bersihkan Riwayat',
        description:
          'Muat Riwayat mengambil titik data dari Firestore; Ekspor CSV mengunduh atau membagikan file CSV; Bersihkan Riwayat menghapus data kedaluwarsa dengan dialog konfirmasi.',
      },
      {
        name: 'Grafik Tren CO₂ (TrendArea) & Rata-rata CO₂ per Jam',
        description:
          'Menampilkan grafik tren seluruh titik data pada rentang tanggal terpilih serta ringkasan rata-rata CO₂ per jam.',
      },
    ],
    commonQuestions: [
      {
        question: 'Kenapa riwayat kosong atau tombol Muat Riwayat meminta login?',
        answer:
          'Data historis diambil dari Cloud Firestore yang memerlukan sesi login Google aktif. Pastikan tanggal Dari dan Sampai sesuai periode alat menyala.',
      },
    ],
    quickPrompts: [
      'Jelaskan seluruh fitur halaman ini',
      'Bagaimana cara ekspor data ke CSV?',
      'Kenapa data pada tanggal ini belum muncul?',
    ],
  },
  {
    routePath: '/blockchain',
    pageTitle: 'Carbon Blockchain',
    purpose:
      'Mencatat perolehan pengurangan karbon (gram CO₂ dan token ACT) secara otomatis setiap 60 detik sebagai rantai blok SHA-256 yang sinkron lintas perangkat.',
    features: [
      {
        name: 'Kartu Total Perolehan (ACT)',
        description:
          'Menampilkan total saldo AERIS Carbon Token (ACT) terkumpul beserta status Live/Standby dan laju perolehan per siklus.',
      },
      {
        name: 'Kartu Sensor CO₂ Live',
        description:
          'Menampilkan pembacaan CO₂ aktif (ppm) dan akumulasi massa CO₂ tercatat dalam satuan gram.',
      },
      {
        name: 'Kartu Blok Tercatat & Progress Siklus 60 Detik',
        description:
          'Menampilkan jumlah blok tercatat beserta bilah progres hitung mundur pencatatan blok otomatis berikutnya (hanya berjalan saat alat Online dan CO₂ valid).',
      },
      {
        name: 'Panel Riwayat Pencatatan & Reset Riwayat',
        description:
          'Daftar blok kronologis berisi nomor blok, waktu, kadar CO₂, suhu, gram CO₂, dan ACT yang diperoleh, dilengkapi tombol Reset Riwayat.',
      },
    ],
    commonQuestions: [
      {
        question: 'Bagaimana cara kerja perhitungan ACT dan kapan blok bertambah?',
        answer:
          'Setiap 60 detik saat perangkat Online dan sensor CO₂ valid (> 0 ppm), sistem otomatis mencatat 1 blok baru berantai SHA-256 dengan konversi 1.000 gram CO₂ = 1,0000 ACT.',
      },
      {
        question: 'Apakah saldo bisa ditambah manual?',
        answer:
          'Tidak. Pencatatan blok hanya bertambah otomatis dari pembacaan sensor CO₂ real-time perangkat yang valid.',
      },
    ],
    quickPrompts: [
      'Jelaskan seluruh fitur halaman ini',
      'Kapan blok dan saldo ACT bertambah?',
      'Bagaimana konversi gram CO₂ ke ACT di sini?',
    ],
  },
  {
    routePath: '/devices',
    pageTitle: 'Devices (Perangkat & Device ID)',
    purpose:
      'Mengelola daftar Device ID milik pengguna (menambah, memilih perangkat aktif, dan menghapus) dengan validasi format & checksum serta sinkronisasi Cloud Firestore.',
    features: [
      {
        name: 'Form Tambah Perangkat',
        description:
          'Input ID Perangkat berformat AERIS-XXXX-XXXX beserta Label opsional untuk mendaftarkan dan memvalidasi perangkat baru.',
      },
      {
        name: 'Panel Daftar Perangkat',
        description:
          'Menampilkan semua Device ID tersimpan, menandai perangkat yang sedang aktif dipantau, serta menyediakan tombol pilih aktif dan hapus perangkat.',
      },
    ],
    commonQuestions: [
      {
        question: 'Di mana menemukan kode Device ID?',
        answer:
          'Kode Device ID (format AERIS-XXXX-XXXX, contoh resmi AERIS-TS5A-BSAK) tertera pada bagian bawah modul Crown perangkat.',
      },
      {
        question: 'Kenapa muncul error saat memasukkan Device ID?',
        answer:
          'Pastikan formatnya AERIS-XXXX-XXXX tanpa karakter salah ketik karena sistem memvalidasi format dan checksum ID.',
      },
    ],
    quickPrompts: [
      'Jelaskan seluruh fitur halaman ini',
      'Bagaimana cara menambah atau mengganti Device ID?',
      'Di mana letak kode Device ID pada alat?',
    ],
  },
  {
    routePath: '/settings',
    pageTitle: 'Settings (Pengaturan)',
    purpose:
      'Mengatur perangkat target aktif, provisioning Wi-Fi ESP32-S3, informasi ambang batas data, tautan ke Riwayat & Blockchain, serta manajemen akun Google.',
    features: [
      {
        name: 'Panel Jaringan WiFi (Provisioning ESP32-S3)',
        description:
          'Menampilkan SSID Wi-Fi yang sedang terhubung, tombol Ganti WiFi (mengirim perintah wifi_change via MQTT saat online), serta panduan menyambungkan ke hotspot setup AERIS-SETUP-BSAK dan portal http://192.168.4.1.',
      },
      {
        name: 'Panel Perangkat Target',
        description:
          'Form cepat untuk memasukkan dan menerapkan Device ID target secara langsung.',
      },
      {
        name: 'Panel Batas Status Data',
        description:
          'Menampilkan aturan ambang kesegaran data: Terbaru (< 15 detik), Data Lama (15–60 detik), dan Offline (> 60 detik).',
      },
      {
        name: 'Panel Riwayat & Carbon Blockchain',
        description:
          'Tombol pintas menuju halaman Riwayat & Unduh Data (/history) dan Carbon Blockchain (/blockchain).',
      },
      {
        name: 'Panel Akun Google & Informasi Aplikasi',
        description:
          'Menampilkan nama/email akun Google yang sedang masuk, tombol Keluar (Sign Out), dan versi aplikasi.',
      },
    ],
    commonQuestions: [
      {
        question: 'Bagaimana cara mengganti Wi-Fi perangkat saat pindah lokasi?',
        answer:
          'Jika alat masih online, tekan Ganti WiFi lalu konfirmasi. Jika sudah di lokasi baru, sambungkan HP/laptop ke hotspot AERIS-SETUP-BSAK lalu buka http://192.168.4.1 untuk mengisi SSID dan kata sandi Wi-Fi baru.',
      },
    ],
    quickPrompts: [
      'Jelaskan seluruh fitur halaman ini',
      'Cara mengganti Wi-Fi perangkat lewat Settings?',
      'Apa arti Batas Status Data di halaman ini?',
    ],
  },
] as const;

export function resolvePageKnowledge(pathname: string): AerisPageKnowledge | null {
  const clean = pathname.trim() || '/';
  if (clean === '/') {
    return AERIS_PAGES_KNOWLEDGE.find((p) => p.routePath === '/') ?? null;
  }
  return (
    AERIS_PAGES_KNOWLEDGE.find((p) => p.routePath !== '/' && clean.startsWith(p.routePath)) ?? null
  );
}

export function getPageQuickPrompts(pathname: string): readonly string[] {
  const page = resolvePageKnowledge(pathname);
  if (page) return page.quickPrompts;
  return [
    'Jelaskan seluruh fitur halaman ini',
    'Bagaimana status perangkat saat ini?',
    'Ringkas kondisi AI Optimizer dan Blockchain',
  ];
}

export function buildActivePageContextBlock(pathname: string): string {
  const active = resolvePageKnowledge(pathname);
  const otherPagesSummary = AERIS_PAGES_KNOWLEDGE.filter((p) => p.routePath !== active?.routePath)
    .map((p) => `- ${p.pageTitle} (${p.routePath}): ${p.purpose}`)
    .join('\n');

  if (!active) {
    return [
      '# KONTEKS HALAMAN AKTIF',
      `- Rute Aktif: ${pathname}`,
      '- Keterangan: Rute khusus/lainnya pada AERIS Dashboard.',
      '',
      '# PETA RINGKAS HALAMAN UTAMA AERIS',
      otherPagesSummary,
    ].join('\n');
  }

  const featureLines = active.features.map((f) => `- **${f.name}**: ${f.description}`).join('\n');
  const faqLines = active.commonQuestions
    .map((q) => `- Tanya: ${q.question}\n  Jawab: ${q.answer}`)
    .join('\n');

  return [
    '# HALAMAN YANG SEDANG DIBUKA PENGGUNA SAAT INI',
    `- Nama Halaman: ${active.pageTitle}`,
    `- Rute Aktif: ${active.routePath}`,
    `- Fungsi Utama: ${active.purpose}`,
    '',
    '## Fitur & Komponen Nyata di Halaman Ini',
    featureLines,
    '',
    '## Panduan Pertanyaan Umum di Halaman Ini',
    faqLines,
    '',
    '# PETA RINGKAS 7 HALAMAN LAINNYA',
    otherPagesSummary,
  ].join('\n');
}
