#!/usr/bin/env node
// Домашний сервер синхронизации: статика www/ + API обмена состоянием.
// Без зависимостей. Запуск: npm run sync
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { mergeStates, migrateState, pruneTombstones } = require("../sync.js");

const ROOT = path.resolve(__dirname, "..");
const WWW = path.join(ROOT, "www");
// Дела не должны уезжать вместе с папкой проекта (копирование/архив/перенос каталога),
// поэтому по умолчанию состояние живёт в пользовательских данных ОС.
// Прежнее место (sync-server/data) подхватывается при первом запуске и копируется сюда.
function defaultDataDir() {
  const home = os.homedir();
  if (process.platform === "win32") {
    return path.join(process.env.LOCALAPPDATA || path.join(home, "AppData", "Local"), "cachepixel-sync");
  }
  if (process.platform === "darwin") {
    return path.join(home, "Library", "Application Support", "cachepixel-sync");
  }
  return path.join(process.env.XDG_DATA_HOME || path.join(home, ".local", "share"), "cachepixel-sync");
}

// Прежнее место в пользовательских данных: оттуда данные переезжают при первом запуске.
function legacyUserDataDir() {
  const home = os.homedir();
  if (process.platform === "win32") {
    return path.join(process.env.LOCALAPPDATA || path.join(home, "AppData", "Local"), "pixel-calendar-2027-sync");
  }
  if (process.platform === "darwin") {
    return path.join(home, "Library", "Application Support", "pixel-calendar-2027-sync");
  }
  return path.join(process.env.XDG_DATA_HOME || path.join(home, ".local", "share"), "pixel-calendar-2027-sync");
}

const LEGACY_DATA_DIR = path.join(ROOT, "data");
const LEGACY_USER_DIR = legacyUserDataDir();
const DATA_DIR = process.env.SYNC_DATA_DIR
  ? path.resolve(process.env.SYNC_DATA_DIR)
  : defaultDataDir();
const STATE_FILE = path.join(DATA_DIR, "state.json");
const BACKUP_FILE = path.join(DATA_DIR, "state.bak.json");
const BACKUP_DIR = path.join(DATA_DIR, "backups");
const BACKUP_KEEP = Number(process.env.SYNC_BACKUPS) > 0 ? Number(process.env.SYNC_BACKUPS) : 14;
const TOKEN_FILE = path.join(DATA_DIR, "token.txt");
const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || "0.0.0.0";
const MAX_BODY = 2 * 1024 * 1024;

// LWW идёт по клиентским часам, поэтому сбитое время на телефоне перезаписывало бы
// свежие правки с ПК. Отметки «из будущего» больше чем на 5 минут подрезаем до now.
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

function timeMs(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

// Возвращает { state, cut }: сколько отметок подрезано — чтобы это было видно в консоли.
function clampFutureState(state, now) {
  const limit = now + MAX_FUTURE_SKEW_MS;
  let cut = 0;
  const fix = (item) => {
    if (item && timeMs(item.updatedAt) > limit) {
      item.updatedAt = Math.floor(now);
      cut += 1;
    }
  };
  if (!state || typeof state !== "object") return { state, cut: 0 };
  if (state.tasks && typeof state.tasks === "object") {
    Object.keys(state.tasks).forEach((iso) => {
      if (Array.isArray(state.tasks[iso])) state.tasks[iso].forEach(fix);
    });
  }
  if (Array.isArray(state.series)) state.series.forEach(fix);
  fix(state.settings);
  return { state, cut };
}
// clampFutureState меняет переданный объект на месте: вызывающий уже держит свежую копию.

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".ics": "text/calendar; charset=utf-8"
};

function loadToken() {
  if (process.env.SYNC_TOKEN) return process.env.SYNC_TOKEN;
  try {
    const saved = fs.readFileSync(TOKEN_FILE, "utf8").trim();
    // Старый 8-символьный код (до 0.12.4) короче 32 hex: меняем его на полноценный,
    // иначе фикс безопасности не доезжает до уже настроенных установок.
    if (saved.length >= 32) return saved;
    if (saved) console.log("Код подключения короче 32 знаков — заменяю на новый (введите его в приложении заново).");
  } catch (error) {
    // файла ещё нет — создадим ниже
  }
  const token = crypto.randomBytes(16).toString("hex");
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(TOKEN_FILE, `${token}\n`, { mode: 0o600 });
  return token;
}

// Сравнение кода подключения побайтово: обычное === завершается на первом
// несовпавшем символе и по времени ответа выдаёт, сколько символов угадано.
function tokensMatch(candidate, expected) {
  const left = Buffer.from(String(candidate || ""), "utf8");
  const right = Buffer.from(String(expected || ""), "utf8");
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

// Простейшая защита от перебора кода: после AUTH_MAX_FAILURES промахов с одного
// адреса вход закрывается на AUTH_LOCK_MS. Держим только неудачные попытки.
const AUTH_MAX_FAILURES = 10;
const AUTH_LOCK_MS = 60 * 1000;
const authFailures = new Map();

function authLocked(ip) {
  const entry = authFailures.get(ip);
  if (!entry) return false;
  if (Date.now() - entry.last > AUTH_LOCK_MS) {
    authFailures.delete(ip);
    return false;
  }
  return entry.count >= AUTH_MAX_FAILURES;
}

function noteAuthFailure(ip) {
  const entry = authFailures.get(ip);
  const now = Date.now();
  if (!entry || now - entry.last > AUTH_LOCK_MS) {
    authFailures.set(ip, { count: 1, last: now });
    return;
  }
  entry.count += 1;
  entry.last = now;
}

function loadState() {
  for (const file of stateCandidates()) {
    try {
      return migrateState(JSON.parse(fs.readFileSync(file, "utf8")));
    } catch (error) {
      // пробуем следующий файл
    }
  }
  return migrateState({});
}

// Основной файл, затем последняя копия, затем датированные копии от новых к старым.
function stateCandidates() {
  const list = [STATE_FILE, BACKUP_FILE];
  try {
    const dated = fs.readdirSync(BACKUP_DIR)
      .filter((name) => /^state-\d{8}-\d{6}-\d{3}\.json$/.test(name))
      .sort()
      .reverse()
      .slice(0, 5);
    for (const name of dated) list.push(path.join(BACKUP_DIR, name));
  } catch (error) {
    // каталога копий ещё нет
  }
  return list;
}

// Первый запуск после смены места хранения: копируем состояние и код подключения
// из прежней папки пользовательских данных, а если её нет — из папки проекта.
// Копия, а не перенос — если что-то пойдёт не так, исходные файлы остаются на месте.
function adoptLegacyData() {
  if (process.env.SYNC_DATA_DIR) return;
  if (fs.existsSync(STATE_FILE) || fs.existsSync(TOKEN_FILE)) return;
  const names = ["state.json", "state.bak.json", "token.txt"];
  const sources = [
    { dir: LEGACY_USER_DIR, label: "пользовательских данных" },
    { dir: LEGACY_DATA_DIR, label: "папки проекта" }
  ];
  const source = sources.find((item) => names.some((name) => fs.existsSync(path.join(item.dir, name))));
  if (!source) return;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  names.forEach((name) => {
    const from = path.join(source.dir, name);
    const to = path.join(DATA_DIR, name);
    if (fs.existsSync(from) && !fs.existsSync(to)) fs.copyFileSync(from, to);
  });
  const legacyBackups = path.join(source.dir, "backups");
  if (fs.existsSync(legacyBackups)) {
    fs.cpSync(legacyBackups, BACKUP_DIR, { recursive: true, force: false, errorOnExist: false });
  }
  console.log(`Данные перенесены из ${source.label}: ${source.dir} → ${DATA_DIR}`);
}

adoptLegacyData();
const token = loadToken();
let serverState = loadState();

// Копия перед каждой записью: state.bak.json (последнее состояние) плюс
// датированные копии в backups/, чтобы неудачное слияние не затёрло единственный файл.
function rotateBackup() {
  if (!fs.existsSync(STATE_FILE)) return;
  fs.copyFileSync(STATE_FILE, BACKUP_FILE);
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 23).replace(/[-:]/g, "").replace("T", "-").replace(".", "-");
  fs.copyFileSync(STATE_FILE, path.join(BACKUP_DIR, `state-${stamp}.json`));
  const saved = fs.readdirSync(BACKUP_DIR)
    .filter((name) => /^state-\d{8}-\d{6}-\d{3}\.json$/.test(name))
    .sort();
  for (const name of saved.slice(0, Math.max(0, saved.length - BACKUP_KEEP))) {
    fs.rmSync(path.join(BACKUP_DIR, name), { force: true });
  }
}

function persist(next) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const pruned = pruneTombstones(next, Date.now());
  if (pruned > 0) console.log(`Синхронизация: убрано ${pruned} старых могил`);
  try {
    rotateBackup();
  } catch (error) {
    console.warn("Не удалось сделать резервную копию:", error.message);
  }
  const temp = `${STATE_FILE}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(next));
  fs.renameSync(temp, STATE_FILE);
  serverState = next;
}

// extra — то, что относится только к текущему обмену (сколько пришло и ушло).
// В обычной выдаче его нет: GET и DELETE отдают состояние без дельты.
function publicState(extra) {
  const state = {
    serverTime: Date.now(),
    tasks: serverState.tasks,
    series: serverState.series,
    settings: serverState.settings
  };
  return extra ? { ...state, ...extra } : state;
}

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (!origin) return;
  let allowed = origin === "null" || origin === "https://localhost";
  try {
    const parsed = new URL(origin);
    allowed = allowed || parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  } catch (error) {
    allowed = false;
  }
  if (!allowed) return;
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Sync-Token");
  res.setHeader("Access-Control-Max-Age", "600");
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function readBody(req, callback) {
  const chunks = [];
  let size = 0;
  req.on("data", (chunk) => {
    size += chunk.length;
    if (size > MAX_BODY) {
      callback(new Error("Слишком большое тело запроса"));
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  req.on("end", () => callback(null, Buffer.concat(chunks).toString("utf8")));
  req.on("error", (error) => callback(error));
}

// Что изменилось после слияния — чтобы «тихо перезаписало 300 задач» было видно
// в консоли сервера сразу, а не выяснялось по пропавшим делам.
function recordVersions(state) {
  const versions = new Map();
  const tasks = (state && state.tasks) || {};
  Object.keys(tasks).forEach((iso) => {
    (tasks[iso] || []).forEach((task) => {
      if (task && task.id) {
        versions.set(`t:${task.id}`, {
          updatedAt: Number(task.updatedAt) || 0,
          deleted: Boolean(task.deletedAt)
        });
      }
    });
  });
  ((state && state.series) || []).forEach((series) => {
    if (series && series.id) {
      versions.set(`s:${series.id}`, {
        updatedAt: Number(series.updatedAt) || 0,
        deleted: Boolean(series.deletedAt)
      });
    }
  });
  versions.set("settings", {
    updatedAt: Number(state && state.settings && state.settings.updatedAt) || 0,
    deleted: false
  });
  return versions;
}

function countChanges(before, after) {
  const old = recordVersions(before);
  const next = recordVersions(after);
  const changes = { tasks: 0, series: 0, settings: 0, deleted: 0 };
  next.forEach((entry, key) => {
    const previous = old.get(key);
    if (previous && previous.updatedAt === entry.updatedAt) return;
    if (key === "settings") changes.settings += 1;
    else if (key.startsWith("s:")) changes.series += 1;
    else changes.tasks += 1;
    if (entry.deleted) changes.deleted += 1;
  });
  return changes;
}

function handleApi(req, res) {
  const ip = (req.socket && req.socket.remoteAddress) || "unknown";
  if (authLocked(ip)) {
    sendJson(res, 429, { error: "Слишком много попыток. Подождите минуту." });
    return;
  }
  if (!tokensMatch(req.headers["x-sync-token"], token)) {
    noteAuthFailure(ip);
    sendJson(res, 401, { error: "Неверный код подключения" });
    return;
  }
  authFailures.delete(ip);

  if (req.method === "GET") {
    sendJson(res, 200, publicState());
    return;
  }

  if (req.method === "DELETE") {
    // Полное стирание серверной копии: клиент удаляет данные и у себя.
    try {
      persist(migrateState({}));
    } catch (writeError) {
      console.error("Не удалось сохранить состояние:", writeError.message);
      sendJson(res, 500, { error: "Не удалось сохранить состояние" });
      return;
    }
    sendJson(res, 200, publicState());
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Метод не поддерживается" });
    return;
  }

  readBody(req, (error, body) => {
    if (error) {
      sendJson(res, 413, { error: error.message });
      return;
    }
    let incoming;
    try {
      incoming = migrateState(JSON.parse(body));
    } catch (parseError) {
      sendJson(res, 400, { error: "Некорректный JSON" });
      return;
    }
    const clamped = clampFutureState(incoming, Date.now());
    if (clamped.cut > 0) {
      console.warn(`Синхронизация: подрезано ${clamped.cut} отметок времени из будущего`);
    }
    const merged = mergeStates(serverState, clamped.state);
    // Две дельты вместо одной: человеку нужно видеть не только «что сервер принял»,
    // но и «что он отдал» — иначе ручной синк молчит о том, что подтянулось с ПК.
    const changes = countChanges(serverState, merged);
    const downloaded = countChanges(clamped.state, merged);
    if (changes.tasks || changes.series || changes.settings) {
      const deleted = changes.deleted ? `, из них удалений ${changes.deleted}` : "";
      console.log(
        `Синхронизация: принято — дел ${changes.tasks}${deleted}, ` +
          `серий ${changes.series}, настроек ${changes.settings}`
      );
    } else {
      console.log("Синхронизация: изменений нет");
    }
    try {
      persist(merged);
    } catch (writeError) {
      console.error("Не удалось сохранить состояние:", writeError.message);
      sendJson(res, 500, { error: "Не удалось сохранить состояние" });
      return;
    }
    sendJson(res, 200, publicState({ changes: { up: changes, down: downloaded } }));
  });
}

function serveStatic(req, res) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch (error) {
    res.writeHead(400).end("Bad request");
    return;
  }
  if (pathname.endsWith("/")) pathname += "index.html";
  const file = path.normalize(path.join(WWW, pathname));
  if (file !== WWW && !file.startsWith(WWW + path.sep)) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  fs.readFile(file, (error, data) => {
    if (error) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Не найдено");
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Content-Length": data.length,
      "Cache-Control": "no-cache"
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  applyCors(req, res);
  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }
  const pathname = (req.url || "").split("?")[0];
  if (pathname === "/api/state") {
    handleApi(req, res);
    return;
  }
  if (pathname.startsWith("/api/")) {
    sendJson(res, 404, { error: "Неизвестный метод API" });
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405).end("Method not allowed");
    return;
  }
  serveStatic(req, res);
});

function lanAddresses() {
  const result = [];
  Object.values(os.networkInterfaces()).forEach((list) => {
    (list || []).forEach((item) => {
      if (item.family === "IPv4" && !item.internal) result.push(item.address);
    });
  });
  return result;
}

if (!fs.existsSync(path.join(WWW, "index.html"))) {
  console.warn("Внимание: www/index.html не найден. Сначала выполните npm run build:web.");
}

server.listen(PORT, HOST, () => {
  console.log("");
  console.log("  CachePixel · сервер синхронизации");
  console.log(`  Локально:  http://localhost:${PORT}`);
  lanAddresses().forEach((address) => {
    console.log(`  В сети:    http://${address}:${PORT}`);
  });
  console.log(`  Код подключения: ${token}`);
  console.log(`  Данные: ${STATE_FILE}`);
  console.log(`  Копии:  ${BACKUP_DIR} (до ${BACKUP_KEEP} шт.)`);
  console.log("");
  console.log("  Оставьте окно открытым. Остановить — Ctrl+C.");
  console.log("");
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`Порт ${PORT} занят. Закройте другой сервер или задайте PORT.`);
  } else {
    console.error("Ошибка сервера:", error.message);
  }
  process.exit(1);
});
