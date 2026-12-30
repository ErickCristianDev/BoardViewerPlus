/*
 * BoardViewer Plus — parser de arquivos de boardview (texto)
 * Código original em JavaScript, inspirado nas funcionalidades do
 * OpenBoardView (MIT). Formatos suportados:
 *   - BRD2  (BRDOUT:/NETS:/PARTS:/PINS:/NAILS:)      — .brd
 *   - BVR1  (BVRAW_FORMAT_1, <<Layout>>/<<Pin>>)      — .bvr
 *   - BVR3  (BVRAW_FORMAT_3, PART_NAME/PIN_...)       — .bvr
 *   - BDV/ASC (<<format.asc>>/<<pins.asc>>, c/ decode)— .bv / .bdv
 * Modelo retornado:
 *   { format, outline:[{x,y}], parts:[{name,side,type,p1,p2}],
 *     pins:[{x,y,net,side,name,part}], nails:[{x,y,net,side,probe}] }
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

  /* ---------------- detecção ---------------- */
  function parseBoard(bytes) {
    // bytes: Uint8Array | ArrayBuffer | string
    var text;
    if (typeof bytes === 'string') {
      text = bytes;
    } else {
      var u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      text = new TextDecoder('latin1').decode(u8);
      if (text.indexOf('dd:1.3?,r?-=bb') !== -1 ||
          (text.indexOf('<<format.asc>>') === -1 && text.indexOf('<<pins.asc>>') === -1 &&
           u8.length > 4 && !/BRDOUT:|BVRAW_FORMAT/.test(text.slice(0, 4096)))) {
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
    else if (text.indexOf('<<format.asc>>') !== -1 && text.indexOf('<<pins.asc>>') !== -1) board = parseBDV(text);
    if (!board) throw new Error('Formato não reconhecido. Suportados: BRD2 (.brd), BVR1/BVR3 (.bvr) e BDV/ASC (.bv).');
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
              parseBVR3: parseBVR3, parseBDV: parseBDV, decodeBDV: decodeBDV };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BoardParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
