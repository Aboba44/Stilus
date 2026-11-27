#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Иконка Stilus из логотипа.

Источник — квадратный кроп логотипа `src/assets/stilus-icon.png` (наш
собственный знак, AGENTS.md §16). Скрипт делает из него иконку приложения
с прозрачными скруглёнными углами, как у значка в шапке.

Выход:
  build/icon.ico       — для electron-builder, ярлыков и установщика (16…256 px)
  build/icon-256.png   — для README и прочих картинок

Запуск:  python scripts/make-icon.py
"""
import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "src", "assets", "stilus-icon.png")
OUT_DIR = os.path.join(ROOT, "build")

SIZE = 256
ICON_SIZES = [16, 24, 32, 48, 64, 128, 256]
RADIUS = 0.2  # доля стороны: те же скруглённые углы, что у значка в шапке


def load_source():
    img = Image.open(SRC).convert("RGBA")
    side = min(img.width, img.height)
    left = (img.width - side) // 2
    top = (img.height - side) // 2
    if side != img.width or side != img.height:
        img = img.crop((left, top, left + side, top + side))
    return img.resize((SIZE, SIZE), Image.LANCZOS)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)

    base = load_source()
    mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, SIZE - 1, SIZE - 1], radius=int(round(SIZE * RADIUS)), fill=255
    )
    base.putalpha(mask)

    ico_path = os.path.join(OUT_DIR, "icon.ico")
    frames = [base.resize((s, s), Image.LANCZOS) for s in ICON_SIZES]
    frames[-1].save(ico_path, format="ICO", sizes=[(s, s) for s in ICON_SIZES])

    png_path = os.path.join(OUT_DIR, "icon-256.png")
    base.save(png_path, format="PNG")

    print("ok:", ico_path, os.path.getsize(ico_path), "bytes")
    print("ok:", png_path, os.path.getsize(png_path), "bytes")


if __name__ == "__main__":
    main()
