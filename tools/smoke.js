// Прогон основных сценариев в живом Chrome: страница грузится с сервера
// синхронизации, дальше приложение работает как у пользователя.
// Проверяем: быстрые дела, окно дня, время напоминания, серия, отметка
// «выполнено», удаление могилой, «очистить данные», сохранность после перезагрузки.
// Usage: node tools/smoke.js   (сначала npm run build:web)
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const WWW = path.join(ROOT, "www");
const STORE_KEY = "cachepixel-v1";
const BACKUP_KEY = "cachepixel-backup";
// Ключ прежнего бренда: его данные должны сами переехать на новый ключ.
const LEGACY_STORE_KEY = "pixel-calendar-2027-v1";

const results = [];
let crashed = false;

function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "OK  " : "FAIL"}  ${name}${detail && !ok ? ` — ${detail}` : ""}`);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/snap/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    path.join(process.env.ProgramFiles || "", "Google/Chrome/Application/chrome.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "", "Google/Chrome/Application/chrome.exe"),
    path.join(process.env.LOCALAPPDATA || "", "Google/Chrome/Application/chrome.exe"),
    path.join(process.env.ProgramFiles || "", "Microsoft/Edge/Application/msedge.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "", "Microsoft/Edge/Application/msedge.exe")
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  throw new Error("Не нашёл Chrome/Edge для прогона");
}

async function freePort() {
  const net = require("net");
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitForHttp(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch (error) {
      // сервер ещё поднимается
    }
    await sleep(120);
  }
  throw new Error(`Не дождался ${url}`);
}

// Минимальный клиент CDP поверх встроенного в Node WebSocket.
class Cdp {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
        return;
      }
      const handlers = this.listeners.get(message.method) || [];
      for (const handler of handlers) handler(message.params);
    });
  }

  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", () => reject(new Error("CDP: соединение не открылось")), { once: true });
    });
    return new Cdp(socket);
  }

  on(method, handler) {
    const handlers = this.listeners.get(method) || [];
    handlers.push(handler);
    this.listeners.set(method, handlers);
  }

  send(method, params = {}) {
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || "Ошибка в expression");
    }
    return result.result.value;
  }

  async waitFor(expression, message, timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await this.eval(expression)) return true;
      await sleep(80);
    }
    throw new Error(`Не дождался: ${message}`);
  }
}

const readStore = `JSON.parse(localStorage.getItem(${JSON.stringify(STORE_KEY)}) || "null")`;

function isoToday() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

(async () => {
  if (!fs.existsSync(path.join(WWW, "index.html"))) {
    console.error("Нет сборки www — сначала npm run build:web");
    process.exit(2);
  }

  const serverPort = await freePort();
  const serverData = fs.mkdtempSync(path.join(os.tmpdir(), "pixel-smoke-"));
  const server = spawn(process.execPath, [path.join(ROOT, "sync-server", "server.js")], {
    env: {
      ...process.env,
      PORT: String(serverPort),
      HOST: "127.0.0.1",
      SYNC_TOKEN: "smoke-token",
      SYNC_DATA_DIR: serverData
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pixel-chrome-"));
  const chromePort = await freePort();
  const chrome = spawn(
    findChrome(),
    [
      "--headless=new",
      `--remote-debugging-port=${chromePort}`,
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu",
      "--window-size=1280,900",
      "about:blank"
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  );

  let cdp = null;
  try {
    await waitForHttp(`http://127.0.0.1:${serverPort}/index.html`);
    await waitForHttp(`http://127.0.0.1:${chromePort}/json/version`);
    // Работаем с вкладкой: у браузерного эндпоинта нет доменов Page/Runtime.
    const targets = await (await fetch(`http://127.0.0.1:${chromePort}/json/list`)).json();
    const page = targets.find((target) => target.type === "page" && target.webSocketDebuggerUrl);
    if (!page) throw new Error("Chrome не отдал вкладку для подключения");
    cdp = await Cdp.connect(page.webSocketDebuggerUrl);

    const consoleErrors = [];
    const exceptions = [];
    const dialogs = [];

    cdp.on("Runtime.exceptionThrown", (params) => {
      exceptions.push(params.exceptionDetails?.exception?.description || "без описания");
    });
    cdp.on("Runtime.consoleAPICalled", (params) => {
      if (params.type !== "error") return;
      const text = (params.args || []).map((arg) => arg.value ?? arg.description ?? "").join(" ");
      // Проверка обновлений стучится в GitHub — вне сети это не дефект приложения.
      if (/fetch|network|api\.github\.com|Failed to load resource/i.test(text)) return;
      consoleErrors.push(text);
    });
    cdp.on("Page.javascriptDialogOpening", async (params) => {
      dialogs.push(params.message);
      await cdp.send("Page.handleJavaScriptDialog", { accept: true });
    });

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");

    const today = isoToday();

    // 0. Чистая установка: стираем хранилище и загружаемся заново.
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/index.html` });
    await cdp.waitFor(`!!document.querySelector("#calendarView")`, "календарь отрисовался");
    await cdp.eval("localStorage.clear(); sessionStorage.clear(); true");
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/index.html` });
    await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "сетка месяца");

    check(
      "пустая установка: сетка и заголовок периода",
      (await cdp.eval(`document.querySelectorAll(".day-cell").length >= 28 && document.querySelector("#periodTitle").textContent.trim().length > 0`))
    );
    check(
      "пустая установка: хранилище пустое",
      (await cdp.eval(`${readStore} === null || Object.keys((${readStore})?.tasks || {}).length === 0`))
    );

    // 0b. Переезд ключей: данные прежнего бренда читаются и переезжают на новый ключ.
    await cdp.eval(`(() => {
      localStorage.clear();
      localStorage.setItem(${JSON.stringify(LEGACY_STORE_KEY)}, JSON.stringify({
        version: 4,
        view: "month",
        tasks: { ${JSON.stringify(today)}: [{ id: "legacy-1", text: "Смоук: дело из старого ключа", done: false, updatedAt: Date.now() }] },
        series: [],
        settings: {}
      }));
      return true;
    })()`);
    await cdp.eval(`location.reload(); true`);
    await cdp.waitFor(`!!document.querySelector("#calendarView")`, "календарь перечитал старый ключ");
    check("переезд ключей: дело со старого ключа видно", await cdp.eval(
      `(${readStore})?.tasks?.[${JSON.stringify(today)}]?.some((task) => task.text === "Смоук: дело из старого ключа") === true`
    ));
    check("переезд ключей: данные скопированы на новый ключ, старый остался", await cdp.eval(
      `localStorage.getItem(${JSON.stringify(STORE_KEY)}) !== null && localStorage.getItem(${JSON.stringify(LEGACY_STORE_KEY)}) !== null`
    ));
    // Дальше снова чистая установка, чтобы переезд не влиял на остальные сценарии.
    await cdp.eval(`localStorage.clear(); sessionStorage.clear(); true`);
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/index.html` });
    await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "сетка месяца после переезда");

    // 1. Быстрое дело через строку сверху.
    await cdp.eval(`(() => {
      const input = document.querySelector("#quickAddInput");
      input.value = "Смоук: полить цветы";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector("#quickAddForm").requestSubmit();
      return true;
    })()`);
    await cdp.waitFor(
      `(${readStore})?.tasks?.[${JSON.stringify(today)}]?.some((task) => task.text === "Смоук: полить цветы")`,
      "быстрое дело записалось"
    );
    const quickTask = await cdp.eval(
      `(${readStore}).tasks[${JSON.stringify(today)}].find((task) => task.text === "Смоук: полить цветы")`
    );
    check("быстрое дело: записано с отметкой времени", Boolean(quickTask && quickTask.updatedAt > 0), JSON.stringify(quickTask));
    check("быстрое дело: видно в ячейке дня", await cdp.eval(
      `[...document.querySelectorAll('.day-cell[data-date=\\"${today}\\"] .task-pill')].some((node) => node.textContent.includes("полить цветы"))`
    ));

    // Снимок рабочего хранилища пригодится в проверке восстановления после порчи.
    const goodStore = await cdp.eval(`localStorage.getItem(${JSON.stringify(STORE_KEY)})`);

    // 2. Окно дня: дело со временем напоминания.
    await cdp.eval(`document.querySelector('.day-cell[data-date="${today}"]').click(); true`);
    await cdp.waitFor(`document.querySelector("#dayDialog").open`, "окно дня открылось");
    check("окно дня открывается по клику", true);

    await cdp.eval(`(() => {
      document.querySelector("#taskInput").value = "Смоук: звонок";
      document.querySelector("#taskTime").value = "09:30";
      document.querySelector("#taskForm").requestSubmit();
      return true;
    })()`);
    await cdp.waitFor(
      `(${readStore})?.tasks?.[${JSON.stringify(today)}]?.some((task) => task.text === "Смоук: звонок" && task.time === "09:30")`,
      "дело со временем записалось"
    );
    const timed = await cdp.eval(
      `(${readStore}).tasks[${JSON.stringify(today)}].find((task) => task.text === "Смоук: звонок")`
    );
    check("дело со временем: время и напоминание заполнены", Boolean(timed && timed.time === "09:30" && timed.remindAt), JSON.stringify(timed));

    // 3. Отметка «выполнено» галочкой в списке.
    await cdp.eval(`(() => {
      const box = [...document.querySelectorAll("#taskList .task-check")].find((node) => {
        const item = node.closest(".task-item");
        return item && item.textContent.includes("звонок");
      });
      box.click();
      return true;
    })()`);
    await cdp.waitFor(
      `(${readStore})?.tasks?.[${JSON.stringify(today)}]?.some((task) => task.text === "Смоук: звонок" && task.done === true)`,
      "отметка выполнено сохранилась"
    );
    check("отметка «выполнено» записывается", true);

    // 4. Серия с временем.
    await cdp.eval(`(() => {
      document.querySelector("#taskInput").value = "Смоук: зарядка";
      const repeat = document.querySelector("#taskRepeat");
      repeat.value = "daily";
      repeat.dispatchEvent(new Event("change", { bubbles: true }));
      document.querySelector("#taskTime").value = "08:00";
      document.querySelector("#taskForm").requestSubmit();
      return true;
    })()`);
    await cdp.waitFor(`(${readStore})?.series?.some((item) => item.text === "Смоук: зарядка")`, "серия записалась");
    const series = await cdp.eval(`(${readStore}).series.find((item) => item.text === "Смоук: зарядка")`);
    check("серия: правило и время сохранены", Boolean(series && series.freq === "daily" && series.time === "08:00" && series.updatedAt > 0), JSON.stringify(series));
    check("серия: помечена как повтор в списке", await cdp.eval(
      `[...document.querySelectorAll("#taskList .task-item")].some((node) => node.textContent.includes("Смоук: зарядка"))`
    ));

    // 4в. Регресс выноса строк: подписи и числа в карточке серии склеивались
    // («Подряд0 · лучший0 · всего0из 5»), а в placeholder попадала сущность &#10;.
    await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
    await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "настройки открылись для карточки серии");
    const seriesCard = await cdp.eval(`(() => {
      const nums = document.querySelector("#seriesStats .series-card-nums");
      const placeholder = document.querySelector("#templatesInput").placeholder;
      return { nums: nums ? nums.textContent : "", placeholder };
    })()`);
    check("серия: подписи и числа разделены пробелами",
      /Подряд \d+ · лучший \d+ · всего \d+ из \d+/.test(seriesCard.nums), JSON.stringify(seriesCard.nums));
    check("подсказка списка дел: перевод строки, а не &#10;",
      seriesCard.placeholder.includes("\n") && !seriesCard.placeholder.includes("&#10;"),
      JSON.stringify(seriesCard.placeholder));
    await cdp.eval(`(() => { const dialog = document.querySelector("#settingsDialog"); if (dialog.open) dialog.close(); return true; })()`);
    await cdp.waitFor(`document.querySelector("#settingsDialog").open === false`, "настройки закрылись после карточки серии");

    // 4б. Новые частоты: «каждые N дней» и свой набор дней недели.
    const customDaysUi = await cdp.eval(`(() => {
      const repeat = document.querySelector("#taskRepeat");
      const intervalWrap = document.querySelector("#taskIntervalWrap");
      const before = { intervalHidden: intervalWrap.hidden, weekdaysHidden: document.querySelector("#taskWeekdays").hidden };
      document.querySelector("#taskInput").value = "Смоук: через день";
      repeat.value = "custom-days";
      repeat.dispatchEvent(new Event("change", { bubbles: true }));
      const shown = { intervalHidden: intervalWrap.hidden, weekdaysHidden: document.querySelector("#taskWeekdays").hidden };
      document.querySelector("#taskInterval").value = "2";
      document.querySelector("#taskInterval").dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector("#taskForm").requestSubmit();
      return { before, shown };
    })()`);
    check("серия: поле «каждые N дней» появляется по выбору", customDaysUi.before.intervalHidden
      && !customDaysUi.shown.intervalHidden && customDaysUi.shown.weekdaysHidden, JSON.stringify(customDaysUi));
    await cdp.waitFor(`(${readStore})?.series?.some((item) => item.text === "Смоук: через день")`, "серия «каждые N дней» записалась");
    const customDays = await cdp.eval(`(${readStore}).series.find((item) => item.text === "Смоук: через день")`);
    check("серия: шаг «каждые 2 дня» сохранён", Boolean(customDays && customDays.freq === "custom-days" && customDays.interval === 2), JSON.stringify(customDays));
    const stepDays = await cdp.eval(`(() => {
      const series = (${readStore}).series.find((item) => item.text === "Смоук: через день");
      const shift = (iso, days) => window.PixelCore.addDaysIso(iso, days);
      return {
        today: window.PixelCore.isSeriesActiveOn(series, "${today}"),
        plus1: window.PixelCore.isSeriesActiveOn(series, shift("${today}", 1)),
        plus2: window.PixelCore.isSeriesActiveOn(series, shift("${today}", 2)),
        plus3: window.PixelCore.isSeriesActiveOn(series, shift("${today}", 3))
      };
    })()`);
    check("серия: шаг 2 дня — сегодня и +2 есть, +1 и +3 нет", stepDays.today && stepDays.plus2
      && !stepDays.plus1 && !stepDays.plus3, JSON.stringify(stepDays));

    const weekdaysUi = await cdp.eval(`(() => {
      const repeat = document.querySelector("#taskRepeat");
      document.querySelector("#taskInput").value = "Смоук: пн-ср-пт";
      repeat.value = "custom-weekdays";
      repeat.dispatchEvent(new Event("change", { bubbles: true }));
      const chips = [...document.querySelectorAll("#taskWeekdays [data-weekday]")];
      const shown = !document.querySelector("#taskWeekdays").hidden;
      const sunday = chips.find((button) => button.dataset.weekday === "0");
      sunday.click();
      const sundayOn = sunday.getAttribute("aria-pressed") === "true";
      sunday.click();
      const sundayOff = sunday.getAttribute("aria-pressed") === "false";
      document.querySelector("#taskForm").requestSubmit();
      return { shown, sundayOn, sundayOff };
    })()`);
    await cdp.waitFor(`(${readStore})?.series?.some((item) => item.text === "Смоук: пн-ср-пт")`, "серия по дням записалась");
    const daySet = await cdp.eval(`(${readStore}).series.find((item) => item.text === "Смоук: пн-ср-пт")`);
    check("серия: чипы дней переключаются", weekdaysUi.shown && weekdaysUi.sundayOn && weekdaysUi.sundayOff, JSON.stringify(weekdaysUi));
    check("серия: набор дней по умолчанию пн-ср-пт сохранён", Boolean(daySet
      && daySet.freq === "custom-weekdays" && JSON.stringify(daySet.days) === JSON.stringify([1, 3, 5])), JSON.stringify(daySet));

    // 5. Удаление обычного дела — могилой, а не вырезанием.
    const plannedBeforeDelete = await cdp.eval(
      `Number(document.querySelector("#progressValue").textContent.trim().split("/")[1])`
    );
    await cdp.eval(`(() => {
      const row = [...document.querySelectorAll("#taskList .task-item")].find((node) => node.textContent.includes("полить цветы"));
      const button = row.querySelector('[data-action="delete"]');
      button.click();
      return true;
    })()`);
    await cdp.waitFor(
      `(${readStore})?.tasks?.[${JSON.stringify(today)}]?.some((task) => task.text === "Смоук: полить цветы" && task.deletedAt > 0)`,
      "дело удалено могилой"
    );
    const buried = await cdp.eval(`(${readStore}).tasks[${JSON.stringify(today)}].find((task) => task.text === "Смоук: полить цветы")`);
    check("удаление: запись остаётся с deletedAt", Boolean(buried && buried.deletedAt > 0 && buried.updatedAt === buried.deletedAt), JSON.stringify(buried));
    check("удаление: дело исчезло из списка", await cdp.eval(
      `![...document.querySelectorAll("#taskList .task-item")].some((node) => node.textContent.includes("полить цветы"))`
    ));

    // 6. Перезагрузка: данные и отметки на месте, удалённое не вернулось.
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/index.html` });
    await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "сетка после перезагрузки");
    check("перезагрузка: дело со временем на месте", await cdp.eval(
      `(${readStore})?.tasks?.[${JSON.stringify(today)}]?.some((task) => task.text === "Смоук: звонок" && task.done === true)`
    ));
    check("перезагрузка: серия на месте", await cdp.eval(
      `(${readStore})?.series?.some((item) => item.text === "Смоук: зарядка")`
    ));
    check("перезагрузка: удалённое не всплыло", await cdp.eval(
      `![...document.querySelectorAll(".day-cell .task-pill")].some((node) => node.textContent.includes("полить цветы"))`
    ));
    // Счётчик считает все записи видимого периода: в смоук-данных три серии
    // и одиночные дела, поэтому planned любой (на первом дне месяца — 61), и
    // прежний потолок «31» врал. Проверяем честную разницу: могила вычла из
    // счётчика ровно одно вхождение удалённого одиночного дела. Дата-независимо:
    // «полить цветы» живёт на сегодня, а сегодня всегда внутри видимого месяца.
    check("перезагрузка: счётчик выполненных считает верно", await cdp.eval(
      `/^1 \\/ \\d+$/.test(document.querySelector("#progressValue").textContent.trim())`
    ), await cdp.eval(`document.querySelector("#progressValue").textContent.trim()`));
    check("перезагрузка: удалённое в счётчик не входит", await cdp.eval(
      `(() => {
        const shown = document.querySelector("#progressValue").textContent.trim();
        const planned = Number(shown.split("/")[1]);
        return planned === ${plannedBeforeDelete} - 1;
      })()`
    ), `до удаления ${plannedBeforeDelete}, после перезагрузки показано ${await cdp.eval(`document.querySelector("#progressValue").textContent.trim()`)}`);

    // 7. «Очистить данные» — тоже могилы.
    await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
    await cdp.waitFor(`document.querySelector("#settingsDialog").open`, "настройки открылись");
    await cdp.eval(`document.querySelector("#clearDataBtn").click(); true`);
    await cdp.waitFor(
      `(${readStore})?.tasks?.[${JSON.stringify(today)}]?.every((task) => task.deletedAt > 0) === true`,
      "очистка поставила могилы"
    );
    check("очистка данных: спрашивает подтверждение", dialogs.some((text) => /удал|очист/i.test(text)), dialogs.join(" | "));
    check("очистка данных: записи остались могилами", await cdp.eval(
      `(${readStore}).tasks[${JSON.stringify(today)}].length > 0 && (${readStore}).tasks[${JSON.stringify(today)}].every((task) => task.deletedAt > 0)`
    ));
    check("очистка данных: счётчик обнулился", await cdp.eval(
      `document.querySelector("#progressValue").textContent.trim() === "0 / 0"`
    ), await cdp.eval(`document.querySelector("#progressValue").textContent.trim()`));

    // 8. Хоткеи работают в русской раскладке: event.key там «е»/«т», ловим по event.code.
    await cdp.eval(`(() => {
      const dialog = document.querySelector("#settingsDialog");
      if (dialog && dialog.open) dialog.close();
      if (document.activeElement) document.activeElement.blur();
      return true;
    })()`);
    await cdp.waitFor(`document.querySelector("#settingsDialog").open === false`, "настройки закрылись");
    const hotkeys = await cdp.eval(`(() => {
      const title = () => document.querySelector(".period-copy h2").textContent.trim();
      const start = title();
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", code: "ArrowRight", bubbles: true }));
      const shifted = title();
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "е", code: "KeyT", bubbles: true }));
      const back = title();
      const focusedByKey = document.activeElement && document.activeElement.id;
      document.activeElement.blur();
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "т", code: "KeyN", bubbles: true }));
      const focused = document.activeElement && document.activeElement.id;
      document.activeElement.blur();
      return { start, shifted, back, focusedByKey, focused };
    })()`);
    check(
      "хоткей T в русской раскладке возвращает к сегодня",
      hotkeys.shifted !== hotkeys.start && hotkeys.back === hotkeys.start,
      JSON.stringify(hotkeys)
    );
    check(
      "хоткей N в русской раскладке ставит курсор в быстрое дело",
      hotkeys.focused === "quickAddInput",
      JSON.stringify(hotkeys)
    );

    // 9. Битое хранилище: предыдущий снимок предлагается и восстанавливается.
    check("битый сторадж: снимок хранилища снят", typeof goodStore === "string" && goodStore.length > 20, String(goodStore).slice(0, 60));
    await cdp.eval(`(() => {
      localStorage.setItem("cachepixel-backup", JSON.stringify({ at: Date.now(), raw: ${JSON.stringify(goodStore)} }));
      localStorage.setItem(${JSON.stringify(STORE_KEY)}, '{"tasks":[,');
      return true;
    })()`);
    await cdp.eval(`location.reload(); true`);
    await cdp.waitFor(
      `(() => { const bar = document.querySelector("#recoverBar"); return Boolean(bar) && !bar.hidden; })()`,
      "плашка восстановления появилась"
    ).catch(async (error) => {
      const state = await cdp.eval(`JSON.stringify({ keys: Object.keys(localStorage), hasEl: Boolean(document.querySelector("#recoverBar")), hidden: document.querySelector("#recoverBar") ? document.querySelector("#recoverBar").hidden : "no-el", cells: document.querySelectorAll(".day-cell").length })`);
      throw new Error(`${error.message} | ${state}`);
    });
    const recoverText = await cdp.eval(`document.querySelector("#recoverText").textContent.trim()`);
    check("битый сторадж: плашка предлагает копию", /Копия от/.test(recoverText), recoverText);
    await cdp.eval(`document.querySelector("#recoverRestore").click(); true`);
    await cdp.waitFor(
      `document.querySelector("#recoverBar").hidden === true`,
      "плашка восстановления скрылась"
    );
    check("битый сторадж: дело из копии вернулось", await cdp.eval(
      `(${readStore})?.tasks?.[${JSON.stringify(today)}]?.some((task) => task.text === "Смоук: полить цветы") === true`
    ));
    check("битый сторадж: копии остаются после восстановления", await cdp.eval(
      `localStorage.getItem("cachepixel-corrupt") !== null && localStorage.getItem("cachepixel-backup") !== null`
    ));
    check("битый сторадж: есть кнопки «Скачать копию» и «Убрать копии»", await cdp.eval(
      `Boolean(document.querySelector("#recoverDownload")) && Boolean(document.querySelector("#recoverDrop"))`
    ));
    await cdp.eval(`document.querySelector("#recoverDrop").click(); true`);
    check("битый сторадж: «Убрать копии» чистит хранилище", await cdp.eval(
      `localStorage.getItem("cachepixel-corrupt") === null && localStorage.getItem("cachepixel-backup") === null`
    ));

    // 10. Поиск работает и не падает на серии: ввод с задержкой, потом результаты.
    await cdp.eval(`(() => { document.querySelector("#searchBtn").click(); return true; })()`);
    await cdp.waitFor(`document.querySelector("#searchDialog").open === true`, "поиск открылся");
    await cdp.eval(`(() => { const input = document.querySelector("#searchInput"); input.value = "цветы"; input.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
    await cdp.waitFor(
      `[...document.querySelectorAll("#searchResults .search-result, #searchResults li")].some((node) => node.textContent.includes("цветы"))`,
      "поиск нашёл быстрое дело"
    );
    const searchCount = await cdp.eval(`document.querySelector("#searchInput").value + "|" + document.querySelector("#searchCount").textContent.trim()`);
    check("поиск: находит дело по подстроке", searchCount.startsWith("цветы|") && searchCount.includes("1"), searchCount);
    await cdp.eval(`(() => { const dialog = document.querySelector("#searchDialog"); if (dialog.open) dialog.close(); return true; })()`);

    // 11. Отмена удаления: тост с кнопкой должен лежать поверх открытого окна дня.
    await cdp.eval(`(() => {
      document.querySelector('.day-cell[data-date="${today}"]').click();
      return true;
    })()`);
    await cdp.waitFor(`document.querySelector("#dayDialog").open === true`, "окно дня открылось для отмены удаления");
    await cdp.eval(`(() => {
      document.querySelector("#taskInput").value = "Смоук: отменить меня";
      document.querySelector("#taskTime").value = "11:00";
      document.querySelector("#taskForm").requestSubmit();
      return true;
    })()`);
    await cdp.waitFor(
      `(${readStore})?.tasks?.[${JSON.stringify(today)}]?.some((task) => task.text === "Смоук: отменить меня")`,
      "дело для отмены создано"
    );
    await cdp.eval(`(() => {
      const row = [...document.querySelectorAll("#taskList .task-item")].find((node) => node.textContent.includes("отменить меня"));
      row.querySelector('[data-action="delete"]').click();
      return true;
    })()`);
    await cdp.waitFor(
      `(${readStore})?.tasks?.[${JSON.stringify(today)}]?.some((task) => task.text === "Смоук: отменить меня" && task.deletedAt > 0)`,
      "дело удалено могилой перед отменой"
    );
    check("отмена удаления: тост предлагает «Отменить»", await cdp.eval(`(() => {
      const button = document.querySelector("#toastAction");
      return Boolean(button) && !button.hidden && button.textContent.trim() === "Отменить";
    })()`));
    // Регрессия слоёв: модальное окно живёт в top layer, тост обязан быть выше него.
    check("отмена удаления: кнопка не перекрыта окном дня", await cdp.eval(`(() => {
      const button = document.querySelector("#toastAction");
      const rect = button.getBoundingClientRect();
      const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return Boolean(top) && (top === button || button.contains(top));
    })()`));
    await cdp.eval(`document.querySelector("#toastAction").click(); true`);
    await cdp.waitFor(
      `(${readStore})?.tasks?.[${JSON.stringify(today)}]?.some((task) => task.text === "Смоук: отменить меня" && !task.deletedAt)`,
      "запись вернулась из могилы"
    );
    check("отмена удаления: дело снова в списке", await cdp.eval(
      `[...document.querySelectorAll("#taskList .task-item")].some((node) => node.textContent.includes("отменить меня"))`
    ));
    check("отмена удаления: тост подтверждает возврат", await cdp.eval(
      `document.querySelector("#toastText").textContent.includes("Удаление отменено")`
    ));

    // 12. «Перенести незавершённое»: едет только незавершённое, напоминание пересчитано.
    const tomorrow = await cdp.eval(`(() => {
      const date = new Date();
      date.setDate(date.getDate() + 1);
      const pad = (value) => String(value).padStart(2, "0");
      return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
    })()`);
    await cdp.eval(`(() => {
      document.querySelector("#taskInput").value = "Смоук: готово";
      document.querySelector("#taskTime").value = "";
      document.querySelector("#taskForm").requestSubmit();
      return true;
    })()`);
    await cdp.waitFor(
      `(${readStore})?.tasks?.[${JSON.stringify(today)}]?.some((task) => task.text === "Смоук: готово")`,
      "выполненное дело создано"
    );
    await cdp.eval(`(() => {
      const row = [...document.querySelectorAll("#taskList .task-item")].find((node) => node.textContent.includes("Смоук: готово"));
      row.querySelector(".task-check").click();
      return true;
    })()`);
    await cdp.waitFor(
      `(${readStore})?.tasks?.[${JSON.stringify(today)}]?.some((task) => task.text === "Смоук: готово" && task.done === true)`,
      "выполненное дело отмечено"
    );
    await cdp.eval(`(() => {
      document.querySelector("#taskInput").value = "Смоук: зарядка";
      const repeat = document.querySelector("#taskRepeat");
      repeat.value = "daily";
      repeat.dispatchEvent(new Event("change", { bubbles: true }));
      document.querySelector("#taskTime").value = "08:00";
      document.querySelector("#taskForm").requestSubmit();
      return true;
    })()`);
    await cdp.waitFor(`(${readStore})?.series?.some((item) => item.text === "Смоук: зарядка")`, "серия для переноса создана");
    const movableId = await cdp.eval(
      `(${readStore}).tasks[${JSON.stringify(today)}].find((task) => task.text === "Смоук: отменить меня").id`
    );
    check("перенос: кнопка видна при незавершённых делах", await cdp.eval(
      `(() => { const button = document.querySelector("#moveTomorrowBtn"); return Boolean(button) && !button.hidden; })()`
    ));
    await cdp.eval(`document.querySelector("#moveTomorrowBtn").click(); true`);
    await cdp.waitFor(
      `(${readStore})?.tasks?.[${JSON.stringify(tomorrow)}]?.some((task) => task.id === ${JSON.stringify(movableId)})`,
      "незавершённое дело переехало на завтра"
    );
    const movedTask = await cdp.eval(
      `(${readStore}).tasks[${JSON.stringify(tomorrow)}].find((task) => task.id === ${JSON.stringify(movableId)})`
    );
    check("перенос: напоминание пересчитано на новый день", Boolean(
      movedTask && movedTask.time === "11:00" &&
      new Date(movedTask.remindAt).getTime() === new Date(`${tomorrow}T11:00:00`).getTime()
    ), JSON.stringify(movedTask));
    check("перенос: выполненное дело осталось на месте", await cdp.eval(
      `(${readStore})?.tasks?.[${JSON.stringify(today)}]?.some((task) => task.text === "Смоук: готово" && task.done === true) === true`
    ));
    check("перенос: в старом дне незавершённых не осталось", await cdp.eval(
      `((${readStore})?.tasks?.[${JSON.stringify(today)}] || []).every((task) => task.deletedAt || task.done)`
    ));
    check("перенос: день серии не переехал", await cdp.eval(
      `[...document.querySelectorAll("#taskList .task-item")].some((node) => node.textContent.includes("Смоук: зарядка"))`
    ));
    check("перенос: кнопка скрылась, когда переносить нечего", await cdp.eval(
      `document.querySelector("#moveTomorrowBtn").hidden === true`
    ));

    // 13. Удаление дня серии и его отмена через тот же тост.
    await cdp.eval(`(() => {
      const row = [...document.querySelectorAll("#taskList .task-item")].find((node) => node.textContent.includes("Смоук: зарядка"));
      row.querySelector('[data-action="delete"]').click();
      return true;
    })()`);
    await cdp.waitFor(
      `Boolean(document.querySelector('#taskList [data-action="delete-occurrence"]'))`,
      "подтверждение удаления дня серии появилось"
    );
    await cdp.eval(`document.querySelector('#taskList [data-action="delete-occurrence"]').click(); true`);
    await cdp.waitFor(
      `(${readStore})?.series?.some((item) => item.text === "Смоук: зарядка" && item.exceptions?.[${JSON.stringify(today)}]?.deleted === true)`,
      "день серии помечен удалённым"
    );
    check("серия: удаление дня не трогает саму серию", await cdp.eval(
      `(${readStore}).series.some((item) => item.text === "Смоук: зарядка" && !item.deletedAt)`
    ));
    check("серия: удалённый день исчез из списка", await cdp.eval(
      `![...document.querySelectorAll("#taskList .task-item")].some((node) => node.textContent.includes("Смоук: зарядка"))`
    ));
    await cdp.eval(`document.querySelector("#toastAction").click(); true`);
    await cdp.waitFor(
      `(${readStore})?.series?.some((item) => item.text === "Смоук: зарядка" && item.exceptions?.[${JSON.stringify(today)}]?.deleted === false)`,
      "день серии вернулся"
    );
    check("серия: «Отменить» возвращает день", await cdp.eval(
      `[...document.querySelectorAll("#taskList .task-item")].some((node) => node.textContent.includes("Смоук: зарядка"))`
    ));

    // 14. Поиск по двум символам и очистка поля.
    await cdp.eval(`document.querySelector("#searchBtn").click(); true`);
    await cdp.waitFor(`document.querySelector("#searchDialog").open === true`, "поиск открылся повторно");
    await cdp.eval(`(() => {
      const input = document.querySelector("#searchInput");
      input.value = "за";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    })()`);
    await cdp.waitFor(
      `document.querySelectorAll("#searchResults .search-result, #searchResults li").length > 0`,
      "поиск по двум символам что-то нашёл"
    );
    check("поиск: два символа дают результаты", await cdp.eval(
      `document.querySelectorAll("#searchResults .search-result, #searchResults li").length > 0`
    ));
    await cdp.eval(`(() => {
      const input = document.querySelector("#searchInput");
      input.value = "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    })()`);
    await cdp.waitFor(
      `document.querySelectorAll("#searchResults .search-result").length > 0`,
      "пустой запрос показывает все дела"
    );
    check("поиск: пустое поле показывает все дела", await cdp.eval(
      `!document.querySelector("#searchResults .search-empty") && document.querySelector("#searchCount").textContent.includes("Найдено")`
    ), await cdp.eval(`document.querySelector("#searchCount").textContent.trim()`));
    await cdp.eval(`(() => { const dialog = document.querySelector("#searchDialog"); if (dialog.open) dialog.close(); return true; })()`);

    // 15. Настройки: начало недели пишется в хранилище сразу, без перезагрузки.
    await cdp.eval(`(() => { const dialog = document.querySelector("#dayDialog"); if (dialog.open) dialog.close(); return true; })()`);
    await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
    await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "настройки открылись для проверки недели");
    const chosenWeekStart = await cdp.eval(`(() => {
      const select = document.querySelector("#weekStartSelect");
      select.value = select.value === "0" ? "1" : "0";
      select.dispatchEvent(new Event("change", { bubbles: true }));
      return Number(select.value);
    })()`);
    check("настройки: начало недели сохраняется в хранилище", await cdp.eval(
      `(${readStore})?.settings?.weekStart === ${chosenWeekStart}`
    ), `выбрано ${chosenWeekStart}`);
    await cdp.eval(`(() => { const dialog = document.querySelector("#settingsDialog"); if (dialog.open) dialog.close(); return true; })()`);
    await cdp.waitFor(`document.querySelector("#settingsDialog").open === false`, "настройки закрылись");

    // 16. Ярлык долгого нажатия: ?add=tomorrow открывает завтрашний день с курсором в поле.
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/index.html?add=tomorrow` });
    await cdp.waitFor(
      `Boolean(document.querySelector("#dayDialog")) && document.querySelector("#dayDialog").open === true`,
      "ярлык открыл окно дня"
    );
    check("ярлык ?add=tomorrow очищает адрес", await cdp.eval(`window.location.search === ""`));
    check("ярлык ?add=tomorrow ставит курсор в поле дела", await cdp.eval(
      `Boolean(document.activeElement) && document.activeElement.id === "taskInput"`
    ));
    await cdp.eval(`(() => {
      document.querySelector("#taskInput").value = "Смоук: ярлык";
      document.querySelector("#taskForm").requestSubmit();
      return true;
    })()`);
    await cdp.waitFor(
      `(${readStore})?.tasks?.[${JSON.stringify(tomorrow)}]?.some((task) => task.text === "Смоук: ярлык")`,
      "ярлык записал дело на завтра"
    );
    check("ярлык ?add=tomorrow пишет дело в завтрашний день", await cdp.eval(
      `(${readStore}).tasks[${JSON.stringify(tomorrow)}].some((task) => task.text === "Смоук: ярлык")`
    ));

    // 17. Естественный ввод: дата, время и текст разбираются из одной строки.
    await cdp.eval(`(() => {
      const dialog = document.querySelector("#dayDialog");
      if (dialog && dialog.open) dialog.close();
      const input = document.querySelector("#quickAddInput");
      input.value = "завтра в 15:00 позвонить маме";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector("#quickAddForm").requestSubmit();
      return true;
    })()`);
    await cdp.waitFor(
      `(${readStore})?.tasks?.[${JSON.stringify(tomorrow)}]?.some((task) => task.text === "позвонить маме")`,
      "естественный ввод создал дело"
    );
    const parsedTask = await cdp.eval(
      `(${readStore}).tasks[${JSON.stringify(tomorrow)}].find((task) => task.text === "позвонить маме")`
    );
    check("естественный ввод: время и напоминание из строки", Boolean(
      parsedTask && parsedTask.time === "15:00" &&
      new Date(parsedTask.remindAt).getTime() === new Date(`${tomorrow}T15:00:00`).getTime()
    ), JSON.stringify(parsedTask));

    // 17б. Российские праздники убраны из показа: переключатель скрыт, по умолчанию
    // выключено, в разметке нет ни одной звезды праздника. Вернуть — флаг в коде.
    const holidays = await cdp.eval(`(() => {
      const store = JSON.parse(localStorage.getItem("cachepixel-v1") || "{}");
      const toggle = document.getElementById("holidaysToggle");
      const section = toggle ? toggle.closest(".settings-section") : null;
      return {
        setting: (store.settings || {}).showHolidays,
        sectionHidden: section ? section.hidden : null,
        stars: document.querySelectorAll(".holiday-star, .day-holiday, .week-holiday").length
      };
    })()`);
    check("праздники: по умолчанию выключены и переключатель скрыт",
      holidays.setting === false && holidays.sectionHidden === true, JSON.stringify(holidays));
    check("праздники: в календаре нет ни одной звезды", holidays.stars === 0, String(holidays.stars));

    // 17в. Английский парсер — «рядом» с русским: та же функция, третий аргумент «en».
    const enParse = await cdp.eval(`(() => {
      const core = window.PixelCore;
      if (!core || typeof core.parseQuickInputEn !== "function") return { ok: false, why: "нет parseQuickInputEn" };
      const today = new Date(2026, 10, 16);
      const a = core.parseQuickInput("tomorrow 15:00 call mom", today, "en");
      const b = core.parseQuickInput("next friday 9am gym", today, "en");
      const c = core.parseQuickInput("завтра в 15:00 позвонить маме", today, "ru");
      return { ok: true, a, b, c };
    })()`);
    check("английский парсер: дата, время и текст", enParse.ok === true
      && enParse.a.date === "2026-11-17" && enParse.a.time === "15:00" && enParse.a.text === "call mom"
      && enParse.b.date === "2026-11-20" && enParse.b.time === "09:00", JSON.stringify(enParse));
    check("русский парсер не сломан английским", enParse.ok === true
      && enParse.c.date === "2026-11-17" && enParse.c.time === "15:00", JSON.stringify(enParse.c || {}));

    // 18. Жесты в окне дня: свайп листает дни, потягивание шапки закрывает окно.
    // События синтетические и с pointerType: "touch" — мышь жест не запускает.
    // Пороги детерминированные: 20px мало, 100px хватает, 30px по шапке мало,
    // 110px закрывает. Никаких «подождём и посмотрим».
    const gesture = (selector, dx, dy) => `(() => {
      const node = document.querySelector(${JSON.stringify(selector)});
      if (!node) return null;
      const r = node.getBoundingClientRect();
      const x0 = Math.round(r.left + r.width / 2);
      const y0 = Math.round(r.top + Math.min(r.height / 2, 24));
      const fire = (type, x, y) => node.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 42, pointerType: "touch",
        isPrimary: true, clientX: x, clientY: y, buttons: type === "pointerup" ? 0 : 1
      }));
      fire("pointerdown", x0, y0);
      for (let step = 1; step <= 6; step += 1) {
        fire("pointermove", x0 + (${dx} * step) / 6, y0 + (${dy} * step) / 6);
      }
      fire("pointerup", x0 + ${dx}, y0 + ${dy});
      return document.getElementById("dialogTitle").textContent.trim();
    })()`;
    const openTitle = `document.getElementById("dialogTitle").textContent.trim()`;
    const openIso = `(document.querySelector(".day-cell.is-selected[data-date]") || {}).dataset?.date || null`;
    const dialogOpen = `document.getElementById("dayDialog").open === true`;
    // После жеста приложение глушит клик на 350 мс (защита от фантомного тапа).
    // Ждём это окно явно: иначе клик по клетке гасится и окно не открывается —
    // именно на этом прогон спотыкался то в одном месте, то в другом.
    const afterGesture = () => sleep(420);

    await cdp.eval(`(() => { const d = document.querySelector("#dayDialog"); if (d.open) d.close(); return true; })()`);
    await afterGesture();
    await cdp.eval(`document.querySelector('.day-cell[data-date="${today}"]').click(); true`);
    await cdp.waitFor(dialogOpen, "окно дня открылось для жестов");

    const gestureStart = await cdp.eval(openTitle);
    const gestureStartIso = await cdp.eval(openIso);
    const shortSwipe = await cdp.eval(gesture(".day-summary", -20, 0));
    check("жест: короткий свайп 20px день не меняет", shortSwipe === gestureStart && await cdp.eval(openIso) === gestureStartIso, `${gestureStart} → ${shortSwipe}`);

    const diagonal = await cdp.eval(gesture(".day-summary", 60, 100));
    check("жест: диагональ 60x100 день не меняет", diagonal === gestureStart && await cdp.eval(openIso) === gestureStartIso, `${gestureStart} → ${diagonal}`);

    await cdp.eval(gesture(".day-summary", -100, 0));
    const swipeLeftIso = await cdp.eval(openIso);
    check("жест: свайп влево 100px открывает следующий день", swipeLeftIso === tomorrow, `${gestureStartIso} → ${swipeLeftIso}`);
    check("жест: календарь под окном отметил новый день", await cdp.eval(
      `document.querySelector('.day-cell.is-selected[data-date="${tomorrow}"]') !== null`
    ));

    await cdp.eval(gesture(".day-summary", 100, 0));
    const swipeRightIso = await cdp.eval(openIso);
    check("жест: свайп вправо 100px возвращает предыдущий день", swipeRightIso === gestureStartIso, `${swipeLeftIso} → ${swipeRightIso}`);

    const smallPull = await cdp.eval(gesture(".dialog-head", 0, 30));
    check("жест: потягивание шапки на 30px окно не закрывает", Boolean(smallPull) && await cdp.eval(dialogOpen));

    await cdp.eval(gesture(".dialog-head", 0, 110));
    await cdp.waitFor(`document.getElementById("dayDialog").open === false`, "окно закрылось потягиванием");
    check("жест: потягивание шапки на 110px закрывает окно", true);

    await cdp.eval(`(() => { const d = document.querySelector("#dayDialog"); if (d.open) d.close(); return true; })()`);
    await sleep(400);
    await cdp.eval(`document.querySelector('.day-cell[data-date="${today}"]').click(); true`);
    await cdp.waitFor(dialogOpen, "окно дня для проверки крестика");
    await cdp.eval(gesture(".dialog-head", 0, 0));
    check("жест: тап по шапке окно не закрывает", await cdp.eval(dialogOpen));
    await cdp.eval(`document.getElementById("dialogCloseBtn").click(); true`);
    await cdp.waitFor(`document.getElementById("dayDialog").open === false`, "крестик закрыл окно");
    check("жест: крестик по-прежнему закрывает окно", true);

    // Свайп внутри открытого окна не должен стирать начатое дело: день меняется,
    // набранный текст остаётся.
    await cdp.eval(`document.querySelector('.day-cell[data-date="${today}"]').click(); true`);
    await cdp.waitFor(dialogOpen, "окно дня открылось для проверки черновика");
    const draftFrom = await cdp.eval(openIso);
    await cdp.eval(`document.getElementById("taskInput").value = "Черновик до свайпа"; true`);
    await cdp.eval(gesture(".day-summary", -100, 0));
    const draft = await cdp.eval(`(() => ({
      text: document.getElementById("taskInput").value,
      iso: (document.querySelector(".day-cell.is-selected[data-date]") || {}).dataset?.date || null
    }))()`);
    check("жест: свайп дня сохраняет начатый текст", draft.text === "Черновик до свайпа"
      && draft.iso && draft.iso !== draftFrom, `${draftFrom} → ${JSON.stringify(draft)}`);

    // Подсказка: поле «Заранее» появляется только после времени — именно этого
    // не хватало, чтобы найти «напомнить заранее».
    const leadHint = await cdp.eval(`(() => {
      const time = document.getElementById("taskTime");
      const hintBefore = document.getElementById("repeatHint").textContent;
      const hiddenBefore = document.getElementById("taskLeadWrap").hidden;
      time.value = "09:00";
      time.dispatchEvent(new Event("input", { bubbles: true }));
      const result = {
        hintBefore,
        hiddenBefore,
        hiddenAfter: document.getElementById("taskLeadWrap").hidden
      };
      time.value = "";
      time.dispatchEvent(new Event("input", { bubbles: true }));
      return result;
    })()`);
    check("подсказка: до времени говорит про поле «Заранее»", leadHint.hiddenBefore
      && /Заранее/.test(leadHint.hintBefore), JSON.stringify(leadHint));
    check("подсказка: после времени поле «Заранее» появляется", leadHint.hiddenAfter === false, JSON.stringify(leadHint));

    // Гонка close: событие close приходит задачей уже после openDay этого же
    // задания, поэтому обработчик раньше обнулял день открытого окна и форма
    // молча не писала. Закрываем и открываем окно в одном задании и проверяем,
    // что дело реально легло в выбранный день.
    const raceOpened = await cdp.eval(`(() => {
      const d = document.getElementById("dayDialog");
      document.getElementById("taskInput").value = "";
      if (d.open) d.close();
      document.querySelector('.day-cell[data-date="${tomorrow}"]').click();
      return d.open;
    })()`);
    await sleep(120);
    const raceSaved = await cdp.eval(`(() => {
      const input = document.getElementById("taskInput");
      input.value = "Проверка гонки close";
      document.getElementById("taskForm").requestSubmit();
      const store = JSON.parse(localStorage.getItem("cachepixel-v1") || "{}");
      const tasks = (store.tasks || {})["${tomorrow}"] || [];
      return tasks.some((task) => task.text === "Проверка гонки close");
    })()`);
    check("окно: закрытие и повторное открытие в одном задании сохраняет день", raceOpened && raceSaved, `открыто=${raceOpened}, записано=${raceSaved}`);
    await cdp.eval(`(() => {
      document.getElementById("taskInput").value = "";
      document.getElementById("dialogCloseBtn").click();
      return true;
    })()`);
    await sleep(200);

    // Кнопка года: подпись и переход берутся из календаря, а не из константы 2027 —
    // иначе 1 января 2028 она ведёт в прошлое.
    const yearBtn = await cdp.eval(`(() => {
      const button = document.getElementById("yearJumpBtn");
      const label = button.querySelector(".year-jump-label");
      const currentYear = new Date().getFullYear();
      const before = { text: label ? label.textContent.trim() : "", aria: button.getAttribute("aria-label") || "" };
      document.getElementById("nextBtn").click();
      document.getElementById("nextBtn").click();
      const offCurrent = button.classList.contains("is-current");
      document.getElementById("yearJumpBtn").click();
      const title = document.getElementById("periodTitle").textContent || "";
      return {
        currentYear,
        before,
        offCurrent,
        afterTitle: title,
        backOnCurrent: button.classList.contains("is-current"),
        ariaAfter: button.getAttribute("aria-label") || ""
      };
    })()`);
    check("кнопка года: подпись — текущий год", yearBtn.before.text === String(yearBtn.currentYear), JSON.stringify(yearBtn.before));
    check("кнопка года: подсказка называет текущий год", yearBtn.before.aria.includes(String(yearBtn.currentYear)), yearBtn.before.aria);
    check("кнопка года: ушёл в другой год — метка снята", yearBtn.offCurrent === false, String(yearBtn.offCurrent));
    check("кнопка года: возвращает в текущий год", yearBtn.backOnCurrent === true
      && yearBtn.afterTitle.includes(String(yearBtn.currentYear)), `${yearBtn.backOnCurrent} / ${yearBtn.afterTitle}`);

    // Проверка обновлений — единственный исходящий запрос, и он только в APK.
    // В браузере выключателя нет, потому что и запроса нет.
    const updateRow = await cdp.eval(`(() => {
      const row = document.getElementById("updateCheckRow");
      return { exists: Boolean(row), hidden: row ? row.hidden : null };
    })()`);
    check("обновления: в браузере выключателя нет (и запроса тоже)", updateRow.exists && updateRow.hidden === true, JSON.stringify(updateRow));

    // Вибрация: тумблер есть и в браузере, выключение гасит отклик и переживает
    // перезагрузку. Сам мотор в headless не проверить — проверяем решение модуля.
    const haptic = await cdp.eval(`(() => {
      const row = document.getElementById("hapticRow");
      const toggle = document.getElementById("hapticToggle");
      const api = window.PixelHaptics;
      if (!row || !toggle || !api) return { ok: false, why: "нет разметки или модуля" };
      const hidden = row.hidden;
      toggle.checked = false;
      toggle.dispatchEvent(new Event("change", { bubbles: true }));
      const off = (${readStore})?.settings || {};
      const blocked = api.fire("done", { haptics: false });
      toggle.checked = true;
      toggle.dispatchEvent(new Event("change", { bubbles: true }));
      const on = (${readStore})?.settings || {};
      return { ok: !hidden && off.haptics === false && blocked === false && on.haptics === true, hidden, off: off.haptics, blocked, on: on.haptics };
    })()`);
    check("вибрация: тумблер выключает отклик и сохраняет выбор в настройках", haptic.ok, JSON.stringify(haptic));

    // Знак в шапке — постоянный логотип бренда без числа, поэтому сверяем его
    // с разметкой того же генератора (build-sign.js), а не с «похоже выглядит».
    const brandSign = await cdp.eval(`(() => {
      const host = document.querySelector(".logo-block");
      if (!host) return { ok: false, why: "нет .logo-block" };
      const svg = host.querySelector("svg");
      if (!svg) return { ok: false, why: "нет svg в шапке" };
      if (svg.querySelector("g")) return { ok: false, why: "в логотипе шапки появилась группа числа" };
      const rects = Array.from(svg.querySelectorAll("rect"));
      return {
        ok: rects.length > 15,
        rects: rects.length,
        viewBox: svg.getAttribute("viewBox")
      };
    })()`);
    check("знак в шапке: постоянный логотип без числа", brandSign.ok === true && brandSign.viewBox === "0 0 16 16", JSON.stringify(brandSign));

    // Подпись внизу — фраза дня из core.js: сверяем текст на странице с тем же
    // расчётом, а не с жёстко записанной фразой.
    const footerPhrase = await cdp.eval(`(() => {
      const node = document.getElementById("footerPhrase");
      if (!node) return { ok: false, why: "нет #footerPhrase" };
      const core = window.PixelCore;
      if (!core) return { ok: false, why: "нет window.PixelCore" };
      const now = new Date();
      const iso = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
      const expected = core.phraseForDay(iso);
      const text = node.textContent.trim();
      return { ok: text === expected, text, expected };
    })()`);
    check("подпись внизу: фраза дня совпадает с core.js", footerPhrase.ok === true, JSON.stringify(footerPhrase));

    // Переключение языка на живой странице: английский включается настройкой,
    // английские строки и порядок даты встают, переключатель обратно на русский
    // возвращает прежний вид. Проверяем то, что видит пользователь, а не описание.
    const langSwitch = await cdp.eval(`(() => {
      const select = document.getElementById("languageSelect");
      if (!select) return { ok: false, why: "нет #languageSelect" };
      const settingsField = select.closest(".settings-field");
      if (settingsField && settingsField.hidden) return { ok: false, why: "настройка языка скрыта" };
      const i18n = window.PixelI18n;
      const dialog = document.getElementById("settingsDialog");
      if (dialog && !dialog.open) dialog.showModal();
      const before = {
        lang: i18n ? i18n.language() : null,
        title: (document.getElementById("periodTitle") || {}).textContent || ""
      };
      select.value = "en";
      select.dispatchEvent(new Event("change", { bubbles: true }));
      const afterEn = {
        lang: i18n ? i18n.language() : null,
        title: (document.getElementById("periodTitle") || {}).textContent || "",
        quickAdd: (document.querySelector(".quick-add-label") || {}).textContent || "",
        today: (document.getElementById("todayBtn") || {}).textContent || ""
      };
      select.value = "ru";
      select.dispatchEvent(new Event("change", { bubbles: true }));
      const back = {
        lang: i18n ? i18n.language() : null,
        title: (document.getElementById("periodTitle") || {}).textContent || ""
      };
      if (dialog && dialog.open) dialog.close();
      return { ok: true, before, afterEn, back };
    })()`);
    const year = new Date().getFullYear();
    const enMonths = ["January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December"];
    check("язык: настройка видна (не hidden)", langSwitch.ok === true, JSON.stringify(langSwitch));
    check("язык: переключение на English включает английский",
      langSwitch.ok === true && langSwitch.afterEn.lang === "en",
      JSON.stringify(langSwitch.afterEn || {}));
    check("язык: заголовок периода по-английски (месяц словом)",
      langSwitch.ok === true && enMonths.some((m) => langSwitch.afterEn.title.includes(m)),
      (langSwitch.afterEn || {}).title);
    check("язык: возврат на русский возвращает прежний заголовок",
      langSwitch.ok === true && langSwitch.back.lang === "ru" && langSwitch.back.title === langSwitch.before.title,
      JSON.stringify(langSwitch.back || {}));

    // Строки, которые app.js ставит сам через t() и рисует только по требованию:
    // карточки серий (#seriesStats) и состояние синхронизации (#syncStatus). При
    // смене языка они должны перерисовываться, а не оставаться на прежнем языке.
    // Пустой список серий даёт ровную строку ui.179 — по ней и сверяем.
    await cdp.eval(`(() => {
      const store = JSON.parse(localStorage.getItem(${JSON.stringify(STORE_KEY)}) || "{}");
      store.series = [];
      localStorage.setItem(${JSON.stringify(STORE_KEY)}, JSON.stringify(store));
      return true;
    })()`);
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/index.html` });
    await cdp.waitFor(`!!document.querySelector("#calendarView")`, "перезагрузка перед проверкой языка");
    const langDynamic = await cdp.eval(`(() => {
      const dialog = document.getElementById("settingsDialog");
      const select = document.getElementById("languageSelect");
      document.getElementById("settingsBtn").click();
      const hasCyrillic = (text) => /[\\u0400-\\u04FF]/.test(text || "");
      const seriesText = () => (document.getElementById("seriesStats") || {}).textContent || "";
      const syncText = () => (document.getElementById("syncStatus") || {}).textContent || "";
      const details = document.querySelector(".sync-help");
      if (details) details.open = true;
      select.value = "en";
      select.dispatchEvent(new Event("change", { bubbles: true }));
      const en = {
        series: seriesText(), sync: syncText(), detailsOpen: Boolean(details && details.open),
        quickAdd: (document.querySelector(".quick-add-label") || {}).textContent || "",
        tip: (document.querySelector(".calendar-tip") || {}).textContent || ""
      };
      // Утечка русского ищется по всей странице, а не только по диалогу настроек.
      // Пользовательские дела — кириллица из localStorage, она легитимна:
      // из проверки вычитаются строки контейнеров с данными
      // пользователя (сетка календаря, диалог дня);
      // остальная статическая разметка обязана быть английской.
      const ignored = new Set(["#calendarView", "#dayDialog"]
        .map((sel) => document.querySelector(sel))
        .filter(Boolean)
        .flatMap((node) => (node.innerText || "").split("\\n"))
        .map((line) => line.trim())
        .filter(Boolean));
      const russian = (document.body.innerText || "").split("\\n")
        .map((line) => line.trim())
        .filter((line) => line && hasCyrillic(line) && !ignored.has(line));
      select.value = "ru";
      select.dispatchEvent(new Event("change", { bubbles: true }));
      const ru = { series: seriesText(), sync: syncText() };
      if (dialog && dialog.open) dialog.close();
      return {
        en, ru, russian,
        enSeriesCyrillic: hasCyrillic(en.series), ruSeriesCyrillic: hasCyrillic(ru.series),
        enSyncCyrillic: hasCyrillic(en.sync), ruSyncCyrillic: hasCyrillic(ru.sync)
      };
    })()`);
    check("язык: пустой список серий в настройках становится английским",
      langDynamic.en.series.trim() === "No repeating tasks yet.",
      JSON.stringify(langDynamic.en.series));
    check("язык: возврат на русский даёт русскую строку в карточках серий",
      langDynamic.ruSeriesCyrillic === true, JSON.stringify(langDynamic.ru.series));
    check("язык: статус синхронизации при English — «Not connected»",
      langDynamic.en.sync.trim() === "Not connected" && langDynamic.enSyncCyrillic === false,
      JSON.stringify(langDynamic.en.sync));
    check("язык: возврат на русский даёт русский статус синхронизации",
      langDynamic.ruSyncCyrillic === true, JSON.stringify(langDynamic.ru.sync));
    check("язык: при English на странице нет русского (вне данных пользователя)",
      langDynamic.russian.length === 0, JSON.stringify(langDynamic.russian));
    console.log(`Русский внутри #settingsDialog при English: ${JSON.stringify(langDynamic.russian)}`);
    console.log(`English фразы: quick-add = ${JSON.stringify(langDynamic.en.quickAdd)}, tip = ${JSON.stringify(langDynamic.en.tip)}`);

    // 14. Встроенная тема: карточка включает официальный пак по id, без копии
    // пака в настройках, и выбор переживает перезагрузку.
    await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
    await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "настройки для темы");
    await cdp.waitFor(
      `Boolean(document.querySelector('.theme-card[data-theme-id="forest-night"]'))`,
      "карточка «Лесной ночи» в списке тем"
    );
    await cdp.eval(`document.querySelector('.theme-card[data-theme-id="forest-night"]').click(); true`);
    await cdp.waitFor(
      `document.documentElement.dataset.theme === "forest-night"`,
      "палитра «Лесной ночи» применилась"
    );
    check("тема: карточка ставит официальный пак по id, без копии в настройках", await cdp.eval(
      `(() => { const s = (${readStore})?.settings || {}; return s.themeId === "forest-night" && s.themePack === null; })()`
    ), await cdp.eval(`JSON.stringify((${readStore})?.settings?.themeId)`));
    check("тема: карточка отмечена нажатой и подписана по-русски", await cdp.eval(
      `(() => { const card = document.querySelector('.theme-card[data-theme-id="forest-night"]'); return Boolean(card) && card.getAttribute("aria-pressed") === "true" && card.textContent.includes("Лесная ночь"); })()`
    ));
    await cdp.eval(`location.reload(); true`);
    await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "календарь после перезагрузки с темой");
    await cdp.waitFor(
      `document.documentElement.dataset.theme === "forest-night"`,
      "тема восстановилась после перезагрузки"
    );
    check("тема: выбор переживает перезагрузку", await cdp.eval(
      `document.documentElement.dataset.theme === "forest-night"`
    ));

    // 14b. Виджет наследует активную тему: тот же id из настроек применяется
    // и на widget.html — сравниваем инлайн-переменные секций пака и вычисленный
    // фон панелей (дефолты виджета в widget.css :root — значения другие).
    const forestPack = JSON.parse(fs.readFileSync(path.join(ROOT, "themes", "packs", "forest-night.json"), "utf8"));
    const rgbOf = (hex) => {
      const value = parseInt(hex.slice(1), 16);
      return `rgb(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255})`;
    };
    const setSky = (phase) => cdp.eval(`(() => {
      const raw = JSON.parse(localStorage.getItem(${JSON.stringify(STORE_KEY)}));
      raw.settings.sky = ${JSON.stringify(phase)};
      localStorage.setItem(${JSON.stringify(STORE_KEY)}, JSON.stringify(raw));
      return true;
    })()`);
    const readWidgetTheme = `(() => {
      const el = document.documentElement;
      return JSON.stringify({
        theme: el.dataset.theme || "",
        paper: el.style.getPropertyValue("--paper"),
        panel: el.style.getPropertyValue("--fn-panel"),
        card: el.style.getPropertyValue("--fn-card"),
        weekday: el.style.getPropertyValue("--fn-weekday-green"),
        plan: getComputedStyle(document.querySelector(".widget-plan")).backgroundColor,
        shell: getComputedStyle(document.querySelector(".widget-shell")).backgroundColor
      });
    })()`;
    await setSky("day");
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/widget.html` });
    await cdp.waitFor(`!!document.getElementById("widgetTasks")`, "виджет с активной темой");
    const widgetDay = JSON.parse(await cdp.eval(readWidgetTheme));
    check("тема: виджет наследует пак — dataset.theme и инлайн-переменные дневной секции", (
      widgetDay.theme === "forest-night" &&
      widgetDay.paper === forestPack.day["--paper"] &&
      widgetDay.panel === forestPack.day["--fn-panel"] &&
      widgetDay.card === forestPack.day["--fn-card"] &&
      widgetDay.weekday === forestPack.day["--fn-weekday-green"]
    ), JSON.stringify(widgetDay));
    check("тема: фон панелей виджета — из пака, а не из дефолтов widget.css", (
      widgetDay.plan === rgbOf(forestPack.day["--paper"]) &&
      widgetDay.shell === rgbOf(forestPack.day["--fn-panel"])
    ), `plan=${widgetDay.plan} shell=${widgetDay.shell}`);
    await setSky("night");
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/widget.html` });
    await cdp.waitFor(`!!document.getElementById("widgetTasks")`, "виджет с активной темой ночью");
    const widgetNight = JSON.parse(await cdp.eval(readWidgetTheme));
    check("тема: виджет ночью берёт ночную секцию пака", (
      widgetNight.theme === "forest-night" &&
      widgetNight.paper === forestPack.night["--paper"] &&
      widgetNight.panel === forestPack.night["--fn-panel"] &&
      widgetNight.card === forestPack.night["--fn-card"] &&
      widgetNight.weekday === forestPack.night["--fn-weekday-green"]
    ), JSON.stringify(widgetNight));
    check("тема: ночной фон план-панели — ночная --fn-cell пака, не дефолт виджета", (
      widgetNight.plan === rgbOf(forestPack.night["--fn-cell"]) &&
      widgetNight.shell === rgbOf(forestPack.night["--paper"])
    ), `plan=${widgetNight.plan} shell=${widgetNight.shell}`);
    await setSky("day");
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/index.html` });
    await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "возврат в приложение после виджета");
    await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
    await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "настройки для сброса темы");
    await cdp.eval(`document.querySelector('.theme-card[data-theme-id="default"]').click(); true`);
    await cdp.waitFor(
      `!document.documentElement.dataset.theme`,
      "возврат к встроенной теме"
    );
    check("тема: карточка «Встроенная» снимает пак и чистит настройки", await cdp.eval(
      `(() => { const s = (${readStore})?.settings || {}; return s.themeId === "default" && s.themePack === null; })()`
    ));

    // 15. Свои темы: импорт двух файлов, обе остаются в списке, переключение
    // между ними переживает перезагрузку, лишняя сверх шести не принимается,
    // удаление возвращает к встроенной.
    const themeDir = fs.mkdtempSync(path.join(os.tmpdir(), "pixel-themes-"));
    const makePack = (id, name, paper) => {
      const file = path.join(themeDir, `${id}.json`);
      const base = JSON.parse(fs.readFileSync(path.join(ROOT, "themes", "template.json"), "utf8"));
      base.id = id;
      base.name = name;
      base.names = { ru: name, en: name };
      base.author = "test";
      base.version = "1.0";
      base.day["--paper"] = paper;
      fs.writeFileSync(file, JSON.stringify(base));
      return file;
    };
    const packA = makePack("smoke-alpha", "Smoke Alpha", "#f2f2f2");
    const packB = makePack("smoke-beta", "Smoke Beta", "#e8eef2");
    await cdp.send("DOM.enable");
    const importTheme = async (file) => {
      const doc = await cdp.send("DOM.getDocument", { depth: -1 });
      const node = await cdp.send("DOM.querySelector", { nodeId: doc.root.nodeId, selector: "#themeFile" });
      await cdp.send("DOM.setFileInputFiles", { files: [file], nodeId: node.nodeId });
      await sleep(250);
    };
    await importTheme(packA);
    await cdp.waitFor(
      `(() => { const s = (${readStore})?.settings || {}; return Array.isArray(s.themeSaves) && s.themeSaves.some((p) => p.id === "smoke-alpha"); })()`,
      "первая своя тема сохранилась"
    );
    check("тема: импорт кладёт свою тему в список сохранённых", await cdp.eval(
      `(() => { const s = (${readStore})?.settings || {}; return s.themeId === "smoke-alpha" && s.themeSaves.length === 1; })()`
    ));
    await importTheme(packB);
    await cdp.waitFor(
      `(() => { const s = (${readStore})?.settings || {}; return s.themeSaves.length === 2; })()`,
      "вторая своя тема сохранилась"
    );
    check("тема: вторая своя тема добавляется отдельно, карточки две", await cdp.eval(
      `(() => { const ids = [...document.querySelectorAll("#themeList .theme-card[data-theme-id^='smoke-']")].map((c) => c.dataset.themeId); return ids.length === 2 && ids.includes("smoke-alpha") && ids.includes("smoke-beta"); })()`
    ));
    check("тема: у своих тем метка «Сообщество», у официальных её нет", await cdp.eval(
      `(() => { const own = document.querySelector("#themeList .theme-card[data-theme-id='smoke-alpha'] .theme-card-badge"); const official = document.querySelector("#themeList .theme-card[data-theme-id='forest-night'] .theme-card-badge"); return Boolean(own) && own.textContent.trim() === "Сообщество" && !official; })()`
    ));
    // 15b. Тема с провалом контраста: тост перечисляет все пары и даёт
    // скопировать отчёт для ИИ; в сохранённые такая тема не попадает.
    const badFile = path.join(themeDir, "smoke-bad.json");
    const badBase = JSON.parse(fs.readFileSync(path.join(ROOT, "themes", "template.json"), "utf8"));
    badBase.id = "smoke-bad";
    badBase.name = "Smoke Bad";
    badBase.names = { ru: "Smoke Bad", en: "Smoke Bad" };
    badBase.author = "test";
    badBase.version = "1.0";
    badBase.day["--paper"] = "#ffffff";
    badBase.day["--ink"] = "#eeeeee";
    badBase.day["--fn-card"] = "#ffffff";
    badBase.day["--fn-muted-ink"] = "#dddddd";
    fs.writeFileSync(badFile, JSON.stringify(badBase));
    await importTheme(badFile);
    await cdp.waitFor(
      `(() => { const t = document.getElementById("toast"); return Boolean(t) && t.classList.contains("is-visible") && t.textContent.includes("--ink/--paper"); })()`,
      "отказ по контрасту показан списком пар"
    );
    check("тема: отказ по контрасту перечисляет пары и даёт скопировать отчёт", await cdp.eval(
      `(() => { const t = document.getElementById("toast"); const a = document.getElementById("toastAction"); const s = (${readStore})?.settings || {}; return t.textContent.includes("Тема не подошла") && t.textContent.includes("--fn-muted-ink/--fn-card") && t.textContent.includes("4.5") && !a.hidden && a.textContent.includes("Скопировать") && s.themeSaves.length === 2; })()`
    ));
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/index.html` });
    await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "календарь после перезагрузки со своими темами");
    await cdp.waitFor(`document.documentElement.dataset.theme === "smoke-beta"`, "активная своя тема восстановилась");
    check("тема: активная своя тема переживает перезагрузку, список цел", await cdp.eval(
      `(() => { const s = (${readStore})?.settings || {}; return document.documentElement.dataset.theme === "smoke-beta" && s.themeSaves.length === 2; })()`
    ));
    await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
    await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "настройки для переключения своих тем");
    await cdp.eval(`document.querySelector("#themeList .theme-card[data-theme-id='smoke-alpha']").click(); true`);
    await cdp.waitFor(`document.documentElement.dataset.theme === "smoke-alpha"`, "переключение на первую свою тему");
    check("тема: переключение между своими темами меняет палитру, не затирая вторую", await cdp.eval(
      `(() => { const s = (${readStore})?.settings || {}; return document.documentElement.dataset.theme === "smoke-alpha" && s.themeSaves.length === 2; })()`
    ));
    // Шесть сверх предела: седьмая не принимается, а предупреждение показывается.
    const extra = ["smoke-c", "smoke-d", "smoke-e", "smoke-f"].map((id) => makePack(id, id, "#fafafa"));
    for (const file of extra) await importTheme(file);
    await cdp.waitFor(
      `(() => { const s = (${readStore})?.settings || {}; return s.themeSaves.length === ${6}; })()`,
      "список дорос до предела"
    );
    const overPack = makePack("smoke-over", "Smoke Over", "#fdfdfd");
    await importTheme(overPack);
    check("тема: седьмая своя тема не принимается, показывается предупреждение", await cdp.eval(
      `(() => { const s = (${readStore})?.settings || {}; const toast = document.getElementById("toast") ? document.getElementById("toast").textContent : ""; return s.themeSaves.length === ${6} && !s.themeSaves.some((p) => p.id === "smoke-over") && toast.includes("6"); })()`
    ));
    await cdp.eval(`window.confirm = () => true; document.querySelector("#themeList [data-theme-remove='smoke-f']").click(); true`);
    await cdp.waitFor(
      `(() => { const s = (${readStore})?.settings || {}; return !s.themeSaves.some((p) => p.id === "smoke-f"); })()`,
      "своя тема удалилась"
    );
    check("тема: удаление активной своей темы чистит список и возвращает встроенную", await cdp.eval(
      `(() => { const s = (${readStore})?.settings || {}; return s.themeId === "default" && !s.themeSaves.some((p) => p.id === "smoke-f"); })()`
    ));
    await cdp.eval(`(() => { const s = (${readStore}); s.settings.themeId = "default"; s.settings.themePack = null; s.settings.themeSaves = []; localStorage.setItem("cachepixel-v1", JSON.stringify(s)); return true; })()`);
    await cdp.eval(`location.reload(); true`);
    await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "календарь после сброса своих тем");

    // 19. Синхронизация: плашка на главном экране и отчёт ручного синка.
    // Сервер поднят этим же прогоном, поэтому обмен настоящий: подключение,
    // дельта «вверх/вниз» и устаревание плашки проверяются на живом протоколе.
    await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
    await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "настройки для синхронизации");
    await cdp.eval(`(() => {
      const url = document.querySelector("#syncUrl");
      const token = document.querySelector("#syncToken");
      url.value = "http://127.0.0.1:${serverPort}";
      url.dispatchEvent(new Event("input", { bubbles: true }));
      token.value = "smoke-token";
      token.dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector("#syncConnectBtn").click();
      return true;
    })()`);
    await cdp.waitFor(
      `(() => { const t = document.getElementById("toast"); return Boolean(t) && t.classList.contains("is-visible") && t.textContent.includes("Синхронизировано"); })()`,
      "первый обмен отчитался дельтой"
    );
    check("синк: подключение говорит, сколько ушло и сколько пришло", await cdp.eval(
      `(() => { const match = /вверх (\\d+), вниз (\\d+)/.exec(document.getElementById("toast").textContent); return Boolean(match) && Number(match[1]) > 0; })()`
    ));
    await cdp.eval(`document.querySelector("#settingsDialog").close(); true`);
    check("синк: плашка видна на главном экране и свежая", await cdp.eval(
      `(() => { const chip = document.getElementById("syncChip"); return Boolean(chip) && !chip.hidden && chip.dataset.state === "ok" && chip.textContent.trim().length > 0; })()`
    ));
    // Плашка — не только индикатор: нажатие ведёт туда, где вводят адрес и код.
    await cdp.eval(`document.getElementById("syncChip").click(); true`);
    await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "плашка открывает настройки");
    check("синк: плашка открывает настройки на разделе синхронизации", await cdp.eval(
      `(() => { const section = document.getElementById("syncSection"); return Boolean(section) && document.getElementById("settingsDialog").open; })()`
    ));
    await cdp.eval(`document.querySelector("#settingsDialog").close(); true`);

    // Новое дело перед ручным обменом: плашка должна назвать конкретную цифру.
    await cdp.eval(`(() => {
      const input = document.querySelector("#quickAddInput");
      input.value = "Смоук: синхронизировать меня";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector("#quickAddForm").requestSubmit();
      return true;
    })()`);
    await cdp.eval(`document.querySelector("#settingsBtn").click(); true`);
    await cdp.waitFor(`document.querySelector("#settingsDialog").open === true`, "настройки для ручного синка");
    await cdp.eval(`document.querySelector("#syncNowBtn").click(); true`);
    await cdp.waitFor(
      `(() => { const t = document.getElementById("toast"); return Boolean(t) && t.classList.contains("is-visible") && t.textContent.includes("вверх 1"); })()`,
      "ручной синк отчитался отправкой"
    );
    check("синк: ручной обмен говорит «вверх 1, вниз 0»", await cdp.eval(
      `(() => { const text = document.getElementById("toast").textContent; return text.includes("вверх 1") && text.includes("вниз 0"); })()`
    ));

    // Устаревание: плашка не смеет вечно говорить «только что».
    await cdp.eval(`(() => {
      const key = "cachepixel-sync";
      const config = JSON.parse(localStorage.getItem(key) || "{}");
      config.lastOkAt = Date.now() - 31 * 60 * 1000;
      localStorage.setItem(key, JSON.stringify(config));
      return true;
    })()`);
    await cdp.eval(`location.reload(); true`);
    await cdp.waitFor(`document.querySelectorAll(".day-cell").length >= 28`, "календарь после подмены времени синка");
    await cdp.waitFor(
      `(() => { const chip = document.getElementById("syncChip"); return Boolean(chip) && !chip.hidden && chip.dataset.state === "stale"; })()`,
      "плашка постарела"
    );
    check("синк: полчаса без обмена — плашка желтеет и называет возраст", await cdp.eval(
      `(() => { const chip = document.getElementById("syncChip"); return chip.dataset.state === "stale" && /31 минуту назад/.test(chip.textContent); })()`
    ));

    check("ошибок в консоли нет", consoleErrors.length === 0, consoleErrors.join(" | "));
    check("падений JS нет", exceptions.length === 0, exceptions.join(" | "));
  } catch (error) {
    crashed = true;
    check(`прогон дошёл до конца (${error.message})`, false);
  } finally {
    if (cdp) {
      try { await cdp.send("Browser.close"); } catch (error) { /* уже закрыт */ }
    }
    server.kill();
    chrome.kill();
  }

  const failed = results.filter((item) => !item.ok);
  console.log(`\n${results.length - failed.length} из ${results.length} проверок пройдено`);
  if (failed.length || crashed) {
    console.error("Провалено:", failed.map((item) => item.name).join("; "));
    process.exit(1);
  }
  console.log(`Данные прогона: ${serverData}`);
  console.log(`Профиль Chrome: ${profile}`);
})();
