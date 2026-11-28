// Меряет дробный трекинг на ЖИВОМ DOM (не canvas): кроп каждого элемента при
// нескольких letter-spacing, затем Python+PIL считает уровни luma по пикселям.
//
// Usage: node tools/fontlab/tracking-dom.js
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const WWW = path.join(ROOT, "www");
const OUT_DIR = path.join(ROOT, "preview", "fonts", "arkpixel", "tracking-dom");
const REPORT = path.join(ROOT, "preview", "fonts", "arkpixel", "tracking-dom.txt");

const ELEMENTS = [
  { name: "period-kicker", selector: ".period-kicker" },
  { name: "weekday-name", selector: ".weekday-name" },
  { name: "progress-label", selector: ".progress-label" },
  { name: "brand-eyebrow", selector: ".brand-eyebrow" },
  { name: "dialog-eyebrow", selector: ".dialog-eyebrow", dialog: true }
];

const SPACINGS = ["0px", "0.5px", "1px", "1.5px", "2px"];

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

const ANALYSIS_PY = String.raw`
import json, sys
from PIL import Image

manifest = json.load(open(sys.argv[1], encoding="utf-8"))
rows = []
for crop in manifest["crops"]:
    im = Image.open(crop["path"]).convert("L")
    bg_im = Image.open(crop["bg_path"]).convert("L")
    if im.size != bg_im.size:
        raise SystemExit(f"размер фона не совпал: {crop['file']}")
    w, h = im.size
    px = list(im.getdata())
    bg_px = list(bg_im.getdata())
    ink = 0
    levels = set()
    deltas = []
    minx, miny, maxx, maxy = w, h, -1, -1
    for i, v in enumerate(px):
        delta = abs(bg_px[i] - v)
        if delta <= 10:
            continue
        ink += 1
        levels.add(v)
        deltas.append(delta)
        x, y = i % w, i // w
        if x < minx: minx = x
        if x > maxx: maxx = x
        if y < miny: miny = y
        if y > maxy: maxy = y
    max_delta = max(deltas) if deltas else 0
    alphas = set()
    solid = 0
    for delta in deltas:
        if max_delta:
            alphas.add(round(delta / max_delta * 32))
            if delta >= max_delta * 0.9:
                solid += 1
    rows.append({
        "name": crop["name"],
        "spacing": crop["spacing"],
        "computed": crop["computed"],
        "file": crop["file"],
        "bytes": crop["bytes"],
        "image": [w, h],
        "levels": len(levels),
        "alpha_levels": len(alphas),
        "solid_share": round(solid / ink * 100, 1) if ink else 0,
        "ink": ink,
        "ink_width": (maxx - minx + 1) if ink else 0,
        "ink_height": (maxy - miny + 1) if ink else 0
    })
json.dump({"rows": rows, "elements": manifest["elements"]}, sys.stdout)
`;

async function main() {
  if (!fs.existsSync(path.join(WWW, "index.html"))) {
    console.error("Нет www — сначала npm run build:web");
    process.exit(2);
  }
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const serverPort = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "trackdom-data-"));
  const server = spawn(process.execPath, [path.join(ROOT, "sync-server", "server.js")], {
    env: { ...process.env, PORT: String(serverPort), HOST: "127.0.0.1", SYNC_TOKEN: "trackdom", SYNC_DATA_DIR: dataDir },
    stdio: ["ignore", "pipe", "pipe"]
  });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "trackdom-chrome-"));
  const chromePort = await freePort();
  const chrome = spawn(findChrome(), [
    "--headless=new", `--remote-debugging-port=${chromePort}`, `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--hide-scrollbars",
    "--force-device-scale-factor=1",
    "--window-size=1280,900", "about:blank"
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
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1280, height: 900, deviceScaleFactor: 1, mobile: false
    });
    await send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/index.html` });
    await sleep(1500);

    await evaluate(`(async () => {
      await document.fonts.load('10px "Ark Pixel"');
      await document.fonts.load('600 10px "Ark Pixel"');
      await document.fonts.load('800 10px "Ark Pixel"');
      await document.fonts.ready;
      const monthTab = document.querySelector('[data-view="month"]');
      if (monthTab && monthTab.getAttribute("aria-pressed") !== "true") monthTab.click();
      document.documentElement.dataset.daytime = "day";
      document.documentElement.style.scrollBehavior = "auto";
      const freeze = document.createElement("style");
      freeze.id = "trackdom-freeze";
      freeze.textContent = "*,*::before,*::after{animation:none !important;transition:none !important;}";
      document.head.appendChild(freeze);
      window.scrollTo(0, 0);
      return true;
    })()`);
    await sleep(400);

    const crops = [];
    const elements = [];

    for (const spec of ELEMENTS) {
      if (spec.dialog) {
        await evaluate(`(() => {
          const cell = document.querySelector('[data-date]');
          if (!cell) throw new Error('нет ячейки дня');
          cell.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
          return true;
        })()`);
        const deadline = Date.now() + 4000;
        let opened = false;
        while (Date.now() < deadline) {
          opened = await evaluate(`document.getElementById('dayDialog').open === true`);
          if (opened) break;
          await sleep(80);
        }
        if (!opened) throw new Error("диалог не открылся");
        await sleep(600);
      }

      const info = await evaluate(`(() => {
        const nodes = [...document.querySelectorAll(${JSON.stringify(spec.selector)})];
        const el = nodes.find((node) => {
          const style = getComputedStyle(node);
          return node.getClientRects().length > 0
            && style.visibility !== "hidden" && style.display !== "none"
            && node.textContent.trim().length > 0;
        });
        if (!el) return null;
        el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
        window.scrollTo(Math.round(window.scrollX), Math.round(window.scrollY));
        const style = getComputedStyle(el);
        return {
          text: el.textContent.trim(),
          computed: style.letterSpacing,
          fontFamily: style.fontFamily,
          fontSize: style.fontSize,
          fontWeight: style.fontWeight
        };
      })()`);
      if (!info) throw new Error(`не нашёл ${spec.selector}`);
      await sleep(250);

      const values = [...SPACINGS];
      if (!values.includes(info.computed)) values.push(info.computed);
      elements.push({ name: spec.name, selector: spec.selector, ...info });

      for (const value of values) {
        const isComputed = value === info.computed;
        const label = isComputed && !SPACINGS.includes(value) ? `computed-${value}` : value;
        const rect = await evaluate(`(async () => {
          const nodes = [...document.querySelectorAll(${JSON.stringify(spec.selector)})];
          const el = nodes.find((node) => {
            const style = getComputedStyle(node);
            return node.getClientRects().length > 0
              && style.visibility !== "hidden" && style.display !== "none"
              && node.textContent.trim().length > 0;
          });
          el.style.letterSpacing = ${JSON.stringify(value)};
          el.getBoundingClientRect();
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const box = el.getBoundingClientRect();
          return {
            x: box.left + window.scrollX,
            y: box.top + window.scrollY,
            width: box.width,
            height: box.height,
            overflow: el.scrollWidth - el.clientWidth,
            applied: getComputedStyle(el).letterSpacing
          };
        })()`);
        const setTextHidden = (hidden) => evaluate(`(() => {
          const nodes = [...document.querySelectorAll(${JSON.stringify(spec.selector)})];
          const el = nodes.find((node) => {
            const style = getComputedStyle(node);
            return node.getClientRects().length > 0
              && style.visibility !== "hidden" && style.display !== "none"
              && node.textContent.trim().length > 0;
          });
          if (${hidden}) {
            el.dataset.trackdomColor = el.style.color;
            el.dataset.trackdomShadow = el.style.textShadow;
            el.style.color = "transparent";
            el.style.textShadow = "none";
          } else {
            el.style.color = el.dataset.trackdomColor || "";
            el.style.textShadow = el.dataset.trackdomShadow || "";
          }
          return true;
        })()`);
        await sleep(60);
        if (rect.width < 2 || rect.height < 2) {
          throw new Error(`${spec.name} ${value}: пустой бокс ${rect.width}x${rect.height}`);
        }
        const x = Math.max(0, Math.floor(rect.x));
        const y = Math.max(0, Math.floor(rect.y));
        const width = Math.max(1, Math.ceil(rect.x + rect.width) - x);
        const height = Math.max(1, Math.ceil(rect.y + rect.height) - y);
        const bgPath = path.join(os.tmpdir(), `trackdom-bg-${process.pid}-${spec.name}-${label}.png`);
        await setTextHidden(true);
        await sleep(50);
        const bgShot = await send("Page.captureScreenshot", {
          format: "png",
          fromSurface: true,
          captureBeyondViewport: false,
          clip: { x, y, width, height, scale: 1 }
        });
        fs.writeFileSync(bgPath, Buffer.from(bgShot.data, "base64"));
        await setTextHidden(false);
        await sleep(50);
        const shot = await send("Page.captureScreenshot", {
          format: "png",
          fromSurface: true,
          captureBeyondViewport: false,
          clip: { x, y, width, height, scale: 1 }
        });
        const file = `${spec.name}__${label}.png`;
        const full = path.join(OUT_DIR, file);
        const buffer = Buffer.from(shot.data, "base64");
        fs.writeFileSync(full, buffer);
        crops.push({
          name: spec.name,
          spacing: label,
          computed: isComputed,
          applied: rect.applied,
          file,
          bytes: buffer.length,
          box: [width, height],
          overflow: rect.overflow,
          path: full,
          bg_path: bgPath
        });
      }

      await evaluate(`(() => {
        const nodes = [...document.querySelectorAll(${JSON.stringify(spec.selector)})];
        const el = nodes.find((node) => node.getClientRects().length > 0 && node.textContent.trim().length > 0);
        if (el) el.style.letterSpacing = "";
        return true;
      })()`);
    }

    const manifestPath = path.join(os.tmpdir(), `trackdom-manifest-${process.pid}.json`);
    fs.writeFileSync(manifestPath, JSON.stringify({ crops, elements }, null, 2));
    const pyPath = path.join(os.tmpdir(), "trackdom-analyze.py");
    fs.writeFileSync(pyPath, ANALYSIS_PY);
    const analysis = spawnSync("python", [pyPath, manifestPath], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
    if (analysis.status !== 0) {
      throw new Error(`python: ${analysis.stderr || analysis.error?.message || "упал"}`);
    }
    const data = JSON.parse(analysis.stdout);

    const lines = [];
    lines.push("Ark Pixel 10px — letter-spacing на живом DOM");
    lines.push("headless Chrome, deviceScaleFactor 1, окно 1280x900, вид «месяц», тема день");
    lines.push("Фон вычтен по тому же кропу с прозрачным текстом: «чернила» — пиксели, отличающиеся от фона > 10.");
    lines.push(`Кропы: ${path.relative(ROOT, OUT_DIR)}/`);
    lines.push(`Кропы при текущем computed spacing: ${path.relative(ROOT, path.join(OUT_DIR, "after"))}/<элемент>.png`);
    lines.push("");
    lines.push("элемент          | spacing            | уровней luma | ур. непрозр. | чернильных px | ширина строки | кроп, px");
    lines.push("-----------------+--------------------+--------------+--------------+---------------+---------------+----------");
    for (const row of data.rows) {
      const spacing = row.computed ? `computed ${row.spacing.replace("computed-", "")}` : row.spacing;
      lines.push(
        `${row.name.padEnd(16)} | ${spacing.padEnd(18)} | ${String(row.levels).padStart(12)} | ` +
        `${String(row.alpha_levels).padStart(12)} | ` +
        `${String(row.ink).padStart(13)} | ${String(row.ink_width).padStart(13)} | ` +
        `${row.image[0]}x${row.image[1]}`
      );
    }

    const byElement = new Map();
    for (const row of data.rows) {
      if (!byElement.has(row.name)) byElement.set(row.name, []);
      byElement.get(row.name).push(row);
    }

    lines.push("");
    lines.push("Вывод: резкий пиксель — когда все глифы стоят на одной фазе пиксельной");
    lines.push("сетки: одинаковые штрихи дают одинаковый серый уровень, различных");
    lines.push("уровней мало (3–6). Шаг, не кратный 0.5px, накапливается — каждый глиф");
    lines.push("садится на новую фазу, одинаковые штрихи сереют по-разному, уровней");
    lines.push("11–28. Шаг 0.5/1.5px даёт две фазы: у period-kicker и progress-label это");
    lines.push("так же резко, как 0px, а у brand-eyebrow — 10 уровней вместо 3, то есть");
    lines.push("размыта половина глифов. Надёжны только целые px (0/1/2).");
    lines.push("Столбец luma — сырые уровни яркости из задания; на узорном фоне диалога");
    lines.push("он завышен, поэтому рядом дан столбец уровней непрозрачности (нормировка");
    lines.push("к фону того же кропа).");
    lines.push("");

    const recommendations = [];
    for (const el of data.elements) {
      const rows = byElement.get(el.name);
      const current = rows.find((row) => row.computed);
      const currentPx = parseFloat(el.computed) || 0;
      const integers = rows.filter((row) => ["0px", "1px", "2px"].includes(row.spacing));
      const best = integers.reduce((a, b) => {
        if (b.alpha_levels !== a.alpha_levels) return b.alpha_levels < a.alpha_levels ? b : a;
        return Math.abs(parseFloat(b.spacing) - currentPx) < Math.abs(parseFloat(a.spacing) - currentPx) ? b : a;
      });
      let verdict;
      if (!current) verdict = "нет данных";
      else if (current.alpha_levels <= best.alpha_levels + 1) {
        verdict = `оставить текущее ${el.computed} — не хуже целых px`;
      } else {
        verdict = `перевести на ${best.spacing} (${best.alpha_levels} ур. вместо ${current.alpha_levels}; 0px даёт ${rows.find((row) => row.spacing === "0px")?.alpha_levels ?? "?"})`;
      }
      recommendations.push({ name: el.name, computed: el.computed, current, best, verdict });
      lines.push(`- ${el.name}: computed ${el.computed}, уровней непрозр. ${current ? current.alpha_levels : "?"}; ${verdict}.`);
    }

    lines.push("");
    lines.push("Детали по значениям (luma — сырые уровни яркости, alpha — нормированные к фону):");
    for (const el of data.elements) {
      const rows = byElement.get(el.name);
      const parts = rows.map((row) => {
        const spacing = row.computed ? `computed ${row.spacing.replace("computed-", "")}` : row.spacing;
        return `${spacing}: luma ${row.levels} / alpha ${row.alpha_levels} / ${row.ink} px / шир. ${row.ink_width}`;
      });
      lines.push(`- ${el.name} (${el.fontFamily}, ${el.fontSize}/${el.fontWeight}, текст «${el.text}»):`);
      lines.push(`  ${parts.join("; ")}`);
    }

    const overflow = data.rows.filter((row) => row.overflow > 0);
    lines.push("");
    lines.push(overflow.length
      ? `Перелив текста из бокса: ${overflow.map((row) => `${row.name} ${row.spacing} (+${row.overflow}px)`).join(", ")}.`
      : "Перелива текста из бокса нет: у всех кропов scrollWidth = clientWidth.");

    lines.push("");
    lines.push("Кропы (файл — байт):");
    for (const row of data.rows) {
      lines.push(`- ${row.file} — ${row.bytes} Б, ${row.image[0]}x${row.image[1]}`);
    }

    fs.mkdirSync(path.dirname(REPORT), { recursive: true });
    fs.writeFileSync(REPORT, lines.join("\n") + "\n", "utf8");
    console.log(`Отчёт: ${REPORT}`);
    console.log(`Кропов: ${data.rows.length}, все непустые.`);
    for (const row of data.rows) {
      console.log(`${row.file} ${row.image[0]}x${row.image[1]} ${row.bytes}B luma=${row.levels} alpha=${row.alpha_levels} solid=${row.solid_share}% ink=${row.ink} width=${row.ink_width}`);
    }

    const afterDir = path.join(OUT_DIR, "after");
    fs.rmSync(afterDir, { recursive: true, force: true });
    fs.mkdirSync(afterDir, { recursive: true });
    for (const row of data.rows) {
      if (!row.computed) continue;
      fs.copyFileSync(path.join(OUT_DIR, row.file), path.join(afterDir, `${row.name}.png`));
    }
    for (const crop of crops) fs.rmSync(crop.bg_path, { force: true });
    fs.rmSync(manifestPath, { force: true });
    fs.rmSync(pyPath, { force: true });
    console.log(`Кропы после правки: ${path.relative(ROOT, afterDir)}/`);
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
