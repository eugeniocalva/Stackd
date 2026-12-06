# Quick add — plan (draft 0.4, 2026-12-06)

Successor of the dropped "Add by voice" (`docs/voice-assistant-prd.md`, kept as
a record). **Status: design stage. No app code until the owner agrees the
design (mockups) and the rules below.**

## The idea

One typed line in the **+ menu** — "12.50 groceries revolut" — understood into
an entry, previewed in one line, saved with one tap. Voice only through the
keyboard's own mic button; the app has no microphone or speech engine of its
own.

Why this and not voice: it is faster than the form (two taps + a line), it
adds no new screens (the preview lives in the menu; details go to the normal
form), it works in every language the parser knows, and it needs no native
code or models.

Mockups: https://claude.ai/artifact/8DRG6oyQ3wYZmWiCEZhjpB (private design
canvas; B is the chosen placement, A is kept for comparison).

## Decisions (owner, 2026-12-06)

| # | Question | Decision |
|---|---|---|
| Q1 | Where the line lives | **In the + menu**, above the tiles. A one-line preview (type, amount, chips) and **Save** in the menu; **Open in form** opens New Log pre-filled for anything more |
| Q2 | No account named | **Same as New Log:** the Default account from Settings (falling back to the first account by name, as the form does) |
| Q3 | No category understood | **Pick from 3:** the preview shows "Category?" with the 3 most likely categories as buttons; Save waits for one tap |
| Q4 | After Save | **The menu closes** and a toast says what was saved, with **Undo** for a few seconds |
| Q5 | Guessing a category from words ("coffee", "lidl") | **Learn from the user's history** (the category picked before for entries with that word in the note), plus a small built-in word list per language to start. A guess is shown openly ("guessed from 'coffee'") |

## Carried over from the voice work

- `docs/voice-assistant-corpus.md`: 192 phrases and rules R1–R15 as parser
  test material (spoken-only parts no longer apply).
- Amounts come in many shapes: `12.50`, `12,50`, `2,400`, `3:20`, `€12.50`;
  number words only if typed (rare).
- Don't depend on a leading verb ("add", "spent"); the kind comes from the rest.
- Names match ignoring case, spaces and `_`; when nothing matches, closest
  matches first.

## Decisions, round 2 (owner, 2026-12-06)

| # | Question | Decision |
|---|---|---|
| Q6 | Transfers in the first version | **Yes** ("200 from main bank to savings") |
| Q7 | Languages | **All five app languages** (en, fr, it, es, pt) from the first version |
| Q8 | A tag the user doesn't have yet | **Created silently, but said:** after Save the toast names it — "New tag #friends created" — and Undo removes the entry and the new tag |
| Q9 | Validation | **A typed-only test build the owner uses for 1–2 weeks before it ships** |

## Decisions, round 3 (owner, 2026-12-06)

| # | Question | Decision |
|---|---|---|
| Q10 | Keyboard when the + menu opens | **Only when the line is tapped**; the menu opens as today with the tiles visible |
| Q11 | Test build | **iPhone, TestFlight, real data.** Quick add ships as **1.4.0, after 1.3.2 is out** |
| Q12 | Word lists in five languages | **The owner reviews it and pt; the assistant writes fr and es** (no native check; learning from history covers gaps) |
| Q13 | Hidden balances | **The preview shows the amount being typed; the toast leaves the amount out** ("Saved — Expense · Groceries") |

## Rules (proposed by the assistant, agreed by the owner 2026-12-06)

- A1 One entry per line. Two amounts in one line → "One entry at a time", Save waits.
- A2 Dates: today unless said; "yesterday", a weekday and "the 27th" mean the most recent past one. No future dates in v1.
- A3 "Every month" and other repeat words are not handled: the preview says to use the form, and Open in form carries the rest.
- A4 A transfer between accounts in different currencies → "Different currencies: use the form" (the form asks the received amount).
- A5 A date before the account's opening date → the same warning as the form (`OpeningDateSheet`).
- A6 Undo lasts 6 s; the toast is announced to screen readers; Back closes the menu as today.
- A7 Quick add never creates accounts or categories, only tags (Q8). Free for everyone.

## Final mockup (2026-12-06)

Artboard B on the canvas is the final design for sign-off: the keyboard is
drawn at real size and the menu sits above it (the tiles hide while typing),
transfers preview as "Main Bank → Savings", new tags show as "#friends · new"
and are named in the toast, Undo lasts 6 s, every rule A1–A5 has its message,
and a `balancesHidden` tweak shows Q13. Artboard A is kept for comparison only.
**Building starts when the owner confirms.**

## Readiness (assistant, 2026-12-06)

| Area | Confidence | What gets it to 100 % |
|---|---|---|
| Understanding the line (amount, account, category, date, tags, type) in 5 languages | 85 % | Owner review of it/pt word lists; corpus tests per language; owner's 1–2 weeks of use |
| Learning categories from history | 80 % | A rule for ties (most recent wins); checked on the owner's real ledger in TestFlight |
| The new + menu (line, preview, tiles) with the keyboard up | 70 % | Phone checks on iPhone and the Redmi: the menu must sit above the keyboard on both; final mockup at real size with the keyboard drawn |
| Saving (expense, income, transfer, default account, tags, opening dates, currencies) | 90 % | Only Store actions that already exist; unit + e2e tests |
| Toast with Undo (new component; undoes the entry and a new tag) | 85 % | Screen-reader and Back checks on both phones |
| Open in form (hand-over of the parsed line) | 85 % | e2e for each field incl. transfer and tags |
| Texts in 5 languages (~40 keys each) | 90 % | i18n tests (already enforced) + Q12 review |
| Tests (parser corpus per language, e2e flows, 200 % text) | 90 % | — |
| Test build + 1–2 weeks of use | 80 % | 1.3.2 must ship first (Q11); TestFlight 1.4.0 build 10400+ |
| **Quick add 1.4.0 as scoped** | **~82 %** | The above, then the owner's sign-off after the test weeks |

## Decision, round 4 (owner, 2026-12-06)

| # | Question | Decision |
|---|---|---|
| Q14 | What "Open in form" carries | **Everything understood**: type, amount, account(s), category (guesses too), date, tags (new ones too), leftover words as the note. The rule cases land usefully: "every month" → Recurring on, monthly; "tomorrow" → that date; different-currency transfer → both accounts, the form asks the received amount; two amounts → the first. A pre-filled form counts as changed (Back asks "Discard changes?"). The menu line clears once the form opens |

The owner signed off the design on 2026-12-06: building starts.

## Implementation plan (1.4.0)

Comment tag `// 1.4.0 (QA-N)`. Branch `quick-add` (worktree), cut from main;
it joins main only after 1.3.2 ships (Q11), rebased on whatever 1.3.2 lands.

| Phase | What | Where |
|---|---|---|
| QA-1 | **Understanding engine** `window.QuickAdd` — `parse(text, ctx)` → a draft `{type, amount, accountId, toAccountId, categoryId, guessFrom, date, tags, newTags, note, issues}` with `issues` ⊂ `multi / repeat / future / currency`; amounts through `Store.parseAmount` rules (decimal comma per language, `3:20`, signs, codes); dates as local `'YYYY-MM-DD'` via `Store._localYMD`; accounts / categories / tags matched ignoring case, accents, spaces and `_`; word lists per language for the default categories (by id), dates and from/to; the user's own category names in any language | new `src/quick-add.js`, loaded after `store.js`; unit tests with the corpus per language |
| QA-2 | **Learning from history**: an index of note words → category from the user's rows (most recent wins a tie), built once per data change | `quick-add.js` |
| QA-3 | **Quick add card in the + menu**: the line (focus only on tap, Q10), examples, the one-line preview with chips, category picks (Q3), rule notes, Save / Open in form; the menu widens to the screen and sits above the keyboard (`visualViewport`), tiles hide while typing; Back closes it as today | `components.js` (BottomNav menu) + CSS |
| QA-4 | **Save, toast, Undo**: `ADD_TRANSACTION` / `ADD_TRANSFER` exactly as the form sends them (Default account, Q2); a new `Components.Toast` (6 s, Undo, announced, reduced motion); Undo deletes the entry (both legs of a transfer) — a new tag disappears with it; amount left out of the toast when balances are hidden (Q13); opening-date conflicts go through `OpeningDateSheet` | `components.js`, small store hook so a new entry's id is known |
| QA-5 | **Open in form, pre-filled** (Q14): a memory-only draft handed to New Log (like the Import draft), dirty from the start | `views.js` (AddTransactionView) |
| QA-6 | **Five languages**: UI keys in all five dictionaries; word lists en/fr/es written by the assistant, it/pt reviewed by the owner (Q12) | `src/i18n/*.js`, `quick-add.js` |
| QA-7 | **Tests and checks**: unit (parser corpus × 5 languages, learning, save/undo), e2e (menu, preview, rules, save, undo, open in form, Back, 200 % text, both themes), lint, bundle check | `tests/` |
| QA-8 | **Test build**: after 1.3.2 ships — version 1.4.0, TestFlight on the owner's iPhone with real data for 1–2 weeks (Q9/Q11); security review before the upload (house rule) | CI |

Every phase is checked in the dev server before the next starts; the owner sees
the real thing on the phone in QA-8, and nothing reaches main before then.

## As built (branch `quick-add`, 2026-12-06)

| Phase | Status |
|---|---|
| QA-1, QA-2 engine + learning | Built (802f6d7): `src/quick-add.js`, 16 unit tests across the five languages |
| QA-3, QA-4 menu, save, toast, Undo | Built (ef1e0b8). The closed + menu is now `inert` (it holds a text field) |
| QA-5 Open in form | Built (8078208); the pre-filled form asks "Discard changes?" |
| QA-6 five languages | Texts in all five dictionaries; word lists written; **it/pt reviewed and approved by the owner (2026-12-06)** (`docs/quick-add-words-it-pt.md`) |
| QA-7 tests | `tests/e2e/quick_add.spec.js` (9 tests: closed menu, Q10, save/undo, default account, new tag, picks, transfer, rules + Open in form, Q13, Italian, 200 % text) |
| QA-8 test build | **Uploaded 2026-12-06: TestFlight 1.4 (10400)** from this branch (run 47699187804). The owner folded the unreleased 1.3.2 (BUG-221 only) into 1.4.0, so the build is main + BUG-221 + Quick add. Security review: no findings (one functional fix, 4205392). 2,570 unit + 238 e2e green. The owner's 1–2 weeks of use start now |

Not verifiable here, for the phone checks: the menu above the keyboard on
iOS and Android (`visualViewport`), the keyboard's own mic typing into the
line, and the feel of the 6 s Undo.
