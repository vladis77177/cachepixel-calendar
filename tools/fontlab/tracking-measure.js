// Измеряет, смазывает ли дробный трекинг пиксельный шрифт — по пикселям, а не на словах.
//
// Как измеряем: рисуем одну и ту же строку на canvas в Ark Pixel 10px при разных
// letter-spacing и считаем, сколько РАЗНЫХ уровней яркости даёт растр. У резкого
// пиксельного глифа уровней всего два (чернила и фон); размытие добавляет
// промежуточные. Плюс считаем долю полутоновых пикселей.
//
// Usage: node tools/fontlab/tracking-measure.js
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
    "/usr/bin/google-chrome"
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
    } catch (error) { /* поднимается */ }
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
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "trackm-data-"));
  const server = spawn(process.execPath, [path.join(ROOT, "sync-server", "server.js")], {
    env: { ...process.env, PORT: String(serverPort), HOST: "127.0.0.1", SYNC_TOKEN: "trackm", SYNC_DATA_DIR: dataDir },
    stdio: ["ignore", "pipe", "pipe"]
  });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "trackm-chrome-"));
  const chromePort = await freePort();
  const chrome = spawn(findChrome(), [
    "--headless=new", `--remote-debugging-port=${chromePort}`, `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-gpu",
    "--window-size=900,600", "about:blank"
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
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        const { resolve, reject } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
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
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || "ошибка");
      return result.result.value;
    };

    await send("Runtime.enable");
    await send("Page.enable");
    await send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/index.html` });
    await sleep(1200);

    // Строка — реальная подпись интерфейса в верхнем регистре, как в приложении.
    const result = await evaluate(`(async () => {
      await document.fonts.load('10px "Ark Pixel"');
      await document.fonts.ready;
      const sample = "МЕСЯЧНЫЙ ВИД · 48-Я НЕДЕЛЯ ГОДА 2026";
      const spacings = [0, 0.5, 1, 1.3, 1.4, 2];
      const out = [];
      for (const spacing of spacings) {
        const canvas = document.createElement("canvas");
        canvas.width = 360;
        canvas.height = 24;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "#000000";
        ctx.font = '10px "Ark Pixel"';
        ctx.letterSpacing = spacing + "px";
        ctx.textBaseline = "top";
        ctx.fillText(sample, 0, 4);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        const levels = new Set();
        let ink = 0;
        let mid = 0;
        for (let i = 0; i < data.length; i += 4) {
          const value = data[i];
          if (value > 250) continue;      // фон
          ink += 1;
          if (value > 5) mid += 1;        // не чистые чернила — полутон от сглаживания
          levels.add(value);
        }
        out.push({
          spacing,
          levels: levels.size,
          ink,
          mid,
          midShare: ink ? Math.round((mid / ink) * 1000) / 10 : 0,
          width: ctx.measureText(sample).width
        });
      }
      return out;
    })()`);

    const lines = [];
    lines.push("Ark Pixel 10px, line: МЕСЯЧНЫЙ ВИД · 48-Я НЕДЕЛЯ ГОДА 2026");
    lines.push("");
    lines.push("tracking   distinct luma levels   mid-tone pixels   string width");
    for (const row of result) {
      lines.push(
        `${String(row.spacing).padStart(6)}px   ${String(row.levels).padStart(14)}   ` +
        `${String(row.mid).padStart(6)} of ${String(row.ink).padEnd(5)} (${String(row.midShare).padStart(4)}%)   ` +
        `${row.width.toFixed(1)}`
      );
    }
    const clean = result.find((row) => row.spacing === 0);
    const fractional = result.find((row) => row.spacing === 1.4);
    lines.push("");
    lines.push(`Distinct luma levels: whole tracking 0px -> ${clean.levels}, fractional 1.4px -> ${fractional.levels}.`);
    lines.push("More levels = more anti-aliasing = the glyphs sit on fractional positions.");
    lines.push("");
    lines.push("The mid-tone share is NOT usable here: Chrome's canvas anti-aliases the run");
    lines.push("itself, so even 0px tracking shows ~92% mid-tones. Levels is the signal.");

    // Пишем в файл: консоль Windows режет часть символов на кириллице.
    const out = path.join(ROOT, "preview", "fonts", "arkpixel", "tracking.txt");
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, lines.join("\n") + "\n");
    console.log(`Отчёт: ${out}`);
  } finally {
    try { if (socket) socket.close(); } catch (error) { /* как есть */ }
    chrome.kill();
    server.kill();
    await sleep(300);
    fs.rmSync(dataDir, { recursive: true, force: true });
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch (error) { /* ОС удалит */ }
  }
}

main().catch((error) => {
  console.error("Проба упала:", error.message);
  process.exit(1);
});
