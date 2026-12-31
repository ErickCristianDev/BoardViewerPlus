/* BoardViewer Plus — janelas de ferramentas (v25.13)
 * Lógica pura (sem DOM): registro das janelas flutuantes que ganharam
 * botão próprio na barra de ferramentas (Alimentações, Bancada, Notas,
 * Comparar, Auditoria e Inspetor), posição/tamanho padrão em cascata,
 * limites p/ a janela nunca nascer fora da tela e saneamento do
 * layout salvo entre sessões (aberta/fechada, posição, tamanho, ordem).
 * Roda no navegador (window.BoardWindows) e no Node (testes). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardWindows = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Cada função que vivia escondida numa aba do Navegador ou só no
   * Inspetor vira uma janela própria. `tab` = conteúdo de lista que a
   * janela mostra (null no Inspetor, que recebe o painel de detalhes).
   * Procurar boardview, Exportar e Configurações já eram janelas
   * (modais) com botão na barra — continuam como estão. */
  var DEFS = [
    { id: 'power',     tab: 'power',   icon: '⚡', title: 'Alimentações',
      hint: 'Rails, árvore de quem gera cada tensão, checklist e diagnóstico (P / T / K / G)',
      width: 380, height: 560 },
    { id: 'bench',     tab: 'bench',   icon: '🔧', title: 'Bancada',
      hint: 'Modo Sonda, sequência de partida, caça-curto, medições e lista de troca (B / Y)',
      width: 420, height: 600 },
    { id: 'notes',     tab: 'notes',   icon: '◆', title: 'Notas de reparo',
      hint: 'Anotações desta placa (N anota a seleção)',
      width: 340, height: 440 },
    { id: 'compare',   tab: 'compare', icon: '⇄', title: 'Comparar placas',
      hint: 'Comparar com outra placa: doadora ou outra revisão (V)',
      width: 400, height: 520 },
    { id: 'audit',     tab: 'audit',   icon: '✓', title: 'Auditoria',
      hint: 'Consistência do arquivo boardview (U)',
      width: 400, height: 520 },
    { id: 'compat',    tab: 'compat',  icon: '🧩', title: 'Modelos compatíveis',
      hint: 'Modelos que usam esta placa e placas da mesma família, com confiança e fonte (J)',
      width: 420, height: 580 },
    { id: 'sectors',   tab: 'sectors', icon: '🗺️', title: 'Setores da placa',
      hint: 'Quais setores fazem o quê: entrada, primárias, CPU, vídeo, EC… inferidos das redes (O)',
      width: 440, height: 620 },
    { id: 'diagnosis', tab: 'diagnosis', icon: '🩺', title: 'Diagnóstico + OS',
      hint: 'Sintoma → roteiro de conferência nesta placa, ficha da ordem de serviço e laudo (Q)',
      width: 460, height: 640 },
    { id: 'route',     tab: 'route',   icon: '🧭', title: 'Caminho elétrico + calculadora',
      hint: 'Caminho entre dois pontos (continuidade, resistor no meio, barreira) e calculadora de injeção/feedback (Z)',
      width: 460, height: 640 },
    { id: 'toolbox',   tab: 'toolbox', icon: '🧰', title: 'Caixa de ferramentas',
      hint: 'Código SMD/corpo da peça, código de cores, guia de conectores cruzado com a placa e busca por valor/pacote (F9)',
      width: 460, height: 640 },
    { id: 'thermal',   tab: 'thermal', icon: '🌡️', title: 'Foto térmica / foto da placa',
      hint: 'Foto (câmera térmica ou da placa) sobreposta ao boardview, alinhamento e pontos quentes com peças/redes próximas (F8)',
      width: 440, height: 640 },
    { id: 'workshop',  tab: 'workshop', icon: '🗄️', title: 'Oficina — estoque, doadoras e trocas',
      hint: 'Estoque de peças e placas doadoras, substituto p/ peça selecionada, histórico de trocas desta placa e compra só do que falta (F7)',
      width: 470, height: 660 },
    { id: 'firmware',  tab: 'firmware', icon: '💾', title: 'BIOS / firmware SPI',
      hint: 'Acha o chip de BIOS na placa, decodifica o código (capacidade/tensão 3,3×1,8 V), pinagem SOIC-8, analisa o dump .bin e checklist antes de regravar (F6)',
      width: 470, height: 660 },
    { id: 'chips',     tab: 'chips',   icon: '🔎', title: 'Identificador de CI + retrabalho',
      hint: 'Código do corpo do CI (PWM primário, charger, EC, LDO, MOSFET…): função, alimentação e o que medir; CIs reconhecidos nesta placa; perfil de retrabalho SMD/BGA, esfera pelo passo e checklist de troca (F5)',
      width: 470, height: 660 },
    { id: 'powerup',   tab: 'powerup', icon: '🔌', title: 'Energização / fonte de bancada',
      hint: 'Consumo por estado (standby → power → POST → boot → carga): faixa típica, interpretação da leitura, limite seguro, entrada/fusível desta placa, checklist e registro da sessão (F4)',
      width: 470, height: 660 },
    { id: 'parttest',  tab: 'parttest', icon: '🧪', title: 'Teste de peça + osciloscópio',
      hint: 'Leitura do multímetro interpretada por tipo de peça (diodo, MOSFET, resistor, capacitor/ESR, fusível, bobina) na placa × fora, guia de teste, sinal esperado no osciloscópio (LX, cristal, SPI, SMBus, ripple…) e registro de testes (F3)',
      width: 470, height: 660 },
    { id: 'charge',    tab: 'charge',  icon: '🔋', title: 'Carga — adaptador, USB-C PD e bateria',
      hint: 'Não carrega: tensão de entrada/contrato PD, CC1/CC2, ACOK, bateria por célula, corrente de carga, caminho de carga nesta placa, pinagem e checklist por sintoma (F2)',
      width: 470, height: 660 },
    { id: 'inspector', tab: null,      icon: '▦', title: 'Inspetor — ficha, volts e pinos',
      hint: 'Ficha técnica, volts esperados e tabela Pin | Netname da seleção (I)',
      width: 360, height: 560 }
  ];
  var BY_ID = {};
  DEFS.forEach(function (d, i) { d.index = i; BY_ID[d.id] = d; });

  var TOPBAR = 44;      // barra única do topo: janela nasce abaixo dela
  var MARGIN = 8;       // respiro mínimo das bordas da tela
  var MIN_W = 260, MIN_H = 220;
  var CASCADE = 34;     // deslocamento de cada janela nova na cascata

  function num(v, fallback) {
    v = parseFloat(v);
    return isFinite(v) ? v : fallback;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function def(id) { return BY_ID[id] || null; }
  function isWindowTab(tab) {
    return DEFS.some(function (d) { return d.tab === tab; });
  }

  /* Retângulo seguro dentro da tela: tamanho entre o mínimo e o que
   * cabe, posição sempre com a barra de título alcançável (nunca
   * totalmente fora, mesmo se a tela encolheu desde a última sessão). */
  function clampRect(rect, vw, vh) {
    vw = Math.max(280, num(vw, 1400));
    vh = Math.max(320, num(vh, 900));
    var maxW = Math.max(MIN_W, vw - MARGIN * 2);
    var maxH = Math.max(MIN_H, vh - TOPBAR - MARGIN * 2);
    var w = Math.round(clamp(num(rect && rect.width, 360), Math.min(MIN_W, maxW), maxW));
    var h = Math.round(clamp(num(rect && rect.height, 480), Math.min(MIN_H, maxH), maxH));
    var x = Math.round(clamp(num(rect && rect.x, MARGIN), MARGIN,
      Math.max(MARGIN, vw - w - MARGIN)));
    var y = Math.round(clamp(num(rect && rect.y, TOPBAR + MARGIN),
      TOPBAR + MARGIN, Math.max(TOPBAR + MARGIN, vh - h - MARGIN)));
    return { x: x, y: y, width: w, height: h };
  }

  /* Posição padrão: cascata a partir do canto superior esquerdo da
   * área da placa, cada janela um passo à frente da anterior. */
  function defaultRect(id, vw, vh) {
    var d = def(id) || DEFS[0];
    return clampRect({
      x: 292 + d.index * CASCADE,
      y: TOPBAR + 14 + d.index * CASCADE,
      width: d.width, height: d.height
    }, vw, vh);
  }

  /* Layout salvo (localStorage) -> estado seguro de todas as janelas:
   * só ids conhecidos, retângulo saneado, z reordenado sem buracos. */
  function sanitizeLayout(raw, vw, vh) {
    var out = {};
    if (!raw || typeof raw !== 'object') raw = {};
    DEFS.forEach(function (d) {
      var saved = raw[d.id] && typeof raw[d.id] === 'object' ? raw[d.id] : {};
      var rect = (saved.x != null || saved.width != null)
        ? clampRect(saved, vw, vh) : defaultRect(d.id, vw, vh);
      out[d.id] = {
        open: !!saved.open,
        x: rect.x, y: rect.y, width: rect.width, height: rect.height,
        z: Math.round(num(saved.z, d.index + 1))
      };
    });
    // z sem duplicata: ordena pelo salvo e renumera 1..n
    DEFS.map(function (d) { return d.id; })
      .sort(function (a, b) { return out[a].z - out[b].z; })
      .forEach(function (id, i) { out[id].z = i + 1; });
    return out;
  }

  /* Traz p/ frente: maior z, as outras mantêm a ordem relativa. */
  function bringToFront(layout, id) {
    if (!layout[id]) return layout;
    var ids = DEFS.map(function (d) { return d.id; })
      .filter(function (x) { return x !== id; })
      .sort(function (a, b) { return layout[a].z - layout[b].z; });
    ids.forEach(function (x, i) { layout[x].z = i + 1; });
    layout[id].z = ids.length + 1;
    return layout;
  }

  /* Janela aberta mais à frente (p/ o Esc fechar ela primeiro). */
  function frontOpen(layout) {
    var best = null;
    DEFS.forEach(function (d) {
      var w = layout[d.id];
      if (w && w.open && (!best || w.z > layout[best].z)) best = d.id;
    });
    return best;
  }

  return {
    DEFS: DEFS, TOPBAR: TOPBAR, MIN_W: MIN_W, MIN_H: MIN_H,
    def: def, isWindowTab: isWindowTab,
    clampRect: clampRect, defaultRect: defaultRect,
    sanitizeLayout: sanitizeLayout, bringToFront: bringToFront,
    frontOpen: frontOpen
  };
});
