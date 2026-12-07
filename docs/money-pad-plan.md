# Money pad: a calculator keypad for every amount (1.4.0)

Status: **built 2026-12-07, waiting for the owner's review** (plan approved the same day). Comment tag `// 1.4.0 (MP-N)`.
Builds on the keyboard round (`docs/keyboard-plan.md`, not committed yet; the
two land together).

## 1. Why

You often pay the same place several times (two rounds of drinks, a split
bill) and remember each figure, not the total. Today the amount takes only one
number. The pad lets you type `12,50 + 8 + 6,40` and saves the sum.

## 2. Decisions (owner, 2026-12-07)

| # | Question | Decision |
|---|---|---|
| M1 | Which fields | **Every money field**: New log / Edit amount, a transfer's received amount, the Goals limit, Edit Account's opening balance, the loan simulator's amounts. Rates (%) and other numbers keep the normal keyboard |
| M2 | Pad | **Our own pad, docked** at the bottom instead of the phone's keyboard, same on iPhone and Android |
| M3 | Maths | **Live result, normal maths** (× ÷ before + −); Done, Save or leaving the field puts the result in |
| M4 | Keys | **+ − × ÷, AC, ( )** besides digits, decimal separator, ⌫ and Done (no %, no ±) |

## 3. How it will look

```
  € 12,50 + 8 × 2│                     ← the field shows what you type
                    = 28,50            ← live result under it
 ┌───────────────────────────────────┐
 │  AC     (      )      ÷           │
 │  7      8      9      ×           │
 │  4      5      6      −           │
 │  1      2      3      +           │
 │  ,      0      ⌫      ✓ / =       │
 └───────────────────────────────────┘
```

- Digits are large neutral keys; the four operators sit in a tinted column on
  the right (like MoneyStats' layout idea, in our colours and radii); AC and the
  parentheses are in the top row in a quieter tone.
- The decimal key shows the separator of the app's language (`,` in it / fr / es /
  pt, `.` in en).
- The last key is **=** while the field holds a sum (it puts the result in and
  stays open) and **✓ Done** when it holds a plain number (closes the pad).
- Light and dark themes, ≥ 44 px keys, one light haptic tick per key on the phone.
- The bottom tab bar hides while the pad is up; the form scrolls so the field
  sits above the pad.

## 4. How it works

### MP-1 · The sum (store)
`Store.parseMoneyInput(text)` reads a typed amount: a plain number exactly as
`Store.parseAmount` does today, or a sum with `+ − × ÷` (also `* / x` from a
computer keyboard) and parentheses. × ÷ before + −; a minus at the start or
after `(` makes the next number negative (the opening balance can be negative).
Each number is read by `parseAmount`, so `1.234,56` and the language's
separator work as today. The result is rounded to cents.
- A trailing operator is ignored (`12 +` = 12); a missing `)` at the end is
  closed for you.
- Division by 0 or a broken sum (`12 + × 3`) is an error: the live line says so
  in red and Save shows the field's usual "enter a valid amount" error.
- Every form that reads a typed amount reads it through `parseMoneyInput`
  (New log, Goals, loans, Edit Account). Imports and Quick add keep
  `parseAmount` — a file's "-12" stays a negative number, never a sum.

### MP-2 · The pad (component)
`Components.MoneyPad`, one pad for the whole app. A money field carries
`data-moneypad`; when it gets focus on a touch screen, the field switches to
`inputmode="none"` (no system keyboard) and the pad slides up. A key inserts at
the caret (the field's own caret, `AmountCaret`, keeps working) and fires the
field's normal `input` event, so everything that listens today (currency sign,
received amount, Goals hint) follows. Keys never take the focus away from the
field.
- **Closing:** ✓ Done, a tap outside (the KB-2 rule), any sheet opening (KB-1),
  Android Back (the pad is a step in `Router.handleBack`, before the form's
  "Discard changes?"), or leaving the screen. Closing puts the result in.
- **On a computer** (mouse and keyboard) there is no pad: you type the same
  sums on the keyboard, with the same live result line.
- Screen readers: the keys are real buttons with names ("plus", "divided by",
  "delete"…), the result line is announced politely.

### MP-3 · The fields
`tx-amount`, `tx-received-amount`, `bdg-amount`, `edit-acc-balance`,
`dsim-principal`, `dsim-down`, `dsim-er-amount`, `dsim-ex-amount` get
`data-moneypad`; their readers switch to `parseMoneyInput`. The loan rates and
Import settings' factor keep their keyboard.

## 5. Steps

| Step | What | Files |
|---|---|---|
| MP-1 | `parseMoneyInput` + unit tests (precedence, parentheses, separators per language, unary minus, trailing operator, ÷ 0) | `store.js`, `tests/unit` |
| MP-2 | `Components.MoneyPad` + CSS + Back step + haptics | `components.js`, `components.css`, `router.js` |
| MP-3 | The eight fields + their readers | `views.js` |
| MP-4 | Texts in five languages (key names, errors) | `src/i18n/*.js` |
| MP-5 | Tests: unit (pad keys, insert at caret, = / Done), e2e with touch (12,50 + 8 × 2 saves 28,50; ÷ 0 blocks Save; Back closes the pad; desktop typing), full suites | `tests/` |
| MP-6 | Docs + screenshots (light, dark, Italian) for your OK | `CLAUDE.md`, plan |

Nothing is committed before your OK on the screenshots; no TestFlight build
unless you ask.

## 6. As built (2026-12-07)

- **Edit Account's opening balance is not a pad field.** It fills digits from the right (like a cash machine) and has its own Negative switch; a calculator would fight both. The other seven money fields have the pad.
- `x` is not read as "times" from a computer keyboard (currency codes such as MXN contain it); `*` and `×` are.
- The last key shows `=` for any sum, even a broken one (it does nothing until the sum is fixed), and `✓` for a plain number.
- The live result sits right under the digits on New log; under the field elsewhere.
- Tests: `moneyInput.test.js` (6), `moneyPad.test.js` (9), `tests/e2e/money_pad.spec.js` (7: a sum saved, = then ✓, ÷ 0 refused, Back, Italian comma, desktop typing, the Goals limit).
- Screenshots: light, dark, Italian, ÷ 0 and the Goals limit, sent to the owner 2026-12-07.
