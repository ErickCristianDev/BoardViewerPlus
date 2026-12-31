/* BoardViewer Plus — Modo Sonda (código original, v25.11)
 * Pedido do Erick: atualizações maiores p/ uso diário de bancada.
 * Lógica pura, sem DOM: roda no navegador (window.BoardProbe) e no
 * Node (testes). Três frentes relacionadas:
 *
 *  1) PAPEL DE CADA PINO — sem datasheet, o nome da rede diz quase
 *     tudo: entrada (VIN/B+), saída/rail, GND, EN, PGOOD, FB, SW/
 *     PHASE, BOOT, gate alto/baixo, sense de corrente (CS/ISEN),
 *     clock, dados, reset, NC. Cada papel vem com o que medir
 *     (volts, diodo, continuidade, osciloscópio), o esperado e a
 *     dica de bancada. P/ um CI regulador, o mapa ainda aponta o
 *     que FALTA no arquivo (sem GND? sem FB? sem EN?) — ou o
 *     arquivo é pobre ou a peça não é regulador.
 *  2) MELHOR PONTO DE SONDA de uma rede — test point primeiro,
 *     depois pad de capacitor/resistor (grande, fácil de encostar
 *     a ponta), conector, e só então pino de CI. Com lado da placa
 *     e motivo, p/ não medir no pino errado do outro lado.
 *  3) FILA GUIADA DE MEDIÇÃO — monte a fila (pinos do componente
 *     na ordem certa de conferir, rails principais, ou pontos de
 *     uma rede), meça um por um marcando OK / falha / pular com o
 *     valor lido, acompanhe o progresso e exporte o roteiro em
 *     TXT. A fila fica salva por placa no navegador.
 *
 * Tudo é INFERÊNCIA pelo nome da rede/referência, como no resto do
 * app: guia de bancada, não é o esquema nem o datasheet. Tensão
 * sem número no nome não ganha número inventado (js/volts.js). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./volts.js'), require('./signals.js'));
  else root.BoardProbe = factory(root.BoardVolts, root.BoardSignals);
})(typeof self !== 'undefined' ? self : this, function (Volts, Signals) {
  'use strict';

  function upper(s) { return String(s || '').trim().toUpperCase(); }
  function compact(u) { return u.replace(/[^A-Z0-9]/g, ''); }
  function tokens(u) {
    return u.split(/[^A-Z0-9]+/).filter(function (t) { return t; });
  }
  function hasToken(toks, list) {
    return toks.some(function (t) { return list.indexOf(t) !== -1; });
  }

  /* Papéis de pino. order = ordem de conferir na bancada (referência
   * e entrada primeiro, sinal fino por último). measure = como medir:
   * volts | diodo | continuidade | osciloscopio | frequencia. */
  var ROLES = {
    gnd:        { label: 'GND (referência)', order: 10, measure: 'continuidade',
      tip: 'Ponta preta aqui. Confira continuidade até um GND conhecido (carcaça do conector, blindagem) antes de confiar nas outras medições.' },
    entrada:    { label: 'Entrada de energia', order: 20, measure: 'volts',
      tip: 'Sem entrada não há saída: meça aqui primeiro. Se falta, volte p/ conector, fusível e MOSFET de entrada.' },
    vcc:        { label: 'Alimentação do CI (VCC/VDD)', order: 25, measure: 'volts',
      tip: 'CI sem VCC não faz nada. Confira o capacitor de desacoplamento do lado: VCC com ripple/queda = capacitor seco ou trilha fina.' },
    enable:     { label: 'Enable (liga/desliga)', order: 30, measure: 'volts',
      tip: 'Entrada presente + EN ausente = CI bom, mas desligado. Siga quem gera o EN (EC/PCH/PGOOD anterior).' },
    gate_alto:  { label: 'Gate alto (UGATE/HDRV)', order: 40, measure: 'osciloscopio',
      tip: 'Referenciado ao PHASE, não ao GND: medir p/ GND engana e pode fechar curto. Osciloscópio com referência no PHASE.' },
    gate_baixo: { label: 'Gate baixo (LGATE/LDRV)', order: 41, measure: 'osciloscopio',
      tip: 'Pulso p/ GND. Multímetro em DC mostra média — só osciloscópio confirma chaveamento.' },
    phase:      { label: 'Nó de chaveamento (SW/PHASE/LX)', order: 42, measure: 'osciloscopio',
      tip: 'Onda quadrada entre GND e a entrada. Parado em 0 V ou na entrada = conversor não chaveia ou MOSFET em curto.' },
    boot:       { label: 'Bootstrap (BOOT)', order: 43, measure: 'volts',
      tip: 'BOOT ≈ saída + ~5 V pulsando. Baixo/parado = capacitor ou diodo de bootstrap.' },
    saida:      { label: 'Saída / rail gerado', order: 50, measure: 'volts',
      tip: 'Compare com o esperado do nome da rede. Saída baixa com entrada e EN ok = curto/carga na saída ou CI limitando corrente.' },
    feedback:   { label: 'Feedback (FB)', order: 55, measure: 'volts',
      tip: '≈0,6–0,8 V típico com a saída no alvo. FB fora disso aponta o divisor resistivo antes de condenar o CI.' },
    sense:      { label: 'Sense de corrente (CS/ISEN)', order: 56, measure: 'volts',
      tip: 'Tensão pequena sobre o shunt/sense. Alta demais = sobrecorrente ou shunt alterado; confira o resistor de sense.' },
    pgood:      { label: 'Power-good (PGOOD/PWROK)', order: 60, measure: 'volts',
      tip: 'Saída ok + PGOOD baixo = pull-up aberto ou CI segurando. A próxima etapa só parte com PGOOD alto.' },
    reset:      { label: 'Reset', order: 65, measure: 'volts',
      tip: 'Preso em 0 V = placa ainda em reset: volte uma etapa (tensões/PGOOD).' },
    clock:      { label: 'Clock', order: 70, measure: 'frequencia',
      tip: 'Multímetro em DC não confirma clock: modo frequência ou osciloscópio, ponta curta.' },
    dados:      { label: 'Dados / barramento', order: 75, measure: 'volts',
      tip: 'Em repouso, linha open-drain fica no pull-up (≈3,3 V). Presa em 0 V = dispositivo travado ou curto na linha.' },
    protecao:   { label: 'Proteção / alerta', order: 35, measure: 'volts',
      tip: 'Ativo já na partida fria é defeito (sensor/divisor), não temperatura de verdade.' },
    nc:         { label: 'Não conectado (NC)', order: 95, measure: 'continuidade',
      tip: 'NC de verdade não liga em nada. Se tem continuidade p/ algum rail, o arquivo ou a peça está trocado.' },
    sinal:      { label: 'Sinal', order: 80, measure: 'volts',
      tip: 'Siga a cadeia: quem gera, quem recebe, e o nível esperado do sinal.' },
    desconhecido: { label: 'Sem papel inferido', order: 90, measure: 'volts',
      tip: 'Nome da rede não diz o papel: confira no esquema/datasheet antes de concluir.' }
  };

  /* Papel de UM pino pelo nome da rede (+ referência da peça p/
   * contexto). Retorna { role, label, order, measure, expected,
   * volts, tip } — volts só quando o nome da rede diz o número. */
  function pinRole(net, partName) {
    var u = upper(net), c = compact(u), toks = tokens(u);
    var v = Volts ? Volts.netVoltage(net) : null;
    var role = null, expected = '';

    if (!u || /^(NC|N\/C|DNC|NO_?CONNECT)/.test(u) || hasToken(toks, ['NC']))
      role = 'nc';
    else if (v && v.kind === 'gnd') role = 'gnd';
    else if (/(UGATE|HDRV|DRVH|GH$|HIGHGATE)/.test(c) ||
             (hasToken(toks, ['GATE', 'DRV']) && hasToken(toks, ['H', 'HI', 'HIGH', 'U'])))
      role = 'gate_alto';
    else if (/(LGATE|LDRV|DRVL|GL$|LOWGATE)/.test(c) ||
             (hasToken(toks, ['GATE', 'DRV']) && hasToken(toks, ['L', 'LO', 'LOW'])))
      role = 'gate_baixo';
    else if (hasToken(toks, ['BOOT', 'BST']) || /(BOOT|BST)\d*$/.test(c))
      role = 'boot';
    else if (hasToken(toks, ['PHASE', 'LX', 'SW', 'SWNODE']) || /(PHASE|LX|SW)\d*$/.test(c))
      role = 'phase';
    else if (hasToken(toks, ['FB', 'FEEDBACK']) || /FEEDBACK/.test(c))
      role = 'feedback';
    else if (hasToken(toks, ['CS', 'ISEN', 'ISENSE', 'SENSE', 'ILIM']) ||
             /(CSN|CSP|ISEN)\d*$/.test(c) || /^CS\d+$/.test(c))
      role = 'sense';
    else if (v && v.kind === 'entrada') role = 'entrada';
    else if (v && (v.kind === 'sistema')) role = 'entrada';
    else {
      var sig = Signals ? Signals.classifySignal(net) : null;
      if (sig) {
        if (sig.kind === 'enable' || sig.kind === 'sus') role = 'enable';
        else if (sig.kind === 'pgood') role = 'pgood';
        else if (sig.kind === 'reset') role = 'reset';
        else if (sig.kind === 'clock') role = 'clock';
        else if (sig.kind === 'pwm') role = 'gate_baixo';
        else if (sig.kind === 'phase') role = 'phase';
        else if (sig.kind === 'feedback') role = 'feedback';
        else if (sig.kind === 'protecao') role = 'protecao';
        else if (sig.kind === 'bus' || sig.kind === 'bios') role = 'dados';
        else role = 'sinal';
        expected = sig.expected;
      } else if (v && v.kind === 'rail') {
        /* VCC/VDD de CI × rail de saída: nome curto de alimentação
         * do próprio chip (VCC, VDD, AVDD, PVCC…) é VCC; rail com
         * tensão no nome (+3V3, 5VALW) é saída gerada. */
        role = (v.volts == null && /^(A|D|P)?V(CC|DD)/.test(u)) ? 'vcc' : 'saida';
      } else if (/^(A|D|P)?V(CC|DD|IN|BAT|SYS|REG)/.test(u) ||
                 hasToken(toks, ['VCC', 'VDD', 'VIN', 'VBAT']))
        role = /VIN|VBAT/.test(c) ? 'entrada' : 'vcc';
      else if (hasToken(toks, ['OUT', 'VOUT', 'OUTPUT']) || /VOUT/.test(c))
        role = 'saida';
      else if (hasToken(toks, ['CLK', 'CLOCK', 'XTAL', 'OSC']) || /CLK/.test(c))
        role = 'clock';
      else if (/(SDA|SCL|TX|RX|MOSI|MISO|DATA|DQ|D[0-7]$)/.test(c) &&
               hasToken(toks, ['SDA', 'SCL', 'TX', 'RX', 'MOSI', 'MISO', 'DATA']))
        role = 'dados';
      else role = 'desconhecido';
    }

    var info = ROLES[role];
    if (!expected) {
      if (role === 'gnd') expected = '0 V (referência)';
      else if (role === 'nc') expected = 'sem ligação';
      else if (v && v.label) expected = v.label;
      else if (role === 'feedback') expected = '≈0,6–0,8 V (feedback)';
      else if (role === 'boot') expected = '≈ saída + ~5 V pulsando';
      else if (role === 'phase') expected = 'onda quadrada GND ↔ entrada';
      else if (role === 'gate_alto' || role === 'gate_baixo')
        expected = 'pulsos de gate (osciloscópio)';
      else if (role === 'clock') expected = 'oscilação (frequência/osciloscópio)';
      else if (role === 'sense') expected = 'tensão pequena do shunt (mV–centenas de mV)';
      else expected = 'conferir esquema/modelo';
    }
    return {
      role: role, label: info.label, order: info.order,
      measure: info.measure, expected: expected,
      volts: v ? v.volts : null, tip: info.tip,
      net: String(net || ''), part: String(partName || '')
    };
  }

  function partPins(board, partIdx) {
    var out = [];
    (board.pins || []).forEach(function (pin, i) {
      if (pin.part === partIdx) out.push(i);
    });
    return out;
  }

  /* Mapa de pinos de um componente: cada pino com papel, esperado
   * e como medir, ordenado p/ conferir (GND/entrada primeiro) ou
   * na ordem física dos pinos (opts.physical). Inclui o resumo de
   * papéis e, p/ CI que parece regulador, o que falta no arquivo. */
  function partPinMap(board, partIdx, opts) {
    opts = opts || {};
    var part = (board.parts || [])[partIdx];
    if (!part) return null;
    var rows = partPins(board, partIdx).map(function (pinIdx) {
      var pin = board.pins[pinIdx];
      var r = pinRole(pin.net, part.name);
      return {
        pin: pinIdx, pinName: String(pin.name == null ? '' : pin.name),
        net: String(pin.net || ''), side: pin.side || part.side || '',
        role: r.role, roleLabel: r.label, order: r.order,
        measure: r.measure, expected: r.expected, volts: r.volts,
        tip: r.tip
      };
    });
    var byRole = {};
    rows.forEach(function (r) { byRole[r.role] = (byRole[r.role] || 0) + 1; });
    var missing = [];
    var looksRegulator = !!(byRole.phase || byRole.feedback ||
      byRole.gate_alto || byRole.gate_baixo || byRole.boot);
    var isIc = /^[A-Z]*U/.test(upper(part.name)) || rows.length >= 5;
    if (isIc && rows.length >= 3) {
      if (!byRole.gnd) missing.push('nenhum pino GND no arquivo — confira se o boardview está completo');
      if (!byRole.entrada && !byRole.vcc && !byRole.saida)
        missing.push('nenhuma alimentação (VIN/VCC/rail) identificada');
    }
    if (looksRegulator) {
      if (!byRole.enable) missing.push('sem pino EN identificado (pode ser always-on ou o nome da rede não diz)');
      if (!byRole.feedback) missing.push('sem FB identificado (regulador fixo ou nome de rede diferente)');
      if (!byRole.pgood) missing.push('sem PGOOD identificado (nem todo regulador tem)');
    }
    var sorted = rows.slice();
    if (!opts.physical)
      sorted.sort(function (a, b) {
        return a.order - b.order ||
          (parseInt(a.pinName, 10) || 0) - (parseInt(b.pinName, 10) || 0);
      });
    return {
      part: partIdx, name: part.name, value: part.value || '',
      side: part.side || '', rows: sorted, byRole: byRole,
      looksRegulator: looksRegulator, missing: missing,
      summary: Object.keys(byRole).sort(function (a, b) {
        return ROLES[a].order - ROLES[b].order;
      }).map(function (k) {
        return ROLES[k].label.split(' (')[0] + ' ×' + byRole[k];
      }).join(' · ')
    };
  }

  /* ---- melhor ponto de sonda de uma rede ---- */
  function partKindScore(name) {
    var u = upper(name);
    if (/^(TP|TEST)/.test(u)) return 0;
    if (/^P?C/.test(u)) return 1;          // capacitor: pad grande
    if (/^P?R/.test(u)) return 2;          // resistor
    if (/^(J|CN|CON|P\d)/.test(u)) return 3; // conector
    if (/^(L|PL|FB)/.test(u)) return 4;    // indutor/ferrite
    if (/^(D|PD|Q|PQ)/.test(u)) return 5;  // diodo/MOSFET
    if (/^[A-Z]*U/.test(u)) return 8;      // CI: último recurso
    return 6;
  }

  /* Pontos de uma rede ordenados do melhor p/ encostar a ponta ao
   * pior. Test points (nails) vêm primeiro. opts.side prefere o
   * lado visível; opts.limit corta a lista. */
  function probePoints(board, net, opts) {
    opts = opts || {};
    var out = [];
    (board.nails || []).forEach(function (nail, i) {
      if (nail.net !== net) return;
      out.push({
        kind: 'testpoint', nail: i, part: -1, pin: -1,
        label: 'TP' + (nail.probe != null && nail.probe !== '' ? nail.probe : i + 1),
        net: net, side: nail.side || '', x: nail.x, y: nail.y,
        score: 0, reason: 'test point (feito p/ medir)'
      });
    });
    (board.pins || []).forEach(function (pin, i) {
      if (pin.net !== net) return;
      var part = (board.parts || [])[pin.part] || {};
      var name = part.name || '?';
      var score = 10 + partKindScore(name) * 10;
      var reason = 'pino de ' + name;
      if (partKindScore(name) <= 2) reason = 'pad de ' + name + ' (grande, fácil de sondar)';
      else if (partKindScore(name) === 3) reason = 'contato de conector ' + name;
      else if (partKindScore(name) === 8) reason = 'pino de CI ' + name + ' (último recurso: passo fino)';
      if (pin.radius) score -= Math.min(5, pin.radius);
      out.push({
        kind: 'pin', nail: -1, part: pin.part, pin: i,
        label: name + '.' + (pin.name == null ? '?' : pin.name),
        net: net, side: pin.side || part.side || '',
        x: pin.x, y: pin.y, score: score, reason: reason
      });
    });
    out.sort(function (a, b) {
      var sa = a.score + (opts.side && a.side && a.side !== opts.side ? 100 : 0);
      var sb = b.score + (opts.side && b.side && b.side !== opts.side ? 100 : 0);
      return sa - sb;
    });
    return opts.limit ? out.slice(0, opts.limit) : out;
  }
  function bestProbePoint(board, net, opts) {
    var pts = probePoints(board, net, opts);
    return pts.length ? pts[0] : null;
  }

  /* ---- fila guiada de medição ---- */
  var STATUS = { pendente: 'pendente', ok: 'ok', falha: 'falha', pulado: 'pulado' };

  function queueItem(id, label, net, roleInfo, extra) {
    var it = {
      id: id, label: label, net: net || '',
      role: roleInfo ? roleInfo.role : 'desconhecido',
      roleLabel: roleInfo ? roleInfo.label : '',
      expected: roleInfo ? roleInfo.expected : '',
      measure: roleInfo ? roleInfo.measure : 'volts',
      tip: roleInfo ? roleInfo.tip : '',
      part: -1, pin: -1, status: 'pendente', measured: ''
    };
    if (extra) for (var k in extra) it[k] = extra[k];
    return it;
  }

  /* Fila dos pinos de um componente, na ordem de conferir
   * (GND → entrada → EN → gates/SW → saída → FB → PGOOD…). */
  function queueFromPart(board, partIdx) {
    var map = partPinMap(board, partIdx);
    if (!map) return [];
    return map.rows.filter(function (r) { return r.role !== 'nc'; })
      .map(function (r) {
        return queueItem('pin:' + map.name + '.' + r.pinName,
          map.name + ' pino ' + r.pinName + ' (' + r.net + ')', r.net,
          { role: r.role, label: r.roleLabel, expected: r.expected,
            measure: r.measure, tip: r.tip },
          { part: partIdx, pin: r.pin });
      });
  }

  /* Fila de rails/redes (ex.: alimentações principais), cada um
   * com o melhor ponto de sonda já indicado. */
  function queueFromNets(board, nets, opts) {
    opts = opts || {};
    return (nets || []).map(function (net) {
      var name = typeof net === 'string' ? net : net.name;
      var bp = bestProbePoint(board, name, { side: opts.side });
      return queueItem('net:' + name,
        name + (bp ? ' — medir em ' + bp.label : ''), name,
        pinRole(name, ''),
        { part: bp ? bp.part : -1, pin: bp ? bp.pin : -1,
          probeLabel: bp ? bp.label : '', probeReason: bp ? bp.reason : '' });
    });
  }

  /* Fila dos melhores pontos de UMA rede (p/ confirmar continuidade
   * do rail inteiro, ponta em cada trecho). */
  function queueFromNetPoints(board, net, opts) {
    opts = opts || {};
    return probePoints(board, net, { side: opts.side, limit: opts.limit || 8 })
      .map(function (p) {
        return queueItem('pt:' + p.label + ':' + net,
          p.label + ' (' + net + ')', net, pinRole(net, ''),
          { part: p.part, pin: p.pin, probeLabel: p.label,
            probeReason: p.reason });
      });
  }

  function sanitizeQueue(raw) {
    var arr = raw;
    if (typeof raw === 'string') {
      try { arr = JSON.parse(raw); } catch (e) { return []; }
    }
    if (!Array.isArray(arr)) return [];
    return arr.filter(function (it) {
      return it && typeof it.id === 'string' && typeof it.label === 'string';
    }).map(function (it) {
      return {
        id: it.id, label: it.label, net: String(it.net || ''),
        role: ROLES[it.role] ? it.role : 'desconhecido',
        roleLabel: String(it.roleLabel || ''),
        expected: String(it.expected || ''),
        measure: String(it.measure || 'volts'),
        tip: String(it.tip || ''),
        part: typeof it.part === 'number' ? it.part : -1,
        pin: typeof it.pin === 'number' ? it.pin : -1,
        probeLabel: String(it.probeLabel || ''),
        probeReason: String(it.probeReason || ''),
        status: STATUS[it.status] ? it.status : 'pendente',
        measured: String(it.measured || '')
      };
    });
  }

  /* Marca um item (ok/falha/pulado/pendente) com o valor lido.
   * Retorna o item ou null. Não avança sozinho: quem chama decide
   * p/ onde ir (nextPending). */
  function markQueue(queue, id, status, measured) {
    for (var i = 0; i < (queue || []).length; i++) {
      if (queue[i].id === id) {
        queue[i].status = STATUS[status] ? status : 'pendente';
        if (measured != null) queue[i].measured = String(measured);
        return queue[i];
      }
    }
    return null;
  }
  function queueProgress(queue) {
    var q = queue || [], done = 0, ok = 0, fail = 0, skipped = 0;
    q.forEach(function (it) {
      if (it.status === 'ok') { done++; ok++; }
      else if (it.status === 'falha') { done++; fail++; }
      else if (it.status === 'pulado') { done++; skipped++; }
    });
    return {
      total: q.length, done: done, ok: ok, fail: fail,
      skipped: skipped, pending: q.length - done,
      percent: q.length ? Math.round(done * 100 / q.length) : 0
    };
  }
  /* Próximo pendente a partir de um índice (volta ao início). */
  function nextPending(queue, fromIdx) {
    var q = queue || [];
    for (var k = 0; k < q.length; k++) {
      var i = ((fromIdx || 0) + k) % q.length;
      if (q[i].status === 'pendente') return i;
    }
    return -1;
  }
  function firstFailure(queue) {
    var q = queue || [];
    for (var i = 0; i < q.length; i++)
      if (q[i].status === 'falha') return i;
    return -1;
  }

  var MEASURE_LABEL = {
    volts: 'volts DC', diodo: 'modo diodo', continuidade: 'continuidade',
    osciloscopio: 'osciloscópio', frequencia: 'frequência/osciloscópio'
  };
  function exportQueue(fileName, queue, dateStr) {
    var prog = queueProgress(queue);
    var lines = ['Modo Sonda — fila de medição guiada — ' +
      (fileName || 'placa')];
    if (dateStr) lines.push('Exportado em ' + dateStr);
    lines.push(prog.done + '/' + prog.total + ' conferidos (' +
      prog.percent + '%) · ' + prog.ok + ' ok · ' + prog.fail +
      ' falha(s) · ' + prog.skipped + ' pulado(s)', '');
    (queue || []).forEach(function (it, i) {
      var mark = it.status === 'ok' ? '[✓]' : it.status === 'falha' ? '[✕]'
        : it.status === 'pulado' ? '[–]' : '[ ]';
      lines.push(mark + ' ' + (i + 1) + '. ' + it.label);
      lines.push('    papel: ' + (it.roleLabel || it.role) +
        ' · medir: ' + (MEASURE_LABEL[it.measure] || it.measure) +
        ' · esperado: ' + (it.expected || '—') +
        (it.measured ? ' · lido: ' + it.measured : ''));
      if (it.probeReason) lines.push('    ponto: ' + it.probeReason);
    });
    var f = firstFailure(queue);
    if (f >= 0)
      lines.push('', 'Primeira falha: ' + queue[f].label +
        ' — comece o diagnóstico por ela (o resto pode ser consequência).');
    lines.push('', 'Papéis/esperados inferidos pelo nome da rede ' +
      '(guia de bancada, não é o esquema/datasheet).');
    return lines.join('\n');
  }

  /* Leitura em modo diodo rail→GND (placa desligada): faixas
   * típicas de bancada, rotuladas como típicas — cada placa tem a
   * sua; compare com placa boa quando tiver. */
  function assessDiode(value) {
    if (value == null || !isFinite(value))
      return { status: 'ol', label: 'OL/aberto — sem caminho p/ GND (confira a ponta e o ponto)' };
    if (value < 0.05)
      return { status: 'curto', label: 'curto provável p/ GND (<0,05 V em modo diodo)' };
    if (value < 0.15)
      return { status: 'baixo', label: 'queda muito baixa — suspeito, compare com placa boa' };
    if (value <= 0.9)
      return { status: 'tipico', label: 'queda típica de junção/carga (0,15–0,9 V)' };
    return { status: 'alto', label: 'queda alta — pouca carga nesse rail ou ponto errado' };
  }

  return {
    ROLES: ROLES, pinRole: pinRole, partPinMap: partPinMap,
    probePoints: probePoints, bestProbePoint: bestProbePoint,
    queueFromPart: queueFromPart, queueFromNets: queueFromNets,
    queueFromNetPoints: queueFromNetPoints,
    sanitizeQueue: sanitizeQueue, markQueue: markQueue,
    queueProgress: queueProgress, nextPending: nextPending,
    firstFailure: firstFailure, exportQueue: exportQueue,
    assessDiode: assessDiode, MEASURE_LABEL: MEASURE_LABEL
  };
});
