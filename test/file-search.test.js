'use strict';
const assert = require('assert');
const FS = require('../js/file-search.js');

let passed = 0;
const queue = [];
function ok(name, fn) { queue.push([name, fn]); }

function jsonRes(status, body, headers) {
  return {
    ok: status >= 200 && status < 300, status,
    headers: { get: (k) => (headers || {})[k.toLowerCase()] || null },
    json: async () => body
  };
}

ok('histórico: recente primeiro, sem duplicar, com teto', () => {
  let h = [];
  h = FS.addHistory(h, 'LA-9981P');
  h = FS.addHistory(h, 'ASUS H81M-E');
  h = FS.addHistory(h, 'la-9981p');
  assert.deepStrictEqual(h, ['la-9981p', 'ASUS H81M-E']);
  for (let i = 0; i < 15; i++) h = FS.addHistory(h, 'MODELO-' + i);
  assert.strictEqual(h.length, 10);
  assert.strictEqual(FS.cleanModel('  LA-9981P   rev 1 '), 'LA-9981P rev 1');
});

ok('score e parse de árvore filtram pelo modelo e extensão', () => {
  const tree = { tree: [
    { type: 'blob', path: 'boards/LA-9981P.brd', size: 12345 },
    { type: 'blob', path: 'boards/LA-9981P-schematic.pdf', size: 999 },
    { type: 'blob', path: 'boards/OUTRA-PLACA.brd', size: 1 },
    { type: 'blob', path: 'README.md', size: 1 },
    { type: 'tree', path: 'boards', size: 0 }
  ] };
  const out = FS.parseTree('LA-9981P', 'dono/repo', 'main', tree);
  assert.strictEqual(out.length, 2);
  assert.strictEqual(out[0].name, 'LA-9981P.brd');
  assert.strictEqual(out[0].size, 12345);
  assert.strictEqual(out[0].downloadUrl,
    'https://raw.githubusercontent.com/dono/repo/main/boards/LA-9981P.brd');
  assert.strictEqual(out[1].pdf, true);
  assert.ok(FS.scorePath('LA-9981P', 'x/LA9981P.fz') >= 100);
});

ok('busca completa com mock: código 401 cai para repos+árvores', async () => {
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(url);
    if (url.includes('/search/code')) return jsonRes(401, { message: 'Requires authentication' });
    if (url.includes('/search/repositories')) return jsonRes(200, { items: [
      { full_name: 'dono/placas', default_branch: 'main', description: 'boardviews' }
    ] });
    if (url.includes('/repos/' + FS.ARCHIVE_REPO + '/git/trees/'))
      return jsonRes(200, { tree: [{ type: 'blob', path: 'README.md', size: 1 }] });
    if (url.includes('/repos/dono/placas/git/trees/')) return jsonRes(200, { tree: [
      { type: 'blob', path: 'LA-9981P/LA-9981P.bdv', size: 2048 },
      { type: 'blob', path: 'LA-9981P/LA-9981P.pdf', size: 4096 },
      { type: 'blob', path: 'NM-A271.brd', size: 10 }
    ] });
    throw new Error('url inesperada ' + url);
  };
  const out = await FS.searchGitHub('LA-9981P', fetchFn);
  assert.strictEqual(out.results.length, 2);
  assert.strictEqual(out.results[0].name, 'LA-9981P.bdv');
  assert.strictEqual(out.results[0].repo, 'dono/placas');
  assert.deepStrictEqual(out.warnings, []); // 401 do code search não vira aviso
  assert.ok(calls.some(u => u.includes('extension%3Abrd') || u.includes('extension:brd')));
});

ok('rate limit vira aviso claro e não derruba a busca', async () => {
  const fetchFn = async (url) => {
    if (url.includes('/search/')) return jsonRes(403, { message: 'rate limit' },
      { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1798664400' });
    return jsonRes(200, { tree: [] });
  };
  const out = await FS.searchGitHub('LA-9981P', fetchFn);
  assert.strictEqual(out.results.length, 0);
  assert.ok(out.warnings.some(w => /Limite da API/.test(w)));
});

ok('sem internet: aviso claro', async () => {
  const out = await FS.searchGitHub('LA-9981P', async () => { throw new Error('offline'); });
  assert.ok(out.warnings.some(w => /Sem internet/.test(w)));
});

ok('download com progresso e limite de tamanho', async () => {
  const data = new Uint8Array([1, 2, 3, 4, 5]);
  let sent = false;
  const fetchFn = async () => ({
    ok: true, status: 200,
    headers: { get: () => String(data.length) },
    body: { getReader: () => ({ read: async () => {
      if (sent) return { done: true };
      sent = true; return { done: false, value: data };
    }, cancel: () => {} }) }
  });
  const progress = [];
  const dl = await FS.downloadFile(
    { name: 'LA-9981P.bdv', downloadUrl: 'https://raw.githubusercontent.com/x', size: 5 },
    fetchFn, (got, total) => progress.push([got, total]));
  assert.deepStrictEqual(Array.from(dl.bytes), [1, 2, 3, 4, 5]);
  assert.deepStrictEqual(progress, [[5, 5]]);

  await assert.rejects(
    FS.downloadFile({ name: 'grande.brd', downloadUrl: 'x', size: 999999999 }, fetchFn),
    /muito grande/);
  await assert.rejects(
    FS.downloadFile({ name: 'x.brd', downloadUrl: 'x', size: null },
      async () => { throw new Error('offline'); }),
    /Sem internet/);
});

ok('formatSize e rawUrl com escape', () => {
  assert.strictEqual(FS.formatSize(512), '512 B');
  assert.strictEqual(FS.formatSize(2048), '2 KB');
  assert.strictEqual(FS.formatSize(1572864), '1,5 MB');
  assert.strictEqual(FS.formatSize(null), '');
  assert.ok(FS.rawUrl('a/b', 'main', 'pasta com espaço/LA 1.brd')
    .includes('pasta%20com%20espa%C3%A7o/LA%201.brd'));
});

(async () => {
  for (const [name, fn] of queue) { await fn(); passed++; console.log('ok -', name); }
  console.log(passed + ' testes de busca de arquivos passaram');
})().catch((e) => { console.error(e); process.exit(1); });
