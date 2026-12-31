/* BoardViewer Plus — teste de peça + osciloscópio (v25.29)
 * Lógica pura, sem DOM: roda no navegador (window.BoardPartTest) e no Node.
 * Junta as duas perguntas que sobram depois de achar a peça no boardview:
 *  1) "medi essa peça no multímetro — ela está boa?" Interpreta a leitura
 *     (queda de diodo, resistência × valor esperado, capacitância × nominal,
 *     ESR, diodo de corpo/gate do MOSFET, fusível, bobina…) separando o que
 *     dá p/ concluir NA PLACA do que só vale com a peça fora / terminal
 *     levantado — paralelo na placa é o erro clássico que condena peça boa.
 *  2) "pus a ponta do osciloscópio aqui — esse sinal é normal?" Forma,
 *     frequência e amplitude esperadas de LX/SW do buck (com duty calculado
 *     de Vout/Vin), cristal 32,768 kHz e de MHz, CLK da SPI, SCL/SDA do
 *     SMBus, ripple do rail (mVpp × tensão), reset, PWM do ventilador e
 *     clock PCIe, com interpretação da leitura digitada.
 *  3) GUIA de teste por tipo de peça (onde pôr as pontas, o que esperar,
 *     armadilhas) e inferência do tipo pelo prefixo do designador
 *     (PQ, PD, PR, PC, PL, PF…) p/ a peça selecionada na placa.
 *  4) REGISTRO de testes por placa + relatório TXT.
 * Honestidade: leitura na placa é pista, não sentença — caminho em
 * paralelo, carga do capacitor e tensão do modo diodo do multímetro
 * mudam o número. Quem condena é a peça fora ou um terminal levantado,
 * comparada com peça igual conhecida boa quando der. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardPartTest = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function upper(s) { return String(s == null ? '' : s).trim().toUpperCase(); }
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v == null ? '' : v).trim()
      .replace(/^(-?\d{1,3}(?:\.\d{3})+),(\d+)$/, function (a, b, c) {
        return b.replace(/\./g, '') + '.' + c;
      }).replace(',', '.');
    if (!s) return null;
    var n = parseFloat(s);
    return isFinite(n) ? n : null;
  }
  function fmt(n, casas) {
    if (n == null || !isFinite(n)) return '—';
    var p = Math.pow(10, casas == null ? 2 : casas);
    return String(Math.round(n * p) / p).replace('.', ',');
  }

  var TYPES = {
    'diodo':    { label: 'Diodo comum (silício)', modes: ['diodo'] },
    'schottky': { label: 'Diodo Schottky', modes: ['diodo'] },
    'led':      { label: 'LED', modes: ['diodo'] },
    'zener':    { label: 'Zener / TVS', modes: ['diodo'] },
    'mosfet':   { label: 'MOSFET (diodo de corpo + gate)', modes: ['diodo', 'gate'] },
    'bjt':      { label: 'Transistor bipolar (BJT)', modes: ['diodo'] },
    'resistor': { label: 'Resistor', modes: ['resistencia'] },
    'capacitor':{ label: 'Capacitor (capacitância / ESR)', modes: ['capacitancia', 'esr'] },
    'indutor':  { label: 'Indutor / bobina da fonte', modes: ['resistencia'] },
    'fusivel':  { label: 'Fusível', modes: ['resistencia'] }
  };
  var MODES = {
    diodo: 'Modo diodo (queda direta, V)',
    gate: 'Modo diodo no gate (gate × source/dreno)',
    resistencia: 'Resistência (Ω)',
    capacitancia: 'Capacitância',
    esr: 'ESR (Ω)'
  };
  var CONTEXTS = {
    placa: 'Na placa (soldada)',
    fora: 'Fora da placa / terminal levantado'
  };

  /* "OL", "∞", "aberto" → aberto. Número com unidade opcional. */
  function isOpen(raw) {
    var s = upper(raw);
    return s === 'OL' || s === 'O.L' || s === '∞' || s === 'ABERTO' ||
      s === 'INF' || s === 'INFINITO' || s === '---' || s === '- - -';
  }
  /* Queda de diodo: "0,456" "456mV" "0.45V" → volts. */
  function parseDrop(raw) {
    if (isOpen(raw)) return { open: true, volts: null };
    var s = String(raw == null ? '' : raw).trim().toLowerCase().replace(',', '.');
    var m = s.match(/([\d.]+)\s*(mv|v)?/);
    if (!m) return { open: false, volts: null };
    var v = parseFloat(m[1]);
    if (!isFinite(v)) return { open: false, volts: null };
    if (m[2] === 'mv' || (!m[2] && v > 10)) v = v / 1000;
    return { open: false, volts: v };
  }
  /* Resistência: "10k" "4k7" "0,8" "100Ω" "1M" "2R2" → ohms. */
  function parseOhms(raw) {
    if (isOpen(raw)) return { open: true, ohms: null };
    // v25.31: '10kΩ' perdia o k (Ω minúsculo não era removido) e
    // '10mΩ' é miliohm, não megaohm
    var milli = /^\s*(\d+(?:[.,]\d+)?)\s*m[Ωω]\s*$/.test(String(raw || ''));
    var s = String(raw == null ? '' : raw).trim().toLowerCase()
      .replace(',', '.').replace(/ohms?|[Ωω]/g, '').trim();
    var m = s.match(/^([\d.]+)\s*([kmr])?\s*(\d+)?$/);
    if (!m) return { open: false, ohms: null }; // negativo/lixo = inválido
    var base = parseFloat(m[1]);
    if (!isFinite(base)) return { open: false, ohms: null };
    var mult = milli ? 1e-3 : m[2] === 'k' ? 1e3 : m[2] === 'm' ? 1e6 : 1;
    if (m[2] && m[3]) base = parseFloat(m[1] + '.' + m[3]);
    return { open: false, ohms: base * mult };
  }
  /* Capacitância → µF: "100nF" "2,2uF" "10u" "470pF" "100" (µF). */
  function parseMicroFarads(raw) {
    if (isOpen(raw)) return { open: true, uf: null };
    var s = String(raw == null ? '' : raw).trim().toLowerCase()
      .replace(',', '.').replace(/µ/g, 'u')
      // '100nF/16V' / '10u 25V': a tensão nominal não é a capacitância
      .replace(/[\/\s]\s*\d+(?:\.\d+)?\s*v\b.*$/, '').trim();
    var m = s.match(/^([\d.]+)\s*(pf|nf|uf|mf|f|p|n|u)?\s*(\d+)?$/);
    if (!m) return { open: false, uf: num(s) };
    var base = parseFloat(m[1]);
    if (!isFinite(base)) return { open: false, uf: null };
    var unit = m[2] || 'uf';
    if (m[3] && (unit === 'u' || unit === 'n' || unit === 'p'))
      base = parseFloat(m[1] + '.' + m[3]);
    var toUf = { pf: 1e-6, p: 1e-6, nf: 1e-3, n: 1e-3, uf: 1, u: 1,
                 mf: 1e3, f: 1e6 }[unit];
    return { open: false, uf: base * (toUf == null ? 1 : toUf) };
  }
  function fmtOhms(o) {
    if (o == null || !isFinite(o)) return '—';
    if (o >= 1e6) return fmt(o / 1e6) + ' MΩ';
    if (o >= 1e3) return fmt(o / 1e3) + ' kΩ';
    return fmt(o, o < 10 ? 2 : 0) + ' Ω';
  }
  function fmtUf(uf) {
    if (uf == null || !isFinite(uf)) return '—';
    if (uf < 0.001) return fmt(uf * 1e6, 0) + ' pF';
    if (uf < 1) return fmt(uf * 1000, 0) + ' nF';
    return fmt(uf) + ' µF';
  }

  function verdict(status, title, detail, next) {
    return { status: status, title: title, detail: detail, next: next || [] };
  }
  var LEVANTAR = 'Levante um terminal (ou tire a peça) e meça de novo: ' +
    'só fora do circuito o número condena a peça.';
  var COMPARAR = 'Compare com peça igual de placa doadora/boa, no mesmo ' +
    'multímetro e mesmo modo — leitura parecida = peça provavelmente boa.';

  /* Interpreta a leitura do multímetro.
   * opts: { type, mode, context, reading, reverse, expected }
   *  reading/reverse: texto como no visor ("0,456", "OL", "10k"…)
   *  expected: valor nominal (resistor Ω / capacitor µF / bobina Ω) */
  function interpret(opts) {
    opts = opts || {};
    var type = TYPES[opts.type] ? opts.type : 'diodo';
    var mode = opts.mode || TYPES[type].modes[0];
    var naPlaca = opts.context !== 'fora';
    var raw = String(opts.reading == null ? '' : opts.reading).trim();
    if (!raw)
      return verdict('sem-leitura', 'Sem leitura ainda',
        'Digite o que o multímetro mostrou (ex.: 0,456 no modo diodo, ' +
        'OL, 10k, 100nF). ' + (naPlaca
          ? 'Na placa, leitura é pista: paralelo muda o número.'
          : 'Fora da placa a leitura vale como sentença, com a ' +
            'tolerância da peça.'), []);

    if (mode === 'diodo' || mode === 'gate') {
      var d = parseDrop(raw);
      var revRaw = String(opts.reverse == null ? '' : opts.reverse).trim();
      var r = revRaw ? parseDrop(revRaw) : null;
      if (mode === 'gate') {
        if (d.open)
          return verdict('ok', 'Gate isolado — como deve ser',
            'Gate é capacitor: no modo diodo ele não conduz p/ source ' +
            'nem dreno (OL). Gate conduzindo = gate furado.', [
            'Confira também o diodo de corpo (dreno × source): queda ' +
              'num sentido só.',
            'Com a placa ligada, gate sem tensão de comando com a fonte ' +
              'tentando partir aponta p/ o CI driver, não p/ o MOSFET.']);
        if (d.volts != null && d.volts < 0.1)
          return verdict('ruim', 'Gate em curto — MOSFET condenado',
            'Queda de ' + fmt(d.volts, 3) + ' V no gate: o óxido do ' +
            'gate furou. MOSFET assim derruba o driver junto.', [
            LEVANTAR,
            'Antes de pôr o novo, confira o resistor de gate e o CI ' +
              'driver — gate furado costuma levar os dois.',
            'Confira se não é MOSFET com diodo de proteção gate-source ' +
              'interno (alguns têm): no datasheet isso aparece.']);
        return verdict('suspeito', 'Gate conduzindo — suspeito',
          'Queda de ' + fmt(d.volts, 3) + ' V no gate não é o normal ' +
          '(esperado OL). Pode ser diodo de proteção interno, fuga ou ' +
          'caminho em paralelo na placa.', [LEVANTAR, COMPARAR]);
      }
      // modo diodo por tipo
      var faixas = {
        diodo: [0.4, 0.8, 'silício comum'],
        schottky: [0.12, 0.5, 'Schottky'],
        led: [1.5, 3.6, 'LED (vermelho ~1,8 V, branco/azul ~3 V)'],
        zener: [0.4, 0.8, 'zener/TVS no sentido direto'],
        mosfet: [0.35, 0.8, 'diodo de corpo do MOSFET'],
        bjt: [0.55, 0.85, 'junção base-emissor/base-coletor']
      };
      var fx = faixas[type] || faixas.diodo;
      var revCurto = r && !r.open && r.volts != null && r.volts < 0.08;
      var revConduz = r && !r.open && r.volts != null && r.volts < fx[0];
      if (!d.open && d.volts != null && d.volts < 0.05) {
        if (naPlaca)
          return verdict('inconclusivo', 'Quase zero na placa — pode ser paralelo',
            'Queda de ' + fmt(d.volts, 3) + ' V: ou a peça está em ' +
            'curto, ou existe caminho em paralelo (bobina, outro MOSFET, ' +
            'trilha de alimentação) medindo junto. Na placa não dá p/ ' +
            'condenar ainda.', [LEVANTAR, COMPARAR,
            'Se o rail dessa peça está em curto p/ GND, injete tensão ' +
              'baixa com limite e procure quem esquenta (janela Caminho ' +
              'tem a calculadora de injeção).']);
        return verdict('ruim', 'Em curto — peça condenada',
          'Queda de ' + fmt(d.volts, 3) + ' V fora do circuito é curto ' +
          'franco (esperado ' + fmt(fx[0]) + '–' + fmt(fx[1]) + ' V p/ ' +
          fx[2] + ').', [
          'Troque por igual ou equivalente conferindo tensão/corrente ' +
            'no datasheet, não só o pacote.',
          'Pergunte o porquê: peça em curto costuma ser vítima de ' +
            'sobretensão ou de outra peça em curto no mesmo rail.']);
      }
      if (d.open) {
        if (r && !r.open && r.volts != null && r.volts >= fx[0] * 0.8)
          return verdict('inconclusivo', 'OL num sentido, conduz no outro — pontas trocadas?',
            'Direto OL e reverso ' + fmt(r.volts, 3) + ' V: a junção ' +
            'existe, só está no sentido contrário ao que você chamou ' +
            'de direto. Inverta as pontas (vermelha no ânodo) e meça ' +
            'de novo antes de condenar.', [COMPARAR]);
        if (type === 'led')
          return verdict('inconclusivo', 'OL no LED — pode ser o multímetro',
            'LED branco/azul pede ~3 V e muito multímetro no modo diodo ' +
            'só entrega ~2–3 V: OL não condena LED. Tente o sentido ' +
            'certo (vermelha no ânodo) e, se der, fonte com resistor ' +
            'série de 330 Ω–1 kΩ.', [COMPARAR,
            'LED de backlight em série: um aberto apaga a fileira toda.']);
        if (type === 'mosfet')
          return verdict('inconclusivo', 'OL no MOSFET — confira o sentido',
            'O diodo de corpo conduz num sentido só: canal N conduz com ' +
            'a vermelha no source e a preta no dreno; canal P, ao ' +
            'contrário. OL nos dois sentidos (fora da placa) = aberto ' +
            'ou não é MOSFET simples (pode ser dual/com proteção).', [
            'Inverta as pontas e meça de novo antes de condenar.',
            'Teste o gate (OL) e tente armar o MOSFET: gate carregado ' +
              'com a vermelha, dreno-source deve cair p/ perto de zero.']);
        return verdict(naPlaca ? 'suspeito' : 'ruim',
          naPlaca ? 'OL na placa — aberto ou sentido trocado'
                  : 'Aberto — peça condenada',
          'Sem condução no sentido direto (esperado ' + fmt(fx[0]) + '–' +
          fmt(fx[1]) + ' V p/ ' + fx[2] + '). Confira se as pontas ' +
          'estão no sentido certo (vermelha no ânodo) e se a peça não ' +
          'é de outro tipo (TVS bidirecional dá OL nos dois sentidos ' +
          'e está bom).', [LEVANTAR, COMPARAR]);
      }
      if (d.volts != null && d.volts >= fx[0] && d.volts <= fx[1]) {
        if (revCurto)
          return verdict(naPlaca ? 'inconclusivo' : 'ruim',
            'Conduz nos dois sentidos' + (naPlaca ? ' — paralelo?' : ' — condenado'),
            'Direto normal (' + fmt(d.volts, 3) + ' V), mas o reverso ' +
            'deu ' + fmt(r.volts, 3) + ' V: junção furada' +
            (naPlaca ? ' ou caminho em paralelo medindo junto.' : '.'),
            [LEVANTAR, COMPARAR]);
        if (r && !r.open && r.volts != null && r.volts >= fx[0] * 0.8 &&
            type !== 'zener')
          return verdict(naPlaca ? 'inconclusivo' : 'ruim',
            'Conduz igual nos dois sentidos' + (naPlaca ? ' — paralelo?' : ' — condenado'),
            'Direto ' + fmt(d.volts, 3) + ' V e reverso ' +
            fmt(r.volts, 3) + ' V: junção boa só conduz num sentido; ' +
            'conduzir igual nos dois é junção furada/resistiva' +
            (naPlaca ? ' ou caminho em paralelo medindo junto.' : '.'),
            [LEVANTAR, COMPARAR]);
        if (revConduz && type !== 'zener')
          return verdict('suspeito', 'Direto normal, reverso conduzindo',
            'Direto ' + fmt(d.volts, 3) + ' V (normal), reverso ' +
            fmt(r.volts, 3) + ' V: fuga no reverso ou paralelo na ' +
            'placa. Zener de baixa tensão e TVS podem conduzir no ' +
            'reverso de propósito.', [LEVANTAR, COMPARAR]);
        return verdict('ok', 'Leitura normal p/ ' + fx[2],
          'Queda de ' + fmt(d.volts, 3) + ' V dentro do esperado (' +
          fmt(fx[0]) + '–' + fmt(fx[1]) + ' V)' +
          (r ? ' e reverso ' + (r.open ? 'OL, como deve ser' :
            fmt(r.volts, 3) + ' V') : '') +
          '. Isso prova a junção, não a peça sob carga: diodo/MOSFET ' +
          'pode passar no multímetro e abrir/fugir com corrente e calor.',
          ['Se a suspeita continua, troque por igual da doadora e ' +
             'compare o comportamento da placa (troca de diagnóstico).',
           'Meça a tensão nos dois lados com a placa ligada: queda ' +
             'muito acima do esperado sob carga = peça cansada.']);
      }
      if (d.volts != null && d.volts < fx[0])
        return verdict('suspeito', 'Queda baixa demais p/ ' + fx[2],
          'Queda de ' + fmt(d.volts, 3) + ' V (esperado ' + fmt(fx[0]) +
          '–' + fmt(fx[1]) + ' V): pode ser outro tipo de peça ' +
          '(Schottky/germânio), paralelo na placa ou junção degradada.',
          [LEVANTAR, COMPARAR,
           'Confira o código do corpo na janela CI / Retrab. antes de ' +
             'trocar — Schottky no lugar de silício muda o circuito.']);
      return verdict('suspeito', 'Queda alta demais p/ ' + fx[2],
        'Queda de ' + fmt(d.volts, 3) + ' V (esperado ' + fmt(fx[0]) +
        '–' + fmt(fx[1]) + ' V): junção degradada, peça de outro tipo ' +
        '(LED/zener em série) ou mau contato da ponta.', [
        'Limpe o terminal e meça de novo, firme.',
        LEVANTAR, COMPARAR]);
    }

    if (mode === 'resistencia') {
      var ro = parseOhms(raw);
      var exp = num(opts.expected);
      if (type === 'fusivel') {
        if (ro.open)
          return verdict('ruim', 'Fusível aberto',
            'OL: o fusível abriu. Ele é o sintoma, não a causa — ' +
            'trocar sem achar o curto queima o novo (ou a trilha).', [
            'Meça a resistência do rail depois do fusível p/ GND: ' +
              'curto franco = ache a peça antes de energizar.',
            'Reponha o mesmo valor/tipo (rápido × lento importa); ' +
              'nunca jumper no lugar de fusível de entrada.',
            'Energize pela fonte de bancada com limite baixo (janela ' +
              'Energização) na primeira vez.']);
        if (ro.ohms != null && ro.ohms <= 2)
          return verdict('ok', 'Fusível conduzindo',
            fmtOhms(ro.ohms) + ': fusível íntegro (a resistência do ' +
            'cabo da ponta entra na conta). Isso não prova que ele ' +
            'aguenta a corrente nominal sem abrir com calor.', [
            'Se a placa não recebe energia, meça tensão dos dois lados ' +
              'com a fonte ligada: queda grande = fusível resistivo.']);
        return verdict('suspeito', 'Fusível com resistência alta',
          fmtOhms(ro.ohms) + ' é muito p/ fusível comum (esperado ' +
          'perto de 0 Ω): fusível cansado/resistivo ou é fusível ' +
          'rearmável (PTC), que tem resistência de propósito.', [
          'Confira o código do corpo: PTC rearmável mede ohms mesmo bom.',
          'Meça a queda de tensão nele com a placa ligada.']);
      }
      if (ro.open) {
        if (type === 'indutor')
          return verdict('ruim', 'Bobina aberta',
            'OL numa bobina: enrolamento rompido ou solda trincada. ' +
            'Bobina de fonte aberta = rail morto depois dela.', [
            'Confira a solda dos dois terminais antes de trocar.',
            'Bobina que abriu pode ter esquentado por curto depois ' +
              'dela — meça o rail p/ GND antes de energizar.']);
        return verdict(naPlaca ? 'suspeito' : 'ruim',
          naPlaca ? 'OL na placa — aberto ou valor alto demais p/ a escala'
                  : 'Resistor aberto — condenado',
          'OL: resistor aberto (clássico depois de surto/curto) ou ' +
          'valor acima da escala escolhida. Confira a escala e o ' +
          'valor nominal antes de condenar.', [
          'Resistor aberto costuma ser vítima: confira o que ele ' +
            'alimenta/limita antes de só trocar.',
          COMPARAR]);
      }
      if (ro.ohms == null)
        return verdict('inconclusivo', 'Não entendi a leitura',
          'Digite como no visor: 0,8 · 10k · 4k7 · 1M · OL.', []);
      if (type === 'indutor') {
        if (exp != null && exp > 0) {
          var di = Math.abs(ro.ohms - exp) / exp;
          if (di <= 0.5)
            return verdict('ok', 'Resistência da bobina plausível',
              fmtOhms(ro.ohms) + ' × esperado ~' + fmtOhms(exp) +
              ': enrolamento íntegro. Resistência DC não prova a ' +
              'indutância nem que não há espira em curto.', [
              'Espira em curto esquenta e derruba a eficiência sem ' +
                'mudar muito o DC: sob carga, compare a temperatura.']);
          return verdict('suspeito', 'Resistência da bobina fora do esperado',
            fmtOhms(ro.ohms) + ' × esperado ~' + fmtOhms(exp) +
            ': pode ser outra bobina, mau contato ou enrolamento ' +
            'danificado.', [LEVANTAR, COMPARAR]);
        }
        if (ro.ohms <= 5)
          return verdict('ok', 'Bobina com DC baixo — plausível',
            fmtOhms(ro.ohms) + ': bobina de fonte costuma medir de ' +
            'frações de ohm a poucos ohms. DC normal não exclui espira ' +
            'em curto (ela esquenta sob carga).', [
            'Com a placa ligada, bobina muito mais quente que as ' +
              'vizinhas = suspeita, mesmo com DC normal.']);
        return verdict('suspeito', 'DC alto p/ bobina de fonte',
          fmtOhms(ro.ohms) + ': p/ bobina de buck é alto — pode ser ' +
          'indutor de sinal/filtro (DC maior é normal), mau contato ' +
          'ou enrolamento danificado.', [LEVANTAR, COMPARAR]);
      }
      // resistor
      if (exp != null && exp > 0) {
        var diff = (ro.ohms - exp) / exp;
        var ad = Math.abs(diff);
        var pct = fmt(Math.abs(diff) * 100, 0) + '%';
        if (ad <= 0.06)
          return verdict('ok', 'Resistor dentro da tolerância',
            fmtOhms(ro.ohms) + ' × nominal ' + fmtOhms(exp) + ' (' +
            pct + '): dentro de tolerância comum (5%).', [
            naPlaca ? 'Na placa, paralelo só abaixa a leitura: se deu ' +
              'certo mesmo soldado, está bom.' :
              'Sob tensão ele ainda pode abrir (trinca): se o defeito ' +
              'é intermitente, aqueça/esfrie e meça de novo.']);
        if (diff < 0 && naPlaca)
          return verdict('inconclusivo', 'Abaixo do nominal — paralelo na placa?',
            fmtOhms(ro.ohms) + ' × nominal ' + fmtOhms(exp) + ' (' +
            pct + ' abaixo): na placa, caminho em paralelo sempre ' +
            'abaixa a leitura. Não condena o resistor.', [LEVANTAR, COMPARAR]);
        if (ad <= 0.15)
          return verdict('suspeito', 'Fora da tolerância fina, perto do nominal',
            fmtOhms(ro.ohms) + ' × nominal ' + fmtOhms(exp) + ' (' +
            pct + '): pode ser tolerância de 10%, deriva por calor ou ' +
            'nominal lido errado (código do corpo).', [
            'Confira o código SMD na janela Ferramentas.',
            LEVANTAR]);
        return verdict(naPlaca && diff < 0 ? 'inconclusivo' : 'ruim',
          'Resistor fora do valor',
          fmtOhms(ro.ohms) + ' × nominal ' + fmtOhms(exp) + ' (' +
          pct + (diff > 0 ? ' acima' : ' abaixo') + '): resistor ' +
          'derivado/aberto parcial' +
          (naPlaca && diff < 0 ? ' ou paralelo forte na placa.' : '.'),
          [LEVANTAR,
           'Resistor que mudou de valor esquentou: ache o porquê ' +
             '(sobrecarga no que ele alimenta).']);
      }
      if (ro.ohms < 1)
        return verdict('inconclusivo', 'Quase zero — é resistor mesmo?',
          fmtOhms(ro.ohms) + ': se o nominal não é ~0 Ω (jumper/' +
          'shunt), é curto ou paralelo. Shunt de corrente mede ' +
          'miliohms de propósito.', [
          'Informe o valor nominal p/ eu comparar, ou confira o ' +
            'código do corpo (0, 000, R010…).', LEVANTAR]);
      return verdict('inconclusivo', 'Leitura registrada — falta o nominal',
        fmtOhms(ro.ohms) + ' lidos. Sem o valor nominal não dá p/ ' +
        'julgar: informe o esperado (código do corpo na janela ' +
        'Ferramentas) e interpreto de novo.', [COMPARAR]);
    }

    if (mode === 'capacitancia') {
      var cf = parseMicroFarads(raw);
      var expUf = num(opts.expected);
      if (cf.open || (cf.uf != null && cf.uf <= 0))
        return verdict('ruim', 'Capacitância zero/aberto',
          'Sem capacitância mensurável: capacitor aberto, seco de vez ' +
          'ou abaixo do piso do medidor (pF pequeno some em cabo ' +
          'longo).', [LEVANTAR,
          'MLCC trincado abre sem marca visível: troca de diagnóstico ' +
            'com igual resolve a dúvida.']);
      if (cf.uf == null)
        return verdict('inconclusivo', 'Não entendi a leitura',
          'Digite como no visor: 100nF · 2,2uF · 10u · 470pF.', []);
      if (expUf != null && expUf > 0) {
        var ratio = cf.uf / expUf;
        if (ratio >= 0.75 && ratio <= 1.35)
          return verdict('ok', 'Capacitância dentro do esperado',
            fmtUf(cf.uf) + ' × nominal ' + fmtUf(expUf) + ' (' +
            fmt(ratio * 100, 0) + '%): dentro da tolerância típica ' +
            '(±20% e MLCC perde capacitância sob tensão DC — o ' +
            'medidor lê sem polarização, na placa pode ser menos).', [
            'Capacitância boa não prova ESR bom: eletrolítico seco ' +
              'mantém µF e perde no ESR. Meça o ESR também.']);
        if (ratio < 0.75 && ratio >= 0.4)
          return verdict('suspeito', 'Capacitância baixa — secando',
            fmtUf(cf.uf) + ' × nominal ' + fmtUf(expUf) + ' (' +
            fmt(ratio * 100, 0) + '%): capacitor perdendo valor ' +
            '(eletrolítico secando, MLCC degradado). Em fonte, isso ' +
            'vira ripple e instabilidade.', [
            'Troque por igual (µF e tensão ≥) e compare o ripple/' +
              'comportamento.', LEVANTAR]);
        if (ratio < 0.4)
          return verdict(naPlaca ? 'suspeito' : 'ruim',
            'Capacitância muito abaixo do nominal',
            fmtUf(cf.uf) + ' × nominal ' + fmtUf(expUf) + ' (' +
            fmt(ratio * 100, 0) + '%): capacitor morto' +
            (naPlaca ? ' ou medição na placa enganada por paralelo.' : '.'),
            [LEVANTAR, 'Confira ESR e fuga antes de reutilizar em ' +
              'outra placa.']);
        return verdict('suspeito', 'Capacitância acima do nominal',
          fmtUf(cf.uf) + ' × nominal ' + fmtUf(expUf) + ' (' +
          fmt(ratio * 100, 0) + '%): nominal lido errado, paralelo na ' +
          'placa somando, ou fuga enganando o medidor.', [
          'Confira o código/valor no corpo e meça fora da placa.',
          'Fuga alta também aparece como ESR estranho e aquecimento.']);
      }
      return verdict('inconclusivo', 'Leitura registrada — falta o nominal',
        fmtUf(cf.uf) + ' lidos. Informe o nominal (µF) p/ eu julgar ' +
        'a perda. E lembre: µF bom com ESR alto continua ruim em fonte.',
        [COMPARAR]);
    }

    if (mode === 'esr') {
      var eo = parseOhms(raw);
      if (eo.open)
        return verdict('ruim', 'ESR aberto/infinito',
          'OL no ESR: capacitor aberto ou seco de vez.', [LEVANTAR]);
      if (eo.ohms == null)
        return verdict('inconclusivo', 'Não entendi a leitura',
          'Digite o ESR como no visor: 0,08 · 1,2 · 15.', []);
      if (eo.ohms <= 0.3)
        return verdict('ok', 'ESR baixo — saudável p/ fonte',
          fmtOhms(eo.ohms) + ': típico de MLCC, polímero ou ' +
          'eletrolítico grande bom. ESR ideal depende do tipo/tamanho: ' +
          'compare com igual novo quando der.', [
          'ESR bom não prova capacitância: confira os µF também.']);
      if (eo.ohms <= 1.5)
        return verdict('inconclusivo', 'ESR intermediário — depende da peça',
          fmtOhms(eo.ohms) + ': normal p/ eletrolítico pequeno de ' +
          'sinal, alto p/ capacitor de saída de fonte (que pede ' +
          '<0,3 Ω). O contexto decide.', [COMPARAR,
          'Na saída de buck, ESR nessa faixa já gera ripple visível ' +
            'no osciloscópio.']);
      if (eo.ohms <= 5)
        return verdict('suspeito', 'ESR alto — capacitor cansado',
          fmtOhms(eo.ohms) + ': em fonte isso é capacitor secando ' +
          '(ripple, aquecimento, instabilidade sob carga).', [
          'Troque por igual de baixo ESR e compare o ripple.',
          LEVANTAR]);
      return verdict('ruim', 'ESR altíssimo — capacitor morto p/ fonte',
        fmtOhms(eo.ohms) + ': seco/aberto na prática. Pode até medir ' +
        'µF no capacímetro e mesmo assim não filtrar nada.', [
        'Troque e confira os vizinhos do mesmo rail: secam em grupo.']);
    }
    return verdict('inconclusivo', 'Modo não reconhecido', '', []);
  }

  /* Guia de teste por tipo: onde pôr as pontas e as armadilhas. */
  var GUIDES = {
    diodo: { title: 'Diodo comum',
      steps: ['Placa desligada e descarregada. Modo diodo.',
        'Vermelha no ânodo, preta no cátodo (faixa): 0,4–0,8 V.',
        'Inverta: OL. Conduziu nos dois = curto/fuga.'],
      pitfalls: ['Na placa, bobina/MOSFET em paralelo finge curto.',
        'Diodo passa no multímetro e abre sob corrente: sob carga, ' +
          'queda alta = cansado.'] },
    schottky: { title: 'Diodo Schottky',
      steps: ['Modo diodo: direta 0,12–0,5 V (bem menor que silício).',
        'Reverso: OL (fuga pequena em Schottky de potência é comum).'],
      pitfalls: ['Não troque Schottky por silício comum em fonte: a ' +
          'queda maior vira calor e muda a regulação.',
        'Schottky em curto é causa clássica de rail morto.'] },
    led: { title: 'LED',
      steps: ['Modo diodo, vermelha no ânodo: vermelho ~1,8 V, ' +
          'branco/azul ~3 V — e ele pode acender fraquinho.',
        'OL em LED branco pode ser só o multímetro sem tensão.'],
      pitfalls: ['Backlight em série: um LED aberto apaga a fileira.',
        'LED que acende no teste pode estar fraco sob corrente.'] },
    zener: { title: 'Zener / TVS',
      steps: ['Direta igual diodo comum: 0,4–0,8 V.',
        'Reverso no multímetro: OL é o normal (ele não alcança o Vz).',
        'TVS bidirecional: OL nos dois sentidos e está bom.'],
      pitfalls: ['TVS em curto na entrada é proteção que atuou: ache a ' +
          'sobretensão antes de só trocar.',
        'P/ provar o Vz, fonte com resistor série e subir devagar.'] },
    mosfet: { title: 'MOSFET',
      steps: ['Diodo de corpo: canal N conduz vermelha no source → ' +
          'preta no dreno (0,35–0,8 V); canal P, ao contrário.',
        'Gate × source e gate × dreno: OL nos dois sentidos.',
        'Armar: toque o gate com a vermelha (carrega) e meça ' +
          'dreno-source: cai p/ perto de zero; curto gate-source desarma.'],
      pitfalls: ['Dreno-source ~0 nos dois sentidos fora da placa = ' +
          'curto. Na placa pode ser a bobina/rail em paralelo.',
        'Gate furado derruba o driver: confira resistor de gate e CI.',
        'Dual MOSFET e MOSFET com proteção interna fogem do padrão: ' +
          'datasheet manda.'] },
    bjt: { title: 'Transistor bipolar',
      steps: ['Base-emissor e base-coletor: 0,55–0,85 V num sentido só.',
        'Coletor-emissor: OL nos dois sentidos (sem base acionada).',
        'NPN conduz com vermelha na base; PNP, com preta na base.'],
      pitfalls: ['Transistor com resistor interno (digital) não segue ' +
          'a leitura simples.',
        'hFE baixo não aparece no modo diodo: sob carga ele entrega.'] },
    resistor: { title: 'Resistor',
      steps: ['Leia o nominal no código do corpo (janela Ferramentas).',
        'Meça e compare: ±5% ok. Na placa a leitura só abaixa ' +
          '(paralelo) — acima do nominal soldado já é suspeito real.'],
      pitfalls: ['Shunt/jumper 0 Ω mede ~0 de propósito.',
        'Resistor aberto/derivado é vítima: ache a sobrecarga.'] },
    capacitor: { title: 'Capacitor',
      steps: ['Descarregue antes (principalmente eletrolítico grande).',
        'Capacitância × nominal: abaixo de ~75% já é secando.',
        'ESR: saída de fonte pede <0,3 Ω; eletrolítico pequeno de ' +
          'sinal tolera ~1 Ω. µF bom + ESR alto = ruim em fonte.'],
      pitfalls: ['MLCC em curto é causa nº 1 de rail em curto — e ' +
          'trincado abre sem marca.',
        'MLCC perde capacitância sob tensão DC: no medidor lê maior ' +
          'que na placa trabalhando.',
        'Polaridade/tensão do substituto: tensão igual ou maior.'] },
    indutor: { title: 'Indutor / bobina',
      steps: ['Resistência DC: frações de ohm a poucos ohms (fonte).',
        'OL = aberto/solda trincada.'],
      pitfalls: ['Espira em curto não muda o DC: esquenta sob carga e ' +
          'o buck perde eficiência/ripple sobe.',
        'Bobina aberta pode ser vítima de curto depois dela.'] },
    fusivel: { title: 'Fusível',
      steps: ['Continuidade/resistência: perto de 0 Ω íntegro, OL aberto.',
        'Com a placa ligada: tensão dos dois lados; queda = resistivo.'],
      pitfalls: ['Fusível aberto é sintoma: meça o rail p/ GND antes ' +
          'de repor e energizar.',
        'PTC rearmável mede ohms mesmo bom. Nunca jumper em fusível ' +
          'de entrada.'] }
  };
  function guideFor(type) { return GUIDES[type] || null; }

  /* Tipo provável pelo designador (PQ, PD, PR… e também Q, D, R…). */
  function typeForRefdes(name, value) {
    var n = upper(name).replace(/[^A-Z]/g, '');
    var v = upper(value);
    if (/LED/.test(n) || /LED/.test(v)) return 'led';
    var core = n.replace(/^P/, '');
    if (/^Q/.test(core) || /^FET/.test(core)) return 'mosfet';
    if (/^ZD/.test(core) || /^TVS/.test(core)) return 'zener';
    if (/^D/.test(core)) return /SCHOTTKY|SS\d|BAT\d|MBR/.test(v)
      ? 'schottky' : 'diodo';
    if (/^R/.test(core)) return 'resistor';
    if (/^C/.test(core) || /^EC/.test(core)) return 'capacitor';
    if (/^L/.test(core)) return 'indutor';
    if (/^F/.test(core)) return 'fusivel';
    if (/^TR/.test(core) || /^T/.test(core)) return 'bjt';
    return null;
  }
  /* Nominal provável a partir do valor do arquivo (10K, 100n, 2.2u…). */
  function expectedFromValue(type, value) {
    if (!value) return '';
    var v = String(value).trim();
    if (type === 'resistor' || type === 'indutor') {
      var ro = parseOhms(v.replace(/\s*(ohm|Ω).*$/i, ''));
      return ro.ohms != null && !ro.open ? String(ro.ohms) : '';
    }
    if (type === 'capacitor') {
      var cf = parseMicroFarads(v);
      return cf.uf != null && !cf.open ? String(cf.uf) : '';
    }
    return '';
  }

  /* ---------- osciloscópio ---------- */
  var SIGNALS = {
    'buck-lx': { label: 'LX/SW do buck (nó da bobina)',
      shape: 'Quadrada entre ~0 V e VIN, com ringing curto nas bordas',
      freq: '100 kHz – 1,5 MHz típico (primárias ~300–500 kHz)',
      amp: 'Amplitude ≈ VIN; duty ≈ Vout/Vin',
      probe: 'Ponta 10×, terra curto no GND perto do CI. Não use ' +
        'jacaré longo: o ringing vira mentira.' },
    'cristal-32768': { label: 'Cristal 32,768 kHz (RTC/EC)',
      shape: 'Senoide pequena e limpa',
      freq: '32,768 kHz exatos',
      amp: '0,2–1,5 Vpp típico num dos pinos',
      probe: 'Ponta 10× de alta impedância: ponta 1× pode parar o ' +
        'oscilador — se sumiu ao encostar, era a ponta.' },
    'cristal-mhz': { label: 'Cristal de MHz (EC/PCH/LAN…)',
      shape: 'Senoide (ou quadrada depois do buffer)',
      freq: '12 / 24 / 25 / 48 MHz típicos, conforme o CI',
      amp: '0,5–3,3 Vpp conforme o ponto',
      probe: 'Ponta 10×; meça num pino só e compare com o valor ' +
        'gravado no corpo do cristal.' },
    'spi-clk': { label: 'CLK da BIOS SPI',
      shape: 'Rajadas de quadrada 0–3,3 V (ou 0–1,8 V), parado entre elas',
      freq: '1–50 MHz nas rajadas',
      amp: '0 a VCC do chip (3,3 V ou 1,8 V)',
      probe: 'Rajadas ao ligar e depois silêncio é normal. CLK sem ' +
        'parar = CPU/EC em loop relendo a BIOS.' },
    'smbus': { label: 'SMBus / I2C (SCL/SDA — bateria, charger)',
      shape: 'Quadrada com subida lenta (pull-up), rajadas curtas',
      freq: '10–400 kHz (SMBus comum: 100 kHz)',
      amp: '0 a 3,3 V ou 5 V, conforme o barramento',
      probe: 'Linha travada em baixo = algum escravo segurando o ' +
        'barramento; travada em alto sem rajada = mestre não fala.' },
    'ripple': { label: 'Ripple do rail (saída da fonte)',
      shape: 'Serrinha/ondulação na frequência do buck sobre o DC',
      freq: 'Mesma do chaveamento',
      amp: 'Saudável: até ~1% do rail em mVpp (3,3 V → ~33 mVpp)',
      probe: 'Acoplamento AC, ponta 10×, terra curto (mola de terra). ' +
        'Jacaré longo inventa ripple que não existe.' },
    'reset': { label: 'Reset (PLTRST#, RSMRST#, EC_RST…)',
      shape: 'Sobe uma vez p/ o nível lógico e fica',
      freq: 'Evento único na partida',
      amp: '0 → 3,3 V (típico)',
      probe: 'Reset oscilando/pulsando = sequência reiniciando: ' +
        'alguma alimentação ou PG caindo em loop.' },
    'pwm-fan': { label: 'PWM do ventilador (4 fios)',
      shape: 'Quadrada 0–5 V (ou 0–3,3 V)',
      freq: '~25 kHz padrão Intel (21–28 kHz)',
      amp: 'Duty = velocidade pedida',
      probe: 'Sem PWM e ventilador no máximo pode ser modo DC/fallback; ' +
        'confira também o fio do tacômetro (pulsos ao girar).' },
    'pcie-clock': { label: 'Clock PCIe (diferencial 100 MHz)',
      shape: 'Diferencial senoidal/quadrada suave, par complementar',
      freq: '100 MHz',
      amp: '0,6–1,0 Vpp diferencial típico',
      probe: 'Ponta comum não mede diferencial direito: sem ponta ' +
        'diferencial, o que você vê é só pista de presença.' }
  };
  /* Frequência: "450kHz" "32,768k" "24MHz" "100000" → Hz. */
  function parseHz(raw) {
    var s = String(raw == null ? '' : raw).trim().toLowerCase()
      .replace(',', '.').replace(/\s*hz$/, '');
    var m = s.match(/^(\d+(?:\.\d+)?)\s*([kmg])?$/); // v25.35: '1.2.3' não é frequência
    if (!m) return null;
    var v = parseFloat(m[1]);
    if (!isFinite(v) || v <= 0) return null;
    return v * (m[2] === 'k' ? 1e3 : m[2] === 'm' ? 1e6 :
      m[2] === 'g' ? 1e9 : 1);
  }
  function fmtHz(hz) {
    if (hz == null || !isFinite(hz)) return '—';
    if (hz >= 1e6) return fmt(hz / 1e6) + ' MHz';
    if (hz >= 1e3) return fmt(hz / 1e3) + ' kHz';
    return fmt(hz, 0) + ' Hz';
  }
  /* Período → frequência: "2,2us" "41,7ns" "30,5us" → Hz. */
  function freqFromPeriod(raw) {
    var s = String(raw == null ? '' : raw).trim().toLowerCase()
      .replace(',', '.').replace(/µ/g, 'u');
    var m = s.match(/^(\d+(?:\.\d+)?)\s*(ns|us|ms|s)?$/);
    if (!m) return null;
    var v = parseFloat(m[1]);
    if (!isFinite(v) || v <= 0) return null;
    var sec = v * ({ ns: 1e-9, us: 1e-6, ms: 1e-3, s: 1 }[m[2] || 'us']);
    return 1 / sec;
  }
  function buckDuty(vin, vout) {
    vin = num(vin); vout = num(vout);
    if (vin == null || vout == null || vin <= 0 || vout < 0 || vout >= vin)
      return null;
    return vout / vin * 100;
  }
  /* opts: { signal, freq, period, amp, vin, vout, rippleMv } */
  function interpretScope(opts) {
    opts = opts || {};
    var sig = SIGNALS[opts.signal] ? opts.signal : 'buck-lx';
    var info = SIGNALS[sig];
    var hz = parseHz(opts.freq);
    if (hz == null && opts.period) hz = freqFromPeriod(opts.period);
    var amp = num(opts.amp);
    var duty = buckDuty(opts.vin, opts.vout);
    var base = { signal: sig, info: info, hz: hz, duty: duty };
    function out(status, title, detail, next) {
      var v = verdict(status, title, detail, next);
      v.signal = sig; v.info = info; v.hz = hz; v.duty = duty;
      return v;
    }
    if (sig === 'ripple') {
      var mv = num(opts.rippleMv);
      var rail = num(opts.vout);
      if (mv != null && mv < 0)
        return out('inconclusivo', 'Ripple negativo não existe',
          'Ripple é amplitude (mVpp, sempre ≥ 0): confira o valor ' +
          'digitado — sinal negativo costuma ser o DC do rail, não o ' +
          'ripple em AC.', [info.probe]);
      if (mv == null)
        return out('sem-leitura', 'Sem leitura de ripple ainda',
          'Meça em AC com terra curto e digite o mVpp. Esperado: ' +
          info.amp + '.', [info.probe]);
      if (rail != null && rail > 0) {
        var pctR = mv / (rail * 1000) * 100;
        if (pctR <= 1)
          return out('ok', 'Ripple saudável',
            fmt(mv, 0) + ' mVpp num rail de ' + fmt(rail) + ' V (' +
            fmt(pctR) + '%): dentro do saudável (~1%).', [info.probe]);
        if (pctR <= 3)
          return out('suspeito', 'Ripple alto — capacitor cansado?',
            fmt(mv, 0) + ' mVpp num rail de ' + fmt(rail) + ' V (' +
            fmt(pctR) + '%): acima do saudável. Suspeitos: capacitor ' +
            'de saída com ESR alto, bobina errada, carga pulsando.',
            ['Meça o ESR dos capacitores de saída desse rail.',
             info.probe]);
        return out('ruim', 'Ripple altíssimo — fonte sofrendo',
          fmt(mv, 0) + ' mVpp num rail de ' + fmt(rail) + ' V (' +
          fmt(pctR) + '%): regulação comprometida — instabilidade, ' +
          'reset e aquecimento vêm junto.',
          ['Capacitores de saída (ESR), solda da bobina e MOSFETs ' +
             'desse buck, nessa ordem.', info.probe]);
      }
      return out(mv <= 50 ? 'ok' : mv <= 150 ? 'suspeito' : 'ruim',
        'Ripple de ' + fmt(mv, 0) + ' mVpp',
        'Sem a tensão do rail julgo pelo absoluto: até ~50 mVpp ' +
        'costuma ser são em rail baixo; acima de 150 mVpp é problema ' +
        'em quase qualquer rail de notebook. Informe o rail p/ o %.' ,
        [info.probe]);
    }
    if (hz == null && amp == null)
      return out('sem-leitura', 'Sem leitura ainda',
        'Esperado em ' + info.label + ': ' + info.shape + '; ' +
        info.freq + '; ' + info.amp + '. Digite a frequência (ou o ' +
        'período) e a amplitude que você viu.', [info.probe]);
    var faixasHz = {
      'buck-lx': [8e4, 2e6], 'cristal-32768': [32000, 33500],
      'cristal-mhz': [1e6, 6e7], 'spi-clk': [5e5, 6e7],
      'smbus': [5e3, 5e5], 'pwm-fan': [15000, 40000],
      'pcie-clock': [9e7, 1.1e8], 'reset': null
    };
    var fx = faixasHz[sig];
    if (sig === 'reset' && amp != null && amp < 0.5)
      return out('suspeito', 'Reset não subiu',
        'Amplitude de ' + fmt(amp) + ' V: o reset ficou em nível ' +
        'baixo — alguma alimentação/PG anterior não chegou, ou o ' +
        'EC/PCH está segurando. Esperado: ' + info.amp + '.',
        [info.probe]);
    if (sig === 'reset')
      return out('inconclusivo', 'Reset é evento, não frequência',
        'O certo é subir uma vez e ficar em nível alto. Pulsando/' +
        'oscilando = sequência reiniciando em loop (alimentação ou ' +
        'PG caindo). Use trigger único (single) na borda de subida.',
        [info.probe,
         'Cruze com a janela Energização: consumo ciclando combina ' +
           'com reset em loop.']);
    if (hz != null && fx && (hz < fx[0] || hz > fx[1]))
      return out('suspeito', 'Frequência fora do esperado: ' + fmtHz(hz),
        'Esperado ' + info.freq + '. Fora da faixa pode ser: ponto ' +
        'errado de medição, harmônico/aliasing da ponta, ou o circuito ' +
        'realmente fora (clock errado = CI não parte ou parte torto).',
        [info.probe,
         'Confira a base de tempo e se a ponta está em 10× com o ' +
           'osciloscópio também em 10×.']);
    var extra = '';
    if (sig === 'buck-lx' && duty != null)
      extra = ' Duty esperado ≈ ' + fmt(duty, 0) + '% (' +
        fmt(num(opts.vout)) + ' V de ' + fmt(num(opts.vin)) +
        ' V): pulso estreito em rail baixo é normal, não é defeito.';
    if (sig === 'buck-lx' && amp != null && num(opts.vin) != null &&
        amp < num(opts.vin) * 0.7)
      return out('suspeito', 'LX não chega no VIN',
        'Amplitude de ' + fmt(amp) + ' V com VIN de ' +
        fmt(num(opts.vin)) + ' V: MOSFET de alta não satura, driver ' +
        'fraco (bootstrap) ou medição com terra longo achatando.' + extra,
        ['Confira o capacitor de bootstrap e o resistor de gate.',
         info.probe]);
    /* Amplitude também julga (v25.35): antes só o LX×VIN era
     * conferido — 0 V ou 19 V num SMBus passava como "ok" se a
     * frequência estivesse certa. Faixas folgadas em volta do
     * esperado de cada sinal (info.amp). */
    if (amp != null && amp < 0)
      return out('inconclusivo', 'Amplitude negativa não existe',
        'Amplitude é Vpp (sempre ≥ 0): confira o valor digitado.',
        [info.probe]);
    if (amp != null && amp <= 0.02)
      return out('ruim', 'Sem amplitude: sinal ausente',
        'Frequência sem amplitude não é sinal: ' + fmt(amp) +
        ' Vpp em ' + info.label + ' é linha parada (ou ponta/terra ' +
        'sem contato). Esperado: ' + info.amp + '.', [info.probe]);
    var faixasAmp = {
      'cristal-32768': [0.05, 2.5], 'cristal-mhz': [0.15, 4],
      'spi-clk': [0.8, 3.8], 'smbus': [1.2, 5.6],
      'pwm-fan': [1.2, 5.6], 'pcie-clock': [0.15, 1.8]
    };
    var fa = faixasAmp[sig];
    if (amp != null && fa && (amp < fa[0] || amp > fa[1]))
      return out('suspeito', 'Amplitude fora do esperado: ' +
        fmt(amp) + ' Vpp',
        'Esperado em ' + info.label + ': ' + info.amp + '. Amplitude ' +
        (amp < fa[0] ? 'baixa demais: oscilador fraco, carga da ponta ' +
          '(1× em vez de 10×) ou pull-up fraco.' :
          'alta demais: ponto errado de medição, ponta em 1× com o ' +
          'osciloscópio em 10×, ou tensão errada no barramento.'),
        [info.probe]);
    if (sig === 'buck-lx' && amp != null && num(opts.vin) != null &&
        amp > num(opts.vin) * 1.35)
      return out('suspeito', 'LX acima do VIN',
        'Amplitude de ' + fmt(amp) + ' V com VIN de ' +
        fmt(num(opts.vin)) + ' V: ringing forte de terra longo ou ' +
        'VIN informado errado — LX não passa do VIN de forma limpa.' +
        extra, [info.probe]);
    return out('ok', 'Sinal dentro do esperado' +
        (hz != null ? ': ' + fmtHz(hz) : ''),
      info.shape + '; ' + info.freq + '; ' + info.amp + '.' + extra +
      ' Sinal presente prova que o bloco oscila/comunica — não prova ' +
      'que o dado/nível está certo.',
      [info.probe]);
  }

  /* ---------- registro por placa ---------- */
  function sanitizeLog(raw) {
    var arr = raw;
    if (typeof raw === 'string') {
      try { arr = JSON.parse(raw); } catch (e) { arr = []; }
    }
    if (!Array.isArray(arr)) return [];
    return arr.filter(function (e) { return e && typeof e === 'object'; })
      .map(function (e) {
        return {
          when: String(e.when || '').slice(0, 40),
          part: String(e.part || '').slice(0, 40),
          type: TYPES[e.type] ? e.type : 'diodo',
          mode: MODES[e.mode] ? e.mode : 'diodo',
          context: e.context === 'fora' ? 'fora' : 'placa',
          reading: String(e.reading || '').slice(0, 30),
          reverse: String(e.reverse || '').slice(0, 30),
          expected: String(e.expected || '').slice(0, 30),
          status: ['ok', 'suspeito', 'ruim', 'inconclusivo']
            .indexOf(e.status) !== -1 ? e.status : 'inconclusivo',
          note: String(e.note || '').slice(0, 200)
        };
      }).filter(function (e) { return e.reading; }).slice(-200);
  }
  function logSummary(log) {
    log = sanitizeLog(log);
    var s = { count: log.length, ok: 0, suspeito: 0, ruim: 0,
              inconclusivo: 0 };
    log.forEach(function (e) { s[e.status]++; });
    return s;
  }
  function report(fileName, log, when) {
    log = sanitizeLog(log);
    var sum = logSummary(log);
    var lines = [
      'BoardViewer Plus — teste de peças',
      'Placa: ' + (fileName || '(sem placa aberta)'),
      'Data: ' + (when || ''),
      'Testes: ' + sum.count + ' (' + sum.ok + ' ok, ' + sum.suspeito +
        ' suspeito(s), ' + sum.ruim + ' condenado(s), ' +
        sum.inconclusivo + ' inconclusivo(s))',
      ''
    ];
    if (!log.length) lines.push('Nenhum teste registrado.');
    log.forEach(function (e, i) {
      var v = interpret(e);
      lines.push((i + 1) + '. ' + (e.part || '(sem designador)') + ' — ' +
        TYPES[e.type].label + ' · ' + MODES[e.mode] + ' · ' +
        CONTEXTS[e.context]);
      lines.push('   Leitura: ' + e.reading +
        (e.reverse ? ' / reverso ' + e.reverse : '') +
        (e.expected ? ' · nominal ' + e.expected : '') +
        ' → ' + v.title);
      if (e.note) lines.push('   Nota: ' + e.note);
      if (e.when) lines.push('   Quando: ' + e.when);
    });
    lines.push('');
    lines.push('Leitura na placa é pista (paralelo muda o número); ' +
      'quem condena é a peça fora ou um terminal levantado.');
    return lines.join('\n');
  }

  return {
    TYPES: TYPES, MODES: MODES, CONTEXTS: CONTEXTS, GUIDES: GUIDES,
    SIGNALS: SIGNALS,
    isOpen: isOpen, parseDrop: parseDrop, parseOhms: parseOhms,
    parseMicroFarads: parseMicroFarads, fmtOhms: fmtOhms, fmtUf: fmtUf,
    interpret: interpret, guideFor: guideFor, typeForRefdes: typeForRefdes,
    expectedFromValue: expectedFromValue,
    parseHz: parseHz, fmtHz: fmtHz, freqFromPeriod: freqFromPeriod,
    buckDuty: buckDuty, interpretScope: interpretScope,
    sanitizeLog: sanitizeLog, logSummary: logSummary, report: report
  };
});
