# Kontrak Setup WiFi via Hotspot (HTTP)

Firmware: `t2-2.3.0-setup-ap`
Perangkat: AERIS T2, ID `B5ED20`

Dokumen ini menggantikan `docs/kontrak-ble.md`. BLE tidak lagi dipakai untuk provisioning.
Kontrak MQTT (`docs/kontrak-mqtt.md`) tidak berubah.

---

## 1. Ringkasan

Alat membuat hotspot WiFi sendiri. Pengguna menyambungkan HP ke hotspot, membuka halaman setup di `http://192.168.4.1`, lalu memasukkan SSID dan password WiFi rumah atau sekolah. Alat mencoba tersambung sambil hotspot tetap aktif. Jika berhasil, hotspot dimatikan dan alat online di WiFi baru.

| Item | Nilai |
|---|---|
| SSID hotspot | `AERIS-SETUP-B5ED20` |
| Password hotspot | Konstanta `SETUP_AP_PASS` di firmware. Minimal 8 karakter. Dicetak di label alat. |
| Keamanan | WPA2 |
| IP alat di hotspot | `192.168.4.1` |
| Port | 80 (HTTP). Tidak ada HTTPS di jaringan lokal. |
| Captive portal | DNS server mengarahkan semua domain ke `192.168.4.1`. |

---

## 2. Kapan hotspot aktif

| No | Kondisi | Alasan (`setup_reason`) | Hotspot ditutup kapan |
|---|---|---|---|
| 1 | Boot tanpa kredensial tersimpan | `belum ada WiFi tersimpan` | Setelah POST berhasil |
| 2 | Boot dengan kredensial, gagal 3 kali (masing-masing 15 detik) | `gagal tersambung saat boot` | Setelah POST berhasil, atau WiFi tersambung sendiri |
| 3 | WiFi offline lebih dari 60 detik | `WiFi offline` | Setelah POST berhasil, atau WiFi tersambung sendiri |
| 4 | Perintah MQTT `wifi_change` saat alat masih online | `ganti WiFi` | Setelah POST berhasil, atau 10 menit tanpa kiriman |

Catatan:
- Saat `wifi_change`, WiFi lama tetap tersambung. Jika WiFi baru gagal, WiFi lama dipulihkan dan hotspot tetap aktif.
- Jika alat offline, hotspot tidak pernah ditutup otomatis. Ini disengaja.

---

## 3. Endpoint

Semua endpoint hanya melayani permintaan dari hotspot atau jaringan lokal. Tidak ada autentikasi tambahan.

### 3.1 `GET /`

Halaman setup HTML inline (di bawah 10 kB). Tanpa CDN, tanpa font eksternal.

Isi halaman: informasi alat, form SSID dan password, status.

### 3.2 `GET /api/info`

Respons `200`:

```json
{
  "fw_version": "t2-2.3.0-setup-ap",
  "device_id": "B5ED20",
  "wifi_configured": true
}
```

### 3.3 `GET /api/status`

Respons `200`:

```json
{
  "online": true,
  "setup_active": false,
  "wifi_ssid": "Rumah-Wifi",
  "wifi_rssi_dbm": -58,
  "mqtt_connected": true,
  "time_valid": true
}
```

Saat offline, `wifi_ssid` berisi `""` dan `wifi_rssi_dbm` berisi `null`.
Password tidak pernah ada di respons.

### 3.4 `POST /api/wifi`

Hanya diterima saat hotspot aktif. Jika tidak aktif, balas `409`.

Request (`Content-Type: application/json`):

```json
{
  "ssid": "Nama-WiFi",
  "password": "password-wifi"
}
```

| Field | Aturan |
|---|---|
| `ssid` | 1 sampai 32 karakter. Wajib. |
| `password` | 0 sampai 64 karakter. Boleh kosong untuk WiFi terbuka. |

Respons jika berhasil (`200`):

```json
{
  "result": "connected",
  "ip": "192.168.1.25"
}
```

Respons jika gagal (`200`):

```json
{
  "result": "failed",
  "reason": "gagal_tersambung"
}
```

Kode error lain:

| HTTP | `reason` | Arti |
|---|---|---|
| 400 | `body_kosong` | Tidak ada body |
| 400 | `json_tidak_valid` | Body bukan JSON |
| 400 | `panjang_tidak_valid` | SSID atau password di luar batas |
| 409 | `setup_tidak_aktif` | Hotspot tidak aktif |

Alur di alat:
- **Berhasil:** kredensial disimpan ke NVS, respons dikirim, tunggu 1 detik, lalu hotspot dimatikan. MQTT tersambung ulang otomatis.
- **Gagal:** kredensial lama tidak ditimpa. Alat mencoba tersambung kembali ke WiFi lama jika ada. Hotspot tetap aktif.

### 3.5 Probe captive portal

Semua permintaan berikut dialihkan (`302`) ke `http://192.168.4.1/`:

- `/generate_204`, `/gen_204` (Android)
- `/hotspot-detect.html` (iOS, macOS)
- `/ncsi.txt`, `/connecttest.txt` (Windows)
- Semua path lain yang tidak dikenal

---

## 4. Keamanan

- Password hotspot dan password WiFi tidak pernah dicetak ke Serial Monitor.
- Password WiFi tidak pernah dikembalikan lewat API.
- Kredensial disimpan di NVS. Tidak ada di kode.
- Password hotspot harus diganti sebelum firmware diupload. Jika satu password dipakai untuk semua alat, siapa pun yang punya password itu bisa mengakses halaman setup selama hotspot aktif.
- Website HTTPS tidak boleh memanggil `http://192.168.4.1` lewat `fetch`. Browser memblokirnya (mixed content). Website hanya menyediakan tautan dengan `target="_blank"`.

---

## 5. Perilaku jaringan yang perlu diketahui pengguna

- Selama setup, HP tersambung ke hotspot alat dan **tidak punya internet**. Matikan data seluler di HP (Android dan iOS sering pindah otomatis ke data seluler).
- Saat alat mencoba WiFi baru, hotspot bisa berpindah channel. HP bisa terputus sebentar. Jika itu terjadi, sambungkan ulang HP ke `AERIS-SETUP-B5ED20` lalu buka `http://192.168.4.1`.
- Setelah berhasil, hotspot mati. HP harus kembali ke WiFi rumah atau sekolah. Halaman mungkin tidak menerima respons terakhir karena koneksi sudah pindah. Halaman sudah menampilkan pesan untuk kondisi ini.

---

## 6. Checklist uji manual

Uji ini tidak bisa diotomatisasi. Catat hasil di kolom yang disediakan.

| No | Skenario | Langkah | Hasil yang diharapkan | Hasil |
|---|---|---|---|---|
| 1 | Boot tanpa kredensial | Hapus NVS (atau flash firmware baru), nyalakan alat | Serial: `hotspot ... aktif (belum ada WiFi tersimpan)`. SSID `AERIS-SETUP-B5ED20` terlihat di HP. | |
| 2 | Captive portal iOS | Sambungkan iPhone ke hotspot, matikan data seluler | Halaman setup terbuka otomatis (atau muncul notifikasi "Sign in to network") | |
| 3 | Captive portal Android | Sambungkan HP Android ke hotspot | Halaman setup terbuka otomatis, atau notifikasi "Login to network" | |
| 4 | Captive portal Windows | Sambungkan laptop Windows ke hotspot | Browser terbuka ke halaman setup, atau buka `http://192.168.4.1` manual | |
| 5 | Halaman tampil | Buka `http://192.168.4.1` | Form muncul, info alat tampil, tidak ada error di konsol browser | |
| 6 | Setup berhasil | Masukkan SSID dan password benar, tekan Sambungkan | Status "Berhasil". Hotspot mati dalam 1 detik. Serial: `[WIFI] tersambung`, lalu `[SETUP] hotspot ditutup`. MQTT tersambung. | |
| 7 | Setup berhasil, status MQTT | Setelah langkah 6, cek website | Status online di Dashboard. `wifi_ssid` di status MQTT sesuai WiFi baru. | |
| 8 | Setup gagal (password salah) | Masukkan password salah | Respons `failed`. Hotspot tetap aktif. Kredensial lama tidak berubah di NVS. | |
| 9 | Setup gagal, WiFi lama ada | Setelah boot dengan WiFi lama, lakukan `wifi_change` dengan password salah | WiFi lama dipulihkan. MQTT kembali online. | |
| 10 | Validasi input | Kirim SSID kosong, SSID 33 karakter, atau body bukan JSON (lewat curl) | Balas `400` sesuai tabel 3.4 | |
| 11 | Hotspot tanpa setup aktif | Saat online normal, kirim `POST /api/wifi` | Balas `409 setup_tidak_aktif` | |
| 12 | Boot gagal 3 kali | Boot dengan kredensial salah atau router mati | Serial: 3 kali `percobaan ... gagal`, lalu hotspot dibuka | |
| 13 | Offline lebih dari 60 detik | Matikan router saat online | Setelah 60 detik, hotspot dibuka. Setelah router nyala lagi, hotspot tutup dan MQTT online lagi. | |
| 14 | `wifi_change` saat online | Kirim `wifi_change` ke `aeris/B5ED20/command` | Hotspot dibuka. MQTT tetap online sampai POST berhasil. | |
| 15 | Batas waktu `wifi_change` | Kirim `wifi_change`, lalu tidak melakukan apa-apa selama 10 menit | Hotspot ditutup otomatis, alat tetap online | |
| 16 | Telemetri tetap jalan | Selama setup (langkah 1 sampai 14) | Telemetri PTC dan sensor tetap jalan, batas 110 °C tetap dijaga | |
| 17 | Password tidak bocor | Periksa Serial Monitor selama semua langkah | Tidak ada password WiFi atau hotspot yang tercetak | |

---

## 7. Library yang dibutuhkan

Semua library di bawah ini sudah dipakai atau bawaan ESP32 core.

| Library | Sumber | Keterangan |
|---|---|---|
| WiFi, WiFiClientSecure | ESP32 core (Arduino) | Bawaan |
| WebServer | ESP32 core (Arduino) | Bawaan. Untuk halaman setup. |
| DNSServer | ESP32 core (Arduino) | Bawaan. Captive portal. |
| Preferences | ESP32 core (Arduino) | Bawaan. NVS. |
| PubSubClient | Library Manager | MQTT |
| ArduinoJson v7 | Library Manager | JSON |
| OneWire, DallasTemperature | Library Manager | DS18B20 |
| DHT sensor library | Library Manager | DHT22 |
| MHZ19 | Library Manager | Sensor CO₂ |
| Adafruit NeoPixel | Library Manager | LED |

**Dihapus:** `NimBLE-Arduino`. Tidak dipakai lagi. Boleh dihapus dari Library Manager.

---

## 8. Yang belum dikerjakan

- Password hotspot masih satu konstanta di firmware. Jika tiap alat harus punya password berbeda, konstanta perlu diisi per alat saat build.
- Halaman setup belum mendukung pemindaian WiFi (daftar SSID). Pengguna mengetik SSID manual.
- Riwayat ganti WiFi tidak dicatat di Firestore. Hanya Serial Monitor.
