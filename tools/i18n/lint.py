"""Проверка качества инвентаря: не попал ли в перевод код.

Печатает подозрительные строки по признакам: похоже на селектор, на выражение, на
разметку, на путь/адрес, на CSS-значение. Не меняет ничего.
Usage: python tools/i18n/lint.py
"""
import io
import json
import os
import re
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
data = json.load(io.open(os.path.join(ROOT, "i18n", "inventory.json"), encoding="utf-8"))

SUSPECT = [
    ("селектор", re.compile(r"^[.#\[][\w\-.:\[\]=\"'>~+ ]+$")),
    ("выражение", re.compile(r"[{};]|==|!=|\+=|&&|\|\||\)\s*;")),
    ("разметка", re.compile(r"<[a-zA-Z/]+|&[a-z]+;|&#")),
    ("путь или адрес", re.compile(r"^(?:[\w.\-]+/)+|^[a-z]+://|@[a-z]+\.|^\w+\.(?:js|css|html|json|png)")),
    ("css-значение", re.compile(r"^\d+(?:px|sp|dp|rem|em|%)\b|^(?:rgba?|hsl)\(|^-{1,2}[a-z-]+$")),
    ("похоже на ключ", re.compile(r"^[a-zA-Z][\w-]*$")),
    ("одни символы", re.compile(r"^[^\wА-Яа-яЁё]+$")),
]

found = {}
for entry in data["entries"]:
    # Подстановки {N} — это ссылки на разметку или переменные, а не код в тексте.
    probe = re.sub(r"\{\d+\}", "", entry["ru"])
    for label, pattern in SUSPECT:
        if pattern.search(probe):
            found.setdefault(label, []).append(entry)
            break

print("Строк в инвентаре: %d" % len(data["entries"]))
print()
for label, items in sorted(found.items(), key=lambda item: -len(item[1])):
    print("== подозрительные: %s (%d)" % (label, len(items)))
    for entry in items[:12]:
        print("   %-24s %-14s %s" % (entry["key"], entry["source"], entry["ru"][:70].replace("\n", " ")))
    if len(items) > 12:
        print("   ... ещё %d" % (len(items) - 12))
    print()

clean = [entry for entry in data["entries"]
         if not any(pattern.search(entry["ru"]) for _, pattern in SUSPECT)]
print("Похожих на код не найдено: %d" % len(clean))
