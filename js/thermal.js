/* BoardViewer Plus — foto térmica / foto da placa sobreposta (v25.24)
 * Lógica pura, sem DOM: roda no navegador (window.BoardThermal) e no Node.
 * O técnico injeta tensão numa rail em curto e olha a câmera térmica (ou
 * tira foto da placa): aqui a foto entra POR CIMA do boardview, alinhada
 * ao contorno, com opacidade/escala/deslocamento/rotação/espelho p/
 * casar com a placa de verdade. Clicando no ponto quente, o app marca o
 * local (salvo por placa) e lista as peças e redes mais próximas — é
 * nelas que se mede primeiro. A foto em si NÃO é salva (só na sessão):
 * o que fica guardado são os pontos marcados e o alinhamento.
 * Distância é na unidade interna do arquivo (geralmente mm ou mil);
 * sem saber a unidade, o relatório diz "unidades do arquivo". */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardThermal = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function num(v, fallback) {
    v = parseFloat(v);
    return isFinite(v) ? v : fallback;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /* ---------- alinhamento da foto ---------- */
  var DEFAULTS = {
    show: true, opacity: 0.45, scale: 1,
    dx: 0, dy: 0,          // deslocamento em fração do tamanho da placa
    rot: 0,                // 0 | 90 | 180 | 270 (sentido horário na tela)
    flipX: false, flipY: false
  };
  function sanitizeSettings(raw) {
    var out = {}, k;
    for (k in DEFAULTS) out[k] = DEFAULTS[k];
    if (raw && typeof raw === 'object') {
      for (k in DEFAULTS)
        if (Object.prototype.hasOwnProperty.call(raw, k)) out[k] = raw[k];
    }
    out.show = !!out.show;
    out.flipX = !!out.flipX;
    out.flipY = !!out.flipY;
    out.opacity = clamp(num(out.opacity, DEFAULTS.opacity), 0.05, 1);
    out.scale = clamp(num(out.scale, 1), 0.3, 3);
    out.dx = clamp(num(out.dx, 0), -1, 1);
    out.dy = clamp(num(out.dy, 0), -1, 1);
    var rot = ((Math.round(num(out.rot, 0) / 90) * 90) % 360 + 360) % 360;
    out.rot = rot;
    return out;
  }

  /* Retângulo da foto em coordenadas da placa: nasce casando com o
   * contorno (bounds), escala em torno do centro e desloca em fração
   * da largura/altura da placa. y p/ cima, como o resto do boardview. */
  function rectFor(bounds, cfg) {
    cfg = sanitizeSettings(cfg);
    var bw = Math.max(1e-9, bounds.maxX - bounds.minX);
    var bh = Math.max(1e-9, bounds.maxY - bounds.minY);
    var cx = (bounds.minX + bounds.maxX) / 2 + cfg.dx * bw;
    var cy = (bounds.minY + bounds.maxY) / 2 + cfg.dy * bh;
    var w = bw * cfg.scale, h = bh * cfg.scale;
    return { x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2,
             cx: cx, cy: cy, w: w, h: h };
  }

  /* Cantos do retângulo na ordem visual: 0=sup-esq, 1=sup-dir,
   * 2=inf-dir, 3=inf-esq (y p/ cima: "sup" é y2). */
  function rectCorners(rect) {
    return [
      { x: rect.x1, y: rect.y2 }, { x: rect.x2, y: rect.y2 },
      { x: rect.x2, y: rect.y1 }, { x: rect.x1, y: rect.y1 }
    ];
  }

  /* Para onde vai cada canto da FOTO (0=TL,1=TR,2=BR,3=BL da imagem)
   * depois de espelho + rotação: devolve índices de rectCorners.
   * Espelho primeiro, rotação horária depois (como o técnico gira a
   * foto na mão até casar). */
  function cornerMap(cfg) {
    cfg = sanitizeSettings(cfg);
    // posição visual de cada canto da foto antes da rotação
    var pos = [0, 1, 2, 3];
    if (cfg.flipX) pos = [pos[1], pos[0], pos[3], pos[2]];
    if (cfg.flipY) pos = [pos[3], pos[2], pos[1], pos[0]];
    var steps = cfg.rot / 90; // rotação horária: canto i -> (i+steps)%4
    return pos.map(function (p) { return (p + steps) % 4; });
  }

  /* ---------- pontos quentes marcados ---------- */
  function sanitizeSpots(raw) {
    var list = raw;
    if (typeof raw === 'string') {
      try { list = JSON.parse(raw); } catch (e) { list = []; }
    }
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (s, i) {
      if (!s || !isFinite(parseFloat(s.x)) || !isFinite(parseFloat(s.y))) return;
      out.push({
        id: String(s.id || ('p' + (i + 1))),
        x: parseFloat(s.x), y: parseFloat(s.y),
        side: s.side === 'bottom' ? 'bottom' : 'top',
        temp: String(s.temp || '').slice(0, 24),
        note: String(s.note || '').slice(0, 200)
      });
    });
    return out.slice(0, 200);
  }
  function addSpot(spots, x, y, side) {
    var list = sanitizeSpots(spots);
    var max = 0;
    list.forEach(function (s) {
      var m = /^p(\d+)$/.exec(s.id);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    var spot = { id: 'p' + (max + 1), x: +x, y: +y,
                 side: side === 'bottom' ? 'bottom' : 'top',
                 temp: '', note: '' };
    list.push(spot);
    return { spots: list, spot: spot, index: list.length - 1 };
  }
  function removeSpot(spots, id) {
    return sanitizeSpots(spots).filter(function (s) { return s.id !== id; });
  }
  function updateSpot(spots, id, patch) {
    return sanitizeSpots(spots).map(function (s) {
      if (s.id !== id) return s;
      var out = { id: s.id, x: s.x, y: s.y, side: s.side,
                  temp: s.temp, note: s.note };
      if (patch && patch.temp != null) out.temp = String(patch.temp).slice(0, 24);
      if (patch && patch.note != null) out.note = String(patch.note).slice(0, 200);
      return out;
    });
  }

  /* ---------- o que tem perto do ponto quente ---------- */
  function partBox(board, part, idx) {
    if (part.p1 && part.p2) return {
      x1: Math.min(part.p1.x, part.p2.x), x2: Math.max(part.p1.x, part.p2.x),
      y1: Math.min(part.p1.y, part.p2.y), y2: Math.max(part.p1.y, part.p2.y)
    };
    if (part._bbox) return part._bbox;
    var box = null;
    (board.pins || []).forEach(function (pin) {
      if (pin.part !== idx) return;
      if (!box) box = { x1: pin.x, y1: pin.y, x2: pin.x, y2: pin.y };
      else {
        box.x1 = Math.min(box.x1, pin.x); box.y1 = Math.min(box.y1, pin.y);
        box.x2 = Math.max(box.x2, pin.x); box.y2 = Math.max(box.y2, pin.y);
      }
    });
    return box;
  }
  function distToBox(x, y, box) {
    var dx = Math.max(box.x1 - x, 0, x - box.x2);
    var dy = Math.max(box.y1 - y, 0, y - box.y2);
    return Math.hypot(dx, dy);
  }
  function sideOk(partSide, side) {
    return !side || partSide === 'both' || partSide === side || !partSide;
  }

  /* Peças e redes mais próximas de (x,y) no lado dado. Peça: distância
   * até a borda da caixa (0 = ponto dentro da peça). Rede: distância
   * até o pino mais próximo dela, com a peça desse pino. */
  function nearest(board, x, y, side, limit) {
    limit = Math.max(1, Math.min(30, limit || 8));
    var parts = [], netBest = {};
    if (!board) return { parts: [], nets: [] };
    (board.parts || []).forEach(function (part, i) {
      if (!sideOk(part.side, side)) return;
      var box = partBox(board, part, i);
      if (!box) return;
      var cx = (box.x1 + box.x2) / 2, cy = (box.y1 + box.y2) / 2;
      parts.push({ index: i, name: part.name, value: part.value || '',
                   side: part.side || '', dist: distToBox(x, y, box),
                   centerDist: Math.hypot(cx - x, cy - y),
                   inside: x >= box.x1 && x <= box.x2 &&
                           y >= box.y1 && y <= box.y2 });
    });
    parts.sort(function (a, b) {
      return a.dist - b.dist || a.centerDist - b.centerDist;
    });
    (board.pins || []).forEach(function (pin, i) {
      if (!pin.net || !sideOk(pin.side, side)) return;
      var d = Math.hypot(pin.x - x, pin.y - y);
      var cur = netBest[pin.net];
      if (!cur || d < cur.dist) {
        netBest[pin.net] = {
          name: pin.net, dist: d, pinIndex: i,
          pinLabel: (pin.part >= 0 && board.parts[pin.part]
            ? board.parts[pin.part].name : '?') + '.' + (pin.name || '?')
        };
      }
    });
    var nets = Object.keys(netBest).map(function (k) { return netBest[k]; })
      .sort(function (a, b) { return a.dist - b.dist; });
    return { parts: parts.slice(0, limit), nets: nets.slice(0, limit) };
  }

  function fmtDist(d) {
    if (!isFinite(d)) return '—';
    if (d === 0) return '0';
    return String(Math.round(d * 10) / 10).replace('.', ',');
  }

  /* ---------- relatório p/ guardar junto do serviço ---------- */
  function report(board, spots, fileName, when, photoName) {
    var list = sanitizeSpots(spots);
    var lines = [];
    lines.push('BoardViewer Plus — pontos quentes / foto sobreposta');
    lines.push('Placa: ' + (fileName || '(sem nome)'));
    if (photoName) lines.push('Foto: ' + photoName + ' (não salva no app)');
    if (when) lines.push('Data: ' + when);
    lines.push('Distâncias na unidade interna do arquivo de boardview.');
    lines.push('');
    if (!list.length) {
      lines.push('Nenhum ponto marcado.');
      return lines.join('\n') + '\n';
    }
    list.forEach(function (s, i) {
      lines.push('Ponto ' + (i + 1) + ' (' +
        (s.side === 'bottom' ? 'baixo' : 'topo') + ')' +
        (s.temp ? ' — ' + s.temp : '') +
        ' em X ' + fmtDist(s.x) + ' · Y ' + fmtDist(s.y));
      if (s.note) lines.push('  Nota: ' + s.note);
      var near = nearest(board, s.x, s.y, s.side, 6);
      if (near.parts.length) {
        lines.push('  Peças mais próximas:');
        near.parts.forEach(function (p) {
          lines.push('    - ' + p.name + (p.value ? ' (' + p.value + ')' : '') +
            ' — ' + (p.inside ? 'ponto dentro da peça'
                              : fmtDist(p.dist) + ' da borda'));
        });
      }
      if (near.nets.length) {
        lines.push('  Redes mais próximas:');
        near.nets.forEach(function (n) {
          lines.push('    - ' + n.name + ' (pino ' + n.pinLabel + ', ' +
            fmtDist(n.dist) + ')');
        });
      }
      lines.push('');
    });
    lines.push('Guia de bancada: confirme com medição — ponto quente ' +
      'pode ser a vítima do curto, não a causa.');
    return lines.join('\n') + '\n';
  }

  return {
    DEFAULTS: DEFAULTS,
    sanitizeSettings: sanitizeSettings,
    rectFor: rectFor,
    rectCorners: rectCorners,
    cornerMap: cornerMap,
    sanitizeSpots: sanitizeSpots,
    addSpot: addSpot,
    removeSpot: removeSpot,
    updateSpot: updateSpot,
    nearest: nearest,
    fmtDist: fmtDist,
    report: report
  };
});
