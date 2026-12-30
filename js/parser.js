/*
 * BoardViewer Plus — parser de arquivos de boardview (texto)
 * Código original em JavaScript, inspirado nas funcionalidades do
 * OpenBoardView (MIT). Formatos suportados:
 *   - BRD2  (BRDOUT:/NETS:/PARTS:/PINS:/NAILS:)      — .brd
 *   - BVR1  (BVRAW_FORMAT_1, <<Layout>>/<<Pin>>)      — .bvr
 *   - BVR3  (BVRAW_FORMAT_3, PART_NAME/PIN_...)       — .bvr
 *   - BDV/ASC (<<format.asc>>/<<pins.asc>>, c/ decode)— .bv / .bdv
 *   - BRD clássico (str_length:/var_data:/Format:/Parts:/Pins:/Nails:,
 *     incl. variante codificada)                       — .brd
 *   - CAD (###Panel Added, COMP/C_PIN/NET/N_VIA)       — .cad
 *   - GenCAD ($HEADER/$BOARD/$SHAPES/$COMPONENTS/$SIGNALS) — .cad/.gencad
 *   - AD Protel/Altium ASCII (|KIND=Protel_Advanced_PCB) — .pcb/.ad
 *   - CST binário (seções de peças/redes/CPad)         — .cst
 * Não suportados (exigem chave ou nem o upstream lê): .fz/.cae (RC6+chave),
 * XZZPCB (DES+chave) e Allegro binário.
 * Modelo retornado:
 *   { format, outline:[{x,y}], parts:[{name,side,type,p1,p2}],
 *     pins:[{x,y,net,side,name,part,radius?}], nails:[{x,y,net,side,probe}] }
 * side: 'top' | 'bottom' | 'both'. Coordenadas na unidade do arquivo
 * (BVR1/BDV são multiplicadas por 1000, como no OpenBoardView).
 */
(function (global) {
  'use strict';

  function tokens(line) {
    return line.trim().split(/[\s,;]+/).filter(Boolean);
  }
  function num(v) { var n = parseFloat(v); return isNaN(n) ? 0 : n; }
  function sideFromCode(c) { return c === 1 ? 'top' : c === 2 ? 'bottom' : 'both'; }

  function emptyBoard(format) {
    return { format: format, outline: [], parts: [], pins: [], nails: [] };
  }

  /* ---------------- BRD2 ---------------- */
  function parseBRD2(text) {
    var board = emptyBoard('BRD2');
    var nets = {}, block = 0, maxY = 0;
    var rawParts = [];
    text.split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      var m;
      if ((m = line.match(/^BRDOUT:\s*(.*)$/))) {
        block = 1; var t = tokens(m[1]); maxY = num(t[2]); return;
      }
      if (/^NETS:/.test(line))  { block = 2; return; }
      if (/^PARTS:/.test(line)) { block = 3; return; }
      if (/^PINS:/.test(line))  { block = 4; return; }
      if (/^NAILS:/.test(line)) { block = 5; return; }
      var f = tokens(line);
      if (block === 1 && f.length >= 2) {
        board.outline.push({ x: num(f[0]), y: num(f[1]) });
      } else if (block === 2 && f.length >= 2) {
        nets[f[0]] = f.slice(1).join(' ');
      } else if (block === 3 && f.length >= 7) {
        rawParts.push({
          name: f[0],
          p1: { x: num(f[1]), y: num(f[2]) },
          p2: { x: num(f[3]), y: num(f[4]) },
          pinStart: parseInt(f[5], 10) || 0,
          side: sideFromCode(parseInt(f[6], 10))
        });
      } else if (block === 4 && f.length >= 4) {
        board.pins.push({
          x: num(f[0]), y: num(f[1]),
          net: nets[f[2]] || '',
          side: sideFromCode(parseInt(f[3], 10)),
          name: '', part: -1
        });
      } else if (block === 5 && f.length >= 5) {
        var top = parseInt(f[4], 10) === 1;
        board.nails.push({
          probe: f[0], x: num(f[1]),
          y: top ? num(f[2]) : (maxY ? maxY - num(f[2]) : num(f[2])),
          net: nets[f[3]] || 'UNCONNECTED',
          side: top ? 'top' : 'bottom'
        });
      }
    });
    // pinStart de cada peça = índice do 1º pino dela (convenção BRD2)
    rawParts.forEach(function (p, i) {
      var end = (i + 1 < rawParts.length) ? rawParts[i + 1].pinStart : board.pins.length;
      if (p.side === 'bottom' && maxY) { p.p1.y = maxY - p.p1.y; p.p2.y = maxY - p.p2.y; }
      for (var k = p.pinStart; k < end && k < board.pins.length; k++) {
        board.pins[k].part = i;
        if (!board.pins[k].name) board.pins[k].name = String(k - p.pinStart + 1);
        if (board.pins[k].side !== 'top' && maxY) board.pins[k].y = maxY - board.pins[k].y;
      }
      board.parts.push({ name: p.name, side: p.side, type: 'SMD', p1: p.p1, p2: p.p2 });
    });
    return board;
  }

  /* ---------------- BVR1 (BVRAW_FORMAT_1) ---------------- */
  function parseBVR1(text) {
    var board = emptyBoard('BVR1');
    var block = 0, skip = 0, prevName = null;
    text.split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      if (line === '<<Layout>>') { block = 1; skip = 1; return; }
      if (line === '<<Pin>>')    { block = 2; skip = 1; return; }
      if (line === '<<Nail>>')   { block = 3; skip = 1; return; }
      if (skip > 0) { skip--; return; }
      var f = tokens(line);
      if (block === 1 && f.length >= 2) {
        board.outline.push({ x: num(f[0]) * 1000, y: num(f[1]) * 1000 });
      } else if (block === 2 && f.length >= 8) {
        // nome (T|B) id pino x y layer rede
        var side = f[1] === '(T)' ? 'top' : 'bottom';
        if (f[0] !== prevName) {
          board.parts.push({ name: f[0], side: side, type: 'SMD', p1: null, p2: null });
          prevName = f[0];
        }
        board.pins.push({
          x: num(f[4]) * 1000, y: num(f[5]) * 1000,
          net: f[7] || '', side: side, name: f[3],
          part: board.parts.length - 1
        });
      } else if (block === 3 && f.length >= 8) {
        // probe x y tipo grid (T|B) netid rede
        board.nails.push({
          probe: f[0], x: num(f[1]) * 1000, y: num(f[2]) * 1000,
          net: f[7] || '', side: f[5] === '(T)' ? 'top' : 'bottom'
        });
      }
    });
    return board;
  }

  /* ---------------- BVR3 (BVRAW_FORMAT_3) ---------------- */
  function parseBVR3(text) {
    var board = emptyBoard('BVR3');
    var part = null, pin = null;
    function sideOf(v) { return v === 'T' ? 'top' : v === 'B' ? 'bottom' : 'both'; }
    text.split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      var sp = line.indexOf(' ');
      var key = sp === -1 ? line : line.slice(0, sp);
      var rest = sp === -1 ? '' : line.slice(sp + 1).trim();
      var f = tokens(rest);
      switch (key) {
        case 'PART_NAME':
          part = { name: f[0] || '?', side: 'top', type: 'SMD', p1: null, p2: null, ox: 0, oy: 0 };
          break;
        case 'PART_SIDE':   if (part) part.side = sideOf(f[0]); break;
        case 'PART_ORIGIN': if (part) { part.ox = num(f[0]); part.oy = num(f[1]); } break;
        case 'PART_MOUNT':  if (part) part.type = f[0] === 'SMD' ? 'SMD' : 'ThroughHole'; break;
        case 'PIN_NUMBER':  pin = pin || {}; pin.name = f[0] || ''; break;
        case 'PIN_NAME':    pin = pin || {}; if (!pin.name) pin.name = f[0] || ''; break;
        case 'PIN_SIDE':    pin = pin || {}; pin.side = sideOf(f[0]); break;
        case 'PIN_ORIGIN':
          pin = pin || {};
          pin.x = num(f[0]) + (part ? part.ox : 0);
          pin.y = num(f[1]) + (part ? part.oy : 0);
          break;
        case 'PIN_RADIUS':  pin = pin || {}; pin.radius = num(f[0]); break;
        case 'PIN_NET':     pin = pin || {}; pin.net = f[0] || ''; break;
        case 'PIN_END':
          if (pin) {
            board.pins.push({
              x: pin.x || 0, y: pin.y || 0, net: pin.net || '',
              side: pin.side || (part ? part.side : 'top'),
              name: pin.name || '', radius: pin.radius || 0,
              part: board.parts.length // peça atual ainda não entrou na lista
            });
          }
          pin = null;
          break;
        case 'PART_END':
          if (part) { delete part.ox; delete part.oy; board.parts.push(part); }
          part = null;
          break;
        case 'OUTLINE_POINTS':
          for (var i = 0; i + 1 < f.length; i += 2)
            board.outline.push({ x: num(f[i]), y: num(f[i + 1]) });
          break;
        case 'OUTLINE_SEGMENTED': {
          var segs = [];
          for (var j = 0; j + 3 < f.length; j += 4)
            segs.push([{ x: num(f[j]), y: num(f[j + 1]) }, { x: num(f[j + 2]), y: num(f[j + 3]) }]);
          if (segs.length) {
            var cur = segs.shift();
            board.outline.push(cur[0], cur[1]);
            var end = cur[1];
            while (segs.length) {
              var idx = -1, flip = false;
              for (var s = 0; s < segs.length; s++) {
                if (segs[s][0].x === end.x && segs[s][0].y === end.y) { idx = s; flip = false; break; }
                if (segs[s][1].x === end.x && segs[s][1].y === end.y) { idx = s; flip = true; break; }
              }
              if (idx === -1) break;
              var seg = segs.splice(idx, 1)[0];
              end = flip ? seg[0] : seg[1];
              board.outline.push(end);
            }
          }
          break;
        }
      }
    });
    return board;
  }

  /* ---------------- BDV / ASC combinado ---------------- */
  function decodeBDV(bytes) {
    // Mesma ideia do formato BDV: cada byte (fora CR/LF) é espelhado
    // em torno de uma chave que avança a cada linha.
    var out = new Uint8Array(bytes.length);
    var key = 0xa0;
    for (var i = 0; i < bytes.length; i++) {
      if (bytes[i] === 13 && bytes[i + 1] === 10) key++;
      var c = bytes[i];
      if (c !== 13 && c !== 10 && c !== 0) c = (key - c) & 0xff;
      if (key > 285) key = 159;
      out[i] = c;
    }
    return out;
  }

  function parseBDV(text) {
    var board = emptyBoard('BDV/ASC');
    var block = 0, skip = 0;
    text.split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      if (line === '<<format.asc>>') { block = 1; skip = 8; return; }
      if (line === '<<pins.asc>>')   { block = 2; skip = 8; return; }
      if (line === '<<nails.asc>>')  { block = 3; skip = 7; return; }
      if (skip > 0) { skip--; return; }
      var f = tokens(line);
      if (block === 1 && f.length >= 2) {
        board.outline.push({ x: num(f[0]) * 1000, y: num(f[1]) * 1000 });
      } else if (block === 2 && /^Part\b/.test(line) && f.length >= 3) {
        board.parts.push({
          name: f[1], side: f[2] === '(T)' ? 'top' : 'bottom',
          type: 'SMD', p1: null, p2: null
        });
      } else if (block === 2 && f.length >= 6 && board.parts.length) {
        // id nome x y layer rede [probe]
        var part = board.parts[board.parts.length - 1];
        board.pins.push({
          x: num(f[2]) * 1000, y: num(f[3]) * 1000,
          net: f[5] || '', side: part.side, name: f[1],
          part: board.parts.length - 1
        });
      } else if (block === 3 && f.length >= 8) {
        // probe x y tipo grid (T|B) netid rede (1º char pode vir colado)
        board.nails.push({
          probe: f[0].replace(/^\D/, ''), x: num(f[1]) * 1000, y: num(f[2]) * 1000,
          net: f[7] || '', side: f[5] === '(T)' ? 'top' : 'bottom'
        });
      }
    });
    return board;
  }


  /* ---------------- BRD clássico (str_length/var_data) ---------------- */
  function decodeBRD(bytes) {
    var out = new Uint8Array(bytes.length);
    for (var i = 0; i < bytes.length; i++) {
      var c = bytes[i];
      if (c !== 13 && c !== 10 && c !== 0) c = (~(((c >> 6) & 3) | (c << 2))) & 0xff;
      out[i] = c;
    }
    return out;
  }
  function parseBRD(text) {
    var board = emptyBoard('BRD');
    var block = 0, counts = null;
    var pinCountByPart = {};
    text.split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      if (line === 'str_length:') { block = 1; return; }
      if (line === 'var_data:') { block = 2; return; }
      if (line === 'Format:' || line === 'format:') { block = 3; return; }
      if (line === 'Parts:' || line === 'Pins1:') { block = 4; return; }
      if (line === 'Pins:' || line === 'Pins2:') { block = 5; return; }
      if (line === 'Nails:') { block = 6; return; }
      var f = tokens(line);
      if (block === 2 && f.length >= 4) {
        counts = { format: +f[0], parts: +f[1], pins: +f[2], nails: +f[3] };
      } else if (block === 3 && f.length >= 2) {
        board.outline.push({ x: num(f[0]), y: num(f[1]) });
      } else if (block === 4 && f.length >= 3) {
        var tmp = parseInt(f[1], 10) || 0;
        var side = (tmp === 1 || (tmp >= 4 && tmp < 8)) ? 'top'
                 : (tmp === 2 || tmp >= 8) ? 'bottom' : 'both';
        board.parts.push({ name: f[0], side: side,
          type: (tmp & 0xc) ? 'SMD' : 'ThroughHole', p1: null, p2: null });
      } else if (block === 5 && f.length >= 4) {
        var partIdx = (parseInt(f[3], 10) || 1) - 1;
        pinCountByPart[partIdx] = (pinCountByPart[partIdx] || 0) + 1;
        board.pins.push({
          x: num(f[0]), y: num(f[1]), probe: f[2],
          net: f.slice(4).join(' ') || '',
          side: board.parts[partIdx] ? board.parts[partIdx].side : 'both',
          name: String(pinCountByPart[partIdx]), part: partIdx
        });
      } else if (block === 6 && f.length >= 4) {
        board.nails.push({
          probe: f[0], x: num(f[1]), y: num(f[2]),
          side: parseInt(f[3], 10) === 1 ? 'top' : 'bottom',
          net: f.slice(4).join(' ') || ''
        });
      }
    });
    // variante Lenovo: pino sem rede herda a rede do nail de mesmo probe
    var nailNet = {};
    board.nails.forEach(function (n) { nailNet[n.probe] = n.net; });
    board.pins.forEach(function (pin) {
      if (!pin.net && nailNet[pin.probe]) pin.net = nailNet[pin.probe];
    });
    return board;
  }

  /* ---------------- CAD (###Panel Added / C_PIN) ---------------- */
  function parseCAD(text) {
    var board = emptyBoard('CAD');
    var partId = {}, nailNet = '', pinCount = {};
    text.split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      var f = tokens(line);
      if (/^COMP\b/.test(line) && f.length >= 8) {
        // COMP nome nr ? ? x y lado(1=top,2=bottom) ?
        partId[f[1]] = board.parts.length;
        board.parts.push({ name: f[1], side: f[7] === '1' ? 'top' : 'bottom',
          type: 'SMD', p1: null, p2: null });
      } else if (/^C_PIN\b/.test(line) && f.length >= 9) {
        // C_PIN peca-pino x y ? ? ? ? rede
        var comp = f[1].split('-')[0];
        var idx = partId[comp];
        if (idx === undefined) {
          idx = board.parts.length; partId[comp] = idx;
          board.parts.push({ name: comp, side: 'both', type: 'SMD', p1: null, p2: null });
        }
        pinCount[idx] = (pinCount[idx] || 0) + 1;
        var pinName = f[1].indexOf('-') !== -1 ? f[1].split('-').slice(1).join('-')
                                               : String(pinCount[idx]);
        board.pins.push({
          x: num(f[2]) * 1000, y: num(f[3]) * 1000,
          net: (f[8] || '').replace(/^\//, ''),
          side: board.parts[idx].side, name: pinName, part: idx
        });
      } else if (/^NET\s/.test(line) && f.length >= 2) {
        nailNet = f[1].replace(/^\//, '');
      } else if (/^N_VIA\b/.test(line) && f.length >= 6) {
        board.nails.push({
          probe: '', x: num(f[1]) * 1000, y: num(f[2]) * 1000, net: nailNet,
          side: num(f[4]) === 1 ? 'top' : 'bottom'
        });
      }
    });
    outlineFromPins(board, 200);
    return board;
  }

  function outlineFromPins(board, margin) {
    if (board.outline.length > 2 || !board.pins.length) return;
    var xs = board.pins.map(function (p) { return p.x; });
    var ys = board.pins.map(function (p) { return p.y; });
    var x1 = Math.min.apply(null, xs) - margin, x2 = Math.max.apply(null, xs) + margin;
    var y1 = Math.min.apply(null, ys) - margin, y2 = Math.max.apply(null, ys) + margin;
    board.outline = [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }];
  }

  /* ---------------- GenCAD ---------------- */
  function unquote(s) { return (s || '').replace(/^"|"$/g, ''); }
  function parseGenCAD(text) {
    var board = emptyBoard('GenCAD');
    var scale = 1000; // padrão MM -> micrômetros
    var shapes = {}, pads = {}, section = '', shape = null, comp = null, signal = '';
    var compByName = {};
    text.split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      var f = line.match(/"[^"]*"|\S+/g) || [];
      var key = f[0].toUpperCase();
      if (key.charAt(0) === '$') { section = key; shape = null; comp = null; return; }
      if (section === '$HEADER' && key === 'UNITS') {
        var u = (f[1] || 'MM').toUpperCase();
        scale = u === 'INCH' ? 25400 : u === 'THOU' ? 25.4 : u === 'MM100' ? 10 : 1000;
      } else if (section === '$BOARD' && key === 'LINE' && f.length >= 5) {
        if (!board.outline.length)
          board.outline.push({ x: num(f[1]) * scale, y: num(f[2]) * scale });
        board.outline.push({ x: num(f[3]) * scale, y: num(f[4]) * scale });
      } else if (section === '$PADS' && key === 'PAD' && f.length >= 4) {
        pads[unquote(f[1])] = num(f[3]) * scale; // drill
      } else if (section === '$SHAPES' && key === 'SHAPE' && f.length >= 2) {
        shape = { pins: [] }; shapes[unquote(f[1])] = shape;
      } else if (section === '$SHAPES' && key === 'PIN' && shape && f.length >= 6) {
        shape.pins.push({ name: unquote(f[1]), pad: unquote(f[2]),
          x: num(f[3]), y: num(f[4]), layer: (f[5] || '').toUpperCase() });
      } else if (section === '$COMPONENTS' && key === 'COMPONENT' && f.length >= 2) {
        comp = { name: unquote(f[1]), side: 'top', x: 0, y: 0, rot: 0,
                 shape: '', flip: false, value: '' };
        compByName[comp.name] = board.parts.length;
        board.parts.push({ name: comp.name, side: 'top', type: 'SMD',
          p1: null, p2: null, _gc: comp });
      } else if (section === '$COMPONENTS' && comp && key === 'PLACE') {
        comp.x = num(f[1]); comp.y = num(f[2]);
      } else if (section === '$COMPONENTS' && comp && key === 'LAYER') {
        comp.side = /BOTTOM/.test((f[1] || '').toUpperCase()) ? 'bottom' : 'top';
      } else if (section === '$COMPONENTS' && comp && key === 'ROTATION') {
        comp.rot = num(f[1]);
      } else if (section === '$COMPONENTS' && comp && key === 'SHAPE' && f.length >= 2) {
        comp.shape = unquote(f[1]);
        comp.flip = /FLIP/.test(line.toUpperCase());
        if (comp.flip) comp.side = 'bottom';
      } else if (section === '$COMPONENTS' && comp && key === 'VALUE') {
        comp.value = unquote(f.slice(1).join(' '));
      } else if (section === '$SIGNALS' && key === 'SIGNAL' && f.length >= 2) {
        signal = unquote(f.slice(1).join(' '));
      } else if (section === '$SIGNALS' && key === 'NODE' && f.length >= 3) {
        var ci = compByName[unquote(f[1])];
        if (ci !== undefined) {
          var gc = board.parts[ci]._gc;
          (gc.nets = gc.nets || {})[unquote(f[2])] = signal;
        }
      }
    });
    // materializa pinos: posição do componente + pino do shape rotacionado
    board.parts.forEach(function (part, ci) {
      var gc = part._gc; delete part._gc;
      part.side = gc.side; if (gc.value) part.value = gc.value;
      var sh = shapes[gc.shape];
      if (!sh) return;
      var rad = gc.rot * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
      sh.pins.forEach(function (sp) {
        var lx = gc.flip ? -sp.x : sp.x, ly = sp.y;
        board.pins.push({
          x: (gc.x + lx * cos - ly * sin) * scale,
          y: (gc.y + lx * sin + ly * cos) * scale,
          net: (gc.nets && gc.nets[sp.name]) || '',
          side: gc.side, name: sp.name, part: ci,
          radius: pads[sp.pad] ? pads[sp.pad] / 2 : 0
        });
      });
    });
    outlineFromPins(board, 500);
    return board;
  }

  /* ---------------- AD (Protel/Altium ASCII) ---------------- */
  function parseAD(text) {
    var board = emptyBoard('AD');
    var nets = {}, comps = {}, outlinePts = [];
    function fields(line) {
      var o = {};
      line.split('|').forEach(function (kv) {
        var i = kv.indexOf('=');
        if (i > 0) o[kv.slice(0, i).trim().toUpperCase()] = kv.slice(i + 1).trim();
      });
      return o;
    }
    text.split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      if (!line || line.indexOf('RECORD=') === -1) return;
      var f = fields(line), rec = f.RECORD || '';
      if (rec === 'Net' && f.ID !== undefined) {
        nets[f.ID] = f.NAME || '';
      } else if (rec === 'Component' && f.ID !== undefined) {
        var idx = board.parts.length;
        comps[f.ID] = idx;
        board.parts.push({
          name: f.SOURCEDESIGNATOR || ('UNKNOWN-' + f.ID),
          side: /BOTTOM/i.test(f.LAYER || '') ? 'bottom' : 'top',
          type: 'SMD', p1: null, p2: null,
          value: f.COMMENT || f.SOURCEDESCRIPTION || ''
        });
      } else if (rec === 'Pad' && f.COMPONENT !== undefined && f.X !== undefined) {
        var ci = comps[f.COMPONENT];
        if (ci === undefined) return;
        var xs = num(f.XSIZE), ys = num(f.YSIZE);
        board.pins.push({
          x: num(f.X), y: num(f.Y),
          net: f.NET !== undefined ? (nets[f.NET] || '') : '',
          side: /MULTILAYER/i.test(f.LAYER || '') ? 'both'
              : /BOTTOM/i.test(f.LAYER || '') ? 'bottom' : 'top',
          name: f.NAME || '', part: ci,
          radius: xs > 0 && ys > 0 ? Math.min(xs, ys) / 2 : 0
        });
      } else if ((rec === 'Track' || rec === 'Arc') && /KEEPOUT/i.test(f.LAYER || '')) {
        if (f.X1 !== undefined) {
          outlinePts.push({ x: num(f.X1), y: num(f.Y1) }, { x: num(f.X2), y: num(f.Y2) });
        } else if (f['LOCATION.X'] !== undefined) {
          outlinePts.push({ x: num(f['LOCATION.X']), y: num(f['LOCATION.Y']) });
        }
      }
    });
    if (outlinePts.length > 2) {
      // contorno aproximado pela caixa dos segmentos KEEPOUT
      var xs = outlinePts.map(function (p) { return p.x; });
      var ys = outlinePts.map(function (p) { return p.y; });
      board.outline = [
        { x: Math.min.apply(null, xs), y: Math.min.apply(null, ys) },
        { x: Math.max.apply(null, xs), y: Math.min.apply(null, ys) },
        { x: Math.max.apply(null, xs), y: Math.max.apply(null, ys) },
        { x: Math.min.apply(null, xs), y: Math.max.apply(null, ys) }];
    } else outlineFromPins(board, 100);
    return board;
  }

  /* ---------------- CST binário ---------------- */
  function parseCST(bytes) {
    var board = emptyBoard('CST');
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var p = 0;
    function need(n) { if (p + n > bytes.length) throw new Error('Arquivo CST truncado.'); }
    function i16() { need(2); var v = dv.getInt16(p, true); p += 2; return v; }
    function u8() { need(1); return bytes[p++]; }
    function str(n) {
      need(n);
      var s = new TextDecoder('latin1').decode(bytes.subarray(p, p + n));
      p += n; return s;
    }
    var numParts = i16(); p += 4;
    var secLen = i16(); str(secLen);
    for (var i = 0; i < numParts; i++) {
      var name = str(u8()); p += 4;
      var layer = u8();
      board.parts.push({ name: name,
        side: layer === 0x0c ? 'top' : layer === 0x01 ? 'bottom' : 'both',
        type: 'SMD', p1: null, p2: null });
      p += 6;
    }
    p -= 2;
    var numNets = i16(), nets = [];
    for (var j = 0; j < numNets; j++) nets.push(str(u8()));
    board.parts.push({ name: '...', side: 'both', type: 'ThroughHole', p1: null, p2: null });
    var dummy = board.parts.length - 1;
    var cpad = -1;
    for (var k = p; k + 4 <= bytes.length; k++) {
      if (bytes[k] === 0x43 && bytes[k + 1] === 0x50 && bytes[k + 2] === 0x61 && bytes[k + 3] === 0x64) { cpad = k; break; }
    }
    if (cpad === -1) throw new Error('Arquivo CST sem seção CPad.');
    p = cpad - 8;
    var numPins = i16(); p += 10;
    var pinCount = {};
    for (var m = 0; m < numPins; m++) {
      var partId = i16(), probe = i16(), netId = i16();
      var x = i16(), y = i16(); i16(); p += 4; // shape + reservado
      var ci = partId >= 0 && partId < dummy ? partId : dummy;
      pinCount[ci] = (pinCount[ci] || 0) + 1;
      board.pins.push({ x: x, y: y, probe: String(probe),
        net: nets[netId] || '', side: board.parts[ci].side,
        name: String(pinCount[ci]), part: ci });
    }
    outlineFromPins(board, 20);
    return board;
  }

  /* ---------------- detecção ---------------- */
  function parseBoard(bytes, fileName) {
    // bytes: Uint8Array | ArrayBuffer | string; fileName opcional (.fz/.cst…)
    var ext = (fileName || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    ext = ext ? ext[1] : '';
    if (ext === 'fz' || ext === 'cae')
      throw new Error('Formato .' + ext + ' é criptografado (RC6) e exige a chave do ' +
        'fabricante — sem a chave nem o OpenBoardView abre. Peça a versão .brd/.bvr da placa.');
    var u8 = null, text;
    if (typeof bytes === 'string') {
      text = bytes;
    } else {
      u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      if (u8.length > 6 && new TextDecoder('latin1').decode(u8.subarray(0, 6)) === 'XZZPCB')
        throw new Error('Formato XZZPCB é criptografado (DES) e exige a chave XZZ — ' +
          'sem a chave não dá para abrir. Peça a versão .brd/.bvr da placa.');
      if (u8.length >= 0xfb) {
        var tag = new TextDecoder('latin1').decode(u8.subarray(0xf8, 0xfb));
        if (tag === 'all' || tag === 'vie')
          throw new Error('Arquivo Allegro binário: nem o OpenBoardView suporta. ' +
            'Use o Allegro FREE Physical Viewer ou exporte para GenCAD/.brd.');
      }
      if (ext === 'cst') return finish(parseCST(u8));
      // BRD clássico codificado
      if (u8.length > 4 && u8[0] === 0x23 && u8[1] === 0xe2 && u8[2] === 0x63 && u8[3] === 0x28)
        text = new TextDecoder('latin1').decode(decodeBRD(u8));
      else text = new TextDecoder('latin1').decode(u8);
      if (text.indexOf('<<format.asc>>') === -1 && text.indexOf('<<pins.asc>>') === -1 &&
          !/BRDOUT:|BVRAW_FORMAT|str_length:|GENCAD|Protel_Advanced_PCB|###Panel Added/.test(text.slice(0, 8192))) {
        // tenta decodificar BDV e só aceita se aparecerem os marcadores
        var decoded = new TextDecoder('latin1').decode(decodeBDV(u8));
        if (decoded.indexOf('<<format.asc>>') !== -1 && decoded.indexOf('<<pins.asc>>') !== -1)
          text = decoded;
      }
    }
    var board = null;
    if (text.indexOf('BVRAW_FORMAT_3') !== -1) board = parseBVR3(text);
    else if (text.indexOf('BVRAW_FORMAT_1') !== -1) board = parseBVR1(text);
    else if (text.indexOf('BRDOUT:') !== -1 && text.indexOf('NETS:') !== -1) board = parseBRD2(text);
    else if (text.indexOf('str_length:') !== -1 && text.indexOf('var_data:') !== -1) board = parseBRD(text);
    else if (text.indexOf('<<format.asc>>') !== -1 && text.indexOf('<<pins.asc>>') !== -1) board = parseBDV(text);
    else if (text.indexOf('GENCAD') !== -1 && text.indexOf('$HEADER') !== -1) board = parseGenCAD(text);
    else if (text.indexOf('|KIND=Protel_Advanced_PCB') !== -1 && text.indexOf('Binary') === -1) board = parseAD(text);
    else if (text.indexOf('###Panel Added') !== -1 && text.indexOf('C_PIN') !== -1) board = parseCAD(text);
    if (!board) throw new Error('Formato não reconhecido. Suportados: BRD/BRD2 (.brd), ' +
      'BVR1/BVR3 (.bvr), BDV/ASC (.bv), GenCAD e CAD (.cad), AD Protel/Altium ASCII (.pcb) e CST (.cst).');
    return finish(board);
  }

  function finish(board) {
    if (!board.parts.length && !board.pins.length)
      throw new Error('Arquivo reconhecido como ' + board.format + ', mas sem componentes/pinos legíveis.');
    // caixas dos componentes a partir dos pinos quando o formato não traz p1/p2
    board.parts.forEach(function (p, i) {
      if (p.p1 && p.p2) return;
      var xs = [], ys = [];
      board.pins.forEach(function (pin) { if (pin.part === i) { xs.push(pin.x); ys.push(pin.y); } });
      if (xs.length) {
        p.p1 = { x: Math.min.apply(null, xs), y: Math.min.apply(null, ys) };
        p.p2 = { x: Math.max.apply(null, xs), y: Math.max.apply(null, ys) };
      }
    });
    return board;
  }

  var api = { parseBoard: parseBoard, parseBRD2: parseBRD2, parseBVR1: parseBVR1,
              parseBVR3: parseBVR3, parseBDV: parseBDV, decodeBDV: decodeBDV,
              parseBRD: parseBRD, decodeBRD: decodeBRD, parseCAD: parseCAD,
              parseGenCAD: parseGenCAD, parseAD: parseAD, parseCST: parseCST };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BoardParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
