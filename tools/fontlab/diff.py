"""Пиксельное сравнение снимков листа: одинаковые картинки при разных шрифтах — дефект.

Считает долю отличающихся пикселей между двумя PNG. Нужен, чтобы не верить хешам
на слово: два снимка могут различаться только антиалиасингом и выглядеть одинаково.

Usage:
  python tools/fontlab/diff.py <a.png> <b.png>
  python tools/fontlab/diff.py --pairs calendar day   (сравнит все пары поверхность×тема)
"""
import io
import os
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

try:
    from PIL import Image
    from PIL import ImageChops
except ImportError:
    print("нужен Pillow: python -m pip install pillow")
    sys.exit(2)

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SHOTS = os.path.join(ROOT, "preview", "fonts", "shots")


def compare(path_a, path_b):
    a = Image.open(path_a).convert("RGB")
    b = Image.open(path_b).convert("RGB")
    if a.size != b.size:
        return {"size": (a.size, b.size), "ratio": 1.0}
    diff = ImageChops.difference(a, b)
    histogram = diff.convert("L").histogram()
    changed = sum(histogram[8:])
    total = a.size[0] * a.size[1]
    return {"size": a.size, "changed": changed, "ratio": changed / total}


def report(path_a, path_b):
    name_a = os.path.basename(path_a)
    name_b = os.path.basename(path_b)
    result = compare(path_a, path_b)
    ratio = result["ratio"]
    verdict = "ОДИНАКОВЫЕ — шрифт не применился" if ratio < 0.001 else "разные"
    print("%-40s %-40s %6.2f%%  %s" % (name_a, name_b, ratio * 100, verdict))
    return ratio


def main():
    if len(sys.argv) >= 3 and not sys.argv[1].startswith("--"):
        report(sys.argv[1], sys.argv[2])
        return

    if len(sys.argv) >= 4 and sys.argv[1] == "--pairs":
        surface, theme = sys.argv[2], sys.argv[3]
        names = sorted(f for f in os.listdir(SHOTS)
                       if f.startswith(surface + "__") and f.endswith("__%s.png" % theme))
        baseline = os.path.join(SHOTS, "%s__now__%s.png" % (surface, theme))
        if not os.path.exists(baseline):
            print("нет базового снимка %s" % baseline)
            return
        print("Базовая линия: now (%s, %s)" % (surface, theme))
        for name in names:
            if "__now__" in name:
                continue
            report(baseline, os.path.join(SHOTS, name))
        return

    # Сводка: для каждой поверхности и темы — сколько столбцов отличается от «сейчас».
    surfaces = sorted({name.split("__")[0] for name in os.listdir(SHOTS)})
    for surface in surfaces:
        names = sorted(os.listdir(SHOTS))
        for theme in ("day", "night"):
            baseline = os.path.join(SHOTS, "%s__now__%s.png" % (surface, theme))
            if not os.path.exists(baseline):
                continue
            same = []
            for name in names:
                if not name.startswith(surface + "__") or not name.endswith("__%s.png" % theme):
                    continue
                if "__now__" in name:
                    continue
                ratio = compare(baseline, os.path.join(SHOTS, name))["ratio"]
                if ratio < 0.001:
                    same.append(name.split("__")[1])
            marking = "ВСЕ СТОЛБЦЫ ОДИНАКОВЫ" if len(same) >= 10 else ("одинаковы: " + ", ".join(same) if same else "ок")
            print("%-12s %-6s %s" % (surface, theme, marking))


if __name__ == "__main__":
    main()
