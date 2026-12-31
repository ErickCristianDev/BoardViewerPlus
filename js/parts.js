/* BoardViewer Plus — ficha técnica do componente (código original, v25.05)
 * Lógica pura, sem DOM: roda no navegador (window.BoardParts) e no Node.
 * 1) Decodifica o valor que o arquivo traz (10k, 4R7, 10uF/25V, 100n,
 *    2.2uH, 16MHz, código SMD 103/104…) sem inventar o que não está lá.
 * 2) Estima o encapsulamento pelo pacote do arquivo ou, sem ele, pelas
 *    dimensões/passo dos pinos — sempre rotulado como estimativa.
 * 3) Guia de teste no multímetro por tipo de peça (o que medir, o que
 *    esperar, o cuidado) usando as redes ligadas de verdade.
 * 4) Substitutos/doadores na própria placa: mesmo tipo, valor e pacote.
 * 5) Lista de troca/compra por placa, agrupada p/ exportar TXT/CSV. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardParts = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function norm(s) { return String(s == null ? '' : s).trim().toUpperCase(); }
  function naturalCmp(a, b) {
    return String(a).localeCompare(String(b), 'pt-BR', { numeric: true });
  }
  function trimNum(v, dec) {
    var f = Math.pow(10, dec == null ? 3 : dec);
    return String(Math.round(v * f) / f).replace('.', ',');
  }

  /* ---------- tipo da peça pelo prefixo da referência ---------- */
  var KINDS = [
    { id: 'capacitor', label: 'Capacitor', re: /^(EC|TC|PC|C)\d/ },
    { id: 'resistor', label: 'Resistor', re: /^(PR|RN|RP|R)\d/ },
    { id: 'led', label: 'LED', re: /^LED\d/ },
    { id: 'diode', label: 'Diodo', re: /^(PD|ZD|TVS|D)\d/ },
    { id: 'inductor', label: 'Indutor/bobina', re: /^(PL|FB|FL|L)\d/ },
    { id: 'mosfet', label: 'MOSFET/transistor', re: /^(PQ|Q|TR|T)\d/ },
    { id: 'ic', label: 'CI', re: /^(PU|UE|UB|IC|U)\d/ },
    { id: 'connector', label: 'Conector', re: /^(PJ|CN|CON|USB|DC|BAT|J)\d/ },
    { id: 'fuse', label: 'Fusível/proteção', re: /^(PF|PTC|NTC|MOV|F)\d/ },
    { id: 'crystal', label: 'Cristal/oscilador', re: /^(XTAL|OSC|Y|X)\d/ },
    { id: 'switch', label: 'Chave/botão', re: /^(SW|BTN|K|S)\d/ },
    { id: 'testpoint', label: 'Test point', re: /^(TP|TST|MH|H)\d/ }
  ];
  function kindOf(part, pinCount) {
    var name = norm(part && part.name);
    for (var i = 0; i < KINDS.length; i++)
      if (KINDS[i].re.test(name)) return KINDS[i];
    if (pinCount === 2) return { id: 'generic2', label: 'Componente de 2 pinos' };
    if (pinCount >= 3) return { id: 'ic', label: 'CI/componente' };
    return { id: 'other', label: 'Componente' };
  }
  function isPolarizedCap(part) {
    if (!part || kindOf(part, 2).id !== 'capacitor') return false;
    if (/^(EC|TC|PC)\d/.test(norm(part.name))) return true;
    var hint = norm([part.value, part.type, part.package, part.desc,
      part.description].join(' '));
    return /(ELETROL|ELECTROL|TANTAL|TÂNTAL|POLARIZ|POLARIZED|ALUMIN)/.test(hint);
  }

  /* ---------- formatação SI (pt-BR) ---------- */
  function fmtOhms(v) {
    if (v == null || !isFinite(v)) return '';
    if (v === 0) return '0 Ω (jumper)';
    if (v >= 1e6) return trimNum(v / 1e6) + ' MΩ';
    if (v >= 1e3) return trimNum(v / 1e3) + ' kΩ';
    return trimNum(v) + ' Ω';
  }
  function fmtFarads(v) {
    if (v == null || !isFinite(v) || v <= 0) return '';
    if (v >= 1e-3) return trimNum(v * 1e3) + ' mF';
    if (v >= 1e-6) return trimNum(v * 1e6) + ' µF';
    if (v >= 1e-9) return trimNum(v * 1e9) + ' nF';
    return trimNum(v * 1e12) + ' pF';
  }
  function fmtHenrys(v) {
    if (v == null || !isFinite(v) || v <= 0) return '';
    if (v >= 1e-3) return trimNum(v * 1e3) + ' mH';
    if (v >= 1e-6) return trimNum(v * 1e6) + ' µH';
    return trimNum(v * 1e9) + ' nH';
  }

  /* Código SMD impresso: 103 = 10×10³. Só vira "código" quando o valor
   * do arquivo é exatamente 3/4 dígitos — e mesmo assim é apresentado
   * como possibilidade, porque 100 também pode ser 100 Ω/100 pF no BOM. */
  function smdCode(raw) {
    var s = String(raw || '').trim();
    if (!/^\d{3,4}$/.test(s)) return null;
    var sig = parseInt(s.slice(0, -1), 10), exp = parseInt(s.slice(-1), 10);
    if (sig === 0) return 0;
    return sig * Math.pow(10, exp);
  }

  /* ---------- decodificação do valor ---------- */
  function parseValue(part, pinCount) {
    var kind = kindOf(part, pinCount);
    var raw = String(part && part.value || '').trim();
    var out = {
      kind: kind.id, kindLabel: kind.label, raw: raw, base: null,
      unit: '', display: '', tolerance: null, voltage: null,
      current: null, power: null, dielectric: '', codeBase: null,
      codeDisplay: '', model: '', notes: []
    };
    if (!raw) {
      out.notes.push('o arquivo não traz o valor desta peça');
      return out;
    }
    var s = raw.replace(/[µμΜ]/g, 'u').replace(/Ω/g, 'R');
    var up = s.toUpperCase();
    var m;
    m = up.match(/(\d+(?:[.,]\d+)?)\s*%/);
    if (m) out.tolerance = parseFloat(m[1].replace(',', '.'));
    m = up.match(/(?:^|[\s\/,(])(\d+(?:[.,]\d+)?)\s*V(?:DC)?\b/);
    if (m && kind.id !== 'resistor') out.voltage = parseFloat(m[1].replace(',', '.'));
    m = s.match(/(\d+(?:[.,]\d+)?)\s*(mA|A|AMP)\b/);
    if (m && (kind.id === 'fuse' || kind.id === 'inductor' || kind.id === 'diode'))
      out.current = parseFloat(m[1].replace(',', '.')) *
        (m[2] === 'mA' ? 1e-3 : 1); // v25.31: fusível de 500mA
    m = up.match(/(\d+)\s*\/\s*(\d+)\s*W\b/);
    if (m && kind.id === 'resistor')
      out.power = parseInt(m[1], 10) / parseInt(m[2], 10);
    else {
      m = up.match(/(\d+(?:[.,]\d+)?)\s*W\b/);
      if (m && kind.id === 'resistor') out.power = parseFloat(m[1].replace(',', '.'));
    }
    m = up.match(/\b(X7R|X5R|C0G|NP0|Y5V|Z5U)\b/);
    if (m) out.dielectric = m[1];

    if (kind.id === 'resistor') {
      out.unit = 'Ω';
      // v25.31: '10mΩ' é shunt de 0,01 Ω — o toUpperCase virava 10 MΩ
      var milliM = raw.match(/^(\d+(?:[.,]\d+)?)\s*m[Ωω]$/);
      if (milliM) out.base = parseFloat(milliM[1].replace(',', '.')) / 1000;
      m = up.match(/^(\d+)R(\d+)$/) || up.match(/^R(\d+)$/);
      if (m) out.base = parseFloat((m[2] != null ? m[1] : '0') + '.' + (m[2] != null ? m[2] : m[1]));
      if (out.base == null) {
        m = up.match(/^(\d+(?:[.,]\d+)?)\s*([KM])(\d+)?(?![\d])/);
        if (m) {
          var v = parseFloat(m[1].replace(',', '.'));
          if (m[3]) v = parseFloat(m[1].replace(',', '.') + '.' + m[3]);
          out.base = v * (m[2] === 'K' ? 1e3 : 1e6);
        }
      }
      if (out.base == null) {
        m = up.match(/^(\d+(?:[.,]\d+)?)\s*(?:R|OHM|OHMS)?\b/);
        if (m) out.base = parseFloat(m[1].replace(',', '.'));
      }
      out.display = fmtOhms(out.base);
      var code = smdCode(raw);
      if (code != null && code !== out.base) {
        out.codeBase = code;
        out.codeDisplay = fmtOhms(code);
        out.notes.push('se “' + raw + '” for o código impresso no corpo, vale ' +
          out.codeDisplay);
      }
      if (out.base === 0) out.notes.push('resistor de 0 Ω = jumper/link');
    } else if (kind.id === 'capacitor') {
      out.unit = 'F';
      m = up.match(/^(\d+(?:[.,]\d+)?)\s*([UNP])(\d+)?\s*F?\b/) ||
          up.match(/^(\d+)([UNP])(\d+)\s*F?\b/);
      if (m) {
        var cv = parseFloat(m[1].replace(',', '.'));
        if (m[3]) cv = parseFloat(m[1].replace(',', '.') + '.' + m[3]);
        out.base = cv * (m[2] === 'U' ? 1e-6 : m[2] === 'N' ? 1e-9 : 1e-12);
      } else {
        m = up.match(/^(\d+(?:[.,]\d+)?)\s*MF\b/);
        if (m) out.base = parseFloat(m[1].replace(',', '.')) * 1e-3;
      }
      out.display = fmtFarads(out.base);
      var ccode = smdCode(raw);
      if (ccode != null) {
        out.codeBase = ccode * 1e-12; // código de capacitor é em pF
        out.codeDisplay = fmtFarads(out.codeBase);
        out.notes.push('se “' + raw + '” for o código impresso, vale ' +
          out.codeDisplay + ' (código em pF)');
      }
      if (isPolarizedCap(part))
        out.notes.push('polarizado: respeitar o +/− na troca');
    } else if (kind.id === 'inductor') {
      out.unit = 'H';
      m = up.match(/^(\d+(?:[.,]\d+)?)\s*([UNM])(\d+)?\s*H?\b/);
      if (m) {
        var lv = parseFloat(m[1].replace(',', '.'));
        if (m[3]) lv = parseFloat(m[1].replace(',', '.') + '.' + m[3]);
        out.base = lv * (m[2] === 'M' ? 1e-3 : m[2] === 'U' ? 1e-6 : 1e-9);
      }
      out.display = fmtHenrys(out.base);
    } else if (kind.id === 'crystal') {
      m = up.match(/(\d+(?:[.,]\d+)?)\s*(MHZ|KHZ|HZ)\b/);
      if (m) {
        var fv = parseFloat(m[1].replace(',', '.'));
        out.base = fv * (m[2] === 'MHZ' ? 1e6 : m[2] === 'KHZ' ? 1e3 : 1);
        out.unit = 'Hz';
        out.display = m[2] === 'MHZ' ? trimNum(fv) + ' MHz'
          : m[2] === 'KHZ' ? trimNum(fv) + ' kHz' : trimNum(fv) + ' Hz';
      } else out.model = raw;
    } else if (kind.id === 'diode' || kind.id === 'led') {
      if (/SCHOTTKY/.test(up)) out.notes.push('Schottky (queda baixa, ~0,2–0,45 V)');
      if (/ZENER|ZD/.test(up)) out.notes.push('zener — a tensão dele importa na troca');
      if (/TVS/.test(up)) out.notes.push('TVS de proteção — tensão de disparo importa');
      if (kind.id === 'led') out.notes.push('LED: polaridade e cor importam');
      if (!out.voltage && !out.current) out.model = raw;
      out.display = [out.voltage ? trimNum(out.voltage) + ' V' : '',
        out.current ? trimNum(out.current) + ' A' : ''].filter(Boolean).join(' · ');
    } else if (kind.id === 'fuse') {
      out.display = [out.current ? trimNum(out.current) + ' A' : '',
        out.voltage ? trimNum(out.voltage) + ' V' : ''].filter(Boolean).join(' · ');
      if (!out.display) out.model = raw;
    } else {
      // CI/MOSFET/conector: o "valor" costuma ser o código/modelo da peça
      out.model = raw;
      out.display = raw;
    }
    if (out.tolerance != null)
      out.notes.push('tolerância ±' + trimNum(out.tolerance) + '%');
    if (out.voltage != null && kind.id === 'capacitor')
      out.notes.push('tensão máxima ' + trimNum(out.voltage) +
        ' V — substituto tem que ser igual ou maior');
    if (out.dielectric) out.notes.push('dielétrico ' + out.dielectric);
    if (out.power != null)
      out.notes.push('potência ' + trimNum(out.power) + ' W');
    return out;
  }

  /* ---------- encapsulamento ---------- */
  function mmPerUnit(format) {
    var f = String(format || '');
    if (/BVR|BDV|ASC|CAD|GenCAD|KiCad|EAGLE|IPC|Pick|Gerber|Excellon/.test(f))
      return 0.001;
    if (/^(FZ|CAE)$/.test(f)) return 0.0254;
    return null;
  }
  var CHIP_SIZES = [ // [código, comprimento mm, largura mm]
    ['0201', 0.6, 0.3], ['0402', 1.0, 0.5], ['0603', 1.6, 0.8],
    ['0805', 2.0, 1.25], ['1206', 3.2, 1.6], ['1210', 3.2, 2.5],
    ['1812', 4.5, 3.2], ['2010', 5.0, 2.5], ['2512', 6.3, 3.2]
  ];
  function chipFromDims(longMm, shortMm) {
    var best = null, bestErr = 1e9;
    CHIP_SIZES.forEach(function (c) {
      var err = Math.abs(longMm - c[1]) / c[1] +
        (shortMm > 0 ? Math.abs(shortMm - c[2]) / c[2] : 0);
      if (err < bestErr) { bestErr = err; best = c; }
    });
    return bestErr <= 0.9 ? best[0] : '';
  }
  function partPins(board, partIdx) {
    var out = [];
    (board.pins || []).forEach(function (pin, i) {
      if (pin.part === partIdx) out.push(i);
    });
    return out;
  }
  function packageInfo(board, partIdx) {
    var part = board && board.parts && board.parts[partIdx];
    if (!part) return null;
    var pinIdxs = part._pins && part._pins.length ? part._pins
      : partPins(board, partIdx);
    var info = {
      label: '', source: '', chip: '', pinCount: pinIdxs.length,
      longMm: null, shortMm: null, pitchMm: null, note: '', useful: false
    };
    var scale = mmPerUnit(board.format);
    if (scale) {
      var xs = [], ys = [];
      pinIdxs.forEach(function (i) {
        xs.push(board.pins[i].x); ys.push(board.pins[i].y);
      });
      if (part.p1 && part.p2) {
        info.longMm = Math.max(Math.abs(part.p2.x - part.p1.x),
          Math.abs(part.p2.y - part.p1.y)) * scale;
        info.shortMm = Math.min(Math.abs(part.p2.x - part.p1.x),
          Math.abs(part.p2.y - part.p1.y)) * scale;
      } else if (xs.length) {
        var dx = (Math.max.apply(null, xs) - Math.min.apply(null, xs)) * scale;
        var dy = (Math.max.apply(null, ys) - Math.min.apply(null, ys)) * scale;
        info.longMm = Math.max(dx, dy); info.shortMm = Math.min(dx, dy);
      }
      // passo: menor distância entre pinos vizinhos
      var best = Infinity;
      for (var a = 0; a < pinIdxs.length; a++)
        for (var b = a + 1; b < pinIdxs.length; b++) {
          var pa = board.pins[pinIdxs[a]], pb = board.pins[pinIdxs[b]];
          var d = Math.hypot(pa.x - pb.x, pa.y - pb.y) * scale;
          if (d > 0.05 && d < best) best = d;
        }
      if (isFinite(best)) info.pitchMm = Math.round(best * 100) / 100;
    }
    var pkg = String(part.package || '').trim();
    if (pkg) {
      info.source = 'arquivo';
      info.useful = true;
      info.label = pkg;
      var cm = pkg.match(/(?:^|[^0-9])(0201|0402|0603|0805|1206|1210|1812|2010|2512)(?![0-9])/);
      if (cm) info.chip = cm[1];
      return info;
    }
    info.source = 'estimado';
    if (info.pinCount === 2 && info.longMm) {
      // sem p1/p2 o "comprimento" é a distância entre pads: o corpo é
      // um pouco maior que isso
      var bodyLong = part.p1 && part.p2 ? info.longMm : info.longMm * 1.45;
      info.chip = chipFromDims(bodyLong, part.p1 && part.p2 ? info.shortMm : 0);
      if (info.chip) {
        info.useful = true;
        info.label = info.chip + ' (estimado)';
        info.note = 'estimado pela geometria dos pinos — confirmar com paquímetro';
        return info;
      }
    }
    if (info.pinCount === 3 && info.pitchMm) {
      info.useful = info.pitchMm <= 1.1;
      info.label = info.pitchMm <= 1.1 ? 'SOT-23 ou similar (estimado)'
        : '3 pinos, passo ' + trimNum(info.pitchMm, 2) + ' mm (estimado)';
      info.note = 'confirmar o encapsulamento antes de comprar';
      return info;
    }
    if (info.pinCount >= 4) {
      var fam = '';
      if (info.pitchMm && Math.abs(info.pitchMm - 1.27) < 0.15 &&
          [8, 14, 16, 20, 24, 28].indexOf(info.pinCount) >= 0)
        fam = 'SOIC-' + info.pinCount + ' (estimado)';
      else if (info.pitchMm && info.pitchMm <= 0.65 && info.longMm &&
               info.shortMm && Math.abs(info.longMm - info.shortMm) < 1.2)
        fam = 'QFN/DFN-' + info.pinCount + ' (estimado)';
      else if (info.pitchMm && Math.abs(info.pitchMm - 0.65) < 0.12)
        fam = 'TSSOP/SSOP-' + info.pinCount + ' (estimado)';
      info.useful = !!fam;
      info.label = fam || (info.pinCount + ' pinos' +
        (info.pitchMm ? ', passo ' + trimNum(info.pitchMm, 2) + ' mm' : '') +
        ' (estimado)');
      info.note = 'encapsulamento estimado pelo passo/pinos — confirmar';
      return info;
    }
    info.label = info.pinCount ? info.pinCount + ' pino(s)' : 'sem pinos no arquivo';
    info.note = scale ? '' : 'formato sem escala conhecida p/ estimar o tamanho';
    return info;
  }

  /* ---------- guia de teste no multímetro ---------- */
  function isGroundNet(net) {
    return /^(GND|AGND|DGND|PGND|SGND|GROUND|VSS|EARTH)/.test(norm(net));
  }
  function testGuide(board, partIdx) {
    var part = board && board.parts && board.parts[partIdx];
    if (!part) return [];
    var pinIdxs = part._pins && part._pins.length ? part._pins
      : partPins(board, partIdx);
    var pins = pinIdxs.map(function (i) { return board.pins[i]; });
    var nets = pins.map(function (p) { return String(p.net || ''); });
    var val = parseValue(part, pins.length);
    var steps = [];
    function add(title, how, expect) {
      steps.push({ title: title, how: how, expect: expect });
    }
    var railNet = nets.filter(function (n) { return n && !isGroundNet(n); })[0] || '';
    var toGnd = nets.some(isGroundNet);
    switch (val.kind) {
      case 'resistor':
        add('Resistência (placa desligada)',
          'Multímetro em Ω entre os 2 pinos' +
            (val.display ? '; esperado ~' + val.display : '') + '.',
          val.base === 0 ? '≈0 Ω (é jumper). Aberto = trilha/pino rompido.'
            : 'perto do valor nominal. Na placa, caminho em paralelo pode ' +
              'baixar a leitura — na dúvida, levante um terminal.');
        break;
      case 'capacitor':
        add('Curto p/ GND (placa desligada)',
          'Modo diodo/continuidade entre os pinos' +
            (railNet && toGnd ? ' (' + railNet + ' × GND)' : '') + '.',
          'não pode apitar fechado nem dar ~0 V no diodo. Curto aqui é ' +
            'suspeito clássico de rail em curto.');
        add('Capacitância/ESR (fora ou com um terminal levantado)',
          'Capacímetro' + (val.display ? ' — esperado ~' + val.display : '') +
            '; ESR alto também condena, mesmo com capacitância ok.',
          'dentro da tolerância' +
            (val.tolerance ? ' (±' + trimNum(val.tolerance) + '%)' : '') +
            '. Inchado/vazando troca sem medir.');
        break;
      case 'diode': case 'led':
        add('Queda de diodo (placa desligada)',
          'Modo diodo nos dois sentidos. Faixa do corpo = cátodo (K).',
          val.kind === 'led'
            ? 'conduz num sentido só (LED pode acender fraquinho); aberto nos dois = morto.'
            : 'conduz num sentido só (~0,2–0,45 V Schottky, ~0,5–0,8 V comum); ' +
              '~0 nos dois = curto, aberto nos dois = aberto.');
        break;
      case 'inductor':
        add('Continuidade da bobina (placa desligada)',
          'Ω entre os pinos' + (railNet ? ' (rail ' + railNet + ')' : '') + '.',
          'resistência bem baixa (frações de Ω a poucos Ω). Aberto = bobina ' +
            'rompida; na placa o caminho em paralelo pode mascarar.');
        break;
      case 'fuse':
        add('Continuidade (placa desligada)',
          'Continuidade/Ω entre os pinos' +
            (val.current ? '; fusível de ' + trimNum(val.current) + ' A' : '') + '.',
          '≈0 Ω. Aberto = queimado — ache o curto a jusante antes de trocar, ' +
            'senão queima de novo.');
        break;
      case 'mosfet':
        add('Diodo interno dreno–source (placa desligada)',
          'Modo diodo entre dreno e source (veja as redes na tabela de pinos); ' +
            'gate não pode dar curto p/ nenhum dos dois.',
          'queda de diodo num sentido só. ~0 nos dois sentidos = MOSFET em ' +
            'curto (clássico em fonte de notebook).');
        add('Gate (se der p/ isolar)',
          'Carregue o gate com a ponta vermelha e meça dreno–source de novo.',
          'a leitura muda quando o gate carrega/descarrega — sinal de que ' +
            'o canal responde. Confirmação de verdade é fora da placa.');
        break;
      case 'ic':
        add('Curto na alimentação (placa desligada)',
          'Modo diodo entre o pino de alimentação e GND' +
            (railNet ? ' (redes aqui: ' + nets.filter(Boolean).slice(0, 4).join(', ') + ')' : '') + '.',
          '~0 V = curto interno ou capacitor do rail em curto — isole antes ' +
            'de condenar o CI.');
        add('Alimentação e sinais (placa ligada, com cuidado)',
          'Tensão no VCC do CI, depois enable/reset/clock nos pinos ' +
            'correspondentes (pela rede de cada pino).',
          'sem VCC ou sem enable, o CI não trabalha — o defeito pode estar ' +
            'antes dele. Osciloscópio p/ clock/saída chaveada.');
        break;
      case 'crystal':
        add('Oscilação (placa ligada)',
          'Osciloscópio num terminal' +
            (val.display ? ' — esperado ' + val.display : '') +
            '; multímetro não confirma cristal.',
          'senoide na frequência nominal. Sem oscilação: conferir ' +
            'capacitores de carga e alimentação do circuito.');
        break;
      case 'connector':
        add('Continuidade e solda',
          'Continuidade de cada contato p/ a rede dele; olho na solda e ' +
            'em pino torto/oxidado' +
            (nets.filter(Boolean).length
              ? ' (redes: ' + nets.filter(Boolean).slice(0, 5).join(', ') + ')' : '') + '.',
          'continuidade firme, sem curto entre contatos vizinhos.');
        break;
      case 'switch':
        add('Continuidade ao apertar',
          'Continuidade nos terminais apertando e soltando.',
          'fecha só apertado (ou o contrário, conforme o tipo); ' +
            'intermitente = contato gasto/oxidação.');
        break;
      default:
        add('Teste geral (placa desligada)',
          'Continuidade/diodo entre os pinos e p/ GND, comparando com ' +
            'peça igual da placa se houver.',
          'curto franco p/ GND ou aberto onde devia conduzir é o sinal ' +
            'de alerta; sem datasheet, não condene só por isso.');
    }
    return steps;
  }

  /* ---------- especificação p/ comprar/substituir ---------- */
  function buySpec(board, partIdx) {
    var part = board && board.parts && board.parts[partIdx];
    if (!part) return '';
    var pkg = packageInfo(board, partIdx);
    var val = parseValue(part, pkg.pinCount);
    var bits = [val.kindLabel.toLowerCase()];
    if (val.model) bits.push(val.model);
    else if (val.display) bits.push(val.display);
    if (val.kind === 'capacitor' && val.voltage)
      bits.push('≥' + trimNum(val.voltage) + ' V');
    if (val.dielectric) bits.push(val.dielectric);
    if (val.tolerance) bits.push('±' + trimNum(val.tolerance) + '%');
    if (val.power) bits.push(trimNum(val.power) + ' W');
    if (val.current && val.kind !== 'capacitor')
      bits.push(trimNum(val.current) + ' A');
    if (pkg.useful && pkg.label)
      bits.push(pkg.label.replace(' (estimado)', ''));
    if (isPolarizedCap(part)) bits.push('polarizado');
    return bits.join(' · ');
  }

  /* ---------- substitutos/doadores na própria placa ---------- */
  function closeValue(a, b) {
    if (a == null || b == null) return false;
    if (a === 0 || b === 0) return a === b;
    return Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b)) <= 0.01;
  }
  function equivalents(board, partIdx, limit) {
    var part = board && board.parts && board.parts[partIdx];
    if (!part) return [];
    var targetPkg = packageInfo(board, partIdx);
    var targetVal = parseValue(part, targetPkg.pinCount);
    var out = [];
    (board.parts || []).forEach(function (cand, i) {
      if (i === partIdx) return;
      var cpkg = packageInfo(board, i);
      if (cpkg.pinCount !== targetPkg.pinCount) return;
      var cval = parseValue(cand, cpkg.pinCount);
      if (cval.kind !== targetVal.kind) return;
      var score = 0, reasons = [], warnings = [];
      var sameRaw = targetVal.raw && norm(cand.value) === norm(targetVal.raw);
      if (sameRaw) { score += 50; reasons.push('mesmo valor/modelo no arquivo'); }
      else if (closeValue(cval.base, targetVal.base)) {
        score += 45; reasons.push('mesmo valor (' + cval.display + ')');
      } else if (closeValue(cval.codeBase, targetVal.base) ||
                 closeValue(cval.base, targetVal.codeBase)) {
        score += 30; reasons.push('valor bate pelo código SMD');
      } else if (targetVal.base != null || targetVal.model) {
        return; // valor/modelo conhecido e diferente: não é substituto
      } else if (cval.base != null || cval.model) {
        score += 5; reasons.push('valor da peça original não consta no arquivo');
      }
      if (targetPkg.chip && cpkg.chip === targetPkg.chip) {
        score += 25; reasons.push('mesmo pacote ' + cpkg.chip);
      } else if (targetPkg.useful && cpkg.useful &&
                 cpkg.label === targetPkg.label) {
        score += 20; reasons.push('mesmo encapsulamento (' + cpkg.label + ')');
      } else if (targetPkg.longMm && cpkg.longMm &&
                 Math.abs(cpkg.longMm - targetPkg.longMm) / targetPkg.longMm <= 0.15) {
        score += 12; reasons.push('tamanho físico parecido');
      } else if (targetPkg.chip || cpkg.chip) {
        warnings.push('pacote diferente (' + (cpkg.label || '?') + ')');
      }
      if (targetVal.voltage && cval.voltage) {
        if (cval.voltage >= targetVal.voltage) {
          score += 5; reasons.push('tensão ≥ original');
        } else {
          score -= 35;
          warnings.push('tensão menor (' + trimNum(cval.voltage) + ' V < ' +
            trimNum(targetVal.voltage) + ' V) — não usar em rail maior');
        }
      }
      if (targetVal.power && cval.power && cval.power < targetVal.power) {
        score -= 20;
        warnings.push('potência menor (' + trimNum(cval.power) + ' W)');
      }
      if (isPolarizedCap(part) !== isPolarizedCap(cand) &&
          targetVal.kind === 'capacitor')
        warnings.push('polaridade diferente da original');
      if (cand.side === part.side) score += 3;
      if (score < 25) return;
      out.push({
        part: i, name: cand.name, value: cand.value || '', side: cand.side,
        score: score, reasons: reasons, warnings: warnings,
        packageLabel: cpkg.label
      });
    });
    out.sort(function (x, y) {
      return y.score - x.score || naturalCmp(x.name, y.name);
    });
    return out.slice(0, limit || 12);
  }

  /* ---------- lista de troca/compra (por placa) ---------- */
  function sanitizeSwapList(raw) {
    var data = raw;
    if (typeof raw === 'string') {
      try { data = JSON.parse(raw); } catch (e) { return []; }
    }
    if (!Array.isArray(data)) return [];
    var out = [], seen = {};
    data.forEach(function (e) {
      if (!e || !e.label) return;
      var label = String(e.label).trim();
      if (!label || seen[label.toUpperCase()]) return;
      seen[label.toUpperCase()] = 1;
      out.push({
        label: label, kind: String(e.kind || ''), kindLabel: String(e.kindLabel || ''),
        value: String(e.value || ''), spec: String(e.spec || ''),
        packageLabel: String(e.packageLabel || ''), side: String(e.side || ''),
        ts: e.ts || 0
      });
    });
    return out.slice(0, 500);
  }
  function isInSwapList(list, label) {
    var up = norm(label);
    return (list || []).some(function (e) { return norm(e.label) === up; });
  }
  function toggleSwap(list, entry) {
    var clean = sanitizeSwapList(list);
    if (isInSwapList(clean, entry.label))
      return {
        list: clean.filter(function (e) {
          return norm(e.label) !== norm(entry.label);
        }), added: false
      };
    clean.push({
      label: String(entry.label), kind: entry.kind || '',
      kindLabel: entry.kindLabel || '', value: entry.value || '',
      spec: entry.spec || '', packageLabel: entry.packageLabel || '',
      side: entry.side || '', ts: entry.ts || Date.now()
    });
    return { list: clean, added: true };
  }
  function swapEntryFor(board, partIdx) {
    var part = board && board.parts && board.parts[partIdx];
    if (!part) return null;
    var pkg = packageInfo(board, partIdx);
    var val = parseValue(part, pkg.pinCount);
    return {
      label: part.name, kind: val.kind, kindLabel: val.kindLabel,
      value: part.value || '', spec: buySpec(board, partIdx),
      packageLabel: pkg.label, side: part.side || '', ts: Date.now()
    };
  }
  function groupSwap(list) {
    var groups = {}, order = [];
    sanitizeSwapList(list).forEach(function (e) {
      var key = norm(e.spec || (e.kindLabel + ' ' + e.value));
      if (!groups[key]) {
        groups[key] = { spec: e.spec, kindLabel: e.kindLabel, value: e.value,
          packageLabel: e.packageLabel, labels: [] };
        order.push(key);
      }
      groups[key].labels.push(e.label);
    });
    return order.map(function (k) { return groups[k]; })
      .sort(function (a, b) { return naturalCmp(a.spec, b.spec); });
  }
  function exportSwapTxt(fileName, list, dateStr) {
    var groups = groupSwap(list);
    var total = groups.reduce(function (n, g) { return n + g.labels.length; }, 0);
    var lines = ['Lista de troca/compra — ' + (fileName || 'placa')];
    if (dateStr) lines.push('Exportado em ' + dateStr);
    lines.push(total + ' peça(s) em ' + groups.length + ' item(ns)', '');
    groups.forEach(function (g) {
      lines.push(g.labels.length + '× ' + (g.spec || g.kindLabel) +
        '  [' + g.labels.join(', ') + ']');
    });
    lines.push('', 'Confira valor, tensão/potência e encapsulamento antes de comprar: ' +
      'pacote marcado como estimado veio da geometria dos pinos.');
    return lines.join('\n');
  }
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function exportSwapCsv(list) {
    var rows = [['Quantidade', 'Especificação', 'Tipo', 'Valor no arquivo',
      'Encapsulamento', 'Referências']];
    groupSwap(list).forEach(function (g) {
      rows.push([g.labels.length, g.spec, g.kindLabel, g.value,
        g.packageLabel, g.labels.join(', ')]);
    });
    return rows.map(function (r) { return r.map(csvCell).join(';'); }).join('\n');
  }

  return {
    kindOf: kindOf, isPolarizedCap: isPolarizedCap, parseValue: parseValue,
    packageInfo: packageInfo, testGuide: testGuide, buySpec: buySpec,
    equivalents: equivalents, fmtOhms: fmtOhms, fmtFarads: fmtFarads,
    fmtHenrys: fmtHenrys, smdCode: smdCode,
    sanitizeSwapList: sanitizeSwapList, isInSwapList: isInSwapList,
    toggleSwap: toggleSwap, swapEntryFor: swapEntryFor, groupSwap: groupSwap,
    exportSwapTxt: exportSwapTxt, exportSwapCsv: exportSwapCsv
  };
});
