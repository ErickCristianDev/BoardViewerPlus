/* BoardViewer Plus — modelos compatíveis com a placa (v25.16)
 * Pedido de Erick: uma janela "Modelos compatíveis com a placa".
 * A partir do arquivo aberto (nome, códigos tipo JT4C0/JT6C0,
 * LA-xxxxP, DA0..., 820-..., fabricante/OEM), mostra quais modelos
 * de notebook/desktop usam a mesma placa-mãe e quais placas são da
 * mesma família (candidatas a intercambiáveis), SEM inventar
 * compatibilidade: cada linha diz o nível de confiança e a fonte —
 * nome do arquivo, biblioteca local (outro arquivo com o mesmo
 * código), busca online pública (Archive.org/GitHub, título com o
 * código) ou cadastro manual do próprio Erick, que pode adicionar,
 * corrigir (esconder um resultado errado) e fica salvo por placa.
 * Lógica pura (sem DOM): roda no navegador (window.BoardCompat) e
 * no Node (testes). A janela é do app.js, no padrão das outras. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardCompat = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var BRANDS = [
    ['lenovo', 'Lenovo'], ['acer', 'Acer'], ['dell', 'Dell'], ['hp', 'HP'],
    ['hewlett', 'HP'], ['asus', 'Asus'], ['apple', 'Apple'],
    ['samsung', 'Samsung'], ['msi', 'MSI'], ['gigabyte', 'Gigabyte'],
    ['lg', 'LG'], ['toshiba', 'Toshiba'], ['sony', 'Sony'],
    ['positivo', 'Positivo'], ['microsoft', 'Microsoft'],
    ['clevo', 'Clevo'], ['fujitsu', 'Fujitsu'], ['gateway', 'Gateway'],
    ['emachines', 'eMachines'], ['asrock', 'ASRock'], ['biostar', 'Biostar'],
    ['huawei', 'Huawei'], ['xiaomi', 'Xiaomi'], ['razer', 'Razer']
  ];
  var OEMS = [
    ['lcfc', 'LCFC'], ['compal', 'Compal'], ['quanta', 'Quanta'],
    ['wistron', 'Wistron'], ['inventec', 'Inventec'],
    ['pegatron', 'Pegatron'], ['foxconn', 'Foxconn'],
    ['mitac', 'MiTAC'], ['byd', 'BYD']
  ];
  /* Série -> marca (quando o nome só traz a série: "ThinkPad T14…") */
  var SERIES = [
    ['ThinkPad', 'Lenovo'], ['IdeaPad', 'Lenovo'], ['Legion', 'Lenovo'],
    ['Yoga', 'Lenovo'], ['ThinkBook', 'Lenovo'], ['ThinkCentre', 'Lenovo'],
    ['Aspire', 'Acer'], ['Nitro', 'Acer'], ['Predator', 'Acer'],
    ['TravelMate', 'Acer'], ['Swift', 'Acer'], ['Spin', 'Acer'],
    ['Inspiron', 'Dell'], ['Latitude', 'Dell'], ['XPS', 'Dell'],
    ['Vostro', 'Dell'], ['Precision', 'Dell'], ['Alienware', 'Dell'],
    ['OptiPlex', 'Dell'], ['Pavilion', 'HP'], ['EliteBook', 'HP'],
    ['ProBook', 'HP'], ['Envy', 'HP'], ['Omen', 'HP'], ['Victus', 'HP'],
    ['EliteDesk', 'HP'], ['ProDesk', 'HP'], ['Stream', 'HP'],
    ['VivoBook', 'Asus'], ['ZenBook', 'Asus'], ['ROG Strix', 'Asus'],
    ['ROG', 'Asus'], ['TUF Gaming', 'Asus'], ['TUF', 'Asus'],
    ['ExpertBook', 'Asus'], ['Chromebook', ''],
    ['MacBook Pro', 'Apple'], ['MacBook Air', 'Apple'],
    ['MacBook', 'Apple'], ['iMac', 'Apple'], ['Mac mini', 'Apple'],
    ['Galaxy Book', 'Samsung'], ['Odyssey', 'Samsung'], ['ATIV', 'Samsung'],
    ['Surface Laptop', 'Microsoft'], ['Surface Pro', 'Microsoft'],
    ['Surface', 'Microsoft'], ['MateBook', 'Huawei'],
    ['Katana', 'MSI'], ['Stealth', 'MSI'], ['Raider', 'MSI'],
    ['Pulse', 'MSI'], ['Modern', 'MSI'], ['Prestige', 'MSI'],
    ['Aorus', 'Gigabyte'], ['Aero', 'Gigabyte'], ['Gram', 'LG']
  ];
  var NOISE = {
    boardview: 1, bdv: 1, tvw: 1, brd: 1, bvr: 1, bv: 1, schematic: 1,
    schematics: 1, esquema: 1, motherboard: 1, mainboard: 1, placa: 1,
    mae: 1, 'mãe': 1, notebook: 1, laptop: 1, desktop: 1, rev: 1,
    revision: 1, revisao: 1, 'revisão': 1, bios: 1, file: 1, arquivo: 1,
    download: 1, free: 1, kmnp: 1, intel: 1, amd: 1, nvidia: 1,
    uma: 1, dis: 1, discrete: 1, integrated: 1, mb: 1
  };

  function cleanName(name) {
    var s = String(name || '').split(/[\\/]/).pop();
    // tira extensões empilhadas: "placa.BDV__.TVW" -> "placa"
    for (var i = 0; i < 4; i++) {
      var m = /^(.*)\.([A-Za-z0-9_]{2,10})_*$/.exec(s);
      if (!m) break;
      s = m[1];
    }
    return s.replace(/[_+]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function tokens(name) {
    return cleanName(name).split(/[^A-Za-z0-9À-ÿ-]+/).filter(Boolean);
  }
  function norm(s) {
    return String(s || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '');
  }

  /* Códigos de placa conhecidos, do mais específico p/ o genérico.
   * Cada um sabe o OEM/fabricante provável do código. */
  var CODE_PATTERNS = [
    { re: /\b820-\d{5}(?:-\d{2})?\b/g, oem: 'Apple' },
    { re: /\bLA-[A-Z]?\d{3,4}P?\b/g, oem: 'Compal' },
    { re: /\bNM-[A-Z]\d{3}\b/g, oem: 'Lenovo' },
    { re: /\bJ[A-Z]\d[A-Z]\d\b/g, oem: 'LCFC' },
    { re: /\bDA0[A-Z0-9]{7,}\b/g, oem: 'Quanta' },
    { re: /\bDAG[A-Z0-9]{7,}\b/g, oem: 'Quanta' },
    { re: /\bBA41-\d{5}[A-Z]?\b/g, oem: 'Samsung' },
    { re: /\b6050A\d{6,}\b/g, oem: 'Inventec' },
    { re: /\bMS-[A-Z0-9]{4}\b/g, oem: 'MSI' },
    { re: /\b\d{5}-\d[A-Z]\b/g, oem: 'Wistron' },
    { re: /\b(?:60|90)NB[A-Z0-9]{6,}\b/g, oem: 'Asus' },
    { re: /\b6-71-[A-Z0-9][A-Z0-9-]*\b/g, oem: 'Clevo' },
    { re: /\b[A-Z]{1,3}\d{2,3}M?-[A-Z][A-Z0-9]*\b/g, oem: '' } // H81M-E, B450M-DS3H
  ];
  function boardCodes(name) {
    var upper = cleanName(name).toUpperCase();
    var found = [];
    CODE_PATTERNS.forEach(function (p) {
      var m;
      p.re.lastIndex = 0;
      while ((m = p.re.exec(upper)) !== null) {
        // modelo de notebook tipo V5-471 / E5-575 não é código de placa
        if (/^[A-Z]\d-\d{3}$/.test(m[0])) continue;
        found.push({ code: m[0], oem: p.oem, at: m.index });
      }
    });
    found.sort(function (a, b) { return a.at - b.at; });
    var seen = {}, out = [];
    found.forEach(function (f) {
      if (seen[f.code]) return;
      seen[f.code] = 1; out.push(f);
    });
    return out;
  }

  /* Família do código: placas irmãs (mesma plataforma, outra
   * variante/revisão) compartilham a família. Serve só p/ sinalizar
   * "candidata — conferir", nunca p/ afirmar que troca. */
  function familyOf(code) {
    var c = String(code || '').toUpperCase();
    var m;
    if ((m = /^J[A-Z](\d)[A-Z]\d$/.exec(c))) return 'LCFC J*' + m[1] + '*';
    if (/^LA-/.test(c)) return c.replace(/P$/, '').slice(0, -1);
    if (/^NM-/.test(c)) return c.slice(0, -1);
    if (/^820-/.test(c)) return c.slice(0, 9);
    if (/^DA0/.test(c)) return c.slice(0, 6); // DA0 + plataforma
    if (/^DAG/.test(c)) return c.slice(0, 6);
    if (/^BA41-/.test(c)) return c.slice(0, -1);
    if (/^6050A/.test(c)) return c.slice(0, 9);
    if (/^MS-/.test(c)) return c.slice(0, -1);
    if (/^\d{5}-/.test(c)) return c.slice(0, 5);
    return c.replace(/-?[A-Z0-9]$/, '');
  }
  function sameFamily(a, b) {
    return a && b && a !== b && familyOf(a) === familyOf(b);
  }

  function findWord(list, toks) {
    var lower = toks.map(function (t) { return t.toLowerCase(); });
    for (var i = 0; i < list.length; i++)
      if (lower.indexOf(list[i][0]) !== -1) return list[i][1];
    return '';
  }

  /* Modelos citados no nome: série conhecida + o que vem depois
   * (T14 Gen 3, V5-471, 840 G8, A2338…), sem engolir código/OEM. */
  function extractModels(name, codes) {
    var toks = tokens(name);
    var codeSet = {};
    (codes || []).forEach(function (c) { codeSet[c.code || c] = 1; });
    var stop = {};
    BRANDS.concat(OEMS).forEach(function (b) { stop[b[0]] = 1; });
    var models = [], seen = {}, usedSeries = '';
    function add(model) {
      model = model.replace(/\s+/g, ' ').trim();
      var k = norm(model);
      if (model.length < 3 || seen[k]) return;
      seen[k] = 1; models.push(model);
    }
    for (var i = 0; i < toks.length; i++) {
      for (var s = 0; s < SERIES.length; s++) {
        var words = SERIES[s][0].split(' ');
        var ok = words.every(function (w, j) {
          return toks[i + j] &&
            toks[i + j].toLowerCase() === w.toLowerCase();
        });
        if (!ok) continue;
        usedSeries = SERIES[s][0];
        var parts = [SERIES[s][0]];
        var j = i + words.length;
        while (j < toks.length && parts.length < 6) {
          var t = toks[j], low = t.toLowerCase();
          if (stop[low] || NOISE[low] || codeSet[t.toUpperCase()]) break;
          if (SERIES.some(function (x) {
            return x[0].split(' ')[0].toLowerCase() === low;
          })) break;
          if (/^[A-Z]\d{2}$/.test(t) &&
              parts.some(function (x) { return x.toLowerCase() === 'gen'; }))
            break;
          if (!/\d/.test(t) &&
              ['gen', 'pro', 'max', 'plus', 'air', 'carbon', 'slim',
               'gaming', 'studio', 'book'].indexOf(low) === -1) break;
          parts.push(t); j++;
          if (low === 'gen' && toks[j] && /^\d+$/.test(toks[j])) {
            parts.push(toks[j]); j++;
          }
        }
        if (parts.length > 1) add(parts.join(' '));
        i = j - 1;
        break;
      }
    }
    // modelo irmão sem repetir a série: "ThinkPad T14 Gen 3 T16 Gen 1"
    if (usedSeries) {
      var re = /\b([A-Z]\d{2})\s+Gen\s+(\d+)\b/g, m;
      var flat = toks.join(' ');
      while ((m = re.exec(flat)) !== null)
        add(usedSeries + ' ' + m[1] + ' Gen ' + m[2]);
    }
    // modelo solto tipo NP300E5C / A2338 / AN515-54 / X515EA
    toks.forEach(function (t) {
      var up = t.toUpperCase();
      if (codeSet[up] || NOISE[t.toLowerCase()]) return;
      if ((/^(NP|NT|RV|RC)\d{3}[A-Z0-9]*$/.test(up) ||
          /^A\d{4}$/.test(up) ||
          /^[A-Z]{1,2}\d{3}-[A-Z0-9]{2,}$/.test(up) ||
          /^[A-Z]\d{3}[A-Z]{2}$/.test(up) ||
          /^[A-Z]{2}\d{2}[A-Z]?$/.test(up)) &&
          !models.some(function (m) {
            return norm(m).indexOf(norm(up)) !== -1;
          }))
        add(up);
    });
    return models;
  }

  /* Identidade da placa a partir do nome do arquivo aberto. */
  function identify(fileName) {
    var toks = tokens(fileName);
    var codes = boardCodes(fileName);
    var models = extractModels(fileName, codes);
    var brand = findWord(BRANDS, toks), brandSource = brand ? 'nome do arquivo' : '';
    if (!brand) {
      for (var i = 0; i < SERIES.length && !brand; i++) {
        if (models.some(function (m) {
          return m.toLowerCase().indexOf(SERIES[i][0].toLowerCase()) === 0;
        }) && SERIES[i][1]) {
          brand = SERIES[i][1]; brandSource = 'série do modelo';
        }
      }
    }
    if (!models.length && codes.length &&
        /^[A-Z]{1,3}\d{2,3}M?-/.test(codes[0].code))
      models = [codes[0].code];
    var oem = findWord(OEMS, toks);
    if (!oem && codes.length && codes[0].oem) oem = codes[0].oem;
    return {
      fileName: String(fileName || ''),
      brand: brand, brandSource: brandSource,
      oem: oem,
      codes: codes.map(function (c) { return c.code; }),
      models: models
    };
  }

  /* Chave p/ salvar o cadastro manual DESTA placa: código principal
   * quando há (mesmo código = mesma placa, arquivo renomeado não
   * perde o cadastro); senão o nome do arquivo. */
  function boardKey(identity) {
    var id = identity || {};
    var base = (id.codes && id.codes[0]) ||
      cleanName(id.fileName).toLowerCase().replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '').slice(0, 60) || 'placa';
    return 'boardviewerplus.compat.' + base.toLowerCase();
  }

  /* ---------- cadastro manual (adicionar/corrigir) ---------- */
  function cleanText(s, max) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim()
      .slice(0, max || 120);
  }
  function sanitizeStore(raw) {
    var out = { entries: [], hidden: [] };
    var data = raw;
    if (typeof raw === 'string') {
      try { data = JSON.parse(raw); } catch (e) { return out; }
    }
    if (!data || typeof data !== 'object') return out;
    var seen = {};
    (Array.isArray(data.entries) ? data.entries : []).forEach(function (e) {
      var model = cleanText(e && e.model);
      if (!model || seen[norm(model)]) return;
      seen[norm(model)] = 1;
      out.entries.push({ model: model, note: cleanText(e.note, 200),
                         ts: +e.ts || 0 });
    });
    (Array.isArray(data.hidden) ? data.hidden : []).forEach(function (h) {
      var k = norm(h);
      if (k && out.hidden.indexOf(k) === -1) out.hidden.push(k);
    });
    return out;
  }
  function addManual(store, model, note, now) {
    var clean = cleanText(model);
    if (!clean) return null;
    store.entries = store.entries.filter(function (e) {
      return norm(e.model) !== norm(clean);
    });
    store.hidden = store.hidden.filter(function (h) {
      return h !== norm(clean);
    });
    var entry = { model: clean, note: cleanText(note, 200),
                  ts: now || Date.now() };
    store.entries.push(entry);
    return entry;
  }
  function removeManual(store, model) {
    var before = store.entries.length;
    store.entries = store.entries.filter(function (e) {
      return norm(e.model) !== norm(model);
    });
    return store.entries.length !== before;
  }
  /* Corrigir um resultado automático errado: esconde p/ esta placa. */
  function hideModel(store, model) {
    var k = norm(model);
    if (k && store.hidden.indexOf(k) === -1) store.hidden.push(k);
    return k;
  }
  function unhideAll(store) {
    var n = store.hidden.length;
    store.hidden = [];
    return n;
  }

  /* ---------- análise de compatibilidade ---------- */
  var CONF_RANK = { confirmado: 3, 'provável': 2, inferido: 1 };

  /* opts: { fileName, library: [nomes], manual: store,
   *         online: [{title, source, url}] }
   * Devolve { identity, entries: [{model, relation, confidence,
   * source, detail, code}] } ordenado por confiança. */
  function analyze(opts) {
    opts = opts || {};
    var id = identify(opts.fileName);
    var store = sanitizeStore(opts.manual);
    var byKey = {}, entries = [];
    function add(entry) {
      var k = norm(entry.model);
      if (!k) return;
      if (store.hidden.indexOf(k) !== -1 &&
          entry.confidence !== 'manual') return;
      var prev = byKey[k];
      var rank = entry.confidence === 'manual' ? 4
        : CONF_RANK[entry.confidence] || 0;
      if (prev) {
        if (rank <= prev._rank) return;
        entries.splice(entries.indexOf(prev), 1);
      }
      entry._rank = rank;
      byKey[k] = entry;
      entries.push(entry);
    }

    // 1) o próprio nome do arquivo cita modelo(s) e código(s):
    //    é a fonte mais forte que temos sem esquema oficial.
    id.models.forEach(function (model) {
      add({ model: model, relation: 'modelo deste arquivo',
            confidence: 'confirmado', source: 'nome do arquivo',
            code: id.codes.join(' / '),
            detail: id.codes.length > 1
              ? 'o arquivo cobre ' + id.codes.join(', ') +
                ' — confira a revisão antes de trocar a placa'
              : 'modelo citado no nome do boardview aberto' });
    });

    // 2) biblioteca local: outro arquivo com o MESMO código =
    //    mesma placa em outro modelo; código da mesma família =
    //    placa irmã, só candidata.
    (opts.library || []).forEach(function (name) {
      if (norm(name) === norm(opts.fileName)) return;
      var other = identify(name);
      if (!other.codes.length || !id.codes.length) return;
      var exact = other.codes.filter(function (c) {
        return id.codes.indexOf(c) !== -1;
      });
      var family = other.codes.filter(function (c) {
        return id.codes.some(function (mine) {
          return sameFamily(mine, c);
        });
      });
      var label = other.models[0] ||
        cleanName(name).slice(0, 70);
      if (exact.length) {
        add({ model: label, relation: 'mesma placa (código igual)',
              confidence: 'confirmado', source: 'biblioteca local',
              code: exact.join(' / '),
              detail: 'arquivo “' + name + '” tem o mesmo código ' +
                exact[0] });
      } else if (family.length) {
        add({ model: label, relation: 'placa da mesma família',
              confidence: 'inferido', source: 'biblioteca local',
              code: family.join(' / '),
              detail: 'código ' + family[0] + ' é da família de ' +
                id.codes[0] + ' (“' + name + '”) — pode não ser ' +
                'intercambiável: conferir conectores, revisão e ' +
                'alimentação antes de trocar' });
      }
    });

    // 3) busca online pública: título com o código exato é sinal
    //    forte, mas título de anúncio/arquivo não é prova.
    (opts.online || []).forEach(function (hit) {
      if (!hit || !hit.title) return;
      var other = identify(hit.title);
      var exact = other.codes.filter(function (c) {
        return id.codes.indexOf(c) !== -1;
      });
      if (!exact.length) return;
      var label = other.models[0] || cleanText(hit.title, 70);
      add({ model: label, relation: 'mesma placa (código igual)',
            confidence: 'provável',
            source: hit.source || 'busca online',
            code: exact.join(' / '), url: hit.url || '',
            detail: '“' + cleanText(hit.title, 90) + '” cita o ' +
              'código ' + exact[0] });
    });

    // 4) cadastro manual do Erick: manda em tudo.
    store.entries.forEach(function (e) {
      add({ model: e.model, relation: 'você confirmou',
            confidence: 'manual', source: 'seu cadastro',
            code: id.codes.join(' / '),
            detail: e.note || 'adicionado manualmente p/ esta placa' });
    });

    entries.sort(function (a, b) {
      return b._rank - a._rank ||
        a.model.localeCompare(b.model, undefined, { numeric: true });
    });
    entries.forEach(function (e) { delete e._rank; });
    return { identity: id, entries: entries, hiddenCount: store.hidden.length };
  }

  /* Consultas p/ a busca online pública (Archive.org/GitHub). */
  function searchQueries(identity) {
    var id = identity || {}, out = [], seen = {};
    function add(q) {
      q = cleanText(q, 80);
      if (q && !seen[q.toLowerCase()]) { seen[q.toLowerCase()] = 1; out.push(q); }
    }
    (id.codes || []).slice(0, 2).forEach(function (code) {
      add(code);
      if (id.brand) add(id.brand + ' ' + code);
    });
    if (!out.length && id.models && id.models[0]) add(id.models[0]);
    return out.slice(0, 3);
  }

  /* Resposta do Archive.org (advancedsearch) -> hits p/ analyze. */
  function parseArchiveResults(json) {
    var docs = json && json.response && json.response.docs || [];
    return docs.map(function (d) {
      return { title: String(d.title || d.identifier || ''),
               source: 'Archive.org',
               url: d.identifier
                 ? 'https://archive.org/details/' + d.identifier : '' };
    }).filter(function (h) { return h.title; });
  }
  /* Resposta da busca de repositórios do GitHub -> hits. */
  function parseGithubResults(json) {
    var items = json && json.items || [];
    return items.map(function (r) {
      return { title: String(r.full_name || r.name || '') +
                 (r.description ? ' ' + r.description : ''),
               source: 'GitHub', url: r.html_url || '' };
    }).filter(function (h) { return h.title; });
  }

  function confidenceLabel(confidence) {
    return { confirmado: '✔ confirmado', 'provável': '◐ provável',
             inferido: '? inferido', manual: '★ você confirmou' }[confidence] ||
      confidence;
  }

  function exportText(identity, entries, dateStr) {
    var id = identity || {};
    var lines = ['Modelos compatíveis — ' + (id.fileName || 'placa')];
    if (dateStr) lines.push('Exportado em ' + dateStr);
    lines.push('Marca: ' + (id.brand || '?') +
      (id.oem ? ' · OEM: ' + id.oem : '') +
      ' · Código(s): ' + ((id.codes || []).join(', ') || '?'), '');
    (entries || []).forEach(function (e) {
      lines.push('- ' + e.model + ' [' + confidenceLabel(e.confidence) +
        ' · ' + e.relation + ' · fonte: ' + e.source + ']' +
        (e.detail ? '\n  ' + e.detail : ''));
    });
    lines.push('', 'Aviso: compatibilidade inferida não é garantia ' +
      'de troca — conferir revisão, conectores e alimentação.');
    return lines.join('\n');
  }

  return {
    identify: identify, boardCodes: boardCodes,
    extractModels: extractModels, familyOf: familyOf,
    sameFamily: sameFamily, boardKey: boardKey,
    sanitizeStore: sanitizeStore, addManual: addManual,
    removeManual: removeManual, hideModel: hideModel,
    unhideAll: unhideAll, analyze: analyze,
    searchQueries: searchQueries,
    parseArchiveResults: parseArchiveResults,
    parseGithubResults: parseGithubResults,
    confidenceLabel: confidenceLabel, exportText: exportText,
    cleanName: cleanName, norm: norm
  };
});
