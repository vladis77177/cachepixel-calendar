// Кодмод локализации: выносит литералы из inventory.json в вызовы t("ключ").
//
// Источник правды — i18n/inventory.json (места) и i18n/map.json (ключ словаря по месту).
// Литерал ищется повторным разбором исходника тем же правилом, что и scan.py: совпадение
// по нормализованному тексту вблизи записанной строки. Неоднозначное или ненайденное
// место пропускается с предупреждением — угадывать нельзя.
//
// По умолчанию dry-run: печатает сводку и ничего не пишет. Изменять файлы разрешает
// только явный --write.
// Usage:
//   node tools/i18n/extract.js --file app.js             — примерка (по умолчанию)
//   node tools/i18n/extract.js --file app.js --write      — запись
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const INVENTORY = path.join(ROOT, "i18n", "inventory.json");
const MAP = path.join(ROOT, "i18n", "map.json");

// Файлы, где текст выносится этим кодмодом. sign.js и native/* не трогаем:
// подписи знака и нативные строки переезжают отдельным шагом.
const JS_TARGETS = ["app.js", "core.js", "widget.js", "sync.js", "notifications.js",
                    "series-stats.js", "update.js", "boot.js"];

const T_MARKER = "// i18n:extract:t";

// Разбор строковых литералов JS: зеркало scan.py::js_literals. Отдаёт позиции и
// подстановки шаблонов, чтобы заменить место целиком, а не по кускам.
function jsLiterals(text) {
  const found = [];
  let index = 0;
  const length = text.length;
  let line = 1;
  while (index < length) {
    const char = text[index];
    if (char === "\n") {
      line += 1;
      index += 1;
      continue;
    }
    if (char === "/" && text[index + 1] === "/") {
      const next = text.indexOf("\n", index);
      if (next === -1) break;
      index = next;
      continue;
    }
    if (char === "/" && text[index + 1] === "*") {
      const end = text.indexOf("*/", index + 2);
      if (end === -1) break;
      line += text.slice(index, end).split("\n").length - 1;
      index = end + 2;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      const quote = char;
      const start = index;
      const startLine = line;
      index += 1;
      const buffer = [];
      const interpolations = [];
      let closed = false;
      while (index < length) {
        const current = text[index];
        if (current === "\\") {
          buffer.push(text.slice(index, index + 2));
          index += 2;
          continue;
        }
        if (current === quote) {
          closed = true;
          index += 1;
          break;
        }
        if (current === "\n") {
          line += 1;
          if (quote !== "`") break;
        }
        if (quote === "`" && current === "$" && text[index + 1] === "{") {
          let depth = 1;
          index += 2;
          const interpolation = [];
          while (index < length && depth) {
            const symbol = text[index];
            if (symbol === "{") depth += 1;
            else if (symbol === "}") {
              depth -= 1;
              if (depth === 0) {
                index += 1;
                break;
              }
            }
            if (symbol === "\n") line += 1;
            interpolation.push(symbol);
            index += 1;
          }
          buffer.push(`\u0000${interpolations.length}\u0000`);
          interpolations.push(interpolation.join(""));
          continue;
        }
        buffer.push(current);
        index += 1;
      }
      if (closed) {
        let counter = 0;
        const value = buffer.join("").replace(/\u0000\d+\u0000/g, () => `{${counter++}}`);
        found.push({
          start,
          end: index,
          quote,
          kind: quote === "`" ? "template" : "string",
          line: startLine,
          interpolations,
          value
        });
      }
      continue;
    }
    index += 1;
  }
  return found;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function placeToDictKey(map) {
  const table = {};
  for (const [dictKey, info] of Object.entries(map.keys)) {
    for (const place of info.places) table[place] = dictKey;
  }
  return table;
}

function tInjection(file) {
  const line = `${T_MARKER}`;
  if (file === "core.js") {
    return `${line}\n  const t = (key, params) => {\n` +
      `    const i18n = root.PixelI18n || (typeof require === "function" ? require("./i18n.js") : null);\n` +
      `    return i18n && typeof i18n.t === "function" ? i18n.t(key, params) : key;\n  };`;
  }
  return `${line}\n  const t = (key, params) => {\n` +
    `    const i18n = typeof window !== "undefined" ? window.PixelI18n : null;\n` +
    `    return i18n && typeof i18n.t === "function" ? i18n.t(key, params) : key;\n  };`;
}

function injectT(source, file) {
  if (source.includes(T_MARKER)) return source;
  const marker = '"use strict";';
  const at = source.indexOf(marker);
  if (at === -1) throw new Error(`${file}: не нашёл "use strict" для вставки t`);
  const insertAt = at + marker.length;
  return source.slice(0, insertAt) + "\n" + tInjection(file) + source.slice(insertAt);
}

function replacementFor(entry, dictKey, literal) {
  if (literal.interpolations && literal.interpolations.length) {
    return `t(${JSON.stringify(dictKey)}, [${literal.interpolations.join(", ")}])`;
  }
  return `t(${JSON.stringify(dictKey)})`;
}

function extractFile(file, { write }) {
  if (!JS_TARGETS.includes(file)) {
    throw new Error(`Файл ${file} не поддерживается: кодмод работает по JS-исходникам (${JS_TARGETS.join(", ")})`);
  }
  const inventory = readJson(INVENTORY);
  const map = readJson(MAP);
  const dictByPlace = placeToDictKey(map);

  const abs = path.join(ROOT, file);
  const source = fs.readFileSync(abs, "utf8");
  const literals = jsLiterals(source);

  const byValue = new Map();
  for (const literal of literals) {
    const value = literal.value.trim();
    if (!byValue.has(value)) byValue.set(value, []);
    byValue.get(value).push(literal);
  }

  const entries = inventory.entries.filter((entry) => entry.source === file);
  const plan = [];
  const refused = [];
  const used = new Set();

  for (const entry of entries) {
    const dictKey = dictByPlace[entry.key];
    if (!dictKey) {
      refused.push({ entry, reason: "нет ключа словаря в map.json" });
      continue;
    }
    const candidates = (byValue.get(entry.ru) || []).filter((literal) => !used.has(literal.start));
    if (!candidates.length) {
      refused.push({ entry, reason: "литерал не найден (текст не совпал)" });
      continue;
    }
    let picked = null;
    const sameLine = candidates.filter((literal) => literal.line === entry.line);
    if (sameLine.length === 1) picked = sameLine[0];
    else if (candidates.length === 1) picked = candidates[0];
    else {
      // Ближайшее место по строке; при равной близости двух — неоднозначно.
      const sorted = [...candidates].sort((a, b) => Math.abs(a.line - entry.line) - Math.abs(b.line - entry.line));
      const best = Math.abs(sorted[0].line - entry.line);
      const tie = sorted.filter((literal) => Math.abs(literal.line - entry.line) === best);
      if (tie.length === 1) picked = tie[0];
    }
    if (!picked) {
      refused.push({ entry, reason: `неоднозначное совпадение (${candidates.length} мест)` });
      continue;
    }
    used.add(picked.start);
    plan.push({ entry, dictKey, literal: picked });
  }

  plan.sort((a, b) => b.literal.start - a.literal.start);
  let output = source;
  for (const item of plan) {
    const { literal, entry, dictKey } = item;
    output = output.slice(0, literal.start) + replacementFor(entry, dictKey, literal) + output.slice(literal.end);
  }

  const changed = plan.length > 0;
  if (changed) output = injectT(output, file);

  return { file, source, output, plan, refused, changed };
}

function diffPreview(source, output, limit) {
  const before = source.split("\n");
  const after = output.split("\n");
  let i = 0;
  let j = 0;
  const lines = [];
  while ((i < before.length || j < after.length) && lines.length < limit) {
    if (before[i] === after[j]) {
      i += 1;
      j += 1;
      continue;
    }
    if (before[i] !== undefined) lines.push(`- ${before[i].trim()}`);
    if (after[j] !== undefined) lines.push(`+ ${after[j].trim()}`);
    i += 1;
    j += 1;
  }
  return lines;
}

function parseArgs(argv) {
  const args = { file: null, write: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--file") args.file = argv[++i];
    else if (arg.startsWith("--file=")) args.file = arg.slice("--file=".length);
    else if (arg === "--write") args.write = true;
    else if (arg === "--dry-run") args.write = false;
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.file) {
    console.error("Укажите файл: node tools/i18n/extract.js --file app.js [--write]");
    process.exit(2);
  }
  const file = path.basename(args.file);
  const result = extractFile(file, { write: args.write });

  console.log(`Файл:            ${file}`);
  console.log(`Мест в словаре:  ${result.plan.length + result.refused.length}`);
  console.log(`Замен:           ${result.plan.length}`);
  console.log(`Пропущено:       ${result.refused.length}`);
  if (result.refused.length) {
    console.log("");
    result.refused.slice(0, 20).forEach((item) => {
      console.log(`  ${item.entry.key} (строка ${item.entry.line || "?"}): ${item.reason} — «${item.entry.ru.slice(0, 60)}»`);
    });
  }
  if (result.plan.length) {
    console.log("");
    console.log("Фрагмент изменений:");
    diffPreview(result.source, result.output, 20).forEach((line) => console.log(`  ${line}`));
  }

  if (args.write) {
    if (!result.changed) {
      console.log("\nНечего записывать.");
      return;
    }
    fs.writeFileSync(path.join(ROOT, file), result.output);
    console.log(`\nЗаписано: ${file}`);
    if (result.refused.length) {
      console.error(`\nОстались невынесенные места: ${result.refused.length}`);
      process.exit(1);
    }
  } else {
    console.log("\nРежим примерки: файлы не изменены (для записи добавьте --write).");
  }
}

if (require.main === module) main();
module.exports = { jsLiterals, extractFile, parseArgs };
