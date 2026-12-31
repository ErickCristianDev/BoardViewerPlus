/* BoardViewer Plus — BIOS / firmware SPI (v25.26)
 * Lógica pura, sem DOM: roda no navegador (window.BoardFirmware) e no Node.
 * O serviço de BIOS é diário na bancada e o erro clássico é caro:
 * gravar arquivo de tamanho errado, chip de 1,8 V no gravador em 3,3 V,
 * ou apagar sem backup. Este módulo junta as quatro conferências:
 *  1) ACHAR o(s) chip(s) de firmware nesta placa — pelo código no valor
 *     (W25Q64, GD25LQ32…), pelas redes SPI (CS/CLK/MOSI/MISO/WP/HOLD)
 *     e pelo nome das redes (BIOS/FLASH/SPI), com o motivo de cada um;
 *  2) DECODIFICAR o código impresso no corpo: fabricante, capacidade
 *     (Mbit → MB do arquivo), tensão provável (3,3 V × 1,8 V) e papel
 *     provável (BIOS principal × flash menor de EC/auxiliar);
 *  3) ANALISAR o dump (.bin/.rom) localmente, sem enviar p/ lugar
 *     nenhum: tamanho × capacidade do chip, chip apagado (FF) ou
 *     zerado, assinatura do descritor Intel, volumes UEFI (_FVH),
 *     marcadores de fabricante, entropia e cauda apagada;
 *  4) CHECKLIST antes de regravar (backup, ID, tensão, tamanho,
 *     DMI/serial, ME) + relatório em TXT p/ guardar junto do serviço.
 * Honestidade: tensão/papel são INFERÊNCIA pelo código e pelas redes —
 * conferir o datasheet e medir o VCC do chip antes de gravar. O app
 * não grava chip nenhum e não baixa BIOS de lugar nenhum. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardFirmware = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function upper(s) { return String(s == null ? '' : s).trim().toUpperCase(); }
  function compact(s) { return upper(s).replace(/[^A-Z0-9]/g, ''); }

  /* ---------- decodificar o código do chip ---------- */
  /* Famílias SPI NOR comuns em notebook/desktop. `cap` = posição dos
   * dígitos de capacidade em Mbit. `v18` = família de 1,8 V conhecida;
   * sem marca, o provável é 3,3 V — sempre rotulado como provável. */
  var FAMILIES = [
    { re: /^W25Q(\d+)/, maker: 'Winbond', series: 'W25Q' },
    { re: /^W25X(\d+)/, maker: 'Winbond', series: 'W25X' },
    { re: /^GD25LQ(\d+)/, maker: 'GigaDevice', series: 'GD25LQ', v18: true },
    { re: /^GD25Q(\d+)/, maker: 'GigaDevice', series: 'GD25Q' },
    { re: /^GD25B(\d+)/, maker: 'GigaDevice', series: 'GD25B' },
    { re: /^MX25U(\d+)/, maker: 'Macronix', series: 'MX25U', v18: true },
    { re: /^MX25L(\d+)/, maker: 'Macronix', series: 'MX25L' },
    { re: /^MX25V(\d+)/, maker: 'Macronix', series: 'MX25V', wide: true },
    { re: /^EN25Q(\d+)/, maker: 'ESMT', series: 'EN25Q' },
    { re: /^EN25F(\d+)/, maker: 'ESMT', series: 'EN25F' },
    { re: /^EN25S(\d+)/, maker: 'ESMT', series: 'EN25S' },
    { re: /^IS25LP(\d+)/, maker: 'ISSI', series: 'IS25LP' },
    { re: /^IS25WP(\d+)/, maker: 'ISSI', series: 'IS25WP', v18: true },
    { re: /^IS25LQ(\d+)/, maker: 'ISSI', series: 'IS25LQ' },
    { re: /^MT25Q(\d+)/, maker: 'Micron', series: 'MT25Q' },
    { re: /^N25Q(\d+)/, maker: 'Micron', series: 'N25Q' },
    { re: /^M25P(\d+)/, maker: 'Micron/ST', series: 'M25P' },
    { re: /^SST25VF(\d+)/, maker: 'SST/Microchip', series: 'SST25VF' },
    { re: /^A25L(\d+)/, maker: 'AMIC', series: 'A25L' },
    { re: /^XM25QH(\d+)/, maker: 'XMC', series: 'XM25QH' },
    { re: /^XM25QU(\d+)/, maker: 'XMC', series: 'XM25QU', v18: true },
    { re: /^P25Q(\d+)/, maker: 'Puya', series: 'P25Q' },
    { re: /^S25FL(\d+)/, maker: 'Cypress/Infineon', series: 'S25FL' },
    { re: /^BY25Q(\d+)/, maker: 'Boya', series: 'BY25Q' },
    { re: /^F25L(\d+)/, maker: 'ESMT', series: 'F25L' }
  ];
  /* Capacidades reais de flash SPI (Mbit). Fora da lista, o número
   * lido provavelmente não é capacidade (código lido errado). */
  var CAPACITIES_MBIT = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];

  function fmtMB(bytes) {
    if (bytes == null || !isFinite(bytes)) return '?';
    var mb = bytes / (1024 * 1024);
    if (mb >= 1) return (Math.round(mb * 100) / 100).toString().replace('.', ',') + ' MB';
    return Math.round(bytes / 1024) + ' KB';
  }

  /* decodeChip('W25Q64FV') -> {code, maker, series, mbit:64, bytes,
   * mb:'8 MB', volts:3.3, voltsLabel, role, warnings:[]} ou null.
   * Aceita texto maior ("BIOS W25Q64FV SOIC-8") e procura o código. */
  function decodeChip(text) {
    var raw = upper(text);
    if (!raw) return null;
    var tokens = raw.split(/[^A-Z0-9]+/).filter(Boolean);
    tokens.push(compact(raw));
    for (var t = 0; t < tokens.length; t++) {
      for (var i = 0; i < FAMILIES.length; i++) {
        var fam = FAMILIES[i], m = fam.re.exec(tokens[t]);
        if (!m) continue;
        /* Capacidade em Mbit: nem sempre é o número inteiro —
         * MX25U6435F = 64 Mbit + tipo 35, MX25L8006E = 8 Mbit,
         * W25Q80 = 8 Mbit, SST25VF016 = 16 Mbit. Tenta o número
         * todo; se não é capacidade real, encurta com critério
         * (nunca chuta a partir de número curto qualquer). */
        var digits = m[1], mbit = parseInt(digits, 10);
        if (CAPACITIES_MBIT.indexOf(mbit) < 0) {
          mbit = null;
          if (digits.length >= 4) {
            for (var L = digits.length - 1; L >= 1 && mbit == null; L--) {
              var cand = parseInt(digits.slice(0, L), 10);
              if (CAPACITIES_MBIT.indexOf(cand) >= 0) mbit = cand;
            }
          } else if (digits.length === 2 && digits[1] === '0') {
            var c1 = parseInt(digits[0], 10);
            if (CAPACITIES_MBIT.indexOf(c1) >= 0) mbit = c1;
          }
          if (mbit == null) continue;
        }
        var code = tokens[t];
        var v18 = !!fam.v18;
        // Winbond 1,8 V: sufixo EW/FW depois da capacidade (W25Q64FW)
        if (!v18 && /^W25[QX]\d+(EW|FW)/.test(code)) v18 = true;
        var bytes = mbit * 1024 * 1024 / 8;
        var warnings = [];
        if (v18) warnings.push('Chip de 1,8 V: gravador/pinça em 3,3 V pode ' +
          'queimar o chip ou corromper a gravação — use adaptador de 1,8 V.');
        else if (fam.wide) warnings.push('Família de faixa larga de tensão: ' +
          'meça o VCC no pino 8 antes de escolher a tensão do gravador.');
        else warnings.push('Tensão provável de 3,3 V pelo código — meça o ' +
          'VCC no pino 8 e confira o datasheet antes de gravar.');
        return {
          code: code, maker: fam.maker, series: fam.series,
          mbit: mbit, bytes: bytes, mb: fmtMB(bytes),
          volts: v18 ? 1.8 : 3.3,
          voltsLabel: v18 ? '1,8 V (família de baixa tensão)'
            : fam.wide ? 'faixa larga (medir o VCC)'
            : '3,3 V provável',
          role: mbit >= 32 ? 'BIOS principal (provável)'
            : mbit >= 8 ? 'BIOS ou firmware auxiliar (conferir as redes)'
            : 'flash menor — provável EC/auxiliar',
          warnings: warnings
        };
      }
    }
    return null;
  }

  /* Pinagem SPI padrão de 8 pinos (SOIC-8 / WSON-8 / SOP-8): é o
   * padrão JEDEC que as famílias acima seguem. 16 pinos varia por
   * fabricante — não chutamos. */
  var PINOUT8 = [
    { pin: 1, name: 'CS#', desc: 'Chip select (ativo em 0). Em repouso fica no VCC pelo pull-up; pulsa p/ baixo quando a BIOS é lida.' },
    { pin: 2, name: 'DO / MISO', desc: 'Dados do chip p/ o controlador. Sem atividade aqui na partida = BIOS não está sendo lida.' },
    { pin: 3, name: 'WP#', desc: 'Write-protect (ativo em 0). Preso em 0 V pode impedir gravação no circuito.' },
    { pin: 4, name: 'GND', desc: 'Terra. Confira continuidade até um GND conhecido antes de confiar nas medições.' },
    { pin: 5, name: 'DI / MOSI', desc: 'Dados do controlador p/ o chip (comandos e endereço).' },
    { pin: 6, name: 'CLK', desc: 'Clock SPI. Oscila em rajadas na partida; parado = controlador não pediu a BIOS.' },
    { pin: 7, name: 'HOLD# / RESET#', desc: 'Pausa/reset (ativo em 0). Deve ficar alto; preso em 0 V o chip não responde.' },
    { pin: 8, name: 'VCC', desc: 'Alimentação do chip: meça aqui p/ saber se é 3,3 V ou 1,8 V antes de gravar.' }
  ];
  function pinout8() { return PINOUT8.slice(); }

  /* ---------- achar o chip nesta placa ---------- */
  var SPI_ROLES = [
    { id: 'cs', label: 'CS#', re: /(^|_)(CS|CE|SS)(#|_|$)|BIOSCS|SPICS|FLASHCS|ROMCS/ },
    { id: 'clk', label: 'CLK', re: /(SPI|BIOS|FLASH|ROM).*(CLK|SCK|CK)|(CLK|SCK).*(SPI|BIOS|FLASH|ROM)/ },
    { id: 'mosi', label: 'MOSI/DI', re: /MOSI|(SPI|BIOS|FLASH|ROM).*(_DI|DI$|_SI|SI$)/ },
    { id: 'miso', label: 'MISO/DO', re: /MISO|(SPI|BIOS|FLASH|ROM).*(_DO|DO$|_SO|SO$)/ },
    { id: 'wp', label: 'WP#', re: /(^|_)(WP|WPN)(#|_|$)|BIOSWP|SPIWP/ },
    { id: 'hold', label: 'HOLD#', re: /HOLD/ }
  ];
  function spiRoleOf(net) {
    var u = upper(net);
    for (var i = 0; i < SPI_ROLES.length; i++)
      if (SPI_ROLES[i].re.test(u)) return SPI_ROLES[i];
    return null;
  }

  /* findChips(board) -> [{index, name, value, side, pinCount, score,
   * reasons:[], chip:decodeChip|null, spiNets:[{pin,net,role}],
   * vccNets:[], gndPins:[]}] do mais provável p/ o menos.
   * Só entra quem tem evidência de verdade (código de flash, redes
   * SPI ou BIOS/FLASH no valor) — CI comum de 8 pinos não entra. */
  function findChips(board) {
    if (!board || !board.parts) return [];
    var pinsByPart = {};
    (board.pins || []).forEach(function (pin, i) {
      if (pin.part == null || pin.part < 0) return;
      (pinsByPart[pin.part] = pinsByPart[pin.part] || []).push(i);
    });
    var out = [];
    board.parts.forEach(function (part, idx) {
      var pinIdx = pinsByPart[idx] || [];
      var text = [part.name, part.value, part.pkg, part.package,
                  part.footprint].filter(Boolean).join(' ');
      var chip = decodeChip(text);
      var spiNets = [], roles = {}, vccNets = [], gndPins = [];
      pinIdx.forEach(function (pi) {
        var pin = board.pins[pi], net = pin.net || '';
        var role = spiRoleOf(net);
        if (role) {
          spiNets.push({ pin: pin.name || '', net: net, role: role.label });
          roles[role.id] = true;
        }
        var u = upper(net);
        if (/^(GND|AGND|DGND|PGND|VSS)$/.test(u)) gndPins.push(pin.name || '');
        else if (/3V3|3\.3|\+3V|VCC3|1V8|1\.8|\+1V|VCC1/.test(u) &&
                 vccNets.indexOf(net) < 0) vccNets.push(net);
      });
      var roleCount = Object.keys(roles).length;
      var biosText = /\b(BIOS|FLASH|SPI|ROM|FIRMWARE|UEFI)\b/.test(upper(text));
      var score = 0, reasons = [];
      if (chip) {
        score += 60;
        reasons.push('código ' + chip.code + ' no arquivo (' + chip.maker +
          ', ' + chip.mbit + ' Mbit = ' + chip.mb + ', ' + chip.voltsLabel + ')');
      }
      if (roleCount) {
        score += roleCount * 12;
        reasons.push(roleCount + ' rede(s) SPI: ' +
          spiNets.map(function (s) { return s.role + '=' + s.net; }).join(', '));
      }
      if (biosText && !chip) { score += 25; reasons.push('valor menciona BIOS/FLASH/SPI/ROM'); }
      if (pinIdx.length === 8 || pinIdx.length === 16) {
        score += 8; reasons.push(pinIdx.length + ' pinos (pacote típico de flash)');
      }
      if (vccNets.length && (chip || roleCount >= 2)) {
        reasons.push('alimentação nas redes: ' + vccNets.join(', '));
      }
      if (score < 30) return;
      out.push({
        index: idx, name: part.name, value: part.value || '',
        side: part.side || '', pinCount: pinIdx.length,
        score: score, reasons: reasons, chip: chip,
        spiNets: spiNets, vccNets: vccNets, gndPins: gndPins,
        confidence: chip || roleCount >= 3 ? 'alta'
          : roleCount >= 2 ? 'média' : 'baixa'
      });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out;
  }

  /* ---------- analisar o dump (.bin/.rom) ---------- */
  var STANDARD_BYTES = CAPACITIES_MBIT.map(function (m) { return m * 1024 * 1024 / 8; });
  var MARKERS = ['_FVH', 'AMIBIOS', 'INSYDE', 'PHOENIX', 'UEFI', 'ME FW',
                 'INTEL(R)', 'DELL', 'LENOVO', 'ASUSTEK', 'GIGABYTE', 'MSI'];

  function analyzeDump(bytes) {
    if (!bytes || !bytes.length) return null;
    var n = bytes.length;
    var ff = 0, zero = 0, counts = new Array(256).fill(0);
    var lastUsed = -1;
    for (var i = 0; i < n; i++) {
      var b = bytes[i] & 0xff;
      counts[b]++;
      if (b === 0xff) ff++; else lastUsed = i;
      if (b === 0x00) zero++;
    }
    var entropy = 0;
    counts.forEach(function (c) {
      if (!c) return;
      var p = c / n;
      entropy -= p * Math.log2(p);
    });
    // assinatura do descritor Intel: 5A A5 F0 0F no offset 0x10
    var intelDescriptor = n > 0x14 && bytes[0x10] === 0x5a &&
      bytes[0x11] === 0xa5 && bytes[0x12] === 0xf0 && bytes[0x13] === 0x0f;
    // marcadores ASCII (varredura limitada: dumps grandes, amostra o todo
    // em passo p/ não travar — marcador pode escapar, é só pista)
    var found = {}, fvh = 0;
    var step = n > 8 * 1024 * 1024 ? 2 : 1;
    for (var j = 0; j + 4 <= n; j += step) {
      if (bytes[j] === 0x5f && bytes[j + 1] === 0x46 &&
          bytes[j + 2] === 0x56 && bytes[j + 3] === 0x48) { fvh++; found._FVH = true; }
    }
    MARKERS.forEach(function (mk) {
      if (mk === '_FVH') return;
      var pat = mk.split('').map(function (c) { return c.charCodeAt(0); });
      outer: for (var k = 0; k + pat.length <= n; k++) {
        for (var q = 0; q < pat.length; q++) {
          var bb = bytes[k + q] & 0xff;
          if (bb >= 0x61 && bb <= 0x7a) bb -= 0x20; // a-z -> A-Z
          if (bb !== pat[q]) continue outer;
        }
        found[mk] = true; break;
      }
    });
    var standard = STANDARD_BYTES.indexOf(n) >= 0;
    var ffPct = ff / n * 100, zeroPct = zero / n * 100;
    var verdict, warnings = [];
    if (ffPct > 99.5) {
      verdict = 'chip apagado / arquivo vazio';
      warnings.push('Quase tudo FF: ou o chip está apagado, ou a leitura ' +
        'não pegou o chip (pinça mal encaixada, tensão errada, WP#/HOLD# presos).');
    } else if (zeroPct > 99.5) {
      verdict = 'arquivo zerado';
      warnings.push('Quase tudo 00: leitura inválida ou arquivo corrompido — não grave isto.');
    } else if (!standard) {
      verdict = 'tamanho fora do padrão de chip';
      warnings.push('O tamanho não é a capacidade cheia de um chip SPI comum: ' +
        'pode ser só a região da BIOS (sem descritor/ME), atualização do ' +
        'fabricante (.cap/.fd) ou leitura cortada. Não grave direto sem conferir.');
    } else if (intelDescriptor || fvh) {
      verdict = 'parece dump completo de BIOS';
    } else {
      verdict = 'conteúdo presente, sem assinatura conhecida';
      warnings.push('Sem descritor Intel nem volume UEFI (_FVH): pode ser ' +
        'BIOS legada, firmware de EC ou outro firmware — confira a origem.');
    }
    if (lastUsed >= 0 && lastUsed < n - 1024 && ffPct <= 99.5)
      warnings.push('Cauda apagada a partir de ' + fmtMB(lastUsed + 1) +
        ' (' + fmtMB(n - lastUsed - 1) + ' em FF) — normal em alguns dumps, ' +
        'mas confira se não é leitura cortada.');
    var head = [];
    for (var h = 0; h < Math.min(16, n); h++)
      head.push(('0' + (bytes[h] & 0xff).toString(16)).slice(-2).toUpperCase());
    return {
      bytes: n, mb: fmtMB(n),
      mbit: standard ? n * 8 / (1024 * 1024) : null,
      standardSize: standard,
      ffPct: Math.round(ffPct * 10) / 10,
      zeroPct: Math.round(zeroPct * 10) / 10,
      entropy: Math.round(entropy * 100) / 100,
      intelDescriptor: intelDescriptor,
      uefiVolumes: fvh,
      markers: Object.keys(found),
      lastUsed: lastUsed, trailingErased: lastUsed >= 0 ? n - lastUsed - 1 : n,
      headHex: head.join(' '),
      verdict: verdict, warnings: warnings
    };
  }

  /* Dump × chip: o casamento que evita gravar arquivo errado. */
  function compareDumpChip(dump, chip) {
    if (!dump || !chip) return null;
    if (dump.bytes === chip.bytes)
      return { ok: true, label: 'tamanho exato do chip (' + chip.mb + ') — ' +
        'é o casamento esperado p/ gravar.' };
    if (dump.bytes < chip.bytes)
      return { ok: false, label: 'arquivo MENOR que o chip (' + dump.mb +
        ' × ' + chip.mb + '): provável região/atualização, não o dump ' +
        'completo — gravar direto costuma deixar a placa morta.' };
    return { ok: false, label: 'arquivo MAIOR que o chip (' + dump.mb +
      ' × ' + chip.mb + '): não cabe — chip ou arquivo errado.' };
  }

  /* ---------- checklist antes de regravar ---------- */
  var CHECKLIST = [
    { id: 'backup', label: 'Backup do original lido e guardado (2 leituras iguais)' },
    { id: 'id', label: 'ID do chip conferido no gravador (fabricante/capacidade)' },
    { id: 'volts', label: 'Tensão conferida: VCC medido no pino 8 (3,3 V × 1,8 V)' },
    { id: 'size', label: 'Tamanho do arquivo = capacidade do chip' },
    { id: 'model', label: 'Arquivo é desta placa/revisão (código da placa confere)' },
    { id: 'dmi', label: 'DMI/serial/MAC: preservados ou anotados p/ restaurar' },
    { id: 'me', label: 'Região ME: limpa/compatível, ou dump completo da mesma placa' },
    { id: 'verify', label: 'Depois de gravar: verificar (verify) e reler p/ comparar' }
  ];
  function sanitizeChecks(raw) {
    var out = {};
    if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch (e) { raw = {}; } }
    if (!raw || typeof raw !== 'object') raw = {};
    CHECKLIST.forEach(function (c) { out[c.id] = !!raw[c.id]; });
    return out;
  }
  function checklistProgress(checks) {
    var clean = sanitizeChecks(checks);
    var done = CHECKLIST.filter(function (c) { return clean[c.id]; }).length;
    return { done: done, total: CHECKLIST.length,
             ready: done === CHECKLIST.length };
  }

  /* ---------- relatório TXT ---------- */
  function report(boardName, chips, manualChip, dump, dumpName, checks, when) {
    var lines = [];
    lines.push('BoardViewer Plus — BIOS / firmware SPI');
    lines.push('Placa: ' + (boardName || '(sem placa aberta)'));
    if (when) lines.push('Gerado em: ' + when);
    lines.push('');
    lines.push('CHIPS DE FIRMWARE NESTA PLACA');
    if (!chips || !chips.length) lines.push('  (nenhum identificado pelas redes/código)');
    (chips || []).forEach(function (c) {
      lines.push('  ' + c.name + (c.value ? ' · ' + c.value : '') +
        ' · ' + c.pinCount + ' pinos · confiança ' + c.confidence);
      c.reasons.forEach(function (r) { lines.push('    - ' + r); });
      if (c.chip) lines.push('    - papel provável: ' + c.chip.role);
    });
    if (manualChip) {
      lines.push('');
      lines.push('CÓDIGO DECODIFICADO: ' + manualChip.code + ' (' +
        manualChip.maker + ') — ' + manualChip.mbit + ' Mbit = ' +
        manualChip.mb + ', ' + manualChip.voltsLabel + ', ' + manualChip.role);
      manualChip.warnings.forEach(function (w) { lines.push('  ⚠ ' + w); });
    }
    if (dump) {
      lines.push('');
      lines.push('DUMP ANALISADO' + (dumpName ? ': ' + dumpName : ''));
      lines.push('  Tamanho: ' + dump.bytes + ' bytes (' + dump.mb + ')' +
        (dump.mbit ? ' = chip de ' + dump.mbit + ' Mbit' : ' — fora do padrão'));
      lines.push('  Veredito: ' + dump.verdict);
      lines.push('  FF: ' + dump.ffPct + '% · 00: ' + dump.zeroPct +
        '% · entropia: ' + dump.entropy + ' bits/byte');
      lines.push('  Descritor Intel: ' + (dump.intelDescriptor ? 'sim' : 'não') +
        ' · volumes UEFI (_FVH): ' + dump.uefiVolumes +
        (dump.markers.length ? ' · marcadores: ' + dump.markers.join(', ') : ''));
      lines.push('  Primeiros bytes: ' + dump.headHex);
      dump.warnings.forEach(function (w) { lines.push('  ⚠ ' + w); });
    }
    lines.push('');
    lines.push('CHECKLIST ANTES DE REGRAVAR');
    var clean = sanitizeChecks(checks);
    CHECKLIST.forEach(function (c) {
      lines.push('  [' + (clean[c.id] ? 'x' : ' ') + '] ' + c.label);
    });
    lines.push('');
    lines.push('Tensão e papel são inferência pelo código/redes: medir o VCC ' +
      'no pino 8 e conferir o datasheet antes de gravar. O app não grava ' +
      'chip nem baixa BIOS.');
    return lines.join('\n');
  }

  return {
    FAMILIES: FAMILIES, CAPACITIES_MBIT: CAPACITIES_MBIT,
    CHECKLIST: CHECKLIST,
    decodeChip: decodeChip, pinout8: pinout8, spiRoleOf: spiRoleOf,
    findChips: findChips, analyzeDump: analyzeDump,
    compareDumpChip: compareDumpChip,
    sanitizeChecks: sanitizeChecks, checklistProgress: checklistProgress,
    fmtMB: fmtMB, report: report
  };
});
