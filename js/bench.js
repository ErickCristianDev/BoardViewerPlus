/* BoardViewer Plus — bancada de diagnóstico (código original, v22)
 * Lógica pura, sem DOM: roda no navegador (window.BoardBench) e no Node.
 * 1) Caça-curto: componentes ligados entre uma rede (rail) e o GND,
 *    ranqueados por probabilidade de serem o curto (capacitor de filtro
 *    primeiro, como na bancada de verdade). É guia de ordem de teste,
 *    não diagnóstico: quem confirma é o multímetro/fonte de bancada.
 * 2) Registro de medições: tensão/resistência/diodo medidos por rede ou
 *    pino, com avaliação contra o esperado e exportação em texto.
 * 3) Caminho entre redes: BFS rede → componente → rede, para seguir um
 *    sinal pela placa (passando por componentes, não é continuidade). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardBench = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function isGroundNet(net) {
    var u = String(net || '').trim().toUpperCase();
    return u === 'GND' || u === 'AGND' || u === 'DGND' || u === 'PGND' ||
      u === 'SGND' || u === 'GROUND' || u === 'VSS' || u === 'EARTH' ||
      /^GND[_-]/.test(u) || /[_-]GND$/.test(u);
  }

  /* Tipo provável pelo prefixo da referência (convenção IEEE 315/ANSI). */
  function partKind(name) {
    var m = String(name || '').toUpperCase().match(/^[A-Z]+/);
    var p = m ? m[0] : '';
    if (p === 'PU')
      return { kind: 'power', label: 'CI de alimentação (PU)', score: 70 };
    if (p === 'C' || p === 'PC' || p === 'EC' || p === 'TC')
      return { kind: 'capacitor', label: 'capacitor (filtro — suspeito clássico de curto)', score: 90 };
    if (p === 'D' || p === 'PD' || p === 'ZD' || p === 'TVS')
      return { kind: 'diode', label: 'diodo/TVS (pode entrar em curto)', score: 80 };
    if (p === 'Q' || p === 'PQ' || p === 'MOSFET' || p === 'FET')
      return { kind: 'mosfet', label: 'MOSFET (dreno-source em curto é comum)', score: 75 };
    if (p === 'U' || p === 'IC' || p === 'PU')
      return { kind: 'ic', label: 'CI (alimentação interna pode fechar curto)', score: 65 };
    if (p === 'L' || p === 'FB' || p === 'PL')
      return { kind: 'inductor', label: 'indutor/ferrite (raro fechar p/ GND)', score: 30 };
    if (p === 'R' || p === 'RN' || p === 'PR')
      return { kind: 'resistor', label: 'resistor', score: 40 };
    if (/^(J|CN|CON|P)$/.test(p))
      return { kind: 'connector', label: 'conector (olhar pino torto/sujeira)', score: 35 };
    return { kind: 'other', label: 'componente', score: 45 };
  }

  /* Valor de resistor em ohms a partir de "10k", "4R7", "0.01", "100"… */
  function resistorOhms(value) {
    var raw = String(value || '').trim();
    // mΩ minúsculo é miliohm (shunt) — não pode virar MΩ no toUpperCase
    var mm = raw.match(/^(\d+(?:[.,]\d+)?)\s*m[Ωω]$/);
    if (mm) return parseFloat(mm[1].replace(',', '.')) / 1000;
    var s = raw.toUpperCase().replace(',', '.').replace(/[Ωω]/g, '');
    // notação com letra no meio do número: 4R7, 0R01, 4K7, 1M5 (v25.31)
    var r = s.match(/^(\d+)([RKM])(\d+)$/);
    if (r) {
      var rv = parseFloat(r[1] + '.' + r[3]);
      return rv * (r[2] === 'K' ? 1000 : r[2] === 'M' ? 1000000 : 1);
    }
    var m = s.match(/^([\d.]+)\s*([KM])?/);
    if (!m) return null;
    var v = parseFloat(m[1]);
    if (isNaN(v)) return null;
    if (m[2] === 'K') v *= 1000;
    if (m[2] === 'M') v *= 1000000;
    return v;
  }

  /* Componentes entre `net` e o GND (ou outra rede), ranqueados.
   * Retorna [{part, name, value, kind, label, score, pinsNet:[], pinsGnd:[],
   *           reason}] do mais suspeito para o menos. */
  function shortSuspects(board, net, otherNet) {
    if (!board || !net) return [];
    var byPart = {};
    (board.pins || []).forEach(function (pin, i) {
      if (pin.part == null || pin.part < 0) return;
      var isA = pin.net === net;
      var isB = otherNet ? pin.net === otherNet : isGroundNet(pin.net);
      if (!isA && !isB) return;
      var e = byPart[pin.part] || (byPart[pin.part] = { a: [], b: [] });
      (isA ? e.a : e.b).push(i);
    });
    var out = [];
    Object.keys(byPart).forEach(function (k) {
      var e = byPart[k], part = board.parts[+k];
      if (!part || !e.a.length || !e.b.length) return;
      var info = partKind(part.name), score = info.score, reasons = [info.label];
      if (info.kind === 'resistor') {
        var ohms = resistorOhms(part.value);
        if (ohms != null && ohms <= 10) { score = 85; reasons.push('resistor de valor baixo (' + part.value + ') — mede quase um curto mesmo bom'); }
        else if (ohms != null && ohms >= 10000) { score = 15; reasons.push('resistor alto (' + part.value + ') — improvável ser o curto'); }
      }
      if (e.a.length > 1 && info.kind === 'ic') { score += 5; reasons.push(e.a.length + ' pinos nessa rede'); }
      if (part.side === 'bottom') reasons.push('lado de baixo');
      out.push({
        part: +k, name: part.name, value: part.value || '', side: part.side,
        kind: info.kind, label: info.label, score: score,
        pinsNet: e.a, pinsGnd: e.b, reason: reasons.join('; ')
      });
    });
    out.sort(function (x, y) { return y.score - x.score || x.name.localeCompare(y.name, undefined, { numeric: true }); });
    return out;
  }

  /* "3,3V" "3300mV" "19V" "0,4Ω" "12kΩ" "0.45 diodo" "OL" → {kind,value,raw}
   * kind: voltage (V) | resistance (Ω) | diode (V) | open. null se não entende. */
  function parseMeasured(input) {
    var s = String(input == null ? '' : input).trim();
    if (!s) return null;
    if (/^(ol|open|aberto|infinito|∞)$/i.test(s)) return { kind: 'open', value: Infinity, raw: s };
    // v25.31: MΩ (mega) × mΩ (mili) — a caixa importa; e milhar pt-BR
    var norm = s.replace(/M\s*[Ωω]/g, ' megΩ').replace(/m\s*[Ωω]/g, ' milΩ')
      .replace(/^(\s*-?\d{1,3}(?:\.\d{3})+),(\d+)/, function (a, b, c) {
        return b.replace(/\./g, '') + '.' + c;
      });
    var low = norm.toLowerCase().replace(',', '.').replace(/ω/g, 'Ω');
    // Âncora total (v25.34): "1e3", "lixo3", "3.3.3", "--3" não viram
    // medição plausível por acidente — melhor pedir p/ digitar de novo
    var m = low.match(/^(-?\d+(?:\.\d+)?)\s*(mv|v|kΩ|megΩ|milΩ|Ω|ohm|ohms|kohm|diodo|diode|k|m)?$/);
    if (!m || m[1] === '.' || m[1] === '-') return null;
    var v = parseFloat(m[1]), unit = m[2] || '';
    if (isNaN(v)) return null;
    if (unit === 'mv') return { kind: 'voltage', value: v / 1000, raw: s };
    if (unit === 'v') return { kind: 'voltage', value: v, raw: s };
    if (unit === 'diodo' || unit === 'diode') return { kind: 'diode', value: v, raw: s };
    if (unit) {
      if (unit === 'kΩ' || unit === 'kohm' || unit === 'k') v *= 1000;
      if (unit === 'megΩ' || unit === 'm') v *= 1000000;
      if (unit === 'milΩ') v /= 1000;
      return { kind: 'resistance', value: v, raw: s };
    }
    // sem unidade: número "pelado" é tensão (o uso mais comum na bancada)
    return { kind: 'voltage', value: v, raw: s };
  }

  function fmtMeasured(meas) {
    if (!meas) return '';
    if (meas.kind === 'open') return 'OL (aberto)';
    if (meas.kind === 'voltage') return trimNum(meas.value) + ' V';
    if (meas.kind === 'diode') return trimNum(meas.value) + ' V (diodo)';
    if (meas.value >= 1000000) return trimNum(meas.value / 1000000) + ' MΩ';
    if (meas.value >= 1000) return trimNum(meas.value / 1000) + ' kΩ';
    return trimNum(meas.value) + ' Ω';
  }
  function trimNum(v) {
    return String(Math.round(v * 1000) / 1000).replace('.', ',');
  }

  /* Avalia a medição. expectedVolts pode ser null (rede sem tensão conhecida).
   * Retorna {status, label} status: ok|low|high|missing|short|open|info */
  function assess(expectedVolts, meas) {
    if (!meas) return { status: 'info', label: 'sem medição' };
    if (meas.kind === 'open') return { status: 'open', label: 'aberto (OL) — sem continuidade p/ GND' };
    if ((meas.kind === 'resistance' || meas.kind === 'diode') && meas.value < 0)
      return { status: 'info', label: 'leitura negativa — pontas invertidas ou erro de digitação, não é curto' };
    if (meas.kind === 'resistance') {
      if (meas.value < 2) return { status: 'short', label: 'resistência quase zero p/ GND — curto provável' };
      if (meas.value < 20) return { status: 'low', label: 'resistência bem baixa p/ GND — suspeito, comparar com placa boa' };
      return { status: 'ok', label: 'resistência p/ GND sem sinal de curto' };
    }
    if (meas.kind === 'diode') {
      if (meas.value < 0.05) return { status: 'short', label: 'queda de diodo ~0 — curto provável' };
      if (meas.value > 0.9) return { status: 'high', label: 'queda alta p/ diodo — conferir ponta/sentido' };
      return { status: 'ok', label: 'queda de diodo plausível' };
    }
    // tensão
    if (expectedVolts == null || !(expectedVolts > 0))
      return { status: 'info', label: 'tensão registrada (sem esperado conhecido p/ comparar)' };
    var ratio = meas.value / expectedVolts;
    if (meas.value < 0.1 && expectedVolts >= 1)
      return { status: 'missing', label: 'sem tensão (esperado ~' + trimNum(expectedVolts) + ' V)' };
    if (ratio >= 0.9 && ratio <= 1.1)
      return { status: 'ok', label: 'dentro de ±10% do esperado (~' + trimNum(expectedVolts) + ' V)' };
    if (ratio < 0.9)
      return { status: 'low', label: 'abaixo do esperado (~' + trimNum(expectedVolts) + ' V) — fonte caindo ou carga em curto' };
    return { status: 'high', label: 'acima do esperado (~' + trimNum(expectedVolts) + ' V) — conferir regulador/feedback' };
  }

  /* ----- registro de medições (por placa, guardado pelo app) ----- */
  function measKey(kind, label) { return kind + ':' + label; }
  function upsertMeasurement(store, kind, label, input, expectedVolts, now) {
    var meas = parseMeasured(input);
    if (!meas || !label) return null;
    var entry = {
      kind: kind, label: String(label), raw: meas.raw,
      measKind: meas.kind, value: meas.value === Infinity ? null : meas.value,
      expected: expectedVolts == null ? null : expectedVolts,
      ts: now || Date.now()
    };
    entry.status = assess(expectedVolts, meas).status;
    store[measKey(kind, label)] = entry;
    return entry;
  }
  function listMeasurements(store) {
    return Object.keys(store || {}).map(function (k) { return store[k]; })
      .filter(function (e) { return e && e.label && e.measKind; })
      .sort(function (a, b) { return a.ts - b.ts; });
  }
  function removeMeasurement(store, kind, label) {
    var k = measKey(kind, label), had = !!store[k];
    delete store[k];
    return had;
  }
  function parseMeasurements(raw) {
    var out = {};
    if (!raw) return out;
    var data;
    try { data = typeof raw === 'string' ? JSON.parse(raw) : raw; }
    catch (e) { return out; }
    if (!data || typeof data !== 'object') return out;
    Object.keys(data).forEach(function (k) {
      var e = data[k];
      if (e && e.label && e.measKind && (e.kind === 'net' || e.kind === 'pin'))
        out[measKey(e.kind, e.label)] = e;
    });
    return out;
  }
  function entryMeasured(e) {
    return { kind: e.measKind, value: e.value == null ? Infinity : e.value, raw: e.raw };
  }
  function exportMeasurements(fileName, store, dateStr) {
    var items = listMeasurements(store);
    var lines = ['Medições de bancada — ' + (fileName || 'placa')];
    if (dateStr) lines.push('Exportado em ' + dateStr);
    lines.push(items.length + ' medição(ões)', '');
    items.forEach(function (e) {
      var a = assess(e.expected, entryMeasured(e));
      lines.push('[' + (e.kind === 'net' ? 'rede' : 'pino') + '] ' + e.label +
        ' = ' + fmtMeasured(entryMeasured(e)) + ' — ' + a.label);
    });
    return lines.join('\n');
  }

  /* ----- caminho entre duas redes (BFS rede→componente→rede) ----- */
  function netPath(board, fromNet, toNet, maxDepth) {
    if (!board || !fromNet || !toNet) return null;
    if (fromNet === toNet) return [{ net: fromNet }];
    maxDepth = maxDepth || 6;
    var partNets = {}; // partIdx -> {net:true}
    (board.pins || []).forEach(function (pin) {
      if (pin.part == null || pin.part < 0 || !pin.net) return;
      (partNets[pin.part] = partNets[pin.part] || {})[pin.net] = true;
    });
    var netParts = {};
    Object.keys(partNets).forEach(function (pi) {
      Object.keys(partNets[pi]).forEach(function (net) {
        (netParts[net] = netParts[net] || []).push(+pi);
      });
    });
    var prev = {}; prev[fromNet] = null;
    var queue = [fromNet], depth = {}; depth[fromNet] = 0;
    while (queue.length) {
      var net = queue.shift();
      if (depth[net] >= maxDepth) continue;
      var parts = netParts[net] || [];
      for (var i = 0; i < parts.length; i++) {
        var nets = Object.keys(partNets[parts[i]]);
        for (var j = 0; j < nets.length; j++) {
          var next = nets[j];
          if (next in prev) continue;
          prev[next] = { from: net, part: parts[i] };
          if (next === toNet) {
            var steps = [], cur = toNet;
            while (cur) {
              steps.unshift({ net: cur, via: prev[cur] ? prev[cur].part : null });
              cur = prev[cur] ? prev[cur].from : null;
            }
            return steps;
          }
          depth[next] = depth[net] + 1;
          queue.push(next);
        }
      }
    }
    return null;
  }

  return {
    isGroundNet: isGroundNet, partKind: partKind, resistorOhms: resistorOhms,
    shortSuspects: shortSuspects, parseMeasured: parseMeasured,
    fmtMeasured: fmtMeasured, assess: assess,
    upsertMeasurement: upsertMeasurement, listMeasurements: listMeasurements,
    removeMeasurement: removeMeasurement, parseMeasurements: parseMeasurements,
    entryMeasured: entryMeasured, exportMeasurements: exportMeasurements,
    netPath: netPath
  };
});
