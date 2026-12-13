// Темы (скины) CachePixel: реестр, валидация пака, применение палитры.
//
// Модуль, как и i18n.js, не знает о DOM до момента apply(): словарь цветов
// проверяется и в браузере, и в node --test.
//
// Форма пака — карта «имя токена → значение», день и ночь отдельно. Тема не
// приносит CSS: она задаёт значения тех же кастомных свойств, что объявлены
// в styles.css (:root), а незаданные берут встроенные. Так автору темы не нужно
// знать все 218 внутренних токенов: достаточно тех ролей, что он хочет изменить.
//
// Почему не CSS: произвольные селекторы ломают сетку и требуют снятия CSP
// style-src 'self'. Почему не подпись: файл не исполняется, а офлайн-обещание
// важнее борьбы с копированием (решение владельца, раздел 43 плана).
(function (root) {
  "use strict";

  // Белый список имён и встроенные значения генерируются из styles.css,
  // чтобы не разъезжаться с кодом (tools/theme-lab/build-theme-whitelist.js).
  /* @generated whitelist begin */
  const WHITELIST = [
    "--blue",
    "--fn-14261361",
    "--fn-2f2013",
    "--fn-2f532e33",
    "--fn-2f532e38",
    "--fn-2f5520",
    "--fn-2f6721",
    "--fn-322213",
    "--fn-32661f",
    "--fn-34241614",
    "--fn-3a1006",
    "--fn-3a291b1a",
    "--fn-3a291b8c",
    "--fn-3a291bcc",
    "--fn-3a291bd1",
    "--fn-3d5e2d",
    "--fn-3d6b2f",
    "--fn-3d702b",
    "--fn-3e522f",
    "--fn-3e6b2e",
    "--fn-3f6d34",
    "--fn-3f762c",
    "--fn-44301c",
    "--fn-45652f",
    "--fn-47321d",
    "--fn-478c31",
    "--fn-496333",
    "--fn-4b371f",
    "--fn-4b8735",
    "--fn-4c5a34",
    "--fn-4d3a24",
    "--fn-4d7cae",
    "--fn-4f8f39",
    "--fn-533b20",
    "--fn-577a43",
    "--fn-62b845",
    "--fn-69b64d",
    "--fn-6b5433",
    "--fn-6c5537",
    "--fn-6f5333",
    "--fn-6f5939",
    "--fn-725b3a",
    "--fn-745f3e",
    "--fn-74603e",
    "--fn-77603e",
    "--fn-7a6444",
    "--fn-7ebc5e",
    "--fn-816947",
    "--fn-83b766",
    "--fn-8560322e",
    "--fn-8a7453",
    "--fn-8ad969",
    "--fn-8b3a2b",
    "--fn-8b5a2b",
    "--fn-8b653712",
    "--fn-8dbd70",
    "--fn-8e673426",
    "--fn-8e7f6a",
    "--fn-9a8b74",
    "--fn-9d7a46",
    "--fn-a18b6a",
    "--fn-a28d6c",
    "--fn-a58f6d",
    "--fn-a74437",
    "--fn-action-ink",
    "--fn-ad9879",
    "--fn-b75848",
    "--fn-b88c4f21",
    "--fn-bevel-bottom",
    "--fn-body-ink",
    "--fn-border-8a7448",
    "--fn-border-b99761",
    "--fn-border-c3a16b",
    "--fn-border-c9ad78",
    "--fn-border-d8c294",
    "--fn-border-d8c29a",
    "--fn-border-d99a8b",
    "--fn-border-d9bf86",
    "--fn-border-soft-2",
    "--fn-border-soft-d3c5aa",
    "--fn-border-soft-d6c5a1",
    "--fn-btn-bottom",
    "--fn-btn-face",
    "--fn-btn-hover",
    "--fn-btn-ink",
    "--fn-btn-ink-172f10",
    "--fn-btn-top",
    "--fn-btn-top-a8eb87",
    "--fn-btn-top-b2ef91",
    "--fn-btn-top-soft",
    "--fn-c8a975",
    "--fn-card",
    "--fn-card-alt",
    "--fn-card-alt-f0e9da",
    "--fn-card-alt-fff6e5",
    "--fn-card-alt-fffdf4",
    "--fn-card-alt-fffef7",
    "--fn-card-alt-ffffff",
    "--fn-card-fbecc9",
    "--fn-card-ffefc9",
    "--fn-card-fff0ea",
    "--fn-card-fff2ce",
    "--fn-card-fff4d6",
    "--fn-card-fff4dc",
    "--fn-card-fff7e3",
    "--fn-card-ffffff14",
    "--fn-card-ffffffa6",
    "--fn-card-ffffffcc",
    "--fn-card-out",
    "--fn-card-out-e4d5b5",
    "--fn-card-out-faf3e2",
    "--fn-cde6b4",
    "--fn-cell",
    "--fn-cell-hover-inset",
    "--fn-cell-hover-shadow",
    "--fn-clock-ink",
    "--fn-cloud",
    "--fn-d8a79a",
    "--fn-d8f5c0",
    "--fn-d9a32c",
    "--fn-danger-hover",
    "--fn-danger-ink",
    "--fn-dash",
    "--fn-dash-d8b39f",
    "--fn-dash-e0cca4",
    "--fn-dash-e2cfa8",
    "--fn-dcaa36",
    "--fn-dialog-shadow",
    "--fn-dim",
    "--fn-dim-3a291b26",
    "--fn-dim-573e222e",
    "--fn-drop-fill",
    "--fn-drop-ring",
    "--fn-e0704f",
    "--fn-eaf8dc",
    "--fn-empty-border",
    "--fn-empty-wash",
    "--fn-f6b39b",
    "--fn-faffec",
    "--fn-ffdf7c",
    "--fn-fff0ec",
    "--fn-fff2a6",
    "--fn-fffaeb9e",
    "--fn-fffbf1eb",
    "--fn-ffffff1f",
    "--fn-ffffff40",
    "--fn-ffffff47",
    "--fn-ffffff6b",
    "--fn-ffffff80",
    "--fn-ffffff8c",
    "--fn-field-border",
    "--fn-field-label-ink",
    "--fn-focus-inset",
    "--fn-focus-ring",
    "--fn-focus-ring-green",
    "--fn-gold-ink",
    "--fn-gold-ink-5f4517",
    "--fn-gold-ink-6d4c14",
    "--fn-gold-ink-8e5e18",
    "--fn-green-ink",
    "--fn-header-ink-1c3d12",
    "--fn-holiday-ink",
    "--fn-holiday-red",
    "--fn-holiday-star",
    "--fn-inset",
    "--fn-inset-eee2c8",
    "--fn-link-green",
    "--fn-mini-ink",
    "--fn-month-green",
    "--fn-moon",
    "--fn-muted-ink",
    "--fn-night-edge",
    "--fn-night-sky",
    "--fn-note-faint",
    "--fn-outside-ink",
    "--fn-panel",
    "--fn-panel-2",
    "--fn-panel-2-1f2a1b",
    "--fn-panel-2-e7d1a3",
    "--fn-panel-2-f1e3c6",
    "--fn-panel-2-f7e6ba",
    "--fn-panel-2-f7ecd2",
    "--fn-panel-dots",
    "--fn-panel-f5e6c1",
    "--fn-panel-gloss",
    "--fn-pill",
    "--fn-pill-danger",
    "--fn-pill-done",
    "--fn-pill-done-ink",
    "--fn-pill-done-ink-8d816c",
    "--fn-pill-done-ink-b1a58f",
    "--fn-pill-done-ink-c2b79f",
    "--fn-pill-e7f7d9",
    "--fn-pill-edge",
    "--fn-pill-ink",
    "--fn-pill-srs",
    "--fn-pill-srs-e8f2ff",
    "--fn-pill-srs-f4f9ff",
    "--fn-pill-srs-ink",
    "--fn-pill-srs-ink-245d96",
    "--fn-pill-srs-ink-33557a",
    "--fn-pill-srs-ink-3f6590",
    "--fn-pill-srs-ink-a9c6e8",
    "--fn-scrim",
    "--fn-scroll-thumb",
    "--fn-selected-bevel",
    "--fn-selected-ring",
    "--fn-series-blue",
    "--fn-shadow-hard-logo",
    "--fn-star",
    "--fn-star-alt",
    "--fn-strong-ink",
    "--fn-task-dot",
    "--fn-task-dot-done",
    "--fn-tick-ink",
    "--fn-tile-border",
    "--fn-today-bevel",
    "--fn-today-ring",
    "--fn-track",
    "--fn-track-border",
    "--fn-track-stripe-dark",
    "--fn-track-stripe-light",
    "--fn-weekday-green",
    "--fn-weekday-ink",
    "--fn-weekend-ink",
    "--fn-year-edge",
    "--gold",
    "--gold-deep",
    "--green",
    "--green-dark",
    "--green-light",
    "--green-pale",
    "--ink",
    "--ink-faint",
    "--ink-soft",
    "--land-dirt",
    "--land-dirt-dark",
    "--land-dirt-light",
    "--land-grass",
    "--land-grass-dark",
    "--land-grass-edge",
    "--land-grass-light",
    "--land-grass-top",
    "--line",
    "--night-veil",
    "--paper",
    "--paper-deep",
    "--paper-shadow",
    "--pink",
    "--red",
    "--sky",
    "--sky-bottom",
    "--sky-glow",
    "--sky-mid",
    "--sky-top",
    "--sun-body",
    "--sun-glow",
    "--sun-halo",
    "--sun-inner"
  ];
  const BUILTIN = {
    "--blue": "#3d78b9",
    "--fn-14261361": "rgba(20, 38, 19, 0.38)",
    "--fn-2f2013": "#2f2013",
    "--fn-2f532e33": "rgba(47, 83, 46, 0.2)",
    "--fn-2f532e38": "rgba(47, 83, 46, 0.22)",
    "--fn-2f5520": "#2f5520",
    "--fn-2f6721": "#2f6721",
    "--fn-322213": "#322213",
    "--fn-32661f": "#32661f",
    "--fn-34241614": "rgba(52, 36, 22, 0.08)",
    "--fn-3a1006": "#3a1006",
    "--fn-3a291b1a": "rgba(58, 41, 27, 0.1)",
    "--fn-3a291b8c": "rgba(58, 41, 27, 0.55)",
    "--fn-3a291bcc": "rgba(58, 41, 27, 0.8)",
    "--fn-3a291bd1": "rgba(58, 41, 27, 0.82)",
    "--fn-3d5e2d": "#3d5e2d",
    "--fn-3d6b2f": "#3d6b2f",
    "--fn-3d702b": "#3d702b",
    "--fn-3e522f": "#3e522f",
    "--fn-3e6b2e": "#3e6b2e",
    "--fn-3f6d34": "#3f6d34",
    "--fn-3f762c": "#3f762c",
    "--fn-44301c": "#44301c",
    "--fn-45652f": "#45652f",
    "--fn-47321d": "#47321d",
    "--fn-478c31": "#478c31",
    "--fn-496333": "#496333",
    "--fn-4b371f": "#4b371f",
    "--fn-4b8735": "#4b8735",
    "--fn-4c5a34": "#4c5a34",
    "--fn-4d3a24": "#4d3a24",
    "--fn-4d7cae": "#4d7cae",
    "--fn-4f8f39": "#4f8f39",
    "--fn-533b20": "#533b20",
    "--fn-577a43": "#577a43",
    "--fn-62b845": "#62b845",
    "--fn-69b64d": "#69b64d",
    "--fn-6b5433": "#6b5433",
    "--fn-6c5537": "#6c5537",
    "--fn-6f5333": "#6f5333",
    "--fn-6f5939": "#6f5939",
    "--fn-725b3a": "#725b3a",
    "--fn-745f3e": "#745f3e",
    "--fn-74603e": "#74603e",
    "--fn-77603e": "#77603e",
    "--fn-7a6444": "#7a6444",
    "--fn-7ebc5e": "#7ebc5e",
    "--fn-816947": "#816947",
    "--fn-83b766": "#83b766",
    "--fn-8560322e": "rgba(133, 96, 50, 0.18)",
    "--fn-8a7453": "#8a7453",
    "--fn-8ad969": "#8ad969",
    "--fn-8b3a2b": "#8b3a2b",
    "--fn-8b5a2b": "#8b5a2b",
    "--fn-8b653712": "rgba(139, 101, 55, 0.07)",
    "--fn-8dbd70": "#8dbd70",
    "--fn-8e673426": "rgba(142, 103, 52, 0.15)",
    "--fn-8e7f6a": "#8e7f6a",
    "--fn-9a8b74": "#9a8b74",
    "--fn-9d7a46": "#9d7a46",
    "--fn-a18b6a": "#a18b6a",
    "--fn-a28d6c": "#a28d6c",
    "--fn-a58f6d": "#a58f6d",
    "--fn-a74437": "#a74437",
    "--fn-action-ink": "#745b3a",
    "--fn-ad9879": "#ad9879",
    "--fn-b75848": "#b75848",
    "--fn-b88c4f21": "rgba(184, 140, 79, 0.13)",
    "--fn-bevel-bottom": "#edddb9",
    "--fn-body-ink": "#3f2e1d",
    "--fn-border-8a7448": "#8a7448",
    "--fn-border-b99761": "#b99761",
    "--fn-border-c3a16b": "#c3a16b",
    "--fn-border-c9ad78": "#c9ad78",
    "--fn-border-d8c294": "#d8c294",
    "--fn-border-d8c29a": "#d8c29a",
    "--fn-border-d99a8b": "#d99a8b",
    "--fn-border-d9bf86": "#d9bf86",
    "--fn-border-soft-2": "#d8c49a",
    "--fn-border-soft-d3c5aa": "#d3c5aa",
    "--fn-border-soft-d6c5a1": "#d6c5a1",
    "--fn-btn-bottom": "#4d9b35",
    "--fn-btn-face": "#f4e2b7",
    "--fn-btn-hover": "#7bd257",
    "--fn-btn-ink": "#17310f",
    "--fn-btn-ink-172f10": "#172f10",
    "--fn-btn-top": "#b9f397",
    "--fn-btn-top-a8eb87": "#a8eb87",
    "--fn-btn-top-b2ef91": "#b2ef91",
    "--fn-btn-top-soft": "#fff6d7",
    "--fn-c8a975": "#c8a975",
    "--fn-card": "#fffdf7",
    "--fn-card-alt": "#fffef9",
    "--fn-card-alt-f0e9da": "#f0e9da",
    "--fn-card-alt-fff6e5": "#fff6e5",
    "--fn-card-alt-fffdf4": "#fffdf4",
    "--fn-card-alt-fffef7": "#fffef7",
    "--fn-card-alt-ffffff": "#ffffff",
    "--fn-card-fbecc9": "#fbecc9",
    "--fn-card-ffefc9": "#ffefc9",
    "--fn-card-fff0ea": "#fff0ea",
    "--fn-card-fff2ce": "#fff2ce",
    "--fn-card-fff4d6": "#fff4d6",
    "--fn-card-fff4dc": "#fff4dc",
    "--fn-card-fff7e3": "#fff7e3",
    "--fn-card-ffffff14": "rgba(255, 255, 255, 0.08)",
    "--fn-card-ffffffa6": "rgba(255, 255, 255, 0.65)",
    "--fn-card-ffffffcc": "rgba(255, 255, 255, 0.8)",
    "--fn-card-out": "#f1e7d0",
    "--fn-card-out-e4d5b5": "#e4d5b5",
    "--fn-card-out-faf3e2": "#faf3e2",
    "--fn-cde6b4": "#cde6b4",
    "--fn-cell": "#fffbf1",
    "--fn-cell-hover-inset": "#e8f3d5",
    "--fn-cell-hover-shadow": "#b8d79f",
    "--fn-clock-ink": "#17310f",
    "--fn-cloud": "rgba(255, 255, 255, 0.78)",
    "--fn-d8a79a": "#d8a79a",
    "--fn-d8f5c0": "#d8f5c0",
    "--fn-d9a32c": "#d9a32c",
    "--fn-danger-hover": "#ffc9bc",
    "--fn-danger-ink": "#8c2e24",
    "--fn-dash": "#d2b886",
    "--fn-dash-d8b39f": "#d8b39f",
    "--fn-dash-e0cca4": "#e0cca4",
    "--fn-dash-e2cfa8": "#e2cfa8",
    "--fn-dcaa36": "#dcaa36",
    "--fn-dialog-shadow": "rgba(20, 38, 19, 0.32)",
    "--fn-dim": "rgba(58, 41, 27, 0.18)",
    "--fn-dim-3a291b26": "rgba(58, 41, 27, 0.15)",
    "--fn-dim-573e222e": "rgba(87, 62, 34, 0.18)",
    "--fn-drop-fill": "#f1ffe6",
    "--fn-drop-ring": "#b7eb95",
    "--fn-e0704f": "#e0704f",
    "--fn-eaf8dc": "#eaf8dc",
    "--fn-empty-border": "#d4bd8d",
    "--fn-empty-wash": "rgba(255, 251, 241, 0.45)",
    "--fn-f6b39b": "#f6b39b",
    "--fn-faffec": "#faffec",
    "--fn-ffdf7c": "#ffdf7c",
    "--fn-fff0ec": "#fff0ec",
    "--fn-fff2a6": "#fff2a6",
    "--fn-fffaeb9e": "rgba(255, 250, 235, 0.62)",
    "--fn-fffbf1eb": "rgba(255, 251, 241, 0.92)",
    "--fn-ffffff1f": "rgba(255, 255, 255, 0.12)",
    "--fn-ffffff40": "rgba(255, 255, 255, 0.25)",
    "--fn-ffffff47": "rgba(255, 255, 255, 0.28)",
    "--fn-ffffff6b": "rgba(255, 255, 255, 0.42)",
    "--fn-ffffff80": "rgba(255, 255, 255, 0.5)",
    "--fn-ffffff8c": "rgba(255, 255, 255, 0.55)",
    "--fn-field-border": "#b99d6b",
    "--fn-field-label-ink": "#4f3b23",
    "--fn-focus-inset": "#e7f6d9",
    "--fn-focus-ring": "#2f7fff",
    "--fn-focus-ring-green": "#c7f0a9",
    "--fn-gold-ink": "#6b4a15",
    "--fn-gold-ink-5f4517": "#5f4517",
    "--fn-gold-ink-6d4c14": "#6d4c14",
    "--fn-gold-ink-8e5e18": "#8e5e18",
    "--fn-green-ink": "#315922",
    "--fn-header-ink-1c3d12": "#1c3d12",
    "--fn-holiday-ink": "#6b1f18",
    "--fn-holiday-red": "#9c3329",
    "--fn-holiday-star": "#a73228",
    "--fn-inset": "#f0e4c7",
    "--fn-inset-eee2c8": "#eee2c8",
    "--fn-link-green": "#2f5c21",
    "--fn-mini-ink": "#4a361f",
    "--fn-month-green": "#224817",
    "--fn-moon": "#ffe26a",
    "--fn-muted-ink": "#6f5a3b",
    "--fn-night-edge": "#c3a16b",
    "--fn-night-sky": "#bcecff",
    "--fn-note-faint": "#947f5e",
    "--fn-outside-ink": "#75603f",
    "--fn-panel": "#fbf0d5",
    "--fn-panel-2": "#f4e6c5",
    "--fn-panel-2-1f2a1b": "#1f2a1b",
    "--fn-panel-2-e7d1a3": "#e7d1a3",
    "--fn-panel-2-f1e3c6": "#f1e3c6",
    "--fn-panel-2-f7e6ba": "#f7e6ba",
    "--fn-panel-2-f7ecd2": "#f7ecd2",
    "--fn-panel-dots": "rgba(139, 101, 55, 0.09)",
    "--fn-panel-f5e6c1": "#f5e6c1",
    "--fn-panel-gloss": "rgba(255, 255, 255, 0.38)",
    "--fn-pill": "#edfadd",
    "--fn-pill-danger": "#ffd9cf",
    "--fn-pill-done": "#eee8db",
    "--fn-pill-done-ink": "#756752",
    "--fn-pill-done-ink-8d816c": "#8d816c",
    "--fn-pill-done-ink-b1a58f": "#b1a58f",
    "--fn-pill-done-ink-c2b79f": "#c2b79f",
    "--fn-pill-e7f7d9": "#e7f7d9",
    "--fn-pill-edge": "#6dbd4e",
    "--fn-pill-ink": "#355c28",
    "--fn-pill-srs": "#eaf2ff",
    "--fn-pill-srs-e8f2ff": "#e8f2ff",
    "--fn-pill-srs-f4f9ff": "#f4f9ff",
    "--fn-pill-srs-ink": "#355c85",
    "--fn-pill-srs-ink-245d96": "#245d96",
    "--fn-pill-srs-ink-33557a": "#33557a",
    "--fn-pill-srs-ink-3f6590": "#3f6590",
    "--fn-pill-srs-ink-a9c6e8": "#a9c6e8",
    "--fn-scrim": "rgba(30, 46, 28, 0.58)",
    "--fn-scroll-thumb": "#b79a63",
    "--fn-selected-bevel": "#ead7a7",
    "--fn-selected-ring": "#ffe8a1",
    "--fn-series-blue": "#5b8fc9",
    "--fn-shadow-hard-logo": "rgba(58, 41, 27, 0.85)",
    "--fn-star": "#fff6cf",
    "--fn-star-alt": "#d9e6ff",
    "--fn-strong-ink": "#3a2918",
    "--fn-task-dot": "#e59b32",
    "--fn-task-dot-done": "#5eb53d",
    "--fn-tick-ink": "#1f4614",
    "--fn-tile-border": "#ddc89d",
    "--fn-today-bevel": "#d5edba",
    "--fn-today-ring": "#c5f3a5",
    "--fn-track": "#e5d2a9",
    "--fn-track-border": "#8c734b",
    "--fn-track-stripe-dark": "#62b744",
    "--fn-track-stripe-light": "#6fc54e",
    "--fn-weekday-green": "#2f5c21",
    "--fn-weekday-ink": "#6b5432",
    "--fn-weekend-ink": "#884c39",
    "--fn-year-edge": "rgba(23, 49, 15, 0.35)",
    "--gold": "#ffd45f",
    "--gold-deep": "#c18b26",
    "--green": "#6ec44c",
    "--green-dark": "#397326",
    "--green-light": "#ccf6a9",
    "--green-pale": "#edfbdd",
    "--ink": "#342416",
    "--ink-faint": "#7b6442",
    "--ink-soft": "#70573b",
    "--land-dirt": "#815330",
    "--land-dirt-dark": "#734928",
    "--land-dirt-light": "#8b5c33",
    "--land-grass": "#6ac74f",
    "--land-grass-dark": "#5eb642",
    "--land-grass-edge": "#4c9638",
    "--land-grass-light": "#7bd35c",
    "--land-grass-top": "#a2e880",
    "--line": "#3a291b",
    "--night-veil": "#a3947c",
    "--paper": "#fff8e7",
    "--paper-deep": "#f2e3bf",
    "--paper-shadow": "#dfc99a",
    "--pink": "#ffb5c8",
    "--red": "#bb4b3d",
    "--sky": "#8bd8ff",
    "--sky-bottom": "#e9ffd6",
    "--sky-glow": "rgba(255, 255, 255, 0.9)",
    "--sky-mid": "#bcecff",
    "--sky-top": "#82d4fb",
    "--sun-body": "#ffe26a",
    "--sun-glow": "rgba(255, 238, 124, 0.35)",
    "--sun-halo": "rgba(255, 242, 158, 0.3)",
    "--sun-inner": "#f3c842"
  };
  /* @generated whitelist end */

  const FORMAT = 1;
  const MAX_BYTES = 16 * 1024;
  // Сколько своих тем хранит приложение. Больше — не ошибка, а предел: паки
  // весят до 16 КБ и уезжают в синхронизацию, поэтому дальше файл держит автор.
  const MAX_SAVES = 6;
  const ID_PATTERN = /^[a-z0-9-]{1,32}$/;
  const NAME_MAX = 40;
  const AUTHOR_MAX = 40;
  const VERSION_MAX = 20;
  // Языки подписей пака. Незнакомый код игнорируем, как незнакомый декор:
  // пак, собранный для будущей локали, на старом приложении остаётся рабочим.
  const LOCALES = ["ru", "en"];
  // Официальные паки регистрирует themes/builtin.js (генерируется из
  // themes/packs/*.json). Реестр живёт в памяти: тема не ходит в сеть.
  const registered = [];
  // Встроенные наборы декора (рисунок: луна, дымка, светлячки, мшистая кромка).
  // Тема называет набор по id, само изображение живёт в приложении (decor.css) —
  // так рисунок остаётся графикой проекта, а сообществу доступны палитры.
  const DECOR_SETS = ["forest"];
  // В палитру не должно попасть ничего, кроме цвета: ни URL, ни функций, ни
  // управляющих символов, ни выхода за скобку.
  const COLOR_PATTERN = /^#[0-9a-f]{3}$|^#[0-9a-f]{6}$|^#[0-9a-f]{8}$|^rgba?\(\s*[0-9.,\s%]+\)$/i;
  const DEFAULT_ID = "default";

  // Пары «текст на фоне», по которым проверяем чужой пак без рендера. Список
  // намеренно короткий и ролевой: он ловит нечитаемую палитру (светлое на
  // светлом), а полный разбор всех элементов делает theme-audit.js в Chrome.
  // Порог у каждой пары свой: 4.5:1 для обычного текста, 3:1 для крупного
  // (WCAG: ≥24px или ≥18.66px полужирным — заголовки периода и шапки, номера дней).
  // Крупные пары — только день: ночью эти элементы красятся отдельными токенами
  // из литералов styles.css, их в BUILTIN нет, и проверка давала бы ложный провал
  // маленькому паку. Ночной крупный текст ловит полный theme-audit.js в Chrome.
  // role — устойчивый английский id пары: он уходит в отчёт для ИИ и в тост,
  // поэтому не зависит от языка интерфейса (what остаётся для CLI и тестов).
  const CONTRAST_PAIRS = [
    { fg: "--fn-body-ink", bg: "--fn-card", role: "card-text", what: "текст карточки" },
    { fg: "--fn-body-ink", bg: "--paper", role: "paper-text", what: "текст на бумаге" },
    { fg: "--ink", bg: "--paper", role: "main-text", what: "основной текст" },
    { fg: "--fn-muted-ink", bg: "--fn-card", role: "muted-text", what: "второстепенный текст" },
    { fg: "--fn-btn-ink", bg: "--fn-btn-top", role: "button-text", what: "текст кнопок" },
    { fg: "--fn-322213", bg: "--fn-panel", role: "period-title", what: "крупный заголовок периода", min: 3, dayOnly: true },
    { fg: "--fn-2f2013", bg: "--paper", role: "header-title", what: "крупный заголовок шапки", min: 3, dayOnly: true },
    { fg: "--fn-4b371f", bg: "--fn-cell", role: "day-number", what: "крупный номер дня", min: 3, dayOnly: true }
  ];
  const CONTRAST_MIN = 4.5;
  const CONTRAST_MIN_LARGE = 3;

  const WHITELIST_SET = new Set(WHITELIST);

  function isColor(value) {
    return typeof value === "string" && COLOR_PATTERN.test(value.trim());
  }

  function byteLength(text) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(text).length;
    if (typeof Buffer !== "undefined") return Buffer.byteLength(text, "utf8");
    return unescape(encodeURIComponent(text)).length;
  }

  // Разбор одной ветки (day/night). Неизвестные и невалидные пары не роняют пак:
  // они отсеиваются с записью в errors — это и есть «незнакомый токен игнорируем,
  // значение цвета проверяем».
  function sanitizePalette(raw, errors, where) {
    const out = {};
    if (raw === undefined || raw === null) return out;
    if (typeof raw !== "object" || Array.isArray(raw)) {
      errors.push(`${where}: должен быть объектом «токен: цвет»`);
      return out;
    }
    Object.keys(raw).forEach((name) => {
      if (!name.startsWith("--")) { errors.push(`${where}.${name}: имя токена должно начинаться с --`); return; }
      if (!WHITELIST_SET.has(name)) { errors.push(`${where}.${name}: токена нет в белом списке`); return; }
      if (!isColor(raw[name])) { errors.push(`${where}.${name}: значение «${raw[name]}» не цвет`); return; }
      out[name] = String(raw[name]).trim();
    });
    return out;
  }

  // Проверка пака из уже разобранного объекта. Возвращает {ok, errors, pack}.
  function validate(raw) {
    const errors = [];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { ok: false, errors: ["пак должен быть объектом JSON"], pack: null };
    }
    const format = Number(raw.format);
    if (format && format > FORMAT) {
      return { ok: false, errors: [`формат ${format} новее, чем умеет приложение (${FORMAT})`], pack: null };
    }
    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    if (!ID_PATTERN.test(id)) errors.push("id: нужен /^[a-z0-9-]{1,32}$/");
    if (id === DEFAULT_ID) errors.push("id: «default» зарезервирован за встроенной темой");
    const name = typeof raw.name === "string" ? raw.name.trim().slice(0, NAME_MAX) : "";
    const version = typeof raw.version === "string" ? raw.version.trim().slice(0, VERSION_MAX) : "";
    const names = {};
    if (raw.names && typeof raw.names === "object" && !Array.isArray(raw.names)) {
      LOCALES.forEach((code) => {
        const value = typeof raw.names[code] === "string" ? raw.names[code].trim().slice(0, NAME_MAX) : "";
        if (value) names[code] = value;
      });
    }
    if (!name && !Object.keys(names).length) errors.push("name: пустое имя");
    const author = typeof raw.author === "string" ? raw.author.trim().slice(0, AUTHOR_MAX) : "";
    const day = sanitizePalette(raw.day, errors, "day");
    const night = sanitizePalette(raw.night, errors, "night");
    if (!Object.keys(day).length && !Object.keys(night).length) errors.push("палитра пуста: нет ни одного цвета");
    // Набор декора — необязательное поле; незнакомый набор игнорируем (совместимость
    // вперёд: тема с новым рисунком на старом приложении просто останется палитрой).
    const decor = typeof raw.decor === "string" && DECOR_SETS.includes(raw.decor) ? raw.decor : null;
    const json = JSON.stringify(raw);
    if (byteLength(json) > MAX_BYTES) errors.push(`размер ${byteLength(json)} Б больше ${MAX_BYTES} Б`);
    if (errors.length) return { ok: false, errors, pack: null };
    const pack = { format: FORMAT, id, name: name || names.ru || names.en, names, author, version: version || undefined, decor, day, night, veil: raw.veil === false ? false : undefined };
    return { ok: true, errors: [], pack };
  }

  function fromJson(text) {
    let raw;
    try {
      raw = JSON.parse(text);
    } catch (error) {
      return { ok: false, errors: ["это не JSON: " + error.message], pack: null };
    }
    return validate(raw);
  }

  // Что применить для фазы: ночная ветка, если есть, иначе дневная.
  function paletteFor(pack, night) {
    if (!pack) return {};
    const source = night ? pack.night : pack.day;
    return source && Object.keys(source).length ? source : (pack.day || {});
  }

  // Разбор цвета темы для контраста. Поддерживаем ровно то, что пропускает
  // COLOR_PATTERN: #rgb/#rgba/#rrggbb/#rrggbbaa и rgb()/rgba().
  function parseColor(value) {
    if (typeof value !== "string") return null;
    const text = value.trim();
    let match = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text);
    if (match) {
      let hex = match[1];
      if (hex.length === 3 || hex.length === 4) {
        hex = hex.split("").map((char) => char + char).join("");
      }
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
      };
    }
    match = /^rgba?\(([^)]+)\)$/i.exec(text);
    if (!match) return null;
    const parts = match[1].split(/[,\s/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const r = Number(parts[0]);
    const g = Number(parts[1]);
    const b = Number(parts[2]);
    const a = parts[3] === undefined ? 1 : Number(parts[3].replace("%", "")) / (parts[3].endsWith("%") ? 100 : 1);
    if (![r, g, b, a].every(Number.isFinite)) return null;
    return { r, g, b, a: Math.max(0, Math.min(1, a)) };
  }

  function over(top, bottom) {
    return {
      r: top.r * top.a + bottom.r * (1 - top.a),
      g: top.g * top.a + bottom.g * (1 - top.a),
      b: top.b * top.a + bottom.b * (1 - top.a),
      a: 1
    };
  }

  function luminance(color) {
    const channel = (value) => {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
  }

  function contrastRatio(first, second) {
    const one = luminance(first);
    const two = luminance(second);
    const high = Math.max(one, two);
    const low = Math.min(one, two);
    return (high + 0.05) / (low + 0.05);
  }

  // Проверка пака без рендера: эффективная палитра (встроенные + пак) по
  // ключевым парам ролей. Не заменяет theme-audit.js, но отсеивает пак,
  // который заведомо нечитаем — до сохранения в настройки.
  function audit(pack) {
    if (!pack) return [];
    const phases = [["day", false]];
    if (pack.night && Object.keys(pack.night).length) phases.push(["night", true]);
    const failures = [];
    phases.forEach(([phase, night]) => {
      const palette = Object.assign({}, BUILTIN, paletteFor(pack, night));
      CONTRAST_PAIRS.forEach((pair) => {
        if (pair.dayOnly && night) return;
        const fg = parseColor(palette[pair.fg]);
        let bg = parseColor(palette[pair.bg]);
        if (!fg || !bg) return;
        if (bg.a < 1) bg = over(bg, { r: 255, g: 255, b: 255, a: 1 });
        const solid = fg.a < 1 ? over(fg, bg) : fg;
        const ratio = contrastRatio(solid, bg);
        const need = pair.min || CONTRAST_MIN;
        if (ratio < need) {
          failures.push({
            phase,
            fg: pair.fg,
            bg: pair.bg,
            role: pair.role,
            what: pair.what,
            ratio: Math.round(ratio * 100) / 100,
            need
          });
        }
      });
    });
    return failures;
  }

  // Применение к документу: свойства ставятся на <html> через CSSOM — это не
  // подпадает под style-src 'self'. Незаданные свойства возвращаются к
  // встроенным значениям (снимаем инлайновое переопределение).
  function apply(doc, pack, options) {
    if (!doc || !doc.documentElement) return false;
    const el = doc.documentElement;
    const night = Boolean(options && options.night);
    const wanted = pack && pack.id && pack.id !== DEFAULT_ID ? paletteFor(pack, night) : {};
    const wantedNames = new Set(Object.keys(wanted));
    Object.keys(BUILTIN).forEach((name) => {
      if (wantedNames.has(name)) el.style.setProperty(name, wanted[name]);
      else el.style.removeProperty(name);
    });
    if (pack && pack.id && pack.id !== DEFAULT_ID) el.dataset.theme = pack.id;
    else delete el.dataset.theme;
    // Скин со сменной подложкой сам решает, нужен ли множительный слой ночи.
    if (pack && pack.veil === false) el.dataset.veil = "off";
    else delete el.dataset.veil;
    // Набор декора: рисунок живёт в приложении (decor.css), тема только называет id.
    if (pack && pack.decor && DECOR_SETS.includes(pack.decor)) el.dataset.decorSet = pack.decor;
    else delete el.dataset.decorSet;
    return true;
  }

  // Встроенные значения по имени (для UI и тестов).
  function builtin(name) {
    return BUILTIN[name];
  }

  // Относительная яркость цвета по WCAG: нужна конструктору, чтобы решать,
  // куда двигать светлоту, и тестам — чтобы проверять ночь без DOM.
  function luminanceOf(value) {
    const color = typeof value === "string" ? parseColor(value) : value;
    if (!color) return 0;
    return luminance(color.a < 1 ? over(color, { r: 255, g: 255, b: 255, a: 1 }) : color);
  }

  // Регистрация официальных паков. Валидируем тем же правилом, что и импорт:
  // сломанный пак в themes/packs/ не попадает в список, а не ломает старт.
  // Повторная регистрация заменяет пак с тем же id (порядок — порядок файлов).
  function register(list) {
    if (!Array.isArray(list)) return [];
    const accepted = [];
    list.forEach((raw) => {
      const result = validate(raw);
      if (!result.ok) return;
      const at = registered.findIndex((item) => item.id === result.pack.id);
      if (at >= 0) registered[at] = result.pack;
      else registered.push(result.pack);
      accepted.push(result.pack);
    });
    return accepted;
  }

  function packs() {
    return registered.slice();
  }

  // Сохранённые свои темы: тот же валидатор, дедупликация по id (поздняя
  // запись побеждает — так импорт того же пака обновляет его, а не двоит),
  // отсечение по пределу. Битые записи молча выпадают: список настроек не
  // должен ломать старт из-за одной испорченной темы.
  function normalizeSaves(list) {
    if (!Array.isArray(list)) return [];
    const byId = new Map();
    list.forEach((raw) => {
      const result = validate(raw);
      if (!result.ok) return;
      if (byId.has(result.pack.id)) byId.delete(result.pack.id);
      byId.set(result.pack.id, result.pack);
    });
    return [...byId.values()].slice(-MAX_SAVES);
  }

  // Подпись пака на языке интерфейса. Порядок: точный язык → ru → name,
  // чтобы пак без names и старые сохранённые темы показывались как раньше.
  function title(pack, lang) {
    if (!pack) return "";
    const names = pack.names || {};
    return names[lang] || names.ru || names.en || pack.name || "";
  }

  // ---- конструктор темы: роли → палитра -----------------------------------
  //
  // Человеку не нужны 218 внутренних токенов. Он выбирает десяток ролей, а
  // раскрытие переносит каждую встроенную краску относительно ближайшей роли:
  // оттенок сдвигается на разницу ролей, насыщенность масштабируется, светлота
  // переносится сдвигом. При ролях по умолчанию сдвиг нулевой, поэтому
  // «нетронутая» тема в точности повторяет встроенную палитру.
  //
  // Ночь не описывается отдельно: тема без ветки night получает встроенный
  // ночной слой (--night-veil) поверх своей палитры — так же, как живёт
  // встроенная тема. Настоящую тёмную ночь автор может задать позже вручную.
  const SEED_ROLES = [
    { id: "paper", token: "--paper" },
    { id: "card", token: "--fn-card" },
    { id: "panel", token: "--fn-panel" },
    { id: "ink", token: "--ink" },
    { id: "line", token: "--line" },
    { id: "green", token: "--green" },
    { id: "gold", token: "--gold" },
    { id: "sky", token: "--sky-top" },
    { id: "red", token: "--red" },
    { id: "blue", token: "--blue" }
  ];

  // Токены, которым роль назначается не по близости цвета, а по смыслу: цвет
  // кнопки, плашки, праздника и фокуса должны следовать своей роли даже там,
  // где встроенная краска близка к соседней.
  const SEED_ANCHORS = {
    "--fn-btn-top": "green",
    "--fn-btn-bottom": "green",
    "--fn-btn-hover": "green",
    "--fn-btn-top-soft": "green",
    "--fn-btn-face": "green",
    "--fn-focus-ring": "blue",
    "--fn-focus-ring-green": "green",
    "--fn-link-green": "green",
    "--fn-month-green": "green",
    "--fn-weekday-green": "green",
    "--fn-pill-srs": "blue",
    "--fn-pill-srs-ink": "blue",
    "--fn-series-blue": "blue",
    "--fn-task-dot": "gold",
    "--fn-task-dot-done": "green",
    "--fn-holiday-ink": "red",
    "--fn-holiday-red": "red",
    "--fn-weekend-ink": "red",
    "--fn-danger-ink": "red",
    "--fn-danger-hover": "red",
    "--fn-pill-danger": "red",
    "--sky-mid": "sky",
    "--sky-bottom": "sky",
    "--sky-glow": "sky",
    "--fn-night-sky": "sky",
    "--fn-btn-ink": "ink",
    "--fn-clock-ink": "ink",
    "--fn-tick-ink": "ink",
    "--fn-header-ink-1c3d12": "ink",
    "--fn-btn-ink-172f10": "ink",
    "--fn-green-ink": "green",
    "--fn-gold-ink": "gold",
    "--fn-holiday-star": "gold",
    // Ландшафт: трава обязана следовать зелёной роли, а не ближайшему по
    // цвету «gold» (полосы #6ac74f/#7bd35c по тону ближе к золоту), и не
    // «paper» (низкосветлотный #4c9638 ушёл бы в чернила). Земля — к роли
    // бумаги: на холодной палитре грунт обязан стать холодной же низкой
    // светлотой бумаги, а не красным/золотым (nearestRole тянет #8b5c33
    // именно к red, и пейзаж на любой другой палитре остаётся коричневым).
    "--land-grass": "green",
    "--land-grass-light": "green",
    "--land-grass-dark": "green",
    "--land-grass-top": "green",
    "--land-grass-edge": "green",
    "--land-dirt": "paper",
    "--land-dirt-dark": "paper",
    "--land-dirt-light": "paper"
  };

  function clamp01(value) {
    return value < 0 ? 0 : value > 1 ? 1 : value;
  }

  function toHsl(color) {
    const r = color.r / 255;
    const g = color.g / 255;
    const b = color.b / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    let h = 0;
    let s = 0;
    if (d > 1e-6) {
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    return { h, s, l, a: color.a };
  }

  function fromHsl(hsl) {
    const h = ((hsl.h % 1) + 1) % 1;
    const s = clamp01(hsl.s);
    const l = clamp01(hsl.l);
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const channel = (t) => {
      t = ((t % 1) + 1) % 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 0.5) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return {
      r: Math.round(channel(h + 1 / 3) * 255),
      g: Math.round(channel(h) * 255),
      b: Math.round(channel(h - 1 / 3) * 255),
      a: hsl.a
    };
  }

  function hueDelta(from, to) {
    let delta = to - from;
    if (delta > 0.5) delta -= 1;
    if (delta < -0.5) delta += 1;
    return delta;
  }

  // Перенос одной краски из «роли по умолчанию» в «роль пользователя».
  // directHue — для токенов, привязанных к роли по смыслу: их оттенок берётся
  // у роли целиком, иначе зелёный текст кнопки сдвигался бы на 240° вместе с
  // коричневой ролью чернил.
  // flatLight — для пейзажа (--land-*): тёмная земля идёт за светлой бумагой.
  // Перенос «по остатку до края» умножает дельту на (1−c.l)/(1−f.l) ≈ 13,
  // и бумага светлее на 2,5% поднимала бы грунт до светлоты 0,70 — земля
  // светилась бы поверх травы. Перенос дельтой оставляет пейзаж при его
  // светлоте, уезжает только тон.
  function shiftColor(color, from, to, directHue, flatLight) {
    // Роль не двигалась — краска не меняется. Это гарантирует, что тема с
    // ролями по умолчанию в точности повторяет встроенную палитру.
    if (sameColor(from, to)) return color;
    const c = toHsl(color);
    const f = toHsl(from);
    const t = toHsl(to);
    let hue = c.h;
    if (directHue) hue = t.h;
    else if (f.s > 0.05 || t.s > 0.05) hue = c.h + hueDelta(f.h, t.h);
    let sat = c.s;
    if (f.s > 0.05) sat = clamp01(c.s * (t.s / f.s));
    else if (t.s > 0.05) sat = clamp01(c.s + t.s - f.s);
    // Светлота переносится по остатку до края: почти белое небо не становится
    // чисто белым, а тёмный текст не проваливается в чёрный.
    const delta = t.l - f.l;
    const light = flatLight
      ? c.l + delta
      : delta > 0
        ? c.l + delta * (1 - c.l) / Math.max(1e-6, 1 - f.l)
        : c.l + delta * c.l / Math.max(1e-6, f.l);
    return fromHsl({ h: hue, s: sat, l: clamp01(light), a: c.a });
  }

  function formatColor(color) {
    if (color.a < 0.999) {
      return `rgba(${color.r}, ${color.g}, ${color.b}, ${Math.round(color.a * 1000) / 1000})`;
    }
    const hex = [color.r, color.g, color.b].map((value) => value.toString(16).padStart(2, "0")).join("");
    return "#" + hex;
  }

  function sameColor(first, second) {
    return Math.abs(first.r - second.r) < 1 &&
      Math.abs(first.g - second.g) < 1 &&
      Math.abs(first.b - second.b) < 1 &&
      Math.abs(first.a - second.a) < 0.005;
  }

  function roleDistance(a, b) {
    let dh = Math.abs(a.h - b.h);
    if (dh > 0.5) dh = 1 - dh;
    // Почти серые краски различаем светлотой, а не оттенком: у бумаги и
    // карточки оттенок одинаковый, а роли разные.
    if (a.s < 0.12 && b.s < 0.12) return Math.abs(a.l - b.l) + dh * 0.15;
    return dh + Math.abs(a.l - b.l) * 1.6 + Math.abs(a.s - b.s) * 0.5;
  }

  function nearestRole(color) {
    const source = toHsl(color);
    const paper = toHsl(parseColor(BUILTIN["--paper"]));
    const ink = toHsl(parseColor(BUILTIN["--ink"]));
    const chroma = (Math.max(color.r, color.g, color.b) - Math.min(color.r, color.g, color.b)) / 255;
    const hueGap = (hsl) => {
      let gap = Math.abs(source.h - hsl.h);
      return gap > 0.5 ? 1 - gap : gap;
    };
    const nearestOf = (roles) => {
      let best = roles[0];
      let bestDistance = Infinity;
      roles.forEach((id) => {
        const role = SEED_ROLES.find((item) => item.id === id);
        const builtin = parseColor(BUILTIN[role.token]);
        if (!builtin) return;
        const distance = roleDistance(source, toHsl(builtin));
        if (distance < bestDistance) {
          bestDistance = distance;
          best = id;
        }
      });
      return best;
    };
    const byHue = () => {
      let best = "gold";
      let bestDistance = Infinity;
      ["green", "gold", "blue", "red"].forEach((id) => {
        const role = SEED_ROLES.find((item) => item.id === id);
        const target = toHsl(parseColor(BUILTIN[role.token])).h;
        let distance = Math.abs(source.h - target);
        if (distance > 0.5) distance = 1 - distance;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = id;
        }
      });
      return best;
    };
    // Тёплый кремовый оттенок средней светлоты — это тень бумаги, а не золото,
    // хотя по HSL он ближе к золоту: иначе на холодной палитре остаются
    // коричневые пунктиры, рамки прогресса и подложка тени.
    if (chroma < 0.5 && source.l > 0.35 && source.l < 0.9 && hueGap(paper) < 20 / 360) return "paper";
    // Бледные и глубокие оттенки акцентов узнаются по цвету, а не по светлоте:
    // розовато-зелёная плашка «сделано» должна остаться зелёной, а не серой.
    if (source.l >= 0.85 && chroma >= 0.06 && hueGap(paper) > 25 / 360) return byHue();
    if (source.l <= 0.32 && (chroma >= 0.4 || hueGap(ink) > 25 / 360)) return byHue();
    if (source.l >= 0.85) return nearestOf(["paper", "card", "panel"]);
    if (source.l <= 0.32) return nearestOf(["ink", "line"]);
    return nearestOf(SEED_ROLES.map((role) => role.id));
  }

  // Роли по умолчанию: встроенные краски, с которых начинается конструктор.
  function defaultSeeds() {
    const seeds = {};
    SEED_ROLES.forEach((role) => { seeds[role.id] = BUILTIN[role.token]; });
    return seeds;
  }

  // Дополнить недостающие роли встроенными: тема, собранная старым конструктором
  // или импортированная частичной палитрой, не должна ронять редактор.
  function roleSeeds(seeds) {
    const out = {};
    SEED_ROLES.forEach((role) => {
      out[role.id] = seeds && isColor(seeds[role.id]) ? seeds[role.id] : BUILTIN[role.token];
    });
    // У почти белых красок оттенок случайный (пикер легко отдаёт #fffbff с
    // магентой). Бумагу, карточку и панель подтягиваем к оттенку бумаги, иначе
    // вся светлая часть интерфейса уезжает в розовый.
    const paper = parseColor(out.paper);
    if (paper) {
      const paperHue = toHsl(paper).h;
      ["paper", "card", "panel"].forEach((id) => {
        const color = parseColor(out[id]);
        if (!color) return;
        const hsl = toHsl(color);
        const chroma = (Math.max(color.r, color.g, color.b) - Math.min(color.r, color.g, color.b)) / 255;
        if (chroma < 0.02) out[id] = formatColor(fromHsl({ h: paperHue, s: hsl.s, l: hsl.l, a: 1 }));
      });
    }
    return out;
  }

  // Раскрытие ролей в полный дневной белый список.
  function derivePalette(seeds) {
    const values = roleSeeds(seeds);
    const pairs = {};
    SEED_ROLES.forEach((role) => {
      pairs[role.id] = { from: parseColor(BUILTIN[role.token]), to: parseColor(values[role.id]) };
    });
    const day = {};
    // Роли всегда попадают в пак: иначе правка, совпавшая со встроенной
    // краской, тихо терялась бы при сохранении.
    SEED_ROLES.forEach((role) => { day[role.token] = values[role.id]; });
    WHITELIST.forEach((name) => {
      if (day[name]) return;
      const source = BUILTIN[name];
      const color = parseColor(source);
      if (!color) return;
      const pair = pairs[SEED_ANCHORS[name] || nearestRole(color)];
      if (!pair) return;
      // Пейзаж (--land-*) светлоту переносит дельтой, остальное — по остатку.
      const moved = shiftColor(color, pair.from, pair.to, Boolean(SEED_ANCHORS[name]), name.startsWith("--land-"));
      if (!sameColor(moved, color)) day[name] = formatColor(moved);
    });
    return day;
  }

  // Пак из ролей: ровно то, что кладётся в сохранения и отдаётся файлом.
  // Ночь выводится из дня зеркалом светлоты: фон и текст меняются местами,
  // оттенки и насыщенность остаются. Тема не приносит картинок, поэтому
  // вечер — это та же палитра, вывернутая наизнанку, а не «день с фильтром».
  function derivePack(meta) {
    const info = meta || {};
    const day = derivePalette(info.seeds);
    const pack = {
      format: FORMAT,
      id: info.id,
      name: info.name,
      names: info.names,
      author: info.author,
      version: info.version,
      day
    };
    if (info.night === false) return pack;
    pack.night = repairNight(nightPalette(day), day);
    pack.veil = false;
    return pack;
  }

  // Ночь — производная от дня, поэтому добиваем её пары прямо по значениям:
  // зелёная кнопка, вывернутая зеркалом, теряет контраст, а двигать роли нельзя
  // — они уже задают день.
  function repairNight(night, day) {
    const skip = new Set(WHITELIST.filter((name) => !parseColor(night[name])));
    let guard = 0;
    let failures = audit({ id: "night-check", day, night }).filter((item) => item.phase === "night");
    while (failures.length && guard < 200) {
      guard += 1;
      const pair = failures[0];
      if (skip.has(pair.fg)) break;
      const fg = parseColor(night[pair.fg]);
      const bg = parseColor(night[pair.bg]);
      if (!fg || !bg) break;
      const hsl = toHsl(fg);
      hsl.l = clamp01(hsl.l + (luminance(bg) > luminance(fg) ? -0.01 : 0.01));
      night[pair.fg] = formatColor(fromHsl(hsl));
      failures = audit({ id: "night-check", day, night }).filter((item) => item.phase === "night");
    }
    return night;
  }

  // Зеркало светлоты с сжатием диапазона: подложки уходят в тёмное, текст — в
  // светлое, тёмные заливки чуть сдержаннее по насыщенности, чтобы ночь не
  // светилась кислотой.
  function nightPalette(day) {
    const out = {};
    WHITELIST.forEach((name) => {
      const source = (day && day[name]) || BUILTIN[name];
      const color = parseColor(source);
      if (!color) return;
      // Пейзаж не выворачиваем: сумерки и ночь уже красят его CSS-фильтром
      // (.terrain/.float-island при data-daytime), а зеркало светлоты
      // поднимало бы грунт выше травы — земля начинала светиться.
      if (name.startsWith("--land-")) {
        out[name] = source;
        return;
      }
      const hsl = toHsl(color);
      const light = clamp01(0.5 - (hsl.l - 0.5) * 0.85);
      const sat = light < 0.25 ? Math.min(hsl.s, 0.35) : hsl.s;
      out[name] = formatColor(fromHsl({ h: hsl.h, s: sat, l: light, a: color.a }));
    });
    return out;
  }

  // Роли из готового пака — чтобы можно было продолжить править сохранённую
  // тему, а не начинать с нуля.
  function seedsFromPack(pack) {
    const seeds = defaultSeeds();
    if (!pack) return seeds;
    const palette = Object.assign({}, BUILTIN, pack.day || {});
    SEED_ROLES.forEach((role) => {
      const value = (pack.day || {})[role.token] || palette[role.token];
      if (isColor(value)) seeds[role.id] = value;
    });
    return seeds;
  }

  // Подбор: сдвигать светлоту роли до тех пор, пока пара «текст на фоне» не
  // пройдёт порог. Возвращает исправленные роли и список правок для показа.
  function repairSeeds(seeds, meta) {
    const values = roleSeeds(seeds);
    const changes = [];
    const packFor = (next) => derivePack(Object.assign({}, meta, { seeds: next }));
    let failures = audit(packFor(values));
    let guard = 0;
    while (failures.length && guard < 80) {
      guard += 1;
      const pair = failures[0];
      const palette = Object.assign({}, BUILTIN, packFor(values).day);
      const fg = parseColor(palette[pair.fg]);
      const bg = parseColor(palette[pair.bg]);
      if (!fg || !bg) break;
      const role = SEED_ANCHORS[pair.fg] || nearestRole(parseColor(BUILTIN[pair.fg]) || fg);
      const before = parseColor(values[role]);
      if (!before) break;
      const darken = luminance(bg) > luminance(fg);
      const hsl = toHsl(before);
      hsl.l = clamp01(hsl.l + (darken ? -0.01 : 0.01));
      const next = formatColor(fromHsl(hsl));
      if (next === values[role]) break;
      values[role] = next;
      const known = changes.find((change) => change.role === role);
      if (known) known.value = next;
      else changes.push({ role, value: next });
      const nextFailures = audit(packFor(values));
      // Сдвиг на 1% не изменил ни одного отношения — дальше двигаться некуда.
      const stuck = nextFailures.length === failures.length &&
        nextFailures.every((item, index) => item.ratio === failures[index].ratio);
      if (stuck) break;
      failures = nextFailures;
    }
    return { seeds: values, changes, failures };
  }

  // Палитра из картинки: сэмплы (r,g,b) группируются в 32 цвета, затем роли
  // получают самые тёмные/светлые/насыщенные кластеры. Функция чистая, чтобы
  // её можно было проверить в node без canvas.
  function imageSeeds(samples) {
    const buckets = new Map();
    (Array.isArray(samples) ? samples : []).forEach((sample) => {
      const color = Array.isArray(sample) ? { r: sample[0], g: sample[1], b: sample[2] } : sample;
      if (!color || !Number.isFinite(color.r) || !Number.isFinite(color.g) || !Number.isFinite(color.b)) return;
      const key = `${Math.min(7, Math.max(0, Math.floor(color.r / 32)))}-${Math.min(7, Math.max(0, Math.floor(color.g / 32)))}-${Math.min(7, Math.max(0, Math.floor(color.b / 32)))}`;
      const acc = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0 };
      acc.r += color.r;
      acc.g += color.g;
      acc.b += color.b;
      acc.n += 1;
      buckets.set(key, acc);
    });
    const clusters = [...buckets.values()]
      .map((acc) => ({ r: Math.round(acc.r / acc.n), g: Math.round(acc.g / acc.n), b: Math.round(acc.b / acc.n), n: acc.n, a: 1 }))
      .sort((first, second) => second.n - first.n)
      .slice(0, 32);
    const seeds = defaultSeeds();
    if (!clusters.length) return seeds;
    const solid = (color) => ({ r: color.r, g: color.g, b: color.b, a: 1 });
    // Смешиваем в HSL, но бесцветную краску (белый/чёрный) не тянем к её
    // фиктивному оттенку: иначе синее небо от примеси белого становится розовым.
    const mix = (first, second, t) => {
      const one = toHsl(first);
      const two = toHsl(second);
      const hue = two.s < 0.05 ? one.h : one.s < 0.05 ? two.h : one.h + hueDelta(one.h, two.h) * t;
      return fromHsl({
        h: hue,
        s: one.s + (two.s - one.s) * t,
        l: one.l + (two.l - one.l) * t,
        a: 1
      });
    };
    const light = (color) => toHsl(color).l;
    const byLight = clusters.slice().sort((first, second) => light(first) - light(second));
    const darkest = byLight[0];
    const lightest = byLight[byLight.length - 1];
    // Бумага обязана быть светлой, чернила — тёмными: картинка с тёмным фоном
    // иначе дала бы нечитаемый календарь.
    let paper = lightest;
    if (light(paper) < 0.82) paper = mix(solid(paper), { r: 255, g: 255, b: 255, a: 1 }, 0.75);
    let ink = darkest;
    if (light(ink) > 0.32) ink = mix(solid(ink), { r: 0, g: 0, b: 0, a: 1 }, 0.6);
    seeds.paper = formatColor(solid(paper));
    // Карточку и панель не берём «вторым светлым» кластером: им часто
    // оказывается золото или телесный тон. Их выводим от бумаги, сохраняя
    // оттенок, а вставки — от бумаги к чернилам.
    seeds.card = formatColor(mix(solid(paper), { r: 255, g: 255, b: 255, a: 1 }, 0.6));
    seeds.panel = formatColor(mix(solid(paper), solid(ink), 0.07));
    seeds.ink = formatColor(solid(ink));
    seeds.line = formatColor(mix(solid(ink), { r: 0, g: 0, b: 0, a: 1 }, 0.1));
    const bands = [
      { id: "green", from: 0.2, to: 0.45 },
      { id: "gold", from: 0.08, to: 0.2 },
      { id: "blue", from: 0.5, to: 0.75 },
      { id: "red", from: 0.92, to: 1.05 }
    ];
    bands.forEach((band) => {
      let best = null;
      let bestScore = 0;
      clusters.forEach((cluster) => {
        const hsl = toHsl(cluster);
        const hue = hsl.h < 0.05 ? hsl.h + 1 : hsl.h;
        if (hue < band.from || hue >= band.to) return;
        if (hsl.s < 0.18) return;
        const score = hsl.s * Math.log(1 + cluster.n);
        if (score > bestScore) {
          bestScore = score;
          best = cluster;
        }
      });
      if (best) {
        const hsl = toHsl(best);
        // Акцент должен быть достаточно насыщенным и не тонуть в фоне.
        const accent = fromHsl({ h: hsl.h, s: clamp01(Math.max(0.45, hsl.s)), l: Math.min(0.55, Math.max(0.35, hsl.l)), a: 1 });
        seeds[band.id] = formatColor(accent);
      }
    });
    // Небо красим от синего акцента, если он есть в картинке; иначе от зелёного:
    // от бумаги небо получилось бы бесцветным.
    const skyFrom = seeds.blue || seeds.green;
    seeds.sky = formatColor(mix(parseColor(skyFrom), { r: 255, g: 255, b: 255, a: 1 }, 0.55));
    return seeds;
  }

  const PixelTheme = {
    FORMAT,
    SEED_ROLES,
    MAX_BYTES,
    MAX_SAVES,
    DEFAULT_ID,
    ID_PATTERN,
    DECOR_SETS,
    WHITELIST,
    BUILTIN,
    CONTRAST_PAIRS,
    CONTRAST_MIN,
    CONTRAST_MIN_LARGE,
    isColor,
    byteLength,
    validate,
    fromJson,
    paletteFor,
    parseColor,
    contrastRatio,
    toHsl,
    fromHsl,
    shiftColor,
    nearestRole,
    defaultSeeds,
    roleSeeds,
    derivePalette,
    derivePack,
    nightPalette,
    seedsFromPack,
    repairSeeds,
    imageSeeds,
    audit,
    apply,
    builtin,
    luminanceOf,
    register,
    packs,
    normalizeSaves,
    title,
    has(name) { return WHITELIST_SET.has(name); }
  };

  root.PixelTheme = PixelTheme;
  if (typeof module !== "undefined" && module.exports) module.exports = PixelTheme;
})(typeof window !== "undefined" ? window : globalThis);
