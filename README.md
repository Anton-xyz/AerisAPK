# AERIS T2 Monitor

Aplikasi dashboard realtime (_monitoring-only_) untuk prototipe direct air capture CO₂ **AERIS T2** (SMA Negeri 1 Surakarta), dibangun dengan React 18 + TypeScript + Vite + Tailwind CSS + Three.js dan dibungkus ke APK Android menggunakan Capacitor.

---

## 1. Prasyarat Pengembangan

- **Node.js** 20+ dan **npm**
- **Android SDK** (platform 34+, build-tools 34)
- **JDK 17 atau JDK 21** (wajib untuk Gradle 8.2.1; JDK 25 tidak didukung oleh Gradle 8.2.1)

### Konfigurasi JDK (Jika Default Sistem > JDK 21)

1. **Per sesi (`JAVA_HOME`)**:
   ```powershell
   $env:JAVA_HOME = "C:\Path\To\jdk-21"
   ```
2. **Permanen di level user (`~/.gradle/gradle.properties`)** — tidak masuk ke git:
   ```properties
   org.gradle.java.home=C:/Path/To/jdk-21
   ```

---

## 2. Setup Firebase & Aturan Keamanan

1. Buat proyek Firebase dan aktifkan:
   - **Authentication** → Sign-in method: **Email/Password** (buat akun operator).
   - **Realtime Database** → salin URL RTDB.
   - **Cloud Firestore** → buat database.
2. Deploy aturan keamanan read-only dari root proyek:
   - RTDB: `database.rules.json` (hanya user terautentikasi boleh baca `live/{device_id}`, `write: false`).
   - Firestore: `firestore.rules` (hanya user terautentikasi boleh baca `devices/{deviceId}/...`, `write: false`).
3. Salin `.env.example` menjadi `.env` dan isi `VITE_FIREBASE_*`:
   ```env
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=...
   VITE_FIREBASE_DATABASE_URL=...
   VITE_FIREBASE_PROJECT_ID=...
   VITE_FIREBASE_STORAGE_BUCKET=...
   VITE_FIREBASE_MESSAGING_SENDER_ID=...
   VITE_FIREBASE_APP_ID=...
   VITE_DEFAULT_DEVICE_ID=aeris_t2_001
   VITE_DEV_ROUTES=false
   ```

### Service Account untuk Bridge Node-RED/MQTT & `push-test-data`

Karena `database.rules.json` dan `firestore.rules` melarang penulisan dari akun user biasa, **bridge Node-RED/MQTT** dan skrip uji `scripts/push-test-data.ts` wajib menulis lewat **Firebase Admin SDK (Service Account)**:

1. Unduh JSON Service Account dari Firebase Console → Project Settings → Service Accounts.
2. Simpan di luar git (mis. `serviceAccount.json`, sudah diabaikan oleh `.gitignore`).
3. Set `GOOGLE_APPLICATION_CREDENTIALS=./serviceAccount.json` di `.env`.
4. Jalankan skrip uji:
   - Live normal (tiap 2 dtk): `npm run push:test-data`
   - Live + tulis Firestore per menit: `npm run push:test-data -- --history`
   - Backfill histori 24 jam ke belakang: `npm run push:test-data -- --backfill 24h`
   - Uji payload rusak: `npm run push:test-data -- --malformed`
   - Uji perangkat mati mendadak (berhenti setelah 20 dtk tanpa `online=false`): `npm run push:test-data -- --stop-after 20`

---

## 3. Pengembangan & Live Reload ke HP

- Dev server web: `npm run dev`
- Lint, format check, & build produksi: `npm run lint`, `npm run format:check`, `npm run build`
- Live reload langsung ke HP Android via USB (`adb`):
  ```powershell
  npx cap run android --livereload --external
  ```

---

## 4. Build APK (Debug, Uji, dan Release)

- **Debug APK**: `npm run android:build` → `android/app/build/outputs/apk/debug/app-debug.apk`
- **Test APK (dengan route `/dev/*` aktif)**: `npm run android:test-build`
- **Release APK (minify + shrinkResources + signed)**:
  1. Buat keystore (sekali saja):
     ```powershell
     keytool -genkey -v -keystore android/aeris-release.keystore -alias aeris_t2 -keyalg RSA -keysize 2048 -validity 10000
     ```
  2. Salin `android/keystore.properties.example` menjadi `android/keystore.properties` dan isi passwordnya (file ini masuk `.gitignore`, **jangan di-commit**).
  3. Jalankan:
     ```powershell
     npm run android:release
     ```
     Output: `android/app/build/outputs/apk/release/app-release.apk`.

> **PERINGATAN KEYSTORE**: Backup file `.keystore` dan `keystore.properties` (serta password-nya) di minimal **2 tempat terpisah yang aman**. Jika keystore atau password hilang, APK baru tidak dapat menimpa/meng-update aplikasi yang sudah terpasang dengan tanda tangan lama.

---

## 5. Mengganti Model 3D & Ikon Aplikasi

- **Model 3D**: Taruh file GLB sumber di `assets-src/`, lalu jalankan:
  ```powershell
  npm run models
  ```
  Script akan mengoptimasi (`dedup`, `prune`, `weld`, `simplify`, `quantize`, `meshopt`) ke `public/models/` dan memverifikasi semua node wajib (`cell_1`..`cell_6`, `cell_N_sorbent`, `crown_fan`, dll.) serta material `web_*`.
- **Ikon & Splash**: Taruh `assets-src/icon/icon-1024.png` (dan opsional `icon-foreground.png`), lalu jalankan `npx capacitor-assets generate --android`.

---

## 6. Troubleshooting

- **`adb` menampilkan `unauthorized`**: Cabut & colok ulang kabel USB, aktifkan _USB Debugging_ di _Developer Options_, lalu ketuk **Allow USB Debugging** (_Always allow from this computer_) di layar HP. Jalankan `adb kill-server && adb start-server`.
- **Gradle gagal dengan `Unsupported class file major version 69`**: JDK default sistem adalah JDK 25. Arahkan `JAVA_HOME` atau `org.gradle.java.home` di `~/.gradle/gradle.properties` ke JDK 17 atau JDK 21.
