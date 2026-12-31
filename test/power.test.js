/* Testes da análise de alimentações (js/power.js) — rodar: node test/power.test.js */
'use strict';
const assert = require('assert');
const Power = require('../js/power.js');

let passed = 0;
function test(name, fn) {
  fn(); passed++; console.log('ok -', name);
}

/* Placa sintética estilo notebook:
 * JDC1 (VIN_19V) -> PU3 charger -> PPBUS_G3H; PU4 -> 3VALW/5VALW;
 * PU1 (VIN) -> +12V/+5V/+3V3; PU2 (+5V) -> +1V8/VCORE; EC, LED, cristal, GPU. */
function fakeBoard() {
  const parts = [], pins = [];
  function part(name, value, nets) {
    const idx = parts.length;
    parts.push({ name, value: value || '', side: 'top', type: 'SMD' });
    nets.forEach((net, i) => pins.push({
      x: idx * 1000 + i * 100, y: idx * 500, net, side: 'top',
      name: String(i + 1), part: idx
    }));
    return idx;
  }
  part('JDC1', '', ['VIN_19V', 'GND', 'VIN_19V']);
  part('PU3', 'charger BQ', ['VIN_19V', 'GND', 'PPBUS_G3H', 'ACOK']);
  part('PU4', '', ['VIN_19V', 'GND', '3VALW', '5VALW', 'PWRGOOD']);
  part('PU1', '', ['VIN_19V', 'GND', '+12V', '+5V', '+3V3']);
  part('PU2', '', ['+5V', 'GND', '+1V8', 'VCORE']);
  part('UEC1', 'EC/KBC', ['3VALW', 'GND', 'ACIN', 'ACOK', 'LED_CHG#', 'PLTRST#']);
  part('LED1', 'LED', ['LED_CHG#', 'GND']);
  part('C6', '22uF', ['3VALW', 'GND']);
  part('L2', '1uH', ['+5V', 'VCORE']);
  part('Y1', '25MHz', ['CLK_25M', 'GND']);
  part('U5', 'GPU', ['VCORE', 'GND', '+1V8', 'EDP_TX', 'PWRGOOD', 'PLTRST#', 'HDMI_TX']);
  part('C1', '10uF', ['+5V', 'GND']);
  return { format: 'DEMO', parts, pins,
           nails: [{ probe: '7', x: 0, y: 0, net: '3VALW', side: 'top' },
                   { probe: '8', x: 1, y: 1, net: 'VCORE', side: 'bottom' }],
           outline: [] };
}
function fakeRails(board) {
  const kinds = {
    'VIN_19V': ['entrada', 19], 'PPBUS_G3H': ['entrada', null],
    '3VALW': ['tensao', 3.3], '5VALW': ['tensao', 5],
    '+12V': ['tensao', 12], '+5V': ['tensao', 5], '+3V3': ['tensao', 3.3],
    '+1V8': ['tensao', 1.8], 'VCORE': ['vcore', null], 'GND': ['gnd', 0]
  };
  return Object.keys(kinds).map(name => {
    const pinIdx = board.pins.map((p, i) => p.net === name ? i : -1).filter(i => i >= 0);
    const partIdx = [...new Set(pinIdx.map(i => board.pins[i].part))];
    return { name, pins: pinIdx, parts: partIdx, kind: kinds[name][0],
             voltage: kinds[name][1], group: name, rank: 0, color: '#fff' };
  });
}

test('classifica entrada/primária/secundária/GND pelo nome e tensão', () => {
  assert.strictEqual(Power.classifyCategory({ name: 'VIN_19V', kind: 'entrada' }).category, 'entrada');
  assert.strictEqual(Power.classifyCategory({ name: '3VALW', kind: 'tensao', voltage: 3.3 }).category, 'primaria');
  assert.strictEqual(Power.classifyCategory({ name: '5VALW', kind: 'tensao', voltage: 5 }).category, 'primaria');
  assert.strictEqual(Power.classifyCategory({ name: '+3V3', kind: 'tensao', voltage: 3.3 }).category, 'primaria');
  assert.strictEqual(Power.classifyCategory({ name: '+5V', kind: 'tensao', voltage: 5 }).category, 'primaria');
  assert.strictEqual(Power.classifyCategory({ name: '+1V8', kind: 'tensao', voltage: 1.8 }).category, 'secundaria');
  assert.strictEqual(Power.classifyCategory({ name: 'VCORE', kind: 'vcore' }).category, 'secundaria');
  assert.strictEqual(Power.classifyCategory({ name: '+3VS', kind: 'tensao', voltage: 3.3 }).category, 'primaria');
  assert.strictEqual(Power.classifyCategory({ name: 'VCC_S0', kind: 'generica' }).category, 'secundaria');
  assert.strictEqual(Power.classifyCategory({ name: 'GND', kind: 'gnd' }).category, 'gnd');
});

test('infere quem gera cada tensão e a fonte da etapa', () => {
  const board = fakeBoard();
  const a = Power.analyze(board, fakeRails(board));
  const gen = n => board.parts[a.byName[n].generator.part].name;
  assert.strictEqual(gen('3VALW'), 'PU4');
  assert.strictEqual(a.byName['3VALW'].source, 'VIN_19V');
  assert.strictEqual(gen('+5V'), 'PU1');
  assert.strictEqual(gen('+12V'), 'PU1');
  assert.strictEqual(gen('+1V8'), 'PU2');
  assert.strictEqual(a.byName['+1V8'].source, '+5V');
  assert.strictEqual(gen('VCORE'), 'PU2'); // CI vence o indutor L2
  assert.ok(a.byName['VCORE'].generator.reasons.join(' ').includes('+5V'));
  assert.strictEqual(a.byName['VIN_19V'].generator, null);
  assert.ok(a.byName['+5V'].downstream.includes('+1V8'));
  assert.strictEqual(a.byName['3VALW'].testPoints.length, 1);
  assert.ok(a.byName['3VALW'].keyParts.capacitors.length >= 1);
  assert.ok(a.byName['VCORE'].keyParts.inductors.length >= 1);
});

test('árvore, contagens e filtro por categoria', () => {
  const board = fakeBoard();
  const rails = fakeRails(board);
  const a = Power.analyze(board, rails);
  assert.strictEqual(a.counts.all, rails.length);
  assert.ok(a.counts.entrada >= 2 && a.counts.primaria >= 4 &&
            a.counts.secundaria >= 2 && a.counts.gnd === 1);
  const names = a.tree.map(n => n.rail.name);
  assert.ok(names.indexOf('VIN_19V') < names.indexOf('3VALW'));
  assert.ok(names.indexOf('+5V') < names.indexOf('VCORE'));
  assert.ok(!names.includes('GND')); // GND fora da árvore
  const prim = Power.filterRails(rails, 'primaria').map(r => r.name);
  assert.ok(prim.includes('3VALW') && prim.includes('+5V') && !prim.includes('VCORE'));
  const sec = Power.filterRails(rails, 'secundaria').map(r => r.name);
  assert.ok(sec.includes('+1V8') && sec.includes('VCORE'));
});

test('sequência de partida: entrada, ALW, primárias, secundárias, VCORE', () => {
  const board = fakeBoard();
  const a = Power.analyze(board, fakeRails(board));
  const seq = a.sequence.map(r => r.name);
  assert.ok(seq.indexOf('VIN_19V') < seq.indexOf('3VALW'));
  assert.ok(seq.indexOf('3VALW') < seq.indexOf('5VALW'));
  assert.ok(seq.indexOf('5VALW') < seq.indexOf('+1V8'));
  assert.ok(seq.indexOf('+1V8') < seq.indexOf('VCORE'));
  assert.ok(!seq.includes('GND'));
});

test('checklist: sanitiza, marca e limpa', () => {
  let checks = Power.sanitizeChecks('{"3VALW":{"status":"ok","measured":"3,31"},' +
    '"X":{"status":"inventado"},"Y":{"status":"","measured":""}}');
  assert.deepStrictEqual(Object.keys(checks), ['3VALW']);
  Power.setCheck(checks, '+5V', { status: 'sem' }, 123);
  assert.strictEqual(checks['+5V'].status, 'sem');
  Power.setCheck(checks, '+5V', { status: '', measured: '' });
  assert.ok(!checks['+5V']);
  assert.deepStrictEqual(Power.sanitizeChecks('lixo'), {});
});

test('diagnóstico LED e sem vídeo acham as etapas na placa', () => {
  const board = fakeBoard();
  const a = Power.analyze(board, fakeRails(board));
  const guides = Power.diagnostics(board, a);
  assert.strictEqual(guides.length, 2);
  const led = guides[0], video = guides[1];
  assert.strictEqual(led.stages.length, 6);
  assert.ok(led.stages.every(s => s.found), 'todas as etapas do LED encontradas');
  assert.ok(led.stages[1].parts.some(i => board.parts[i].name === 'PU3'));
  assert.ok(led.stages[4].nets.includes('ACOK'));
  assert.strictEqual(video.stages.length, 6);
  assert.ok(video.stages.every(s => s.found), 'todas as etapas de vídeo encontradas');
  assert.ok(video.stages[2].rails.includes('VCORE'));
  assert.ok(video.stages[3].nets.includes('PWRGOOD'));
  assert.ok(video.stages[4].parts.some(i => board.parts[i].name === 'Y1'));
  guides.forEach(g => g.stages.forEach(s => {
    assert.ok(s.measure && s.expected && s.absence);
  }));
});

console.log('\n' + passed + ' testes de alimentações passaram.');

// v25.33 regressão: +15V/+13V não são 5V/3,3V
assert.strictEqual(Power.expectedVoltage({ name: '+15V', category: 'primaria', voltage: null }), '≈ 15 V');
assert.strictEqual(Power.expectedVoltage({ name: '+13V', category: 'primaria', voltage: null }), '≈ 13 V');
assert.strictEqual(Power.expectedVoltage({ name: '+5V', category: 'primaria', voltage: null }), '≈ 5 V');
assert.strictEqual(Power.expectedVoltage({ name: 'VCC_1V8', category: 'secundaria', voltage: null }), '≈ 1,8 V');
console.log('regressão v25.33 power ok');

// v25.35 regressão: indutor entre entrada e saída não vence o CI
// regulador que só aparece no rail de saída (18+45 > 50 antes)
(function () {
  const parts = [
    { name: 'PU9', value: '', side: 'top', type: 'SMD' },
    { name: 'PL9', value: '1uH', side: 'top', type: 'SMD' }
  ];
  const pins = [
    { net: '+3V3', part: 0 }, { net: 'GND', part: 0 }, { net: 'FB9', part: 0 },
    { net: 'VIN_19V', part: 1 }, { net: '+3V3', part: 1 }
  ];
  const board = { format: 'DEMO', parts, pins, nails: [], outline: [] };
  const rails = [
    { name: 'VIN_19V', pins: [3], parts: [1], kind: 'entrada', voltage: 19 },
    { name: '+3V3', pins: [0, 4], parts: [0, 1], kind: 'tensao', voltage: 3.3 },
    { name: 'GND', pins: [1], parts: [0], kind: 'gnd', voltage: 0 }
  ];
  const a = Power.analyze(board, rails);
  assert.strictEqual(board.parts[a.byName['+3V3'].generator.part].name, 'PU9');
  console.log('regressão v25.35 power ok');
})();
