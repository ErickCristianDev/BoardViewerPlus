/* Testes da foto térmica sobreposta + pontos quentes (v25.24)
 * node test/thermal.test.js */
'use strict';
const T = require('../js/thermal.js');
let n = 0, fails = 0;
function ok(cond, msg) {
  n++;
  if (!cond) { fails++; console.error('FALHOU:', msg); }
}
function eq(a, b, msg) {
  ok(JSON.stringify(a) === JSON.stringify(b),
    msg + ' (veio ' + JSON.stringify(a) + ', esperado ' + JSON.stringify(b) + ')');
}

/* --- configurações --- */
let c = T.sanitizeSettings(null);
ok(c.opacity === 0.45 && c.scale === 1 && c.rot === 0 && c.show === true,
  'padrões');
c = T.sanitizeSettings({ opacity: 5, scale: 0.01, dx: 9, rot: 100, flipX: 1 });
ok(c.opacity === 1 && c.scale === 0.3 && c.dx === 1 && c.rot === 90 &&
   c.flipX === true, 'limites e rotação encaixada em 90°');
ok(T.sanitizeSettings({ rot: -90 }).rot === 270, 'rotação negativa normaliza');
ok(T.sanitizeSettings({ rot: 360 }).rot === 0, '360 vira 0');

/* --- retângulo da foto --- */
const bounds = { minX: 0, minY: 0, maxX: 200, maxY: 100 };
let r = T.rectFor(bounds, {});
eq([r.x1, r.y1, r.x2, r.y2], [0, 0, 200, 100], 'foto nasce casando com a placa');
r = T.rectFor(bounds, { scale: 0.5 });
eq([r.x1, r.y1, r.x2, r.y2], [50, 25, 150, 75], 'escala em torno do centro');
r = T.rectFor(bounds, { dx: 0.1, dy: -0.2 });
eq([r.x1, r.y1, r.x2, r.y2], [20, -20, 220, 80],
  'deslocamento em fração da placa');
eq(T.rectCorners(T.rectFor(bounds, {})),
  [{ x: 0, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 0 }, { x: 0, y: 0 }],
  'cantos visuais (sup = y maior)');

/* --- mapa de cantos (espelho/rotação) --- */
eq(T.cornerMap({}), [0, 1, 2, 3], 'sem ajuste: TL->sup-esq etc.');
eq(T.cornerMap({ flipX: true }), [1, 0, 3, 2], 'espelho horizontal');
eq(T.cornerMap({ flipY: true }), [3, 2, 1, 0], 'espelho vertical');
eq(T.cornerMap({ flipX: true, flipY: true }), [2, 3, 0, 1],
  'dois espelhos = 180°');
eq(T.cornerMap({ rot: 90 }), [1, 2, 3, 0], 'girar 90° horário');
eq(T.cornerMap({ rot: 180 }), [2, 3, 0, 1], 'girar 180°');
eq(T.cornerMap({ rot: 270 }), [3, 0, 1, 2], 'girar 270°');

/* --- pontos marcados --- */
let spots = T.sanitizeSpots('[{"x":10,"y":20,"side":"bottom","temp":"87°C"},' +
  '{"x":"a","y":1},{"y":5}]');
ok(spots.length === 1 && spots[0].side === 'bottom' &&
   spots[0].temp === '87°C', 'saneamento descarta ponto inválido');
eq(T.sanitizeSpots('lixo'), [], 'JSON quebrado = vazio');
let added = T.addSpot(spots, 30, 40, 'top');
ok(added.spots.length === 2 && added.spot.id === 'p2' &&
   added.index === 1, 'adicionar ponto numera sem repetir');
spots = T.updateSpot(added.spots, 'p2', { temp: '92°C', note: 'PU1 fervendo' });
ok(spots[1].temp === '92°C' && spots[1].note === 'PU1 fervendo',
  'editar temperatura/nota');
spots = T.removeSpot(spots, 'p1');
ok(spots.length === 1 && spots[0].id === 'p2', 'remover ponto');

/* --- proximidade --- */
const board = {
  parts: [
    { name: 'PU1', value: 'RT8223', side: 'top',
      p1: { x: 90, y: 40 }, p2: { x: 110, y: 60 } },
    { name: 'PC1', value: '10uF/25V', side: 'top',
      p1: { x: 120, y: 45 }, p2: { x: 126, y: 51 } },
    { name: 'PR1', value: '10k', side: 'bottom',
      p1: { x: 95, y: 45 }, p2: { x: 105, y: 48 } },
    { name: 'U1', value: '', side: 'both', _bbox: { x1: 0, y1: 0, x2: 10, y2: 10 } }
  ],
  pins: [
    { x: 91, y: 41, part: 0, name: '1', net: 'VIN', side: 'top' },
    { x: 108, y: 58, part: 0, name: '8', net: '+5V', side: 'top' },
    { x: 123, y: 48, part: 1, name: '1', net: '+5V', side: 'top' },
    { x: 100, y: 46, part: 2, name: '1', net: 'GND', side: 'bottom' },
    { x: 5, y: 5, part: 3, name: '1', net: 'GND', side: 'both' }
  ]
};
let near = T.nearest(board, 100, 50, 'top', 8);
ok(near.parts[0].name === 'PU1' && near.parts[0].inside === true &&
   near.parts[0].dist === 0, 'ponto dentro do PU1 vem primeiro');
ok(near.parts[1].name === 'PC1' && near.parts[1].dist === 20,
  'PC1 a 20 da borda');
ok(!near.parts.some(p => p.name === 'PR1'),
  'peça do outro lado não entra');
ok(near.parts.some(p => p.name === 'U1'), 'peça both entra nos dois lados');
ok(near.nets[0].name === '+5V' && near.nets[0].pinLabel === 'PU1.8',
  'rede mais próxima pelo pino');
ok(near.nets.filter(x => x.name === '+5V').length === 1,
  'rede não duplica');
near = T.nearest(board, 100, 50, 'bottom', 8);
ok(near.parts[0].name === 'PR1', 'no lado de baixo, PR1 é a mais perto');
eq(T.nearest(null, 0, 0, 'top'), { parts: [], nets: [] }, 'sem placa');

/* --- relatório --- */
const txt = T.report(board,
  [{ id: 'p1', x: 100, y: 50, side: 'top', temp: '87°C', note: 'cheiro' }],
  'placa.brd', '31/12/2026 07:00', 'termica.jpg');
ok(txt.includes('Placa: placa.brd') && txt.includes('Foto: termica.jpg'),
  'relatório identifica placa e foto');
ok(txt.includes('Ponto 1 (topo) — 87°C') && txt.includes('PU1 (RT8223)'),
  'relatório lista ponto e peça próxima');
ok(txt.includes('ponto dentro da peça'), 'relatório diz ponto dentro');
ok(T.report(board, [], 'x.brd').includes('Nenhum ponto'),
  'relatório vazio honesto');

console.log((fails ? 'FALHOU ' : 'OK ') + (n - fails) + '/' + n +
  ' verificações (thermal)');
process.exit(fails ? 1 : 0);
