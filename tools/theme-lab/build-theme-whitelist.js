#!/usr/bin/env node
// Генерация белого списка токенов темы из styles.css в theme.js (между маркерами).
//
// Белый список = все ЦВЕТОВЫЕ кастомные свойства, объявленные в :root-блоках
// styles.css; встроенные значения — их текущие значения. Так список не
// разъезжается с кодом: добавили токен в styles.css — перегенерировали.
//
// Usage: node tools/theme-lab/build-theme-whitelist.js [--check]
"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..", "..");
const THEME = path.join(ROOT, "theme.js");
const STYLES = path.join(ROOT, "styles.css");

const BEGIN = "/* @generated whitelist begin */";
const END = "/* @generated whitelist end */";

function collect() {
  const css = fs.readFileSync(STYLES, "utf8");
  const props = new Map();
  const re = /:root\s*\{([\s\S]*?)\n\}/g;
  let m;
  while ((m = re.exec(css))) {
    for (const line of m[1].split(";")) {
      const c = line.indexOf(":");
      if (c < 0) continue;
      const n = line.slice(0, c).trim();
      const v = line.slice(c + 1).trim();
      if (n.startsWith("--") && v) props.set(n, v);
    }
  }
  const isColor = (v) => /^#[0-9a-fA-F]{3,8}$/.test(v) || /^rgba?\(/.test(v);
  const colors = [...props].filter(([n, v]) => isColor(v)).sort((a, b) => a[0].localeCompare(b[0]));
  return { names: colors.map(([n]) => n), values: Object.fromEntries(colors) };
}

function renderBlock({ names, values }) {
  const list = names.map((n) => `    ${JSON.stringify(n)}`).join(",\n");
  const body = names.map((n) => `    ${JSON.stringify(n)}: ${JSON.stringify(values[n])}`).join(",\n");
  return `${BEGIN}\n  const WHITELIST = [\n${list}\n  ];\n  const BUILTIN = {\n${body}\n  };\n  ${END}`;
}

function main() {
  const check = process.argv.includes("--check");
  const src = fs.readFileSync(THEME, "utf8");
  const start = src.indexOf(BEGIN);
  const end = src.indexOf(END);
  if (start < 0 || end < 0) { console.error("в theme.js нет маркеров @generated whitelist"); process.exit(1); }
  const block = renderBlock(collect());
  const current = src.slice(start, end + END.length);
  const next = src.slice(0, start) + block + src.slice(end + END.length);

  if (check) {
    if (current !== block) { console.error("белый список токенов темы устарел: запусти node tools/theme-lab/build-theme-whitelist.js"); process.exit(1); }
    console.log("белый список токенов темы в порядке:", collect().names.length, "имён");
    return;
  }
  fs.writeFileSync(THEME, next);
  console.log("theme.js обновлён:", collect().names.length, "токенов в белом списке");
}
main();
