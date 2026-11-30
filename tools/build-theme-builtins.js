// Собирает themes/builtin.js из themes/packs/*.json и проверяет, что
// закоммиченный файл не разъехался с паками.
//
// Usage: node tools/build-theme-builtins.js [--check]
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const DIR = path.join(ROOT, "themes", "packs");
const OUT = path.join(ROOT, "themes", "builtin.js");
const HEADER = "// @generated tools/build-theme-builtins.js — не править руками.\n// Официальные паки: themes/packs/*.json. Проверка свежести — в npm run verify.\n";

function packFiles() {
  return fs.readdirSync(DIR)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => path.join(DIR, name));
}

function loadPacks() {
  const Theme = require(path.join(ROOT, "theme.js"));
  const packs = [];
  packFiles().forEach((file) => {
    let raw;
    try {
      raw = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (error) {
      throw new Error(`${path.basename(file)}: не JSON (${error.message})`);
    }
    const result = Theme.validate(raw);
    if (!result.ok) throw new Error(`${path.basename(file)}: ${result.errors.join("; ")}`);
    packs.push(result.pack);
  });
  return packs;
}

function render(packs) {
  const body = JSON.stringify(packs, null, 2).replace(/\n/g, "\n  ");
  return HEADER + "(function () {\n" +
    "  var theme = typeof window !== \"undefined\" ? window.PixelTheme : null;\n" +
    "  if (!theme || typeof theme.register !== \"function\") return;\n" +
    "  theme.register(" + body + ");\n" +
    "})();\n";
}

function build() {
  const text = render(loadPacks());
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, text);
  return text;
}

function check() {
  const wanted = render(loadPacks());
  const actual = fs.existsSync(OUT) ? fs.readFileSync(OUT, "utf8") : "";
  if (wanted !== actual) {
    console.error("themes/builtin.js устарел: запусти node tools/build-theme-builtins.js");
    process.exitCode = 1;
    return false;
  }
  return true;
}

module.exports = { loadPacks, render, HEADER };

if (require.main === module) {
  if (process.argv.includes("--check")) check();
  else {
    build();
    console.log(`themes/builtin.js: ${loadPacks().length} пак(ов)`);
  }
}
