"""Что есть в каком файле шрифта: проверка нужных знаков по cmap.

Пишет отчёт в файл, потому что консоль Windows режет часть символов.
Usage: python tools/fontlab/glyphs.py <файл> [<файл> ...]
"""
import io
import os
import sys

from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT = [
    os.path.join(ROOT, "preview", "fonts", "files", "arkpixel10-latin.woff2"),
    os.path.join(ROOT, "assets", "fonts", "arkpixel10.woff2"),
    os.path.join(ROOT, "assets", "fonts", "pixelify-cyrillic.woff2"),
    os.path.join(ROOT, "assets", "fonts", "tiny5.woff2"),
    os.path.join(ROOT, "assets", "fonts", "nunito-cyrillic.woff2")
]
WANTED = [0x2248, 0x2265, 0x2192, 0x2197, 0x21BB, 0x2500, 0x2605, 0x25A1,
          0x2713, 0x2717, 0x00D7, 0x00B7, 0x2013, 0x2014, 0x2026, 0x2116]

files = sys.argv[1:] or DEFAULT
lines = []
for path in files:
    if not os.path.exists(path):
        lines.append("%-34s НЕТ ФАЙЛА" % os.path.basename(path))
        continue
    font = TTFont(path, lazy=True)
    codes = set()
    for table in font["cmap"].tables:
        codes.update(table.cmap.keys())
    have = [code for code in WANTED if code in codes]
    miss = [code for code in WANTED if code not in codes]
    lines.append("%-34s знаков %5d   есть %2d/%d   нет: %s"
                 % (os.path.basename(path), len(codes), len(have), len(WANTED),
                    " ".join("U+%04X" % code for code in miss)))

out = os.path.join(os.environ.get("TEMP", "."), "glyphs.txt")
with io.open(out, "w", encoding="utf-8") as handle:
    handle.write("\n".join(lines) + "\n")
print("Отчёт: %s" % out)
for line in lines:
    safe = line.encode("ascii", "replace").decode("ascii")
    print(safe)
