// Кодмод HTML-слоя локализации: проставляет data-i18n / data-i18n-attr.
//
// Текст в разметке НЕ удаляется: он остаётся фолбэком (первый кадр, JS выключен),
// а i18n.applyDom() подставит ту же (русскую) или переведённую строку. Поэтому
// при lang=ru вид обязан совпасть попиксельно.
//
// Сопоставление мест — зеркало tools/i18n/scan.py: прозрачные теги (span, b, strong…)
// сливаются в текст родителя, а «ценные» (code, svg, img, time…) становятся
// подстановкой {N}. Это единственный способ совпасть со сканером один в один.
//
// Usage:
//   node tools/i18n/extract-html.js --file index.html          — примерка
//   node tools/i18n/extract-html.js --file index.html --write   — запись
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const INVENTORY = path.join(ROOT, "i18n", "inventory.json");
const MAP = path.join(ROOT, "i18n", "map.json");
const HTML_TARGETS = ["index.html", "widget.html"];
const JS_OWNERS = ["app.js", "widget.js"];

// id, которые JS заполняет сам (textContent/innerHTML). Помечать их data-i18n
// нельзя: i18n.applyDom() при старте затирает значение перевода, а следом JS
// кладёт своё — и промежуточный текст мелькает или остаётся (так сломался
// #recoverText: плашка показывала «Есть копия» вместо «Копия от …»).
function managedIds() {
  const js = JS_OWNERS
    .map((f) => { try { return fs.readFileSync(path.join(ROOT, f), "utf8"); } catch (e) { return ""; } })
    .join("\n");
  const idToName = {};
  for (const m of js.matchAll(/([A-Za-z0-9_$]+):\s*document\.getElementById\("([A-Za-z0-9_-]+)"\)/g)) {
    idToName[m[2]] = m[1];
  }
  const ids = new Set();
  for (const [id, name] of Object.entries(idToName)) {
    const re = new RegExp(`(?:els\\.)?${name.replace(/\$/g, "\\$")}\\.(?:textContent|innerHTML|replaceChildren)\\s*=`);
    if (re.test(js)) ids.add(id);
  }
  return ids;
}

const BLOCK = new Set(["address", "article", "aside", "blockquote", "body", "button", "caption", "dd",
  "details", "dialog", "div", "dl", "dt", "fieldset", "figcaption", "figure", "footer", "form",
  "h1", "h2", "h3", "h4", "h5", "h6", "head", "header", "html", "label", "legend", "li", "main",
  "nav", "ol", "option", "p", "pre", "section", "select", "summary", "table", "tbody", "td",
  "tfoot", "th", "thead", "tr", "ul"]);
const VALUE_TAGS = new Set(["code", "kbd", "samp", "var", "tt", "time", "img", "svg", "use"]);
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta",
  "param", "source", "track", "wbr"]);

function readJson(file) { return JSON.parse(fs.readFileSync(file, "utf8")); }
function placeToDictKey(map) { const t = {}; for (const [k, v] of Object.entries(map.keys)) for (const p of v.places || []) t[p] = k; return t; }

// Разбор разметки в дерево (упрощённый HTMLParser: теги + текстовые узлы).
function buildTree(html) {
  const src = html.replace(/<!--[\s\S]*?-->/g, (m) => " ".repeat(m.length));
  const root = { tag: "#root", attrs: [], children: [], startTagStart: -1, startTagEnd: -1 };
  const stack = [root];
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:[^>"]|"[^"]*")*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(src))) {
    if (m[5] !== undefined) { stack[stack.length - 1].children.push(m[5]); continue; }
    const close = m[1] === "/";
    const tag = m[2].toLowerCase();
    const attrs = m[3] || "";
    const selfClose = m[4] === "/" || VOID.has(tag);
    if (close) {
      for (let i = stack.length - 1; i > 0; i -= 1) {
        if (stack[i].tag === tag) { stack[i].endTagStart = m.index; stack.length = i; break; }
      }
      continue;
    }
    const node = { tag, attrs, children: [], startTagStart: m.index, startTagEnd: re.lastIndex, selfClose };
    stack[stack.length - 1].children.push(node);
    if (!selfClose) stack.push(node);
  }
  return root;
}

function attrValue(node, name) {
  const re = new RegExp(`(?:^|\\s)${name}="([^"]*)"`);
  const m = node.attrs.match(re);
  return m ? m[1] : null;
}

function attrsString(node) {
  const pairs = [];
  const re = /([a-zA-Z][\w:-]*)(?:="([^"]*)")?/g;
  let m;
  while ((m = re.exec(node.attrs))) pairs.push(`${m[1]}="${m[2] === undefined ? "" : m[2]}"`);
  return `<${node.tag}${pairs.length ? " " + pairs.join(" ") : ""}>`;
}

function hasBlockChild(node) {
  return node.children.some((c) => typeof c !== "string" && BLOCK.has(c.tag));
}

// Ближайший потомок без дочерних элементов, чей текст равен подписи.
function findTextOnlyChild(node, flat, norm) {
  let hit = null;
  (function walk(n) {
    if (hit) return;
    const kids = (n.children || []).filter((c) => typeof c !== "string");
    if (!kids.length) {
      const text = norm((n.children || []).filter((c) => typeof c === "string").join(""));
      if (text && text === flat) hit = n;
      return;
    }
    for (const c of kids) walk(c);
  })(node);
  return hit;
}

function renderRaw(node) {
  let out = "";
  for (const c of node.children) {
    if (typeof c === "string") { out += c; continue; }
    if (VOID.has(c.tag)) { out += attrsString(c); continue; }
    out += `${attrsString(c)}${renderRaw(c)}</${c.tag}>`;
  }
  return out;
}

// Текст узла с подстановками {N} вместо «ценных» вложенных элементов.
function render(node, markup) {
  let out = "";
  for (const c of node.children) {
    if (typeof c === "string") { out += c; continue; }
    if (c.tag === "br") { out += "\n"; continue; }
    if (VALUE_TAGS.has(c.tag)) { markup.push(`${attrsString(c)}${renderRaw(c)}</${c.tag}>`); out += `{${markup.length - 1}}`; continue; }
    out += render(c, markup);
  }
  return out;
}

function cleanText(text) {
  return text.replace(/[ \t\r\f\v]+/g, " ").replace(/\n{2,}/g, "\n")
    .replace(/^[.,;:)\]}»]+/, "").trim();
}

// Все листья-подписи внутри узла — зеркало scan.py::leaf_texts.
function leafTexts(node) {
  const found = [];
  for (const c of node.children) {
    if (typeof c === "string") continue;
    if (VOID.has(c.tag)) continue;
    const kids = (c.children || []).filter((g) => typeof g !== "string");
    if (kids.length) { found.push(...leafTexts(c)); continue; }
    const markup = [];
    const text = cleanText(render(c, markup));
    if (text && /[А-Яа-яЁё]/.test(text)) found.push({ node: c, text, markup });
  }
  return found;
}

// Собираем «блоки» с их узлами — зеркало collect_blocks (с листьями в обёртках).
function collectBlocks(node, out, seen) {
  if (!seen) seen = new Set();
  if (node.tag !== "#root" && !hasBlockChild(node)) {
    const markup = [];
    const text = cleanText(render(node, markup));
    if (text && /[А-Яа-яЁё]/.test(text) && !seen.has(node)) {
      seen.add(node);
      out.push({ node, text, markup });
    }
    for (const leaf of leafTexts(node)) {
      if (leaf.text !== text && !seen.has(leaf.node)) {
        seen.add(leaf.node);
        out.push(leaf);
      }
    }
    return;
  }
  for (const c of node.children) if (typeof c !== "string") collectBlocks(c, out, seen);
}

function insertI18nAttr(html, node, attr) {
  return html.slice(0, node.startTagEnd - 1) + ` ${attr}` + html.slice(node.startTagEnd - 1);
}

// Все значения data-i18n-attr у узла: в разметке их могло оказаться несколько
// (прежний кодмод добавлял второй вместо слияния — браузер берёт только первый,
// и часть подписей молча оставалась русской).
function allI18nAttr(node) {
  const values = [];
  const re = /data-i18n-attr="([^"]*)"/g;
  let m;
  while ((m = re.exec(node.attrs))) {
    for (const pair of m[1].split(",")) if (pair.trim()) values.push(pair.trim());
  }
  return values;
}

// Сводит все атрибутные ключи узла в одну data-i18n-attr. Старые копии атрибута
// удаляются из тега целиком, поэтому повторный прогон не размножает их.
function setI18nAttr(html, node, pairs) {
  const unique = [];
  for (const pair of pairs) if (pair && unique.indexOf(pair) === -1) unique.push(pair);
  let tag = html.slice(node.startTagStart, node.startTagEnd);
  tag = tag.replace(/\s+data-i18n-attr="[^"]*"/g, "");
  const at = tag.lastIndexOf(">");
  const merged = tag.slice(0, at) + ` data-i18n-attr="${unique.join(",")}"` + tag.slice(at);
  return html.slice(0, node.startTagStart) + merged + html.slice(node.startTagEnd);
}

function mergeI18nAttr(html, node, attrKey) {
  return setI18nAttr(html, node, allI18nAttr(node).concat([attrKey]));
}

function main() {
  const idx = process.argv.indexOf("--file");
  const file = path.basename((idx >= 0 ? process.argv[idx + 1] : "") || (process.argv.find((a) => a.startsWith("--file=")) || "").slice(7));
  const write = process.argv.includes("--write");
  if (!HTML_TARGETS.includes(file)) { console.error(`Укажите --file (${HTML_TARGETS.join(", ")})`); process.exit(2); }

  const inventory = readJson(INVENTORY);
  const map = readJson(MAP);
  const dictByPlace = placeToDictKey(map);
  const original = fs.readFileSync(path.join(ROOT, file), "utf8");
  let html = original;

  const entries = inventory.entries.filter((e) => e.source === file);
  const refused = [];

  // 1. Атрибуты: ищем открывающий тег с точным значением атрибута.
  const attrPlans = [];
  for (const entry of entries.filter((e) => e.kind === "html-attribute")) {
    const dictKey = dictByPlace[entry.key];
    if (!dictKey) { refused.push(`${entry.key}: нет ключа в map.json`); continue; }
    const nodes = [];
    (function walk(n) { if (n.attrs) nodes.push(n); for (const c of n.children) if (typeof c !== "string") walk(c); })(buildTree(html));
    const esc = entry.ru.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`\\b${entry.attr}="${esc}"`);
    const hit = nodes.find((n) => re.test(n.attrs));
    if (!hit) { refused.push(`${entry.key}: ${entry.attr}="${entry.ru.slice(0, 40)}" не найден`); continue; }
    attrPlans.push({ node: hit, key: `${entry.attr}:${dictKey}` });
  }
  attrPlans.sort((a, b) => b.node.startTagEnd - a.node.startTagEnd);
  // Ключи одного тега сводим в одну запись: иначе второй вызов перезаписал бы первый
  // (позиции узла берутся из снимка, а не из уже изменённого файла).
  const attrGroups = new Map();
  for (const p of attrPlans) {
    const id = p.node.startTagStart;
    if (!attrGroups.has(id)) attrGroups.set(id, { node: p.node, keys: [] });
    attrGroups.get(id).keys.push(p.key);
  }
  for (const group of [...attrGroups.values()].sort((a, b) => b.node.startTagEnd - a.node.startTagEnd)) {
    html = setI18nAttr(html, group.node, allI18nAttr(group.node).concat(group.keys));
  }

  // 2. Текст: блоки пересобираем после правок атрибутов (позиции сдвинулись).
  const blocks = [];
  collectBlocks(buildTree(html), blocks);
  const managed = managedIds();
  const nodeId = (node) => {
    const m = /(?:^|\s)id="([^"]*)"/.exec(node.attrs || "");
    return m ? m[1] : null;
  };
  const textPlans = [];
  for (const entry of entries.filter((e) => e.kind === "html-text")) {
    const dictKey = dictByPlace[entry.key];
    if (!dictKey) { refused.push(`${entry.key}: нет ключа в map.json`); continue; }
    const wantMarkup = /\{\d+\}/.test(entry.ru);
    const wantCount = (entry.ru.match(/\{\d+\}/g) || []).length;
    // Пробелы сравниваем нормализованно: сканер и разметка по-разному считают
    // перевод строки между иконкой и подписью — на выбор узла это не влияет.
    const norm = (s) => s.replace(/\s+/g, " ").trim();
    const cands = blocks.filter((b) => !b.used && norm(b.text) === norm(entry.ru)
      && (b.markup.length > 0) === wantMarkup
      && (!wantMarkup || b.markup.length === wantCount));
    if (!cands.length) { refused.push(`${entry.key}: текст не найден (${JSON.stringify(entry.ru.slice(0, 40))})`); continue; }
    const pick = cands[0];
    pick.used = true;
    // Узел, который заполняет JS, не помечаем: applyDom затрёт его значение.
    if (managed.has(nodeId(pick.node))) {
      refused.push(`${entry.key}: узел #${nodeId(pick.node)} заполняет JS — оставлен как есть`);
      continue;
    }
    const elementChildren = (pick.node.children || []).filter((c) => typeof c !== "string");
    if (!wantMarkup) {
      // «Простое» место можно пометить, только если весь текст лежит в одном
      // текстовом узле (элемент-лист). Если нет — пробуем найти внутренний лист,
      // чей текст совпадает со всей строкой блока: так ловятся подписи в обёртках
      // (<label><span class="mark"></span><span>Текст</span></label>), которые
      // иначе оставались русскими.
      if (elementChildren.length === 0) { textPlans.push({ node: pick.node, key: dictKey }); continue; }
      const inner = findTextOnlyChild(pick.node, norm(entry.ru), norm);
      if (inner && !managed.has(nodeId(inner))) { textPlans.push({ node: inner, key: dictKey }); continue; }
      refused.push(`${entry.key}: текст собран из вложенных узлов — оставлен русским`);
      continue;
    }
    // Составное место (иконка внутри кнопки): помечаем дочерний элемент-подпись,
    // а не контейнер — иначе текст размазался бы по кнопке и затёр иконку. Подпись
    // берём без подстановок; applyDom уберёт {N} из значения.
    // Но если контейнер состоит ровно из «ценных» элементов (<code> в абзаце или
    // пункте списка) и их столько же, сколько подстановок, — помечаем сам контейнер:
    // applyDom разложит перевод обратно по слотам {N}, не тронув их содержимое.
    const valueSlots = elementChildren.filter((c) => VALUE_TAGS.has(c.tag));
    if (valueSlots.length > 0 && valueSlots.length === elementChildren.length
      && valueSlots.length === wantCount) {
      textPlans.push({ node: pick.node, key: dictKey });
      continue;
    }
    const flat = norm(entry.ru.replace(/\{\d+\}/g, " "));
    const inner = findTextOnlyChild(pick.node, flat, norm);
    if (inner) { textPlans.push({ node: inner, key: dictKey }); continue; }
    refused.push(`${entry.key}: подпись внутри разметки не выделена — оставлена русской`);
  }
  textPlans.sort((a, b) => b.node.startTagEnd - a.node.startTagEnd);
  for (const p of textPlans) {
    if (/\bdata-i18n=/.test(p.node.attrs)) continue; // уже помечено — повторный прогон не дублирует
    html = insertI18nAttr(html, p.node, `data-i18n="${p.key}"`);
  }

  const done = attrPlans.length + textPlans.length;
  console.log(`Файл:      ${file}`);
  console.log(`Мест:      ${entries.length}`);
  console.log(`Помечено:  ${done}`);
  console.log(`Пропущено: ${refused.length}`);
  for (const r of refused.slice(0, 25)) console.log("  " + r);

  if (write) {
    if (html === original) { console.log("\nНечего записывать."); return; }
    fs.writeFileSync(path.join(ROOT, file), html);
    console.log(`\nЗаписано: ${file}`);
  } else {
    console.log("\nРежим примерки: файл не изменён (для записи добавьте --write).");
  }
}

if (require.main === module) main();
module.exports = { buildTree, render, cleanText, collectBlocks, BLOCK, VALUE_TAGS, VOID };
