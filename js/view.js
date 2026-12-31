/* BoardViewer Plus — geometria da vista (código original, v25)
 * Rotação livre 0–360° + flip topo/baixo + espelho, com inversa exata:
 * é o que garante clique em pino/componente, mira, medição e coordenadas
 * corretos em qualquer ângulo (não só 0/90/180/270).
 * Roda no navegador (window.BoardViewMath) e no Node (testes). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BoardViewMath = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Normaliza p/ [0,360) com 1 casa decimal (slider/campo/arrastar). */
  function normalizeAngle(deg) {
    deg = parseFloat(deg);
    if (!isFinite(deg)) return 0;
    deg = Math.round(deg * 10) / 10;
    deg = deg % 360;
    if (deg < 0) deg += 360;
    return deg === 360 ? 0 : deg;
  }

  function center(bounds) {
    return { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
  }

  /* Mundo (x direita, y cima) -> placa orientada.
   * Ordem: flip de lado (espelho ao virar p/ baixo) -> espelho manual
   * (tecla do OpenBoardView "Mirror") -> rotação em torno do centro.
   * Nos ângulos retos reproduz exatamente a transformação antiga. */
  function orient(p, bounds, side, rotation, mirror) {
    var c = center(bounds), x = p.x, y = p.y;
    if (side === 'bottom') x = bounds.minX + bounds.maxX - x;
    if (mirror) x = 2 * c.x - x;
    var rad = normalizeAngle(rotation) * Math.PI / 180;
    var cos = Math.cos(rad), sin = Math.sin(rad);
    var dx = x - c.x, dy = y - c.y;
    return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
  }

  /* Inversa exata de orient(): desfaz rotação, espelho e flip. */
  function unorient(o, bounds, side, rotation, mirror) {
    var c = center(bounds);
    var rad = normalizeAngle(rotation) * Math.PI / 180;
    var cos = Math.cos(rad), sin = Math.sin(rad);
    var dx = o.x - c.x, dy = o.y - c.y;
    var x = c.x + dx * cos + dy * sin;
    var y = c.y - dx * sin + dy * cos;
    if (mirror) x = 2 * c.x - x;
    if (side === 'bottom') x = bounds.minX + bounds.maxX - x;
    return { x: x, y: y };
  }

  /* Caixa do componente no mundo (p1/p2 ou bbox dos pinos), ou null. */
  function partBox(part) {
    if (!part) return null;
    if (part.p1 && part.p2) return {
      x1: Math.min(part.p1.x, part.p2.x), x2: Math.max(part.p1.x, part.p2.x),
      y1: Math.min(part.p1.y, part.p2.y), y2: Math.max(part.p1.y, part.p2.y)
    };
    if (part._bbox) return {
      x1: part._bbox.x1, x2: part._bbox.x2, y1: part._bbox.y1, y2: part._bbox.y2
    };
    return null;
  }

  /* Os 4 cantos da caixa (mundo), p/ desenhar o retângulo girado. */
  function boxCorners(box, pad) {
    pad = pad || 0;
    return [
      { x: box.x1 - pad, y: box.y1 - pad }, { x: box.x2 + pad, y: box.y1 - pad },
      { x: box.x2 + pad, y: box.y2 + pad }, { x: box.x1 - pad, y: box.y2 + pad }
    ];
  }

  /* Ponto do mundo dentro da caixa do componente (com folga), em
   * qualquer ângulo de vista — o clique já chega convertido p/ mundo. */
  function pointInBox(p, box, pad) {
    pad = pad || 0;
    return p.x >= box.x1 - pad && p.x <= box.x2 + pad &&
           p.y >= box.y1 - pad && p.y <= box.y2 + pad;
  }

  /* Ângulo (graus, sentido da tela) de um ponto em relação a um centro;
   * usado no Alt+arrastar / botão do meio p/ girar a placa com o mouse.
   * Tela tem y p/ baixo e a rotação da vista é no mundo (y p/ cima),
   * por isso o sinal invertido em relação ao atan2 da tela. */
  function dragAngleDelta(cx, cy, x0, y0, x1, y1) {
    var a0 = Math.atan2(y0 - cy, x0 - cx), a1 = Math.atan2(y1 - cy, x1 - cx);
    var d = (a0 - a1) * 180 / Math.PI;
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    return d;
  }

  /* ---------- desenho realista do componente (v25.04) ----------
   * O boardview não traz o encapsulamento de verdade, então o estilo
   * do corpo é inferido só pelo prefixo da referência + nº de pinos
   * (R/C/D/L/U/PU/Q/PQ/J/CN/Y/X…), sem inventar dado elétrico:
   * serve p/ reconhecer a peça na bancada (resistor com terminais nas
   * pontas, CI com pino 1, conector com contatos…), não p/ afirmar
   * polaridade ou função de pino que o arquivo não diz. */
  function componentKind(part, pinCount) {
    var name = String(part && part.name || '').trim().toUpperCase();
    var n = pinCount == null ? -1 : pinCount;
    if (/^(LED|D|PD|ZD|TVS)\d/.test(name)) return /^LED/.test(name) ? 'led' : 'diode';
    if (/^(EC|TC|PC|C)\d/.test(name)) return 'capacitor';
    if (/^(PR|RN|RP|R)\d/.test(name)) return n > 2 ? 'ic' : 'resistor';
    if (/^(PL|FB|FL|L)\d/.test(name)) return 'inductor';
    if (/^(PU|UE|UB|IC|U)\d/.test(name)) return 'ic';
    if (/^(PQ|Q|TR|T)\d/.test(name)) return 'transistor';
    if (/^(J[A-Z]*|PJ|CN|CON|USB|DC|BAT)\d/.test(name) || /^(CN|CON|USB)/.test(name))
      return 'connector';
    if (/^(XTAL|OSC|Y|X)\d/.test(name)) return n > 4 ? 'connector' : 'crystal';
    if (/^(PF|F|PTC|NTC|MOV)\d/.test(name)) return 'fuse';
    if (/^(SW|BTN|K|S)\d/.test(name)) return 'switch';
    if (/^(TP|TST|MH|H)\d/.test(name)) return 'testpoint';
    if (n === 2) return 'generic2';
    if (n >= 3) return 'ic';
    return 'generic';
  }

  /* Polaridade só quando há pista no próprio arquivo: prefixo de
   * capacitor polarizado (EC/TC/PC) ou valor/tipo dizendo
   * eletrolítico/tântalo/polarizado. Capacitor cerâmico comum (C)
   * não ganha marca inventada. */
  function isPolarizedCap(part) {
    if (!part || componentKind(part, 2) !== 'capacitor') return false;
    var name = String(part.name || '').trim().toUpperCase();
    if (/^(EC|TC|PC)\d/.test(name)) return true;
    var hint = [part.value, part.type, part.package, part.desc, part.description]
      .join(' ').toUpperCase();
    return /(ELETROL|ELECTROL|TANTAL|TÂNTAL|POLARIZ|POLARIZED|ALUMIN)/.test(hint);
  }

  /* Nível de detalhe do corpo pelo tamanho na tela (LOD): longe,
   * só contorno/preenchimento simples (placa grande continua leve);
   * perto, terminais/pads e marcas do encapsulamento. */
  function componentDetail(bw, bh, totalPins) {
    var long = Math.max(bw || 0, bh || 0), short = Math.min(bw || 0, bh || 0);
    if (!(long >= 15) || !(short >= 4.5)) return 0;
    if (long < 34 || short < 9) return 1;
    if (totalPins > 9000 && long < 52) return 1;
    return 2;
  }

  /* Estilo de desenho das peças (v25.08): Erick gosta dos dois —
   * 'classic' é o anterior estilo BoardViewer (contorno fino, pinos
   * em círculo vazado com número, nome cinza grande no corpo) e
   * 'realistic' é o atual (corpo proporcional, terminais metálicos,
   * polaridade/faixa). Separados numa preferência própria, valendo
   * p/ o tema clássico e p/ os temas PCB. Valor estranho cai no
   * realista (o padrão de quem já usa). */
  function sanitizePartStyle(v) {
    return v === 'classic' ? 'classic' : 'realistic';
  }

  /* Nome do componente (v26): decide pelo EIXO COMPRIDO da caixa na
   * tela, não exigindo largura E altura grandes ao mesmo tempo — era
   * isso que apagava o nome de resistor/capacitor estreito e comprido
   * (ex.: 16×80px) no clássico. O texto gira junto do eixo comprido;
   * se o eixo curto é fino demais p/ fonte legível dentro, o nome vai
   * ao lado do corpo. Longe demais (eixo comprido curto na tela) some
   * p/ não poluir; o selecionado sempre aparece. bw/bh em px de tela.
   * availableLong (v25.04): comprimento livre no centro do corpo,
   * já descontados os terminais/pads das pontas — o nome fica
   * confinado ali e não nasce atrás dos pinos.
   * style 'classic' (v25.08): nome cinza GRANDE ocupando o corpo
   * inteiro, atrás dos círculos dos pinos, como no BoardViewer
   * anterior — sem confinamento entre terminais (não há terminais). */
  function labelLayout(name, bw, bh, selected, availableLong, style) {
    name = String(name == null ? '' : name);
    if (!name || !(bw > 0) || !(bh > 0)) return null;
    var vertical = bh > bw;
    var long = Math.max(bw, bh), short = Math.min(bw, bh);
    if (sanitizePartStyle(style) === 'classic') {
      var fitFull = long / Math.max(1, name.length * 0.64);
      if (selected) {
        var cfs = Math.min(44, Math.max(13, Math.min(short * 0.74, fitFull)));
        return { vertical: vertical, fontSize: cfs,
                 beside: cfs > short * 0.95, offset: short / 2 + cfs * 0.72 };
      }
      if (long < 30) return null;
      var cInside = Math.min(38, short * 0.72, fitFull);
      if (cInside >= 9)
        return { vertical: vertical, fontSize: cInside, beside: false, offset: 0 };
      if (fitFull >= 9.5)
        return { vertical: vertical, fontSize: 10, beside: true, offset: short / 2 + 7.5 };
      return null;
    }
    var usable = availableLong > 0 ? Math.min(long, availableLong) : long;
    var fit = usable / Math.max(1, name.length * 0.64); // fonte p/ caber no centro livre
    if (selected) {
      var sfs = Math.min(34, Math.max(13, Math.min(short * 0.62, fit)));
      return { vertical: vertical, fontSize: sfs, beside: fit < 13 || sfs > short * 0.92, offset: short / 2 + sfs * 0.72 };
    }
    if (long < 30) return null; // afastado: nome viraria borrão/poluição
    var inside = Math.min(17, short * 0.62, fit);
    if (inside >= 9) return { vertical: vertical, fontSize: inside, beside: false, offset: 0 };
    // corpo fino demais p/ 9px dentro: nome ao lado, fonte mínima legível,
    // só quando o eixo comprido comporta o texto nesse tamanho
    if (long / Math.max(1, name.length * 0.64) >= 9.5)
      return { vertical: vertical, fontSize: 10, beside: true, offset: short / 2 + 7.5 };
    return null;
  }

  return {
    normalizeAngle: normalizeAngle, orient: orient, unorient: unorient,
    partBox: partBox, boxCorners: boxCorners, pointInBox: pointInBox,
    dragAngleDelta: dragAngleDelta, labelLayout: labelLayout,
    componentKind: componentKind, isPolarizedCap: isPolarizedCap,
    componentDetail: componentDetail, sanitizePartStyle: sanitizePartStyle
  };
});
