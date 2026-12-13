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

// ——— Токены ландшафта (волна 0.17) ———
const LAND_GRASS = ["--land-grass", "--land-grass-light", "--land-grass-dark", "--land-grass-top", "--land-grass-edge"];
const LAND_DIRT = ["--land-dirt", "--land-dirt-dark", "--land-dirt-light"];
const lightness = (value) => theme.toHsl(theme.parseColor(value)).l;

test("пейзаж в белом списке и встроенные значения совпадают с :root", () => {
  // Значения BUILTIN генерируются из styles.css — если правка сдвинула литерал,
  // тест поймает рассинхрон острова/полосы со «старым видом».
  LAND_GRASS.concat(LAND_DIRT).forEach((token) => {
    assert.ok(theme.WHITELIST.includes(token), token + " нет в белом списке");
    assert.ok(theme.isColor(theme.BUILTIN[token]), token + " не цвет");
  });
  assert.equal(theme.BUILTIN["--land-grass"], "#6ac74f");
  assert.equal(theme.BUILTIN["--land-dirt"], "#815330");
});

test("дефолтные роли возвращают встроенный пейзаж", () => {
  const pack = packOf(theme.defaultSeeds());
  // Немотанная роль не попадает в день (значения берутся из :root), а ночь
  // обязана нести ровно встроенные краски пейзажа.
  LAND_GRASS.concat(LAND_DIRT).forEach((token) => {
    assert.equal(pack.day[token], undefined, token + " не должен меняться");
    assert.equal(pack.night[token], theme.BUILTIN[token], token + " в ночи сдвинулся");
  });
});

test("роль green двигает всю траву, роль paper двигает всю землю", () => {
  const grassPack = packOf(Object.assign(theme.defaultSeeds(), { green: "#3f7f6a" }));
  LAND_GRASS.forEach((token) => {
    assert.notEqual(grassPack.day[token], undefined, token + " не сдвинулся");
    const color = theme.parseColor(grassPack.day[token]);
    assert.ok(color.b >= color.r, token + " не ушёл в холодный зелёный");
  });
  LAND_DIRT.forEach((token) => {
    assert.equal(grassPack.day[token], undefined, token + " не должен зависеть от green");
  });

  const dirtPack = packOf(Object.assign(theme.defaultSeeds(), { paper: "#f4f6ff" }));
  LAND_DIRT.forEach((token) => {
    assert.notEqual(dirtPack.day[token], undefined, token + " не сдвинулся");
    const color = theme.parseColor(dirtPack.day[token]);
    assert.ok(color.b > color.r, token + " не ушёл из коричневого в тон бумаги");
    // «Остаток до края» на почти белой роли разгоняет светлоту в разы:
    // пейзаж идёт дельтой, земля обязана остаться темнее травы.
    assert.ok(lightness(dirtPack.day[token]) < lightness(dirtPack.day["--paper"]),
      token + " светлее бумаги");
    assert.ok(theme.luminanceOf(dirtPack.day[token]) < theme.luminanceOf(theme.BUILTIN["--land-grass"]),
      token + " светится на фоне встроенной травы");
  });
  LAND_GRASS.forEach((token) => {
    assert.equal(dirtPack.day[token], undefined, token + " не должен зависеть от paper");
  });
});

test("ночь не выворачивает пейзаж: земля не светится поверх травы", () => {
  [VIOLET, Object.assign(theme.defaultSeeds(), { paper: "#f4f6ff", green: "#3f7f6a" })].forEach((seeds) => {
    const pack = packOf(seeds);
    LAND_GRASS.concat(LAND_DIRT).forEach((token) => {
      const day = pack.day[token] || theme.BUILTIN[token];
      assert.equal(pack.night[token], day, token + " в ночи инвертирован");
    });
    const grass = pack.day["--land-grass"] || theme.BUILTIN["--land-grass"];
    const dirt = pack.day["--land-dirt"] || theme.BUILTIN["--land-dirt"];
    assert.ok(theme.luminanceOf(dirt) < theme.luminanceOf(grass), "ночной грунт светлее травы");
  });
});
