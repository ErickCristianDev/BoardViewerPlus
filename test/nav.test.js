'use strict';
const assert = require('assert');
const N = require('../js/nav.js');

// histórico: voltar/avançar estilo navegador, sem duplicar seguido
const h = N.createHistory(3);
assert.strictEqual(h.canBack(), false);
h.push({ kind: 'part', label: 'U1' });
h.push({ kind: 'part', label: 'U1' }); // duplicado seguido: ignora
assert.strictEqual(h.size(), 1);
h.push({ kind: 'net', label: '+5V' });
h.push({ kind: 'pin', label: 'PU1', pin: '2' });
assert.strictEqual(h.back().label, '+5V');
assert.strictEqual(h.back().label, 'U1');
assert.strictEqual(h.back(), null);
assert.strictEqual(h.forward().label, '+5V');
h.push({ kind: 'part', label: 'PC12' }); // nova seleção corta o "avançar"
assert.strictEqual(h.canForward(), false);
assert.strictEqual(h.current().label, 'PC12');
h.push({ kind: 'part', label: 'PQ3' }); // teto de 3 entradas
assert.strictEqual(h.size(), 3);
console.log('histórico ok');

// favoritos: alternar, deduplicar e limpar lixo do armazenamento
let favs = N.sanitizeFavorites([
  { kind: 'part', label: 'U1' }, { kind: 'part', label: 'u1' },
  { kind: 'net', label: '+5V' }, { kind: 'x', label: 'lixo' }, null,
  { kind: 'part', label: '  ' }
]);
assert.deepStrictEqual(favs, [
  { kind: 'part', label: 'U1' }, { kind: 'net', label: '+5V' }]);
assert.ok(N.isFavorite(favs, 'part', 'u1'));
let r = N.toggleFavorite(favs, 'part', 'PC12');
assert.strictEqual(r.added, true);
assert.strictEqual(r.favorites.length, 3);
r = N.toggleFavorite(r.favorites, 'part', 'pc12');
assert.strictEqual(r.added, false);
assert.strictEqual(r.favorites.length, 2);
console.log('favoritos ok');

// placa sintética em µm (BVR): PU1 na origem, PC12 a 5mm, PQ3 embaixo
// a 3mm, U9 longe (100mm) fora do raio
const board = {
  format: 'BVR3',
  parts: [
    { name: 'PU1', side: 'top', value: '', p1: { x: -2000, y: -2000 }, p2: { x: 2000, y: 2000 } },
    { name: 'PC12', side: 'top', value: '10uF', p1: { x: 4500, y: -500 }, p2: { x: 5500, y: 500 } },
    { name: 'PQ3', side: 'bottom', value: '', p1: { x: 2500, y: -500 }, p2: { x: 3500, y: 500 } },
    { name: 'U9', side: 'top', value: '', p1: { x: 99000, y: -1000 }, p2: { x: 101000, y: 1000 } }
  ],
  pins: [
    { part: 0, name: '2', net: '+5V', x: 0, y: 0, side: 'top' },
    { part: 0, name: '10', net: 'GND', x: 1000, y: 0, side: 'top' },
    { part: 0, name: '1', net: 'VIN', x: -1000, y: 0, side: 'top' },
    { part: 1, name: '1', net: '+5V', x: 5000, y: 0, side: 'top' },
    { part: 1, name: '2', net: 'GND', x: 5200, y: 0, side: 'top' },
    { part: 2, name: '1', net: '+5V', x: 3000, y: 0, side: 'bottom' },
    { part: 3, name: '1', net: 'SDA', x: 100000, y: 0, side: 'top' }
  ],
  nails: [], outline: []
};
const nearTop = N.nearbyParts(board, { x: 0, y: 0 },
  { radiusMm: 15, side: 'top', excludePart: 0 });
assert.deepStrictEqual(nearTop.map(p => p.name), ['PC12']); // PQ3 é de baixo, U9 longe
assert.strictEqual(nearTop[0].distanceLabel, '5,00 mm');
assert.strictEqual(nearTop[0].nearestPin, '1');
assert.strictEqual(nearTop[0].nearestNet, '+5V');
const nearAll = N.nearbyParts(board, { x: 0, y: 0 },
  { radiusMm: 15, excludePart: 0 });
assert.deepStrictEqual(nearAll.map(p => p.name), ['PQ3', 'PC12']); // ordenado por distância
assert.deepStrictEqual(N.nearbyParts(board, null, {}), []);
console.log('próximos ok:', nearAll.map(p => p.name + ' ' + p.distanceLabel).join(', '));

// unidades honestas por formato
assert.strictEqual(N.mmPerUnit('BVR3'), 0.001);
assert.strictEqual(N.mmPerUnit('FZ'), 0.0254);
assert.strictEqual(N.mmPerUnit('BRD2'), null);
assert.strictEqual(N.formatDistance(1234, 'BRD2'), '1234 un.');
console.log('unidades ok');

// textos p/ copiar: pinout ordenado numericamente e rede completa
const pinout = N.pinoutText(board, 0);
assert.ok(pinout.indexOf('pino 1 → VIN') < pinout.indexOf('pino 2 → +5V'));
assert.ok(pinout.indexOf('pino 2 → +5V') < pinout.indexOf('pino 10 → GND'));
assert.strictEqual(N.pinoutText(board, 99), '');
const net = N.netText(board, '+5V');
assert.ok(net.startsWith('Rede +5V — 3 pinos'));
assert.ok(net.includes('PC12.1') && net.includes('PQ3.1') && net.includes('PU1.2'));
console.log('textos ok');

console.log('nav.test.js: tudo passou');
