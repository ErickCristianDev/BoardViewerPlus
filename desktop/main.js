// BoardViewer Plus — wrapper desktop (Electron), código original.
// Abre a mesma interface web do projeto (../index.html) numa janela
// nativa. Sem nodeIntegration: a página roda isolada, como no navegador.
const { app, BrowserWindow, Menu, shell, ipcMain, dialog, screen } =
  require('electron');
const fs = require('fs');
const path = require('path');
const { downloadAcervo } = require('./acervo-download');
// Lógica pura de layout (painéis + janela), a mesma da página/testes.
// Dev: ../js/layout.js; empacotado: js/layout.js ao lado do main.js.
let BoardLayout = null;
for (const p of ['./js/layout.js', '../js/layout.js']) {
  try { BoardLayout = require(p); break; } catch (e) { /* tenta o outro */ }
}

let mainWindow = null;
let rendererReady = false;
let pendingOpenFiles = [];

// Todas as extensões que o parser reconhece (mesma lista do accept da
// página e de BoardParser.SUPPORTED_EXTENSIONS): diálogo nativo,
// associação de arquivo e abrir por argumento/duplo clique.
const BOARD_EXTENSIONS = ['brd', 'bvr', 'bv', 'bdv', 'asc', 'cad', 'gencad',
  'pcb', 'ad', 'cst', 'fz', 'cae', 'f2b', 'kicad_pcb', 'ipc', 'd356', '356',
  'pos', 'csv', 'txt', 'gbr', 'ger', 'pho', 'art', 'gtl', 'gbl', 'gts',
  'gbs', 'gto', 'gbo', 'gtp', 'gbp', 'gm1', 'gko', 'oln', 'gml', 'gpi',
  'gpb', 'gpt', 'top', 'bot', 'smt', 'smb', 'sst', 'ssb', 'cmp', 'sol',
  'stc', 'sts', 'plc', 'pls', 'drl', 'xln', 'exc', 'nc', 'ncd', 'tap', 'drd'];

function readBoardFile(filePath) {
  const body = fs.readFileSync(filePath);
  return { name: path.basename(filePath),
    body: body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) };
}
function sendOpenFiles(filePaths) {
  const files = [];
  for (const fp of filePaths || []) {
    try { if (fs.statSync(fp).isFile()) files.push(readBoardFile(fp)); }
    catch (e) { /* caminho inválido no argumento: ignora */ }
  }
  if (!files.length) return;
  if (mainWindow && rendererReady && !mainWindow.webContents.isDestroyed())
    mainWindow.webContents.send('bv:open-files', files);
  else pendingOpenFiles.push(...files);
}
function filesFromArgv(argv) {
  // Ignora flags e o próprio executável/script; o resto que existir em
  // disco é arquivo p/ abrir (duplo clique no Windows/Linux, terminal).
  return (argv || []).slice(app.isPackaged ? 1 : 2)
    .filter((a) => a && !a.startsWith('-') && fs.existsSync(a));
}

/* Tamanho/posição/maximizada da janela lembrados entre sessões
 * (v27, estilo navegador), em userData/window-state.json. Posição
 * fora de qualquer monitor atual é descartada e a janela nasce
 * centralizada — ver sanitizeWindowState em js/layout.js. */
function windowStateFile() {
  return path.join(app.getPath('userData'), 'window-state.json');
}
function loadWindowState() {
  let raw = null;
  try { raw = JSON.parse(fs.readFileSync(windowStateFile(), 'utf8')); }
  catch (e) { /* primeira vez ou arquivo ilegível: padrão */ }
  const displays = screen.getAllDisplays().map((d) => d.workArea);
  if (BoardLayout) return BoardLayout.sanitizeWindowState(raw, displays);
  return { x: null, y: null, width: 1400, height: 900, maximized: false };
}
let saveWindowTimer = null;
function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  clearTimeout(saveWindowTimer);
  saveWindowTimer = setTimeout(() => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const bounds = mainWindow.getNormalBounds();
    const state = { x: bounds.x, y: bounds.y, width: bounds.width,
      height: bounds.height, maximized: mainWindow.isMaximized() };
    try {
      fs.mkdirSync(path.dirname(windowStateFile()), { recursive: true });
      fs.writeFileSync(windowStateFile(), JSON.stringify(state));
    } catch (e) { /* sem permissão p/ salvar: vale só nesta sessão */ }
  }, 300);
}

function createWindow() {
  const winState = loadWindowState();
  mainWindow = new BrowserWindow({
    width: winState.width,
    height: winState.height,
    ...(winState.x != null ? { x: winState.x, y: winState.y } : {}),
    minWidth: BoardLayout ? BoardLayout.WIN.minWidth : 760,
    minHeight: BoardLayout ? BoardLayout.WIN.minHeight : 520,
    title: 'BoardViewer Plus',
    backgroundColor: '#0b0e13',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  // Em desenvolvimento o index.html fica um nível acima (raiz do repo);
  // no app empacotado ele é copiado para a raiz do pacote (ver "files"
  // no package.json). Tentamos os dois lugares.
  const candidates = [
    path.join(__dirname, '..', 'index.html'),
    path.join(__dirname, 'index.html'),
  ];
  const indexHtml = candidates.find((p) => fs.existsSync(p)) || candidates[0];
  mainWindow.loadFile(indexHtml);
  if (winState.maximized) mainWindow.maximize();
  mainWindow.on('resize', saveWindowState);
  mainWindow.on('move', saveWindowState);
  mainWindow.on('maximize', saveWindowState);
  mainWindow.on('unmaximize', saveWindowState);
  mainWindow.on('close', () => {
    clearTimeout(saveWindowTimer);
    if (mainWindow && !mainWindow.isDestroyed()) {
      const bounds = mainWindow.getNormalBounds();
      try {
        fs.mkdirSync(path.dirname(windowStateFile()), { recursive: true });
        fs.writeFileSync(windowStateFile(), JSON.stringify({
          x: bounds.x, y: bounds.y, width: bounds.width,
          height: bounds.height, maximized: mainWindow.isMaximized(),
        }));
      } catch (e) { /* idem */ }
    }
  });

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

  mainWindow.webContents.once('did-finish-load', () => {
    rendererReady = true;
    if (pendingOpenFiles.length) {
      mainWindow.webContents.send('bv:open-files', pendingOpenFiles);
      pendingOpenFiles = [];
    }
  });
  mainWindow.on('closed', () => { mainWindow = null; rendererReady = false; });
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
            if (mainWindow) mainWindow.webContents.send('bv:open-dialog-request');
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

// Diálogo nativo de abrir (Windows/Linux/macOS iguais): filtro com
// todas as extensões suportadas + "Todos os arquivos" p/ renomeado —
// a detecção por conteúdo do parser decide. Devolve nome+bytes.
ipcMain.handle('bv:open-dialog', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Abrir arquivo de placa',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Arquivos de placa (boardview)', extensions: BOARD_EXTENSIONS },
      { name: 'Todos os arquivos', extensions: ['*'] },
    ],
  });
  if (result.canceled) return [];
  return result.filePaths.map(readBoardFile);
});

// Instância única: duplo clique num segundo arquivo reaproveita a
// janela aberta (Windows e Linux/AppImage) em vez de abrir outra.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
    sendOpenFiles(filesFromArgv(argv));
  });
  app.on('open-file', (event, filePath) => { // macOS
    event.preventDefault();
    sendOpenFiles([filePath]);
  });
  app.whenReady().then(() => {
    buildMenu();
    createWindow();
    sendOpenFiles(filesFromArgv(process.argv));
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
