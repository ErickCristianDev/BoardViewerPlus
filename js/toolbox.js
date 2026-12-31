/* BoardViewer Plus — caixa de ferramentas da bancada (v25.23)
 * Lógica pura (sem DOM): as consultas rápidas que o técnico faz toda
 * hora com a placa na mão —
 *  1. decodificar o código impresso no corpo da peça (resistor SMD
 *     3/4 dígitos, notação R, EIA-96, capacitor em pF, indutor em µH)
 *     e o caminho inverso (valor -> código, faixas de cor, série E
 *     mais próxima);
 *  2. código de cores de resistor (4/5/6 faixas) nos dois sentidos;
 *  3. guia de conectores (USB-C, USB-A, HDMI, eDP/LVDS, jack DC,
 *     bateria, ventilador, SATA, M.2, SO-DIMM, teclado, LAN, áudio,
 *     SD, RTC…): pinagem típica, o que esperar em cada pino, o que
 *     medir e o sintoma clássico — cruzado com as redes REAIS da
 *     placa aberta (quais redes/conectores dela casam com o guia);
 *  4. busca por valor/pacote na placa ("10u 25v", "100k", "0603"):
 *     achar todos os capacitores de 10 µF p/ tirar de uma doadora.
 * Guia de bancada: pinagem típica de referência, não substitui o
 * esquema da placa. Roda no navegador (window.BoardToolbox) e no
 * Node (testes). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardToolbox = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function trimNum(v, dec) {
    if (v == null || !isFinite(v)) return '';
    var s = Number(v).toFixed(dec == null ? 3 : dec);
    if (s.indexOf('.') !== -1) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s.replace('.', ',');
  }
  function fmtOhms(v) {
    if (v == null || !isFinite(v)) return '';
    if (v === 0) return '0 Ω (jumper)';
    if (v >= 1e6) return trimNum(v / 1e6) + ' MΩ';
    if (v >= 1e3) return trimNum(v / 1e3) + ' kΩ';
    return trimNum(v) + ' Ω';
  }
  function fmtFarads(v) {
    if (v == null || !isFinite(v) || v <= 0) return '';
    if (v >= 1e-3) return trimNum(v * 1e3) + ' mF';
    if (v >= 1e-6) return trimNum(v * 1e6) + ' µF';
    if (v >= 1e-9) return trimNum(v * 1e9) + ' nF';
    return trimNum(v * 1e12) + ' pF';
  }
  function fmtHenrys(v) {
    if (v == null || !isFinite(v) || v <= 0) return '';
    if (v >= 1e-3) return trimNum(v * 1e3) + ' mH';
    if (v >= 1e-6) return trimNum(v * 1e6) + ' µH';
    return trimNum(v * 1e9) + ' nH';
  }

  /* ---------- código impresso no corpo (SMD) ---------- */

  /* EIA-96: dois dígitos (01–96) = valor base da série E96, letra =
   * multiplicador. Usado em resistor SMD de precisão (1%). */
  var E96 = [100, 102, 105, 107, 110, 113, 115, 118, 121, 124, 127, 130,
    133, 137, 140, 143, 147, 150, 154, 158, 162, 165, 169, 174, 178, 182,
    187, 191, 196, 200, 205, 210, 215, 221, 226, 232, 237, 243, 249, 255,
    261, 267, 274, 280, 287, 294, 301, 309, 316, 324, 332, 340, 348, 357,
    365, 374, 383, 392, 402, 412, 422, 432, 442, 453, 464, 475, 487, 499,
    511, 523, 536, 549, 562, 576, 590, 604, 619, 634, 649, 665, 681, 698,
    715, 732, 750, 768, 787, 806, 825, 845, 866, 887, 909, 931, 953, 976];
  var EIA96_MULT = { Z: 0.001, Y: 0.01, X: 0.1, A: 1, B: 10, C: 100,
    D: 1000, E: 10000, F: 100000 };
  var TOL_LETTER = { F: 1, G: 2, J: 5, K: 10, M: 20 };

  /* Decodifica o código lido no corpo. kind: 'resistor'|'capacitor'|
   * 'inductor'|'auto' — no auto devolve TODAS as leituras possíveis
   * (472 pode ser 4,7 kΩ ou 4,7 nF: quem decide é a posição na placa). */
  function decodeSmd(raw, kind) {
    var s = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
    var out = [];
    if (!s) return out;
    var want = function (k) { return !kind || kind === 'auto' || kind === k; };
    var m;
    // jumper: 0, 00, 000, 0000
    if (/^0{1,4}$/.test(s)) {
      if (want('resistor')) out.push({ kind: 'resistor', base: 0,
        display: '0 Ω (jumper/link)', how: 'código só de zeros = jumper' });
      return out;
    }
    // notação R: 4R7, R47, 0R5, 10R, R10 (resistor Ω / indutor µH)
    m = s.match(/^(\d*)R(\d*)$/);
    if (m && (m[1] || m[2])) {
      var rv = parseFloat((m[1] || '0') + '.' + (m[2] || '0'));
      if (want('resistor')) out.push({ kind: 'resistor', base: rv,
        display: fmtOhms(rv), how: 'notação R: o R é a vírgula' });
      if (want('inductor')) out.push({ kind: 'inductor', base: rv * 1e-6,
        display: fmtHenrys(rv * 1e-6),
        how: 'notação R em indutor: valor em µH' });
      return out;
    }
    // EIA-96: 01A .. 96F (resistor de precisão)
    m = s.match(/^(\d{2})([ZYXABCDEF])$/);
    if (m && want('resistor')) {
      var idx = parseInt(m[1], 10);
      if (idx >= 1 && idx <= 96) {
        var ev = E96[idx - 1] * EIA96_MULT[m[2]];
        out.push({ kind: 'resistor', base: ev, display: fmtOhms(ev),
          tolerance: 1, how: 'EIA-96: ' + m[1] + ' = ' + E96[idx - 1] +
            ' × ' + trimNum(EIA96_MULT[m[2]]) + ' (letra ' + m[2] + ')' });
      }
    }
    // 3/4 dígitos (+ letra de tolerância opcional): XY + exp
    m = s.match(/^(\d{3,4})([FGJKM])?$/);
    if (m) {
      var digits = m[1];
      var sig = parseInt(digits.slice(0, -1), 10);
      var exp = parseInt(digits.slice(-1), 10);
      var tol = m[2] ? TOL_LETTER[m[2]] : null;
      var base = sig * Math.pow(10, exp);
      if (want('resistor')) out.push({ kind: 'resistor', base: base,
        display: fmtOhms(base), tolerance: tol,
        how: digits.slice(0, -1) + ' × 10^' + exp + ' Ω' });
      if (want('capacitor')) out.push({ kind: 'capacitor',
        base: base * 1e-12, display: fmtFarads(base * 1e-12),
        tolerance: tol, how: digits.slice(0, -1) + ' × 10^' + exp +
          ' pF (código de capacitor é em pF)' });
      if (want('inductor')) out.push({ kind: 'inductor',
        base: base * 1e-6, display: fmtHenrys(base * 1e-6),
        tolerance: tol, how: digits.slice(0, -1) + ' × 10^' + exp +
          ' µH (código de indutor é em µH)' });
    }
    return out;
  }

  /* Caminho inverso: valor (Ω) -> código de 3 dígitos, de 4 dígitos
   * e EIA-96 mais próximo, p/ conferir a peça da doadora. */
  function encodeResistor(ohms) {
    if (!(ohms > 0) || !isFinite(ohms)) return null;
    function code(sigDigits) {
      var exp = Math.floor(Math.log10(ohms)) - (sigDigits - 1);
      if (exp < 0) return null; // abaixo de 10 Ω usa notação R
      var sig = Math.round(ohms / Math.pow(10, exp));
      if (sig >= Math.pow(10, sigDigits)) { sig = Math.round(sig / 10); exp++; }
      var exact = sig * Math.pow(10, exp);
      return { code: String(sig) + exp, value: exact,
        errorPct: (exact - ohms) / ohms * 100 };
    }
    var best96 = null;
    Object.keys(EIA96_MULT).forEach(function (letter) {
      E96.forEach(function (base, i) {
        var v = base * EIA96_MULT[letter];
        var err = Math.abs(v - ohms) / ohms;
        if (!best96 || err < best96.err)
          best96 = { code: String(i + 1).padStart(2, '0') + letter,
            value: v, err: err, errorPct: (v - ohms) / ohms * 100 };
      });
    });
    var rNotation = null;
    if (ohms < 100) {
      var txt = trimNum(ohms).replace(',', '.');
      rNotation = txt.indexOf('.') !== -1
        ? txt.replace('.', 'R') : txt + 'R';
      if (rNotation.indexOf('0R') === 0 && ohms < 1)
        rNotation = rNotation.slice(1); // 0,47 -> R47
    }
    return { ohms: ohms, display: fmtOhms(ohms), code3: code(2),
      code4: code(3), eia96: best96, rNotation: rNotation };
  }

  /* Séries E: valor comercial mais próximo (p/ substituto). */
  var E_SERIES = {
    E6: [10, 15, 22, 33, 47, 68],
    E12: [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82],
    E24: [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39,
      43, 47, 51, 56, 62, 68, 75, 82, 91],
    E96: E96.map(function (v) { return v / 10; })
  };
  function nearestE(value, series) {
    var table = E_SERIES[series] || E_SERIES.E24;
    if (!(value > 0)) return null;
    var decade = Math.pow(10, Math.floor(Math.log10(value)) - 1);
    var best = null;
    [decade / 10, decade, decade * 10].forEach(function (d) {
      table.forEach(function (base) {
        var v = base * d;
        var err = Math.abs(v - value) / value;
        if (!best || err < best.err)
          best = { value: v, err: err,
            errorPct: (v - value) / value * 100, series: series || 'E24' };
      });
    });
    return best;
  }

  /* ---------- código de cores (resistor de furo) ---------- */
  var COLORS = [
    { id: 'preto',    label: 'Preto',    digit: 0, mult: 1,        hex: '#1a1a1a' },
    { id: 'marrom',   label: 'Marrom',   digit: 1, mult: 10,       tol: 1,    tempco: 100, hex: '#7b3f16' },
    { id: 'vermelho', label: 'Vermelho', digit: 2, mult: 100,      tol: 2,    tempco: 50,  hex: '#c0272d' },
    { id: 'laranja',  label: 'Laranja',  digit: 3, mult: 1000,     tempco: 15, hex: '#e07b24' },
    { id: 'amarelo',  label: 'Amarelo',  digit: 4, mult: 10000,    tempco: 25, hex: '#e3c51c' },
    { id: 'verde',    label: 'Verde',    digit: 5, mult: 100000,   tol: 0.5,  hex: '#2e8b3a' },
    { id: 'azul',     label: 'Azul',     digit: 6, mult: 1000000,  tol: 0.25, tempco: 10, hex: '#2456c8' },
    { id: 'violeta',  label: 'Violeta',  digit: 7, mult: 10000000, tol: 0.1,  tempco: 5,  hex: '#7d3c98' },
    { id: 'cinza',    label: 'Cinza',    digit: 8, mult: 100000000, tol: 0.05, hex: '#8a8d8f' },
    { id: 'branco',   label: 'Branco',   digit: 9, mult: 1000000000, hex: '#f2f2f2' },
    { id: 'dourado',  label: 'Dourado',  mult: 0.1,  tol: 5,  hex: '#c9a227' },
    { id: 'prata',    label: 'Prata',    mult: 0.01, tol: 10, hex: '#c0c4c8' }
  ];
  var COLOR_BY_ID = {};
  COLORS.forEach(function (c) { COLOR_BY_ID[c.id] = c; });

  /* bands: ids de cor na ordem lida (4, 5 ou 6 faixas). */
  function decodeColors(bands) {
    if (!Array.isArray(bands) || bands.length < 4 || bands.length > 6)
      return null;
    var cols = bands.map(function (id) { return COLOR_BY_ID[id]; });
    if (cols.some(function (c) { return !c; })) return null;
    var nDigits = bands.length >= 5 ? 3 : 2;
    var sig = 0;
    for (var i = 0; i < nDigits; i++) {
      if (cols[i].digit == null) return null;
      sig = sig * 10 + cols[i].digit;
    }
    var mult = cols[nDigits].mult;
    if (mult == null) return null;
    var ohms = sig * mult;
    var tolCol = cols[nDigits + 1];
    var tolerance = tolCol && tolCol.tol != null ? tolCol.tol : 20;
    var tempco = bands.length === 6 && cols[5].tempco != null
      ? cols[5].tempco : null;
    return { ohms: ohms, display: fmtOhms(ohms), tolerance: tolerance,
      tempco: tempco, bands: bands.slice(),
      min: ohms * (1 - tolerance / 100),
      max: ohms * (1 + tolerance / 100) };
  }
  /* Valor -> faixas (4 faixas ±5% dourado; 5 faixas ±1% marrom). */
  function encodeColors(ohms, bandCount) {
    if (!(ohms > 0)) return null;
    var nDigits = bandCount >= 5 ? 3 : 2;
    var exp = Math.floor(Math.log10(ohms)) - (nDigits - 1);
    var sig = Math.round(ohms / Math.pow(10, exp));
    if (sig >= Math.pow(10, nDigits)) { sig = Math.round(sig / 10); exp++; }
    var digits = String(sig).padStart(nDigits, '0').split('')
      .map(function (d) { return parseInt(d, 10); });
    var bands = digits.map(function (d) {
      return COLORS.filter(function (c) { return c.digit === d; })[0].id;
    });
    var multCol = COLORS.filter(function (c) {
      return c.mult === Math.pow(10, exp);
    })[0];
    if (!multCol) return null;
    bands.push(multCol.id);
    bands.push(nDigits === 3 ? 'marrom' : 'dourado');
    var exact = sig * Math.pow(10, exp);
    return { bands: bands, value: exact,
      errorPct: (exact - ohms) / ohms * 100 };
  }

  /* ---------- guia de conectores ---------- */
  /* patterns: regex (sobre o nome da rede, maiúsculas) que denuncia
   * aquele conector nesta placa. pins: o que esperar/medir. */
  var CONNECTORS = [
    { id: 'usbc', icon: '🔌', title: 'USB-C (carga/dados)',
      patterns: ['VBUS', 'CC1|CC2|_CC\\b', 'SBU', 'USB.*(TX|RX)[12]|TX[12].*USB'],
      pins: [
        { name: 'VBUS (A4/A9/B4/B9)', expect: '5 V sem negociar; 9/12/15/20 V com PD negociado',
          test: 'Sem VBUS: cabo/fonte, fusível de entrada e MOSFET de VBUS. Curto em VBUS derruba a fonte.' },
        { name: 'CC1/CC2', expect: 'Resistor Rd de 5,1 kΩ p/ GND (sink) ou tensão do divisor da fonte',
          test: 'CC aberto/sujo = não negocia, fica em 5 V ou nem liga. Medir 5,1 kΩ p/ GND com a placa desligada.' },
        { name: 'D+/D− (USB 2.0)', expect: '~0–3,3 V pulsando; repouso perto de 0 V',
          test: 'Curto ou aberto aqui = só carrega, não reconhece. Conferir TVS/filtro na linha.' },
        { name: 'TX/RX (SuperSpeed)', expect: 'Pares diferenciais, sem tensão DC fixa',
          test: 'Falha de velocidade/queda: conector gasto, solda fria, redriver/retimer.' },
        { name: 'SBU1/SBU2', expect: 'Só em modo alternativo (DisplayPort/áudio)',
          test: 'Sem vídeo no USB-C: SBU/CC e o mux de vídeo.' },
        { name: 'GND/carcaça', expect: 'Continuidade com o GND da placa',
          test: 'Carcaça solta = mau contato e carga intermitente.' }
      ],
      symptoms: 'Não carrega / só 5 V / carrega de um lado só do cabo: CC e contatos do conector são os primeiros suspeitos.' },
    { id: 'usba', icon: '🔌', title: 'USB-A 2.0/3.0',
      patterns: ['USB.*5V|5V.*USB|VBUS', 'USB.*D[PN+\\-]|USB[0-9]?_D'],
      pins: [
        { name: 'VBUS (pino 1)', expect: '5 V (4,75–5,25 V) com a placa ligada',
          test: 'Sem 5 V: fusível/chave de carga (load switch) da porta. Curto: TVS ou o próprio conector.' },
        { name: 'D− / D+ (pinos 2/3)', expect: 'Repouso ~0 V; D+ sobe p/ ~3 V com dispositivo 2.0',
          test: 'Resistência p/ GND parecida nos dois; diferença grande = TVS/filtro queimado.' },
        { name: 'GND (pino 4)', expect: '0 Ω p/ o GND da placa', test: 'Solda fria na carcaça é clássico.' },
        { name: 'SS TX/RX (USB 3.0)', expect: 'Pares diferenciais atrás do conector azul',
          test: 'Só funciona em 2.0: contatos SS ou capacitor de acoplamento.' }
      ],
      symptoms: 'Porta morta mas a outra funciona: fusível/chave daquela porta. Todas mortas: alimentação 5 V USB ou PCH.' },
    { id: 'hdmi', icon: '🖥️', title: 'HDMI',
      patterns: ['HDMI', 'TMDS', 'HPD|HOTPLUG', 'DDC'],
      pins: [
        { name: '+5 V (pino 18)', expect: '5 V p/ o monitor ler o EDID',
          test: 'Sem 5 V o monitor nem é detectado: fusível/diodo da linha.' },
        { name: 'HPD (pino 19)', expect: 'Sobe p/ ~3–5 V quando o monitor conecta',
          test: 'HPD preso em 0: cabo, conector ou resistor de pull-up.' },
        { name: 'SCL/SDA (DDC)', expect: 'I²C 5 V (ou 3,3 V) pulsando na detecção',
          test: 'Curto no DDC = sem EDID, resolução errada/sem imagem.' },
        { name: 'TMDS (pares)', expect: 'Diferencial, ~3,3 V de modo comum',
          test: 'Imagem falhando/piscando: conector, TVS ou solda dos pares.' },
        { name: 'CEC (pino 13)', expect: '~3,3 V em repouso',
          test: 'CEC em curto pode travar a detecção em alguns monitores.' }
      ],
      symptoms: 'Detecta mas não dá imagem: TMDS. Nem detecta: +5 V, HPD e DDC primeiro.' },
    { id: 'edp', icon: '🖥️', title: 'eDP (tela interna)',
      patterns: ['EDP', 'AUX[PN]|DP_AUX', 'LCD.*HPD|HPD.*LCD', 'BKLT|BL_EN|BACKLIGHT'],
      pins: [
        { name: 'Alimentação do painel', expect: '3,3 V (painel) e 5–21 V p/ o backlight, conforme o modelo',
          test: 'Sem 3,3 V: fusível do conector LVDS/eDP. Sem backlight com imagem no fundo: enable/PWM.' },
        { name: 'AUX+/AUX−', expect: 'Canal auxiliar, sem DC fixa',
          test: 'Sem AUX o painel não é lido (EDID) e a tela fica preta.' },
        { name: 'HPD', expect: '3,3 V com o painel conectado',
          test: 'HPD em 0: flat mal encaixado ou pino quebrado no conector.' },
        { name: 'BL_EN / PWM', expect: 'Enable 3,3 V e PWM p/ brilho',
          test: 'Imagem sem luz: medir enable antes de trocar a tela.' }
      ],
      symptoms: 'Tela preta com imagem fraca no fundo (lanterna): backlight. Nem imagem: alimentação/AUX/HPD.' },
    { id: 'lvds', icon: '🖥️', title: 'LVDS (tela interna antiga)',
      patterns: ['LVDS', 'TXCLK|RXCLK', 'LCDVDD|PANEL.*3V'],
      pins: [
        { name: 'VDD do painel', expect: '3,3 V',
          test: 'Fusível perto do conector é o defeito clássico.' },
        { name: 'Pares TX/RX + clock', expect: 'Diferencial ~1,2 V de modo comum',
          test: 'Cores trocadas/faixas: flat ou conector oxidado.' },
        { name: 'Backlight (inverter/LED)', expect: 'Enable + PWM; inverter antigo tem alta tensão na saída',
          test: 'Cuidado: saída de inverter CCFL passa de 600 V AC.' }
      ],
      symptoms: 'Imagem com cores erradas ou faixas: flat LVDS. Sem luz: inverter/driver de LED.' },
    { id: 'dcjack', icon: '🔋', title: 'Jack DC / entrada do carregador',
      patterns: ['DCIN|DC_IN|VIN|ADPIN|PWR_SRC|ACIN|DCBAT'],
      pins: [
        { name: 'Positivo (centro)', expect: '19–20 V típico de notebook (confira a etiqueta)',
          test: 'Medir no jack e depois do fusível/MOSFET de entrada: onde some, está o defeito.' },
        { name: 'GND (carcaça)', expect: 'Continuidade firme',
          test: 'Jack solto/trincado = liga só apertando o plugue.' },
        { name: 'Pino de identificação (Dell/HP)', expect: 'Sinal 1-wire do carregador original',
          test: 'Sem ID: carrega devagar ou nem carrega, e avisa no boot.' }
      ],
      symptoms: 'Curto na entrada derruba a fonte: MOSFET de entrada e capacitor cerâmico do VIN primeiro.' },
    { id: 'battery', icon: '🔋', title: 'Bateria (conector)',
      patterns: ['BATT|BAT_|_BAT\\b', 'SMB.*(CLK|DAT)|BAT.*SMB', 'BATPRES|BATTEMP|TS_BAT'],
      pins: [
        { name: 'BAT+ (pinos de força)', expect: 'Tensão do pack (ex.: 11,1/15,2 V nominal)',
          test: 'Pack zerado pode estar em proteção; medir fora da placa.' },
        { name: 'SMBus CLK/DAT', expect: '3,3 V com pull-up, pulsando',
          test: 'Sem comunicação: EC não reconhece a bateria ("não detectada").' },
        { name: 'TS (temperatura)', expect: 'Termistor p/ GND, varia com a temperatura',
          test: 'TS aberto = não carrega por "temperatura fora da faixa".' },
        { name: 'PRES# / ID', expect: 'Aterrado com a bateria encaixada',
          test: 'Conector oxidado simula bateria ausente.' }
      ],
      symptoms: 'Liga na fonte mas não carrega: SMBus, TS e o charger. Não liga só na bateria: pack ou MOSFET de descarga.' },
    { id: 'fan', icon: '🌀', title: 'Ventilador (fan)',
      patterns: ['FAN', 'TACH', 'PWM.*FAN|FAN.*PWM'],
      pins: [
        { name: 'VCC', expect: '5 V (notebook) ou 12 V (desktop)',
          test: 'Sem VCC: MOSFET/chave que alimenta o fan, controlado pelo EC.' },
        { name: 'PWM (controle)', expect: '25 kHz, duty varia com a temperatura',
          test: 'PWM travado = fan no máximo ou parado, conforme o circuito.' },
        { name: 'TACH (rotação)', expect: 'Pulsos 2× por volta, pull-up p/ 3,3/5 V',
          test: 'Sem TACH o EC pode desligar a placa achando que o fan parou.' },
        { name: 'GND', expect: 'Continuidade', test: 'Conector de 4 pinos trocado queima o fan: conferir a ordem.' }
      ],
      symptoms: 'Desliga sozinho depois de segundos: TACH/fan. Fan no máximo sempre: PWM ou sensor térmico.' },
    { id: 'sata', icon: '💾', title: 'SATA (HD/SSD 2,5")',
      patterns: ['SATA'],
      pins: [
        { name: '+5 V (alimentação)', expect: '5 V (e 3,3 V em alguns)',
          test: 'Sem 5 V o disco nem gira: fusível/chave da linha.' },
        { name: 'TX/RX diferenciais', expect: 'Acoplados por capacitor, sem DC',
          test: 'Disco some intermitente: conector/cabo, depois o PCH.' }
      ],
      symptoms: 'Não detecta no setup: alimentação primeiro, dados depois.' },
    { id: 'm2', icon: '💾', title: 'M.2 NVMe/SATA',
      patterns: ['NVME|M2_|M\\.2|SSD.*PCIE|PCIE.*SSD'],
      pins: [
        { name: '3,3 V', expect: '3,3 V nos pinos de força',
          test: 'Curto no 3,3 V do slot derruba a primária: tirar o SSD e medir de novo.' },
        { name: 'PCIe TX/RX + REFCLK', expect: 'Diferencial; clock 100 MHz',
          test: 'SSD não detecta: 3,3 V, PERST# e CLKREQ# antes de condenar o SSD.' },
        { name: 'PERST# / CLKREQ#', expect: 'PERST# sobe p/ 3,3 V após o boot',
          test: 'PERST# preso em 0 = SSD nunca sai do reset.' }
      ],
      symptoms: 'Some no setup mas funciona em outro PC: alimentação/reset do slot.' },
    { id: 'sodimm', icon: '🧠', title: 'SO-DIMM (memória)',
      patterns: ['DDR|DIMM|SODIMM', 'VDDQ|VTT|VREF.*DDR|MEM.*1V'],
      pins: [
        { name: 'VDD/VDDQ', expect: 'DDR3L 1,35 V · DDR4 1,2 V · DDR5 1,1 V (no módulo)',
          test: 'Sem VDDQ a placa nem treina a memória: regulador da memória.' },
        { name: 'VTT/VREF', expect: 'Metade do VDDQ (DDR3/DDR4)',
          test: 'VREF fora do meio = erro de memória aleatório.' },
        { name: 'SPD (SCL/SDA)', expect: 'I²C 3,3 V (DDR5: 1,8 V no PMIC)',
          test: 'Sem SPD a BIOS não sabe o tamanho/timing do módulo.' },
        { name: 'RESET# / CKE', expect: 'Sobem na sequência de partida',
          test: 'Presos em 0: sequência/PCH, não o módulo.' }
      ],
      symptoms: 'Liga sem vídeo com consumo travado: VDDQ e treinamento de memória são suspeitos nº 1.' },
    { id: 'keyboard', icon: '⌨️', title: 'Teclado (flat FPC)',
      patterns: ['KBD|KB_|KEYBOARD|KSO|KSI'],
      pins: [
        { name: 'Matriz KSO/KSI', expect: 'Varredura do EC, ~3,3 V pulsando',
          test: 'Teclas mortas em linha/coluna: flat trincado ou conector.' },
        { name: 'Backlight do teclado', expect: '5 V ou tensão do driver de LED',
          test: 'Sem luz mas teclas ok: alimentação do backlight, não o flat de dados.' }
      ],
      symptoms: 'Tecla disparando sozinha: líquido no flat/matriz. Conferir o conector FPC com lupa.' },
    { id: 'lan', icon: '🌐', title: 'Rede cabeada (RJ45)',
      patterns: ['LAN|MDI|ETHERNET|GBE'],
      pins: [
        { name: 'Pares MDI', expect: 'Passam pelo transformador/magnetics; sem DC p/ a placa',
          test: 'Curto num par: magnetics ou TVS. Link só a 100 Mb: par aberto.' },
        { name: 'LEDs do conector', expect: 'Acendem com link/atividade',
          test: 'LED morto com link ok: só o LED/resistor.' },
        { name: 'Alimentação do PHY', expect: '3,3 V / 1,0–1,2 V conforme o chip',
          test: 'PHY sem alimentação some do sistema operacional.' }
      ],
      symptoms: 'Sem link com cabo bom: magnetics, PHY e alimentação dele.' },
    { id: 'audio', icon: '🎧', title: 'Áudio (jack fone/mic)',
      patterns: ['HP_OUT|HPL|HPR|MIC|LINEOUT|AUDIO_JACK|HPDET|JD_'],
      pins: [
        { name: 'HP L/R', expect: 'Áudio AC, ~0 V DC (ou bias do codec)',
          test: 'Um lado mudo: jack gasto é mais comum que codec.' },
        { name: 'MIC bias', expect: '1,5–3,3 V com microfone conectado',
          test: 'Sem bias o mic externo não funciona.' },
        { name: 'Detecção (JD)', expect: 'Muda de estado ao plugar',
          test: 'Som preso no fone sem fone: contato de detecção do jack.' }
      ],
      symptoms: 'Caixa interna muda mas fone ok (ou o contrário): detecção do jack.' },
    { id: 'sdcard', icon: '💾', title: 'Leitor SD/microSD',
      patterns: ['SD_|MMC|CARD.*DET|SDDET'],
      pins: [
        { name: 'VDD', expect: '3,3 V (UHS-I pode baixar p/ 1,8 V)',
          test: 'Sem VDD: chave de alimentação do leitor.' },
        { name: 'CLK/CMD/DAT', expect: '3,3 V em repouso com pull-up',
          test: 'Cartão não detecta: detecção mecânica (CD) primeiro.' }
      ],
      symptoms: 'Não detecta cartão: contato de detecção e alimentação.' },
    { id: 'rtc', icon: '🕐', title: 'Bateria RTC / CMOS',
      patterns: ['RTC|VBAT|32K|X32|CMOS'],
      pins: [
        { name: 'VBAT (CR2032)', expect: '3,0 V (trocar abaixo de ~2,6 V)',
          test: 'Hora/reset de BIOS a cada boot: bateria ou diodo de isolação.' },
        { name: 'Cristal 32,768 kHz', expect: 'Oscilação pequena nos dois pinos',
          test: 'Sem oscilação a placa pode nem iniciar a sequência.' }
      ],
      symptoms: 'Perde hora/configuração: CR2032. Não liga após troca: conferir polaridade e o jumper CMOS.' },
    { id: 'powerbtn', icon: '⏻', title: 'Botão liga/desliga',
      patterns: ['PWRBTN|ONOFF|PWR_SW|PWRSW|BTN.*PWR|PWR.*BTN'],
      pins: [
        { name: 'Sinal do botão', expect: '3,3 V em repouso (pull-up do EC), vai a 0 ao apertar',
          test: 'Preso em 0 = botão/flat em curto: a placa liga e desliga sozinha.' },
        { name: 'LED do botão', expect: 'Acende com a placa ligada',
          test: 'LED aceso sem vídeo: a sequência parou depois do EC.' }
      ],
      symptoms: 'Liga ao plugar a fonte sem apertar: sinal do botão em curto ou EC.' }
  ];

  /* Cruza o guia com a placa aberta: quais redes dela casam com cada
   * conector e quais peças (CN/J/…) tocam essas redes. */
  function matchConnectors(board) {
    if (!board || !board.pins) return [];
    var netPins = {};
    board.pins.forEach(function (pin, i) {
      var net = String(pin.net || '').trim();
      if (!net) return;
      (netPins[net] = netPins[net] || []).push(i);
    });
    var nets = Object.keys(netPins);
    return CONNECTORS.map(function (conn) {
      var hits = [];
      conn.patterns.forEach(function (src) {
        var re = new RegExp(src, 'i');
        nets.forEach(function (net) {
          if (re.test(net) && hits.indexOf(net) === -1) hits.push(net);
        });
      });
      var partHits = {};
      hits.forEach(function (net) {
        netPins[net].forEach(function (pi) {
          var part = board.parts[board.pins[pi].part];
          if (!part) return;
          if (/^(CN|J|CON|USB|HDMI|LAN|RJ|SD|SIM|FAN|BAT|DC)/i
              .test(String(part.name || '')))
            partHits[part.name] = (partHits[part.name] || 0) + 1;
        });
      });
      var parts = Object.keys(partHits)
        .sort(function (a, b) { return partHits[b] - partHits[a]; });
      return { connector: conn, nets: hits.sort(), parts: parts,
        score: hits.length };
    }).sort(function (a, b) { return b.score - a.score; });
  }

  /* ---------- busca por valor/pacote na placa ---------- */
  /* Interpreta a consulta: "10u", "0,1uF", "100k", "4k7", "10R",
   * "0603", "25v", combinações "10u 25v". Devolve alvo numérico
   * (base + unidade) e filtros de texto/pacote/tensão. */
  function parseQuery(raw) {
    // v25.31: '10mΩ' é miliohm (shunt), não 10 MΩ
    var milliM = String(raw || '').trim()
      .match(/^(\d+(?:[.,]\d+)?)\s*m[Ωω]$/);
    if (milliM) return { base: parseFloat(milliM[1].replace(',', '.')) / 1000,
      unit: 'Ω', voltage: null, pkg: '', text: String(raw).trim().toLowerCase() };
    var s = String(raw || '').trim().toLowerCase()
      .replace(/[µμ]/g, 'u').replace(/[Ωω]/g, 'r')
      .replace(/(\d[kmr]\d+|\d[km])r$/, '$1'); // 4k7Ω/10kΩ -> 4k7/10k
    var out = { base: null, unit: '', voltage: null, pkg: '', text: s };
    if (!s) return out;
    var m = s.match(/\b(0201|0402|0603|0805|1206|1210|2010|2512)\b/);
    if (m) out.pkg = m[1];
    m = s.match(/(\d+(?:[.,]\d+)?)\s*v\b/);
    if (m) out.voltage = parseFloat(m[1].replace(',', '.'));
    // capacitor/indutor: 10u, 0.1uf, 100nf, 10pf, 4.7uh, 10nh
    m = s.match(/(\d+(?:[.,]\d+)?)\s*([unp])\s*([fh])?\b/);
    if (m) {
      var mult = m[2] === 'u' ? 1e-6 : m[2] === 'n' ? 1e-9 : 1e-12;
      out.base = parseFloat(m[1].replace(',', '.')) * mult;
      out.unit = m[3] === 'h' ? 'H' : 'F';
      if (out.unit === 'H' && m[2] === 'p') out.base *= 1e3; // pH não se usa
      return out;
    }
    m = s.match(/(\d+(?:[.,]\d+)?)\s*mh\b/);
    if (m) {
      out.base = parseFloat(m[1].replace(',', '.')) * 1e-3;
      out.unit = 'H';
      return out;
    }
    // resistor: 100k, 4k7, 1m, 10r, 4r7, 100 (só número = Ω)
    m = s.match(/^(\d+)([kmr])(\d+)$/) || s.match(/(\d+(?:[.,]\d+)?)\s*([km])\b/) ||
        s.match(/(\d+(?:[.,]\d+)?)\s*r\b/);
    if (m) {
      var v;
      if (m[3] != null && /^[kmr]$/.test(m[2]))
        v = parseFloat(m[1] + '.' + m[3]);
      else v = parseFloat(m[1].replace(',', '.'));
      out.base = v * (m[2] === 'k' ? 1e3 : m[2] === 'm' ? 1e6 : 1);
      out.unit = 'Ω';
      return out;
    }
    m = s.match(/^r(\d+)$/); // R47 = 0,47 Ω
    if (m) { out.base = parseFloat('0.' + m[1]); out.unit = 'Ω'; return out; }
    m = s.match(/^(\d+(?:[.,]\d+)?)$/);
    if (m && !out.pkg) {
      out.base = parseFloat(m[1].replace(',', '.'));
      out.unit = 'Ω';
    }
    return out;
  }

  /* parseValueFn(part, pinCount) é o BoardParts.parseValue do app
   * (opcional): sem ele, a busca cai p/ texto do valor. */
  function searchByValue(board, rawQuery, parseValueFn, limit) {
    if (!board || !board.parts) return { query: parseQuery(rawQuery),
      results: [], total: 0 };
    var q = parseQuery(rawQuery);
    if (!q.text) return { query: q, results: [], total: 0 };
    var pinCount = {};
    (board.pins || []).forEach(function (pin) {
      pinCount[pin.part] = (pinCount[pin.part] || 0) + 1;
    });
    var results = [];
    board.parts.forEach(function (part, idx) {
      var score = 0, why = [];
      var hay = [part.name, part.value, part.package, part.type,
        part.desc, part.description].join(' ').toLowerCase();
      var parsed = parseValueFn
        ? parseValueFn(part, pinCount[idx] || 0) : null;
      if (q.base != null && parsed && parsed.base != null &&
          parsed.unit === q.unit && q.base > 0) {
        var rel = Math.abs(parsed.base - q.base) / q.base;
        if (rel < 0.001) { score = Math.max(score, 100); why.push('valor exato'); }
        else if (rel <= 0.01) { score = Math.max(score, 90); why.push('valor ±1%'); }
        else if (rel <= 0.10) { score = Math.max(score, 60); why.push('valor próximo (±10%)'); }
      }
      if (q.pkg && hay.indexOf(q.pkg) !== -1) {
        score = Math.max(score, 70); why.push('pacote ' + q.pkg);
      }
      if (q.voltage != null && parsed && parsed.voltage != null) {
        if (parsed.voltage >= q.voltage) {
          if (score) { score += 5; why.push('tensão ≥ ' + trimNum(q.voltage) + ' V'); }
        } else score = 0; // tensão menor que a pedida: fora
      }
      if (!score && q.text.length >= (q.base != null ? 3 : 2) &&
          hay.indexOf(q.text) !== -1) {
        score = 50; why.push('texto do valor');
      }
      if (score) results.push({ idx: idx, name: part.name,
        value: part.value || '', side: part.side || '',
        display: parsed ? parsed.display : '', score: score,
        why: why.join(' · ') });
    });
    results.sort(function (a, b) {
      return b.score - a.score ||
        String(a.name).localeCompare(String(b.name), 'pt-BR',
          { numeric: true });
    });
    return { query: q, total: results.length,
      results: results.slice(0, limit || 200) };
  }

  function exportConnectorText(match, fileName, when) {
    var c = match.connector;
    var lines = ['BoardViewer Plus — guia de conector: ' + c.title,
      'Placa: ' + (fileName || '(sem nome)') + ' · ' + (when || ''), ''];
    if (match.nets.length)
      lines.push('Redes desta placa que casam: ' + match.nets.join(', '));
    if (match.parts.length)
      lines.push('Conectores prováveis: ' + match.parts.join(', '));
    lines.push('', 'Pinagem típica / o que esperar / o que medir:');
    c.pins.forEach(function (p) {
      lines.push('- ' + p.name + ': ' + p.expect);
      lines.push('  Medir: ' + p.test);
    });
    lines.push('', 'Sintoma clássico: ' + c.symptoms, '',
      'Guia de bancada (pinagem típica) — confirme no esquema da placa.');
    return lines.join('\n');
  }

  return {
    decodeSmd: decodeSmd, encodeResistor: encodeResistor,
    nearestE: nearestE, E_SERIES: E_SERIES,
    COLORS: COLORS, decodeColors: decodeColors,
    encodeColors: encodeColors,
    CONNECTORS: CONNECTORS, matchConnectors: matchConnectors,
    parseQuery: parseQuery, searchByValue: searchByValue,
    exportConnectorText: exportConnectorText,
    fmtOhms: fmtOhms, fmtFarads: fmtFarads, fmtHenrys: fmtHenrys
  };
});
