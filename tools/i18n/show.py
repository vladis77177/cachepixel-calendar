"""Печать инвентаря по источникам — чтобы глазами проверить, что попало в список.

Usage: python tools/i18n/show.py [файл ...] [--limit N]
"""
import io
import json
import os
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PATH = os.path.join(ROOT, "i18n", "inventory.json")


def main():
    args = [a for a in sys.argv[1:]]
    limit = 20
    if "--limit" in args:
        index = args.index("--limit")
        limit = int(args[index + 1])
        del args[index:index + 2]
    data = json.load(io.open(PATH, encoding="utf-8"))
    entries = data["entries"]
    sources = args or sorted(set(entry["source"] for entry in entries))
    for source in sources:
        items = [entry for entry in entries if entry["source"] == source]
        if not items:
            continue
        print("== %s  (%d строк)" % (source, len(items)))
        for entry in items[:limit]:
            text = entry["ru"].replace("\n", " ")
            print("   %-24s %-18s %s" % (entry["key"], entry["kind"], text[:88]))
        if len(items) > limit:
            print("   ... ещё %d" % (len(items) - limit))
        print()


if __name__ == "__main__":
    main()
