/* Testes da auditoria + categorias (js/audit.js) — Node, sem dependências. */
'use strict';
const assert = require('assert');
const A = require('../js/audit.js');

// categorias pelo prefixo (incl. prefixos de placa de notebook: PQ/PU/PC/PR)
assert.strictEqual(A.classifyPart('C123'), 'cap');
assert.strictEqual(A.classifyPart('PC45'), 'cap');
assert.strictEqual(A.classifyPart('PR9'), 'res');
assert.strictEqual(A.classifyPart('PQ31'), 'mosfet');
assert.strictEqual(A.classifyPart('PU1'), 'ic');
assert.strictEqual(A.classifyPart('UEC1'), 'other'); // prefixo composto cai em outros
assert.strictEqual(A.classifyPart('JDC1'), 'other');
assert.strictEqual(A.classifyPart('D5'), 'diode');
assert.strictEqual(A.classifyPart('PL2'), 'ind');

// busca por valor normalizada
assert.ok(A.partMatchesValue({ value: '10uF/25V' }, '10µf'));
assert.ok(A.partMatchesValue({ value: '10 kΩ' }, '10k'));
assert.ok(!A.partMatchesValue({ value: '22uF' }, '10uF'));

const board = {
  format: 'TEST',
  outline: [{ x: 0, y: 0 }, { x: 10000, y: 0 }, { x: 10000, y: 6000 }, { x: 0, y: 6000 }],
  parts: [
    { name: 'U1', value: 'EC', side: 'top' },
    { name: 'U1', value: 'EC', side: 'top' },      // duplicado
    { name: 'C1', value: '10uF', side: 'top' },
    { name: 'R9', value: '', side: 'bottom' },      // sem pinos
    { name: 'Q1', value: '', side: 'bottom' }
  ],
  pins: [
    { part: 0, name: '1', net: '+3V3', side: 'top', x: 1000, y: 1000 },
    { part: 0, name: '2', net: 'GND', side: 'top', x: 1200, y: 1000 },
    { part: 2, name: '1', net: '+3V3', side: 'top', x: 2000, y: 1000 },
    { part: 2, name: '2', net: 'GND', side: 'top', x: 2200, y: 1000 },
    { part: 4, name: '1', net: 'VIN_19V', side: 'bottom', x: 3000, y: 1000 },
    { part: 4, name: '2', net: 'SINAL_SOLTO', side: 'bottom', x: 3200, y: 1000 }, // rede 1 pino
    { part: 4, name: '3', net: '', side: 'bottom', x: 3400, y: 1000 },           // sem rede
    { part: -1, name: 'D10', net: '', side: 'top', x: 20000, y: 1000 }           // fora + órfão
  ],
  nails: [{ probe: '1', x: 500, y: 500, net: 'GND', side: 'top' }]
};

const a = A.auditBoard(board);
const kinds = a.issues.map(i => i.kind);
assert.ok(kinds.includes('dupe-part'), 'duplicado detectado');
assert.ok(kinds.includes('part-no-pins'), 'R9 sem pinos');
assert.ok(kinds.includes('single-pin-net'), 'SINAL_SOLTO e VIN_19V com 1 pino');
assert.strictEqual(a.summary.singlePinNets, 2);
assert.strictEqual(a.summary.pinsNoNet, 2);
assert.strictEqual(a.summary.orphanPins, 1);
assert.ok(kinds.includes('pin-outside'), 'pino fora do contorno');
assert.ok(kinds.includes('rail-no-testpoint'), '+3V3/VIN sem test point');
assert.ok(a.summary.hasGround);
assert.ok(a.summary.score < 100 && a.summary.score >= 0);
assert.strictEqual(a.issues[0].severity, 'erro', 'erros primeiro');
// itens clicáveis carregam referência
const dupe = a.issues.find(i => i.kind === 'dupe-part');
assert.strictEqual(dupe.part, 0);
const single = a.issues.find(i => i.kind === 'single-pin-net' && i.net === 'SINAL_SOLTO');
assert.ok(single && typeof single.pin === 'number');

// placa limpa: sem erros/avisos, score alto
const clean = {
  format: 'TEST',
  outline: board.outline,
  parts: [
    { name: 'U1', value: 'EC', side: 'top' },
    { name: 'C1', value: '10uF', side: 'bottom' }
  ],
  pins: [
    { part: 0, name: '1', net: '+3V3', side: 'top', x: 1000, y: 1000 },
    { part: 0, name: '2', net: 'GND', side: 'top', x: 1200, y: 1000 },
    { part: 1, name: '1', net: '+3V3', side: 'bottom', x: 2000, y: 1000 },
    { part: 1, name: '2', net: 'GND', side: 'bottom', x: 2200, y: 1000 }
  ],
  nails: [
    { probe: '1', x: 500, y: 500, net: 'GND', side: 'top' },
    { probe: '2', x: 600, y: 500, net: '+3V3', side: 'top' }
  ]
};
const c = A.auditBoard(clean);
assert.strictEqual(c.summary.errors, 0);
assert.strictEqual(c.summary.warnings, 0);
assert.strictEqual(c.summary.score, 100);
assert.ok(A.toText(clean, 'placa.brd').includes('100/100'));

// sem GND = erro
const noGnd = JSON.parse(JSON.stringify(clean));
noGnd.pins.forEach(p => { if (p.net === 'GND') p.net = 'RETORNO'; });
assert.ok(A.auditBoard(noGnd).issues.some(i => i.kind === 'no-gnd'));

// contagem por categoria
const counts = A.categoryCounts(board);
assert.ok(counts.some(x => x.id === 'cap' && x.count === 1));
assert.ok(counts.some(x => x.id === 'ic' && x.count === 2));

console.log('Auditoria + categorias ok');
