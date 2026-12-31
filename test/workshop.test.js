/* Testes da oficina: estoque/doadoras + histórico de trocas (v25.25) */
'use strict';
const assert = require('assert');
const W = require('../js/workshop.js');

let n = 0;
function ok(cond, msg) { assert.ok(cond, msg); n++; }

// estoque: saneamento, soma de repetido, qtd, busca sem acento/hífen
let stock = [];
let r = W.addStock(stock, { code: 'RT8223', value: 'PWM 3V/5V', pkg: 'QFN-32', qty: 2, place: 'gaveta A1' });
stock = r.stock; ok(r.item.id === 's1' && !r.merged, 'primeiro item');
r = W.addStock(stock, { code: 'rt-8223', value: 'PWM 3V/5V', pkg: 'QFN-32', qty: 1, place: 'gaveta A1' });
stock = r.stock; ok(r.merged && stock.length === 1 && stock[0].qty === 3, 'repetido soma qtd');
r = W.addStock(stock, { kind: 'doadora', code: 'LA-9981P', value: 'placa Acer', qty: 1, place: 'caixa doadoras' });
stock = r.stock;
r = W.addStock(stock, { code: '', value: '10u 25V', pkg: '0603', qty: 20, place: 'gaveta caps' });
stock = r.stock;
ok(W.searchStock(stock, 'la9981').length === 1, 'busca sem hífen');
ok(W.searchStock(stock, 'doadora').length === 1, 'busca doadora');
stock = W.adjustQty(stock, 's1', -1);
ok(stock[0].qty === 2, 'ajusta qtd');
let ss = W.stockSummary(stock);
ok(ss.pieces === 2 && ss.donors === 1 && ss.units === 22, 'resumo estoque: ' + JSON.stringify(ss));
ok(W.sanitizeStock('lixo').length === 0 && W.sanitizeStock(null).length === 0, 'saneamento lixo');
ok(W.sanitizeStock([{ code: 'X', qty: -5 }])[0].qty === 0, 'qtd negativa vira 0');

// casamento com peça da placa
let matches = W.matchForPart({ name: 'PC12', value: '10u 25V', pkg: '0603' }, 2, stock);
ok(matches.length >= 1 && matches[0].score >= 80, 'casa valor+pacote: ' + JSON.stringify(matches));
matches = W.matchForPart({ name: 'PU1', value: 'RT8223', pkg: '' }, 32, stock);
ok(matches.length >= 1 && matches[0].item.code === 'RT8223', 'casa código=valor');
ok(W.matchForPart({ name: 'PU9', value: 'ZZZ999', pkg: 'BGA' }, 8, stock).length === 0, 'sem casamento inventado');
let zeroStock = W.adjustQty(stock, matches[0].item.id, -99);
ok(W.matchForPart({ name: 'PU1', value: 'RT8223' }, 32, zeroStock)
  .every(m => m.item.id !== matches[0].item.id), 'qtd zero não sugere');

// importar colado
let imported = W.parseStockText('AO4407;MOSFET 30V;SO-8;5;gaveta FET\n# comentário\nLA-1234;placa doadora;;1;caixa 2');
ok(imported.length === 2 && imported[0].qty === 5 && imported[1].kind === 'doadora', 'importa texto');

// histórico de trocas
let hist = [];
let h = W.addHistory(hist, { part: 'pq12', action: 'trocado', source: 'doadora', donor: 'LA-9981P', cost: '0', result: 'pendente' }, '31/12/2026');
hist = h.history; ok(h.entry.part === 'PQ12' && h.entry.date === '31/12/2026', 'registra troca');
h = W.addHistory(hist, { part: 'PU1', action: 'trocado', source: 'novo', cost: '18,50', result: 'resolveu' }, '31/12/2026');
hist = h.history;
hist = W.updateHistory(hist, hist[1].id, { result: 'sem-mudanca', note: 'não era ele' });
let hs = W.historySummary(hist);
ok(hs.total === 2 && hs.swappedCount === 2 && hs.cost === 18.5 && hs.solved === 1 && hs.noChange === 1, 'resumo histórico');
ok(W.swappedParts(hist).length === 2, 'marcas na placa');
ok(W.sanitizeHistory([{ part: '', action: 'x' }]).length === 0, 'histórico sem peça fora');
ok(W.sanitizeHistory([{ part: 'U1', action: 'inventado', result: 'x' }])[0].action === 'trocado', 'ação inválida saneada');
hist = W.removeHistory(hist, hist[0].id);
ok(hist.length === 1, 'remove histórico');

// compra inteligente: só falta o que não tem no estoque
let plan = W.shoppingPlan([
  { name: 'PC12', value: '10u 25V', pkg: '0603' },
  { name: 'PU7', value: 'TPS51125', pkg: 'QFN' }
], stock);
ok(plan.have.length === 1 && plan.buy.length === 1 && plan.buy[0].label === 'PU7', 'compra só o que falta');

// relatórios
let txt = W.report('placa.brd', stock, hist, '31/12/2026');
ok(txt.includes('ESTOQUE') && txt.includes('HISTÓRICO') && txt.includes('R$'), 'relatório txt');
ok(W.stockCsv(stock).split('\n').length === stock.length + 1, 'csv estoque');
ok(W.money(18.5) === 'R$ 18,50', 'moeda pt-BR');

console.log('workshop.test.js: ' + n + ' verificações OK');

// v25.31 regressão: custo com milhar pt-BR
assert.strictEqual(W.sanitizeHistory([{ part: 'PU1', cost: '1.234,56' }])[0].cost, 1234.56);
console.log('regressão v25.31 workshop ok');
