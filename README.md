# AI Music Composer v1.1 (Windows MSI)

Aplikasi desktop Electron dengan UI dark studio dan integrasi Kie.ai Music API.

## Fitur
- Mode vokal / instrumental
- Model Kie.ai V6, V6 Mini, dan V6 Wild
- Pilihan vokal pria / wanita
- Judul, lirik, style, negative tags, dan tingkat variasi
- Mode Generate 2 lagu dengan lirik berbeda
- Player hasil audio + tombol download
- API key disimpan terenkripsi (Electron safeStorage)
- GitHub Actions otomatis build installer `.msi`

## Cara Build MSI via GitHub Actions
1. Upload seluruh isi folder ini ke repository GitHub (termasuk folder `.github`).
2. Push ke branch `main`.
3. Buat tag versi:
   ```bash
   git tag v1.1
   git push origin v1.1
   ```
4. Atau buka tab **Actions** → pilih **Build Windows MSI** → **Run workflow**.
5. Setelah selesai, download artifact `AI-Music-Composer-Windows-MSI-v1.1`.

## Jalankan Lokal
```bash
npm install
npm start
```

## Kie.ai API
- Endpoint: `https://api.kie.ai`
- Jangan commit API key ke GitHub.

## Catatan
- Installer MSI belum di-code-sign. Windows SmartScreen mungkin muncul peringatan.
- Versi 1.1 adalah fondasi fungsional.
