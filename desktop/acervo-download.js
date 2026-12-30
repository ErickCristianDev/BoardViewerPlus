// BoardViewer Plus — download do AcervoFS pelo fluxo de um navegador.
//
// O endpoint /baixar/<id> fica atrás da verificação anti-bot do
// Cloudflare: um fetch "pelado" (mesmo com User-Agent/Referer de
// navegador) recebe HTTP 403 "Just a moment...". Num navegador de
// verdade a verificação roda na página e libera o download. Por isso:
//   1. tentamos a sessão do app (cookies já validados numa vez
//      anterior liberam direto, sem janela);
//   2. se vier a verificação, abrimos a página do arquivo numa janela
//      do próprio app, clicamos no botão Baixar como o usuário faria
//      e, se a verificação pedir interação, a janela fica visível
//      para o usuário concluir — nada é contornado.
// O arquivo baixado é lido e devolvido para abrir no visualizador.
const { app, BrowserWindow, session } = require('electron');
const fs = require('fs');
const path = require('path');

const MAX_BYTES = 80 * 1024 * 1024;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

function validate(downloadUrl, pageUrl) {
  const d = new URL(downloadUrl);
  const p = new URL(pageUrl);
  if (d.protocol !== 'https:' || d.hostname !== 'acervofs.com.br' ||
      !/^\/baixar\/\d+$/.test(d.pathname)) {
    throw new Error('URL de download do AcervoFS inválida.');
  }
  if (p.protocol !== 'https:' || p.hostname !== 'acervofs.com.br' ||
      !/^\/boardview\//.test(p.pathname)) {
    throw new Error('Página do arquivo do AcervoFS inválida.');
  }
  return { downloadUrl: d.toString(), pageUrl: p.toString(),
    downloadPath: d.pathname };
}

function filenameFrom(headers, fallback) {
  const cd = headers && headers.get ? headers.get('content-disposition') : '';
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd || '');
  if (m) { try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; } }
  return fallback || 'boardview';
}

/* Tentativa silenciosa na sessão do app: visita a página do arquivo
   (cookies da sessão) e baixa com o Referer dela, seguindo redirects.
   Só devolve bytes se for arquivo de verdade — página de verificação
   (HTML 403) devolve null para cair no fluxo com janela. */
async function trySessionFetch(ses, urls) {
  const headers = {
    'User-Agent': UA,
    'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
  };
  try {
    await ses.fetch(urls.pageUrl, { headers: {
      ...headers, Accept: 'text/html,application/xhtml+xml' } });
    const res = await ses.fetch(urls.downloadUrl, { headers: {
      ...headers,
      Accept: 'application/octet-stream,*/*',
      Referer: urls.pageUrl,
    }, redirect: 'follow' });
    if (!res.ok) return null;
    const type = res.headers.get('content-type') || '';
    const body = Buffer.from(await res.arrayBuffer());
    if (body.length > MAX_BYTES) throw new Error('Arquivo muito grande.');
    if (/text\/html/i.test(type) &&
        /just a moment|security verification|challenges\.cloudflare/i
          .test(body.toString('utf8', 0, 4096))) return null;
    return { filename: filenameFrom(res.headers), body };
  } catch (e) {
    if (/muito grande/.test(e.message)) throw e;
    return null;
  }
}

/* Fluxo com janela: página do arquivo -> clique em Baixar ->
   verificação do Cloudflare (visível se precisar do usuário) ->
   download capturado e lido. */
function downloadViaWindow(urls, opts) {
  const timeoutMs = opts.timeoutMs || 180000;
  return new Promise((resolve, reject) => {
    const ses = session.defaultSession;
    const tmpFile = path.join(app.getPath('temp'),
      'boardviewerplus-acervo-' + Date.now() + '.bin');
    const win = new BrowserWindow({
      parent: opts.parent || undefined,
      show: false, width: 1024, height: 760,
      title: 'AcervoFS — baixar boardview',
      webPreferences: { nodeIntegration: false, contextIsolation: true,
        sandbox: true, session: ses },
    });
    win.webContents.setUserAgent(UA);
    let settled = false;
    let downloading = false;

    const timer = setTimeout(() => finish(new Error(
      'A verificação de segurança do AcervoFS não concluiu a tempo. ' +
      'Tente de novo; se a janela de verificação abrir, conclua nela.')),
      timeoutMs);
    const showTimer = setTimeout(() => { if (!downloading) show(); }, 6000);

    function show() {
      if (win.isDestroyed()) return;
      win.setTitle('AcervoFS — conclua a verificação para baixar');
      win.show(); win.focus();
    }
    function finish(err, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer); clearTimeout(showTimer);
      ses.removeListener('will-download', onDownload);
      if (!win.isDestroyed()) win.close();
      if (err) { fs.unlink(tmpFile, () => {}); reject(err); }
      else resolve(value);
    }
    function onDownload(event, item) {
      let host = '';
      try { host = new URL(item.getURL()).hostname; } catch (e) { /* ok */ }
      if (host !== 'acervofs.com.br') return;
      downloading = true;
      if (!win.isDestroyed()) win.hide();
      if (item.getTotalBytes() > MAX_BYTES) {
        item.cancel();
        finish(new Error('Arquivo muito grande.'));
        return;
      }
      item.setSavePath(tmpFile);
      item.on('updated', () => {
        if (item.getReceivedBytes() > MAX_BYTES) {
          item.cancel();
          finish(new Error('Arquivo muito grande.'));
        } else if (opts.onProgress) {
          opts.onProgress(item.getReceivedBytes(), item.getTotalBytes());
        }
      });
      item.on('done', (e, state) => {
        if (state !== 'completed') {
          finish(new Error('Download interrompido (' + state + '). Tente de novo.'));
          return;
        }
        fs.readFile(tmpFile, (err, body) => {
          fs.unlink(tmpFile, () => {});
          if (err) finish(new Error('Não consegui ler o arquivo baixado.'));
          else finish(null, { filename: item.getFilename(), body });
        });
      });
    }
    ses.on('will-download', onDownload);
    win.on('closed', () => finish(new Error(
      'Janela de download fechada antes de concluir. Tente de novo.')));

    // Se cair na página de verificação, mostra a janela pro usuário.
    win.webContents.on('did-finish-load', async () => {
      try {
        const info = await win.webContents.executeJavaScript(
          '({t: document.title, txt: document.body ? ' +
          'document.body.innerText.slice(0, 400) : ""})');
        if (/just a moment/i.test(info.t) ||
            /security verification|verifies you are not a bot/i.test(info.txt)) {
          show();
        }
      } catch (e) { /* página trocando */ }
    });

    (async () => {
      try {
        await win.loadURL(urls.pageUrl);
      } catch (e) { /* segue: tenta o download direto */ }
      if (settled) return;
      const clicked = await win.webContents.executeJavaScript(
        '(() => { const a = document.querySelector(' +
        JSON.stringify('a[href="' + urls.downloadPath + '"]') +
        '); if (a) { a.click(); return true; } return false; })()'
      ).catch(() => false);
      if (!clicked && !settled) {
        await win.loadURL(urls.downloadUrl,
          { httpReferrer: urls.pageUrl }).catch(() => {});
      }
    })();
  });
}

async function downloadAcervo(downloadUrl, pageUrl, opts) {
  opts = opts || {};
  const urls = validate(downloadUrl, pageUrl);
  const ses = session.defaultSession;
  ses.setUserAgent(UA);
  const fast = await trySessionFetch(ses, urls);
  if (fast) return fast;
  return downloadViaWindow(urls, opts);
}

module.exports = { downloadAcervo, validate, MAX_BYTES };
