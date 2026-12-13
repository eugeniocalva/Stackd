# Goals rows: today's tick, % in the bar, rollover lines (1.4.0, GR)

Owner request, 2026-12-13 (iPhone screenshots of Goals next to MoneyStats):
show how far into the month we are on each budget bar, and make it clear
which budgets roll over and which reset every month. Comment tag
`// 1.4.0 (GR-N)`.

## Decisions (owner, 2026-12-13)

| # | Decision |
|---|----------|
| D1 | The small usage ring at the right of each row is removed. |
| D2 | The bar is **24 px** tall and carries the usage % inside its filled part. |
| D3 | A tick marks **today** on the bar, current month only (no dates under the bar). |
| D4 | Rollover budgets get a ↻ icon after the name and a third line: "€275.00 + €75.00 carried over" (or "Rollover · nothing carried yet"). Monthly budgets get nothing (R3). It replaces the "+€75.00 rollover" chip. |
| D5 | Goals only. The Home Budgets widget is unchanged. |

Mock-ups compared: today line T1 (line + dates), T2 (line only), T3 (line +
pace text); rollover R1 (chip on rollover rows), R2 (chip on both), R3
(icon + carried line). The owner chose T2's tick on a new taller bar and R3.

## Rules (assistant)

- **GR-1 % label.** Text = `Store.formatPercent(used)` (the real usage, 117%
  when over). It sits inside the fill at its right end, in the card colour
  (white on the black/red fill in light mode, dark on the white/red fill in
  dark mode). If it would touch today's tick it moves to the left of the tick;
  if it does not fit inside the fill it sits just outside, right of the fill,
  in the secondary text colour (0%, 5%…). A limit that is not positive shows
  no label (as before, "—" was the ring's text). Placed by
  `BudgetView._layoutBars(root)` after every render and on resize — it needs
  measured widths.
- **GR-2 Today's tick.** Only when the viewed month is the current month;
  position = today's day / days in the month. 2 px line, 4 px above and below
  the bar, with a ring in the card colour so it reads over the fill.
  Decorative (`aria-hidden`); the amounts are in the row text.
- **GR-3 Rows without a limit** keep their empty bar at the same 24 px, no
  tick and no label.
- **GR-4 Rollover line.** `budget.carriedIn` "{base} + {amount} carried over"
  (surplus, tertiary colour) / `budget.carriedOut` "{base} − {amount} carried
  over" (deficit, expense colour); `budget.rolloverNone` when nothing is
  carried (cents). `base` is the month's own limit (`allocated`). The ↻ icon
  carries `budget.rolloverAria` for screen readers. Only `isCumulative`
  budgets in force this month.
- **GR-5** The entry animation moves from the ring to the bar (the fill grows
  from 0 on a Goals entry render; none under reduced motion).

## Implementation

1. `views.js` BudgetView row markup (GR-1…4), `_layoutBars`, resize
   listener removed in `destroy()`; `_rowRing` and the ring CSS removed.
2. `components.css`: `.bdg-bar`, `.bdg-bar-fill`, `.bdg-bar-label`,
   `.bdg-bar-today`, `.bdg-rollover-line`.
3. i18n ×5: `budget.carriedIn`, `budget.carriedOut`, `budget.rolloverNone`,
   `budget.rolloverAria`; `budget.rolloverBadge` removed.
4. Tests: update `ringChart.test.js`, `budgetOverspendDisplay.test.js`,
   `budgetSpendExclusions.test.js`; new e2e `goals_rows.spec.js` (tick only in
   the current month, label inside / outside / left of the tick, rollover line).

## As built (2026-12-13)

- `BudgetView._barHtml(pct, color, label, todayPct)` writes the bar
  (`.bdg-bar[aria-hidden]` > `.bdg-bar-fill`, `.bdg-bar-label`,
  `.bdg-bar-today`); `_layoutBars(root)` places the labels after every list
  render and on `resize` (listener removed in `destroy()`). `_rowRing` and the
  UX-7 ring CSS are deleted.
- The tick position is `Store._todayYMD()`'s day over the viewed month's days.
- Rollover rows: `.bdg-rollover-icon` (↻ `repeat`, added to `EMERGENCY_ICONS`)
  + `.bdg-rollover-line` (`.is-deficit` for a negative carry). Cumulative =
  `isCumulative && startDate`, the same test as `getBudgetForMonth`.
- A non-positive limit shows no % (the ring showed "—").
- Tests: `ringChart.test.js` (bar, tick, other month), `budgetOverspendDisplay`
  and `budgetSpendExclusions` follow the new markup; `goals_rows.spec.js`
  checks the label inside / left of the tick / outside, the 24 px height, the
  tick position, the rollover lines and no tick in November.
