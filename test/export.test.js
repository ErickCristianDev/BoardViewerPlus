/* Testes da exportação de bancada (v21) — node test/export.test.js */
'use strict';
const assert = require('assert');
const X = require('../js/export.js');

const board = {
  format: 'BRD2',
  parts: [
    { name: 'U1', side: 'top', type: 'SMD', value: '' },
    { name: 'R1', side: 'top', type: 'SMD', value: '4.7k' },
    { name: 'R2', side: 'top', type: 'SMD', value: '4.7k' },
    { name: 'C1', side: 'bottom', type: 'SMD', value: '10uF;cerâmico' }
  ],
  pins: [
    { x: 100, y: 200, net: '+3V3', side: 'top', name: '1', part: 0 },
    { x: 300, y: 200, net: 'GND', side: 'top', name: '2', part: 0 },
    { x: 500, y: 200, net: '+3V3', side: 'top', name: '1', part: 1 },
    { x: 700, y: 200, net: 'SDA', side: 'top', name: '2', part: 1 },
    { x: 500, y: 400, net: '+3V3', side: 'top', name: '1', part: 2 },
    { x: 700, y: 400, net: 'SCL', side: 'top', name: '2', part: 2 },
    { x: 900, y: 600, net: '+5V', side: 'bottom', name: '1', part: 3 },
    { x: 1100, y: 600, net: 'GND', side: 'bottom', name: '2', part: 3 },
    { x: 1300, y: 600, net: 'GND', side: 'top', name: '', part: -1 }
  ],
  nails: [{ x: 1300, y: 600, net: 'GND', side: 'top' }]
};
const nets = [
  { name: '+3V3', pins: [0, 2, 4] },
  { name: 'GND', pins: [1, 7, 8] },
  { name: 'SDA', pins: [3] }
];

/* CSV genérico: aspas quando tem ; " ou quebra */
assert.strictEqual(X.csv([['a', 'b;c'], ['d"e', 'f']]),
  'a;"b;c"\r\n"d""e";f\r\n');

/* componentes */
const parts = X.partsCsv(board);
assert.ok(parts.startsWith('componente;valor;lado;tipo;pinos;redes\r\n'));
assert.ok(parts.includes('U1;;topo;SMD;2;+3V3, GND'));
assert.ok(parts.includes('C1;"10uF;cerâmico";baixo;SMD;2;+5V, GND'));

/* redes com tipo GND/alimentação */
const netsOut = X.netsCsv(board, nets);
assert.ok(netsOut.includes('+3V3;alimentação;3;R1.1, R2.1, U1.1'));
assert.ok(netsOut.includes('GND;GND;3;C1.2, U1.2'));
assert.ok(netsOut.includes('SDA;;1;R1.2'));

/* pinos: um por linha, test point incluso */
const pins = X.pinsCsv(board);
assert.strictEqual(pins.trim().split('\r\n').length, 10);
assert.ok(pins.includes('U1;1;+3V3;topo;100;200'));
assert.ok(pins.includes('(test point);;GND;topo;1300;600'));

/* BOM agrupada por valor+tipo+lado */
const bom = X.bomCsv(board);
assert.ok(bom.includes('4.7k;SMD;topo;2;R1, R2'));
assert.ok(bom.includes('(sem valor);SMD;topo;1;U1'));

/* nome de arquivo seguro */
assert.strictEqual(X.fileBase('ASUS H81M-E (rev 1.01).fz'), 'ASUS-H81M-E-rev-1.01');
assert.strictEqual(X.fileBase(''), 'placa');

/* relatório texto + HTML (com escape) */
const data = {
  fileName: 'placa<teste>.brd', format: 'BRD2', when: '30/12/2026 17:00',
  side: 'bottom', rotation: 90,
  counts: { parts: 4, pins: 9, nets: 3, nails: 1 },
  selection: ['Componente U1 (topo) — 2 pinos'],
  rails: [
    { name: '+3V3', group: '3,3 V', expected: '3,3 V', pins: 3, status: 'ok', measured: '3,31 V' },
    { name: '+5V', group: '5 V', expected: '5 V', pins: 1, status: 'sem', measured: '' },
    { name: 'GND', group: 'Terra (GND)', expected: '0 V', pins: 3, status: '', measured: '' }
  ],
  notes: [{ kind: 'part', kindLabel: 'componente', label: 'U1', text: 'Esquenta <muito>\ntrocar' }]
};
const txt = X.reportText(data);
assert.ok(txt.includes('RELATÓRIO DE REPARO'));
assert.ok(txt.includes('lado baixo, rotação 90°'));
assert.ok(txt.includes('[OK] +3V3'));
assert.ok(txt.includes('[SEM TENSÃO] +5V'));
assert.ok(txt.includes('[não medido] GND'));
assert.ok(txt.includes('Medidos: 2 de 3 rails'));
assert.ok(txt.includes('[componente] U1'));
const html = X.reportHtml(data, 'data:image/png;base64,AAAA');
assert.ok(html.includes('placa&lt;teste&gt;.brd'));
assert.ok(html.includes('Esquenta &lt;muito&gt;<br>trocar'));
assert.ok(html.includes('<img alt="Imagem da placa" src="data:image/png;base64,AAAA">'));
assert.ok(html.includes('class="bad">SEM TENSÃO'));

/* PDF: estrutura, xref apontando certo, imagem embutida */
const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
const pdf = X.buildPdf({
  lines: X.reportLines(data).concat(['x'.repeat(200)]),
  jpegBytes: fakeJpeg, imageWidth: 1600, imageHeight: 900
});
const pdfText = Buffer.from(pdf).toString('latin1');
assert.ok(pdfText.startsWith('%PDF-1.4\n'));
assert.ok(pdfText.includes('/Subtype /Image'));
assert.ok(pdfText.includes('/Filter /DCTDecode'));
assert.ok(pdfText.includes('/Count 2')); // imagem + 1 página de texto
assert.ok(pdfText.trimEnd().endsWith('%%EOF'));
const startxref = +pdfText.match(/startxref\n(\d+)/)[1];
assert.strictEqual(pdfText.slice(startxref, startxref + 4), 'xref');
/* cada offset do xref aponta p/ "N 0 obj" */
const xrefLines = pdfText.slice(startxref).split('\n');
const count = +xrefLines[1].split(' ')[1];
for (let id = 1; id < count; id++) {
  const off = +xrefLines[2 + id].slice(0, 10);
  assert.strictEqual(pdfText.slice(off, off + String(id).length + 6),
    id + ' 0 obj', 'offset do objeto ' + id);
}
/* sem imagem: só texto, paginação */
const many = X.buildPdf({ lines: Array.from({ length: 120 }, (_, i) => 'linha ' + i) });
const manyText = Buffer.from(many).toString('latin1');
assert.ok(manyText.includes('/Count 3'));
assert.ok(!manyText.includes('/Subtype /Image'));

console.log('export.test.js: todos os testes passaram ✔');

// v25.33 regressão: CSV anti-fórmula e BOM com '|' no valor
{
  const evil = { parts: [{ name: '=2+5', value: '10k|SMD', type: 'SMD', side: 'top' }],
    pins: [{ x: -5, y: 3, net: '@SUM(1+1)', side: 'top', name: '1', part: 0 }], nails: [] };
  assert.ok(X.partsCsv(evil).includes("'=2+5"));
  assert.ok(X.pinsCsv(evil).includes("'@SUM(1+1)"));
  assert.ok(X.pinsCsv(evil).includes(';-5;3')); // número negativo continua número
  assert.ok(X.bomCsv(evil).includes('10k|SMD;SMD;topo;1;'));
  console.log('regressão v25.33 export ok');
}
