# Spesifikasi Data IoT — AERIS T2 (ESP32-S3)

Dokumen ini menjelaskan seluruh data yang harus dikirim oleh perangkat IoT (**ESP32-S3**) ke broker MQTT agar terbaca dengan benar oleh aplikasi **AERIS T2 Monitor**.

---

## 1. Pengaturan Koneksi MQTT

- **Broker WebSocket (Aplikasi)**: `wss://w57dcd11.ala.asia-southeast1.emqxsl.com:8084/mqtt`
- **Broker MQTT over TLS (ESP32)**: `w57dcd11.ala.asia-southeast1.emqxsl.com:8883` (disarankan kredensial khusus publish-only untuk ESP32)
- **Prefix Topic**: `aeris/{device_id}/` (contoh untuk ID perangkat saat ini: `aeris/B5ED20/`)
- **Autentikasi**: Gunakan `username` & `password` yang sama dengan konfigurasi broker.
- **Keepalive**: Disarankan `15–30` detik.
- **Format Waktu (`ts`)**: Wajib **ISO 8601 UTC** (contoh: `"2026-11-28T09:20:00.000Z"`). ESP32-S3 **wajib sinkronisasi NTP** sebelum mengirim data telemetri; payload dengan `ts` tidak valid akan ditolak aplikasi.

---

## 2. Last Will and Testament (LWT) — Wajib

Saat ESP32-S3 melakukan `CONNECT` ke broker MQTT, pasang **LWT** dengan konfigurasi:
- **Topic**: `aeris/{device_id}/status`
- **Payload**: `{"online":false}`
- **QoS**: `1`
- **Retain**: `true`

Jika ESP32-S3 mati mendadak atau kehilangan koneksi Wi-Fi, broker otomatis mengirim `{"online":false}` sehingga status perangkat di aplikasi berubah menjadi **Offline**.

---

## 3. Daftar Topic & Payload yang Harus Dikirim

### A. Status Perangkat — `aeris/{device_id}/status`
- **QoS**: `1` | **Retain**: `true`
- **Frekuensi**: Saat pertama terhubung, lalu setiap `10–30` detik (atau saat ada perubahan).
```json
{
  "online": true,
  "wifi_rssi_dbm": -58,
  "mqtt_connected": true,
  "uptime_s": 3620,
  "fw_version": "t2-1.0.0"
}
```
| Field | Tipe | Keterangan |
|---|---|---|
| `online` | `boolean` | `true` saat perangkat aktif (LWT mengirim `false`) |
| `wifi_rssi_dbm` | `number` | Kekuatan sinyal Wi-Fi dalam dBm (mis. `-58`) |
| `mqtt_connected` | `boolean` | Status koneksi MQTT dari sisi ESP32 |
| `uptime_s` | `number` | Lama perangkat menyala dalam detik |
| `fw_version` | `string` | Versi firmware ESP32 |

---

### B. Telemetri Lingkungan — `aeris/{device_id}/telemetry/environment`
- **QoS**: `0` | **Retain**: `false`
- **Frekuensi**: Setiap `2–5` detik.
```json
{
  "co2_ppm": 584,
  "temperature_c": 27.8,
  "humidity_rh": 61.2,
  "co2_valid": true,
  "dht_valid": true,
  "ts": "2026-11-28T09:20:00.000Z",
  "seq": 142
}
```
| Field | Tipe | Keterangan |
|---|---|---|
| `co2_ppm` | `number \| null` | Konsentrasi CO₂ (ppm). Kirim `null` jika sensor tidak valid |
| `temperature_c` | `number \| null` | Suhu lingkungan (°C). Kirim `null` jika tidak valid |
| `humidity_rh` | `number \| null` | Kelembaban relatif (%RH). Kirim `null` jika tidak valid |
| `co2_valid` | `boolean` | `true` jika pembacaan sensor CO₂ valid |
| `dht_valid` | `boolean` | `true` jika pembacaan sensor suhu/RH valid |
| `ts` | `string` | Timestamp ISO 8601 UTC |
| `seq` | `number` | Nomor urut naik (`1, 2, 3, ...`), jangan mundur/duplikat |

---

### C. Telemetri Cell 01 & Cell 02
- **Topic**:
  - `aeris/{device_id}/telemetry/cell_01`
  - `aeris/{device_id}/telemetry/cell_02`
- **QoS**: `0` | **Retain**: `false`
- **Frekuensi**: Setiap `2–5` detik.
```json
{
  "temperature_c": 34.6,
  "phase": "capture",
  "sensor_status": "valid",
  "ts": "2026-11-28T09:20:00.000Z",
  "seq": 142
}
```
| Field | Tipe | Nilai yang Diizinkan |
|---|---|---|
| `temperature_c` | `number \| null` | Suhu sorben/cell (°C), atau `null` jika tidak valid |
| `phase` | `string` | `"unknown"` \| `"idle"` \| `"capture"` \| `"isolation"` \| `"regeneration"` \| `"harvest"` \| `"fault"` |
| `sensor_status` | `string` | `"valid"` \| `"invalid"` \| `"disconnected"` \| `"not_installed"` |
| `ts` | `string` | Timestamp ISO 8601 UTC |
| `seq` | `number` | Nomor urut naik per cell |

---

### D. Telemetri Tekanan — `aeris/{device_id}/telemetry/pressure`
- **QoS**: `1` | **Retain**: `true`
- **Frekuensi**: Saat boot (jika belum terpasang) atau setiap `2–5` detik jika sensor terpasang.
```json
{
  "pressure_kpa": null,
  "measurement_type": "gauge",
  "sensor_status": "not_installed",
  "ts": "2026-11-28T09:20:00.000Z"
}
```
| Field | Tipe | Nilai yang Diizinkan |
|---|---|---|
| `pressure_kpa` | `number \| null` | Nilai tekanan (kPa), atau `null` jika belum dipasang |
| `measurement_type` | `string` | `"absolute"` \| `"gauge"` |
| `sensor_status` | `string` | `"valid"` \| `"invalid"` \| `"disconnected"` \| `"not_installed"` |
| `ts` | `string` | Timestamp ISO 8601 UTC |

---

### E. Ringkasan Sistem & Blower — `aeris/{device_id}/system`
- **QoS**: `1` | **Retain**: `true`
- **Frekuensi**: Setiap ada perubahan fase/blower atau setiap `10` detik.
```json
{
  "phase_summary": "capture",
  "blower_commanded": "on",
  "blower_measured": "unknown"
}
```
| Field | Tipe | Nilai yang Diizinkan |
|---|---|---|
| `phase_summary` | `string` | `"unknown"` \| `"idle"` \| `"capture"` \| `"isolation"` \| `"regeneration"` \| `"harvest"` \| `"fault"` |
| `blower_commanded` | `string \| null` | `"on"` \| `"off"` \| `null` |
| `blower_measured` | `string` | `"on"` \| `"off"` \| `"unknown"` *(isi `"unknown"` jika belum ada sensor feedback/RPM)* |

> **Catatan**: Animasi kipas 3D (`crown_fan`) di aplikasi hanya berputar jika `blower_measured === "on"`.

---

### F. Diagnostik Error — `aeris/{device_id}/diagnostics`
- **QoS**: `1` | **Retain**: `true`
- **Frekuensi**: Saat boot dan setiap ada perubahan error.
```json
{
  "errors": [],
  "last_error_ts": null
}
```
| Field | Tipe | Keterangan |
|---|---|---|
| `errors` | `string[]` | Array kode/pesan error aktif (kosong `[]` jika normal) |
| `last_error_ts` | `string \| null` | Timestamp ISO 8601 UTC error terakhir, atau `null` |

---

### G. Analitik ML (Opsional) — `aeris/{device_id}/ml`
- **QoS**: `0` | **Retain**: `false`
- **Catatan**: Dapat dikirim oleh service analitik/bridge (tidak wajib dari ESP32).
```json
{
  "model_name": "aeris_iforest_t2",
  "model_version": "0.2.0",
  "anomaly_score": 0.11,
  "prediction_label": "normal",
  "confidence": 0.91,
  "data_quality": "good",
  "ts": "2026-11-28T09:20:00.000Z"
}
```

---

## 4. Aturan Penting agar Data Tidak Ditolak Aplikasi

1. **Jangan kirim angka palsu** untuk sensor yang rusak/belum dipasang — kirim `null` dan tandai `co2_valid: false` / `sensor_status: "invalid"` / `"not_installed"`.
2. **Jangan kirim `NaN` atau `Infinity`** di JSON (JSON tidak mendukung `NaN` — gunakan `null`).
3. **Pastikan `seq` selalu naik**; pesan dengan `seq <= seq_sebelumnya` akan diabaikan oleh grafik live.
4. **Pastikan tipe data persis sesuai tabel** (mis. `online` harus `boolean` `true`/`false`, bukan string `"true"`).
