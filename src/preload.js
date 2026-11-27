const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('composer', {
  saveKey: (key) => ipcRenderer.invoke('key:save', key),
  keyStatus: () => ipcRenderer.invoke('key:status'),
  clearKey: () => ipcRenderer.invoke('key:clear'),
  kieRequest: (payload) => ipcRenderer.invoke('kie:request', payload),
  download: (url, name) => ipcRenderer.invoke('file:download', url, name),
  openExternal: (url) => ipcRenderer.invoke('open:external', url)
});
