"""Пиксельное сравнение снимков pixdiff с допуском на антиалиасинг.

Полное совпадение вычисленных цветов (colors.json) — основное доказательство;
этот скрипт — второй рубеж: считает пиксели, отличающиеся заметнее допуска,
чтобы снимки могли быть настоящим гейтом, а не «diff = 0 из-за шума сглаживания».

Usage: python preview/theme-lab/pngdiff.py <dirA> <dirB>
"""
import os
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

try:
    from PIL import Image, ImageChops
except ImportError:
    print("нужен Pillow: python -m pip install pillow")
    sys.exit(2)

TOLERANCE = 3  # на канал; ниже — это антиалиасинг/округление, не смена цвета


def main():
    dir_a, dir_b = sys.argv[1], sys.argv[2]
    files = sorted(f for f in os.listdir(dir_a) if f.endswith(".png"))
    strict_same = tolerated = meaningfully_diff = missing = 0
    worst = []
    for f in files:
        pa, pb = os.path.join(dir_a, f), os.path.join(dir_b, f)
        if not os.path.exists(pb):
            print("нет пары:", f)
            missing += 1
            continue
        a = Image.open(pa).convert("RGB")
        b = Image.open(pb).convert("RGB")
        if a.size != b.size:
            print("размер:", f, a.size, b.size)
            meaningfully_diff += 1
            continue
        if open(pa, "rb").read() == open(pb, "rb").read():
            strict_same += 1
            continue
        diff = ImageChops.difference(a, b)
        hist = diff.convert("L").histogram()
        over = sum(hist[TOLERANCE + 1:])
        total = a.size[0] * a.size[1]
        if over == 0:
            tolerated += 1
            mx = max(i for i, n in enumerate(hist) if n)
            worst.append((f, mx))
        else:
            meaningfully_diff += 1
            print("ЗАМЕТНО:", f, "пикселей >%d: %d (%.4f%%)" % (TOLERANCE, over, 100 * over / total))
    print("\nСнимков: побайтово %d, в пределах допуска %d, заметно %d, без пары %d"
          % (strict_same, tolerated, meaningfully_diff, missing))
    if worst:
        print("в допуске (файл, макс. дельта):", ", ".join("%s=%d" % w for w in worst[:12]))
    if meaningfully_diff or missing:
        print("ИТОГ: снимки различаются заметно")
        sys.exit(1)
    print("ИТОГ: снимки совпадают (в пределах антиалиасинга)")


if __name__ == "__main__":
    main()
