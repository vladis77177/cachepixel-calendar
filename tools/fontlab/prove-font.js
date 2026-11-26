// Доказательство загрузки arkpixel10.woff2: сравниваем ширину пробника,
// нарисованного "Ark Pixel", с той же строкой в моноширинном запасном и
// с Pixelify. Если Ark Pixel не загрузился бы, ширины сошлись бы с запасным.
// Usage: node tools/fontlab/prove-font.js
"use strict";
const { spawn } = require("child_process");
const fs = require("fs");
const net = require("net");
const os = require("os");
const path = require("path");
const ROOT = path.join(__dirname, "..", "..");
const WWW = path.join(ROOT, "www");

function findChrome() { const c = [process.env.CHROME_PATH, path.join(process.env.ProgramFiles || "", "Google/Chrome/Application/chrome.exe"), "/usr/bin/google-chrome"]; for (const p of c) if (p && fs.existsSync(p)) return p; throw new Error("нет Chrome"); }
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.on("error", rej); s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => res(port)); }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitHttp(u, t = 20000) { const d = Date.now() + t; while (Date.now() < d) { try { if ((await fetch(u)).ok) return; } catch (e) { } await sleep(120); } throw new Error("нет " + u); }

(async () => {
  if (!fs.existsSync(path.join(WWW, "index.html"))) { console.error("сначала build:web"); process.exit(2); }
  const sp = await freePort();
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "pf-"));
  const server = spawn(process.execPath, [path.join(ROOT, "sync-server", "server.js")], { env: { ...process.env, PORT: String(sp), HOST: "127.0.0.1", SYNC_TOKEN: "x", SYNC_DATA_DIR: data }, stdio: "ignore" });
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "pfchrome-"));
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
    await send("Page.navigate", { url: `${BASE}/index.html` });
    for (let i = 0; i < 60 && !(await ev(`document.querySelectorAll(".day-cell").length>=28`)); i += 1) await sleep(100);
    const out = await ev(`(async () => {
      await document.fonts.ready;
      const probe = "Ноябрь 2026 · 26 ноября";
      const ctx = document.createElement("canvas").getContext("2d");
      const measure = (font) => { ctx.font = font; return +ctx.measureText(probe).width.toFixed(2); };
      const loaded = [...document.fonts].filter(f => f.family.includes("Ark Pixel")).map(f => ({ family: f.family, weight: f.weight, status: f.status }));
      const check16 = document.fonts.check('16px "Ark Pixel"');
      const check10 = document.fonts.check('10px "Ark Pixel"');
      const ark = measure('20px "Ark Pixel"');
      const mono = measure('20px monospace');
      const pix = measure('20px "Pixelify Sans"');
      const nun = measure('20px "Nunito"');
      // Ширина реально применённого шрифта в живом элементе:
      const day = document.querySelector(".day-number");
      const r = document.createRange(); r.selectNodeContents(day);
      const liveW = +r.getBoundingClientRect().width.toFixed(2);
      return JSON.stringify({ loaded, check16, check10, ark, mono, pix, nun, liveDayNumberWidth: liveW, liveDayNumberText: day.textContent });
    })()`);
    console.log(JSON.stringify(JSON.parse(out), null, 2));
    const j = JSON.parse(out);
    const distinct = j.ark !== j.mono && j.ark !== j.pix && j.ark !== j.nun;
    console.log("");
    console.log(j.loaded.some((f) => f.status === "loaded") ? "Ark Pixel в document.fonts со статусом loaded" : "Ark Pixel НЕ в списке загруженных!");
    console.log(distinct ? "ширина пробника отличается от запасных — файл реально применён" : "ШИРИНА СОВПАЛА С ЗАПАСНЫМ — файл не применён!");
  } finally {
    try { if (ws) ws.close(); } catch (e) { }
    chrome.kill(); server.kill(); await sleep(300);
    fs.rmSync(data, { recursive: true, force: true }); fs.rmSync(prof, { recursive: true, force: true });
  }
})().catch((e) => { console.error("упало:", e.message); process.exit(1); });
