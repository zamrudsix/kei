# poncomodslagu v1.6

Aplikasi desktop (Electron) untuk membuat lagu dengan Kie.ai Music API. Tema hitam-emas, layout 3 panel
(Komposer · Library · Detail) dengan pemutar di bawah.

## Fitur
- **Generate tanpa menunggu**: klik lagi kapan saja, semua task jalan paralel di latar belakang
- **90+ style viral** per kategori (Viral, Jazz, Reggae, Pop, Hip-hop & R&B, EDM, Rock, Nusantara, Religi & Chill)
- **Kredit transparan**: Kie.ai menagih **12 kredit per task**, dan 1 task menghasilkan **2 versi** lagu (A & B). Kedua versi kini disimpan ke Library (versi lama membuang versi B).
  - Mode **Hemat** = 1 lirik → 2 versi = **12 kredit**
  - Mode **Gabung (eksperimen)** = 2 lirik dalam 1 task = **12 kredit**: dikirim sebagai satu lagu panjang, lalu aplikasi memotong otomatis di titik hening jadi Lagu 1 & Lagu 2 (masing-masing versi A & B, disimpan sebagai WAV di folder data aplikasi). Kalau jeda kurang jelas, muncul peringatan; kalau pemotongan gagal, file utuh tetap disimpan.
  - Mode **Duo Lirik** = 2 lirik terpisah → 4 lagu = **24 kredit** (hasil paling bersih, tiap lirik jadi lagu sendiri)
  - **Batas kredit per klik** (default 12) di Pengaturan sebagai pengaman
- **Cover Lagu Saya**: upload lagu/backsound sendiri (maks 8 menit), tulis lirik baru → AI membuat ulang dengan melodi & aransemen yang sama. Upload ke Kie.ai gratis, file aktif 24 jam.
- **Studio Lab**: Variasi, Kekuatan Style, Keanehan/Eksperimen, Kemiripan dengan lagu asli, Durasi target, Persona/Voice ID (suara khas)
- Preset **Genre Nusantara** (Koplo, Campursari, Keroncong, Gamelan Fusion, dll), tombol **Acak Ramuan**, dan tag lirik sekali klik ([Verse], [Chorus], …)
- Draft form tersimpan otomatis
- **Banyak API key**, terenkripsi (Electron safeStorage), saldo semua key dijumlahkan & disinkronkan online; 2 task bisa dibagi ke key berbeda
- **Library** lokal: cari, filter Disukai, putar, unduh, "Ulang", hapus
- Task yang berjalan otomatis dilanjutkan jika aplikasi sempat ditutup

## Icon Ponco
Icon aplikasi: `icon.ico` (installer/taskbar) dan `src/assets/logo.png` (sidebar). Ganti kedua file untuk memakai logo lain.

## Jalankan lokal
```bash
npm install
npm start
```

## Build MSI via GitHub Actions
1. Upload seluruh isi folder ke repository GitHub (termasuk `.github`).
2. `git tag v1.6 && git push origin v1.6` — atau jalankan manual dari tab **Actions** → **Build Windows MSI**.
3. Download artifact `.msi` setelah selesai.

## Catatan
- API key tidak pernah ikut ke GitHub; disimpan terenkripsi di folder data aplikasi.
- Key lama dari v1.1/v1.2 otomatis dimigrasi menjadi API #1.
- Installer belum di-code-sign, jadi Windows SmartScreen mungkin menampilkan peringatan.
