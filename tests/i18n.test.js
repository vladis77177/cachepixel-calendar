// Локализация: словари не разъезжаются, формы числа работают, фолбэк не молчит.
// Тесты держат механику; полноту перевода проверяет tools/i18n/guard.js.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const I18n = require(path.join(ROOT, "i18n.js"));
const RU = require(path.join(ROOT, "i18n", "ru.js"));
const EN = require(path.join(ROOT, "i18n", "en.js"));

I18n.addLocale("ru", RU, { complete: true });
I18n.addLocale("en", EN);

const PLACEHOLDER = /\{(\d+)\}/g;

function placeholders(value) {
  return (String(value).match(PLACEHOLDER) || []).sort().join(",");
}

test("ключи русского и английского словарей совпадают", () => {
  const ruKeys = Object.keys(RU).sort();
  const enKeys = Object.keys(EN).sort();
  const missing = ruKeys.filter((key) => !Object.prototype.hasOwnProperty.call(EN, key));
  const extra = enKeys.filter((key) => !Object.prototype.hasOwnProperty.call(RU, key));
  assert.deepEqual(missing, [], "в en.js нет ключей из ru.js");
  assert.deepEqual(extra, [], "в en.js ключи, которых нет в ru.js");
  assert.ok(ruKeys.length > 250, `словарь подозрительно мал: ${ruKeys.length}`);
});

test("ключ описывает область и номер: <область>.<три цифры>", () => {
  Object.keys(RU).forEach((key) => {
    assert.match(key, /^[a-z0-9]+\.[0-9]{3}$/, `ключ не по формату: ${key}`);
  });
});

test("подстановки в переводе те же, что в русском", () => {
  Object.keys(RU).forEach((key) => {
    const translated = EN[key];
    if (!translated) return;
    assert.equal(
      placeholders(translated),
      placeholders(RU[key]),
      `${key}: подстановки не совпадают («${RU[key]}» → «${translated}»)`
    );
  });
});

test("непереведённая строка отдаёт русскую, а не пустоту и не ключ", () => {
  // Проверяем фолбэк на отдельном словаре: русский словарь полный, английский
  // теперь тоже переведён целиком, и «дыры» в реальном en.js для этой проверки
  // больше нет. Искусственная локаль с пустой строкой воспроизводит случай
  // «строка ещё не переведена» и не требует портить настоящий словарь.
  I18n.addLocale("xx", { "ui.001": "", "ui.002": "Custom" });
  I18n.setLanguage("xx");
  assert.equal(I18n.t("ui.001"), RU["ui.001"] || "ui.001", "пустая строка должна уступить русской");
  assert.notEqual(I18n.t("ui.001"), "", "фолбэк вернул пустоту");
  assert.ok(!I18n.t("ui.001").startsWith("xx."), "вместо строки вернулся ключ");
  I18n.setLanguage("ru");
});

test("неизвестный ключ возвращается ключом: опечатку видно сразу", () => {
  assert.equal(I18n.t("ui.999"), "ui.999");
});

test("подстановка заполняет {0}, {1} и не врёт на нехватке", () => {
  assert.equal(I18n.substitute("Дел {0} из {1}", [3, 7]), "Дел 3 из 7");
  assert.equal(I18n.substitute("Дел {0} из {1}", [3]), "Дел 3 из {1}");
  assert.equal(I18n.substitute("Просто строка", []), "Просто строка");
  assert.equal(I18n.substitute("", [1]), "");
});

test("русские формы числа выбираются по правилу языка", () => {
  const forms = { one: "{0} дело", few: "{0} дела", many: "{0} дел", other: "{0} дела" };
  I18n.setLanguage("ru");
  assert.equal(I18n.plural(1, forms), "1 дело");
  assert.equal(I18n.plural(2, forms), "2 дела");
  assert.equal(I18n.plural(5, forms), "5 дел");
  assert.equal(I18n.plural(21, forms), "21 дело");
});

test("английские формы числа не подтягивают русские падежи", () => {
  const forms = { one: "{0} task", other: "{0} tasks" };
  I18n.setLanguage("en");
  assert.equal(I18n.plural(1, forms), "1 task");
  assert.equal(I18n.plural(2, forms), "2 tasks");
  assert.equal(I18n.plural(11, forms), "11 tasks");
});

test("pluralArray: массив форм [one, few, many] для русского и английского", () => {
  const forms = ["задача", "задачи", "задач"];
  I18n.setLanguage("ru");
  assert.equal(I18n.pluralArray(1, forms), "задача");
  assert.equal(I18n.pluralArray(2, forms), "задачи");
  assert.equal(I18n.pluralArray(5, forms), "задач");
  assert.equal(I18n.pluralArray(11, forms), "задач");
  assert.equal(I18n.pluralArray(21, forms), "задача");
  // Английскому третий слот «задач» не подходит: категория other берёт последний,
  // но и «21» не должно давать единственное число.
  I18n.setLanguage("en");
  assert.equal(I18n.pluralArray(1, ["task", "tasks", "tasks"]), "task");
  assert.equal(I18n.pluralArray(2, ["task", "tasks", "tasks"]), "tasks");
  assert.equal(I18n.pluralArray(21, ["task", "tasks", "tasks"]), "tasks");
  assert.equal(I18n.pluralArray(111, ["task", "tasks", "tasks"]), "tasks");
  // Пустой массив и мусор не роняют.
  assert.equal(I18n.pluralArray(3, []), "");
  assert.equal(I18n.pluralArray(3, null), "");
  I18n.setLanguage("ru");
});

test("«авто» берёт язык системы только у полного словаря", () => {
  assert.equal(I18n.resolve("auto"), "ru", "неполный английский не должен включаться сам");
  assert.equal(I18n.resolve("ru"), "ru");
  assert.equal(I18n.resolve("en"), "en");
  assert.equal(I18n.resolve("de"), "ru", "незнакомый язык падает на русский");
  I18n.addLocale("en", EN, { complete: true });
  // Язык системы у машины свой (ru-RU дома, en-US на CI), поэтому ожидание берём
  // из самого модуля, а не пишем «ru»: полный английский включается только у
  // английской системы, у русской остаётся русский.
  const system = I18n.systemLanguage();
  const expected = system === "en" ? "en" : "ru";
  assert.equal(I18n.resolve("auto"), expected, `система ${system || "неизвестна"} → ${expected}`);
  assert.equal(I18n.resolve("auto"), I18n.resolve(I18n.systemLanguage() === "en" ? "en" : "ru"));
  assert.equal(I18n.has("en"), true);
});

test("язык применяется к документу и переживает отсутствие document", () => {
  const applied = I18n.apply("en");
  assert.equal(applied, "en");
  assert.equal(I18n.language(), "en");
  assert.equal(I18n.apply("ru"), "ru");
});

test("html-сущности в атрибутах декодируются: placeholder с &#10;", () => {
  const attrs = {};
  const node = {
    getAttribute(name) {
      return name === "data-i18n-attr" ? "placeholder:ui.187" : null;
    },
    setAttribute(name, value) {
      attrs[name] = value;
    }
  };
  const doc = {
    documentElement: { dataset: {} },
    querySelectorAll(selector) {
      return selector === "[data-i18n-attr]" ? [node] : [];
    }
  };
  global.document = doc;
  try {
    I18n.apply("ru");
  } finally {
    delete global.document;
  }
  assert.equal(attrs.placeholder, RU["ui.187"].replace(/&#10;/g, "\n"));
  assert.ok(attrs.placeholder.includes("\n"), "переводы строк потерялись");
  assert.ok(!attrs.placeholder.includes("&#10;"), "сущность осталась в значении");
});

test("карта ключей покрывает словарь: каждая строка знает своё место", () => {
  const map = JSON.parse(fs.readFileSync(path.join(ROOT, "i18n", "map.json"), "utf8"));
  const mapped = Object.keys(map.keys).sort();
  const dict = Object.keys(RU).sort();
  assert.deepEqual(dict.filter((key) => !map.keys[key]), [], "в словаре есть ключ без места в коде");
  assert.deepEqual(mapped.filter((key) => !RU[key]), [], "в карте есть ключ без строки");
});

test("объём волны зафиксирован: прогресс считается от baseline, а не от нуля", () => {
  const baseline = JSON.parse(fs.readFileSync(path.join(ROOT, "i18n", "baseline.json"), "utf8"));
  const inventory = JSON.parse(fs.readFileSync(path.join(ROOT, "i18n", "inventory.json"), "utf8"));
  const allowed = new Set(["sign.js", "native/android/res/values/strings.xml"]);
  const unique = new Set(inventory.entries.filter((entry) => !allowed.has(entry.source)).map((entry) => entry.ru));
  assert.ok(baseline.places > 500, `подозрительно малая база: ${baseline.places}`);
  // Волна выносит строки из кода: мест и уникальных строк в скане становится МЕНЬШЕ.
  // Больше базы быть не может — это значило бы новую строку вне словаря.
  assert.ok(
    inventory.entries.length <= baseline.places,
    "мест стало больше, чем до волны: появилась новая строка вне словаря"
  );
  assert.ok(
    unique.size <= baseline.unique,
    "уникальных строк больше, чем в базе: скан и базу надо пересобрать вместе"
  );
  // Ключей не меньше, чем строк: одна и та же подпись в разных областях получает
  // два ключа (ui.* и widget.*), поэтому равенства тут быть не может.
  assert.ok(Object.keys(RU).length >= unique.size, "ключей меньше, чем строк — часть строк без ключа");
});

test("страницы подключают словари после i18n.js и до boot.js", () => {
  ["index.html", "widget.html"].forEach((file) => {
    const html = fs.readFileSync(path.join(ROOT, file), "utf8");
    const order = ["i18n.js", "i18n/ru.js", "i18n/en.js", "boot.js"].map((name) => {
      const at = html.indexOf(`<script src="${name}">`);
      assert.notEqual(at, -1, `${file}: нет подключения ${name}`);
      return at;
    });
    const sorted = [...order].sort((a, b) => a - b);
    assert.deepEqual(order, sorted, `${file}: словари должны идти после i18n.js и до boot.js`);
  });
});

test("сборка www копирует словари, service worker их кэширует", () => {
  const build = fs.readFileSync(path.join(ROOT, "tools", "build-web.js"), "utf8");
  ["i18n.js", "i18n/ru.js", "i18n/en.js"].forEach((file) => {
    assert.ok(build.includes(`"${file}"`), `build-web.js не копирует ${file}`);
  });
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  ["./i18n.js", "./i18n/ru.js", "./i18n/en.js"].forEach((asset) => {
    assert.ok(sw.includes(`"${asset}"`), `sw.js не кэширует ${asset}`);
  });
});
