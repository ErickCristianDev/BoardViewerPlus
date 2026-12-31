/* Testes do diagnóstico por sintoma + OS/laudo (v25.19):
 * roteiro casado com as redes da placa, progresso/primeira falha,
 * saneamento da ficha e textos exportáveis (TXT, cliente, HTML). */
'use strict';
const assert = require('assert');
const D = require('../js/diagnosis.js');
const S = require('../js/sectors.js');

let checks = 0;
function ok(cond, msg) { checks++; assert.ok(cond, msg); }
function eq(a, b, msg) { checks++; assert.strictEqual(a, b, msg); }

/* catálogo: sintomas únicos, passos com esperado e redes */
ok(D.SYMPTOMS.length >= 10, 'catálogo de sintomas');
const ids = new Set();
D.SYMPTOMS.forEach(sym => {
  ok(!ids.has(sym.id), 'sintoma único ' + sym.id); ids.add(sym.id);
  ok(sym.steps.length >= 4, sym.id + ' tem roteiro');
  const stepIds = new Set();
  sym.steps.forEach(step => {
    ok(!stepIds.has(step.id), sym.id + '/' + step.id + ' único');
    stepIds.add(step.id);
    ok(step.title && step.check && step.expected, 'passo completo');
    ok(Array.isArray(step.nets) && step.nets.length, 'passo com padrões de rede');
    step.nets.forEach(p => { new RegExp(p, 'i'); });
  });
});
eq(D.symptomById('nao-liga').title, 'Não liga / placa morta', 'busca sintoma');
eq(D.symptomById('nada'), null, 'sintoma desconhecido');

/* placa sintética com setores reais */
function part(name, value, x, y) {
  return { name, value: value || '', side: 'top',
           p1: { x: x - 100, y: y - 100 }, p2: { x: x + 100, y: y + 100 } };
}
const parts = [], pins = [];
function add(p, nets) {
  const i = parts.length; parts.push(p);
  nets.forEach((net, k) => pins.push({ part: i, name: String(k + 1), net,
    x: p.p1.x + 50 + k * 40, y: (p.p1.y + p.p2.y) / 2, side: 'top' }));
  return i;
}
add(part('PJ1', 'DC_JACK', 0, 0), ['DCIN', 'GND']);
add(part('PU1', 'BQ24780', 600, 0), ['DCIN', 'B+', 'ACOK', 'ACIN', 'GND']);
add(part('PU2', 'RT8223', 0, 1200), ['B+', '3VALW', '5VALW', 'VREG3', 'GND']);
add(part('U4', 'ITE IT8586', 0, 6000), ['PWRBTN#', 'LID_SW', '+3V3', 'GND']);
const board = { parts, pins, outline: [] };
const sectors = S.analyze(board);
const measurements = {
  'net:B+': { kind: 'net', label: 'B+', net: 'B+', raw: '19,1V', status: 'ok' }
};

const plan = D.plan('nao-liga', board, sectors, measurements);
eq(plan.symptom.id, 'nao-liga', 'plano do sintoma');
eq(plan.steps.length, 7, 'passos do não-liga');
ok(plan.steps[0].nets.includes('DCIN'), 'passo 1 acha DCIN na placa');
ok(plan.steps[1].nets.includes('B+'), 'passo 2 acha B+');
eq(plan.steps[1].measurement.raw, '19,1V', 'medição já registrada entra no passo');
ok(plan.steps[3].nets.includes('3VALW'), 'primárias acham 3VALW');
ok(plan.steps[5].nets.includes('PWRBTN#'), 'botão acha PWRBTN#');
ok(plan.steps[0].parts.length >= 1, 'peças do setor viram atalho');
eq(D.plan('nada', board, sectors, {}), null, 'sem sintoma, sem plano');
eq(D.matchNets(['^B\\+'], ['B+', 'B+_SENSE', 'GND']).join(','), 'B+,B+_SENSE',
   'padrão ancorado pega o rail e a rede irmã de sense');

/* ficha da OS saneada */
const dirty = D.sanitizeCase({ symptom: 'nao-liga', os: '123', client: 'Maria',
  status: 'voando', answers: {
    'nao-liga:entrada': { result: 'ok', value: '19,2V' },
    'nao-liga:bplus': { result: 'fail', value: '0V', note: 'sem B+' },
    'lixo': { result: 'talvez' }, 'vazio': {} } });
eq(dirty.status, 'em diagnóstico', 'status inválido volta ao padrão');
eq(dirty.answers['nao-liga:entrada'].result, 'ok', 'resposta ok fica');
ok(!dirty.answers.lixo && !dirty.answers.vazio, 'resposta inválida/vazia sai');
eq(D.sanitizeCase(null).symptom, '', 'ficha vazia');
eq(D.sanitizeCase('texto').status, 'em diagnóstico', 'lixo não quebra');

/* progresso e veredito */
let p = D.progress(dirty, plan);
eq(p.done, 2, 'dois conferidos'); eq(p.ok, 1, 'um ok'); eq(p.fail, 1, 'uma falha');
eq(p.firstFail.stepId, 'bplus', 'primeira falha é o B+');
eq(p.next.stepId, 'acok', 'próximo pendente');
let v = D.verdict(dirty, plan);
eq(v.level, 'fail', 'veredito de falha');
ok(v.text.includes('passo 2') && v.text.includes('0V'), 'veredito cita passo e valor');
const allOk = D.sanitizeCase({ symptom: 'nao-liga', answers: Object.fromEntries(
  plan.steps.map(s => [s.id, { result: 'ok' }])) });
eq(D.progress(allOk, plan).pct, 100, 'roteiro completo');
eq(D.verdict(allOk, plan).level, 'ok', 'veredito ok');
eq(D.verdict({}, null).level, 'info', 'sem plano, só orienta');

/* laudo TXT, resumo do cliente e HTML */
const meta = { fileName: 'placa.brd', dateStr: '30/12/2026 23:00',
  measurements: [{ label: 'B+', raw: '0V', status: 'missing' }],
  notes: [{ label: 'PU1', text: 'esquentando' }],
  swap: [{ name: 'PQ1', spec: 'MOSFET canal N' }] };
const txt = D.reportText(Object.assign({}, dirty,
  { os: '123', client: 'Maria Silva', device: 'Notebook X',
    conclusion: 'Trocar MOSFET de entrada.' }), plan, meta);
ok(txt.includes('OS: 123') && txt.includes('Maria Silva'), 'laudo com ficha');
ok(txt.includes('[✕ FALHA]') && txt.includes('Valor lido: 0V'), 'laudo com roteiro');
ok(txt.includes('MEDIÇÕES REGISTRADAS') && txt.includes('PU1: esquentando'),
   'laudo com medições e notas');
ok(txt.includes('PQ1 · MOSFET canal N'), 'laudo com lista de troca');
ok(txt.includes('CONCLUSÃO'), 'laudo com conclusão');
const resumo = D.clientSummary(Object.assign({}, dirty,
  { os: '123', client: 'Maria Silva', device: 'Notebook X',
    budget: 'R$ 350' }), plan, meta);
ok(resumo.includes('Olá, Maria!') && resumo.includes('OS 123'), 'resumo p/ cliente');
ok(resumo.includes('R$ 350'), 'resumo com orçamento');
ok(!resumo.includes('B+'), 'resumo sem jargão de rede');
const html = D.reportHtml({ os: '<script>', device: 'X' }, plan, meta);
ok(html.includes('&lt;script&gt;') && !html.includes('<title>Laudo de bancada — OS <script>'),
   'HTML escapa a ficha');
ok(html.includes('window.print'), 'HTML pronto p/ imprimir');

console.log('diagnosis.test.js: ' + checks + ' verificações OK');
