// Проба шрифта Ark Pixel 10px в приложении: замеры и снимки до/после.
// Usage: node tools/fontlab/arkpixel.js --tag before|after
// Пишет preview/fonts/arkpixel/<tag>/report.json и снимки рядом.
"use strict";
const { spawn } = require("child_process");
const fs = require("fs");
const net = require("net");
const os = require("os");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..");
const WWW = path.join(ROOT, "www");
const OUT = path.join(ROOT, "preview", "fonts", "arkpixel");
const STORE_KEY = "cachepixel-v1";

const argOf = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const tag = argOf("--tag", "run");
const THEMES = ["day", "night"];
const VIEWPORTS = [
  { id: "desktop", width: 1280, height: 900 },
  { id: "mobile", width: 390, height: 844 }
];

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    path.join(process.env.ProgramFiles || "", "Google/Chrome/Application/chrome.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "", "Google/Chrome/Application/chrome.exe"),
    path.join(process.env.LOCALAPPDATA || "", "Google/Chrome/Application/chrome.exe"),
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  ];
  for (const c of candidates) if (c && fs.existsSync(c)) return c;
  throw new Error("Chrome не найден");
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForHttp(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch (e) { /* поднимается */ }
    await sleep(120);
  }
  throw new Error(`не дождался ${url}`);
}

class Cdp {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    socket.addEventListener("message", (event) => {
      const m = JSON.parse(event.data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) reject(new Error(m.error.message));
        else resolve(m.result);
      }
    });
  }
  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", () => reject(new Error("CDP не открылся")), { once: true });
    });
    return new Cdp(socket);
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const r = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "ошибка в expression");
    return r.result.value;
  }
  async waitFor(expression, message, timeoutMs = 8000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await this.eval(expression)) return true;
      await sleep(80);
    }
    throw new Error(`не дождался: ${message}`);
  }
}

function pad2(v) { return String(v).padStart(2, "0"); }

// Тот же склад, что в tools/fontlab/shots.js: дела на разные даты месяца.
function buildStore(sky) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const iso = (day) => `${year}-${pad2(month + 1)}-${pad2(Math.min(day, daysInMonth))}`;
  const todayIso = `${year}-${pad2(month + 1)}-${pad2(now.getDate())}`;
  const stamp = Date.now();
  const texts = [
    "полить цветы в саду", "полить кактус",
    "Купить подарок бабушке и заехать за продуктами по длинному списку дел на выходные",
    "позвонить маме", "сдать отчёт", "записаться к врачу", "разобрать почту",
    "забрать посылку", "встреча с командой", "купить корм коту", "прочитать главу книги",
    "постирать шторы", "проверить баланс", "записать идеи"
  ];
  const days = [1, 2, 4, 7, 9, 11, 14, 16, 18, 21, 23, 25, 27, 28];
  const tasks = {};
  texts.forEach((text, i) => {
    const dateIso = iso(days[i % days.length]);
    if (dateIso === todayIso) return;
    (tasks[dateIso] = tasks[dateIso] || []).push({
      id: `seed-${i}`, text, done: i === 4, createdAt: stamp, updatedAt: stamp,
      time: i % 3 === 0 ? "09:00" : null, remindAt: null
    });
  });
  (tasks[todayIso] = tasks[todayIso] || []).push({ id: "seed-today-1", text: "полить цветы у окна", done: false, createdAt: stamp, updatedAt: stamp, time: null, remindAt: null });
  (tasks[todayIso] = tasks[todayIso] || []).push({ id: "seed-today-2", text: "забрать заказ из пункта выдачи вечером", done: true, createdAt: stamp, updatedAt: stamp, time: null, remindAt: null });
  return {
    version: 4, view: "month", tasks,
    series: [{ id: "seed-series-1", text: "зарядка по утрам", freq: "daily", start: todayIso, end: null, time: "08:00", createdAt: stamp, updatedAt: stamp, exceptions: {} }],
    settings: { showHolidays: true, profile: "auto", density: "comfortable", motion: "off", dialogAnimation: "off", decor: true, sky, holiday: "auto", weekStart: 1, updateCheck: false, updatedAt: stamp }
  };
}

const MEASURE_FN = `
function __lines(el){
  try{
    const range=document.createRange();
    range.selectNodeContents(el);
    const rects=[...range.getClientRects()].filter(x=>x.width>0.5&&x.height>0.5);
    return [...new Set(rects.map(x=>Math.round(x.top)))].length;
  }catch(e){ return 0; }
}
function __measure(selectors){
  const out={};
  for(const sel of selectors){
    const el=document.querySelector(sel);
    if(!el){ out[sel]=null; continue; }
    const cs=getComputedStyle(el);
    const r=el.getBoundingClientRect();
    out[sel]={
      size:parseFloat(cs.fontSize), family:cs.fontFamily.split(",")[0].trim(), weight:cs.fontWeight,
      scrollW:el.scrollWidth, clientW:el.clientWidth,
      overflow:el.scrollWidth>el.clientWidth+1, lines:__lines(el),
      rect:{w:Math.round(r.width),h:Math.round(r.height)},
      text:(el.textContent||"").trim().slice(0,44)
    };
  }
  return JSON.stringify(out);
}`;

const AUDIT_FN = `
function __audit(){
  const map={};
  for(const el of document.querySelectorAll("*")){
    const cs=getComputedStyle(el);
    if(!cs.fontFamily.includes("Ark Pixel")) continue;
    if(!(el.textContent||"").trim()) continue;
    const size=parseFloat(cs.fontSize);
    if(Math.abs(size%10)<0.05) continue;
    const r=el.getBoundingClientRect();
    if(r.width<1||r.height<1) continue;
    const cls = typeof el.className==="string" ? el.className.split(/\\s+/).filter(Boolean).join(".") : "";
    const path=[];
    let n=el;
    for(let i=0;i<3&&n&&n.nodeType===1;i++){ const c=typeof n.className==="string"?n.className.split(/\\s+/).filter(Boolean)[0]:""; path.push(n.tagName.toLowerCase()+(c?"."+c:"")); n=n.parentElement; }
    const key=el.tagName.toLowerCase()+(cls?"."+cls:"")+"@"+size;
    if(map[key]) { map[key].count+=1; continue; }
    map[key]={where:key,size,count:1,path:path.join(" < "),text:(el.textContent||"").trim().slice(0,32)};
  }
  return JSON.stringify(Object.values(map));
}`;

async function main() {
  if (!fs.existsSync(path.join(WWW, "index.html"))) {
    console.error("сначала npm run build:web");
    process.exit(2);
  }
  const outDir = path.join(OUT, tag);
  fs.mkdirSync(outDir, { recursive: true });

  const serverPort = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "ark-server-"));
  const server = spawn(process.execPath, [path.join(ROOT, "sync-server", "server.js")], {
    env: { ...process.env, PORT: String(serverPort), HOST: "127.0.0.1", SYNC_TOKEN: "ark", SYNC_DATA_DIR: dataDir },
    stdio: ["ignore", "pipe", "pipe"]
  });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "ark-chrome-"));
  const chromePort = await freePort();
  const chrome = spawn(findChrome(), [
    "--headless=new", `--remote-debugging-port=${chromePort}`, `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--hide-scrollbars",
    `--window-size=${VIEWPORTS[0].width},${VIEWPORTS[0].height}`, "about:blank"
  ], { stdio: ["ignore", "pipe", "pipe"] });

  const BASE = `http://127.0.0.1:${serverPort}`;
  const report = { tag, generated: new Date().toISOString(), viewports: {}, audit: {} };
  let cdp = null;

  const shot = async (name, clip) => {
    const params = { format: "png" };
    if (clip) params.clip = { x: Math.max(0, clip.x), y: Math.max(0, clip.y), width: clip.width, height: clip.height, scale: 1 };
    const res = await cdp.send("Page.captureScreenshot", params);
    const file = path.join(outDir, `${name}.png`);
    fs.writeFileSync(file, Buffer.from(res.data, "base64"));
    return path.relative(ROOT, file).replace(/\\/g, "/");
  };
  const rectOf = (sel) => cdp.eval(`(() => { const n=document.querySelector(${JSON.stringify(sel)}); if(!n) return "null"; const r=n.getBoundingClientRect(); return JSON.stringify({x:r.left,y:r.top,width:r.width,height:r.height}); })()`);
  const measure = (selectors) => cdp.eval(`(() => { ${MEASURE_FN} return __measure(${JSON.stringify(selectors)}); })()`);
  const audit = (surface) => cdp.eval(`(() => { ${AUDIT_FN} return __audit(); })()`).then((raw) => {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    report.audit[`${report.__vp}__${surface}`] = parsed;
  });
  const seed = (theme) => cdp.eval(`localStorage.setItem(${JSON.stringify(STORE_KEY)}, ${JSON.stringify(JSON.stringify(buildStore(theme)))}); localStorage.removeItem("cachepixel-backup"); true`);
  const settle = async () => { await cdp.eval(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))).then(()=>true)`); await sleep(160); };
  const closeDialogs = () => cdp.eval(`(() => { document.querySelectorAll("dialog[open]").forEach(d=>d.close()); return true; })()`);

  // Полный обход: все виды и все окна. Возвращает объединённый список кеглей
  // у элементов, нарисованных Ark Pixel, которые не кратны 10.
  const sweep = async (theme) => {
    const found = {};
    const collect = async (label) => {
      const raw = await cdp.eval(`(() => { ${AUDIT_FN} return __audit(); })()`);
      const rows = typeof raw === "string" ? JSON.parse(raw) : raw;
      for (const row of rows) found[`${label} :: ${row.where}`] = row;
    };
    const needMonth = async () => {
      await cdp.eval(`(() => { const t=document.querySelector('.view-tab[data-view="month"]'); if(t) t.click(); return true; })()`);
      await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "месяц");
      await settle();
    };
    for (const view of ["week", "month", "quarter", "year"]) {
      await cdp.eval(`(() => { const t=document.querySelector('.view-tab[data-view="${view}"]'); if(t) t.click(); return true; })()`);
      await cdp.waitFor(`document.querySelector(".calendar-view") !== null`, `вид ${view}`);
      await settle();
      await collect(`view:${view}`);
    }
    await needMonth();
    await openDay(); await settle(); await collect("dialog:day"); await closeDialogs();
    await cdp.eval(`document.querySelector("#searchBtn").click(); true`);
    await cdp.waitFor(`document.querySelector("#searchDialog").open === true`, "поиск");
    await cdp.eval(`(() => { const i=document.querySelector("#searchInput"); i.value="полить"; i.dispatchEvent(new Event("input",{bubbles:true})); return true; })()`);
    await cdp.waitFor(`document.querySelectorAll("#searchResults .search-result").length >= 2`, "результаты");
    await settle(); await collect("dialog:search"); await closeDialogs();
    await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
    await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "настройки");
    await settle(); await collect("dialog:settings"); await closeDialogs();
    // Плашки обновления и восстановления скрыты, пока их нет: показываем силой,
    // иначе их кегли не попадут в проверку.
    await cdp.eval(`(() => { document.querySelectorAll(".update-bar").forEach((b) => { b.hidden = false; }); return true; })()`);
    await settle(); await collect("bars:update");
    await cdp.eval(`(() => { document.querySelectorAll(".update-bar").forEach((b) => { b.hidden = true; }); return true; })()`);
    await needMonth();
    return found;
  };
  const openDay = async () => {
    const today = await cdp.eval(`(() => { const d=new Date(); const p=v=>String(v).padStart(2,"0"); return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate()); })()`);
    await cdp.eval(`(() => { const c=document.querySelector('.day-cell[data-date=${JSON.stringify(today)}]'); if(c) c.click(); return true; })()`);
    await cdp.waitFor(`document.querySelector("#dayDialog").open === true`, "окно дня");
    return today;
  };

  try {
    await waitForHttp(`${BASE}/index.html`);
    await waitForHttp(`http://127.0.0.1:${chromePort}/json/version`);
    const targets = await (await fetch(`http://127.0.0.1:${chromePort}/json/list`)).json();
    const page = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
    cdp = await Cdp.connect(page.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");

    for (const vp of VIEWPORTS) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: false });
      const vpReport = { shots: {}, data: {} };
      report.viewports[vp.id] = vpReport;
      report.__vp = vp.id;

      // стартовый origin + снятие service worker
      await cdp.send("Page.navigate", { url: `${BASE}/index.html` });
      await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "сетка месяца");
      await seed("day");
      await cdp.eval(`navigator.serviceWorker.getRegistrations().then(rs=>Promise.all(rs.map(r=>r.unregister()))).catch(()=>{}).then(()=>true)`);

      for (const theme of THEMES) {
        // ——— месяц ———
        await seed(theme);
        await cdp.send("Page.navigate", { url: `${BASE}/index.html` });
        await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "сетка месяца");
        await cdp.eval(`document.documentElement.dataset.daytime = ${JSON.stringify(theme)}; true`);
        await settle();
        vpReport.data[`month__${theme}`] = JSON.parse(await measure([".day-number", ".today-pin", ".task-count", "#progressValue", "#progressNote", ".progress-label", ".period-copy h2", ".weekday-name", ".view-tab", ".tool-btn", ".brand-title", ".today-copy strong", ".today-label", ".year-jump-label", ".toast"]));
        vpReport.shots[`month__${theme}`] = await shot(`month__${vp.id}__${theme}`, { x: 0, y: 0, width: vp.width, height: vp.height });
        await audit(`index__month__${theme}`);

        // ——— год ———
        await cdp.eval(`(() => { const t=document.querySelector('.view-tab[data-view="year"]'); if(t) t.click(); return true; })()`);
        await cdp.waitFor(`document.querySelectorAll(".mini-month").length === 12`, "годовая сетка");
        await cdp.eval(`document.documentElement.dataset.daytime = ${JSON.stringify(theme)}; true`);
        await settle();
        vpReport.data[`year__${theme}`] = JSON.parse(await measure([".period-copy h2", ".mini-title", ".mini-year", ".mini-weekday", ".mini-day", ".period-kicker"]));
        vpReport.shots[`year__${theme}`] = await shot(`year__${vp.id}__${theme}`, { x: 0, y: 0, width: vp.width, height: vp.height });
        await audit(`index__year__${theme}`);

        // ——— окно дня ———
        await cdp.eval(`(() => { const t=document.querySelector('.view-tab[data-view="month"]'); if(t) t.click(); return true; })()`);
        await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "сетка месяца назад");
        await settle();
        await openDay();
        await settle();
        const dlgRect = JSON.parse(await rectOf("#dayDialog"));
        vpReport.data[`dialog__${theme}`] = JSON.parse(await measure(["#dialogTitle", ".dialog-eyebrow", ".dialog-head h3", ".task-text", ".task-time"]));
        vpReport.shots[`dialog__${theme}`] = await shot(`dialog__${vp.id}__${theme}`, dlgRect);
        await audit(`index__dialog__${theme}`);
        await closeDialogs();

        // ——— поиск ———
        await cdp.eval(`document.querySelector("#searchBtn").click(); true`);
        await cdp.waitFor(`document.querySelector("#searchDialog").open === true`, "поиск открылся");
        await cdp.eval(`(() => { const i=document.querySelector("#searchInput"); i.value="полить"; i.dispatchEvent(new Event("input",{bubbles:true})); return true; })()`);
        await cdp.waitFor(`document.querySelectorAll("#searchResults .search-result").length >= 2`, "результаты поиска");
        await settle();
        const searchRect = JSON.parse(await rectOf("#searchDialog"));
        vpReport.data[`search__${theme}`] = JSON.parse(await measure([".search-day", ".search-month", ".search-year", ".search-result-text"]));
        vpReport.shots[`search__${theme}`] = await shot(`search__${vp.id}__${theme}`, searchRect);
        await audit(`index__search__${theme}`);
        await closeDialogs();

        // ——— настройки (контроль: обычная проза должна остаться Nunito) ———
        await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
        await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "настройки открылись");
        await cdp.eval(`(() => { const b=document.querySelector("#settingsDialog .settings-body"); if(b) b.scrollTop=0; return true; })()`);
        await settle();
        const setRect = JSON.parse(await rectOf("#settingsDialog"));
        vpReport.data[`settings__${theme}`] = JSON.parse(await measure([".settings-title", ".toggle-row", ".settings-note", ".settings-field", ".settings-btn"]));
        vpReport.shots[`settings__${theme}`] = await shot(`settings__${vp.id}__${theme}`, setRect);
        await audit(`index__settings__${theme}`);
        await closeDialogs();

        // ——— тост ———
        await openDay();
        await cdp.eval(`(() => { const i=document.querySelector("#taskInput"); i.value="дело на удаление 12"; i.dispatchEvent(new Event("input",{bubbles:true})); document.querySelector("#taskForm").requestSubmit(); return true; })()`);
        await cdp.waitFor(`(() => JSON.parse(localStorage.getItem(${JSON.stringify(STORE_KEY)})||"{}").tasks && Object.values(JSON.parse(localStorage.getItem(${JSON.stringify(STORE_KEY)})).tasks).some(l=>l.some(t=>t.text==="дело на удаление 12")))()`, "дело записалось");
        await cdp.eval(`(() => { const row=[...document.querySelectorAll("#taskList .task-item")].find(n=>n.textContent.includes("дело на удаление 12")); if(row) row.querySelector('[data-action="delete"]').click(); return true; })()`);
        await cdp.waitFor(`(() => { const b=document.querySelector("#toastAction"); return Boolean(b) && !b.hidden; })()`, "тост виден", 3000).catch(() => {});
        await settle();
        vpReport.data[`toast__${theme}`] = JSON.parse(await measure([".toast", ".toast-action", "#toastText"]));
        vpReport.shots[`toast__${theme}`] = await shot(`toast__${vp.id}__${theme}`, { x: 0, y: 0, width: vp.width, height: vp.height });
        await audit(`index__toast__${theme}`);
        await closeDialogs();

        // ——— виджет ———
        await seed(theme);
        await cdp.send("Page.navigate", { url: `${BASE}/widget.html` });
        await cdp.waitFor(`(() => { const d=document.getElementById("widgetDay"); return d && d.textContent.trim().length>0; })()`, "виджет");
        await cdp.eval(`document.documentElement.dataset.daytime = ${JSON.stringify(theme)}; true`);
        await settle();
        vpReport.data[`widget__${theme}`] = JSON.parse(await measure([".widget-day", ".widget-month", ".widget-year", ".widget-weekday", "#widgetProgress", ".widget-date-label", ".widget-plan-head", ".widget-clock"]));
        const shellRect = JSON.parse(await rectOf(".widget-shell"));
        vpReport.shots[`widget__${theme}`] = await shot(`widget__${vp.id}__${theme}`, shellRect);
        await audit(`widget__${theme}`);

        // ——— полный обход: все виды и окна ———
        await seed(theme);
        await cdp.send("Page.navigate", { url: `${BASE}/index.html` });
        await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "сетка месяца");
        await cdp.eval(`document.documentElement.dataset.daytime = ${JSON.stringify(theme)}; true`);
        await settle();
        report.audit[`${vp.id}__sweep__${theme}`] = Object.values(await sweep(theme));
      }
    }

    delete report.__vp;
    fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
    console.log(`Готово: ${path.relative(ROOT, outDir)} (tag=${tag})`);
    for (const vp of Object.keys(report.viewports)) {
      console.log(`  ${vp}: ${Object.keys(report.viewports[vp].shots).length} снимков`);
    }
    const auditSizes = new Set();
    for (const s of Object.keys(report.audit)) for (const row of report.audit[s]) auditSizes.add(row.size);
    console.log(`  некратные 10 кегли у Ark Pixel: ${[...auditSizes].sort((a, b) => a - b).join(", ") || "нет"}`);
  } finally {
    try { if (cdp) cdp.socket.close(); } catch (e) { /* как есть */ }
    chrome.kill();
    server.kill();
    await sleep(300);
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(profile, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error("Проба упала:", e.message); process.exit(1); });
