// Аудит читаемости темы: находит текст с контрастом ниже порога (WCAG) в
// отрендеренном интерфейсе с включённым паком. Печатает селектор, цвет, фон и
// отношение — по нему и правятся токены.
//
// Usage: node tools/theme-lab/theme-audit.js <pack.json> [day|night|both]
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
  const now = new Date(FIXED_NOW); const y = now.getFullYear(), m = now.getMonth();
  const p = (v) => String(v).padStart(2, "0"); const stamp = 1764000000000;
  const today = `${y}-${p(m + 1)}-${p(now.getDate())}`;
  const labels = ["полить цветы в саду", "позвонить маме", "сдать отчёт", "забрать посылку", "встреча с командой", "купить корм коту", "постирать шторы", "проверить баланс"];
  const tasks = {};
  [1, 4, 9, 14, 18, 23, 27, 28].forEach((d, i) => { const iso = `${y}-${p(m + 1)}-${p(Math.min(d, 28))}`; if (iso === today) return; (tasks[iso] = tasks[iso] || []).push({ id: `s${i}`, text: labels[i], done: i === 1, createdAt: stamp, updatedAt: stamp, time: i % 2 === 0 ? "09:00" : null, remindAt: null }); });
  (tasks[today] = tasks[today] || []).push({ id: "st1", text: "полить цветы у окна", done: false, createdAt: stamp, updatedAt: stamp, time: null, remindAt: null });
  (tasks[today] = tasks[today] || []).push({ id: "st2", text: "забрать заказ из пункта выдачи вечером", done: true, createdAt: stamp, updatedAt: stamp, time: null, remindAt: null });
  (tasks[today] = tasks[today] || []).push({ id: "st3", text: "позвонить врачу ровно в полдень", done: false, createdAt: stamp, updatedAt: stamp, time: "12:00", remindAt: null });
  return { version: 4, view: "month", tasks, series: [{ id: "s1", text: "зарядка по утрам", freq: "daily", start: today, end: null, time: "08:00", createdAt: stamp, updatedAt: stamp, exceptions: {} }], settings: { showHolidays: true, profile: "auto", density: "comfortable", motion: "off", dialogAnimation: "off", decor: true, sky: "day", holiday: "auto", weekStart: 1, updateCheck: false, updatedAt: stamp } };
}

// Возвращает список текстов, у которых контраст ниже нормы.
const AUDIT = `((stateName) => {
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const parse = (s) => { const m = /rgba?\\(([^)]+)\\)/.exec(s || ""); if (!m) return null; const p = m[1].split(/[,\\/ ]+/).filter(Boolean).map(Number); if (p.length < 3) return null; return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] }; };
  const blend = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const effBg = (el) => { let acc = null, n = el; while (n) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { acc = acc ? blend(acc, c) : c; if (acc.a >= 0.999) return acc; } n = n.parentElement; } return acc || { r: 255, g: 255, b: 255, a: 1 }; };
  const ratio = (a, b) => { const L1 = lum(a), L2 = lum(b); const hi = Math.max(L1, L2), lo = Math.min(L1, L2); return (hi + 0.05) / (lo + 0.05); };
  const out = [];
  for (const el of document.querySelectorAll("*")) {
    if (el.closest(".sr-only")) continue;
    let text = ""; for (const ch of el.childNodes) if (ch.nodeType === 3) text += ch.textContent;
    text = text.trim(); if (!text) continue;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.1) continue;
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
    let fg = parse(cs.color); if (!fg) continue;
    const bg = effBg(el);
    if (fg.a < 0.99) fg = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 };
    const cr = ratio(fg, bg);
    const size = parseFloat(cs.fontSize); const large = size >= 19 || (size >= 14 && parseInt(cs.fontWeight, 10) >= 700);
    const need = large ? 3 : 4.5;
    if (cr < need) {
      const cls = el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\\s+/).slice(0, 2).join(".") : "";
      out.push({ sel: el.tagName.toLowerCase() + cls, text: text.slice(0, 28), color: cs.color, bg: "rgb(" + Math.round(bg.r) + ", " + Math.round(bg.g) + ", " + Math.round(bg.b) + ")", size: size, cr: Math.round(cr * 100) / 100, need: need });
    }
  }
  out.sort((a, b) => a.cr - b.cr);
  return JSON.stringify({ state: stateName, failures: out.length, worst: out.slice(0, 30) });
})`;

(async () => {
  const packPath = process.argv[2];
  if (!packPath) { console.error("Usage: node tools/theme-lab/theme-audit.js <pack.json> [day|night|both]"); process.exit(2); }
  const pack = JSON.parse(fs.readFileSync(packPath, "utf8"));
  const phaseArg = process.argv[3] || "both";
  const phases = phaseArg === "both" ? ["day", "night"] : [phaseArg];

  const b = spawnSync(process.execPath, ["tools/build-web.js"], { cwd: ROOT, stdio: "inherit" });
  if (b.status !== 0) throw new Error("build-web упал");

  const server = serve(WWW); const port = await freePort(); await new Promise((r) => server.listen(port, "127.0.0.1", r));
  const BASE = `http://127.0.0.1:${port}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "audit-")); const cport = await freePort();
  const chrome = spawn(findChrome(), ["--headless=new", `--remote-debugging-port=${cport}`, `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", "about:blank"], { stdio: ["ignore", "pipe", "pipe"] });
  let cdp = null;
  try {
    await waitForHttp(`${BASE}/index.html`);
    await waitForHttp(`http://127.0.0.1:${cport}/json/version`);
    const list = await (await fetch(`http://127.0.0.1:${cport}/json/list`)).json();
    cdp = await Cdp.c(list.find((t) => t.type === "page").webSocketDebuggerUrl);
    await cdp.send("Page.enable"); await cdp.send("Runtime.enable");
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: FIXED_CLOCK });
    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp.send("Page.navigate", { url: `${BASE}/index.html` });
    await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "стартовый экран");

    const openState = async (state, phase) => {
      const setPhase = `(() => {
        const s = JSON.parse(localStorage.getItem(${JSON.stringify(STORE_KEY)}));
        s.settings.sky = ${JSON.stringify(phase)};
        localStorage.setItem(${JSON.stringify(STORE_KEY)}, JSON.stringify(s));
        document.documentElement.dataset.daytime = ${JSON.stringify(phase)};
        window.PixelTheme.apply(document, ${JSON.stringify(pack)}, { night: ${phase === "night"} });
        return true;
      })()`;
      await cdp.eval(`document.querySelectorAll("dialog[open]").forEach((d) => d.close()); true`);
      await cdp.eval(setPhase);
      if (state === "settings") {
        await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
        await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "настройки");
        await cdp.eval(setPhase);
      } else if (state === "day") {
        const today = await cdp.eval(`(() => { const d = new Date(); const p = (v) => String(v).padStart(2,"0"); return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate()); })()`);
        await cdp.eval(`(() => { const c = document.querySelector('.day-cell[data-date="' + ${JSON.stringify(today)} + '"]'); if (c) c.click(); return true; })()`);
        await cdp.waitFor(`document.querySelector("#dayDialog").open === true`, "окно дня");
        await cdp.eval(setPhase);
      }
      await sleep(250);
    };

    for (const phase of phases) {
      await cdp.eval(`localStorage.setItem(${JSON.stringify(STORE_KEY)}, ${JSON.stringify(JSON.stringify(buildStore()))}); localStorage.removeItem("cachepixel-backup"); true`);
      await cdp.send("Page.navigate", { url: `${BASE}/index.html` });
      await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "сетка");
      for (const state of ["month", "day", "settings"]) {
        await openState(state, phase);
        const res = JSON.parse(await cdp.eval(`(${AUDIT})(${JSON.stringify(state)})`));
        console.log(`\n=== ${phase} / ${state}: провалов контраста ${res.failures} ===`);
        for (const f of res.worst) console.log(`  ${String(f.cr).padStart(5)} (нужно ${f.need})  ${f.sel.padEnd(34)} ${f.color} на ${f.bg}  «${f.text}»`);
      }
    }
  } finally {
    if (cdp) { try { await cdp.send("Browser.close"); } catch (e) {} }
    await new Promise((r) => { let d = false; const done = () => { if (!d) { d = true; r(); } }; chrome.once("exit", done); setTimeout(done, 3000); });
    try { chrome.kill(); } catch (e) {}
    server.close();
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch (e) {}
  }
})().catch((e) => { console.error("Упало:", e.message); process.exit(1); });
