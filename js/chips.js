/* BoardViewer Plus — identificador de CI + retrabalho SMD/BGA (v25.27)
 * Lógica pura, sem DOM: roda no navegador (window.BoardChips) e no Node.
 * Na bancada a pergunta diária é "que CI é esse pelo código do corpo,
 * o que ele faz, o que eu meço nele — e se eu for trocar, como tiro e
 * ponho sem cozinhar a placa?". Este módulo junta:
 *  1) IDENTIFICAR pelo código impresso (PWM primário, charger, EC/KBC,
 *     LDO, buck, MOSFET, codec de áudio, LAN, SuperIO, EEPROM 24C…):
 *     função, fabricante provável, alimentação típica e o que medir;
 *  2) VARREDURA da placa aberta: quais peças têm código reconhecido
 *     no valor do arquivo (+ pistas pelas redes: ACDET/ACOK = charger,
 *     KBC/EC = controlador, LX/BOOT = PWM), clicáveis na placa;
 *  3) RETRABALHO: perfil de temperatura por tipo de peça e liga
 *     (com/sem chumbo), tamanho de esfera BGA pelo passo, fluxo e
 *     checklist antes/durante/depois da troca.
 * Honestidade: código de corpo é pista, não datasheet — família e
 * função são prováveis, pinagem/tensão exatas só no datasheet da
 * peça. Substituto "parecido" não é substituto: conferir pinagem,
 * tensão, corrente e encapsulamento antes de transplantar. Perfil
 * de retrabalho é ponto de partida p/ estação calibrada, não receita
 * garantida p/ toda placa. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardChips = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function upper(s) { return String(s == null ? '' : s).trim().toUpperCase(); }
  function compact(s) { return upper(s).replace(/[^A-Z0-9]/g, ''); }

  /* O que medir por função — genérico de propósito (nome de pino varia
   * por peça; o esquema/datasheet manda). */
  var MEASURE = {
    'pwm-primario': ['VIN: tensão de entrada presente (19 V / B+)',
      'EN/ON: habilitação vinda do EC/charger',
      'LDO interno: 5 V e/ou 3,3 V sempre ativos (ALW)',
      'LX/PHASE de cada canal: chaveando (osciloscópio) ou tensão DC da saída',
      'PGOOD: sobe quando as duas saídas estabilizam',
      'FB de cada canal: tensão de referência do divisor'],
    'pwm-cpu': ['VIN/VCC do controlador presente',
      'EN/VID/SVID: comando vindo da CPU/PCH',
      'LX de cada fase chaveando; corrente repartida entre fases',
      'PGOOD/VR_READY p/ a sequência de partida',
      'FB/IMON: leitura de tensão/corrente sem ruído'],
    'charger': ['ACDET/ACPRN: detectou a fonte (divisor da entrada)',
      'VCC/REGN: alimentação interna do charger',
      'ACOK/ACPRN p/ o EC: fonte reconhecida',
      'BATDRV/CHG: comando de carga p/ os MOSFETs',
      'SRP/SRN: shunt de corrente de carga sem trilha rompida'],
    'ec': ['VCC 3,3 V sempre ativo (ALW) e cristal de 32 kHz oscilando',
      'RST# do EC liberado; LID# (tampa) no nível certo',
      'Botão power chega no EC; EC responde com PWRBTN# p/ o PCH',
      'EC lê a flash própria (SPI) na partida',
      'Sinais de habilitação que ele gera (EN das fontes, SUSP#…)'],
    'ldo': ['VIN presente e acima da saída + dropout',
      'VOUT no valor do código (ex.: -3.3 = 3,3 V)',
      'EN/CE habilitado; capacitor de saída sem curto/ESR alto',
      'Esquentando muito = carga em curto ou VIN alto demais'],
    'buck': ['VIN presente; EN habilitado',
      'LX chaveando; saída no valor do divisor FB',
      'FB = referência interna (divisor íntegro)',
      'Diodo/MOSFET de roda-livre e indutor sem curto'],
    'mosfet': ['Gate: comando presente (0 V = desligado; ~5–10 V = ligado, canal N)',
      'Dreno–source: queda baixa ligado; sem curto desligado',
      'Diodo de corpo no teste de diodo (0,4–0,7 V típico)',
      'Gate em curto com source/dreno = MOSFET morto'],
    'audio': ['VDD 3,3 V (digital) e AVDD (analógico) presentes',
      'Clock HDA/I2S chegando; RST# liberado',
      'Saída de fone/alto-falante sem curto; jack detect'],
    'lan': ['VDD 3,3 V / 1,0–1,2 V presentes; cristal de 25 MHz',
      'RST# liberado; link LED acende com cabo',
      'Pares TX/RX até o conector/magjack sem aberto'],
    'superio': ['VCC 3,3 V sempre ativo; cristal/clock presente',
      'RST# liberado; ele gera sinais de partida (PSIN/PSOUT…)',
      'Fan tach/PWM, temperatura e tensões monitoradas'],
    'eeprom': ['VCC 3,3 V ou 5 V no pino 8; WP# liberado p/ gravar',
      'SDA/SCL com pull-up; ACK no endereço I2C',
      'Backup antes de regravar (SPD/DMI moram aqui)'],
    'flash-spi': ['VCC no pino 8 (3,3 V ou 1,8 V — conferir antes!)',
      'CS#/CLK/MOSI/MISO com atividade na partida',
      'Use a janela BIOS (F6) p/ capacidade, dump e checklist'],
    'usb-pd': ['VBUS presente; CC1/CC2 negociando com a fonte',
      'VDD interno; RST# liberado',
      'Gate dos MOSFETs de entrada com comando'],
    'generico': ['Alimentação (VCC/VDD) e GND nos pinos certos',
      'Enable/reset no nível esperado',
      'Saídas sem curto p/ GND (teste de diodo)']
  };

  /* Base de códigos comuns em placa de notebook/desktop. `re` casa no
   * código compactado; ordem importa (mais específico primeiro). */
  var DB = [
    // PWM primário (gera 3,3/5 V ALW)
    { re: /^TPS5112[35]/, maker: 'TI', role: 'pwm-primario', name: 'PWM primário dual 3,3/5 V' },
    { re: /^TPS5122[05]/, maker: 'TI', role: 'pwm-primario', name: 'PWM dual (primário/auxiliar)' },
    { re: /^RT820[56]/, maker: 'Richtek', role: 'pwm-primario', name: 'PWM primário dual 3,3/5 V' },
    { re: /^RT8223/, maker: 'Richtek', role: 'pwm-primario', name: 'PWM primário (família RT8223)' },
    { re: /^ISL623[67]/, maker: 'Intersil/Renesas', role: 'pwm-primario', name: 'PWM primário dual 3,3/5 V' },
    { re: /^MAX17031|MAX8734/, maker: 'Maxim', role: 'pwm-primario', name: 'PWM primário dual' },
    { re: /^UP158[57]/, maker: 'uPI', role: 'pwm-primario', name: 'PWM primário dual 3,3/5 V' },
    { re: /^NCP6132|NCP812/, maker: 'onsemi', role: 'pwm-cpu', name: 'Controlador PWM de CPU (multifase)' },
    { re: /^ISL958/, maker: 'Intersil/Renesas', role: 'pwm-cpu', name: 'Controlador PWM de CPU' },
    { re: /^TPS516/, maker: 'TI', role: 'pwm-cpu', name: 'Controlador PWM de CPU' },
    { re: /^RT360|RT366/, maker: 'Richtek', role: 'pwm-cpu', name: 'Controlador PWM de CPU/GPU' },
    // Charger
    { re: /^BQ24[67]/, maker: 'TI', role: 'charger', name: 'Charger de bateria (buck)' },
    { re: /^BQ25[67]/, maker: 'TI', role: 'charger', name: 'Charger de bateria (buck-boost/USB-C)' },
    { re: /^ISL88731|ISL9241/, maker: 'Intersil/Renesas', role: 'charger', name: 'Charger de bateria' },
    { re: /^RT6575|RT6585/, maker: 'Richtek', role: 'charger', name: 'Charger de bateria' },
    { re: /^MAX8731|MAX8903/, maker: 'Maxim', role: 'charger', name: 'Charger de bateria' },
    // EC / KBC
    { re: /^IT85(28|85|86|87|88|90|91|92)/, maker: 'ITE', role: 'ec', name: 'EC/KBC (controlador embutido)' },
    { re: /^IT83(89|90|91|92)/, maker: 'ITE', role: 'ec', name: 'EC/KBC (controlador embutido)' },
    { re: /^KB(930|9022|9028|3930|926)/, maker: 'ENE', role: 'ec', name: 'EC/KBC (controlador embutido)' },
    { re: /^NPCE(985|795|388)/, maker: 'Nuvoton', role: 'ec', name: 'EC/KBC (controlador embutido)' },
    { re: /^MEC(1404|1416|1428|16)/, maker: 'Microchip', role: 'ec', name: 'EC/KBC (controlador embutido)' },
    { re: /^SCE1090|WPCE775/, maker: 'Nuvoton', role: 'ec', name: 'EC/KBC (controlador embutido)' },
    // SuperIO desktop
    { re: /^NCT67(98|99|96|91|93)/, maker: 'Nuvoton', role: 'superio', name: 'SuperIO (desktop)' },
    { re: /^IT86(28|20|86|87|88)/, maker: 'ITE', role: 'superio', name: 'SuperIO (desktop)' },
    { re: /^F718(89|82|69)/, maker: 'Fintek', role: 'superio', name: 'SuperIO (desktop)' },
    // LDO
    { re: /^AMS1117/, maker: 'AMS', role: 'ldo', name: 'LDO 1 A (1117)' },
    { re: /^RT9193|RT9013|RT9058/, maker: 'Richtek', role: 'ldo', name: 'LDO de baixo ruído' },
    { re: /^XC6206|XC6219/, maker: 'Torex', role: 'ldo', name: 'LDO pequeno (SOT-23)' },
    { re: /^ME6211|ME6206/, maker: 'Microne', role: 'ldo', name: 'LDO pequeno (SOT-23)' },
    { re: /^AP2112|AP2127/, maker: 'Diodes', role: 'ldo', name: 'LDO 600 mA' },
    { re: /^TPS7A|TPS79|TPS73/, maker: 'TI', role: 'ldo', name: 'LDO' },
    { re: /^LM1117|LD1117|AZ1117/, maker: 'vários', role: 'ldo', name: 'LDO 1 A (1117)' },
    // Buck simples
    { re: /^MP2307|MP1584|MP1470|MP2143/, maker: 'MPS', role: 'buck', name: 'Buck síncrono/assíncrono' },
    { re: /^APW7313|APW7142|APW7172/, maker: 'Anpec', role: 'buck', name: 'Buck simples' },
    { re: /^RT8120|RT8237|RT8258/, maker: 'Richtek', role: 'buck', name: 'Buck simples' },
    { re: /^TPS54331|TPS5430|TPS5420|TPS5450/, maker: 'TI', role: 'buck', name: 'Buck simples' },
    { re: /^LM2596|LM2576|LM2675/, maker: 'TI/NS', role: 'buck', name: 'Buck simples (Simple Switcher)' },
    { re: /^XL4015|XL2596|XL1509/, maker: 'XLSEMI', role: 'buck', name: 'Buck simples' },
    { re: /^SY8008|SY8088|SY8208/, maker: 'Silergy', role: 'buck', name: 'Buck síncrono pequeno' },
    // MOSFET pelo prefixo do fabricante
    { re: /^AON\d/, maker: 'Alpha & Omega', role: 'mosfet', name: 'MOSFET canal N (provável)' },
    { re: /^AOP\d/, maker: 'Alpha & Omega', role: 'mosfet', name: 'MOSFET canal P (provável)' },
    { re: /^AOD\d/, maker: 'Alpha & Omega', role: 'mosfet', name: 'MOSFET duplo (provável)' },
    { re: /^FDMS\d/, maker: 'onsemi/Fairchild', role: 'mosfet', name: 'MOSFET de potência' },
    { re: /^SIS\d/, maker: 'Vishay/Siliconix', role: 'mosfet', name: 'MOSFET de potência' },
    { re: /^P0603|P0903|P1203/, maker: 'vários', role: 'mosfet', name: 'MOSFET duplo SO-8 (provável)' },
    { re: /^MDV\d|MDS\d/, maker: 'MagnaChip', role: 'mosfet', name: 'MOSFET de potência' },
    { re: /^QM\d{4}/, maker: 'vários', role: 'mosfet', name: 'MOSFET de potência (provável)' },
    { re: /^IRF(R|Z|F)?\d/, maker: 'Infineon/IR', role: 'mosfet', name: 'MOSFET de potência' },
    { re: /^2SK\d|2SJ\d/, maker: 'vários (Japão)', role: 'mosfet', name: 'MOSFET (2SK=N, 2SJ=P)' },
    { re: /^AO34|AO44|AO46|AO48|AO49/, maker: 'Alpha & Omega', role: 'mosfet', name: 'MOSFET pequeno (SOT-23/DFN)' },
    // Áudio / LAN / USB-C PD
    { re: /^ALC(269|256|3245|233|294|295|1220|897|892|662)/, maker: 'Realtek', role: 'audio', name: 'Codec de áudio HD' },
    { re: /^CX20751|CX20585/, maker: 'Conexant', role: 'audio', name: 'Codec de áudio HD' },
    { re: /^92HD/, maker: 'IDT', role: 'audio', name: 'Codec de áudio HD' },
    { re: /^RTL8111|RTL8168|RTL8106|RTL8125/, maker: 'Realtek', role: 'lan', name: 'Controlador Ethernet' },
    { re: /^AR8161|AR8151|QCA8171/, maker: 'Qualcomm/Atheros', role: 'lan', role2: 'lan', name: 'Controlador Ethernet' },
    { re: /^TPS6598|TPS6599/, maker: 'TI', role: 'usb-pd', name: 'Controlador USB-C PD' },
    { re: /^CYPD\d/, maker: 'Cypress/Infineon', role: 'usb-pd', name: 'Controlador USB-C PD' },
    { re: /^RT1711|RT1715/, maker: 'Richtek', role: 'usb-pd', name: 'Controlador USB-C PD' },
    // Genéricos clássicos
    { re: /^LM358|LM324|AZ324|TL072|NE5532/, maker: 'vários', role: 'generico', name: 'Amplificador operacional' },
    { re: /^LM393|LM339/, maker: 'vários', role: 'generico', name: 'Comparador' },
    { re: /^NE555|LM555|SA555/, maker: 'vários', role: 'generico', name: 'Timer 555' },
    { re: /^74(HC|HCT|LS|AC|LVC)\d/, maker: 'vários', role: 'generico', name: 'Lógica digital 74xx' },
    { re: /^CD40(11|13|17|49|60|66|93)/, maker: 'vários', role: 'generico', name: 'Lógica CMOS 4000' },
    { re: /^ULN2003|ULN2803/, maker: 'vários', role: 'generico', name: 'Driver Darlington' },
    { re: /^MAX232|SP3232/, maker: 'vários', role: 'generico', name: 'Transceptor RS-232' },
    { re: /^CH340|CP2102|FT232/, maker: 'vários', role: 'generico', name: 'USB-serial' }
  ];

  var SUPPLY = {
    'pwm-primario': 'VIN 19 V/B+; gera 3,3/5 V ALW + LDO',
    'pwm-cpu': 'VIN 19 V/B+; saída ~0,6–1,3 V p/ CPU',
    'charger': 'Entrada da fonte (19 V) + bateria',
    'ec': '3,3 V ALW sempre ativo',
    'ldo': 'VIN acima da saída (dropout)',
    'buck': 'VIN conforme o projeto (5/12/19 V)',
    'mosfet': 'Gate 0/5–10 V; dreno conforme o rail',
    'audio': '3,3 V digital + analógico',
    'lan': '3,3 V (+ núcleo 1,0–1,2 V)',
    'superio': '3,3 V sempre ativo',
    'eeprom': '3,3 V ou 5 V (pino 8)',
    'flash-spi': '3,3 V ou 1,8 V (pino 8) — conferir!',
    'usb-pd': 'VBUS 5–20 V negociado',
    'generico': 'Conforme o projeto'
  };

  /* EEPROM I2C 24Cxx: capacidade pelo número (24C02=2 Kbit=256 B…). */
  function decodeEeprom(code) {
    var m = /^24C(01|02|04|08|16|32|64|128|256|512)/.exec(code);
    if (!m) return null;
    var kbit = parseInt(m[1], 10);
    return { kbit: kbit, bytes: kbit * 1024 / 8 };
  }
  /* LDO 1117: sufixo de tensão quando escrito (AMS1117-3.3 / 33). */
  function ldoVolts(text) {
    var m = /1117[- ]?(3[.,]3|33|5[.,]0|50|1[.,]8|18|2[.,]5|25|1[.,]2|12|ADJ)/.exec(upper(text));
    if (!m) return null;
    var v = m[1].replace(',', '.');
    if (v === 'ADJ') return 'ajustável (divisor externo)';
    if (v.length === 2 && v.indexOf('.') < 0) v = v[0] + '.' + v[1];
    return v.replace('.', ',') + ' V';
  }

  /* identify(texto) -> {code, maker, role, name, supply, measure:[],
   * extra, confidence:'alta'|'média', warnings:[]} ou null.
   * Aceita texto maior ("PU4103 RT8223MZQW") e procura o código. */
  function identify(text) {
    var raw = upper(text);
    if (!raw) return null;
    var tokens = raw.split(/[^A-Z0-9]+/).filter(Boolean);
    tokens.push(compact(raw));
    for (var t = 0; t < tokens.length; t++) {
      var tok = tokens[t];
      if (tok.length < 4) continue;
      var ee = decodeEeprom(tok);
      if (ee) return finish(tok, 'vários', 'eeprom',
        'EEPROM I2C 24C' + (ee.kbit < 10 ? '0' : '') + ee.kbit,
        ee.kbit + ' Kbit = ' + ee.bytes + ' bytes', 'alta');
      // flash SPI conhecida: aponta p/ a janela BIOS em vez de chutar
      if (/^(W25Q|W25X|GD25|MX25|EN25|IS25|MT25Q|SST25VF|XM25|P25Q|S25FL|BY25Q)\d/.test(tok))
        return finish(tok, 'flash SPI', 'flash-spi',
          'Flash SPI NOR (BIOS/firmware)', 'janela BIOS (F6) decodifica capacidade/tensão', 'alta');
      for (var i = 0; i < DB.length; i++) {
        if (DB[i].re.test(tok)) {
          var extra = null;
          if (DB[i].role === 'ldo') {
            var lv = ldoVolts(raw);
            if (lv) extra = 'saída ' + lv;
          }
          return finish(tok, DB[i].maker, DB[i].role, DB[i].name, extra, 'alta');
        }
      }
    }
    return null;
    function finish(code, maker, role, name, extra, conf) {
      return {
        code: code, maker: maker, role: role, name: name,
        supply: SUPPLY[role] || SUPPLY.generico,
        measure: (MEASURE[role] || MEASURE.generico).slice(),
        extra: extra || null, confidence: conf || 'média',
        warnings: ['Código de corpo é pista: conferir pinagem, tensão e ' +
          'encapsulamento no datasheet antes de trocar/substituir.']
      };
    }
  }

  /* Pistas pelas redes quando o valor não traz o código. */
  var NET_HINTS = [
    { role: 'charger', label: 'charger (redes ACDET/ACOK/BATDRV)',
      re: /ACDET|ACOK|ACPRN|BATDRV|CHG_(EN|OK)|ACIN/ },
    { role: 'ec', label: 'EC/KBC (redes KBC/EC/LID)',
      re: /(^|_)KBC(_|$)|EC_(RST|ON|PWR)|LID#|LIDSW/ },
    { role: 'pwm-primario', label: 'PWM (redes LX/BOOT/PGOOD/ALW)',
      re: /(^|_)(LX|BOOT|PHASE)\d?(_|$)|PGOOD|_ALW(_|$)|ALWP/ },
    { role: 'usb-pd', label: 'USB-C PD (redes CC/VBUS)',
      re: /(^|_)CC[12](_|$)|VBUS.*(EN|DET)|PD_(RST|INT)/ }
  ];

  /* scanBoard(board) -> [{index,name,value,side,pinCount,info|null,
   * hints:[], score}] — só peças com código reconhecido ou pista
   * forte de rede (≥2 redes da mesma função). */
  function scanBoard(board) {
    if (!board || !board.parts) return [];
    var pinsByPart = {};
    (board.pins || []).forEach(function (pin, i) {
      if (pin.part == null || pin.part < 0) return;
      (pinsByPart[pin.part] = pinsByPart[pin.part] || []).push(i);
    });
    var out = [];
    board.parts.forEach(function (part, idx) {
      var pinIdx = pinsByPart[idx] || [];
      var text = [part.value, part.pkg, part.package, part.footprint]
        .filter(Boolean).join(' ');
      var info = text ? identify(text) : null;
      var hintCount = {}, hints = [];
      pinIdx.forEach(function (pi) {
        var net = upper(board.pins[pi].net || '');
        NET_HINTS.forEach(function (h) {
          if (h.re.test(net)) hintCount[h.role] = (hintCount[h.role] || 0) + 1;
        });
      });
      NET_HINTS.forEach(function (h) {
        if (hintCount[h.role] >= 2) hints.push(h.label + ' ×' + hintCount[h.role]);
      });
      if (!info && !hints.length) return;
      out.push({
        index: idx, name: part.name, value: part.value || '',
        side: part.side || '', pinCount: pinIdx.length,
        info: info, hints: hints,
        score: (info ? 50 : 0) + hints.length * 10 + Math.min(pinIdx.length, 20)
      });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out;
  }

  /* ---------- retrabalho SMD/BGA ---------- */
  var ALLOYS = {
    'sem-chumbo': { label: 'sem chumbo (SAC305)', melt: 217 },
    'com-chumbo': { label: 'com chumbo (Sn63/Pb37)', melt: 183 },
    'baixa-fusao': { label: 'baixa fusão (Bi58/Sn42)', melt: 138 }
  };
  var PART_KINDS = {
    'ci-pequeno': { label: 'CI pequeno / MOSFET (SO-8, QFN, SOT)', peakAdd: 25, soak: '60–90 s a 150–180 °C' },
    'ci-grande': { label: 'CI grande (QFP, EC, PCH pequeno)', peakAdd: 30, soak: '90–120 s a 150–190 °C' },
    'bga': { label: 'BGA (CPU/GPU/PCH)', peakAdd: 35, soak: '120–180 s a 150–200 °C' },
    'conector': { label: 'Conector / plástico sensível', peakAdd: 15, soak: '45–60 s a 130–160 °C' }
  };
  /* reworkProfile(kind, alloy) -> {label, alloyLabel, melt, preheat,
   * soak, peak, dwell, cool, steps:[], warnings:[]} */
  function reworkProfile(kind, alloy) {
    var k = PART_KINDS[kind] || PART_KINDS['ci-pequeno'];
    var a = ALLOYS[alloy] || ALLOYS['sem-chumbo'];
    var peak = a.melt + k.peakAdd;
    return {
      kind: kind in PART_KINDS ? kind : 'ci-pequeno',
      alloy: alloy in ALLOYS ? alloy : 'sem-chumbo',
      label: k.label, alloyLabel: a.label, melt: a.melt,
      preheat: 'Pré-aquecer a placa inteira a 120–150 °C (base/IR) p/ não empenar',
      soak: 'Soak: ' + k.soak + ' (ativa o fluxo, iguala a temperatura)',
      peak: peak,
      peakLabel: 'Pico ~' + peak + ' °C na peça (fusão ' + a.melt + ' °C + margem)',
      dwell: 'Manter acima da fusão por 30–60 s — a peça "assenta"/flutua no fluxo',
      cool: 'Resfriar parado, sem soprar ar frio nem mexer na placa',
      steps: [
        'Foto da posição/pino 1 e dos componentes vizinhos antes de tirar',
        'Proteger vizinhos sensíveis (plástico, bateria RTC, adesivos) com fita Kapton/alumínio',
        'Fluxo generoso; pré-aquecer a placa (não só a peça)',
        'Subir até o pico medindo com termopar perto da peça, não só no display da estação',
        'Retirar com pinça a vácuo/pinça sem forçar; se não soltou, falta calor — não arranque pad',
        'Limpar pads com malha dessoldadora + fluxo, sem raspar a máscara',
        'Conferir pads/trilhas com lupa; reconstruir pad arrancado antes de pôr a peça nova',
        'Peça nova: alinhar pino 1, fluxo, mesmo perfil; conferir soldas com lupa (e raio-X se BGA)',
        'Medir curto nas alimentações da peça ANTES de energizar'
      ],
      warnings: [
        'Perfil é ponto de partida: estação, bico, vazão e massa da placa mudam tudo — calibrar com termopar.',
        'Placa fina/sem chumbo empena fácil: pré-aquecimento e suporte plano valem mais que pico alto.',
        'Baixa fusão (138 °C) facilita tirar, mas contamina a solda nova se não limpar bem os pads.'
      ]
    };
  }
  /* Esfera BGA pelo passo (pitch) — tabela prática de bancada. */
  var BALLS = [
    { pitch: 0.35, ball: 0.20 }, { pitch: 0.40, ball: 0.25 },
    { pitch: 0.50, ball: 0.30 }, { pitch: 0.65, ball: 0.40 },
    { pitch: 0.80, ball: 0.45 }, { pitch: 1.00, ball: 0.55 },
    { pitch: 1.27, ball: 0.76 }
  ];
  function ballForPitch(pitchMm) {
    var p = parseFloat(String(pitchMm).replace(',', '.'));
    if (!isFinite(p) || p <= 0) return null;
    var best = null;
    BALLS.forEach(function (b) {
      if (!best || Math.abs(b.pitch - p) < Math.abs(best.pitch - p)) best = b;
    });
    return {
      pitch: p, ball: best.ball, tablePitch: best.pitch,
      label: 'passo ' + p.toFixed(2).replace('.', ',') + ' mm → esfera ~' +
        best.ball.toFixed(2).replace('.', ',') + ' mm' +
        (Math.abs(best.pitch - p) > 0.01
          ? ' (tabela mais próxima: passo ' + best.pitch.toFixed(2).replace('.', ',') + ' mm)' : ''),
      note: 'Conferir no datasheet/stencil da peça; esfera maior que o passo causa ponte, menor causa solda fria/aberta.'
    };
  }

  var CHECKLIST = [
    { id: 'foto', label: 'Foto da peça, do pino 1 e dos vizinhos antes de tirar' },
    { id: 'codigo', label: 'Código do corpo conferido (foto legível) e substituto é o mesmo/equivalente de datasheet' },
    { id: 'curto-antes', label: 'Curto medido nas alimentações da peça antes da troca (p/ comparar depois)' },
    { id: 'vizinhos', label: 'Vizinhos sensíveis protegidos (Kapton/alumínio); bateria RTC e plásticos longe do calor' },
    { id: 'perfil', label: 'Perfil escolhido p/ a liga da placa e termopar perto da peça' },
    { id: 'pads', label: 'Pads limpos e conferidos com lupa; nenhum pad arrancado/trilha rompida' },
    { id: 'alinhamento', label: 'Peça nova alinhada no pino 1 e soldas conferidas com lupa' },
    { id: 'curto-depois', label: 'Sem curto novo nas alimentações — só então energizar (fonte de bancada com limite de corrente)' }
  ];
  function sanitizeChecks(raw) {
    var out = {};
    if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch (e) { raw = null; } }
    if (!raw || typeof raw !== 'object') return out;
    CHECKLIST.forEach(function (c) { if (raw[c.id]) out[c.id] = true; });
    return out;
  }
  function checklistProgress(checks) {
    checks = sanitizeChecks(checks);
    var done = CHECKLIST.filter(function (c) { return checks[c.id]; }).length;
    return { done: done, total: CHECKLIST.length, ready: done === CHECKLIST.length };
  }

  function report(boardName, found, manual, profile, ball, checks, when) {
    var lines = [];
    lines.push('BoardViewer Plus — identificador de CI + retrabalho');
    lines.push('Placa: ' + (boardName || '(sem placa aberta)'));
    if (when) lines.push('Gerado em: ' + when);
    lines.push('');
    if (manual) {
      lines.push('CÓDIGO CONSULTADO');
      lines.push('  ' + manual.code + ' · ' + manual.maker + ' · ' + manual.name);
      lines.push('  Alimentação típica: ' + manual.supply +
        (manual.extra ? ' · ' + manual.extra : ''));
      manual.measure.forEach(function (m) { lines.push('  medir: ' + m); });
      lines.push('');
    }
    lines.push('CIs RECONHECIDOS NESTA PLACA');
    if (!found || !found.length) lines.push('  (nenhum pelo código/redes do arquivo)');
    (found || []).forEach(function (f) {
      lines.push('  ' + f.name + (f.value ? ' · ' + f.value : '') +
        ' · ' + f.pinCount + ' pinos' +
        (f.info ? ' · ' + f.info.name + ' (' + f.info.maker + ')' : '') +
        (f.hints.length ? ' · pistas: ' + f.hints.join('; ') : ''));
    });
    lines.push('');
    if (profile) {
      lines.push('RETRABALHO — ' + profile.label + ' · ' + profile.alloyLabel);
      lines.push('  ' + profile.preheat);
      lines.push('  ' + profile.soak);
      lines.push('  ' + profile.peakLabel);
      lines.push('  ' + profile.dwell);
      lines.push('  ' + profile.cool);
      if (ball) lines.push('  Esfera BGA: ' + ball.label);
      lines.push('');
    }
    var prog = checklistProgress(checks);
    lines.push('CHECKLIST DE TROCA: ' + prog.done + '/' + prog.total);
    CHECKLIST.forEach(function (c) {
      lines.push('  [' + (checks && checks[c.id] ? 'x' : ' ') + '] ' + c.label);
    });
    lines.push('');
    lines.push('Código de corpo e perfil são ponto de partida — datasheet e termopar mandam.');
    return lines.join('\n');
  }

  return {
    DB: DB, MEASURE: MEASURE, SUPPLY: SUPPLY, ALLOYS: ALLOYS,
    PART_KINDS: PART_KINDS, BALLS: BALLS, CHECKLIST: CHECKLIST,
    identify: identify, decodeEeprom: decodeEeprom, ldoVolts: ldoVolts,
    scanBoard: scanBoard, reworkProfile: reworkProfile,
    ballForPitch: ballForPitch, sanitizeChecks: sanitizeChecks,
    checklistProgress: checklistProgress, report: report
  };
});
