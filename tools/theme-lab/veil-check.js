// Негативный контроль флага «без множительного слоя» (data-veil="off").
//
// Гейт pixdiff доказывает, что флаг ничего не меняет, пока его нет. Этот скрипт
// доказывает обратное: при data-veil="off" множительный слой и его компенсации
// действительно выключаются, а самостоятельная ночная стилизация (тост) остаётся.
//
// Usage: node tools/theme-lab/veil-check.js
"use strict";
const { spawn, spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const http = require("http");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const WWW = path.join(ROOT, "www");
const STORE_KEY = "cachepixel-v1";

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  const c = [process.env.CHROME_PATH,
    path.join(process.env.ProgramFiles || "", "Google/Chrome/Application/chrome.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "", "Google/Chrome/Application/chrome.exe"),
    path.join(process.env.LOCALAPPDATA || "", "Google/Chrome/Application/chrome.exe")].find((p) => p && fs.existsSync(p));
  if (!c) throw new Error("нет Chrome");
  return c;
}
const freePort = () => new Promise((res, rej) => { const s = require("net").createServer(); s.on("error", rej); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
async function waitForHttp(url, t = 15000) { const e = Date.now() + t; while (Date.now() < e) { try { const r = await fetch(url); if (r.ok) return; } catch (x) {} await sleep(100); } throw new Error("нет " + url); }
function serve(dir) { return http.createServer((req, res) => { const rel = decodeURIComponent(req.url.split("?")[0]); let f = path.join(dir, rel === "/" ? "index.html" : rel); if (!f.startsWith(dir)) { res.writeHead(403); res.end(); return; } if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html"); fs.readFile(f, (err, buf) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { "Content-Type": MIME[path.extname(f).toLowerCase()] || "application/octet-stream" }); res.end(buf); }); }); }
class Cdp {
  constructor(ws) { this.ws = ws; this.id = 1; this.p = new Map(); ws.addEventListener("message", (ev) => { const m = JSON.parse(ev.data); if (m.id && this.p.has(m.id)) { const { resolve, reject } = this.p.get(m.id); this.p.delete(m.id); m.error ? reject(new Error(m.error.message)) : resolve(m.result); } }); }
  static async connect(url) { const ws = new WebSocket(url); await new Promise((res, rej) => { ws.addEventListener("open", res, { once: true }); ws.addEventListener("error", () => rej(new Error("cdp")), { once: true }); }); return new Cdp(ws); }
  send(method, params = {}) { const id = this.id++; return new Promise((res, rej) => { this.p.set(id, { resolve: res, reject: rej }); this.ws.send(JSON.stringify({ id, method, params })); }); }
  async eval(expr) { const r = await this.send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || "eval"); return r.result.value; }
}

// Что снимаем: селектор, псевдо, свойство. Значения сравниваем до/после флага.
const PROBES = [
  [".game-panel", "::after", "content"],
  [".dialog-card", "::after", "content"],
  [".brand-copy", "::after", "content"],
  [".today-chip", "::after", "content"],
  [".period-kicker", null, "color"],            // компенсация под слоем
  [".view-tab:not(.is-active)", null, "color"],
  [".progress-label", null, "color"],
  [".panel-footer", null, "color"],
  [".toast", null, "background-color"],         // самостоятельный — не должен меняться
  [".update-bar", null, "background-color"]
];

const PROBE_EXPR = `(() => {
  const out = {};
  const list = ${JSON.stringify(PROBES)};
  for (const [sel, pseudo, prop] of list) {
    const n = document.querySelector(sel);
    const key = sel + (pseudo || "");
    out[key] = n ? getComputedStyle(n, pseudo || undefined).getPropertyValue(prop) : "НЕТ УЗЛА";
  }
  return JSON.stringify(out);
})()`;

// Приложение вешает transition на цвет, поэтому после смены атрибута нужно
// дождаться кадров: иначе computedStyle вернёт ещё старое (переходное) значение.
const SETTLE = `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30))))`;

(async () => {
  const b = spawnSync(process.execPath, ["tools/build-web.js"], { cwd: ROOT, stdio: "inherit" });
  if (b.status !== 0) throw new Error("build-web упал");
  const server = serve(WWW);
  const port = await freePort();
  await new Promise((res) => server.listen(port, "127.0.0.1", res));
  const BASE = `http://127.0.0.1:${port}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "veil-"));
  const cport = await freePort();
  const chrome = spawn(findChrome(), ["--headless=new", `--remote-debugging-port=${cport}`, `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-gpu", "about:blank"], { stdio: ["ignore", "pipe", "pipe"] });
  let cdp = null;
  try {
    await waitForHttp(`${BASE}/index.html`);
    await waitForHttp(`http://127.0.0.1:${cport}/json/version`);
    const list = await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json();
    cdp = await Cdp.connect(list.find((t) => t.type === "page").webSocketDebuggerUrl);
    await cdp.send("Page.enable"); await cdp.send("Runtime.enable");
    await cdp.send("Page.navigate", { url: `${BASE}/index.html` });
    for (let i = 0; i < 100 && !(await cdp.eval(`document.querySelectorAll(".day-cell").length >= 28`)); i++) await sleep(80);

    const store = { version: 4, view: "month", tasks: {}, series: [], settings: { sky: "night", decor: true, motion: "off", dialogAnimation: "off", updateCheck: false, weekStart: 1 } };
    await cdp.eval(`localStorage.setItem(${JSON.stringify(STORE_KEY)}, ${JSON.stringify(JSON.stringify(store))}); localStorage.removeItem("cachepixel-backup"); true`);
    await cdp.send("Page.navigate", { url: `${BASE}/index.html` });
    for (let i = 0; i < 100 && !(await cdp.eval(`document.querySelectorAll(".day-cell").length >= 28`)); i++) await sleep(80);

    const withVeil = JSON.parse(await cdp.eval(`(async () => { document.documentElement.dataset.veil = "on"; document.documentElement.dataset.daytime = "night"; await ${SETTLE}; return ${PROBE_EXPR}; })()`));
    const noVeil = JSON.parse(await cdp.eval(`(async () => { document.documentElement.dataset.veil = "off"; document.documentElement.dataset.daytime = "night"; await ${SETTLE}; return ${PROBE_EXPR}; })()`));

    // Проверка через модуль тем: пак с veil:false сам выставляет флаг.
    const viaTheme = JSON.parse(await cdp.eval(`(async () => {
      delete document.documentElement.dataset.veil;
      window.PixelTheme.apply(document, { id: "forest-night", veil: false, day: { "--paper": "#f4f6e2" } }, { night: true });
      document.documentElement.dataset.daytime = "night";
      await ${SETTLE};
      return ${PROBE_EXPR};
    })()`));
    const backToDefault = JSON.parse(await cdp.eval(`(async () => {
      window.PixelTheme.apply(document, { id: "default" }, {});
      document.documentElement.dataset.daytime = "night";
      await ${SETTLE};
      return ${PROBE_EXPR};
    })()`));

    console.log("проба".padEnd(46), "veil=on".padEnd(26), "veil=off");
    let ok = true;
    for (const [sel, pseudo, prop] of PROBES) {
      const key = sel + (pseudo || "");
      const a = withVeil[key], c = noVeil[key];
      const t = viaTheme[key];
      const d = backToDefault[key];
      const changed = a !== c;
      const isContainer = pseudo === "::after";
      const isToast = /toast|update-bar/.test(sel);
      let verdict = "—";
      if (isContainer) verdict = (a !== "none" && c === "none" && t === "none" && d !== "none") ? "слой снят ✓" : "ОШИБКА ✗";
      else if (isToast) verdict = (!changed && t === a && d === a) ? "не тронут ✓" : "ОШИБКА: изменился ✗";
      else verdict = (changed && t === c && d === a) ? "компенсация снята ✓" : "ОШИБКА: не снята ✗";
      if (verdict.includes("✗")) ok = false;
      console.log(key.padEnd(46), String(a).slice(0, 24).padEnd(26), String(c).slice(0, 24), verdict);
    }
    const themeMatchesOff = PROBES.every(([s, p]) => viaTheme[s + (p || "")] === noVeil[s + (p || "")]);
    const defaultRestored = PROBES.every(([s, p]) => backToDefault[s + (p || "")] === withVeil[s + (p || "")]);
    console.log("\nпак veil:false даёт то же, что флаг вручную:", themeMatchesOff);
    console.log("возврат к встроенной теме восстановил вид:", defaultRestored);
    if (!themeMatchesOff || !defaultRestored) ok = false;
    console.log("\nИТОГ:", ok ? "флаг и пак действуют как задумано" : "ФЛАГ РАБОТАЕТ НЕ ТАК");
    if (!ok) process.exitCode = 1;
  } finally {
    if (cdp) { try { await cdp.send("Browser.close"); } catch (e) {} }
    await new Promise((r) => { let d = false; const done = () => { if (!d) { d = true; r(); } }; chrome.once("exit", done); setTimeout(done, 3000); });
    try { chrome.kill(); } catch (e) {}
    server.close();
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch (e) {}
  }
})().catch((e) => { console.error("Упало:", e.message); process.exit(1); });
