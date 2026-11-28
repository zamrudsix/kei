# kampunglaguponco v1.3

Aplikasi desktop (Electron) untuk membuat lagu dengan Kie.ai Music API. Tema hitam-emas, layout 3 panel
(Komposer · Library · Detail) dengan pemutar di bawah.

## Fitur
- **1 klik = 2 lagu** berbeda (Lirik Lagu 1 & Lagu 2), dijalankan paralel dengan **1 API key** yang sama
- Mode vokal / instrumental, model V6 / V6 Mini / V6 Wild, gender vokal, style, negative tags, variasi
- **Banyak API key** (API #1, #2, …) dengan pilihan key aktif; semua terenkripsi (Electron safeStorage)
- **Sisa kredit tiap key diambil online** dari server Kie.ai setiap aplikasi dibuka (dan tiap 60 detik untuk key aktif)
- **Library** lokal: cari, filter Disukai, putar, unduh, "Ulang" (muat ulang parameter), hapus
- Task yang sedang berjalan otomatis dilanjutkan jika aplikasi sempat ditutup
- Pemutar bawah: prev / play / next, seek, volume, unduh

## Logo sendiri (opsional)
Taruh file logo di `src/assets/logo.png` (persegi, PNG). Jika ada, otomatis dipakai di sidebar.

## Jalankan lokal
```bash
npm install
npm start
```

## Build MSI via GitHub Actions
1. Upload seluruh isi folder ke repository GitHub (termasuk `.github`).
2. `git tag v1.3 && git push origin v1.3` — atau jalankan manual dari tab **Actions** → **Build Windows MSI**.
3. Download artifact `.msi` setelah selesai.

## Catatan
- API key tidak pernah ikut ke GitHub; disimpan terenkripsi di folder data aplikasi.
- Key lama dari v1.1/v1.2 otomatis dimigrasi menjadi API #1.
- Installer belum di-code-sign, jadi Windows SmartScreen mungkin menampilkan peringatan.
