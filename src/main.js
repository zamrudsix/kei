const { app, BrowserWindow, ipcMain, safeStorage, shell, dialog, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const { pathToFileURL } = require('url');
const { spawn } = require('child_process');
const { buildArgs, buildSplitArgs, encodeArgs, probeArgs, PROFILES, CELL_NAMES, GPU_LABEL, parseDuration, parseProgress } = require('./videogrid');
const { runFfmpeg: runFfmpegSafe } = require('./ffrun');
const FX = require('./fx');
const BD = require('./backdrop');
const OV = require('./overlay');
const SP = require('./spotify');

// pertahankan folder data lama agar API key & Library dari kampunglaguponco tidak hilang
app.setPath('userData', path.join(app.getPath('appData'), 'kampunglaguponco'));

// Skema khusus: renderer membaca file lokal (lagu, video, gambar) untuk mesin render poncomod (dengan dukungan Range)
protocol.registerSchemesAsPrivileged([{ scheme: 'ponco-media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true } }]);

let mainWindow;
const keysFile = () => path.join(app.getPath('userData'), 'kie-keys.json');
const legacyFile = () => path.join(app.getPath('userData'), 'kie-key.bin'); // v1.1 (satu key)

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1680,
    height: 980,
    minWidth: 1180,
    minHeight: 700,
    backgroundColor: '#0a0a0b',
    title: 'poncomodslagu',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(() => {
  protocol.handle('ponco-media', (req) => {
    try {
      const p = decodeURIComponent(new URL(req.url).pathname.slice(1));
      if (!path.isAbsolute(p) || !fs.existsSync(p) || !fs.statSync(p).isFile()) return new Response('Not found', { status: 404 });
      return net.fetch(pathToFileURL(p).toString(), { headers: req.headers });
    } catch { return new Response('Bad request', { status: 400 }); }
  });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

/* ---------- penyimpanan key (terenkripsi safeStorage) ---------- */
function requireCrypto() {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Penyimpanan terenkripsi Windows tidak tersedia.');
}
function makeEntry(key) {
  return {
    id: crypto.randomUUID(),
    hint: key.length > 8 ? `${key.slice(0, 3)}…${key.slice(-4)}` : '••••',
    data: safeStorage.encryptString(key).toString('base64')
  };
}
const decrypt = (entry) => safeStorage.decryptString(Buffer.from(entry.data, 'base64'));

function writeStore(store) {
  fs.mkdirSync(path.dirname(keysFile()), { recursive: true });
  fs.writeFileSync(keysFile(), JSON.stringify(store));
}
function readStore() {
  let store = { active: null, keys: [] };
  try { if (fs.existsSync(keysFile())) store = JSON.parse(fs.readFileSync(keysFile(), 'utf8')); } catch { /* file rusak -> kosong */ }
  if (!Array.isArray(store.keys)) store.keys = [];
  // migrasi dari v1.1 (satu key)
  if (!store.keys.length && fs.existsSync(legacyFile())) {
    try {
      requireCrypto();
      const entry = makeEntry(safeStorage.decryptString(fs.readFileSync(legacyFile())));
      store = { active: entry.id, keys: [entry] };
      writeStore(store);
      fs.unlinkSync(legacyFile());
    } catch { /* abaikan, user bisa input ulang */ }
  }
  if (store.keys.length && !store.keys.some(k => k.id === store.active)) store.active = store.keys[0].id;
  return store;
}
function pickKey(keyId) {
  requireCrypto();
  const store = readStore();
  const entry = store.keys.find(k => k.id === (keyId || store.active));
  if (!entry) throw new Error('Masukkan Kie.ai API Key terlebih dahulu melalui Pengaturan.');
  return decrypt(entry);
}

/* ---------- Kie.ai ---------- */
async function kieFetch(key, endpoint, method = 'GET', body) {
  const response = await fetch(`https://api.kie.ai${endpoint}`, {
    method,
    headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || (typeof data.code === 'number' && data.code !== 200)) {
    throw new Error(data.msg || `Kie.ai mengembalikan HTTP ${response.status}`);
  }
  return data;
}
function parseCredits(res) {
  const d = res?.data;
  if (typeof d === 'number') return d;
  const v = res?.credits ?? d?.credits ?? d?.balance ?? d?.remaining;
  return v == null || !Number.isFinite(Number(v)) ? null : Number(v);
}

ipcMain.handle('keys:list', async () => {
  const store = readStore();
  return store.keys.map(k => ({ id: k.id, hint: k.hint, active: k.id === store.active }));
});
ipcMain.handle('keys:add', async (_e, key) => {
  if (typeof key !== 'string' || !key.trim()) throw new Error('API key kosong.');
  requireCrypto();
  const store = readStore();
  const clean = key.trim();
  if (store.keys.some(k => { try { return decrypt(k) === clean; } catch { return false; } })) throw new Error('API key ini sudah tersimpan.');
  const entry = makeEntry(clean);
  store.keys.push(entry);
  if (!store.active) store.active = entry.id;
  writeStore(store);
  return entry.id;
});
ipcMain.handle('keys:remove', async (_e, id) => {
  const store = readStore();
  store.keys = store.keys.filter(k => k.id !== id);
  if (store.active === id) store.active = store.keys[0]?.id || null;
  writeStore(store);
  return true;
});
ipcMain.handle('keys:activate', async (_e, id) => {
  const store = readStore();
  if (!store.keys.some(k => k.id === id)) throw new Error('Key tidak ditemukan.');
  store.active = id;
  writeStore(store);
  return true;
});
// sisa kredit langsung dari server Kie.ai
ipcMain.handle('keys:credits', async (_e, id) => parseCredits(await kieFetch(pickKey(id), '/api/v1/chat/credit')));

ipcMain.handle('kie:request', async (_e, { keyId, endpoint, method = 'GET', body }) => {
  if (typeof endpoint !== 'string' || !endpoint.startsWith('/api/')) throw new Error('Endpoint tidak valid.');
  return kieFetch(pickKey(keyId), endpoint, method, body);
});

/* ---------- upload lagu sumber (untuk Cover) ---------- */
const MAX_UPLOAD = 60 * 1024 * 1024;   // 60 MB
ipcMain.handle('audio:upload', async (_e, { keyId, name, mime, data }) => {
  const key = pickKey(keyId);
  const buf = Buffer.from(data);
  if (!buf.length) throw new Error('File audio kosong.');
  if (buf.length > MAX_UPLOAD) throw new Error('File terlalu besar (maksimal 60 MB).');
  const safe = String(name || 'audio.mp3').replace(/[^a-z0-9._-]/gi, '_').slice(-80) || 'audio.mp3';
  const form = new FormData();
  form.append('file', new Blob([buf], { type: mime || 'audio/mpeg' }), safe);
  form.append('uploadPath', 'klp/uploads');
  form.append('fileName', `${Date.now().toString(36)}-${safe}`);
  const response = await fetch('https://kieai.redpandaai.co/api/file-stream-upload', {
    method: 'POST', headers: { 'Authorization': `Bearer ${key}` }, body: form
  });
  const json = await response.json().catch(() => ({}));
  const url = json?.data?.downloadUrl;
  if (!response.ok || (typeof json.code === 'number' && json.code !== 200) || !url) {
    throw new Error(json.msg || `Upload gagal (HTTP ${response.status})`);
  }
  return { url, name: safe, size: buf.length, at: Date.now() };
});

/* ---------- file ---------- */
ipcMain.handle('file:download', async (_e, url, suggestedName) => {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) throw new Error('URL audio tidak valid.');
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: suggestedName || 'music.mp3',
    filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'm4a'] }]
  });
  if (canceled || !filePath) return { canceled: true };
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Gagal mengunduh audio: HTTP ${response.status}`);
  fs.writeFileSync(filePath, Buffer.from(await response.arrayBuffer()));
  return { canceled: false, filePath };
});
ipcMain.handle('open:external', async (_e, url) => {
  if (typeof url === 'string' && /^https:\/\//i.test(url)) return shell.openExternal(url);
});

/* ---------- YouTube → MP3 (yt-dlp mengunduh audio, ffmpeg bawaan mengubah ke MP3 VBR) ---------- */
const ytBinPath = () => path.join(app.getPath('userData'), 'bin', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
const YT_ASSET = { win32: 'yt-dlp.exe', darwin: 'yt-dlp_macos', linux: 'yt-dlp_linux' };
const YT_HOST = /^(?:[a-z0-9-]+\.)*(?:youtube\.com|youtu\.be|youtube-nocookie\.com)$/i;
const YT_QUALITY = new Set(['0', '2', '4']);   // libmp3lame -q:a (VBR): 0 ≈ 245 kbps, 2 ≈ 190 kbps, 4 ≈ 165 kbps
let ytProc = null, ytCanceled = false, ytBusy = false;
const ytSend = (d) => { try { mainWindow?.webContents.send('yt:progress', d); } catch { /* jendela ditutup */ } };

async function ytDownloadBinary() {
  const asset = YT_ASSET[process.platform];
  if (!asset) throw new Error('Sistem operasi ini belum didukung untuk yt-dlp.');
  const res = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`);
  if (!res.ok) throw new Error(`Gagal mengunduh yt-dlp: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1e6) throw new Error('File yt-dlp yang diunduh tidak lengkap.');
  const bin = ytBinPath(); fs.mkdirSync(path.dirname(bin), { recursive: true });
  const tmp = bin + '.new'; fs.writeFileSync(tmp, buf, { mode: 0o755 });
  fs.renameSync(tmp, bin);
  return bin;
}
let ytDlPromise = null;   // unduh yt-dlp cukup sekali walau dipanggil bersamaan (cari + unduh)
const ytEnsure = async () => { if (fs.existsSync(ytBinPath())) return; ytDlPromise = ytDlPromise || ytDownloadBinary().finally(() => { ytDlPromise = null; }); await ytDlPromise; };
const ytVersion = () => new Promise((resolve) => {
  if (!fs.existsSync(ytBinPath())) return resolve(null);
  let out = ''; const p = spawn(ytBinPath(), ['--version'], { windowsHide: true });
  p.stdout.on('data', d => { out += d; }); p.on('error', () => resolve(null)); p.on('close', () => resolve(out.trim() || null));
});
const ytSafeName = (s) => String(s || 'youtube').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 150) || 'youtube';
function ytUniquePath(dir, base, ext) {
  let p = path.join(dir, base + ext), n = 2;
  while (fs.existsSync(p)) p = path.join(dir, `${base} (${n++})${ext}`);
  return p;
}

ipcMain.handle('yt:info', async () => ({ version: await ytVersion(), dir: path.join(app.getPath('music'), 'poncomodslagu') }));
ipcMain.handle('yt:update', async () => { await ytDownloadBinary(); return { version: await ytVersion() }; });
function ytSearchRun(q, count) {
  return new Promise((resolve, reject) => {
    const p = spawn(ytBinPath(), ['--no-warnings', '--flat-playlist', '--print', 'YTS %(.{id,title,channel,uploader,duration,view_count})j', '--', `ytsearch${count}:${q}`], { windowsHide: true });
    const out = []; let buf = '', err = '', done = false;
    const finish = (fn, v) => { if (done) return; done = true; clearTimeout(timer); fn(v); };
    const timer = setTimeout(() => { try { p.kill(); } catch { /* sudah selesai */ } finish(reject, new Error('Pencarian terlalu lama. Cek koneksi internet lalu coba lagi.')); }, 45000);
    const onLine = (line) => {
      if (!line.startsWith('YTS ')) return;
      try { const r = JSON.parse(line.slice(4)); if (/^[\w-]{11}$/.test(r.id || '')) out.push({ id: r.id, title: String(r.title || r.id), by: String(r.channel || r.uploader || ''), duration: Number(r.duration) || 0, views: Number(r.view_count) || 0, url: `https://www.youtube.com/watch?v=${r.id}` }); } catch { /* baris rusak */ }
    };
    p.stdout.on('data', (d) => { buf += d; const lines = buf.split(/\r?\n/); buf = lines.pop(); lines.forEach(onLine); });
    p.stderr.on('data', (d) => { err = (err + d).slice(-800); });
    p.on('error', (e) => finish(reject, new Error(e.message)));
    p.on('close', (code) => { if (buf) onLine(buf); if (out.length || code === 0) finish(resolve, out); else finish(reject, new Error(err.replace(/^ERROR:\s*/m, '').trim() || 'Pencarian gagal.')); });
  });
}
ipcMain.handle('yt:search', async (_e, query) => {
  const q = String(query || '').replace(/\s+/g, ' ').trim().slice(0, 150);
  if (!q) throw new Error('Ketik kata kunci dulu.');
  await ytEnsure();
  return ytSearchRun(q, 12);
});
// cari 1 lagu di YouTube lalu pilih yang paling mirip rekaman aslinya (dipakai impor Spotify)
ipcMain.handle('yt:resolve', async (_e, { query, duration, title, artist, master, maxSec }) => {
  const q = String(query || '').replace(/\s+/g, ' ').trim().slice(0, 150);
  if (!q) return null;
  await ytEnsure();
  if (master) return SP.pickMaster(await ytSearchRun(q, 12), { query: q, maxSec: Math.min(3600, Math.max(60, Number(maxSec) || 900)) });
  return SP.pickMatch(await ytSearchRun(q, 6), { title, artist, duration: Number(duration) || 0 });
});
// ---- baca daftar judul dari screenshot / foto (OCR offline) ----
let OCR = null;
const IMG_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp']);
ipcMain.handle('yt:imgPick', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, { title: 'Pilih screenshot / foto daftar lagu', properties: ['openFile'], filters: [{ name: 'Gambar', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] }] });
  return canceled ? null : filePaths[0];
});
ipcMain.handle('yt:ocr', async (_e, { path: imgPath, bytes } = {}) => {
  let file = null, tmp = null;
  try {
    if (bytes) {
      const buf = Buffer.from(bytes);
      if (!buf.length || buf.length > 30 * 1048576) throw new Error('Gambar kosong atau terlalu besar (maks 30 MB).');
      tmp = path.join(os.tmpdir(), `ponco-img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`); fs.writeFileSync(tmp, buf); file = tmp;
    } else if (typeof imgPath === 'string' && IMG_EXT.has(path.extname(imgPath).toLowerCase()) && fs.existsSync(imgPath)) file = imgPath;
    else throw new Error('File gambar tidak valid (PNG / JPG / WebP / BMP).');
    OCR = OCR || require('./ocr');
    return await OCR.ocrImage(file, { ffmpeg: ffmpegBin() });
  } finally { if (tmp) try { fs.unlinkSync(tmp); } catch { /* sudah hilang */ } }
});
app.on('before-quit', () => { try { OCR?.ocrShutdown(); } catch { /* abaikan */ } });
// baca link Spotify (lagu / album / playlist / artis) -> daftar judul + artis. Audio TIDAK diambil dari Spotify.
ipcMain.handle('spotify:fetch', async (_e, url) => {
  const l = SP.parseLink(url);
  if (!l) throw new Error('Link Spotify tidak dikenali. Contoh: https://open.spotify.com/playlist/… (lagu, album, playlist, atau artis).');
  const get = async (u) => {
    const res = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept-Language': 'id,en;q=0.8' }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`Spotify menjawab HTTP ${res.status}`);
    return res.text();
  };
  let r = { name: '', tracks: [] };
  try { r = SP.parsePage(await get(`https://open.spotify.com/embed/${l.kind}/${l.id}`), l.kind); } catch (e) { if (/timeout|aborted/i.test(e.message)) throw new Error('Spotify tidak menjawab. Cek koneksi internet.'); }
  if (!r.tracks.length && !r.name) {
    try { r = SP.parsePage(await get(`https://open.spotify.com/${l.kind}/${l.id}`), l.kind); } catch { /* biarkan kosong */ }
  }
  if (!r.tracks.length && !r.name) throw new Error('Tidak bisa membaca isi link Spotify itu (mungkin privat atau format Spotify berubah).');
  return { kind: l.kind, name: r.name, tracks: r.tracks };
});
ipcMain.handle('yt:pickDir', async (_e, current) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, { title: 'Pilih folder simpan lagu MP3', defaultPath: current || undefined, properties: ['openDirectory', 'createDirectory'] });
  return canceled ? null : filePaths[0];
});
ipcMain.handle('yt:cancel', async () => { ytCanceled = true; try { ytProc?.kill(); } catch { /* sudah selesai */ } return true; });
ipcMain.handle('yt:exists', async (_e, files) => (Array.isArray(files) ? files : []).map(f => typeof f === 'string' && fs.existsSync(f)));
ipcMain.handle('yt:remove', async (_e, f) => { try { if (typeof f === 'string' && /\.mp3$/i.test(f)) fs.unlinkSync(f); } catch { /* sudah hilang */ } return true; });

ipcMain.handle('yt:download', async (_e, { url, dir, quality }) => {
  if (ytBusy) throw new Error('Masih ada unduhan yang berjalan.');
  let host = ''; try { const u = new URL(url); host = u.protocol === 'https:' || u.protocol === 'http:' ? u.hostname : ''; } catch { /* url rusak */ }
  if (!YT_HOST.test(host)) throw new Error('Link harus dari youtube.com atau youtu.be.');
  const q = YT_QUALITY.has(String(quality)) ? String(quality) : '0';
  if (typeof dir !== 'string' || !dir) throw new Error('Pilih folder simpan dulu.');
  fs.mkdirSync(dir, { recursive: true });
  ytBusy = true; ytCanceled = false;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ponco-yt-'));
  try {
    if (!fs.existsSync(ytBinPath())) { ytSend({ phase: 'Menyiapkan yt-dlp (sekali saja)…', pct: 0 }); await ytEnsure(); }
    // 1) unduh audio asli (tanpa konversi), lalu ambil path + judul dari output yt-dlp
    ytSend({ phase: 'Mengunduh audio…', pct: 0 });
    let meta = null;
    await new Promise((resolve, reject) => {
      const args = ['--no-playlist', '--no-warnings', '--newline', '--no-mtime', '--windows-filenames', '-f', 'bestaudio/best',
        '-o', path.join(tmpDir, '%(id)s.%(ext)s'),
        '--progress-template', 'download:YTP %(progress._percent_str)s',
        '--print', 'after_move:YTJ %(.{filepath,title,uploader,duration})j', '--no-quiet', '--', url];
      const p = spawn(ytBinPath(), args, { windowsHide: true }); ytProc = p;
      let err = '', buf = '';
      const onLine = (line) => {
        const m = /^YTP\s+([\d.]+)%/.exec(line.trim());
        if (m) ytSend({ phase: 'Mengunduh audio…', pct: Math.round(Number(m[1]) * 0.7) });
        else if (line.startsWith('YTJ ')) { try { meta = JSON.parse(line.slice(4)); } catch { /* abaikan */ } }
      };
      p.stdout.on('data', (d) => { buf += d; const lines = buf.split(/\r?\n/); buf = lines.pop(); lines.forEach(onLine); });
      p.stderr.on('data', (d) => { err = (err + d).slice(-1200); });
      p.on('error', (e) => reject(new Error(e.message)));
      p.on('close', (code) => { if (buf) onLine(buf); if (ytCanceled) reject(new Error('Dibatalkan')); else if (code === 0) resolve(); else reject(new Error(err.replace(/^ERROR:\s*/m, '').trim() || `yt-dlp berhenti dengan kode ${code}`)); });
    });
    if (!meta?.filepath || !fs.existsSync(meta.filepath)) throw new Error('File audio hasil unduhan tidak ditemukan.');
    // 2) konversi ke MP3 VBR dengan ffmpeg bawaan aplikasi
    const title = String(meta.title || path.basename(meta.filepath, path.extname(meta.filepath)));
    const out = ytUniquePath(dir, ytSafeName(title), '.mp3');
    const total = Number(meta.duration) > 0 ? Number(meta.duration) : 1;
    ytSend({ phase: 'Mengonversi ke MP3 VBR…', pct: 70 });
    await runFfmpegSafe({
      bin: ffmpegBin(), total, isCanceled: () => ytCanceled, onSpawn: (p) => { ytProc = p; },
      onPct: (f) => ytSend({ phase: 'Mengonversi ke MP3 VBR…', pct: 70 + Math.round(f * 29) }),
      args: ['-y', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1', '-nostats', '-i', meta.filepath, '-vn', '-map', '0:a:0',
        '-c:a', 'libmp3lame', '-q:a', q, '-id3v2_version', '3', '-metadata', `title=${title}`, '-metadata', `artist=${meta.uploader || ''}`, out]
    });
    const info = await probeAudio(out);
    ytSend({ phase: 'Selesai', pct: 100 });
    return { path: out, title, duration: info.dur || total, size: fs.statSync(out).size, url: pathToFileURL(out).href, at: Date.now() };
  } finally {
    ytBusy = false; ytProc = null;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* sudah hilang */ }
  }
});

/* ---------- Video Grid (render dengan ffmpeg) ---------- */
function ffmpegBin() {
  try {
    let p = require('ffmpeg-static');
    if (p) { p = p.replace('app.asar', 'app.asar.unpacked'); if (fs.existsSync(p)) return p; }
  } catch { /* pakai ffmpeg dari PATH */ }
  return 'ffmpeg';
}
const renderProcs = new Set();   // beberapa ffmpeg bisa jalan bersamaan (mode Brutal)
let renderCanceled = false, gpuCache = null;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

ipcMain.handle('video:pick', async (_e, multi = true) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Pilih video', properties: multi ? ['openFile', 'multiSelections'] : ['openFile'],
    filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'] }]
  });
  if (canceled) return [];
  return filePaths.map(p => ({ path: p, name: path.basename(p), url: pathToFileURL(p).href }));
});
// Pecah gambar referensi 2×2 menjadi 4 gambar (kiri atas · kanan atas · kiri bawah · kanan bawah), disimpan di cache sehingga
// gambar yang sama tidak dipecah ulang. 20 referensi -> 80 gambar.
const QUAD_NAMES = ['kiri atas', 'kanan atas', 'kiri bawah', 'kanan bawah'];
function runFfmpegOnce(args) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegBin(), args, { windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => { err = (err + d).slice(-800); });
    p.on('error', (e) => reject(new Error(e.code === 'ENOENT' ? 'ffmpeg tidak ditemukan' : e.message)));
    p.on('close', (code) => code === 0 ? resolve() : reject(new Error(err.trim() || `ffmpeg kode ${code}`)));
  });
}
async function splitImage2x2(src) {
  const st = fs.statSync(src);
  const key = require('crypto').createHash('sha1').update(`${src}|${st.size}|${st.mtimeMs}`).digest('hex').slice(0, 12);
  const dir = path.join(app.getPath('userData'), 'backdrop-split'); fs.mkdirSync(dir, { recursive: true });
  const outs = [0, 1, 2, 3].map(q => path.join(dir, `${key}_${q + 1}.jpg`));
  if (!outs.every(f => fs.existsSync(f) && fs.statSync(f).size > 0)) {
    const crop = (x, y) => `crop=w=trunc(iw/2):h=trunc(ih/2):x=${x}:y=${y}`;
    const g = '[0:v]format=yuvj420p,split=4[a][b][c][d];' +
      `[a]${crop('0', '0')}[q0];[b]${crop('trunc(iw/2)', '0')}[q1];[c]${crop('0', 'trunc(ih/2)')}[q2];[d]${crop('trunc(iw/2)', 'trunc(ih/2)')}[q3]`;
    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-i', src, '-filter_complex', g];
    outs.forEach((o, q) => args.push('-map', `[q${q}]`, '-frames:v', '1', '-update', '1', '-q:v', '2', o));
    await runFfmpegOnce(args);
  }
  const base = path.basename(src, path.extname(src));
  return outs.map((o, q) => ({ path: o, name: `${base} · ${QUAD_NAMES[q]}`, url: pathToFileURL(o).href, quad: true }));
}
ipcMain.handle('image:pick', async (_e, split = true) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: split ? 'Pilih gambar referensi 2×2 (otomatis dipecah jadi 4)' : 'Pilih gambar backdrop (boleh banyak)', properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Gambar', extensions: BD.IMAGE_EXT }]
  });
  if (canceled) return { files: [], failed: [] };
  const picks = filePaths.slice(0, split ? BD.MAX_SOURCES_SPLIT : BD.MAX_IMAGES);
  if (!split) return { files: picks.map(p => ({ path: p, name: path.basename(p), url: pathToFileURL(p).href })), failed: [] };
  const results = new Array(picks.length), failed = [];
  let next = 0, done = 0;
  const tell = () => { try { mainWindow.webContents.send('image:progress', { done, total: picks.length }); } catch { /* jendela ditutup */ } };
  tell();
  await Promise.all([0, 1, 2].map(async () => {   // 3 gambar dipecah bersamaan
    while (next < picks.length) {
      const i = next++;
      try { results[i] = await splitImage2x2(picks[i]); } catch (err) { failed.push(`${path.basename(picks[i])}: ${err.message.split('\n')[0].slice(0, 120)}`); }
      done++; tell();
    }
  }));
  return { files: results.filter(Boolean).flat(), failed };
});
// Pecah gambar 2×2 yang SUDAH ada di daftar backdrop (mis. ditambahkan sebelum fitur pecah / dengan centang mati).
// Mengembalikan satu entri per path masukan: { src, files: [4 gambar] } atau gagal.
ipcMain.handle('image:splitFiles', async (_e, paths) => {
  const list = (Array.isArray(paths) ? paths : []).filter(p => typeof p === 'string' && p && BD.IMAGE_EXT.includes(path.extname(p).slice(1).toLowerCase()) && fs.existsSync(p)).slice(0, BD.MAX_SOURCES_SPLIT);
  const out = [], failed = [];
  let next = 0, done = 0;
  const tell = () => { try { mainWindow.webContents.send('image:progress', { done, total: list.length }); } catch { /* jendela ditutup */ } };
  tell();
  await Promise.all([0, 1, 2].map(async () => {
    while (next < list.length) {
      const i = next++;
      try { out.push({ src: list[i], files: await splitImage2x2(list[i]) }); } catch (err) { failed.push(`${path.basename(list[i])}: ${err.message.split('\n')[0].slice(0, 120)}`); }
      done++; tell();
    }
  }));
  return { results: out, failed };
});
// Daftar ekstensi hanya untuk filter dialog; file diterima/ditolak berdasarkan isi (ffmpeg), bukan ekstensi.
const AUDIO_EXT = ['mp3', 'wav', 'wave', 'm4a', 'm4b', 'flac', 'ogg', 'oga', 'opus', 'aac', 'wma', 'aiff', 'aif', 'aifc', 'amr', 'awb', 'ac3', 'eac3', 'mp2', 'mpa', 'mpga', 'mka', 'ape', 'wv', 'caf', 'au', 'snd', 'dts', 'tta', 'weba', 'webm', '3gp', '3ga', 'mp4', 'mov', 'mkv', 'avi', 'flv', 'wmv', 'ts', 'm4r', 'mid', 'midi', 'spx', 'ra', 'dsf', 'dff'];
ipcMain.handle('audio:pick', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Pilih lagu dari komputer / device', properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Semua audio', extensions: AUDIO_EXT }, { name: 'Semua file (*.*)', extensions: ['*'] }]
  });
  if (canceled) return { files: [], skipped: [] };
  const files = [], skipped = [];
  for (const p of filePaths) {
    const info = await probeAudio(p);
    if (!info.ok) { skipped.push(path.basename(p)); continue; }
    files.push({ path: p, name: path.basename(p), title: path.basename(p, path.extname(p)), duration: info.dur });
  }
  return { files, skipped };
});
ipcMain.handle('video:pickDir', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, { title: 'Pilih folder simpan video', properties: ['openDirectory', 'createDirectory'] });
  return canceled ? null : filePaths[0];
});

// deteksi GPU: uji-encode kecil, hanya GPU yang benar-benar bisa dipakai yang lolos (hasil di-cache)
function tryEncoder(engine) {
  return new Promise((resolve) => {
    const p = spawn(ffmpegBin(), probeArgs(engine), { windowsHide: true, stdio: 'ignore' });
    const t = setTimeout(() => { p.kill(); resolve(false); }, 8000);
    p.on('error', () => { clearTimeout(t); resolve(false); });
    p.on('close', (code) => { clearTimeout(t); resolve(code === 0); });
  });
}
ipcMain.handle('video:detect', async () => {
  if (!gpuCache) {
    let engine = null;
    for (const e of ['nvenc', 'amf', 'qsv']) if (await tryEncoder(e)) { engine = e; break; }
    gpuCache = { engine, label: engine ? GPU_LABEL[engine] : null, cores: os.cpus().length };
  }
  return gpuCache;
});

function probeDuration(file) {
  return new Promise((resolve) => {
    let err = '';
    const p = spawn(ffmpegBin(), ['-hide_banner', '-i', file], { windowsHide: true });
    p.stderr.on('data', d => { err += d; });
    p.on('error', () => resolve(0));
    p.on('close', () => resolve(parseDuration(err)));
  });
}
// cek isi file dengan ffmpeg: punya stream audio? durasi? (format apa pun yang dikenali ffmpeg diterima)
function probeAudio(file) {
  return new Promise((resolve) => {
    let err = '';
    const p = spawn(ffmpegBin(), ['-hide_banner', '-i', file], { windowsHide: true });
    p.stderr.on('data', d => { err += d; });
    p.on('error', () => resolve({ ok: false, dur: 0 }));
    p.on('close', async () => {
      if (!/Stream #\d+:\d+.*?: Audio:/.test(err)) return resolve({ ok: false, dur: 0 });
      let dur = parseDuration(err);
      if (!(dur > 0)) dur = await decodeDuration(file);   // format tanpa header durasi (aac mentah, amr, dll.)
      resolve({ ok: dur > 0, dur });
    });
  });
}
function decodeDuration(file) {
  return new Promise((resolve) => {
    let err = '';
    const p = spawn(ffmpegBin(), ['-hide_banner', '-nostdin', '-i', file, '-vn', '-f', 'null', '-'], { windowsHide: true });
    const t = setTimeout(() => { try { p.kill(); } catch {} resolve(0); }, 60000);
    p.stderr.on('data', d => { err += d; });
    p.on('error', () => { clearTimeout(t); resolve(0); });
    p.on('close', () => {
      clearTimeout(t);
      const m = [...err.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)].pop();
      resolve(m ? (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3]) : 0);
    });
  });
}
async function fetchToFile(url, dest) {
  if (!/^https:\/\//i.test(String(url))) throw new Error('URL lagu tidak valid.');
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Gagal mengunduh lagu: HTTP ${r.status}`);
  fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
}
// unduh tiap lagu sekali, kembalikan {file, dur} per lagu (urutan sama dengan songs)
async function prepareSongs(songs, tmp, send) {
  const out = [];
  for (let i = 0; i < songs.length; i++) {
    let file;
    if (songs[i].path) {   // lagu dari komputer: dipakai langsung, tanpa unduh
      file = String(songs[i].path);
      if (!fs.existsSync(file)) throw new Error(`File lagu tidak ditemukan: ${path.basename(file)}`);
    } else {
      send({ phase: `Mengunduh lagu ${i + 1}/${songs.length}…`, pct: 0 });
      file = path.join(tmp, `a${i}.audio`);
      await fetchToFile(songs[i].url, file);
    }
    if (renderCanceled) throw new Error('Dibatalkan');
    let dur = await probeDuration(file);
    if (!(dur > 0)) dur = await decodeDuration(file);
    if (!(dur > 0)) throw new Error(`Durasi lagu tidak terbaca: ${songs[i].title || path.basename(file)}. File mungkin rusak atau bukan audio.`);
    out.push({ file, dur });
  }
  return out;
}
// jalankan ffmpeg (dengan pengaman anti-menggantung, lihat ffrun.js)
// load: "adem" menurunkan prioritas proses · "cepat" normal · "brutal" prioritas tinggi
function runFfmpeg(args, total, onPct, load) {
  const P = os.constants.priority;
  let proc = null;
  return runFfmpegSafe({
    bin: ffmpegBin(), args, total, onPct,
    priority: load === 'adem' ? P.PRIORITY_BELOW_NORMAL : load === 'brutal' ? P.PRIORITY_HIGH : P.PRIORITY_NORMAL,
    onSpawn: (p) => { proc = p; renderProcs.add(p); },
    isCanceled: () => renderCanceled
  }).finally(() => { if (proc) renderProcs.delete(proc); });
}
const killAll = () => { for (const p of renderProcs) { try { p.kill('SIGKILL'); } catch { /* sudah mati */ } } };

// ---- Efek (spectrum / particles / teks) ----
const fontDir = () => process.platform === 'win32' ? path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts') : process.platform === 'darwin' ? '/Library/Fonts' : '/usr/share/fonts/truetype/dejavu';
function resolveFont(id) {
  const want = FX.FONTS.find(f => f.id === id), dir = fontDir();
  const cands = [want?.file, 'arialbd.ttf', 'segoeuib.ttf', 'tahomabd.ttf', 'arial.ttf', 'DejaVuSans-Bold.ttf'].filter(Boolean);
  for (const c of cands) { const p = path.join(dir, c); if (fs.existsSync(p)) return p; }
  throw new Error('Font untuk teks overlay tidak ditemukan di ' + dir);
}
// konteks efek untuk satu pekerjaan render; segs = [{start,end,title}] untuk {judul lagu}
// layer efek untuk 1 job: cell 0-3 = set cell itu; cell 4 = mode "1 penuh" (semua set disusun ke kuadrannya)
const cellLayers = (fxLayers, c) => c === 4 ? FX.mergeCells(fxLayers && fxLayers.sets) : fxLayers?.sets?.[c];
function makeFx(layers, tmp, segs) {
  const clean = FX.sanitizeLayers(layers).filter(l => l.on !== false);
  if (!clean.length) return null;
  let n = 0;
  return {
    layers: clean, segs,
    fontFile: (id) => resolveFont(id),
    textFile: (txt) => { const f = path.join(tmp, `t${n++}.txt`); fs.writeFileSync(f, txt, 'utf8'); return f; }
  };
}
// ---- TURBO ----
// Efek dihitung di 1/2 resolusi + 15 fps lalu digabung (lihat fx.js), dan tiap layer PARTICLES dirender SEKALI sebagai loop 16 detik
// (ujungnya di-crossfade) lalu di-loop sepanjang lagu. Layer yang sama di beberapa bagian grid hanya dirender sekali (cache).
const TURBO_FPS = 15, TURBO_MIN_SEC = 90;   // lagu lebih pendek dari ini: hitung langsung saja (loop tidak menghemat)
async function turboFx(fx, total, opts, tmp, send, cache) {
  return fx;   // Turbo DIMATIKAN: menurunkan kualitas efek (setengah resolusi, 15 fps, loop). Render selalu memakai pengaturan penuh.
  // eslint-disable-next-line no-unreachable
  if (!fx || !(opts.loop || opts.turbo) || total < TURBO_MIN_SEC) return fx;   // loop particles: tiap frame IDENTIK dengan render langsung (resolusi, fps, glow, warna); hanya pola diulang tiap 16 dtk
  const { w: W, h: H, fps } = PROFILES[opts.profile] || PROFILES['720'];
  fx.loops = new Map();
  for (const l of fx.layers) {
    if (l.type !== 'particles') continue;
    const job = FX.particleLoopJob(l, { W, H, fps, fast: false, turbo: opts.turbo ? TURBO_FPS : 0 });
    if (!cache.has(job.key)) {
      const out = path.join(tmp, `loop${cache.size}.mkv`);
      send({ phase: 'Menyiapkan loop particles (sekali saja)…', pct: 0 });
      cache.set(job.key, runFfmpeg(['-y', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1', '-nostats', '-filter_complex', job.graph, '-map', '[o]', '-c:v', 'ffv1', '-pix_fmt', 'gbrp', out], job.seconds, (f) => send({ phase: 'Menyiapkan loop particles (sekali saja)…', pct: Math.round(f * 100) }), 'cepat').then(() => out));
    }
    try { fx.loops.set(l, await cache.get(job.key)); }
    catch (err) { if (renderCanceled) throw err; /* loop gagal: layer ini dihitung langsung (lebih lambat, tetap benar) */ }
  }
  return fx;
}
// Backdrop (latar): gambar -> 1 siklus video (di-loop sepanjang lagu). Video sumber menjadi overlay di atasnya. Mengembalikan null bila backdrop mati.
// limit = durasi terpanjang yang dibutuhkan, supaya lagu pendek tidak merender gambar yang tidak terpakai.
async function prepareBackdrop(raw, profile, limit, tmp, send) {
  const bd = BD.sanitize(raw);
  if (!bd.on) return null;
  for (const f of bd.files) if (!fs.existsSync(f)) throw new Error(`Gambar backdrop tidak ditemukan: ${path.basename(f)}`);
  const { w: W, h: H, fps } = PROFILES[profile] || PROFILES['720'];
  // salin/tautkan ke folder sementara dengan nama pendek: daftar argumen ffmpeg tetap kecil (batas panjang perintah Windows)
  const order = bd.shuffle ? BD.shuffled(bd.files, Date.now() >>> 0) : bd.files;
  const staged = order.map((src, i) => {
    const dst = path.join(tmp, `bd${String(i).padStart(3, '0')}${path.extname(src).toLowerCase()}`);
    try { fs.linkSync(src, dst); } catch { fs.copyFileSync(src, dst); }
    return dst;
  });
  const out = path.join(tmp, 'backdrop.mp4'), scriptPath = path.join(tmp, 'backdrop.fg');
  const r = BD.buildBackdrop({ files: staged, W, H, fps, sec: bd.sec, fade: bd.fade, transition: bd.transition, limit: Math.max(1, limit), out, scriptPath, seed: Date.now() >>> 0, motion: bd.motion, motionI: bd.motionI, bright: bd.bright, scale: bd.scale, zoom: bd.zoom });
  fs.writeFileSync(scriptPath, r.script, 'utf8');
  send({ phase: 'Menyiapkan backdrop gambar…', pct: 0 });
  await runFfmpeg(r.args, r.duration, (f) => send({ phase: 'Menyiapkan backdrop gambar…', pct: Math.round(f * 100) }), 'cepat');
  if (renderCanceled) throw new Error('Dibatalkan');
  return { file: out, ov: OV.sanitize(raw && raw.overlay), mirror: bd.mirror };   // overlay = pengaturan video di atas backdrop
}
const makeSegs = (picked, songs, order) => { let t = 0; return picked.map((x, i) => { const seg = { start: t, end: t + x.dur, title: songs[order ? order[i] : i]?.title || '' }; t += x.dur; return seg; }); };

const uniquePath = (dir, name) => {
  let p = path.join(dir, name), n = 2; const ext = path.extname(name), base = path.basename(name, ext);
  while (fs.existsSync(p)) p = path.join(dir, `${base}-${n++}${ext}`);
  return p;
};
const safeName = (s) => String(s || '').replace(/\.mp4$/i, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 80) || 'video-grid';

// Satu pekerjaan render dengan GPU; kalau GPU gagal (driver/sesi penuh) otomatis ulang dengan CPU
// onProgress(f, info) dipanggil pemanggil -> bisa digabung kalau beberapa job jalan paralel; cores = jatah core CPU job ini
async function renderJob({ makeArgs, total, onProgress, opts, state, cores = os.cpus().length, onFallback }) {
  const attempt = async (engine) => {
    const enc = encodeArgs({ engine, profile: opts.profile, kf: opts.kf, audio: opts.audio, load: opts.load, cores });
    await runFfmpeg(makeArgs(enc, false), total, onProgress, opts.load);   // false = filter tidak pernah diturunkan kualitasnya di mode apa pun
  };
  const engine = opts.engine !== 'cpu' && !state.gpuFailed ? opts.engine : 'cpu';
  try { await attempt(engine); }
  catch (err) {
    if (renderCanceled || engine === 'cpu') throw err;
    state.gpuFailed = true;
    if (onFallback) onFallback(err);
    await attempt('cpu');
  }
}
const fmtMin = (x) => `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')}`;
const speedText = (f, info) => f >= 0.99 ? ' · menyelesaikan file…' : info ? ` · ${info.speed.toFixed(2)}x · sisa ±${fmtMin(info.eta)}` : '';
// jumlah video yang dirender bersamaan: hanya mode Brutal. GPU: maks 3 sesi encoder (batas NVENC consumer). CPU: setengah core, maks 4.
function brutalConcurrency(opts, n) {
  if (opts.load !== 'brutal' || n < 2 || opts.seq) return 1;   // seq = berurutan: 1 video selesai dulu, baru berikutnya; semua core untuk 1 video
  const cores = os.cpus().length;
  return Math.max(1, Math.min(n, opts.engine !== 'cpu' ? 3 : Math.min(4, Math.floor(cores / 2))));
}
function checkOpts(o) {
  if (!o || !o.dir || !fs.existsSync(o.dir)) throw new Error('Pilih folder simpan dulu (tombol Browse).');
  if (!PROFILES[o.profile]) throw new Error('Target render tidak valid.');
  o.kf = [1, 2, 3, 4].includes(Number(o.kf)) ? Number(o.kf) : 2;
  o.engine = ['nvenc', 'amf', 'qsv'].includes(o.engine) ? o.engine : 'cpu';
  o.load = ['adem', 'cepat', 'brutal'].includes(o.load) ? o.load : 'adem';
  o.seq = !!o.seq;
  o.loop = o.loop !== false;
  o.turbo = !!o.turbo;
  return o;
}

// Preview ASLI: render beberapa detik dengan filtergraph yang SAMA persis dengan render akhir (efek, posisi, ukuran, warna, audio)
let previewFile = null;
ipcMain.handle('fx:preview', async (e, { mode, source, videos, layout, cell, song, profile, fx: fxLayers, backdrop, srcTf, srcTfs }) => {
  if (renderProcs.size) throw new Error('Render lain masih berjalan.');
  if (!PROFILES[profile]) profile = '720';
  if (!song) throw new Error('Tambahkan minimal 1 lagu ke playlist (dipakai untuk audio preview).');
  const send = (d) => { try { e.sender.send('video:progress', d); } catch { /* jendela ditutup */ } };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ponco-prev-'));
  renderCanceled = false;
  try {
    const prepared = await prepareSongs([song], tmp, send);
    const total = Math.min(6, prepared[0].dur);
    const cores = os.cpus().length;
    const enc = encodeArgs({ engine: 'cpu', profile, kf: 2, audio: true, load: 'cepat', cores });
    if (previewFile) { try { fs.unlinkSync(previewFile); } catch { /* sudah hilang */ } }
    const out = path.join(os.tmpdir(), `ponco-fxpreview-${Date.now()}.mp4`);
    const bdc = await prepareBackdrop(backdrop, profile, total, tmp, send);
    const bdRep = bdc && !bdc.ov.on;   // backdrop saja (tanpa overlay video)
    let args;
    if (mode === 'split') {
      if (!bdRep && (!source || !fs.existsSync(source))) throw new Error('Pilih video sumber dulu.');
      const c = [0, 1, 2, 3, 4].includes(cell) ? cell : 0;   // 4 = video 1 penuh
      args = buildSplitArgs({ source, cell: c, tf: (c !== 4 && srcTfs && srcTfs[c]) || srcTf, audios: [prepared[0].file], total, profile, enc, audio: true, out, bd: bdc, fx: makeFx(cellLayers(fxLayers, c), tmp, makeSegs(prepared, [song], null)) }).args;
    } else {
      if (!bdRep && (!Array.isArray(videos) || videos.length !== 4 || !videos.some(Boolean))) throw new Error('Pilih minimal 1 video.');
      for (const v of (videos || [])) if (v && !fs.existsSync(v)) throw new Error(`Video tidak ditemukan: ${path.basename(v)}`);
      args = buildArgs({ videos: videos || [], audios: [prepared[0].file], total, layout, profile, enc, audio: true, out, bd: bdc, fx: makeFx(fxLayers?.sets?.[4], tmp, makeSegs(prepared, [song], null)) }).args;
    }
    send({ phase: 'Membuat preview asli…', pct: 0 });
    await runFfmpeg(args, total, (f) => send({ phase: 'Membuat preview asli…', pct: Math.round(f * 100) }), 'cepat');
    previewFile = out;
    send({ phase: 'Selesai', pct: 100 });
    return { canceled: false, url: pathToFileURL(out).href, seconds: total };
  } catch (err) {
    if (renderCanceled) return { canceled: true };
    throw err;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
app.on('quit', () => { if (previewFile) { try { fs.unlinkSync(previewFile); } catch { /* sudah hilang */ } } });


// ---- Mesin render poncomod (OffscreenCanvas + WebCodecs di renderer): bantuan sisi main ----
let songTmp = null;
ipcMain.handle('media:prepareSongs', async (e, songs) => {
  if (!Array.isArray(songs) || !songs.length) throw new Error('Tambahkan minimal 1 lagu.');
  if (songTmp) { try { fs.rmSync(songTmp, { recursive: true, force: true }); } catch { /* sudah hilang */ } }
  songTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ponco-songs-'));
  const out = [];
  for (let i = 0; i < songs.length; i++) {
    if (songs[i].path) {
      const f = String(songs[i].path);
      if (!fs.existsSync(f)) throw new Error(`File lagu tidak ditemukan: ${path.basename(f)}`);
      out.push(f);
    } else {
      try { e.sender.send('video:progress', { phase: `Mengunduh lagu ${i + 1}/${songs.length}…`, pct: 0 }); } catch { /* jendela ditutup */ }
      const f = path.join(songTmp, `a${i}.audio`);
      await fetchToFile(songs[i].url, f);
      out.push(f);
    }
  }
  return out;
});
ipcMain.handle('media:cleanup', async () => { if (songTmp) { try { fs.rmSync(songTmp, { recursive: true, force: true }); } catch { /* sudah hilang */ } songTmp = null; } return true; });
const outFiles = new Map();
let outSeq = 0;
ipcMain.handle('out:open', async (_e, { dir, name }) => {
  if (!dir || !fs.existsSync(dir)) throw new Error('Folder simpan tidak ditemukan.');
  const file = uniquePath(dir, `${safeName(name)}.mp4`), id = ++outSeq;
  outFiles.set(id, { fd: fs.openSync(file, 'w'), file });
  return { id, path: file };
});
ipcMain.handle('out:chunk', async (_e, id, chunk) => {
  const o = outFiles.get(id); if (!o) throw new Error('Berkas keluaran tidak terbuka.');
  const buf = Buffer.from(chunk.buffer ? chunk : new Uint8Array(chunk));
  for (let off = 0; off < buf.length;) off += fs.writeSync(o.fd, buf, off, buf.length - off);   // writeSync boleh menulis sebagian: ulangi sampai tuntas
  return true;
});
ipcMain.handle('out:close', async (_e, id, keep) => {
  const o = outFiles.get(id); if (!o) return false;
  try { fs.closeSync(o.fd); } catch { /* sudah tertutup */ }
  outFiles.delete(id);
  if (!keep) { try { fs.unlinkSync(o.file); } catch { /* belum ada */ } }
  return true;
});
ipcMain.handle('file:remove', async (_e, f) => { try { if (typeof f === 'string' && /\.mp4$/i.test(f)) fs.unlinkSync(f); } catch { /* sudah hilang */ } return true; });

ipcMain.handle('video:cancel', async () => { renderCanceled = true; killAll(); return true; });
ipcMain.handle('video:reveal', async (_e, file) => { if (typeof file === 'string' && fs.existsSync(file)) shell.showItemInFolder(file); });

// Mode "Bagi": 1 video 16:9 dibagi 2×2 → N video (tiap video = 1 bagian, di-loop sepanjang lagu)
// Mode Brutal: beberapa video dirender BERSAMAAN (paralel), tanpa jeda.
ipcMain.handle('video:renderSplit', async (e, { source, jobs, songs, opts, fx: fxLayers, backdrop, srcTf, srcTfs }) => {
  if (renderProcs.size) throw new Error('Render lain masih berjalan.');
  opts = checkOpts(opts);
  const bdOn = BD.sanitize(backdrop), bdOnly = bdOn.on && !OV.sanitize(backdrop && backdrop.overlay).on;   // backdrop saja, tanpa overlay video
  if (!bdOnly && (!source || !fs.existsSync(source))) throw new Error('Video sumber tidak ditemukan.');
  if (!Array.isArray(songs) || !songs.length) throw new Error('Tambahkan minimal 1 lagu.');
  if (!Array.isArray(jobs) || !jobs.length) throw new Error('Pilih minimal 1 bagian grid.');
  const send = (d) => { try { e.sender.send('video:progress', d); } catch { /* jendela ditutup */ } };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ponco-render-'));
  renderCanceled = false;
  const files = [], state = { gpuFailed: false }, name = safeName(opts.name), loopCache = new Map();
  let realErr = null;
  try {
    const prepared = await prepareSongs(songs, tmp, send);
    const longest = Math.max(...jobs.map(j => j.order.reduce((s, i) => s + (prepared[i]?.dur || 0), 0)));
    const bdc = await prepareBackdrop(backdrop, opts.profile, longest, tmp, send);
    const conc = brutalConcurrency(opts, jobs.length), perJob = Math.max(2, Math.floor(os.cpus().length / conc));
    const frac = jobs.map(() => 0), outs = jobs.map(() => null);
    const report = (label, info) => {
      const f = frac.reduce((a, b) => a + b, 0) / jobs.length;
      send({ phase: label + speedText(f, info), pct: Math.round(f * 100) });
    };
    const runOne = async (k) => {
      const { cell, order } = jobs[k];
      const picked = order.map(i => prepared[i]).filter(Boolean);
      const total = picked.reduce((s, x) => s + x.dur, 0);
      const out = uniquePath(opts.dir, cell === 4 ? `${name}.mp4` : `${name}-${cell + 1}-${CELL_NAMES[cell].toLowerCase().replace(/\s+/g, '-')}.mp4`);
      outs[k] = out;
      const label = conc > 1 ? `Brutal: ${conc} video bersamaan (${jobs.length} total)` : `Video ${k + 1}/${jobs.length} (${CELL_NAMES[cell] || 'video penuh'})`;
      if (conc === 1 && k > 0 && opts.load === 'adem') {   // jeda singkat antar video supaya GPU/CPU sempat turun suhunya
        send({ phase: 'Jeda singkat agar PC tetap adem…', pct: Math.round(k / jobs.length * 100) });
        await sleep(4000);
        if (renderCanceled) throw new Error('Dibatalkan');
      }
      const fxc = await turboFx(makeFx(cellLayers(fxLayers, cell), tmp, makeSegs(picked, songs, order)), total, opts, tmp, send, loopCache);
      await renderJob({
        makeArgs: (enc, fast) => buildSplitArgs({ source, cell, tf: (cell !== 4 && srcTfs && srcTfs[cell]) || srcTf, audios: picked.map(x => x.file), total, profile: opts.profile, enc, audio: opts.audio, out, fast, bd: bdc, fx: fxc, turbo: opts.turbo ? TURBO_FPS : 0 }).args,
        total, opts, state, cores: perJob,
        onProgress: (f, info) => { frac[k] = f; report(label, conc === 1 ? info : null); },
        onFallback: (err) => send({ phase: err.hang ? 'GPU macet di akhir, diulang dengan CPU…' : 'GPU gagal, pindah ke CPU…', pct: Math.round(frac[k] * 100) })
      });
      frac[k] = 1; files.push(out);
    };
    // antrean: conc pekerja mengambil job berikutnya; error pertama menghentikan semuanya
    let next = 0;
    const worker = async () => {
      while (next < jobs.length && !realErr && !renderCanceled) {
        const k = next++;
        try { await runOne(k); }
        catch (err) { if (!renderCanceled && !realErr) { realErr = err; renderCanceled = true; killAll(); } throw err; }
      }
    };
    const results = await Promise.allSettled(Array.from({ length: conc }, worker));
    if (realErr) throw realErr;
    if (renderCanceled) throw new Error('Dibatalkan');
    const bad = results.find(r => r.status === 'rejected'); if (bad) throw bad.reason;
    send({ phase: 'Selesai', pct: 100 });
    return { canceled: false, files: jobs.map((_, k) => outs[k]).filter(Boolean), dir: opts.dir, gpuFailed: state.gpuFailed };
  } catch (err) {
    if (realErr) { outs.forEach(f => { try { if (f && !files.includes(f)) fs.unlinkSync(f); } catch { /* belum ada */ } }); throw realErr; }   // buang yang setengah jadi, yang sudah selesai tetap
    if (renderCanceled) { files.forEach(f => { try { fs.unlinkSync(f); } catch { /* sudah hilang */ } }); return { canceled: true }; }
    throw err;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// Mode "Susun": 4 video berbeda → 1 video grid
ipcMain.handle('video:render', async (e, { songs, videos, layout, opts, fx: fxLayers, backdrop }) => {
  if (renderProcs.size) throw new Error('Render lain masih berjalan.');
  opts = checkOpts(opts);
  if (!Array.isArray(songs) || !songs.length) throw new Error('Tambahkan minimal 1 lagu.');
  const bdOn = BD.sanitize(backdrop), bdOnly = bdOn.on && !OV.sanitize(backdrop && backdrop.overlay).on;   // backdrop saja, tanpa overlay video
  if (!bdOnly && (!Array.isArray(videos) || videos.length !== 4 || !videos.some(Boolean))) throw new Error('Pilih minimal 1 video.');
  for (const v of (videos || [])) if (v && !fs.existsSync(v)) throw new Error(`Video tidak ditemukan: ${path.basename(v)}`);
  const send = (d) => { try { e.sender.send('video:progress', d); } catch { /* jendela ditutup */ } };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ponco-render-'));
  renderCanceled = false;
  const out = uniquePath(opts.dir, `${safeName(opts.name)}.mp4`), state = { gpuFailed: false };
  try {
    const prepared = await prepareSongs(songs, tmp, send);
    const total = prepared.reduce((s, x) => s + x.dur, 0);
    const bdc = await prepareBackdrop(backdrop, opts.profile, total, tmp, send);
    const fxc = await turboFx(makeFx(fxLayers?.sets?.[4], tmp, makeSegs(prepared, songs, null)), total, opts, tmp, send, new Map());
    await renderJob({
      makeArgs: (enc, fast) => buildArgs({ videos: videos || [], bd: bdc, audios: prepared.map(x => x.file), total, layout, profile: opts.profile, enc, audio: opts.audio, out, fast, fx: fxc, turbo: opts.turbo ? TURBO_FPS : 0 }).args,
      total, opts, state,
      onProgress: (f, info) => send({ phase: 'Merender video…' + speedText(f, info), pct: Math.round(f * 100) }),
      onFallback: (err) => send({ phase: err.hang ? 'GPU macet di akhir, diulang dengan CPU…' : 'GPU gagal, pindah ke CPU…', pct: 0 })
    });
    send({ phase: 'Selesai', pct: 100 });
    return { canceled: false, files: [out], dir: opts.dir, gpuFailed: state.gpuFailed };
  } catch (err) {
    if (renderCanceled) { try { fs.unlinkSync(out); } catch { /* belum ada */ } return { canceled: true }; }
    throw err;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
