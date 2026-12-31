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

// ---------- v2: BRD clássico ----------
const brd = [
  'str_length:', '5', 'var_data:', '4 2 4 1',
  'Format:', '0 0', '10000 0', '10000 6000', '0 6000',
  'Parts:', 'U1 5 2', 'R1 9 4',
  'Pins:', '1200 1200 1 1 GND', '2800 2800 2 1 VCC3V3',
  '4100 1700 3 2 VCC3V3', '4700 1700 4 2',
  'Nails:', '4 4700 1700 2 SDA'
].join('\n');
b = P.parseBoard(brd);
assert.strictEqual(b.format, 'BRD');
assert.strictEqual(b.parts.length, 2);
assert.strictEqual(b.pins.length, 4);
assert.strictEqual(b.parts[0].side, 'top');    // código 5
assert.strictEqual(b.parts[1].side, 'bottom'); // código 9
assert.strictEqual(b.pins[3].net, 'SDA');      // Lenovo: rede herdada do nail
assert.strictEqual(b.pins[1].name, '2');
console.log('BRD clássico ok');

// BRD codificado (mesma transformação do formato)
function encodeBRD(text) {
  const bytes = Buffer.from(text, 'latin1');
  const out = Buffer.alloc(bytes.length + 4);
  out.set([0x23, 0xe2, 0x63, 0x28], 0);
  // o 1º byte decodificado precisa ser o cabeçalho; codificamos o texto todo
  // e o parser detecta pelo cabeçalho codificado, então geramos assim:
  const enc = Buffer.alloc(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    let c = bytes[i];
    if (c !== 13 && c !== 10 && c !== 0) {
      // inversa de ~(((c>>6)&3)|(c<<2)): rotaciona de volta
      const d = (~c) & 0xff;
      c = (((d & 3) << 6) | (d >> 2)) & 0xff;
    }
    enc[i] = c;
  }
  return enc;
}
// arquivo codificado real começa com 23 e2 63 28 = "str_" codificado
const encBrd = encodeBRD(brd);
assert.deepStrictEqual([...encBrd.subarray(0, 4)], [0x23, 0xe2, 0x63, 0x28]);
b = P.parseBoard(new Uint8Array(encBrd));
assert.strictEqual(b.format, 'BRD');
assert.strictEqual(b.pins.length, 4);
console.log('BRD codificado ok');

// ---------- v2: CAD ----------
const cad = [
  '###Panel Added',
  'COMP U1 1 0 0 2 2 1 0',
  'COMP R1 2 0 0 4.4 1.7 2 0',
  'C_PIN U1-1 1.2 1.2 0 0 0 0 /GND',
  'C_PIN U1-2 2.8 2.8 0 0 0 0 /VCC3V3',
  'C_PIN R1-1 4.1 1.7 0 0 0 0 /VCC3V3',
  'NET /GND',
  'N_VIA 0.5 0.5 0 1 0'
].join('\n');
b = P.parseBoard(cad);
assert.strictEqual(b.format, 'CAD');
assert.strictEqual(b.parts.length, 2);
assert.strictEqual(b.pins.length, 3);
assert.strictEqual(b.pins[0].net, 'GND');
assert.strictEqual(b.pins[0].x, 1200);
assert.strictEqual(b.parts[1].side, 'bottom');
assert.strictEqual(b.nails.length, 1);
assert.ok(b.outline.length >= 4);
console.log('CAD ok');

// ---------- v2: GenCAD ----------
const gencad = [
  '$HEADER', 'GENCAD 1.4', 'UNITS MM', '$ENDHEADER',
  '$BOARD', 'LINE 0 0 10 0', 'LINE 10 0 10 6', 'LINE 10 6 0 6', 'LINE 0 6 0 0', '$ENDBOARD',
  '$PADS', 'PAD PAD1 ROUND 0.6', '$ENDPADS',
  '$SHAPES', 'SHAPE CHIP', 'PIN 1 PAD1 -0.8 -0.8 TOP 0 0', 'PIN 2 PAD1 0.8 0.8 TOP 0 0', '$ENDSHAPES',
  '$COMPONENTS',
  'COMPONENT U1', 'PLACE 2 2', 'LAYER TOP', 'ROTATION 0', 'SHAPE CHIP 0 0', 'VALUE "STM32"',
  'COMPONENT R1', 'PLACE 5 2', 'LAYER BOTTOM', 'ROTATION 90', 'SHAPE CHIP 0 FLIP', 'VALUE "10k"',
  '$ENDCOMPONENTS',
  '$SIGNALS',
  'SIGNAL GND', 'NODE U1 1',
  'SIGNAL VCC3V3', 'NODE U1 2', 'NODE R1 1',
  '$ENDSIGNALS'
].join('\n');
b = P.parseBoard(gencad);
assert.strictEqual(b.format, 'GenCAD');
assert.strictEqual(b.parts.length, 2);
assert.strictEqual(b.pins.length, 4);
assert.strictEqual(b.pins[0].x, 1200); // (2-0.8)mm em µm
assert.strictEqual(b.pins[0].net, 'GND');
assert.strictEqual(b.pins[0].radius, 300); // drill 0.6mm / 2
assert.strictEqual(b.parts[0].value, 'STM32');
assert.strictEqual(b.parts[1].side, 'bottom');
assert.strictEqual(b.parts[1].value, '10k');
assert.strictEqual(b.pins[2].net, 'VCC3V3');
console.log('GenCAD ok');

// ---------- v2: AD Protel/Altium ASCII ----------
const ad = [
  '|KIND=Protel_Advanced_PCB|VERSION=5.00',
  '|RECORD=Net|ID=0|NAME=GND',
  '|RECORD=Net|ID=1|NAME=VCC3V3',
  '|RECORD=Component|ID=0|LAYER=TOP|X=2000|Y=2000|ROTATION=0|SOURCEDESIGNATOR=U1|COMMENT=STM32',
  '|RECORD=Component|ID=1|LAYER=BOTTOM|X=4400|Y=1700|ROTATION=0|SOURCEDESIGNATOR=R1|COMMENT=10k',
  '|RECORD=Pad|NET=0|NAME=1|COMPONENT=0|X=1200|Y=1200|XSIZE=600|YSIZE=600|LAYER=TOP',
  '|RECORD=Pad|NET=1|NAME=2|COMPONENT=0|X=2800|Y=2800|XSIZE=600|YSIZE=400|LAYER=TOP',
  '|RECORD=Pad|NET=1|NAME=1|COMPONENT=1|X=4100|Y=1700|XSIZE=500|YSIZE=500|LAYER=BOTTOM',
  '|RECORD=Track|LAYER=KEEPOUT|X1=0|Y1=0|X2=10000|Y2=0',
  '|RECORD=Track|LAYER=KEEPOUT|X1=10000|Y1=0|X2=10000|Y2=6000'
].join('\n');
b = P.parseBoard(ad);
assert.strictEqual(b.format, 'AD');
assert.strictEqual(b.parts.length, 2);
assert.strictEqual(b.pins.length, 3);
assert.strictEqual(b.pins[0].net, 'GND');
assert.strictEqual(b.pins[1].radius, 200);
assert.strictEqual(b.parts[1].side, 'bottom');
assert.strictEqual(b.parts[0].value, 'STM32');
assert.ok(b.outline.length >= 4);
console.log('AD ok');

// ---------- v2: CST binário ----------
function buildCST() {
  const chunks = [];
  const i16 = v => { const buf = Buffer.alloc(2); buf.writeInt16LE(v); return buf; };
  const parts = [['U1', 0x0c], ['R1', 0x01]];
  const nets = ['GND', 'VCC3V3'];
  chunks.push(i16(parts.length), Buffer.alloc(4));
  const sec = Buffer.from('Parts', 'latin1');
  chunks.push(i16(sec.length), sec);
  for (const [name, layer] of parts) {
    chunks.push(Buffer.from([name.length]), Buffer.from(name, 'latin1'),
      Buffer.alloc(4), Buffer.from([layer]), Buffer.alloc(6));
  }
  // volta 2 bytes: os 2 últimos do registro anterior são o início da
  // contagem de redes — no arquivo real eles se sobrepõem; aqui ajustamos
  // removendo 2 bytes de zeros e escrevendo a contagem
  let body = Buffer.concat(chunks);
  body = body.subarray(0, body.length - 2);
  const rest = [i16(nets.length)];
  for (const n of nets) rest.push(Buffer.from([n.length]), Buffer.from(n, 'latin1'));
  // cabeçalho da seção CPad: contagem de pinos fica 8 bytes antes de "CPad"
  const pins = [[0, 1, 0, 1200, 1200], [0, 2, 1, 2800, 2800], [1, 3, 1, 4100, 1700]];
  rest.push(i16(pins.length), Buffer.alloc(6), Buffer.from('CPad', 'latin1'));
  for (const [pid, probe, net, x, y] of pins) {
    rest.push(i16(pid), i16(probe), i16(net), i16(x), i16(y), i16(0), Buffer.alloc(4));
  }
  return Buffer.concat([body, ...rest]);
}
b = P.parseBoard(new Uint8Array(buildCST()), 'placa.cst');
assert.strictEqual(b.format, 'CST');
assert.strictEqual(b.parts.length, 3); // U1, R1 + dummy "..."
assert.strictEqual(b.pins.length, 3);
assert.strictEqual(b.pins[0].net, 'GND');
assert.strictEqual(b.pins[2].part, 1);
assert.strictEqual(b.parts[1].side, 'bottom');
console.log('CST ok');

// ---------- v2: criptografados / não suportados: erro honesto ----------
assert.throws(() => P.parseBoard(new Uint8Array([1, 2, 3]), 'placa.fz'), /criptografado.*chave/);
assert.throws(() => P.parseBoard(new Uint8Array([1, 2, 3]), 'placa.cae'), /criptografado.*chave/);
assert.throws(() => P.parseBoard(new Uint8Array(Buffer.from('XZZPCB....'))), /XZZPCB.*chave/);
const allegro = Buffer.alloc(0x100); allegro.write('all', 0xf8, 'latin1');
assert.throws(() => P.parseBoard(new Uint8Array(allegro)), /Allegro/);
console.log('Erros honestos (FZ/CAE/XZZ/Allegro) ok');
console.log('Todos os testes v2 passaram ✔');

// ---------- v7: ASC solto (format.asc + pins.asc [+ nails.asc]) ----------
const ascFormat = [skip, '0 0', '10 0', '10 6', '0 6'].join('\n');
const ascPins = [skip,
  'Part U1 (T)',
  '1 1 1.2 1.2 1 GND 0',
  '2 2 2.8 2.8 1 VCC3V3 0',
  'Part R1 (B)',
  '3 1 4.1 1.7 2 VCC3V3 0'
].join('\n');
const ascNails = [Array(7).fill('linha ignorada').join('\n'),
  '1 1.2 1.2 0 A1 (T) 0 GND',
  '2 4.1 1.7 0 B2 (B) 0 VCC3V3'
].join('\n');
// nomes com caixa/pasta variados + arquivo extra ignorado
b = P.parseASCSet([
  { name: 'FORMAT.ASC', text: ascFormat },
  { name: 'placa/pins.asc', text: ascPins },
  { name: 'nails.asc', text: ascNails },
  { name: 'parts.asc', text: 'não é necessário p/ desenhar' }
]);
assert.strictEqual(b.format, 'ASC solto (format+pins+nails)');
assert.strictEqual(b.outline.length, 4);
assert.strictEqual(b.parts.length, 2);
assert.strictEqual(b.pins.length, 3);
assert.strictEqual(b.pins[2].side, 'bottom');
assert.strictEqual(b.nails.length, 2);
assert.strictEqual(b.nails[0].net, 'GND');
assert.strictEqual(b.nails[1].side, 'bottom');
console.log('ASC solto (3 arquivos) ok');
// sem nails.asc e na forma de mapa nome -> texto
b = P.parseASCSet({ 'format.asc': ascFormat, 'pins.asc': ascPins });
assert.strictEqual(b.format, 'ASC solto (format+pins)');
assert.strictEqual(b.nails.length, 0);
assert.strictEqual(b.pins.length, 3);
console.log('ASC solto (sem nails) ok');
// conjunto incompleto: erro claro nomeando o que faltou
assert.throws(
  () => P.parseASCSet([{ name: 'format.asc', text: ascFormat }]),
  e => e.code === 'ASC_SET_INCOMPLETE' && /faltou pins\.asc/.test(e.message));
// um .asc do conjunto sozinho orienta a selecionar juntos
assert.throws(
  () => P.parseBoard(ascPins, 'pins.asc'),
  e => e.code === 'ASC_SET_INCOMPLETE' && /juntos/.test(e.message));
console.log('ASC solto incompleto: erro guiando ok');
// variante codificada (mesma codificação do BDV), arquivo a arquivo
b = P.parseASCSet([
  { name: 'format.asc', bytes: encodeBDV(ascFormat) },
  { name: 'pins.asc', bytes: encodeBDV(ascPins) },
  { name: 'nails.asc', bytes: encodeBDV(ascNails) }
]);
assert.strictEqual(b.parts.length, 2);
assert.strictEqual(b.pins.length, 3);
assert.strictEqual(b.nails.length, 2);
console.log('ASC solto codificado ok');
console.log('Todos os testes v7 (ASC solto) passaram ✔');

// ---------- v3: FZ/CAE (zlib puro + RC6 com chave do usuário) ----------
const zlib = require('zlib');
const fzContent = [
  'A!REFDES!CIC!SNAME!MIRROR!ROTATE!',
  'S!U1!IC1!CHIP!NO!0!',
  'S!R1!RES!0402!YES!90!',
  'A!NET_NAME!REFDES!PIN_NUMBER!PIN_NAME!PIN_X!PIN_Y!TEST_POINT!RADIUS!',
  'S!GND!U1!1!VSS!1200!1200!0!50!',
  'S!VCC3V3!U1!0!VDD!2800!2800!7!60!',   // PIN_NUMBER 0 -> usa PIN_NAME
  'S!VCC3V3!R1!1!!4100!1700!!40!',
  'S!SDA!R1!2!!4700!1700!!40!',
  'A!TESTVIA!NET_NAME!REFDES!PIN_NUMBER!PIN_NAME!X!Y!LOC!RADIUS!',
  'S!Y!GND!U1!1!VSS!500!500!T!30!'
].join('\r\n');
const fzDescr = [
  'ASUS H81M-E (sintetico)', 'PARTNUMBER\tDESCRIPTION\tQTY\tLOCATIONS\tPARTNUMBER2',
  'PN1\tSTM32F103\t1\tU1\tPN1',
  'PN2\t10k\t1\tR1\tPN2'
].join('\r\n');
function buildFZ(content, descr) {
  const c = zlib.deflateSync(Buffer.from(content, 'latin1'));
  if (!descr) { // variante de seção única: 4 bytes de tamanho + zlib
    const head = Buffer.alloc(4); head.writeUInt32LE(c.length);
    return Buffer.concat([head, c]);
  }
  const d = zlib.deflateSync(Buffer.from(descr, 'latin1'));
  const head = Buffer.alloc(4); head.writeUInt32LE(c.length);
  const mid = Buffer.alloc(4); mid.writeUInt32LE(d.length);
  const tail = Buffer.alloc(4); tail.writeUInt32LE(d.length + 8);
  return Buffer.concat([head, c, mid, d, tail]);
}
function checkFZBoard(b, format) {
  assert.strictEqual(b.format, format);
  assert.strictEqual(b.parts.length, 2);
  assert.strictEqual(b.pins.length, 4);
  assert.strictEqual(b.parts[0].side, 'top');
  assert.strictEqual(b.parts[1].side, 'bottom'); // MIRROR=YES
  assert.strictEqual(b.pins[0].net, 'GND');
  assert.strictEqual(b.pins[0].name, '1');
  assert.strictEqual(b.pins[1].name, 'VDD');      // variante PIN_NAME
  assert.strictEqual(b.pins[1].probe, '7');
  assert.strictEqual(b.pins[2].part, 1);
  assert.strictEqual(b.pins[2].side, 'bottom');
  assert.strictEqual(b.nails.length, 1);
  assert.strictEqual(b.nails[0].net, 'GND');
  assert.ok(b.outline.length >= 4);
}
// chave de teste gerada aqui (NÃO é chave real de fabricante):
// palavras pseudoaleatórias com o bit 0 ajustado p/ a paridade conferir
function makeTestKey(kind) {
  const words = [];
  let seed = 0x12345678;
  for (let i = 0; i < 44; i++) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    words.push(seed);
  }
  // ajuste palavra a palavra: virar o bit 0 inverte a paridade da palavra
  const parityOf = w => {
    let t = w >>> 0;
    t ^= t >>> 16; t ^= t >>> 8; t ^= t >>> 4; t ^= t >>> 2; t ^= t >>> 1;
    return (~t) & 1;
  };
  // paridades públicas do formato (conferidas no OpenBoardView)
  const FZ_P = [0,1,1,0,1,0,1,0,0,0,1,0,0,1,1,0,1,1,0,1,0,0,0,1,1,1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,1,1,0,1];
  const CAE_P = [1,0,1,0,0,1,0,1,1,1,1,1,1,0,0,0,0,1,1,1,0,1,0,1,1,0,0,0,1,0,0,0,1,0,1,0,1,1,0,1,1,1,0,0];
  const parity = kind === 'cae' ? CAE_P : FZ_P;
  for (let i = 0; i < 44; i++)
    if (parityOf(words[i]) !== parity[i]) words[i] = (words[i] ^ 1) >>> 0;
  assert.ok(P.checkFZKey(words, kind), 'chave de teste com paridade válida');
  return words;
}
const keyToText = words =>
  words.map(w => '0x' + w.toString(16).padStart(8, '0')).join(' ');

// KiCad (.kicad_pcb): footprint rotacionado, bottom, thru-hole, via, Edge.Cuts fora de ordem
b = P.parseBoard(read('exemplo.kicad_pcb'), 'exemplo.kicad_pcb');
assert.strictEqual(b.format, 'KiCad');
assert.strictEqual(b.parts.length, 3);
assert.strictEqual(b.pins.length, 6);            // np_thru_hole (fixação) fora
assert.strictEqual(b.parts[0].name, 'U1');
assert.strictEqual(b.parts[0].value, 'LM358');   // property Value
assert.strictEqual(b.pins[0].net, 'GND');
assert.ok(Math.abs(b.pins[0].x - 10000) < 1);    // rot 90°: (-2,0) -> (10,12) mm
assert.ok(Math.abs(b.pins[0].y - 12000) < 1);
assert.ok(Math.abs(b.pins[1].y - 8000) < 1);     // (2,0) -> (10,8) mm
assert.strictEqual(b.parts[1].side, 'bottom');   // R1 no B.Cu (fp_text antigo)
assert.strictEqual(b.parts[1].value, '10k');
assert.strictEqual(b.pins[2].side, 'bottom');
assert.strictEqual(b.pins[2].x, 24200);          // 25 - 0.8 mm em µm
assert.strictEqual(b.parts[2].type, 'ThroughHole');
assert.strictEqual(b.pins[4].side, 'both');      // thru-hole *.Cu
assert.strictEqual(b.nails.length, 1);           // via como test point
assert.strictEqual(b.nails[0].net, 'GND');       // rede pelo id da declaração
assert.strictEqual(b.outline.length, 5);         // retângulo encadeado (fecha no início)
console.log('KiCad ok:', b.parts.length, 'partes,', b.pins.length, 'pinos, contorno', b.outline.length, 'pts');

// EAGLE XML (.brd 6+): rotação, espelhado (MR), thru-hole, via, Dimension,
// pacote homônimo em outra biblioteca e entidade XML no valor
b = P.parseBoard(read('exemplo-eagle.brd'), 'exemplo-eagle.brd');
assert.strictEqual(b.format, 'EAGLE');
assert.strictEqual(b.parts.length, 4);
assert.strictEqual(b.pins.length, 8);
assert.strictEqual(b.parts[0].value, 'LM358');
assert.ok(Math.abs(b.pins[0].x - 10000) < 1);    // R90: (-2,0) -> (10,8) mm
assert.ok(Math.abs(b.pins[0].y - 8000) < 1);
assert.ok(Math.abs(b.pins[1].y - 12000) < 1);    // (2,0) -> (10,12) mm
assert.strictEqual(b.pins[0].net, 'GND');        // contactref
assert.strictEqual(b.parts[1].side, 'bottom');   // MR90 = espelhado
assert.strictEqual(b.parts[1].value, '10k & 1%'); // &amp; decodificado
assert.ok(Math.abs(b.pins[2].x - 25000) < 1);    // MR90: (-0.8,0) -> (25,14.2)
assert.ok(Math.abs(b.pins[2].y - 14200) < 1);
assert.ok(Math.abs(b.pins[3].y - 15800) < 1);
assert.strictEqual(b.pins[2].side, 'bottom');
assert.strictEqual(b.parts[2].type, 'ThroughHole');
assert.strictEqual(b.pins[4].side, 'both');
assert.strictEqual(b.pins[6].x, 29000);          // R0805 da outra biblioteca (±1 mm)
assert.strictEqual(b.nails.length, 1);           // via como test point
assert.strictEqual(b.nails[0].net, 'GND');
assert.strictEqual(b.outline.length, 5);         // Dimension encadeado fora de ordem
// esquemático .sch e EAGLE binário antigo: erro honesto, sem fingir suporte
assert.throws(
  () => P.parseBoard('<eagle version="9.0"><drawing><schematic></schematic></drawing></eagle>', 'placa.sch'),
  /sem <board>/);
assert.throws(
  () => P.parseBoard(new Uint8Array([0x10, 0x00, 0x64, 0x00, 1, 2, 3]), 'placa.brd'),
  /EAGLE antigo \(binário/);
console.log('EAGLE ok:', b.parts.length, 'partes,', b.pins.length, 'pinos, contorno', b.outline.length, 'pts');


// IPC-D-356A (.ipc métrico): through, SMD topo/baixo, via, N/C, tooling 367 fora
b = P.parseBoard(read('exemplo.ipc'), 'exemplo.ipc');
assert.strictEqual(b.format, 'IPC-D-356');
assert.strictEqual(b.parts.length, 4);
assert.strictEqual(b.pins.length, 9);
assert.strictEqual(b.parts[0].type, 'ThroughHole'); // 317
assert.strictEqual(b.pins[0].net, '+19V');
assert.strictEqual(b.pins[0].x, 5000);              // CUST 1: 0,001 mm = 1 µm
assert.strictEqual(b.pins[0].side, 'both');         // A00
assert.strictEqual(b.pins[2].side, 'top');          // A01
assert.strictEqual(b.pins[2].radius, 500);          // pad 2000x1000 -> raio 500 µm
assert.strictEqual(b.parts[2].side, 'bottom');      // R1 só com A02
assert.strictEqual(b.pins[7].net, '');              // N/C vira rede vazia
assert.strictEqual(b.nails.length, 1);              // VIA como test point
assert.strictEqual(b.nails[0].net, 'GND');
assert.strictEqual(b.outline.length, 4);            // caixa dos pinos (sem contorno no formato)
// imperial (CUST 0): 0,0001" = 2,54 µm; detecção pelo conteúdo, sem extensão
const ipcImperial = [
  'C  IPC-D-356A Netlist',
  'P  UNITS CUST 0',
  '327VCC              U1    -1          A01X+010000Y+020000X0500Y0500R000 S1',
  '327GND              U1    -2          A01X+010000Y+030000X0500Y0500R000 S1',
  '999'
].join('\n');
b = P.parseBoard(ipcImperial, 'placa-sem-extensao');
assert.strictEqual(b.format, 'IPC-D-356');
assert.ok(Math.abs(b.pins[0].x - 25400) < 0.01);    // 1" em µm
assert.ok(Math.abs(b.pins[0].y - 50800) < 0.01);    // 2" em µm
console.log('IPC-D-356 ok: métrico, imperial, via, N/C e tooling fora');

// Pick & Place KiCad .pos: valor/pacote/rotação/lado, sem pinos inventados
b = P.parseBoard(read('exemplo.pos'), 'exemplo.pos');
assert.strictEqual(b.format, 'Pick&Place');
assert.strictEqual(b.parts.length, 4);
assert.strictEqual(b.pins.length, 0);              // formato não traz pinos/redes
assert.strictEqual(b.parts[0].value, 'STM32F103');
assert.strictEqual(b.parts[0].package, 'LQFP-48');
assert.strictEqual(b.parts[1].rotation, 90);
assert.ok(Math.abs((b.parts[1].p2.x - b.parts[1].p1.x) - 1250) < 1); // 0805 girado: largura 1,25 mm
assert.ok(Math.abs((b.parts[1].p2.y - b.parts[1].p1.y) - 2000) < 1);
assert.strictEqual(b.parts[2].side, 'bottom');
assert.strictEqual(b.outline.length, 4);
// CSV estilo Altium/JLCPCB: cabeçalho detectado pelo conteúdo, sufixo mm e valor com vírgula
const centroidCsv = [
  'Designator,Val,Package,Mid X,Mid Y,Rotation,Layer',
  'R2,"10k, 1%",0805,5.5mm,2mm,270,Top',
  'U2,AMS1117,SOT-223,1000mil,0.5inch,0,Bottom'
].join('\n');
b = P.parseBoard(centroidCsv, 'centroid.csv');
assert.strictEqual(b.format, 'Pick&Place');
assert.strictEqual(b.parts[0].value, '10k, 1%');
assert.strictEqual((b.parts[0].p1.x + b.parts[0].p2.x) / 2, 5500);
assert.strictEqual(b.parts[1].side, 'bottom');
assert.ok(Math.abs((b.parts[1].p1.x + b.parts[1].p2.x) / 2 - 25400) < 1); // 1000 mil = 25,4 mm
assert.ok(Math.abs((b.parts[1].p1.y + b.parts[1].p2.y) / 2 - 12700) < 1); // 0,5" = 12,7 mm
console.log('Pick&Place ok: .pos KiCad, CSV centroid, unidades e rotação');

(async () => {
  // 1) FZ-zlib puro (dominante em campo), sem chave nenhuma
  const plainFZ = buildFZ(fzContent, fzDescr);
  b = await P.parseBoardAsync(new Uint8Array(plainFZ), 'ASUS H81M-E_DP_1.01 (BDV).fz');
  checkFZBoard(b, 'FZ');
  assert.strictEqual(b.parts[0].value, 'STM32F103'); // descrição/BOM
  assert.strictEqual(b.parts[1].value, '10k');
  console.log('FZ-zlib (com descrição) ok');

  // 2) FZ-zlib de seção única + detecção pelo conteúdo (sem extensão)
  b = await P.parseBoardAsync(new Uint8Array(buildFZ(fzContent)), 'placa-sem-extensao');
  checkFZBoard(b, 'FZ');
  console.log('FZ-zlib seção única / sniff ok');

  // 3) FZ RC6 criptografado com chave de teste (paridade válida)
  const fzKey = makeTestKey('fz');
  const encrypted = P.fzRc6Crypt(new Uint8Array(plainFZ), fzKey, true);
  assert.notDeepStrictEqual([...encrypted.subarray(4, 6)], [0x78, 0x9c]);
  // sem chave: erro honesto pedindo a chave nas configurações
  await assert.rejects(
    P.parseBoardAsync(encrypted, 'placa.fz'),
    e => e.code === 'FZ_KEY_MISSING' && /criptografado: cole a chave FZ nas configurações/.test(e.message));
  // chave com paridade errada
  const badKey = fzKey.slice(); badKey[0] = (badKey[0] ^ 1) >>> 0;
  await assert.rejects(
    P.parseBoardAsync(encrypted, 'placa.fz', { fzKey: keyToText(badKey) }),
    e => e.code === 'FZ_KEY_INVALID');
  // chave certa, colada como texto hex
  b = await P.parseBoardAsync(encrypted, 'placa.fz', { fzKey: keyToText(fzKey) });
  checkFZBoard(b, 'FZ');
  assert.strictEqual(b.parts[0].value, 'STM32F103');
  // e também pelo caminho síncrono (Node)
  b = P.parseBoard(encrypted, 'placa.fz', { fzKey });
  checkFZBoard(b, 'FZ');
  console.log('FZ RC6 com chave do usuário ok');

  // 4) CAE: mesmo container, paridade/chave próprias
  const caeKey = makeTestKey('cae');
  const encCae = P.fzRc6Crypt(new Uint8Array(plainFZ), caeKey, true);
  b = await P.parseBoardAsync(encCae, 'placa.cae', { caeKey: keyToText(caeKey) });
  checkFZBoard(b, 'CAE');
  console.log('CAE RC6 ok');

  // 5) UNIT:millimeters escala p/ thou
  const mmContent = 'UNIT:millimeters\r\n' + fzContent.replace('1200!1200', '30.48!30.48');
  b = await P.parseBoardAsync(new Uint8Array(buildFZ(mmContent)), 'mm.fz');
  assert.ok(Math.abs(b.pins[0].x - 30.48 * 25.4) < 0.01);
  console.log('FZ UNIT:millimeters ok');

  console.log('Todos os testes v3 (FZ/CAE) passaram ✔');
})().catch(e => { console.error(e); process.exit(1); });

// v22: Gerber RS-274X (pads D03, contorno G36, lado pelo nome) e
// Excellon (furos como test points, broca no rótulo, INCH)
{
  const gerber = [
    'G04 teste*', '%FSLAX46Y46*%', '%MOMM*%',
    '%ADD10C,0.800*%', '%ADD11R,1.600X0.800*%',
    'G36*', 'X0Y0D02*', 'X50000000Y0D01*', 'X50000000Y30000000D01*',
    'X0Y30000000D01*', 'X0Y0D01*', 'G37*',
    'D10*', 'X10000000Y10000000D03*', 'X20000000D03*',
    'D11*', 'X30000000Y20000000D03*', 'M02*'
  ].join('\n');
  const g = P.parseBoard(gerber, 'placa.gtl');
  assert.strictEqual(g.format, 'Gerber');
  assert.strictEqual(g.pins.length, 3);
  assert.strictEqual(g.pins[0].x, 10000); assert.strictEqual(g.pins[0].radius, 400);
  assert.strictEqual(g.pins[1].y, 10000); // Y herdado
  assert.strictEqual(g.pins[2].radius, 800);
  assert.strictEqual(g.outline.length, 5);
  assert.strictEqual(P.parseBoard(gerber, 'placa.gbl').pins[0].side, 'bottom');
  // polegada: 1.0" = 25400 µm
  const gin = P.parseBoard('%FSLAX25Y25*%\n%MOIN*%\n%ADD10C,0.032*%\nD10*\nX100000Y200000D03*\nM02*', 'p.gbr');
  assert.strictEqual(gin.pins[0].x, 25400); assert.strictEqual(gin.pins[0].y, 50800);
  console.log('Gerber RS-274X ok');

  // v24: Gerber X2 — atributos .N/.C/.P dão rede/componente ao pad,
  // FileFunction define o lado, %TD% apaga atributo
  const gx2 = [
    '%TF.FileFunction,Copper,L2,Bot*%',
    '%FSLAX46Y46*%', '%MOMM*%', '%ADD10C,0.800*%',
    'D10*',
    '%TO.N,GND*%', '%TO.C,C1*%', '%TO.P,C1,1*%',
    'X10000000Y10000000D03*',
    '%TO.N,+3V3*%', '%TO.P,C1,2*%',
    'X14000000Y10000000D03*',
    '%TD*%',
    'X30000000Y20000000D03*', // sem atributo: pad solto
    '%TO.N,VIN\\u005F19V*%', '%TO.C,J1*%',
    'X40000000Y20000000D03*', // .C sem .P: pino numerado na ordem
    'M02*'
  ].join('\n');
  const x2 = P.parseBoard(gx2, 'camada.gbr'); // nome não diz o lado
  assert.strictEqual(x2.format, 'Gerber X2');
  assert.strictEqual(x2.parts.length, 2);
  assert.strictEqual(x2.pins.length, 4);
  assert.strictEqual(x2.pins[0].net, 'GND');
  assert.strictEqual(x2.pins[0].name, '1');
  assert.strictEqual(x2.parts[x2.pins[0].part].name, 'C1');
  assert.strictEqual(x2.pins[1].net, '+3V3');
  assert.strictEqual(x2.pins[1].name, '2');
  assert.strictEqual(x2.pins[2].net, '', 'TD apagou os atributos');
  assert.strictEqual(x2.pins[2].part, -1);
  assert.strictEqual(x2.pins[3].net, 'VIN_19V', 'escape \\uXXXX decodificado');
  assert.strictEqual(x2.pins[3].name, '1');
  assert.ok(x2.pins.every(p => p.side === 'bottom'), 'FileFunction Bot manda no lado');
  assert.ok(x2.parts[0].p1 && x2.parts[0].p2, 'caixa do componente a partir dos pads');
  console.log('Gerber X2 ok');

  const drl = ['M48', ';FILE_FORMAT=3:3', 'METRIC,TZ', 'T1C0.800', 'T2C3.200',
    '%', 'G90', 'G05', 'T1', 'X10.0Y10.0', 'X20000Y10000', 'T2', 'X2.5Y2.5', 'M30'].join('\n');
  const d = P.parseBoard(drl, 'placa.drl');
  assert.strictEqual(d.format, 'Excellon');
  assert.strictEqual(d.nails.length, 3);
  assert.strictEqual(d.nails[0].probe, 'T1 Ø0,8mm');
  assert.strictEqual(d.nails[1].x, 20000); // inteiro 3:3 = 20,000 mm
  assert.strictEqual(d.nails[2].radius, 1600);
  assert.strictEqual(d.outline.length, 4);
  console.log('Excellon ok');
}

// v26: extensão maiúscula/desconhecida/renomeada — conteúdo manda
{
  assert.strictEqual(P.parseBoard(read('exemplo.brd'), 'PLACA.BRD').format, 'BRD2');
  assert.strictEqual(P.parseBoard(read('exemplo.bvr'), 'placa.bin').format, 'BVR3');
  assert.strictEqual(P.parseBoard(read('exemplo.kicad_pcb'), 'PLACA.KICAD_PCB').format, 'KiCad');
  assert.strictEqual(P.parseBoard(read('exemplo-eagle.brd'), 'placa.xml').format, 'EAGLE');
  assert.strictEqual(P.parseBoard(read('exemplo.ipc'), 'placa.356').format, 'IPC-D-356');
  assert.strictEqual(P.parseBoard(read('exemplo.pos'), 'centroid.txt').format, 'Pick&Place');
  assert.strictEqual(P.parseBoard(read('exemplo.gtl'), 'camada.top').format, 'Gerber');
  assert.strictEqual(P.parseBoard(read('exemplo.drl'), 'furos.nc').format, 'Excellon');
  assert.strictEqual(P.parseBoard(new Uint8Array(buildCST()), 'placa-sem-extensao').format, 'CST');
  assert.strictEqual(P.parseBoard(new Uint8Array(buildCST()), 'PLACA.CST').format, 'CST');
  assert.ok(P.SUPPORTED_EXTENSIONS.includes('kicad_pcb'));
  assert.ok(P.SUPPORTED_EXTENSIONS.includes('356'));
  assert.ok(P.SUPPORTED_EXTENSIONS.includes('pho'));
  console.log('extensão maiúscula/desconhecida: detecção por conteúdo ok');
}

// TVW (Tebo-ICT View): binário multicamada, pino -> pad -> rede
{
  const chunks = [];
  const u8 = v => chunks.push(Buffer.from([v]));
  const u32 = v => { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); chunks.push(b); };
  const s32 = v => { const b = Buffer.alloc(4); b.writeInt32LE(v); chunks.push(b); };
  const vec = (x, y) => { s32(x); s32(y); };
  const pstr = s => { u8(s.length); chunks.push(Buffer.from(s, 'latin1')); };
  const zeros = n => chunks.push(Buffer.alloc(n));
  // cabeçalho (strings ofuscadas: decodificam p/ Tebo-ictview/LianBao)
  pstr('O95w-28ps49m 02v9o.'); u32(1); pstr('G34vS4z'); u8(0);
  pstr('Y960v50n cd, cfbd'); zeros(3); u32(22); u32(2); u32(2); u32(2);
  // camada TOP (lógica): 1 forma, 2 pads
  u32(3); u32(2); u32(1); pstr('TOP'); pstr('TOP'); pstr('E:\\DFT\\x.cad');
  u32(1); u32(0); u32(0);
  u32(11); u32(1); vec(2000, 1000); u32(1); zeros(8);      // forma D10
  u32(1); u32(0); u32(1);                                  // ordem normal
  u32(2); u32(2);                                          // pads
  s32(0); u32(10); vec(10000, 20000); u8(0); u8(1); u8(0); u8(0); u8(0); u8(0);
  s32(1); u32(10); vec(30000, 20000); u8(0); u8(1); u8(0); u8(0); u8(0); u8(0);
  u32(0); u32(0); u32(0);                                  // linhas/arcos/superfícies
  u32(0); u32(0); u32(7);                                  // textos
  for (let i = 0; i < 9; i++) u32(i === 2 ? 4 : 0);        // test points
  // camada OUTLINE (furação): retângulo de 4 segmentos
  u32(1); u32(2); u32(1); pstr('OUTLINE'); pstr('OUTLINE'); pstr('E:\\DFT\\x.cad');
  u32(12); u32(0); u32(0); u32(0); u32(0); u32(1); u8(0);
  u32(4); u32(0); zeros(16);
  [[0, 0, 40000, 0], [40000, 0, 40000, 30000], [40000, 30000, 0, 30000], [0, 30000, 0, 0]]
    .forEach(sg => { u8(0x0a); s32(-1); u32(1); vec(sg[0], sg[1]); vec(sg[2], sg[3]); u32(0); });
  zeros(16);                                               // separador
  u32(2); u32(2); pstr('GND'); pstr('+3V3');               // redes
  u32(0); u32(0); u32(4); pstr('ProbeDB'); u32(11811); u32(0); // probes
  u32(0); u32(7874); for (let i = 0; i < 8; i++) pstr(''); // fixtures
  for (let i = 0; i < 2; i++) { u32(3); pstr('Fixture'); u32(0); u32(0); vec(0, 0); }
  u32(0); u32(0); vec(0, 0); u32(1); u32(1); u8(0); u8(0); u8(0); u8(0);
  zeros(16); zeros(6); u32(0); u32(0); u32(0); u32(0); u8(0); u8(0);
  u32(1); u32(0);                                          // 1 componente
  pstr('R1'); vec(8000, 18000); vec(32000, 22000); vec(20000, 20000);
  s32(0); u32(0); u32(3); u32(0); s32(0); u8(0);
  pstr('10K'); pstr(''); pstr(''); pstr('R0402');
  u32(2); u32(0); u32(0);                                  // pinos, camada TOP
  u32(0); u32(0); u32(1); pstr('1'); u32(0);
  u32(8); u32(0); u32(2); pstr('2'); u32(0);
  const tvw = Buffer.concat(chunks);
  const t = P.parseBoard(new Uint8Array(tvw), 'placa.tvw');
  assert.strictEqual(t.format, 'TVW');
  assert.strictEqual(t.parts.length, 1);
  assert.strictEqual(t.parts[0].name, 'R1');
  assert.strictEqual(t.parts[0].side, 'top');
  assert.strictEqual(t.parts[0].value, '10K');
  assert.strictEqual(t.parts[0].package, 'R0402');
  assert.strictEqual(t.pins.length, 2);
  assert.strictEqual(t.pins[0].net, 'GND');
  assert.strictEqual(t.pins[1].net, '+3V3');
  assert.strictEqual(t.pins[0].x, 10000 * 0.254);           // centésimo de mil -> µm
  assert.ok(t.outline.length >= 4, 'contorno encadeado da camada OUTLINE');
  assert.strictEqual(P.parseBoard(new Uint8Array(tvw), 'renomeado.bin').format, 'TVW',
    'detecção por conteúdo (cabeçalho Tebo-ictview)');
  assert.ok(P.SUPPORTED_EXTENSIONS.includes('tvw'));
  assert.throws(() => P.parseTVW(new Uint8Array(tvw.subarray(0, 60))), /TVW/);
  console.log('TVW sintético ok:', t.parts.length, 'parte,', t.pins.length, 'pinos');

  // arquivo real do Erick (ThinkPad T14 Gen 3, LCFC JT4C0), se presente
  const real = path.join(__dirname, '..', '..', '..', 'user', 'files',
    'LENOVO_ThinkPad_T14_Gen_3_T16_Gen_1_LCFC_JT4C0_JT6C0_JP4C0_JP6C0_BOARDVIEW_BDV__.TVW__BOARDVIEW_BDV__.TVW___0_kmnp.tvw');
  if (fs.existsSync(real)) {
    const r = P.parseBoard(fs.readFileSync(real), 'thinkpad.tvw');
    assert.strictEqual(r.format, 'TVW');
    assert.strictEqual(r.parts.length, 4463);
    assert.strictEqual(r.pins.length, 13156);
    assert.strictEqual(r.outline.length, 414);
    assert.strictEqual(r.tvw.layers.length, 20);
    assert.strictEqual(r.pins.filter(pn => pn.net === 'GND').length, 3237);
    const pu = r.parts.findIndex(pn => pn.name === 'PU0701');
    assert.ok(pu >= 0);
    assert.deepStrictEqual(r.pins.filter(pn => pn.part === pu).map(pn => pn.net),
      ['VCC1R8_EN', 'V1R8_SUS_PWRGD', 'VCC1R8_FB', 'GND', 'VCC1R8_SW', 'VCC1R8_VIN']);
    console.log('TVW real (ThinkPad T14 Gen 3) ok:', r.parts.length, 'partes,',
      r.pins.length, 'pinos,', r.tvw.layers.length, 'camadas');
  }
  // arquivo real do Erick (Gigabyte GA-H81M-S2PV rev. 2.0): variante
  // antiga do TVW — string extra no cabeçalho, camada de furação
  // vazia e metadados 2 bytes mais curtos
  const giga = path.join(__dirname, '..', '..', '..', 'user', 'files',
    'GA-H81M-S2PV_Rev2.0.tvw');
  if (fs.existsSync(giga)) {
    const g = P.parseBoard(fs.readFileSync(giga), 'GA-H81M-S2PV_Rev2.0.tvw');
    assert.strictEqual(g.format, 'TVW');
    assert.strictEqual(g.parts.length, 1676);
    assert.strictEqual(g.pins.length, 6797);
    assert.strictEqual(g.tvw.layers.length, 14);
    assert.ok(g.pins.every(pn => pn.net), 'todo pino com rede');
    // corpo do conector ATX recentrado nos pinos (não deslocado)
    const atx = g.parts.findIndex(pn => pn.name === 'ATX');
    const atxPins = g.pins.filter(pn => pn.part === atx);
    const atxCx = (Math.min(...atxPins.map(pn => pn.x)) +
      Math.max(...atxPins.map(pn => pn.x))) / 2;
    assert.ok(Math.abs((g.parts[atx].p1.x + g.parts[atx].p2.x) / 2 - atxCx) < 1,
      'ATX sobre os próprios pinos');
    console.log('TVW real (GA-H81M-S2PV) ok:', g.parts.length, 'partes,',
      g.pins.length, 'pinos,', g.tvw.layers.length, 'camadas');
  }
}

// v25.33 regressão: pinStart negativo, rede __proto__, Infinity, órfão, CST lixo
{
  const txt = ['BRDOUT: 0 0 1000', '0 0', '1000 0', '1000 1000', '0 1000',
    'NETS:', '1 __proto__', '2 GND', 'PARTS:', 'U1 0 0 10 10 -2 1',
    'PINS:', '1e999 5 1 1', '10 10 2 1'].join('\n');
  const bb = P.parseBoard(txt, 'x.brd');
  assert.strictEqual(bb.pins[0].net, '__proto__');
  assert.strictEqual(bb.pins[0].x, 0); // Infinity não entra
  assert.strictEqual(bb.pins[0].part, 0);
  const orf = ['str_length:', '5', 'var_data:', '4 1 2 0', 'Format:',
    '0 0', '10 0', '10 10', '0 10', 'Parts:', 'U1 5 2', 'Pins:',
    '1 1 1 999 GND', '2 2 2 -5 VCC', 'Nails:'].join('\n');
  assert.deepStrictEqual(P.parseBoard(orf).pins.map(p => p.part), [-1, -1]);
  const cst = Buffer.alloc(32); cst.write('CPad', 20);
  assert.throws(() => P.parseBoard(new Uint8Array(cst), 'x.cst'), /sem componentes/);
  const zlib = require('zlib');
  const fz = Buffer.concat([Buffer.from([0, 0, 0, 0]),
    zlib.deflateSync(Buffer.alloc(1000))]);
  assert.throws(() => P.parseBoard(new Uint8Array(fz.subarray(0, 10)), 'x.fz'),
    /truncado ou corrompido/);
  console.log('regressão v25.33 parser ok');
}
