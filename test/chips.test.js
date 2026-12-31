/* Testes do identificador de CI + retrabalho SMD/BGA (v25.27) */
'use strict';
const assert = require('assert');
const C = require('../js/chips.js');

let n = 0;
function ok(cond, msg) { assert.ok(cond, msg); n++; }

// identificar pelo código do corpo
let i = C.identify('RT8223MZQW');
ok(i && i.role === 'pwm-primario' && i.maker === 'Richtek', 'RT8223 = PWM primário Richtek');
ok(i.measure.some(m => /LDO/.test(m)) && /19 V/.test(i.supply), 'o que medir no PWM primário');
i = C.identify('PU1 TPS51125');
ok(i && i.role === 'pwm-primario' && i.code === 'TPS51125', 'TPS51125 dentro de texto');
ok(C.identify('BQ24780S').role === 'charger', 'BQ24780S = charger');
ok(C.identify('IT8586E').role === 'ec', 'IT8586 = EC');
ok(C.identify('KB9022Q').role === 'ec', 'KB9022 = EC ENE');
ok(C.identify('NCT6798D').role === 'superio', 'NCT6798 = SuperIO');
i = C.identify('AMS1117-3.3');
ok(i && i.role === 'ldo' && /3,3 V/.test(i.extra), 'AMS1117-3.3 saída decodificada');
ok(C.identify('AMS1117-5.0').extra.includes('5,0 V'), 'AMS1117-5.0');
ok(C.identify('AON6414').role === 'mosfet', 'AON6414 = MOSFET N provável');
ok(C.identify('ALC256').role === 'audio', 'ALC256 = codec de áudio');
ok(C.identify('RTL8111H').role === 'lan', 'RTL8111 = LAN');
ok(C.identify('TPS65982').role === 'usb-pd', 'TPS65982 = USB-C PD');
i = C.identify('24C256');
ok(i && i.role === 'eeprom' && /32768 bytes/.test(i.extra), '24C256 = 32 KB');
ok(C.decodeEeprom('24C02').bytes === 256, '24C02 = 256 bytes');
i = C.identify('W25Q64FV');
ok(i && i.role === 'flash-spi' && /F6/.test(i.extra), 'flash SPI aponta p/ janela BIOS');
ok(C.identify('XYZ1234') === null, 'código desconhecido não inventa');
ok(C.identify('') === null && C.identify(null) === null, 'vazio é null');
ok(C.identify('LM358').name.includes('operacional'), 'LM358 opamp');

// varredura da placa: código no valor + pistas de rede
const board = {
  parts: [
    { name: 'PU1', value: 'TPS51125', side: 'top' },
    { name: 'PU2', value: '', side: 'top' },
    { name: 'PR1', value: '10K', side: 'top' },
    { name: 'U6', value: 'W25Q64FV', side: 'top' }
  ],
  pins: [
    { part: 0, name: '1', net: 'VIN' }, { part: 0, name: '2', net: '+3V3ALW' },
    { part: 1, name: '1', net: 'ACDET' }, { part: 1, name: '2', net: 'ACOK' },
    { part: 1, name: '3', net: 'BATDRV' },
    { part: 2, name: '1', net: 'GND' }, { part: 2, name: '2', net: '+3V3' },
    { part: 3, name: '1', net: 'SPI_CS' }
  ]
};
const found = C.scanBoard(board);
ok(found.length === 3, 'varredura acha 3 (resistor fora)');
ok(found.some(f => f.name === 'PU1' && f.info.role === 'pwm-primario'), 'PU1 pelo código');
const pu2 = found.find(f => f.name === 'PU2');
ok(pu2 && !pu2.info && pu2.hints.some(h => /charger/.test(h)), 'PU2 charger pelas redes');
ok(C.scanBoard(null).length === 0 && C.scanBoard({}).length === 0, 'sem placa, sem achado');

// retrabalho: perfil por liga/tipo + esfera BGA
let p = C.reworkProfile('bga', 'sem-chumbo');
ok(p.melt === 217 && p.peak === 252, 'BGA sem chumbo pico 252');
p = C.reworkProfile('ci-pequeno', 'com-chumbo');
ok(p.melt === 183 && p.peak === 208, 'CI pequeno com chumbo pico 208');
p = C.reworkProfile('conector', 'baixa-fusao');
ok(p.melt === 138 && p.peak === 153, 'conector baixa fusão pico 153');
ok(C.reworkProfile('inventado', 'inventada').peak === 242, 'fallback seguro ci-pequeno/sem-chumbo');
ok(p.steps.length >= 8 && p.warnings.length >= 3, 'passos e avisos do retrabalho');
let b = C.ballForPitch(0.5);
ok(b && b.ball === 0.30, 'passo 0,50 → esfera 0,30');
b = C.ballForPitch('1,0');
ok(b && b.ball === 0.55, 'passo 1,0 (vírgula) → esfera 0,55');
ok(C.ballForPitch(0) === null && C.ballForPitch('x') === null, 'passo inválido é null');

// checklist + relatório
let checks = C.sanitizeChecks({ foto: true, inventado: true });
ok(checks.foto && !('inventado' in checks), 'checklist saneada');
ok(C.checklistProgress(checks).done === 1, 'progresso checklist');
const all = {}; C.CHECKLIST.forEach(x => { all[x.id] = true; });
ok(C.checklistProgress(all).ready, 'checklist completa = pronto');
const txt = C.report('placa.brd', found, C.identify('RT8223'),
  C.reworkProfile('bga', 'sem-chumbo'), C.ballForPitch(0.65), checks, '31/12/2026');
ok(txt.includes('RT8223') && txt.includes('PU1') && txt.includes('RETRABALHO') &&
   txt.includes('CHECKLIST') && txt.includes('esfera'), 'relatório TXT completo');

console.log('chips.test.js: ' + n + ' verificações OK');
