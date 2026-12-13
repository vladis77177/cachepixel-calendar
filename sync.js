// Схема данных v4 и слияние состояний для будущей синхронизации.
// Модуль не зависит от DOM: его же использует localStorage-клиент и тесты (node --test).
(function (root) {
  "use strict";
// i18n:extract:t
  const t = (key, params) => {
    const i18n = (typeof window !== "undefined" && window.PixelI18n)
      || (typeof require === "function" ? require("./i18n.js") : null);
    return i18n && typeof i18n.t === "function" ? i18n.t(key, params) : key;
  };

  const SCHEMA_VERSION = 4;
  // За сколько до срока напоминать. null — ровно в срок.
  const LEAD_MINUTES = [10, 60, 1440];
  // Могилы старше месяца не нужны: все устройства успевали обменяться.
  const TOMBSTONE_TTL_MS = 30 * 86400000;
  // Обрезаем могилы только после недавнего успешного обмена: иначе удаление
  // с другого устройства «воскресит» запись.
  const TOMBSTONE_SYNC_GRACE_MS = 7 * 86400000;
  const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
  const ISO_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
  // Дублируем значения из app.js: sync.js должен работать без DOM.
  const DEFAULT_SETTINGS = {
    showHolidays: false,
    profile: "auto",
    density: "comfortable",
    motion: "auto",
    dialogAnimation: "auto",
    decor: true,
    sky: "auto",
    holiday: "auto",
    weekStart: 1,
    morningDigest: false,
    digestTime: "08:00",
    updateCheck: true,
    haptics: true,
    templates: [],
    themeId: "default",
    themePack: null,
    themeSaves: [],
    updatedAt: 0
  };

  function normalizeTemplates(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const list = [];
    raw.forEach((value) => {
      if (typeof value !== "string") return;
      const text = value.trim().replace(/\s+/g, " ").slice(0, 60);
      if (!text || seen.has(text)) return;
      seen.add(text);
      list.push(text);
    });
    return list.slice(0, 12);
  }

  // Тема — настройка: id строкой, пак объектом. Пак принимается только если он
  // проходит валидатор и его id совпадает с themeId, иначе null (встроенная тема).
  // Валидатор один — window.PixelTheme; без него (старый клиент) пак не трогаем.
  function normalizeThemeId(raw) {
    if (typeof raw !== "string") return DEFAULT_SETTINGS.themeId;
    const id = raw.trim();
    if (id === "" || id === "default") return "default";
    const theme = Theme();
    return theme && theme.ID_PATTERN.test(id) ? id : "default";
  }

  function normalizeThemePack(themeId, raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const theme = Theme();
    // Без валидатора (клиент без модуля тем) пак не принимаем: непроверенные цвета
    // в настройках не нужны, а вернуть тему можно повторным импортом файла.
    if (!theme || typeof theme.validate !== "function") return null;
    const result = theme.validate(raw);
    if (!result.ok || !result.pack || result.pack.id !== themeId) return null;
    if (typeof theme.audit === "function" && theme.audit(result.pack).length) return null;
    return result.pack;
  }

  // Сохранённые свои темы синхронизируются вместе с настройками. Без валидатора
  // список пуст — как и одиночный пак, чужой клиент его не принимает.
  function normalizeThemeSaves(raw) {
    const theme = Theme();
    if (!theme || typeof theme.normalizeSaves !== "function") return [];
    return theme.normalizeSaves(raw);
  }

  function Theme() {
    return root.PixelTheme;
  }

  // Настройки синхронизируются блоком: недостающие поля заполняем
  // значениями по умолчанию, иначе пустой сервер обнулит интерфейс.
  function normalizeSettings(raw) {
    const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    return {
      ...DEFAULT_SETTINGS,
      ...source,
      morningDigest: source.morningDigest === true,
      digestTime: normalizeDigestTime(source.digestTime),
      // Единственный исходящий запрос приложения (GitHub API в APK).
      // Мусор в поле не должен тихо включать сеть: только явный false выключает,
      // всё остальное — включено по умолчанию, как и раньше.
      updateCheck: source.updateCheck !== false,
      // Тактильная отдача: по умолчанию включена, выключает только явный false.
      haptics: source.haptics !== false,
      templates: normalizeTemplates(source.templates),
      themeId: normalizeThemeId(source.themeId),
      themePack: normalizeThemePack(source.themeId, source.themePack),
      themeSaves: normalizeThemeSaves(source.themeSaves),
      updatedAt: timeMs(source.updatedAt)
    };
  }

  function normalizeLead(value) {
    const number = Number(value);
    return LEAD_MINUTES.includes(number) ? number : null;
  }

  // Аддитивные поля новых частот: «каждые N дней» и набор дней недели.
  // Пустое поле — null/[], а не повод выбросить серию: старая схема живёт дальше.
  function normalizeInterval(value) {
    const number = Math.floor(Number(value));
    return number >= 1 && number <= 99 ? number : null;
  }

  function normalizeWeekdays(value) {
    if (!Array.isArray(value)) return [];
    const seen = [];
    value.forEach((item) => {
      const day = Math.floor(Number(item));
      if (!Number.isFinite(day) || day < 0 || day > 6) return;
      if (seen.indexOf(day) === -1) seen.push(day);
    });
    return seen.sort((a, b) => a - b);
  }

  function normalizeDigestTime(value) {
    const text = String(value || "");
    return TIME_PATTERN.test(text) ? text : DEFAULT_SETTINGS.digestTime;
  }

  function timeMs(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : 0;
  }

  function normalizeTime(value) {
    return typeof value === "string" && TIME_PATTERN.test(value) ? value : null;
  }

  function normalizeRemindAt(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : null;
  }

  function makeId() {
    return `task-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  // Приводит задачу/серию к виду v4. Старые записи получают updatedAt = createdAt,
  // а deletedAt остаётся пустым: миграция ничего не удаляет.
  function normalizeTask(raw, fallbackNow) {
    const createdAt = timeMs(raw.createdAt) || fallbackNow;
    const updatedAt = Math.max(createdAt, timeMs(raw.updatedAt) || createdAt);
    const deletedAt = timeMs(raw.deletedAt) || null;
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : makeId(),
      text: typeof raw.text === "string" ? raw.text : "",
      done: Boolean(raw.done),
      createdAt,
      updatedAt,
      deletedAt,
      time: normalizeTime(raw.time),
      remindAt: normalizeRemindAt(raw.remindAt),
      snoozedUntil: normalizeRemindAt(raw.snoozedUntil),
      leadMinutes: normalizeLead(raw.leadMinutes)
    };
  }

  function normalizeException(raw, fallbackAt) {
    const exception = {};
    if (raw && raw.done) exception.done = true;
    if (raw && raw.deleted) exception.deleted = true;
    const snoozed = normalizeRemindAt(raw && raw.snoozedUntil);
    if (snoozed) exception.snoozedUntil = snoozed;
    exception.updatedAt = Math.max(timeMs(raw && raw.updatedAt), timeMs(fallbackAt));
    return exception;
  }

  function normalizeSeries(raw, fallbackNow) {
    const createdAt = timeMs(raw.createdAt) || fallbackNow;
    const updatedAt = Math.max(createdAt, timeMs(raw.updatedAt) || createdAt);
    const exceptions = {};
    const source = raw.exceptions && typeof raw.exceptions === "object" && !Array.isArray(raw.exceptions)
      ? raw.exceptions
      : {};
    Object.keys(source).sort().forEach((iso) => {
      if (!ISO_PATTERN.test(iso)) return;
      const exception = normalizeException(source[iso], updatedAt);
      // Пустые исключения с меткой времени нужны: иначе снятая галочка
      // «воскресает» с другого устройства, где она ещё отмечена.
      if (exception.done || exception.deleted || exception.updatedAt) exceptions[iso] = exception;
    });
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : makeId(),
      text: typeof raw.text === "string" ? raw.text : "",
      freq: typeof raw.freq === "string" ? raw.freq : "none",
      start: typeof raw.start === "string" ? raw.start : "",
      end: typeof raw.end === "string" ? raw.end : null,
      time: normalizeTime(raw.time),
      leadMinutes: normalizeLead(raw.leadMinutes),
      interval: normalizeInterval(raw.interval),
      days: normalizeWeekdays(raw.days),
      createdAt,
      updatedAt,
      deletedAt: timeMs(raw.deletedAt) || null,
      exceptions
    };
  }

  // Миграция v2→v3. Возвращает структурно корректное состояние; проверку
  // пользовательских значений (виды, настройки) по-прежнему делает app.js.
  function migrateState(parsed) {
    const now = Date.now();
    const source = parsed && typeof parsed === "object" ? parsed : {};
    const tasks = {};
    if (source.tasks && typeof source.tasks === "object" && !Array.isArray(source.tasks)) {
      Object.keys(source.tasks).forEach((iso) => {
        if (!ISO_PATTERN.test(iso)) return;
        const list = source.tasks[iso];
        if (!Array.isArray(list)) return;
        const clean = list
          .filter((task) => task && typeof task === "object")
          .map((task) => normalizeTask(task, now));
        if (clean.length) tasks[iso] = clean;
      });
    }

    const series = Array.isArray(source.series)
      ? source.series
        .filter((item) => item && typeof item === "object")
        .map((item) => normalizeSeries(item, now))
      : [];

    const settings = normalizeSettings(source.settings);

    return { version: SCHEMA_VERSION, view: source.view, tasks, series, settings };
  }

  // LWW по сущности: побеждает больший updatedAt, при равенстве — локальная запись.
  // Так повторное слияние тех же данных ничего не меняет (идемпотентность).
  function newer(local, remote) {
    if (!local) return remote;
    if (!remote) return local;
    return timeMs(remote.updatedAt) > timeMs(local.updatedAt) ? remote : local;
  }

  function indexTasks(state) {
    const map = new Map();
    Object.keys(state.tasks || {}).forEach((iso) => {
      (state.tasks[iso] || []).forEach((task) => {
        if (!task || !task.id) return;
        const current = map.get(task.id);
        if (!current || timeMs(task.updatedAt) > timeMs(current.task.updatedAt)) {
          map.set(task.id, { iso, task });
        }
      });
    });
    return map;
  }

  function mergeExceptions(local, remote) {
    const merged = {};
    const source = local && typeof local === "object" ? local : {};
    const incoming = remote && typeof remote === "object" ? remote : {};
    const keys = new Set([...Object.keys(source), ...Object.keys(incoming)]);
    [...keys].sort().forEach((iso) => {
      const picked = newer(source[iso], incoming[iso]);
      if (!picked) return;
      merged[iso] = {
        ...picked,
        updatedAt: timeMs(picked.updatedAt)
      };
    });
    return merged;
  }

  function mergeSeries(local, remote) {
    const merged = newer(local, remote);
    const alive = !merged.deletedAt || timeMs(merged.updatedAt) > timeMs(merged.deletedAt);
    return {
      ...merged,
      updatedAt: timeMs(merged.updatedAt),
      deletedAt: alive ? null : merged.deletedAt,
      exceptions: mergeExceptions(local && local.exceptions, remote && remote.exceptions)
    };
  }

  function sortTasks(tasks) {
    Object.keys(tasks).sort().forEach((iso) => {
      tasks[iso].sort((a, b) => a.createdAt - b.createdAt || String(a.id).localeCompare(String(b.id)));
    });
    return tasks;
  }

  // Сбитые часы устройства не должны выигрывать LWW: всё, что «из будущего» относительно
  // серверного времени, подрезаем до него. Тот же допуск, что у сервера (server.js).
  const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

  function clampFuture(state, now) {
    if (!state || typeof state !== "object") return state;
    const limit = now + MAX_FUTURE_SKEW_MS;
    const copy = JSON.parse(JSON.stringify(state));
    const fix = (item) => {
      if (item && timeMs(item.updatedAt) > limit) item.updatedAt = Math.floor(now);
    };
    Object.keys(copy.tasks || {}).forEach((iso) => {
      if (Array.isArray(copy.tasks[iso])) copy.tasks[iso].forEach(fix);
    });
    (copy.series || []).forEach(fix);
    fix(copy.settings);
    return copy;
  }

  // Убирает могилы старше TOMBSTONE_TTL_MS из задач и серий. Мутирует state на месте
  // и возвращает число убранных записей. Условие «когда можно» проверяет вызывающий.
  function pruneTombstones(state, now) {
    if (!state || typeof state !== "object") return 0;
    const moment = Number.isFinite(now) ? now : Date.now();
    let removed = 0;
    const expired = (item) => {
      const deletedAt = timeMs(item && item.deletedAt);
      return Boolean(deletedAt) && moment - deletedAt > TOMBSTONE_TTL_MS;
    };
    if (state.tasks && typeof state.tasks === "object") {
      Object.keys(state.tasks).forEach((iso) => {
        if (!Array.isArray(state.tasks[iso])) return;
        const kept = state.tasks[iso].filter((task) => {
          if (!expired(task)) return true;
          removed += 1;
          return false;
        });
        if (kept.length) state.tasks[iso] = kept;
        else delete state.tasks[iso];
      });
    }
    if (Array.isArray(state.series)) {
      state.series = state.series.filter((series) => {
        if (!expired(series)) return true;
        removed += 1;
        return false;
      });
    }
    return removed;
  }

  function mergeStates(localState, remoteState) {
    const local = localState || { tasks: {}, series: [], settings: {} };
    const remote = remoteState || { tasks: {}, series: [], settings: {} };

    const byId = indexTasks(local);
    indexTasks(remote).forEach((entry, id) => {
      const current = byId.get(id);
      if (!current || timeMs(entry.task.updatedAt) > timeMs(current.task.updatedAt)) {
        byId.set(id, entry);
      }
    });

    const tasks = {};
    [...byId.keys()].sort().forEach((id) => {
      const entry = byId.get(id);
      const { iso, task } = entry;
      // Если правка случилась позже удаления, запись считается живой:
      // могила не должна пережить более новое изменение.
      const alive = !task.deletedAt || timeMs(task.updatedAt) > timeMs(task.deletedAt);
      const clean = alive ? { ...task, deletedAt: null } : task;
      if (!tasks[iso]) tasks[iso] = [];
      tasks[iso].push(clean);
    });
    sortTasks(tasks);

    const seriesById = new Map();
    (local.series || []).forEach((series) => {
      if (series && series.id) seriesById.set(series.id, series);
    });
    (remote.series || []).forEach((series) => {
      if (!series || !series.id) return;
      seriesById.set(series.id, mergeSeries(seriesById.get(series.id), series));
    });
    const series = [...seriesById.values()].sort(
      (a, b) => a.createdAt - b.createdAt || String(a.id).localeCompare(String(b.id))
    );

    const settings = normalizeSettings(
      timeMs(remote.settings && remote.settings.updatedAt) > timeMs(local.settings && local.settings.updatedAt)
        ? remote.settings
        : local.settings
    );

    return { version: SCHEMA_VERSION, view: local.view, tasks, series, settings };
  }

  // ── Синхронизация по локальной сети ─────────────────────────────────────
  const SYNC_KEY = "cachepixel-sync";
  const LEGACY_SYNC_KEY = "pixel-calendar-2027-sync";
  const SYNC_DEFAULTS = { url: "", token: "", lastSyncAt: 0, lastOkAt: 0, lastError: null };
  const SYNC_TIMEOUT = 8000;
  const SKEW_WARNING = 2 * 60 * 1000;

  let syncProvider = null;
  let syncPromise = null;
  let syncTimer = 0;
  let autoStarted = false;
  let statusListener = null;
  let lastStatus = { state: "idle" };
  // Пока идёт стирание, обмен не запускаем: иначе он вернёт только что удалённое.
  let suspended = false;

  function readSyncConfig() {
    if (typeof localStorage === "undefined") return { ...SYNC_DEFAULTS };
    try {
      let raw = localStorage.getItem(SYNC_KEY);
      if (raw === null) {
        // Код подключения прежнего бренда переезжает на новый ключ сразу при чтении.
        raw = localStorage.getItem(LEGACY_SYNC_KEY);
        if (raw !== null) localStorage.setItem(SYNC_KEY, raw);
      }
      const saved = JSON.parse(raw || "{}");
      return { ...SYNC_DEFAULTS, ...(saved && typeof saved === "object" ? saved : {}) };
    } catch (error) {
      return { ...SYNC_DEFAULTS };
    }
  }

  function writeSyncConfig(config) {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(SYNC_KEY, JSON.stringify({ ...SYNC_DEFAULTS, ...config }));
    } catch (error) {
      // Переполнение хранилища не должно ломать календарь.
    }
  }

  function normalizeServerUrl(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    const withScheme = /^[a-z]+:\/\//i.test(raw) ? raw : `http://${raw}`;
    try {
      const parsed = new URL(withScheme);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
      return parsed.origin + parsed.pathname.replace(/\/+$/, "");
    } catch (error) {
      return "";
    }
  }

  function emitStatus(status) {
    lastStatus = status;
    if (typeof statusListener === "function") {
      try {
        statusListener(status);
      } catch (error) {
        // Слушатель интерфейса не должен ломать синхронизацию.
      }
    }
  }

  function getSyncStatus() {
    return { ...lastStatus, config: readSyncConfig() };
  }

  function configure(provider) {
    syncProvider = provider || null;
    startAutoSync();
  }

  function setStatusListener(listener) {
    statusListener = typeof listener === "function" ? listener : null;
  }

  function scheduleSync(delay) {
    if (suspended) return;
    if (!readSyncConfig().url) return;
    if (typeof setTimeout === "undefined") return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      syncNow();
    }, typeof delay === "number" ? delay : 2000);
  }

  // Один цикл: отправляем своё состояние, получаем слитое сервером.
  // Полный обмен вместо инкрементов: для личного объёма это дешевле и надёжнее.
  function syncNow() {
    if (suspended) return Promise.resolve({ ok: false, reason: t("sync.001") });
    if (syncPromise) return syncPromise;
    const config = readSyncConfig();
    if (!config.url || !config.token) {
      emitStatus({ state: "off" });
      return Promise.resolve({ ok: false, reason: t("sync.002") });
    }
    if (!syncProvider || typeof fetch === "undefined") {
      emitStatus({ state: "error", message: t("sync.008") });
      return Promise.resolve({ ok: false, reason: t("sync.008") });
    }

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeout = controller ? setTimeout(() => controller.abort(), SYNC_TIMEOUT) : 0;
    emitStatus({ state: "syncing" });

    syncPromise = Promise.resolve()
      .then(() => fetch(`${config.url}/api/state`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Sync-Token": config.token },
        body: JSON.stringify(syncProvider.getState()),
        cache: "no-store",
        signal: controller ? controller.signal : undefined
      }))
      .then((response) => {
        if (response.status === 401) throw new Error(t("sync.003"));
        if (!response.ok) throw new Error(t("sync.009", [response.status]));
        return response.json();
      })
      .then((remote) => {
        if (!remote || typeof remote.serverTime !== "number") {
          throw new Error(t("sync.005"));
        }
        const clock = remote.serverTime;
        const merged = mergeStates(
          clampFuture(syncProvider.getState(), clock),
          clampFuture(remote, clock)
        );
        syncProvider.applyState(merged);
        const skew = Math.abs(remote.serverTime - Date.now());
        // Сервер считает, сколько ушло на ПК и сколько пришло с него; ручной синк
        // показывает это человеку, иначе «готово» ничего не говорит о результате.
        const changes = remote.changes && typeof remote.changes === "object" ? remote.changes : null;
        const next = {
          ...readSyncConfig(),
          lastSyncAt: remote.serverTime,
          lastOkAt: Date.now(),
          lastError: null
        };
        writeSyncConfig(next);
        emitStatus({ state: "ok", at: next.lastOkAt, skew, changes });
        return { ok: true, changes };
      })
      .catch((error) => {
        const message = error && error.name === "AbortError"
          ? t("sync.006")
          : (error && error.message) || t("sync.004");
        writeSyncConfig({ ...readSyncConfig(), lastError: message });
        emitStatus({ state: "error", message });
        return { ok: false, reason: message };
      })
      .finally(() => {
        if (timeout) clearTimeout(timeout);
        syncPromise = null;
      });

    return syncPromise;
  }

  // Стирает серверную копию: без этого следующее слияние вернёт удалённые записи.
  // Ошибку отдаём наружу — интерфейс сам решит, что сказать человеку.
  function wipeRemote() {
    const config = readSyncConfig();
    if (!config.url || !config.token) {
      return Promise.reject(new Error(t("sync.007")));
    }
    if (typeof fetch === "undefined") {
      return Promise.reject(new Error(t("sync.008")));
    }
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeout = controller ? setTimeout(() => controller.abort(), SYNC_TIMEOUT) : 0;
    // Обмен мог быть в полёте: дожидаемся его, иначе он вернёт только что стёртое.
    const pending = syncPromise ? syncPromise.catch(() => null) : Promise.resolve(null);
    clearTimeout(syncTimer);
    suspended = true;
    emitStatus({ state: "syncing" });

    return pending
      .then(() => fetch(`${config.url}/api/state`, {
        method: "DELETE",
        headers: { "X-Sync-Token": config.token },
        cache: "no-store",
        signal: controller ? controller.signal : undefined
      }))
      .then((response) => {
        if (response.status === 401) throw new Error(t("sync.003"));
        if (!response.ok) throw new Error(t("sync.009", [response.status]));
        return response.json();
      })
      .then((remote) => {
        const next = {
          ...readSyncConfig(),
          lastSyncAt: typeof remote.serverTime === "number" ? remote.serverTime : Date.now(),
          lastOkAt: Date.now(),
          lastError: null
        };
        writeSyncConfig(next);
        emitStatus({ state: "ok", at: next.lastOkAt });
        return { ok: true };
      })
      .catch((error) => {
        const message = error && error.name === "AbortError"
          ? t("sync.006")
          : (error && error.message) || t("sync.004");
        writeSyncConfig({ ...readSyncConfig(), lastError: message });
        emitStatus({ state: "error", message });
        throw error instanceof Error ? error : new Error(message);
      })
      .finally(() => {
        suspended = false;
        if (timeout) clearTimeout(timeout);
      });
  }

  function startAutoSync() {
    if (autoStarted || typeof document === "undefined") return;
    autoStarted = true;
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) scheduleSync(800);
    });
    if (typeof window !== "undefined") {
      window.addEventListener("online", () => scheduleSync(1200));
    }
  }

  const api = {
    SCHEMA_VERSION,
    migrateState,
    mergeStates,
    clampFuture,
    MAX_FUTURE_SKEW_MS,
    TOMBSTONE_TTL_MS,
    TOMBSTONE_SYNC_GRACE_MS,
    pruneTombstones,
    normalizeTime,
    normalizeSettings,
    configure,
    syncNow,
    wipeRemote,
    scheduleSync,
    getSyncStatus,
    setStatusListener,
    getSyncConfig: readSyncConfig,
    saveSyncConfig: writeSyncConfig,
    normalizeServerUrl,
    SKEW_WARNING
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.PixelSync = api;
})(typeof window !== "undefined" ? window : globalThis);
