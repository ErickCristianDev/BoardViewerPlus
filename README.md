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
- **Modo escuro** bonito, responsivo (funciona no celular)
- Atalhos de teclado no estilo do OpenBoardView

## 📂 Formatos suportados

Formatos **texto** mais comuns de boardview:

| Formato | Extensões | Como é reconhecido |
|---|---|---|
| BRD2 | `.brd` | blocos `BRDOUT:` / `NETS:` / `PARTS:` / `PINS:` / `NAILS:` |
| BVR1 | `.bvr` | `BVRAW_FORMAT_1` com `<<Layout>>`, `<<Pin>>`, `<<Nail>>` |
| BVR3 | `.bvr` | `BVRAW_FORMAT_3` com `PART_NAME`, `PIN_NET`, `OUTLINE_POINTS`/`OUTLINE_SEGMENTED` |
| BDV / ASC | `.bv`, `.bdv` | `<<format.asc>>` + `<<pins.asc>>` (inclui a decodificação do BDV) |

> Formatos binários/criptografados (ex.: `.brd` binário tipo Allegro, `.fz`,
> `.xzz`, GenCAD, CAD) ainda **não** são suportados nesta versão web — para
> esses, use o [OpenBoardView](https://github.com/OpenBoardView/OpenBoardView)
> original. Contribuições são bem-vindas!

Exemplos para testar estão na pasta [`examples/`](examples/):
`exemplo.brd` (BRD2) e `exemplo.bvr` (BVR3).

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

Eles cobrem BRD2, BVR1, BVR3, BDV/ASC em texto puro e BDV codificado,
usando os arquivos de `examples/` e amostras geradas no próprio teste.

## 🗂️ Estrutura

```
BoardViewerPlus/
├── index.html          # página principal
├── css/style.css       # tema escuro
├── js/parser.js        # parser dos formatos (também roda no Node)
├── js/app.js           # interface, canvas, busca, demo
├── examples/           # arquivos de exemplo .brd e .bvr
└── test/parser.test.js # testes do parser
```

## 🙏 Créditos

- [OpenBoardView](https://github.com/OpenBoardView/OpenBoardView) — projeto
  original de Chloridite e contribuidores, licença MIT. Foi a referência de
  funcionalidades e de como os formatos texto são estruturados.
- BoardViewer Plus — versão web por **Erick Cristian**
  ([@ErickCristianDev](https://github.com/ErickCristianDev)).

## 📄 Licença

[MIT](LICENSE) — mantido o copyright original do OpenBoardView.
