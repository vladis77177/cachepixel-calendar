// Снимки для README, страницы релиза и публикации: месяц день/ночь, год, окно дня,
// настройки с темами, виджет — на русском и английском, плюс GIF-обзор.
// Синтетические данные, наши дела сюда не попадают. Ничего в проекте не меняет,
// кроме assets/screenshots/ и assets/demo.gif.
// Usage: node tools/screenshots.js   (нужна сборка: npm run build:web)
"use strict";
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const WWW = path.join(ROOT, "www");
const OUT = path.join(ROOT, "assets", "screenshots");
const TEMP = path.join(os.tmpdir(), "cachepixel-shots");
const STORE_KEY = "cachepixel-v1";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function freePort() {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json"
};

function serve(dir) {
  return http.createServer((request, response) => {
    const rel = decodeURIComponent(request.url.split("?")[0]);
    const file = path.join(dir, rel === "/" ? "index.html" : rel);
    fs.readFile(file, (error, body) => {
      if (error) {
        response.writeHead(404);
        response.end();
        return;
      }
      response.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream" });
      response.end(body);
    });
  });
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    path.join(os.homedir(), "AppData", "Local", "Google", "Chrome", "Application", "chrome.exe"),
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
  ];
  const found = candidates.find((candidate) => candidate && fs.existsSync(candidate));
  if (!found) throw new Error("нет Chrome");
  return found;
}

class Cdp {
  constructor(socket) {
    this.socket = socket;
    this.id = 1;
    this.pending = new Map();
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      }
    });
  }
  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve) => socket.addEventListener("open", resolve, { once: true }));
    return new Cdp(socket);
  }
  send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const result = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || "eval");
    return result.result.value;
  }
  async waitFor(expression, label, timeout = 10000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (await this.eval(expression)) return;
      await sleep(80);
    }
    throw new Error(`не дождался: ${label}`);
  }
}

// Синтетический набор: обычные дела, дело со временем, серия, длинный текст,
// выполненное дело. Тексты на языке снимка, чтобы подписи не смешивались.
function buildStore(lang) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = now.getDate();
  const pad = (value) => String(value).padStart(2, "0");
  const iso = (day) => `${year}-${pad(month + 1)}-${pad(Math.min(day, new Date(year, month + 1, 0).getDate()))}`;
  const texts = lang === "en"
    ? ["water the flowers", "call the doctor at noon", "buy a present for grandma", "tidy the desk", "read a chapter", "buy cat food"]
    : ["полить цветы", "позвонить врачу в полдень", "купить подарок бабушке", "разобрать стол", "прочитать главу", "купить корм коту"];
  const stamp = Date.now() - 86400000;
  const tasks = {};
  texts.forEach((text, index) => {
    const day = today + 1 + index;
    const key = iso(day);
    (tasks[key] = tasks[key] || []).push({
      id: `doc${index}`,
      text,
      done: false,
      createdAt: stamp,
      updatedAt: stamp,
      time: index === 0 ? "09:00" : null,
      remindAt: null
    });
  });
  const todayKey = iso(today);
  (tasks[todayKey] = tasks[todayKey] || []).push(
    { id: "doc-t1", text: lang === "en" ? "morning stretch" : "зарядка по утрам", done: true, createdAt: stamp, updatedAt: stamp, time: "08:00", remindAt: null },
    { id: "doc-t2", text: texts[1], done: false, createdAt: stamp, updatedAt: stamp, time: "12:00", remindAt: null },
    { id: "doc-t3", text: texts[0], done: false, createdAt: stamp, updatedAt: stamp, time: null, remindAt: null },
    { id: "doc-t4", text: lang === "en" ? "pick up the parcel after work" : "забрать посылку после работы", done: true, createdAt: stamp, updatedAt: stamp, time: null, remindAt: null }
  );
  return {
    version: 4,
    view: "month",
    tasks,
    series: [{
      id: "doc-s1",
      text: lang === "en" ? "morning stretch" : "зарядка по утрам",
      freq: "daily",
      start: todayKey,
      end: null,
      time: "08:00",
      leadMinutes: null,
      interval: null,
      days: [],
      createdAt: stamp,
      updatedAt: stamp,
      deletedAt: null,
      exceptions: {}
    }],
    settings: {
      showHolidays: false,
      profile: "auto",
      density: "comfortable",
      motion: "off",
      dialogAnimation: "off",
      decor: true,
      sky: "day",
      holiday: "off",
      weekStart: 1,
      language: lang,
      morningDigest: false,
      digestTime: "08:00",
      updateCheck: false,
      templates: [],
      themeId: "default",
      themePack: null,
      themeSaves: [],
      updatedAt: stamp
    }
  };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(TEMP, { recursive: true });
  const server = serve(WWW);
  const port = await freePort();
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${port}`;

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "cachepixel-shots-profile-"));
  const debugPort = await freePort();
  const chrome = spawn(findChrome(), [
    "--headless=new",
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--disable-gpu",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    "about:blank"
  ], { stdio: "ignore" });

  let cdp = null;
  const written = [];
  try {
    for (let i = 0; i < 120; i += 1) {
      try {
        await fetch(`http://127.0.0.1:${debugPort}/json/version`);
        break;
      } catch (error) {
        await sleep(100);
      }
    }
    const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    cdp = await Cdp.connect(list.find((item) => item.type === "page").webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");

    const shot = async (file, options = {}) => {
      const params = { format: "png" };
      if (options.clip && options.clip.width >= 1 && options.clip.height >= 1) {
        params.clip = { x: options.clip.x, y: options.clip.y, width: options.clip.width, height: options.clip.height, scale: 1 };
        params.captureBeyondViewport = true;
      }
      const result = await cdp.send("Page.captureScreenshot", params);
      const target = path.join(OUT, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, Buffer.from(result.data, "base64"));
      written.push(file);
      console.log("снято", file, options.clip ? JSON.stringify(options.clip) : "");
    };

    const clipOf = async (selector) => cdp.eval(`(() => { const node = document.querySelector(${JSON.stringify(selector)}); if (!node) return "null"; const r = node.getBoundingClientRect(); return JSON.stringify({ x: Math.round(r.left + window.scrollX), y: Math.round(r.top + window.scrollY), width: Math.round(r.width), height: Math.round(r.height) }); })()`).then((value) => (typeof value === "string" ? JSON.parse(value) : value));

    for (const lang of ["ru", "en"]) {
      const dir = lang === "ru" ? "" : "en/";
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
      await cdp.send("Page.navigate", { url: `${base}/index.html` });
      await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "сетка");
      await cdp.eval(`localStorage.setItem(${JSON.stringify(STORE_KEY)}, ${JSON.stringify(JSON.stringify(buildStore(lang)))}); localStorage.removeItem("cachepixel-backup"); true`);
      await cdp.send("Page.navigate", { url: `${base}/index.html` });
      await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "сетка с данными");
      await sleep(300);
      await shot(`${dir}month-day.png`);

      // Ночь: смена неба в настройках, как это делает пользователь.
      await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
      await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "настройки");
      await cdp.eval(`(() => { const select = document.querySelector("#skySelect"); select.value = "night"; select.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
      await sleep(300);
      await cdp.eval(`document.querySelector("#settingsDialog").close(); true`);
      await sleep(300);
      await shot(`${dir}month-night.png`);

      // Год днём.
      await cdp.eval(`(() => { const tab = document.querySelector('.view-tab[data-view="year"]'); tab.click(); return true; })()`);
      await cdp.waitFor(`document.querySelectorAll(".mini-month").length === 12`, "год");
      await sleep(300);
      await shot(`${dir}year-day.png`);

      // Окно дня.
      const todayIso = await cdp.eval(`(() => { const d = new Date(); const p = (v) => String(v).padStart(2, "0"); return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); })()`);
      await cdp.eval(`(() => { const tab = document.querySelector('.view-tab[data-view="month"]'); tab.click(); return true; })()`);
      await sleep(200);
      await cdp.eval(`document.querySelector('.day-cell[data-date="${todayIso}"]').click(); true`);
      await cdp.waitFor(`document.querySelector("#dayDialog").open === true`, "окно дня");
      await sleep(350);
      await shot(`${dir}day-dialog.png`, { clip: await clipOf("#dayDialog") });
      await cdp.eval(`document.querySelector("#dayDialog").close(); true`);

      // Настройки с прокруткой до тем.
      await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
      await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "настройки снова");
      await sleep(200);
      await cdp.eval(`(() => { const list = document.querySelector("#themeList"); list.scrollIntoView({ block: "center" }); return true; })()`);
      await sleep(250);
      await shot(`${dir}settings.png`);

      // Лесная ночь как пример темы на карточке.
      await cdp.eval(`document.querySelector('.theme-card[data-theme-id="forest-night"]').click(); true`);
      await sleep(350);
      await shot(`${dir}theme-forest.png`);

      // Виджет с активной темой: та же пара кадров, что и эталон без пака,
      // чтобы скин виджета был виден рядом с widget-day/night.png.
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      for (const phase of ["day", "night"]) {
        await cdp.eval(`(() => { const raw = JSON.parse(localStorage.getItem(${JSON.stringify(STORE_KEY)})); raw.settings.sky = ${JSON.stringify(phase)}; localStorage.setItem(${JSON.stringify(STORE_KEY)}, JSON.stringify(raw)); return true; })()`);
        await cdp.send("Page.navigate", { url: `${base}/widget.html` });
        await cdp.waitFor(`!!document.getElementById("widgetTasks")`, "виджет с темой");
        await sleep(300);
        await shot(`${dir}widget-theme-${phase}.png`, { clip: await clipOf(".widget-shell") });
      }
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
      await cdp.send("Page.navigate", { url: `${base}/index.html` });
      await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "возврат в приложение");
      await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
      await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "настройки после виджета");
      await sleep(200);
      await cdp.eval(`(() => { const list = document.querySelector("#themeList"); list.scrollIntoView({ block: "center" }); return true; })()`);
      await sleep(250);
      await cdp.eval(`document.querySelector('.theme-card[data-theme-id="default"]').click(); true`);
      await sleep(200);
      await cdp.eval(`document.querySelector("#settingsDialog").close(); true`);

      // Виджет днём и ночью, телефон 390×844.
      for (const phase of ["day", "night"]) {
        await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
        await cdp.eval(`(() => { const raw = JSON.parse(localStorage.getItem(${JSON.stringify(STORE_KEY)})); raw.settings.sky = ${JSON.stringify(phase)}; localStorage.setItem(${JSON.stringify(STORE_KEY)}, JSON.stringify(raw)); return true; })()`);
        await cdp.send("Page.navigate", { url: `${base}/widget.html` });
        await cdp.waitFor(`!!document.getElementById("widgetTasks")`, "виджет");
        await sleep(300);
        await shot(`${dir}widget-${phase}.png`, { clip: await clipOf(".widget-shell") });
      }
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    }
  } finally {
    if (cdp) {
      try { await cdp.send("Browser.close"); } catch (error) { /* уже закрыт */ }
    }
    await sleep(300);
    chrome.kill();
    server.close();
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch (error) { /* профиль подчистится системой */ }
  }
  console.log(`\nГотово: ${written.length} снимков в ${OUT}`);
}

main().catch((error) => {
  console.error("Упало:", error.message);
  process.exit(1);
});
