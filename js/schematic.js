/* BoardViewer Plus — esquema elétrico sincronizado (v25.17)
 * Pedido de Erick: "se você tiver o esquema eletrico você conseguir
 * alternar entre os dois ou dividir a tela entre os dois, ou quando
 * selecionar o componente no bdv já selecionar no esquema eletrico
 * também" — igual aos programas pagos de reparo.
 *
 * Como funciona: abre o PDF do esquema (ou uma imagem) junto da
 * placa, em três modos — só placa, tela dividida lado a lado
 * (divisor arrastável) ou só esquema (tecla E alterna). O PDF é
 * renderizado pelo pdf.js da Mozilla, embutido local em
 * js/vendor/pdfjs/ (Apache-2.0, sem CDN e sem rede; o build
 * "legacy" é o que roda no Chromium do Electron atual). Zoom/pan
 * no esquema, busca de texto na camada de texto do PDF e o
 * principal: selecionar componente/rede no boardview procura a
 * referência no esquema, destaca e centraliza a ocorrência
 * (seguinte/anterior quando aparece em várias páginas); clicar
 * numa referência/rede no esquema seleciona de volta na placa.
 *
 * Limites honestos: esquema escaneado (PDF só com imagem, sem
 * camada de texto) abre e dá zoom, mas não tem busca nem
 * sincronização — o app avisa. A busca é pelo texto do PDF:
 * referência escrita de outro jeito no esquema pode não casar
 * (geramos as variantes comuns de rail, ex.: +3V3 = 3.3V).
 *
 * Lógica pura (busca no texto, retângulos, modos) roda no
 * navegador (window.BoardSchematic) e no Node (testes); a
 * interface é injetada por este arquivo (botão na barra + painel
 * no palco), no mesmo padrão da biblioteca (js/library.js). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardSchematic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- lógica pura ---------- */

  var SCHEMATIC_EXTS = ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'];
  function extOf(name) {
    var m = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
    return m ? m[1] : '';
  }
  function isSchematicName(name) {
    return SCHEMATIC_EXTS.indexOf(extOf(name)) !== -1;
  }
  function isPdfName(name) { return extOf(name) === 'pdf'; }

  /* Modos de tela: só placa / dividida / só esquema. */
  var MODES = ['board', 'split', 'schematic'];
  function sanitizeMode(mode) {
    return MODES.indexOf(mode) !== -1 ? mode : 'board';
  }
  function nextMode(mode) {
    var i = MODES.indexOf(sanitizeMode(mode));
    return MODES[(i + 1) % MODES.length];
  }
  /* Botão Esquema da barra: aberto (dividida ou só esquema) fecha
   * p/ só a placa — mesmo sem arquivo carregado. Antes, sem
   * arquivo ele sempre reabria o seletor e a janela "não fechava"
   * pelo botão (bug reportado pelo Erick, v25.21). */
  function toggleMode(mode) {
    return sanitizeMode(mode) === 'board' ? 'split' : 'board';
  }
  /* Fração da placa na tela dividida (%), sem espremer nenhum lado. */
  function clampSplit(pct) {
    pct = parseFloat(pct);
    if (!isFinite(pct)) pct = 50;
    return Math.min(80, Math.max(20, pct));
  }
  /* Escala p/ a página caber inteira na área visível. */
  function fitScale(pageW, pageH, viewW, viewH) {
    if (!(pageW > 0) || !(pageH > 0) || !(viewW > 0) || !(viewH > 0)) return 1;
    return Math.min(viewW / pageW, viewH / pageH);
  }
  function clampScale(scale) {
    scale = parseFloat(scale);
    if (!isFinite(scale) || scale <= 0) return 1;
    return Math.min(12, Math.max(0.05, scale));
  }
  /* Próxima/anterior ocorrência, dando a volta. */
  function stepIndex(current, total, delta) {
    if (!(total > 0)) return -1;
    if (current < 0 || current >= total) return delta < 0 ? total - 1 : 0;
    return ((current + delta) % total + total) % total;
  }

  /* Normaliza p/ comparar: caixa alta e sem espaços — "PU 4103",
   * "pu4103" e "PU4103" são a mesma referência no esquema. */
  function normalizeText(text) {
    return String(text == null ? '' : text).toUpperCase().replace(/\s+/g, '');
  }

  /* Variantes comuns de nome de rail entre boardview e esquema:
   * +3V3 aparece como 3V3/+3.3V/3.3V, +5VALW como 5VALW etc.
   * Referência de componente (PU4103) não gera variante: é exata. */
  function queryVariants(query) {
    var q = normalizeText(query);
    var out = [];
    function add(v) { if (v && out.indexOf(v) === -1) out.push(v); }
    add(q);
    if (q.charAt(0) === '+') add(q.slice(1));
    var m = q.match(/^\+?(\d+)V(\d+)(.*)$/); // 3V3, 1V8, 5V0...
    if (m) {
      add('+' + m[1] + 'V' + m[2] + m[3]);
      add(m[1] + 'V' + m[2] + m[3]);
      add('+' + m[1] + '.' + m[2] + 'V' + m[3]);
      add(m[1] + '.' + m[2] + 'V' + m[3]);
      if (m[2] === '0') { add('+' + m[1] + 'V' + m[3]); add(m[1] + 'V' + m[3]); }
    }
    m = q.match(/^\+?(\d+)V(.*)$/); // 5V, 19V, 12V...
    if (m && !/^\d/.test(m[2])) {
      add('+' + m[1] + 'V' + m[2]);
      add(m[1] + 'V' + m[2]);
      add('+' + m[1] + '.0V' + m[2]);
      add(m[1] + '.0V' + m[2]);
    }
    return out;
  }

  /* Retângulo de um item de texto do pdf.js em pontos da página,
   * origem no canto superior esquerdo. `transform` é a matriz do
   * item ([a,b,c,d,e,f], origem inferior esquerda do PDF),
   * `width`/`height` já vêm em pontos. Texto girado (rótulo
   * vertical na margem do esquema) vira a caixa dos 4 cantos. */
  function itemRect(transform, width, height, pageHeight) {
    var a = transform[0], b = transform[1], c = transform[2],
        d = transform[3], e = transform[4], f = transform[5];
    var w = Math.abs(width) || 0, h = Math.abs(height) || 0;
    var la = Math.hypot(a, b) || 1, lc = Math.hypot(c, d) || 1;
    var dx = a / la, dy = b / la;          // direção da escrita
    var ux = c / lc, uy = d / lc;          // direção "p/ cima" do glifo
    // cantos a partir da linha de base: desce 25% da altura (descendente)
    var corners = [[0, -0.25], [w, -0.25], [0, 0.95], [w, 0.95]].map(function (p) {
      return [e + dx * p[0] + ux * h * p[1], f + dy * p[0] + uy * h * p[1]];
    });
    var xs = corners.map(function (p) { return p[0]; });
    var ys = corners.map(function (p) { return p[1]; });
    var x1 = Math.min.apply(null, xs), x2 = Math.max.apply(null, xs);
    var y1 = Math.min.apply(null, ys), y2 = Math.max.apply(null, ys);
    return { x: x1, y: pageHeight - y2, w: Math.max(1, x2 - x1),
             h: Math.max(1, y2 - y1) };
  }

  /* Casa a busca num texto já normalizado respeitando fronteira:
   * PU4103 não casa dentro de PU41030 nem de XPU4103; casa em
   * "PU4103," "(PU4103)" "+5V/3V3". Devolve os índices de início. */
  function matchIndexes(haystack, needle) {
    var out = [];
    if (!needle) return out;
    var from = 0;
    for (;;) {
      var i = haystack.indexOf(needle, from);
      if (i === -1) break;
      var before = i > 0 ? haystack.charAt(i - 1) : '';
      var after = haystack.charAt(i + needle.length) || '';
      var badBefore = /[A-Z0-9]/.test(before) ||
        (before === '+' && needle.charAt(0) !== '+');
      var badAfter = /[A-Z0-9]/.test(after);
      if (!badBefore && !badAfter) out.push(i);
      from = i + 1;
    }
    return out;
  }

  /* Sub-retângulo proporcional ao trecho casado dentro do item
   * (aproximação boa o bastante p/ destacar a referência). */
  function subRect(rect, start, len, totalLen) {
    if (!(totalLen > 0) || len >= totalLen) return rect;
    var x = rect.x + rect.w * (start / totalLen);
    var w = Math.max(2, rect.w * (len / totalLen));
    return { x: x, y: rect.y, w: w, h: rect.h };
  }

  /* Ocorrências numa página. `items` = [{str,x,y,w,h}] em pontos,
   * origem superior esquerda. Além de item a item, junta os itens
   * da mesma linha: esquema de CAD às vezes quebra "PU" e "4103"
   * em dois textos vizinhos. */
  function findInItems(items, query) {
    var variants = queryVariants(query);
    if (!variants.length || !items || !items.length) return [];
    var found = [], seen = {};
    function push(rect, text) {
      var key = Math.round(rect.x) + ',' + Math.round(rect.y) + ',' +
        Math.round(rect.w) + ',' + Math.round(rect.h);
      if (seen[key]) return;
      seen[key] = 1;
      found.push({ x: rect.x, y: rect.y, w: rect.w, h: rect.h, text: text });
    }
    /* Duas normalizações: com separador ("PC4113|10UF/25V" casa
     * PC4113 com fronteira) e sem espaço ("PU 4103" casa PU4103). */
    function normsOf(str) {
      var spaced = String(str == null ? '' : str).toUpperCase()
        .replace(/\s+/g, '|').replace(/^\||\|$/g, '');
      var joined = spaced.replace(/\|/g, '');
      return spaced === joined ? [spaced] : [spaced, joined];
    }
    items.forEach(function (item) {
      normsOf(item.str).forEach(function (norm) {
        if (!norm) return;
        variants.forEach(function (v) {
          matchIndexes(norm, v).forEach(function (i) {
            push(subRect(item, i, v.length, norm.length), item.str);
          });
        });
      });
    });
    // linha a linha (itens com y próximo, ordenados por x)
    var sorted = items.filter(function (it) { return normalizeText(it.str); })
      .slice().sort(function (p, q) { return p.y - q.y || p.x - q.x; });
    var lines = [];
    sorted.forEach(function (item) {
      var line = lines[lines.length - 1];
      var tol = Math.max(2, item.h * 0.6);
      if (line && Math.abs(item.y - line.y) <= tol) line.items.push(item);
      else lines.push({ y: item.y, items: [item] });
    });
    lines.forEach(function (line) {
      if (line.items.length < 2) return;
      line.items.sort(function (p, q) { return p.x - q.x; });
      // junta de dois jeitos: direto ("PU"+"4104" casa PU4104) e
      // com separador ("PC4113"+"10UF" casa PC4113 com fronteira);
      // item longe do anterior é outro bloco e sempre separa
      [false, true].forEach(function (separated) {
      var joined = '', spans = [], prev = null;
      line.items.forEach(function (item) {
        var norm = normalizeText(item.str);
        if (prev && (separated ||
            item.x - (prev.x + prev.w) > Math.max(6, item.h * 1.2)))
          joined += '|';
        spans.push({ item: item, start: joined.length, len: norm.length });
        joined += norm;
        prev = item;
      });
      variants.forEach(function (v) {
        matchIndexes(joined, v).forEach(function (i) {
          var end = i + v.length, rects = [];
          spans.forEach(function (s) {
            if (s.start + s.len > i && s.start < end) rects.push(s.item);
          });
          if (!rects.length) return;
          var x1 = Math.min.apply(null, rects.map(function (r) { return r.x; }));
          var y1 = Math.min.apply(null, rects.map(function (r) { return r.y; }));
          var x2 = Math.max.apply(null, rects.map(function (r) { return r.x + r.w; }));
          var y2 = Math.max.apply(null, rects.map(function (r) { return r.y + r.h; }));
          push({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 },
            rects.map(function (r) { return r.str; }).join(' '));
        });
      });
      });
    });
    return found.sort(function (p, q) { return p.y - q.y || p.x - q.x; });
  }

  /* Ocorrências no documento inteiro. `pages` = [{page, items}]
   * (page 1-based); devolve [{page,x,y,w,h,text}] na ordem de
   * leitura: página, depois cima→baixo, esquerda→direita. */
  function findOccurrences(pages, query) {
    var out = [];
    (pages || []).forEach(function (p) {
      findInItems(p.items, query).forEach(function (hit) {
        out.push({ page: p.page, x: hit.x, y: hit.y, w: hit.w, h: hit.h,
                   text: hit.text });
      });
    });
    return out.sort(function (a, b) {
      return a.page - b.page || a.y - b.y || a.x - b.x;
    });
  }

  /* Token sob um ponto da página (clique no esquema -> placa):
   * acha o item de texto e extrai a palavra clicada. */
  function tokenAt(items, x, y) {
    var best = null;
    (items || []).forEach(function (item) {
      if (x >= item.x - 1 && x <= item.x + item.w + 1 &&
          y >= item.y - 1 && y <= item.y + item.h + 1) {
        if (!best || item.w * item.h < best.w * best.h) best = item;
      }
    });
    if (!best) return null;
    var str = String(best.str || '');
    var ratio = best.w > 0 ? (x - best.x) / best.w : 0;
    var idx = Math.min(str.length - 1, Math.max(0, Math.floor(ratio * str.length)));
    var isWord = function (ch) { return /[A-Za-z0-9_+.#-]/.test(ch || ''); };
    if (!isWord(str.charAt(idx))) {
      // clicou num separador: tenta o vizinho mais perto
      if (isWord(str.charAt(idx - 1))) idx -= 1;
      else if (isWord(str.charAt(idx + 1))) idx += 1;
      else return null;
    }
    var a = idx, b = idx;
    while (a > 0 && isWord(str.charAt(a - 1))) a--;
    while (b < str.length - 1 && isWord(str.charAt(b + 1))) b++;
    var token = str.slice(a, b + 1).replace(/^[.#-]+|[.#-]+$/g, '');
    return token ? { token: token, item: best } : null;
  }

  /* Cara de referência de componente (PU4103, R8625, Q12, CN2) ou
   * de rede (+5VALW, VCC_GFXCORE, GND)? P/ o clique no esquema não
   * tentar selecionar palavra comum do texto. */
  function looksLikeRef(token) {
    var t = normalizeText(token);
    if (!t || t.length < 2) return false;
    if (/^[A-Z]{1,4}\d{1,6}[A-Z]?$/.test(t)) return true;      // PU4103, R12
    if (/^\+?\d+V\d*[A-Z0-9_]*$/.test(t)) return true;          // +5V, 3V3ALW
    if (/^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/.test(t)) return true;   // VCC_GFXCORE
    if (/^(GND|VIN|VBAT|B\+|PPBUS|VCC|VDD|VCORE)$/.test(t)) return true;
    return false;
  }

  var api = {
    SCHEMATIC_EXTS: SCHEMATIC_EXTS, MODES: MODES,
    extOf: extOf, isSchematicName: isSchematicName, isPdfName: isPdfName,
    sanitizeMode: sanitizeMode, nextMode: nextMode, toggleMode: toggleMode,
    clampSplit: clampSplit,
    fitScale: fitScale, clampScale: clampScale, stepIndex: stepIndex,
    normalizeText: normalizeText, queryVariants: queryVariants,
    itemRect: itemRect, matchIndexes: matchIndexes,
    findInItems: findInItems, findOccurrences: findOccurrences,
    tokenAt: tokenAt, looksLikeRef: looksLikeRef
  };

  /* ---------- interface (só no navegador) ---------- */
  if (typeof document !== 'undefined' && typeof window !== 'undefined' &&
      document.getElementById && document.getElementById('stage')) {
    initUI(api);
  }
  return api;

  function initUI(S) {
    var stage = document.getElementById('stage');
    if (!stage) return;
    var PREF_KEY = 'boardviewerplus.schematic';

    var st = {
      mode: 'board', split: 50, follow: true,
      kind: '',            // '' | 'pdf' | 'image'
      name: '', doc: null, numPages: 0, page: 1,
      pageW: 0, pageH: 0,  // pontos da página atual
      scale: 1, ox: 0, oy: 0, renderedScale: 0, fit: true,
      pagesText: {},       // page -> [{str,x,y,w,h}]
      indexed: 0, indexing: false, hasText: null,
      query: '', hits: [], hitIdx: -1, syncLabel: '',
      loadToken: 0, renderTask: null, pdfjs: null, img: null,
      renderedPage: 0, renderedKey: '', renderPromise: null, hlSig: ''
    };
    try {
      var saved = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
      if (saved) {
        st.split = S.clampSplit(saved.split);
        st.follow = saved.follow !== false;
      }
    } catch (e) { /* sem localStorage: vale a sessão */ }
    function savePrefs() {
      try {
        localStorage.setItem(PREF_KEY, JSON.stringify(
          { split: st.split, follow: st.follow }));
      } catch (e) { /* idem */ }
    }

    /* ----- DOM injetado no palco ----- */
    var pane = document.createElement('section');
    pane.id = 'schPane';
    pane.setAttribute('aria-label', 'Esquema elétrico');
    pane.hidden = true;
    pane.innerHTML =
      '<div class="sch-head">' +
        '<span class="sch-title">📐 Esquema</span>' +
        '<span class="sch-file" id="schFile">nenhum arquivo</span>' +
        '<span class="sch-modes" role="group" aria-label="Modo de tela">' +
          '<button type="button" data-sch-mode="board" title="Só a placa (E alterna)">Placa</button>' +
          '<button type="button" data-sch-mode="split" title="Placa e esquema lado a lado">Dividida</button>' +
          '<button type="button" data-sch-mode="schematic" title="Só o esquema">Esquema</button>' +
        '</span>' +
        '<button type="button" class="sch-btn" id="schOpenBtn" title="Abrir PDF/imagem do esquema elétrico">Abrir esquema…</button>' +
        '<button type="button" class="sch-btn sch-close" id="schCloseBtn" title="Voltar p/ só a placa" aria-label="Fechar esquema">×</button>' +
      '</div>' +
      '<div class="sch-bar">' +
        '<input type="search" id="schSearch" placeholder="Buscar no esquema (PU4103, +5V…)" autocomplete="off" aria-label="Buscar texto no esquema">' +
        '<button type="button" class="sch-btn" id="schPrevHit" title="Ocorrência anterior">‹</button>' +
        '<span class="sch-count" id="schCount"></span>' +
        '<button type="button" class="sch-btn" id="schNextHit" title="Próxima ocorrência">›</button>' +
        '<span class="sch-sep"></span>' +
        '<button type="button" class="sch-btn" id="schPrevPage" title="Página anterior">◀</button>' +
        '<span class="sch-page"><input type="number" id="schPageNum" min="1" value="1" aria-label="Página">/<span id="schPageTotal">–</span></span>' +
        '<button type="button" class="sch-btn" id="schNextPage" title="Próxima página">▶</button>' +
        '<span class="sch-sep"></span>' +
        '<button type="button" class="sch-btn" id="schZoomOut" title="Afastar">−</button>' +
        '<span class="sch-zoom" id="schZoom">100%</span>' +
        '<button type="button" class="sch-btn" id="schZoomIn" title="Aproximar">+</button>' +
        '<button type="button" class="sch-btn" id="schFit" title="Enquadrar a página">Enquadrar</button>' +
        '<label class="sch-follow" title="Selecionar na placa procura e destaca no esquema">' +
          '<input type="checkbox" id="schFollow"> seguir seleção</label>' +
      '</div>' +
      '<div class="sch-view" id="schView">' +
        '<div class="sch-pagewrap" id="schPageWrap">' +
          '<canvas id="schCanvas"></canvas>' +
          '<img id="schImg" alt="Esquema elétrico" hidden>' +
          '<div class="sch-highlights" id="schHighlights"></div>' +
        '</div>' +
        '<div class="sch-empty" id="schEmpty">' +
          '<h3>Nenhum esquema aberto</h3>' +
          '<p>Abra o <strong>PDF do esquema elétrico</strong> desta placa ' +
          '(ou uma imagem dele) e ele fica ao lado do boardview: ' +
          '<strong>tecla E</strong> alterna placa / tela dividida / só esquema.</p>' +
          '<p>Selecionando um componente ou rede na placa, o app procura ' +
          'a referência no esquema e destaca onde ela está — e clicando ' +
          'numa referência no esquema, seleciona de volta na placa.</p>' +
          '<button type="button" class="btn primary" id="schEmptyOpen">Abrir esquema (PDF/imagem)…</button>' +
          '<p class="muted">Também pode arrastar o PDF p/ cá, ou soltar ' +
          'boardview + PDF juntos na janela. Esquema escaneado (sem ' +
          'camada de texto) abre e dá zoom, mas não tem busca.</p>' +
        '</div>' +
      '</div>' +
      '<div class="sch-status" id="schStatus"></div>' +
      '<input type="file" id="schFileInput" accept=".pdf,image/png,image/jpeg,image/webp,image/gif,image/bmp" hidden>';
    stage.appendChild(pane);
    var divider = document.createElement('div');
    divider.id = 'schDivider';
    divider.title = 'Arraste p/ ajustar a divisão placa/esquema';
    divider.hidden = true;
    stage.appendChild(divider);

    var $ = function (id) { return document.getElementById(id); };
    var view = $('schView'), wrap = $('schPageWrap'), canvas = $('schCanvas'),
        img = $('schImg'), highlights = $('schHighlights'),
        statusEl = $('schStatus'), countEl = $('schCount');

    function status(msg) { statusEl.textContent = msg || ''; }
    function esc(s) {
      return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
      });
    }

    /* ----- botão na barra de ferramentas ----- */
    var toolBtn = null;
    (function addToolButton() {
      var toolbar = document.querySelector('.toolbar');
      if (!toolbar) return;
      toolBtn = document.createElement('button');
      toolBtn.type = 'button';
      toolBtn.className = 'tool tool-win';
      toolBtn.id = 'schematicBtn';
      toolBtn.setAttribute('aria-pressed', 'false');
      toolBtn.title = 'Esquema elétrico ao lado da placa: alternar/dividir a tela e ' +
        'selecionar o componente nos dois (E alterna, Shift+E abre o PDF)';
      toolBtn.innerHTML =
        '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
        'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<rect x="3" y="4" width="8" height="16" rx="1"/><rect x="13" y="4" width="8" height="16" rx="1"/>' +
        '<path d="M6 9h2M6 13h2M16 9h2M16 13h2"/></svg>' +
        '<span class="tool-label">Esquema</span>';
      var anchor = toolbar.querySelector('[data-window="inspector"]');
      if (anchor && anchor.nextSibling) toolbar.insertBefore(toolBtn, anchor.nextSibling);
      else toolbar.appendChild(toolBtn);
      toolBtn.addEventListener('click', function () {
        var next = S.toggleMode(st.mode);
        setMode(next);
        if (next === 'split' && !st.kind) openPicker();
      });
    })();

    /* ----- modos de tela ----- */
    function setMode(mode) {
      st.mode = S.sanitizeMode(mode);
      stage.classList.toggle('sch-split', st.mode === 'split');
      stage.classList.toggle('sch-full', st.mode === 'schematic');
      stage.style.setProperty('--sch-split', st.split + '%');
      pane.hidden = st.mode === 'board';
      divider.hidden = st.mode !== 'split';
      pane.querySelectorAll('[data-sch-mode]').forEach(function (btn) {
        btn.classList.toggle('active',
          btn.getAttribute('data-sch-mode') === st.mode);
      });
      document.querySelectorAll('[data-sch-mode-check]').forEach(function (item) {
        var on = item.getAttribute('data-sch-mode-check') === st.mode;
        var tick = item.querySelector('.tick');
        if (tick) tick.textContent = on ? '✓' : '';
        item.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      if (toolBtn) {
        toolBtn.classList.toggle('active', st.mode !== 'board');
        toolBtn.setAttribute('aria-pressed', st.mode !== 'board' ? 'true' : 'false');
      }
      // o canvas da placa muda de largura: avisa o app p/ redesenhar
      window.dispatchEvent(new Event('resize'));
      if (st.mode !== 'board' && st.kind) {
        if (st.fit) fitPage(false);
        renderPage();
      }
    }
    pane.querySelectorAll('[data-sch-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setMode(btn.getAttribute('data-sch-mode'));
      });
    });
    $('schCloseBtn').addEventListener('click', function () { setMode('board'); });
    document.querySelectorAll('[data-sch-mode-check]').forEach(function (item) {
      item.addEventListener('click', function () {
        setMode(item.getAttribute('data-sch-mode-check'));
      });
    });
    document.querySelectorAll('[data-schematic-open]').forEach(function (item) {
      item.addEventListener('click', function () {
        if (st.mode === 'board') setMode('split');
        openPicker();
      });
    });

    /* divisor arrastável da tela dividida */
    divider.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      try { divider.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
      function onMove(ev) {
        var r = stage.getBoundingClientRect();
        if (!r.width) return;
        st.split = S.clampSplit((ev.clientX - r.left) / r.width * 100);
        stage.style.setProperty('--sch-split', st.split + '%');
        window.dispatchEvent(new Event('resize'));
        if (st.fit) fitPage(false);
        layoutPage();
      }
      function onUp() {
        divider.removeEventListener('pointermove', onMove);
        divider.removeEventListener('pointerup', onUp);
        divider.removeEventListener('pointercancel', onUp);
        savePrefs();
        renderPage();
      }
      divider.addEventListener('pointermove', onMove);
      divider.addEventListener('pointerup', onUp);
      divider.addEventListener('pointercancel', onUp);
    });

    /* ----- abrir arquivo ----- */
    function openPicker() { $('schFileInput').click(); }
    $('schOpenBtn').addEventListener('click', openPicker);
    $('schEmptyOpen').addEventListener('click', openPicker);
    $('schFileInput').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) openSchematic(e.target.files[0]);
      e.target.value = '';
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      pane.addEventListener(ev, function (e) {
        e.preventDefault(); e.stopPropagation();
        pane.classList.add('sch-dragover');
      });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      pane.addEventListener(ev, function (e) {
        e.preventDefault(); e.stopPropagation();
        pane.classList.remove('sch-dragover');
      });
    });
    pane.addEventListener('drop', function (e) {
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length) openSchematic(files[0]);
    });

    function loadPdfJs() {
      if (st.pdfjs) return Promise.resolve(st.pdfjs);
      // import() dinâmico: os ~1,9 MB do pdf.js só carregam quando
      // um esquema é aberto pela primeira vez (sem CDN, arquivo local)
      var self = document.querySelector('script[src$="js/schematic.js"]');
      var base = self ? self.src : window.location.href;
      return import(new URL('vendor/pdfjs/pdf.min.mjs', base).href)
        .then(function (pdfjs) {
          pdfjs.GlobalWorkerOptions.workerSrc =
            new URL('vendor/pdfjs/pdf.worker.min.mjs', base).href;
          st.pdfjs = pdfjs;
          return pdfjs;
        });
    }

    function openSchematic(file) {
      if (!file) return Promise.resolve(false);
      var token = ++st.loadToken;
      if (st.mode === 'board') setMode('split');
      status('Abrindo esquema “' + file.name + '”…');
      var isPdf = S.isPdfName(file.name) || file.type === 'application/pdf';
      var done = isPdf ? openPdf(file, token) : openImage(file, token);
      return done.then(function (ok) {
        if (ok && token === st.loadToken) {
          $('schFile').textContent = st.name;
          $('schEmpty').hidden = true;
          if (st.syncLabel) syncToLabel(st.syncLabel, true);
        }
        return ok;
      }).catch(function (e) {
        if (token === st.loadToken)
          status('Não consegui abrir o esquema “' + file.name + '”: ' +
            (e && e.message ? e.message : e));
        return false;
      });
    }

    function resetDoc(kind, name) {
      if (st.doc && st.doc.destroy) { try { st.doc.destroy(); } catch (e) {} }
      st.kind = kind; st.name = name; st.doc = null; st.img = null;
      st.numPages = 0; st.page = 1; st.pagesText = {}; st.indexed = 0;
      st.hasText = null; st.hits = []; st.hitIdx = -1; st.fit = true;
      countEl.textContent = '';
      highlights.innerHTML = '';
    }

    function openPdf(file, token) {
      return Promise.all([loadPdfJs(), file.arrayBuffer()]).then(function (r) {
        var pdfjs = r[0], data = new Uint8Array(r[1]);
        var task = pdfjs.getDocument({ data: data });
        task.onPassword = function (updatePassword, reason) {
          var pw = window.prompt(
            (reason === 2 ? 'Senha incorreta. ' : '') +
            'Este PDF do esquema é protegido por senha:', '');
          if (pw) updatePassword(pw);
        };
        return task.promise;
      }).then(function (doc) {
        if (token !== st.loadToken) { doc.destroy(); return false; }
        resetDoc('pdf', file.name);
        st.doc = doc; st.numPages = doc.numPages;
        $('schPageTotal').textContent = String(doc.numPages);
        img.hidden = true; canvas.hidden = false;
        return showPage(1, true).then(function () {
          status('Esquema aberto: ' + file.name + ' · ' + doc.numPages +
            (doc.numPages === 1 ? ' página' : ' páginas') +
            '. Selecione um componente/rede na placa p/ achar aqui.');
          indexText(token);
          return true;
        });
      });
    }

    function openImage(file, token) {
      return new Promise(function (resolve, reject) {
        var url = URL.createObjectURL(file);
        var image = new Image();
        image.onload = function () {
          if (token !== st.loadToken) { URL.revokeObjectURL(url); resolve(false); return; }
          resetDoc('image', file.name);
          st.img = image; st.numPages = 1;
          st.pageW = image.naturalWidth; st.pageH = image.naturalHeight;
          $('schPageTotal').textContent = '1';
          $('schPageNum').value = '1';
          canvas.hidden = true;
          img.src = url; img.hidden = false;
          st.renderedScale = 1;
          fitPage(true);
          status('Imagem do esquema aberta: ' + file.name +
            '. Imagem não tem camada de texto: zoom/pan funcionam, ' +
            'busca e sincronização automática não.');
          resolve(true);
        };
        image.onerror = function () {
          URL.revokeObjectURL(url);
          reject(new Error('formato de imagem não reconhecido'));
        };
        image.src = url;
      });
    }

    /* ----- páginas, zoom e pan ----- */
    function viewSize() {
      var r = view.getBoundingClientRect();
      return { w: Math.max(50, r.width), h: Math.max(50, r.height) };
    }
    function fitPage(render) {
      if (!st.pageW || !st.pageH) return;
      var v = viewSize();
      st.scale = S.clampScale(S.fitScale(st.pageW, st.pageH, v.w - 16, v.h - 16));
      st.ox = (v.w - st.pageW * st.scale) / 2;
      st.oy = (v.h - st.pageH * st.scale) / 2;
      st.fit = true;
      layoutPage();
      if (render) renderPage();
    }
    function layoutPage() {
      var k = st.renderedScale ? st.scale / st.renderedScale : 1;
      wrap.style.transform = 'translate(' + st.ox + 'px,' + st.oy + 'px)' +
        (k !== 1 ? ' scale(' + k + ')' : '');
      $('schZoom').textContent = Math.round(st.scale * 100) + '%';
      drawHighlights();
    }
    function centerOn(hit, zoomIn) {
      var v = viewSize();
      if (zoomIn && st.scale < 1.6) st.scale = 1.6;
      st.fit = false;
      st.ox = v.w / 2 - (hit.x + hit.w / 2) * st.scale;
      st.oy = v.h / 2 - (hit.y + hit.h / 2) * st.scale;
      layoutPage();
      renderPage();
    }

    function showPage(num, fit) {
      if (!st.doc) return Promise.resolve();
      st.page = Math.min(st.numPages, Math.max(1, Math.round(num) || 1));
      $('schPageNum').value = String(st.page);
      var token = st.loadToken;
      return st.doc.getPage(st.page).then(function (page) {
        if (token !== st.loadToken) return;
        var vp = page.getViewport({ scale: 1 });
        st.pageW = vp.width; st.pageH = vp.height;
        st._page = page;
        if (fit || st.fit) fitPage(false);
        return renderPage().then(function () { drawHighlights(); });
      });
    }
    var renderTimer = null;
    function renderPage() {
      if (st.kind === 'image') { layoutPage(); return Promise.resolve(); }
      if (!st.doc || !st._page || st.mode === 'board') return Promise.resolve();
      var page = st._page, scale = st.scale, token = st.loadToken;
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      // Anti-piscar (v25.21): redesenhar a mesma página na mesma
      // escala apagava o canvas (canvas.width= limpa) e o PDF
      // voltava em branco por um instante — a cada resize/sync.
      var renderKey = token + '|' + st.page + '|' + scale.toFixed(4) +
        '|' + dpr;
      if (renderKey === st.renderedKey && st.renderedPage === st.page) {
        layoutPage();
        return Promise.resolve();
      }
      if (renderKey === st._renderingKey && st.renderPromise)
        return st.renderPromise;
      st._renderingKey = renderKey;
      var vp = page.getViewport({ scale: scale * dpr });
      // teto de pixels: página gigante em zoom alto não trava a máquina
      var maxPx = 9000;
      if (vp.width > maxPx || vp.height > maxPx) {
        var f = maxPx / Math.max(vp.width, vp.height);
        vp = page.getViewport({ scale: scale * dpr * f });
      }
      var cw = Math.max(1, Math.floor(vp.width));
      var ch = Math.max(1, Math.floor(vp.height));
      if (canvas.width !== cw) canvas.width = cw;
      if (canvas.height !== ch) canvas.height = ch;
      canvas.style.width = (st.pageW * scale) + 'px';
      canvas.style.height = (st.pageH * scale) + 'px';
      wrap.style.width = (st.pageW * scale) + 'px';
      wrap.style.height = (st.pageH * scale) + 'px';
      if (st.renderTask) { try { st.renderTask.cancel(); } catch (e) {} }
      var task = page.render({ canvasContext: canvas.getContext('2d'), viewport: vp });
      st.renderTask = task;
      st.renderPromise = task.promise.then(function () {
        if (token !== st.loadToken) return;
        st.renderedScale = scale;
        st.renderedPage = st.page;
        st.renderedKey = renderKey;
        layoutPage();
      }).catch(function (e) {
        if (st._renderingKey === renderKey) st._renderingKey = '';
        if (e && e.name !== 'RenderingCancelledException' && token === st.loadToken)
          status('Erro ao desenhar a página ' + st.page + ': ' + e.message);
      });
      return st.renderPromise;
    }
    function scheduleRender() {
      clearTimeout(renderTimer);
      renderTimer = setTimeout(renderPage, 140);
    }
    function zoomAt(cx, cy, factor) {
      var old = st.scale;
      st.scale = S.clampScale(old * factor);
      if (st.scale === old) return;
      st.fit = false;
      st.ox = cx - (cx - st.ox) * (st.scale / old);
      st.oy = cy - (cy - st.oy) * (st.scale / old);
      layoutPage();
      scheduleRender();
    }
    view.addEventListener('wheel', function (e) {
      if (!st.kind) return;
      e.preventDefault();
      var r = view.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top,
        e.deltaY < 0 ? 1.18 : 1 / 1.18);
    }, { passive: false });

    var drag = null;
    view.addEventListener('pointerdown', function (e) {
      if (!st.kind || e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, ox: st.ox, oy: st.oy, moved: false };
      try { view.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
      view.classList.add('sch-dragging');
    });
    view.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      st.ox = drag.ox + dx; st.oy = drag.oy + dy;
      layoutPage();
    });
    view.addEventListener('pointerup', function (e) {
      var wasDrag = drag && drag.moved;
      drag = null;
      view.classList.remove('sch-dragging');
      if (wasDrag || !st.kind) return;
      clickSchematic(e);
    });
    view.addEventListener('pointercancel', function () {
      drag = null; view.classList.remove('sch-dragging');
    });

    /* Clique no esquema -> seleciona na placa (caminho inverso). */
    function clickSchematic(e) {
      if (st.kind !== 'pdf') return;
      var r = view.getBoundingClientRect();
      var px = (e.clientX - r.left - st.ox) / st.scale;
      var py = (e.clientY - r.top - st.oy) / st.scale;
      ensurePageText(st.page).then(function (items) {
        var hit = S.tokenAt(items, px, py);
        if (!hit) return;
        if (!S.looksLikeRef(hit.token)) {
          status('“' + hit.token + '” não parece referência/rede da placa.');
          return;
        }
        if (window.__selectFromSchematic &&
            window.__selectFromSchematic(hit.token)) {
          status('Selecionado na placa a partir do esquema: ' + hit.token);
        } else {
          status('Não achei “' + hit.token + '” no boardview aberto.');
        }
      });
    }

    $('schZoomIn').addEventListener('click', function () {
      var v = viewSize(); zoomAt(v.w / 2, v.h / 2, 1.3);
    });
    $('schZoomOut').addEventListener('click', function () {
      var v = viewSize(); zoomAt(v.w / 2, v.h / 2, 1 / 1.3);
    });
    $('schFit').addEventListener('click', function () { fitPage(true); });
    $('schPrevPage').addEventListener('click', function () { showPage(st.page - 1); });
    $('schNextPage').addEventListener('click', function () { showPage(st.page + 1); });
    $('schPageNum').addEventListener('change', function (e) {
      showPage(parseInt(e.target.value, 10));
    });
    $('schFollow').checked = st.follow;
    $('schFollow').addEventListener('change', function (e) {
      st.follow = !!e.target.checked; savePrefs();
      if (st.follow && st.syncLabel) syncToLabel(st.syncLabel, false);
    });

    /* ----- camada de texto / índice ----- */
    function ensurePageText(num) {
      if (st.pagesText[num]) return Promise.resolve(st.pagesText[num]);
      if (!st.doc) return Promise.resolve([]);
      return st.doc.getPage(num).then(function (page) {
        var vp = page.getViewport({ scale: 1 });
        return page.getTextContent().then(function (tc) {
          var items = (tc.items || []).filter(function (it) {
            return it && typeof it.str === 'string' && it.str.trim();
          }).map(function (it) {
            var rect = S.itemRect(it.transform, it.width, it.height, vp.height);
            rect.str = it.str;
            return rect;
          });
          st.pagesText[num] = items;
          return items;
        });
      }).catch(function () { st.pagesText[num] = []; return []; });
    }
    /* Indexa o texto de todas as páginas em segundo plano, p/ a
     * busca achar a referência em qualquer página sem travar. */
    function indexText(token) {
      if (!st.doc || st.indexing) return;
      st.indexing = true;
      var total = st.numPages, done = 0, anyText = false;
      function step() {
        if (token !== st.loadToken || !st.doc) { st.indexing = false; return; }
        if (done >= total) {
          st.indexing = false;
          st.hasText = anyText;
          if (!anyText)
            status('Este PDF não tem camada de texto (parece escaneado): ' +
              'dá p/ ver e dar zoom, mas busca e sincronização com a ' +
              'placa não funcionam nele.');
          else if (st.query) runSearch(st.query, false);
          return;
        }
        var batch = [];
        for (var i = 0; i < 4 && done + i < total; i++)
          batch.push(ensurePageText(done + i + 1));
        Promise.all(batch).then(function (lists) {
          lists.forEach(function (items) { if (items.length) anyText = true; });
          done += batch.length;
          st.indexed = done;
          if (total > 20 && done < total)
            status('Indexando o texto do esquema… ' + done + '/' + total + ' páginas');
          setTimeout(step, 0);
        });
      }
      step();
    }
    function indexedPages() {
      return Object.keys(st.pagesText).map(function (k) {
        return { page: +k, items: st.pagesText[k] };
      });
    }

    /* ----- busca e sincronização ----- */
    function drawHighlights() {
      // layoutPage chama isto a cada resize/arrastar: sem cache os
      // destaques eram recriados e piscavam junto (v25.21).
      var sig = st.page + '|' + st.hitIdx + '|' +
        (st.renderedScale || st.scale) + '|' + st.hits.length + '|' +
        (st.hits[st.hitIdx] ? st.hits[st.hitIdx].x + ',' +
          st.hits[st.hitIdx].y : '');
      if (sig === st.hlSig && highlights.childNodes.length) return;
      st.hlSig = sig;
      highlights.innerHTML = '';
      if (!st.hits.length) { st.hlSig = ''; return; }
      var scale = st.renderedScale || st.scale;
      st.hits.forEach(function (hit, i) {
        if (hit.page !== st.page) return;
        var el = document.createElement('div');
        el.className = 'sch-hit' + (i === st.hitIdx ? ' current' : '');
        el.style.left = (hit.x * scale - 2) + 'px';
        el.style.top = (hit.y * scale - 2) + 'px';
        el.style.width = (hit.w * scale + 4) + 'px';
        el.style.height = (hit.h * scale + 4) + 'px';
        el.title = hit.text + ' — clique p/ selecionar na placa';
        el.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
        el.addEventListener('click', function (e) {
          e.stopPropagation();
          goHit(i, false);
          if (window.__selectFromSchematic)
            window.__selectFromSchematic(st.query);
        });
        highlights.appendChild(el);
      });
    }
    function updateCount() {
      countEl.textContent = st.hits.length
        ? (st.hitIdx + 1) + '/' + st.hits.length : '';
    }
    function goHit(i, center) {
      if (!st.hits.length) return;
      st.hitIdx = S.stepIndex(i, st.hits.length, 0);
      var hit = st.hits[st.hitIdx];
      updateCount();
      var go = function () {
        if (center !== false) centerOn(hit, true);
        else drawHighlights();
      };
      if (hit.page !== st.page) showPage(hit.page).then(go);
      else go();
    }
    function runSearch(query, announce) {
      st.query = String(query || '').trim();
      if (!st.query) { st.hits = []; st.hitIdx = -1; updateCount(); drawHighlights(); return; }
      if (st.kind !== 'pdf') {
        if (announce) status(st.kind === 'image'
          ? 'Imagem não tem texto p/ buscar.'
          : 'Abra o PDF do esquema p/ buscar.');
        return;
      }
      st.hits = S.findOccurrences(indexedPages(), st.query);
      // começa pela ocorrência da página atual, se houver
      var start = 0;
      for (var i = 0; i < st.hits.length; i++)
        if (st.hits[i].page === st.page) { start = i; break; }
      st.hitIdx = st.hits.length ? start : -1;
      updateCount();
      if (st.hits.length) {
        goHit(start, true);
        status('“' + st.query + '”: ' + st.hits.length +
          (st.hits.length === 1 ? ' ocorrência' : ' ocorrências') +
          ' no esquema' + (st.indexing ? ' (ainda indexando…)' : '') + '.');
      } else {
        drawHighlights();
        if (announce !== false)
          status(st.hasText === false
            ? 'Sem camada de texto neste PDF: não dá p/ buscar “' + st.query + '”.'
            : 'Não achei “' + st.query + '” no esquema' +
              (st.indexing ? ' (ainda indexando o texto…)' : '') + '.');
      }
    }
    var searchTimer = null;
    $('schSearch').addEventListener('input', function (e) {
      clearTimeout(searchTimer);
      var q = e.target.value;
      searchTimer = setTimeout(function () { runSearch(q, true); }, 350);
    });
    $('schSearch').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (st.hits.length && S.normalizeText(e.target.value) ===
            S.normalizeText(st.query))
          goHit(S.stepIndex(st.hitIdx, st.hits.length, e.shiftKey ? -1 : 1), true);
        else runSearch(e.target.value, true);
      }
      e.stopPropagation();
    });
    $('schNextHit').addEventListener('click', function () {
      goHit(S.stepIndex(st.hitIdx, st.hits.length, 1), true);
    });
    $('schPrevHit').addEventListener('click', function () {
      goHit(S.stepIndex(st.hitIdx, st.hits.length, -1), true);
    });

    /* Seleção na placa -> esquema. Só age com o painel visível e
     * "seguir seleção" ligado; guarda o rótulo p/ quando abrir. */
    function syncToLabel(label, force) {
      var nextLabel = String(label || '');
      // mesma seleção de novo (clique repetido/re-render da lista):
      // não re-centraliza nem re-renderiza o PDF (piscava, v25.21)
      if (!force && nextLabel && nextLabel === st.syncLabel &&
          st.query === nextLabel && st.mode !== 'board' && st.kind)
        return;
      st.syncLabel = nextLabel;
      if (!st.syncLabel) {
        st.hits = []; st.hitIdx = -1; st.query = '';
        updateCount(); drawHighlights();
        return;
      }
      if (!st.kind || st.mode === 'board') return;
      if (!st.follow && !force) return;
      var input = $('schSearch');
      if (input && document.activeElement !== input) input.value = st.syncLabel;
      runSearch(st.syncLabel, true);
    }
    window.__schematicSync = syncToLabel;
    window.__openSchematicFile = openSchematic;
    window.__schematicMode = function () { return st.mode; };
    window.__setSchematicMode = setMode;
    // gancho p/ smoke test: estado sem expor o documento inteiro
    window.__schematicState = function () {
      return { mode: st.mode, kind: st.kind, name: st.name, page: st.page,
               numPages: st.numPages, hits: st.hits.length,
               hitIdx: st.hitIdx, query: st.query, hasText: st.hasText,
               indexed: st.indexed, scale: st.scale };
    };

    /* Tecla E alterna placa/dividida/esquema; Shift+E abre o PDF. */
    document.addEventListener('keydown', function (e) {
      if (e.repeat) return; // segurar E não fica alternando/piscando
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' ||
          (e.target && e.target.isContentEditable)) return;
      if (e.key.toLowerCase() !== 'e') return;
      e.preventDefault();
      if (e.shiftKey) {
        if (st.mode === 'board') setMode('split');
        openPicker();
      } else {
        setMode(S.nextMode(st.mode));
        if (st.mode !== 'board' && !st.kind)
          status('Abra o PDF do esquema p/ ver ao lado da placa.');
      }
    });

    window.addEventListener('resize', function () {
      if (st.mode !== 'board' && st.kind && st.fit) fitPage(false);
      layoutPage();
    });

    setMode('board');
  }
});
