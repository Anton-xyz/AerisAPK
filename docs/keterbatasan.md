# Keterbatasan & Peringatan Keamanan — Mode MQTT Langsung

## 1. Broker Tanpa Autentikasi (Jika Berlaku)

Jika broker MQTT (`wss://w57dcd11.ala.asia-southeast1.emqxsl.com:8084/mqtt`) digunakan tanpa autentikasi username/password maupun ACL per-topic:

- **Siapa pun** yang mengetahui alamat broker dan nama topic `aeris/{device_id}/...` dapat membaca seluruh data telemetri.
- **Siapa pun** dapat mem-publish payload palsu atau rusak ke topic tersebut.
- Aplikasi AERIS T2 Monitor **tidak pernah mengklaim** bahwa jalur ini aman atau terenkripsi end-to-end (selain transport TLS `wss://`).
- Untuk penggunaan produksi jangka panjang, aktifkan autentikasi & ACL di broker MQTT atau kembalikan ke jalur **Bridge → Firebase (Admin SDK write / Auth read-only)**.

## 2. Riwayat Data (Firestore)

- Mode MQTT langsung hanya menerima pesan live & retained saat aplikasi aktif; **tidak ada penyimpanan histori jangka panjang di broker**.
- Halaman **Riwayat** membutuhkan sumber data **Firebase (Firestore)** untuk query rentang tanggal dan ekspor CSV historis.

## 3. Lifecycle Mobile

- Saat aplikasi di-background di Android, koneksi WebSocket MQTT diputus untuk menghemat baterai; ketika dibuka kembali, aplikasi melakukan reconnect dan langsung menerima pesan _retained_ (`status`, `system`, `diagnostics`, `pressure`) sambil menunggu telemetri berikutnya.
