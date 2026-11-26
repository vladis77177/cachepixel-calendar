// Пиксельный шрифт держит форму только когда глиф попадает на целую точку растра.
// Проверяются две вещи, которые действительно смазывают пиксель:
//   1) кегль не кратен 10 — прямое нарушение сетки шрифта (главный дефект);
//   2) дробный letter-spacing — каждая следующая литера сдвигается на дробную
//      часть пикселя, и к концу строки глифы уходят с сетки.
// Дробное положение самого элемента (после паддингов и центрирования) дефектом НЕ
// считается: браузер сам ставит базовую линию по целой точке, поэтому в отчёт идёт
// как справка, а не как замечание.
//
// Дробный line-height тоже не дефект формы глифа — высота строки дробная сплошь и
// рядом, — но печатается рядом, потому что при некратной высоте строки многострочный
// пиксельный текст «дрожит» по вертикали.
//
// Usage: node tools/fontlab/pixel-align.js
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
    } catch (error) { /* поднимается */ }
    await sleep(120);
  }
  throw new Error(`не дождался ${url}`);
}

// Что смотрим: элементы, у которых владелец просил пиксельный шрифт.
const TARGETS = [
  [".brand-title", "заголовок бренда"],
  [".brand-eyebrow", "надпись над брендом"],
  [".view-tab[aria-pressed='true']", "вкладка вида"],
  [".period-copy h2", "заголовок периода"],
  [".period-kicker", "надстрочник периода"],
  [".day-number", "число дня"],
  [".task-count", "счётчик дел"],
  [".today-pin", "метка «сегодня»"],
  [".task-pill", "строка дела в ячейке"],
  ["#progressValue", "значение прогресса"],
  ["#progressNote", "подпись прогресса"],
  [".quick-add-label", "подпись быстрого ввода"],
  [".quick-add-input", "поле быстрого ввода"],
  [".pixel-btn.tool-btn", "кнопка панели"],
  [".year-jump-label", "подпись кнопки года"]
];

async function main() {
  if (!fs.existsSync(path.join(WWW, "index.html"))) {
    console.error("Нет www — сначала npm run build:web");
    process.exit(2);
  }
  const serverPort = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "align-data-"));
  const server = spawn(process.execPath, [path.join(ROOT, "sync-server", "server.js")], {
    env: { ...process.env, PORT: String(serverPort), HOST: "127.0.0.1", SYNC_TOKEN: "align", SYNC_DATA_DIR: dataDir },
    stdio: ["ignore", "pipe", "pipe"]
  });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "align-chrome-"));
  const chromePort = await freePort();
  const chrome = spawn(findChrome(), [
    "--headless=new", `--remote-debugging-port=${chromePort}`, `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-gpu",
    "--window-size=1280,900", "--force-device-scale-factor=1", "about:blank"
  ], { stdio: ["ignore", "pipe", "pipe"] });

  let socket = null;
  let exitCode = 0;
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

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/index.html` });
    await sleep(1200);

    const targetsJson = JSON.stringify(TARGETS.map(([selector, label]) => ({ selector, label })));
    const report = await evaluate(`(() => {
      const out = [];
      const targets = ${targetsJson};
      for (const item of targets) {
        const node = document.querySelector(item.selector);
        if (!node) { out.push({ label: item.label, selector: item.selector, missing: true }); continue; }
        const style = getComputedStyle(node);
        const rect = node.getBoundingClientRect();
        const family = style.fontFamily.split(",")[0].replace(/["']/g, "").trim();
        const size = parseFloat(style.fontSize);
        const lineHeight = style.lineHeight === "normal" ? null : parseFloat(style.lineHeight);
        const tracking = style.letterSpacing === "normal" ? 0 : parseFloat(style.letterSpacing);
        const frac = (value) => Math.abs(value - Math.round(value));
        out.push({
          label: item.label,
          selector: item.selector,
          family: family,
          size: size,
          pixelSize: Math.abs(size / 10 - Math.round(size / 10)) < 1e-6,
          lineHeight: lineHeight,
          lineHeightFraction: lineHeight === null ? null : frac(lineHeight),
          tracking: tracking,
          trackingFraction: frac(tracking),
          offsetX: frac(rect.left),
          offsetY: frac(rect.top),
          text: (node.textContent || "").trim().slice(0, 24)
        });
      }
      return out;
    })()`);

    console.log("Шрифт и выравнивание (масштаб 1, окно 1280×900):\n");
    console.log("элемент                          семья       кегль крат.10  трекинг  интерлиньяж  сдвиг");
    const problems = [];
    for (const row of report) {
      if (row.missing) {
        console.log(`${row.label.padEnd(32)} НЕТ ЭЛЕМЕНТА (${row.selector})`);
        continue;
      }
      const pixel = /Ark Pixel/.test(row.family);
      const trackingBad = pixel && row.trackingFraction > 0.02 && row.trackingFraction < 0.98;
      const sizeBad = pixel && !row.pixelSize;
      const lineBad = row.lineHeight !== null && row.lineHeightFraction > 0.02 && row.lineHeightFraction < 0.98;
      const offX = row.offsetX > 0.02 && row.offsetX < 0.98;
      const offY = row.offsetY > 0.02 && row.offsetY < 0.98;
      if (trackingBad || sizeBad) problems.push(row);
      console.log(
        `${(row.label + " " + row.text).slice(0, 32).padEnd(32)} ` +
        `${row.family.slice(0, 10).padEnd(11)} ${String(row.size).padStart(5)} ` +
        `${(row.pixelSize ? " да  " : " НЕТ ")} ` +
        `${(row.tracking + (trackingBad ? " НЕТ" : "")).padStart(8)} ` +
        `${String(row.lineHeight ?? "—").padStart(7)}${lineBad ? " ?" : "  "}   ` +
        `${offX ? "X" : "·"}${offY ? "Y" : "·"}`
      );
    }

    console.log("");
    if (!problems.length) {
      console.log("Замечаний нет: кегли кратны 10, трекинг у пиксельных элементов целый.");
      console.log("Столбик «?» у интерлиньяжа — справочно: при дробной высоте строки");
      console.log("многострочный пиксельный текст дрожит по вертикали, но форма глифа не страдает.");
      console.log("Столбик «сдвиг» — где элемент стоит на дробной координате: браузер выравнивает");
      console.log("базовую линию сам, поэтому это справка, а не дефект.");
    } else {
      exitCode = 1;
      console.log(`Замечаний: ${problems.length}`);
      for (const row of problems) {
        const reasons = [];
        if (!row.pixelSize) reasons.push(`кегль ${row.size} не кратен 10`);
        if (row.trackingFraction > 0.02 && row.trackingFraction < 0.98) reasons.push(`трекинг ${row.tracking} дробный`);
        console.log(`  ${row.label} (${row.selector}): ${reasons.join(", ")}`);
      }
    }
  } finally {
    try { if (socket) socket.close(); } catch (error) { /* как есть */ }
    chrome.kill();
    server.kill();
    await sleep(300);
    fs.rmSync(dataDir, { recursive: true, force: true });
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch (error) { /* профиль удалит ОС */ }
  }
  process.exit(exitCode);
}

main().catch((error) => {
  console.error("Проба упала:", error.message);
  process.exit(1);
});
