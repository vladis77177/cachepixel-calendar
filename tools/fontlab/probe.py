"""Разведка источников: что реально есть в релизах Ark Pixel и в репозитории Galmuri.

Ничего не скачивает в проект — только печатает найденное, чтобы не гадать по именам.
Usage: python tools/fontlab/probe.py
"""
import json
import urllib.request

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0 Safari/537.36"}


def get_json(url):
    request = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.loads(response.read().decode("utf-8"))


def head(url):
    request = urllib.request.Request(url, headers=UA, method="HEAD")
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.status, response.headers.get("Content-Length")
    except Exception as error:
        return "ERR", str(error)


print("== Ark Pixel: ассеты последнего релиза ==")
release = get_json("https://api.github.com/repos/hunhweb/ark-pixel-font/releases/latest")
print("tag:", release.get("tag_name"))
for asset in release.get("assets", []):
    print("  %-60s %8.1f МБ" % (asset["name"], asset["size"] / 1048576))

print("\n== Ark Pixel: ветки/каталоги с готовыми woff2 ==")
for path in ["dist", "fonts", "build"]:
    status, _ = head("https://raw.githubusercontent.com/hunhweb/ark-pixel-font/master/README.md")
    break
print("master README:", status)

print("\n== Galmuri: ветка и файлы ==")
for branch in ["main", "master"]:
    for path in ["dist/Galmuri11.woff2", "dist/Galmuri11.ttf", "Galmuri11.ttf", "fonts/Galmuri11.ttf"]:
        url = "https://raw.githubusercontent.com/quiple/galmuri/%s/%s" % (branch, path)
        status, size = head(url)
        print("  %-6s %-24s %s %s" % (branch, path, status, size or ""))

print("\n== Проверка кириллицы по Google Fonts CSS ==")
for family in ["Micro 5", "Handjet", "Doto", "Silkscreen", "Jersey 10", "Workbench"]:
    url = "https://fonts.googleapis.com/css2?family=%s&display=swap" % family.replace(" ", "+")
    request = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(request, timeout=30) as response:
        css = response.read().decode("utf-8")
    subsets = sorted(set(__import__("re").findall(r"/\*\s*([a-z-]+)\s*\*/", css)))
    print("  %-12s %s" % (family, ", ".join(subsets)))
