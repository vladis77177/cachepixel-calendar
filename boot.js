// Ранний бутстрап фазы неба: ставит data-daytime до первой отрисовки страницы.
// Без него первый кадр всегда дневной (#82d4fb), а затем CSS плавно (1.2 с)
// переходит в вечернюю или ночную тему — это и видно как «белая вспышка».
(function (root) {
  const SETTINGS_KEY = "cachepixel-v1";
  const LEGACY_SETTINGS_KEY = "pixel-calendar-2027-v1";

  function readSettingsRaw() {
    const raw = root.localStorage.getItem(SETTINGS_KEY);
    // app.js переезжает на новый ключ при старте; до этого читаем старый.
    return raw !== null ? raw : root.localStorage.getItem(LEGACY_SETTINGS_KEY);
  }

  function storedSky() {
    try {
      const raw = readSettingsRaw();
      if (!raw) return "auto";
      const parsed = JSON.parse(raw);
      const sky = parsed && parsed.settings && parsed.settings.sky;
      return typeof sky === "string" ? sky : "auto";
    } catch (error) {
      return "auto";
    }
  }

  // Язык из тех же настроек, что читает app.js: без него первый кадр был бы русским,
  // а затем интерфейс переключился бы на английский.
  function storedLanguage() {
    try {
      const raw = readSettingsRaw();
      if (!raw) return undefined;
      const parsed = JSON.parse(raw);
      const language = parsed && parsed.settings && parsed.settings.language;
      return typeof language === "string" ? language : undefined;
    } catch (error) {
      return undefined;
    }
  }

  function apply(doc, now) {
    const core = root.PixelCore;
    if (!doc || !core || typeof core.skyPhaseFor !== "function") return null;
    const hour = now.getHours() + now.getMinutes() / 60;
    const phase = core.skyPhaseFor(hour, storedSky());
    doc.documentElement.dataset.daytime = phase;
    return phase;
  }

  // Тема — из тех же настроек, до первой отрисовки: иначе видно вспышку встроенной
  // палитры, а затем перекраску. Применяем палитру для уже известной фазы.
  // Официальный пак хранится только id (он уже есть в themes/builtin.js), своя
  // тема — целиком: так синхронизация не таскает 14 КБ статики в каждом пейлоаде.
  function storedTheme() {
    try {
      const raw = readSettingsRaw();
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const settings = parsed && parsed.settings;
      if (!settings) return null;
      if (settings.themePack && settings.themePack.id) return settings.themePack;
      const theme = root.PixelTheme;
      if (!theme || typeof settings.themeId !== "string") return null;
      if (typeof theme.packs === "function") {
        const official = theme.packs().find((pack) => pack.id === settings.themeId);
        if (official) return official;
      }
      if (Array.isArray(settings.themeSaves)) {
        return settings.themeSaves.find((pack) => pack && pack.id === settings.themeId) || null;
      }
      return null;
    } catch (error) {
      return null;
    }
  }

  function applyTheme(doc) {
    const theme = root.PixelTheme;
    if (!theme || !doc) return false;
    const night = doc.documentElement.dataset.daytime === "night";
    return theme.apply(doc, storedTheme(), { night });
  }

  // Применение языка к документу до первой отрисовки; без i18n.js молча ничего не делаем.
  function applyLanguage(doc) {
    const i18n = root.PixelI18n;
    if (!i18n || typeof i18n.apply !== "function") return null;
    const requested = storedLanguage();
    const active = requested === undefined ? i18n.apply() : i18n.apply(requested);
    if (doc && doc.documentElement) doc.documentElement.lang = active;
    return active;
  }

  root.PixelBoot = { apply, storedSky, storedLanguage, applyLanguage, storedTheme, applyTheme };
  if (typeof document !== "undefined") {
    apply(document, new Date());
    applyTheme(document);
    applyLanguage(document);
  }
  if (typeof module !== "undefined" && module.exports) module.exports = root.PixelBoot;
})(typeof window !== "undefined" ? window : globalThis);
