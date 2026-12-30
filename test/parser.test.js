'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const P = require('../js/parser.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', 'examples', f));

// BRD2
let b = P.parseBoard(read('exemplo.brd'));
assert.strictEqual(b.format, 'BRD2');
assert.strictEqual(b.outline.length, 4);
assert.strictEqual(b.parts.length, 3);
assert.strictEqual(b.pins.length, 12);
assert.strictEqual(b.nails.length, 2);
assert.strictEqual(b.pins[0].net, 'GND');
assert.strictEqual(b.pins[0].part, 0);
assert.strictEqual(b.pins[8].part, 1);          // R1 começa no pino 8
assert.strictEqual(b.parts[2].side, 'bottom');  // C1
assert.strictEqual(b.pins[10].y, 6000 - 4200);  // pino bottom espelhado
console.log('BRD2 ok:', b.parts.length, 'partes,', b.pins.length, 'pinos');

// BVR3
b = P.parseBoard(read('exemplo.bvr'));
assert.strictEqual(b.format, 'BVR3');
assert.strictEqual(b.parts.length, 2);
assert.strictEqual(b.pins.length, 4);
assert.strictEqual(b.pins[0].x, 1200); // origem da peça + pino
assert.strictEqual(b.pins[0].net, 'GND');
assert.strictEqual(b.pins[2].part, 1);
assert.strictEqual(b.parts[1].side, 'bottom');
console.log('BVR3 ok:', b.parts.length, 'partes,', b.pins.length, 'pinos');

// BVR1 (inline)
const bvr1 = [
  'BVRAW_FORMAT_1', '<<Layout>>', 'cabecalho',
  '0,0', '10,0', '10,6', '0,6',
  '<<Pin>>', 'cabecalho',
  'U1 (T) 1 1 1.2 1.2 1 GND',
  'U1 (T) 2 2 2.8 2.8 1 VCC3V3',
  'R1 (B) 3 1 4.1 1.7 2 VCC3V3',
  '<<Nail>>', 'cabecalho',
  '1 0.5 0.5 1 A1 (T) 1 GND'
].join('\n');
b = P.parseBoard(bvr1);
assert.strictEqual(b.format, 'BVR1');
assert.strictEqual(b.parts.length, 2);
assert.strictEqual(b.pins.length, 3);
assert.strictEqual(b.pins[0].x, 1200);
assert.strictEqual(b.parts[1].side, 'bottom');
assert.strictEqual(b.nails.length, 1);
console.log('BVR1 ok:', b.parts.length, 'partes,', b.pins.length, 'pinos');

// BDV/ASC texto puro (sem codificação)
const skip = Array(8).fill('linha ignorada').join('\n');
const bdv = [
  '<<format.asc>>', skip, '0 0', '10 0', '10 6', '0 6',
  '<<pins.asc>>', skip,
  'Part U1 (T)',
  '1 1 1.2 1.2 1 GND 0',
  '2 2 2.8 2.8 1 VCC3V3 0',
  'Part R1 (B)',
  '3 1 4.1 1.7 2 VCC3V3 0'
].join('\n');
b = P.parseBoard(bdv);
assert.strictEqual(b.format, 'BDV/ASC');
assert.strictEqual(b.parts.length, 2);
assert.strictEqual(b.pins.length, 3);
assert.strictEqual(b.pins[2].side, 'bottom');
console.log('BDV/ASC ok:', b.parts.length, 'partes,', b.pins.length, 'pinos');

// BDV codificado: codifica com a operação inversa e confere o decode
function encodeBDV(text) {
  const bytes = Buffer.from(text.replace(/\n/g, '\r\n'), 'latin1');
  const out = Buffer.alloc(bytes.length);
  let key = 0xa0;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 13 && bytes[i + 1] === 10) key++;
    let c = bytes[i];
    if (c !== 13 && c !== 10 && c !== 0) c = (key - c) & 0xff;
    if (key > 285) key = 159;
    out[i] = c;
  }
  return out;
}
b = P.parseBoard(encodeBDV(bdv));
assert.strictEqual(b.format, 'BDV/ASC');
assert.strictEqual(b.pins.length, 3);
console.log('BDV codificado ok');

// formato desconhecido deve falhar com mensagem clara
assert.throws(() => P.parseBoard('hello world'), /não reconhecido/);
console.log('Todos os testes do parser passaram ✔');
