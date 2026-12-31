/* BoardViewer Plus — anotações de reparo (código original)
 * Lógica pura das notas: chave por placa, criar/editar/apagar, listar,
 * buscar e exportar. Roda no navegador (window.BoardNotes) e no Node
 * (testes), igual ao parser. Quem guarda de verdade é o app.js, no
 * localStorage do navegador — nada sai da máquina do usuário. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardNotes = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var KINDS = { part: 'componente', pin: 'pino', net: 'rede' };

  function hash36(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  /* Chave de armazenamento de uma placa: nome do arquivo + formato +
   * impressão digital leve (nomes dos componentes e contagens), para
   * duas placas com o mesmo nome de arquivo não misturarem as notas. */
  function boardKey(fileName, board) {
    // Nome+valor: revisão com mesmos designadores e valores trocados
    // é outra placa p/ as notas (v25.34; antes misturava)
    var names = (board && board.parts ? board.parts : [])
      .map(function (p) { return p.name + '=' + (p.value || ''); }).join(',');
    var fp = hash36([fileName || '', board && board.format || '',
      board && board.parts ? board.parts.length : 0,
      board && board.pins ? board.pins.length : 0, names].join('|'));
    var slug = String(fileName || 'placa').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'placa';
    return 'boardviewerplus.notes.' + slug + '-' + fp;
  }

  /* Chave antiga (só designadores, até v25.33) p/ migrar notas,
   * medições e checklist já salvos sem perder nada. */
  function legacyBoardKey(fileName, board) {
    var names = (board && board.parts ? board.parts : [])
      .map(function (p) { return p.name; }).join(',');
    var fp = hash36([fileName || '', board && board.format || '',
      board && board.parts ? board.parts.length : 0,
      board && board.pins ? board.pins.length : 0, names].join('|'));
    var slug = String(fileName || 'placa').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'placa';
    return 'boardviewerplus.notes.' + slug + '-' + fp;
  }

  function noteKey(kind, label) { return kind + ':' + label; }

  function cleanText(text) {
    return String(text == null ? '' : text).replace(/\r\n/g, '\n').trim().slice(0, 2000);
  }

  /* Cria/atualiza a nota de um alvo; texto vazio apaga. Retorna a nota
   * gravada ou null quando apagou/não havia o que gravar. */
  function upsert(notes, kind, label, text, now) {
    if (!KINDS[kind] || !label) return null;
    var key = noteKey(kind, label), clean = cleanText(text);
    if (!clean) { delete notes[key]; return null; }
    notes[key] = { kind: kind, label: String(label), text: clean,
                   ts: now || Date.now() };
    return notes[key];
  }

  function remove(notes, kind, label) {
    var key = noteKey(kind, label), had = !!notes[key];
    delete notes[key];
    return had;
  }

  function get(notes, kind, label) {
    return notes[noteKey(kind, label)] || null;
  }

  /* Lista ordenada: componentes, pinos e redes, cada grupo por nome. */
  function list(notes) {
    var order = { part: 0, pin: 1, net: 2 };
    return Object.keys(notes).map(function (k) { return notes[k]; })
      .filter(function (n) { return n && KINDS[n.kind] && n.label && cleanText(n.text); })
      .sort(function (a, b) {
        return order[a.kind] - order[b.kind] ||
          String(a.label).localeCompare(String(b.label), undefined, { numeric: true });
      });
  }

  function matches(note, query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return true;
    return (note.label + ' ' + note.text).toLowerCase().indexOf(q) !== -1;
  }

  function serialize(notes) { return JSON.stringify(notes); }

  /* Leitura tolerante: JSON quebrado ou formato estranho vira {} em vez
   * de derrubar a abertura da placa; entradas inválidas são descartadas. */
  function parse(raw) {
    var out = {};
    if (!raw) return out;
    var data;
    try { data = typeof raw === 'string' ? JSON.parse(raw) : raw; }
    catch (e) { return out; }
    if (!data || typeof data !== 'object') return out;
    Object.keys(data).forEach(function (k) {
      var n = data[k];
      if (n && KINDS[n.kind] && n.label && cleanText(n.text))
        out[noteKey(n.kind, n.label)] = {
          kind: n.kind, label: String(n.label),
          text: cleanText(n.text), ts: +n.ts || 0
        };
    });
    return out;
  }

  function kindLabel(kind) { return KINDS[kind] || kind; }

  /* Relatório em texto puro para guardar junto do serviço / mandar p/ cliente. */
  function exportText(fileName, notes, dateStr) {
    var items = list(notes);
    var lines = ['Anotações de reparo — ' + (fileName || 'placa')];
    if (dateStr) lines.push('Exportado em ' + dateStr);
    lines.push(items.length + ' nota(s)', '');
    items.forEach(function (n) {
      lines.push('[' + kindLabel(n.kind) + '] ' + n.label);
      n.text.split('\n').forEach(function (l) { lines.push('  ' + l); });
      lines.push('');
    });
    return lines.join('\n');
  }

  return {
    boardKey: boardKey, legacyBoardKey: legacyBoardKey, noteKey: noteKey, upsert: upsert, remove: remove,
    get: get, list: list, matches: matches, serialize: serialize,
    parse: parse, exportText: exportText, kindLabel: kindLabel
  };
});
