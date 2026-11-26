"""Забор шрифтов-кандидатов для листа сравнения.

Кладёт файлы в preview/fonts/files/ и пишет preview/fonts/borrowed.json со списком
того, что реально скачалось. Ничего не выдумывает: если семейство не нашлось в
ожидаемом виде — пишет ошибку в отчёт, а не подставляет что-то похожее.

Usage: python tools/fontlab/borrow.py
"""
import json
import os
import re
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "preview", "fonts", "files")
os.makedirs(OUT, exist_ok=True)

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")

report = {"google": {}, "github": {}, "errors": []}


def get(url, ua=UA):
    request = urllib.request.Request(url, headers={"User-Agent": ua})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def save(name, data):
    path = os.path.join(OUT, name)
    with open(path, "wb") as handle:
        handle.write(data)
    print("  %s  %d байт" % (name, len(data)))
    return path


def from_google(key, family, weights="400"):
    """Google Fonts CSS API: берём кириллический и латинский сабсеты в woff2."""
    css_url = "https://fonts.googleapis.com/css2?family=%s:wght@%s&display=swap" % (
        family.replace(" ", "+"), weights)
    try:
        css = get(css_url).decode("utf-8")
    except Exception as error:
        report["errors"].append("%s: CSS не получен (%s)" % (key, error))
        return
    blocks = re.findall(r"/\*\s*([a-z-]+)\s*\*/\s*@font-face\s*\{(.*?)\}", css, re.S)
    picked = []
    for name, body in blocks:
        if name not in ("cyrillic", "cyrillic-ext", "latin"):
            continue
        for weight in weights.split(";"):
            needle = "font-weight: %s;" % weight
            if needle not in body:
                continue
            match = re.search(r"url\((https://[^)]+\.woff2)\)", body)
            if not match:
                continue
            suffix = "" if len(weights.split(";")) == 1 else "-w" + weight
            picked.append((name + suffix, match.group(1)))
    if not picked:
        report["errors"].append("%s: в CSS нет кириллического сабсета" % key)
        return
    files = []
    for name, url in picked:
        file_name = "%s-%s.woff2" % (key, name)
        save(file_name, get(url))
        files.append(file_name)
    report["google"][key] = {"family": family, "weights": weights.split(";"), "files": files}


def github_latest_assets(repo):
    url = "https://api.github.com/repos/%s/releases/latest" % repo
    data = json.loads(get(url).decode("utf-8"))
    return [(asset["name"], asset["browser_download_url"]) for asset in data.get("assets", [])]


def from_github_release(key, repo, prefer, convert=None):
    """Скачивает из последнего релиза GitHub первый ассет, подходящий под шаблоны."""
    try:
        assets = github_latest_assets(repo)
    except Exception as error:
        report["errors"].append("%s: релизы не получены (%s)" % (key, error))
        return
    best = None
    for pattern in prefer:
        for name, url in assets:
            if re.search(pattern, name, re.I):
                best = (name, url)
                break
        if best:
            break
    if not best:
        report["errors"].append("%s: под шаблоны %s нет ассетов (есть: %s)"
                                % (key, prefer, ", ".join(n for n, _ in assets)[:300]))
        return
    name, url = best
    ext = os.path.splitext(name)[1].lower()
    local = "%s%s" % (key, ext)
    print("  %s из %s" % (name, repo), end="")
    save(local, get(url))
    files = [local]
    if ext != ".woff2" and convert:
        converted = convert(local)
        if converted:
            files = [converted]
    report["github"][key] = {"repo": repo, "asset": name, "files": files}


def from_github_raw(key, repo, path, name):
    url = "https://raw.githubusercontent.com/%s/%s" % (repo, path)
    try:
        save(name, get(url))
    except Exception as error:
        report["errors"].append("%s: raw не получен (%s)" % (key, error))
        return
    report["github"][key] = {"repo": repo, "asset": path, "files": [name]}


def to_woff2(local):
    """ttf/otf -> woff2 тем, что есть в системе (fontTools + brotli)."""
    try:
        from fontTools.ttLib import TTFont
    except ImportError:
        report["errors"].append("%s: нет fontTools, конвертация в woff2 пропущена" % local)
        return None
    path = os.path.join(OUT, local)
    target = os.path.splitext(path)[0] + ".woff2"
    try:
        font = TTFont(path)
        font.flavor = "woff2"
        font.save(target)
    except Exception as error:
        report["errors"].append("%s: woff2 не собрался (%s)" % (local, error))
        return None
    print("  -> %s" % os.path.basename(target))
    os.remove(path)
    return os.path.basename(target)


def main():
    print("Google Fonts")
    from_google("micro5", "Micro 5")
    from_google("handjet", "Handjet", "400")
    from_google("doto", "Doto", "400;700")
    from_google("silkscreen", "Silkscreen", "400;700")
    from_google("jersey10", "Jersey 10", "400")
    from_google("workbench", "Workbench", "400")

    print("GitHub releases")
    # Ark Pixel: в релизе лежат архивы и отдельные woff2 под конкретные кегли.
    from_github_release(
        "arkpixel-12", "hunhweb/ark-pixel-font",
        [r"ark-pixel-font-16px-proportional-.*\.zip$", r"ark-pixel-font-16px-.*\.ttf$"],
        convert=to_woff2)

    print("GitHub raw (сборки из репозиториев)")
    # Galmuri: репозиторий отдаёт готовые woff2 в dist.
    from_github_raw("galmuri11", "quiple/galmuri", "dist/Galmuri11.woff2", "galmuri11.woff2")
    from_github_raw("galmuri7", "quiple/galmuri", "dist/Galmuri7.woff2", "galmuri7.woff2")

    with open(os.path.join(ROOT, "preview", "fonts", "borrowed.json"), "w", encoding="utf-8") as handle:
        json.dump(report, handle, ensure_ascii=False, indent=2)
    print("\nОшибки: %d" % len(report["errors"]))
    for line in report["errors"]:
        print("  ! " + line)


if __name__ == "__main__":
    sys.exit(main())
