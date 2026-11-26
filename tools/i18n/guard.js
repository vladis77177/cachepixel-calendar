// Прогресс локализации — по свежему скану, а не по догадкам.
//
// Ошибка, которую этот файл исправляет: раньше он определял «вынесено ли» по тому,
// осталась ли строка в исходнике, своими правилами разбора. Правил стало три (сканер
// на Python, кодмод, эта проверка), и они давали три разные цифры — 584 «не вынесено»
// при 518 ключах. Поэтому сейчас источник один: перед проверкой заново запускается
// `tools/i18n/scan.py`, и все числа берутся из его результата. Вынесенная строка просто
// исчезает из скана (в коде на её месте `t("ключ")` — кириллицы нет), поэтому прогресс
// считается честно: сколько мест осталось от исходного числа.
//
// Если Python недоступен, проверка не врёт про вынос: она честно сообщает, что скан
// не обновить, и проверяет только то, что можно проверить без него (карта и словарь).
//
// Usage:
//   node tools/i18n/guard.js            — отчёт (не падает, пока волна идёт)
//   node tools/i18n/guard.js --strict   — падение, если объём не сходится со словарём
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const INVENTORY = path.join(ROOT, "i18n", "inventory.json");
const BASELINE = path.join(ROOT, "i18n", "baseline.json");
const DICTIONARY = path.join(ROOT, "i18n", "ru.js");
const ENGLISH = path.join(ROOT, "i18n", "en.js");
const MAP = path.join(ROOT, "i18n", "map.json");

// Кириллица в этих местах осознанно не выносится: подписи доступности у графики знака
// и нативные строки Android (для них отдельный шаг — res/values-en).
const ALLOWED_FILES = new Set([
  "sign.js",
  "native/android/res/values/strings.xml"
]);

function pythonCommand() {
  for (const candidate of (process.env.PYTHON ? [process.env.PYTHON] : ["python", "python3"])) {
    const probe = spawnSync(candidate, ["--version"], { encoding: "utf8" });
    if (!probe.error && probe.status === 0) return candidate;
  }
  return null;
}

function rescan() {
  const python = pythonCommand();
  if (!python) return { ok: false, reason: "Python не найден (PYTHON=… или python в PATH)" };
  const result = spawnSync(python, [path.join(ROOT, "tools", "i18n", "scan.py")],
    { encoding: "utf8", cwd: ROOT });
  if (result.status !== 0) {
    return { ok: false, reason: (result.stderr || result.stdout || "").trim().slice(0, 400) };
  }
  return { ok: true, python };
}

function loadJson(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
}

function main() {
  const strict = process.argv.includes("--strict");
  const scan = rescan();
  if (!scan.ok) {
    console.error(`Скан не обновить: ${scan.reason}`);
    if (!fs.existsSync(INVENTORY)) {
      console.error("И снимка нет — сначала python tools/i18n/scan.py");
      process.exit(2);
    }
    console.error("Считаю по прошлому снимку: числа могут быть старыми.");
  }

  const inventory = loadJson(INVENTORY);
  if (!inventory) {
    console.error("Нет i18n/inventory.json — сначала python tools/i18n/scan.py");
    process.exit(2);
  }
  const baseline = loadJson(BASELINE);
  const dictionary = require(DICTIONARY);
  const english = require(ENGLISH);
  const map = loadJson(MAP) || { keys: {} };

  const relevant = inventory.entries.filter((entry) => !ALLOWED_FILES.has(entry.source));
  const unique = new Set(relevant.map((entry) => entry.ru));

  // Прогресс: сколько мест осталось от исходного объёма волны. Вынесенная строка
  // из скана исчезает, поэтому разница и есть вынос — без отдельных правил.
  const startPlaces = baseline && baseline.places ? baseline.places : inventory.entries.length;
  const donePlaces = Math.max(0, startPlaces - inventory.entries.length);
  const percent = startPlaces ? Math.round((donePlaces / startPlaces) * 100) : 0;

  // Покрытие: каждая строка, которая ещё в коде, обязана иметь ключ. Пока волна идёт,
  // это ноль — и это правильный ответ, а не ошибка.
  const dictionaryValues = new Set(Object.values(dictionary));
  const uncovered = [...unique].filter((text) => !dictionaryValues.has(text));

  const englishKeys = Object.keys(english);
  const translated = englishKeys.filter((key) => english[key]).length;
  const englishPercent = englishKeys.length ? Math.round((translated / englishKeys.length) * 100) : 0;

  const mapKeys = Object.keys(map.keys || {});
  const mapWithoutString = mapKeys.filter((key) => !dictionary[key]);
  const stringWithoutMap = Object.keys(dictionary).filter((key) => !(map.keys || {})[key]);

  console.log(`Скан обновлён:     ${scan.ok ? "да" : "нет (по прошлому снимку)"}`);
  if (baseline) {
    console.log(`Объём волны:       ${startPlaces} мест (${baseline.unique} уникальных строк)`);
    console.log(`Осталось в коде:   ${inventory.entries.length} мест (${unique.size} уникальных)`);
    console.log(`Вынесено:          ${donePlaces} мест (${percent}%)`);
  } else {
    console.log(`Мест с текстом:    ${inventory.entries.length}`);
    console.log(`Уникальных строк:  ${unique.size}`);
  }
  console.log("");
  console.log(`Ключей в словаре:  ${Object.keys(dictionary).length}`);
  console.log(`Английских строк:  ${translated} из ${englishKeys.length} (${englishPercent}%)`);

  const byFile = new Map();
  uncovered.forEach((text) => {
    const entry = relevant.find((item) => item.ru === text);
    byFile.set(entry.source, (byFile.get(entry.source) || 0) + 1);
  });
  if (byFile.size) {
    console.log("");
    console.log(`Ещё без ключа:     ${uncovered.length} строк (${byFile.size} файлов)`);
    [...byFile.entries()].sort((a, b) => b[1] - a[1])
      .forEach(([file, count]) => console.log(`  ${file.padEnd(52)} ${String(count).padStart(4)}`));
  }
  if (mapWithoutString.length || stringWithoutMap.length) {
    console.log("");
    console.log(`Карта и словарь расходятся: ${mapWithoutString.length} ключей без строки, ${stringWithoutMap.length} строк без карты`);
  }

  const problems = uncovered.length + mapWithoutString.length + stringWithoutMap.length;
  if (!problems && scan.ok) {
    console.log("\nГотово: кириллицы вне словаря нет, скан свежий.");
    return;
  }
  if (strict) {
    if (!scan.ok) console.error(`  скан не обновлён: ${scan.reason}`);
    uncovered.slice(0, 20).forEach((text) => console.error(`  без ключа: ${text.slice(0, 80)}`));
    mapWithoutString.slice(0, 10).forEach((key) => console.error(`  ключ без строки: ${key}`));
    stringWithoutMap.slice(0, 10).forEach((key) => console.error(`  строка без карты: ${key}`));
    console.error(`\nПроблем: ${problems}${scan.ok ? "" : " + скан"}.`);
    process.exit(1);
  }
  console.log("\nВолна идёт: до --strict это отчёт, а не ошибка.");
}

if (require.main === module) main();
module.exports = { INVENTORY, DICTIONARY, BASELINE, pythonCommand, rescan };
