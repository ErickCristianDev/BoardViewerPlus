/* BoardViewer Plus — oficina: estoque/doadoras + histórico de trocas (v25.25)
 * Lógica pura, sem DOM: roda no navegador (window.BoardWorkshop) e no Node.
 * 1) Estoque da bancada: peças soltas e placas doadoras cadastradas pelo
 *    técnico (código, valor, pacote, quantidade, onde está guardado).
 *    Busca normalizada (sem acento/hífen) e casamento com a peça selecionada
 *    na placa (valor/pacote/código/pinos) p/ achar substituto sem comprar.
 * 2) Histórico de trocas desta placa: o que foi trocado/retirado/testado,
 *    de onde veio (doadora/estoque/novo), custo e resultado — com resumo
 *    (custo total, pendentes, o que resolveu) e marca visual na placa.
 * 3) Lista de compra inteligente: cruza a lista de troca com o estoque e
 *    mostra só o que falta comprar de verdade.
 * Nada é inventado: estoque/histórico são o que o técnico cadastrou;
 * casamento é sugestão p/ conferir pacote, pinagem e tensão antes. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardWorkshop = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function str(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 120); }
  function num(v, fb) { // v25.31: '1.234,56' é milhar pt-BR
    var s = String(v).trim().replace(/^(-?\d{1,3}(?:\.\d{3})+),(\d+)$/,
      function (a, b, c) { return b.replace(/\./g, '') + '.' + c; });
    v = parseFloat(s.replace(',', '.')); return isFinite(v) ? v : fb;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function norm(s) {
    return String(s || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '');
  }
  function money(v) {
    return 'R$ ' + (Math.round(v * 100) / 100).toFixed(2).replace('.', ',');
  }

  /* ---------- estoque / doadoras ---------- */
  var KINDS = ['peca', 'doadora'];
  function sanitizeStock(raw) {
    var list = raw;
    if (typeof raw === 'string') { try { list = JSON.parse(raw); } catch (e) { list = []; } }
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (s, i) {
      if (!s || !str(s.code) && !str(s.value) && !str(s.name)) return;
      out.push({
        id: str(s.id, 40) || ('s' + (i + 1)),
        kind: KINDS.indexOf(s.kind) >= 0 ? s.kind : 'peca',
        code: str(s.code, 60),          // código impresso / referência
        value: str(s.value, 60),        // 10u 25V, 100k, RT8223…
        pkg: str(s.pkg, 40),            // 0603, SO-8, QFN…
        qty: clamp(Math.round(num(s.qty, 1)), 0, 99999),
        place: str(s.place, 80),        // gaveta/caixa/placa doadora
        note: str(s.note, 200)
      });
    });
    return out.slice(0, 2000);
  }
  function nextId(list, prefix) {
    var max = 0;
    list.forEach(function (s) {
      var m = new RegExp('^' + prefix + '(\\d+)$').exec(s.id || '');
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return prefix + (max + 1);
  }
  function addStock(stock, item) {
    var list = sanitizeStock(stock);
    var clean = sanitizeStock([item])[0];
    if (!clean) return { stock: list, item: null };
    // mesmo código+valor+pacote+lugar: soma quantidade em vez de duplicar
    var key = [clean.kind, norm(clean.code), norm(clean.value),
               norm(clean.pkg), norm(clean.place)].join('|');
    for (var i = 0; i < list.length; i++) {
      var k = [list[i].kind, norm(list[i].code), norm(list[i].value),
               norm(list[i].pkg), norm(list[i].place)].join('|');
      if (k === key) {
        list[i].qty = clamp(list[i].qty + clean.qty, 0, 99999);
        return { stock: list, item: list[i], merged: true };
      }
    }
    clean.id = nextId(list, 's');
    list.push(clean);
    return { stock: list, item: clean, merged: false };
  }
  function adjustQty(stock, id, delta) {
    return sanitizeStock(stock).map(function (s) {
      if (s.id === id) s.qty = clamp(s.qty + Math.round(num(delta, 0)), 0, 99999);
      return s;
    });
  }
  function removeStock(stock, id) {
    return sanitizeStock(stock).filter(function (s) { return s.id !== id; });
  }
  function searchStock(stock, query) {
    var q = norm(query);
    var list = sanitizeStock(stock);
    if (!q) return list;
    return list.filter(function (s) {
      return norm([s.code, s.value, s.pkg, s.place, s.note,
                   s.kind === 'doadora' ? 'doadora' : 'peca'].join(' ')).indexOf(q) >= 0;
    });
  }
  function stockSummary(stock) {
    var list = sanitizeStock(stock);
    var out = { items: list.length, pieces: 0, donors: 0, units: 0, zero: [] };
    list.forEach(function (s) {
      if (s.kind === 'doadora') out.donors++; else { out.pieces++; out.units += s.qty; }
      if (s.qty <= 0) out.zero.push(s);
    });
    return out;
  }

  /* Casamento estoque × peça da placa: valor igual pesa mais, depois
   * código, pacote e nº de pinos (quando o cadastro traz). Só sugere;
   * conferir pinagem/tensão continua sendo do técnico. */
  function matchForPart(part, pinCount, stock) {
    if (!part) return [];
    var pValue = norm(part.value), pName = norm(part.name);
    var pPkg = norm(part.pkg || part.package || part.footprint || '');
    var out = [];
    sanitizeStock(stock).forEach(function (s) {
      if (s.qty <= 0) return;
      var score = 0, reasons = [];
      if (pValue && norm(s.value) === pValue) { score += 50; reasons.push('valor igual'); }
      else if (pValue && norm(s.value) && (norm(s.value).indexOf(pValue) >= 0 ||
               pValue.indexOf(norm(s.value)) >= 0)) { score += 25; reasons.push('valor parecido'); }
      if (norm(s.code) && pValue && norm(s.code) === pValue) { score += 45; reasons.push('código = valor da placa'); }
      if (pPkg && norm(s.pkg) === pPkg) { score += 30; reasons.push('pacote igual'); }
      else if (pPkg && norm(s.pkg) && norm(s.pkg).indexOf(pPkg) >= 0) { score += 12; reasons.push('pacote parecido'); }
      var pinsInCode = /(\d+)\s*(pinos|pin|p)\b/i.exec(s.note + ' ' + s.pkg);
      if (pinCount && pinsInCode && parseInt(pinsInCode[1], 10) === pinCount) {
        score += 15; reasons.push(pinCount + ' pinos');
      }
      if (s.kind === 'doadora' && score > 0) reasons.push('retirar da doadora');
      if (score >= 25) out.push({ item: s, score: score, reasons: reasons });
    });
    return out.sort(function (a, b) { return b.score - a.score; }).slice(0, 12);
  }

  /* Importar estoque colado: uma peça por linha,
   * código;valor;pacote;qtd;onde (separador ; , tab ou |). */
  function parseStockText(text) {
    var out = [];
    String(text || '').split(/\r?\n/).forEach(function (line) {
      line = line.trim();
      if (!line || line[0] === '#') return;
      var f = line.split(/[;\t|]/).map(function (x) { return x.trim(); });
      if (f.length === 1) f = line.split(/\s{2,}/).map(function (x) { return x.trim(); });
      if (!f[0]) return;
      var donor = /doadora/i.test(line);
      out.push({ kind: donor ? 'doadora' : 'peca', code: f[0] || '',
        value: f[1] || '', pkg: f[2] || '',
        qty: f[3] != null && f[3] !== '' ? num(f[3], 1) : 1,
        place: f[4] || '', note: f[5] || '' });
    });
    return sanitizeStock(out);
  }

  /* ---------- histórico de trocas desta placa ---------- */
  var ACTIONS = ['trocado', 'retirado', 'testado', 'comprado', 'reballing', 'firmware'];
  var SOURCES = ['doadora', 'estoque', 'novo', 'cliente', 'outro'];
  var RESULTS = ['pendente', 'resolveu', 'sem-mudanca', 'piorou', 'parcial'];
  var ACTION_LABEL = { trocado: 'Trocado', retirado: 'Retirado p/ teste',
    testado: 'Testado', comprado: 'Comprado', reballing: 'Reballing/reflow',
    firmware: 'Firmware/BIOS' };
  var RESULT_LABEL = { pendente: '⏳ pendente', resolveu: '✅ resolveu',
    'sem-mudanca': '➖ sem mudança', piorou: '⚠️ piorou', parcial: '◐ parcial' };

  function sanitizeHistory(raw) {
    var list = raw;
    if (typeof raw === 'string') { try { list = JSON.parse(raw); } catch (e) { list = []; } }
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (h, i) {
      if (!h || !str(h.part)) return;
      out.push({
        id: str(h.id, 40) || ('h' + (i + 1)),
        part: str(h.part, 40).toUpperCase(),
        action: ACTIONS.indexOf(h.action) >= 0 ? h.action : 'trocado',
        source: SOURCES.indexOf(h.source) >= 0 ? h.source : 'estoque',
        donor: str(h.donor, 80),
        cost: clamp(num(h.cost, 0), 0, 999999),
        result: RESULTS.indexOf(h.result) >= 0 ? h.result : 'pendente',
        date: str(h.date, 30),
        note: str(h.note, 300)
      });
    });
    return out.slice(0, 1000);
  }
  function addHistory(history, entry, today) {
    var list = sanitizeHistory(history);
    var clean = sanitizeHistory([entry])[0];
    if (!clean) return { history: list, entry: null };
    clean.id = nextId(list, 'h');
    if (!clean.date) clean.date = str(today, 30);
    list.unshift(clean);
    return { history: list, entry: clean };
  }
  function updateHistory(history, id, patch) {
    return sanitizeHistory(history).map(function (h) {
      if (h.id !== id || !patch) return h;
      if (patch.result && RESULTS.indexOf(patch.result) >= 0) h.result = patch.result;
      if (patch.note != null) h.note = str(patch.note, 300);
      if (patch.cost != null) h.cost = clamp(num(patch.cost, h.cost), 0, 999999);
      return h;
    });
  }
  function removeHistory(history, id) {
    return sanitizeHistory(history).filter(function (h) { return h.id !== id; });
  }
  function historySummary(history) {
    var list = sanitizeHistory(history);
    var out = { total: list.length, cost: 0, swapped: {}, pending: 0,
                solved: 0, noChange: 0, worse: 0 };
    list.forEach(function (h) {
      out.cost += h.cost;
      if (h.action === 'trocado' || h.action === 'reballing') out.swapped[h.part] = h.result;
      if (h.result === 'pendente') out.pending++;
      if (h.result === 'resolveu') out.solved++;
      if (h.result === 'sem-mudanca') out.noChange++;
      if (h.result === 'piorou') out.worse++;
    });
    out.swappedCount = Object.keys(out.swapped).length;
    return out;
  }
  /* Peças com marca na placa: última ação de troca por referência. */
  function swappedParts(history) {
    var seen = {}, out = [];
    sanitizeHistory(history).forEach(function (h) {
      if (seen[h.part]) return;
      if (h.action === 'trocado' || h.action === 'reballing' || h.action === 'firmware') {
        seen[h.part] = true;
        out.push({ part: h.part, result: h.result, action: h.action });
      }
    });
    return out;
  }

  /* ---------- compra inteligente ---------- */
  /* swapList: [{name/label, value, pkg}] da lista de troca; cruza com
   * estoque (valor ou código igual, qtd > 0) e devolve o que falta. */
  function shoppingPlan(swapList, stock) {
    var items = sanitizeStock(stock).filter(function (s) { return s.qty > 0; });
    var have = [], buy = [];
    (Array.isArray(swapList) ? swapList : []).forEach(function (w) {
      var label = str(w.name || w.label || w.part, 60);
      var value = norm(w.value), pkg = norm(w.pkg || w.package || '');
      var found = null;
      items.forEach(function (s) {
        if (found) return;
        var valueHit = value && (norm(s.value) === value || norm(s.code) === value);
        var pkgOk = !pkg || !norm(s.pkg) || norm(s.pkg) === pkg;
        if (valueHit && pkgOk) found = s;
      });
      var row = { label: label, value: str(w.value, 60), pkg: str(w.pkg || w.package, 40),
                  stock: found };
      (found ? have : buy).push(row);
    });
    return { have: have, buy: buy };
  }

  /* ---------- relatórios ---------- */
  function report(boardName, stock, history, when) {
    var ss = stockSummary(stock), hs = historySummary(history);
    var lines = ['BoardViewer Plus — Oficina (estoque/doadoras + histórico)',
      'Placa: ' + (boardName || '(sem placa)') + ' · ' + (when || ''), '',
      'ESTOQUE: ' + ss.pieces + ' peça(s) (' + ss.units + ' un.) · ' +
        ss.donors + ' doadora(s)' + (ss.zero.length ? ' · ' + ss.zero.length + ' zerado(s)' : '')];
    sanitizeStock(stock).forEach(function (s) {
      lines.push('  [' + (s.kind === 'doadora' ? 'DOADORA' : 'peça') + '] ' +
        [s.code, s.value, s.pkg].filter(Boolean).join(' · ') +
        ' ×' + s.qty + (s.place ? ' @ ' + s.place : '') +
        (s.note ? ' — ' + s.note : ''));
    });
    lines.push('', 'HISTÓRICO DESTA PLACA: ' + hs.total + ' registro(s) · ' +
      hs.swappedCount + ' peça(s) trocada(s) · custo ' + money(hs.cost) +
      ' · ' + hs.pending + ' pendente(s)');
    sanitizeHistory(history).forEach(function (h) {
      lines.push('  ' + (h.date || '') + ' ' + h.part + ' — ' +
        ACTION_LABEL[h.action] + ' (' + h.source +
        (h.donor ? ': ' + h.donor : '') + ')' +
        (h.cost ? ' ' + money(h.cost) : '') + ' · ' + RESULT_LABEL[h.result] +
        (h.note ? ' — ' + h.note : ''));
    });
    lines.push('', 'Conferir pacote, pinagem e tensão antes de transplantar peça de doadora.');
    return lines.join('\n');
  }
  function stockCsv(stock) {
    function cell(v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }
    var rows = [['tipo', 'codigo', 'valor', 'pacote', 'qtd', 'onde', 'nota'].join(';')];
    sanitizeStock(stock).forEach(function (s) {
      rows.push([s.kind, s.code, s.value, s.pkg, s.qty, s.place, s.note].map(cell).join(';'));
    });
    return rows.join('\n');
  }

  return {
    KINDS: KINDS, ACTIONS: ACTIONS, SOURCES: SOURCES, RESULTS: RESULTS,
    ACTION_LABEL: ACTION_LABEL, RESULT_LABEL: RESULT_LABEL,
    norm: norm, money: money,
    sanitizeStock: sanitizeStock, addStock: addStock, adjustQty: adjustQty,
    removeStock: removeStock, searchStock: searchStock,
    stockSummary: stockSummary, matchForPart: matchForPart,
    parseStockText: parseStockText,
    sanitizeHistory: sanitizeHistory, addHistory: addHistory,
    updateHistory: updateHistory, removeHistory: removeHistory,
    historySummary: historySummary, swappedParts: swappedParts,
    shoppingPlan: shoppingPlan, report: report, stockCsv: stockCsv
  };
});
