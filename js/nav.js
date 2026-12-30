/* BoardViewer Plus — navegação de bancada (código original, v25.03)
 * Lógica pura, sem DOM: roda no navegador (window.BoardNav) e no Node.
 * 1) Histórico de seleção (voltar/avançar, estilo navegador).
 * 2) Favoritos por placa (componentes e redes marcados com estrela).
 * 3) Componentes próximos de um ponto (pino/componente selecionado),
 *    para achar o que está fisicamente ao redor na bancada.
 * 4) Texto de pinout/rede pronto p/ copiar e colar no relatório. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardNav = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- histórico de seleção ---------- */
  function createHistory(limit) {
    var cap = limit > 0 ? limit : 100;
    var entries = [], idx = -1;
    function same(a, b) {
      return a && b && a.kind === b.kind && a.label === b.label &&
        String(a.pin == null ? '' : a.pin) === String(b.pin == null ? '' : b.pin);
    }
    return {
      push: function (entry) {
        if (!entry || !entry.kind || !entry.label) return false;
        if (idx >= 0 && same(entries[idx], entry)) return false;
        entries = entries.slice(0, idx + 1);
        entries.push({ kind: entry.kind, label: String(entry.label),
          pin: entry.pin == null ? '' : String(entry.pin) });
        if (entries.length > cap) entries = entries.slice(entries.length - cap);
        idx = entries.length - 1;
        return true;
      },
      back: function () {
        if (idx <= 0) return null;
        idx--;
        return entries[idx];
      },
      forward: function () {
        if (idx >= entries.length - 1) return null;
        idx++;
        return entries[idx];
      },
      current: function () { return idx >= 0 ? entries[idx] : null; },
      canBack: function () { return idx > 0; },
      canForward: function () { return idx < entries.length - 1; },
      clear: function () { entries = []; idx = -1; },
      size: function () { return entries.length; }
    };
  }

  /* ---------- favoritos ---------- */
  function sanitizeFavorites(raw) {
    var out = [], seen = {};
    if (!Array.isArray(raw)) return out;
    raw.forEach(function (f) {
      if (!f || (f.kind !== 'part' && f.kind !== 'net')) return;
      var label = String(f.label || '').trim();
      if (!label) return;
      var key = f.kind + ':' + label.toUpperCase();
      if (seen[key]) return;
      seen[key] = 1;
      out.push({ kind: f.kind, label: label });
    });
    return out.slice(0, 200);
  }
  function isFavorite(favs, kind, label) {
    var up = String(label || '').toUpperCase();
    return (favs || []).some(function (f) {
      return f.kind === kind && String(f.label).toUpperCase() === up;
    });
  }
  function toggleFavorite(favs, kind, label) {
    var list = sanitizeFavorites(favs);
    if (isFavorite(list, kind, label)) {
      var up = String(label).toUpperCase();
      return { favorites: list.filter(function (f) {
        return !(f.kind === kind && String(f.label).toUpperCase() === up);
      }), added: false };
    }
    list.push({ kind: kind, label: String(label) });
    return { favorites: list, added: true };
  }

  /* ---------- unidades ---------- */
  /* Quantos mm vale 1 unidade de coordenada do formato (mesma regra da
   * barra de status). null = formato sem escala conhecida (BRD clássico
   * e afins): distância sai em unidades, sem inventar mm. */
  function mmPerUnit(format) {
    var f = String(format || '');
    if (/BVR|BDV|ASC|CAD|GenCAD|KiCad|EAGLE|IPC|Pick|Gerber|Excellon/.test(f))
      return 0.001;
    if (/^(FZ|CAE)$/.test(f)) return 0.0254;
    return null;
  }
  function formatDistance(units, format) {
    var mm = mmPerUnit(format);
    if (mm) {
      var v = units * mm;
      return (v < 10 ? v.toFixed(2) : v.toFixed(1)).replace('.', ',') + ' mm';
    }
    return Math.round(units) + ' un.';
  }

  /* ---------- componentes próximos ---------- */
  function partCenter(board, part, pinsByPart) {
    if (part.p1 && part.p2)
      return { x: (part.p1.x + part.p2.x) / 2, y: (part.p1.y + part.p2.y) / 2 };
    if (part._bbox)
      return { x: (part._bbox.x1 + part._bbox.x2) / 2,
               y: (part._bbox.y1 + part._bbox.y2) / 2 };
    var pins = pinsByPart || [];
    if (!pins.length) return null;
    var sx = 0, sy = 0;
    pins.forEach(function (p) { sx += p.x; sy += p.y; });
    return { x: sx / pins.length, y: sy / pins.length };
  }

  /* Componentes ao redor de um ponto, ordenados pelo pino mais perto.
   * opts: {radiusMm, side ('top'|'bottom'|'' = os dois), excludePart,
   *        limit}. Sem escala conhecida, radiusMm vira raio em unidades
   * (radiusMm * 1000) só como corte generoso — a distância exibida
   * continua honesta em "un.". */
  function nearbyParts(board, point, opts) {
    opts = opts || {};
    if (!board || !point || !isFinite(point.x) || !isFinite(point.y)) return [];
    var mm = mmPerUnit(board.format);
    var radiusUnits = mm ? (opts.radiusMm || 15) / mm
                         : (opts.radiusMm || 15) * 1000;
    var pinsByPart = {};
    (board.pins || []).forEach(function (pin, i) {
      if (!pinsByPart[pin.part]) pinsByPart[pin.part] = [];
      pinsByPart[pin.part].push(pin);
      pin._idx = i;
    });
    var out = [];
    (board.parts || []).forEach(function (part, i) {
      if (i === opts.excludePart) return;
      if (opts.side && part.side && part.side !== 'both' &&
          part.side !== opts.side) return;
      var pins = pinsByPart[i] || [];
      var center = partCenter(board, part, pins);
      if (!center) return;
      var nearest = null, nearestDist = Infinity;
      pins.forEach(function (pin) {
        var d = Math.hypot(pin.x - point.x, pin.y - point.y);
        if (d < nearestDist) { nearestDist = d; nearest = pin; }
      });
      var centerDist = Math.hypot(center.x - point.x, center.y - point.y);
      var dist = pins.length ? nearestDist : centerDist;
      if (dist > radiusUnits) return;
      out.push({
        part: i, name: part.name, value: part.value || '',
        side: part.side || '', pinCount: pins.length,
        distance: dist, centerDistance: centerDist,
        nearestPin: nearest ? String(nearest.name == null ? '' : nearest.name) : '',
        nearestNet: nearest ? (nearest.net || '') : '',
        distanceLabel: formatDistance(dist, board.format)
      });
    });
    out.sort(function (a, b) { return a.distance - b.distance; });
    return out.slice(0, opts.limit > 0 ? opts.limit : 30);
  }

  /* ---------- textos p/ copiar ---------- */
  function pinSortKey(name) {
    var s = String(name == null ? '' : name);
    var n = parseInt(s, 10);
    return isNaN(n) ? [1, s] : [0, n, s];
  }
  function cmpPin(a, b) {
    var ka = pinSortKey(a), kb = pinSortKey(b);
    if (ka[0] !== kb[0]) return ka[0] - kb[0];
    if (ka[0] === 0 && ka[1] !== kb[1]) return ka[1] - kb[1];
    return String(ka[ka.length - 1]).localeCompare(String(kb[kb.length - 1]));
  }
  function pinoutText(board, partIndex) {
    var part = board && board.parts && board.parts[partIndex];
    if (!part) return '';
    var pins = (board.pins || []).filter(function (p) { return p.part === partIndex; });
    pins.sort(function (a, b) { return cmpPin(a.name, b.name); });
    var lines = [part.name +
      (part.value ? ' (' + part.value + ')' : '') +
      (part.side ? ' — lado ' + (part.side === 'bottom' ? 'inferior' : 'superior') : '') +
      ' — ' + pins.length + ' pinos'];
    pins.forEach(function (p) {
      lines.push('  pino ' + (p.name == null ? '?' : p.name) + ' → ' +
        (p.net || '(sem rede)'));
    });
    return lines.join('\n');
  }
  function netText(board, netName) {
    if (!board || !netName) return '';
    var hits = [];
    (board.pins || []).forEach(function (p) {
      if (p.net !== netName) return;
      var part = board.parts[p.part];
      hits.push((part ? part.name : '?') + '.' + (p.name == null ? '?' : p.name));
    });
    hits.sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); });
    return 'Rede ' + netName + ' — ' + hits.length + ' pinos\n  ' +
      hits.join(', ');
  }

  return {
    createHistory: createHistory,
    sanitizeFavorites: sanitizeFavorites,
    isFavorite: isFavorite,
    toggleFavorite: toggleFavorite,
    mmPerUnit: mmPerUnit,
    formatDistance: formatDistance,
    nearbyParts: nearbyParts,
    pinoutText: pinoutText,
    netText: netText
  };
});
