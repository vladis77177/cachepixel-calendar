// Тактильная отдача. В APK — свой нативный плагин Vibe (native/android/java/VibePlugin.java):
// те же рисунки, что у пресетов Capacitor Haptics, но с амплитудой 80% — Light 88/255,
// Medium 144/255, Error 96 → пауза → 200. В браузере — navigator.vibrate длительностью
// (веб-API амплитуду не умеет). Выключено — ни один путь не вызывается.
//
// Сигналов три, по числу мест, где глаз смотрит не на экран:
//   done   — отметка дела (самое частое, поэтому лёгкий удар);
//   remove — удаление дела или серии (заметнее, рядом живёт «Отменить»);
//   error  — отказ (тема, битый файл, сервер недоступен): двойной, спутать нельзя.
(function (global) {
  "use strict";

  const SIGNALS = {
    done: { fallback: 10 },
    remove: { fallback: 20 },
    error: { fallback: [15, 50, 15] }
  };

  function bridge(scope) {
    const capacitor = scope.Capacitor;
    const plugins = capacitor && capacitor.Plugins;
    if (!plugins || !plugins.Vibe || typeof plugins.Vibe.fire !== "function") return null;
    return plugins.Vibe;
  }

  // Короткий отклик. Возвращает true, если сигнал куда-то ушёл: тестам и smoke
  // это единственный способ отличить «нет вибромотора» от «выключено в настройках».
  function fire(kind, settings, scope) {
    const signal = SIGNALS[kind];
    if (!signal) return false;
    if (settings && settings.haptics === false) return false;
    const host = scope || global;
    // Вибрация — украшение: её отказ не должен ломать само действие.
    try {
      const vibe = bridge(host);
      if (vibe) {
        const call = vibe.fire({ kind });
        if (call && typeof call.catch === "function") call.catch(() => {});
        return true;
      }
      const navigator = host.navigator;
      if (navigator && typeof navigator.vibrate === "function") {
        navigator.vibrate(signal.fallback);
        return true;
      }
    } catch (error) {
      return false;
    }
    return false;
  }

  const api = { fire, SIGNALS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.PixelHaptics = api;
})(typeof window !== "undefined" ? window : globalThis);
