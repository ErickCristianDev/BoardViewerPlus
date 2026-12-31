/* BoardViewer Plus — interface e renderização (código original) */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('board'), ctx = canvas.getContext('2d');
  var crossCanvas = $('crosshair'), crossCtx = crossCanvas.getContext('2d');

  var state = {
    board: null, fileName: '',
    side: 'top',            // lado visível: 'top' | 'bottom'
    rotation: 0,            // rotação livre 0–360° (v25)
    mirror: false,          // espelho manual da vista (Shift+M, v25)
    scale: 1, ox: 0, oy: 0, // transformação mundo->tela
    bounds: null,
    selPart: -1, selPin: -1, selNet: '',
    measure: false, measurePins: [],
    tab: 'parts', theme: 'classic', fitScale: 1, pulse: 0, mouse: null,
    nets: [],               // [{name, pins:[idx]}]
    rails: [], railByNet: {}, // alimentações detectadas (v8)
    selRail: '', allPower: false,
    powerFilter: 'all', powerView: 'tree', powerAnalysis: null, // v18
    powerChecks: {}, checksKey: '',
    crosshair: true, mouseScreen: null, // mira em cruz do cursor (v11)
    selKind: '',            // o que foi selecionado por último: part|pin|net (v12)
    notes: {}, notesKey: '', pinByLabel: {}, // anotações de reparo (v12)
    measurements: {}, measKey: '', benchNet: '', benchFrom: '', // bancada (v22)
    compareBoard: null, compareName: '', compareDiff: null, compareFilter: 'all', // comparação (v23)
    auditFilter: 'all', auditCache: null, partCategory: 'all', // auditoria + categorias (v24)
    navHistory: null, navSilent: false, favorites: [], favKey: '', // navegação (v25.03)
    nearRadius: 15, nearOther: false,
    swapList: [], swapKey: '', // ficha técnica + lista de troca (v25.05)
    labQuery: '', labDraft: '', refDraft: '', // laboratório de bancada (v25.07)
    reference: {}, refKey: '', // valores de placa boa (v25.07)
    probeQueue: [], probeKey: '', probeIdx: 0, _probePoints: [], // Modo Sonda (v25.11)
    compatStore: { entries: [], hidden: [] }, compatKey: '', // modelos compatíveis (v25.16)
    compatLibrary: null, compatLibraryLoading: false,
    compatOnline: [], compatStatus: '', compatBusy: false,
    compatDraftModel: '', compatDraftNote: '',
    sectorId: '', sectorCache: null, sectorCacheBoard: null, // setores (v25.18)
    diagCase: null, diagKey: '', // diagnóstico por sintoma + OS (v25.19)
    routeFrom: '', routeTo: '', routeSemi: false, routeResult: null,
    routeHistory: [], routeKey: '', // caminho elétrico (v25.20)
    calc: { injV: '', injR: '', injI: '1', fbV: '0,8', fbTop: '', fbBot: '',
            fbTarget: '', sp: '' }, calcResult: '',
    tool: { code: '', kind: 'auto', value: '', series: 'E24',
            bandCount: 4, bands: ['marrom', 'preto', 'vermelho',
            'dourado', 'marrom', 'vermelho'], connId: '', search: '' },
    toolCache: null, toolCacheBoard: null, // caixa de ferramentas (v25.23)
    thermal: { img: null, photoName: '', marking: false, spots: [],
               key: '', cfg: null }, // foto térmica sobreposta (v25.24)
    workshop: { stock: [], history: [], key: '' }, // oficina (v25.25)
    firmware: { code: '', dump: null, dumpName: '', checks: {}, key: '' }, // BIOS SPI (v25.26)
    chips: { code: '', kind: 'ci-pequeno', alloy: 'sem-chumbo', pitch: '', checks: {}, key: '' }, // CI + retrabalho (v25.27)
    powerup: { profile: 'notebook-19v', stage: 'standby', volts: '', amps: '',
               behavior: 'estavel', fuse: '', note: '', checks: {}, log: [], key: '' }, // energização (v25.28)
    parttest: { part: '', type: 'mosfet', mode: 'diodo', context: 'placa',
                reading: '', reverse: '', expected: '', note: '',
                signal: 'buck-lx', freq: '', period: '', amp: '',
                vin: '19', vout: '3,3', ripple: '', log: [], key: '' }, // teste de peça + osciloscópio (v25.29)
    charge: { source: 'pd', symptom: 'nao-carrega', vin: '', cc1: '',
              cc2: '', acok: '', battV: '', cells: '3', chargeA: '',
              note: '', checks: {}, log: [], key: '' } // carga adaptador/PD/bateria (v25.30)
  };


  state.diagCase = window.BoardDiagnosis
    ? window.BoardDiagnosis.sanitizeCase(null) : { answers: {} };
  // estoque da oficina vale sem placa aberta (v25.25); função definida
  // abaixo é hoisted, então dá p/ chamar já aqui
  try {
    state.workshop.stock = window.BoardWorkshop
      ? window.BoardWorkshop.sanitizeStock(
          localStorage.getItem('boardviewerplus.workshop.stock')) : [];
  } catch (e) { state.workshop.stock = []; }

  /* ---------- configurações / preferências (v14) ---------- */
  var PREF_DEFAULTS = {
    uiTheme: 'dark', boardTheme: 'classic', density: 'normal', fontSize: 13,
    partStyle: 'realistic', // peças: 'classic' (BoardViewer) | 'realistic' (v25.08)
    pinScale: 1, outlineWidth: 1,
    showLabels: true, showPinNumbers: true, showPins: true, showSilk: true,
    showVolts: true, // etiqueta de volts esperados junto da peça (v25.09)
    showRatsnest: true, showPowerPath: true, showCrosshair: true,
    showOther: false, showNotes: true,
    autoUpdate: true, // verificar atualização ao abrir (v25.10)
    selColor: '#ff2020', netColor: '#ffd166', crossColor: '#ffffff',
    zoomSpeed: 1, invertZoom: false, zoomCursor: true,
    showLeft: true, showRight: true, panelLeftWidth: 264, panelRightWidth: 288
  };
  var prefs = {};
  function clampNum(v, lo, hi, fallback) {
    v = parseFloat(v);
    return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
  }
  function sanitizePrefs(raw) {
    var out = {}, k;
    for (k in PREF_DEFAULTS) out[k] = PREF_DEFAULTS[k];
    if (raw && typeof raw === 'object') {
      for (k in PREF_DEFAULTS)
        if (Object.prototype.hasOwnProperty.call(raw, k)) out[k] = raw[k];
    }
    if (['dark', 'classic', 'light'].indexOf(out.uiTheme) < 0) out.uiTheme = 'dark';
    if (['classic', 'green', 'blue', 'black', 'red', 'purple'].indexOf(out.boardTheme) < 0)
      out.boardTheme = 'classic';
    if (['compact', 'normal', 'comfortable'].indexOf(out.density) < 0) out.density = 'normal';
    out.partStyle = window.BoardViewMath
      ? window.BoardViewMath.sanitizePartStyle(out.partStyle)
      : (out.partStyle === 'classic' ? 'classic' : 'realistic');
    out.fontSize = [11, 12, 13].indexOf(parseInt(out.fontSize, 10)) >= 0
      ? parseInt(out.fontSize, 10) : 13;
    out.pinScale = clampNum(out.pinScale, 0.6, 1.8, 1);
    out.outlineWidth = clampNum(out.outlineWidth, 0.5, 2.5, 1);
    out.zoomSpeed = clampNum(out.zoomSpeed, 0.4, 2.5, 1);
    out.panelLeftWidth = window.BoardLayout
      ? window.BoardLayout.sanitizePanelWidth('left', out.panelLeftWidth)
      : Math.round(clampNum(out.panelLeftWidth, 180, 520, 264));
    out.panelRightWidth = window.BoardLayout
      ? window.BoardLayout.sanitizePanelWidth('right', out.panelRightWidth)
      : Math.round(clampNum(out.panelRightWidth, 200, 560, 288));
    ['showLabels', 'showPinNumbers', 'showPins', 'showSilk', 'showVolts',
     'showRatsnest', 'showPowerPath', 'showCrosshair', 'showOther',
     'showNotes', 'autoUpdate', 'invertZoom',
     'zoomCursor', 'showLeft', 'showRight'].forEach(function (key) {
      out[key] = !!out[key];
    });
    ['selColor', 'netColor', 'crossColor'].forEach(function (key) {
      if (!/^#[0-9a-f]{6}$/i.test(String(out[key]))) out[key] = PREF_DEFAULTS[key];
      out[key] = String(out[key]).toLowerCase();
    });
    return out;
  }
  function loadPrefs() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem('boardviewerplus.prefs') || 'null'); }
    catch (e) { raw = null; }
    if (!raw) { // migra o estilo de placa salvo nas versões anteriores
      try {
        var old = localStorage.getItem('boardviewerplus.style');
        if (old) raw = { boardTheme: old };
      } catch (e) { /* sem localStorage */ }
    }
    prefs = sanitizePrefs(raw);
  }
  function savePrefs() {
    try {
      localStorage.setItem('boardviewerplus.prefs', JSON.stringify(prefs));
      localStorage.setItem('boardviewerplus.style', prefs.boardTheme);
    } catch (e) { /* vale só nesta sessão */ }
    var saved = $('prefsSaved');
    if (saved) saved.textContent = 'Salvo automaticamente ✓';
  }
  function hexA(hex, alpha) {
    var n = parseInt(String(hex).slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' +
      (n & 255) + ',' + alpha + ')';
  }
  var CHECK_PREFS = {
    showLabels: 'showLabels', showPins: 'showPins', showOther: 'showOther',
    showRatsnest: 'showRatsnest', showPowerPath: 'showPowerPath',
    showCrosshair: 'showCrosshair', showPinNumbers: 'showPinNumbers',
    showSilk: 'showSilk', showNotes: 'showNotes', showVolts: 'showVolts'
  };
  /* Largura efetiva dos painéis (v27): a desejada/salva, limitada p/
   * a placa nunca sumir em janela pequena (js/layout.js). Só a
   * variável CSS muda — a preferência salva fica intacta. */
  function applyPanelLayout() {
    var L = window.BoardLayout, vw = window.innerWidth || 1400;
    var left = prefs.panelLeftWidth, right = prefs.panelRightWidth;
    if (L) {
      var rightDocked = prefs.showRight && L.panelMode('right', vw) === 'docked';
      var leftDocked = prefs.showLeft && L.panelMode('left', vw) === 'docked';
      right = L.effectivePanelWidth('right', right, vw, 0);
      left = L.effectivePanelWidth('left', left, vw, rightDocked ? right : 0);
      right = L.effectivePanelWidth('right', prefs.panelRightWidth, vw,
        leftDocked ? left : 0);
    }
    document.documentElement.style.setProperty('--panel-left-w', left + 'px');
    document.documentElement.style.setProperty('--panel-right-w', right + 'px');
    var rl = $('resizerLeft'), rr = $('resizerRight');
    if (rl) rl.setAttribute('aria-valuenow', String(prefs.panelLeftWidth));
    if (rr) rr.setAttribute('aria-valuenow', String(prefs.panelRightWidth));
  }
  function applyPrefs(redraw) {
    prefs = sanitizePrefs(prefs);
    state.theme = prefs.boardTheme;
    document.body.dataset.uiTheme = prefs.uiTheme;
    document.body.classList.toggle('classic', prefs.boardTheme === 'classic');
    document.body.classList.toggle('density-compact', prefs.density === 'compact');
    document.body.classList.toggle('density-comfortable', prefs.density === 'comfortable');
    document.body.style.fontSize = prefs.fontSize + 'px';
    applyPanelLayout();
    document.body.classList.toggle('hide-left', !prefs.showLeft);
    document.body.classList.toggle('hide-right', !prefs.showRight);
    Object.keys(CHECK_PREFS).forEach(function (id) {
      var box = $(id);
      if (box) box.checked = !!prefs[CHECK_PREFS[id]];
    });
    var themeSel = $('boardTheme');
    if (themeSel) themeSel.value = prefs.boardTheme;
    state.crosshair = !!prefs.showCrosshair;
    canvas.classList.toggle('crosshair-on', state.crosshair);
    syncPrefsUI();
    if (typeof syncMenuChecks === 'function') syncMenuChecks();
    if (redraw !== false) { resize(); drawCrosshair(); }
  }
  function setPref(key, value) {
    prefs[key] = value;
    if (key === 'showCrosshair') prefs.showCrosshair = !!value;
    savePrefs();
    applyPrefs(true);
  }
  function fmtPrefValue(key, v) {
    if (key === 'panelLeftWidth' || key === 'panelRightWidth') return Math.round(v) + ' px';
    return String(Math.round(v * 100) / 100).replace('.', ',') + '×';
  }
  function syncPrefsUI() {
    document.querySelectorAll('[data-pref]').forEach(function (el) {
      var key = el.getAttribute('data-pref');
      if (el.type === 'checkbox') el.checked = !!prefs[key];
      else el.value = prefs[key];
    });
    document.querySelectorAll('[data-output]').forEach(function (el) {
      var key = el.getAttribute('data-output');
      el.textContent = fmtPrefValue(key, prefs[key]);
    });
    document.querySelectorAll('[data-segment]').forEach(function (group) {
      var key = group.getAttribute('data-segment');
      group.querySelectorAll('button').forEach(function (btn) {
        btn.classList.toggle('active', String(prefs[key]) === btn.getAttribute('data-value'));
      });
    });
    document.querySelectorAll('[data-preset]').forEach(function (btn) {
      btn.classList.toggle('active',
        Math.abs(prefs[btn.getAttribute('data-preset')] -
          parseFloat(btn.getAttribute('data-value'))) < 0.001);
    });
    document.querySelectorAll('[data-color-pref]').forEach(function (group) {
      var key = group.getAttribute('data-color-pref');
      group.querySelectorAll('.swatch').forEach(function (btn) {
        btn.classList.toggle('active',
          btn.getAttribute('data-value').toLowerCase() === prefs[key]);
      });
    });
  }
  var COLOR_PRESETS = ['#ff2020', '#ff7a00', '#ffd166', '#35c26a',
                       '#00cfff', '#4daafc', '#c39bff', '#ffffff'];
  function initPrefsUI() {
    document.querySelectorAll('[data-color-pref]').forEach(function (group) {
      var key = group.getAttribute('data-color-pref');
      COLOR_PRESETS.forEach(function (color) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'swatch';
        btn.style.background = color;
        btn.setAttribute('data-value', color);
        btn.title = color;
        btn.setAttribute('aria-label', 'Usar cor ' + color);
        btn.addEventListener('click', function () { setPref(key, color); });
        group.appendChild(btn);
      });
    });
    document.querySelectorAll('[data-pref]').forEach(function (el) {
      var key = el.getAttribute('data-pref');
      el.addEventListener(el.type === 'range' || el.type === 'color' ? 'input' : 'change',
        function () {
          var v = el.type === 'checkbox' ? el.checked
            : el.type === 'range' ? parseFloat(el.value) : el.value;
          setPref(key, v);
        });
    });
    document.querySelectorAll('[data-segment]').forEach(function (group) {
      var key = group.getAttribute('data-segment');
      group.querySelectorAll('button').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var v = btn.getAttribute('data-value');
          setPref(key, key === 'fontSize' ? parseInt(v, 10) : v);
        });
      });
    });
    document.querySelectorAll('[data-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setPref(btn.getAttribute('data-preset'), parseFloat(btn.getAttribute('data-value')));
      });
    });
    function openPrefs() {
      closeMenus();
      syncPrefsUI();
      $('prefsModal').hidden = false;
      var first = $('prefsModal').querySelector('button,select,input');
      if (first) first.focus();
    }
    function closePrefs() { $('prefsModal').hidden = true; }
    window.__openPrefs = openPrefs;
    $('prefsBtn').addEventListener('click', openPrefs);
    document.querySelectorAll('[data-prefs]').forEach(function (item) {
      item.addEventListener('click', openPrefs);
    });
    $('closePrefsBtn').addEventListener('click', closePrefs);
    $('closePrefsTopBtn').addEventListener('click', closePrefs);
    $('prefsModal').addEventListener('click', function (e) {
      if (e.target === $('prefsModal')) closePrefs();
    });
    $('resetPrefsBtn').addEventListener('click', function () {
      prefs = sanitizePrefs(null);
      document.body.classList.remove('show-left-mobile', 'show-right-mobile');
      savePrefs();
      applyPrefs(true);
      toast('Configurações restauradas para o padrão.', true);
    });
  }
  loadPrefs();

  /* ---------- placa de demonstração ---------- */
  function demoBoard() {
    var parts = [], pins = [];
    function chip(name, x, y, w, h, side, rows, cols, netFn) {
      var idx = parts.length;
      parts.push({ name: name, side: side, type: 'SMD', p1: { x: x, y: y }, p2: { x: x + w, y: y + h } });
      var n = 1;
      for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
        var px = cols === 1 ? x + w / 2 : x + 250 + (w - 500) * c / (cols - 1);
        var py = rows === 1 ? y + h / 2 : y + 250 + (h - 500) * r / (rows - 1);
        pins.push({ x: px, y: py, net: netFn(n), side: side, name: String(n), part: idx, radius: 90 });
        n++;
      }
    }
    function twoPin(name, x, y, side, netA, netB, value) {
      var idx = parts.length;
      parts.push({ name: name, side: side, type: 'SMD', value: value || '', p1: { x: x, y: y }, p2: { x: x + 700, y: y + 400 } });
      pins.push({ x: x + 130, y: y + 200, net: netA, side: side, name: '1', part: idx });
      pins.push({ x: x + 570, y: y + 200, net: netB, side: side, name: '2', part: idx });
    }
    var nets = ['GND', '+3V3', '+5V', 'SDA', 'SCL', 'USB_DP', 'USB_DM', 'TX', 'RX', 'CLK_25M', 'RESET#', 'PPBUS_G3H', '+1V8', 'VCORE', '+12V'];
    chip('U1', 1200, 1400, 3200, 3200, 'top', 6, 6, function (n) { return nets[n % nets.length]; });
    chip('U2', 5600, 1200, 2200, 1600, 'top', 4, 5, function (n) { return nets[(n + 3) % nets.length]; });
    chip('J1', 900, 5600, 3000, 900, 'top', 1, 8, function (n) { return ['GND', 'USB_DP', 'USB_DM', '+5V', 'GND', 'SDA', 'SCL', 'GND'][n - 1]; });
    chip('U3', 6200, 4200, 1800, 1800, 'bottom', 4, 4, function (n) { return nets[(n + 6) % nets.length]; });
    twoPin('R1', 4800, 3400, 'top', '+3V3', 'SDA', '4.7k');
    twoPin('R2', 4800, 4000, 'top', '+3V3', 'SCL', '4.7k');
    twoPin('C1', 8600, 1400, 'top', '+5V', 'GND', '10uF');
    twoPin('C2', 8600, 2100, 'top', 'PPBUS_G3H', 'GND', '22uF');
    twoPin('L1', 8400, 3400, 'top', 'PPBUS_G3H', '+5V', '2.2uH');
    twoPin('D1', 4600, 5600, 'bottom', 'GND', 'RESET#');
    twoPin('Q1', 5800, 6400, 'bottom', 'GND', 'CLK_25M');
    twoPin('R10', 1200, 4200, 'bottom', 'TX', 'RX');
    // caminho das alimentações da demo: entrada -> reguladores -> rails
    chip('JDC1', 9000, 6400, 900, 700, 'top', 1, 3, function (n) { return ['VIN_19V', 'GND', 'VIN_19V'][n - 1]; });
    chip('PU1', 7600, 6200, 1100, 900, 'top', 2, 4, function (n) { return ['VIN_19V', 'GND', '+12V', '+5V', '+12V', 'GND', '+5V', '+3V3'][n - 1]; });
    chip('PU2', 6000, 6400, 900, 800, 'top', 2, 3, function (n) { return ['+5V', 'GND', '+1V8', '+1V8', 'GND', 'VCORE'][n - 1]; });
    twoPin('C3', 8800, 5600, 'top', 'VIN_19V', 'GND', '47uF');
    twoPin('C4', 7000, 5600, 'top', '+12V', 'GND', '22uF');
    twoPin('C5', 5400, 5600, 'top', '+1V8', 'GND', '10uF');
    twoPin('L2', 6600, 5000, 'top', '+5V', 'VCORE', '1uH');
    // v18: cadeia completa p/ árvore/checklist/diagnóstico da demo
    chip('PU3', 8800, 4200, 900, 800, 'top', 2, 3, function (n) { return ['VIN_19V', 'GND', 'PPBUS_G3H', 'PPBUS_G3H', 'GND', 'ACOK'][n - 1]; });
    parts[parts.length - 1].value = 'charger BQ';
    chip('PU4', 7200, 4200, 1000, 800, 'top', 2, 4, function (n) { return ['VIN_19V', 'GND', '3VALW', '5VALW', '3VALW', 'GND', '5VALW', 'PWRGOOD'][n - 1]; });
    chip('UEC1', 5200, 6400, 900, 800, 'top', 2, 3, function (n) { return ['3VALW', 'GND', 'ACIN', 'ACOK', 'LED_CHG#', 'PLTRST#'][n - 1]; });
    parts[parts.length - 1].value = 'EC/KBC';
    twoPin('LED1', 4200, 6400, 'top', 'LED_CHG#', 'GND', 'LED');
    twoPin('C6', 6600, 4200, 'top', '3VALW', 'GND', '22uF');
    twoPin('C7', 6600, 4800, 'top', '5VALW', 'GND', '22uF');
    twoPin('Y1', 3000, 6400, 'top', 'CLK_25M', 'GND', '25MHz');
    chip('U5', 1600, 6400, 1100, 800, 'top', 2, 4, function (n) { return ['VCORE', 'GND', '+1V8', 'EDP_TX', 'PWRGOOD', 'PLTRST#', 'HDMI_TX', 'GND'][n - 1]; });
    parts[parts.length - 1].value = 'GPU';
    // v25.22: variedade realista na demo (MOSFET, eletrolítico
    // redondo, tântalo, toroidal, SOT-23, shunt, fusível, MOV…)
    function custom(name, x, y, w, h, side, value, pinList) {
      var idx = parts.length;
      parts.push({ name: name, side: side, type: 'SMD', value: value || '',
        p1: { x: x, y: y }, p2: { x: x + w, y: y + h } });
      pinList.forEach(function (p) {
        pins.push({ x: x + p[0], y: y + p[1], net: p[2], side: side,
          name: p[3], part: idx, radius: 80 });
      });
    }
    custom('PQ1', 700, 8500, 1150, 850, 'top', 'AON6414 SO-8', [
      [180, 110, 'GND', 'S'], [440, 110, 'GND', 'S'], [700, 110, 'GND', 'S'],
      [960, 110, 'UGATE', 'G'], [180, 740, 'PHASE', 'D'], [440, 740, 'PHASE', 'D'],
      [700, 740, 'PHASE', 'D'], [960, 740, 'PHASE', 'D']]);
    custom('PQ2', 2100, 8500, 1200, 800, 'top', 'DPAK', [
      [160, 400, 'VIN_19V', 'D'], [1040, 180, 'UGATE', 'G'],
      [1040, 400, 'PHASE', 'D'], [1040, 620, 'GND', 'S']]);
    custom('EC1', 3550, 8450, 950, 950, 'top', '470uF/25V eletrolítico', [
      [260, 475, '+12V', '+'], [690, 475, 'GND', '-']]);
    twoPin('TC1', 4700, 8700, 'top', '+5V', 'GND', '47uF tantalum');
    custom('PL2', 5600, 8450, 950, 950, 'top', '10uH toroidal', [
      [300, 475, '+12V', '1'], [650, 475, '+5V', '2']]);
    custom('Q2', 6800, 8550, 800, 700, 'top', 'SOT-23', [
      [150, 150, 'GND', '1'], [150, 550, 'LED_CHG#', '2'],
      [650, 350, '+3V3', '3']]);
    twoPin('PR1', 7800, 8700, 'top', 'VIN_19V', 'PPBUS_G3H', '5mR');
    twoPin('F1', 8800, 8700, 'top', 'VIN_19V', 'VIN_F', '3A');
    custom('TP1', 700, 9600, 500, 500, 'top', '', [[250, 250, '+3V3', '1']]);
    twoPin('D2', 1500, 9700, 'top', 'GND', '+12V', 'Schottky');
    custom('MOV1', 2600, 9550, 800, 800, 'top', 'MOV 275V', [
      [220, 400, 'VIN_19V', '1'], [580, 400, 'GND', '2']]);
    // v25.26: BIOS principal 3,3 V + flash menor de EC 1,8 V na demo
    custom('U6', 4700, 9600, 1100, 800, 'top', 'W25Q64FV SOIC-8 BIOS', [
      [180, 110, 'BIOS_CS#', '1'], [180, 310, 'SPI_MISO', '2'],
      [180, 510, 'SPI_WP#', '3'], [180, 690, 'GND', '4'],
      [920, 690, 'SPI_MOSI', '5'], [920, 510, 'SPI_CLK', '6'],
      [920, 310, 'SPI_HOLD#', '7'], [920, 110, '+3V3', '8']]);
    custom('U7', 6100, 9600, 1100, 800, 'top', 'GD25LQ32 EC firmware', [
      [180, 110, 'EC_CS#', '1'], [180, 310, 'EC_MISO', '2'],
      [180, 510, 'EC_WP#', '3'], [180, 690, 'GND', '4'],
      [920, 690, 'EC_MOSI', '5'], [920, 510, 'EC_CLK', '6'],
      [920, 310, 'EC_HOLD#', '7'], [920, 110, '+1V8', '8']]);
    custom('SW1', 3750, 9600, 700, 700, 'top', '', [
      [120, 120, 'GND', '1'], [580, 120, 'PWRBTN#', '2'],
      [120, 580, 'GND', '3'], [580, 580, 'PWRBTN#', '4']]);
    return {
      format: 'DEMO',
      outline: [{ x: 0, y: 0 }, { x: 10200, y: 0 }, { x: 10200, y: 7600 }, { x: 9200, y: 7600 },
                { x: 9200, y: 8200 }, { x: 10200, y: 8200 }, { x: 10200, y: 10500 },
                { x: 0, y: 10500 }],
      parts: parts, pins: pins,
      nails: [
        { probe: '1', x: 500, y: 500, net: 'GND', side: 'top' },
        { probe: '2', x: 9700, y: 500, net: 'PPBUS_G3H', side: 'top' },
        { probe: '3', x: 500, y: 7700, net: '+3V3', side: 'bottom' }
      ]
    };
  }

  /* ---------- utilidades ---------- */
  function toast(msg, ok, actionLabel, actionFn) {
    var t = $('toast');
    t.textContent = msg; t.className = 'toast' + (ok ? ' ok' : ''); t.hidden = false;
    if (actionLabel && actionFn) {
      var btn = document.createElement('button');
      btn.type = 'button'; btn.textContent = actionLabel;
      btn.addEventListener('click', function () { t.hidden = true; actionFn(); });
      t.appendChild(btn);
    }
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.hidden = true; }, actionLabel ? 12000 : 4500);
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function computeBounds(b) {
    var xs = [], ys = [];
    b.outline.forEach(function (p) { xs.push(p.x); ys.push(p.y); });
    b.pins.forEach(function (p) { xs.push(p.x); ys.push(p.y); });
    (b.nails || []).forEach(function (p) { xs.push(p.x); ys.push(p.y); });
    if (!xs.length) return { minX: 0, minY: 0, maxX: 100, maxY: 100 };
    var mnx = Infinity, mny = Infinity, mxx = -Infinity, mxy = -Infinity;
    for (var i = 0; i < xs.length; i++) {
      if (xs[i] < mnx) mnx = xs[i];
      if (xs[i] > mxx) mxx = xs[i];
      if (ys[i] < mny) mny = ys[i];
      if (ys[i] > mxy) mxy = ys[i];
    }
    return { minX: mnx, minY: mny, maxX: mxx, maxY: mxy };
  }
  function indexNets() {
    var map = {};
    state.board.pins.forEach(function (p, i) {
      if (!p.net) return;
      (map[p.net] = map[p.net] || []).push(i);
    });
    state.nets = Object.keys(map).sort().map(function (n) { return { name: n, pins: map[n] }; });
  }
  function partPins(i) {
    var out = [];
    state.board.pins.forEach(function (p, idx) { if (p.part === i) out.push(idx); });
    return out;
  }
  function visibleSide(side) {
    return side === 'both' || side === state.side || $('showOther').checked;
  }

  /* ---------- transformação de coordenadas ---------- */
  // mundo (x direita, y cima) -> placa orientada (flip/rotação) -> tela
  function orient(p) {
    return window.BoardViewMath.orient(p, state.bounds, state.side,
      state.rotation, state.mirror);
  }
  function toScreen(p) {
    var o = orient(p);
    return { x: state.ox + o.x * state.scale, y: state.oy - o.y * state.scale };
  }
  function fit() {
    if (!state.board) return;
    var r = canvas.getBoundingClientRect();
    var pts = state.board.outline.length ? state.board.outline : state.board.pins;
    var os = pts.map(orient);
    var xs = os.map(function (p) { return p.x; }), ys = os.map(function (p) { return p.y; });
    var w = Math.max.apply(null, xs) - Math.min.apply(null, xs) || 1;
    var h = Math.max.apply(null, ys) - Math.min.apply(null, ys) || 1;
    state.scale = Math.min(r.width / w, r.height / h) * 0.92;
    state.fitScale = state.scale;
    var cx = (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2;
    var cy = (Math.min.apply(null, ys) + Math.max.apply(null, ys)) / 2;
    state.ox = r.width / 2 - cx * state.scale;
    state.oy = r.height / 2 + cy * state.scale;
    draw();
  }
  function centerOn(p) {
    var r = canvas.getBoundingClientRect(), o = orient(p);
    state.ox = r.width / 2 - o.x * state.scale;
    state.oy = r.height / 2 + o.y * state.scale;
  }

  function isGroundNet(net) {
    return /^(GND|AGND|DGND|PGND|VSS|GROUND|EARTH|CHASSIS)/i.test(net || '');
  }
  function isPowerNet(net) {
    return /^(VCC|VDD|VBAT|VIN|VOUT|PP[A-Z0-9_]*|\+?\d+V\d*|PWR|POWER|AVDD|DVDD)/i.test(net || '');
  }

  /* ---------- alimentações principais (v8) ---------- */
  var RAIL_COLORS = {
    entrada: '#ff7a00', gnd: '#35c26a', vcore: '#ff3df0', generica: '#ff5da2',
    24: '#ff5252', 19: '#ff7a00', 16: '#ff9500', 12: '#ffd400', 9: '#c6ff00',
    5: '#ff2d2d', 3.3: '#00cfff', 2.5: '#b26bff', 1.8: '#00e5a0',
    1.5: '#69f0ae', 1.35: '#40c4ff', 1.2: '#7c4dff', 1.05: '#ff80ab',
    1: '#ff80ab', 0.9: '#ea80fc', 0.8: '#b388ff'
  };
  var RAIL_PALETTE = ['#ffea00', '#00e5ff', '#ff6e40', '#69f0ae', '#e040fb',
                      '#40c4ff', '#ffd740', '#ff4081', '#64ffda', '#b2ff59'];
  // Extrai a tensão do nome da rede: +3V3, 3.3V, PP5V, VCC1V8, 12V_AUX…
  function railVoltage(u) {
    var m = u.match(/(?:^|[^0-9])([0-9]{1,2})V([0-9]{1,2})(?![0-9])/) ||
            u.match(/(?:^|[^0-9])([0-9])D([0-9])V(?![0-9])/) ||
            u.match(/(?:^|[^0-9])([0-9]{1,2})[._]([0-9]{1,2})V(?![0-9])/) ||
            u.match(/(?:^|[^0-9])([0-9]{1,2})V(?![0-9A-Z]*[0-9])/);
    if (!m) return null;
    var v = parseFloat(m[1] + '.' + (m[2] || '0'));
    return (v > 0 && v <= 60) ? v : null;
  }
  function fmtVoltage(v) {
    return String(v).replace('.', ',').replace(/,0$/, '') + ' V';
  }
  // Classifica uma rede como alimentação (ou null). Sinais de controle
  // (_EN, _PG, _FB…) não são rail, mesmo com nome parecido.
  function classifyRail(name) {
    var u = String(name || '').toUpperCase().replace(/\s+/g, '');
    if (!u) return null;
    if (/(_EN|_ENABLE|_PG|PGOOD|PWRGOOD|ACOK|ACIN|_FB|_SNS|_SENSE|_REF|_CLK|_RST|RESET|PLTRST|_PWM|_DRV|_GATE|_BOOT|_LX|_SW|_PHASE|_COMP|_SS|_ILIM|LED)/.test(u))
      return null;
    if (isGroundNet(u))
      return { kind: 'gnd', group: 'Terra (GND)', voltage: 0, rank: 900 };
    var v = railVoltage(u);
    var entrada = /^(VIN|DCIN|AC_?BAT|ADAPTER|PPBUS|B\+|VBAT|DCBAT|BAT\+|MAIN_?PWR|PWR_?IN|DC_?JACK|\+?19V|\+?20V)/.test(u) ||
                  /(^|_)VIN(_|$)/.test(u);
    if (entrada)
      return { kind: 'entrada', group: 'Entrada principal', voltage: v, rank: 0 };
    if (/VCORE|VCC_?CORE|CPU_?V|VDD_?CPU|CORE_?V/.test(u))
      return { kind: 'vcore', group: 'Núcleo (VCORE)', voltage: v, rank: 500 };
    var nomeRail = /^(\+|PP|VCC|VDD|AVDD|DVDD|PWR|POWER|VOUT|VSYS|VREG|V_)/.test(u) ||
                   /(^|_)(3V3|5V|12V|1V8|1V5|1V2|1V05|2V5|0V9|3VALW|5VALW|3VS|5VS|12VS)(_|$|A|B|S|W)/.test(u) ||
                   /VALW|VSUS|_ALW(_|$)|_SUS(_|$)/.test(u);
    if (v != null && (nomeRail || /^[+]?[0-9]/.test(u)))
      return { kind: 'tensao', group: fmtVoltage(v), voltage: v, rank: 100 - v };
    if (nomeRail || isPowerNet(u))
      return { kind: 'generica', group: 'Alimentações (sem tensão no nome)', voltage: null, rank: 600 };
    return null;
  }
  function railColor(rail, idx) {
    if (rail.kind === 'tensao' && RAIL_COLORS[rail.voltage]) return RAIL_COLORS[rail.voltage];
    if (RAIL_COLORS[rail.kind]) return RAIL_COLORS[rail.kind];
    return RAIL_PALETTE[idx % RAIL_PALETTE.length];
  }
  function indexRails() {
    state.rails = []; state.railByNet = {};
    state.nets.forEach(function (n) {
      var c = classifyRail(n.name);
      if (!c) return;
      var parts = {};
      n.pins.forEach(function (i) {
        var p = state.board.pins[i];
        if (p.part >= 0) parts[p.part] = true;
      });
      var rail = { name: n.name, pins: n.pins, parts: Object.keys(parts).map(Number),
                   kind: c.kind, group: c.group, voltage: c.voltage, rank: c.rank };
      state.rails.push(rail);
      state.railByNet[n.name] = rail;
    });
    state.rails.sort(function (a, b) {
      return a.rank - b.rank || b.pins.length - a.pins.length ||
             a.name.localeCompare(b.name);
    });
    state.rails.forEach(function (rail, i) { rail.color = railColor(rail, i); });
    // v18: categoria primária/secundária, quem gera, árvore e sequência
    state.powerAnalysis = window.BoardPower
      ? window.BoardPower.analyze(state.board, state.rails) : null;
  }
  function filteredRails() {
    if (!window.BoardPower || state.powerFilter === 'all') return state.rails;
    return window.BoardPower.filterRails(state.rails, state.powerFilter);
  }
  function categoryBadge(rail) {
    if (!rail.category) return '';
    return '<span class="cat-badge cat-' + rail.category + '" title="Classificação inferida: ' +
      esc(rail.categoryReason || '') + '">' + esc(rail.categoryLabel) + '</span>';
  }
  // Caminho sugerido do rail: começa no conector/entrada (ou na borda da
  // placa) e visita os componentes pelo vizinho mais próximo. É um guia
  // visual pelos pinos — NÃO é a trilha real da placa.
  function powerPath(rail) {
    if (rail._path) return rail._path;
    var b = state.board, byPart = {};
    rail.pins.forEach(function (i) {
      var p = b.pins[i];
      if (p.part < 0) return;
      (byPart[p.part] = byPart[p.part] || []).push(i);
    });
    var partIdx = Object.keys(byPart).map(Number);
    if (!partIdx.length) { rail._path = []; return rail._path; }
    function isConnector(i) {
      return /^(J|P|CN|DC|CON|USB|BAT)/i.test(b.parts[i].name || '');
    }
    var bd = state.bounds;
    function edgeDist(i) {
      var p = b.pins[byPart[i][0]];
      return Math.min(p.x - bd.minX, bd.maxX - p.x, p.y - bd.minY, bd.maxY - p.y);
    }
    var start = partIdx.filter(isConnector)
      .sort(function (a, c) { return edgeDist(a) - edgeDist(c); })[0];
    if (start == null)
      start = partIdx.slice().sort(function (a, c) { return edgeDist(a) - edgeDist(c); })[0];
    var left = partIdx.filter(function (i) { return i !== start; });
    var stops = [], cur = null;
    var curPart = start;
    while (curPart != null) {
      // pino representativo: o do rail mais perto do ponto atual
      var rep = byPart[curPart][0], bestD = Infinity;
      byPart[curPart].forEach(function (i) {
        var p = b.pins[i];
        var d = cur ? Math.hypot(p.x - cur.x, p.y - cur.y) : edgeDist(curPart);
        if (d < bestD) { bestD = d; rep = i; }
      });
      stops.push({ part: curPart, pin: rep });
      cur = b.pins[rep];
      if (!left.length) break;
      var bi = 0; bestD = Infinity;
      left.forEach(function (pi, k) {
        byPart[pi].forEach(function (i) {
          var p = b.pins[i], d = Math.hypot(p.x - cur.x, p.y - cur.y);
          if (d < bestD) { bestD = d; bi = k; }
        });
      });
      curPart = left.splice(bi, 1)[0];
    }
    rail._path = stops;
    return stops;
  }
  function pinLabel(i) {
    var pin = state.board.pins[i];
    var pn = pin.part >= 0 && state.board.parts[pin.part] ? state.board.parts[pin.part].name : '?';
    return pn + '.' + (pin.name || '');
  }
  function fmtDist(a, b) {
    var d = Math.hypot(a.x - b.x, a.y - b.y);
    var scaled = /BVR|BDV|ASC|CAD|GenCAD|KiCad|EAGLE|IPC|Pick|Gerber|Excellon|TVW/.test(state.board.format); // unidades ~µm
    if (scaled) return (d / 1000).toFixed(2) + ' mm (' + Math.round(d) + ' un.)';
    if (/^(FZ|CAE)$/.test(state.board.format)) // coordenadas em thou
      return (d * 0.0254).toFixed(2) + ' mm (' + Math.round(d) + ' thou)';
    return Math.round(d) + ' un. do arquivo';
  }

  /* ---------- desenho ---------- */
  function resize() {
    var r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, r.width * dpr);
    canvas.height = Math.max(1, r.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    crossCanvas.width = canvas.width;
    crossCanvas.height = canvas.height;
    crossCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
    drawCrosshair();
  }
  /* ---------- mira em cruz do cursor (v11, estilo BoardViewer) ----------
     Canvas de sobreposição leve: redesenha só as linhas da mira a cada
     movimento (via requestAnimationFrame), sem redesenhar a placa —
     acompanha pan/zoom sem travar e não captura clique/seleção/medição. */
  var crossRaf = 0;
  function drawCrosshair() {
    var r = canvas.getBoundingClientRect();
    crossCtx.clearRect(0, 0, r.width, r.height);
    var m = state.mouseScreen;
    if (!state.crosshair || !m) return;
    // alinhado ao pixel p/ linha de 1px nítida, igual à cruz da referência
    var x = Math.round(m.x) + 0.5, y = Math.round(m.y) + 0.5;
    crossCtx.save();
    // guias finas atravessando a área do canvas (alinhamento)
    crossCtx.strokeStyle = hexA(prefs.crossColor, .38);
    crossCtx.lineWidth = 1;
    crossCtx.beginPath();
    crossCtx.moveTo(0, y); crossCtx.lineTo(r.width, y);
    crossCtx.moveTo(x, 0); crossCtx.lineTo(x, r.height);
    crossCtx.stroke();
    // cruz central mais clara, como o + da imagem do BoardViewer
    var arm = 11;
    crossCtx.strokeStyle = hexA(prefs.crossColor, .92);
    crossCtx.beginPath();
    crossCtx.moveTo(x - arm, y); crossCtx.lineTo(x + arm, y);
    crossCtx.moveTo(x, y - arm); crossCtx.lineTo(x, y + arm);
    crossCtx.stroke();
    crossCtx.restore();
  }
  function scheduleCrosshair() {
    if (crossRaf) return;
    crossRaf = requestAnimationFrame(function () {
      crossRaf = 0;
      drawCrosshair();
    });
  }
  function setCrosshair(on) {
    state.crosshair = !!on;
    prefs.showCrosshair = state.crosshair; savePrefs(); syncPrefsUI();
    var box = $('showCrosshair');
    if (box) box.checked = state.crosshair;
    canvas.classList.toggle('crosshair-on', state.crosshair);
    drawCrosshair();
  }
  var THEMES = {
    green:  { a: '#14684a', b: '#0a3d2a', edge: '#2ee6a8', silk: 'rgba(235,255,244,.85)', other: 'rgba(180,220,200,.45)' },
    blue:   { a: '#174a7a', b: '#0b2c4d', edge: '#5ec8ff', silk: 'rgba(235,247,255,.88)', other: 'rgba(180,210,240,.45)' },
    black:  { a: '#2b2f36', b: '#13161b', edge: '#9fb4c7', silk: 'rgba(240,244,248,.9)',  other: 'rgba(200,210,220,.4)' },
    red:    { a: '#7a1f24', b: '#470f13', edge: '#ff8a7a', silk: 'rgba(255,240,235,.88)', other: 'rgba(240,190,180,.45)' },
    purple: { a: '#4b2a7a', b: '#2a1547', edge: '#c39bff', silk: 'rgba(247,240,255,.9)',  other: 'rgba(215,195,245,.45)' }
  };
  // sprites de pad com brilho metálico (pré-renderizados: rápido p/ 10 mil pinos)
  var padSprites = {};
  function padSprite(kind) {
    if (padSprites[kind]) return padSprites[kind];
    var c = document.createElement('canvas'); c.width = c.height = 48;
    var g = c.getContext('2d');
    var cols = {
      gold:   ['#fff6cf', '#f7cf5a', '#a8741a'],
      silver: ['#ffffff', '#d3dde6', '#71808f'],
      gnd:    ['#d9ffe4', '#4ade80', '#15803d'],
      pwr:    ['#ffe1e1', '#f87171', '#b91c1c'],
      net:    ['#fff8d6', '#ffd166', '#b45309'],
      sel:    ['#ffe4ec', '#ef476f', '#9d174d']
    }[kind];
    var grad = g.createRadialGradient(17, 15, 3, 24, 24, 23);
    grad.addColorStop(0, cols[0]); grad.addColorStop(0.55, cols[1]); grad.addColorStop(1, cols[2]);
    g.beginPath(); g.arc(24, 24, 22, 0, 7); g.fillStyle = grad; g.fill();
    g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 2; g.stroke();
    g.beginPath(); g.arc(17, 15, 6, 0, 7); g.fillStyle = 'rgba(255,255,255,.55)'; g.fill();
    padSprites[kind] = c; return c;
  }
  var texturePattern = null;
  function boardTexture() {
    if (texturePattern) return texturePattern;
    var c = document.createElement('canvas'); c.width = c.height = 90;
    var g = c.getContext('2d');
    for (var i = 0; i < 260; i++) {
      g.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.045) + ')';
      g.fillRect(Math.random() * 90, Math.random() * 90, 1.3, 1.3);
      g.fillStyle = 'rgba(0,0,0,' + (Math.random() * 0.07) + ')';
      g.fillRect(Math.random() * 90, Math.random() * 90, 1.3, 1.3);
    }
    texturePattern = ctx.createPattern(c, 'repeat');
    return texturePattern;
  }
  function outlinePath(b) {
    ctx.beginPath();
    b.outline.forEach(function (pt, i) {
      var s = toScreen(pt);
      if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    });
    ctx.closePath();
  }
  var pulseRaf = 0;
  function ensurePulse() {
    if (pulseRaf || (!state.selNet && state.selPin < 0 && !state.measurePins.length && !state.allPower && !state.selRail)) return;
    var tick = function () {
      pulseRaf = 0;
      if (!state.selNet && state.selPin < 0 && !state.measurePins.length && !state.allPower && !state.selRail) return;
      state.pulse = (performance.now() % 1400) / 1400;
      draw();
    };
    pulseRaf = requestAnimationFrame(tick);
  }

  /* ---------- desenho das alimentações (v8) ---------- */
  function drawRailPath(rail, r, numbered) {
    var b = state.board;
    var stops = powerPath(rail).filter(function (s) {
      return visibleSide(b.pins[s.pin].side);
    });
    if (stops.length < 2) return;
    var pts = stops.map(function (s) { return toScreen(b.pins[s.pin]); });
    ctx.save();
    ctx.strokeStyle = rail.color; ctx.globalAlpha = 0.85;
    ctx.lineWidth = numbered ? 1.6 : 1;
    ctx.setLineDash([8, 5]); ctx.lineDashOffset = -state.pulse * 26;
    ctx.beginPath();
    pts.forEach(function (pt, i) { if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y); });
    ctx.stroke();
    ctx.setLineDash([]);
    // setas no meio de cada trecho, apontando o sentido do caminho
    ctx.fillStyle = rail.color;
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], c = pts[i];
      var mx = (a.x + c.x) / 2, my = (a.y + c.y) / 2;
      var ang = Math.atan2(c.y - a.y, c.x - a.x), sz = numbered ? 5.5 : 4;
      if (Math.hypot(c.x - a.x, c.y - a.y) < 26) continue;
      ctx.beginPath();
      ctx.moveTo(mx + Math.cos(ang) * sz, my + Math.sin(ang) * sz);
      ctx.lineTo(mx + Math.cos(ang + 2.5) * sz, my + Math.sin(ang + 2.5) * sz);
      ctx.lineTo(mx + Math.cos(ang - 2.5) * sz, my + Math.sin(ang - 2.5) * sz);
      ctx.closePath(); ctx.fill();
    }
    if (numbered) {
      stops.slice(0, 60).forEach(function (s, k) {
        var pt = pts[k];
        if (pt.x < -30 || pt.y < -30 || pt.x > r.width + 30 || pt.y > r.height + 30) return;
        ctx.beginPath(); ctx.arc(pt.x, pt.y - 11, 7, 0, 7);
        ctx.fillStyle = rail.color; ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.65)'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#111';
        ctx.font = '800 9px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(k + 1), pt.x, pt.y - 10.5);
      });
    }
    ctx.restore();
  }
  function drawPowerOverlay(r) {
    if (!state.board || (!state.allPower && !state.selRail)) return;
    var b = state.board, showPath = $('showPowerPath').checked;
    var rails = state.allPower ? filteredRails()
      : [state.railByNet[state.selRail]].filter(Boolean);
    // caminhos primeiro (atrás dos anéis dos pinos)
    if (showPath && $('showRatsnest').checked)
      rails.forEach(function (rail) {
        if (rail.pins.length <= 900) drawRailPath(rail, r, !state.allPower);
      });
    rails.forEach(function (rail) {
      rail.pins.forEach(function (i) {
        var pin = b.pins[i];
        if (!visibleSide(pin.side)) return;
        var s = toScreen(pin);
        if (s.x < -30 || s.y < -30 || s.x > r.width + 30 || s.y > r.height + 30) return;
        var rad = Math.max(2.5, Math.min(8, state.scale * 65)) * prefs.pinScale;
        ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, 7);
        ctx.fillStyle = rail.color; ctx.globalAlpha = state.allPower ? 0.92 : 1;
        ctx.fill(); ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 1.2; ctx.stroke();
        if (i === state.selPin) {
          ctx.beginPath(); ctx.arc(s.x, s.y, rad + 5, 0, 7);
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
        }
      });
      // test points do rail também acendem
      b.nails.forEach(function (n) {
        if (n.net !== rail.name || !visibleSide(n.side)) return;
        var s = toScreen(n);
        ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, 7);
        ctx.fillStyle = rail.color; ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 1.2; ctx.stroke();
      });
    });
  }


  /* ---------- setores da placa (v25.18) ----------
   * Agrupa as peças por setor funcional inferido (js/sectors.js);
   * clicar num setor pinta as peças dele na cor do setor. */
  function sectorAnalysis() {
    if (!state.board || !window.BoardSectors) return null;
    if (state.sectorCacheBoard !== state.board) {
      state.sectorCacheBoard = state.board;
      state.sectorCache = window.BoardSectors.analyze(state.board);
    }
    return state.sectorCache;
  }
  function activeSector() {
    var a = sectorAnalysis();
    if (!a || !state.sectorId) return null;
    return a.sectors.filter(function (s) { return s.id === state.sectorId; })[0] || null;
  }
  function drawSectorOverlay(r) {
    var sec = activeSector();
    if (!sec || !sec.parts.length) return;
    var b = state.board;
    ctx.save();
    sec.parts.forEach(function (i) {
      var part = b.parts[i];
      if (!part || !visibleSide(part.side)) return;
      var rc = partRect(part); if (!rc) return;
      if (rc.x + rc.w < -40 || rc.y + rc.h < -40 ||
          rc.x > r.width + 40 || rc.y > r.height + 40) return;
      polyPath(rc.pts);
      ctx.fillStyle = hexA(sec.color, 0.30); ctx.fill();
      ctx.strokeStyle = sec.color; ctx.lineWidth = 1.8; ctx.stroke();
    });
    if (sec.centroid) {
      var c = toScreen(sec.centroid);
      if (c.x > -80 && c.y > -40 && c.x < r.width + 80 && c.y < r.height + 40) {
        var label = sec.icon + ' ' + sec.title + ' · ' + sec.count + ' peças';
        ctx.font = '700 12px system-ui'; ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        var tw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(8,12,18,.88)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(c.x - tw / 2 - 9, c.y - 13, tw + 18, 26, 7);
        else ctx.rect(c.x - tw / 2 - 9, c.y - 13, tw + 18, 26);
        ctx.fill();
        ctx.strokeStyle = sec.color; ctx.lineWidth = 1.6; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.fillText(label, c.x, c.y + 0.5);
      }
    }
    ctx.restore();
  }
  /* Caminho elétrico (v25.20): linha numerada ligando os pinos de
   * cada elo (guia visual entre os componentes do caminho, não é a
   * trilha real da placa). */
  function drawRouteOverlay(r) {
    var route = state.routeResult;
    if (!route || !route.ok || !route.points || route.points.length < 2) return;
    var b = state.board;
    var pts = route.points.map(function (i) { return b.pins[i]; })
      .filter(Boolean);
    if (pts.length < 2) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = 5;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    pts.forEach(function (pt, i) {
      var q = toScreen(pt);
      if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
    });
    ctx.stroke();
    ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 2.6;
    ctx.setLineDash([9, 5]); ctx.lineDashOffset = -state.pulse * 30;
    ctx.stroke(); ctx.setLineDash([]);
    pts.forEach(function (pt, i) {
      var q = toScreen(pt);
      if (q.x < -30 || q.y < -30 || q.x > r.width + 30 || q.y > r.height + 30)
        return;
      ctx.beginPath(); ctx.arc(q.x, q.y, 10, 0, 7);
      ctx.fillStyle = i === 0 ? '#35c26a'
        : i === pts.length - 1 ? '#ff5252' : '#0b2a33';
      ctx.fill();
      ctx.strokeStyle = '#00e5ff'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = '700 10px system-ui';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), q.x, q.y + 0.5);
    });
    ctx.restore();
  }
  function fitRoute(route) {
    if (!route || !route.points || !route.points.length) return;
    var pts = route.points.map(function (i) { return state.board.pins[i]; })
      .filter(Boolean);
    if (!pts.length) return;
    var os = pts.map(orient);
    var xs = os.map(function (q) { return q.x; });
    var ys = os.map(function (q) { return q.y; });
    var w = Math.max.apply(null, xs) - Math.min.apply(null, xs) || 1;
    var h = Math.max.apply(null, ys) - Math.min.apply(null, ys) || 1;
    var r = canvas.getBoundingClientRect();
    var target = Math.min(r.width / w, r.height / h) * 0.7;
    state.scale = Math.max(state.fitScale * 0.8,
      Math.min(state.fitScale * 8, target));
    var cx = (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2;
    var cy = (Math.min.apply(null, ys) + Math.max.apply(null, ys)) / 2;
    state.ox = r.width / 2 - cx * state.scale;
    state.oy = r.height / 2 + cy * state.scale;
  }
  function fitSector(sec) {
    if (!sec || !sec.parts.length) return;
    var pts = [];
    sec.parts.forEach(function (i) {
      var part = state.board.parts[i];
      var box = window.BoardViewMath.partBox(part);
      if (box) pts.push({ x: box.x1, y: box.y1 }, { x: box.x2, y: box.y2 });
    });
    if (!pts.length) return;
    var os = pts.map(orient);
    var xs = os.map(function (p) { return p.x; });
    var ys = os.map(function (p) { return p.y; });
    var w = Math.max.apply(null, xs) - Math.min.apply(null, xs) || 1;
    var h = Math.max.apply(null, ys) - Math.min.apply(null, ys) || 1;
    var r = canvas.getBoundingClientRect();
    var target = Math.min(r.width / w, r.height / h) * 0.72;
    state.scale = Math.max(state.fitScale * 0.8,
      Math.min(state.fitScale * 6, target));
    var cx = (Math.min.apply(null, xs) + Math.max.apply(null, xs)) / 2;
    var cy = (Math.min.apply(null, ys) + Math.max.apply(null, ys)) / 2;
    state.ox = r.width / 2 - cx * state.scale;
    state.oy = r.height / 2 + cy * state.scale;
  }
  function selectSector(id) {
    state.sectorId = state.sectorId === id ? '' : id;
    var sec = activeSector();
    if (sec) {
      // lado onde está a maioria das peças do setor
      var side = sec.sides.bottom > sec.sides.top ? 'bottom' : 'top';
      if (side !== state.side) setSide(side);
      fitSector(sec);
      toast(sec.icon + ' ' + sec.title + ': ' + sec.count +
        ' peças destacadas (confiança ' + sec.confidence +
        ', inferido das redes/posição).', true);
    }
    renderList(); draw(); updateStatus();
  }

  /* ---------- estilo BoardViewer clássico (v5) ---------- */
  /* Retângulo do componente já girado (v25): polígono de 4 cantos na
   * tela + caixa envolvente p/ LOD/corte. Em 0/90/180/270 coincide
   * com o retângulo alinhado de antes. */
  function partRect(part) {
    var box = window.BoardViewMath.partBox(part);
    if (!box) return null;
    var padW = Math.max(1, Math.min(6, state.scale * 55)) / state.scale;
    var pts = window.BoardViewMath.boxCorners(box, padW).map(toScreen);
    var xs = pts.map(function (q) { return q.x; });
    var ys = pts.map(function (q) { return q.y; });
    var x = Math.min.apply(null, xs), y = Math.min.apply(null, ys);
    return { x: x, y: y, w: Math.max.apply(null, xs) - x,
             h: Math.max.apply(null, ys) - y, pts: pts,
             cx: (pts[0].x + pts[2].x) / 2, cy: (pts[0].y + pts[2].y) / 2,
             bw: (box.x2 - box.x1 + padW * 2) * state.scale,
             bh: (box.y2 - box.y1 + padW * 2) * state.scale };
  }
  function polyPath(pts) {
    ctx.beginPath();
    pts.forEach(function (q, i) {
      if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
    });
    ctx.closePath();
  }
  /* Nome do componente girando junto do eixo comprido do corpo (v26):
   * resistor/capacitor estreito e comprido ganha o nome deitado ao longo
   * dele (vertical quando o corpo é vertical), como no BoardViewer;
   * corpo fino demais recebe o nome ao lado. Quem decide tamanho/posição
   * é BoardViewMath.labelLayout (testado); aqui só desenha. */
  function drawPartName(part, rc, sel, color, availableLong, labelShift) {
    var lay = window.BoardViewMath.labelLayout(part.name, rc.bw, rc.bh, sel,
      availableLong, prefs.partStyle);
    if (!lay) return;
    var a = rc.pts[0];
    var c = lay.vertical ? rc.pts[3] : rc.pts[1];
    var vx = c.x - a.x, vy = c.y - a.y, len = Math.hypot(vx, vy) || 1;
    vx /= len; vy /= len;
    var ang = Math.atan2(vy, vx);
    if (ang > Math.PI / 2) ang -= Math.PI;       // nunca de cabeça p/ baixo
    if (ang < -Math.PI / 2) ang += Math.PI;
    var px = rc.cx + vx * (labelShift || 0), py = rc.cy + vy * (labelShift || 0);
    if (lay.beside) { // desloca p/ cima do corpo na tela
      var nx = -vy, ny = vx;
      if (ny > 0) { nx = -nx; ny = -ny; }
      px += nx * lay.offset; py += ny * lay.offset;
    }
    ctx.save();
    ctx.translate(px, py); ctx.rotate(ang);
    ctx.fillStyle = color;
    ctx.font = '600 ' + lay.fontSize + 'px Arial, system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(part.name, 0, 0);
    ctx.restore();
  }
  /* Etiqueta de volts esperados junto da peça (v25.09, pedido do
   * Erick): resumo das tensões inferidas das redes dos pinos
   * (js/volts.js) numa caixinha logo abaixo do corpo, em coordenadas
   * de tela (não gira de cabeça p/ baixo). Some afastado (LOD em
   * BoardVolts.labelFont), selecionada sempre mostra, outro lado
   * apagado. Sem tensão conhecida no nome das redes, sem etiqueta —
   * nada de número inventado. */
  function drawPartVolts(part, partIdx, rc, sel, other) {
    if (!prefs.showVolts || !window.BoardVolts) return;
    var fs = window.BoardVolts.labelFont(rc.bw, rc.bh, sel,
      state.board.pins.length);
    if (!fs) return;
    if (part._volts === undefined)
      part._volts = window.BoardVolts.partSummary(state.board, partIdx);
    if (!part._volts) return;
    var txt = '⚡ ' + part._volts;
    ctx.save();
    if (other && !sel) ctx.globalAlpha = 0.55;
    ctx.font = '700 ' + fs + 'px Arial, system-ui, sans-serif';
    var tw = ctx.measureText(txt).width, padX = 5, th = fs + 6;
    var cx = rc.x + rc.w / 2, cy = rc.y + rc.h + th / 2 + 3;
    if (cy + th / 2 > canvas.clientHeight - 4) cy = rc.y - th / 2 - 3;
    rrPath(cx - tw / 2 - padX, cy - th / 2, tw + padX * 2, th, 4);
    ctx.fillStyle = sel ? 'rgba(46,32,4,.94)' : 'rgba(10,10,10,.78)';
    ctx.fill();
    ctx.strokeStyle = sel ? prefs.selColor : 'rgba(255,209,102,.45)';
    ctx.lineWidth = sel ? 1.4 : 1;
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, cx, cy + 0.5);
    ctx.restore();
  }
  /* Passada própria depois dos pinos: a etiqueta fica por cima e
   * legível, sem o pino do vizinho tapando o valor. */
  function drawAllPartVolts(r, b) {
    if (!prefs.showVolts || !window.BoardVolts) return;
    b.parts.forEach(function (part, i) {
      if (!visibleSide(part.side)) return;
      var rc = partRect(part); if (!rc) return;
      if (rc.x + rc.w < -60 || rc.y + rc.h < -60 ||
          rc.x > r.width + 60 || rc.y > r.height + 60) return;
      drawPartVolts(part, i, rc, i === state.selPart,
        part.side !== 'both' && part.side !== state.side);
    });
  }
  /* ---------- corpo realista do componente (v25.04) ----------
   * Pedido do Erick vendo R/C como "quadrado longo" vazio: resistor e
   * capacitor SMD ganham corpo proporcional no centro com terminais/
   * pads metálicos nas pontas (nos pinos de verdade), diodo com faixa,
   * capacitor polarizado com marca quando o arquivo dá a pista, CI
   * com corpo, leads e pino 1, conector com carcaça e contatos,
   * cristal como lata metálica, transistor com leads. O estilo vem
   * do prefixo + nº de pinos (BoardViewMath.componentKind), sem
   * inventar dado elétrico. LOD por tamanho na tela: longe, só o
   * contorno simples de antes (placa grande continua leve).
   * Retorna { labelLong, labelColor } p/ o nome caber no centro
   * livre do corpo, sem nascer atrás dos pinos/terminais. */
  function partPinIdxs(part, i) {
    if (part._pins) return part._pins;
    var out = [];
    state.board.pins.forEach(function (p, idx) { if (p.part === i) out.push(idx); });
    return out;
  }
  function rrPath(x, y, w, h, rad) {
    rad = Math.max(0, Math.min(rad || 0, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
  function drawComponentBody(part, partIdx, rc, opt) {
    var V = window.BoardViewMath;
    var idxs = partPinIdxs(part, partIdx);
    var kind = part._kind || (part._kind = V.componentKind(part, idxs.length));
    var detail = V.componentDetail(rc.bw, rc.bh, state.board.pins.length);
    var L = Math.max(rc.bw, rc.bh), W = Math.min(rc.bw, rc.bh);
    var classic = opt.classic, other = opt.other, sel = opt.sel;
    var out = { labelLong: L * 0.86, labelColor: classic ? '#9a9a9a' : '#eef4fb',
                detail: detail, labelShift: 0 };
    if (!detail) return out; // longe: quem chama desenha o simples
    // eixo comprido do corpo na tela (gira/flipa junto da placa)
    var a0 = rc.pts[0], a1 = rc.bw >= rc.bh ? rc.pts[1] : rc.pts[3];
    var ux = a1.x - a0.x, uy = a1.y - a0.y, ul = Math.hypot(ux, uy) || 1;
    ux /= ul; uy /= ul;
    var vx = -uy, vy = ux;
    var pins = idxs.map(function (i) {
      var pin = state.board.pins[i], s = toScreen(pin);
      return { pin: pin, x: (s.x - rc.cx) * ux + (s.y - rc.cy) * uy,
               y: (s.x - rc.cx) * vx + (s.y - rc.cy) * vy };
    });
    // paleta contida: no clássico quase monocromática, nos temas um
    // pouco mais viva; outro lado sempre apagado
    var metal = other ? '#5c6167' : '#c9ced6', metalEdge = other ? '#3c4046' : '#767d88';
    var bodyCols = {
      resistor: ['#2b2119', '#3d2f24'], capacitor: ['#8a653c', '#a67c4a'],
      electrolytic: ['#1c2733', '#2a3949'], tantalum: ['#9a5208', '#c2711a'],
      diode: ['#17191d', '#262a31'], led: ['#8a5a1d', '#b07a2a'],
      inductor: ['#33302c', '#45403a'], ic: ['#1d2129', '#2b303c'],
      mosfet: ['#191d24', '#272d38'], transistor: ['#1d2129', '#2b303c'],
      shunt: ['#9aa1ab', '#bcc2cb'], mov: ['#1d4e89', '#2a68b0'],
      connector: ['#262b33', '#343b46'],
      crystal: ['#aab1ba', '#c6ccd4'], fuse: ['#c9b489', '#ddc9a0'],
      switch: ['#262b33', '#343b46'], testpoint: ['#262b33', '#343b46'],
      generic2: ['#23272f', '#31363f'], generic: ['#23272f', '#31363f']
    }[kind] || ['#23272f', '#31363f'];
    if (kind === 'capacitor' && V.isPolarizedCap(part))
      bodyCols = ['#9a5208', '#bc6a14']; // polarizado SMD sem pista do tipo
    if (other) bodyCols = ['#2a2d31', '#35393f'];
    var lightBody = !other && (kind === 'capacitor' || kind === 'crystal' ||
      kind === 'fuse' || kind === 'led' || kind === 'tantalum' ||
      kind === 'shunt' || kind === 'electrolytic');
    out.labelColor = lightBody ? '#241708' : classic ? '#c8c8c8' : '#eef4fb';
    if (sel && !lightBody) out.labelColor = '#ffffff';

    ctx.save();
    if (other) ctx.globalAlpha = 0.55;
    ctx.translate(rc.cx, rc.cy);
    ctx.rotate(Math.atan2(uy, ux));
    function rect(cx, cy, w, h, rad, fill, stroke, lw) {
      rrPath(cx - w / 2, cy - h / 2, w, h, rad);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = (lw || 1) * prefs.outlineWidth; ctx.stroke();
      }
    }
    function pad(cx, cy, w, h) {
      rect(cx, cy, w, h, Math.min(2.5, h * 0.12), metal, metalEdge, 0.9);
      if (detail > 1 && h > 10) // brilho do terminal, sem gradiente caro
        rect(cx, cy - h * 0.28, Math.max(1.5, w * 0.82), Math.max(1, h * 0.13), 1,
          other ? 'rgba(255,255,255,.10)' : 'rgba(255,255,255,.42)', null);
    }
    function body(cx, cy, w, h, rad) {
      rect(cx, cy, w, h, rad, bodyCols[0],
        sel ? prefs.selColor : classic ? '#7a7a7a' : 'rgba(255,255,255,.28)',
        sel ? 1.5 : 1);
      if (detail > 1 && h > 12) // face superior levemente mais clara
        rect(cx, cy - h * 0.24, w * 0.94, h * 0.4, rad * 0.8, bodyCols[1], null);
    }
    function circle(cx, cy, r, fill, stroke, lw) {
      ctx.beginPath(); ctx.arc(cx, cy, Math.max(0.5, r), 0, 7);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = (lw || 1) * prefs.outlineWidth; ctx.stroke();
      }
    }
    function leadsToPins(bw2, bh2, maxPins) {
      if (detail <= 1 || !pins.length || pins.length > (maxPins || 96)) return;
      ctx.strokeStyle = metalEdge;
      ctx.lineWidth = Math.max(1.2, Math.min(4, W * 0.055));
      ctx.lineCap = 'round';
      pins.forEach(function (q) {
        var ex = Math.max(-bw2 / 2, Math.min(bw2 / 2, q.x));
        var ey = Math.max(-bh2 / 2, Math.min(bh2 / 2, q.y));
        if (Math.hypot(q.x - ex, q.y - ey) < 2.5) return;
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(q.x, q.y); ctx.stroke();
        pad(q.x, q.y, Math.max(3, Math.min(11, L * 0.05)),
          Math.max(3, Math.min(11, W * 0.09)));
      });
      ctx.lineCap = 'butt';
    }
    /* Capacitor eletrolítico redondo visto de cima (v25.22): lata
     * cilíndrica com topo metálico, válvula de segurança riscada,
     * faixa do negativo no lado do pino − e "+" no positivo.
     * MOV é o disco azul primo dele, sem polaridade. */
    if (kind === 'electrolytic' || kind === 'mov') {
      pins.forEach(function (q) {
        pad(q.x, q.y, Math.max(5, L * 0.2), Math.max(4, W * 0.34));
      });
      var rOut = Math.min(L, W) * 0.47;
      circle(0, 0, rOut, bodyCols[0],
        sel ? prefs.selColor : classic ? '#7a7a7a' : 'rgba(255,255,255,.3)',
        sel ? 1.6 : 1.1);
      if (kind === 'mov') {
        if (detail > 1) {
          circle(0, 0, rOut * 0.78, bodyCols[1], null);
          ctx.strokeStyle = other ? 'rgba(255,255,255,.15)' : 'rgba(255,255,255,.4)';
          ctx.lineWidth = Math.max(1, rOut * 0.05);
          ctx.beginPath();
          ctx.arc(0, 0, rOut * 0.55, Math.PI * 1.05, Math.PI * 1.55); ctx.stroke();
        }
        out.labelColor = other ? '#777' : '#eaf2fb';
      } else {
        // faixa do negativo: arco claro na manga, rumo ao pino −
        var posP = pins.filter(function (q) {
          return /^(\+|P|POS|ANODE|ANODO|ÂNODO|1)$/i.test(String(q.pin.name || ''));
        })[0] || pins[0];
        var negP = pins.filter(function (q) { return q !== posP; })[0];
        if (detail > 1 && negP) {
          var na = Math.atan2(negP.y, negP.x);
          ctx.strokeStyle = other ? '#6b6f75' : '#d8dee6';
          ctx.lineWidth = Math.max(2, rOut * 0.2);
          ctx.beginPath();
          ctx.arc(0, 0, rOut * 0.9, na - 0.62, na + 0.62); ctx.stroke();
        }
        circle(0, 0, rOut * 0.8, other ? '#565b62' : '#b9c0c9', metalEdge, 1);
        if (detail > 1 && rOut > 13) {
          // válvula riscada no topo (cruz/K) + brilho da lata
          ctx.strokeStyle = other ? 'rgba(0,0,0,.3)' : 'rgba(70,78,88,.75)';
          ctx.lineWidth = Math.max(1, rOut * 0.045);
          ctx.beginPath();
          ctx.moveTo(-rOut * 0.52, 0); ctx.lineTo(rOut * 0.52, 0);
          ctx.moveTo(0, -rOut * 0.52); ctx.lineTo(0, rOut * 0.52);
          ctx.stroke();
          ctx.strokeStyle = other ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.55)';
          ctx.beginPath();
          ctx.arc(0, 0, rOut * 0.66, Math.PI * 1.08, Math.PI * 1.5); ctx.stroke();
          if (posP && rOut > 20) {
            var pa = Math.atan2(posP.y, posP.x);
            ctx.fillStyle = '#2a1c05';
            ctx.font = '800 ' + Math.min(17, rOut * 0.4) + 'px Arial, sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText('+', Math.cos(pa) * rOut * 0.58,
              Math.sin(pa) * rOut * 0.58);
          }
        }
        out.labelColor = other ? '#777' : '#241708';
      }
      out.labelLong = rOut * 1.25;
      ctx.restore();
      return out;
    }
    /* Indutor toroidal (v25.22): anel de ferrite com enrolamento de
     * cobre em volta e furo no meio — fonte de desktop. PL moldado
     * de notebook continua no caminho de 2 pinos abaixo. */
    if (kind === 'inductor' && pins.length === 2) {
      var sepT = Math.hypot(pins[1].x - pins[0].x, pins[1].y - pins[0].y);
      if (V.inductorStyle(part, L / Math.max(1, W), sepT / Math.max(1, L)) === 'toroidal') {
        pins.forEach(function (q) {
          pad(q.x, q.y, Math.max(5, L * 0.18), Math.max(4, W * 0.3));
        });
        var rT = Math.min(L, W) * 0.47;
        circle(0, 0, rT, other ? '#3a3d40' : '#4a4238',
          sel ? prefs.selColor : classic ? '#7a7a7a' : 'rgba(255,255,255,.3)',
          sel ? 1.6 : 1.1);
        if (detail > 1) {
          // enrolamento: tracinhos radiais de cobre (teto p/ desempenho)
          ctx.strokeStyle = other ? 'rgba(200,160,120,.35)' : '#c98a4b';
          ctx.lineWidth = Math.max(1.4, rT * 0.09);
          ctx.lineCap = 'round';
          var turns = rT > 34 ? 16 : 12;
          for (var ti = 0; ti < turns; ti++) {
            var ta = ti / turns * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(Math.cos(ta) * rT * 0.52, Math.sin(ta) * rT * 0.52);
            ctx.lineTo(Math.cos(ta) * rT * 0.94, Math.sin(ta) * rT * 0.94);
            ctx.stroke();
          }
          ctx.lineCap = 'butt';
        }
        circle(0, 0, rT * 0.42, other ? '#22252a' : '#14161a', metalEdge, 1);
        out.labelLong = rT * 1.15;
        out.labelColor = other ? '#777' : '#eef4fb';
        ctx.restore();
        return out;
      }
    }
    var twoPin = pins.length === 2 &&
      ['resistor', 'capacitor', 'tantalum', 'shunt', 'diode', 'led',
       'inductor', 'fuse', 'generic2'].indexOf(kind) >= 0;
    if (twoPin) {
      var pA = pins[0], pB = pins[1];
      if (pA.x > pB.x) { var tmp = pA; pA = pB; pB = tmp; }
      var sep = pB.x - pA.x;
      if (sep > L * 0.3 && Math.abs(pB.y - pA.y) < W * 0.85) {
        var tLen = Math.max(5, Math.min(44, L * 0.22));
        var tWid = Math.max(4, W * 0.92);
        pad(pA.x, pA.y, tLen, tWid);
        pad(pB.x, pB.y, tLen, tWid);
        var bx1 = pA.x + tLen * 0.16, bx2 = pB.x - tLen * 0.16;
        if (bx2 - bx1 < L * 0.34) { var bc = (pA.x + pB.x) / 2;
          bx1 = bc - L * 0.21; bx2 = bc + L * 0.21; }
        var bodyW = W * (kind === 'capacitor' || kind === 'tantalum' ||
            kind === 'inductor' || kind === 'shunt' ? 0.82
          : kind === 'fuse' ? 0.68 : 0.74);
        var bcy = (pA.y + pB.y) / 2;
        body((bx1 + bx2) / 2, bcy, bx2 - bx1, bodyW,
          Math.min(4, bodyW * 0.16));
        out.labelLong = Math.max(10, (bx2 - bx1) * 0.92);
        if (kind === 'diode' || kind === 'led' || kind === 'tantalum' ||
            (kind === 'capacitor' && V.isPolarizedCap(part)))
          out.labelLong *= 0.82; // faixa de cátodo/polaridade ocupa a ponta
        if (detail > 1) {
          if (kind === 'diode' || kind === 'led') {
            // faixa do cátodo junto ao terminal do pino 1/K quando o
            // arquivo nomeia; sem nome, junto ao primeiro pino
            var cath = pins.filter(function (q) {
              return /^(K|C|CATHODE|CATODO|CÁTODO)$/i.test(String(q.pin.name || ''));
            })[0] || pins.filter(function (q) {
              return String(q.pin.name) === '1';
            })[0] || pA;
            var bandX = cath === pB ? bx2 - Math.max(3, L * 0.045)
                                    : bx1 + Math.max(3, L * 0.045);
            out.labelShift = (cath === pB ? -1 : 1) * L * 0.04;
            rect(bandX, bcy, Math.max(2.5, L * 0.05), bodyW * 0.96, 1,
              other ? '#8b9096' : '#e5e7eb', null);
            if (kind === 'led' && bodyW > 16) {
              // lente do LED: brilho oval no centro do corpo
              ctx.beginPath();
              ctx.ellipse((bx1 + bx2) / 2, bcy - bodyW * 0.14,
                (bx2 - bx1) * 0.2, bodyW * 0.2, 0, 0, 7);
              ctx.fillStyle = other ? 'rgba(255,255,255,.12)'
                : 'rgba(255,220,150,.55)';
              ctx.fill();
            }
          } else if (kind === 'tantalum' ||
                     (kind === 'capacitor' && V.isPolarizedCap(part))) {
            // faixa de polaridade + "+" no terminal do pino 1/positivo
            var pos = pins.filter(function (q) {
              return /^(\+|P|POS|ANODE|ANODO|ÂNODO)$/i.test(String(q.pin.name || ''));
            })[0] || pins.filter(function (q) {
              return String(q.pin.name) === '1';
            })[0] || pA;
            var stripeX = pos === pB ? bx2 - Math.max(4, L * 0.06)
                                     : bx1 + Math.max(4, L * 0.06);
            out.labelShift = (pos === pB ? -1 : 1) * L * 0.045;
            rect(stripeX, bcy, Math.max(3, L * 0.07), bodyW * 0.96, 1,
              other ? '#6b6f75' : '#f3e2c7', null);
            if (bodyW > 22) {
              ctx.fillStyle = '#241708';
              ctx.font = '800 ' + Math.min(18, bodyW * 0.42) + 'px Arial, sans-serif';
              ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
              ctx.fillText('+', stripeX, bcy);
            }
            if (kind === 'tantalum') {
              // chanfro do canto do tântalo SMD (lado do positivo)
              var chX = pos === pB ? bx2 : bx1, chS = pos === pB ? -1 : 1;
              ctx.beginPath();
              ctx.moveTo(chX, bcy - bodyW / 2);
              ctx.lineTo(chX + chS * Math.max(4, L * 0.07), bcy - bodyW / 2);
              ctx.lineTo(chX, bcy - bodyW / 2 + Math.max(4, bodyW * 0.24));
              ctx.closePath();
              ctx.fillStyle = other ? '#22252a' : '#14161a'; ctx.fill();
            }
          } else if (kind === 'shunt' && bodyW > 14) {
            // shunt: lâmina metálica larga com rasgos de ajuste
            ctx.strokeStyle = other ? 'rgba(0,0,0,.3)' : 'rgba(60,66,74,.8)';
            ctx.lineWidth = Math.max(1.2, W * 0.04);
            [-0.22, 0.22].forEach(function (f) {
              ctx.beginPath();
              ctx.moveTo((bx1 + bx2) / 2 + f * (bx2 - bx1), bcy - bodyW * 0.36);
              ctx.lineTo((bx1 + bx2) / 2 + f * (bx2 - bx1), bcy + bodyW * 0.36);
              ctx.stroke();
            });
          } else if (kind === 'inductor' && bodyW > 16) {
            if (L / Math.max(1, W) <= 1.6) {
              // indutor moldado quadrado (PL de notebook): marca
              // circular no topo + ponto de referência
              circle((bx1 + bx2) / 2, bcy, Math.min(bx2 - bx1, bodyW) * 0.3,
                null, other ? 'rgba(255,255,255,.2)' : 'rgba(230,200,160,.6)',
                Math.max(1.2, W * 0.04));
              circle(bx1 + (bx2 - bx1) * 0.16, bcy - bodyW * 0.3,
                Math.max(1.6, bodyW * 0.06),
                other ? '#8b9096' : '#e5e7eb', null);
            } else {
              // voltas da bobina sobre o corpo de ferrite
              ctx.strokeStyle = other ? 'rgba(255,255,255,.18)' : 'rgba(230,200,160,.55)';
              ctx.lineWidth = Math.max(1, W * 0.045);
              for (var k = -1; k <= 1; k++) {
                ctx.beginPath();
                ctx.moveTo((bx1 + bx2) / 2 + k * (bx2 - bx1) * 0.22, bcy - bodyW * 0.34);
                ctx.lineTo((bx1 + bx2) / 2 + k * (bx2 - bx1) * 0.22, bcy + bodyW * 0.34);
                ctx.stroke();
              }
            }
          } else if (kind === 'fuse' && bodyW > 14) {
            rect((bx1 + bx2) / 2, bcy, (bx2 - bx1) * 0.5, bodyW * 0.34, 2,
              other ? 'rgba(255,255,255,.12)' : 'rgba(90,64,24,.55)', null);
            ctx.strokeStyle = other ? 'rgba(255,255,255,.25)' : 'rgba(70,48,16,.8)';
            ctx.lineWidth = Math.max(1, W * 0.035);
            ctx.beginPath();
            ctx.moveTo(bx1 + (bx2 - bx1) * 0.28, bcy);
            ctx.lineTo(bx1 + (bx2 - bx1) * 0.72, bcy);
            ctx.stroke();
          }
        }
        ctx.restore();
        return out;
      }
    }
    /* MOSFET de verdade (v25.22, pedido do Erick) + transistor
     * SOT-23: SO-8 com leads dos dois lados e pino 1, PowerPAK/DFN
     * com pad de dreno metálico, DPAK/TO-220/SOT-223 com aba
     * metálica (dreno) e furo, SOT-23 com 3 leads. Letras G/S/D só
     * quando o arquivo diz o papel do pino (mosfetPinRole). */
    if (kind === 'mosfet' || kind === 'transistor') {
      var pkg = kind === 'transistor' ? 'sot23'
        : V.mosfetPackage(part, pins.length, L / Math.max(1, W));
      var roleLetters = function (bw2, bh2) {
        if (detail <= 1 || W < 30 || kind !== 'mosfet') return;
        ctx.font = '700 ' + Math.min(11, Math.max(8, W * 0.16)) +
          'px Arial, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        pins.forEach(function (q) {
          var role = V.mosfetPinRole(q.pin);
          if (!role) return;
          var lx = Math.max(-bw2 / 2 + 6, Math.min(bw2 / 2 - 6, q.x * 0.82));
          var ly = Math.max(-bh2 / 2 + 6, Math.min(bh2 / 2 - 6, q.y * 0.82));
          ctx.fillStyle = other ? '#9aa0a8' : '#ffd166';
          ctx.fillText(role, lx, ly);
        });
      };
      if (pkg === 'dpak' || pkg === 'to220' || pkg === 'sot223') {
        // aba metálica na ponta oposta à fileira de leads
        var avgX = pins.length
          ? pins.reduce(function (s, q) { return s + q.x; }, 0) / pins.length : 0;
        var tabSide = avgX >= 0 ? -1 : 1; // leads p/ um lado, aba p/ o outro
        var tabW = L * (pkg === 'sot223' ? 0.26 : 0.34);
        var tabCx = tabSide * (L / 2 - tabW / 2);
        var bodyCx = -tabSide * L * 0.08, bodyLen = L * 0.52;
        if (detail > 1) { // leads do corpo até os pinos reais
          ctx.strokeStyle = metalEdge;
          ctx.lineWidth = Math.max(1.4, Math.min(4.5, W * 0.06));
          ctx.lineCap = 'round';
          pins.forEach(function (q) {
            var ex = Math.max(bodyCx - bodyLen / 2,
              Math.min(bodyCx + bodyLen / 2, q.x));
            var ey = Math.max(-W * 0.41, Math.min(W * 0.41, q.y));
            if (Math.hypot(q.x - ex, q.y - ey) < 2.5) return;
            ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(q.x, q.y); ctx.stroke();
            pad(q.x, q.y, Math.max(3, Math.min(12, L * 0.06)),
              Math.max(3, Math.min(12, W * 0.1)));
          });
          ctx.lineCap = 'butt';
        }
        rect(tabCx, 0, tabW, W * (pkg === 'to220' ? 0.94 : 0.86), 3,
          metal, metalEdge, 1);
        if (detail > 1 && W > 20) // furo da aba (parafuso/dissipador)
          circle(tabCx, 0, Math.min(tabW, W) * 0.17,
            other ? '#22252a' : '#14161a', metalEdge, 1);
        body(bodyCx, 0, bodyLen, W * 0.82, Math.min(4, W * 0.1));
        roleLetters(L * 0.9, W * 0.82);
        out.labelLong = bodyLen * 0.92;
        out.labelShift = bodyCx;
        ctx.restore();
        return out;
      }
      var insetM = pkg === 'sot23' ? 0.66 : pkg === 'powerpak' ? 0.74 : 0.8;
      var bwM = L * insetM, bhM = W * (pkg === 'sot23' ? 0.66 : 0.8);
      leadsToPins(bwM, bhM);
      body(0, 0, bwM, bhM, Math.min(4, Math.min(bwM, bhM) * 0.1));
      if (pkg === 'powerpak' && detail > 1) {
        // pad de dreno exposto: faixa metálica na borda do lado com
        // mais pinos (é o dissipador soldado do DFN/PowerPAK)
        var topPins = pins.filter(function (q) { return q.y < 0; }).length;
        var stripY = (topPins * 2 >= pins.length ? -1 : 1) * bhM * 0.36;
        rect(0, stripY, bwM * 0.86, bhM * 0.2, 2, metal, metalEdge, 0.8);
      }
      if (detail > 1 && Math.min(bwM, bhM) > 22) {
        var mp1 = pins.filter(function (q) {
          return /^(1|A1)$/i.test(String(q.pin.name || ''));
        })[0];
        circle(mp1 ? Math.max(-bwM / 2 + 6, Math.min(bwM / 2 - 6, mp1.x))
                   : -bwM / 2 + 7,
               mp1 ? Math.max(-bhM / 2 + 6, Math.min(bhM / 2 - 6, mp1.y))
                   : -bhM / 2 + 7,
          Math.max(2.2, Math.min(4.5, Math.min(bwM, bhM) * 0.07)),
          other ? '#7d838b' : '#e8edf3', null);
      }
      roleLetters(bwM, bhM);
      out.labelLong = bwM * 0.88;
      ctx.restore();
      return out;
    }
    if (kind === 'crystal') {
      pins.forEach(function (q) { pad(q.x, q.y, Math.max(5, L * 0.2), Math.max(4, W * 0.8)); });
      body(0, 0, L * 0.82, W * 0.78, Math.min(W * 0.36, 14));
      if (detail > 1 && W > 18) { // costura da lata metálica
        ctx.strokeStyle = other ? 'rgba(0,0,0,.25)' : 'rgba(70,78,88,.65)';
        ctx.lineWidth = 1.2;
        rrPath(-L * 0.36, -W * 0.3, L * 0.72, W * 0.6, Math.min(W * 0.28, 10));
        ctx.stroke();
      }
      out.labelLong = L * 0.68;
      ctx.restore();
      return out;
    }
    if (kind === 'connector') {
      body(0, 0, L * 0.97, W * 0.92, Math.min(5, W * 0.12));
      rect(0, 0, L * 0.87, W * 0.62, Math.min(4, W * 0.1),
        other ? '#1d2024' : '#101318', classic ? '#555' : 'rgba(255,255,255,.18)', 1);
      if (detail > 1) {
        // abas metálicas de fixação nas pontas da carcaça
        [-1, 1].forEach(function (s) {
          rect(s * L * 0.455, 0, L * 0.07, W * 0.8, 2, metal, metalEdge, 0.8);
        });
        if (pins.length <= 160) pins.forEach(function (q) {
          rect(q.x, q.y, Math.max(2.5, Math.min(9, L * 0.045)),
            Math.max(2.5, Math.min(9, W * 0.16)), 1, metal, metalEdge, 0.7);
        });
      }
      out.labelLong = L * 0.78;
      ctx.restore();
      return out;
    }
    if (kind === 'switch') {
      leadsToPins(Math.min(L, W * 1.15) * 0.92, W * 0.88);
      body(0, 0, Math.min(L, W * 1.15) * 0.92, W * 0.88, Math.min(5, W * 0.14));
      circle(0, 0, Math.max(3, Math.min(L, W) * 0.2),
        other ? '#454a51' : '#11151b', metalEdge, 1.2);
      if (detail > 1) // atuador: brilho no botão
        circle(-Math.min(L, W) * 0.06, -Math.min(L, W) * 0.06,
          Math.max(1.5, Math.min(L, W) * 0.08),
          other ? 'rgba(255,255,255,.15)' : 'rgba(255,255,255,.4)', null);
      out.labelLong = L * 0.7;
      ctx.restore();
      return out;
    }
    if (kind === 'testpoint') {
      var rTp = Math.max(3, Math.min(L, W) * 0.36);
      circle(0, 0, rTp, other ? '#22252a' : '#14161a', metal,
        Math.max(1.5, W * 0.09));
      circle(0, 0, Math.max(1.2, rTp * 0.3), metal, null);
      out.labelLong = L * 0.8;
      ctx.restore();
      return out;
    }
    // CI / genérico multipino: corpo recuado + leads até os pinos
    // reais (BGA/pinos internos ficam só com o corpo)
    var bw2 = L * 0.84, bh2 = W * 0.84;
    leadsToPins(bw2, bh2);
    body(0, 0, bw2, bh2, Math.min(5, Math.min(bw2, bh2) * 0.1));
    if (detail > 1 && kind === 'ic') {
      // marca do pino 1: perto do pino "1"/"A1" do arquivo, se houver
      var p1 = pins.filter(function (q) {
        return /^(1|A1)$/i.test(String(q.pin.name || ''));
      })[0];
      var dx = p1 ? Math.max(-bw2 / 2 + 7, Math.min(bw2 / 2 - 7, p1.x))
                  : -bw2 / 2 + 8;
      var dy = p1 ? Math.max(-bh2 / 2 + 7, Math.min(bh2 / 2 - 7, p1.y))
                  : -bh2 / 2 + 8;
      if (Math.min(bw2, bh2) > 24) {
        ctx.beginPath();
        ctx.arc(dx, dy, Math.max(2.5, Math.min(5, Math.min(bw2, bh2) * 0.07)), 0, 7);
        ctx.fillStyle = other ? '#7d838b' : '#e8edf3'; ctx.fill();
      }
      if (kind === 'ic' && bh2 > 34) { // chanfro/faixa do topo do encapsulamento
        rect(0, -bh2 / 2 + Math.max(3, bh2 * 0.07), bw2 * 0.9,
          Math.max(2, bh2 * 0.05), 1, 'rgba(255,255,255,.14)', null);
      }
    }
    out.labelLong = bw2 * 0.88;
    ctx.restore();
    return out;
  }
  /* Pinos em círculo vazado com número (estilo clássico das peças,
   * v25.08): no tema clássico e também sobre os temas PCB quando
   * Peças = Clássico. Selecionado vermelho cheio, número branco. */
  function drawHollowPins(r, b, netPins, zoomPct, onTheme) {
    // pinos: círculos vazados com número; selecionado vermelho cheio
    if ($('showPins').checked) {
      var simple = zoomPct < 0.9 || b.pins.length > 6000;
      b.pins.forEach(function (pin, i) {
        if (!visibleSide(pin.side)) return;
        var s = toScreen(pin);
        if (s.x < -34 || s.y < -34 || s.x > r.width + 34 || s.y > r.height + 34) return;
        var sel = i === state.selPin, inNet = !!netPins[i];
        var ofSelPart = pin.part === state.selPart && state.selPart >= 0;
        // Tamanho em unidades da placa (escala com o zoom), teto pequeno:
        // afastado tudo encolhe junto, igual ao BoardViewer original (v9).
        var rad = (pin.radius ? Math.max(1, Math.min(8, pin.radius * state.scale * 0.8))
                             : Math.max(1, Math.min(7, state.scale * 55))) * prefs.pinScale;
        if (ofSelPart) rad = Math.max(rad, Math.min(8.5, state.scale * 70) * prefs.pinScale);
        if (simple && !sel && !inNet && !ofSelPart) {
          ctx.beginPath(); ctx.arc(s.x, s.y, Math.max(0.8, Math.min(1.8, rad)), 0, 7);
          ctx.strokeStyle = isGroundNet(pin.net) ? '#3a6b4c' : '#666';
          ctx.lineWidth = 0.8; ctx.stroke();
          return;
        }
        if (inNet && !sel) { // halo da rede
          var pr = rad * (1.6 + Math.sin(state.pulse * Math.PI * 2) * 0.25);
          ctx.beginPath(); ctx.arc(s.x, s.y, pr, 0, 7);
          ctx.strokeStyle = hexA(prefs.netColor, .55); ctx.lineWidth = prefs.outlineWidth; ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, 7);
        if (sel) {
          ctx.fillStyle = prefs.selColor; ctx.fill();
          ctx.strokeStyle = prefs.selColor; ctx.lineWidth = 1.4 * prefs.outlineWidth; ctx.stroke();
        } else {
          ctx.fillStyle = onTheme ? 'rgba(0,0,0,.38)' : '#000'; ctx.fill();
          // cores fortes só na seleção/rede; GND/alimentação bem discretos
          ctx.strokeStyle = inNet ? prefs.netColor
            : isGroundNet(pin.net) ? (onTheme ? '#7fd6a4' : '#4a7d5c')
            : isPowerNet(pin.net) ? (onTheme ? '#ff9a9a' : '#8a4a4a')
            : onTheme ? '#e3e3e3' : '#9a9a9a';
          ctx.lineWidth = (inNet ? 1.4 : 0.9) * prefs.outlineWidth; ctx.stroke();
        }
        var num = String(pin.name == null ? '' : pin.name);
        if (prefs.showPinNumbers && num && rad >= 6.5) { // LOD: número só quando cabe de verdade
          var nfs = Math.min(rad * 1.15, (rad * 1.72) / Math.max(1, num.length * 0.62));
          if (nfs >= 7) {
            ctx.fillStyle = sel ? '#fff' : '#d8d8d8';
            ctx.font = '600 ' + nfs + 'px Arial, system-ui, sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(num, s.x, s.y + 0.5);
          }
        } else if ((inNet || sel) && zoomPct > 0.8) {
          ctx.font = '600 11px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
          ctx.fillStyle = '#fff';
          ctx.fillText(pinLabel(i), s.x + rad + 3, s.y - rad - 2);
        }
      });
    }
  }
  function drawClassic(r, b, netPins, netList, zoomPct) {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, r.width, r.height);
    if (b.outline.length > 2) {
      outlinePath(b);
      ctx.fillStyle = '#000'; ctx.fill();
      ctx.strokeStyle = '#555'; ctx.lineWidth = prefs.outlineWidth; ctx.stroke();
    }
    // ratsnest fino (guia da rede, liga/desliga na toolbar)
    if ($('showRatsnest').checked && netList.length > 1 && netList.length <= 600) {
      var pts = netList.map(function (i) { return toScreen(b.pins[i]); });
      ctx.save();
      ctx.strokeStyle = hexA(prefs.netColor, .45); ctx.lineWidth = 0.8 * prefs.outlineWidth;
      ctx.setLineDash([4, 4]); ctx.lineDashOffset = -state.pulse * 22;
      ctx.beginPath();
      var used = [0], left = pts.map(function (_, i) { return i; }).slice(1);
      while (left.length) {
        var last = pts[used[used.length - 1]], bi = 0, bd = Infinity;
        left.forEach(function (idx, k) {
          var d = Math.hypot(pts[idx].x - last.x, pts[idx].y - last.y);
          if (d < bd) { bd = d; bi = k; }
        });
        var nxt = left.splice(bi, 1)[0];
        ctx.moveTo(last.x, last.y); ctx.lineTo(pts[nxt].x, pts[nxt].y);
        used.push(nxt);
      }
      ctx.stroke(); ctx.restore();
    }
    // componentes (v25.08, Peças): Clássico = só o contorno fino +
    // nome cinza grande (anterior); Realista = corpo proporcional
    // com terminais nas pontas e nome no centro livre (v25.04)
    var showLabels = $('showLabels').checked;
    var classicParts = prefs.partStyle === 'classic';
    b.parts.forEach(function (part, i) {
      if (!visibleSide(part.side)) return;
      var rc = partRect(part); if (!rc) return;
      var w = rc.bw, h = rc.bh;
      if (rc.x + rc.w < -40 || rc.y + rc.h < -40 || rc.x > r.width + 40 || rc.y > r.height + 40) return;
      var other = part.side !== 'both' && part.side !== state.side;
      var sel = i === state.selPart;
      polyPath(rc.pts);
      ctx.fillStyle = '#000'; ctx.fill();
      ctx.strokeStyle = sel ? prefs.selColor : other ? '#333' : '#565656';
      ctx.lineWidth = (sel ? 1.4 : 0.9) * prefs.outlineWidth;
      if (other && !sel) ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      var drawn = classicParts
        ? { labelLong: Math.max(w, h) * 0.98, labelShift: 0,
            labelColor: sel ? '#c9c9c9' : '#9a9a9a' }
        : drawComponentBody(part, i, rc,
            { classic: true, other: other, sel: sel });
      if (sel) { // cruz de mira discreta, atrás do nome
        var cx = rc.cx, cy = rc.cy, arm = Math.max(5, Math.min(12, Math.min(w, h) * 0.08));
        ctx.strokeStyle = 'rgba(201,160,160,.55)'; ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(cx - arm, cy); ctx.lineTo(cx + arm, cy);
        ctx.moveTo(cx, cy - arm); ctx.lineTo(cx, cy + arm);
        ctx.stroke();
      }
      // Nome pelo eixo comprido do corpo (v26), confinado ao centro
      // livre entre os terminais (v25.04): não nasce atrás dos pinos.
      if (showLabels) drawPartName(part, rc, sel,
        other ? '#777' : drawn.labelColor, drawn.labelLong, drawn.labelShift);
    });
    drawHollowPins(r, b, netPins, zoomPct, false);
    // test points: círculo vazado cinza
    b.nails.forEach(function (n) {
      if (!visibleSide(n.side)) return;
      var s = toScreen(n);
      var rad = Math.max(1.2, Math.min(5, state.scale * 50)) * prefs.pinScale;
      var inNet = state.selNet && n.net === state.selNet;
      ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, 7);
      ctx.fillStyle = '#000'; ctx.fill();
      ctx.strokeStyle = inNet ? prefs.netColor : '#777'; ctx.lineWidth = 0.9 * prefs.outlineWidth; ctx.stroke();
      ctx.beginPath(); ctx.arc(s.x, s.y, 1.2, 0, 7);
      ctx.fillStyle = inNet ? prefs.netColor : '#5a7a68'; ctx.fill();
    });
    drawAllPartVolts(r, b);
    drawPowerOverlay(r);
    drawMeasure(b);
  }
  function drawMeasure(b) {
    if (!state.measurePins.length) return;
    var mp = state.measurePins.map(function (i) { return toScreen(b.pins[i]); });
    ctx.strokeStyle = '#f472b6'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(mp[0].x, mp[0].y);
    if (mp[1]) ctx.lineTo(mp[1].x, mp[1].y);
    ctx.stroke(); ctx.setLineDash([]);
    mp.forEach(function (pt) {
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 11 + Math.sin(state.pulse * Math.PI * 2) * 2, 0, 7);
      ctx.strokeStyle = '#f472b6'; ctx.lineWidth = 2; ctx.stroke();
    });
    if (mp[1]) {
      var txt = fmtDist(b.pins[state.measurePins[0]], b.pins[state.measurePins[1]]);
      ctx.font = '700 13px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var mx = (mp[0].x + mp[1].x) / 2, my = (mp[0].y + mp[1].y) / 2 - 16;
      var tw = ctx.measureText(txt).width;
      ctx.fillStyle = 'rgba(40,8,24,.92)';
      ctx.fillRect(mx - tw / 2 - 8, my - 11, tw + 16, 22);
      ctx.fillStyle = '#f9a8d4'; ctx.fillText(txt, mx, my);
    }
  }

  /* ---------- anotações de reparo (v12) ---------- */
  function noteTarget() {
    var b = state.board; if (!b) return null;
    if (state.selKind === 'pin' && state.selPin >= 0 && b.pins[state.selPin]) {
      var pin = b.pins[state.selPin];
      var pname = pin.part >= 0 && b.parts[pin.part] ? b.parts[pin.part].name : '?';
      return { kind: 'pin', label: pname + '.' + (pin.name || '?') };
    }
    if (state.selKind === 'net' && state.selNet)
      return { kind: 'net', label: state.selNet };
    if (state.selPart >= 0 && b.parts[state.selPart])
      return { kind: 'part', label: b.parts[state.selPart].name };
    if (state.selNet) return { kind: 'net', label: state.selNet };
    return null;
  }
  function saveNotes() {
    try { localStorage.setItem(state.notesKey, window.BoardNotes.serialize(state.notes)); }
    catch (e) { /* sem localStorage: vale só nesta sessão */ }
  }
  function notePos(note) {
    var b = state.board; if (!b) return null;
    if (note.kind === 'pin') {
      var i = state.pinByLabel[note.label];
      return i == null ? null : b.pins[i];
    }
    if (note.kind === 'net') {
      var net = state.nets.filter(function (n) { return n.name === note.label; })[0];
      return net && net.pins.length ? b.pins[net.pins[0]] : null;
    }
    for (var k = 0; k < b.parts.length; k++) {
      if (b.parts[k].name !== note.label) continue;
      var part = b.parts[k];
      if (part.p1 && part.p2)
        return { x: (part.p1.x + part.p2.x) / 2, y: (part.p1.y + part.p2.y) / 2, side: part.side };
      if (part._bbox)
        return { x: (part._bbox.x1 + part._bbox.x2) / 2, y: (part._bbox.y1 + part._bbox.y2) / 2, side: part.side };
      return null;
    }
    return null;
  }
  /* ---------- foto térmica / foto da placa sobreposta (v25.24) ----------
   * A foto entra alinhada ao contorno da placa (opacidade, escala,
   * deslocamento, rotação de 90° e espelho p/ casar com a placa de
   * verdade) e os pontos quentes marcados ficam salvos por placa.
   * A foto em si vale só na sessão — não é gravada. */
  function thermalCfg() {
    if (!state.thermal.cfg)
      state.thermal.cfg = window.BoardThermal
        ? window.BoardThermal.sanitizeSettings(null) : null;
    return state.thermal.cfg;
  }
  function saveThermal() {
    if (!state.thermal.key || !window.BoardThermal) return;
    try {
      localStorage.setItem(state.thermal.key, JSON.stringify({
        cfg: thermalCfg(), spots: state.thermal.spots
      }));
    } catch (e) { /* sem localStorage: vale só nesta sessão */ }
  }
  function drawThermalOverlay() {
    var t = state.thermal, T = window.BoardThermal;
    if (!t.img || !T || !state.board || !state.bounds) return;
    var cfg = thermalCfg();
    if (!cfg.show) return;
    var rect = T.rectFor(state.bounds, cfg);
    var corners = T.rectCorners(rect).map(toScreen);
    var map = T.cornerMap(cfg);
    // cantos da foto na tela: TL, TR, BL definem a transformação afim
    var tl = corners[map[0]], tr = corners[map[1]], bl = corners[map[3]];
    var iw = t.img.naturalWidth || t.img.width;
    var ih = t.img.naturalHeight || t.img.height;
    if (!iw || !ih) return;
    var dpr = window.devicePixelRatio || 1;
    ctx.save();
    ctx.globalAlpha = cfg.opacity;
    ctx.setTransform(dpr * (tr.x - tl.x) / iw, dpr * (tr.y - tl.y) / iw,
                     dpr * (bl.x - tl.x) / ih, dpr * (bl.y - tl.y) / ih,
                     dpr * tl.x, dpr * tl.y);
    ctx.drawImage(t.img, 0, 0);
    ctx.restore();
  }
  function drawThermalSpots() {
    var t = state.thermal;
    if (!state.board || !t.spots.length) return;
    t.spots.forEach(function (spot, i) {
      if (spot.side !== state.side) return;
      var s = toScreen(spot);
      ctx.save();
      ctx.beginPath(); ctx.arc(s.x, s.y, 13, 0, 7);
      ctx.strokeStyle = '#ff5722'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, 7);
      ctx.fillStyle = '#ff5722'; ctx.fill();
      var label = String(i + 1) + (spot.temp ? ' · ' + spot.temp : '');
      ctx.font = '700 12px system-ui'; ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      var tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(40,12,4,.92)';
      ctx.fillRect(s.x + 16, s.y - 11, tw + 12, 22);
      ctx.fillStyle = '#ffb59d'; ctx.fillText(label, s.x + 22, s.y);
      ctx.restore();
    });
  }
  function drawNotes() {
    if (!prefs.showNotes || !state.board || !window.BoardNotes) return;
    window.BoardNotes.list(state.notes).forEach(function (note) {
      var pos = notePos(note);
      if (!pos || !visibleSide(pos.side)) return;
      var s = toScreen(pos), x = s.x + 9, y = s.y - 9, r = 7;
      ctx.beginPath();
      ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y);
      ctx.closePath();
      ctx.fillStyle = '#ffb300'; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#1a1200'; ctx.font = '700 9px system-ui';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('!', x, y + 0.5);
    });
  }
  function gotoNote(note) {
    var b = state.board; if (!b) return;
    if (note.kind === 'net') { selectNet(note.label, true); return; }
    if (note.kind === 'pin') {
      var i = state.pinByLabel[note.label];
      if (i != null) { selectPin(i, true); return; }
    }
    for (var k = 0; k < b.parts.length; k++)
      if (b.parts[k].name === note.label) { selectPart(k, true); return; }
    toast('Não achei ' + note.label + ' nesta placa (a nota pode ser de outra revisão).');
  }
  function exportNotes() {
    var items = window.BoardNotes.list(state.notes);
    if (!items.length) { toast('Nenhuma anotação nesta placa ainda. Selecione um componente/pino/rede e aperte N.'); return; }
    var when = new Date().toLocaleString('pt-BR');
    var txt = window.BoardNotes.exportText(state.fileName, state.notes, when);
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' }));
    a.download = 'notas-' + (state.fileName || 'placa').replace(/[^\w.-]+/g, '_') + '.txt';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    toast(items.length + ' anotação(ões) exportada(s).', true);
  }
  function focusNoteEditor() {
    if (!noteTarget()) {
      toast('Selecione um componente, pino ou rede primeiro, aí aperte N para anotar.');
      return;
    }
    if (windowOpen('inspector')) openWindow('inspector');
    else ensurePanel('right');
    renderDetails();
    var ta = $('noteText');
    if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
  }

  function draw() {
    var r = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, r.width, r.height);
    if (!state.board) { $('hud').textContent = ''; updateStatus(); return; }
    var b = state.board, th = THEMES[state.theme] || THEMES.green;
    var zoomPct = state.fitScale ? state.scale / state.fitScale : 1;
    if (state.theme === 'classic') {
      var cNetPins = {}, cNetList = [];
      if (state.selNet) {
        var cNet = state.nets.filter(function (n) { return n.name === state.selNet; })[0];
        if (cNet) cNet.pins.forEach(function (i) { cNetPins[i] = true; cNetList.push(i); });
      }
      drawClassic(r, b, cNetPins, cNetList, zoomPct);
      drawThermalOverlay();
      drawSectorOverlay(r);
    drawRouteOverlay(r);
      drawNotes();
      drawThermalSpots();
    drawWorkshopMarks();
      $('hud').textContent = state.fileName + ' · ' + b.format + ' · ' +
        b.parts.length + ' componentes · ' + b.pins.length + ' pinos · ' +
        state.nets.length + ' redes' + (state.measure ? ' · MODO MEDIR: clique em 2 pinos' : '');
      updateStatus();
      ensurePulse();
      return;
    }

    // placa como PCB: sombra, solder mask com gradiente + textura, borda com brilho
    if (b.outline.length > 2) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 14;
      outlinePath(b);
      var grad = ctx.createLinearGradient(0, 0, r.width, r.height);
      grad.addColorStop(0, th.a); grad.addColorStop(0.55, th.b); grad.addColorStop(1, th.a);
      ctx.fillStyle = grad; ctx.fill();
      ctx.restore();
      outlinePath(b); ctx.fillStyle = boardTexture(); ctx.fill();
      outlinePath(b);
      ctx.strokeStyle = th.edge; ctx.lineWidth = 2 * prefs.outlineWidth; ctx.stroke();
      ctx.save(); ctx.translate(0, 0); ctx.scale(1, 1);
      outlinePath(b);
      ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 5; ctx.stroke();
      ctx.restore();
      // serigrafia do lado
      var tl = toScreen(b.outline[0]);
      ctx.fillStyle = th.silk; ctx.font = '700 13px system-ui';
      if (!prefs.showSilk) ctx.globalAlpha = 0;
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.globalAlpha = 0.75;
      ctx.fillText(state.side === 'top' ? 'TOP' : 'BOT', tl.x + 14, tl.y + 12);
      ctx.globalAlpha = 1;
    }

    drawThermalOverlay();

    var netPins = {}, netList = [];
    if (state.selNet) {
      var net = state.nets.filter(function (n) { return n.name === state.selNet; })[0];
      if (net) net.pins.forEach(function (i) { netPins[i] = true; netList.push(i); });
    }

    // ratsnest: linhas tracejadas ligando os pinos da rede selecionada
    if ($('showRatsnest').checked && netList.length > 1 && netList.length <= 600) {
      var pts = netList.map(function (i) { return toScreen(b.pins[i]); });
      ctx.save();
      ctx.strokeStyle = hexA(prefs.netColor, .5); ctx.lineWidth = prefs.outlineWidth;
      ctx.setLineDash([7, 5]); ctx.lineDashOffset = -state.pulse * 24;
      ctx.beginPath();
      // cadeia pelo vizinho mais próximo (sem inventar trilha: é só guia visual)
      var used = [0], left = pts.map(function (_, i) { return i; }).slice(1);
      while (left.length) {
        var last = pts[used[used.length - 1]], bi = 0, bd = Infinity;
        left.forEach(function (idx, k) {
          var d = Math.hypot(pts[idx].x - last.x, pts[idx].y - last.y);
          if (d < bd) { bd = d; bi = k; }
        });
        var nxt = left.splice(bi, 1)[0];
        ctx.moveTo(last.x, last.y); ctx.lineTo(pts[nxt].x, pts[nxt].y);
        used.push(nxt);
      }
      ctx.stroke(); ctx.restore();
    }

    // componentes (v25.08, Peças): Realista = serigrafia + corpo por
    // tipo de peça (terminais, faixa, pino 1, contatos), nome no
    // centro livre; Clássico = contorno fino + nome cinza grande +
    // pinos em círculo vazado, também sobre os temas PCB
    var showLabels = $('showLabels').checked;
    var classicParts = prefs.partStyle === 'classic';
    b.parts.forEach(function (part, i) {
      if (!visibleSide(part.side)) return;
      var rc = partRect(part); if (!rc) return;
      if (rc.x + rc.w < -40 || rc.y + rc.h < -40 || rc.x > r.width + 40 || rc.y > r.height + 40) return;
      var other = part.side !== 'both' && part.side !== state.side;
      var sel = i === state.selPart;
      // serigrafia (silkscreen) um pouco maior que o footprint
      var silkPts = rc.pts.map(function (q) {
        var dx = q.x - rc.cx, dy = q.y - rc.cy, d = Math.hypot(dx, dy) || 1;
        return { x: q.x + dx / d * 3, y: q.y + dy / d * 3 };
      });
      ctx.strokeStyle = sel ? prefs.selColor : other ? th.other : th.silk;
      ctx.lineWidth = (sel ? 2 : 1.2) * prefs.outlineWidth;
      if (!prefs.showSilk && !sel) ctx.globalAlpha = 0;
      polyPath(silkPts); ctx.stroke(); ctx.globalAlpha = 1;
      var drawn;
      if (classicParts) {
        // contorno fino do footprint, sem corpo: nome cinza grande
        polyPath(rc.pts);
        ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fill();
        ctx.strokeStyle = sel ? prefs.selColor
          : other ? 'rgba(255,255,255,.35)' : 'rgba(235,235,235,.8)';
        ctx.lineWidth = (sel ? 1.4 : 0.9) * prefs.outlineWidth;
        if (other && !sel) ctx.setLineDash([4, 4]);
        ctx.stroke(); ctx.setLineDash([]);
        drawn = { detail: 1, labelLong: Math.max(rc.bw, rc.bh) * 0.98,
                  labelShift: 0, labelColor: sel ? '#e8e8e8' : '#cfcfcf' };
      } else {
        drawn = drawComponentBody(part, i, rc,
          { classic: false, other: other, sel: sel });
      }
      if (!classicParts && !drawn.detail) { // longe: corpo simples de antes
        ctx.fillStyle = sel ? 'rgba(120,84,20,.92)'
          : other ? 'rgba(70,80,95,.35)' : 'rgba(24,29,38,.94)';
        polyPath(rc.pts); ctx.fill();
        ctx.strokeStyle = sel ? prefs.selColor : 'rgba(255,255,255,.22)';
        ctx.lineWidth = (sel ? 2 : 1) * prefs.outlineWidth; ctx.stroke();
      }
      // Nome pelo eixo comprido (v26), confinado ao centro livre
      // entre os terminais (v25.04), com cor que contrasta o corpo.
      if (showLabels) {
        ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 2;
        drawPartName(part, rc, sel,
          sel && drawn.labelColor === '#eef4fb' ? prefs.selColor : drawn.labelColor,
          drawn.labelLong, drawn.labelShift);
        ctx.shadowBlur = 0;
      }
    });

    // pinos: Peças Clássico = círculo vazado com número (v25.08);
    // Realista = pads metálicos (sprites; zoom baixo, lote simples)
    if (classicParts) {
      drawHollowPins(r, b, netPins, zoomPct, true);
    } else if ($('showPins').checked) {
      var simple = zoomPct < 0.9 || b.pins.length > 6000;
      var batches = {};
      b.pins.forEach(function (pin, i) {
        if (!visibleSide(pin.side)) return;
        var s = toScreen(pin);
        if (s.x < -30 || s.y < -30 || s.x > r.width + 30 || s.y > r.height + 30) return;
        var inNet = !!netPins[i], sel = i === state.selPin;
        var rad = (pin.radius ? Math.max(1, Math.min(8, pin.radius * state.scale * 0.65))
                             : Math.max(1, Math.min(5, state.scale * 45))) * prefs.pinScale;
        if (inNet || sel) { // halo pulsante
          var pr = rad * (1.8 + Math.sin(state.pulse * Math.PI * 2) * 0.35);
          ctx.beginPath(); ctx.arc(s.x, s.y, pr, 0, 7);
          ctx.fillStyle = sel ? hexA(prefs.selColor, .32) : hexA(prefs.netColor, .28);
          ctx.fill();
          ctx.beginPath(); ctx.arc(s.x, s.y, pr, 0, 7);
          ctx.strokeStyle = sel ? hexA(prefs.selColor, .8) : hexA(prefs.netColor, .75);
          ctx.lineWidth = 1.4 * prefs.outlineWidth; ctx.stroke();
        }
        var kind = sel ? 'sel' : inNet ? 'net'
          : isGroundNet(pin.net) ? 'gnd'
          : isPowerNet(pin.net) ? 'pwr'
          : pin.side === 'bottom' ? 'silver' : 'gold';
        var rr = sel ? rad * 1.25 : rad;
        if (simple && !sel && !inNet) {
          (batches[kind] = batches[kind] || []).push([s.x, s.y, Math.max(1, Math.min(2.2, rr))]);
        } else {
          ctx.drawImage(padSprite(kind), s.x - rr, s.y - rr, rr * 2, rr * 2);
        }
        if ((inNet || sel) && zoomPct > 0.8) {
          ctx.font = '600 11px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
          var label = pinLabel(i), tw = ctx.measureText(label).width;
          ctx.fillStyle = 'rgba(8,12,18,.85)';
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(s.x + rad + 2, s.y - rad - 15, tw + 8, 15, 4);
          else ctx.rect(s.x + rad + 2, s.y - rad - 15, tw + 8, 15);
          ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.fillText(label, s.x + rad + 6, s.y - rad - 2);
        }
      });
      var batchCols = { gold: '#bfa05a', silver: '#9aa5b1', gnd: '#5a8a6c', pwr: '#a86a6a' };
      Object.keys(batches).forEach(function (kind) {
        ctx.beginPath();
        batches[kind].forEach(function (pt) { ctx.moveTo(pt[0] + pt[2], pt[1]); ctx.arc(pt[0], pt[1], pt[2], 0, 7); });
        ctx.fillStyle = batchCols[kind] || '#e8eef4'; ctx.fill();
      });
    }

    // test points / furos de montagem
    b.nails.forEach(function (n) {
      if (!visibleSide(n.side)) return;
      var s = toScreen(n);
      var big = n.radius && n.radius * state.scale > 7;
      var rad = (big ? Math.min(18, n.radius * state.scale * 0.8)
                    : Math.max(1.2, Math.min(4.5, state.scale * 50))) * prefs.pinScale;
      var inNet = state.selNet && n.net === state.selNet;
      ctx.beginPath(); ctx.arc(s.x, s.y, rad + 2.5, 0, 7);
      ctx.strokeStyle = inNet ? prefs.netColor : 'rgba(220,235,245,.75)';
      ctx.lineWidth = big ? 3 : 1.8; ctx.stroke();
      ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, 7);
      ctx.fillStyle = big ? '#0a0e13' : 'rgba(10,14,19,.65)'; ctx.fill();
      ctx.beginPath(); ctx.arc(s.x, s.y, Math.max(1.6, rad * 0.32), 0, 7);
      ctx.fillStyle = inNet ? prefs.netColor : '#2ee6a8'; ctx.fill();
    });

    drawAllPartVolts(r, b);
    drawPowerOverlay(r);
    drawSectorOverlay(r);
    drawRouteOverlay(r);
    drawNotes();
    drawThermalSpots();
    drawWorkshopMarks();
    if (state.measurePins.length) {
      var mp = state.measurePins.map(function (i) { return toScreen(b.pins[i]); });
      ctx.strokeStyle = '#f472b6'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(mp[0].x, mp[0].y);
      if (mp[1]) ctx.lineTo(mp[1].x, mp[1].y);
      ctx.stroke(); ctx.setLineDash([]);
      mp.forEach(function (pt) {
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 10 + Math.sin(state.pulse * Math.PI * 2) * 2, 0, 7);
        ctx.strokeStyle = '#f472b6'; ctx.lineWidth = 2; ctx.stroke();
      });
      if (mp[1]) {
        var txt = fmtDist(b.pins[state.measurePins[0]], b.pins[state.measurePins[1]]);
        ctx.font = '700 13px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        var mx = (mp[0].x + mp[1].x) / 2, my = (mp[0].y + mp[1].y) / 2 - 14;
        ctx.fillStyle = 'rgba(40,8,24,.9)';
        var tw2 = ctx.measureText(txt).width;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(mx - tw2 / 2 - 8, my - 11, tw2 + 16, 22, 7);
        else ctx.rect(mx - tw2 / 2 - 8, my - 11, tw2 + 16, 22);
        ctx.fill();
        ctx.fillStyle = '#f9a8d4'; ctx.fillText(txt, mx, my);
      }
    }

    $('hud').textContent = state.fileName + ' · ' + b.format + ' · ' +
      b.parts.length + ' componentes · ' + b.pins.length + ' pinos · ' +
      state.nets.length + ' redes' + (state.measure ? ' · MODO MEDIR: clique em 2 pinos' : '');
    updateStatus();
    ensurePulse();
  }

  function fmtCoord(v) {
    if (!state.board) return '—';
    if (/BVR|BDV|ASC|CAD|GenCAD|KiCad|EAGLE|IPC|Pick|Gerber|Excellon|TVW/.test(state.board.format)) return (v / 1000).toFixed(2) + ' mm';
    if (/^(FZ|CAE)$/.test(state.board.format)) return (v * 0.0254).toFixed(2) + ' mm';
    return Math.round(v) + ' un.';
  }
  function updateStatus() {
    var zoomEl = $('sbZoom'); if (!zoomEl) return;
    zoomEl.textContent = 'Zoom ' + (state.fitScale ? Math.round(state.scale / state.fitScale * 100) : 100) + '%';
    $('sbSide').textContent = state.side === 'top' ? 'Lado superior (top)' : 'Lado inferior (bottom)';
    var sbRot = $('sbRot');
    if (sbRot) sbRot.textContent = '⟳ ' + fmtAngle(state.rotation) +
      (state.mirror ? ' · espelhado' : '');
    var secStatus = activeSector();
    $('sbSel').textContent = secStatus
      ? secStatus.icon + ' Setor: ' + secStatus.title + ' (' + secStatus.count + ' peças)'
      : state.allPower ? '⚡ Alimentações (' + filteredRails().length + ' de ' + state.rails.length + ' rails)'
      : state.selRail ? '⚡ Alimentação: ' + state.selRail
      : state.selNet ? 'Rede: ' + state.selNet
      : state.selPart >= 0 && state.board && state.board.parts[state.selPart]
        ? 'Selecionado: ' + state.board.parts[state.selPart].name : '';
    if (state.mouse) {
      $('sbCoords').textContent = 'X ' + fmtCoord(state.mouse.x) + ' · Y ' + fmtCoord(state.mouse.y);
    }
  }
  function screenToWorld(mx, my) {
    var ox = (mx - state.ox) / state.scale, oy = (state.oy - my) / state.scale;
    return window.BoardViewMath.unorient({ x: ox, y: oy }, state.bounds,
      state.side, state.rotation, state.mirror);
  }

  /* ---------- seleção e detalhes ---------- */
  /* Esquema elétrico sincronizado (v25.17): selecionar na placa
   * procura a referência/rede no PDF do esquema (js/schematic.js);
   * o clique no esquema volta por __selectFromSchematic sem
   * disparar a busca de novo (senão pularia de ocorrência). */
  var suppressSchematicSync = false;
  function syncSchematic(label) {
    if (suppressSchematicSync || !window.__schematicSync) return;
    window.__schematicSync(label || '');
  }
  window.__selectFromSchematic = function (label) {
    if (!state.board || !label) return false;
    var up = String(label).toUpperCase();
    suppressSchematicSync = true;
    try {
      for (var i = 0; i < state.board.parts.length; i++) {
        if (state.board.parts[i].name.toUpperCase() === up) {
          selectPart(i, true);
          toast('Selecionado na placa a partir do esquema: ' +
            state.board.parts[i].name, true);
          return true;
        }
      }
      for (var j = 0; j < state.nets.length; j++) {
        if (state.nets[j].name.toUpperCase() === up) {
          selectNet(state.nets[j].name, true);
          toast('Rede selecionada na placa a partir do esquema: ' +
            state.nets[j].name, true);
          return true;
        }
      }
      return false;
    } finally { suppressSchematicSync = false; }
  };
  function selectPart(i, center, keepRail) {
    state.selPart = i; state.selPin = -1; state.selKind = i >= 0 ? 'part' : '';
    if (!keepRail) state.selRail = '';
    if (i >= 0) {
      var part = state.board.parts[i];
      if (part.side !== 'both' && part.side !== state.side) setSide(part.side);
      if (center) {
        var bb = part.p1 && part.p2
          ? { x: (part.p1.x + part.p2.x) / 2, y: (part.p1.y + part.p2.y) / 2 }
          : part._bbox ? { x: (part._bbox.x1 + part._bbox.x2) / 2, y: (part._bbox.y1 + part._bbox.y2) / 2 } : null;
        if (bb) centerOn(bb);
      }
    }
    recordSelection();
    renderDetails(); renderList(); draw();
    syncSchematic(i >= 0 && state.board ? state.board.parts[i].name : '');
  }
  function selectPin(i, center) {
    state.selPin = i; state.selKind = i >= 0 ? 'pin' : '';
    if (i >= 0) {
      var pin = state.board.pins[i];
      state.selPart = pin.part;
      state.selNet = pin.net || '';
      state.selRail = state.railByNet[state.selNet] ? state.selNet : '';
      if (pin.side !== 'both' && pin.side !== state.side) setSide(pin.side);
      if (center) centerOn(pin);
    }
    recordSelection();
    renderDetails(); renderList(); draw();
    syncSchematic(i >= 0 && state.board && state.board.parts[state.selPart]
      ? state.board.parts[state.selPart].name : '');
  }
  function selectNet(name, center) {
    state.selNet = name; state.selPin = -1; state.selKind = name ? 'net' : '';
    state.selRail = state.railByNet[name] ? name : '';
    var net = state.nets.filter(function (n) { return n.name === name; })[0];
    if (net && net.pins.length) {
      var first = state.board.pins[net.pins[0]];
      state.selPart = first.part;
      if (first.side !== 'both' && first.side !== state.side) setSide(first.side);
      if (center) centerOn(first);
    }
    recordSelection();
    renderDetails(); renderList(); draw();
    syncSchematic(name || '');
  }
  function selectRail(name) {
    // não centraliza: a ideia é ver o caminho inteiro do rail na placa
    state.allPower = false;
    $('powerBtn').classList.remove('active');
    selectNet(name, false);
    var rail = state.railByNet[name];
    if (rail) toast('Alimentação ' + name + ' (' + (rail.categoryLabel || rail.group) +
      ', esperado ' + (rail.expected || '?') + ')' +
      (rail.generator ? ' · gerada por ' + state.board.parts[rail.generator.part].name + ' (inferido)' : '') +
      ': ' + rail.pins.length + ' pinos em ' + rail.parts.length +
      ' componentes. Guia inferido pelos pinos/redes, não é o esquema.', true);
  }
  function setAllPower(on) {
    state.allPower = on;
    if (on) setTab('power');
    renderList(); draw(); updateStatus(); syncWindowButtons();
  }
  function setPowerFilter(filter) {
    state.powerFilter = filter;
    if (!windowOpen('power')) setTab('power'); else renderList();
    draw(); updateStatus();
  }
  function setPowerView(view) {
    state.powerView = view;
    if (!windowOpen('power')) setTab('power'); else renderList();
  }
  function savePowerChecks() {
    try { localStorage.setItem(state.checksKey, JSON.stringify(state.powerChecks)); }
    catch (e) { /* sem localStorage: vale só nesta sessão */ }
  }
  function clearSelection() {
    state.selPart = -1; state.selPin = -1; state.selNet = ''; state.selKind = '';
    state.selRail = ''; state.allPower = false; state.sectorId = '';
    renderDetails(); renderList(); draw(); syncWindowButtons();
    syncSchematic('');
  }

  /* ---------- navegação de bancada (v25.03): histórico, favoritos,
   * componentes próximos e copiar pinout/rede ---------- */
  function navEntry() {
    var b = state.board;
    if (!b) return null;
    if (state.selKind === 'pin' && state.selPin >= 0 && b.pins[state.selPin]) {
      var pin = b.pins[state.selPin];
      var owner = pin.part >= 0 && b.parts[pin.part] ? b.parts[pin.part].name : '';
      if (owner) return { kind: 'pin', label: owner, pin: String(pin.name == null ? '' : pin.name) };
    }
    if (state.selKind === 'net' && state.selNet)
      return { kind: 'net', label: state.selNet };
    if (state.selPart >= 0 && b.parts[state.selPart])
      return { kind: 'part', label: b.parts[state.selPart].name };
    if (state.selNet) return { kind: 'net', label: state.selNet };
    return null;
  }
  function recordSelection() {
    if (state.navSilent || !window.BoardNav) return;
    if (!state.navHistory) state.navHistory = window.BoardNav.createHistory(100);
    var entry = navEntry();
    if (entry) state.navHistory.push(entry);
    syncNavButtons();
  }
  function syncNavButtons() {
    var back = $('navBackBtn'), fwd = $('navFwdBtn'), fav = $('favBtn');
    var h = state.navHistory;
    if (back) back.disabled = !(h && h.canBack());
    if (fwd) fwd.disabled = !(h && h.canForward());
    if (fav) {
      var target = favoriteTarget();
      var on = !!(target && window.BoardNav &&
        window.BoardNav.isFavorite(state.favorites, target.kind, target.label));
      fav.textContent = on ? '★' : '☆';
      fav.classList.toggle('active', on);
      fav.disabled = !target;
      fav.title = target
        ? (on ? 'Remover ' : 'Favoritar ') + target.label + ' nesta placa (H)'
        : 'Selecione um componente ou rede p/ favoritar (H)';
    }
  }
  function applyNavEntry(entry) {
    if (!entry || !state.board) return;
    state.navSilent = true;
    try {
      if (entry.kind === 'net') { selectNet(entry.label, true); return; }
      if (entry.kind === 'pin') {
        var idx = state.pinByLabel[entry.label + '.' + entry.pin];
        if (idx != null) { selectPin(idx, true); return; }
      }
      var up = String(entry.label).toUpperCase();
      for (var i = 0; i < state.board.parts.length; i++) {
        if (state.board.parts[i].name.toUpperCase() === up) {
          selectPart(i, true); return;
        }
      }
      toast('Não achei ' + entry.label + ' nesta placa.', false);
    } finally {
      state.navSilent = false;
      syncNavButtons();
    }
  }
  function navBack() {
    var entry = state.navHistory && state.navHistory.back();
    if (entry) applyNavEntry(entry); else syncNavButtons();
  }
  function navForward() {
    var entry = state.navHistory && state.navHistory.forward();
    if (entry) applyNavEntry(entry); else syncNavButtons();
  }
  function favoriteTarget() {
    var b = state.board;
    if (!b) return null;
    if (state.selKind === 'net' && state.selNet)
      return { kind: 'net', label: state.selNet };
    if (state.selPart >= 0 && b.parts[state.selPart])
      return { kind: 'part', label: b.parts[state.selPart].name };
    if (state.selNet) return { kind: 'net', label: state.selNet };
    return null;
  }
  function saveFavorites() {
    try { localStorage.setItem(state.favKey, JSON.stringify(state.favorites)); }
    catch (e) { /* sem localStorage: vale só nesta sessão */ }
  }
  function toggleFavoriteCurrent() {
    var target = favoriteTarget();
    if (!target || !window.BoardNav) return;
    var r = window.BoardNav.toggleFavorite(state.favorites, target.kind, target.label);
    state.favorites = r.favorites;
    saveFavorites(); renderFavorites(); syncNavButtons(); renderDetails();
    toast((r.added ? '★ ' : '☆ ') + target.label +
      (r.added ? ' favoritado nesta placa.' : ' removido dos favoritos.'), true);
  }
  function renderFavorites() {
    var bar = $('favBar');
    if (!bar) return;
    var favs = state.favorites || [];
    bar.hidden = !favs.length;
    if (!favs.length) { bar.innerHTML = ''; return; }
    bar.innerHTML = '<span class="fav-title" title="Favoritos desta placa (H favorita a seleção)">★</span>' +
      favs.map(function (f, i) {
        return '<span class="fav-chip"><button type="button" class="fav-go" data-fav="' + i +
          '" title="Ir p/ ' + esc(f.label) + '">' + esc(f.label) + '</button>' +
          '<button type="button" class="fav-del" data-fav-del="' + i +
          '" title="Remover ' + esc(f.label) + ' dos favoritos" aria-label="Remover ' +
          esc(f.label) + ' dos favoritos">×</button></span>';
      }).join('');
    bar.querySelectorAll('[data-fav]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var f = state.favorites[+btn.getAttribute('data-fav')];
        if (f) applyNavEntry({ kind: f.kind, label: f.label });
      });
    });
    bar.querySelectorAll('[data-fav-del]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var f = state.favorites[+btn.getAttribute('data-fav-del')];
        if (!f || !window.BoardNav) return;
        state.favorites = window.BoardNav.toggleFavorite(
          state.favorites, f.kind, f.label).favorites;
        saveFavorites(); renderFavorites(); syncNavButtons();
      });
    });
  }
  function copyText(text, what) {
    function done() { toast(what + ' copiado — cola onde quiser (relatório, WhatsApp…).', true); }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); }
      catch (e) { toast('Não consegui copiar automaticamente.', false); }
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }
  function navSectionHtml() {
    var b = state.board;
    if (!b || !window.BoardNav) return '';
    var target = favoriteTarget();
    if (!target) return '';
    var on = window.BoardNav.isFavorite(state.favorites, target.kind, target.label);
    var html = '<div class="nav-actions">' +
      '<button type="button" class="btn" id="navFavBtn">' +
        (on ? '★ Favoritado' : '☆ Favoritar') + '</button>';
    if (state.selPart >= 0 && b.parts[state.selPart])
      html += '<button type="button" class="btn" id="copyPinoutBtn" ' +
        'title="Copiar a tabela de pinos/redes deste componente">⧉ Copiar pinout</button>';
    if (state.selNet)
      html += '<button type="button" class="btn" id="copyNetBtn" ' +
        'title="Copiar a lista de pinos desta rede">⧉ Copiar rede</button>';
    html += '</div>';
    // componentes fisicamente próximos do ponto selecionado
    var point = null;
    if (state.selPin >= 0 && b.pins[state.selPin]) point = b.pins[state.selPin];
    else if (state.selPart >= 0 && b.parts[state.selPart]) {
      var part = b.parts[state.selPart];
      if (part.p1 && part.p2)
        point = { x: (part.p1.x + part.p2.x) / 2, y: (part.p1.y + part.p2.y) / 2 };
      else if (part._bbox)
        point = { x: (part._bbox.x1 + part._bbox.x2) / 2,
                  y: (part._bbox.y1 + part._bbox.y2) / 2 };
    }
    if (point) {
      var near = window.BoardNav.nearbyParts(b, point, {
        radiusMm: state.nearRadius,
        side: state.nearOther ? '' : state.side,
        excludePart: state.selPart, limit: 24
      });
      html += '<div class="nearby"><div class="nearby-head">📍 Perto daqui ' +
        '<span class="nearby-radius" role="group" aria-label="Raio da busca de próximos">' +
        [5, 15, 30].map(function (r) {
          return '<button type="button" class="filter-chip' +
            (state.nearRadius === r ? ' active' : '') + '" data-near-radius="' + r +
            '">' + r + ' mm</button>';
        }).join('') + '</span>' +
        '<label class="nearby-other" title="Incluir componentes do outro lado da placa">' +
        '<input type="checkbox" id="nearOtherBox"' +
        (state.nearOther ? ' checked' : '') + '> outro lado</label></div>';
      if (near.length) {
        html += '<div class="path-chips">' + near.map(function (n) {
          return '<button type="button" class="chip" data-near-part="' + n.part +
            '" title="' + esc(n.name) + (n.value ? ' · ' + esc(n.value) : '') +
            ' — pino mais perto: ' + esc(n.nearestPin || '?') +
            (n.nearestNet ? ' (' + esc(n.nearestNet) + ')' : '') +
            (n.side === 'bottom' ? ' · lado inferior' : '') + '">' +
            esc(n.name) + (n.value ? ' · ' + esc(n.value) : '') +
            ' <span class="near-dist">' + esc(n.distanceLabel) + '</span></button>';
        }).join('') + '</div>';
      } else {
        html += '<p class="muted nearby-empty">Nada num raio de ' + state.nearRadius +
          ' mm' + (state.nearOther ? '' : ' neste lado') +
          ' — aumenta o raio ou marca “outro lado”.</p>';
      }
      html += '</div>';
    }
    return html;
  }
  function bindNavSection(el) {
    var fav = el.querySelector('#navFavBtn');
    if (fav) fav.addEventListener('click', toggleFavoriteCurrent);
    var cp = el.querySelector('#copyPinoutBtn');
    if (cp) cp.addEventListener('click', function () {
      copyText(window.BoardNav.pinoutText(state.board, state.selPart),
        'Pinout de ' + state.board.parts[state.selPart].name);
    });
    var cn = el.querySelector('#copyNetBtn');
    if (cn) cn.addEventListener('click', function () {
      copyText(window.BoardNav.netText(state.board, state.selNet),
        'Rede ' + state.selNet);
    });
    el.querySelectorAll('[data-near-part]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        selectPart(+chip.getAttribute('data-near-part'), true);
      });
    });
    el.querySelectorAll('[data-near-radius]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.nearRadius = +btn.getAttribute('data-near-radius');
        renderDetails();
      });
    });
    var other = el.querySelector('#nearOtherBox');
    if (other) other.addEventListener('change', function () {
      state.nearOther = other.checked;
      renderDetails();
    });
  }


  /* ---------- ficha técnica + lista de troca (v25.05) ---------- */
  function saveSwapList() {
    try { localStorage.setItem(state.swapKey, JSON.stringify(state.swapList)); }
    catch (e) { /* sem localStorage: vale só nesta sessão */ }
  }
  function toggleSwapCurrent() {
    var b = state.board;
    if (!b || state.selPart < 0 || !window.BoardParts) return;
    var entry = window.BoardParts.swapEntryFor(b, state.selPart);
    if (!entry) return;
    var r = window.BoardParts.toggleSwap(state.swapList, entry);
    state.swapList = r.list;
    saveSwapList(); renderDetails();
    if (state.tab === 'bench') renderList();
    toast(r.added
      ? '🛒 ' + entry.label + ' entrou na lista de troca/compra (' +
        entry.spec + '). Veja na aba Bancada.'
      : entry.label + ' saiu da lista de troca/compra.', true);
  }
  function partSheetHtml() {
    var b = state.board;
    if (!b || state.selPart < 0 || !b.parts[state.selPart] ||
        !window.BoardParts) return '';
    var P = window.BoardParts, part = b.parts[state.selPart];
    var pkg = P.packageInfo(b, state.selPart);
    var val = P.parseValue(part, pkg.pinCount);
    var inSwap = P.isInSwapList(state.swapList, part.name);
    var dims = '';
    if (pkg.longMm)
      dims = ' · ' + pkg.longMm.toFixed(2).replace('.', ',') + '×' +
        (pkg.shortMm || 0).toFixed(2).replace('.', ',') + ' mm';
    if (pkg.pitchMm)
      dims += ' · passo ' + String(pkg.pitchMm).replace('.', ',') + ' mm';
    var html = '<div class="part-sheet">' +
      '<div class="part-sheet-head">🧾 Ficha técnica · ' + esc(val.kindLabel) +
      '<button type="button" class="btn part-swap-btn" id="swapBtn" ' +
      'title="Adicionar/remover da lista de troca/compra desta placa (Shift+T)">' +
      (inSwap ? '🛒 Na lista de troca ✓' : '🛒 Trocar/comprar') + '</button></div>' +
      '<div class="part-sheet-rows">' +
      '<div><span>Valor</span><strong>' +
        esc(val.display || val.raw || 'não consta no arquivo') + '</strong>' +
        (val.raw && val.display && val.raw !== val.display
          ? ' <span class="meta">(arquivo: ' + esc(val.raw) + ')</span>' : '') +
        '</div>' +
      '<div><span>Pacote</span><strong>' + esc(pkg.label || '—') + '</strong>' +
        esc(dims) + '</div>' +
      '<div><span>P/ comprar</span><strong>' +
        esc(P.buySpec(b, state.selPart)) + '</strong></div>' +
      '</div>';
    var notes = val.notes.slice();
    if (pkg.note) notes.push(pkg.note);
    if (notes.length)
      html += '<ul class="part-sheet-notes">' + notes.map(function (n) {
        return '<li>' + esc(n) + '</li>';
      }).join('') + '</ul>';
    var guide = P.testGuide(b, state.selPart);
    if (guide.length)
      html += '<div class="part-sheet-sub">📟 Como testar</div>' +
        guide.map(function (g) {
          return '<div class="part-test"><strong>' + esc(g.title) +
            ':</strong> ' + esc(g.how) + '<br><span class="meta">Esperado: ' +
            esc(g.expect) + '</span></div>';
        }).join('');
    var equivs = P.equivalents(b, state.selPart, 12);
    html += '<div class="part-sheet-sub">♻️ Substitutos nesta placa' +
      (equivs.length ? ' (doadora p/ retirar ou comparar)' : '') + '</div>';
    if (equivs.length)
      html += '<div class="path-chips">' + equivs.map(function (e) {
        return '<button type="button" class="chip equiv-chip" data-equiv="' +
          e.part + '" title="' + esc(e.reasons.join('; ') +
            (e.warnings.length ? ' — ⚠ ' + e.warnings.join('; ') : '')) + '">' +
          esc(e.name) + (e.value ? ' · ' + esc(e.value) : '') +
          (e.side === 'bottom' ? ' · baixo' : '') +
          (e.warnings.length ? ' ⚠' : '') + '</button>';
      }).join('') + '</div>' +
      '<p class="muted part-sheet-hint">Mesmo tipo, valor e pacote/pinos. ' +
      'Confira tensão/potência e polaridade antes de transplantar.</p>';
    else
      html += '<p class="muted part-sheet-hint">Nenhum substituto claro ' +
        'nesta placa (mesmo tipo + valor + pinos). Use a especificação ' +
        '“P/ comprar” ou procure numa placa doadora (aba Comparar).</p>';
    return html + '</div>';
  }
  function bindPartSheet(el) {
    var btn = el.querySelector('#swapBtn');
    if (btn) btn.addEventListener('click', toggleSwapCurrent);
    el.querySelectorAll('[data-equiv]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        selectPart(+chip.getAttribute('data-equiv'), true, true);
      });
    });
  }

  /* ---------- sinais de controle (v25.06) ---------- */
  function signalSectionHtml() {
    var b = state.board;
    if (!b || !state.selNet || !window.BoardSignals) return '';
    if (state.railByNet[state.selNet]) return ''; // rail já tem ficha própria
    var sig = window.BoardSignals.signalDetail(b, state.selNet,
      state.rails.map(function (r) { return r.name; }));
    if (!sig) return '';
    var html = '<div class="part-sheet signal-sheet">' +
      '<div class="part-sheet-head">📡 Sinal · ' + esc(sig.label) +
      '<button type="button" class="btn part-swap-btn" id="signalBenchBtn" ' +
      'title="Abrir na Bancada p/ registrar a medição deste sinal">📟 Medir</button></div>' +
      '<div class="part-sheet-rows">' +
      '<div><span>Função</span><strong>' + esc(sig.meaning) + '</strong></div>' +
      '<div><span>Esperado</span><strong>' + esc(sig.expected) + '</strong></div>' +
      '<div><span>Etapa</span><strong>' + esc(sig.stageLabel) + '</strong>' +
      ' <span class="meta">· ativo em ' + esc(sig.activeLevel) + ' · ' +
      sig.pinCount + ' pino(s)' +
      (sig.testPoints.length ? ' · test point ' +
        sig.testPoints.map(function (n) { return esc(n.probe); }).join(', ') : '') +
      '</span></div></div>' +
      '<ul class="part-sheet-notes"><li><strong>Se faltar:</strong> ' +
      esc(sig.ifMissing) + '.</li><li><strong>Dica:</strong> ' +
      esc(sig.tip) + '</li></ul>';
    if (sig.related.length)
      html += '<div class="part-sheet-sub">🔗 Sinais vizinhos (mesmos componentes)</div>' +
        '<div class="path-chips">' + sig.related.map(function (r) {
          return '<button type="button" class="chip" data-signal-net="' +
            esc(r.net) + '" title="' + esc(r.label) + ' · via ' + esc(r.via) +
            '">' + esc(r.net) + '</button>';
        }).join('') + '</div>';
    return html + '</div>';
  }
  function bindSignalSection(el) {
    var btn = el.querySelector('#signalBenchBtn');
    if (btn) btn.addEventListener('click', function () {
      state.benchNet = state.selNet;
      setTab('bench');
      var input = document.querySelector('#benchInput');
      if (input) input.focus();
    });
    el.querySelectorAll('[data-signal-net]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        selectNet(chip.getAttribute('data-signal-net'), true);
      });
    });
  }

  /* ---------- laboratório de bancada (v25.07) ---------- */
  function saveReference() {
    try { localStorage.setItem(state.refKey, JSON.stringify(state.reference)); }
    catch (e) { /* sem localStorage: vale só nesta sessão */ }
  }
  function continuitySectionHtml() {
    var b = state.board;
    if (!b || !state.selNet || !window.BoardLab) return '';
    var info = window.BoardLab.aliasesFor(b, state.selNet);
    if (!info.aliases.length) return '';
    var html = '<div class="part-sheet lab-sheet">' +
      '<div class="part-sheet-head">🔗 Continuidade real · mesmo ponto DC</div>' +
      '<p class="muted part-sheet-hint"><strong>' + esc(state.selNet) +
      '</strong> conduz em DC p/ ' +
      info.aliases.map(function (n) {
        return '<button type="button" class="chip" data-lab-net="' +
          esc(n) + '">' + esc(n) + '</button>';
      }).join(' ') +
      ' — curto ou falta de tensão num lado aparece no outro.</p>' +
      '<div class="path-chips">' +
      info.bridges.map(function (br) {
        return '<button type="button" class="chip" data-lab-part="' + br.part +
          '" title="' + esc(br.note) + '">' + esc(br.name) + ' · ' +
          esc(br.label) + (br.value ? ' ' + esc(br.value) : '') +
          ' (' + esc(br.nets[0]) + ' ↔ ' + esc(br.nets[1]) + ')</button>';
      }).join('') + '</div>' +
      '<p class="muted part-sheet-hint">Pontes inferidas por nome/valor ' +
      '(jumper 0 Ω, fusível, bead, indutor, shunt). Na aba Bancada tem o ' +
      'plano p/ isolar curto levantando a ponte certa.</p></div>';
    return html;
  }
  function bindContinuitySection(el) {
    el.querySelectorAll('[data-lab-net]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        selectNet(chip.getAttribute('data-lab-net'), true);
      });
    });
    el.querySelectorAll('[data-lab-part]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        selectPart(+chip.getAttribute('data-lab-part'), true, true);
      });
    });
  }

  function renderDetails() {
    var el = $('details'), b = state.board;
    if (!b) { el.innerHTML = '<p class="muted">Abra um arquivo ou a placa demo.</p>'; return; }
    function netCell(net) {
      if (!net) return '—';
      var cls = isGroundNet(net) ? ' class="net-gnd"' : isPowerNet(net) ? ' class="net-pwr"' : '';
      return '<span' + cls + '>' + esc(net) + '</span>';
    }
    /* Volts esperados do pino (v25.09): inferidos do nome da rede
     * (js/volts.js); rede sem tensão no nome mostra "—" ou o aviso
     * de conferir, nunca um número inventado. */
    function voltCell(net) {
      var info = window.BoardVolts ? window.BoardVolts.netVoltage(net) : null;
      if (!info) return '<td class="volt-none" title="Rede sem tensão ' +
        'inferível pelo nome">—</td>';
      var title = 'Inferido pelo nome da rede — não é o esquema oficial' +
        (info.note ? ' · ' + info.note : '');
      return '<td class="volt-cell volt-' + info.kind + '" title="' +
        esc(title) + '">' + esc(info.label) + '</td>';
    }
    function pinRows(idxs, showPart) {
      return idxs.map(function (i) {
        var p = b.pins[i];
        var label = showPart
          ? (p.part >= 0 && b.parts[p.part] ? b.parts[p.part].name : '?') + '.' + (p.name || '')
          : (p.name == null || p.name === '' ? i : p.name);
        var cls = i === state.selPin ? 'sel'
          : (state.selNet && p.net === state.selNet ? 'innet' : '');
        return '<tr data-pin="' + i + '" tabindex="0"' + (cls ? ' class="' + cls + '"' : '') +
          '><td>' + esc(label) + '</td><td>' + netCell(p.net) + '</td>' +
          voltCell(p.net) + '</tr>';
      }).join('');
    }
    function pinTable(idxs, showPart) {
      return '<table class="pin-table"><thead><tr><th>Pin</th><th>Netname</th>' +
        '<th title="Tensão esperada inferida pelo nome da rede">Volts esperados</th>' +
        '</tr></thead><tbody>' +
        pinRows(idxs, showPart) + '</tbody></table>' +
        '<p class="muted volt-hint">⚡ Volts inferidos pelo nome da rede ' +
        '(+3V3 = 3,3 V, GND = 0 V, sinal = nível lógico) — guia de ' +
        'bancada, não é o esquema oficial. Rede sem tensão no nome ' +
        'não ganha número inventado.</p>';
    }
    var html = '';
    if (state.selRail && state.railByNet[state.selRail]) {
      var rail = state.railByNet[state.selRail];
      var stops = powerPath(rail);
      function partChip(i, prefix) {
        return '<button type="button" class="chip" data-part="' + i + '">' +
          esc(prefix || '') + esc(b.parts[i].name) +
          (b.parts[i].value ? ' · ' + esc(b.parts[i].value) : '') + '</button>';
      }
      function keyLine(label, idxs) {
        if (!idxs.length) return '';
        return '<div class="rail-line"><span>' + label + ':</span><div class="path-chips">' +
          idxs.slice(0, 10).map(function (i) { return partChip(i); }).join('') +
          (idxs.length > 10 ? '<span class="chip">+' + (idxs.length - 10) + '…</span>' : '') +
          '</div></div>';
      }
      var chk = state.powerChecks[rail.name];
      html += '<div class="rail-banner" style="border-left-color:' + rail.color + '">' +
        '⚡ <strong>' + esc(rail.name) + '</strong> ' + categoryBadge(rail) + '<br>' +
        'Esperado: <strong>' + esc(rail.expected || rail.group) + '</strong> · ' +
        rail.pins.length + ' pinos em ' + rail.parts.length + ' componentes' +
        (chk && chk.status ? ' · medição: <strong>' +
          esc({ ok: 'OK', sem: 'sem tensão', curto: 'curto' }[chk.status] || chk.status) +
          (chk.measured ? ' (' + esc(chk.measured) + ')' : '') + '</strong>' : '') + '<br>' +
        '<span class="rail-inferred">Classificação e gerador inferidos pelos nomes/redes — não é o esquema oficial.</span>';
      if (rail.generator) {
        html += '<div class="rail-line"><span>Gerada por (provável):</span><div class="path-chips">' +
          partChip(rail.generator.part) + '</div></div>' +
          '<div class="rail-why">' + esc(rail.generator.reasons.join('; ')) + '.</div>';
      } else if (rail.category === 'entrada') {
        html += '<div class="rail-line"><span>Vem de:</span> fonte/bateria pelo conector de entrada.</div>';
      } else if (rail.category !== 'gnd') {
        html += '<div class="rail-line"><span>Gerada por:</span> não deu para inferir um CI/MOSFET claro neste rail.</div>';
      }
      if (rail.source)
        html += '<div class="rail-line"><span>Alimentada por:</span><div class="path-chips">' +
          '<button type="button" class="chip" data-rail="' + esc(rail.source) + '">' +
          esc(rail.source) + '</button></div></div>';
      html += '<div class="rail-line"><span>Alimenta:</span> ' + rail.parts.length +
        ' componente(s), ' + rail.pins.length + ' pino(s)' +
        (rail.downstream && rail.downstream.length
          ? ' e gera ' + rail.downstream.map(function (n) {
              return '<button type="button" class="chip" data-rail="' + esc(n) + '">' + esc(n) + '</button>';
            }).join(' ')
          : '') + '</div>';
      html += keyLine('Capacitores de filtro', rail.keyParts ? rail.keyParts.capacitors : []);
      html += keyLine('Indutor(es)', rail.keyParts ? rail.keyParts.inductors : []);
      html += keyLine('MOSFET(s)', rail.keyParts ? rail.keyParts.mosfets : []);
      html += keyLine('Conector(es)', rail.keyParts ? rail.keyParts.connectors : []);
      if (rail.testPoints && rail.testPoints.length)
        html += '<div class="rail-line"><span>Test points:</span><div class="path-chips">' +
          rail.testPoints.slice(0, 12).map(function (n, k) {
            return '<button type="button" class="chip" data-nail="' + k + '">TP ' +
              esc(n.probe || '?') + ' · ' + esc(n.side) + '</button>';
          }).join('') + '</div></div>';
      html += 'Caminho sugerido (guia visual):' +
        '<div class="path-chips">' + stops.slice(0, 24).map(function (s, k) {
          return '<button type="button" class="chip" data-part="' + s.part + '">' +
            (k + 1) + ' · ' + esc(b.parts[s.part].name) + '</button>';
        }).join('') + (stops.length > 24 ? '<span class="chip">+' + (stops.length - 24) + '…</span>' : '') +
        '</div></div>';
    }
    if (state.selPart >= 0 && b.parts[state.selPart]) {
      var part = b.parts[state.selPart], idxs = partPins(state.selPart);
      // ordena pelos números dos pinos quando são numéricos (1,2,…,10)
      idxs.sort(function (a, c) {
        var na = parseFloat(b.pins[a].name), nc = parseFloat(b.pins[c].name);
        if (!isNaN(na) && !isNaN(nc) && na !== nc) return na - nc;
        return String(b.pins[a].name).localeCompare(String(b.pins[c].name));
      });
      html += '<h3 class="comp-head">' + esc(part.name) + '</h3>' +
        '<p class="comp-meta">' +
        (part.value ? 'Valor: <strong>' + esc(part.value) + '</strong> · ' : '') +
        (part.package ? 'Pacote: <strong>' + esc(part.package) + '</strong>' + (part.rotation ? ' · Rotação: ' + esc(part.rotation) + '°' : '') + ' · ' : '') +
        'Lado: <strong>' + esc(part.side === 'bottom' ? 'baixo (bottom)' : part.side === 'top' ? 'topo (top)' : part.side) + '</strong>' +
        ' · Tipo: ' + esc(part.type || 'SMD') + ' · ' + idxs.length + ' pino(s)';
      if (state.selPin >= 0 && b.pins[state.selPin]) {
        var sp = b.pins[state.selPin];
        html += '<br>Pino <strong>' + esc(sp.name || '?') + '</strong>: ' + netCell(sp.net) +
          ' · posição ' + Math.round(sp.x) + ', ' + Math.round(sp.y) +
          (sp.radius ? ' · pad Ø ' + Math.round(sp.radius * 2) + ' un.' : '');
      }
      if (state.selNet)
        html += '<br>Rede destacada: <strong>' + esc(state.selNet) + '</strong>';
      var voltSummary = window.BoardVolts
        ? window.BoardVolts.partSummary(b, state.selPart) : '';
      if (voltSummary)
        html += '<br>⚡ Volts esperados nesta peça: <strong>' +
          esc(voltSummary) + '</strong> <span class="meta">(inferido ' +
          'pelas redes dos pinos)</span>';
      html += '</p>' + pinTable(idxs, false);
    } else if (state.selNet) {
      var net = state.nets.filter(function (n) { return n.name === state.selNet; })[0];
      if (net) {
        var netInfo = window.BoardVolts
          ? window.BoardVolts.netVoltage(net.name) : null;
        html += '<h3 class="comp-head">' + esc(net.name) + '</h3>' +
          '<p class="comp-meta">Rede com <strong>' + net.pins.length + '</strong> pino(s) destacado(s) na placa.' +
          (netInfo ? '<br>⚡ Volts esperados: <strong>' + esc(netInfo.label) +
            '</strong> <span class="meta">(inferido pelo nome da rede)</span>' : '') +
          '</p>' + pinTable(net.pins, true);
      }
    } else if (state.selPin >= 0 && b.pins[state.selPin]) {
      var pin = b.pins[state.selPin];
      var pinInfo = window.BoardVolts
        ? window.BoardVolts.netVoltage(pin.net) : null;
      html += '<h3 class="comp-head">Pino ' + esc(pin.name || '?') + '</h3>' +
        '<p class="comp-meta">Rede: ' + netCell(pin.net) + ' · lado ' + esc(pin.side) +
        ' · posição ' + Math.round(pin.x) + ', ' + Math.round(pin.y) +
        (pinInfo ? '<br>⚡ Volts esperados: <strong>' + esc(pinInfo.label) +
          '</strong> <span class="meta">(inferido pelo nome da rede)</span>' : '') +
        '</p>';
    }
    html += partSheetHtml();
    html += signalSectionHtml();
    html += continuitySectionHtml();
    html += probeSectionHtml();
    var target = noteTarget();
    if (target && window.BoardNotes) {
      var existing = window.BoardNotes.get(state.notes, target.kind, target.label);
      // rascunho não salvo sobrevive à troca de seleção (voltar = texto lá)
      state.noteDrafts = state.noteDrafts || Object.create(null);
      var draftKey = target.kind + ':' + target.label;
      var draft = state.noteDrafts[draftKey];
      html += '<div class="note-editor">' +
        '<div class="note-head">✎ Nota de reparo · ' +
          esc(window.BoardNotes.kindLabel(target.kind)) + ' <strong>' + esc(target.label) + '</strong></div>' +
        '<div class="note-tags">' +
          ['curto p/ GND', 'sem tensão', 'tensão ok', 'suspeito', 'trocado', 'testar'].map(function (t) {
            return '<button type="button" class="note-tag" data-tag="' + esc(t) + '">' + esc(t) + '</button>';
          }).join('') + '</div>' +
        '<textarea id="noteText" rows="3" placeholder="Ex.: 0V aqui, conferir PU1… (fica salvo nesta placa, só neste navegador)">' +
          esc(draft != null ? draft : (existing ? existing.text : '')) + '</textarea>' +
        '<div class="note-actions">' +
          (existing ? '<button type="button" class="btn" id="noteDelete">Apagar nota</button>' : '') +
          '<span class="spacer"></span>' +
          '<button type="button" class="btn primary" id="noteSave">Salvar nota</button></div></div>';
    }
    if (html) html += navSectionHtml();
    el.innerHTML = html || '<p class="muted">Clique num componente ou pino da placa, ou busque pelo nome/rede. A tabela de pinos aparece aqui.</p>';
    bindNavSection(el);
    bindPartSheet(el);
    bindSignalSection(el);
    bindContinuitySection(el);
    bindProbeSection(el);
    syncNavButtons();
    el.querySelectorAll('[data-part]').forEach(function (chip) {
      chip.addEventListener('click', function () { selectPart(+chip.dataset.part, true, true); });
    });
    el.querySelectorAll('[data-pin]').forEach(function (row) {
      row.addEventListener('click', function () { selectPin(+row.dataset.pin, true); });
      row.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault(); selectPin(+row.dataset.pin, true);
        }
      });
    });
    el.querySelectorAll('[data-rail]').forEach(function (chip) {
      chip.addEventListener('click', function () { selectRail(chip.getAttribute('data-rail')); });
    });
    el.querySelectorAll('[data-nail]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var rail = state.railByNet[state.selRail];
        var nail = rail && rail.testPoints[+chip.getAttribute('data-nail')];
        if (!nail) return;
        if (nail.side !== 'both' && nail.side !== state.side) setSide(nail.side);
        centerOn(nail); draw();
        toast('Test point ' + (nail.probe || '?') + ' de ' + rail.name +
          ' (' + nail.side + '): medir aqui, esperado ' + rail.expected + '.', true);
      });
    });
    if (target && window.BoardNotes) {
      var ta = el.querySelector('#noteText');
      var dKey = target.kind + ':' + target.label;
      ta.addEventListener('input', function () {
        state.noteDrafts = state.noteDrafts || Object.create(null);
        state.noteDrafts[dKey] = ta.value;
      });
      el.querySelectorAll('[data-tag]').forEach(function (chip) {
        chip.addEventListener('click', function () {
          var tag = chip.getAttribute('data-tag');
          ta.value = ta.value.trim() ? ta.value.replace(/\s+$/, '') + '; ' + tag : tag;
          ta.dispatchEvent(new Event('input'));
          ta.focus();
        });
      });
      el.querySelector('#noteSave').addEventListener('click', function () {
        if (state.noteDrafts) delete state.noteDrafts[dKey];
        var saved = window.BoardNotes.upsert(state.notes, target.kind, target.label, ta.value);
        saveNotes(); renderDetails(); renderList(); draw();
        toast(saved ? 'Nota salva em ' + target.label + ' (nesta placa, neste navegador).'
                    : 'Nota apagada (texto vazio).', true);
      });
      var del = el.querySelector('#noteDelete');
      if (del) del.addEventListener('click', function () {
        if (state.noteDrafts) delete state.noteDrafts[dKey];
        window.BoardNotes.remove(state.notes, target.kind, target.label);
        saveNotes(); renderDetails(); renderList(); draw();
        toast('Nota de ' + target.label + ' apagada.', true);
      });
    }
    var selRow = el.querySelector('tr.sel');
    if (selRow && selRow.scrollIntoView) selRow.scrollIntoView({ block: 'nearest' });
  }

  /* ---------- listas laterais ---------- */
  /* ---------- alimentações v18: filtros, árvore, checklist, diagnóstico ---------- */
  function railMatchesQ(rail, q) {
    if (!q) return true;
    var gen = rail.generator ? state.board.parts[rail.generator.part].name : '';
    return (rail.name + ' ' + rail.group + ' ' + (rail.categoryLabel || '') +
      ' ' + gen + ' ' + (rail.source || '')).toLowerCase().indexOf(q) !== -1;
  }
  function powerHeader(ul) {
    var counts = state.powerAnalysis ? state.powerAnalysis.counts
      : { all: state.rails.length, entrada: 0, primaria: 0, secundaria: 0, gnd: 0 };
    var head = document.createElement('li');
    head.className = 'power-head';
    head.innerHTML =
      '<button type="button" class="btn power-all' + (state.allPower ? ' active' : '') +
      '" id="allPowerBtn">' + (state.allPower ? '⚡ Destaque na placa: LIGADO' : '⚡ Destacar na placa') + '</button>' +
      '<div class="power-filters" role="group" aria-label="Filtrar por categoria de alimentação">' +
      window.BoardPower.CATEGORIES.map(function (c) {
        return '<button type="button" class="filter-chip' +
          (state.powerFilter === c.id ? ' active' : '') + '" data-power-filter="' + c.id +
          '" title="Filtrar: ' + c.label + '">' + c.label +
          ' <span>' + (counts[c.id] || 0) + '</span></button>';
      }).join('') + '</div>' +
      '<div class="power-views" role="group" aria-label="Visão das alimentações">' +
      [['tree', '🌳 Árvore'], ['list', 'Lista'], ['check', '☑ Checklist'], ['diag', '🩺 Diagnóstico']]
        .map(function (v) {
          return '<button type="button" class="view-chip' +
            (state.powerView === v[0] ? ' active' : '') + '" data-power-view="' + v[0] +
            '">' + v[1] + '</button>';
        }).join('') + '</div>' +
      '<p class="power-hint">Primárias = always-on (ALW/3V3/5V, presentes só plugado); ' +
      'secundárias nascem ao ligar. Classificação, gerador e árvore são ' +
      '<strong>inferidos</strong> pelos nomes/redes — guia de bancada, não é o esquema.</p>';
    ul.appendChild(head);
    head.querySelector('#allPowerBtn').addEventListener('click', function () {
      setAllPower(!state.allPower);
    });
    head.querySelectorAll('[data-power-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setPowerFilter(btn.getAttribute('data-power-filter'));
      });
    });
    head.querySelectorAll('[data-power-view]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setPowerView(btn.getAttribute('data-power-view'));
      });
    });
  }
  function railRow(rail, depth) {
    var li = document.createElement('li');
    li.className = 'rail-row' + (rail.name === state.selRail ? ' selected' : '');
    li.style.paddingLeft = (8 + Math.min(depth || 0, 6) * 14) + 'px';
    var gen = rail.generator ? state.board.parts[rail.generator.part].name : '';
    li.innerHTML = '<span class="rail-main"><span class="rail-name">' +
      (depth ? '<span class="tree-branch">└</span>' : '') +
      '<span class="rail-dot" style="background:' + rail.color + ';color:' + rail.color +
      '"></span>' + esc(rail.name) + '</span>' +
      '<span class="rail-sub">' + categoryBadge(rail) +
      '<span class="meta">' + esc(rail.expected || '') + ' · ' + rail.pins.length +
      ' pinos · alimenta ' + rail.parts.length + ' comp.' +
      (gen ? ' · gerada por <strong>' + esc(gen) + '</strong>' : '') +
      (rail.source ? ' · ← ' + esc(rail.source) : '') + '</span></span></span>';
    li.title = rail.name + ' — ' + (rail.categoryLabel || '') +
      (rail.categoryReason ? ' (' + rail.categoryReason + ')' : '') +
      (gen ? '; gerador provável ' + gen + ': ' + rail.generator.reasons.join('; ') : '');
    li.addEventListener('click', function () { selectRail(rail.name); });
    return li;
  }
  function renderPowerTree(ul, q) {
    var tree = state.powerAnalysis ? state.powerAnalysis.tree : [];
    var shown = 0;
    tree.forEach(function (node) {
      if (state.powerFilter !== 'all' && node.rail.category !== state.powerFilter) return;
      if (!railMatchesQ(node.rail, q)) return;
      ul.appendChild(railRow(node.rail, state.powerFilter === 'all' ? node.depth : 0));
      shown++;
    });
    // GND fica fora da árvore (é referência), mas aparece no filtro GND/Todas
    if (state.powerFilter === 'all' || state.powerFilter === 'gnd') {
      filteredRails().filter(function (r) { return r.category === 'gnd'; })
        .forEach(function (rail) {
          if (!railMatchesQ(rail, q)) return;
          ul.appendChild(railRow(rail, 0)); shown++;
        });
    }
    if (!shown) emptyPower(ul, q);
  }
  function renderPowerFlat(ul, q) {
    var lastGroup = '', shown = 0;
    filteredRails().forEach(function (rail) {
      if (!railMatchesQ(rail, q)) return;
      if (rail.group !== lastGroup) {
        lastGroup = rail.group;
        var g = document.createElement('li');
        g.className = 'rail-group'; g.textContent = rail.group;
        ul.appendChild(g);
      }
      ul.appendChild(railRow(rail, 0)); shown++;
      if (rail.name === state.selRail) appendPathList(ul, rail);
    });
    if (!shown) emptyPower(ul, q);
  }
  function appendPathList(ul, rail) {
    var stops = powerPath(rail);
    var ol = document.createElement('ol');
    ol.className = 'path-list';
    stops.slice(0, 40).forEach(function (s, k) {
      var part = state.board.parts[s.part];
      var item = document.createElement('li');
      if (s.part === state.selPart) item.className = 'selected';
      item.innerHTML = '<span class="step">' + (k + 1) + '</span><span>' +
        esc(part.name) + '.' + esc(state.board.pins[s.pin].name || '') + '</span>' +
        '<span class="meta">' + esc(part.side) + '</span>';
      item.addEventListener('click', function () { selectPart(s.part, true, true); });
      ol.appendChild(item);
    });
    ul.appendChild(ol);
    var note = document.createElement('li');
    note.className = 'path-note';
    note.textContent = 'Ordem sugerida por proximidade a partir da entrada/conector — guia visual, não é a trilha real.' +
      (stops.length > 40 ? ' Mostrando 40 de ' + stops.length + ' componentes.' : '');
    ul.appendChild(note);
  }
  function emptyPower(ul, q) {
    var none = document.createElement('li');
    none.innerHTML = '<span class="meta">' + (q
      ? 'Nenhuma alimentação bate com o filtro/busca.'
      : 'Nenhuma alimentação nesta categoria.') + '</span>';
    ul.appendChild(none);
  }
  function renderPowerChecklist(ul, q) {
    var seq = (state.powerAnalysis ? state.powerAnalysis.sequence : [])
      .filter(function (r) {
        return (state.powerFilter === 'all' || r.category === state.powerFilter) &&
          railMatchesQ(r, q);
      });
    var done = seq.filter(function (r) {
      var c = state.powerChecks[r.name];
      return c && c.status;
    }).length;
    var head = document.createElement('li');
    head.className = 'power-head';
    head.innerHTML = '<p class="power-hint"><strong>Sequência de partida sugerida</strong> — ' +
      'meça nesta ordem e marque o resultado (' + done + '/' + seq.length +
      ' marcados, salvo nesta placa). Comece pela entrada: sem ela, o resto nem tenta nascer.</p>';
    ul.appendChild(head);
    if (!seq.length) { emptyPower(ul, q); return; }
    seq.forEach(function (rail, k) {
      var chk = state.powerChecks[rail.name] || { status: '', measured: '' };
      var gen = rail.generator ? state.board.parts[rail.generator.part].name : '';
      var where = rail.testPoints && rail.testPoints.length
        ? 'TP ' + rail.testPoints.map(function (n) { return n.probe || '?'; }).slice(0, 4).join(', ')
        : (rail.keyParts.capacitors.length
            ? 'capacitor ' + state.board.parts[rail.keyParts.capacitors[0]].name
            : gen ? 'saída de ' + gen : 'pino do rail');
      var li = document.createElement('li');
      li.className = 'check-row' + (rail.name === state.selRail ? ' selected' : '') +
        (chk.status ? ' check-' + chk.status : '');
      li.innerHTML =
        '<div class="check-top"><span class="step">' + (k + 1) + '</span>' +
        '<button type="button" class="check-rail"><span class="rail-dot" style="background:' +
        rail.color + '"></span>' + esc(rail.name) + '</button>' + categoryBadge(rail) + '</div>' +
        '<div class="check-meta">Esperado <strong>' + esc(rail.expected || '?') + '</strong> · medir em ' +
        esc(where) + (gen ? ' · gerada por ' + esc(gen) : '') + '</div>' +
        '<div class="check-controls">' +
        '<select data-check-status aria-label="Resultado da medição de ' + esc(rail.name) + '">' +
        [['', '— medir —'], ['ok', '✓ OK'], ['sem', '✕ Sem tensão'], ['curto', '⚠ Curto']]
          .map(function (o) {
            return '<option value="' + o[0] + '"' + (chk.status === o[0] ? ' selected' : '') +
              '>' + o[1] + '</option>';
          }).join('') + '</select>' +
        '<input data-check-measured type="text" inputmode="decimal" placeholder="medido (V)" value="' +
        esc(chk.measured || '') + '" aria-label="Tensão medida em ' + esc(rail.name) + '">' +
        '<button type="button" class="check-note" title="Anotar esta alimentação (nota de reparo)">◆</button>' +
        '</div>';
      li.querySelector('.check-rail').addEventListener('click', function () {
        selectRail(rail.name);
      });
      li.querySelector('[data-check-status]').addEventListener('change', function () {
        window.BoardPower.setCheck(state.powerChecks, rail.name, { status: this.value });
        savePowerChecks(); renderList(); renderDetails();
        if (this.value === 'sem' || this.value === 'curto')
          toast(rail.name + (this.value === 'curto' ? ' em curto' : ' sem tensão') +
            ': confira ' + (gen ? 'o gerador ' + gen : 'quem gera este rail') +
            (rail.source ? ' e se ' + rail.source + ' está presente' : '') +
            '. Veja a aba Diagnóstico.', true);
      });
      li.querySelector('[data-check-measured]').addEventListener('change', function () {
        window.BoardPower.setCheck(state.powerChecks, rail.name, { measured: this.value.trim() });
        savePowerChecks(); renderDetails();
      });
      li.querySelector('.check-note').addEventListener('click', function () {
        selectRail(rail.name);
        focusNoteEditor();
      });
      ul.appendChild(li);
    });
  }
  function renderPowerDiag(ul, q) {
    var guides = window.BoardPower.diagnostics(state.board, state.powerAnalysis);
    guides.forEach(function (guide) {
      var head = document.createElement('li');
      head.className = 'diag-head';
      head.innerHTML = '<strong>🩺 ' + esc(guide.title) + '</strong>' +
        '<p class="power-hint">' + esc(guide.intro) +
        ' Guia inferido pelos nomes/redes desta placa — não é o esquema oficial.</p>';
      ul.appendChild(head);
      guide.stages.forEach(function (st) {
        var railObjs = st.rails.map(function (n) { return state.railByNet[n]; })
          .filter(Boolean)
          .filter(function (r) {
            return state.powerFilter === 'all' || r.category === state.powerFilter;
          });
        if (state.powerFilter !== 'all' && st.rails.length && !railObjs.length) return;
        if (q && (guide.title + ' ' + st.title + ' ' + st.rails.join(' ') + ' ' +
            st.nets.join(' ')).toLowerCase().indexOf(q) === -1) return;
        var li = document.createElement('li');
        li.className = 'diag-stage' + (st.found ? '' : ' diag-missing');
        var chips = railObjs.slice(0, 8).map(function (r) {
          return '<button type="button" class="diag-chip" data-diag-rail="' + esc(r.name) +
            '"><span class="rail-dot" style="background:' + r.color + '"></span>' +
            esc(r.name) + '</button>';
        }).join('') + st.parts.slice(0, 8).map(function (i) {
          return '<button type="button" class="diag-chip" data-diag-part="' + i + '">' +
            esc(state.board.parts[i].name) + '</button>';
        }).join('') + st.nets.slice(0, 6).map(function (n) {
          return '<button type="button" class="diag-chip" data-diag-net="' + esc(n) + '">' +
            esc(n) + '</button>';
        }).join('');
        li.innerHTML = '<div class="diag-title">' + esc(st.title) +
          (st.found ? '' : ' <span class="meta">(não achei nesta placa)</span>') + '</div>' +
          '<div class="diag-body"><strong>Medir:</strong> ' + esc(st.measure) + '<br>' +
          '<strong>Esperado:</strong> ' + esc(st.expected) + '<br>' +
          '<strong>Se faltar:</strong> ' + esc(st.absence) + '</div>' +
          (chips ? '<div class="diag-chips">' + chips + '</div>' : '');
        li.querySelectorAll('[data-diag-rail]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            selectRail(btn.getAttribute('data-diag-rail'));
          });
        });
        li.querySelectorAll('[data-diag-part]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            selectPart(+btn.getAttribute('data-diag-part'), true, true);
          });
        });
        li.querySelectorAll('[data-diag-net]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            selectNet(btn.getAttribute('data-diag-net'), true);
          });
        });
        ul.appendChild(li);
      });
    });
  }
  function renderPowerList(ul, q) {
    ul.innerHTML = '';
    powerHeader(ul);
    if (!state.rails.length) {
      var none = document.createElement('li');
      none.innerHTML = '<span class="meta">Nenhuma alimentação detectada pelo nome das redes nesta placa.</span>';
      ul.appendChild(none);
      return;
    }
    if (state.powerView === 'check') renderPowerChecklist(ul, q);
    else if (state.powerView === 'diag') renderPowerDiag(ul, q);
    else if (state.powerView === 'list') renderPowerFlat(ul, q);
    else renderPowerTree(ul, q);
  }
  function renderNotesList(ul, q) {
    ul.innerHTML = '';
    var head = document.createElement('li');
    head.className = 'power-head';
    head.innerHTML =
      '<button type="button" class="btn power-all" id="exportNotesBtn">⬇ Exportar notas (.txt)</button>' +
      '<p class="power-hint">Notas ficam salvas por placa, só neste navegador. ' +
      'Selecione um componente, pino ou rede e aperte <strong>N</strong> para anotar; ' +
      'o marcador ◆ âmbar mostra onde há nota na placa.</p>';
    ul.appendChild(head);
    head.querySelector('#exportNotesBtn').addEventListener('click', exportNotes);
    var items = window.BoardNotes.list(state.notes)
      .filter(function (n) { return window.BoardNotes.matches(n, q); });
    if (!items.length) {
      var none = document.createElement('li');
      none.innerHTML = '<span class="meta">' +
        (q ? 'Nenhuma nota bate com o filtro.' : 'Nenhuma nota nesta placa ainda.') + '</span>';
      ul.appendChild(none);
      return;
    }
    items.forEach(function (note) {
      var li = document.createElement('li');
      li.className = 'note-item';
      var cur = noteTarget();
      if (cur && cur.kind === note.kind && cur.label === note.label) li.className += ' selected';
      li.innerHTML = '<span class="note-main"><strong>◆ ' + esc(note.label) + '</strong>' +
        '<span class="meta"> ' + esc(window.BoardNotes.kindLabel(note.kind)) + '</span><br>' +
        '<span class="note-snippet">' + esc(note.text) + '</span></span>' +
        '<button type="button" class="note-del" title="Apagar esta nota" aria-label="Apagar nota de ' +
        esc(note.label) + '">×</button>';
      li.addEventListener('click', function () { gotoNote(note); });
      li.querySelector('.note-del').addEventListener('click', function (e) {
        e.stopPropagation();
        window.BoardNotes.remove(state.notes, note.kind, note.label);
        saveNotes(); renderDetails(); renderList(); draw();
        toast('Nota de ' + note.label + ' apagada.', true);
      });
      ul.appendChild(li);
    });
  }


  /* ---------- modelos compatíveis com a placa (v25.16) ----------
   * Pedido de Erick: janela própria mostrando quais modelos usam
   * esta placa e quais placas são da mesma família, sempre com
   * nível de confiança e fonte (nome do arquivo, biblioteca local,
   * busca online pública ou cadastro manual dele) — sem inventar
   * compatibilidade. Lógica pura em js/compat.js. */
  function compatAnalysis() {
    if (!window.BoardCompat)
      return { identity: {}, entries: [], hiddenCount: 0 };
    return window.BoardCompat.analyze({
      fileName: state.fileName,
      library: state.compatLibrary || [],
      manual: state.compatStore,
      online: state.compatOnline
    });
  }
  function saveCompatStore() {
    try {
      localStorage.setItem(state.compatKey,
        JSON.stringify(state.compatStore));
    } catch (e) { /* vale só nesta sessão */ }
  }
  /* Biblioteca local (desktop): nomes dos arquivos p/ cruzar o
   * código da placa. No navegador não há pasta: fica só o resto. */
  function ensureCompatLibrary() {
    if (state.compatLibrary || state.compatLibraryLoading) return;
    var desktop = window.bvDesktop;
    if (!desktop || !desktop.libraryList) { state.compatLibrary = []; return; }
    state.compatLibraryLoading = true;
    desktop.libraryList().then(function (out) {
      state.compatLibrary = ((out && out.entries) || [])
        .map(function (e) { return e.rel || e.name; });
    }).catch(function () {
      state.compatLibrary = [];
    }).then(function () {
      state.compatLibraryLoading = false;
      if (windowOpen('compat')) renderList();
    });
  }
  function compatFetchJson(url) {
    if (window.bvDesktop && window.bvDesktop.fetch) {
      return window.bvDesktop.fetch(url).then(function (r) {
        if (r.status < 200 || r.status >= 300)
          throw new Error('HTTP ' + r.status);
        return JSON.parse(new TextDecoder().decode(new Uint8Array(r.body)));
      });
    }
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 15000) : null;
    return fetch(url, ctrl ? { signal: ctrl.signal } : undefined)
      .then(function (r) {
        if (timer) clearTimeout(timer);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      });
  }
  /* Busca online pública pelo código da placa: Archive.org e
   * GitHub (títulos/nomes com o código). Erro de uma fonte não
   * derruba a outra; nada de login/paywall. */
  function searchCompatOnline() {
    if (!window.BoardCompat || state.compatBusy) return;
    var id = window.BoardCompat.identify(state.fileName);
    var queries = window.BoardCompat.searchQueries(id);
    if (!queries.length) {
      state.compatStatus = 'Sem código/modelo no nome do arquivo p/ buscar online.';
      renderList(); return;
    }
    state.compatBusy = true;
    state.compatStatus = 'Buscando “' + queries[0] + '” no Archive.org e no GitHub…';
    renderList();
    var q = encodeURIComponent(queries[0]);
    var jobs = [
      compatFetchJson('https://archive.org/advancedsearch.php?q=' +
        encodeURIComponent('title:(' + queries[0] + ')') +
        '&fl%5B%5D=identifier&fl%5B%5D=title&rows=25&output=json')
        .then(window.BoardCompat.parseArchiveResults)
        .catch(function (e) { return { error: 'Archive.org: ' + e.message }; }),
      compatFetchJson('https://api.github.com/search/repositories?q=' + q +
        '&per_page=15')
        .then(window.BoardCompat.parseGithubResults)
        .catch(function (e) { return { error: 'GitHub: ' + e.message }; })
    ];
    Promise.all(jobs).then(function (results) {
      var hits = [], errors = [];
      results.forEach(function (r) {
        if (Array.isArray(r)) hits = hits.concat(r);
        else if (r && r.error) errors.push(r.error);
      });
      state.compatOnline = hits;
      state.compatBusy = false;
      var found = compatAnalysis().entries.filter(function (e) {
        return e.source === 'Archive.org' || e.source === 'GitHub';
      }).length;
      state.compatStatus = hits.length
        ? hits.length + ' resultado(s) online, ' + found +
          ' com o código da placa.' +
          (errors.length ? ' (' + errors.join(' · ') + ')' : '')
        : 'Nada online com esse código.' +
          (errors.length ? ' ' + errors.join(' · ') : '');
      renderList();
    });
  }
  function renderCompatList(ul, q) {
    ul.innerHTML = '';
    if (!window.BoardCompat) return;
    ensureCompatLibrary();
    var head = document.createElement('li');
    head.className = 'compat-head';
    if (!state.board) {
      head.innerHTML = '<p class="power-hint">Abra um boardview primeiro: ' +
        'a janela lê o nome do arquivo (marca, modelo e código da placa) ' +
        'e cruza com a sua biblioteca local e com a busca online.</p>';
      ul.appendChild(head);
      return;
    }
    var result = compatAnalysis(), id = result.identity;
    var idText = [id.brand, id.oem && id.oem !== id.brand
        ? 'OEM ' + id.oem : '',
      id.codes.length ? 'código ' + id.codes.join(' / ') : 'sem código no nome',
      id.models.length ? 'modelo ' + id.models.join(' · ') : '']
      .filter(Boolean).join(' · ');
    head.innerHTML =
      '<strong>🧩 ' + esc(idText || state.fileName) + '</strong>' +
      '<p class="power-hint">Cada linha diz a <strong>confiança</strong> e a ' +
      '<strong>fonte</strong>. “Família” é só candidata: antes de trocar a ' +
      'placa, confira revisão, conectores, alimentação e BIOS. Você pode ' +
      'adicionar um modelo que conhece e esconder um resultado errado — ' +
      'fica salvo p/ esta placa.</p>' +
      '<div class="compat-actions">' +
        '<button type="button" class="btn" id="compatOnlineBtn"' +
          (state.compatBusy ? ' disabled' : '') + '>🌐 Buscar online pelo código</button>' +
        '<button type="button" class="btn" id="compatExportBtn">⬇ Exportar (.txt)</button>' +
        (result.hiddenCount
          ? '<button type="button" class="btn" id="compatUnhideBtn">↩ Mostrar ' +
            result.hiddenCount + ' escondido(s)</button>' : '') +
      '</div>' +
      (state.compatStatus
        ? '<p class="compat-status">' + esc(state.compatStatus) + '</p>' : '') +
      '<div class="compat-form">' +
        '<input type="text" id="compatModelInput" placeholder="Modelo compatível (ex.: ThinkPad P14s Gen 3)" value="' +
          esc(state.compatDraftModel) + '">' +
        '<input type="text" id="compatNoteInput" placeholder="Nota (opcional): revisão, BIOS…" value="' +
          esc(state.compatDraftNote) + '">' +
        '<button type="button" class="btn primary" id="compatAddBtn">＋ Adicionar</button>' +
      '</div>';
    ul.appendChild(head);
    head.querySelector('#compatOnlineBtn')
      .addEventListener('click', searchCompatOnline);
    head.querySelector('#compatExportBtn').addEventListener('click', function () {
      downloadText((state.fileName || 'placa').replace(/\.[^.]+$/, '') +
        '-modelos-compativeis.txt',
        window.BoardCompat.exportText(id, result.entries,
          new Date().toLocaleString('pt-BR')));
    });
    var unhide = head.querySelector('#compatUnhideBtn');
    if (unhide) unhide.addEventListener('click', function () {
      window.BoardCompat.unhideAll(state.compatStore);
      saveCompatStore(); renderList();
    });
    var modelInput = head.querySelector('#compatModelInput');
    var noteInput = head.querySelector('#compatNoteInput');
    modelInput.addEventListener('input', function () {
      state.compatDraftModel = modelInput.value;
    });
    noteInput.addEventListener('input', function () {
      state.compatDraftNote = noteInput.value;
    });
    function addManual() {
      var added = window.BoardCompat.addManual(state.compatStore,
        modelInput.value, noteInput.value);
      if (!added) { toast('Escreva o modelo p/ adicionar.', false); return; }
      state.compatDraftModel = ''; state.compatDraftNote = '';
      saveCompatStore(); renderList();
      toast(added.model + ' salvo como compatível desta placa.', true);
    }
    head.querySelector('#compatAddBtn').addEventListener('click', addManual);
    [modelInput, noteInput].forEach(function (input) {
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') addManual();
      });
    });

    var entries = result.entries.filter(function (e) {
      return !q || (e.model + ' ' + e.relation + ' ' + e.source + ' ' +
        (e.code || '')).toLowerCase().indexOf(q) !== -1;
    });
    if (!entries.length) {
      var none = document.createElement('li');
      none.innerHTML = '<span class="meta">' + (q
        ? 'Nada bate com o filtro.'
        : 'Nenhum modelo identificado pelo nome do arquivo. ' +
          'Busque online pelo código ou adicione manualmente acima.') +
        '</span>';
      ul.appendChild(none);
      return;
    }
    entries.forEach(function (entry) {
      var li = document.createElement('li');
      li.className = 'compat-item';
      var manual = entry.confidence === 'manual';
      li.innerHTML =
        '<span class="compat-main"><strong>' + esc(entry.model) + '</strong> ' +
        '<span class="compat-badge conf-' +
          esc(window.BoardCompat.norm(entry.confidence)) + '">' +
          esc(window.BoardCompat.confidenceLabel(entry.confidence)) + '</span><br>' +
        '<span class="meta">' + esc(entry.relation) + ' · fonte: ' +
          esc(entry.source) + (entry.code ? ' · ' + esc(entry.code) : '') +
          '</span><br><span class="compat-detail">' + esc(entry.detail || '') +
          '</span></span>' +
        '<button type="button" class="note-del" title="' +
          (manual ? 'Remover do seu cadastro'
                  : 'Esconder: não é compatível (correção sua)') +
          '" aria-label="' + (manual ? 'Remover ' : 'Esconder ') +
          esc(entry.model) + '">×</button>';
      li.querySelector('.note-del').addEventListener('click', function (e) {
        e.stopPropagation();
        if (manual) window.BoardCompat.removeManual(state.compatStore, entry.model);
        else window.BoardCompat.hideModel(state.compatStore, entry.model);
        saveCompatStore(); renderList();
        toast(manual ? entry.model + ' removido do cadastro.'
                     : entry.model + ' escondido p/ esta placa.', true);
      });
      ul.appendChild(li);
    });
  }


  /* ---------- setores da placa (v25.18) ---------- */
  function renderSectorsList(ul, q) {
    ul.innerHTML = '';
    var head = document.createElement('li');
    head.className = 'compat-head';
    if (!state.board || !window.BoardSectors) {
      head.innerHTML = '<p class="power-hint">Abra um boardview primeiro: ' +
        'a janela agrupa as peças por setor funcional (entrada, ' +
        'primárias, CPU, vídeo, EC…) inferido das redes, do valor ' +
        'das peças e da posição delas na placa.</p>';
      ul.appendChild(head);
      return;
    }
    var a = sectorAnalysis();
    head.innerHTML =
      '<strong>🗺️ Quem faz o quê nesta placa</strong>' +
      '<p class="power-hint"><strong>Inferido</strong> pelas redes, valor e ' +
      'posição das peças — guia p/ se localizar, não é o esquema oficial. ' +
      a.classified + '/' + a.total + ' componentes classificados (' +
      a.coverage + '%); o resto é passivo genérico sem assinatura clara. ' +
      'Clique num setor p/ destacar as peças dele na placa.</p>' +
      '<div class="compat-actions">' +
        '<button type="button" class="btn" id="sectorsExportBtn">⬇ Exportar (.txt)</button>' +
        (state.sectorId
          ? '<button type="button" class="btn" id="sectorsClearBtn">✕ Limpar destaque</button>'
          : '') +
      '</div>';
    ul.appendChild(head);
    head.querySelector('#sectorsExportBtn').addEventListener('click', function () {
      downloadText((state.fileName || 'placa').replace(/\.[^.]+$/, '') +
        '-setores.txt',
        window.BoardSectors.exportText(a, state.fileName,
          new Date().toLocaleString('pt-BR')));
    });
    var clearBtn = head.querySelector('#sectorsClearBtn');
    if (clearBtn) clearBtn.addEventListener('click', function () {
      state.sectorId = ''; renderList(); draw(); updateStatus();
    });

    var list = a.detected.filter(function (s) {
      return !q || (s.title + ' ' + s.desc + ' ' +
        s.main.map(function (p) { return p.name; }).join(' ') + ' ' +
        s.rails.map(function (r) { return r.name; }).join(' '))
        .toLowerCase().indexOf(q) !== -1;
    });
    if (!list.length) {
      var none = document.createElement('li');
      none.innerHTML = '<span class="meta">' + (q
        ? 'Nada bate com o filtro.'
        : 'Nenhum setor identificado: as redes deste arquivo não ' +
          'trazem nomes reconhecíveis.') + '</span>';
      ul.appendChild(none);
      return;
    }
    list.forEach(function (sec) {
      var active = sec.id === state.sectorId;
      var li = document.createElement('li');
      li.className = 'sector-item' + (active ? ' selected' : '');
      li.style.borderLeft = '4px solid ' + sec.color;
      var html =
        '<span class="compat-main"><strong>' + sec.icon + ' ' +
        esc(sec.title) + '</strong> <span class="meta">' + sec.count +
        ' peças · confiança ' + esc(sec.confidence) + '</span><br>' +
        '<span class="compat-detail">' + esc(sec.desc) + '</span>';
      if (active) {
        html += '<br><span class="compat-detail"><strong>Sintoma típico:</strong> ' +
          esc(sec.symptom) + '</span>' +
          '<br><span class="compat-detail"><strong>Medir primeiro:</strong> ' +
          esc(sec.measure) + '</span>';
        if (sec.evidence.length)
          html += '<br><span class="meta">Evidências: ' +
            esc(sec.evidence.join(' · ')) + '</span>';
        if (sec.main.length)
          html += '<span class="sector-chips">' + sec.main.map(function (p) {
            return '<button type="button" class="bench-chip sector-part" ' +
              'data-part="' + p.index + '" title="' +
              esc((p.value || 'sem valor') + ' · ' + p.pins + ' pinos · ' +
                p.via) + '">' + esc(p.name) +
              (p.value ? ' <span class="meta">' + esc(p.value) + '</span>' : '') +
              '</button>';
          }).join('') + '</span>';
        if (sec.rails.length)
          html += '<br><span class="meta">Rails: </span>' +
            '<span class="sector-chips">' + sec.rails.map(function (r) {
              return '<button type="button" class="bench-chip sector-net" ' +
                'data-net="' + esc(r.name) + '">⚡ ' + esc(r.name) + '</button>';
            }).join('') + '</span>';
        if (sec.signals.length)
          html += '<br><span class="meta">Sinais: </span>' +
            '<span class="sector-chips">' + sec.signals.map(function (r) {
              return '<button type="button" class="bench-chip sector-net" ' +
                'data-net="' + esc(r.name) + '">' + esc(r.name) + '</button>';
            }).join('') + '</span>';
      }
      html += '</span>';
      li.innerHTML = html;
      li.addEventListener('click', function () { selectSector(sec.id); });
      li.querySelectorAll('.sector-part').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          selectPart(parseInt(btn.getAttribute('data-part'), 10), true);
        });
      });
      li.querySelectorAll('.sector-net').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          selectNet(btn.getAttribute('data-net'), false);
        });
      });
      ul.appendChild(li);
    });
    var missing = a.sectors.filter(function (s) { return !s.detected; });
    if (missing.length && !q) {
      var foot = document.createElement('li');
      foot.className = 'compat-head';
      foot.innerHTML = '<span class="meta">Não detectados neste arquivo: ' +
        esc(missing.map(function (s) { return s.title; }).join(' · ')) +
        ' (pode não existir na placa ou as redes não entregam).</span>';
      ul.appendChild(foot);
    }
  }


  /* ---------- caminho elétrico + calculadora (v25.20) ----------
   * De onde vem esta tensão / estes pontos têm continuidade: traça
   * o caminho pelas pontes DC e resistores do arquivo, desenha na
   * placa numerado e diz o que o multímetro deve ler. Junto, a
   * calculadora de injeção/feedback/série-paralelo da bancada. */
  function routeSelectionLabel() {
    if (!state.board) return '';
    if (state.selPin >= 0 && state.board.pins[state.selPin]) {
      var pin = state.board.pins[state.selPin];
      var part = state.board.parts[pin.part];
      if (part) return part.name + '.' + (pin.name || '?');
    }
    if (state.selKind === 'net' && state.selNet) return state.selNet;
    if (state.selPart >= 0 && state.board.parts[state.selPart])
      return state.board.parts[state.selPart].name;
    return state.selNet || '';
  }
  function traceRoute() {
    if (!state.board || !window.BoardRoute) return;
    // Enter no campo mantém o foco nele e a janela não se redesenha
    // (proteção contra apagar digitação): solta o foco p/ mostrar o resultado
    if (document.activeElement && document.activeElement.blur)
      document.activeElement.blur();
    var route = window.BoardRoute.findRoute(state.board, state.routeFrom,
      state.routeTo, { allowSemi: state.routeSemi });
    state.routeResult = route;
    if (route.ok) {
      fitRoute(route);
      state.routeHistory = window.BoardRoute.pushHistory(
        state.routeHistory, { from: state.routeFrom, to: state.routeTo,
          verdict: route.verdict });
      try {
        localStorage.setItem(state.routeKey,
          JSON.stringify(state.routeHistory));
      } catch (e) { /* vale só nesta sessão */ }
      toast('🧭 ' + route.from.label + ' → ' + route.to.label + ': ' +
        route.hops + ' elo(s). ' + route.explain, true);
    } else {
      toast('🧭 ' + route.error, false);
    }
    renderList(); draw(); updateStatus();
  }
  function renderRouteList(ul, q) {
    ul.innerHTML = '';
    var R = window.BoardRoute;
    var head = document.createElement('li');
    head.className = 'compat-head';
    if (!state.board || !R) {
      head.innerHTML = '<p class="power-hint">Abra um boardview ' +
        'primeiro: a janela traça o caminho elétrico entre dois ' +
        'pontos e traz a calculadora de bancada.</p>';
      ul.appendChild(head);
      return;
    }
    var sel = routeSelectionLabel();
    var route = state.routeResult;
    var html =
      '<strong>🧭 Caminho elétrico entre dois pontos</strong>' +
      '<p class="power-hint">De onde vem esta tensão? Estes pontos ' +
      'têm continuidade? Informe rede (<strong>+3V3</strong>), ' +
      'componente (<strong>PU1</strong>) ou pino (<strong>PU1.3</strong>) ' +
      '— o caminho é desenhado na placa, numerado, com o que o ' +
      'multímetro deve ler. Ponte DC (fusível/indutor/jumper) é o ' +
      'mesmo ponto; resistor entra somado; capacitor bloqueia.</p>' +
      '<div class="diag-form">' +
      '<label class="diag-field">De (ponto A)' +
      '<input id="routeFrom" value="' + esc(state.routeFrom) +
      '" placeholder="ex.: DCIN ou PJ1.1" autocomplete="off"></label>' +
      '<label class="diag-field">Para (ponto B)' +
      '<input id="routeTo" value="' + esc(state.routeTo) +
      '" placeholder="ex.: +3V3 ou PU1.3" autocomplete="off"></label>' +
      '</div>' +
      '<div class="compat-actions">' +
      '<button type="button" class="btn" id="routeTrace">🧭 Traçar caminho</button>' +
      '<button type="button" class="btn" id="routeSwap" title="Inverter A e B">⇄ Inverter</button>' +
      (sel ? '<button type="button" class="btn" id="routeUseA">A = ' +
        esc(sel) + '</button><button type="button" class="btn" ' +
        'id="routeUseB">B = ' + esc(sel) + '</button>' : '') +
      (route && route.ok
        ? '<button type="button" class="btn" id="routeExport">⬇ Exportar (.txt)</button>' +
          '<button type="button" class="btn" id="routeClear">✕ Limpar destaque</button>'
        : '') +
      '</div>' +
      '<label class="route-check"><input type="checkbox" id="routeSemi"' +
      (state.routeSemi ? ' checked' : '') + '> Atravessar semicondutor/CI ' +
      '<span class="meta">(diodo/MOSFET/CI — não é continuidade)</span></label>';
    if (state.routeHistory.length && !q) {
      html += '<div class="sector-chips"><span class="meta">Recentes: </span>' +
        state.routeHistory.map(function (h, i) {
          return '<button type="button" class="bench-chip route-hist" ' +
            'data-hist="' + i + '">' + esc(h.from) + ' → ' + esc(h.to) +
            '</button>';
        }).join('') + '</div>';
    }
    head.innerHTML = html;
    ul.appendChild(head);

    var fromIn = head.querySelector('#routeFrom');
    var toIn = head.querySelector('#routeTo');
    fromIn.addEventListener('input', function () { state.routeFrom = fromIn.value; });
    toIn.addEventListener('input', function () { state.routeTo = toIn.value; });
    [fromIn, toIn].forEach(function (inp) {
      inp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); traceRoute(); }
      });
    });
    head.querySelector('#routeTrace').addEventListener('click', traceRoute);
    head.querySelector('#routeSwap').addEventListener('click', function () {
      var t = state.routeFrom; state.routeFrom = state.routeTo;
      state.routeTo = t; traceRoute();
    });
    var useA = head.querySelector('#routeUseA');
    if (useA) useA.addEventListener('click', function () {
      state.routeFrom = sel; renderList();
    });
    var useB = head.querySelector('#routeUseB');
    if (useB) useB.addEventListener('click', function () {
      state.routeTo = sel; renderList();
    });
    head.querySelector('#routeSemi').addEventListener('change', function (e) {
      state.routeSemi = e.target.checked;
      if (state.routeFrom && state.routeTo) traceRoute(); else renderList();
    });
    head.querySelectorAll('.route-hist').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var h = state.routeHistory[+btn.getAttribute('data-hist')];
        if (!h) return;
        state.routeFrom = h.from; state.routeTo = h.to; traceRoute();
      });
    });
    var exp = head.querySelector('#routeExport');
    if (exp) exp.addEventListener('click', function () {
      downloadText((state.fileName || 'placa').replace(/\.[^.]+$/, '') +
        '-caminho.txt',
        R.exportText(route, state.fileName,
          new Date().toLocaleString('pt-BR')));
    });
    var clr = head.querySelector('#routeClear');
    if (clr) clr.addEventListener('click', function () {
      state.routeResult = null; renderList(); draw(); updateStatus();
    });

    if (route) {
      var res = document.createElement('li');
      res.className = 'compat-head route-result route-' +
        (route.ok ? route.verdict : 'erro');
      if (!route.ok) {
        res.innerHTML = '<strong>✕ Sem caminho</strong>' +
          '<p class="power-hint">' + esc(route.error) + '</p>';
      } else {
        var rhtml = '<strong>' + esc(route.from.label) + ' → ' +
          esc(route.to.label) + '</strong> <span class="meta">' +
          route.hops + ' elo(s)' +
          (route.totalOhms != null
            ? ' · resistência em série ≈ ' + R.fmtOhms(route.totalOhms)
            : '') + '</span>' +
          '<p class="power-hint">' + esc(route.explain) + '</p>';
        if (route.steps.length) {
          rhtml += '<ol class="route-steps">' + route.steps.map(
            function (s, i) {
              return '<li><button type="button" class="route-step" ' +
                'data-part="' + s.part + '" title="Selecionar ' +
                esc(s.partName) + ' na placa"><span class="step">' +
                (i + 1) + '</span> ' + esc(s.fromNet) + ' —[<strong>' +
                esc(s.partName) + '</strong>' +
                (s.value ? ' ' + esc(s.value) : '') + ' · ' + esc(s.label) +
                (s.kind === 'resistor' && s.ohms != null
                  ? ' ' + R.fmtOhms(s.ohms) : '') + ']→ ' + esc(s.toNet) +
                '</button></li>';
            }).join('') + '</ol>';
        }
        if (route.alternatives && route.alternatives.length) {
          rhtml += '<p class="power-hint"><strong>Alternativos:</strong> ' +
            route.alternatives.map(function (a) {
              return esc(a.nets.join(' → ')) + ' (' + a.hops + ' elos)';
            }).join(' · ') + '</p>';
        }
        res.innerHTML = rhtml;
      }
      ul.appendChild(res);
      res.querySelectorAll('.route-step').forEach(function (btn) {
        btn.addEventListener('click', function () {
          selectPart(parseInt(btn.getAttribute('data-part'), 10), true, true);
        });
      });
    }

    /* calculadora de bancada */
    var c = state.calc;
    var calc = document.createElement('li');
    calc.className = 'compat-head';
    calc.innerHTML =
      '<strong>🧮 Calculadora de bancada</strong>' +
      '<p class="power-hint"><strong>Injeção em rail em curto:</strong> ' +
      'tensão alvo, resistência medida p/ GND e limite da fonte.</p>' +
      '<div class="diag-form route-calc-form">' +
      '<label class="diag-field">Tensão alvo (V)<input id="calcInjV" value="' +
        esc(c.injV) + '" placeholder="3,3" inputmode="decimal"></label>' +
      '<label class="diag-field">Resistência p/ GND (Ω)<input id="calcInjR" value="' +
        esc(c.injR) + '" placeholder="1,1" inputmode="decimal"></label>' +
      '<label class="diag-field">Limite da fonte (A)<input id="calcInjI" value="' +
        esc(c.injI) + '" placeholder="1" inputmode="decimal"></label>' +
      '</div><div class="compat-actions">' +
      '<button type="button" class="btn" id="calcInjBtn">Calcular injeção</button>' +
      (route && route.ok && route.to && route.to.net
        ? '<button type="button" class="btn" id="calcInjRail">Usar rail ' +
          esc(route.to.net) + '</button>' : '') +
      '</div>' +
      '<p class="power-hint"><strong>Divisor de feedback (FB):</strong> ' +
      'Vout = Vfb × (1 + R↑/R↓). Preencha os dois resistores, ou um ' +
      'deles + a tensão alvo.</p>' +
      '<div class="diag-form route-calc-form">' +
      '<label class="diag-field">Vfb do CI (V)<input id="calcFbV" value="' +
        esc(c.fbV) + '" placeholder="0,8" inputmode="decimal"></label>' +
      '<label class="diag-field">R de cima<input id="calcFbTop" value="' +
        esc(c.fbTop) + '" placeholder="100K"></label>' +
      '<label class="diag-field">R de baixo<input id="calcFbBot" value="' +
        esc(c.fbBot) + '" placeholder="10K"></label>' +
      '<label class="diag-field">Tensão alvo (V)<input id="calcFbTarget" value="' +
        esc(c.fbTarget) + '" placeholder="5" inputmode="decimal"></label>' +
      '</div><div class="compat-actions">' +
      '<button type="button" class="btn" id="calcFbBtn">Calcular feedback</button>' +
      '</div>' +
      '<p class="power-hint"><strong>Série/paralelo:</strong> valores ' +
      'separados por vírgula (p/ montar substituto com o que tem).</p>' +
      '<div class="diag-form"><label class="diag-field">Valores' +
      '<input id="calcSp" value="' + esc(c.sp) +
      '" placeholder="10K, 10K, 4R7"></label></div>' +
      '<div class="compat-actions">' +
      '<button type="button" class="btn" id="calcSpBtn">Calcular série/paralelo</button>' +
      '</div>' +
      (state.calcResult
        ? '<div class="route-calc-result">' + state.calcResult + '</div>'
        : '');
    ul.appendChild(calc);
    [['calcInjV', 'injV'], ['calcInjR', 'injR'], ['calcInjI', 'injI'],
     ['calcFbV', 'fbV'], ['calcFbTop', 'fbTop'], ['calcFbBot', 'fbBot'],
     ['calcFbTarget', 'fbTarget'], ['calcSp', 'sp']].forEach(function (pair) {
      var inp = calc.querySelector('#' + pair[0]);
      if (inp) inp.addEventListener('input', function () {
        state.calc[pair[1]] = inp.value;
      });
    });
    calc.querySelector('#calcInjBtn').addEventListener('click', function () {
      if (document.activeElement) document.activeElement.blur();
      var r = R.injection({ volts: c.injV, ohms: c.injR, limit: c.injI });
      state.calcResult = r.ok
        ? '<strong>Injeção:</strong> sem limite seriam ' +
          R.fmtUnit(r.amps, 'A') + '; com o limite, a fonte segura ≈ ' +
          R.fmtUnit(r.realVolts, 'V') + ' × ' + R.fmtUnit(r.realAmps, 'A') +
          ' = <strong>' + R.fmtUnit(r.power, 'W') + '</strong> no curto ' +
          '(risco ' + r.risk + ').<br>' +
          r.advice.map(esc).join('<br>')
        : '✕ ' + esc(r.error);
      renderList();
    });
    var railBtn = calc.querySelector('#calcInjRail');
    if (railBtn) railBtn.addEventListener('click', function () {
      var nv = window.BoardVolts
        ? window.BoardVolts.netVoltage(route.to.net) : null;
      var volts = nv ? nv.volts : null;
      if (volts != null) state.calc.injV = String(volts).replace('.', ',');
      renderList();
      toast(volts != null
        ? 'Tensão alvo preenchida com os volts esperados de ' + route.to.net +
          ' (inferido pelo nome da rede).'
        : 'A rede ' + route.to.net + ' não traz a tensão no nome — ' +
          'preencha a tensão alvo manualmente.', volts != null);
    });
    calc.querySelector('#calcFbBtn').addEventListener('click', function () {
      if (document.activeElement) document.activeElement.blur();
      var r = R.feedback({ vfb: c.fbV, rTop: c.fbTop, rBottom: c.fbBot,
                           target: c.fbTarget });
      if (!r.ok) { state.calcResult = '✕ ' + esc(r.error); renderList(); return; }
      var parts = [];
      if (r.vout != null)
        parts.push('Com R↑ ' + R.fmtOhms(r.rTop) + ' e R↓ ' +
          R.fmtOhms(r.rBottom) + ': <strong>Vout ≈ ' +
          R.fmtUnit(r.vout, 'V') + '</strong> (divisor consome ' +
          R.fmtUnit(r.dividerAmps, 'A') + ').');
      if (r.rTopForTarget != null)
        parts.push('P/ ' + R.fmtUnit(r.target, 'V') + ' com R↓ ' +
          R.fmtOhms(r.rBottom) + ': <strong>R↑ ≈ ' +
          R.fmtOhms(r.rTopForTarget) + '</strong>.');
      if (r.rBottomForTarget != null)
        parts.push('P/ ' + R.fmtUnit(r.target, 'V') + ' com R↑ ' +
          R.fmtOhms(r.rTop) + ': <strong>R↓ ≈ ' +
          R.fmtOhms(r.rBottomForTarget) + '</strong>.');
      state.calcResult = '<strong>Feedback:</strong> ' + parts.join('<br>');
      renderList();
    });
    calc.querySelector('#calcSpBtn').addEventListener('click', function () {
      if (document.activeElement) document.activeElement.blur();
      var r = R.seriesParallel(String(c.sp).split(/[,;]/));
      state.calcResult = r.ok
        ? '<strong>' + r.values.map(R.fmtOhms).join(' + ') +
          ':</strong> série = <strong>' + R.fmtOhms(r.series) +
          '</strong> · paralelo = <strong>' + R.fmtOhms(r.parallel) +
          '</strong>.'
        : '✕ ' + esc(r.error);
      renderList();
    });
  }



  /* ---------- caixa de ferramentas da bancada (v25.23) ----------
   * Consultas rápidas com a placa na mão: decodificar o código
   * impresso no corpo da peça (e o inverso), código de cores,
   * guia de conectores cruzado com as redes desta placa e busca
   * por valor/pacote p/ achar substituto na doadora. Lógica pura
   * em js/toolbox.js. Funciona também sem placa aberta. */
  function toolboxMatches() {
    if (!state.board || !window.BoardToolbox) return [];
    if (state.toolCacheBoard !== state.board) {
      state.toolCacheBoard = state.board;
      state.toolCache = window.BoardToolbox.matchConnectors(state.board);
    }
    return state.toolCache || [];
  }
  function renderToolboxList(ul, q) {
    ul.innerHTML = '';
    var T = window.BoardToolbox;
    var head = document.createElement('li');
    head.className = 'compat-head';
    if (!T) {
      head.innerHTML = '<p class="power-hint">Caixa de ferramentas ' +
        'indisponível nesta cópia do app.</p>';
      ul.appendChild(head);
      return;
    }
    var t = state.tool;
    var kindOpts = [['auto', 'Não sei (mostrar tudo)'],
      ['resistor', 'Resistor'], ['capacitor', 'Capacitor'],
      ['inductor', 'Indutor']].map(function (o) {
        return '<option value="' + o[0] + '"' +
          (t.kind === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('');
    var bandSelects = '';
    for (var bi = 0; bi < t.bandCount; bi++) {
      bandSelects += '<label class="diag-field">Faixa ' + (bi + 1) +
        '<select class="tool-band" data-band="' + bi + '">' +
        T.COLORS.map(function (c) {
          return '<option value="' + c.id + '"' +
            (t.bands[bi] === c.id ? ' selected' : '') + '>' +
            c.label + '</option>';
        }).join('') + '</select></label>';
    }
    head.innerHTML =
      '<strong>🧰 Caixa de ferramentas da bancada</strong>' +
      '<p class="power-hint">Código impresso na peça, código de ' +
      'cores, guia de conectores e busca por valor — sem sair da placa.</p>' +
      '<strong>🔢 Código do corpo (SMD)</strong>' +
      '<div class="diag-form">' +
      '<label class="diag-field">Código lido na peça' +
      '<input id="toolCode" value="' + esc(t.code) +
      '" placeholder="ex.: 103, 4R7, 68C, 104" autocomplete="off"></label>' +
      '<label class="diag-field">Tipo da peça<select id="toolKind">' +
      kindOpts + '</select></label></div>' +
      '<div class="route-calc-result" id="toolCodeResult"></div>' +
      '<div class="diag-form">' +
      '<label class="diag-field">Valor que você precisa (Ω)' +
      '<input id="toolValue" value="' + esc(t.value) +
      '" placeholder="ex.: 4,7k ou 10000" autocomplete="off"></label>' +
      '<label class="diag-field">Série comercial<select id="toolSeries">' +
      ['E6', 'E12', 'E24', 'E96'].map(function (s) {
        return '<option value="' + s + '"' +
          (t.series === s ? ' selected' : '') + '>' + s + '</option>';
      }).join('') + '</select></label></div>' +
      '<div class="route-calc-result" id="toolValueResult"></div>' +
      '<strong>🌈 Código de cores (resistor de furo)</strong>' +
      '<div class="compat-actions">' +
      [4, 5, 6].map(function (n) {
        return '<button type="button" class="btn tool-bandcount" ' +
          'data-n="' + n + '">' + (t.bandCount === n ? '● ' : '') +
          n + ' faixas</button>';
      }).join('') + '</div>' +
      '<div class="diag-form tool-bands">' + bandSelects + '</div>' +
      '<div class="tool-bandstrip" id="toolBandStrip"></div>' +
      '<div class="route-calc-result" id="toolColorResult"></div>' +
      '<strong>🔍 Achar peça por valor/pacote nesta placa</strong>' +
      '<p class="power-hint">Ex.: <strong>10u 25v</strong> (capacitor ' +
      'de 10 µF, tensão ≥ 25 V), <strong>100k</strong>, ' +
      '<strong>0603</strong>, <strong>100nf</strong>. Clique no ' +
      'resultado p/ selecionar na placa.</p>' +
      '<div class="diag-form"><label class="diag-field">Valor/pacote' +
      '<input id="toolSearch" value="' + esc(t.search) +
      '" placeholder="ex.: 10u 25v" autocomplete="off"></label></div>' +
      '<div class="compat-actions">' +
      '<button type="button" class="btn" id="toolSearchBtn">' +
      '🔍 Buscar na placa</button></div>';
    ul.appendChild(head);

    function updateCode() {
      var box = head.querySelector('#toolCodeResult');
      if (!t.code.trim()) {
        box.innerHTML = '<span class="meta">Digite o código impresso ' +
          'no corpo: 103 = 10 kΩ, 104 (capacitor) = 100 nF, ' +
          '4R7 = 4,7 Ω, 68C = EIA-96.</span>';
        return;
      }
      var dec = T.decodeSmd(t.code, t.kind);
      box.innerHTML = dec.length
        ? dec.map(function (d) {
            var label = d.kind === 'resistor' ? 'Resistor'
              : d.kind === 'capacitor' ? 'Capacitor' : 'Indutor';
            return '<strong>' + label + ': ' + esc(d.display) +
              '</strong>' + (d.tolerance
                ? ' ±' + String(d.tolerance).replace('.', ',') + '%' : '') +
              ' <span class="meta">(' + esc(d.how) + ')</span>';
          }).join('<br>')
        : '✕ Não reconheci esse código — confira a leitura ' +
          '(3/4 dígitos, notação R ou EIA-96 tipo 68C).';
    }
    function updateValue() {
      var box = head.querySelector('#toolValueResult');
      var raw = t.value.trim().toLowerCase().replace(',', '.');
      var m = raw.match(/^(\d+(?:\.\d+)?)\s*([km])?$/);
      if (!m) {
        box.innerHTML = t.value.trim()
          ? '✕ Valor não reconhecido — use ex.: 4700, 4.7k, 1m.'
          : '<span class="meta">Valor → código SMD, EIA-96, faixas ' +
            'de cor e valor comercial mais próximo.</span>';
        return;
      }
      var ohms = parseFloat(m[1]) * (m[2] === 'k' ? 1e3 : m[2] === 'm' ? 1e6 : 1);
      var enc = T.encodeResistor(ohms);
      var near = T.nearestE(ohms, t.series);
      var cols4 = T.encodeColors(ohms, 4);
      var colorNames = {};
      T.COLORS.forEach(function (c) { colorNames[c.id] = c.label; });
      box.innerHTML = '<strong>' + esc(T.fmtOhms(ohms)) + '</strong> → ' +
        (enc.rNotation ? 'corpo <strong>' + esc(enc.rNotation) + '</strong> · ' : '') +
        (enc.code3 ? 'SMD 3 dígitos <strong>' + enc.code3.code + '</strong>' +
          (Math.abs(enc.code3.errorPct) > 0.01
            ? ' (' + esc(T.fmtOhms(enc.code3.value)) + ')' : '') + ' · ' : '') +
        (enc.code4 ? '4 dígitos <strong>' + enc.code4.code + '</strong> · ' : '') +
        'EIA-96 <strong>' + enc.eia96.code + '</strong> (' +
        esc(T.fmtOhms(enc.eia96.value)) + ')<br>' +
        (cols4 ? 'Faixas (4): <strong>' +
          cols4.bands.map(function (b) { return colorNames[b]; }).join(' · ') +
          '</strong><br>' : '') +
        'Comercial ' + t.series + ' mais próximo: <strong>' +
        esc(T.fmtOhms(near.value)) + '</strong> (' +
        (near.errorPct >= 0 ? '+' : '') +
        near.errorPct.toFixed(2).replace('.', ',') + '%)';
    }
    function updateColors() {
      var strip = head.querySelector('#toolBandStrip');
      var box = head.querySelector('#toolColorResult');
      var byId = {};
      T.COLORS.forEach(function (c) { byId[c.id] = c; });
      strip.innerHTML = t.bands.slice(0, t.bandCount).map(function (id) {
        return '<span class="tool-bandchip" style="background:' +
          byId[id].hex + '" title="' + esc(byId[id].label) + '"></span>';
      }).join('');
      var dec = T.decodeColors(t.bands.slice(0, t.bandCount));
      box.innerHTML = dec
        ? '<strong>' + esc(dec.display) + ' ±' +
          String(dec.tolerance).replace('.', ',') + '%</strong>' +
          (dec.tempco ? ' · ' + dec.tempco + ' ppm/°C' : '') +
          ' <span class="meta">(faixa aceitável: ' +
          esc(T.fmtOhms(dec.min)) + ' a ' + esc(T.fmtOhms(dec.max)) +
          ')</span>'
        : '✕ Essa combinação de faixas não fecha (dourado/prata não ' +
          'são dígito).';
    }
    var codeIn = head.querySelector('#toolCode');
    codeIn.addEventListener('input', function () {
      t.code = codeIn.value; updateCode();
    });
    head.querySelector('#toolKind').addEventListener('change', function (e) {
      t.kind = e.target.value; updateCode();
    });
    var valueIn = head.querySelector('#toolValue');
    valueIn.addEventListener('input', function () {
      t.value = valueIn.value; updateValue();
    });
    head.querySelector('#toolSeries').addEventListener('change', function (e) {
      t.series = e.target.value; updateValue();
    });
    head.querySelectorAll('.tool-bandcount').forEach(function (btn) {
      btn.addEventListener('click', function () {
        t.bandCount = parseInt(btn.getAttribute('data-n'), 10);
        renderList();
      });
    });
    head.querySelectorAll('.tool-band').forEach(function (sel) {
      sel.addEventListener('change', function () {
        t.bands[parseInt(sel.getAttribute('data-band'), 10)] = sel.value;
        updateColors();
      });
    });
    var searchIn = head.querySelector('#toolSearch');
    function doSearch() {
      t.search = searchIn.value;
      if (document.activeElement) document.activeElement.blur();
      renderList();
    }
    searchIn.addEventListener('input', function () { t.search = searchIn.value; });
    searchIn.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); doSearch(); }
    });
    head.querySelector('#toolSearchBtn').addEventListener('click', doSearch);
    updateCode(); updateValue(); updateColors();

    /* resultados da busca por valor */
    if (t.search.trim()) {
      var resLi = document.createElement('li');
      resLi.className = 'compat-head';
      if (!state.board) {
        resLi.innerHTML = '<p class="power-hint">Abra um boardview ' +
          'p/ buscar por valor nesta placa.</p>';
        ul.appendChild(resLi);
      } else {
        var found = T.searchByValue(state.board, t.search,
          window.BoardParts ? window.BoardParts.parseValue : null, 60);
        resLi.innerHTML = '<strong>🔍 “' + esc(t.search) + '”: ' +
          found.total + ' peça(s)</strong>' +
          (found.total > found.results.length
            ? ' <span class="meta">(mostrando ' + found.results.length +
              ')</span>' : '') +
          (found.total ? '' : '<p class="power-hint">Nada com esse ' +
            'valor/pacote no arquivo — tente sem a tensão ou com o ' +
            'valor vizinho da série.</p>');
        ul.appendChild(resLi);
        found.results.forEach(function (r) {
          var li = document.createElement('li');
          li.className = r.idx === state.selPart ? 'selected' : '';
          li.innerHTML = '<strong>' + esc(r.name) + '</strong> ' +
            '<span class="meta">' +
            esc([r.display || r.value, r.side, r.why]
              .filter(Boolean).join(' · ')) + '</span>';
          li.addEventListener('click', function () {
            selectPart(r.idx, true, true);
          });
          ul.appendChild(li);
        });
      }
    }

    /* guia de conectores, casado com esta placa */
    var matches = toolboxMatches();
    var connHead = document.createElement('li');
    connHead.className = 'compat-head';
    connHead.innerHTML = '<strong>🔌 Guia de conectores</strong>' +
      '<p class="power-hint">' + (state.board
        ? 'Ordenado pelo que esta placa tem (redes que casam). ' +
          'Clique num conector p/ ver pinagem, o que esperar e o ' +
          'que medir; rede/peça clicável seleciona na placa.'
        : 'Abra um boardview p/ cruzar o guia com as redes da placa; ' +
          'o guia em si já funciona.') + '</p>';
    ul.appendChild(connHead);
    var list = state.board ? matches
      : T.CONNECTORS.map(function (c) {
          return { connector: c, nets: [], parts: [], score: 0 };
        });
    list.forEach(function (match) {
      var c = match.connector;
      if (q && c.title.toLowerCase().indexOf(q) === -1 &&
          match.nets.join(' ').toLowerCase().indexOf(q) === -1) return;
      var li = document.createElement('li');
      li.className = 'compat-head';
      var open = t.connId === c.id;
      var html = '<button type="button" class="route-step tool-conn" ' +
        'data-conn="' + c.id + '"><strong>' + c.icon + ' ' +
        esc(c.title) + '</strong>' +
        (match.nets.length
          ? ' <span class="meta">· ' + match.nets.length +
            ' rede(s) nesta placa</span>' : '') +
        ' <span class="meta">' + (open ? '▾' : '▸') + '</span></button>';
      if (open) {
        if (match.parts.length)
          html += '<div class="sector-chips"><span class="meta">' +
            'Conector provável: </span>' + match.parts.map(function (name) {
              return '<button type="button" class="bench-chip tool-part" ' +
                'data-part-name="' + esc(name) + '">' + esc(name) +
                '</button>';
            }).join('') + '</div>';
        if (match.nets.length)
          html += '<div class="sector-chips"><span class="meta">' +
            'Redes: </span>' + match.nets.slice(0, 24).map(function (net) {
              return '<button type="button" class="bench-chip tool-net" ' +
                'data-net="' + esc(net) + '">' + esc(net) + '</button>';
            }).join('') + (match.nets.length > 24
              ? ' <span class="meta">+' + (match.nets.length - 24) +
                '</span>' : '') + '</div>';
        html += '<table class="tool-pins"><thead><tr><th>Pino</th>' +
          '<th>Esperado</th><th>O que medir</th></tr></thead><tbody>' +
          c.pins.map(function (p) {
            return '<tr><td><strong>' + esc(p.name) + '</strong></td>' +
              '<td>' + esc(p.expect) + '</td><td>' + esc(p.test) +
              '</td></tr>';
          }).join('') + '</tbody></table>' +
          '<p class="power-hint"><strong>Sintoma clássico:</strong> ' +
          esc(c.symptoms) + '</p>' +
          '<div class="compat-actions">' +
          '<button type="button" class="btn tool-export" data-conn="' +
          c.id + '">⬇ Exportar guia (.txt)</button></div>';
      }
      li.innerHTML = html;
      li.querySelector('.tool-conn').addEventListener('click', function () {
        t.connId = open ? '' : c.id;
        renderList();
      });
      li.querySelectorAll('.tool-net').forEach(function (btn) {
        btn.addEventListener('click', function () {
          selectNet(btn.getAttribute('data-net'), false);
        });
      });
      li.querySelectorAll('.tool-part').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var name = btn.getAttribute('data-part-name');
          var idx = state.board.parts.findIndex(function (p) {
            return p.name === name;
          });
          if (idx >= 0) selectPart(idx, true, true);
        });
      });
      var exp = li.querySelector('.tool-export');
      if (exp) exp.addEventListener('click', function () {
        downloadText('guia-' + c.id + '.txt',
          T.exportConnectorText(match, state.fileName,
            new Date().toLocaleString('pt-BR')));
      });
      ul.appendChild(li);
    });
  }

  /* ---------- diagnóstico por sintoma + OS/laudo (v25.19) ----------
   * Escolhe o sintoma, segue o roteiro casado com as redes/setores
   * desta placa marcando ✓/✕/– com o valor lido, e fecha com a
   * ficha da ordem de serviço e o laudo exportável. Tudo salvo por
   * placa no navegador (js/diagnosis.js). */
  function saveDiagCase() {
    state.diagCase.updated = Date.now();
    try { localStorage.setItem(state.diagKey, JSON.stringify(state.diagCase)); }
    catch (e) { /* sem localStorage: vale só nesta sessão */ }
  }
  function diagPlan() {
    if (!state.board || !window.BoardDiagnosis || !state.diagCase.symptom)
      return null;
    return window.BoardDiagnosis.plan(state.diagCase.symptom, state.board,
      sectorAnalysis(), state.measurements);
  }
  function diagMeta() {
    return {
      fileName: state.fileName,
      dateStr: new Date().toLocaleString('pt-BR'),
      measurements: window.BoardBench
        ? window.BoardBench.listMeasurements(state.measurements) : [],
      notes: window.BoardNotes ? window.BoardNotes.list(state.notes) : [],
      swap: state.swapList || []
    };
  }
  function diagBaseName() {
    var os = state.diagCase.os ? '-OS' + state.diagCase.os.replace(/[^\w-]+/g, '') : '';
    return (state.fileName || 'placa').replace(/\.[^.]+$/, '') + os + '-laudo';
  }
  function renderDiagnosisList(ul, q) {
    ul.innerHTML = '';
    var D = window.BoardDiagnosis;
    var head = document.createElement('li');
    head.className = 'compat-head diag-head';
    if (!state.board || !D) {
      head.innerHTML = '<p class="power-hint">Abra um boardview primeiro: ' +
        'a janela monta o roteiro do sintoma com as redes e setores ' +
        '<strong>desta placa</strong>, e a ficha da OS fica salva nela.</p>';
      ul.appendChild(head);
      return;
    }
    var c = state.diagCase;
    var plan = diagPlan();
    var prog = plan ? D.progress(c, plan) : null;
    var verd = D.verdict(c, plan);
    function field(key, label, ph) {
      return '<label class="diag-field"><span>' + label + '</span>' +
        '<input type="text" data-diag-field="' + key + '" value="' +
        esc(c[key] || '') + '" placeholder="' + ph + '"></label>';
    }
    head.innerHTML =
      '<strong>🩺 Diagnóstico guiado + ordem de serviço</strong>' +
      '<p class="power-hint">Escolha o <strong>sintoma</strong> e confira ' +
      'passo a passo na ordem de bancada — cada passo já vem com as ' +
      '<strong>redes desta placa</strong>, as peças do setor e a medição ' +
      'que você já registrou. Marque ✓/✕ com o valor lido: a ' +
      '<strong>primeira falha</strong> é onde a sequência parou. Guia ' +
      'inferido pelo nome das redes, não substitui o esquema.</p>' +
      '<div class="diag-form">' +
        field('os', 'OS nº', 'ex.: 1042') +
        field('client', 'Cliente', 'nome') +
        field('device', 'Aparelho', 'ex.: Notebook Dell 15') +
        field('serial', 'Série', 'nº de série') +
        '<label class="diag-field"><span>Status</span>' +
          '<select data-diag-field="status">' + D.STATUSES.map(function (s) {
            return '<option value="' + esc(s) + '"' +
              (c.status === s ? ' selected' : '') + '>' + esc(s) + '</option>';
          }).join('') + '</select></label>' +
        field('budget', 'Orçamento', 'ex.: R$ 350') +
      '</div>' +
      '<label class="diag-field diag-wide"><span>Defeito relatado</span>' +
        '<input type="text" data-diag-field="defect" value="' +
        esc(c.defect || '') + '" placeholder="o que o cliente relatou"></label>' +
      '<div class="diag-symptoms">' + D.SYMPTOMS.filter(function (sym) {
          return !q || (sym.title + ' ' + sym.desc).toLowerCase().indexOf(q) !== -1;
        }).map(function (sym) {
          return '<button type="button" class="bench-chip diag-sym' +
            (c.symptom === sym.id ? ' active' : '') + '" data-diag-sym="' +
            sym.id + '" title="' + esc(sym.desc) + '">' + sym.icon + ' ' +
            esc(sym.title) + '</button>';
        }).join('') + '</div>' +
      (plan
        ? '<div class="diag-progress" role="progressbar" aria-valuenow="' +
            prog.pct + '" aria-valuemin="0" aria-valuemax="100">' +
            '<span style="width:' + prog.pct + '%"></span></div>' +
          '<p class="diag-verdict diag-' + verd.level + '">' +
            esc(verd.text) + '</p>'
        : '<p class="power-hint">👆 Toque num sintoma p/ montar o roteiro.</p>') +
      '<label class="diag-field diag-wide"><span>Conclusão / serviço feito</span>' +
        '<textarea data-diag-field="conclusion" rows="2" ' +
        'placeholder="ex.: MOSFET de entrada em curto, trocado; placa ligou e carregou.">' +
        esc(c.conclusion || '') + '</textarea></label>' +
      '<div class="compat-actions">' +
        '<button type="button" class="btn" id="diagTxtBtn">⬇ Laudo (.txt)</button>' +
        '<button type="button" class="btn" id="diagPrintBtn">🖨 Imprimir / PDF</button>' +
        '<button type="button" class="btn" id="diagClientBtn">💬 Resumo p/ cliente</button>' +
        (plan && prog.done
          ? '<button type="button" class="btn" id="diagClearBtn">↩ Limpar roteiro</button>'
          : '') +
      '</div>';
    ul.appendChild(head);

    head.querySelectorAll('[data-diag-field]').forEach(function (input) {
      input.addEventListener('input', function () {
        c[input.getAttribute('data-diag-field')] = input.value;
        saveDiagCase();
      });
      input.addEventListener('change', function () {
        c[input.getAttribute('data-diag-field')] = input.value;
        saveDiagCase();
      });
    });
    head.querySelectorAll('[data-diag-sym]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        c.symptom = btn.getAttribute('data-diag-sym');
        saveDiagCase(); renderList();
        var sym = D.symptomById(c.symptom);
        toast('🩺 Roteiro montado: ' + sym.title +
          ' — comece pelo passo 1.', true);
      });
    });
    head.querySelector('#diagTxtBtn').addEventListener('click', function () {
      downloadText(diagBaseName() + '.txt',
        D.reportText(c, diagPlan(), diagMeta()));
    });
    head.querySelector('#diagPrintBtn').addEventListener('click', function () {
      var html = D.reportHtml(c, diagPlan(), diagMeta());
      var url = URL.createObjectURL(new Blob([html],
        { type: 'text/html;charset=utf-8' }));
      var w = window.open(url, '_blank');
      if (!w) downloadText(diagBaseName() + '.html', html, 'text/html');
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    });
    head.querySelector('#diagClientBtn').addEventListener('click', function () {
      copyText(D.clientSummary(c, diagPlan(), diagMeta()),
        'Resumo p/ cliente');
    });
    var clearBtn = head.querySelector('#diagClearBtn');
    if (clearBtn) clearBtn.addEventListener('click', function () {
      plan.steps.forEach(function (step) { delete c.answers[step.id]; });
      saveDiagCase(); renderList();
      toast('Roteiro limpo (ficha da OS mantida).', true);
    });

    if (!plan) return;
    plan.steps.forEach(function (step) {
      var a = c.answers[step.id] || {};
      var isNext = prog.next && prog.next.id === step.id && !prog.firstFail;
      var li = document.createElement('li');
      li.className = 'diag-step' +
        (a.result ? ' diag-step-' + a.result : '') +
        (isNext ? ' diag-step-next' : '');
      if (step.sectorColor)
        li.style.borderLeft = '4px solid ' + step.sectorColor;
      var html = '<span class="compat-main">' +
        '<strong>' + step.n + '. ' + esc(step.title) + '</strong>' +
        (isNext ? ' <span class="compat-badge conf-provavel">próximo</span>' : '') +
        (a.result ? ' <span class="meta">' + D.resultLabel(a.result) + '</span>' : '') +
        '<br><span class="compat-detail">' + esc(step.check) + '</span>' +
        '<br><span class="compat-detail"><strong>Esperado:</strong> ' +
          esc(step.expected) + '</span>';
      if (step.measurement)
        html += '<br><span class="meta">📏 Já medido: ' +
          esc(step.measurement.label) + ' = ' + esc(step.measurement.raw) +
          (step.measurement.status ? ' (' + esc(step.measurement.status) + ')' : '') +
          '</span>';
      if (step.nets.length)
        html += '<span class="sector-chips">' + step.nets.map(function (net) {
          return '<button type="button" class="bench-chip diag-net" data-net="' +
            esc(net) + '" title="Destacar esta rede na placa">⚡ ' +
            esc(net) + '</button>';
        }).join('') + '</span>';
      else
        html += '<br><span class="meta">Rede não identificada pelo nome ' +
          'neste arquivo — procure no esquema.</span>';
      if (step.parts.length)
        html += '<span class="sector-chips">' + step.parts.map(function (p) {
          return '<button type="button" class="bench-chip diag-part" ' +
            'data-part="' + p.index + '" title="' +
            esc((p.value || 'sem valor') + ' · peça principal do setor') +
            '">' + esc(p.name) + '</button>';
        }).join('') +
        (step.sectorDetected
          ? '<button type="button" class="bench-chip diag-sector" ' +
            'data-sector="' + esc(step.sector) + '" title="Destacar o setor ' +
            esc(step.sectorTitle) + ' na placa">🗺️ setor</button>' : '') +
        '</span>';
      html += '<span class="diag-answer">' +
        ['ok', 'fail', 'skip'].map(function (r) {
          return '<button type="button" class="bench-chip diag-mark' +
            (a.result === r ? ' active diag-mark-' + r : '') +
            '" data-diag-mark="' + r + '">' +
            (r === 'ok' ? '✓ OK' : r === 'fail' ? '✕ Falha' : '– Pular') +
            '</button>';
        }).join('') +
        '<input type="text" class="diag-value" placeholder="valor lido (ex.: 0V, 3,3V, diodo 0,45)" value="' +
          esc(a.value || '') + '">' +
        '<input type="text" class="diag-note" placeholder="nota (opcional)" value="' +
          esc(a.note || '') + '">' +
        '</span></span>';
      li.innerHTML = html;
      li.querySelectorAll('.diag-net').forEach(function (btn) {
        btn.addEventListener('click', function () {
          selectNet(btn.getAttribute('data-net'), true);
        });
      });
      li.querySelectorAll('.diag-part').forEach(function (btn) {
        btn.addEventListener('click', function () {
          selectPart(parseInt(btn.getAttribute('data-part'), 10), true);
        });
      });
      var sectorBtn = li.querySelector('.diag-sector');
      if (sectorBtn) sectorBtn.addEventListener('click', function () {
        if (state.sectorId !== step.sector) selectSector(step.sector);
        else toast('Setor ' + step.sectorTitle + ' já destacado.', true);
      });
      function ensureAnswer() {
        if (!c.answers[step.id])
          c.answers[step.id] = { result: '', value: '', note: '', ts: 0 };
        return c.answers[step.id];
      }
      li.querySelectorAll('[data-diag-mark]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var ans = ensureAnswer(), r = btn.getAttribute('data-diag-mark');
          ans.result = ans.result === r ? '' : r;
          ans.ts = Date.now();
          if (!ans.result && !ans.value && !ans.note)
            delete c.answers[step.id];
          saveDiagCase(); renderList();
          if (r === 'fail' && ans.result === 'fail')
            toast('✕ Falha no passo ' + step.n + ' — ' + step.title +
              '. Concentre aí antes de seguir.', false);
        });
      });
      var valueInput = li.querySelector('.diag-value');
      var noteInput = li.querySelector('.diag-note');
      valueInput.addEventListener('input', function () {
        ensureAnswer().value = valueInput.value; saveDiagCase();
      });
      noteInput.addEventListener('input', function () {
        ensureAnswer().note = noteInput.value; saveDiagCase();
      });
      ul.appendChild(li);
    });
  }

  /* ---------- bancada de diagnóstico (v22) ---------- */
  function saveMeasurements() {
    try { localStorage.setItem(state.measKey, JSON.stringify(state.measurements)); }
    catch (e) { /* sem localStorage: vale só nesta sessão */ }
  }
  function benchTarget() {
    // onde a medição entra: pino selecionado, senão a rede em foco
    if (state.selPin >= 0 && state.board.pins[state.selPin]) {
      var pin = state.board.pins[state.selPin];
      var part = pin.part >= 0 ? state.board.parts[pin.part] : null;
      return { kind: 'pin', label: (part ? part.name : '?') + '.' + (pin.name || '?'),
               net: pin.net || '' };
    }
    var net = state.benchNet || state.selNet;
    return net ? { kind: 'net', label: net, net: net } : null;
  }
  function expectedVoltsFor(net) {
    var rail = state.railByNet[net];
    if (rail && rail.voltage) return rail.voltage;
    if (window.BoardSignals) {
      var sig = window.BoardSignals.classifySignal(net);
      if (sig && sig.expectedVolts) return sig.expectedVolts;
    }
    return null;
  }
  function exportMeasurements() {
    var text = window.BoardBench.exportMeasurements(state.fileName, state.measurements,
      new Date().toLocaleString('pt-BR'));
    var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (state.fileName || 'placa').replace(/\.[^.]+$/, '') + '-medicoes.txt';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  /* ---------- Modo Sonda (v25.11): papéis dos pinos, melhor ponto
   * de medição e fila guiada (js/probe.js). A fila fica salva por
   * placa; o valor lido também entra no registro de medições, p/
   * o plano da sequência de partida avançar junto. ---------- */
  function saveProbeQueue() {
    try { localStorage.setItem(state.probeKey, JSON.stringify(state.probeQueue)); }
    catch (e) { /* sem localStorage: vale só nesta sessão */ }
  }
  function startProbeQueue(items, what) {
    if (!items || !items.length) {
      toast('Nada p/ montar a fila aqui — selecione um componente ou rede primeiro.');
      return;
    }
    state.probeQueue = items;
    state.probeIdx = 0;
    saveProbeQueue();
    setTab('bench');
    gotoProbeItem(0, true);
    toast('🎯 Modo Sonda: fila com ' + items.length + ' ponto(s) — ' + what +
      '. Meça um por um e marque OK/falha.', true);
  }
  function gotoProbeItem(idx, center) {
    var it = state.probeQueue[idx];
    if (!it) return;
    state.probeIdx = idx;
    if (it.pin >= 0 && state.board.pins[it.pin]) selectPin(it.pin, center);
    else if (it.part >= 0 && state.board.parts[it.part]) selectPart(it.part, center, true);
    else if (it.net) { state.benchNet = it.net; selectNet(it.net, center); }
    renderList();
  }
  function markProbe(status) {
    var PR = window.BoardProbe, it = state.probeQueue[state.probeIdx];
    if (!PR || !it) return;
    var input = document.querySelector('#probeInput');
    var measured = input ? input.value.trim() : '';
    PR.markQueue(state.probeQueue, it.id, status, measured || it.measured);
    if (measured && it.net && window.BoardBench) {
      var entry = window.BoardBench.upsertMeasurement(state.measurements,
        'net', it.net, measured, expectedVoltsFor(it.net));
      if (entry) saveMeasurements();
      var diode = measured.toLowerCase().indexOf('diodo') !== -1
        ? parseFloat(measured.replace(',', '.')) : NaN;
      if (isFinite(diode))
        toast(it.net + ': ' + PR.assessDiode(diode).label,
          PR.assessDiode(diode).status === 'tipico');
    }
    saveProbeQueue();
    var next = PR.nextPending(state.probeQueue, state.probeIdx + 1);
    if (next >= 0) gotoProbeItem(next, true);
    else {
      var prog = PR.queueProgress(state.probeQueue), f = PR.firstFailure(state.probeQueue);
      toast('🎯 Fila completa: ' + prog.ok + ' ok · ' + prog.fail + ' falha(s) · ' +
        prog.skipped + ' pulado(s).' + (f >= 0
          ? ' Primeira falha: ' + state.probeQueue[f].label + ' — comece por ela.'
          : ''), prog.fail === 0);
      renderList();
    }
  }
  function renderProbeSection(ul, focusNet) {
    var PR = window.BoardProbe;
    if (!PR || !state.board) return;
    var title = document.createElement('li');
    title.className = 'bench-title';
    var prog = PR.queueProgress(state.probeQueue);
    title.textContent = '🎯 Modo Sonda — fila guiada de medição' +
      (prog.total ? ' (' + prog.done + '/' + prog.total + ')' : '');
    ul.appendChild(title);
    var box = document.createElement('li');
    box.className = 'power-head probe-box';
    var partName = state.selPart >= 0 && state.board.parts[state.selPart]
      ? state.board.parts[state.selPart].name : '';
    var html = '<p class="power-hint">Monte a fila e meça ponto a ponto, ' +
      'na ordem certa de conferir (GND → entrada → EN → saída → PGOOD), ' +
      'com o papel de cada pino e o melhor ponto p/ encostar a ponta:</p>' +
      '<div class="bench-chips">' +
      '<button type="button" class="bench-chip" id="probeFromPart"' +
      (partName ? '' : ' disabled') + '>🧩 Pinos de ' +
      esc(partName || 'componente selecionado') + '</button>' +
      '<button type="button" class="bench-chip" id="probeFromRails">' +
      '⚡ Rails principais</button>' +
      '<button type="button" class="bench-chip" id="probeFromNet"' +
      (focusNet ? '' : ' disabled') + '>📍 Pontos de ' +
      esc(focusNet || 'rede selecionada') + '</button>' +
      (prog.total
        ? '<button type="button" class="bench-chip" id="probeTxt">⬇ Roteiro (.txt)</button>' +
          '<button type="button" class="bench-chip" id="probeCopy">⧉ Copiar roteiro</button>' +
          '<button type="button" class="bench-chip" id="probeClear">✕ Limpar fila</button>'
        : '') + '</div>';
    if (prog.total) {
      if (state.probeIdx >= prog.total) state.probeIdx = 0;
      var it = state.probeQueue[state.probeIdx];
      html += '<div class="plan-bar" role="progressbar" aria-valuenow="' +
        prog.percent + '" aria-valuemin="0" aria-valuemax="100" title="' +
        prog.percent + '% conferido"><span style="width:' + prog.percent +
        '%"></span></div>' +
        '<div class="probe-current probe-' + it.status + '">' +
        '<div class="probe-label">' + (state.probeIdx + 1) + '/' + prog.total +
        ' · ' + esc(it.label) + '</div>' +
        '<div class="meta">' + esc(it.roleLabel || it.role) + ' · medir: ' +
        esc(PR.MEASURE_LABEL[it.measure] || it.measure) + ' · esperado: <strong>' +
        esc(it.expected || '—') + '</strong>' +
        (it.probeReason ? '<br>ponto: ' + esc(it.probeReason) : '') +
        (it.tip ? '<br>💡 ' + esc(it.tip) : '') + '</div>' +
        '<div class="bench-form probe-form">' +
        '<input type="text" id="probeInput" placeholder="Valor lido: 3,3V · 0V · 0,45 diodo · OL" value="' +
        esc(it.measured || '') + '">' +
        '<button type="button" class="btn primary" id="probeOk">✓ OK</button>' +
        '<button type="button" class="btn" id="probeFail">✕ Falha</button>' +
        '<button type="button" class="btn" id="probeSkip">– Pular</button>' +
        '<button type="button" class="btn" id="probeGo">📍 Localizar</button>' +
        '</div></div>';
    }
    box.innerHTML = html;
    ul.appendChild(box);
    var fromPart = box.querySelector('#probeFromPart');
    if (fromPart && partName) fromPart.addEventListener('click', function () {
      startProbeQueue(PR.queueFromPart(state.board, state.selPart),
        'pinos de ' + partName + ' na ordem de conferir');
    });
    box.querySelector('#probeFromRails').addEventListener('click', function () {
      var nets = state.rails.filter(function (r) { return r.kind !== 'gnd'; })
        .slice(0, 24).map(function (r) { return r.name; });
      startProbeQueue(PR.queueFromNets(state.board, nets, { side: state.side }),
        'rails principais, cada um no melhor ponto de sonda');
    });
    var fromNet = box.querySelector('#probeFromNet');
    if (fromNet && focusNet) fromNet.addEventListener('click', function () {
      startProbeQueue(PR.queueFromNetPoints(state.board, focusNet,
        { side: state.side, limit: 8 }),
        'melhores pontos de ' + focusNet);
    });
    if (prog.total) {
      box.querySelector('#probeTxt').addEventListener('click', function () {
        downloadText((state.fileName || 'placa').replace(/\.[^.]+$/, '') +
          '-modo-sonda.txt', PR.exportQueue(state.fileName,
            state.probeQueue, new Date().toLocaleString('pt-BR')));
      });
      box.querySelector('#probeCopy').addEventListener('click', function () {
        copyText(PR.exportQueue(state.fileName, state.probeQueue,
          new Date().toLocaleString('pt-BR')), 'Roteiro do Modo Sonda');
      });
      box.querySelector('#probeClear').addEventListener('click', function () {
        state.probeQueue = []; state.probeIdx = 0;
        saveProbeQueue(); renderList();
      });
      box.querySelector('#probeOk').addEventListener('click', function () { markProbe('ok'); });
      box.querySelector('#probeFail').addEventListener('click', function () { markProbe('falha'); });
      box.querySelector('#probeSkip').addEventListener('click', function () { markProbe('pulado'); });
      box.querySelector('#probeGo').addEventListener('click', function () {
        gotoProbeItem(state.probeIdx, true);
      });
      var input = box.querySelector('#probeInput');
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') markProbe('ok');
        // sem stopPropagation: F1–F9/Ctrl+F/Esc valem aqui também
      });
      state.probeQueue.forEach(function (item, k) {
        var li = document.createElement('li');
        li.className = 'bench-meas probe-item probe-' + item.status +
          (k === state.probeIdx ? ' selected' : '');
        var mark = item.status === 'ok' ? '✓' : item.status === 'falha' ? '✕'
          : item.status === 'pulado' ? '–' : '☐';
        li.innerHTML = '<span class="bench-rank">' + (k + 1) + '</span>' +
          '<span class="bench-main"><strong>' + mark + ' ' + esc(item.label) +
          '</strong><br><span class="meta">' + esc(item.roleLabel || item.role) +
          ' · esperado ' + esc(item.expected || '—') +
          (item.measured ? ' · lido ' + esc(item.measured) : '') +
          '</span></span>';
        li.title = 'Clique p/ ir p/ este ponto da fila';
        li.addEventListener('click', function () { gotoProbeItem(k, true); });
        ul.appendChild(li);
      });
    }
  }

  /* Inspetor (v25.11): mapa de papéis da peça selecionada e melhor
   * ponto de sonda da rede selecionada. */
  function probeSectionHtml() {
    var PR = window.BoardProbe, b = state.board;
    if (!PR || !b) return '';
    var html = '';
    if (state.selPart >= 0 && b.parts[state.selPart]) {
      var map = PR.partPinMap(b, state.selPart);
      if (map && map.rows.length) {
        html += '<div class="part-sheet probe-sheet">' +
          '<div class="part-sheet-head">🎯 Papéis dos pinos · ' + esc(map.name) +
          '<button type="button" class="btn part-swap-btn" id="probePartBtn" ' +
          'title="Montar a fila guiada com os pinos desta peça, na ordem de conferir">' +
          '🎯 Medir peça</button></div>' +
          '<p class="muted part-sheet-hint">' + esc(map.summary) +
          (map.looksRegulator ? ' · parece regulador/conversor' : '') + '</p>';
        if (map.missing.length)
          html += '<ul class="part-sheet-notes">' + map.missing.map(function (m) {
            return '<li>⚠ ' + esc(m) + '.</li>';
          }).join('') + '</ul>';
        html += '<div class="path-chips">' + map.rows.slice(0, 16).map(function (r) {
          return '<button type="button" class="chip" data-probe-pin="' + r.pin +
            '" title="' + esc(r.roleLabel + ' · ' + r.net + ' · esperado ' +
              r.expected + ' · ' + r.tip) + '">' + esc(r.pinName) + ' · ' +
            esc(r.roleLabel.split(' (')[0]) + '</button>';
        }).join('') + (map.rows.length > 16
          ? '<span class="chip">+' + (map.rows.length - 16) + ' pinos…</span>' : '') +
          '</div></div>';
      }
    }
    if (state.selNet) {
      var pts = PR.probePoints(b, state.selNet, { side: state.side, limit: 6 });
      if (pts.length) {
        var role = PR.pinRole(state.selNet, '');
        html += '<div class="part-sheet probe-sheet">' +
          '<div class="part-sheet-head">📍 Melhor ponto p/ medir ' +
          esc(state.selNet) +
          '<button type="button" class="btn part-swap-btn" id="probeNetBtn" ' +
          'title="Fila guiada com os melhores pontos desta rede">🎯 Fila</button></div>' +
          '<p class="muted part-sheet-hint">' + esc(role.label) + ' · esperado <strong>' +
          esc(role.expected) + '</strong> · medir: ' +
          esc(PR.MEASURE_LABEL[role.measure] || role.measure) + '</p>' +
          '<div class="path-chips">' + pts.map(function (p, k) {
            return '<button type="button" class="chip" data-probe-point="' + k +
              '" title="' + esc(p.reason + ' · lado ' + (p.side || '?')) + '">' +
              (k === 0 ? '★ ' : '') + esc(p.label) +
              (p.side && p.side !== state.side ? ' (outro lado)' : '') +
              '</button>';
          }).join('') + '</div>' +
          '<p class="muted part-sheet-hint">★ = melhor ponto: test point ' +
          'primeiro, depois pad de capacitor/resistor, conector e só ' +
          'então pino de CI.</p></div>';
        state._probePoints = pts;
      }
    }
    return html;
  }
  function bindProbeSection(el) {
    var PR = window.BoardProbe;
    if (!PR) return;
    var partBtn = el.querySelector('#probePartBtn');
    if (partBtn) partBtn.addEventListener('click', function () {
      var name = state.board.parts[state.selPart].name;
      startProbeQueue(PR.queueFromPart(state.board, state.selPart),
        'pinos de ' + name + ' na ordem de conferir');
    });
    var netBtn = el.querySelector('#probeNetBtn');
    if (netBtn) netBtn.addEventListener('click', function () {
      startProbeQueue(PR.queueFromNetPoints(state.board, state.selNet,
        { side: state.side, limit: 8 }), 'melhores pontos de ' + state.selNet);
    });
    el.querySelectorAll('[data-probe-pin]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        selectPin(+chip.getAttribute('data-probe-pin'), true);
      });
    });
    el.querySelectorAll('[data-probe-point]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var p = (state._probePoints || [])[+chip.getAttribute('data-probe-point')];
        if (!p) return;
        if (p.pin >= 0) selectPin(p.pin, true);
        else {
          if (p.side && p.side !== 'both' && p.side !== state.side) setSide(p.side);
          centerOn(p); draw();
          toast('📍 ' + p.label + ' de ' + p.net + ': ' + p.reason + '.', true);
        }
      });
    });
  }

  /* Laboratório de bancada (v25.07): continuidade/isolar curto,
   * assinatura de pinagem e comparação com placa boa. */
  function renderLabSections(ul, focusNet) {
    if (!window.BoardLab || !state.board) return;
    var L = window.BoardLab;
    function title(text) {
      var li = document.createElement('li');
      li.className = 'bench-title';
      li.textContent = text;
      ul.appendChild(li);
      return li;
    }
    function box(html) {
      var li = document.createElement('li');
      li.className = 'power-head';
      li.innerHTML = html;
      ul.appendChild(li);
      return li;
    }
    function bindNets(root) {
      root.querySelectorAll('[data-lab-net]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.benchNet = btn.getAttribute('data-lab-net');
          selectNet(state.benchNet, true);
          setTab('bench');
        });
      });
      root.querySelectorAll('[data-lab-part]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          selectPart(+btn.getAttribute('data-lab-part'), true, true);
        });
      });
    }

    // --- continuidade real + isolar o curto ---
    var bridges = L.findBridges(state.board);
    var groups = L.continuityGroups(state.board);
    title('🔗 Continuidade real (' + bridges.length + ' ponte(s) · ' +
      groups.length + ' grupo(s) de redes equivalentes)');
    if (!bridges.length) {
      box('<p class="power-hint">Nenhuma ponte detectada (jumper 0 Ω, ' +
        'fusível, ferrite bead, indutor ou shunt com valor no arquivo). ' +
        'Sem valor nos componentes, não dá p/ inferir — nada é inventado.</p>');
    } else if (focusNet) {
      var plan = L.isolationPlan(state.board, focusNet);
      var iso = box('<p class="power-hint">' + esc(plan.hint) + '</p>' +
        (plan.steps.length
          ? '<p class="power-hint"><strong>Isolar o curto em ' +
            esc(focusNet) + ':</strong> levante na ordem e meça os dois ' +
            'lados p/ GND a cada passo.</p>' : ''));
      bindNets(iso);
      plan.steps.slice(0, 12).forEach(function (st) {
        var li = document.createElement('li');
        li.className = 'bench-meas';
        li.innerHTML = '<span class="bench-rank">' + st.step + '</span>' +
          '<span class="bench-main"><strong>' + esc(st.bridge.name) +
          '</strong> · ' + esc(st.bridge.label) +
          (st.bridge.value ? ' ' + esc(st.bridge.value) : '') +
          ' <span class="meta">(' + esc(st.separates[0]) + ' ↔ ' +
          esc(st.separates[1]) + ' · confiança ' +
          esc(st.bridge.confidence) + ')</span><br><span class="meta">' +
          esc(st.instruction) + '</span></span>';
        li.title = 'Clique p/ localizar ' + st.bridge.name + ' na placa';
        li.addEventListener('click', function () {
          selectPart(st.bridge.part, true, true);
        });
        ul.appendChild(li);
      });
    } else {
      box('<p class="power-hint">Selecione uma rede/rail p/ ver com ' +
        'quais redes ela conduz em DC e o plano p/ isolar um curto ' +
        'levantando jumper/fusível/indutor. Maiores grupos: ' +
        groups.slice(0, 4).map(function (g) {
          return '<strong>' + g.nets.map(esc).join(' = ') + '</strong>';
        }).join(' · ') + '</p>');
    }

    // --- assinatura de pinagem ---
    title('🧬 Achar componente pela assinatura dos pinos');
    var sigBox = box(
      '<p class="power-hint">Sem serigrafia ou CI raspado? Descreva as ' +
      'redes: <strong>1=GND 2=+3V3 8p</strong> (pino certo + nº de pinos), ' +
      '<strong>GND +5V EN</strong> (algum pino), <strong>!USB_DP</strong> ' +
      '(nenhum pino), <strong>~3V</strong> (contém), <strong>+5V*</strong> ' +
      '(prefixo).</p>' +
      '<div class="bench-form"><input type="text" id="labSigInput" ' +
      'placeholder="Ex.: 1=GND 2=+3V3 8p" value="' +
      esc(state.labDraft || state.labQuery) + '">' +
      '<button type="button" class="btn primary" id="labSigGo">Achar</button></div>' +
      (state.selPart >= 0
        ? '<div class="bench-chips"><button type="button" class="bench-chip" ' +
          'id="labSigOfSel">⧉ Assinatura do selecionado (' +
          esc(state.board.parts[state.selPart].name) + ')</button></div>'
        : ''));
    var sigInput = sigBox.querySelector('#labSigInput');
    sigInput.addEventListener('input', function () {
      state.labDraft = sigInput.value;
    });
    sigInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') sigBox.querySelector('#labSigGo').click();
    });
    sigBox.querySelector('#labSigGo').addEventListener('click', function () {
      state.labQuery = sigInput.value.trim();
      state.labDraft = state.labQuery;
      renderList();
    });
    var sigOfSel = sigBox.querySelector('#labSigOfSel');
    if (sigOfSel) sigOfSel.addEventListener('click', function () {
      var text = L.signatureOf(state.board, state.selPart);
      state.labDraft = text; state.labQuery = text;
      copyText(text, 'Assinatura de ' +
        state.board.parts[state.selPart].name);
      renderList();
    });
    if (state.labQuery) {
      var found = L.findBySignature(state.board, state.labQuery, 30);
      if (!found.length) {
        box('<p class="power-hint">Nenhum componente bate com “' +
          esc(state.labQuery) + '”. Confira o número do pino (o pino 1 ' +
          'do arquivo pode não ser o da serigrafia) ou afrouxe a busca ' +
          '(tire o nº de pinos, use ~trecho).</p>');
      }
      found.forEach(function (f) {
        var li = document.createElement('li');
        li.className = 'bench-suspect' +
          (f.part === state.selPart ? ' selected' : '');
        li.innerHTML = '<span class="bench-main"><strong>' + esc(f.name) +
          '</strong>' + (f.value ? ' · ' + esc(f.value) : '') +
          ' <span class="meta">' + f.pinCount + ' pino(s)' +
          (f.side === 'bottom' ? ' · lado de baixo' : '') + '</span><br>' +
          '<span class="meta">' +
          f.matches.map(function (m) {
            return 'pino ' + esc(m.pin) + ' = ' + esc(m.net);
          }).join(' · ') +
          (f.nets.length ? '<br>redes: ' + f.nets.map(esc).join(', ') : '') +
          '</span></span>';
        li.title = 'Clique p/ localizar ' + f.name + ' na placa';
        li.addEventListener('click', function () {
          selectPart(f.part, true, true);
        });
        ul.appendChild(li);
      });
    }

    // --- placa boa de referência ---
    var refCount = Object.keys(state.reference).length;
    var cmp = refCount
      ? L.compareReference(state.reference, state.measurements) : null;
    title('🩺 Placa boa de referência (' + refCount + ' valor(es)' +
      (cmp ? ' · ' + cmp.summary.match + ' igual(is), ' +
        cmp.summary.diverge + ' divergente(s), ' + cmp.summary.missing +
        ' a medir' : '') + ')');
    var refBox = box(
      '<p class="power-hint">Cole os valores medidos numa placa boa ' +
      '(o TXT de medições exportado pelo app, CSV <strong>rede;valor</strong> ' +
      'ou linhas <strong>+3V3 = 3,3V</strong>) e compare com as medições ' +
      'desta placa: divergência primeiro, p/ ir direto no defeito.</p>' +
      '<textarea id="labRefInput" rows="4" class="lab-ref" ' +
      'placeholder="+3V3 = 3,3V&#10;+5V;5,02V&#10;PU1.6 = 0,45 diodo">' +
      esc(state.refDraft) + '</textarea>' +
      '<div class="bench-chips">' +
      '<button type="button" class="bench-chip" id="labRefImport">⬆ Importar referência</button>' +
      '<button type="button" class="bench-chip" id="labRefFromMeas">Usar medições atuais como referência</button>' +
      (cmp ? '<button type="button" class="bench-chip" id="labRefExport">⬇ Comparação (.txt)</button>' +
             '<button type="button" class="bench-chip" id="labRefCopy">⧉ Copiar comparação</button>' +
             '<button type="button" class="bench-chip" id="labRefClear">Limpar referência</button>' : '') +
      '</div>');
    var refInput = refBox.querySelector('#labRefInput');
    refInput.addEventListener('input', function () {
      state.refDraft = refInput.value;
    });
    // sem stopPropagation no refInput: F1–F9/Ctrl+F/Esc valem aqui também
    refBox.querySelector('#labRefImport').addEventListener('click', function () {
      var parsed = L.parseReference(refInput.value);
      var n = Object.keys(parsed.entries).length;
      if (!n) {
        toast('Não entendi nenhum valor. Ex.: +3V3 = 3,3V (uma por linha).');
        return;
      }
      Object.keys(parsed.entries).forEach(function (k) {
        state.reference[k] = parsed.entries[k];
      });
      saveReference();
      toast(n + ' valor(es) de referência importado(s)' +
        (parsed.ignored.length
          ? ' · ' + parsed.ignored.length + ' linha(s) ignorada(s)' : '') +
        '. Registre as medições desta placa p/ comparar.', true);
      renderList();
    });
    refBox.querySelector('#labRefFromMeas').addEventListener('click', function () {
      var items = window.BoardBench
        ? window.BoardBench.listMeasurements(state.measurements) : [];
      if (!items.length) {
        toast('Sem medições registradas ainda p/ virar referência.');
        return;
      }
      items.forEach(function (e) {
        state.reference[e.kind + ':' + e.label] = {
          kind: e.kind, label: e.label, measKind: e.measKind,
          value: e.value, raw: e.raw
        };
      });
      saveReference();
      toast(items.length + ' medição(ões) salva(s) como referência ' +
        'desta placa (p/ comparar depois do reparo).', true);
      renderList();
    });
    var refExport = refBox.querySelector('#labRefExport');
    if (refExport) refExport.addEventListener('click', function () {
      downloadText((state.fileName || 'placa').replace(/\.[^.]+$/, '') +
        '-comparacao-placa-boa.txt',
        L.exportComparison(state.fileName, cmp,
          new Date().toLocaleString('pt-BR')));
    });
    var refCopy = refBox.querySelector('#labRefCopy');
    if (refCopy) refCopy.addEventListener('click', function () {
      copyText(L.exportComparison(state.fileName, cmp,
        new Date().toLocaleString('pt-BR')), 'Comparação com placa boa');
    });
    var refClear = refBox.querySelector('#labRefClear');
    if (refClear) refClear.addEventListener('click', function () {
      state.reference = {}; saveReference(); renderList();
      toast('Referência de placa boa limpa.', true);
    });
    if (cmp) cmp.rows.slice(0, 80).forEach(function (r) {
      var li = document.createElement('li');
      li.className = 'bench-meas ' + (r.status === 'match' ? 'bench-ok'
        : r.status === 'missing' ? '' : 'bench-short');
      li.innerHTML = '<span class="bench-main"><strong>' +
        (r.status === 'match' ? '✓ ' : r.status === 'missing' ? '☐ ' : '✕ ') +
        esc(r.label) + '</strong> <span class="meta">referência ' +
        esc(L.fmtValue({ kind: r.reference.measKind,
          value: r.reference.value == null ? Infinity : r.reference.value })) +
        (r.current
          ? ' · aqui ' + esc(L.fmtValue({ kind: r.current.measKind,
              value: r.current.value == null ? Infinity : r.current.value }))
          : '') +
        '</span><br><span class="meta">' + esc(r.labelText) +
        (r.status === 'missing'
          ? ' — clique e registre a medição acima' : '') +
        '</span></span>';
      li.title = 'Clique p/ localizar ' + r.label;
      li.addEventListener('click', function () {
        if (r.kind === 'net') {
          state.benchNet = r.label; selectNet(r.label, true); setTab('bench');
        } else if (state.pinByLabel[r.label] != null) {
          selectPin(state.pinByLabel[r.label], true); setTab('bench');
        }
      });
      ul.appendChild(li);
    });
  }

  function renderBenchList(ul, q) {
    ul.innerHTML = '';
    var B = window.BoardBench;
    if (!B) return;
    var focusNet = state.benchNet || state.selNet;
    var head = document.createElement('li');
    head.className = 'power-head';
    var railChips = state.rails.filter(function (r) { return r.kind !== 'gnd'; })
      .slice(0, 8).map(function (r) {
        return '<button type="button" class="bench-chip' +
          (r.name === focusNet ? ' active' : '') + '" data-bench-net="' + esc(r.name) + '">' +
          esc(r.name) + '</button>';
      }).join('');
    head.innerHTML =
      '<p class="power-hint"><strong>🔧 Bancada</strong> — ' +
      'sequência de partida (plano de medição), caça-curto, medições, lista de troca/compra e caminho entre redes. Escolha o rail/rede em curto (ou clique numa rede da placa):</p>' +
      '<div class="bench-chips">' + (railChips || '<span class="meta">sem rails detectados</span>') + '</div>';
    ul.appendChild(head);
    head.querySelectorAll('[data-bench-net]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.benchNet = btn.getAttribute('data-bench-net');
        selectNet(state.benchNet, false);
        setTab('bench');
      });
    });

    // --- Modo Sonda: fila guiada (v25.11) ---
    renderProbeSection(ul, focusNet);

    // --- sequência de partida: plano de medição (v25.06) ---
    if (window.BoardSignals) {
      var SG = window.BoardSignals;
      var seqRails = state.powerAnalysis ? state.powerAnalysis.sequence
        : state.rails;
      var plan = SG.buildPlan(state.board, seqRails,
        state.measurements, state.powerChecks);
      var prog = SG.planProgress(plan), nxt = SG.nextStep(plan);
      var planTitle = document.createElement('li');
      planTitle.className = 'bench-title';
      planTitle.textContent = '🧭 Sequência de partida — plano de medição (' +
        prog.done + '/' + prog.total + ')';
      ul.appendChild(planTitle);
      var planBox = document.createElement('li');
      planBox.className = 'power-head';
      planBox.innerHTML =
        '<div class="plan-bar" role="progressbar" aria-valuenow="' + prog.percent +
        '" aria-valuemin="0" aria-valuemax="100" title="' + prog.percent +
        '% conferido"><span style="width:' + prog.percent + '%"></span></div>' +
        '<p class="power-hint' + (nxt.blocked ? ' plan-blocked' : '') + '">' +
        esc(nxt.message) + '</p>' +
        '<div class="bench-chips">' +
        (nxt.step ? '<button type="button" class="bench-chip" id="planGo">' +
          '📍 Ir p/ ' + esc(nxt.step.name) + '</button>' : '') +
        '<button type="button" class="bench-chip" id="planTxt">⬇ Plano (.txt)</button>' +
        '<button type="button" class="bench-chip" id="planCopy">⧉ Copiar plano</button></div>' +
        '<p class="power-hint">Ordem inferida pelos nomes (entrada → ACIN/ACOK ' +
        '→ primárias → botão/EC → enables → secundárias → PGOOD → reset → ' +
        'clock → BIOS). Registre as medições abaixo que o plano avança sozinho.</p>';
      ul.appendChild(planBox);
      var goStep = function (step) {
        if (!step) return;
        if (step.type === 'rail') selectRail(step.name);
        else { state.benchNet = step.name; selectNet(step.name, true); }
        setTab('bench');
      };
      var planGo = planBox.querySelector('#planGo');
      if (planGo) planGo.addEventListener('click', function () { goStep(nxt.step); });
      planBox.querySelector('#planTxt').addEventListener('click', function () {
        downloadText((state.fileName || 'placa').replace(/\.[^.]+$/, '') +
          '-plano-medicao.txt',
          SG.exportPlan(state.fileName, plan, new Date().toLocaleString('pt-BR')));
      });
      planBox.querySelector('#planCopy').addEventListener('click', function () {
        copyText(SG.exportPlan(state.fileName, plan,
          new Date().toLocaleString('pt-BR')), 'Plano de medição');
      });
      var shownSteps = plan.filter(function (st) {
        return !q || (st.name + ' ' + st.stageLabel).toLowerCase().indexOf(q) !== -1;
      });
      shownSteps.slice(0, 90).forEach(function (st) {
        var li = document.createElement('li');
        li.className = 'bench-meas plan-' + st.status +
          (st.name === focusNet ? ' selected' : '');
        var mark = st.status === 'ok' ? '✓' : st.status === 'fail' ? '✕'
          : st.status === 'measured' ? '~' : '☐';
        li.innerHTML = '<span class="bench-rank">' + st.step + '</span>' +
          '<span class="bench-main"><strong>' + mark + ' ' + esc(st.name) +
          '</strong> <span class="meta">' +
          esc(st.type === 'signal' ? st.signal.label : 'alimentação') +
          ' · ' + esc(st.stageLabel) + '</span><br><span class="meta">' +
          'esperado ' + esc(st.expected) + ' · medir em ' + esc(st.where) +
          ' · ' + esc(st.statusLabel) + '</span></span>';
        li.title = 'Clique p/ localizar ' + st.name + ' na placa';
        li.addEventListener('click', function () { goStep(st); });
        ul.appendChild(li);
      });
      if (shownSteps.length > 90) {
        var more = document.createElement('li');
        more.innerHTML = '<span class="meta">Mostrando 90 de ' +
          shownSteps.length + ' passos — filtre pela busca da lista.</span>';
        ul.appendChild(more);
      }
    }

    // --- caça-curto ---
    var title = document.createElement('li');
    title.className = 'bench-title';
    title.innerHTML = focusNet
      ? '⚡ Suspeitos de curto <strong>' + esc(focusNet) + ' → GND</strong> (ordem de teste)'
      : '⚡ Caça-curto: selecione uma rede/rail p/ ver os suspeitos';
    ul.appendChild(title);
    if (focusNet && !B.isGroundNet(focusNet)) {
      var suspects = B.shortSuspects(state.board, focusNet)
        .filter(function (x) { return !q || x.name.toLowerCase().indexOf(q) !== -1; });
      if (!suspects.length) {
        var none = document.createElement('li');
        none.innerHTML = '<span class="meta">Nenhum componente liga ' + esc(focusNet) +
          ' ao GND nesta placa (curto pode ser trilha, outro lado ou rede vizinha).</span>';
        ul.appendChild(none);
      }
      suspects.slice(0, 60).forEach(function (x, k) {
        var li = document.createElement('li');
        li.className = 'bench-suspect' + (x.part === state.selPart ? ' selected' : '');
        li.innerHTML = '<span class="bench-rank">' + (k + 1) + '</span>' +
          '<span class="bench-main"><strong>' + esc(x.name) + '</strong>' +
          (x.value ? ' · ' + esc(x.value) : '') +
          '<br><span class="meta">' + esc(x.reason) + ' · ' + x.pinsNet.length +
          ' pino(s) no rail, ' + x.pinsGnd.length + ' no GND</span></span>' +
          '<span class="bench-score" title="Prioridade de teste">' + x.score + '</span>';
        li.title = 'Clique p/ localizar ' + x.name + ' na placa';
        li.addEventListener('click', function () { selectPart(x.part, true, true); });
        ul.appendChild(li);
      });
      var tip = document.createElement('li');
      tip.className = 'power-head';
      tip.innerHTML = '<p class="power-hint">Ordem sugerida p/ testar com multímetro/fonte: ' +
        'capacitor de filtro primeiro. Guia pelos pinos/redes — quem confirma o curto é a medição.</p>';
      ul.appendChild(tip);
    }

    // --- registro de medições ---
    var target = benchTarget();
    var measHead = document.createElement('li');
    measHead.className = 'bench-title';
    measHead.textContent = '📟 Registrar medição';
    ul.appendChild(measHead);
    var form = document.createElement('li');
    form.className = 'power-head';
    form.innerHTML =
      '<p class="power-hint">' + (target
        ? 'Medindo: <strong>' + esc(target.label) + '</strong>' +
          (target.net && target.kind === 'pin' ? ' (rede ' + esc(target.net) + ')' : '') +
          (expectedVoltsFor(target.net) ? ' · esperado ~' + expectedVoltsFor(target.net) + ' V' : '')
        : 'Selecione um pino ou rede e digite o que o multímetro mostrou.') + '</p>' +
      '<div class="bench-form"><input type="text" id="benchInput" placeholder="Ex.: 3,3V · 0V · 0,4Ω · 0,45 diodo · OL" ' +
      (target ? '' : 'disabled') + '>' +
      '<button type="button" class="btn primary" id="benchSave"' + (target ? '' : ' disabled') + '>Salvar</button></div>' +
      '<button type="button" class="btn" id="benchExport">⬇ Exportar medições (.txt)</button>';
    ul.appendChild(form);
    var saveMeas = function () {
      var input = form.querySelector('#benchInput');
      var entry = B.upsertMeasurement(state.measurements, target.kind, target.label,
        input.value, expectedVoltsFor(target.net));
      if (!entry) { toast('Não entendi a medição. Ex.: 3,3V, 0,4Ω, 0,45 diodo, OL.'); return; }
      saveMeasurements();
      var a = B.assess(entry.expected, B.entryMeasured(entry));
      var sig = window.BoardSignals && target.net
        ? window.BoardSignals.classifySignal(target.net) : null;
      if (sig && entry.measKind === 'voltage') {
        var sa = window.BoardSignals.assessSignal(sig, entry.value);
        toast(target.label + ' = ' + B.fmtMeasured(B.entryMeasured(entry)) +
          ' — ' + sa.label, sa.status === 'active');
      } else {
        toast(target.label + ' = ' + B.fmtMeasured(B.entryMeasured(entry)) + ' — ' + a.label,
          a.status === 'ok');
      }
      renderList();
    };
    if (target) {
      form.querySelector('#benchSave').addEventListener('click', saveMeas);
      form.querySelector('#benchInput').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') saveMeas();
      });
    }
    form.querySelector('#benchExport').addEventListener('click', exportMeasurements);
    B.listMeasurements(state.measurements).forEach(function (e) {
      var a = B.assess(e.expected, B.entryMeasured(e));
      var li = document.createElement('li');
      li.className = 'bench-meas bench-' + a.status;
      li.innerHTML = '<span class="bench-main"><strong>' + esc(e.label) + '</strong> = ' +
        esc(B.fmtMeasured(B.entryMeasured(e))) +
        '<br><span class="meta">' + esc(a.label) + '</span></span>' +
        '<button type="button" class="note-del" title="Apagar medição">×</button>';
      li.addEventListener('click', function () {
        if (e.kind === 'net') { state.benchNet = e.label; selectNet(e.label, true); setTab('bench'); }
        else if (state.pinByLabel[e.label] != null) { selectPin(state.pinByLabel[e.label], true); setTab('bench'); }
      });
      li.querySelector('.note-del').addEventListener('click', function (ev) {
        ev.stopPropagation();
        B.removeMeasurement(state.measurements, e.kind, e.label);
        saveMeasurements(); renderList();
      });
      ul.appendChild(li);
    });

    // --- laboratório de bancada (v25.07) ---
    renderLabSections(ul, focusNet);

    // --- lista de troca/compra (v25.05) ---
    if (window.BoardParts) {
      var P = window.BoardParts;
      var swapHead = document.createElement('li');
      swapHead.className = 'bench-title';
      swapHead.textContent = '🛒 Lista de troca/compra (' +
        state.swapList.length + ')';
      ul.appendChild(swapHead);
      var swapBox = document.createElement('li');
      swapBox.className = 'power-head';
      if (!state.swapList.length) {
        swapBox.innerHTML = '<p class="power-hint">Nada marcado ainda. ' +
          'Selecione um componente e aperte <strong>Shift+T</strong> (ou o ' +
          'botão na Ficha técnica do Inspetor) p/ montar a lista do que ' +
          'comprar/trocar, agrupada por valor e pacote.</p>';
      } else {
        swapBox.innerHTML = '<p class="power-hint">Agrupado p/ comprar: ' +
          P.groupSwap(state.swapList).map(function (g) {
            return '<strong>' + g.labels.length + '×</strong> ' + esc(g.spec);
          }).join(' · ') + '</p>' +
          '<div class="bench-chips">' +
          '<button type="button" class="bench-chip" id="swapTxt">⬇ Lista (.txt)</button>' +
          '<button type="button" class="bench-chip" id="swapCsv">⬇ Lista (.csv)</button>' +
          '<button type="button" class="bench-chip" id="swapCopy">⧉ Copiar lista</button>' +
          '<button type="button" class="bench-chip" id="swapClear">Limpar</button></div>';
      }
      ul.appendChild(swapBox);
      var baseName = (state.fileName || 'placa').replace(/\.[^.]+$/, '');
      var swapTxt = swapBox.querySelector('#swapTxt');
      if (swapTxt) swapTxt.addEventListener('click', function () {
        downloadText(baseName + '-lista-troca.txt',
          P.exportSwapTxt(state.fileName, state.swapList,
            new Date().toLocaleString('pt-BR')));
      });
      var swapCsv = swapBox.querySelector('#swapCsv');
      if (swapCsv) swapCsv.addEventListener('click', function () {
        downloadText(baseName + '-lista-troca.csv',
          P.exportSwapCsv(state.swapList), 'text/csv;charset=utf-8');
      });
      var swapCopy = swapBox.querySelector('#swapCopy');
      if (swapCopy) swapCopy.addEventListener('click', function () {
        copyText(P.exportSwapTxt(state.fileName, state.swapList,
          new Date().toLocaleString('pt-BR')), 'Lista de troca/compra');
      });
      var swapClear = swapBox.querySelector('#swapClear');
      if (swapClear) swapClear.addEventListener('click', function () {
        state.swapList = []; saveSwapList(); renderList(); renderDetails();
        toast('Lista de troca/compra limpa.', true);
      });
      state.swapList.forEach(function (e) {
        var li = document.createElement('li');
        li.className = 'bench-meas';
        li.innerHTML = '<span class="bench-main"><strong>' + esc(e.label) +
          '</strong> · ' + esc(e.spec || e.kindLabel) +
          '<br><span class="meta">' +
          esc(e.side === 'bottom' ? 'lado de baixo' : 'lado de cima') +
          (e.packageLabel ? ' · ' + esc(e.packageLabel) : '') +
          '</span></span>' +
          '<button type="button" class="note-del" title="Tirar da lista">×</button>';
        li.title = 'Clique p/ localizar ' + e.label + ' na placa';
        li.addEventListener('click', function () {
          var idx = -1;
          state.board.parts.forEach(function (pt, i) {
            if (pt.name === e.label) idx = i;
          });
          if (idx >= 0) selectPart(idx, true, true);
        });
        li.querySelector('.note-del').addEventListener('click', function (ev) {
          ev.stopPropagation();
          state.swapList = P.toggleSwap(state.swapList, e).list;
          saveSwapList(); renderList(); renderDetails();
        });
        ul.appendChild(li);
      });
    }

    // --- caminho entre redes ---
    var pathHead = document.createElement('li');
    pathHead.className = 'bench-title';
    pathHead.textContent = '🧭 Caminho entre redes (seguir o sinal)';
    ul.appendChild(pathHead);
    var pathBox = document.createElement('li');
    pathBox.className = 'power-head';
    var from = state.benchFrom, to = focusNet;
    var pathHtml = '<p class="power-hint">' +
      (from ? 'Origem: <strong>' + esc(from) + '</strong>. ' : 'Sem origem marcada. ') +
      (to ? 'Destino atual: <strong>' + esc(to) + '</strong>.' : 'Selecione a rede de destino.') +
      ' O caminho passa por componentes (não é continuidade direta).</p>' +
      '<div class="bench-chips"><button type="button" class="bench-chip" id="benchMarkFrom"' +
      (to ? '' : ' disabled') + '>Marcar ' + esc(to || 'rede') + ' como origem</button>' +
      (from ? '<button type="button" class="bench-chip" id="benchClearFrom">Limpar origem</button>' : '') +
      '</div>';
    if (from && to && from !== to) {
      var steps = B.netPath(state.board, from, to);
      if (!steps) pathHtml += '<p class="power-hint">Sem caminho em até 6 componentes entre ' +
        esc(from) + ' e ' + esc(to) + '.</p>';
      else pathHtml += '<div class="bench-path">' + steps.map(function (st, k) {
        var via = st.via != null && state.board.parts[st.via]
          ? ' <span class="meta">via ' + esc(state.board.parts[st.via].name) + '</span> → ' : '';
        return (k ? via : '') + '<button type="button" class="bench-chip" data-path-net="' +
          esc(st.net) + '">' + esc(st.net) + '</button>';
      }).join('') + '</div>';
    }
    pathBox.innerHTML = pathHtml;
    ul.appendChild(pathBox);
    var mark = pathBox.querySelector('#benchMarkFrom');
    if (mark) mark.addEventListener('click', function () { state.benchFrom = to; renderList(); });
    var clear = pathBox.querySelector('#benchClearFrom');
    if (clear) clear.addEventListener('click', function () { state.benchFrom = ''; renderList(); });
    pathBox.querySelectorAll('[data-path-net]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.benchNet = btn.getAttribute('data-path-net');
        selectNet(state.benchNet, true); setTab('bench');
      });
    });
  }


  /* ---------- comparação de placas (v23) ---------- */
  function openCompareFile(file) {
    if (!file) return;
    file.arrayBuffer().then(function (buf) {
      return window.BoardParser.parseBoardAsync(new Uint8Array(buf), file.name, {
        fzKey: storedKey('fzKey'), caeKey: storedKey('caeKey')
      });
    }).then(function (board) {
      state.compareBoard = board; state.compareName = file.name;
      state.compareDiff = window.BoardCompare.compareBoards(
        state.board, board, state.fileName, file.name);
      setTab('compare');
      toast('Comparação pronta: ' + state.compareDiff.summary.totalDiffs +
        ' diferenças entre “' + state.fileName + '” e “' + file.name + '”.', true);
    }).catch(function (e) {
      toast('Não consegui abrir a outra placa “' + file.name + '”: ' + e.message);
    });
  }
  function renderCompareList(ul, q) {
    ul.innerHTML = '';
    var C = window.BoardCompare;
    var head = document.createElement('li');
    head.className = 'cmp-head';
    if (!C) { head.textContent = 'Módulo de comparação não carregou.'; ul.appendChild(head); return; }
    var diff = state.compareDiff;
    var html = '<strong>Comparar com outra placa</strong>' +
      '<div class="cmp-summary">Abra a placa <b>doadora</b> ou de <b>outra revisão</b> ' +
      'e veja o que muda em componentes, redes e pinos — antes de transplantar ' +
      'peça ou confiar num boardview vizinho.</div>';
    if (diff) {
      var sm = diff.summary;
      html += '<div class="cmp-summary"><b>A (aberta):</b> ' + esc(diff.nameA) +
        ' · ' + sm.partsA + ' comp. / ' + sm.netsA + ' redes<br>' +
        '<b>B (outra):</b> ' + esc(diff.nameB) + ' · ' + sm.partsB +
        ' comp. / ' + sm.netsB + ' redes<br>' +
        'Em comum: ' + sm.commonParts + ' componentes (' + sm.identicalParts +
        ' idênticos), ' + sm.commonNets + ' redes · <b>' + sm.totalDiffs +
        ' diferenças</b></div>';
    }
    html += '<div class="cmp-actions">' +
      '<label class="btn primary" for="compareInput">' +
      (diff ? 'Trocar a outra placa…' : 'Abrir a outra placa…') + '</label>';
    if (diff) {
      html += '<button type="button" class="btn" id="cmpCsv">⬇ CSV</button>' +
        '<button type="button" class="btn" id="cmpTxt">⬇ TXT</button>' +
        '<button type="button" class="btn" id="cmpClear">Limpar</button></div>' +
        '<div class="bench-chips" style="margin-top:6px">' +
        [['all', 'Tudo'], ['parts', 'Componentes'], ['nets', 'Redes'], ['pins', 'Pinos']]
          .map(function (f) {
            return '<button type="button" class="bench-chip' +
              (state.compareFilter === f[0] ? ' active' : '') +
              '" data-cmp-filter="' + f[0] + '">' + f[1] + '</button>';
          }).join('') + '</div>';
    } else html += '</div>';
    head.innerHTML = html;
    ul.appendChild(head);
    head.querySelectorAll('[data-cmp-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.compareFilter = btn.getAttribute('data-cmp-filter'); renderList();
      });
    });
    var csvBtn = head.querySelector('#cmpCsv'), txtBtn = head.querySelector('#cmpTxt'),
        clearBtn = head.querySelector('#cmpClear');
    if (csvBtn) csvBtn.addEventListener('click', function () {
      downloadBlob('comparacao.csv', new Blob([C.toCSV(diff)],
        { type: 'text/csv;charset=utf-8' }));
    });
    if (txtBtn) txtBtn.addEventListener('click', function () {
      downloadText('comparacao.txt', C.toText(diff));
    });
    if (clearBtn) clearBtn.addEventListener('click', function () {
      state.compareBoard = null; state.compareName = ''; state.compareDiff = null;
      renderList();
    });
    if (!diff) return;
    var rows = [];
    if (state.compareFilter === 'all' || state.compareFilter === 'parts')
      diff.partDiffs.forEach(function (d) {
        rows.push({ cls: 'cmp-' + d.type, badge: d.type === 'onlyA' ? 'só em A'
          : d.type === 'onlyB' ? 'só em B' : 'alterado',
          label: d.name, meta: d.detail, act: function () {
            var i = state.board.parts.findIndex(function (p) {
              return p.name.toUpperCase() === d.name.toUpperCase(); });
            if (i >= 0) { selectPart(i, true); setTab('compare'); }
            else toast(d.name + ' não existe na placa aberta (só na outra).', true);
          } });
      });
    if (state.compareFilter === 'all' || state.compareFilter === 'nets')
      diff.netDiffs.forEach(function (d) {
        rows.push({ cls: 'cmp-' + d.type, badge: 'rede ' + (d.type === 'onlyA'
          ? 'só em A' : d.type === 'onlyB' ? 'só em B' : 'alterada'),
          label: d.name, meta: d.detail, act: function () {
            if (state.nets.some(function (n) { return n.name === d.name; })) {
              selectNet(d.name, true); setTab('compare');
            } else toast('Rede ' + d.name + ' não existe na placa aberta.', true);
          } });
      });
    if (state.compareFilter === 'all' || state.compareFilter === 'pins')
      diff.pinDiffs.forEach(function (d) {
        rows.push({ cls: 'cmp-changed', badge: 'pino',
          label: d.part + '.' + d.pin, meta: d.netA + ' → ' + d.netB,
          act: function () {
            var i = state.pinByLabel[d.part + '.' + d.pin];
            if (i != null) { selectPin(i, true); setTab('compare'); }
          } });
      });
    if (!rows.length) {
      var li = document.createElement('li');
      li.className = 'cmp-head';
      li.innerHTML = '✔ Nenhuma diferença neste filtro — placas iguais por ' +
        'nome/valor/lado/pinos/redes.';
      ul.appendChild(li); return;
    }
    rows.filter(function (r) {
      return !q || (r.label + ' ' + r.meta).toLowerCase().indexOf(q) !== -1;
    }).slice(0, 800).forEach(function (r) {
      var li = document.createElement('li');
      li.className = 'cmp-row ' + r.cls;
      li.innerHTML = '<span class="bench-main"><strong>' + esc(r.label) +
        '</strong><br><span class="meta">' + esc(r.meta) + '</span></span>' +
        '<span class="cmp-badge">' + esc(r.badge) + '</span>';
      li.addEventListener('click', r.act);
      ul.appendChild(li);
    });
  }

  /* ---------- auditoria do boardview (v24) ---------- */
  function auditOf() {
    if (!state.board || !window.BoardAudit) return null;
    if (!state.auditCache || state.auditCache.board !== state.board)
      state.auditCache = { board: state.board,
        result: window.BoardAudit.auditBoard(state.board) };
    return state.auditCache.result;
  }
  function renderAuditList(ul, q) {
    ul.innerHTML = '';
    var head = document.createElement('li');
    head.className = 'cmp-head';
    var a = auditOf();
    if (!a) { head.textContent = 'Módulo de auditoria não carregou.'; ul.appendChild(head); return; }
    var sm = a.summary;
    var verdict = sm.errors ? '⚠️ arquivo com problema sério — confira antes de confiar'
      : sm.warnings ? 'arquivo utilizável, com ressalvas abaixo'
      : '✔ arquivo consistente';
    head.innerHTML = '<strong>Auditoria do boardview</strong>' +
      '<div class="cmp-summary">Consistência do arquivo: <b>' + sm.score +
      '/100</b> — ' + verdict + '.<br>' + sm.parts + ' componentes (' +
      sm.topParts + ' topo · ' + sm.bottomParts + ' baixo) · ' + sm.pins +
      ' pinos · ' + sm.nets + ' redes · ' + sm.nails + ' test points<br>' +
      'Erros: <b>' + sm.errors + '</b> · Avisos: <b>' + sm.warnings +
      '</b> · Info: ' + sm.infos + '</div>' +
      '<div class="cmp-actions"><button type="button" class="btn" id="audTxt">⬇ TXT</button></div>' +
      '<div class="bench-chips" style="margin-top:6px">' +
      [['all', 'Tudo'], ['erro', 'Erros'], ['aviso', 'Avisos'], ['info', 'Info']]
        .map(function (f) {
          return '<button type="button" class="bench-chip' +
            (state.auditFilter === f[0] ? ' active' : '') +
            '" data-aud-filter="' + f[0] + '">' + f[1] + '</button>';
        }).join('') + '</div>';
    ul.appendChild(head);
    head.querySelectorAll('[data-aud-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.auditFilter = btn.getAttribute('data-aud-filter'); renderList();
      });
    });
    head.querySelector('#audTxt').addEventListener('click', function () {
      downloadText('auditoria.txt',
        window.BoardAudit.toText(state.board, state.fileName));
    });
    var rows = a.issues.filter(function (i) {
      return (state.auditFilter === 'all' || i.severity === state.auditFilter) &&
        (!q || (i.label + ' ' + i.detail).toLowerCase().indexOf(q) !== -1);
    });
    if (!rows.length) {
      var li = document.createElement('li');
      li.className = 'cmp-head';
      li.textContent = '✔ Nada neste filtro.';
      ul.appendChild(li); return;
    }
    rows.slice(0, 800).forEach(function (i) {
      var li = document.createElement('li');
      li.className = 'cmp-row aud-' + i.severity;
      li.innerHTML = '<span class="bench-main"><strong>' + esc(i.label) +
        '</strong><br><span class="meta">' + esc(i.detail) + '</span></span>' +
        '<span class="cmp-badge">' + i.severity + '</span>';
      li.addEventListener('click', function () {
        if (i.pin != null && state.board.pins[i.pin]) selectPin(i.pin, true);
        else if (i.part != null && state.board.parts[i.part]) selectPart(i.part, true);
        else if (i.net) selectNet(i.net, true);
        setTab('audit');
      });
      ul.appendChild(li);
    });
  }

  /* ---------- foto térmica / foto da placa (v25.24) ---------- */
  function exportThermalReport() {
    var T = window.BoardThermal;
    if (!T || !state.thermal.spots.length) {
      toast('Marque um ponto quente primeiro (botão Marcar ponto, clique na placa).');
      return;
    }
    var txt = T.report(state.board, state.thermal.spots, state.fileName,
      new Date().toLocaleString('pt-BR'), state.thermal.photoName);
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([txt],
      { type: 'text/plain;charset=utf-8' }));
    a.download = 'pontos-quentes-' +
      (state.fileName || 'placa').replace(/[^\w.-]+/g, '_') + '.txt';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    toast(state.thermal.spots.length + ' ponto(s) exportado(s).', true);
  }
  function renderThermalList(ul, q) {
    ul.innerHTML = '';
    var T = window.BoardThermal, t = state.thermal;
    var head = document.createElement('li');
    head.className = 'compat-head';
    if (!T) {
      head.innerHTML = '<p class="power-hint">Foto térmica indisponível ' +
        'nesta cópia do app.</p>';
      ul.appendChild(head);
      return;
    }
    if (!state.board) {
      head.innerHTML = '<strong>🌡️ Foto térmica / foto da placa</strong>' +
        '<p class="power-hint">Abra um boardview primeiro: a foto entra ' +
        '<strong>sobre a placa</strong> e cada ponto quente marcado ' +
        'mostra as peças e redes mais próximas.</p>';
      ul.appendChild(head);
      return;
    }
    var cfg = thermalCfg();
    function slider(id, label, min, max, step, val, fmt) {
      return '<label class="diag-field"><span>' + label + ' <b id="' +
        id + 'Val">' + fmt + '</b></span>' +
        '<input type="range" id="' + id + '" min="' + min + '" max="' +
        max + '" step="' + step + '" value="' + val + '"></label>';
    }
    head.innerHTML =
      '<strong>🌡️ Foto térmica / foto da placa sobreposta</strong>' +
      '<p class="power-hint">Injetou tensão e achou o ponto quente na ' +
      'câmera térmica? Abra a foto aqui: ela entra <strong>por cima do ' +
      'boardview</strong> — ajuste opacidade/escala/deslocamento até ' +
      'casar com a placa, ligue <strong>Marcar ponto</strong> e clique ' +
      'no ponto quente. O app lista as <strong>peças e redes mais ' +
      'próximas</strong> p/ medir primeiro. A foto vale só nesta sessão; ' +
      'os pontos ficam salvos nesta placa.</p>' +
      '<div class="compat-actions">' +
        '<label class="btn" for="thermalPhotoInput">📷 Abrir foto…' +
        '</label>' +
        '<input type="file" id="thermalPhotoInput" ' +
          'accept="image/*" hidden>' +
        (t.img
          ? '<button type="button" class="btn" id="thermalShowBtn">' +
              (cfg.show ? '🙈 Ocultar foto' : '👁 Mostrar foto') + '</button>' +
            '<button type="button" class="btn" id="thermalRemoveBtn">' +
              '✕ Tirar foto</button>'
          : '') +
      '</div>' +
      (t.img
        ? '<p class="power-hint">Foto: <strong>' + esc(t.photoName) +
          '</strong></p>' +
          '<div class="diag-form">' +
            slider('thOpacity', 'Opacidade', 5, 100, 1,
              Math.round(cfg.opacity * 100), Math.round(cfg.opacity * 100) + '%') +
            slider('thScale', 'Escala', 30, 300, 1,
              Math.round(cfg.scale * 100), Math.round(cfg.scale * 100) + '%') +
            slider('thDx', 'Deslocar ↔', -50, 50, 1,
              Math.round(cfg.dx * 100), Math.round(cfg.dx * 100) + '%') +
            slider('thDy', 'Deslocar ↕', -50, 50, 1,
              Math.round(cfg.dy * 100), Math.round(cfg.dy * 100) + '%') +
          '</div>' +
          '<div class="compat-actions">' +
            '<button type="button" class="btn" id="thRotBtn">⟳ Girar foto 90°' +
              (cfg.rot ? ' (' + cfg.rot + '°)' : '') + '</button>' +
            '<button type="button" class="btn" id="thFlipXBtn">' +
              (cfg.flipX ? '● ' : '') + '⇋ Espelhar ↔</button>' +
            '<button type="button" class="btn" id="thFlipYBtn">' +
              (cfg.flipY ? '● ' : '') + '⇵ Espelhar ↕</button>' +
            '<button type="button" class="btn" id="thResetBtn">' +
              '↩ Realinhar</button>' +
          '</div>'
        : '<p class="power-hint">Sem foto ainda — dá p/ marcar pontos ' +
          'direto na placa também.</p>') +
      '<div class="compat-actions">' +
        '<button type="button" class="btn" id="thMarkBtn">' +
          (t.marking ? '● Marcando: clique na placa (clique p/ parar)'
                     : '📍 Marcar ponto quente') + '</button>' +
        (t.spots.length
          ? '<button type="button" class="btn" id="thExportBtn">' +
              '⬇ Relatório (.txt)</button>' +
            '<button type="button" class="btn" id="thClearBtn">' +
              '🗑 Limpar pontos</button>'
          : '') +
      '</div>' +
      (t.spots.length
        ? '<p class="power-hint"><strong>' + t.spots.length +
          ' ponto(s) marcado(s)</strong> — clique numa peça/rede p/ ' +
          'selecionar na placa.</p>'
        : '');
    ul.appendChild(head);

    var photoInput = head.querySelector('#thermalPhotoInput');
    photoInput.addEventListener('change', function () {
      var file = photoInput.files && photoInput.files[0];
      if (!file) return;
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        t.img = img; t.photoName = file.name;
        if (!cfg.show) { cfg.show = true; saveThermal(); }
        draw(); renderList();
        toast('Foto sobreposta: ajuste a opacidade/escala até casar ' +
          'com a placa e marque o ponto quente.', true);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        toast('Não consegui abrir essa imagem. Tente JPG/PNG da câmera ' +
          'térmica ou do celular.');
      };
      img.src = url;
    });
    function bindSlider(id, apply, fmt) {
      var el = head.querySelector('#' + id);
      if (!el) return;
      el.addEventListener('input', function () {
        apply(parseFloat(el.value));
        var val = head.querySelector('#' + id + 'Val');
        if (val) val.textContent = fmt(parseFloat(el.value));
        saveThermal(); draw();
      });
    }
    bindSlider('thOpacity', function (v) { cfg.opacity = v / 100; },
      function (v) { return Math.round(v) + '%'; });
    bindSlider('thScale', function (v) { cfg.scale = v / 100; },
      function (v) { return Math.round(v) + '%'; });
    bindSlider('thDx', function (v) { cfg.dx = v / 100; },
      function (v) { return Math.round(v) + '%'; });
    bindSlider('thDy', function (v) { cfg.dy = -v / 100; },
      function (v) { return Math.round(v) + '%'; });
    function bindBtn(id, fn) {
      var el = head.querySelector('#' + id);
      if (el) el.addEventListener('click', fn);
    }
    bindBtn('thermalShowBtn', function () {
      cfg.show = !cfg.show; saveThermal(); draw(); renderList();
    });
    bindBtn('thermalRemoveBtn', function () {
      t.img = null; t.photoName = ''; draw(); renderList();
    });
    bindBtn('thRotBtn', function () {
      cfg.rot = (cfg.rot + 90) % 360; saveThermal(); draw(); renderList();
    });
    bindBtn('thFlipXBtn', function () {
      cfg.flipX = !cfg.flipX; saveThermal(); draw(); renderList();
    });
    bindBtn('thFlipYBtn', function () {
      cfg.flipY = !cfg.flipY; saveThermal(); draw(); renderList();
    });
    bindBtn('thResetBtn', function () {
      state.thermal.cfg = T.sanitizeSettings(null);
      saveThermal(); draw(); renderList();
    });
    bindBtn('thMarkBtn', function () {
      t.marking = !t.marking;
      renderList(); draw();
      if (t.marking)
        toast('Modo marcar: clique no ponto quente na placa. ' +
          'Esc ou o botão de novo p/ parar.', true);
    });
    bindBtn('thExportBtn', exportThermalReport);
    bindBtn('thClearBtn', function () {
      t.spots = []; saveThermal(); draw(); renderList();
      toast('Pontos apagados desta placa.', true);
    });

    t.spots.forEach(function (spot, i) {
      var near = T.nearest(state.board, spot.x, spot.y, spot.side, 6);
      var li = document.createElement('li');
      li.className = 'compat-head';
      li.innerHTML =
        '<strong>📍 Ponto ' + (i + 1) + '</strong> <span class="meta">' +
          (spot.side === 'bottom' ? 'baixo' : 'topo') + ' · X ' +
          T.fmtDist(spot.x) + ' · Y ' + T.fmtDist(spot.y) + '</span>' +
        '<div class="diag-form">' +
          '<label class="diag-field"><span>Temperatura</span>' +
            '<input type="text" class="th-temp" value="' +
            esc(spot.temp) + '" placeholder="ex.: 87°C"></label>' +
          '<label class="diag-field"><span>Nota</span>' +
            '<input type="text" class="th-note" value="' +
            esc(spot.note) + '" placeholder="ex.: esquenta ao injetar 1V">' +
            '</label>' +
        '</div>' +
        (near.parts.length
          ? '<p class="power-hint">Peças próximas: ' +
            near.parts.map(function (p) {
              return '<button type="button" class="bench-chip th-part" ' +
                'data-part="' + p.index + '" title="' +
                (p.inside ? 'ponto dentro da peça'
                          : T.fmtDist(p.dist) + ' da borda') + '">' +
                esc(p.name) + (p.value ? ' ' + esc(p.value) : '') +
                '</button>';
            }).join(' ') + '</p>'
          : '') +
        (near.nets.length
          ? '<p class="power-hint">Redes próximas: ' +
            near.nets.map(function (n) {
              return '<button type="button" class="bench-chip th-net" ' +
                'data-net="' + esc(n.name) + '" title="pino ' +
                esc(n.pinLabel) + ' · ' + T.fmtDist(n.dist) + '">' +
                esc(n.name) + '</button>';
            }).join(' ') + '</p>'
          : '') +
        '<div class="compat-actions">' +
          '<button type="button" class="btn th-goto">◎ Ir ao ponto</button>' +
          '<button type="button" class="btn th-del">✕ Apagar ponto</button>' +
        '</div>';
      li.querySelector('.th-temp').addEventListener('input', function (e) {
        t.spots = T.updateSpot(t.spots, spot.id, { temp: e.target.value });
        saveThermal(); draw();
      });
      li.querySelector('.th-note').addEventListener('input', function (e) {
        t.spots = T.updateSpot(t.spots, spot.id, { note: e.target.value });
        saveThermal();
      });
      li.querySelectorAll('.th-part').forEach(function (btn) {
        btn.addEventListener('click', function () {
          selectPart(parseInt(btn.getAttribute('data-part'), 10), true);
        });
      });
      li.querySelectorAll('.th-net').forEach(function (btn) {
        btn.addEventListener('click', function () {
          selectNet(btn.getAttribute('data-net'), true);
        });
      });
      li.querySelector('.th-goto').addEventListener('click', function () {
        if (spot.side !== state.side) flipSide();
        centerOn(spot); draw();
      });
      li.querySelector('.th-del').addEventListener('click', function () {
        t.spots = T.removeSpot(t.spots, spot.id);
        saveThermal(); draw(); renderList();
      });
      ul.appendChild(li);
    });
  }

  /* ---------- oficina: estoque/doadoras + histórico de trocas (v25.25) ---------- */
  function saveWorkshopStock() {
    try { localStorage.setItem('boardviewerplus.workshop.stock',
      JSON.stringify(state.workshop.stock)); } catch (e) {}
  }
  function saveWorkshopHistory() {
    if (!state.workshop.key) return;
    try { localStorage.setItem(state.workshop.key,
      JSON.stringify(state.workshop.history)); } catch (e) {}
  }
  function loadWorkshopStock() {
    try {
      state.workshop.stock = window.BoardWorkshop
        ? window.BoardWorkshop.sanitizeStock(
            localStorage.getItem('boardviewerplus.workshop.stock')) : [];
    } catch (e) { state.workshop.stock = []; }
  }
  /* Marca ✓/⏳/⚠ nas peças já trocadas nesta placa (histórico). */
  function drawWorkshopMarks() {
    var W = window.BoardWorkshop;
    if (!W || !state.board || !state.workshop.history.length) return;
    var byName = {};
    state.board.parts.forEach(function (p, i) { byName[p.name] = i; });
    W.swappedParts(state.workshop.history).forEach(function (m) {
      var idx = byName[m.part];
      if (idx == null) return;
      var part = state.board.parts[idx];
      if (!visibleSide(part.side)) return;
      var c = null;
      if (part.p1 && part.p2) c = { x: (part.p1.x + part.p2.x) / 2, y: (part.p1.y + part.p2.y) / 2 };
      else if (part._bbox) c = { x: (part._bbox.x1 + part._bbox.x2) / 2, y: (part._bbox.y1 + part._bbox.y2) / 2 };
      if (!c) return;
      var s = toScreen(c);
      var color = m.result === 'resolveu' ? '#2ecc71'
        : m.result === 'piorou' ? '#ff5252'
        : m.result === 'pendente' ? '#ffb300' : '#9e9e9e';
      ctx.save();
      ctx.beginPath(); ctx.arc(s.x + 11, s.y - 11, 8, 0, 7);
      ctx.fillStyle = color; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#101010'; ctx.font = '700 10px system-ui';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(m.result === 'resolveu' ? '✓' : m.result === 'piorou' ? '!' : '↻',
        s.x + 11, s.y - 10.5);
      ctx.restore();
    });
  }
  function renderWorkshopList(ul, q) {
    ul.innerHTML = '';
    var W = window.BoardWorkshop, ws = state.workshop;
    var head = document.createElement('li');
    head.className = 'compat-head';
    if (!W) {
      head.innerHTML = '<p class="power-hint">Oficina indisponível nesta cópia do app.</p>';
      ul.appendChild(head); return;
    }
    var ss = W.stockSummary(ws.stock), hs = W.historySummary(ws.history);
    var selPart = state.board && state.selPart >= 0 ? state.board.parts[state.selPart] : null;
    var matches = selPart ? W.matchForPart(selPart, partPins(state.selPart).length, ws.stock) : [];
    var plan = W.shoppingPlan(state.swapList || [], ws.stock);
    head.innerHTML =
      '<strong>🗄️ Oficina — estoque, doadoras e trocas</strong>' +
      '<p class="power-hint">Cadastre suas <strong>peças e placas doadoras</strong> ' +
      '(onde estão guardadas) e o app acha <strong>substituto p/ peça selecionada</strong>, ' +
      'cruza a lista de troca p/ <strong>comprar só o que falta</strong> e guarda o ' +
      '<strong>histórico de trocas desta placa</strong> (marca ✓ na placa). ' +
      'Estoque vale p/ todas as placas; histórico é desta placa.</p>' +
      '<p class="power-hint"><strong>' + ss.pieces + ' peça(s) · ' + ss.units +
      ' un. · ' + ss.donors + ' doadora(s)</strong>' +
      (ss.zero.length ? ' · ⚠️ ' + ss.zero.length + ' zerado(s)' : '') +
      (state.board ? ' · histórico: ' + hs.total + ' registro(s), ' +
        hs.swappedCount + ' trocada(s), custo ' + W.money(hs.cost) +
        (hs.pending ? ', ⏳ ' + hs.pending + ' pendente(s)' : '') : '') + '</p>' +
      (selPart
        ? '<p class="power-hint">Selecionada: <strong>' + esc(selPart.name) +
          (selPart.value ? ' · ' + esc(selPart.value) : '') + '</strong> — ' +
          (matches.length
            ? 'substituto(s) no estoque/doadora: ' + matches.map(function (m) {
                return '<b>' + esc(m.item.code || m.item.value) + '</b> (' +
                  esc(m.reasons.join(', ')) + ' ×' + m.item.qty +
                  (m.item.place ? ' @ ' + esc(m.item.place) : '') + ')';
              }).join(' · ')
            : 'nenhum substituto cadastrado com valor/pacote igual.') + '</p>'
        : '<p class="power-hint">Selecione uma peça na placa p/ ver substituto no estoque.</p>') +
      ((state.swapList || []).length
        ? '<p class="power-hint">🛒 Lista de troca × estoque: <strong>' +
          plan.have.length + ' já tem</strong> · <strong>' + plan.buy.length +
          ' falta comprar</strong>' +
          (plan.buy.length ? ' (' + plan.buy.map(function (b) {
              return esc(b.label); }).join(', ') + ')' : '') + '</p>'
        : '') +
      '<div class="diag-form">' +
        '<label class="diag-field"><span>Tipo</span><select id="wsKind">' +
          '<option value="peca">Peça solta</option><option value="doadora">Placa doadora</option></select></label>' +
        '<label class="diag-field"><span>Código/referência</span>' +
          '<input type="text" id="wsCode" placeholder="ex.: RT8223, AO4407, LA-9981P"></label>' +
        '<label class="diag-field"><span>Valor/descrição</span>' +
          '<input type="text" id="wsValue" placeholder="ex.: 10u 25V, MOSFET 30V"></label>' +
        '<label class="diag-field"><span>Pacote</span>' +
          '<input type="text" id="wsPkg" placeholder="0603, SO-8, QFN-32"></label>' +
        '<label class="diag-field"><span>Qtd</span>' +
          '<input type="number" id="wsQty" value="1" min="0"></label>' +
        '<label class="diag-field"><span>Onde está</span>' +
          '<input type="text" id="wsPlace" placeholder="gaveta A1, caixa doadoras"></label>' +
      '</div>' +
      '<div class="compat-actions">' +
        '<button type="button" class="btn" id="wsAdd">＋ Cadastrar no estoque</button>' +
        (selPart ? '<button type="button" class="btn" id="wsAddSel">＋ Cadastrar selecionada (' +
          esc(selPart.name) + ')</button>' : '') +
        '<button type="button" class="btn" id="wsExport">⬇ Relatório (.txt)</button>' +
        '<button type="button" class="btn" id="wsCsv">⬇ Estoque (.csv)</button>' +
      '</div>' +
      '<details><summary>Importar estoque colando linhas</summary>' +
        '<p class="power-hint">Uma por linha: <code>código;valor;pacote;qtd;onde</code></p>' +
        '<textarea id="wsImport" rows="4" style="width:100%" ' +
          'placeholder="AO4407;MOSFET 30V;SO-8;5;gaveta FET"></textarea>' +
        '<div class="compat-actions"><button type="button" class="btn" id="wsImportBtn">Importar</button></div>' +
      '</details>';
    ul.appendChild(head);

    function val(id) { var e = head.querySelector('#' + id); return e ? e.value : ''; }
    head.querySelector('#wsAdd').addEventListener('click', function () {
      var r = W.addStock(ws.stock, { kind: val('wsKind'), code: val('wsCode'),
        value: val('wsValue'), pkg: val('wsPkg'), qty: val('wsQty'), place: val('wsPlace') });
      if (!r.item) { toast('Preencha código ou valor p/ cadastrar.'); return; }
      ws.stock = r.stock; saveWorkshopStock(); renderList();
      toast(r.merged ? 'Quantidade somada no item que já existia.' : 'Cadastrado no estoque.', true);
    });
    var addSel = head.querySelector('#wsAddSel');
    if (addSel) addSel.addEventListener('click', function () {
      var r = W.addStock(ws.stock, { kind: 'peca', code: selPart.value || selPart.name,
        value: selPart.value || '', pkg: selPart.pkg || '', qty: 1, place: '' });
      ws.stock = r.stock; saveWorkshopStock(); renderList();
      toast('Selecionada cadastrada — edite qtd/onde na lista abaixo.', true);
    });
    head.querySelector('#wsExport').addEventListener('click', function () {
      downloadText('oficina-' + (state.fileName || 'estoque').replace(/[^\w.-]+/g, '_') + '.txt',
        W.report(state.fileName, ws.stock, ws.history,
          new Date().toLocaleString('pt-BR')), 'text/plain;charset=utf-8');
    });
    head.querySelector('#wsCsv').addEventListener('click', function () {
      downloadText('estoque-boardviewerplus.csv', W.stockCsv(ws.stock),
        'text/csv;charset=utf-8');
    });
    head.querySelector('#wsImportBtn').addEventListener('click', function () {
      var items = W.parseStockText(val('wsImport'));
      if (!items.length) { toast('Nenhuma linha válida p/ importar.'); return; }
      items.forEach(function (it) { ws.stock = W.addStock(ws.stock, it).stock; });
      saveWorkshopStock(); renderList();
      toast(items.length + ' item(ns) importado(s).', true);
    });

    // lista do estoque (filtrada pela busca da janela)
    W.searchStock(ws.stock, q).forEach(function (s) {
      var li = document.createElement('li');
      li.className = 'compat-head';
      li.innerHTML = '<strong>' + (s.kind === 'doadora' ? '🪛 ' : '🔩 ') +
        esc(s.code || s.value) + '</strong> <span class="meta">' +
        esc([s.value !== s.code ? s.value : '', s.pkg,
             s.place ? '@ ' + s.place : ''].filter(Boolean).join(' · ')) +
        '</span> <b>×' + s.qty + '</b>' +
        (s.qty <= 0 ? ' <span class="meta">⚠️ zerado</span>' : '') +
        '<div class="compat-actions">' +
          '<button type="button" class="btn ws-minus">−1</button>' +
          '<button type="button" class="btn ws-plus">＋1</button>' +
          '<button type="button" class="btn ws-del">✕ Apagar</button></div>';
      li.querySelector('.ws-minus').addEventListener('click', function () {
        ws.stock = W.adjustQty(ws.stock, s.id, -1); saveWorkshopStock(); renderList();
      });
      li.querySelector('.ws-plus').addEventListener('click', function () {
        ws.stock = W.adjustQty(ws.stock, s.id, 1); saveWorkshopStock(); renderList();
      });
      li.querySelector('.ws-del').addEventListener('click', function () {
        ws.stock = W.removeStock(ws.stock, s.id); saveWorkshopStock(); renderList();
      });
      ul.appendChild(li);
    });

    if (!state.board) return;
    // registrar troca/histórico
    var form = document.createElement('li');
    form.className = 'compat-head';
    form.innerHTML = '<strong>🔧 Registrar nesta placa</strong>' +
      '<div class="diag-form">' +
        '<label class="diag-field"><span>Peça</span>' +
          '<input type="text" id="wsPart" value="' + esc(selPart ? selPart.name : '') +
          '" placeholder="PQ12, PU1, U6 (BIOS)"></label>' +
        '<label class="diag-field"><span>Ação</span><select id="wsAction">' +
          W.ACTIONS.map(function (a) { return '<option value="' + a + '">' +
            W.ACTION_LABEL[a] + '</option>'; }).join('') + '</select></label>' +
        '<label class="diag-field"><span>Origem</span><select id="wsSource">' +
          W.SOURCES.map(function (a) { return '<option value="' + a + '">' + a + '</option>'; }).join('') +
          '</select></label>' +
        '<label class="diag-field"><span>Doadora/onde</span>' +
          '<input type="text" id="wsDonor" placeholder="LA-9981P, gaveta A1"></label>' +
        '<label class="diag-field"><span>Custo (R$)</span>' +
          '<input type="text" id="wsCost" placeholder="0,00"></label>' +
        '<label class="diag-field"><span>Resultado</span><select id="wsResult">' +
          W.RESULTS.map(function (a) { return '<option value="' + a + '">' +
            W.RESULT_LABEL[a] + '</option>'; }).join('') + '</select></label>' +
        '<label class="diag-field"><span>Nota</span>' +
          '<input type="text" id="wsNote" placeholder="ex.: estava em curto D-S"></label>' +
      '</div>' +
      '<div class="compat-actions"><button type="button" class="btn" id="wsHistAdd">' +
      '＋ Registrar no histórico</button></div>';
    ul.appendChild(form);
    form.querySelector('#wsHistAdd').addEventListener('click', function () {
      function fv(id) { return form.querySelector('#' + id).value; }
      var r = W.addHistory(ws.history, { part: fv('wsPart'), action: fv('wsAction'),
        source: fv('wsSource'), donor: fv('wsDonor'), cost: fv('wsCost'),
        result: fv('wsResult'), note: fv('wsNote') },
        new Date().toLocaleDateString('pt-BR'));
      if (!r.entry) { toast('Informe a peça (ex.: PQ12).'); return; }
      ws.history = r.history; saveWorkshopHistory(); draw(); renderList();
      toast(r.entry.part + ' registrado no histórico desta placa.', true);
    });

    ws.history.forEach(function (h) {
      var li = document.createElement('li');
      li.className = 'compat-head';
      li.innerHTML = '<strong>' + esc(h.part) + '</strong> <span class="meta">' +
        esc(h.date) + ' · ' + esc(W.ACTION_LABEL[h.action]) + ' · ' + esc(h.source) +
        (h.donor ? ' (' + esc(h.donor) + ')' : '') +
        (h.cost ? ' · ' + W.money(h.cost) : '') + '</span><br>' +
        '<span class="meta">' + esc(W.RESULT_LABEL[h.result]) +
        (h.note ? ' — ' + esc(h.note) : '') + '</span>' +
        '<div class="compat-actions">' +
          '<button type="button" class="btn ws-goto">◎ Ver na placa</button>' +
          W.RESULTS.filter(function (r) { return r !== h.result; }).map(function (r) {
            return '<button type="button" class="btn ws-res" data-r="' + r + '">' +
              esc(W.RESULT_LABEL[r]) + '</button>';
          }).join('') +
          '<button type="button" class="btn ws-hdel">✕</button></div>';
      li.querySelector('.ws-goto').addEventListener('click', function () {
        for (var i = 0; i < state.board.parts.length; i++)
          if (state.board.parts[i].name === h.part) { selectPart(i, true); return; }
        toast('Não achei ' + h.part + ' nesta placa.');
      });
      li.querySelectorAll('.ws-res').forEach(function (btn) {
        btn.addEventListener('click', function () {
          ws.history = W.updateHistory(ws.history, h.id,
            { result: btn.getAttribute('data-r') });
          saveWorkshopHistory(); draw(); renderList();
        });
      });
      li.querySelector('.ws-hdel').addEventListener('click', function () {
        ws.history = W.removeHistory(ws.history, h.id);
        saveWorkshopHistory(); draw(); renderList();
      });
      ul.appendChild(li);
    });
  }

  /* ---------- BIOS / firmware SPI (v25.26) ---------- */
  function saveFirmwareChecks() {
    if (!state.firmware.key) return;
    try { localStorage.setItem(state.firmware.key,
      JSON.stringify(state.firmware.checks)); } catch (e) {}
  }
  function renderFirmwareList(ul, q) {
    ul.innerHTML = '';
    var F = window.BoardFirmware, fw = state.firmware;
    var head = document.createElement('li');
    head.className = 'compat-head';
    if (!F) {
      head.innerHTML = '<p class="power-hint">BIOS/firmware indisponível nesta cópia do app.</p>';
      ul.appendChild(head); return;
    }
    var chips = state.board ? F.findChips(state.board) : [];
    var manual = fw.code ? F.decodeChip(fw.code) : null;
    var prog = F.checklistProgress(fw.checks);
    // chip de referência p/ cruzar com o dump: código digitado ou o
    // chip principal achado na placa
    var refChip = manual || (chips.length && chips[0].chip) || null;
    var cmp = fw.dump && refChip ? F.compareDumpChip(fw.dump, refChip) : null;
    head.innerHTML =
      '<strong>💾 BIOS / firmware SPI</strong>' +
      '<p class="power-hint">Acha o <strong>chip de BIOS nesta placa</strong>, ' +
      'decodifica o <strong>código impresso no corpo</strong> (capacidade e ' +
      '<strong>3,3 V × 1,8 V</strong>), analisa o <strong>dump .bin</strong> ' +
      'aqui mesmo (nada é enviado) e segura o <strong>checklist antes de ' +
      'regravar</strong>. Tensão/papel são inferência: meça o VCC no pino 8.</p>' +
      '<div class="diag-form">' +
        '<label class="diag-field"><span>Código do chip</span>' +
          '<input type="text" id="fwCode" value="' + esc(fw.code) + '" ' +
          'placeholder="ex.: W25Q64FV, GD25LQ32, MX25U6435F"></label>' +
      '</div>' +
      '<div class="compat-actions">' +
        '<button type="button" class="btn" id="fwDecode">Decodificar código</button>' +
        '<button type="button" class="btn" id="fwExport">⬇ Relatório (.txt)</button>' +
      '</div>' +
      (fw.code
        ? (manual
          ? '<p class="power-hint"><strong>' + esc(manual.code) + '</strong> · ' +
            esc(manual.maker) + ' · <strong>' + manual.mbit + ' Mbit = ' +
            esc(manual.mb) + '</strong> · ' + esc(manual.voltsLabel) + ' · ' +
            esc(manual.role) + '</p>' +
            manual.warnings.map(function (w) {
              return '<p class="power-hint">⚠️ ' + esc(w) + '</p>'; }).join('')
          : '<p class="power-hint">⚠️ Não reconheci esse código como flash SPI ' +
            'comum — confira a leitura do corpo (letra × número) e o datasheet.</p>')
        : '') +
      '<div class="diag-form">' +
        '<label class="diag-field"><span>Dump p/ analisar (.bin/.rom)</span>' +
          '<input type="file" id="fwDump" accept=".bin,.rom,.fd,.cap,.fw,.hex"></label>' +
      '</div>' +
      (fw.dump
        ? '<p class="power-hint"><strong>' + esc(fw.dumpName) + '</strong> · ' +
          fw.dump.bytes.toLocaleString('pt-BR') + ' bytes (' + esc(fw.dump.mb) + ')' +
          (fw.dump.mbit ? ' = chip de ' + fw.dump.mbit + ' Mbit' : '') +
          '<br>Veredito: <strong>' + esc(fw.dump.verdict) + '</strong>' +
          '<br>FF ' + fw.dump.ffPct + '% · 00 ' + fw.dump.zeroPct +
          '% · entropia ' + fw.dump.entropy +
          ' · descritor Intel: ' + (fw.dump.intelDescriptor ? 'sim' : 'não') +
          ' · volumes UEFI: ' + fw.dump.uefiVolumes +
          (fw.dump.markers.length ? ' · ' + esc(fw.dump.markers.join(', ')) : '') +
          '<br><code>' + esc(fw.dump.headHex) + '</code></p>' +
          fw.dump.warnings.map(function (w) {
            return '<p class="power-hint">⚠️ ' + esc(w) + '</p>'; }).join('') +
          (cmp ? '<p class="power-hint">' + (cmp.ok ? '✅ ' : '⛔ ') +
            esc(cmp.label) + '</p>' : '')
        : '<p class="power-hint">Abra o backup lido do chip p/ conferir tamanho, ' +
          'assinatura e se não está apagado/corrompido antes de gravar.</p>') +
      '<p class="power-hint"><strong>Checklist antes de regravar: ' +
        prog.done + '/' + prog.total + '</strong>' +
        (prog.ready ? ' ✅ completo' : ' — não grave com item faltando') + '</p>' +
      F.CHECKLIST.map(function (c) {
        return '<label class="check" style="display:block">' +
          '<input type="checkbox" class="fw-check" data-id="' + c.id + '"' +
          (fw.checks[c.id] ? ' checked' : '') + '> ' + esc(c.label) + '</label>';
      }).join('') +
      '<details><summary>Pinagem SPI de 8 pinos (SOIC-8/WSON-8)</summary>' +
        F.pinout8().map(function (p) {
          return '<p class="power-hint"><strong>' + p.pin + ' · ' + esc(p.name) +
            '</strong> — ' + esc(p.desc) + '</p>';
        }).join('') +
      '</details>';
    ul.appendChild(head);

    head.querySelector('#fwDecode').addEventListener('click', function () {
      fw.code = head.querySelector('#fwCode').value.trim();
      renderList();
    });
    head.querySelector('#fwCode').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { fw.code = e.target.value.trim(); renderList(); }
    });
    head.querySelector('#fwExport').addEventListener('click', function () {
      downloadText('bios-' + (state.fileName || 'firmware').replace(/[^\w.-]+/g, '_') + '.txt',
        F.report(state.fileName, chips, manual, fw.dump, fw.dumpName,
          fw.checks, new Date().toLocaleString('pt-BR')),
        'text/plain;charset=utf-8');
    });
    head.querySelector('#fwDump').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      file.arrayBuffer().then(function (buf) {
        fw.dump = F.analyzeDump(new Uint8Array(buf));
        fw.dumpName = file.name;
        renderList();
        toast(fw.dump ? 'Dump analisado: ' + fw.dump.verdict + '.'
          : 'Arquivo vazio — nada p/ analisar.', !!fw.dump);
      }).catch(function () { toast('Não consegui ler esse arquivo.'); });
    });
    head.querySelectorAll('.fw-check').forEach(function (box) {
      box.addEventListener('change', function () {
        fw.checks[box.getAttribute('data-id')] = box.checked;
        fw.checks = F.sanitizeChecks(fw.checks);
        saveFirmwareChecks(); renderList();
      });
    });

    if (!state.board) {
      var li0 = document.createElement('li');
      li0.className = 'compat-head';
      li0.innerHTML = '<p class="power-hint">Abra uma placa p/ eu apontar ' +
        'qual peça é o chip de BIOS (código + redes SPI).</p>';
      ul.appendChild(li0);
      return;
    }
    if (!chips.length) {
      var li1 = document.createElement('li');
      li1.className = 'compat-head';
      li1.innerHTML = '<p class="power-hint">Não identifiquei chip de firmware ' +
        'nesta placa pelo código/redes SPI do arquivo. Procure um CI de 8 pinos ' +
        'perto do PCH/EC e decodifique o código do corpo acima.</p>';
      ul.appendChild(li1);
      return;
    }
    chips.forEach(function (c) {
      var li = document.createElement('li');
      li.className = 'compat-head';
      li.innerHTML = '<strong>💾 ' + esc(c.name) + '</strong> ' +
        '<span class="meta">' + esc(c.value) + ' · ' + c.pinCount + ' pinos · ' +
        esc(c.side) + ' · confiança ' + esc(c.confidence) + '</span>' +
        (c.chip ? '<br><span class="meta">' + esc(c.chip.maker) + ' · ' +
          c.chip.mbit + ' Mbit = ' + esc(c.chip.mb) + ' · ' +
          esc(c.chip.voltsLabel) + ' · ' + esc(c.chip.role) + '</span>' : '') +
        c.reasons.map(function (r) {
          return '<br><span class="meta">• ' + esc(r) + '</span>'; }).join('') +
        '<div class="compat-actions">' +
          '<button type="button" class="btn fw-goto">◎ Ver na placa</button>' +
          (c.chip ? '<button type="button" class="btn fw-use">Usar código ' +
            esc(c.chip.code) + '</button>' : '') +
        '</div>';
      li.querySelector('.fw-goto').addEventListener('click', function () {
        selectPart(c.index, true);
      });
      var use = li.querySelector('.fw-use');
      if (use) use.addEventListener('click', function () {
        fw.code = c.chip.code; renderList();
      });
      ul.appendChild(li);
    });
  }


  /* ---------- identificador de CI + retrabalho (v25.27) ---------- */
  function saveChipsChecks() {
    if (!state.chips.key) return;
    try { localStorage.setItem(state.chips.key,
      JSON.stringify(state.chips.checks)); } catch (e) {}
  }
  function renderChipsList(ul, q) {
    ul.innerHTML = '';
    var C = window.BoardChips, ch = state.chips;
    var head = document.createElement('li');
    head.className = 'compat-head';
    if (!C) {
      head.innerHTML = '<p class="power-hint">Identificador de CI indisponível nesta cópia do app.</p>';
      ul.appendChild(head); return;
    }
    var found = state.board ? C.scanBoard(state.board) : [];
    var manual = ch.code ? C.identify(ch.code) : null;
    var profile = C.reworkProfile(ch.kind, ch.alloy);
    var ball = ch.pitch ? C.ballForPitch(ch.pitch) : null;
    var prog = C.checklistProgress(ch.checks);
    function opts(map, cur) {
      return Object.keys(map).map(function (id) {
        return '<option value="' + id + '"' + (id === cur ? ' selected' : '') +
          '>' + esc(map[id].label) + '</option>';
      }).join('');
    }
    head.innerHTML =
      '<strong>🔎 Identificador de CI + retrabalho SMD/BGA</strong>' +
      '<p class="power-hint">Digite o <strong>código impresso no corpo</strong> ' +
      '(PWM primário, charger, EC, LDO, MOSFET…) p/ saber <strong>o que ele faz, ' +
      'a alimentação típica e o que medir</strong>. Abaixo, os <strong>CIs ' +
      'reconhecidos nesta placa</strong> e o <strong>perfil de retrabalho</strong> ' +
      'p/ trocar sem cozinhar a placa. Código de corpo é pista: datasheet manda.</p>' +
      '<div class="diag-form">' +
        '<label class="diag-field"><span>Código do CI</span>' +
          '<input type="text" id="chipCode" value="' + esc(ch.code) + '" ' +
          'placeholder="ex.: RT8223, BQ24780S, IT8586, AMS1117-3.3, AON6414"></label>' +
      '</div>' +
      '<div class="compat-actions">' +
        '<button type="button" class="btn" id="chipIdentify">Identificar</button>' +
        '<button type="button" class="btn" id="chipExport">⬇ Relatório (.txt)</button>' +
      '</div>' +
      (ch.code
        ? (manual
          ? '<p class="power-hint"><strong>' + esc(manual.code) + '</strong> · ' +
            esc(manual.maker) + ' · <strong>' + esc(manual.name) + '</strong>' +
            '<br>Alimentação típica: ' + esc(manual.supply) +
            (manual.extra ? ' · ' + esc(manual.extra) : '') + '</p>' +
            '<p class="power-hint"><strong>O que medir:</strong></p>' +
            manual.measure.map(function (m) {
              return '<p class="power-hint">• ' + esc(m) + '</p>'; }).join('') +
            manual.warnings.map(function (w) {
              return '<p class="power-hint">⚠️ ' + esc(w) + '</p>'; }).join('')
          : '<p class="power-hint">⚠️ Não reconheci esse código na base — confira ' +
            'a leitura do corpo (letra × número, 0 × O, 1 × I) e procure o datasheet ' +
            'pelo código completo. Se for flash SPI, a janela BIOS (F6) decodifica.</p>')
        : '') +
      '<p class="power-hint"><strong>Retrabalho — perfil de partida</strong></p>' +
      '<div class="diag-form">' +
        '<label class="diag-field"><span>Tipo de peça</span>' +
          '<select id="chipKind">' + opts(C.PART_KINDS, ch.kind) + '</select></label>' +
        '<label class="diag-field"><span>Liga da solda</span>' +
          '<select id="chipAlloy">' + opts(C.ALLOYS, ch.alloy) + '</select></label>' +
        '<label class="diag-field"><span>Passo BGA (mm, opcional)</span>' +
          '<input type="text" id="chipPitch" value="' + esc(ch.pitch) + '" ' +
          'placeholder="ex.: 0,65"></label>' +
      '</div>' +
      '<p class="power-hint">• ' + esc(profile.preheat) +
      '<br>• ' + esc(profile.soak) +
      '<br>• <strong>' + esc(profile.peakLabel) + '</strong>' +
      '<br>• ' + esc(profile.dwell) +
      '<br>• ' + esc(profile.cool) +
      (ball ? '<br>• Esfera BGA: <strong>' + esc(ball.label) + '</strong>' : '') +
      '</p>' +
      profile.warnings.map(function (w) {
        return '<p class="power-hint">⚠️ ' + esc(w) + '</p>'; }).join('') +
      '<details><summary>Passo a passo da troca</summary>' +
        profile.steps.map(function (s, i) {
          return '<p class="power-hint">' + (i + 1) + '. ' + esc(s) + '</p>';
        }).join('') +
      '</details>' +
      '<p class="power-hint"><strong>Checklist de troca: ' +
        prog.done + '/' + prog.total + '</strong>' +
        (prog.ready ? ' ✅ completo' : ' — não energize com item faltando') + '</p>' +
      C.CHECKLIST.map(function (c) {
        return '<label class="check" style="display:block">' +
          '<input type="checkbox" class="chip-check" data-id="' + c.id + '"' +
          (ch.checks[c.id] ? ' checked' : '') + '> ' + esc(c.label) + '</label>';
      }).join('');
    ul.appendChild(head);

    function applyForm() {
      ch.code = head.querySelector('#chipCode').value.trim();
      ch.kind = head.querySelector('#chipKind').value;
      ch.alloy = head.querySelector('#chipAlloy').value;
      ch.pitch = head.querySelector('#chipPitch').value.trim();
      renderList();
    }
    head.querySelector('#chipIdentify').addEventListener('click', applyForm);
    head.querySelector('#chipCode').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') applyForm();
    });
    head.querySelector('#chipKind').addEventListener('change', applyForm);
    head.querySelector('#chipAlloy').addEventListener('change', applyForm);
    head.querySelector('#chipPitch').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') applyForm();
    });
    head.querySelector('#chipExport').addEventListener('click', function () {
      downloadText('ci-retrabalho-' + (state.fileName || 'placa').replace(/[^\w.-]+/g, '_') + '.txt',
        C.report(state.fileName, found, manual, profile, ball,
          ch.checks, new Date().toLocaleString('pt-BR')),
        'text/plain;charset=utf-8');
    });
    head.querySelectorAll('.chip-check').forEach(function (box) {
      box.addEventListener('change', function () {
        ch.checks[box.getAttribute('data-id')] = box.checked;
        ch.checks = C.sanitizeChecks(ch.checks);
        saveChipsChecks(); renderList();
      });
    });

    if (!state.board) {
      var li0 = document.createElement('li');
      li0.className = 'compat-head';
      li0.innerHTML = '<p class="power-hint">Abra uma placa p/ eu listar os CIs ' +
        'reconhecidos nela (código no valor + pistas pelas redes).</p>';
      ul.appendChild(li0);
      return;
    }
    if (!found.length) {
      var li1 = document.createElement('li');
      li1.className = 'compat-head';
      li1.innerHTML = '<p class="power-hint">Nenhum CI reconhecido pelo código/redes ' +
        'deste arquivo (muitos boardviews não trazem o código da peça). Digite o ' +
        'código do corpo acima p/ identificar.</p>';
      ul.appendChild(li1);
      return;
    }
    var title = document.createElement('li');
    title.className = 'compat-head';
    title.innerHTML = '<strong>CIs reconhecidos nesta placa (' + found.length + ')</strong>';
    ul.appendChild(title);
    found.forEach(function (f) {
      var li = document.createElement('li');
      li.className = 'compat-head';
      li.innerHTML = '<strong>🔎 ' + esc(f.name) + '</strong> ' +
        '<span class="meta">' + esc(f.value) + ' · ' + f.pinCount + ' pinos · ' +
        esc(f.side) + '</span>' +
        (f.info ? '<br><span class="meta"><strong>' + esc(f.info.name) +
          '</strong> (' + esc(f.info.maker) + ') · ' + esc(f.info.supply) +
          (f.info.extra ? ' · ' + esc(f.info.extra) : '') + '</span>' : '') +
        f.hints.map(function (h) {
          return '<br><span class="meta">• pista: ' + esc(h) + '</span>'; }).join('') +
        '<div class="compat-actions">' +
          '<button type="button" class="btn chip-goto">◎ Ver na placa</button>' +
          (f.info ? '<button type="button" class="btn chip-use">O que medir em ' +
            esc(f.info.code) + '</button>' : '') +
        '</div>';
      li.querySelector('.chip-goto').addEventListener('click', function () {
        selectPart(f.index, true);
      });
      var use = li.querySelector('.chip-use');
      if (use) use.addEventListener('click', function () {
        ch.code = f.info.code; renderList();
      });
      ul.appendChild(li);
    });
  }

  /* ---------- energização / fonte de bancada (v25.28) ---------- */
  function savePowerup() {
    if (!state.powerup.key) return;
    try { localStorage.setItem(state.powerup.key, JSON.stringify(
      { checks: state.powerup.checks, log: state.powerup.log })); } catch (e) {}
  }
  function renderPowerupList(ul, q) {
    ul.innerHTML = '';
    var P = window.BoardPowerup, pu = state.powerup;
    var head = document.createElement('li');
    head.className = 'compat-head';
    if (!P) {
      head.innerHTML = '<p class="power-hint">Energização indisponível nesta cópia do app.</p>';
      ul.appendChild(head); return;
    }
    var scan = state.board ? P.scanBoard(state.board)
      : { inputNets: [], fuses: [], shunts: [] };
    var amps = P.parseAmps(pu.amps);
    var verdict = P.interpret(pu.profile, pu.stage, amps, pu.behavior);
    var limit = P.suggestedLimit(pu.profile, pu.stage, pu.fuse);
    var prog = P.checklistProgress(pu.checks);
    var sum = P.logSummary(pu.log);
    function opts(map, cur, labelOf) {
      return Object.keys(map).map(function (id) {
        return '<option value="' + id + '"' + (id === cur ? ' selected' : '') +
          '>' + esc(labelOf(map[id])) + '</option>';
      }).join('');
    }
    var icon = { ok: '✅', 'alto-leve': '🟡', alto: '🔴', curto: '🔴',
      ciclando: '🟠', baixo: '🟠', zero: '⚫', 'sem-leitura': '🔌' }[verdict.status] || '🔌';
    head.innerHTML =
      '<strong>🔌 Energização / fonte de bancada</strong>' +
      '<p class="power-hint">Ligou na fonte e não sabe se o consumo é normal? ' +
      'Escolha o <strong>perfil e o estado</strong>, digite a leitura e eu interpreto: ' +
      '<strong>zero, travado baixo, na faixa, alto, no limite (curto) ou ciclando</strong> — ' +
      'com o próximo passo. Faixa é referência de bancada; comportamento + tensões mandam.</p>' +
      '<div class="diag-form">' +
        '<label class="diag-field"><span>Perfil da placa</span>' +
          '<select id="puProfile">' + opts(P.PROFILES, pu.profile,
            function (p) { return p.label; }) + '</select></label>' +
        '<label class="diag-field"><span>Estado</span>' +
          '<select id="puStage">' + P.STAGES.map(function (s) {
            return '<option value="' + s.id + '"' +
              (s.id === pu.stage ? ' selected' : '') + '>' + esc(s.label) +
              ' · ' + esc(P.fmtRange(P.rangeFor(pu.profile, s.id))) + '</option>';
          }).join('') + '</select></label>' +
        '<label class="diag-field"><span>Consumo lido (ex.: 35mA, 0,85)</span>' +
          '<input type="text" id="puAmps" value="' + esc(pu.amps) + '" placeholder="ex.: 0,85"></label>' +
        '<label class="diag-field"><span>Comportamento</span>' +
          '<select id="puBehavior">' + opts(P.BEHAVIORS, pu.behavior,
            function (b) { return b; }) + '</select></label>' +
        '<label class="diag-field"><span>Fusível da entrada (A, opcional)</span>' +
          '<input type="text" id="puFuse" value="' + esc(pu.fuse) + '" placeholder="ex.: 7"></label>' +
        '<label class="diag-field"><span>Nota da leitura (opcional)</span>' +
          '<input type="text" id="puNote" value="' + esc(pu.note) + '" placeholder="ex.: sem vídeo, cooler gira"></label>' +
      '</div>' +
      '<p class="power-hint">🎚️ <strong>Limite sugerido na fonte p/ este estado: ' +
        esc(limit.label) + '</strong> · tensão do perfil: ' +
        String(P.profile(pu.profile).volts).replace('.', ',') +
        ' V. Comece pelo standby com limite baixo; suba só com leitura sã.</p>' +
      '<div class="compat-actions">' +
        '<button type="button" class="btn" id="puInterpret">Interpretar</button>' +
        '<button type="button" class="btn" id="puLog">＋ Registrar leitura</button>' +
        '<button type="button" class="btn" id="puExport">⬇ Relatório (.txt)</button>' +
      '</div>' +
      '<p class="power-hint"><strong>' + icon + ' ' + esc(verdict.title) + '</strong><br>' +
        esc(verdict.detail) + '</p>' +
      verdict.next.map(function (n) {
        return '<p class="power-hint">• ' + esc(n) + '</p>'; }).join('') +
      '<p class="power-hint"><strong>Checklist antes de energizar: ' +
        prog.done + '/' + prog.total + '</strong>' +
        (prog.ready ? ' ✅ completo' : ' — confira antes de ligar') + '</p>' +
      P.CHECKLIST.map(function (c) {
        return '<label class="check" style="display:block">' +
          '<input type="checkbox" class="pu-check" data-id="' + c.id + '"' +
          (pu.checks[c.id] ? ' checked' : '') + '> ' + esc(c.label) + '</label>';
      }).join('');
    ul.appendChild(head);

    function readForm() {
      pu.profile = head.querySelector('#puProfile').value;
      pu.stage = head.querySelector('#puStage').value;
      pu.amps = head.querySelector('#puAmps').value.trim();
      pu.behavior = head.querySelector('#puBehavior').value;
      pu.fuse = head.querySelector('#puFuse').value.trim();
      pu.note = head.querySelector('#puNote').value.trim();
    }
    ['#puProfile', '#puStage', '#puBehavior'].forEach(function (sel) {
      head.querySelector(sel).addEventListener('change', function () {
        readForm(); renderList();
      });
    });
    head.querySelector('#puInterpret').addEventListener('click', function () {
      readForm(); renderList();
    });
    head.querySelector('#puAmps').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { readForm(); renderList(); }
    });
    head.querySelector('#puLog').addEventListener('click', function () {
      readForm();
      var a = P.parseAmps(pu.amps);
      if (a == null) { toast('Digite o consumo lido (ex.: 35mA ou 0,85) p/ registrar.'); return; }
      pu.log = P.sanitizeLog(pu.log.concat([{
        when: new Date().toLocaleString('pt-BR'),
        profile: pu.profile, stage: pu.stage,
        volts: P.profile(pu.profile).volts, amps: a,
        behavior: pu.behavior, note: pu.note }]));
      pu.note = '';
      savePowerup(); renderList();
      toast('Leitura registrada na sessão desta placa.', true);
    });
    head.querySelector('#puExport').addEventListener('click', function () {
      readForm();
      downloadText('energizacao-' + (state.fileName || 'placa').replace(/[^\w.-]+/g, '_') + '.txt',
        P.report(state.fileName, pu.profile, scan, pu.log, pu.checks,
          new Date().toLocaleString('pt-BR')),
        'text/plain;charset=utf-8');
    });
    head.querySelectorAll('.pu-check').forEach(function (box) {
      box.addEventListener('change', function () {
        pu.checks[box.getAttribute('data-id')] = box.checked;
        pu.checks = P.sanitizeChecks(pu.checks);
        savePowerup(); renderList();
      });
    });

    // entrada desta placa: redes, fusíveis e shunts clicáveis
    var entry = document.createElement('li');
    entry.className = 'compat-head';
    if (!state.board) {
      entry.innerHTML = '<p class="power-hint">Abra uma placa p/ eu apontar a ' +
        '<strong>rede de entrada, o fusível e o shunt</strong> dela. A interpretação ' +
        'de consumo acima funciona sem placa também.</p>';
    } else if (!scan.inputNets.length && !scan.fuses.length) {
      entry.innerHTML = '<strong>Entrada nesta placa</strong>' +
        '<p class="power-hint">Não achei rede de entrada (DCIN/VIN/B+…) nem fusível ' +
        'pelo nome neste arquivo — confira no jack e siga a trilha até o charger.</p>';
    } else {
      entry.innerHTML = '<strong>Entrada nesta placa</strong>' +
        scan.inputNets.map(function (n) {
          return '<div class="compat-actions"><button type="button" class="btn pu-net" data-net="' +
            esc(n.name) + '">⚡ ' + esc(n.name) +
            (n.pinCount ? ' (' + n.pinCount + ' pinos)' : '') + '</button></div>';
        }).join('') +
        scan.fuses.concat(scan.shunts).map(function (f) {
          return '<div class="compat-actions"><button type="button" class="btn pu-part" data-idx="' +
            f.index + '">◎ ' + esc(f.name) + (f.value ? ' · ' + esc(f.value) : '') +
            (f.nets.length ? ' · ' + esc(f.nets.join(' / ')) : '') + '</button></div>';
        }).join('');
      entry.querySelectorAll('.pu-net').forEach(function (btn) {
        btn.addEventListener('click', function () {
          selectNet(btn.getAttribute('data-net'), true);
        });
      });
      entry.querySelectorAll('.pu-part').forEach(function (btn) {
        btn.addEventListener('click', function () {
          selectPart(parseInt(btn.getAttribute('data-idx'), 10), true);
        });
      });
    }
    ul.appendChild(entry);

    // sessão registrada
    var sess = document.createElement('li');
    sess.className = 'compat-head';
    sess.innerHTML = '<strong>Sessão de energização (' + sum.count + ' leitura(s)' +
      (sum.count ? ' · pico ' + esc(P.fmtAmps(sum.maxAmps)) +
        ' · ' + sum.stagesCovered + ' estado(s)' +
        (sum.alerts ? ' · ' + sum.alerts + ' alerta(s)' : '') : '') + ')</strong>' +
      (pu.log.length ? '' : '<p class="power-hint">Nenhuma leitura registrada ainda — ' +
        'registre standby, power, POST e boot p/ comparar depois do reparo.</p>');
    ul.appendChild(sess);
    pu.log.forEach(function (e, i) {
      var v = P.interpret(e.profile, e.stage, e.amps, e.behavior);
      var li = document.createElement('li');
      li.className = 'compat-head';
      li.innerHTML = '<strong>' + esc(P.fmtAmps(e.amps)) + '</strong> · ' +
        esc((P.STAGES.filter(function (s) { return s.id === e.stage; })[0] || {}).label || e.stage) +
        '<br><span class="meta">' + esc(e.when || '') + ' · ' +
        esc(P.BEHAVIORS[e.behavior] || e.behavior) + ' → ' + esc(v.title) +
        (e.note ? ' · ' + esc(e.note) : '') + '</span>' +
        '<div class="compat-actions"><button type="button" class="btn pu-del">Apagar</button></div>';
      li.querySelector('.pu-del').addEventListener('click', function () {
        pu.log.splice(i, 1); savePowerup(); renderList();
      });
      ul.appendChild(li);
    });
  }

  /* ---------- teste de peça + osciloscópio (v25.29) ---------- */
  function saveParttest() {
    if (!state.parttest.key) return;
    try { localStorage.setItem(state.parttest.key,
      JSON.stringify(state.parttest.log)); } catch (e) {}
  }
  function renderParttestList(ul, q) {
    ul.innerHTML = '';
    var T = window.BoardPartTest, pt = state.parttest;
    var head = document.createElement('li');
    head.className = 'compat-head';
    if (!T) {
      head.innerHTML = '<p class="power-hint">Teste de peça indisponível nesta cópia do app.</p>';
      ul.appendChild(head); return;
    }
    if (!T.TYPES[pt.type]) pt.type = 'mosfet';
    if (T.TYPES[pt.type].modes.indexOf(pt.mode) === -1)
      pt.mode = T.TYPES[pt.type].modes[0];
    var verdict = T.interpret(pt);
    var guide = T.guideFor(pt.type);
    var sum = T.logSummary(pt.log);
    var sel = state.board && state.selPart >= 0
      ? state.board.parts[state.selPart] : null;
    var selType = sel ? T.typeForRefdes(sel.name, sel.value) : null;
    function opts(map, cur, labelOf) {
      return Object.keys(map).map(function (id) {
        return '<option value="' + id + '"' + (id === cur ? ' selected' : '') +
          '>' + esc(labelOf(map[id])) + '</option>';
      }).join('');
    }
    var icon = { ok: '✅', suspeito: '🟡', ruim: '🔴',
      inconclusivo: '🟠', 'sem-leitura': '🧪' }[verdict.status] || '🧪';
    var showReverse = pt.mode === 'diodo';
    var showExpected = pt.mode === 'resistencia' ||
      pt.mode === 'capacitancia';
    head.innerHTML =
      '<strong>🧪 Teste de peça + osciloscópio</strong>' +
      '<p class="power-hint">Mediu a peça no multímetro e não sabe se ' +
      'está boa? Escolha o <strong>tipo</strong>, digite a leitura como ' +
      'no visor (<code>0,456</code>, <code>OL</code>, <code>10k</code>, ' +
      '<code>100nF</code>) e eu interpreto — separando o que dá p/ ' +
      'concluir <strong>na placa</strong> do que só vale <strong>fora / ' +
      'terminal levantado</strong> (paralelo condena peça boa).</p>' +
      (sel ? '<div class="compat-actions"><button type="button" class="btn" ' +
        'id="ptUseSel">◎ Usar peça selecionada: ' + esc(sel.name) +
        (sel.value ? ' · ' + esc(sel.value) : '') +
        (selType ? ' (' + esc(T.TYPES[selType].label) + ')' : '') +
        '</button></div>' : '') +
      '<div class="diag-form">' +
        '<label class="diag-field"><span>Designador (ex.: PQ12)</span>' +
          '<input type="text" id="ptPart" value="' + esc(pt.part) + '" placeholder="ex.: PQ12"></label>' +
        '<label class="diag-field"><span>Tipo de peça</span>' +
          '<select id="ptType">' + opts(T.TYPES, pt.type,
            function (t) { return t.label; }) + '</select></label>' +
        '<label class="diag-field"><span>Modo do multímetro</span>' +
          '<select id="ptMode">' + T.TYPES[pt.type].modes.map(function (m) {
            return '<option value="' + m + '"' +
              (m === pt.mode ? ' selected' : '') + '>' +
              esc(T.MODES[m]) + '</option>';
          }).join('') + '</select></label>' +
        '<label class="diag-field"><span>Onde mediu</span>' +
          '<select id="ptContext">' + opts(T.CONTEXTS, pt.context,
            function (c) { return c; }) + '</select></label>' +
        '<label class="diag-field"><span>Leitura (como no visor)</span>' +
          '<input type="text" id="ptReading" value="' + esc(pt.reading) + '" placeholder="ex.: 0,456 · OL · 10k"></label>' +
        (showReverse
          ? '<label class="diag-field"><span>Leitura invertendo as pontas</span>' +
            '<input type="text" id="ptReverse" value="' + esc(pt.reverse) + '" placeholder="ex.: OL"></label>'
          : '') +
        (showExpected
          ? '<label class="diag-field"><span>Valor nominal (' +
            (pt.mode === 'capacitancia' ? 'µF' : 'Ω') + ')</span>' +
            '<input type="text" id="ptExpected" value="' + esc(pt.expected) + '" placeholder="ex.: ' +
            (pt.mode === 'capacitancia' ? '10' : '10000') + '"></label>'
          : '') +
        '<label class="diag-field"><span>Nota (opcional)</span>' +
          '<input type="text" id="ptNote" value="' + esc(pt.note) + '" placeholder="ex.: rail em curto p/ GND"></label>' +
      '</div>' +
      '<div class="compat-actions">' +
        '<button type="button" class="btn" id="ptInterpret">Interpretar</button>' +
        '<button type="button" class="btn" id="ptLog">＋ Registrar teste</button>' +
        '<button type="button" class="btn" id="ptExport">⬇ Relatório (.txt)</button>' +
      '</div>' +
      '<p class="power-hint"><strong>' + icon + ' ' + esc(verdict.title) +
        '</strong><br>' + esc(verdict.detail) + '</p>' +
      verdict.next.map(function (n) {
        return '<p class="power-hint">• ' + esc(n) + '</p>'; }).join('') +
      (guide
        ? '<p class="power-hint"><strong>Como testar ' + esc(guide.title) +
            ':</strong></p>' +
          guide.steps.map(function (s, i) {
            return '<p class="power-hint">' + (i + 1) + '. ' + esc(s) + '</p>';
          }).join('') +
          guide.pitfalls.map(function (s) {
            return '<p class="power-hint">⚠ ' + esc(s) + '</p>';
          }).join('')
        : '');
    ul.appendChild(head);

    var scopeVerdict = T.interpretScope({
      signal: pt.signal, freq: pt.freq, period: pt.period, amp: pt.amp,
      vin: pt.vin, vout: pt.vout, rippleMv: pt.ripple });
    var sinfo = T.SIGNALS[pt.signal] || T.SIGNALS['buck-lx'];
    var sicon = { ok: '✅', suspeito: '🟡', ruim: '🔴',
      inconclusivo: '🟠', 'sem-leitura': '📈' }[scopeVerdict.status] || '📈';
    var scope = document.createElement('li');
    scope.className = 'compat-head';
    scope.innerHTML =
      '<strong>📈 Osciloscópio — esse sinal é normal?</strong>' +
      '<p class="power-hint"><strong>' + esc(sinfo.label) + '</strong>: ' +
        esc(sinfo.shape) + '; ' + esc(sinfo.freq) + '; ' + esc(sinfo.amp) +
        '.<br>🖊 ' + esc(sinfo.probe) + '</p>' +
      '<div class="diag-form">' +
        '<label class="diag-field"><span>Sinal</span>' +
          '<select id="ptSignal">' + opts(T.SIGNALS, pt.signal,
            function (s) { return s.label; }) + '</select></label>' +
        '<label class="diag-field"><span>Frequência lida</span>' +
          '<input type="text" id="ptFreq" value="' + esc(pt.freq) + '" placeholder="ex.: 450kHz · 32,768k"></label>' +
        '<label class="diag-field"><span>ou período</span>' +
          '<input type="text" id="ptPeriod" value="' + esc(pt.period) + '" placeholder="ex.: 2,2us"></label>' +
        '<label class="diag-field"><span>Amplitude (Vpp)</span>' +
          '<input type="text" id="ptAmp" value="' + esc(pt.amp) + '" placeholder="ex.: 19"></label>' +
        '<label class="diag-field"><span>VIN do buck (V)</span>' +
          '<input type="text" id="ptVin" value="' + esc(pt.vin) + '" placeholder="ex.: 19"></label>' +
        '<label class="diag-field"><span>Vout / rail (V)</span>' +
          '<input type="text" id="ptVout" value="' + esc(pt.vout) + '" placeholder="ex.: 3,3"></label>' +
        '<label class="diag-field"><span>Ripple (mVpp, AC)</span>' +
          '<input type="text" id="ptRipple" value="' + esc(pt.ripple) + '" placeholder="ex.: 35"></label>' +
      '</div>' +
      '<div class="compat-actions"><button type="button" class="btn" ' +
        'id="ptScopeGo">Interpretar sinal</button></div>' +
      '<p class="power-hint"><strong>' + sicon + ' ' +
        esc(scopeVerdict.title) + '</strong><br>' +
        esc(scopeVerdict.detail) + '</p>' +
      scopeVerdict.next.map(function (n) {
        return '<p class="power-hint">• ' + esc(n) + '</p>'; }).join('');
    ul.appendChild(scope);

    function readForm() {
      pt.part = head.querySelector('#ptPart').value.trim();
      pt.type = head.querySelector('#ptType').value;
      pt.mode = head.querySelector('#ptMode').value;
      pt.context = head.querySelector('#ptContext').value;
      pt.reading = head.querySelector('#ptReading').value.trim();
      var rev = head.querySelector('#ptReverse');
      pt.reverse = rev ? rev.value.trim() : '';
      var exp = head.querySelector('#ptExpected');
      pt.expected = exp ? exp.value.trim() : pt.expected;
      pt.note = head.querySelector('#ptNote').value.trim();
      pt.signal = scope.querySelector('#ptSignal').value;
      pt.freq = scope.querySelector('#ptFreq').value.trim();
      pt.period = scope.querySelector('#ptPeriod').value.trim();
      pt.amp = scope.querySelector('#ptAmp').value.trim();
      pt.vin = scope.querySelector('#ptVin').value.trim();
      pt.vout = scope.querySelector('#ptVout').value.trim();
      pt.ripple = scope.querySelector('#ptRipple').value.trim();
    }
    ['#ptType', '#ptMode', '#ptContext'].forEach(function (sel2) {
      head.querySelector(sel2).addEventListener('change', function () {
        readForm();
        if (sel2 === '#ptType') pt.mode = T.TYPES[pt.type].modes[0];
        renderList();
      });
    });
    scope.querySelector('#ptSignal').addEventListener('change', function () {
      readForm(); renderList();
    });
    var useSel = head.querySelector('#ptUseSel');
    if (useSel) useSel.addEventListener('click', function () {
      readForm();
      pt.part = sel.name;
      if (selType) {
        pt.type = selType;
        pt.mode = T.TYPES[selType].modes[0];
        pt.expected = T.expectedFromValue(selType, sel.value);
      }
      renderList();
    });
    head.querySelector('#ptInterpret').addEventListener('click', function () {
      readForm(); renderList();
    });
    scope.querySelector('#ptScopeGo').addEventListener('click', function () {
      readForm(); renderList();
    });
    head.querySelector('#ptReading').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { readForm(); renderList(); }
    });
    head.querySelector('#ptLog').addEventListener('click', function () {
      readForm();
      if (!pt.reading) {
        toast('Digite a leitura do multímetro p/ registrar o teste.');
        return;
      }
      var v = T.interpret(pt);
      pt.log = T.sanitizeLog(pt.log.concat([{
        when: new Date().toLocaleString('pt-BR'),
        part: pt.part, type: pt.type, mode: pt.mode, context: pt.context,
        reading: pt.reading, reverse: pt.reverse, expected: pt.expected,
        status: v.status, note: pt.note }]));
      pt.note = '';
      saveParttest(); renderList();
      toast('Teste registrado nesta placa.', true);
    });
    head.querySelector('#ptExport').addEventListener('click', function () {
      readForm();
      downloadText('teste-pecas-' +
        (state.fileName || 'placa').replace(/[^\w.-]+/g, '_') + '.txt',
        T.report(state.fileName, pt.log,
          new Date().toLocaleString('pt-BR')),
        'text/plain;charset=utf-8');
    });

    var sess = document.createElement('li');
    sess.className = 'compat-head';
    sess.innerHTML = '<strong>Testes registrados (' + sum.count +
      (sum.count ? ' · ' + sum.ok + ' ok · ' + sum.suspeito +
        ' suspeito(s) · ' + sum.ruim + ' condenado(s)' : '') +
      ')</strong>' +
      (pt.log.length ? '' : '<p class="power-hint">Nenhum teste ainda — ' +
        'registre cada peça medida p/ não medir duas vezes nem trocar ' +
        'peça boa.</p>');
    ul.appendChild(sess);
    pt.log.forEach(function (e, i) {
      var v = T.interpret(e);
      var li = document.createElement('li');
      li.className = 'compat-head';
      li.innerHTML = '<strong>' + esc(e.part || '(sem designador)') +
        '</strong> · ' + esc(T.TYPES[e.type].label) +
        '<br><span class="meta">' + esc(e.reading) +
        (e.reverse ? ' / reverso ' + esc(e.reverse) : '') +
        ' · ' + esc(T.CONTEXTS[e.context]) + ' → ' + esc(v.title) +
        (e.note ? ' · ' + esc(e.note) : '') + '</span>' +
        '<div class="compat-actions">' +
        (e.part && state.board
          ? '<button type="button" class="btn pt-goto">◎ Ver na placa</button>'
          : '') +
        '<button type="button" class="btn pt-del">Apagar</button></div>';
      var go = li.querySelector('.pt-goto');
      if (go) go.addEventListener('click', function () {
        var idx = -1;
        state.board.parts.forEach(function (p, j) {
          if (p.name === e.part) idx = j;
        });
        if (idx >= 0) selectPart(idx, true);
        else toast('Peça ' + e.part + ' não encontrada neste arquivo.');
      });
      li.querySelector('.pt-del').addEventListener('click', function () {
        pt.log.splice(i, 1); saveParttest(); renderList();
      });
      ul.appendChild(li);
    });
  }


  /* ---------- carga: adaptador, USB-C PD e bateria (v25.30) ---------- */
  function saveCharge() {
    if (!state.charge.key) return;
    try { localStorage.setItem(state.charge.key, JSON.stringify({
      checks: state.charge.checks, log: state.charge.log })); } catch (e) {}
  }
  function renderChargeList(ul, q) {
    ul.innerHTML = '';
    var C = window.BoardCharge, ch = state.charge;
    var head = document.createElement('li');
    head.className = 'compat-head';
    if (!C) {
      head.innerHTML = '<p class="power-hint">Carga indisponível nesta cópia do app.</p>';
      ul.appendChild(head); return;
    }
    if (!C.SOURCES[ch.source]) ch.source = 'pd';
    if (!C.SYMPTOMS[ch.symptom]) ch.symptom = 'nao-carrega';
    var verdict = C.interpret(ch);
    var sum = C.logSummary(ch.log);
    var isUsb = ch.source === 'pd' || ch.source === 'usbc5';
    function opts(map, cur, labelOf) {
      return Object.keys(map).map(function (id) {
        return '<option value="' + id + '"' + (id === cur ? ' selected' : '') +
          '>' + esc(labelOf(map[id])) + '</option>';
      }).join('');
    }
    var icon = { ok: '✅', suspeito: '🟡', ruim: '🔴',
      'sem-leitura': '🔋' }[verdict.status] || '🔋';
    var ficon = { ok: '✅', suspeito: '🟡', ruim: '🔴' };
    head.innerHTML =
      '<strong>🔋 Carga — adaptador, USB-C PD e bateria</strong>' +
      '<p class="power-hint">Não carrega? Meça o <strong>caminho de ' +
      'carga</strong> na ordem — entrada, CC/ID, ACOK, bateria, corrente ' +
      '— e digite aqui: eu interpreto cada leitura (contrato PD, anúncio ' +
      'do CC, V/célula) e aponto o próximo passo.</p>' +
      '<div class="diag-form">' +
        '<label class="diag-field"><span>Fonte de carga</span>' +
          '<select id="chSource">' + opts(C.SOURCES, ch.source,
            function (s) { return s.label; }) + '</select></label>' +
        '<label class="diag-field"><span>Sintoma</span>' +
          '<select id="chSymptom">' + opts(C.SYMPTOMS, ch.symptom,
            function (s) { return s; }) + '</select></label>' +
        '<label class="diag-field"><span>Tensão de entrada (V) — ' +
          esc(C.SOURCES[ch.source].nominal) + '</span>' +
          '<input type="text" id="chVin" value="' + esc(ch.vin) +
          '" placeholder="ex.: ' + (ch.source === 'jack' ? '19,5' : '20') +
          '"></label>' +
        (isUsb
          ? '<label class="diag-field"><span>CC1 (V)</span>' +
              '<input type="text" id="chCc1" value="' + esc(ch.cc1) +
              '" placeholder="ex.: 1,69"></label>' +
            '<label class="diag-field"><span>CC2 (V)</span>' +
              '<input type="text" id="chCc2" value="' + esc(ch.cc2) +
              '" placeholder="ex.: 0"></label>'
          : '') +
        '<label class="diag-field"><span>ACOK / ACPRN do charger</span>' +
          '<select id="chAcok">' + opts(C.ACOK_STATES, ch.acok,
            function (s) { return s; }) + '</select></label>' +
        '<label class="diag-field"><span>Tensão da bateria (V)</span>' +
          '<input type="text" id="chBattV" value="' + esc(ch.battV) +
          '" placeholder="ex.: 11,4"></label>' +
        '<label class="diag-field"><span>Células da bateria (S)</span>' +
          '<select id="chCells">' + [1, 2, 3, 4].map(function (n) {
            return '<option value="' + n + '"' +
              (String(n) === String(ch.cells) ? ' selected' : '') + '>' +
              n + 'S</option>'; }).join('') + '</select></label>' +
        '<label class="diag-field"><span>Corrente de carga (A)</span>' +
          '<input type="text" id="chChargeA" value="' + esc(ch.chargeA) +
          '" placeholder="ex.: 1,8"></label>' +
        '<label class="diag-field"><span>Nota (opcional)</span>' +
          '<input type="text" id="chNote" value="' + esc(ch.note) +
          '" placeholder="ex.: LED apagado, fonte original"></label>' +
      '</div>' +
      '<div class="compat-actions">' +
        '<button type="button" class="btn" id="chInterpret">Interpretar</button>' +
        '<button type="button" class="btn" id="chLog">＋ Registrar medição</button>' +
        '<button type="button" class="btn" id="chExport">⬇ Relatório (.txt)</button>' +
      '</div>' +
      '<p class="power-hint"><strong>' + icon + ' ' + esc(verdict.title) +
        '</strong><br>' + esc(verdict.detail) + '</p>' +
      verdict.findings.map(function (f) {
        return '<p class="power-hint">' + (ficon[f.status] || '•') + ' ' +
          esc(f.text) + '</p>'; }).join('') +
      verdict.next.map(function (n) {
        return '<p class="power-hint">➜ ' + esc(n) + '</p>'; }).join('');
    ul.appendChild(head);

    function readForm() {
      ch.source = head.querySelector('#chSource').value;
      ch.symptom = head.querySelector('#chSymptom').value;
      ch.vin = head.querySelector('#chVin').value.trim();
      var c1 = head.querySelector('#chCc1'), c2 = head.querySelector('#chCc2');
      ch.cc1 = c1 ? c1.value.trim() : ch.cc1;
      ch.cc2 = c2 ? c2.value.trim() : ch.cc2;
      ch.acok = head.querySelector('#chAcok').value;
      ch.battV = head.querySelector('#chBattV').value.trim();
      ch.cells = head.querySelector('#chCells').value;
      ch.chargeA = head.querySelector('#chChargeA').value.trim();
      ch.note = head.querySelector('#chNote').value.trim();
    }
    ['#chSource', '#chSymptom'].forEach(function (sel2) {
      head.querySelector(sel2).addEventListener('change', function () {
        readForm(); renderList();
      });
    });
    head.querySelector('#chInterpret').addEventListener('click', function () {
      readForm(); renderList();
    });
    head.querySelector('#chVin').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { readForm(); renderList(); }
    });
    head.querySelector('#chLog').addEventListener('click', function () {
      readForm();
      if (!ch.vin && !ch.battV && !ch.cc1 && !ch.cc2) {
        toast('Digite ao menos uma medição p/ registrar.');
        return;
      }
      var v = C.interpret(ch);
      ch.log = C.sanitizeLog(ch.log.concat([{
        when: new Date().toLocaleString('pt-BR'), source: ch.source,
        symptom: ch.symptom, vin: ch.vin, cc1: ch.cc1, cc2: ch.cc2,
        acok: ch.acok, battV: ch.battV, cells: ch.cells,
        chargeA: ch.chargeA, status: v.status, note: ch.note }]));
      ch.note = '';
      saveCharge(); renderList();
      toast('Medição de carga registrada nesta placa.', true);
    });
    head.querySelector('#chExport').addEventListener('click', function () {
      readForm();
      downloadText('carga-' +
        (state.fileName || 'placa').replace(/[^\w.-]+/g, '_') + '.txt',
        C.report(state.fileName, ch.log,
          new Date().toLocaleString('pt-BR')),
        'text/plain;charset=utf-8');
    });

    // caminho de carga nesta placa (clique seleciona)
    if (state.board) {
      var scan = C.scanBoard(state.board);
      var scanLi = document.createElement('li');
      scanLi.className = 'compat-head';
      function partBtns(list, label) {
        if (!list.length) return '';
        return '<p class="power-hint"><strong>' + label + ':</strong></p>' +
          list.map(function (p) {
            return '<div class="compat-actions"><button type="button" ' +
              'class="btn ch-part" data-idx="' + p.index + '">◎ ' +
              esc(p.name) + (p.value ? ' · ' + esc(p.value) : '') +
              (p.nets.length ? ' · ' + esc(p.nets.slice(0, 4).join(' / ')) : '') +
              '</button></div>';
          }).join('');
      }
      scanLi.innerHTML = '<strong>🧭 Caminho de carga nesta placa</strong>' +
        (scan.nets.length || scan.chargers.length
          ? scan.nets.map(function (n) {
              return '<div class="compat-actions"><button type="button" ' +
                'class="btn ch-net" data-net="' + esc(n.name) + '">⚡ ' +
                esc(n.name) + ' <span class="meta">(' + esc(n.roleLabel) +
                (n.pinCount ? ' · ' + n.pinCount + ' pinos' : '') +
                ')</span></button></div>';
            }).join('') +
            partBtns(scan.chargers, 'CI charger') +
            partBtns(scan.pdControllers, 'Controlador USB-C PD') +
            partBtns(scan.connectors, 'Conectores') +
            partBtns(scan.fuses, 'Fusível da entrada')
          : '<p class="power-hint">Nenhuma rede/peça de carga reconhecida ' +
            'pelo nome neste arquivo — procure VBUS, CC1/CC2, ACOK e BATT ' +
            'na busca de redes.</p>');
      ul.appendChild(scanLi);
      scanLi.querySelectorAll('.ch-net').forEach(function (btn) {
        btn.addEventListener('click', function () {
          selectNet(btn.getAttribute('data-net'), true);
        });
      });
      scanLi.querySelectorAll('.ch-part').forEach(function (btn) {
        btn.addEventListener('click', function () {
          selectPart(parseInt(btn.getAttribute('data-idx'), 10), true);
        });
      });
    }

    // checklist do sintoma (salvo por placa)
    var steps = C.checklistFor(ch.symptom);
    var done = ch.checks[ch.symptom] || [];
    var chkLi = document.createElement('li');
    chkLi.className = 'compat-head';
    chkLi.innerHTML = '<strong>✓ Checklist — ' + esc(C.SYMPTOMS[ch.symptom]) +
      ' (' + done.filter(Boolean).length + '/' + steps.length + ')</strong>' +
      steps.map(function (s, i) {
        return '<label class="power-hint" style="display:block">' +
          '<input type="checkbox" class="ch-check" data-i="' + i + '"' +
          (done[i] ? ' checked' : '') + '> ' + esc(s) + '</label>';
      }).join('');
    ul.appendChild(chkLi);
    chkLi.querySelectorAll('.ch-check').forEach(function (box) {
      box.addEventListener('change', function () {
        var arr = (ch.checks[ch.symptom] || []).slice();
        arr[parseInt(box.getAttribute('data-i'), 10)] = box.checked;
        ch.checks[ch.symptom] = arr;
        saveCharge(); renderList();
      });
    });

    // pinagem
    var pinLi = document.createElement('li');
    pinLi.className = 'compat-head';
    pinLi.innerHTML = '<strong>📌 Pinagem — o que medir</strong>' +
      C.PINOUTS.map(function (p) {
        return '<p class="power-hint"><strong>' + esc(p.title) +
          ':</strong></p>' + p.lines.map(function (l) {
            return '<p class="power-hint">• ' + esc(l) + '</p>';
          }).join('');
      }).join('') +
      '<p class="power-hint">⚠ Bateria inchada não se carrega nem se ' +
      'mede sob carga: isole e descarte no ponto certo.</p>';
    ul.appendChild(pinLi);

    // registro
    var sess = document.createElement('li');
    sess.className = 'compat-head';
    sess.innerHTML = '<strong>Medições registradas (' + sum.count +
      (sum.count ? ' · ' + sum.ok + ' ok · ' + sum.suspeito +
        ' suspeita(s) · ' + sum.ruim + ' falha(s)' : '') + ')</strong>' +
      (ch.log.length ? '' : '<p class="power-hint">Nenhuma medição ainda — ' +
        'registre antes e depois do reparo p/ provar a carga.</p>');
    ul.appendChild(sess);
    ch.log.forEach(function (e, i) {
      var v = C.interpret(e);
      var li = document.createElement('li');
      li.className = 'compat-head';
      li.innerHTML = '<strong>' + esc(C.SOURCES[e.source].label) +
        '</strong> · ' + esc(C.SYMPTOMS[e.symptom]) +
        '<br><span class="meta">' + esc(e.when || '') +
        (e.vin ? ' · entrada ' + esc(e.vin) + ' V' : '') +
        (e.cc1 ? ' · CC1 ' + esc(e.cc1) + ' V' : '') +
        (e.battV ? ' · bateria ' + esc(e.battV) + ' V' : '') +
        (e.chargeA ? ' · carga ' + esc(e.chargeA) + ' A' : '') +
        ' → ' + esc(v.title) +
        (e.note ? ' · ' + esc(e.note) : '') + '</span>' +
        '<div class="compat-actions">' +
        '<button type="button" class="btn ch-del">Apagar</button></div>';
      li.querySelector('.ch-del').addEventListener('click', function () {
        ch.log.splice(i, 1); saveCharge(); renderList();
      });
      ul.appendChild(li);
    });
  }

  function renderList() {
    var ul = $('itemList'), b = state.board;
    $('partCount').textContent = b ? '(' + b.parts.length + ')' : '';
    $('netCount').textContent = b ? '(' + state.nets.length + ')' : '';
    // contagens das funções moram no título de cada janela
    // (syncWindowCounts), não mais em abas do Navegador (v25.14)
    renderListInto(ul, state.tab, $('listFilter').value);
    renderWindowLists();
    syncWindowCounts();
  }
  /* Uma lista por destino (v25.13): o Navegador mostra componentes/
   * redes e cada janela de ferramenta mostra a sua função, todas
   * atualizando juntas sem uma apagar a outra. */
  function renderListInto(ul, tab, qRaw) {
    var b = state.board;
    if (!ul) return;
    if (!b && tab !== 'compat' && tab !== 'toolbox' && tab !== 'workshop' && tab !== 'firmware' && tab !== 'chips' && tab !== 'powerup' && tab !== 'parttest' && tab !== 'charge') { ul.innerHTML = ''; return; }
    var q = String(qRaw || '').trim().toLowerCase();
    if (tab === 'power') { renderPowerList(ul, q); return; }
    if (tab === 'notes') { renderNotesList(ul, q); return; }
    if (tab === 'bench') { renderBenchList(ul, q); return; }
    if (tab === 'compare') { renderCompareList(ul, q); return; }
    if (tab === 'audit') { renderAuditList(ul, q); return; }
    if (tab === 'compat') { renderCompatList(ul, q); return; }
    if (tab === 'sectors') { renderSectorsList(ul, q); return; }
    if (tab === 'diagnosis') { renderDiagnosisList(ul, q); return; }
    if (tab === 'route') { renderRouteList(ul, q); return; }
    if (tab === 'toolbox') { renderToolboxList(ul, q); return; }
    if (tab === 'thermal') { renderThermalList(ul, q); return; }
    if (tab === 'workshop') { renderWorkshopList(ul, q); return; }
    if (tab === 'firmware') { renderFirmwareList(ul, q); return; }
    if (tab === 'chips') { renderChipsList(ul, q); return; }
    if (tab === 'powerup') { renderPowerupList(ul, q); return; }
    if (tab === 'parttest') { renderParttestList(ul, q); return; }
    if (tab === 'charge') { renderChargeList(ul, q); return; }
    var items = tab !== 'nets'
      ? b.parts.map(function (p, i) {
          return { label: p.name, cat: window.BoardAudit ? window.BoardAudit.classifyPart(p.name) : 'other',
                   meta: (window.BoardNotes.get(state.notes, 'part', p.name) ? '◆ nota · ' : '') + (p.value ? p.value + ' · ' : '') + p.side + ' · ' + partPins(i).length + ' pinos',
                   sel: i === state.selPart, act: function () { selectPart(i, true); } };
        })
      : state.nets.map(function (n) {
          return { label: n.name, meta: (window.BoardNotes.get(state.notes, 'net', n.name) ? '◆ nota · ' : '') + (isGroundNet(n.name) ? '⏚ GND · ' : isPowerNet(n.name) ? '⚡ alimentação · ' : '') + n.pins.length + ' pinos',
                   sel: n.name === state.selNet, act: function () { selectNet(n.name, true); } };
        });
    ul.innerHTML = '';
    if (tab !== 'nets' && window.BoardAudit) {
      var chips = document.createElement('li');
      chips.className = 'cmp-head';
      var cats = [{ id: 'all', label: 'Tudo', count: b.parts.length }]
        .concat(window.BoardAudit.categoryCounts(b));
      chips.innerHTML = '<div class="bench-chips">' + cats.map(function (c) {
        return '<button type="button" class="bench-chip' +
          (state.partCategory === c.id ? ' active' : '') +
          '" data-part-cat="' + c.id + '">' + esc(c.label) + ' (' + c.count + ')</button>';
      }).join('') + '</div>';
      chips.querySelectorAll('[data-part-cat]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          state.partCategory = btn.getAttribute('data-part-cat'); renderList();
        });
      });
      ul.appendChild(chips);
    }
    items.filter(function (it) {
        if (tab !== 'nets' && state.partCategory !== 'all' &&
            it.cat !== state.partCategory) return false;
        return !q || it.label.toLowerCase().indexOf(q) !== -1 ||
          it.meta.toLowerCase().indexOf(q) !== -1;
      })
      .slice(0, 800)
      .forEach(function (it) {
        var li = document.createElement('li');
        if (it.sel) li.className = 'selected';
        li.tabIndex = 0;
        li.innerHTML = '<span>' + esc(it.label) + '</span><span class="meta">' + esc(it.meta) + '</span>';
        li.addEventListener('click', it.act);
        li.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); it.act(); }
        });
        ul.appendChild(li);
      });
  }

  /* ---------- busca ---------- */
  function renderSearch() {
    var box = $('searchResults'), q = $('search').value.trim().toLowerCase();
    if (!state.board || q.length < 1) { box.hidden = true; return; }
    var out = [];
    state.board.parts.forEach(function (p, i) {
      var byName = p.name.toLowerCase().indexOf(q) !== -1;
      var byValue = window.BoardAudit && p.value &&
        window.BoardAudit.partMatchesValue(p, q);
      if (byName || byValue)
        out.push({ label: p.name,
          tag: 'componente' + (p.value ? ' · ' + p.value : '') +
            (window.BoardAudit ? ' · ' + window.BoardAudit.categoryLabel(
              window.BoardAudit.classifyPart(p.name)) : ''),
          cls: '', act: function () { selectPart(i, true); } });
    });
    state.nets.forEach(function (n) {
      if (n.name.toLowerCase().indexOf(q) !== -1)
        out.push({ label: n.name, tag: 'rede · ' + n.pins.length + ' pinos', cls: ' net',
                   act: function () { selectNet(n.name, true); } });
    });
    window.BoardNotes.list(state.notes).forEach(function (note) {
      if (window.BoardNotes.matches(note, q))
        out.push({ label: note.label, tag: '◆ nota · ' + note.text.slice(0, 28), cls: ' net',
                   act: function () { gotoNote(note); } });
    });
    out.sort(function (a, c) {
      return (a.label.toLowerCase() === q ? -1 : 0) - (c.label.toLowerCase() === q ? -1 : 0);
    });
    box.innerHTML = '';
    if (!out.length) {
      box.innerHTML = '<button type="button">Nada encontrado para “' + esc(q) + '”</button>';
    }
    out.slice(0, 30).forEach(function (it) {
      var btn = document.createElement('button');
      btn.type = 'button';
      var pos = it.label.toLowerCase().indexOf(q);
      var shown = pos >= 0
        ? esc(it.label.slice(0, pos)) + '<mark>' + esc(it.label.slice(pos, pos + q.length)) + '</mark>' + esc(it.label.slice(pos + q.length))
        : esc(it.label);
      btn.innerHTML = '<span>' + shown + '</span><span class="tag' + it.cls + '">' + esc(it.tag) + '</span>';
      btn.addEventListener('click', function () { box.hidden = true; it.act(); });
      box.appendChild(btn);
    });
    box.hidden = false;
  }

  /* ---------- carregar placa ---------- */
  function loadBoard(board, name) {
    state.board = board; state.fileName = name;
    state.bounds = computeBounds(board);
    state.side = 'top'; state.rotation = 0; state.mirror = false; syncRotationUI();
    state.selPart = -1; state.selPin = -1; state.selNet = ''; state.selKind = '';
    state.selRail = ''; state.allPower = false;
    state.sectorId = ''; state.sectorCache = null; state.sectorCacheBoard = null;
    state.routeFrom = ''; state.routeTo = ''; state.routeResult = null;
    state.calcResult = '';
    syncWindowButtons();
    state.measure = false; state.measurePins = [];
    var mb = $('measureBtn'); if (mb) mb.classList.remove('active');
    // caixa de cada componente a partir dos pinos (p/ peças sem p1/p2)
    // + índice de pinos por peça (desenho realista sem varrer a placa)
    board.parts.forEach(function (part) {
      part._bbox = null; part._pins = []; part._kind = null; part._volts = undefined;
    });
    board.pins.forEach(function (pin, pinIdx) {
      if (pin.part < 0 || !board.parts[pin.part]) return;
      board.parts[pin.part]._pins.push(pinIdx);
      var bb = board.parts[pin.part]._bbox;
      if (!bb) board.parts[pin.part]._bbox = { x1: pin.x, y1: pin.y, x2: pin.x, y2: pin.y };
      else {
        bb.x1 = Math.min(bb.x1, pin.x); bb.y1 = Math.min(bb.y1, pin.y);
        bb.x2 = Math.max(bb.x2, pin.x); bb.y2 = Math.max(bb.y2, pin.y);
      }
    });
    indexNets(); indexRails();
    state.pinByLabel = {};
    board.pins.forEach(function (pin, i) {
      if (pin.part >= 0 && board.parts[pin.part])
        state.pinByLabel[board.parts[pin.part].name + '.' + (pin.name || '?')] = i;
    });
    state.notesKey = window.BoardNotes.boardKey(name, board);
    // Migração v25.34: chave antiga (sem valores) -> nova, sem perder
    // notas/medições/checklist já salvos; move uma vez e apaga a antiga
    try {
      var legacyKey = window.BoardNotes.legacyBoardKey(name, board);
      if (legacyKey !== state.notesKey &&
          !localStorage.getItem(state.notesKey) &&
          localStorage.getItem(legacyKey)) {
        ['boardviewerplus.notes.', 'boardviewerplus.powerchecks.',
         'boardviewerplus.measurements.'].forEach(function (prefix) {
          var oldK = legacyKey.replace('boardviewerplus.notes.', prefix);
          var newK = state.notesKey.replace('boardviewerplus.notes.', prefix);
          var rawOld = localStorage.getItem(oldK);
          if (rawOld && !localStorage.getItem(newK)) {
            localStorage.setItem(newK, rawOld);
            localStorage.removeItem(oldK);
          }
        });
      }
    } catch (e) { /* migração é best-effort; abertura não pode cair */ }
    try { state.notes = window.BoardNotes.parse(localStorage.getItem(state.notesKey)); }
    catch (e) { state.notes = {}; }
    state.checksKey = state.notesKey.replace('boardviewerplus.notes.', 'boardviewerplus.powerchecks.');
    try {
      state.powerChecks = window.BoardPower
        ? window.BoardPower.sanitizeChecks(localStorage.getItem(state.checksKey)) : {};
    } catch (e) { state.powerChecks = {}; }
    state.measKey = state.notesKey.replace('boardviewerplus.notes.', 'boardviewerplus.measurements.');
    try { state.measurements = window.BoardBench ? window.BoardBench.parseMeasurements(localStorage.getItem(state.measKey)) : {}; }
    catch (e) { state.measurements = {}; }
    state.benchNet = ''; state.benchFrom = '';
    state.probeKey = state.notesKey.replace('boardviewerplus.notes.', 'boardviewerplus.probequeue.');
    state.probeIdx = 0;
    try {
      state.probeQueue = window.BoardProbe
        ? window.BoardProbe.sanitizeQueue(localStorage.getItem(state.probeKey)) : [];
    } catch (e) { state.probeQueue = []; }
    state.labQuery = ''; state.labDraft = ''; state.refDraft = '';
    state.refKey = state.notesKey.replace('boardviewerplus.notes.', 'boardviewerplus.reference.');
    try {
      state.reference = window.BoardLab
        ? window.BoardLab.sanitizeReference(localStorage.getItem(state.refKey)) : {};
    } catch (e) { state.reference = {}; }
    if (window.BoardNav) {
      if (!state.navHistory) state.navHistory = window.BoardNav.createHistory(100);
      state.navHistory.clear();
    }
    state.swapKey = state.notesKey.replace('boardviewerplus.notes.', 'boardviewerplus.swaplist.');
    try {
      state.swapList = window.BoardParts
        ? window.BoardParts.sanitizeSwapList(localStorage.getItem(state.swapKey)) : [];
    } catch (e) { state.swapList = []; }
    state.favKey = state.notesKey.replace('boardviewerplus.notes.', 'boardviewerplus.favorites.');
    try {
      state.favorites = window.BoardNav
        ? window.BoardNav.sanitizeFavorites(JSON.parse(localStorage.getItem(state.favKey) || '[]'))
        : [];
    } catch (e) { state.favorites = []; }
    // modelos compatíveis (v25.16): cadastro manual salvo por placa
    // (chave pelo código da placa quando o nome traz um)
    state.compatOnline = []; state.compatStatus = ''; state.compatBusy = false;
    state.compatDraftModel = ''; state.compatDraftNote = '';
    if (window.BoardCompat) {
      state.compatKey = window.BoardCompat.boardKey(
        window.BoardCompat.identify(name));
      try {
        state.compatStore = window.BoardCompat.sanitizeStore(
          localStorage.getItem(state.compatKey));
      } catch (e) {
        state.compatStore = { entries: [], hidden: [] };
      }
    }
    // diagnóstico + OS (v25.19): ficha e roteiro salvos por placa
    state.diagKey = state.notesKey.replace('boardviewerplus.notes.',
      'boardviewerplus.diagnosis.');
    try {
      state.diagCase = window.BoardDiagnosis
        ? window.BoardDiagnosis.sanitizeCase(
            JSON.parse(localStorage.getItem(state.diagKey) || 'null'))
        : { answers: {} };
    } catch (e) {
      state.diagCase = window.BoardDiagnosis
        ? window.BoardDiagnosis.sanitizeCase(null) : { answers: {} };
    }
    state.thermal.key = state.notesKey.replace('boardviewerplus.notes.',
      'boardviewerplus.thermal.');
    state.thermal.img = null; state.thermal.photoName = '';
    state.thermal.marking = false;
    try {
      var thSaved = JSON.parse(
        localStorage.getItem(state.thermal.key) || 'null');
      state.thermal.cfg = window.BoardThermal
        ? window.BoardThermal.sanitizeSettings(thSaved && thSaved.cfg)
        : null;
      state.thermal.spots = window.BoardThermal
        ? window.BoardThermal.sanitizeSpots(thSaved && thSaved.spots) : [];
    } catch (e) {
      state.thermal.cfg = window.BoardThermal
        ? window.BoardThermal.sanitizeSettings(null) : null;
      state.thermal.spots = [];
    }
    state.workshop.key = state.notesKey.replace('boardviewerplus.notes.',
      'boardviewerplus.workshop.history.');
    loadWorkshopStock();
    try {
      state.workshop.history = window.BoardWorkshop
        ? window.BoardWorkshop.sanitizeHistory(
            localStorage.getItem(state.workshop.key)) : [];
    } catch (e) { state.workshop.history = []; }
    state.firmware.key = state.notesKey.replace('boardviewerplus.notes.',
      'boardviewerplus.firmware.checks.');
    state.firmware.dump = null; state.firmware.dumpName = '';
    try {
      state.firmware.checks = window.BoardFirmware
        ? window.BoardFirmware.sanitizeChecks(
            localStorage.getItem(state.firmware.key)) : {};
    } catch (e) { state.firmware.checks = {}; }
    state.chips.key = state.notesKey.replace('boardviewerplus.notes.',
      'boardviewerplus.chips.checks.');
    try {
      state.chips.checks = window.BoardChips
        ? window.BoardChips.sanitizeChecks(
            localStorage.getItem(state.chips.key)) : {};
    } catch (e) { state.chips.checks = {}; }
    state.powerup.key = state.notesKey.replace('boardviewerplus.notes.',
      'boardviewerplus.powerup.');
    try {
      var puSaved = JSON.parse(localStorage.getItem(state.powerup.key) || 'null');
      state.powerup.checks = window.BoardPowerup
        ? window.BoardPowerup.sanitizeChecks(puSaved && puSaved.checks) : {};
      state.powerup.log = window.BoardPowerup
        ? window.BoardPowerup.sanitizeLog(puSaved && puSaved.log) : [];
    } catch (e) { state.powerup.checks = {}; state.powerup.log = []; }
    state.parttest.key = state.notesKey.replace('boardviewerplus.notes.',
      'boardviewerplus.parttest.');
    try {
      state.parttest.log = window.BoardPartTest
        ? window.BoardPartTest.sanitizeLog(
            localStorage.getItem(state.parttest.key)) : [];
    } catch (e) { state.parttest.log = []; }
    state.charge.key = state.notesKey.replace('boardviewerplus.notes.',
      'boardviewerplus.charge.');
    try {
      var chSaved = JSON.parse(localStorage.getItem(state.charge.key) || 'null');
      state.charge.checks = window.BoardCharge
        ? window.BoardCharge.sanitizeChecks(chSaved && chSaved.checks) : {};
      state.charge.log = window.BoardCharge
        ? window.BoardCharge.sanitizeLog(chSaved && chSaved.log) : [];
    } catch (e) { state.charge.checks = {}; state.charge.log = []; }
    state.routeKey = state.notesKey.replace('boardviewerplus.notes.',
      'boardviewerplus.routehistory.');
    try {
      state.routeHistory = window.BoardRoute
        ? window.BoardRoute.sanitizeHistory(
            localStorage.getItem(state.routeKey)) : [];
    } catch (e) { state.routeHistory = []; }
    renderFavorites(); syncNavButtons();
    state.partCategory = 'all'; state.auditCache = null;
    state.compareDiff = state.compareBoard && window.BoardCompare
      ? window.BoardCompare.compareBoards(board, state.compareBoard, name, state.compareName)
      : null;
    $('sideLabel').textContent = 'Topo';
    $('dropHint').style.display = 'none';
    $('fileInfo').textContent = name + ' — ' + board.format + ' · ' +
      board.parts.length + ' componentes · ' + board.pins.length + ' pinos';
    renderDetails(); renderList(); fit();
  }
  /* ---------- chave FZ/CAE (fica só neste navegador) ---------- */
  var pendingFile = null; // arquivo .fz esperando a chave ser salva
  function storedKey(name) {
    try { return localStorage.getItem('boardviewerplus.' + name) || ''; }
    catch (e) { return ''; }
  }
  function keyStatus(inputId, statusId, kind) {
    var el = $(statusId), raw = $(inputId).value.trim();
    if (!raw) { el.textContent = ''; el.className = 'key-status'; return true; }
    try {
      var key = window.BoardParser.parseFZKey(raw);
      var ok = window.BoardParser.checkFZKey(key, kind);
      el.textContent = ok ? '✔ 44 valores, paridade confere.'
        : '✖ 44 valores, mas a paridade não confere — chave errada ou incompleta.';
      el.className = 'key-status ' + (ok ? 'ok' : 'bad');
      return ok;
    } catch (e) {
      el.textContent = '✖ ' + e.message;
      el.className = 'key-status bad';
      return false;
    }
  }
  function openSettings() {
    $('fzKeyInput').value = storedKey('fzKey');
    $('caeKeyInput').value = storedKey('caeKey');
    keyStatus('fzKeyInput', 'fzKeyStatus', 'fz');
    keyStatus('caeKeyInput', 'caeKeyStatus', 'cae');
    $('settings').hidden = false;
    $('fzKeyInput').focus();
  }
  function closeSettings() { $('settings').hidden = true; }
  $('settingsBtn').addEventListener('click', openSettings);
  $('closeSettingsBtn').addEventListener('click', closeSettings);
  $('settings').addEventListener('click', function (e) {
    if (e.target === $('settings')) closeSettings();
  });
  $('fzKeyInput').addEventListener('input', function () {
    keyStatus('fzKeyInput', 'fzKeyStatus', 'fz');
  });
  $('caeKeyInput').addEventListener('input', function () {
    keyStatus('caeKeyInput', 'caeKeyStatus', 'cae');
  });
  $('saveKeysBtn').addEventListener('click', function () {
    var okFz = keyStatus('fzKeyInput', 'fzKeyStatus', 'fz');
    var okCae = keyStatus('caeKeyInput', 'caeKeyStatus', 'cae');
    if (!okFz || !okCae) {
      toast('Chave não salva: confira os valores marcados em vermelho.');
      return;
    }
    try {
      localStorage.setItem('boardviewerplus.fzKey', $('fzKeyInput').value.trim());
      localStorage.setItem('boardviewerplus.caeKey', $('caeKeyInput').value.trim());
    } catch (e) { /* navegador sem localStorage: vale só nesta sessão */ }
    closeSettings();
    toast('Chave salva neste navegador.', true);
    if (pendingFile) { var f = pendingFile; pendingFile = null; openFile(f); }
  });
  $('clearKeysBtn').addEventListener('click', function () {
    try {
      localStorage.removeItem('boardviewerplus.fzKey');
      localStorage.removeItem('boardviewerplus.caeKey');
    } catch (e) { /* idem */ }
    $('fzKeyInput').value = ''; $('caeKeyInput').value = '';
    keyStatus('fzKeyInput', 'fzKeyStatus', 'fz');
    keyStatus('caeKeyInput', 'caeKeyStatus', 'cae');
    toast('Chaves apagadas deste navegador.', true);
  });

  function openFile(file) {
    file.arrayBuffer().then(function (buf) {
      return window.BoardParser.parseBoardAsync(new Uint8Array(buf), file.name, {
        fzKey: storedKey('fzKey'), caeKey: storedKey('caeKey')
      });
    }).then(function (board) {
      pendingFile = null;
      loadBoard(board, file.name);
      toast('Arquivo aberto: ' + file.name + ' (' + board.format + ')', true);
    }).catch(function (e) {
      if (e && /^FZ_KEY_|^FZ_DECRYPT/.test(e.code || '')) {
        pendingFile = file;
        toast('Não consegui abrir “' + file.name + '”: ' + e.message,
          false, 'Colar a chave', openSettings);
      } else {
        toast('Não consegui abrir “' + file.name + '”: ' + e.message);
      }
    });
  }

  // Busca de boardview/esquemático baixa o arquivo e abre por aqui,
  // pelo mesmo caminho de um arquivo local (inclusive erro de chave .fz).
  window.__openBoardFile = openFile;

  // Vários arquivos de uma vez: o caso real é o conjunto ASC solto
  // (format.asc + pins.asc [+ nails.asc] na mesma pasta). Sem nenhum
  // .asc do conjunto, abre o primeiro e avisa que os outros ficaram.
  var ASC_SET = ['format.asc', 'pins.asc', 'nails.asc'];
  function openFiles(files) {
    files = Array.prototype.slice.call(files || []);
    if (!files.length) return;
    // Esquema elétrico (v25.17): PDF/imagem solto abre no painel do
    // esquema; boardview + PDF juntos abrem os dois, lado a lado.
    var schematic = files.filter(function (f) {
      return window.BoardSchematic &&
        window.BoardSchematic.isSchematicName(f.name);
    });
    if (schematic.length && window.__openSchematicFile) {
      window.__openSchematicFile(schematic[0]);
      files = files.filter(function (f) { return schematic.indexOf(f) === -1; });
      if (!files.length) return;
    }
    var asc = files.filter(function (f) {
      return ASC_SET.indexOf(f.name.toLowerCase()) !== -1;
    });
    if (!asc.length) {
      if (files.length > 1)
        toast('Você soltou ' + files.length + ' arquivos: abri o primeiro (' +
          files[0].name + '). Juntos só o conjunto ASC ' +
          '(format.asc + pins.asc + nails.asc) e boardview + esquema (PDF).', true);
      openFile(files[0]);
      return;
    }
    Promise.all(asc.map(function (f) {
      return f.arrayBuffer().then(function (buf) {
        return { name: f.name, bytes: new Uint8Array(buf) };
      });
    })).then(function (parts) {
      var board = window.BoardParser.parseASCSet(parts);
      var label = asc.map(function (f) { return f.name; }).join(' + ');
      pendingFile = null;
      loadBoard(board, label);
      toast('Conjunto ASC aberto: ' + label + ' (' + board.format + ')', true);
    }).catch(function (e) {
      toast('Não consegui abrir o conjunto ASC: ' + e.message);
    });
  }

  function setSide(side) {
    state.side = side;
    $('sideLabel').textContent = side === 'top' ? 'Topo' : 'Baixo';
    updateStatus();
  }

  /* ---------- eventos ---------- */
  $('fileInput').addEventListener('change', function (e) {
    openFiles(e.target.files);
    e.target.value = '';
  });
  // Desktop (Windows e AppImage/Linux iguais): diálogo nativo com
  // todas as extensões + abrir por argumento/duplo clique, caindo no
  // mesmo openFiles do arrastar e soltar.
  function desktopFiles(list) {
    return (list || []).map(function (f) { return new File([f.body], f.name); });
  }
  function openNativeDialog() {
    if (!window.bvDesktop || !window.bvDesktop.openDialog) { $('fileInput').click(); return; }
    window.bvDesktop.openDialog().then(function (files) {
      if (files && files.length) openFiles(desktopFiles(files));
    }).catch(function () { $('fileInput').click(); });
  }
  if (window.bvDesktop && window.bvDesktop.openDialog) {
    document.querySelectorAll('label[for="fileInput"]').forEach(function (label) {
      label.addEventListener('click', function (e) { e.preventDefault(); openNativeDialog(); });
    });
    if (window.bvDesktop.onOpenFiles)
      window.bvDesktop.onOpenFiles(function (files) { openFiles(desktopFiles(files)); });
    if (window.bvDesktop.onOpenDialogRequest)
      window.bvDesktop.onOpenDialogRequest(openNativeDialog);
  }
  $('demoBtn').addEventListener('click', function () {
    loadBoard(demoBoard(), 'placa-demo (embutida)');
    toast('Placa de demonstração carregada. Busque por U1 ou GND!', true);
  });
  // Atualização automática: checa ao abrir (uma vez), sem travar a
  // abertura nem reclamar offline (Configurações → Atualizações desliga).
  if (prefs.autoUpdate)
    setTimeout(function () { checkForUpdates(false); }, 2500);
  function fmtAngle(deg) {
    var a = window.BoardViewMath.normalizeAngle(deg);
    return (a % 1 ? a.toFixed(1).replace('.', ',') : String(a)) + '°';
  }
  function syncRotationUI() {
    var slider = $('rotSlider'), num = $('rotNum');
    if (slider) slider.value = state.rotation;
    if (num && document.activeElement !== num) num.value = Math.round(state.rotation * 10) / 10;
    document.querySelectorAll('[data-rot]').forEach(function (btn) {
      btn.classList.toggle('active',
        Math.abs(parseFloat(btn.getAttribute('data-rot')) - state.rotation) < 0.05);
    });
  }
  /* Gira p/ qualquer ângulo mantendo o centro da placa no mesmo ponto
   * da tela (seleção/mira/medição acompanham: tudo passa por orient()). */
  function setRotation(deg, refit) {
    var next = window.BoardViewMath.normalizeAngle(deg);
    if (state.board && state.bounds && !refit) {
      var c = { x: (state.bounds.minX + state.bounds.maxX) / 2,
                y: (state.bounds.minY + state.bounds.maxY) / 2 };
      var before = toScreen(c);
      state.rotation = next;
      var after = toScreen(c);
      state.ox += before.x - after.x; state.oy += before.y - after.y;
    } else state.rotation = next;
    syncRotationUI();
    if (refit) fit(); else draw();
    updateStatus();
  }
  function flipSide() {
    setSide(state.side === 'top' ? 'bottom' : 'top'); draw();
  }
  $('flipBtn').addEventListener('click', flipSide);
  $('rotateBtn').addEventListener('click', function () {
    setRotation(state.rotation + 90, true);
  });
  if ($('rotSlider')) $('rotSlider').addEventListener('input', function () {
    setRotation(parseFloat(this.value), false);
  });
  if ($('rotNum')) $('rotNum').addEventListener('change', function () {
    setRotation(parseFloat(String(this.value).replace(',', '.')), false);
  });
  document.querySelectorAll('[data-rot]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      closeMenus();
      setRotation(parseFloat(btn.getAttribute('data-rot')), false);
    });
  });
  if ($('rotReset')) $('rotReset').addEventListener('click', function () {
    state.mirror = false; setRotation(0, true);
  });
  $('fitBtn').addEventListener('click', fit);
  function setMeasure(on) {
    state.measure = on; state.measurePins = [];
    $('measureBtn').classList.toggle('active', on);
    toast(on ? 'Modo medir ligado: clique em dois pinos.' : 'Modo medir desligado.', true);
    draw();
  }
  $('measureBtn').addEventListener('click', function () { setMeasure(!state.measure); });
  /* ---------- exportação de bancada (v21) ----------
     PNG da vista/placa inteira, PDF (imagem + relatório), HTML
     imprimível, relatório TXT e CSVs (componentes/redes/pinos/BOM).
     A lógica pura fica em js/export.js (window.BoardExport). */
  function downloadBlob(name, blob) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function exportBase() {
    return window.BoardExport.fileBase(state.fileName);
  }
  function downloadText(name, text, type) {
    downloadBlob(name, new Blob(['\ufeff' + text],
      { type: (type || 'text/plain') + ';charset=utf-8' }));
  }
  function selectionLines() {
    var b = state.board, out = [];
    if (state.selPart >= 0 && b.parts[state.selPart]) {
      var part = b.parts[state.selPart];
      out.push('Componente ' + part.name +
        (part.value ? ' (' + part.value + ')' : '') + ' — lado ' +
        window.BoardExport.sideLabel(part.side) + ', ' +
        partPins(state.selPart).length + ' pinos');
      partPins(state.selPart).forEach(function (j) {
        var pin = b.pins[j];
        out.push('  ' + part.name + '.' + (pin.name || '?') + ' = ' +
          (pin.net || '(sem rede)'));
      });
    }
    if (state.selPin >= 0 && b.pins[state.selPin])
      out.push('Pino ' + pinLabel(state.selPin) + ' = ' +
        (b.pins[state.selPin].net || '(sem rede)'));
    if (state.selNet) {
      var net = state.nets.filter(function (n) {
        return n.name === state.selNet;
      })[0];
      out.push('Rede ' + state.selNet + (net
        ? ' — ' + net.pins.length + ' pinos: ' +
          net.pins.map(pinLabel).join(', ') : ''));
    }
    if (state.selRail) out.push('Rail destacado: ' + state.selRail);
    return out;
  }
  function reportData() {
    var b = state.board;
    return {
      fileName: state.fileName, format: b.format,
      when: new Date().toLocaleString('pt-BR'),
      side: state.side, rotation: state.rotation,
      counts: { parts: b.parts.length, pins: b.pins.length,
        nets: state.nets.length, nails: (b.nails || []).length },
      selection: selectionLines(),
      rails: state.rails.map(function (rail) {
        var chk = state.powerChecks[rail.name] || {};
        return { name: rail.name, group: rail.group,
          expected: rail.expected || '', pins: rail.pins.length,
          status: chk.status || '', measured: chk.measured || '' };
      }),
      notes: window.BoardNotes.list(state.notes).map(function (n) {
        return { kind: n.kind, kindLabel: window.BoardNotes.kindLabel(n.kind),
          label: n.label, text: n.text };
      })
    };
  }
  /* Compõe a imagem da placa: fundo, desenho atual e faixa de título
     (arquivo, lado, seleção, data) — pronta p/ mandar p/ cliente. */
  function composeBoardImage() {
    var headH = 44, out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height + headH;
    var c = out.getContext('2d');
    c.fillStyle = state.theme === 'classic' ? '#000' : '#101418';
    c.fillRect(0, 0, out.width, out.height);
    c.drawImage(canvas, 0, headH);
    c.fillStyle = '#f2f2f2';
    c.font = '700 17px system-ui, sans-serif';
    c.textBaseline = 'middle';
    var title = state.fileName + ' · lado ' +
      window.BoardExport.sideLabel(state.side) +
      (state.selNet ? ' · rede ' + state.selNet : '') +
      (state.selPart >= 0 && state.board.parts[state.selPart]
        ? ' · ' + state.board.parts[state.selPart].name : '');
    c.fillText(title, 14, headH / 2, Math.max(80, out.width - 230));
    c.fillStyle = '#9aa4ae';
    c.font = '13px system-ui, sans-serif';
    c.textAlign = 'right';
    c.fillText(new Date().toLocaleString('pt-BR'), out.width - 14, headH / 2);
    return out;
  }
  function withFullBoard(fn) {
    var saved = { scale: state.scale, ox: state.ox, oy: state.oy,
      fitScale: state.fitScale };
    fit(); // redesenha enquadrado
    try { fn(); } finally {
      state.scale = saved.scale; state.ox = saved.ox; state.oy = saved.oy;
      state.fitScale = saved.fitScale;
      draw();
    }
  }
  function exportPng(full) {
    var shot = function () {
      composeBoardImage().toBlob(function (blob) {
        if (!blob) { toast('Não consegui gerar o PNG.'); return; }
        downloadBlob(exportBase() + (full ? '-placa-inteira' : '-vista') +
          '-' + state.side + '.png', blob);
        toast('PNG exportado (' + (full ? 'placa inteira' : 'vista atual') +
          ', lado ' + window.BoardExport.sideLabel(state.side) + ').', true);
      }, 'image/png');
    };
    if (full) withFullBoard(shot); else shot();
  }
  function exportPdf() {
    withFullBoard(function () {
      var img = composeBoardImage();
      var dataUrl = img.toDataURL('image/jpeg', 0.88);
      var bin = atob(dataUrl.split(',')[1]);
      var jpeg = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) jpeg[i] = bin.charCodeAt(i);
      var pdf = window.BoardExport.buildPdf({
        lines: window.BoardExport.reportLines(reportData()),
        jpegBytes: jpeg, imageWidth: img.width, imageHeight: img.height
      });
      downloadBlob(exportBase() + '-relatorio.pdf',
        new Blob([pdf], { type: 'application/pdf' }));
      toast('PDF exportado: imagem da placa + relatório de reparo.', true);
    });
  }
  function exportHtml() {
    withFullBoard(function () {
      var html = window.BoardExport.reportHtml(reportData(),
        composeBoardImage().toDataURL('image/png'));
      downloadText(exportBase() + '-relatorio.html', html, 'text/html');
      toast('Relatório HTML exportado (abre no navegador, dá p/ imprimir).', true);
    });
  }
  var EXPORT_ACTIONS = {
    pngView: function () { exportPng(false); },
    pngFull: function () { exportPng(true); },
    pdf: exportPdf,
    html: exportHtml,
    txt: function () {
      downloadText(exportBase() + '-relatorio.txt',
        window.BoardExport.reportText(reportData()));
      toast('Relatório de reparo (.txt) exportado.', true);
    },
    csvParts: function () {
      downloadText(exportBase() + '-componentes.csv',
        window.BoardExport.partsCsv(state.board), 'text/csv');
      toast('Lista de componentes exportada (CSV).', true);
    },
    csvNets: function () {
      downloadText(exportBase() + '-redes.csv',
        window.BoardExport.netsCsv(state.board, state.nets), 'text/csv');
      toast('Lista de redes exportada (CSV).', true);
    },
    csvPins: function () {
      downloadText(exportBase() + '-pinos.csv',
        window.BoardExport.pinsCsv(state.board), 'text/csv');
      toast(state.board.pins.length + ' pinos exportados (CSV).', true);
    },
    csvBom: function () {
      downloadText(exportBase() + '-bom.csv',
        window.BoardExport.bomCsv(state.board), 'text/csv');
      toast('BOM agrupada por valor exportada (CSV).', true);
    },
    notes: exportNotes,
    brd2: function () {
      downloadText(exportBase() + '-convertido.brd',
        window.BoardConvert.toBRD2(state.board, state.fileName));
      toast('Convertido p/ BRD2 (.brd): abre no BoardViewer/OpenBoardView, com test points.', true);
    },
    bvr3: function () {
      downloadText(exportBase() + '-convertido.bvr',
        window.BoardConvert.toBVR3(state.board));
      toast('Convertido p/ BVR3 (.bvr), com nome de pino preservado.', true);
    },
    netlist: function () {
      downloadText(exportBase() + '.net',
        window.BoardConvert.toNetlist(state.board, state.fileName));
      toast('Netlist exportada: cada rede com seus pinos.', true);
    }
  };
  function runExport(kind) {
    if (!state.board) { toast('Abra uma placa primeiro.'); return; }
    if (EXPORT_ACTIONS[kind]) EXPORT_ACTIONS[kind]();
  }
  function openExport() {
    if (!state.board) { toast('Abra uma placa primeiro.'); return; }
    var info = $('exportInfo');
    if (info) info.textContent = state.fileName + ' · ' +
      state.board.parts.length + ' componentes · ' +
      state.board.pins.length + ' pinos · ' + state.nets.length +
      ' redes · lado ' + window.BoardExport.sideLabel(state.side) +
      (state.selNet ? ' · rede ' + state.selNet + ' destacada' : '');
    $('exportModal').hidden = false;
    var firstExp = $('exportModal').querySelector('[data-export]');
    if (firstExp) firstExp.focus(); // teclado já entra no modal (v25.34)
  }
  function closeExport() { $('exportModal').hidden = true; }
  $('exportBtn').addEventListener('click', openExport);
  $('closeExportBtn').addEventListener('click', closeExport);
  $('closeExportTopBtn').addEventListener('click', closeExport);
  $('exportModal').addEventListener('click', function (e) {
    if (e.target === $('exportModal')) closeExport();
  });
  document.querySelectorAll('[data-export]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      closeMenus(); closeExport();
      runExport(btn.getAttribute('data-export'));
    });
  });
  $('csvPartsBtn').addEventListener('click', function () { runExport('csvParts'); });
  $('csvNetsBtn').addEventListener('click', function () { runExport('csvNets'); });
  ['showLabels', 'showPins', 'showOther', 'showRatsnest', 'showPowerPath',
   'showPinNumbers', 'showSilk', 'showNotes', 'showVolts'].forEach(function (id) {
    $(id).addEventListener('change', function () {
      prefs[CHECK_PREFS[id]] = this.checked; savePrefs(); syncPrefsUI(); draw();
    });
  });
  $('showCrosshair').addEventListener('change', function () { setCrosshair(this.checked); });
  initPrefsUI();
  applyPrefs(false);
  $('boardTheme').addEventListener('change', function () {
    setPref('boardTheme', this.value);
  });
  $('tabParts').addEventListener('click', function () { setTab('parts'); });
  $('tabNets').addEventListener('click', function () { setTab('nets'); });
  // Alimentações/Bancada/Notas/Comparar/Auditoria não são mais abas
  // do Navegador (v25.14): abrem pela barra de ferramentas/menus/
  // atalhos, cada uma na sua janela (v25.13).
  $('compareInput').addEventListener('change', function (e) {
    openCompareFile(e.target.files[0]); e.target.value = '';
  });
  /* Navegador (componentes/redes) continua no painel esquerdo;
   * Alimentações/Bancada/Notas/Comparar/Auditoria abrem em janela
   * própria — setTab continua sendo a porta de entrada de tudo
   * (menus, atalhos e cliques internos), sem perder o que já tinha. */
  function setTab(tab) {
    if (window.BoardWindows && window.BoardWindows.isWindowTab(tab)) {
      openWindow(tab);
      return;
    }
    state.tab = tab;
    $('tabParts').classList.toggle('active', tab === 'parts');
    $('tabNets').classList.toggle('active', tab === 'nets');
    renderList();
  }

  /* ---------- janelas de ferramentas (v25.13) ----------
   * Pedido do Erick: as opções que ficavam escondidas nas abas do
   * Navegador e só no Inspetor ganham janela própria, com botão na
   * barra de ferramentas. Janela flutuante: arrasta pelo título,
   * redimensiona pelo canto, fecha no × ou no botão da barra,
   * posição/tamanho/aberta ficam salvos entre sessões. Várias
   * abertas ao mesmo tempo, cada uma com sua lista e seu filtro.
   * Procurar boardview, Exportar e Configurações já eram janelas
   * (modais) com botão na barra e continuam assim. */
  var winLayout = null, winEls = {};
  function windowOpen(id) {
    return !!(winLayout && winLayout[id] && winLayout[id].open);
  }
  function saveWinLayout() {
    try {
      localStorage.setItem('boardviewerplus.windows', JSON.stringify(winLayout));
    } catch (e) { /* vale só nesta sessão */ }
  }
  function syncWindowButtons() {
    if (!window.BoardWindows) return;
    document.querySelectorAll('[data-window]').forEach(function (btn) {
      var id = btn.getAttribute('data-window');
      var on = windowOpen(id) || (id === 'power' && state.allPower);
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', windowOpen(id) ? 'true' : 'false');
    });
    document.querySelectorAll('[data-window-check]').forEach(function (item) {
      var on = windowOpen(item.getAttribute('data-window-check'));
      var tick = item.querySelector('.tick');
      if (tick) tick.textContent = on ? '✓' : '';
      item.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    var nav = $('navigatorBtn');
    if (nav) nav.classList.toggle('active',
      typeof panelVisible === 'function' && panelVisible('left'));
  }
  function syncWindowCounts() {
    var b = state.board;
    var counts = {
      power: b ? '(' + state.rails.length + ')' : '',
      bench: b && window.BoardBench
        ? '(' + window.BoardBench.listMeasurements(state.measurements).length + ')' : '',
      notes: b ? '(' + window.BoardNotes.list(state.notes).length + ')' : '',
      compare: state.compareDiff
        ? '(' + state.compareDiff.summary.totalDiffs + ')' : '',
      compat: b && window.BoardCompat
        ? '(' + compatAnalysis().entries.length + ')' : '',
      sectors: b && window.BoardSectors
        ? '(' + sectorAnalysis().detected.length + ')' : '',
      diagnosis: b && state.diagCase && state.diagCase.symptom
        ? '(' + (function () {
            var pl = diagPlan();
            if (!pl) return '';
            var pr = window.BoardDiagnosis.progress(state.diagCase, pl);
            return pr.done + '/' + pr.total;
          })() + ')' : '',
      route: b && state.routeResult && state.routeResult.ok
        ? '(' + state.routeResult.hops + ' elos)' : '',
      toolbox: b ? '(' + toolboxMatches().filter(function (m) {
        return m.score > 0; }).length + ' conectores)' : '',
      thermal: b && state.thermal.spots.length
        ? '(' + state.thermal.spots.length + ' pontos)' : '',
      workshop: window.BoardWorkshop
        ? '(' + window.BoardWorkshop.stockSummary(state.workshop.stock).items +
          ' estoque' + (b && state.workshop.history.length
            ? ' · ' + state.workshop.history.length + ' trocas' : '') + ')' : '',
      firmware: b && window.BoardFirmware
        ? '(' + window.BoardFirmware.findChips(b).length + ' chip(s))' : '',
      chips: b && window.BoardChips
        ? '(' + window.BoardChips.scanBoard(b).length + ' CI(s))' : '',
      powerup: state.powerup.log.length
        ? '(' + state.powerup.log.length + ' leitura(s))' : '',
      parttest: state.parttest.log.length
        ? '(' + state.parttest.log.length + ' teste(s))' : '',
      charge: state.charge.log.length
        ? '(' + state.charge.log.length + ' medição(ões))' : '',
      audit: ''
    };
    if (b) {
      var au = auditOf();
      counts.audit = au ? '(' + (au.summary.errors + au.summary.warnings) + ')' : '';
    }
    Object.keys(counts).forEach(function (id) {
      var el = winEls[id];
      if (el) el.count.textContent = counts[id];
    });
    var insp = winEls.inspector;
    if (insp) insp.count.textContent = state.board && state.selPart >= 0
      ? '· ' + state.board.parts[state.selPart].name
      : state.selNet ? '· ' + state.selNet : '';
  }
  function applyWinRect(id) {
    var el = winEls[id], w = winLayout[id];
    if (!el || !w) return;
    // exibição sempre dentro da tela; o tamanho SALVO não encolhe
    // junto se a janela do app ficar pequena por um tempo
    var r = window.BoardWindows.clampRect(w, window.innerWidth, window.innerHeight);
    el.win.style.left = r.x + 'px';
    el.win.style.top = r.y + 'px';
    el.win.style.width = r.width + 'px';
    el.win.style.height = r.height + 'px';
    el.win.style.zIndex = String(60 + w.z);
    el.win.classList.toggle('front',
      window.BoardWindows.frontOpen(winLayout) === id);
  }
  function renderWindowLists() {
    if (!window.BoardWindows || !winLayout) return;
    window.BoardWindows.DEFS.forEach(function (d) {
      if (!d.tab || !windowOpen(d.id)) return;
      var el = winEls[d.id];
      if (!el || !el.ul) return;
      // não apaga o que a pessoa está digitando dentro da janela
      // (medição, sonda, nota): o filtro é a exceção, ele fica fora
      // da lista e é ele quem pede a atualização
      var a = document.activeElement;
      if (a && el.win.contains(a) && !a.classList.contains('win-filter') &&
          (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' ||
           a.tagName === 'SELECT')) return;
      renderListInto(el.ul, d.tab, el.filter ? el.filter.value : '');
    });
  }
  function openWindow(id) {
    if (!window.BoardWindows || !winLayout || !winLayout[id]) return;
    winLayout[id].open = true;
    window.BoardWindows.bringToFront(winLayout, id);
    var rect = window.BoardWindows.clampRect(winLayout[id],
      window.innerWidth, window.innerHeight);
    Object.assign(winLayout[id], rect);
    var el = winEls[id];
    if (el) el.win.hidden = false;
    if (id === 'inspector') moveInspector(true);
    window.BoardWindows.DEFS.forEach(function (d) { applyWinRect(d.id); });
    saveWinLayout();
    syncWindowButtons();
    renderList();
  }
  function closeWindow(id) {
    if (!winLayout || !winLayout[id]) return;
    winLayout[id].open = false;
    var el = winEls[id];
    if (el) el.win.hidden = true;
    if (id === 'inspector') moveInspector(false);
    window.BoardWindows.DEFS.forEach(function (d) { applyWinRect(d.id); });
    saveWinLayout();
    syncWindowButtons();
  }
  function toggleWindow(id) {
    if (windowOpen(id)) closeWindow(id); else openWindow(id);
  }
  /* O Inspetor é o mesmo painel de detalhes de sempre (ficha, volts,
   * Pin | Netname, nota): na janela ele mora dentro dela; fechando,
   * volta p/ o painel direito, sem duplicar nem perder estado. */
  function moveInspector(toWindow) {
    var panel = $('pinPanel'), ph = $('inspectorPlaceholder');
    if (!panel) return;
    if (toWindow && winEls.inspector) {
      winEls.inspector.body.appendChild(panel);
      if (ph) ph.hidden = false;
    } else {
      var scroll = document.querySelector('#panelRight .panel-scroll');
      if (scroll) scroll.insertBefore(panel, ph ? ph.nextSibling : scroll.firstChild);
      if (ph) ph.hidden = true;
    }
  }
  function resetWindows() {
    if (!window.BoardWindows) return;
    var fresh = window.BoardWindows.sanitizeLayout(null,
      window.innerWidth, window.innerHeight);
    window.BoardWindows.DEFS.forEach(function (d) {
      fresh[d.id].open = windowOpen(d.id); // mantém quem está aberta
    });
    winLayout = fresh;
    window.BoardWindows.DEFS.forEach(function (d) { applyWinRect(d.id); });
    saveWinLayout();
    syncWindowButtons();
    toast('Janelas restauradas p/ posição e tamanho padrão.', true);
  }
  function initWindows() {
    if (!window.BoardWindows) return;
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem('boardviewerplus.windows') || 'null'); }
    catch (e) { raw = null; }
    winLayout = window.BoardWindows.sanitizeLayout(raw,
      window.innerWidth, window.innerHeight);
    window.BoardWindows.DEFS.forEach(function (d) {
      var win = document.createElement('section');
      win.className = 'win';
      win.id = 'win-' + d.id;
      win.setAttribute('role', 'dialog');
      win.setAttribute('aria-label', 'Janela: ' + d.title);
      win.hidden = !winLayout[d.id].open;
      win.innerHTML =
        '<div class="win-head" title="Arraste p/ mover · duplo clique volta ao padrão">' +
          '<span class="win-icon" aria-hidden="true">' + d.icon + '</span>' +
          '<span class="win-title">' + d.title +
            ' <span class="win-count"></span></span>' +
          '<button class="win-close" type="button" aria-label="Fechar janela ' +
            d.title + '" title="Fechar (Esc fecha a da frente)">×</button>' +
        '</div><div class="win-body"></div>';
      document.body.appendChild(win);
      var body = win.querySelector('.win-body');
      var entry = { win: win, body: body,
                    count: win.querySelector('.win-count'),
                    filter: null, ul: null };
      if (d.tab) {
        var filter = document.createElement('input');
        filter.type = 'search';
        filter.className = 'list-filter win-filter';
        filter.placeholder = 'Filtrar…';
        filter.setAttribute('aria-label', 'Filtrar ' + d.title);
        filter.addEventListener('input', renderList);
        var ul = document.createElement('ul');
        ul.className = 'item-list';
        body.appendChild(filter);
        body.appendChild(ul);
        entry.filter = filter; entry.ul = ul;
      }
      winEls[d.id] = entry;
      win.querySelector('.win-close').addEventListener('click', function () {
        closeWindow(d.id);
      });
      win.addEventListener('pointerdown', function () {
        if (!windowOpen(d.id)) return;
        window.BoardWindows.bringToFront(winLayout, d.id);
        window.BoardWindows.DEFS.forEach(function (x) { applyWinRect(x.id); });
        saveWinLayout();
      });
      // arrastar pelo título
      var head = win.querySelector('.win-head');
      head.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        if (e.target.closest('.win-close')) return;
        e.preventDefault();
        var startX = e.clientX, startY = e.clientY;
        var orig = { x: winLayout[d.id].x, y: winLayout[d.id].y };
        document.body.classList.add('dragging-window');
        try { head.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
        function onMove(ev) {
          var rect = window.BoardWindows.clampRect({
            x: orig.x + ev.clientX - startX,
            y: orig.y + ev.clientY - startY,
            width: winLayout[d.id].width, height: winLayout[d.id].height
          }, window.innerWidth, window.innerHeight);
          winLayout[d.id].x = rect.x; winLayout[d.id].y = rect.y;
          applyWinRect(d.id);
        }
        function onUp() {
          head.removeEventListener('pointermove', onMove);
          head.removeEventListener('pointerup', onUp);
          head.removeEventListener('pointercancel', onUp);
          document.body.classList.remove('dragging-window');
          saveWinLayout(); // lembra a posição entre sessões
        }
        head.addEventListener('pointermove', onMove);
        head.addEventListener('pointerup', onUp);
        head.addEventListener('pointercancel', onUp);
      });
      head.addEventListener('dblclick', function (e) {
        if (e.target.closest('.win-close')) return;
        Object.assign(winLayout[d.id], window.BoardWindows.defaultRect(
          d.id, window.innerWidth, window.innerHeight));
        applyWinRect(d.id);
        saveWinLayout();
      });
      // redimensionar pelo canto (CSS resize) e lembrar o tamanho
      if (window.ResizeObserver) {
        var saveTimer = null;
        new ResizeObserver(function () {
          if (win.hidden) return;
          var w = Math.round(win.offsetWidth), h = Math.round(win.offsetHeight);
          if (!w || !h) return;
          if (w === winLayout[d.id].width && h === winLayout[d.id].height) return;
          // encolheu só p/ caber na tela pequena: não sobrescreve o salvo
          var clamped = window.BoardWindows.clampRect(winLayout[d.id],
            window.innerWidth, window.innerHeight);
          if (w === clamped.width && h === clamped.height) return;
          winLayout[d.id].width = w; winLayout[d.id].height = h;
          clearTimeout(saveTimer);
          saveTimer = setTimeout(saveWinLayout, 250);
        }).observe(win);
      }
      applyWinRect(d.id);
    });
    if (windowOpen('inspector')) moveInspector(true);
    document.querySelectorAll('[data-window]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        closeMenus();
        toggleWindow(btn.getAttribute('data-window'));
      });
    });
    document.querySelectorAll('[data-window-check]').forEach(function (item) {
      item.addEventListener('click', function () {
        toggleWindow(item.getAttribute('data-window-check'));
        syncWindowButtons();
      });
    });
    document.querySelectorAll('[data-reset-windows]').forEach(function (item) {
      item.addEventListener('click', function () { closeMenus(); resetWindows(); });
    });
    var navBtn = $('navigatorBtn');
    if (navBtn) navBtn.addEventListener('click', function () {
      togglePanel('left'); syncWindowButtons();
    });
    var backBtn = $('inspectorBackBtn');
    if (backBtn) backBtn.addEventListener('click', function () {
      closeWindow('inspector');
    });
    syncWindowButtons();
  }
  $('listFilter').addEventListener('input', renderList);
  if ($('navBackBtn')) $('navBackBtn').addEventListener('click', navBack);
  if ($('navFwdBtn')) $('navFwdBtn').addEventListener('click', navForward);
  if ($('favBtn')) $('favBtn').addEventListener('click', toggleFavoriteCurrent);
  $('search').addEventListener('input', renderSearch);
  $('search').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      var first = $('searchResults').querySelector('button');
      if (first) first.click();
    }
    if (e.key === 'Escape') $('searchResults').hidden = true;
  });
  document.addEventListener('click', function (e) {
    if (!$('searchResults').contains(e.target) && e.target !== $('search'))
      $('searchResults').hidden = true;
  });

  // arrastar e soltar
  ['dragenter', 'dragover'].forEach(function (ev) {
    document.addEventListener(ev, function (e) { e.preventDefault(); document.body.classList.add('dragover'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    document.addEventListener(ev, function (e) { e.preventDefault(); document.body.classList.remove('dragover'); });
  });
  document.addEventListener('drop', function (e) {
    if (e.dataTransfer.files && e.dataTransfer.files.length)
      openFiles(e.dataTransfer.files);
  });

  // pan / zoom / clique
  var drag = null;
  canvas.addEventListener('pointerdown', function (e) {
    var r0 = canvas.getBoundingClientRect();
    var rotating = e.altKey || e.button === 1; // Alt+arrastar / botão do meio gira (v25)
    if (e.button === 1) e.preventDefault(); // sem autoscroll do navegador
    drag = { x: e.clientX, y: e.clientY, ox: state.ox, oy: state.oy, moved: false,
             rotating: rotating, rot0: state.rotation,
             cx: r0.left + r0.width / 2, cy: r0.top + r0.height / 2 };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', function (e) {
    var rr = canvas.getBoundingClientRect();
    state.mouseScreen = { x: e.clientX - rr.left, y: e.clientY - rr.top };
    scheduleCrosshair();
    if (state.board && state.bounds) {
      state.mouse = screenToWorld(state.mouseScreen.x, state.mouseScreen.y);
      updateStatus();
    }
    if (!drag) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (drag.rotating) {
      var delta = window.BoardViewMath.dragAngleDelta(
        drag.cx, drag.cy, drag.x, drag.y, e.clientX, e.clientY);
      // Shift encaixa de 15 em 15°
      var target = drag.rot0 + delta;
      if (e.shiftKey) target = Math.round(target / 15) * 15;
      setRotation(target, false);
      return;
    }
    state.ox = drag.ox + dx; state.oy = drag.oy + dy;
    draw();
  });
  canvas.addEventListener('pointerleave', function () {
    state.mouse = null;
    state.mouseScreen = null;
    scheduleCrosshair();
    var el = $('sbCoords'); if (el) el.textContent = 'X — · Y —';
  });
  canvas.addEventListener('pointerup', function (e) {
    canvas.classList.remove('dragging');
    if (drag && !drag.moved && !drag.rotating && state.board) pick(e);
    drag = null;
    if (e.pointerType === 'touch') { state.mouseScreen = null; scheduleCrosshair(); }
  });
  canvas.addEventListener('pointercancel', function () {
    canvas.classList.remove('dragging');
    drag = null;
    state.mouseScreen = null;
    scheduleCrosshair();
  });
  function pick(e) {
    var r = canvas.getBoundingClientRect();
    var mx = e.clientX - r.left, my = e.clientY - r.top;
    if (state.thermal.marking && window.BoardThermal) {
      var world0 = screenToWorld(mx, my);
      var added = window.BoardThermal.addSpot(state.thermal.spots,
        world0.x, world0.y, state.side);
      state.thermal.spots = added.spots;
      saveThermal(); draw(); renderList();
      var near0 = window.BoardThermal.nearest(state.board,
        world0.x, world0.y, state.side, 3);
      toast('Ponto ' + (added.index + 1) + ' marcado' +
        (near0.parts.length
          ? ' — peça mais perto: ' + near0.parts[0].name +
            (near0.parts[0].inside ? ' (ponto dentro dela)' : '')
          : '') + '. Clique de novo p/ outro, Esc p/ parar.', true);
      return;
    }
    // área de clique maior que a bolinha desenhada (máx. 13px), p/ seguir fácil
    var best = -1, bestD = 18;
    state.board.pins.forEach(function (pin, i) {
      if (!visibleSide(pin.side)) return;
      var s = toScreen(pin), d = Math.hypot(s.x - mx, s.y - my);
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best >= 0) {
      if (state.measure) {
        if (state.measurePins.length >= 2) state.measurePins = [];
        state.measurePins.push(best);
        selectPin(best, false);
        if (state.measurePins.length === 2)
          toast('Distância ' + pinLabel(state.measurePins[0]) + ' ↔ ' +
            pinLabel(state.measurePins[1]) + ': ' +
            fmtDist(state.board.pins[state.measurePins[0]], state.board.pins[state.measurePins[1]]), true);
        draw();
        return;
      }
      selectPin(best, false); return;
    }
    // componente sob o cursor: converte o clique p/ o mundo e testa a
    // caixa da peça — exato em qualquer ângulo/flip/espelho (v25)
    var world = screenToWorld(mx, my);
    var padW = 6 / state.scale;
    var bestPart = -1, bestArea = Infinity;
    state.board.parts.forEach(function (part, i) {
      if (!visibleSide(part.side)) return;
      var box = window.BoardViewMath.partBox(part); if (!box) return;
      if (!window.BoardViewMath.pointInBox(world, box, padW)) return;
      var area = (box.x2 - box.x1 + padW * 2) * (box.y2 - box.y1 + padW * 2);
      if (area < bestArea) { bestArea = area; bestPart = i; }
    });
    if (bestPart >= 0) selectPart(bestPart, false);
    else clearSelection();
  }
  function zoomAt(mx, my, factor) {
    var ns = Math.min(5, Math.max(0.0005, state.scale * factor));
    var k = ns / state.scale;
    state.ox = mx - (mx - state.ox) * k;
    state.oy = my - (my - state.oy) * k;
    state.scale = ns;
    draw();
  }
  canvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    var r = canvas.getBoundingClientRect();
    state.mouseScreen = { x: e.clientX - r.left, y: e.clientY - r.top };
    var zoomIn = (e.deltaY < 0) !== prefs.invertZoom;
    var step = Math.pow(1.15, prefs.zoomSpeed);
    var zx = prefs.zoomCursor ? state.mouseScreen.x : r.width / 2;
    var zy = prefs.zoomCursor ? state.mouseScreen.y : r.height / 2;
    zoomAt(zx, zy, zoomIn ? step : 1 / step);
    if (state.board && state.bounds) {
      state.mouse = screenToWorld(state.mouseScreen.x, state.mouseScreen.y);
      updateStatus();
    }
    scheduleCrosshair();
  }, { passive: false });
  $('zoomIn').addEventListener('click', function () {
    var r = canvas.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1.3);
  });
  $('zoomOut').addEventListener('click', function () {
    var r = canvas.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1 / 1.3);
  });

  /* ---------- atalhos estilo BoardViewer/OpenBoardView (v25) ----------
   * Padrão do OpenBoardView (KeyBindings.cpp): Ctrl+O abrir, Ctrl+F ou
   * / buscar, Espaço virar, R/. girar, WASD mover, X centrar, +/− zoom,
   * Esc limpar, I painel de info, L lista de redes, P pinos, M espelho.
   * Conflitos com atalhos que já existiam aqui, resolvidos sem quebrar:
   *  F era filtro de alimentações -> F vira o lado (BoardViewer) e
   *    Shift+F alterna o filtro primárias/secundárias;
   *  M era medir -> continua medir; espelho ficou no Shift+M;
   *  P era alimentações -> continua; pinos liga/desliga no Shift+P;
   *  K era checklist -> continua; lista de componentes no Shift+K
   *    (e L abre redes, 1–7 trocam de aba);
   *  , era configurações -> continua (Ctrl+, também); girar fino em
   *    [ ] (±15°) e Shift+[ ] (±1°), Shift+R gira −90°. */
  function focusSearch() {
    closeMenus();
    ensurePanel('left');
    var input = $('search');
    input.focus(); input.select();
    if (input.value) renderSearch();
  }
  var MODAL_IDS = ['helpModal', 'prefsModal', 'exportModal',
    'fileSearchModal', 'libraryModal', 'settings'];
  function openModals() {
    return MODAL_IDS.filter(function (id) {
      var m = $(id); return m && !m.hidden;
    });
  }
  document.addEventListener('keydown', function (e) {
    var key = e.key.toLowerCase();
    var modals = openModals();
    if (modals.length) {
      // modal aberto captura o teclado: atalho da placa não vaza p/
      // trás dele (F virava o lado com Configurações abertas) e
      // Ctrl+E não empilha outro modal. Tab/digitação seguem normais;
      // Espaço num botão do modal ativa o botão (comportamento nativo).
      if (key === 'escape') {
        e.preventDefault();
        $(modals[modals.length - 1]).hidden = true; // só a camada da frente
      } else if ((e.ctrlKey || e.metaKey) && key === 'q') {
        e.preventDefault(); window.close();
      }
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      switch (key) {
        case 'f': e.preventDefault(); focusSearch(); break;   // BoardViewer: buscar
        case 'o': e.preventDefault(); openNativeDialog(); break;
        case 'e': e.preventDefault(); openExport(); break;
        case ',': e.preventDefault(); if (window.__openPrefs) window.__openPrefs(); break;
        case 'q': e.preventDefault(); window.close(); break;  // desktop: fechar
        case '+': case '=': e.preventDefault(); $('zoomIn').click(); break;
        case '-': e.preventDefault(); $('zoomOut').click(); break;
        case '0': e.preventDefault(); fit(); break;
      }
      return; // Ctrl+K (procurar boardview) fica no file-search.js
    }
    if (e.altKey) {
      // Alt+←/→: histórico de seleção, estilo navegador (v25.03)
      if (key === 'arrowleft') { e.preventDefault(); navBack(); }
      else if (key === 'arrowright') { e.preventDefault(); navForward(); }
      return;
    }
    var tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' ||
        e.target.isContentEditable) {
      // v25.31: F1–F9 não digitam nada — funcionam mesmo com o foco
      // num campo (antes F2 na busca não abria a janela Carga).
      if (!/^f[1-9]$/.test(key)) {
        if (key === 'escape') e.target.blur();
        return;
      }
    }
    var step = e.shiftKey ? 180 : 60;
    switch (key) {
      case ' ':
        if (tag === 'button' || tag === 'a' ||
            (e.target.getAttribute && e.target.getAttribute('role') === 'button'))
          return; // Espaço ativa o elemento focado (nativo)
        e.preventDefault(); flipSide(); break;
      case 'f':
        if (e.shiftKey) {
          var cats = window.BoardPower.CATEGORIES.map(function (c) { return c.id; });
          setPowerFilter(cats[(cats.indexOf(state.powerFilter) + 1) % cats.length]);
        } else flipSide();
        break;
      case 'r': setRotation(state.rotation + (e.shiftKey ? -90 : 90), true); break;
      case '.': setRotation(state.rotation + 90, true); break;
      case '[': setRotation(state.rotation - (e.shiftKey ? 1 : 15), false); break;
      case ']': setRotation(state.rotation + (e.shiftKey ? 1 : 15), false); break;
      case '{': setRotation(state.rotation - 1, false); break;
      case '}': setRotation(state.rotation + 1, false); break;
      case 'm':
        if (e.shiftKey) { state.mirror = !state.mirror; draw(); updateStatus();
          toast(state.mirror ? 'Vista espelhada (Shift+M desfaz).' : 'Espelho desligado.', true); }
        else setMeasure(!state.measure);
        break;
      case 'p':
        if (e.shiftKey) {
          var pinsBox = $('showPins');
          pinsBox.checked = !pinsBox.checked;
          pinsBox.dispatchEvent(new Event('change'));
        } else setAllPower(!state.allPower);
        break;
      case 't':
        if (e.shiftKey) toggleSwapCurrent(); else setPowerView('tree');
        break;
      case 'k':
        if (e.shiftKey) setTab('parts'); else setPowerView('check');
        break;
      case 'g': setPowerView('diag'); break;
      case 'l': setTab('nets'); break;
      case 'i': toggleWindow('inspector'); break;
      case 'c': setCrosshair(!state.crosshair); break;
      case 'n': focusNoteEditor(); break;
      case 'h': toggleFavoriteCurrent(); break;
      case 'b': setTab('bench'); break;
      case 'y': setTab('bench'); { var pi = document.querySelector('#probeInput'); if (pi) pi.focus(); } break; // Modo Sonda (v25.11)
      case 'v': setTab('compare'); break;
      case 'u': setTab('audit'); break;
      case 'j': setTab('compat'); break;
      case 'o': setTab('sectors'); break;
      case 'q': setTab('diagnosis'); break;
      case 'z': setTab('route'); break;
      case 'f9': e.preventDefault(); setTab('toolbox'); break;
      case 'f8': e.preventDefault(); setTab('thermal'); break;
      case 'f7': e.preventDefault(); setTab('workshop'); break;
      case 'f6': e.preventDefault(); setTab('firmware'); break;
      case 'f5': e.preventDefault(); setTab('chips'); break;
      case 'f4': e.preventDefault(); setTab('powerup'); break;
      case 'f3': e.preventDefault(); setTab('parttest'); break;
      case 'f2': e.preventDefault(); setTab('charge'); break;
      case ',': if (window.__openPrefs) window.__openPrefs(); break;
      case 'x': case 'home': case '0': fit(); break;
      case '/': e.preventDefault(); focusSearch(); break;
      case '?': openHelp(); break;
      case 'f1': e.preventDefault(); openHelp(); break;
      case 'escape': {
        // Menu aberto: Esc fecha só o menu, não a janela junto.
        if (document.querySelector('.menu-drop:not([hidden])')) {
          closeMenus();
          break;
        }
        // Esquema aberto: Esc volta p/ só a placa (v25.21 — antes
        // o Esc não fechava o esquema, só limpava a seleção).
        if (window.__schematicMode && window.__schematicMode() !== 'board' &&
            window.__setSchematicMode) {
          window.__setSchematicMode('board');
          break;
        }
        if (state.thermal.marking) {
          state.thermal.marking = false; renderList(); draw(); break;
        }
        var frontWin = window.BoardWindows
          ? window.BoardWindows.frontOpen(winLayout || {}) : null;
        if (frontWin) { closeWindow(frontWin); break; }
        document.body.classList.remove('show-left-mobile', 'show-right-mobile');
        syncMenuChecks();
        state.measurePins = []; clearSelection();
        break;
      }
      case 'w': case 'arrowup': e.preventDefault(); state.oy += step; draw(); break;
      case 's': case 'arrowdown': e.preventDefault(); state.oy -= step; draw(); break;
      case 'a': case 'arrowleft': e.preventDefault(); state.ox += step; draw(); break;
      case 'd': case 'arrowright': e.preventDefault(); state.ox -= step; draw(); break;
      case 'pageup': $('zoomIn').click(); break;
      case 'pagedown': $('zoomOut').click(); break;
      case '+': case '=': $('zoomIn').click(); break;
      case '-': case '_': $('zoomOut').click(); break;
      case '1': setTab('parts'); break;
      case '2': setTab('nets'); break;
      case '3': setTab('power'); break;
      case '4': setTab('bench'); break;
      case '5': setTab('notes'); break;
      case '6': setTab('compare'); break;
      case '7': setTab('audit'); break;
      case '8': setTab('compat'); break;
      case '9': setTab('sectors'); break;
    }
  });

  // ===== casca de aplicativo: barra única do topo (v20), menus, painéis, ajuda =====
  var openMenuBtn = null;
  function closeMenus() {
    document.querySelectorAll('.menu-drop').forEach(function (d) { d.hidden = true; });
    document.querySelectorAll('.menu-btn').forEach(function (b) {
      b.classList.remove('open'); b.setAttribute('aria-expanded', 'false');
    });
    openMenuBtn = null;
  }
  function syncMenuChecks() {
    document.querySelectorAll('[data-toggle]').forEach(function (item) {
      var box = $(item.getAttribute('data-toggle'));
      var on = !!(box && box.checked);
      item.querySelector('.tick').textContent = on ? '✓' : '';
      item.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    document.querySelectorAll('[data-panel]').forEach(function (item) {
      var side = item.getAttribute('data-panel');
      item.querySelector('.tick').textContent = panelVisible(side) ? '✓' : '';
      item.setAttribute('aria-checked', panelVisible(side) ? 'true' : 'false');
    });
    document.querySelectorAll('[data-part-style]').forEach(function (item) {
      var on = prefs.partStyle === item.getAttribute('data-part-style');
      item.querySelector('.tick').textContent = on ? '✓' : '';
      item.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }
  /* Painéis estilo navegador (v27): acoplado em janela normal (estado
   * salvo nas preferências), gaveta sobre a placa em janela pequena
   * (estado só da sessão). Borda arrastável ajusta a largura. */
  function panelIsDrawer(side) {
    return window.BoardLayout
      ? window.BoardLayout.panelMode(side, window.innerWidth) === 'drawer'
      : side === 'left' && window.innerWidth <= 980;
  }
  function panelVisible(side) {
    if (panelIsDrawer(side))
      return document.body.classList.contains('show-' + side + '-mobile');
    return !document.body.classList.contains('hide-' + side);
  }
  function togglePanel(side) {
    if (panelIsDrawer(side)) {
      document.body.classList.toggle('show-' + side + '-mobile');
    } else {
      document.body.classList.toggle('hide-' + side);
      prefs[side === 'left' ? 'showLeft' : 'showRight'] =
        !document.body.classList.contains('hide-' + side);
      savePrefs(); syncPrefsUI();
    }
    applyPanelLayout();
    syncMenuChecks();
    resize();
  }
  function ensurePanel(side) {
    if (!panelVisible(side)) togglePanel(side);
  }
  function resetPanelLayout() {
    prefs.panelLeftWidth = window.BoardLayout
      ? window.BoardLayout.PANELS.left.def : 264;
    prefs.panelRightWidth = window.BoardLayout
      ? window.BoardLayout.PANELS.right.def : 288;
    prefs.showLeft = true; prefs.showRight = true;
    document.body.classList.remove('hide-left', 'hide-right',
      'show-left-mobile', 'show-right-mobile');
    savePrefs(); applyPrefs(true); syncMenuChecks();
    toast('Layout dos painéis restaurado.', true);
  }
  function initPanelResizer(side) {
    var handle = $(side === 'left' ? 'resizerLeft' : 'resizerRight');
    if (!handle) return;
    var key = side === 'left' ? 'panelLeftWidth' : 'panelRightWidth';
    function otherWidth() {
      var other = side === 'left' ? 'right' : 'left';
      if (!panelVisible(other) || panelIsDrawer(other)) return 0;
      return prefs[other === 'left' ? 'panelLeftWidth' : 'panelRightWidth'];
    }
    function setWidth(w, save) {
      prefs[key] = window.BoardLayout
        ? window.BoardLayout.sanitizePanelWidth(side, w) : Math.round(w);
      applyPanelLayout(); syncPrefsUI(); resize();
      if (save) savePrefs();
    }
    handle.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      var startX = e.clientX, startW = prefs[key], moved = false;
      handle.classList.add('dragging');
      document.body.classList.add('resizing-panel');
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
      function onMove(ev) {
        moved = true;
        var w = window.BoardLayout
          ? window.BoardLayout.dragPanelWidth(side, startW,
              ev.clientX - startX, window.innerWidth, otherWidth())
          : startW + (side === 'left' ? 1 : -1) * (ev.clientX - startX);
        setWidth(w, false);
      }
      function onUp() {
        handle.removeEventListener('pointermove', onMove);
        handle.removeEventListener('pointerup', onUp);
        handle.removeEventListener('pointercancel', onUp);
        handle.classList.remove('dragging');
        document.body.classList.remove('resizing-panel');
        if (moved) savePrefs(); // lembra o tamanho entre sessões
      }
      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', onUp);
      handle.addEventListener('pointercancel', onUp);
    });
    handle.addEventListener('dblclick', function () {
      setWidth(window.BoardLayout ? window.BoardLayout.PANELS[side].def
        : side === 'left' ? 264 : 288, true);
    });
    handle.addEventListener('keydown', function (e) {
      var step = e.shiftKey ? 24 : 8, dir = 0;
      if (e.key === 'ArrowLeft') dir = side === 'left' ? -step : step;
      if (e.key === 'ArrowRight') dir = side === 'left' ? step : -step;
      if (!dir) return;
      e.preventDefault();
      setWidth(prefs[key] + dir, true);
    });
  }
  document.querySelectorAll('.menu-btn').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var drop = $(btn.getAttribute('data-menu'));
      var wasOpen = openMenuBtn === btn;
      closeMenus();
      if (!wasOpen && drop) {
        syncMenuChecks();
        drop.hidden = false;
        btn.classList.add('open');
        btn.setAttribute('aria-expanded', 'true');
        openMenuBtn = btn;
      }
    });
    btn.addEventListener('mouseenter', function () {
      if (openMenuBtn && openMenuBtn !== btn) btn.click();
    });
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest('.menubar,.topbar-more')) closeMenus();
  });
  document.querySelectorAll('label.menu-item[for="fileInput"]').forEach(function (item) {
    item.addEventListener('click', function () { closeMenus(); });
  });
  document.querySelectorAll('[data-power-paint]').forEach(function (item) {
    item.addEventListener('click', function () {
      closeMenus();
      setAllPower(!state.allPower); // mesmo efeito da tecla P
    });
  });
  document.querySelectorAll('[data-action]').forEach(function (item) {
    item.addEventListener('click', function () {
      closeMenus();
      var target = $(item.getAttribute('data-action'));
      if (target) target.click();
    });
  });
  document.querySelectorAll('[data-toggle]').forEach(function (item) {
    item.addEventListener('click', function () {
      var box = $(item.getAttribute('data-toggle'));
      if (box) {
        box.checked = !box.checked;
        box.dispatchEvent(new Event('change'));
      }
      syncMenuChecks();
    });
  });
  document.querySelectorAll('[data-panel]').forEach(function (item) {
    item.addEventListener('click', function () {
      togglePanel(item.getAttribute('data-panel'));
    });
  });
  // Peças: Clássico × Realista (v25.08) — aplica na hora, fica salvo
  // nas preferências e sincroniza com o seletor das Configurações
  document.querySelectorAll('[data-part-style]').forEach(function (item) {
    item.addEventListener('click', function () {
      setPref('partStyle', item.getAttribute('data-part-style'));
      syncMenuChecks();
    });
  });
  document.querySelectorAll('[data-note-action]').forEach(function (item) {
    item.addEventListener('click', function () {
      closeMenus();
      if (item.getAttribute('data-note-action') === 'export') exportNotes();
      else if (item.getAttribute('data-note-action') === 'list') {
        setTab('notes');
      } else focusNoteEditor();
    });
  });
  document.querySelectorAll('[data-power-view]').forEach(function (item) {
    item.addEventListener('click', function () {
      closeMenus();
      setPowerView(item.getAttribute('data-power-view'));
    });
  });
  document.querySelectorAll('[data-compare]').forEach(function (item) {
    item.addEventListener('click', function () {
      closeMenus();
      setTab('compare');
    });
  });
  document.querySelectorAll('[data-audit]').forEach(function (item) {
    item.addEventListener('click', function () {
      closeMenus();
      setTab('audit');
    });
  });
  document.querySelectorAll('[data-bench]').forEach(function (item) {
    item.addEventListener('click', function () {
      closeMenus();
      setTab('bench');
    });
  });
  document.querySelectorAll('[data-focus-search]').forEach(function (item) {
    item.addEventListener('click', focusSearch);
  });
  function openHelp() { closeMenus(); $('helpModal').hidden = false;
    var ch = $('closeHelpBtn'); if (ch) ch.focus(); }
  document.querySelectorAll('[data-help],[data-about]').forEach(function (item) {
    item.addEventListener('click', openHelp);
  });
  $('closeHelpBtn').addEventListener('click', function () { $('helpModal').hidden = true; });
  $('helpModal').addEventListener('click', function (e) {
    if (e.target === $('helpModal')) $('helpModal').hidden = true;
  });
  /* ---------- atualização automática / launcher (v25.10) ----------
   * Ao abrir (se a preferência estiver ligada) procura a Release
   * mais recente no GitHub e avisa num banner discreto, sem modal
   * e sem quebrar offline. Baixar usa o pacote certo do sistema:
   * no desktop quem baixa é o processo principal (AppImage troca
   * o próprio arquivo e oferece reiniciar; .deb/.rpm/.exe abrem o
   * instalador/arquivo); na web, abre o download no navegador. */
  var updateState = { result: null, checking: false, downloading: false };
  function updatePlatformInfo() {
    var ua = navigator.userAgent || '';
    return {
      platform: /Windows/i.test(ua) ? 'win32'
        : /Macintosh|Mac OS/i.test(ua) ? 'darwin'
        : /Linux/i.test(ua) ? 'linux' : 'web',
      arch: /arm64|aarch64/i.test(ua) ? 'arm64' : ''
    };
  }
  function setUpdateStatus(msg) {
    var el = $('updateStatus');
    if (el) el.textContent = msg;
  }
  function showUpdateBanner(result) {
    var banner = $('updateBanner');
    if (!banner || !result || result.status !== 'update') return;
    $('updateBannerText').textContent =
      '⬆️ BoardViewer Plus v' + result.release.version +
      ' disponível (você está na v' + result.current + '). ' +
      (result.asset ? result.hint
        : 'Abra a release p/ baixar o pacote do seu sistema.');
    $('updateDownloadBtn').hidden = !result.asset;
    $('updateDownloadBtn').disabled = false;
    $('updateDownloadBtn').textContent = 'Baixar atualização';
    banner.hidden = false;
  }
  function hideUpdateBanner() { $('updateBanner').hidden = true; }
  function applyUpdateResult(result, manual) {
    updateState.result = result;
    var label = $('updateVersionLabel');
    if (label) label.textContent = 'Versão atual: v' + result.current;
    if (result.status === 'update') {
      setUpdateStatus('Versão nova: v' + result.release.version +
        '. ' + (result.asset ? result.hint
          : 'Sem pacote p/ este sistema nesta release — abra a release.'));
      showUpdateBanner(result);
      if (manual) toast('Atualização disponível: v' +
        result.release.version, true);
    } else if (result.status === 'current') {
      setUpdateStatus('Você já está na versão mais recente (v' +
        result.current + ').');
      if (manual) toast('Você já está na versão mais recente (v' +
        result.current + ').', true);
    } else if (manual) {
      setUpdateStatus('Não deu p/ confirmar a versão mais recente agora.');
      toast('Não deu p/ verificar atualização agora.');
    }
  }
  function checkForUpdates(manual) {
    if (!window.BoardUpdate || updateState.checking)
      return Promise.resolve(null);
    updateState.checking = true;
    if (manual) setUpdateStatus('Procurando atualização…');
    var done = function (result) {
      updateState.checking = false;
      if (result) applyUpdateResult(result, manual);
      return result;
    };
    var fail = function () {
      updateState.checking = false;
      // Offline na checagem automática: silêncio, nada quebra.
      if (manual) {
        setUpdateStatus('Sem conexão com o GitHub agora — tente de novo ' +
          'quando estiver online.');
        toast('Sem conexão p/ verificar atualização.');
      }
      return null;
    };
    if (window.bvDesktop && window.bvDesktop.updateCheck) {
      return window.bvDesktop.updateCheck()
        .then(function (r) { return done(r && r.result); }, fail);
    }
    // Web: API pública do GitHub (CORS liberado), sem login.
    return fetch(window.BoardUpdate.API_LATEST, {
      headers: { Accept: 'application/vnd.github+json' }
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }).then(function (release) {
      return done(window.BoardUpdate.evaluate(release,
        window.BoardUpdate.CURRENT_VERSION, updatePlatformInfo()));
    }, fail);
  }
  function downloadUpdate() {
    var result = updateState.result;
    if (!result || !result.asset || updateState.downloading) return;
    if (!window.bvDesktop || !window.bvDesktop.updateDownload) {
      window.open(result.asset.url, '_blank', 'noopener');
      return;
    }
    updateState.downloading = true;
    var btn = $('updateDownloadBtn');
    btn.disabled = true;
    btn.textContent = 'Baixando…';
    window.bvDesktop.updateDownload(result.asset).then(function (r) {
      updateState.downloading = false;
      hideUpdateBanner();
      if (r && r.canRelaunch) {
        toast('Atualização instalada (v' + result.release.version +
          '). Reiniciar agora?', true, 'Reiniciar', function () {
            window.bvDesktop.updateRelaunch();
          });
        setUpdateStatus('v' + result.release.version +
          ' já está no lugar do AppImage antigo — reinicie p/ usar.');
      } else {
        toast('Baixado: ' + (r && r.path ? r.path : result.asset.name) +
          '. ' + result.hint, true);
        setUpdateStatus('Download pronto em ' +
          (r && r.path ? r.path : 'Downloads') + '. ' + result.hint);
      }
    }, function (e) {
      updateState.downloading = false;
      btn.disabled = false;
      btn.textContent = 'Tentar baixar de novo';
      toast('Download da atualização falhou: ' +
        String(e && e.message || e));
    });
  }
  if (window.bvDesktop && window.bvDesktop.onUpdateProgress) {
    window.bvDesktop.onUpdateProgress(function (got, total) {
      if (!updateState.downloading || !total) return;
      $('updateDownloadBtn').textContent = 'Baixando… ' +
        Math.round(got / total * 100) + '%';
    });
  }
  if (window.bvDesktop && window.bvDesktop.onCheckUpdateRequest) {
    window.bvDesktop.onCheckUpdateRequest(function () {
      checkForUpdates(true);
    });
  }
  document.querySelectorAll('[data-check-update]').forEach(function (item) {
    item.addEventListener('click', function () {
      closeMenus(); checkForUpdates(true);
    });
  });
  $('checkUpdateBtn').addEventListener('click', function () {
    checkForUpdates(true);
  });
  $('updateDownloadBtn').addEventListener('click', downloadUpdate);
  $('updateReleaseBtn').addEventListener('click', function () {
    var url = updateState.result && updateState.result.release
      ? updateState.result.release.url
      : window.BoardUpdate.RELEASES_URL;
    if (window.bvDesktop && window.bvDesktop.openExternal)
      window.bvDesktop.openExternal(url);
    else window.open(url, '_blank', 'noopener');
  });
  $('updateDismissBtn').addEventListener('click', hideUpdateBanner);
  // Gancho p/ smoke test e depuração (sem rede: injeta o resultado).
  window.__bvUpdate = { check: checkForUpdates, apply: applyUpdateResult,
                        state: updateState };
  $('collapseLeft').addEventListener('click', function () { togglePanel('left'); });
  $('collapseRight').addEventListener('click', function () { togglePanel('right'); });
  $('expandLeft').addEventListener('click', function () { ensurePanel('left'); });
  $('expandRight').addEventListener('click', function () { ensurePanel('right'); });
  document.querySelectorAll('[data-reset-layout]').forEach(function (item) {
    item.addEventListener('click', function () {
      closeMenus(); resetPanelLayout();
    });
  });
  initPanelResizer('left');
  initPanelResizer('right');
  initWindows();
  syncMenuChecks();

  window.addEventListener('resize', function () {
    applyPanelLayout(); syncMenuChecks(); resize();
    if (window.BoardWindows && winLayout)
      window.BoardWindows.DEFS.forEach(function (d) { applyWinRect(d.id); });
    syncWindowButtons();
  });
  resize();
  // abre já com a demo para a página nunca nascer vazia
  loadBoard(demoBoard(), 'placa-demo (embutida)');
  $('dropHint').style.display = '';
  $('dropHint').style.opacity = '0';
  $('dropHint').style.transition = 'opacity .2s';
  document.addEventListener('dragover', function () { $('dropHint').style.opacity = '1'; });
  document.addEventListener('dragleave', function () { $('dropHint').style.opacity = '0'; });
  document.addEventListener('drop', function () { $('dropHint').style.opacity = '0'; });
})();
