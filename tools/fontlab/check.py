"""Проверка, что в файле шрифта есть кириллица, и в каких кеглях он нарисован.

Печатает по каждому файлу: сколько знаков кириллицы, есть ли Ё, unitsPerEm,
OS/2 usWeightClass и имя семейства. Ничего не меняет.
Usage: python tools/fontlab/check.py [каталог ...]
"""
import os
import sys

from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CYRILLIC = [ord("а"), ord("я"), ord("А"), ord("Я"), ord("ё"), ord("Ё"),
            ord("б"), ord("в"), ord("д"), ord("ж"), ord("ф"), ord("ц"), ord("ш"), ord("щ")]
SAMPLE = "2 ноября 2026 · ВЫПОЛНЕНО · Ёж"


def describe(path):
    try:
        font = TTFont(path, fontNumber=0, lazy=True)
    except Exception as error:
        return "  !! не открылся: %s" % error
    cmap = set()
    for table in font["cmap"].tables:
        cmap.update(table.cmap.keys())
    cyrillic = [code for code in range(0x400, 0x460) if code in cmap]
    has_yo = ord("ё") in cmap and ord("Ё") in cmap
    missing = [chr(code) for code in CYRILLIC if code not in cmap]
    family = ""
    try:
        names = font["name"]
        family = names.getDebugName(1) or names.getDebugName(4) or "?"
    except Exception:
        pass
    weight = getattr(font["OS/2"], "usWeightClass", "?") if "OS/2" in font else "?"
    upem = font["head"].unitsPerEm if "head" in font else "?"
    lines = [
        "  семейство: %s | вес %s | unitsPerEm %s | %d КБ" % (
            family, weight, upem, os.path.getsize(path) // 1024),
        "  кириллица: %d знаков (U+0400-045F), Ё/ё: %s%s" % (
            len(cyrillic), "есть" if has_yo else "НЕТ",
            (", нет: " + "".join(missing)) if missing else ""),
        "  проба: %s" % SAMPLE,
    ]
    return "\n".join(lines)


def main():
    roots = sys.argv[1:] or [os.path.join(ROOT, "preview", "fonts", "files")]
    for root in roots:
        print("== %s" % root)
        if os.path.isdir(root):
            files = sorted(f for f in os.listdir(root) if f.lower().endswith((".woff2", ".ttf", ".otf")))
        else:
            files = [root]
        for name in files:
            path = name if os.path.isabs(name) else os.path.join(root, name)
            print(" %s" % name)
            print(describe(path))
        print()


if __name__ == "__main__":
    main()
