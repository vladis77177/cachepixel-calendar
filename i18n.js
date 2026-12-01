// Локализация CachePixel: ключ → строка, формы числа, выбор языка.
//
// Модуль сознательно не знает ни о DOM, ни о состоянии приложения, ни о других
// модулях: он одинаково работает в браузере (app.js, widget.js), в service worker
// и в тестах node --test. Словари подключаются отдельными файлами (i18n/ru.js,
// i18n/en.js) через addLocale, поэтому сборка может не тащить неиспользуемый язык.
//
// Правило фолбэка: если строки нет в текущем языке — берём русскую. Пустой перевод
// в en.js значит «ещё не переведено», а не «показать пустоту».
(function (root) {
  "use strict";

  const LANGUAGES = ["auto", "ru", "en"];
  const DEFAULT_LANGUAGE = "ru";
  const STORAGE_KEY = "cachepixel-lang";
  // Язык по умолчанию, пока английский словарь не объявлен полным (complete: true).
  const locales = {};
  let current = DEFAULT_LANGUAGE;
  let listener = null;

  function storage() {
    try {
      return typeof localStorage === "undefined" ? null : localStorage;
    } catch (error) {
      // Приватный режим или запрет хранилища: работаем без запоминания языка.
      return null;
    }
  }

  function addLocale(code, dictionary, options) {
    locales[code] = {
      strings: dictionary || {},
      complete: Boolean(options && options.complete)
    };
    return locales[code];
  }

  function has(code) {
    return Boolean(locales[code]);
  }

  function isComplete(code) {
    return Boolean(locales[code] && locales[code].complete);
  }

  // Язык системы: ru-RU → ru, en-GB → en. Незнакомый язык отдаём как есть,
  // чтобы решение «показывать или нет» принимал вызывающий.
  function systemLanguage() {
    const tag = (typeof navigator !== "undefined" && (navigator.language || navigator.userLanguage)) || "";
    return String(tag).toLowerCase().split("-")[0];
  }

  // Что значит «auto» на практике: язык системы, если он есть и полон, иначе русский.
  function resolve(requested) {
    if (requested && requested !== "auto" && has(requested)) return requested;
    const system = systemLanguage();
    if (system && system !== DEFAULT_LANGUAGE && has(system) && isComplete(system)) return system;
    return DEFAULT_LANGUAGE;
  }

  function storedLanguage() {
    const store = storage();
    const saved = store ? store.getItem(STORAGE_KEY) : null;
    return LANGUAGES.indexOf(saved) >= 0 ? saved : null;
  }

  function setLanguage(requested) {
    const wanted = LANGUAGES.indexOf(requested) >= 0 ? requested : "auto";
    const store = storage();
    if (store) store.setItem(STORAGE_KEY, wanted);
    apply(requested);
    return current;
  }

  function language() {
    return current;
  }

  function requested() {
    return storedLanguage() || "auto";
  }

  function lookup(dictionary, key) {
    if (!dictionary) return undefined;
    const value = dictionary[key];
    // Пустая строка значит «ещё не переведено», а не «показать пустоту»: иначе
    // скелет en.js глушил бы русский текст вместо фолбэка.
    return typeof value === "string" && value ? value : undefined;
  }

  // В браузере словари подключаются тегами <script> до boot.js. В Node (тесты,
  // tools) тегов нет, поэтому при первом обращении подгружаем их сами: модули
  // вызывают t() и должны получать настоящие строки, а не ключи.
  let autoLoaded = false;
  function ensureLocales() {
    if (autoLoaded || locales[DEFAULT_LANGUAGE]) return;
    autoLoaded = true;
    if (typeof require !== "function") return;
    try {
      addLocale("ru", require("./i18n/ru.js"), { complete: true });
      addLocale("en", require("./i18n/en.js"), { complete: true });
    } catch (error) {
      // Словарей рядом нет — работаем на ключах, как раньше.
    }
  }

  // Подстановка {0}, {1} по порядку. Лишние значения игнорируем, недостающие
  // оставляем как есть: лучше видимый {1} в строке, чем «undefined» или падение.
  function substitute(template, params) {
    if (!template) return "";
    if (!params || !params.length) return template;
    return template.replace(/\{(\d+)\}/g, (match, index) => {
      const value = params[Number(index)];
      return value === undefined || value === null ? match : String(value);
    });
  }

  function t(key, params) {
    ensureLocales();
    const active = locales[current] && locales[current].strings;
    const fallback = locales[DEFAULT_LANGUAGE] && locales[DEFAULT_LANGUAGE].strings;
    const template = lookup(active, key) !== undefined ? lookup(active, key) : lookup(fallback, key);
    if (template === undefined) return key;
    return substitute(template, params);
  }

  // Форма числа: в русском one/few/many, в английском one/other. Intl.PluralRules
  // знает правила обоих языков и не требует таблиц в коде.
  const rules = {};
  function pluralCategory(count, code) {
    const tag = code || current;
    try {
      if (!rules[tag]) rules[tag] = new Intl.PluralRules(tag);
      return rules[tag].select(count);
    } catch (error) {
      return "other";
    }
  }

  // forms: { one, few, many, other } — что есть, то и используется.
  function plural(count, forms) {
    if (!forms) return "";
    const category = pluralCategory(count);
    const value = forms[category] || forms.other || forms.many || forms.one;
    return substitute(value, [count]);
  }

  // Массив форм [one, few, many] — русская запись, которую использует app.js.
  // Для не-русского языка категорий меньше (в английском one/other), поэтому
  // «21 day» должно стать «21 days»: выбираем слот по категории активного языка.
  // Русское правило (11–14 → many и т.п.) живёт в core.plural и здесь не дублируется.
  const PLURAL_INDEX = { one: 0, few: 1, many: 2, other: 2 };
  function pluralArray(count, forms) {
    if (!forms || !forms.length) return "";
    const category = pluralCategory(count);
    const index = PLURAL_INDEX[category] === undefined ? forms.length - 1 : PLURAL_INDEX[category];
    const value = forms[index] !== undefined && forms[index] !== "" ? forms[index] : forms[forms.length - 1];
    return substitute(value, [count]);
  }

  // Применение языка к документу. Вызывается из boot.js до первой отрисовки,
  // иначе видно вспышку не того языка.
  function apply(requestedLanguage) {
    const wanted = requestedLanguage === undefined ? requested() : requestedLanguage;
    current = resolve(wanted);
    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.lang = current;
      document.documentElement.dataset.lang = current;
      applyDom(document);
    }
    if (listener) {
      try {
        listener(current);
      } catch (error) {
        // Подписчик не должен ломать применение языка.
      }
    }
    return current;
  }

  // Разметка из словаря применяется к DOM по атрибутам:
  //   data-i18n="ключ"                — текст элемента,
  //   data-i18n-attr="attr:ключ,attr2:ключ2" — значения атрибутов.
  // Если внутри элемента есть дочерние элементы (иконка в кнопке), перевод содержит
  // подстановки {0}…{N} — их в тексте быть не должно: ставим текст без плейсхолдеров,
  // а иконки остаются на месте. Иначе в кнопке оказалось бы «{0} Search».
  // Незаданный ключ оставляет исходный русский текст (фолбэк разметки).
  // Элементы-значения: их содержимое — код, файл или иконка, а не текст для перевода.
  // Зеркало VALUE_TAGS в tools/i18n/scan.py — кроме span и strong: сканер держит их
  // прозрачными, иначе вложенный текст выпадал бы из каталога. Здесь они нужны как
  // слоты {N}: в составных местах (быстрое добавление, подсказка под календарём)
  // подпись собрана из префикса и вложенного элемента со своим data-i18n, а
  // placeTranslation требует, чтобы все дочерние элементы были слотами.
  const VALUE_TAGS = new Set(["code", "kbd", "samp", "var", "tt", "time", "img", "svg", "use",
    "span", "strong"]);
  function isValueElement(child) {
    return child.nodeType === 1 && VALUE_TAGS.has(String(child.tagName).toLowerCase());
  }

  // Раскладка перевода с подстановками {0}…{N} по дочерним элементам: текст до
  // первого слота, сам слот, текст между слотами и так далее. Слоты — только
  // «ценные» элементы; их содержимое не трогаем (у вложенного элемента может быть
  // собственный data-i18n, и он переведётся своей веткой). Возвращает false, если
  // разметка не раскладывается по слотам один в один, — тогда узел обрабатывается
  // старым способом.
  function placeTranslation(node, raw) {
    const numbers = (raw.match(/\{\d+\}/g) || []).map((token) => Number(token.slice(1, -1)));
    if (!numbers.length) return false;
    const elements = Array.from(node.children).filter((child) => child.nodeType === 1);
    const slots = elements.filter(isValueElement);
    // Раскладываем, только если все дочерние элементы — слоты и их столько же,
    // сколько подстановок: иначе часть разметки потеряется при пересборке.
    if (slots.length !== numbers.length || elements.length !== slots.length) return false;
    if (!numbers.every((number, index) => number === index)) return false;
    const texts = [];
    let last = 0;
    const re = /\{\d+\}/g;
    let match;
    while ((match = re.exec(raw))) { texts.push(raw.slice(last, match.index)); last = re.lastIndex; }
    texts.push(raw.slice(last));
    const rebuilt = [];
    for (let index = 0; index < texts.length; index += 1) {
      if (texts[index]) rebuilt.push(texts[index]);
      if (index < slots.length) rebuilt.push(slots[index]);
    }
    node.replaceChildren(...rebuilt);
    return true;
  }

  // Значения атрибутов в словаре — текст из разметки как есть, поэтому html-сущности
  // в нём остаются записанными (`&#10;` в placeholder не давал перевода строки).
  // Декодируем числовые ссылки и основные именованные: setAttribute сущности не разбирает.
  const ATTR_ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&apos;": "'" };
  function decodeEntities(value) {
    return String(value).replace(/&#(x[0-9a-f]+|\d+);|&(amp|lt|gt|quot|apos);/gi, (match, number, name) => {
      if (name) return ATTR_ENTITIES[`&${name.toLowerCase()};`] || match;
      const point = number[0].toLowerCase() === "x" ? parseInt(number.slice(1), 16) : Number(number);
      return point >= 0 && point <= 0x10ffff ? String.fromCodePoint(point) : match;
    });
  }

  function applyDom(doc) {
    if (!doc || typeof doc.querySelectorAll !== "function") return;
    doc.querySelectorAll("[data-i18n]").forEach((node) => {
      const raw = t(node.getAttribute("data-i18n"));
      if (typeof raw !== "string") return;
      const hasElements = node.children && node.children.length > 0;
      if (hasElements) {
        if (placeTranslation(node, raw)) return;
        // Заменяем только прямые текстовые узлы: элементы-иконки остаются. Если
        // прямого текста нет (подпись разбита вложенными узлами), не трогаем ничего —
        // лучше русский фолбэк разметки, чем дописанный в конец кусок.
        const value = raw.replace(/\{\d+\}/g, " ").replace(/\s+/g, " ").trim();
        for (const child of Array.from(node.childNodes)) {
          if (child.nodeType === 3 && child.textContent.trim()) child.textContent = value;
        }
      } else {
        // В разметке {N} — всегда слот под структуру (иконка, вложенный элемент),
        // а не текст: в DOM его быть не должно. Убираем из значения всегда.
        node.textContent = raw.replace(/\{\d+\}/g, " ").replace(/\s+/g, " ").trim();
      }
    });
    doc.querySelectorAll("[data-i18n-attr]").forEach((node) => {
      const spec = node.getAttribute("data-i18n-attr");
      String(spec).split(",").forEach((pair) => {
        const at = pair.indexOf(":");
        if (at < 0) return;
        const attr = pair.slice(0, at).trim();
        const key = pair.slice(at + 1).trim();
        if (!attr || !key) return;
        const value = t(key);
        if (typeof value === "string") node.setAttribute(attr, decodeEntities(value));
      });
    });
  }

  function onChange(fn) {
    listener = typeof fn === "function" ? fn : null;
  }

  function hasKey(key) {
    return lookup(locales[current] && locales[current].strings, key) !== undefined
      || lookup(locales[DEFAULT_LANGUAGE] && locales[DEFAULT_LANGUAGE].strings, key) !== undefined;
  }

  function keys(code) {
    const locale = locales[code || current];
    return locale ? Object.keys(locale.strings).sort() : [];
  }

  const PixelI18n = {
    LANGUAGES,
    DEFAULT_LANGUAGE,
    STORAGE_KEY,
    addLocale,
    has,
    isComplete,
    systemLanguage,
    resolve,
    setLanguage,
    language,
    requested,
    storedLanguage,
    t,
    plural,
    pluralArray,
    pluralCategory,
    apply,
    applyDom,
    onChange,
    hasKey,
    keys,
    substitute
  };

  root.PixelI18n = PixelI18n;
  if (typeof module !== "undefined" && module.exports) module.exports = PixelI18n;
})(typeof window !== "undefined" ? window : globalThis);
