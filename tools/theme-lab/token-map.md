# token-map — surface literal → `--fn-*` token

Enabling step of the themes wave: every hardcoded surface colour in `styles.css` mapped to a
`--fn-*` custom property **without moving a pixel** in the default theme.
Data: [`token-map.json`](./token-map.json). Reference taxonomy: the SURFACE section of
[`forest-night.css`](./forest-night.css) (`html[data-theme="forest-night"]`), token list in
[`blockers.md`](./blockers.md), values in `forest-night.json`.

## Bottom line

| metric | value |
| --- | ---: |
| Default (day) surface literal **occurrences** | **427** |
| Distinct default surface values | **218** |
| **Minimum tokens for diff = 0** | **218** |
| Designer's SURFACE tokens | 26 |
| Conflicts (designer token merges distinct literals) | **19** |
| Night-only conflicts (members diverge at night) | 12 |
| Role overlaps (one literal, several designer roles) | 7 |
| Multi-stop declarations (gradient / shadow lists) | 36 |
| Decor selectors excluded | 24 |
| Phase overrides (reported, not tokenised) | 92, of them 52 night text |

**diff = 0 needs 218 tokens, not 26.** The designer's 26-token taxonomy is a
*role* map, deliberately coarser than the pixels: it groups creams / greys / greens that the current
CSS renders as *different* values. Adopting 26 verbatim moves pixels in 19 roles.
Two legitimate paths:

1. **Pixel-exact now (this wave):** ship 218 tokens — 20 named exactly as the designer's, 56 as
   `--fn-<designer-stem>-<hash>` siblings, 6 reusing existing `:root` palette vars, 136 new. Default values
   reproduce every current literal byte-for-byte.
2. **Designer's 26 later:** an intentional *visual* collapse of the near-duplicates, reviewed by eye.
   That is a design decision, not a refactor.

### Designer `--fn-*` names kept verbatim (each pinned to one literal only)

For every name below the designer's *dominant* literal is the literal shown; the name is reused as-is.
Names that also appear in the conflicts section are the ones the designer merged over several literals —
there, only this dominant literal keeps the name.

- `--fn-card` = `#fffdf7` (18 members)
- `--fn-btn-top` = `#b9f397` (10 members)
- `--fn-btn-ink` = `#17310f` (8 members)
- `--fn-border-soft` = `#d8c294` (6 members)
- `--fn-border` = `#d9bf86` (6 members)
- `--fn-card-alt` = `#fffef9` (6 members)
- `--fn-panel-2` = `#f4e6c5` (5 members)
- `--fn-inset` = `#f0e4c7` (4 members)
- `--fn-btn-bottom` = `#4d9b35` (3 members)
- `--fn-panel` = `#fbf0d5` (3 members)
- `--fn-green-ink` = `#315922` (2 members)
- `--fn-pill-done-ink` = `#756752` (2 members)
- `--fn-dash` = `#d2b886` (2 members)
- `--fn-track` = `#e5d2a9` (2 members)
- `--fn-pill-srs` = `#eaf2ff` (2 members)
- `--fn-scrim` = `rgba(30, 46, 28, 0.58)` (2 members)
- `--fn-pill-srs-ink` = `#33557a` (1 member)
- `--fn-pill-ink` = `#355c28` (1 member)
- `--fn-gold-ink` = `#6b4a15` (1 member)
- `--fn-pill` = `#edfadd` (1 member)
- `--fn-pill-done` = `#eee8db` (1 member)
- `--fn-card-out` = `#f1e7d0` (1 member)
- `--fn-dim` = `rgba(58, 41, 27, 0.18)` (1 member)

### Existing `:root` palette variables reused for surface literals



## Reproduction

Скрипт: `tools/theme-lab/build-token-map.js` (ноль зависимостей). Запускать из корня репозитория
на **исходном** `styles.css` (генератор останавливается, если файл уже токенизирован):

```
node tools/theme-lab/build-token-map.js   # печатает счётчики, пишет tools/theme-lab/token-map.json
```

Шаги:

1. Strip `/* … */` comments (replaced with spaces, line count kept).
2. Parse into rules with an at-rule stack (`@media`/`@supports`/`@layer`/`@container` nested; `@keyframes`/`@font-face`/`@property` skipped).
3. Keep colour declarations: `background`, `-color`, `-image`, `color`, `border*`, `fill`, `stroke`, `box-shadow`, `outline*`, `text-shadow`, `scrollbar-color`, `filter`, plus rule-scoped `--btn-top`/`--btn-bottom`.
4. Extract `#hex` (3/6-digit, expanded) and `rgba()/rgb()` literals. `:root` custom props are the existing palette, not surfaces.
5. Classify each (selector, property): **decor** (drawing, excluded), **phase** (`data-daytime`/`data-holiday`/`prefers-color-scheme`, reported separately), else **default surface**.
6. Index the skin: for each `(baseSelector, property)` collect the `--fn-*` names it assigns, pairing them positionally with the app's literals when token counts match. `border`/`border-color` and `background`/`background-color` normalised.
7. One token per distinct default literal (a lower bound, and achievable → minimal). Name = existing palette var if the value already is one; else the designer `--fn-*` when the designer's dominant literal is this value; else `--fn-<stem>-<hash>`.
8. Conflicts = designer tokens whose literal set has more than one member.

Скин-эталон (`preview/theme-lab/forest-night.css`) лежит вне git: без него карта строится
по одному литералу на токен, а колонка «источник дизайнера» просто пустая.

## The rule for the implementer

Replace each default-surface literal with its token **only where that exact (selector, property)
appears in the token’s `members` list**. Два следствия, обязательных для diff = 0:

- A literal ≤ 2 bytes different from its neighbour is a **different token** here; do not hand-merge.
- A token that also appears in a **phase** block must keep the phase override — the default token
  value is the day value, and `phaseOverrides` in the JSON records what each night rule shadows.

Кодмод, выполняющий эту замену: `tools/theme-lab/tokenize.js --dry|--write`.

## Conflicts — split to keep pixels identical

Every conflict below is a designer token that currently covers **more than one** default literal.
Adopting the designer token unchanged would repaint that role in the new value. Verdict for all of
them: **split**. The right-hand column shows the token each literal gets in `token-map.json`
(generated names are hashes; rename freely — the identity that matters is one literal = one token).

### `--fn-card` — 14 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#fffdf7` | 15 | cream | keeps `--fn-card` |
| `#fff8e7` | 5 | cream | → `--paper` |
| `#fff6d7` | 5 | cream | → `--fn-btn-top-soft` |
| `#fffbf1` | 5 | cream | → `--fn-cell` |
| `rgba(255, 255, 255, 0.8)` | 1 | white-wash | → `--fn-card-ffffffcc` |
| `#ffefc9` | 1 | cream-deep | → `--fn-card-ffefc9` |
| `rgba(255, 255, 255, 0.65)` | 1 | white-wash | → `--fn-card-ffffffa6` |
| `#fff7e3` | 1 | cream | → `--fn-card-fff7e3` |
| `#fff2ce` | 1 | cream | → `--fn-card-fff2ce` |
| `#fbecc9` | 1 | cream-deep | → `--fn-card-fbecc9` |
| `#fff4d6` | 1 | cream | → `--fn-card-fff4d6` |
| `#fff4dc` | 1 | cream | → `--fn-card-fff4dc` |
| `#fff0ea` | 1 | cream | → `--fn-card-fff0ea` |
| `rgba(255, 255, 255, 0.08)` | 1 | white-wash | → `--fn-card-ffffff14` |

**Verdict: SPLIT.** Keep `--fn-card` on `#fffdf7` (dominant, 15 members); give the other 13 literals sibling tokens. The literals are **not all one colour family** (family column above), so the designer token is doing double duty across different roles — the split is semantic.
Also carries three `rgba(255,255,255,…)` text-halo / inner-gloss values and a `rgba(255,255,255,0.08)` faint highlight — those are draws, not the card surface; keep them separate even from the cream siblings.

### `--fn-panel-2` — 10 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#f4e6c5` | 5 | cream-deep | keeps `--fn-panel-2` |
| `#edddb9` | 4 | cream-deep | → `--fn-bevel-bottom` |
| `#f4e2b7` | 2 | cream-deep | → `--fn-btn-face` |
| `#f2e3bf` | 2 | cream-deep | → `--paper-deep` |
| `#e7d1a3` | 1 | gold | → `--fn-panel-2-e7d1a3` |
| `#fffef9` | 1 | cream | → `--fn-card-alt` |
| `#f7e6ba` | 1 | cream-deep | → `--fn-panel-2-f7e6ba` |
| `#f7ecd2` | 1 | cream-deep | → `--fn-panel-2-f7ecd2` |
| `#f1e3c6` | 1 | cream-deep | → `--fn-panel-2-f1e3c6` |
| `#1f2a1b` | 1 | brown-ink | → `--fn-panel-2-1f2a1b` |

**Verdict: SPLIT.** Keep `--fn-panel-2` on `#f4e6c5` (dominant, 5 members); give the other 9 literals sibling tokens. The literals are **not all one colour family** (family column above), so the designer token is doing double duty across different roles — the split is semantic.
Also carries `#1f2a1b` — the `.perf-report` background, a *dark* ink that belongs to a different role than the cream bevels.

### `--fn-card-alt` — 8 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#fffef9` | 4 | cream | keeps `--fn-card-alt` |
| `#ffffff` | 4 | pure-white | → `--fn-card-alt-ffffff` |
| `#fff6e5` | 2 | cream | → `--fn-card-alt-fff6e5` |
| `#fffef7` | 2 | cream | → `--fn-card-alt-fffef7` |
| `#fffdf7` | 2 | cream | → `--fn-card` |
| `#fffdf4` | 1 | cream | → `--fn-card-alt-fffdf4` |
| `#edddb9` | 1 | cream-deep | → `--fn-bevel-bottom` |
| `#f0e9da` | 1 | cream-deep | → `--fn-card-alt-f0e9da` |

**Verdict: SPLIT.** Keep `--fn-card-alt` on `#fffef9` (dominant, 4 members); give the other 7 literals sibling tokens. The literals are **not all one colour family** (family column above), so the designer token is doing double duty across different roles — the split is semantic.

### `--fn-border-soft` — 4 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#d8c294` | 2 | gold | keeps `--fn-border-soft` |
| `#d9bf86` | 1 | gold | → `--fn-border` |
| `#b79a63` | 1 | gold | → `--fn-scroll-thumb` |
| `#d8c49a` | 1 | gold | → `--fn-border-soft-2` |

**Verdict: SPLIT.** Keep `--fn-border-soft` on `#d8c294` (dominant, 2 members); give the other 3 literals sibling tokens. All literals sit in one colour family, so a skin recolours the siblings together and still reads one role; the split is anti-drift only.

### `--fn-dash` — 4 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#d2b886` | 2 | gold | keeps `--fn-dash` |
| `#e0cca4` | 1 | gold | → `--fn-dash-e0cca4` |
| `#e2cfa8` | 1 | gold | → `--fn-dash-e2cfa8` |
| `#d8b39f` | 1 | red-pink | → `--fn-dash-d8b39f` |

**Verdict: SPLIT.** Keep `--fn-dash` on `#d2b886` (dominant, 2 members); give the other 3 literals sibling tokens. The literals are **not all one colour family** (family column above), so the designer token is doing double duty across different roles — the split is semantic.

### `--fn-pill-done-ink` — 4 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#756752` | 2 | gold | keeps `--fn-pill-done-ink` |
| `#c2b79f` | 2 | gold | → `--fn-pill-done-ink-c2b79f` |
| `#b1a58f` | 1 | gold | → `--fn-pill-done-ink-b1a58f` |
| `#6b5432` | 1 | brown-ink | → `--fn-weekday-ink` |

**Verdict: SPLIT.** Keep `--fn-pill-done-ink` on `#756752` (dominant, 2 members); give the other 3 literals sibling tokens. The literals are **not all one colour family** (family column above), so the designer token is doing double duty across different roles — the split is semantic.
**Semantic split:** `#756752` is the done-pill text, the `#c2b79f`/`#b1a58f` pair are the done dot/cube fills, and `#6b5432` is the generic weekday/heading ink that the designer folded in here.

### `--fn-pill-srs` — 4 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#ffd9cf` | 3 | cream | → `--fn-pill-danger` |
| `#eaf2ff` | 2 | cream | keeps `--fn-pill-srs` |
| `#e8f2ff` | 1 | cream | → `--fn-pill-srs-e8f2ff` |
| `#f4f9ff` | 1 | cream | → `--fn-pill-srs-f4f9ff` |

**Verdict: SPLIT.** Keep `--fn-pill-srs` on `#eaf2ff` (dominant, 2 members); give the other 3 literals sibling tokens. All literals sit in one colour family, so a skin recolours the siblings together and still reads one role; the split is anti-drift only.
**Semantic split, not drift:** `#ffd9cf` is the *danger red tint* (`.danger-btn`, `.delete-confirm-btn.is-danger`, `.task-action.delete:hover`) while `#eaf2ff`/`#e8f2ff`/`#f4f9ff` are the *series/Google blue tint*. One designer token cannot be both red and blue: keep `--fn-pill-srs` on the blues and give the red a `--fn-pill-danger`.

### `--fn-gold-ink` — 3 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#6b4a15` | 1 | brown-ink | keeps `--fn-gold-ink` |
| `#6d4c14` | 1 | brown-ink | → `--fn-gold-ink-6d4c14` |
| `#5f4517` | 1 | brown-ink | → `--fn-gold-ink-5f4517` |

**Verdict: SPLIT.** Keep `--fn-gold-ink` on `#6b4a15` (dominant, 1 member); give the other 2 literals sibling tokens. All literals sit in one colour family, so a skin recolours the siblings together and still reads one role; the split is anti-drift only.

### `--fn-btn-top` — 3 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#b9f397` | 10 | green | keeps `--fn-btn-top` |
| `#a8eb87` | 2 | green | → `--fn-btn-top-a8eb87` |
| `#b2ef91` | 1 | green | → `--fn-btn-top-b2ef91` |

**Verdict: SPLIT.** Keep `--fn-btn-top` on `#b9f397` (dominant, 10 members); give the other 2 literals sibling tokens. All literals sit in one colour family, so a skin recolours the siblings together and still reads one role; the split is anti-drift only.

### `--fn-btn-ink` — 3 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#17310f` | 6 | deep-green | keeps `--fn-btn-ink` |
| `#1f4614` | 4 | deep-green | → `--fn-tick-ink` |
| `#172f10` | 1 | deep-green | → `--fn-btn-ink-172f10` |

**Verdict: SPLIT.** Keep `--fn-btn-ink` on `#17310f` (dominant, 6 members); give the other 2 literals sibling tokens. All literals sit in one colour family, so a skin recolours the siblings together and still reads one role; the split is anti-drift only.

### `--fn-header-ink` — 3 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#17310f` | 1 | deep-green | keeps `--fn-header-ink` |
| `#172f10` | 1 | deep-green | → `--fn-btn-ink-172f10` |
| `#1c3d12` | 1 | deep-green | → `--fn-header-ink-1c3d12` |

**Verdict: SPLIT.** Keep `--fn-header-ink` on `#17310f` (dominant, 1 member); give the other 2 literals sibling tokens. All literals sit in one colour family, so a skin recolours the siblings together and still reads one role; the split is anti-drift only.

### `--fn-border` — 3 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#d9bf86` | 2 | gold | keeps `--fn-border` |
| `#b79a63` | 2 | gold | → `--fn-scroll-thumb` |
| `#d99a8b` | 1 | red-pink | → `--fn-border-d99a8b` |

**Verdict: SPLIT.** Keep `--fn-border` on `#d9bf86` (dominant, 2 members); give the other 2 literals sibling tokens. The literals are **not all one colour family** (family column above), so the designer token is doing double duty across different roles — the split is semantic.
**Semantic split:** `#d9bf86`/`#b79a63` are the shared field/cell borders, but `#d99a8b` is the *danger button* border (`.danger-btn`). Keep the red under a danger name.

### `--fn-card-out` — 3 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#f1e7d0` | 1 | cream-deep | keeps `--fn-card-out` |
| `#e4d5b5` | 1 | cream-deep | → `--fn-card-out-e4d5b5` |
| `#faf3e2` | 1 | cream | → `--fn-card-out-faf3e2` |

**Verdict: SPLIT.** Keep `--fn-card-out` on `#f1e7d0` (dominant, 1 member); give the other 2 literals sibling tokens. All literals sit in one colour family, so a skin recolours the siblings together and still reads one role; the split is anti-drift only.
`#f1e7d0`/`#e4d5b5` are the same outside cell's background and bevel; `#faf3e2` is its hover. Keep the two outside colours as siblings.

### `--fn-pill-srs-ink` — 3 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#33557a` | 1 | deep-blue | keeps `--fn-pill-srs-ink` |
| `#3f6590` | 1 | blue | → `--fn-pill-srs-ink-3f6590` |
| `#245d96` | 1 | blue | → `--fn-pill-srs-ink-245d96` |

**Verdict: SPLIT.** Keep `--fn-pill-srs-ink` on `#33557a` (dominant, 1 member); give the other 2 literals sibling tokens. All literals sit in one colour family, so a skin recolours the siblings together and still reads one role; the split is anti-drift only.

### `--fn-dim` — 2 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `rgba(58, 41, 27, 0.18)` | 1 | warm-shadow | keeps `--fn-dim` |
| `rgba(87, 62, 34, 0.18)` | 1 | warm-shadow | → `--fn-dim-573e222e` |

**Verdict: SPLIT.** Keep `--fn-dim` on `rgba(58, 41, 27, 0.18)` (dominant, 1 member); give the other 1 literals sibling tokens. All literals sit in one colour family, so a skin recolours the siblings together and still reads one role; the split is anti-drift only.

### `--fn-panel` — 2 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#fbf0d5` | 3 | cream | keeps `--fn-panel` |
| `#f5e6c1` | 1 | cream-deep | → `--fn-panel-f5e6c1` |

**Verdict: SPLIT.** Keep `--fn-panel` on `#fbf0d5` (dominant, 3 members); give the other 1 literals sibling tokens. All literals sit in one colour family, so a skin recolours the siblings together and still reads one role; the split is anti-drift only.
**Visible edge:** `#fbf0d5` is the main panel, `#f5e6c1` the calendar card nested inside it — today that boundary is a real pixel step.

### `--fn-pill` — 2 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#edfadd` | 1 | cream | keeps `--fn-pill` |
| `#e7f7d9` | 1 | cream | → `--fn-pill-e7f7d9` |

**Verdict: SPLIT.** Keep `--fn-pill` on `#edfadd` (dominant, 1 member); give the other 1 literals sibling tokens. All literals sit in one colour family, so a skin recolours the siblings together and still reads one role; the split is anti-drift only.

### `--fn-pill-ink` — 2 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#355c28` | 1 | deep-green | keeps `--fn-pill-ink` |
| `#884c39` | 1 | red-pink | → `--fn-weekend-ink` |

**Verdict: SPLIT.** Keep `--fn-pill-ink` on `#355c28` (dominant, 1 member); give the other 1 literals sibling tokens. The literals are **not all one colour family** (family column above), so the designer token is doing double duty across different roles — the split is semantic.
**Semantic split, not drift:** `#355c28` is task-pill green text, `#884c39` is the weekend red text (`.week-day.is-weekend .week-day-name`). Different roles.

### `--fn-inset` — 2 distinct default literals → **SPLIT**

| literal | votes | family | assignment |
| --- | ---: | --- | --- |
| `#f0e4c7` | 4 | cream-deep | keeps `--fn-inset` |
| `#eee2c8` | 3 | cream-deep | → `--fn-inset-eee2c8` |

**Verdict: SPLIT.** Keep `--fn-inset` on `#f0e4c7` (dominant, 4 members); give the other 1 literals sibling tokens. All literals sit in one colour family, so a skin recolours the siblings together and still reads one role; the split is anti-drift only.

## Night-only conflicts

- `--fn-btn-top` (`#b9f397`): members take different night values (`rgba(255, 248, 231, 0.08)`, `#43506e`, `#b9f397`) → **SPLIT-NIGHT**, or let the skin own night wholesale.
- `--fn-btn-top-soft` (`#fff6d7`): members take different night values (`#0b1207`, `#465c39`, `#120c05`, `#f2e6c8`, `#b39c6d`, `#070b16`, `#fbf1d6`, `#c3ab78`, `#f2e4c2`) → **SPLIT-NIGHT**, or let the skin own night wholesale.
- `--fn-border` (`#d9bf86`): members take different night values (`#120c05`, `#f2e6c8`, `#b39c6d`, `#070b16`, `#fbf1d6`, `#c3ab78`) → **SPLIT-NIGHT**, or let the skin own night wholesale.
- `--fn-scroll-thumb` (`#b79a63`): members take different night values (`#120c05`, `#f2e6c8`, `#b39c6d`) → **SPLIT-NIGHT**, or let the skin own night wholesale.
- `--fn-strong-ink` (`#3a2918`): members take different night values (`#2f2113`, `#f2e8d5`) → **SPLIT-NIGHT**, or let the skin own night wholesale.
- `--fn-weekday-ink` (`#6b5432`): members take different night values (`#2a1c0b`, `#402f1a`) → **SPLIT-NIGHT**, or let the skin own night wholesale.
- `--fn-pill-done-ink` (`#756752`): members take different night values (`#3a2f22`, `#4a3b26`) → **SPLIT-NIGHT**, or let the skin own night wholesale.
- `--fn-weekend-ink` (`#884c39`): members take different night values (`#5a1c10`, `#4a2018`) → **SPLIT-NIGHT**, or let the skin own night wholesale.
- `--fn-cde6b4` (`#cde6b4`): members take different night values (`rgba(58, 41, 27, 0.8)`, `#eaffe0`, `#7fae5f`) → **SPLIT-NIGHT**, or let the skin own night wholesale.
- `--fn-f6b39b` (`#f6b39b`): members take different night values (`#6b3a2a`, `#f6b39b`) → **SPLIT-NIGHT**, or let the skin own night wholesale.
- `--fn-faffec` (`#faffec`): members take different night values (`rgba(58, 41, 27, 0.8)`, `#eaffe0`, `#7fae5f`) → **SPLIT-NIGHT**, or let the skin own night wholesale.
- `--fn-3a291bcc` (`rgba(58, 41, 27, 0.8)`): members take different night values (`rgba(58, 41, 27, 0.8)`, `#eaffe0`, `#7fae5f`) → **SPLIT-NIGHT**, or let the skin own night wholesale.

## Role overlaps — do NOT split

- `#17310f` → suggested `--fn-btn-ink`; designer roles: --fn-btn-ink(6), --fn-header-ink(1). Same default pixel, several roles → **one token is correct** (do not split).
- `#d9bf86` → suggested `--fn-border`; designer roles: --fn-border(2), --fn-border-soft(1). Same default pixel, several roles → **one token is correct** (do not split).
- `#edddb9` → suggested `--fn-bevel-bottom`; designer roles: --fn-panel-2(4), --fn-card-alt(1). Same default pixel, several roles → **one token is correct** (do not split).
- `#fffef9` → suggested `--fn-card-alt`; designer roles: --fn-card-alt(4), --fn-panel-2(1). Same default pixel, several roles → **one token is correct** (do not split).
- `#172f10` → suggested `--fn-btn-ink-172f10`; designer roles: --fn-btn-ink(1), --fn-header-ink(1). Same default pixel, several roles → **one token is correct** (do not split).
- `#b79a63` → suggested `--fn-scroll-thumb`; designer roles: --fn-border(2), --fn-border-soft(1). Same default pixel, several roles → **one token is correct** (do not split).
- `#fffdf7` → suggested `--fn-card`; designer roles: --fn-card(15), --fn-card-alt(2). Same default pixel, several roles → **one token is correct** (do not split).

## Night overrides (input for deriving night tokens)

91 night-scoped declarations override default surfaces; 52 are `color` text overrides
(the "~90 overrides" of `blockers.md`; 14 of them the `#2a1c0b` "darken text under the multiply layer" set).
Top night text literals:

| night literal | rules |
| --- | ---: |
| `#2a1c0b` | 14 |
| `#1f3a12` | 6 |
| `#f2e8d5` | 5 |
| `#fff8e7` | 4 |
| `#5a1c10` | 4 |
| `#402f1a` | 4 |
| `#2f2113` | 2 |
| `#24421a` | 2 |
| `#c9bfa8` | 2 |
| `#261b0b` | 1 |
| `#463621` | 1 |
| `#3a2f22` | 1 |
| `#1e3a5c` | 1 |
| `#4e3b1e` | 1 |
| `#4a2018` | 1 |
| `#4a3b26` | 1 |
| `#dceccb` | 1 |
| `#2a0c04` | 1 |

These are *multiply-layer compensation* values, not a palette: per `blockers.md` a skin disables the layer
and owns night wholesale, so they are reported here rather than folded into the default (diff = 0) map.

## Default surface tokens with ≥ 3 members

| token | default | family | members | section | source | semantic role |
| --- | --- | --- | ---: | --- | --- | --- |
| `--fn-card` | `#fffdf7` | cream | 18 | calendar-card | designer |  |
| `--fn-focus-ring` | `#2f7fff` | blue | 12 | global | new | focus-ring |
| `--fn-field-border` | `#b99d6b` | gold | 10 | dialog | new | field-border |
| `--fn-btn-top` | `#b9f397` | green | 10 | panel | designer |  |
| `--fn-btn-top-soft` | `#fff6d7` | cream | 9 | other | new | btn-top-soft |
| `--fn-btn-ink` | `#17310f` | deep-green | 8 | panel | designer |  |
| `--fn-muted-ink` | `#6f5a3b` | brown-ink | 7 | calendar-card | new | muted-ink |
| `--ink-faint` | `#7b6442` | gold | 7 | year | new |  |
| `--fn-border-soft` | `#d8c294` | gold | 6 | month | designer |  |
| `--fn-border` | `#d9bf86` | gold | 6 | other | designer |  |
| `--paper` | `#fff8e7` | cream | 6 | header | new |  |
| `--fn-card-alt` | `#fffef9` | cream | 6 | month | designer |  |
| `--fn-scroll-thumb` | `#b79a63` | gold | 5 | dialog | new | scroll-thumb |
| `--fn-tile-border` | `#ddc89d` | gold | 5 | month | new | tile-border |
| `--fn-bevel-bottom` | `#edddb9` | cream-deep | 5 | month | new | bevel-bottom |
| `--fn-panel-2` | `#f4e6c5` | cream-deep | 5 | dialog | designer |  |
| `--fn-cell` | `#fffbf1` | cream | 5 | month | new | cell |
| `--fn-tick-ink` | `#1f4614` | deep-green | 4 | dialog | new | tick-ink |
| `--fn-strong-ink` | `#3a2918` | brown-ink | 4 | year | new | strong-ink |
| `--fn-danger-ink` | `#8c2e24` | deep-red | 4 | dialog | new | danger-ink |
| `--fn-holiday-red` | `#9c3329` | red-pink | 4 | month | new | holiday-red |
| `--fn-inset` | `#f0e4c7` | cream-deep | 4 | dialog | designer |  |
| `--fn-card-alt-ffffff` | `#ffffff` | pure-white | 4 | dialog | new |  |
| `--fn-body-ink` | `#3f2e1d` | deep-red | 3 | dialog | new | body-ink |
| `--fn-btn-bottom` | `#4d9b35` | green | 3 | panel | designer |  |
| `--fn-series-blue` | `#5b8fc9` | blue | 3 | month | new | series-blue |
| `--fn-weekday-ink` | `#6b5432` | brown-ink | 3 | calendar-card | new | weekday-ink |
| `--fn-6f5333` | `#6f5333` | brown-ink | 3 | dialog | new |  |
| `--fn-focus-ring-green` | `#c7f0a9` | green-pale | 3 | dialog | new | focus-ring-green |
| `--fn-focus-inset` | `#e7f6d9` | cream | 3 | dialog | new | focus-inset |
| `--fn-inset-eee2c8` | `#eee2c8` | cream-deep | 3 | dialog | new |  |
| `--fn-panel` | `#fbf0d5` | cream | 3 | panel | designer |  |
| `--fn-pill-danger` | `#ffd9cf` | cream | 3 | dialog | new | pill-danger |

## Reconciliation with the numbers already measured

| set | occurrences | distinct |
| --- | ---: | ---: |
| whole `styles.css` (`#hex` + `rgb/rgba`, comments included) | 613 | 308 |
| non-decor (incl. phase) | 508 | 257 |
| non-phase (incl. decor) | 453 | 248 |
| **default surface (non-decor & non-phase) — this map** | **427** | **218** |

The prior brief ("605 occurrences / 427 non-phase / 539 surface / 312 distinct") counts differently: it
includes `:root`/`@property` palette values, `.svg-sprite`-style declarations and draws the decor line
slightly differently. The two agree on the shape (hundreds of literals, ~200 distinct in the day set)
and on the conclusion. This map's default set is the one that must be tokenised.

## Token count by section

| section | tokens |
| --- | ---: |
| month | 47 |
| dialog | 45 |
| calendar-card | 20 |
| panel | 16 |
| settings | 15 |
| header | 14 |
| year | 12 |
| other | 8 |
| quick-add | 7 |
| update-bar | 6 |
| week | 6 |
| footer | 5 |
| search | 3 |
| global | 1 |
| toast | 1 |

## Decor selectors excluded (drawings, not palette)

- `.moon` — terrain/sky drawing
- `.moon::before` — terrain/sky drawing
- `.moon::after` — terrain/sky drawing
- `.stars` — terrain/sky drawing
- `.garland svg.snowcap path` — holiday/flower drawing
- `html[data-daytime="night"] .garland svg.snowcap path` — holiday/flower drawing
- `html[data-daytime="night"] .holiday-star` — holiday badge (drawing)
- `.snowflake` — holiday/flower drawing
- `html[data-holiday="on"] .terrain-grass` — terrain/sky drawing
- `html[data-holiday="on"] .island-grass` — terrain/sky drawing
- `.sun::before` — terrain/sky drawing
- `.sun::after` — terrain/sky drawing
- `.cloud` — terrain/sky drawing
- `.cloud i` — terrain/sky drawing
- `.island-grass` — terrain/sky drawing
- `.island-dirt` — terrain/sky drawing
- `.terrain-grass` — terrain/sky drawing
- `.terrain-dirt` — terrain/sky drawing
- `.pixel-flower` — terrain/sky drawing
- `.pixel-flower::before` — terrain/sky drawing
- `.pixel-mushroom` — terrain/sky drawing
- `.pixel-mushroom::before` — terrain/sky drawing
- `.footer-flowers span` — holiday/flower drawing
- `.holiday-star` — holiday badge (drawing)

## Unassigned literals

None: every default-surface literal got a token. 36 declarations hold 2+ literals
(gradients, shadow stop-lists); their *stops* are tokenised while the declaration geometry stays literal.
Full list under `multiColorDeclarations` in the JSON.

## Three riskiest roles

1. **`--fn-card`** — designer maps it to 14 different default literals (`#fffdf7 #fff8e7 #fffbf1 #fff6d7` …), from day cells to
   input fields to text-shadows. Splitting is unavoidable for diff = 0 and touches 50 declarations across 49 (selector, property) pairs.
2. **`--fn-panel-2`** — 10 literals: view-switcher, pixel-button face, day-cell bottom bevel, dialog close,
   ghost buttons. They read as "one sunken bevel" but are 10 ink levels.
3. **`--fn-card-alt` / `--fn-panel`** — 8 / 2 literals: `#fffef9` (inner top highlight) vs `#ffffff` (hover) vs
   `#fff6e5` (weekend) vs `#f0e9da` (done) are all "lighter than card" yet distinct; `--fn-panel` merges the
   main panel `#fbf0d5` with the calendar card `#f5e6c1` — a visible hard edge today.
