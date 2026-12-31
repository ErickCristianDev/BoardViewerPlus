'use strict';
const assert = require('assert');
const L = require('../js/lab.js');

// placa sintética: VIN -> F1 -> VIN_F -> PL1 -> +5V ; R99 0R liga
// +5V a +5VS ; FB1 liga +3V3 a +3V3A ; shunt PR1 no caminho da bateria
function mkBoard() {
  const parts = [], pins = [];
  function part(name, value, nets, side) {
    const pi = parts.length;
    parts.push({ name, value: value || '', side: side || 'top' });
    nets.forEach((net, i) => pins.push({
      part: pi, name: String(i + 1), net, x: pi * 10 + i, y: 0, side: side || 'top'
    }));
    return pi;
  }
  part('F1', '3A/32V', ['VIN', 'VIN_F']);
  part('PL1', '4.7uH', ['VIN_F', '+5V']);
  part('R99', '0R', ['+5V', '+5VS']);
  part('FB1', '120R@100MHz', ['+3V3', '+3V3A']);
  part('PR1', '0R01', ['BATT+', 'BATT_SENSE']);
  part('R10', '10k', ['+3V3', 'EN']);          // resistor alto: não é ponte
  part('C10', '10uF', ['+5V', 'GND']);          // capacitor: não é ponte
  part('PU1', 'TPS51125', ['VIN_F', 'GND', '+3V3', '+5V', 'EN', 'PGOOD', 'FB_3V', 'VREG3']);
  part('U7', '', ['GND', '+3V3', 'SMBCLK', 'SMBDAT', 'NC1', 'NC2', 'NC3', 'ALERT#']);
  part('U8', '', ['+5V', 'GND', 'USB_DP', 'USB_DM']);
  return { parts, pins, format: 'teste' };
}
const board = mkBoard();

// ohms: notações de bancada sem confundir megaohm com miliohm
assert.strictEqual(L.resistorOhms('0R'), 0);
assert.strictEqual(L.resistorOhms('4R7'), 4.7);
assert.strictEqual(L.resistorOhms('0R01'), 0.01);
assert.strictEqual(L.resistorOhms('R005'), 0.005);
assert.strictEqual(L.resistorOhms('10mΩ'), 0.01);
assert.strictEqual(L.resistorOhms('10k'), 10000);
assert.strictEqual(L.resistorOhms('1M'), 1000000);
assert.strictEqual(L.resistorOhms('JUMPER'), 0);
assert.strictEqual(L.resistorOhms(''), null);
console.log('ohms ok');

// pontes: só quem conduz em DC, com confiança honesta
const bridges = L.findBridges(board);
const byName = Object.fromEntries(bridges.map(b => [b.name, b]));
assert.deepStrictEqual(Object.keys(byName).sort(),
  ['F1', 'FB1', 'PL1', 'PR1', 'R99']);
assert.strictEqual(byName.F1.kind, 'fuse');
assert.strictEqual(byName.F1.confidence, 'alta');
assert.strictEqual(byName.PL1.kind, 'inductor');
assert.strictEqual(byName.PL1.confidence, 'media');
assert.strictEqual(byName.R99.kind, 'zero');
assert.strictEqual(byName.PR1.kind, 'shunt');
assert.strictEqual(byName.FB1.kind, 'bead');
assert.strictEqual(L.bridgeInfo({ name: 'R10', value: '10k' }), null);
assert.strictEqual(L.bridgeInfo({ name: 'C10', value: '10uF' }), null);
assert.strictEqual(L.bridgeInfo({ name: 'Q1', value: '' }), null);
console.log('pontes ok');

// grupos de continuidade: VIN..+5VS é um ponto só em DC
const groups = L.continuityGroups(board);
const big = groups.find(g => g.nets.includes('VIN'));
assert.deepStrictEqual(big.nets, ['+5V', '+5VS', 'VIN', 'VIN_F']);
const aliases = L.aliasesFor(board, '+5V');
assert.deepStrictEqual(aliases.aliases, ['+5VS', 'VIN', 'VIN_F']);
assert.strictEqual(L.aliasesFor(board, 'EN').aliases.length, 0);
// sem pontes médias, o indutor sai e VIN não alcança +5V
const strict = L.continuityGroups(board, { includeMedium: false });
assert.ok(!strict.some(g => g.nets.includes('VIN') && g.nets.includes('+5V')));
assert.ok(strict.some(g => g.nets.includes('+5V') && g.nets.includes('+5VS')));
console.log('grupos ok');

// caminho só por pontes (não passa por CI/capacitor)
const path = L.continuityPath(board, 'VIN', '+5VS');
assert.deepStrictEqual(path.map(s => s.net), ['VIN', 'VIN_F', '+5V', '+5VS']);
assert.deepStrictEqual(path.slice(1).map(s => s.via.name), ['F1', 'PL1', 'R99']);
assert.strictEqual(L.continuityPath(board, 'VIN', 'GND'), null);
assert.strictEqual(L.continuityPath(board, '+3V3', 'EN'), null); // R10 10k não conduz
console.log('caminho de continuidade ok');

// plano de isolamento: fusível primeiro, indutor separa fonte x carga
const plan = L.isolationPlan(board, '+5V');
assert.ok(plan.aliases.includes('VIN'));
assert.strictEqual(plan.steps[0].bridge.name, 'F1');
assert.ok(plan.steps.some(s => s.bridge.name === 'PL1' &&
  s.instruction.includes('separa o conversor da carga')));
assert.ok(plan.hint.includes('mesmo ponto DC'));
const alone = L.isolationPlan(board, 'EN');
assert.strictEqual(alone.steps.length, 0);
assert.ok(alone.hint.includes('Nenhuma ponte'));
console.log('isolamento ok');

// assinatura de pinagem
let found = L.findBySignature(board, '1=VIN_F 3=+3V3 8p');
assert.deepStrictEqual(found.map(f => f.name), ['PU1']);
found = L.findBySignature(board, 'GND +3V3 SMBCLK');
assert.deepStrictEqual(found.map(f => f.name), ['U7']);
found = L.findBySignature(board, 'GND +5V');       // PU1, U8 e C10 têm os dois
assert.ok(found.map(f => f.name).includes('U8'));
assert.strictEqual(found[0].name, 'C10');           // encaixe mais justo 1º
found = L.findBySignature(board, 'GND +5V !USB_DP');
assert.ok(!found.map(f => f.name).includes('U8'));
found = L.findBySignature(board, '~3V 8p');         // contém + nº de pinos
assert.ok(found.map(f => f.name).includes('PU1'));
found = L.findBySignature(board, '+5V*');           // prefixo: +5V e +5VS
assert.ok(found.map(f => f.name).includes('R99'));
assert.strictEqual(L.findBySignature(board, '1=GND 2=GND 99p').length, 0);
assert.strictEqual(L.findBySignature(board, '').length, 0);
const sigText = L.signatureOf(board, 7);            // PU1
assert.ok(sigText.includes('1=VIN_F') && sigText.endsWith('8p'));
assert.deepStrictEqual(
  L.findBySignature(board, sigText).map(f => f.name), ['PU1']);
console.log('assinatura ok');

// referência de placa boa: formatos de importação
const refText = [
  'Medições de bancada — placa-boa.brd',
  'Exportado em 30/12/2026 21:00',
  '3 medição(ões)',
  '',
  '[rede] +3V3 = 3,3 V — dentro de ±10% do esperado (~3,3 V)',
  '[pino] PU1.6 = 0,45 diodo — queda de diodo plausível',
  '+5V;5,02V',
  'VIN = 19V',
  'BATT+\t12,4V',
  '+1V8,1.8V',
  'linha sem sentido nenhum aqui',
  'GND = 0,4Ω'
].join('\n');
const parsed = L.parseReference(refText);
assert.strictEqual(Object.keys(parsed.entries).length, 7);
assert.strictEqual(parsed.entries['net:+3V3'].value, 3.3);
assert.strictEqual(parsed.entries['pin:PU1.6'].measKind, 'diode');
assert.strictEqual(parsed.entries['net:+5V'].value, 5.02);
assert.strictEqual(parsed.entries['net:VIN'].value, 19);
assert.strictEqual(parsed.entries['net:+1V8'].value, 1.8);
assert.strictEqual(parsed.entries['net:GND'].measKind, 'resistance');
assert.strictEqual(parsed.ignored.length, 1);
console.log('importação de referência ok');

// comparação: igual, divergente, faltando, grandeza trocada
const measurements = {
  'net:+3V3': { kind: 'net', label: '+3V3', measKind: 'voltage', value: 3.28, raw: '3,28V' },
  'net:+5V': { kind: 'net', label: '+5V', measKind: 'voltage', value: 0.02, raw: '0V' },
  'pin:PU1.6': { kind: 'pin', label: 'PU1.6', measKind: 'diode', value: 0.02, raw: '0,02 diodo' },
  'net:GND': { kind: 'net', label: 'GND', measKind: 'voltage', value: 0, raw: '0V' }
};
const cmp = L.compareReference(parsed.entries, measurements);
const row = Object.fromEntries(cmp.rows.map(r => [r.label, r]));
assert.strictEqual(row['+3V3'].status, 'match');
assert.strictEqual(row['+5V'].status, 'diverge');
assert.ok(row['+5V'].labelText.includes('abaixo da placa boa'));
assert.strictEqual(row['PU1.6'].status, 'diverge');
assert.strictEqual(row['VIN'].status, 'missing');
assert.strictEqual(row['GND'].status, 'kind-diff');
assert.strictEqual(cmp.summary.total, 7);
assert.strictEqual(cmp.rows[0].status, 'diverge'); // divergência primeiro
const txt = L.exportComparison('placa.brd', cmp, '30/12/2026');
assert.ok(txt.includes('[✕] [rede] +5V'));
assert.ok(txt.includes('[✓] [rede] +3V3'));
assert.ok(txt.includes('[ ] [rede] VIN'));
console.log('comparação ok');

// resistência: curto novo diverge, valor parecido casa; OL x OL casa
const ref2 = L.parseReference('RAIL_A = 450Ω\nRAIL_B = 12kΩ\nRAIL_C = OL').entries;
const cmp2 = L.compareReference(ref2, {
  'net:RAIL_A': { kind: 'net', label: 'RAIL_A', measKind: 'resistance', value: 0.4, raw: '0,4Ω' },
  'net:RAIL_B': { kind: 'net', label: 'RAIL_B', measKind: 'resistance', value: 10000, raw: '10kΩ' },
  'net:RAIL_C': { kind: 'net', label: 'RAIL_C', measKind: 'open', value: null, raw: 'OL' }
});
const row2 = Object.fromEntries(cmp2.rows.map(r => [r.label, r]));
assert.strictEqual(row2.RAIL_A.status, 'diverge');
assert.ok(row2.RAIL_A.labelText.includes('curto'));
assert.strictEqual(row2.RAIL_B.status, 'match');
assert.strictEqual(row2.RAIL_C.status, 'match');
assert.deepStrictEqual(L.sanitizeReference('lixo'), {});
assert.strictEqual(
  Object.keys(L.sanitizeReference(JSON.stringify(ref2))).length, 3);
console.log('resistência/OL ok');

console.log('lab.test.js: tudo certo');
