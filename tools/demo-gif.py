"""GIF-обзор для README и поста: собирает кадры из assets/screenshots/.

Кадр — готовый снимок, приведённый к одной ширине; подпись снизу рисуется шрифтом
PIL по умолчанию. Скрипт запускается вручную (нужен Pillow), в проверках не участвует.

Usage: python tools/demo-gif.py
"""
import os
import sys


sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "assets", "screenshots")
OUT = os.path.join(ROOT, "assets", "demo.gif")

WIDTH = 560
DURATION = 1600
FRAMES = [
    ("month-day.png", "CachePixel — месячный вид"),
    ("theme-forest.png", "Тема «Лесная ночь»"),
    ("settings.png", "Свои темы в настройках"),
    ("day-dialog.png", "Дела на день"),
    ("widget-day.png", "Виджет «Сегодня»"),
    ("year-day.png", "Год целиком"),
]


def caption_font():
    """Шрифт с кириллицей: у шрифта PIL по умолчанию её нет, подписи выходят квадратами."""
    for candidate in [
        "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/segoeui.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]:
        if os.path.exists(candidate):
            return ImageFont.truetype(candidate, 16)
    return ImageFont.load_default()


def frame(path, caption, font):
    image = Image.open(path).convert("RGB")
    ratio = WIDTH / image.width
    image = image.resize((WIDTH, max(1, round(image.height * ratio))), Image.LANCZOS)
    canvas = Image.new("RGB", (WIDTH, image.height + 34), (28, 22, 14))
    canvas.paste(image, (0, 0))
    draw = ImageDraw.Draw(canvas)
    draw.text((10, image.height + 9), caption, fill=(240, 232, 208), font=font)
    return canvas


def main():
    missing = [name for name, _ in FRAMES if not os.path.exists(os.path.join(SHOTS, name))]
    if missing:
        print("нет снимков: %s\nсначала запусти node tools/screenshots.js" % ", ".join(missing))
        return 1
    font = caption_font()
    images = [frame(os.path.join(SHOTS, name), caption, font) for name, caption in FRAMES]
    images[0].save(OUT, save_all=True, append_images=images[1:], duration=DURATION, loop=0, optimize=True)
    print("Готово: %s (%d КБ)" % (OUT, os.path.getsize(OUT) // 1024))
    return 0


if __name__ == "__main__":
    sys.exit(main())
