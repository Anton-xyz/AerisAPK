# Kontrak MQTT — AERIS T2

Dokumen ini menjadi acuan resmi untuk firmware ESP32-S3, bridge Node-RED, skrip uji, dan aplikasi AERIS T2 Monitor.

- **Broker WebSocket (Aplikasi)**: `wss://w57dcd11.ala.asia-southeast1.emqxsl.com:8084/mqtt`
- **Broker MQTT over TLS (ESP32)**: `w57dcd11.ala.asia-southeast1.emqxsl.com:8883` (disarankan kredensial khusus publish-only untuk ESP32)
- **Prefix Topic**: `aeris/{device_id}/` (contoh `aeris/aeris_t2_001/`)
- **Aturan Aplikasi**: Aplikasi **hanya subscribe** `aeris/{device_id}/#` dan dilarang keras melakukan publish.
- **Syarat Waktu (NTP/UTC)**: Semua field `ts` wajib berformat ISO 8601 UTC (contoh `2026-11-28T08:00:00.000Z`). ESP32 wajib sinkronisasi NTP sebelum mengirim telemetri; sampel tanpa `ts` valid akan ditolak.

---

## Daftar Topic & QoS

| Topic                              | Store Node    | QoS | Retain | Keterangan                                        |
| ---------------------------------- | ------------- | --: | ------ | ------------------------------------------------- |
| `aeris/{id}/status`                | `connection`  |   1 | Ya     | Status online, RSSI, uptime, firmware + LWT       |
| `aeris/{id}/telemetry/environment` | `environment` |   0 | Tidak  | CO₂, suhu lingkungan, RH, `ts`, `seq`             |
| `aeris/{id}/telemetry/cell_01`     | `cell_01`     |   0 | Tidak  | Suhu, fase, status sensor Cell_01, `ts`, `seq`    |
| `aeris/{id}/telemetry/cell_02`     | `cell_02`     |   0 | Tidak  | Suhu, fase, status sensor Cell_02, `ts`, `seq`    |
| `aeris/{id}/telemetry/pressure`    | `pressure`    |   1 | Ya     | Tekanan & status (`not_installed` jika belum ada) |
| `aeris/{id}/system`                | `system`      |   1 | Ya     | Ringkasan fase & status blower commanded/measured |
| `aeris/{id}/diagnostics`           | `diagnostics` |   1 | Ya     | Daftar error aktif & timestamp error terakhir     |
| `aeris/{id}/ml`                    | `ml`          |   0 | Tidak  | Output analitik ML (opsional)                     |

---

## Aturan Last Will and Testament (LWT)

Saat ESP32-S3 (atau publisher) terhubung ke broker, wajib memasang LWT pada:

- **Topic**: `aeris/{id}/status`
- **Payload**: `{"online":false}`
- **QoS**: `1`, **Retain**: `true`

Jika perangkat mati mendadak atau koneksi terputus melebihi keepalive broker, broker otomatis mem-publish `{"online":false}` ke `aeris/{id}/status`.

---

## Contoh Payload JSON

### `aeris/{id}/status` (QoS 1, retained)

```json
{
  "online": true,
  "wifi_rssi_dbm": -58,
  "mqtt_connected": true,
  "uptime_s": 3620,
  "fw_version": "t2-1.0.0"
}
```

LWT saat terputus mendadak:

```json
{ "online": false }
```

### `aeris/{id}/telemetry/environment` (QoS 0)

```json
{
  "co2_ppm": 584,
  "temperature_c": 27.8,
  "humidity_rh": 61.2,
  "co2_valid": true,
  "dht_valid": true,
  "ts": "2026-11-28T08:00:00.000Z",
  "seq": 142
}
```

### `aeris/{id}/telemetry/cell_01` & `cell_02` (QoS 0)

```json
{
  "temperature_c": 34.6,
  "phase": "capture",
  "sensor_status": "valid",
  "ts": "2026-11-28T08:00:00.000Z",
  "seq": 142
}
```

Nilai `phase`: `"unknown" | "idle" | "capture" | "isolation" | "regeneration" | "harvest" | "fault"`.  
Nilai `sensor_status`: `"valid" | "invalid" | "disconnected" | "not_installed"`.

### `aeris/{id}/telemetry/pressure` (QoS 1, retained)

```json
{
  "pressure_kpa": null,
  "measurement_type": "gauge",
  "sensor_status": "not_installed",
  "ts": "2026-11-28T08:00:00.000Z"
}
```

### `aeris/{id}/system` (QoS 1, retained)

```json
{
  "phase_summary": "capture",
  "blower_commanded": "on",
  "blower_measured": "unknown"
}
```

### `aeris/{id}/diagnostics` (QoS 1, retained)

```json
{
  "errors": [],
  "last_error_ts": null
}
```

### `aeris/{id}/ml` (QoS 0)

```json
{
  "model_name": "aeris_iforest_t2",
  "model_version": "0.2.0",
  "anomaly_score": 0.11,
  "prediction_label": "normal",
  "confidence": 0.91,
  "data_quality": "good",
  "ts": "2026-11-28T08:00:00.000Z"
}
```

---

## Panduan Manual EMQX Cloud Console (Rule Engine → Firestore History)

Konfigurasi aktif di **EMQX Cloud Serverless** (`w57dcd11.ala.asia-southeast1.emqxsl.com`, deployment `aeris-t2-mqtt`) untuk menulis histori stream `environment` perangkat `B5ED20` ke Cloud Firestore di background tanpa melalui aplikasi:

- **Rule ID**: `r-w57dcd11-e03ad0`
- **Topik**: `aeris/B5ED20/telemetry/environment`
- **Action**: HTTP Server `a-w57dcd11-3625e0` (via connector `c-w57dcd11-dd4c0a`)

1. **Buka Dashboard EMQX Cloud** → menu **Data Integration / Integration → Rules** (`r-w57dcd11-e03ad0`).
2. **SQL Rule (Sumber Kebenaran)** dengan filter frekuensi `mod(payload.seq, 150) = 0`:
   ```sql
   SELECT
     'B5ED20' AS device_id,
     coalesce(payload.ts, now_rfc3339('second')) AS ts,
     coalesce(payload.co2_ppm, 0) AS co2_ppm,
     coalesce(payload.temperature_c, 0) AS temperature_c,
     coalesce(payload.humidity_rh, 0) AS humidity_rh,
     coalesce(payload.co2_valid, false) AS co2_valid,
     coalesce(payload.dht_valid, false) AS dht_valid,
     unix_ts_to_rfc3339(timestamp + 2592000000, 'millisecond') AS expireAt
   FROM
     "aeris/B5ED20/telemetry/environment"
   WHERE
     mod(payload.seq, 150) = 0
   ```
   - **Penjelasan `expireAt`**: Nilai `expireAt` dihitung langsung di rule (`timestamp + 2592000000` ms = **30 hari** dari waktu pesan diterima broker) dan diformat dengan `unix_ts_to_rfc3339(..., 'millisecond')` agar sesuai dengan `timestampValue` Firestore REST API serta memenuhi batas `firestore.rules` (maksimal 366 hari ke depan).
   - **Penjelasan Filter `150`**: Angka `150` berarti **1 tulisan setiap 150 pesan**. Dengan interval publish ESP32 tiap **2 detik**, laju tulis menjadi **1 dokumen per 5 menit** (300 detik). Jika interval publish ESP32 berbeda, hitung ulang pembagi modulo dengan rumus:
     `N = 300 / interval_detik` (contoh: interval 5 detik → `N = 60`, interval 10 detik → `N = 30`).

3. **Action → HTTP Server (`a-w57dcd11-3625e0`)**:
   - **Method**: `POST`
   - **URL**:
     `https://firestore.googleapis.com/v1/projects/aeris-id/databases/(default)/documents/devices/B5ED20/telemetry`
   - **Headers**: `Content-Type: application/json`
   - **Body Template** (format Firestore REST API `fields`, 8 field):
     ```json
     {
       "fields": {
         "device_id": { "stringValue": "${device_id}" },
         "ts": { "stringValue": "${ts}" },
         "expireAt": { "timestampValue": "${expireAt}" },
         "co2_ppm": { "doubleValue": ${co2_ppm} },
         "temperature_c": { "doubleValue": ${temperature_c} },
         "humidity_rh": { "doubleValue": ${humidity_rh} },
         "co2_valid": { "booleanValue": ${co2_valid} },
         "dht_valid": { "booleanValue": ${dht_valid} }
       }
     }
     ```

4. **Estimasi Kuota Tulis Harian (Firestore Spark — Batas 20.000/hari)**:

   | Skenario Publish | Pesan / Hari | Tulisan / Hari (Setelah Filter) | Persentase dari 20.000 |
   | --- | ---: | ---: | ---: |
   | Tiap 2 detik (tanpa filter) | 43.200 | 43.200 | 216,00% (melebihi kuota) |
   | Tiap 2 detik (`mod(..., 150) = 0`, tiap 5 menit) | 43.200 | 288 | 1,44% |
   | Tiap 5 detik (`mod(..., 60) = 0`, tiap 5 menit) | 17.280 | 288 | 1,44% |
   | Tiap 10 detik (`mod(..., 30) = 0`, tiap 5 menit) | 8.640 | 288 | 1,44% |

---

## Cara Verifikasi

1. Jalankan skrip uji MQTT dari terminal:
   ```bash
   npx tsx scripts/push-test-mqtt.ts --stop-after 5
   ```
   *(Catatan: `push-test-mqtt.ts` mengirim mulai `seq = 1` tiap 2 detik. Selama 5 detik, `Matched` akan naik untuk setiap pesan `environment`, sedangkan `Passed` dan `Action Success` hanya naik pada pesan dengan `seq` yang lolos `mod(payload.seq, 150) = 0` — misal `seq = 0`, `150`, `300`.)*
2. Cek **Rule Statistics** di EMQX Cloud Console pada rule `r-w57dcd11-e03ad0`: angka **Matched**, **Passed**, dan **Action Success** harus naik sesuai jumlah pesan yang lolos filter.
3. Cek **Firebase Console → Firestore Database → Data → `devices/B5ED20/telemetry`**: dokumen baru dengan ID acak muncul membawa ke-8 field termasuk `expireAt` (30 hari ke depan).

---

## Batas dan Risiko

- **Tulis tanpa login di `firestore.rules`**: Rules mengizinkan `create, update` pada `devices/B5ED20/telemetry` tanpa Firebase Auth karena EMQX HTTP Sink tidak login sebagai user. Perlindungan hanya berasal dari validasi isi dokumen (`device_id == 'B5ED20'`, format `ts`, rentang `expireAt <= +366 hari`, tipe & kelengkapan field wajib, maksimal 16 field).
- **Retensi tombol "Bersihkan Data Lama"**: Tombol ini di halaman Riwayat hanya menghapus dokumen yang `expireAt`-nya sudah lewat (`expireAt <= Timestamp.now()`), sehingga dokumen dari rule dengan retensi 30 hari tidak akan terhapus sampai masa retensinya habis.
- **Dokumen lama tanpa `expireAt`**: Dokumen yang ditulis sebelum field `expireAt` ditambahkan (jika ada) tidak akan ikut terhapus oleh tombol **"Bersihkan Data Lama"** karena tidak memiliki field `expireAt` untuk dibandingkan.
