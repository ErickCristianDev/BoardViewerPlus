/* Testes da geometria da vista (v25): rotação livre, flip, espelho. */
'use strict';
const assert = require('assert');
const V = require('../js/view.js');

const B = { minX: 0, maxX: 10000, minY: 0, maxY: 8000 };
const near = (a, b, eps) => Math.abs(a - b) < (eps || 1e-6);

// normalização 0–360
assert.strictEqual(V.normalizeAngle(0), 0);
assert.strictEqual(V.normalizeAngle(360), 0);
assert.strictEqual(V.normalizeAngle(450), 90);
assert.strictEqual(V.normalizeAngle(-90), 270);
assert.strictEqual(V.normalizeAngle(37.26), 37.3);
assert.strictEqual(V.normalizeAngle('abc'), 0);

// ângulos retos = transformação antiga (sem regressão)
let o = V.orient({ x: 10000, y: 4000 }, B, 'top', 90, false);
assert.ok(near(o.x, 5000) && near(o.y, 9000), '90°: ' + JSON.stringify(o));
o = V.orient({ x: 0, y: 0 }, B, 'bottom', 0, false);
assert.ok(near(o.x, 10000) && near(o.y, 0), 'flip baixo espelha x');
o = V.orient({ x: 0, y: 4000 }, B, 'top', 0, true);
assert.ok(near(o.x, 10000), 'espelho manual');

// ida e volta exata em ângulo livre, com flip e espelho combinados
[0, 37, 90, 123.4, 180, 270, 359.9].forEach(function (ang) {
  ['top', 'bottom'].forEach(function (side) {
    [false, true].forEach(function (mirror) {
      const p = { x: 1234, y: 6789 };
      const back = V.unorient(V.orient(p, B, side, ang, mirror), B, side, ang, mirror);
      assert.ok(near(back.x, p.x, 1e-6) && near(back.y, p.y, 1e-6),
        ang + '° ' + side + ' mirror=' + mirror + ' -> ' + JSON.stringify(back));
    });
  });
});

// rotação preserva distância ao centro (medição não muda com o ângulo)
const c = { x: 5000, y: 4000 }, p1 = { x: 1000, y: 1000 }, p2 = { x: 9000, y: 7000 };
const d0 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
[37, 200].forEach(function (ang) {
  const a = V.orient(p1, B, 'bottom', ang, true), b = V.orient(p2, B, 'bottom', ang, true);
  assert.ok(near(Math.hypot(b.x - a.x, b.y - a.y), d0, 1e-6), 'distância em ' + ang + '°');
  assert.ok(near(Math.hypot(a.x - c.x, a.y - c.y), Math.hypot(p1.x - c.x, p1.y - c.y), 1e-6));
});

// caixa do componente + clique em qualquer ângulo
const part = { p1: { x: 2000, y: 3000 }, p2: { x: 1000, y: 2000 } };
const box = V.partBox(part);
assert.deepStrictEqual(box, { x1: 1000, x2: 2000, y1: 2000, y2: 3000 });
assert.strictEqual(V.boxCorners(box).length, 4);
assert.ok(V.pointInBox({ x: 1500, y: 2500 }, box, 0));
assert.ok(!V.pointInBox({ x: 2500, y: 2500 }, box, 0));
assert.ok(V.pointInBox({ x: 2050, y: 2500 }, box, 100));
assert.strictEqual(V.partBox({}), null);
assert.deepStrictEqual(V.partBox({ _bbox: { x1: 1, x2: 2, y1: 3, y2: 4 } }),
  { x1: 1, x2: 2, y1: 3, y2: 4 });

// arrastar p/ girar: mover o mouse no sentido horário da tela gira a
// placa no sentido horário (delta negativo no mundo y-p/-cima)
assert.ok(near(V.dragAngleDelta(0, 0, 10, 0, 0, 10), -90));
assert.ok(near(V.dragAngleDelta(0, 0, 0, 10, 10, 0), 90));
assert.ok(near(V.dragAngleDelta(0, 0, 10, 0, -10, 0), 180) ||
          near(V.dragAngleDelta(0, 0, 10, 0, -10, 0), -180));

// nome do componente (v26): eixo comprido manda — o caso da foto do
// Erick (corpo estreito e comprido, ~16×80px) tem que mostrar o nome
let lay = V.labelLayout('R123', 16, 80, false);
assert.ok(lay && lay.vertical && !lay.beside && lay.fontSize >= 9,
  'vertical estreito: ' + JSON.stringify(lay));
lay = V.labelLayout('C45', 80, 16, false);
assert.ok(lay && !lay.vertical && !lay.beside && lay.fontSize >= 9,
  'horizontal estreito: ' + JSON.stringify(lay));
lay = V.labelLayout('PU7', 90, 60, false);
assert.ok(lay && !lay.beside && lay.fontSize >= 9 && lay.fontSize <= 17, 'CI largo');
// corpo fino demais p/ fonte legível dentro -> nome ao lado
lay = V.labelLayout('R9', 70, 9, false);
assert.ok(lay && lay.beside && lay.fontSize >= 9.5, 'fino vai p/ lado: ' + JSON.stringify(lay));
// afastado demais: sem nome (não poluir), mas selecionado sempre aparece
assert.strictEqual(V.labelLayout('R123', 8, 24, false), null);
assert.strictEqual(V.labelLayout('R123', 20, 12, false), null);
lay = V.labelLayout('R123', 8, 24, true);
assert.ok(lay && lay.fontSize >= 13, 'selecionado sempre: ' + JSON.stringify(lay));
// nome comprido em corpo curto não cabe legível -> some
assert.strictEqual(V.labelLayout('CONN123456', 34, 30, false), null);
assert.strictEqual(V.labelLayout('', 80, 80, false), null);

// desenho realista (v25.04): estilo pelo prefixo + nº de pinos
assert.strictEqual(V.componentKind({ name: 'R8625' }, 2), 'resistor');
assert.strictEqual(V.componentKind({ name: 'C8740' }, 2), 'capacitor');
assert.strictEqual(V.componentKind({ name: 'PC12' }, 2), 'capacitor');
assert.strictEqual(V.componentKind({ name: 'D7' }, 2), 'diode');
assert.strictEqual(V.componentKind({ name: 'LED1' }, 2), 'led');
assert.strictEqual(V.componentKind({ name: 'PL3' }, 2), 'inductor');
assert.strictEqual(V.componentKind({ name: 'PU4' }, 8), 'ic');
assert.strictEqual(V.componentKind({ name: 'U1' }, 36), 'ic');
assert.strictEqual(V.componentKind({ name: 'PQ9' }, 3), 'mosfet');
assert.strictEqual(V.componentKind({ name: 'CN2' }, 12), 'connector');
assert.strictEqual(V.componentKind({ name: 'JDC1' }, 3), 'connector');
assert.strictEqual(V.componentKind({ name: 'Y1' }, 2), 'crystal');
assert.strictEqual(V.componentKind({ name: 'X1' }, 4), 'crystal');
assert.strictEqual(V.componentKind({ name: 'PF1' }, 2), 'fuse');
assert.strictEqual(V.componentKind({ name: 'ZZ9' }, 2), 'generic2');
assert.strictEqual(V.componentKind({ name: 'ZZ9' }, 8), 'ic');
// polaridade só com pista no arquivo, nunca inventada p/ cerâmico comum
assert.ok(V.isPolarizedCap({ name: 'EC4' }));
assert.ok(V.isPolarizedCap({ name: 'PC12' }));
assert.ok(V.isPolarizedCap({ name: 'C9', value: '10uF tantalum' }));
assert.ok(!V.isPolarizedCap({ name: 'C8740', value: '10uF' }));
assert.ok(!V.isPolarizedCap({ name: 'R1', value: 'tantalum' }));
// LOD: longe simplifica, perto detalha; placa gigante segura o detalhe
assert.strictEqual(V.componentDetail(12, 6, 100), 0);
assert.strictEqual(V.componentDetail(24, 12, 100), 1);
assert.strictEqual(V.componentDetail(190, 75, 100), 2);
assert.strictEqual(V.componentDetail(44, 20, 12000), 1);
assert.strictEqual(V.componentDetail(80, 36, 12000), 2);
// nome confinado ao centro livre entre os terminais (foto do Erick:
// caixa ~190×75, centro livre ~88px) — não nasce atrás dos pinos
lay = V.labelLayout('R8625', 190, 75, true, 88);
assert.ok(lay && !lay.beside && lay.fontSize <= 28 && lay.fontSize >= 20,
  'selecionado confinado: ' + JSON.stringify(lay));
lay = V.labelLayout('C8740', 190, 75, false, 88);
assert.ok(lay && !lay.beside && lay.fontSize <= 17, 'capacitor: ' + JSON.stringify(lay));

// estilo das peças (v25.08): clássico × realista separados
assert.strictEqual(V.sanitizePartStyle('classic'), 'classic');
assert.strictEqual(V.sanitizePartStyle('realistic'), 'realistic');
assert.strictEqual(V.sanitizePartStyle('banana'), 'realistic');
assert.strictEqual(V.sanitizePartStyle(undefined), 'realistic');
// clássico: nome cinza GRANDE no corpo inteiro (foto do Erick,
// R8625 ~190×75), bem maior que o confinado do realista
const layClassic = V.labelLayout('R8625', 190, 75, false, 88, 'classic');
const layReal = V.labelLayout('R8625', 190, 75, false, 88, 'realistic');
assert.ok(layClassic && !layClassic.beside && layClassic.fontSize >= 34,
  'clássico grande: ' + JSON.stringify(layClassic));
assert.ok(layClassic.fontSize > layReal.fontSize * 1.8,
  'clássico >> realista confinado');
lay = V.labelLayout('R8625', 190, 75, true, 88, 'classic');
assert.ok(lay && lay.fontSize >= 40, 'clássico selecionado: ' + JSON.stringify(lay));
// clássico em corpo estreito/comprido gira junto e continua legível;
// afastado some, selecionado sempre aparece (igual ao realista)
lay = V.labelLayout('R123', 16, 80, false, null, 'classic');
assert.ok(lay && lay.vertical && lay.fontSize >= 9, 'clássico vertical');
assert.strictEqual(V.labelLayout('R123', 8, 24, false, null, 'classic'), null);
lay = V.labelLayout('R123', 8, 24, true, null, 'classic');
assert.ok(lay && lay.fontSize >= 13, 'clássico selecionado longe');
// sem style = realista (compatível com chamadas antigas)
assert.deepStrictEqual(V.labelLayout('R8625', 190, 75, false, 88), layReal);

// variedade realista (v25.22): MOSFET, eletrolítico redondo, tântalo,
// shunt, MOV — inferência de desenho, sem inventar dado elétrico
assert.strictEqual(V.componentKind({ name: 'PQ1' }, 8), 'mosfet');
assert.strictEqual(V.componentKind({ name: 'Q7' }, 8), 'mosfet');
assert.strictEqual(V.componentKind({ name: 'Q7', value: 'AON6414 MOSFET' }, 3), 'mosfet');
assert.strictEqual(V.componentKind({ name: 'Q2' }, 3), 'transistor');
assert.strictEqual(V.componentKind({ name: 'EC1', value: '470uF/25V' }, 2), 'electrolytic');
assert.strictEqual(V.componentKind({ name: 'C9', value: '100uF eletrolítico' }, 2), 'electrolytic');
assert.strictEqual(V.componentKind({ name: 'TC3' }, 2), 'tantalum');
assert.strictEqual(V.componentKind({ name: 'C9', value: '47uF tantalum' }, 2), 'tantalum');
assert.strictEqual(V.componentKind({ name: 'C8740', value: '10uF' }, 2), 'capacitor');
assert.strictEqual(V.componentKind({ name: 'PC12' }, 2), 'capacitor');
assert.strictEqual(V.componentKind({ name: 'PR1', value: '5mR' }, 2), 'shunt');
assert.strictEqual(V.componentKind({ name: 'R99', value: 'R005' }, 2), 'shunt');
assert.strictEqual(V.componentKind({ name: 'PR2', value: '10k' }, 2), 'resistor');
assert.strictEqual(V.componentKind({ name: 'R1', value: '0R' }, 2), 'resistor');
assert.strictEqual(V.componentKind({ name: 'MOV1' }, 2), 'mov');
assert.ok(V.isPolarizedCap({ name: 'EC1' }));
assert.ok(V.isPolarizedCap({ name: 'TC3' }));
assert.ok(!V.isShuntValue({ name: 'R1', value: '10k' }));
assert.ok(V.isShuntValue({ name: 'PR1', value: '10mΩ' }));
// encapsulamento do MOSFET: pista do arquivo manda, depois pinos/forma
assert.strictEqual(V.mosfetPackage({ name: 'PQ1', value: 'SO-8' }, 8, 1.3), 'so8');
assert.strictEqual(V.mosfetPackage({ name: 'PQ1', package: 'DFN5x6' }, 8, 1.2), 'powerpak');
assert.strictEqual(V.mosfetPackage({ name: 'PQ2', value: 'TO-220' }, 3, 1.5), 'to220');
assert.strictEqual(V.mosfetPackage({ name: 'PQ2' }, 8, 1.3), 'so8');
assert.strictEqual(V.mosfetPackage({ name: 'PQ2' }, 9, 1.2), 'powerpak');
assert.strictEqual(V.mosfetPackage({ name: 'PQ2' }, 3, 1.5), 'dpak');
assert.strictEqual(V.mosfetPackage({ name: 'PQ2' }, 3, 1.0), 'sot23');
// papel do pino só com pista no arquivo
assert.strictEqual(V.mosfetPinRole({ name: 'G', net: 'X' }), 'G');
assert.strictEqual(V.mosfetPinRole({ name: '4', net: 'UGATE' }), 'G');
assert.strictEqual(V.mosfetPinRole({ name: '5', net: 'PHASE' }), 'D/S');
assert.strictEqual(V.mosfetPinRole({ name: '1', net: 'GND' }), null);
assert.strictEqual(V.mosfetPinRole({ name: '2', net: '+5V' }), null);
// indutor: toroidal quadrado/pinos juntos, moldado comprido, bead FB
assert.strictEqual(V.inductorStyle({ name: 'PL2' }, 1.0, 0.37), 'toroidal');
assert.strictEqual(V.inductorStyle({ name: 'PL3' }, 1.8, 0.8), 'molded');
assert.strictEqual(V.inductorStyle({ name: 'FB1' }, 1.0, 0.4), 'bead');

console.log('view.test.js: OK');
