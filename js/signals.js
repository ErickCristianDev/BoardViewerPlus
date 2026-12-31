/* BoardViewer Plus — sinais de controle e sequência de partida
 * (código original, v25.06)
 * Lógica pura, sem DOM: roda no navegador (window.BoardSignals) e no Node.
 *
 * O técnico não mede só tensão: placa que não liga geralmente parou num
 * SINAL — ACIN/ACOK que não avisou o EC, enable (EN) que não subiu,
 * SUSP#/SUSC# preso, PGOOD que não liberou, reset (PLTRST#) segurando,
 * clock que não oscila, BIOS que nem é lida (SPI CS). Este módulo:
 *  1) classifica as redes de sinal pelo nome (enable, power-good, reset,
 *     clock, SMBus/I2C, SPI/BIOS, PWM/gate, feedback, proteção…), com
 *     nível ativo, tensão esperada e o que a ausência indica;
 *  2) monta o PLANO DE MEDIÇÃO da placa na ordem de partida (entrada →
 *     ACIN/ACOK → primárias → botão/EC → enables → secundárias →
 *     PGOOD → reset → clock → BIOS), cruzando com as medições e o
 *     checklist já registrados p/ dizer qual é o PRÓXIMO PASSO e onde
 *     a sequência parou;
 *  3) exporta o plano em TXT p/ guardar junto do serviço.
 *
 * IMPORTANTE: classificação é INFERÊNCIA pelo nome da rede, como no
 * resto do app — guia de bancada, não é o esquema oficial. Nível ativo
 * e tensão típica (lógica 3,3 V) podem variar por projeto: confira no
 * esquema/modelo quando o sinal não bater com o esperado. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardSignals = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Etapas da sequência de partida (order = posição no plano). */
  var STAGES = [
    { id: 'entrada', label: 'Entrada de energia', order: 10 },
    { id: 'ac', label: 'Detecção de fonte (ACIN/ACOK)', order: 20 },
    { id: 'led', label: 'LED de carga/status', order: 25 },
    { id: 'primaria', label: 'Primárias always-on (3VALW/5VALW)', order: 30 },
    { id: 'botao', label: 'Botão de ligar / EC', order: 40 },
    { id: 'protecao', label: 'Proteção (PROCHOT/OVP/FAULT)', order: 45 },
    { id: 'enable', label: 'Enables das secundárias (SUSP#/EN)', order: 50 },
    { id: 'regulador', label: 'Regulador: PWM, gate, feedback', order: 55 },
    { id: 'secundaria', label: 'Secundárias (tensões de trabalho)', order: 60 },
    { id: 'pgood', label: 'Power-good (PGOOD/PWROK)', order: 70 },
    { id: 'reset', label: 'Reset liberado (PLTRST#…)', order: 80 },
    { id: 'clock', label: 'Clock oscilando', order: 90 },
    { id: 'bios', label: 'BIOS sendo lida (SPI)', order: 100 },
    { id: 'barramento', label: 'Barramentos (SMBus/I2C, wake/IRQ)', order: 110 },
    { id: 'termico', label: 'Térmico/ventoinha', order: 120 }
  ];
  function stageOf(id) {
    for (var i = 0; i < STAGES.length; i++)
      if (STAGES[i].id === id) return STAGES[i];
    return STAGES[STAGES.length - 1];
  }

  function upper(s) { return String(s || '').trim().toUpperCase(); }
  /* Nome "compacto": sem separadores, p/ casar AC_OK, AC-OK e ACOK. */
  function compact(u) { return u.replace(/[^A-Z0-9]/g, ''); }
  function tokens(u) {
    return u.split(/[^A-Z0-9]+/).filter(function (t) { return t; });
  }
  function hasToken(toks, list) {
    return toks.some(function (t) { return list.indexOf(t) !== -1; });
  }
  /* Ativo em baixo: sufixo # (convenção Intel), _N/_NB/_L. */
  function activeLow(u) {
    return /#$/.test(u) || /(_N|_NB|_L)$/.test(u) || u.indexOf('#') !== -1;
  }
  function isGround(u) {
    return /^(GND|AGND|DGND|PGND|SGND|GROUND|VSS|EARTH)([_-].*)?$/.test(u) ||
      /[_-]GND$/.test(u);
  }
  /* Nome que é só tensão/rail puro não é sinal (o rail já é medido
   * como alimentação); sinal com tensão no nome (EN_3V, 5V_PG) entra. */
  function isPureRail(u, c) {
    if (/^\+?\d+V\d*$/.test(u) || /^\d+V\d+$/.test(u)) return true;
    if (/^(VCC|VDD|VIN|VBAT|VCORE|PPBUS|DCIN)/.test(c) &&
        !/(EN|PG|OK|RST|CLK|FB|PWM)/.test(c)) return true;
    return false;
  }

  var LOGIC = 3.3; // tensão típica da lógica de controle (EC/PCH)

  /* Fichas por tipo de sinal. expectedVolts = nível alto típico p/
   * avaliar a medição registrada (null = multímetro não confirma:
   * pulso/analógico, precisa osciloscópio/frequencímetro). */
  var KINDS = {
    ac: { label: 'Detecção de fonte (ACIN/ACOK)', stage: 'ac',
      meaning: 'aviso “fonte conectada” do charger p/ o EC/KBC',
      expected: 'nível alto (≈3,3 V) com a fonte plugada',
      ifMissing: 'o EC nem sabe da fonte: divisor resistivo do ACIN, charger sem alimentação ou trilha do sinal rompida — LED de carga não acende',
      tip: 'Meça com a fonte plugada; sem fonte, ficar em 0 V é normal.' },
    led: { label: 'LED de carga/status', stage: 'led',
      meaning: 'acionamento do LED (geralmente ativo em baixo, o EC puxa p/ GND)',
      expected: '≈0 V acende / ≈3,3 V apaga (ativo em baixo típico)',
      ifMissing: 'EC sem alimentação, sem ACIN/ACOK ou LED/resistor aberto',
      tip: 'Confira tensão dos dois lados do resistor do LED.' },
    pwrbtn: { label: 'Botão de ligar (PWRBTN#)', stage: 'botao',
      meaning: 'sinal do botão power p/ o EC/PCH (pulso p/ baixo ao apertar)',
      expected: '≈3,3 V em repouso, cai p/ ≈0 V enquanto aperta',
      ifMissing: 'sem os ≈3,3 V de repouso o botão não é reconhecido: pull-up, trilha ou EC sem alimentação',
      tip: 'Meça em repouso e apertando; queda limpa = botão e trilha ok.' },
    lid: { label: 'Sensor de tampa (LID#)', stage: 'botao',
      meaning: 'sensor magnético/Hall da tampa p/ o EC',
      expected: 'muda de nível ao abrir/fechar a tampa (ímã perto = tampa fechada)',
      ifMissing: 'nível preso pode fazer a placa achar que a tampa está fechada e não ligar/dar vídeo',
      tip: 'Aproxime/afaste um ímã do sensor e veja o nível virar.' },
    sus: { label: 'Enable de estado (SUSP#/SUSC#/SLP_Sx#)', stage: 'enable',
      meaning: 'o EC/PCH libera as tensões secundárias (S3/S0) por este sinal',
      expected: 'sobe p/ ≈3,3 V ao ligar (SUSP#/SUSC# costumam ser ativo em alto apesar do # no nome de alguns projetos — confira)',
      ifMissing: 'secundárias nem tentam nascer: EC sem ACIN, firmware/EC travado ou curto puxando o sinal p/ baixo',
      tip: 'Meça ao apertar o botão: tem que virar de nível; se fica preso, siga quem gera (EC/PCH) e quem recebe (enables).' },
    enable: { label: 'Enable de regulador (EN)', stage: 'enable',
      meaning: 'liga/desliga um regulador ou chave de carga (load switch)',
      expected: '≈3,3 V (ou nível alto do projeto) p/ o regulador ligar',
      ifMissing: 'regulador bom mas desligado: quem gera o enable (EC/PCH/outro PGOOD) não liberou, ou resistor/divisor do EN aberto',
      tip: 'EN presente + entrada presente + saída 0 V = regulador ou curto na saída.' },
    pgood: { label: 'Power-good (PGOOD/PWROK)', stage: 'pgood',
      meaning: 'o regulador avisa “minha saída está boa” p/ a próxima etapa',
      expected: '≈3,3 V (open-drain com pull-up) quando a tensão gerada está ok',
      ifMissing: 'a etapa seguinte não é liberada: saída do regulador fora do alvo, pull-up aberto ou o próprio CI segurando',
      tip: 'Compare com a saída do regulador: saída ok + PGOOD baixo = pull-up/CI; saída ruim = volte ao regulador.' },
    reset: { label: 'Reset (PLTRST#/RSMRST#/…)', stage: 'reset',
      meaning: 'segura a placa em reset até todas as tensões/clocks estarem prontos',
      expected: 'sobe p/ ≈3,3 V (libera) depois das tensões; preso em ≈0 V = ainda em reset',
      ifMissing: 'placa com tensões mas “morta”: alguma tensão/PGOOD faltando ou EC/PCH segurando o reset',
      tip: 'Reset é o resumo da sequência: se não liberou, volte uma etapa (PGOOD/secundárias).' },
    clock: { label: 'Clock', stage: 'clock',
      meaning: 'relógio do cristal/gerador (EC, PCH, RTC 32,768 kHz…)',
      expected: 'oscilação — multímetro mostra ≈metade da amplitude ou nada; frequencímetro/osciloscópio confirma',
      ifMissing: 'sem clock o chip nem sai do lugar: cristal, capacitores de carga, alimentação do bloco ou solda',
      tip: 'Não confie só no multímetro em DC: use modo frequência ou osciloscópio, ponta curta.' },
    bios: { label: 'BIOS/SPI (CS/CLK/dados)', stage: 'bios',
      meaning: 'leitura da flash da BIOS pelo EC/PCH na partida (CS# cai, CLK pulsa)',
      expected: 'CS# em ≈3,3 V em repouso com pulsos p/ baixo na partida; CLK/dados pulsando',
      ifMissing: 'sem pulso no CS# a BIOS nem é lida: EC/PCH não partiu, alimentação da flash (3,3 V) ou trilha',
      tip: 'Osciloscópio no CS# ao ligar: pulso = está lendo; parado em alto = nem tentou.' },
    bus: { label: 'Barramento SMBus/I2C (SDA/SCL)', stage: 'barramento',
      meaning: 'comunicação EC↔charger/bateria/sensores (open-drain com pull-up)',
      expected: '≈3,3 V em repouso nas duas linhas, pulsos ao comunicar',
      ifMissing: 'linha presa em 0 V = dispositivo travado/curto no barramento; sem pull-up, charger/bateria somem',
      tip: 'SDA ou SCL em 0 V parado é defeito clássico: isole quem puxa a linha.' },
    wake: { label: 'Wake/IRQ (acordar/interrupção)', stage: 'barramento',
      meaning: 'aviso p/ acordar/interromper EC/PCH (rede, USB, SCI/SMI…)',
      expected: 'repouso no nível inativo, pulso ao evento',
      ifMissing: 'raramente impede ligar; preso ativo pode travar a partida em alguns projetos',
      tip: 'Só investigue depois de tensões, enables, PGOOD e reset.' },
    pwm: { label: 'PWM/gate de MOSFET (UGATE/LGATE)', stage: 'regulador',
      meaning: 'acionamento dos MOSFETs do conversor buck',
      expected: 'pulsos de gate — multímetro em DC mostra média enganosa; osciloscópio confirma',
      ifMissing: 'sem PWM o regulador não chaveia: CI sem EN/VCC, proteção atuando ou MOSFET em curto',
      tip: 'LGATE mede p/ GND; UGATE é referenciado ao PHASE (não ao GND) — cuidado p/ não fechar curto com a ponta.' },
    phase: { label: 'Nó de chaveamento (PHASE/LX/BOOT)', stage: 'regulador',
      meaning: 'ponto entre MOSFETs e indutor (PHASE/LX) ou capacitor de bootstrap (BOOT)',
      expected: 'onda quadrada entre GND e a entrada; BOOT ≈ saída + ≈5 V pulsando',
      ifMissing: 'PHASE parado = conversor não chaveia; BOOT baixo = capacitor/diodo de bootstrap',
      tip: 'Osciloscópio com ponta curta; é o ponto mais “barulhento” da placa.' },
    feedback: { label: 'Feedback (FB)', stage: 'regulador',
      meaning: 'amostra da saída que o regulador usa p/ regular (divisor resistivo)',
      expected: '≈0,6–0,8 V típico (referência interna; varia por CI) com a saída no alvo',
      ifMissing: 'FB em 0 V com saída alta = divisor aberto; FB alto com saída baixa = regulador tentando compensar curto/carga',
      tip: 'FB fora do típico aponta divisor (resistores) antes de condenar o CI.' },
    protecao: { label: 'Proteção/alerta (PROCHOT#/OVP/FAULT)', stage: 'protecao',
      meaning: 'aviso de sobretemperatura/sobrecorrente/falha p/ EC/CPU',
      expected: 'inativo em repouso (PROCHOT#/FAULT# geralmente ativo em baixo: ≈3,3 V = ok)',
      ifMissing: 'ativo sem motivo derruba desempenho ou desliga a placa: sensor, divisor ou CI de proteção',
      tip: 'Confira se está ativo já na partida fria — aí é defeito, não temperatura.' },
    termico: { label: 'Térmico/ventoinha (FAN/THERM)', stage: 'termico',
      meaning: 'controle/leitura da ventoinha ou sensor de temperatura',
      expected: 'FAN PWM/tach pulsando com a placa ligada; sensor varia com a temperatura',
      ifMissing: 'ventoinha parada com placa quente desliga por proteção; confira alimentação do fan',
      tip: 'Meça a alimentação do conector do fan antes do sinal.' }
  };

  /* Classifica uma rede. Retorna null se não parece sinal de controle. */
  function classifySignal(net) {
    var u = upper(net);
    if (!u || isGround(u)) return null;
    var c = compact(u), toks = tokens(u);
    if (isPureRail(u, c)) return null;
    var kind = null;
    if (/(ACIN|ACOK|ACDET|ADAPTERDET|ACPR|CHGOK|ACGOOD)/.test(c) ||
        (hasToken(toks, ['AC']) && hasToken(toks, ['IN', 'OK', 'DET', 'PRESENT'])))
      kind = 'ac';
    else if (hasToken(toks, ['LED']) || /^LED/.test(c)) kind = 'led';
    else if (/(PWRBTN|POWERBTN|ONOFFBTN|PBTN|PWRSW|POWERSW)/.test(c) ||
             (hasToken(toks, ['BTN']) && hasToken(toks, ['PWR', 'POWER', 'ON', 'OFF'])))
      kind = 'pwrbtn';
    else if (hasToken(toks, ['LID']) || /^LID/.test(c)) kind = 'lid';
    else if (/(SLPS5|SLPS3|SLPS4|SUSP|SUSC|PMSLP|S5EN|S3EN)/.test(c) ||
             hasToken(toks, ['SUSP', 'SUSC']))
      kind = 'sus';
    else if (/(PROCHOT|THERMTRIP|CPUHOT)/.test(c) ||
             hasToken(toks, ['OVP', 'OCP', 'FAULT', 'ALERT', 'PROT']))
      kind = 'protecao';
    else if (/(PGOOD|PWRGOOD|PWROK|PWRGD|VRMPWRGD|SYSOK)/.test(c) ||
             hasToken(toks, ['PG']) || /\dVPG$/.test(c))
      kind = 'pgood';
    else if (/(PLTRST|RSMRST|PCIRST|SYSRST|RESET|RST)/.test(c) &&
             !/(RSTBTN|BTN)/.test(c))
      kind = 'reset';
    else if (hasToken(toks, ['SPI', 'BIOS', 'FLASH']) ||
             /(BIOSCS|ROMCS|FLASHCS|SPICS)/.test(c))
      kind = 'bios';
    else if (/(SMBCLK|SMBDATA|SMBUS|I2C)/.test(c) ||
             hasToken(toks, ['SDA', 'SCL', 'SMBCLK', 'SMBDATA']))
      kind = 'bus';
    else if (/(UGATE|LGATE|HDRV|LDRV|DRVH|DRVL)/.test(c) ||
             hasToken(toks, ['PWM', 'GATE']))
      kind = 'pwm';
    else if (hasToken(toks, ['PHASE', 'LX', 'BOOT']) || /LX$/.test(c))
      kind = 'phase';
    else if (hasToken(toks, ['FB', 'FEEDBACK']) || /FEEDBACK/.test(c))
      kind = 'feedback';
    else if (hasToken(toks, ['EN', 'ENABLE', 'ENBL']) ||
             /^EN\d/.test(c) || /\dVEN$/.test(c) ||
             (hasToken(toks, ['ON']) && /\dV/.test(c)))
      kind = 'enable';
    else if (hasToken(toks, ['CLK', 'CLOCK', 'XTAL', 'OSC', '32K']) ||
             /CLK/.test(c) || /CLOCK/.test(c))
      kind = 'clock';
    else if (hasToken(toks, ['WAKE', 'IRQ', 'SCI', 'SMI', 'PME']) ||
             /WAKE/.test(c))
      kind = 'wake';
    else if (hasToken(toks, ['FAN', 'THERM', 'TEMP']) || /^FAN/.test(c))
      kind = 'termico';
    if (!kind) return null;

    var info = KINDS[kind], low = activeLow(u);
    /* SUSP#/SUSC# e LED têm convenção própria; p/ os demais o # manda. */
    var active = 'alto';
    if (kind === 'led' || kind === 'pwrbtn' || kind === 'protecao') active = 'baixo';
    else if (kind === 'clock' || kind === 'pwm' || kind === 'phase' ||
             kind === 'bus' || kind === 'termico') active = 'pulso';
    else if (kind === 'feedback') active = 'analógico';
    else if (low && kind !== 'sus') active = 'baixo';
    var stage = stageOf(info.stage);
    /* Enable de primária (3V/5V/ALW) entra antes das primárias. */
    var order = stage.order;
    if (kind === 'enable' && /(ALW|3V|5V)/.test(c)) order = 28;
    var logicKinds = ['ac', 'pwrbtn', 'lid', 'sus', 'enable', 'pgood',
      'reset', 'protecao', 'wake'];
    return {
      net: String(net), kind: kind, label: info.label,
      stage: info.stage, stageLabel: stage.label, order: order,
      activeLevel: active,
      expectedVolts: logicKinds.indexOf(kind) !== -1 ? LOGIC : null,
      expected: info.expected, meaning: info.meaning,
      ifMissing: info.ifMissing, tip: info.tip
    };
  }

  /* Índice rede -> pinos/componentes/test points (uma varredura). */
  function netIndex(board) {
    var byNet = {};
    (board.pins || []).forEach(function (pin, i) {
      if (!pin.net) return;
      var e = byNet[pin.net] ||
        (byNet[pin.net] = { pins: [], parts: [], partSeen: {}, nails: [] });
      e.pins.push(i);
      if (pin.part != null && pin.part >= 0 && !e.partSeen[pin.part]) {
        e.partSeen[pin.part] = 1;
        e.parts.push(pin.part);
      }
    });
    (board.nails || []).forEach(function (nail) {
      if (!nail.net) return;
      var e = byNet[nail.net] ||
        (byNet[nail.net] = { pins: [], parts: [], partSeen: {}, nails: [] });
      e.nails.push(nail);
    });
    return byNet;
  }
  function partNames(board, idxs) {
    return (idxs || []).map(function (i) {
      return board.parts[i] ? board.parts[i].name : '?';
    });
  }

  /* Todos os sinais da placa, ordenados pela sequência de partida.
   * railNames (array/Set/objeto) exclui alimentações já detectadas. */
  function analyzeSignals(board, railNames) {
    board = board || { parts: [], pins: [], nails: [] };
    var rails = {};
    if (railNames) {
      if (typeof railNames.forEach === 'function' && !Array.isArray(railNames))
        railNames.forEach(function (n) { rails[n] = 1; });
      else if (Array.isArray(railNames))
        railNames.forEach(function (n) { rails[n] = 1; });
      else rails = railNames;
    }
    var idx = netIndex(board), out = [];
    Object.keys(idx).forEach(function (net) {
      if (rails[net]) return;
      var sig = classifySignal(net);
      if (!sig) return;
      var e = idx[net];
      sig.pinCount = e.pins.length;
      sig.parts = e.parts.slice();
      sig.partNames = partNames(board, e.parts);
      sig.testPoints = e.nails.map(function (n) {
        return { probe: n.probe || '?', side: n.side || 'top' };
      });
      out.push(sig);
    });
    out.sort(function (a, b) {
      return a.order - b.order ||
        a.net.localeCompare(b.net, undefined, { numeric: true });
    });
    return out;
  }

  /* Sinais vizinhos: outros sinais nos mesmos componentes (a cadeia
   * EN → PGOOD → reset aparece sem caçar rede por rede). */
  function relatedSignals(board, net, railNames, limit) {
    var idx = netIndex(board), e = idx[net];
    if (!e) return [];
    var rails = {};
    (Array.isArray(railNames) ? railNames : []).forEach(function (n) {
      rails[n] = 1;
    });
    var seen = {}, out = [];
    e.parts.forEach(function (partIdx) {
      (board.pins || []).forEach(function (pin) {
        if (pin.part !== partIdx || !pin.net || pin.net === net) return;
        if (seen[pin.net] || rails[pin.net]) return;
        var sig = classifySignal(pin.net);
        if (!sig) return;
        seen[pin.net] = 1;
        sig.via = board.parts[partIdx] ? board.parts[partIdx].name : '?';
        out.push(sig);
      });
    });
    out.sort(function (a, b) { return a.order - b.order; });
    return out.slice(0, limit || 12);
  }

  function signalDetail(board, net, railNames) {
    var sig = classifySignal(net);
    if (!sig) return null;
    var idx = netIndex(board), e = idx[net] || { pins: [], parts: [], nails: [] };
    sig.pinCount = e.pins.length;
    sig.parts = e.parts.slice();
    sig.partNames = partNames(board, e.parts);
    sig.testPoints = e.nails.map(function (n) {
      return { probe: n.probe || '?', side: n.side || 'top' };
    });
    sig.related = relatedSignals(board, net, railNames, 12);
    return sig;
  }

  /* Avalia uma tensão medida num sinal lógico. */
  function assessSignal(sig, volts) {
    if (!sig || volts == null || !isFinite(volts))
      return { status: 'unknown', label: 'sem medição p/ avaliar' };
    if (sig.expectedVolts == null)
      return { status: 'measured',
        label: 'registrado — este sinal é pulso/analógico, multímetro em DC não confirma (osciloscópio/frequencímetro)' };
    if (volts > 5.6 || volts < -0.6)
      return { status: 'overvoltage',
        label: (volts < 0 ? 'tensão NEGATIVA (' : 'SOBRETENSÃO (') +
          fmtV(volts) + ') num sinal lógico de ≈3,3 V — ' +
          (volts < 0 ? 'pontas invertidas ou rail negativo vazando p/ o sinal'
                     : 'curto com rail alto (entrada/primária) ou medindo a rede errada') +
          '; não é nível alto válido' };
    var high = volts >= 2.0, low = volts <= 0.4;
    if (!high && !low)
      return { status: 'unknown',
        label: 'nível intermediário (' + fmtV(volts) + ') — nem alto nem baixo: pull-up fraco, curto parcial ou medindo no meio da transição' };
    var isActive = sig.activeLevel === 'baixo' ? low : high;
    /* Reset/botão/proteção: o "bom" na partida é o nível liberado. */
    if (sig.kind === 'reset')
      return high
        ? { status: 'active', label: 'reset liberado (≈3,3 V) — sequência chegou ao fim' }
        : { status: 'inactive', label: 'reset preso em baixo — alguma etapa anterior não liberou' };
    if (sig.kind === 'pwrbtn')
      return high
        ? { status: 'active', label: 'repouso ok (≈3,3 V) — aperte e veja cair p/ 0 V' }
        : { status: 'inactive', label: 'preso em baixo sem apertar — botão/trilha/pull-up' };
    if (sig.kind === 'protecao')
      return high
        ? { status: 'active', label: 'proteção inativa (≈3,3 V) — ok' }
        : { status: 'inactive', label: 'proteção ATIVA — confira sensor/divisor/CI antes de forçar partida' };
    return isActive
      ? { status: 'active', label: 'ativo (' + fmtV(volts) + ') — etapa liberada' }
      : { status: 'inactive',
          label: 'inativo (' + fmtV(volts) + ') — ' + sig.ifMissing };
  }
  function fmtV(v) {
    return String(Math.round(v * 100) / 100).replace('.', ',') + ' V';
  }

  /* ----- plano de medição na ordem de partida -----
   * rails: sequência de alimentações (objetos com name/category/
   * expected/voltage, como state.powerAnalysis.sequence).
   * measurements: registro da Bancada (chave 'net:<rede>').
   * powerChecks: checklist das alimentações ({status: ok|sem|curto}).
   * Passo: {type:'rail'|'signal', name, stageLabel, order, expected,
   *         where, status:'ok'|'fail'|'measured'|'pending',
   *         statusLabel, ifMissing, signal?} */
  function buildPlan(board, rails, measurements, powerChecks) {
    board = board || { parts: [], pins: [], nails: [] };
    rails = rails || [];
    measurements = measurements || {};
    powerChecks = powerChecks || {};
    var railNames = rails.map(function (r) { return r.name; });
    var steps = [], seq = 0;
    rails.forEach(function (rail) {
      if (rail.category === 'gnd') return;
      var order = rail.category === 'entrada' ? 10
        : rail.category === 'primaria' ? 30 : 60;
      var chk = powerChecks[rail.name];
      var meas = measurements['net:' + rail.name];
      var status = 'pending', label = 'a medir';
      if (chk && chk.status === 'ok') { status = 'ok'; label = 'OK no checklist'; }
      else if (chk && (chk.status === 'sem' || chk.status === 'curto')) {
        status = 'fail';
        label = chk.status === 'curto' ? 'em curto (checklist)' : 'sem tensão (checklist)';
      } else if (meas && meas.measKind === 'voltage' && isFinite(meas.value)) {
        if (meas.status === 'ok') { status = 'ok'; label = 'medido ' + fmtV(meas.value); }
        else if (meas.status === 'missing' || meas.status === 'short' ||
                 meas.status === 'low') {
          status = 'fail'; label = 'medido ' + fmtV(meas.value) + ' — fora do esperado';
        } else { status = 'measured'; label = 'medido ' + fmtV(meas.value); }
      } else if (meas) { status = 'measured'; label = 'medição registrada'; }
      var where = '';
      if (rail.testPoints && rail.testPoints.length)
        where = 'test point ' + rail.testPoints.map(function (n) {
          return n.probe || '?';
        }).slice(0, 3).join(', ');
      else if (rail.keyParts && rail.keyParts.capacitors &&
               rail.keyParts.capacitors.length)
        where = 'capacitor ' +
          (board.parts[rail.keyParts.capacitors[0]] || {}).name;
      else if (rail.generator)
        where = 'saída de ' + (board.parts[rail.generator.part] || {}).name;
      steps.push({
        type: 'rail', name: rail.name, order: order, seq: seq++,
        stageLabel: stageOf(rail.category === 'entrada' ? 'entrada'
          : rail.category === 'primaria' ? 'primaria' : 'secundaria').label,
        expected: rail.expected || (rail.voltage ? '≈ ' + fmtV(rail.voltage) : 'conferir'),
        where: where || 'pino do rail', status: status, statusLabel: label,
        ifMissing: rail.category === 'entrada'
          ? 'sem entrada nada nasce: fonte, conector DC, fusível e MOSFETs de entrada'
          : 'confira quem gera (enable, entrada do regulador) e curto na saída (caça-curto da Bancada)'
      });
    });
    analyzeSignals(board, railNames).forEach(function (sig) {
      var meas = measurements['net:' + sig.net];
      var status = 'pending', label = 'a medir';
      if (meas && meas.measKind === 'voltage' && isFinite(meas.value)) {
        var a = assessSignal(sig, meas.value);
        status = a.status === 'active' ? 'ok'
          : (a.status === 'inactive' || a.status === 'overvoltage')
            ? 'fail' : 'measured';
        label = 'medido ' + fmtV(meas.value) + ' — ' + a.label;
      } else if (meas) { status = 'measured'; label = 'medição registrada'; }
      var where = sig.testPoints.length
        ? 'test point ' + sig.testPoints.map(function (n) {
            return n.probe;
          }).slice(0, 3).join(', ')
        : sig.partNames.length
          ? 'pino em ' + sig.partNames.slice(0, 3).join(', ')
          : 'pino da rede';
      steps.push({
        type: 'signal', name: sig.net, order: sig.order, seq: seq++,
        stageLabel: sig.stageLabel, expected: sig.expected,
        where: where, status: status, statusLabel: label,
        ifMissing: sig.ifMissing, signal: sig
      });
    });
    steps.sort(function (a, b) {
      return a.order - b.order || a.seq - b.seq;
    });
    steps.forEach(function (s, i) { s.step = i + 1; delete s.seq; });
    return steps;
  }

  function planProgress(plan) {
    var done = 0, failed = 0;
    (plan || []).forEach(function (s) {
      if (s.status === 'ok' || s.status === 'measured') done++;
      if (s.status === 'fail') failed++;
    });
    return { total: (plan || []).length, done: done, failed: failed,
      percent: plan && plan.length ? Math.round(done * 100 / plan.length) : 0 };
  }

  /* Próximo passo: a primeira falha é onde a sequência parou (não
   * adianta medir depois dela); senão, o primeiro passo a medir. */
  function nextStep(plan) {
    var i, s;
    for (i = 0; i < (plan || []).length; i++) {
      s = plan[i];
      if (s.status === 'fail')
        return { step: s, blocked: true,
          message: 'A sequência parou no passo ' + s.step + ' (' + s.name +
            '): ' + s.statusLabel + '. Resolva aqui antes de medir o resto — ' +
            s.ifMissing + '.' };
      if (s.status === 'pending')
        return { step: s, blocked: false,
          message: 'Próximo a medir: passo ' + s.step + ' — ' + s.name +
            ' (' + s.stageLabel + '), esperado ' + s.expected +
            ', medir em ' + s.where + '.' };
    }
    return { step: null, blocked: false,
      message: plan && plan.length
        ? 'Plano completo: tudo medido e nenhuma etapa falhou. Se a placa continua morta, o defeito está depois do reset (BIOS/firmware, CPU/memória) ou é intermitente.'
        : 'Sem rails nem sinais detectados p/ montar o plano nesta placa.' };
  }

  function exportPlan(fileName, plan, dateStr) {
    var prog = planProgress(plan), next = nextStep(plan);
    var lines = ['Plano de medição (sequência de partida) — ' +
      (fileName || 'placa')];
    if (dateStr) lines.push('Exportado em ' + dateStr);
    lines.push(prog.done + '/' + prog.total + ' passos conferidos (' +
      prog.percent + '%)' + (prog.failed ? ' · ' + prog.failed + ' falha(s)' : ''),
      '', next.message, '');
    var lastStage = '';
    (plan || []).forEach(function (s) {
      if (s.stageLabel !== lastStage) {
        lastStage = s.stageLabel;
        lines.push('— ' + lastStage + ' —');
      }
      var mark = s.status === 'ok' ? '[✓]' : s.status === 'fail' ? '[✕]'
        : s.status === 'measured' ? '[~]' : '[ ]';
      lines.push(mark + ' ' + s.step + '. ' + s.name +
        (s.type === 'signal' ? ' (' + s.signal.label + ')' : ' (alimentação)') +
        ' — esperado: ' + s.expected + ' · medir em: ' + s.where +
        ' · ' + s.statusLabel);
      if (s.status === 'fail' || s.status === 'pending')
        lines.push('    Se faltar: ' + s.ifMissing + '.');
    });
    lines.push('', 'Classificação inferida pelos nomes das redes — guia de bancada, não é o esquema oficial.');
    return lines.join('\n');
  }

  return {
    STAGES: STAGES, KINDS: KINDS, classifySignal: classifySignal,
    analyzeSignals: analyzeSignals, signalDetail: signalDetail,
    relatedSignals: relatedSignals, assessSignal: assessSignal,
    buildPlan: buildPlan, planProgress: planProgress,
    nextStep: nextStep, exportPlan: exportPlan
  };
});
