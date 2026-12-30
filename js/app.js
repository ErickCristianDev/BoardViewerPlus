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
    tab: 'parts', theme: 'green', fitScale: 1, pulse: 0, mouse: null,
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
    state.fitScale = state.scale;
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
  var THEMES = {
    green:  { a: '#14684a', b: '#0a3d2a', edge: '#2ee6a8', silk: 'rgba(235,255,244,.85)', other: 'rgba(180,220,200,.45)' },
    blue:   { a: '#174a7a', b: '#0b2c4d', edge: '#5ec8ff', silk: 'rgba(235,247,255,.88)', other: 'rgba(180,210,240,.45)' },
    black:  { a: '#2b2f36', b: '#13161b', edge: '#9fb4c7', silk: 'rgba(240,244,248,.9)',  other: 'rgba(200,210,220,.4)' },
    red:    { a: '#7a1f24', b: '#470f13', edge: '#ff8a7a', silk: 'rgba(255,240,235,.88)', other: 'rgba(240,190,180,.45)' },
    purple: { a: '#4b2a7a', b: '#2a1547', edge: '#c39bff', silk: 'rgba(247,240,255,.9)',  other: 'rgba(215,195,245,.45)' }
  };
  // sprites de pad com brilho metálico (pré-renderizados: rápido p/ 10 mil pinos)
  var padSprites = {};
  function padSprite(kind) {
    if (padSprites[kind]) return padSprites[kind];
    var c = document.createElement('canvas'); c.width = c.height = 48;
    var g = c.getContext('2d');
    var cols = {
      gold:   ['#fff6cf', '#f7cf5a', '#a8741a'],
      silver: ['#ffffff', '#d3dde6', '#71808f'],
      gnd:    ['#d9ffe4', '#4ade80', '#15803d'],
      pwr:    ['#ffe1e1', '#f87171', '#b91c1c'],
      net:    ['#fff8d6', '#ffd166', '#b45309'],
      sel:    ['#ffe4ec', '#ef476f', '#9d174d']
    }[kind];
    var grad = g.createRadialGradient(17, 15, 3, 24, 24, 23);
    grad.addColorStop(0, cols[0]); grad.addColorStop(0.55, cols[1]); grad.addColorStop(1, cols[2]);
    g.beginPath(); g.arc(24, 24, 22, 0, 7); g.fillStyle = grad; g.fill();
    g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 2; g.stroke();
    g.beginPath(); g.arc(17, 15, 6, 0, 7); g.fillStyle = 'rgba(255,255,255,.55)'; g.fill();
    padSprites[kind] = c; return c;
  }
  var texturePattern = null;
  function boardTexture() {
    if (texturePattern) return texturePattern;
    var c = document.createElement('canvas'); c.width = c.height = 90;
    var g = c.getContext('2d');
    for (var i = 0; i < 260; i++) {
      g.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.045) + ')';
      g.fillRect(Math.random() * 90, Math.random() * 90, 1.3, 1.3);
      g.fillStyle = 'rgba(0,0,0,' + (Math.random() * 0.07) + ')';
      g.fillRect(Math.random() * 90, Math.random() * 90, 1.3, 1.3);
    }
    texturePattern = ctx.createPattern(c, 'repeat');
    return texturePattern;
  }
  function outlinePath(b) {
    ctx.beginPath();
    b.outline.forEach(function (pt, i) {
      var s = toScreen(pt);
      if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    });
    ctx.closePath();
  }
  var pulseRaf = 0;
  function ensurePulse() {
    if (pulseRaf || (!state.selNet && state.selPin < 0 && !state.measurePins.length)) return;
    var tick = function () {
      pulseRaf = 0;
      if (!state.selNet && state.selPin < 0 && !state.measurePins.length) return;
      state.pulse = (performance.now() % 1400) / 1400;
      draw();
    };
    pulseRaf = requestAnimationFrame(tick);
  }

  function draw() {
    var r = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, r.width, r.height);
    if (!state.board) { $('hud').textContent = ''; updateStatus(); return; }
    var b = state.board, th = THEMES[state.theme] || THEMES.green;
    var zoomPct = state.fitScale ? state.scale / state.fitScale : 1;

    // placa como PCB: sombra, solder mask com gradiente + textura, borda com brilho
    if (b.outline.length > 2) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 14;
      outlinePath(b);
      var grad = ctx.createLinearGradient(0, 0, r.width, r.height);
      grad.addColorStop(0, th.a); grad.addColorStop(0.55, th.b); grad.addColorStop(1, th.a);
      ctx.fillStyle = grad; ctx.fill();
      ctx.restore();
      outlinePath(b); ctx.fillStyle = boardTexture(); ctx.fill();
      outlinePath(b);
      ctx.strokeStyle = th.edge; ctx.lineWidth = 2; ctx.stroke();
      ctx.save(); ctx.translate(0, 0); ctx.scale(1, 1);
      outlinePath(b);
      ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 5; ctx.stroke();
      ctx.restore();
      // serigrafia do lado
      var tl = toScreen(b.outline[0]);
      ctx.fillStyle = th.silk; ctx.font = '700 13px system-ui';
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.globalAlpha = 0.75;
      ctx.fillText(state.side === 'top' ? 'TOP' : 'BOT', tl.x + 14, tl.y + 12);
      ctx.globalAlpha = 1;
    }

    var netPins = {}, netList = [];
    if (state.selNet) {
      var net = state.nets.filter(function (n) { return n.name === state.selNet; })[0];
      if (net) net.pins.forEach(function (i) { netPins[i] = true; netList.push(i); });
    }

    // ratsnest: linhas tracejadas ligando os pinos da rede selecionada
    if ($('showRatsnest').checked && netList.length > 1 && netList.length <= 600) {
      var pts = netList.map(function (i) { return toScreen(b.pins[i]); });
      ctx.save();
      ctx.strokeStyle = 'rgba(255,209,102,.75)'; ctx.lineWidth = 1.4;
      ctx.setLineDash([7, 5]); ctx.lineDashOffset = -state.pulse * 24;
      ctx.beginPath();
      // cadeia pelo vizinho mais próximo (sem inventar trilha: é só guia visual)
      var used = [0], left = pts.map(function (_, i) { return i; }).slice(1);
      while (left.length) {
        var last = pts[used[used.length - 1]], bi = 0, bd = Infinity;
        left.forEach(function (idx, k) {
          var d = Math.hypot(pts[idx].x - last.x, pts[idx].y - last.y);
          if (d < bd) { bd = d; bi = k; }
        });
        var nxt = left.splice(bi, 1)[0];
        ctx.moveTo(last.x, last.y); ctx.lineTo(pts[nxt].x, pts[nxt].y);
        used.push(nxt);
      }
      ctx.stroke(); ctx.restore();
    }

    // componentes: corpo escuro + serigrafia + pino 1
    var showLabels = $('showLabels').checked;
    b.parts.forEach(function (part, i) {
      if (!part.p1 || !part.p2 || !visibleSide(part.side)) return;
      var a = toScreen(part.p1), c = toScreen(part.p2);
      var x = Math.min(a.x, c.x), y = Math.min(a.y, c.y);
      var w = Math.abs(c.x - a.x), h = Math.abs(c.y - a.y);
      if (x + w < -40 || y + h < -40 || x > r.width + 40 || y > r.height + 40) return;
      var pad = Math.max(2, Math.min(10, state.scale * 60));
      x -= pad; y -= pad; w += pad * 2; h += pad * 2;
      var other = part.side !== 'both' && part.side !== state.side;
      var sel = i === state.selPart;
      // serigrafia (silkscreen) um pouco maior que o corpo
      ctx.strokeStyle = sel ? '#ffd166' : other ? th.other : th.silk;
      ctx.lineWidth = sel ? 2 : 1.2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x - 3, y - 3, w + 6, h + 6, 6); else ctx.rect(x - 3, y - 3, w + 6, h + 6);
      ctx.stroke();
      // corpo do componente
      var bg = ctx.createLinearGradient(x, y, x, y + h);
      if (sel) { bg.addColorStop(0, 'rgba(120,84,20,.92)'); bg.addColorStop(1, 'rgba(74,50,10,.92)'); }
      else if (other) { bg.addColorStop(0, 'rgba(70,80,95,.35)'); bg.addColorStop(1, 'rgba(45,52,64,.35)'); }
      else { bg.addColorStop(0, 'rgba(38,44,54,.94)'); bg.addColorStop(1, 'rgba(16,20,27,.94)'); }
      ctx.fillStyle = bg;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, 4); else ctx.rect(x, y, w, h);
      ctx.fill();
      ctx.strokeStyle = sel ? '#ffd166' : 'rgba(255,255,255,.22)';
      ctx.lineWidth = sel ? 2 : 1; ctx.stroke();
      // marca do pino 1 (canto superior esquerdo do corpo)
      if (w > 16 && h > 16 && !other) {
        ctx.beginPath(); ctx.arc(x + 7, y + 7, 3, 0, 7);
        ctx.fillStyle = sel ? '#ffd166' : th.silk; ctx.fill();
      }
      // LOD: rótulo só quando cabe e o zoom ajuda
      if (showLabels && w > 30 && h > 15 && zoomPct > 0.55) {
        ctx.fillStyle = sel ? '#ffd166' : '#eef4fb';
        ctx.font = '700 ' + Math.max(10, Math.min(15, w / 4)) + 'px system-ui';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 3;
        ctx.fillText(part.name, x + w / 2, y + h / 2);
        ctx.shadowBlur = 0;
      }
    });

    // pinos/pads metálicos (sprites; em zoom baixo, pontos simples em lote)
    if ($('showPins').checked) {
      var simple = zoomPct < 0.45 || b.pins.length > 9000;
      var batches = {};
      b.pins.forEach(function (pin, i) {
        if (!visibleSide(pin.side)) return;
        var s = toScreen(pin);
        if (s.x < -30 || s.y < -30 || s.x > r.width + 30 || s.y > r.height + 30) return;
        var inNet = !!netPins[i], sel = i === state.selPin;
        var rad = pin.radius ? Math.max(2.2, Math.min(16, pin.radius * state.scale))
                             : Math.max(2.2, Math.min(7, state.scale * 90));
        if (inNet || sel) { // halo pulsante
          var pr = rad * (2.3 + Math.sin(state.pulse * Math.PI * 2) * 0.55);
          ctx.beginPath(); ctx.arc(s.x, s.y, pr, 0, 7);
          ctx.fillStyle = sel ? 'rgba(239,71,111,.32)' : 'rgba(255,209,102,.28)';
          ctx.fill();
          ctx.beginPath(); ctx.arc(s.x, s.y, pr, 0, 7);
          ctx.strokeStyle = sel ? 'rgba(239,71,111,.8)' : 'rgba(255,209,102,.75)';
          ctx.lineWidth = 1.4; ctx.stroke();
        }
        var kind = sel ? 'sel' : inNet ? 'net'
          : isGroundNet(pin.net) ? 'gnd'
          : isPowerNet(pin.net) ? 'pwr'
          : pin.side === 'bottom' ? 'silver' : 'gold';
        var rr = sel ? rad * 1.35 : rad;
        if (simple && !sel && !inNet) {
          (batches[kind] = batches[kind] || []).push([s.x, s.y, Math.max(1.6, rr)]);
        } else {
          ctx.drawImage(padSprite(kind), s.x - rr, s.y - rr, rr * 2, rr * 2);
        }
        if ((inNet || sel) && zoomPct > 0.8) {
          ctx.font = '600 11px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
          var label = pinLabel(i), tw = ctx.measureText(label).width;
          ctx.fillStyle = 'rgba(8,12,18,.85)';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(s.x + rad + 2, s.y - rad - 15, tw + 8, 15, 4);
          else ctx.rect(s.x + rad + 2, s.y - rad - 15, tw + 8, 15);
          ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.fillText(label, s.x + rad + 6, s.y - rad - 2);
        }
      });
      var batchCols = { gold: '#f0c75e', silver: '#c7d2dd', gnd: '#4ade80', pwr: '#f87171' };
      Object.keys(batches).forEach(function (kind) {
        ctx.beginPath();
        batches[kind].forEach(function (pt) { ctx.moveTo(pt[0] + pt[2], pt[1]); ctx.arc(pt[0], pt[1], pt[2], 0, 7); });
        ctx.fillStyle = batchCols[kind] || '#e8eef4'; ctx.fill();
      });
    }

    // test points / furos de montagem
    b.nails.forEach(function (n) {
      if (!visibleSide(n.side)) return;
      var s = toScreen(n);
      var big = n.radius && n.radius * state.scale > 9;
      var rad = big ? Math.min(26, n.radius * state.scale)
                    : Math.max(3.5, Math.min(8, state.scale * 110));
      var inNet = state.selNet && n.net === state.selNet;
      ctx.beginPath(); ctx.arc(s.x, s.y, rad + 2.5, 0, 7);
      ctx.strokeStyle = inNet ? '#ffd166' : 'rgba(220,235,245,.75)';
      ctx.lineWidth = big ? 3 : 1.8; ctx.stroke();
      ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, 7);
      ctx.fillStyle = big ? '#0a0e13' : 'rgba(10,14,19,.65)'; ctx.fill();
      ctx.beginPath(); ctx.arc(s.x, s.y, Math.max(1.6, rad * 0.32), 0, 7);
      ctx.fillStyle = inNet ? '#ffd166' : '#2ee6a8'; ctx.fill();
    });

    if (state.measurePins.length) {
      var mp = state.measurePins.map(function (i) { return toScreen(b.pins[i]); });
      ctx.strokeStyle = '#f472b6'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(mp[0].x, mp[0].y);
      if (mp[1]) ctx.lineTo(mp[1].x, mp[1].y);
      ctx.stroke(); ctx.setLineDash([]);
      mp.forEach(function (pt) {
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 10 + Math.sin(state.pulse * Math.PI * 2) * 2, 0, 7);
        ctx.strokeStyle = '#f472b6'; ctx.lineWidth = 2; ctx.stroke();
      });
      if (mp[1]) {
        var txt = fmtDist(b.pins[state.measurePins[0]], b.pins[state.measurePins[1]]);
        ctx.font = '700 13px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        var mx = (mp[0].x + mp[1].x) / 2, my = (mp[0].y + mp[1].y) / 2 - 14;
        ctx.fillStyle = 'rgba(40,8,24,.9)';
        var tw2 = ctx.measureText(txt).width;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(mx - tw2 / 2 - 8, my - 11, tw2 + 16, 22, 7);
        else ctx.rect(mx - tw2 / 2 - 8, my - 11, tw2 + 16, 22);
        ctx.fill();
        ctx.fillStyle = '#f9a8d4'; ctx.fillText(txt, mx, my);
      }
    }

    $('hud').textContent = state.fileName + ' · ' + b.format + ' · ' +
      b.parts.length + ' componentes · ' + b.pins.length + ' pinos · ' +
      state.nets.length + ' redes' + (state.measure ? ' · MODO MEDIR: clique em 2 pinos' : '');
    updateStatus();
    ensurePulse();
  }

  function fmtCoord(v) {
    if (!state.board) return '—';
    if (/BVR|BDV|CAD|GenCAD/.test(state.board.format)) return (v / 1000).toFixed(2) + ' mm';
    if (/^(FZ|CAE)$/.test(state.board.format)) return (v * 0.0254).toFixed(2) + ' mm';
    return Math.round(v) + ' un.';
  }
  function updateStatus() {
    var zoomEl = $('sbZoom'); if (!zoomEl) return;
    zoomEl.textContent = 'Zoom ' + (state.fitScale ? Math.round(state.scale / state.fitScale * 100) : 100) + '%';
    $('sbSide').textContent = state.side === 'top' ? 'Lado superior (top)' : 'Lado inferior (bottom)';
    $('sbSel').textContent = state.selNet ? 'Rede: ' + state.selNet
      : state.selPart >= 0 && state.board && state.board.parts[state.selPart]
        ? 'Selecionado: ' + state.board.parts[state.selPart].name : '';
    if (state.mouse) {
      $('sbCoords').textContent = 'X ' + fmtCoord(state.mouse.x) + ' · Y ' + fmtCoord(state.mouse.y);
    }
  }
  function screenToWorld(mx, my) {
    var ox = (mx - state.ox) / state.scale, oy = (state.oy - my) / state.scale;
    var b = state.bounds, cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
    var dx = ox - cx, dy = oy - cy, rx, ry;
    switch (state.rotation) {
      case 90:  rx = dy;  ry = -dx; break;
      case 180: rx = -dx; ry = -dy; break;
      case 270: rx = -dy; ry = dx;  break;
      default:  rx = dx;  ry = dy;
    }
    var x = cx + rx, y = cy + ry;
    if (state.side === 'bottom') x = b.minX + b.maxX - x;
    return { x: x, y: y };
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
    var items = state.tab !== 'nets'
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
      var pos = it.label.toLowerCase().indexOf(q);
      var shown = pos >= 0
        ? esc(it.label.slice(0, pos)) + '<mark>' + esc(it.label.slice(pos, pos + q.length)) + '</mark>' + esc(it.label.slice(pos + q.length))
        : esc(it.label);
      btn.innerHTML = '<span>' + shown + '</span><span class="tag' + it.cls + '">' + esc(it.tag) + '</span>';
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
    updateStatus();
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
  ['showLabels', 'showPins', 'showOther', 'showRatsnest'].forEach(function (id) {
    $(id).addEventListener('change', draw);
  });
  try {
    var savedTheme = localStorage.getItem('boardviewerplus.theme');
    if (savedTheme && THEMES[savedTheme]) { state.theme = savedTheme; $('boardTheme').value = savedTheme; }
  } catch (e) { /* sem localStorage */ }
  $('boardTheme').addEventListener('change', function () {
    state.theme = this.value;
    try { localStorage.setItem('boardviewerplus.theme', state.theme); } catch (e) { /* idem */ }
    draw();
  });
  $('tabParts').addEventListener('click', function () { setTab('parts'); });
  $('tabNets').addEventListener('click', function () { setTab('nets'); });
  $('tabDetails').addEventListener('click', function () { setTab('details'); });
  function setTab(tab) {
    state.tab = tab;
    $('tabParts').classList.toggle('active', tab === 'parts');
    $('tabNets').classList.toggle('active', tab === 'nets');
    $('tabDetails').classList.toggle('active', tab === 'details');
    $('listPane').hidden = tab === 'details';
    $('detailsPane').hidden = tab !== 'details';
    if (tab !== 'details') renderList();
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
    if (state.board && state.bounds) {
      var rr = canvas.getBoundingClientRect();
      state.mouse = screenToWorld(e.clientX - rr.left, e.clientY - rr.top);
      updateStatus();
    }
    if (!drag) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    state.ox = drag.ox + dx; state.oy = drag.oy + dy;
    draw();
  });
  canvas.addEventListener('pointerleave', function () {
    state.mouse = null;
    var el = $('sbCoords'); if (el) el.textContent = 'X — · Y —';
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
