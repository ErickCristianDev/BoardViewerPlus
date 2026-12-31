/* Testes do caminho elétrico + calculadora de bancada (v25.20):
 * pontes DC, resistor no meio, capacitor bloqueando, barreira de
 * semicondutor, alternativas, resolução de ponto e calculadoras. */
'use strict';
const assert = require('assert');
const R = require('../js/route.js');

let checks = 0;
function ok(cond, msg) { checks++; assert.ok(cond, msg); }
function eq(a, b, msg) { checks++; assert.strictEqual(a, b, msg); }
function near(a, b, msg) { checks++; assert.ok(Math.abs(a - b) < 1e-6, msg + ' (' + a + ' vs ' + b + ')'); }

/* placa sintética:
 * DCIN -[PF1 fusível]-> B+ -[PL1 bobina]-> +3V3 -[PR1 10K]-> FB
 * B+ -[PR2 0R]-> VSYS (alternativa p/ +3V3 via PL2)
 * +3V3 -[PC1 capacitor]-> GND (bloqueia)
 * +3V3 -[PD1 diodo]-> +5V (barreira)
 * PU1 (CI) liga EN_3V e +3V3 (barreira) */
const parts = [], pins = [];
function add(name, value, nets) {
  const i = parts.length;
  parts.push({ name, value: value || '', side: 'top',
    p1: { x: i * 1000, y: 0 }, p2: { x: i * 1000 + 400, y: 200 } });
  nets.forEach((net, k) => pins.push({ part: i, name: String(k + 1), net,
    x: i * 1000 + k * 200, y: 100, side: 'top' }));
  return i;
}
add('PJ1', 'DC_JACK', ['DCIN', 'GND']);
add('PF1', '', ['DCIN', 'B+']);
add('PL1', '', ['B+', '+3V3']);
add('PR2', '0R', ['B+', 'VSYS']);
add('PL2', '', ['VSYS', '+3V3']);
add('PR1', '10K', ['+3V3', 'FB_3V']);
add('PR3', '4R7', ['FB_3V', 'GND']);
add('PC1', '10uF', ['+3V3', 'GND']);
add('PD1', '', ['+3V3', '+5V']);
add('PU1', 'RT8223', ['B+', '+3V3', 'EN_3V', 'GND']);
const board = { parts, pins, outline: [] };

/* valores */
eq(R.parseOhms('10K'), 10000, '10K');
near(R.parseOhms('4R7'), 4.7, '4R7');
eq(R.parseOhms('0R'), 0, '0R');
eq(R.parseOhms('103'), 10000, 'código SMD 103');
eq(R.parseOhms('100'), 100, '100 é 100 Ω, não código');
eq(R.parseOhms('1M'), 1000000, '1M');
eq(R.parseOhms('10K_0402'), 10000, 'valor com pacote');
eq(R.parseOhms(''), null, 'vazio');
near(R.parseSI('3,3'), 3.3, 'vírgula decimal');
near(R.parseSI('500mA'), 0.5, 'miliampère');
eq(R.fmtOhms(10000), '10 kΩ', 'fmt kΩ');
eq(R.classifyPart({ name: 'PC1', value: '10uF' }, 2).kind, 'bloqueia', 'capacitor bloqueia');
eq(R.classifyPart({ name: 'PR9', value: '0' }, 2).kind, 'ponte', '0 Ω é ponte');

/* resolução de ponto */
eq(R.resolveEndpoint(board, '+3v3').net, '+3V3', 'rede caixa baixa');
eq(R.resolveEndpoint(board, 'PU1.3').net, 'EN_3V', 'componente.pino');
eq(R.resolveEndpoint(board, 'PL1').via, 'componente', 'componente resolve p/ rede dele');
ok(R.resolveEndpoint(board, 'XYZ').error, 'ponto inexistente dá erro claro');
ok(R.resolveEndpoint(board, 'PU1.99').error, 'pino inexistente dá erro');

/* mesma rede */
const same = R.findRoute(board, '+3V3', 'PL1.2');
eq(same.verdict, 'mesma-rede', 'mesma rede');
eq(same.hops, 0, 'sem elos');

/* continuidade só por pontes + alternativa */
const cont = R.findRoute(board, 'DCIN', '+3V3');
ok(cont.ok, 'achou caminho DCIN->+3V3');
eq(cont.verdict, 'continuidade', 'fusível+bobina = continuidade');
eq(cont.steps.map(s => s.partName).join(','), 'PF1,PL1', 'elos certos');
eq(cont.totalOhms, 0, 'total zero');
ok(cont.alternatives.length >= 1, 'tem caminho alternativo');
ok(cont.alternatives[0].steps.some(s => s.partName === 'PR2'),
   'alternativa passa pelo jumper PR2');
eq(cont.points.length, 4, 'pontos p/ desenhar na placa');

/* resistor no meio: soma em série */
const res = R.findRoute(board, '+3V3', 'GND');
ok(res.ok, 'achou +3V3->GND');
eq(res.verdict, 'resistor', 'capacitor não conta; vai pelos resistores');
near(res.totalOhms, 10004.7, 'soma 10K + 4R7');

/* barreira: sem allowSemi não atravessa diodo/CI, mas avisa */
const bar = R.findRoute(board, '+3V3', '+5V');
eq(bar.ok, false, 'diodo não é caminho por padrão');
ok(bar.barrierRoute, 'avisa que só via semicondutor');
const semi = R.findRoute(board, '+3V3', '+5V', { allowSemi: true });
ok(semi.ok && semi.verdict === 'barreira', 'com allowSemi atravessa rotulado');
ok(semi.steps.some(s => s.partName === 'PD1'), 'passa pelo diodo');

/* sem caminho nenhum */
const none = R.findRoute(board, 'EN_3V', 'DCIN');
eq(none.ok, false, 'EN só liga no CI: sem caminho DC');
ok(none.barrierRoute, 'mas existe via CI');

/* exportação */
const txt = R.exportText(cont, 'placa.brd', '31/12/2026');
ok(txt.includes('PF1') && txt.includes('multímetro'), 'TXT do caminho');

/* calculadora: injeção */
const inj = R.injection({ volts: '3,3', ohms: '1,1', limit: '1' });
ok(inj.ok, 'injeção ok');
near(inj.amps, 3, '3,3V/1,1Ω = 3A sem limite');
eq(inj.limited, true, 'limite segura');
near(inj.realVolts, 1.1, 'tensão real com limite');
near(inj.power, 1.1, 'potência real');
ok(inj.advice.length >= 3, 'conselhos de injeção');
eq(R.injection({ volts: '', ohms: '2' }).ok, false, 'sem tensão = erro');

/* calculadora: feedback */
const fb = R.feedback({ vfb: '0,8', rTop: '100K', rBottom: '10K' });
near(fb.vout, 8.8, 'Vout do divisor');
const fb2 = R.feedback({ vfb: '0,6', rBottom: '10K', target: '3,3' });
near(fb2.rTopForTarget, 45000, 'R de cima p/ alvo');
eq(R.feedback({ vfb: '0,8' }).ok, false, 'sem resistores = erro');

/* série/paralelo */
const sp = R.seriesParallel(['10K', '10K']);
eq(sp.series, 20000, 'série');
eq(sp.parallel, 5000, 'paralelo');

/* histórico */
let hist = R.pushHistory([], { from: 'DCIN', to: '+3V3', verdict: 'continuidade' });
hist = R.pushHistory(hist, { from: 'DCIN', to: '+3V3', verdict: 'continuidade' });
eq(hist.length, 1, 'histórico sem duplicar');
eq(R.sanitizeHistory('lixo').length, 0, 'histórico saneado');

console.log('route.test.js: ' + checks + ' verificações OK');

// v25.33 regressão: kΩ/MΩ na calculadora
assert.strictEqual(R.parseOhms('10KΩ'), 10000);
assert.strictEqual(R.parseOhms('1MΩ'), 1000000);
assert.strictEqual(R.parseOhms('100Ω'), 100);
console.log('regressão v25.33 route ok');
