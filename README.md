# BoardViewer Plus 🧩

<p align="center"><img src="assets/logo.svg" alt="Logo BoardViewer Plus — Bv com trilhas de circuito" width="180"></p>

Visualizador de placas (**boardview**) moderno que roda direto no navegador —
sem instalar nada, sem build, só HTML/CSS/JavaScript puro.

Feito para quem conserta placa (notebook, celular, etc.) e quer abrir o arquivo
de boardview, achar um componente ou seguir uma rede (net) em segundos,
no estilo do BoardViewer clássico, mas com interface nova e escura.

> Inspirado no [OpenBoardView](https://github.com/OpenBoardView/OpenBoardView)
> (licença MIT). O código web deste projeto é original; os créditos e a licença
> do projeto original estão mantidos no arquivo [LICENSE](LICENSE).

## ✨ Recursos

- **🔋 Carga — adaptador, USB-C PD e bateria (v25.30)**: janela
  própria na barra (**Carga**, tecla `F2`) p/ o serviço **“não
  carrega”** inteiro — digite as medições na ordem do caminho de
  carga e o app interpreta cada uma: **tensão de entrada** (jack
  19/20 V, **contrato PD** 5/9/12/15/20 V — preso em 5 V = PD não
  negociou, USB 5 V caindo), **CC1/CC2** (anúncio da fonte pelo
  divisor Rp×Rd: ~0,42 V = 0,5 A, ~0,94 V = 1,5 A, ~1,69 V = 3 A;
  CC ~0 com o outro ativo é a orientação do cabo, os dois ativos é
  curto/controlador), **ACOK/ACPRN** (baixo com entrada = charger
  não reconheceu a fonte: ACDET, ID do pino central, MOSFETs),
  **bateria por célula** (1S–4S: descarga profunda, % em repouso,
  cheia/HV, sobrecarga) e **corrente de carga** (zero com bateria
  não cheia × charge complete, pré-carga, taper). Junto: o
  **caminho de carga nesta placa** (redes VBUS/CC/ACOK/ACDET/BATT/
  SMBus, CI charger e controlador PD pelo código, conectores e
  fusível da entrada — clique seleciona), **pinagem** do USB-C
  (24 pinos), jack DC e conector de bateria, **checklist por
  sintoma** (não carrega, carrega lento, desliga ao tirar da
  tomada, não segura, esquenta, LED piscando; salvo por placa) e
  **registro de medições** com **relatório TXT**. Funciona também
  sem placa aberta. Faixa típica de bancada, não especificação;
  bateria inchada não se carrega. Lógica pura em `js/charge.js`

- **🧪 Teste de peça + osciloscópio (v25.29)**: janela própria na
  barra (**Teste peça**, tecla `F3`) p/ as duas perguntas depois de
  achar a peça — **medi no multímetro, ela está boa?** e **esse sinal
  no osciloscópio é normal?** Interpreta a leitura como no visor
  (`0,456`, `OL`, `10k`, `100nF`) por tipo de peça — diodo comum/
  Schottky/LED/zener-TVS, MOSFET (diodo de corpo + gate), BJT,
  resistor × nominal, capacitor (capacitância × nominal e ESR),
  bobina e fusível — separando o que dá p/ concluir **na placa** do
  que só vale **fora/terminal levantado** (paralelo condena peça boa),
  com **guia de teste por peça** (onde pôr as pontas, o que esperar,
  armadilhas) e botão p/ usar a **peça selecionada** (tipo inferido
  do designador PQ/PD/PR/PC/PL/PF + nominal do valor do arquivo).
  No **osciloscópio**: forma/frequência/amplitude esperadas e
  interpretação da leitura de **LX/SW do buck** (duty calculado de
  Vout/Vin), cristal 32,768 kHz e de MHz, CLK da SPI, SCL/SDA do
  SMBus, **ripple do rail** (mVpp × tensão, saudável até ~1%),
  reset, PWM do ventilador e clock PCIe — com a dica de ponta/terra
  de cada um. Junto, **registro de testes por placa** (peça, leitura,
  veredito, nota; clique volta p/ a peça) com **relatório TXT**.
  Funciona também sem placa aberta. Leitura na placa é pista, não
  sentença. Lógica pura em `js/parttest.js`

- **🔌 Energização / fonte de bancada (v25.28)**: janela própria na
  barra (**Energização**, tecla `F4`) p/ a pergunta depois do
  caça-curto — **esse consumo é normal?** Escolha o **perfil**
  (notebook 19 V, USB-C 20 V, gamer, celular 5 V, genérica 12 V) e
  o **estado** (standby, apertou o power, POST, vídeo/boot,
  carregando bateria), digite a leitura (`35mA`, `0,85`) e o
  comportamento (estável, subindo, **ciclando**, pulso, **batendo
  no limite**) e o app interpreta — **zero, travado baixo, na
  faixa, alto, curto provável ou proteção atuando** — com o
  próximo passo de cada caso. Junto: **limite seguro p/ ajustar na
  fonte** por estado (com teto do fusível informado), **entrada
  desta placa** (redes DCIN/VIN/B+, fusível e shunt clicáveis),
  **checklist antes de energizar** e **registro da sessão** por
  placa (pico, estados cobertos, alertas) com **relatório TXT**.
  Funciona também sem placa aberta. Faixa de consumo é referência
  de bancada, não especificação do fabricante. Lógica pura em
  `js/powerup.js`

- **🔎 Identificador de CI + retrabalho SMD/BGA (v25.27)**: janela
  própria na barra (**CI / Retrab.**, tecla `F5`) p/ as duas perguntas
  da troca de CI — **que CI é esse pelo código do corpo** (`RT8223`,
  `BQ24780S`, `IT8586`, `AMS1117-3.3`, `AON6414`…: função — PWM
  primário, charger, EC/KBC, LDO, buck, MOSFET, codec, LAN, SuperIO,
  EEPROM 24C com capacidade — fabricante provável, alimentação típica
  e **o que medir** em cada função; flash SPI aponta p/ a janela BIOS)
  e **como trocar sem cozinhar a placa** (**perfil de retrabalho** por
  tipo de peça e liga — sem chumbo/com chumbo/baixa fusão: pré-aquecer,
  soak, pico, permanência e resfriamento — **esfera BGA pelo passo**,
  passo a passo e **checklist de troca salvo por placa**). Junto, a
  **varredura dos CIs reconhecidos nesta placa** (código no valor +
  pistas pelas redes ACDET/ACOK/KBC/LX…), clique p/ ver na placa.
  Funciona também sem placa aberta. Código de corpo é pista, não
  datasheet; perfil é ponto de partida p/ estação calibrada com
  termopar. Lógica pura em `js/chips.js`

- **💾 BIOS / firmware SPI (v25.26)**: janela própria na barra
  (**BIOS**, tecla `F6`) p/ o serviço de BIOS sem o erro caro —
  o app **acha o(s) chip(s) de firmware nesta placa** (código no
  valor + redes SPI CS/CLK/MOSI/MISO/WP/HOLD, com o motivo e a
  confiança de cada um, clique seleciona na placa), **decodifica
  o código impresso no corpo** (`W25Q64FV`, `GD25LQ32`,
  `MX25U6435F`…: fabricante, capacidade Mbit→MB, **3,3 V ×
  1,8 V** e papel provável BIOS principal × flash de EC),
  mostra a **pinagem SPI de 8 pinos** (SOIC-8/WSON-8) com o que
  medir em cada pino, **analisa o dump .bin/.rom localmente**
  (tamanho × capacidade do chip, apagado FF/zerado, descritor
  Intel, volumes UEFI `_FVH`, marcadores, entropia) e segura o
  **checklist antes de regravar** (backup, ID, tensão, tamanho,
  DMI/serial, ME, verify — salvo por placa), com **relatório
  TXT**. Funciona sem placa aberta. Tensão/papel são inferência:
  medir o VCC no pino 8 e conferir o datasheet. O app não grava
  chip nem baixa BIOS. Lógica pura em `js/firmware.js`

- **🗄️ Oficina: estoque, doadoras e histórico de trocas (v25.25)**:
  janela própria na barra (**Oficina**, tecla `F7`) p/ não comprar o que
  já tem na gaveta — cadastre **peças soltas e placas doadoras**
  (código, valor, pacote, quantidade e **onde está guardado**; repetido
  soma a quantidade, dá p/ **importar colando linhas**
  `código;valor;pacote;qtd;onde` e funciona sem placa aberta). Com uma
  peça selecionada, o app aponta **substituto no estoque/doadora**
  (valor/código/pacote/pinos, com o motivo do casamento) e cruza a
  **lista de troca × estoque** mostrando só o que **falta comprar**.
  Junto, o **histórico de trocas desta placa**: o que foi
  trocado/retirado/testado/reballing/firmware, origem
  (doadora/estoque/novo), custo e resultado (resolveu/sem
  mudança/piorou/pendente) — com **marca ✓/↻/! na peça na placa**,
  resumo de custo/pendentes, clique p/ ver na placa e **relatório
  TXT + estoque CSV**. Estoque vale p/ todas as placas (localStorage);
  histórico é por placa. Casamento é sugestão: conferir pacote,
  pinagem e tensão antes de transplantar. Lógica pura em
  `js/workshop.js`

- **🌡️ Foto térmica / foto da placa sobreposta (v25.24)**: janela
  própria na barra (**Térmica**, tecla `F8`) p/ o caça-curto com
  câmera térmica — abra a **foto térmica** (ou foto da placa) e ela
  entra **por cima do boardview**, alinhada ao contorno, com
  **opacidade, escala, deslocamento, giro de 90° e espelho** p/
  casar com a placa de verdade (segue zoom/rotação/flip da vista).
  Ligue **Marcar ponto quente** e clique onde esquentou: o ponto
  fica **salvo nesta placa** (com temperatura e nota) e o app lista
  as **peças e redes mais próximas** de cada ponto — clique p/
  selecionar na placa — com **relatório em TXT** p/ guardar junto
  do serviço. A foto vale só na sessão (não é gravada); os pontos
  e o alinhamento ficam. Lógica pura em `js/thermal.js`

- **🧰 Caixa de ferramentas da bancada (v25.23)**: janela própria
  na barra (**Ferramentas**, tecla `F9`) com as consultas rápidas
  de quem está com a placa na mão — **código impresso no corpo da
  peça** decodificado (resistor SMD 3/4 dígitos, notação R tipo
  `4R7`, **EIA-96** tipo `68C` = 49,9 kΩ, capacitor em pF,
  indutor em µH; no modo "não sei" mostra todas as leituras) e o
  **caminho inverso** (valor → código SMD/EIA-96, faixas de cor e
  valor comercial E6/E12/E24/E96 mais próximo); **código de
  cores** interativo de 4/5/6 faixas com a faixa aceitável;
  **guia de conectores** (USB-C, USB-A, HDMI, eDP, LVDS, jack DC,
  bateria, ventilador, SATA, M.2, SO-DIMM, teclado, LAN, áudio,
  SD, RTC, botão power) com pinagem típica, o que esperar em cada
  pino, o que medir e o sintoma clássico — **cruzado com as redes
  reais da placa aberta** (quais redes/conectores dela casam,
  clique seleciona na placa, exportação em TXT); e **busca por
  valor/pacote** nesta placa (`10u 25v`, `100k`, `0603`, `100nf`)
  p/ achar substituto na doadora, com filtro de tensão. Funciona
  também sem placa aberta. Lógica pura em `js/toolbox.js`

- **🔩 Variedade de componentes no Realista (v25.22)**: além de
  CI/resistor/capacitor, o desenho reconhece a peça de verdade —
  **MOSFET** (SO-8 com leads e pino 1, PowerPAK/DFN com pad de
  dreno metálico, DPAK/TO-220/SOT-223 com **aba metálica e furo**,
  letras **G/S/D** só quando o arquivo diz o papel do pino),
  **capacitor eletrolítico redondo** visto de cima (lata, topo
  metálico com válvula riscada, faixa do negativo e "+"),
  **tântalo** laranja com chanfro, **indutor toroidal** com
  enrolamento de cobre (e PL moldado quadrado), **shunt** de
  mili-ohm em lâmina metálica, transistor **SOT-23**, diodo/LED
  com faixa do cátodo e lente, cristal em lata, conector com abas
  de fixação, fusível, MOV em disco azul, chave e test point em
  anel. Inferido por prefixo + valor/pacote + pinos/forma, sem
  inventar dado elétrico; **Clássico intacto** e LOD mantido p/
  placa grande. A placa demo ganhou PQ1/PQ2/EC1/TC1/PL2/Q2/PR1/
  F1/MOV1/SW1/TP1 p/ ver tudo de uma vez

- **🧭 Caminho elétrico + calculadora de bancada (v25.20)**: janela
  própria na barra (**Caminho**, tecla `Z`) p/ as duas perguntas da
  bancada — **de onde vem esta tensão** e **estes pontos têm
  continuidade**. Informe rede (`+3V3`), componente (`PU1`) ou pino
  (`PU1.3`), ou use a seleção atual como ponto A/B: o app traça o
  **caminho elétrico mais provável** pelas pontes DC
  (fusível/indutor/ferrite/jumper 0 Ω/shunt = mesmo ponto) e
  resistores do arquivo, **desenha o caminho numerado na placa**,
  soma a **resistência em série** que o multímetro deve ler, mostra
  **caminhos alternativos** e o histórico por placa. Capacitor/
  cristal **bloqueia DC** (não conta como caminho) e diodo/MOSFET/CI
  é **barreira**: só atravessa se você ligar a opção, rotulado como
  não sendo continuidade. Junto, a **calculadora de bancada**:
  **injeção de tensão** em rail em curto (corrente, potência, risco
  e por onde começar, com botão p/ usar os volts do rail),
  **divisor de feedback FB** nos dois sentidos (Vout ou resistor
  p/ tensão alvo) e **série/paralelo** p/ montar substituto.
  Exportação do caminho em TXT. Lógica pura em `js/route.js`

- **🩺 Diagnóstico por sintoma + OS/laudo (v25.19)**: janela própria
  na barra (**Diagnóstico**, tecla `Q`) p/ o dia a dia da bancada —
  escolha o **sintoma** (não liga, curto na entrada, liga sem vídeo,
  desliga, não carrega, Wi-Fi/USB/áudio/SSD/teclado/tela/rede…) e o
  app monta um **roteiro de conferência na ordem certa**, casando
  cada passo com as **redes reais desta placa** (clique destaca),
  as **peças principais do setor** (clique seleciona/destaca o
  setor) e a **medição que você já registrou**. Marque **✓ OK /
  ✕ falha / – pular** com o valor lido e nota: barra de progresso,
  **próximo passo** e **primeira falha** apontados, respostas salvas
  por placa (trocar de sintoma não apaga o outro roteiro). Junto, a
  **ficha da ordem de serviço** (OS, cliente, aparelho, série,
  status, defeito relatado, orçamento e conclusão) e a saída pronta:
  **laudo em TXT**, **imprimir/salvar PDF** e **resumo curto p/
  mandar ao cliente** sem jargão — o laudo junta roteiro, medições,
  notas e lista de troca da placa. Roteiro inferido pelo nome das
  redes: guia de bancada, não substitui esquema nem medição.
  Lógica pura em `js/diagnosis.js`

- **🗺️ Setores da placa (v25.18)**: janela própria na barra
  (**Setores**, tecla `O`) que mostra **quais setores são
  responsáveis por quais funcionamentos** — entrada/carregador,
  primárias 3V/5V, CPU/VCORE, vídeo, memória, PCH, EC/SIO, BIOS,
  áudio, rede, sem fio, USB, HDMI/tela, bateria,
  ventilador/térmico, teclado/touchpad e armazenamento —
  **inferidos** das redes dos pinos, do valor/referência das
  peças e da posição (passivo colado num CI âncora tende a ser
  do setor dele). **Clicar num setor destaca as peças dele na
  placa** (cor do setor + enquadramento) e abre a ficha: o que
  o setor faz, **sintoma típico quando falha**, **onde medir
  primeiro**, peças principais, rails e sinais clicáveis,
  evidências e confiança da inferência, com cobertura da
  classificação e exportação em TXT. É guia p/ se localizar,
  não o esquema oficial. Lógica pura em `js/sectors.js`

- **📐 Esquema elétrico sincronizado (v25.17)**: igual aos
  programas pagos de reparo — abra o **PDF do esquema elétrico**
  (ou uma imagem dele) junto da placa e **alterne entre os dois
  ou divida a tela** lado a lado, com divisor arrastável
  (botão **Esquema** na barra, tecla `E` alterna
  placa/dividida/esquema, `Shift+E` abre o PDF; também dá p/
  soltar **boardview + PDF juntos** na janela). **Selecionar um
  componente ou rede no boardview procura a referência no
  esquema, destaca e centraliza** a ocorrência (‹ › navega entre
  as ocorrências em todas as páginas, com contador), e
  **clicar numa referência/rede no esquema seleciona de volta
  na placa**. Tem busca de texto no PDF, zoom/pan com a roda e
  arrastando, navegação de páginas e enquadrar. O PDF é
  desenhado pelo **pdf.js da Mozilla embutido local**
  (`js/vendor/pdfjs/`, Apache-2.0, sem CDN — só carrega quando
  um esquema é aberto). Limite honesto: esquema **escaneado**
  (PDF só com imagem, sem camada de texto) abre e dá zoom, mas
  não tem busca nem sincronização — o app avisa; imagem idem.
  Exemplo p/ testar: `examples/esquema-exemplo.pdf`. Lógica pura
  em `js/schematic.js`

- **🧩 Modelos compatíveis com a placa (v25.16)**: janela própria
  na barra (**Modelos**, tecla `J`) que lê o **nome do arquivo
  aberto** — marca, OEM e códigos da placa (`JT4C0/JT6C0` da
  LCFC, `LA-9981P` da Compal, `DA0...` da Quanta, `820-...` da
  Apple, `NM-...`, `11309-4M`…) — e mostra os **modelos que usam
  esta placa** e as **placas da mesma família** (candidatas a
  intercambiáveis), cada linha com **nível de confiança**
  (✔ confirmado / ◐ provável / ? inferido / ★ você confirmou) e
  **fonte do dado**: nome do arquivo, **biblioteca local** (outro
  arquivo seu com o mesmo código = mesma placa; código irmão =
  família, só candidata), **busca online pública** pelo código
  (Archive.org + GitHub, botão na janela) ou **seu cadastro**.
  Sem inventar compatibilidade: família não é garantia de troca
  (conferir revisão, conectores, alimentação e BIOS), dá p/
  **adicionar modelo manualmente**, **esconder um resultado
  errado** e tudo fica **salvo por placa** (pelo código, arquivo
  renomeado não perde), com exportação em TXT. Lógica pura em
  `js/compat.js`

- **🔎 Procura online de boardview refeita (v25.15)**: o que
  quebrava foi diagnosticado e corrigido — o **AcervoFS** agora usa
  a **busca própria do site** (`/busca?q=`) com **variantes do
  código da placa** (só o código, sem hífen, marca+código), em vez
  de só varrer a listagem da marca; o **Enginerys** busca pelas
  variantes e não filtra mais **.tvw/.zip** de boardview; o
  **Archive.org** busca por título/marca e filtra pelo nome do
  arquivo; o **GitHub** parou de gastar a cota pública com busca
  de código (exige login), usa **cache de 6h** e poucas árvores.
  Cada fonte tem **timeout próprio** e a tela mostra **o que cada
  fonte achou ou por que falhou** (cota do GitHub com horário de
  volta, 403 do AcervoFS, rede). Baixar **salva na biblioteca
  local e abre direto** (caixinha ligada por padrão), página de
  erro disfarçada de download vira aviso claro, e compactado
  (.zip/.rar/.7z) baixa p/ extrair. Só boardview, sem
  esquemático/PDF e sem contornar verificação/login/paywall

- **📚 Biblioteca local de boardviews (v25.14)**: como a busca nas
  fontes públicas nem sempre acha, o app ganhou uma **pasta própria
  de boardviews** (janela **Biblioteca** na barra, `Ctrl+Shift+L`):
  no desktop ela é uma pasta de verdade — padrão
  `Documentos/BoardViewerPlus/Boardviews`, ou a que você escolher
  (fica lembrada) — listada **recursiva** (organize em subpastas
  por marca), com **busca por marca/modelo/código** sem depender
  de hífen/acento, formato e tamanho de cada arquivo e **abrir
  com um clique**. **Arrastar arquivos p/ janela importa** (copia
  p/ pasta, sem sobrescrever: repetido ganha “(2)”), e na busca
  pública cada resultado ganhou **“Salvar na biblioteca”** p/
  baixar direto p/ pasta. Nenhum boardview de terceiro vem
  embutido no app — a pasta é sua, o app só organiza. No
  navegador a biblioteca vale p/ sessão (arrastar, buscar, abrir).
  Junto, o **Navegador desafogou**: ficaram só busca +
  **Componentes/Redes**; Alimentações/Bancada/Notas/Comparar/
  Auditoria são só as janelas da barra (contagens no título de
  cada janela). Lógica pura em `js/library.js`

- **🪟 Janelas de ferramentas (v25.13)**: as opções que ficavam
  escondidas nas abas do Navegador e só no Inspetor ganharam
  **janela própria com botão na barra de ferramentas** (ícone +
  dica): **⚡ Alimentações**, **🔧 Bancada** (Modo Sonda, sequência
  de partida, caça-curto, medições), **◆ Notas**, **⇄ Comparar**,
  **✓ Auditoria** e **▦ Inspetor** (ficha técnica, volts esperados
  e Pin | Netname). São **janelas flutuantes**: arrasta pelo
  título, **redimensiona pelo canto**, fecha no × ou no botão da
  barra, várias abertas ao mesmo tempo — cada uma com **sua lista
  e seu filtro**, atualizando juntas sem uma apagar a outra (e sem
  apagar o que você está digitando numa medição). **Posição,
  tamanho e quais estavam abertas ficam salvos** entre sessões;
  duplo clique no título ou **Exibir → Restaurar janelas** volta
  ao padrão; **`Esc`** fecha a janela da frente. O Navegador
  (componentes/redes) continua no painel esquerdo, com botão
  próprio na barra (na v25.14 as antigas abas saíram de vez:
  só Componentes/Redes) e os atalhos (`B`, `V`, `U`, `3`–`7`, `I`…) abrem a
  janela correspondente. **Procurar boardview**, **Exportar** e
  **Configurações** já eram janelas com botão na barra e
  continuam assim. Em tela pequena a janela **cabe na tela** sem
  perder o tamanho salvo. Lógica pura em `js/windows.js`

- **🧩 Formato .tvw (Tebo-ICT View) (v25.12)**: abre o boardview
  binário multicamada das placas **Lenovo/LCFC** (e Gigabyte) que
  faltava — componentes com **valor, pacote, rotação e lado**,
  pinos ligados à **rede** pelo pad da camada (TOP/BOTTOM),
  **contorno real** encadeado da camada OUTLINE e medição em mm.
  Detecção por extensão **e por conteúdo** (cabeçalho
  “Tebo-ictview”), sem chave nem descompressão: é binário
  estruturado com strings do cabeçalho ofuscadas. Conferido no
  arquivo real do ThinkPad T14 Gen 3 (LCFC JT4C0): **20 camadas,
  4.463 componentes, 13.156 pinos, 2.787 redes** na tabela

- **🎯 Modo Sonda (v25.11)**: a Bancada abre com uma **fila guiada
  de medição** — monte pelos **pinos do componente** (na ordem certa
  de conferir: GND → entrada → EN → gate/SW → saída → FB → PGOOD),
  pelos **rails principais** ou pelos **melhores pontos de uma
  rede**, e meça um por um marcando **✓ OK / ✕ falha / – pular** com
  o valor lido (que também entra no registro de medições e avança o
  plano de partida), barra de progresso, **primeira falha** apontada
  no fim e roteiro exportável/copiável em **TXT**; a fila fica salva
  por placa. Junto: **papel de cada pino** sem datasheet (entrada,
  VCC, EN, UGATE/LGATE, PHASE, BOOT, FB, sense, PGOOD, reset, clock,
  dados, NC…) com **como medir** (volts, diodo, continuidade,
  osciloscópio) e o esperado — no Inspetor, com resumo da peça e
  aviso do que **falta no arquivo** num regulador (sem GND/EN/FB) —
  e o **melhor ponto p/ encostar a ponta** de cada rede (test point
  primeiro, depois pad de capacitor/resistor, conector e só então
  pino de CI, preferindo o lado visível). Atalho **`Y`**. Papéis
  inferidos pelo nome da rede (`js/probe.js`): guia de bancada, não
  é o esquema/datasheet

- **⬆️ Atualização automática / launcher (v25.10)**: ao abrir, o
  app procura a **Release mais recente no GitHub** e, se houver
  versão nova, mostra um **banner discreto** aqui dentro (sem
  modal, sem travar a abertura; **offline fica quieto**). O botão
  **Baixar atualização** pega o **pacote certo p/ o seu sistema**:
  no **AppImage** o arquivo novo **substitui o atual** e o app
  oferece **reiniciar já atualizado**; no **Windows
  portable**, **.deb** e **.rpm** ele baixa e abre o
  instalador/arquivo com a orientação do próximo passo (o Windows
  não deixa trocar o .exe aberto e .deb/.rpm pedem admin — o app
  não finge o contrário). **Ajuda → Verificar atualizações…**
  checa na hora e **Configurações → Atualizações** desliga a
  checagem ao abrir. Lógica pura em `js/update.js`

- **⚡ Volts em cada peça (v25.09)**: cada componente ganha uma
  **etiqueta com os volts esperados** logo abaixo do corpo
  (`⚡ 19V · 5V · 3,3V · 0V`), inferidos pelas **redes dos pinos**
  (`+3V3`/`3VALW` = 3,3 V, `+5V`/`5VALW` = 5 V, `VIN_19V` = 19 V,
  `GND` = 0 V, `B+`/`PPBUS` = tensão do sistema, sinal de controle
  = nível lógico ≈3,3 V). A etiqueta **some afastado** p/ não
  poluir (a peça selecionada sempre mostra), liga/desliga em
  **Exibir → ⚡ Volts em cada peça** e nas **Configurações**, e vale
  p/ os dois estilos de peça e p/ os temas. No **Inspetor**, a
  tabela virou **Pin | Netname | Volts esperados** — pino a pino,
  com o resumo da peça no topo. Rede sem tensão no nome
  (`VCC_GFXCORE`, `VCORE`…) **não ganha número inventado**: mostra
  “conferir esquema/modelo”. Inferido pelo nome da rede
  (`js/volts.js`): guia de bancada, não é o esquema oficial

- **🎛️ Peças: Clássico × Realista (v25.08)**: os dois desenhos de
  componente, separados numa preferência própria — **Clássico** é o
  estilo anterior do BoardViewer (contorno fino, **pinos em círculo
  vazado com número**, **nome cinza grande** no corpo) e
  **Realista** é o atual (corpo proporcional, **terminais
  metálicos**, faixa do cátodo/polaridade). Seletor em
  **Exibir → Peças: Clássico / Realista** e em **Configurações →
  Desenho da placa → Estilo das peças**, aplica na hora sem
  recarregar, fica salvo no navegador e vale p/ o tema clássico
  **e** p/ os temas PCB (no clássico sobre tema colorido, os pinos
  também viram círculo vazado). Padrão: Realista, como já estava

- **🔗 Continuidade real + assinatura + placa boa (v25.07)**: três
  ferramentas novas na aba **Bancada** (`js/lab.js`). **Continuidade
  real** — jumper **0 Ω**, **fusível**, **ferrite bead**, **indutor**
  e **shunt** ligam redes com nomes diferentes, mas são o mesmo
  ponto em DC: o app mostra os **grupos de redes equivalentes**,
  a seção **🔗 mesmo ponto DC** no Inspetor ao clicar numa rede e,
  p/ um rail em curto, o **plano de isolamento** — levantar as
  pontes na ordem (fusível/jumper primeiro, indutor p/ separar
  conversor × carga) medindo os dois lados p/ GND. **🧬 Assinatura
  de pinagem** — ache o componente pelas redes dos pinos
  (`1=GND 2=+3V3 8p`, `GND +5V EN`, `!USB_DP`, `~3V`, `+5V*`) quando
  a serigrafia sumiu ou o CI foi raspado, e copie a assinatura do
  selecionado p/ procurar o mesmo encaixe em outra placa.
  **🩺 Placa boa de referência** — cole/importe os valores medidos
  numa placa boa (TXT de medições do app, CSV `rede;valor` ou
  `+3V3 = 3,3V`), salve por placa no navegador e compare com as
  medições desta: **divergência primeiro** (tensão ±10%, diodo
  ±0,08 V, resistência 0,5–2×, curto novo destacado), com exportação
  TXT/cópia da comparação. Inferência por nome/valor do arquivo:
  guia de bancada, quem confirma é o multímetro

- **🧭 Sequência de partida + sinais de controle (v25.06)**: a aba
  **Bancada** abre com o **plano de medição da placa na ordem de
  partida** — entrada → **ACIN/ACOK** → primárias always-on →
  botão/EC → **enables (SUSP#/SUSC#/EN)** → secundárias →
  **PGOOD/PWROK** → **reset (PLTRST#)** → **clock** → **BIOS/SPI** —
  cruzando rails e sinais com as **medições e o checklist já
  registrados**: barra de progresso, **“próximo a medir”** e, quando
  uma etapa falha, **“a sequência parou aqui”** com o que conferir,
  sem mandar medir depois do ponto morto. Cada passo mostra esperado,
  onde medir (test point/componente) e clique localiza na placa;
  plano exportável/copiável em **TXT**. Clicar num sinal (EN, PGOOD,
  PLTRST#, SMBus/I2C, PWM/gate, feedback, PROCHOT#…) mostra a
  **ficha do sinal** no Inspetor — função, nível ativo, esperado,
  **se faltar** e dica de medição (incl. UGATE referenciado ao
  PHASE, FB ≈0,6–0,8 V, CS# da BIOS) — com **sinais vizinhos** dos
  mesmos componentes p/ seguir a cadeia EN → PGOOD → reset. Medição
  registrada num sinal é avaliada pelo nível dele (reset preso,
  proteção ativa…), não como rail. Classificação inferida pelo nome
  da rede (`js/signals.js`): guia de bancada, não é o esquema

- **🧾 Ficha técnica + substitutos + lista de troca (v25.05)**: ao
  selecionar um componente, o Inspetor mostra a **ficha da peça** —
  valor **decodificado** (`4R7` = 4,7 Ω, `10uF/25V`, código SMD
  `103`/`104` como possibilidade, tolerância, tensão, dielétrico),
  **encapsulamento** do arquivo ou **estimado** pela geometria dos
  pinos (0402–2512, SOT-23, SOIC/QFN pelo passo — sempre rotulado
  “estimado, confirmar com paquímetro”), a **especificação p/
  comprar** pronta (`capacitor · 10 µF · ≥25 V · 0805`), **como
  testar no multímetro** por tipo de peça usando as redes reais
  (curto p/ GND, queda de diodo, diodo interno do MOSFET, VCC do
  CI…) e **♻️ substitutos nesta placa** — mesmo tipo, valor e
  pacote/pinos, ranqueados, com aviso quando a tensão/potência do
  doador é menor. **Shift+T** (ou o botão da ficha) marca a peça na
  **🛒 lista de troca/compra** da placa (salva no navegador, na aba
  Bancada), agrupada por valor/pacote e exportável em **TXT/CSV**
  ou copiável p/ mandar p/ loja/outro técnico

- **🧱 Componentes com cara de componente (v25.04)**: resistor e
  capacitor SMD não são mais um “quadrado longo” vazio — corpo
  proporcional no centro com **terminais/pads metálicos nas pontas**,
  nos pinos de verdade; capacitor cerâmico em tom cerâmico e
  **polarizado (EC/TC/PC ou valor dizendo tântalo/eletrolítico) com
  faixa e “+”**; **diodo/LED com faixa do cátodo**, indutor com
  voltas da bobina, **CI com corpo, leads e marca do pino 1**,
  transistor/MOSFET com leads, **conector com carcaça, cavidade e
  contatos**, cristal como lata metálica, fusível e chave com
  atuador. O estilo é inferido pelo prefixo da referência
  (R/C/D/L/U/PU/Q/PQ/J/CN/Y/X…) + nº de pinos, sem inventar dado
  elétrico, no estilo clássico e nos temas PCB. O **nome fica
  confinado ao centro livre do corpo**, entre os terminais — não
  nasce mais atrás dos pinos — e longe o desenho simplifica (LOD)
  p/ placa grande continuar leve
- **🧭 Navegação de bancada (v25.03)**: **voltar/avançar seleção**
  estilo navegador (botões ←/→ no Navegador ou `Alt+←`/`Alt+→`) —
  seguiu uma rede, clicou num componente, voltou p/ onde estava sem
  buscar de novo; **favoritos ★ por placa** (tecla `H` ou estrela no
  Navegador/Inspetor, salvos no navegador, faixa de atalhos acima da
  lista, clique p/ ir e × p/ remover); **📍 Perto daqui** no
  Inspetor — componentes fisicamente ao redor do pino/componente
  selecionado, ordenados pela distância real (raio 5/15/30 mm,
  opção de incluir o outro lado, clique localiza na placa), p/
  achar o capacitor/MOSFET vizinho sem caçar no desenho; e
  **⧉ Copiar pinout / Copiar rede** — tabela de pinos do componente
  ou lista de pinos da rede em texto pronto p/ colar no relatório
  do serviço ou mandar p/ outro técnico

- **🪟 Ajuste das janelas/painéis estilo navegador (v27)**: os
  painéis **Navegador** (esquerda) e **Inspetor** (direita) agora
  **redimensionam arrastando a borda** (a divisa acende no hover;
  **duplo clique** volta à largura padrão; setas `←`/`→` com a borda
  focada ajustam pelo teclado), **recolhem** pelo botão do cabeçalho
  e **reabrem pelo botãozinho colado na borda da janela**, e
  **tamanho + aberto/fechado ficam salvos entre sessões** (junto das
  Configurações, onde os sliders de largura continuam). **Exibir →
  Restaurar layout dos painéis** volta tudo ao padrão. Em **janela
  pequena** o Navegador vira **gaveta** sobre a placa (≤980px) e o
  Inspetor também (≤680px) — a placa nunca é esmagada (`Esc` fecha
  a gaveta) e, ao alargar de novo, os painéis voltam ao tamanho
  escolhido. No **app desktop**, a janela **lembra tamanho, posição
  e maximizada** entre sessões; se o monitor salvo sumiu, ela nasce
  centralizada no monitor atual em vez de fora da tela
- **🏷️ Nomes visíveis + todos os formatos no desktop/AppImage (v26)**:
  o nome do componente agora segue o **eixo comprido do corpo** —
  resistor/capacitor estreito e comprido mostra o nome girado ao
  longo dele (vertical quando o corpo é vertical), com fonte mínima
  legível, nome ao lado quando o corpo é fino demais e sumindo só
  quando afastado demais (a opção **Nomes dos componentes** continua
  mandando). No app desktop (Windows e **AppImage/Linux iguais**):
  **diálogo nativo** de abrir com todas as extensões suportadas +
  "Todos os arquivos", **abrir por argumento/duplo clique** com
  associação de arquivo e instância única, arrastar e soltar, e
  **detecção por conteúdo** p/ extensão maiúscula, desconhecida ou
  arquivo renomeado (inclusive CST farejado pela seção CPad)

- **⌨️ Atalhos do BoardViewer + rotação livre (v25)**: teclado no
  padrão BoardViewer/OpenBoardView — **`Ctrl+F`** (ou `/`) buscar
  componente/rede, `Ctrl+O` abrir, `Espaço`/`F` virar lado,
  `R`/`Shift+R` girar ±90°, `[`/`]` girar ±15° (`Shift` = ±1°),
  `X`/`Home`/`0` enquadrar, `WASD`/setas mover, `+`/`−` zoom,
  `Esc` limpar, `L` redes, `I` Inspetor, `1`–`7` abas, `?` ajuda
  com a lista completa. E a placa agora **gira para qualquer
  ângulo (0–360°)**: controle ⟳ sobre a placa (slider + campo em
  graus + botões 0/90/180/270 + **Resetar**), **Alt+arrastar** ou
  botão do meio do mouse (Shift encaixa de 15 em 15°), combinado
  com flip topo/baixo e espelho (`Shift+M`) — seleção, mira,
  medição, clique em pino/componente e coordenadas da barra de
  status (que mostra o ângulo) continuam exatos em qualquer
  posição. Conflitos com atalhos antigos resolvidos sem quebrar:
  filtro de alimentações foi p/ `Shift+F`, pinos p/ `Shift+P`,
  componentes p/ `Shift+K` (`M` medir, `P` alimentações e `K`
  checklist continuam onde estavam)

- **✓ Auditoria do boardview (v24)**: aba **Auditoria** (tecla `U` ou
  Ferramentas → Auditoria) confere a consistência do arquivo antes de
  você confiar nele: **rede com 1 pino só**, componente **duplicado** ou
  sem pinos, **pino fora do contorno**, **rail sem test point** p/
  medir, GND ausente, contorno incompatível — com nota de consistência
  (0–100), filtros Erros/Avisos/Info, clique p/ localizar na placa e
  exportação **TXT**. Junto: **busca por valor** (digite `10uF` e ache
  os capacitores) e **chips de categoria** na aba Componentes
  (capacitores, resistores, diodos, MOSFETs, CIs, conectores…)
- **⇄ Conversor de boardview (v24)**: no **Exportar** (`Ctrl+E`) ou em
  Arquivo → Converter: qualquer placa aberta vira **BRD2 (.brd)** p/
  BoardViewer/OpenBoardView (com test points), **BVR3 (.bvr)** com nome
  de pino preservado, ou **netlist (.net)** rede → pinos p/ conferir no
  esquemático. Ex.: abriu um KiCad/EAGLE/Gerber X2 e quer mandar o
  boardview p/ outro técnico — converte e envia. Limite honesto:
  BRD2/BVR3 não guardam valor do componente
- **Gerber X2 com rede e componente (v24)**: camada Gerber moderna
  (KiCad/Altium) traz atributos `%TO.N/.C/.P%` — agora o pad abre com
  **rede, referência e número do pino**, o componente é montado a
  partir dos pads e o lado vem do `%TF.FileFunction%`. A camada de
  cobre vira boardview pesquisável (buscar `GND`, clicar no C1…).
  Gerber clássico continua honesto: sem atributo, sem rede inventada

- **⇄ Comparar duas placas (v23)**: aba **Comparar** (tecla `V` ou
  Ferramentas → Comparar…) abre uma **segunda placa** — doadora, outra
  revisão ou variante — e lista tudo que muda em relação à aberta:
  componentes que só existem de um lado, **valor/lado/nº de pinos**
  diferentes, redes que somem/aparecem/mudam de tamanho e **pinos que
  trocaram de rede**, com resumo (em comum × idênticos × diferenças),
  filtros Componentes/Redes/Pinos, clique p/ localizar na placa aberta
  e exportação **CSV/TXT**. Trocar a placa principal recalcula a
  comparação. Antes de transplantar peça da doadora ou confiar num
  boardview de revisão vizinha, você vê onde eles divergem. Comparação
  por referência/nome de rede (posição física não é comparada: cada
  formato tem origem/escala própria)

- **Abrir arquivo** pelo botão ou **arrastando e soltando** na página
- **🔧 Bancada de diagnóstico (v22)**: aba **Bancada** (tecla `B` ou
  Ferramentas → Bancada) com três ferramentas de reparo: **caça-curto**
  — escolha o rail em curto e veja os componentes ligados entre ele e
  o GND **ranqueados por ordem de teste** (capacitor de filtro
  primeiro, depois shunt/diodo/MOSFET/CI; resistor alto por último),
  clicável p/ localizar na placa; **registro de medições** — digite o
  que o multímetro mostrou (`3,3V`, `0V`, `0,4Ω`, `0,45 diodo`, `OL`)
  no pino/rede selecionado e o app avalia contra o esperado do rail
  (OK / sem tensão / baixo / alto / curto provável), salva por placa
  no navegador e exporta em `.txt`; e **caminho entre redes** —
  marque a origem e veja por quais componentes o sinal passa até a
  rede atual (guia, não é continuidade direta)
- **Novos formatos de fabricação (v22)**: **Gerber RS-274X**
  (`.gbr/.gtl/.gbl/.gts/.gbs/.gto/.gbo/.gtp/.gbp/.gm1`) — flashes de
  abertura viram pads com tamanho real, região `G36` vira o contorno
  e o lado vem do nome do arquivo; e **furação Excellon**
  (`.drl/.xln/.exc`, METRIC/INCH) — cada furo vira test point com a
  broca no rótulo (`T1 Ø0,8mm`). Gerber/Excellon não trazem rede nem
  componente (nada é inventado): servem p/ localizar pad/furo e
  conferir geometria quando só tem o pacote de fabricação
- **⬇ Exportação de bancada (v21)**: botão **Exportar** na barra,
  **Arquivo → Exportar…** ou `Ctrl+E` abre o painel com 10 saídas:
  **PNG da vista atual** (com zoom/seleção/rede destacada) e **PNG da
  placa inteira** enquadrada sem mexer no seu zoom, ambos com faixa de
  título (arquivo, lado, seleção e data); **PDF do reparo** (imagem da
  placa + relatório, gerado sem biblioteca); **relatório HTML**
  imprimível com imagem embutida; **relatório TXT**; notas; e CSVs de
  **componentes, redes, todos os pinos e BOM agrupada por valor**
  (quantidade + referências). O relatório junta resumo da placa,
  seleção atual (componente com pinos/redes), o **checklist das
  alimentações com o que você mediu** e as notas — pronto p/ guardar
  junto do serviço ou mandar p/ cliente. Tudo gerado localmente
- **🔎 Procurar boardview dentro do app (v21, só boardview na v24)**: botão
  **Procurar** na toolbar ou `Ctrl+K` — busque pela **marca** (ex.:
  `Acer` lista as placas do acervo) ou pelo código/modelo (ex.:
  `Acer LA-4661P`, `LA-9981P`). A busca roda **no próprio app** em
  todas as fontes públicas viáveis: **AcervoFS** (listagem por marca
  + download direto `/baixar/<id>`), **Archive.org** (API + download
  direto), **Enginerys** (API JSON pública com CORS; é índice, o
  arquivo baixa no post do Telegram — o app avisa e abre o caminho
  curto) e **GitHub** (API pública sem login, com limite baixo).
  Só entram **arquivos de boardview** (`.brd .bdv .fz .cad .bvr .bv
  .asc .cst .cae .f2b` etc.) — esquemático/PDF fica fora. Resultado
  com download direto tem **Baixar e abrir** com progresso e abre no
  visualizador sem navegador. No app desktop a busca usa uma ponte
  interna (hosts em lista branca) para não esbarrar em CORS; o
  download do AcervoFS, protegido pela verificação anti-bot da
  fonte, baixa pelo fluxo do navegador dentro do app (sessão +
  janela de verificação quando ela pede) e abre direto. Arquivos são de terceiros: confira
  origem/licença/revisão. Histórico de buscas recentes no navegador
- **ASC solto**: selecione/arraste `format.asc` + `pins.asc` (+ `nails.asc`)
  juntos, da mesma pasta, que a placa abre como um arquivo só
- **Placa de demonstração embutida** — abre já carregada, dá pra testar sem arquivo
- Desenho em **canvas**: contorno da placa, componentes com rótulo, pinos e test points (nails)
- **Zoom** com a roda do mouse (centrado no cursor), botões +/− e teclas
- **Pan** arrastando, ou com `W A S D` / setas
- **Virar a placa** (topo ⇄ baixo) com espelhamento correto, `Espaço` ou `F`
- **Rotacionar livre 0–360°** (`R`, `[`/`]`, slider ⟳, Alt+arrastar) e **enquadrar** (`X`/`Home`/`0`)
- **Busca** (`Ctrl+F` ou `/`) de componente **e** de rede, com sugestões enquanto digita
- **Destaque de rede**: ao selecionar uma rede ou um pino, todos os pinos da
  mesma rede acendem com halo e rótulo `Componente.pino`
- **Lista clicável** de componentes e de redes, com filtro
- **Painel direito estilo BoardViewer**: nome do componente em vermelho e
  tabela **Pin / Netname** clicável (clicar na linha seleciona o pino e
  destaca no desenho; clicar num pino destaca a linha em azul), com
  valor/lado do componente acima da tabela
- Mostrar/ocultar rótulos, pinos e componentes do outro lado
- **Pinos discretos por função**: contorno esverdeado apagado = GND,
  avermelhado = alimentação (VCC/VDD/PP…/+5V…); cor forte só na
  seleção, na rede ou no rail ativo, como no BoardViewer original
- **Tudo pequeno ao afastar (v9)**: pinos/pontos escalam com o zoom
  (tamanho em unidades da placa, teto de ~7–8px), nomes de componentes
  e números dos pinos somem em zoom baixo e contornos são finos (1px)
  — afastou, a placa inteira fica enxuta, igual ao BoardViewer
- **⚡ Alimentações principais** (aba **Aliment.** ou tecla `P`): detecta
  os rails pelo nome da rede (entrada VIN/B+/PPBUS, +12V, +5V, +3V3,
  +1V8, VCORE, GND…), agrupados por tensão, com contagem de pinos e
  componentes. **Ver todas as alimentações** pinta cada rail de uma cor
  ao mesmo tempo; clicar num rail destaca todos os pinos dele e mostra o
  **caminho sugerido** entrada → componentes (linha tracejada com setas
  e números de ordem, lista clicável que centraliza) — guia visual pelos
  pinos, não é a trilha real. Toggle **Caminho da alimentação** na toolbar
- **🌳 Árvore de alimentações + diagnóstico (v18)**: na aba
  **Aliment.**, filtros **Todas / Entrada / Primárias / Secundárias /
  GND** com contagem (tecla `F` alterna; o filtro vale para lista,
  árvore, checklist, diagnóstico e destaque na placa) e quatro
  visões: **Árvore** (`T`) mostrando a cadeia entrada → quem gera
  cada tensão → secundárias, **Lista**, **Checklist** (`K`) na
  sequência de partida sugerida (VIN → 3VALW → 5VALW → … → VCORE)
  para marcar **OK / sem tensão / curto** e a tensão medida, salvo
  por placa e integrado às notas (◆), e **Diagnóstico** (`G`) por
  sintoma — **LED de carregamento não acende** (entrada → charger →
  3VALW/5VALW → EC/KBC → ACIN/ACOK → LED) e **sem vídeo** (primárias
  → secundárias → VCORE → reset/PGOOD → clock → vídeo) — com o que
  medir, onde, valor esperado e o que a ausência indica, tudo
  clicável. Clicar num rail abre a **ficha**: categoria
  primária/secundária, tensão esperada, **gerada por** (componente
  provável + justificativa), alimentada por, o que alimenta,
  capacitores/indutor/MOSFETs, test points e caminho numerado.
  Classificação e gerador são **inferidos** pelos nomes/redes da
  placa (módulo `js/power.js`, com testes) — guia de bancada, não é
  o esquema oficial
- **Valor do componente** (10k, 10uF…) e **diâmetro do pad** quando o
  formato traz essa informação
- **Medir distância** entre dois pinos (botão 📏 ou tecla `M`)
- **Novo formato KiCad (v13)**: abre `.kicad_pcb` direto — footprints
  com referência/valor/lado/rotação, pads com rede e tamanho, vias
  como test points e contorno `Edge.Cuts`; medir distância sai em mm
- **Novo formato Pick & Place / centroid (v19)**: abre a lista de
  montagem `.pos` do KiCad e o CSV centroid (Altium/JLCPCB:
  `Designator,Val,Package,Mid X,Mid Y,Rotation,Layer`) — referência,
  valor, pacote, posição, rotação e lado de cada componente, para
  localizar a peça quando só tem a lista de montagem. O formato não
  traz pinos nem redes (nada é inventado); a caixa é estimada pelo
  pacote (0805, SOT-23…) e unidades mm/mil/polegada são convertidas
- **Novo formato IPC-D-356A (v16)**: abre a netlist de teste elétrico
  `.ipc`/`.d356` (KiCad, Altium, EAGLE…) — registros 317 (through) e
  327 (SMD) com rede, referência-pino e coordenadas métricas ou
  imperiais; vias viram test points, `N/C` fica sem rede e medir sai
  em mm. Sem contorno/valor no formato: contorno é a caixa dos pinos
- **Novo formato EAGLE (v15)**: abre o `.brd` em **XML do EAGLE 6+**
  direto — pacotes das bibliotecas embutidas, rotação e componente
  espelhado (`MR90` = lado de baixo), rede pelo `contactref`, vias
  como test points e contorno da camada Dimension; medir sai em mm.
  Esquemático `.sch` e EAGLE binário antigo (pré-6) mostram erro
  explicando o caminho, sem fingir que abriram
- **◆ Notas de reparo (v12)**: selecione um componente, pino ou rede e
  aperte `N` para anotar (ex.: "sem tensão", "curto p/ GND", "trocado" —
  tem etiquetas rápidas). A nota fica **salva por placa, só no seu
  navegador**, aparece com marcador ◆ âmbar na placa, na aba **◆ Notas**
  (clicar volta pro ponto), na busca e pode ser **exportada em .txt**
  para guardar junto do serviço
- **Exportar CSV** da lista de componentes e da lista de redes
- **⚙ Chave FZ**: campo para colar a sua chave FZ/CAE e abrir `.fz`
  criptografado (ASUS/ASRock); a chave fica só no seu navegador
- **Visual de PCB de verdade**: solder mask com textura e sombra, serigrafia
  (silkscreen) com marca do pino 1, pads metálicos dourados/prateados com
  brilho, halo de seleção pulsante e **ratsnest** (linhas tracejadas ligando
  os pinos da rede selecionada, com botão liga/desliga)
- **Estilo BoardViewer clássico (padrão)**: placa preta pura, componente
  selecionado com contorno vermelho fino, nome cinza bem grande no corpo,
  pinos como círculos vazados com o **número dentro** e pino selecionado
  **vermelho cheio** com número branco; cruz de mira no centro do
  componente selecionado. Os temas coloridos de PCB (verde, azul, preta,
  vermelha, roxa) continuam como opção no seletor **Estilo** (fica salvo)
- **Mira em cruz do cursor (v11)**: sobre a placa o cursor vira uma cruz
  fina clara estilo BoardViewer — guias horizontais/verticais atravessando
  a área do canvas com o **+** central mais claro, seguindo o mouse sem
  travar (canvas de sobreposição leve); some ao sair da placa e não
  atrapalha clique, seleção nem medição. Liga/desliga na tecla `C`,
  no menu **Exibir → Mira do cursor** ou no checkbox **Mira** da toolbar
- **Barra de status**: coordenadas do mouse em mm, zoom %, lado atual e seleção
- **⚙ Configurações da interface (v14)**: painel profissional em
  **Ferramentas → Configurações**, botão **Config.** ou `Ctrl+,` —
  tema da interface (escuro, preto clássico ou claro), estilo da
  placa, densidade e fonte (11/12/13), tamanho dos pinos
  (pequeno/médio/grande + slider), espessura dos contornos,
  mostrar/ocultar nomes, números, serigrafia, ratsnest, mira, outro
  lado e notas, cores de seleção/rede/mira (presets + cor livre),
  velocidade e direção do zoom, zoom no cursor e largura/visibilidade
  dos painéis. Tudo aplica na hora, fica **salvo no navegador**
  (`localStorage`) e tem **Restaurar padrões**
- **Casca de aplicativo desktop (v10, barra única na v20)**: **uma
  barra só no topo** com logo, menus **Arquivo / Exibir / Ferramentas /
  Ajuda**, ícones principais, nome do arquivo e menu **⋯** de exibição,
  painéis acopláveis e recolhíveis (Navegador à esquerda,
  Inspetor à direita) e barra de status inferior — tema escuro
  neutro estilo VS Code/Photoshop, sem cara de site
- Painel esquerdo com abas **Componentes / Redes / Aliment. / ◆ Notas**, busca
  com o trecho encontrado destacado e legenda de cores
- Desenho otimizado para placa grande (sprites de pad, lote em zoom baixo,
  rótulos só quando cabem) — 10 mil pinos sem travar
- **Modo escuro** profissional, responsivo (funciona no celular)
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
| TVW (Tebo-ICT View) | `.tvw` | binário LE multicamada (Lenovo/LCFC, Gigabyte): cabeçalho ofuscado “Tebo-ictview”, camadas com D-codes/pads, tabela de redes, componentes/pinos (`handle/8` = pad da camada), contorno da camada OUTLINE | ✅ testado no arquivo real do ThinkPad T14 Gen 3 (4.463 peças, 13.156 pinos) |
| FZ-zlib | `.fz` | 4 bytes LE de tamanho + zlib + texto colunar `A!schema`/`S!dados` (variante dominante em Quanta/ASRock) | ✅ testado — abre direto, sem chave |
| FZ / CAE criptografado | `.fz`, `.cae` | mesmo container, mas o arquivo inteiro é cifrado com **RC6** (ASUS/ASRock) | ✅ testado com chave sintética — exige a **sua** chave de 44 palavras (ver abaixo); nenhuma chave vem embutida |
| XZZPCB | `.xzz`, `.pcb` | criptografado **DES**, exige a chave XZZ | ❌ sem a chave não abre |
| Allegro binário | `.brd` | binário proprietário Cadence | ❌ nem o OpenBoardView suporta — use o Allegro FREE Physical Viewer ou exporte p/ GenCAD |
| EAGLE XML | `.brd` | `<eagle><drawing><board>` (EAGLE 6+): pacotes por biblioteca, `element` com `rot`/`MR`, `contactref`, contorno Dimension (camada 20) | ✅ testado |
| KiCad | `.kicad_pcb` | S-expression `(kicad_pcb …)` em mm: `footprint`/`module`, `pad`, `via`, contorno `Edge.Cuts` (além dos formatos do OpenBoardView) | ✅ testado |
| IPC-D-356 / 356A | `.ipc`, `.d356` | registros `317`/`327` de largura fixa + `P UNITS CUST` (1 = métrico 0,001 mm, 0 = imperial 0,0001"), acesso `A00/A01/A02+`, via como test point, `367` (fixação) ignorado | ✅ testado |
| Pick & Place / centroid | `.pos`, `.csv` | cabeçalho `Ref/Designator` + `PosX/Mid X` + `PosY/Mid Y` (KiCad `.pos`, Altium/JLCPCB CSV), unidades mm/mil/polegada, rotação e lado; sem pinos/redes no formato | ✅ testado |
| Gerber RS-274X / X2 | `.gbr`, `.gtl`, `.gbl`, `.gts`, `.gbs`, `.gto`, `.gbo`, `.gtp`, `.gbp`, `.gm1` | `%FSLAX..Y..%`/`%MOMM|MOIN%`, aberturas `%AD`, flash `D03` = pad, região `G36/G37` = contorno; **X2**: `%TO.N/.C/.P%` = rede/referência/pino no pad, `%TF.FileFunction%` = lado, `%TD%` apaga atributo; clássico sem rede/componente (nada inventado) | ✅ testado |
| Excellon (furação) | `.drl`, `.xln`, `.exc` | `M48` + `METRIC/INCH` + brocas `TnC<Ø>`, furos como test points com a broca no rótulo, `;FILE_FORMAT` respeitado | ✅ testado |
| ASC solto | `.asc` | conjunto de arquivos (`format.asc`+`pins.asc`, `nails.asc` opcional) selecionados/arrastados juntos; aceita a variante codificada igual à do BDV | ✅ testado |

### 🔑 Arquivo .fz/.cae criptografado e a chave

Existem duas variantes de `.fz`:

1. **FZ-zlib** (comum em Quanta e ASRock): só comprimido. Abre direto.
2. **FZ criptografado** (comum em ASUS; `.cae` é o equivalente ASRock):
   o arquivo inteiro é cifrado com RC6 e só abre com a chave de
   **44 valores hexadecimais de 32 bits** do fabricante — a mesma que se
   configura no OpenBoardView. Essa chave **não** vem no OpenBoardView
   nem neste projeto, e não temos como fornecê-la: ela circula junto das
   ferramentas de reparo da marca / com quem te passou o boardview.

Se você tem a chave, clique em **⚙ Chave FZ** no topo da página, cole os
44 valores (ex.: `0x........ 0x........ ...`) e salve. A página confere a
paridade de cada palavra (igual ao OpenBoardView) para avisar se a chave
foi colada errada/incompleta, guarda a chave **só no seu navegador**
(localStorage, nunca é enviada para servidor nenhum) e já reabre o arquivo
que estava esperando. Sem a chave, o visualizador mostra o erro explicando
e oferece o botão para colar a chave, em vez de fingir que abriu.

Nos demais formatos criptografados (XZZ) vale o mesmo: erro honesto
explicando o motivo.

Exemplos para testar estão na pasta [`examples/`](examples/):
`exemplo.brd` (BRD2), `exemplo.bvr` (BVR3), `exemplo.cad` (GenCAD) e
`exemplo.kicad_pcb` (KiCad), `exemplo-eagle.brd` (EAGLE XML),
`exemplo.ipc` (IPC-D-356A métrico), `exemplo.pos` (Pick & Place KiCad),
`exemplo.gtl` (Gerber), `exemplo-x2.gtl` (Gerber X2 com rede/componente) e `exemplo.drl` (Excellon).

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

## 💻 Executável desktop

Também tem versão **desktop** (Electron), com a mesma interface da web
numa janela própria, menu **Arquivo → Abrir arquivo de placa** (Ctrl+O)
e arrastar-e-soltar funcionando igual.

**Baixar pronto:** na aba
[**Releases**](https://github.com/ErickCristianDev/BoardViewerPlus/releases)
do GitHub:

- **Windows:** `BoardViewerPlus Setup … .exe` (instalador) ou o
  `BoardViewerPlus … .exe` portátil (não instala, só abrir)
- **Linux (todas as distros):**
  - **Flatpak** (universal): `flatpak install ./BoardViewerPlus-….flatpak`
  - **AppImage** (universal): `chmod +x BoardViewerPlus-….AppImage && ./BoardViewerPlus-….AppImage`
  - **Debian/Ubuntu:** `sudo apt install ./boardviewer-plus_…_amd64.deb`
  - **Fedora/openSUSE:** `sudo dnf install ./boardviewer-plus-….x86_64.rpm`
  - **tar.gz portátil:** extraia e rode `./BoardViewerPlus`
- **macOS:** `BoardViewerPlus-… .dmg`

> Os executáveis são gerados automaticamente pelo **GitHub Actions**
> (`.github/workflows/release.yml`) quando uma tag `v*` é publicada
> (ou ao rodar o workflow manualmente em *Actions → Executáveis
> desktop → Run workflow*). Se ainda não houver Release, é porque
> nenhuma tag foi publicada ainda — nesse caso, builde localmente:

**Buildar localmente** (precisa de Node.js 20+):

```bash
cd desktop
npm install
npm start        # abre o app em modo desenvolvimento
npm run dist     # gera o executável do seu sistema em desktop/dist/
```

Os comandos `dist:win`, `dist:linux` e `dist:mac` geram para um
sistema específico (o build de cada sistema é feito, de preferência,
rodando naquele sistema — é o que o Actions faz, um job por sistema).

## 🧪 Testes

O parser tem testes automatizados (Node, sem dependências):

```bash
node test/parser.test.js
node test/notes.test.js
node test/file-search.test.js
node test/power.test.js
node test/export.test.js
node test/bench.test.js
node test/compare.test.js
node test/audit.test.js
node test/convert.test.js
node test/view.test.js
node test/layout.test.js
node test/nav.test.js
node test/parts.test.js
node test/signals.test.js
node test/volts.test.js
node test/update.test.js
node test/lab.test.js
node test/probe.test.js
node test/route.test.js
```

Eles cobrem BRD2, BVR1, BVR3, BDV/ASC (texto e codificado), BRD clássico
(texto e codificado), CAD, GenCAD, AD Protel/Altium ASCII, CST binário, ASC solto (com/sem `nails.asc`, codificado e conjunto
incompleto com erro guiando),
KiCad (rotação, bottom, thru-hole, via, Edge.Cuts fora de ordem),
EAGLE XML (rotação, espelhado MR90, thru-hole, via, Dimension fora
de ordem, pacote homônimo em outra biblioteca, erros de .sch e de
EAGLE binário antigo),
IPC-D-356A (métrico e imperial, through/SMD topo e baixo, via,
`N/C`, furo de fixação 367 fora, detecção pelo conteúdo),
Pick & Place (.pos KiCad, CSV centroid com valor entre aspas,
unidades mm/mil/polegada, rotação 90° trocando a caixa estimada),
FZ-zlib (com/sem seção de descrição), FZ e CAE criptografados com RC6
(chave de teste gerada no próprio teste, com paridade válida — não é
chave de fabricante), os erros de chave ausente/inválida e os erros
honestos de XZZ/Allegro, usando os arquivos de `examples/` e amostras
sintéticas geradas no próprio teste. Os testes de notas cobrem a chave
por placa, criar/editar/apagar, ordem, busca, leitura tolerante do
armazenamento e a exportação em texto.

## 🗂️ Estrutura

```
BoardViewerPlus/
├── index.html          # página principal
├── css/style.css       # tema escuro
├── js/parser.js        # parser dos formatos (também roda no Node)
├── js/notes.js         # anotações de reparo por placa (também roda no Node)
├── js/app.js           # interface, canvas, busca, demo
├── js/file-search.js   # busca no GitHub + download e abertura no app
├── js/power.js         # árvore/filtros/checklist/diagnóstico de alimentações
├── js/export.js        # exportação: CSVs, relatório TXT/HTML e PDF (também roda no Node)
├── js/compare.js       # comparação de duas placas: componentes/redes/pinos (também roda no Node)
├── js/audit.js         # auditoria do boardview + categorias/busca por valor (também roda no Node)
├── js/convert.js       # conversor p/ BRD2/BVR3/netlist (também roda no Node)
├── js/view.js          # geometria da vista + estilo do corpo do componente (também roda no Node)
├── js/layout.js        # painéis redimensionáveis/gaveta + janela desktop (também roda no Node)
├── js/nav.js           # histórico/favoritos/próximos/copiar pinout (também roda no Node)
├── js/parts.js         # ficha técnica/substitutos/lista de troca (também roda no Node)
├── js/signals.js       # sinais de controle + sequência de partida/plano de medição (também roda no Node)
├── js/volts.js         # volts esperados por peça/pino inferidos das redes (também roda no Node)
├── js/update.js        # atualização automática: versão/pacote por sistema (também roda no Node)
├── js/lab.js           # continuidade real/isolamento, assinatura de pinagem, placa boa (também roda no Node)
├── js/probe.js         # Modo Sonda: papéis dos pinos, melhor ponto, fila guiada (também roda no Node)
├── js/windows.js       # janelas de ferramentas: registro/layout salvo (também roda no Node)
├── js/compat.js        # modelos compatíveis: identidade da placa, fontes e confiança (também roda no Node)
├── js/sectors.js       # setores da placa: quem faz o quê, inferido (também roda no Node)
├── js/diagnosis.js     # diagnóstico por sintoma + OS/laudo (também roda no Node)
├── js/route.js         # caminho elétrico entre dois pontos + calculadora (também roda no Node)
├── js/toolbox.js       # caixa de ferramentas: código SMD/cores, conectores, busca por valor
├── js/schematic.js     # esquema elétrico sincronizado: busca no PDF + tela dividida (também roda no Node)
├── js/thermal.js        # foto térmica sobreposta + pontos quentes
├── js/workshop.js       # oficina: estoque/doadoras + histórico de trocas
├── js/firmware.js       # BIOS/firmware SPI: chip, código, dump e checklist
├── js/chips.js          # identificador de CI pelo código + retrabalho SMD/BGA
├── js/powerup.js        # energização/fonte de bancada: consumo por estado + sessão
├── js/parttest.js       # teste de peça (multímetro) + osciloscópio: interpretação + registro
├── js/charge.js         # carga: adaptador/USB-C PD/bateria, caminho na placa + checklist
├── js/vendor/pdfjs/    # pdf.js da Mozilla embutido local (Apache-2.0, build legacy)
├── examples/           # exemplos .brd, .bvr, .cad, .kicad_pcb, EAGLE, .ipc e .pos
├── desktop/            # executável desktop (Electron + electron-builder)
│   ├── main.js         #   janela nativa que abre o index.html
│   ├── package.json    #   scripts start/dist e config do builder
│   └── build/icon.png  #   ícone do app (gerado por make-icon.py)
├── .github/workflows/release.yml  # builda e publica os executáveis
├── test/parser.test.js # testes do parser
├── test/notes.test.js  # testes das anotações
├── test/file-search.test.js # testes da busca de arquivos
├── test/power.test.js  # testes das alimentações/diagnóstico
├── test/export.test.js # testes da exportação (CSV/relatório/PDF)
├── test/view.test.js   # testes da rotação livre/flip/espelho
├── test/layout.test.js # testes dos painéis/janela (arrastar, gaveta, estado)
├── test/parts.test.js  # testes da ficha técnica/substitutos/lista de troca
├── test/signals.test.js # testes dos sinais/plano de medição
├── test/volts.test.js   # testes dos volts esperados por peça/pino
├── test/update.test.js  # testes da atualização automática
├── test/lab.test.js     # testes de continuidade/assinatura/placa boa
├── test/probe.test.js   # testes do Modo Sonda (papéis, ponto de sonda, fila)
├── test/windows.test.js # testes das janelas de ferramentas/layout
├── test/compat.test.js  # testes dos modelos compatíveis/fontes/confiança
├── test/sectors.test.js # testes dos setores da placa inferidos
├── test/diagnosis.test.js # testes do diagnóstico por sintoma + OS/laudo
├── test/route.test.js  # testes do caminho elétrico/calculadora
├── test/toolbox.test.js  # testes da caixa de ferramentas
├── test/schematic.test.js # testes da busca/sincronização com o esquema
├── test/thermal.test.js # testes da foto térmica/pontos quentes
├── test/workshop.test.js # testes da oficina (estoque/doadoras/trocas)
├── test/firmware.test.js # testes da BIOS/firmware SPI (chip/código/dump)
├── test/chips.test.js   # testes do identificador de CI/retrabalho
├── test/powerup.test.js # testes da energização/fonte de bancada
├── test/parttest.test.js # testes do teste de peça + osciloscópio
└── test/charge.test.js  # testes da carga (PD/CC/bateria/varredura)
```

## 📝 Changelog

### v25.35 (bugfix e usabilidade — sem feature nova)
- **Carga/CC**: tensão de CC entre as faixas da especificação
  USB-C (0,25–0,61 / 0,70–1,16 / 1,31–2,04 V) não é mais aceita
  como anúncio válido; conta de potência cruzada — bateria
  recebendo muito mais watts do que o CC anunciou em 5 V sem
  contrato PD vira alerta; entrada negativa (polaridade
  invertida) e corrente de carga negativa não viram mais
  "sem tensão"/"carga zero"
- **Alimentações**: indutor/diodo entre a entrada e o rail não
  vence mais o CI regulador como "quem gera" a tensão — indutor
  é caminho, não gerador (a fonte da etapa continua na árvore)
- **Osciloscópio**: a amplitude também é julgada — 0 V ou 19 V
  num SMBus não passa mais como "sinal ok" só pela frequência;
  faixa por sinal (cristal, SPI, SMBus, PWM, PCIe), LX acima do
  VIN, reset que não subiu e ripple/amplitude negativos
  tratados; `1.2.3kHz` não vira frequência
- **Segurança**: CSP no `index.html` (sem script inline; busca e
  atualização só por https) — some o aviso do Electron
- Versão desktop 25.35.0 (numeração menor: …, 25.33, 25.34, 25.35)

### v25.34 (bugfix e usabilidade — sem feature nova)
- **Atualização**: a versão interna estava dessincronizada
  (25.32 × pacote 25.33 — a suíte pegou); rascunho/pré-release não
  vira aviso de atualização e o pacote baixado respeita a
  arquitetura (não entrega arm64 p/ máquina x64 e vice-versa)
- **Notas por placa**: revisão com os mesmos designadores mas
  valores trocados não mistura mais notas/medições/checklist com a
  outra revisão; o que já estava salvo migra sozinho p/ a chave
  nova, sem perder nada
- **Medição digitada**: `1e3`, `lixo3`, `3.3.3`, `--3` não viram
  leitura plausível por acidente na Bancada — pede p/ digitar de
  novo; medição corrompida (NaN) não aparece como "medido NaN V"
  no plano de partida
- **Exportação**: redes `A B` e `A_B` (e peças idem) não fundem
  mais numa só no BRD2/BVR3 — a segunda ganha sufixo; placa com
  mais de 100 mil pinos exporta sem travar
- **Biblioteca**: nome de arquivo seguro no Windows (`CON.brd`,
  `..`, ponto final e nome gigante não quebram o download)
- **Teclado**: Exportar e Ajuda abrem já com o foco dentro do
  modal (igual Configurações); Esc continua fechando
- Versão desktop 25.34.0 (numeração menor: …, 25.32, 25.33, 25.34)

### v25.33 (bugfix e usabilidade — sem feature nova)
- **Vereditos de bancada corrigidos** (auditoria com repro): teto do
  fusível na Energização respeita `3000mA` (= 3 A, antes sugeria
  4,8 A) e `350µA` não vira 350 A; capacitor `100nF/16V` tem nominal
  0,1 µF (antes 100 µF condenava capacitor bom); diodo conduzindo
  igual nos dois sentidos não passa mais e OL com reverso conduzindo
  aponta pontas trocadas; sinal lógico com 19 V (ou negativo) é
  sobretensão, não "ativo"; medição inválida na Carga (`19kV`,
  `lixo`) não vira veredito ok; rail `+15V`/`+13V` não é lido como
  5 V/3,3 V; `10KΩ`/`1MΩ` na calculadora e `100Ω`/`4k7Ω`/`R47` na
  busca por valor funcionam
- **Arquivo grande/corrompido não derruba o app**: placa com mais de
  ~100 mil pinos abria com `RangeError` em inglês (min/max por
  `apply`) e o fechamento do parse era quadrático (peças × pinos);
  `.fz` com descompressão gigante tem teto de 128 MB e erro claro
  em pt-BR p/ truncado/corrompido; índice de peça inválido, rede
  chamada `__proto__` e coordenada infinita não crasham mais; CST
  lixo não abre como placa fantasma
- **CSV seguro e íntegro**: nome vindo do arquivo não vira fórmula
  no Excel (`=cmd`, `@SUM(…)`; rede `+3V3` continua intacta), BOM
  com `|` no valor não desloca colunas e referência duplicada na
  comparação de placas vira diferença (antes: "nenhuma diferença")
- **Interface**: menu Exibir/Ferramentas rola dentro da tela em
  1366×768 (itens do fim eram inalcançáveis); modal captura o
  teclado (atalho não vaza p/ a placa atrás, Esc fecha só a camada
  da frente, Espaço ativa o botão focado); F1–F9/Ctrl+F/Esc valem
  nos campos da Bancada/Laboratório; verificação de atualização
  roda ao abrir (não a cada clique em Demo); itens de menu fecham
  o menu e "Alimentações principais (P)" pinta os rails como a
  tecla; rascunho de nota sobrevive à troca de seleção; listas e
  tabela de pinos navegáveis por teclado; contraste e toast
  anunciado p/ leitor de tela
- Versão desktop 25.33.0 (numeração menor: …, 25.31, 25.32, 25.33)

### v25.32 (bugfix e usabilidade — sem feature nova)
- **Conector/slot TVW sobre os próprios pinos**: o retângulo do
  arquivo vem deslocado dos pinos em conectores e slots (ATX, DDR3,
  PCIe…), desenhando o corpo por cima das peças vizinhas; agora o
  corpo é recentrado nos pinos quando o deslocamento é grande
- **TVW antigo da Gigabyte abre** (ex.: GA-H81M-S2PV rev. 2.0, que
  dava "camadas = 1792"): o leitor agora reconhece a variante antiga
  do formato — string extra no cabeçalho, camada de furação vazia e
  metadados 2 bytes mais curtos — sem quebrar o TVW novo (ThinkPad
  T14 continua abrindo igual). Teste de regressão com os dois
  arquivos reais
- Versão desktop 25.32.0 (numeração menor: …, 25.30, 25.31, 25.32)

### v25.31 (bugfix e usabilidade — sem feature nova)
- **Unidades de medição corrigidas** (auditoria com testes de borda):
  `10mΩ` é shunt de 0,01 Ω e não 10 MΩ (antes escondia curto franco
  na Bancada, na placa de referência, na ficha da peça e na busca por
  valor); `10kΩ`/`1MΩ` no Teste peça mantêm o multiplicador (antes
  condenava resistor bom); `19500mV`/`850mA` na Carga são milésimos
  (antes viravam 19500 V / 850 A); `12k`/`1M` na Bancada são
  resistência, não tensão; milhar pt-BR `1.234,5` não trunca mais;
  leitura negativa não vira "curto"/"saudável" (pontas invertidas);
  `4R7`/`0R01`/`1M5` e fusível `500mA` lidos certos. Cada correção
  com teste de regressão
- **Barra de ferramentas não perde mais botão**: em tela de notebook
  (1366px) Exportar/Configurações caíam p/ fora da tela; agora a
  barra encolhe, os botões diminuem em tela estreita e o excedente
  rola na horizontal dentro da própria barra
- **Teclado**: `F1`–`F9` funcionam mesmo com o foco num campo de
  texto (F2 na busca abre a Carga) e `Esc` dentro de um modal fecha
  o modal em vez de só tirar o foco; foco de teclado (`Tab`) ganhou
  contorno visível nos botões/menus/abas
- Versão desktop 25.31.0 (numeração menor: …, 25.29, 25.30, 25.31)

### v25.30 (carga — adaptador, USB-C PD e bateria)
- **Janela nova Carga** (barra de ferramentas, menus e tecla `F2`),
  no mesmo padrão das outras janelas próprias; funciona também sem
  placa aberta
- **Medições do caminho de carga interpretadas**: entrada (jack
  19/20 V, **contrato USB-C PD** pelos degraus 5/9/12/15/20 V —
  preso em 5 V aponta CC/conector/controlador — e USB 5 V),
  **CC1/CC2** pelo anúncio Rp×Rd de 5,1 kΩ (0,42/0,94/1,69 V =
  0,5/1,5/3 A; ~0 com o outro ativo = orientação do cabo; os dois
  ativos = curto/controlador PD), **ACOK/ACPRN** cruzado com a
  entrada, **bateria por nº de células** (1S–4S: descarga profunda,
  % aproximada em repouso, cheia, HV 4,35–4,40 V/célula,
  sobrecarga) e **corrente de carga** (zero × charge complete,
  pré-carga, faixa normal, alta demais), cada leitura com veredito
  e próximo passo
- **Caminho de carga nesta placa**: redes VBUS, CC1/CC2,
  ACOK/ACDET/ID, BATT e SMBus da bateria + CI charger (BQ24…),
  controlador PD (TPS659…, CYPD…, FUSB302…), conectores
  (USB-C/jack/bateria) e fusível da entrada, clicáveis p/ selecionar
  na placa
- **Pinagem** do USB-C (VBUS/CC/SBU/D±/pares SS/GND), jack DC
  (polaridade + pino de ID Dell/HP) e conector de bateria
  (BAT+/SMBus/TS), com o aviso de bateria inchada
- **Checklist por sintoma** (não carrega, carrega lento, desliga ao
  tirar da tomada, bateria não segura, conector esquenta, LED
  piscando) salvo por placa e **registro de medições** com
  **relatório TXT**
- Lógica pura em `js/charge.js` com `test/charge.test.js`
- Versão desktop 25.30.0 (numeração menor: …, 25.28, 25.29, 25.30)

### v25.29 (teste de peça + osciloscópio)
- **Janela nova Teste peça** (barra de ferramentas, menus e tecla
  `F3`), no mesmo padrão das outras janelas próprias; funciona
  também sem placa aberta
- **Multímetro interpretado**: leitura como no visor (`0,456`, `OL`,
  `10k`, `4k7`, `100nF`, `456mV`) por tipo de peça — diodo comum,
  Schottky, LED, zener/TVS, MOSFET (diodo de corpo e gate), BJT,
  resistor × nominal (tolerância/paralelo), capacitor (capacitância
  × nominal e ESR com faixas por contexto), bobina (DC) e fusível —
  com veredito ok/suspeito/condenado/inconclusivo e próximo passo.
  O contexto **na placa × fora/terminal levantado** muda o veredito:
  quase-zero soldado é inconclusivo (paralelo), fora é curto
- **Guia de teste por peça** (passo a passo + armadilhas: TVS
  bidirecional OL nos dois sentidos, LED branco OL no multímetro,
  MLCC que perde capacitância sob DC, espira em curto sem mudar o
  DC…) e **usar peça selecionada**: tipo inferido do designador
  (PQ/PD/PR/PC/PL/PF…) e nominal tirado do valor do arquivo
- **Osciloscópio**: sinal esperado (forma, frequência, amplitude,
  dica de ponta/terra) e interpretação da frequência/período e
  amplitude digitados p/ LX/SW do buck (**duty = Vout/Vin**
  calculado, LX que não chega no VIN), cristal 32,768 kHz e de MHz,
  CLK da SPI em rajadas, SCL/SDA do SMBus, **ripple** em mVpp × rail
  (saudável até ~1%, suspeito até 3%), reset como evento, PWM do
  ventilador (~25 kHz) e clock PCIe diferencial
- **Registro de testes por placa** (localStorage): peça, tipo, modo,
  leitura/reverso, nominal, veredito e nota, com resumo
  ok/suspeito/condenado, clique p/ ver a peça na placa e
  **relatório TXT**
- Lógica pura em `js/parttest.js` com `test/parttest.test.js`
- Versão desktop 25.29.0 (numeração menor: …, 25.27, 25.28, 25.29)

### v25.28 (energização / fonte de bancada)
- **Janela nova Energização** (barra, menus e tecla `F4`): perfil da
  placa (notebook 19 V, USB-C 20 V, gamer, celular 5 V, genérica
  12 V) × estado (standby, power, POST, boot, carga) com faixa de
  consumo típica, interpretação da leitura (zero/travado baixo/na
  faixa/alto/no limite/ciclando), limite seguro p/ a fonte (com teto
  do fusível), entrada/fusível/shunt desta placa clicáveis, checklist
  antes de energizar e registro da sessão por placa com relatório
  TXT. Lógica pura em `js/powerup.js` com `test/powerup.test.js`
- Versão desktop 25.28.0

### v25.27 (identificador de CI + retrabalho SMD/BGA)
- **Janela nova CI / Retrab.** (barra de ferramentas, menus e tecla
  `F5`), no mesmo padrão das outras janelas próprias; funciona
  também sem placa aberta
- **Identificar pelo código do corpo**: base de famílias comuns em
  notebook/desktop — PWM primário (`TPS51125`, `RT8223`, `ISL6237`…),
  PWM de CPU, charger (`BQ24780S`…), EC/KBC (`IT8586`, `KB9022`…),
  SuperIO, LDO (com a tensão do `1117-3.3` decodificada), buck,
  MOSFET pelo prefixo (`AON`/`AOP`/`FDMS`…), codec de áudio, LAN,
  USB-C PD, EEPROM `24Cxx` com capacidade em bytes, opamp/comparador/
  555/74xx — com fabricante provável, alimentação típica e **o que
  medir** por função. Flash SPI é reconhecida e aponta p/ a janela
  BIOS (F6). Código desconhecido não ganha chute
- **CIs reconhecidos nesta placa**: varredura pelo código no valor do
  arquivo + pistas pelas redes (ACDET/ACOK/BATDRV = charger,
  KBC/EC/LID = EC, LX/BOOT/PGOOD/ALW = PWM, CC/VBUS = USB-C PD),
  com clique p/ ver na placa e atalho p/ "o que medir" da peça
- **Retrabalho SMD/BGA**: perfil por tipo de peça (CI pequeno, CI
  grande, BGA, conector) e liga (sem chumbo SAC305, com chumbo,
  baixa fusão) — pré-aquecimento, soak, pico calculado da fusão +
  margem, permanência acima da fusão e resfriamento —, **esfera BGA
  pelo passo** (0,35–1,27 mm), passo a passo da troca e avisos
  (termopar, empenamento, contaminação da baixa fusão)
- **Checklist de troca salvo por placa** (foto/pino 1, código e
  substituto de datasheet, curto antes/depois, vizinhos protegidos,
  pads conferidos, energizar com limite de corrente) + **relatório
  em TXT**
- Lógica pura em `js/chips.js` com `test/chips.test.js`
  (35 verificações)
- Versão desktop 25.27.0 (numeração menor: …, 25.25, 25.26, 25.27)

### v25.26 (BIOS / firmware SPI)
- **Janela nova BIOS** (barra de ferramentas, menus e tecla
  `F6`), no mesmo padrão das outras janelas próprias; funciona
  também sem placa aberta
- **Chip de firmware nesta placa**: identificado pelo código no
  valor (`W25Q…`, `GD25LQ…`, `MX25U…` e outras famílias SPI NOR)
  e pelas redes SPI (CS/CLK/MOSI/MISO/WP/HOLD), com motivo,
  confiança, alimentação nas redes e clique p/ ver na placa —
  inclusive o segundo chip menor (EC/auxiliar). A placa demo
  ganhou U6 `W25Q64FV` (3,3 V) e U7 `GD25LQ32` (1,8 V)
- **Decodificador do código do corpo**: fabricante, capacidade
  (Mbit → MB do arquivo, incl. `MX25U6435F`, `W25Q80`,
  `SST25VF016`), tensão provável com aviso forte p/ família de
  1,8 V e papel provável; código desconhecido não ganha chute
- **Pinagem SPI de 8 pinos** (SOIC-8/WSON-8) com o que esperar
  e medir em cada pino (CS, DO, WP#, GND, DI, CLK, HOLD#, VCC)
- **Analisador de dump local** (.bin/.rom, nada é enviado):
  tamanho × capacidade do chip (exato/menor/maior), chip
  apagado (FF) ou zerado, assinatura do descritor Intel,
  volumes UEFI (`_FVH`), marcadores de fabricante, entropia,
  cauda apagada e primeiros bytes em hex
- **Checklist antes de regravar** salvo por placa (backup, ID,
  tensão no pino 8, tamanho, revisão, DMI/serial, ME, verify)
  + **relatório em TXT**
- Lógica pura em `js/firmware.js` com `test/firmware.test.js`
  (35 verificações)
- Versão desktop 25.26.0 (numeração menor: …, 25.24, 25.25, 25.26)

### v25.25 (oficina: estoque, doadoras e histórico de trocas)
- **Janela nova Oficina** (barra, menus e tecla `F7`): estoque
  de peças e placas doadoras (onde estão guardadas, importar
  colando linhas, funciona sem placa), substituto no estoque
  p/ a peça selecionada, lista de troca × estoque (comprar só
  o que falta) e histórico de trocas desta placa com marca
  ✓/↻/! na placa, custo/resultado e relatório TXT + estoque CSV
- Lógica pura em `js/workshop.js` com `test/workshop.test.js`
- Versão desktop 25.25.0

### v25.24 (foto térmica sobreposta + pontos quentes)
- **Janela nova Térmica** (barra de ferramentas, menus e tecla
  `F8`), no mesmo padrão das outras janelas próprias
- **Foto sobreposta ao boardview**: câmera térmica ou foto da
  placa entra alinhada ao contorno, com opacidade (5–100%),
  escala, deslocamento ↔/↕, giro de 90° e espelho horizontal/
  vertical p/ casar com a placa; acompanha zoom, rotação livre,
  flip topo/baixo e espelho da vista, nos temas Clássico e PCB.
  Mostrar/ocultar, tirar a foto e realinhar num clique. A foto
  **não é salva** (só na sessão) — o alinhamento fica por placa
- **Pontos quentes marcados na placa**: modo marcar (clique na
  placa, `Esc` para), ponto numerado desenhado com a temperatura,
  salvo por placa com temperatura/nota editáveis; cada ponto lista
  as **peças mais próximas** (distância até a borda, ou "ponto
  dentro da peça") e as **redes mais próximas** (pelo pino),
  clicáveis p/ selecionar, com ir-ao-ponto e apagar
- **Relatório em TXT** dos pontos (placa, foto, temperatura,
  nota, peças/redes próximas) p/ anexar ao serviço, com o aviso
  honesto de que ponto quente pode ser a vítima do curto
- Lógica pura em `js/thermal.js` com `test/thermal.test.js`
  (32 verificações); suíte completa verde e smoke no Electron
  (abrir janela, marcar ponto clicando no canvas, peças próximas)
- Versão desktop 25.24.0 (numeração menor: …, 25.22, 25.23, 25.24)

### v25.23 (caixa de ferramentas da bancada)
- **Janela nova Ferramentas** (barra de ferramentas, menu e tecla
  `F9`), no mesmo padrão das outras janelas próprias; funciona
  também sem placa aberta
- **Código do corpo da peça**: decodifica resistor SMD de 3/4
  dígitos, notação R (`4R7`, `R47`), **EIA-96** (`01A`–`96F`),
  capacitor (código em pF) e indutor (código em µH), com letra de
  tolerância; no modo automático mostra todas as leituras
  possíveis em vez de chutar. Caminho inverso: valor → código de
  3/4 dígitos, EIA-96, faixas de cor e valor comercial mais
  próximo nas séries E6/E12/E24/E96
- **Código de cores interativo**: 4, 5 ou 6 faixas com seletor e
  faixa colorida, valor ± tolerância, faixa aceitável e tempco
  (6 faixas)
- **Guia de conectores cruzado com a placa**: 17 conectores
  (USB-C/A, HDMI, eDP, LVDS, jack DC, bateria, ventilador, SATA,
  M.2, SO-DIMM, teclado, LAN, áudio, SD, RTC, botão power) com
  pinagem típica, tensão/sinal esperado, o que medir e sintoma
  clássico; as redes da placa aberta que casam com cada conector
  aparecem clicáveis (seleciona na placa), junto do conector
  provável (CN/J…), e o guia exporta em TXT. Pinagem típica de
  referência — não substitui o esquema
- **Busca por valor/pacote**: `10u 25v`, `100k`, `4k7`, `0603`,
  `100nf`… acha as peças com aquele valor nesta placa (exato,
  ±1%, próximo), filtrando tensão menor que a pedida, p/ tirar
  substituto da doadora; clique seleciona na placa
- Lógica pura em `js/toolbox.js` com `test/toolbox.test.js`
  (68 verificações); suíte completa verde e smoke no Electron
  (abrir janela, decodificar EIA-96, valor→código, cores, busca
  por valor e expandir conector)
- Versão desktop 25.23.0 (numeração menor: …, 25.21, 25.22, 25.23)

### v25.22 (variedade de componentes no Realista)
- **MOSFET representado de verdade** (pedido do Erick): `PQ`
  vira MOSFET; encapsulamento inferido pela pista do arquivo
  (SO-8/DFN/PowerPAK/DPAK/TO-252/TO-220/SOT-223/SOT-23 no
  valor/pacote) ou por pinos+forma — SO-8 com leads dos dois
  lados e marca do pino 1, PowerPAK/DFN com pad de dreno
  metálico exposto, DPAK/TO-220 com **aba metálica e furo** na
  ponta oposta aos leads. Letras **G/S/D** perto do pino só
  quando o nome do pino ou a rede (`UGATE`/`PHASE`) diz o papel
  — sem chutar pinout
- **Capacitor eletrolítico redondo**: `EC` ou pista no arquivo
  (eletrolítico/alumínio/radial/polímero) desenha a lata vista
  de cima — manga escura, topo metálico, válvula de segurança
  riscada, faixa clara do negativo rumo ao pino − e "+" no
  positivo. **Tântalo** (`TC`/pista) laranja com faixa do
  positivo, "+" e chanfro no canto. Cerâmico comum continua
  sem polaridade inventada
- **Mais variedade**: indutor **toroidal** (anel + enrolamento
  de cobre + furo) quando a caixa é quadrada e os pinos são
  juntos, PL moldado com marca circular no topo, ferrite bead
  tamanho chip; **shunt** por valor em mili-ohm (`5mR`, `R005`)
  em lâmina metálica com rasgos; transistor **SOT-23** com
  3 leads; LED com lente, fusível com filamento, conector com
  abas de fixação, MOV em disco azul, chave com atuador e
  test point em anel com centro
- Lógica pura em `js/view.js` (`componentKind` expandido +
  `mosfetPackage`/`mosfetPinRole`/`inductorStyle`/`isShuntValue`,
  testados); desenho em `js/app.js` só no estilo Realista —
  **Clássico intacto**, LOD por tamanho mantido (longe, corpo
  simples; placa grande continua leve)
- Placa demo enriquecida com as peças novas (PQ1 SO-8, PQ2
  DPAK, EC1 redondo, TC1, PL2 toroidal, Q2, PR1, F1, D2, MOV1,
  SW1, TP1) p/ conferir a variedade de uma vez
- Versão desktop 25.22.0 (numeração menor: …, 25.20, 25.21, 25.22)

### v25.21 (correção de bugs)
- **Esc com modal aberto fecha só o modal**: a biblioteca local
  não estava na lista de modais do handler global, então `Esc`
  fechava a biblioteca **e** a janela de ferramenta da frente;
  com Procurar/Ajuda/Exportar ele ainda limpava a seleção, e o
  modal da chave FZ/CAE nem fechava no `Esc`. Agora um `Esc` =
  uma coisa fechada, nesta ordem: modal → janela da frente →
  limpar seleção
- **Versão do verificador de atualização sincronizada**:
  `CURRENT_VERSION` em `js/update.js` estava em 25.17.0 com o
  pacote já em 25.20.0 (a interface web se anunciava velha e
  podia oferecer atualização p/ a própria versão). Teste novo
  amarra `CURRENT_VERSION` ao `desktop/package.json`
- **Ajuda de atalhos atualizada**: `F` é virar lado (o filtro
  primárias/secundárias é `Shift+F`), janelas vão de `3` a `9`
  e entraram `J`/`O`/`Q`/`Z`/`E` nas duas listas de atalhos
- **Esquema que não fechava e piscava** (bug reportado pelo
  Erick): o botão **Esquema** da barra, sem arquivo carregado,
  sempre reabria o seletor em vez de fechar a janela; o `Esc`
  não fechava o esquema; segurar `E` alternava sem parar
  (auto-repeat); e redesenhar a mesma página/escala apagava o
  canvas do PDF a cada resize/sincronização, piscando em
  branco. Agora o botão alterna fechar/abrir, `Esc` volta p/
  só a placa, `E` ignora auto-repeat e render/sync/destaques
  repetidos são deduplicados sem limpar o canvas
- Auditoria da rodada: suíte completa verde, smoke no Electron
  com a placa demo e o `.tvw` real do ThinkPad (4.463
  componentes), sem erro de console da página; ícone vigente é
  o que o Erick mandou (`desktop/build/icon.png`)
- Versão desktop 25.21.0 (numeração menor: …, 25.19, 25.20, 25.21)

### v25.20 (caminho elétrico entre dois pontos + calculadora de bancada)
- **Janela 🧭 Caminho** na barra (tecla `Z`, menus
  Exibir/Ferramentas): ponto A/B por rede, componente ou
  componente.pino, com botões "A/B = seleção atual", inverter,
  recentes salvos por placa e exportação TXT
- **Grafo elétrico do arquivo** (`js/route.js`, Dijkstra): pontes DC
  (fusível, indutor/ferrite, jumper 0 Ω, shunt) custam menos,
  resistor entra com o valor somado em série (`4R7`, `10K`, código
  SMD), capacitor/cristal bloqueia DC e diodo/MOSFET/CI só com a
  opção "atravessar semicondutor", rotulado como barreira — sem
  caminho DC, o app avisa se só existe via semicondutor
- **Veredito de bancada**: mesma rede / continuidade / resistor no
  meio (com a resistência esperada no multímetro) / barreira, com
  **caminhos alternativos** e cada elo clicável p/ selecionar a peça
- **Desenho na placa**: linha tracejada ciano numerada ligando os
  pinos de cada elo (verde = partida, vermelho = chegada) nos temas
  clássico e PCB, com enquadramento automático do caminho
- **Calculadora de bancada** na mesma janela: injeção de tensão em
  rail em curto (corrente sem/com limite da fonte, potência, risco,
  tensão p/ começar e conselhos; botão usa os volts esperados do
  rail de destino), divisor de feedback FB (Vout e resistor p/
  alvo) e série/paralelo de resistores

### v25.19 (diagnóstico por sintoma + ordem de serviço/laudo)
- **Janela 🩺 Diagnóstico + OS** na barra de ferramentas (tecla
  `Q`, menus Exibir/Ferramentas, padrão das outras janelas:
  arrasta, redimensiona, layout salvo, contagem de passos no título)
- **12 sintomas** com roteiro em ordem de bancada: não liga, curto
  na entrada/fonte desarma, liga sem vídeo, liga e desliga, não
  carrega/bateria, Wi-Fi/Bluetooth, USB/USB-C, áudio, SSD/HD,
  teclado/touchpad, tela/backlight e rede cabeada
- Cada passo casa com **esta placa**: redes reais encontradas pelo
  nome (clique destaca a rede), peças principais do setor envolvido
  (clique seleciona; botão 🗺️ destaca o setor inteiro) e a medição
  já registrada na Bancada p/ aquela rede; rede não identificada é
  dita como tal, sem inventar ponto de medição
- **✓ OK / ✕ falha / – pular** por passo, com valor lido e nota,
  barra de progresso, próximo passo destacado e veredito cauteloso
  (“a sequência parou no passo N”); tudo **salvo por placa** e por
  sintoma, sem apagar o roteiro ao trocar de sintoma
- **Ficha da ordem de serviço** na mesma janela: OS, cliente,
  aparelho, série, status (recebido → entregue), defeito relatado,
  orçamento e conclusão — salva por placa
- **Saídas prontas**: laudo completo em TXT (ficha + roteiro com
  resultados + medições + notas + lista de troca + conclusão),
  laudo em HTML p/ **imprimir/salvar em PDF** e **resumo curto p/
  cliente** (copiar e colar no WhatsApp, sem jargão de rede)
- Lógica pura em `js/diagnosis.js` + `test/diagnosis.test.js`
- Versão desktop 25.19.0 (numeração menor: …, 25.17, 25.18, 25.19)

### v25.18 (setores da placa: quem faz o quê)
- **Pedido do Erick** (p/ um amigo): saber quais setores são
  responsáveis por quais funcionamentos da placa
- **Janela 🗺️ Setores da placa** na barra de ferramentas
  (tecla `O`/`9`, menus Exibir/Ferramentas, padrão das outras
  janelas: arrasta, redimensiona, layout salvo)
- **17 setores funcionais inferidos** das redes dos pinos, do
  valor/referência e da posição: entrada/carregador, primárias
  3V/5V, CPU/VCORE, vídeo (GPU/iGPU), memória, PCH/chipset,
  EC/SIO, BIOS/SPI, áudio, rede, sem fio, USB/USB-C, HDMI/tela
  (eDP/LVDS), bateria, ventilador/térmico, teclado/touchpad e
  armazenamento — com os nomes reais de cada fabricante
  (VCC3M/VCC5M da Lenovo, VINT20/VSYS do carregador, MBAT_PWR…)
  e conflitos resolvidos (carregador × bateria, GPU × HDMI,
  EC × PCH; quem só consome o rail não vira o setor que gera)
- **Clicar num setor destaca as peças dele na placa** na cor do
  setor, enquadra a região e mostra: o que faz, sintoma típico,
  onde medir primeiro, peças principais (clique seleciona),
  rails e sinais (clique destaca a rede), evidências, confiança
  e cobertura da classificação; setores não detectados são
  listados como tal; exportação em TXT
- **Inferido, marcado como tal** — guia de localização, não
  substitui o esquema. No `.tvw` do ThinkPad T14 do Erick:
  17/17 setores detectados, ~25% das 4.463 peças classificadas
  (o resto é passivo genérico sem assinatura)
- Lógica pura em `js/sectors.js` + `test/sectors.test.js`
- Versão desktop 25.18.0 (numeração menor: …, 25.16, 25.17, 25.18)

### v25.17 (esquema elétrico sincronizado com o boardview)
- **Pedido do Erick**: "se você tiver o esquema eletrico você
  conseguir alternar entre os dois ou dividir a tela entre os
  dois, ou quando selecionar o componente no bdv já selecionar
  no esquema eletrico também"
- **Três modos de tela** no palco: só placa, **tela dividida**
  placa | esquema com **divisor arrastável** (proporção salva) e
  só esquema — botão **Esquema** na barra, tecla `E` alterna,
  `Shift+E` abre o PDF, menus Arquivo/Exibir/Ferramentas
- **Abrir esquema**: PDF (inclusive protegido por senha, pede a
  senha) ou imagem (PNG/JPG/WebP/GIF/BMP), pelo botão, arrastando
  p/ o painel ou soltando **boardview + PDF juntos** na janela;
  sem esquema, o painel explica como abrir
- **Sincronização placa → esquema**: selecionar componente, pino
  ou rede procura a referência na camada de texto de **todas as
  páginas** (índice em segundo plano), destaca as ocorrências,
  centraliza e mostra contador com ‹ › p/ navegar; variantes de
  rail casam (`+3V3` acha `3.3V`), fronteira respeitada
  (`PU4103` não casa `PU41030`), referência quebrada em dois
  textos vizinhos (`PU` + `4104`) também casa; caixa
  **seguir seleção** desliga quando não quiser
- **Esquema → placa**: clicar numa referência/rede no PDF (ou no
  destaque) seleciona o componente/rede no boardview
- **Busca de texto** no esquema, zoom com a roda no cursor,
  pan arrastando, páginas ‹ ›/número, enquadrar; PDF desenhado
  pelo **pdf.js embutido local** (`js/vendor/pdfjs/`, build
  legacy p/ o Chromium do Electron, Apache-2.0, ~1,9 MB só
  carregados ao abrir o primeiro esquema, sem CDN/rede)
- **Limites honestos**: PDF escaneado sem camada de texto e
  imagem abrem com zoom/pan, sem busca/sincronização (o app
  avisa); fontes não embutidas e imagens JBIG2/JPEG2000 podem
  renderizar com fallback do pdf.js
- Exemplo `examples/esquema-exemplo.pdf` (2 páginas) + lógica
  pura em `js/schematic.js` e `test/schematic.test.js`
- Versão desktop 25.17.0 (numeração menor: …, 25.15, 25.16, 25.17)

### v25.16 (modelos compatíveis com a placa)
- **Janela 🧩 Modelos compatíveis** na barra de ferramentas
  (tecla `J`, menu Exibir/Ferramentas, no padrão das outras
  janelas: arrasta, redimensiona, layout salvo), pedido do Erick
- **Identidade pelo nome do arquivo**: marca (inclusive pela
  série: ThinkPad→Lenovo, Aspire→Acer…), OEM (LCFC, Compal,
  Quanta, Wistron, Inventec, Pegatron…) e códigos de placa
  (`JT4C0/JT6C0/JP4C0/JP6C0`, `LA-xxxxP`, `NM-Xnnn`, `DA0...`,
  `820-nnnnn`, `BA41-nnnnn`, `6050A...`, `MS-xxxx`, `nnnnn-nL`,
  desktop `H81M-E`…) e modelos citados (inclusive irmão sem
  repetir a série: “ThinkPad T14 Gen 3 T16 Gen 1”)
- **Fontes cruzadas, sem inventar**: modelo do próprio arquivo
  (✔ confirmado), **biblioteca local** com código igual (✔ mesma
  placa) ou código da mesma família (? inferido, com aviso de
  conferir antes de trocar), **busca online pública** pelo código
  no Archive.org + GitHub (◐ provável: título com o código não é
  prova) e **cadastro manual** do Erick (★, manda em tudo)
- **Adicionar/corrigir**: adicionar modelo + nota, esconder
  resultado errado e mostrar de volta, remover do cadastro —
  salvo por placa no navegador (chave pelo código), exporta TXT
- Lógica pura em `js/compat.js` + `test/compat.test.js` (arquivo
  real do ThinkPad T14/T16, códigos por marca/OEM, família,
  fontes/confiança, cadastro e parsers online)
- Versão desktop 25.16.0 (numeração menor: …, 25.14, 25.15, 25.16)

### v25.15 (procura online de boardview refeita)
- **Diagnóstico do que quebrava** (pedido do Erick: “a procura
  online tenta melhorar”): (1) AcervoFS só era varrido pela
  listagem da marca (12 páginas) — código sem marca ou fora das
  primeiras páginas nunca aparecia; (2) GitHub gastava a cota
  pública (60/h por IP, já esgotada no teste) com busca de código
  que exige login + até 7 árvores por busca, e a ponte desktop
  escondia os cabeçalhos de cota, então o 403 virava erro genérico;
  (3) fonte travada travava a busca toda; (4) .tvw/.zip do
  Enginerys eram filtrados e sumiam; (5) Archive.org buscava texto
  livre e não achava pelo código
- **Correções**: AcervoFS pela **busca do site** com variantes
  (`LA-9981P`, `LA9981P`, marca+código; listagem só p/ busca de
  marca), Enginerys/Archive.org/GitHub também por variantes,
  GitHub **sem busca de código**, cache de 6h e no máximo
  acervo-índice + 3 árvores, **timeout de 20s por fonte**,
  resultado com **resumo por fonte** e erro claro de cada uma,
  download conferido (HTML de verificação vira erro, nome do
  `content-disposition` aproveitado), compactado marcado e
  **salvar na biblioteca local ao baixar** (caixinha, padrão
  ligada) abrindo direto em seguida. Conferido nas fontes reais:
  `LA-9981P` (AcervoFS 2 diretos + Enginerys), `NM-A271` (.tvw),
  `ASUS H81M-E` (AcervoFS .fz) e download direto do Archive.org
  (`LAB551P_R10.bdv`, 592 KB); AcervoFS continua 403 no fetch
  comum e baixa pelo fluxo do navegador no desktop, sem contornar
  a verificação
- Testes novos em `test/file-search.test.js` (19 no arquivo:
  variantes, cache do GitHub, timeout por fonte, .tvw/.zip,
  download-HTML, Archive.org por título/fora do ar); smoke no
  Electron com busca real de `LA-9981P` dentro do app (30
  arquivos, resumo por fonte e caixinha da biblioteca na tela,
  screenshot conferido, sem erro de console) — a ponte desktop
  passou a usar o fetch da sessão do Chromium (proxy do sistema
  e cookies), pois o fetch do Node falhava atrás de proxy
- Versão desktop 25.15.0 (numeração menor: …, 25.13, 25.14, 25.15)

### v25.14 (biblioteca local de boardviews + Navegador enxuto)
- **Biblioteca local** (pedido do Erick: procurar boardview nas
  fontes “não funciona”, melhor “criar uma pasta com todos os
  boardviews disponíveis”): janela própria **📚 Biblioteca** na
  barra de ferramentas (`Ctrl+Shift+L`, também no menu Arquivo).
  No desktop, pasta do usuário (padrão
  `Documentos/BoardViewerPlus/Boardviews`, escolhível e lembrada
  em `userData/library.json`) varrida **recursiva** (subpastas por
  marca, teto de 5.000 arquivos/8 níveis, ocultas fora) só com
  extensões suportadas; busca por nome/modelo **sem acento nem
  separador** (“la 9981” acha `LA-9981P.brd`), formato/tamanho/
  pasta em cada linha e **clique abre** pelo mesmo caminho do
  arquivo local. **Arrastar p/ janela ou “Adicionar arquivos…”**
  copia p/ pasta sem sobrescrever (repetido vira “(2)”); botões
  **Escolher pasta…**, **Abrir a pasta** e **Baixar das fontes
  públicas…**, e cada resultado da busca pública ganhou
  **“Salvar na biblioteca”**. Todo caminho é conferido no
  processo principal p/ ficar dentro da pasta. Nenhum boardview
  de terceiro embutido — a pasta é do usuário. No navegador,
  biblioteca da sessão (arrastar/buscar/abrir)
- **Navegador desafogado**: saíram as abas Aliment./Bancada/
  Notas/Comparar/Auditoria (screenshot do Erick com o painel
  lotado) — ficaram **busca + Componentes/Redes**; as funções
  vivem nas janelas da barra (v25.13) e as contagens foram p/
  título de cada janela
- Novo `js/library.js` (lógica pura + janela injetada) +
  `test/library.test.js` (29 verificações); IPC
  `bv:library-*` no desktop; smoke no Electron com pasta de
  mentira (listou subpastas, PDF fora, filtro “la 9981”, clique
  abriu o `.brd`, importar copiou p/ pasta, Navegador só com
  Componentes/Redes) com screenshot conferido, sem erro de
  console
- Versão desktop 25.14.0 (numeração menor: …, 25.12, 25.13, 25.14)

### v25.13 (janelas de ferramentas na barra)
- **Reorganização da interface** (pedido do Erick: “não seria
  melhor todas as opções estarem em janelas diferentes na barra
  de ferramentas, em vez de só colocadas no inspetor e tals?”):
  Alimentações, Bancada (Modo Sonda/sequência de partida/
  caça-curto/medições/lista de troca), Notas, Comparar,
  Auditoria e Inspetor (ficha/volts/pinos) viram **janelas
  flutuantes próprias**, com **botão com ícone e dica na barra
  de ferramentas** (aceso enquanto a janela está aberta),
  também em **Exibir → Janela: …** e nas antigas abas do
  Navegador, que viraram lançadores
- Janela **arrastável pelo título** (duplo clique restaura),
  **redimensionável pelo canto**, fecha no ×, no botão da barra
  ou com **`Esc`** (a da frente primeiro); **várias abertas ao
  mesmo tempo**, cada uma com lista e filtro próprios
  (`renderListInto`), atualizando juntas — sem apagar texto
  sendo digitado dentro da janela. **Layout salvo** no navegador
  (aberta/fechada, posição, tamanho, ordem) e restaurado ao
  abrir; tela pequena **limita a exibição** sem encolher o
  tamanho salvo. **Exibir → Restaurar janelas** volta ao padrão
- O Inspetor é o **mesmo painel** de sempre: aberto em janela,
  ele mora nela (o painel direito mostra como trazer de volta);
  fechando, volta p/ o painel sem perder estado. Navegador
  ganhou botão próprio na barra; Procurar/Exportar/
  Configurações seguem como janelas modais com botão na barra.
  Atalhos preservados: `B`/`V`/`U`/`3`–`7` abrem a janela, `I`
  alterna a do Inspetor, `P` continua pintando todos os rails
- Novo `js/windows.js` (lógica pura: registro das janelas,
  cascata, limites na tela, saneamento do layout salvo) +
  `test/windows.test.js`; smoke no Electron (abrir 3 janelas
  pela barra, arrastar a Bancada, Inspetor ida/volta, layout
  restaurado ao reabrir, `Esc` fecha a da frente, tela de
  420px sem vazar) com screenshot conferido, sem erro de console
- Versão desktop 25.13.0 (numeração menor: …, 25.11, 25.12, 25.13)

### v25.12 (formato .tvw Tebo-ICT: Lenovo/LCFC)
- **Parser TVW original** em `js/parser.js` (`parseTVW`): binário
  little-endian multicamada do Tebo-ICT View, comum em placas
  **Lenovo/LCFC** recentes (e Gigabyte) — pedido do Erick com o
  arquivo real do **ThinkPad T14 Gen 3 / T16 Gen 1 (LCFC
  JT4C0/JT6C0/JP4C0/JP6C0)**, que não abria
- Lê cabeçalho (strings Pascal ofuscadas por cifra dependente da
  posição: “Tebo-ictview files.”, cliente “LianBao”, data), as
  **20 camadas** (silk/mask/TOP/internas/BOTTOM/furação/OUTLINE/
  assembly/place-bound) com tabela de formas D-code e
  pads/linhas/arcos/superfícies, tabela de **2.787 redes**,
  registro de probes/fixtures (pulado com a estrutura certa) e
  **4.463 componentes / 13.156 pinos** com valor, pacote,
  rotação, lado (índice da camada: tipo 1=TOP, 2=BOTTOM) e rede
  de cada pino pelo elo `handle/8` → pad → rede; **contorno
  real** encadeado dos 413 segmentos da camada OUTLINE
  (263,5 × 142,3 mm); coordenadas em centésimos de mil
  convertidas p/ µm (medir em mm). Sem compressão nem chave de
  fabricante — só a ofuscação do cabeçalho. Estrutura conferida
  no eagleview de Pavel Kovalenko (MIT)
- **Detecção** por extensão `.tvw` e por conteúdo (renomeado
  abre igual); filtro de abrir do navegador/desktop, associação
  de arquivos e busca de boardview ganharam `.tvw`
- Testes em `test/parser.test.js`: TVW sintético mínimo
  (componente/pinos/redes/contorno/sniff/truncado) + arquivo real
  do Erick quando presente (contagens e pinagem do PU0701)
  + smoke no Electron abrindo o arquivo real
- Versão desktop 25.12.0 (numeração menor: …, 25.10, 25.11, 25.12)

### v25.11 (Modo Sonda: papéis dos pinos, melhor ponto e fila guiada)
- Novo `js/probe.js` (lógica pura, sem DOM): **papel de cada pino**
  inferido pelo nome da rede — GND, entrada, VCC, enable, gate
  alto/baixo, PHASE/SW, BOOT, saída/rail, feedback, sense de
  corrente, PGOOD, reset, clock, dados, proteção, NC — com ordem de
  conferir, **como medir** (volts/diodo/continuidade/osciloscópio/
  frequência), esperado e dica de bancada; **mapa da peça** com
  resumo de papéis, detecção de regulador e aviso do que falta no
  arquivo (sem GND/EN/FB/PGOOD identificados)
- **Melhor ponto de sonda** por rede: test point primeiro, depois
  pad de capacitor/resistor, conector, indutor, diodo/MOSFET e só
  então pino de CI, preferindo o lado visível da placa, com o
  motivo de cada ponto
- **Fila guiada de medição** na Bancada (atalho `Y`): pelos pinos
  do componente, pelos rails principais ou pelos pontos de uma
  rede; ponto atual em destaque com papel/esperado/dica, campo do
  valor lido, **OK/falha/pular**, progresso, localização na placa,
  fila salva por placa no navegador e roteiro em TXT (com a
  primeira falha apontada). O valor lido também entra no registro
  de medições; leitura em modo diodo ganha avaliação (curto
  provável × queda típica)
- Inspetor: seção **🎯 Papéis dos pinos** da peça selecionada
  (chips clicáveis por pino + botão Medir peça) e **📍 Melhor ponto
  p/ medir** da rede selecionada (★ no melhor, fila num clique)
- Testes em `test/probe.test.js` (papéis, mapa/faltas, ranking de
  pontos, fila/progresso/exportação, faixas de diodo) + smoke de
  interface no Electron (Bancada → fila dos rails → marcar OK
  avança; Inspetor mostra os papéis)
- Versão desktop 25.11.0 (numeração menor: …, 25.09, 25.10, 25.11)

### v25.10 (atualização automática / launcher)
- **⬆️ Checagem ao abrir + botão manual** (pedido do Erick:
  “consegue adicionar o launcher para atualizar
  automaticamente?”): ao abrir, o app lê a **Release mais
  recente** de `ErickCristianDev/BoardViewerPlus` na API pública
  do GitHub (sem login), compara a versão (numeração menor:
  25.10 > 25.09) e, havendo nova, mostra **banner discreto** no
  rodapé com a versão, botão **Baixar atualização**, **Ver
  release** e × p/ dispensar. **Ajuda → Verificar
  atualizações…** (menu da página e menu nativo do desktop) e
  **Configurações → Atualizações → Verificar agora** checam na
  hora, com retorno de “já está na mais recente”/sem conexão.
  **Configurações → Atualizações → Verificar atualizações ao
  abrir** (preferência `autoUpdate`, padrão ligada) desliga a
  checagem automática. **Offline não quebra nada**: a checagem
  automática falha em silêncio
- **Download do pacote certo, honesto por sistema**
  (`js/update.js` lógica pura + processo principal): **AppImage**
  baixa com progresso, **substitui o próprio arquivo**
  (permissão 755) e oferece **Reiniciar** já na versão nova —
  atualização de verdade. **Windows portable** baixa o .exe novo
  ao lado/Downloads e mostra na pasta p/ fechar e abrir o novo.
  **.deb/.rpm** (distro detectada pelo `/etc/os-release`) baixam
  e abrem o instalador do sistema, com o comando
  `sudo apt/dnf install` de reserva na orientação. **Flatpak**
  orienta `flatpak update`. Na **web**, baixa pelo navegador.
  Só aceita asset da release do próprio repositório
  (github.com/ErickCristianDev/BoardViewerPlus), com conferência
  de tamanho do download
- **Por que não electron-updater**: ele exige `latest.yml`
  publicado junto de cada release e não cobre Windows portable
  nem .deb/.rpm — as releases deste projeto são manuais, então o
  launcher próprio cobre todos os pacotes. A config `publish`
  (GitHub) entrou no `desktop/package.json` p/ os builds
  conhecerem a origem das releases
- Testes em `test/update.test.js` (versão 25.10 > 25.09, release
  saneada/host estranho descartado, pacote por sistema,
  avaliação) + suíte completa + smoke no Electron (banner com
  release injetada, menu Ajuda, preferência salva, offline
  silencioso) sem erro de console da página
- Versão desktop 25.10.0 (numeração menor: 25.01, 25.02, 25.03,
  25.04, 25.05, 25.06, 25.07, 25.08, 25.09, 25.10…)

### v25.09 (volts esperados em cada peça)
- **⚡ Etiqueta de volts junto da peça** (pedido do Erick: “deixar
  em cada peça quantos volts tem que se ter”): caixinha âmbar logo
  abaixo do corpo com as tensões distintas dos pinos, maior
  primeiro (`⚡ 19V · 5V · 3,3V · 0V`), desenhada numa passada
  depois dos pinos p/ ficar legível, em coordenadas de tela (não
  gira de cabeça p/ baixo), outro lado apagado e selecionada com
  borda da cor de seleção. **LOD** (`BoardVolts.labelFont`): some
  quando a peça fica pequena na tela (placa com >9 mil pinos exige
  peça maior ainda), selecionada sempre mostra
- **Inferência honesta pelo nome da rede** (`js/volts.js`, lógica
  pura): `+3V3`/`3VALW`/`3VSB`/`VREG3` = 3,3 V, `+5V`/`5VALW`/
  `VREG5` = 5 V, `+1V8`/`1V05`/`+12V`/`-12V`/`VIN_19V` pelo número
  do nome, `GND` = 0 V, `VIN` sem número = ≈19–20 V (conferir a
  fonte), `B+`/`PPBUS`/`DCBATOUT` = tensão do sistema sem número
  inventado, sinal de controle (EN/PGOOD/PLTRST#/ACOK, via
  `js/signals.js`) = nível lógico ≈3,3 V com ativo/repouso,
  feedback ≈0,6–0,8 V, clock/PWM/SMBus = esperado do sinal.
  `EN_3V`/`5V_PG` não viram rail; `VCC_GFXCORE`/`VCORE`/`VCC`
  mostram “alimentação sem tensão no nome — conferir
  esquema/modelo”, sem fingir valor. Sinal lógico só entra no
  resumo da etiqueta quando a peça não tem rail/GND conhecido
- **Liga/desliga nos dois lugares**: **Exibir → ⚡ Volts em cada
  peça** e **Configurações → Desenho da placa → ⚡ Volts em cada
  peça** (preferência `showVolts`, padrão ligada, salva no
  navegador, sincronizada); vale p/ Peças Clássico e Realista e
  p/ tema clássico e temas PCB
- **Inspetor pino a pino**: tabela **Pin | Netname | Volts
  esperados** (valor colorido por tipo, título explicando a
  inferência), resumo “⚡ Volts esperados nesta peça” no topo do
  componente e volts também na vista de rede e de pino solto, com
  o aviso de que é inferido pelo nome da rede, não o esquema
  oficial
- Testes em `test/volts.test.js` (rails/standby/VREG, entrada e
  B+ sem inventar, sinal × rail, resumo por peça incl. PU4103/
  PC4113 e GFXCORE, pino a pino, LOD) + suíte completa + smoke
  no Electron com screenshot conferido nos dois
  estilos/temas (etiquetas legíveis, Inspetor do PU4 com
  19V/5V/3,3V/0V, liga/desliga e preferência salva) sem erro de
  console da página
- Versão desktop 25.9.0 (numeração menor: 25.01, 25.02, 25.03,
  25.04, 25.05, 25.06, 25.07, 25.08, 25.09…)

### v25.08 (peças: clássico × realista)
- **🎛️ Dois estilos de desenho de peça, separados** (pedido do
  Erick, que gosta dos dois): preferência `partStyle`
  (`BoardViewMath.sanitizePartStyle` em `js/view.js`, salva nas
  preferências do navegador) — **Clássico** restaura o desenho
  anterior estilo BoardViewer (só o **contorno fino** do footprint,
  **pinos em círculo vazado com número** dentro, selecionado
  vermelho cheio, **nome cinza grande** ocupando o corpo atrás dos
  círculos) e **Realista** mantém o corpo proporcional com
  terminais metálicos, faixa do cátodo e polaridade da v25.04
- **Seletor claro nos dois lugares**: **Exibir → Peças: Clássico
  (BoardViewer) / Peças: Realista (corpo e terminais)** com ✓ no
  ativo, e **Configurações → Desenho da placa → Estilo das peças**
  (Clássico/Realista, com explicação) — os dois sincronizados,
  aplicam **na hora sem recarregar** e persistem entre sessões.
  Padrão Realista (não muda nada p/ quem já usa); valor salvo
  estranho cai no Realista
- **Vale p/ clássico e temas**: no tema preto o clássico é o
  anterior puro; nos temas PCB (verde/azul/preta/vermelha/roxa) o
  clássico desenha contorno fino + nome cinza grande sobre a placa
  colorida e os pinos viram círculo vazado com número (antes eram
  pads metálicos), enquanto o realista segue com corpo + pads
- Nome clássico dimensionado pelo corpo inteiro
  (`labelLayout(..., 'classic')`: ex. R8625 ~190×75px ganha fonte
  ~38px, contra ~17px do nome confinado entre terminais do
  realista), girando junto do eixo comprido e com o mesmo LOD
  (longe some, selecionado sempre aparece)
- Testes em `test/view.test.js` (sanitize, nome clássico grande ×
  realista confinado, vertical estreito, LOD, compatibilidade sem
  style) + suíte completa + smoke no Electron com screenshot dos
  dois estilos conferidos no tema clássico e no verde (menu ✓,
  Configurações sincronizadas, preferência salva) sem erro de
  console
- Versão desktop 25.8.0 (numeração menor: 25.01, 25.02, 25.03,
  25.04, 25.05, 25.06, 25.07, 25.08…)

### v25.07 (continuidade real, assinatura de pinagem e placa boa)
- **🔗 Continuidade real + isolar o curto** (`js/lab.js`, lógica
  pura): pontes DC detectadas por nome/valor — jumper/`0R`, fusível
  (F/PF), ferrite bead (FB), indutor (L/PL, confiança média), shunt
  (`0R01`/`R005`/`10mΩ`) e resistor série ≤2,2 Ω — com **grupos de
  redes equivalentes** (union-find), **caminho só por pontes** entre
  duas redes e **plano de isolamento** do rail em curto: levantar
  fusível/jumper/bead/indutor na ordem, medindo resistência p/ GND
  dos dois lados (indutor levantado separa conversor da carga).
  Resistor alto e capacitor não viram ponte; sem valor no arquivo,
  nada é inventado
- **🔗 Mesmo ponto DC no Inspetor**: clicar numa rede que conduz
  p/ outra mostra as redes equivalentes e as pontes clicáveis
  (nome, tipo, valor, redes ligadas e a nota de bancada)
- **🧬 Assinatura de pinagem na Bancada**: busca por redes dos pinos
  — `1=GND 2=+3V3 8p` (pino exato + nº de pinos), `GND +5V EN`
  (algum pino), `!rede` (nenhum pino), `~trecho` (contém), `+5V*`
  (prefixo) — ranqueada pelo encaixe mais justo, com os pinos que
  bateram e clique p/ localizar; botão copia a **assinatura do
  componente selecionado** p/ achar o mesmo encaixe em outra placa
- **🩺 Placa boa de referência**: importar valores de uma placa boa
  colando o TXT de medições exportado pelo app, CSV `rede;valor`,
  `rede = valor` ou linhas de pino (`PU1.6 = 0,45 diodo`); linhas
  não entendidas são contadas, não inventadas. Referência salva
  **por placa** no navegador, botão p/ transformar as medições
  atuais em referência (comparar depois do reparo) e comparação
  automática com as medições desta placa — divergente primeiro,
  tolerâncias de bancada (tensão ±10% mín. 0,1 V; diodo ±0,08 V;
  resistência razão 0,5–2× com curto novo destacado; OL × OL),
  clique localiza rede/pino p/ medir o que falta, exportação
  TXT e cópia da comparação
- Testes em `test/lab.test.js` (ohms `0R`/`R005`/`10mΩ` sem
  confundir com megaohm, pontes/confiança, grupos, caminho só por
  pontes, ordem de isolamento, assinatura com negação/prefixo/
  contém, importação nos 4 formatos, comparação
  igual/divergente/faltando/grandeza trocada) + smoke no Electron
  (Bancada → continuidade/assinatura/placa boa → importar
  referência) sem erro de console
- Versão desktop 25.7.0 (numeração menor: 25.01, 25.02, 25.03,
  25.04, 25.05, 25.06, 25.07…)

### v25.06 (sequência de partida, sinais de controle e plano de medição)
- **🧭 Plano de medição na Bancada** (`js/signals.js`, lógica pura):
  rails e sinais de controle ordenados na sequência de partida
  (entrada → ACIN/ACOK → LED → primárias → botão/EC → proteção →
  enables → PWM/gate/feedback → secundárias → PGOOD → reset →
  clock → BIOS/SPI → SMBus/I2C/wake → térmico), cruzados com o
  registro de medições e o checklist das alimentações
- **Próximo passo + ponto de parada**: barra de progresso, “próximo
  a medir” (passo, esperado, onde medir) e, na primeira falha,
  “a sequência parou aqui” com a causa provável — em vez de medir a
  placa inteira no escuro. Passo clicável localiza na placa; plano
  exportável/copiável em TXT com marcas ✓/✕/~/☐ por etapa
- **📡 Ficha do sinal no Inspetor**: clicar numa rede de sinal
  (ACIN/ACOK, EN, SUSP#/SUSC#, PGOOD, PLTRST#/RSMRST#, clock,
  SPI/BIOS, SMBus/I2C, PWM/UGATE/LGATE, PHASE/BOOT, FB, PROCHOT#,
  FAN…) mostra função, nível ativo (incl. convenção `#`), esperado,
  o que a ausência indica e dica de medição; **sinais vizinhos** dos
  mesmos componentes p/ seguir a cadeia e botão **📟 Medir** que
  abre a Bancada já no sinal
- **Medição avaliada pelo sinal**: registrar tensão num sinal usa a
  régua dele (ativo/inativo, reset liberado/preso, proteção ativa,
  nível intermediário suspeito; pulso/analógico avisa que o
  multímetro em DC não confirma) e alimenta o plano na hora
- Testes em `test/signals.test.js` (classificação sem falso
  positivo tipo `CENTER`, ordem da sequência, vizinhos, avaliação,
  plano/próximo passo/exportação) + smoke no Electron (Bancada →
  plano → passo ACOK → ficha do sinal → medir 0 V → passo marcado
  ✕) sem erro de console
- Versão desktop 25.6.0 (numeração menor: 25.01, 25.02, 25.03,
  25.04, 25.05, 25.06…)

### v25.05 (ficha técnica, substitutos e lista de troca/compra)
- **🧾 Ficha técnica no Inspetor** (`js/parts.js`, lógica pura):
  valor decodificado do arquivo — resistor (`10k`, `4R7`, `4k7`,
  `0R01`, tolerância/potência incl. `1/4W`), capacitor (`10uF/25V`,
  `100nF X7R`, polarizado), indutor, fusível (A/V), cristal (MHz),
  diodo/LED (Schottky/zener/TVS) e modelo de CI/MOSFET; código SMD
  impresso (`103` = 10 kΩ, `104` = 100 nF) mostrado como
  possibilidade, sem confundir com o valor do BOM
- **Encapsulamento honesto**: pacote do arquivo quando existe
  (`C_0603` reconhecido); senão estimado pelas dimensões/passo dos
  pinos (chip 0201–2512, SOT-23, SOIC/QFN/TSSOP pelo passo), sempre
  rotulado “estimado” com dimensões em mm quando o formato tem
  escala — e a **especificação p/ comprar** montada a partir disso
- **📟 Como testar**: guia por tipo de peça com as redes reais da
  placa (capacitor em rail × GND, diodo interno dreno–source do
  MOSFET, curto na alimentação do CI, continuidade de
  fusível/conector/chave, oscilação do cristal), com o esperado e
  o cuidado do caminho em paralelo na placa
- **♻️ Substitutos nesta placa**: mesmo tipo + valor (incl. pelo
  código SMD) + nº de pinos, ranqueados por pacote/tamanho, com
  **aviso e penalidade** p/ tensão ou potência menor que a original
  e polaridade diferente; clique localiza o doador
- **🛒 Lista de troca/compra por placa**: `Shift+T` ou botão na
  ficha marca a peça; fica salva no navegador, aparece na aba
  **Bancada** agrupada por especificação (ex.: `2× capacitor ·
  10 µF · ≥25 V · 0805 [C1, C2]`), com exportar **TXT/CSV**,
  copiar e limpar; clique localiza, × remove
- Testes em `test/parts.test.js` (decodificação, pacote, guia,
  substitutos, lista) + smoke no Electron (selecionar C1 → ficha →
  marcar p/ troca → lista na Bancada) sem erro de console
- Versão desktop 25.5.0 (numeração menor: 25.01, 25.02, 25.03,
  25.04, 25.05…)

### v25.04 (componentes realistas: corpo + terminais, nome no centro)
- **Corpo por tipo de peça** (clássico e temas PCB), inferido pelo
  prefixo + nº de pinos em `BoardViewMath.componentKind`
  (`js/view.js`): resistor/capacitor/diodo/LED/indutor/fusível de
  2 pinos com **corpo proporcional no centro e terminais metálicos
  nas pontas**, centrados nos pinos reais do arquivo; capacitor
  cerâmico em tom cerâmico, **polarizado só com pista no arquivo**
  (EC/TC/PC ou valor/tipo tântalo/eletrolítico) com faixa e “+”,
  **diodo com faixa do cátodo** (pino K/1), indutor com voltas,
  **CI/transistor com corpo recuado, leads até os pinos e marca do
  pino 1** (pino “1”/“A1”), **conector com carcaça/cavidade/
  contatos**, cristal como lata metálica com costura, chave com
  atuador e test point em anel. Sem inventar polaridade/função que
  o arquivo não diz
- **Nome legível sem ficar atrás dos pinos**: `labelLayout` recebe o
  comprimento livre do centro do corpo (descontados terminais e
  faixa de cátodo/polaridade, com leve deslocamento p/ longe da
  faixa) e confina o texto ali — o nome gigante do selecionado que
  nascia atrás dos círculos dos pinos acabou; cor do nome contrasta
  com o corpo (escura no cerâmico/cristal, clara no corpo escuro)
- **Desempenho/LOD**: longe (ou placa com >9 mil pinos em zoom
  médio) o corpo simplifica p/ contorno/preenchimento de antes;
  perto usa preenchimentos planos (sem gradiente por peça), índice
  de pinos por componente cacheado ao abrir a placa
- Testes de classificação/polaridade/LOD/nome confinado em
  `test/view.test.js`; smoke no Electron com placa sintética no
  zoom da foto do Erick (R8625/R8617/C8740 + PC12/D7/PL3/PU4/PQ9/
  CN2/Y1/EC4) no clássico, girada 90° e no tema verde, sem erro de
  console
- Versão desktop 25.4.0 (numeração menor: 25.01, 25.02, 25.03, 25.04…)

### v25.03 (navegação de bancada: histórico, favoritos, próximos, copiar)
- **Histórico de seleção estilo navegador**: toda seleção
  (componente, pino ou rede) entra na pilha; botões ←/→ no
  cabeçalho do Navegador e `Alt+←`/`Alt+→` voltam/avançam sem
  poluir a pilha, nova seleção corta o “avançar”, teto de 100
  entradas e pilha limpa ao abrir outra placa
- **Favoritos ★ por placa**: `H`, estrela no Navegador ou botão no
  Inspetor favorita o componente/rede selecionado; faixa de
  atalhos acima da lista (clique localiza, × remove), salvo por
  placa no navegador (`localStorage`), igual às notas
- **📍 Perto daqui**: no Inspetor, componentes ao redor do ponto
  selecionado ordenados pelo pino mais perto, com distância real
  no formato (mm quando a escala é conhecida; “un.” honesto quando
  não é), raio 5/15/30 mm, mesmo lado por padrão + opção “outro
  lado”, chip clicável com valor, pino/rede mais perto no título
- **⧉ Copiar pinout / Copiar rede**: texto ordenado (pino 1, 2, …,
  10) pronto p/ colar, com reserva p/ navegadores sem Clipboard API
- Lógica pura em `js/nav.js` + `test/nav.test.js`; smoke de
  interface no Electron (selecionar → próximos/copiar → favoritar
  com `H` → voltar/avançar) sem erro de console
- Versão desktop 25.3.0 (numeração menor: 25.01, 25.02, 25.03…)

### v27 (ajuste das janelas/painéis estilo navegador)
- **Painéis redimensionáveis arrastando a borda**: Navegador
  (180–520px) e Inspetor (200–560px) com alça na divisa (hover
  acende, cursor `col-resize`, toque também), **duplo clique** =
  largura padrão, `←`/`→` com a alça focada ajusta pelo teclado
  (`Shift` = passo maior). A placa redesenha durante o arrasto e a
  largura **fica salva** nas preferências (sliders das
  Configurações sincronizados, faixa ampliada)
- **Recolher/expandir**: botão no cabeçalho recolhe; painel
  recolhido mostra **botãozinho na borda da janela** p/ reabrir;
  aberto/fechado salvo entre sessões; **Exibir → Restaurar layout
  dos painéis** volta larguras e visibilidade ao padrão
- **Janela pequena sem quebrar**: ≤980px o Navegador vira gaveta
  sobre a placa e ≤680px o Inspetor também (botões de borda abrem,
  `Esc` fecha); a largura efetiva é limitada p/ a placa manter
  pelo menos 320px acoplada / gaveta até 86% da janela, **sem
  alterar a largura salva** — alargou, volta ao tamanho escolhido.
  Coluna fixa de cada área no grid (painel oculto não empurra a
  placa p/ a coluna de largura 0). Lógica pura em `js/layout.js`
  + `test/layout.test.js`
- **Desktop lembra a janela**: tamanho, posição e maximizada
  salvos em `userData/window-state.json` (ao mover/redimensionar/
  maximizar/fechar) e restaurados ao abrir; posição fora de
  qualquer monitor atual é descartada e a janela nasce
  centralizada; mínimo da janela baixou p/ 760×520 (gavetas cuidam
  do resto)
- Versão desktop 27.0.0

### v26 (nomes dos componentes + formatos/desktop/AppImage)
- **Nome do componente pelo eixo comprido** (clássico e temas PCB):
  a regra antiga exigia largura E altura grandes (e zoom > 110%), o
  que apagava o nome de componente estreito e comprido. Agora o nome
  gira junto do corpo (vertical no corpo vertical), fonte mínima
  legível de ~9px, nome ao lado se o corpo é fino demais, some só
  com o eixo comprido < 30px na tela (afastado) e o selecionado
  sempre aparece; decisão pura em `BoardViewMath.labelLayout`
  (`js/view.js`) + testes em `test/view.test.js`
- **Todos os formatos no abrir**: filtro do diálogo/`accept`
  completo (incl. `.356`, `.pho/.art/.gko/.oln` e demais Gerber,
  `.nc/.ncd/.tap/.drd` Excellon, `.f2b`, `.txt` centroid), detecção
  por conteúdo p/ extensão maiúscula/desconhecida/renomeada
  (`.kicad_pcb` com underscore corrigido, CST farejado pela seção
  CPad) e lista única `BoardParser.SUPPORTED_EXTENSIONS`
- **Desktop/AppImage igual ao Windows**: diálogo nativo de abrir
  (filtro completo + Todos os arquivos), abrir por
  argumento/duplo clique (`fileAssociations` + MimeType no Linux),
  instância única (segundo arquivo reaproveita a janela), arrastar
  e soltar e ícone — testado no Electron/Linux abrindo um exemplo
  de cada formato
- Versão desktop 26.0.0

### v25 (atalhos do BoardViewer + rotação livre 0–360°)
- **Atalhos estilo BoardViewer/OpenBoardView**: `Ctrl+F` buscar
  (foco + selecionar texto), `Ctrl+O` abrir, `Ctrl+E` exportar,
  `Ctrl+K` procurar boardview, `Espaço`/`F` virar lado, `R`/`Shift+R`
  ±90°, `.` +90°, `[`/`]` ±15° (`Shift` ±1°), `X`/`Home`/`0`
  enquadrar, `WASD`/setas mover (`Shift` rápido), `+`/`−`/`PgUp`/
  `PgDn`/`Ctrl++`/`Ctrl+−` zoom, `Esc` limpar/fechar, `L` redes,
  `Shift+K` componentes, `1`–`7` abas, `I` Inspetor, `?`/`F1`
  ajuda com todos os atalhos, `Ctrl+Q` fechar (desktop). Atalhos
  existentes mantidos; conflitos: `F` (filtro de alimentações)
  virou flip e o filtro foi p/ `Shift+F`; espelho do OpenBoardView
  (`M`) ficou no `Shift+M` porque `M` já era medir; pinos (`P` no
  OpenBoardView) no `Shift+P` porque `P` já era alimentações;
  `,` continua configurações (girar fino ficou em `[`/`]`)
- **Rotação livre 0–360°**: controle ⟳ sobre a placa (slider, campo
  em graus, botões 0/90/180/270, **Resetar**), menu Exibir com os
  ângulos, **Alt+arrastar**/botão do meio gira com o mouse (Shift
  encaixa de 15 em 15°), centro da placa fica parado ao girar,
  barra de status mostra o ângulo. Combinada com flip topo/baixo e
  espelho; retângulo do componente desenhado girado (clássico e
  temas PCB), clique em pino/componente, mira, medição e
  coordenadas exatos em qualquer ângulo — geometria pura em
  `js/view.js` + `test/view.test.js` (ida/volta em 37° etc.)
- Versão desktop 25.0.0

### v24 (auditoria + conversor + Gerber X2)
- **Aba ✓ Auditoria** (tecla `U`, Ferramentas → Auditoria): nota de
  consistência 0–100 do arquivo e lista clicável de problemas —
  componente duplicado/sem pinos, rede com 1 pino, pino sem rede/órfão/
  fora do contorno, GND ausente, contorno incompatível, rail sem test
  point — com filtros Erros/Avisos/Info e exportação TXT. Lógica pura
  em `js/audit.js` + `test/audit.test.js`
- **Busca por valor** (`10uF`, `10k`…) na busca global e no filtro da
  lista, e **chips de categoria** na aba Componentes (capacitores,
  resistores, diodos, MOSFETs, CIs, indutores, conectores, fusíveis,
  cristais, chaves, test points) com contagem
- **Conversor** no Exportar/Arquivo: placa aberta → **BRD2 (.brd)**
  (com nails; Y do lado de baixo espelhado como o formato pede),
  **BVR3 (.bvr)** (nome de pino preservado) e **netlist (.net)**.
  Ida e volta testada relendo o gerado com o parser (`js/convert.js` +
  `test/convert.test.js`)
- **Gerber X2**: atributos de objeto `%TO.N/.C/.P%` dão rede,
  referência e pino ao pad (componente montado dos pads), lado pelo
  `%TF.FileFunction%`, `%TD%` respeitado, escape `\uXXXX` decodificado;
  exemplo `examples/exemplo-x2.gtl` + testes no `parser.test.js`
- Versão desktop 24.0.0

### v24 (download do AcervoFS + busca só de boardview)
- **Corrigido o 403 ao baixar do AcervoFS**: o endpoint
  `/baixar/<id>` fica atrás da verificação anti-bot do Cloudflare e
  um fetch comum (mesmo com User-Agent/Referer de navegador) recebe
  `403 Just a moment...`. No app desktop o download agora segue o
  fluxo de um navegador de verdade (`desktop/acervo-download.js`):
  primeiro tenta a sessão do app (página do arquivo + cookies +
  Referer; verificação já concluída libera direto) e, se a fonte
  pedir a verificação, abre a página do arquivo numa janela do app,
  clica em **Baixar** e mostra a janela para o usuário concluir a
  verificação quando ela exige interação — sem contornar nada. O
  arquivo baixado é lido e abre direto no visualizador, com
  progresso. No navegador (sem a ponte), o erro explica o caminho
- **Busca só de boardview**: esquemático/PDF saiu de todas as fontes
  (AcervoFS, Enginerys só `type=boardview`, Archive.org e GitHub só
  extensões de boardview, incl. `.f2b`); painel e menus renomeados
  para **Procurar boardview**
- Correção: AcervoFS voltava por último na ordenação das fontes
  (rank 0 tratado como ausente)
- Versão desktop 24.0.0

### v23 (comparação de placas: doadora/revisão)
- **Aba ⇄ Comparar** (tecla `V`, Ferramentas → Comparar…): abre uma
  segunda placa em qualquer formato suportado e compara com a aberta —
  componentes só de um lado, valor/lado/número de pinos alterados,
  redes exclusivas ou com tamanho diferente e pinos que trocaram de
  rede; resumo com contagens, filtros por tipo, busca na lista, clique
  localiza na placa aberta e exporta **CSV/TXT** p/ guardar junto do
  serviço. Lógica pura em `js/compare.js` + `test/compare.test.js`;
  smoke de interface no Electron (aba abre, sem erro de console)
- Versão desktop 23.0.0

### v22 (bancada de diagnóstico + Gerber/Excellon)
- **Aba 🔧 Bancada** (tecla `B`, Ferramentas → Bancada): **caça-curto**
  ranqueia os componentes entre o rail escolhido e o GND por ordem
  de teste (capacitor de filtro → shunt de valor baixo → diodo/TVS →
  MOSFET → CI de alimentação → resistor alto por último), com o
  motivo de cada um e clique p/ localizar; **registro de medições**
  aceita o que o técnico digita (`3,3V`, `3300mV`, `0,4Ω`, `12kΩ`,
  `0,45 diodo`, `OL`), avalia contra a tensão esperada do rail
  (OK/sem tensão/baixo/alto/curto provável), guarda por placa só no
  navegador, mostra na aba com cor por status e exporta `.txt`;
  **caminho entre redes** (BFS rede→componente→rede) p/ seguir um
  sinal pela placa. Lógica pura em `js/bench.js` + `test/bench.test.js`
- **Novos formatos**: **Gerber RS-274X** (`.gbr/.gtl/.gbl` e demais
  camadas: `%FS/%MO/%AD`, flash `D03` vira pad com raio da abertura,
  região `G36` vira contorno, mm/polegada, lado pelo nome do arquivo)
  e **Excellon** (`.drl/.xln/.exc`: `M48`, METRIC/INCH, brocas
  `TnC<Ø>`, `;FILE_FORMAT`, furo como test point rotulado com a
  broca). Ambos honestos: sem rede/componente no formato, nada é
  inventado. Exemplos `examples/exemplo.gtl` e `examples/exemplo.drl`
  + testes no `parser.test.js`
- Versão desktop 22.0.0

### v21 (busca em todas as fontes: AcervoFS, Enginerys, Archive.org, GitHub)
- **Buscar só a marca agora funciona** (ex.: `Acer`): o GitHub quase
  não tem boardview de notebook, então a busca passou a consultar
  **todas as fontes públicas viáveis** dentro do app, com a fonte
  identificada em cada resultado
- **AcervoFS**: listagem pública por marca (`/boardview?marca=acer`,
  280 arquivos Acer) parseada no app; código/modelo filtra varrendo
  as páginas; **Baixar e abrir** usa o download direto
  `/baixar/<id>`. Sem marca na busca, a marca achada pelo Enginerys
  destrava o AcervoFS automaticamente
- **Enginerys**: API JSON pública sem chave e com CORS
  (`/api/search.json`), boardview + esquemático; como ele só indexa
  posts do Telegram e não hospeda arquivo, o botão é **Abrir no
  Telegram** com aviso claro — baixou, arrasta pra janela
- **Archive.org**: busca + metadados pela API pública e download
  direto de `archive.org/download/...`, abrindo no app
- **GitHub** continua como fonte secundária; resultados ordenados
  AcervoFS → Archive.org → Enginerys → GitHub, sem duplicar
- **App desktop**: ponte interna segura (`desktop/preload.js` +
  IPC com lista branca de hosts e teto de 80 MB) para a busca não
  esbarrar em CORS; no navegador, fontes com CORS funcionam e o
  AcervoFS pode bloquear (o app avisa). Erro 403 de download direto
  orienta baixar pela página da fonte e arrastar o arquivo
- Smoke real: `Acer` lista 40 arquivos do AcervoFS e o código
  `LA-4661P` filtra certo; Enginerys e Archive.org respondendo, com
  download direto do Archive.org conferido. Testes com mock das
  quatro fontes em `test/file-search.test.js`; versão desktop 21.0.0

### v21 (exportação de bancada: PNG, PDF, relatório e CSVs)
- **Painel Exportar** (botão na barra única, **Arquivo → Exportar…**,
  `Ctrl+E`): 10 cartões com as saídas da placa aberta; os dois botões
  CSV da barra viraram esse botão único (CSV de componentes/redes
  continua no menu Arquivo, junto das saídas novas)
- **PNG da vista atual e PNG da placa inteira** (enquadra só p/ foto e
  restaura seu zoom/pan), com faixa de título: arquivo, lado,
  rede/componente selecionado e data — fundo preto no estilo clássico
- **PDF do reparo sem biblioteca** (`js/export.js` monta o PDF na mão,
  com xref conferido em teste): página paisagem com a imagem da placa
  inteira + páginas do relatório (resumo, seleção atual com pinos e
  redes, checklist das alimentações com resultado/medição de cada
  rail e notas de reparo)
- **Relatório HTML imprimível** (imagem embutida, tabela das
  alimentações com OK/sem tensão/curto coloridos) e **relatório TXT**
  com o mesmo conteúdo
- **CSVs novos**: todos os **pinos** (componente, número, rede, lado,
  posição) e **BOM agrupada por valor+tipo+lado** (quantidade e
  referências, p/ separar peça de reposição); componentes/redes
  mantidos, agora com nome de arquivo da placa. Separador `;` e BOM
  UTF-8 p/ abrir certo no Excel
- Testes em `test/export.test.js` (CSV com escape, BOM, relatório
  texto/HTML com escape, estrutura/xref/paginação do PDF) e smoke
  test de interface no Electron (modal, 10 cartões e downloads reais
  de CSV/TXT/PDF/HTML da placa demo). Versão desktop 21.0.0

### v20 (barra única no topo)
- **Uma barra só no topo da janela** (antes eram duas: título/menus +
  toolbar): logo, nome do app, menus **Arquivo/Exibir/Ferramentas/Ajuda**,
  ícones principais (abrir, procurar, virar, girar, enquadrar, medir,
  alimentações, buscar e configurações), nome do arquivo e menu **⋯**
  com os toggles de exibição (rótulos, pinos, outro lado, ratsnest,
  caminho da alimentação, mira) e o seletor de **Estilo** — tudo numa
  faixa compacta de programa profissional, ganhando altura útil para a placa
- Em **tela estreita** os itens menos usados recolhem sozinhos
  (demo/CSV/Chave FZ, depois girar/enquadrar, depois procurar/medir e o
  nome do arquivo) e continuam acessíveis pelos menus e atalhos —
  nenhuma função ou atalho foi removido
- Versão desktop 20.0.0

### v20 (busca de esquemático dentro do app, baixar e abrir)
- **Busca reformulada**: nada de abrir navegador — o painel
  **Procurar** (`Ctrl+K`) busca pela **API pública do GitHub** sem
  token: tenta busca de código por extensão
  (`.brd/.bdv/.fz/.cad/.bvr/.bv/.asc/.cst/.cae/.kicad_pcb/.ipc/.pdf`),
  busca repositórios pelo modelo e varre a **árvore de arquivos**
  dos repositórios achados e do acervo-índice
  `vietluu2020/laptop-motherboard-schematics-boardview-bios-archive`,
  filtrando pelo código da placa no caminho
- Resultados **no próprio painel** (nome, repositório, caminho,
  tamanho) com **Baixar e abrir**: baixa de `raw.githubusercontent.com`
  com progresso e abre direto pelo mesmo caminho de arquivo local
  (inclusive o erro de chave do `.fz` criptografado); PDF abre em
  nova aba, com aviso de que não abre no visualizador de placas.
  Só sobrou um link discreto "abrir no GitHub" por resultado
- Tratamento de **sem internet, rate limit 403/429** (com horário de
  liberação), arquivo grande (limite 60 MB) e erro de download/CORS.
  Limitações reais sem token: busca de código do GitHub exige login
  (401) e os limites são baixos (~10 buscas/min e ~60 requisições/h
  por IP), então a cobertura depende dos repositórios achados;
  histórico recente mantido e aviso de terceiros na interface
- Testes com mock de fetch/API em `test/file-search.test.js`
  (busca, 401, rate limit, offline, download com progresso e
  limite), versão desktop 20.0.0

### v19 (formato Pick & Place / centroid .pos/.csv)
- **Novo formato além dos do OpenBoardView**: a **lista de montagem
  Pick & Place / centroid** abre direto — `.pos` do KiCad
  (`Ref Val Package PosX PosY Rot Side`, com `Unit = mm/inch/mil`) e
  CSV estilo Altium/JLCPCB (`Designator,Val,Package,Mid X,Mid Y,
  Rotation,Layer`, também `Center-X(mm)`), detectado pelo cabeçalho
- Cada componente entra com **valor, pacote, rotação e lado**
  (top/bottom, `BottomLayer`/`B.Cu` inclusos) e aparece na busca,
  na lista e no Inspetor (pacote + rotação); coordenadas em µm, com
  sufixo de unidade por valor (`5.5mm`, `1000mil`, `0.5inch`)
  convertido — medir e barra de status saem em mm
- Honesto com o formato: Pick & Place **não traz pinos nem redes**,
  então nada disso é inventado; a caixa desenhada é **estimada pelo
  nome do pacote** (0402/0603/0805/1206, SOT-23/223, SOIC, QFN, BGA…)
  só para localizar a peça, girando em 90°/270°, e o contorno é a
  caixa dos componentes
- Exemplo `examples/exemplo.pos` + testes no `parser.test.js`;
  seletor de arquivo e textos da interface atualizados, versão
  desktop 19.0.0

### v18 (árvore de alimentações, primárias/secundárias e diagnóstico)
- **Filtros por categoria** na aba Alimentações — **Todas, Entrada,
  Primárias, Secundárias e GND**, com contagem por categoria e tecla
  `F` para alternar; o filtro vale para lista, árvore, checklist,
  diagnóstico e para o destaque colorido na placa. Primária =
  always-on (ALW/3V3/5V/S5, presente só plugado); secundária = nasce
  ao ligar (S0/S3, tensões baixas, VCORE/chipset/memória) —
  classificação **inferida** pelo nome, tensão e posição na cadeia
- **🌳 Árvore de alimentações** (tecla `T`, visão padrão da aba):
  cadeia entrada (VIN/B+/PPBUS) → quem gera +12V/+5V/+3V3/ALW →
  secundárias (1,8 V, VCORE…), cada rail com categoria, tensão
  esperada, quantos componentes alimenta e **gerada por** (CI/
  MOSFET provável com a justificativa: ligado na entrada da etapa e
  no rail, indutor na saída reforça). Clique destaca rail + caminho
- **Ficha do rail** no Inspetor: categoria e motivo, esperado,
  geradora provável, alimentada por, o que alimenta (incl. rails que
  ela gera), capacitores de filtro, indutores, MOSFETs, conectores,
  **test points clicáveis** (centraliza e diz onde medir) e o
  caminho numerado que já existia
- **☑ Checklist de medição** (tecla `K`): sequência de partida
  sugerida (entrada → 3VALW → 5VALW → primárias → secundárias →
  VCORE) com onde medir (test point/capacitor/saída do gerador),
  valor esperado, marcação **OK / sem tensão / curto** e campo da
  tensão medida — **salvo por placa** no navegador, com atalho ◆
  para anotar o rail nas notas de reparo e aviso ao marcar
  sem tensão/curto apontando o gerador e a etapa anterior
- **🩺 Diagnóstico por sintoma** (tecla `G`): **LED de carregamento
  não acende** (entrada → charger → 3VALW/5VALW → EC/KBC →
  ACIN/ACOK → LED) e **sem vídeo** (primárias → secundárias →
  VCORE → reset/PGOOD → clock → vídeo), cada etapa com o que medir,
  onde (rails/componentes/redes prováveis desta placa, clicáveis com
  destaque), valor esperado aproximado e o que a ausência indica;
  etapa não encontrada na placa é sinalizada, sem inventar peça.
  Sinais PGOOD/ACOK/reset/LED não são mais detectados como rail
- Demo enriquecida com a cadeia completa (charger PU3, primárias
  PU4, EC/KBC, LED, cristal e GPU) para demonstrar árvore,
  checklist e diagnóstico; lógica pura em `js/power.js` com
  `test/power.test.js`, smoke test no Electron e versão desktop 18.0.0.
  Tudo é **inferência pelos nomes/redes** — não substitui o esquema

### v17 (procurar boardview/esquemático)
- **Busca de arquivos pelo modelo da placa**: botão **Procurar** na
  toolbar, menus Arquivo/Ferramentas e atalho `Ctrl+K` abrem o painel
  "Procurar boardview / esquemático" (pré-preenchido com o nome do
  arquivo aberto, quando houver)
- Buscas prontas em nova aba: **GitHub arquivos** (modelo +
  `path:*.brd/.bdv/.fz/.cad/.bvr/.bv/.asc/.cst/.cae`), **GitHub
  repositórios**, busca dentro do **acervo público**
  `vietluu2020/laptop-motherboard-schematics-boardview-bios-archive`
  (+ link para o acervo) e **web** (esquemático PDF e boardview)
- **Histórico de buscas recentes** (até 10, sem duplicar) salvo só no
  navegador, com limpar; Enter abre a primeira busca
- Aviso na interface: arquivos são de **terceiros**, conferir
  origem/licença/revisão; o app não baixa nada automaticamente —
  baixou, arrasta para a janela que abre. Módulo `js/file-search.js`
  com testes em `test/file-search.test.js`

### v16 (formato IPC-D-356A .ipc/.d356)
- **Novo formato além dos do OpenBoardView**: a **netlist de teste
  elétrico IPC-D-356/356A** (`.ipc`/`.d356`, exportada por KiCad,
  Altium, EAGLE e cia. junto dos Gerbers) abre direto — parser
  original em `js/parser.js`
- Registros de largura fixa **317** (through-hole) e **327** (SMD):
  rede das colunas 4–17, referência-pino (`U1 -14`), acesso
  **A00** (dois lados) / **A01** (topo) / **A02+** (baixo), tamanho
  do pad vira raio do pino; **vias viram test points**, rede `N/C`
  fica vazia e **367** (furo de fixação) é ignorado
- Unidades pelo `P UNITS CUST`: **1 = métrico** (0,001 mm) e
  **0 = imperial** (0,0001"), tudo convertido para µm interno —
  medir distância e coordenadas da barra de status saem em mm.
  O formato não traz contorno nem valor do componente: contorno é
  a caixa dos pinos, sem inventar dado
- Exemplo `examples/exemplo.ipc` + testes (métrico, imperial,
  detecção pelo conteúdo sem extensão); seletor de arquivo e textos
  da interface atualizados, versão desktop 16.0.0

### v15 (formato EAGLE XML .brd)
- **Novo formato além dos do OpenBoardView**: placa do **EAGLE**
  (`.brd` em XML, versão 6 em diante — Arduino, Adafruit, SparkFun e
  muito projeto legado) abre direto no navegador/desktop, parser
  original em `js/parser.js`, coordenadas em mm (medir mostra mm)
- Lê os **pacotes das bibliotecas embutidas** com chave
  biblioteca+pacote (dois `0805` de bibliotecas diferentes não se
  misturam), `element` com valor, **rotação** e **espelhado**
  (`rot="MR90"` cai no lado de baixo com a geometria certa), rede de
  cada pad pelo `contactref`, tamanho do pad SMD/thru-hole e
  entidades XML no valor (`&amp;` etc.)
- **Vias viram test points** e o contorno vem da camada **20
  (Dimension)** do `<plain>` (`wire` encadeado mesmo fora de ordem,
  `rectangle`, `circle`, `polygon`); sem contorno, caixa dos pinos.
  Trilhas/planos não são desenhados (foco boardview)
- Erro honesto para **esquemático `.sch`** (sem `<board>`) e para
  **EAGLE binário antigo (pré-6)**, orientando a re-salvar no EAGLE;
  exemplo `examples/exemplo-eagle.brd`, testes no `parser.test.js`,
  textos da interface atualizados e versão desktop 15.0.0.
  De quebra, as coordenadas da barra de status do KiCad agora
  também saem em mm, igual à medição

### v14 (configurações e opções de interface)
- **Painel de Configurações profissional** (Ferramentas →
  Configurações, botão Config. na toolbar, `Ctrl+,` ou `,`): diálogo
  em seções — Aparência, Desenho da placa, Cores de destaque e
  Zoom e painéis — no mesmo visual de aplicativo desktop
- **Aparência**: tema da interface escuro profissional, preto
  clássico ou claro; estilo da placa integrado ao seletor existente
  (clássico/verde/azul/preta/vermelha/roxa); densidade
  compacta/normal/confortável e fonte 11/12/13
- **Desenho**: slider de tamanho dos pinos com presets
  pequeno/médio/grande, espessura dos contornos e
  mostrar/ocultar nomes, números dos pinos, pinos, serigrafia,
  ratsnest, caminho da alimentação, mira, outro lado e marcadores
  de notas (sincronizado com toolbar e menu Exibir)
- **Cores**: seleção, rede destacada e mira com presets e cor
  personalizada, aplicadas de verdade no canvas clássico e colorido
- **Zoom e painéis**: velocidade da roda, inverter zoom, zoom
  centrado no cursor (ou no centro), mostrar/ocultar painéis e
  largura ajustável dos dois lados
- Preferências **persistidas em `localStorage`**
  (`boardviewerplus.prefs`, com migração do estilo salvo antes),
  validadas/limitadas ao carregar e com **Restaurar padrões**;
  smoke test no Electron conferiu abrir, aplicar, salvar e resetar

### v13 (formato KiCad .kicad_pcb)
- **Novo formato além dos do OpenBoardView**: placa do **KiCad**
  (`.kicad_pcb`, texto aberto em S-expressions, mm) abre direto no
  navegador/desktop — parser original em `js/parser.js`
- Lê `footprint`/`module` com referência e valor (`property` novo e
  `fp_text` antigo), lado F.Cu/B.Cu e **rotação** do componente;
  pads SMD e thru-hole (`*.Cu` = os dois lados) com número, rede
  (pelo nome ou pelo id declarado) e tamanho; furo de fixação
  (`np_thru_hole`) fica fora e logo sem pad não vira componente
- **Vias viram test points** (dá pra seguir a rede e medir nelas) e o
  contorno vem do `Edge.Cuts` (`gr_line` encadeado mesmo fora de
  ordem, `gr_rect`, `gr_arc`, `gr_circle`, `gr_poly`); sem contorno,
  cai na caixa dos pinos. Coordenadas em µm como GenCAD/BVR, então
  **medir distância mostra mm**; trilhas/zonas não são desenhadas
  (foco boardview: componente/pino/rede)
- Exemplo `examples/exemplo.kicad_pcb` + testes no `parser.test.js`
  (rotação 90°, bottom, thru-hole, via, contorno); seletor de arquivo
  e textos da interface atualizados, versão desktop 13.0.0

### v12 (notas de reparo por placa)
- **Anotar o diagnóstico direto na placa**: com um componente, pino ou
  rede selecionado, tecla `N` (ou Ferramentas → Anotar seleção) abre o
  editor de nota no Inspetor, com etiquetas rápidas de bancada
  (*curto p/ GND*, *sem tensão*, *tensão ok*, *suspeito*, *trocado*,
  *testar*) e texto livre
- Notas **salvas por placa no navegador** (chave pelo nome do arquivo +
  impressão digital dos componentes, para placas homônimas não
  misturarem): reabriu o arquivo, as notas voltam; nada é enviado
- Marcador **◆ âmbar** desenhado na placa onde há nota, aba **◆ Notas**
  no Navegador com lista clicável (volta e centraliza no ponto),
  apagar por item, indicador ◆ nas listas de componentes/redes e
  notas encontráveis pela busca
- **Exportar notas (.txt)** pela aba Notas ou Arquivo → Exportar notas,
  para guardar junto do serviço; lógica em `js/notes.js` com testes
  próprios (`node test/notes.test.js`) e smoke test na interface

### v11 (mira em cruz do cursor)
- **Cursor em cruz fina igual ao BoardViewer**: sobre o canvas da placa
  o ponteiro padrão some e aparece a mira — linhas claras de 1px
  atravessando a área do canvas (guia de alinhamento) com a cruz
  central **+** mais clara, seguindo o mouse
- Desenho leve em canvas de sobreposição com `requestAnimationFrame`
  (não redesenha a placa): acompanha pan/zoom sem travar, some quando
  o mouse sai do canvas e não interfere em clique/seleção/medição
  (no modo medir, mira e linha de medição coexistem)
- Liga/desliga com a tecla `C`, pelo menu **Exibir → Mira do cursor**
  (com ✓) ou pelo checkbox **Mira** na toolbar; as coordenadas da
  barra de status seguem atualizando com a posição da mira

### v10 (casca de aplicativo desktop profissional)
- **Menos cara de site, mais cara de programa** (BoardViewer/FlexBV/
  Photoshop): barra de título fina com a logo verde pequena e menus
  **Arquivo / Exibir / Ferramentas / Ajuda** com dropdowns funcionais
  (abrir `Ctrl+O`, demo, exportar CSV, chave FZ, toggles de exibição
  com ✓, painéis, medir, alimentações, busca, atalhos/legenda e sobre)
- **Toolbar de ícones compacta** abaixo dos menus: botões quadrados
  com ícone + rótulo pequeno e tooltip, separadores, checkboxes e
  seletor de estilo à direita
- **Painéis acopláveis** com cabeçalho fino (**Navegador** à esquerda
  com busca/abas Componentes·Redes·Aliment.; **Inspetor** à direita
  com a tabela Pin|Netname, legenda e atalhos recolhíveis), ambos
  **recolhíveis** pelo botão do cabeçalho ou pelo menu Exibir —
  o canvas ocupa o máximo da janela
- **Tema escuro neutro profissional** (cinzas `#1e1e1e`/`#252526`/
  `#2d2d30` estilo VS Code/Photoshop), sem gradientes chamativos,
  cantos quase retos, bordas de 1px, fonte do sistema 12–13px,
  scrollbar fina escura e **barra de status inferior fina** azul
  com coordenadas, zoom, lado e seleção
- Todas as funções anteriores mantidas (formatos, alimentações,
  estilo clássico, pontos pequenos, atalhos) — mudou só a casca

### v9 (tamanho pequeno igual ao BoardViewer + logo nova)
- **Pinos/pontos bem menores e escalando com o zoom**: tamanho em
  unidades da placa com teto de ~7–8px de raio no clássico (antes
  11–13px) e piso de ~1px — ao afastar, tudo encolhe junto, como no
  BoardViewer original; test points idem (teto 5px)
- **Menos cores por padrão**: clássico enxuto (fundo preto, contornos
  cinza finos de 1px, pinos vazados discretos); GND/alimentação com
  contorno apagado, cor forte só na seleção/rede/rail ativo;
  ratsnest mais fino e transparente; temas coloridos seguem opcionais
  e também com pads menores
- **LOD de texto**: nome do componente só com zoom/corpo suficientes
  (afastado some, como no original) e número do pino só quando cabe
  de verdade — menos borrão e desenho mais leve em placa grande
- **Logo nova** estilo Photoshop ("Bv" feito de trilhas de circuito,
  com lupa/olho de ver placa): favicon, cabeçalho do app, README e
  ícone do executável desktop (`desktop/build/icon.png` 512×512,
  gerado da logo pelo `desktop/make-icon.py`)

### v8 (alimentações principais)
- Nova aba **⚡ Aliment.** e botão/tecla `P`: detecção automática dos
  rails de alimentação pelo nome da rede (VIN, B+, PPBUS, +12V, +5V,
  +3V3, +1V8, PP3V3, VCORE, GND…; sinais de controle como `_EN`/`_PG`
  ficam de fora), agrupados por tensão/tipo das principais para as
  secundárias, com pinos e componentes de cada um
- **Ver todas as alimentações**: cada rail pintado com cor própria por
  tensão ao mesmo tempo, com legenda na lista
- Clicar num rail destaca todos os pinos dele na cor do rail e desenha
  o **caminho sugerido** entrada/conector → componentes (vizinho mais
  próximo, setas + números de ordem, lista clicável no painel e chips
  no painel direito) — deixando claro que é guia visual pelos pinos,
  não a trilha real. Toggle **Caminho da alimentação** na toolbar
- Placa demo enriquecida com caminho de alimentação completo
  (JDC1/VIN_19V → PU1 → +12V/+5V/+3V3 → PU2 → +1V8/VCORE)

### v7 (ASC solto)
- Novo formato: **ASC solto** — placas que vêm como `format.asc` +
  `pins.asc` (+ `nails.asc` opcional) na mesma pasta agora abrem
  selecionando ou arrastando os arquivos juntos (botão Abrir aceita
  vários arquivos; a variante codificada igual à do BDV também abre).
  Arquivos extras da pasta (ex.: `parts.asc`) são ignorados, e abrir
  um `.asc` do conjunto sozinho mostra o erro explicando que é pra
  selecionar juntos. Com isso, todos os formatos que o OpenBoardView
  lê e que são viáveis sem chave estão cobertos

### v6 (executável desktop)
- Nova versão **desktop** em `desktop/` (Electron, código original):
  janela nativa com a mesma interface web, menu Arquivo → Abrir
  (Ctrl+O), sem `nodeIntegration` (página isolada, como no navegador)
  e ícone próprio no estilo BoardViewer clássico
- **GitHub Actions** (`.github/workflows/release.yml`): ao publicar
  uma tag `v*` ou rodar manualmente, builda Windows (instalador NSIS
  + portátil `.exe`), Linux (`.AppImage`) e macOS (`.dmg`) e anexa
  os executáveis na Release do GitHub

### v5.1 (bolinhas menores)
- Círculos dos pinos ~35% menores no estilo clássico, como no
  BoardViewer: raio máximo de 20px → **13px** (piso de 2,2px), número
  dentro com LOD ajustado e área de clique mantida maior que o desenho
  (18px). Temas coloridos acompanharam com pads um pouco menores
  (máx. 16px → 13px), sem mudar o visual metálico

### v5 (estilo BoardViewer clássico)
- Novo estilo **BoardViewer clássico como padrão**: fundo preto puro sem
  textura, contorno retangular fino (vermelho no selecionado, cinza nos
  demais), nome do componente em cinza grande dimensionado ao corpo,
  pinos como círculos vazados com número dentro (LOD por zoom) e pino
  selecionado preenchido de vermelho com número branco; GND verde vazado,
  alimentação vermelho vazado, cruz de mira no centro do selecionado.
  Temas coloridos de PCB da v4 seguem no seletor **Estilo**
- Painel direito virou a tabela **Pin / Netname** do componente
  selecionado (cabeçalho com o nome em vermelho, valor/lado acima,
  linha do pino selecionado em azul, linhas da rede destacada em
  amarelo) — clicar na linha ou no pino sincroniza os dois lados
- Peças sem caixa própria (só pinos) ganham contorno pela caixa dos pinos
  e também são clicáveis/centralizáveis

### v4 (visual)
- Placa desenhada como PCB: temas de solder mask (verde/azul/preta/
  vermelha/roxa, salvos no navegador), textura sutil, sombra, borda com
  brilho e marca TOP/BOT em serigrafia
- Componentes com corpo escuro, silkscreen ao redor e ponto do pino 1;
  pads com brilho metálico (dourado no topo, prateado embaixo; GND verde e
  alimentação vermelho refinados); test points/furos com anel metálico
- **Ratsnest** opcional ligando os pinos da rede selecionada e halo de
  seleção/rede pulsante; rótulo do pino em caixinha
- Interface: toolbar com ícones SVG, abas Componentes/Redes/Detalhes,
  busca com destaque do trecho, legenda de cores, toasts com ícone, área
  de arrastar arquivo estilizada e **barra de status** (coordenadas em mm,
  zoom %, lado, seleção)
- Desempenho: sprites pré-renderizados, desenho em lote em zoom baixo e
  LOD de rótulos para placas com ~10 mil pinos continuarem fluidas

### v3
- **Suporte a `.fz`/`.cae`**: variante zlib pura abre direto; variante
  criptografada (RC6) abre com a chave de 44 palavras do próprio usuário,
  colada em **⚙ Chave FZ**, validada por paridade e salva só no navegador
  (localStorage) — nenhuma chave embutida
- Parser assíncrono (`parseBoardAsync`) com `DecompressionStream` no
  navegador; descrição/BOM do FZ vira valor do componente; `UNIT:millimeters`
  e distância em mm para FZ/CAE
- Erro claro em pt-BR quando falta a chave, com botão para abrir as
  configurações e reabertura automática do arquivo após salvar a chave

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
- [eagleview](https://github.com/nitrocaster/eagleview) de Pavel
  Kovalenko (MIT) — referência da estrutura do formato TVW
  (Tebo-ICT View) para o parser da v25.12.
- [pdf.js](https://mozilla.github.io/pdf.js/) da Mozilla
  (Apache-2.0) — renderização e camada de texto do PDF do
  esquema elétrico (v25.17), embutido em `js/vendor/pdfjs/`
  com a licença junto.
- BoardViewer Plus — versão web por **Erick Cristian**
  ([@ErickCristianDev](https://github.com/ErickCristianDev)).

## 📄 Licença

[MIT](LICENSE) — mantido o copyright original do OpenBoardView.
