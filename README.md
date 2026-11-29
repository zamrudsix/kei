# poncomodslagu v1.8.1

Aplikasi desktop (Electron) untuk membuat lagu dengan Kie.ai Music API. Tema hitam-emas, layout 3 panel
(Komposer · Library · Detail) dengan pemutar di bawah.

## Fitur
- **Generate tanpa menunggu**: klik lagi kapan saja, semua task jalan paralel di latar belakang
- **90+ style viral** per kategori (Viral, Jazz, Reggae, Pop, Hip-hop & R&B, EDM, Rock, Nusantara, Religi & Chill)
- **Kredit transparan**: Kie.ai menagih **12 kredit per task**, dan 1 task menghasilkan **2 versi** lagu (A & B). Kedua versi kini disimpan ke Library (versi lama membuang versi B).
  - Satu lirik → 2 versi (A & B) = **12 kredit** per klik
- **Cover Lagu Saya**: upload lagu/backsound sendiri (maks 8 menit), tulis lirik baru → AI membuat ulang dengan melodi & aransemen yang sama. Upload ke Kie.ai gratis, file aktif 24 jam.
- **Video Grid** (sidebar kiri): pilih lagu dari Library → playlist (bisa diurutkan / diacak). **Bagi 1 video jadi 2×2**: upload 1 video 16:9 biasa, otomatis dibagi grid 2×2; pilih berapa bagian yang dirender (1–4, urut kiri atas → kanan atas → kiri bawah → kanan bawah), tiap bagian jadi 1 video 16:9 yang di-loop sepanjang total lagu. Ada juga mode **Susun 4 video jadi 1 grid**. Render memakai ffmpeg (`ffmpeg-static`, ikut di MSI).
- **Studio Lab**: Variasi, Kekuatan Style, Keanehan/Eksperimen, Kemiripan dengan lagu asli, Durasi target, Persona/Voice ID (suara khas)
- Preset **Genre Nusantara** (Koplo, Campursari, Keroncong, Gamelan Fusion, dll), tombol **Acak Ramuan**, dan tag lirik sekali klik ([Verse], [Chorus], …)
- Draft form tersimpan otomatis
- **Banyak API key**, terenkripsi (Electron safeStorage), saldo semua key dijumlahkan & disinkronkan online; 2 task bisa dibagi ke key berbeda
- **Library** lokal: cari, filter Disukai, putar, unduh, "Ulang", hapus
- Task yang berjalan otomatis dilanjutkan jika aplikasi sempat ditutup

## Uninstall
Di folder instalasi (di samping `poncomodslagu.exe`) ada file **Uninstall poncomodslagu.cmd** — klik dua kali untuk menghapus aplikasi. Bisa juga lewat Apps & features Windows. Data (API key & Library) tetap di `%APPDATA%\kampunglaguponco`.

## Icon Ponco
Icon aplikasi: `icon.ico` (installer/taskbar) dan `src/assets/logo.png` (sidebar). Ganti kedua file untuk memakai logo lain.

## Jalankan lokal
```bash
npm install
npm start
```

## Build MSI via GitHub Actions
1. Upload seluruh isi folder ke repository GitHub (termasuk `.github`).
2. `git tag v1.8.1 && git push origin v1.8.1` — atau jalankan manual dari tab **Actions** → **Build Windows MSI**.
3. Download artifact `.msi` setelah selesai.

## Catatan
- API key tidak pernah ikut ke GitHub; disimpan terenkripsi di folder data aplikasi.
- Key lama dari v1.1/v1.2 otomatis dimigrasi menjadi API #1.
- Installer belum di-code-sign, jadi Windows SmartScreen mungkin menampilkan peringatan.
