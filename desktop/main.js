// BoardViewer Plus — wrapper desktop (Electron), código original.
// Abre a mesma interface web do projeto (../index.html) numa janela
// nativa. Sem nodeIntegration: a página roda isolada, como no navegador.
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'BoardViewer Plus',
    backgroundColor: '#0b0e13',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  // Em desenvolvimento o index.html fica um nível acima (raiz do repo);
  // no app empacotado ele é copiado para a raiz do pacote (ver "files"
  // no package.json). Tentamos os dois lugares.
  const fs = require('fs');
  const candidates = [
    path.join(__dirname, '..', 'index.html'),
    path.join(__dirname, 'index.html'),
  ];
  const indexHtml = candidates.find((p) => fs.existsSync(p)) || candidates[0];
  mainWindow.loadFile(indexHtml);

  // Links externos abrem no navegador padrão, não dentro do app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
    }
  });

  mainWindow.on('closed', () => { mainWindow = null; });
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'Arquivo',
      submenu: [
        {
          label: 'Abrir arquivo de placa…',
          accelerator: 'CmdOrCtrl+O',
          // Dispara o input de arquivo da própria página: o diálogo
          // nativo de seleção e o parser continuam sendo os da web.
          click: () => {
            if (mainWindow) {
              mainWindow.webContents.executeJavaScript(
                "document.getElementById('fileInput').click()"
              ).catch(() => {});
            }
          },
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit', label: 'Sair' },
      ],
    },
    {
      label: 'Editar',
      submenu: [
        { role: 'undo', label: 'Desfazer' },
        { role: 'redo', label: 'Refazer' },
        { type: 'separator' },
        { role: 'cut', label: 'Recortar' },
        { role: 'copy', label: 'Copiar' },
        { role: 'paste', label: 'Colar' },
        { role: 'selectAll', label: 'Selecionar tudo' },
      ],
    },
    {
      label: 'Exibir',
      submenu: [
        { role: 'reload', label: 'Recarregar' },
        { role: 'togglefullscreen', label: 'Tela cheia' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Zoom padrão' },
        { role: 'zoomIn', label: 'Aproximar' },
        { role: 'zoomOut', label: 'Afastar' },
      ],
    },
    {
      label: 'Ajuda',
      submenu: [
        {
          label: 'BoardViewer Plus no GitHub',
          click: () => shell.openExternal('https://github.com/ErickCristianDev/BoardViewerPlus'),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(() => {
  buildMenu();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
