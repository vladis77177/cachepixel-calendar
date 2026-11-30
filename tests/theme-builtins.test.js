// Официальные паки: themes/packs/*.json → themes/builtin.js, подписи на языках.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const Theme = require(path.join(ROOT, "theme.js"));
const builder = require(path.join(ROOT, "tools", "build-theme-builtins.js"));

test("официальные паки проходят валидатор и не повторяют id", () => {
  const packs = builder.loadPacks();
  assert.ok(packs.length >= 1, "нет официальных паков");
  const ids = new Set();
  packs.forEach((pack) => {
    assert.ok(pack.id, "у пака нет id");
    assert.equal(ids.has(pack.id), false, `id повторился: ${pack.id}`);
    ids.add(pack.id);
  });
});

test("«Лесная ночь»: подписи ru/en, декор и флаг слоя на месте", () => {
  const pack = builder.loadPacks().find((item) => item.id === "forest-night");
  assert.ok(pack, "forest-night не собран");
  assert.equal(pack.names.ru, "Лесная ночь");
  assert.equal(pack.names.en, "Forest Night");
  assert.equal(pack.decor, "forest");
  assert.equal(pack.veil, false);
  assert.ok(Object.keys(pack.day).length > 200 && Object.keys(pack.night).length > 200);
});

test("themes/builtin.js свежий относительно themes/packs", () => {
  const wanted = builder.render(builder.loadPacks());
  const actual = fs.readFileSync(path.join(ROOT, "themes", "builtin.js"), "utf8");
  assert.equal(actual, wanted, "запусти node tools/build-theme-builtins.js");
});

test("сгенерированный builtin.js регистрирует пак в PixelTheme", () => {
  const text = fs.readFileSync(path.join(ROOT, "themes", "builtin.js"), "utf8");
  vm.runInNewContext(text, { window: { PixelTheme: Theme } });
  const pack = Theme.packs().find((item) => item.id === "forest-night");
  assert.ok(pack, "пак не зарегистрирован");
  assert.equal(Theme.title(pack, "en"), "Forest Night");
  assert.equal(Theme.title(pack, "ru"), "Лесная ночь");
  assert.equal(Theme.title(pack, "de"), "Лесная ночь", "незнакомый язык падает на ru");
});

test("builtin.js подключён после theme.js до boot.js и попадает в сборку", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const order = ["theme.js", "themes/builtin.js", "boot.js"].map((name) => html.indexOf(`src="${name}"`));
  assert.ok(order.every((at) => at >= 0), "нет одного из скриптов");
  assert.ok(order[0] < order[1] && order[1] < order[2], "порядок скриптов сломан");
  const build = fs.readFileSync(path.join(ROOT, "tools", "build-web.js"), "utf8");
  assert.match(build, /"themes\/builtin\.js"/);
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  assert.match(sw, /"\.\/themes\/builtin\.js"/);
});

test("подпись пака: точный язык → ru → имя, пустой пак — пусто", () => {
  assert.equal(Theme.title(null, "en"), "");
  assert.equal(Theme.title({ name: "Old", names: {} }, "en"), "Old");
  assert.equal(Theme.title({ name: "Old", names: { en: "New" } }, "en"), "New");
  assert.equal(Theme.title({ name: "Old", names: { ru: "Ру" } }, "en"), "Ру");
});

test("шаблон темы валиден, проходит контраст и несёт версию", () => {
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, "themes", "template.json"), "utf8"));
  const result = Theme.validate(raw);
  assert.equal(result.ok, true, result.errors.join("; "));
  assert.equal(result.pack.version, "1.0");
  assert.deepEqual(Theme.audit(result.pack), []);
});

test("аудит контраста: светлое на светлом отклоняется, официальный пак проходит", () => {
  const bad = Theme.validate({
    id: "bad-contrast",
    name: "Bad",
    day: { "--ink": "#ffffff", "--paper": "#ffffff", "--fn-body-ink": "#fefefe", "--fn-card": "#ffffff" }
  });
  assert.equal(bad.ok, true);
  const failures = Theme.audit(bad.pack);
  assert.ok(failures.length >= 2, JSON.stringify(failures));
  assert.equal(failures[0].need, Theme.CONTRAST_MIN);
  const official = builder.loadPacks().find((pack) => pack.id === "forest-night");
  assert.deepEqual(Theme.audit(official), []);
});

test("parseColor понимает hex, короткий hex и rgba; мусор — null", () => {
  assert.deepEqual(Theme.parseColor("#fff"), { r: 255, g: 255, b: 255, a: 1 });
  assert.equal(Theme.parseColor("#00000080").a.toFixed(2), "0.50");
  assert.equal(Theme.parseColor("rgba(0, 0, 0, 0.5)").a, 0.5);
  assert.equal(Theme.parseColor("red; url(x)"), null);
});

test("свои темы: дедупликация по id, битые выпадают, предел шесть", () => {
  const pack = (id, extra) => Object.assign({ id, name: id, day: { "--paper": "#ffffff" }, night: {} }, extra || {});
  assert.deepEqual(Theme.normalizeSaves(null), []);
  assert.deepEqual(Theme.normalizeSaves([pack("a"), { id: "bad" }, pack("a", { version: "2" })])
    .map((item) => item.id + ":" + item.version), ["a:2"]);
  const many = Theme.normalizeSaves(["a", "b", "c", "d", "e", "f", "g", "h"].map((id) => pack(id)));
  assert.equal(many.length, Theme.MAX_SAVES);
  assert.deepEqual(many.map((item) => item.id), ["c", "d", "e", "f", "g", "h"], "остаются последние шесть");
});
