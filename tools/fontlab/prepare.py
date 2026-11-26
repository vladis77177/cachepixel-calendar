"""Сборка столбцов листа: один файл на кандидата.

Google-шрифты приезжают сабсетами (кириллица отдельно от латиницы). Браузер по
нескольким @font-face с одной семьёй без unicode-range возьмёт последний файл и
потеряет кириллицу, поэтому сабсеты склеиваются в один woff2 здесь.

Читает preview/fonts/files/, пишет:
  - preview/fonts/files/<id>.woff2 — готовый файл кандидата;
  - preview/fonts/fonts.json — столбцы листа (базовые + кандидаты).
Usage: python tools/fontlab/prepare.py
"""
import json
import os
import shutil

from fontTools import merge
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FILES = os.path.join(ROOT, "preview", "fonts", "files")

# База: как есть сейчас и три крайних случая, которые уже могут принять решение.
BASE = [
    {"id": "now", "label": "Сейчас: Tiny5 + Pixelify", "kind": "base", "license": "", "apply": {}},
    {"id": "nunito", "label": "Вариант C: всё Nunito 800", "kind": "base", "license": "OFL-1.1",
     "apply": {"Pixelify Sans": ["assets/fonts/nunito-cyrillic.woff2", "assets/fonts/nunito-latin.woff2"],
               "Tiny5": ["assets/fonts/nunito-cyrillic.woff2", "assets/fonts/nunito-latin.woff2"]}},
    {"id": "pixelify", "label": "Pixelify везде (и в крупном)", "kind": "base", "license": "OFL-1.1",
     "apply": {"Pixelify Sans": ["assets/fonts/pixelify-cyrillic.woff2", "assets/fonts/pixelify-latin.woff2"],
               "Tiny5": ["assets/fonts/pixelify-cyrillic.woff2", "assets/fonts/pixelify-latin.woff2"]}},
    {"id": "tiny5", "label": "Tiny5 везде (и в мелком)", "kind": "base", "license": "OFL-1.1",
     "apply": {"Pixelify Sans": ["assets/fonts/tiny5.woff2"], "Tiny5": ["assets/fonts/tiny5.woff2"]}},
]

# Кандидаты: source — файлы в files/, из которых собирается один <id>.woff2.
# Кириллица в каждом подтверждена tools/fontlab/check.py, а не по описанию.
CANDIDATES = [
    {"id": "arkpixel10", "label": "Ark Pixel 10px", "license": "OFL-1.1",
     "source": ["arkpixel10-latin.woff2"],
     "note": "нарисован под 10px, кириллица в файле"},
    {"id": "arkpixel12", "label": "Ark Pixel 12px", "license": "OFL-1.1",
     "source": ["arkpixel12-latin.woff2"],
     "note": "нарисован под 12px"},
    {"id": "galmuri", "label": "Galmuri11", "license": "OFL-1.1",
     "source": ["galmuri.woff2"],
     "note": "корейский пиксельный, плотная буква"},
    {"id": "fusion", "label": "Fusion Pixel 12px", "license": "OFL-1.1",
     "source": ["fusion.woff2"],
     "note": "родня Ark Pixel, крупнее штрих"},
    {"id": "cozette", "label": "Cozette", "license": "MIT",
     "source": ["cozette.woff2"],
     "note": "моноширинный 6x13, терминальный вид"},
    {"id": "zpix", "label": "Zpix", "license": "не подтверждена",
     "source": ["zpix.woff2"],
     "note": "лицензия неясна: решение только после проверки"},
    {"id": "spleen", "label": "Spleen 8x16", "license": "BSD-2-Clause",
     "source": ["spleen.woff2"],
     "note": "растровый, требует точного кегля"},
    {"id": "handjet", "label": "Handjet", "license": "OFL-1.1",
     "source": ["handjet-cyrillic.woff2", "handjet-cyrillic-ext.woff2", "handjet-latin.woff2"],
     "note": "вариативный, штрих тонкий: проверяем на 16px+"},
]


def build_merged(candidate):
    """Склеивает сабсеты в один файл. Один источник — просто копия."""
    target = os.path.join(FILES, "%s.woff2" % candidate["id"])
    sources = [os.path.join(FILES, name) for name in candidate["source"]]
    for path in sources:
        if not os.path.exists(path):
            return None, "нет файла %s" % os.path.basename(path)
    if len(sources) == 1:
        if os.path.abspath(sources[0]) != os.path.abspath(target):
            shutil.copyfile(sources[0], target)
        return target, None
    # Merger принимает пути, а не объекты шрифтов, поэтому сабсеты сначала
    # распаковываются в ttf рядом.
    plain = []
    for index, path in enumerate(sources):
        font = TTFont(path)
        font.flavor = None
        temp = os.path.join(FILES, "._merge_%s_%d.ttf" % (candidate["id"], index))
        font.save(temp)
        plain.append(temp)
    try:
        merged = merge.Merger().merge(plain)
    except Exception as error:
        return None, "не склеился: %s" % error
    finally:
        for temp in plain:
            if os.path.exists(temp):
                os.remove(temp)
    merged.flavor = "woff2"
    merged.save(target)
    return target, None


def main():
    columns = list(BASE)
    errors = []
    for candidate in CANDIDATES:
        path, error = build_merged(candidate)
        if error:
            errors.append("%s: %s" % (candidate["id"], error))
            continue
        size = os.path.getsize(path) // 1024
        column = {
            "id": candidate["id"],
            "label": "%s (%d КБ)" % (candidate["label"], size),
            "kind": "candidate",
            "license": candidate["license"],
            "note": candidate["note"],
            "files": ["preview/fonts/files/%s.woff2" % candidate["id"]],
            "apply": {
                "Pixelify Sans": ["preview/fonts/files/%s.woff2" % candidate["id"]],
                "Tiny5": ["preview/fonts/files/%s.woff2" % candidate["id"]]
            }
        }
        columns.append(column)
        print("  %-12s %-28s %4d КБ  %s" % (candidate["id"], candidate["label"], size, candidate["license"]))

    # Файлы базовых столбцов — для листа (он показывает столбец как файл).
    for column in columns:
        column.setdefault("files", [])
        if column["id"] == "now":
            column["files"] = []
        elif not column["files"] and column["id"] in ("nunito", "pixelify", "tiny5"):
            first = next(iter(column["apply"].values()))
            column["files"] = list(first)

    payload = {
        "note": "fonts.json — столбцы листа сравнения. `apply` перечисляет семейства из "
                "styles.css/widget.css, которые перекрывает столбец (Pixelify Sans и Tiny5 — "
                "пиксельные; Nunito остаётся по правилу цифр). `files` — один готовый файл "
                "претендента, собранный tools/fontlab/prepare.py.",
        "fonts": columns
    }
    out = os.path.join(ROOT, "preview", "fonts", "fonts.json")
    with open(out, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)

    print("\nСтолбцов: %d (базовых 4, кандидатов %d)" % (len(columns), len(columns) - 4))
    if errors:
        print("Не собрались:")
        for line in errors:
            print("  ! " + line)


if __name__ == "__main__":
    main()
