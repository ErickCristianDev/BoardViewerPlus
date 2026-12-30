# BoardViewer Plus 🧩

Visualizador de placas (**boardview**) moderno que roda direto no navegador —
sem instalar nada, sem build, só HTML/CSS/JavaScript puro.

Feito para quem conserta placa (notebook, celular, etc.) e quer abrir o arquivo
de boardview, achar um componente ou seguir uma rede (net) em segundos,
no estilo do BoardViewer clássico, mas com interface nova e escura.

> Inspirado no [OpenBoardView](https://github.com/OpenBoardView/OpenBoardView)
> (licença MIT). O código web deste projeto é original; os créditos e a licença
> do projeto original estão mantidos no arquivo [LICENSE](LICENSE).

## ✨ Recursos

- **Abrir arquivo** pelo botão ou **arrastando e soltando** na página
- **Placa de demonstração embutida** — abre já carregada, dá pra testar sem arquivo
- Desenho em **canvas**: contorno da placa, componentes com rótulo, pinos e test points (nails)
- **Zoom** com a roda do mouse (centrado no cursor), botões +/− e teclas
- **Pan** arrastando, ou com `W A S D` / setas
- **Virar a placa** (topo ⇄ baixo) com espelhamento correto, tecla `Espaço`
- **Rotacionar** 90° (`R`) e **enquadrar** (`X`)
- **Busca** (`/`) de componente **e** de rede, com sugestões enquanto digita
- **Destaque de rede**: ao selecionar uma rede ou um pino, todos os pinos da
  mesma rede acendem com halo e rótulo `Componente.pino`
- **Lista clicável** de componentes e de redes, com filtro
- **Painel de detalhes**: componente, pinos, rede de cada pino (clicável)
- Mostrar/ocultar rótulos, pinos e componentes do outro lado
- **Pinos coloridos por função**: verde = GND, vermelho = alimentação
  (VCC/VDD/PP…/+5V…), no estilo do BoardViewer
- **Valor do componente** (10k, 10uF…) e **diâmetro do pad** quando o
  formato traz essa informação
- **Medir distância** entre dois pinos (botão 📏 ou tecla `M`)
- **Exportar CSV** da lista de componentes e da lista de redes
- **Modo escuro** bonito, responsivo (funciona no celular)
- Atalhos de teclado no estilo do OpenBoardView

## 📂 Formatos suportados

Auditamos todos os formatos que o OpenBoardView lê
(`src/openboardview/FileFormats/` + ordem de detecção em `BoardView.cpp`)
e implementamos no navegador todos os viáveis sem chave:

| Formato | Extensões | Reconhecimento | Status |
|---|---|---|---|
| BRD clássico | `.brd` | `str_length:`/`var_data:`/`Format:`/`Parts:`/`Pins:`/`Nails:` (incl. variante codificada e rede herdada do nail, tipo Lenovo) | ✅ testado |
| BRD2 | `.brd` | blocos `BRDOUT:` / `NETS:` / `PARTS:` / `PINS:` / `NAILS:` | ✅ testado |
| BVR1 | `.bvr` | `BVRAW_FORMAT_1` com `<<Layout>>`, `<<Pin>>`, `<<Nail>>` | ✅ testado |
| BVR3 | `.bvr` | `BVRAW_FORMAT_3` com `PART_NAME`, `PIN_NET`, `OUTLINE_POINTS`/`OUTLINE_SEGMENTED` | ✅ testado |
| BDV / ASC | `.bv`, `.bdv` | `<<format.asc>>` + `<<pins.asc>>` (inclui a decodificação do BDV) | ✅ testado |
| GenCAD | `.cad`, `.gencad` | `$HEADER`/`$BOARD`/`$SHAPES`/`$COMPONENTS`/`$SIGNALS`, com unidades, rotação, flip e valor | ✅ testado |
| CAD | `.cad` | `###Panel Added` com `COMP`/`C_PIN`/`NET`/`N_VIA` | ✅ testado |
| AD (Protel/Altium ASCII) | `.pcb`, `.ad` | `\|KIND=Protel_Advanced_PCB` com `RECORD=Net/Component/Pad/Track` | ✅ testado |
| CST binário | `.cst` | seções binárias de peças/redes/`CPad` | ✅ testado |
| FZ / CAE | `.fz`, `.cae` | criptografado **RC6**, exige a chave de 44 palavras do fabricante | ❌ sem a chave não abre (nem no OpenBoardView sem configurar a chave) |
| XZZPCB | `.xzz`, `.pcb` | criptografado **DES**, exige a chave XZZ | ❌ sem a chave não abre |
| Allegro binário | `.brd` | binário proprietário Cadence | ❌ nem o OpenBoardView suporta — use o Allegro FREE Physical Viewer ou exporte p/ GenCAD |
| ASC solto | `.asc`, `.bom` | conjunto de arquivos (`format.asc`+`pins.asc`+`nails.asc`) na mesma pasta | ⚠️ abra a versão combinada `.bv` (BDV), que já suportamos |

Nos formatos criptografados o visualizador mostra um erro explicando o
motivo, em vez de fingir que abriu. Se você tiver a chave FZ/XZZ da sua
placa, abra uma issue — dá para implementar a descriptografia no navegador
numa próxima rodada.

Exemplos para testar estão na pasta [`examples/`](examples/):
`exemplo.brd` (BRD2), `exemplo.bvr` (BVR3) e `exemplo.cad` (GenCAD).

## ▶️ Como usar

**Opção 1 — direto do arquivo:** baixe/clone o repositório e abra o
`index.html` no navegador. Pronto.

**Opção 2 — servidor local:**

```bash
git clone https://github.com/ErickCristianDev/BoardViewerPlus.git
cd BoardViewerPlus
python3 -m http.server 8000
# abra http://localhost:8000
```

**Opção 3 — GitHub Pages:** ative em *Settings → Pages → Deploy from a branch*
(branch `main`, pasta raiz) e acesse a URL gerada.

## 🧪 Testes

O parser tem testes automatizados (Node, sem dependências):

```bash
node test/parser.test.js
```

Eles cobrem BRD2, BVR1, BVR3, BDV/ASC (texto e codificado), BRD clássico
(texto e codificado), CAD, GenCAD, AD Protel/Altium ASCII, CST binário e
os erros honestos de FZ/CAE/XZZ/Allegro, usando os arquivos de
`examples/` e amostras sintéticas geradas no próprio teste.

## 🗂️ Estrutura

```
BoardViewerPlus/
├── index.html          # página principal
├── css/style.css       # tema escuro
├── js/parser.js        # parser dos formatos (também roda no Node)
├── js/app.js           # interface, canvas, busca, demo
├── examples/           # arquivos de exemplo .brd, .bvr e .cad
└── test/parser.test.js # testes do parser
```

## 📝 Changelog

### v2
- Novos formatos: **BRD clássico** (incl. codificado), **GenCAD**, **CAD**,
  **AD Protel/Altium ASCII** e **CST binário** — todos com testes
- Erros honestos para `.fz`/`.cae` (RC6+chave), XZZPCB (DES+chave) e
  Allegro binário, explicando por que não abrem
- Pinos GND verdes e de alimentação vermelhos; valor do componente e
  diâmetro do pad nos detalhes; raio real do pad no desenho
- Modo **medir distância** entre dois pinos (tecla `M`)
- **Exportar CSV** de componentes e de redes

### v1
- Primeira versão: BRD2, BVR1, BVR3, BDV/ASC, busca, destaque de rede,
  virar/rotacionar/enquadrar, placa demo

## 🙏 Créditos

- [OpenBoardView](https://github.com/OpenBoardView/OpenBoardView) — projeto
  original de Chloridite e contribuidores, licença MIT. Foi a referência de
  funcionalidades e de como os formatos texto são estruturados.
- BoardViewer Plus — versão web por **Erick Cristian**
  ([@ErickCristianDev](https://github.com/ErickCristianDev)).

## 📄 Licença

[MIT](LICENSE) — mantido o copyright original do OpenBoardView.
