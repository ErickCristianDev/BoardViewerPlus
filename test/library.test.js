/* Testes da biblioteca local de boardviews (js/library.js, v25.14) */
'use strict';
const assert = require('assert');
const L = require('../js/library.js');

let n = 0;
function ok(cond, msg) { assert.ok(cond, msg); n++; }
function eq(a, b, msg) { assert.strictEqual(a, b, msg); n++; }

/* extensões e formato */
ok(L.isSupported('LA-9981P.brd'), 'brd entra');
ok(L.isSupported('placa.FZ'), 'maiúscula entra');
ok(L.isSupported('thinkpad.tvw'), 'tvw entra no índice');
ok(!L.isSupported('esquema.pdf'), 'pdf (esquemático) não entra');
ok(!L.isSupported('foto.png'), 'imagem não entra');
eq(L.formatLabel('a.kicad_pcb'), 'KiCad');
eq(L.formatLabel('a.gtl'), 'Gerber');
eq(L.formatLabel('a.drl'), 'Excellon');

/* busca por modelo sem separador/acento */
const entries = L.sanitizeEntries([
  { name: 'LA-9981P.brd', rel: 'Acer/LA-9981P.brd', size: 2048 },
  { name: 'NM-A271.bdv', rel: 'Lenovo/NM-A271.bdv', size: 1024 },
  { name: '820-00165.brd', rel: 'Apple/820-00165.brd', size: 4096 },
  { name: 'placa mãe.fz', rel: 'Asus/placa mãe.fz', size: 512 },
  { name: 'lixo.pdf', rel: 'lixo.pdf', size: 1 },
  { name: 'LA-9981P.brd', rel: 'Acer/LA-9981P.brd', size: 2048 },
]);
eq(entries.length, 4, 'pdf fora e duplicado fora');
eq(L.searchEntries(entries, 'la 9981p').length, 1, 'busca sem hífen acha');
eq(L.searchEntries(entries, 'LA_9981P')[0].name, 'LA-9981P.brd');
eq(L.searchEntries(entries, 'lenovo').length, 1, 'busca pela pasta/marca');
eq(L.searchEntries(entries, 'mae').length, 1, 'busca sem acento');
eq(L.searchEntries(entries, 'inexistente').length, 0);
eq(L.searchEntries(entries, '').length, 4, 'sem busca lista tudo');

/* índice rápido */
const sum = L.summarize(entries);
eq(sum.count, 4);
eq(sum.totalSize, 2048 + 1024 + 4096 + 512);
eq(sum.byFormat.BRD, 2);
eq(L.formatSize(512), '512 B');
eq(L.formatSize(2048), '2,0 KB');
ok(/MB$/.test(L.formatSize(3 * 1024 * 1024)), 'MB formatado');

/* importar sem sobrescrever e sem atravessar pasta */
eq(L.safeFileName('../../etc/placa.brd'), 'placa.brd');
eq(L.safeFileName('C:\\Users\\x\\NM-A271.bdv'), 'NM-A271.bdv');
eq(L.uniqueName('placa.brd', []), 'placa.brd');
eq(L.uniqueName('placa.brd', ['PLACA.BRD']), 'placa (2).brd');
eq(L.uniqueName('placa.brd', ['placa.brd', 'placa (2).brd']), 'placa (3).brd');

/* saneamento: caminho com .. não vaza da pasta */
const evil = L.sanitizeEntry({ name: 'x.brd', rel: '../x.brd', size: -5 });
eq(evil.rel, 'x.brd');
eq(evil.size, 0);
eq(L.sanitizeEntry({ name: 'x.exe' }), null);

console.log('library.test.js: ' + n + ' verificações OK');

// v25.34: nome seguro no Windows (reservado, '..', ponto final, longo)
eq(L.safeFileName('..'), 'boardview.brd');
eq(L.safeFileName('.'), 'boardview.brd');
eq(L.safeFileName('CON.brd'), 'CON_.brd');
eq(L.safeFileName('nul'), 'nul_');
eq(L.safeFileName('com1.brd'), 'com1_.brd');
eq(L.safeFileName('placa.brd.'), 'placa.brd');
eq(L.safeFileName('placa.brd '), 'placa.brd');
ok(L.safeFileName('a'.repeat(300) + '.brd').length <= 200, 'nome longo cortado');
ok(L.safeFileName('a'.repeat(300) + '.brd').endsWith('.brd'), 'extensão preservada');
console.log('regressão v25.34 library ok');
