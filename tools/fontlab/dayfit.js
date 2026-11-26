// Сравнивает 10px и 20px у номера дня в мобильной сетке: помещается ли число
// рядом с плашкой «сегодня»/счётчиком и не наезжает ли на строку задач.
// Usage: node tools/fontlab/dayfit.js
"use strict";
const { spawn } = require("child_process");
const fs = require("fs");
const net = require("net");
const os = require("os");
const path = require("path");
const ROOT = path.join(__dirname, "..", "..");
const WWW = path.join(ROOT, "www");
const STORE_KEY = "cachepixel-v1";

function findChrome() { const c = [process.env.CHROME_PATH, path.join(process.env.ProgramFiles || "", "Google/Chrome/Application/chrome.exe"), "/usr/bin/google-chrome"]; for (const p of c) if (p && fs.existsSync(p)) return p; throw new Error("нет Chrome"); }
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.on("error", rej); s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => res(port)); }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitHttp(u, t = 20000) { const d = Date.now() + t; while (Date.now() < d) { try { if ((await fetch(u)).ok) return; } catch (e) { } await sleep(120); } throw new Error("нет " + u); }
function buildStore() {
  const n = new Date(); const p = (v) => String(v).padStart(2, "0");
  const iso = (d) => `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(d)}`;
  const t = {};
  for (const d of [2, 4, 8, 12, 16, 20, 24, 28]) t[iso(d)] = [{ id: "x" + d, text: "зарядка по утрам и вечером", done: false, createdAt: Date.now(), updatedAt: Date.now(), time: null, remindAt: null }];
  t[iso(n.getDate())] = [{ id: "t", text: "полить цветы у окна", done: false, createdAt: Date.now(), updatedAt: Date.now(), time: null, remindAt: null }];
  return { version: 4, view: "month", tasks: t, series: [], settings: { showHolidays: true, profile: "auto", density: "comfortable", motion: "off", dialogAnimation: "off", decor: true, sky: "day", holiday: "auto", weekStart: 1, updateCheck: false, updatedAt: Date.now() } };
}

(async () => {
  const sp = await freePort();
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "df-"));
  const server = spawn(process.execPath, [path.join(ROOT, "sync-server", "server.js")], { env: { ...process.env, PORT: String(sp), HOST: "127.0.0.1", SYNC_TOKEN: "x", SYNC_DATA_DIR: data }, stdio: "ignore" });
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "dfchrome-"));
  const cp = await freePort();
  const chrome = spawn(findChrome(), ["--headless=new", `--remote-debugging-port=${cp}`, `--user-data-dir=${prof}`, "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
  const BASE = `http://127.0.0.1:${sp}`;
  let ws;
  try {
    await waitHttp(`${BASE}/index.html`); await waitHttp(`http://127.0.0.1:${cp}/json/version`);
    const targets = await (await fetch(`http://127.0.0.1:${cp}/json/list`)).json();
    ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener("open", r, { once: true }));
    let id = 1; const pend = new Map();
    ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const { res, rej } = pend.get(m.id); pend.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); } });
    const send = (m, p = {}) => new Promise((res, rej) => { pend.set(id, { res, rej }); ws.send(JSON.stringify({ id: id++, method: m, params: p })); });
    const ev = async (x) => { const r = await send("Runtime.evaluate", { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
    await send("Page.enable"); await send("Runtime.enable");
    for (const W of [390, 360, 320]) {
      await send("Emulation.setDeviceMetricsOverride", { width: W, height: 844, deviceScaleFactor: 1, mobile: false });
      await send("Page.navigate", { url: `${BASE}/index.html` });
      for (let i = 0; i < 60 && !(await ev(`document.querySelectorAll(".day-cell").length>=28`)); i += 1) await sleep(100);
      await ev(`localStorage.setItem(${JSON.stringify(STORE_KEY)}, ${JSON.stringify(JSON.stringify(buildStore()))}); true`);
      await send("Page.navigate", { url: `${BASE}/index.html` });
      for (let i = 0; i < 60 && !(await ev(`document.querySelectorAll(".day-cell").length>=28`)); i += 1) await sleep(100);
      console.log(`\nокно ${W}px:`);
      for (const size of [10, 20]) {
        // Правку кегля делаем через CSSOM (el.style), а не <style>/link: инлайновый
        // <style> режет CSP (style-src 'self'), а установка свойства через CSSOM
        // под CSP не подпадает. Заливаем на все ячейки сразу — так виден худший случай.
        const r = await ev(`(async () => {
          await document.fonts.ready;
          const cells=[...document.querySelectorAll(".day-cell")];
          for(const c of cells){ const n=c.querySelector(".day-number"); if(n) n.style.fontSize="${size}px"; }
          await new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));
          let collide=0, cellOver=0;
          for(const c of cells){
            const num=c.querySelector(".day-number"), top=c.querySelector(".day-top");
            if(!num||!top) continue;
            const nr=num.getBoundingClientRect(), tr=top.getBoundingClientRect(), cr=c.getBoundingClientRect();
            if(nr.bottom>tr.bottom+1) collide++;
            if(nr.right>cr.right-2) cellOver++;
          }
          const first=cells.find(c=>c.querySelector(".day-number"));
          const n=first.querySelector(".day-number");
          const cs=getComputedStyle(n);
          const out={size:${size}, applied:cs.fontSize, fam:cs.fontFamily.split(",")[0].trim(), numH:+n.getBoundingClientRect().height.toFixed(1), rowH:+first.querySelector(".day-top").getBoundingClientRect().height.toFixed(1), collide, cellOver, cellH:+first.getBoundingClientRect().height.toFixed(1)};
          for(const c of cells){ const x=c.querySelector(".day-number"); if(x) x.style.fontSize=""; }
          return JSON.stringify(out);
        })()`);
        console.log("   " + r);
      }
    }
  } finally {
    try { if (ws) ws.close(); } catch (e) { }
    chrome.kill(); server.kill(); await sleep(300);
    fs.rmSync(data, { recursive: true, force: true }); fs.rmSync(prof, { recursive: true, force: true });
  }
})().catch((e) => { console.error("упало:", e.message); process.exit(1); });
