"""Пересборка снимка и словаря одной командой.

Порядок важен: scan → analyze → keys. Если поменять местами, ключи выдаются по старому
разбору, и «вынесено 0%» врёт. Baseline (исходный объём волны) не трогаем: он должен
остаться снимком до выноса строк, иначе прогресс всегда будет 100%.

Usage: python tools/i18n/rebuild.py
"""
import os
import subprocess
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HERE = os.path.dirname(os.path.abspath(__file__))
STEPS = ["scan.py", "analyze.py", "keys.py"]


def main():
    for step in STEPS:
        print("== %s" % step)
        result = subprocess.run([sys.executable, os.path.join(HERE, step)], cwd=os.path.dirname(os.path.dirname(HERE)))
        if result.returncode != 0:
            print("  упал с кодом %d" % result.returncode)
            return result.returncode
    print("\nСнимок и словарь пересобраны. Прогресс: node tools/i18n/guard.js")
    return 0


if __name__ == "__main__":
    sys.exit(main())
