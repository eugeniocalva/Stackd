# Goals: implementation plan (1.5.0)

The reference for building the Goals area in the real app. The behaviour is the one
agreed in the clickable POC (`docs/goals-poc/goals-poc.html` and
`docs/goals-poc/goals-poc-plan.md`, decisions A1–G21 and review rounds 1–14). This
document says **how** it lands in `src/`, in which order, and what is still open.

- **Branch:** `goals`, made from `main`.
- **Comment tag:** `// 1.5.0 (GL-N)`, where N is the phase number.
- **Version:** 1.5.0, released once every phase is in.

## 1. Areas of work (11)

| # | Area | Main files |
|---|---|---|
| A1 | Tab bar: rename to Budget, add a sixth Goals tab, a bar that scrolls | `components.js` (BottomNav), `store.js` (NAV_TABS), `router.js`, `main.js`, `views.js` (Settings → Tab bar), `components.css`, i18n ×5 |
| A2 | Data model: the goals slice and its actions | `store.js` (state, dispatch, `_reloadSlice`, `_pruneAccountRefs`, `RESET_APP`, cross-tab sync) |
| A3 | The goal's own plan; a transfer only when a month is marked paid (never the recurring engine) | `store.js` (goal actions, `ADD_TRANSFER` without recurrence, a hook on the delete paths) |
| A4 | Plan engine: typical month, room to save, comfort, re-check, ahead/behind, leftovers | new `src/goals.js` (`window.Goals`), pure functions over the state |
| A5 | Goal reader: one free-text line, in 5 languages | `src/goals.js` (reusing `QuickAdd`'s amount and date reading), word lists |
| A6 | Goals screens: list, new-goal flow, review, goal page, sheets, Undo | `views.js` (GoalsView, GoalFlowView, GoalView), `components.js`, `components.css` |
| A7 | Smart Insights: goal items that only suggest | `insights.js` (a new `goals` family, rules, groups) |
| A8 | New-month sheet on Home | `views.js` (DashboardView), `main.js` (after the App lock and the splash) |
| A9 | Languages: every new string in en / fr / it / es / pt | `src/i18n/*.js` |
| A10 | Backup, restore, Pro | `export.js`, `import.js`, `backup.js`, `pro.js` |
| A11 | Tests and docs | `tests/unit`, `tests/e2e`, `docs/user-journey/inventory.md`, `CLAUDE.md` |

## 2. Phases

Each phase ends green (unit, e2e and lint) and is committed on the `goals` branch.
Its strings land in all five languages within the same phase, because
`i18n.test.js` fails otherwise.

### Phase 1 — Tab bar and an empty Goals page (A1, part of A9)

- **Rename the old tab.** Today's "Goals" (`budget` view) becomes **Budget** in every
  label: the tab, the page title, the manual, the widget "+N more in…" lines and
  the currency-switch sheet. New key `nav.budget`, while `nav.goals` now names the
  new tab.
- **A sixth tab, `goals`.** It gets the piggy-bank icon, the `#goals` route and a
  `GoalsView` that shows the empty state ("Say what you're saving for…" and a New
  goal button that does nothing until Phase 5).
  - **Placement:** `NAV_TABS` gains `goals` right after `budget`. A saved order
    gets `goals` inserted after `budget`, not appended at the end
    (`normalizeNavOrder`).
- **A tab bar that scrolls.**
  - When the pill would give a tab less than `--target-size` (48 px), the track
    scrolls sideways with snap. Tabs are sized so the bar always shows N + ½ of
    them.
  - A 40 px fade sits on each edge that hides tabs.
  - The current tab is scrolled into view, and the arrow keys and Home/End move
    between tabs.
  - Each tab is announced as "Goals, tab 4 of 6".
- **Tests:**
  - `navOrder.test.js` (six tabs, insertion after Budget).
  - A new `tab_bar_scroll.spec.js`: 360 / 390 / 430 widths, fades, the current tab
    visible, keyboard.
  - `journey_first_time.spec.js` and `back_navigation.spec.js` move from "Goals"
    to "Budget".

**As built (2026-12-17, branch `goals`):**
- **Rename.** `nav.budget` / `budget.title` read Budget, Budget, Budget,
  Presupuesto, Orçamento. The budget widget and the manual follow. `nav.goals` now
  names the new tab.
- **Tab order.** `Store.NAV_TAB_AFTER = { goals: 'budget' }` places a tab added in a
  later release next to its designed neighbour. Any other missing tab is still
  appended, as before.
- **Scrolling.** `BottomNav._layout / _reveal / _fades / _wireTrack`, with a
  ResizeObserver on both the pill and the track.
  - The pill gets `min-width: 0`. Without it the pill grew to fit the scrolling
    track and pushed the + button off a 390 px screen.
  - Tabs no longer animate their size: `.nav-item` has `transition: all`.
- **New e2e `tab_bar_scroll.spec.js`:** 430 fits; 390 and 360 scroll with N + ½
  tabs, fades and the + button on screen; the keyboard; the empty Goals page.

**Confidence: 95 %** (was 90 % before the decisions). Needed for 100 %: the owner's
check of the Budget wording (fr/it "Budget", es "Presupuesto", pt "Orçamento") and a
real-touch check of the scrolling bar on an iPhone and an Android phone.

### Phase 2 — Data model and the goal's own plan (A2, A3)

**The model (owner, 2026-12-17): the plan lives in the goal; History holds only
money that actually moved.** Goals never use the recurring-payments engine. No
series is created, regenerated or exempted from its rules, so everything already
shipped stays untouched.

- **The `stackd_v1_goals` slice:**
  ```
  {id, kind: 'date'|'emergency', name, emoji, target, months?, fromAccountId,
   intoAccountId, startWith, level, status: 'active'|'paused'|'done'|'cancelled',
   pausedFrom?, createdAt, doneAt?,
   plan: [{ym: 'YYYY-MM', amount, paid: false|true, txRef?, kind: 'month'|'oneOff', note?}]}
  ```
  `txRef` is the `transferRef` of the transfer that a paid line created. A goal
  that saves into its own "From" account (Q3, Q14) never has a `txRef`: its paid
  lines are set-aside records.
- **Goals settings** (`stackd_v1_goalPrefs`): the typed income and its date, the
  last month the new-month sheet showed, and the suggestions dismissed per month.
  These are per device and stay outside the backup.
- **Actions:**
  - `ADD_GOAL` writes the goal and its plan of unpaid months. Nothing goes into
    History.
  - `MARK_GOAL_PAID {goalId, ym}`: into another account it dispatches one ordinary
    `ADD_TRANSFER` (no recurrence, dated the 1st of that month or today if later,
    note "{goal name}", `goalId`). It then stores the `transferRef` on the line.
    Both happen in one `Store.batch`. Into the same account, it only flips `paid`.
  - `UNMARK_GOAL_PAID {goalId, ym}` deletes that one transfer, through the normal
    delete path, and flips `paid` back.
  - `UPDATE_GOAL` rewrites the unpaid lines only (Edit, catch-up, the re-check
    fixes).
  - `PAUSE_GOAL` removes the unpaid lines ahead and records `pausedFrom`.
  - `RESUME_GOAL` adds them back from next month at the same amount, with the end
    moved later by the months that were paused (Q2).
  - `CANCEL_GOAL` removes the unpaid lines and keeps the paid ones.
  - `COMPLETE_GOAL`.
  - `ADD_GOAL_ONE_OFF`: the budget leftover and irregular income, as a paid line
    with its own transfer.
  - `SET_GOAL_LEVEL`, `SET_GOAL_PREFS`.
- **Progress** is the sum of the paid lines. A line with a `txRef` reads its
  transfer's amount, so an amount edited in History shows up in the goal.
  - **Expected by today** is the plan's lines up to this month.
  - **Ahead / behind** is progress minus expected.
  - **The streak** is the run of paid months.
- **History follows (Q4).** One helper, `Store._goalTxGone(transferRef)`, runs from
  `DELETE_TRANSACTION`, `DELETE_BULK_TRANSACTIONS` and the `UPDATE_TRANSFER` paths
  that drop a transfer. It turns the matching line back to unpaid.
  - A transfer in History keeps `goalId` on both legs and shows the goal's emoji
    and name.
  - Deleting an account the goal uses pauses the goal and tells you
    (`_pruneAccountRefs`).
- **Rebuilds.** `_reloadSlice('goals')`, `RESET_APP`, cross-tab sync, and a boot heal
  that unlinks any `txRef` whose transfer is gone.
- **What this costs.** Future goal payments are not in History before they are
  paid. Unpaid entries were already left out of Upcoming and the end-of-month
  forecast, so nothing there changes. What's coming is shown on the goal page, in
  the new-month sheet and in Smart Insights.
- **Tests:**
  - A new `goals.store.test.js`: create; pay and unpay into another account and
    into the same one; pause and resume (end moved later); cancel; edit and
    catch-up (unpaid lines only); one-offs; a transfer deleted in History; an
    account deleted; reload and cross-tab; rollback when storage is full.
  - The existing `recurring*.test.js` must stay green without being touched.

**As built (2026-12-17, branch `goals`):**
- **State and storage.** `state.goals` / `state.goalPrefs` in `store.js`, with load
  (`_loadGoals`, `normalizeGoalPrefs`, cleaned on every read), `_reloadSlice`,
  cross-tab, `RESET_APP` (prefs removed), `CLEAR_LEDGER` and a boot heal
  (`_syncGoalLinks`).
- **Actions:** `ADD_GOAL`, `MARK_GOAL_PAID`, `UNMARK_GOAL_PAID`, `UPDATE_GOAL`,
  `PAUSE_GOAL`, `RESUME_GOAL`, `CANCEL_GOAL`, `DELETE_GOAL`, `ADD_GOAL_ONE_OFF`,
  `SET_GOAL_LEVEL`, `SET_GOAL_PREFS`.
- **Reads:** `getGoals`, `getGoal`, `goalProgress` (saved, expected, diff, streak,
  next, last) and `goalLineAmount`.
- **`ADD_TRANSFER`** accepts an optional `goalId`, stamped on both legs and shown
  in History later. It also records `_lastTransferRef`, so a paid line can link to
  its pair.
- **History is followed** by a generic step at the end of `_reduce`. After any
  action in `GOAL_TX_ACTIONS` (deletes, transfer and transaction edits, account
  delete, import, restore), `_syncGoalLinks` turns a line whose transfer is gone
  back to unpaid, or drops a one-off.
- **Account deletes.** `_pruneAccountRefs` pauses a goal whose account is gone
  (`pausedReason: 'account'`). Its paid lines keep their amount without the link.
- **No recurring code changed.** Goal transfers never carry `recurrence`.
- **New `tests/unit/goals.store.test.js`, 24 tests.** The full suite passes
  (2,652).

**Confidence: 95 %** after building it (was 65 %, then 75 % on the old model, 90 % on
this one). What's left: the backup mapping (Phase 7), and showing the goal on its
transfers in History (Phase 5).

### Phase 3 — Plan engine (A4)

- **`window.Goals.typical(state)`.** It reads the last 3 complete months, paid rows
  only, the main currency only, no transfer legs, nothing dated before its
  account opened, which are the `Insights._facts` rules.
  - **Money in** is recurring income. Regular non-recurring income (the same
    category every month, within ± 10 %) is offered as a suggestion. The rest is
    irregular and never counted.
  - **Fixed** is recurring expenses; **flexible** is everything else.
  - **One-offs** are single expenses more than twice their category's usual month,
    and are left out.
- **`plan(goal draft)`** works out the monthly amount, the last transfer's amount,
  the comfort level (≥ 25 % / 10–25 % / < 10 % of the room left), the earliest
  comfortable month and "lower to".
- **`recheck(goal)`** compares the comfort level with the stored `level`.
- **`leftover(month)`** sums the last complete month's budget limits minus spending,
  through `getBudgetForMonth` and `_categoryMonthSpend`. It only offers a positive
  total.
- **`irregular(month)`** is last month's irregular income.
- **New-install path:** with under 3 complete months, the income is typed and the
  figures are marked rough.
- **Tests:** a new `goalsEngine.test.js` with hand-worked figures (the POC's Marco
  fixture: room €550, June At risk, July Tight, August Comfortable).

**As built (2026-12-18, branch `goals`):**
- **`src/goals.js`** (`window.Goals`) loads after `quick-add.js`. It is pure: it
  never dispatches.
- **`typical`:**
  - It averages the last 3 complete months. A complete month is one that ended and
    was covered from its 1st by an open main-currency account.
  - The rows are the aggregate rule's: paid, main currency, no transfer legs,
    nothing before an account opened, never the opening-balance category.
  - **One-offs** are single expenses more than 2× their category's usual month
    and at least 10 % of the average flexible month.
  - **Regular income** is non-recurring income within ±10 % every month. It is
    offered as the typed income.
  - With no complete month: this month so far, flexible scaled to a whole month.
- **`others`, `room`:** the other active goals take their next unpaid month;
  paused, finished and cancelled goals take nothing.
- **`level`:** E14.
- **`step`:** suggested amounts round to 5 · 10ⁿ, so 50 for a €550 room and 5,000
  for a ¥55,000 room. Any currency works.
- **`plan`:** the monthly amount and the lines, with the rounding on the last month.
  For an emergency fund: N × fixed, a Comfortable monthly amount, and when it is
  full. Also the earliest comfortable month and "lower to".
- **`recheck`:** the goal against the latest typical month, the room taken without
  the goal itself. It returns both fixes as ready-made lines for `UPDATE_GOAL`.
- **`leftover`:** last month, each expense budget's own limit minus what was spent
  (Q16).
- **`irregular`:** last month's non-recurring, non-regular income.
- **New `tests/unit/goalsEngine.test.js`, 15 tests** on the POC's Marco sample: room
  €550.01; June At risk, July Tight, August Comfortable; lower to €2,450; emergency
  fund €4,236 full by November 2027; re-check move to March 2028 at €320 or lower to
  €4,000; leftover €84; irregular €750.

**Confidence: 95 %** (was 85 %; Q6 and Q16 are settled). Needed for 100 %: running the
engine on a few real ledgers (yours) to see the typical month match what you'd expect.

### Phase 4 — Goal reader (A5)

- **`Goals.read(text, {lang, today, region})`** finds the amount (through
  `Store.parseAmount` / `QuickAdd`), the purpose (a name and an emoji from per-language
  word lists), the time ("by May", "in 6 months", "next summer", "next year",
  "Christmas"), and whether it is an emergency fund.
- Whatever it can't read is asked, never guessed.
- Word lists live in `Goals.W`, like `QuickAdd.W`. A review copy goes in
  `docs/goals-words.md`.
- **Tests:** a new `goalsRead.test.js` with about 40 phrasings per language.

**As built (2026-12-18, branch `goals`):**
- **`Goals.read(text, {lang, today, region})`** in `src/goals.js` returns
  `{amount, kind, purpose, name, emoji, nameFrom, time}`. The time is a month, a
  season with three month options, or none.
- **Amounts.** "3,000", "3.000" and "3 000" are thousands in every language. It
  also reads "2k", "2 mila", "2 mil", "3 thousand". A year or a count of months is
  never the amount.
- **Months** come from `Intl` in each language. "May" alone is not read as the
  month in English.
- **Seasons** follow the device region's hemisphere (Q7).
- **Purposes:** 11 of them plus the emergency fund. Their names are
  `goals.purpose.*` in all five dictionaries. Without a purpose word, the name is
  the words after "for", as typed.
- **New `tests/unit/goalsRead.test.js`, 54 tests:** about 25 English lines, 7 per
  other language, plus edge cases.
- **The review copy** is `docs/goals-words.md`, generated by
  `node tools/goals/words-doc.cjs`.

**Confidence: 75 %** (English 90 %; was 70 %). Q7 is settled and the owner reviews the
word lists (Q8). Needed for 100 %:
- the owner's review of the fr / it / es / pt word lists and phrasings;
- an agreed list of phrasings that must work in each language.

### Phase 5 — Goals screens (A6)

- **`GoalsView`:**
  - the Active and Completed tabs;
  - goal cards (progress bar with 25 / 50 / 75 % marks, ahead / behind, streak);
  - the two last-month suggestions (preview, Confirm, Undo);
  - the Savings card.
- **`GoalFlowView`:**
  - one line, the read-back chips, one question at a time;
  - the typical-month card, the Suggested card with "Why this number?" and the
    fixes;
  - the review card with editable rows, and Approve.
  - Back and the dirty check go through `Router.markPrefilled` and the
    "Discard changes?" chain.
- **`GoalView`:**
  - progress and the planned transfers;
  - Mark paid with `Components.Toast` Undo, and a `Components.Modal` to mark a
    transfer as not paid;
  - Edit, Pause / Resume, Cancel (confirm), the catch-up preview, the re-check
    card, Completed with the Done stamp.
- **Fields:** money fields use `data-moneypad` and `parseMoneyInput`. Text reflows
  at 200 %, everything works in the dark theme on black, and every new sheet has
  a way to dismiss it for Android Back.
- **Tests:** e2e `goals_create.spec.js`, `goals_manage.spec.js` and
  `goals_suggestions.spec.js`, plus a reflow check at large text.

**Confidence: 85 %** (was 80 %; Q9 and Q14 are settled). Needed for 100 %:
- the UX designer's feedback on the video;
- a device check of the keyboard and money pad on iOS and of Back on Android.

**As built, slice 5a (2026-12-18, branch `goals`): the list and the goal page.**
- `Views._Goals` holds the shared bits (month labels, the status line, the bar
  with 25 / 50 / 75 % marks, the Undo toast, the snapshot for Undo).
- `GoalsView` (`#goals`): "{amount} set aside across {n} goals", the round
  **New goal** button (`#goal-new`, built in 5b), Active · n / Completed · n
  (session-only tab), a card per goal (saved of target, %, the bar, ahead /
  behind / on track / starts / paused in words, the next month still ahead,
  a streak chip from 3 months), and one card per account an active goal saves
  into: balance, set aside in goals, available. Completed holds done and
  cancelled goals.
- `GoalView` (`#goal?id=`, the Goals tab stays lit through
  `BottomNav.TAB_OF`): the edit pages' header with ✕, the hero (saved, target,
  %, milestones, status, "By {month}" / "Full by {month}", streak), the months,
  and Manage.
  - **Mark paid** is offered on due or missed months and on the first month
    ahead; it dispatches `MARK_GOAL_PAID` and shows a toast with Undo (and a
    milestone line when one is crossed).
  - A **paid month** is a button that opens the app's sheet: "Mark as not
    paid" (danger, first) / "Keep it", with the change "{name}: from → to";
    a one-off says "Remove this one-off". Both end in a toast with Undo.
  - **Pause / Resume / Cancel / Delete**: Cancel and Delete ask once; every
    one ends in a toast whose Undo dispatches the new `RESTORE_GOAL {goal}`
    (the record as it was; transactions are never part of it). Edit goes to
    `#goal-new?edit=` (5b).
  - Reaching the target shows a banner and the Done stamp (it lands with a
    short animation, none under reduced motion).
- 73 strings in all five languages (`goals.*`).
- e2e `goals_manage.spec.js` (6 tests; independent of today's date).

**As built, slice 5b (2026-12-18, branch `goals`): the new-goal flow and Edit.**
- `GoalFlowView` (`#goal-new`, Edit = `#goal-new?edit=id`; in
  `Router.FORM_VIEWS`, so ✕ and Back ask "Discard changes?" once anything is
  answered, through `Router.markPrefilled`). The draft lives on the view.
- **Start:** "What are you saving for?", one text field, Continue, three
  example lines built from `goals.flow.ex1–3` with the user's currency
  (a unit test reads all 15 language × currency pairs back), and a separate
  **Emergency fund** choice under "Or start a safety net".
- **Thread:** the typed line as a bubble, "What Stack'd read" as pills (with
  Start over), then one question card at a time for what is missing: amount;
  month (a season gives its three months as chips, otherwise In 6 / 12 / 18 /
  24 months + a month field); months of fixed costs for an emergency fund (3 or
  6, or the amount when there are no recurring payments); where to keep it
  (main-currency accounts, Savings-type first); and monthly income when there
  is no recurring income or under 3 complete months (a chip with the regular
  income it saw; stored with `SET_GOAL_PREFS` and remembered; "Change" in the
  typical-month card asks again).
- **Plan:** the typical-month card (money in with "recurring income only" or
  "the income you gave", fixed, flexible, other goals, room to save) and the
  recessed **Suggested** card (sparkle): "{amount} a month for {n} months" or
  "…, full by {month}", the comfort badge, what it leaves of the room, the
  Move / Lower chips when not Comfortable, and "Why this number?" (the rule,
  the one-offs left out, the irregular income not counted).
- **Review:** icon, name, target (or months of fixed costs), By, From, Into
  (Q3: any account; the From account itself shows the "nothing moves between
  accounts" note and the set-aside wording), Already saved (new goals), the
  monthly line with its badge, and what Approve plans. A field change re-plans;
  a press on Approve holds that re-render so the tap is never lost.
- **Approve** = `ADD_GOAL` → the goal page + "{name} is set up". **Edit** shows
  the plan above the review and saves with `UPDATE_GOAL` (Undo through
  `RESTORE_GOAL`); it re-plans from the latest of this month, the month after
  the last paid one and the plan's first month, so an early payment is never
  planned twice. A paused goal saves its fields only; a goal paused because its
  account was deleted gets Resume back once Edit gave it accounts.
- 82 more strings in all five languages; e2e `goals_create.spec.js` (7 tests,
  clock pinned to 18 December 2026).

**As built, slice 5c (2026-12-20, branch `goals`): suggestions, catch-up,
re-check, the free plan.** Every one is a recessed Suggested card
(`Views._Goals.sugg`); nothing changes before **See the change → Confirm**, and
the result keeps Undo.
- **Last month (Goals list, F17 / Q16):** "You stayed {amount} under your
  budgets in {month}" (`Goals.leftover`) and "In {month}, {amount} of irregular
  income came in" (`Goals.irregular`), each with its breakdown ("Why
  {amount}?" holds "Only a month that has ended counts…"; "What counts as
  irregular?"), a goal choice when there are several, All / Half for irregular
  income, and **Not now** (`SET_GOAL_PREFS {dismiss}`, per month). Confirm =
  `ADD_GOAL_ONE_OFF` with a dated note; Undo removes the one-off and offers the
  card again (new `SET_GOAL_PREFS {undismiss}`).
- **Catch up (goal page):** when the goal is behind and has months ahead, the
  missed months' money is spread over them (cents on the last), previewed as
  "1 Jan 2027: $200.00 → $300.00" with the room it costs; Confirm =
  `UPDATE_GOAL` with the new unpaid months.
- **Monthly re-check (goal page):** only when `Goals.recheck` says the level got
  worse than at setup. Move the end / Lower the target / Keep as is, each
  previewed with its new comfort badge; Keep = `SET_GOAL_LEVEL` (flagged again
  only if it gets worse). When the monthly amount is more than the whole room
  the sentence says so instead of "leaves $0.00".
- **Free plan (Q10 / Q15):** `Pro.FREE_GOAL_LIMIT = 1` active goal,
  `Pro.canAddGoal` (UI-only, like accounts). A new goal past it shows
  `Views._proLockedPage('goals')`; Resume while another goal is active opens a
  sheet: See Stack'd Pro, "Pause {other} and resume this one" (Undo swaps
  back), or Keep it paused.
- 46 more strings in all five languages; e2e `goals_suggestions.spec.js` (5);
  `goals_manage.spec.js` now unlocks Pro for its two active goals.

**As built, slice 5d (2026-12-20, branch `goals`): History and polish.**
- A goal's transfer reads as its goal in every transaction list
  (`Components.TransactionItem`: the goal's emoji + name as the title, the
  piggy-bank icon); the edit form shows "Part of {goal} · Open goal"
  (`#tx-goal-link`, a `data-router-leave` link, so a changed form still asks
  first). Edits there are followed by the goal (Q4, Phase 2).
- Reflow at 200 % text at 360 px: the list, the goal page, the plan and the
  review never scroll sideways (e2e). Dark theme checked on the list, the goal
  page and the flow.
- The no-room sentence now covers other goals taking the room.

**Phase 5 status:** built and tested (24 Goals e2e tests in three specs).
Still open for 100 %: the UX designer's feedback, and the device checks (money
pad and keyboard on iOS, Back on Android, the tab bar by touch).

### Phase 6 — Smart Insights and the new-month sheet (A7, A8)

- **Insights family `goals`.** Its rules are: behind, now Tight / At risk, on track
  or ahead, the budget leftover and irregular income. Each one opens the goal or
  the Goals page and acts on nothing. Groups follow `insights.test.js`.
- **New-month sheet on Home.** It appears once per month, the first time Home opens
  on or after the 1st, and only when there is a goal. It waits for the App lock,
  the splash and any first-run sheet, follows Hidden balances, and is a
  `Components.Modal`.
- **Tests:** `insights.test.js` (families and groups), a new
  `goals_new_month.spec.js` (clock pinned to the 1st and to the 3rd, shown once,
  hidden with no goals, masked).

**Confidence: 90 %** (was 80 %; Q13 is settled). Needed for 100 %: a check with the App
lock on a phone.

**As built (2026-12-20, branch `goals`):**
- **Smart Insights `goals` family** (`insights.js`, section "Goals" right after
  Needs attention, catalogue group `goals`, so the Home widget shows one):
  `goalBehind` (the goal furthest behind), `goalRecheck` (the worst goal whose
  level fell since setup), `goalOnTrack` (the goal furthest ahead, or "All {n}
  goals are on track"; goals not started yet say nothing), `goalLeftover` and
  `goalIrregular` (last month, until answered on the Goals page). Each opens
  the goal or `#goals` and carries no actions. They tolerate a boot without
  `goals.js`.
- **New-month sheet** (`Views._GoalMonthSheet`, armed from
  `DashboardView.attachEvents`, disarmed in `destroy`): once per month
  (`goalPrefs.monthSheetYm`), only when an active or paused goal was set up
  before this month. It waits (500 ms steps) while the splash, the App lock or
  any sheet is up, so it comes after the first-run and lock screens (Q13).
  "{month} has started", the months it measured, "{n} goals need a look" (behind
  or now worse) or "Every goal still fits", a row per goal (status, comfort
  badge, "Was {level} when you set it up"), last month's leftover / irregular
  income, **Review goals** / **Later**. Amounts follow Hidden balances (it opens
  on Home). It reports only.
- 26 strings in all five languages; unit `goalsInsights.test.js` (7),
  `insights.test.js` knows the `goals` group; e2e `goals_new_month.spec.js` (5,
  clock pinned to 3 January 2027).

### Phase 7 — Backup, Pro, finish and release (A10, A11)

- **Backup (Q5).**
  - The backup bundle gains `goals.csv`.
  - The transactions CSV gains a `GoalId` column, trusted only in a Stack'd export
    and read through `Store.fileId`.
  - `goals.csv` holds each goal and its plan lines. Restore maps goal ids and
    re-links each paid line to its transfer by `GoalId` + `ym`. Merge vs Replace
    follows BUG-188.
- **Pro gate (Q10).** It is UI-only, like accounts: `ADD_GOAL` stays ungated in the
  store.
- **Docs and release:**
  - `CLAUDE.md` gains a Goals section, the user-journey inventory gains rows and
    journey steps, and the manual pages are updated.
  - Version 1.5.0, release notes in 5 languages, refreshed store screenshots, and
    `/security-review` before release (owner rule).

**Confidence: 92 %** (was 75 %; Q5, Q10, Q12 and Q15 are settled, and there are no
series ids to remap). Needed for 100 %: the store copy, and a restore test with both
kinds of paid line.

**As built, 7a backup (2026-12-20, branch `goals`):**
- `StackdExport.exportGoals` writes `stackd_goals.csv` (`Name, Status, Target,
  GoalData`; GoalData = the record as JSON, plan lines included) and is the
  bundle's 7th file (`StackdBackup.buildBundle`, last, after the transfers it
  links to). `TX_HEADERS` appends `GoalId`.
- Restore: `StackdImport.isGoalRows` / `buildGoals` (single file and bundle,
  `BUNDLE_FILES` + `goals`); the transactions reader keeps `goalId` (Stack'd
  export only, `Store.fileId`). A bundle restore records how
  `_relinkTransfers` re-keyed each transfer (`_goalRefMap`).
- Store `RESTORE_GOALS {goals, refMap, keep}`: ids kept; a goal already here is
  kept (Merge; counted as duplicate, and in `differCount` when the file's copy
  differs); a paid line's ref follows the map, else a leg of this goal in the
  same month and amount, then the same amount later, then the same month; a
  line still without its transfer is unpaid again (`_syncGoalLinks`); a goal
  whose accounts are missing is paused (`pausedReason: 'account'`). Replace
  works through `CLEAR_LEDGER`, which already empties goals.
- Result wording: "Imported {n} goals" and the bundle's per-file line "Goals".
- Tests: unit `goalsBackup.test.js` (6: the columns, a new install, Merge and
  Replace, a goals file restored on its own after the transactions file,
  missing accounts, an unreadable row); the bundle, CSV round-trip and header
  tests (unit and `backup_page.spec.js`) know the new file and column.

**As built, 7b docs (2026-12-20):** a Savings Goals section in `CLAUDE.md`; the
in-app manual's new "Savings goals" section (`manual.savings.*`: New goal, The
plan, Mark paid, Suggestions, Pause/edit/finish) in all five languages; the
bottom-bar text already says six tabs; `docs/user-journey/inventory.md` lists
the Goals screens (A7b), the six tabs and the Goals insights section. Still to
do there: journey steps and capture shots for Goals (`tools/journey/*`,
`tests/e2e/journey_*.spec.js`).

## 3. Decisions (owner, 2026-12-17) and what is still open

| # | Phase | Decision |
|---|---|---|
| Q1 | 2 | A month stays **unpaid until you mark it paid**. Since the simpler model (below), nothing exists in History until then, so the recurring engine needs no exception. |
| Q2 | 2 | **Pause** removes the unpaid months ahead from the goal's plan. **Resume** rebuilds from next month at the **same monthly amount**, and the end date moves later by the number of months that were paused. Catch-up and the re-check show the effect. |
| Q3 | 2 | A goal can save into **any account, including the "From" one.** Some banks have a savings sub-account (a "piggy bank") inside the main account. Savings-type accounts are suggested first. When "From" is chosen, Stack'd suggests creating a separate account to track that sub-account. If the free plan is full (2 accounts), it offers an existing account instead of a new one. |
| Q4 | 2 | Edits and deletions in History are followed by the goal: a deleted transfer puts its month back to unpaid. |
| Q5 | 7 | Goals are in the backup: `goals.csv` in the bundle, plus a `GoalId` column on transactions. |
| Q6 | 2–3 | Main currency only. |
| Q7 | 4 | "Next summer" follows the hemisphere of the device region. |
| Q8 | 4 | The owner reviews the fr / it / es / pt word lists. |
| Q9 | 5 | Hidden balances mask only Home and what opens from it, so the new-month sheet is masked and the Goals pages are not. |
| Q10 | 7 | **1 goal free, unlimited with Pro.** The gate is UI-only. |
| Q11 | 1 | The tab goes after Budget, and the order can be changed in Settings → Tab bar. |
| Q12 | 7 | All phases ship together as 1.5.0. |
| Q13 | 6 | The order at launch: App lock → splash → first-run / What's new → new-month sheet. |

| Q14 | 2 | Saving into the **same** account keeps a **set-aside record** with the goal (month, amount, done or not). No transaction is created and the balance doesn't change. The goal page and the Savings card say "€X of Main Bank set aside"; Home doesn't change in 1.5.0. |
| Q15 | 7 | The free plan has **1 active goal**. Paused, completed and cancelled goals don't count, so to start another goal you finish, cancel or pause one. Resuming a paused goal while another is active asks for Pro, or for that one to be paused. |
| Q16 | 3 | Last month's leftover uses each budget's own limit only, never money a rollover budget carried in. |

| Model | 2 | **Simpler model (2026-12-17):** the plan lives in the goal, and a real transfer is created only when a month is marked paid. Goals never touch the recurring-payments engine. |

Nothing is open. What remains are checks, listed under each phase.

## 4. Order and dependencies

```
P1 tab bar ──► P2 data + transfers ──► P3 plan engine ──┐
                                   └──► P4 goal reader ──┴──► P5 screens ──► P6 insights + new month ──► P7 backup, Pro, release
```

P3 and P4 can run in parallel once P2's data shape is settled. P1 does not depend
on any open question except Q11.

## 5. Phone review round (GL-8, 2026-12-21)

The owner's first test of TestFlight 1.5 (10500). Five points, decided with
the owner before building:

| # | Point | Decision | As built |
|---|---|---|---|
| R1 | "8000 Honeymoon" read as "Holiday" | Keep the user's own word as the name ("Honeymoon"), with the purpose's icon; the purpose's name only when the user typed the purpose's own word. Nothing read → ask "What is it for?" (the typed line was used as the name: "8000"). An **Edit** button on the "What Stack'd read" card turns every item into fields **inside the card** (name, icon, colour, amount, month, account). | `Goals._ownWords` / `_isPurposeWord`, `nameFrom: 'own'`; `GoalFlowView._editHtml`, `#gf-edit`, `#gf-edit-done`; question `name` (`#gf-name`). |
| R2 | Emoji icons don't follow the theme | Lucide icons like the rest of the app, from a **short goal list** (20), each goal with **a colour of its own** (the account palette without the two reds). Old records map their emoji to the matching icon. | `Store.GOAL_ICONS`, `GOAL_COLORS`, `GOAL_EMOJI_ICON`, `nextGoalColor`, `_goalFillColors`; `Views._Goals.icon/swatches`; `IconPicker.show({context: 'goal'})`; History rows wear the goal's icon and colour. |
| R3 | "Another month" field wider than its card | The month is a button that opens the app's own month picker. | `GoalFlowView._monthBtn`, `.gf-month-btn`. |
| R4 | The month wheel closed at once and picked this month | iOS fills an empty month field when its wheel opens and reports a change, which the flow took as the answer. Use Budget's `Components.MonthPicker` (new `min` option: earlier months disabled) in the flow and on Review. | `MonthPicker.show({min})`; no `<input type="month">` left in Goals. |
| R5 | The income question looked tied to the chosen account | It never was: the typical month reads every main-currency account; the question came because the history was short (rough) and a short history forced a typed figure. Now **money in = income categories**: one that repeats or arrives every month at a steady amount counts by default, and each can be switched on or off (keep a payslip, leave "Reimbursement" out). A short history only makes the figure rough. The typed figure is used when nothing counts or the user typed one. | `Goals._sources`, `typical().sources`; `goalPrefs.incomeCats` + `incomeTyped`; `SET_GOAL_PREFS {incomeCat}`; the income card lists the categories with switches, "Use {amount} a month", or a typed figure; "Why this number?" lists what counts. |

Tests: `goalsRead` (Honeymoon, amount only), `goalsEngine` (sources, switches,
typed figure), `goals.store` (emoji → icon, colours), `goals_create` (Edit
inside the card, the month picker, income categories, a new install,
"What is it for?"), `goals_manage` (History row icon and colour).

## 6. Phone review round 2 (GL-9, 2026-12-21, TestFlight 10501)

Comment tag `// 1.5.0 (GL-9)`. Owner answers: repeating entries were set up
recently (Q1), leaving the flow drops the draft without asking (Q2), a goal has
one account, "Saved in" (Q3), a month can be paid in parts from several
accounts in one sheet (Q4), a cancelled goal offers Restart (Q5) through the
review card, re-planned from next month (follow-up), and the tab stays
"Completed" (Q6). Less than the month's amount is saved as part-paid.

| # | Point | Decision | As built |
|---|---|---|---|
| S1 | "New goal" title cut at the bottom | The edit-page title span keeps its one-line ellipsis but has room for descenders, app-wide. | `.bdg-editor-title > span` `padding-block`/`margin-block` 0.12em. |
| S2 | Emergency fund raised the keyboard at once | After a step, focus goes to the step's title (`tabindex="-1"`), never into a field; the keyboard opens on a tap. | `GoalFlowView.attachEvents` (`_scrollTo`). |
| S3/S5 | Fixed costs €0, a repeating income not counted | Fixed costs = the repeating expenses **as set up today** (a series still running: a member from next month on, or an armed tail), at their next member's amount × occurrences per month (weekly 52/12, yearly ÷12). Repeating income the same, per category, next to steady rows. Window rows logged by hand that match a running series (type, category, account, ±10 %, at most its occurrences per month) are left out of flexible and of the category's other rows. A series that has ended counts for nothing. | `Goals._series`, `_perMonth`, `_matched`; `_sources(…, series, matched)` with `extra` (the part of a counted category that varies → irregular); `typical()`, `irregular()`. |
| S4 | A half-done goal came back | `GoalFlowView.destroy()` drops the draft (called when the view module changes: tab bar, Back). | `destroy()`. |
| S6 | From → Into too rigid | A goal has one account, **Saved in**; `fromAccountId` is only the account used last (pre-selected). Mark paid opens **"Where did it come from?"**: rows of account + amount (+ Add another account; "Already in {Saved in}" = money already there, no transfer), and "Or count a transfer already in History" (transfers into the goal's account with no goal yet). A month carries `parts: [{id, amount, txRef?, fromAccountId?, linked?}]`; it is paid when they reach its amount, else part-paid ("€170 of €200", Add the rest). Unpay removes every payment (a linked transfer only loses its goal); the toast's Undo removes only the payments it added (`partIds`). A deleted From account no longer pauses a goal; only a deleted Saved-in account does. Old lines (one `txRef` or a set-aside) read as one payment. | `Store._goalPart`, `goalLinePaid`, `goalLinkable`, `_goalTagLegs`, `_goalHasMoney`; `MARK_GOAL_PAID {parts, link}` (`lastGoalPartIds`), `UNMARK_GOAL_PAID {partIds}`; `_syncGoalLinks` per payment (an amount edited in History is the payment's); `RESTORE_GOALS` re-links each payment; `GoalView._paySheet`, `.goal-line--part`. |
| S7 | A cancelled goal left a dead page | Cancel and Delete go back to the list (toast + Undo there). In Completed a cancelled goal is a short row ("Cancelled · €600 saved") that opens a sheet with **Restart** and Delete. Restart opens the review card: saved money stays counted, the rest is planned from next month to the old end (`plannedEnd`, kept by `CANCEL_GOAL`) or the earliest comfortable month; the free plan asks first (Pro, or pause the active goal). | `GoalsView._cancelledRow/_cancelledSheet`, `Views._Goals.restart`, `#goal-new?edit=…&restart=1`, `UPDATE_GOAL {restart: true}`. |

Tests: `goalsEngine` (series set up recently, a later repeating income next to
a steady hand-logged one, ended and weekly series), `goals.store`/`goalsBackup`
(payments); `goals_manage` (the sheet, two accounts + part-paid, a transfer
already in History, Cancel back to the list, Restart with the free-plan gate),
`goals_create` (a pot in Main Bank, the draft dropped, focus on the question),
`journey_daily` M19.

## GL-10: phone review round 3 (owner, 2026-12-23) — as built

| # | Owner's remark (build 10503) | As built |
|---|---|---|
| T1 | The "Suggested · last month" card is far too big before it is asked for | One row (label + "€750.00 of irregular income" + chevron) that opens the same card in place; the header closes it; small again on the next visit. Both suggestions (leftover, irregular). Catch-up and re-check on a goal's own page are unchanged. |
| T2 | Counting a €1,000 transfer for an €800 month gave €1,800 and a new €800 transfer | The ticked transfer is the payment. It is split in History: €800 for the goal, €200 a plain transfer of the same day and accounts. Balances never move. |

Rules:

1. Cause of T2: the prefilled account row and the ticked transfers were independent, so both were saved. A ticked transfer now replaces the rows (the list does not move under the finger).
2. Ticked transfers fill the month in the order ticked; only the last can be split. Once the month is covered the other boxes are off.
3. A smaller transfer leaves the month part-paid; "Add the missing €200.00 from an account" opens a row with that amount.
4. Undo and "Mark as not paid" make the two halves one transfer again, unless a half was changed, deleted or used by a goal since.
5. The original row stays the goal's payment (ids, `importKey`, receipts, series); the rest is a new plain transfer without them.
6. A month linked before GL-10 keeps the figure it had until it is marked as not paid.
7. The list offers transfers that have already moved first (newest first), then the ones still to come (soonest first). A repeating transfer used to fill it with payments years ahead.

Tests: `goalsLinkTransfer.test.js`, `goals_manage.spec.js`, `goals_suggestions.spec.js`, `escapeGuardGoals.test.js`.
