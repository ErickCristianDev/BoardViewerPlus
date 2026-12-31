/* Testes do conversor (js/convert.js) — Node, sem dependências.
 * Ida e volta: gera BRD2/BVR3 e relê com o parser do próprio projeto. */
'use strict';
const assert = require('assert');
const V = require('../js/convert.js');
const P = require('../js/parser.js');

const board = {
  format: 'KiCad',
  outline: [{ x: 0, y: 0 }, { x: 10000, y: 0 }, { x: 10000, y: 6000 }, { x: 0, y: 6000 }],
  parts: [
    { name: 'U1', value: 'EC', side: 'top', p1: { x: 800, y: 800 }, p2: { x: 3200, y: 3200 } },
    { name: 'C1', value: '10uF', side: 'bottom', p1: null, p2: null },
    { name: 'J1', value: '', side: 'top', p1: null, p2: null }
  ],
  pins: [
    { part: 0, name: '1', net: '+3V3', side: 'top', x: 1000, y: 1000 },
    { part: 0, name: '2', net: 'GND', side: 'top', x: 3000, y: 1000 },
    { part: 1, name: '1', net: '+3V3', side: 'bottom', x: 5000, y: 5000 },
    { part: 1, name: '2', net: 'GND', side: 'bottom', x: 5400, y: 5000 },
    { part: 2, name: 'A1', net: 'USB_DP', side: 'top', x: 9000, y: 1000 },
    { part: -1, name: '', net: 'GND', side: 'top', x: 500, y: 5500 } // solto
  ],
  nails: [
    { probe: '7', x: 600, y: 600, net: 'GND', side: 'top' },
    { probe: '8', x: 9400, y: 5400, net: '+3V3', side: 'bottom' }
  ]
};

// --- BRD2: relê igual (inclusive Y espelhado do lado de baixo) ---
const brd = V.toBRD2(board, 'placa.kicad_pcb');
assert.ok(brd.startsWith('BRDOUT:'));
const rb = P.parseBoard(brd, 'convertida.brd');
assert.strictEqual(rb.format, 'BRD2');
assert.strictEqual(rb.parts.length, 4, '3 peças + TP_LOOSE p/ pino solto');
assert.strictEqual(rb.pins.length, 6);
assert.strictEqual(rb.nails.length, 2);
const c1pin = rb.pins.find(p => rb.parts[p.part].name === 'C1' && p.net === '+3V3');
assert.strictEqual(c1pin.y, 5000, 'Y do lado de baixo volta ao original');
assert.strictEqual(c1pin.side, 'bottom');
assert.strictEqual(rb.parts.find(p => p.name === 'C1').side, 'bottom');
assert.strictEqual(rb.nails[1].y, 5400, 'nail de baixo volta ao original');
assert.ok(rb.pins.some(p => p.net === 'USB_DP'));

// --- BVR3: nome de pino alfanumérico e redes preservados ---
const bvr = V.toBVR3(board);
assert.ok(bvr.startsWith('BVRAW_FORMAT_3'));
const rv = P.parseBoard(bvr, 'convertida.bvr');
assert.strictEqual(rv.format, 'BVR3');
assert.strictEqual(rv.pins.length, 6);
const a1 = rv.pins.find(p => p.name === 'A1');
assert.ok(a1 && a1.net === 'USB_DP' && rv.parts[a1.part].name === 'J1');
assert.strictEqual(rv.parts.find(p => p.name === 'C1').side, 'bottom');

// --- Netlist texto ---
const net = V.toNetlist(board, 'placa.kicad_pcb');
assert.ok(net.includes('GND (4):'), net);
assert.ok(net.includes('U1.2') && net.includes('C1.2') && net.includes('NAIL(7)'));
assert.ok(net.includes('+3V3 (3):'));

// placa vazia não quebra
assert.ok(V.toBRD2({ parts: [], pins: [], nails: [], outline: [] }).includes('PARTS: 0'));
assert.ok(V.toBVR3({ parts: [], pins: [], outline: [] }).includes('BVRAW_FORMAT_3'));

console.log('Conversor BRD2/BVR3/netlist ok');

// v25.34: "A B" e "A_B" são redes diferentes e não fundem na exportação
const collide = { format: 'X', outline: [], parts: [
    { name: 'U 1', side: 'top' }, { name: 'U_1', side: 'top' } ],
  pins: [ { x: 0, y: 0, part: 0, net: 'A B', side: 'top', name: '1' },
          { x: 10, y: 0, part: 1, net: 'A_B', side: 'top', name: '1' } ],
  nails: [] };
const brdC = V.toBRD2(collide);
assert.ok(brdC.includes('NETS: 2'), 'duas redes no BRD2');
assert.ok(brdC.includes('A_B_2'), 'segunda rede com sufixo');
const bvrC = V.toBVR3(collide);
assert.ok(bvrC.includes('PIN_NET A_B\n') && bvrC.includes('PIN_NET A_B_2'));
assert.ok(bvrC.includes('PART_NAME U_1\n') && bvrC.includes('PART_NAME U_1_2'));
// placa grande exporta sem RangeError (bounds iterativo)
const bigPins = [];
for (let i = 0; i < 150000; i++)
  bigPins.push({ x: i % 1000, y: i % 500, part: -1, net: 'GND', side: 'top' });
assert.ok(V.toBRD2({ parts: [], pins: bigPins, nails: [], outline: [] })
  .includes('PINS: 150000'));
console.log('regressão v25.34 convert ok');
