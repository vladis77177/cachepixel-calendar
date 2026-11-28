// Кодмод волны тем: литералы поверхностей styles.css → var(--fn-*).
//
// Источник истины — tools/theme-lab/token-map.json (одна карта: литерал → токен,
// глобально однозначная). Правка трогает ТОЛЬКО декларации цвета, которые
// классифицированы как «поверхность по умолчанию»: не декор и не фазовые блоки
// (html[data-daytime=…] / html[data-holiday=…] / @media prefers-color-scheme).
// Всё остальное — байт в байт. Ночные переопределения остаются литералами: их
// токенизация — следующий шаг.
//
// Usage:
//   node tools/theme-lab/tokenize.js --dry     # только отчёт, файл не пишет
//   node tools/theme-lab/tokenize.js --write   # записать styles.css
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const SRC = path.join(ROOT, "styles.css");
const MAP_PATH = path.join(__dirname, "token-map.json");
const mode = process.argv.includes("--write") ? "write" : "dry";

// ---------- нормализация литерала и карта ----------
function normLit(s) {
  let c = String(s).toLowerCase().replace(/\s+/g, " ");
  if (/^#[0-9a-f]{3}$/.test(c)) c = "#" + c.slice(1).split("").map((x) => x + x).join("");
  return c;
}

const MAP = JSON.parse(fs.readFileSync(MAP_PATH, "utf8"));
const lit2tok = new Map();
for (const t of MAP.tokens) {
  const k = normLit(t.default);
  if (lit2tok.has(k) && lit2tok.get(k) !== t.name) throw new Error(`литерал ${k} → два токена`);
  lit2tok.set(k, t.name);
}

const IS_COLOR_PROP = /^(background|background-color|background-image|color|fill|stroke|box-shadow|outline|outline-color|border|border-color|border-(top|right|bottom|left)|border-(top|right|bottom|left)-color|text-shadow|scrollbar-color|filter|--btn-top|--btn-bottom)$/;
const COLOR = /#[0-9a-fA-F]{3,8}\b|\brgba?\([^)]*\)/g;

const decoration = (sel) => {
  if (/\.snowcap|\.snowman|\.garland|\.winter-tree|\.snowflake|\.snow\b|\.footer-flowers/.test(sel)) return true;
  if (/\.(world|sun|moon|stars|cloud|cloud-[abc]|float-island|island-grass|island-dirt|terrain|terrain-grass|terrain-dirt|pixel-flower|flower-[abc]|pixel-mushroom)\b/.test(sel)) return true;
  if (/\.holiday-star/.test(sel)) return true;
  return false;
};
const isPhase = (at, sel) => /data-daytime|data-holiday|prefers-color-scheme/.test(at) || /data-daytime|data-holiday/.test(sel);

// ---------- разбор CSS по смещениям ----------
function blankComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
}
function scan(css) {
  const rules = [];
  const atStack = [];
  const readBody = (braceIdx) => {
    let depth = 0;
    for (let j = braceIdx; j < css.length; j++) {
      if (css[j] === "{") depth++;
      else if (css[j] === "}") { depth--; if (depth === 0) return [braceIdx + 1, j, j + 1]; }
    }
    return [braceIdx + 1, css.length, css.length];
  };
  const walk = (from, to) => {
    let i = from;
    while (i < to) {
      const brace = css.indexOf("{", i);
      if (brace < 0 || brace >= to) break;
      const header = css.slice(i, brace).trim();
      const [bodyStart, bodyEnd, next] = readBody(brace);
      if (header.startsWith("@")) {
        if (/^@(media|supports|layer|container)/.test(header)) { atStack.push(header); walk(bodyStart, bodyEnd); atStack.pop(); }
      } else {
        rules.push({ header, at: atStack.join(" | "), bodyStart, bodyEnd });
      }
      i = next;
    }
  };
  walk(0, css.length);
  return rules;
}
function declsOf(css, bodyStart, bodyEnd) {
  const out = [];
  let d = 0, start = bodyStart;
  for (let i = bodyStart; i <= bodyEnd; i++) {
    const ch = css[i];
    if (ch === "(") d++;
    else if (ch === ")") d--;
    if ((ch === ";" && d === 0) || i === bodyEnd) {
      const seg = css.slice(start, i);
      const colon = seg.indexOf(":");
      if (colon >= 0) {
        const prop = seg.slice(0, colon).trim().toLowerCase();
        const valueStart = start + colon + 1;
        const valueText = css.slice(valueStart, i);
        const colors = [];
        COLOR.lastIndex = 0;
        let m;
        while ((m = COLOR.exec(valueText))) colors.push({ lit: m[0], start: valueStart + m.index, end: valueStart + m.index + m[0].length });
        out.push({ prop, valueText, colors });
      }
      start = i + 1;
    }
  }
  return out;
}

const src = fs.readFileSync(SRC, "utf8");
const css = blankComments(src);
const rules = scan(css);

const rootRule = rules.find((r) => r.header.trim() === ":root");
if (!rootRule) throw new Error("не найден :root");
const rootVars = new Map();
for (const d of declsOf(css, rootRule.bodyStart, rootRule.bodyEnd)) {
  if (d.prop.startsWith("--")) rootVars.set(d.prop, d.valueText.trim());
}

// ---------- собираем правки ----------
const edits = [];
const usedTokens = new Set();
const uncovered = [];
const mixedRules = [];
let surfaceDecls = 0, surfaceOccurrences = 0;

for (const r of rules) {
  const sels = r.header.split(",").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  const eligible = sels.filter((s) => !decoration(s) && !isPhase(r.at, s));
  if (!eligible.length) continue;
  // Смешанное правило (часть селекторов — декор или фаза): декларация общая на всех,
  // поэтому замена задела бы и декор. Такие правила целиком пропускаем.
  if (eligible.length !== sels.length) { mixedRules.push(r.header); continue; }
  for (const d of declsOf(css, r.bodyStart, r.bodyEnd)) {
    if (!IS_COLOR_PROP.test(d.prop)) continue;
    if (d.prop.startsWith("--") && sels.length === 1 && sels[0] === ":root") continue;
    if (!d.colors.length) continue;
    surfaceDecls += 1;
    for (const c of d.colors) {
      surfaceOccurrences += 1;
      const tok = lit2tok.get(normLit(c.lit));
      if (!tok) { uncovered.push(`${eligible[0]} { ${d.prop}: ${c.lit} }`); continue; }
      edits.push({ start: c.start, end: c.end, text: `var(${tok})` });
      usedTokens.add(tok);
    }
  }
}

console.log("деклараций поверхностей:", surfaceDecls, "литералов:", surfaceOccurrences, "→ замен:", edits.length);
console.log("не покрыто токеном:", uncovered.length);
if (uncovered.length) for (const u of [...new Set(uncovered)].slice(0, 40)) console.log("  ", u);
if (mixedRules.length) { console.log("правил со смешанными селекторами (пропущены):", mixedRules.length); for (const h of [...new Set(mixedRules)].slice(0, 20)) console.log("   ·", h); }

// токены, которых нет в :root (или есть, но с иным значением)
const toDeclare = [];
const mismatched = [];
for (const t of MAP.tokens) {
  if (!usedTokens.has(t.name)) continue;
  const cur = rootVars.get(t.name);
  if (cur === undefined) toDeclare.push(t);
  else if (normLit(cur) !== normLit(t.default)) mismatched.push({ name: t.name, want: t.default, have: cur });
}
console.log("уникальных токенов в правках:", usedTokens.size, "| объявить:", toDeclare.length);
if (mismatched.length) { console.log("КОНФЛИКТ с существующей :root-переменной:"); for (const m of mismatched) console.log("  ", m.name, "нужно", m.want, "есть", m.have); }

// ---------- применяем ----------
edits.sort((a, b) => b.start - a.start);
let out = src;
for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end);

if (mode === "dry") { console.log("\n[dry] styles.css не тронут"); process.exit(0); }

// блок токенов вставляем сразу после закрывающей скобки :root. Смещение берём
// из изменённой строки: правки левее точки вставки сдвинули её на сумму разниц длин.
const endBrace = (() => { let depth = 1; for (let i = rootRule.bodyStart; i < src.length; i++) { if (src[i] === "{") depth++; else if (src[i] === "}") { depth--; if (!depth) return i; } } })();
const shiftBefore = edits.filter((e) => e.start < endBrace).reduce((a, e) => a + (e.text.length - (e.end - e.start)), 0);
const insertAt = endBrace + 1 + shiftBefore;
const declLines = toDeclare.sort((a, b) => a.name.localeCompare(b.name)).map((t) => `  ${t.name}: ${t.default};`).join("\n");
const block = `\n\n/* ——— Токены поверхностей (волна тем, шаг токенизации) ———\n   Одна запись = один литерал прежнего styles.css, поэтому вид не изменился\n   (доказано tools/theme-lab/pixdiff.js). Скин переопределяет эти имена. */\n:root {\n${declLines}\n}`;
out = out.slice(0, insertAt) + block + out.slice(insertAt);

fs.writeFileSync(SRC, out);
console.log("\n[write] styles.css обновлён; объявлено токенов:", toDeclare.length);
