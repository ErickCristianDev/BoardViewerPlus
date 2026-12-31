/* BoardViewer Plus — exportação de bancada (código original, v21)
 * Lógica pura: CSVs (componentes/redes/pinos/BOM), relatório de reparo
 * em texto e HTML imprimível e PDF gerado na mão (imagem JPEG da placa
 * + páginas de texto), sem biblioteca nenhuma. Roda no navegador
 * (window.BoardExport) e no Node (testes). Quem captura o canvas e
 * baixa o arquivo é o app.js — nada sai da máquina do usuário. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardExport = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- utilidades ---------- */
  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  /* Nome de arquivo seguro a partir do nome da placa. */
  function fileBase(fileName) {
    var base = String(fileName || 'placa').replace(/\.[a-z0-9]+$/i, '')
      .replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
    return base || 'placa';
  }
  function sideLabel(side) {
    return side === 'bottom' ? 'baixo' : side === 'both' ? 'ambos' : 'topo';
  }
  function isGroundNet(net) {
    return /^(GND|AGND|DGND|PGND|VSS|GROUND|EARTH|CHASSIS)/i.test(net || '');
  }
  function isPowerNet(net) {
    return /^(VCC|VDD|VBAT|VIN|VOUT|PP[A-Z0-9_]*|\+?\d+V\d*|PWR|POWER|AVDD|DVDD)/i.test(net || '');
  }
  function naturalCmp(a, b) {
    return String(a).localeCompare(String(b), undefined, { numeric: true });
  }
  function partName(board, pin) {
    return (pin && pin.part >= 0 && board.parts[pin.part])
      ? board.parts[pin.part].name : '';
  }
  function pinLabel(board, pin) {
    var name = partName(board, pin);
    return name ? name + '.' + (pin.name || '?') : '(test point)';
  }

  /* ---------- CSV (ponto-e-vírgula, abre certo no Excel pt-BR) ---------- */
  function csv(rows) {
    return rows.map(function (r) {
      return r.map(function (c) {
        c = String(c == null ? '' : c);
        // nome vindo do arquivo não vira fórmula no Excel/LibreOffice
        // (=cmd, @SUM(…), +2+2, -2+2) — mas rede +3V3 continua +3V3
        if (/^\s*[=]/.test(c) || /^\s*@[^\s]*\(/.test(c) ||
            /^\s*[+-]\d+(?:[.,]\d+)?\s*[+\-*/^=]/.test(c))
          c = "'" + c;
        return /[";\n\r]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c;
      }).join(';');
    }).join('\r\n') + '\r\n';
  }
  function pinsByPart(board) {
    var map = board.parts.map(function () { return []; });
    board.pins.forEach(function (pin, i) {
      if (pin.part >= 0 && map[pin.part]) map[pin.part].push(i);
    });
    return map;
  }
  function partsCsv(board) {
    var byPart = pinsByPart(board);
    var rows = [['componente', 'valor', 'lado', 'tipo', 'pinos', 'redes']];
    board.parts.forEach(function (part, i) {
      var nets = Object.create(null);
      byPart[i].forEach(function (j) {
        if (board.pins[j].net) nets[board.pins[j].net] = 1;
      });
      rows.push([part.name, part.value || '', sideLabel(part.side),
        part.type || 'SMD', byPart[i].length,
        Object.keys(nets).sort().join(', ')]);
    });
    return csv(rows);
  }
  function netsCsv(board, nets) {
    var rows = [['rede', 'tipo', 'pinos', 'componentes']];
    (nets || []).forEach(function (n) {
      var comps = Object.create(null);
      n.pins.forEach(function (j) {
        var pin = board.pins[j];
        if (pin && partName(board, pin)) comps[pinLabel(board, pin)] = 1;
      });
      rows.push([n.name,
        isGroundNet(n.name) ? 'GND' : isPowerNet(n.name) ? 'alimentação' : '',
        n.pins.length, Object.keys(comps).sort(naturalCmp).join(', ')]);
    });
    return csv(rows);
  }
  /* Todos os pinos, um por linha: serve p/ conferir continuidade,
   * montar lista de medição ou cruzar com o esquemático. */
  function pinsCsv(board) {
    var rows = [['componente', 'pino', 'rede', 'lado', 'x', 'y']];
    board.pins.forEach(function (pin) {
      rows.push([partName(board, pin) || '(test point)', pin.name || '',
        pin.net || '', sideLabel(pin.side),
        Math.round(pin.x), Math.round(pin.y)]);
    });
    return csv(rows);
  }
  /* BOM agrupada: mesmo valor+tipo+lado juntos, com a lista de
   * referências — p/ separar peças de reposição na bancada. */
  function bomCsv(board) {
    var groups = Object.create(null);
    board.parts.forEach(function (part) {
      var value = part.value || '(sem valor)', type = part.type || 'SMD',
        side = sideLabel(part.side);
      var key = JSON.stringify([value, type, side]); // '|' no valor não desloca
      if (!groups[key])
        groups[key] = { value: value, type: type, side: side, refs: [] };
      groups[key].refs.push(part.name);
    });
    var rows = [['valor', 'tipo', 'lado', 'quantidade', 'referências']];
    Object.keys(groups).map(function (k) { return groups[k]; })
      .sort(function (a, b) {
        return naturalCmp(a.value, b.value) || naturalCmp(a.type, b.type) ||
          naturalCmp(a.side, b.side);
      })
      .forEach(function (g) {
        var refs = g.refs.sort(naturalCmp);
        rows.push([g.value, g.type, g.side, refs.length, refs.join(', ')]);
      });
    return csv(rows);
  }

  /* ---------- relatório de reparo ----------
   * data: { fileName, format, when, side, rotation, counts:{parts,pins,
   * nets,nails}, selection:[linhas], rails:[{name,group,expected,pins,
   * status,measured}], notes:[{kind,label,text}] } */
  var STATUS_LABEL = { ok: 'OK', sem: 'SEM TENSÃO', curto: 'CURTO' };
  function statusLabel(status) { return STATUS_LABEL[status] || 'não medido'; }

  function reportLines(data) {
    var c = data.counts || {};
    var lines = [
      'RELATÓRIO DE REPARO — BoardViewer Plus',
      'Placa: ' + (data.fileName || 'placa') +
        (data.format ? ' (' + data.format + ')' : ''),
      'Exportado em ' + (data.when || ''),
      'Vista: lado ' + sideLabel(data.side) + ', rotação ' +
        (data.rotation || 0) + '°',
      'Resumo: ' + (c.parts || 0) + ' componentes · ' + (c.pins || 0) +
        ' pinos · ' + (c.nets || 0) + ' redes · ' + (c.nails || 0) +
        ' test points',
      ''
    ];
    if (data.selection && data.selection.length) {
      lines.push('== SELEÇÃO ATUAL ==');
      data.selection.forEach(function (l) { lines.push('  ' + l); });
      lines.push('');
    }
    if (data.rails && data.rails.length) {
      lines.push('== ALIMENTAÇÕES (checklist de medição) ==');
      data.rails.forEach(function (r) {
        var line = '  [' + statusLabel(r.status) + '] ' + r.name +
          ' — ' + (r.group || '') +
          (r.expected ? ', esperado ' + r.expected : '') +
          ', ' + (r.pins || 0) + ' pinos';
        if (r.measured) line += ', medido: ' + r.measured;
        lines.push(line);
      });
      var done = data.rails.filter(function (r) { return r.status; }).length;
      lines.push('  Medidos: ' + done + ' de ' + data.rails.length + ' rails');
      lines.push('');
    }
    if (data.notes && data.notes.length) {
      lines.push('== NOTAS DE REPARO (' + data.notes.length + ') ==');
      data.notes.forEach(function (n) {
        lines.push('  [' + (n.kindLabel || n.kind) + '] ' + n.label);
        String(n.text || '').split('\n').forEach(function (l) {
          lines.push('    ' + l);
        });
      });
      lines.push('');
    }
    lines.push('Gerado localmente pelo BoardViewer Plus — confira as ' +
      'medições na placa antes de trocar peças.');
    return lines;
  }
  function reportText(data) { return reportLines(data).join('\n') + '\n'; }

  function reportHtml(data, imageDataUrl) {
    var c = data.counts || {};
    var out = ['<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">',
      '<title>Relatório de reparo — ' + escHtml(data.fileName || 'placa') +
      '</title>',
      '<style>body{font-family:system-ui,sans-serif;margin:24px;color:#111}' +
      'h1{font-size:20px}h2{font-size:15px;margin-top:22px}' +
      'table{border-collapse:collapse;width:100%}' +
      'th,td{border:1px solid #bbb;padding:4px 8px;text-align:left;' +
      'font-size:13px}th{background:#eee}img{max-width:100%;' +
      'border:1px solid #333;background:#000}' +
      '.ok{color:#087f23;font-weight:700}.bad{color:#c62828;font-weight:700}' +
      '@media print{body{margin:10mm}}</style></head><body>',
      '<h1>Relatório de reparo — ' + escHtml(data.fileName || 'placa') + '</h1>',
      '<p>Formato ' + escHtml(data.format || '?') + ' · exportado em ' +
      escHtml(data.when || '') + ' · vista: lado ' + sideLabel(data.side) +
      ', rotação ' + (data.rotation || 0) + '°<br>' +
      (c.parts || 0) + ' componentes · ' + (c.pins || 0) + ' pinos · ' +
      (c.nets || 0) + ' redes · ' + (c.nails || 0) + ' test points</p>'];
    if (imageDataUrl)
      out.push('<img alt="Imagem da placa" src="' + imageDataUrl + '">');
    if (data.selection && data.selection.length) {
      out.push('<h2>Seleção atual</h2><ul>');
      data.selection.forEach(function (l) {
        out.push('<li>' + escHtml(l) + '</li>');
      });
      out.push('</ul>');
    }
    if (data.rails && data.rails.length) {
      out.push('<h2>Alimentações — checklist de medição</h2><table>' +
        '<tr><th>Rail</th><th>Grupo</th><th>Esperado</th><th>Pinos</th>' +
        '<th>Resultado</th><th>Medido</th></tr>');
      data.rails.forEach(function (r) {
        var cls = r.status === 'ok' ? 'ok' : r.status ? 'bad' : '';
        out.push('<tr><td>' + escHtml(r.name) + '</td><td>' +
          escHtml(r.group || '') + '</td><td>' + escHtml(r.expected || '') +
          '</td><td>' + (r.pins || 0) + '</td><td class="' + cls + '">' +
          escHtml(statusLabel(r.status)) + '</td><td>' +
          escHtml(r.measured || '') + '</td></tr>');
      });
      out.push('</table>');
    }
    if (data.notes && data.notes.length) {
      out.push('<h2>Notas de reparo</h2>');
      data.notes.forEach(function (n) {
        out.push('<p><strong>[' + escHtml(n.kindLabel || n.kind) + '] ' +
          escHtml(n.label) + '</strong><br>' +
          escHtml(n.text).replace(/\n/g, '<br>') + '</p>');
      });
    }
    out.push('<p><small>Gerado localmente pelo BoardViewer Plus — ' +
      'confira as medições na placa antes de trocar peças.</small></p>',
      '</body></html>');
    return out.join('\n');
  }

  /* ---------- PDF na mão (sem biblioteca) ----------
   * Página 1: imagem JPEG da placa (se vier). Depois: o relatório em
   * texto (Helvetica, A4). Retorna Uint8Array pronto p/ baixar. */
  function pdfEscape(s) {
    /* WinAnsi: mantém latim-1 (á, ç, °…), troca o resto por '?' */
    var out = '';
    String(s).split('').forEach(function (ch) {
      var code = ch.charCodeAt(0);
      if (ch === '\\' || ch === '(' || ch === ')') out += '\\' + ch;
      else if (code >= 32 && code <= 255) out += ch;
      else if (ch === '·' || ch === '•') out += '-';
      else if (ch === '—' || ch === '–') out += '-';
      else if (ch === '✓') out += 'OK';
      else if (ch === '✕' || ch === '⚠') out += 'X';
      else out += '?';
    });
    return out;
  }
  function wrapLine(line, width) {
    if (line.length <= width) return [line];
    var out = [], rest = line;
    while (rest.length > width) {
      var cut = rest.lastIndexOf(' ', width);
      if (cut < 20) cut = width;
      out.push(rest.slice(0, cut));
      rest = '    ' + rest.slice(cut).replace(/^ +/, '');
    }
    out.push(rest);
    return out;
  }
  function buildPdf(opts) {
    opts = opts || {};
    var lines = [];
    (opts.lines || []).forEach(function (l) {
      wrapLine(String(l), 92).forEach(function (w) { lines.push(w); });
    });
    var perPage = 52, textPages = [];
    for (var i = 0; i < lines.length; i += perPage)
      textPages.push(lines.slice(i, i + perPage));
    if (!textPages.length) textPages.push([]);
    var hasImage = !!(opts.jpegBytes && opts.jpegBytes.length &&
      opts.imageWidth > 0 && opts.imageHeight > 0);

    /* objetos: 1 catálogo, 2 páginas, 3 fonte, [4 imagem], depois
     * pares página/conteúdo */
    var objects = []; // {body: string} ou {stream: Uint8Array, dict: string}
    var pageIds = [];
    var nextId = hasImage ? 5 : 4;
    var totalPages = (hasImage ? 1 : 0) + textPages.length;
    for (var p = 0; p < totalPages; p++) { pageIds.push(nextId); nextId += 2; }
    objects[1] = { body: '<< /Type /Catalog /Pages 2 0 R >>' };
    objects[2] = { body: '<< /Type /Pages /Count ' + totalPages + ' /Kids [' +
      pageIds.map(function (id) { return id + ' 0 R'; }).join(' ') + '] >>' };
    objects[3] = { body: '<< /Type /Font /Subtype /Type1 /BaseFont ' +
      '/Helvetica /Encoding /WinAnsiEncoding >>' };
    if (hasImage) {
      objects[4] = {
        dict: '<< /Type /XObject /Subtype /Image /Width ' + opts.imageWidth +
          ' /Height ' + opts.imageHeight + ' /ColorSpace /DeviceRGB ' +
          '/BitsPerComponent 8 /Filter /DCTDecode /Length ' +
          opts.jpegBytes.length + ' >>',
        stream: opts.jpegBytes
      };
      /* A4 paisagem p/ imagem: 842x595, margem 36 */
      var scale = Math.min(770 / opts.imageWidth, 523 / opts.imageHeight);
      var w = Math.round(opts.imageWidth * scale);
      var h = Math.round(opts.imageHeight * scale);
      var x = Math.round((842 - w) / 2), y = Math.round((595 - h) / 2);
      objects[pageIds[0]] = { body: '<< /Type /Page /Parent 2 0 R ' +
        '/MediaBox [0 0 842 595] /Resources << /XObject << /Im1 4 0 R >> >> ' +
        '/Contents ' + (pageIds[0] + 1) + ' 0 R >>' };
      objects[pageIds[0] + 1] = { streamText:
        'q ' + w + ' 0 0 ' + h + ' ' + x + ' ' + y + ' cm /Im1 Do Q' };
    }
    textPages.forEach(function (pageLines, idx) {
      var pid = pageIds[(hasImage ? 1 : 0) + idx];
      objects[pid] = { body: '<< /Type /Page /Parent 2 0 R ' +
        '/MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> ' +
        '/Contents ' + (pid + 1) + ' 0 R >>' };
      var content = 'BT /F1 10 Tf 42 792 Td 14 TL\n';
      pageLines.forEach(function (l) {
        content += '(' + pdfEscape(l) + ') Tj T*\n';
      });
      content += 'ET';
      objects[pid + 1] = { streamText: content };
    });

    /* serializa com xref certinho (offsets em bytes) */
    var chunks = [], length = 0;
    function pushBytes(bytes) { chunks.push(bytes); length += bytes.length; }
    function pushText(s) {
      var bytes = new Uint8Array(s.length);
      for (var i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i) & 0xff;
      pushBytes(bytes);
    }
    pushText('%PDF-1.4\n');
    var offsets = {};
    for (var id = 1; id < objects.length; id++) {
      if (!objects[id]) continue;
      offsets[id] = length;
      var obj = objects[id];
      if (obj.body) {
        pushText(id + ' 0 obj\n' + obj.body + '\nendobj\n');
      } else if (obj.stream) {
        pushText(id + ' 0 obj\n' + obj.dict + '\nstream\n');
        pushBytes(obj.stream);
        pushText('\nendstream\nendobj\n');
      } else {
        pushText(id + ' 0 obj\n<< /Length ' + obj.streamText.length +
          ' >>\nstream\n' + obj.streamText + '\nendstream\nendobj\n');
      }
    }
    var xrefAt = length, count = objects.length;
    var xref = 'xref\n0 ' + count + '\n0000000000 65535 f \n';
    for (var j = 1; j < count; j++)
      xref += ('0000000000' + (offsets[j] || 0)).slice(-10) + ' 00000 n \n';
    xref += 'trailer\n<< /Size ' + count + ' /Root 1 0 R >>\n' +
      'startxref\n' + xrefAt + '\n%%EOF\n';
    pushText(xref);
    var out = new Uint8Array(length), pos = 0;
    chunks.forEach(function (c) { out.set(c, pos); pos += c.length; });
    return out;
  }

  return {
    csv: csv, partsCsv: partsCsv, netsCsv: netsCsv, pinsCsv: pinsCsv,
    bomCsv: bomCsv, reportLines: reportLines, reportText: reportText,
    reportHtml: reportHtml, buildPdf: buildPdf, fileBase: fileBase,
    escHtml: escHtml, sideLabel: sideLabel, statusLabel: statusLabel
  };
});
