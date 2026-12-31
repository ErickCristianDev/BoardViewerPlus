'use strict';
const assert = require('assert');
const S = require('../js/signals.js');

// classificação pelo nome (inferência, sem inventar sinal onde não há)
let sig = S.classifySignal('ACOK');
assert.strictEqual(sig.kind, 'ac'); assert.strictEqual(sig.activeLevel, 'alto');
assert.strictEqual(sig.expectedVolts, 3.3);
sig = S.classifySignal('PLTRST#');
assert.strictEqual(sig.kind, 'reset'); assert.strictEqual(sig.activeLevel, 'baixo');
sig = S.classifySignal('SUSP#');
assert.strictEqual(sig.kind, 'sus');
sig = S.classifySignal('EN_3V');
assert.strictEqual(sig.kind, 'enable'); assert.ok(sig.order < 30); // primária
sig = S.classifySignal('5V_PG');
assert.strictEqual(sig.kind, 'pgood');
sig = S.classifySignal('PU1_FB');
assert.strictEqual(sig.kind, 'feedback'); assert.strictEqual(sig.expectedVolts, null);
sig = S.classifySignal('CLK_25M');
assert.strictEqual(sig.kind, 'clock'); assert.strictEqual(sig.activeLevel, 'pulso');
sig = S.classifySignal('SMBCLK');
assert.strictEqual(sig.kind, 'bus'); // SMBus antes de clock genérico
sig = S.classifySignal('SPI_CS#');
assert.strictEqual(sig.kind, 'bios'); // SPI antes de clock/genérico
sig = S.classifySignal('UGATE1');
assert.strictEqual(sig.kind, 'pwm');
assert.ok(sig.tip.includes('PHASE'));
sig = S.classifySignal('LED_CHG#');
assert.strictEqual(sig.kind, 'led'); assert.strictEqual(sig.activeLevel, 'baixo');
sig = S.classifySignal('PROCHOT#');
assert.strictEqual(sig.kind, 'protecao');
assert.strictEqual(S.classifySignal('GND'), null);
assert.strictEqual(S.classifySignal('+3V3'), null);
assert.strictEqual(S.classifySignal('USB_DP'), null);
assert.strictEqual(S.classifySignal('CENTER'), null); // EN dentro de palavra não é enable
console.log('classificação ok');

// placa sintética: cadeia entrada -> AC -> primária -> SUSP -> secundária
// -> PGOOD -> reset -> clock -> BIOS, com EC ligando os sinais
function part(name, nets) {
  return { name, side: 'top', value: '' };
}
const defs = [
  ['JDC1', ['VIN_19V', 'GND']],
  ['PU3', ['VIN_19V', 'ACOK', 'ACIN']],
  ['UEC1', ['3VALW', 'ACIN', 'ACOK', 'PWRBTN#', 'SUSP#', 'PLTRST#']],
  ['PU4', ['VIN_19V', '3VALW', '5VALW', 'PWRGOOD']],
  ['PU5', ['5VALW', 'SUSP#', '+1V8', 'EN_1V8']],
  ['U5', ['+1V8', 'PWRGOOD', 'PLTRST#', 'CLK_25M']],
  ['U6', ['3VALW', 'SPI_CS#', 'SPI_CLK']],
  ['Y1', ['CLK_25M', 'GND']],
  ['R1', ['SMBCLK', '3VALW']],
  ['R2', ['SMBDATA', '3VALW']]
];
const board = { format: 'TEST', parts: [], pins: [],
  nails: [{ probe: '7', x: 0, y: 0, net: 'PLTRST#', side: 'top' }],
  outline: [] };
defs.forEach(([name, nets], i) => {
  board.parts.push(part(name, nets));
  nets.forEach((net, k) => board.pins.push(
    { part: i, name: String(k + 1), net, x: i * 1000, y: k * 100, side: 'top' }));
});

const signals = S.analyzeSignals(board, ['VIN_19V', '3VALW', '5VALW', '+1V8']);
const names = signals.map(s => s.net);
assert.ok(names.indexOf('ACOK') < names.indexOf('SUSP#'));
assert.ok(names.indexOf('SUSP#') < names.indexOf('PWRGOOD'));
assert.ok(names.indexOf('PWRGOOD') < names.indexOf('PLTRST#'));
assert.ok(names.indexOf('PLTRST#') < names.indexOf('CLK_25M'));
assert.ok(names.indexOf('CLK_25M') < names.indexOf('SPI_CS#'));
assert.ok(!names.includes('VIN_19V')); // rail excluído
const pltrst = signals.find(s => s.net === 'PLTRST#');
assert.strictEqual(pltrst.testPoints.length, 1);
assert.ok(pltrst.partNames.includes('UEC1'));
console.log('sinais ordenados:', names.join(' → '));

// detalhe + vizinhos (cadeia pelo EC)
const detail = S.signalDetail(board, 'SUSP#', []);
assert.ok(detail.related.some(r => r.net === 'PLTRST#' && r.via === 'UEC1'));
assert.ok(detail.related.some(r => r.net === 'ACOK'));
console.log('vizinhos ok:', detail.related.map(r => r.net).join(', '));

// avaliação de medição
assert.strictEqual(S.assessSignal(S.classifySignal('ACOK'), 3.3).status, 'active');
assert.strictEqual(S.assessSignal(S.classifySignal('ACOK'), 0).status, 'inactive');
assert.strictEqual(S.assessSignal(S.classifySignal('PLTRST#'), 3.3).status, 'active');
assert.ok(S.assessSignal(S.classifySignal('PLTRST#'), 0).label.includes('preso'));
assert.strictEqual(S.assessSignal(S.classifySignal('ACOK'), 1.2).status, 'unknown');
assert.strictEqual(S.assessSignal(S.classifySignal('CLK_25M'), 1.6).status, 'measured');
console.log('avaliação ok');

// plano de medição cruzando rails + sinais + medições/checklist
const rails = [
  { name: 'VIN_19V', category: 'entrada', expected: '≈ 19 V', voltage: 19 },
  { name: '3VALW', category: 'primaria', expected: '≈ 3,3 V', voltage: 3.3 },
  { name: '5VALW', category: 'primaria', expected: '≈ 5 V', voltage: 5 },
  { name: '+1V8', category: 'secundaria', expected: '≈ 1,8 V', voltage: 1.8 },
  { name: 'GND', category: 'gnd', expected: '0 V' }
];
let plan = S.buildPlan(board, rails, {}, {});
assert.ok(plan.length >= 10);
assert.strictEqual(plan[0].name, 'VIN_19V');
assert.ok(!plan.some(s => s.name === 'GND'));
let next = S.nextStep(plan);
assert.strictEqual(next.step.name, 'VIN_19V'); assert.strictEqual(next.blocked, false);

// entrada ok, ACIN medido 0V -> a sequência parou no ACIN
const meas = { 'net:ACIN': { kind: 'net', label: 'ACIN', measKind: 'voltage',
  value: 0, status: 'missing' } };
plan = S.buildPlan(board, rails, meas, { VIN_19V: { status: 'ok' } });
next = S.nextStep(plan);
assert.strictEqual(next.blocked, true);
assert.strictEqual(next.step.name, 'ACIN');
assert.ok(next.message.includes('parou'));
const prog = S.planProgress(plan);
assert.strictEqual(prog.failed, 1); assert.ok(prog.done >= 1);

// exportação TXT com marcas e próximo passo
const txt = S.exportPlan('placa.brd', plan, '30/12/2026');
assert.ok(txt.includes('Plano de medição'));
assert.ok(txt.includes('[✕]'));
assert.ok(txt.includes('ACIN'));
assert.ok(txt.includes('não é o esquema oficial'));
console.log('plano ok:', prog.done + '/' + prog.total, '· próximo:', next.step.name);

console.log('signals.test.js: tudo ok');

// v25.33 regressão: sobretensão/polaridade em sinal lógico não é "ativo"
assert.strictEqual(S.assessSignal(S.classifySignal('ACOK'), 19).status, 'overvoltage');
assert.strictEqual(S.assessSignal(S.classifySignal('ACOK'), -3.3).status, 'overvoltage');
assert.strictEqual(S.assessSignal(S.classifySignal('ACOK'), 5).status, 'active');
console.log('regressão v25.33 signals ok');

// v25.34: medição corrompida (NaN) não vira "medido NaN V" no plano
const planNaN = S.buildPlan(
  { parts: [{ name: 'PU1' }], pins: [{ part: 0, net: 'ACOK' }], nails: [] },
  [], { 'net:ACOK': { measKind: 'voltage', value: NaN, status: 'ok' } }, {});
assert.ok(planNaN.length && !JSON.stringify(planNaN).includes('NaN'));
console.log('regressão v25.34 signals ok');
