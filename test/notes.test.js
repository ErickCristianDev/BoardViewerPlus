'use strict';
const assert = require('assert');
const N = require('../js/notes.js');

const boardA = { format: 'BRD2', parts: [{ name: 'U1' }, { name: 'PU1' }], pins: [{}, {}, {}] };
const boardB = { format: 'BRD2', parts: [{ name: 'U1' }, { name: 'Q9' }], pins: [{}, {}, {}] };

// chave por placa: estável p/ a mesma placa, diferente p/ outra com mesmo nome
assert.strictEqual(N.boardKey('placa.brd', boardA), N.boardKey('placa.brd', boardA));
assert.notStrictEqual(N.boardKey('placa.brd', boardA), N.boardKey('placa.brd', boardB));
assert.ok(N.boardKey('placa.brd', boardA).startsWith('boardviewerplus.notes.placa-brd-'));
console.log('chave por placa ok');

// criar / editar / apagar (texto vazio apaga)
const notes = {};
assert.ok(N.upsert(notes, 'part', 'PU1', '  sem 5V na saída  ', 1000));
assert.strictEqual(N.get(notes, 'part', 'PU1').text, 'sem 5V na saída');
N.upsert(notes, 'pin', 'PU1.4', 'curto p/ GND', 2000);
N.upsert(notes, 'net', '+5V', '0V medido', 3000);
N.upsert(notes, 'part', 'PU1', 'trocado, voltou os 5V', 4000);
assert.strictEqual(N.list(notes).length, 3);
assert.strictEqual(N.upsert(notes, 'net', '+5V', '   '), null);
assert.strictEqual(N.get(notes, 'net', '+5V'), null);
assert.strictEqual(N.remove(notes, 'pin', 'PU1.4'), true);
assert.strictEqual(N.remove(notes, 'pin', 'PU1.4'), false);
assert.strictEqual(N.upsert(notes, 'bogus', 'X', 'oi'), null);
console.log('criar/editar/apagar ok');

// ordem da lista: componente, pino, rede; nomes com número natural
N.upsert(notes, 'net', 'GND', 'ok');
N.upsert(notes, 'part', 'U10', 'esquenta');
N.upsert(notes, 'part', 'U2', 'suspeito');
assert.deepStrictEqual(N.list(notes).map(n => n.label), ['PU1', 'U2', 'U10', 'GND']);
console.log('ordem da lista ok');

// busca por nome e por texto
assert.strictEqual(N.matches(N.get(notes, 'part', 'U10'), 'ESQUENTA'), true);
assert.strictEqual(N.matches(N.get(notes, 'part', 'U10'), 'u1'), true);
assert.strictEqual(N.matches(N.get(notes, 'part', 'U10'), 'curto'), false);
assert.strictEqual(N.matches(N.get(notes, 'part', 'U10'), ''), true);
console.log('busca ok');

// serializar/ler de volta; lixo não derruba
const back = N.parse(N.serialize(notes));
assert.deepStrictEqual(N.list(back).map(n => n.label), ['PU1', 'U2', 'U10', 'GND']);
assert.deepStrictEqual(N.parse('{quebrado'), {});
assert.deepStrictEqual(N.parse(null), {});
assert.deepStrictEqual(N.parse('{"x":{"kind":"bogus","label":"A","text":"oi"}}'), {});
console.log('serialize/parse ok');

// exportação em texto
const txt = N.exportText('placa.brd', notes, '30/12/2026');
assert.ok(txt.includes('Anotações de reparo — placa.brd'));
assert.ok(txt.includes('[componente] PU1'));
assert.ok(txt.includes('  trocado, voltou os 5V'));
assert.ok(txt.includes('[rede] GND'));
console.log('exportação ok');

console.log('Todos os testes de notas (v12) passaram ✔');

// v25.34: mesmos designadores, valores diferentes = outra placa;
// chave legada continua calculável p/ migração sem perder notas
const revA = { format: 'BRD2', parts: [{ name: 'PR1', value: '10k' }], pins: [{}, {}] };
const revB = { format: 'BRD2', parts: [{ name: 'PR1', value: '1k' }], pins: [{}, {}] };
assert.notStrictEqual(N.boardKey('placa.brd', revA), N.boardKey('placa.brd', revB));
assert.strictEqual(N.legacyBoardKey('placa.brd', revA),
                   N.legacyBoardKey('placa.brd', revB));
console.log('regressão v25.34 notes ok');
