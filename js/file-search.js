/* BoardViewer Plus — busca de boardview DENTRO do app (só boardview,
   sem esquemático/PDF).
   Fontes públicas: AcervoFS (busca própria /busca?q= + listagem por
   marca), Enginerys (índice; arquivo no Telegram), Archive.org e
   GitHub. Diagnóstico de 30/12/2026 do que quebrava: (1) o AcervoFS
   só era varrido pela listagem da marca (12 páginas), então código
   de placa sem marca — ou fora das primeiras páginas — nunca
   aparecia; agora usa a busca do site com variantes do código.
   (2) O GitHub gastava a cota pública (60/h por IP) com busca de
   código (exige login) + até 7 árvores por busca; agora sem busca
   de código, poucas árvores e cache de 6h. (3) Uma fonte travada
   travava tudo: cada fonte tem timeout e erro próprio na tela.
   (4) .tvw/.zip do Enginerys eram filtrados e sumiam. Baixar salva
   na biblioteca local (quando houver) e abre direto. */
(function (global) {
  'use strict';

  var EXTENSIONS = ['brd', 'bdv', 'fz', 'cad', 'bvr', 'bv', 'asc', 'cst', 'cae',
    'f2b', 'tvw', 'kicad_pcb', 'ipc', 'd356', 'pcb', 'gencad', 'pos'];
  var ARCHIVE_REPO = 'vietluu2020/laptop-motherboard-schematics-boardview-bios-archive';
  var HISTORY_KEY = 'boardviewerplus.fileSearchHistory';
  var HISTORY_MAX = 10;
  var API = 'https://api.github.com';
  var MAX_DOWNLOAD = 60 * 1024 * 1024; // 60 MB: boardview maior que isso é raro
  var MAX_RESULTS = 40;
  var MAX_REPO_TREES = 3;
  var ARCHIVE_EXTS = ['zip', 'rar', '7z'];
  var SOURCE_TIMEOUT = 20000;
  var GH_CACHE_TTL = 6 * 60 * 60 * 1000;
  var ghCache = {};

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
  var BRAND_WORDS = ['acer', 'dell', 'hp', 'lenovo', 'asus', 'apple',
    'samsung', 'msi', 'gigabyte', 'asrock', 'compal', 'quanta', 'wistron',
    'lg', 'toshiba', 'sony', 'positivo', 'microsoft', 'ibm', 'biostar',
    'pegatron', 'inventec', 'foxconn', 'clevo', 'fujitsu', 'gateway',
    'emachines', 'aspire', 'inspiron', 'thinkpad', 'ideapad', 'macbook',
    'notebook', 'placa', 'boardview', 'motherboard', 'rev', 'revisao'];
  /* Códigos de placa no texto: LA-9981P, NM-A271, 820-00165,
     11309-4M, DA0ZQPMB6C0, H81M-E, JT4C0... */
  function boardCodes(model) {
    var out = [], seen = {};
    cleanModel(model).split(/[^A-Za-z0-9-]+/).forEach(function (tok) {
      if (!/\d/.test(tok) || tok.length < 4) return;
      var code = tok.toUpperCase();
      var isCode = /^[A-Z][A-Z0-9]{0,3}-[A-Z]?\d[A-Z0-9-]*$/.test(code) ||
        /^\d{3,5}-[A-Z0-9]+$/.test(code) ||
        /^[A-Z]{2}\d[A-Z0-9]{5,}$/.test(code) ||
        /^[A-Z]\d{3,}[A-Z]?$/.test(code) ||
        /^[A-Z]\d{2}[A-Z]?-[A-Z0-9]+$/.test(code);
      if (!isCode || seen[code]) return;
      seen[code] = 1; out.push(code);
    });
    return out;
  }
  /* Variantes tolerantes da busca: texto original, só o código,
     código sem hífen, sem marca/palavras genéricas, marca+código.
     "Acer Aspire V5-471 11309" vira buscas que as fontes entendem. */
  function queryVariants(model) {
    var m = cleanModel(model);
    var out = [], seen = {};
    function add(v) {
      v = cleanModel(v);
      var k = v.toLowerCase();
      if (v && !seen[k]) { seen[k] = 1; out.push(v); }
    }
    var codes = boardCodes(m);
    codes.forEach(add);
    add(m);
    codes.forEach(function (c) { add(c.replace(/-/g, '')); });
    var rest = m.split(/[^A-Za-z0-9-]+/).filter(function (w) {
      return w && BRAND_WORDS.indexOf(w.toLowerCase()) === -1;
    }).join(' ');
    add(rest);
    var brand = detectBrand(m);
    if (brand && codes.length) add(brand + ' ' + codes[0]);
    if (brand && !codes.length) add(brand);
    return out.slice(0, 5);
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
    boardCodes(model).forEach(function (c) {
      if (p.indexOf(norm(c)) !== -1) score += 90;
      else if (p.indexOf(norm(c.replace(/-\d+$/, ''))) !== -1) score += 40;
    });
    modelTokens(model).forEach(function (t) {
      if (BRAND_WORDS.indexOf(t) !== -1) return;
      if (p.indexOf(norm(t)) !== -1) score += 25;
    });
    if (isBoardFile(path)) score += 10;
    return score;
  }
  function withTimeout(promise, ms, label) {
    return Promise.race([promise, new Promise(function (_, reject) {
      setTimeout(function () {
        reject(new Error(label + ' demorou demais (timeout de ' +
          Math.round(ms / 1000) + 's) e foi pulada nesta busca.'));
      }, ms);
    })]);
  }
  function dedupeWarnings(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (w) {
      if (w && !seen[w]) { seen[w] = 1; out.push(w); }
    });
    return out;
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

  function ghFetch(fetchFn, url, cache) {
    var store = cache || ghCache;
    var hit = store[url];
    if (hit && Date.now() - hit.at < GH_CACHE_TTL)
      return Promise.resolve(hit.json);
    return fetchFn(url, { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (json) {
          if (!res.ok) {
            var err = new Error(apiError(res.status, res.headers, json && json.message));
            err.status = res.status;
            throw err;
          }
          store[url] = { at: Date.now(), json: json };
          return json;
        });
      }, function () {
        throw new Error('GitHub inacessível (sem internet ou rede bloqueada).');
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
    /* Sem busca de código: sem login ela só devolve 401/403 e queima
       cota. Busca de repositórios tem cota própria (10/min); as
       árvores usam a cota geral (60/h), por isso cache + poucas. */
    var variants = queryVariants(m);
    var repoQueries = [variants[0] + ' boardview'];
    if (variants[1] && variants[1] !== variants[0])
      repoQueries.push(variants[1]);
    function repoSearch(q) {
      return ghFetch(fetchFn, API + '/search/repositories?q=' +
        encodeURIComponent(q) + '&per_page=10', opts.cache)
        .then(parseRepoSearch)
        .catch(function (e) { warnings.push('GitHub: ' + e.message); return []; });
    }
    function treeOf(repo, branch) {
      return ghFetch(fetchFn, API + '/repos/' + repo + '/git/trees/' +
        encodeURIComponent(branch) + '?recursive=1', opts.cache)
        .then(function (json) {
          if (json.truncated) warnings.push('GitHub: repositório ' + repo +
            ' é grande demais e a lista veio cortada; pode faltar arquivo.');
          add(parseTree(m, repo, branch, json));
        })
        .catch(function (e) {
          warnings.push('GitHub (' + repo + '): ' + e.message);
        });
    }
    return repoSearch(repoQueries[0]).then(function (repos) {
      if (!repos.length && repoQueries[1]) return repoSearch(repoQueries[1]);
      return repos;
    }).then(function (repos) {
      var jobs = [treeOf(ARCHIVE_REPO, 'main')];
      (repos || []).slice(0, opts.maxRepoTrees || MAX_REPO_TREES)
        .forEach(function (r) {
          if (r.fullName !== ARCHIVE_REPO) jobs.push(treeOf(r.fullName, r.branch));
        });
      return Promise.all(jobs);
    }).then(function () {
      results.sort(function (a, b) {
        return (b.score - a.score) || ((a.size || 1e12) - (b.size || 1e12));
      });
      return { results: results.slice(0, MAX_RESULTS),
        warnings: dedupeWarnings(warnings) };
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
      // Só boardview (compactado de boardview entra marcado).
      if (EXTENSIONS.indexOf(ext) === -1 &&
          ARCHIVE_EXTS.indexOf(ext) === -1) continue;
      var desc = mid.replace(/Boardview/i, '').trim();
      seen[m[4]] = true;
      out.push({
        name: code.replace(/[\\/:*?"<>|]/g, ' ').trim() + (ext ? '.' + ext : ''),
        title: code, path: desc, repo: 'AcervoFS' + (brand ? ' · ' + brand : ''),
        size: parseSizeText(mid), ext: ext,
        source: 'acervofs', direct: true,
        archive: ARCHIVE_EXTS.indexOf(ext) !== -1,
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
    var variants = queryVariants(model);
    var codes = boardCodes(model);
    var urls = [];
    /* Busca própria do site primeiro: é ela que acha pelo código da
       placa. A listagem por marca só entra quando a busca é só a
       marca (ou como reserva se a busca não trouxer nada). */
    if (codes.length || !brand) {
      variants.slice(0, 3).forEach(function (v) {
        urls.push('https://acervofs.com.br/busca?q=' + encodeURIComponent(v));
      });
    }
    if (brand && !codes.length) {
      urls.push('https://acervofs.com.br/boardview?marca=' + brand);
      urls.push('https://acervofs.com.br/boardview?marca=' + brand + '&pagina=2');
    }
    if (!urls.length) return Promise.resolve({ results: [], warnings: [] });
    return Promise.all(urls.map(function (url) {
      return fetchText(fetchFn, url)
        .then(function (html) { return parseAcervoHtml(html, brand); })
        .catch(function (e) { return { error: e.message }; });
    })).then(function (lists) {
      var errors = lists.filter(function (l) { return l && l.error; });
      if (errors.length === lists.length)
        return { results: [], warnings: ['AcervoFS inacessível (' +
          errors[0].error + '). No app desktop a busca usa a ponte ' +
          'interna; no navegador pode ser CORS/rede.'] };
      var all = [], seen = {};
      lists.forEach(function (l) {
        (Array.isArray(l) ? l : []).forEach(function (r) {
          if (!seen[r.downloadUrl]) { seen[r.downloadUrl] = 1; all.push(r); }
        });
      });
      var results = all;
      if (codes.length) {
        results = all.filter(function (r) {
          return scorePath(model, r.title + ' ' + r.path) >= 40;
        });
        /* Busca do site às vezes devolve vizinhos; se o filtro zerar,
           mostra o que veio (ordenado) em vez de nada. */
        if (!results.length) results = all;
      }
      results.forEach(function (r) {
        r.score = 200 + scorePath(model, r.title + ' ' + r.path);
      });
      results.sort(function (a, b) { return b.score - a.score; });
      return { results: results.slice(0, MAX_RESULTS),
        warnings: errors.length
          ? ['AcervoFS: parte da busca falhou (' + errors[0].error + ').']
          : [],
        total: all.length, brand: brand };
    });
  }
  function parseEnginerys(json) {
    return ((json && json.results) || []).filter(function (it) {
      if (it.type && it.type !== 'boardview') return false;
      var e = String(it.format || extOf(it.file_name || '')).toLowerCase();
      return EXTENSIONS.indexOf(e) !== -1 || ARCHIVE_EXTS.indexOf(e) !== -1;
    }).map(function (it) {
      var ext = String(it.format || extOf(it.file_name || '')).toLowerCase();
      return {
        name: it.file_name || it.title || 'arquivo', title: it.title || '',
        path: (it.brand || '') + (it.boards && it.boards.length
          ? ' · placa ' + it.boards.join(', ') : '') + ' · boardview',
        repo: 'Enginerys (arquivo no Telegram)', brand: it.brand || null,
        size: typeof it.size_bytes === 'number' ? it.size_bytes : null,
        ext: ext, source: 'enginerys', direct: false,
        archive: ARCHIVE_EXTS.indexOf(ext) !== -1,
        downloadUrl: null, externalUrl: it.telegram_post || it.page,
        htmlUrl: it.page || it.telegram_post
      };
    }).filter(function (r) { return r.externalUrl; });
  }
  function searchEnginerys(model, fetchFn) {
    var variants = queryVariants(model).slice(0, 3);
    function one(q) {
      return fetchFn('https://enginerys.com/api/search.json?q=' +
        encodeURIComponent(q) + '&type=boardview&limit=25')
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        }).then(parseEnginerys).catch(function (e) { return { error: e.message }; });
    }
    return Promise.all(variants.map(one)).then(function (lists) {
      var errors = lists.filter(function (l) { return l && l.error; });
      if (errors.length === lists.length)
        return { results: [], warnings: ['Enginerys inacessível (' +
          errors[0].error + ').'] };
      var all = [], seen = {};
      lists.forEach(function (l) {
        (Array.isArray(l) ? l : []).forEach(function (r) {
          var k = r.externalUrl + r.name;
          if (!seen[k]) {
            seen[k] = 1;
            r.score = 100 + scorePath(model, r.name + ' ' + r.title);
            all.push(r);
          }
        });
      });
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
    var variants = queryVariants(model).slice(0, 2);
    var brand = detectBrand(model);
    if (brand && variants.indexOf(brand) === -1) variants.push(brand);
    function one(v) {
      var q = encodeURIComponent('title:(' + v + ') AND title:(boardview)');
      var url = 'https://archive.org/advancedsearch.php?q=' + q +
        '&fl[]=identifier,title&rows=8&output=json';
      return fetchFn(url).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      }).then(function (json) {
        return (json && json.response && json.response.docs) || [];
      }).catch(function (e) { return { error: e.message }; });
    }
    return Promise.all(variants.map(one)).then(function (lists) {
      var errors = lists.filter(function (l) { return l && l.error; });
      if (errors.length === lists.length)
        return { results: [], warnings: ['Archive.org inacessível (' +
          errors[0].error + ').'] };
      var docs = [], seen = {};
      lists.forEach(function (l) {
        (Array.isArray(l) ? l : []).forEach(function (d) {
          if (d.identifier && !seen[d.identifier] &&
              (!boardCodes(model).length ||
              scorePath(model, d.identifier + ' ' + (d.title || '')) >= 25)) {
            seen[d.identifier] = 1; docs.push(d);
          }
        });
      });
      return Promise.all(docs.slice(0, 8).map(function (d) {
        return fetchFn('https://archive.org/metadata/' +
          encodeURIComponent(d.identifier)).then(function (res) {
            return res.ok ? res.json() : null;
          }).then(function (meta) {
            return meta ? parseArchiveMetadata(d.identifier, meta) : [];
          }).catch(function () { return []; });
      }));
    }).then(function (lists) {
      if (!Array.isArray(lists)) return lists; // todas as consultas falharam
      var all = [];
      lists.forEach(function (l) { all = all.concat(l); });
      if (boardCodes(model).length)
        all = all.filter(function (r) {
          return scorePath(model, r.name + ' ' + r.title) >= 40;
        });
      all.forEach(function (r) { r.score = 150 + scorePath(model, r.name); });
      all.sort(function (a, b) { return b.score - a.score; });
      return { results: all.slice(0, 20), warnings: [] };
    });
  }
  /* Busca em TODAS as fontes; AcervoFS primeiro (download direto),
     depois Archive.org, Enginerys (Telegram) e GitHub. */
  function searchAll(model, fetchFn, opts) {
    opts = opts || {};
    var brand = detectBrand(model);
    var timeout = opts.timeout || SOURCE_TIMEOUT;
    function guard(label, promise) {
      return withTimeout(promise, timeout, label)
        .catch(function (e) {
          return { results: [], warnings: [e.message], error: e.message };
        });
    }
    return Promise.all([
      guard('AcervoFS', searchAcervo(model, fetchFn)),
      guard('Enginerys', searchEnginerys(model, fetchFn)),
      guard('Archive.org', searchArchive(model, fetchFn)),
      guard('GitHub', searchGitHub(model, fetchFn, opts))
    ]).then(function (parts) {
      var acervo = parts[0], eng = parts[1];
      // Sem marca na busca: a marca que o Enginerys achou destrava o AcervoFS.
      if (!brand && !acervo.results.length && eng.results.length) {
        var b = null;
        eng.results.forEach(function (r) { if (!b && r.brand) b = r.brand.toLowerCase(); });
        if (b && BRANDS.indexOf(b) !== -1) {
          return guard('AcervoFS', searchAcervo(model, fetchFn, b))
            .then(function (a2) {
              if (a2.results.length) parts[0] = a2;
              return merge(parts);
            });
        }
      }
      return merge(parts);
    });
    function merge(parts) {
      var results = [], warnings = [], seen = {};
      var labels = ['AcervoFS', 'Enginerys', 'Archive.org', 'GitHub'];
      var sources = {};
      parts.forEach(function (p, i) {
        warnings = warnings.concat(p.warnings || []);
        sources[labels[i]] = {
          count: (p.results || []).length,
          error: p.error || ((p.warnings || [])[0] || null)
        };
        (p.results || []).forEach(function (r) {
          var k = (r.downloadUrl || r.externalUrl || r.htmlUrl) + '|' + r.name;
          if (seen[k]) return;
          seen[k] = 1;
          if (r.direct == null) r.direct = !!r.downloadUrl;
          if (!r.source) r.source = 'github';
          results.push(r);
        });
      });
      var rank = { acervofs: 0, archiveorg: 1, github: 2, code: 2,
        tree: 2, archive: 2, enginerys: 3 };
      results.sort(function (a, b) {
        return (((a.direct === false) ? 1 : 0) - ((b.direct === false) ? 1 : 0)) ||
          (((a.source in rank) ? rank[a.source] : 9) -
            ((b.source in rank) ? rank[b.source] : 9)) ||
          ((b.score || 0) - (a.score || 0));
      });
      return { results: results.slice(0, 60),
        warnings: dedupeWarnings(warnings), sources: sources };
    }
  }

  /* Baixa o arquivo bruto com progresso. Devolve {name, bytes:Uint8Array}.
     AcervoFS no app desktop baixa pela ponte interna (fluxo do
     navegador, com a verificação anti-bot da fonte); o fetch comum
     recebe 403 dela. */
  function filenameFromDisposition(headers) {
    var cd = headers && headers.get ? headers.get('content-disposition') : '';
    var m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd || '');
    if (!m) return null;
    try { return decodeURIComponent(m[1]).split(/[\\/]/).pop(); }
    catch (e) { return m[1].split(/[\\/]/).pop(); }
  }
  /* Página de erro/verificação disfarçada de download vira erro
     claro, não um "arquivo que não abre" no visualizador. */
  function checkedDownload(result, cdName, bytes) {
    var head = '';
    for (var i = 0; i < Math.min(256, bytes.length); i++)
      head += String.fromCharCode(bytes[i]);
    if (/^\s*<(?:!doctype|html)/i.test(head))
      throw new Error('A fonte devolveu uma página web em vez do ' +
        'arquivo (verificação/login). Use "ver na fonte", baixe por ' +
        'lá e arraste o arquivo pra janela.');
    if (!bytes.length) throw new Error('Download veio vazio. Tente de novo.');
    var name = result.name;
    if (cdName && isBoardFile(cdName)) name = cdName;
    return { name: name, bytes: bytes };
  }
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
          return checkedDownload(result, r.filename, bytes);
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
      var cdName = filenameFromDisposition(res.headers);
      if (!res.body || !res.body.getReader) {
        return res.arrayBuffer().then(function (buf) {
          if (buf.byteLength > limit) throw new Error('Arquivo muito grande.');
          if (onProgress) onProgress(buf.byteLength, total || buf.byteLength);
          return checkedDownload(result, cdName, new Uint8Array(buf));
        });
      }
      var reader = res.body.getReader();
      var chunks = [], received = 0;
      function step() {
        return reader.read().then(function (r) {
          if (r.done) {
            var bytes = new Uint8Array(received), off = 0;
            chunks.forEach(function (c) { bytes.set(c, off); off += c.length; });
            return checkedDownload(result, cdName, bytes);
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
    detectBrand: detectBrand, boardCodes: boardCodes,
    queryVariants: queryVariants, withTimeout: withTimeout,
    checkedDownload: checkedDownload, parseAcervoHtml: parseAcervoHtml,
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
  var saveLibBox = null;
  (function addSaveOption() {
    var wrap = document.createElement('label');
    wrap.className = 'fs-save-lib-check';
    saveLibBox = document.createElement('input');
    saveLibBox.type = 'checkbox';
    saveLibBox.checked = true;
    wrap.appendChild(saveLibBox);
    wrap.appendChild(document.createTextNode(
      ' Salvar na biblioteca local ao baixar'));
    if (resultsBox && resultsBox.parentNode)
      resultsBox.parentNode.insertBefore(wrap, resultsBox);
  })();
  /* No app desktop a ponte interna busca sem esbarrar em CORS;
     no navegador usa fetch normal (Enginerys/Archive/GitHub têm CORS). */
  function appFetch(url, opts) {
    if (global.bvDesktop && global.bvDesktop.fetch) {
      return global.bvDesktop.fetch(url).catch(function (e) {
        throw new Error(String(e && e.message || e)
          .replace(/^Error invoking remote method '[^']+': (TypeError: |Error: )?/, ''));
      }).then(function (r) {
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
      var directLabel = r.archive ? 'Baixar (compactado)' : 'Baixar e abrir';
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
          if (r.archive) {
            setStatus('Baixado ' + dl.name + ' (compactado): extraia o ' +
              'boardview de dentro e arraste pra janela.');
            var blob = new Blob([dl.bytes]);
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = dl.name;
            a.click();
            setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
            return null;
          }
          var save = (saveLibBox && saveLibBox.checked &&
            global.__saveToLibrary)
            ? global.__saveToLibrary(dl.name, dl.bytes)
                .catch(function () { return null; })
            : Promise.resolve(null);
          return save.then(function () { openDownloaded(r, dl.bytes); });
        }).catch(function (e) {
          btn.disabled = false;
          btn.textContent = 'Tentar de novo';
          setStatus(e.message, true);
        });
      });
      /* Baixar direto p/ biblioteca local (v25.13): mesmo download,
       * mas guarda na pasta do usuário em vez de só abrir. */
      if (r.direct !== false && global.__saveToLibrary) {
        var saveBtn = document.createElement('button');
        saveBtn.type = 'button'; saveBtn.className = 'btn fs-save-lib';
        saveBtn.textContent = 'Salvar na biblioteca';
        saveBtn.title = 'Baixa e guarda na sua pasta de boardviews';
        saveBtn.addEventListener('click', function () {
          saveBtn.disabled = true;
          saveBtn.textContent = 'Baixando…';
          downloadFile(r, appFetch, function (got, total) {
            saveBtn.textContent = total
              ? 'Baixando ' + Math.min(100, Math.round(got / total * 100)) + '%'
              : 'Baixando ' + formatSize(got) + '…';
          }, null, global.bvDesktop).then(function (dl) {
            return global.__saveToLibrary(r.name, dl.bytes);
          }).then(function () {
            saveBtn.disabled = false;
            saveBtn.textContent = '✓ Na biblioteca';
            setStatus('“' + r.name + '” guardado na biblioteca local. ' +
              'Abra pela janela Biblioteca na barra de ferramentas.');
          }).catch(function (e) {
            saveBtn.disabled = false;
            saveBtn.textContent = 'Salvar na biblioteca';
            setStatus(e.message, true);
          });
        });
        actions.appendChild(saveBtn);
      }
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
      var perSource = out.sources ? Object.keys(out.sources).map(function (k) {
        var s2 = out.sources[k];
        return k + ': ' + (s2.count ? s2.count + ' achado(s)'
          : (s2.error ? 'falhou' : 'nada'));
      }).join(' · ') : '';
      if (!out.results.length) {
        setStatus('Nenhum boardview para “' + model + '”. ' + perSource +
          '. Tente o código da placa (ex.: LA-9981P, NM-A271, 820-00165), ' +
          'só a marca (ex.: Acer) ou o modelo do notebook.' +
          (out.warnings.length ? ' ' + out.warnings.join(' ') : ''),
          !!out.warnings.length);
        return;
      }
      setStatus(out.results.length + ' arquivo(s) encontrado(s) (' +
        perSource + '). “Baixar e abrir” baixa, salva na biblioteca ' +
        'e abre direto aqui.' +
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
