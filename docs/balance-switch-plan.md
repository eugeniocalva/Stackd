# Analytics: the figures count when you switch Today ↔ period end (1.4.0)

Status: **built 2026-12-12, waiting for the owner's OK.** Comment tag `// 1.4.0 (CU-N)`.

## 1. Why

On the owner's iPhone (TestFlight 10402) the period-end view still said
"Upcoming total: +€3,722.33" under a balance that already holds those €3,722.33,
so the figure seemed counted twice. The owner proposed animating the switch, so
the eye sees which figures change and by how much, in both directions.

Two styles were built into the real Analytics card and recorded at true speed
(0.7 s): A counting from the old value to the new one, and B rolling each
digit. Each was shown both with all figures moving and with the big balance only.

## 2. Decisions (owner, 2026-12-12)

| # | Question | Decision |
|---|---|---|
| C1 | Style | **A · counting**: the figure runs from the old value to the new one |
| C2 | What moves | **All figures that change**: the big balance, the Net change (its colour turns with its sign) and the % pill. Previous never changes |
| C3 | Duration | **0.7 s**, easing out. There's no fixed standard: finance apps use about 0.6–0.8 s, and under 0.4 s the digits only flicker |
| C4 | Note, period-end view | **One line, no total**: "ⓘ Includes 13 upcoming transactions" |
| C5 | Note, Today view | **Both lines**, as before: "ⓘ Excludes 13 upcoming transactions / Upcoming total: +€3,722.33" |

## 3. How it works

- **CU-1 · `Components.CountUp.run(el, {from, to, format})`.**
  - The element already shows the final text. It starts at `format(from)` and counts with `requestAnimationFrame` (cubic ease-out) over `CountUp.MS` (700 ms), ending on the exact final text.
  - While it counts, the final text is the element's `aria-label`.
  - Built with `textContent` only.
  - Reduced motion, or nothing to change: no animation.
- **CU-2 · `AnalyticsView`.**
  - `render()` remembers the figures it shows (balance, net, %, net colour) with a key of period, accounts and currency.
  - When only the Today / period-end mode changed since the last render, `attachEvents` runs `_rollFigures`. It counts `#analytics-hero-value`, `#analytics-net-value` and `#analytics-pct-value`, and fades the Net change colour.
  - A % with no basis (`—`) just switches.
  - Changing the period, the accounts or the screen never animates.
- **CU-3 · The note.** The period-end view drops the "Upcoming total" line (`analytics.upcomingTotal` stays for Today).

## 4. Checks

- `tests/e2e/balance_switch.spec.js`, with the clock under control:
  - mid-way, the balance sits between the two values and carries the final text as its label;
  - after 0.7 s it is exact (both directions), and the Net change ends on its value;
  - with reduced motion it switches at once.
- `upcoming_note.spec.js`: the period-end view has no total line.

The comparison of styles (rolling digits) was removed after the decision; only counting is in the code.
