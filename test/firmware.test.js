/* Testes da BIOS/firmware SPI: chip na placa, código, dump e checklist (v25.26) */
'use strict';
const assert = require('assert');
const F = require('../js/firmware.js');

let n = 0;
function ok(cond, msg) { assert.ok(cond, msg); n++; }

// decodificar código impresso no corpo
let c = F.decodeChip('W25Q64FV');
ok(c && c.maker === 'Winbond' && c.mbit === 64 && c.bytes === 8 * 1024 * 1024, 'W25Q64 = 8 MB');
ok(c.volts === 3.3 && /principal/.test(c.role), 'W25Q64 3,3V BIOS principal');
c = F.decodeChip('BIOS GD25LQ32 SOIC-8');
ok(c && c.maker === 'GigaDevice' && c.mbit === 32 && c.volts === 1.8, 'GD25LQ32 1,8V dentro de texto');
ok(c.warnings.some(w => /1,8 V/.test(w)), 'aviso de 1,8V');
c = F.decodeChip('W25Q128FW');
ok(c && c.volts === 1.8 && c.mbit === 128, 'Winbond sufixo FW = 1,8V');
c = F.decodeChip('MX25U6435F');
ok(c && c.volts === 1.8 && c.mbit === 64, 'MX25U 1,8V');
c = F.decodeChip('EN25Q16');
ok(c && c.bytes === 2 * 1024 * 1024 && /auxiliar|EC/.test(c.role), 'EN25Q16 flash menor');
ok(F.decodeChip('MX25L8006E').mbit === 8, 'MX25L8006E = 8 Mbit');
ok(F.decodeChip('W25Q80DV').mbit === 8, 'W25Q80 = 8 Mbit');
ok(F.decodeChip('SST25VF016B').mbit === 16, 'SST25VF016 = 16 Mbit');
ok(F.decodeChip('RT8223') === null, 'PWM não é flash');
ok(F.decodeChip('W25Q99') === null, 'capacidade inexistente não inventa');
ok(F.decodeChip('') === null && F.decodeChip(null) === null, 'vazio é null');
ok(F.fmtMB(8 * 1024 * 1024) === '8 MB' && F.fmtMB(512 * 1024) === '512 KB', 'fmtMB');

// pinagem SPI de 8 pinos
const pin = F.pinout8();
ok(pin.length === 8 && pin[0].name === 'CS#' && pin[3].name === 'GND' &&
   pin[7].name === 'VCC', 'pinagem SOIC-8 padrão');

// achar o chip na placa (código + redes SPI), sem falso positivo
function part(name, value) { return { name, value: value || '', side: 'top' }; }
function pinsFor(partIdx, nets) {
  return nets.map((net, i) => ({ part: partIdx, net, name: String(i + 1), x: i, y: 0 }));
}
const board = {
  parts: [part('U6', 'W25Q64FV'), part('U7', 'GD25LQ32'), part('PU1', 'RT8223'),
          part('U9', 'SOIC-8'), part('R1', '10k')],
  pins: [
    ...pinsFor(0, ['BIOS_CS#', 'SPI_MISO', 'SPI_WP#', 'GND', 'SPI_MOSI', 'SPI_CLK', 'SPI_HOLD#', '+3V3']),
    ...pinsFor(1, ['EC_CS#', 'EC_MISO', 'EC_WP#', 'GND', 'EC_MOSI', 'EC_CLK', 'EC_HOLD#', '+1V8']),
    ...pinsFor(2, ['VIN', 'GND', '3VALW', '5VALW']),
    ...pinsFor(3, ['A', 'B', 'C', 'GND', 'D', 'E', 'F', '+3V3']),
    ...pinsFor(4, ['+3V3', 'GND'])
  ]
};
// redes EC_* não casam papel SPI sozinhas; o código segura o U7
let chips = F.findChips(board);
ok(chips.length === 2, 'só os dois chips de firmware: ' + JSON.stringify(chips.map(x => x.name)));
ok(chips[0].name === 'U6' && chips[0].confidence === 'alta' &&
   chips[0].spiNets.length >= 5, 'U6 com redes SPI');
ok(chips[0].vccNets.includes('+3V3') && chips[0].gndPins.length === 1, 'VCC/GND do U6');
ok(chips[1].name === 'U7' && chips[1].chip.volts === 1.8, 'U7 1,8V pelo código');
ok(F.findChips(null).length === 0 && F.findChips({ parts: [], pins: [] }).length === 0, 'sem placa, sem chip');
// só redes SPI, sem código no valor, também acha
const board2 = { parts: [part('U12', '')], pins: pinsFor(0,
  ['SPI_CS#', 'SPI_MISO', 'GND', 'SPI_MOSI', 'SPI_CLK', '+3V3', 'X', 'Y']) };
chips = F.findChips(board2);
ok(chips.length === 1 && chips[0].chip === null && chips[0].confidence === 'alta',
   'acha só pelas redes SPI');

// analisar dump
const blank = new Uint8Array(8 * 1024 * 1024).fill(0xff);
let d = F.analyzeDump(blank);
ok(d.standardSize && d.mbit === 64 && /apagado/.test(d.verdict), 'dump apagado 8 MB');
const dump = new Uint8Array(8 * 1024 * 1024);
for (let i = 0; i < dump.length; i++) dump[i] = (i * 37 + 11) & 0xff;
dump[0x10] = 0x5a; dump[0x11] = 0xa5; dump[0x12] = 0xf0; dump[0x13] = 0x0f;
const fvh = '_FVH'; for (let i = 0; i < 4; i++) dump[0x1000 + i] = fvh.charCodeAt(i);
const ami = 'AMIBIOS'; for (let i = 0; i < ami.length; i++) dump[0x2000 + i] = ami.charCodeAt(i);
d = F.analyzeDump(dump);
ok(d.intelDescriptor && d.uefiVolumes >= 1 && d.markers.includes('AMIBIOS'), 'descritor + UEFI + marcador');
ok(/completo/.test(d.verdict) && d.entropy > 7, 'veredito dump completo, entropia alta');
const region = new Uint8Array(6 * 1024 * 1024).fill(0x5a);
d = F.analyzeDump(region);
ok(!d.standardSize && /fora do padrão/.test(d.verdict), 'região 6 MB fora do padrão');
ok(F.analyzeDump(new Uint8Array(0)) === null && F.analyzeDump(null) === null, 'dump vazio null');
const zeroed = F.analyzeDump(new Uint8Array(1024 * 1024));
ok(/zerado/.test(zeroed.verdict), 'dump zerado');

// dump × chip
const chip64 = F.decodeChip('W25Q64FV');
ok(F.compareDumpChip(F.analyzeDump(dump), chip64).ok, 'tamanho exato casa');
ok(!F.compareDumpChip(F.analyzeDump(region), chip64).ok, 'menor não casa');
ok(/MAIOR/.test(F.compareDumpChip(F.analyzeDump(new Uint8Array(16 * 1024 * 1024)), chip64).label),
   'maior não cabe');
ok(F.compareDumpChip(null, chip64) === null, 'sem dump, sem comparação');

// checklist + relatório
let checks = F.sanitizeChecks({ backup: true, inventado: true });
ok(checks.backup && !checks.volts && !('inventado' in checks), 'checklist saneada');
let prog = F.checklistProgress(checks);
ok(prog.done === 1 && prog.total === F.CHECKLIST.length && !prog.ready, 'progresso checklist');
const all = {}; F.CHECKLIST.forEach(x => { all[x.id] = true; });
ok(F.checklistProgress(all).ready, 'checklist completa = pronto');
const txt = F.report('placa.brd', F.findChips(board), chip64,
  F.analyzeDump(dump), 'backup.bin', checks, '31/12/2026');
ok(txt.includes('U6') && txt.includes('W25Q64FV') && txt.includes('CHECKLIST') &&
   txt.includes('backup.bin'), 'relatório TXT completo');

console.log('firmware.test.js: ' + n + ' verificações OK');
