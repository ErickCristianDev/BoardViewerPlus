// BoardViewer Plus — wrapper desktop (Electron), código original.
// Abre a mesma interface web do projeto (../index.html) numa janela
// nativa. Sem nodeIntegration: a página roda isolada, como no navegador.
const { app, BrowserWindow, Menu, shell, ipcMain, dialog, screen, session } =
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
// Lógica pura de atualização (v25.10), a mesma da página/testes.
let BoardUpdate = null;
for (const p of ['./js/update.js', '../js/update.js']) {
  try { BoardUpdate = require(p); break; } catch (e) { /* tenta o outro */ }
}
// Lógica pura da biblioteca local (v25.14), a mesma da página/testes.
let BoardLibrary = null;
for (const p of ['./js/library.js', '../js/library.js']) {
  try { BoardLibrary = require(p); break; } catch (e) { /* tenta o outro */ }
}

let mainWindow = null;
let rendererReady = false;
let pendingOpenFiles = [];

// Todas as extensões que o parser reconhece (mesma lista do accept da
// página e de BoardParser.SUPPORTED_EXTENSIONS): diálogo nativo,
// associação de arquivo e abrir por argumento/duplo clique.
const BOARD_EXTENSIONS = ['brd', 'bvr', 'bv', 'bdv', 'asc', 'cad', 'gencad',
  'pcb', 'ad', 'cst', 'tvw', 'fz', 'cae', 'f2b', 'kicad_pcb', 'ipc', 'd356', '356',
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
          label: 'Verificar atualizações…',
          click: () => {
            if (mainWindow)
              mainWindow.webContents.send('bv:check-update-request');
          },
        },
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
  // Fetch da sessão do Chromium (não o do Node): respeita o proxy
  // do sistema e reaproveita cookies já validados (AcervoFS).
  const res = await session.defaultSession.fetch(u.toString(), {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ' +
        'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 ' +
        'BoardViewerPlus',
      ...(u.hostname === 'acervofs.com.br'
        ? { Referer: 'https://acervofs.com.br/boardview' } : {}),
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(30000),
  });
  // session.fetch nem sempre devolve res.url; sem ela, vale o host
  // inicial já validado acima.
  let finalHost = '';
  try { finalHost = new URL(res.url).hostname; } catch (e) { /* sem url */ }
  if (finalHost && !FETCH_HOSTS.has(finalHost) &&
      !finalHost.endsWith('.archive.org')) {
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
      // Sem estes a página não sabia que o 403 do GitHub era cota
      // esgotada nem quando ela volta (v25.14).
      'x-ratelimit-remaining': res.headers.get('x-ratelimit-remaining') || '',
      'x-ratelimit-reset': res.headers.get('x-ratelimit-reset') || '',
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

/* Biblioteca local de boardviews (v25.14): pasta do usuário (padrão
 * Documentos/BoardViewerPlus/Boardviews, ou a que ele escolher —
 * guardada em userData/library.json) com índice recursivo dos
 * arquivos suportados. Nenhum boardview vem embutido: a pasta é do
 * usuário, o app só lista, busca e abre. Todo caminho vindo da
 * página é conferido p/ ficar dentro da pasta (nada de ../). */
function libraryConfigFile() {
  return path.join(app.getPath('userData'), 'library.json');
}
function libraryDir() {
  try {
    const saved = JSON.parse(fs.readFileSync(libraryConfigFile(), 'utf8'));
    if (saved && typeof saved.dir === 'string' && saved.dir)
      return saved.dir;
  } catch (e) { /* primeira vez: pasta padrão */ }
  let docs = app.getPath('documents');
  // Linux sem XDG de documentos devolve a própria home: aí a pasta
  // padrão vira ~/Documents/BoardViewerPlus/Boardviews mesmo assim.
  if (docs === app.getPath('home')) docs = path.join(docs, 'Documents');
  return path.join(docs, 'BoardViewerPlus', 'Boardviews');
}
function saveLibraryDir(dir) {
  fs.mkdirSync(path.dirname(libraryConfigFile()), { recursive: true });
  fs.writeFileSync(libraryConfigFile(), JSON.stringify({ dir }));
}
const LIBRARY_MAX_FILES = 5000;
const LIBRARY_MAX_DEPTH = 8;
function scanLibrary(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const entries = [];
  let truncated = false;
  const walk = (current, depth) => {
    if (truncated || depth > LIBRARY_MAX_DEPTH) return;
    let items = [];
    try { items = fs.readdirSync(current, { withFileTypes: true }); }
    catch (e) { return; }
    for (const item of items) {
      if (truncated) return;
      if (item.name.startsWith('.') || item.name === 'node_modules') continue;
      const full = path.join(current, item.name);
      if (item.isDirectory()) { walk(full, depth + 1); continue; }
      if (!item.isFile()) continue;
      if (BoardLibrary && !BoardLibrary.isSupported(item.name)) continue;
      if (entries.length >= LIBRARY_MAX_FILES) { truncated = true; return; }
      try {
        const stat = fs.statSync(full);
        entries.push({
          name: item.name,
          rel: path.relative(dir, full).split(path.sep).join('/'),
          size: stat.size, mtime: stat.mtimeMs,
        });
      } catch (e) { /* arquivo sumiu no meio da varredura */ }
    }
  };
  walk(dir, 0);
  return { dir, entries, truncated };
}
function libraryPath(rel) {
  const dir = libraryDir();
  const full = path.resolve(dir, String(rel || ''));
  if (full !== dir && !full.startsWith(dir + path.sep))
    throw new Error('Arquivo fora da pasta da biblioteca.');
  return full;
}
ipcMain.handle('bv:library-list', () => scanLibrary(libraryDir()));
ipcMain.handle('bv:library-choose', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Escolher a pasta da biblioteca de boardviews',
    defaultPath: libraryDir(),
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths.length) return null;
  saveLibraryDir(result.filePaths[0]);
  return scanLibrary(result.filePaths[0]);
});
ipcMain.handle('bv:library-open', (_event, rel) => {
  const full = libraryPath(rel);
  if (!fs.statSync(full).isFile()) throw new Error('Não é um arquivo.');
  return readBoardFile(full);
});
ipcMain.handle('bv:library-import', (_event, files) => {
  const dir = libraryDir();
  fs.mkdirSync(dir, { recursive: true });
  const taken = fs.readdirSync(dir);
  const added = [];
  let skipped = 0;
  for (const file of files || []) {
    const name = BoardLibrary
      ? BoardLibrary.safeFileName(file && file.name)
      : path.basename(String((file && file.name) || ''));
    if (!name || (BoardLibrary && !BoardLibrary.isSupported(name)) ||
        !file.body) { skipped++; continue; }
    const bytes = Buffer.from(file.body);
    if (bytes.length > 80 * 1024 * 1024) { skipped++; continue; }
    const finalName = BoardLibrary
      ? BoardLibrary.uniqueName(name, taken) : name;
    fs.writeFileSync(path.join(dir, finalName), bytes);
    taken.push(finalName);
    added.push(finalName);
  }
  return { dir, added, skipped };
});
ipcMain.handle('bv:library-reveal', () => {
  const dir = libraryDir();
  fs.mkdirSync(dir, { recursive: true });
  return shell.openPath(dir);
});

/* Atualização automática / launcher (v25.10): checa a Release mais
 * recente no GitHub e baixa o pacote certo p/ este sistema.
 * AppImage troca o próprio arquivo e oferece reiniciar; Windows
 * portable/.deb/.rpm baixam e abrem o instalador/arquivo (não dá
 * p/ trocar o .exe aberto nem instalar .deb sem admin — o app
 * orienta em vez de fingir). Offline: a checagem automática falha
 * em silêncio na página. */
function updateInfo() {
  let distro = '';
  if (process.platform === 'linux') {
    try {
      const os = fs.readFileSync('/etc/os-release', 'utf8').toLowerCase();
      if (/fedora|rhel|centos|opensuse|suse/.test(os)) distro = 'rpm';
      else if (/debian|ubuntu|mint|pop|elementary/.test(os)) distro = 'deb';
    } catch (e) { /* sem os-release: pacote genérico */ }
  }
  return {
    platform: process.platform, arch: process.arch, distro,
    appImage: !!process.env.APPIMAGE,
    portable: !!process.env.PORTABLE_EXECUTABLE_FILE,
    flatpak: !!process.env.FLATPAK_ID,
    version: app.getVersion(), packaged: app.isPackaged,
  };
}
async function fetchLatestRelease() {
  const res = await fetch(BoardUpdate.API_LATEST, {
    headers: {
      'User-Agent': 'BoardViewerPlus/' + app.getVersion(),
      Accept: 'application/vnd.github+json',
    },
    signal: AbortSignal.timeout(12000),
  });
  if (res.ok) return res.json();
  // API pública sem login tem cota baixa (403): cai p/ o redirect
  // de /releases/latest, que revela a tag sem gastar cota.
  const page = await fetch(
    'https://github.com/ErickCristianDev/BoardViewerPlus/releases/latest',
    { redirect: 'manual', signal: AbortSignal.timeout(12000),
      headers: { 'User-Agent': 'BoardViewerPlus/' + app.getVersion() } });
  const location = page.headers.get('location') || '';
  const tag = (location.match(/\/tag\/(v[\d.]+)/) || [])[1];
  const fallback = tag && BoardUpdate.releaseFromTag(tag);
  if (fallback) return fallback;
  throw new Error('GitHub respondeu HTTP ' + res.status);
}
ipcMain.handle('bv:update-check', async () => {
  if (!BoardUpdate) throw new Error('Atualizador indisponível.');
  const info = updateInfo();
  const release = await fetchLatestRelease();
  return { info, result: BoardUpdate.evaluate(release, info.version, info) };
});
ipcMain.handle('bv:update-download', async (event, asset) => {
  if (!BoardUpdate) throw new Error('Atualizador indisponível.');
  const name = path.basename(String((asset && asset.name) || ''));
  const url = String((asset && asset.url) || '');
  if (!name || !/^https:\/\/github\.com\/ErickCristianDev\/BoardViewerPlus\//.test(url))
    throw new Error('Endereço de atualização não reconhecido.');
  const info = updateInfo();
  const kind = BoardUpdate.packageKind(info);
  // AppImage: baixa ao lado do atual e troca o arquivo (o processo
  // em execução segue no inode antigo até reiniciar).
  const appImagePath = process.env.APPIMAGE || '';
  const destDir = kind === 'appimage' && appImagePath
    ? path.dirname(appImagePath)
    : (process.env.PORTABLE_EXECUTABLE_DIR || app.getPath('downloads'));
  const tmpPath = path.join(destDir, '.' + name + '.download');
  const finalPath = kind === 'appimage' && appImagePath
    ? appImagePath : path.join(destDir, name);
  const res = await fetch(url, {
    headers: { 'User-Agent': 'BoardViewerPlus/' + app.getVersion() },
    redirect: 'follow', signal: AbortSignal.timeout(10 * 60 * 1000),
  });
  if (!res.ok || !res.body)
    throw new Error('Download falhou (HTTP ' + res.status + ').');
  const total = Number(res.headers.get('content-length') || 0);
  let got = 0;
  const out = fs.createWriteStream(tmpPath);
  try {
    for await (const chunk of res.body) {
      got += chunk.length;
      if (!out.write(chunk))
        await new Promise((r) => out.once('drain', r));
      if (!event.sender.isDestroyed())
        event.sender.send('bv:update-progress', got, total);
    }
    await new Promise((resolve, reject) =>
      out.end((e) => (e ? reject(e) : resolve())));
    if (total && got !== total)
      throw new Error('Download incompleto (' + got + ' de ' + total + ' bytes).');
    fs.renameSync(tmpPath, finalPath);
    if (kind === 'appimage') fs.chmodSync(finalPath, 0o755);
  } catch (e) {
    out.destroy();
    try { fs.unlinkSync(tmpPath); } catch (err) { /* já sumiu */ }
    throw e;
  }
  let opened = false;
  if (kind !== 'appimage') {
    // .deb/.rpm: abre o instalador do sistema; .exe: mostra na pasta
    // p/ fechar esta janela e abrir o novo (não roda por cima).
    if (kind === 'deb' || kind === 'rpm' || kind === 'dmg')
      opened = !(await shell.openPath(finalPath));
    if (!opened) shell.showItemInFolder(finalPath);
  }
  return { path: finalPath, kind, opened,
           canRelaunch: kind === 'appimage' };
});
ipcMain.handle('bv:update-relaunch', () => {
  app.relaunch();
  app.quit();
  return true;
});
ipcMain.handle('bv:open-external', (_event, url) => {
  const u = String(url || '');
  if (!/^https:\/\/github\.com\/ErickCristianDev\/BoardViewerPlus(\/|$)/.test(u))
    throw new Error('Endereço não permitido.');
  return shell.openExternal(u);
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
