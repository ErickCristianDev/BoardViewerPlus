/* BoardViewer Plus — carga: adaptador, USB-C PD e bateria (v25.30)
 * Lógica pura, sem DOM: roda no navegador (window.BoardCharge) e no Node.
 * Junta as três frentes do serviço "não carrega":
 *  1) INTERPRETAR as medições do caminho de carga — tensão de entrada
 *     (jack 19/20 V, contrato USB-C PD 5/9/12/15/20 V, USB 5 V), tensão
 *     nos pinos CC1/CC2 (o divisor Rp da fonte × Rd de 5,1 kΩ da placa
 *     anuncia 0,5/1,5/3 A), sinal ACOK/ACPRN do charger, tensão da
 *     bateria por nº de células (2S/3S/4S) e corrente de carga — com
 *     veredito e próximo passo de cada leitura.
 *  2) ACHAR o caminho de carga NESTA placa: redes VBUS/CC/ACOK/ACDET/
 *     BATT/SMBus da bateria, CI charger e controlador PD pelo código,
 *     conectores (USB-C, jack DC, bateria) e fusível da entrada —
 *     clique seleciona na placa.
 *  3) GUIA de pinagem (USB-C 24 pinos, jack DC, conector de bateria) +
 *     CHECKLIST por sintoma (não carrega, carrega lento, desliga ao
 *     tirar da tomada, bateria não segura, conector esquenta, LED
 *     piscando) e REGISTRO de medições por placa com relatório TXT.
 * Honestidade: faixa típica de bancada, não especificação do
 * fabricante. Bateria de lítio inchada/perfurada não se mede nem se
 * carrega — isola e descarta no ponto certo. CC é pista do anúncio da
 * fonte; quem fecha o contrato PD é a negociação digital no CC. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardCharge = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function upper(s) { return String(s == null ? '' : s).trim().toUpperCase(); }
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v == null ? '' : v).trim()
      .replace(/^(-?\d{1,3}(?:\.\d{3})+),(\d+)(.*)$/, function (a, b, c, d) {
        return b.replace(/\./g, '') + '.' + c + d;
      }).replace(',', '.');
    if (!s) return null;
    // v25.31: '19500mV'/'850mA' valem milésimos, não 19500 V / 850 A
    var milli = /m[vVaA]$/.test(s);
    s = s.replace(/m?[vVaA]$/, '').trim();
    if (!/^-?\d+(?:\.\d+)?$/.test(s)) return null; // '19kV' não é 19 V
    var n = parseFloat(s);
    if (!isFinite(n)) return null;
    return milli ? n / 1000 : n;
  }
  function fmt(n, casas) {
    if (n == null || !isFinite(n)) return '—';
    var p = Math.pow(10, casas == null ? 2 : casas);
    return String(Math.round(n * p) / p).replace('.', ',');
  }

  var SOURCES = {
    'jack':   { label: 'Adaptador jack DC (19/20 V)', nominal: '19–20 V' },
    'pd':     { label: 'USB-C com Power Delivery (PD)', nominal: '5 → 9/12/15/20 V' },
    'usbc5':  { label: 'USB-C / USB 5 V (sem PD)', nominal: '5 V' },
    'celular':{ label: 'Celular/tablet 5 V (micro-USB ou USB-C)', nominal: '5 V' }
  };
  var SYMPTOMS = {
    'nao-carrega': 'Não carrega / LED de carga apagado',
    'carrega-lento': 'Carrega lento demais / % não sobe',
    'desliga-tomada': 'Só funciona na tomada (desliga ao tirar)',
    'nao-segura': 'Bateria não segura carga / cai rápido',
    'esquenta': 'Conector ou região do charger esquenta',
    'led-pisca': 'LED de carga piscando / erro de adaptador'
  };
  var ACOK_STATES = {
    '': 'Não medi / não sei',
    'alto': 'Alto (3,3 V ou pull-up ativo)',
    'baixo': 'Baixo (0 V)'
  };

  /* Contrato PD pela tensão no VBUS depois de plugar. */
  function pdContract(vin) {
    var v = num(vin);
    if (v == null) return null;
    if (v < 1) return { volts: 0, label: 'sem VBUS', status: 'ruim' };
    if (v >= 4.5 && v <= 5.6)
      return { volts: 5, label: 'só 5 V (sem contrato PD ou fonte 5 V)',
               status: 'suspeito' };
    var steps = [9, 12, 15, 20];
    for (var i = 0; i < steps.length; i++)
      if (Math.abs(v - steps[i]) <= steps[i] * 0.08)
        return { volts: steps[i], label: 'contrato PD de ' + steps[i] + ' V',
                 status: 'ok' };
    return { volts: v, label: 'tensão fora dos degraus PD (' + fmt(v) + ' V)',
             status: 'suspeito' };
  }

  /* CC do lado da placa (sink): fonte anuncia com Rp p/ 5 V, placa tem
   * Rd de 5,1 kΩ p/ GND. 56 kΩ→~0,42 V (padrão), 22 kΩ→~0,94 V (1,5 A),
   * 10 kΩ→~1,69 V (3 A). Só UM dos CC fica ativo (orientação do cabo);
   * o outro vira VCONN ou fica solto. */
  function ccAdvertised(v) {
    var n = num(v);
    if (n == null) return null;
    if (n < 0.12)
      return { amps: 0, status: 'ruim',
        label: 'CC ~0 V: sem anúncio — cabo/fonte não detectado, Rd de ' +
               '5,1 kΩ aberto ou CC em curto p/ GND' };
    /* Faixas vRd da especificação USB-C (v25.35): entre elas NÃO há
     * anúncio válido — antes 0,65/1,25/2,1 V passavam como ok. */
    if (n >= 0.25 && n <= 0.61)
      return { amps: 0.5, status: 'ok',
        label: 'anúncio padrão USB (~0,42 V, Rp 56 kΩ): até 500 mA sem PD' };
    if (n >= 0.70 && n <= 1.16)
      return { amps: 1.5, status: 'ok',
        label: 'anúncio 1,5 A (~0,94 V, Rp 22 kΩ)' };
    if (n >= 1.31 && n <= 2.04)
      return { amps: 3, status: 'ok',
        label: 'anúncio 3 A (~1,69 V, Rp 10 kΩ) — cabo bom p/ carga rápida' };
    return { amps: null, status: 'suspeito',
      label: 'CC fora das faixas de anúncio (' + fmt(n) + ' V; válidas: ' +
             '0,25–0,61 / 0,70–1,16 / 1,31–2,04 V): Rd errado/aberto, ' +
             'medindo o lado errado ou vazamento no controlador PD' };
  }

  /* Bateria Li-ion/LiPo por célula: tensão de repouso → estado aprox.
   * HV (high-voltage) carrega até 4,35–4,40 V/célula. */
  function battInfo(volts, cells) {
    var v = num(volts), c = Math.round(num(cells) || 0);
    if (v == null || c < 1 || c > 6) return null;
    var per = v / c;
    var level, status, pct;
    if (per < 2.5) { level = 'descarga profunda / proteção atuada';
      status = 'ruim'; pct = 0; }
    else if (per < 3.0) { level = 'praticamente vazia'; status = 'suspeito'; pct = 2; }
    else if (per < 3.45) { level = 'baixa'; status = 'suspeito'; pct = 10; }
    else if (per < 3.7) { level = 'carga baixa'; status = 'ok'; pct = 25; }
    else if (per < 3.9) { level = 'meia carga'; status = 'ok'; pct = 50; }
    else if (per < 4.05) { level = 'bem carregada'; status = 'ok'; pct = 75; }
    else if (per <= 4.28) { level = 'cheia (4,2 V/célula)'; status = 'ok'; pct = 100; }
    else if (per <= 4.45) { level = 'cheia HV (4,35–4,40 V/célula) ou sobrecarga leve';
      status = 'suspeito'; pct = 100; }
    else { level = 'SOBRECARGA — desconectar já'; status = 'ruim'; pct = 100; }
    return { volts: v, cells: c, perCell: per, level: level,
             status: status, pct: pct,
             fullVolts: 4.2 * c, emptyVolts: 3.0 * c };
  }

  var RANK = { ok: 0, 'sem-leitura': 0, suspeito: 1, inconclusivo: 1, ruim: 2 };
  function worst(list) {
    var w = 'ok';
    list.forEach(function (f) {
      if ((RANK[f.status] || 0) > (RANK[w] || 0)) w = f.status;
    });
    return w;
  }

  /* Interpreta o conjunto de medições do caminho de carga. */
  function interpret(input) {
    input = input || {};
    var source = SOURCES[input.source] ? input.source : 'pd';
    var vin = num(input.vin), cc1 = num(input.cc1), cc2 = num(input.cc2);
    var batt = battInfo(input.battV, input.cells);
    var chargeA = num(input.chargeA);
    var findings = [], next = [];
    function add(status, text) { findings.push({ status: status, text: text }); }

    var invalid = [];
    [['vin', 'tensão de entrada'], ['cc1', 'CC1'], ['cc2', 'CC2'],
     ['battV', 'tensão da bateria'], ['chargeA', 'corrente de carga']]
      .forEach(function (f) {
        var raw = input[f[0]];
        if (raw != null && String(raw).trim() !== '' && num(raw) == null)
          invalid.push(f[1] + ' ("' + String(raw).trim() + '")');
      });
    if (vin == null && cc1 == null && cc2 == null && !batt &&
        chargeA == null && !input.acok && !invalid.length)
      return { status: 'sem-leitura',
        title: 'Digite as medições do caminho de carga',
        detail: 'Comece pela tensão de entrada no conector (jack ou VBUS ' +
                'do USB-C) com a fonte plugada; depois CC1/CC2, ACOK, ' +
                'tensão da bateria e corrente de carga, conforme tiver.',
        findings: [], next: [] };

    if (invalid.length)
      add('inconclusivo', 'Medição inválida ignorada: ' +
        invalid.join(', ') + ' — confira o valor/unidade digitado ' +
        '(ex.: 19, 19V, 19500mV) e meça de novo.');

    /* --- entrada --- */
    if (vin != null) {
      if (source === 'jack') {
        if (vin >= 17.5 && vin <= 21.5)
          add('ok', 'Entrada ' + fmt(vin) + ' V: adaptador presente e na faixa.');
        else if (vin >= 12 && vin < 17.5) {
          add('suspeito', 'Entrada ' + fmt(vin) + ' V abaixo dos 19/20 V: ' +
            'fonte errada/fraca ou caindo sob carga.');
          next.push('Meça a fonte fora da placa e confira etiqueta (V e A); ' +
            'fonte que cai sob carga costuma ser cabo ou capacitor da fonte.');
        } else if (vin < 1) {
          add('ruim', 'Sem tensão na entrada: fonte, cabo, jack ou fusível ' +
            'da entrada abertos (ou curto derrubando a fonte).');
          next.push('Fonte fora da placa primeiro; depois continuidade do ' +
            'jack e do fusível de entrada; curto no rail de entrada se a ' +
            'fonte desarma ao plugar.');
        } else if (vin > 21.5) {
          add('ruim', 'Entrada ' + fmt(vin) + ' V ACIMA do esperado: fonte ' +
            'errada — risco p/ MOSFETs de entrada e charger. Desplugar.');
        } else {
          add('suspeito', 'Entrada ' + fmt(vin) + ' V estranha p/ jack de ' +
            'notebook: confira a fonte e onde mediu.');
        }
      } else if (source === 'pd') {
        var pc = pdContract(vin);
        add(pc.status, 'VBUS ' + fmt(vin) + ' V: ' + pc.label + '.');
        if (pc.status === 'suspeito' && pc.volts === 5) {
          next.push('Só 5 V = PD não negociou: confira CC1/CC2 (Rd de ' +
            '5,1 kΩ), solda do conector USB-C, controlador PD e se a ' +
            'fonte/cabo são PD de verdade (teste com outra fonte).');
        }
        if (pc.status === 'ruim')
          next.push('Sem VBUS: fonte/cabo, conector USB-C (pinos VBUS/GND) ' +
            'ou curto no VBUS derrubando a fonte.');
      } else {
        if (vin >= 4.6 && vin <= 5.5)
          add('ok', 'Entrada ' + fmt(vin) + ' V: 5 V presente.');
        else if (vin >= 1 && vin < 4.6) {
          add('suspeito', 'Entrada ' + fmt(vin) + ' V caindo: fonte fraca, ' +
            'cabo fino/longo ou consumo/curto puxando.');
          next.push('Troque fonte e cabo por conhecidos bons antes de ' +
            'condenar a placa; meça a corrente na fonte de bancada.');
        } else if (vin < 1) {
          add('ruim', 'Sem 5 V na entrada: fonte, cabo, conector ou ' +
            'fusível/proteção de entrada abertos.');
        } else {
          add('ruim', 'Entrada ' + fmt(vin) + ' V acima de 5,5 V: fonte ' +
            'errada ou PD negociando sem a placa pedir — desplugar.');
        }
      }
    }

    /* --- CC (USB-C) --- */
    if (source === 'pd' || source === 'usbc5') {
      var a1 = ccAdvertised(cc1), a2 = ccAdvertised(cc2);
      var act1 = a1 && a1.amps > 0, act2 = a2 && a2.amps > 0;
      /* CC ~0 com o outro lado ativo é o normal (orientação do cabo):
       * só é falha se NENHUM dos dois anuncia. */
      function addCc(label, v, a, otherActive) {
        if (!a) return;
        if (a.amps === 0 && otherActive)
          add('ok', label + ' ' + fmt(v) + ' V: lado inativo nesta ' +
            'orientação do cabo — normal.');
        else if (a.amps === 0 && cc1 != null && cc2 != null)
          add('ruim', label + ' ' + fmt(v) + ' V — ' + a.label + '.');
        else if (a.amps === 0)
          add('suspeito', label + ' ' + fmt(v) + ' V: pode ser o lado ' +
            'inativo — meça o outro CC ou vire o cabo antes de condenar.');
        else add(a.status, label + ' ' + fmt(v) + ' V — ' + a.label + '.');
      }
      addCc('CC1', cc1, a1, act2);
      addCc('CC2', cc2, a2, act1);
      if (act1 && act2)
        add('suspeito', 'CC1 e CC2 ativos ao mesmo tempo: só um deveria ' +
          'anunciar (o outro é VCONN/solto). Suspeitar de curto entre ' +
          'pinos do conector ou controlador PD.');
      if ((cc1 != null || cc2 != null) && !act1 && !act2 &&
          !(a1 && a1.status === 'suspeito') && !(a2 && a2.status === 'suspeito'))
        next.push('CC sem anúncio nos dois lados: vire o cabo (troca ' +
          'CC1×CC2), teste outro cabo/fonte e meça o Rd de 5,1 kΩ do ' +
          'CC p/ GND com a placa desligada.');
    }

    /* --- ACOK --- */
    if (input.acok === 'alto')
      add('ok', 'ACOK/ACPRN alto: o charger reconheceu o adaptador.');
    else if (input.acok === 'baixo') {
      if (vin != null && vin > 4)
        add('ruim', 'ACOK baixo COM tensão na entrada: o charger não ' +
          'reconheceu a fonte — divisor ACDET, pino de ID do adaptador ' +
          '(Dell/HP), MOSFETs de entrada ou o próprio charger.');
      else
        add('suspeito', 'ACOK baixo: sem entrada confirmada é o esperado; ' +
          'meça a entrada primeiro.');
      next.push('Confira ACDET (divisor da entrada), o ID do pino central ' +
        'se houver, e gate dos MOSFETs de entrada.');
    }

    /* --- bateria --- */
    if (batt) {
      add(batt.status, 'Bateria ' + fmt(batt.volts) + ' V (' + batt.cells +
        'S, ' + fmt(batt.perCell) + ' V/célula): ' + batt.level +
        ' (~' + batt.pct + '% em repouso). Cheia ≈ ' + fmt(batt.fullVolts) +
        ' V; vazia ≈ ' + fmt(batt.emptyVolts) + ' V.');
      if (batt.perCell < 2.5)
        next.push('Bateria em descarga profunda: muitos chargers recusam ' +
          'ou pré-carregam devagar. Não force carga rápida; se inchou, ' +
          'não carregue — descarte.');
      if (batt.perCell > 4.45)
        next.push('Sobrecarga: desplugue, isole a bateria e investigue o ' +
          'charger/feedback antes de qualquer novo teste.');
    }

    /* --- corrente de carga --- */
    if (chargeA != null && chargeA >= -0.01) { // negativo: cruzamento abaixo
      if (chargeA <= 0.01) {
        if (batt && batt.pct >= 95)
          add('ok', 'Corrente de carga ~0 com bateria cheia: terminou ' +
            '(charge complete) — normal.');
        else {
          add('ruim', 'Corrente de carga zero com bateria não cheia: ' +
            'charger não está carregando (sem ACOK, SMBus da bateria ' +
            'mudo, MOSFET de carga ou bateria recusando).');
          next.push('Confira ACOK, SCL/SDA da bateria (SMBus) e se a ' +
            'bateria é reconhecida; teste com bateria conhecida boa.');
        }
      } else if (chargeA < 0.3)
        add('suspeito', 'Carga de ' + fmt(chargeA) + ' A: pré-carga de ' +
          'bateria muito vazia, fim de carga (taper) ou limitação — ' +
          'observe se a % sobe em 15–30 min.');
      else if (chargeA <= 3.5)
        add('ok', 'Carga de ' + fmt(chargeA) + ' A: faixa normal de carga ' +
          'rápida de notebook/celular.');
      else
        add('suspeito', 'Carga de ' + fmt(chargeA) + ' A alta: confira se ' +
          'é a especificação do modelo e a temperatura do charger/bateria.');
    }

    /* --- cruzamentos (v25.35) --- */
    if (vin != null && vin < -0.5)
      add('ruim', 'Entrada NEGATIVA (' + fmt(vin) + ' V): polaridade ' +
        'invertida ou pontas trocadas — confira antes de energizar.');
    if (chargeA != null && chargeA < -0.01)
      add('suspeito', 'Corrente de carga negativa (' + fmt(chargeA) +
        ' A): pontas invertidas ou a bateria está DESCARREGANDO p/ a ' +
        'placa — não é carga.');
    /* Sem contrato PD (VBUS ~5 V), a potência que entra é limitada
     * pelo anúncio do CC: bateria recebendo muito mais que
     * VBUS × A anunciados não fecha — medição errada ou outra fonte. */
    if ((source === 'pd' || source === 'usbc5') && vin != null &&
        vin > 1 && vin <= 5.6 && chargeA != null && chargeA > 0 &&
        batt && batt.volts > 0) {
      var a1x = ccAdvertised(cc1), a2x = ccAdvertised(cc2);
      var announced = Math.max(a1x && a1x.amps || 0, a2x && a2x.amps || 0);
      if (announced > 0 && batt.volts * chargeA > vin * announced * 1.15)
        add('suspeito', 'Conta não fecha: bateria recebendo ~' +
          fmt(batt.volts * chargeA, 1) + ' W (' + fmt(batt.volts) +
          ' V × ' + fmt(chargeA) + ' A), mas o CC só anunciou ' +
          fmt(announced, 1) + ' A em ' + fmt(vin) + ' V (~' +
          fmt(vin * announced, 1) + ' W) sem contrato PD. Confira ' +
          'onde mediu a corrente e se o PD negociou mesmo.');
    }

    var status = worst(findings);
    var titles = {
      ok: 'Caminho de carga coerente',
      suspeito: 'Algo no caminho de carga está estranho',
      ruim: 'Falha no caminho de carga localizada'
    };
    return { status: status, title: titles[status] || titles.suspeito,
      detail: findings.length + ' medição(ões) interpretada(s) p/ ' +
        SOURCES[source].label + '.',
      findings: findings, next: next };
  }

  /* --- varredura do caminho de carga nesta placa --- */
  var NET_ROLES = [
    { id: 'vbus', label: 'VBUS / entrada USB-C',
      re: /VBUS|TYPE_?C.*(5V|PWR)|USBC.*PWR|USB_?C_?VBUS/ },
    { id: 'cc', label: 'CC1/CC2 (USB-C)',
      re: /(^|[^A-Z])CC[12]([^A-Z]|$)|_CC[12]_|CC[12]_PIN|TYPEC_CC/ },
    { id: 'acok', label: 'ACOK / ACDET / ID do adaptador',
      re: /ACOK|ACPRN|ACDET|ADP_?ID|AC_?ID|CHG_?OK|AC_?GOOD|ADAPTER_?ID/ },
    { id: 'smbus', label: 'SMBus da bateria (SCL/SDA)',
      re: /(BAT|CHG|SMB).*(SCL|SDA)|(SCL|SDA).*(BAT|CHG)/ },
    { id: 'batt', label: 'Bateria (BAT+/VBAT)',
      re: /(^|[^A-Z])(BATT?|VBAT)([^A-Z]|$)|BAT\+|BAT_?PWR|BATT_?P/ },
    { id: 'entrada', label: 'Entrada do adaptador (DCIN/VIN)',
      re: /DCIN|DC_?IN|VIN_?DC|ADP_?PWR|AC_?PWR|B\+|DCBATOUT/ }
  ];
  var CHARGER_RE = /\b(BQ24[0-9]{3}|BQ25[0-9]{3}|BQ24|ISL92[0-9]{2}|RT65[0-9]{2}|RT6575|MP27[0-9]{2}|SC88[0-9]{2}|SY82[0-9]{2}|OZ86[0-9]{2}|CHARGER)[A-Z]?\b/;
  var PD_RE = /\b(TPS659[0-9]{2}|CYPD[0-9]{4}|FUSB30[0-9]|STUSB[0-9]{3}|RT171[0-9]|ANX[0-9]{3}|VL10[0-9]|HD3SS[0-9]{4}|PI3USB[0-9]{4})[A-Z]?\b/;
  var CONN_RE = /USB[-_ ]?C|TYPE[-_ ]?C|DC[-_ ]?JACK|POWER[-_ ]?JACK|BATT(ERY)?[-_ ]?CONN|BAT[-_ ]?CONN/;

  function scanBoard(board) {
    var out = { nets: [], chargers: [], pdControllers: [],
                connectors: [], fuses: [] };
    if (!board) return out;
    var netsByPart = {}, netPins = {};
    (board.pins || []).forEach(function (pin) {
      if (!pin || !pin.net) return;
      netPins[pin.net] = (netPins[pin.net] || 0) + 1;
      if (pin.part == null || pin.part < 0) return;
      var list = netsByPart[pin.part] || (netsByPart[pin.part] = []);
      if (list.indexOf(pin.net) === -1) list.push(pin.net);
    });
    var nets = board.nets && board.nets.length ? board.nets
      : Object.keys(netPins).map(function (n) {
          return { name: n, pins: new Array(netPins[n]) }; });
    nets.forEach(function (n) {
      var name = typeof n === 'string' ? n : n && n.name;
      if (!name) return;
      var u = upper(name);
      for (var i = 0; i < NET_ROLES.length; i++) {
        if (NET_ROLES[i].re.test(u)) {
          out.nets.push({ name: name, role: NET_ROLES[i].id,
            roleLabel: NET_ROLES[i].label,
            pinCount: (n.pins || []).length || netPins[name] || 0 });
          break;
        }
      }
    });
    out.nets.sort(function (a, b) {
      return NET_ROLES.findIndex(function (r) { return r.id === a.role; }) -
             NET_ROLES.findIndex(function (r) { return r.id === b.role; }) ||
             b.pinCount - a.pinCount;
    });
    (board.parts || []).forEach(function (p, i) {
      if (!p) return;
      var text = upper([p.name, p.value, p.pkg, p.package, p.footprint]
        .filter(Boolean).join(' '));
      var entry = { index: i, name: p.name, value: String(p.value || ''),
                    nets: netsByPart[i] || [] };
      if (CHARGER_RE.test(text)) out.chargers.push(entry);
      else if (PD_RE.test(text)) out.pdControllers.push(entry);
      else if (CONN_RE.test(text) ||
               (/^(PJ|J|CN|CON)\d/.test(upper(p.name)) &&
                entry.nets.some(function (n) {
                  return /VBUS|DCIN|BATT/.test(upper(n)); })))
        out.connectors.push(entry);
      else if (/^(PF|F|FS)\d/.test(upper(p.name)) &&
               entry.nets.some(function (n) {
                 return /VBUS|DCIN|BATT|VIN/.test(upper(n)); }))
        out.fuses.push(entry);
    });
    return out;
  }

  /* --- guia de pinagem --- */
  var PINOUTS = [
    { id: 'usbc', title: 'USB-C (24 pinos) — o que medir',
      lines: [
        'VBUS (A4/A9/B4/B9): 5 V ao plugar; sobe p/ 9/12/15/20 V se o PD negociar. Curto VBUS×GND derruba a fonte.',
        'CC1 (A5) / CC2 (B5): anúncio da fonte — ~0,42 V (0,5 A), ~0,94 V (1,5 A), ~1,69 V (3 A) no lado da placa. Só um ativo por orientação.',
        'SBU1/SBU2 (A8/B8): uso alternativo (áudio/DisplayPort); curto aqui costuma ser conector danificado.',
        'D+ (A6/B6) e D− (A7/B7): USB 2.0; queda de diodo ~0,4–0,7 V p/ GND é o normal.',
        'Pares SS (TX/RX): USB 3.x/DP — não medir resistência com a placa energizada.',
        'GND (A1/A12/B1/B12) e carcaça: continuidade firme; solda fria da carcaça = mau contato intermitente.'
      ] },
    { id: 'jack', title: 'Jack DC de notebook',
      lines: [
        'Centro = positivo (19/20 V na maioria), carcaça = GND; pino central fino (Dell/HP) = ID do adaptador (1-Wire) — sem ID, carrega lento ou não carrega.',
        'Meça no jack com a fonte plugada e depois no fusível/MOSFET de entrada: queda grande = jack/solda ruim.',
        'Jack com folga ou pino torto: tensão some ao mexer no plugue — defeito mecânico, não eletrônico.'
      ] },
    { id: 'bateria', title: 'Conector da bateria',
      lines: [
        'Pinos típicos: BAT+ (tensão da bateria), GND, SCL/SDA (SMBus), TS/THERM (termistor ~10 kΩ p/ GND) e às vezes SYS_PRES/BAT_PRES.',
        'Sem SCL/SDA a placa pode ligar na tomada mas recusar carregar; sem TS, muitos chargers bloqueiam a carga.',
        'Meça BAT+ com a bateria plugada e a fonte fora: compare com a faixa por célula (2S≈7,4 V, 3S≈11,1 V, 4S≈14,8 V nominais).',
        'Bateria inchada: não medir sob carga, não carregar, não furar — isolar e descartar.'
      ] }
  ];

  /* --- checklist por sintoma --- */
  var CHECKLISTS = {
    'nao-carrega': [
      'Fonte/cabo conhecidos bons testados (e virar o cabo USB-C)',
      'Tensão de entrada medida no conector (jack ou VBUS)',
      'CC1/CC2 medidos (USB-C) ou ID do adaptador conferido (jack)',
      'Fusível e MOSFETs de entrada conferidos',
      'ACOK/ACPRN alto com a fonte plugada',
      'Bateria reconhecida (SMBus SCL/SDA + TS presentes)',
      'Teste com bateria conhecida boa / sem bateria (só tomada)'],
    'carrega-lento': [
      'Fonte com potência (W) suficiente p/ o modelo',
      'Contrato PD no degrau certo (não preso em 5 V)',
      'Cabo USB-C com e-marker p/ 5 A quando exigido (100 W)',
      'Temperatura da bateria/charger normal (throttling térmico)',
      'Bateria não está no fim de carga (taper acima de ~80%)',
      'Consumo da placa não está roubando a carga (uso pesado)'],
    'desliga-tomada': [
      'Tensão da bateria medida nos pinos do conector',
      'Conector da bateria firme, sem pino oxidado/torto',
      'MOSFET de descarga da bateria (BATFET) e seu gate',
      'Bateria reconhecida no SMBus (sem isso, corte de segurança)',
      'Teste com bateria conhecida boa'],
    'nao-segura': [
      'Carga completa medida (V/célula no fim da carga)',
      'Tempo de descarga anotado com uso leve conhecido',
      'Consumo em standby/suspensão medido (fuga na placa)',
      'Idade/ciclos da bateria (SMBus: full charge capacity × design)',
      'Sem aquecimento anormal em repouso'],
    'esquenta': [
      'Local exato do calor identificado (conector, charger, MOSFET)',
      'Corrente de carga medida × especificação',
      'Contatos do conector limpos e firmes (resistência de contato)',
      'Curto parcial no VBUS/entrada descartado (consumo sem bateria)',
      'Bateria sem inchaço e sem aquecer sozinha'],
    'led-pisca': [
      'Padrão do LED anotado (nº de piscadas = código do fabricante)',
      'Fonte original/correta testada (ID do adaptador)',
      'ACOK e ACDET medidos com a fonte plugada',
      'Bateria removida p/ isolar (pisca sem bateria?)',
      'Reset de EC (botão de reset / segurar power 30 s sem bateria)']
  };
  function checklistFor(symptom) {
    return (CHECKLISTS[symptom] || CHECKLISTS['nao-carrega']).slice();
  }
  function sanitizeChecks(raw) {
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch (e) { raw = null; }
    }
    var out = {};
    if (raw && typeof raw === 'object')
      Object.keys(SYMPTOMS).forEach(function (s) {
        if (Array.isArray(raw[s]))
          out[s] = raw[s].map(Boolean).slice(0, CHECKLISTS[s].length);
      });
    return out;
  }

  /* --- registro de medições por placa --- */
  function sanitizeLog(raw) {
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch (e) { raw = null; }
    }
    if (!Array.isArray(raw)) return [];
    return raw.filter(function (e) { return e && typeof e === 'object'; })
      .map(function (e) {
        return {
          when: String(e.when || ''),
          source: SOURCES[e.source] ? e.source : 'pd',
          symptom: SYMPTOMS[e.symptom] ? e.symptom : 'nao-carrega',
          vin: String(e.vin || ''), cc1: String(e.cc1 || ''),
          cc2: String(e.cc2 || ''), acok: ACOK_STATES[e.acok] ? e.acok : '',
          battV: String(e.battV || ''), cells: String(e.cells || ''),
          chargeA: String(e.chargeA || ''),
          status: ['ok', 'suspeito', 'ruim'].indexOf(e.status) >= 0
            ? e.status : interpret(e).status,
          note: String(e.note || '')
        };
      }).slice(-200);
  }
  function logSummary(log) {
    var s = { count: log.length, ok: 0, suspeito: 0, ruim: 0 };
    log.forEach(function (e) { if (s[e.status] != null) s[e.status]++; });
    return s;
  }
  function report(fileName, log, when) {
    var lines = ['BoardViewer Plus — medições de carga (adaptador/USB-C PD/bateria)',
      'Placa/arquivo: ' + (fileName || '(sem arquivo)'),
      'Gerado em: ' + (when || ''), ''];
    if (!log.length) lines.push('Nenhuma medição registrada.');
    log.forEach(function (e, i) {
      var v = interpret(e);
      lines.push((i + 1) + '. [' + e.status.toUpperCase() + '] ' +
        SOURCES[e.source].label + ' — ' + SYMPTOMS[e.symptom] +
        (e.when ? ' (' + e.when + ')' : ''));
      var med = [];
      if (e.vin) med.push('entrada ' + e.vin + ' V');
      if (e.cc1) med.push('CC1 ' + e.cc1 + ' V');
      if (e.cc2) med.push('CC2 ' + e.cc2 + ' V');
      if (e.acok) med.push('ACOK ' + e.acok);
      if (e.battV) med.push('bateria ' + e.battV + ' V' +
        (e.cells ? ' (' + e.cells + 'S)' : ''));
      if (e.chargeA) med.push('carga ' + e.chargeA + ' A');
      if (med.length) lines.push('   Medido: ' + med.join(' · '));
      v.findings.forEach(function (f) { lines.push('   - ' + f.text); });
      if (e.note) lines.push('   Nota: ' + e.note);
    });
    lines.push('', 'Faixas típicas de bancada, não especificação do fabricante.');
    return lines.join('\n');
  }

  return {
    SOURCES: SOURCES, SYMPTOMS: SYMPTOMS, ACOK_STATES: ACOK_STATES,
    PINOUTS: PINOUTS, CHECKLISTS: CHECKLISTS,
    num: num, fmt: fmt, pdContract: pdContract, ccAdvertised: ccAdvertised,
    battInfo: battInfo, interpret: interpret, scanBoard: scanBoard,
    checklistFor: checklistFor, sanitizeChecks: sanitizeChecks,
    sanitizeLog: sanitizeLog, logSummary: logSummary, report: report
  };
});
