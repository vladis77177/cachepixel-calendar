// Проба: доходит ли вставленный <style> до страницы приложения.
// Проверяем не «на глаз», а по вычисленному цвету и по факту нарушения CSP в консоли.
// Usage: node tools/fontlab/probe-csp.js
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const WWW = path.join(ROOT, "www");

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    path.join(process.env.ProgramFiles || "", "Google/Chrome/Application/chrome.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "", "Google/Chrome/Application/chrome.exe"),
    path.join(process.env.LOCALAPPDATA || "", "Google/Chrome/Application/chrome.exe"),
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  ];
  for (const candidate of candidates) if (candidate && fs.existsSync(candidate)) return candidate;
  throw new Error("Chrome не найден");
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForHttp(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch (error) {
      /* ещё поднимается */
    }
    await sleep(120);
  }
  throw new Error(`не дождался ${url}`);
}

async function main() {
  if (!fs.existsSync(path.join(WWW, "index.html"))) {
    console.error("Нет www — сначала npm run build:web");
    process.exit(2);
  }
  const serverPort = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "probe-data-"));
  const server = spawn(process.execPath, [path.join(ROOT, "sync-server", "server.js")], {
    env: { ...process.env, PORT: String(serverPort), HOST: "127.0.0.1", SYNC_TOKEN: "probe", SYNC_DATA_DIR: dataDir },
    stdio: ["ignore", "pipe", "pipe"]
  });

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "probe-chrome-"));
  const chromePort = await freePort();
  const chrome = spawn(findChrome(), [
    "--headless=new",
    `--remote-debugging-port=${chromePort}`,
    `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-gpu",
    "about:blank"
  ], { stdio: ["ignore", "pipe", "pipe"] });

  let socket = null;
  try {
    await waitForHttp(`http://127.0.0.1:${serverPort}/index.html`);
    await waitForHttp(`http://127.0.0.1:${chromePort}/json/version`);
    const targets = await (await fetch(`http://127.0.0.1:${chromePort}/json/list`)).json();
    const page = targets.find((target) => target.type === "page" && target.webSocketDebuggerUrl);
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", () => reject(new Error("CDP не открылся")), { once: true });
    });

    let nextId = 1;
    const pending = new Map();
    const consoleMessages = [];
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        const { resolve, reject } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
        return;
      }
      if (message.method === "Runtime.consoleAPICalled") {
        consoleMessages.push((message.params.args || []).map((arg) => arg.value ?? arg.description ?? "").join(" "));
      }
      if (message.method === "Log.entryAdded") {
        consoleMessages.push(`[${message.params.entry.source}] ${message.params.entry.text}`);
      }
    });
    const send = (method, params = {}) => {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
      });
    };
    const evaluate = async (expression) => {
      const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || "ошибка в выражении");
      return result.result.value;
    };

    await send("Runtime.enable");
    await send("Log.enable");
    await send("Page.enable");
    await send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/index.html` });
    for (let i = 0; i < 60; i += 1) {
      if (await evaluate(`Boolean(document.querySelector("#periodTitle"))`)) break;
      await sleep(100);
    }

    const before = await evaluate(`getComputedStyle(document.querySelector("#periodTitle")).color`);
    const injected = await evaluate(`(() => {
      const style = document.createElement("style");
      style.textContent = "#periodTitle{color:rgb(255,0,0)!important}";
      document.head.appendChild(style);
      return { sheets: document.styleSheets.length, rules: (() => { try { return style.sheet ? style.sheet.cssRules.length : -1; } catch (error) { return -2; } })() };
    })()`);
    await sleep(200);
    const after = await evaluate(`getComputedStyle(document.querySelector("#periodTitle")).color`);

    const linkProbe = await evaluate(`(async () => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "/app.mobile.css";
      const loaded = await new Promise((resolve) => {
        link.addEventListener("load", () => resolve("load"));
        link.addEventListener("error", () => resolve("error"));
        setTimeout(() => resolve("timeout"), 3000);
        document.head.appendChild(link);
      });
      return loaded;
    })()`);

    const csp = consoleMessages.filter((text) => /Content Security Policy|CSP/i.test(text));

    console.log(`цвет #periodTitle до вставки:   ${before}`);
    console.log(`цвет после вставки <style>:    ${after}`);
    console.log(`вставленный лист:              ${JSON.stringify(injected)}`);
    console.log(`<link rel=stylesheet> с сервера: ${linkProbe}`);
    console.log(`сообщения CSP в консоли:       ${csp.length}`);
    csp.slice(0, 3).forEach((text) => console.log(`  ${text.slice(0, 160)}`));
    console.log("");
    console.log(after === before
      ? "ВСТАВЛЕННЫЙ STYLE НЕ ПРИМЕНИЛСЯ — перекрыть шрифт через <style> нельзя"
      : "style применился — дело не в CSP, ищем дальше");
  } finally {
    try { if (socket) socket.close(); } catch (error) { /* закрываем как есть */ }
    chrome.kill();
    server.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(profile, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error("Проба упала:", error.message);
  process.exit(1);
});
