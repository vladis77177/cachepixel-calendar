"""Сабсет Ark Pixel 10px для поставки: только то, что приложение реально показывает.

Полный файл 88 КБ; в приложении нужны кириллица, латиница, цифры и самые ходовые знаки.
Всё остальное (иероглифы, армянский, грузинский, математика) остаётся в источнике.

Проверки:
  - до и после печатается число знаков в cmap и размер файла;
  - проверяется, что нужные символы на месте (по коду, а не «похоже»);
  - текст лицензии OFL кладётся рядом.

Usage: python tools/fontlab/subset.py
"""
import io
import os
import sys

from fontTools.subset import Subsetter, Options
from fontTools.ttLib import TTFont

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SOURCE = os.path.join(ROOT, "preview", "fonts", "files", "arkpixel10-latin.woff2")
TARGET = os.path.join(ROOT, "assets", "fonts", "arkpixel10.woff2")

# Что оставляем. Набор собирается из двух источников: базовые диапазоны (латиница,
# кириллица, цифры, пунктуация) и все не-ASCII знаки, которые реально встречаются в
# исходниках проекта. Второй источник важнее: без него из подмножества выпадали
# стрелки ↻ ↗ →, ≈ и рамка ─, которые видит пользователь.
RANGES = [
    (0x0020, 0x007E),   # Basic Latin
    (0x00A0, 0x00FF),   # Latin-1 (тире, кавычки, °, ×)
    (0x0301, 0x0301),   # комбинируемое ударение (для «и́» в падежах)
    (0x0400, 0x045F),   # Кириллица
    (0x0490, 0x0491),   # Ґ/ґ
    (0x04B0, 0x04B1),   # Ұ/ұ
    (0x2010, 0x205E),   # тире, многоточие, кавычки, bullet, проценты, примы
    (0x20AC, 0x20AC),   # евро
    (0x2116, 0x2116),   # №
    (0x2122, 0x2122),   # ™
    (0x2190, 0x21FF),   # стрелки, включая ↻ ↗ ↔
    (0x2200, 0x22FF),   # математика: ≈ ≥ ≠
    (0x2500, 0x257F),   # рамки и линии (─ ──)
    (0x25A0, 0x25FF),   # геометрия и отметки
    (0x2605, 0x2606),   # звёздочка (праздники)
    (0x2713, 0x2713),   # галочка
    (0x2717, 0x2717)    # крестик
]

PROJECT_FILES = ["index.html", "widget.html", "app.js", "core.js", "sync.js",
                 "notifications.js", "widget.js", "series-stats.js", "update.js",
                 "styles.css", "widget.css", "widget-night.css", "app.mobile.css",
                 "manifest.webmanifest", "sign.js"]

# Знаков нет в самом Ark Pixel (проверено по cmap источника): «≈» и «≥».
# «≈» стоит в настройках синхронизации и рисуется следующим шрифтом цепочки (Nunito),
# поэтому его отсутствие — не дефект подмножества, а свойство шрифта.
KNOWN_ABSENT_IN_SOURCE = {0x2248, 0x2265}


def used_characters():
    """Все не-ASCII знаки, которые проект реально показывает или называет."""
    codes = set()
    for name in PROJECT_FILES:
        path = os.path.join(ROOT, name)
        if not os.path.exists(path):
            continue
        with io.open(path, encoding="utf-8") as handle:
            text = handle.read()
        for char in text:
            code = ord(char)
            if code > 0x7E and char != "\ufeff":
                codes.add(code)
    return codes


def cmap_size(font):
    codes = set()
    for table in font["cmap"].tables:
        codes.update(table.cmap.keys())
    return codes


def main():
    if not os.path.exists(SOURCE):
        print("Нет источника: %s" % SOURCE)
        print("Забрать заново: python tools/fontlab/borrow.py")
        return 2

    before = TTFont(SOURCE)
    before_codes = cmap_size(before)
    before_size = os.path.getsize(SOURCE)

    options = Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.notdef_outline = True
    options.recalc_bounds = True
    options.drop_tables += ["FFTM"]
    subsetter = Subsetter(options=options)
    requested = set()
    for start, end in RANGES:
        requested.update(range(start, end + 1))
    requested |= used_characters()
    subsetter.populate(unicodes=sorted(requested))
    subsetter.subset(before)
    before.flavor = "woff2"
    os.makedirs(os.path.dirname(TARGET), exist_ok=True)
    before.save(TARGET)

    after = TTFont(TARGET)
    after_codes = cmap_size(after)
    after_size = os.path.getsize(TARGET)

    # Проверяем по факту: все знаки, которые проект встречает в своих файлах, обязаны
    # быть в файле шрифта — кроме тех, которых нет в самом источнике Ark Pixel.
    # Такие (сегодня только «≈» в настройках синхронизации) рисует следующий шрифт
    # цепочки: они стоят в элементах на Nunito, а не на пиксельном семействе.
    wanted = used_characters() - KNOWN_ABSENT_IN_SOURCE
    missing = sorted(code for code in wanted if code not in after_codes)
    fallback = sorted(code for code in KNOWN_ABSENT_IN_SOURCE if code in used_characters())
    print("Источник:              %s" % os.path.basename(SOURCE))
    print("Знаков было:           %d" % len(before_codes))
    print("Знаков стало:          %d" % len(after_codes))
    print("Размер было:           %d КБ" % (before_size // 1024))
    print("Размер стало:          %d КБ" % (after_size // 1024))
    print("Знаков проекта в файле: %d из %d" % (len(wanted) - len(missing), len(wanted)))
    if fallback:
        print("Нет в источнике (рисует следующий шрифт цепочки): %s" % " ".join(
            "U+%04X %s" % (code, chr(code)) for code in fallback))
    if missing:
        print("НЕ НАЙДЕНО:            %s" % " ".join(
            "U+%04X %s" % (code, chr(code)) for code in missing))
    print("Целевой файл:          %s" % os.path.relpath(TARGET, ROOT))

    license_target = os.path.join(ROOT, "assets", "fonts", "OFL-ArkPixel.txt")
    license_source = os.path.join(ROOT, "preview", "fonts", "files", "LICENSE-arkpixel.txt")
    if os.path.exists(license_source):
        with io.open(license_source, encoding="utf-8") as src:
            text = src.read()
        with io.open(license_target, "w", encoding="utf-8", newline="\n") as dst:
            dst.write(text)
        print("Текст лицензии:        %s" % os.path.relpath(license_target, ROOT))

    return 0 if not missing else 1


if __name__ == "__main__":
    sys.exit(main())
