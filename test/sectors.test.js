/* Testes dos setores da placa (v25.18): classificação inferida por
 * redes/valor/posição, conflitos clássicos (carregador × bateria,
 * GPU × HDMI, EC × PCH) e o texto exportável. */
'use strict';
const assert = require('assert');
const S = require('../js/sectors.js');

let checks = 0;
function ok(cond, msg) { checks++; assert.ok(cond, msg); }
function eq(a, b, msg) { checks++; assert.strictEqual(a, b, msg); }

/* placa sintética: cada setor com âncora + passivos por perto */
function part(name, value, x, y, side) {
  return { name, value: value || '', side: side || 'top',
           p1: { x: x - 100, y: y - 100 }, p2: { x: x + 100, y: y + 100 } };
}
const parts = [], pins = [];
function add(p, nets) {
  const i = parts.length; parts.push(p);
  nets.forEach((net, k) => pins.push({
    part: i, name: String(k + 1), net,
    x: p.p1.x + 50 + k * 40, y: (p.p1.y + p.p2.y) / 2, side: p.side }));
  return i;
}
const idx = {};
idx.jack = add(part('PJ1', 'DC_JACK', 0, 0), ['DCIN', 'GND']);
idx.charger = add(part('PU1', 'BQ24780', 600, 0),
  ['DCIN', 'B+', 'ACOK', 'ACIN', 'SMB_BAT', 'GND']);
idx.bat = add(part('JBT1', 'BATTERY_CONN', 1200, 0),
  ['BAT+', 'SMB_BAT', 'BAT_PRES', 'GND']);
idx.primary = add(part('PU2', 'RT8223', 0, 1200),
  ['B+', '3VALW', '5VALW', 'VREG3', 'VREG5', 'EN_3V', 'GND']);
idx.pl3 = add(part('PL1', '', 500, 1200), ['3VALW', '+3V3']);
idx.cpu = add(part('U1', 'INTEL CORE I5', 3000, 3000),
  ['VCORE', 'VCC_GFXCORE', 'H_PROCHOT', 'DMI_RX', 'GND']);
idx.vcorePl = add(part('PL2', '', 3600, 3000), ['VCORE', 'PHASE1']);
idx.gpu = add(part('U2', 'NVIDIA N16P', 6000, 3000),
  ['NVVDD', 'FBVDDQ', 'GPU_EN', 'GND']);
idx.hdmi = add(part('JHDMI1', 'HDMI_CONN', 9000, 0),
  ['HDMI_TX0', 'TMDS_CLK', 'HPD', '+5V', 'GND']);
idx.dimm = add(part('JDIMM1', 'SODIMM DDR4', 3000, 6000),
  ['VDDQ', 'SPD', 'MA0', 'MDQ0', 'GND']);
idx.pch = add(part('U3', 'PCH HM170', 6000, 6000),
  ['PLTRST#', 'SLP_S3#', 'SLP_S5#', 'RSMRST#', 'RTCRST#', 'GND']);
idx.ec = add(part('U4', 'ITE IT8586', 0, 6000),
  ['EC_CLK', 'PWRBTN#', 'LID_SW', 'SUS_EN', '+3V3', 'GND']);
idx.bios = add(part('U5', 'W25Q128', 900, 6000),
  ['SPI_CS#', 'SPI_CLK', 'SPI_MOSI', '+3V3', 'GND']);
idx.audio = add(part('U6', 'ALC269', 9000, 6000),
  ['HDA_SYNC', 'SPK_L', 'MIC_IN', 'HPOUT_L', 'GND']);
idx.lan = add(part('U7', 'RTL8111', 9000, 3000),
  ['LAN_TX0', 'MDI0', 'PHY_RST#', 'GND']);
idx.usb = add(part('JUSB1', 'USB_CONN', 0, 9000),
  ['USB_DP1', 'USB_DN1', 'VBUS', 'GND']);
idx.fan = add(part('JFAN1', 'FAN_CONN', 3000, 9000),
  ['FAN_PWM', 'FAN_TACH', '+5V', 'GND']);
idx.kb = add(part('JKB1', 'KB_CONN', 6000, 9000),
  ['KSI0', 'KSO0', 'KSI1', 'KSO1', 'GND']);
idx.ssd = add(part('JSSD1', 'M2_SSD', 9000, 9000),
  ['NVME_TX0', 'SSD_EN', '+3V3', 'GND']);
idx.wifi = add(part('JWLAN1', 'WLAN', 1200, 9000),
  ['WLAN_CLK', 'W_DISABLE#', '+3V3', 'GND']);
/* passivo sem assinatura colado no VCORE: entra por posição */
idx.capNear = add(part('PC99', '10uF', 3850, 3150), ['GND', 'GND']);
/* passivo longe de tudo: fica sem setor */
idx.capFar = add(part('PC100', '10uF', 20000, 20000), ['GND', 'GND']);

const board = { parts, pins, outline: [
  { x: -500, y: -500 }, { x: 21000, y: -500 },
  { x: 21000, y: 21000 }, { x: -500, y: 21000 }] };
const a = S.analyze(board);
const sectorOf = i => a.byPart[i];

eq(sectorOf(idx.jack), 'entrada', 'jack é entrada');
eq(sectorOf(idx.charger), 'entrada', 'carregador BQ é entrada, não bateria');
eq(sectorOf(idx.bat), 'bateria', 'conector da bateria é bateria');
eq(sectorOf(idx.primary), 'primarias', 'RT8223 é primárias');
eq(sectorOf(idx.pl3), 'primarias', 'bobina 3VALW é primárias');
eq(sectorOf(idx.cpu), 'cpu', 'CPU pelo valor/VCORE');
eq(sectorOf(idx.vcorePl), 'cpu', 'bobina do VCORE é CPU/VCORE');
eq(sectorOf(idx.gpu), 'video', 'GPU dedicada é vídeo');
eq(sectorOf(idx.hdmi), 'hdmi' === 'hdmi' ? 'display' : '', 'HDMI é display, não GPU');
eq(sectorOf(idx.dimm), 'memoria', 'SODIMM é memória');
eq(sectorOf(idx.pch), 'pch', 'PCH pelos sinais de sequência');
eq(sectorOf(idx.ec), 'ec', 'ITE é EC, não PCH');
eq(sectorOf(idx.bios), 'bios', 'flash SPI é BIOS');
eq(sectorOf(idx.audio), 'audio', 'ALC é áudio');
eq(sectorOf(idx.lan), 'rede', 'RTL8111 é rede');
eq(sectorOf(idx.usb), 'usb', 'USB/VBUS');
eq(sectorOf(idx.fan), 'termico', 'ventilador/térmico');
eq(sectorOf(idx.kb), 'teclado', 'matriz KSI/KSO é teclado');
eq(sectorOf(idx.ssd), 'storage', 'NVMe é armazenamento');
eq(sectorOf(idx.wifi), 'wireless', 'WLAN é sem fio');
eq(sectorOf(idx.capNear), 'cpu', 'passivo colado no VCORE entra por posição');
eq(sectorOf(idx.capFar), undefined, 'passivo longe fica sem setor');
ok(a.coverage > 80 && a.coverage < 100, 'cobertura parcial honesta: ' + a.coverage);

const cpu = a.sectors.find(s => s.id === 'cpu');
ok(cpu.detected && cpu.count >= 3, 'setor CPU com peças');
ok(cpu.main.some(p => p.name === 'U1'), 'CPU nas peças principais');
ok(cpu.rails.some(r => r.name === 'VCORE'), 'VCORE nos rails do setor');
ok(cpu.signals.some(r => /PROCHOT/.test(r.name)), 'PROCHOT nos sinais');
ok(cpu.desc && cpu.symptom && cpu.measure, 'descrição/sintoma/onde medir');
ok(cpu.evidence.length > 0, 'evidências da inferência');
ok(cpu.centroid && cpu.centroid.x > 2500, 'centroide do setor');
eq(cpu.confidence, 'alta', 'confiança alta com âncora forte');

const prim = a.sectors.find(s => s.id === 'primarias');
ok(prim.rails.some(r => r.name === '3VALW'), '3VALW nos rails das primárias');
ok(!prim.rails.some(r => /EN/.test(r.name)), 'enable não vira rail');

ok(S.isPowerNet('+3V3') && S.isPowerNet('NVVDD') && !S.isPowerNet('EN_3V') &&
   !S.isPowerNet('GND'), 'classificação rail × sinal');
ok(S.isSignalNet('PLTRST#') && S.isSignalNet('FAN_PWM'), 'sinais de controle');

const txt = S.exportText(a, 'placa.brd', '30/12/2026');
ok(/Setores da placa \(inferidos\)/.test(txt), 'export marca inferido');
ok(/CPU \/ VCORE/.test(txt) && /Medir primeiro/.test(txt), 'export com setores');

const empty = S.analyze({ parts: [], pins: [], outline: [] });
eq(empty.detected.length, 0, 'placa vazia sem setores');
eq(empty.coverage, 0, 'cobertura zero sem peças');

console.log('sectors.test.js: ' + checks + ' verificações OK');
