'use strict';
const assert = require('assert');
const B = require('../js/bench.js');

// placa sintética: +5V em curto p/ GND — capacitor, CI, resistor alto, MOSFET
const board = {
  format: 'BRD2',
  parts: [
    { name: 'PC12', side: 'top', value: '10uF' },
    { name: 'PU1', side: 'top', value: '' },
    { name: 'PR5', side: 'top', value: '100k' },
    { name: 'PQ3', side: 'bottom', value: '' },
    { name: 'PR1', side: 'top', value: '0.01' },
    { name: 'U9', side: 'top', value: '' }
  ],
  pins: [
    { part: 0, net: '+5V', name: '1' }, { part: 0, net: 'GND', name: '2' },
    { part: 1, net: 'VIN_19V', name: '1' }, { part: 1, net: '+5V', name: '2' },
    { part: 1, net: 'GND', name: '3' },
    { part: 2, net: '+5V', name: '1' }, { part: 2, net: 'GND', name: '2' },
    { part: 3, net: '+5V', name: '1' }, { part: 3, net: 'GND', name: '2' },
    { part: 4, net: '+5V', name: '1' }, { part: 4, net: 'GND', name: '2' },
    { part: 5, net: 'SDA', name: '1' }, { part: 5, net: 'GND', name: '2' }
  ],
  nails: [], outline: []
};

// caça-curto: capacitor primeiro, resistor alto por último, U9 fora (sem +5V)
const suspects = B.shortSuspects(board, '+5V');
assert.strictEqual(suspects[0].name, 'PC12');
assert.strictEqual(suspects[suspects.length - 1].name, 'PR5');
assert.ok(!suspects.some(s => s.name === 'U9'));
assert.ok(suspects.find(s => s.name === 'PR1').score >= 85); // shunt 0.01
assert.deepStrictEqual(B.shortSuspects(board, 'REDE_QUE_NAO_EXISTE'), []);
console.log('caça-curto ok:', suspects.map(s => s.name + '(' + s.score + ')').join(' > '));

// parse de medição digitada como na bancada
assert.deepStrictEqual(B.parseMeasured('3,3V').value, 3.3);
assert.strictEqual(B.parseMeasured('3300mV').value, 3.3);
assert.strictEqual(B.parseMeasured('0,4Ω').kind, 'resistance');
assert.strictEqual(B.parseMeasured('12kΩ').value, 12000);
assert.strictEqual(B.parseMeasured('0.45 diodo').kind, 'diode');
assert.strictEqual(B.parseMeasured('OL').kind, 'open');
assert.strictEqual(B.parseMeasured('19').kind, 'voltage');
assert.strictEqual(B.parseMeasured(''), null);
assert.strictEqual(B.parseMeasured('abc'), null);
console.log('parse de medição ok');

// avaliação contra o esperado
assert.strictEqual(B.assess(5, B.parseMeasured('5,02V')).status, 'ok');
assert.strictEqual(B.assess(5, B.parseMeasured('0V')).status, 'missing');
assert.strictEqual(B.assess(5, B.parseMeasured('3,1V')).status, 'low');
assert.strictEqual(B.assess(3.3, B.parseMeasured('5V')).status, 'high');
assert.strictEqual(B.assess(null, B.parseMeasured('0,3Ω')).status, 'short');
assert.strictEqual(B.assess(null, B.parseMeasured('OL')).status, 'open');
assert.strictEqual(B.assess(null, B.parseMeasured('0,45 diodo')).status, 'ok');
console.log('avaliação ok');

// registro de medições: gravar, listar, exportar, reler tolerante
const store = {};
B.upsertMeasurement(store, 'net', '+5V', '0V', 5, 1000);
B.upsertMeasurement(store, 'net', '+3V3', '3,31V', 3.3, 2000);
B.upsertMeasurement(store, 'pin', 'PU1.2', '0,4Ω', null, 3000);
assert.strictEqual(B.listMeasurements(store).length, 3);
assert.strictEqual(store['net:+5V'].status, 'missing');
const txt = B.exportMeasurements('placa.brd', store, '30/12/2026');
assert.ok(txt.includes('+5V') && txt.includes('sem tensão'));
const back = B.parseMeasurements(JSON.stringify(store));
assert.strictEqual(B.listMeasurements(back).length, 3);
assert.deepStrictEqual(B.parseMeasurements('{quebrado'), {});
assert.strictEqual(B.removeMeasurement(store, 'net', '+5V'), true);
console.log('registro de medições ok');

// caminho entre redes: VIN_19V -> PU1 -> +5V ; SDA isolada do VIN? U9 liga SDA-GND, GND liga PU1
const path = B.netPath(board, 'VIN_19V', '+5V');
assert.deepStrictEqual(path.map(s => s.net), ['VIN_19V', '+5V']);
assert.strictEqual(board.parts[path[1].via].name, 'PU1');
const path2 = B.netPath(board, 'SDA', 'VIN_19V');
assert.ok(path2 && path2.length >= 3);
assert.strictEqual(B.netPath(board, 'SDA', 'NAO_EXISTE'), null);
console.log('caminho entre redes ok:', path2.map(s => s.net).join(' → '));

console.log('Todos os testes de bancada (v22) passaram ✔');

// v25.31 regressão: mΩ≠MΩ, 12k é resistência, milhar pt-BR, negativo
assert.strictEqual(B.parseMeasured('10mΩ').value, 0.01);
assert.strictEqual(B.assess(null, B.parseMeasured('10mΩ')).status, 'short');
assert.strictEqual(B.parseMeasured('10MΩ').value, 10000000);
assert.deepStrictEqual(B.parseMeasured('12k').kind, 'resistance');
assert.strictEqual(B.parseMeasured('12k').value, 12000);
assert.strictEqual(B.parseMeasured('1.234,5 Ω').value, 1234.5);
assert.strictEqual(B.resistorOhms('4R7'), 4.7);
assert.strictEqual(B.resistorOhms('0R01'), 0.01);
assert.strictEqual(B.resistorOhms('1M5'), 1500000);
assert.strictEqual(B.assess(null, B.parseMeasured('-0,45 diodo')).status, 'info');
console.log('regressão v25.31 bench ok');

// v25.34: lixo não vira medição plausível
for (const lixo of ['1e3', 'lixo3', '3.3.3', '--3', '0x10', '3,3,3', '3V lixo'])
  assert.strictEqual(B.parseMeasured(lixo), null, lixo);
assert.strictEqual(B.parseMeasured('3,3V').value, 3.3);
assert.strictEqual(B.parseMeasured('12k').value, 12000);
console.log('regressão v25.34 bench ok');
