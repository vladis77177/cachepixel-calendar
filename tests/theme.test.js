// Темы (скины): валидация пака, белый список токенов, применение палитры.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const Theme = require(path.join(ROOT, "theme.js"));

test("белый список не пуст и согласован с BUILTIN", () => {
  assert.ok(Theme.WHITELIST.length > 100, `подозрительно мало токенов: ${Theme.WHITELIST.length}`);
  Theme.WHITELIST.forEach((name) => {
    assert.match(name, /^--/, `имя не с --: ${name}`);
    assert.ok(Object.prototype.hasOwnProperty.call(Theme.BUILTIN, name), `нет встроенного значения для ${name}`);
    assert.ok(Theme.isColor(Theme.BUILTIN[name]), `встроенное значение ${name} не цвет: ${Theme.BUILTIN[name]}`);
  });
});

test("белый список не тянет шрифты, кегли и тени", () => {
  ["--font-pixel", "--font-body", "--font-num", "--text-lg", "--shadow-hard"].forEach((name) => {
    assert.equal(Theme.has(name), false, `${name} не должен быть токеном темы`);
  });
});

test("белый список совпадает со styles.css (не разъехался)", () => {
  const css = fs.readFileSync(path.join(ROOT, "styles.css"), "utf8");
  const re = /:root\s*\{([\s\S]*?)\n\}/g;
  const isColor = (v) => /^#[0-9a-fA-F]{3,8}$/.test(v) || /^rgba?\(/.test(v);
  const found = new Set();
  let m;
  while ((m = re.exec(css))) {
    for (const line of m[1].split(";")) {
      const c = line.indexOf(":");
      if (c < 0) continue;
      const n = line.slice(0, c).trim();
      const v = line.slice(c + 1).trim();
      if (n.startsWith("--") && isColor(v)) found.add(n);
    }
  }
  const missing = [...found].filter((n) => !Theme.has(n));
  const extra = Theme.WHITELIST.filter((n) => !found.has(n));
  assert.deepEqual(missing, [], "в theme.js нет токенов из styles.css");
  assert.deepEqual(extra, [], "в theme.js токены, которых нет в styles.css");
});

test("валидный пак проходит проверку", () => {
  const pack = { format: 1, id: "forest-night", name: "Лесная ночь", author: "vladis", day: { "--paper": "#f4f6e2" }, night: { "--paper": "#101d15" } };
  const result = Theme.validate(pack);
  assert.equal(result.ok, true, result.errors.join("; "));
  assert.equal(result.pack.id, "forest-night");
  assert.equal(result.pack.day["--paper"], "#f4f6e2");
});

test("пак может задать одно подмножество токенов — этого достаточно", () => {
  const result = Theme.validate({ id: "minimal", name: "Мини", day: { "--ink": "#000000" } });
  assert.equal(result.ok, true, result.errors.join("; "));
  assert.deepEqual(Object.keys(result.pack.day), ["--ink"]);
});

test("незнакомый токен отклоняется, пак не проходит", () => {
  const result = Theme.validate({ id: "x", name: "X", day: { "--not-a-token": "#ffffff" } });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes("белом списке")), result.errors.join("; "));
  assert.equal(result.pack, null);
});

test("значение не-цвет отклоняется", () => {
  ["url(http://evil)", "red; background: url(x)", "expression(alert(1))", "#12345", "var(--ink)"].forEach((bad) => {
    const result = Theme.validate({ id: "x", name: "X", day: { "--paper": bad } });
    assert.equal(result.ok, false, `должно было отклониться: ${bad}`);
  });
});

test("rgba и короткий hex принимаются", () => {
  const result = Theme.validate({ id: "x", name: "X", day: { "--ink": "#abc", "--line": "rgba(0, 0, 0, 0.5)" } });
  assert.equal(result.ok, true, result.errors.join("; "));
});

test("id проверяется по шаблону, «default» зарезервирован", () => {
  assert.equal(Theme.validate({ id: "UPPER", name: "X", day: { "--ink": "#000" } }).ok, false);
  assert.equal(Theme.validate({ id: "with space", name: "X", day: { "--ink": "#000" } }).ok, false);
  assert.equal(Theme.validate({ id: "default", name: "X", day: { "--ink": "#000" } }).ok, false);
  assert.equal(Theme.validate({ id: "ok-id-1", name: "X", day: { "--ink": "#000" } }).ok, true);
});

test("подписи names: язык без name, незнакомый код игнорируется", () => {
  const localized = Theme.validate({ id: "loc", names: { ru: "Локали", en: "Local" }, day: { "--ink": "#000" } });
  assert.equal(localized.ok, true, localized.errors.join("; "));
  assert.equal(localized.pack.name, "Локали");
  assert.deepEqual(localized.pack.names, { ru: "Локали", en: "Local" });
  const onlyEn = Theme.validate({ id: "loc-en", names: { en: "Only", de: "Nur" }, day: { "--ink": "#000" } });
  assert.equal(onlyEn.ok, true, onlyEn.errors.join("; "));
  assert.equal(onlyEn.pack.name, "Only");
  assert.deepEqual(onlyEn.pack.names, { en: "Only" });
  assert.equal(Theme.validate({ id: "no-name", day: { "--ink": "#000" } }).ok, false);
});

test("формат новее поддерживаемого отклоняется с понятным текстом", () => {
  const result = Theme.validate({ format: 2, id: "x", name: "X", day: { "--ink": "#000" } });
  assert.equal(result.ok, false);
  assert.ok(result.errors[0].includes("формат"), result.errors[0]);
});

test("слишком большой пак отклоняется", () => {
  const day = {};
  // заведомо больше 16 КБ
  for (let i = 0; i < 400; i += 1) day["--fn-" + i] = "#ffffff";
  const result = Theme.validate({ id: "big", name: "Big", day });
  assert.equal(result.ok, false);
});

test("из JSON: битый текст не роняет, а объясняет", () => {
  const result = Theme.fromJson("{ это не json }");
  assert.equal(result.ok, false);
  assert.ok(result.errors[0].includes("JSON"));
});

test("paletteFor: ночь берёт night, при пустом — day", () => {
  const pack = { id: "x", day: { "--ink": "#111111" }, night: { "--ink": "#eeeeee" } };
  assert.equal(Theme.paletteFor(pack, false)["--ink"], "#111111");
  assert.equal(Theme.paletteFor(pack, true)["--ink"], "#eeeeee");
  const dayOnly = { id: "y", day: { "--ink": "#111111" }, night: {} };
  assert.equal(Theme.paletteFor(dayOnly, true)["--ink"], "#111111");
});

test("аудит: крупный текст проходит по 3:1, обычный держит 4.5:1", () => {
  // Крупный заголовок на 3:1 приемлем, но обычный текст на том же контрасте — нет.
  const grayLarge = Theme.validate({
    id: "large-ok",
    name: "Large ok",
    day: { "--fn-322213": "#767676", "--fn-panel": "#ffffff" }
  }).pack;
  const largeFailure = Theme.audit(grayLarge).find((item) => item.what.includes("крупный"));
  assert.equal(largeFailure, undefined, JSON.stringify(Theme.audit(grayLarge)));
  const grayBody = Theme.validate({
    id: "body-bad",
    name: "Body bad",
    day: { "--fn-body-ink": "#7a7a7a", "--fn-card": "#ffffff" }
  }).pack;
  const bodyFailure = Theme.audit(grayBody).find((item) => item.what === "текст карточки");
  assert.ok(bodyFailure, "обычный текст на 4.5:1 должен падать");
  assert.equal(bodyFailure.need, Theme.CONTRAST_MIN);
  // Ночью крупные пары не проверяются: их токены не входят в роли дня/ночи.
  const nightOnly = Theme.validate({
    id: "night-large",
    name: "Night large",
    day: { "--fn-body-ink": "#222222", "--fn-card": "#ffffff" },
    night: { "--fn-322213": "#1a2430", "--fn-panel": "#1a2430" }
  }).pack;
  assert.deepEqual(Theme.audit(nightOnly), []);
});

test("аудит: у каждого провала есть роль и фаза для отчёта ИИ", () => {
  const pack = Theme.validate({
    id: "roles",
    name: "Roles",
    day: { "--ink": "#eeeeee", "--paper": "#ffffff", "--fn-muted-ink": "#dddddd", "--fn-card": "#ffffff" },
    night: { "--ink": "#111111", "--paper": "#000000" }
  }).pack;
  const failures = Theme.audit(pack);
  const day = failures.filter((item) => item.phase === "day").map((item) => item.role);
  const night = failures.filter((item) => item.phase === "night").map((item) => item.role);
  assert.ok(day.includes("main-text"), JSON.stringify(failures));
  assert.ok(day.includes("muted-text"), JSON.stringify(failures));
  assert.ok(night.includes("main-text"), JSON.stringify(failures));
  failures.forEach((item) => {
    assert.match(item.role, /^[a-z-]+$/, `роль должна быть английским id: ${item.role}`);
    assert.equal(typeof item.ratio, "number");
    assert.equal(typeof item.need, "number");
  });
});

test("apply ставит свойства темы и снимает их для default", () => {
  const props = new Map();
  const el = {
    dataset: {},
    style: {
      setProperty: (n, v) => props.set(n, v),
      removeProperty: (n) => props.delete(n)
    }
  };
  const doc = { documentElement: el };
  const pack = { id: "forest-night", day: { "--paper": "#f4f6e2" }, night: { "--paper": "#101d15" } };
  Theme.apply(doc, pack, { night: false });
  assert.equal(props.get("--paper"), "#f4f6e2");
  assert.equal(el.dataset.theme, "forest-night");
  // не заданные темой свойства сняты (вернулись к встроенным)
  assert.equal(props.has("--ink"), false);
  Theme.apply(doc, pack, { night: true });
  assert.equal(props.get("--paper"), "#101d15");
  Theme.apply(doc, { id: "default" }, {});
  assert.equal(props.size, 0, "для default все переопределения сняты");
  assert.equal(el.dataset.theme, undefined);
});

test("apply с паком veil:false гасит множительный слой", () => {
  const el = { dataset: {}, style: { setProperty() {}, removeProperty() {} } };
  Theme.apply({ documentElement: el }, { id: "forest-night", veil: false, day: { "--paper": "#fff" } }, {});
  assert.equal(el.dataset.veil, "off");
  const el2 = { dataset: {}, style: { setProperty() {}, removeProperty() {} } };
  Theme.apply({ documentElement: el2 }, { id: "forest-night", day: { "--paper": "#fff" } }, {});
  assert.equal(el2.dataset.veil, undefined);
});

test("пак называет встроенный набор декора; незнакомый игнорируется", () => {
  const ok = Theme.validate({ id: "forest-night", name: "Лес", decor: "forest", day: { "--paper": "#f4f6e2" } });
  assert.equal(ok.ok, true, ok.errors.join("; "));
  assert.equal(ok.pack.decor, "forest");
  const bad = Theme.validate({ id: "x", name: "X", decor: "no-such-set", day: { "--paper": "#fff" } });
  assert.equal(bad.ok, true, "незнакомый набор не должен ронять пак");
  assert.equal(bad.pack.decor, null);
});

test("apply выставляет data-decor-set для набора и снимает для default", () => {
  const el = { dataset: {}, style: { setProperty() {}, removeProperty() {} } };
  Theme.apply({ documentElement: el }, { id: "forest-night", decor: "forest", day: { "--paper": "#fff" } }, {});
  assert.equal(el.dataset.decorSet, "forest");
  const el2 = { dataset: {}, style: { setProperty() {}, removeProperty() {} } };
  Theme.apply({ documentElement: el2 }, { id: "default" }, {});
  assert.equal(el2.dataset.decorSet, undefined);
});

