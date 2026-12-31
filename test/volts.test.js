'use strict';
const assert = require('assert');
const V = require('../js/volts.js');

// tensão escrita no nome da rede (inferida, sem inventar)
assert.strictEqual(V.netVoltage('+3V3').volts, 3.3);
assert.strictEqual(V.netVoltage('3VALW').volts, 3.3);
assert.strictEqual(V.netVoltage('3VSB').volts, 3.3);
assert.strictEqual(V.netVoltage('5VALW').volts, 5);
assert.strictEqual(V.netVoltage('+5V').short, '5V');
assert.strictEqual(V.netVoltage('+1V8').volts, 1.8);
assert.strictEqual(V.netVoltage('1V05').volts, 1.05);
assert.strictEqual(V.netVoltage('+12V').volts, 12);
assert.strictEqual(V.netVoltage('-12V').volts, -12);
assert.strictEqual(V.netVoltage('3D3V').volts, 3.3);
assert.strictEqual(V.netVoltage('PP5V_G3H').volts, 5);
assert.strictEqual(V.netVoltage('PWR_5V3V_VREG5').volts, 5); // VREG5 manda
assert.strictEqual(V.netVoltage('VREG3').volts, 3.3);
assert.strictEqual(V.netVoltage('VIN_19V').volts, 19);
assert.strictEqual(V.netVoltage('VIN_19V').kind, 'entrada');
assert.strictEqual(V.netVoltage('GND').volts, 0);
assert.strictEqual(V.netVoltage('AGND').short, '0V');
console.log('rails ok');

// sem número no nome: não inventa valor
let info = V.netVoltage('VCC_GFXCORE');
assert.strictEqual(info.volts, null); assert.strictEqual(info.short, '');
assert.ok(info.label.includes('conferir'));
assert.strictEqual(V.netVoltage('VCORE').volts, null);
assert.strictEqual(V.netVoltage('VCC').volts, null);
info = V.netVoltage('VIN');
assert.strictEqual(info.volts, null); assert.strictEqual(info.short, '19–20V');
info = V.netVoltage('DCBATOUT_2');
assert.strictEqual(info.volts, null); assert.strictEqual(info.short, 'B+');
assert.strictEqual(V.netVoltage('PPBUS_G3H').short, 'B+');
console.log('sem inventar ok');

// sinal de controle não vira rail, mesmo com tensão no nome
info = V.netVoltage('EN_3V');
assert.strictEqual(info.kind, 'logic'); assert.strictEqual(info.volts, null);
assert.strictEqual(V.netVoltage('5V_PG').kind, 'logic');
assert.ok(V.netVoltage('PLTRST#').label.includes('0 V ativo'));
assert.ok(V.netVoltage('PU1_FB').label.includes('0,6–0,8'));
assert.strictEqual(V.netVoltage('CLK_25M').kind, 'signal');
assert.ok(V.netVoltage('SDA').label.includes('repouso'));
assert.strictEqual(V.netVoltage('USB_DP'), null);
assert.strictEqual(V.netVoltage('EDP_TX'), null);
assert.strictEqual(V.netVoltage('CENTER'), null);
assert.strictEqual(V.netVoltage(''), null);
console.log('sinais ok');

// placa sintética: resumo por peça p/ a etiqueta na placa
function mkBoard(defs) {
  const board = { format: 'TEST', parts: [], pins: [], nails: [], outline: [] };
  defs.forEach(([name, nets], i) => {
    board.parts.push({ name, side: 'top', value: '' });
    nets.forEach((net, k) =>
      board.pins.push({ x: 0, y: 0, net, side: 'top', name: String(k + 1), part: i }));
  });
  return board;
}
const board = mkBoard([
  ['PU4103', ['DCBATOUT_2', 'GND', 'PWR_5V3V_VREG5', '3VALW', 'ACOK']],
  ['PC4113', ['PWR_5V3V_VREG5', 'GND']],
  ['R1', ['+3V3', 'SDA']],
  ['PU4', ['VIN_19V', 'GND', '3VALW', '5VALW', 'PWRGOOD']],
  ['UEC1', ['3VALW', 'GND', 'ACIN', 'PLTRST#']],
  ['U9', ['ACOK', 'SUSP#']],
  ['U10', ['USB_DP', 'USB_DM']],
  ['C9', ['VCC_GFXCORE', 'GND']]
]);
assert.strictEqual(V.partSummary(board, 0), '5V · 3,3V · 0V · B+');
assert.strictEqual(V.partSummary(board, 1), '5V · 0V');
assert.strictEqual(V.partSummary(board, 2), '3,3V'); // SDA não polui
assert.strictEqual(V.partSummary(board, 3), '19V · 5V · 3,3V · 0V');
assert.strictEqual(V.partSummary(board, 4), '3,3V · 0V'); // lógico fora se há rail
assert.strictEqual(V.partSummary(board, 5), 'lóg. 3,3V'); // só lógico: mostra
assert.strictEqual(V.partSummary(board, 6), ''); // nada conhecido: sem etiqueta
assert.strictEqual(V.partSummary(board, 7), '0V'); // GFXCORE sem número inventado
console.log('resumo por peça ok');

// pino a pino p/ o Inspetor
const pins = V.partPins(board, 0);
assert.strictEqual(pins.length, 5);
assert.strictEqual(pins[2].info.volts, 5);
assert.strictEqual(pins[1].info.volts, 0);
assert.strictEqual(pins[4].info.kind, 'logic');
console.log('pino a pino ok');

// LOD da etiqueta: some afastado, selecionada sempre, placa grande exige mais
assert.strictEqual(V.labelFont(30, 20, false, 100), null);
assert.strictEqual(V.labelFont(30, 20, true, 100), 11);
assert.strictEqual(V.labelFont(70, 30, false, 100), 10);
assert.strictEqual(V.labelFont(140, 60, false, 100), 11);
assert.strictEqual(V.labelFont(70, 30, false, 12000), null);
assert.strictEqual(V.labelFont(70, 8, false, 100), null); // fino demais
console.log('LOD ok');

console.log('volts.test.js: tudo passando');
