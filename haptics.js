// Тактильная отдача. В APK — @capacitor/haptics (на Android настоящая амплитуда:
// Light 110/255, Medium 180/255, Error — двойной удар), в браузере — navigator.vibrate
// с длительностью: веб-API амплитуду не умеет. Выключено — ни один путь не вызывается.
//
// Сигналов три, по числу мест, где глаз смотрит не на экран:
//   done   — отметка дела (самое частое, поэтому лёгкий удар);
//   remove — удаление дела или серии (заметнее, рядом живёт «Отменить»);
//   error  — отказ (тема, битый файл, сервер недоступен): двойной, спутать нельзя.
(function (global) {
  "use strict";

  const SIGNALS = {
    done: { impact: "LIGHT", fallback: 10 },
    remove: { impact: "MEDIUM", fallback: 20 },
    error: { notification: "ERROR", fallback: [15, 50, 15] }
  };

  function plugin(scope) {
    const capacitor = scope.Capacitor;
    return capacitor && capacitor.Plugins ? capacitor.Plugins.Haptics : null;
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
      const haptics = plugin(host);
      if (haptics) {
        const call = signal.notification
          ? haptics.notification({ type: signal.notification })
          : haptics.impact({ style: signal.impact });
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
