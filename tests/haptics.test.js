// Тактильная отдача: выбор сигнала, тумблер и запасной путь без плагина.
const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");

const Haptics = require(path.join(__dirname, "..", "haptics.js"));

function fakeBridge(calls) {
  const record = (kind) => (options) => {
    calls.push([kind, kind === "impact" ? options.style : options.type]);
    return Promise.resolve();
  };
  return { Capacitor: { Plugins: { Haptics: { impact: record("impact"), notification: record("notification") } } } };
}

test("сигналы: отметка — Light, удаление — Medium, ошибка — Error", () => {
  const calls = [];
  const scope = fakeBridge(calls);
  assert.equal(Haptics.fire("done", { haptics: true }, scope), true);
  assert.equal(Haptics.fire("remove", {}, scope), true);
  assert.equal(Haptics.fire("error", {}, scope), true);
  assert.deepEqual(calls, [["impact", "LIGHT"], ["impact", "MEDIUM"], ["notification", "ERROR"]]);
});

test("выключено в настройках — мост даже не трогаем", () => {
  const calls = [];
  assert.equal(Haptics.fire("done", { haptics: false }, fakeBridge(calls)), false);
  assert.equal(Haptics.fire("error", { haptics: false }, fakeBridge(calls)), false);
  assert.deepEqual(calls, []);
});

test("без плагина — navigator.vibrate длительностью", () => {
  const buzz = [];
  const scope = { navigator: { vibrate: (value) => { buzz.push(value); return true; } } };
  assert.equal(Haptics.fire("done", {}, scope), true);
  assert.equal(Haptics.fire("remove", {}, scope), true);
  assert.equal(Haptics.fire("error", {}, scope), true);
  assert.deepEqual(buzz, [10, 20, [15, 50, 15]]);
});

test("отказ вибромотора не превращается в исключение", () => {
  const broken = { Capacitor: { Plugins: { Haptics: { impact: () => { throw new Error("no vibrator"); } } } } };
  assert.equal(Haptics.fire("done", {}, broken), false);
  const noNavigator = { navigator: { vibrate: () => { throw new Error("blocked"); } } };
  assert.equal(Haptics.fire("remove", {}, noNavigator), false);
});

test("незнакомый сигнал игнорируется, без платформы — тишина", () => {
  assert.equal(Haptics.fire("scroll", {}, {}), false);
  assert.equal(Haptics.fire("done", {}, {}), false);
});
