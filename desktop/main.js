// BoardViewer Plus — wrapper desktop (Electron), código original.
// Abre a mesma interface web do projeto (../index.html) numa janela
// nativa. Sem nodeIntegration: a página roda isolada, como no navegador.
const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
const path = require('path');
const { downloadAcervo } = require('./acervo-download');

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
      preload: path.join(__dirname, 'preload.js'),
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

// Busca pública de boardview/esquemático feita pelo processo principal
// (sem CORS), só nos hosts das fontes públicas conhecidas e com teto
// de tamanho. Nada de login/paywall: só conteúdo público.
const FETCH_HOSTS = new Set([
  'acervofs.com.br', 'enginerys.com', 'archive.org',
  'api.github.com', 'raw.githubusercontent.com',
]);
ipcMain.handle('bv:fetch', async (_event, url) => {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !FETCH_HOSTS.has(u.hostname)) {
    throw new Error('Host não permitido: ' + u.hostname);
  }
  const res = await fetch(u, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ' +
        'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 ' +
        'BoardViewerPlus',
      ...(u.hostname === 'acervofs.com.br'
        ? { Referer: 'https://acervofs.com.br/boardview' } : {}),
    },
    redirect: 'follow',
  });
  const finalHost = new URL(res.url).hostname;
  if (!FETCH_HOSTS.has(finalHost) && !finalHost.endsWith('.archive.org')) {
    throw new Error('Redirecionamento para host não permitido: ' + finalHost);
  }
  const len = Number(res.headers.get('content-length') || 0);
  if (len > 80 * 1024 * 1024) throw new Error('Arquivo muito grande.');
  const body = await res.arrayBuffer();
  if (body.byteLength > 80 * 1024 * 1024) throw new Error('Arquivo muito grande.');
  return {
    status: res.status,
    headers: {
      'content-type': res.headers.get('content-type') || '',
      'content-length': String(body.byteLength),
      'content-disposition': res.headers.get('content-disposition') || '',
    },
    body,
  };
});

// Download do AcervoFS: a fonte protege /baixar/<id> com verificação
// anti-bot, então baixa pelo fluxo do navegador (sessão + janela de
// verificação quando precisa) e devolve os bytes pra abrir no app.
ipcMain.handle('bv:download-acervo', async (event, downloadUrl, pageUrl) => {
  const { filename, body } = await downloadAcervo(
    String(downloadUrl), String(pageUrl), {
      parent: mainWindow,
      onProgress: (got, total) => {
        if (!event.sender.isDestroyed())
          event.sender.send('bv:download-progress', got, total);
      },
    });
  return {
    status: 200, filename,
    headers: { 'content-length': String(body.length) },
    body: body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
  };
});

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
