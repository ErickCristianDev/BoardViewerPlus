/* BoardViewer Plus — auditoria do boardview + categorias (código original, v24)
 * Lógica pura, sem DOM: roda no navegador (window.BoardAudit) e no Node.
 * Antes de confiar num boardview baixado de terceiro, o técnico quer saber
 * se o arquivo é consistente: rede com 1 pino só (provável erro de
 * conversão), pino sem rede, componente duplicado ou sem pinos, pino fora
 * do contorno, rail de alimentação sem nenhum test point p/ medir, GND
 * ausente… A auditoria lista os problemas por gravidade, clicáveis na
 * interface. Também classifica os componentes por categoria (capacitor,
 * resistor, diodo, MOSFET, CI, conector…) p/ filtrar a lista e buscar
 * por valor — ex.: "todos os capacitores de 10uF". */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardAudit = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function norm(s) { return String(s == null ? '' : s).trim().toUpperCase(); }
  function naturalCmp(a, b) {
    return String(a).localeCompare(String(b), 'pt-BR', { numeric: true });
  }

  /* ---------- categorias de componente (pelo prefixo da referência) ---------- */
  var CATEGORIES = [
    { id: 'cap', label: 'Capacitores', re: /^(C|EC|TC|PC)\d/ },
    { id: 'res', label: 'Resistores', re: /^(R|PR|RN|RP)\d/ },
    { id: 'diode', label: 'Diodos', re: /^(D|PD|ZD|TVS|LED)\d/ },
    { id: 'mosfet', label: 'MOSFETs/transistores', re: /^(Q|PQ|T|TR)\d/ },
    { id: 'ic', label: 'CIs', re: /^(U|PU|IC|UE|UB)\d/ },
    { id: 'ind', label: 'Indutores/bobinas', re: /^(L|PL|FB|FL)\d/ },
    { id: 'conn', label: 'Conectores', re: /^(J|PJ|CN|CON|X|P)\d/ },
    { id: 'fuse', label: 'Fusíveis/proteção', re: /^(F|PF|PTC|NTC|MOV)\d/ },
    { id: 'xtal', label: 'Cristais/osciladores', re: /^(Y|X|XTAL|OSC)\d/ },
    { id: 'sw', label: 'Chaves/botões', re: /^(SW|S|BTN|K)\d/ },
    { id: 'tp', label: 'Test points', re: /^(TP|TST|MH|H)\d/ }
  ];
  function classifyPart(name) {
    var n = norm(name);
    for (var i = 0; i < CATEGORIES.length; i++)
      if (CATEGORIES[i].re.test(n)) return CATEGORIES[i].id;
    return 'other';
  }
  function categoryLabel(id) {
    for (var i = 0; i < CATEGORIES.length; i++)
      if (CATEGORIES[i].id === id) return CATEGORIES[i].label;
    return 'Outros';
  }
  /* Contagem por categoria, só as presentes, na ordem da lista. */
  function categoryCounts(board) {
    var counts = {};
    (board.parts || []).forEach(function (p) {
      var id = classifyPart(p.name);
      counts[id] = (counts[id] || 0) + 1;
    });
    var out = CATEGORIES.filter(function (c) { return counts[c.id]; })
      .map(function (c) { return { id: c.id, label: c.label, count: counts[c.id] }; });
    if (counts.other) out.push({ id: 'other', label: 'Outros', count: counts.other });
    return out;
  }

  /* Busca por valor: normaliza "10uF" = "10µF" = "10UF" = "10 uF". */
  function normValue(s) {
    return norm(String(s == null ? '' : s).replace(/[µμΜ]/g, 'u'))
      .replace(/\s+/g, '').replace(',', '.').replace(/Ω/g, '');
  }
  function partMatchesValue(part, query) {
    var q = normValue(query);
    if (!q) return true;
    return normValue(part.value).indexOf(q) !== -1;
  }

  /* ---------- helpers de rede ---------- */
  function isGround(net) {
    return /^(GND|AGND|DGND|PGND|SGND|CHASSIS|EARTH|VSS|0V|GROUND)/.test(norm(net));
  }
  function isPower(net) {
    var n = norm(net);
    return /(^|_)(VCC|VDD|VIN|VBUS|VBAT|VCORE|VPP|VREF|AVDD|DVDD|PVCC|PVDD)/.test(n) ||
      /^[+-]?\d+V\d*$/.test(n) || /^\d+VALW$/.test(n) || /^PP/.test(n) ||
      /(^|_)(3VALW|5VALW|ALWAYS|STBY|PWR|POWER)/.test(n);
  }

  function pointInPolygon(x, y, poly) {
    var inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
      if (((yi > y) !== (yj > y)) &&
          x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  /* ---------- auditoria ----------
   * Retorna { issues:[{severity:'erro'|'aviso'|'info', kind, label, detail,
   *   part?, net?, pin?}], summary:{...}, score } — score 0..100 é só um
   * termômetro de consistência do arquivo, não garantia de placa boa. */
  function auditBoard(board) {
    board = board || {};
    var parts = board.parts || [], pins = board.pins || [],
        nails = board.nails || [], outline = board.outline || [];
    var issues = [];
    function add(severity, kind, label, detail, ref) {
      var it = { severity: severity, kind: kind, label: label, detail: detail };
      if (ref) { it.part = ref.part; it.net = ref.net; it.pin = ref.pin; }
      issues.push(it);
    }

    // índices
    var partPinCount = parts.map(function () { return 0; });
    var nets = {}; // nome -> {name, pins:[idx], parts:{}}
    var pinsNoNet = [], orphanPins = [];
    pins.forEach(function (pin, i) {
      if (pin.part >= 0 && parts[pin.part]) partPinCount[pin.part]++;
      else orphanPins.push(i);
      var net = String(pin.net || '').trim();
      if (!net || norm(net) === 'UNCONNECTED' || norm(net) === 'N/C') {
        pinsNoNet.push(i); return;
      }
      var key = norm(net);
      var n = nets[key] || (nets[key] = { name: net, pins: [], parts: {} });
      n.pins.push(i);
      if (pin.part >= 0 && parts[pin.part]) n.parts[norm(parts[pin.part].name)] = true;
    });
    var netList = Object.keys(nets).map(function (k) { return nets[k]; });

    // componentes duplicados / sem pinos / sem valor
    var seen = {}, dupes = {};
    parts.forEach(function (p, i) {
      var key = norm(p.name);
      if (seen[key] != null) (dupes[key] = dupes[key] || [seen[key]]).push(i);
      else seen[key] = i;
    });
    Object.keys(dupes).sort(naturalCmp).forEach(function (key) {
      add('erro', 'dupe-part', parts[dupes[key][0]].name,
        'referência duplicada (' + dupes[key].length + '×) — provável erro ' +
        'de conversão do boardview', { part: dupes[key][0] });
    });
    var noPinParts = [], noValue = 0;
    parts.forEach(function (p, i) {
      if (!partPinCount[i]) noPinParts.push(i);
      if (!String(p.value || '').trim()) noValue++;
    });
    noPinParts.slice(0, 60).forEach(function (i) {
      add('aviso', 'part-no-pins', parts[i].name,
        'componente sem nenhum pino no arquivo (só posição/centroid?)',
        { part: i });
    });

    // redes com 1 pino só / pinos sem rede / pinos órfãos
    var singlePinNets = netList.filter(function (n) { return n.pins.length === 1; })
      .sort(function (a, b) { return naturalCmp(a.name, b.name); });
    singlePinNets.slice(0, 80).forEach(function (n) {
      var pin = pins[n.pins[0]];
      var who = pin.part >= 0 && parts[pin.part]
        ? parts[pin.part].name + '.' + (pin.name || '?') : 'pino solto';
      add('aviso', 'single-pin-net', n.name,
        'rede com 1 pino só (' + who + ') — pode ser NC legítimo ou erro ' +
        'de conversão', { net: n.name, pin: n.pins[0] });
    });
    if (pinsNoNet.length)
      add('info', 'pins-no-net', pinsNoNet.length + ' pinos sem rede',
        'pinos sem rede no arquivo (NC ou formato sem netlist, ex.: Gerber/' +
        'Pick & Place)', { pin: pinsNoNet[0] });
    if (orphanPins.length)
      add('info', 'orphan-pins', orphanPins.length + ' pinos sem componente',
        'pads/pinos que não pertencem a nenhum componente (vias, pads de ' +
        'fabricação)', { pin: orphanPins[0] });

    // pinos fora do contorno (só se o contorno parece placa de verdade)
    var outside = [];
    if (outline.length >= 3 && pins.length) {
      var xs = outline.map(function (p) { return p.x; });
      var ys = outline.map(function (p) { return p.y; });
      var w = Math.max.apply(null, xs) - Math.min.apply(null, xs);
      var h = Math.max.apply(null, ys) - Math.min.apply(null, ys);
      var margin = Math.max(w, h) * 0.02; // folga p/ conector na borda
      pins.forEach(function (pin, i) {
        if (pin.x < Math.min.apply(null, xs) - margin ||
            pin.x > Math.max.apply(null, xs) + margin ||
            pin.y < Math.min.apply(null, ys) - margin ||
            pin.y > Math.max.apply(null, ys) + margin) outside.push(i);
        else if (!pointInPolygon(pin.x, pin.y, outline)) {
          // dentro da caixa mas fora do polígono: só conta se longe da borda
          outside.push(i);
        }
      });
      // se quase tudo está "fora", o contorno é que está errado/escala outra
      if (outside.length > pins.length * 0.5) {
        add('erro', 'outline-mismatch', 'Contorno incompatível',
          outside.length + ' de ' + pins.length + ' pinos caem fora do ' +
          'contorno — escala/origem do arquivo pode estar trocada', {});
        outside = [];
      } else {
        outside.slice(0, 40).forEach(function (i) {
          var pin = pins[i];
          var who = pin.part >= 0 && parts[pin.part]
            ? parts[pin.part].name + '.' + (pin.name || '?') : 'pino solto';
          add('aviso', 'pin-outside', who,
            'pino fora do contorno da placa', { pin: i });
        });
      }
    }

    // GND e rails sem test point
    var nailNets = {};
    nails.forEach(function (n) { if (n.net) nailNets[norm(n.net)] = true; });
    var gndNets = netList.filter(function (n) { return isGround(n.name); });
    if (netList.length && !gndNets.length)
      add('erro', 'no-gnd', 'Sem rede GND',
        'nenhuma rede de terra encontrada — boardview incompleto ou nomes ' +
        'de rede diferentes do padrão', {});
    var powerNets = netList.filter(function (n) { return isPower(n.name); });
    var railsNoNail = powerNets.filter(function (n) { return !nailNets[norm(n.name)]; });
    if (nails.length && railsNoNail.length)
      railsNoNail.slice(0, 40).forEach(function (n) {
        add('info', 'rail-no-testpoint', n.name,
          'alimentação sem test point marcado — meça num capacitor de ' +
          'filtro da rede (' + n.pins.length + ' pinos)', { net: n.name });
      });

    // lados e cobertura
    var topParts = parts.filter(function (p) { return p.side === 'top'; }).length;
    var bottomParts = parts.filter(function (p) { return p.side === 'bottom'; }).length;
    if (parts.length && (!topParts || !bottomParts))
      add('info', 'one-side', 'Componentes só de um lado',
        topParts + ' no topo · ' + bottomParts + ' embaixo — pode ser placa ' +
        'de um lado só ou arquivo parcial', {});

    var sevRank = { erro: 0, aviso: 1, info: 2 };
    issues.sort(function (a, b) {
      return sevRank[a.severity] - sevRank[b.severity] ||
        naturalCmp(a.label, b.label);
    });
    var errors = issues.filter(function (i) { return i.severity === 'erro'; }).length;
    var warnings = issues.filter(function (i) { return i.severity === 'aviso'; }).length;
    var infos = issues.filter(function (i) { return i.severity === 'info'; }).length;
    // termômetro simples: penaliza por proporção, não por contagem bruta
    var score = 100;
    score -= Math.min(40, errors * 10);
    score -= Math.min(35, warnings * 2);
    if (pins.length) score -= Math.min(15, Math.round(100 * pinsNoNet.length / pins.length / 4));
    if (parts.length) score -= Math.min(10, Math.round(100 * noPinParts.length / parts.length / 5));
    score = Math.max(0, Math.min(100, score));

    return {
      issues: issues,
      summary: {
        parts: parts.length, pins: pins.length, nets: netList.length,
        nails: nails.length, topParts: topParts, bottomParts: bottomParts,
        errors: errors, warnings: warnings, infos: infos,
        singlePinNets: singlePinNets.length, pinsNoNet: pinsNoNet.length,
        orphanPins: orphanPins.length, partsNoPins: noPinParts.length,
        partsNoValue: noValue, duplicateParts: Object.keys(dupes).length,
        pinsOutside: outside.length, powerNets: powerNets.length,
        railsNoTestPoint: nails.length ? railsNoNail.length : 0,
        hasGround: gndNets.length > 0, score: score
      }
    };
  }

  function toText(board, fileName) {
    var a = auditBoard(board), s = a.summary;
    var lines = [
      'Auditoria do boardview — ' + (fileName || 'placa'),
      'Consistência do arquivo: ' + s.score + '/100 · ' + s.parts +
        ' componentes · ' + s.pins + ' pinos · ' + s.nets + ' redes · ' +
        s.nails + ' test points',
      'Erros: ' + s.errors + ' · Avisos: ' + s.warnings + ' · Info: ' + s.infos,
      ''
    ];
    if (!a.issues.length) lines.push('Nenhum problema encontrado. ✔');
    a.issues.forEach(function (i) {
      lines.push('[' + i.severity.toUpperCase() + '] ' + i.label + ' — ' + i.detail);
    });
    lines.push('', 'Gerado pelo BoardViewer Plus (auditoria de consistência ' +
      'do arquivo; não substitui o esquemático).');
    return lines.join('\n');
  }

  return {
    CATEGORIES: CATEGORIES, classifyPart: classifyPart,
    categoryLabel: categoryLabel, categoryCounts: categoryCounts,
    normValue: normValue, partMatchesValue: partMatchesValue,
    isGround: isGround, isPower: isPower,
    auditBoard: auditBoard, toText: toText
  };
});
