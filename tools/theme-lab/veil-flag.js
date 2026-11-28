// Шаг 2 волны тем: флаг «без множительного слоя» (data-veil="off").
//
// Идея: ночь сейчас — множительный слой поверх кремовой бумаги плюс десятки
// компенсаций текста под ним. Скину со сменной подложкой слой не нужен (даёт
// оливковый фильтр). Механизм даёт один флаг: при data-veil="off" слой и все
// компенсации, существующие ТОЛЬКО из-за него, выключаются; самостоятельная
// ночная стилизация (тост, полоса обновления, подвал, color-scheme — они вне
// слоя) остаётся.
//
// Скрипт добавляет `:not([data-veil="off"])` к селекторам лишь тех ночных правил,
// которые перечислены как зависящие от слоя. В обычном состоянии атрибута нет,
// `:not(...)` совпадает — вид обязан остаться прежним (доказывает pixdiff).
//
// Разбор идёт по тексту с обнулёнными комментариями (иначе запятые внутри
// комментариев рвут селекторы), а запись — по оригиналу.
//
// Usage: node tools/theme-lab/veil-flag.js --dry | --write
"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..", "..");
const SRC = path.join(ROOT, "styles.css");
const mode = process.argv.includes("--write") ? "write" : "dry";

let src = fs.readFileSync(SRC, "utf8");

// --- 1. токен --night-veil: значение слоя становится переменной -------------
const VEIL_LITERAL = "background: #a3947c;";
if (!src.includes(VEIL_LITERAL)) {
  console.error("не нашёл литерал слоя `background: #a3947c;` — styles.css изменился?");
  process.exit(1);
}
src = src.replace(VEIL_LITERAL, "background: var(--night-veil);");

if (!src.includes("--night-veil:")) {
  const ROOT_BLOCK = "/* ——— Токены поверхностей";
  const insertAt = src.indexOf(":root {", src.indexOf(ROOT_BLOCK));
  const closeAt = src.indexOf("}", insertAt);
  src = src.slice(0, closeAt) + "  --night-veil: #a3947c;\n" + src.slice(closeAt);
}

// --- 2. защита селекторов: html[data-daytime="night"] → + :not([data-veil="off"])
const GUARD = ':not([data-veil="off"])';
const nightPrefix = 'html[data-daytime="night"]';
// Зависят от множительного слоя (гаснут при data-veil="off").
const VEIL = [
  "game-panel", "dialog-card", "brand-copy", "today-chip",
  "view-tab", "period-kicker", "weekday-name", "day-number", "task-count",
  "progress-label", "progress-value", "progress-note", "panel-footer",
  "save-note", "pixel-signature", "mini-weekday", "mini-year", "calendar-tip",
  "dialog-head", "dialog-eyebrow", "brand-eyebrow", "quick-add-label",
  "today-label", "task-pill", "today-pin", "day-holiday", "mini-day",
  "holiday-star", "quick-add", "quick-add-input", "dialog-close", "move-tomorrow-btn",
  "settings-section", "week-day-name", "week-month", "week-empty", "week-date",
  "week-task", "week-add", "add-btn", "quick-add-btn",
  // контейнеры-потомки панели, у которых ночная правка — тоже компенсация слоя
  "day-cell", "week-day"
];
// Самостоятельные (вне слоя) — НЕ трогаем: .toast*, .update*, .page-footer,
// .settings-field (color-scheme).

// обнуляем комментарии для анализа (длина сохраняется)
const blank = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));

const rules = [];
(function walk(from, to) {
  let i = from;
  while (i < to) {
    const brace = blank.indexOf("{", i);
    if (brace < 0 || brace >= to) break;
    const headerBlank = blank.slice(i, brace);
    let depth = 0, j = brace;
    for (; j < blank.length; j++) { if (blank[j] === "{") depth++; else if (blank[j] === "}") { depth--; if (!depth) break; } }
    if (headerBlank.trim().startsWith("@")) { if (/^@(media|supports|layer|container)/.test(headerBlank)) walk(brace + 1, j); }
    else rules.push({ start: i, headerEnd: brace, headerBlank });
    i = j + 1;
  }
})(0, blank.length);

const toGuard = (sel) => {
  const s = sel.trim();
  if (!s.startsWith(nightPrefix + " ")) return false;
  const rest = s.slice(nightPrefix.length + 1);
  // любой класс в селекторе принадлежит списку зависящих от слоя
  const classes = rest.match(/\.[a-z0-9-]+/gi) || [];
  return classes.some((c) => VEIL.includes(c.slice(1).toLowerCase()));
};

const edits = [];
const guardedList = [], skippedList = [];
for (const r of rules) {
  const hb = r.headerBlank;
  if (!hb.includes(nightPrefix)) continue;
  const sels = hb.split(",").map((s) => s.trim()).filter(Boolean);
  const isVeil = sels.some(toGuard);
  if (!isVeil) { skippedList.push(sels.join(", ").slice(0, 100)); continue; }
  // записываем в оригинале: заменяем префикс на префикс+guard (в этой же голове)
  const headerOrig = src.slice(r.start, r.headerEnd);
  const newHeader = headerOrig.replace(/html\[data-daytime="night"\]/g, `html[data-daytime="night"]${GUARD}`);
  edits.push({ start: r.start, end: r.headerEnd, text: newHeader });
  guardedList.push(sels.join(", ").slice(0, 100));
}

edits.sort((a, b) => b.start - a.start);
let out = src;
for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end);

const nightRuleCount = rules.filter((r) => r.headerBlank.includes(nightPrefix)).length;
console.log("ночных правил:", nightRuleCount, "| защищено:", edits.length, "| оставлено:", skippedList.length);
if (process.env.VEIL_VERBOSE) {
  console.log("\n--- защищено ---"); for (const s of guardedList) console.log("  ", s);
  console.log("--- оставлено ---"); for (const s of skippedList) console.log("  ", s);
}

if (mode === "write") { fs.writeFileSync(SRC, out); console.log("[write] styles.css обновлён"); }
else console.log("[dry] styles.css не тронут");
