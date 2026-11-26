// Подбирает кегли тулбара эмпирически: для каждой комбинации (view-tab, tool-btn)
// вставляет правила и мерит, влезает ли тулбар в одну строку.
// Usage: node tools/fontlab/toolbar-fit.js
"use strict";
const { spawn } = require("child_process");
const fs = require("fs");
const net = require("net");
const os = require("os");
const path = require("path");
const ROOT = path.join(__dirname, "..", "..");
const WWW = path.join(ROOT, "www");
const STORE_KEY = "cachepixel-v1";

function findChrome() {
  const c = [process.env.CHROME_PATH, path.join(process.env.ProgramFiles || "", "Google/Chrome/Application/chrome.exe"), path.join(process.env.LocalAppData || "", "Google/Chrome/Application/chrome.exe"), "/usr/bin/google-chrome"];
  for (const p of c) if (p && fs.existsSync(p)) return p;
  throw new Error("Chrome не найден");
}
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.on("error", rej); s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => res(port)); }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitHttp(url, t = 20000) { const d = Date.now() + t; while (Date.now() < d) { try { if ((await fetch(url)).ok) return true; } catch (e) { } await sleep(120); } throw new Error("нет " + url); }

function buildStore(sky) {
  const n = new Date(); const p = (v) => String(v).padStart(2, "0");
  const iso = `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`;
  return { version: 4, view: "month", tasks: { [iso]: [{ id: "a", text: "дело", done: false, createdAt: Date.now(), updatedAt: Date.now(), time: null, remindAt: null }] }, series: [], settings: { showHolidays: true, profile: "auto", density: "comfortable", motion: "off", dialogAnimation: "off", decor: true, sky, holiday: "auto", weekStart: 1, updateCheck: false, updatedAt: Date.now() } };
}

(async () => {
  const sp = await freePort();
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "tbfit-"));
  const server = spawn(process.execPath, [path.join(ROOT, "sync-server", "server.js")], { env: { ...process.env, PORT: String(sp), HOST: "127.0.0.1", SYNC_TOKEN: "x", SYNC_DATA_DIR: data }, stdio: "ignore" });
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "tbchrome-"));
  const cp = await freePort();
  const chrome = spawn(findChrome(), ["--headless=new", `--remote-debugging-port=${cp}`, `--user-data-dir=${prof}`, "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
  const BASE = `http://127.0.0.1:${sp}`;
  let ws;
  try {
    await waitHttp(`${BASE}/index.html`);
    await waitHttp(`http://127.0.0.1:${cp}/json/version`);
    const targets = await (await fetch(`http://127.0.0.1:${cp}/json/list`)).json();
    const page = targets.find((t) => t.type === "page");
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener("open", r, { once: true }));
    let id = 1; const pend = new Map();
    ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const { res, rej } = pend.get(m.id); pend.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); } });
    const send = (method, params = {}) => new Promise((res, rej) => { pend.set(id, { res, rej }); ws.send(JSON.stringify({ id: id++, method, params })); });
    const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
    await send("Page.enable"); await send("Runtime.enable");
    for (const W of [1280, 1100, 900, 760, 640, 390]) {
      await send("Emulation.setDeviceMetricsOverride", { width: W, height: 900, deviceScaleFactor: 1, mobile: false });
      await send("Page.navigate", { url: `${BASE}/index.html` });
      for (let i = 0; i < 60 && !(await ev(`document.querySelectorAll(".day-cell").length>=28`)); i += 1) await sleep(100);
      await ev(`localStorage.setItem(${JSON.stringify(STORE_KEY)}, ${JSON.stringify(JSON.stringify(buildStore("day")))}); true`);
      await send("Page.navigate", { url: `${BASE}/index.html` });
      for (let i = 0; i < 60 && !(await ev(`document.querySelectorAll(".day-cell").length>=28`)); i += 1) await sleep(100);
      console.log(`\nширина окна ${W}:`);
      for (const [tab, tool] of [[20, 20], [20, 10], [10, 10], [20, 15]]) {
        const r = await ev(`(() => {
          let s=document.getElementById("__probe"); if(!s){s=document.createElement("style");s.id="__probe";document.head.appendChild(s);} 
          s.textContent = '.view-tab{font-size:${tab}px !important} .pixel-btn{font-size:${tool}px !important}';
          const tb=document.querySelector(".toolbar");
          const rows=[...new Set([...document.querySelectorAll(".toolbar > *")].map(n=>Math.round(n.getBoundingClientRect().top)))];
          const crowd=[...document.querySelectorAll(".tool-switcher .pixel-btn, .utility-tools .pixel-btn")].map(n=>n.scrollWidth>n.clientWidth+1);
          return JSON.stringify({toolbarH:Math.round(tb.getBoundingClientRect().height), rows:rows.length, anyClipped:crowd.some(Boolean), scroll:tb.scrollWidth>tb.clientWidth+1});
        })()`);
        const j = JSON.parse(r);
        console.log(`  табы ${String(tab).padStart(2)} / кнопки ${String(tool).padStart(2)}: строк=${j.rows} высота=${j.toolbarH} обрезано=${j.anyClipped} перелив=${j.scroll}`);
      }
    }
  } finally {
    try { if (ws) ws.close(); } catch (e) { }
    chrome.kill(); server.kill(); await sleep(300);
    fs.rmSync(data, { recursive: true, force: true }); fs.rmSync(prof, { recursive: true, force: true });
  }
})().catch((e) => { console.error("упало:", e.message); process.exit(1); });
