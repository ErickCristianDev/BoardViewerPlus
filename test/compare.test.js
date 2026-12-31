/* Testes da comparação de placas (js/compare.js) — Node, sem dependências. */
'use strict';
const assert = require('assert');
const C = require('../js/compare.js');

function board(parts, pins) {
  return { parts, pins, outline: [], nails: [], format: 'TEST' };
}
const A = board(
  [
    { name: 'R1', value: '10k', side: 'top' },
    { name: 'C1', value: '10uF', side: 'top' },
    { name: 'U1', value: 'EC', side: 'bottom' },
    { name: 'Q1', value: '', side: 'top' }
  ],
  [
    { part: 0, name: '1', net: '+3V3', side: 'top', x: 0, y: 0 },
    { part: 0, name: '2', net: 'GND', side: 'top', x: 1, y: 0 },
    { part: 1, name: '1', net: '+3V3', side: 'top', x: 2, y: 0 },
    { part: 1, name: '2', net: 'GND', side: 'top', x: 3, y: 0 },
    { part: 2, name: '1', net: '+3V3', side: 'bottom', x: 4, y: 0 },
    { part: 2, name: '2', net: 'LED#', side: 'bottom', x: 5, y: 0 },
    { part: 3, name: '1', net: 'VIN', side: 'top', x: 6, y: 0 }
  ]);
const B = board(
  [
    { name: 'r1', value: '10K ', side: 'top' },      // igual (caixa/espaço)
    { name: 'C1', value: '22uF', side: 'bottom' },   // valor + lado mudaram
    { name: 'U1', value: 'EC', side: 'bottom' },
    { name: 'D1', value: 'BAT54', side: 'top' }      // só em B; Q1 só em A
  ],
  [
    { part: 0, name: '1', net: '+3V3', side: 'top', x: 0, y: 0 },
    { part: 0, name: '2', net: 'GND', side: 'top', x: 1, y: 0 },
    { part: 1, name: '1', net: '+5V', side: 'bottom', x: 2, y: 0 }, // trocou de rede
    { part: 1, name: '2', net: 'GND', side: 'bottom', x: 3, y: 0 },
    { part: 2, name: '1', net: '+3V3', side: 'bottom', x: 4, y: 0 },
    { part: 2, name: '2', net: 'LED#', side: 'bottom', x: 5, y: 0 },
    { part: 3, name: '1', net: '+5V', side: 'top', x: 6, y: 0 },
    { part: 3, name: '2', net: 'GND', side: 'top', x: 7, y: 0 }
  ]);

const diff = C.compareBoards(A, B, 'a.brd', 'b.brd');
const s = diff.summary;
assert.strictEqual(s.commonParts, 3);
assert.strictEqual(s.identicalParts, 2, 'R1 e U1 idênticos');
assert.strictEqual(s.partsOnlyA, 1);
assert.strictEqual(s.partsOnlyB, 1);
assert.strictEqual(s.partsChanged, 1);
assert.strictEqual(diff.partDiffs.find(d => d.name === 'Q1').type, 'onlyA');
assert.strictEqual(diff.partDiffs.find(d => d.name === 'D1').type, 'onlyB');
const c1 = diff.partDiffs.find(d => d.name === 'C1');
assert.ok(c1.detail.includes('valor 10uF → 22uF'), c1.detail);
assert.ok(c1.detail.includes('lado topo → baixo'), c1.detail);

// redes: VIN só em A, +5V só em B, GND mudou de tamanho (2→3 pinos)
assert.strictEqual(s.netsOnlyA, 1);
assert.strictEqual(s.netsOnlyB, 1);
assert.ok(diff.netDiffs.some(d => d.name === 'GND' && d.type === 'changed'));
assert.ok(diff.netDiffs.some(d => d.name === 'VIN' && d.type === 'onlyA'));

// pino que trocou de rede
assert.strictEqual(s.pinsChangedNet, 1);
assert.deepStrictEqual(diff.pinDiffs[0],
  { part: 'C1', pin: '1', netA: '+3V3', netB: '+5V' });

// placa comparada com ela mesma: zero diferenças
const same = C.compareBoards(A, A, 'a.brd', 'a.brd');
assert.strictEqual(same.summary.totalDiffs, 0);
assert.strictEqual(same.summary.identicalParts, 4);

// exportações
const csv = C.toCSV(diff);
assert.ok(csv.startsWith('\ufefftipo;item;detalhe'));
assert.ok(csv.includes('componente (só na outra placa);D1;'));
assert.ok(csv.includes('pino trocou de rede;C1.1;+3V3 → +5V'));
const txt = C.toText(diff);
assert.ok(txt.includes('A (aberta): a.brd'));
assert.ok(txt.includes('Q1 — só na placa aberta'));
assert.ok(C.toText(same).includes('Nenhuma diferença'));

// placas vazias / sem pinos não quebram
assert.strictEqual(C.compareBoards({}, {}, 'x', 'y').summary.totalDiffs, 0);
const noPins = C.compareBoards(
  board([{ name: 'R9', value: '1k', side: 'top' }], []),
  board([{ name: 'R9', value: '2k', side: 'top' }], []), 'x', 'y');
assert.strictEqual(noPins.summary.partsChanged, 1);

console.log('compare.test.js: OK');

// v25.33 regressão: referência duplicada é diferença; CSV escapa \r/fórmula
{
  const a = board([{ name: 'U1', value: 'x', side: 'top' }],
    [{ part: 0, name: '1', net: 'GND' }]);
  const b = board([{ name: 'U1', value: 'x', side: 'top' },
                   { name: 'U1', value: 'y', side: 'bottom' }],
    [{ part: 0, name: '1', net: 'GND' }]);
  const d = C.compareBoards(a, b);
  assert.strictEqual(d.summary.totalDiffs, 1);
  assert.ok(d.partDiffs[0].detail.includes('ocorrências'));
  const csv = C.toCSV({ partDiffs: [{ type: 'changed', name: 'U1\rX', detail: '=cmd' }],
    netDiffs: [], pinDiffs: [] });
  assert.ok(csv.includes('"U1\rX"') && csv.includes("'=cmd"));
  console.log('regressão v25.33 compare ok');
}
