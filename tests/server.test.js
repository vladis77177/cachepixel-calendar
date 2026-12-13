const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const net = require("node:net");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const TOKEN = "test-token-123";

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

function waitForServer(child) {
  return new Promise((resolve, reject) => {
    let output = "";
    const timer = setTimeout(() => reject(new Error(`Сервер не стартовал:\n${output}`)), 8000);
    child.stdout.on("data", (chunk) => {
      output += chunk.toString();
      if (output.includes("Код подключения")) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.stderr.on("data", (chunk) => {
      output += chunk.toString();
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Сервер завершился с кодом ${code}:\n${output}`));
    });
  });
}

function waitForLog(check, timeoutMs) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (check()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        reject(new Error("Строка не появилась в консоли сервера"));
      }
    }, 25);
  });
}

function makeTask(overrides) {
  return {
    id: "t1",
    text: "Задача",
    done: false,
    createdAt: 100,
    updatedAt: 100,
    deletedAt: null,
    time: null,
    remindAt: null,
    ...overrides
  };
}

function body(tasks, series, settings) {
  return {
    version: 4,
    view: "month",
    tasks: tasks || {},
    series: series || [],
    settings: {
      showHolidays: true,
      profile: "auto",
      density: "comfortable",
      motion: "auto",
      dialogAnimation: "auto",
      decor: true,
      sky: "auto",
      holiday: "auto",
      weekStart: 1,
      morningDigest: false,
      updatedAt: 0,
      ...(settings || {})
    }
  };
}

test("сервер синхронизации", async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "pixel-sync-"));
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, "sync-server", "server.js")], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      SYNC_TOKEN: TOKEN,
      SYNC_DATA_DIR: dataDir,
      SYNC_BACKUPS: "3"
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  // Копим всё, что сервер печатает: по этому тексту проверяем, что правки видны в консоли.
  let serverLog = "";
  child.stdout.on("data", (chunk) => {
    serverLog += chunk.toString();
  });
  child.stderr.on("data", (chunk) => {
    serverLog += chunk.toString();
  });

  t.after(() => {
    child.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  await waitForServer(child);
  const base = `http://127.0.0.1:${port}`;

  const headers = { "Content-Type": "application/json", "X-Sync-Token": TOKEN };

  await t.test("без кода подключения — 401", async () => {
    const response = await fetch(`${base}/api/state`);
    assert.equal(response.status, 401);
  });

  await t.test("неверный код той же длины — 401", async () => {
    const wrong = "0".repeat(TOKEN.length);
    assert.notEqual(wrong, TOKEN);
    const response = await fetch(`${base}/api/state`, {
      headers: { "X-Sync-Token": wrong }
    });
    assert.equal(response.status, 401);
  });

  await t.test("слишком короткий код — 401", async () => {
    const response = await fetch(`${base}/api/state`, {
      headers: { "X-Sync-Token": TOKEN.slice(0, 4) }
    });
    assert.equal(response.status, 401);
  });

  await t.test("с кодом — пустое состояние v3", async () => {
    const response = await fetch(`${base}/api/state`, { headers });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.ok(data.serverTime > 0);
    assert.deepEqual(data.tasks, {});
    assert.deepEqual(data.series, []);
    // Строгая проверка: GET отдаёт состояние без дельты обмена.
    assert.equal(data.changes, undefined);
  });

  await t.test("POST сохраняет и отдаёт слитое состояние", async () => {
    const incoming = body({ "2026-11-10": [makeTask({ text: "Полить цветы" })] });
    const response = await fetch(`${base}/api/state`, {
      method: "POST",
      headers,
      body: JSON.stringify(incoming)
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.tasks["2026-11-10"][0].text, "Полить цветы");
    assert.ok(fs.existsSync(path.join(dataDir, "state.json")));
    // Дельта для ручного синка: «вверх 1» — дело ушло на сервер, «вниз 0» — ничего не пришло.
    assert.equal(data.changes.up.tasks, 1);
    assert.equal(data.changes.down.tasks, 0);
  });

  await t.test("старое состояние не затирает новые данные", async () => {
    const stale = body({});
    const response = await fetch(`${base}/api/state`, {
      method: "POST",
      headers,
      body: JSON.stringify(stale)
    });
    const data = await response.json();
    assert.equal(data.tasks["2026-11-10"][0].text, "Полить цветы");
    // Устаревшая копия ничего не перезаписала, зато сервер вернул своё: «вниз 1».
    assert.equal(data.changes.up.tasks, 0);
    assert.equal(data.changes.down.tasks, 1);
  });

  await t.test("могила удаляет задачу и сохраняется", async () => {
    const now = Date.now();
    const tombstone = body({
      "2026-11-10": [makeTask({ deletedAt: now, updatedAt: now })]
    });
    const response = await fetch(`${base}/api/state`, {
      method: "POST",
      headers,
      body: JSON.stringify(tombstone)
    });
    const data = await response.json();
    assert.equal(data.tasks["2026-11-10"][0].deletedAt, now);
  });

  await t.test("в консоль пишется, сколько правок принято", async () => {
    const mark = serverLog.length;
    const incoming = body({
      "2026-11-13": [makeTask({ id: "logged", text: "Видно в консоли", updatedAt: 500 })]
    });
    const response = await fetch(`${base}/api/state`, {
      method: "POST",
      headers,
      body: JSON.stringify(incoming)
    });
    assert.equal(response.status, 200);
    await waitForLog(() => serverLog.slice(mark).includes("принято"), 3000);
    const line = serverLog
      .slice(mark)
      .split(/\r?\n/)
      .find((row) => row.includes("принято"));
    assert.match(line, /дел 1/);
    assert.match(line, /настроек 0/);
  });

  await t.test("повторная отправка того же состояния — «изменений нет»", async () => {
    const mark = serverLog.length;
    const response = await fetch(`${base}/api/state`, {
      method: "POST",
      headers,
      body: JSON.stringify(body({}))
    });
    assert.equal(response.status, 200);
    await waitForLog(() => serverLog.slice(mark).includes("изменений нет"), 3000);
  });

  await t.test("отметка времени из будущего подрезается, но запись сохраняется", async () => {
    const future = Date.now() + 60 * 60 * 1000;
    const incoming = body(
      { "2026-11-11": [makeTask({ id: "future", text: "Сбитые часы", updatedAt: future })] },
      [],
      { updatedAt: future }
    );
    const response = await fetch(`${base}/api/state`, {
      method: "POST",
      headers,
      body: JSON.stringify(incoming)
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    const task = data.tasks["2026-11-11"].find((item) => item.id === "future");
    assert.ok(task, "задача с временем из будущего не должна пропасть");
    assert.equal(task.text, "Сбитые часы");
    const limit = Date.now() + 5 * 60 * 1000 + 1000;
    assert.ok(task.updatedAt <= limit, "updatedAt подрезан до серверного времени");
    assert.ok(data.settings.updatedAt <= limit, "settings.updatedAt подрезан");
  });

  await t.test("прошлое время не подрезается", async () => {
    const incoming = body({ "2026-11-12": [makeTask({ id: "past", updatedAt: 1000 })] });
    const response = await fetch(`${base}/api/state`, {
      method: "POST",
      headers,
      body: JSON.stringify(incoming)
    });
    const data = await response.json();
    const task = data.tasks["2026-11-12"].find((item) => item.id === "past");
    assert.equal(task.updatedAt, 1000);
  });

  await t.test("статика отдаётся, обход каталога закрыт", async () => {
    const response = await fetch(`${base}/`);
    if (fs.existsSync(path.join(ROOT, "www", "index.html"))) {
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.ok(html.includes("CachePixel"));
    } else {
      assert.equal(response.status, 404);
    }
    const escape = await fetch(`${base}/..%2f..%2fpackage.json`);
    assert.equal(escape.status, 403);
  });

  await t.test("CORS только для локальных источников", async () => {
    const allowed = await fetch(`${base}/api/state`, {
      headers: { ...headers, Origin: "http://localhost:5173" }
    });
    assert.equal(allowed.headers.get("access-control-allow-origin"), "http://localhost:5173");

    const denied = await fetch(`${base}/api/state`, {
      headers: { ...headers, Origin: "https://evil.example" }
    });
    assert.equal(denied.headers.get("access-control-allow-origin"), null);
  });

  await t.test("копии состояний хранятся по датам и не растут бесконечно", async () => {
    // Пишем пять раз: лимит копий задан SYNC_BACKUPS=3.
    for (let index = 0; index < 5; index += 1) {
      const state = body({ "2026-11-10": [makeTask({ text: `Задача ${index}`, updatedAt: 1000 + index })] });
      const response = await fetch(`${base}/api/state`, { method: "POST", headers, body: JSON.stringify(state) });
      assert.equal(response.status, 200);
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    const dir = path.join(dataDir, "backups");
    const files = fs.readdirSync(dir).filter((name) => name.endsWith(".json"));
    assert.equal(files.length, 3, `ожидалось 3 копии, найдено: ${files.join(", ")}`);
    assert.ok(files.every((name) => /^state-\d{8}-\d{6}-\d{3}\.json$/.test(name)), "имена копий датированы");
    for (const name of files) {
      const saved = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
      assert.equal(saved.version, 4, "копия должна быть валидным состоянием");
    }
    // Последняя прокручивающаяся копия на месте и содержит предыдущее состояние.
    const rolling = JSON.parse(fs.readFileSync(path.join(dataDir, "state.bak.json"), "utf8"));
    assert.equal(rolling.version, 4);
  });

  await t.test("повреждённый state.json поднимается из копии", async () => {
    const dir = path.join(dataDir, "backups");
    const files = fs.readdirSync(dir).filter((name) => name.endsWith(".json")).sort().reverse();
    assert.ok(files.length > 0, "нужна хотя бы одна копия для проверки восстановления");
    fs.writeFileSync(path.join(dataDir, "state.json"), "{ это не json");
    fs.writeFileSync(path.join(dataDir, "state.bak.json"), "{ и это тоже");

    // Читаем состояние только при запуске, поэтому поднимаем второй сервер
    // на том же каталоге данных.
    const secondPort = await freePort();
    const second = spawn(process.execPath, [path.join(ROOT, "sync-server", "server.js")], {
      env: {
        ...process.env,
        PORT: String(secondPort),
        HOST: "127.0.0.1",
        SYNC_TOKEN: TOKEN,
        SYNC_DATA_DIR: dataDir
      },
      stdio: ["ignore", "pipe", "pipe"]
    });
    t.after(() => second.kill());
    await waitForServer(second);

    const response = await fetch(`http://127.0.0.1:${secondPort}/api/state`, { headers });
    const data = await response.json();
    assert.ok(data.tasks["2026-11-10"], "состояние восстановлено из датированной копии");
  });

  await t.test("DELETE без кода подключения — 401", async () => {
    const response = await fetch(`${base}/api/state`, { method: "DELETE" });
    assert.equal(response.status, 401);
  });

  await t.test("DELETE с кодом стирает состояние и перезаписывает state.json", async () => {
    const response = await fetch(`${base}/api/state`, { method: "DELETE", headers });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.deepEqual(data.tasks, {});
    assert.deepEqual(data.series, []);
    const saved = JSON.parse(fs.readFileSync(path.join(dataDir, "state.json"), "utf8"));
    assert.equal(saved.version, 4);
    assert.deepEqual(saved.tasks, {});
    assert.deepEqual(saved.series, []);
  });
});

test("защита доступа к серверу синхронизации", async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "pixel-sync-guard-"));

  await t.test("код подключения генерируется длинным", async () => {
    const port = await freePort();
    const child = spawn(process.execPath, [path.join(ROOT, "sync-server", "server.js")], {
      env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", SYNC_DATA_DIR: dataDir },
      stdio: ["ignore", "pipe", "pipe"]
    });
    t.after(() => child.kill());
    await waitForServer(child);

    const saved = fs.readFileSync(path.join(dataDir, "token.txt"), "utf8").trim();
    assert.match(saved, /^[0-9a-f]{32}$/, "код — 16 байт в hex, а не 4");
  });

  await t.test("перебор кода запирает вход на минуту", async () => {
    const port = await freePort();
    const child = spawn(process.execPath, [path.join(ROOT, "sync-server", "server.js")], {
      env: {
        ...process.env,
        PORT: String(port),
        HOST: "127.0.0.1",
        SYNC_TOKEN: "a".repeat(32),
        SYNC_DATA_DIR: dataDir
      },
      stdio: ["ignore", "pipe", "pipe"]
    });
    t.after(() => child.kill());
    await waitForServer(child);

    const base = `http://127.0.0.1:${port}/api/state`;
    const wrong = { "X-Sync-Token": "b".repeat(32) };
    for (let i = 0; i < 10; i += 1) {
      const response = await fetch(base, { headers: wrong });
      assert.equal(response.status, 401, `попытка ${i + 1} отклонена как неверный код`);
    }

    const blocked = await fetch(base, { headers: wrong });
    assert.equal(blocked.status, 429, "после десяти промахов вход закрыт");

    const withGoodToken = await fetch(base, { headers: { "X-Sync-Token": "a".repeat(32) } });
    assert.equal(withGoodToken.status, 429, "запертый адрес не пропускает даже верный код");
  });
});

test("по умолчанию данные сервера живут вне папки проекта", async (t) => {
  const appData = fs.mkdtempSync(path.join(os.tmpdir(), "pixel-appdata-"));
  const port = await freePort();
  // SYNC_TOKEN не задаём намеренно: тогда сервер сам создаёт token.txt, и его
  // появление в новой папке — доказательство, что писать он стал туда.
  const child = spawn(process.execPath, [path.join(ROOT, "sync-server", "server.js")], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      LOCALAPPDATA: appData,
      XDG_DATA_HOME: appData
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  t.after(() => {
    child.kill();
    fs.rmSync(appData, { recursive: true, force: true });
  });
  await waitForServer(child);

  const expected = path.join(appData, "cachepixel-sync");
  assert.ok(
    fs.existsSync(path.join(expected, "token.txt")),
    `код подключения должен лежать в ${expected}, а не в папке проекта`
  );

  const saved = fs.readFileSync(path.join(expected, "token.txt"), "utf8").trim();
  const response = await fetch(`http://127.0.0.1:${port}/api/state`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Sync-Token": saved },
    body: JSON.stringify(body({ "2026-11-10": [makeTask({ text: "Вне проекта" })] }))
  });
  assert.equal(response.status, 200);
  assert.ok(fs.existsSync(path.join(expected, "state.json")), "состояние тоже пишется вне проекта");
});

// Владелец переименовал папку данных: прежние дела и код подключения должны
// переехать сами, иначе синхронизация «теряется» после обновления.
test("сервер переносит данные из папки прежнего бренда", async (t) => {
  const appData = fs.mkdtempSync(path.join(os.tmpdir(), "pixel-appdata-"));
  const legacy = path.join(appData, "pixel-calendar-2027-sync");
  fs.mkdirSync(legacy, { recursive: true });
  const state = JSON.stringify({
    version: 4,
    updatedAt: Date.now(),
    tasks: { "2026-11-10": [{ id: "legacy-1", text: "Дело из прежней папки", done: false, updatedAt: Date.now() }] },
    series: [],
    settings: {}
  });
  fs.writeFileSync(path.join(legacy, "state.json"), state, "utf8");
  fs.writeFileSync(path.join(legacy, "token.txt"), `${"c".repeat(32)}\n`, "utf8");

  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, "sync-server", "server.js")], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      LOCALAPPDATA: appData,
      XDG_DATA_HOME: appData
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  t.after(() => {
    child.kill();
    fs.rmSync(appData, { recursive: true, force: true });
  });
  await waitForServer(child);

  const next = path.join(appData, "cachepixel-sync");
  assert.equal(
    fs.readFileSync(path.join(next, "token.txt"), "utf8").trim(),
    "c".repeat(32),
    "код подключения переехал"
  );
  const response = await fetch(`http://127.0.0.1:${port}/api/state`, {
    headers: { "X-Sync-Token": "c".repeat(32) }
  });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.ok(
    payload.tasks["2026-11-10"].some((task) => task.text === "Дело из прежней папки"),
    "дела переехали"
  );
  assert.ok(fs.existsSync(path.join(legacy, "state.json")), "прежняя папка осталась на месте");
});
