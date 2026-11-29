// Раскрытие пака темы из ролей дизайнера в полный набор токенов механизма.
//
// Источник намерений — preview/theme-lab/forest-night.json (46 ролей, day+night,
// нарисованы дизайнером). Для каждого внутреннего токена (tools/theme-lab/token-map.json)
// берём значение роли:
//   1) по голосу дизайнера (designerVotes) — роль, набравшая больше голосов;
//   2) если голосов нет — по имени токена, если он совпал с ролью;
//   3) иначе — производная от ближайшей роли: сдвиг по светлоте в сторону
//      (для текста — темнее, для светлых подложек — темнее, для рамок — темнее и т.п.).
//
// Правило сдвига — детерминированное, чтобы результат был воспроизводим.
"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..", "..");
const SOURCE = path.join(ROOT, "preview", "theme-lab", "forest-night.json");
const MAP = path.join(ROOT, "tools", "theme-lab", "token-map.json");
const THEME = require(path.join(ROOT, "theme.js"));

const roles = JSON.parse(fs.readFileSync(SOURCE, "utf8"));
const map = JSON.parse(fs.readFileSync(MAP, "utf8"));

// ---- работа с цветом --------------------------------------------------------
function parse(color) {
  let c = String(color).trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(c)) c = "#" + c.slice(1).split("").map((x) => x + x).join("");
  if (/^#[0-9a-f]{6}$/.test(c)) {
    return { r: parseInt(c.slice(1, 3), 16), g: parseInt(c.slice(3, 5), 16), b: parseInt(c.slice(5, 7), 16), a: 1, hex: true };
  }
  const m = c.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/);
  if (!m) return null;
  return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4], hex: false };
}
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
function toHex(c) {
  if (c.a < 1) return `rgba(${clamp(c.r)}, ${clamp(c.g)}, ${clamp(c.b)}, ${Math.round(c.a * 1000) / 1000})`;
  return "#" + [c.r, c.g, c.b].map((v) => clamp(v).toString(16).padStart(2, "0")).join("");
}
// Сдвиг по светлоте: mix к чёрному (t<0) или к белому (t>0), альфа и оттенок целы.
function shift(c, t) {
  if (t < 0) { const k = 1 + t; return { ...c, r: c.r * k, g: c.g * k, b: c.b * k }; }
  return { ...c, r: c.r + (255 - c.r) * t, g: c.g + (255 - c.g) * t, b: c.b + (255 - c.b) * t };
}
function luma(c) { return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; }

// Класс токена по свойству, в котором он реально используется (из members):
// fg — текст (color/fill/stroke), bg — подложка, border — рамка, shadow — тень.
function classify(token) {
  const props = (token.members || []).map((m) => m.property);
  const score = { fg: 0, bg: 0, border: 0, shadow: 0 };
  for (const p of props) {
    if (p === "color" || p === "fill" || p === "stroke") score.fg++;
    else if (p === "background" || p === "background-color" || p === "background-image") score.bg++;
    else if (p.startsWith("border")) score.border++;
    else if (p === "box-shadow" || p === "text-shadow" || p === "outline" || p === "outline-color" || p === "filter") score.shadow++;
  }
  return Object.entries(score).sort((a, b) => b[1] - a[1])[0][0];
}

const roleVals = { day: new Map(), night: new Map() };
for (const phase of ["day", "night"]) {
  for (const [name, val] of Object.entries(roles[phase] || {})) {
    const p = parse(val);
    if (p) roleVals[phase].set(name, p);
  }
}

// ---- HSL: чтобы инвертировать светлоту текста ночью, сохраняя тон роли -------

// роль токена: голос дизайнера → имя токена → ближайшая по роли через family/section
function roleFor(token, phase) {
  const votes = (token.designerVotes || [])
    .map((v) => ({ name: v.replace(/\(\d+\)$/, ""), n: parseInt((v.match(/\((\d+)\)/) || [])[1] || "0", 10) }))
    .filter((v) => roleVals[phase].has(v.name))
    .sort((a, b) => b.n - a.n);
  if (votes.length) return { role: votes[0].name, reason: "vote" };
  if (roleVals[phase].has(token.name)) return { role: token.name, reason: "name" };
  return null;
}

// близкая роль по светлоте: ищем роль, чей ДЕНЬ ближе всего к встроенному дневному
// значению токена (сравнение всегда в одной фазе — иначе ночь вытягивалась к светлому).
function nearestRole(token, phase) {
  const builtin = parse(token.default);
  if (!builtin) return null;
  let best = null, bd = Infinity;
  for (const [name, p] of roleVals.day) {
    const d = Math.abs(luma(p) - luma(builtin));
    if (d < bd) { bd = d; best = name; }
  }
  return best && roleVals[phase].has(best) ? { role: best, reason: "nearest" } : null;
}

// ---- HSL: чтобы инвертировать светлоту текста ночью, сохраняя тон роли -------
function toHsl(c) {
  const r = c.r / 255, g = c.g / 255, b = c.b / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  let h = 0, s = 0; const d = mx - mn;
  if (d) {
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = (mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  }
  return { h, s, l };
}
function fromHsl(h, s, l) {
  if (s === 0) { const v = l * 255; return { r: v, g: v, b: v, a: 1 }; }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
  const hh = h / 360;
  return { r: hue(hh + 1 / 3) * 255, g: hue(hh) * 255, b: hue(hh - 1 / 3) * 255, a: 1 };
}

// Значение токена для фазы.
//
// Есть два случая:
//  1) у токена есть намерение дизайнера (голос или совпадение имени) — берём
//     значение роли этой фазы и переносим на него относительную разницу
//     «встроенный ↔ роль» по дневной паре;
//  2) намерения нет (ближайшая роль) — токен не выражен палитрой напрямую,
//     поэтому выводим его из ОСИ темы «чернила ↔ бумага»: считаем, где встроенный
//     цвет сидит между дневными ink и paper, и ставим в ту же точку между ночными
//     ink и paper. Тогда тёмный дневной текст автоматически становится светлым
//     ночью (главный дефект прежнего прогона: текст оставался тёмным на тёмном).
function mix(a, b, t) { return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: a.a === undefined ? 1 : a.a }; }
function pos(builtin, lo, hi) {
  const L = luma(lo), H = luma(hi);
  if (Math.abs(H - L) < 1) return 0.5;
  return Math.max(0, Math.min(1, (luma(builtin) - L) / (H - L)));
}
const anchor = (phase, name) => roleVals[phase].get(name) || roleVals.day.get(name);

function derive(token, roleName, phase, reason) {
  const builtin = parse(token.default);
  if (!builtin) return roleVals[phase].get(roleName);
  const klass = classify(token);

  // (1) намерение дизайнера: значение роли фазы (для подвариантов — с переносом разницы)
  if (reason !== "nearest") {
    const rolePhase = anchor(phase, roleName);
    const roleDay = roleVals.day.get(roleName);
    if (!rolePhase) return builtin;
    if (builtin.a < 1) return { ...rolePhase, a: builtin.a };
    if (!roleDay) return rolePhase;
    const dl = Math.max(-0.35, Math.min(0.35, (luma(builtin) - luma(roleDay)) / 255));
    // ночью для текста знак разницы зеркалим: «чуть темнее бумаги» днём → «чуть светлее» ночью
    const sign = phase === "night" && klass === "fg" ? -1 : 1;
    return shift(rolePhase, sign * dl);
  }

  // (2) без намерения: ось ink↔paper темы
  const dayInk = anchor("day", "--ink"), dayPaper = anchor("day", "--paper");
  const nightInk = anchor("night", "--ink"), nightPaper = anchor("night", "--paper");
  if (!dayInk || !dayPaper || !nightInk || !nightPaper) return anchor(phase, roleName) || builtin;
  if (builtin.a < 1) return { ...anchor(phase, roleName) || nightInk, a: builtin.a };

  if (klass === "fg") {
    // текст: точка между чернилами и бумагой, но ближе к чернилам (текст контрастен)
    const t = pos(builtin, dayInk, dayPaper);
    return mix(anchor(phase, "--ink"), anchor(phase, "--paper"), Math.min(0.8, t));
  }
  if (klass === "border") {
    const dayLine = anchor("day", "--line"), nightLine = anchor("night", "--line");
    const t = pos(builtin, dayLine, dayPaper);
    return mix(nightLine || nightInk, nightPaper, Math.min(0.9, t));
  }
  // подложки и тени: между бумагой и чуть темнее
  const t = pos(builtin, dayPaper, dayInk);
  return mix(anchor(phase, "--paper"), anchor(phase, "--ink"), Math.min(0.5, t * 0.5));
}

// Контраст по WCAG между двумя цветами (без альфы). Важно считать относительную
// яркость с линеаризацией каналов: наивная сумма sRGB-значений даёт другую цифру
// (генератор «видел» 5:1 там, где аудит мерил 3.6:1 — отсюда несходящиеся правки).
function relLum(c) {
  const ch = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
  return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
}
function contrast(a, b) {
  const L1 = relLum(a), L2 = relLum(b);
  const hi = Math.max(L1, L2), lo = Math.min(L1, L2);
  return (hi + 0.05) / (lo + 0.05);
}
// Доводка текстового токена: если его контраст с подложкой фазы ниже порога,
// двигаем светлоту (в сторону от подложки) до достижения порога. Это последний
// рубеж генератора — он ловит акценты (золото, красные), которые «вкус» задал
// яркими и которые на тёмной бумаге ночи не читаются.
function ensureContrast(fg, bg, need) {
  if (!fg || !bg) return fg;
  if (fg.a < 1) return fg;
  if (contrast(fg, bg) >= need) return fg;
  // Пробуем оба направления и берём то, что реально даёт порог; если ни одно —
  // самое контрастное из двух. На среднем фоне (золото) это важно: «в сторону от
  // фона» не всегда лучше.
  const dark = [0.75, 0.5, 0.25, 0.1, 1].map((k) => shift(fg, -k)).find((c) => contrast(c, bg) >= need);
  const light = [0.25, 0.5, 0.75, 0.9, 1].map((k) => shift(fg, k)).find((c) => contrast(c, bg) >= need);
  if (dark) return dark;
  if (light) return light;
  const bestDark = shift(fg, -1), bestLight = shift(fg, 1);
  return contrast(bestDark, bg) >= contrast(bestLight, bg) ? bestDark : bestLight;
}

const pack = { format: 1, id: "forest-night", name: "Лесная ночь", author: "vladis", veil: false, decor: "forest", day: {}, night: {} };
const stats = { vote: 0, name: 0, nearest: 0, missing: 0, repaired: 0 };
const classes = {};
for (const phase of ["day", "night"]) {
  for (const token of map.tokens) {
    const found = roleFor(token, phase) || nearestRole(token, phase);
    if (!found) { stats.missing++; continue; }
    if (found.reason === "vote") stats.vote++;
    else if (found.reason === "name") stats.name++;
    else stats.nearest++;
    let val = derive(token, found.role, phase, found.reason);
    if (val) {
      const klass = classify(token);
      classes[klass] = (classes[klass] || 0) + 1;
      // Доводим до читаемости ТОЛЬКО текст, выведенный из оси ink↔paper (нет
      // намерения дизайнера). Тексты с намерением (заголовочные и акцентные
      // чернила) стоят на акцентных подложках (золото, зелёная полоса) и должны
      // оставаться тёмными — доводка «против бумаги» их как раз ломала.
      if (klass === "fg" && found.reason === "nearest") {
        const paper = anchor(phase, "--paper");
        val = ensureContrast(val, paper, 4.5);
      }
      pack[phase][token.name] = toHex(val);
    }
  }
  // Токены белого списка, которых нет в карте (например текстовый маркер
  // праздника): берём встроенное значение и, если оно тёмное/светлое относительно
  // бумаги фазы так, что это текст, доводим до читаемости.
  {
    const paper = anchor(phase, "--paper");
    const dayPaper = anchor("day", "--paper");
    for (const name of THEME.WHITELIST) {
      if (pack[phase][name] !== undefined) continue;
      const builtin = parse(THEME.BUILTIN[name]);
      if (!builtin) continue;
      if (builtin.a < 1) { pack[phase][name] = THEME.BUILTIN[name]; continue; }
      let val = builtin;
      if (paper && dayPaper) {
        const t = pos(builtin, anchor("day", "--ink"), dayPaper);
        val = mix(anchor(phase, "--ink"), anchor(phase, "--paper"), t);
        // он читается как текст (сидит ближе к чернилам), значит доводим контраст
        if (t < 0.6) val = ensureContrast(val, paper, 4.5);
      }
      pack[phase][name] = toHex(val);
    }
  }
  // базовые имена палитры (--paper, --ink, …) — прямо из ролей
  for (const [name, val] of Object.entries(roles[phase] || {})) {
    if (THEME.has(name)) pack[phase][name] = String(val).toLowerCase();
  }
  // Базовые текстовые имена тоже доводим до читаемости против бумаги фазы:
  // палитра задаёт их напрямую, минуя derive/classify, поэтому --ink-faint мог
  // остаться чуть ниже порога.
  {
    const paper = anchor(phase, "--paper");
    for (const name of ["--ink-soft", "--ink-faint"]) {
      if (!pack[phase][name] || !paper) continue;
      const c = parse(pack[phase][name]);
      if (!c || c.a < 1) continue;
      pack[phase][name] = toHex(ensureContrast(c, paper, 4.5));
    }
  }
  // Акцентные подложки. Золото и красная метка праздника несут светлый текст темы,
  // а на ярком акценте он не читается (замер: 1.47:1 на кнопке года). Ночью
  // заменяем золото на глубокий вариант и делаем золото-чернила светлыми — так
  // читаются и «2026» на кнопке года (светлые чернила), и счётчик дел (золото-чернила).
  if (phase === "night") {
    const ink = anchor("night", "--ink");
    const goldDeep = anchor("night", "--gold-deep");
    const gold = parse(pack.night["--gold"]);
    if (gold && goldDeep && ink && contrast(gold, ink) < 3) pack.night["--gold"] = toHex({ ...goldDeep });
    const nightGold = parse(pack.night["--gold"]);
    if (nightGold) {
      for (const name of Object.keys(pack.night)) {
        if (!/gold-ink/.test(name)) continue;
        const c = parse(pack.night[name]);
        if (c && c.a >= 1) pack.night[name] = toHex(ensureContrast(c, nightGold, 4.5));
      }
    }
    const red = parse(pack.night["--fn-holiday-red"]);
    const paper = anchor("night", "--paper");
    if (red && paper && contrast(red, paper) < 4.5) pack.night["--fn-holiday-red"] = toHex(ensureContrast(red, paper, 4.5));
  }
  // Чернила заголовка окна лежат не на бумаге, а на зелёной полосе .dialog-head.
  // Палитра задаёт их с намерением дизайнера, поэтому общая доводка «против бумаги»
  // их не трогает — доводим отдельно против зелёной полосы фазы.
  {
    const bar = parse(pack[phase]["--green"]) || anchor(phase, "--green");
    if (bar) {
      for (const name of Object.keys(pack[phase])) {
        if (!/header-ink|dialog-eyebrow/.test(name)) continue;
        const c = parse(pack[phase][name]);
        if (c && c.a >= 1) pack[phase][name] = toHex(ensureContrast(c, bar, 4.5));
      }
    }
  }
}
// --night-veil скину не нужен (veil:false), но если в белом списке — оставим из ночи леса
if (THEME.has("--night-veil") && roles.night["--paper"]) pack.night["--night-veil"] = String(roles.night["--paper"]).toLowerCase();

const result = THEME.validate(pack);
console.log("раскрытие:", JSON.stringify(stats));
console.log("токенов day:", Object.keys(pack.day).length, "night:", Object.keys(pack.night).length);
console.log("валидатор:", result.ok, result.errors.slice(0, 8));

if (!result.ok) process.exit(1);
const OUT = path.join(ROOT, "preview", "theme-lab", "forest-night-pack.json");
fs.writeFileSync(OUT, JSON.stringify(pack, null, 1) + "\n");
console.log("записано:", OUT);
