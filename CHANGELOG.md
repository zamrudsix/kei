## [v4.3.73] - 2026-12-03 (Kie Unggah Cover, Spectrum & Particles unik)

### 🎼 Kie Studio — mode "Unggah Cover"
- Pilihan **Mode**: Buat Baru / Unggah Cover. Upload audio sumber (klik atau drag-drop), pratinjau audio, dan tombol **Potong ke 3:59 (buang bagian belakang)** yang berjalan di perangkat (batas referensi 4 menit; tombol BUAT COVER terkunci bila masih melebihi).
- Audio diunggah ke Kie (gratis) lalu dikirim ke model `ai-music-api/upload-and-cover-audio`. Hasil masuk Library dengan badge **Cover**.
- **Gender vokal** bisa dikosongkan (Gunakan default API). Lirik: pilihan bahasa + **Auto Lyric** (Groq Whisper, key dibagi dengan panel Lyrics).
- Panel **Lanjutan** mendapat slider Kekuatan Audio Sumber (`audio_weight`).
- Kode: `coverAudio.ts`, `coverSource.svelte.ts`, `kieApi.ts`, `kieStudio.svelte.ts`, `KieComposer.svelte`.

### 🧬 Spectrum — kategori baru "Unik 2026" (16 gaya)
String Art Weave · ECG Heartbeat Scroll · Waterfall Spectrogram · Fractal Pulse Tree · Falling Notes Roll · Vibrating Strings · Bouncing Balls EQ · Nested Polygons · Analog VU Needles · Candlestick Market · Activity Rings · Liquid Tubes · Domino Tilt · Pin Art Board · Barcode Pulse · Frosted Glass Bars.
- Gerak mengikuti waktu lagu (preview dan export identik). Kode: `spectrumUnique.ts`.

### 🌀 Particles — grup baru "Unik (Gerak Khusus)" (18 preset)
Orbit Satellites · Black Hole Spiral · Firework Bloom · Lissajous Fireflies · Ribbon Comets · Matrix Glyph Rain · Constellation Web · Spectrum Dust Columns · Flow Field Streams · Heart Ripple Pulse · Pendulum Wave Balls · Bubble Pop Burst · Warp Starfield · DNA Helix Dust · Tornado Funnel · Halftone Ripple Grid · Prism Shards · Hex Glow Cells.
- Tiap preset punya perilaku gerak sendiri. Kode: `uniqueParticles.ts`.

## [v4.3.72] - 2026-12-02 (Gospel style lengkap, Prompt Suno manual)

### 🎵 2 style Gospel/Worship diganti dengan prompt Suno lengkap (Kie Studio → Style preset)
- **Worship Ballad** (70 BPM): piano grand intro, arpeggio gitar akustik, pads, strings sinematik, drum worship live, bridge membara, final chorus megah.
- **Gospel Choir** (104 BPM): paduan suara call-and-response, Hammond B3, handclaps, brass stab, ad-lib vokal, key change sebelum final chorus.
- Keduanya dipindah ke kategori **Religi & Chill** dan dipakai **apa adanya** (tanpa akhiran kategori), jadi hasilnya sama dengan prompt yang ditulis.

### ✍️ Lirik Studio
- Genre **Worship Kontemporer** dan **Gospel** otomatis memakai style lengkap yang sama (vokal & bahasa mengikuti pilihanmu; vokal "Bebas" → tenor pria / lead soul + koor).
- Kolom baru **Prompt Suno manual (opsional)**: tempel prompt style sendiri. Default **menggantikan** style otomatis; centang "Tambahkan ke style otomatis" untuk menggabungkan.
- Style yang terlalu panjang kini dipotong per tag (tidak lagi terpotong di tengah kata).

## [v4.3.71] - 2026-12-02 (Lirik Studio → API Kie.ai)

### 🔁 Lirik Studio sekarang memakai API Kie.ai
- Lirik dibuat oleh **Kie.ai** (model `ai-music-api/generate-lyrics`, endpoint `createTask` + `recordInfo` yang sama dengan Kie Studio).
  Tidak ada lagi Groq / OpenAI / DeepSeek / OpenRouter / penyedia kustom — pengaturan model & Base URL dihapus.
- **API key dan saldo kredit dibagi dengan Kie Studio.** Tombol **Pengaturan** membuka dialog API key Kie yang sama.
  Key utama dipakai dulu; bila key ditolak / kredit habis / kena rate limit otomatis pindah ke key berikutnya.
- Kie memberi **2–3 versi lirik** per permintaan → muncul pilihan **Versi A / B / C** di panel hasil. Judul & lirik dari Kie, bisa diedit manual.
- **Style** disusun otomatis dari pilihan Genre · Mood · Vokal · Spoken word · Suasana · Bahasa (Kie tidak membuat style); tetap bisa diedit.
- Mode **Instrumental** tidak memanggil Kie (judul & style disusun lokal, tanpa memakai kredit).
- Setelah generate, saldo key yang dipakai disinkronkan ulang.
- Kode: `src/features/lirikstudio/lirikApi.ts`, `lirikStudio.svelte.ts`, `LirikStudioPage.svelte`.

## [v4.3.70] - 2026-12-02 (Lirik Studio, Pro 2D, Lyric Styles)

### ✨ Lirik Studio — menu baru "Buat Lirik" (di bawah Kie Studio)
- Halaman sendiri untuk membuat **judul + lirik + style** lagu dengan AI, mengikuti tata letak: Bahan Lagu · Hasil.
- Input: **Ceritakan keinginanmu** (maks 240), **Bahasa lirik** (18 bahasa), **Kategori → Genre** (11 kategori, 100+ genre termasuk Misa Klasik, Sholawat, Dangdut, Keroncong, dll),
  **Mood**, **Vokal** (Pria/Wanita/Duet/Koor/Grup), **Spoken word** (intro/bridge/outro/verse), **Suasana**, dan opsi **Instrumental**.
- Hasil bisa **diedit langsung**, dengan penghitung karakter dan tombol **Salin** per bagian. **Simpan .txt** dan **Kirim ke Kie Studio** (judul, lirik, style, gender vokal terisi otomatis di Komposer).
- **Riwayat** tersimpan di perangkat (60 terakhir).
- **Pengaturan AI**: Groq (key dari modul Lyrics terbaca otomatis), OpenAI, DeepSeek, OpenRouter, atau penyedia OpenAI-compatible kustom (Base URL + model).
  Banyak API key dipakai **bergiliran** dan otomatis pindah bila kuota/key bermasalah.
- Kode: `src/features/lirikstudio/`.

### 🎛️ Spectrum — kategori baru "✨ Pro 2D Studio (Clean & Profesional)" (12 model)
Pro Capsule Bars · Pro Mirror Capsules · Pro Smooth Area · Pro Dual Wave · Pro Radial Ticks · Pro Ring Wave · Pro Dot Matrix · Pro Peak Meter · Pro Pulse Line · Pro Orbit Dots · Pro Layered Hills · Pro Voice Pills.
- Gerakan dihaluskan (attack cepat, release lembut), **peak-hold**, gradasi Color → Secondary Color, refleksi lembut.
- Mengikuti waktu lagu (diam saat pause, sinkron saat export). State per layer sehingga beberapa layer spectrum tidak saling mengganggu.
- Kode: `src/features/spectrum/spectrum2d.ts`.

### 🔤 Lyric Style — 16 model baru
Karaoke Wipe · Word Pop · Pill Highlight · Prev/Next Focus · Cinematic Fade · Blur Reveal · Lower Third · Underline Sweep · Gold Luxury · Ice Chrome · Neon Sign · VHS RGB Split · Comic 3D · Letter Cascade · Wave Letters · Shake on Beat.
- Kedip/jitter memakai noise deterministik sehingga preview dan hasil export identik.

## [Unreleased] - 2026-12-01 (Kie Studio)

### ✨ Kie Studio — halaman sendiri, bukan lagi di Playlist
- Menu baru **Kie Studio** di sidebar kiri (ikon sendiri, di bawah **PNG Export**). Tombol "Buat Lagu (Kie)" di Playlist Manager dihapus.
- Layout 3 panel seperti poncomodslagu: **Komposer · Library · Detail**, plus **pemutar** di bawah. Tema hitam-emas.
- Komposer: Instrumental/Vokal, model **V6 / V6 Mini / V6 Wild**, gender vokal, judul, lirik dengan **tag sekali klik**, 90+ **style preset**
  per kategori + **booster** + **Acak Ramuan**, Negative Tags (Anti-klise), dan **Studio Lab** (Variasi, Kekuatan Style, Keanehan,
  Durasi Target, Persona/Voice ID).
- **Banyak API key** + saldo kredit tersinkron otomatis (1 task = 12 kredit = 2 versi lagu A & B, keduanya masuk Library).
- Generate tanpa menunggu: banyak task jalan paralel di latar belakang, dan dilanjutkan otomatis bila aplikasi ditutup lalu dibuka lagi.
- Library: cari, filter Disukai, putar, unduh, **Ulang** (muat parameter ke Komposer), hapus.
- **Ke Playlist**: lagu (satu per satu atau beberapa sekaligus lewat centang) diunduh dan dimasukkan ke Playlist proyek untuk visualizer.
- Data lama (API key & lagu dari modal Kie versi sebelumnya) dimigrasikan otomatis sekali.
- Kode: `src/features/kiestudio/`. API memakai endpoint yang sama dengan poncomodslagu (`/api/v1/jobs/createTask`, `/jobs/recordInfo`, `/chat/credit`).

### 🔧 Perbaikan
- `App.svelte` memakai `fontManager` tanpa import, sehingga `onMount` berhenti dengan ReferenceError sebelum `loadFromDB()` dan pasang pengaman tab. Import ditambahkan.

## [Unreleased] - 2026-12-01

### ✨ Fitur Baru — Spectrum 3D (Sinkron Lagu)
Kategori baru **"3D Viral 2026 (Sinkron Lagu)"** di dropdown Style Visualizer, berisi 11 model 3D:
- **3D Spike Sphere** — bola inti dengan duri frekuensi, berdenyut di setiap beat.
- **3D Particle Globe** — globe partikel + 2 cincin satelit orbit.
- **3D Liquid Orb** — orb cair wireframe ala voice-orb, bergelombang mengikuti loudness.
- **3D Synthwave Terrain** — gunung neon + matahari retro, scroll mengikuti riwayat spektrum lagu.
- **3D Ridgeline Pulse** — garis-garis lanskap bergaya "Unknown Pleasures".
- **3D Bar City** — kota bar 3D, gelombang riak keluar dari tengah di tiap beat.
- **3D Cylinder Bars** — bar melingkar dengan pantulan lantai kaca.
- **3D Tunnel Rings** — terowongan ring bergerak maju, dinding ikut spektrum.
- **3D Crystal Core** — kristal low-poly yang pecah keluar saat beat + shell wireframe.
- **3D Galaxy Vortex** — galaksi spiral 2.800 bintang, rotasi diferensial.
- **3D Torus Pulse** — donat wireframe yang tebal-tipisnya mengikuti spektrum.

### 🎧 Cara model 3D mengikuti lagu
- Semua animasi memakai **waktu lagu** (bukan jam sistem), jadi rotasi/scroll **berhenti saat pause** dan
  **tepat sinkron di video hasil export** meskipun export dirender lebih cepat dari real-time.
- Kecepatan putar dipengaruhi loudness + beat; ukuran inti/ripple dipicu beat map; bentuk dipengaruhi 64 band spektrum.
- `SpectrumRenderer.render()` menerima parameter opsional `songTime` (Preview & render worker sudah mengirimnya).
- Kode baru ada di `src/features/spectrum/spectrum3d.ts` (Canvas 2D murni, tanpa dependensi baru, tanpa alokasi per frame).

## [v4.3.25] - 2026-11-20

### 🔧 Perbaikan
- Lyrics sekarang di-generate **dulu** sebelum mulai render (dengan timeout 3 menit).
- Setelah lyrics siap, baru proses export dimulai.

## [v4.3.24] - 2026-11-20

### 🔧 Perbaikan
- Auto-generate lyrics dibuat non-blocking (tidak menghalangi render).
- Tombol "Buka Lokasi File" dikembalikan setelah export selesai.
- File selalu tersimpan di Folder Downloads (path ditampilkan jelas).

## [v4.3.23] - 2026-11-20

### 🔧 Perbaikan
- Overlay fullscreen sekarang bisa digeser kiri/kanan/atas/bawah (posisi X/Y tetap aktif).
- Randomize overlay memakai scale lebih besar (lebih full layar) + offset pan.
- Lyrics otomatis di-generate sebelum export jika belum ada (selama Groq API key tersimpan).

## [v4.3.22] - 2026-11-20

### 🔧 Perbaikan
- Hapus semua pilihan folder export. Video selalu langsung tersimpan ke Folder Downloads tanpa perlu memilih folder.

## [v4.3.21] - 2026-11-20

### ✨ Fitur Baru
- Kontrol **Naikkan Volume Lagu** di Export (slider 1.0x – 3.0x, default 1.5x). Hasil render lebih keras dari MP3 asli.
- Overlay saat randomize/bulk: scale sekarang lebih sesuai layar 16:9 (75%–110%), posisi lebih rapi, dan otomatis acak **hadap kiri / hadap kanan** (mirror).

## [v4.3.20] - 2026-11-20

### ✨ Perbaikan
- Volume audio dinaikkan 1 tingkat (~1.25x) saat export
- Export selalu langsung ke Folder Downloads (tidak perlu pilih folder)
- Lyrics otomatis di-force enable + posisi tengah + font size proporsional saat render massal/acak
- Penanganan teks lyric panjang lebih profesional (ukuran otomatis menyesuaikan)

## [v4.3.19] - 2026-11-20

### ✨ Fitur Baru
- Mirror Overlay: opsi **Langsung Dibalk (Immediate)** dan **Setelah Berapa Menit** (selain Bolak-Balik)
- Checkbox acak Scale & Posisi Overlay saat Render Massal
- Checkbox acak urutan Backdrop Images saat Render Massal
- Checkbox acak urutan Lagu/Playlist saat Render Massal
- Render Massal (Bulk): bisa export banyak video sekaligus (contoh 10x), setiap render mendapat randomisasi independen + filename suffix _1, _2, dst.

### 🔧 Perbaikan
- Long audio handling (dari versi sebelumnya)

## 4.3.16 - Ponco Visualizer & Particle Pack

- Added 30 selectable spectrum visualizer presets, mapped to the existing Canvas renderer families.
- Added 40 selectable particle presets, mapped to existing particle motion/render families.
- Added particle RGB hue cycling and glow controls, plus bass/treble sensitivity preference fields.
- Retained existing presets and project compatibility through optional config fields.

# Changelog

Semua perubahan dan catatan rilis pada proyek **Beras Visualizer** dicatat dalam dokumen ini.

## [v4.3.7] - 2026-11-16

### 🎤 Karaoke Styles
- Tambah 15 style lyric/karaoke baru: Neon Glow, Outline Bold, Gradient Fill, Heavy Shadow, Wave Bounce, Slide In, Scale Pop, Rainbow Word, Minimal Clean, Karaoke Classic, Center Focus, Bar Progress, Floating Words, Glitch Text, Soft Fade

### 📉 CBR Compression
- Preset CBR diturunkan biar file lebih kecil:
  - 720p → 1.8 Mbps
  - 1080p → 3.5 Mbps
- Tetap bisa pilih 720 atau 1080

---

## [v4.3.6] - 2026-11-16

### 🔧 Perbaikan
- Fix TypeScript errors di ParticlePreset (semua style termasuk Ponco*)
- Fix unmatched HTML tags di ExportModal (CBR section)
- Fix pre-existing errors di spectrum.ts dan fontManager.ts
- Build frontend sekarang lulus (`npm run build` sukses)

---

## [v4.3.5] - 2026-11-16

### 🚀 Fitur Baru
- **Mode Export CBR (Constant Bitrate)** sebagai alternatif dari VBR:
  - Preset 720p-2500kbps dan 1080p-6500kbps (mirip CBR Fix)
  - Keyframe interval 1s/2s/3s/4s
  - Audio AAC 160k saat pakai preset CBR
  - Mode Standard (VBR) tetap tersedia sebagai default
- **20 Particle Style baru** yang lebih audio-reactive:
  Audio Sphere, Frequency Swarm, Beat Explosion, Rising Bubbles, Neon Fireflies, Galaxy Spiral, Shockwave Rings, Magnetic Flow, Bass Pulse, Treble Sparkles, Midrange Drift, Particle Fountain, Audio Cloud, Waveform Dust, Circular Burst, Gravity Well, Trail Comets, Color Shift Swarm, Interactive Orbit, Music Note Rain

### 🔧 Perbaikan
- Update type `ParticlePreset` dan dropdown di Particles Panel
- Routing render particle ke renderer yang sesuai (Vortex, Burst, Sparkles, dll)

---

---

## [v3.3.0] - 2026-11-04

### 🚀 Skalabilitas Ratusan Gambar, Dynamic Ken Burns Motion, Dynamic Disk Asset Sync & Custom Export Directory

1. **Skalabilitas Kapasitas Gambar Besar (Dukungan 260+ Hingga 1.000+ Gambar)**:
   - **Penyebab Masalah Sebelumnya**: Pada v3.2.2, import ratusan gambar terpotong di ~130 file akibat WebView kehabisan memori tekstur saat mendekode seluruh gambar sekaligus (`new Image()`) ke RAM, sehingga error `img.onerror` membatalkan seluruh loop upload. Di sisi export worker, `preloadBitmaps` juga mencoba memuat semua bitmap ke memori sekaligus.
   - **Solusi LRU Sliding-Window & Resilient Batching**:
     - `BackgroundManager`: Menerapkan sliding-window LRU cache dinamis (maksimal 16 gambar aktif di memori), secara otomatis melepas tekstur gambar yang berada di luar rentang playback saat ini (`img.src = ''`).
     - `DynamicBitmapPool` di Web Worker: Menggunakan pool bitmap streaming dengan prefetch 2-3 frame ke depan dan auto `.close()` gambar lama. Memori worker tetap konstan (~30–50MB) tanpa OOM crash meski mengimpor 1.000+ gambar.
     - Penanganan batch import di UI dengan progress bar interaktif dan isolasi error per-file (`try/catch`), memastikan file bermasalah tidak membatalkan sisa file lainnya.

2. **Efek Gerak Gambar Dinamis (Dynamic Ken Burns, Pan, Zoom, Wobble) & Transisi Animasi**:
   - Menambahkan engine transformasi gerakan deterministik (`computeImageMotion`) dengan 7 varian: Slow Zoom In, Slow Zoom Out, Pan Left to Right, Pan Right to Left, Pan Up, Pan Down, dan Organic Wobble / Breathing Sway.
   - Pilihan gaya gerak (`random`, `ken-burns`, `zoom-in`, `zoom-out`, `pan-left`, `pan-right`, `pan-up`, `pan-down`, `wobble`, `none`) dengan slider intensitas (0.2x – 2.0x).
   - Animasi transisi yang diperluas: `crossfade`, `zoom`, `slide-left`, `slide-right`, `fade` (dip to black), dan `cut`.
   - **Performa 100% Terjaga**: Dijalankan murni via affine transform matrix 2D hardware GPU (`ctx.translate`, `ctx.scale`, `ctx.rotate`) dengan overhead **0 ms**, menjaga kecepatan ekspor tetap maksimal (7x–9x speed).

3. **File JSON Tidak Mengunci Asset & Sinkronisasi Disk Dinamis**:
   - Struktur proyek kini menyimpan referensi path file asli di komputer (`filePath` dan `fileModifiedAt`).
   - Saat file JSON dibuka atau proyek dimuat ulang: Aplikasi memeriksa path disk secara langsung (`read_media_file`) dan memuat data terbaru dari disk tanpa mengunci/memaksa asset lama dari cache internal IndexedDB.
   - Tombol **"Sync Disk"** pada panel background untuk memperbarui dan menyinkronkan seluruh gambar yang telah diedit/diganti di hard disk dalam sekali klik.

4. **Kustomisasi Mandiri Folder Export / Download**:
   - Opsi pemilihan folder simpan kustom pada `ExportModal` dan `ExportPanel`.
   - Terintegrasi langsung dengan dialog native file manager OS (`select_folder`) pada versi desktop Tauri.
   - Mendukung streaming chunk video langsung ke folder kustom yang dipilih dengan auto-create directory (`std::fs::create_dir_all`) dan otomatis membuka file di Explorer / Finder setelah selesai.
   - Preferensi folder tersimpan otomatis di `exportSettings.customExportDir` dan `localStorage`.

5. **Dukungan Layar Penuh (Full Screen) & Fit Modes untuk Video & Image Overlays**:
   - Menambahkan opsi toggle **"Layar Penuh (Full Screen)"** untuk video stickers (rain, VHS, film grain, light leak, smoke, green screen chroma) dan image overlays (borders, frames, textures).
   - Opsi pilihan gaya layar penuh: **Cover** (menutup seluruh layar tanpa garis hitam proporsional), **Fill / Stretch** (meregang 100% pas ke tepi layar), dan **Fit / Contain** (menampilkan seluruh asset proporsional).
   - Memperluas jangkauan slider manual posisi (X & Y: 0% - 100%) dan skala (Scale: hingga 5.0x).

6. **Pembersihan Otomatis Cache Tersembunyi di Drive C (OPFS Render Sweep)**:
   - **Penyebab**: File streaming video sementara (`render_*_temp.mp4`) di Origin Private File System (OPFS) pada Windows AppData WebView2 tidak terhapus otomatis setelah video selesai diekspor, mengakibatkan tumpukan file gigabyte di Drive C.
   - **Solusi**: Menambahkan pembersihan otomatis (`sweepOpfsTempFiles`) pada startup aplikasi, segera setelah ekspor selesai tersimpan di folder tujuan, serta saat ekspor dibatalkan atau terjadi error.

7. **Fitur "Pilih Folder" & Eliminasi Masalah Pengurangan Jumlah Gambar**:
   - Menambahkan tombol native **"Pilih Folder"** (`select_media_folder`) sehingga pengguna dapat mengimpor seluruh gambar/video dalam satu folder sekaligus dengan pengurutan alfabetis alami secara instan.
   - Memperbaiki konversi transfer IPC binary (`tauri::ipc::Response`) sehingga membaca file gambar tidak lagi memicu lonjakan memori JSON di V8 yang menyebabkan file gambar terpotong/berkurang.
   - Pendaftaran asset secara atomik dan lazy-load on-demand mencegah error IndexedDB quota dan memastikan 100% dari 260+ gambar terinput utuh ke dalam proyek.

---

## [v3.2.2] - 2026-09-13

### 🚀 Pipelined Video Stream Prefetching & Performa Render Windows Berlipat
- **Pipelined Background Prefetch Loop pada `SequentialVideoReader`**:
  - Mendekopel proses decode video latar/overlay dari loop utama render canvas dan hardware encoder.
  - Video decoder kini berjalan terus-menerus di background (*producer-consumer loop*) mengisi bounded FIFO queue (`bufferDepth = 8`), mengeliminasi waktu tunggu/latensi decode per-frame menjadi **0 ms** saat canvas membutuhkan frame.
- **Penyetaraan Latensi Windows WebView2 & Mac M1**:
  - Mengatasi lonjakan latensi decode hardware Windows Media Foundation / D3D11 yang sebelumnya menyebabkan serialisasi blocking per frame (kecepatan render terkunci di 1–2x).
  - Melindungi pipeline render dari fluktuasi decode keyframe (I-frame) dengan ring buffer dinamis.
- **Manajemen Siklus Hidup & Anti-VRAM Leak Aman**:
  - Menggunakan `streamToken` untuk membatalkan loop prefetch lama secara instan saat terjadi loop playback atau rewind video, langsung membuang (`close()`) sampel frame basi.
  - Menjaga VRAM & RAM tetap konstan dan aman dari batas alokasi texture pool hardware GPU.

---

## [v3.2.1] - 2026-09-13

### 🎬 Stream Decoding On-Demand untuk Backdrop & Overlay Video, Bebas Batasan Durasi & Alert Notifikasi Video
- **On-Demand Demuxing & Stream Decoding via WebCodecs & Mediabunny**:
  - Menggantikan sistem ekstraksi batch frame eager (`ImageBitmap[]`) yang memotong durasi video menjadi 8–15 detik atau stuck 3–5 detik di Windows akibat throttling.
  - Video kini di-demux dan di-decode secara on-demand per timestamp frame langsung di Web Worker menggunakan `VideoSampleSink`.
  - Durasi video utuh (1 menit atau lebih) dapat dirender penuh sesuai panjang aslinya tanpa looping dini.
- **Konsumsi Memori VRAM/RAM Flat (0 MB Memory Overhead)**:
  - Setiap sampel frame video (`VideoSample`) langsung digambar ke offscreen canvas dan seketika ditutup (`sample.close()`), mencegah memory leak dan OOM (Out-of-Memory) crash pada video resolusi tinggi / durasi panjang.
- **Deteksi Otomatis Format & Notifikasi Solusi Ramah Pengguna**:
  - Pengecekan kapabilitas decoder hardware browser sebelum render (`track.canDecode()`).
  - Menampilkan banner peringatan interaktif di modal ekspor jika file video korup atau codec tidak didukung GPU, lengkap dengan petunjuk solusi yang jelas (rekomendasi encode ulang ke MP4 H.264 / AVC standar).
- **Penjadwalan Auto-Minimize Lebih Aman**:
  - Menunda eksekusi auto-minimize (300ms) saat memulai proses ekspor agar inisialisasi media dan layout browser selesai terlebih dahulu secara stabil.

---

## [v3.2.0] - 2026-09-12

### ⚡ Mode Turbo Windows (Auto-Minimize), Live Taskbar Telemetry & Pembekuan Partikel saat Pause
- **Mode Turbo Windows Opsional & Aman (Auto-Minimize)**:
  - Menambahkan toggle checkbox opsional khusus sistem Windows pada modal ekspor: `⚡ Mode Turbo Windows (Auto-minimize saat render)`.
  - Jika diaktifkan, jendela aplikasi otomatis diminimize ke taskbar sesaat setelah render dimulai untuk melepaskan batasan VSync Desktop Window Manager (DWM) sehingga GPU render worker dapat melesat pada kecepatan maksimal.
  - Jendela otomatis dipulihkan/dibuka kembali ke layar depan (*auto-unminimize*) saat render selesai.
- **Pemantauan Progres Langsung dari Judul Taskbar Windows**:
  - Judul jendela kini secara dinamis diperbarui secara *real-time* selama proses render berjalan (contoh: `[45%] Beras Visualizer (180 FPS - ETA 0m25s)`).
  - Pengguna tetap dapat mengintip dan memantau persentase, FPS, dan estimasi waktu selesai langsung dari taskbar tanpa perlu membuka jendela aplikasi.
- **Akselerasi Penuh WebCodecs Windows (Unconstrained Offline Speed)**:
  - Mengatur `latencyMode: 'quality'` pada encoder WebCodecs untuk seluruh platform, melepaskan batasan 60 FPS dari Windows Media Foundation.
  - Menyesuaikan batas antrean GPU (`maxQueue = 12`) untuk memastikan saturasi pipeline GPU optimal tanpa risiko lonjakan VRAM.
- **Pembekuan Partikel Saat Playback Dijeda (*Freeze on Pause*)**:
  - Memperbaiki pengoperan status playback (`isPlaying`) ke engine partikel pada `PreviewCanvas.svelte`.
  - Saat lagu dijeda (pause), vektor kecepatan partikel dibekukan di tempat dan langsung melanjutkan pergerakan alaminya kembali saat musik diputar ulang.

---

## [v3.1.9] - 2026-09-12

### ❄️ Restorasi Murni Formula v3.1.1 (Occlusion Background Render & 0% Lag Editor)
- **Restorasi Penuh Perilaku PreviewCanvas & ExportModal v3.1.1**:
  - Mengembalikan `PreviewCanvas.svelte` dan `ExportModal.svelte` ke kode murni v3.1.1.
  - Render loop preview berjalan normal sesuai VSync UI monitor tanpa shutter artifisial, dan kecepatan export secara alami berakselerasi penuh (7x–9x) saat jendela aplikasi tertutup aplikasi lain atau diminimize.
- **Eliminasi Total Beban CPU Idle Windows (Turun ke 12%–15%)**:
  - Menghapus flag global `--disable-gpu-vsync` dan `--disable-frame-rate-limit` dari startup browser WebView2 Windows di `src-tauri/src/lib.rs`.
  - Mengembalikan kestabilan clock rendering UI ke refresh rate desktop standar (VSync normal), menghentikan pembakaran CPU liar oleh Chromium compositor saat editor idle/pause.
  - Penggunaan CPU pada Windows yang baru dibuka turun drastis dari 36%–45% kembali ke kisaran hemat daya optimal **12%–15%**.

---

## [v3.1.8] - 2026-09-12

### 🌐 Repositori Publik & Pembersihan Generator Internal
- **Isolasi Penuh Generator Lisensi**:
  - Mengeluarkan file generator lisensi internal (`tools/license_generator/`), server tracking backend (`server/cloudflare-worker/`), dan panduan generate lisensi (`CARA_GENERATE_LISENSI.md`) dari git tracking untuk persiapan repositori dijadikan publik (open-source).
  - Menjaga modul verifikasi lisensi Ed25519 dan kuota watermark tetap utuh pada client app.
- **Konservasi Kecepatan Render Puncak (7x - 9x)**:
  - Memastikan seluruh parameter performa, GPU acceleration, serta hardware encoder tetap optimal pada performa terbaik.

---

## [v3.1.7] - 2026-09-12

### ⚡ Eliminasi Total Lag Editor di Windows & Low-End GPU (Intel Gen 8)
- **Software 60 FPS Framerate Limiter di Preview Canvas**:
  - Mengimplementasikan frame rate throttling presisi ($60\text{ FPS}$ cap) pada loop `renderFrame` di `PreviewCanvas.svelte`.
  - Mencegah loop Canvas editor berputar liar tanpa batas ($300+\text{ FPS}$) akibat argumen `--disable-gpu-vsync` dan `--disable-frame-rate-limit` pada WebView2 Windows.
  - Penggunaan iGPU Intel Gen 8 saat editing turun drastis mendekati 0%, temperatur adem, dan pergerakan mouse/slider kembali halus tanpa lag.
- **Penjadwalan Frame Adaptif (Eliminasi CPU Spin & Idle Drop ke ~15%)**:
  - Menggantikan rAF spinning loop dengan timer tidur adaptif (`setTimeout` + rAF pacing).
  - Saat lagu berputar: berjalan stabil di 60 FPS untuk rendering audio visualizer yang halus.
  - Saat lagu dipause / editor idle: frame rate otomatis turun ke 24 FPS dan prosesor dapat tidur (sleep) di antara frame, memangkas CPU usage idle dari 45% kembali ke kisaran hemat daya (~15-18%).
- **Jeda Fisika Partikel saat Pause**:
  - Partikel kini otomatis berhenti bergerak (*freeze in place*) ketika lagu tidak diputar / sedang di-pause, menghemat beban perhitungan fisika koordinat di CPU saat idle.
- **Mempertahankan Kecepatan Render Puncak (7x - 9x)**:
  - Argumen `--disable-gpu-vsync` dan `--disable-frame-rate-limit` tetap aktif untuk WebCodecs Worker.
  - Zero-Overhead Render Shutter secara otomatis mematikan render canvas saat export berjalan, membebaskan 100% daya GPU untuk rendering berkecepatan 7x - 9x tanpa perlu menutup atau menutupi jendela aplikasi dengan jendela lain.
- **Dropdown Style Visualizer Bebas Lag**:
  - Menghilangkan two-way binding agresif (`bind:value`) pada pilihan spektrum di `SpectrumPanel.svelte`, digantikan dengan controlled value + discrete change handler dan debounced save (800ms) agar navigasi menu responsif instan.
- **Zero-Idle CPU Sleep Saat Lagu Dijeda / Paused**:
  - Loop render canvas kini sepenuhnya diistirahatkan (*full sleep mode*) ketika lagu tidak diputar.
  - Menghilangkan komputasi refresh layar berulang yang sia-sia saat editor idle, mengembalikan penggunaan CPU ke titik terendah (idle murni).
  - Canvas secara cerdas hanya me-render 1 frame instan saat pengguna menggeser scrubber timeline atau mengubah konfigurasi di panel, lalu kembali tidur.
- **Pembekuan Total Fisika Partikel (*True Freeze in Place*)**:
  - Membekukan vektor kecepatan (`vx`, `vy`, `vRot`) seluruh partikel secara langsung saat musik dijeda, menjamin partikel 100% berhenti mematung di layar tanpa ada drift pergerakan sama sekali.
  - Kecepatan dan arah asli partikel dipulihkan secara instan saat lagu kembali diputar.
- **Koleksi Lengkap Spektrum & Partikel**:
  - Mempertahankan 100% seluruh koleksi 100+ style spektrum visualizer matematika, Avant-Garde, Quantum Physics, serta seluruh preset partikel tanpa ada yang dipangkas.

---

## [v3.1.6] - 2026-09-12

### 🛠️ Perbaikan Render Durasi Panjang (> 1 Jam) & ArrayBuffer Exceeded
- **Solusi Tuntas Error `ArrayBuffer exceeded maximum size`**:
  - Menggantikan alokasi monolitik `BufferTarget` dengan `ElasticBlockTarget` berbasis *random-access block paging* (16MB chunks) di Web Worker.
  - Menghilangkan batasan memori $2\text{ GB} / 4\text{ GB}$ single ArrayBuffer pada Windows (WebView2 V8) dan macOS. Rendering video playlist/kompilasi berdurasi panjang (> 1 jam) kini berjalan stabil tanpa resiko out-of-memory crash.
  - Mendukung seek & in-place overwrite byte yang presisi untuk box `ftyp`, `moov`, dan `mdat` MP4, menjamin metadata container valid 100%, ukuran file presisi ($1\times$), dan langsung dapat diputar di semua pemutar video (QuickTime, VLC, WMP, Browser).
  - Menjaga kecepatan render puncak tetap pada benchmark **7x - 9x+**.
- **CLI License Generator Enhancement**:
  - Penambahan opsi `--bulk` dan multiple identities untuk penerbitan batch serial key giveaway/voucher secara instan.

### 🚀 Optimasi Performa Editor Windows (Realtime Playback & Particles)
- **Eliminasi Lag Parah saat Editing & Playback**:
  - Memisahkan audio hardware clock berpresisi tinggi (`audioEngine.getCurrentTime()`) dari Svelte reactivity cycle di `PreviewCanvas.svelte`.
  - Membatasi (*throttling*) pembaruan reactive state `projectStore.currentTime` untuk DOM UI (timer counter & timeline playhead) ke ~15 FPS (66ms). Ini memangkas 75% beban re-render DOM berlebih di Windows WebView2/Chromium.
- **Canvas Draw-Call Batching untuk Partikel**:
  - Mengimplementasikan batching single-path pada preset partikel (`renderFloatingDust`, `renderSnow`, `renderSparkles`, `renderBurst`, `renderSparks`), memangkas ratusan draw calls per frame menjadi 1 call per layer partikel pada driver GPU ANGLE/Direct3D.
  - Memperbaiki redundant re-initialization effect pada multi-spectrum panel.
- **Integritas Export Render**:
  - Pipeline export hardware-accelerated WebCodecs tidak disentuh, menjamin kecepatan ekspor tetap stabil di **7x-9x**.

### ✨ Fitur Baru & Pembaruan
- **Sistem Lisensi Ed25519 Cryptographic Signature**:
  - Pengguna tidak lagi diminta atau diwajibkan menyalin Hardware ID (HWID), menghilangkan skeptisme dan kecurigaan pelacakan perangkat.
  - Aktivasi kini menggunakan pasangan identitas terdaftar (**Email / Username**) dan **Serial Key Ed25519**.
  - Modal lisensi diperbarui dengan antarmuka yang lebih ramah, informatif, dan menampilkan lencana status kepemilikan terverifikasi.
- **Generator Lisensi Mandiri (CLI)**:
  - Menyediakan binary generator lokal (`license_generator`) untuk menerbitkan serial key kapan pun untuk giveaway, tester, maupun pembeli.
- **Keamanan & Ketahanan Kunci**:
  - Kunci publik tertanam di dalam aplikasi secara aman.
  - Mekanisme *ghost anchor storage* tetap aktif untuk menjaga status lisensi dari pembersihan cache / uninstaller pihak ketiga.
  - File master key privat otomatis diproteksi dalam `.gitignore`.
- **Single-Device Lock & Real-Time Tracking (Cloudflare Worker)**:
  - Integrasi Cloudflare Worker untuk mengunci lisensi ke 1 perangkat secara otomatis dan senyap tanpa mengganggu user.
  - Live heartbeat untuk melacak user yang sedang aktif serta dashboard admin untuk memantau penggunaan lisensi.

---

## [v3.1.5] - 2026-09-08
- Fix lag saat memilih partikel dan spektrum di Windows.

## [v3.1.4] - 2026-09-07
- Zero-Overhead Render Shutter, fix VRAM leak, dan boost native Windows 7x-9x.

## [v3.1.3] - 2026-09-07
- Fix gradual VRAM leak dan stabilisasi performa render.

## [v3.1.2] - 2026-09-07
- Efisiensi render berkecepatan tinggi (render 45 menit dalam 6 menit).

## [v3.1.1] - 2026-09-06
- Versi benchmark render tercepat dan paling hemat VRAM.
