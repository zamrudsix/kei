const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('composer', {
  listKeys: () => ipcRenderer.invoke('keys:list'),
  addKey: (key) => ipcRenderer.invoke('keys:add', key),
  removeKey: (id) => ipcRenderer.invoke('keys:remove', id),
  activateKey: (id) => ipcRenderer.invoke('keys:activate', id),
  keyCredits: (id) => ipcRenderer.invoke('keys:credits', id),
  kieRequest: (payload) => ipcRenderer.invoke('kie:request', payload),
  uploadAudio: (payload) => ipcRenderer.invoke('audio:upload', payload),
  pickVideos: (multi = true) => ipcRenderer.invoke('video:pick', multi),
  pickImages: (split = true) => ipcRenderer.invoke('image:pick', !!split),
  onImageProgress: (cb) => ipcRenderer.on('image:progress', (_e, d) => cb(d)),
  pickAudio: () => ipcRenderer.invoke('audio:pick'),
  previewFx: (payload) => ipcRenderer.invoke('fx:preview', payload),
  pickDir: () => ipcRenderer.invoke('video:pickDir'),
  detectGpu: () => ipcRenderer.invoke('video:detect'),
  renderSplit: (payload) => ipcRenderer.invoke('video:renderSplit', payload),
  renderVideo: (payload) => ipcRenderer.invoke('video:render', payload),
  cancelRender: () => ipcRenderer.invoke('video:cancel'),
  revealFile: (file) => ipcRenderer.invoke('video:reveal', file),
  onRenderProgress: (cb) => ipcRenderer.on('video:progress', (_e, d) => cb(d)),
  download: (url, name) => ipcRenderer.invoke('file:download', url, name),
  openExternal: (url) => ipcRenderer.invoke('open:external', url)
});
