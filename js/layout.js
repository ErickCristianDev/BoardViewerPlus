/* BoardViewer Plus — ajustes de janela/painéis estilo navegador (v27)
 * Lógica pura (sem DOM): largura dos painéis laterais arrastando a
 * borda, limites p/ a placa nunca sumir, comportamento em janela
 * pequena (painel vira gaveta sobre a placa) e saneamento do
 * tamanho/posição da janela do app desktop entre sessões.
 * Roda no navegador (window.BoardLayout), no Node (testes) e no
 * processo principal do Electron (desktop/main.js). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardLayout = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PANELS = {
    left:  { min: 180, max: 520, def: 264 },
    right: { min: 200, max: 560, def: 288 }
  };
  var STAGE_MIN = 320;      // placa sempre com pelo menos isto de largura
  var DRAWER_LEFT_AT = 980; // <= isto o Navegador vira gaveta (overlay)
  var DRAWER_RIGHT_AT = 680;// <= isto o Inspetor também vira gaveta

  function num(v, fallback) {
    v = parseFloat(v);
    return isFinite(v) ? v : fallback;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /* Largura desejada (salva) saneada p/ os limites absolutos do painel. */
  function sanitizePanelWidth(side, v) {
    var p = PANELS[side] || PANELS.left;
    return Math.round(clamp(num(v, p.def), p.min, p.max));
  }

  function panelMode(side, viewportWidth) {
    var w = num(viewportWidth, 1400);
    if (side === 'left') return w <= DRAWER_LEFT_AT ? 'drawer' : 'docked';
    return w <= DRAWER_RIGHT_AT ? 'drawer' : 'docked';
  }

  /* Largura efetiva na tela: a desejada, mas sem esmagar a placa.
   * Em gaveta o teto é 86% da janela; acoplado, sobra STAGE_MIN p/
   * placa descontando o outro painel visível. O valor SALVO não muda
   * (janela voltou a crescer, painel volta ao tamanho escolhido). */
  function effectivePanelWidth(side, desired, viewportWidth, otherWidth) {
    var p = PANELS[side] || PANELS.left;
    var w = Math.max(280, num(viewportWidth, 1400));
    var want = sanitizePanelWidth(side, desired);
    if (panelMode(side, w) === 'drawer')
      return Math.round(clamp(want, Math.min(p.min, w * 0.86), w * 0.86));
    var room = w - STAGE_MIN - Math.max(0, num(otherWidth, 0));
    return Math.round(clamp(want, Math.min(p.min, room), Math.max(p.min, room)));
  }

  /* Arrastar a borda: dx>0 = mouse p/ direita. Painel esquerdo cresce
   * p/ direita; o direito cresce p/ esquerda (dx negativo). */
  function dragPanelWidth(side, startWidth, dx, viewportWidth, otherWidth) {
    var raw = num(startWidth, (PANELS[side] || PANELS.left).def) +
      (side === 'left' ? num(dx, 0) : -num(dx, 0));
    var p = PANELS[side] || PANELS.left;
    raw = clamp(raw, p.min, p.max);
    return effectivePanelWidth(side, raw, viewportWidth, otherWidth);
  }

  /* ---------- janela do app desktop (tamanho/posição/maximizada) ---------- */
  var WIN = { width: 1400, height: 900, minWidth: 760, minHeight: 520 };

  function overlap(a, b) {
    var w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    var h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    return { w: w, h: h };
  }

  /* Estado salvo -> janela segura: tamanho dentro dos mínimos, posição
   * só é reaproveitada se uma faixa visível cair num monitor atual
   * (senão centraliza no monitor principal — monitor removido não
   * deixa o app nascer fora da tela). displays: [{x,y,width,height}]
   * (workArea). Retorna {x,y,width,height,maximized} (x/y null =
   * deixar o sistema centralizar quando não há monitor conhecido). */
  function sanitizeWindowState(raw, displays) {
    var out = { x: null, y: null, width: WIN.width, height: WIN.height,
                maximized: false };
    if (!raw || typeof raw !== 'object') raw = {};
    out.maximized = !!raw.maximized;
    var list = (displays || []).filter(function (d) {
      return d && num(d.width, 0) > 0 && num(d.height, 0) > 0;
    }).map(function (d) {
      return { x: num(d.x, 0), y: num(d.y, 0),
               width: num(d.width, 0), height: num(d.height, 0) };
    });
    var primary = list[0] || null;
    out.width = Math.round(clamp(num(raw.width, WIN.width), WIN.minWidth,
      primary ? Math.max(WIN.minWidth, primary.width) : 10000));
    out.height = Math.round(clamp(num(raw.height, WIN.height), WIN.minHeight,
      primary ? Math.max(WIN.minHeight, primary.height) : 10000));
    var hasPos = isFinite(parseFloat(raw.x)) && isFinite(parseFloat(raw.y));
    if (hasPos && list.length) {
      var want = { x: Math.round(num(raw.x, 0)), y: Math.round(num(raw.y, 0)),
                   width: out.width, height: out.height };
      var visible = list.some(function (d) {
        var o = overlap(want, d);
        return o.w >= 120 && o.h >= 60; // faixa agarrável na tela
      });
      if (visible) { out.x = want.x; out.y = want.y; return out; }
    }
    if (primary) {
      out.x = Math.round(primary.x + (primary.width - out.width) / 2);
      out.y = Math.round(primary.y + (primary.height - out.height) / 2);
    }
    return out;
  }

  return {
    PANELS: PANELS, STAGE_MIN: STAGE_MIN, WIN: WIN,
    DRAWER_LEFT_AT: DRAWER_LEFT_AT, DRAWER_RIGHT_AT: DRAWER_RIGHT_AT,
    sanitizePanelWidth: sanitizePanelWidth, panelMode: panelMode,
    effectivePanelWidth: effectivePanelWidth,
    dragPanelWidth: dragPanelWidth,
    sanitizeWindowState: sanitizeWindowState
  };
});
