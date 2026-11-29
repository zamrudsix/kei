const { app, BrowserWindow, ipcMain, safeStorage, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const { pathToFileURL } = require('url');
const { spawn } = require('child_process');
const { buildArgs, buildSplitArgs, CELL_NAMES, parseDuration, parseProgress } = require('./videogrid');

// pertahankan folder data lama agar API key & Library dari kampunglaguponco tidak hilang
app.setPath('userData', path.join(app.getPath('appData'), 'kampunglaguponco'));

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

/* ---------- Video Grid (render dengan ffmpeg) ---------- */
function ffmpegBin() {
  try {
    let p = require('ffmpeg-static');
    if (p) { p = p.replace('app.asar', 'app.asar.unpacked'); if (fs.existsSync(p)) return p; }
  } catch { /* pakai ffmpeg dari PATH */ }
  return 'ffmpeg';
}
let renderProc = null, renderCanceled = false;

ipcMain.handle('video:pick', async (_e, multi = true) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Pilih video', properties: multi ? ['openFile', 'multiSelections'] : ['openFile'],
    filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'] }]
  });
  if (canceled) return [];
  return filePaths.map(p => ({ path: p, name: path.basename(p), url: pathToFileURL(p).href }));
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
    send({ phase: `Mengunduh lagu ${i + 1}/${songs.length}…`, pct: 0 });
    const file = path.join(tmp, `a${i}.audio`);
    await fetchToFile(songs[i].url, file);
    if (renderCanceled) throw new Error('Dibatalkan');
    const dur = await probeDuration(file);
    if (!(dur > 0)) throw new Error('Durasi lagu tidak terbaca. Pastikan ffmpeg tersedia.');
    out.push({ file, dur });
  }
  return out;
}
function runFfmpeg(args, total, onPct) {
  return new Promise((resolve, reject) => {
    let errText = '';
    renderProc = spawn(ffmpegBin(), args, { windowsHide: true });
    renderProc.stdout.on('data', d => { const t = parseProgress(d); if (t != null) onPct(Math.min(0.99, t / total)); });
    renderProc.stderr.on('data', d => { errText = (errText + d).slice(-1500); });
    renderProc.on('error', err => reject(new Error(err.code === 'ENOENT' ? 'ffmpeg tidak ditemukan. Jalankan "npm install" (paket ffmpeg-static) atau pasang ffmpeg.' : err.message)));
    renderProc.on('close', code => { renderProc = null; code === 0 ? resolve() : reject(new Error(renderCanceled ? 'Dibatalkan' : (errText.trim() || `ffmpeg berhenti dengan kode ${code}`))); });
  });
}
const uniquePath = (dir, name) => {
  let p = path.join(dir, name), n = 2; const ext = path.extname(name), base = path.basename(name, ext);
  while (fs.existsSync(p)) p = path.join(dir, `${base}-${n++}${ext}`);
  return p;
};

ipcMain.handle('video:cancel', async () => { renderCanceled = true; if (renderProc) renderProc.kill('SIGKILL'); return true; });
ipcMain.handle('video:reveal', async (_e, file) => { if (typeof file === 'string' && fs.existsSync(file)) shell.showItemInFolder(file); });

// Mode "Potong": 1 video sumber berisi grid 2×2 → N klip (tiap klip = 1 kotak, di-loop sepanjang lagu)
ipcMain.handle('video:renderSplit', async (e, { source, jobs, songs, size }) => {
  if (renderProc) throw new Error('Render lain masih berjalan.');
  if (!source || !fs.existsSync(source)) throw new Error('Video sumber tidak ditemukan.');
  if (!Array.isArray(songs) || !songs.length) throw new Error('Tambahkan minimal 1 lagu.');
  if (!Array.isArray(jobs) || !jobs.length) throw new Error('Pilih minimal 1 klip.');
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, { title: 'Pilih folder untuk menyimpan video', properties: ['openDirectory', 'createDirectory'] });
  if (canceled || !filePaths[0]) return { canceled: true };
  const dir = filePaths[0], send = (d) => { try { e.sender.send('video:progress', d); } catch { /* jendela ditutup */ } };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ponco-render-'));
  renderCanceled = false;
  const files = [];
  try {
    const prepared = await prepareSongs(songs, tmp, send);
    for (let k = 0; k < jobs.length; k++) {
      const { cell, order } = jobs[k];
      const picked = order.map(i => prepared[i]).filter(Boolean);
      const total = picked.reduce((s, x) => s + x.dur, 0);
      const out = uniquePath(dir, `video-grid-${cell + 1}-${CELL_NAMES[cell].toLowerCase().replace(/\s+/g, '-')}.mp4`);
      const { args } = buildSplitArgs({ source, cell, audios: picked.map(x => x.file), total, size, out });
      const label = `Video ${k + 1}/${jobs.length} (${CELL_NAMES[cell]})`;
      send({ phase: label, pct: Math.round(k / jobs.length * 100) });
      await runFfmpeg(args, total, (f) => send({ phase: label, pct: Math.round((k + f) / jobs.length * 100) }));
      files.push(out);
    }
    send({ phase: 'Selesai', pct: 100 });
    return { canceled: false, files, dir };
  } catch (err) {
    if (renderCanceled) { files.forEach(f => { try { fs.unlinkSync(f); } catch { /* sudah hilang */ } }); return { canceled: true }; }
    throw err;
  } finally {
    renderProc = null;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// Mode "Susun": 4 video berbeda → 1 video grid
ipcMain.handle('video:render', async (e, { songs, videos, layout, size }) => {
  if (renderProc) throw new Error('Render lain masih berjalan.');
  if (!Array.isArray(songs) || !songs.length) throw new Error('Tambahkan minimal 1 lagu.');
  if (!Array.isArray(videos) || videos.length !== 4 || !videos.some(Boolean)) throw new Error('Pilih minimal 1 video.');
  for (const v of videos) if (v && !fs.existsSync(v)) throw new Error(`Video tidak ditemukan: ${path.basename(v)}`);
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, { title: 'Simpan video', defaultPath: 'video-grid.mp4', filters: [{ name: 'MP4', extensions: ['mp4'] }] });
  if (canceled || !filePath) return { canceled: true };
  const send = (d) => { try { e.sender.send('video:progress', d); } catch { /* jendela ditutup */ } };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ponco-render-'));
  renderCanceled = false;
  try {
    const prepared = await prepareSongs(songs, tmp, send);
    const total = prepared.reduce((s, x) => s + x.dur, 0);
    const { args } = buildArgs({ videos, audios: prepared.map(x => x.file), total, layout, size, out: filePath });
    send({ phase: 'Merender video…', pct: 0 });
    await runFfmpeg(args, total, (f) => send({ phase: 'Merender video…', pct: Math.round(f * 100) }));
    send({ phase: 'Selesai', pct: 100 });
    return { canceled: false, files: [filePath], dir: path.dirname(filePath) };
  } catch (err) {
    if (renderCanceled) { try { fs.unlinkSync(filePath); } catch { /* belum ada */ } return { canceled: true }; }
    throw err;
  } finally {
    renderProc = null;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
