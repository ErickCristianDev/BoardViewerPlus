/* BoardViewer Plus — laboratório de bancada (código original, v25.07)
 * Lógica pura, sem DOM: roda no navegador (window.BoardLab) e no Node.
 * 1) Continuidade real: jumper 0R, fusível, ferrite bead, indutor e
 *    shunt ligam redes diferentes no papel, mas são o mesmo ponto
 *    elétrico em DC — grupos de redes equivalentes, caminho só por
 *    pontes e plano p/ isolar um curto levantando a ponte certa.
 * 2) Assinatura de pinagem: achar o componente pelas redes dos pinos
 *    ("1=GND 2=+3V3 8p", "GND +5V !EN") quando a serigrafia sumiu.
 * 3) Placa boa de referência: importar valores medidos numa placa
 *    conhecida boa (TXT exportado pelo app, CSV ou colado) e comparar
 *    com as medições desta placa, apontando o que divergiu.
 * Tudo inferido por nome/valor do arquivo: guia de bancada, não é o
 * esquema oficial — quem confirma é o multímetro. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardLab = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- utilidades ---------- */
  function prefixOf(name) {
    var m = String(name || '').toUpperCase().match(/^[A-Z]+/);
    return m ? m[0] : '';
  }
  function pinsByPart(board) {
    var map = {};
    (board && board.pins || []).forEach(function (pin, i) {
      if (pin.part == null || pin.part < 0) return;
      (map[pin.part] = map[pin.part] || []).push(i);
    });
    return map;
  }
  function trimNum(v) {
    return String(Math.round(v * 1000) / 1000).replace('.', ',');
  }

  /* Valor de resistor em ohms: "0R", "0", "4R7", "0R01", "R005",
   * "10mΩ", "0.01", "2.2", "10k", "1M", "0 ohm", "JUMPER".
   * null quando não dá p/ ler como resistência. */
  function resistorOhms(value) {
    var s = String(value == null ? '' : value).trim().toUpperCase()
      .replace(',', '.').replace(/ω/g, 'Ω');
    if (!s) return null;
    if (/JUMPER|SHORT|LINK/.test(s)) return 0;
    var m = s.match(/^R(\d+)$/);               // R005 = 0,005 Ω (shunt)
    if (m) return parseFloat('0.' + m[1]);
    m = s.match(/^(\d+)R(\d*)$/);              // 4R7 / 0R / 0R01
    if (m) return parseFloat(m[1] + '.' + (m[2] || '0'));
    m = s.match(/^([\d.]+)\s*(MOHM|KOHM|OHMS?|Ω|M|K)?\b/);
    if (!m) return null;
    var v = parseFloat(m[1]);
    if (isNaN(v)) return null;
    var unit = m[2] || '';
    // "10mΩ" é miliohm, mas "10M" sozinho é megaohm: só trata mΩ
    // quando o Ω vem junto e o m é minúsculo no original.
    if (/mΩ/.test(String(value))) return v / 1000;
    if (unit === 'K' || unit === 'KOHM') v *= 1000;
    if (unit === 'M' || unit === 'MOHM') v *= 1000000;
    return v;
  }

  /* ---------- 1) pontes de continuidade ---------- */
  /* Classifica um componente de 2 redes como ponte DC (ou null).
   * confidence: 'alta' (jumper/fusível/bead/0R) ou 'media'
   * (indutor/shunt/resistor bem baixo — conduz em DC, mas separa
   * domínios no esquema e pode ter queda intencional). */
  function bridgeInfo(part) {
    if (!part) return null;
    var p = prefixOf(part.name);
    var val = String(part.value || '');
    var up = val.toUpperCase();
    if (p === 'JP' || p === 'JMP' || /JUMPER/.test(up))
      return { kind: 'jumper', label: 'jumper', confidence: 'alta',
        note: 'jumper: as duas redes são o mesmo ponto' };
    if (p === 'F' || p === 'PF' || p === 'FU' || /FUSE|FUS[IÍ]VEL/.test(up))
      return { kind: 'fuse', label: 'fusível', confidence: 'alta',
        note: 'fusível: conduz se estiver íntegro (aberto = sem alimentação depois dele)' };
    if (p === 'FB' || p === 'BEAD' || /FERRITE|BEAD/.test(up))
      return { kind: 'bead', label: 'ferrite bead', confidence: 'alta',
        note: 'ferrite bead: ~0 Ω em DC, filtra ruído de alta frequência' };
    if (p === 'L' || p === 'PL' || p === 'IND')
      return { kind: 'inductor', label: 'indutor', confidence: 'media',
        note: 'indutor: conduz em DC (miliohms); separa entrada/saída do conversor' };
    if (p === 'R' || p === 'PR' || p === 'RS') {
      var ohms = resistorOhms(val);
      if (ohms != null && ohms === 0)
        return { kind: 'zero', label: 'resistor 0 Ω', confidence: 'alta',
          note: '0 Ω: jumper disfarçado de resistor — mesmo ponto elétrico' };
      if (ohms != null && ohms > 0 && ohms <= 0.1)
        return { kind: 'shunt', label: 'shunt (' + val + ')', confidence: 'media',
          note: 'shunt de corrente: quase curto em DC, queda intencional p/ medir corrente' };
      if (ohms != null && ohms > 0.1 && ohms <= 2.2)
        return { kind: 'series', label: 'resistor série baixo (' + val + ')',
          confidence: 'media',
          note: 'resistor bem baixo em série: continuidade no bipe, mas com queda' };
    }
    if (/^0R0*$/.test(up.replace(/\s/g, '')))
      return { kind: 'zero', label: 'resistor 0 Ω', confidence: 'alta',
        note: '0 Ω: mesmo ponto elétrico dos dois lados' };
    return null;
  }

  /* Todas as pontes da placa: [{part,name,value,side,kind,label,
   * confidence,note,nets:[a,b],pins:[idx]}]. Só componente com
   * exatamente 2 redes distintas (ponte de verdade, não CI). */
  function findBridges(board) {
    if (!board) return [];
    var byPart = pinsByPart(board), out = [];
    (board.parts || []).forEach(function (part, pi) {
      var info = bridgeInfo(part);
      if (!info) return;
      var idxs = byPart[pi] || [], nets = [];
      idxs.forEach(function (i) {
        var net = board.pins[i].net;
        if (net && nets.indexOf(net) < 0) nets.push(net);
      });
      if (nets.length !== 2) return;
      out.push({ part: pi, name: part.name, value: part.value || '',
        side: part.side, kind: info.kind, label: info.label,
        confidence: info.confidence, note: info.note,
        nets: nets, pins: idxs });
    });
    out.sort(function (a, b) {
      return a.name.localeCompare(b.name, undefined, { numeric: true });
    });
    return out;
  }

  /* Grupos de redes equivalentes em DC (union-find sobre as pontes).
   * opts.includeMedium=false deixa só as pontes de confiança alta.
   * Retorna [{nets:[...], bridges:[...]}] com 2+ redes, maiores 1º. */
  function continuityGroups(board, opts) {
    var includeMedium = !opts || opts.includeMedium !== false;
    var bridges = findBridges(board).filter(function (b) {
      return includeMedium || b.confidence === 'alta';
    });
    var parent = {};
    function find(x) {
      parent[x] = parent[x] || x;
      while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; }
      return x;
    }
    bridges.forEach(function (b) {
      var ra = find(b.nets[0]), rb = find(b.nets[1]);
      if (ra !== rb) parent[rb] = ra;
    });
    var groups = {};
    Object.keys(parent).forEach(function (net) {
      var r = find(net);
      (groups[r] = groups[r] || { nets: [], bridges: [] }).nets.push(net);
    });
    bridges.forEach(function (b) { groups[find(b.nets[0])].bridges.push(b); });
    return Object.keys(groups).map(function (k) { return groups[k]; })
      .filter(function (g) { return g.nets.length > 1; })
      .map(function (g) {
        g.nets.sort(function (a, b) {
          return a.localeCompare(b, undefined, { numeric: true });
        });
        return g;
      })
      .sort(function (a, b) { return b.nets.length - a.nets.length; });
  }

  /* Redes equivalentes a `net` (sem ela mesma) + pontes do grupo. */
  function aliasesFor(board, net, opts) {
    if (!net) return { net: net, aliases: [], bridges: [] };
    var groups = continuityGroups(board, opts);
    for (var i = 0; i < groups.length; i++) {
      if (groups[i].nets.indexOf(net) >= 0)
        return { net: net,
          aliases: groups[i].nets.filter(function (n) { return n !== net; }),
          bridges: groups[i].bridges };
    }
    return { net: net, aliases: [], bridges: [] };
  }

  /* Caminho de continuidade de verdade entre duas redes: só passa
   * por pontes (diferente do caminho entre redes da Bancada, que
   * passa por qualquer componente). [{net, via}] ou null. */
  function continuityPath(board, fromNet, toNet, opts) {
    if (!fromNet || !toNet) return null;
    if (fromNet === toNet) return [{ net: fromNet, via: null }];
    var includeMedium = !opts || opts.includeMedium !== false;
    var adj = {};
    findBridges(board).forEach(function (b) {
      if (!includeMedium && b.confidence !== 'alta') return;
      (adj[b.nets[0]] = adj[b.nets[0]] || []).push({ to: b.nets[1], via: b });
      (adj[b.nets[1]] = adj[b.nets[1]] || []).push({ to: b.nets[0], via: b });
    });
    var prev = {}; prev[fromNet] = null;
    var queue = [fromNet];
    while (queue.length) {
      var net = queue.shift();
      var edges = adj[net] || [];
      for (var i = 0; i < edges.length; i++) {
        var next = edges[i].to;
        if (next in prev) continue;
        prev[next] = { from: net, via: edges[i].via };
        if (next === toNet) {
          var steps = [], cur = toNet;
          while (cur) {
            steps.unshift({ net: cur, via: prev[cur] ? prev[cur].via : null });
            cur = prev[cur] ? prev[cur].from : null;
          }
          return steps;
        }
        queue.push(next);
      }
    }
    return null;
  }

  var LIFT_ORDER = { fuse: 0, jumper: 1, zero: 2, bead: 3, inductor: 4,
    shunt: 5, series: 6 };
  /* Plano p/ isolar um curto: pontes do grupo da rede em curto, na
   * ordem de levantar (fusível/jumper primeiro, indutor do conversor
   * p/ separar fonte × carga). Cada passo diz o que separar e medir. */
  function isolationPlan(board, net) {
    var info = aliasesFor(board, net);
    var steps = info.bridges.slice().sort(function (a, b) {
      return (LIFT_ORDER[a.kind] - LIFT_ORDER[b.kind]) ||
        a.name.localeCompare(b.name, undefined, { numeric: true });
    }).map(function (b, i) {
      var other = b.nets[0] === net ? b.nets[1] : b.nets[0];
      return { step: i + 1, bridge: b, separates: b.nets.slice(),
        instruction: 'Levantar um lado de ' + b.name + ' (' + b.label +
          (b.value ? ' ' + b.value : '') + ') separa ' + b.nets[0] +
          ' de ' + b.nets[1] + ': medir resistência p/ GND dos dois ' +
          'lados — o lado que continuar em curto é onde o defeito está' +
          (b.kind === 'inductor'
            ? ' (indutor levantado separa o conversor da carga)' : '') +
          (b.kind === 'fuse'
            ? ' (se o fusível já está aberto, o curto está depois dele)' : '') +
          '.',
        otherNet: other };
    });
    return { net: net, aliases: info.aliases, steps: steps,
      hint: steps.length
        ? 'Antes de trocar peça: ' + net + ' é o mesmo ponto DC que ' +
          info.aliases.join(', ') + ' — o curto pode estar em qualquer ' +
          'uma dessas redes. Isole levantando as pontes na ordem.'
        : 'Nenhuma ponte (jumper/fusível/bead/indutor/0 Ω) liga ' + net +
          ' a outra rede: o curto está nesta rede mesmo.' };
  }

  /* ---------- 2) assinatura de pinagem ---------- */
  /* "1=GND 2=+3V3 8p" · "GND +5V EN" · "1:GND !VCC ~3V3 +3V*"
   * token: [pino=|pino:]rede | [!]rede | pins:N | Np (nº de pinos)
   * rede com * no fim = prefixo; ~rede = contém; !rede = nenhum
   * pino nessa rede. Separadores: espaço, vírgula, ponto e vírgula. */
  function parseSignature(input) {
    var sig = { rules: [], pinCount: null, raw: String(input || '') };
    String(input || '').split(/[\s,;]+/).filter(Boolean).forEach(function (tok) {
      var m = tok.match(/^(?:pins?|pinos?)[:=](\d+)$/i) ||
              tok.match(/^(\d+)(?:p|pin|pins|pinos)$/i);
      if (m) { sig.pinCount = parseInt(m[1], 10); return; }
      m = tok.match(/^([A-Za-z0-9]+)[:=](.+)$/);
      if (m && !/^(https?)$/i.test(m[1])) {
        sig.rules.push({ pin: m[1], net: m[2], negated: false });
        return;
      }
      if (tok[0] === '!' && tok.length > 1) {
        sig.rules.push({ pin: null, net: tok.slice(1), negated: true });
        return;
      }
      sig.rules.push({ pin: null, net: tok, negated: false });
    });
    return sig;
  }
  function netMatches(pattern, net) {
    if (!pattern || !net) return false;
    var p = String(pattern).toUpperCase(), n = String(net).toUpperCase();
    if (p === '*' || p === '?') return true;
    if (p[0] === '~') return n.indexOf(p.slice(1)) >= 0;
    if (p[p.length - 1] === '*') return n.indexOf(p.slice(0, -1)) === 0;
    return p === n;
  }

  /* Componentes que batem com a assinatura. Regra com pino exige
   * aquele pino naquela rede; sem pino, algum pino; negada exclui.
   * Ranqueia: menos pinos extras primeiro (encaixe mais justo). */
  function findBySignature(board, input, limit) {
    var sig = typeof input === 'string' ? parseSignature(input) : input;
    if (!board || !sig || (!sig.rules.length && !sig.pinCount)) return [];
    var byPart = pinsByPart(board), out = [];
    (board.parts || []).forEach(function (part, pi) {
      var idxs = byPart[pi] || [];
      if (!idxs.length) return;
      if (sig.pinCount != null && idxs.length !== sig.pinCount) return;
      var matches = [], ok = true;
      for (var r = 0; r < sig.rules.length && ok; r++) {
        var rule = sig.rules[r], hit = null;
        for (var i = 0; i < idxs.length; i++) {
          var pin = board.pins[idxs[i]];
          if (rule.pin != null &&
              String(pin.name).toUpperCase() !== String(rule.pin).toUpperCase())
            continue;
          if (netMatches(rule.net, pin.net)) { hit = idxs[i]; break; }
        }
        if (rule.negated) { if (hit != null) ok = false; }
        else if (hit == null) ok = false;
        else matches.push({ pin: board.pins[hit].name,
          net: board.pins[hit].net, rule: rule });
      }
      if (!ok) return;
      var nets = [];
      idxs.forEach(function (i) {
        var net = board.pins[i].net;
        if (net && nets.indexOf(net) < 0) nets.push(net);
      });
      out.push({ part: pi, name: part.name, value: part.value || '',
        side: part.side, pinCount: idxs.length, matches: matches,
        nets: nets, score: 100 - Math.max(0, idxs.length - sig.rules.length) });
    });
    out.sort(function (a, b) {
      return b.score - a.score ||
        a.name.localeCompare(b.name, undefined, { numeric: true });
    });
    return out.slice(0, limit || 40);
  }

  /* Assinatura pronta a partir de um componente (p/ procurar o
   * mesmo encaixe em outra placa / confirmar um CI sem serigrafia). */
  function signatureOf(board, partIdx) {
    var part = board && board.parts[partIdx];
    if (!part) return '';
    var idxs = pinsByPart(board)[partIdx] || [];
    var toks = idxs.filter(function (i) { return board.pins[i].net; })
      .map(function (i) {
        return board.pins[i].name + '=' + board.pins[i].net;
      });
    return toks.join(' ') + (idxs.length ? ' ' + idxs.length + 'p' : '');
  }

  /* ---------- 3) placa boa de referência ---------- */
  /* "3,3V" "0,45 diodo" "12kΩ" "OL" → {kind,value} (mesma régua do
   * registro de medições da Bancada). */
  function parseValue(input) {
    var s = String(input == null ? '' : input).trim();
    if (!s) return null;
    if (/^(ol|open|aberto|infinito|∞)/i.test(s))
      return { kind: 'open', value: Infinity, raw: s };
    // v25.31: MΩ (mega) × mΩ (mili) — a caixa importa; e milhar pt-BR
    var norm = s.replace(/M\s*[Ωω]/g, ' megΩ').replace(/m\s*[Ωω]/g, ' milΩ')
      .replace(/^(\s*-?\d{1,3}(?:\.\d{3})+),(\d+)/, function (a, b, c) {
        return b.replace(/\./g, '') + '.' + c;
      });
    var low = norm.toLowerCase().replace(',', '.').replace(/ω/g, 'Ω');
    var m = low.match(/(-?[\d.]+)\s*(mv|v|kΩ|megΩ|milΩ|Ω|ohm|ohms|kohm|diodo|diode|k|m)?(?![a-zΩ])/);
    if (!m || m[1] === '.' || m[1] === '-') return null;
    var v = parseFloat(m[1]), unit = m[2] || '';
    if (isNaN(v)) return null;
    if (unit === 'mv') return { kind: 'voltage', value: v / 1000, raw: s };
    if (unit === 'v') return { kind: 'voltage', value: v, raw: s };
    if (unit === 'diodo' || unit === 'diode')
      return { kind: 'diode', value: v, raw: s };
    if (unit) {
      if (unit === 'kΩ' || unit === 'kohm' || unit === 'k') v *= 1000;
      if (unit === 'megΩ' || unit === 'm') v *= 1000000;
      if (unit === 'milΩ') v /= 1000;
      return { kind: 'resistance', value: v, raw: s };
    }
    return { kind: 'voltage', value: v, raw: s };
  }
  function fmtValue(meas) {
    if (!meas) return '';
    if (meas.kind === 'open') return 'OL (aberto)';
    if (meas.kind === 'voltage') return trimNum(meas.value) + ' V';
    if (meas.kind === 'diode') return trimNum(meas.value) + ' V (diodo)';
    if (meas.value >= 1000000) return trimNum(meas.value / 1000000) + ' MΩ';
    if (meas.value >= 1000) return trimNum(meas.value / 1000) + ' kΩ';
    return trimNum(meas.value) + ' Ω';
  }

  /* Importa valores de referência de texto colado/arquivo. Aceita:
   *  [rede] +3V3 = 3,3 V — ...        (TXT exportado pelo app)
   *  [pino] PU1.5 = 0,45 diodo
   *  +3V3;3,3V   +3V3<TAB>3.3V   +3V3 = 3,3V   PU1.5,0.45 diodo
   * Linhas de cabeçalho/comentário são ignoradas; o que não entende
   * volta em `ignored` p/ avisar, sem inventar valor. */
  function parseReference(text) {
    var entries = {}, ignored = [];
    String(text || '').split(/\r?\n/).forEach(function (line) {
      var s = line.trim();
      if (!s) return;
      if (/^(medições|medicoes|exportado|referência|referencia|\d+ medição|#)/i.test(s))
        return;
      var kind = 'net', label = null, valueText = null;
      var m = s.match(/^\[(rede|pino)\]\s*(.+?)\s*=\s*(.+)$/i);
      if (m) {
        kind = /pino/i.test(m[1]) ? 'pin' : 'net';
        label = m[2].trim();
        valueText = m[3].split(/\s+—\s+/)[0].trim();
      } else {
        m = s.match(/^([^;=,\t]+?)\s*[;=\t]\s*(.+)$/) ||
            s.match(/^([^\s,]+)\s*,\s*(.+)$/) ||
            s.match(/^(\S+)\s+(.+)$/);
        if (m) { label = m[1].trim(); valueText = m[2].trim(); }
      }
      if (!label || valueText == null) { ignored.push(s); return; }
      // pino tem cara de "PU1.5" (referência.número) sem espaço
      if (kind === 'net' && /^[A-Za-z]{1,4}\d+[._][A-Za-z0-9]+$/.test(label))
        kind = 'pin';
      var meas = parseValue(valueText);
      if (!meas) { ignored.push(s); return; }
      entries[kind + ':' + label] = { kind: kind, label: label,
        measKind: meas.kind,
        value: meas.value === Infinity ? null : meas.value,
        raw: meas.raw };
    });
    return { entries: entries, ignored: ignored };
  }
  function sanitizeReference(raw) {
    var out = {};
    if (!raw) return out;
    var data;
    try { data = typeof raw === 'string' ? JSON.parse(raw) : raw; }
    catch (e) { return out; }
    if (!data || typeof data !== 'object') return out;
    Object.keys(data).forEach(function (k) {
      var e = data[k];
      if (e && e.label && e.measKind && (e.kind === 'net' || e.kind === 'pin'))
        out[e.kind + ':' + e.label] = e;
    });
    return out;
  }
  function entryMeas(e) {
    return e ? { kind: e.measKind,
      value: e.value == null ? Infinity : e.value, raw: e.raw } : null;
  }

  /* Compara referência (placa boa) × medições desta placa.
   * status: match | diverge | missing (não medido ainda) |
   * kind-diff (mediu outra grandeza). Tolerâncias de bancada:
   * tensão ±10% (mín. 0,1 V), diodo ±0,08 V, resistência razão
   * 0,5–2× (curto novo sempre diverge). */
  function compareReference(reference, measurements) {
    var rows = [];
    Object.keys(reference || {}).forEach(function (key) {
      var ref = reference[key];
      var cur = (measurements || {})[key] || null;
      var row = { kind: ref.kind, label: ref.label, reference: ref,
        current: cur, status: 'missing', labelText: 'ainda não medido nesta placa' };
      if (cur) {
        var a = entryMeas(ref), b = entryMeas(cur);
        if (a.kind !== b.kind) {
          row.status = 'kind-diff';
          row.labelText = 'grandeza diferente da referência (' +
            fmtValue(a) + ' × ' + fmtValue(b) + ')';
        } else if (a.kind === 'open') {
          row.status = 'match';
          row.labelText = 'aberto nos dois (OL)';
        } else if (a.kind === 'voltage') {
          var tol = Math.max(0.1, Math.abs(a.value) * 0.1);
          var diff = b.value - a.value;
          row.delta = diff;
          row.status = Math.abs(diff) <= tol ? 'match' : 'diverge';
          row.labelText = row.status === 'match'
            ? 'igual à placa boa (' + fmtValue(a) + ')'
            : (diff < 0 ? 'abaixo' : 'acima') + ' da placa boa: ' +
              fmtValue(b) + ' × ' + fmtValue(a) + ' de referência';
        } else if (a.kind === 'diode') {
          row.delta = b.value - a.value;
          row.status = Math.abs(row.delta) <= 0.08 ? 'match' : 'diverge';
          row.labelText = row.status === 'match'
            ? 'queda igual à placa boa (' + fmtValue(a) + ')'
            : 'queda diferente da placa boa: ' + fmtValue(b) +
              ' × ' + fmtValue(a) + ' — caminho em paralelo mudou (curto/aberto?)';
        } else { // resistência
          var ratio = a.value > 0 ? b.value / a.value : Infinity;
          row.delta = b.value - a.value;
          row.status = (ratio >= 0.5 && ratio <= 2) ? 'match' : 'diverge';
          row.labelText = row.status === 'match'
            ? 'resistência parecida com a placa boa (' + fmtValue(a) + ')'
            : (b.value < a.value
                ? 'resistência bem menor que a placa boa: ' + fmtValue(b) +
                  ' × ' + fmtValue(a) + ' — curto/semicurto novo provável'
                : 'resistência bem maior que a placa boa: ' + fmtValue(b) +
                  ' × ' + fmtValue(a) + ' — caminho aberto/fusível?');
        }
      }
      rows.push(row);
    });
    var order = { diverge: 0, 'kind-diff': 1, missing: 2, match: 3 };
    rows.sort(function (x, y) {
      return order[x.status] - order[y.status] ||
        x.label.localeCompare(y.label, undefined, { numeric: true });
    });
    var summary = { total: rows.length, match: 0, diverge: 0,
      missing: 0, kindDiff: 0 };
    rows.forEach(function (r) {
      if (r.status === 'match') summary.match++;
      else if (r.status === 'diverge') summary.diverge++;
      else if (r.status === 'missing') summary.missing++;
      else summary.kindDiff++;
    });
    return { rows: rows, summary: summary };
  }

  function exportComparison(fileName, comparison, dateStr) {
    var s = comparison.summary;
    var lines = ['Comparação com placa boa — ' + (fileName || 'placa')];
    if (dateStr) lines.push('Exportado em ' + dateStr);
    lines.push(s.total + ' referência(s): ' + s.match + ' igual(is), ' +
      s.diverge + ' divergente(s), ' + s.missing + ' não medido(s)' +
      (s.kindDiff ? ', ' + s.kindDiff + ' em outra grandeza' : ''), '');
    comparison.rows.forEach(function (r) {
      var mark = r.status === 'match' ? '[✓]' : r.status === 'missing'
        ? '[ ]' : '[✕]';
      lines.push(mark + ' [' + (r.kind === 'net' ? 'rede' : 'pino') + '] ' +
        r.label + ' — referência ' + fmtValue(entryMeas(r.reference)) +
        (r.current ? ' · aqui ' + fmtValue(entryMeas(r.current)) : '') +
        ' · ' + r.labelText);
    });
    lines.push('', 'Valores de referência medidos numa placa boa; ' +
      'divergência aponta onde olhar, não fecha diagnóstico sozinha.');
    return lines.join('\n');
  }

  return {
    resistorOhms: resistorOhms, bridgeInfo: bridgeInfo,
    findBridges: findBridges, continuityGroups: continuityGroups,
    aliasesFor: aliasesFor, continuityPath: continuityPath,
    isolationPlan: isolationPlan,
    parseSignature: parseSignature, netMatches: netMatches,
    findBySignature: findBySignature, signatureOf: signatureOf,
    parseValue: parseValue, fmtValue: fmtValue,
    parseReference: parseReference, sanitizeReference: sanitizeReference,
    compareReference: compareReference, exportComparison: exportComparison
  };
});
