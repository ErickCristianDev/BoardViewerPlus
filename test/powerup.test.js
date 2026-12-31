/* Testes da energização segura / fonte de bancada (v25.28) */
'use strict';
const assert = require('assert');
const P = require('../js/powerup.js');

// parse/format
assert.strictEqual(P.parseAmps('350mA'), 0.35);
assert.strictEqual(P.parseAmps('0,85'), 0.85);
assert.strictEqual(P.parseAmps('1.2A'), 1.2);
assert.strictEqual(P.parseAmps(''), null);
assert.strictEqual(P.parseAmps('abc'), null);
assert.strictEqual(P.fmtAmps(0.035), '35 mA');
assert.strictEqual(P.fmtAmps(1.25), '1,25 A');

// interpretação por estado (notebook 19 V)
assert.strictEqual(P.interpret('notebook-19v', 'standby', 0.03, 'estavel').status, 'ok');
assert.strictEqual(P.interpret('notebook-19v', 'standby', 0, 'estavel').status, 'zero');
assert.strictEqual(P.interpret('notebook-19v', 'post', 0.1, 'estavel').status, 'baixo');
assert.strictEqual(P.interpret('notebook-19v', 'boot', 1.6, 'subindo').status, 'ok');
assert.strictEqual(P.interpret('notebook-19v', 'standby', 0.5, 'estavel').status, 'alto');
assert.strictEqual(P.interpret('notebook-19v', 'power', 0.8, 'limite').status, 'curto');
assert.strictEqual(P.interpret('notebook-19v', 'power', 0.8, 'ciclando').status, 'ciclando');
assert.strictEqual(P.interpret('notebook-19v', 'power', null, 'estavel').status, 'sem-leitura');
assert.ok(P.interpret('celular-5v', 'carga', 1.0, 'estavel').status === 'ok');
// todo veredito traz próximo passo (exceto sem leitura)
['ok', 'baixo', 'alto', 'zero', 'curto', 'ciclando'].forEach((st) => {
  const v = P.interpret('notebook-19v', 'post',
    st === 'ok' ? 0.9 : st === 'baixo' ? 0.1 : st === 'alto' ? 4 : 0,
    st === 'curto' ? 'limite' : st === 'ciclando' ? 'ciclando' : 'estavel');
  assert.strictEqual(v.status, st, st);
  assert.ok(v.next.length >= 2, st + ' sem próximo passo');
});

// limite sugerido: standby baixo, teto do fusível respeitado
assert.ok(P.suggestedLimit('notebook-19v', 'standby').limit <= 0.15);
assert.ok(P.suggestedLimit('notebook-19v', 'boot').limit > 3);
const capped = P.suggestedLimit('notebook-19v', 'boot', 3);
assert.strictEqual(capped.limit, 3);
assert.strictEqual(capped.cappedByFuse, true);

// varredura da placa (formato do app: pins separados)
const board = {
  parts: [
    { name: 'PF1', value: '7A', side: 'top' },
    { name: 'PR1', value: '0.01', side: 'top' },
    { name: 'PU1', value: 'RT8223', side: 'top' },
    { name: 'PC1', value: '10u', side: 'top' }
  ],
  pins: [
    { part: 0, net: 'DCIN' }, { part: 0, net: 'B+' },
    { part: 1, net: 'B+' }, { part: 1, net: 'DCBATOUT' },
    { part: 2, net: 'B+' }, { part: 2, net: '+3VALW' },
    { part: 3, net: 'B+' }, { part: 3, net: 'GND' }
  ]
};
const scan = P.scanBoard(board);
assert.deepStrictEqual(scan.inputNets.map((n) => n.name).sort(),
  ['B+', 'DCBATOUT', 'DCIN']);
assert.strictEqual(scan.fuses.length, 1);
assert.strictEqual(scan.fuses[0].name, 'PF1');
assert.strictEqual(scan.shunts.length, 1);
assert.strictEqual(scan.shunts[0].name, 'PR1');
assert.deepStrictEqual(P.scanBoard(null),
  { inputNets: [], fuses: [], shunts: [] });

// checklist + registro + relatório
assert.strictEqual(P.checklistProgress({}).ready, false);
const all = {};
P.CHECKLIST.forEach((c) => { all[c.id] = true; });
assert.strictEqual(P.checklistProgress(all).ready, true);
assert.deepStrictEqual(P.sanitizeChecks('{"diodo":true,"x":true}'), { diodo: true });

const log = P.sanitizeLog(JSON.stringify([
  { when: '31/12 10:00', stage: 'standby', volts: 19, amps: 0.03, behavior: 'estavel' },
  { stage: 'post', amps: '900mA', behavior: 'estavel', note: 'sem vídeo' },
  { stage: 'boot', amps: 'lixo' },
  'lixo'
]));
assert.strictEqual(log.length, 2);
assert.strictEqual(log[1].amps, 0.9);
const sum = P.logSummary(log);
assert.strictEqual(sum.count, 2);
assert.strictEqual(sum.maxAmps, 0.9);
assert.strictEqual(sum.alerts, 0);

const txt = P.report('placa.brd', 'notebook-19v', scan, log, all, '31/12/2026');
assert.ok(txt.includes('PF1') && txt.includes('DCIN'));
assert.ok(txt.includes('Dentro da faixa típica'));
assert.ok(txt.includes('CHECKLIST ANTES DE ENERGIZAR: ' +
  P.CHECKLIST.length + '/' + P.CHECKLIST.length));

console.log('powerup.test.js OK');

// v25.31 regressão: negativo rejeitado, milhar pt-BR
assert.strictEqual(P.parseAmps('-0,85'), null);
assert.strictEqual(P.parseAmps('1.234,5mA'), 1.2345);
console.log('regressão v25.31 powerup ok');

// v25.33 regressão: teto do fusível em mA e µA
assert.strictEqual(P.suggestedLimit('notebook-19v', 'boot', '3000mA').limit, 3);
assert.strictEqual(P.suggestedLimit('notebook-19v', 'boot', '3000mA').cappedByFuse, true);
assert.strictEqual(P.parseAmps('350µA'), 0.00035);
console.log('regressão v25.33 powerup ok');
