/* BoardViewer Plus — busca de arquivos boardview/esquemático (links externos).
   Só monta buscas prontas e guarda o histórico local; não baixa nada. */
(function (global) {
  'use strict';

  var EXTENSIONS = ['brd', 'bdv', 'fz', 'cad', 'bvr', 'bv', 'asc', 'cst', 'cae'];
  var ARCHIVE_REPO = 'vietluu2020/laptop-motherboard-schematics-boardview-bios-archive';
  var HISTORY_KEY = 'boardviewerplus.fileSearchHistory';
  var HISTORY_MAX = 10;

  function cleanModel(model) {
    return String(model || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  }

  function buildSearches(model) {
    var m = cleanModel(model);
    if (!m) return [];
    var quoted = '"' + m.replace(/"/g, '') + '"';
    var extQuery = EXTENSIONS.map(function (e) { return 'path:*.' + e; }).join(' OR ');
    function gh(q, type) {
      return 'https://github.com/search?q=' + encodeURIComponent(q) + '&type=' + type;
    }
    function web(q) {
      return 'https://www.bing.com/search?q=' + encodeURIComponent(q);
    }
    return [
      {
        id: 'github-code',
        label: 'GitHub — arquivos boardview',
        hint: 'Código/arquivos .brd .bdv .fz .cad .bvr com esse modelo',
        url: gh(quoted + ' (' + extQuery + ')', 'code')
      },
      {
        id: 'github-repos',
        label: 'GitHub — repositórios',
        hint: 'Repositórios de boardview/esquemático com esse modelo',
        url: gh(m + ' boardview schematic', 'repositories')
      },
      {
        id: 'archive',
        label: 'Acervo de esquemáticos (GitHub)',
        hint: 'Busca dentro do índice ' + ARCHIVE_REPO,
        url: gh('repo:' + ARCHIVE_REPO + ' ' + quoted, 'code')
      },
      {
        id: 'archive-repo',
        label: 'Abrir o acervo',
        hint: 'Página do repositório-índice de esquemáticos/boardviews',
        url: 'https://github.com/' + ARCHIVE_REPO
      },
      {
        id: 'web-schematic',
        label: 'Web — esquemático PDF',
        hint: 'Busca geral por esquemático em PDF desse modelo',
        url: web(m + ' schematic pdf boardview')
      },
      {
        id: 'web-boardview',
        label: 'Web — boardview',
        hint: 'Busca geral por arquivo boardview desse modelo',
        url: web(m + ' boardview brd bdv fz cad download')
      }
    ];
  }

  function addHistory(list, model) {
    var m = cleanModel(model);
    if (!m) return (list || []).slice(0, HISTORY_MAX);
    var out = [m];
    (list || []).forEach(function (item) {
      var v = cleanModel(item);
      if (v && v.toLowerCase() !== m.toLowerCase() && out.length < HISTORY_MAX) out.push(v);
    });
    return out;
  }

  var api = {
    EXTENSIONS: EXTENSIONS,
    ARCHIVE_REPO: ARCHIVE_REPO,
    HISTORY_KEY: HISTORY_KEY,
    cleanModel: cleanModel,
    buildSearches: buildSearches,
    addHistory: addHistory
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BoardFileSearch = api;

  /* ===== Interface (só no navegador) ===== */
  if (typeof document === 'undefined') return;

  function $(id) { return document.getElementById(id); }
  var modal = $('fileSearchModal');
  if (!modal) return;
  var input = $('fileSearchInput');
  var results = $('fileSearchResults');
  var historyBox = $('fileSearchHistory');
  var history = [];
  try { history = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch (e) { history = []; }
  if (!Array.isArray(history)) history = [];

  function saveHistory(model) {
    history = addHistory(history, model);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); } catch (e) { /* só nesta sessão */ }
    renderHistory();
  }

  function renderHistory() {
    historyBox.innerHTML = '';
    if (!history.length) {
      historyBox.innerHTML = '<span class="muted">Nenhuma busca recente.</span>';
      return;
    }
    history.forEach(function (item) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'fs-chip';
      chip.textContent = item;
      chip.title = 'Buscar de novo: ' + item;
      chip.addEventListener('click', function () {
        input.value = item;
        renderResults();
        input.focus();
      });
      historyBox.appendChild(chip);
    });
    var clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'fs-chip fs-clear';
    clear.textContent = 'Limpar histórico';
    clear.addEventListener('click', function () {
      history = [];
      try { localStorage.removeItem(HISTORY_KEY); } catch (e) { /* ok */ }
      renderHistory();
    });
    historyBox.appendChild(clear);
  }

  function renderResults() {
    var model = cleanModel(input.value);
    results.innerHTML = '';
    if (!model) {
      results.innerHTML = '<p class="muted">Digite o modelo da placa (ex.: ASUS H81M-E, LA-9981P, NM-A271) e escolha onde procurar.</p>';
      return;
    }
    buildSearches(model).forEach(function (s) {
      var a = document.createElement('a');
      a.className = 'fs-result';
      a.href = s.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      var strong = document.createElement('strong');
      strong.textContent = s.label;
      var small = document.createElement('small');
      small.textContent = s.hint;
      a.appendChild(strong);
      a.appendChild(small);
      a.addEventListener('click', function () { saveHistory(model); });
      results.appendChild(a);
    });
  }

  function open() {
    modal.hidden = false;
    if (!input.value.trim()) {
      var info = $('fileInfo');
      var name = info ? info.textContent.trim() : '';
      if (name && name !== 'Nenhum arquivo aberto') {
        input.value = name.replace(/\.[a-z0-9_]+$/i, '').replace(/[_-]+/g, ' ');
      }
    }
    renderHistory();
    renderResults();
    setTimeout(function () { input.focus(); input.select(); }, 0);
  }
  function close() { modal.hidden = true; }
  global.__openFileSearch = open;

  document.querySelectorAll('[data-file-search]').forEach(function (btn) {
    btn.addEventListener('click', open);
  });
  $('closeFileSearchBtn').addEventListener('click', close);
  $('closeFileSearchTopBtn').addEventListener('click', close);
  modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
  input.addEventListener('input', renderResults);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      var first = results.querySelector('a.fs-result');
      if (first) { saveHistory(input.value); window.open(first.href, '_blank', 'noopener'); }
    }
    if (e.key === 'Escape') close();
    e.stopPropagation();
  });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (modal.hidden) open(); else close();
    } else if (e.key === 'Escape' && !modal.hidden) {
      close();
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
