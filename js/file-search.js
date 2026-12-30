/* BoardViewer Plus — busca de boardview/esquemático DENTRO do app.
   Usa a API pública do GitHub (sem token) e baixa o arquivo bruto para
   abrir direto no visualizador. Sem token: busca de código costuma exigir
   login (401) e há limites baixos (busca ~10/min, resto ~60/h por IP);
   por isso também varremos a árvore de arquivos dos repositórios achados
   e do acervo-índice, que funciona sem login. */
(function (global) {
  'use strict';

  var EXTENSIONS = ['brd', 'bdv', 'fz', 'cad', 'bvr', 'bv', 'asc', 'cst', 'cae',
    'kicad_pcb', 'ipc', 'd356', 'pcb', 'gencad', 'pos'];
  var ARCHIVE_REPO = 'vietluu2020/laptop-motherboard-schematics-boardview-bios-archive';
  var HISTORY_KEY = 'boardviewerplus.fileSearchHistory';
  var HISTORY_MAX = 10;
  var API = 'https://api.github.com';
  var MAX_DOWNLOAD = 60 * 1024 * 1024; // 60 MB: boardview maior que isso é raro
  var MAX_RESULTS = 40;
  var MAX_REPO_TREES = 6;

  function cleanModel(model) {
    return String(model || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  }
  function norm(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }
  function modelTokens(model) {
    return cleanModel(model).toLowerCase().split(/[^a-z0-9]+/)
      .filter(function (t) { return t.length >= 3; });
  }
  function extOf(path) {
    var m = /\.([a-z0-9_]+)$/i.exec(String(path || ''));
    return m ? m[1].toLowerCase() : '';
  }
  function isBoardFile(path) {
    return EXTENSIONS.indexOf(extOf(path)) !== -1;
  }
  function isPdf(path) { return extOf(path) === 'pdf'; }
  function baseName(path) {
    return String(path || '').split('/').pop() || 'arquivo';
  }
  function formatSize(bytes) {
    if (bytes == null || !isFinite(bytes)) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
    return (bytes / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB';
  }

  /* Pontua o quanto o caminho parece ser do modelo procurado. */
  function scorePath(model, path) {
    var p = norm(path), whole = norm(model);
    if (!p || !whole) return 0;
    var score = 0;
    if (p.indexOf(whole) !== -1) score += 100;
    modelTokens(model).forEach(function (t) {
      if (p.indexOf(norm(t)) !== -1) score += 25;
    });
    if (isBoardFile(path)) score += 10;
    if (isPdf(path)) score += 5;
    return score;
  }

  function rawUrl(repo, branch, path) {
    return 'https://raw.githubusercontent.com/' + repo + '/' +
      encodeURIComponent(branch || 'main') + '/' +
      String(path).split('/').map(encodeURIComponent).join('/');
  }

  function makeResult(repo, branch, path, size, source) {
    return {
      name: baseName(path), path: path, repo: repo, branch: branch || 'main',
      size: (typeof size === 'number' ? size : null),
      ext: extOf(path), pdf: isPdf(path), source: source || 'github',
      downloadUrl: rawUrl(repo, branch, path),
      htmlUrl: 'https://github.com/' + repo + '/blob/' +
        encodeURIComponent(branch || 'main') + '/' +
        String(path).split('/').map(encodeURIComponent).join('/')
    };
  }

  function parseCodeSearch(json) {
    return ((json && json.items) || []).filter(function (it) {
      return it && it.path && (isBoardFile(it.path) || isPdf(it.path)) &&
        it.repository && it.repository.full_name;
    }).map(function (it) {
      return makeResult(it.repository.full_name,
        it.repository.default_branch || 'main', it.path, null, 'code');
    });
  }

  function parseRepoSearch(json) {
    return ((json && json.items) || []).filter(function (r) {
      return r && r.full_name;
    }).map(function (r) {
      return { fullName: r.full_name, branch: r.default_branch || 'main',
        description: r.description || '' };
    });
  }

  /* Filtra a árvore recursiva de um repositório pelos arquivos do modelo. */
  function parseTree(model, repo, branch, json) {
    var out = [];
    ((json && json.tree) || []).forEach(function (node) {
      if (!node || node.type !== 'blob' || !node.path) return;
      if (!isBoardFile(node.path) && !isPdf(node.path)) return;
      var score = scorePath(model, node.path);
      // No acervo-índice aceita qualquer boardview com algum token do modelo;
      // em repo comum exige o modelo (ou token forte) no caminho.
      if (score < 40) return;
      var r = makeResult(repo, branch, node.path, node.size,
        repo === ARCHIVE_REPO ? 'archive' : 'tree');
      r.score = score;
      out.push(r);
    });
    return out;
  }

  function apiError(status, headers, bodyMessage) {
    var remaining = headers && headers.get ? headers.get('x-ratelimit-remaining') : null;
    var reset = headers && headers.get ? headers.get('x-ratelimit-reset') : null;
    if ((status === 403 || status === 429) && String(remaining) === '0') {
      var when = reset ? new Date(Number(reset) * 1000) : null;
      var hh = when ? (' às ' + when.toLocaleTimeString('pt-BR',
        { hour: '2-digit', minute: '2-digit' })) : '';
      return 'Limite da API pública do GitHub atingido (sem login são poucas ' +
        'buscas por hora). Tente de novo' + hh + '.';
    }
    if (status === 401) return 'A busca de código do GitHub exige login; usei a busca por repositórios/arquivos.';
    if (status === 404) return 'Não encontrado no GitHub (404).';
    return 'GitHub respondeu ' + status + (bodyMessage ? ': ' + bodyMessage : '') + '.';
  }

  function ghFetch(fetchFn, url) {
    return fetchFn(url, { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (json) {
          if (!res.ok) {
            var err = new Error(apiError(res.status, res.headers, json && json.message));
            err.status = res.status;
            throw err;
          }
          return json;
        });
      }, function () {
        throw new Error('Sem internet ou GitHub inacessível. Confira a conexão e tente de novo.');
      });
  }

  /* Busca completa: código (se a API deixar) + repositórios + árvores.
     Nunca rejeita por uma fonte só: devolve {results, warnings}. */
  function searchGitHub(model, fetchFn, opts) {
    opts = opts || {};
    var m = cleanModel(model);
    if (!m) return Promise.resolve({ results: [], warnings: [] });
    var warnings = [];
    var results = [];
    var seen = {};
    function add(list) {
      (list || []).forEach(function (r) {
        var key = (r.repo + '/' + r.path).toLowerCase();
        if (seen[key]) return;
        seen[key] = true;
        if (r.score == null) r.score = scorePath(m, r.path);
        results.push(r);
      });
    }
    var extQ = EXTENSIONS.concat(['pdf']).map(function (e) {
      return 'extension:' + e;
    }).join(' OR ');
    var codeQ = encodeURIComponent(m + ' (' + extQ + ')');
    var repoQ = encodeURIComponent(m + ' boardview OR schematic OR esquematico');

    var codeP = ghFetch(fetchFn, API + '/search/code?q=' + codeQ + '&per_page=30')
      .then(function (json) { add(parseCodeSearch(json)); })
      .catch(function (e) { if (e.status !== 401) warnings.push(e.message); });

    var reposP = ghFetch(fetchFn, API + '/search/repositories?q=' + repoQ + '&per_page=10')
      .then(function (json) { return parseRepoSearch(json); })
      .catch(function (e) { warnings.push(e.message); return []; });

    function treeOf(repo, branch) {
      return ghFetch(fetchFn, API + '/repos/' + repo + '/git/trees/' +
        encodeURIComponent(branch) + '?recursive=1')
        .then(function (json) {
          if (json.truncated) warnings.push('Repositório ' + repo +
            ' é grande demais e a lista veio cortada; pode faltar arquivo.');
          add(parseTree(m, repo, branch, json));
        })
        .catch(function (e) { warnings.push(repo + ': ' + e.message); });
    }

    return Promise.all([codeP, reposP]).then(function (vals) {
      var repos = vals[1] || [];
      var jobs = [treeOf(ARCHIVE_REPO, 'main')];
      repos.slice(0, opts.maxRepoTrees || MAX_REPO_TREES).forEach(function (r) {
        if (r.fullName !== ARCHIVE_REPO) jobs.push(treeOf(r.fullName, r.branch));
      });
      return Promise.all(jobs);
    }).then(function () {
      results.sort(function (a, b) {
        return (b.score - a.score) || ((a.size || 1e12) - (b.size || 1e12));
      });
      return { results: results.slice(0, MAX_RESULTS), warnings: warnings };
    });
  }

  /* Baixa o arquivo bruto com progresso. Devolve {name, bytes:Uint8Array}. */
  function downloadFile(result, fetchFn, onProgress, maxBytes) {
    var limit = maxBytes || MAX_DOWNLOAD;
    if (result.size != null && result.size > limit) {
      return Promise.reject(new Error('Arquivo muito grande (' +
        formatSize(result.size) + '; limite ' + formatSize(limit) + ').'));
    }
    return fetchFn(result.downloadUrl).then(function (res) {
      if (!res.ok) throw new Error('Download falhou (HTTP ' + res.status + ').');
      var total = Number(res.headers && res.headers.get &&
        res.headers.get('content-length')) || result.size || 0;
      if (total > limit) throw new Error('Arquivo muito grande (' +
        formatSize(total) + '; limite ' + formatSize(limit) + ').');
      if (!res.body || !res.body.getReader) {
        return res.arrayBuffer().then(function (buf) {
          if (buf.byteLength > limit) throw new Error('Arquivo muito grande.');
          if (onProgress) onProgress(buf.byteLength, total || buf.byteLength);
          return { name: result.name, bytes: new Uint8Array(buf) };
        });
      }
      var reader = res.body.getReader();
      var chunks = [], received = 0;
      function step() {
        return reader.read().then(function (r) {
          if (r.done) {
            var bytes = new Uint8Array(received), off = 0;
            chunks.forEach(function (c) { bytes.set(c, off); off += c.length; });
            return { name: result.name, bytes: bytes };
          }
          received += r.value.length;
          if (received > limit) {
            if (reader.cancel) reader.cancel();
            throw new Error('Arquivo muito grande (passou de ' +
              formatSize(limit) + ' durante o download).');
          }
          chunks.push(r.value);
          if (onProgress) onProgress(received, total);
          return step();
        });
      }
      return step();
    }, function () {
      throw new Error('Sem internet ou download bloqueado (CORS/rede). Tente de novo.');
    });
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
    EXTENSIONS: EXTENSIONS, ARCHIVE_REPO: ARCHIVE_REPO, HISTORY_KEY: HISTORY_KEY,
    MAX_DOWNLOAD: MAX_DOWNLOAD, cleanModel: cleanModel, addHistory: addHistory,
    scorePath: scorePath, formatSize: formatSize, rawUrl: rawUrl,
    parseCodeSearch: parseCodeSearch, parseRepoSearch: parseRepoSearch,
    parseTree: parseTree, searchGitHub: searchGitHub, downloadFile: downloadFile,
    apiError: apiError
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.BoardFileSearch = api;

  /* ===== Interface (só no navegador) ===== */
  if (typeof document === 'undefined') return;
  function $(id) { return document.getElementById(id); }
  var modal = $('fileSearchModal');
  if (!modal) return;
  var input = $('fileSearchInput');
  var resultsBox = $('fileSearchResults');
  var statusBox = $('fileSearchStatus');
  var historyBox = $('fileSearchHistory');
  var searchBtn = $('fileSearchGoBtn');
  var history = [];
  try { history = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch (e) { history = []; }
  if (!Array.isArray(history)) history = [];
  var searching = false;

  function setStatus(text, isError) {
    if (!statusBox) return;
    statusBox.textContent = text || '';
    statusBox.className = 'fs-status' + (isError ? ' fs-error' : '');
    statusBox.hidden = !text;
  }
  function saveHistory(model) {
    history = addHistory(history, model);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); } catch (e) { /* sessão */ }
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
      chip.type = 'button'; chip.className = 'fs-chip'; chip.textContent = item;
      chip.title = 'Buscar de novo: ' + item;
      chip.addEventListener('click', function () { input.value = item; doSearch(); });
      historyBox.appendChild(chip);
    });
    var clear = document.createElement('button');
    clear.type = 'button'; clear.className = 'fs-chip fs-clear';
    clear.textContent = 'Limpar histórico';
    clear.addEventListener('click', function () {
      history = [];
      try { localStorage.removeItem(HISTORY_KEY); } catch (e) { /* ok */ }
      renderHistory();
    });
    historyBox.appendChild(clear);
  }

  function openDownloaded(result, bytes) {
    if (result.pdf) {
      var url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      var win = window.open(url, '_blank', 'noopener');
      if (!win) { // popup bloqueado: baixa o PDF
        var a = document.createElement('a');
        a.href = url; a.download = result.name; a.click();
        setStatus('PDF baixado: ' + result.name + ' (o navegador bloqueou abrir em nova aba).');
      } else {
        setStatus('Esquemático PDF aberto em nova aba: ' + result.name +
          ' — PDF não abre dentro do visualizador de placas.');
      }
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      return;
    }
    var file = new File([bytes], result.name);
    close();
    if (global.__openBoardFile) global.__openBoardFile(file);
  }

  function renderResults(list) {
    resultsBox.innerHTML = '';
    list.forEach(function (r) {
      var row = document.createElement('div');
      row.className = 'fs-file';
      var info = document.createElement('div');
      info.className = 'fs-file-info';
      var strong = document.createElement('strong');
      strong.textContent = r.name;
      var small = document.createElement('small');
      small.textContent = r.repo + ' · ' + r.path +
        (r.size != null ? ' · ' + formatSize(r.size) : '') +
        (r.pdf ? ' · esquemático PDF' : ' · .' + r.ext);
      info.appendChild(strong); info.appendChild(small);
      var actions = document.createElement('div');
      actions.className = 'fs-file-actions';
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'btn primary fs-download';
      btn.textContent = r.pdf ? 'Baixar e abrir PDF' : 'Baixar e abrir';
      btn.addEventListener('click', function () {
        btn.disabled = true;
        btn.textContent = 'Baixando…';
        downloadFile(r, fetch.bind(global), function (got, total) {
          btn.textContent = total
            ? 'Baixando ' + Math.min(100, Math.round(got / total * 100)) + '%'
            : 'Baixando ' + formatSize(got) + '…';
        }).then(function (dl) {
          btn.disabled = false;
          btn.textContent = r.pdf ? 'Baixar e abrir PDF' : 'Baixar e abrir';
          openDownloaded(r, dl.bytes);
        }).catch(function (e) {
          btn.disabled = false;
          btn.textContent = 'Tentar de novo';
          setStatus(e.message, true);
        });
      });
      var link = document.createElement('a');
      link.className = 'fs-gh-link';
      link.href = r.htmlUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
      link.textContent = 'abrir no GitHub';
      actions.appendChild(btn); actions.appendChild(link);
      row.appendChild(info); row.appendChild(actions);
      resultsBox.appendChild(row);
    });
  }

  function doSearch() {
    var model = cleanModel(input.value);
    if (!model || searching) return;
    searching = true;
    if (searchBtn) searchBtn.disabled = true;
    resultsBox.innerHTML = '';
    setStatus('Procurando “' + model + '” no GitHub…');
    saveHistory(model);
    searchGitHub(model, fetch.bind(global)).then(function (out) {
      searching = false;
      if (searchBtn) searchBtn.disabled = false;
      if (!out.results.length) {
        setStatus('Nenhum arquivo de boardview/esquemático encontrado para “' +
          model + '” nos repositórios públicos pesquisados. Confira o código ' +
          'da placa (ex.: LA-9981P, NM-A271, 820-00165) e tente de novo.' +
          (out.warnings.length ? ' Avisos: ' + out.warnings.join(' ') : ''),
          !!out.warnings.length);
        return;
      }
      setStatus(out.results.length + ' arquivo(s) encontrado(s). ' +
        'Clique em “Baixar e abrir” que ele abre direto aqui no app.' +
        (out.warnings.length ? ' Avisos: ' + out.warnings.join(' ') : ''));
      renderResults(out.results);
    }).catch(function (e) {
      searching = false;
      if (searchBtn) searchBtn.disabled = false;
      setStatus(e.message, true);
    });
  }

  function open() {
    modal.hidden = false;
    if (!input.value.trim()) {
      var info = $('fileInfo');
      var name = info ? info.textContent.trim() : '';
      if (name && name !== 'Nenhum arquivo aberto')
        input.value = name.replace(/\.[a-z0-9_]+$/i, '').replace(/[_-]+/g, ' ');
    }
    renderHistory();
    setTimeout(function () { input.focus(); input.select(); }, 0);
  }
  function close() { modal.hidden = true; }
  global.__openFileSearch = open;

  document.querySelectorAll('[data-file-search]').forEach(function (btn) {
    btn.addEventListener('click', open);
  });
  $('closeFileSearchBtn').addEventListener('click', close);
  $('closeFileSearchTopBtn').addEventListener('click', close);
  if (searchBtn) searchBtn.addEventListener('click', doSearch);
  modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') doSearch();
    if (e.key === 'Escape') close();
    e.stopPropagation();
  });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (modal.hidden) open(); else close();
    } else if (e.key === 'Escape' && !modal.hidden) close();
  });
})(typeof window !== 'undefined' ? window : globalThis);
