#!/usr/bin/env python3
"""Gera build/icon.png (512x512) a partir da logo oficial
(../assets/logo.webp — "Bv" com trilhas de circuito). Se a logo não
existir, desenha o ícone fallback estilo BoardViewer clássico."""
import os
from PIL import Image

_logo = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "logo.webp")
if os.path.exists(_logo):
    _img = Image.open(_logo).convert("RGBA")
    # recorta o maior quadrado central e redimensiona p/ 512x512
    _w, _h = _img.size
    _m = min(_w, _h)
    _img = _img.crop(((_w - _m) // 2, (_h - _m) // 2, (_w + _m) // 2, (_h + _m) // 2))
    _img = _img.resize((512, 512), Image.LANCZOS)
    os.makedirs("build", exist_ok=True)
    _img.save("build/icon.png")
    print("build/icon.png gerado da logo (512x512)")
    raise SystemExit

S = 512
img = Image.new("RGBA", (S, S), (0, 0, 0, 255))
d = ImageDraw.Draw(img)

# Placa: fundo preto com borda cinza fina e cantos arredondados
d.rounded_rectangle([16, 16, S - 16, S - 16], radius=48, fill=(5, 5, 5, 255),
                    outline=(120, 120, 120, 255), width=6)

# Corpo do componente: contorno vermelho fino
box = [110, 110, S - 110, S - 110]
d.rectangle(box, outline=(230, 30, 30, 255), width=8)

# Nome do componente em cinza, bem grande (fonte padrão ampliada via bitmap)
# Desenha "U1" com traços simples para não depender de fonte externa.
gray = (170, 170, 170, 255)
# U
d.line([(190, 200), (190, 300)], fill=gray, width=26)
d.line([(190, 300), (260, 300)], fill=gray, width=26)
d.line([(260, 300), (260, 200)], fill=gray, width=26)
# 1
d.line([(320, 200), (320, 300)], fill=gray, width=26)
d.line([(292, 228), (320, 200)], fill=gray, width=22)

# Pinos: círculos vazados ao redor do corpo, um deles vermelho cheio
def pin(cx, cy, r=26, filled=False):
    if filled:
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(230, 30, 30, 255))
    else:
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(200, 200, 200, 255), width=6)

for i, x in enumerate([150, 256, 362]):
    pin(x, 70, filled=(i == 0))       # topo (pino 1 vermelho)
    pin(x, S - 70)                    # base
for y in [180, 256, 332]:
    pin(70, y)                        # esquerda
    pin(S - 70, y)                    # direita

img.save("build/icon.png")
print("build/icon.png gerado (512x512)")
