(() => {
  "use strict";
// i18n:extract:t
  const t = (key, params) => {
    const i18n = (typeof window !== "undefined" && window.PixelI18n)
      || (typeof require === "function" ? require("./i18n.js") : null);
    return i18n && typeof i18n.t === "function" ? i18n.t(key, params) : key;
  };

  const STORAGE_KEY = "cachepixel-v1";
  const LEGACY_STORAGE_KEY = "pixel-calendar-2027-v1";
  const WEEKDAYS_FULL = [
    t("ui.261"), t("ui.287"), t("ui.264"), t("ui.299"),
    t("ui.303"), t("ui.290"), t("ui.301")
  ];
  const MONTHS_GENITIVE = [
    t("domain.018"), t("domain.017"), t("domain.010"), t("domain.004"), t("domain.011"), t("domain.009"),
    t("domain.008"), t("domain.003"), t("domain.015"), t("domain.014"), t("domain.013"), t("domain.006")
  ];
  // Именительный падеж нужен английскому порядку даты («November 9»). Русский берёт
  // родительный (MONTHS_GENITIVE) — как было.
  const MONTHS_NOMINATIVE = [
    t("ui.257"), t("ui.249"), t("ui.111"), t("ui.020"), t("ui.110"), t("ui.100"),
    t("ui.099"), t("ui.015"), t("ui.211"), t("ui.153"), t("ui.144"), t("ui.071")
  ];
  const HOLIDAYS = {
    "01-01": t("ui.143"),
    "01-02": t("ui.140"),
    "01-03": t("ui.140"),
    "01-04": t("ui.140"),
    "01-05": t("ui.140"),
    "01-06": t("ui.140"),
    "01-07": t("ui.207"),
    "01-08": t("ui.140"),
    "02-23": t("ui.074"),
    "03-08": t("ui.112"),
    "05-01": t("ui.192"),
    "05-09": t("ui.072"),
    "06-12": t("ui.073"),
    "11-04": t("ui.075")
  };
  const MAX_VISIBLE = 6;
  // Российские праздники убраны из показа (решение владельца 29.11.2026);
  // код и таблица HOLIDAYS остаются — вернуть одной правкой флага, см. app.js.
  const HOLIDAYS_ENABLED = false;

  const els = {
    weekday: document.getElementById("widgetWeekday"),
    day: document.getElementById("widgetDay"),
    month: document.getElementById("widgetMonth"),
    year: document.getElementById("widgetYear"),
    holiday: document.getElementById("widgetHoliday"),
    clock: document.getElementById("widgetClock"),
    dateLabel: document.getElementById("widgetDateLabel"),
    progress: document.getElementById("widgetProgress"),
    bar: document.getElementById("widgetBar"),
    tasks: document.getElementById("widgetTasks"),
    form: document.getElementById("widgetForm"),
    input: document.getElementById("widgetInput"),
    toast: document.getElementById("widgetToast")
  };

  let data = normalizeStore(loadRaw());
  let knownToday = "";
  let toastTimer = 0;
  let widgetSyncTimer = 0;

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function toISO(date) {
    return window.PixelCore.toISO(date);
  }

  function fromISO(iso) {
    return window.PixelCore.fromISO(iso);
  }

  function isValidISO(iso) {
    return window.PixelCore.isValidISO(iso);
  }

  function makeId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `task-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function loadRaw() {
    try {
      // app.js переезжает на новый ключ при старте; до этого читаем старый.
      const raw = localStorage.getItem(STORAGE_KEY);
      return JSON.parse((raw !== null ? raw : localStorage.getItem(LEGACY_STORAGE_KEY)) || "null");
    } catch (error) {
      return null;
    }
  }

  function normalizeStore(parsed) {
    const result = {
      view: "month",
      tasks: {},
      series: [],
      settings: { showHolidays: false, sky: "auto" }
    };
    if (!parsed || typeof parsed !== "object") return result;

    if (["week", "month", "quarter", "year"].includes(parsed.view)) result.view = parsed.view;
    if (parsed.settings && parsed.settings.showHolidays === false) result.settings.showHolidays = false;
    if (parsed.settings && ["auto", "day", "dawn", "dusk", "night"].includes(parsed.settings.sky)) {
      result.settings.sky = parsed.settings.sky;
    }

    if (parsed.tasks && typeof parsed.tasks === "object" && !Array.isArray(parsed.tasks)) {
      Object.keys(parsed.tasks).forEach((iso) => {
        if (!isValidISO(iso) || !Array.isArray(parsed.tasks[iso])) return;
        const clean = parsed.tasks[iso]
          .filter((task) => task && typeof task.text === "string" && task.text.trim())
          .map((task) => ({
            ...task,
            id: typeof task.id === "string" && task.id ? task.id : makeId(),
            text: task.text.trim().slice(0, 140),
            done: Boolean(task.done),
            createdAt: Number(task.createdAt) || Date.now(),
            updatedAt: Number(task.updatedAt) || Number(task.createdAt) || Date.now()
          }));
        if (clean.length) result.tasks[iso] = clean;
      });
    }

    if (Array.isArray(parsed.series)) {
      parsed.series.forEach((raw) => {
        if (!raw || typeof raw.text !== "string" || !raw.text.trim()) return;
        if (!["daily", "weekdays", "weekly", "monthly", "yearly", "custom-days", "custom-weekdays"].includes(raw.freq) || !isValidISO(raw.start)) return;
        let end = isValidISO(raw.end) ? raw.end : null;
        if (end && end < raw.start) end = null;
        const exceptions = {};
        if (raw.exceptions && typeof raw.exceptions === "object" && !Array.isArray(raw.exceptions)) {
          Object.keys(raw.exceptions).forEach((iso) => {
            if (!isValidISO(iso)) return;
            const ex = raw.exceptions[iso];
            if (!ex || typeof ex !== "object") return;
            const clean = { ...ex, updatedAt: Number(ex.updatedAt) || Date.now() };
            if (!ex.done) delete clean.done;
            if (!ex.deleted) delete clean.deleted;
            if (!Number(ex.snoozedUntil)) delete clean.snoozedUntil;
            if (clean.done || clean.deleted || clean.snoozedUntil) exceptions[iso] = clean;
          });
        }
        result.series.push({
          ...raw,
          id: typeof raw.id === "string" && raw.id ? raw.id : makeId(),
          text: raw.text.trim().slice(0, 140),
          freq: raw.freq,
          start: raw.start,
          end,
          updatedAt: Number(raw.updatedAt) || Number(raw.createdAt) || Date.now(),
          exceptions
        });
      });
    }

    return result;
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: 2,
        view: data.view,
        tasks: data.tasks,
        series: data.series,
        settings: data.settings
      }));
      syncNativeWidget();
      return true;
    } catch (error) {
      showToast(t("widget.009"));
      return false;
    }
  }

  function buildWidgetPayload() {
    const iso = toISO(startOfDay(new Date()));
    const date = fromISO(iso);
    const entries = getEntries(iso);
    return {
      date: iso,
      label: formatLongDate(date),
      weekday: WEEKDAYS_FULL[date.getDay()],
      holiday: holidayFor(iso) || "",
      phase: resolveDaytime(),
      sky: data.settings.sky || "auto",
      done: entries.filter((entry) => entry.done).length,
      total: entries.length,
      tasks: entries.slice(0, 8).map((entry) => ({
        text: entry.text.slice(0, 80),
        done: entry.done,
        series: entry.isSeries
      }))
    };
  }

  function nativeWidgetPlugin() {
    const capacitor = window.Capacitor;
    if (!capacitor || typeof capacitor.isNativePlatform !== "function" || !capacitor.isNativePlatform()) {
      return null;
    }
    if (typeof capacitor.registerPlugin === "function") {
      return capacitor.registerPlugin("WidgetBridge");
    }
    return capacitor.Plugins && capacitor.Plugins.WidgetBridge ? capacitor.Plugins.WidgetBridge : null;
  }

  function syncNativeWidget() {
    const plugin = nativeWidgetPlugin();
    if (!plugin || typeof plugin.sync !== "function") return;
    window.clearTimeout(widgetSyncTimer);
    widgetSyncTimer = window.setTimeout(() => {
      try {
        const payload = JSON.stringify(buildWidgetPayload());
        Promise.resolve(plugin.sync({ payload })).catch(() => {});
      } catch (error) {
        // The native widget is optional and must never break the web app.
      }
    }, 350);
  }

  function isSeriesActiveOn(series, iso) {
    return window.PixelCore.isSeriesActiveOn(series, iso);
  }

  function getEntries(iso) {
    const tasks = (data.tasks[iso] || []).map((task) => ({
      key: task.id,
      taskId: task.id,
      seriesId: null,
      text: task.text,
      done: task.done,
      createdAt: task.createdAt || 0,
      isSeries: false
    }));
    const recurring = data.series
      .filter((series) => isSeriesActiveOn(series, iso))
      .map((series) => {
        const exception = series.exceptions[iso] || {};
        return {
          key: `${series.id}@${iso}`,
          taskId: null,
          seriesId: series.id,
          text: series.text,
          done: Boolean(exception.done),
          createdAt: series.createdAt || 0,
          isSeries: true
        };
      });
    return tasks.concat(recurring).sort((a, b) => a.createdAt - b.createdAt);
  }

  function getEntry(iso, key) {
    return getEntries(iso).find((entry) => entry.key === key) || null;
  }

  function holidayFor(iso) {
    if (!HOLIDAYS_ENABLED || !data.settings.showHolidays) return null;
    const date = fromISO(iso);
    return HOLIDAYS[`${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`] || null;
  }

  function seriesShort(series) {
    if (series.freq === "daily") return t("ui.274");
    if (series.freq === "weekdays") return t("ui.284");
    if (series.freq === "weekly") return t("widget.013");
    if (series.freq === "custom-days") return t("widget.014");
    if (series.freq === "custom-weekdays") return t("widget.016");
    return t("widget.015");
  }

  function isEnglish() {
    const i18n = (typeof window !== "undefined" && window.PixelI18n)
      || (typeof require === "function" ? require("./i18n.js") : null);
    return Boolean(i18n && typeof i18n.language === "function" && i18n.language() === "en");
  }

  function formatLongDate(date) {
    // Порядок зависит от языка: «9 ноября 2026» или «November 9, 2026».
    return isEnglish()
      ? `${MONTHS_NOMINATIVE[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`
      : `${date.getDate()} ${MONTHS_GENITIVE[date.getMonth()]} ${date.getFullYear()}`;
  }

  function renderDate() {
    const now = new Date();
    const iso = toISO(startOfDay(now));
    const date = fromISO(iso);
    const holiday = holidayFor(iso);
    knownToday = iso;

    els.weekday.textContent = WEEKDAYS_FULL[date.getDay()];
    els.day.textContent = String(date.getDate());
    els.month.textContent = isEnglish() ? MONTHS_NOMINATIVE[date.getMonth()] : MONTHS_GENITIVE[date.getMonth()];
    els.year.textContent = String(date.getFullYear());
    els.dateLabel.textContent = formatLongDate(date);
    els.clock.textContent = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    els.holiday.hidden = !holiday;
    els.holiday.textContent = holiday ? `★ ${holiday}` : "";
    document.title = isEnglish()
      ? t("widget.023", [`${MONTHS_NOMINATIVE[date.getMonth()]} ${date.getDate()}`, date.getFullYear()])
      : t("widget.023", [date.getDate(), MONTHS_GENITIVE[date.getMonth()]]);
  }

  function renderTasks() {
    const iso = toISO(startOfDay(new Date()));
    const entries = getEntries(iso);
    const done = entries.filter((entry) => entry.done).length;
    const percent = entries.length ? Math.round((done / entries.length) * 100) : 0;

    els.progress.textContent = `${done} / ${entries.length}`;
    els.bar.style.width = `${percent}%`;
    els.tasks.replaceChildren();

    if (!entries.length) {
      const empty = document.createElement("li");
      empty.className = "widget-empty";
      const title = document.createElement("p");
      title.className = "widget-empty-title";
      title.textContent = t("widget.002");
      const note = document.createElement("p");
      note.className = "widget-empty-note";
      note.textContent = t("widget.006");
      empty.append(title, note);
      els.tasks.appendChild(empty);
      return;
    }

    entries.slice(0, MAX_VISIBLE).forEach((entry) => {
      const item = document.createElement("li");
      item.className = `widget-task${entry.done ? " is-done" : ""}`;

      const label = document.createElement("label");
      label.className = "widget-check-wrap";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "widget-check";
      checkbox.checked = entry.done;
      checkbox.dataset.key = entry.key;
      checkbox.setAttribute("aria-label", `${entry.done ? t("ui.490") : t("ui.491")}: ${entry.text}`);
      const mark = document.createElement("span");
      mark.className = "widget-checkmark";
      mark.setAttribute("aria-hidden", "true");
      label.append(checkbox, mark);

      const body = document.createElement("span");
      body.className = "widget-task-body";
      const text = document.createElement("span");
      text.className = "widget-task-text";
      text.textContent = entry.text;
      body.appendChild(text);
      if (entry.isSeries) {
        const series = data.series.find((item) => item.id === entry.seriesId);
        const meta = document.createElement("span");
        meta.className = "widget-task-meta";
        const repeat = document.createElement("span");
        repeat.className = "widget-repeat";
        repeat.textContent = "↻";
        repeat.setAttribute("aria-hidden", "true");
        meta.append(repeat, document.createTextNode(series ? seriesShort(series) : t("widget.017")));
        body.appendChild(meta);
      }

      item.append(label, body);
      els.tasks.appendChild(item);
    });

    if (entries.length > MAX_VISIBLE) {
      const more = document.createElement("li");
      more.className = "widget-more";
      more.textContent = t("widget.019", [entries.length - MAX_VISIBLE]);
      els.tasks.appendChild(more);
    }
  }

  function resolveDaytime() {
    const now = new Date();
    return window.PixelCore.skyPhaseFor(now.getHours() + now.getMinutes() / 60, data.settings.sky);
  }

  function applyDaytime() {
    const phase = resolveDaytime();
    const root = document.documentElement;
    if (root.dataset.daytime === phase) return;
    root.dataset.daytime = phase;
    syncNativeWidget();
  }

  function renderAll() {
    applyDaytime();
    renderDate();
    renderTasks();
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove("is-visible"), 1900);
  }

  function toggleTask(key, checked) {
    const iso = toISO(startOfDay(new Date()));
    const entry = getEntry(iso, key);
    if (!entry) return;

    if (entry.isSeries) {
      const series = data.series.find((item) => item.id === entry.seriesId);
      if (!series) return;
      const exception = series.exceptions[iso] || {};
      if (checked) exception.done = true;
      else delete exception.done;
      if (exception.done || exception.deleted) series.exceptions[iso] = exception;
      else delete series.exceptions[iso];
    } else {
      const task = (data.tasks[iso] || []).find((item) => item.id === entry.taskId);
      if (!task) return;
      task.done = checked;
    }

    save();
    renderTasks();
    showToast(checked ? t("widget.001") : t("widget.012"));
  }

  function addTask(text) {
    const clean = text.trim().replace(/\s+/g, " ");
    if (!clean) {
      showToast(t("ui.125"));
      els.input.focus();
      return;
    }
    const iso = toISO(startOfDay(new Date()));
    if (!data.tasks[iso]) data.tasks[iso] = [];
    data.tasks[iso].push({
      id: makeId(),
      text: clean.slice(0, 140),
      done: false,
      createdAt: Date.now()
    });
    save();
    els.input.value = "";
    renderTasks();
    showToast(t("widget.005"));
    els.input.focus();
  }

  function registerServiceWorker() {
    const capacitor = window.Capacitor;
    if (capacitor && typeof capacitor.isNativePlatform === "function" && capacitor.isNativePlatform()) return;
    if (!("serviceWorker" in navigator) || !/^https?:$/.test(window.location.protocol)) return;
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  els.form.addEventListener("submit", (event) => {
    event.preventDefault();
    addTask(els.input.value);
  });

  els.tasks.addEventListener("change", (event) => {
    const checkbox = event.target.closest(".widget-check");
    if (!checkbox) return;
    toggleTask(checkbox.dataset.key, checkbox.checked);
  });

  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY) return;
    data = normalizeStore(loadRaw());
    renderAll();
  });

  window.setInterval(() => {
    applyDaytime();
    const current = toISO(startOfDay(new Date()));
    if (current !== knownToday) renderAll();
    else els.clock.textContent = `${pad2(new Date().getHours())}:${pad2(new Date().getMinutes())}`;
  }, 15000);

  registerServiceWorker();
  // Разметка переведена по data-i18n: boot.js применяет язык в <head>, когда тела
  // ещё нет, поэтому повторяем применение к DOM здесь, после его построения.
  if (window.PixelI18n && typeof window.PixelI18n.applyDom === "function") {
    window.PixelI18n.applyDom(document);
  }
  renderAll();
  syncNativeWidget();
})();
