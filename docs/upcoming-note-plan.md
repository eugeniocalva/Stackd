# Analytics: the upcoming-transactions note (1.4.0)

Status: **built and approved 2026-12-07** (case 1; line 2 = "Upcoming total: ±amount"). Comment tag `// 1.4.0 (UN-N)`.

## 1. Why

Under Analytics' big balance, when the period runs past today, a note says how
many upcoming transactions the figure leaves out (Today) or counts in (the
period's end): *"Includes 19 upcoming transactions (+€3,660.52)"*. It is
one line of text that wraps wherever the width runs out. So the same note sits
on one line in one view and splits mid-sentence on two in the other ("(+" at
the end of line 1, "€3,660.52)" on line 2). Longer amounts, other currencies
and other languages make it worse. Its clock icon also suggests time, but the
note is information.

## 2. Decisions (owner, 2026-12-07)

| # | Question | Decision |
|---|---|---|
| U1 | Two lines | **Always two lines:** the sentence, then the amount alone (no brackets) |
| U2 | Icon | **Info circle** (Lucide `info`, a small *i* in a circle), the text's grey |
| U3 | Icon place | **At the start of line 1**; line 2 is centred under the note |
| U4 | Amount colour | **Grey like the text**; the + / − sign gives the direction |

## 3. How it will look

```
        ⓘ Includes 19 upcoming transactions
                   +€3,660.52
```
Today view: "Excludes 19 upcoming transactions", same layout.

## 4. Steps

| Step | What | Files |
|---|---|---|
| UN-1 | The note becomes two block lines in one centred box: line 1 = icon + sentence (it may still wrap on a very narrow screen or with large text, but never splits the amount), line 2 = the amount (`white-space: nowrap`, tabular figures). A CSS class instead of the inline styles. | `views.js`, `components.css` |
| UN-2 | The four `analytics.upcomingIncluded/Excluded.one/other` texts lose " ({net})" in all five languages; the amount is rendered by the view. | `src/i18n/*.js` |
| UN-3 | Tests: unit (the two lines and both modes, no `{net}` placeholder left), e2e check on Analytics (one line per part at 375 px, icon `info`), full suites | `tests/` |
| UN-4 | Screenshots (Today / Dec 31, light, dark, Italian, 200 % text) for your OK | — |

Nothing is committed before your OK on the screenshots; no TestFlight build
unless you ask.

## 5. As built (2026-12-07)

- Before building, four mock-ups were compared (all centred / left-aligned
  lines / icon between the lines, centred / icon between the lines, left);
  the owner chose **case 1** (all centred, icon at the start of line 1).
- Line 2 is a label and a value, as banking apps show pending money:
  `analytics.upcomingTotal` = "Upcoming total: {net}" (fr *Total à venir :*,
  it *Totale futuro:*, es *Total próximo:*, pt *Total futuro:*). The four
  sentence keys lost " ({net})". The amount is a `.upcoming-note-amt` span
  (no wrap, tabular figures), grey like the text.
- `#analytics-upcoming-note` / `.upcoming-note*` classes replace the inline
  styles; CSS at the end of `components.css`.
- Tests: `tests/e2e/upcoming_note.spec.js` (both views, one line each at
  375 px, Italian, the amount whole at 200 % text).
- Riders in the same commit: the money pad's drawn caret is placed again when
  the sum font switches (it sat off the digits on iPhone, build 10401), and
  the pad's digit keys no longer carry `aria-label="undefined"`.
