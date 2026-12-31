/* BoardViewer Plus — diagnóstico guiado por sintoma + ordem de
 * serviço / laudo (v25.19)
 * Lógica pura (sem DOM): o técnico escolhe o sintoma (não liga, liga
 * sem vídeo, não carrega, USB morta…) e o app monta um roteiro de
 * conferência NA ORDEM de bancada, casando cada passo com as redes
 * que existem NESTA placa (pelo nome), com as peças principais do
 * setor envolvido (js/sectors.js) e com as medições já registradas
 * (js/bench.js). Cada passo é marcado ✓ ok / ✕ falha / – pular com
 * o valor lido; a primeira falha é o ponto onde a sequência parou.
 * Junto vai a ficha da ordem de serviço (OS, cliente, aparelho,
 * série, status, orçamento, conclusão) salva por placa, e o laudo
 * exportável em TXT / HTML p/ imprimir e o resumo curto p/ mandar
 * ao cliente. É guia de bancada inferido pelo nome das redes —
 * quem confirma é o multímetro e o esquema, não este roteiro.
 * Roda no navegador (window.BoardDiagnosis) e no Node (testes). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardDiagnosis = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Cada sintoma: setores prováveis (ids de js/sectors.js) e passos
   * em ordem. `nets` = padrões (regex, sem diferenciar caixa) p/
   * achar as redes reais da placa naquele passo; `sector` = setor
   * cujas peças principais viram atalho clicável. */
  var SYMPTOMS = [
    { id: 'nao-liga', icon: '🔌', title: 'Não liga / placa morta',
      desc: 'Sem LED, sem consumo ou consumo travado baixo.',
      sectors: ['entrada', 'primarias', 'ec'],
      steps: [
        { id: 'entrada', sector: 'entrada', title: 'Tensão no jack / DCIN',
          check: 'Meça no conector de entrada e depois do fusível/jumper de entrada.',
          expected: '≈ tensão da fonte (ex.: 19–20 V em notebook)',
          nets: ['^DCIN', 'DC_IN', 'VIN', 'ADP', 'AC_BAT', 'CHARGER_IN'] },
        { id: 'bplus', sector: 'entrada', title: 'B+ depois dos MOSFETs de entrada',
          check: 'Meça o rail principal depois dos MOSFETs de entrada/carregador.',
          expected: '≈ tensão da fonte (ou da bateria, sem fonte)',
          nets: ['^B\\+', 'PPBUS', 'VBAT', 'BAT\\+', 'MAIN_B', 'AC_BAT_SYS'] },
        { id: 'acok', sector: 'entrada', title: 'ACIN / ACOK do carregador',
          check: 'Sinal que avisa EC/PCH que a fonte está presente.',
          expected: 'nível alto (≈3,3 V) com a fonte ligada',
          nets: ['ACOK', 'ACIN', 'AC_PRESENT', 'ADP_ID', 'PS_ID'] },
        { id: 'primarias', sector: 'primarias', title: 'Primárias always-on 3V / 5V',
          check: 'Bobinas das primárias e VREG3/VREG5 do PWM primário.',
          expected: '3,3 V e 5 V presentes mesmo “desligado”',
          nets: ['3VALW', '5VALW', '3V3ALW', '5V3ALW', 'VREG3', 'VREG5', '\\+3V3', '\\+5V'] },
        { id: 'ec-alim', sector: 'ec', title: 'Alimentação e clock do EC/SIO',
          check: 'VCC do EC (3,3 V ALW) e cristal/clock dele.',
          expected: '3,3 V no EC; cristal oscilando',
          nets: ['EC_VCC', 'VCC_EC', 'EC_CLK', 'KBC', 'SIO_'] },
        { id: 'botao', sector: 'ec', title: 'Botão de power chega no EC/PCH',
          check: 'PWRBTN# / ON/OFFBTN: cai p/ 0 V ao apertar e volta ao soltar.',
          expected: 'repouso alto, pulso baixo ao apertar',
          nets: ['PWRBTN', 'ONOFF', 'ON_OFF', 'PWRSW', 'PWR_SW'] },
        { id: 'lid', sector: 'ec', title: 'LID# / sensor de tampa (se houver)',
          check: 'Tampa “fechada” falsa impede ligar em vários modelos.',
          expected: 'nível de tampa aberta com a tampa aberta',
          nets: ['LID', 'HALL'] }
      ] },
    { id: 'curto-entrada', icon: '⚡', title: 'Curto na entrada / fonte desarma',
      desc: 'Fonte entra em proteção, LED apaga, cheiro de queimado.',
      sectors: ['entrada', 'primarias'],
      steps: [
        { id: 'imp-dcin', sector: 'entrada', title: 'Impedância DCIN → GND (sem energia)',
          check: 'Multímetro em resistência/diodo, placa sem fonte nem bateria.',
          expected: 'queda de diodo típica, nunca ≈0',
          nets: ['^DCIN', 'VIN', 'ADP'] },
        { id: 'imp-bplus', sector: 'entrada', title: 'Impedância B+ → GND',
          check: 'Se B+ está em curto e DCIN não, o defeito está depois dos MOSFETs.',
          expected: 'sem curto; comparar com placa boa se tiver',
          nets: ['^B\\+', 'PPBUS', 'VBAT'] },
        { id: 'mosfet-entrada', sector: 'entrada', title: 'MOSFETs de entrada (dreno-source)',
          check: 'Diodo interno e curto D-S de cada MOSFET de entrada, fora ou levantando gate.',
          expected: 'diodo num sentido, aberto no outro',
          nets: ['ACDRV', 'BATDRV', 'GATE'] },
        { id: 'imp-primarias', sector: 'primarias', title: 'Impedância 3VALW / 5VALW → GND',
          check: 'Primária em curto derruba a entrada junto.',
          expected: 'sem curto franco',
          nets: ['3VALW', '5VALW', 'VREG'] },
        { id: 'consumo', sector: 'entrada', title: 'Consumo com fonte de bancada',
          check: 'Suba a tensão devagar com limite de corrente e veja quem esquenta (dedo/câmera térmica).',
          expected: 'consumo baixo em repouso; nada fritando',
          nets: ['^B\\+', 'PPBUS'] }
      ] },
    { id: 'liga-sem-video', icon: '🖥️', title: 'Liga, mas sem vídeo',
      desc: 'Ventilador gira, LED acende, tela preta (interna e/ou externa).',
      sectors: ['cpu', 'memoria', 'bios', 'pch', 'video'],
      steps: [
        { id: 'secundarias', sector: 'primarias', title: 'Secundárias sobem (1,05 / 1,8 / 3,3 / 5 V)',
          check: 'Rails S3/S0 depois do botão: se uma falta, não há POST.',
          expected: 'todas presentes e estáveis',
          nets: ['1V05', '1V8', '\\+3V3S', '\\+5VS', '3V3S', '5VS'] },
        { id: 'vcore', sector: 'cpu', title: 'VCORE nas bobinas da CPU',
          check: 'Tensão e impedância p/ GND (VCORE tem impedância baixa por natureza — compare).',
          expected: '≈0,7–1,1 V conforme CPU/estado',
          nets: ['VCORE', 'VCC_GFXCORE', 'CPU_CORE', 'PHASE'] },
        { id: 'memoria', sector: 'memoria', title: 'Alimentação da memória (VDDQ/VTT)',
          check: 'No slot e na bobina; teste um pente/slot por vez.',
          expected: 'VDDQ do DDR (1,2/1,35/1,5 V) e VTT ≈ metade',
          nets: ['VDDQ', 'VTT', 'DDR', 'SPD'] },
        { id: 'bios-vcc', sector: 'bios', title: 'BIOS alimentada e CS# pulsando',
          check: 'VCC da flash (3,3 ou 1,8 V) e CS#/clock SPI ao ligar.',
          expected: 'VCC presente; CS# pulsa na partida',
          nets: ['SPI_CS', 'BIOS', 'FLASH', 'SPI_CLK'] },
        { id: 'reset', sector: 'pch', title: 'PLTRST# sai do reset',
          check: 'Reset da plataforma sobe p/ nível alto depois das alimentações.',
          expected: 'sobe p/ ≈3,3 V e fica',
          nets: ['PLTRST', 'RSMRST', 'PWROK', 'PGOOD'] },
        { id: 'gpu', sector: 'video', title: 'Rails da GPU (se tiver dedicada)',
          check: 'NVVDD/FBVDDQ e enable/PGOOD do regulador da GPU.',
          expected: 'rails presentes; sem curto',
          nets: ['NVVDD', 'FBVDDQ', 'GPU', 'VGA'] },
        { id: 'painel', sector: 'display', title: 'Painel recebe 3,3 V e backlight',
          check: 'Se o externo dá imagem, o defeito é painel/cabo/backlight.',
          expected: '3,3 V no painel; BL_EN alto',
          nets: ['BL_EN', 'BKLT', 'PANEL', 'EDP', 'LVDS'] }
      ] },
    { id: 'desliga', icon: '🔋', title: 'Liga e desliga / reinicia',
      desc: 'Desliga sozinho em segundos/minutos ou só sob carga.',
      sectors: ['termico', 'cpu', 'entrada', 'primarias'],
      steps: [
        { id: 'termico', sector: 'termico', title: 'Ventilador gira e tacômetro responde',
          check: 'Fan parado ou sem retorno de rotação desliga por proteção.',
          expected: '5 V no fan, PWM presente, tach pulsando',
          nets: ['FAN', 'TACH'] },
        { id: 'prochot', sector: 'cpu', title: 'PROCHOT# / proteção térmica',
          check: 'PROCHOT# preso em baixo derruba clock e pode desligar.',
          expected: 'repouso alto; só cai sob calor real',
          nets: ['PROCHOT', 'THERM', 'TEMP'] },
        { id: 'entrada-carga', sector: 'entrada', title: 'B+ estável sob carga',
          check: 'Fonte fraca/jack com mau contato cai quando o consumo sobe.',
          expected: 'B+ sem queda ao ligar/estressar',
          nets: ['^B\\+', 'PPBUS', '^DCIN'] },
        { id: 'vcore-carga', sector: 'cpu', title: 'VCORE / fases sob carga',
          check: 'Fase morta esquenta as outras e desarma o PWM.',
          expected: 'fases equilibradas, sem aquecimento anormal',
          nets: ['VCORE', 'PHASE', 'UGATE', 'LGATE'] },
        { id: 'pgood', sector: 'primarias', title: 'PGOOD/PWROK estável',
          check: 'PGOOD caindo no meio do uso = rail caindo ou proteção atuando.',
          expected: 'alto e estável o tempo todo',
          nets: ['PGOOD', 'PWROK', 'VRMPWRGD'] }
      ] },
    { id: 'nao-carrega', icon: '🔋', title: 'Não carrega / bateria não reconhecida',
      desc: 'Funciona na fonte, mas não carrega ou não enxerga a bateria.',
      sectors: ['bateria', 'entrada', 'ec'],
      steps: [
        { id: 'bat-tensao', sector: 'bateria', title: 'Tensão nos terminais da bateria',
          check: 'Meça a bateria fora e no conector; bateria zerada pode não acordar.',
          expected: 'tensão coerente com a % e o nº de células',
          nets: ['BAT\\+', 'VBAT', 'BAT_P'] },
        { id: 'smb-bat', sector: 'bateria', title: 'SMBus da bateria (clock/dados)',
          check: 'SMB_BAT_CLK/DATA com pull-up e atividade ao conectar.',
          expected: 'repouso alto, pulsos ao comunicar',
          nets: ['SMB_BAT', 'BAT_SMB', 'BAT_CLK', 'BAT_DATA'] },
        { id: 'bat-pres', sector: 'bateria', title: 'Presença / temperatura (TS)',
          check: 'BAT_PRES e TS fora da faixa bloqueiam a carga.',
          expected: 'presença detectada; TS na faixa normal',
          nets: ['BAT_PRES', 'TS_BAT', '_TS', 'THERM_BAT'] },
        { id: 'charger', sector: 'entrada', title: 'Carregador: ACOK e comando de carga',
          check: 'ACOK alto e EC comandando carga (CHG_EN/ILIM).',
          expected: 'ACOK presente; carga habilitada',
          nets: ['ACOK', 'CHG', 'ILIM', 'ACIN'] },
        { id: 'mosfet-bat', sector: 'entrada', title: 'MOSFETs da bateria / BATDRV',
          check: 'Gate do MOSFET da bateria é comandado pelo carregador.',
          expected: 'gate acima do source quando deve conduzir',
          nets: ['BATDRV', 'ACDRV'] }
      ] },
    { id: 'sem-wifi', icon: '📶', title: 'Wi-Fi / Bluetooth sumiu',
      desc: 'Placa de rede sem fio não aparece no sistema.',
      sectors: ['wireless'],
      steps: [
        { id: 'wlan-33', sector: 'wireless', title: '3,3 V no slot WLAN',
          check: 'Alimentação do slot M.2/mini-PCIe.',
          expected: '3,3 V presentes',
          nets: ['WLAN', 'WIFI', 'RF_'] },
        { id: 'rfkill', sector: 'wireless', title: 'W_DISABLE# / RF_KILL liberado',
          check: 'Sinal preso em baixo = rádio desligado por hardware.',
          expected: 'nível alto (rádio ligado)',
          nets: ['W_DISABLE', 'RF_KILL', 'WL_DIS'] },
        { id: 'wlan-clk', sector: 'wireless', title: 'Clock PCIe do slot',
          check: 'Sem clock o dispositivo nem enumera.',
          expected: 'clock presente (osciloscópio)',
          nets: ['WLAN_CLK', 'PCIE_CLK', 'CLKREQ'] },
        { id: 'antena', sector: 'wireless', title: 'Antenas e outra placa p/ teste',
          check: 'Sinal fraco ≠ placa morta: confira antena e teste outra WLAN.',
          expected: 'antenas firmes; troca confirma o defeito',
          nets: ['ANT'] }
      ] },
    { id: 'usb-morta', icon: '🔗', title: 'USB morta / só carrega',
      desc: 'Porta não reconhece dispositivo ou não tem 5 V.',
      sectors: ['usb'],
      steps: [
        { id: 'vbus', sector: 'usb', title: 'VBUS de 5 V na porta',
          check: 'Meça os 5 V no conector com algo plugado.',
          expected: '5 V estáveis sob carga',
          nets: ['VBUS', 'USB_5V', '5V_USB'] },
        { id: 'vbus-en', sector: 'usb', title: 'Enable da chave de VBUS',
          check: 'Chave de carga (load switch) recebendo enable e sem curto na saída.',
          expected: 'enable alto; saída sem curto p/ GND',
          nets: ['USB_EN', 'VBUS_EN', 'OC#', 'USB_OC'] },
        { id: 'dp-dn', sector: 'usb', title: 'D+ / D− e proteções (TVS)',
          check: 'Diodo p/ GND nos dados; TVS em curto mata a porta.',
          expected: 'queda de diodo típica, sem curto',
          nets: ['USB_DP', 'USB_DN', 'USB_P', 'USB_N'] },
        { id: 'usbc-cc', sector: 'usb', title: 'USB-C: CC1/CC2 e PD (se for USB-C)',
          check: 'Sem negociação CC/PD não há carga nem dados.',
          expected: 'CC com pull-up/down coerente',
          nets: ['CC1', 'CC2', 'USB_C', 'PD_'] }
      ] },
    { id: 'sem-som', icon: '🔊', title: 'Sem som / fone não detecta',
      desc: 'Áudio morto, microfone ou detecção do jack falhando.',
      sectors: ['audio'],
      steps: [
        { id: 'codec-alim', sector: 'audio', title: 'Alimentação do codec',
          check: '3,3/5 V (e 1,5/1,8 V em alguns) no codec de áudio.',
          expected: 'rails do codec presentes',
          nets: ['HDA', 'AUDIO', 'CODEC', 'AZ_'] },
        { id: 'hda-clk', sector: 'audio', title: 'Clock HDA / I2S',
          check: 'Sem clock o codec some do sistema.',
          expected: 'clock presente ao ligar',
          nets: ['HDA_CLK', 'BCLK', 'I2S', 'SDATA'] },
        { id: 'jack-det', sector: 'audio', title: 'Detecção do jack (JD)',
          check: 'Sense do conector muda ao plugar o fone.',
          expected: 'nível muda plugando/desplugando',
          nets: ['JD', 'HP_DET', 'MIC_DET', 'JACK'] },
        { id: 'saida', sector: 'audio', title: 'Saída HPOUT / falante',
          check: 'Sinal na saída e amplificador alimentado.',
          expected: 'áudio presente na saída do codec/amp',
          nets: ['HPOUT', 'SPK', 'LINE_OUT'] }
      ] },
    { id: 'sem-ssd', icon: '🗄️', title: 'SSD/HD não detecta',
      desc: 'Armazenamento some no BIOS ou durante o uso.',
      sectors: ['storage'],
      steps: [
        { id: 'ssd-alim', sector: 'storage', title: 'Alimentação do slot (3,3 V NVMe / 5 V SATA)',
          check: 'Meça no conector, com o SSD plugado.',
          expected: 'rail presente e estável',
          nets: ['NVME', 'SSD', 'SATA', 'HDD'] },
        { id: 'ssd-en', sector: 'storage', title: 'Enable / chave do slot',
          check: 'Load switch do slot habilitado e sem curto.',
          expected: 'enable alto; saída sem curto',
          nets: ['SSD_EN', 'NVME_EN', 'HDD_EN'] },
        { id: 'ssd-clk', sector: 'storage', title: 'Clock PCIe/SATA do slot',
          check: 'Sem clock não enumera; confira também CLKREQ#.',
          expected: 'clock presente',
          nets: ['CLKREQ', 'PCIE_CLK', 'SATA_CLK'] },
        { id: 'outro-ssd', sector: 'storage', title: 'Teste com outro SSD conhecido',
          check: 'Separa defeito da placa × defeito do SSD.',
          expected: 'outro SSD detecta = SSD original condenado',
          nets: ['NVME', 'SATA'] }
      ] },
    { id: 'teclado-touch', icon: '⌨️', title: 'Teclado / touchpad morto',
      desc: 'Teclas em fileira mortas ou touchpad sem resposta.',
      sectors: ['teclado', 'ec'],
      steps: [
        { id: 'tp-alim', sector: 'teclado', title: 'Alimentação do touchpad (3,3/5 V)',
          check: 'No conector do flat do touchpad.',
          expected: 'rail presente',
          nets: ['TP_', 'TOUCH', 'PAD_'] },
        { id: 'tp-bus', sector: 'teclado', title: 'Clock/dados do touchpad (I2C/PS2)',
          check: 'Pull-ups e atividade ao tocar.',
          expected: 'repouso alto, pulsos ao usar',
          nets: ['TP_CLK', 'TP_DATA', 'I2C_TP', 'PS2'] },
        { id: 'kb-matriz', sector: 'teclado', title: 'Matriz do teclado (KSI/KSO)',
          check: 'Continuidade do flat e linhas da matriz até o EC.',
          expected: 'sem linha aberta/em curto',
          nets: ['KSI', 'KSO', 'KB_'] },
        { id: 'ec-kb', sector: 'ec', title: 'EC respondendo (teclado é dele)',
          check: 'Se o botão liga e o teclado não, suspeite do EC/flat.',
          expected: 'EC alimentado e com clock',
          nets: ['EC_', 'KBC'] }
      ] },
    { id: 'tela-backlight', icon: '🖥️', title: 'Imagem sem brilho / só externo',
      desc: 'Tela interna apagada ou imagem “fantasma” sem backlight.',
      sectors: ['display'],
      steps: [
        { id: 'painel-33', sector: 'display', title: '3,3 V do painel',
          check: 'Alimentação da lógica do painel no conector eDP/LVDS.',
          expected: '3,3 V presentes',
          nets: ['PANEL', 'EDP', 'LVDS', 'LCD'] },
        { id: 'bl-en', sector: 'display', title: 'BL_EN / habilitação do backlight',
          check: 'Sinal que liga o backlight depois do vídeo.',
          expected: 'sobe p/ alto ao dar imagem',
          nets: ['BL_EN', 'BKLT_EN', 'BLON'] },
        { id: 'bl-pwm', sector: 'display', title: 'PWM de brilho',
          check: 'PWM presente; preso em 0 = tela escura com imagem.',
          expected: 'PWM oscilando conforme o brilho',
          nets: ['BL_PWM', 'BKLT_PWM', 'BRIGHT'] },
        { id: 'bl-alim', sector: 'display', title: 'Alimentação do backlight (boost/LED+)',
          check: 'Tensão dos LEDs e fusível do backlight.',
          expected: 'tensão de LED presente; fusível íntegro',
          nets: ['LED\\+', 'BL_V', 'BKLT_V', 'INV_'] },
        { id: 'cabo', sector: 'display', title: 'Cabo flat e conector',
          check: 'Mau contato no flat é causa clássica — mexa com cuidado e observe.',
          expected: 'sem falha ao movimentar o cabo',
          nets: ['EDP', 'LVDS'] }
      ] },
    { id: 'rede', icon: '🌐', title: 'Rede cabeada morta',
      desc: 'Cabo não detecta, link cai ou fica em 100 Mb.',
      sectors: ['rede'],
      steps: [
        { id: 'phy-alim', sector: 'rede', title: 'Alimentações do PHY',
          check: '3,3 V e rail interno (1,0/1,2 V) do controlador de rede.',
          expected: 'rails presentes',
          nets: ['LAN', 'PHY', 'GBE'] },
        { id: 'phy-clk', sector: 'rede', title: 'Cristal de 25 MHz do PHY',
          check: 'Sem cristal não há link.',
          expected: '25 MHz oscilando',
          nets: ['LAN_CLK', 'XTAL', '25M'] },
        { id: 'mdi', sector: 'rede', title: 'Pares MDI até o RJ45 (magnetics)',
          check: 'Continuidade e diodo p/ GND de cada par; TVS em curto mata um par.',
          expected: 'pares íntegros, sem curto',
          nets: ['MDI', 'LAN_TX', 'LAN_RX'] },
        { id: 'led-rj45', sector: 'rede', title: 'LEDs do RJ45 e outro cabo/switch',
          check: 'Separa placa × cabo/switch antes de condenar o PHY.',
          expected: 'link acende com cabo conhecido bom',
          nets: ['LAN_LED', 'ACT_LED'] }
      ] }
  ];

  var STATUSES = ['recebido', 'em diagnóstico', 'aguardando aprovação',
    'aguardando peça', 'em reparo', 'pronto', 'sem conserto', 'entregue'];

  function symptomById(id) {
    for (var i = 0; i < SYMPTOMS.length; i++)
      if (SYMPTOMS[i].id === id) return SYMPTOMS[i];
    return null;
  }
  function str(v, max) {
    v = v == null ? '' : String(v);
    return v.slice(0, max || 200);
  }

  /* Ficha da OS + respostas do roteiro, saneada p/ localStorage. */
  function sanitizeCase(raw) {
    var out = { symptom: '', os: '', client: '', device: '', serial: '',
      defect: '', status: 'em diagnóstico', budget: '', conclusion: '',
      answers: {}, updated: 0 };
    if (!raw || typeof raw !== 'object') return out;
    if (symptomById(raw.symptom)) out.symptom = raw.symptom;
    ['os', 'client', 'device', 'serial', 'budget'].forEach(function (k) {
      out[k] = str(raw[k], 80);
    });
    out.defect = str(raw.defect, 400);
    out.conclusion = str(raw.conclusion, 800);
    if (STATUSES.indexOf(raw.status) >= 0) out.status = raw.status;
    out.updated = parseInt(raw.updated, 10) || 0;
    var ans = raw.answers && typeof raw.answers === 'object' ? raw.answers : {};
    Object.keys(ans).slice(0, 80).forEach(function (k) {
      var a = ans[k];
      if (!a || typeof a !== 'object') return;
      var result = ['ok', 'fail', 'skip'].indexOf(a.result) >= 0 ? a.result : '';
      var value = str(a.value, 60), note = str(a.note, 200);
      if (!result && !value && !note) return;
      out.answers[str(k, 60)] = { result: result, value: value, note: note,
        ts: parseInt(a.ts, 10) || 0 };
    });
    return out;
  }

  function netNames(board) {
    var seen = {}, out = [];
    ((board && board.pins) || []).forEach(function (pin) {
      if (pin.net && !seen[pin.net]) { seen[pin.net] = 1; out.push(pin.net); }
    });
    return out;
  }

  /* Redes reais da placa que casam com os padrões do passo. */
  function matchNets(patterns, nets) {
    var res = (patterns || []).map(function (p) {
      try { return new RegExp(p, 'i'); } catch (e) { return null; }
    }).filter(Boolean);
    return nets.filter(function (net) {
      return res.some(function (re) { return re.test(net); });
    }).sort(function (a, b) { return a.length - b.length || a.localeCompare(b); })
      .slice(0, 6);
  }

  /* Medição já registrada p/ uma rede (store de js/bench.js). */
  function measurementFor(measurements, net) {
    if (!measurements || !net) return null;
    var direct = measurements['net:' + net];
    if (direct) return direct;
    var keys = Object.keys(measurements);
    for (var i = 0; i < keys.length; i++) {
      var e = measurements[keys[i]];
      if (e && e.net === net) return e;
    }
    return null;
  }

  /* Roteiro do sintoma casado com ESTA placa: redes encontradas,
   * peças principais do setor e medição já feita em cada passo. */
  function plan(symptomId, board, sectorAnalysis, measurements) {
    var sym = symptomById(symptomId);
    if (!sym) return null;
    var nets = netNames(board);
    var bySector = {};
    ((sectorAnalysis && sectorAnalysis.sectors) || []).forEach(function (s) {
      bySector[s.id] = s;
    });
    var steps = sym.steps.map(function (step, i) {
      var matched = matchNets(step.nets, nets);
      var sec = bySector[step.sector] || null;
      var meas = null;
      for (var k = 0; k < matched.length && !meas; k++)
        meas = measurementFor(measurements, matched[k]);
      return {
        n: i + 1, id: sym.id + ':' + step.id, stepId: step.id,
        title: step.title, check: step.check, expected: step.expected,
        sector: step.sector,
        sectorTitle: sec ? sec.title : '', sectorColor: sec ? sec.color : '',
        sectorDetected: !!(sec && sec.detected),
        nets: matched,
        parts: sec && sec.detected ? sec.main.slice(0, 5) : [],
        measurement: meas ? { label: meas.label, raw: meas.raw,
          status: meas.status } : null
      };
    });
    return { symptom: sym, steps: steps,
      sectors: sym.sectors.map(function (id) { return bySector[id] || null; })
        .filter(Boolean) };
  }

  function answerOf(caseData, step) {
    return (caseData && caseData.answers && caseData.answers[step.id]) || null;
  }

  /* Progresso + primeira falha + próximo passo pendente. */
  function progress(caseData, planData) {
    var out = { total: 0, done: 0, ok: 0, fail: 0, skipped: 0,
      firstFail: null, next: null, pct: 0 };
    if (!planData) return out;
    out.total = planData.steps.length;
    planData.steps.forEach(function (step) {
      var a = answerOf(caseData, step);
      if (!a || !a.result) { if (!out.next) out.next = step; return; }
      out.done++;
      if (a.result === 'ok') out.ok++;
      else if (a.result === 'skip') out.skipped++;
      else { out.fail++; if (!out.firstFail) out.firstFail = step; }
    });
    out.pct = out.total ? Math.round(out.done / out.total * 100) : 0;
    return out;
  }

  /* Leitura cautelosa do roteiro: onde parou e o que conferir —
   * hipótese de bancada, nunca laudo fechado sem medição. */
  function verdict(caseData, planData) {
    var p = progress(caseData, planData);
    if (!planData) return { level: 'info',
      text: 'Escolha o sintoma p/ montar o roteiro desta placa.' };
    if (p.firstFail) {
      var a = answerOf(caseData, p.firstFail);
      return { level: 'fail', step: p.firstFail,
        text: 'A sequência parou no passo ' + p.firstFail.n + ' — ' +
          p.firstFail.title + (a && a.value ? ' (lido: ' + a.value + ')' : '') +
          '. Esperado: ' + p.firstFail.expected +
          '. Concentre aí: o que vem depois depende deste passo.' };
    }
    if (p.done === p.total && p.total)
      return { level: 'ok',
        text: 'Roteiro completo sem falha marcada (' + p.ok + ' ok' +
          (p.skipped ? ', ' + p.skipped + ' pulado(s)' : '') +
          '). Se o sintoma continua, o defeito está fora deste roteiro: ' +
          'compare com placa boa, olhe o esquema e considere firmware/BIOS.' };
    if (p.next)
      return { level: 'info', step: p.next,
        text: 'Próximo a conferir: passo ' + p.next.n + ' — ' + p.next.title +
          ' (esperado: ' + p.next.expected + ').' };
    return { level: 'info', text: 'Roteiro montado — comece pelo passo 1.' };
  }

  function resultLabel(result) {
    return result === 'ok' ? '✓ OK' : result === 'fail' ? '✕ FALHA'
      : result === 'skip' ? '– pulado' : '· pendente';
  }

  /* Laudo / OS em TXT: ficha, roteiro com resultados, medições,
   * notas e lista de troca (o que o app já tem desta placa). */
  function reportText(caseData, planData, meta) {
    meta = meta || {};
    var c = sanitizeCase(caseData);
    var sym = planData ? planData.symptom : symptomById(c.symptom);
    var lines = ['ORDEM DE SERVIÇO / LAUDO DE BANCADA — BoardViewer Plus',
      'Gerado em ' + (meta.dateStr || '') +
        (meta.fileName ? ' · boardview: ' + meta.fileName : ''), ''];
    if (c.os) lines.push('OS: ' + c.os);
    if (c.client) lines.push('Cliente: ' + c.client);
    if (c.device) lines.push('Aparelho: ' + c.device);
    if (c.serial) lines.push('Série: ' + c.serial);
    lines.push('Status: ' + c.status);
    if (c.defect) lines.push('Defeito relatado: ' + c.defect);
    if (sym) lines.push('Sintoma no roteiro: ' + sym.icon + ' ' + sym.title);
    if (c.budget) lines.push('Orçamento: ' + c.budget);
    lines.push('');
    if (planData) {
      var p = progress(c, planData);
      lines.push('ROTEIRO DE DIAGNÓSTICO (' + p.done + '/' + p.total +
        ' conferidos · ' + p.ok + ' ok · ' + p.fail + ' falha(s) · ' +
        p.skipped + ' pulado(s))');
      planData.steps.forEach(function (step) {
        var a = answerOf(c, step);
        lines.push(step.n + '. [' + resultLabel(a && a.result) + '] ' +
          step.title);
        lines.push('   Conferir: ' + step.check);
        lines.push('   Esperado: ' + step.expected);
        if (step.nets.length)
          lines.push('   Redes nesta placa: ' + step.nets.join(', '));
        if (a && a.value) lines.push('   Valor lido: ' + a.value);
        if (a && a.note) lines.push('   Nota: ' + a.note);
        if (!a && step.measurement)
          lines.push('   Medição já registrada: ' + step.measurement.label +
            ' = ' + step.measurement.raw);
      });
      lines.push('', 'Leitura do roteiro: ' + verdict(c, planData).text, '');
    }
    if (meta.measurements && meta.measurements.length) {
      lines.push('MEDIÇÕES REGISTRADAS');
      meta.measurements.forEach(function (m) {
        lines.push('- ' + m.label + ' = ' + m.raw +
          (m.status ? ' (' + m.status + ')' : ''));
      });
      lines.push('');
    }
    if (meta.notes && meta.notes.length) {
      lines.push('NOTAS DE REPARO');
      meta.notes.forEach(function (n) {
        lines.push('- ' + n.label + ': ' + n.text);
      });
      lines.push('');
    }
    if (meta.swap && meta.swap.length) {
      lines.push('PEÇAS P/ TROCA/COMPRA');
      meta.swap.forEach(function (s) {
        lines.push('- ' + (s.name || s.label || '') +
          (s.spec ? ' · ' + s.spec : s.value ? ' · ' + s.value : ''));
      });
      lines.push('');
    }
    if (c.conclusion) lines.push('CONCLUSÃO', c.conclusion, '');
    lines.push('Obs.: roteiro inferido pelo nome das redes do boardview — ' +
      'guia de bancada, não substitui esquema nem medição.');
    return lines.join('\n');
  }

  /* Resumo curto p/ mandar ao cliente (WhatsApp etc.). */
  function clientSummary(caseData, planData, meta) {
    meta = meta || {};
    var c = sanitizeCase(caseData);
    var sym = planData ? planData.symptom : symptomById(c.symptom);
    var lines = [];
    lines.push('Olá' + (c.client ? ', ' + c.client.split(' ')[0] : '') +
      '! Atualização do seu aparelho' +
      (c.device ? ' (' + c.device + ')' : '') +
      (c.os ? ' · OS ' + c.os : '') + ':');
    lines.push('Status: ' + c.status + '.');
    if (sym) lines.push('Estamos investigando: ' + sym.title.toLowerCase() + '.');
    if (planData) {
      var p = progress(c, planData);
      if (p.firstFail)
        lines.push('Já localizamos o ponto do problema nos testes da placa ' +
          'e estamos trabalhando nele.');
      else if (p.done)
        lines.push('Já conferimos ' + p.done + ' de ' + p.total +
          ' pontos do roteiro de diagnóstico.');
    }
    if (c.conclusion) lines.push(c.conclusion);
    if (c.budget) lines.push('Orçamento: ' + c.budget + '.');
    lines.push('Qualquer novidade eu aviso por aqui. Obrigado!');
    return lines.join('\n');
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* Laudo em HTML pronto p/ imprimir/salvar em PDF pelo navegador. */
  function reportHtml(caseData, planData, meta) {
    var text = reportText(caseData, planData, meta);
    var c = sanitizeCase(caseData);
    var title = 'Laudo de bancada' + (c.os ? ' — OS ' + c.os : '') +
      (c.device ? ' — ' + c.device : '');
    return '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">' +
      '<title>' + escHtml(title) + '</title><style>' +
      'body{font-family:system-ui,Arial,sans-serif;margin:32px;color:#111}' +
      'h1{font-size:20px}pre{white-space:pre-wrap;font:13px/1.55 ui-monospace,monospace}' +
      '@media print{body{margin:12mm}}</style></head><body><h1>' +
      escHtml(title) + '</h1><pre>' + escHtml(text) + '</pre>' +
      '<script>window.addEventListener("load",function(){' +
      'setTimeout(function(){window.print()},150)})<\/script>' +
      '</body></html>';
  }

  return {
    SYMPTOMS: SYMPTOMS, STATUSES: STATUSES,
    symptomById: symptomById, sanitizeCase: sanitizeCase,
    matchNets: matchNets, measurementFor: measurementFor,
    plan: plan, progress: progress, verdict: verdict,
    resultLabel: resultLabel, reportText: reportText,
    clientSummary: clientSummary, reportHtml: reportHtml
  };
});
