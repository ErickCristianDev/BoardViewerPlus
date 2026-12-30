/* BoardViewer Plus — conversor de boardview (código original, v24)
 * Lógica pura, sem DOM: roda no navegador (window.BoardConvert) e no Node.
 * Converte a placa aberta (qualquer formato lido: KiCad, EAGLE, GenCAD,
 * Gerber X2, IPC, Pick & Place…) para formatos que outras ferramentas de
 * reparo abrem:
 *   - BRD2 (.brd)  — o clássico do BoardViewer/OpenBoardView, com
 *     contorno, componentes, pinos, redes e test points (nails);
 *   - BVR3 (.bvr)  — BVRAW_FORMAT_3, com nome/número de pino e raio;
 *   - Netlist (.net, texto) — rede → pinos, p/ conferir no esquemático.
 * Limites honestos: BRD2/BVR3 não guardam valor do componente nem nome
 * de pino alfanumérico fora da ordem (BRD2 numera pela posição); nomes
 * com espaço viram "_" porque esses formatos são separados por espaço.
 * Coordenadas vão na unidade interna da placa, sem reescalar. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardConvert = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function clean(s) {
    return String(s == null ? '' : s).trim().replace(/\s+/g, '_') || '_';
  }
  function num(v) {
    var n = Math.round((+v || 0) * 1000) / 1000;
    return String(n);
  }
  function naturalCmp(a, b) {
    return String(a).localeCompare(String(b), 'pt-BR', { numeric: true });
  }
  function bounds(board) {
    var xs = [], ys = [];
    (board.outline || []).forEach(function (p) { xs.push(p.x); ys.push(p.y); });
    (board.pins || []).forEach(function (p) { xs.push(p.x); ys.push(p.y); });
    (board.parts || []).forEach(function (p) {
      if (p.p1) { xs.push(p.p1.x); ys.push(p.p1.y); }
      if (p.p2) { xs.push(p.p2.x); ys.push(p.p2.y); }
    });
    if (!xs.length) return { minX: 0, minY: 0, maxX: 100, maxY: 100 };
    return { minX: Math.min.apply(null, xs), minY: Math.min.apply(null, ys),
             maxX: Math.max.apply(null, xs), maxY: Math.max.apply(null, ys) };
  }
  function outlineOf(board) {
    if (board.outline && board.outline.length >= 3) return board.outline;
    var b = bounds(board), mg = Math.max(10, (b.maxX - b.minX) * 0.02);
    return [{ x: b.minX - mg, y: b.minY - mg }, { x: b.maxX + mg, y: b.minY - mg },
            { x: b.maxX + mg, y: b.maxY + mg }, { x: b.minX - mg, y: b.maxY + mg }];
  }
  /* Pinos agrupados por componente, na ordem do arquivo; pinos soltos
   * (sem componente) viram uma peça fictícia TP no BRD2 p/ não sumirem. */
  function pinsByPart(board) {
    var map = (board.parts || []).map(function () { return []; });
    var loose = [];
    (board.pins || []).forEach(function (pin, i) {
      if (pin.part >= 0 && map[pin.part]) map[pin.part].push(i);
      else loose.push(i);
    });
    return { byPart: map, loose: loose };
  }
  function partBox(board, part, pinIdxs) {
    if (part && part.p1 && part.p2) return { p1: part.p1, p2: part.p2 };
    var xs = [], ys = [];
    pinIdxs.forEach(function (i) { xs.push(board.pins[i].x); ys.push(board.pins[i].y); });
    if (!xs.length) {
      var c = part && part.p1 ? part.p1 : { x: 0, y: 0 };
      return { p1: { x: c.x - 50, y: c.y - 50 }, p2: { x: c.x + 50, y: c.y + 50 } };
    }
    var mg = 40;
    return { p1: { x: Math.min.apply(null, xs) - mg, y: Math.min.apply(null, ys) - mg },
             p2: { x: Math.max.apply(null, xs) + mg, y: Math.max.apply(null, ys) + mg } };
  }

  /* ---------- BRD2 (.brd) ----------
   * Convenção do formato (a mesma que o parser lê): lado de baixo tem o
   * Y espelhado em relação à altura da placa (maxY). Escrevemos já
   * espelhado p/ o arquivo abrir igual no BoardViewer/OpenBoardView. */
  function toBRD2(board, fileName) {
    board = board || {};
    var outline = outlineOf(board);
    var maxY = Math.max.apply(null, outline.map(function (p) { return p.y; }));
    var grouped = pinsByPart(board);

    // redes numeradas (1..N); pino sem rede entra como UNCONNECTED
    var netIds = {}, netNames = [];
    function netId(net) {
      var name = clean(net || 'UNCONNECTED');
      if (!netIds[name]) { netNames.push(name); netIds[name] = netNames.length; }
      return netIds[name];
    }
    (board.pins || []).forEach(function (p) { netId(p.net); });
    (board.nails || []).forEach(function (n) { netId(n.net); });
    if (!netNames.length) netId('UNCONNECTED');

    // ordem dos pinos: agrupados por componente (+ soltos no fim)
    var order = [];
    grouped.byPart.forEach(function (list) { order = order.concat(list); });
    var looseStart = order.length;
    order = order.concat(grouped.loose);

    var lines = [];
    lines.push('BRDOUT: ' + outline.length + ' ' +
      num(Math.max.apply(null, outline.map(function (p) { return p.x; }))) +
      ' ' + num(maxY));
    outline.forEach(function (p) { lines.push(num(p.x) + ' ' + num(p.y)); });
    lines.push('NETS: ' + netNames.length);
    netNames.forEach(function (n, i) { lines.push((i + 1) + ' ' + n); });

    var partRows = [], pinStart = 0;
    (board.parts || []).forEach(function (part, i) {
      var box = partBox(board, part, grouped.byPart[i]);
      var sideCode = part.side === 'bottom' ? 2 : part.side === 'both' ? 0 : 1;
      var y1 = box.p1.y, y2 = box.p2.y;
      if (part.side === 'bottom') { y1 = maxY - y1; y2 = maxY - y2; }
      partRows.push(clean(part.name) + ' ' + num(box.p1.x) + ' ' + num(y1) +
        ' ' + num(box.p2.x) + ' ' + num(y2) + ' ' + pinStart + ' ' + sideCode);
      pinStart += grouped.byPart[i].length;
    });
    if (grouped.loose.length) {
      var box2 = partBox(board, null, grouped.loose);
      partRows.push('TP_LOOSE ' + num(box2.p1.x) + ' ' + num(box2.p1.y) + ' ' +
        num(box2.p2.x) + ' ' + num(box2.p2.y) + ' ' + looseStart + ' 1');
    }
    lines.push('PARTS: ' + partRows.length);
    lines = lines.concat(partRows);

    lines.push('PINS: ' + order.length);
    order.forEach(function (i) {
      var pin = board.pins[i];
      var sideCode = pin.side === 'bottom' ? 2 : pin.side === 'both' ? 0 : 1;
      var y = sideCode === 1 ? pin.y : maxY - pin.y; // baixo/both espelha
      lines.push(num(pin.x) + ' ' + num(y) + ' ' + netId(pin.net) + ' ' + sideCode);
    });

    var nails = board.nails || [];
    lines.push('NAILS: ' + nails.length);
    nails.forEach(function (n, i) {
      var top = n.side !== 'bottom';
      var y = top ? n.y : maxY - n.y;
      lines.push((i + 1) + ' ' + num(n.x) + ' ' + num(y) + ' ' +
        netId(n.net) + ' ' + (top ? 1 : 2));
    });
    return lines.join('\n') + '\n';
  }

  /* ---------- BVR3 (.bvr) ---------- */
  function toBVR3(board) {
    board = board || {};
    var outline = outlineOf(board);
    var grouped = pinsByPart(board);
    var lines = ['BVRAW_FORMAT_3'];
    lines.push('OUTLINE_POINTS ' + outline.map(function (p) {
      return num(p.x) + ' ' + num(p.y);
    }).join(' '));
    function emitPart(name, side, pinIdxs) {
      lines.push('PART_NAME ' + clean(name));
      lines.push('PART_SIDE ' + (side === 'bottom' ? 'B' : 'T'));
      lines.push('PART_ORIGIN 0 0');
      lines.push('PART_MOUNT SMD');
      pinIdxs.forEach(function (i, k) {
        var pin = board.pins[i];
        lines.push('PIN_NUMBER ' + clean(pin.name || (k + 1)));
        lines.push('PIN_SIDE ' + (pin.side === 'bottom' ? 'B' : 'T'));
        lines.push('PIN_ORIGIN ' + num(pin.x) + ' ' + num(pin.y));
        if (pin.radius) lines.push('PIN_RADIUS ' + num(pin.radius));
        lines.push('PIN_NET ' + clean(pin.net || 'UNCONNECTED'));
        lines.push('PIN_END');
      });
      lines.push('PART_END');
    }
    (board.parts || []).forEach(function (part, i) {
      emitPart(part.name, part.side, grouped.byPart[i]);
    });
    if (grouped.loose.length) emitPart('TP_LOOSE', 'top', grouped.loose);
    return lines.join('\n') + '\n';
  }

  /* ---------- Netlist texto (.net) ---------- */
  function toNetlist(board, fileName) {
    board = board || {};
    var nets = {};
    (board.pins || []).forEach(function (pin) {
      var net = String(pin.net || '').trim() || 'UNCONNECTED';
      var who = pin.part >= 0 && board.parts[pin.part]
        ? board.parts[pin.part].name + '.' + (pin.name || '?') : 'TP.?';
      (nets[net] = nets[net] || []).push(who);
    });
    (board.nails || []).forEach(function (n) {
      var net = String(n.net || '').trim() || 'UNCONNECTED';
      (nets[net] = nets[net] || []).push('NAIL(' + (n.probe || '?') + ')');
    });
    var lines = [
      '# Netlist exportada pelo BoardViewer Plus',
      '# Arquivo: ' + (fileName || 'placa') + ' · formato de origem: ' +
        (board.format || '?'),
      '# ' + (board.parts || []).length + ' componentes · ' +
        (board.pins || []).length + ' pinos · ' +
        Object.keys(nets).length + ' redes',
      ''
    ];
    Object.keys(nets).sort(naturalCmp).forEach(function (net) {
      lines.push(net + ' (' + nets[net].length + '): ' +
        nets[net].sort(naturalCmp).join(', '));
    });
    return lines.join('\n') + '\n';
  }

  return { toBRD2: toBRD2, toBVR3: toBVR3, toNetlist: toNetlist };
});
