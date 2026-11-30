// Проверка пака темы до установки: форма, белый список токенов, цвета,
// контраст ключевых пар «текст/фон».
//
// Usage: node tools/theme-check.js <pack.json> [pack2.json ...] [--no-contrast]
//        npm run theme:check -- themes/template.json
"use strict";
const fs = require("fs");
const path = require("path");
const Theme = require(path.join(__dirname, "..", "theme.js"));

const args = process.argv.slice(2);
const noContrast = args.includes("--no-contrast");
const files = args.filter((arg) => !arg.startsWith("--"));

if (!files.length) {
  console.error("Usage: node tools/theme-check.js <pack.json ...> [--no-contrast]");
  process.exit(2);
}

let failed = false;

files.forEach((file) => {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    failed = true;
    console.error(`${file}: не JSON (${error.message})`);
    return;
  }
  const result = Theme.validate(raw);
  if (!result.ok) {
    failed = true;
    console.error(`${file}: пак не прошёл проверку`);
    result.errors.forEach((message) => console.error(`  - ${message}`));
    return;
  }
  const pack = result.pack;
  const day = Object.keys(pack.day).length;
  const night = Object.keys(pack.night).length;
  console.log(`${file}: ok · ${pack.id}${pack.version ? " v" + pack.version : ""} · «${pack.name}» · день ${day}, ночь ${night}`);
  if (noContrast) return;
  const failures = Theme.audit(pack);
  if (failures.length) {
    failed = true;
    console.error(`  контраст ниже ${Theme.CONTRAST_MIN}:1:`);
    failures.forEach((item) => {
      console.error(`  - ${item.phase}: ${item.what} ${item.fg} на ${item.bg} = ${item.ratio}:1`);
    });
    console.error("  поправь цвета или проверь полный интерфейс: node tools/theme-lab/theme-audit.js <pack.json>");
  }
});

process.exit(failed ? 1 : 0);
