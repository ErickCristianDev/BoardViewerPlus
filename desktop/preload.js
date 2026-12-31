// BoardViewer Plus — ponte segura página <-> processo principal.
// Expõe só a busca pública de boardview/esquemático (hosts na lista
// branca do main.js), para a busca dentro do app não esbarrar em CORS.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bvDesktop', {
  // Diálogo nativo + abrir por argumento/duplo clique (main.js lê os
  // bytes; a página recebe nome+conteúdo e usa o mesmo openFiles).
  openDialog: () => ipcRenderer.invoke('bv:open-dialog'),
  onOpenFiles: (cb) => {
    const listener = (_event, files) => cb(files);
    ipcRenderer.on('bv:open-files', listener);
    return () => ipcRenderer.removeListener('bv:open-files', listener);
  },
  onOpenDialogRequest: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('bv:open-dialog-request', listener);
    return () => ipcRenderer.removeListener('bv:open-dialog-request', listener);
  },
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
  // Atualização automática (v25.10): checar/baixar/reiniciar, com o
  // main validando que o download vem da release do projeto.
  updateCheck: () => ipcRenderer.invoke('bv:update-check'),
  updateDownload: (asset) => ipcRenderer.invoke('bv:update-download', asset),
  updateRelaunch: () => ipcRenderer.invoke('bv:update-relaunch'),
  openExternal: (url) => ipcRenderer.invoke('bv:open-external', String(url)),
  onUpdateProgress: (cb) => {
    const listener = (_event, got, total) => cb(got, total);
    ipcRenderer.on('bv:update-progress', listener);
    return () => ipcRenderer.removeListener('bv:update-progress', listener);
  },
  onCheckUpdateRequest: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('bv:check-update-request', listener);
    return () => ipcRenderer.removeListener('bv:check-update-request', listener);
  },
  // Biblioteca local de boardviews (v25.14): pasta do usuário com
  // índice recursivo, abrir com clique e importar arrastando. O
  // main valida que todo caminho fica dentro da pasta escolhida.
  libraryList: () => ipcRenderer.invoke('bv:library-list'),
  libraryChoose: () => ipcRenderer.invoke('bv:library-choose'),
  libraryOpen: (rel) => ipcRenderer.invoke('bv:library-open', String(rel)),
  libraryImport: (files) => ipcRenderer.invoke('bv:library-import', files),
  libraryReveal: () => ipcRenderer.invoke('bv:library-reveal'),
});
