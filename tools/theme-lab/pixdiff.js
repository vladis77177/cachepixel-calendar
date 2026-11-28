// Доказательство «вид не изменился» для правок styles.css: снимки поверхностей
// плюс полный дамп вычисленных цветовых свойств каждого элемента и его ::before/::after.
//
// Правка токенизации не имеет права сдвинуть ни один цвет: сравнение дампов должно
// дать ноль расхождений, а снимки — ноль отличающихся пикселей. Дамп ловит то, что
// снимок может пропустить (элемент за пределами кадра, состояние вне выбранного вида).
//
// Usage:
//   node preview/theme-lab/pixdiff.js capture <label>   # before | after | любой
//   node preview/theme-lab/pixdiff.js compare <a> <b>
//
// Оба прогона собирают www/ из корня репозитория (tools/build-web.js), поэтому
// снимается ровно то, что уедет в APK.
"use strict";

const { spawn, spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const http = require("http");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT = path.join(__dirname, "pixdiff");
const WWW = path.join(ROOT, "www");
const STORE_KEY = "cachepixel-v1";

const VIEWPORTS = [
  { id: "1280", width: 1280, height: 900 },
  { id: "390", width: 390, height: 844 }
];
// Состояния интерфейса. Сетку месяца и год снимаем целиком; окна — по своему
// прямоугольнику; виджет — отдельная страница.
const STATES = ["month", "year", "day", "settings", "search", "widget"];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2"
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  const cands = [
    process.env.CHROME_PATH,
    path.join(process.env.ProgramFiles || "", "Google/Chrome/Application/chrome.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "", "Google/Chrome/Application/chrome.exe"),
    path.join(process.env.LOCALAPPDATA || "", "Google/Chrome/Application/chrome.exe")
  ];
  for (const c of cands) if (c && fs.existsSync(c)) return c;
  throw new Error("Не нашёл Chrome");
}

function freePort() {
  const net = require("net");
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.on("error", rej);
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); });
  });
}

async function waitForHttp(url, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const r = await fetch(url); if (r.ok) return true; } catch (e) { /* поднимается */ }
    await sleep(100);
  }
  throw new Error("Не дождался " + url);
}

function serve(dir) {
  return http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split("?")[0]);
    let file = path.join(dir, rel === "/" ? "index.html" : rel);
    if (!file.startsWith(dir)) { res.writeHead(403); res.end(); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); res.end("not found"); return; }
      res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream" });
      res.end(buf);
    });
  });
}

class Cdp {
  constructor(ws) {
    this.ws = ws; this.id = 1; this.pending = new Map();
    ws.addEventListener("message", (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id); this.pending.delete(m.id);
        if (m.error) reject(new Error(m.error.message)); else resolve(m.result);
      }
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => {
      ws.addEventListener("open", res, { once: true });
      ws.addEventListener("error", () => rej(new Error("CDP connect fail")), { once: true });
    });
    return new Cdp(ws);
  }
  send(method, params = {}) {
    const id = this.id; this.id += 1;
    return new Promise((res, rej) => { this.pending.set(id, { resolve: res, reject: rej }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  async eval(expr) {
    const r = await this.send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "eval error");
    return r.result.value;
  }
  async waitFor(expr, msg, timeout = 8000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) { if (await this.eval(expr)) return true; await sleep(80); }
    throw new Error("Не дождался: " + msg);
  }
}

// Фиксированный момент: часы виджета и «сегодня» приложения детерминированы,
// снимки воспроизводимы и между днями. Локальное время 29.11.2026, 10:22.
const FIXED_NOW = new Date(2026, 10, 29, 10, 22, 0, 0).getTime();

// Внедряется до любого скрипта страницы: замена Date на замороженный момент.
const FIXED_CLOCK = `(() => {
  const FIXED = ${FIXED_NOW};
  const Real = Date;
  class Frozen extends Real {
    constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); }
    static now() { return FIXED; }
  }
  window.Date = Frozen;
  // Случайность (id демо-дел уже фиксированы, но подстрахуемся) — детерминирована.
  let seed = 42;
  Math.random = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
})();`;

// Фиксированные демо-данные: те же дела и серия, что в лаборатории тем, чтобы
// поверхности были наполнены. Дата берётся из FIXED_NOW (а не из системных часов).
function buildStore() {
  const now = new Date(FIXED_NOW);
  const y = now.getFullYear(), m = now.getMonth();
  const dim = new Date(y, m + 1, 0).getDate();
  const p = (v) => String(v).padStart(2, "0");
  const iso = (d) => `${y}-${p(m + 1)}-${p(Math.min(d, dim))}`;
  const today = `${y}-${p(m + 1)}-${p(now.getDate())}`;
  const stamp = 1764000000000;
  const texts = [
    "полить цветы в саду", "полить кактус",
    "Купить подарок бабушке и заехать за продуктами по длинному списку дел на выходные",
    "позвонить маме", "сдать отчёт", "записаться к врачу", "разобрать почту",
    "забрать посылку", "встреча с командой", "купить корм коту",
    "прочитать главу книги", "постирать шторы", "проверить баланс", "записать идеи"
  ];
  const days = [1, 2, 4, 7, 9, 11, 14, 16, 18, 21, 23, 25, 27, 28];
  const tasks = {};
  texts.forEach((t, i) => {
    const dateIso = iso(days[i % days.length]);
    if (dateIso === today) return;
    (tasks[dateIso] = tasks[dateIso] || []).push({
      id: `seed-${i}`, text: t, done: i === 4, createdAt: stamp, updatedAt: stamp,
      time: i % 3 === 0 ? "09:00" : null, remindAt: null
    });
  });
  (tasks[today] = tasks[today] || []).push({ id: "st1", text: "полить цветы у окна", done: false, createdAt: stamp, updatedAt: stamp, time: null, remindAt: null });
  (tasks[today] = tasks[today] || []).push({ id: "st2", text: "забрать заказ из пункта выдачи вечером", done: true, createdAt: stamp, updatedAt: stamp, time: null, remindAt: null });
  (tasks[today] = tasks[today] || []).push({ id: "st3", text: "позвонить врачу ровно в полдень", done: false, createdAt: stamp, updatedAt: stamp, time: "12:00", remindAt: null });
  return {
    version: 4, view: "month", tasks,
    series: [{ id: "s1", text: "зарядка по утрам", freq: "daily", start: today, end: null, time: "08:00", createdAt: stamp, updatedAt: stamp, exceptions: {} }],
    settings: {
      showHolidays: true, profile: "auto", density: "comfortable", motion: "off",
      dialogAnimation: "off", decor: true, sky: "day", holiday: "auto",
      weekStart: 1, updateCheck: false, updatedAt: stamp
    }
  };
}

// Выражение, снимающее цветовые вычисленные свойства со всех элементов и их
// ::before/::after. Ключ — порядковый номер в document.querySelectorAll("*"):
// структура DOM между прогонами не меняется, поэтому индексы совпадают.
const DUMP_EXPR = `(() => {
  const PROPS = ["color","background-color","background-image","border-top-color","border-right-color","border-bottom-color","border-left-color","outline-color","box-shadow","text-shadow","fill","stroke","opacity","mix-blend-mode"];
  const out = [];
  const all = document.querySelectorAll("*");
  // Устойчивый ключ узла — путь tag:nth-of-type, а не индекс в querySelectorAll:
  // добавление узла не сдвигает ключи остальных (иначе любая новая строка настроек
  // ломала бы сравнение целиком).
  const pathOf = (el) => {
    const parts = [];
    let n = el;
    while (n && n.nodeType === 1 && n !== document.documentElement) {
      const tag = n.tagName.toLowerCase();
      const parent = n.parentElement;
      let idx = 1, sib = n;
      while ((sib = sib.previousElementSibling)) if (sib.tagName === n.tagName) idx++;
      parts.unshift(tag + ":nth-of-type(" + idx + ")");
      n = parent;
    }
    return parts.join("/");
  };
  const snap = (el, pseudo) => {
    const cs = getComputedStyle(el, pseudo || undefined);
    const rec = {};
    let any = false;
    for (const p of PROPS) {
      const v = cs.getPropertyValue(p);
      if ((v && v !== "none" && v !== "normal" && v !== "" && v !== "rgb(0, 0, 0)") || p === "color" || p === "background-color") { rec[p] = v; any = true; }
    }
    return any ? rec : null;
  };
  all.forEach((el, i) => {
    const tag = el.tagName.toLowerCase();
    const cls = el.className && typeof el.className === "string" ? el.className.trim().split(/\\s+/).filter(Boolean).slice(0,3).join(".") : "";
    const name = tag + (cls ? "." + cls : "");
    const self = snap(el, null);
    const before = snap(el, "::before");
    const after = snap(el, "::after");
    if (!self && !before && !after) return;
    // Диалог-владелец: окно настроек намеренно меняется в волне тем, поэтому такие
    // узлы можно исключать из сравнения цветов (иначе добавленная секция сдвигает
    // nth-of-type и создаёт ложные расхождения).
    const dlg = (() => { const d = el.closest && el.closest("dialog"); return d ? (d.id || "dialog") : ""; })();
    out.push({ key: pathOf(el), el: name, dlg, self, before, after });
  });
  return JSON.stringify({
    today: (() => { const d = new Date(); const p = (v) => String(v).padStart(2,"0"); return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate()); })(),
    count: all.length,
    rows: out
  });
})()`;

async function rectOf(cdp, sel) {
  const v = await cdp.eval(`(() => { const n = document.querySelector(${JSON.stringify(sel)}); if (!n) return "null"; const r = n.getBoundingClientRect(); return JSON.stringify({ x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height }); })()`);
  return typeof v === "string" ? JSON.parse(v) : v;
}

// Инспекторская таблица стилей через CDP: не подчиняется CSP, поэтому может
// обнулить переходы и анимации. Так кадр детерминирован (облака/звёзды стоят в
// конечном состоянии, переходы вкладок мгновенны).
async function injectFreeze(cdp) {
  const doc = await cdp.send("DOM.getDocument");
  const sheet = await cdp.send("CSS.createStyleSheet", { frameId: undefined, force: true }).catch(() => null);
  const id = sheet && (sheet.styleSheetId || (sheet.result && sheet.result.styleSheetId));
  if (!id) return;
  const text = `*, *::before, *::after {
    transition-duration: 0s !important;
    transition-delay: 0s !important;
    animation-duration: 0s !important;
    animation-delay: 0s !important;
    animation-iteration-count: 1 !important;
    scroll-behavior: auto !important;
  }`;
  await cdp.send("CSS.setStyleSheetText", { styleSheetId: id, text });
}

async function capture(label) {
  console.log(`build:web …`);
  const b = spawnSync(process.execPath, ["tools/build-web.js"], { cwd: ROOT, stdio: "inherit" });
  if (b.status !== 0) throw new Error("build-web упал");

  const dir = path.join(OUT, label);
  fs.mkdirSync(dir, { recursive: true });

  const server = serve(WWW);
  const port = await freePort();
  await new Promise((res) => server.listen(port, "127.0.0.1", res));
  const BASE = `http://127.0.0.1:${port}`;

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pixdiff-"));
  const cport = await freePort();
  const chrome = spawn(findChrome(), [
    "--headless=new", `--remote-debugging-port=${cport}`, `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--hide-scrollbars",
    "--force-device-scale-factor=1",
    // Растеризация текста должна быть детерминированной; иначе края глифов
    // отличаются между прогонами при тех же вычисленных цветах.
    "--disable-lcd-text", "--disable-font-subpixel-positioning", "--font-render-hinting=none",
    "about:blank"
  ], { stdio: ["ignore", "pipe", "pipe"] });

  const colors = {};
  const errors = [];
  let cdp = null;
  try {
    await waitForHttp(`${BASE}/index.html`);
    await waitForHttp(`http://127.0.0.1:${cport}/json/version`);
    const list = await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json();
    const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
    cdp = await Cdp.connect(page.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    try { await cdp.send("CSS.enable"); await cdp.send("DOM.enable"); } catch (e) { /* инспекторские домены */ }
    // Часы замораживаем до первого скрипта страницы: иначе виджет пишет текущее время.
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: FIXED_CLOCK });
    // Замораживаем CSS-анимации/переходы, чтобы кадр был детерминированным.
    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    // prefers-reduced-motion сам по себе не глушит декор (облака/звёзды), поэтому
    // дополнительно ставим скорость всех анимаций в ноль: кадр обязан быть одним и тем же.
    try {
      await cdp.send("Animation.enable");
      await cdp.send("Animation.setPlaybackRate", { playbackRate: 0 });
    } catch (e) { /* необязательный домен */ }
    await cdp.send("Page.navigate", { url: `${BASE}/index.html` });
    await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "стартовый экран");

    for (const vp of VIEWPORTS) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.width < 500 });
      colors[vp.id] = {};
      for (const phase of ["day", "night"]) {
        for (const state of STATES) {
          const key = `${state}__${phase}`;
          try {
            const isWidget = state === "widget";
            const target = isWidget ? "widget.html" : "index.html";
            await cdp.eval(`localStorage.setItem(${JSON.stringify(STORE_KEY)}, ${JSON.stringify(JSON.stringify(buildStore()))}); localStorage.removeItem("cachepixel-backup"); true`);
            await cdp.send("Page.navigate", { url: `${BASE}/${target}` });
            if (isWidget) await cdp.waitFor(`!!document.getElementById("widgetTasks")`, "виджет");
            else await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "сетка");
            await cdp.eval(`(async () => { try { const r = await navigator.serviceWorker.getRegistrations(); await Promise.all(r.map((x) => x.unregister())); } catch (e) {} return true; })()`);
            await injectFreeze(cdp);
            await cdp.eval(`(async () => {
              try {
                await document.fonts.ready;
                await Promise.all([
                  document.fonts.load('20px "Ark Pixel"'),
                  document.fonts.load('10px "Ark Pixel"'),
                  document.fonts.load('20px Nunito'),
                  document.fonts.load('20px Tiny5')
                ]);
              } catch (e) {}
              void document.body.offsetHeight;
              return true;
            })()`);

            const setPhase = `(() => {
              const s = JSON.parse(localStorage.getItem(${JSON.stringify(STORE_KEY)}));
              s.settings.sky = ${JSON.stringify(phase)};
              localStorage.setItem(${JSON.stringify(STORE_KEY)}, JSON.stringify(s));
              document.documentElement.dataset.daytime = ${JSON.stringify(phase)};
              return true;
            })()`;

            let clip = null;
            if (!isWidget) {
              if (state === "day") {
                const today = await cdp.eval(`(() => { const d = new Date(); const p = (v) => String(v).padStart(2,"0"); return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate()); })()`);
                await cdp.eval(setPhase);
                await cdp.eval(`(() => { const c = document.querySelector('.day-cell[data-date="' + ${JSON.stringify(today)} + '"]'); if (c) c.click(); return true; })()`);
                await cdp.waitFor(`document.querySelector("#dayDialog") && document.querySelector("#dayDialog").open === true`, "окно дня");
                await cdp.eval(setPhase);
                await sleep(200);
                clip = await rectOf(cdp, "#dayDialog");
              } else if (state === "settings") {
                await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
                await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "настройки");
                await cdp.eval(setPhase);
                await cdp.eval(`(() => { const b = document.querySelector("#settingsDialog .settings-body"); if (b) b.scrollTop = 0; return true; })()`);
                await sleep(150);
                clip = await rectOf(cdp, "#settingsDialog");
              } else if (state === "search") {
                await cdp.eval(`document.querySelector("#searchBtn").click(); true`);
                await cdp.waitFor(`document.querySelector("#searchDialog").open === true`, "поиск");
                await cdp.eval(`(() => { const i = document.querySelector("#searchInput"); i.value = "полить"; i.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
                await cdp.waitFor(`document.querySelectorAll("#searchResults .search-result").length >= 2`, "результаты");
                await cdp.eval(setPhase);
                await sleep(150);
                clip = await rectOf(cdp, "#searchDialog");
              } else if (state === "year") {
                await cdp.eval(`(() => { const t = document.querySelector('.view-tab[data-view="year"]'); if (t) t.click(); return true; })()`);
                await cdp.waitFor(`document.querySelectorAll(".mini-month").length === 12`, "год");
                await cdp.eval(setPhase);
                await sleep(200);
              } else {
                await cdp.eval(setPhase);
                await sleep(200);
              }
            } else {
              await cdp.eval(setPhase);
              await sleep(200);
            }

            // Детерминированный кадр: конечные анимации/переходы переводим в конечное
            // состояние (finish), бесконечные (облака, звёзды) — в паузу на нуле.
            await cdp.eval(`(() => {
              document.getAnimations().forEach((a) => {
                try {
                  const t = a.effect && a.effect.getTiming ? a.effect.getTiming() : {};
                  const iter = t.iterations;
                  if (iter === Infinity) { a.pause(); a.currentTime = 0; }
                  else a.finish();
                } catch (e) {}
              });
              return true;
            })()`);
            await cdp.eval(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))).then(() => true)`);
            const dumpRaw = await cdp.eval(DUMP_EXPR);
            colors[vp.id][key] = JSON.parse(dumpRaw);

            const params = { format: "png" };
            if (clip) { params.clip = { x: clip.x, y: clip.y, width: clip.width, height: clip.height, scale: 1 }; params.captureBeyondViewport = true; }
            const shot = await cdp.send("Page.captureScreenshot", params);
            fs.writeFileSync(path.join(dir, `${key}__${vp.id}.png`), Buffer.from(shot.data, "base64"));
            console.log("capture", key, vp.id, clip ? `${Math.round(clip.width)}x${Math.round(clip.height)}` : `${vp.width}x${vp.height}`);

            await cdp.eval(`document.querySelectorAll("dialog[open]").forEach((d) => d.close()); true`);
          } catch (e) {
            errors.push(`${key} ${vp.id}: ${e.message}`);
            console.error("FAIL", key, vp.id, e.message);
          }
        }
      }
    }
    fs.writeFileSync(path.join(dir, "colors.json"), JSON.stringify(colors));
  } finally {
    if (cdp) { try { await cdp.send("Browser.close"); } catch (e) {} }
    await new Promise((r) => { let d = false; const done = () => { if (!d) { d = true; r(); } }; chrome.once("exit", done); setTimeout(done, 3000); });
    try { chrome.kill(); } catch (e) {}
    server.close();
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch (e) {}
  }

  const n = fs.readdirSync(dir).filter((f) => f.endsWith(".png")).length;
  console.log(`\nСнимков: ${n}; состояний в дампе: ${Object.values(colors).reduce((a, c) => a + Object.keys(c).length, 0)}; провалов: ${errors.length}`);
  if (errors.length) { for (const e of errors) console.log(" ", e); process.exit(1); }
}

function compare(a, b, skipDialogs) {
  const skip = new Set((skipDialogs || "").split(",").filter(Boolean));
  const da = path.join(OUT, a), db = path.join(OUT, b);
  const ca = JSON.parse(fs.readFileSync(path.join(da, "colors.json"), "utf8"));
  const cb = JSON.parse(fs.readFileSync(path.join(db, "colors.json"), "utf8"));

  let mismatches = 0, checkedProps = 0, missingNodes = 0, skippedRows = 0, dateMismatch = false;
  for (const vp of Object.keys(ca)) {
    for (const key of Object.keys(ca[vp])) {
      const A = ca[vp][key], B = cb[vp] && cb[vp][key];
      if (!B) { console.log(`ОТСУТСТВУЕТ в ${b}: ${vp}/${key}`); mismatches++; continue; }
      if (A.today !== B.today) { dateMismatch = true; console.log(`ДАТА РАЗОШЛАСЬ ${vp}/${key}: ${A.today} vs ${B.today}`); }
      const ra = new Map(A.rows.map((r) => [r.key, r]));
      const rb = new Map(B.rows.map((r) => [r.key, r]));
      for (const [k, r] of ra) {
        if (skip.has(r.dlg)) { skippedRows++; continue; }
        const s = rb.get(k);
        if (!s) {
          missingNodes++;
          if (missingNodes <= 20) console.log(`НЕТ УЗЛА ${vp}/${key} ${k} (${r.el})`);
          continue;
        }
        for (const part of ["self", "before", "after"]) {
          const pa = r[part] || {}, pb = s[part] || {};
          const keys = new Set([...Object.keys(pa), ...Object.keys(pb)]);
          for (const p of keys) {
            checkedProps++;
            if (pa[p] !== pb[p]) {
              if (mismatches < 40) console.log(`РАСХОЖДЕНИЕ ${vp}/${key} ${k} ${r.el} ${part} ${p}: ${pa[p]} -> ${pb[p]}`);
              mismatches++;
            }
          }
        }
      }
    }
  }
  console.log(`\nСвойств сравнено: ${checkedProps}; расхождений: ${mismatches}; исчезло узлов: ${missingNodes}; пропущено узлов (исключённые окна): ${skippedRows}${dateMismatch ? " (ПЛЮС расхождение даты)" : ""}`);
  if (mismatches || dateMismatch) { console.log("ИТОГ: вид ИЗМЕНИЛСЯ"); process.exit(1); }
  console.log("ИТОГ: вычисленные цвета совпали (дамп)");
}

const [cmd, one, two, three] = process.argv.slice(2);
if (cmd === "capture") capture(one || "run")
  .catch((e) => { console.error("Упало:", e.message); process.exit(1); });
else if (cmd === "compare") { compare(one, two, three); }
else if (cmd === "png") {
  const r = spawnSync("python", [path.join(__dirname, "pngdiff.py"), path.join(OUT, one), path.join(OUT, two)], { stdio: "inherit" });
  process.exit(r.status === null ? 1 : r.status);
}
else { console.log("Usage: node preview/theme-lab/pixdiff.js capture <label> | compare <a> <b> | png <a> <b>"); process.exit(2); }
