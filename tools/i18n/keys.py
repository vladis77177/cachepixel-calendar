"""Ключи и файлы локалей из каталога строк.

Делает три вещи:
  1. i18n/ru.js — русский словарь (ключ → строка) + карта ключей в исходные места;
  2. i18n/en.js — скелет английского с теми же ключами (значения пустые, кроме тех,
     что совпадают в языках: имя бренда, названия форматов, «CachePixel»);
  3. preview/i18n/map.json — ключ → файл, вид и номер места в inventory.json.

Ключи генерируются по областям с числом: `ui.007`. Смысловое имя было бы приятнее, но
при 321 строке и 36 повторах важнее стабильность и однозначная обратная связь с местом в коде.
Порядок детерминированный: сначала область, потом русский текст — значит повторный запуск
не сдвигает уже выданные ключи, пока строку не поменяли.

Usage: python tools/i18n/keys.py
"""
import collections
import io
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CATALOG = os.path.join(ROOT, "i18n", "catalog.json")
OUT_DIR = os.path.join(ROOT, "i18n")
MAP_OUT = os.path.join(ROOT, "i18n", "map.json")

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

# Строки, одинаковые в двух языках: имя продукта и технические названия форматов.
SAME_IN_BOTH = {
    "CachePixel",
    "CachePixel установлен",
    "CachePixel · сервер синхронизации",
    "CachePixel, день ",
}

AREA_ORDER = ["ui", "widget", "android", "manifest", "sync", "notify", "update", "stats",
              "domain", "a11y", "смешанная"]

# Разбор ранее сгенерированного ru.js: нужен, чтобы ключи не переезжали при каждом
# запуске. Иначе правка одной строки сдвигала бы нумерацию и ломала ссылки в коде.
EXISTING_KEY = re.compile(r'^\s*"([a-z0-9]+\.[0-9]{3})":\s*("(?:[^"\\]|\\.)*")\s*,?\s*$')


def previous_keys():
    path = os.path.join(OUT_DIR, "ru.js")
    if not os.path.exists(path):
        return {}
    found = {}
    for line in io.open(path, encoding="utf-8"):
        match = EXISTING_KEY.match(line)
        if not match:
            continue
        try:
            found[json.loads(match.group(2))] = match.group(1)
        except ValueError:
            continue
    return found


def previous_en():
    """Английские значения прошлого выпуска: нужны, чтобы пересборка не стирала перевод."""
    path = os.path.join(OUT_DIR, "en.js")
    if not os.path.exists(path):
        return {}
    found = {}
    for line in io.open(path, encoding="utf-8"):
        match = EXISTING_KEY.match(line)
        if not match:
            continue
        try:
            value = json.loads(match.group(2))
        except ValueError:
            continue
        if value:
            found[match.group(1)] = value
    return found


def previous_ru():
    """Полный словарь прошлого выпуска: ключ → текст.

    Нужен, потому что вынесенная строка уходит из кода (в t("ключ")) и пропадает
    из каталога. Без переноса прошлых ключей пересборка стирала бы вынесенное —
    словарь терял бы строки, а вызовы t("ключ") отдавали бы ключ вместо текста.
    """
    return {key: text for text, key in previous_keys().items()}


def area_of(item):
    area = item.get("area") or "ui"
    if area == "смешанная":
        areas = item.get("areas") or ["ui"]
        area = areas[0]
    return area


def js_string(value):
    return json.dumps(value, ensure_ascii=False)


def build():
    data = json.load(io.open(CATALOG, encoding="utf-8"))
    strings = data["strings"]

    # Ключ, уже выданный строке, не меняем: иначе правка одной фразы переименовала бы
    # ключ и ссылка в коде поехала. Новым строкам номер выдаётся после занятых.
    issued = previous_keys()
    taken = set(issued.values())
    english_prev = previous_en()
    # Вынесенные строки ушли из кода — их ключи надо сохранить и дописать в словарь,
    # иначе вызовы t("ключ") останутся без текста. Область берём из самого ключа.
    # Вынесенные строки ушли из кода — их ключи надо сохранить и дописать в словарь,
    # иначе вызовы t("ключ") останутся без текста. Подмешиваем их к каталогу как
    # готовые записи с зафиксированным ключом (область берём из префикса ключа).
    prior = previous_ru()
    present_keys = {issued.get(item["ru"]) for item in strings}
    carried = sorted(
        ((key, text) for key, text in prior.items() if key not in present_keys),
        key=lambda pair: pair[0],
    )

    grouped = collections.defaultdict(list)
    for item in strings:
        grouped[area_of(item)].append(item)
    for key, text in carried:
        area = key.split(".")[0]
        grouped[area].append({"ru": text, "_fixed_key": key, "keys": [], "files": [], "flags": []})
    for items in grouped.values():
        items.sort(key=lambda item: item["ru"])

    order = [area for area in AREA_ORDER if area in grouped]
    order += [area for area in sorted(grouped) if area not in order]

    ru_lines = [
        "// Русский словарь CachePixel. Сгенерирован tools/i18n/keys.py — правки здесь",
        "// затираются: меняйте текст и запускайте инструмент заново.",
        "// Значение — строка или объект форм числа { one, few, many, other }.",
        "(function (root) {",
        '  "use strict";',
        "  const RU = {",
    ]
    en_lines = [
        "// Английский словарь CachePixel. Ключи те же, что в ru.js.",
        "// Пустое значение = строка ещё не переведена; приложение покажет русскую версию",
        "// (фолбэк в i18n.js), поэтому пустой перевод — не ошибка, а состояние волны.",
        "(function (root) {",
        '  "use strict";',
        "  const EN = {",
    ]
    mapping = {}
    counters = collections.Counter()
    empty = 0
    assigned = set()

    for area in order:
        ru_lines.append("    // ── %s ───────────────────────────────────────────────" % area)
        en_lines.append("    // ── %s ───────────────────────────────────────────────" % area)
        next_number = 1
        for item in grouped[area]:
            text = item["ru"]
            key = item.get("_fixed_key") or issued.get(text)
            # Уже выданный ключ не меняем даже при смене области: строка может уехать
            # из своей области после выноса (в исходнике остался только её HTML-фолбэк),
            # и пере-выдача ключа оборвала бы уже записанные вызовы t("ключ") — именно
            # так терялись notify.001…005. Номер берём из ранее выданного, область —
            # только для новых строк.
            if not key or key in assigned:
                while True:
                    candidate = "%s.%03d" % (area, next_number)
                    next_number += 1
                    if candidate not in taken:
                        key = candidate
                        break
            assigned.add(key)
            taken.add(key)
            counters[area] += 1
            ru_lines.append("    %s: %s," % (js_string(key), js_string(text)))
            english = english_prev.get(key) or (text if text in SAME_IN_BOTH else "")
            if english:
                en_lines.append("    %s: %s," % (js_string(key), js_string(english)))
            else:
                empty += 1
                en_lines.append("    %s: %s," % (js_string(key), js_string(english)))
            mapping[key] = {
                "area": area,
                "ru": item["ru"],
                "flags": item["flags"],
                "places": item["keys"],
                "files": item["files"],
            }
        ru_lines.append("")
        en_lines.append("")

    ru_lines += [
        "  };",
        "",
        "  if (root.PixelI18n) root.PixelI18n.addLocale(\"ru\", RU);",
        "  if (typeof module !== \"undefined\" && module.exports) module.exports = RU;",
        "})(typeof window !== \"undefined\" ? window : globalThis);",
        "",
    ]
    en_lines += [
        "  };",
        "",
        "  if (root.PixelI18n) root.PixelI18n.addLocale(\"en\", EN);",
        "  if (typeof module !== \"undefined\" && module.exports) module.exports = EN;",
        "})(typeof window !== \"undefined\" ? window : globalThis);",
        "",
    ]

    os.makedirs(OUT_DIR, exist_ok=True)
    for name, lines in (("ru.js", ru_lines), ("en.js", en_lines)):
        with io.open(os.path.join(OUT_DIR, name), "w", encoding="utf-8", newline="\n") as handle:
            handle.write("\n".join(lines))

    with io.open(MAP_OUT, "w", encoding="utf-8") as handle:
        json.dump({
            "note": "Карта: ключ i18n → область, русский текст, места в коде (ключи inventory.json), "
                    "признаки сложного перевода. Нужна, чтобы правка текста находила своё место.",
            "counts": {area: counters[area] for area in order},
            "emptyEnglish": empty,
            "keys": mapping,
        }, handle, ensure_ascii=False, indent=2)

    print("Ключей: %d (из них с пустым английским: %d)" % (len(mapping), empty))
    for area in order:
        print("  %-12s %4d" % (area, counters[area]))
    print()
    print("Файлы: i18n/ru.js, i18n/en.js, i18n/map.json")


if __name__ == "__main__":
    build()
