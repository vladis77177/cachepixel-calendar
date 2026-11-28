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

const roleVals = { day: new Map(), night: new Map() };
for (const phase of ["day", "night"]) {
  for (const [name, val] of Object.entries(roles[phase] || {})) {
    const p = parse(val);
    if (p) roleVals[phase].set(name, p);
  }
}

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

// Значение токена для фазы: берём значение роли этой фазы и переносим на него
// ОТНОСИТЕЛЬНУЮ разницу «встроенный ↔ роль», измеренную по дневной паре. Так
// ночное значение остаётся тёмным, а не вытягивается к дневному встроенному.
function derive(token, roleName, phase) {
  const rolePhase = roleVals[phase].get(roleName) || roleVals.day.get(roleName);
  const builtin = parse(token.default);
  const roleDay = roleVals.day.get(roleName);
  if (!rolePhase || !builtin) return rolePhase || builtin;
  if (builtin.a < 1) return { ...rolePhase, a: builtin.a };
  if (!roleDay) return rolePhase;
  const dl = (luma(builtin) - luma(roleDay)) / 255;
  const t = Math.max(-0.35, Math.min(0.35, dl));
  return shift(rolePhase, t);
}

const pack = { format: 1, id: "forest-night", name: "Лесная ночь", author: "vladis", veil: false, day: {}, night: {} };
const stats = { vote: 0, name: 0, nearest: 0, missing: 0 };
for (const phase of ["day", "night"]) {
  for (const token of map.tokens) {
    const found = roleFor(token, phase) || nearestRole(token, phase);
    if (!found) { stats.missing++; continue; }
    if (found.reason === "vote") stats.vote++;
    else if (found.reason === "name") stats.name++;
    else stats.nearest++;
    const val = derive(token, found.role, phase);
    if (val) pack[phase][token.name] = toHex(val);
  }
  // базовые имена палитры (--paper, --ink, …) — прямо из ролей
  for (const [name, val] of Object.entries(roles[phase] || {})) {
    if (THEME.has(name)) pack[phase][name] = String(val).toLowerCase();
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
