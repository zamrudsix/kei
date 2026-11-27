const { app, BrowserWindow, ipcMain, safeStorage, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;
const secretFile = () => path.join(app.getPath('userData'), 'kie-key.bin');

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1450,
    height: 960,
    minWidth: 1050,
    minHeight: 720,
    backgroundColor: '#090b11',
    title: 'AI Music Composer',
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

ipcMain.handle('key:save', async (_event, key) => {
  if (typeof key !== 'string' || !key.trim()) throw new Error('API key kosong.');
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Penyimpanan terenkripsi Windows tidak tersedia.');
  fs.mkdirSync(path.dirname(secretFile()), { recursive: true });
  fs.writeFileSync(secretFile(), safeStorage.encryptString(key.trim()));
  return true;
});
ipcMain.handle('key:status', async () => fs.existsSync(secretFile()));
ipcMain.handle('key:clear', async () => { if (fs.existsSync(secretFile())) fs.unlinkSync(secretFile()); return true; });
ipcMain.handle('kie:request', async (_event, { endpoint, method = 'GET', body }) => {
  if (!fs.existsSync(secretFile())) throw new Error('Masukkan Kie.ai API Key terlebih dahulu melalui Pengaturan.');
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Penyimpanan terenkripsi tidak tersedia.');
  const key = safeStorage.decryptString(fs.readFileSync(secretFile()));
  const url = `https://api.kie.ai${endpoint}`;
  const response = await fetch(url, {
    method,
    headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || (typeof data.code === 'number' && data.code !== 200)) {
    throw new Error(data.msg || `Kie.ai mengembalikan HTTP ${response.status}`);
  }
  return data;
});
ipcMain.handle('file:download', async (_event, url, suggestedName) => {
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
ipcMain.handle('open:external', async (_event, url) => {
  if (typeof url === 'string' && /^https:\/\//i.test(url)) return shell.openExternal(url);
});
