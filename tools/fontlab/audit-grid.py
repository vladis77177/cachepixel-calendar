"""Аудит: есть ли пиксельные кегли вне сетки 10.

Проходит по styles.css и widget.css, собирает правила, где объявлена семья шрифта
(или она наследуется как pixel), и печатает те, у которых font-size не кратен 10.
Так видно, где пиксель будет мылиться, а где это обычная проза на Nunito.

Usage: python tools/fontlab/audit-grid.py
"""
import io
import os
import re
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

PIXEL = re.compile(r"var\(--font-pixel\)|var\(--font-num\)|--font-display|\"Tiny5\"|\"Ark Pixel\"|\"Pixelify Sans\"")
BODY = re.compile(r"var\(--font-body\)|\"Nunito\"")
SIZE = re.compile(r"font-size:\s*([\d.]+)px")
ROOT_SIZE = re.compile(r"font-size:\s*([\d.]+)px")


def rules(text):
    """Правила верхнего уровня: имя правила → тело (без вложенных @media)."""
    out = []
    depth = 0
    start = None
    name = None
    for index, char in enumerate(text):
        if char == "{":
            depth += 1
            if depth == 1:
                name = text[start:index].strip().split("\n")[-1].strip()
                body_start = index + 1
        elif char == "}":
            depth -= 1
            if depth == 0:
                out.append((name, text[body_start:index]))
        if char == ";" and depth == 0:
            start = index + 1
        elif char == "\n" and depth == 0:
            start = index + 1
    return out


def inherited_family(selectors, name):
    """Семья правила: своя или у ближайшего предка по имени класса (грубо, по префиксу)."""
    return None


for file_name in ("styles.css", "widget.css"):
    path = os.path.join(ROOT, file_name)
    text = io.open(path, encoding="utf-8").read()
    # Убираем @media-обёртки: их содержимое тоже надо смотреть, поэтому просто снимаем
    # заголовки медиа и закрывающие скобки верхнего уровня.
    flat = re.sub(r"@media[^{]*\{", "", text)
    problems = []
    for name, body in rules(flat):
        size = SIZE.search(body)
        if not size:
            continue
        value = float(size.group(1))
        if abs(value / 10 - round(value / 10)) < 1e-6:
            continue
        has_pixel = bool(PIXEL.search(body))
        has_body = bool(BODY.search(body))
        if has_body and not has_pixel:
            continue  # проза — не наше дело
        problems.append((name, value, "пиксель" if has_pixel else "наследует?"))
    print("== %s: %d подозрительных правил" % (file_name, len(problems)))
    for name, value, kind in problems:
        print("   %-46s %5s px   %s" % (name[:46], value, kind))
