/* Testes do teste de peça + osciloscópio (v25.29) */
'use strict';
const assert = require('assert');
const T = require('../js/parttest.js');

// parse
assert.strictEqual(T.isOpen('OL'), true);
assert.strictEqual(T.parseDrop('0,456').volts, 0.456);
assert.strictEqual(T.parseDrop('456mV').volts, 0.456);
assert.strictEqual(T.parseDrop('OL').open, true);
assert.strictEqual(T.parseOhms('10k').ohms, 10000);
assert.strictEqual(T.parseOhms('4k7').ohms, 4700);
assert.strictEqual(T.parseOhms('2R2').ohms, 2.2);
assert.strictEqual(T.parseOhms('1M').ohms, 1e6);
assert.strictEqual(T.parseMicroFarads('100nF').uf, 0.1);
assert.strictEqual(T.parseMicroFarads('2,2uF').uf, 2.2);
assert.strictEqual(T.parseMicroFarads('470pF').uf, 0.00047);
assert.strictEqual(T.fmtOhms(4700), '4,7 kΩ');
assert.strictEqual(T.fmtUf(0.1), '100 nF');

// diodo / schottky / led / mosfet
assert.strictEqual(T.interpret({ type: 'diodo', reading: '0,456', reverse: 'OL', context: 'fora' }).status, 'ok');
assert.strictEqual(T.interpret({ type: 'diodo', reading: '0,001', context: 'fora' }).status, 'ruim');
assert.strictEqual(T.interpret({ type: 'diodo', reading: '0,001', context: 'placa' }).status, 'inconclusivo');
assert.strictEqual(T.interpret({ type: 'schottky', reading: '0,25', context: 'fora' }).status, 'ok');
assert.strictEqual(T.interpret({ type: 'diodo', reading: '0,25', context: 'fora' }).status, 'suspeito');
assert.strictEqual(T.interpret({ type: 'led', reading: 'OL', context: 'fora' }).status, 'inconclusivo');
assert.strictEqual(T.interpret({ type: 'mosfet', mode: 'gate', reading: 'OL', context: 'fora' }).status, 'ok');
assert.strictEqual(T.interpret({ type: 'mosfet', mode: 'gate', reading: '0,02', context: 'fora' }).status, 'ruim');
assert.strictEqual(T.interpret({ type: 'mosfet', reading: '0,52', reverse: 'OL', context: 'fora' }).status, 'ok');
assert.strictEqual(T.interpret({ type: 'diodo', reading: '', context: 'fora' }).status, 'sem-leitura');

// resistor / fusível / bobina
assert.strictEqual(T.interpret({ type: 'resistor', reading: '9,9k', expected: '10000', context: 'fora' }).status, 'ok');
assert.strictEqual(T.interpret({ type: 'resistor', reading: '1k', expected: '10000', context: 'placa' }).status, 'inconclusivo');
assert.strictEqual(T.interpret({ type: 'resistor', reading: '20k', expected: '10000', context: 'fora' }).status, 'ruim');
assert.strictEqual(T.interpret({ type: 'resistor', reading: 'OL', context: 'fora' }).status, 'ruim');
assert.strictEqual(T.interpret({ type: 'fusivel', reading: 'OL', context: 'placa' }).status, 'ruim');
assert.strictEqual(T.interpret({ type: 'fusivel', reading: '0,4', context: 'placa' }).status, 'ok');
assert.strictEqual(T.interpret({ type: 'indutor', reading: '0,8', context: 'placa' }).status, 'ok');
assert.strictEqual(T.interpret({ type: 'indutor', reading: 'OL', context: 'placa' }).status, 'ruim');

// capacitor / ESR
assert.strictEqual(T.interpret({ type: 'capacitor', mode: 'capacitancia', reading: '9u', expected: '10', context: 'fora' }).status, 'ok');
assert.strictEqual(T.interpret({ type: 'capacitor', mode: 'capacitancia', reading: '5u', expected: '10', context: 'fora' }).status, 'suspeito');
assert.strictEqual(T.interpret({ type: 'capacitor', mode: 'capacitancia', reading: '1u', expected: '10', context: 'fora' }).status, 'ruim');
assert.strictEqual(T.interpret({ type: 'capacitor', mode: 'esr', reading: '0,08', context: 'fora' }).status, 'ok');
assert.strictEqual(T.interpret({ type: 'capacitor', mode: 'esr', reading: '8', context: 'fora' }).status, 'ruim');

// tipo pelo designador + nominal do valor
assert.strictEqual(T.typeForRefdes('PQ12', 'AON6414'), 'mosfet');
assert.strictEqual(T.typeForRefdes('PD3', ''), 'diodo');
assert.strictEqual(T.typeForRefdes('PR45', '10K'), 'resistor');
assert.strictEqual(T.typeForRefdes('PC88', '100n'), 'capacitor');
assert.strictEqual(T.typeForRefdes('PL2', '2.2uH'), 'indutor');
assert.strictEqual(T.typeForRefdes('PF1', '7A'), 'fusivel');
assert.strictEqual(T.typeForRefdes('PU1', 'RT8223'), null);
assert.strictEqual(T.expectedFromValue('resistor', '10K'), '10000');
assert.strictEqual(T.expectedFromValue('capacitor', '100n'), '0.1');
assert.ok(T.guideFor('mosfet').steps.length >= 3);
Object.keys(T.TYPES).forEach((t) => assert.ok(T.guideFor(t), 'sem guia: ' + t));

// osciloscópio
assert.strictEqual(T.parseHz('450kHz'), 450000);
assert.strictEqual(T.parseHz('32,768k'), 32768);
assert.strictEqual(T.parseHz('24MHz'), 24e6);
assert.ok(Math.abs(T.freqFromPeriod('2,2us') - 454545) < 1000);
assert.ok(Math.abs(T.buckDuty(19, 3.3) - 17.37) < 0.1);
assert.strictEqual(T.buckDuty(3.3, 19), null);
assert.strictEqual(T.interpretScope({ signal: 'buck-lx', freq: '450kHz', vin: '19', vout: '3,3' }).status, 'ok');
assert.strictEqual(T.interpretScope({ signal: 'cristal-32768', freq: '32,768kHz' }).status, 'ok');
assert.strictEqual(T.interpretScope({ signal: 'cristal-32768', freq: '1kHz' }).status, 'suspeito');
assert.strictEqual(T.interpretScope({ signal: 'ripple', rippleMv: '20', vout: '3,3' }).status, 'ok');
assert.strictEqual(T.interpretScope({ signal: 'ripple', rippleMv: '300', vout: '3,3' }).status, 'ruim');
assert.strictEqual(T.interpretScope({ signal: 'smbus', freq: '100kHz' }).status, 'ok');
assert.strictEqual(T.interpretScope({ signal: 'buck-lx' }).status, 'sem-leitura');

// registro + relatório
const log = T.sanitizeLog(JSON.stringify([
  { part: 'PQ1', type: 'mosfet', mode: 'diodo', context: 'fora', reading: '0,52', reverse: 'OL', status: 'ok' },
  { part: 'PC1', type: 'capacitor', mode: 'esr', reading: '8', status: 'ruim', note: 'seco' },
  { part: 'PX', reading: '' },
  'lixo'
]));
assert.strictEqual(log.length, 2);
assert.deepStrictEqual(T.logSummary(log),
  { count: 2, ok: 1, suspeito: 0, ruim: 1, inconclusivo: 0 });
const rep = T.report('placa.brd', log, '31/12/2026 10:30');
assert.ok(rep.includes('PQ1') && rep.includes('PC1') && rep.includes('seco'));

console.log('parttest.test.js OK');

// v25.31 regressão: kΩ/MΩ/mΩ e negativo inválido
assert.strictEqual(T.parseOhms('10kΩ').ohms, 10000);
assert.strictEqual(T.parseOhms('4,7kΩ').ohms, 4700);
assert.strictEqual(T.parseOhms('1MΩ').ohms, 1000000);
assert.strictEqual(T.parseOhms('10mΩ').ohms, 0.01);
assert.strictEqual(T.parseOhms('-5').ohms, null);
console.log('regressão v25.31 parttest ok');

// v25.33 regressão: nominal de capacitor com tensão; diodo nos dois sentidos
assert.strictEqual(T.expectedFromValue('capacitor', '100nF/16V'), '0.1');
assert.strictEqual(T.expectedFromValue('capacitor', '470pF/50V'), '0.00047');
assert.strictEqual(T.interpret({ type: 'diodo', reading: '0,456', reverse: '0,456', context: 'fora' }).status, 'ruim');
assert.strictEqual(T.interpret({ type: 'diodo', reading: 'OL', reverse: '0,456', context: 'fora' }).status, 'inconclusivo');
assert.strictEqual(T.interpret({ type: 'diodo', reading: '0,456', reverse: 'OL', context: 'fora' }).status, 'ok');
console.log('regressão v25.33 parttest ok');

// v25.35 regressão: amplitude do osciloscópio também julga
assert.strictEqual(T.interpretScope({ signal: 'smbus', freq: '100kHz', amp: '0' }).status, 'ruim');
assert.strictEqual(T.interpretScope({ signal: 'smbus', freq: '100kHz', amp: '19' }).status, 'suspeito');
assert.strictEqual(T.interpretScope({ signal: 'smbus', freq: '100kHz', amp: '3,3' }).status, 'ok');
assert.strictEqual(T.interpretScope({ signal: 'cristal-32768', freq: '32,768kHz', amp: '0,01' }).status, 'ruim');
assert.strictEqual(T.interpretScope({ signal: 'spi-clk', freq: '10MHz', amp: '-3' }).status, 'inconclusivo');
assert.strictEqual(T.interpretScope({ signal: 'buck-lx', freq: '450kHz', amp: '30', vin: '19', vout: '3,3' }).status, 'suspeito');
assert.strictEqual(T.interpretScope({ signal: 'reset', amp: '0' }).status, 'suspeito');
assert.strictEqual(T.interpretScope({ signal: 'ripple', rippleMv: '-20', vout: '3,3' }).status, 'inconclusivo');
assert.strictEqual(T.parseHz('1.2.3k'), null);
console.log('regressão v25.35 parttest ok');
