"""Извлечение текста для перевода: единый инвентарь по всем слоям.

Три слоя, три разных способа читать:
  1. JS — посимвольный разбор литералов (одинарные, двойные, шаблонные), потому что
     регулярка рвёт шаблон по `${}` и по переносу строки. Подстановки `${...}`
     нормализуются в `{0}`, `{1}` по порядку: так «${n} дела» и «${count} дела»
     становятся одной строкой словаря.
  2. HTML — разбор деревом (см. HtmlText). Регулярками это не решается: текст фразы
     рвётся о вложенные теги, и на выходе получаются обрывки вида «) и код, нажмите».
     Правило: строку даёт элемент, внутри которого нет блочных тегов, а вставленные
     теги становятся подстановками {0}, {1} с сохранением самой разметки.
  3. Android — `res/values/strings.xml` и атрибуты layout.

Ключ инвентаря — `<файл>.<номер>`; он нужен, чтобы правку в словаре можно было вернуть
обратно к конкретному месту в коде.

Пишет i18n/inventory.json.
Usage: python tools/i18n/scan.py
"""
import io
import json
import os
import re
import sys
from html.parser import HTMLParser

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "i18n")
os.makedirs(OUT, exist_ok=True)

CY = re.compile(r"[А-Яа-яЁё]")
INTERP = re.compile(r"\$\{[^{}]*\}")
# Подстановка внутри шаблонного литерала заменяется этим знаком, содержимое ${...}
# не читается: там выражение JS, а не текст. Иначе `${time ? `x` : ""}` растаскивало
# значение на куски, и в словарь попадал фрагмент чужого шаблона.
PLACEHOLDER = "\x00"
# Подстановка в шаблоне и метка разметки — одним проходом, в порядке появления.
TOKEN = re.compile(r"\x00|\$\{[^{}]*\}")

JS_SOURCES = ["app.js", "core.js", "sync.js", "notifications.js", "widget.js",
              "series-stats.js", "update.js", "boot.js", "sign.js"]
HTML_SOURCES = ["index.html", "widget.html"]
JSON_SOURCES = ["manifest.webmanifest"]
XML_SOURCES = ["native/android/res/values/strings.xml",
               "native/android/res/layout/calendar_widget.xml",
               "native/android/res/layout/calendar_widget_night.xml",
               "native/android/res/layout/widget_task_row.xml"]

# Область, которую не переводим: грамматика разбора естественного ввода. Русские
# названия месяцев и слов «утра/дня/вечера/ночи» — это правила парсера, а не подписи
# (решение владельца, план §39.3). Помечаем строками-комментариями, чтобы соседние
# по файлу подписи (например фразы внизу страницы) переводились как обычно.
SKIP_START = "i18n:skip-start"
SKIP_END = "i18n:skip-end"


def skip_lines(text):
    """Номера строк между i18n:skip-start и i18n:skip-end — их литералы не выносим."""
    skipped = set()
    inside = False
    for number, line in enumerate(text.split("\n"), start=1):
        if SKIP_START in line:
            inside = True
            skipped.add(number)
            continue
        if SKIP_END in line:
            inside = False
            skipped.add(number)
            continue
        if inside:
            skipped.add(number)
    return skipped


# Строка — это код, а не текст: селекторы, обработчики, служебные пути.
CODE_MARKERS = ("=>", "querySelector", "classList", "addEventListener", "localStorage",
                "document.", "window.", "new ", "return ", "if (", "case ", "function",
                "console.", "require(", "process.")
# Регулярка целиком или её кусок: это разбор ввода, а не подпись для человека.
REJECT = re.compile(r"\(\?[:=!]|\\[dswbSW]|\{\d+,?\d*\}|\[\^|\\s|\\\.|\^\\|\\\$")
# Служебное свойство ICS: перевод меняет формат файла.
ICS_PROPERTY = re.compile(r"^(?:BEGIN|END|VERSION|PRODID|CALSCALE|METHOD|X-WR|UID|DTSTART|"
                          r"DTEND|DTSTAMP|SUMMARY|DESCRIPTION|RRULE|FREQ|BYDAY|INTERVAL|"
                          r"UNTIL|STATUS|SEQUENCE)[:;]")

# Элементы, которые делят страницу на смысловые куски: текст внутри них — отдельная строка.
BLOCK_TAGS = {
    "address", "article", "aside", "blockquote", "body", "button", "caption", "dd", "details",
    "dialog", "div", "dl", "dt", "fieldset", "figcaption", "figure", "footer", "form", "h1",
    "h2", "h3", "h4", "h5", "h6", "head", "header", "html", "label", "legend", "li", "main",
    "nav", "ol", "option", "p", "pre", "section", "select", "summary", "table", "tbody", "td",
    "tfoot", "th", "thead", "tr", "ul",
}
# Прозрачные элементы: снимаются, текст внутри остаётся частью той же строки.
INLINE_TAGS = {"a", "abbr", "b", "bdi", "bdo", "cite", "data", "dfn", "em", "i", "mark",
               "q", "ruby", "s", "small", "span", "strong", "sub", "sup", "u", "wbr"}
# Элементы-значения: их содержимое — не текст для перевода (файлы, клавиши, код),
# поэтому элемент целиком уходит в подстановку {0} вместе со своей разметкой.
VALUE_TAGS = {"code", "kbd", "samp", "var", "tt", "time", "img", "svg", "use"}
VOID_TAGS = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta",
             "param", "source", "track", "wbr"}


class Node:
    __slots__ = ("tag", "attrs", "children")

    def __init__(self, tag, attrs=None):
        self.tag = tag
        self.attrs = attrs or []
        self.children = []

    def add_text(self, text):
        self.children.append(text)


class Tree(HTMLParser):
    """Разбор страницы в дерево. Скрипты и стили не читаются вовсе."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("#root")
        self.stack = [self.root]
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        name = tag.lower()
        if name in ("script", "style"):
            self.skip += 1
            return
        if self.skip:
            return
        node = Node(name, attrs)
        self.stack[-1].children.append(node)
        if name not in VOID_TAGS:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag.lower() not in VOID_TAGS and self.stack[-1].tag == tag.lower():
            self.stack.pop()

    def handle_endtag(self, tag):
        name = tag.lower()
        if name in ("script", "style"):
            self.skip = max(0, self.skip - 1)
            return
        if self.skip:
            return
        for index in range(len(self.stack) - 1, 0, -1):
            if self.stack[index].tag == name:
                del self.stack[index:]
                break

    def handle_data(self, data):
        if self.skip:
            return
        self.stack[-1].add_text(data)


def attrs_string(tag, attrs):
    pairs = " ".join('%s="%s"' % (name, value if value is not None else "")
                     for name, value in attrs)
    return "<%s%s>" % (tag, (" " + pairs) if pairs else "")


def has_block_child(node):
    return any(isinstance(child, Node) and child.tag in BLOCK_TAGS for child in node.children)


def render(node, markup):
    """Текст узла плюс подстановки вместо вставленных элементов.

    Возвращает строку; разметка (заменённые элементы) дописывается в общий список,
    а в тексте остаются только ссылки {N}. Вложенные элементы разворачиваются в
    родительскую подстановку целиком, поэтому {0} внутри разметки не остаётся.
    """
    parts = []
    for child in node.children:
        if isinstance(child, str):
            parts.append(child)
            continue
        if child.tag in VALUE_TAGS or child.tag == "br":
            if child.tag == "br":
                parts.append("\n")
                continue
            markup.append("%s%s</%s>" % (attrs_string(child.tag, child.attrs),
                                         render_raw(child), child.tag))
            parts.append("{%d}" % (len(markup) - 1))
            continue
        parts.append(render(child, markup))
    return "".join(parts)


def render_raw(node):
    """Разметка элемента со всем содержимым, без ссылок на общий список."""
    parts = []
    for child in node.children:
        if isinstance(child, str):
            parts.append(child)
            continue
        if child.tag in VOID_TAGS:
            parts.append(attrs_string(child.tag, child.attrs))
        else:
            parts.append("%s%s</%s>" % (attrs_string(child.tag, child.attrs),
                                        render_raw(child), child.tag))
    return "".join(parts)


def clean_text(text):
    text = re.sub(r"[ \t\r\f\v]+", " ", text)
    text = re.sub(r"\n{2,}", "\n", text).strip()
    # Осиротевшая пунктуация от снятых тегов: «,» и «)» в начале строки — это хвост
    # предыдущей фразы, а не отдельная подпись.
    text = re.sub(r"^[.,;:)\]}»]+", "", text).strip()
    return text


def leaf_texts(node):
    """Все листья-подписи внутри узла: элементы без дочерних элементов с кириллицей."""
    found = []
    for child in node.children:
        if not isinstance(child, Node) or child.tag in VOID_TAGS:
            continue
        if any(isinstance(g, Node) for g in child.children):
            found.extend(leaf_texts(child))
            continue
        child_markup = []
        text = clean_text(render(child, child_markup))
        if text and CY.search(text):
            found.append((text, child_markup, child))
    return found


def collect_blocks(node, blocks, seen=None):
    if seen is None:
        seen = set()
    if node.tag not in ("#root",) and not has_block_child(node):
        markup = []
        text = clean_text(render(node, markup))
        if text and CY.search(text) and id(node) not in seen:
            seen.add(id(node))
            blocks.append((text, markup))
        # Подписи внутри обёрток (<span><span>Метка</span><strong>Значение</strong></span>)
        # лежат глубже одного уровня. Собираем все листья, иначе такие строки сливаются
        # в одну и ни одну из них нельзя пометить — они оставались русскими.
        for child_text, child_markup, child in leaf_texts(node):
            if child_text != text and id(child) not in seen:
                seen.add(id(child))
                blocks.append((child_text, child_markup))
        return
    for child in node.children:
        if isinstance(child, Node):
            collect_blocks(child, blocks, seen)


def scan_html(source):
    text = io.open(os.path.join(ROOT, source), encoding="utf-8").read()
    cleaned = re.sub(r"<!--[\s\S]*?-->", " ", text)
    tree = Tree()
    tree.feed(cleaned)
    tree.close()
    for match in re.finditer(r'([a-zA-Z][\w:-]*)="([^"]*)"', cleaned):
        add(source, "html-attribute", match.group(2), {"attr": match.group(1)})
    blocks = []
    collect_blocks(tree.root, blocks)
    for block, markup in blocks:
        add(source, "html-text", block, {"markup": markup} if markup else None)


class Literal:
    __slots__ = ("value", "kind", "line")

    def __init__(self, value, kind, line):
        self.value = value
        self.kind = kind
        self.line = line


def js_literals(text):
    """Посимвольный разбор строковых литералов."""
    found = []
    index = 0
    line = 1
    while index < len(text):
        char = text[index]
        if char == "\n":
            line += 1
            index += 1
            continue
        if char == "/" and index + 1 < len(text) and text[index + 1] == "/":
            index = text.find("\n", index)
            if index == -1:
                break
            continue
        if char == "/" and index + 1 < len(text) and text[index + 1] == "*":
            end = text.find("*/", index + 2)
            if end == -1:
                break
            line += text.count("\n", index, end)
            index = end + 2
            continue
        if char in "\"'`":
            quote = char
            start_line = line
            index += 1
            buffer = []
            closed = False
            while index < len(text):
                current = text[index]
                if current == "\\":
                    buffer.append(text[index:index + 2])
                    index += 2
                    continue
                if current == quote:
                    closed = True
                    index += 1
                    break
                if current == "\n":
                    line += 1
                    if quote != "`":
                        break
                if quote == "`" and current == "$" and index + 1 < len(text) and text[index + 1] == "{":
                    depth = 1
                    index += 2
                    interpolation = []
                    while index < len(text) and depth:
                        symbol = text[index]
                        if symbol == "{":
                            depth += 1
                        elif symbol == "}":
                            depth -= 1
                            if depth == 0:
                                index += 1
                                break
                        if symbol == "\n":
                            line += 1
                        interpolation.append(symbol)
                        index += 1
                    # Содержимое ${...} не текст: ставим метку вместо выражения, поэтому
                    # `${time ? "x" : ""}Добавлено` остаётся одной строкой без чужого кода.
                    buffer.append(PLACEHOLDER)
                    continue
                buffer.append(current)
                index += 1
            if closed:
                found.append(Literal("".join(buffer), "template" if quote == "`" else "string", start_line))
            continue
        index += 1
    return found


def normalize(value):
    """${...} и метки-подстановки разметки в {0}, {1} по порядку появления."""
    counter = {"n": 0}

    def replace(_match):
        index = counter["n"]
        counter["n"] += 1
        return "{%d}" % index

    return TOKEN.sub(replace, value)


def looks_like_text(value):
    # Подстановки {N} и метки {N} — ссылки на разметку или переменные, а не код.
    probe = re.sub(r"\{\d+\}", "", value.replace(PLACEHOLDER, ""))
    stripped = value.replace(PLACEHOLDER, "").strip()
    if not stripped or not CY.search(stripped):
        return False
    if len(stripped) > 400:
        return False
    if any(marker in stripped for marker in CODE_MARKERS):
        return False
    if REJECT.search(probe):
        return False
    if ICS_PROPERTY.match(stripped):
        return False
    # Текст, в котором остались только подстановки и знаки, — это не подпись.
    if not re.search(r"[А-Яа-яЁё A-Za-z]", probe):
        return False
    if len(stripped) <= 4 and stripped == stripped.upper():
        return False
    return True


entries = []


# Пробелы и переводы строк в подписях не значат ничего: «{0}\n Поиск» и «{0} Поиск» —
# одна и та же строка. Без этого словарь раздувается вариантами одной подписи.
def squeeze(value):
    return re.sub(r"\s+", " ", value).strip()


def add(source, kind, raw, extra=None):
    # Проверка «это код?» идёт по сырому тексту: подстановки там ещё в виде ${...},
    # а после нормализации {0} они попадали бы под признак регулярки «{2,3}».
    if not looks_like_text(raw):
        return
    value = squeeze(normalize(raw))
    if not value or not CY.search(value):
        return
    entry = {
        "key": "%s.%03d" % (os.path.basename(source).replace(".", "_"), len(entries) + 1),
        "source": source,
        "kind": kind,
        "ru": value,
    }
    if extra:
        entry.update(extra)
    placeholders = len(re.findall(r"\{\d+\}", value))
    if placeholders:
        entry["placeholders"] = placeholders
    entries.append(entry)


def scan_js(source):
    text = io.open(os.path.join(ROOT, source), encoding="utf-8").read()
    skipped = skip_lines(text)
    for literal in js_literals(text):
        if literal.line in skipped:
            continue
        add(source, "js-" + literal.kind, literal.value, {"line": literal.line})


def scan_manifest(source):
    data = json.loads(io.open(os.path.join(ROOT, source), encoding="utf-8").read())
    for field in ("name", "short_name", "description"):
        if isinstance(data.get(field), str):
            add(source, "manifest", data[field], {"field": field})
    for shortcut in data.get("shortcuts", []):
        for field in ("name", "short_name"):
            if isinstance(shortcut.get(field), str):
                add(source, "manifest-shortcut", shortcut[field], {"field": field})


XML_STRING = re.compile(r'<string name="([^"]+)">([^<]*)</string>')
XML_ATTR = re.compile(r'android:(?:text|hint|contentDescription|label)="([^"]*)"')


def scan_xml(source):
    path = os.path.join(ROOT, source)
    if not os.path.exists(path):
        return
    text = io.open(path, encoding="utf-8").read()
    for match in XML_STRING.finditer(text):
        add(source, "android-string", match.group(2), {"name": match.group(1)})
    for match in XML_ATTR.finditer(text):
        add(source, "android-attribute", match.group(1))


for source in HTML_SOURCES:
    scan_html(source)
for source in JS_SOURCES:
    scan_js(source)
for source in JSON_SOURCES:
    scan_manifest(source)
for source in XML_SOURCES:
    scan_xml(source)

USAGE = {
    "index.html": "разметка приложения",
    "widget.html": "страница виджета «Сегодня»",
    "app.js": "основной интерфейс",
    "core.js": "даты, повторы, разбор ввода, праздники",
    "sync.js": "синхронизация",
    "notifications.js": "системные уведомления",
    "widget.js": "виджет: дата, дела",
    "series-stats.js": "статистика серий",
    "update.js": "проверка обновлений",
    "sign.js": "подписи для доступности (aria-label знака)",
    "manifest.webmanifest": "PWA: имя, описание, ярлыки",
    "native/android/res/values/strings.xml": "нативные строки Android",
    "native/android/res/layout/calendar_widget.xml": "системный виджет Android",
    "native/android/res/layout/calendar_widget_night.xml": "системный виджет, ночная тема",
    "native/android/res/layout/widget_task_row.xml": "строка дела в системном виджете",
}

by_source = {}
for entry in entries:
    by_source[entry["source"]] = by_source.get(entry["source"], 0) + 1

with io.open(os.path.join(OUT, "inventory.json"), "w", encoding="utf-8") as handle:
    json.dump({
        "note": "Инвентарь текста CachePixel. Ключ <файл>.<номер> возвращает строку к месту "
                "в коде; подстановки нормализованы в {0}, {1}, поэтому одинаковые сообщения "
                "с разными именами переменных сливаются. `markup` у html-text — вставленные "
                "элементы (например <code>www</code>), которые не переводятся.",
        "counts": {"total": len(entries), "bySource": by_source},
        "usage": USAGE,
        "entries": entries,
    }, handle, ensure_ascii=False, indent=2)

if __name__ == "__main__":
    print("Мест с текстом: %d" % len(entries))
    for source, count in sorted(by_source.items(), key=lambda item: -item[1]):
        print("  %-52s %4d" % (source, count))
    print("\nФайл: i18n/inventory.json")
