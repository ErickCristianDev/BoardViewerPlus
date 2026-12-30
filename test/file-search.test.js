'use strict';
const assert = require('assert');
const { buildSearches, addHistory, cleanModel, ARCHIVE_REPO } = require('../js/file-search.js');

let passed = 0;
function ok(name, fn) { fn(); passed++; console.log('ok -', name); }

ok('modelo vazio não gera busca', () => {
  assert.deepStrictEqual(buildSearches(''), []);
  assert.deepStrictEqual(buildSearches('   '), []);
});

ok('buscas prontas incluem GitHub código/repos, acervo e web', () => {
  const s = buildSearches('ASUS H81M-E');
  const ids = s.map(x => x.id);
  assert.deepStrictEqual(ids, ['github-code', 'github-repos', 'archive', 'archive-repo', 'web-schematic', 'web-boardview']);
  const code = decodeURIComponent(s[0].url);
  assert.ok(code.includes('"ASUS H81M-E"'));
  for (const ext of ['brd', 'bdv', 'fz', 'cad', 'bvr']) assert.ok(code.includes('path:*.' + ext), ext);
  assert.ok(s[0].url.includes('type=code'));
  assert.ok(s[1].url.includes('type=repositories'));
  assert.ok(decodeURIComponent(s[2].url).includes('repo:' + ARCHIVE_REPO));
  assert.strictEqual(s[3].url, 'https://github.com/' + ARCHIVE_REPO);
  assert.ok(decodeURIComponent(s[4].url).includes('schematic pdf'));
  s.forEach(x => assert.ok(x.url.startsWith('https://'), x.id));
});

ok('modelo é limpo e escapado na URL', () => {
  assert.strictEqual(cleanModel('  LA-9981P   rev 1 '), 'LA-9981P rev 1');
  const s = buildSearches('A&B "x"');
  assert.ok(!s[0].url.includes('A&B'));
  assert.ok(!decodeURIComponent(s[0].url).includes('"x"'));
});

ok('histórico: recente primeiro, sem duplicar, com teto', () => {
  let h = [];
  h = addHistory(h, 'LA-9981P');
  h = addHistory(h, 'ASUS H81M-E');
  h = addHistory(h, 'la-9981p');
  assert.deepStrictEqual(h, ['la-9981p', 'ASUS H81M-E']);
  for (let i = 0; i < 15; i++) h = addHistory(h, 'MODELO-' + i);
  assert.strictEqual(h.length, 10);
  assert.strictEqual(h[0], 'MODELO-14');
  assert.deepStrictEqual(addHistory(h, '  '), h);
});

console.log(passed + ' testes de busca de arquivos passaram');
