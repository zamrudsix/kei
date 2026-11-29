const { app, BrowserWindow, ipcMain, safeStorage, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');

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

/* ---------- uninstall (Windows MSI) ---------- */
const regQuery = (args) => new Promise((resolve) => execFile('reg', args, { windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (_e, out) => resolve(String(out || ''))));
// cari Product Code MSI poncomodslagu di registry Uninstall
function findProductCode(text) {
  let block = [];
  const flush = () => {
    const joined = block.join('\n');
    if (/DisplayName\s+REG_SZ\s+poncomodslagu\s*$/im.test(joined)) {
      const m = /UninstallString\s+REG_(?:EXPAND_)?SZ\s+.*?(\{[0-9A-Fa-f-]{36}\})/i.exec(joined) || /\\(\{[0-9A-Fa-f-]{36}\})\s*$/m.exec(joined);
      if (m) return m[1];
    }
    block = [];
    return null;
  };
  for (const line of text.split(/\r?\n/)) {
    if (/^HKEY_/i.test(line.trim())) { const hit = flush(); if (hit) return hit; }
    block.push(line);
  }
  return flush();
}
ipcMain.handle('app:uninstall', async () => {
  if (process.platform !== 'win32') throw new Error('Uninstall otomatis hanya untuk versi Windows (MSI).');
  const { response } = await dialog.showMessageBox(mainWindow, {
    type: 'warning', buttons: ['Batal', 'Uninstall'], defaultId: 0, cancelId: 0, title: 'Uninstall poncomodslagu',
    message: 'Hapus poncomodslagu dari komputer ini?',
    detail: 'Aplikasi akan ditutup lalu dihapus lewat Windows Installer. API key dan Library lagu tetap ada di folder data (%APPDATA%\\kampunglaguponco) dan akan terpakai lagi bila kamu install ulang. Hapus folder itu secara manual jika ingin bersih total.'
  });
  if (response !== 1) return { started: false };
  let code = null;
  for (const root of ['HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall']) {
    code = findProductCode(await regQuery(['query', root, '/s', '/f', 'poncomodslagu', '/d']));
    if (code) break;
  }
  if (code) {
    spawn('msiexec.exe', ['/x', code], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
    setTimeout(() => app.quit(), 500);
    return { started: true };
  }
  // tidak ketemu (mis. dijalankan dari npm start): buka Apps & features
  await shell.openExternal('ms-settings:appsfeatures');
  return { started: false, fallback: true };
});
