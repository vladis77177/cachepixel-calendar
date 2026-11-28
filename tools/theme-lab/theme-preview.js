// Снимки интерфейса с включённой темой: владельцу посмотреть скин глазами.
//
// Собирает www/, гоняет headless Chrome по CDP, для каждой поверхности и фазы
// ставит пак темы (window.PixelTheme.apply) и снимает кадр. Использует тот же
// набор поверхностей, что pixdiff, чтобы «до/после темы» были сопоставимы.
//
// Usage: node tools/theme-lab/theme-preview.js <pack.json> [label]
"use strict";
const { spawn, spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const http = require("http");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT = path.join(__dirname, "theme-shots");
const WWW = path.join(ROOT, "www");
const STORE_KEY = "cachepixel-v1";

const VPS = [{ id: "1280", width: 1280, height: 900 }, { id: "390", width: 390, height: 844 }];
const STATES = ["month", "year", "day", "settings", "search", "widget"];

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((res) => { const s = require("net").createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
async function waitForHttp(url, t = 15000) { const e = Date.now() + t; while (Date.now() < e) { try { const r = await fetch(url); if (r.ok) return; } catch (x) {} await sleep(100); } throw new Error("нет " + url); }
function findChrome() { const c = [process.env.CHROME_PATH, path.join(process.env.ProgramFiles || "", "Google/Chrome/Application/chrome.exe"), path.join(process.env["ProgramFiles(x86)"] || "", "Google/Chrome/Application/chrome.exe"), path.join(process.env.LOCALAPPDATA || "", "Google/Chrome/Application/chrome.exe")].find((p) => p && fs.existsSync(p)); if (!c) throw new Error("нет Chrome"); return c; }
function serve(dir) { return http.createServer((q, s) => { const rel = decodeURIComponent(q.url.split("?")[0]); let f = path.join(dir, rel === "/" ? "index.html" : rel); fs.readFile(f, (e, b) => { if (e) { s.writeHead(404); s.end(); } else { s.writeHead(200, { "Content-Type": MIME[path.extname(f).toLowerCase()] || "application/octet-stream" }); s.end(b); } }); }); }
class Cdp {
  constructor(ws) { this.ws = ws; this.id = 1; this.p = new Map(); ws.addEventListener("message", (ev) => { const m = JSON.parse(ev.data); if (m.id && this.p.has(m.id)) { const o = this.p.get(m.id); this.p.delete(m.id); m.error ? o.reject(new Error(m.error.message)) : o.resolve(m.result); } }); }
  static async c(u) { const ws = new WebSocket(u); await new Promise((r) => ws.addEventListener("open", r, { once: true })); return new Cdp(ws); }
  send(m, p = {}) { const id = this.id++; return new Promise((res, rej) => { this.p.set(id, { resolve: res, reject: rej }); this.ws.send(JSON.stringify({ id, method: m, params: p })); }); }
  async eval(e) { const r = await this.send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "eval"); return r.result.value; }
  async waitFor(expr, msg, t = 8000) { const e = Date.now() + t; while (Date.now() < e) { if (await this.eval(expr)) return; await sleep(80); } throw new Error("не дождался: " + msg); }
}

const FIXED_NOW = new Date(2026, 10, 29, 10, 22, 0, 0).getTime();
const FIXED_CLOCK = `(() => { const F = ${FIXED_NOW}; const R = Date; class D extends R { constructor(...a) { if (!a.length) super(F); else super(...a); } static now() { return F; } } window.Date = D; })();`;

function buildStore() {
  const now = new Date(FIXED_NOW);
  const y = now.getFullYear(), m = now.getMonth();
  const dim = new Date(y, m + 1, 0).getDate();
  const p = (v) => String(v).padStart(2, "0");
  const iso = (d) => `${y}-${p(m + 1)}-${p(Math.min(d, dim))}`;
  const today = `${y}-${p(m + 1)}-${p(now.getDate())}`;
  const stamp = 1764000000000;
  const texts = ["полить цветы в саду", "полить кактус", "Купить подарок бабушке и заехать за продуктами", "позвонить маме", "сдать отчёт", "записаться к врачу", "разобрать почту", "забрать посылку", "встреча с командой", "купить корм коту", "прочитать главу книги", "постирать шторы", "проверить баланс", "записать идеи"];
  const days = [1, 2, 4, 7, 9, 11, 14, 16, 18, 21, 23, 25, 27, 28];
  const tasks = {};
  texts.forEach((t, i) => { const d = iso(days[i % days.length]); if (d === today) return; (tasks[d] = tasks[d] || []).push({ id: `s${i}`, text: t, done: i === 4, createdAt: stamp, updatedAt: stamp, time: i % 3 === 0 ? "09:00" : null, remindAt: null }); });
  (tasks[today] = tasks[today] || []).push({ id: "st1", text: "полить цветы у окна", done: false, createdAt: stamp, updatedAt: stamp, time: null, remindAt: null });
  (tasks[today] = tasks[today] || []).push({ id: "st2", text: "забрать заказ из пункта выдачи вечером", done: true, createdAt: stamp, updatedAt: stamp, time: null, remindAt: null });
  (tasks[today] = tasks[today] || []).push({ id: "st3", text: "позвонить врачу ровно в полдень", done: false, createdAt: stamp, updatedAt: stamp, time: "12:00", remindAt: null });
  return { version: 4, view: "month", tasks, series: [{ id: "s1", text: "зарядка по утрам", freq: "daily", start: today, end: null, time: "08:00", createdAt: stamp, updatedAt: stamp, exceptions: {} }], settings: { showHolidays: true, profile: "auto", density: "comfortable", motion: "off", dialogAnimation: "off", decor: true, sky: "day", holiday: "auto", weekStart: 1, updateCheck: false, updatedAt: stamp } };
}
async function rectOf(cdp, sel) { const v = await cdp.eval(`(() => { const n = document.querySelector(${JSON.stringify(sel)}); if (!n) return "null"; const r = n.getBoundingClientRect(); return JSON.stringify({ x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height }); })()`); return typeof v === "string" ? JSON.parse(v) : v; }

(async () => {
  const packPath = process.argv[2];
  if (!packPath) { console.error("Usage: node tools/theme-lab/theme-preview.js <pack.json> [label]"); process.exit(2); }
  const pack = JSON.parse(fs.readFileSync(packPath, "utf8"));
  const label = process.argv[3] || pack.id || "theme";
  const dir = path.join(OUT, label);
  fs.mkdirSync(dir, { recursive: true });

  const b = spawnSync(process.execPath, ["tools/build-web.js"], { cwd: ROOT, stdio: "inherit" });
  if (b.status !== 0) throw new Error("build-web упал");

  const server = serve(WWW); const port = await freePort(); await new Promise((r) => server.listen(port, "127.0.0.1", r));
  const BASE = `http://127.0.0.1:${port}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "themeprev-")); const cport = await freePort();
  const chrome = spawn(findChrome(), ["--headless=new", `--remote-debugging-port=${cport}`, `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", "about:blank"], { stdio: ["ignore", "pipe", "pipe"] });
  let cdp = null;
  const errors = [];
  try {
    await waitForHttp(`${BASE}/index.html`);
    await waitForHttp(`http://127.0.0.1:${cport}/json/version`);
    const list = await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json();
    cdp = await Cdp.c(list.find((t) => t.type === "page").webSocketDebuggerUrl);
    await cdp.send("Page.enable"); await cdp.send("Runtime.enable");
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: FIXED_CLOCK });
    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await cdp.send("Page.navigate", { url: `${BASE}/index.html` });
    await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "стартовый экран");

    for (const vp of VPS) {
      await cdp.send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.width < 500 });
      for (const phase of ["day", "night"]) {
        for (const state of STATES) {
          const key = `${state}__${phase}`;
          try {
            const isWidget = state === "widget";
            await cdp.eval(`localStorage.setItem(${JSON.stringify(STORE_KEY)}, ${JSON.stringify(JSON.stringify(buildStore()))}); localStorage.removeItem("cachepixel-backup"); true`);
            await cdp.send("Page.navigate", { url: `${BASE}/${isWidget ? "widget.html" : "index.html"}` });
            if (isWidget) await cdp.waitFor(`!!document.getElementById("widgetTasks")`, "виджет");
            else await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "сетка");
            await cdp.eval(`(async () => { try { const r = await navigator.serviceWorker.getRegistrations(); await Promise.all(r.map((x) => x.unregister())); } catch (e) {} return true; })()`);
            await cdp.eval(`void document.body.offsetHeight; true`);

            const setPhase = `(() => {
              const s = JSON.parse(localStorage.getItem(${JSON.stringify(STORE_KEY)}));
              s.settings.sky = ${JSON.stringify(phase)};
              localStorage.setItem(${JSON.stringify(STORE_KEY)}, JSON.stringify(s));
              document.documentElement.dataset.daytime = ${JSON.stringify(phase)};
              window.PixelTheme.apply(document, ${JSON.stringify(pack)}, { night: ${phase === "night"} });
              return true;
            })()`;

            let clip = null;
            if (!isWidget) {
              if (state === "day") {
                const today = await cdp.eval(`(() => { const d = new Date(); const p = (v) => String(v).padStart(2,"0"); return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate()); })()`);
                await cdp.eval(setPhase);
                await cdp.eval(`(() => { const c = document.querySelector('.day-cell[data-date="' + ${JSON.stringify(today)} + '"]'); if (c) c.click(); return true; })()`);
                await cdp.waitFor(`document.querySelector("#dayDialog") && document.querySelector("#dayDialog").open === true`, "окно дня");
                await cdp.eval(setPhase); await sleep(200);
                clip = await rectOf(cdp, "#dayDialog");
              } else if (state === "settings") {
                await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
                await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "настройки");
                await cdp.eval(setPhase); await sleep(150);
                clip = await rectOf(cdp, "#settingsDialog");
              } else if (state === "search") {
                await cdp.eval(`document.querySelector("#searchBtn").click(); true`);
                await cdp.waitFor(`document.querySelector("#searchDialog").open === true`, "поиск");
                await cdp.eval(`(() => { const i = document.querySelector("#searchInput"); i.value = "полить"; i.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
                await cdp.waitFor(`document.querySelectorAll("#searchResults .search-result").length >= 2`, "результаты");
                await cdp.eval(setPhase); await sleep(150);
                clip = await rectOf(cdp, "#searchDialog");
              } else if (state === "year") {
                await cdp.eval(`(() => { const t = document.querySelector('.view-tab[data-view="year"]'); if (t) t.click(); return true; })()`);
                await cdp.waitFor(`document.querySelectorAll(".mini-month").length === 12`, "год");
                await cdp.eval(setPhase); await sleep(200);
              } else { await cdp.eval(setPhase); await sleep(200); }
            } else { await cdp.eval(setPhase); await sleep(200); }

            await cdp.eval(`(() => { document.getAnimations().forEach((a) => { try { const t = a.effect ? a.effect.getTiming() : {}; if (t.iterations === Infinity) { a.pause(); a.currentTime = 0; } } catch (e) {} }); return true; })()`);
            await cdp.eval(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))).then(() => true)`);

            const params = { format: "png" };
            if (clip) { params.clip = { x: clip.x, y: clip.y, width: clip.width, height: clip.height, scale: 1 }; params.captureBeyondViewport = true; }
            const shot = await cdp.send("Page.captureScreenshot", params);
            fs.writeFileSync(path.join(dir, `${key}__${vp.id}.png`), Buffer.from(shot.data, "base64"));
            console.log("shot", key, vp.id, clip ? `${Math.round(clip.width)}x${Math.round(clip.height)}` : `${vp.width}x${vp.height}`);
            await cdp.eval(`document.querySelectorAll("dialog[open]").forEach((d) => d.close()); true`);
          } catch (e) { errors.push(`${key} ${vp.id}: ${e.message}`); console.error("FAIL", key, vp.id, e.message); }
        }
      }
    }
  } finally {
    if (cdp) { try { await cdp.send("Browser.close"); } catch (e) {} }
    await new Promise((r) => { let d = false; const done = () => { if (!d) { d = true; r(); } }; chrome.once("exit", done); setTimeout(done, 3000); });
    try { chrome.kill(); } catch (e) {}
    server.close();
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch (e) {}
  }
  const n = fs.readdirSync(dir).filter((f) => f.endsWith(".png")).length;
  console.log(`\nСнимков темы «${label}»: ${n} в ${dir}; провалов: ${errors.length}`);
  if (errors.length) process.exit(1);
})().catch((e) => { console.error("Упало:", e.message); process.exit(1); });
