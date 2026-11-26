// Снимки реального приложения в headless Chrome для сравнения шрифтов.
// Каждая колонка из preview/fonts/fonts.json перекрывает семейства приложения
// своими файлами и снимается на всех поверхностях в дневной и ночной теме.
//
// Шрифт ставится так же, как в продакшене: файлы копируются под origin в
// www/fontlab-fonts/<id>/, а в страницу добавляется <link rel=stylesheet
// href="/fontlab-column.css">. Вставлять <style> нельзя: CSP style-src 'self'
// его глушит, а data:URL шрифтов запрещён font-src 'self'. Применение шрифта
// доказывается замером ширины текста и попиксельной разницей с базой «сейчас».
//
// Usage: node tools/fontlab/shots.js [--surface id] [--font id] [--theme day] [--only-base] [--force]
//   (сначала npm run build:web)
"use strict";
const { spawn, spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..");
const WWW = path.join(ROOT, "www");
const FONTS_DIR = path.join(ROOT, "preview", "fonts");
const FONTS_JSON = path.join(FONTS_DIR, "fonts.json");
const SHOTS_DIR = path.join(FONTS_DIR, "shots");
const MANIFEST = path.join(FONTS_DIR, "manifest.json");
const DIFF_PY = path.join(__dirname, "diff.py");
const STORE_KEY = "cachepixel-v1";

// Имена служебных файлов под origin: постоянные, чтобы уборка не текла.
const SERVE_DIR = "fontlab-fonts";
const SERVE_CSS = "fontlab-column.css";

const VIEWPORT = { width: 1280, height: 900 };
const SAMPLE = "Выполнено 26 ноября 2026 ЯЫЬБЖШЩ";
const MIN_WIDTH_DELTA = 0.01; // 1% — минимальная разница ширины текста (главное доказательство)
// Порог попиксельной разницы намеренно низкий. Замена шрифта уже доказана
// замером ширины, а пиксели лишь отсекают действительно одинаковый снимок.
// Жёсткие 2% молча удаляли верные снимки столбцов, которые меняют только
// заголовки (pixelify) или мелочь в виджете (tiny5), — тут этого быть не должно.
const MIN_CHANGED = 0.001; // 0.1% — только чтобы поймать полностью идентичный кадр
const CHANGED_THRESHOLD = {};

// Элементы, где видно применение семейства: приложение и виджет.
const PROBES_APP = {
  "Pixelify Sans": [".view-tab"],
  "Tiny5": ["#periodTitle"],
  "Nunito": ["#quickAddInput"]
};
const PROBES_WIDGET = {
  "Pixelify Sans": [".widget-eyebrow"],
  "Tiny5": [".widget-day"],
  "Nunito": [".widget-title"]
};

// Колонке «сейчас» соответствуют живые семейства приложения.
const DEFAULT_FAMILIES = ["Pixelify Sans", "Tiny5"];

const SURFACES = [
  { id: "calendar", title: "Месяц", note: "Месяц целиком: сетка, числа и дела.", themes: ["day", "night"] },
  { id: "day-dialog", title: "Окно дня", note: "Список дел и форма добавления со временем и повтором.", themes: ["day", "night"] },
  { id: "settings", title: "Настройки", note: "Окно настроек от начала, с подписями и полями.", themes: ["day", "night"] },
  { id: "widget", title: "Виджет", note: "Экран виджета: дата, прогресс и дела на сегодня.", themes: ["day", "night"] },
  { id: "search", title: "Поиск", note: "Результаты поиска по слову «полить».", themes: ["day"] },
  { id: "toasts", title: "Тост отмены", note: "Отмена удаления поверх открытого окна дня.", themes: ["day", "night"] },
  { id: "misc", title: "Год и подпись", note: "Годовая сетка из 12 месяцев и подпись внизу.", themes: ["day"] }
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/snap/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    path.join(process.env.ProgramFiles || "", "Google/Chrome/Application/chrome.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "", "Google/Chrome/Application/chrome.exe"),
    path.join(process.env.LOCALAPPDATA || "", "Google/Chrome/Application/chrome.exe"),
    path.join(process.env.ProgramFiles || "", "Microsoft/Edge/Application/msedge.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "", "Microsoft/Edge/Application/msedge.exe")
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  throw new Error("Не нашёл Chrome/Edge для прогона");
}

async function freePort() {
  const net = require("net");
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitForHttp(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch (error) {
      // сервер ещё поднимается
    }
    await sleep(120);
  }
  throw new Error(`Не дождался ${url}`);
}

// Минимальный клиент CDP поверх встроенного в Node WebSocket.
class Cdp {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
        return;
      }
      const handlers = this.listeners.get(message.method) || [];
      for (const handler of handlers) handler(message.params);
    });
  }

  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", () => reject(new Error("CDP: соединение не открылось")), { once: true });
    });
    return new Cdp(socket);
  }

  on(method, handler) {
    const handlers = this.listeners.get(method) || [];
    handlers.push(handler);
    this.listeners.set(method, handlers);
  }

  send(method, params = {}) {
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || "Ошибка в expression");
    }
    return result.result.value;
  }

  async waitFor(expression, message, timeoutMs = 6000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await this.eval(expression)) return true;
      await sleep(80);
    }
    throw new Error(`Не дождался: ${message}`);
  }
}

/* ---------- разбор входа ---------- */

function readFontsJson() {
  const parsed = JSON.parse(fs.readFileSync(FONTS_JSON, "utf8"));
  const list = Array.isArray(parsed.fonts) ? parsed.fonts : (Array.isArray(parsed.columns) ? parsed.columns : []);
  const fonts = list.slice();
  if (!fonts.some((font) => font && font.id === "now")) {
    fonts.unshift({ id: "now", label: "Сейчас: как есть", kind: "base", apply: {}, files: [] });
  }
  return fonts;
}

// Карта apply { cssFamily: [repo-relative paths] } или null, если файлов нет.
// apply — источник истины; для кандидата без apply выводим замену двух
// пиксельных семейств из его files.
function applyForColumn(font) {
  if (font.apply && Object.keys(font.apply).length) return font.apply;
  if (font.kind !== "candidate") return {};
  const files = Array.isArray(font.files) ? font.files.slice() : [];
  if (!files.length) return null;
  return { "Pixelify Sans": files, "Tiny5": files };
}

// Вес в @font-face должен совпадать с собственным объявлением приложения:
// при равных дескрипторах побеждает последний лист (наш), при разных —
// точное совпадение веса уводит запрос к более узкой встроенной грани.
const FAMILY_WEIGHT = {
  "Pixelify Sans": "400 700",
  "Tiny5": "700",
  "Nunito": "400 800"
};

function mimeFor(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".ttf") return "truetype";
  if (ext === ".otf") return "opentype";
  return "woff2";
}

// Готовит файлы колонки под origin и собирает текст CSS (сам файл пишется
// перед прогоном колонки). Возвращает { cssPath, cssText, files, verifyFamilies }
// или { missing }.
function stageColumn(font, apply) {
  const missing = [];
  const sources = [];
  for (const [cssFamily, files] of Object.entries(apply)) {
    for (const rel of files) {
      const abs = path.join(ROOT, rel);
      if (!fs.existsSync(abs)) {
        missing.push(rel);
        continue;
      }
      sources.push({ cssFamily, abs, ext: path.extname(rel).toLowerCase(), format: mimeFor(rel) });
    }
  }
  if (missing.length) return { missing };

  const dirPath = path.join(WWW, SERVE_DIR, String(font.id).replace(/[^A-Za-z0-9_-]/g, "_"));
  fs.mkdirSync(dirPath, { recursive: true });
  const files = [];
  let css = "";
  sources.forEach((source, index) => {
    const name = `${index}${source.ext}`;
    const target = path.join(dirPath, name);
    fs.copyFileSync(source.abs, target);
    files.push(target);
    const url = `/${SERVE_DIR}/${path.basename(dirPath)}/${name}`;
    // @font-face с исходным именем семейства, без unicode-range и с тем же
    // весом, что у приложения: при равных дескрипторах побеждает поздний лист,
    // поэтому наш файл заменяет встроенный для всех символов.
    const weight = FAMILY_WEIGHT[source.cssFamily] || "400 700";
    css += `@font-face{font-family:"${source.cssFamily}";src:url("${url}") format("${source.format}");font-weight:${weight};font-style:normal;font-display:block;}\n`;
  });
  // Переменные приложения указываем на те же семейства: правило из позднего
  // листа перекрывает :root, а шрифт семейства берётся из нашего @font-face.
  const replaced = [...new Set(sources.map((source) => source.cssFamily))];
  const vars = [];
  if (replaced.includes("Pixelify Sans")) vars.push('--font-pixel:"Pixelify Sans",monospace !important');
  if (replaced.includes("Tiny5")) vars.push('--font-display:"Tiny5","Pixelify Sans",monospace !important');
  if (replaced.includes("Nunito")) vars.push('--font-body:"Nunito",sans-serif !important', '--font-num:"Nunito",sans-serif !important');
  if (vars.length) css += `html{${vars.join(";")};}\n`;

  const verifyFamilies = replaced.length ? replaced : DEFAULT_FAMILIES;
  return { cssPath: path.join(WWW, SERVE_CSS), cssText: css, files, verifyFamilies };
}

function cleanServed() {
  fs.rmSync(path.join(WWW, SERVE_DIR), { recursive: true, force: true });
  fs.rmSync(path.join(WWW, SERVE_CSS), { force: true });
}

/* ---------- данные хранилища ---------- */

function pad2(value) {
  return String(value).padStart(2, "0");
}

function buildStore(sky) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const iso = (day) => `${year}-${pad2(month + 1)}-${pad2(Math.min(day, daysInMonth))}`;
  const todayIso = `${year}-${pad2(month + 1)}-${pad2(now.getDate())}`;
  const stamp = Date.now();
  const texts = [
    "полить цветы в саду",
    "полить кактус",
    "Купить подарок бабушке и заехать за продуктами по длинному списку дел на выходные",
    "позвонить маме",
    "сдать отчёт",
    "записаться к врачу",
    "разобрать почту",
    "забрать посылку",
    "встреча с командой",
    "купить корм коту",
    "прочитать главу книги",
    "постирать шторы",
    "проверить баланс",
    "записать идеи"
  ];
  const days = [1, 2, 4, 7, 9, 11, 14, 16, 18, 21, 23, 25, 27, 28];
  const tasks = {};
  texts.forEach((text, i) => {
    const day = days[i % days.length];
    const dateIso = iso(day);
    if (dateIso === todayIso) return;
    const item = {
      id: `seed-${i}`,
      text,
      done: i === 4,
      createdAt: stamp,
      updatedAt: stamp,
      time: i % 3 === 0 ? "09:00" : null,
      remindAt: null
    };
    (tasks[dateIso] = tasks[dateIso] || []).push(item);
  });
  (tasks[todayIso] = tasks[todayIso] || []).push({
    id: "seed-today-1",
    text: "полить цветы у окна",
    done: false,
    createdAt: stamp,
    updatedAt: stamp,
    time: null,
    remindAt: null
  });
  (tasks[todayIso] = tasks[todayIso] || []).push({
    id: "seed-today-2",
    text: "забрать заказ из пункта выдачи вечером",
    done: true,
    createdAt: stamp,
    updatedAt: stamp,
    time: null,
    remindAt: null
  });
  return {
    version: 4,
    view: "month",
    tasks,
    series: [{
      id: "seed-series-1",
      text: "зарядка по утрам",
      freq: "daily",
      start: todayIso,
      end: null,
      time: "08:00",
      createdAt: stamp,
      updatedAt: stamp,
      exceptions: {}
    }],
    settings: {
      showHolidays: true,
      profile: "auto",
      density: "comfortable",
      motion: "off",
      dialogAnimation: "off",
      decor: true,
      sky,
      holiday: "auto",
      weekStart: 1,
      updateCheck: false,
      updatedAt: stamp
    }
  };
}

/* ---------- попиксельная разница ---------- */

function changedRatio(pathA, pathB) {
  if (!fs.existsSync(pathA) || !fs.existsSync(pathB)) return null;
  const run = spawnSync("python", [DIFF_PY, pathA, pathB], { encoding: "utf8" });
  if (run.error || run.status !== 0) return null;
  const match = String(run.stdout).match(/([\d.]+)%/);
  if (!match) return null;
  return Number(match[1]) / 100;
}

/* ---------- сценарий ---------- */

const args = process.argv.slice(2);
const filter = { surface: null, font: null, theme: null, onlyBase: false, force: false };
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === "--surface") filter.surface = args[++i];
  else if (arg === "--font") filter.font = args[++i];
  else if (arg === "--theme") filter.theme = args[++i];
  else if (arg === "--only-base") filter.onlyBase = true;
  else if (arg === "--force") filter.force = true;
  else if (arg.startsWith("--")) throw new Error(`Неизвестный ключ: ${arg}`);
}

(async () => {
  if (!fs.existsSync(path.join(WWW, "index.html"))) {
    console.error("сначала npm run build:web");
    process.exit(2);
  }

  const allFonts = readFontsJson();

  const columns = [];
  const skipped = [];
  for (const font of allFonts) {
    if (!font || !font.id) continue;
    if (filter.font && font.id !== filter.font) continue;
    if (filter.onlyBase && font.kind !== "base") continue;
    const apply = applyForColumn(font);
    if (apply === null) {
      skipped.push({ id: font.id, why: "не найдены файлы шрифта" });
      continue;
    }
    // Пустая карта apply — базовая колонка «сейчас»: файлы не готовим.
    if (!Object.keys(apply).length) {
      columns.push({ font, isBaseline: true, cssPath: null, cssText: "", files: [], verifyFamilies: DEFAULT_FAMILIES });
      continue;
    }
    const staged = stageColumn(font, apply);
    if (staged.missing) {
      skipped.push({ id: font.id, why: `нет файлов на диске: ${staged.missing.join(", ")}` });
      continue;
    }
    columns.push({ font, isBaseline: false, cssPath: staged.cssPath, cssText: staged.cssText, files: staged.files, verifyFamilies: staged.verifyFamilies });
  }
  cleanServed();
  // Заново раскладываем файлы всех колонок: уборка выше могла снести каталог.
  for (const column of columns) {
    if (column.isBaseline) continue;
    const apply = applyForColumn(column.font);
    const staged = stageColumn(column.font, apply);
    column.files = staged.files;
    column.cssPath = staged.cssPath;
    column.cssText = staged.cssText;
  }

  const surfaces = SURFACES.filter((surface) => !filter.surface || surface.id === filter.surface);
  const themes = filter.theme ? [filter.theme] : ["day", "night"];

  if (!columns.length) {
    console.error("Нет колонок для прогона.");
    for (const item of skipped) console.error(`  пропуск ${item.id}: ${item.why}`);
    process.exit(1);
  }

  fs.mkdirSync(SHOTS_DIR, { recursive: true });

  const serverPort = await freePort();
  const serverData = fs.mkdtempSync(path.join(os.tmpdir(), "pixel-fontlab-"));
  const server = spawn(process.execPath, [path.join(ROOT, "sync-server", "server.js")], {
    env: {
      ...process.env,
      PORT: String(serverPort),
      HOST: "127.0.0.1",
      SYNC_TOKEN: "fontlab-token",
      SYNC_DATA_DIR: serverData
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pixel-chrome-"));
  const chromePort = await freePort();
  const chrome = spawn(
    findChrome(),
    [
      "--headless=new",
      `--remote-debugging-port=${chromePort}`,
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu",
      "--hide-scrollbars",
      `--window-size=${VIEWPORT.width},${VIEWPORT.height}`,
      "about:blank"
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  );

  const BASE = `http://127.0.0.1:${serverPort}`;
  const shots = {};
  const failures = [];
  const surfaceNotes = {};
  const baselineWidths = { index: {}, widget: {} };
  let cdp = null;

  const evalJson = async (expr) => {
    const value = await cdp.eval(expr);
    return typeof value === "string" ? JSON.parse(value) : value;
  };

  const rectOf = (selector) => evalJson(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)});
    if (!node) return "null";
    const r = node.getBoundingClientRect();
    return JSON.stringify({ x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height });
  })()`);

  const settle = async () => {
    await cdp.eval(`new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))).then(() => true)`);
    await sleep(140);
  };

  // Добавляет <link rel=stylesheet href="/fontlab-column.css"> и ждёт его load.
  const injectSheet = async () => cdp.eval(`(async () => {
    document.querySelectorAll("link[data-fontlab]").forEach((node) => node.remove());
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "/${SERVE_CSS}?v=" + Date.now();
    link.dataset.fontlab = "1";
    const state = await new Promise((resolve) => {
      link.addEventListener("load", () => resolve("load"));
      link.addEventListener("error", () => resolve("error"));
      setTimeout(() => resolve("timeout"), 3000);
      document.head.appendChild(link);
    });
    if (state !== "load") return state;
    await document.fonts.ready;
    return state;
  })()`);

  // Замер ширины образца кириллицы в реальном кегле элемента-пробы.
  // Именно это доказывает, что шрифт семейства подменился, а не «check()».
  const measureWidths = async (families, probeMap) => evalJson(`(async () => {
    const families = ${JSON.stringify(families)};
    const probeMap = ${JSON.stringify(probeMap)};
    const sample = ${JSON.stringify(SAMPLE)};
    await document.fonts.ready;
    const ctx = document.createElement("canvas").getContext("2d");
    const out = {};
    for (const family of families) {
      const selector = (probeMap[family] || [])[0];
      const node = selector ? document.querySelector(selector) : null;
      const size = node ? parseFloat(getComputedStyle(node).fontSize) : 16;
      const weight = node ? getComputedStyle(node).fontWeight : "400";
      try { await document.fonts.load(weight + " " + size + 'px "' + family + '"', sample); } catch (error) {}
      ctx.font = weight + " " + size + 'px "' + family + '"';
      out[family] = { width: ctx.measureText(sample).width, size, weight, selector: selector || null };
    }
    return JSON.stringify(out);
  })()`);

  const openSurface = async (column, url, readyExpr, readyMsg, theme, probes) => {
    await cdp.eval(`localStorage.setItem(${JSON.stringify(STORE_KEY)}, ${JSON.stringify(JSON.stringify(buildStore(theme)))}); localStorage.removeItem("cachepixel-backup"); true`);
    await cdp.send("Page.navigate", { url });
    await cdp.waitFor(readyExpr, readyMsg);
    if (!column.isBaseline) {
      const state = await injectSheet();
      if (state !== "load") throw new Error(`лист колонки не загрузился (${state})`);
    }
    await cdp.eval(`document.documentElement.dataset.daytime = ${JSON.stringify(theme)}; true`);
    await sleep(80);
    void probes;
  };

  const storeHasTask = (text) => `(() => {
    const store = JSON.parse(localStorage.getItem(${JSON.stringify(STORE_KEY)}) || "{}");
    return Object.values(store.tasks || {}).some((list) => list.some((t) => t.text === ${JSON.stringify(text)} && !t.deletedAt));
  })()`;

  const addTask = async (text, time) => {
    await cdp.eval(`(() => {
      const input = document.querySelector("#taskInput");
      input.value = ${JSON.stringify(text)};
      input.dispatchEvent(new Event("input", { bubbles: true }));
      const timeField = document.querySelector("#taskTime");
      timeField.value = ${JSON.stringify(time || "")};
      timeField.dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector("#taskForm").requestSubmit();
      return true;
    })()`);
    await cdp.waitFor(storeHasTask(text), `дело «${text}» записалось`, 6000);
  };

  const openDay = async () => {
    const today = await cdp.eval(`(() => { const d = new Date(); const p = (v) => String(v).padStart(2, "0"); return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); })()`);
    await cdp.eval(`(() => { const cell = document.querySelector('.day-cell[data-date="' + ${JSON.stringify(today)} + '"]'); if (cell) cell.click(); return true; })()`);
    await cdp.waitFor(`document.querySelector("#dayDialog").open === true`, "окно дня открылось");
    return today;
  };

  const clickDelete = (text) => cdp.eval(`(() => {
    const row = [...document.querySelectorAll("#taskList .task-item")].find((node) => node.textContent.includes(${JSON.stringify(text)}));
    if (row) row.querySelector('[data-action="delete"]').click();
    return true;
  })()`);

  const toastVisible = () => cdp.eval(`(() => { const b = document.querySelector("#toastAction"); return Boolean(b) && !b.hidden; })()`);

  const openYear = async () => {
    await cdp.eval(`(() => { const tab = document.querySelector('.view-tab[data-view="year"]'); if (tab) tab.click(); return true; })()`);
    await cdp.waitFor(`document.querySelectorAll(".mini-month").length === 12`, "годовая сетка из 12 месяцев");
  };

  const closeDialogs = () => cdp.eval(`(() => { document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close()); return true; })()`);

  const fail = (surface, font, theme, reason) => {
    failures.push({ surface, font, theme, reason });
    console.error(`  ошибка ${font}/${surface}/${theme}: ${reason}`);
  };

  // Перед снимком: замер ширины против базы. Возвращает замеры или бросает.
  // Достаточно, чтобы изменился хотя бы один применённый семейство-файл:
  // колонка может намеренно оставить одно семейство прежним (напр. tiny5→tiny5).
  const verifyWidths = async (column, pageType, probeMap) => {
    const measured = await measureWidths(column.verifyFamilies, probeMap);
    const base = baselineWidths[pageType] || {};
    const widths = {};
    let changed = 0;
    const problems = [];
    for (const family of Object.keys(measured)) {
      const actual = measured[family].width;
      const reference = base[family] ? base[family].width : undefined;
      if (reference === undefined) {
        widths[family] = { actual, baseline: null, deltaPercent: null };
        continue;
      }
      const delta = reference ? Math.abs(actual - reference) / reference : 0;
      widths[family] = { actual, baseline: reference, deltaPercent: Number((delta * 100).toFixed(2)) };
      if (delta > MIN_WIDTH_DELTA) changed += 1;
      else problems.push(`${family}: ${actual.toFixed(2)} против ${reference.toFixed(2)}`);
    }
    if (!changed) {
      const error = new Error(`ширина текста не изменилась (${problems.join("; ")})`);
      error.widths = widths;
      throw error;
    }
    return widths;
  };

  const capture = async (surfaceId, fontId, theme, clip, meta) => {
    const params = { format: "png" };
    if (clip) {
      params.clip = { x: clip.x, y: clip.y, width: clip.width, height: clip.height, scale: 1 };
      params.captureBeyondViewport = true;
    }
    const result = await cdp.send("Page.captureScreenshot", params);
    const buffer = Buffer.from(result.data, "base64");
    const file = `${surfaceId}__${fontId}__${theme}.png`;
    const target = path.join(SHOTS_DIR, file);
    fs.writeFileSync(target, buffer);
    const dims = readPngSize(buffer) || { width: Math.round(clip ? clip.width : VIEWPORT.width), height: Math.round(clip ? clip.height : VIEWPORT.height) };

    const entry = { path: `shots/${file}`, width: dims.width, height: dims.height };
    if (meta && meta.baseline) {
      entry.baseline = true;
    } else if (meta && meta.widths) {
      entry.widths = meta.widths;
      const baselinePath = path.join(SHOTS_DIR, `${surfaceId}__now__${theme}.png`);
      const ratio = changedRatio(baselinePath, target);
      if (ratio === null) {
        entry.changedPercent = null;
        surfaceNotes[`${surfaceId}:changed`] = "нет базового снимка для сравнения пикселей";
      } else {
        entry.changedPercent = Number((ratio * 100).toFixed(2));
        const bar = CHANGED_THRESHOLD[surfaceId] || MIN_CHANGED;
        if (ratio < bar) {
          fs.rmSync(target, { force: true });
          throw new Error(`снимок почти не отличается от «сейчас»: ${entry.changedPercent}% < ${(bar * 100).toFixed(1)}%`);
        }
      }
    }
    shots[`${surfaceId}__${fontId}__${theme}`] = entry;
    console.log(`  снимок ${file} (${dims.width}x${dims.height}${entry.changedPercent != null ? `, ${entry.changedPercent}% отличий` : ""})`);
  };

  try {
    await waitForHttp(`${BASE}/index.html`);
    await waitForHttp(`http://127.0.0.1:${chromePort}/json/version`);
    const targets = await (await fetch(`http://127.0.0.1:${chromePort}/json/list`)).json();
    const page = targets.find((target) => target.type === "page" && target.webSocketDebuggerUrl);
    if (!page) throw new Error("Chrome не отдал вкладку для подключения");
    cdp = await Cdp.connect(page.webSocketDebuggerUrl);
    cdp.on("Page.javascriptDialogOpening", async () => {
      try { await cdp.send("Page.handleJavaScriptDialog", { accept: true }); } catch (error) { /* нет диалога */ }
    });

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: VIEWPORT.width,
      height: VIEWPORT.height,
      deviceScaleFactor: 1,
      mobile: false
    });

    // Стартовая загрузка: origin для localStorage, снятие service worker.
    await cdp.send("Page.navigate", { url: `${BASE}/index.html` });
    await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "приложение стартовало");
    await cdp.eval(`(async () => { try { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map((reg) => reg.unregister())); } catch (error) {} return true; })()`);

    // Базовая линия ширины: без листа колонки, живые семейства приложения.
    await cdp.eval(`localStorage.setItem(${JSON.stringify(STORE_KEY)}, ${JSON.stringify(JSON.stringify(buildStore("day")))}); true`);
    await cdp.send("Page.navigate", { url: `${BASE}/index.html` });
    await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "сетка для базовой ширины");
    await cdp.eval(`document.documentElement.dataset.daytime = "day"; true`);
    baselineWidths.index = await measureWidths(DEFAULT_FAMILIES, PROBES_APP);
    await cdp.send("Page.navigate", { url: `${BASE}/widget.html` });
    await cdp.waitFor(`!!document.getElementById("widgetTasks") && document.getElementById("widgetDay").textContent.trim().length > 0`, "виджет для базовой ширины");
    baselineWidths.widget = await measureWidths(DEFAULT_FAMILIES, PROBES_WIDGET);

    for (const column of columns) {
      // Один постоянный CSS-файл: перед колонкой перезаписываем под неё,
      // чтобы следующая не унаследовала чужой шрифт.
      if (!column.isBaseline && column.cssText) fs.writeFileSync(column.cssPath, column.cssText);
      for (const theme of themes) {
        for (const surface of surfaces) {
          if (!surface.themes.includes(theme)) continue;
          const key = `${surface.id}__${column.font.id}__${theme}`;
          const file = path.join(SHOTS_DIR, `${key}.png`);
          if (!filter.force && fs.existsSync(file) && !column.isBaseline) {
            const stamp = fs.statSync(file).mtimeMs;
            const newest = column.files.reduce((best, item) => Math.max(best, fs.existsSync(item) ? fs.statSync(item).mtimeMs : 0), 0);
            if (stamp > newest) {
              console.log(`${column.font.id} / ${surface.id} / ${theme}: уже есть, пропуск`);
              const buffer = fs.readFileSync(file);
              const dims = readPngSize(buffer) || { width: 0, height: 0 };
              shots[key] = { path: `shots/${key}.png`, width: dims.width, height: dims.height };
              continue;
            }
          }
          console.log(`${column.font.id} / ${surface.id} / ${theme}`);
          const isWidget = surface.id === "widget";
          const probes = isWidget ? PROBES_WIDGET : PROBES_APP;
          const pageType = isWidget ? "widget" : "index";
          try {
            if (isWidget) {
              await openSurface(column, `${BASE}/widget.html`,
                `!!document.getElementById("widgetTasks") && document.getElementById("widgetDay").textContent.trim().length > 0`,
                "виджет отрисовался", theme, probes);
              const widths = column.isBaseline ? null : await verifyWidths(column, pageType, probes);
              await settle();
              await capture("widget", column.font.id, theme, await rectOf(".widget-shell"),
                column.isBaseline ? { baseline: true } : { widths });
              continue;
            }

            await openSurface(column, `${BASE}/index.html`,
              `document.querySelectorAll(".day-cell").length >= 28`, "сетка месяца", theme, probes);

            if (surface.id === "calendar") {
              const widths = column.isBaseline ? null : await verifyWidths(column, pageType, probes);
              await settle();
              await capture("calendar", column.font.id, theme, { x: 0, y: 0, ...VIEWPORT },
                column.isBaseline ? { baseline: true } : { widths });
            } else if (surface.id === "day-dialog") {
              await openDay();
              await addTask("позвонить врачу ровно в полдень", "09:30");
              await addTask("Купить большой подарок бабушке и заехать за продуктами по длинному списку дел на выходные");
              await addTask("сделано заранее");
              await cdp.eval(`(() => {
                const row = [...document.querySelectorAll("#taskList .task-item")].find((node) => node.textContent.includes("сделано заранее"));
                if (row) row.querySelector(".task-check").click();
                return true;
              })()`);
              await cdp.waitFor(`(() => { const store = JSON.parse(localStorage.getItem(${JSON.stringify(STORE_KEY)}) || "{}"); return Object.values(store.tasks || {}).some((list) => list.some((t) => t.text === "сделано заранее" && t.done)); })()`, "отметка выполнено");
              const widths = column.isBaseline ? null : await verifyWidths(column, pageType, probes);
              await settle();
              await capture("day-dialog", column.font.id, theme, await rectOf("#dayDialog"),
                column.isBaseline ? { baseline: true } : { widths });
            } else if (surface.id === "settings") {
              await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
              await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "настройки открылись");
              await cdp.eval(`(() => { const body = document.querySelector("#settingsDialog .settings-body"); if (body) body.scrollTop = 0; return true; })()`);
              const widths = column.isBaseline ? null : await verifyWidths(column, pageType, probes);
              await settle();
              await capture("settings", column.font.id, theme, await rectOf("#settingsDialog"),
                column.isBaseline ? { baseline: true } : { widths });
            } else if (surface.id === "search") {
              await cdp.eval(`document.querySelector("#searchBtn").click(); true`);
              await cdp.waitFor(`document.querySelector("#searchDialog").open === true`, "поиск открылся");
              await cdp.eval(`(() => { const input = document.querySelector("#searchInput"); input.value = "полить"; input.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
              await cdp.waitFor(`document.querySelectorAll("#searchResults .search-result").length >= 2`, "нашлись два дела со словом «полить»");
              const dates = await cdp.eval(`JSON.stringify([...new Set([...document.querySelectorAll("#searchResults .search-result")].map((node) => node.dataset.date))])`);
              if (JSON.parse(dates).length < 2) throw new Error("результаты поиска не на разных датах");
              const widths = column.isBaseline ? null : await verifyWidths(column, pageType, probes);
              await settle();
              await capture("search", column.font.id, theme, await rectOf("#searchDialog"),
                column.isBaseline ? { baseline: true } : { widths });
            } else if (surface.id === "toasts") {
              await openDay();
              await addTask("дело на удаление", "");
              await clickDelete("дело на удаление");
              let withDialog = false;
              try {
                await cdp.waitFor(`(() => { const b = document.querySelector("#toastAction"); return Boolean(b) && !b.hidden; })()`, "тост отмены виден", 2500);
                withDialog = true;
              } catch (error) {
                withDialog = false;
              }
              if (!withDialog) {
                await closeDialogs();
                try {
                  await cdp.waitFor(`(() => { const b = document.querySelector("#toastAction"); return Boolean(b) && !b.hidden; })()`, "тост в теле страницы", 2500);
                } catch (error) {
                  // тост всё равно снимем: он мог ещё не появиться
                }
                surfaceNotes.toasts = "тост снят в теле страницы: поверх открытого окна дня в этой сборке не показался";
              }
              if (!(await toastVisible())) throw new Error("тост отмены не появился");
              const widths = column.isBaseline ? null : await verifyWidths(column, pageType, probes);
              await settle();
              await capture("toasts", column.font.id, theme, { x: 0, y: 0, ...VIEWPORT },
                column.isBaseline ? { baseline: true } : { widths });
            } else if (surface.id === "misc") {
              await openYear();
              const widths = column.isBaseline ? null : await verifyWidths(column, pageType, probes);
              await settle();
              await capture("misc", column.font.id, theme, { x: 0, y: 0, ...VIEWPORT },
                column.isBaseline ? { baseline: true } : { widths });
            }
          } catch (error) {
            fail(surface.id, column.font.id, theme, error.message);
          }
          await closeDialogs();
        }
      }
    }
  } finally {
    // Chrome надо погасить и дождаться выхода, иначе профиль не удаляется (EPERM).
    if (cdp) {
      try { await cdp.send("Browser.close"); } catch (error) { /* закрывается */ }
    }
    await new Promise((resolve) => {
      let settled = false;
      const done = () => { if (!settled) { settled = true; resolve(); } };
      chrome.once("exit", done);
      setTimeout(done, 3000);
    });
    try { chrome.kill(); } catch (error) { /* уже закрыт */ }
    await new Promise((resolve) => {
      if (chrome.exitCode !== null) return resolve();
      chrome.once("exit", resolve);
      setTimeout(resolve, 2000);
    });
    server.kill();
    cleanServed();
    for (const dir of [profile, serverData]) {
      try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (error) { /* профиль занят — не критично */ }
    }
  }

  // Манифест: не затираем посторонние ключи (например, notes).
  let existing = {};
  try {
    existing = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  } catch (error) {
    existing = {};
  }
  const existingNotes = existing.notes && typeof existing.notes === "object" && !Array.isArray(existing.notes)
    ? existing.notes
    : {};
  // Старые записи о снимках, которых больше нет на диске (удалён провал),
  // в манифест не переносим: он не должен обещать несуществующий файл.
  const carriedShots = {};
  for (const [key, entry] of Object.entries(existing.shots || {})) {
    const rel = entry && typeof entry.path === "string" ? entry.path : `shots/${key}.png`;
    if (fs.existsSync(path.join(FONTS_DIR, rel))) carriedShots[key] = entry;
  }
  const manifest = {
    generatedAt: new Date().toISOString(),
    surfaces: SURFACES.map((surface) => ({
      id: surface.id,
      title: surface.title,
      note: surface.note,
      themes: surface.themes
    })),
    fonts: allFonts.filter((font) => font && font.id).map((font) => ({
      id: font.id,
      label: font.label || font.id,
      license: font.license || "",
      kind: font.kind || "base",
      note: font.note || ""
    })),
    themes: ["day", "night"],
    baselineWidths,
    shots: { ...carriedShots, ...shots },
    failures
  };
  const notes = { ...existingNotes, ...surfaceNotes };
  if (Object.keys(notes).length) manifest.notes = notes;
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");

  const count = Object.keys(shots).length;
  console.log(`\nСнимков записано: ${count}`);
  if (skipped.length) {
    console.log("Пропущенные колонки:");
    for (const item of skipped) console.log(`  ${item.id}: ${item.why}`);
  }
  if (failures.length) {
    console.log(`Провалы (${failures.length}):`);
    console.log(JSON.stringify(failures, null, 2));
  }
  if (!count) process.exit(1);
})().catch((error) => {
  console.error(`Прогон упал: ${error.message}`);
  process.exit(1);
});

// Размеры PNG из заголовка IHDR — дешевле, чем декодировать всё.
function readPngSize(buffer) {
  if (buffer.length < 24 || buffer.readUInt32BE(0) !== 0x89504e47) return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}
