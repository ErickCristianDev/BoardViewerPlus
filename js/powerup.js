/* BoardViewer Plus — energização segura / fonte de bancada (v25.28)
 * Lógica pura, sem DOM: roda no navegador (window.BoardPowerup) e no Node.
 * Depois do caça-curto vem a pergunta que decide o serviço: "liguei na
 * fonte de bancada — esse consumo é normal ou a placa está travada/
 * em curto?". Este módulo junta:
 *  1) PERFIL da placa (notebook 19 V, USB-C 20 V, celular 5 V…) com a
 *     faixa de consumo TÍPICA por estado (standby, apertou o power,
 *     POST, vídeo/boot, carregando bateria);
 *  2) INTERPRETAÇÃO da leitura: zero, baixo travado, dentro da faixa,
 *     alto, batendo no limite (curto provável) e ciclando (liga/desliga
 *     em loop = proteção atuando), com o próximo passo de cada caso;
 *  3) LIMITE seguro p/ ajustar na fonte antes de energizar (pelo
 *     estado e, se informado, pelo fusível da entrada);
 *  4) VARREDURA da placa aberta: redes de entrada (DCIN/VIN/B+…),
 *     fusíveis e shunt de entrada, clicáveis na placa;
 *  5) REGISTRO da sessão de energização por placa (estado, V, A,
 *     comportamento, nota) + checklist antes de ligar + relatório TXT.
 * Honestidade: faixa de consumo é referência de bancada, não tabela do
 * fabricante — varia por modelo, CPU/GPU, bateria e periféricos. Quem
 * manda é o comportamento (sobe e estabiliza × trava × cicla) somado
 * às tensões medidas; consumo sozinho não condena peça. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardPowerup = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function upper(s) { return String(s == null ? '' : s).trim().toUpperCase(); }
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v == null ? '' : v).trim().replace(',', '.');
    if (!s) return null;
    var n = parseFloat(s);
    return isFinite(n) ? n : null;
  }

  /* Estados da energização, na ordem em que a placa passa por eles. */
  var STAGES = [
    { id: 'standby', label: 'Standby (fonte plugada, sem apertar power)',
      hint: 'Só EC/charger e rails ALW vivos. Consumo alto aqui = curto ou fuga na entrada/primárias.' },
    { id: 'power', label: 'Apertou o power (primeiros segundos)',
      hint: 'Sequência de partida subindo: primárias → SUSP → CPU. Consumo sobe em degraus.' },
    { id: 'post', label: 'POST (sem vídeo ainda / testando memória)',
      hint: 'CPU e PCH trabalhando, memória treinando. Travado num valor baixo e fixo = sequência parou.' },
    { id: 'boot', label: 'Vídeo / boot do sistema',
      hint: 'Tela acesa, disco/SSD e ventilador. Consumo varia com a carga.' },
    { id: 'carga', label: 'Carregando a bateria (junto ou sozinho)',
      hint: 'O charger soma a corrente de carga ao consumo da placa — não confunda com curto.' }
  ];
  var STAGE_BY_ID = {};
  STAGES.forEach(function (s) { STAGE_BY_ID[s.id] = s; });

  /* Perfis: tensão nominal da fonte e faixa típica (A) por estado.
   * Faixas largas de propósito: são referência, não especificação. */
  var PROFILES = {
    'notebook-19v': { label: 'Notebook 19 V (fonte comum)', volts: 19,
      ranges: { standby: [0.005, 0.06], power: [0.15, 1.2], post: [0.4, 1.8],
                boot: [0.8, 3.2], carga: [0.5, 2.5] } },
    'notebook-usbc': { label: 'Notebook USB-C 20 V (PD)', volts: 20,
      ranges: { standby: [0.005, 0.06], power: [0.15, 1.2], post: [0.4, 1.8],
                boot: [0.8, 3.2], carga: [0.5, 2.5] } },
    'notebook-gamer': { label: 'Notebook gamer / workstation 19–20 V', volts: 19.5,
      ranges: { standby: [0.01, 0.09], power: [0.3, 2.0], post: [0.8, 3.0],
                boot: [1.5, 6.0], carga: [0.8, 3.5] } },
    'celular-5v': { label: 'Celular / tablet 5 V (USB)', volts: 5,
      ranges: { standby: [0.0, 0.05], power: [0.08, 0.6], post: [0.2, 1.0],
                boot: [0.3, 1.8], carga: [0.3, 2.0] } },
    'generica-12v': { label: 'Placa genérica 12 V (mini-PC, monitor, roteador…)', volts: 12,
      ranges: { standby: [0.005, 0.15], power: [0.1, 1.0], post: [0.2, 1.5],
                boot: [0.4, 3.0], carga: [0.2, 1.5] } }
  };

  var BEHAVIORS = {
    estavel: 'Estável (segura o valor)',
    subindo: 'Subindo em degraus',
    ciclando: 'Ciclando (liga e desliga em loop)',
    pulso: 'Pulso e cai p/ zero',
    limite: 'Batendo no limite da fonte (CC)'
  };

  function profile(id) { return PROFILES[id] || PROFILES['notebook-19v']; }
  function rangeFor(profileId, stageId) {
    var p = profile(profileId);
    return p.ranges[stageId] || p.ranges.standby;
  }

  /* "350mA" "0,85" "1.2A" "850 ma" → amperes (número) ou null. */
  function parseAmps(raw) {
    if (typeof raw === 'number') return isFinite(raw) && raw >= 0 ? raw : null;
    var s = String(raw == null ? '' : raw).trim().toLowerCase()
      .replace(/^(\d{1,3}(?:\.\d{3})+),(\d+)(.*)$/, function (a, b, c, d) {
        return b.replace(/\./g, '') + '.' + c + d;
      }).replace(',', '.');
    if (!s || s.charAt(0) === '-') return null; // v25.31: sinal não some
    var m = s.match(/([\d.]+)\s*(µa|ua|na|ma|a)?/);
    if (!m) return null;
    var v = parseFloat(m[1]);
    if (!isFinite(v) || v < 0) return null;
    if (m[2] === 'ma') v = v / 1000;
    else if (m[2] === 'µa' || m[2] === 'ua') v = v / 1e6;
    else if (m[2] === 'na') v = v / 1e9;
    return v;
  }
  function fmtAmps(a) {
    if (a == null || !isFinite(a)) return '—';
    if (a < 1) return Math.round(a * 1000) + ' mA';
    return (Math.round(a * 100) / 100).toString().replace('.', ',') + ' A';
  }
  function fmtRange(r) { return fmtAmps(r[0]) + ' – ' + fmtAmps(r[1]); }

  /* Interpreta a leitura. Devolve status + título + explicação + próximos
   * passos. behavior: chave de BEHAVIORS (opcional). */
  function interpret(profileId, stageId, amps, behavior) {
    var r = rangeFor(profileId, stageId);
    var stage = STAGE_BY_ID[stageId] || STAGES[0];
    if (amps == null || !isFinite(amps))
      return { status: 'sem-leitura', title: 'Sem leitura ainda',
        detail: 'Digite o consumo que a fonte mostrou neste estado (' +
          stage.label + '). Faixa típica: ' + fmtRange(r) + '.',
        next: [] };
    if (behavior === 'limite')
      return { status: 'curto', title: 'Batendo no limite da fonte — curto provável',
        detail: 'A fonte entrou em corrente constante (CC) e a tensão caiu: ' +
          'alguma carga está pedindo mais do que o limite. Não suba o limite ' +
          'p/ "forçar" — é assim que trilha e CI queimam.',
        next: ['Desligue e volte ao teste de diodo nos rails (janela Bancada).',
          'Com limite baixo e tensão reduzida, injete no rail suspeito e procure o ponto quente (janela Térmica, F8).',
          'Confira MOSFETs de entrada e capacitores cerâmicos do rail em curto.'] };
    if (behavior === 'ciclando')
      return { status: 'ciclando', title: 'Ciclando — alguma proteção está atuando',
        detail: 'A placa tenta partir, algo derruba a alimentação (curto parcial, ' +
          'rail que não sobe, PGOOD que não vem) e o EC/charger desliga e tenta de novo.',
        next: ['Meça qual rail cai no momento do desligamento (primárias primeiro).',
          'Teste de diodo nos rails secundários: um em curto derruba a sequência.',
          'Confira EN/PGOOD do PWM primário e sinais SUSP# do EC.'] };
    if (behavior === 'pulso' || amps === 0)
      return { status: 'zero', title: amps === 0
          ? 'Consumo zero — a energia nem entra'
          : 'Pulso e cai p/ zero — partida abortada',
        detail: stageId === 'standby'
          ? 'Nem o standby consome: circuito de entrada aberto ou charger/EC sem alimentação.'
          : 'A placa tenta e desiste na hora: proteção, rail em curto ou sinal de partida ausente.',
        next: ['Confira tensão no jack/conector e depois do fusível de entrada.',
          'MOSFETs de entrada (gate do charger) e resistor shunt de entrada.',
          'ACDET/ACOK do charger e alimentação do EC (3,3 V ALW).',
          'Botão power chega ao EC? LID# (tampa) e RTC/cristal de 32 kHz.'] };
    if (amps < r[0])
      return { status: 'baixo', title: 'Abaixo da faixa — sequência travada ou parcial',
        detail: fmtAmps(amps) + ' em "' + stage.label + '" (típico ' + fmtRange(r) +
          '). Parte da placa não acordou: consumo baixo e FIXO costuma ser ' +
          'sequência de partida parada num degrau.',
        next: ['Siga a sequência de partida na janela Bancada e ache o primeiro rail/sinal que falta.',
          'Confira EN e PGOOD de cada fonte na ordem (primárias → SUSP → CPU).',
          'BIOS/EC: flash lendo? Cristais oscilando? Reset liberado?'] };
    if (amps > r[1] * 1.6)
      return { status: 'alto', title: 'Bem acima da faixa — carga anormal',
        detail: fmtAmps(amps) + ' em "' + stage.label + '" (típico ' + fmtRange(r) +
          '). Algo consome demais: curto parcial, CI esquentando ou bateria ' +
          'em carga somando (se a bateria está conectada, desconecte e repita).',
        next: ['Desconecte a bateria e repita a leitura p/ separar carga de defeito.',
          'Procure o ponto quente (dedo com cuidado, álcool isopropílico ou câmera térmica — F8).',
          'Teste de diodo nos rails: resistência baixa p/ GND entrega o culpado.'] };
    if (amps > r[1])
      return { status: 'alto-leve', title: 'Um pouco acima da faixa — observar',
        detail: fmtAmps(amps) + ' em "' + stage.label + '" (típico ' + fmtRange(r) +
          '). Pode ser modelo mais forte, bateria carregando ou periférico — ' +
          'mas pode ser fuga/curto parcial começando.',
        next: ['Repita sem bateria e sem periféricos.',
          'Veja se algum CI/capacitor esquenta além do normal.',
          'Se o valor sobe com o tempo, desligue: fuga térmica piora sozinha.'] };
    return { status: 'ok', title: 'Dentro da faixa típica',
      detail: fmtAmps(amps) + ' em "' + stage.label + '" (típico ' + fmtRange(r) +
        '). Consumo compatível com placa viva neste estado — confirme com ' +
        'as tensões dos rails, consumo sozinho não aprova a placa.',
      next: ['Avance p/ o próximo estado e registre a leitura.',
        'Se não dá vídeo mesmo com consumo normal: memória, BIOS e sinais de reset/clock.'] };
  }

  /* Limite p/ ajustar na fonte: folga sobre o teto da faixa do estado,
   * nunca acima do fusível informado (se houver). Começar baixo é a
   * regra: standby pede limite de standby, não de boot. */
  function suggestedLimit(profileId, stageId, fuseAmps) {
    var r = rangeFor(profileId, stageId);
    var limit = Math.max(0.1, Math.round(r[1] * 1.5 * 20) / 20);
    var capped = false;
    var fuse = parseAmps(fuseAmps); // '3000mA' é 3 A, não 3000
    if (fuse != null && fuse > 0 && limit > fuse) { limit = fuse; capped = true; }
    return { limit: limit, cappedByFuse: capped,
      label: fmtAmps(limit) + (capped ? ' (teto do fusível informado)' : '') };
  }

  var CHECKLIST = [
    { id: 'diodo', label: 'Teste de diodo nos rails principais sem curto (≈0) — placa sem fonte nem bateria' },
    { id: 'bateria', label: 'Bateria desconectada na primeira energização (separar carga de defeito)' },
    { id: 'polaridade', label: 'Polaridade e tensão da fonte conferidas ANTES de conectar (19/20 V × 5 V não perdoa)' },
    { id: 'limite', label: 'Limite de corrente baixo no começo (standby primeiro) — subir só com leitura sã' },
    { id: 'inspeção', label: 'Inspeção visual: capacitor estufado, CI trincado, líquido/oxidação, parafuso solto' },
    { id: 'perifericos', label: 'Periféricos fora na primeira partida (HD/SSD, Wi-Fi, tela se suspeita) — voltar um a um' },
    { id: 'termico', label: 'Mão/termômetro de olho nos primeiros segundos: esquentou rápido = desligar e investigar' }
  ];
  function sanitizeChecks(raw) {
    if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch (e) { raw = null; } }
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    CHECKLIST.forEach(function (c) { if (raw[c.id]) out[c.id] = true; });
    return out;
  }
  function checklistProgress(checks) {
    checks = sanitizeChecks(checks);
    var done = CHECKLIST.filter(function (c) { return checks[c.id]; }).length;
    return { done: done, total: CHECKLIST.length, ready: done === CHECKLIST.length };
  }

  /* Varredura da placa: redes de entrada, fusíveis e shunts de entrada.
   * board = {parts:[{name,value,pins:[{net}]}], nets:[{name,pins}]} no
   * formato que o app já usa (aceita pins como objetos ou índices). */
  var INPUT_NET_RE = /(^|[_\-+])(DCIN|VIN|ADP|ACIN|VBUS|B\+|BAT\+|DCBATOUT|CHARGER|19V|20V|PWRIN|MAINPWR)([_\-+]|$)/;
  function scanBoard(board) {
    var out = { inputNets: [], fuses: [], shunts: [] };
    if (!board) return out;
    /* pinos vêm em board.pins [{part, net}] (formato do app); redes são
     * derivadas deles quando board.nets não vem junto. */
    var netsByPart = {}, netPins = {};
    (board.pins || []).forEach(function (pin) {
      if (!pin || !pin.net) return;
      netPins[pin.net] = (netPins[pin.net] || 0) + 1;
      if (pin.part == null || pin.part < 0) return;
      var list = netsByPart[pin.part] || (netsByPart[pin.part] = []);
      if (list.indexOf(pin.net) === -1) list.push(pin.net);
    });
    function partNets(i) { return netsByPart[i] || []; }
    var nets = board.nets && board.nets.length ? board.nets
      : Object.keys(netPins).map(function (n) {
          return { name: n, pins: new Array(netPins[n]) }; });
    nets.forEach(function (n) {
      var name = typeof n === 'string' ? n : n && n.name;
      if (name && INPUT_NET_RE.test(upper(name)))
        out.inputNets.push({ name: name,
          pinCount: (n.pins || []).length || 0 });
    });
    (board.parts || []).forEach(function (p, i) {
      var name = upper(p && p.name);
      var value = String((p && p.value) || '');
      if (/^(PF|F|FS)\d/.test(name) || /fuse|fus[ií]vel/i.test(value))
        out.fuses.push({ index: i, name: p.name, value: value, nets: partNets(i) });
      else if (/^(PR|R|RS)\d/.test(name) &&
               /(^|\D)0[.,]0(1|2|5|10?)\s*(Ω|ohm|r)?(\D|$)/i.test(value) &&
               partNets(i).some(function (n) { return INPUT_NET_RE.test(upper(n)); }))
        out.shunts.push({ index: i, name: p.name, value: value, nets: partNets(i) });
    });
    out.inputNets.sort(function (a, b) { return b.pinCount - a.pinCount; });
    return out;
  }

  /* Registro da sessão: lista de leituras por placa. */
  function sanitizeLog(raw) {
    if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch (e) { raw = null; } }
    if (!Array.isArray(raw)) return [];
    return raw.filter(function (e) { return e && typeof e === 'object'; })
      .map(function (e) {
        return { when: String(e.when || '').slice(0, 40),
          profile: PROFILES[e.profile] ? e.profile : 'notebook-19v',
          stage: STAGE_BY_ID[e.stage] ? e.stage : 'standby',
          volts: num(e.volts), amps: parseAmps(e.amps),
          behavior: BEHAVIORS[e.behavior] ? e.behavior : 'estavel',
          note: String(e.note || '').slice(0, 200) };
      }).filter(function (e) { return e.amps != null; }).slice(-200);
  }
  function logSummary(log) {
    log = sanitizeLog(log);
    var max = 0, stages = {}, bad = 0;
    log.forEach(function (e) {
      if (e.amps > max) max = e.amps;
      stages[e.stage] = true;
      var st = interpret(e.profile, e.stage, e.amps, e.behavior).status;
      if (st !== 'ok' && st !== 'sem-leitura') bad++;
    });
    return { count: log.length, maxAmps: max,
      stagesCovered: Object.keys(stages).length, alerts: bad };
  }

  function report(boardName, profileId, scan, log, checks, when) {
    var p = profile(profileId);
    var lines = [];
    lines.push('BoardViewer Plus — energização / fonte de bancada');
    lines.push('Placa: ' + (boardName || '(sem placa aberta)'));
    lines.push('Perfil: ' + p.label + ' · fonte em ' +
      String(p.volts).replace('.', ',') + ' V');
    if (when) lines.push('Gerado em: ' + when);
    lines.push('');
    lines.push('FAIXA TÍPICA DE CONSUMO (referência de bancada)');
    STAGES.forEach(function (s) {
      lines.push('  ' + s.label + ': ' + fmtRange(rangeFor(profileId, s.id)));
    });
    if (scan && (scan.inputNets.length || scan.fuses.length)) {
      lines.push('');
      lines.push('ENTRADA NESTA PLACA');
      scan.inputNets.forEach(function (n) {
        lines.push('  rede de entrada: ' + n.name +
          (n.pinCount ? ' (' + n.pinCount + ' pinos)' : ''));
      });
      scan.fuses.forEach(function (f) {
        lines.push('  fusível: ' + f.name + (f.value ? ' · ' + f.value : '') +
          (f.nets.length ? ' · ' + f.nets.join(' / ') : ''));
      });
      (scan.shunts || []).forEach(function (f) {
        lines.push('  shunt de entrada: ' + f.name + ' · ' + f.value);
      });
    }
    lines.push('');
    var clean = sanitizeLog(log);
    lines.push('SESSÃO DE ENERGIZAÇÃO (' + clean.length + ' leitura(s))');
    if (!clean.length) lines.push('  (nenhuma leitura registrada)');
    clean.forEach(function (e) {
      var v = interpret(e.profile, e.stage, e.amps, e.behavior);
      lines.push('  ' + (e.when ? e.when + ' · ' : '') +
        (STAGE_BY_ID[e.stage] || STAGES[0]).label + ': ' +
        (e.volts != null ? String(e.volts).replace('.', ',') + ' V · ' : '') +
        fmtAmps(e.amps) + ' · ' + BEHAVIORS[e.behavior] +
        ' → ' + v.title + (e.note ? ' · ' + e.note : ''));
    });
    lines.push('');
    var prog = checklistProgress(checks);
    lines.push('CHECKLIST ANTES DE ENERGIZAR: ' + prog.done + '/' + prog.total);
    CHECKLIST.forEach(function (c) {
      lines.push('  [' + (checks && checks[c.id] ? 'x' : ' ') + '] ' + c.label);
    });
    lines.push('');
    lines.push('Faixa de consumo é referência, não especificação do fabricante — comportamento + tensões dos rails mandam.');
    return lines.join('\n');
  }

  return {
    STAGES: STAGES, PROFILES: PROFILES, BEHAVIORS: BEHAVIORS,
    CHECKLIST: CHECKLIST,
    profile: profile, rangeFor: rangeFor,
    parseAmps: parseAmps, fmtAmps: fmtAmps, fmtRange: fmtRange,
    interpret: interpret, suggestedLimit: suggestedLimit,
    scanBoard: scanBoard,
    sanitizeChecks: sanitizeChecks, checklistProgress: checklistProgress,
    sanitizeLog: sanitizeLog, logSummary: logSummary, report: report
  };
});
