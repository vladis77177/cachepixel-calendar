"""Второй заход по кандидатам: то, что лежит в релизах GitHub, а не в Google Fonts.

Качает последний релиз, распаковывает zip, выбирает из архива подходящий файл
(предпочитает woff2, ttf пересобирает в woff2 через fontTools) и кладёт
в preview/fonts/files/ под говорящим именем. Пишет отчёт в borrowed2.json.
Usage: python tools/fontlab/borrow2.py
"""
import io
import json
import os
import re
import sys
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "preview", "fonts", "files")
os.makedirs(OUT, exist_ok=True)

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0 Safari/537.36"}

# key -> (repo, [шаблоны архива по приоритету], [шаблоны файлов внутри архива])
WANTED = {
    "spleen": ("fcambus/spleen", [r"spleen-.*\.zip$", r"spleen-.*\.ttf$"], [r"spleen-8x16\.ttf$", r"\.ttf$"]),
    "cozette": ("slavfox/Cozette", [r".*\.zip$"], [r"cozette.*\.woff2$", r"cozette.*\.ttf$"]),
    "fusion": ("TakWolf/fusion-pixel-font", [r"fusion-pixel-font-12px-proportional-ttf\.woff2-.*\.zip$"],
               [r"fusion-pixel-12px-proportional-.*\.woff2$"]),
    "zpix": ("SolidZORO/zpix-pixel-font", [r".*\.zip$", r"zpix\.ttf$"], [r"zpix.*\.ttf$"]),
    "galmuri": ("quiple/galmuri", [r".*\.zip$"], [r"Galmuri11\.woff2$", r"Galmuri11\.ttf$"]),
}


def fetch(url):
    request = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read()


def latest_assets(repo):
    data = json.loads(fetch("https://api.github.com/repos/%s/releases/latest" % repo).decode("utf-8"))
    return data.get("tag_name"), [(a["name"], a["browser_download_url"]) for a in data.get("assets", [])]


def to_woff2(path, name):
    from fontTools.ttLib import TTFont
    font = TTFont(path)
    font.flavor = "woff2"
    target = os.path.join(OUT, name)
    font.save(target)
    os.remove(path)
    return target


def save_bytes(name, data):
    path = os.path.join(OUT, name)
    with open(path, "wb") as handle:
        handle.write(data)
    return path


report = {"saved": {}, "errors": []}

for key, (repo, archive_patterns, file_patterns) in WANTED.items():
    print("== %s (%s)" % (key, repo))
    try:
        tag, assets = latest_assets(repo)
    except Exception as error:
        report["errors"].append("%s: релизы не получены (%s)" % (key, error))
        print("  ! релизы не получены: %s" % error)
        continue
    print("  tag %s, ассетов %d" % (tag, len(assets)))
    picked = None
    for pattern in archive_patterns:
        for name, url in assets:
            if re.search(pattern, name, re.I):
                picked = (name, url)
                break
        if picked:
            break
    if not picked:
        report["errors"].append("%s: под шаблоны нет ассетов (есть: %s)"
                                % (key, ", ".join(n for n, _ in assets)[:200]))
        print("  ! подходящего ассета нет")
        continue
    name, url = picked
    print("  берём %s" % name)
    try:
        blob = fetch(url)
    except Exception as error:
        report["errors"].append("%s: %s не скачался (%s)" % (key, name, error))
        continue

    files = []
    if name.lower().endswith(".zip"):
        try:
            archive = zipfile.ZipFile(io.BytesIO(blob))
        except Exception as error:
            report["errors"].append("%s: zip не открылся (%s)" % (key, error))
            continue
        members = archive.namelist()
        target = None
        for pattern in file_patterns:
            for member in members:
                if re.search(pattern, member, re.I):
                    target = member
                    break
            if target:
                break
        if not target:
            report["errors"].append("%s: внутри нет файла под шаблоны %s (есть: %s)"
                                    % (key, file_patterns, ", ".join(members)[:200]))
            print("  ! внутри архива нет нужного файла")
            continue
        data = archive.read(target)
        extension = os.path.splitext(target)[1].lower()
        local = "%s%s" % (key, extension)
        path = save_bytes(local, data)
        print("  %s -> %s (%d КБ)" % (target, local, len(data) // 1024))
        files.append(local)
        if extension != ".woff2":
            try:
                files = [os.path.basename(to_woff2(path, "%s.woff2" % key))]
                print("  -> %s" % files[0])
            except Exception as error:
                report["errors"].append("%s: woff2 не собрался (%s)" % (key, error))
    else:
        extension = os.path.splitext(name)[1].lower()
        local = "%s%s" % (key, extension)
        path = save_bytes(local, blob)
        files.append(local)
        print("  %s (%d КБ)" % (local, len(blob) // 1024))
        if extension != ".woff2":
            try:
                files = [os.path.basename(to_woff2(path, "%s.woff2" % key))]
                print("  -> %s" % files[0])
            except Exception as error:
                report["errors"].append("%s: woff2 не собрался (%s)" % (key, error))
    report["saved"][key] = {"repo": repo, "tag": tag, "asset": name, "files": files}

with open(os.path.join(ROOT, "preview", "fonts", "borrowed2.json"), "w", encoding="utf-8") as handle:
    json.dump(report, handle, ensure_ascii=False, indent=2)

print("\nОшибки: %d" % len(report["errors"]))
for line in report["errors"]:
    print("  ! " + line)
sys.exit(0)
