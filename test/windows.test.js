/* Testes das janelas de ferramentas (js/windows.js) — v25.13 */
'use strict';
const assert = require('assert');
const W = require('../js/windows.js');

// registro: cada função escondida em aba/Inspetor tem janela própria
const ids = W.DEFS.map(d => d.id);
assert.deepStrictEqual(ids,
  ['power', 'bench', 'notes', 'compare', 'audit', 'compat', 'sectors', 'diagnosis', 'route', 'toolbox', 'thermal', 'workshop', 'firmware', 'chips', 'powerup', 'parttest', 'charge', 'inspector']);
W.DEFS.forEach(d => {
  assert.ok(d.title && d.hint && d.icon, d.id + ' tem título/dica/ícone');
  assert.ok(d.width >= W.MIN_W && d.height >= W.MIN_H, d.id + ' tamanho ok');
});
assert.strictEqual(W.isWindowTab('bench'), true);
assert.strictEqual(W.isWindowTab('compat'), true);
assert.strictEqual(W.isWindowTab('sectors'), true);
assert.strictEqual(W.isWindowTab('diagnosis'), true);
assert.strictEqual(W.isWindowTab('power'), true);
assert.strictEqual(W.isWindowTab('parts'), false);
assert.strictEqual(W.isWindowTab('nets'), false);
assert.strictEqual(W.def('inspector').tab, null); // recebe o painel de detalhes
assert.strictEqual(W.def('nada'), null);

// cascata: janelas novas não nascem todas no mesmo lugar
const a = W.defaultRect('power', 1600, 950);
const b = W.defaultRect('bench', 1600, 950);
assert.ok(b.x > a.x && b.y > a.y, 'cascata desloca');
assert.ok(a.y >= W.TOPBAR, 'abaixo da barra do topo');

// clamp: fora da tela / gigante / minúscula volta p/ dentro
const fora = W.clampRect({ x: 5000, y: -300, width: 9000, height: 9000 }, 1280, 800);
assert.ok(fora.x + fora.width <= 1280 - 8 + 1, 'não vaza à direita');
assert.ok(fora.y >= W.TOPBAR, 'título alcançável');
assert.ok(fora.width <= 1280 - 16 && fora.height <= 800 - W.TOPBAR - 16);
const mini = W.clampRect({ x: 10, y: 60, width: 40, height: 40 }, 1280, 800);
assert.strictEqual(mini.width, W.MIN_W);
assert.strictEqual(mini.height, W.MIN_H);
// tela pequena: janela cabe (responsivo)
const pequena = W.clampRect({ x: 292, y: 100, width: 420, height: 600 }, 390, 700);
assert.ok(pequena.x + pequena.width <= 390, 'cabe no celular');
assert.ok(pequena.y + pequena.height <= 700, 'cabe na altura');

// layout salvo saneado: id desconhecido fora, lixo vira padrão
const layout = W.sanitizeLayout({
  bench: { open: true, x: 100, y: 120, width: 500, height: 640, z: 9 },
  power: { open: 'sim', x: 'abc', width: null },
  invasora: { open: true, x: 0, y: 0, width: 999, height: 999, z: 99 }
}, 1600, 950);
assert.strictEqual(layout.invasora, undefined);
assert.strictEqual(layout.bench.open, true);
assert.strictEqual(layout.bench.width, 500);
assert.strictEqual(layout.notes.open, false);
const zs = W.DEFS.map(d => layout[d.id].z).sort((x, y) => x - y);
assert.deepStrictEqual(zs, W.DEFS.map((d, i) => i + 1), 'z renumerado sem buraco');
assert.strictEqual(W.frontOpen(layout), 'bench');

// trazer p/ frente mantém ordem relativa das outras
W.bringToFront(layout, 'power');
layout.power.open = true;
assert.strictEqual(W.frontOpen(layout), 'power');
assert.ok(layout.bench.z < layout.power.z);
W.bringToFront(layout, 'bench');
assert.strictEqual(W.frontOpen(layout), 'bench');

// layout vazio: tudo fechado, posição padrão
const vazio = W.sanitizeLayout(null, 1600, 950);
assert.strictEqual(W.frontOpen(vazio), null);
assert.ok(W.DEFS.every(d => !vazio[d.id].open));

console.log('windows.test.js OK');
