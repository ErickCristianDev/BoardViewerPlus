/* Testes da carga: adaptador, USB-C PD e bateria (v25.30) */
'use strict';
const assert = require('assert');
const C = require('../js/charge.js');

// contrato PD
assert.strictEqual(C.pdContract('20').volts, 20);
assert.strictEqual(C.pdContract('20').status, 'ok');
assert.strictEqual(C.pdContract('5').status, 'suspeito');
assert.strictEqual(C.pdContract('0').status, 'ruim');
assert.strictEqual(C.pdContract('9,1').volts, 9);
assert.strictEqual(C.pdContract(''), null);

// CC: anúncio da fonte
assert.strictEqual(C.ccAdvertised('0,42').amps, 0.5);
assert.strictEqual(C.ccAdvertised('0,94').amps, 1.5);
assert.strictEqual(C.ccAdvertised('1,69').amps, 3);
assert.strictEqual(C.ccAdvertised('0').status, 'ruim');
assert.strictEqual(C.ccAdvertised('4,9').status, 'suspeito');

// bateria por célula
assert.strictEqual(C.battInfo('12,6', '3').pct, 100);
assert.strictEqual(C.battInfo('11,1', '3').status, 'ok');
assert.strictEqual(C.battInfo('6,9', '3').status, 'ruim'); // 2,3 V/célula
assert.strictEqual(C.battInfo('17,6', '4').status, 'suspeito'); // 4,4 V/célula: HV ou sobrecarga leve
assert.strictEqual(C.battInfo('18,4', '4').status, 'ruim'); // 4,6 V/célula
assert.strictEqual(C.battInfo('abc', '3'), null);

// interpretação conjunta
assert.strictEqual(C.interpret({}).status, 'sem-leitura');
assert.strictEqual(C.interpret({ source: 'jack', vin: '19,5', acok: 'alto',
  battV: '11,4', cells: '3', chargeA: '1,8' }).status, 'ok');
assert.strictEqual(C.interpret({ source: 'jack', vin: '0' }).status, 'ruim');
assert.strictEqual(C.interpret({ source: 'jack', vin: '24' }).status, 'ruim');
assert.strictEqual(C.interpret({ source: 'pd', vin: '5', cc1: '0,42' }).status,
  'suspeito'); // sem contrato PD
assert.strictEqual(C.interpret({ source: 'pd', vin: '20', cc1: '1,69',
  cc2: '0', battV: '15,2', cells: '4', chargeA: '2,5' }).status, 'ok');
assert.strictEqual(C.interpret({ source: 'pd', vin: '20', cc1: '1,69',
  cc2: '1,7' }).status, 'suspeito'); // CC1 e CC2 ativos juntos
assert.strictEqual(C.interpret({ source: 'usbc5', vin: '4,2' }).status,
  'suspeito');
assert.strictEqual(C.interpret({ source: 'jack', vin: '19', acok: 'baixo' }).status,
  'ruim'); // ACOK baixo com entrada
assert.strictEqual(C.interpret({ source: 'jack', vin: '19', battV: '10,8',
  cells: '3', chargeA: '0' }).status, 'ruim'); // não carrega
assert.strictEqual(C.interpret({ source: 'jack', vin: '19', battV: '12,6',
  cells: '3', chargeA: '0' }).status, 'ok'); // cheia, terminou
const v = C.interpret({ source: 'pd', vin: '5', cc1: '0' });
assert.ok(v.next.length >= 1, 'próximo passo presente');

// varredura na placa
const board = {
  parts: [
    { name: 'PU1', value: 'BQ24780S' },
    { name: 'PU2', value: 'TPS65988' },
    { name: 'PJ1', value: 'USB-C' },
    { name: 'PF1', value: '7A' },
    { name: 'PR1', value: '10K' }
  ],
  pins: [
    { part: 0, net: 'ACOK' }, { part: 0, net: 'DCIN' },
    { part: 1, net: 'VBUS' }, { part: 1, net: 'CC1' },
    { part: 2, net: 'VBUS' }, { part: 2, net: 'CC2' },
    { part: 3, net: 'DCIN' }, { part: 4, net: 'GND' },
    { part: -1, net: 'BATT+' }, { part: -1, net: 'BAT_SCL' }
  ]
};
const scan = C.scanBoard(board);
assert.strictEqual(scan.chargers.length, 1);
assert.strictEqual(scan.chargers[0].name, 'PU1');
assert.strictEqual(scan.pdControllers.length, 1);
assert.strictEqual(scan.connectors.length, 1);
assert.strictEqual(scan.fuses.length, 1);
const roles = scan.nets.map(n => n.role);
['vbus', 'cc', 'acok', 'batt', 'smbus', 'entrada'].forEach(r =>
  assert.ok(roles.includes(r), 'rede ' + r + ' achada'));
assert.deepStrictEqual(C.scanBoard(null).nets, []);

// pinagem + checklist
assert.strictEqual(C.PINOUTS.length, 3);
C.PINOUTS.forEach(p => assert.ok(p.lines.length >= 3, p.id));
Object.keys(C.SYMPTOMS).forEach(s =>
  assert.ok(C.checklistFor(s).length >= 5, 'checklist ' + s));
assert.deepStrictEqual(
  C.sanitizeChecks(JSON.stringify({ 'nao-carrega': [true, 1, 0] })),
  { 'nao-carrega': [true, true, false] });
assert.deepStrictEqual(C.sanitizeChecks('lixo'), {});

// registro + relatório
const log = C.sanitizeLog(JSON.stringify([
  { source: 'pd', symptom: 'nao-carrega', vin: '5', cc1: '0,42',
    battV: '11,1', cells: '3', chargeA: '0', note: 'só 5V' },
  { source: 'invalida', vin: '19' }
]));
assert.strictEqual(log.length, 2);
assert.strictEqual(log[0].status, 'ruim');
assert.strictEqual(log[1].source, 'pd');
assert.strictEqual(C.logSummary(log).count, 2);
const rep = C.report('placa.brd', log, '31/12/2026');
assert.ok(rep.includes('placa.brd') && rep.includes('CC1 0,42'));
assert.deepStrictEqual(C.sanitizeLog(null), []);

console.log('charge.test.js OK');

// v25.31 regressão: mV/mA são milésimos
assert.strictEqual(C.interpret({ source: 'jack', vin: '19500mV' }).status, 'ok');
assert.ok(!JSON.stringify(C.interpret({ source: 'jack', vin: '19,5', chargeA: '850mA' })).includes('850 A'));
console.log('regressão v25.31 charge ok');

// v25.33 regressão: medição inválida não vira veredito ok
assert.strictEqual(C.interpret({ source: 'jack', vin: '19kV' }).status, 'inconclusivo');
assert.strictEqual(C.interpret({ source: 'jack', vin: 'lixo', acok: 'alto' }).status, 'inconclusivo');
assert.strictEqual(C.interpret({ source: 'jack', vin: '19' }).status, 'ok');
console.log('regressão v25.33 charge ok');

// v25.35 regressão: faixas vRd — entre faixas não é anúncio válido
assert.strictEqual(C.ccAdvertised('0,65').status, 'suspeito');
assert.strictEqual(C.ccAdvertised('0,65').amps, null);
assert.strictEqual(C.ccAdvertised('1,25').status, 'suspeito');
assert.strictEqual(C.ccAdvertised('2,1').status, 'suspeito');
assert.strictEqual(C.ccAdvertised('0,61').amps, 0.5);
assert.strictEqual(C.ccAdvertised('2,04').amps, 3);
// CC x corrente: 12,6V x 2A = 25W não sai de 5V/0,5A sem PD
assert.strictEqual(C.interpret({ source: 'pd', vin: '5', cc1: '0,42', cc2: '0',
  battV: '11,1', cells: '3', chargeA: '2' }).status, 'suspeito');
// com contrato PD de 20V a mesma carga é coerente
assert.strictEqual(C.interpret({ source: 'pd', vin: '20', cc1: '1,69', cc2: '0',
  battV: '11,1', cells: '3', chargeA: '2' }).status, 'ok');
// polaridade / corrente negativa não viram "sem tensão"/"zero"
assert.strictEqual(C.interpret({ source: 'jack', vin: '-19' }).status, 'ruim');
assert.strictEqual(C.interpret({ source: 'jack', vin: '19', chargeA: '-1' }).status, 'suspeito');
console.log('regressão v25.35 charge ok');
