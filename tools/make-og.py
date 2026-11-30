"""OG-карточка для ссылок: полноэкранный снимок месяца с подписью.

Берёт assets/screenshots/month-day.png, приводит к 2400×1260 и добавляет снизу
тёмную полосу с именем проекта. Запускается вручную (нужен Pillow).

Usage: python tools/make-og.py   (сначала node tools/screenshots.js)
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets", "screenshots", "month-day.png")
OUT = os.path.join(ROOT, "assets", "screenshots", "og.png")
WIDTH, HEIGHT = 2400, 1260
BAR = 150


def font(size, bold=False):
    names = ["segoeui.ttf", "arial.ttf"] if not bold else ["segoeuib.ttf", "arialbd.ttf"]
    for name in names:
        candidate = os.path.join("C:/Windows/Fonts", name)
        if os.path.exists(candidate):
            return ImageFont.truetype(candidate, size)
    return ImageFont.load_default()


def main():
    if not os.path.exists(SRC):
        print("нет %s — сначала запусти node tools/screenshots.js" % SRC)
        return 1
    shot = Image.open(SRC).convert("RGB")
    ratio = WIDTH / shot.width
    shot = shot.resize((WIDTH, round(shot.height * ratio)), Image.LANCZOS)
    canvas = Image.new("RGB", (WIDTH, HEIGHT), (28, 22, 14))
    canvas.paste(shot.crop((0, 0, WIDTH, HEIGHT - BAR)), (0, 0))
    draw = ImageDraw.Draw(canvas)
    draw.text((60, HEIGHT - BAR + 30), "CachePixel", fill=(240, 232, 208), font=font(74, True))
    draw.text((60, HEIGHT - BAR + 108), "Пиксельный календарь с делами · offline · без аккаунтов",
              fill=(176, 200, 130), font=font(34))
    canvas.save(OUT)
    print("Готово: %s (%dx%d, %d КБ)" % (OUT, WIDTH, HEIGHT, os.path.getsize(OUT) // 1024))
    return 0


if __name__ == "__main__":
    sys.exit(main())
