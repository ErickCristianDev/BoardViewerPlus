'use strict';
const assert = require('assert');
const P = require('../js/probe.js');

// papel de cada pino pelo nome da rede
assert.strictEqual(P.pinRole('GND', 'PU1').role, 'gnd');
assert.strictEqual(P.pinRole('VIN_19V', 'PU1').role, 'entrada');
assert.strictEqual(P.pinRole('VIN_19V', 'PU1').volts, 19);
assert.strictEqual(P.pinRole('DCBATOUT_2', 'PU1').role, 'entrada');
assert.strictEqual(P.pinRole('+3V3', 'PU1').role, 'saida');
assert.strictEqual(P.pinRole('3VALW', 'PU1').volts, 3.3);
assert.strictEqual(P.pinRole('VCC', 'U9').role, 'vcc');
assert.strictEqual(P.pinRole('AVDD', 'U9').role, 'vcc');
assert.strictEqual(P.pinRole('EN_3V', 'PU1').role, 'enable');
assert.strictEqual(P.pinRole('SUSP#', 'UEC1').role, 'enable');
assert.strictEqual(P.pinRole('PWRGOOD', 'PU1').role, 'pgood');
assert.strictEqual(P.pinRole('PU1_FB', 'PU1').role, 'feedback');
assert.strictEqual(P.pinRole('UGATE1', 'PU1').role, 'gate_alto');
assert.strictEqual(P.pinRole('LGATE1', 'PU1').role, 'gate_baixo');
assert.strictEqual(P.pinRole('PHASE1', 'PU1').role, 'phase');
assert.strictEqual(P.pinRole('BOOT1', 'PU1').role, 'boot');
assert.strictEqual(P.pinRole('CS1', 'PU1').role, 'sense');
assert.strictEqual(P.pinRole('PLTRST#', 'UEC1').role, 'reset');
assert.strictEqual(P.pinRole('CLK_25M', 'U9').role, 'clock');
assert.strictEqual(P.pinRole('SDA', 'UEC1').role, 'dados');
assert.strictEqual(P.pinRole('PROCHOT#', 'UEC1').role, 'protecao');
assert.strictEqual(P.pinRole('NC', 'U9').role, 'nc');
assert.strictEqual(P.pinRole('USB_DP', 'U9').role, 'desconhecido');
assert.strictEqual(P.pinRole('', 'U9').role, 'nc');
// como medir acompanha o papel
assert.strictEqual(P.pinRole('UGATE1').measure, 'osciloscopio');
assert.strictEqual(P.pinRole('GND').measure, 'continuidade');
assert.strictEqual(P.pinRole('CLK_25M').measure, 'frequencia');
console.log('papéis ok');

// placa sintética: regulador + filtro + test point
function mkBoard(defs, nails) {
  const board = { format: 'TEST', parts: [], pins: [], nails: nails || [], outline: [] };
  defs.forEach(([name, nets, side], i) => {
    board.parts.push({ name, side: side || 'top', value: '' });
    nets.forEach((net, k) =>
      board.pins.push({ x: k, y: i, net, side: side || 'top', name: String(k + 1), part: i }));
  });
  return board;
}
const board = mkBoard([
  ['PU1', ['VIN_19V', 'GND', 'EN_3V', 'UGATE1', 'PHASE1', 'BOOT1', 'PU1_FB', 'PWRGOOD', '+3V3']],
  ['PC10', ['+3V3', 'GND']],
  ['PR5', ['+3V3', 'PU1_FB']],
  ['U9', ['USB_DP', 'USB_DM']],
  ['PU2', ['PHASE2', 'GND']] // regulador pelado: falta EN/FB/PGOOD no arquivo
], [{ x: 1, y: 1, net: '+3V3', side: 'top', probe: 42 }]);

// mapa de pinos: ordem de conferir (GND/entrada primeiro), resumo, faltas
let map = P.partPinMap(board, 0);
assert.strictEqual(map.rows[0].role, 'gnd');
assert.strictEqual(map.rows[1].role, 'entrada');
assert.strictEqual(map.looksRegulator, true);
assert.strictEqual(map.missing.length, 0);
assert.ok(map.summary.includes('GND'));
map = P.partPinMap(board, 4);
assert.strictEqual(map.looksRegulator, true);
assert.ok(map.missing.some(m => m.includes('EN')));
assert.ok(map.missing.some(m => m.includes('FB')));
assert.strictEqual(P.partPinMap(board, 99), null);
console.log('mapa de pinos ok');

// melhor ponto de sonda: test point > capacitor > resistor > CI
let pts = P.probePoints(board, '+3V3', { side: 'top' });
assert.strictEqual(pts[0].kind, 'testpoint');
assert.strictEqual(pts[0].label, 'TP42');
assert.strictEqual(pts[1].label, 'PC10.1');
assert.strictEqual(P.bestProbePoint(board, 'REDE_QUE_NAO_EXISTE'), null);
// lado visível manda: ponto do outro lado vai p/ trás
const board2 = mkBoard([
  ['PC1', ['+5V', 'GND'], 'bottom'],
  ['PU9', ['+5V', 'GND'], 'top']
]);
pts = P.probePoints(board2, '+5V', { side: 'top' });
assert.strictEqual(pts[0].label, 'PU9.1');
console.log('ponto de sonda ok');

// fila guiada: do componente, dos rails e dos pontos da rede
let q = P.queueFromPart(board, 0);
assert.strictEqual(q.length, 9);
assert.strictEqual(q[0].role, 'gnd');
assert.strictEqual(P.queueProgress(q).pending, 9);
P.markQueue(q, q[0].id, 'ok', '0 Ω');
P.markQueue(q, q[1].id, 'falha', '0V');
P.markQueue(q, q[2].id, 'pulado');
let prog = P.queueProgress(q);
assert.deepStrictEqual([prog.done, prog.ok, prog.fail, prog.skipped, prog.percent],
  [3, 1, 1, 1, 33]);
assert.strictEqual(P.nextPending(q, 0), 3);
assert.strictEqual(P.firstFailure(q), 1);
const txt = P.exportQueue('placa.brd', q, '30/12/2026');
assert.ok(txt.includes('[✕]'));
assert.ok(txt.includes('Primeira falha'));
assert.ok(txt.includes('lido: 0V'));
// sanitize: lixo fora, status inválido vira pendente
const clean = P.sanitizeQueue(JSON.stringify([
  { id: 'a', label: 'A', status: 'ok', measured: '3,3V', role: 'saida' },
  { id: 'b', label: 'B', status: 'voando', role: 'xpto' },
  { sem: 'id' }, null
]));
assert.strictEqual(clean.length, 2);
assert.strictEqual(clean[1].status, 'pendente');
assert.strictEqual(clean[1].role, 'desconhecido');
assert.deepStrictEqual(P.sanitizeQueue('não é json'), []);
q = P.queueFromNets(board, ['+3V3', 'VIN_19V'], { side: 'top' });
assert.ok(q[0].label.includes('TP42'));
assert.strictEqual(q[1].role, 'entrada');
q = P.queueFromNetPoints(board, '+3V3', { side: 'top', limit: 3 });
assert.strictEqual(q.length, 3);
assert.strictEqual(q[0].probeLabel, 'TP42');
console.log('fila guiada ok');

// modo diodo rail→GND
assert.strictEqual(P.assessDiode(0.01).status, 'curto');
assert.strictEqual(P.assessDiode(0.1).status, 'baixo');
assert.strictEqual(P.assessDiode(0.45).status, 'tipico');
assert.strictEqual(P.assessDiode(1.4).status, 'alto');
assert.strictEqual(P.assessDiode(null).status, 'ol');
console.log('diodo ok');
console.log('probe.test.js: tudo ok');
