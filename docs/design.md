# DESIGN.md — AERIS T2 BSED20 (Mobile Dashboard)

> **Sumber kebenaran tunggal** untuk gaya visual aplikasi. Semua layar, komponen, dan kode (manusia maupun AI) **wajib** mengikuti dokumen ini. Jika ada konflik antara kebiasaan dan dokumen ini, dokumen ini yang menang.
> Pendekatan: **Material Design (dark theme)** — token berbasis peran (role), grid 4/8 dp, elevasi tonal (bukan bayangan), kompatibel langsung dengan **MUI (Material UI)**.

---

## 0. Cara Membaca Dokumen Ini

| Label | Arti |
|---|---|
| **[Ukur]** | Nilai diukur/di-sampling langsung dari gambar referensi. Jangan diubah. |
| **[Turunan]** | Dihitung dari referensi lalu dibulatkan ke grid 4/8 dp. |
| **[Ekstensi]** | Tidak ada di referensi; ditambahkan agar sistem lengkap dan tetap konsisten. Boleh disesuaikan, tapi harus mengikuti pola yang ada. |

- Referensi diukur pada lebar frame ±345 px. Baseline desain di sini: **lebar 390 dp** (faktor skala ±1,13). Semua ukuran di bawah sudah dalam dp/sp pada baseline tersebut.
- Teks seperti "Ini apalah", "Apa kek", "Aturlah apa", "Value" adalah **placeholder** — ganti dengan teks asli, gaya tetap sama.

---

## 1. Prinsip Desain

1. **Gelap, datar, tonal.** Hierarki dibuat dengan perbedaan tingkat gelap permukaan, bukan bayangan atau gradien.
2. **Data sebagai pahlawan.** Angka (suhu, jumlah cell) berukuran besar, tebal, putih. Label kecil dan ringan.
3. **Warna = makna.** Biru-cyan untuk ikon sensor/info, hijau neon untuk status sehat/online, lavender untuk aksi dan navigasi aktif, ungu+biru hanya untuk identitas merek.
4. **Satu bahasa bentuk.** Kartu sudut membulat kecil (8 dp), navigasi berbentuk pil penuh. Tidak ada bentuk ketiga.
5. **Konsisten di atas kreatif.** Komponen baru harus dibangun dari token di bawah, bukan nilai baru.

---

## 2. Design Tokens

### 2.1 Warna

**Permukaan (Surface)**

| Token | Hex | Penggunaan | Asal |
|---|---|---|---|
| `color.background` | `#161616` | Latar halaman | [Ukur] |
| `color.surface` | `#1A1A1A` | Kartu (status, metrik) | [Ukur] |
| `color.surface.media` | `#050507` | Area viewer 3D (GLB) & lapisan luar bottom nav | [Ukur] |
| `color.surface.nav` | `#0B0B0F` | Pil dalam bottom nav | [Ukur] |
| `color.outline.nav` | `#242434` | Garis tepi pil dalam bottom nav (1 dp). Tepi bisa gradien halus `#13131C → #171721 → #242434` | [Ukur] |
| `color.canvas.figma` | `#1E1E1E` | Hanya latar bingkai Figma — **bukan** bagian aplikasi | [Ukur] |

**Teks & Ikon**

| Token | Hex | Penggunaan | Asal |
|---|---|---|---|
| `color.on-surface` | `#FFFFFF` | Judul, nilai data, label kartu, legenda | [Ukur] |
| `color.on-surface.muted` | `#6D6D7E` | Label & ikon navigasi tidak aktif | [Ukur] |
| `color.nav.active.label` | `#D0D0D7` | Label navigasi aktif | [Ukur] |
| `color.nav.active.icon` | `#7A7BB8` | Ikon navigasi aktif | [Ukur] |
| `color.nav.active.dot` | `#A4A6F8` | Titik indikator di bawah item aktif | [Ukur] |
| `color.link` | `#B0BBFF` | Tautan teks ("Show live graph") | [Ukur] |

**Semantik & Merek**

| Token | Hex | Penggunaan | Asal |
|---|---|---|---|
| `color.info` | `#00ADFF` | Ikon sensor (termometer, phase, cell) | [Ukur] |
| `color.success` | `#1EFF00` | Status **Online** | [Ukur] |
| `color.brand.purple` | `#9B04D7` | Logo (bentuk ungu) + legenda titik 1 | [Ukur] |
| `color.brand.blue` | `#040FD7` | Logo (bentuk biru) + legenda titik 2 | [Ukur] |
| `color.warning` | `#FFB300` | Status peringatan | [Ekstensi] |
| `color.error` | `#FF5252` | Status error/gagal | [Ekstensi] |
| `color.offline` | `#6D6D7E` | Status offline (sama dengan muted) | [Ekstensi] |

**Aksen model 3D (hanya untuk panduan tampilan GLB):** lavender `#615EA3`, cincin sorot `#E2E0F8`. [Ukur]

> **Aturan kontras:** teks di atas `surface` selalu `#FFFFFF` atau `#6D6D7E` (hanya untuk elemen sekunder/nav). Jangan memakai abu-abu lain.

### 2.2 Tipografi

- **Font:** **Poppins** (geometris, sans-serif). Fallback: `Inter, Roboto, "Helvetica Neue", Arial, sans-serif`.
- Satuan: `sp` (mobile) = `px` (web). Angka memakai tabular figures bila tersedia (`font-variant-numeric: tabular-nums`).

| Token | Ukuran / Line-height | Bobot | Penggunaan | Asal |
|---|---|---|---|---|
| `type.title` | 20 / 28 | 600 | Judul layar "AERIS T2" | [Turunan] |
| `type.title.suffix` | 12 / 16 | 400 | Sufiks "BSED20" (sebaris, sejajar baseline judul, jarak 4 dp) | [Turunan] |
| `type.value` | 20 / 28 | 600 | Nilai data: `36ºC`, `Capture`, `Online`, `2`, `70ºC`, `Value` | [Turunan] |
| `type.label` | 12 / 16 | 400 | Label kartu: Temp, Phase, Status, Cell, Sorben Temp | [Turunan] |
| `type.legend` | 11 / 16 | 400 | Legenda logo | [Turunan] |
| `type.link` | 11 / 16 | 400 | "Show live graph" | [Turunan] |
| `type.nav` | 10 / 14 | 500 (aktif: 600) | Label bottom nav | [Turunan] |
| `type.placeholder` | 20 / 28 | 600, UPPERCASE | Teks sementara di viewer 3D — **dihapus saat GLB asli dipasang** | [Ukur] |

Aturan: judul & nilai selalu **semibold (600)**; label & tautan **regular (400)**; tidak ada italic; tidak ada bobot di luar 400/500/600.

### 2.3 Spasi (grid 4/8 dp)

| Token | Nilai | Penggunaan |
|---|---|---|
| `space.1` | 4 | Jarak ikon–label, judul–sufiks |
| `space.2` | 8 | Jarak label–nilai |
| `space.3` | 12 | Padding dalam item kecil |
| `space.4` | 16 | Padding kartu, jarak vertikal antar kartu metrik |
| `space.6` | 24 | Margin horizontal layar, jarak kolom kartu–viewer |
| `space.10` | 40 | Jarak antar seksi besar (status → baris metrik) |

### 2.4 Bentuk & Elevasi

| Token | Nilai | Penggunaan | Asal |
|---|---|---|---|
| `radius.card` | 8 dp | Semua kartu | [Turunan] |
| `radius.pill` | 9999 (penuh) | Bottom navigation (luar & dalam) | [Ukur] |
| `radius.media` | 0 dp pada referensi | Viewer 3D (placeholder persegi). Saat GLB asli dipasang, **disarankan 8 dp** agar sejajar dengan kartu | [Ukur]/[Ekstensi] |
| `elevation.*` | **0** | Tidak ada bayangan. Pemisahan hanya lewat warna permukaan | [Ukur] |
| `border.nav` | 1 dp `#242434` | Pil dalam bottom nav | [Ukur] |

Kartu **tanpa border** dan **tanpa bayangan**.

### 2.5 Ikon

- Gaya: **outline, stroke ±1,5–2 dp, ujung membulat** (setara Lucide / Material Symbols *Outlined*, weight 400).
- Ukuran: **16 dp** di kartu, **20 dp** di bottom nav.
- Warna: ikon sensor `color.info`; ikon nav mengikuti status aktif/tidak aktif.

| Konteks | Ikon (Material Symbols) | Alternatif (Lucide) |
|---|---|---|
| Temp / Sorben Temp / metrik suhu | `thermostat` | `thermometer` |
| Phase | `sync` | `refresh-cw` |
| Status | `progress_activity` (cincin loading) | `loader-circle` |
| Cell | `layers` (dalam lencana bulat biru) | `layers` |
| Nav: Ringkasan | `dashboard` | `layout-dashboard` |
| Nav: Live | `ssid_chart` | `activity` |
| Nav: Cell | `deployed_code` | `box` |
| Nav: Kesehatan | `ecg_heart` | `heart-pulse` |

---

## 3. Layout Layar "Ringkasan"

Satu kolom, scroll vertikal. Margin horizontal **24 dp**. Urutan dari atas:

```
┌──────────────────────────────┐
│ AERIS T2 BSED20              │  Header (type.title + suffix)
│                              │
│        ⬭ Logo ⬭   ● Ini apalah │  Logo merek + legenda (kanan-bawah logo)
│                   ● Apa kek    │
│ ┌──────────────────────────┐ │
│ │ Temp    Phase    Status  │ │  Kartu Status (3 kolom sama lebar)
│ │ 36ºC   Capture   Online  │ │
│ │      Show live graph     │ │
│ └──────────────────────────┘ │
│ ┌──────┐ ┌─────────────────┐ │
│ │ Cell │ │                 │ │
│ │  2   │ │   Viewer 3D     │ │  Kolom kiri: 3 kartu metrik
│ ├──────┤ │   (GLB)         │ │  Kolom kanan: viewer 3D
│ │Sorben│ │                 │ │
│ │ 70ºC │ │                 │ │
│ ├──────┤ │                 │ │
│ │Aturlah│ │                 │ │
│ │ Value│ └─────────────────┘ │
│ └──────┘                     │
│   ╭───────────────────────╮  │
│   │ ▦  ∿   ◈   ♡  (nav)   │  │  Bottom nav melayang (pil)
│   ╰───────────────────────╯  │
└──────────────────────────────┘
```

**Ritme vertikal:** header → logo `24` · logo → kartu status `16` · kartu status → baris metrik `40` · antar kartu metrik `16` · nav ↔ tepi bawah `16` (+ safe area).
**Padding bawah konten ≥ 96 dp** agar konten terakhir tidak tertutup bottom nav.

---

## 4. Spesifikasi Komponen

### 4.1 Header
- Teks "AERIS T2" `type.title` putih + "BSED20" `type.title.suffix` putih, sebaris, sejajar baseline, jarak 4 dp.
- Rata kiri, sejajar margin 24 dp.

### 4.2 Logo Merek + Legenda
- Dua bentuk kapsul (rounded-rectangle) **saling mengait**, diputar 45°: ungu `#9B04D7` dan biru `#040FD7`. Posisi: tengah horizontal, lebar ±128 dp.
- Legenda di kanan-bawah logo: titik 8 dp berwarna merek + teks `type.legend` putih. Jarak titik–teks 4 dp, jarak antar baris 4 dp.
- Logo harus diekspor sebagai **SVG** (jangan raster).

### 4.3 Kartu Status (3 metrik + tautan)
- Latar `color.surface`, radius 8, padding 16, lebar penuh.
- 3 kolom sama lebar, isi **rata tengah**.
- Tiap kolom: baris `[ikon 16 dp + 4 dp + label]` → jarak 8 → nilai `type.value`.
- Warna nilai: putih; **Status "Online" memakai `color.success`**.
- Tautan "Show live graph": `type.link`, `color.link`, rata tengah, jarak 12 dp di bawah baris nilai. Area sentuh minimal 48×48 dp.

### 4.4 Kartu Metrik Kecil (Cell, Sorben Temp, dll.)
- Latar `color.surface`, radius 8, padding 12–16.
- Ukuran ±112 × 80 dp. Lebar kolom tetap, tinggi sama untuk semua kartu.
- Isi rata tengah: `[ikon + label]` di atas, `type.value` di bawah, jarak 8 dp.
- Ditumpuk vertikal dengan jarak 16 dp.

### 4.5 Viewer 3D (GLB)
- Kolom kanan, mengisi sisa lebar; **rasio ±155:278** (tinggi ≈ tiga kartu + dua jarak, sedikit lebih panjang).
- Latar `color.surface.media` (`#050507`). Jarak dari kolom kiri: 24 dp.
- Model memakai warna lavender (`#615EA3`) dengan cincin sorot `#E2E0F8`; pencahayaan lembut, latar gelap polos, model berada di tengah.
- ⚠️ **Teks "EXAMPLE ONLY. USE REAL GLB." hanya placeholder.** Ganti dengan model `.glb` asli; jangan tampilkan teks tersebut di produksi.
- Interaksi (disarankan): putar 1 jari, zoom 2 jari. [Ekstensi]

### 4.6 Bottom Navigation (melayang)
- **Lapisan luar:** pil `#050507`, tinggi ±56 dp, lebar ±80% layar (sejajar tengah), jarak ke tepi bawah 16 dp + safe area.
- **Lapisan dalam:** pil `#0B0B0F`, inset ±3 dp dari luar, border 1 dp `#242434`.
- 4 item sama lebar: **Ringkasan · Live · Cell · Kesehatan**.
- Isi item: ikon 20 dp di atas, label `type.nav` di bawah, jarak 2–4 dp.

| Status | Ikon | Label | Indikator |
|---|---|---|---|
| Aktif | `#7A7BB8` | `#D0D0D7`, bobot 600 | Titik 4 dp `#A4A6F8` di bawah label |
| Tidak aktif | `#6D6D7E` | `#6D6D7E`, bobot 500 | — |

- Tidak ada ripple besar, tidak ada latar item aktif — **hanya perubahan warna + titik**.

---

## 5. State Interaksi [Ekstensi]

Mengikuti Material state layers, di atas warna dasar komponen:

| State | Perlakuan |
|---|---|
| Hover (web) | overlay putih 8% |
| Pressed | overlay putih 12% |
| Focus | outline 2 dp `#A4A6F8`, offset 2 dp |
| Disabled | opasitas 38% |
| Loading | skeleton `#1A1A1A → #242424` berdenyut halus, durasi 1,2 dtk |

Animasi: durasi 150–250 ms, easing `cubic-bezier(0.2, 0, 0, 1)`. Pergantian angka sensor: fade 150 ms, tanpa gerakan berlebihan.

---

## 6. Aksesibilitas
- Area sentuh minimum **48×48 dp** (tautan, item nav).
- Status tidak boleh hanya warna: "Online" selalu disertai teks (dan ikon status).
- Kontras teks putih di atas `#1A1A1A`/`#161616` > 15:1 (lulus AAA). Teks `#6D6D7E` di atas `#0B0B0F` ≈ 3,9:1 — **hanya** untuk elemen nav tidak aktif, jangan dipakai untuk teks isi.
- Beri `contentDescription`/`aria-label` pada ikon dan viewer 3D (mis. "Model 3D perangkat AERIS T2").
- Hormati pengaturan *reduce motion*.

---

## 7. Implementasi

### 7.1 CSS Variables (universal / web / Tailwind / Flutter-ref)

```css
:root {
  /* Surface */
  --color-background: #161616;
  --color-surface: #1A1A1A;
  --color-surface-media: #050507;
  --color-surface-nav: #0B0B0F;
  --color-outline-nav: #242434;

  /* Text & icon */
  --color-on-surface: #FFFFFF;
  --color-on-surface-muted: #6D6D7E;
  --color-nav-active-label: #D0D0D7;
  --color-nav-active-icon: #7A7BB8;
  --color-nav-active-dot: #A4A6F8;
  --color-link: #B0BBFF;

  /* Semantic & brand */
  --color-info: #00ADFF;
  --color-success: #1EFF00;
  --color-warning: #FFB300;
  --color-error: #FF5252;
  --color-brand-purple: #9B04D7;
  --color-brand-blue: #040FD7;

  /* Shape & space */
  --radius-card: 8px;
  --radius-pill: 9999px;
  --space-1: 4px; --space-2: 8px; --space-3: 12px;
  --space-4: 16px; --space-6: 24px; --space-10: 40px;

  /* Type */
  --font-family: "Poppins", Inter, Roboto, "Helvetica Neue", Arial, sans-serif;
}
```

### 7.2 Tema MUI (Material UI)

```js
import { createTheme } from '@mui/material/styles';

const theme = createTheme({
  palette: {
    mode: 'dark',
    primary:   { main: '#A4A6F8', light: '#B0BBFF', contrastText: '#0B0B0F' },
    secondary: { main: '#9B04D7' },
    info:      { main: '#00ADFF' },
    success:   { main: '#1EFF00', contrastText: '#000000' },
    warning:   { main: '#FFB300' },
    error:     { main: '#FF5252' },
    background:{ default: '#161616', paper: '#1A1A1A' },
    text:      { primary: '#FFFFFF', secondary: '#6D6D7E' },
    divider:   '#242434',
  },
  shape: { borderRadius: 8 },
  spacing: 4, // 1 unit = 4 dp -> theme.spacing(4) = 16, (6) = 24
  typography: {
    fontFamily: '"Poppins", Inter, Roboto, "Helvetica Neue", Arial, sans-serif',
    h5:       { fontSize: 20, lineHeight: '28px', fontWeight: 600 },   // type.title / type.value
    body2:    { fontSize: 12, lineHeight: '16px', fontWeight: 400 },   // type.label
    caption:  { fontSize: 11, lineHeight: '16px', fontWeight: 400 },   // type.legend / type.link
    overline: { fontSize: 10, lineHeight: '14px', fontWeight: 500, textTransform: 'none', letterSpacing: 0 }, // type.nav
  },
  components: {
    MuiCssBaseline: { styleOverrides: { body: { backgroundColor: '#161616' } } },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: { root: { backgroundImage: 'none' } },
    },
    MuiCard: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: { backgroundColor: '#1A1A1A', borderRadius: 8, border: 'none', boxShadow: 'none' },
      },
    },
    MuiLink: {
      styleOverrides: { root: { color: '#B0BBFF', textDecoration: 'none' } },
    },
  },
});
export default theme;
```

Contoh bottom nav pil dengan MUI:

```jsx
<Box sx={{ position:'fixed', left:'10%', right:'10%', bottom:'calc(16px + env(safe-area-inset-bottom))',
           p:'3px', borderRadius:'9999px', bgcolor:'#050507' }}>
  <BottomNavigation
    value={tab} onChange={(_, v) => setTab(v)} showLabels
    sx={{ height:50, borderRadius:'9999px', bgcolor:'#0B0B0F', border:'1px solid #242434',
          '& .MuiBottomNavigationAction-root': { color:'#6D6D7E', minWidth:0 },
          '& .Mui-selected': { color:'#D0D0D7' },
          '& .Mui-selected .MuiSvgIcon-root': { color:'#7A7BB8' } }}>
    <BottomNavigationAction label="Ringkasan" icon={<DashboardOutlined />} />
    <BottomNavigationAction label="Live"      icon={<SsidChartOutlined />} />
    <BottomNavigationAction label="Cell"      icon={<ViewInArOutlined />} />
    <BottomNavigationAction label="Kesehatan" icon={<MonitorHeartOutlined />} />
  </BottomNavigation>
</Box>
```

(Titik indikator aktif 4 dp `#A4A6F8` ditambahkan lewat pseudo-element `::after` pada `.Mui-selected`.)

### 7.3 Token → platform lain
- **Flutter:** petakan ke `ThemeData(useMaterial3: true, brightness: Brightness.dark, colorScheme: ColorScheme.dark(primary: Color(0xFFA4A6F8), surface: Color(0xFF1A1A1A), …))`, font via `google_fonts` Poppins.
- **Jetpack Compose:** `darkColorScheme(primary = Color(0xFFA4A6F8), background = Color(0xFF161616), surface = Color(0xFF1A1A1A), …)`.
- **Tailwind:** salin variabel §7.1 ke `theme.extend.colors` dan `borderRadius`.

---

## 8. Do & Don't

| ✅ Lakukan | ❌ Jangan |
|---|---|
| Pakai token warna di §2.1 | Menambah hex baru tanpa mendaftarkannya di dokumen ini |
| Kartu datar `#1A1A1A`, radius 8, tanpa bayangan | Bayangan, gradien kartu, border tebal |
| Nilai data besar 20 sp semibold putih | Nilai data berwarna-warni (kecuali status semantik) |
| Hijau neon hanya untuk "Online"/sehat | Hijau neon untuk dekorasi |
| Lavender untuk navigasi aktif & tautan | Memakai ungu/biru merek untuk tombol atau tautan |
| Bottom nav pil melayang 2 lapis | Bottom nav persegi menempel ke tepi layar |
| Ikon outline, stroke konsisten | Mencampur ikon solid dan outline |
| Ganti placeholder dengan data & GLB asli | Merilis teks "EXAMPLE ONLY" atau "Value" |

---

## 9. Checklist Konsistensi (sebelum merge / rilis)

- [ ] Semua warna berasal dari §2.1 (tidak ada hex liar).
- [ ] Font Poppins hanya bobot 400 / 500 / 600.
- [ ] Margin layar 24 dp; semua jarak kelipatan 4.
- [ ] Kartu: `#1A1A1A`, radius 8, tanpa bayangan/border.
- [ ] Ikon outline, 16 dp (kartu) / 20 dp (nav).
- [ ] "Online" hijau `#1EFF00` + teks; tidak ada status hanya-warna.
- [ ] Bottom nav: luar `#050507`, dalam `#0B0B0F` + border `#242434`, 4 item, titik aktif.
- [ ] Viewer 3D memakai GLB asli; placeholder dihapus.
- [ ] Konten tidak tertutup bottom nav (padding bawah ≥ 96 dp).
- [ ] Area sentuh ≥ 48 dp; `aria-label` terpasang.

---

## 10. Catatan Versi
- **v1.0** — Disusun dari referensi "Frame 1" (layar Ringkasan). Layar lain (Live, Cell, Kesehatan) **harus diturunkan dari token dan komponen di atas**; bila membutuhkan komponen baru, tambahkan dulu ke dokumen ini.
