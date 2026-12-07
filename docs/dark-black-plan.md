# Dark theme on black (1.4.0)

Status: **built 2026-12-07, waiting for the owner's OK on the screenshots.** Comment tag `// 1.4.0 (DB-N)`.

## 1. Why

The launch screen is now pure black (`docs/launch-screen-plan.md`). The app's
dark theme is navy (`#0b0f19` page, `#161e2e` cards, slate greys with a blue
tint). The owner wants the dark theme on black, as Trade Republic does.

Trade Republic's dark palette, measured on the owner's screenshots (2026-12-07):

| Part | Colour |
|---|---|
| Page and full-screen sheets | `#000000` |
| Tiles (Preferiti, Carta, Interessi…) | `#0f0f0f` |
| Chips (Conto titoli / Reddito fisso) | `#1e1e1f` |
| Secondary text | `#585a5f` (about 3:1 on black: below the 4.5:1 text minimum, so we don't copy it) |
| Pill buttons | `#e9e9e9`, black text |

Three card greys were mocked up in the real app (Home, History, Analytics,
Others) next to today's navy: A `#0f0f0f` (Trade Republic), B `#161616`,
C `#1c1c1e` (iOS). A sheet was shown on the card grey and on black.

## 2. Decisions (owner, 2026-12-07)

| # | Question | Decision |
|---|---|---|
| D1 | Card colour | **B · soft grey `#161616`**. Close to Trade Republic, but our screens are built from cards, so they stay clearly visible |
| D2 | Sheets | **On the card grey** (as today: `.modal-content` uses `--bg-surface`) |
| D3 | Grey text and lines | **Neutral greys**, no blue tint |
| D4 | Phone widgets in dark mode | **The new card grey**, like Apple's and Google's own dark widgets (not black) |

Unchanged:
- **Light theme.** Not touched.
- **Accent and amount colours.** The accent sky blue, the income green, expense red, warning amber and transfer blue all stay.
- **The web build.** It follows the same CSS tokens.

## 3. The dark palette

| Token (`variables.css`) | Today | New |
|---|---|---|
| `--bg-base` (page) | `#0b0f19` | `#000000` |
| `--bg-surface` (cards, sheets) | `#161e2e` | `#161616` |
| `--bg-surface-elevated` | `rgba(22,30,46,.85)` | `rgba(22,22,22,.85)` |
| `--bg-surface-sunken` (inputs, inner tiles) | `#111827` | `#0c0c0c` |
| `--bg-surface-dim` (pills, chips) | `#1f293d` | `#262626` |
| `--text-primary` | `#f8fafc` | `#f5f5f5` |
| `--text-secondary` | `#94a3b8` | `#a1a1aa` |
| `--text-tertiary` | `#64748b` | `#8a8a93` |
| `--text-placeholder` | `#475569` | `#6b6b73` |
| `--color-primary` / `-dim` / `-bg` | `#f8fafc` / `#e2e8f0` / `#1f293d` | `#f5f5f5` / `#e4e4e7` / `#262626` |
| `--text-on-primary` | `#0b0f19` | `#000000` |
| `--color-balance-val` / `-bg` | `#f8fafc` / `#161e2e` | `#f5f5f5` / `#161616` |
| `--glass-bg` (bottom bar) | `rgba(22,30,46,.82)` | `rgba(22,22,22,.82)` |
| `--bg-header` | `rgba(11,15,25,.85)` | `rgba(0,0,0,.85)` |
| `--color-border` | `rgba(51,65,85,.6)` | `rgba(255,255,255,.10)` |

Contrast on the new card (`#161616`) and on black:
- text: primary 16.6 : 1, secondary 7.1 : 1, tertiary 5.3 : 1, all ≥ 4.5;
- amounts: green 9.4, red 6.5, amber 10.8, transfer blue 8.5;
- every one is better than today on navy.

The account and category colours (≥ 3 : 1 on the dark card) only gain, because the card is darker.

## 4. Hard-coded colours that follow

| Where | Today → New |
|---|---|
| `src/components.js` `_themeColors()` (charts, widgets) and the expanded graph | tooltip `#161e2e`→`#161616`, its title `#94a3b8`→`#a1a1aa`, text `#f8fafc`→`#f5f5f5`, border `rgba(51,65,85,.8)`→`rgba(255,255,255,.14)`; grid `rgba(51,65,85,.5)`→`rgba(255,255,255,.08)`; ticks `#94a3b8`→`#a1a1aa`; baseline `#64748b`→`#71717a`; surface (end-dot ring, points) `#161e2e`→`#161616`; hairline `rgba(51,65,85,.4)`→`rgba(255,255,255,.06)`; legend `#f8fafc`→`#f5f5f5` |
| `src/views.js` Goals ring track | `#1f293d`→`#262626` |
| `src/widgets.js` budget ring | track `#1f293d`→`#262626`, spent arc `#94a3b8`→`#a1a1aa` |
| `src/styles/components.css` toast (dark) | `#f8fafc` on `#0b0f19` → `#f5f5f5` on `#000000` |
| `index.html` web splash (dark) | `#0b0f19`→`#000000`, title `#f5f5f5` |
| `src/store.js` | the comment on account-colour contrast names the new card |
| `ios/App/StackdWidgets/Snapshot.swift` (dark side) | bg `161E2E`→`161616`, text `F8FAFC`→`F5F5F5`, text2 and bar `94A3B8`→`A1A1AA`, track `1F293D`→`262626` |
| `plugins/stackd-widgets/.../values-night/stackd_widget_colors.xml` | the same values |

## 5. Steps

| Step | What | Files |
|---|---|---|
| DB-1 | The dark token block | `src/styles/variables.css` |
| DB-2 | Hard-coded chart, ring, toast and splash colours | `components.js`, `views.js`, `widgets.js`, `components.css`, `index.html`, `store.js` (comment) |
| DB-3 | Phone widgets, dark | `Snapshot.swift`, `stackd_widget_colors.xml` (night) |
| DB-4 | Tests: contrast test on the new surfaces; chart colour expectations; a new guard that no navy/slate hex is left in the dark theme | `categoryRing.test.js`, `homeGraphPager.test.js`, new `darkTheme.test.js` |
| DB-5 | Screenshots of the main screens in dark (Home, History, Analytics, Goals, Smart Insights, Others, a sheet, the form), full unit + e2e suites, docs (`CLAUDE.md`, "As built") | — |

Nothing is committed before the owner's OK on the screenshots; no TestFlight build unless asked.

## 6. As built (2026-12-07)

- `variables.css`: the dark block holds the §3 palette; `--color-transfer-val`
  stays `#8ab4f0` (8.5 : 1 on the new card).
- `components.js` `_themeColors()` and the expanded graph, `views.js` (Goals
  ring track), `widgets.js` (budget ring), the dark toast and the web splash
  carry the new values with a `1.4.0 (DB-2)` note. Script versions:
  store 129, components 138, widgets 127, views 132.
- Phone widgets: `Snapshot.swift` and the Android `values-night` colours. The
  iPhone widget is first compiled by the next iOS CI build.
- Tests:
  - `darkTheme.test.js` (4): the tokens, neutral greys, ≥ 4.5 : 1 for text and
    amounts on the page, cards and inner tiles, the widget colours, and a guard that no navy or slate
    surface colour is left in `src/`, `index.html` or the widget files (comments excepted);
  - `categoryRing.test.js` checks the palette on `#161616` / `#0c0c0c`;
  - `homeGraphPager.test.js` expects the new end-dot ring.
- Screenshots of Home, History, Goals, Analytics, Smart Insights, Others,
  New Log and the Filter sheet sent to the owner.
