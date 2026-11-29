const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('composer', {
  listKeys: () => ipcRenderer.invoke('keys:list'),
  addKey: (key) => ipcRenderer.invoke('keys:add', key),
  removeKey: (id) => ipcRenderer.invoke('keys:remove', id),
  activateKey: (id) => ipcRenderer.invoke('keys:activate', id),
  keyCredits: (id) => ipcRenderer.invoke('keys:credits', id),
  kieRequest: (payload) => ipcRenderer.invoke('kie:request', payload),
  uploadAudio: (payload) => ipcRenderer.invoke('audio:upload', payload),
  fetchAudio: (url) => ipcRenderer.invoke('audio:fetch', url),
  saveLocal: (payload) => ipcRenderer.invoke('audio:saveLocal', payload),
  download: (url, name) => ipcRenderer.invoke('file:download', url, name),
  openExternal: (url) => ipcRenderer.invoke('open:external', url)
});
