# Rencana Arsitektur Notifikasi Push (FCM) — AERIS T2

Dokumen ini adalah rencana desain (_belum diimplementasikan_) untuk notifikasi push kondisi kritis perangkat AERIS T2.

## 1. Pemicu (Trigger)

Notifikasi dikirim hanya untuk dua kondisi bernilai tinggi agar tidak menimbulkan kelelahan alert:

1. **Fault Perangkat**: `live/{device_id}/system/phase_summary == "fault"` atau muncul entri baru di `live/{device_id}/diagnostics/errors`.
2. **Perangkat Offline > 5 Menit**: `live/{device_id}/connection/online == false` atau selisih `now - live/{device_id}/last_update > 300_000 ms` secara berkelanjutan.

## 2. Penyimpanan Token FCM

- Di aplikasi Android (setelah user login): daftar `@capacitor/push-notifications`, ambil `token`.
- Simpan token ke Firestore pada path:
  `devices/{device_id}/fcm_tokens/{uid}` → `{ token, platform: "android", updated_at }`.
- Aturan Firestore: user terautentikasi hanya boleh menulis/memperbarui token miliknya sendiri (`request.auth.uid == uid`), tidak boleh menulis ke node telemetri.

## 3. Arsitektur Cloud Functions (Firebase Blaze)

- **Event-driven**: `onValueWritten("live/{deviceId}/diagnostics")` atau `onValueWritten("live/{deviceId}/system")` memicu pesan FCM jika status berubah ke `fault`.
- **Scheduled check**: Cloud Scheduler (tiap 5 menit) memeriksa `live/{deviceId}/last_update`; jika `> 5 menit` dan belum ada alert terkirim untuk sesi offline tersebut (flag dedup di `alerts_state/{deviceId}`), kirim FCM ke seluruh token di `devices/{deviceId}/fcm_tokens`.

## 4. Batasan Paket Gratis Firebase (Spark vs Blaze)

- **Cloud Functions for Firebase (v1 & v2)** dan **Cloud Scheduler** **membutuhkan paket Blaze (pay-as-you-go)** karena membutuhkan artifact registry / outbound trigger. Paket Spark gratis tidak mengizinkan deploy Cloud Functions.
- Meskipun ada kuota gratis bulanan di Blaze (2 juta pemanggilan Functions/bulan), kartu kredit/debit tetap wajib ditautkan.

## 5. Alternatif Tanpa Paket Blaze (Gratis 100%)

1. **Langsung dari Bridge Node-RED / Service MQTT (Direkomendasikan jika tanpa Blaze)**:
   - Bridge sudah memiliki Service Account (`firebase-admin`) untuk menulis ke RTDB/Firestore.
   - Bridge yang sama dapat memantau `fault` dan heartbeat perangkat, lalu memanggil `admin.messaging().sendEachForMulticast(...)` (FCM HTTP v1 API **gratis** tanpa batas kuota Firebase Blaze!).
2. **ntfy.sh / Webhook Lokal**:
   - Bridge mengirim notifikasi ke topik privat `ntfy` atau bot Telegram tim tanpa memakai Cloud Functions.
