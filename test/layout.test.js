/* Testes dos ajustes de janela/painéis (v27): arrastar borda,
 * limites, janela pequena (gaveta) e estado da janela desktop. */
'use strict';
const assert = require('assert');
const L = require('../js/layout.js');

// largura desejada saneada
assert.strictEqual(L.sanitizePanelWidth('left', 264), 264);
assert.strictEqual(L.sanitizePanelWidth('left', 10), L.PANELS.left.min);
assert.strictEqual(L.sanitizePanelWidth('right', 9999), L.PANELS.right.max);
assert.strictEqual(L.sanitizePanelWidth('left', 'abc'), L.PANELS.left.def);
assert.strictEqual(L.sanitizePanelWidth('right', 300.6), 301);

// modo: acoplado x gaveta conforme a janela
assert.strictEqual(L.panelMode('left', 1400), 'docked');
assert.strictEqual(L.panelMode('left', 980), 'drawer');
assert.strictEqual(L.panelMode('left', 981), 'docked');
assert.strictEqual(L.panelMode('right', 900), 'docked');
assert.strictEqual(L.panelMode('right', 680), 'drawer');
assert.strictEqual(L.panelMode('right', 681), 'docked');

// efetiva: janela grande usa a desejada; apertada preserva a placa
assert.strictEqual(L.effectivePanelWidth('left', 400, 1600, 288), 400);
assert.strictEqual(L.effectivePanelWidth('left', 520, 1100, 288),
  1100 - L.STAGE_MIN - 288);
assert.strictEqual(L.effectivePanelWidth('right', 560, 1100, 264),
  1100 - L.STAGE_MIN - 264);
// gaveta: teto de 86% da janela
assert.strictEqual(L.effectivePanelWidth('left', 520, 500, 0), 430);
assert.strictEqual(L.effectivePanelWidth('right', 560, 400, 0), 344);
// desejada continua valendo quando a janela volta a crescer
assert.strictEqual(L.effectivePanelWidth('left', 520, 1920, 288), 520);

// arrastar a borda: esquerdo cresce p/ direita, direito p/ esquerda
assert.strictEqual(L.dragPanelWidth('left', 264, 60, 1600, 288), 324);
assert.strictEqual(L.dragPanelWidth('left', 264, -60, 1600, 288), 204);
assert.strictEqual(L.dragPanelWidth('right', 288, -60, 1600, 264), 348);
assert.strictEqual(L.dragPanelWidth('right', 288, 60, 1600, 264), 228);
// arrastar além do limite para no limite (e não esmaga a placa)
assert.strictEqual(L.dragPanelWidth('left', 264, 9999, 1600, 288),
  L.PANELS.left.max);
assert.strictEqual(L.dragPanelWidth('left', 264, -9999, 1600, 288),
  L.PANELS.left.min);
assert.strictEqual(L.dragPanelWidth('right', 288, -9999, 1100, 264),
  1100 - L.STAGE_MIN - 264);

// janela desktop: sem estado salvo = padrão centralizado
const displays = [{ x: 0, y: 0, width: 1920, height: 1040 }];
let s = L.sanitizeWindowState(null, displays);
assert.deepStrictEqual(s, { x: 260, y: 70, width: 1400, height: 900,
  maximized: false });
s = L.sanitizeWindowState(null, []);
assert.strictEqual(s.x, null);
assert.strictEqual(s.width, L.WIN.width);

// posição/tamanho salvos são reaproveitados
s = L.sanitizeWindowState({ x: 120, y: 80, width: 1200, height: 800,
  maximized: true }, displays);
assert.deepStrictEqual(s, { x: 120, y: 80, width: 1200, height: 800,
  maximized: true });

// segundo monitor: posição nele continua válida
const dual = displays.concat([{ x: 1920, y: 0, width: 1920, height: 1040 }]);
s = L.sanitizeWindowState({ x: 2100, y: 100, width: 1200, height: 800 }, dual);
assert.strictEqual(s.x, 2100);

// monitor removido: nasce centralizada no principal, não fora da tela
s = L.sanitizeWindowState({ x: 2100, y: 100, width: 1200, height: 800 },
  displays);
assert.strictEqual(s.x, 360);
assert.strictEqual(s.y, 120);

// tamanho absurdo é limitado ao monitor e ao mínimo
s = L.sanitizeWindowState({ x: 0, y: 0, width: 99999, height: 10 }, displays);
assert.strictEqual(s.width, 1920);
assert.strictEqual(s.height, L.WIN.minHeight);
s = L.sanitizeWindowState({ width: 'abc', height: null }, displays);
assert.strictEqual(s.width, L.WIN.width);
assert.strictEqual(s.height, L.WIN.height);

console.log('layout.test.js: OK');
