# Kontrak MQTT AERIS T2

Firmware acuan: `t2-2.3.0-setup-ap`
Perangkat: ID `B5ED20`
Broker: EMQX Cloud, TLS port `8883`, verifikasi sertifikat CA wajib.

Dokumen ini mengikuti kode firmware. Jika kode berubah, dokumen ini ikut diperbarui.
Untuk setup WiFi lewat hotspot, lihat `docs/kontrak-setup-http.md`. Setup itu tidak memakai MQTT.

---

## 1. Ringkasan topik

| Topik | Arah | Retained | Isi | Frekuensi |
|---|---|---|---|---|
| `aeris/B5ED20/status` | alat → broker | ya | status online, WiFi, firmware | tiap 15 siklus telemetri, dan saat MQTT tersambung |
| `aeris/B5ED20/telemetry/environment` | alat → broker | tidak | CO₂, suhu, kelembapan | tiap 2 detik |
| `aeris/B5ED20/telemetry/cell_01` | alat → broker | tidak | suhu sel, fase, status PTC | tiap 2 detik |
| `aeris/B5ED20/telemetry/cell_02` | alat → broker | tidak | suhu sel, fase, status pemanas 2 | tiap 2 detik |
| `aeris/B5ED20/telemetry/pressure` | alat → broker | ya | placeholder tekanan (belum terpasang) | tiap 2 detik |
| `aeris/B5ED20/system` | alat → broker | ya | status aktuator dan mode | tiap 15 siklus telemetri, saat perintah diterima, dan saat siklus berganti |
| `aeris/B5ED20/diagnostics` | alat → broker | ya | daftar error sensor | tiap 15 siklus telemetri, saat perintah diterima, dan saat siklus berganti |
| `aeris/B5ED20/command` | website → alat | tidak | perintah teks | sesuai kebutuhan |

Status offline: alat mengatur Last Will pada topik `status` dengan payload `{"online":false}`, retained, QoS 1. Broker menerbitkannya jika koneksi alat putus tanpa pesan `disconnect`.

---

## 2. Format umum

- Semua payload adalah JSON.
- Field waktu `ts` berformat ISO 8601 UTC dengan milidetik, contoh `2026-12-04T03:15:22.481Z`.
- Telemetri hanya dikirim jika waktu sudah valid dari NTP. Tanpa waktu valid, alat tidak mengirim telemetri (tidak ada timestamp palsu).
- `seq` naik 1 setiap siklus telemetri, mulai dari 0. `seq` di-reset ke 0 oleh perintah `reset` atau `start`.
- Semua publish memakai QoS 0, kecuali Last Will dan langganan yang memakai QoS 1.

---

## 3. Topik status

Topik: `aeris/B5ED20/status`, retained.

| Field | Tipe | Keterangan |
|---|---|---|
| `online` | bool | `true` saat terhubung |
| `wifi_rssi_dbm` | int | kekuatan sinyal WiFi |
| `wifi_ssid` | string | nama WiFi yang sedang tersambung |
| `mqtt_connected` | bool | selalu `true` saat dikirim |
| `uptime_s` | int | detik sejak boot |
| `fw_version` | string | versi firmware, contoh `t2-2.3.0-setup-ap` |

Contoh:

```json
{"online":true,"wifi_rssi_dbm":-58,"wifi_ssid":"Rumah-Wifi","mqtt_connected":true,"uptime_s":5421,"fw_version":"t2-2.3.0-setup-ap"}
```

Payload Last Will (saat putus):

```json
{"online":false}
```

---

## 4. Topik telemetri

### 4.1 `telemetry/environment`

| Field | Tipe | Keterangan |
|---|---|---|
| `co2_ppm` | int | konsentrasi CO₂ dari MH-Z19 |
| `temperature_c` | float | suhu lingkungan dari DHT22, dibulatkan 1 desimal |
| `humidity_rh` | float | kelembapan dari DHT22, dibulatkan 1 desimal |
| `co2_valid` | bool | `false` jika pembacaan CO₂ di luar 1 sampai 4999 ppm |
| `dht_valid` | bool | `false` jika DHT22 gagal dibaca |
| `ts` | string | waktu pengukuran |
| `seq` | int | nomor urut telemetri |

### 4.2 `telemetry/cell_01`

| Field | Tipe | Keterangan |
|---|---|---|
| `temperature_c` | float | suhu sel dari DS18B20 |
| `phase` | string | `capture`, `regeneration`, `harvest`, atau `idle` |
| `sensor_status` | string | `valid` atau `disconnected` |
| `heater_on` | bool | status relay PTC |
| `servo_open` | bool | status katup |
| `pump_on` | bool | status pompa gasbag |
| `ts` | string | waktu |
| `seq` | int | nomor urut |

### 4.3 `telemetry/cell_02`

Field sama dengan `cell_01`, kecuali `heater_on`. Field ini mengikuti relay cadangan (`heater2On`), yang saat ini selalu `false`.

### 4.4 `telemetry/pressure`

Placeholder. Sensor belum terpasang.

```json
{"pressure_kpa":null,"measurement_type":"gauge","sensor_status":"not_installed","ts":"..."}
```

---

## 5. Topik system

Topik: `aeris/B5ED20/system`, retained.

| Field | Tipe | Keterangan |
|---|---|---|
| `phase_summary` | string | fase siklus saat ini |
| `blower_commanded` | string | `on` atau `off`, sesuai perintah |
| `blower_measured` | string | `full_power` atau `off`. Saat ini diisi dari status perintah, belum dari sensor. |
| `fan_mode` | string | `auto`, `manual_on`, atau `manual_off` |
| `ptc_on` | bool | status relay PTC |
| `ptc_mode` | string | `auto`, `manual_on`, atau `manual_off` |
| `ptc_target_c` | float | batas suhu PTC, saat ini `110.0` |
| `pump_on` | bool | status pompa |
| `pump_mode` | string | mode pompa |
| `servo_open` | bool | status katup |
| `servo_angle` | int | sudut servo saat ini (45 terbuka, 135 tertutup) |
| `servo_mode` | string | mode servo |

---

## 6. Topik diagnostics

Topik: `aeris/B5ED20/diagnostics`, retained.

| Field | Tipe | Keterangan |
|---|---|---|
| `errors` | array string | daftar error aktif |
| `last_error_ts` | string atau `null` | waktu error terakhir, `null` jika tidak ada error |

Nilai yang mungkin di `errors`:

| Nilai | Arti |
|---|---|
| `mhz19_read_invalid` | pembacaan CO₂ tidak valid |
| `dht22_read_invalid` | pembacaan DHT22 gagal |
| `ds18b20_disconnected` | sensor suhu sel tidak terbaca |
| `ptc_max_110c_limit_reached` | suhu sel mencapai batas 110 °C |

---

## 7. Topik command

Topik: `aeris/B5ED20/command`. Website dan alat mencocokkan teks persis setelah dipangkas dan diubah ke huruf kecil. Payload bukan JSON, cukup teks biasa.

| Perintah | Efek |
|---|---|
| `ptc_on` / `ptc_off` / `ptc_auto` | Mode PTC |
| `fan_on` / `fan_off` / `fan_auto` (alias `blower_*`) | Mode blower |
| `pump_on` / `pump_off` / `pump_auto` (alias `gasbag_*`) | Mode pompa |
| `servo_open` / `servo_close` / `servo_auto` | Mode katup |
| `next` | Pindah ke fase berikutnya, semua mode dikembalikan ke auto |
| `cycle1` | Masuk fase capture |
| `cycle2a` (alias `heat`) | Masuk fase regeneration |
| `cycle2b` (alias `gasbag`) | Masuk fase harvest |
| `reset` (alias `start`) | `seq` di-reset ke 0, masuk fase capture |
| `stop` | Standby: pemanas dan pompa mati, blower mati, katup terbuka |
| `wifi_change` | Buka hotspot setup untuk ganti WiFi. WiFi lama tetap tersambung sampai WiFi baru berhasil. Lihat `docs/kontrak-setup-http.md`. |

Perintah yang tidak dikenal hanya dicatat di Serial Monitor dan tidak mengubah apa pun.

Aturan mode manual: mode `manual_on` atau `manual_off` tetap berlaku sampai diubah kembali ke `auto`. Perintah siklus (`next`, `cycle*`, `reset`, `stop`) mengembalikan mode terkait ke `auto`, kecuali `stop`.

---

## 8. Pengaman yang berlaku di alat

- Batas PTC 110 °C: pemanas mati saat suhu sel mencapai 110 °C dan hidup lagi di bawah 108,5 °C.
- Jika sensor sel tidak terbaca setelah 5 detik, pemanas dan pemanas 2 mati.
- Pengaman ini berjalan di firmware. Pengaman perangkat keras terpisah dari ESP32 belum ada (lihat catatan).

---

## 9. Catatan dan hal yang belum selesai

- **Batas suhu PTC:** firmware memakai 110 °C. Teks di aplikasi masih menyebut 90 °C. Samakan sebelum rilis.
- **Pengaman perangkat keras:** belum ada thermal cut-off di luar ESP32. Rencana ini masih terbuka.
- **Default saat boot:** PTC belum dipaksa mati saat boot. Status awal sama dengan mode auto.
- **`cell_02.heater_on`:** selalu `false`. Jika relay cadangan belum dipakai, field ini sebaiknya dihapus dari kontrak.
- **Tekanan:** topik `pressure` masih placeholder.
- **ACL broker:**
  - `aeris-t2-esp32`: publish `aeris/B5ED20/#`, subscribe `aeris/B5ED20/command`.
  - `aeris-t2-web`: publish `aeris/B5ED20/command`, subscribe `aeris/B5ED20/#`.
- **Kredensial:** password MQTT tidak boleh masuk repositori. Simpan di `.env` yang diabaikan git dan di konstanta firmware lokal.

---

## 10. Pembaruan firmware `t2-3.0.0-phase-flow` (alur fase)

Semua field lama tetap ada dan artinya tidak berubah, sehingga website lama tidak rusak. Yang ditambahkan:

### 10.1 Fase

| `phase` (lama) | `phase_detail` (baru) | Arti | Aktuator |
|---|---|---|---|
| `capture` | `absorb` | Menyerap CO2, maks 45 menit | Exhaust ON, katup buka |
| `regeneration` | `regen` | Pemanasan sorben sampai 95 °C, maks 5 menit | PTC ON, katup tutup, exhaust OFF |
| `regeneration` | `cooling` | Pendinginan sampai ≤ 80 °C, maks 1 menit | Semua OFF, katup tutup |
| `harvest` | `harvest` | Pengambilan gas, 1 menit | Solenoid ON, vakum ON, katup tutup |
| `idle` | `rest` | Istirahat 8 menit | Semua OFF, katup tutup |
| `idle` | `standby` | Setelah perintah `stop` | Semua OFF, katup buka |

### 10.2 Field baru pada topik `system`

| Field | Tipe | Keterangan |
|---|---|---|
| `phase_detail` | string | Nilai kolom kedua tabel di atas |
| `phase_remaining_s` | int / null | Sisa waktu maksimal fase (detik), `null` saat standby |
| `solenoid_on`, `solenoid_mode` | bool, string | Katup solenoid (relay CH3) |
| `vacuum_on`, `vacuum_mode` | bool, string | Pompa vakum (relay CH4). `pump_on` / `pump_mode` tetap ada sebagai alias |
| `servo_angle` | int | Sudut servo saat ini |
| `sorbent_temp_c` | float / null | Suhu sorben (DS 2) |
| `ptc_limit_c` | float | 110, batas darurat |
| `ptc_target_c` | float | 95, suhu akhir regen |

`blower_*` dan `fan_mode` sekarang menggambarkan exhaust AC (relay CH2).

### 10.3 Telemetri

- `cell_01` = DS 1 (GPIO 10). `cell_02` = DS 2 sorben (GPIO 11).
- Keduanya membawa `heater_on` (PTC, satu channel relay untuk dua PTC), `servo_open`, dan `pump_on` (= vakum).

### 10.4 Diagnostics

Kode galat: `mhz19_read_invalid`, `dht22_read_invalid`, `ds18b20_1_disconnected`, `ds18b20_2_disconnected`, `ptc_max_110c_limit_reached`.
Jika salah satu DS18B20 tidak terbaca setelah 5 detik pertama, PTC dipaksa mati di semua mode.

### 10.5 Perintah baru

| Perintah | Efek |
|---|---|
| `next` | Pindah ke fase berikutnya |
| `absorb`, `regen`, `cooling`, `harvest`, `rest` | Masuk ke fase tertentu (semua mode kembali auto) |
| `exhaust_on/off/auto`, `solenoid_on/off/auto`, `vacuum_on/off/auto` | Kendali manual per beban |
| `ptc_on/off/auto`, `servo_open/close/auto` | Tetap seperti sebelumnya |
| `pump_on/off/auto` | Solenoid dan vakum sekaligus |
| `start` / `reset`, `stop`, `wifi_change` | Tetap seperti sebelumnya |

Alias lama tetap diterima: `cycle1` = `absorb`, `cycle2a` / `heat` = `regen`, `cycle2b` / `gasbag` = `harvest`, `fan_*` / `blower_*` = `exhaust_*`.

### 10.6 Backfill (`telemetry/backfill`)

Data yang direkam saat offline dikirim satu entri per 5 detik. Field tambahan: `ds1_temp_c`, `ds1_valid`, `ds2_temp_c`, `ds2_valid`, `phase_detail`, `exhaust_on`, `solenoid_on`, `vacuum_on`, `backfill: true`. Field lama (`cell_temp_c` = DS 2, `heater_on`, `pump_on`, `servo_open`) tetap ada.
