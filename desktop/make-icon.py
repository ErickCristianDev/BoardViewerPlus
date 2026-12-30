#!/usr/bin/env python3
"""Gera ícones de alta qualidade a partir da logo oficial
(../assets/logo.webp, 1600x1600 — verde com chip no meio e setinhas):

- build/icon.png  1024x1024 (Linux/AppImage, macOS e janela/taskbar)
- build/icon.ico  multi-tamanho 16,24,32,48,64,128,256 (Windows)

O .ico multi-tamanho evita o Windows escalar um PNG único e deixar a
logo pixelada na área de trabalho / Explorador / barra de tarefas.
Se a logo não existir, desenha o ícone fallback estilo BoardViewer
clássico nos mesmos formatos.
"""
import os
from PIL import Image, ImageDraw

ICO_SIZES = [(16, 16), (24, 24), (32, 32), (48, 48),
             (64, 64), (128, 128), (256, 256)]
HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.join(HERE, "build")


def save_icons(img):
    """img: PIL Image quadrada grande. Salva PNG 1024 + ICO multi."""
    os.makedirs(BUILD, exist_ok=True)
    png = img.resize((1024, 1024), Image.LANCZOS)
    png.save(os.path.join(BUILD, "icon.png"))
    # O Pillow gera cada tamanho do .ico a partir da imagem maior
    # (256x256), reamostrando com Lanczos: nítido em todos os tamanhos.
    ico_base = img.resize((256, 256), Image.LANCZOS)
    ico_base.save(os.path.join(BUILD, "icon.ico"),
                  format="ICO", sizes=ICO_SIZES)
    print("build/icon.png (1024x1024) e build/icon.ico "
          f"({', '.join(str(s[0]) for s in ICO_SIZES)}) gerados")


def trim_white_border(img):
    """Remove a borda/margem branca em volta do quadrado verde da logo,
    deixando-a full-bleed (logo maior, ocupando todo o ícone).

    1. Detecta o bbox do conteúdo não-branco e recorta.
    2. Os cantos arredondados deixam triângulos brancos: preenche só o
       branco conectado às bordas (flood fill) com o verde escuro da
       borda do quadrado — o branco interno das letras não é tocado.
    3. Recorta o maior quadrado central, sem distorcer.
    """
    import numpy as np
    from scipy import ndimage

    rgb = img.convert("RGB")
    a = np.asarray(rgb).astype(int)
    mask = a.min(axis=2) < 240  # conteúdo não-branco
    ys, xs = np.where(mask)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    a = a[y0:y1, x0:x1]
    mask = mask[y0:y1, x0:x1]

    # verde escuro de referência: mediana dos pixels de conteúdo
    # próximos às bordas do recorte
    edge = np.zeros_like(mask)
    edge[:8, :] = edge[-8:, :] = True
    edge[:, :8] = edge[:, -8:] = True
    ref = np.median(a[edge & mask], axis=0).astype(int)

    # branco conectado às bordas -> verde de referência
    white = ~mask
    labels, _ = ndimage.label(white)
    border_labels = set(np.unique(np.concatenate(
        [labels[0, :], labels[-1, :], labels[:, 0], labels[:, -1]]))) - {0}
    fill = np.isin(labels, list(border_labels))
    a[fill] = ref

    out = Image.fromarray(a.astype("uint8")).convert("RGBA")
    w, h = out.size
    m = min(w, h)
    out = out.crop(((w - m) // 2, (h - m) // 2, (w + m) // 2, (h + m) // 2))
    print(f"borda branca removida: recorte {x1-x0}x{y1-y0}, "
          f"quadrado final {m}x{m}, verde de preenchimento {tuple(ref)}")
    return out


def from_logo():
    logo = os.path.join(HERE, "..", "assets", "logo.webp")
    if not os.path.exists(logo):
        return False
    img = Image.open(logo).convert("RGBA")
    img = trim_white_border(img)
    # salva a logo recortada full-bleed como fonte reutilizável
    full = os.path.join(HERE, "..", "assets", "logo-full.png")
    img.save(full)
    print("assets/logo-full.png salvo (sem borda branca)")
    save_icons(img)
    print("ícones gerados da logo oficial")
    return True


def fallback():
    S = 1024
    img = Image.new("RGBA", (S, S), (0, 0, 0, 255))
    d = ImageDraw.Draw(img)
    k = S / 512  # escala do desenho original 512

    def P(v):
        return v * k

    d.rounded_rectangle([P(16), P(16), S - P(16), S - P(16)],
                        radius=P(48), fill=(5, 5, 5, 255),
                        outline=(120, 120, 120, 255), width=int(P(6)))
    d.rectangle([P(110), P(110), S - P(110), S - P(110)],
                outline=(230, 30, 30, 255), width=int(P(8)))
    gray = (170, 170, 170, 255)
    d.line([(P(190), P(200)), (P(190), P(300))], fill=gray, width=int(P(26)))
    d.line([(P(190), P(300)), (P(260), P(300))], fill=gray, width=int(P(26)))
    d.line([(P(260), P(300)), (P(260), P(200))], fill=gray, width=int(P(26)))
    d.line([(P(320), P(200)), (P(320), P(300))], fill=gray, width=int(P(26)))
    d.line([(P(292), P(228)), (P(320), P(200))], fill=gray, width=int(P(22)))

    def pin(cx, cy, r=26, filled=False):
        cx, cy, r = P(cx), P(cy), P(r)
        if filled:
            d.ellipse([cx - r, cy - r, cx + r, cy + r],
                      fill=(230, 30, 30, 255))
        else:
            d.ellipse([cx - r, cy - r, cx + r, cy + r],
                      outline=(200, 200, 200, 255), width=int(P(6)))

    for i, x in enumerate([150, 256, 362]):
        pin(x, 70, filled=(i == 0))
        pin(x, 512 - 70)
    for y in [180, 256, 332]:
        pin(70, y)
        pin(512 - 70, y)

    save_icons(img)
    print("ícones fallback gerados")


if __name__ == "__main__":
    if not from_logo():
        fallback()
