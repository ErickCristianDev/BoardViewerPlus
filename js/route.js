/* BoardViewer Plus — caminho elétrico entre dois pontos + calculadora
 * de bancada (v25.20)
 * "De onde vem esta tensão?" / "estes dois pontos têm continuidade?"
 * são as perguntas mais repetidas da bancada. Este módulo monta o
 * grafo elétrico que o arquivo realmente entrega — redes ligadas por
 * componentes de 2 pinos — e traça o caminho mais provável entre dois
 * pontos (rede, componente ou componente.pino):
 *   - ponte DC (jumper 0 Ω, fusível, indutor/bobina, ferrite, shunt):
 *     é o mesmo ponto em DC, continuidade esperada;
 *   - resistor: caminho existe, mas com a resistência dele no meio
 *     (o total em série é somado — é o que o multímetro deve ler);
 *   - capacitor/cristal: bloqueia DC, não é caminho;
 *   - diodo/MOSFET/CI: barreira — só entra se a pessoa pedir
 *     ("atravessar semicondutor"), rotulado como NÃO sendo
 *     continuidade (queda de diodo / junção interna).
 * Junto, a calculadora de bancada que acompanha o caminho: injeção
 * de tensão em rail em curto (corrente, potência, por onde começar),
 * divisor de feedback (FB) nos dois sentidos e série/paralelo.
 * É inferência pelo nome/valor do arquivo: quem confirma é o
 * multímetro. Lógica pura (sem DOM): navegador e Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardRoute = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function norm(s) { return String(s == null ? '' : s).trim().toUpperCase(); }
  function prefixOf(name) {
    var m = norm(name).match(/^[A-Z]+/);
    return m ? m[0] : '';
  }
  function trimNum(v, dec) {
    var f = Math.pow(10, dec == null ? 3 : dec);
    return String(Math.round(v * f) / f).replace('.', ',');
  }

  /* ---------- valores: "10K", "4R7", "0,5", "1M", "100R", "2.2kΩ" --- */
  function parseOhms(raw) {
    if (raw == null) return null;
    var s = norm(raw).replace(/OHMS?|Ω/g, 'R').replace(/\s+/g, '')
      .replace(/([KMG])R(?=$|[_\/+\-])/, '$1') // 10KΩ -> 10K, não 10KR
      .replace(/(\d[KMGR]\d+)R$/, '$1');       // 4R7Ω -> 4R7
    if (!s) return null;
    // código SMD de 3 dígitos só quando vem sozinho (103 = 10 kΩ)
    var m = s.match(/^(\d)(\d)(\d)$/);
    if (m && s !== '100' && s !== '000')
      return parseInt(m[1] + m[2], 10) * Math.pow(10, parseInt(m[3], 10));
    m = s.match(/^(\d+(?:[.,]\d+)?)([KMGR])?(\d+)?$/);
    if (!m) {
      // valor colado com pacote/tolerância: "10K_0402", "100R/1%"
      m = s.match(/^(\d+(?:[.,]\d+)?)([KMGR])(\d+)?(?=[_\/+\-]|$)/);
      if (!m) return null;
    }
    var mult = { R: 1, K: 1e3, M: 1e6, G: 1e9 }[m[2] || 'R'];
    var base = parseFloat(m[1].replace(',', '.'));
    if (m[3]) base += parseInt(m[3], 10) / Math.pow(10, m[3].length);
    var v = base * mult;
    return isFinite(v) ? v : null;
  }
  /* Entrada livre da calculadora: "3,3", "10k", "0.5A", "500mA", "19V" */
  function parseSI(raw) {
    if (raw == null) return null;
    var s = String(raw).trim().replace(',', '.')
      .replace(/(ohms?|Ω|volts?|v|amps?|a|watts?|w)$/i, '').trim();
    var m = s.match(/^(-?\d+(?:\.\d+)?)\s*([kKmMgGµu])?$/);
    if (!m) return null;
    var mult = { k: 1e3, K: 1e3, m: 1e-3, M: 1e6, g: 1e9, G: 1e9,
                 'µ': 1e-6, u: 1e-6 }[m[2]] || 1;
    var v = parseFloat(m[1]) * mult;
    return isFinite(v) ? v : null;
  }
  function fmtOhms(v) {
    if (v == null || !isFinite(v)) return '?';
    if (v === 0) return '0 Ω';
    if (v < 1) return trimNum(v * 1000, 1) + ' mΩ';
    if (v < 1000) return trimNum(v, v < 10 ? 2 : 1) + ' Ω';
    if (v < 1e6) return trimNum(v / 1e3, 2) + ' kΩ';
    return trimNum(v / 1e6, 2) + ' MΩ';
  }
  function fmtUnit(v, unit) {
    if (v == null || !isFinite(v)) return '?';
    var a = Math.abs(v);
    if (a !== 0 && a < 0.01) return trimNum(v * 1000, 1) + ' m' + unit;
    return trimNum(v, a < 10 ? 2 : 1) + ' ' + unit;
  }

  /* ---------- classificação elétrica da peça de 2 pinos ---------- */
  /* kind: ponte | resistor | diodo | mosfet | ci | bloqueia | outro */
  function classifyPart(part, pinCount) {
    var p = prefixOf(part && part.name);
    var value = norm(part && part.value);
    if (/^(C|PC|EC|TC|Y|X|CY|CX)$/.test(p) ||
        /CAPACITOR|CRISTAL|CRYSTAL|XTAL/.test(value))
      return { kind: 'bloqueia', label: 'capacitor/cristal (bloqueia DC)' };
    if (/^(F|PF|FS)$/.test(p) || /FUSE|FUS[IÍ]VEL/.test(value))
      return { kind: 'ponte', label: 'fusível', ohms: 0 };
    if (/^(L|PL|FB|FL|LB)$/.test(p) ||
        /INDUCTOR|INDUTOR|FERRITE|BEAD|CHOKE|BOBINA/.test(value))
      return { kind: 'ponte', label: 'indutor/ferrite', ohms: 0 };
    if (/^(JP|SJ|JMP|SH|SHUNT)$/.test(p) || /JUMPER|SHUNT/.test(value))
      return { kind: 'ponte', label: 'jumper/shunt', ohms: 0 };
    if (/^(R|PR|RN|RP)$/.test(p)) {
      var ohms = parseOhms(part.value);
      if (ohms === 0 || /^0R?$/.test(value))
        return { kind: 'ponte', label: 'jumper 0 Ω', ohms: 0 };
      return { kind: 'resistor', label: 'resistor', ohms: ohms };
    }
    if (/^(D|PD|ZD|LED|TVS)$/.test(p) || /DIODE|DIODO|SCHOTTKY|ZENER/.test(value))
      return { kind: 'diodo', label: 'diodo' };
    if (/^(Q|PQ|MQ|FET)$/.test(p) || /MOSFET|TRANSISTOR/.test(value))
      return { kind: 'mosfet', label: 'MOSFET/transistor' };
    if (/^(U|PU|IC|NU)$/.test(p) || (pinCount || 0) > 3)
      return { kind: 'ci', label: 'CI' };
    return { kind: 'outro', label: 'componente' };
  }

  /* ---------- grafo: rede <-> rede por componente ---------- */
  function buildGraph(board, opts) {
    opts = opts || {};
    var parts = (board && board.parts) || [];
    var pins = (board && board.pins) || [];
    var pinsByPart = parts.map(function () { return []; });
    var nets = {};
    pins.forEach(function (pin, i) {
      if (pin.part != null && pinsByPart[pin.part]) pinsByPart[pin.part].push(i);
      if (pin.net) (nets[pin.net] = nets[pin.net] || []).push(i);
    });
    var adj = {}; // net -> [{to, part, pinFrom, pinTo, kind, label, ohms, cost}]
    function addEdge(from, to, e) {
      (adj[from] = adj[from] || []).push(Object.assign({ to: to }, e));
    }
    parts.forEach(function (part, pi) {
      var idx = pinsByPart[pi];
      var seen = {}, uniq = [];
      idx.forEach(function (i) {
        var net = pins[i].net;
        if (net && !seen[net]) { seen[net] = i; uniq.push(net); }
      });
      if (uniq.length < 2) return;
      var cls = classifyPart(part, idx.length);
      if (cls.kind === 'bloqueia' || cls.kind === 'outro') return;
      var barrier = cls.kind === 'diodo' || cls.kind === 'mosfet' ||
                    cls.kind === 'ci';
      if (barrier && !opts.allowSemi) return;
      /* Peça de 2 redes: a aresta é ela. CI/MOSFET com muitas redes:
       * só com allowSemi, custo altíssimo e pares limitados p/ não
       * explodir o grafo numa placa de 4 mil peças. */
      if (uniq.length > 2 && !barrier) return;
      var pairs = [];
      if (uniq.length === 2) pairs.push([uniq[0], uniq[1]]);
      else {
        var cap = Math.min(uniq.length, 12);
        for (var a = 0; a < cap; a++)
          for (var b = a + 1; b < cap; b++) pairs.push([uniq[a], uniq[b]]);
      }
      var cost = cls.kind === 'ponte' ? 1
        : cls.kind === 'resistor'
          ? 2 + Math.log10((cls.ohms == null ? 1000 : cls.ohms) + 1)
          : cls.kind === 'diodo' ? 60
          : cls.kind === 'mosfet' ? 120 : 200;
      pairs.forEach(function (pr) {
        var base = { part: pi, partName: part.name, value: part.value || '',
                     kind: cls.kind, label: cls.label,
                     ohms: cls.ohms == null ? null : cls.ohms, cost: cost,
                     barrier: barrier };
        addEdge(pr[0], pr[1], Object.assign({}, base,
          { pinFrom: seen[pr[0]], pinTo: seen[pr[1]] }));
        addEdge(pr[1], pr[0], Object.assign({}, base,
          { pinFrom: seen[pr[1]], pinTo: seen[pr[0]] }));
      });
    });
    return { adj: adj, nets: nets, pinsByPart: pinsByPart };
  }

  /* ---------- resolver o ponto digitado ---------- */
  /* Aceita rede ("+3V3"), componente ("PU1" = rede principal dele,
   * preferindo alimentação/saída) e pino ("PU1.3", "PU1:3"). */
  function resolveEndpoint(board, query) {
    var q = String(query || '').trim();
    if (!q || !board) return null;
    var parts = board.parts || [], pins = board.pins || [];
    var netNames = {}, partByName = {};
    pins.forEach(function (pin) { if (pin.net) netNames[norm(pin.net)] = pin.net; });
    parts.forEach(function (p, i) { partByName[norm(p.name)] = i; });

    var m = q.match(/^([A-Za-z]+\d+)\s*[.:]\s*([A-Za-z0-9]+)$/);
    if (m && partByName[norm(m[1])] != null) {
      var pi = partByName[norm(m[1])];
      for (var i = 0; i < pins.length; i++) {
        if (pins[i].part === pi && norm(pins[i].name) === norm(m[2]) &&
            pins[i].net)
          return { net: pins[i].net, label: parts[pi].name + '.' + pins[i].name,
                   part: pi, pin: i, via: 'pino' };
      }
      return { error: 'O componente ' + m[1].toUpperCase() +
               ' não tem pino ' + m[2] + ' com rede neste arquivo.' };
    }
    if (netNames[norm(q)])
      return { net: netNames[norm(q)], label: netNames[norm(q)], via: 'rede' };
    if (partByName[norm(q)] != null) {
      var pj = partByName[norm(q)], cand = [];
      pins.forEach(function (pin, k) {
        if (pin.part === pj && pin.net) cand.push({ pin: pin, idx: k });
      });
      if (!cand.length)
        return { error: q.toUpperCase() + ' não tem rede neste arquivo.' };
      cand.sort(function (a, b) {
        return netScore(b.pin.net) - netScore(a.pin.net);
      });
      return { net: cand[0].pin.net,
               label: parts[pj].name + '.' + (cand[0].pin.name || '?') +
                      ' (' + cand[0].pin.net + ')',
               part: pj, pin: cand[0].idx, via: 'componente' };
    }
    // busca parcial única em redes, depois em componentes
    var uq = norm(q);
    var hits = Object.keys(netNames).filter(function (n) {
      return n.indexOf(uq) !== -1;
    });
    if (hits.length === 1)
      return { net: netNames[hits[0]], label: netNames[hits[0]], via: 'rede' };
    if (hits.length > 1)
      return { error: '“' + q + '” casa com várias redes: ' +
               hits.slice(0, 6).map(function (n) { return netNames[n]; })
                 .join(', ') + (hits.length > 6 ? '…' : '') +
               '. Digite o nome inteiro.' };
    return { error: 'Não achei “' + q + '” nesta placa (rede, ' +
             'componente ou componente.pino).' };
  }
  function netScore(net) {
    var u = norm(net);
    if (/^(GND|AGND|DGND|PGND|VSS)/.test(u)) return -5;
    if (/(^|_)(EN|PG|FB|CLK|RST|PWM|GATE)(_|$|#)|PGOOD|SMB|I2C/.test(u)) return 0;
    if (/VCC|VDD|VIN|B\+|PP|\+?\d+V|VALW|VCORE|VBUS/.test(u)) return 10;
    return 3;
  }

  /* ---------- Dijkstra sobre as redes ---------- */
  function dijkstra(graph, from, to, bannedParts) {
    var dist = {}, prev = {}, done = {};
    dist[from] = 0;
    var heap = [[0, from]];
    function push(c, n) {
      heap.push([c, n]);
      var i = heap.length - 1;
      while (i > 0) {
        var p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        var t = heap[p]; heap[p] = heap[i]; heap[i] = t; i = p;
      }
    }
    function pop() {
      var top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        var i = 0;
        for (;;) {
          var l = i * 2 + 1, r = l + 1, s = i;
          if (l < heap.length && heap[l][0] < heap[s][0]) s = l;
          if (r < heap.length && heap[r][0] < heap[s][0]) s = r;
          if (s === i) break;
          var t = heap[s]; heap[s] = heap[i]; heap[i] = t; i = s;
        }
      }
      return top;
    }
    while (heap.length) {
      var cur = pop(), cost = cur[0], net = cur[1];
      if (done[net]) continue;
      done[net] = true;
      if (net === to) break;
      (graph.adj[net] || []).forEach(function (e) {
        if (bannedParts && bannedParts[e.part]) return;
        var nc = cost + e.cost;
        if (dist[e.to] == null || nc < dist[e.to]) {
          dist[e.to] = nc;
          prev[e.to] = { from: net, edge: e };
          push(nc, e.to);
        }
      });
    }
    if (dist[to] == null) return null;
    var steps = [], at = to;
    while (at !== from) {
      var p = prev[at];
      if (!p) return null;
      steps.unshift({ fromNet: p.from, toNet: at, part: p.edge.part,
        partName: p.edge.partName, value: p.edge.value, kind: p.edge.kind,
        label: p.edge.label, ohms: p.edge.ohms, barrier: !!p.edge.barrier,
        pinFrom: p.edge.pinFrom, pinTo: p.edge.pinTo });
      at = p.from;
    }
    return steps;
  }

  function summarize(fromEp, toEp, steps) {
    var totalOhms = 0, ohmsKnown = true, barriers = 0, resistors = 0;
    steps.forEach(function (s) {
      if (s.barrier) barriers++;
      if (s.kind === 'resistor') {
        resistors++;
        if (s.ohms == null) ohmsKnown = false; else totalOhms += s.ohms;
      }
    });
    var verdict, explain;
    if (!steps.length) {
      verdict = 'mesma-rede';
      explain = 'É a mesma rede: continuidade direta, resistência ' +
        'praticamente zero entre os dois pontos.';
    } else if (barriers) {
      verdict = 'barreira';
      explain = 'O caminho atravessa semicondutor/CI: NÃO é ' +
        'continuidade. No multímetro aparece como queda de diodo/' +
        'junção (ou nada, conforme o sentido) — não confunda com ' +
        'trilha ligada.';
    } else if (resistors) {
      verdict = 'resistor';
      explain = 'Há caminho, mas com resistor no meio: o multímetro ' +
        'deve ler ≈ ' + (ohmsKnown ? fmtOhms(totalOhms) : 'a soma dos resistores') +
        ' entre os pontos (fora caminhos paralelos da placa). ' +
        'Não é o mesmo ponto elétrico.';
    } else {
      verdict = 'continuidade';
      explain = 'Só pontes DC no caminho (jumper/fusível/indutor): ' +
        'é o mesmo ponto elétrico — continuidade esperada, ' +
        'resistência perto de zero. Se não bipar, um elo do caminho ' +
        'está aberto (fusível/indutor/solda).';
    }
    var points = [];
    steps.forEach(function (s) {
      if (!points.length || points[points.length - 1] !== s.pinFrom)
        points.push(s.pinFrom);
      points.push(s.pinTo);
    });
    return { ok: true, from: fromEp, to: toEp, steps: steps,
      hops: steps.length, verdict: verdict, explain: explain,
      totalOhms: resistors && ohmsKnown ? totalOhms : (resistors ? null : 0),
      barriers: barriers, resistors: resistors, points: points,
      nets: [fromEp.net].concat(steps.map(function (s) { return s.toNet; })) };
  }

  /* Caminho principal + alternativas (banindo o 1º elo, depois o 2º)
   * + aviso quando só existe caminho atravessando semicondutor. */
  function findRoute(board, fromQuery, toQuery, opts) {
    opts = opts || {};
    var fromEp = resolveEndpoint(board, fromQuery);
    var toEp = resolveEndpoint(board, toQuery);
    if (!fromEp || fromEp.error)
      return { ok: false, error: (fromEp && fromEp.error) ||
               'Informe o ponto de partida.' };
    if (!toEp || toEp.error)
      return { ok: false, error: (toEp && toEp.error) ||
               'Informe o ponto de chegada.' };
    if (fromEp.net === toEp.net) {
      var same = summarize(fromEp, toEp, []);
      same.alternatives = [];
      return same;
    }
    var graph = buildGraph(board, opts);
    var steps = dijkstra(graph, fromEp.net, toEp.net, null);
    if (!steps) {
      var out = { ok: false, from: fromEp, to: toEp,
        error: 'Sem caminho elétrico entre ' + fromEp.label + ' e ' +
               toEp.label + ' pelas pontes/resistores do arquivo.' };
      if (!opts.allowSemi) {
        var g2 = buildGraph(board, { allowSemi: true });
        var viaSemi = dijkstra(g2, fromEp.net, toEp.net, null);
        if (viaSemi) {
          out.barrierRoute = summarize(fromEp, toEp, viaSemi);
          out.error += ' Só aparece caminho atravessando ' +
            'semicondutor/CI (ligue “atravessar semicondutor” p/ ver) ' +
            '— isso não é continuidade.';
        }
      }
      return out;
    }
    var main = summarize(fromEp, toEp, steps);
    main.alternatives = [];
    for (var k = 0; k < steps.length &&
         main.alternatives.length < 2; k++) {
      var banned = {};
      banned[steps[k].part] = true; // um elo por vez: o resto do
      var alt = dijkstra(graph, fromEp.net, toEp.net, banned); // caminho pode repetir
      if (alt && alt.length) {
        var sig = alt.map(function (s) { return s.partName; }).join('>');
        var dup = main.alternatives.some(function (a) {
          return a.steps.map(function (s) { return s.partName; })
            .join('>') === sig;
        });
        if (!dup) main.alternatives.push(summarize(fromEp, toEp, alt));
      }
    }
    return main;
  }

  function exportText(route, fileName, dateStr) {
    var lines = ['BoardViewer Plus — caminho elétrico',
      'Placa: ' + (fileName || '(sem nome)') +
        (dateStr ? ' · ' + dateStr : ''), ''];
    if (!route || !route.ok) {
      lines.push(route && route.error ? route.error : 'Sem caminho.');
      return lines.join('\n') + '\n';
    }
    lines.push('De: ' + route.from.label + '  →  Para: ' + route.to.label);
    lines.push('Veredito: ' + route.explain);
    lines.push('');
    if (!route.steps.length) lines.push('(mesma rede)');
    route.steps.forEach(function (s, i) {
      lines.push((i + 1) + '. ' + s.fromNet + ' —[' + s.partName +
        (s.value ? ' ' + s.value : '') + ' · ' + s.label +
        (s.kind === 'resistor' && s.ohms != null
          ? ' ' + fmtOhms(s.ohms) : '') + ']→ ' + s.toNet);
    });
    if (route.alternatives && route.alternatives.length) {
      lines.push('', 'Caminhos alternativos:');
      route.alternatives.forEach(function (a, i) {
        lines.push('  ' + (i + 1) + ') ' + a.nets.join(' → ') +
          ' (' + a.hops + ' elos)');
      });
    }
    lines.push('', 'Inferido pelo arquivo boardview — confirmar com ' +
      'o multímetro. Não é o esquema oficial.');
    return lines.join('\n') + '\n';
  }

  /* ---------- calculadora de bancada ---------- */
  /* Injeção de tensão num rail (caça-curto): dado o alvo e a
   * resistência medida p/ GND, quanta corrente/potência e por onde
   * começar sem cozinhar a placa. */
  function injection(input) {
    var volts = parseSI(input && input.volts);
    var ohms = parseSI(input && input.ohms);
    var limit = parseSI(input && input.limit);
    if (volts == null || volts <= 0)
      return { ok: false, error: 'Informe a tensão alvo do rail (ex.: 3,3).' };
    if (ohms == null || ohms < 0)
      return { ok: false, error: 'Informe a resistência medida p/ GND (ex.: 2,5).' };
    var r = Math.max(ohms, 0.01);
    var amps = volts / r;
    var limited = limit != null && limit > 0 && amps > limit;
    var realVolts = limited ? limit * r : volts;
    var realAmps = limited ? limit : amps;
    var power = realVolts * realAmps;
    var startVolts = Math.min(volts, Math.max(0.5, volts / 4));
    var risk = power >= 10 ? 'alto' : power >= 3 ? 'médio' : 'baixo';
    var advice = [];
    advice.push('Comece em ≈ ' + fmtUnit(startVolts, 'V') +
      ' com limite de corrente baixo e suba devagar olhando o consumo.');
    if (limited)
      advice.push('Com limite de ' + fmtUnit(limit, 'A') +
        ' a fonte segura em ≈ ' + fmtUnit(realVolts, 'V') +
        ' neste curto — é o comportamento esperado, não defeito da fonte.');
    if (ohms < 1)
      advice.push('Resistência abaixo de 1 Ω: curto franco. Injete ' +
        'pouco e procure o ponto que esquenta (dedo/álcool isopropílico/' +
        'câmera térmica), sem deixar a potência passar de alguns watts.');
    else if (ohms < 10)
      advice.push('Resistência baixa: suspeito forte de curto parcial ' +
        '(capacitor/MOSFET/CI do rail).');
    else
      advice.push('Resistência não tão baixa: pode ser carga normal do ' +
        'rail — compare com placa boa antes de condenar peça.');
    advice.push('Nunca injete acima da tensão nominal do rail e ' +
      'confirme a polaridade antes de ligar a fonte.');
    return { ok: true, volts: volts, ohms: ohms, amps: amps,
      limited: limited, realVolts: realVolts, realAmps: realAmps,
      power: power, startVolts: startVolts, risk: risk, advice: advice };
  }
  /* Divisor de feedback: Vout = Vfb × (1 + Rtopo/Rbaixo). */
  function feedback(input) {
    var vfb = parseSI(input && input.vfb);
    var rTop = parseOhms(input && input.rTop);
    var rBottom = parseOhms(input && input.rBottom);
    var target = parseSI(input && input.target);
    if (vfb == null || vfb <= 0)
      return { ok: false, error: 'Informe o Vfb do CI (ex.: 0,6 ou 0,8).' };
    var out = { ok: true, vfb: vfb };
    if (rTop != null && rBottom != null && rBottom > 0) {
      out.rTop = rTop; out.rBottom = rBottom;
      out.vout = vfb * (1 + rTop / rBottom);
      out.dividerAmps = out.vout / (rTop + rBottom);
    }
    if (target != null && target > vfb) {
      out.target = target;
      if (rBottom != null && rBottom > 0)
        out.rTopForTarget = rBottom * (target / vfb - 1);
      if (rTop != null && rTop > 0)
        out.rBottomForTarget = rTop / (target / vfb - 1);
    }
    if (out.vout == null && out.rTopForTarget == null &&
        out.rBottomForTarget == null)
      return { ok: false, error: 'Informe R de cima e R de baixo ' +
        '(ex.: 100K e 10K), ou um deles + a tensão alvo.' };
    return out;
  }
  function seriesParallel(list) {
    var vals = (list || []).map(function (v) {
      return typeof v === 'number' ? v : parseOhms(v);
    }).filter(function (v) { return v != null && v >= 0; });
    if (vals.length < 2)
      return { ok: false, error: 'Informe pelo menos 2 valores (ex.: 10K, 10K).' };
    var series = vals.reduce(function (a, b) { return a + b; }, 0);
    var parallel = vals.some(function (v) { return v === 0; }) ? 0
      : 1 / vals.reduce(function (a, b) { return a + 1 / b; }, 0);
    return { ok: true, values: vals, series: series, parallel: parallel };
  }

  /* ---------- histórico salvo por placa ---------- */
  function sanitizeHistory(raw) {
    var arr = raw;
    if (typeof raw === 'string') {
      try { arr = JSON.parse(raw); } catch (e) { arr = null; }
    }
    if (!Array.isArray(arr)) return [];
    return arr.filter(function (h) {
      return h && typeof h.from === 'string' && typeof h.to === 'string' &&
             h.from && h.to;
    }).slice(0, 12).map(function (h) {
      return { from: h.from.slice(0, 80), to: h.to.slice(0, 80),
               verdict: String(h.verdict || '').slice(0, 30),
               when: +h.when || 0 };
    });
  }
  function pushHistory(list, entry) {
    var out = sanitizeHistory(list).filter(function (h) {
      return !(h.from === entry.from && h.to === entry.to);
    });
    out.unshift({ from: entry.from, to: entry.to,
                  verdict: entry.verdict || '', when: entry.when || Date.now() });
    return out.slice(0, 12);
  }

  return {
    parseOhms: parseOhms, parseSI: parseSI, fmtOhms: fmtOhms,
    fmtUnit: fmtUnit, classifyPart: classifyPart,
    buildGraph: buildGraph, resolveEndpoint: resolveEndpoint,
    findRoute: findRoute, exportText: exportText,
    injection: injection, feedback: feedback,
    seriesParallel: seriesParallel,
    sanitizeHistory: sanitizeHistory, pushHistory: pushHistory
  };
});
