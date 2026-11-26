"""Свод непереводимого и служебного: то, что не должно попасть в словарь.

Печатает кандидатов в исключения отдельными группами, чтобы решение было видно
глазами и его можно было зафиксировать в коде. Ничего не меняет.
Usage: python tools/i18n/review.py [--limit N]
"""
import io
import json
import os
import re
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
data = json.load(io.open(os.path.join(ROOT, "i18n", "inventory.json"), encoding="utf-8"))
entries = data["entries"]

limit = 14
if "--limit" in sys.argv:
    limit = int(sys.argv[sys.argv.index("--limit") + 1])

GROUPS = [
    ("дубли внутри одного файла (сводить к одному ключу)", None),
    ("подписи из одного слова — проверяем, что это интерфейс", re.compile(r"^\S+$")),
    ("числа и даты внутри строки", re.compile(r"\d")),
    ("текст, начинающийся со знака препинания (старый обрывок?)", re.compile(r"^[.,;:)\]}»]")),
    ("латиница вперемешку (пути, адреса, имена файлов)", re.compile(r"[A-Za-z]{3,}")),
]

by_text = {}
for entry in entries:
    by_text.setdefault(entry["ru"], []).append(entry)

print("Всего мест: %d, уникальных строк: %d" % (len(entries), len(by_text)))
print()

duplicates = [(text, places) for text, places in by_text.items() if len(places) > 1]
duplicates.sort(key=lambda item: -len(item[1]))
print("== повторяются в разных местах: %d" % len(duplicates))
for text, places in duplicates[:limit]:
    files = sorted({os.path.basename(place["source"]) for place in places})
    print("  %2d× %-70s %s" % (len(places), text[:70].replace("\n", "\\n"), ", ".join(files)))
if len(duplicates) > limit:
    print("  ... ещё %d" % (len(duplicates) - limit))

for title, pattern in GROUPS[1:]:
    items = [text for text in by_text if pattern.search(text)]
    print("\n== %s: %d" % (title, len(items)))
    for text in items[:limit]:
        print("   %s" % text[:88].replace("\n", "\\n"))
    if len(items) > limit:
        print("   ... ещё %d" % (len(items) - limit))
