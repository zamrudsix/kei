const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('composer', {
  listKeys: () => ipcRenderer.invoke('keys:list'),
  addKey: (key) => ipcRenderer.invoke('keys:add', key),
  removeKey: (id) => ipcRenderer.invoke('keys:remove', id),
  activateKey: (id) => ipcRenderer.invoke('keys:activate', id),
  keyCredits: (id) => ipcRenderer.invoke('keys:credits', id),
  kieRequest: (payload) => ipcRenderer.invoke('kie:request', payload),
  uploadAudio: (payload) => ipcRenderer.invoke('audio:upload', payload),
  download: (url, name) => ipcRenderer.invoke('file:download', url, name),
  uninstall: () => ipcRenderer.invoke('app:uninstall'),
  openExternal: (url) => ipcRenderer.invoke('open:external', url)
});
