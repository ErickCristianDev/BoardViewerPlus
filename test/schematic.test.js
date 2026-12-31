/* Testes do esquema elétrico sincronizado (js/schematic.js) — v25.17 */
'use strict';
const assert = require('assert');
const S = require('../js/schematic.js');

// arquivos de esquema x boardview
assert.strictEqual(S.isSchematicName('esquema.pdf'), true);
assert.strictEqual(S.isSchematicName('ESQUEMA.PDF'), true);
assert.strictEqual(S.isSchematicName('foto.png'), true);
assert.strictEqual(S.isSchematicName('placa.brd'), false);
assert.strictEqual(S.isSchematicName('placa.tvw'), false);
assert.strictEqual(S.isPdfName('a.pdf'), true);
assert.strictEqual(S.isPdfName('a.png'), false);

// modos de tela e divisor
assert.strictEqual(S.sanitizeMode('split'), 'split');
assert.strictEqual(S.sanitizeMode('nada'), 'board');
assert.strictEqual(S.nextMode('board'), 'split');
assert.strictEqual(S.nextMode('split'), 'schematic');
assert.strictEqual(S.nextMode('schematic'), 'board');
// botão Esquema: aberto fecha mesmo sem arquivo (bug do Erick)
assert.strictEqual(S.toggleMode('board'), 'split');
assert.strictEqual(S.toggleMode('split'), 'board');
assert.strictEqual(S.toggleMode('schematic'), 'board');
assert.strictEqual(S.toggleMode('nada'), 'split');
assert.strictEqual(S.clampSplit(50), 50);
assert.strictEqual(S.clampSplit(2), 20);
assert.strictEqual(S.clampSplit(99), 80);
assert.strictEqual(S.clampSplit('x'), 50);
assert.ok(Math.abs(S.fitScale(842, 595, 421, 595) - 0.5) < 1e-9);
assert.strictEqual(S.fitScale(0, 595, 400, 400), 1);
assert.strictEqual(S.clampScale(100), 12);
assert.strictEqual(S.clampScale(0), 1);

// navegação de ocorrências com volta
assert.strictEqual(S.stepIndex(0, 3, 1), 1);
assert.strictEqual(S.stepIndex(2, 3, 1), 0);
assert.strictEqual(S.stepIndex(0, 3, -1), 2);
assert.strictEqual(S.stepIndex(-1, 3, 1), 0);
assert.strictEqual(S.stepIndex(0, 0, 1), -1);

// variantes de rail; referência é exata
assert.deepStrictEqual(S.queryVariants('PU4103'), ['PU4103']);
assert.ok(S.queryVariants('+3V3').includes('3.3V'));
assert.ok(S.queryVariants('+3V3').includes('3V3'));
assert.ok(S.queryVariants('3V3').includes('+3.3V'));
assert.ok(S.queryVariants('+5VALW').includes('5VALW'));
assert.ok(S.queryVariants('+5V').includes('5.0V'));
assert.ok(S.queryVariants('VCC_GFXCORE').length === 1);

// fronteira de casamento: PU4103 não casa PU41030 nem XPU4103
assert.deepStrictEqual(S.matchIndexes('PU4103,', 'PU4103'), [0]);
assert.deepStrictEqual(S.matchIndexes('(PU4103)', 'PU4103'), [1]);
assert.deepStrictEqual(S.matchIndexes('PU41030', 'PU4103'), []);
assert.deepStrictEqual(S.matchIndexes('XPU4103', 'PU4103'), []);
assert.deepStrictEqual(S.matchIndexes('+5V/3V3', '3V3'), [4]);
assert.deepStrictEqual(S.matchIndexes('+5V', '5V'), []); // + faz parte do rail

// retângulo do item de texto (origem inferior -> superior)
const r = S.itemRect([13, 0, 0, 13, 90, 465], 52, 13, 595);
assert.strictEqual(Math.round(r.x), 90);
assert.strictEqual(Math.round(r.w), 52);
assert.ok(r.y > 595 - 465 - 13 && r.y < 595 - 465, 'y no topo da página: ' + r.y);
assert.ok(r.h > 13 && r.h < 17);
// texto vertical (rótulo girado 90°): caixa alta e estreita
const rv = S.itemRect([0, 10, -10, 0, 30, 100], 60, 10, 595);
assert.ok(rv.h > 55 && rv.w < 16, 'vertical: ' + JSON.stringify(rv));

// busca numa página: item inteiro, trecho, espaço e quebra em 2 itens
const items = [
  { str: 'PU4103', x: 90, y: 110, w: 52, h: 13 },
  { str: 'RT8223 PWM', x: 90, y: 135, w: 63, h: 10 },
  { str: 'PC4113 10uF/25V', x: 430, y: 110, w: 110, h: 13 },
  { str: '+5V', x: 300, y: 140, w: 24, h: 11 },
  { str: 'VREG5 +5V', x: 430, y: 135, w: 70, h: 10 },
  { str: 'PU', x: 90, y: 380, w: 16, h: 13 },
  { str: '4104', x: 108, y: 380, w: 30, h: 13 },
  { str: 'PU41030', x: 430, y: 380, w: 60, h: 13 }
];
let hits = S.findInItems(items, 'PU4103');
assert.strictEqual(hits.length, 1);
assert.strictEqual(Math.round(hits[0].x), 90);
hits = S.findInItems(items, 'pc4113');
assert.strictEqual(hits.length, 1);
assert.ok(hits[0].w < 60, 'destaque só na referência, não na linha toda');
hits = S.findInItems(items, '+5V');
assert.strictEqual(hits.length, 2, '+5V solto e dentro de VREG5 +5V');
hits = S.findInItems(items, 'PU4104');
assert.strictEqual(hits.length, 1, 'PU + 4104 em itens vizinhos casa');
assert.ok(hits[0].w >= 46, 'caixa cobre os dois itens');
assert.strictEqual(S.findInItems(items, 'PU9999').length, 0);
assert.strictEqual(S.findInItems([], 'PU4103').length, 0);
assert.strictEqual(S.findInItems(items, '').length, 0);

// documento inteiro: ordem página -> cima/baixo
const doc = S.findOccurrences([
  { page: 2, items: [{ str: 'PC4113', x: 10, y: 50, w: 50, h: 10 }] },
  { page: 1, items }
], 'PC4113');
assert.strictEqual(doc.length, 2);
assert.strictEqual(doc[0].page, 1);
assert.strictEqual(doc[1].page, 2);

// clique no esquema: token sob o ponto
const tok = S.tokenAt(items, 100, 115);
assert.strictEqual(tok.token, 'PU4103');
assert.strictEqual(S.tokenAt(items, 700, 500), null);
const tokNet = S.tokenAt(items, 445, 140);
assert.strictEqual(tokNet.token, 'VREG5');

// cara de referência/rede x palavra comum
assert.strictEqual(S.looksLikeRef('PU4103'), true);
assert.strictEqual(S.looksLikeRef('R8625'), true);
assert.strictEqual(S.looksLikeRef('Q12'), true);
assert.strictEqual(S.looksLikeRef('+5VALW'), true);
assert.strictEqual(S.looksLikeRef('VCC_GFXCORE'), true);
assert.strictEqual(S.looksLikeRef('GND'), true);
assert.strictEqual(S.looksLikeRef('PWM'), false);
assert.strictEqual(S.looksLikeRef('ESQUEMA'), false);
assert.strictEqual(S.looksLikeRef('10uF'), false);

console.log('schematic.test.js OK');
