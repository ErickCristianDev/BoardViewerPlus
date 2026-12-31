'use strict';
const assert = require('assert');
const P = require('../js/parts.js');

// decodificação de valor (o que o arquivo traz, sem inventar)
let v = P.parseValue({ name: 'R1', value: '10k' }, 2);
assert.strictEqual(v.base, 10000); assert.strictEqual(v.display, '10 kΩ');
v = P.parseValue({ name: 'R2', value: '4R7' }, 2);
assert.strictEqual(v.base, 4.7); assert.strictEqual(v.display, '4,7 Ω');
v = P.parseValue({ name: 'R3', value: '4k7' }, 2);
assert.strictEqual(v.base, 4700);
v = P.parseValue({ name: 'PR1', value: '10k 1% 1/4W' }, 2);
assert.strictEqual(v.base, 10000); // tolerância não vira dígito do valor
assert.strictEqual(v.tolerance, 1); assert.strictEqual(v.power, 0.25);
v = P.parseValue({ name: 'R4', value: '0R01' }, 2);
assert.strictEqual(v.base, 0.01);
v = P.parseValue({ name: 'R5', value: '103' }, 2);
assert.strictEqual(v.codeDisplay, '10 kΩ'); // código SMD como possibilidade
assert.ok(v.notes.some(n => n.includes('código impresso')));
v = P.parseValue({ name: 'C1', value: '10uF/25V' }, 2);
assert.ok(Math.abs(v.base - 10e-6) < 1e-12);
assert.strictEqual(v.display, '10 µF'); assert.strictEqual(v.voltage, 25);
v = P.parseValue({ name: 'C2', value: '100nF X7R' }, 2);
assert.strictEqual(v.display, '100 nF'); assert.strictEqual(v.dielectric, 'X7R');
v = P.parseValue({ name: 'C3', value: '104' }, 2);
assert.strictEqual(v.codeDisplay, '100 nF');
v = P.parseValue({ name: 'PC1', value: '22uF 6.3V' }, 2);
assert.strictEqual(v.voltage, 6.3);
assert.ok(v.notes.some(n => n.includes('polarizado')));
v = P.parseValue({ name: 'PL1', value: '2.2uH 5A' }, 2);
assert.strictEqual(v.display, '2,2 µH'); assert.strictEqual(v.current, 5);
v = P.parseValue({ name: 'PF1', value: '5A/32V' }, 2);
assert.strictEqual(v.current, 5); assert.strictEqual(v.voltage, 32);
v = P.parseValue({ name: 'Y1', value: '25MHz' }, 2);
assert.strictEqual(v.display, '25 MHz');
v = P.parseValue({ name: 'PU1', value: 'TPS51125' }, 16);
assert.strictEqual(v.model, 'TPS51125'); assert.strictEqual(v.base, null);
v = P.parseValue({ name: 'C9', value: '' }, 2);
assert.strictEqual(v.base, null);
assert.ok(v.notes.some(n => n.includes('não traz o valor')));
console.log('valor ok');

// placa sintética em µm (BVR): caps/resistores com pacote estimado
function twoPin(name, x, y, value, side, netA, netB, pitch) {
  return { part: { name, value, side: side || 'top',
      p1: { x: x - 1000, y: y - 625 }, p2: { x: x + 1000, y: y + 625 } },
    pins: [
      { name: '1', net: netA, x: x - (pitch || 650), y, side: side || 'top' },
      { name: '2', net: netB, x: x + (pitch || 650), y, side: side || 'top' }
    ] };
}
const pieces = [
  twoPin('C1', 0, 0, '10uF/25V', 'top', '+5V', 'GND'),
  twoPin('C2', 10000, 0, '10uF/25V', 'top', '+5V', 'GND'),
  twoPin('C3', 20000, 0, '10uF/6.3V', 'bottom', '+3V3', 'GND'),
  twoPin('C4', 30000, 0, '100nF', 'top', '+5V', 'GND'),
  twoPin('R1', 0, 10000, '10k', 'top', '+5V', 'EN'),
  twoPin('R2', 10000, 10000, '103', 'top', '+3V3', 'EN2'),
  twoPin('R3', 20000, 10000, '4R7', 'top', 'VIN', 'GND')
];
const board = { format: 'BVR3', parts: [], pins: [], nails: [], outline: [] };
pieces.forEach((pc, i) => {
  board.parts.push(pc.part);
  pc.pins.forEach(pin => board.pins.push(Object.assign({ part: i }, pin)));
});
// pacote explícito do arquivo manda
board.parts.push({ name: 'C5', value: '1uF', side: 'top', package: 'C_0603' });
board.pins.push({ part: 7, name: '1', net: '+5V', x: 40000, y: 0, side: 'top' });
board.pins.push({ part: 7, name: '2', net: 'GND', x: 41300, y: 0, side: 'top' });

let pkg = P.packageInfo(board, 0);
assert.strictEqual(pkg.chip, '0805'); // corpo 2,0×1,25 mm estimado
assert.strictEqual(pkg.source, 'estimado');
assert.ok(pkg.note.includes('paquímetro'));
pkg = P.packageInfo(board, 7);
assert.strictEqual(pkg.chip, '0603'); assert.strictEqual(pkg.source, 'arquivo');
console.log('pacote ok:', P.packageInfo(board, 0).label);

// especificação de compra junta valor + tensão + pacote
assert.strictEqual(P.buySpec(board, 0), 'capacitor · 10 µF · ≥25 V · 0805');
assert.ok(P.buySpec(board, 4).includes('10 kΩ'));
console.log('spec ok:', P.buySpec(board, 0));

// guia de teste usa as redes reais e o valor decodificado
let guide = P.testGuide(board, 0);
assert.ok(guide.length >= 2);
assert.ok(guide[0].how.includes('+5V') && guide[0].how.includes('GND'));
assert.ok(guide.some(g => g.how.includes('10 µF')));
guide = P.testGuide(board, 4);
assert.ok(guide[0].expect.includes('paralelo'));
console.log('guia ok');

// substitutos: mesmo valor+pacote primeiro; tensão menor penalizada c/ aviso
const eq = P.equivalents(board, 0);
assert.strictEqual(eq[0].name, 'C2');
assert.ok(eq[0].reasons.some(r => r.includes('mesmo pacote 0805')));
const c3 = eq.find(e => e.name === 'C3');
assert.ok(c3 && c3.warnings.some(w => w.includes('tensão menor')));
assert.ok(!eq.some(e => e.name === 'C4')); // 100nF não substitui 10uF
const eqR = P.equivalents(board, 4);
assert.ok(eqR.some(e => e.name === 'R2')); // 103 (código) = 10k
assert.ok(!eqR.some(e => e.name === 'R3'));
console.log('equivalentes ok:', eq.map(e => e.name + ':' + e.score).join(', '));

// lista de troca: alternar, agrupar, exportar
let list = [];
let r = P.toggleSwap(list, P.swapEntryFor(board, 0));
assert.strictEqual(r.added, true); list = r.list;
list = P.toggleSwap(list, P.swapEntryFor(board, 1)).list;
list = P.toggleSwap(list, P.swapEntryFor(board, 4)).list;
assert.strictEqual(list.length, 3);
assert.ok(P.isInSwapList(list, 'c1'));
const groups = P.groupSwap(list);
assert.strictEqual(groups.length, 2);
assert.strictEqual(groups.find(g => g.labels.includes('C1')).labels.length, 2);
const txt = P.exportSwapTxt('placa.brd', list, '30/12/2026');
assert.ok(txt.includes('2× capacitor · 10 µF · ≥25 V · 0805'));
assert.ok(txt.includes('[C1, C2]'));
const csv = P.exportSwapCsv(list);
assert.ok(csv.startsWith('Quantidade;Especificação'));
assert.ok(csv.includes('2;capacitor'));
r = P.toggleSwap(list, { label: 'C1' });
assert.strictEqual(r.added, false); assert.strictEqual(r.list.length, 2);
// lixo do armazenamento é limpo
assert.deepStrictEqual(P.sanitizeSwapList('não é json'), []);
assert.strictEqual(P.sanitizeSwapList([{ label: 'C1' }, { label: 'c1' }, null]).length, 1);
console.log('lista de troca ok');

console.log('parts.test.js: tudo passou');

// v25.31 regressão: shunt mΩ e fusível mA
assert.strictEqual(P.parseValue({ name: 'PR1', value: '10mΩ' }).base, 0.01);
assert.strictEqual(P.parseValue({ name: 'PF1', value: '500mA/32V' }).current, 0.5);
console.log('regressão v25.31 parts ok');
