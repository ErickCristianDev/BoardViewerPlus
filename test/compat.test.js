/* Testes dos modelos compatíveis com a placa (js/compat.js) — v25.16 */
'use strict';
const assert = require('assert');
const C = require('../js/compat.js');

// arquivo real do Erick: ThinkPad T14/T16, códigos LCFC no nome
const tvw = 'LENOVO_ThinkPad_T14_Gen_3_T16_Gen_1_LCFC_JT4C0_JT6C0_' +
  'JP4C0_JP6C0_BOARDVIEW_BDV__.TVW__BOARDVIEW_BDV__.TVW___0_kmnp.tvw';
const id = C.identify(tvw);
assert.strictEqual(id.brand, 'Lenovo');
assert.strictEqual(id.oem, 'LCFC');
assert.deepStrictEqual(id.codes, ['JT4C0', 'JT6C0', 'JP4C0', 'JP6C0']);
assert.deepStrictEqual(id.models,
  ['ThinkPad T14 Gen 3', 'ThinkPad T16 Gen 1']);
console.log('identidade ThinkPad/LCFC ok');

// códigos e modelos de outras marcas/OEMs
const casos = [
  ['Acer Aspire V5-471 Wistron 11309-4M.brd', 'Acer', 'Wistron',
   ['11309-4M'], ['Aspire V5-471']],
  ['LA-9981P Acer Aspire E5-575.brd', 'Acer', 'Compal',
   ['LA-9981P'], ['Aspire E5-575']],
  ['Dell Inspiron 15 3520 LA-L241P.bdv', 'Dell', 'Compal',
   ['LA-L241P'], ['Inspiron 15 3520']],
  ['HP EliteBook 840 G8 6050A3217501.brd', 'HP', 'Inventec',
   ['6050A3217501'], ['EliteBook 840 G8']],
  ['Apple MacBook Pro A2338 820-02020.brd', 'Apple', 'Apple',
   ['820-02020'], ['MacBook Pro A2338']],
  ['Samsung NP300E5C BA41-01979A.brd', 'Samsung', 'Samsung',
   ['BA41-01979A'], ['NP300E5C']],
  ['Lenovo IdeaPad 3 15ITL6 NM-D461.brd', 'Lenovo', 'Lenovo',
   ['NM-D461'], ['IdeaPad 3 15ITL6']],
  ['ASUS H81M-E.brd', 'Asus', '', ['H81M-E'], ['H81M-E']],
  ['MSI GF63 MS-16R5.brd', 'MSI', 'MSI', ['MS-16R5'], ['GF63']]
];
casos.forEach(([nome, brand, oem, codes, models]) => {
  const got = C.identify(nome);
  assert.strictEqual(got.brand, brand, nome + ' marca');
  assert.strictEqual(got.oem, oem, nome + ' OEM');
  assert.deepStrictEqual(got.codes, codes, nome + ' códigos');
  assert.deepStrictEqual(got.models, models, nome + ' modelos');
});
// sem pista no nome: não inventa nada
const nada = C.identify('demo.brd');
assert.deepStrictEqual([nada.brand, nada.codes, nada.models], ['', [], []]);
console.log('códigos/modelos por marca ok');

// família: irmã sim, outra plataforma não
assert.strictEqual(C.sameFamily('JT4C0', 'JP4C1'), true);
assert.strictEqual(C.sameFamily('JT4C0', 'JT6C0'), false);
assert.strictEqual(C.sameFamily('LA-9981P', 'LA-9982P'), true);
assert.strictEqual(C.sameFamily('LA-9981P', 'LA-9981P'), false);
console.log('família de códigos ok');

// análise: arquivo + biblioteca (igual/família) + online + manual
const store = { entries: [], hidden: [] };
C.addManual(store, 'ThinkPad P14s Gen 3', 'troquei e funcionou', 1000);
const r = C.analyze({
  fileName: 'ThinkPad T14 Gen 3 JT4C0.brd',
  library: [
    'ThinkPad T14 Gen 3 JT4C0.brd',          // o próprio: ignora
    'ThinkPad P14s Gen 3 JT4C0.brd',         // código igual
    'ThinkPad X13 Gen 3 JP4C1.brd',          // família
    'Acer Aspire E5-575 LA-9981P.brd'        // nada a ver
  ],
  manual: store,
  online: [
    { title: 'Lenovo ThinkPad L14 Gen 3 JT4C0 boardview',
      source: 'Archive.org', url: 'https://archive.org/details/x' },
    { title: 'ThinkPad T490 NM-B901 boardview', source: 'GitHub' }
  ]
});
const byModel = {};
r.entries.forEach(e => { byModel[e.model] = e; });
assert.strictEqual(byModel['ThinkPad T14 Gen 3'].confidence, 'confirmado');
assert.strictEqual(byModel['ThinkPad T14 Gen 3'].source, 'nome do arquivo');
// manual manda sobre o achado da biblioteca p/ o mesmo modelo
assert.strictEqual(byModel['ThinkPad P14s Gen 3'].confidence, 'manual');
assert.strictEqual(byModel['ThinkPad P14s Gen 3'].detail,
  'troquei e funcionou');
assert.strictEqual(byModel['ThinkPad X13 Gen 3'].confidence, 'inferido');
assert.strictEqual(byModel['ThinkPad X13 Gen 3'].source, 'biblioteca local');
assert.ok(/não ser intercambiável/.test(byModel['ThinkPad X13 Gen 3'].detail));
assert.strictEqual(byModel['ThinkPad L14 Gen 3'].confidence, 'provável');
assert.strictEqual(byModel['ThinkPad L14 Gen 3'].source, 'Archive.org');
assert.strictEqual(byModel['ThinkPad T490'], undefined,
  'online sem o código não entra');
assert.strictEqual(byModel['Aspire E5-575'], undefined);
// ordem: manual/confirmado antes de provável/inferido
assert.strictEqual(r.entries[0].model, 'ThinkPad P14s Gen 3');
assert.strictEqual(r.entries[r.entries.length - 1].confidence, 'inferido');
console.log('análise com fontes e confiança ok');

// corrigir: esconder resultado errado fica salvo; manual não some
C.hideModel(store, 'ThinkPad X13 Gen 3');
const r2 = C.analyze({ fileName: 'ThinkPad T14 Gen 3 JT4C0.brd',
  library: ['ThinkPad X13 Gen 3 JP4C1.brd'], manual: store });
assert.ok(!r2.entries.some(e => e.model === 'ThinkPad X13 Gen 3'));
assert.strictEqual(r2.hiddenCount, 1);
assert.strictEqual(C.unhideAll(store), 1);
assert.strictEqual(C.removeManual(store, 'ThinkPad P14s Gen 3'), true);
assert.strictEqual(C.addManual(store, '   '), null);
console.log('adicionar/esconder/remover ok');

// cadastro salvo: saneamento tolerante e chave por código da placa
assert.deepStrictEqual(C.sanitizeStore('{quebrado'),
  { entries: [], hidden: [] });
assert.deepStrictEqual(
  C.sanitizeStore(JSON.stringify({ entries: [{ model: ' X1 ' }, {}],
    hidden: ['Yoga 7', 'yoga7'] })),
  { entries: [{ model: 'X1', note: '', ts: 0 }], hidden: ['yoga7'] });
assert.strictEqual(C.boardKey(C.identify('ThinkPad T14 JT4C0.brd')),
  C.boardKey(C.identify('outro nome JT4C0.tvw')),
  'mesmo código = mesmo cadastro');
assert.notStrictEqual(C.boardKey(C.identify('a.brd')),
  C.boardKey(C.identify('b.brd')));
console.log('cadastro salvo ok');

// consultas e parsers da busca online pública
assert.deepStrictEqual(C.searchQueries(C.identify(tvw)),
  ['JT4C0', 'Lenovo JT4C0', 'JT6C0']);
assert.deepStrictEqual(C.parseArchiveResults({ response: { docs: [
  { identifier: 'x1', title: 'ThinkPad JT4C0' }] } }),
  [{ title: 'ThinkPad JT4C0', source: 'Archive.org',
     url: 'https://archive.org/details/x1' }]);
assert.strictEqual(C.parseGithubResults({ items: [
  { full_name: 'a/b', description: 'JT4C0', html_url: 'u' }] })[0].source,
  'GitHub');
assert.deepStrictEqual(C.parseArchiveResults(null), []);
const txt = C.exportText(id, r.entries, '30/12/2026');
assert.ok(txt.includes('JT4C0') && txt.includes('não é garantia'));
console.log('busca online/exportar ok');

console.log('compat.test.js OK');
