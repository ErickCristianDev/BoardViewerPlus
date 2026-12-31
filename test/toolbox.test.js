/* Testes da caixa de ferramentas da bancada (v25.23) — node test/toolbox.test.js */
'use strict';
const T = require('../js/toolbox.js');
const Parts = require('../js/parts.js');
let n = 0, fails = 0;
function ok(cond, msg) {
  n++;
  if (!cond) { fails++; console.error('FALHOU:', msg); }
}
function near(a, b, msg) {
  ok(a != null && Math.abs(a - b) / Math.max(1, Math.abs(b)) < 1e-9,
    msg + ' (veio ' + a + ', esperado ' + b + ')');
}

/* --- código SMD --- */
let d = T.decodeSmd('103', 'resistor');
ok(d.length === 1 && d[0].base === 10000, '103 resistor = 10 kΩ');
d = T.decodeSmd('472', 'auto');
ok(d.length === 3, '472 auto devolve 3 leituras');
near(d.filter(x => x.kind === 'capacitor')[0].base, 4.7e-9, '472 capacitor = 4,7 nF');
near(d.filter(x => x.kind === 'inductor')[0].base, 4.7e-3, '472 indutor = 4,7 mH');
d = T.decodeSmd('104', 'capacitor');
near(d[0].base, 100e-9, '104 capacitor = 100 nF');
d = T.decodeSmd('1002', 'resistor');
ok(d[0].base === 10000, '1002 (4 dígitos) = 10 kΩ');
d = T.decodeSmd('4R7', 'resistor');
near(d[0].base, 4.7, '4R7 = 4,7 Ω');
d = T.decodeSmd('R47', 'auto');
ok(d.length === 2, 'R47 auto: resistor + indutor');
near(d[0].base, 0.47, 'R47 = 0,47 Ω');
d = T.decodeSmd('000', 'resistor');
ok(d[0].base === 0, '000 = jumper');
d = T.decodeSmd('01A', 'resistor');
ok(d[0].base === 100, 'EIA-96 01A = 100 Ω');
d = T.decodeSmd('68C', 'resistor');
ok(d[0].base === 49900, 'EIA-96 68C = 49,9 kΩ (veio ' + d[0].base + ')');
d = T.decodeSmd('103J', 'resistor');
ok(d[0].tolerance === 5, '103J tolerância 5%');
ok(T.decodeSmd('xyz', 'auto').length === 0, 'código inválido = vazio');
ok(T.decodeSmd('', 'auto').length === 0, 'vazio = vazio');

/* --- valor -> código --- */
let e = T.encodeResistor(10000);
ok(e.code3.code === '103' && e.code3.errorPct === 0, '10 kΩ -> 103');
ok(e.code4.code === '1002', '10 kΩ -> 1002');
e = T.encodeResistor(4700);
ok(e.code3.code === '472', '4,7 kΩ -> 472');
ok(e.eia96.value === 4750 || e.eia96.value === 4640,
  '4,7 kΩ EIA-96 vizinho (veio ' + e.eia96.code + '=' + e.eia96.value + ')');
e = T.encodeResistor(0.47);
ok(e.rNotation === 'R47', '0,47 Ω -> R47');
e = T.encodeResistor(4.7);
ok(e.rNotation === '4R7' && e.code3 === null, '4,7 Ω -> 4R7 sem código de 3 dígitos');
ok(T.encodeResistor(0) === null, '0 Ω sem código');

/* --- série E --- */
let ne = T.nearestE(5000, 'E24');
ok(ne.value === 5100, 'E24 perto de 5k = 5,1k (veio ' + ne.value + ')');
ne = T.nearestE(10000, 'E96');
ok(Math.abs(ne.errorPct) < 0.01, 'E96 tem 10k exato');
ok(T.nearestE(-1, 'E24') === null, 'valor inválido = null');

/* --- código de cores --- */
let c = T.decodeColors(['marrom', 'preto', 'vermelho', 'dourado']);
ok(c.ohms === 1000 && c.tolerance === 5, 'marrom-preto-vermelho-dourado = 1 kΩ ±5%');
c = T.decodeColors(['amarelo', 'violeta', 'preto', 'marrom', 'marrom']);
ok(c.ohms === 4700 && c.tolerance === 1, '5 faixas = 4,7 kΩ ±1%');
c = T.decodeColors(['marrom', 'preto', 'preto', 'preto', 'marrom', 'vermelho']);
ok(c.ohms === 100 && c.tempco === 50, '6 faixas com tempco 50 ppm');
c = T.decodeColors(['vermelho', 'vermelho', 'dourado', 'prata']);
near(c.ohms, 2.2, 'dourado multiplicador = 2,2 Ω');
ok(c.tolerance === 10, 'prata = ±10%');
ok(T.decodeColors(['dourado', 'preto', 'vermelho', 'dourado']) === null,
  'dourado não é dígito');
ok(T.decodeColors(['preto', 'preto']) === null, 'faixas de menos = null');
let ec = T.encodeColors(4700, 4);
ok(ec.bands.join(',') === 'amarelo,violeta,vermelho,dourado',
  '4,7 kΩ -> amarelo/violeta/vermelho/dourado');
ec = T.encodeColors(10000, 5);
ok(T.decodeColors(ec.bands).ohms === 10000, 'ida e volta 5 faixas 10 kΩ');

/* --- guia de conectores cruzado com a placa --- */
const board = {
  parts: [
    { name: 'CN1', value: 'USB-C', side: 'top' },
    { name: 'CN2', value: 'HDMI', side: 'top' },
    { name: 'PU1', value: 'charger', side: 'top' },
    { name: 'PC1', value: '10uF/25V', side: 'top' },
    { name: 'PC2', value: '10uF/6.3V', side: 'top' },
    { name: 'PR1', value: '100K', side: 'top' },
    { name: 'PR2', value: '10K 0603', side: 'bottom' },
    { name: 'PC3', value: '100nF', side: 'top' }
  ],
  pins: [
    { part: 0, name: 'A4', net: 'USB_VBUS' },
    { part: 0, name: 'A5', net: 'USB_CC1' },
    { part: 0, name: 'A6', net: 'USB_DP' },
    { part: 1, name: '1', net: 'HDMI_TMDS0P' },
    { part: 1, name: '18', net: '+5V_HDMI' },
    { part: 1, name: '19', net: 'HDMI_HPD' },
    { part: 2, name: '1', net: 'DCIN' },
    { part: 3, name: '1', net: 'DCIN' }, { part: 3, name: '2', net: 'GND' },
    { part: 4, name: '1', net: '+3V3' }, { part: 4, name: '2', net: 'GND' },
    { part: 5, name: '1', net: '+3V3' }, { part: 5, name: '2', net: 'GND' },
    { part: 6, name: '1', net: '+3V3' }, { part: 6, name: '2', net: 'GND' },
    { part: 7, name: '1', net: '+3V3' }, { part: 7, name: '2', net: 'GND' }
  ]
};
const matches = T.matchConnectors(board);
const usbc = matches.filter(m => m.connector.id === 'usbc')[0];
ok(usbc.nets.indexOf('USB_VBUS') !== -1 && usbc.nets.indexOf('USB_CC1') !== -1,
  'USB-C casa VBUS/CC desta placa');
ok(usbc.parts.indexOf('CN1') !== -1, 'USB-C aponta o CN1');
const hdmi = matches.filter(m => m.connector.id === 'hdmi')[0];
ok(hdmi.parts.indexOf('CN2') !== -1 && hdmi.nets.length >= 2,
  'HDMI casa redes e CN2');
ok(matches[0].score >= matches[matches.length - 1].score,
  'matches ordenados por score');
ok(T.CONNECTORS.length >= 15, 'guia com 15+ conectores');
T.CONNECTORS.forEach(conn => {
  ok(conn.pins.length >= 2 && conn.symptoms.length > 10,
    'conector ' + conn.id + ' tem pinos e sintoma');
});
const txt = T.exportConnectorText(usbc, 'placa.brd', '31/12/2026');
ok(txt.indexOf('USB_VBUS') !== -1 && txt.indexOf('CN1') !== -1,
  'export TXT traz redes e conector');

/* --- busca por valor/pacote --- */
let q = T.parseQuery('10u 25v');
near(q.base, 10e-6, 'parse 10u'); ok(q.unit === 'F' && q.voltage === 25,
  'parse 10u 25v unidade/tensão');
q = T.parseQuery('4k7');
ok(q.base === 4700 && q.unit === 'Ω', 'parse 4k7');
q = T.parseQuery('0603');
ok(q.pkg === '0603' && q.base === null, 'parse 0603 é pacote, não valor');
let s = T.searchByValue(board, '10u', Parts.parseValue);
ok(s.total === 2 && s.results[0].score === 100, 'busca 10u acha PC1/PC2');
s = T.searchByValue(board, '10u 25v', Parts.parseValue);
ok(s.total === 1 && s.results[0].name === 'PC1',
  'busca 10u 25v filtra tensão menor (PC2 fora)');
s = T.searchByValue(board, '100k', Parts.parseValue);
ok(s.total >= 1 && s.results[0].name === 'PR1', 'busca 100k acha PR1');
s = T.searchByValue(board, '0603', Parts.parseValue);
ok(s.total === 1 && s.results[0].name === 'PR2', 'busca 0603 acha PR2');
s = T.searchByValue(board, '100nf', Parts.parseValue);
ok(s.results[0] && s.results[0].name === 'PC3', 'busca 100nf acha PC3');
s = T.searchByValue(board, '', Parts.parseValue);
ok(s.total === 0, 'busca vazia = nada');
s = T.searchByValue(null, '10u', Parts.parseValue);
ok(s.total === 0, 'sem placa = nada');

console.log('toolbox: ' + n + ' verificações, ' + fails + ' falha(s)');
// v25.33 regressão: Ω solto na busca por valor
const assert = require('assert');
assert.strictEqual(T.parseQuery('100Ω').base, 100);
assert.strictEqual(T.parseQuery('4k7Ω').base, 4700);
assert.strictEqual(T.parseQuery('10kΩ').base, 10000);
assert.strictEqual(T.parseQuery('R47').base, 0.47);
console.log('regressão v25.33 toolbox ok');

// v25.31 regressão: busca 10mΩ é shunt, não megaohm
assert.strictEqual(T.parseQuery('10mΩ').base, 0.01);
console.log('regressão v25.31 toolbox ok');
process.exit(fails ? 1 : 0);
