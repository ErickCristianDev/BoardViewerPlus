/* BoardViewer Plus — tensão esperada por peça/pino (código original, v25.09)
 * Pedido do Erick: "consegue deixar em cada peça quantos volts tem
 * que se ter?" Lógica pura, sem DOM: roda no navegador
 * (window.BoardVolts) e no Node (testes).
 *
 * Como funciona: a tensão é INFERIDA do nome da rede de cada pino —
 * +3V3/3VALW = 3,3 V, +5V/5VALW = 5 V, VIN_19V = 19 V, GND = 0 V,
 * sinal de controle = nível lógico típico (≈3,3 V, via
 * js/signals.js), feedback ≈0,6–0,8 V, clock/PWM = pulso.
 * Rede sem tensão no nome (VCC_GFXCORE, VCORE, B+, PPBUS…) NÃO ganha
 * número inventado: volta como "conferir no esquema/modelo".
 * Guia de bancada, não é o esquema oficial. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./signals.js'));
  else root.BoardVolts = factory(root.BoardSignals);
})(typeof self !== 'undefined' ? self : this, function (Signals) {
  'use strict';

  function upper(s) { return String(s || '').trim().toUpperCase(); }
  function fmtVolts(v) {
    if (v == null || !isFinite(v)) return '';
    return String(Math.round(v * 100) / 100).replace('.', ',')
      .replace(/,0$/, '') + ' V';
  }
  function shortVolts(v) { return fmtVolts(v).replace(' V', 'V'); }

  function isGround(u) {
    return /^(GND|AGND|DGND|PGND|SGND|GROUND|VSS|EARTH|CHASSIS)([_-].*)?$/.test(u) ||
      /[_-]GND$/.test(u);
  }

  /* Extrai a tensão escrita no nome: +3V3, 3D3V, 3.3V, VCC1V8,
   * PP5V, 12V_AUX, 1V05, -12V… e os apelidos de standby
   * (3VALW/3VSB/3VS = 3,3 V; 5VALW/5VSB = 5 V; VREG5 = 5 V,
   * VREG3 = 3,3 V). Retorna null quando o nome não diz o valor. */
  function voltageFromName(u) {
    var m;
    if (/(^|[^0-9A-Z])3V(ALW|SB|SUS|STBY|S)([^0-9A-Z]|$)/.test(u) ||
        /3VALW|VREG3(?![0-9])/.test(u)) return 3.3;
    if (/(^|[^0-9A-Z])5V(ALW|SB|SUS|STBY|S)([^0-9A-Z]|$)/.test(u) ||
        /5VALW|VREG5(?![0-9])/.test(u)) return 5;
    m = u.match(/(?:^|[^0-9])(-?)([0-9]{1,2})V([0-9]{1,2})(?![0-9])/) ||
        u.match(/(?:^|[^0-9])(-?)([0-9])D([0-9])V(?![0-9])/) ||
        u.match(/(?:^|[^0-9])(-?)([0-9]{1,2})[._]([0-9]{1,2})V(?![0-9])/) ||
        u.match(/(?:^|[^0-9])(-?)([0-9]{1,2})V(?![0-9])/);
    if (!m) return null;
    var v = parseFloat(m[2] + '.' + (m[3] || '0'));
    if (m[1] === '-') v = -v;
    return (v !== 0 && Math.abs(v) <= 60) ? v : null;
  }

  /* A rede parece alimentação mesmo sem número? (VCC, VCORE, B+…)
   * Sinal de controle já foi tratado antes; aqui é só p/ dizer
   * "é alimentação, valor conferir" em vez de fingir um número. */
  function looksLikeRail(u) {
    return /^(VCC|VDD|AVDD|DVDD|VOUT|VSYS|VREG|PPBUS|VBAT|B\+|DCBAT|VIN|DCIN)/.test(u) ||
      /(VCORE|GFXCORE|CPU_?V|CORE_?V|_ALW(_|$)|VALW|VSUS)/.test(u) ||
      /(^|_)(VCC|VDD)(_|$)/.test(u);
  }
  function isInput(u) {
    return /^(VIN|DCIN|DC_?JACK|ADAPTER|MAIN_?PWR|PWR_?IN)/.test(u) ||
      /(^|_)VIN(_|$)/.test(u);
  }
  function isSystemRail(u) {
    return /^(B\+|VBAT|PPBUS|VSYS|DCBAT)/.test(u);
  }

  /* Tensão esperada de UMA rede.
   * Retorna null (rede comum, sem tensão inferível) ou
   * { volts, label, short, kind, note }:
   *  volts = número quando o nome diz (senão null, sem inventar)
   *  label = texto p/ o Inspetor ("≈ 3,3 V", "lógico ≈3,3 V ativo"…)
   *  short = texto curto p/ a etiqueta na placa ("3,3V") ou ''
   *  kind  = gnd | rail | entrada | sistema | logic | signal */
  function netVoltage(net) {
    var u = upper(net);
    if (!u) return null;
    if (isGround(u))
      return { volts: 0, label: '0 V (GND, referência)', short: '0V',
               kind: 'gnd', note: '' };

    /* Sinal de controle primeiro: EN_3V/5V_PG/PLTRST# não são rail,
     * mesmo com tensão no nome (js/signals.js classifica). */
    var sig = Signals ? Signals.classifySignal(net) : null;
    if (sig) {
      if (sig.kind === 'feedback')
        return { volts: null, label: '≈0,6–0,8 V (feedback)',
                 short: '', kind: 'signal', note: sig.expected };
      if (sig.expectedVolts != null) {
        var when = sig.activeLevel === 'baixo'
          ? '≈3,3 V em repouso/liberado · 0 V ativo'
          : 'lógico ≈3,3 V quando ativo';
        return { volts: null, label: when, short: 'lóg. 3,3V',
                 kind: 'logic', note: sig.label };
      }
      return { volts: null, label: sig.expected,
               short: '', kind: 'signal', note: sig.label };
    }

    var v = voltageFromName(u);
    if (v != null)
      return { volts: v, label: '≈ ' + fmtVolts(v), short: shortVolts(v),
               kind: isInput(u) ? 'entrada' : 'rail', note: '' };
    if (isInput(u))
      return { volts: null, label: '≈19–20 V (entrada — conferir a fonte)',
               short: '19–20V', kind: 'entrada', note: '' };
    if (isSystemRail(u))
      return { volts: null,
               label: 'tensão do sistema B+ (fonte/bateria — conferir o modelo)',
               short: 'B+', kind: 'sistema', note: '' };
    if (looksLikeRail(u))
      return { volts: null,
               label: 'alimentação sem tensão no nome — conferir esquema/modelo',
               short: '', kind: 'rail', note: '' };
    return null;
  }

  /* Pinos de um componente com a tensão esperada de cada um. */
  function partPins(board, partIdx) {
    board = board || { parts: [], pins: [] };
    var out = [];
    (board.pins || []).forEach(function (pin, i) {
      if (pin.part !== partIdx) return;
      out.push({ pin: i, name: pin.name, net: pin.net || '',
                 info: netVoltage(pin.net) });
    });
    return out;
  }

  /* Resumo p/ a etiqueta junto da peça: tensões distintas dos pinos,
   * maior primeiro ("19V · 5V · 3,3V · 0V"). Sinal lógico só entra
   * quando a peça não tem nenhuma tensão de rail/GND conhecida —
   * senão a etiqueta vira poluição. Sem nada conhecido: ''. */
  function partSummary(board, partIdx) {
    var seen = {}, entries = [], hasLogic = false;
    partPins(board, partIdx).forEach(function (p) {
      var info = p.info;
      if (!info) return;
      if (info.kind === 'logic') { hasLogic = true; return; }
      if (!info.short || seen[info.short]) return;
      seen[info.short] = true;
      entries.push({ short: info.short, volts: info.volts, kind: info.kind });
    });
    entries.sort(function (a, b) {
      var av = a.volts == null ? -1 : a.volts;
      var bv = b.volts == null ? -1 : b.volts;
      return bv - av || a.short.localeCompare(b.short);
    });
    var shorts = entries.map(function (e) { return e.short; });
    if (!shorts.length && hasLogic) shorts = ['lóg. 3,3V'];
    if (!shorts.length) return '';
    if (shorts.length > 4)
      shorts = shorts.slice(0, 4).concat(['+' + (shorts.length - 4)]);
    return shorts.join(' · ');
  }

  /* LOD da etiqueta de volts na placa: some afastado p/ não poluir,
   * aparece quando a peça tem tamanho legível na tela; a selecionada
   * sempre mostra. bw/bh em px de tela. Retorna o tamanho da fonte
   * ou null (não desenhar). */
  function labelFont(bw, bh, selected, totalPins) {
    if (selected) return 11;
    var long = Math.max(bw || 0, bh || 0), short = Math.min(bw || 0, bh || 0);
    var minLong = totalPins > 9000 ? 84 : 56;
    if (long < minLong || short < 15) return null;
    return long >= 110 ? 11 : 10;
  }

  return {
    fmtVolts: fmtVolts, voltageFromName: voltageFromName,
    netVoltage: netVoltage, partPins: partPins,
    partSummary: partSummary, labelFont: labelFont
  };
});
