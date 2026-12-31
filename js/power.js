/* BoardViewer Plus — análise inferida das alimentações (código original)
 * Lógica pura: classifica rails em entrada/primárias/secundárias/GND,
 * infere quem gera cada tensão, monta a árvore, a sequência de partida,
 * guias de diagnóstico por sintoma e o checklist de medição.
 * Roda no navegador (window.BoardPower) e no Node (testes).
 *
 * IMPORTANTE: tudo aqui é INFERÊNCIA a partir dos nomes das redes e dos
 * componentes/pinos do arquivo boardview. Não é o esquema elétrico da
 * placa: serve para orientar a medição na bancada, não para afirmar
 * com certeza quem gera o quê. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardPower = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CATEGORIES = [
    { id: 'all', label: 'Todas' },
    { id: 'entrada', label: 'Entrada' },
    { id: 'primaria', label: 'Primárias' },
    { id: 'secundaria', label: 'Secundárias' },
    { id: 'gnd', label: 'GND' }
  ];
  var CATEGORY_LABEL = {
    entrada: 'Entrada', primaria: 'Primária',
    secundaria: 'Secundária', gnd: 'GND'
  };

  function upper(s) { return String(s || '').toUpperCase(); }
  function fmtVoltage(v) {
    if (v == null || !isFinite(v)) return '';
    return String(v).replace('.', ',').replace(/,0$/, '') + ' V';
  }

  /* Papel provável do componente pelo prefixo da referência/valor.
   * Prefixos de notebook (PU/PQ/PL/PC/PR/PD) e genéricos (U/Q/L/C/R/D). */
  function partRole(part) {
    var name = upper(part && part.name), value = upper(part && part.value);
    if (/LED/.test(name) || /^DLED/.test(name)) return 'led';
    if (/(^|[^A-Z])(EC|KBC)([0-9]|$)/.test(name) || /ITE|ENE|NUVOTON|MEC[0-9]|KB[0-9]/.test(name + ' ' + value))
      return 'ec';
    if (/CHG|CHARGER|BQ[0-9]|ISL[0-9]|RT6575|OZ[0-9]/.test(name + ' ' + value)) return 'charger';
    if (/^(J|P|CN|CON|USB|DC|BAT)[0-9A-Z]*$/.test(name) && !/^PU|^PQ|^PL|^PC|^PR|^PD/.test(name))
      return 'connector';
    if (/^(PU|VR|U)[0-9]/.test(name) || /REG|BUCK|PWM|CONVERTER|LDO/.test(value)) return 'regulator';
    if (/^(PQ|Q)[0-9]/.test(name)) return 'mosfet';
    if (/^(PL|L)[0-9]/.test(name)) return 'inductor';
    if (/^(PC|C)[0-9]/.test(name)) return 'capacitor';
    if (/^(PR|R)[0-9]/.test(name)) return 'resistor';
    if (/^(PD|D)[0-9]/.test(name)) return 'diode';
    if (/^(Y|X|XTAL)[0-9]/.test(name)) return 'crystal';
    if (/GPU|VGA|GFX/.test(name + ' ' + value)) return 'gpu';
    return 'other';
  }
  var ROLE_LABEL = {
    connector: 'conector', regulator: 'regulador/CI', mosfet: 'MOSFET',
    inductor: 'indutor', capacitor: 'capacitor', resistor: 'resistor',
    diode: 'diodo', led: 'LED', ec: 'EC/KBC', charger: 'charger (CI de carga)',
    crystal: 'cristal/clock', gpu: 'GPU/vídeo', other: 'componente'
  };

  /* Classificação primária/secundária inferida pelo nome, tensão e
   * posição na cadeia. Primária = always-on (presente com a placa só
   * plugada: ALW, 3V3/5V de standby, S5). Secundária = nasce depois do
   * botão de ligar (S0/S3, tensões baixas, VCORE, chipset/memória). */
  function classifyCategory(rail) {
    var u = upper(rail && rail.name).replace(/\s+/g, '');
    var kind = rail && rail.kind, v = rail && rail.voltage;
    var depth = rail && rail.depth;
    if (kind === 'gnd' || /^(GND|AGND|DGND|PGND|VSS|GROUND)/.test(u))
      return { category: 'gnd', reason: 'rede de terra' };
    if (kind === 'entrada' ||
        /^(VIN|DCIN|PPBUS|B\+|VBAT|DCBAT|ADAPTER|MAIN_?PWR|PWR_?IN)/.test(u))
      return { category: 'entrada', reason: 'entrada de energia (fonte/bateria)' };
    if (/(ALW|ALWAYS|AON|_RTC|STBY|STANDBY|_S5(?![0-9])|S5_)/.test(u))
      return { category: 'primaria', reason: 'nome indica always-on/standby (ALW/S5)' };
    if (/(_S0(?![0-9])|_S3(?![0-9])|S0_|S3_|_RUN|_MAIN(?![A-Z]))/.test(u))
      return { category: 'secundaria', reason: 'nome indica estado S0/S3 (depois de ligar)' };
    if (kind === 'vcore' || /VCORE|VCC_?CORE|CPU|GPU|GFX|VGA|DDR|MEM|CHIPSET|PCH|VCCSA|VCCIO|VTT/.test(u))
      return { category: 'secundaria', reason: 'tensão de núcleo/chipset/memória/vídeo' };
    if (v != null) {
      if (v >= 3.3) return { category: 'primaria',
        reason: 'tensão primária típica (' + fmtVoltage(v) + ', gerada direto da entrada)' };
      return { category: 'secundaria',
        reason: 'tensão baixa (' + fmtVoltage(v) + '), típica de etapa secundária' };
    }
    if (depth != null && depth <= 1)
      return { category: 'primaria', reason: 'logo depois da entrada na cadeia inferida' };
    if (depth != null && depth >= 2)
      return { category: 'secundaria', reason: 'depois das primárias na cadeia inferida' };
    return { category: 'secundaria', reason: 'sem tensão no nome; tratada como secundária' };
  }

  function expectedVoltage(rail) {
    if (!rail) return '';
    if (rail.category === 'gnd') return '0 V (referência)';
    var u = upper(rail.name);
    if (/3VALW|3V3|3D3V/.test(u)) return '≈ 3,3 V';
    if (/5VALW/.test(u)) return '≈ 5 V';
    if (rail.voltage != null) return '≈ ' + fmtVoltage(rail.voltage);
    if (/19V|20V|DCIN|VIN|ADAPTER/.test(u)) return '≈ 19–20 V (conferir a fonte)';
    if (/B\+|VBAT|PPBUS/.test(u)) return 'tensão da bateria/sistema (conferir o modelo)';
    var mv = u.match(/(?:^|[^0-9])(\d+)V(\d)(?![0-9])/); // 1V8, 3V3, 0V9
    if (mv) return '≈ ' + fmtVoltage(parseFloat(mv[1] + '.' + mv[2]));
    mv = u.match(/(?:^|[^0-9])(\d+(?:[.,]\d+)?)V(?![0-9])/); // +15V, 12V, 5V
    if (mv) return '≈ ' + fmtVoltage(parseFloat(mv[1].replace(',', '.')));
    if (/3\.3/.test(u)) return '≈ 3,3 V';
    return 'conferir no esquema/modelo';
  }

  /* Analisa os rails já detectados (app.js) contra a placa.
   * Retorna { byName, tree, sequence, counts } e enriquece cada rail com
   * category/categoryReason, generator, source, keyParts, testPoints,
   * downstream, depth e expected. */
  function analyze(board, rails) {
    board = board || { parts: [], pins: [], nails: [] };
    rails = rails || [];
    var byName = {};
    rails.forEach(function (r) { byName[r.name] = r; });

    // redes de cada componente e pinos por (componente, rede)
    var partNets = board.parts.map(function () { return {}; });
    board.pins.forEach(function (pin) {
      if (pin.part >= 0 && partNets[pin.part] && pin.net)
        partNets[pin.part][pin.net] = (partNets[pin.part][pin.net] || 0) + 1;
    });
    function partRailNames(i) {
      return Object.keys(partNets[i] || {}).filter(function (n) { return byName[n]; });
    }

    rails.forEach(function (rail) {
      rail.category = null; rail.generator = null; rail.source = '';
      rail.keyParts = { capacitors: [], inductors: [], mosfets: [], connectors: [] };
      rail.testPoints = (board.nails || []).filter(function (n) { return n.net === rail.name; });
      rail.downstream = [];
      rail.depth = null;
      (rail.parts || []).forEach(function (i) {
        var role = partRole(board.parts[i]);
        if (role === 'capacitor') rail.keyParts.capacitors.push(i);
        else if (role === 'inductor') rail.keyParts.inductors.push(i);
        else if (role === 'mosfet') rail.keyParts.mosfets.push(i);
        else if (role === 'connector') rail.keyParts.connectors.push(i);
      });
    });

    /* Quem gera cada rail: pontua os componentes ligados nele.
     * Regulador/MOSFET ligado numa tensão maior (entrada) e no rail é o
     * gerador provável; indutor na saída reforça; capacitor/resistor/
     * conector/LED não geram tensão. */
    rails.forEach(function (rail) {
      var pre = classifyCategory(rail);
      if (pre.category === 'entrada' || pre.category === 'gnd') return;
      var best = null;
      (rail.parts || []).forEach(function (i) {
        var part = board.parts[i], role = partRole(part);
        if (['capacitor', 'resistor', 'connector', 'led', 'crystal'].indexOf(role) !== -1) return;
        var score = 0, reasons = [], source = '', sourceBonus = 0;
        if (role === 'regulator') { score += 50; reasons.push('CI/regulador ligado neste rail'); }
        else if (role === 'charger') { score += 45; reasons.push('charger ligado neste rail'); }
        else if (role === 'mosfet') { score += 30; reasons.push('MOSFET ligado neste rail'); }
        else if (role === 'inductor') { score += 18; reasons.push('indutor na saída deste rail'); }
        else if (role === 'diode') { score += 12; reasons.push('diodo ligado neste rail'); }
        else score += 8;
        partRailNames(i).forEach(function (n) {
          if (n === rail.name) return;
          var other = byName[n], oc = classifyCategory(other);
          if (oc.category === 'gnd') { score += 6; return; }
          var higher = oc.category === 'entrada' ||
            (other.voltage != null && rail.voltage != null && other.voltage > rail.voltage) ||
            (other.voltage != null && rail.voltage == null && other.voltage >= 5);
          if (higher && score >= 18) {
            var bonus = oc.category === 'entrada' ? 45 : 35;
            if (bonus > sourceBonus) {
              score += bonus - sourceBonus;
              sourceBonus = bonus;
              source = n;
            }
          }
        });
        if (source) reasons.push('também ligado em ' + source + ' (entrada da etapa)');
        var pinsHere = (partNets[i] && partNets[i][rail.name]) || 0;
        if (pinsHere > 1) score += Math.min(10, pinsHere * 2);
        // Indutor/diodo/outros são caminho, não gerador (v25.35): o
        // bônus de "ligado numa tensão maior" fazia um indutor (18+45)
        // vencer o CI regulador (50). Teto abaixo de MOSFET (30) e CI:
        // só viram "gerador" se não houver CI/MOSFET no rail. A fonte
        // (source) continua registrada p/ a árvore.
        var cap = { inductor: 28, diode: 25, other: 24, ec: 24, gpu: 24 }[role];
        if (cap != null && score > cap) score = cap;
        if (!best || score > best.score)
          best = { part: i, role: role, score: score, source: source,
                   reasons: reasons };
      });
      if (best && best.score >= 18) {
        rail.generator = { part: best.part, role: best.role,
                           reasons: best.reasons, score: best.score };
        rail.source = best.source || '';
      }
    });

    // profundidade na cadeia (entrada = 0) com proteção contra ciclo
    function depthOf(rail, seen) {
      if (rail.depth != null) return rail.depth;
      var c = classifyCategory(rail);
      if (c.category === 'entrada') { rail.depth = 0; return 0; }
      if (c.category === 'gnd') { rail.depth = 99; return 99; }
      if (!rail.source || !byName[rail.source] || seen[rail.name]) {
        rail.depth = c.category === 'primaria' ? 1 : 2;
        return rail.depth;
      }
      seen[rail.name] = true;
      rail.depth = depthOf(byName[rail.source], seen) + 1;
      return rail.depth;
    }
    rails.forEach(function (rail) {
      depthOf(rail, {});
      var c = classifyCategory(rail);
      rail.category = c.category;
      rail.categoryReason = c.reason;
      rail.categoryLabel = CATEGORY_LABEL[c.category];
      rail.expected = expectedVoltage(rail);
      if (rail.source && byName[rail.source] && rail.source !== rail.name)
        byName[rail.source].downstream.push(rail.name);
    });

    // árvore: raízes = entrada e rails sem fonte conhecida (menos GND)
    var children = {};
    rails.forEach(function (rail) {
      if (rail.category === 'gnd') return;
      var parent = (rail.source && byName[rail.source] &&
                    byName[rail.source].category !== 'gnd') ? rail.source : '';
      (children[parent] = children[parent] || []).push(rail);
    });
    function sortRails(list) {
      var catRank = { entrada: 0, primaria: 1, secundaria: 2, gnd: 3 };
      return list.sort(function (a, b) {
        return catRank[a.category] - catRank[b.category] ||
          (b.voltage || 0) - (a.voltage || 0) ||
          b.pins.length - a.pins.length || a.name.localeCompare(b.name);
      });
    }
    var tree = [], visited = {};
    function walk(rail, depth) {
      if (visited[rail.name]) return;
      visited[rail.name] = true;
      tree.push({ rail: rail, depth: depth });
      sortRails(children[rail.name] || []).forEach(function (kid) {
        walk(kid, depth + 1);
      });
    }
    sortRails(children[''] || []).forEach(function (r) { walk(r, 0); });
    rails.forEach(function (rail) { // ciclo/órfão: entra no fim, sem sumir
      if (rail.category !== 'gnd' && !visited[rail.name]) walk(rail, 1);
    });

    /* Sequência de partida sugerida: entrada -> primárias always-on
     * (3VALW antes de 5VALW) -> demais primárias -> secundárias ->
     * VCORE por último entre as tensões. GND fora da sequência. */
    function seqRank(rail) {
      var u = upper(rail.name);
      if (rail.category === 'entrada') return 0;
      if (/3V.*ALW|ALW.*3V|3VALW/.test(u)) return 10;
      if (/5V.*ALW|ALW.*5V|5VALW/.test(u)) return 11;
      if (rail.category === 'primaria') return 20 - Math.min(9, (rail.voltage || 0) / 3);
      if (rail.kind === 'vcore') return 90;
      return 50 - Math.min(20, (rail.voltage || 0) * 4);
    }
    var sequence = rails.filter(function (r) { return r.category !== 'gnd'; })
      .sort(function (a, b) {
        return seqRank(a) - seqRank(b) || a.depth - b.depth ||
          b.pins.length - a.pins.length || a.name.localeCompare(b.name);
      });

    var counts = { all: rails.length, entrada: 0, primaria: 0, secundaria: 0, gnd: 0 };
    rails.forEach(function (r) { counts[r.category]++; });

    return { byName: byName, tree: tree, sequence: sequence, counts: counts,
             partNets: partNets };
  }

  function filterRails(rails, filter) {
    if (!filter || filter === 'all') return rails.slice();
    return rails.filter(function (r) { return r.category === filter; });
  }

  /* ---------- checklist de medição (salvo por placa) ---------- */
  var CHECK_STATUSES = ['', 'ok', 'sem', 'curto'];
  function sanitizeChecks(raw) {
    var out = {}, data = raw;
    if (typeof raw === 'string') {
      try { data = JSON.parse(raw); } catch (e) { return out; }
    }
    if (!data || typeof data !== 'object') return out;
    Object.keys(data).forEach(function (name) {
      var c = data[name];
      if (!c || typeof c !== 'object') return;
      var status = CHECK_STATUSES.indexOf(c.status) !== -1 ? c.status : '';
      var measured = String(c.measured == null ? '' : c.measured).slice(0, 24);
      if (status || measured)
        out[name] = { status: status, measured: measured, ts: +c.ts || 0 };
    });
    return out;
  }
  function setCheck(checks, railName, patch, now) {
    var cur = checks[railName] || { status: '', measured: '' };
    if (patch && CHECK_STATUSES.indexOf(patch.status) !== -1) cur.status = patch.status;
    if (patch && patch.measured != null)
      cur.measured = String(patch.measured).slice(0, 24);
    cur.ts = now || Date.now();
    if (!cur.status && !cur.measured) delete checks[railName];
    else checks[railName] = cur;
    return checks;
  }

  /* ---------- guias de diagnóstico por sintoma ---------- */
  function netsMatching(board, re) {
    var seen = {}, out = [];
    (board.pins || []).forEach(function (p) {
      if (p.net && re.test(upper(p.net)) && !seen[p.net]) {
        seen[p.net] = true; out.push(p.net);
      }
    });
    return out.sort();
  }
  function partsMatching(board, fn) {
    var out = [];
    (board.parts || []).forEach(function (part, i) { if (fn(part, i)) out.push(i); });
    return out;
  }
  function partsOnNets(board, netNames) {
    var wanted = {}, out = [], seen = {};
    netNames.forEach(function (n) { wanted[n] = true; });
    (board.pins || []).forEach(function (p) {
      if (p.part >= 0 && wanted[p.net] && !seen[p.part]) {
        seen[p.part] = true; out.push(p.part);
      }
    });
    return out;
  }

  /* Cada etapa: o que medir, onde (rails/componentes/redes prováveis),
   * valor esperado e o que a ausência indica. Guia INFERIDO pelos
   * nomes/redes — não substitui o esquema da placa. */
  function diagnostics(board, analysis) {
    var rails = analysis.sequence, byName = analysis.byName;
    function railNames(filter) {
      return rails.filter(filter).map(function (r) { return r.name; });
    }
    var entrada = railNames(function (r) { return r.category === 'entrada'; });
    var primarias = railNames(function (r) { return r.category === 'primaria'; });
    var alw = primarias.filter(function (n) {
      return /ALW|3V3|(^|[^0-9])5V(?![0-9])/.test(upper(n)); });
    var secundarias = railNames(function (r) {
      return r.category === 'secundaria' && r.kind !== 'vcore';
    });
    var vcore = railNames(function (r) { return r.kind === 'vcore'; });
    var chargers = partsMatching(board, function (p) { return partRole(p) === 'charger'; });
    if (!chargers.length) {
      // provável: CI ligado na entrada que gera primária/sistema
      chargers = primarias.map(function (n) {
        var g = byName[n] && byName[n].generator;
        return g ? g.part : -1;
      }).filter(function (i, k, a) { return i >= 0 && a.indexOf(i) === k; }).slice(0, 3);
    }
    var ecs = partsMatching(board, function (p) { return partRole(p) === 'ec'; });
    var acNets = netsMatching(board, /(^|_)(ACIN|ACOK|AC_?DET|ADAPTER_?DET|CHG_?OK)(_|#|$)/);
    var leds = partsMatching(board, function (p) { return partRole(p) === 'led'; });
    var ledNets = netsMatching(board, /LED/);
    var resetNets = netsMatching(board, /(PGOOD|PWRGOOD|PWR_?OK|_RESET|RST#|PLTRST|SYS_?RESET)/);
    var clockNets = netsMatching(board, /(^|_)(CLK|XTAL|XIN|XOUT|OSC)(_|#|$)|CLK_/);
    var crystals = partsMatching(board, function (p) { return partRole(p) === 'crystal'; });
    var videoNets = netsMatching(board, /(EDP|LVDS|HDMI|VGA|GPU|GFX|VGA_?CORE|PANEL|LCD)/);
    var gpus = partsMatching(board, function (p) { return partRole(p) === 'gpu'; });

    function stage(id, title, measure, expected, absence, railList, partList, netList) {
      return { id: id, title: title, measure: measure, expected: expected,
               absence: absence, rails: railList || [], parts: partList || [],
               nets: netList || [],
               found: !!((railList && railList.length) ||
                         (partList && partList.length) ||
                         (netList && netList.length)) };
    }
    return [
      { id: 'led', title: 'LED de carregamento não acende',
        intro: 'Cadeia mínima: entrada → charger → primárias always-on → EC/KBC → ACIN/ACOK → LED.',
        stages: [
          stage('led-entrada', '1 · Entrada (VIN/B+)',
            'Medir a tensão da fonte no conector DC e no primeiro capacitor/MOSFET de entrada.',
            '≈ 19–20 V da fonte (ou tensão da bateria em B+)',
            'Sem entrada: fonte, cabo, jack DC, fusível ou MOSFET de entrada aberto/curto.',
            entrada, [], []),
          stage('led-charger', '2 · Charger / CI de carga',
            'Medir VIN chegando no charger e a saída dele (B+/VSYS/sistema).',
            'Saída presente e estável, sem cair ao conectar a fonte',
            'Entrada ok e sem saída: charger, MOSFETs de carga ou curto na linha do sistema.',
            entrada, chargers, []),
          stage('led-alw', '3 · Primárias always-on (3VALW/5VALW)',
            'Medir 3VALW e 5VALW nos capacitores/indutores de saída do regulador primário.',
            '≈ 3,3 V e ≈ 5 V mesmo com a placa desligada (só plugada)',
            'Sem ALW o EC não acorda: regulador primário, enable, curto em 3V/5V ou falta de VIN.',
            alw.length ? alw : primarias, [], []),
          stage('led-ec', '4 · EC/KBC alimentado',
            'Medir a alimentação do EC/KBC (3VALW) e conferir se ele não está em curto/esquentando.',
            '≈ 3,3 V no EC, consumo baixo e estável',
            'Sem alimentação no EC: trilha/ferrite/resistor de alimentação ou o próprio EC em curto.',
            alw.slice(0, 2), ecs, []),
          stage('led-acin', '5 · Sinal ACIN/ACOK',
            'Medir ACIN/ACOK: é o aviso “fonte conectada” que o charger manda pro EC.',
            'Nível alto (tipicamente ~3,3 V) com a fonte plugada',
            'Sem ACIN/ACOK o EC nem sabe da fonte: divisor resistivo, charger ou trilha do sinal.',
            [], partsOnNets(board, acNets).slice(0, 6), acNets),
          stage('led-led', '6 · LED e seu caminho',
            'Medir tensão no LED/resistor série e conferir o comando vindo do EC.',
            'Tensão presente no LED com ACIN ok e EC vivo',
            'Tudo antes ok e LED apagado: LED, resistor série, solda ou saída do EC.',
            [], leds, ledNets)
        ] },
      { id: 'video', title: 'Sem vídeo / não dá imagem',
        intro: 'Sequência necessária: primárias → secundárias → VCORE → reset/PGOOD → clock → vídeo.',
        stages: [
          stage('vid-prim', '1 · Primárias (always-on)',
            'Medir entrada e 3VALW/5VALW (ou +3V3/+5V primários).',
            'Entrada presente; ≈ 3,3 V e ≈ 5 V estáveis',
            'Sem primária nada liga: volte ao guia do LED de carregamento.',
            entrada.concat(primarias), [], []),
          stage('vid-sec', '2 · Secundárias',
            'Medir as tensões que nascem ao ligar (1,8 V, 1,05 V, chipset/memória…).',
            'Cada rail no seu valor nominal, sem cair ao apertar o power',
            'Faltando uma secundária: regulador dela, enable (S0/S3), curto ou PGOOD anterior.',
            secundarias, [], []),
          stage('vid-vcore', '3 · VCORE',
            'Medir VCORE nos capacitores/indutores em volta do processador.',
            'Tensão do núcleo presente (valor varia por CPU; conferir o modelo)',
            'Sem VCORE: PWM do núcleo, MOSFETs, enable/VID ou curto no processador.',
            vcore, [], []),
          stage('vid-reset', '4 · Reset / PGOOD',
            'Medir PGOOD/PWRGOOD e a linha de reset (PLTRST/RST#) depois das tensões.',
            'PGOOD em nível alto e reset liberado (sobe após as tensões)',
            'Reset preso em baixo: alguma tensão/PGOOD faltando ou EC/PCH segurando a placa.',
            [], partsOnNets(board, resetNets).slice(0, 6), resetNets),
          stage('vid-clock', '5 · Clock',
            'Conferir cristal/clock do chipset/EC (osciloscópio) e a alimentação dele.',
            'Clock oscilando na frequência do cristal (ex.: 25/32,768 kHz no RTC)',
            'Sem clock a placa não sai do reset: cristal, capacitores do cristal ou alimentação.',
            [], crystals.concat(partsOnNets(board, clockNets).slice(0, 4)), clockNets),
          stage('vid-video', '6 · Saída de vídeo',
            'Medir alimentação do painel/GPU e testar monitor externo (HDMI/VGA).',
            'Alimentação do painel presente; imagem no externo separa tela de GPU',
            'Com tensões/reset/clock ok: GPU, memória, BIOS, cabo/tela ou conector de vídeo.',
            [], gpus, videoNets)
        ] }
    ];
  }

  return {
    CATEGORIES: CATEGORIES, CATEGORY_LABEL: CATEGORY_LABEL,
    ROLE_LABEL: ROLE_LABEL, partRole: partRole,
    classifyCategory: classifyCategory, expectedVoltage: expectedVoltage,
    analyze: analyze, filterRails: filterRails,
    sanitizeChecks: sanitizeChecks, setCheck: setCheck,
    diagnostics: diagnostics, fmtVoltage: fmtVoltage
  };
});
