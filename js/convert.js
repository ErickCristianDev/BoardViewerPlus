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
  /* Iterativo, sem Math.min.apply: placa com >100 mil pinos estourava
   * a pilha na exportação (v25.34, mesmo defeito corrigido no parser) */
  function bounds(board) {
    var b = null;
    function eat(p) {
      if (!p || !isFinite(p.x) || !isFinite(p.y)) return;
      if (!b) b = { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y };
      else {
        if (p.x < b.minX) b.minX = p.x; if (p.x > b.maxX) b.maxX = p.x;
        if (p.y < b.minY) b.minY = p.y; if (p.y > b.maxY) b.maxY = p.y;
      }
    }
    (board.outline || []).forEach(eat);
    (board.pins || []).forEach(eat);
    (board.parts || []).forEach(function (p) { eat(p.p1); eat(p.p2); });
    return b || { minX: 0, minY: 0, maxX: 100, maxY: 100 };
  }
  /* "A B" e "A_B" viram o mesmo nome limpo e fundiam numa rede só na
   * exportação; o segundo ganha sufixo p/ continuar rede separada. */
  function uniquifier() {
    var byOriginal = {}, used = {};
    return function (original) {
      var key = String(original == null ? '' : original);
      if (byOriginal[key]) return byOriginal[key];
      var base = clean(key), name = base, i = 2;
      while (used[name]) name = base + '_' + (i++);
      used[name] = 1; byOriginal[key] = name;
      return name;
    };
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
    var b = null;
    pinIdxs.forEach(function (i) {
      var p = board.pins[i];
      if (!p || !isFinite(p.x) || !isFinite(p.y)) return;
      if (!b) b = { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y };
      else {
        if (p.x < b.minX) b.minX = p.x; if (p.x > b.maxX) b.maxX = p.x;
        if (p.y < b.minY) b.minY = p.y; if (p.y > b.maxY) b.maxY = p.y;
      }
    });
    if (!b) {
      var c = part && part.p1 ? part.p1 : { x: 0, y: 0 };
      return { p1: { x: c.x - 50, y: c.y - 50 }, p2: { x: c.x + 50, y: c.y + 50 } };
    }
    var mg = 40;
    return { p1: { x: b.minX - mg, y: b.minY - mg },
             p2: { x: b.maxX + mg, y: b.maxY + mg } };
  }

  /* ---------- BRD2 (.brd) ----------
   * Convenção do formato (a mesma que o parser lê): lado de baixo tem o
   * Y espelhado em relação à altura da placa (maxY). Escrevemos já
   * espelhado p/ o arquivo abrir igual no BoardViewer/OpenBoardView. */
  function toBRD2(board, fileName) {
    board = board || {};
    var outline = outlineOf(board);
    var maxY = outline.reduce(function (m, p) {
      return isFinite(p.y) && p.y > m ? p.y : m;
    }, -Infinity);
    if (!isFinite(maxY)) maxY = 0;
    var grouped = pinsByPart(board);

    // redes numeradas (1..N); pino sem rede entra como UNCONNECTED
    var netIds = {}, netNames = [], uniqNet = uniquifier(), uniqPart = uniquifier();
    function netId(net) {
      var name = uniqNet(net || 'UNCONNECTED');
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
      num(outline.reduce(function (m, p) {
        return isFinite(p.x) && p.x > m ? p.x : m;
      }, 0)) + ' ' + num(maxY));
    outline.forEach(function (p) { lines.push(num(p.x) + ' ' + num(p.y)); });
    lines.push('NETS: ' + netNames.length);
    netNames.forEach(function (n, i) { lines.push((i + 1) + ' ' + n); });

    var partRows = [], pinStart = 0;
    (board.parts || []).forEach(function (part, i) {
      var box = partBox(board, part, grouped.byPart[i]);
      var sideCode = part.side === 'bottom' ? 2 : part.side === 'both' ? 0 : 1;
      var y1 = box.p1.y, y2 = box.p2.y;
      if (part.side === 'bottom') { y1 = maxY - y1; y2 = maxY - y2; }
      partRows.push(uniqPart(part.name) + ' ' + num(box.p1.x) + ' ' + num(y1) +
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
    var uniqNet = uniquifier(), uniqPart = uniquifier();
    var lines = ['BVRAW_FORMAT_3'];
    lines.push('OUTLINE_POINTS ' + outline.map(function (p) {
      return num(p.x) + ' ' + num(p.y);
    }).join(' '));
    function emitPart(name, side, pinIdxs) {
      lines.push('PART_NAME ' + uniqPart(name));
      lines.push('PART_SIDE ' + (side === 'bottom' ? 'B' : 'T'));
      lines.push('PART_ORIGIN 0 0');
      lines.push('PART_MOUNT SMD');
      pinIdxs.forEach(function (i, k) {
        var pin = board.pins[i];
        lines.push('PIN_NUMBER ' + clean(pin.name || (k + 1)));
        lines.push('PIN_SIDE ' + (pin.side === 'bottom' ? 'B' : 'T'));
        lines.push('PIN_ORIGIN ' + num(pin.x) + ' ' + num(pin.y));
        if (pin.radius) lines.push('PIN_RADIUS ' + num(pin.radius));
        lines.push('PIN_NET ' + uniqNet(pin.net || 'UNCONNECTED'));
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
