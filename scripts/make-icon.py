#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Иконка Atlas Forge.

Рисуется кодом, без чужих картинок (AGENTS.md §16): тёмный значок с картой —
солнце, две горы и полоса моря. Изображение рисуется в 8× и уменьшается
с LANCZOS, иначе у Pillow рваные края полигонов.

Выход:
  build/icon.ico       — для electron-builder и ярлыков (16…256 px)
  build/icon-256.png   — для README и прочих картинок

Запуск:  python scripts/make-icon.py
"""
import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "build")

SIZE = 256          # итоговый размер
SS = 8              # сглаживание: рисуем в 8 раз больше и уменьшаем
N = SIZE * SS

BG_TOP = (26, 35, 48)
BG_BOTTOM = (10, 13, 18)
SUN = (227, 168, 96)
MOUNTAIN_BACK = (56, 70, 86)
MOUNTAIN_FRONT = (232, 225, 210)
SNOW = (249, 246, 239)
SEA = (30, 73, 85)
SEA_LIGHT = (74, 121, 126)


def px(fraction):
    """Доля от ширины значка в пикселях супер-канвы."""
    return int(round(fraction * N))


def rounded_background(img):
    """Вертикальный градиент внутри скруглённого квадрата, вокруг — прозрачность."""
    grad = Image.new("RGB", (1, N))
    for y in range(N):
        t = y / (N - 1)
        grad.putpixel((0, y), (
            int(BG_TOP[0] + (BG_BOTTOM[0] - BG_TOP[0]) * t),
            int(BG_TOP[1] + (BG_BOTTOM[1] - BG_TOP[1]) * t),
            int(BG_TOP[2] + (BG_BOTTOM[2] - BG_TOP[2]) * t),
        ))
    grad = grad.resize((N, N))
    mask = Image.new("L", (N, N), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, N - 1, N - 1], radius=px(0.19), fill=255
    )
    img.paste(grad, (0, 0), mask)
    return mask


def main():
    os.makedirs(OUT_DIR, exist_ok=True)

    img = Image.new("RGBA", (N, N), (0, 0, 0, 0))
    mask = rounded_background(img)
    d = ImageDraw.Draw(img)

    # солнце — почти касается дальней вершины, как на карте мира
    sun_c = (px(0.755), px(0.255))
    sun_r = px(0.105)
    d.ellipse(
        [sun_c[0] - sun_r, sun_c[1] - sun_r, sun_c[0] + sun_r, sun_c[1] + sun_r],
        fill=SUN,
    )

    # дальняя гора: узкая и тёмная, торчит справа из-за ближней
    d.polygon(
        [(px(0.33), px(0.825)), (px(0.62), px(0.325)), (px(0.92), px(0.825))],
        fill=MOUNTAIN_BACK,
    )

    # ближняя гора: светлая, широкая, слева
    peak_x, peak_y = 0.375, 0.445
    base_y = 0.825
    half_w = 0.31
    d.polygon(
        [(px(peak_x - half_w), px(base_y)), (px(peak_x), px(peak_y)), (px(peak_x + half_w), px(base_y))],
        fill=MOUNTAIN_FRONT,
    )
    # снежная шапка: многоугольник строго по скатам, иначе «плавает» в горе
    cap_t = 0.20
    cap_y = peak_y + (base_y - peak_y) * cap_t
    cap_half = half_w * cap_t
    d.polygon(
        [
            (px(peak_x - cap_half), px(cap_y)),
            (px(peak_x), px(peak_y)),
            (px(peak_x + cap_half), px(cap_y)),
        ],
        fill=SNOW,
    )

    # море: полоса снизу и светлая линия берега
    d.rectangle([0, px(0.80), N, N], fill=SEA)
    d.rectangle([0, px(0.80), N, px(0.817)], fill=SEA_LIGHT)

    # обрезаем всё, что вылезло за скругление
    alpha = img.getchannel("A")
    img.putalpha(Image.composite(alpha, Image.new("L", (N, N), 0), mask))

    icon_sizes = [16, 24, 32, 48, 64, 128, 256]
    base = img.resize((SIZE, SIZE), Image.LANCZOS)
    frames = {s: base.resize((s, s), Image.LANCZOS) for s in icon_sizes}

    ico_path = os.path.join(OUT_DIR, "icon.ico")
    frames[256].save(ico_path, format="ICO", sizes=[(s, s) for s in icon_sizes])

    png_path = os.path.join(OUT_DIR, "icon-256.png")
    base.save(png_path, format="PNG")

    print("ok:", ico_path, os.path.getsize(ico_path), "bytes")
    print("ok:", png_path, os.path.getsize(png_path), "bytes")


if __name__ == "__main__":
    main()
