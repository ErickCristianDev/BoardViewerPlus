/* BoardViewer Plus — biblioteca local de boardviews (v25.14)
 * Pedido de Erick: a busca nas fontes públicas nem sempre acha, então
 * o app ganha uma PASTA própria de boardviews: o usuário junta os
 * arquivos dele numa pasta (padrão: Documentos/BoardViewerPlus/
 * Boardviews, ou a que ele escolher) e o app lista tudo recursivo,
 * busca por nome/modelo e abre com um clique. Arrastar arquivos p/
 * janela importa (copia) p/ pasta; baixar das fontes públicas pode
 * salvar direto nela. Nenhum boardview de terceiro vem embutido no
 * app/repositório — a pasta é do usuário, o app só organiza.
 * Lógica pura (extensões, busca, índice) roda no navegador
 * (window.BoardLibrary) e no Node (testes); a interface é injetada
 * por este arquivo (botão na barra + janela), sem depender de HTML
 * fixo. No navegador (sem pasta do sistema) a biblioteca vira lista
 * da sessão: arrasta os arquivos, busca e abre; a pasta de verdade
 * é recurso do app desktop. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardLibrary = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Mesmas extensões do parser (BoardParser.SUPPORTED_EXTENSIONS) +
   * .tvw quando o parser passar a ler. Arquivo renomeado sem extensão
   * conhecida não entra no índice (a pasta é de boardviews; abrir um
   * avulso continua pelo Ctrl+O/arrastar p/ placa). */
  var EXTENSIONS = ['brd', 'bvr', 'bv', 'bdv', 'asc', 'cad', 'gencad',
    'pcb', 'ad', 'cst', 'fz', 'cae', 'f2b', 'kicad_pcb', 'ipc', 'd356',
    '356', 'pos', 'csv', 'txt', 'tvw',
    'gbr', 'ger', 'pho', 'art', 'gtl', 'gbl', 'gts', 'gbs', 'gto', 'gbo',
    'gtp', 'gbp', 'gm1', 'gko', 'oln', 'gml', 'gpi', 'gpb', 'gpt', 'top',
    'bot', 'smt', 'smb', 'sst', 'ssb', 'cmp', 'sol', 'stc', 'sts', 'plc',
    'pls', 'drl', 'xln', 'exc', 'nc', 'ncd', 'tap', 'drd'];
  var EXT_SET = {};
  EXTENSIONS.forEach(function (e) { EXT_SET[e] = 1; });

  var FORMAT_LABEL = {
    brd: 'BRD', bvr: 'BVR', bv: 'BV', bdv: 'BDV', asc: 'ASC', cad: 'CAD',
    gencad: 'GenCAD', pcb: 'PCB (AD/EAGLE)', ad: 'AD', cst: 'CST',
    fz: 'FZ', cae: 'CAE', f2b: 'F2B', kicad_pcb: 'KiCad', ipc: 'IPC-D-356',
    d356: 'IPC-D-356', '356': 'IPC-D-356', pos: 'Pick&Place',
    csv: 'CSV (montagem)', txt: 'TXT', tvw: 'TVW',
    drl: 'Excellon', xln: 'Excellon', exc: 'Excellon', nc: 'Excellon',
    ncd: 'Excellon', tap: 'Excellon', drd: 'Excellon'
  };

  function extOf(name) {
    var m = String(name || '').toLowerCase().match(/\.([a-z0-9_]+)$/);
    return m ? m[1] : '';
  }
  function isSupported(name) { return !!EXT_SET[extOf(name)]; }
  function formatLabel(name) {
    var ext = extOf(name);
    if (FORMAT_LABEL[ext]) return FORMAT_LABEL[ext];
    if (EXT_SET[ext]) return 'Gerber';
    return ext ? ext.toUpperCase() : 'sem extensão';
  }

  /* Busca por modelo sem acento/caixa e sem depender de separador:
   * "la 9981p", "LA-9981P" e "la_9981p" acham o mesmo arquivo. Cada
   * palavra da busca precisa aparecer no nome/caminho normalizado. */
  function normalize(text) {
    return String(text || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function searchEntries(entries, query) {
    var tokens = normalize(query).split(' ').filter(Boolean);
    var list = (entries || []).slice();
    if (!tokens.length) return sortEntries(list);
    return sortEntries(list.filter(function (e) {
      var hay = normalize((e.rel || e.name || '') + ' ' + (e.name || ''));
      return tokens.every(function (t) { return hay.indexOf(t) !== -1; });
    }));
  }
  function sortEntries(entries) {
    return (entries || []).slice().sort(function (a, b) {
      return String(a.rel || a.name).localeCompare(
        String(b.rel || b.name), 'pt-BR', { numeric: true });
    });
  }

  /* Índice rápido: contagem, tamanho total e por formato — o cabeçalho
   * da janela mostra isso sem reler a pasta. */
  function summarize(entries) {
    var byFormat = {}, total = 0;
    (entries || []).forEach(function (e) {
      total += Number(e.size) || 0;
      var label = formatLabel(e.name);
      byFormat[label] = (byFormat[label] || 0) + 1;
    });
    return { count: (entries || []).length, totalSize: total,
             byFormat: byFormat };
  }

  function formatSize(bytes) {
    bytes = Number(bytes) || 0;
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024)
      return (bytes / 1024).toFixed(bytes < 10240 ? 1 : 0).replace('.', ',') + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
  }

  /* Nome seguro p/ importar: só o nome do arquivo (nada de caminho
   * atravessando pastas), sem caracteres que o Windows recusa. */
  function safeFileName(name) {
    var base = String(name || '').split(/[\\/]/).pop()
      .replace(/[<>:"|?*\x00-\x1f]/g, '_').trim()
      .replace(/[. ]+$/, ''); // Windows ignora ponto/espaço no fim
    if (!base || base === '.' || base === '..') return 'boardview.brd';
    // Nomes reservados do Windows (CON, NUL, COM1…) não gravam (v25.34)
    var dot = base.indexOf('.');
    var stem = dot === -1 ? base : base.slice(0, dot);
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(stem))
      base = stem + '_' + (dot === -1 ? '' : base.slice(dot));
    // Teto de 200 chars preservando a extensão (limite do sistema)
    if (base.length > 200) {
      var extAt = base.lastIndexOf('.');
      var ext = extAt > 0 && base.length - extAt <= 16
        ? base.slice(extAt) : '';
      base = base.slice(0, 200 - ext.length).replace(/[. ]+$/, '') + ext;
    }
    return base || 'boardview.brd';
  }
  /* Se já existe um igual na pasta, não sobrescreve o do usuário:
   * "placa.brd" -> "placa (2).brd". `taken` = nomes já na pasta. */
  function uniqueName(name, taken) {
    var set = {};
    (taken || []).forEach(function (n) { set[String(n).toLowerCase()] = 1; });
    var clean = safeFileName(name);
    if (!set[clean.toLowerCase()]) return clean;
    var dot = clean.lastIndexOf('.');
    var stem = dot > 0 ? clean.slice(0, dot) : clean;
    var ext = dot > 0 ? clean.slice(dot) : '';
    for (var i = 2; ; i++) {
      var candidate = stem + ' (' + i + ')' + ext;
      if (!set[candidate.toLowerCase()]) return candidate;
    }
  }

  /* Entrada vinda do desktop/sessão -> forma segura p/ interface. */
  function sanitizeEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var name = safeFileName(raw.name);
    if (!isSupported(name)) return null;
    var rel = String(raw.rel || name).replace(/\\/g, '/')
      .split('/').filter(function (p) { return p && p !== '.' && p !== '..'; })
      .join('/');
    return {
      name: name, rel: rel || name, ext: extOf(name),
      format: formatLabel(name),
      size: Math.max(0, Number(raw.size) || 0),
      mtime: Number(raw.mtime) || 0
    };
  }
  function sanitizeEntries(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (raw) {
      var e = sanitizeEntry(raw);
      if (!e || seen[e.rel.toLowerCase()]) return;
      seen[e.rel.toLowerCase()] = 1;
      out.push(e);
    });
    return sortEntries(out);
  }

  var api = {
    EXTENSIONS: EXTENSIONS, extOf: extOf, isSupported: isSupported,
    formatLabel: formatLabel, normalize: normalize,
    searchEntries: searchEntries, sortEntries: sortEntries,
    summarize: summarize, formatSize: formatSize,
    safeFileName: safeFileName, uniqueName: uniqueName,
    sanitizeEntry: sanitizeEntry, sanitizeEntries: sanitizeEntries
  };

  /* ===== Interface (só no navegador/desktop) ===== */
  if (typeof document === 'undefined') return api;

  var desktop = (typeof window !== 'undefined' && window.bvDesktop &&
    window.bvDesktop.libraryList) ? window.bvDesktop : null;
  var state = { dir: '', entries: [], session: {}, loaded: false,
                truncated: false, query: '' };

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  /* Janela montada aqui (mesmo visual dos modais existentes) p/
   * biblioteca não depender de pedaço fixo do index.html. */
  var modal = el('div', 'modal-backdrop');
  modal.id = 'libraryModal';
  modal.hidden = true;
  modal.innerHTML =
    '<div class="modal library-modal" role="dialog" aria-modal="true" ' +
    'aria-label="Biblioteca de boardviews">' +
    '<div class="modal-head"><h2>📚 Biblioteca de boardviews</h2>' +
    '<button class="icon-btn" type="button" data-lib-close ' +
    'aria-label="Fechar">✕</button></div>' +
    '<p class="muted lib-intro"></p>' +
    '<div class="lib-bar">' +
    '<input type="search" class="lib-search" ' +
    'placeholder="Buscar por marca, modelo ou código da placa…">' +
    '<button class="btn" type="button" data-lib-refresh>↻ Atualizar</button>' +
    '</div>' +
    '<div class="lib-actions">' +
    '<button class="btn" type="button" data-lib-add>➕ Adicionar arquivos…</button>' +
    '<button class="btn" type="button" data-lib-choose>📁 Escolher pasta…</button>' +
    '<button class="btn" type="button" data-lib-reveal>Abrir a pasta</button>' +
    '<button class="btn" type="button" data-lib-public>🌐 Baixar das fontes públicas…</button>' +
    '</div>' +
    '<p class="lib-status" role="status"></p>' +
    '<div class="lib-drop">Arraste arquivos de boardview pra cá que eles ' +
    'entram na biblioteca.</div>' +
    '<div class="lib-list" role="listbox" aria-label="Boardviews da biblioteca"></div>' +
    '<input type="file" data-lib-input hidden multiple>' +
    '</div>';
  document.body.appendChild(modal);

  var intro = modal.querySelector('.lib-intro');
  var searchInput = modal.querySelector('.lib-search');
  var statusBox = modal.querySelector('.lib-status');
  var listBox = modal.querySelector('.lib-list');
  var fileInput = modal.querySelector('[data-lib-input]');
  fileInput.accept = EXTENSIONS.map(function (e) { return '.' + e; }).join(',');

  function setStatus(text, isError) {
    statusBox.textContent = text || '';
    statusBox.classList.toggle('lib-error', !!isError);
  }

  function render() {
    var found = searchEntries(state.entries, state.query);
    var sum = summarize(state.entries);
    intro.textContent = desktop
      ? 'Pasta: ' + (state.dir || '…') + ' — ' + sum.count +
        ' arquivo(s), ' + formatSize(sum.totalSize) +
        '. Clique num arquivo p/ abrir na placa.'
      : 'No navegador a biblioteca vale só nesta sessão (' + sum.count +
        ' arquivo(s)). No app desktop ela é uma pasta de verdade no ' +
        'seu computador, lembrada entre sessões.';
    listBox.innerHTML = '';
    if (!found.length) {
      listBox.appendChild(el('p', 'muted lib-empty',
        state.entries.length
          ? 'Nada na biblioteca bate com “' + state.query + '”.'
          : 'Biblioteca vazia: arraste arquivos pra cá, use “Adicionar ' +
            'arquivos…” ou baixe das fontes públicas.'));
      return;
    }
    found.slice(0, 400).forEach(function (entry) {
      var row = el('button', 'lib-file');
      row.type = 'button';
      row.title = 'Abrir ' + entry.rel;
      var main = el('span', 'lib-file-main');
      main.appendChild(el('strong', null, entry.name));
      var folder = entry.rel.slice(0, entry.rel.length - entry.name.length)
        .replace(/\/$/, '');
      main.appendChild(el('small', null,
        (folder ? folder + ' · ' : '') + entry.format + ' · ' +
        formatSize(entry.size)));
      row.appendChild(main);
      row.appendChild(el('span', 'lib-open', 'Abrir ›'));
      row.addEventListener('click', function () { openEntry(entry); });
      listBox.appendChild(row);
    });
    if (found.length > 400)
      listBox.appendChild(el('p', 'muted lib-empty',
        'Mostrando 400 de ' + found.length + ' — refine a busca.'));
  }

  function refresh() {
    if (!desktop) { render(); return Promise.resolve(); }
    setStatus('Lendo a pasta…');
    return desktop.libraryList().then(function (out) {
      state.dir = out.dir || '';
      state.entries = sanitizeEntries(out.entries);
      state.truncated = !!out.truncated;
      state.loaded = true;
      setStatus(state.truncated
        ? 'Pasta muito grande: índice limitado aos primeiros arquivos. ' +
          'Organize em subpastas por marca p/ busca ficar rápida.'
        : '');
      render();
    }).catch(function (e) {
      setStatus('Não consegui ler a pasta: ' + e.message, true);
      render();
    });
  }

  function openEntry(entry) {
    if (!desktop) {
      var file = state.session[entry.rel.toLowerCase()];
      if (file && window.__openBoardFile) { close(); window.__openBoardFile(file); }
      return;
    }
    setStatus('Abrindo ' + entry.name + '…');
    desktop.libraryOpen(entry.rel).then(function (f) {
      close();
      if (window.__openBoardFile)
        window.__openBoardFile(new File([f.body], f.name));
    }).catch(function (e) {
      setStatus('Não consegui abrir: ' + e.message, true);
    });
  }

  /* Importar = copiar p/ pasta (desktop) ou guardar na sessão (web).
   * Arquivo que já existe ganha " (2)" — nunca sobrescreve. */
  function importFiles(files) {
    var list = Array.prototype.slice.call(files || [])
      .filter(function (f) { return isSupported(f.name); });
    if (!list.length) {
      setStatus('Nenhum arquivo de boardview reconhecido no que você soltou.', true);
      return Promise.resolve();
    }
    if (!desktop) {
      list.forEach(function (f) {
        var name = uniqueName(f.name,
          state.entries.map(function (e) { return e.name; }));
        state.session[name.toLowerCase()] = f;
        state.entries = sanitizeEntries(state.entries.concat(
          [{ name: name, rel: name, size: f.size, mtime: f.lastModified }]));
      });
      setStatus(list.length + ' arquivo(s) na biblioteca desta sessão.');
      render();
      return Promise.resolve();
    }
    setStatus('Copiando ' + list.length + ' arquivo(s) p/ biblioteca…');
    return Promise.all(list.map(function (f) {
      return f.arrayBuffer().then(function (buf) {
        return { name: f.name, body: buf };
      });
    })).then(function (payload) {
      return desktop.libraryImport(payload);
    }).then(function (out) {
      setStatus(out.added.length + ' arquivo(s) guardado(s) em ' + out.dir +
        (out.skipped ? ' (' + out.skipped + ' ignorado(s))' : '') + '.');
      return refresh();
    }).catch(function (e) {
      setStatus('Não consegui importar: ' + e.message, true);
    });
  }
  /* A busca pública usa isto p/ "salvar na biblioteca" depois de baixar. */
  window.__saveToLibrary = function (name, bytes) {
    return importFiles([new File([bytes], name)]);
  };
  window.__refreshLibrary = refresh;

  function open() {
    modal.hidden = false;
    if (!state.loaded) refresh(); else render();
    setTimeout(function () { searchInput.focus(); searchInput.select(); }, 0);
  }
  function close() { modal.hidden = true; }
  window.__openLibrary = open;

  modal.querySelector('[data-lib-close]').addEventListener('click', close);
  modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
  searchInput.addEventListener('input', function () {
    state.query = searchInput.value;
    render();
  });
  searchInput.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') close();
    e.stopPropagation();
  });
  modal.querySelector('[data-lib-refresh]')
    .addEventListener('click', refresh);
  modal.querySelector('[data-lib-add]')
    .addEventListener('click', function () { fileInput.click(); });
  fileInput.addEventListener('change', function () {
    importFiles(fileInput.files);
    fileInput.value = '';
  });
  var chooseBtn = modal.querySelector('[data-lib-choose]');
  var revealBtn = modal.querySelector('[data-lib-reveal]');
  if (!desktop) { chooseBtn.hidden = true; revealBtn.hidden = true; }
  chooseBtn.addEventListener('click', function () {
    if (!desktop) return;
    desktop.libraryChoose().then(function (out) {
      if (!out) return;
      state.dir = out.dir;
      state.entries = sanitizeEntries(out.entries);
      state.loaded = true;
      setStatus('Pasta da biblioteca: ' + out.dir);
      render();
    }).catch(function (e) { setStatus(e.message, true); });
  });
  revealBtn.addEventListener('click', function () {
    if (desktop) desktop.libraryReveal();
  });
  modal.querySelector('[data-lib-public]').addEventListener('click', function () {
    close();
    if (window.__openFileSearch) window.__openFileSearch();
  });
  ['dragenter', 'dragover'].forEach(function (type) {
    modal.addEventListener(type, function (e) {
      e.preventDefault();
      modal.classList.add('lib-dragging');
    });
  });
  ['dragleave', 'drop'].forEach(function (type) {
    modal.addEventListener(type, function (e) {
      e.preventDefault();
      modal.classList.remove('lib-dragging');
    });
  });
  modal.addEventListener('drop', function (e) {
    if (e.dataTransfer) importFiles(e.dataTransfer.files);
  });

  /* Botão próprio na barra de ferramentas (ao lado de Procurar) e
   * item no menu Arquivo: a biblioteca é janela dela, não aba do
   * Navegador. */
  var searchBtn = document.getElementById('fileSearchBtn');
  if (searchBtn && searchBtn.parentNode) {
    var btn = el('button', 'tool');
    btn.type = 'button';
    btn.id = 'libraryBtn';
    btn.title = 'Biblioteca local de boardviews: sua pasta de arquivos, ' +
      'busca por modelo e abrir com um clique (Ctrl+Shift+L)';
    btn.innerHTML =
      '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ' +
      'aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 ' +
      '2.5 0 0 0 4 4.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>' +
      '<span class="tool-label">Biblioteca</span>';
    btn.addEventListener('click', open);
    searchBtn.parentNode.insertBefore(btn, searchBtn.nextSibling);
  }
  document.querySelectorAll('[data-file-search]').forEach(function (item) {
    if (!item.classList.contains('menu-item')) return;
    var clone = item.cloneNode(false);
    clone.removeAttribute('data-file-search');
    clone.setAttribute('data-library', '');
    clone.innerHTML = 'Biblioteca de boardviews…' +
      '<span class="menu-key">Ctrl+Shift+L</span>';
    clone.addEventListener('click', open);
    item.parentNode.insertBefore(clone, item.nextSibling);
  });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey &&
        e.key.toLowerCase() === 'l') {
      e.preventDefault();
      if (modal.hidden) open(); else close();
    } else if (e.key === 'Escape' && !modal.hidden) close();
  });

  return api;
});
