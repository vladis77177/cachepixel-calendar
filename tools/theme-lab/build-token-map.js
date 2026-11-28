#!/usr/bin/env node
// Карта «литерал поверхности → токен --fn-*» для styles.css: пишет tools/theme-lab/token-map.json.
// Запускать из корня репозитория:  node tools/theme-lab/build-token-map.js
// Читает styles.css и скин-эталон preview/theme-lab/forest-night.css (вне git, лаборатория тем);
// без него колонка «источник дизайнера» просто пустая, а карта строится по одному литералу на токен.
const fs = require("fs");
const path = require("path");

const APP = "styles.css";
const SKIN = "preview/theme-lab/forest-night.css";
const OUT = path.join(__dirname, "token-map.json");

// Защита от прогона по уже токенизированному styles.css: тогда поверхностей с
// литералами нет, и карта молча обнулилась бы. Лучше упасть с понятным текстом.
{
  const raw = fs.readFileSync(APP, "utf8");
  if (raw.includes("Токены поверхностей (волна тем")) {
    console.error("styles.css уже токенизирован. Возьми исходную версию (git show HEAD:styles.css) — карта строится по литералам.");
    process.exit(1);
  }
}

// ---------- 1. CSS parser (rules + at-rule stack) ----------
function parse(cssSrc) {
  const css = cssSrc.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  const rules = []; const atStack = [];
  const decls = (body) => {
    const out = []; let d = 0, cur = ""; const parts = [];
    for (const ch of body) { if (ch === "(") d++; if (ch === ")") d--;
      if (ch === ";" && d === 0) { parts.push(cur); cur = ""; continue; } cur += ch; }
    if (cur.trim()) parts.push(cur);
    for (const p of parts) { const i = p.indexOf(":"); if (i < 0) continue;
      out.push({ prop: p.slice(0, i).trim().toLowerCase(), value: p.slice(i + 1).trim() }); }
    return out;
  };
  const push = (p, inb) => {
    if (p.startsWith("@")) { if (/^@(media|supports|layer|container)/.test(p)) { atStack.push(p); inner(inb); atStack.pop(); } return; }
    rules.push({ sels: p.split(",").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean), at: atStack.slice(), decls: decls(inb) });
  };
  const inner = (body) => {
    let j = 0;
    while (j < body.length) {
      let pre = "";
      while (j < body.length && body[j] !== "{" && body[j] !== "}") { pre += body[j]; j++; }
      if (j >= body.length) break;
      if (body[j] === "}") { j++; continue; }
      j++; let depth = 1, inb = "";
      while (j < body.length && depth > 0) { const ch = body[j];
        if (ch === "{") depth++; if (ch === "}") { depth--; if (depth === 0) { j++; break; } } inb += ch; j++; }
      if (pre.trim()) push(pre.trim(), inb);
    }
  };
  let k = 0;
  while (k < css.length) {
    let pre = "";
    while (k < css.length && css[k] !== "{" && css[k] !== "}") { pre += css[k]; k++; }
    if (k >= css.length) break;
    if (css[k] === "}") { k++; continue; }
    k++; let depth = 1, inb = "";
    while (k < css.length && depth > 0) { const ch = css[k];
      if (ch === "{") depth++; if (ch === "}") { depth--; if (depth === 0) { k++; break; } } inb += ch; k++; }
    if (pre.trim()) push(pre.trim(), inb);
  }
  return rules;
}

const COLOR = /#[0-9a-fA-F]{3,8}\b|\brgba?\([^)]*\)/g;
const FN = /--[a-z0-9-]+/g;
const canon = (c) => {
  c = c.toLowerCase().replace(/\s+/g, " ");
  return /^#[0-9a-f]{3}$/.test(c) ? "#" + c.slice(1).split("").map((x) => x + x).join("") : c;
};
const atoms = (v) => {
  const re = new RegExp(COLOR.source + "|" + FN.source, "g");
  const out = []; let last = 0, m;
  while ((m = re.exec(v))) { if (m.index > last) out.push({ t: "txt" });
    out.push({ t: /^--/.test(m[0]) ? "fn" : "col", v: m[0] }); last = re.lastIndex; }
  return out;
};
const sig = (v) => v.replace(new RegExp(COLOR.source, "g"), "¤").replace(new RegExp(FN.source, "g"), "¤").replace(/\s+/g, " ").trim();

// ---------- 2. what counts as a colour declaration ----------
const IS_COLOR_PROP = /^(background|background-color|background-image|color|fill|stroke|box-shadow|outline|outline-color|border|border-color|border-(top|right|bottom|left)|border-(top|right|bottom|left)-color|text-shadow|scrollbar-color|filter|--btn-top|--btn-bottom)$/;
const SKIP_ROOT = (sel, prop) => prop.startsWith("--") && sel === ":root";
const normProp = (p) => {
  if (p === "background") return "background-color";
  if (p === "border-color") return "border";
  const m = p.match(/^border-(top|right|bottom|left)-color$/);
  if (m) return "border-" + m[1];
  return p;
};

// ---------- 3. decor + phase ----------
const decoration = (sel) => {
  if (/\.snowcap|\.snowman|\.garland|\.winter-tree|\.snowflake|\.snow\b|\.footer-flowers/.test(sel)) return "holiday/flower drawing";
  if (/\.(world|sun|moon|stars|cloud|cloud-[abc]|float-island|island-grass|island-dirt|terrain|terrain-grass|terrain-dirt|pixel-flower|flower-[abc]|pixel-mushroom)\b/.test(sel)) return "terrain/sky drawing";
  if (/\.holiday-star/.test(sel)) return "holiday badge (drawing)";
  return null;
};
const isPhaseCtx = (at, sels) => /data-daytime|data-holiday|prefers-color-scheme/.test(at) || sels.some((s) => /data-daytime|data-holiday/.test(s));

// ---------- 4. read both files ----------
const appRules = parse(fs.readFileSync(APP, "utf8"));
// Скин-эталон лежит в лаборатории тем (preview/, вне git) — может отсутствовать.
const skinRules = fs.existsSync(SKIN) ? parse(fs.readFileSync(SKIN, "utf8")) : [];

// skin index: baseSel|prop -> skin decls carrying --fn-* names
const baseSel = (s) => s.replace(/html\[data-theme="forest-night"\]/g, "").replace(/\[data-daytime="night"\]/g, "").replace(/\s+/g, " ").trim() || ":root";
const skinIdx = new Map();
for (const r of skinRules) for (const d of r.decls) {
  if (!IS_COLOR_PROP.test(d.prop)) continue;
  const a = atoms(d.value).filter((x) => x.t === "fn" && /^--fn-/.test(x.v));
  if (!a.length) continue;
  for (const sel of r.sels) {
    const key = baseSel(sel) + "|" + normProp(d.prop);
    if (!skinIdx.has(key)) skinIdx.set(key, []);
    skinIdx.get(key).push({ night: /data-daytime="night"/.test(sel), fns: a.map((x) => x.v) });
  }
}

// app colour declarations
const app = [];
for (const r of appRules) for (const d of r.decls) {
  if (!IS_COLOR_PROP.test(d.prop)) continue;
  if (SKIP_ROOT(r.sels.join(","), d.prop)) continue;
  const cols = [...d.value.match(COLOR) || []].map(canon);
  if (!cols.length) continue;
  for (const sel of r.sels) app.push({ sel, prop: d.prop, value: d.value.replace(/\s+/g, " "), colors: cols,
    phase: isPhaseCtx(r.at.join(" | "), [sel]), decor: decoration(sel), at: r.at.join(" | ") });
}
const defaults = app.filter((r) => !r.decor && !r.phase);
const phaseRecs = app.filter((r) => !r.decor && r.phase);

// ---------- 5. pair app literals with designer --fn-* positionally ----------
const litToFn = new Map();
for (const r of defaults) {
  const sk = skinIdx.get(r.sel + "|" + normProp(r.prop)); if (!sk) continue;
  const day = sk.filter((s) => !s.night); const layer = day.length ? day : sk;
  for (const s of layer) {
    if (s.fns.length !== r.colors.length) continue;
    for (let i = 0; i < r.colors.length; i++) {
      const c = r.colors[i], f = s.fns[i];
      if (!litToFn.has(c)) litToFn.set(c, new Map());
      const mm = litToFn.get(c); mm.set(f, (mm.get(f) || 0) + 1);
    }
  }
}
const fnBest = new Map();
for (const [c, votes] of litToFn) for (const [fn, n] of votes) {
  const cur = fnBest.get(fn); if (!cur || n > cur.n) fnBest.set(fn, { lit: c, n });
}
// keep a designer name on the literal that matches the name's meaning when the majority vote is
// the semantically opposite literal (the designer reused one token for two roles).
const KEEP_OVERRIDE = { "--fn-pill-srs": "#eaf2ff" };
// literals the designer folded into a token of the wrong meaning get a semantic name.
const DESIGNER_NAMES = new Set(["--fn-panel","--fn-panel-2","--fn-card","--fn-card-alt","--fn-card-out","--fn-inset","--fn-border","--fn-border-soft","--fn-dash","--fn-rail","--fn-track","--fn-beam","--fn-btn-ink","--fn-header-ink","--fn-btn-top","--fn-btn-bottom","--fn-gold-ink","--fn-green-ink","--fn-pill","--fn-pill-ink","--fn-pill-done","--fn-pill-done-ink","--fn-pill-srs","--fn-pill-srs-ink","--fn-dim","--fn-scrim"]);
const SEMANTIC_NAME = {
  "#2f7fff": "focus-ring", "#b99d6b": "field-border", "#6f5a3b": "muted-ink", "#ddc89d": "tile-border",
  "#9c3329": "holiday-red", "#1f4614": "tick-ink", "#8c2e24": "danger-ink", "#3a2918": "strong-ink",
  "#3f2e1d": "body-ink", "#5b8fc9": "series-blue", "#c7f0a9": "focus-ring-green", "#e7f6d9": "focus-inset",
  "#62b744": "track-stripe-dark", "#6fc54e": "track-stripe-light", "#b8d79f": "cell-hover-shadow",
  "#e8f3d5": "cell-hover-inset", "#c5f3a5": "today-ring", "#d5edba": "today-bevel",
  "#ffe8a1": "selected-ring", "#ead7a7": "selected-bevel", "#b7eb95": "drop-ring", "#f1ffe6": "drop-fill",
  "#d4bd8d": "empty-border", "#ffc9bc": "danger-hover", "rgba(30, 46, 28, 0.58)": "scrim",
  "rgba(58, 41, 27, 0.85)": "shadow-hard-logo", "rgba(20, 38, 19, 0.32)": "dialog-shadow",
  "rgba(139, 101, 55, 0.09)": "panel-dots", "rgba(255, 255, 255, 0.38)": "panel-gloss",
  "rgba(255, 251, 241, 0.45)": "empty-wash", "#ffd9cf": "pill-danger", "#884c39": "weekend-ink",
  "#6b5432": "weekday-ink", "#fffbf1": "cell", "#fff6d7": "btn-top-soft", "#edddb9": "bevel-bottom",
  "#f4e2b7": "btn-face", "#b79a63": "scroll-thumb", "#d8c49a": "border-soft-2",
  "#6dbd4e": "pill-edge", "#4a361f": "mini-ink", "#4f3b23": "field-label-ink", "#745b3a": "action-ink",
  "#75603f": "outside-ink", "#7bd257": "btn-hover", "#8c734b": "track-border", "#947f5e": "note-faint",
  "#e59b32": "task-dot", "#5eb53d": "task-dot-done", "#8ab969": "terrain-green",
};
for (const [fn, lit] of Object.entries(KEEP_OVERRIDE)) if (fnBest.has(fn)) fnBest.get(fn).lit = lit;

// existing :root palette
const root = appRules.find((r) => r.sels.length === 1 && r.sels[0] === ":root");
const palette = new Map();
for (const d of root.decls) if (d.prop.startsWith("--")) { const c = canon(d.value.trim()); if (/^#[0-9a-f]{6}$/.test(c) && !palette.has(c)) palette.set(c, d.prop); }

// night overrides
const nightIdx = new Map();
for (const r of phaseRecs.filter((x) => /data-daytime="night"/.test(x.at + x.sel))) {
  const key = r.sel.replace(/html\[data-daytime="night"\]/g, "").replace(/\s+/g, " ").trim() + "|" + normProp(r.prop);
  if (!nightIdx.has(key)) nightIdx.set(key, []);
  nightIdx.get(key).push(r);
}

// ---------- 6. one token per distinct default literal ----------
const litMembers = new Map(), litNight = new Map();
for (const r of defaults) for (const c of r.colors) {
  if (!litMembers.has(c)) litMembers.set(c, []);
  litMembers.get(c).push({ selector: r.sel, property: r.prop, multi: r.colors.length > 1 });
  const nk = r.sel + "|" + normProp(r.prop);
  if (nightIdx.has(nk)) for (const n of nightIdx.get(nk)) for (const nc of n.colors) {
    if (!litNight.has(c)) litNight.set(c, new Set()); litNight.get(c).add(nc);
  }
}
const slug = (c) => {
  let h = c.replace("#", "");
  if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  if (/^[0-9a-f]{6}$/.test(h)) return h;
  const m = c.match(/rgba?\(([^)]*)\)/);
  if (m) { const p = m[1].split(",").map((x) => parseFloat(x));
    const hex = p.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
    const a = p.length > 3 ? Math.round(p[3] * 255).toString(16).padStart(2, "0") : "";
    return hex + a; }
  return h.replace(/[^a-z0-9]+/g, "");
};
const used = new Set(); const tokens = [];
for (const c of [...litMembers.keys()].sort((a, b) => litMembers.get(b).length - litMembers.get(a).length || a.localeCompare(b))) {
  const votes = litToFn.get(c) || new Map();
  const primaryFn = [...votes.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || null;
  let name, source;
  const semantic = SEMANTIC_NAME[c] || null;
  if (palette.has(c)) { name = palette.get(c); source = "existing-palette"; }
  else if (semantic) { name = "--fn-" + semantic; source = "new"; }
  else if (primaryFn && DESIGNER_NAMES.has(primaryFn) && fnBest.get(primaryFn).lit === c) { name = primaryFn; source = "designer"; }
  else { name = `--fn-${primaryFn ? primaryFn.replace("--fn-", "") + "-" : ""}${slug(c)}`; source = primaryFn && DESIGNER_NAMES.has(primaryFn) ? "designer-derived" : "new"; }
  if (used.has(name)) { let k = 2; while (used.has(name + "-" + k)) k++; name = name + "-" + k; }
  used.add(name);
  const nights = litNight.get(c);
  tokens.push({ name, default: c, source: DESIGNER_NAMES.has(name) ? "designer" : "new",
    sourceDetail: source, semantic,
    phase: { night: nights && nights.size === 1 ? [...nights][0] : null },
    nightValues: nights ? [...nights] : [],
    members: litMembers.get(c).map((x) => ({ selector: x.selector, property: x.property })),
    memberCount: litMembers.get(c).length,
    designerVotes: votes.size ? [...votes.entries()].sort((a, b) => b[1] - a[1]).map(([f, n]) => `${f}(${n})`) : [],
    needsStructInDeclaration: litMembers.get(c).some((x) => x.multi) });
}

// ---------- 7. conflicts / overlaps / multi-stop / phase / decor ----------
const tokName = (lit) => (tokens.find((t) => t.default === lit) || {}).name;
const conflicts = [];
for (const [fn, { lit }] of fnBest) {
  const covered = [...litToFn].filter(([, v]) => v.has(fn)).map(([c, v]) => ({ c, n: v.get(fn) })).sort((a, b) => b.n - a.n);
  if (covered.length > 1) conflicts.push({ kind: "designer-token-covers-multiple-default-literals", designerToken: fn,
    literals: covered.map((x) => ({ literal: x.c, votes: x.n })),
    recommendation: { verdict: "SPLIT", keepTokenFor: lit,
      splitInto: covered.filter((x) => x.c !== lit).map((x) => ({ literal: x.c, newToken: tokName(x.c) })),
      why: "One token cannot hold " + covered.length + " distinct default literals without moving pixels." } });
}
const nightConflicts = tokens.filter((t) => t.nightValues.length > 1)
  .map((t) => ({ token: t.name, default: t.default, nightValues: t.nightValues, verdict: "SPLIT-NIGHT" }));
const roleOverlaps = [...litToFn].filter(([, v]) => v.size > 1)
  .map(([c, v]) => ({ literal: c, suggestedToken: tokName(c),
    designerTokens: [...v.entries()].sort((a, b) => b[1] - a[1]).map(([f, n]) => `${f}(${n})`) }));
const multiDecls = []; const seenDecl = new Set();
for (const r of defaults) if (r.colors.length > 1) {
  const k = r.sel + "|" + r.prop + "|" + r.value; if (seenDecl.has(k)) continue; seenDecl.add(k);
  multiDecls.push({ selector: r.sel, property: r.prop, value: r.value, literals: r.colors, literalTokens: r.colors.map(tokName) });
}
const defaultBySelProp = new Map();
for (const r of defaults) defaultBySelProp.set(r.sel + "|" + r.prop, r);
const phaseOverrides = phaseRecs.map((r) => {
  const b = r.sel.replace(/html\[data-daytime="night"\]/g, "").replace(/html\[data-holiday="on"\]/g, "").replace(/\s+/g, " ").trim();
  const d = defaultBySelProp.get(b + "|" + r.prop);
  return { selector: r.sel, at: r.at, property: r.prop, phaseValue: r.value, phaseLiterals: r.colors,
    overridesDefaultLiterals: d ? d.colors : null, defaultToken: d ? tokName(d.colors[0]) : null };
});
const decor = [...new Set(app.filter((r) => r.decor).map((r) => r.sel + "##" + r.decor))]
  .map((s) => { const i = s.indexOf("##"); return { selector: s.slice(0, i), why: s.slice(i + 2) }; });
const freq = {};
for (const c of litMembers.keys()) freq[c] = family(c);
function rgb(c) { let h = c.replace("#", ""); if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  if (h.length === 6) return [0,2,4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const m = c.match(/rgba?\(([^)]*)\)/); return m ? m[1].split(",").map(parseFloat) : [0,0,0]; }
function hsl(c) { const [r0, g0, b0] = rgb(c).map((v) => v / 255); const mx = Math.max(r0, g0, b0), mn = Math.min(r0, g0, b0);
  const l = (mx + mn) / 2; let h = 0, s = 0; const d = mx - mn;
  if (d) { s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = (mx === r0 ? (g0 - b0) / d + (g0 < b0 ? 6 : 0) : mx === g0 ? (b0 - r0) / d + 2 : (r0 - g0) / d + 4) * 60; }
  return [h, s, l]; }
function family(c) { if (/^rgba?/.test(c)) { const [, s, l] = hsl(c); return l > 0.85 ? "white-wash" : s < 0.25 && l < 0.4 ? "shadow-ink" : "warm-shadow"; }
  const [h, s, l] = hsl(c);
  if (l >= 0.96 && s < 0.08) return "pure-white"; if (l >= 0.9) return s < 0.08 ? "near-white" : "cream";
  if (l >= 0.78) { if (s < 0.15) return "sand"; if (h >= 60 && h < 165) return "green-pale"; if (h >= 165 && h < 260) return "blue-pale"; return "cream-deep"; }
  if (l < 0.35) { if (h >= 60 && h <= 160 && s > 0.3) return "deep-green";
    if (h >= 165 && h < 260 && s > 0.15) return "deep-blue";
    if (h >= 260 && h < 340 && s > 0.15) return "deep-violet";
    return s > 0.35 && (h < 30 || h > 340) ? "deep-red" : "brown-ink"; }
  if (h >= 60 && h < 165) return "green"; if (h >= 165 && h < 260) return "blue"; if (h >= 30 && h < 60) return "gold";
  if (h < 30 || h >= 340) return s > 0.35 ? "red-pink" : "warm-brown"; if (h >= 260 && h < 340) return "violet"; return "other"; }
const coarse = (f) => f.replace(/^(deep-|green-|blue-|cream-)/, (m) => m);
const famCount = {}; for (const c of litMembers.keys()) { const f = family(c); famCount[f] = (famCount[f] || 0) + 1; }
// coarse family for divergence checks: merge a hue with its deep/pale variants
const hue = (f) => ({ blue: "blue", "deep-blue": "blue", "blue-pale": "blue", green: "green", "deep-green": "green",
  "green-pale": "green", cream: "cream", "cream-deep": "cream", "near-white": "cream", "pure-white": "white",
  "white-wash": "white", gold: "gold", sand: "gold", "warm-brown": "gold", "red-pink": "red", "deep-red": "red",
  "warm-shadow": "shadow", "shadow-ink": "shadow" }[f] || f);
const section = (sel) => {
  if (/brand|logo|today-chip|today-/.test(sel)) return "header";
  if (/game-panel|panel-shine|view-switcher|view-tab/.test(sel)) return "panel";
  if (/calendar-card|calendar-head|progress|calendar-tip|tip-cube|period-/.test(sel)) return "calendar-card";
  if (/day-cell|day-number|day-dot|day-add|task-pill|task-count|today-pin|day-tasks|day-|is-outside|is-today|is-selected|is-weekend|month-grid|weekday-name/.test(sel)) return "month";
  if (/week-/.test(sel)) return "week";
  if (/mini-|months-grid|year-grid|year-jump/.test(sel)) return "year";
  if (/panel-footer|page-footer|save-note|pixel-signature|save-dot/.test(sel)) return "footer";
  if (/dialog|day-summary|move-tomorrow|task-item|task-check|task-text|task-meta|task-action|task-edit|task-select|task-date|task-time|task-number|empty-state|add-form|add-btn|task-input|delete-confirm|repeat-|chip-btn|series-|heat-|toggle-/.test(sel)) return "dialog";
  if (/search/.test(sel)) return "search";
  if (/settings|sync-|danger-btn|perf-report/.test(sel)) return "settings";
  if (/toast/.test(sel)) return "toast";
  if (/update-/.test(sel)) return "update-bar";
  if (/quick-add/.test(sel)) return "quick-add";
  if (/focus-visible|selection|skip-link/.test(sel)) return "global";
  return "other";
}

const out = {
  meta: {
    files: [APP, SKIN],
    scope: "default (light/day) surface rules only; decor and phase blocks excluded from the token set (phase reported separately).",
    defaultSurfaceDeclarations: defaults.length,
    defaultSurfaceLiteralOccurrences: defaults.reduce((a, r) => a + r.colors.length, 0),
    defaultSurfaceDistinctValues: litMembers.size,
    minimumTokensForPixelExactDefault: tokens.length,
    designerTokenCountSURFACE: 26,
    sourceBreakdown: tokens.reduce((a, t) => (a[t.sourceDetail || t.source] = (a[t.sourceDetail || t.source] || 0) + 1, a), {}),
    familyBreakdown: famCount,
    conflictCount: conflicts.length,
    nightConflictCount: nightConflicts.length,
    roleOverlapCount: roleOverlaps.length,
    decorExcludedSelectorCount: decor.length,
    multiColorDeclarationCount: multiDecls.length,
    phaseOverrideCount: phaseOverrides.length,
    nightTextColorOverrideCount: phaseOverrides.filter((p) => p.property === "color" && /data-daytime="night"/.test(p.selector)).length,
  },
  tokens: tokens.sort((a, b) => b.memberCount - a.memberCount).map((t) => ({ ...t, section: section(t.members[0].selector), family: family(t.default) })),
  conflicts: conflicts.map((c) => ({ ...c, familiesDiverge: [...new Set(c.literals.map((l) => hue(family(l.literal))))].length > 1,
    families: [...new Set(c.literals.map((l) => family(l.literal)))],
    semanticSplit: null })),
  nightConflicts, roleOverlaps,
  multiColorDeclarations: multiDecls, phaseOverrides, unassigned: [], decorSelectors: decor,
};
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log("distinct default surface values:", litMembers.size);
console.log("minimum tokens for diff=0:", tokens.length, JSON.stringify(out.meta.sourceBreakdown));
console.log("conflicts:", conflicts.length, "night:", nightConflicts.length, "overlaps:", roleOverlaps.length,
  "multiDecls:", multiDecls.length, "phaseOverrides:", phaseOverrides.length, "decor:", decor.length);
