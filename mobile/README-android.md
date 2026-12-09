# poncomodslagu untuk Android (APK)

Versi ini membungkus **Video Grid** (UI + mesin render yang sama dengan desktop) memakai Capacitor. Fitur Kie.ai / Library belum ada.

## Cara membuat APK (di GitHub)
1. Push repo seperti biasa. Workflow ada di `.github/workflows/android.yml`.
2. Buka tab **Actions → Android APK → Run workflow** (atau push tag `v1.19.25`, otomatis jalan).
3. Tunggu ±10–15 menit. APK ada di:
   - **Artifacts** pada run tersebut (`poncomodslagu-android-apk`), atau
   - **Releases** (bila dijalankan lewat tag).
4. Kirim APK ke HP, buka, izinkan "Instal aplikasi dari sumber tidak dikenal". APK yang dihasilkan bertanda tangan *debug* (cukup untuk pemakaian pribadi).

Bila workflow gagal, salin bagian log yang merah (langkah yang gagal) ke saya.

## Cara kerja
- `npm run build:render` membangun `worker.bundle.js` dan `exporter.bundle.js` (sama dengan desktop).
- `mobile/build-www.cjs` menyusun `mobile/www` dari `src/` dan menyisipkan `shim/cap-shim.js` (pengganti preload/main Electron: pemilih file, penulisan MP4, dll), `mobile.css` (satu kolom), dan `mobile-boot.js` (langsung ke Video Grid, layar tetap menyala saat render).
- `npx cap add android` membuat proyek Android; `mobile/patch-android.cjs` menambah izin, versi, dan ikon; Gradle membuat APK.

## Batasan yang perlu diketahui
- **RAM**: lagu didekode ke memori (±1,2 GB per jam audio) dan MP4 ditampung di memori sebelum disimpan. Playlist panjang bisa membuat aplikasi tertutup. Mulai dengan 1–2 lagu pendek, 720p.
- **Layar harus menyala & aplikasi di depan** selama render (Android mematikan proses latar belakang).
- **File yang dipilih hanya hidup selama aplikasi terbuka.** Setelah aplikasi ditutup, video/gambar/lagu harus dipilih ulang.
- **Encoder**: HP memakai encoder hardware (MediaCodec). Kecepatan dan dukungan profil H.264 bergantung perangkat; bila 1080p gagal, pakai 720p.
- **Folder simpan**: tombol Browse menampilkan pilihan lokasi (Movies atau DCIM); video masuk ke subfolder `poncomodslagu` di lokasi itu. Movies dan DCIM dipilih karena Android mengizinkan penulisan video langsung ke sana. Bila Android menolak menulis di sana, file ditulis ke cache dan lembar Bagikan dipakai untuk menyimpannya.
- **Belum diuji di HP sungguhan.** Tahap berikutnya: uji, perbaiki, lalu pertimbangkan Kie.ai.
