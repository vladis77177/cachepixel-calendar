"""Список мест с letter-spacing: видно, где трекинг дробный, а где целый.

Дробный трекинг у пиксельного шрифта уводит глифы с сетки к концу строки.
Usage: python tools/fontlab/tracking-list.py
"""
import io
import os
import re
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

for file_name in ("styles.css", "widget.css"):
    text = io.open(os.path.join(ROOT, file_name), encoding="utf-8").read()
    print("== %s" % file_name)
    for match in re.finditer(r"([^{}]+)\{([^{}]*)\}", text):
        name = match.group(1).strip().split("\n")[-1].strip()
        body = match.group(2)
        tracking = re.search(r"letter-spacing:\s*([^;]+);", body)
        if not tracking:
            continue
        value = tracking.group(1).strip()
        if value in ("normal", "0", "0px"):
            continue
        family = re.search(r"font-family:\s*([^;]+);", body)
        size = re.search(r"font-size:\s*([\d.]+)px", body)
        numeric = re.match(r"^([\d.]+)px$", value)
        whole = numeric and abs(float(numeric.group(1)) - round(float(numeric.group(1)))) < 1e-9
        print("   %-40s ls=%-9s %-8s fam=%-26s size=%s"
              % (name[:40], value, "целый" if whole else "ДРОБНЫЙ",
                 (family.group(1)[:26] if family else "—"),
                 (size.group(1) if size else "—")))
