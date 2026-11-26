"""Проба разбора разметки: что видит дерево для заданной подстроки.

Usage: python tools/i18n/probe.py <подстрока> [--file index.html]
"""
import io
import os
import sys

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scan as S  # noqa: E402

args = list(sys.argv[1:])
file_name = "index.html"
if "--file" in args:
    index = args.index("--file")
    file_name = args[index + 1]
    del args[index:index + 2]
needle = args[0] if args else ""

source = io.open(os.path.join(S.ROOT, file_name), encoding="utf-8").read()
tree = S.Tree()
tree.feed(source)
tree.close()


def walk(node, depth):
    label = node.tag if isinstance(node, S.Node) else "#text"
    text = "" if isinstance(node, S.Node) else str(node)[:60].replace("\n", "\\n")
    if needle and needle not in text and label != "#root":
        pass
    if needle and needle in text:
        print("%s%s  %s" % ("  " * depth, label, text))
    if isinstance(node, S.Node):
        for child in node.children:
            walk(child, depth + 1)


print("== текстовые узлы с «%s»" % needle)
walk(tree.root, 0)

blocks = []
S.collect_blocks(tree.root, blocks)
print("\n== блоки: %d, с разметкой: %d" % (len(blocks), sum(1 for _, m in blocks if m)))
for text, markup in blocks:
    if needle and needle not in text and not any(needle in item for item in markup):
        continue
    print("ТЕКСТ: %s" % text[:100].replace("\n", "\\n"))
    for item in markup:
        print("   разметка: %s" % item[:90])

# Отдельно: сколько узлов вообще содержат <code>
count = {"code": 0, "nodes": 0, "with_block_child": 0}


def stats(node):
    if isinstance(node, S.Node):
        count["nodes"] += 1
        if any(isinstance(c, S.Node) and c.tag == "code" for c in node.children):
            count["code"] += 1
        if S.has_block_child(node):
            count["with_block_child"] += 1
        for child in node.children:
            stats(child)


stats(tree.root)
print("\n== статистика: %s" % count)
