# poncomodslagu v10.43

## v10.43 — YouTube MP3: cari lagu dari screenshot / foto daftar playlist ("master asli")
- **Tab baru "Gambar"** di menu YouTube MP3: tempel (Ctrl+V), seret, atau pilih screenshot / foto daftar lagu (PNG / JPG / WebP / BMP, dari Spotify, YouTube Music, foto layar, dll.).
- Judul dibaca **offline** dengan OCR (tesseract.js, data bahasa ikut terpasang, tidak perlu internet). Layar gelap (teks putih) otomatis dicoba versi negatifnya. Nomor urut, durasi, ikon dan tombol menu dibuang otomatis.
- Hasilnya ditampilkan sebagai **daftar yang bisa diedit** (satu baris = satu lagu): hapus baris yang bukan judul, perbaiki huruf yang salah baca, tambah baris sendiri. Opsi **Format 2 baris** menggabungkan "judul + artis di bawahnya" menjadi `artis - judul`.
- **Pencarian "master asli"**: tiap judul dicari di YouTube (12 hasil teratas), lalu dipilih yang (1) **durasinya tidak lebih dari batas** (default **15 menit**, bisa diubah 1–60 menit — buang kompilasi / mix / album penuh), (2) judulnya mirip kata kunci, (3) bukan live / cover / karaoke / remix (kecuali diminta), lalu (4) **paling banyak ditonton**. Bila tidak ada hasil yang memenuhi syarat durasi, barisnya ditandai error di antrean (tidak diunduh).
- Semua masuk antrean unduhan yang sama (MP3 VBR, lokasi simpan, daftar lagu, masuk playlist Video Grid). Judul antrean berganti menjadi judul video YouTube yang terpilih.
- Dependensi baru: `tesseract.js` dan `@tesseract.js-data/eng` — jalankan `npm install` sekali lagi setelah mengganti file.

## v10.42 — Tombol ▶ di playlist Video Grid
- Tiap baris playlist Video Grid punya tombol **▶ / ❚❚** untuk mendengarkan lagunya (lagu Library maupun lagu dari komputer / hasil YouTube MP3). Klik lagi untuk jeda.
- Lagu berikutnya di playlist diputar otomatis; batas durasi per lagu (kolom Durasi) ikut dihormati. Baris yang sedang diputar diberi tanda emas.
- Pemutar ini otomatis berhenti saat memutar lagu lain (Library / YouTube MP3), saat pindah dari Video Grid, atau saat lagunya dihapus dari playlist.

## v10.41 — Jumlah lagu per render (min–maks, acak) + Clear all di YouTube MP3
- **Video Grid › Jumlah lagu per render**: isi **Minimal** dan **Maksimal** (kosong = semua lagu). Berlaku di mode **Acak tiap video**. Contoh: playlist 20 lagu, minimal 10, maksimal 20 → render 1 dapat 11 lagu, render 2 dapat 12, render 3 dapat 18, dst. Jumlahnya diacak (dibuat berbeda-beda bila rentangnya cukup lebar), lagu yang terpilih juga diacak, dan urutannya berbeda di tiap render (mis. a b c d e · b a c e d · d b c a e). Di setiap posisi urutan, render yang berjalan bersamaan memainkan lagu yang berbeda.
- Durasi tiap video mengikuti isi lagunya (video di-loop sampai lagunya habis). Bila hanya Maksimal diisi, tiap render berisi tepat sejumlah itu; bila hanya Minimal diisi, rentangnya minimal…semua lagu. Angka di luar jumlah playlist dibatasi otomatis.
- **YouTube MP3 › Clear all**: menghapus semua lagu di daftar beserta file MP3-nya (dengan konfirmasi). Lagu yang sama di playlist Video Grid ikut dikeluarkan agar render tidak gagal karena file hilang. Hapus satu lagu (✕) juga begitu.

## v10.40 — Menu "YouTube MP3" (banyak link, cari judul, impor Spotify) + acak 2×2 tanpa bentrok
Dibangun di atas v10.39 (Bagi 2×2 / 1 penuh, zoom-geser per tab, Bersamaan otomatis — semuanya tidak berubah).
- **Menu YouTube MP3** di sidebar, di bawah Video Grid. Hasil: file **.mp3 VBR** (V0 ★ / V2 / V4), tag judul & artis, lokasi simpan dipilih sendiri (default `Musik\poncomodslagu`, nama file tidak menimpa yang lama).
- **Banyak link sekaligus** (satu per baris) → antrean unduhan berurutan dengan status tiap baris dan tombol Batal semua.
- **Cari judul** (mis. `denpasar moon`): daftar hasil dengan gambar, judul, channel, durasi; klik satu hasil = langsung masuk antrean.
- **Dari Spotify**: tempel link lagu / album / playlist / artis → daftar judul → tiap judul dicocokkan ke YouTube (audio TIDAK diambil dari Spotify) → diunduh sebagai MP3. 🔍 = pilih versi YouTube sendiri; "+ Unduh semua" melewati yang sudah pernah diunduh.
- **Daftar lagu hasil unduhan** (tersimpan antar sesi): putar, tampilkan di folder, hapus, **+ masuk playlist Video Grid** (per lagu, semua, atau otomatis setelah selesai).
- yt-dlp diunduh otomatis sekali (ada tautan Perbarui). Konversi memakai ffmpeg bawaan aplikasi.
- **Acak "Acak tiap video"**: di setiap posisi urutan, tiap video mendapat lagu yang berbeda (mis. 10 lagu × 4 video tidak pernah mulai dengan lagu yang sama; berlaku bila jumlah lagu ≥ jumlah video).
- Versi Android: menu YouTube MP3 otomatis disembunyikan (yt-dlp hanya ada di versi desktop).
- Hanya untuk konten milik sendiri / berlisensi bebas / yang kamu punya izin mengunduhnya.

## v10.39 — Render bersamaan otomatis
- Pengaturan **Bersamaan** punya pilihan baru **Otomatis★** (default): jumlah video yang dirender bersamaan = jumlah bagian aktif. 4 video dirender 4 sekaligus, 2 video dirender 2 sekaligus (maks 4). Pilihan manual 1–4 tetap ada.
- Pengaturan lama (angka 2) otomatis diganti ke Otomatis satu kali.

# poncomodslagu v10.38

## v10.38 — Mode 1 penuh kembali = 1 video utuh (tidak dibagi 4)
- **1 penuh** merender **1 video utuh 16:9**, tidak lagi disusun 2×2. Zoom/geser: satu untuk seluruh video (di kotak video). Tab efek 1–4 = 4 set efek berkanvas penuh yang ditumpuk di video yang sama (tab 1 paling bawah, tab 4 paling atas); stage menampilkan scene penuh.
- **Bagi 2×2** tetap merender 4 video terpisah; tab 1 · Kiri atas, 2 · Kiri bawah, 3 · Kanan atas, 4 · Kanan bawah di atas kotak video masing-masing menampilkan video penuh dengan zoom/geser dan efek sendiri, jadi 4 video bisa berbeda.
- Hasil render selalu sesuai pengaturan: pilihan "1 penuh" = 1 file video.

# poncomodslagu v10.37

## v10.37 — Mode 1 penuh: tiap tab = scene penuh (latar + video), stage sama dengan Bagi 2×2
- Di mode **1 penuh**, stage tab efek kini menampilkan **scene penuh** tab itu (latar + video dengan zoom/geser tab tersebut), tidak lagi 1 kuadran latar yang diperbesar/buram. Tampilannya sama dengan mode Bagi 2×2.
- Hasil render 1 penuh: 4 scene penuh (masing-masing latar + video + zoom/geser + efek tabnya) diperkecil dan disusun 2×2 di 1 video (1 kiri atas · 2 kiri bawah · 3 kanan atas · 4 kanan bawah). Posisi/ukuran overlay video dihitung relatif terhadap tiap kuadran. Berlaku di mesin render (canvas/WebCodecs) maupun jalur ffmpeg.

# poncomodslagu v10.36

## v10.36 — Tab 1–4 = video PENUH (bukan potongan kuadran), zoom/geser & efek sendiri
- Tab **1 · Kiri atas, 2 · Kiri bawah, 3 · Kanan atas, 4 · Kanan bawah** di atas kotak video kini masing-masing menampilkan **seluruh video** (full), tidak lagi dipecah 2×2. Scroll = zoom, seret = geser, cubit 2 jari = zoom; nilainya tersimpan terpisah untuk tiap tab (geser terasa setelah zoom di atas 100%).
- **Bagi 2×2**: 4 video terpisah dirender bersamaan; tiap video = video penuh dengan zoom/geser tabnya.
- **1 penuh**: 1 video 16:9 berisi susunan 2×2 dari keempat tab; tiap kuadran = video penuh dengan zoom/geser dan efek tabnya sendiri (mis. kiri atas digeser ke kanan, kiri bawah ke kiri).
- Stage tab efek, preview hasil asli, mesin render, dan jalur ffmpeg memakai potongan yang sama.
- Urutan nomor: 1 kiri atas · 2 kiri bawah · 3 kanan atas · 4 kanan bawah.

# poncomodslagu v10.31

## v10.31 — Mode "1 penuh" (tanpa grid 2×2)
- **Mode baru "1 penuh"** (Video Grid → Bagi → *Pembagian video*): seluruh video dipakai sebagai 1 video 16:9, tanpa dipotong jadi grid 2×2. Zoom/geser di kotak video tetap berlaku (stage dan hasil render sama persis dengan kotak). Efek (spectrum/particles/teks) memakai satu set sendiri, file hasil bernama `<nama>.mp4` tanpa akhiran cell. Pilihan "Render bagian nomor" disembunyikan di mode ini.
- Perbaikan: aspek video yang sedang dibaca tidak lagi tersimpan sebagai penanda yang bisa tersangkut. Label versi di sidebar menjadi v10.30.
- Versi dinaikkan ke 10.31 (package.json: 10.31.0).

# poncomodslagu v10.30

## v10.30 — Video sumber 2×2 bisa di-zoom & digeser langsung di kotaknya
- **Edit di tempat, tanpa tombol geser.** Di Video Grid → mode "Bagi 1 video jadi 2×2", kotak video sumber (yang berisi grid 1·2·3·4) kini langsung bisa diatur: **scroll = zoom**, **seret = geser** kiri/kanan/atas/bawah, **cubit 2 jari = zoom** (HP/Android). Klik singkat pada sebuah bagian tetap mengaktifkan/mematikan bagian itu. Lencana kecil **↺ 250%** muncul saat video di-zoom/digeser; klik untuk mengembalikan.
- **Video selalu menutup bingkai 16:9 penuh** (tidak ada tepi hitam): zoom minimum = pas bingkai, dan geseran dibatasi agar tidak keluar video. Pada video vertikal (9:16) langsung bisa digeser naik/turun untuk memilih bagian yang diambil.
- **Hasil = apa yang terlihat.** Zoom/posisi yang sama dipakai preview di panel efek, "Preview hasil asli", dan render akhir (mesin render maupun jalur ffmpeg). Tanpa diubah (zoom 100%, tengah), hasilnya sama seperti versi sebelumnya.
- Zoom/posisi tersimpan dan di-reset otomatis saat video sumber diganti/dihapus.

# poncomodslagu v1.19.12

## v1.19.12 — Versi Android (APK) untuk Video Grid, dibangun otomatis di GitHub
- **Folder baru `mobile/` + `.github/workflows/android.yml`**: pembungkus Capacitor yang memuat UI & mesin render yang sama, jadi bisa dijadikan APK. APK dibangun di GitHub Actions (tab **Actions → Android APK → Run workflow**, atau otomatis saat tag versi seperti `v1.19.12` di-push; hasilnya ada di *Artifacts* dan di *Releases* bila lewat tag). Petunjuk lengkap: `mobile/README-android.md`.
- **Hanya Video Grid** di versi Android (render, backdrop, overlay, efek, playlist dari file di HP). Fitur Kie.ai / Library belum ada.
- **Penyesuaian di HP**: file dipilih lewat pemilih file Android; hasil MP4 ditulis ke `Documents/poncomodslagu` (cadangan: cache) lalu muncul lembar Bagikan untuk menyimpan ke galeri/Files; layar tetap menyala selama render; default Bersamaan = 1 dan Encoder GPU = hidup (Android tidak punya encoder H.264 software); tata letak satu kolom; pegangan overlay lebih besar untuk jari.
- Mesin render: pengecekan encoder kini mencoba software dan hardware bergantian (yang tidak didukung dilewati), dan pembacaan file bisa lewat registri `window.__ponco` (dipakai Android; desktop tetap `ponco-media://`).
- Belum dicoba di HP sungguhan; lihat batasan di `mobile/README-android.md`.

# poncomodslagu v1.19.11

## v1.19.11 — Render beberapa video bersamaan + overlay bisa digeser langsung (tanpa backdrop juga)
- **Render bersamaan (1 / 2 / 3 / 4)**: di Video Grid → kotak Target CBR ada pilihan **Bersamaan** (default 2). Di mode Bagi 2×2, tiap bagian dirender oleh worker sendiri; begitu satu selesai, bagian berikutnya langsung masuk. Contoh: 4 bagian + Bersamaan 2 → bagian 1 & 2 jalan bersamaan, lalu 3 & 4. Progres digabung (`2/4 selesai · 2 dirender bersamaan`). Bila satu gagal, yang lain dihentikan dan yang sudah selesai tetap tersimpan; Batal menghentikan semuanya.
  - Catatan RAM: tiap video yang berjalan menyimpan audio lagu dan MP4 hasilnya di memori. Playlist sangat panjang × 4 bersamaan bisa berat; turunkan angkanya bila PC lag.
- **Encoder GPU (opsional)**: kotak centang baru. Memakai encoder hardware (NVENC / AMF / QuickSync) bila ada, otomatis kembali ke software bila tidak. Default mati (seperti sebelumnya).
- **Overlay bisa digeser langsung di preview, juga tanpa backdrop gambar.** Dulu bingkai emas dan panel overlay hanya muncul bila backdrop gambar hidup, dan tanpa backdrop video selalu layar penuh. Kini posisi / ukuran / opacity / blend / chroma / mirror / kecepatan berlaku di kedua kasus, dan **render memakai setelan yang sama persis** (`entry.ts` tidak lagi memaksa layar penuh tanpa backdrop).
- **Pegangan overlay selalu bisa diraih**: label emas "✥ Overlay" dan 4 sudut kini di atas semua efek, jadi tetap bisa diseret walau ada particles berukuran penuh yang sebelumnya menelan klik. Area kosong di dalam bingkai tetap bisa diseret; efek di bawahnya tetap bisa dipilih.

# poncomodslagu v1.19.10

## v1.19.10 — Tanpa fase "Menganalisis audio": spectrum & beat dihitung langsung saat render
- **Render langsung jalan di frame pertama.** Dulu, sebelum worker mulai menggambar, jendela utama menjalankan FFT untuk SELURUH lagu (label "Menganalisis audio…") dan itu diulang untuk setiap video (Bagi 2×2 = 4×). Pada playlist panjang ini menunggu lama dan membebani jendela utama. Kini fase itu dihapus.
- **Analisis ikut dalam proses render.** `src/render/liveAnalyzer.ts` (menggantikan `analyzer.ts`) dipanggil di loop worker: 1 FFT per frame video, dihitung tepat saat frame itu digambar, jadi tidak ada buffer frekuensi sepanjang lagu dan tidak ada kerja di jendela utama. Algoritma sama: FFT 2048 titik, 128 pita log, kompensasi treble, rentang 55 dB, penghalusan naik-cepat/turun-pelan, beat dari flux bass 35–200 Hz.
- **Normalisasi tanpa membaca semua lagu**: tinggi penuh ditentukan dari cuplikan jarang (±1 FFT per 0,25 dtk, maks 3000 titik) di awal worker, puluhan milidetik. Tidak ada fase terpisah di bar progres.
- **Opsi "tanpa audio"** kini hanya berarti suara tidak dimasukkan ke MP4; audio tetap dikirim ke worker supaya spectrum dan beat tetap hidup.
- Diuji (Node, lagu sintetis 40 dtk): beat 79/79 sama dengan analyzer lama (±70 ms), tidak ada beat yang terlambat, korelasi spektrum 0,95, hening digital = bar nol, lagu sangat pendek tidak error.

# poncomodslagu v1.19.9

## v1.19.9 — Render lebih tahan error (anti-menggantung, chroma, audio)
- **Tombol Batal tidak lagi membuat render menggantung.** Worker render dihentikan tetapi promise penantian di jendela utama tidak pernah selesai, sehingga status "merender" tersangkut dan tombol tidak kembali normal. Kini Batal langsung menyelesaikan proses, file setengah jadi dibuang, dan worker juga berhenti sendiri di tengah loop frame.
- **Encoder error tidak lagi membuat render macet di tengah jalan.** Saat antrean encoder penuh, render menunggu antrean turun; kalau encoder error di saat itu, penantian tidak pernah dibangunkan. Kini penantian dibangunkan dan pesan error asli encoder ditampilkan.
- **Error audio tidak lagi ditelan.** Dulu bila encode audio gagal, video tetap selesai tanpa suara atau file tidak tertutup rapi. Kini render berhenti segera (tidak menunggu sampai frame terakhir) dengan pesan "Gagal meng-encode audio".
- **Chroma key warna biru / merah / hitam salah terbaca.** Komponen hijau bernilai 0 dibaca sebagai 255 (mis. #0000ff menjadi cyan). Kini warna dibaca benar, termasuk format #rgb.
- **Analisis audio tidak lagi membekukan jendela** pada lagu panjang; progres kini bergerak.
- **Penulisan file hasil render** menulis ulang sampai seluruh potongan tuntas (writeSync boleh menulis sebagian).
- Kanvas render tidak lagi memakai mode `desynchronized` (tidak berguna untuk render offline dan bisa membuat frame sobek di sebagian GPU).
- Catatan: nomor 1.19.7 dan 1.19.8 dilewati; versi ini melanjutkan langsung dari 1.19.6.

# poncomodslagu v1.19.6

## v1.19.6 — Overlay video di render = setelan
- **Tanpa backdrop, setelan overlay lama tidak lagi ikut render.** Panel Overlay hanya aktif bila backdrop gambar hidup; dulu chroma key / mirror / kecepatan / blend / opacity yang tersisa di penyimpanan tetap dipakai render walau tidak terlihat di UI.
- **Chroma key: Toleransi & Kehalusan kini sesuai persen yang diset.** Dulu jarak warna dibagi 255 (bukan 255·√3), jadi Toleransi 30% hanya bekerja ±17%. Diuji: warna berjarak 101 dari kunci → tidak terhapus di 20%, terhapus di 30%.
- **Bagi 2×2 untuk video non-16:9**: urutan potong disamakan dengan preview (cover ke 16:9 dulu, baru dibagi 4).
- Diuji di Chromium memakai fungsi gambar overlay asli: posisi/ukuran kotak, opacity 50% → 128, blend Screen, mirror langsung & bolak-balik, chroma, dan crop cell semuanya sesuai.

# poncomodslagu v1.19.5

## v1.19.5 — Particles (bintik) di hasil render = setelan & preview
- **Area diabaikan di render → diperbaiki.** Slider *Area* kini memotong particles ke kotak layer, sama seperti preview (dulu bintik tersebar di seluruh frame).
- **Kecepatan setengah di render → diperbaiki.** Mesin particles bergerak 60 langkah/detik, tetapi video 30 fps hanya memanggilnya 1× per frame. Kini render menjalankan langkah sesuai 60/fps, jadi kecepatan = preview. Preview juga tidak lagi tergantung refresh rate monitor.
- **Ukuran titik** di preview dihitung di resolusi render (720p) lalu diperkecil, jadi ukuran relatif sama dengan hasil akhir.
- **Slider Kecepatan / Warna** kini langsung berlaku (dulu hanya saat partikel dibuat ulang).
- **Opasitas** kini linear (dulu terhitung 2× sehingga hasil lebih pucat dari setelan).
- **Preset Ponco** (Fire, Snow, Lightning, dst.) tidak lagi tertimpa nilai default; ukuran, kecepatan, dan warna mengikuti setelan.
- **Pelangi** memakai jam video, bukan jam sistem, sehingga warnanya sama walau render lebih cepat dari real-time.
- Diuji di Chromium: Area memotong 100%, rasio kecepatan 2,00×, opasitas 0,5 → alpha 128/255, tanpa error di 14 preset.

# poncomodslagu v1.19.4

## v1.19.4 — Spectrum benar-benar tampil di video + hasil render = setingan
- **Spectrum tidak terlihat di hasil video → diperbaiki (akar masalah sebenarnya).** Di mode **Bagi 2×2**, preview menampilkan 1 cell penuh, jadi posisi/ukuran semua layer efek (Spectrum, Particles, Teks) adalah koordinat *per-cell*. `entry.ts` keliru mengubahnya seolah koordinat seluruh grid 2×2 (`FX.REGIONS[cell]`): layer default Spectrum (y = 0,82) jatuh di y = 1,64 pada Cell 1/2 (di luar layar), di Cell 3/4 bergeser ke tepi, ukurannya 2× lebih besar, dan Teks/Particles ikut meleset. Kini render memakai koordinat yang sama dengan preview (`FX.FULL`) untuk semua cell dan mode Susun 4 video. Diuji dengan menjalankan worker render asli di Chromium: spectrum, teks, particles, dan crawling tampil di posisi & ukuran yang diset.
- **Mirror otomatis backdrop sekarang ikut ke render** (Mati / Bolak-balik tiap N detik / Dibalik setelah N menit / Langsung dibalik). Dulu hanya terlihat di preview. Hanya latar yang dibalik; overlay video, teks, spectrum, particles tidak.
- **Gerak backdrop "Melayang"** kini memakai gerak *wobble* (sebelumnya jatuh ke Acak).
- **Encoder**: pengecekan dukungan codec memakai mode yang sama dengan encoder sebenarnya (software + CBR/VBR sesuai pengaturan), sehingga profil H.264 yang dipilih pasti bisa dipakai pada resolusi/bitrate yang diset.
- Layer Spectrum/Particles baru kini langsung memakai preset pertama yang valid (bukan id lama `neon-bars` / `snow`).

# poncomodslagu v1.19.3

## v1.19.3 — Teks tanpa batas, warna bebas, potong durasi lagu
- **Teks tanpa batas panjang** (dulu 140 karakter) — cocok untuk Crawling Text. Teks yang terlalu lebar untuk cache kanvas (>8000 px) digambar langsung per frame (diuji ±6000 karakter).
- **Warna bebas**: di samping swatch ada **Pilih warna…** (color picker + kode HEX) untuk Teks, Spectrum, dan Particles.
- **Potong durasi per lagu**: di Playlist tiap lagu punya kolom **Durasi** — ketik `5` (menit), `5,5`, atau `5:30`; kosong / sama dengan durasi asli = lagu penuh. Total playlist dan tombol Render ikut berubah; hasil render hanya sepanjang durasi itu (audio dipotong, judul otomatis & efek mengikuti).

# poncomodslagu v1.19.2

## v1.19.2 — Overlay video di render = sama dengan preview
- **Ukuran bebas**: preview memakai kotak `scale × scale` dari frame (video di-cover, tidak gepeng); render lama memakai rasio asli video sehingga tinggi/bentuknya berbeda. Kini render memakai kotak yang sama persis (video dipotong cover).
- **Mode Susun 4 video + overlay bebas**: dulu render mengabaikan posisi/ukuran/geser dan selalu memenuhi layar; kini seluruh susunan 4 video masuk ke kotak overlay seperti di preview. Blend mode juga dipakai (dulu dipaksa Normal).
- **Chroma key + Bagi 2×2**: dulu seluruh grid 2×2 ikut tergambar (crop diabaikan); kini hanya bagian cell yang dipilih.
- Masih beda dengan preview (memang hanya terlihat di render): mirror terjadwal (setelah N menit / bolak-balik) dan chroma key. Pada Susun 4 video, mirror membalik isi tiap video, bukan urutan posisinya.

# poncomodslagu v1.19.1

## v1.19.1 — Spectrum hidup saat render + Crawling Text (Running Text)
- **Spectrum tidak ikut kerender → diperbaiki.** Penyebab: `analyzer.ts` bukan FFT sungguhan (isi 128 bin hanya sampel waveform × jendela Hann), sehingga bar kiri ≈ 0 dan tidak mengikuti musik — preview kotak tampak normal karena memakai data palsu. Kini analyzer memakai **FFT radix-2 2048 titik**, 128 pita berskala log (64 bin pertama = 35 Hz–8 kHz, sisanya sampai 20 kHz), kompensasi treble, normalisasi otomatis per lagu (puncak keras = tinggi penuh), penghalusan naik-cepat/turun-pelan. Deteksi beat memakai energi bass (35–200 Hz) dari FFT yang sama.
- **Crawling Text (Running Text)**: layer Teks → animasi **Crawling (Running Text)**. Teks berjalan ke kiri tanpa putus; muncul panel dengan slider **Kecepatan (20–1000 px/s, default 160)** dan **Jarak Antar Teks (0–800 px, default 120)** (satuan px pada skala 1080p). Preview di kotak ikut berjalan dengan rumus yang sama dengan render (diuji: geser 18 px/0,1 dtk pada 720p untuk 270 px/s). Teks crawling melintang selebar frame, jadi di mode Bagi 2×2 ia muncul di semua cell pada barisnya.

# poncomodslagu v1.18.0 (Turbo)

## v1.19.0 — Mesin render = mesin poncomod v4.3.73
Sistem render diganti total: bukan lagi filtergraph ffmpeg, melainkan **mesin render poncomod** (OffscreenCanvas + WebCodecs H.264 + Mediabunny MP4 + AAC di Web Worker).
- **Alur** (sama dengan poncomod): decode lagu → FFT + beat map di jendela utama → data dikirim ke worker (zero-copy) → worker menggambar tiap frame (backdrop → overlay video → teks → particles → spectrum) → `VideoEncoder` → MP4 → disimpan ke disk per potongan 4 MB lewat IPC (`out:open/chunk/close`).
- **Efek = efek poncomod**: 254 spectrum dan 145 particles (termasuk 3D, EDM, Reggae, Jazz, Pro 2D, Unik). Preview efek di kotak kini memakai renderer yang sama dengan hasil akhir (bukan perkiraan lagi).
- **Fitur slagu tetap**: bagi 2×2 (tiap bagian = crop dari video sumber), susun 4 video, backdrop gambar bergulir (transisi, gerak, kecerahan, zoom potong tepi), overlay video (blend, opacity, chroma key, kecepatan, posisi/ukuran bebas, mirror langsung/setelah N menit/bolak-balik), layer teks (judul lagu otomatis), banyak layer particles/spectrum per bagian, urutan lagu diacak per video.
- **Kode baru**: `src/render/` — `worker.ts` (dari `render.worker.ts` poncomod; watermark/lisensi/lirik/tracklist dibuang; ditambah crop, mirror, kecepatan overlay, banyak layer particles), `entry.ts` (adapter slagu → konfigurasi proyek poncomod + preview), `features/` (spectrum, particles, teks poncomod), `presets.js` (daftar preset).
- **Build**: `npm install` lalu `npm start` (otomatis menjalankan `npm run build:render` → esbuild membuat `src/render/worker.bundle.js` dan `exporter.bundle.js`). Dependensi baru: `mediabunny`, `@mediabunny/aac-encoder`, `esbuild`.
- **Dihapus dari UI** (khusus ffmpeg): Mesin GPU, Beban Adem/Cepat/Brutal, Turbo, Loop, Berurutan. Kode ffmpeg lama masih ada di `main.js`/`videogrid.js` tetapi tidak dipakai lagi.
- **Catatan perbedaan**: karena efek kini digambar di canvas, tampilan spectrum/particles mengikuti poncomod (bukan preset ffmpeg lama; layer lama dengan id preset lama otomatis jatuh ke preset pertama). Mirror otomatis backdrop (hflip) belum dibawa ke worker. Tombol "Preview hasil asli" (6 dtk, ffmpeg) disembunyikan karena preview di kotak sudah memakai renderer yang sama dengan hasil akhir.

## v1.18.3 — Turbo efek kembali sebagai opsi terpisah
Kotak **Turbo** (default hidup): spectrum + particles dihitung di ½ resolusi & 15 fps, video/backdrop/overlay tetap penuh. Kotak **Loop** terpisah: loop particles berkualitas penuh. Matikan Turbo untuk kualitas efek penuh. Uji 2 core 720p spectrum+3 particles: 0,33× → 1,89× (±5,7×).

## v1.18.2 — Loop particles dengan kualitas SAMA
Turbo lama (setengah resolusi, 15 fps) tetap mati. Gantinya kotak **Loop**: tiap layer particles dihitung sekali dengan kualitas layer yang persis sama dengan render langsung (frame identik, PSNR 58 dB), lalu diulang tiap 16 dtk. Layer yang sama di beberapa bagian dirender sekali. Aktif untuk lagu ≥ 90 dtk, default hidup, bisa dimatikan. Uji 2 core, 720p, spectrum + 3 particles: 0,33× → 1,08× (bagian utama), ±0,76× termasuk persiapan loop pada lagu 100 dtk; makin panjang lagu makin untung.

## v1.18.1 — Kualitas render tidak pernah diturunkan
Render di mode Adem/Cepat/Brutal kini memakai filtergraph IDENTIK: backdrop, overlay, spectrum (FFT penuh), particles (kualitas per layer, tanpa Hemat paksa), teks. Turbo efek dinonaktifkan (setengah resolusi, 15 fps, loop). Brutal tetap memakai semua core, prioritas tinggi, dan render paralel/berurutan; preset encoder sama dengan Cepat. File sementara backdrop kembali crf 17.

## v1.18.0 — ⚡ Turbo efek + render Berurutan (dinonaktifkan di v1.18.1)
Video Grid → kotak **Beban** punya dua opsi baru:
- **⚡ Turbo efek** (khusus pengguna yang efeknya banyak): (1) tiap layer **Particles dirender SEKALI sebagai loop 16 detik** (ujung di-crossfade, sambungan mulus) lalu di-loop sepanjang lagu, dan layer yang sama di 4 bagian grid hanya dirender sekali; (2) **spectrum + particles digabung dan dihitung di ½ resolusi & 15 fps**, lalu diperbesar sekali dan di-blend langsung di YUV (tanpa konversi RGB 720p/1080p penuh). Video/backdrop tetap 30 fps tajam. Aktif untuk lagu ≥ 90 detik.
  - Ukur di sandbox 2 core, 720p, mode Brutal, 40 dtk: 1 spectrum + 5 particles **0,44× → 2,54× realtime (±5,8× lebih cepat)**; 1 spectrum + 3 particles **0,64× → 3,1× (±4,9×)**. Makin banyak layer particles, makin besar pengaliknya (biaya particles ≈ 0); loop dirender sekali di awal (±5–6 detik CPU per layer) sehingga makin panjang lagunya makin menguntungkan.
  - Batas bawah: encode+scale dasar ±6,6× realtime pada 2 core; di PC multi-core/GPU angkanya lebih tinggi.
- **Berurutan (1 per 1)**: di Brutal, video 1 selesai dulu, lalu 2, 3, 4 (semua core untuk 1 video), bukan 4 sekaligus.



Aplikasi desktop (Electron) untuk membuat lagu dengan Kie.ai Music API. Tema hitam-emas, layout 3 panel
(Komposer · Library · Detail) dengan pemutar di bawah.

## v1.17.6 — Render lebih cepat lagi (spectrum berwarna) + penanda efek berat
Hasil pengecekan ulang dengan render ffmpeg sungguhan (pengukuran 1 core, bandingkan rasionya):
- **Spectrum berwarna 2,4–3,7× lebih cepat**: Rainbow Bars, Fire Bars, Stack LED, Reflection Bars, Curtain Lights, Ridge Lines, Synth Sun, Side Meters. Sebelumnya warna gradasinya dihitung dengan `geq` di SETIAP frame pada resolusi penuh; padahal gradasi itu statis. Sekarang dihitung sekali lalu dikalikan ke bar (hasil identik piksel demi piksel, selisih rata-rata ≤ 0,02 dari 255).
- Skenario 1080p, mode Brutal: **Rainbow Bars + Salju 0,14× → 0,43× realtime (3,1× lebih cepat)**; Neon Bars + Salju 0,32× → 0,43× (1,35×). Gabungan dengan perbaikan v1.17.5 (particles).
- **Penanda ⚡berat** di daftar efek untuk yang paling mahal di CPU: particles Kembang Api, Laser Konser, Hyperspace/Warp, Kupu-kupu, Lentera, Serpihan Salju, Daun; spectrum Bass Pulse Ring, Bass Orb, Dot Ring (±2–3× lebih berat dari efek biasa). Tetap bisa dipakai; render saja lebih lama.
- File sementara backdrop ±30% lebih kecil (crf 17 → 20; hasil akhir di-encode ulang jadi tidak terlihat).
- Perhitungan: biaya render terbesar tetap di (1) jumlah layer particles, (2) resolusi 1080p (konversi warna + blend layar penuh dikerjakan tiap frame di semua layer efek), (3) video sumber beresolusi sangat besar (4K) yang di-decode ulang oleh tiap bagian grid.

## v1.17.5 — Render lebih cepat (particles jauh lebih ringan)
Diukur dengan render ffmpeg sungguhan: penyebab render lambat (termasuk mode Brutal) ternyata **efek Particles**, bukan encoder. Perhitungan posisi partikel (`geq`) memakan ±0,7–1,8 detik CPU untuk tiap 1 detik video, jauh di atas spectrum (±0,3) atau backdrop + overlay (±0,1).
- **Post-proses particles di resolusi rendah**: warna, glow, dan perkalian energi lagu kini dikerjakan di resolusi internal particles (240–480 px), baru diperbesar ke ukuran penuh di akhir. Sebelumnya semua itu dikerjakan di 1280×720 / 1920×1080 pada 30 fps. Selisih tampilan lama vs baru ±0,5 dari 255 (tidak terlihat); kecerahan sama. Particles **tetap mengikuti dentuman lagu**.
- **Mode Brutal: particles otomatis kualitas Hemat** (240 px · 15 fps internal, geq ±2,4× lebih ringan). Mode Adem/Cepat tetap memakai kualitas yang kamu pilih per layer. Catatan: "Preview hasil asli" memakai mode Cepat, jadi particles di preview bisa sedikit lebih halus daripada hasil Brutal.
- Langkah `crop` / `pad` pada layer efek dilewati bila tidak diperlukan (layer yang memenuhi layar).
- Hasil uji (1 core, 720p, relatif): overlay + spectrum + Salju di Brutal **0,59× → 0,95× realtime** (1,6× lebih cepat); ditambah Bokeh **0,33× → 0,68×** (2×). Di PC multi-core angkanya jauh lebih tinggi karena filter dijalankan paralel.
- Yang masih berat secara alami: jumlah layer particles (tiap layer = 1 perhitungan geq sendiri) dan jenis tertentu seperti **Kembang Api** (±2,5× lebih berat dari Salju). Untuk render panjang, pakai 1–2 layer particles.

## v1.17.4 — Mirror otomatis untuk backdrop
- **Mirror otomatis backdrop** (kotak Backdrop → *Mirror otomatis backdrop*): seluruh latar gambar dibalik kiri ↔ kanan supaya tidak terasa berulang pada lagu panjang. Pilihan: **Mati** · **Otomatis bolak-balik** (ganti arah tiap 5–300 detik, default 30) · **Dibalik setelah N menit** (1–60) · **Langsung dibalik**. Hanya backdrop yang dibalik; video overlay, spectrum, particles, dan teks tidak ikut terbalik (overlay punya mirror sendiri). Preview di kotak ikut membalik; render memakai filter `hflip` yang sama.
- Sudah ada sejak v1.17.3 dan diuji ulang lewat render ffmpeg sungguhan: **spectrum + particles mengikuti suara lagu** (particles redup saat hening, terang saat keras), **Kecepatan gerak overlay** (50% = slow motion setengah kecepatan), dan **Zoom potong tepi backdrop** (default 3%, garis/tulisan di pinggir gambar hilang; naikkan sampai 15% bila masih terlihat).

## v1.17.3 — Particles ikut lagu, overlay bisa diperlambat, zoom potong tepi backdrop
- **Spectrum + particles mengikuti suara lagu**: Spectrum memang selalu mengikuti audio. Particles kini **Ikut lagu = hidup secara default** (terang-redup mengikuti dentuman musik, ada slider Sensitif). Particles lama di pengaturanmu otomatis dihidupkan sekali; masih bisa dimatikan lewat centang per layer.
- **Kecepatan gerak overlay (10–100%)**: slider baru **Kecepatan gerak** di kotak Overlay untuk memperlambat video overlay (50% = slow motion setengah kecepatan). Berlaku di mode Bagi 2×2 maupun Susun 4 video; preview di kotak ikut melambat. Audio tidak terpengaruh.
- **Zoom potong tepi backdrop (0–15%, default 3%)**: slider baru **Zoom potong tepi** memperbesar gambar sedikit ke tengah sehingga garis pemisah / tulisan kecil di pinggir gambar (sisa pecahan 2×2) terpotong. Berlaku untuk semua skala gambar & gerak, dan terlihat di preview maupun render. Atur ke 0% untuk mematikan.

## v1.17.2 — Overlay bisa digeser & dibesarkan langsung di preview, tombol pecah backdrop 2×2
- **Overlay digeser sesuka hati**: di kotak preview (Efek Visual) muncul **bingkai emas** untuk video overlay. **Seret bingkai** = geser posisi · **tarik salah satu sudut** = ubah ukuran (sudut seberangnya tetap diam) · **scroll mouse** di atas bingkai = zoom in/out · **klik 2×** = kembali layar penuh · **Alt** saat menyeret = matikan snap. Menyeret saat masih "Layar penuh" otomatis pindah ke mode bebas. Slider Posisi X/Y/Ukuran ikut bergerak dan tetap bisa dipakai.
- **Ukuran overlay 15–200%** (sebelumnya maks 100%); overlay boleh sebagian keluar layar. Render ffmpeg diperbaiki agar blend mode (Screen/Multiply/dll) juga mengikuti posisi bebas ini persis seperti preview.
- **Backdrop 2×2 → 4 gambar**: tombol baru **✂ Pecah yang sudah ada** memecah gambar 2×2 yang sudah terlanjur ada di daftar backdrop (mis. ditambahkan sebelum centang "Pecah otomatis" aktif) tanpa perlu hapus & upload ulang. Jumlah gambar yang belum dipecah ditampilkan di samping hitungan gambar. Gambar baru lewat "+ Tambah gambar" tetap dipecah otomatis bila centang menyala.

## v1.17.1 — Pecah backdrop 2×2 otomatis, input video di Overlay, tombol panah efek
- **Backdrop pecah 2×2 otomatis**: centang "Pecah otomatis gambar 2×2 jadi 4 gambar" (default hidup), lalu "+ Tambah gambar". Tiap gambar referensi dipecah jadi 4 gambar terpisah (kiri atas → kanan atas → kiri bawah → kanan bawah), mis. **20 referensi → 80 gambar**. Hasil pecahan disimpan di cache (`%APPDATA%\kampunglaguponco\backdrop-split`), jadi gambar yang sama tidak dipecah ulang. Batas: 100 referensi (400 gambar). Matikan centang bila gambarmu bukan grid 2×2.
- **Overlay punya input video sendiri**: kotak Overlay kini selalu tampil dan berisi tombol **Masukkan video overlay** (mode Bagi 2×2) atau 4 slot video (mode Susun). Memasukkan video di sini otomatis menghidupkan overlay. Backdrop = gambar, Overlay = video.
- **Tombol keyboard Efek Visual**: **← / →** = efek Spectrum/Particles sebelumnya / berikutnya (**Shift** = lompat 5; tanpa efek terpilih, memakai efek pertama di cell); berfungsi juga saat fokus di dropdown efek. **↑ / ↓** geser vertikal, **Alt + panah** geser posisi (efek Teks cukup ← →), **1–4** pindah cell, plus Ctrl+C/X/V/D/Z/Y, Delete, [ ], Esc seperti sebelumnya.

## v1.17.0 — Konsep Backdrop & Overlay ala poncomod
Susunan layer kini sama seperti poncomod: **Backdrop (latar) → Overlay video → Spectrum / Particles / Teks**. Backdrop selalu di paling bawah, video sumber (hasil bagi 2×2 atau susunan 4 video) menjadi **overlay** di atasnya, bukan lagi mode "Ganti video / Campur dengan video".

**Backdrop · latar gambar** (Video Grid)
- **Gerak gambar** (Motion Effect): Acak tiap gambar, Ken Burns, Zoom masuk/keluar, Geser kiri/kanan/atas/bawah, Melayang, atau Diam — plus slider **Intensitas gerak**. Dirender dengan ffmpeg `zoompan`; salinan penutup siklus dibuat diam sehingga loop tetap menyambung mulus.
- **Skala gambar**: Cover (crop tengah) · Contain (seluruh gambar, tepi hitam) · Stretch.
- **Kecerahan** 30–180% dan **Durasi transisi** 0,3–4 detik (sebelumnya tetap 1 detik). Transisi bertambah: Geser ke kanan.
- Pilihan lama (jumlah gambar maks 100, lama tiap gambar, 11 transisi + acak + potong, urutan acak tiap render) tidak berubah.

**Overlay · video di atas backdrop** (kotak baru, muncul setelah backdrop aktif)
- Toggle **overlay**: mati = hanya backdrop yang jadi video (video sumber tidak wajib, sama seperti mode "Ganti video" lama).
- **Blend mode**: Normal · Screen (sembunyikan hitam) · Lighten · Multiply (sembunyikan putih) · Overlay · Color Dodge, plus **Opacity**.
- **Chroma key** (green screen): pilih warna, toleransi, kehalusan tepi. Saat aktif, blend dikunci Normal karena chroma memakai transparansi.
- **Layar penuh** atau **posisi X/Y + ukuran** bebas (area di luar video tidak mengubah backdrop, juga pada blend mode).
- **Mirror**: Langsung dibalik · Dibalik setelah N menit · Bolak-balik tiap N detik (hanya video overlay yang dibalik; teks/spectrum tidak).
- Preview di kotak memperlihatkan blend, opacity, ukuran/posisi, dan mirror "langsung" (blend CSS = blend ffmpeg). Chroma key dan mirror terjadwal hanya terlihat di render — pakai **Preview hasil asli**.

**Migrasi otomatis** dari v1.16: "Ganti video" → overlay mati · "Campur dengan video" → overlay hidup dengan opacity video = 1 − kekuatan backdrop lama. Catatan: di v1.16 render ffmpeg memakai nilai itu sebagai kekuatan *video* (kebalikan dari label & preview-nya); v1.17 menyamakan keduanya.

Kode baru: `src/overlay.js` (daftar blend/mirror, validasi, filter ffmpeg); backdrop di `src/backdrop.js`; penyusunan perintah di `src/videogrid.js`.

## v1.16.0 — Backdrop gambar rolling + dropdown efek
- **Backdrop gambar (rolling)** di Video Grid: pilih banyak gambar sekaligus (maks 100, mis. 20), gambar bergulir otomatis sebagai latar dan diulang sepanjang lagu. Putaran terakhir menyambung mulus ke gambar pertama.
  - Pengaturan: lama tiap gambar (3–60 detik), 11 transisi (Fade, Fade hitam, Dissolve, Geser, Sapu, Lingkaran, Zoom, Piksel, Radial, Acak, atau Potong langsung), urutan sesuai/acak tiap render.
  - **Ganti video**: hanya gambar yang jadi latar (video sumber tidak wajib). **Campur dengan video**: video sumber ditumpuk dengan gambar, kekuatan backdrop bisa diatur.
  - Bekerja di mode Bagi 2×2 maupun Susun 4 video, dan ikut dalam "Preview hasil asli". Spectrum/particles/teks tetap tampil di atasnya.
  - Gambar di-crop tengah agar pas 16:9 (jpg, png, webp, bmp, tif, gif). Semua video yang dirender dalam satu proses memakai backdrop yang sama. Preview animasi di kotak hanya perkiraan (crossfade); transisi asli dirender ffmpeg.
- **Pilihan Spectrum & Particles kini dropdown** (dikelompokkan per kategori) dengan tombol ◀ ▶ untuk menjelajah cepat, jadi 65 spectrum dan 38 particles mudah dipilih.

## v1.15.0 — 20 Spectrum + 20 Particles tren baru
Total kini **65 spectrum** dan **38 particles**. Semua efek baru unik (tidak ada bentuk/gerak yang sama) dan sudah diuji render ffmpeg sungguhan.

**Spectrum baru (2D & 3D):** Retro CRT Scope · Chromatic Glitch Bars · Sonar Ripple · Heart Pulse · Star Burst · Halftone Pulse · Vinyl Record · Radar Sweep · Curtain Lights · Gravity Ghost Bars · Ridge Lines (Unknown Pleasures) · Liquid Blob · Mandala Pulse · Synthwave Sun · Horizontal Meters · 3D DNA Helix · 3D Wireframe Globe · 3D Warp Squares · Siri Wave · Dot Grid Equalizer.

**Particles baru:** Nada Musik ♪ · Konfeti Pesta · Bintang Emas Jatuh · Kristal Salju · Daun Gugur · Berlian Berputar · Lampion Langit · Segitiga Neon · Heksagon Neon · Bulan Sabit · Piksel 8-bit · Kupu-kupu · Balon Terbang · Kembang Api · 3D Warp Speed · 3D Grid Synthwave · Lava Lamp · Sinar Surya · Galaksi Spiral · Laser Konser.

Catatan teknis: efek pulse baru dihitung dengan `geq` (bukan `blend`) karena `blend` berbagi state ekspresi antar thread sehingga hasilnya acak. Efek 3D/medan (Warp, Grid, Galaksi, Laser) lebih berat di CPU: pakai kualitas Hemat/Normal bila render lambat.

## v1.14.0 — Render Brutal
Video Grid → **Beban** sekarang punya 3 pilihan: Adem ★ · Cepat · **Brutal 🔥**.
- **Brutal** = semua core CPU, prioritas proses tinggi, preset encoder tercepat (x264 ultrafast / NVENC p1 / AMF speed / QSV tanpa lookahead), tanpa B-frame, scaling bilinear, FFT spectrum diringankan (win 2048), tanpa jeda antar video.
- **Beberapa video dirender bersamaan** (hanya Brutal): GPU maks 3 sekaligus, CPU setengah jumlah core (maks 4). Progress digabung jadi satu bar.
- Kalau satu video gagal, semua proses dihentikan dan file setengah jadi dibuang; yang sudah selesai tetap.
- Trade-off: PC lebih panas/berat, file sedikit lebih besar. Adem & Cepat tidak berubah.

- **Lagu sendiri di Video Grid**: tombol "Masukkan lagu sendiri dari komputer / device" (semua format audio yang dikenali ffmpeg: mp3, wav, m4a, flac, ogg, opus, aac, wma, amr, aiff, dll.; pilih "Semua file" di dialog untuk format lain) langsung masuk playlist, bisa dicampur dengan lagu hasil Kie.ai.

- **Preview hasil asli** (Video Grid → Efek Visual): tombol render 6 detik memakai filtergraph yang sama persis dengan render akhir, jadi posisi, ukuran, warna, dan audio sama 100%. Preview animasi di kotak hanya perkiraan.

## v1.13.4–1.13.5
- **Semua format audio bisa dimasukkan** lewat "Masukkan lagu sendiri dari komputer / device": tidak lagi dibatasi ekstensi. File dicek isinya lewat ffmpeg (mp3, wav, m4a, flac, ogg, opus, wma, amr, aiff, mka, 3gp, bahkan audio dari video). Dialog punya filter "Semua file". File yang bukan audio dilewati dengan pesan.

## Perubahan v1.13.1–1.13.3
- **Pilih bagian yang dirender**: tombol **1 · 2 · 3 · 4 · Semua** (bisa pilih lebih dari satu, mis. hanya 2 dan 3). Nama file hasil memuat nomor bagian.
- **Urutan lagu diacak tiap video** (default). Setiap kali tombol Render ditekan, playlist diacak ulang, dan tiap bagian mendapat urutan berbeda (selama jumlah lagu cukup untuk membuat urutan berbeda). Pilih "Sesuai playlist" untuk mematikan.
- **Efek Hati**: bentuk hati sebelumnya rusak (mirip telinga) dan hanya muncul 1–2 buah; kini bentuknya benar dan jumlahnya wajar. Bokeh juga ditambah.
- **Spectrum ring** (Circle Ring, Ring Line, Wave Ring, Dot/Inner/Double/Flower Ring, Tilt Ring): ring tidak lagi terpotong kotak layer; batang tampil ke dalam dan ke luar.
- **Anti-macet 99% (v1.13.3)**: kalau ffmpeg sudah sampai ujung durasi tapi tidak menutup file (sering terjadi pada encoder GPU), aplikasi menunggu 25 detik, lalu mengirim perintah berhenti rapi; bila tetap menggantung, render otomatis diulang dengan CPU. Render tanpa kemajuan 4 menit juga dihentikan dengan pesan error, tidak menggantung selamanya.
- **Progress render** kini menampilkan kecepatan (x real-time) dan perkiraan sisa waktu; di 99% tertulis "menyelesaikan file…". Efek particles dihitung CPU sehingga berat: pakai mode Cepat & kualitas Hemat untuk mempercepat.
- Preview animasi di kotak kini memakai jumlah & ukuran partikel yang sama dengan render. Tetap perkiraan: bentuk spectrum asli mengikuti audio, jadi gunakan **Preview hasil asli** untuk hasil pasti.

## Fitur
- **Generate tanpa menunggu**: klik lagi kapan saja, semua task jalan paralel di latar belakang
- **90+ style viral** per kategori (Viral, Jazz, Reggae, Pop, Hip-hop & R&B, EDM, Rock, Nusantara, Religi & Chill)
- **Kredit transparan**: Kie.ai menagih **12 kredit per task**, dan 1 task menghasilkan **2 versi** lagu (A & B). Kedua versi kini disimpan ke Library (versi lama membuang versi B).
  - Satu lirik → 2 versi (A & B) = **12 kredit** per klik
- **Cover Lagu Saya**: upload lagu/backsound sendiri (maks 8 menit), tulis lirik baru → AI membuat ulang dengan melodi & aransemen yang sama. Upload ke Kie.ai gratis, file aktif 24 jam.
- **Video Grid** (sidebar kiri): pilih lagu dari Library → playlist (bisa diurutkan / diacak). **Bagi 1 video jadi 2×2**: upload 1 video 16:9 biasa, otomatis dibagi grid 2×2; pilih berapa bagian yang dirender (1–4, urut kiri atas → kanan atas → kiri bawah → kanan bawah), tiap bagian jadi 1 video 16:9 yang di-loop sepanjang total lagu. Ada juga mode **Susun 4 video jadi 1 grid**. Render memakai ffmpeg (`ffmpeg-static`, ikut di MSI): **Target CBR** 720·2500·30 / 1080·6500·30, interval keyframe 1–4 detik, nama & folder simpan, audio AAC 160k (bisa dimatikan), **GPU** otomatis (NVIDIA NVENC / AMD AMF / Intel QSV, fallback CPU) dan mode **Adem** (prioritas rendah, thread dibatasi, jeda antar video) supaya PC tidak panas.
- **Efek Visual** (v1.11.0, halaman Video Grid): **tiap cell 2×2 punya efek sendiri** (tab Cell 1–4, ada tombol salin ke semua cell). Tambahkan **Spectrum** (65 preset, termasuk 3D Wall, 3D Synthwave Terrain, Vortex Tunnel, Rainbow/Fire Bars, Reflection Bars, Double/Flower/Dot Ring, Tri-Band Wave, Kaleidoscope, dll; lama: Neon Bars, Mirror Bars, LED Equalizer, Circle/Ring Line/Wave Ring, 3D Floor, 3D Tunnel, Bass Pulse Ring, Bass Orb, Wave, Piano/Waterfall CQT, Magma/Rainbow/Nebula Spectrogram, Lissajous, Histogram, VU Meter, dll), **Particles** (38 preset: Salju, Badai Salju, Kunang-kunang, Debu Emas, Hujan, Hujan Meteor, Hujan Digital, Bokeh, Bintang, Glitter, Bara Api, Sakura, Gelembung, Hati, Aurora, Kabut, dll) dan **Teks** (8 font, gaya polos/neon/outline/kotak/3D, animasi fade/berdenyut/memantul, atau judul lagu otomatis). Semua bisa diseret di preview, diubah ukuran, warna, opasitas. Spectrum selalu mengikuti audio (ada sensitivitas); particles & teks punya opsi **Ikut lagu** (berdenyut mengikuti musik) atau jalan sendiri. Efek dihitung CPU, jadi render lebih lama (particles paling berat; kualitas Hemat/Normal/Halus).
- **Popup promo**: saat aplikasi dibuka muncul 1x di tengah layar (gambar iklan + tautan Demo). Menekan **✕ / Tutup** membuka Shopee di browser bawaan. Ada kontak WhatsApp +62 822-4466-9955.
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
2. `git tag v1.17.3 && git push origin v1.17.3` — atau jalankan manual dari tab **Actions** → **Build Windows MSI**.
3. Download artifact `.msi` setelah selesai.

## Catatan
- API key tidak pernah ikut ke GitHub; disimpan terenkripsi di folder data aplikasi.
- Key lama dari v1.1/v1.2 otomatis dimigrasi menjadi API #1.
- Installer belum di-code-sign, jadi Windows SmartScreen mungkin menampilkan peringatan.
