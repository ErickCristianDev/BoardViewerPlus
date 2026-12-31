/* BoardViewer Plus — comparação de duas placas (código original, v23)
 * Lógica pura, sem DOM: roda no navegador (window.BoardCompare) e no Node.
 * Compara a placa aberta (A) com outra (B: doadora, outra revisão, outra
 * variante) e lista o que muda: componentes que só existem de um lado,
 * valor/lado/número de pinos diferentes, redes que somem/aparecem/mudam
 * de tamanho e pinos que trocaram de rede. É o que o técnico quer saber
 * antes de transplantar peça de uma placa doadora ou confiar num
 * boardview de revisão vizinha. Comparação por nome (referência/rede),
 * sem inventar equivalência: nome diferente = item diferente. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardCompare = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function normName(s) { return String(s == null ? '' : s).trim().toUpperCase(); }
  function normValue(s) {
    return String(s == null ? '' : s).trim().toUpperCase()
      .replace(/\s+/g, '').replace(',', '.');
  }
  function naturalCmp(a, b) {
    return String(a).localeCompare(String(b), 'pt-BR', { numeric: true });
  }

  /* Índice de uma placa: peças por referência, pinos por peça e redes. */
  function indexBoard(board) {
    var parts = Object.create(null), partOrder = [], nets = Object.create(null);
    (board.parts || []).forEach(function (p, i) {
      var key = normName(p.name);
      if (!key) return;
      if (!parts[key]) {
        parts[key] = { name: p.name, value: p.value || '', side: p.side || '',
                       index: i, pins: Object.create(null), pinCount: 0, dupes: 0 };
        partOrder.push(key);
      } else parts[key].dupes++;
    });
    (board.pins || []).forEach(function (pin) {
      var net = String(pin.net || '').trim();
      if (net) {
        var nk = normName(net);
        var n = nets[nk] || (nets[nk] = { name: net, pins: 0, parts: Object.create(null) });
        n.pins++;
        if (pin.part >= 0 && board.parts[pin.part])
          n.parts[normName(board.parts[pin.part].name)] = true;
      }
      if (pin.part == null || pin.part < 0 || !board.parts[pin.part]) return;
      var entry = parts[normName(board.parts[pin.part].name)];
      if (!entry) return;
      entry.pinCount++;
      var pinKey = normName(pin.name || entry.pinCount);
      if (!(pinKey in entry.pins)) entry.pins[pinKey] = net;
    });
    return { parts: parts, partOrder: partOrder, nets: nets,
             partTotal: (board.parts || []).length,
             pinTotal: (board.pins || []).length,
             netTotal: Object.keys(nets).length };
  }

  function sideLabel(side) {
    return side === 'top' ? 'topo' : side === 'bottom' ? 'baixo' : (side || '—');
  }

  /* Compara A (placa aberta) com B (outra). Retorna diff completo. */
  function compareBoards(boardA, boardB, nameA, nameB) {
    var a = indexBoard(boardA || {}), b = indexBoard(boardB || {});
    var partDiffs = [], netDiffs = [], pinDiffs = [];
    var commonParts = 0, identicalParts = 0;

    var allPartKeys = Object.create(null);
    a.partOrder.forEach(function (k) { allPartKeys[k] = true; });
    b.partOrder.forEach(function (k) { allPartKeys[k] = true; });
    Object.keys(allPartKeys).sort(naturalCmp).forEach(function (key) {
      var pa = a.parts[key], pb = b.parts[key];
      if (pa && !pb) {
        partDiffs.push({ type: 'onlyA', name: pa.name,
          detail: 'só na placa aberta' + (pa.value ? ' · ' + pa.value : '') +
            ' · ' + sideLabel(pa.side) + ' · ' + pa.pinCount + ' pinos',
          a: pa, b: null });
        return;
      }
      if (!pa && pb) {
        partDiffs.push({ type: 'onlyB', name: pb.name,
          detail: 'só na outra placa' + (pb.value ? ' · ' + pb.value : '') +
            ' · ' + sideLabel(pb.side) + ' · ' + pb.pinCount + ' pinos',
          a: null, b: pb });
        return;
      }
      commonParts++;
      var changes = [];
      if (normValue(pa.value) !== normValue(pb.value))
        changes.push('valor ' + (pa.value || '—') + ' → ' + (pb.value || '—'));
      if ((pa.side || '') !== (pb.side || ''))
        changes.push('lado ' + sideLabel(pa.side) + ' → ' + sideLabel(pb.side));
      if (pa.pinCount !== pb.pinCount)
        changes.push('pinos ' + pa.pinCount + ' → ' + pb.pinCount);
      if (pa.dupes !== pb.dupes)
        changes.push('ocorrências da referência ' + (pa.dupes + 1) + ' → ' +
          (pb.dupes + 1) + ' (duplicada num dos arquivos)');
      if (changes.length)
        partDiffs.push({ type: 'changed', name: pa.name,
          detail: changes.join(' · '), a: pa, b: pb });
      else identicalParts++;

      // pinos em comum que trocaram de rede
      Object.keys(pa.pins).sort(naturalCmp).forEach(function (pinKey) {
        if (!(pinKey in pb.pins)) return;
        if (normName(pa.pins[pinKey]) !== normName(pb.pins[pinKey]))
          pinDiffs.push({ part: pa.name, pin: pinKey,
            netA: pa.pins[pinKey] || '—', netB: pb.pins[pinKey] || '—' });
      });
    });

    var allNetKeys = Object.create(null);
    Object.keys(a.nets).forEach(function (k) { allNetKeys[k] = true; });
    Object.keys(b.nets).forEach(function (k) { allNetKeys[k] = true; });
    var commonNets = 0;
    Object.keys(allNetKeys).sort(naturalCmp).forEach(function (key) {
      var na = a.nets[key], nb = b.nets[key];
      if (na && !nb) {
        netDiffs.push({ type: 'onlyA', name: na.name,
          detail: 'só na placa aberta · ' + na.pins + ' pinos em ' +
            Object.keys(na.parts).length + ' componentes', a: na, b: null });
      } else if (!na && nb) {
        netDiffs.push({ type: 'onlyB', name: nb.name,
          detail: 'só na outra placa · ' + nb.pins + ' pinos em ' +
            Object.keys(nb.parts).length + ' componentes', a: null, b: nb });
      } else {
        commonNets++;
        if (na.pins !== nb.pins)
          netDiffs.push({ type: 'changed', name: na.name,
            detail: 'pinos ' + na.pins + ' → ' + nb.pins + ' · componentes ' +
              Object.keys(na.parts).length + ' → ' + Object.keys(nb.parts).length,
            a: na, b: nb });
      }
    });

    function count(list, type) {
      return list.filter(function (d) { return d.type === type; }).length;
    }
    return {
      nameA: nameA || 'placa aberta', nameB: nameB || 'outra placa',
      summary: {
        partsA: a.partTotal, partsB: b.partTotal,
        pinsA: a.pinTotal, pinsB: b.pinTotal,
        netsA: a.netTotal, netsB: b.netTotal,
        commonParts: commonParts, identicalParts: identicalParts,
        partsOnlyA: count(partDiffs, 'onlyA'),
        partsOnlyB: count(partDiffs, 'onlyB'),
        partsChanged: count(partDiffs, 'changed'),
        commonNets: commonNets,
        netsOnlyA: count(netDiffs, 'onlyA'),
        netsOnlyB: count(netDiffs, 'onlyB'),
        netsChanged: count(netDiffs, 'changed'),
        pinsChangedNet: pinDiffs.length,
        totalDiffs: partDiffs.length + netDiffs.length + pinDiffs.length
      },
      partDiffs: partDiffs, netDiffs: netDiffs, pinDiffs: pinDiffs
    };
  }

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/^\s*[=]/.test(s) || /^\s*@[^\s]*\(/.test(s) ||
        /^\s*[+-]\d+(?:[.,]\d+)?\s*[+\-*/^=]/.test(s))
      s = "'" + s; // rede +3V3 não é fórmula e fica como está
    return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  var TYPE_LABEL = { onlyA: 'só na placa aberta', onlyB: 'só na outra placa',
                     changed: 'diferente' };

  function toCSV(diff) {
    var rows = [['tipo', 'item', 'detalhe']];
    diff.partDiffs.forEach(function (d) {
      rows.push(['componente (' + TYPE_LABEL[d.type] + ')', d.name, d.detail]);
    });
    diff.netDiffs.forEach(function (d) {
      rows.push(['rede (' + TYPE_LABEL[d.type] + ')', d.name, d.detail]);
    });
    diff.pinDiffs.forEach(function (d) {
      rows.push(['pino trocou de rede', d.part + '.' + d.pin,
                 d.netA + ' → ' + d.netB]);
    });
    return '\ufeff' + rows.map(function (r) {
      return r.map(csvCell).join(';');
    }).join('\r\n') + '\r\n';
  }

  function toText(diff) {
    var s = diff.summary, out = [];
    out.push('Comparação de placas — BoardViewer Plus');
    out.push('A (aberta): ' + diff.nameA + ' — ' + s.partsA +
      ' componentes, ' + s.pinsA + ' pinos, ' + s.netsA + ' redes');
    out.push('B (outra):  ' + diff.nameB + ' — ' + s.partsB +
      ' componentes, ' + s.pinsB + ' pinos, ' + s.netsB + ' redes');
    out.push('Em comum: ' + s.commonParts + ' componentes (' +
      s.identicalParts + ' idênticos em valor/lado/pinos), ' +
      s.commonNets + ' redes');
    out.push('Diferenças: ' + s.totalDiffs + ' (' + s.partsOnlyA +
      ' comp. só em A, ' + s.partsOnlyB + ' só em B, ' + s.partsChanged +
      ' alterados; ' + s.netsOnlyA + ' redes só em A, ' + s.netsOnlyB +
      ' só em B, ' + s.netsChanged + ' alteradas; ' + s.pinsChangedNet +
      ' pinos trocaram de rede)');
    function section(title, lines) {
      if (!lines.length) return;
      out.push('', title + ' (' + lines.length + '):');
      lines.forEach(function (l) { out.push('  ' + l); });
    }
    section('Componentes', diff.partDiffs.map(function (d) {
      return d.name + ' — ' + TYPE_LABEL[d.type] + ': ' + d.detail;
    }));
    section('Redes', diff.netDiffs.map(function (d) {
      return d.name + ' — ' + TYPE_LABEL[d.type] + ': ' + d.detail;
    }));
    section('Pinos que trocaram de rede', diff.pinDiffs.map(function (d) {
      return d.part + '.' + d.pin + ': ' + d.netA + ' → ' + d.netB;
    }));
    if (!s.totalDiffs)
      out.push('', 'Nenhuma diferença encontrada por nome/valor/lado/pinos/redes.');
    out.push('', 'Comparação por referência e nome de rede; posição física ' +
      'não é comparada (formatos têm origens/escalas diferentes).');
    return out.join('\n') + '\n';
  }

  return { compareBoards: compareBoards, indexBoard: indexBoard,
           toCSV: toCSV, toText: toText };
});
