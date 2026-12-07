"use strict";
// Конструктор темы: роли → палитра. Проверяем три обещания, на которых стоит UI:
// «нетронутые роли = встроенная тема», «любая палитра проходит аудит» и
// «ночь выводится сама».
const test = require("node:test");
const assert = require("node:assert/strict");
const theme = require("../theme.js");

const VIOLET = {
  paper: "#f7f0ff",
  card: "#fffbff",
  panel: "#efe3ff",
  ink: "#241a35",
  line: "#1a1028",
  green: "#7a4fd0",
  gold: "#e0a63c",
  sky: "#a9c8ff",
  red: "#b03a4a",
  blue: "#3f6fc4"
};

const packOf = (seeds, meta) => theme.derivePack(Object.assign({ id: "test-pack", name: "Test" }, meta, { seeds }));

test("нетронутые роли дают ровно встроенную палитру", () => {
  const pack = packOf(theme.defaultSeeds());
  assert.deepEqual(Object.keys(pack.day).sort(), theme.SEED_ROLES.map((role) => role.token).sort());
  assert.equal(theme.validate(pack).ok, true);
  assert.deepEqual(theme.audit(theme.validate(pack).pack), []);
  theme.SEED_ROLES.forEach((role) => {
    assert.equal(pack.day[role.token], theme.BUILTIN[role.token]);
  });
});

test("сдвиг роли не трогает краску, если роль не двигалась", () => {
  const color = theme.parseColor("#8b6537");
  const same = theme.shiftColor(color, color, color);
  assert.equal(same.r, color.r);
  assert.equal(same.g, color.g);
  assert.equal(same.b, color.b);
});

test("тема из ролей проходит валидацию, аудит и предел размера", () => {
  [VIOLET, theme.defaultSeeds(), { paper: "#fff8e7", ink: "#111111", green: "#2277ff" }].forEach((seeds) => {
    const pack = packOf(seeds);
    const result = theme.validate(pack);
    assert.equal(result.ok, true, (result.errors || []).join("; "));
    assert.deepEqual(theme.audit(result.pack), []);
    assert.ok(theme.byteLength(JSON.stringify(pack)) < theme.MAX_BYTES);
  });
});

test("ночь выводится сама: тёмная бумага, светлые чернила, полный набор токенов", () => {
  const pack = packOf(VIOLET);
  assert.equal(pack.veil, false);
  assert.equal(Object.keys(pack.night).length, theme.WHITELIST.length);
  assert.ok(theme.luminanceOf(pack.night["--paper"]) < 0.2);
  assert.ok(theme.luminanceOf(pack.night["--ink"]) > 0.4);
  assert.deepEqual(theme.audit(theme.validate(pack).pack), []);
});

test("подбор исправляет нечитаемую палитру и не портит читаемую", () => {
  const broken = Object.assign({}, VIOLET, { ink: "#9a8fb0" });
  assert.ok(theme.audit(theme.validate(packOf(broken)).pack).length > 0);
  const repaired = theme.repairSeeds(broken, { id: "test-pack", name: "Test" });
  assert.deepEqual(repaired.failures, []);
  assert.ok(repaired.changes.some((change) => change.role === "ink"));
  assert.deepEqual(theme.audit(theme.validate(packOf(repaired.seeds)).pack), []);

  const clean = theme.repairSeeds(VIOLET, { id: "test-pack", name: "Test" });
  assert.deepEqual(clean.changes, []);
  assert.deepEqual(clean.failures, []);
});

test("роли читаются обратно из готового пака", () => {
  const pack = theme.validate(packOf(VIOLET)).pack;
  const seeds = theme.seedsFromPack(pack);
  theme.SEED_ROLES.forEach((role) => {
    const got = theme.parseColor(seeds[role.id]);
    const want = theme.parseColor(VIOLET[role.id]);
    assert.ok(Math.abs(got.r - want.r) <= 4 && Math.abs(got.g - want.g) <= 4 && Math.abs(got.b - want.b) <= 4);
  });
});

test("палитра из картинки: светлое становится бумагой, тёмное — чернилами", () => {
  const samples = [];
  for (let i = 0; i < 400; i += 1) samples.push([245, 240, 225]);
  for (let i = 0; i < 200; i += 1) samples.push([40, 60, 35]);
  for (let i = 0; i < 120; i += 1) samples.push([120, 180, 90]);
  for (let i = 0; i < 60; i += 1) samples.push([230, 180, 60]);
  const seeds = theme.imageSeeds(samples);
  assert.ok(theme.luminanceOf(seeds.paper) > 0.8);
  assert.ok(theme.luminanceOf(seeds.ink) < 0.25);
  const pack = theme.validate(packOf(seeds));
  assert.equal(pack.ok, true);
  assert.deepEqual(theme.audit(pack.pack), []);
});

test("без сэмплов картинка не ломает роли", () => {
  assert.deepEqual(theme.imageSeeds([]), theme.defaultSeeds());
  assert.deepEqual(theme.imageSeeds(null), theme.defaultSeeds());
});
