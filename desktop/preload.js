// BoardViewer Plus — ponte segura página <-> processo principal.
// Expõe só a busca pública de boardview/esquemático (hosts na lista
// branca do main.js), para a busca dentro do app não esbarrar em CORS.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bvDesktop', {
  fetch: (url) => ipcRenderer.invoke('bv:fetch', String(url)),
  // Download do AcervoFS pelo fluxo do navegador (a fonte exige a
  // verificação anti-bot que um fetch comum não passa).
  downloadAcervo: (downloadUrl, pageUrl) =>
    ipcRenderer.invoke('bv:download-acervo', String(downloadUrl), String(pageUrl)),
  onDownloadProgress: (cb) => {
    const listener = (_event, got, total) => cb(got, total);
    ipcRenderer.on('bv:download-progress', listener);
    return () => ipcRenderer.removeListener('bv:download-progress', listener);
  },
});
