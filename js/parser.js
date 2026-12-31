/*
 * BoardViewer Plus — parser de arquivos de boardview (texto)
 * Código original em JavaScript, inspirado nas funcionalidades do
 * OpenBoardView (MIT). Formatos suportados:
 *   - BRD2  (BRDOUT:/NETS:/PARTS:/PINS:/NAILS:)      — .brd
 *   - BVR1  (BVRAW_FORMAT_1, <<Layout>>/<<Pin>>)      — .bvr
 *   - BVR3  (BVRAW_FORMAT_3, PART_NAME/PIN_...)       — .bvr
 *   - BDV/ASC (<<format.asc>>/<<pins.asc>>, c/ decode)— .bv / .bdv
 *   - ASC solto (format.asc + pins.asc [+ nails.asc] juntos,
 *     via parseASCSet)                               — .asc
 *   - BRD clássico (str_length:/var_data:/Format:/Parts:/Pins:/Nails:,
 *     incl. variante codificada)                       — .brd
 *   - CAD (###Panel Added, COMP/C_PIN/NET/N_VIA)       — .cad
 *   - GenCAD ($HEADER/$BOARD/$SHAPES/$COMPONENTS/$SIGNALS) — .cad/.gencad
 *   - AD Protel/Altium ASCII (|KIND=Protel_Advanced_PCB) — .pcb/.ad
 *   - CST binário (seções de peças/redes/CPad)         — .cst
 *   - TVW Tebo-ICT View (binário LE, multicamada;     — .tvw
 *     Lenovo/LCFC, Gigabyte…)
 *   - KiCad (S-expression (kicad_pcb …), mm)           — .kicad_pcb
 *   - EAGLE XML 6+ (<eagle><drawing><board>, mm)       — .brd
 *   - IPC-D-356/356A (317 through / 327 SMD, netlist
 *     de teste elétrico, métrico ou imperial)         — .ipc/.d356
 *   - Gerber RS-274X/X2 (pads D03 + contorno G36;
 *     X2 com .N/.C/.P = rede/componente no pad)       — .gbr/.gtl/.gbl…
 *   - Excellon (furação, furos como test points)      — .drl/.xln
 *   - Pick & Place / centroid (KiCad .pos, Altium/JLCPCB
 *     CSV: referência, valor, pacote, X/Y, rotação, lado) — .pos/.csv
 *   - FZ/CAE (A!schema/S!dados separados por '!'): variante zlib pura
 *     (4 bytes LE + zlib) e variante RC6 criptografada (ASUS/ASRock),
 *     que exige a chave de 44 palavras do usuário — nenhuma chave é
 *     embutida neste código. Use parseBoardAsync (inflate é assíncrono
 *     no navegador) ou parseBoard no Node.
 * Não suportados (exigem chave ou nem o upstream lê): XZZPCB (DES+chave)
 * e Allegro binário.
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
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  // Math.min.apply estoura a pilha com placa grande (>~100 mil pinos)
  function minOf(a) { var m = Infinity;
    for (var i = 0; i < a.length; i++) if (a[i] < m) m = a[i]; return m; }
  function maxOf(a) { var m = -Infinity;
    for (var i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; }
  function sideFromCode(c) { return c === 1 ? 'top' : c === 2 ? 'bottom' : 'both'; }

  function emptyBoard(format) {
    return { format: format, outline: [], parts: [], pins: [], nails: [] };
  }

  /* ---------------- BRD2 ---------------- */
  function parseBRD2(text) {
    var board = emptyBoard('BRD2');
    var nets = Object.create(null), block = 0, maxY = 0;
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
      for (var k = Math.max(0, p.pinStart); k < end && k < board.pins.length; k++) {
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

  /* ---------------- ASC solto (conjunto de arquivos) ----------------
   * Algumas placas vêm como arquivos separados na mesma pasta:
   * format.asc (contorno) + pins.asc (componentes/pinos) e, quando
   * existe, nails.asc (test points). É o mesmo conteúdo das seções do
   * BDV combinado, só que em arquivos próprios — então juntamos as
   * seções com os marcadores e reusamos o parseBDV.
   * Aceita [{name, text|bytes}, ...] ou { 'format.asc': text, ... }.
   * Arquivos com outros nomes são ignorados (parts.asc/nets.asc, por
   * exemplo, não são necessários para desenhar a placa). */
  var ASC_SET_NAMES = ['format.asc', 'pins.asc', 'nails.asc'];
  function ascBaseName(name) {
    return String(name || '').split(/[\\/]/).pop().toLowerCase();
  }
  function parseASCSet(files) {
    var list = [];
    if (Array.isArray(files)) list = files;
    else if (files && typeof files === 'object')
      list = Object.keys(files).map(function (k) { return { name: k, text: files[k] }; });
    var byName = Object.create(null);
    list.forEach(function (f) {
      var base = ascBaseName(f && f.name);
      if (ASC_SET_NAMES.indexOf(base) === -1) return;
      var raw = f.text != null ? f.text : f.bytes;
      var bytes = typeof raw === 'string' ? null
        : (raw instanceof Uint8Array ? raw : new Uint8Array(raw || []));
      byName[base] = {
        text: typeof raw === 'string' ? raw
          : new TextDecoder('latin1').decode(bytes),
        bytes: bytes
      };
    });
    var missing = ['format.asc', 'pins.asc'].filter(function (n) { return !byName[n]; });
    if (missing.length) {
      var err = new Error('Conjunto ASC incompleto: faltou ' + missing.join(' e ') +
        '. Selecione format.asc e pins.asc juntos (e nails.asc, se tiver) ' +
        'na mesma pasta — um arquivo .asc sozinho não traz a placa inteira.');
      err.code = 'ASC_SET_INCOMPLETE';
      throw err;
    }
    // Variante codificada (mesma codificação do BDV): se o pins.asc não
    // tem nenhum "Part", tenta decodificar cada arquivo e só aceita se
    // o "Part" aparecer — sem fingir suporte ao que não decodificou.
    if (!/^Part\b/m.test(byName['pins.asc'].text) && byName['pins.asc'].bytes) {
      var decodedPins = new TextDecoder('latin1')
        .decode(decodeBDV(byName['pins.asc'].bytes));
      if (/^Part\b/m.test(decodedPins)) {
        ASC_SET_NAMES.forEach(function (n) {
          if (byName[n] && byName[n].bytes)
            byName[n].text = new TextDecoder('latin1').decode(decodeBDV(byName[n].bytes));
        });
      }
    }
    var combined = ASC_SET_NAMES.filter(function (n) { return byName[n]; })
      .map(function (n) {
        // remove um marcador que já venha no arquivo, p/ não duplicar a seção
        var body = byName[n].text.replace(new RegExp('^\\s*<<' +
          n.replace('.', '\\.') + '>>\\s*$', 'm'), '');
        return '<<' + n + '>>\n' + body;
      }).join('\n');
    var board = parseBDV(combined);
    board.format = 'ASC solto (format+pins' + (byName['nails.asc'] ? '+nails' : '') + ')';
    return finish(board);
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
    var partId = Object.create(null), nailNet = '', pinCount = {};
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
    var x1 = minOf(xs) - margin, x2 = maxOf(xs) + margin;
    var y1 = minOf(ys) - margin, y2 = maxOf(ys) + margin;
    board.outline = [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }];
  }

  /* ---------------- GenCAD ---------------- */
  function unquote(s) { return (s || '').replace(/^"|"$/g, ''); }
  function parseGenCAD(text) {
    var board = emptyBoard('GenCAD');
    var scale = 1000; // padrão MM -> micrômetros
    var shapes = Object.create(null), pads = Object.create(null), section = '', shape = null, comp = null, signal = '';
    var compByName = Object.create(null);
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
    var nets = Object.create(null), comps = Object.create(null), outlinePts = [];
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
        { x: minOf(xs), y: minOf(ys) },
        { x: maxOf(xs), y: minOf(ys) },
        { x: maxOf(xs), y: maxOf(ys) },
        { x: minOf(xs), y: maxOf(ys) }];
    } else outlineFromPins(board, 100);
    return board;
  }

  /* ---------------- KiCad (.kicad_pcb) ----------------
   * Formato texto aberto do KiCad: S-expressions em mm, Y para baixo,
   * ângulo do footprint anti-horário na tela. Lemos footprints/module
   * (referência, valor, lado, rotação), pads (número, rede, tamanho,
   * camadas), vias (como test points) e o contorno Edge.Cuts
   * (gr_line/gr_rect/gr_arc/gr_circle/gr_poly). Trilhas e zonas não
   * entram: o foco é boardview (componente/pino/rede). Coordenadas
   * convertidas p/ µm (×1000), como GenCAD/BVR. */
  function parseSexpr(text) {
    var root = [], stack = [root], i = 0, n = text.length;
    while (i < n) {
      var c = text.charAt(i);
      if (c === '(') { var node = []; stack[stack.length - 1].push(node); stack.push(node); i++; }
      else if (c === ')') { if (stack.length > 1) stack.pop(); i++; }
      else if (c === '"') {
        var s = ''; i++;
        while (i < n && text.charAt(i) !== '"') {
          if (text.charAt(i) === '\\' && i + 1 < n) { s += text.charAt(i + 1); i += 2; }
          else { s += text.charAt(i); i++; }
        }
        i++; stack[stack.length - 1].push({ q: s });
      } else if (/\s/.test(c)) { i++; }
      else {
        var a = '';
        while (i < n && !/[\s()]/.test(text.charAt(i))) { a += text.charAt(i); i++; }
        stack[stack.length - 1].push(a);
      }
    }
    return root[0] || [];
  }
  function sxVal(v) { return (v && typeof v === 'object' && !Array.isArray(v)) ? v.q : v; }
  function sxHead(node) { return (Array.isArray(node) && typeof node[0] === 'string') ? node[0] : ''; }
  function sxChildren(node, name) {
    var out = [];
    if (Array.isArray(node)) node.forEach(function (c) { if (sxHead(c) === name) out.push(c); });
    return out;
  }
  function sxChild(node, name) { var c = sxChildren(node, name); return c.length ? c[0] : null; }
  function sxXY(node) { return node ? { x: num(sxVal(node[1])), y: num(sxVal(node[2])) } : null; }
  function sxOnEdgeCuts(node) {
    var layer = sxChild(node, 'layer');
    return layer && sxVal(layer[1]) === 'Edge.Cuts';
  }
  function parseKiCad(text) {
    var board = emptyBoard('KiCad');
    var scale = 1000; // mm -> µm
    var root = parseSexpr(text);
    if (sxHead(root) !== 'kicad_pcb')
      throw new Error('Arquivo KiCad sem o bloco (kicad_pcb …) inicial.');
    var nets = Object.create(null);
    sxChildren(root, 'net').forEach(function (net) {
      nets[String(sxVal(net[1]))] = sxVal(net[2]) || '';
    });
    function netName(netNode) {
      if (!netNode) return '';
      return sxVal(netNode[2]) || nets[String(sxVal(netNode[1]))] || '';
    }
    // contorno: formas no Edge.Cuts; fica a de maior área (a placa)
    var shapes = [], segments = [];
    root.forEach(function (node) {
      var kind = sxHead(node);
      if (!sxOnEdgeCuts(node)) return;
      if (kind === 'gr_line') {
        var a = sxXY(sxChild(node, 'start')), b = sxXY(sxChild(node, 'end'));
        if (a && b) segments.push([a, b]);
      } else if (kind === 'gr_rect') {
        var s = sxXY(sxChild(node, 'start')), e = sxXY(sxChild(node, 'end'));
        if (s && e) shapes.push([s, { x: e.x, y: s.y }, e, { x: s.x, y: e.y }]);
      } else if (kind === 'gr_circle') {
        var c = sxXY(sxChild(node, 'center')), en = sxXY(sxChild(node, 'end'));
        if (c && en) {
          var r = Math.hypot(en.x - c.x, en.y - c.y), pts = [];
          for (var k = 0; k < 32; k++) {
            var t = k / 32 * Math.PI * 2;
            pts.push({ x: c.x + r * Math.cos(t), y: c.y + r * Math.sin(t) });
          }
          shapes.push(pts);
        }
      } else if (kind === 'gr_arc') {
        var st = sxXY(sxChild(node, 'start')), mid = sxXY(sxChild(node, 'mid')),
            ed = sxXY(sxChild(node, 'end'));
        if (st && mid && ed) shapes.push([st, mid, ed]);
      } else if (kind === 'gr_poly') {
        var ptsNode = sxChild(node, 'pts'), poly = [];
        if (ptsNode) sxChildren(ptsNode, 'xy').forEach(function (xy) { poly.push(sxXY(xy)); });
        if (poly.length > 2) shapes.push(poly);
      }
    });
    // encadeia os gr_line (podem vir fora de ordem) em polilinhas
    while (segments.length) {
      var chain = segments.shift().slice(), grew = true;
      while (grew && segments.length) {
        grew = false;
        for (var si = 0; si < segments.length; si++) {
          var seg = segments[si], head = chain[0], tail = chain[chain.length - 1];
          function near(p, q) { return Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.y - q.y) < 1e-6; }
          if (near(seg[0], tail)) { chain.push(seg[1]); }
          else if (near(seg[1], tail)) { chain.push(seg[0]); }
          else if (near(seg[1], head)) { chain.unshift(seg[0]); }
          else if (near(seg[0], head)) { chain.unshift(seg[1]); }
          else continue;
          segments.splice(si, 1); grew = true; break;
        }
      }
      if (chain.length > 2) shapes.push(chain);
    }
    var best = null, bestArea = -1;
    shapes.forEach(function (pts) {
      var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
      var area = (maxOf(xs) - minOf(xs)) *
                 (maxOf(ys) - minOf(ys));
      if (area > bestArea) { bestArea = area; best = pts; }
    });
    if (best) board.outline = best.map(function (p) {
      return { x: p.x * scale, y: p.y * scale };
    });
    // componentes e pinos
    root.forEach(function (fp) {
      if (sxHead(fp) !== 'footprint' && sxHead(fp) !== 'module') return;
      var layerNode = sxChild(fp, 'layer');
      var side = (layerNode && sxVal(layerNode[1]) === 'B.Cu') ? 'bottom' : 'top';
      var at = sxChild(fp, 'at');
      var ox = at ? num(sxVal(at[1])) : 0, oy = at ? num(sxVal(at[2])) : 0;
      var rot = at ? num(sxVal(at[3])) : 0;
      var rad = rot * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
      var ref = '', value = '';
      sxChildren(fp, 'property').forEach(function (prop) {
        if (sxVal(prop[1]) === 'Reference') ref = sxVal(prop[2]) || '';
        if (sxVal(prop[1]) === 'Value') value = sxVal(prop[2]) || '';
      });
      sxChildren(fp, 'fp_text').forEach(function (txt) {
        if (sxVal(txt[1]) === 'reference' && !ref) ref = sxVal(txt[2]) || '';
        if (sxVal(txt[1]) === 'value' && !value) value = sxVal(txt[2]) || '';
      });
      var pads = sxChildren(fp, 'pad').filter(function (pad) {
        return sxVal(pad[2]) !== 'np_thru_hole'; // furo de fixação não é pino
      });
      if (!pads.length) return; // logo/marca sem pad não é componente
      var partIdx = board.parts.length, through = false;
      pads.forEach(function (pad) {
        var type = sxVal(pad[2]) || '';
        if (type === 'thru_hole') through = true;
        var pat = sxChild(pad, 'at');
        var lx = pat ? num(sxVal(pat[1])) : 0, ly = pat ? num(sxVal(pat[2])) : 0;
        // rotação anti-horária na tela (Y p/ baixo): x'=x·cos+y·sin, y'=−x·sin+y·cos
        var wx = ox + lx * cos + ly * sin, wy = oy - lx * sin + ly * cos;
        var size = sxChild(pad, 'size');
        var pw = size ? num(sxVal(size[1])) : 0, ph = size ? num(sxVal(size[2])) : 0;
        var layersNode = sxChild(pad, 'layers'), layers = [];
        if (layersNode) layersNode.slice(1).forEach(function (l) { layers.push(sxVal(l)); });
        var padSide = side;
        if (type === 'thru_hole' || layers.indexOf('*.Cu') !== -1 ||
            (layers.indexOf('F.Cu') !== -1 && layers.indexOf('B.Cu') !== -1)) padSide = 'both';
        else if (layers.indexOf('B.Cu') !== -1) padSide = 'bottom';
        else if (layers.indexOf('F.Cu') !== -1) padSide = 'top';
        board.pins.push({
          x: wx * scale, y: wy * scale,
          net: netName(sxChild(pad, 'net')),
          side: padSide, name: String(sxVal(pad[1]) || ''), part: partIdx,
          radius: pw > 0 && ph > 0 ? Math.min(pw, ph) / 2 * scale : 0
        });
      });
      board.parts.push({
        name: ref || String(sxVal(fp[1]) || '?'), side: side,
        type: through ? 'ThroughHole' : 'SMD', p1: null, p2: null, value: value
      });
    });
    // vias viram test points (dá pra medir com a ponta de prova)
    sxChildren(root, 'via').forEach(function (via) {
      var at = sxChild(via, 'at');
      if (!at) return;
      board.nails.push({
        probe: 'VIA', x: num(sxVal(at[1])) * scale, y: num(sxVal(at[2])) * scale,
        net: netName(sxChild(via, 'net')), side: 'both'
      });
    });
    outlineFromPins(board, 1000);
    return board;
  }

  /* ---------------- EAGLE XML (.brd, versão 6+) ----------------
   * Placa do EAGLE (CadSoft/Autodesk) em XML, coordenadas em mm com Y
   * para cima. Os pads moram nos <package> das bibliotecas embutidas
   * (chave biblioteca+pacote: duas bibliotecas podem ter um "0805"
   * diferente), a posição/rotação em <elements> e a rede de cada pad
   * nos <contactref> de <signals>. rot="MR90" = espelhado (lado de
   * baixo) e girado: espelha o X local e nega o ângulo. Contorno =
   * camada 20 (Dimension) do <plain>. Vias viram test points.
   * Trilhas/planos não entram (foco boardview). EAGLE antigo binário
   * (pré-6) e esquemático .sch ganham erro honesto na detecção. */
  function xmlUnescape(s) {
    return String(s == null ? '' : s)
      .replace(/&#x([0-9a-fA-F]+);/g, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(parseInt(d, 10)); })
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }
  function xmlAttrs(s) {
    var o = {}, m, re = /([\w.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    while ((m = re.exec(s))) o[m[1]] = xmlUnescape(m[2] != null ? m[2] : m[3]);
    return o;
  }
  function parseEagleRot(rot) {
    var s = String(rot || 'R0').toUpperCase();
    var m = s.match(/([0-9]+(?:\.[0-9]+)?)\s*$/);
    return { mirrored: s.indexOf('M') !== -1, angle: m ? num(m[1]) : 0 };
  }
  function parseEagle(text) {
    if (!/<board[\s>]/.test(text))
      throw new Error('Arquivo EAGLE sem <board>: parece esquemático (.sch) ou ' +
        'biblioteca (.lbr). Abra o arquivo .brd da placa.');
    var board = emptyBoard('EAGLE');
    var scale = 1000; // mm -> µm
    var packages = Object.create(null), elements = [], padNet = Object.create(null), segments = [], shapes = [];
    var stack = [], curLibrary = '', curPackage = null, curSignal = '', curPolygon = null;
    var tagRe = /<(\/?)([a-zA-Z][\w.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g, m;
    while ((m = tagRe.exec(text))) {
      var closing = m[1] === '/', tag = m[2].toLowerCase(),
          attrs = xmlAttrs(m[3] || ''), selfClose = m[4] === '/';
      var inPlain = stack.indexOf('plain') !== -1;
      var inSignals = stack.indexOf('signals') !== -1;
      if (closing) {
        if (tag === 'package') curPackage = null;
        if (tag === 'library') curLibrary = '';
        if (tag === 'signal') curSignal = '';
        if (tag === 'polygon' && curPolygon) {
          if (curPolygon.length > 2) shapes.push(curPolygon);
          curPolygon = null;
        }
        var at = stack.lastIndexOf(tag);
        if (at !== -1) stack.length = at;
        continue;
      }
      if (tag === 'library' && stack.indexOf('libraries') !== -1) curLibrary = attrs.name || '';
      else if (tag === 'package' && stack.indexOf('packages') !== -1) {
        curPackage = [];
        packages[curLibrary + '\0' + (attrs.name || '')] = curPackage;
      } else if ((tag === 'smd' || tag === 'pad') && curPackage) {
        curPackage.push({
          name: attrs.name || '', x: num(attrs.x), y: num(attrs.y),
          smd: tag === 'smd', layer: parseInt(attrs.layer, 10) || 1,
          radius: tag === 'smd'
            ? Math.min(num(attrs.dx), num(attrs.dy)) / 2
            : (num(attrs.diameter) || num(attrs.drill)) / 2
        });
      } else if (tag === 'element' && stack.indexOf('elements') !== -1) {
        elements.push(attrs);
      } else if (tag === 'signal' && inSignals) {
        curSignal = attrs.name || '';
      } else if (tag === 'contactref' && inSignals) {
        padNet[(attrs.element || '') + '\0' + (attrs.pad || '')] = curSignal;
      } else if (tag === 'via' && inSignals) {
        board.nails.push({
          probe: 'VIA', x: num(attrs.x) * scale, y: num(attrs.y) * scale,
          net: curSignal, side: 'both'
        });
      } else if (inPlain && parseInt(attrs.layer, 10) === 20) {
        if (tag === 'wire') {
          segments.push([{ x: num(attrs.x1), y: num(attrs.y1) },
                         { x: num(attrs.x2), y: num(attrs.y2) }]);
        } else if (tag === 'rectangle') {
          var rx1 = num(attrs.x1), ry1 = num(attrs.y1), rx2 = num(attrs.x2), ry2 = num(attrs.y2);
          shapes.push([{ x: rx1, y: ry1 }, { x: rx2, y: ry1 },
                       { x: rx2, y: ry2 }, { x: rx1, y: ry2 }]);
        } else if (tag === 'circle') {
          var cx = num(attrs.x), cy = num(attrs.y), r = num(attrs.radius), pts = [];
          for (var k = 0; k < 32; k++) {
            var t = k / 32 * Math.PI * 2;
            pts.push({ x: cx + r * Math.cos(t), y: cy + r * Math.sin(t) });
          }
          if (r > 0) shapes.push(pts);
        } else if (tag === 'polygon') {
          curPolygon = [];
        }
      } else if (tag === 'vertex' && curPolygon) {
        curPolygon.push({ x: num(attrs.x), y: num(attrs.y) });
      }
      if (!selfClose) stack.push(tag);
    }
    // encadeia os wires do contorno (podem vir fora de ordem)
    while (segments.length) {
      var chain = segments.shift().slice(), grew = true;
      while (grew && segments.length) {
        grew = false;
        for (var si = 0; si < segments.length; si++) {
          var seg = segments[si], head = chain[0], tail = chain[chain.length - 1];
          var near = function (p, q) {
            return Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.y - q.y) < 1e-6;
          };
          if (near(seg[0], tail)) chain.push(seg[1]);
          else if (near(seg[1], tail)) chain.push(seg[0]);
          else if (near(seg[1], head)) chain.unshift(seg[0]);
          else if (near(seg[0], head)) chain.unshift(seg[1]);
          else continue;
          segments.splice(si, 1); grew = true; break;
        }
      }
      if (chain.length > 2) shapes.push(chain);
    }
    var best = null, bestArea = -1;
    shapes.forEach(function (pts) {
      var xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
      var area = (maxOf(xs) - minOf(xs)) *
                 (maxOf(ys) - minOf(ys));
      if (area > bestArea) { bestArea = area; best = pts; }
    });
    if (best) board.outline = best.map(function (p) {
      return { x: p.x * scale, y: p.y * scale };
    });
    elements.forEach(function (el) {
      var pads = packages[(el.library || '') + '\0' + (el.package || '')];
      if (!pads || !pads.length) return; // furo/logo sem pad não é componente
      var rot = parseEagleRot(el.rot);
      var side = rot.mirrored ? 'bottom' : 'top';
      var rad = (rot.mirrored ? -rot.angle : rot.angle) * Math.PI / 180;
      var cos = Math.cos(rad), sin = Math.sin(rad);
      var ox = num(el.x), oy = num(el.y), partIdx = board.parts.length, through = false;
      pads.forEach(function (pad) {
        if (!pad.smd) through = true;
        var lx = rot.mirrored ? -pad.x : pad.x, ly = pad.y;
        var padSide = !pad.smd ? 'both'
          : ((pad.layer === 16) !== rot.mirrored) ? 'bottom' : 'top';
        board.pins.push({
          x: (ox + lx * cos - ly * sin) * scale,
          y: (oy + lx * sin + ly * cos) * scale,
          net: padNet[(el.name || '') + '\0' + pad.name] || '',
          side: padSide, name: pad.name, part: partIdx,
          radius: pad.radius > 0 ? pad.radius * scale : 0
        });
      });
      board.parts.push({
        name: el.name || '?', side: side,
        type: through ? 'ThroughHole' : 'SMD', p1: null, p2: null,
        value: el.value || ''
      });
    });
    outlineFromPins(board, 1000);
    return board;
  }


  /* ---------------- IPC-D-356 / IPC-D-356A (.ipc/.d356) ----------------
   * Netlist de teste elétrico (bare-board test): registros de largura
   * fixa 317 (through-hole) e 327 (SMD) com rede (colunas 4-17),
   * referência-pino, acesso A00 (os dois lados)/A01 (topo)/A02+ (baixo
   * numa placa de 2 camadas), coordenadas X/Y e tamanho do pad.
   * P UNITS CUST 1 = métrico (unidade de 0,001 mm = 1 µm);
   * CUST 0 (ou ausente) = imperial (0,0001" = 2,54 µm). Tudo vira µm
   * interno, então medir mostra mm. Registros VIA viram test points,
   * 367 (furo de fixação sem rede) é ignorado e rede "N/C" vira vazia.
   * O formato não traz contorno nem valor: contorno = caixa dos pinos. */
  function parseIPC356(text) {
    var board = emptyBoard('IPC-D-356');
    var metric = /P\s+UNITS\s+(?:CUST\s+1|MM|METRIC)/i.test(text);
    var scale = metric ? 1 : 2.54; // unidade do arquivo -> µm
    function coord(v) {
      var n = parseFloat(v);
      if (v.indexOf('.') !== -1) return n * (metric ? 1000 : 25400);
      return n * scale;
    }
    var partByName = Object.create(null);
    text.split(/\r?\n/).forEach(function (raw) {
      var line = raw.replace(/\s+$/, '');
      var m = line.match(/^3(17|27|67)/);
      if (!m || m[1] === '67') return; // 367 = tooling hole, sem rede
      var through = m[1] === '17';
      var net = line.slice(3, 17).trim();
      if (net === 'N/C') net = '';
      var rest = line.slice(17);
      var cm = rest.match(/X([+-]?\d+(?:\.\d+)?)Y([+-]?\d+(?:\.\d+)?)/);
      if (!cm) return;
      var x = coord(cm[1]), y = coord(cm[2]);
      var head = rest.slice(0, cm.index);
      var access = head.match(/A(\d{2})/);
      var side = through || !access || access[1] === '00' ? 'both'
        : access[1] === '01' ? 'top' : 'bottom';
      var size = rest.slice(cm.index + cm[0].length)
        .match(/^X(\d+(?:\.\d+)?)Y(\d+(?:\.\d+)?)/);
      var radius = size ? Math.min(coord(size[1]), coord(size[2])) / 2 : 0;
      // referência e pino: "U1    -14" (ou "U1-14"); furo/acesso fora
      var clean = head.replace(/[DS]\d{4}[PNU]?/g, ' ')
        .replace(/A\d{2}/g, ' ').replace(/\bM\b/g, ' ');
      var toks = clean.trim().split(/\s+/).filter(Boolean);
      var ref = toks[0] || '', pin = '';
      if (toks[1]) pin = toks[1].replace(/^-/, '');
      else if (ref.indexOf('-') > 0) {
        var cut = ref.lastIndexOf('-');
        pin = ref.slice(cut + 1); ref = ref.slice(0, cut);
      }
      if (!ref || /^VIA$/i.test(ref)) {
        board.nails.push({ probe: 'VIA', x: x, y: y, net: net, side: side });
        return;
      }
      var part = partByName[ref];
      if (!part) {
        part = { name: ref, side: 'top', type: 'SMD', p1: null, p2: null,
                 value: '', _top: 0, _bottom: 0, _through: false, _idx: board.parts.length };
        partByName[ref] = part;
        board.parts.push(part);
      }
      if (through) part._through = true;
      if (side === 'top') part._top++;
      if (side === 'bottom') part._bottom++;
      board.pins.push({
        x: x, y: y, net: net, side: side, name: pin,
        part: part._idx, radius: radius
      });
    });
    board.parts.forEach(function (part) {
      part.side = part._bottom > part._top ? 'bottom' : 'top';
      part.type = part._through ? 'ThroughHole' : 'SMD';
      delete part._top; delete part._bottom; delete part._through; delete part._idx;
    });
    outlineFromPins(board, 1000);
    return board;
  }
  function looksLikeIPC356(text, ext) {
    var records = (text.match(/^3(?:17|27)/gm) || []).length;
    if (records < 2) return false;
    return ext === 'ipc' || ext === 'd356' || ext === '356' ||
      /P\s+UNITS\s+CUST/i.test(text) || /^C\s+IPC-D-356/im.test(text) ||
      /^999\s*$/m.test(text);
  }

  /* ---------------- Pick & Place / centroid ----------------
   * Lista de montagem (KiCad .pos, Altium, JLCPCB e afins): só traz
   * referência, valor, pacote, centro X/Y, rotação e lado — sem pinos
   * nem redes, e não inventamos nenhum. A caixa desenhada é estimada
   * pelo nome do pacote (0805, SOT-23…) só para localizar a peça;
   * pacote desconhecido vira caixa genérica de 3x3 mm. Coordenadas
   * convertidas para µm (mm x1000, mil x25,4, polegada x25400). */
  function ppNorm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function ppSplit(line, delim) {
    if (!delim) return (line.match(/"[^"]*"|\S+/g) || [])
      .map(function (f) { return f.replace(/^"|"$/g, ''); });
    var out = [], cur = '', quoted = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (quoted) {
        if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') quoted = false;
        else cur += c;
      } else if (c === '"') quoted = true;
      else if (c === delim) { out.push(cur.trim()); cur = ''; }
      else cur += c;
    }
    out.push(cur.trim());
    return out;
  }
  function ppHeaderMap(fields) {
    var alias = {
      ref: ['ref', 'designator', 'reference', 'component', 'part', 'refdes'],
      value: ['val', 'value', 'comment'],
      pkg: ['package', 'footprint'],
      x: ['posx', 'midx', 'centerx', 'centerxmm', 'centerxmil', 'centerxinch', 'x'],
      y: ['posy', 'midy', 'centery', 'centerymm', 'centerymil', 'centeryinch', 'y'],
      rot: ['rot', 'rotation', 'angle'],
      side: ['side', 'layer']
    };
    var map = {};
    fields.forEach(function (f, i) {
      var n = ppNorm(f);
      Object.keys(alias).forEach(function (k) {
        if (map[k] === undefined && alias[k].indexOf(n) !== -1) map[k] = i;
      });
    });
    return (map.ref !== undefined && map.x !== undefined && map.y !== undefined &&
      (map.pkg !== undefined || map.value !== undefined ||
       map.side !== undefined || map.rot !== undefined)) ? map : null;
  }
  function ppDelim(line) {
    if (line.indexOf('\t') !== -1) return '\t';
    if (line.indexOf(',') !== -1) return ',';
    if (line.indexOf(';') !== -1) return ';';
    return null;
  }
  function ppFindHeader(lines) {
    for (var i = 0; i < Math.min(lines.length, 40); i++) {
      var clean = lines[i].replace(/^\s*#+\s*/, '');
      var delim = ppDelim(clean);
      var map = ppHeaderMap(ppSplit(clean, delim));
      if (map) return { index: i, delim: delim, map: map, header: clean };
    }
    return null;
  }
  function ppCoord(v, scale) {
    var s = String(v == null ? '' : v).trim();
    var n = parseFloat(s.replace(',', '.'));
    if (isNaN(n)) return null;
    if (/mm$/i.test(s)) return n * 1000;
    if (/mil$/i.test(s)) return n * 25.4;
    if (/(in|inch|")$/i.test(s)) return n * 25400;
    return n * scale;
  }
  function ppPackageSize(pkg) { // mm, estimativa só p/ desenhar a caixa
    var p = String(pkg || '').toUpperCase();
    var chip = { '01005': [0.4, 0.2], '0201': [0.6, 0.3], '0402': [1.0, 0.5],
      '0603': [1.6, 0.8], '0805': [2.0, 1.25], '1206': [3.2, 1.6],
      '1210': [3.2, 2.5], '2010': [5.0, 2.5], '2512': [6.3, 3.2] };
    for (var k in chip) if (p.indexOf(k) !== -1) return chip[k];
    if (/SOT-?23/.test(p)) return [2.9, 2.4];
    if (/SOT-?223/.test(p)) return [6.5, 3.5];
    if (/SOIC|SO-?8|SOP-?8/.test(p)) return [5.0, 4.0];
    if (/QFN|DFN/.test(p)) return [5.0, 5.0];
    if (/BGA/.test(p)) return [10.0, 10.0];
    if (/DIP/.test(p)) return [7.6, 6.4];
    if (/TO-?220/.test(p)) return [10.0, 4.5];
    return [3.0, 3.0];
  }
  function parsePickPlace(text) {
    var board = emptyBoard('Pick&Place');
    var lines = text.split(/\r?\n/);
    var scale = 1000; // padrão mm -> µm
    var unit = text.match(/Unit\s*=\s*(mm|inch|mil)/i);
    if (unit) scale = unit[1].toLowerCase() === 'inch' ? 25400
      : unit[1].toLowerCase() === 'mil' ? 25.4 : 1000;
    var found = ppFindHeader(lines);
    if (!found) throw new Error('Arquivo Pick & Place sem cabeçalho ' +
      'reconhecível (esperado Ref/Designator, PosX/Mid X, PosY/Mid Y…).');
    if (/\(mil\)/i.test(found.header)) scale = 25.4;
    else if (/\(inch\)/i.test(found.header)) scale = 25400;
    var map = found.map;
    for (var i = found.index + 1; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line || line.charAt(0) === '#') continue;
      var f = ppSplit(line, found.delim);
      var name = (f[map.ref] || '').trim();
      var x = ppCoord(f[map.x], scale), y = ppCoord(f[map.y], scale);
      if (!name || x === null || y === null) continue;
      var pkg = map.pkg !== undefined ? (f[map.pkg] || '').trim() : '';
      var rot = map.rot !== undefined ? num(f[map.rot]) : 0;
      var sideTxt = map.side !== undefined ? String(f[map.side] || '') : '';
      var side = /bottom|bot|back|b\.cu/i.test(sideTxt) ? 'bottom' : 'top';
      var size = ppPackageSize(pkg);
      var swap = Math.abs(Math.sin(rot * Math.PI / 180)) > 0.7;
      var w = (swap ? size[1] : size[0]) * 1000 / 2;
      var h = (swap ? size[0] : size[1]) * 1000 / 2;
      board.parts.push({
        name: name, side: side, type: 'SMD',
        value: map.value !== undefined ? (f[map.value] || '').trim() : '',
        package: pkg, rotation: rot,
        p1: { x: x - w, y: y - h }, p2: { x: x + w, y: y + h }
      });
    }
    if (board.parts.length) {
      var xs = [], ys = [];
      board.parts.forEach(function (p) { xs.push(p.p1.x, p.p2.x); ys.push(p.p1.y, p.p2.y); });
      var m = 2000;
      board.outline = [
        { x: minOf(xs) - m, y: minOf(ys) - m },
        { x: maxOf(xs) + m, y: minOf(ys) - m },
        { x: maxOf(xs) + m, y: maxOf(ys) + m },
        { x: minOf(xs) - m, y: maxOf(ys) + m }];
    }
    return board;
  }
  function looksLikePickPlace(text, ext) {
    if (ext === 'pos' && /Module positions/i.test(text)) return true;
    return !!ppFindHeader(text.split(/\r?\n/));
  }


  /* ---------------- Gerber RS-274X / X2 (fabricação) ----------------
   * Camada de cobre/pasta/silkscreen/contorno (.gbr/.gtl/.gbl/.gm1…):
   * flashes de abertura (D03) viram pads, região G36 vira contorno.
   * Gerber clássico NÃO traz componente nem rede — nada é inventado.
   * Gerber X2 (v24) traz atributos de objeto: %TO.N,<rede>*%,
   * %TO.C,<referência>*% e %TO.P,<referência>,<pino>*% antes de cada
   * flash — aí o pad ganha rede/componente de verdade e a camada vira
   * um boardview pesquisável. %TF.FileFunction% define o lado da
   * camada (Copper,L1,Top / L2,Bot) e %TD% apaga atributos.
   * Coordenadas convertidas p/ µm (medir sai em mm). Sem X2, o lado
   * vem do nome do arquivo (.gbl/.gbs/.gbo/.gbp ou "bottom" = baixo). */
  function gerberSide(fileName) {
    return /\.(gbl|gbs|gbo|gbp)$|bottom|bot[_-]|[_-]bot/i.test(fileName || '')
      ? 'bottom' : 'top';
  }
  function parseGerber(text, fileName) {
    var board = emptyBoard('Gerber');
    var side = gerberSide(fileName);
    var unitScale = 1000; // mm -> µm
    var decX = 6, decY = 6;
    var apertures = {}; // Dnn -> raio em µm
    var curAp = null, cur = null, inRegion = false, regionPts = [];
    var contours = [];
    function coord(raw, dec) {
      if (raw.indexOf('.') !== -1) return parseFloat(raw) * unitScale;
      var neg = raw.charAt(0) === '-';
      var digits = raw.replace(/^[+-]/, '');
      var v = parseInt(digits, 10) / Math.pow(10, dec);
      return (neg ? -v : v) * unitScale;
    }
    // comandos estendidos %...% e blocos terminados em *
    var body = text.replace(/G04[^*]*\*/g, '');
    var extRe = /%([^%]*)%/g, m;
    while ((m = extRe.exec(body))) {
      var cmd = m[1].trim();
      var mm;
      if ((mm = cmd.match(/^FS[LT][AI]X(\d)(\d)Y(\d)(\d)/))) {
        decX = +mm[2]; decY = +mm[4];
      } else if (/^MOMM/.test(cmd)) unitScale = 1000;
      else if (/^MOIN/.test(cmd)) unitScale = 25400;
      else if ((mm = cmd.match(/^ADD(\d+)([A-Za-z][\w.]*)(?:,(.*))?$/))) {
        var params = (mm[3] || '').split('X').map(function (v) { return parseFloat(v); });
        var size = 0;
        if (mm[2] === 'C') size = params[0] || 0;
        else if (mm[2] === 'R' || mm[2] === 'O') size = Math.max(params[0] || 0, params[1] || 0);
        else if (mm[2] === 'P') size = params[0] || 0;
        apertures[+mm[1]] = size * unitScale / 2;
      }
    }
    // --- segunda passada, na ordem do arquivo: atributos X2 + blocos ---
    var objAttrs = {};        // .N rede, .C referência, .P [referência, pino]
    var fileSide = null, sawX2 = false;
    var partByName = Object.create(null), partPinSeq = Object.create(null);
    function unesc(s) {
      return String(s || '').replace(/\\u([0-9a-fA-F]{4})/g, function (_, h) {
        return String.fromCharCode(parseInt(h, 16));
      }).trim();
    }
    function handleExtended(rawCmd) {
      // um %...% pode trazer vários atributos separados por *
      rawCmd.split('*').forEach(function (sub) {
        var cmd = sub.trim(), mm;
        if ((mm = cmd.match(/^TO\.([A-Za-z]+),(.*)$/))) {
          sawX2 = true;
          var vals = mm[2].split(',').map(unesc);
          objAttrs[mm[1].toUpperCase()] = vals;
        } else if ((mm = cmd.match(/^TD(?:\.([A-Za-z]+))?$/))) {
          if (mm[1]) delete objAttrs[mm[1].toUpperCase()];
          else objAttrs = {};
        } else if ((mm = cmd.match(/^TF\.FileFunction,(.*)$/i))) {
          sawX2 = true;
          if (/,(Bot|Bottom)\b/i.test(mm[1])) fileSide = 'bottom';
          else if (/,Top\b/i.test(mm[1])) fileSide = 'top';
        }
      });
    }
    function partFor(ref) {
      if (partByName[ref] == null) {
        partByName[ref] = board.parts.length;
        board.parts.push({ name: ref, side: side, type: 'SMD', p1: null, p2: null });
        partPinSeq[ref] = 0;
      }
      return partByName[ref];
    }
    var tokensSeq = body.match(/%[^%]*%|[^%*]+\*/g) || [];
    tokensSeq.forEach(function (tok) {
      if (tok.charAt(0) === '%') { handleExtended(tok.slice(1, -1)); return; }
      var block = tok.replace(/\s+/g, '').replace(/\*$/, '');
      if (!block) return;
      if (/G36/.test(block)) { inRegion = true; regionPts = []; }
      if (/G37/.test(block)) {
        inRegion = false;
        if (regionPts.length > 2) contours.push(regionPts);
        regionPts = [];
      }
      var sel = block.match(/(?:G54)?D(\d+)$/);
      var xy = block.match(/X([+-]?[\d.]+)(?:Y([+-]?[\d.]+))?/);
      var yOnly = !xy && block.match(/Y([+-]?[\d.]+)/);
      var op = block.match(/D0([123])$/);
      if (xy || yOnly) {
        var nx = xy ? coord(xy[1], decX) : (cur ? cur.x : 0);
        var ny = xy && xy[2] !== undefined ? coord(xy[2], decY)
          : yOnly ? coord(yOnly[1], decY) : (cur ? cur.y : 0);
        var code = op ? +op[1] : 1;
        if (code === 3) {
          var net = objAttrs.N ? objAttrs.N[0] : '';
          var ref = (objAttrs.P && objAttrs.P[0]) ||
                    (objAttrs.C && objAttrs.C[0]) || '';
          var partIdx = ref ? partFor(ref) : -1;
          var pinName = objAttrs.P && objAttrs.P[1] ? objAttrs.P[1]
            : ref ? String(++partPinSeq[ref])
            : curAp ? 'D' + curAp : '';
          board.pins.push({
            x: nx, y: ny, net: net || '', side: side,
            name: pinName, part: partIdx,
            radius: curAp && apertures[curAp] ? apertures[curAp] : 0
          });
        } else if (inRegion && code === 1) {
          if (cur && !regionPts.length) regionPts.push({ x: cur.x, y: cur.y });
          regionPts.push({ x: nx, y: ny });
        }
        cur = { x: nx, y: ny };
      } else if (sel && +sel[1] >= 10) {
        curAp = +sel[1];
      }
    });
    if (sawX2) board.format = 'Gerber X2';
    if (fileSide) { // camada inteira de um lado só (FileFunction manda)
      board.pins.forEach(function (p) { p.side = fileSide; });
      board.parts.forEach(function (p) { p.side = fileSide; });
    }
    // caixa de cada componente X2 a partir dos pads
    board.parts.forEach(function (part, i) {
      var xs = [], ys = [];
      board.pins.forEach(function (pin) {
        if (pin.part === i) { xs.push(pin.x); ys.push(pin.y); }
      });
      if (xs.length) {
        var mg2 = 300;
        part.p1 = { x: minOf(xs) - mg2, y: minOf(ys) - mg2 };
        part.p2 = { x: maxOf(xs) + mg2, y: maxOf(ys) + mg2 };
      }
    });
    if (contours.length) {
      contours.sort(function (a, b) { return b.length - a.length; });
      board.outline = contours[0];
    } else if (board.pins.length) {
      var xs = board.pins.map(function (q) { return q.x; });
      var ys = board.pins.map(function (q) { return q.y; });
      var mg = 2000;
      board.outline = [
        { x: minOf(xs) - mg, y: minOf(ys) - mg },
        { x: maxOf(xs) + mg, y: minOf(ys) - mg },
        { x: maxOf(xs) + mg, y: maxOf(ys) + mg },
        { x: minOf(xs) - mg, y: maxOf(ys) + mg }];
    }
    return board;
  }
  var GERBER_EXTS = ['gbr', 'ger', 'pho', 'art', 'gtl', 'gbl', 'gts', 'gbs',
    'gto', 'gbo', 'gtp', 'gbp', 'gm1', 'gko', 'oln', 'gml', 'gpi', 'gpb',
    'gpt', 'top', 'bot', 'smt', 'smb', 'sst', 'ssb', 'cmp', 'sol', 'stc',
    'sts', 'plc', 'pls'];
  function looksLikeGerber(text, ext) {
    if (/%FS[LT][AI]X\d\dY\d\d/.test(text) || /%MO(MM|IN)\*/.test(text)) return true;
    return GERBER_EXTS.indexOf(ext) !== -1 && /%AD|G04|D0[123]\*/.test(text);
  }

  /* ---------------- Excellon (furação) ----------------
   * Arquivo de furos (.drl/.xln/.exc) do pacote de fabricação: cada furo
   * vira test point com a broca (T1 Ø0,8mm…). Não traz rede/componente.
   * METRIC/INCH, LZ/TZ e ;FILE_FORMAT respeitados; coordenadas p/ µm. */
  function parseExcellon(text) {
    var board = emptyBoard('Excellon');
    var metric = true, dec = 3, intDigits = 3;
    var tools = {}, curTool = null, cur = { x: 0, y: 0 }, inHeader = true;
    function coord(raw) {
      var scale = metric ? 1000 : 25400;
      if (raw.indexOf('.') !== -1) return parseFloat(raw) * scale;
      var neg = raw.charAt(0) === '-';
      var digits = raw.replace(/^[+-]/, '');
      var v = parseInt(digits, 10) / Math.pow(10, dec);
      return (neg ? -v : v) * scale;
    }
    function hole(x, y) {
      var t = tools[curTool];
      board.nails.push({
        probe: (curTool ? 'T' + curTool : '?') +
          (t ? ' Ø' + String(Math.round(t * 100) / 100).replace('.', ',') + 'mm' : ''),
        x: x, y: y, net: '', side: 'both', radius: t ? t * 500 : 0
      });
    }
    text.split(/\r?\n/).forEach(function (rawLine) {
      var line = rawLine.trim().toUpperCase();
      if (!line) return;
      var m;
      if ((m = line.match(/FILE_FORMAT\s*=\s*(\d+)\s*:\s*(\d+)/))) {
        intDigits = +m[1]; dec = +m[2]; return;
      }
      if (/^;/.test(line)) return;
      if (line === 'M48') { inHeader = true; return; }
      if (line === '%') { inHeader = false; return; }
      if (line === 'M30' || line === 'M02') { inHeader = false; return; }
      if (/^(METRIC|INCH)/.test(line)) {
        metric = line.indexOf('METRIC') === 0;
        if (!/FILE_FORMAT/.test(text)) dec = metric ? 3 : 4;
        var fm = line.match(/(\d+)\s*:\s*(\d+)/);
        if (fm) { intDigits = +fm[1]; dec = +fm[2]; }
        return;
      }
      if ((m = line.match(/^T(\d+)C([\d.]+)/))) {
        var dia = parseFloat(m[2]);
        tools[+m[1]] = metric ? dia : dia * 25.4; // guarda em mm
        if (!inHeader) curTool = +m[1];
        return;
      }
      if ((m = line.match(/^T(\d+)$/))) { curTool = +m[1]; inHeader = false; return; }
      if (/^G(90|91|05|93)/.test(line)) return;
      var slot = line.match(/G85X([+-]?[\d.]+)Y([+-]?[\d.]+)/);
      var xy = line.match(/X([+-]?[\d.]+)(?:Y([+-]?[\d.]+))?/);
      var yOnly = !xy && line.match(/^Y([+-]?[\d.]+)/);
      if (xy || yOnly) {
        var nx = xy ? coord(xy[1]) : cur.x;
        var ny = xy && xy[2] !== undefined ? coord(xy[2])
          : yOnly ? coord(yOnly[1]) : cur.y;
        hole(nx, ny);
        if (slot) hole(coord(slot[1]), coord(slot[2]));
        cur = { x: nx, y: ny };
      }
    });
    if (board.nails.length) {
      var xs = board.nails.map(function (q) { return q.x; });
      var ys = board.nails.map(function (q) { return q.y; });
      var mg = 2000;
      board.outline = [
        { x: minOf(xs) - mg, y: minOf(ys) - mg },
        { x: maxOf(xs) + mg, y: minOf(ys) - mg },
        { x: maxOf(xs) + mg, y: maxOf(ys) + mg },
        { x: minOf(xs) - mg, y: maxOf(ys) + mg }];
    }
    return board;
  }
  function looksLikeExcellon(text, ext) {
    if (['drl', 'xln', 'exc', 'nc', 'ncd', 'tap', 'drd'].indexOf(ext) !== -1)
      return /M48|METRIC|INCH|T\d+C/.test(text);
    return /^M48/m.test(text) && /^(METRIC|INCH)/m.test(text) && /T\d+C[\d.]+/.test(text);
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

  /* ---------------- TVW (Tebo-ICT View) ----------------
   * Binário little-endian multicamada (Lenovo/LCFC, Gigabyte…):
   * cabeçalho com strings Pascal ofuscadas por cifra de substituição
   * dependente da posição, camadas (silk/mask/cobre/furação/contorno)
   * com tabela de formas D-code, pads/linhas/arcos/superfícies,
   * tabela de nomes de redes, registro de probes/fixtures (pulado),
   * componentes com pinos e decals (não precisamos dos decals).
   * O elo pino→rede: pin.handle/8 = índice do pad na camada da peça
   * (part.layer é o índice da camada; tipo 1=TOP, 2=BOTTOM) e
   * pad.net = índice na tabela de redes. Coordenadas Fixed32 em
   * centésimos de mil → convertidas p/ µm (raw × 0,254), como
   * KiCad/EAGLE, p/ medir sair em mm. Estrutura conferida no
   * eagleview de Pavel Kovalenko (MIT) e num arquivo real de
   * ThinkPad T14 Gen 3 (LCFC JT4C0): 20 camadas, 2.787 redes,
   * 4.463 componentes, 13.156 pinos. Sem compressão nem chave:
   * só a ofuscação das strings do cabeçalho. */
  function decodeTVWString(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 97 && c <= 106) {           // a–j
        var x = c - (i % 3) - 4;
        if (x < 97) x += 10;
        out += String.fromCharCode(154 - x);
      } else if (c >= 107 && c <= 122) {   // k–z
        var y = c - (i % 10) - 5;
        out += String.fromCharCode(y < 107 ? y + 16 : y);
      } else if (c >= 65 && c <= 90) {     // A–Z
        var z = c + (i % 10) + 5;
        out += String.fromCharCode(z > 90 ? z - 26 : z);
      } else if (c >= 48 && c <= 57) {     // 0–9
        var w = c + (i % 3) + 4;
        if (w > 57) w -= 10;
        out += String.fromCharCode(w + 49);
      } else out += s[i];
    }
    return out;
  }
  function isTVW(bytes) {
    if (!bytes || bytes.length < 24) return false;
    var n = bytes[0];
    if (n < 10 || n > 40 || 1 + n > bytes.length) return false;
    var s = new TextDecoder('latin1').decode(bytes.subarray(1, 1 + n));
    return decodeTVWString(s).indexOf('Tebo-ictview') === 0;
  }
  function parseTVW(bytes) {
    var board = emptyBoard('TVW');
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var p = 0, SCALE = 0.254; // centésimo de mil -> µm
    function err(msg) { throw new Error('Arquivo TVW ' + msg + ' (posição ' + p + ').'); }
    function need(n) { if (p + n > bytes.length) err('truncado'); }
    function u8() { need(1); return bytes[p++]; }
    function bool8() { var v = u8(); if (v > 1) err('corrompido: flag ' + v); return v; }
    function u32() { need(4); var v = dv.getUint32(p, true); p += 4; return v; }
    function s32() { need(4); var v = dv.getInt32(p, true); p += 4; return v; }
    function skip(n) { need(n); p += n; }
    function vec() { var x = s32(), y = s32(); return { x: x, y: y }; }
    function pstr() {
      var n = u8(); need(n);
      var s = new TextDecoder('utf-8').decode(bytes.subarray(p, p + n));
      p += n; return s;
    }
    function count(what) {
      var n = u32();
      if (n > 4000000) err('corrompido: ' + what + ' = ' + n);
      return n;
    }

    /* cabeçalho */
    var type = decodeTVWString(pstr());
    if (type.indexOf('Tebo-ictview') !== 0)
      throw new Error('Arquivo .tvw não reconhecido como Tebo-ICT View ' +
        '(cabeçalho “' + type.slice(0, 24) + '”).');
    u32();                                    // constante 1
    var customer = decodeTVWString(pstr());   // fabricante do arquivo
    /* Duas variantes do formato TVW, de qualquer placa: a nova traz
     * 1 byte 0 antes da data; a antiga traz uma string
     * extra (ex.: fabricante) no lugar. Tenta as duas e fica com a
     * que alinha: nº de camadas são e mágica 2,1 da 1ª camada. */
    var headerStart = p, layerCount = 0, date = '';
    for (var variant = 0; variant < 2 && !layerCount; variant++) {
      p = headerStart;
      try {
        if (variant === 0) { if (u8() !== 0) continue; }
        else pstr();                          // string extra
        date = decodeTVWString(pstr());
        skip(3); u32(); u32(); u32();         // tamanhos desconhecidos
        var n = u32(), q = p;
        while (q + 4 <= bytes.length && dv.getUint32(q, true) === 0) q += 4;
        if (n >= 1 && n <= 128 && q + 12 <= bytes.length &&
            (dv.getUint32(q, true) === 3 || dv.getUint32(q, true) === 1) &&
            dv.getUint32(q + 4, true) === 2 && dv.getUint32(q + 8, true) === 1)
          layerCount = n;
      } catch (e) { /* tenta a outra variante */ }
    }
    if (!layerCount) err('corrompido: cabeçalho não alinhou (cliente “' +
      customer.slice(0, 24) + '”)');

    function shapeSize() { // retorna {w,h} crus; avança o registro inteiro
      if (u32() !== 1) err('corrompido: forma sem marcador');
      var size = vec(), kind = u32();
      if (kind === 0) skip(8);                       // redonda
      else if (kind === 1 || kind === 3) skip(8);    // retângulo / cantos
      else if (kind === 5) {                         // polígono
        u32(); pstr(); vec(); vec();
        var subs = count('sub-objetos de forma');
        for (var i = 0; i < subs; i++) {
          var t = u32();
          if (t === 2) { skip(12); skip(count('vértices') * 8); }
          else if (t === 5) { skip(12); vec(); vec(); s32(); }
          else err('corrompido: sub-objeto de forma ' + t);
        }
      } else err('corrompido: tipo de forma ' + kind);
      return size;
    }
    function skipPads(layer, shapes) {
      var n = count('pads'); if (!n) return;
      if (u32() !== 2) err('corrompido: seção de pads');
      var keep = layer.type === 1 || layer.type === 2;
      for (var i = 0; i < n; i++) {
        var net = s32(), dcode = u32(), pos = vec();
        var exposed = bool8(), copper = bool8(), tp = u8(), hole = false;
        if (dcode < 10 || dcode - 10 >= shapes.length)
          err('corrompido: D-code ' + dcode);
        if (copper) {
          var something = bool8();
          if (tp === 1) skip(12);
          if (exposed || something) { vec(); vec(); }
          hole = !!bool8(); u8();
          if (hole) { skip(7); vec(); u8(); }
        }
        if (keep) {
          var sh = shapes[dcode - 10];
          layer.pads.push({ net: net, x: pos.x, y: pos.y, hole: hole,
            r: Math.max(sh.x, sh.y) * SCALE / 2 });
        }
      }
    }
    function skipLines() {
      var n = count('linhas'); if (!n) return;
      if (u32() !== 0) err('corrompido: seção de linhas');
      skip(n * 24);
    }
    function skipArcs() {
      var n = count('arcos'); if (!n) return;
      if (u32() !== 0) err('corrompido: seção de arcos');
      skip(n * 28);
    }
    function skipSurfaces() {
      var n = count('superfícies'); if (!n) return;
      if (u32() !== 2) err('corrompido: seção de superfícies');
      for (var i = 0; i < n; i++) {
        s32(); skip(count('arestas') * 8); s32();
        var voids = count('recortes');
        for (var j = 0; j < voids; j++) { u32(); skip(count('arestas') * 8); }
        if (voids) u32();
      }
    }
    function skipUnknownItems() {
      var n = count('textos da camada'), i;
      u32();
      for (i = 0; i < n; i++) { pstr(); vec(); skip(24); skip(3); u32(); }
      if (n && u32() !== 0) err('corrompido: fim dos textos');
      if (u32() !== 7) err('corrompido: marcador da camada');
    }
    function skipTestpoints() {
      var i, n = count('test points');
      for (i = 0; i < n; i++) { bool8(); skip(16); vec(); s32(); bool8(); skip(12); }
      if (u32() !== 0 || u32() !== 4) err('corrompido: seção de test points');
      for (var sec = 0; sec < 2; sec++) {
        n = count('test points'); u32();
        for (i = 0; i < n; i++) {
          skip(12); vec(); vec(); vec(); bool8(); bool8(); bool8();
          u32(); s32(); bool8(); bool8(); bool8(); s32();
        }
      }
      n = count('sequência de teste');
      var param = u32();
      for (i = 0; i < n; i++) { u32(); u32(); bool8(); }
      if (param === 1) skip(12);
    }
    function layerHeader() {
      var magic1 = u32(), magic2 = u32();
      if (magic1 !== 2 || magic2 !== 1) err('corrompido: cabeçalho de camada');
      var name = pstr(); pstr(); pstr();       // nome, nome inicial, caminho CAD
      var type = u32(); u32(); u32();          // tipo, cores
      return { name: name, type: type, pads: [], segs: [] };
    }
    function logicLayer() {
      var layer = layerHeader(), shapes = [], maxD = u32(), i;
      if (maxD) {
        if (maxD < 10 || maxD > 100000) err('corrompido: D-codes = ' + maxD);
        for (i = 0; i < maxD - 10; i++) shapes.push(shapeSize());
        var order = u32();
        if (order !== 1 && order !== 2) err('corrompido: ordem da camada ' + order);
        if (u32() !== 0 || u32() !== 1) err('corrompido: flags da camada');
        skipPads(layer, shapes);
        skipLines(); skipArcs(); skipSurfaces();
        if (order === 2) { skip(16); skipLines(); skipArcs(); if (u32() !== 0) err('corrompido: fim da camada'); }
      }
      skipUnknownItems();
      skipTestpoints();
      return layer;
    }
    function throughLayer() {
      var layer = layerHeader();
      if (u32() !== 0 || u32() !== 0) err('corrompido: camada de furação');
      var tools = count('ferramentas de furação');
      if (!tools) return layer;   // camada de furação vazia (variante antiga)
      for (var i = 0; i < tools - 1; i++) { bool8(); bool8(); u32(); skip(20); skip(3); }
      if (u8() !== 0) err('corrompido: furação');
      var drills = count('furos'); u32(); skip(16);
      for (var j = 0; j < drills; j++) {
        var code = u8();
        if (code === 0x08) { s32(); u32(); vec(); }                 // furo
        else if (code === 0x0a) {                                   // segmento
          s32(); u32(); var a = vec(), b = vec(); u32();
          if (layer.type === 12) layer.segs.push([a, b]);           // contorno
        } else if (code === 0x0b) { s32(); u32(); vec(); vec(); u32(); } // arco
        else err('corrompido: código de furação ' + code);
      }
      return layer;
    }
    function loadLayer() {
      var kind = 0;
      for (var i = 0; i < 4 && !kind; i++) kind = u32();
      if (kind === 3) return logicLayer();
      if (kind === 1) return throughLayer();
      err('corrompido: tipo de objeto ' + kind);
    }

    var layers = [], li;
    for (li = 0; li < layerCount; li++) layers.push(loadLayer());
    skip(16);                                   // 4 dwords zero

    /* tabela de redes */
    var netCount = count('redes');
    if (u32() !== netCount) err('corrompido: tabela de redes');
    var nets = [];
    for (li = 0; li < netCount; li++) nets.push(pstr());

    /* probes/fixtures: só pular, com a estrutura certa p/ não desalinhar */
    function probeBox() { s32(); vec(); vec(); }
    function fixtureData() {
      u32(); skip(24); skip(3);
      var items = count('itens de fixture'), i;
      for (i = 0; i < items; i++) if (bool8()) { s32(); skip(20); u32(); }
      var boxes = count('caixas de fixture');
      u32(); vec(); vec();
      for (i = 0; i < boxes; i++) { u8(); skip(16); }
    }
    function probeData() {
      fixtureData(); vec(); vec();
      var boxes = count('caixas de probe');
      for (var i = 0; i < boxes; i++) { u32(); probeBox(); probeBox(); }
    }
    u32(); u32(); u32(); pstr(); u32();         // ProbeDB
    var packs = count('pacotes de probe');
    for (var pi = 0; pi < packs; pi++) {
      var probes = count('probes');
      for (var pj = 0; pj < probes; pj++) {
        bool8(); u32(); pstr(); skip(15 * 4);
        if (bool8()) probeData();
        u32(); bool8(); bool8(); bool8(); u8(); skip(12); probeBox(); probeBox();
      }
    }
    u32(); u32();                               // fixtures: 0, 7874
    for (li = 0; li < 8; li++) pstr();          // grades
    for (var fi = 0; fi < 2; fi++) {            // topo e fundo
      if (u32() !== 3) err('corrompido: fixture');
      pstr(); u32();
      var variants = count('variantes de fixture');
      for (var vi = 0; vi < variants; vi++) {
        pstr(); pstr(); bool8(); bool8(); fixtureData();
      }
      vec();                                    // área de trabalho
    }
    /* bloco de metadados da placa (a variante antiga tem 2 bytes a
     * menos no meio; tenta os dois tamanhos e fica com o que alinha
     * num nº de componentes são seguido de nome legível) */
    var metaStart = p, metaOk = false;
    for (var metaSkip = 6; metaSkip >= 4 && !metaOk; metaSkip -= 2) {
      p = metaStart;
      try {
        u32(); u32(); vec(); u32(); u32(); bool8(); bool8(); u8(); u8();
        skip(16); skip(metaSkip); u32(); u32(); u32(); u32(); u8(); u8();
        var pc = dv.getUint32(p, true), nameLen = bytes[p + 8];
        if (pc >= 1 && pc <= 200000 && nameLen >= 1 && nameLen <= 32 &&
            p + 9 + nameLen <= bytes.length) {
          metaOk = true;
          for (var ni = 0; ni < nameLen; ni++) {
            var ch = bytes[p + 9 + ni];
            if (ch < 32 || ch > 126) { metaOk = false; break; }
          }
        }
      } catch (e) { /* tenta o outro tamanho */ }
    }
    if (!metaOk) err('corrompido: metadados da placa não alinharam');

    /* componentes e pinos */
    var partCount = count('componentes'); u32();
    for (var ci = 0; ci < partCount; ci++) {
      var name = pstr(), bmin = vec(), bmax = vec();
      vec();                                    // centro
      var angle = s32(); u32();                 // rotação (graus), decal
      u32(); u32(); s32();                      // tipo, zero, altura
      var flag0 = bool8();
      var value = pstr(); pstr(); pstr();       // valor, tolerâncias
      var desc = pstr();                        // pacote/footprint
      if (flag0) { pstr(); u32(); }             // serial
      var pinCount = count('pinos da peça');
      var layerIdx = u32(); u32();
      var layer = layers[layerIdx] || { type: 0, pads: [] };
      var side = layer.type === 1 ? 'top' : layer.type === 2 ? 'bottom' : 'both';
      var part = { name: name, side: side, type: 'SMD', value: value,
        package: desc, rotation: angle,
        p1: { x: Math.min(bmin.x, bmax.x) * SCALE, y: Math.min(bmin.y, bmax.y) * SCALE },
        p2: { x: Math.max(bmin.x, bmax.x) * SCALE, y: Math.max(bmin.y, bmax.y) * SCALE } };
      var partIdx = board.parts.length;
      board.parts.push(part);
      var extTotal = 0;
      for (var ki = 0; ki < pinCount; ki++) {
        var handle = u32(); u32(); u32();       // handle, zero, id
        var pinName = pstr();
        extTotal += u32();                      // contatos do outro lado
        var pad = layer.pads[Math.floor(handle / 8)];
        if (!pad) continue;
        if (pad.hole) part.type = 'ThroughHole';
        board.pins.push({ x: pad.x * SCALE, y: pad.y * SCALE,
          net: nets[pad.net] || '', side: side, name: pinName,
          part: partIdx, radius: pad.r || undefined });
      }
      if (extTotal > 0) { // contatos espelhados do outro lado: só pular
        u32(); u32();
        for (var ei = 0; ei < extTotal; ei++) { u32(); u32(); u32(); pstr(); }
      }
    }

    /* Em conectores/slots o retângulo do arquivo vem deslocado dos
     * pinos (origem do decal): recentra o corpo nos pinos, mantendo
     * o tamanho, quando o deslocamento é grande demais p/ ser real. */
    board.parts.forEach(function (part, idx) {
      var xs = [], ys = [];
      board.pins.forEach(function (pin) {
        if (pin.part === idx) { xs.push(pin.x); ys.push(pin.y); }
      });
      if (!xs.length) return;
      var pcx = (minOf(xs) + maxOf(xs)) / 2;
      var pcy = (minOf(ys) + maxOf(ys)) / 2;
      var dx = pcx - (part.p1.x + part.p2.x) / 2;
      var dy = pcy - (part.p1.y + part.p2.y) / 2;
      if (Math.hypot(dx, dy) > 2000) {
        part.p1.x += dx; part.p2.x += dx;
        part.p1.y += dy; part.p2.y += dy;
      }
    });

    /* contorno: encadeia os segmentos da camada OUTLINE (tipo 12) */
    var segs = [];
    layers.forEach(function (l) { if (l.type === 12) segs = segs.concat(l.segs); });
    if (segs.length > 2) {
      var byPoint = {}, used = {}, best = [];
      segs.forEach(function (s, i) {
        [s[0], s[1]].forEach(function (pt) {
          var k = pt.x + ',' + pt.y;
          (byPoint[k] = byPoint[k] || []).push(i);
        });
      });
      segs.forEach(function (s, i) {
        if (used[i]) return;
        used[i] = 1;
        var loop = [s[0], s[1]], cur = s[1], guard = segs.length + 2;
        while ((cur.x !== loop[0].x || cur.y !== loop[0].y) && guard-- > 0) {
          var next = (byPoint[cur.x + ',' + cur.y] || []).filter(function (j) { return !used[j]; })[0];
          if (next === undefined) break;
          used[next] = 1;
          cur = (segs[next][0].x === cur.x && segs[next][0].y === cur.y) ? segs[next][1] : segs[next][0];
          loop.push(cur);
        }
        if (loop.length > best.length) best = loop;
      });
      if (best.length > 2)
        board.outline = best.map(function (pt) {
          return { x: pt.x * SCALE, y: pt.y * SCALE };
        });
    }
    if (board.outline.length <= 2) outlineFromPins(board, 2000);
    board.tvw = { customer: customer, date: date,
      layers: layers.map(function (l) { return l.name; }) };
    return board;
  }

  /* ---------------- FZ / CAE ----------------
   * Container: [4 bytes LE][zlib do conteúdo][4 bytes LE][zlib da
   * descrição][4 bytes LE = tamanho do bloco de descrição]. O conteúdo
   * é texto colunar separado por '!': linhas "A!COLUNA!COLUNA..." abrem
   * um bloco (REFDES, NET_NAME, TESTVIA, ...) e linhas "S!valor!..."
   * são os dados. Na variante criptografada (ASUS .fz, ASRock .cae) o
   * arquivo inteiro passa por um fluxo RC6 (ver artigo do RC6) cuja
   * chave de 44 palavras de 32 bits NÃO vem no OpenBoardView nem aqui:
   * quem abre fornece a própria chave (opts.fzKey / opts.caeKey).
   * Estrutura conferida no FZFile.cpp do OpenBoardView (MIT). */
  var FZ_PARITY = [0,1,1,0,1,0,1,0,0,0,1,0,0,1,1,0,1,1,0,1,0,0,
                   0,1,1,1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,1,1,0,1];
  var CAE_PARITY = [1,0,1,0,0,1,0,1,1,1,1,1,1,0,0,0,0,1,1,1,0,1,
                    0,1,1,0,0,0,1,0,0,0,1,0,1,0,1,1,0,1,1,1,0,0];

  function fzError(code, msg) { var e = new Error(msg); e.code = code; return e; }

  // Aceita texto colado (0x........, separados por espaço/vírgula/linha)
  // ou array de números. Retorna Uint32Array(44) ou null se vazio.
  function parseFZKey(input) {
    if (input == null || input === '') return null;
    var words;
    if (Array.isArray(input) || input instanceof Uint32Array) {
      words = Array.prototype.map.call(input, function (v) { return v >>> 0; });
    } else {
      var found = String(input).match(/0x[0-9a-fA-F]+|\b[0-9a-fA-F]{8}\b/g) || [];
      words = found.map(function (t) { return parseInt(t, 16) >>> 0; });
    }
    if (!words.length) return null;
    if (words.length !== 44)
      throw fzError('FZ_KEY_INVALID', 'Chave FZ inválida: são 44 valores hexadecimais ' +
        'de 32 bits, mas foram encontrados ' + words.length + '.');
    return new Uint32Array(words);
  }

  // Paridade de cada palavra, como no OpenBoardView: serve para detectar
  // chave digitada/colada errada antes de tentar descriptografar.
  function checkFZKey(key, kind) {
    var parity = kind === 'cae' ? CAE_PARITY : FZ_PARITY;
    if (!key || key.length !== 44) return false;
    for (var i = 0; i < 44; i++) {
      var t = key[i] >>> 0;
      t ^= t >>> 16; t ^= t >>> 8; t ^= t >>> 4; t ^= t >>> 2; t ^= t >>> 1;
      if (((~t) & 1) !== parity[i]) return false;
    }
    return true;
  }

  function rotl32(a, b) {
    b &= 31;
    return ((a << b) | (a >>> (32 - b))) >>> 0;
  }

  // Fluxo RC6 do formato FZ: a cada byte, o estado (A,B,C,D) passa por
  // 20 rodadas e o byte de saída é entrada XOR (A & 0xFF); o histórico
  // de 16 bytes que alimenta o próximo estado é o texto CIFRADO.
  // feedOutput=false descriptografa (histórico = entrada, que é o
  // cifrado); feedOutput=true criptografa (histórico = saída) e só é
  // usado nos testes para gerar amostras sintéticas.
  function fzRc6Crypt(bytes, key, feedOutput) {
    var out = new Uint8Array(bytes.length);
    var ibuf = new Uint8Array(16);
    var A = 0, B = 0, C = 0, D = 0;
    for (var pos = 0; pos < bytes.length; pos++) {
      B = (B + key[0]) >>> 0;
      D = (D + key[1]) >>> 0;
      for (var i = 1; i <= 20; i++) {
        var t = rotl32(Math.imul(B, (2 * B + 1) | 0), 5);
        var u = rotl32(Math.imul(D, (2 * D + 1) | 0), 5);
        A = (rotl32((A ^ t) >>> 0, u) + key[2 * i]) >>> 0;
        C = (rotl32((C ^ u) >>> 0, t) + key[2 * i + 1]) >>> 0;
        var tmp = A; A = B; B = C; C = D; D = tmp;
      }
      A = (A + key[42]) >>> 0;
      C = (C + key[43]) >>> 0;
      var inByte = bytes[pos];
      var outByte = (inByte ^ (A & 0xff)) & 0xff;
      out[pos] = outByte;
      ibuf.copyWithin(0, 1);
      ibuf[15] = feedOutput ? outByte : inByte;
      A = (ibuf[0] | (ibuf[1] << 8) | (ibuf[2] << 16) | (ibuf[3] << 24)) >>> 0;
      B = (ibuf[4] | (ibuf[5] << 8) | (ibuf[6] << 16) | (ibuf[7] << 24)) >>> 0;
      C = (ibuf[8] | (ibuf[9] << 8) | (ibuf[10] << 16) | (ibuf[11] << 24)) >>> 0;
      D = (ibuf[12] | (ibuf[13] << 8) | (ibuf[14] << 16) | (ibuf[15] << 24)) >>> 0;
    }
    return out;
  }

  function isZlibAt(bytes, off) {
    return off >= 0 && off + 1 < bytes.length && bytes[off] === 0x78 &&
      (((bytes[off] << 8) | bytes[off + 1]) % 31) === 0;
  }

  // Devolve {content:[ini,fim], descr:[ini,fim]|null} já descriptografado,
  // ou lança erro com .code FZ_KEY_MISSING / FZ_KEY_INVALID / FZ_DECRYPT_FAILED.
  function fzPlainSections(bytes, kind, keyInput) {
    var ext = kind === 'cae' ? 'cae' : 'fz';
    var plain = bytes;
    if (!isZlibAt(bytes, 4) && !isZlibAt(bytes, 0)) {
      var key = parseFZKey(keyInput);
      if (!key)
        throw fzError('FZ_KEY_MISSING', 'arquivo .' + ext + ' criptografado: cole a chave ' +
          ext.toUpperCase() + ' nas configurações (44 valores hexadecimais). ' +
          'Sem a chave do fabricante ele não abre.');
      if (!checkFZKey(key, kind))
        throw fzError('FZ_KEY_INVALID', 'Chave ' + ext.toUpperCase() + ' inválida: a paridade ' +
          'das 44 palavras não confere — confira se colou a chave inteira e certa ' +
          'nas configurações.');
      plain = fzRc6Crypt(bytes, key, false);
      if (!isZlibAt(plain, 4) && !isZlibAt(plain, 0))
        throw fzError('FZ_DECRYPT_FAILED', 'Não consegui descriptografar o .' + ext +
          ' com a chave salva (paridade ok, mas o conteúdo não abriu). ' +
          'Confira se a chave é mesmo a deste arquivo nas configurações.');
    }
    var contentStart = isZlibAt(plain, 4) ? 4 : 0;
    var descr = null, contentEnd = plain.length;
    if (plain.length > 12) {
      var dv = new DataView(plain.buffer, plain.byteOffset, plain.byteLength);
      var descrBlock = dv.getUint32(plain.length - 4, true);
      // candidatos p/ início do zlib da descrição (o 1º é o do OpenBoardView)
      var cands = [plain.length - descrBlock + 4, plain.length - descrBlock,
                   plain.length - 4 - descrBlock];
      for (var i = 0; i < cands.length; i++) {
        if (cands[i] > contentStart + 2 && isZlibAt(plain, cands[i])) {
          descr = [cands[i], plain.length - 4];
          contentEnd = Math.max(contentStart + 2, cands[i] - 4);
          break;
        }
      }
    }
    return { plain: plain, content: [contentStart, contentEnd], descr: descr };
  }

  var INFLATE_MAX = 128 * 1024 * 1024; // teto anti zip-bomb (.fz falso)
  function inflateSyncNode(bytes) {
    if (typeof require !== 'function') return null;
    var zlib;
    try { zlib = require('zlib'); }
    catch (e) {
      if (e && e.code === 'MODULE_NOT_FOUND') return null;
      throw e;
    }
    try {
      return new Uint8Array(zlib.inflateSync(Buffer.from(bytes),
        { maxOutputLength: INFLATE_MAX }));
    } catch (e) {
      if (e && (e.code === 'ERR_BUFFER_TOO_LARGE' ||
                /maxOutputLength|too large/i.test(e.message || '')))
        throw new Error('Arquivo .fz/.cae descompacta p/ mais de 128 MB — ' +
          'não parece boardview válido (ou está corrompido).');
      throw new Error('Arquivo .fz/.cae truncado ou corrompido ' +
        '(a descompressão falhou). Confira se o download veio inteiro.');
    }
  }

  async function inflateZlib(bytes) {
    var sync = null;
    try { sync = inflateSyncNode(bytes); } catch (e) { sync = null; }
    if (sync) return sync;
    if (typeof DecompressionStream === 'undefined')
      throw new Error('Este navegador não tem DecompressionStream para abrir o .fz.');
    async function attempt(slice) {
      var stream = new Blob([slice]).stream()
        .pipeThrough(new DecompressionStream('deflate'));
      var reader = stream.getReader(), chunks = [], total = 0;
      for (;;) {
        var r = await reader.read();
        if (r.done) break;
        total += r.value.length;
        if (total > INFLATE_MAX) {
          try { await reader.cancel(); } catch (e) { /* já fechou */ }
          throw new Error('Arquivo .fz/.cae descompacta p/ mais de 128 MB — ' +
            'não parece boardview válido (ou está corrompido).');
        }
        chunks.push(r.value);
      }
      var out = new Uint8Array(total), off = 0;
      chunks.forEach(function (c) { out.set(c, off); off += c.length; });
      return out;
    }
    try {
      return await attempt(bytes);
    } catch (e) {
      // alguns navegadores reclamam de bytes depois do fim do stream zlib:
      // tenta aparar o rabo (prefixos de seção / tamanho no fim do arquivo)
      var trims = [4, 8, 12];
      for (var i = 0; i < trims.length; i++) {
        if (bytes.length > trims[i] + 2) {
          try { return await attempt(bytes.subarray(0, bytes.length - trims[i])); }
          catch (e2) { /* tenta o próximo */ }
        }
      }
      if (e && /128 MB/.test(e.message || '')) throw e;
      throw new Error('Arquivo .fz/.cae truncado ou corrompido ' +
        '(a descompressão falhou). Confira se o download veio inteiro.');
    }
  }

  function parseFZText(contentText, descrText, kind) {
    var board = emptyBoard(kind === 'cae' ? 'CAE' : 'FZ');
    var multiplier = 1; // coordenadas em thou (0.001"); mm vira thou x25.4
    var block = '', partId = Object.create(null);
    function ensurePart(name, side) {
      if (partId[name] === undefined) {
        partId[name] = board.parts.length;
        board.parts.push({ name: name, side: side || 'top', type: 'SMD', p1: null, p2: null });
      }
      return partId[name];
    }
    contentText.replace(/,/g, '.').split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      if (line === 'UNIT:millimeters') { multiplier = 25.4; return; }
      if (line.charAt(0) === 'A' && line.charAt(1) === '!') {
        block = line.split('!')[1] || '';
        return;
      }
      if (line.charAt(0) !== 'S' || line.charAt(1) !== '!') return;
      var f = line.split('!'); // f[0]='S', dados a partir de f[1]
      if (block === 'REFDES' && f.length >= 6) {
        // REFDES!CIC!SNAME!MIRROR!ROTATE!...
        var idx = ensurePart(f[1]);
        board.parts[idx].side = f[4] === 'YES' ? 'bottom' : 'top';
      } else if (block === 'NET_NAME' && f.length >= 9) {
        // NET_NAME!REFDES!PIN_NUMBER!PIN_NAME!PIN_X!PIN_Y!TEST_POINT!RADIUS!
        var ci = ensurePart(f[2]);
        var pinName = (f[3] === '' || f[3] === '0') ? f[4] : f[3];
        var radius = num(f[8]) / 100;
        if (radius < 0.5) radius = 0.5;
        board.pins.push({
          x: num(f[5]) * multiplier, y: num(f[6]) * multiplier,
          net: f[1] || '', side: board.parts[ci].side, name: pinName,
          probe: f[7] || '', radius: radius * multiplier, part: ci
        });
      } else if (block === 'TESTVIA' && f.length >= 10) {
        // S!Y!NET!REFDES!PIN_NUMBER!PIN_NAME!X!Y!LOC(T/B)!RADIUS!
        board.nails.push({
          probe: f[4] || '', net: f[2] || '',
          x: num(f[6]) * multiplier, y: num(f[7]) * multiplier,
          side: f[8] === 'T' ? 'top' : 'bottom'
        });
      }
    });
    if (descrText) {
      // descrição/BOM: 2 linhas de cabeçalho, depois campos por TAB:
      // partnumber, descrição, quantidade, locais (REFDES...), partnumber2
      descrText.split(/\r?\n/).slice(2).forEach(function (raw) {
        var line = raw.replace(/\r$/, '');
        if (!line.trim() || line.charAt(0) === 's') return;
        var f = line.split('\t');
        if (f.length < 4 || !f[1]) return;
        f[3].trim().split(/\s+/).forEach(function (loc) {
          if (partId[loc] !== undefined && !board.parts[partId[loc]].value)
            board.parts[partId[loc]].value = f[1].trim();
        });
      });
    }
    outlineFromPins(board, 20);
    return board;
  }

  function fzBoardFromTexts(contentBytes, descrBytes, kind) {
    var contentText = new TextDecoder('latin1').decode(contentBytes);
    if (contentText.indexOf('A!') === -1)
      throw fzError('FZ_DECRYPT_FAILED', 'O conteúdo do .' + kind +
        ' não parece boardview (sem blocos A!/S!). A chave pode estar errada.');
    var descrText = descrBytes ? new TextDecoder('latin1').decode(descrBytes) : '';
    return finish(parseFZText(contentText, descrText, kind));
  }

  // Síncrono: só onde há zlib síncrono (Node). No navegador use o async.
  function parseFZ(bytes, kind, keyInput) {
    var sec = fzPlainSections(bytes, kind, keyInput);
    var content = inflateSyncNode(sec.plain.subarray(sec.content[0], sec.content[1]));
    if (!content)
      throw new Error('Formato .' + kind + ' precisa de descompressão assíncrona ' +
        'neste ambiente — use parseBoardAsync.');
    var descr = null;
    if (sec.descr) {
      try { descr = inflateSyncNode(sec.plain.subarray(sec.descr[0], sec.descr[1])); }
      catch (e) { descr = null; } // descrição é opcional
    }
    return fzBoardFromTexts(content, descr, kind);
  }

  async function parseFZAsync(bytes, kind, keyInput) {
    var sec = fzPlainSections(bytes, kind, keyInput);
    var content = await inflateZlib(sec.plain.subarray(sec.content[0], sec.content[1]));
    var descr = null;
    if (sec.descr) {
      try { descr = await inflateZlib(sec.plain.subarray(sec.descr[0], sec.descr[1])); }
      catch (e) { descr = null; }
    }
    return fzBoardFromTexts(content, descr, kind);
  }

  /* ---------------- detecção ---------------- */
  function parseBoard(bytes, fileName, opts) {
    // bytes: Uint8Array | ArrayBuffer | string; fileName opcional (.fz/.cst…)
    // opts opcional: { fzKey, caeKey } — chave de 44 palavras (texto ou array)
    opts = opts || {};
    var ext = (fileName || '').toLowerCase().match(/\.([a-z0-9_]+)$/);
    ext = ext ? ext[1] : '';
    if ((ext === 'fz' || ext === 'cae') && typeof bytes !== 'string') {
      var fzBytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      return parseFZ(fzBytes, ext, ext === 'cae' ? opts.caeKey : opts.fzKey);
    }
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
      if (ext === 'tvw' || isTVW(u8)) return finish(parseTVW(u8));
      if (ext === 'cst') return finish(parseCST(u8));
      // CST sem extensão/renomeado: fareja a seção CPad e só aceita se
      // o parse fechar com pinos (binário qualquer não vira CST)
      if (new TextDecoder('latin1').decode(u8).indexOf('CPad') !== -1) {
        try { var cst = parseCST(u8); if (cst.pins.length) return finish(cst); }
        catch (e) { /* não era CST: segue a detecção */ }
      }
      // EAGLE antigo (pré-6) é binário: registro inicial 0x10 + era + 0x00
      if ((ext === 'brd' || ext === 'sch') && u8.length > 4 && u8[0] === 0x10 &&
          (u8[1] === 0x80 || u8[1] === 0x00) && u8[3] === 0x00)
        throw new Error('Arquivo EAGLE antigo (binário, antes da versão 6): ' +
          'abra no EAGLE e salve de novo (vira XML) para abrir aqui.');
      // FZ-zlib reconhecido pelo conteúdo (zlib logo após os 4 bytes de tamanho)
      if (isZlibAt(u8, 4)) {
        try { return parseFZ(u8, 'fz', opts.fzKey); }
        catch (e) {
          if (/parseBoardAsync/.test(e.message)) throw e;
          /* não era FZ de verdade: segue a detecção normal */
        }
      }
      // BRD clássico codificado
      if (u8.length > 4 && u8[0] === 0x23 && u8[1] === 0xe2 && u8[2] === 0x63 && u8[3] === 0x28)
        text = new TextDecoder('latin1').decode(decodeBRD(u8));
      else text = new TextDecoder('latin1').decode(u8);
      if (text.indexOf('<<format.asc>>') === -1 && text.indexOf('<<pins.asc>>') === -1 &&
          !/BRDOUT:|BVRAW_FORMAT|str_length:|GENCAD|Protel_Advanced_PCB|###Panel Added|\(kicad_pcb|<eagle[\s>]/.test(text.slice(0, 8192))) {
        // tenta decodificar BDV e só aceita se aparecerem os marcadores
        var decoded = new TextDecoder('latin1').decode(decodeBDV(u8));
        if (decoded.indexOf('<<format.asc>>') !== -1 && decoded.indexOf('<<pins.asc>>') !== -1)
          text = decoded;
      }
    }
    if ((text.indexOf('(kicad_pcb') !== -1 || /<eagle[\s>]/.test(text) || ext === 'pos' || ext === 'csv') && u8) // UTF-8 (rede com acento)
      text = new TextDecoder('utf-8').decode(u8);
    var board = null;
    if (looksLikeExcellon(text, ext)) board = parseExcellon(text);
    else if (looksLikeGerber(text, ext)) board = parseGerber(text, fileName);
    else if (looksLikeIPC356(text, ext)) board = parseIPC356(text);
    else if (looksLikePickPlace(text, ext)) board = parsePickPlace(text);
    else if (/<eagle[\s>]/.test(text)) board = parseEagle(text);
    else if (text.indexOf('(kicad_pcb') !== -1) board = parseKiCad(text);
    else if (text.indexOf('BVRAW_FORMAT_3') !== -1) board = parseBVR3(text);
    else if (text.indexOf('BVRAW_FORMAT_1') !== -1) board = parseBVR1(text);
    else if (text.indexOf('BRDOUT:') !== -1 && text.indexOf('NETS:') !== -1) board = parseBRD2(text);
    else if (text.indexOf('str_length:') !== -1 && text.indexOf('var_data:') !== -1) board = parseBRD(text);
    else if (text.indexOf('<<format.asc>>') !== -1 && text.indexOf('<<pins.asc>>') !== -1) board = parseBDV(text);
    else if (text.indexOf('GENCAD') !== -1 && text.indexOf('$HEADER') !== -1) board = parseGenCAD(text);
    else if (text.indexOf('|KIND=Protel_Advanced_PCB') !== -1 && text.indexOf('Binary') === -1) board = parseAD(text);
    else if (text.indexOf('###Panel Added') !== -1 && text.indexOf('C_PIN') !== -1) board = parseCAD(text);
    if (!board && ASC_SET_NAMES.indexOf(ascBaseName(fileName)) !== -1) {
      // um .asc do conjunto sozinho: orienta a selecionar os arquivos juntos
      var ascErr = new Error('“' + ascBaseName(fileName) + '” é só uma parte do ' +
        'conjunto ASC. Selecione format.asc e pins.asc juntos (e nails.asc, ' +
        'se tiver) — com Ctrl/Cmd+clique, ou arrastando os três de uma vez.');
      ascErr.code = 'ASC_SET_INCOMPLETE';
      throw ascErr;
    }
    if (!board) throw new Error('Formato não reconhecido. Suportados: BRD/BRD2 (.brd), ' +
      'BVR1/BVR3 (.bvr), BDV/ASC (.bv) e ASC solto (format.asc+pins.asc juntos), ' +
      'GenCAD e CAD (.cad), AD Protel/Altium ASCII (.pcb), ' +
      'CST (.cst), TVW Tebo-ICT (.tvw), KiCad (.kicad_pcb), EAGLE XML (.brd), IPC-D-356 (.ipc/.d356), Pick & Place/centroid (.pos/.csv), Gerber RS-274X (.gbr/.gtl/.gbl), furação Excellon (.drl) e FZ/CAE (.fz/.cae, criptografado exige a chave nas configurações).');
    return finish(board);
  }

  // Versão assíncrona: necessária no navegador p/ .fz/.cae (DecompressionStream).
  // Os demais formatos caem no parseBoard síncrono.
  async function parseBoardAsync(bytes, fileName, opts) {
    opts = opts || {};
    var ext = (fileName || '').toLowerCase().match(/\.([a-z0-9_]+)$/);
    ext = ext ? ext[1] : '';
    if (typeof bytes !== 'string') {
      var u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      if (ext === 'fz' || ext === 'cae')
        return parseFZAsync(u8, ext, ext === 'cae' ? opts.caeKey : opts.fzKey);
      if (isZlibAt(u8, 4)) {
        try { return await parseFZAsync(u8, 'fz', opts.fzKey); }
        catch (e) {
          if (e.code) throw e; // erro de chave/conteúdo FZ: mostra p/ o usuário
          /* não era FZ: segue p/ detecção normal */
        }
      }
    }
    return parseBoard(bytes, fileName, opts);
  }

  function finish(board) {
    // peça fantasma do CST ('...') sozinha não é placa
    var realParts = board.parts.filter(function (p) { return p.name !== '...'; });
    if (!realParts.length && !board.pins.length && !board.nails.length)
      throw new Error('Arquivo reconhecido como ' + board.format + ', mas sem componentes/pinos legíveis.');
    // pino apontando p/ peça inexistente (arquivo corrompido) vira solto,
    // em vez de quebrar a interface depois
    board.pins.forEach(function (pin) {
      if (pin.part == null || pin.part < 0 || pin.part >= board.parts.length)
        pin.part = -1;
      if (!isFinite(pin.x)) pin.x = 0;
      if (!isFinite(pin.y)) pin.y = 0;
    });
    // caixas dos componentes a partir dos pinos quando o formato não traz
    // p1/p2 — uma passada só nos pinos (antes: peças × pinos)
    var bounds = board.parts.map(function () { return null; });
    board.pins.forEach(function (pin) {
      if (pin.part < 0) return;
      var b = bounds[pin.part];
      if (!b) bounds[pin.part] = b = { x1: pin.x, y1: pin.y, x2: pin.x, y2: pin.y };
      else {
        if (pin.x < b.x1) b.x1 = pin.x;
        if (pin.y < b.y1) b.y1 = pin.y;
        if (pin.x > b.x2) b.x2 = pin.x;
        if (pin.y > b.y2) b.y2 = pin.y;
      }
    });
    board.parts.forEach(function (p, i) {
      if (p.p1 && p.p2) return;
      var b = bounds[i];
      if (b) { p.p1 = { x: b.x1, y: b.y1 }; p.p2 = { x: b.x2, y: b.y2 }; }
    });
    return board;
  }

  var SUPPORTED_EXTENSIONS = ['brd', 'bvr', 'bv', 'bdv', 'asc', 'cad',
    'gencad', 'pcb', 'ad', 'cst', 'tvw', 'fz', 'cae', 'f2b', 'kicad_pcb', 'ipc',
    'd356', '356', 'pos', 'csv', 'txt'].concat(GERBER_EXTS,
    ['drl', 'xln', 'exc', 'nc', 'ncd', 'tap', 'drd']);
  var api = { SUPPORTED_EXTENSIONS: SUPPORTED_EXTENSIONS,
              parseBoard: parseBoard, parseBoardAsync: parseBoardAsync,
              parseBRD2: parseBRD2, parseBVR1: parseBVR1,
              parseBVR3: parseBVR3, parseBDV: parseBDV, decodeBDV: decodeBDV,
              parseASCSet: parseASCSet,
              parseBRD: parseBRD, decodeBRD: decodeBRD, parseCAD: parseCAD,
              parseGenCAD: parseGenCAD, parseAD: parseAD, parseCST: parseCST, parseTVW: parseTVW, parseKiCad: parseKiCad, parseEagle: parseEagle, parseIPC356: parseIPC356, parsePickPlace: parsePickPlace,
              parseGerber: parseGerber, parseExcellon: parseExcellon,
              parseFZ: parseFZ, parseFZAsync: parseFZAsync, parseFZText: parseFZText,
              parseFZKey: parseFZKey, checkFZKey: checkFZKey,
              fzRc6Crypt: fzRc6Crypt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BoardParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
