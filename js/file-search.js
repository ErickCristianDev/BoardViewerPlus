/* BoardViewer Plus — busca de boardview DENTRO do app (só boardview,
   sem esquemático/PDF).
   Usa a API pública do GitHub (sem token) e baixa o arquivo bruto para
   abrir direto no visualizador. Sem token: busca de código costuma exigir
   login (401) e há limites baixos (busca ~10/min, resto ~60/h por IP);
   por isso também varremos a árvore de arquivos dos repositórios achados
   e do acervo-índice, que funciona sem login. */
(function (global) {
  'use strict';

  var EXTENSIONS = ['brd', 'bdv', 'fz', 'cad', 'bvr', 'bv', 'asc', 'cst', 'cae',
    'f2b', 'kicad_pcb', 'ipc', 'd356', 'pcb', 'gencad', 'pos'];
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
      ext: extOf(path), source: source || 'github',
      downloadUrl: rawUrl(repo, branch, path),
      htmlUrl: 'https://github.com/' + repo + '/blob/' +
        encodeURIComponent(branch || 'main') + '/' +
        String(path).split('/').map(encodeURIComponent).join('/')
    };
  }

  function parseCodeSearch(json) {
    return ((json && json.items) || []).filter(function (it) {
      return it && it.path && isBoardFile(it.path) &&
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
      if (!isBoardFile(node.path)) return;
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
    var extQ = EXTENSIONS.map(function (e) {
      return 'extension:' + e;
    }).join(' OR ');
    var codeQ = encodeURIComponent(m + ' (' + extQ + ')');
    var repoQ = encodeURIComponent(m + ' boardview');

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

  /* ===== Fontes públicas de boardview (só boardview) =====
     AcervoFS: HTML público por marca + download direto /baixar/<id>.
     Enginerys: API JSON pública com CORS, mas o arquivo fica no Telegram.
     Archive.org: API pública + download direto. GitHub: fonte secundária. */
  var BRANDS = ['acer', 'dell', 'hp', 'lenovo', 'asus', 'apple', 'samsung',
    'msi', 'gigabyte', 'asrock', 'compal', 'quanta', 'wistron', 'lg',
    'toshiba', 'sony', 'positivo', 'microsoft', 'ibm', 'biostar', 'pegatron',
    'inventec', 'foxconn', 'clevo', 'fujitsu', 'gateway', 'emachines'];
  function detectBrand(model) {
    var words = cleanModel(model).toLowerCase().split(/[^a-z]+/);
    for (var i = 0; i < words.length; i++)
      if (BRANDS.indexOf(words[i]) !== -1) return words[i];
    return null;
  }
  function stripTags(s) {
    return String(s || '').replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
      .replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function parseSizeText(t) {
    var m = /([\d.,]+)\s*(KB|MB|GB|B)\b/i.exec(t || '');
    if (!m) return null;
    var v = parseFloat(m[1].replace(/\./g, '').replace(',', '.'));
    if (!isFinite(v)) v = parseFloat(m[1].replace(',', '.'));
    var mult = { b: 1, kb: 1024, mb: 1048576, gb: 1073741824 }[m[2].toLowerCase()];
    return Math.round(v * mult);
  }
  /* Extrai os cartões da listagem do AcervoFS: código, descrição,
     extensão, tamanho, página do arquivo e URL direta de download. */
  function parseAcervoHtml(html, brand) {
    var out = [], seen = {};
    var re = /href="(\/boardview\/[^"]+)"[^>]*>([\s\S]*?)<\/a>([\s\S]{0,2500}?)href="(\/baixar\/\d+)"/g;
    var m;
    while ((m = re.exec(String(html || ''))) !== null) {
      var code = stripTags(m[2]);
      var mid = stripTags(String(m[3]).replace(/<[^>]*$/, ''));
      if (!code) { // primeiro link do cartão é a imagem; código vem depois
        var alt = /alt="[^"]*?\b([A-Z0-9][A-Z0-9\-]{2,})\b[^"]*"/i.exec(m[2]);
        var inner = />\s*([^<]{2,60}?)\s*<\/a>/.exec(m[3]);
        code = (inner && stripTags(inner[1])) || (alt && alt[1]) || '';
      }
      code = code.replace(/\s*acervofs\.com\.br\s*/i, ' ').trim();
      if (brand) code = code.replace(new RegExp('^' + brand + '\\s+', 'i'), '');
      if (!code || code.length > 80 || seen[m[4]]) continue;
      var em = /\.([a-z0-9]{2,5})\b/i.exec(mid);
      var ext = em ? em[1].toLowerCase() : '';
      if (EXTENSIONS.indexOf(ext) === -1) continue; // só boardview
      var desc = mid.replace(/Boardview/i, '').trim();
      seen[m[4]] = true;
      out.push({
        name: code.replace(/[\\/:*?"<>|]/g, ' ').trim() + (ext ? '.' + ext : ''),
        title: code, path: desc, repo: 'AcervoFS' + (brand ? ' · ' + brand : ''),
        size: parseSizeText(mid), ext: ext,
        source: 'acervofs', direct: true,
        downloadUrl: 'https://acervofs.com.br' + m[4],
        htmlUrl: 'https://acervofs.com.br' + m[1]
      });
    }
    return out;
  }
  function fetchText(fetchFn, url) {
    return fetchFn(url).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    });
  }
  /* Busca no AcervoFS pela marca; termos extras (código/modelo) filtram
     varrendo mais páginas da listagem (24 arquivos por página). */
  function searchAcervo(model, fetchFn, brandOverride) {
    var brand = brandOverride || detectBrand(model);
    if (!brand) return Promise.resolve({ results: [], warnings: [] });
    var rest = cleanModel(model).toLowerCase()
      .replace(new RegExp('\\b' + brand + '\\b', 'i'), '').trim();
    var maxPages = rest ? 12 : 2;
    var pages = [];
    for (var p = 1; p <= maxPages; p++) pages.push(p);
    return Promise.all(pages.map(function (p) {
      var url = 'https://acervofs.com.br/boardview?marca=' + brand +
        (p > 1 ? '&pagina=' + p : '');
      return fetchText(fetchFn, url)
        .then(function (html) { return parseAcervoHtml(html, brand); })
        .catch(function () { return null; });
    })).then(function (lists) {
      if (lists.every(function (l) { return l === null; }))
        return { results: [], warnings: ['AcervoFS inacessível (rede/CORS). ' +
          'No app desktop a busca usa a ponte interna e funciona.'] };
      var all = [], seen = {};
      lists.forEach(function (l) { (l || []).forEach(function (r) {
        if (!seen[r.downloadUrl]) { seen[r.downloadUrl] = 1; all.push(r); }
      }); });
      var results = rest ? all.filter(function (r) {
        return scorePath(rest, r.title + ' ' + r.path) >= 40 ||
          norm(r.title + r.path).indexOf(norm(rest)) !== -1;
      }) : all;
      results.forEach(function (r) {
        r.score = 200 + scorePath(model, r.title + ' ' + r.path);
      });
      return { results: results.slice(0, MAX_RESULTS), warnings: [],
        total: all.length, brand: brand };
    });
  }
  function parseEnginerys(json) {
    return ((json && json.results) || []).filter(function (it) {
      if (it.type && it.type !== 'boardview') return false;
      var e = String(it.format || extOf(it.file_name || '')).toLowerCase();
      return EXTENSIONS.indexOf(e) !== -1;
    }).map(function (it) {
      var ext = String(it.format || extOf(it.file_name || '')).toLowerCase();
      return {
        name: it.file_name || it.title || 'arquivo', title: it.title || '',
        path: (it.brand || '') + (it.boards && it.boards.length
          ? ' · placa ' + it.boards.join(', ') : '') + ' · boardview',
        repo: 'Enginerys (arquivo no Telegram)', brand: it.brand || null,
        size: typeof it.size_bytes === 'number' ? it.size_bytes : null,
        ext: ext, source: 'enginerys', direct: false,
        downloadUrl: null, externalUrl: it.telegram_post || it.page,
        htmlUrl: it.page || it.telegram_post
      };
    }).filter(function (r) { return r.externalUrl; });
  }
  function searchEnginerys(model, fetchFn) {
    var q = encodeURIComponent(cleanModel(model));
    function one(type) {
      return fetchFn('https://enginerys.com/api/search.json?q=' + q +
        '&type=' + type + '&limit=25').then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        }).then(parseEnginerys).catch(function () { return null; });
    }
    return Promise.all([one('boardview')]).then(function (lists) {
      if (lists.every(function (l) { return l === null; }))
        return { results: [], warnings: ['Enginerys inacessível (rede).'] };
      var all = [], seen = {};
      lists.forEach(function (l) { (l || []).forEach(function (r) {
        var k = r.externalUrl + r.name;
        if (!seen[k]) { seen[k] = 1; r.score = 100 + scorePath(model, r.name); all.push(r); }
      }); });
      all.sort(function (a, b) { return b.score - a.score; });
      return { results: all.slice(0, MAX_RESULTS), warnings: [] };
    });
  }
  function parseArchiveMetadata(id, json) {
    return ((json && json.files) || []).filter(function (f) {
      return f && f.name && isBoardFile(f.name);
    }).map(function (f) {
      return {
        name: baseName(f.name), title: f.name, path: 'archive.org/details/' + id,
        repo: 'Archive.org', size: f.size ? Number(f.size) : null,
        ext: extOf(f.name), source: 'archiveorg',
        direct: true,
        downloadUrl: 'https://archive.org/download/' + encodeURIComponent(id) +
          '/' + String(f.name).split('/').map(encodeURIComponent).join('/'),
        htmlUrl: 'https://archive.org/details/' + encodeURIComponent(id)
      };
    });
  }
  function searchArchive(model, fetchFn) {
    var q = encodeURIComponent('(boardview) AND (' +
      cleanModel(model) + ')');
    var url = 'https://archive.org/advancedsearch.php?q=' + q +
      '&fl[]=identifier,title&rows=8&output=json';
    return fetchFn(url).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }).then(function (json) {
      var docs = (json && json.response && json.response.docs) || [];
      return Promise.all(docs.slice(0, 8).map(function (d) {
        return fetchFn('https://archive.org/metadata/' +
          encodeURIComponent(d.identifier)).then(function (res) {
            return res.ok ? res.json() : null;
          }).then(function (meta) {
            return meta ? parseArchiveMetadata(d.identifier, meta) : [];
          }).catch(function () { return []; });
      }));
    }).then(function (lists) {
      var all = [];
      lists.forEach(function (l) { all = all.concat(l); });
      all.forEach(function (r) { r.score = 150 + scorePath(model, r.name); });
      return { results: all.slice(0, 20), warnings: [] };
    }).catch(function () {
      return { results: [], warnings: ['Archive.org inacessível (rede).'] };
    });
  }
  /* Busca em TODAS as fontes; AcervoFS primeiro (download direto),
     depois Archive.org, Enginerys (Telegram) e GitHub. */
  function searchAll(model, fetchFn) {
    var brand = detectBrand(model);
    return Promise.all([
      searchAcervo(model, fetchFn),
      searchEnginerys(model, fetchFn),
      searchArchive(model, fetchFn),
      searchGitHub(model, fetchFn)
    ]).then(function (parts) {
      var acervo = parts[0], eng = parts[1];
      // Sem marca na busca: a marca que o Enginerys achou destrava o AcervoFS.
      if (!brand && !acervo.results.length && eng.results.length) {
        var b = null;
        eng.results.forEach(function (r) { if (!b && r.brand) b = r.brand.toLowerCase(); });
        if (b && BRANDS.indexOf(b) !== -1) {
          return searchAcervo(model, fetchFn, b).then(function (a2) {
            parts[0] = a2; return merge(parts);
          });
        }
      }
      return merge(parts);
    });
    function merge(parts) {
      var results = [], warnings = [], seen = {};
      parts.forEach(function (p) {
        warnings = warnings.concat(p.warnings || []);
        (p.results || []).forEach(function (r) {
          var k = (r.downloadUrl || r.externalUrl || r.htmlUrl) + '|' + r.name;
          if (seen[k]) return;
          seen[k] = 1;
          if (r.direct == null) r.direct = !!r.downloadUrl;
          if (!r.source) r.source = 'github';
          results.push(r);
        });
      });
      var rank = { acervofs: 0, archiveorg: 1, enginerys: 2, github: 3,
        code: 3, tree: 3, archive: 3 };
      results.sort(function (a, b) {
        return (((a.source in rank) ? rank[a.source] : 9) -
          ((b.source in rank) ? rank[b.source] : 9)) ||
          ((b.score || 0) - (a.score || 0));
      });
      return { results: results.slice(0, 60), warnings: warnings };
    }
  }

  /* Baixa o arquivo bruto com progresso. Devolve {name, bytes:Uint8Array}.
     AcervoFS no app desktop baixa pela ponte interna (fluxo do
     navegador, com a verificação anti-bot da fonte); o fetch comum
     recebe 403 dela. */
  function downloadFile(result, fetchFn, onProgress, maxBytes, desktop) {
    var limit = maxBytes || MAX_DOWNLOAD;
    if (result.size != null && result.size > limit) {
      return Promise.reject(new Error('Arquivo muito grande (' +
        formatSize(result.size) + '; limite ' + formatSize(limit) + ').'));
    }
    if (result.source === 'acervofs' && desktop && desktop.downloadAcervo) {
      var off = desktop.onDownloadProgress && onProgress
        ? desktop.onDownloadProgress(onProgress) : null;
      return desktop.downloadAcervo(result.downloadUrl, result.htmlUrl)
        .then(function (r) {
          if (off) off();
          var bytes = new Uint8Array(r.body);
          if (bytes.byteLength > limit) throw new Error('Arquivo muito grande.');
          if (onProgress) onProgress(bytes.byteLength, bytes.byteLength);
          return { name: result.name, bytes: bytes };
        }, function (e) {
          if (off) off();
          throw new Error(String(e && e.message || e)
            .replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
        });
    }
    return fetchFn(result.downloadUrl).then(function (res) {
      if (!res.ok) throw new Error('Download falhou (HTTP ' + res.status + ')' +
        (res.status === 403 ? ' — a fonte exige a verificação anti-bot do ' +
          'navegador; no app desktop o download passa por ela, ou use ' +
          '"ver na fonte", baixe por lá e arraste o arquivo pra janela.' : '.'));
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
    detectBrand: detectBrand, parseAcervoHtml: parseAcervoHtml,
    parseEnginerys: parseEnginerys, parseArchiveMetadata: parseArchiveMetadata,
    searchAcervo: searchAcervo, searchEnginerys: searchEnginerys,
    searchArchive: searchArchive, searchAll: searchAll,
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
  /* No app desktop a ponte interna busca sem esbarrar em CORS;
     no navegador usa fetch normal (Enginerys/Archive/GitHub têm CORS). */
  function appFetch(url, opts) {
    if (global.bvDesktop && global.bvDesktop.fetch) {
      return global.bvDesktop.fetch(url).then(function (r) {
        var bytes = new Uint8Array(r.body);
        return {
          ok: r.status >= 200 && r.status < 300, status: r.status,
          headers: { get: function (k) {
            return (r.headers || {})[String(k).toLowerCase()] || null; } },
          text: function () { return Promise.resolve(new TextDecoder().decode(bytes)); },
          json: function () { return Promise.resolve(JSON.parse(new TextDecoder().decode(bytes))); },
          arrayBuffer: function () { return Promise.resolve(bytes.buffer); },
          body: null
        };
      });
    }
    return fetch(url, opts);
  }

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
      small.textContent = r.repo + (r.path ? ' · ' + r.path : '') +
        (r.size != null ? ' · ' + formatSize(r.size) : '') + ' · .' + r.ext;
      info.appendChild(strong); info.appendChild(small);
      var actions = document.createElement('div');
      actions.className = 'fs-file-actions';
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'btn primary fs-download';
      var directLabel = 'Baixar e abrir';
      btn.textContent = r.direct === false ? 'Abrir no Telegram' : directLabel;
      btn.title = r.direct === false
        ? 'Esta fonte não hospeda o arquivo: ele baixa no post do Telegram'
        : 'Baixa e abre direto aqui no app';
      btn.addEventListener('click', function () {
        if (r.direct === false) {
          window.open(r.externalUrl, '_blank', 'noopener');
          setStatus('O Enginerys só indexa: o arquivo baixa no post do Telegram ' +
            'que abriu. Baixou, arrasta pra janela que abre aqui.');
          return;
        }
        btn.disabled = true;
        btn.textContent = 'Baixando…';
        if (r.source === 'acervofs' && global.bvDesktop)
          setStatus('Baixando do AcervoFS… se a verificação de segurança ' +
            'da fonte abrir, conclua nela que o download continua sozinho.');
        downloadFile(r, appFetch, function (got, total) {
          btn.textContent = total
            ? 'Baixando ' + Math.min(100, Math.round(got / total * 100)) + '%'
            : 'Baixando ' + formatSize(got) + '…';
        }, null, global.bvDesktop).then(function (dl) {
          btn.disabled = false;
          btn.textContent = directLabel;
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
      link.textContent = 'ver na fonte';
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
    setStatus('Procurando “' + model + '” no AcervoFS, Enginerys, Archive.org e GitHub…');
    saveHistory(model);
    searchAll(model, appFetch).then(function (out) {
      searching = false;
      if (searchBtn) searchBtn.disabled = false;
      if (!out.results.length) {
        setStatus('Nenhum arquivo de boardview encontrado para “' +
          model + '” nas fontes pesquisadas (AcervoFS, Enginerys, Archive.org, GitHub). ' +
          'Tente só a marca (ex.: Acer) ou confira o código ' +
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
