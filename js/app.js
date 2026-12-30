/* BoardViewer Plus — interface e renderização (código original) */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('board'), ctx = canvas.getContext('2d');

  var state = {
    board: null, fileName: '',
    side: 'top',            // lado visível: 'top' | 'bottom'
    rotation: 0,            // 0, 90, 180, 270
    scale: 1, ox: 0, oy: 0, // transformação mundo->tela
    bounds: null,
    selPart: -1, selPin: -1, selNet: '',
    measure: false, measurePins: [],
    tab: 'parts',
    nets: []                // [{name, pins:[idx]}]
  };

  /* ---------- placa de demonstração ---------- */
  function demoBoard() {
    var parts = [], pins = [];
    function chip(name, x, y, w, h, side, rows, cols, netFn) {
      var idx = parts.length;
      parts.push({ name: name, side: side, type: 'SMD', p1: { x: x, y: y }, p2: { x: x + w, y: y + h } });
      var n = 1;
      for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
        var px = cols === 1 ? x + w / 2 : x + 250 + (w - 500) * c / (cols - 1);
        var py = rows === 1 ? y + h / 2 : y + 250 + (h - 500) * r / (rows - 1);
        pins.push({ x: px, y: py, net: netFn(n), side: side, name: String(n), part: idx, radius: 90 });
        n++;
      }
    }
    function twoPin(name, x, y, side, netA, netB, value) {
      var idx = parts.length;
      parts.push({ name: name, side: side, type: 'SMD', value: value || '', p1: { x: x, y: y }, p2: { x: x + 700, y: y + 400 } });
      pins.push({ x: x + 130, y: y + 200, net: netA, side: side, name: '1', part: idx });
      pins.push({ x: x + 570, y: y + 200, net: netB, side: side, name: '2', part: idx });
    }
    var nets = ['GND', 'VCC3V3', 'VCC5V', 'SDA', 'SCL', 'USB_DP', 'USB_DM', 'TX', 'RX', 'CLK_25M', 'RESET#', 'PPBUS_G3H'];
    chip('U1', 1200, 1400, 3200, 3200, 'top', 6, 6, function (n) { return nets[n % nets.length]; });
    chip('U2', 5600, 1200, 2200, 1600, 'top', 4, 5, function (n) { return nets[(n + 3) % nets.length]; });
    chip('J1', 900, 5600, 3000, 900, 'top', 1, 8, function (n) { return ['GND', 'USB_DP', 'USB_DM', 'VCC5V', 'GND', 'SDA', 'SCL', 'GND'][n - 1]; });
    chip('U3', 6200, 4200, 1800, 1800, 'bottom', 4, 4, function (n) { return nets[(n + 6) % nets.length]; });
    twoPin('R1', 4800, 3400, 'top', 'VCC3V3', 'SDA', '4.7k');
    twoPin('R2', 4800, 4000, 'top', 'VCC3V3', 'SCL', '4.7k');
    twoPin('C1', 8600, 1400, 'top', 'VCC5V', 'GND', '10uF');
    twoPin('C2', 8600, 2100, 'top', 'PPBUS_G3H', 'GND', '22uF');
    twoPin('L1', 8400, 3400, 'top', 'PPBUS_G3H', 'VCC5V', '2.2uH');
    twoPin('D1', 4600, 5600, 'bottom', 'GND', 'RESET#');
    twoPin('Q1', 5800, 6400, 'bottom', 'GND', 'CLK_25M');
    twoPin('R10', 1200, 4200, 'bottom', 'TX', 'RX');
    return {
      format: 'DEMO',
      outline: [{ x: 0, y: 0 }, { x: 10200, y: 0 }, { x: 10200, y: 7600 }, { x: 9200, y: 7600 },
                { x: 9200, y: 8200 }, { x: 0, y: 8200 }],
      parts: parts, pins: pins,
      nails: [
        { probe: '1', x: 500, y: 500, net: 'GND', side: 'top' },
        { probe: '2', x: 9700, y: 500, net: 'PPBUS_G3H', side: 'top' },
        { probe: '3', x: 500, y: 7700, net: 'VCC3V3', side: 'bottom' }
      ]
    };
  }

  /* ---------- utilidades ---------- */
  function toast(msg, ok, actionLabel, actionFn) {
    var t = $('toast');
    t.textContent = msg; t.className = 'toast' + (ok ? ' ok' : ''); t.hidden = false;
    if (actionLabel && actionFn) {
      var btn = document.createElement('button');
      btn.type = 'button'; btn.textContent = actionLabel;
      btn.addEventListener('click', function () { t.hidden = true; actionFn(); });
      t.appendChild(btn);
    }
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.hidden = true; }, actionLabel ? 12000 : 4500);
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function computeBounds(b) {
    var xs = [], ys = [];
    b.outline.forEach(function (p) { xs.push(p.x); ys.push(p.y); });
    b.pins.forEach(function (p) { xs.push(p.x); ys.push(p.y); });
    if (!xs.length) return { minX: 0, minY: 0, maxX: 100, maxY: 100 };
    return { minX: Math.min.apply(null, xs), minY: Math.min.apply(null, ys),
             maxX: Math.max.apply(null, xs), maxY: Math.max.apply(null, ys) };
  }
  function indexNets() {
    var map = {};
    state.board.pins.forEach(function (p, i) {
      if (!p.net) return;
      (map[p.net] = map[p.net] || []).push(i);
    });
    state.nets = Object.keys(map).sort().map(function (n) { return { name: n, pins: map[n] }; });
  }
  function partPins(i) {
    var out = [];
    state.board.pins.forEach(function (p, idx) { if (p.part === i) out.push(idx); });
    return out;
  }
  function visibleSide(side) {
    return side === 'both' || side === state.side || $('showOther').checked;
  }

  /* ---------- transformação de coordenadas ---------- */
  // mundo (x direita, y cima) -> placa orientada (flip/rotação) -> tela
  function orient(p) {
    var b = state.bounds, x = p.x, y = p.y;
    if (state.side === 'bottom') x = b.minX + b.maxX - x; // espelho ao virar
    var cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
    var dx = x - cx, dy = y - cy, rx, ry;
    switch (state.rotation) {
      case 90:  rx = -dy; ry = dx; break;
      case 180: rx = -dx; ry = -dy; break;
      case 270: rx = dy;  ry = -dx; break;
      default:  rx = dx;  ry = dy;
    }
    return { x: cx + rx, y: cy + ry };
  }
  function toScreen(p) {
    var o = orient(p);
    return { x: state.ox + o.x * state.scale, y: state.oy - o.y * state.scale };
  }
  function fit() {
    if (!state.board) return;
    var r = canvas.getBoundingClientRect();
    var pts = state.board.outline.length ? state.board.outline : state.board.pins;
    var os = pts.map(orient);
    var xs = os.map(function (p) { return p.x; }), ys = os.map(function (p) { return p.y; });
    var w = Math.max.apply(null, xs) - Math.min.apply(null, xs) || 1;
    var h = Math.max.apply(null, ys) - Math.min.apply(null, ys) || 1;
    state.scale = Math.min(r.width / w, r.height / h) * 0.92;
    var cx = (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2;
    var cy = (Math.min.apply(null, ys) + Math.max.apply(null, ys)) / 2;
    state.ox = r.width / 2 - cx * state.scale;
    state.oy = r.height / 2 + cy * state.scale;
    draw();
  }
  function centerOn(p) {
    var r = canvas.getBoundingClientRect(), o = orient(p);
    state.ox = r.width / 2 - o.x * state.scale;
    state.oy = r.height / 2 + o.y * state.scale;
  }

  function isGroundNet(net) {
    return /^(GND|AGND|DGND|PGND|VSS|GROUND|EARTH|CHASSIS)/i.test(net || '');
  }
  function isPowerNet(net) {
    return /^(VCC|VDD|VBAT|VIN|VOUT|PP[A-Z0-9_]*|\+?\d+V\d*|PWR|POWER|AVDD|DVDD)/i.test(net || '');
  }
  function pinLabel(i) {
    var pin = state.board.pins[i];
    var pn = pin.part >= 0 && state.board.parts[pin.part] ? state.board.parts[pin.part].name : '?';
    return pn + '.' + (pin.name || '');
  }
  function fmtDist(a, b) {
    var d = Math.hypot(a.x - b.x, a.y - b.y);
    var scaled = /BVR|BDV|CAD|GenCAD/.test(state.board.format); // unidades ~µm
    if (scaled) return (d / 1000).toFixed(2) + ' mm (' + Math.round(d) + ' un.)';
    if (/^(FZ|CAE)$/.test(state.board.format)) // coordenadas em thou
      return (d * 0.0254).toFixed(2) + ' mm (' + Math.round(d) + ' thou)';
    return Math.round(d) + ' un. do arquivo';
  }

  /* ---------- desenho ---------- */
  function resize() {
    var r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, r.width * dpr);
    canvas.height = Math.max(1, r.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }
  function draw() {
    var r = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, r.width, r.height);
    if (!state.board) { $('hud').textContent = ''; return; }
    var b = state.board;

    // contorno da placa
    if (b.outline.length > 2) {
      ctx.beginPath();
      b.outline.forEach(function (p, i) {
        var s = toScreen(p);
        if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
      });
      ctx.closePath();
      var grad = ctx.createLinearGradient(0, 0, r.width, r.height);
      grad.addColorStop(0, state.side === 'top' ? '#0e4d39' : '#123a4d');
      grad.addColorStop(1, state.side === 'top' ? '#093527' : '#0c2a3a');
      ctx.fillStyle = grad; ctx.fill();
      ctx.strokeStyle = '#2ee6a8'; ctx.lineWidth = 1.6; ctx.stroke();
    }

    var netPins = {};
    if (state.selNet) {
      var net = state.nets.filter(function (n) { return n.name === state.selNet; })[0];
      if (net) net.pins.forEach(function (i) { netPins[i] = true; });
    }

    // componentes
    b.parts.forEach(function (part, i) {
      if (!part.p1 || !part.p2 || !visibleSide(part.side)) return;
      var a = toScreen(part.p1), c = toScreen(part.p2);
      var x = Math.min(a.x, c.x), y = Math.min(a.y, c.y);
      var w = Math.abs(c.x - a.x), h = Math.abs(c.y - a.y);
      var pad = Math.max(2, Math.min(10, state.scale * 60));
      x -= pad; y -= pad; w += pad * 2; h += pad * 2;
      var other = part.side !== 'both' && part.side !== state.side;
      var sel = i === state.selPart;
      ctx.fillStyle = sel ? 'rgba(255,209,102,.28)' : other ? 'rgba(139,152,169,.10)' : 'rgba(10,16,22,.55)';
      ctx.strokeStyle = sel ? '#ffd166' : other ? 'rgba(139,152,169,.5)' : '#9fb4c7';
      ctx.lineWidth = sel ? 2.2 : 1.1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, 4); else ctx.rect(x, y, w, h);
      ctx.fill(); ctx.stroke();
      if ($('showLabels').checked && w > 26 && h > 14) {
        ctx.fillStyle = sel ? '#ffd166' : '#dbe7f3';
        ctx.font = '600 ' + Math.max(10, Math.min(15, w / 4)) + 'px system-ui';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(part.name, x + w / 2, y + h / 2);
      }
    });

    // pinos
    if ($('showPins').checked) {
      b.pins.forEach(function (pin, i) {
        if (!visibleSide(pin.side)) return;
        var s = toScreen(pin);
        if (s.x < -30 || s.y < -30 || s.x > r.width + 30 || s.y > r.height + 30) return;
        var inNet = !!netPins[i], sel = i === state.selPin;
        var rad = pin.radius ? Math.max(2.2, Math.min(16, pin.radius * state.scale))
                             : Math.max(2.2, Math.min(7, state.scale * 90));
        if (inNet || sel) { // halo da rede/seleção
          ctx.beginPath(); ctx.arc(s.x, s.y, rad * 2.6, 0, 7);
          ctx.fillStyle = sel ? 'rgba(239,71,111,.35)' : 'rgba(255,209,102,.30)';
          ctx.fill();
        }
        ctx.beginPath(); ctx.arc(s.x, s.y, sel ? rad * 1.35 : rad, 0, 7);
        ctx.fillStyle = sel ? '#ef476f' : inNet ? '#ffd166'
          : isGroundNet(pin.net) ? '#4ade80'
          : isPowerNet(pin.net) ? '#f87171'
          : pin.side === 'bottom' ? '#7dd3fc' : '#e8eef4';
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 1; ctx.stroke();
        if ((inNet || sel || i === state.selPin) && state.scale > 0.02) {
          ctx.fillStyle = '#fff'; ctx.font = '11px system-ui';
          ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
          var partName = pin.part >= 0 && b.parts[pin.part] ? b.parts[pin.part].name : '?';
          ctx.fillText(partName + '.' + (pin.name || ''), s.x + rad + 3, s.y - rad);
        }
      });
    }

    // test points (nails)
    b.nails.forEach(function (n) {
      if (!visibleSide(n.side)) return;
      var s = toScreen(n), rad = Math.max(3, Math.min(8, state.scale * 110));
      ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, 7);
      ctx.strokeStyle = state.selNet && n.net === state.selNet ? '#ffd166' : '#2ee6a8';
      ctx.lineWidth = 1.6; ctx.stroke();
      ctx.beginPath(); ctx.arc(s.x, s.y, 1.8, 0, 7); ctx.fillStyle = '#2ee6a8'; ctx.fill();
    });

    if (state.measurePins.length) {
      var mp = state.measurePins.map(function (i) { return toScreen(b.pins[i]); });
      ctx.strokeStyle = '#f472b6'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(mp[0].x, mp[0].y);
      if (mp[1]) ctx.lineTo(mp[1].x, mp[1].y);
      ctx.stroke(); ctx.setLineDash([]);
      mp.forEach(function (pt) {
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 9, 0, 7);
        ctx.strokeStyle = '#f472b6'; ctx.stroke();
      });
      if (mp[1]) {
        ctx.fillStyle = '#f472b6'; ctx.font = 'bold 13px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(fmtDist(b.pins[state.measurePins[0]], b.pins[state.measurePins[1]]),
          (mp[0].x + mp[1].x) / 2, (mp[0].y + mp[1].y) / 2 - 10);
      }
    }

    $('hud').textContent = state.fileName + ' · ' + b.format + ' · lado ' +
      (state.side === 'top' ? 'superior (top)' : 'inferior (bottom)') +
      ' · ' + b.parts.length + ' componentes · ' + b.pins.length + ' pinos · ' +
      state.nets.length + ' redes' + (state.selNet ? ' · rede: ' + state.selNet : '') +
      (state.measure ? ' · MODO MEDIR: clique em 2 pinos' : '');
  }

  /* ---------- seleção e detalhes ---------- */
  function selectPart(i, center) {
    state.selPart = i; state.selPin = -1;
    if (i >= 0) {
      var part = state.board.parts[i];
      if (part.side !== 'both' && part.side !== state.side) setSide(part.side);
      if (center && part.p1 && part.p2)
        centerOn({ x: (part.p1.x + part.p2.x) / 2, y: (part.p1.y + part.p2.y) / 2 });
    }
    renderDetails(); renderList(); draw();
  }
  function selectPin(i, center) {
    state.selPin = i;
    if (i >= 0) {
      var pin = state.board.pins[i];
      state.selPart = pin.part;
      state.selNet = pin.net || '';
      if (pin.side !== 'both' && pin.side !== state.side) setSide(pin.side);
      if (center) centerOn(pin);
    }
    renderDetails(); renderList(); draw();
  }
  function selectNet(name, center) {
    state.selNet = name; state.selPin = -1;
    var net = state.nets.filter(function (n) { return n.name === name; })[0];
    if (net && net.pins.length) {
      var first = state.board.pins[net.pins[0]];
      state.selPart = first.part;
      if (first.side !== 'both' && first.side !== state.side) setSide(first.side);
      if (center) centerOn(first);
    }
    renderDetails(); renderList(); draw();
  }
  function clearSelection() {
    state.selPart = -1; state.selPin = -1; state.selNet = '';
    renderDetails(); renderList(); draw();
  }

  function renderDetails() {
    var el = $('details'), b = state.board;
    if (!b) { el.innerHTML = '<p class="muted">Abra um arquivo ou a placa demo.</p>'; return; }
    var html = '';
    if (state.selPin >= 0) {
      var pin = b.pins[state.selPin];
      var pn = pin.part >= 0 && b.parts[pin.part] ? b.parts[pin.part].name : '(sem componente)';
      html += '<h3>' + esc(pn) + ' · pino ' + esc(pin.name || '?') + '</h3><table>' +
        '<tr><td>Rede (net)</td><td><strong>' + esc(pin.net || '—') + '</strong></td></tr>' +
        '<tr><td>Lado</td><td>' + esc(pin.side) + '</td></tr>' +
        '<tr><td>Posição</td><td>' + Math.round(pin.x) + ', ' + Math.round(pin.y) + '</td></tr>' +
        (pin.radius ? '<tr><td>Diâmetro do pad</td><td>' + Math.round(pin.radius * 2) + ' un.</td></tr>' : '') +
        '</table>';
    }
    if (state.selPart >= 0 && b.parts[state.selPart]) {
      var part = b.parts[state.selPart], idxs = partPins(state.selPart);
      html += '<h3>' + esc(part.name) + '</h3><table>' +
        '<tr><td>Lado</td><td>' + esc(part.side) + '</td></tr>' +
        '<tr><td>Tipo</td><td>' + esc(part.type || 'SMD') + '</td></tr>' +
        (part.value ? '<tr><td>Valor</td><td><strong>' + esc(part.value) + '</strong></td></tr>' : '') +
        '<tr><td>Pinos</td><td>' + idxs.length + '</td></tr></table>' +
        '<table class="pin-table"><tr><td><strong>Pino</strong></td><td><strong>Rede</strong></td></tr>' +
        idxs.map(function (i) {
          var p = b.pins[i];
          return '<tr data-pin="' + i + '"' + (i === state.selPin ? ' class="sel"' : '') +
            '><td>' + esc(p.name || i) + '</td><td>' + esc(p.net || '—') + '</td></tr>';
        }).join('') + '</table>';
    }
    if (state.selNet) {
      var net = state.nets.filter(function (n) { return n.name === state.selNet; })[0];
      if (net) {
        html += '<h3>Rede ' + esc(net.name) + '</h3><p class="muted">' + net.pins.length +
          ' pino(s) destacado(s) na placa:</p><table class="pin-table">' +
          net.pins.map(function (i) {
            var p = b.pins[i];
            var pn2 = p.part >= 0 && b.parts[p.part] ? b.parts[p.part].name : '?';
            return '<tr data-pin="' + i + '"' + (i === state.selPin ? ' class="sel"' : '') +
              '><td>' + esc(pn2) + '.' + esc(p.name || '') + '</td><td>' + esc(p.side) + '</td></tr>';
          }).join('') + '</table>';
      }
    }
    el.innerHTML = html || '<p class="muted">Clique num componente ou pino da placa, ou busque pelo nome/rede.</p>';
    el.querySelectorAll('[data-pin]').forEach(function (row) {
      row.addEventListener('click', function () { selectPin(+row.dataset.pin, true); });
    });
  }

  /* ---------- listas laterais ---------- */
  function renderList() {
    var ul = $('itemList'), b = state.board;
    $('partCount').textContent = b ? '(' + b.parts.length + ')' : '';
    $('netCount').textContent = b ? '(' + state.nets.length + ')' : '';
    if (!b) { ul.innerHTML = ''; return; }
    var q = $('listFilter').value.trim().toLowerCase();
    var items = state.tab === 'parts'
      ? b.parts.map(function (p, i) {
          return { label: p.name, meta: (p.value ? p.value + ' · ' : '') + p.side + ' · ' + partPins(i).length + ' pinos',
                   sel: i === state.selPart, act: function () { selectPart(i, true); } };
        })
      : state.nets.map(function (n) {
          return { label: n.name, meta: (isGroundNet(n.name) ? '⏚ GND · ' : isPowerNet(n.name) ? '⚡ alimentação · ' : '') + n.pins.length + ' pinos',
                   sel: n.name === state.selNet, act: function () { selectNet(n.name, true); } };
        });
    ul.innerHTML = '';
    items.filter(function (it) { return !q || it.label.toLowerCase().indexOf(q) !== -1; })
      .slice(0, 800)
      .forEach(function (it) {
        var li = document.createElement('li');
        if (it.sel) li.className = 'selected';
        li.innerHTML = '<span>' + esc(it.label) + '</span><span class="meta">' + esc(it.meta) + '</span>';
        li.addEventListener('click', it.act);
        ul.appendChild(li);
      });
  }

  /* ---------- busca ---------- */
  function renderSearch() {
    var box = $('searchResults'), q = $('search').value.trim().toLowerCase();
    if (!state.board || q.length < 1) { box.hidden = true; return; }
    var out = [];
    state.board.parts.forEach(function (p, i) {
      if (p.name.toLowerCase().indexOf(q) !== -1)
        out.push({ label: p.name, tag: 'componente', cls: '', act: function () { selectPart(i, true); } });
    });
    state.nets.forEach(function (n) {
      if (n.name.toLowerCase().indexOf(q) !== -1)
        out.push({ label: n.name, tag: 'rede · ' + n.pins.length + ' pinos', cls: ' net',
                   act: function () { selectNet(n.name, true); } });
    });
    out.sort(function (a, c) {
      return (a.label.toLowerCase() === q ? -1 : 0) - (c.label.toLowerCase() === q ? -1 : 0);
    });
    box.innerHTML = '';
    if (!out.length) {
      box.innerHTML = '<button type="button">Nada encontrado para “' + esc(q) + '”</button>';
    }
    out.slice(0, 30).forEach(function (it) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.innerHTML = '<span>' + esc(it.label) + '</span><span class="tag' + it.cls + '">' + esc(it.tag) + '</span>';
      btn.addEventListener('click', function () { box.hidden = true; it.act(); });
      box.appendChild(btn);
    });
    box.hidden = false;
  }

  /* ---------- carregar placa ---------- */
  function loadBoard(board, name) {
    state.board = board; state.fileName = name;
    state.bounds = computeBounds(board);
    state.side = 'top'; state.rotation = 0;
    state.selPart = -1; state.selPin = -1; state.selNet = '';
    state.measure = false; state.measurePins = [];
    var mb = $('measureBtn'); if (mb) mb.classList.remove('active');
    indexNets();
    $('sideLabel').textContent = 'Topo';
    $('dropHint').style.display = 'none';
    $('fileInfo').textContent = name + ' — ' + board.format + ' · ' +
      board.parts.length + ' componentes · ' + board.pins.length + ' pinos';
    renderDetails(); renderList(); fit();
  }
  /* ---------- chave FZ/CAE (fica só neste navegador) ---------- */
  var pendingFile = null; // arquivo .fz esperando a chave ser salva
  function storedKey(name) {
    try { return localStorage.getItem('boardviewerplus.' + name) || ''; }
    catch (e) { return ''; }
  }
  function keyStatus(inputId, statusId, kind) {
    var el = $(statusId), raw = $(inputId).value.trim();
    if (!raw) { el.textContent = ''; el.className = 'key-status'; return true; }
    try {
      var key = window.BoardParser.parseFZKey(raw);
      var ok = window.BoardParser.checkFZKey(key, kind);
      el.textContent = ok ? '✔ 44 valores, paridade confere.'
        : '✖ 44 valores, mas a paridade não confere — chave errada ou incompleta.';
      el.className = 'key-status ' + (ok ? 'ok' : 'bad');
      return ok;
    } catch (e) {
      el.textContent = '✖ ' + e.message;
      el.className = 'key-status bad';
      return false;
    }
  }
  function openSettings() {
    $('fzKeyInput').value = storedKey('fzKey');
    $('caeKeyInput').value = storedKey('caeKey');
    keyStatus('fzKeyInput', 'fzKeyStatus', 'fz');
    keyStatus('caeKeyInput', 'caeKeyStatus', 'cae');
    $('settings').hidden = false;
    $('fzKeyInput').focus();
  }
  function closeSettings() { $('settings').hidden = true; }
  $('settingsBtn').addEventListener('click', openSettings);
  $('closeSettingsBtn').addEventListener('click', closeSettings);
  $('settings').addEventListener('click', function (e) {
    if (e.target === $('settings')) closeSettings();
  });
  $('fzKeyInput').addEventListener('input', function () {
    keyStatus('fzKeyInput', 'fzKeyStatus', 'fz');
  });
  $('caeKeyInput').addEventListener('input', function () {
    keyStatus('caeKeyInput', 'caeKeyStatus', 'cae');
  });
  $('saveKeysBtn').addEventListener('click', function () {
    var okFz = keyStatus('fzKeyInput', 'fzKeyStatus', 'fz');
    var okCae = keyStatus('caeKeyInput', 'caeKeyStatus', 'cae');
    if (!okFz || !okCae) {
      toast('Chave não salva: confira os valores marcados em vermelho.');
      return;
    }
    try {
      localStorage.setItem('boardviewerplus.fzKey', $('fzKeyInput').value.trim());
      localStorage.setItem('boardviewerplus.caeKey', $('caeKeyInput').value.trim());
    } catch (e) { /* navegador sem localStorage: vale só nesta sessão */ }
    closeSettings();
    toast('Chave salva neste navegador.', true);
    if (pendingFile) { var f = pendingFile; pendingFile = null; openFile(f); }
  });
  $('clearKeysBtn').addEventListener('click', function () {
    try {
      localStorage.removeItem('boardviewerplus.fzKey');
      localStorage.removeItem('boardviewerplus.caeKey');
    } catch (e) { /* idem */ }
    $('fzKeyInput').value = ''; $('caeKeyInput').value = '';
    keyStatus('fzKeyInput', 'fzKeyStatus', 'fz');
    keyStatus('caeKeyInput', 'caeKeyStatus', 'cae');
    toast('Chaves apagadas deste navegador.', true);
  });

  function openFile(file) {
    file.arrayBuffer().then(function (buf) {
      return window.BoardParser.parseBoardAsync(new Uint8Array(buf), file.name, {
        fzKey: storedKey('fzKey'), caeKey: storedKey('caeKey')
      });
    }).then(function (board) {
      pendingFile = null;
      loadBoard(board, file.name);
      toast('Arquivo aberto: ' + file.name + ' (' + board.format + ')', true);
    }).catch(function (e) {
      if (e && /^FZ_KEY_|^FZ_DECRYPT/.test(e.code || '')) {
        pendingFile = file;
        toast('Não consegui abrir “' + file.name + '”: ' + e.message,
          false, 'Colar a chave', openSettings);
      } else {
        toast('Não consegui abrir “' + file.name + '”: ' + e.message);
      }
    });
  }

  function setSide(side) {
    state.side = side;
    $('sideLabel').textContent = side === 'top' ? 'Topo' : 'Baixo';
  }

  /* ---------- eventos ---------- */
  $('fileInput').addEventListener('change', function (e) {
    if (e.target.files[0]) openFile(e.target.files[0]);
    e.target.value = '';
  });
  $('demoBtn').addEventListener('click', function () {
    loadBoard(demoBoard(), 'placa-demo (embutida)');
    toast('Placa de demonstração carregada. Busque por U1 ou GND!', true);
  });
  $('flipBtn').addEventListener('click', function () {
    setSide(state.side === 'top' ? 'bottom' : 'top'); draw();
  });
  $('rotateBtn').addEventListener('click', function () {
    state.rotation = (state.rotation + 90) % 360; fit();
  });
  $('fitBtn').addEventListener('click', fit);
  function setMeasure(on) {
    state.measure = on; state.measurePins = [];
    $('measureBtn').classList.toggle('active', on);
    toast(on ? 'Modo medir ligado: clique em dois pinos.' : 'Modo medir desligado.', true);
    draw();
  }
  $('measureBtn').addEventListener('click', function () { setMeasure(!state.measure); });
  function downloadCSV(name, rows) {
    var csv = rows.map(function (r) {
      return r.map(function (c) {
        c = String(c == null ? '' : c);
        return /[",;\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c;
      }).join(';');
    }).join('\r\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  $('csvPartsBtn').addEventListener('click', function () {
    if (!state.board) return;
    var rows = [['componente', 'valor', 'lado', 'tipo', 'pinos', 'redes']];
    state.board.parts.forEach(function (part, i) {
      var idxs = partPins(i);
      var nets = {};
      idxs.forEach(function (j) { if (state.board.pins[j].net) nets[state.board.pins[j].net] = 1; });
      rows.push([part.name, part.value || '', part.side, part.type || 'SMD',
                 idxs.length, Object.keys(nets).sort().join(', ')]);
    });
    downloadCSV('componentes.csv', rows);
    toast('Lista de componentes exportada (componentes.csv).', true);
  });
  $('csvNetsBtn').addEventListener('click', function () {
    if (!state.board) return;
    var rows = [['rede', 'tipo', 'pinos', 'componentes']];
    state.nets.forEach(function (n) {
      var comps = {};
      n.pins.forEach(function (j) {
        var pin = state.board.pins[j];
        if (pin.part >= 0 && state.board.parts[pin.part])
          comps[state.board.parts[pin.part].name + '.' + (pin.name || '')] = 1;
      });
      rows.push([n.name, isGroundNet(n.name) ? 'GND' : isPowerNet(n.name) ? 'alimentação' : '',
                 n.pins.length, Object.keys(comps).sort().join(', ')]);
    });
    downloadCSV('redes.csv', rows);
    toast('Lista de redes exportada (redes.csv).', true);
  });
  ['showLabels', 'showPins', 'showOther'].forEach(function (id) {
    $(id).addEventListener('change', draw);
  });
  $('tabParts').addEventListener('click', function () { setTab('parts'); });
  $('tabNets').addEventListener('click', function () { setTab('nets'); });
  function setTab(tab) {
    state.tab = tab;
    $('tabParts').classList.toggle('active', tab === 'parts');
    $('tabNets').classList.toggle('active', tab === 'nets');
    renderList();
  }
  $('listFilter').addEventListener('input', renderList);
  $('search').addEventListener('input', renderSearch);
  $('search').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      var first = $('searchResults').querySelector('button');
      if (first) first.click();
    }
    if (e.key === 'Escape') $('searchResults').hidden = true;
  });
  document.addEventListener('click', function (e) {
    if (!$('searchResults').contains(e.target) && e.target !== $('search'))
      $('searchResults').hidden = true;
  });

  // arrastar e soltar
  ['dragenter', 'dragover'].forEach(function (ev) {
    document.addEventListener(ev, function (e) { e.preventDefault(); document.body.classList.add('dragover'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    document.addEventListener(ev, function (e) { e.preventDefault(); document.body.classList.remove('dragover'); });
  });
  document.addEventListener('drop', function (e) {
    var f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) openFile(f);
  });

  // pan / zoom / clique
  var drag = null;
  canvas.addEventListener('pointerdown', function (e) {
    drag = { x: e.clientX, y: e.clientY, ox: state.ox, oy: state.oy, moved: false };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    state.ox = drag.ox + dx; state.oy = drag.oy + dy;
    draw();
  });
  canvas.addEventListener('pointerup', function (e) {
    canvas.classList.remove('dragging');
    if (drag && !drag.moved && state.board) pick(e);
    drag = null;
  });
  function pick(e) {
    var r = canvas.getBoundingClientRect();
    var mx = e.clientX - r.left, my = e.clientY - r.top;
    var best = -1, bestD = 16;
    state.board.pins.forEach(function (pin, i) {
      if (!visibleSide(pin.side)) return;
      var s = toScreen(pin), d = Math.hypot(s.x - mx, s.y - my);
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best >= 0) {
      if (state.measure) {
        if (state.measurePins.length >= 2) state.measurePins = [];
        state.measurePins.push(best);
        selectPin(best, false);
        if (state.measurePins.length === 2)
          toast('Distância ' + pinLabel(state.measurePins[0]) + ' ↔ ' +
            pinLabel(state.measurePins[1]) + ': ' +
            fmtDist(state.board.pins[state.measurePins[0]], state.board.pins[state.measurePins[1]]), true);
        draw();
        return;
      }
      selectPin(best, false); return;
    }
    // componente sob o cursor (menor caixa que contém o ponto)
    var bestPart = -1, bestArea = Infinity;
    state.board.parts.forEach(function (part, i) {
      if (!part.p1 || !part.p2 || !visibleSide(part.side)) return;
      var a = toScreen(part.p1), c = toScreen(part.p2);
      var x1 = Math.min(a.x, c.x) - 4, x2 = Math.max(a.x, c.x) + 4;
      var y1 = Math.min(a.y, c.y) - 4, y2 = Math.max(a.y, c.y) + 4;
      if (mx >= x1 && mx <= x2 && my >= y1 && my <= y2) {
        var area = (x2 - x1) * (y2 - y1);
        if (area < bestArea) { bestArea = area; bestPart = i; }
      }
    });
    if (bestPart >= 0) selectPart(bestPart, false);
    else clearSelection();
  }
  function zoomAt(mx, my, factor) {
    var ns = Math.min(5, Math.max(0.0005, state.scale * factor));
    var k = ns / state.scale;
    state.ox = mx - (mx - state.ox) * k;
    state.oy = my - (my - state.oy) * k;
    state.scale = ns;
    draw();
  }
  canvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    var r = canvas.getBoundingClientRect();
    zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.15 : 1 / 1.15);
  }, { passive: false });
  $('zoomIn').addEventListener('click', function () {
    var r = canvas.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1.3);
  });
  $('zoomOut').addEventListener('click', function () {
    var r = canvas.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1 / 1.3);
  });

  document.addEventListener('keydown', function (e) {
    var tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    var step = 60;
    switch (e.key.toLowerCase()) {
      case ' ': e.preventDefault(); $('flipBtn').click(); break;
      case 'r': $('rotateBtn').click(); break;
      case 'm': setMeasure(!state.measure); break;
      case 'x': fit(); break;
      case '/': e.preventDefault(); $('search').focus(); break;
      case 'escape': state.measurePins = []; clearSelection(); break;
      case 'w': case 'arrowup': state.oy += step; draw(); break;
      case 's': case 'arrowdown': state.oy -= step; draw(); break;
      case 'a': case 'arrowleft': state.ox += step; draw(); break;
      case 'd': case 'arrowright': state.ox -= step; draw(); break;
      case '+': case '=': $('zoomIn').click(); break;
      case '-': $('zoomOut').click(); break;
    }
  });

  window.addEventListener('resize', resize);
  resize();
  // abre já com a demo para a página nunca nascer vazia
  loadBoard(demoBoard(), 'placa-demo (embutida)');
  $('dropHint').style.display = '';
  $('dropHint').style.opacity = '0';
  $('dropHint').style.transition = 'opacity .2s';
  document.addEventListener('dragover', function () { $('dropHint').style.opacity = '1'; });
  document.addEventListener('dragleave', function () { $('dropHint').style.opacity = '0'; });
  document.addEventListener('drop', function () { $('dropHint').style.opacity = '0'; });
})();
