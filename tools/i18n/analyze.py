"""Свод по инвентарю: уникальные строки, области, признаки сложного перевода.

Из preview/i18n/inventory.json делает preview/i18n/catalog.json:
  - уникальные строки с числом мест и списком ключей;
  - предполагаемая область (по имени файла и полю name/id рядом не всегда видно,
    поэтому область ставится по файлу, а уточняется вручную при выносе);
  - признаки: множественное число (в тексте есть число), подстановка (${...}),
    дата/время, текст только для инструментов сборки.

Печатает только то, что важно для планирования.
Usage: python tools/i18n/analyze.py
"""
import collections
import io
import json
import os
import re
import sys

# Консоль Windows по умолчанию cp1251 и падает на «≈», «—» из интерфейса.
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
INVENTORY = os.path.join(ROOT, "i18n", "inventory.json")
CATALOG = os.path.join(ROOT, "i18n", "catalog.json")

AREA_BY_FILE = {
    "index.html": "ui",
    "widget.html": "widget",
    "app.js": "ui",
    "core.js": "domain",
    "sync.js": "sync",
    "notifications.js": "notify",
    "widget.js": "widget",
    "series-stats.js": "stats",
    "update.js": "update",
    "sign.js": "a11y",
    "manifest.webmanifest": "manifest",
    "calendar_widget.xml": "android",
    "calendar_widget_night.xml": "android",
    "widget_task_row.xml": "android",
    "strings.xml": "android",
}

NUMBER = re.compile(r"\d")
INTERPOLATION = re.compile(r"\$\{|\{[a-z_]+\}|%[sd]")
# Русская дата словом: «26 ноября», «31 декабря 2026» — в английском порядок другой.
DATE_WORD = re.compile(r"(?i)\b\d{1,2}\s+(январ|феврал|март|апрел|ма[йя]|июн|июл|август|сентябр|октябр|ноябр|декабр)")
WEEKDAY_WORD = re.compile(r"(?i)(понедельник|вторник|сред|четверг|пятниц|суббот|воскресен|будн|выходн)")


def main():
    data = json.load(io.open(INVENTORY, encoding="utf-8"))
    entries = data["entries"]

    unique = collections.OrderedDict()
    for entry in entries:
        text = entry["ru"]
        item = unique.setdefault(text, {"ru": text, "keys": [], "sources": [], "kinds": []})
        item["keys"].append(entry["key"])
        if entry["source"] not in item["sources"]:
            item["sources"].append(entry["source"])
        if entry["kind"] not in item["kinds"]:
            item["kinds"].append(entry["kind"])

    catalog = []
    for text, item in unique.items():
        file_names = [os.path.basename(path) for path in item["sources"]]
        areas = sorted({AREA_BY_FILE.get(name, "ui") for name in file_names})
        flags = []
        if NUMBER.search(text):
            flags.append("число")
        if INTERPOLATION.search(text):
            flags.append("подстановка")
        if DATE_WORD.search(text):
            flags.append("дата словом")
        if WEEKDAY_WORD.search(text):
            flags.append("день недели")
        if len(item["keys"]) > 1:
            flags.append("повтор")
        catalog.append({
            "ru": text,
            "area": areas[0] if len(areas) == 1 else "смешанная",
            "areas": areas,
            "files": file_names,
            "keys": item["keys"],
            "flags": flags,
        })

    catalog.sort(key=lambda item: (-len(item["keys"]), item["area"], item["ru"]))

    by_area = collections.Counter(item["area"] for item in catalog)
    flagged = collections.Counter(flag for item in catalog for flag in item["flags"])

    with io.open(CATALOG, "w", encoding="utf-8") as handle:
        json.dump({
            "note": "Уникальные строки CachePixel для перевода. `keys` — места в коде из "
                    "inventory.json. `flags` отмечает то, что нельзя перевести заменой слова: "
                    "числа, подстановки, даты словом, дни недели.",
            "total": len(catalog),
            "byArea": dict(by_area),
            "flags": dict(flagged),
            "strings": catalog,
        }, handle, ensure_ascii=False, indent=2)

    print("Уникальных строк: %d (из %d мест)" % (len(catalog), len(entries)))
    print()
    print("По областям:")
    for area, count in by_area.most_common():
        print("  %-12s %4d" % (area, count))
    print()
    print("Сложные для простой замены:")
    for flag, count in flagged.most_common():
        print("  %-14s %4d" % (flag, count))
    print()
    print("Повторяются в нескольких местах: %d строк" % sum(1 for item in catalog if len(item["keys"]) > 1))
    print()
    print("Образцы помеченных:")
    shown = 0
    for item in catalog:
        if not item["flags"] or "повтор" in item["flags"]:
            continue
        print("  [%s] %s" % (", ".join(item["flags"]), item["ru"][:76]))
        shown += 1
        if shown >= 18:
            break
    print()
    print("Файл: preview/i18n/catalog.json")


if __name__ == "__main__":
    main()
