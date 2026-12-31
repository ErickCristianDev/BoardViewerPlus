/* BoardViewer Plus — setores da placa (v25.18)
 * Pedido de Erick (p/ um amigo): saber quais setores são
 * responsáveis por quais funcionamentos da placa. Agrupa os
 * componentes por setor funcional INFERIDO — entrada/carregador,
 * primárias 3V/5V, CPU/VCORE, vídeo, memória, PCH, EC/SIO, BIOS,
 * áudio, rede, USB, HDMI/tela, bateria, ventilador/térmico,
 * teclado/touchpad, armazenamento e sem fio — a partir das redes
 * dos pinos, do valor/referência da peça e da posição (passivo
 * colado num CI âncora tende a ser do setor dele).
 * É inferência p/ orientar o reparo, não o esquema oficial:
 * cada setor diz a confiança, as evidências, o que faz, o sintoma
 * típico quando falha e onde medir primeiro.
 * Lógica pura (sem DOM): navegador (window.BoardSectors) e Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardSectors = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function rx(s) { return new RegExp(s, 'i'); }
  /* net/value: [regex, peso, evidência]. Peso alto = assinatura do
   * setor (rede que só existe ali); peso baixo = pista genérica. */
  var DEFS = [
    { id: 'entrada', minScore: 14, icon: '🔌', title: 'Entrada / carregador', color: '#ff7a00',
      desc: 'Recebe a fonte (19–20 V), protege a entrada (MOSFETs/fusível) e o CI carregador gera o B+ que alimenta a placa e carrega a bateria.',
      symptom: 'Não liga nem acende LED de carga; sem B+ na placa; fonte desarma (curto na entrada).',
      measure: 'Tensão no jack/DCIN, depois B+ depois dos MOSFETs de entrada e ACOK/ACIN do carregador.',
      net: [[rx('(^|_)(DCIN|VIN|ADAPTER|AC_?BAT|DC_?JACK|PWR_?IN|MAIN_?PWR)(_|$)'), 10, 'rede de entrada'],
            [rx('ACOK|ACIN|AC_?DET|ADP_?ID|ADAPTER_?ID'), 8, 'detecção da fonte'],
            [rx('(^|_)(B\\+|DCBATOUT|PPBUS|VBAT|BAT\\+)(_|$)'), 6, 'B+ do sistema'],
            [rx('CHG_?(EN|OK|PG)|CHARGE_?EN|IADP|ILIM|CHRG_OK|_CHG$|ACP_CHG|ACN_CHG'), 8, 'controle do carregador'],
            [rx('VINT20|VSYS\d|VBUS20'), 9, 'entrada 20 V (USB-C/fonte)']],
      value: [[rx('BQ24\\d|BQ25\\d|ISL887|ISL923|RT657|RT658|PU\\d*CHARG|CHARGER'), 16, 'CI carregador'],
              [rx('DC_?JACK|POWER_?JACK|DC_?IN_?CONN'), 14, 'conector da fonte']] },
    { id: 'primarias', minScore: 14, icon: '⚡', title: 'Primárias 3V / 5V (always-on)', color: '#ffd400',
      desc: 'Geram 3,3 V e 5 V sempre ligados (ALW/SUS) que alimentam EC, BIOS, PCH em standby e a sequência de partida.',
      symptom: 'Placa morta com B+ presente; sem 3VALW/5VALW nada acorda, nem o LED.',
      measure: 'Bobinas de 3,3 V e 5 V (PL), VREG3/VREG5 do PWM primário e o enable dele.',
      net: [[rx('3VALW|5VALW|3V3ALW|5V_?ALW|3VSUS|5VSUS|VREG3|VREG5|3V3_?SUS|5V_?SUS'), 12, 'rail always-on'],
            [rx('(^|_)(\\+3V3|3V3|\\+5V|5V)(_|$|A|B|S)'), 4, 'rail 3,3/5 V'],
            [rx('VCC3M|VCC5M|VCC3B|VCC5B|VCC3SW|3D3V|5D0V|P3V3|P5V0|3V3A|5VA'), 10, 'rail 3M/5M (Lenovo)'],
            [rx('ENTRIP|EN_?3V|EN_?5V|3V_?EN|5V_?EN|PWR_?5V3V|VCC5M_EN'), 7, 'enable das primárias']],
      value: [[rx('RT8223|RT6575|TPS51125|TPS51225|TPS51393|SY8288|UP1585|NCP81208|ISL6237|PWM_?3V5V'), 16, 'PWM primário 3V/5V']] },
    { id: 'cpu', icon: '🧠', title: 'CPU / VCORE', color: '#ff3df0',
      desc: 'Processador e o regulador multifase (VCORE) que o alimenta; sem VCORE a placa liga e não dá vídeo nem POST.',
      symptom: 'Liga, gira ventilador e desliga / sem vídeo; VCORE ausente ou em curto (impedância perto de 0 Ω).',
      measure: 'Bobinas do VCORE (tensão e impedância p/ GND), gates dos MOSFETs de fase e PGOOD do PWM da CPU.',
      net: [[rx('VCORE|VCC_?CORE|CPU_?CORE|VDD_?CPU|CORE_?PWR|VCCIN|VCC_?CPU'), 12, 'rail do núcleo'],
            [rx('H_?PROCHOT|PROCHOT|CPU_?PWRGD|VR_?READY|IMVP|VBOOT|CPU_?RST|H_?RESET'), 8, 'sinais da CPU'],
            [rx('UGATE|LGATE|PHASE\\d|PWM\\d_?CPU|CPU_?PWM|DRV_?CPU'), 6, 'fases do VCORE'],
            [rx('DMI|PEG_?RX|PEG_?TX|CPU_?CLK|BCLK'), 5, 'barramento da CPU']],
      value: [[rx('INTEL.*(CORE|CELERON|PENTIUM|ATOM)|RYZEN|ATHLON|CPU_?SOCKET|LGA\\d|BGA.*CPU'), 18, 'processador'],
              [rx('ISL958|NCP81\\d|RT360|TPS536|IR35\\d|MP294|CPU_?PWM'), 13, 'PWM do VCORE']] },
    { id: 'video', icon: '🎮', title: 'Vídeo (GPU / iGPU)', color: '#00e5ff',
      desc: 'GPU dedicada (ou o vídeo integrado) e suas alimentações (NVVDD/FBVDDQ) e memórias de vídeo.',
      symptom: 'Liga sem imagem no interno e no externo; artefatos; GPU esquentando sem dar vídeo.',
      measure: 'NVVDD/FBVDDQ nas bobinas da GPU, enable/PGOOD do regulador e o clock de referência.',
      net: [[rx('NVVDD|FBVDDQ|GPU_?CORE|VCC_?GFX|GFXCORE|GPU_?PWR|VDD_?GPU|PEX_?VDD'), 12, 'rail da GPU'],
            [rx('GPU_?(EN|PG|RST|CLK)|NV_?(EN|PG)|DGPU|MXM|VRAM|GDDR'), 8, 'sinais da GPU'],
            [rx('PEG_?CLK|GPU_?THERM|THERM_?GPU'), 5, 'clock/térmico da GPU']],
      value: [[rx('NVIDIA|GEFORCE|RADEON|AMD.*GPU|GPU_?CHIP|N1[0-9]{3}|TU1\\d\\d|GP10\\d'), 18, 'chip de vídeo'],
              [rx('GDDR\\d|VRAM'), 12, 'memória de vídeo']] },
    { id: 'memoria', icon: '💾', title: 'Memória RAM', color: '#69f0ae',
      desc: 'Slots/módulos DDR e a alimentação da memória (VDDQ/VTT); sem ela a placa não passa do POST.',
      symptom: 'Liga sem vídeo, bip de memória, trava no POST; só funciona com um slot.',
      measure: 'VDDQ (1,2/1,35/1,5 V conforme o DDR) e VTT no slot, SPD/SMBus da memória.',
      net: [[rx('VDDQ|VDD_?MEM|MEM_?VDD|VTT_?MEM|DDR_?VDD|SMB_?MEM|SPD'), 10, 'alimentação/SPD da RAM'],
            [rx('(^|_)(MA\\d|MDQ\\d|DQ\\d|DQS\\d|DM\\d|MEM_?CLK|DDR_?CLK|CK_?MEM|LPDDR)(_|$)'), 7, 'barramento DDR'],
            [rx('MEM_?(EN|PG|RST)|VTT_?EN|DDR_?EN'), 6, 'controle da memória']],
      value: [[rx('DDR[345]|LPDDR|SODIMM|DIMM|SO_?DIMM|MEMORY_?SLOT|RAM_?SLOT|K4A\\d|H5AN|MT53'), 16, 'slot/módulo de memória'],
              [rx('TPS51216|RT8207|UP1728|MEM_?PWM'), 11, 'PWM da memória']] },
    { id: 'pch', icon: '🧩', title: 'PCH / chipset', color: '#40c4ff',
      desc: 'Ponte sul/PCH: gerencia partida (SLP_S3/S5), reset (PLTRST#), relógio RTC, USB, SATA, áudio e rede integrados.',
      symptom: 'Não liga ou liga sem POST; sem PLTRST#; perde data/hora; portas mortas em conjunto.',
      measure: 'Alimentações do PCH (1,05 V/3,3 V SUS), RTCRST#/SRTCRST#, cristal de 32 kHz e SLP_S3/S5.',
      net: [[rx('PLTRST|SLP_S[345]|RSMRST|PCH_?PWR|VCC_?PCH|PCH_?CLK|RTCRST|SRTCRST|INTVRMEN'), 10, 'sequência do PCH'],
            [rx('PCH_?(EN|PG|RST|THERM)|DPWROK|APWROK|SYS_?PWROK'), 7, 'power-ok do PCH'],
            [rx('LPC_?CLK|LPC_?AD|SERIRQ|H_?PWRGD'), 5, 'barramento LPC']],
      value: [[rx('PCH|CHIPSET|HM\\d{2}|QM\\d{2}|BD82|SLJ|DH82|INTEL.*(H\\d{3}|B\\d{3}|Q\\d{3})\\b'), 16, 'chip PCH/chipset'],
              [rx('RTC_?BAT|CR2032|CMOS_?BAT'), 10, 'bateria do RTC']] },
    { id: 'ec', icon: '🎛️', title: 'EC / SIO (controlador)', color: '#b2ff59',
      desc: 'Controlador embutido (KBC/EC/SIO): botão liga/desliga, teclado, ventilador, LED, bateria, LID e a ordem de ligar tudo.',
      symptom: 'Não responde ao botão, LED estranho, ventilador disparado/parado, não carrega, teclado morto.',
      measure: 'Alimentação do EC (3,3 V ALW), PWRBTN#, LID#, ACIN e o clock/cristal do EC.',
      net: [[rx('(^|_)(EC_|KBC|SIO_)|EC_?(EN|PG|RST|CLK)|KBC_?CLK'), 10, 'sinais do EC'],
            [rx('PWRBTN|ON_?OFFBTN|LID_?SW|LID#|EC_?LID|PWR_?LED|CHG_?LED'), 8, 'botão/LID/LED'],
            [rx('SUS_?EN|EC_?SUS|SUSP#|MAINON|EC_?PWROK|EC_?ACIN'), 7, 'sequência do EC']],
      value: [[rx('ENE_?KB|KB9\\d{3}|ITE_?IT|IT8\\d{3}|NPCE|NUVOTON|NPCX|SMSC|MEC\\d{4}|EC_?CHIP|KBC_?CHIP'), 17, 'chip EC/SIO']] },
    { id: 'bios', icon: '💿', title: 'BIOS / firmware (SPI)', color: '#ffd740',
      desc: 'Flash SPI com a BIOS/EC firmware; a placa lê daqui nos primeiros milissegundos da partida.',
      symptom: 'Liga sem vídeo após atualização, consumo travado baixo, nem tenta POST.',
      measure: '3,3 V (ou 1,8 V) no pino VCC da flash, CS# pulsando ao ligar e clock SPI.',
      net: [[rx('SPI_?(CS|CLK|MOSI|MISO|HOLD|WP)|BIOS_?(CS|CLK)|FLASH_?CS|ROM_?CS'), 11, 'barramento SPI da BIOS'],
            [rx('(^|_)(BIOS|SPI_?ROM|FLASH)(_|$)'), 6, 'rede da BIOS']],
      value: [[rx('W25Q|MX25|GD25|EN25|SST25|25Q\\d{2,3}|SPI_?FLASH|BIOS_?CHIP'), 16, 'flash SPI']] },
    { id: 'audio', icon: '🔊', title: 'Áudio', color: '#ff4081',
      desc: 'Codec de áudio (HDA/I2S), amplificador e conectores de fone/microfone e alto-falantes.',
      symptom: 'Sem som, fone não detecta, microfone morto, ruído/estalo.',
      measure: 'Alimentação do codec (3,3/5 V), clock HDA/I2S e detecção do jack (JD).',
      net: [[rx('HDA_|AZALIA|I2S_|CODEC|SPK_|SPEAKER|MIC_|HPOUT|LINEOUT|JACK_?DET|AUD_'), 10, 'sinais de áudio'],
            [rx('AUDIO_?(EN|PG|RST)|AMP_?EN|SPK_?EN'), 6, 'controle do áudio']],
      value: [[rx('ALC\\d{3}|CX207|IDT_?92|92HD|CS42\\d|TAS\\d{4}|AUDIO_?CODEC|REALTEK.*AUDIO'), 16, 'codec de áudio'],
              [rx('AUDIO_?JACK|HEADPHONE|SPEAKER_?CONN'), 11, 'conector de áudio']] },
    { id: 'rede', icon: '🌐', title: 'Rede (Ethernet)', color: '#64ffda',
      desc: 'Controlador/PHY Ethernet e o conector RJ45 com seus transformadores de isolamento.',
      symptom: 'Cabo não detecta, link cai, velocidade travada em 100 Mb, LED do RJ45 morto.',
      measure: 'Alimentações do PHY (3,3/1,0 V), cristal de 25 MHz e os pares MDI até o RJ45.',
      net: [[rx('LAN_|ETH_|MDI\\d|RJ45|PHY_?(EN|RST|CLK)|GBE|PCIE_?LAN'), 10, 'sinais Ethernet'],
            [rx('LAN_?LED|ACT_?LED|LINK_?LED'), 6, 'LEDs de link']],
      value: [[rx('RTL81\\d{2}|RTL82\\d{2}|AR81\\d{2}|I21\\d|825\\d{2}|ETHERNET|LAN_?CHIP|RJ45_?CONN'), 16, 'chip/conector de rede']] },
    { id: 'wireless', icon: '📶', title: 'Sem fio (Wi-Fi / Bluetooth)', color: '#ea80fc',
      desc: 'Slot M.2/mini-PCIe do Wi-Fi/Bluetooth, antenas e os sinais de ligar/desligar o rádio.',
      symptom: 'Wi-Fi some do sistema, Bluetooth não aparece, sinal muito fraco.',
      measure: '3,3 V no slot, W_DISABLE#/RF_KILL e o clock PCIe do slot.',
      net: [[rx('WLAN|WIFI|WI_?FI|BT_?(EN|RST)|RF_?KILL|W_?DISABLE|ANT\\d|WLAN_?LED'), 10, 'sinais sem fio']],
      value: [[rx('WLAN|WIFI|WI_?FI|ANTENNA|M2_?WLAN|NGFF'), 13, 'slot/antena sem fio']] },
    { id: 'usb', icon: '🔗', title: 'USB / USB-C', color: '#82b1ff',
      desc: 'Portas USB, VBUS de 5 V com chave de proteção e, no USB-C, o controlador PD e os pinos CC.',
      symptom: 'Porta morta, só carrega e não transfere, USB-C não negocia carga/vídeo.',
      measure: 'VBUS de 5 V na porta, enable da chave de VBUS e CC1/CC2 no USB-C.',
      net: [[rx('USB.*(DP|DN|TX|RX|VBUS|OC|EN|PWR)|(^|_)VBUS(_|$)|TYPE_?C|USB_?CC\\d|PD_?(EN|INT)'), 10, 'sinais USB'],
            [rx('(^|_)(DP|DN)\\d?(_|$)|USB_?CLK'), 4, 'par USB 2.0']],
      value: [[rx('USB_?(CONN|PORT|TYPE)|TYPE_?C_?CONN|TPS659|PD_?CONTROLLER|USB_?HUB'), 14, 'conector/controlador USB']] },
    { id: 'display', icon: '🖥️', title: 'HDMI / tela (eDP/LVDS)', color: '#ff80ab',
      desc: 'Saída de vídeo externo (HDMI/DP) e o painel interno (eDP/LVDS): alimentação do painel e backlight.',
      symptom: 'Sem imagem só no interno ou só no externo; imagem sem brilho (backlight); tela piscando.',
      measure: 'Alimentação do painel (3,3 V), BL_EN/backlight, HPD do HDMI e 5 V do conector.',
      net: [[rx('HDMI|TMDS|HPD|EDP_|LVDS|LCD_?(EN|PWR|VDD)|PANEL_?(EN|PWR)|BL_?EN|BACKLIGHT|DP_?AUX|DISP_?EN'), 10, 'sinais de tela/HDMI'],
            [rx('INVERTER|BL_?PWM|BKL_?EN|LCD_?CLK'), 6, 'backlight']],
      value: [[rx('HDMI_?CONN|LVDS_?CONN|EDP_?CONN|LCD_?CONN|DISPLAY_?PORT|DP_?CONN'), 14, 'conector de vídeo/tela'],
              [rx('PS862|IT6263|RTD21|LVDS_?CONV|EDP_?CONV'), 12, 'conversor de vídeo']] },
    { id: 'bateria', icon: '🔋', title: 'Bateria', color: '#aeea00',
      desc: 'Conector da bateria, comunicação SMBus com o pack (fuel gauge) e a detecção de presença.',
      symptom: 'Não reconhece a bateria, não carrega, desliga ao tirar a fonte, % travada.',
      measure: 'Tensão nos terminais da bateria, SMBus (SMB_BAT) e o sinal de presença/temperatura (TS).',
      net: [[rx('SMB_?BAT|BAT_?(SMB|CLK|DATA|PRES|DET|TS|TEMP)|BATT_?(EN|DET)|FUEL_?GAUGE|MBAT_PWR|BAT_PWR|BATDRV|BATLOW'), 10, 'comunicação com a bateria'],
            [rx('(^|_)(BAT\\+|BAT_?V|VBAT|BATT)(_|$)'), 5, 'terminal da bateria']],
      value: [[rx('BATTERY_?CONN|BAT_?CONN|JBATT|JBT\\d|BQ40|BQ28|FUEL_?GAUGE'), 14, 'conector/medidor de bateria']] },
    { id: 'termico', icon: '🌡️', title: 'Ventilador / térmico', color: '#ff6e40',
      desc: 'Ventilador (PWM + tacômetro), sensores de temperatura e a proteção térmica que desliga a placa.',
      symptom: 'Ventilador disparado ou parado, desliga por temperatura, erro de fan no POST.',
      measure: 'Alimentação do ventilador (5 V), PWM e o retorno do tacômetro; sensor térmico perto da CPU.',
      net: [[rx('FAN_?(PWM|TACH|EN|PWR|CTRL|ON|FRQ|ID)|CPU_?FAN|SYS_?FAN|THERM|TEMP_?SENSE|TSENSE|THRM'), 10, 'sinais de ventilador/térmico']],
      value: [[rx('FAN_?CONN|JFAN|THERMISTOR|TEMP_?SENSOR|EMC\\d{4}|G781|ADT74'), 13, 'conector/sensor térmico']] },
    { id: 'teclado', icon: '⌨️', title: 'Teclado / touchpad', color: '#b39ddb',
      desc: 'Matriz do teclado (KSI/KSO) ligada ao EC e o touchpad (PS/2 ou I2C) com sua alimentação.',
      symptom: 'Teclas mortas em fileira, touchpad não responde, clique fantasma.',
      measure: '3,3/5 V no conector do touchpad, clock/data (PS2/I2C) e continuidade da matriz do teclado.',
      net: [[rx('KSI\\d|KSO\\d|KBD_|KB_?(CLK|DATA|MATRIX)|VCC3M_KB|TOUCHPAD|TOUCHPANEL|TOUCH_DISABLE|TP_?(CLK|DATA|EN|PWR)|PS2_?(CLK|DATA)'), 10, 'sinais de teclado/touchpad']],
      value: [[rx('KB_?CONN|KEYBOARD_?CONN|TOUCHPAD_?CONN|TP_?CONN|JKB\\d|JTP\\d'), 14, 'conector de teclado/touchpad']] },
    { id: 'storage', icon: '🗄️', title: 'Armazenamento (SSD/HDD)', color: '#90a4ae',
      desc: 'SSD NVMe/SATA, HD e leitor de cartão: alimentação 3,3/5 V e o barramento PCIe/SATA.',
      symptom: 'SSD/HD não detecta, some ao esquentar, erro de boot sem disco.',
      measure: '3,3 V (NVMe) ou 5 V (SATA) no conector e o clock PCIe/SATA do slot.',
      net: [[rx('NVME|SATA|SSD_?(EN|PWR|RST|DTCT)|VCC3_SSD|HDD_?(EN|PWR)|M2_?SSD|PCIE_?SSD|SD_?CARD|CARD_?READER'), 10, 'sinais de armazenamento']],
      value: [[rx('SATA_?CONN|M2_?SSD|SSD_?SLOT|HDD_?CONN|SD_?SLOT|CARD_?READER|JSSD\\d'), 14, 'slot de armazenamento']] }
  ];
  var BY_ID = {};
  DEFS.forEach(function (d) { BY_ID[d.id] = d; });

  function norm(s) {
    return String(s || '').toUpperCase().replace(/[\s-]+/g, '_');
  }
  function isGround(net) { return /^(GND|AGND|DGND|PGND|VSS|GROUND)/.test(norm(net)); }
  function isPowerNet(net) {
    var u = norm(net);
    if (isGround(u)) return false;
    if (/(^|_)(EN|PG|FB|CLK|RST|PWM|GATE)(_|$|#)|PGOOD|SMB|I2C/.test(u)) return false;
    return /(^|_)(VCC|VDD|VIN|VBAT|NVVDD|FBVDDQ|VCORE|VDDQ|VBUS|B\+|PP[A-Z0-9]*|\+?\d+V\d*|3VALW|5VALW|VREG\d|3V3|5V|12V|1V\d)(_|$|A|B|S)/.test(u);
  }
  function isSignalNet(net) {
    return /(_EN|_PG|PGOOD|_RST|RESET|_CLK|SMB|I2C|PWM|_GATE|_FB|ACIN|ACOK|LID|PWRBTN|PLTRST|SLP_|PROCHOT|_INT|_DET|HPD|BL_EN)/i
      .test(String(net || ''));
  }
  function partCenter(part, pins) {
    if (pins && pins.length) {
      var sx = 0, sy = 0;
      pins.forEach(function (p) { sx += p.x; sy += p.y; });
      return { x: sx / pins.length, y: sy / pins.length };
    }
    if (part.p1 && part.p2)
      return { x: (part.p1.x + part.p2.x) / 2, y: (part.p1.y + part.p2.y) / 2 };
    if (part.x != null && part.y != null) return { x: part.x, y: part.y };
    return null;
  }
  function isPassive(name) { return /^(R|C|L|D|FB|F|PR|PC|PL|PD|PF)\d/i.test(name || ''); }
  function isConnector(name) { return /^(J|CN|CON|PJ|USB|HDMI|LAN)\d/i.test(name || ''); }
  function isIC(name) { return /^(U|PU|PQ|Q|IC)\d/i.test(name || ''); }

  /* Pontua cada peça em cada setor pelas redes/valor. */
  function scorePart(part, pins) {
    var nets = {}, netList = [];
    (pins || []).forEach(function (p) {
      if (p.net && !nets[p.net]) { nets[p.net] = 1; netList.push(p.net); }
    });
    var text = norm((part.name || '') + ' ' + (part.value || ''));
    var scores = {};
    DEFS.forEach(function (d) {
      var score = 0, evidence = [], valueScore = 0;
      d.net.forEach(function (rule) {
        var hit = netList.filter(function (n) { return rule[0].test(norm(n)); });
        if (hit.length) {
          score += rule[1] + Math.min(4, hit.length - 1);
          evidence.push(rule[2] + ' (' + hit.slice(0, 2).join(', ') + ')');
        }
      });
      d.value.forEach(function (rule) {
        if (rule[0].test(text)) { score += rule[1]; valueScore += rule[1]; evidence.push(rule[2]); }
      });
      if (score > 0) scores[d.id] = { score: score, evidence: evidence,
                                      valueScore: valueScore };
    });
    return scores;
  }

  function analyze(board) {
    var parts = (board && board.parts) || [];
    var pins = (board && board.pins) || [];
    var pinsByPart = parts.map(function () { return []; });
    pins.forEach(function (p) {
      if (p.part >= 0 && pinsByPart[p.part]) pinsByPart[p.part].push(p);
    });
    var centers = parts.map(function (part, i) {
      return partCenter(part, pinsByPart[i]);
    });
    var xs = [], ys = [];
    centers.forEach(function (c) { if (c) { xs.push(c.x); ys.push(c.y); } });
    ((board && board.outline) || []).forEach(function (p) { xs.push(p.x); ys.push(p.y); });
    var diag = xs.length
      ? Math.hypot(Math.max.apply(null, xs) - Math.min.apply(null, xs),
                   Math.max.apply(null, ys) - Math.min.apply(null, ys)) || 1
      : 1;

    var allScores = parts.map(function (part, i) {
      return scorePart(part, pinsByPart[i]);
    });
    var assigned = parts.map(function () { return null; }); // {id,score,via}
    parts.forEach(function (part, i) {
      var best = null;
      Object.keys(allScores[i]).forEach(function (id) {
        var s = allScores[i][id].score;
        if (!best || s > best.score) best = { id: id, score: s };
      });
      var weakIC = pinsByPart[i].length > 16 && best &&
        !(allScores[i][best.id] || {}).valueScore;
      var minScore = Math.max(weakIC ? 15 : 10,
        best ? (BY_ID[best.id].minScore || 0) : 0);
      if (best && best.score >= minScore)
        assigned[i] = { id: best.id, score: best.score, via: 'redes/valor' };
    });

    /* Posição: passivo/conector sem assinatura forte, colado numa
     * peça âncora já classificada, tende a ser do setor dela
     * (capacitor de filtro do VCORE fica junto das fases). Só com
     * margem clara p/ não pintar a placa inteira de um setor só. */
    var anchors = [];
    assigned.forEach(function (a, i) {
      if (a && a.score >= 14 && centers[i]) anchors.push(i);
    });
    var radius = diag * 0.032;
    parts.forEach(function (part, i) {
      if (assigned[i] || !centers[i]) return;
      if (!isPassive(part.name) && !isConnector(part.name) &&
          pinsByPart[i].length > 8) return;
      var bySector = {};
      anchors.forEach(function (j) {
        if (parts[j].side !== 'both' && part.side !== 'both' &&
            parts[j].side !== part.side) return;
        var dist = Math.hypot(centers[i].x - centers[j].x,
                              centers[i].y - centers[j].y);
        if (dist > radius) return;
        var id = assigned[j].id;
        var bonus = 8 * (1 - dist / radius) +
          ((allScores[i][id] || {}).score || 0);
        if (!bySector[id] || bonus > bySector[id]) bySector[id] = bonus;
      });
      var ranked = Object.keys(bySector)
        .sort(function (a, b) { return bySector[b] - bySector[a]; });
      if (ranked.length && bySector[ranked[0]] >= 5.5 &&
          (ranked.length === 1 ||
           bySector[ranked[0]] - bySector[ranked[1]] >= 2.5))
        assigned[i] = { id: ranked[0], score: Math.round(bySector[ranked[0]]),
                        via: 'posição (perto do setor)' };
    });

    var sectors = DEFS.map(function (d) {
      var mine = [];
      assigned.forEach(function (a, i) { if (a && a.id === d.id) mine.push(i); });
      var netCount = {}, evidence = {};
      mine.forEach(function (i) {
        pinsByPart[i].forEach(function (p) {
          if (p.net && !isGround(p.net))
            netCount[p.net] = (netCount[p.net] || 0) + 1;
        });
        ((allScores[i][d.id] || {}).evidence || []).forEach(function (e) {
          evidence[e] = (evidence[e] || 0) + 1;
        });
      });
      var netsSorted = Object.keys(netCount)
        .sort(function (a, b) { return netCount[b] - netCount[a]; });
      var rails = netsSorted.filter(isPowerNet).slice(0, 6)
        .map(function (n) { return { name: n, pins: netCount[n] }; });
      var signals = netsSorted.filter(function (n) {
          return !isPowerNet(n) && isSignalNet(n);
        }).slice(0, 8)
        .map(function (n) { return { name: n, pins: netCount[n] }; });
      var main = mine.slice().sort(function (a, b) {
        var sa = assigned[a].score + (isIC(parts[a].name) ? 6 : 0) -
          (isPassive(parts[a].name) ? 4 : 0) +
          (isConnector(parts[a].name) ? 5 : 0) +
          Math.min(10, pinsByPart[a].length / 8);
        var sb = assigned[b].score + (isIC(parts[b].name) ? 6 : 0) -
          (isPassive(parts[b].name) ? 4 : 0) +
          (isConnector(parts[b].name) ? 5 : 0) +
          Math.min(10, pinsByPart[b].length / 8);
        return sb - sa;
      }).slice(0, 10).map(function (i) {
        return { index: i, name: parts[i].name,
                 value: parts[i].value || '', side: parts[i].side,
                 pins: pinsByPart[i].length, score: assigned[i].score,
                 via: assigned[i].via };
      });
      var topScore = mine.reduce(function (m, i) {
        return Math.max(m, assigned[i].score);
      }, 0);
      var cx = 0, cy = 0, cn = 0, sides = { top: 0, bottom: 0 };
      mine.forEach(function (i) {
        if (centers[i]) { cx += centers[i].x; cy += centers[i].y; cn++; }
        if (parts[i].side === 'bottom') sides.bottom++; else sides.top++;
      });
      return {
        id: d.id, icon: d.icon, title: d.title, color: d.color,
        desc: d.desc, symptom: d.symptom, measure: d.measure,
        parts: mine, count: mine.length, main: main,
        rails: rails, signals: signals,
        evidence: Object.keys(evidence)
          .sort(function (a, b) { return evidence[b] - evidence[a]; })
          .slice(0, 4),
        confidence: !mine.length ? 'não detectado'
          : topScore >= 16 && mine.length >= 3 ? 'alta'
          : topScore >= 10 ? 'média' : 'baixa',
        centroid: cn ? { x: cx / cn, y: cy / cn } : null,
        sides: sides, detected: mine.length > 0
      };
    });
    var byPart = {};
    assigned.forEach(function (a, i) { if (a) byPart[i] = a.id; });
    var classified = Object.keys(byPart).length;
    return {
      sectors: sectors,
      detected: sectors.filter(function (s) { return s.detected; }),
      byPart: byPart, classified: classified, total: parts.length,
      coverage: parts.length ? Math.round(classified / parts.length * 100) : 0
    };
  }

  function exportText(analysis, fileName, when) {
    var lines = ['Setores da placa (inferidos) — ' + (fileName || 'placa'),
      (when || '') + ' · ' + analysis.classified + '/' + analysis.total +
      ' componentes classificados (' + analysis.coverage + '%)',
      'Inferência por redes/valor/posição — não é o esquema oficial.', ''];
    analysis.detected.forEach(function (s) {
      lines.push(s.icon + ' ' + s.title + ' — ' + s.count +
        ' peças · confiança ' + s.confidence);
      lines.push('  Faz: ' + s.desc);
      lines.push('  Sintoma típico: ' + s.symptom);
      lines.push('  Medir primeiro: ' + s.measure);
      if (s.main.length)
        lines.push('  Peças principais: ' + s.main.map(function (p) {
          return p.name + (p.value ? ' (' + p.value + ')' : '');
        }).join(', '));
      if (s.rails.length)
        lines.push('  Rails: ' + s.rails.map(function (r) {
          return r.name;
        }).join(', '));
      if (s.signals.length)
        lines.push('  Sinais: ' + s.signals.map(function (r) {
          return r.name;
        }).join(', '));
      lines.push('');
    });
    return lines.join('\n');
  }

  return {
    DEFS: DEFS, BY_ID: BY_ID, analyze: analyze, scorePart: scorePart,
    isPowerNet: isPowerNet, isSignalNet: isSignalNet,
    exportText: exportText
  };
});
