# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**Stackd** (branded "Stack'd") — a privacy-first personal finance tracker. All data lives 100% locally in the browser (`localStorage`); there are no accounts, no backend, and no external API calls. The web app is wrapped as a native **Android** app via Capacitor (`appId: com.stackd.finance`).

## Commands

Run from the repo root (the root is the primary/active project):

```bash
npm run dev          # Vite dev server on http://localhost:3000
npm run build        # Production build via build.cjs (see note below) → dist/
npm run lint         # eslint src
npm run test         # Vitest unit tests (run once)
npm run test:watch   # Vitest watch mode
npm run test:e2e     # Playwright e2e (auto-starts dev server on :3000)
```

Node must match `engines` in `package.json`: 22.13–22.22.0, 24.0–24.13.0 and 25.0–25.3 decode
Windows-1252 as Latin-1 (`€` → `\x80`), which fails `csvEncoding.test.js`. The app
code is right; update Node.

Run a single unit test:

```bash
npx vitest run tests/unit/store.test.js
```

Run a single e2e spec:

```bash
npx playwright test tests/e2e/debt_simulator.spec.js
```

### The build is not a plain `vite build`

`npm run build` runs `build.cjs`, which temporarily rewrites `index.html`'s `<script defer src=...>` tags to `type="module"`, runs `vite build`, then restores the `defer` version. This dual form exists because `index.html` must remain openable directly over `file://` (Capacitor/native) with `defer`, while Vite's bundler needs `type="module"` to inline everything. **Do not "fix" the `defer` tags in `index.html`** — the build script depends on toggling them. `vite-plugin-singlefile` inlines all JS/CSS into a single output file.

**Vendored libraries stay out of the bundler (1.3.0).** `src/libs/*.js` (pdf-lib, lucide, Chart.js) are UMD files: bundled as modules, their `typeof exports` test was rewritten to the bundler's own module object and they never set `window.PDFLib` / `window.lucide` — the built app shipped without a working Receipts PDF export. `build.cjs` keeps every `src/libs/` tag classic (`defer`, so Vite skips it) and writes the file into `dist/index.html` as an inline classic `<script>` in its original place. A new vendored library goes in `src/libs/` and gets the same treatment automatically. `node tools/check-bundle.cjs` checks the built file (CI runs it after the e2e suite) — the e2e suite runs on the dev server, which never bundles.

## Architecture — read this before editing `src/`

> ⚠️ `docs/architecture.md` describes an *aspirational* ES-module structure (split `components/` and `views/` folders) that was **never built**. Ignore its file layout. The real code is described below.

The app is **vanilla JS using global objects, not ES modules**. Each `src/*.js` file attaches a singleton to `window` and is loaded via ordered `<script defer>` tags in `index.html`. Dependency order matters and is fixed by that tag order:

```
db.js → i18n.js → i18n/*.js → utils/scroll.js → utils/keyboard.js → attachments.js → loan-engine.js → store.js → quick-add.js → goals.js → components.js → widgets.js → widgets-native.js → insights.js → views.js → router.js → export.js → import.js → backup.js → bank-connect.js → pro.js → app-lock.js → main.js → libs/pdf-lib.min.js
```

The core globals and their roles:

| Global | File | Role |
|---|---|---|
| `window.StackdDB` | `db.js` | localStorage wrapper. Keys are namespaced with prefix `stackd_v1_`. `load()`, `save()`, `remove()`, `generateId()`. **v0.97:** on native builds every `stackd_v1_*` key is mirrored to real files (Capacitor Filesystem, `stackd_db/` in Directory `DATA`) because iOS can evict WKWebView localStorage; `main.js` awaits `StackdDB.initNative()` before `Store.init()` so an evicted store is restored from the mirror first. Never write or delete `stackd_v1_*` keys via raw `localStorage` — it bypasses the mirror (deletes would resurrect at next boot). **1.0.2 (BUG-34):** every change is journaled (`begin`/`end`/`abort`, all or nothing); on native a change is committed to the mirror as one unit (`<key>.json.<rev>.tmp` → `_rev.json` → promotion) with the revision in `stackd_mirror_rev`, and boot restores a newer committed mirror. A raw `localStorage` write also bypasses the journal and the revision. |
| `window.LoanEngine` | `loan-engine.js` | Pure amortization engine (integer cents, `'YYYY-MM-DD'` string date math). `simulate(config)` → schedule + totals. Zero deps on other globals. |
| `window.Store` | `store.js` | Single source of truth. Holds `state`, a pub/sub `subscribe()`/`emit()`, and one large `dispatch(action, payload)` switch. Persists each slice to `StackdDB` on mutation. **1.0.2 (BUG-34):** `dispatch` returns `false` when a change was not saved — it is rolled back (`_reloadSlice` reloads every touched key from disk) and one deferred "Storage is full" / "Couldn't save" sheet explains it. `Store.batch(fn)` makes a multi-dispatch flow atomic (the boot runs inside one; check its result before acting on ids it created); `takeSaveFailure()` lets a flow report the failure itself instead of the sheet. `_reloadSlice` must list every persisted key (`storageFull.test.js` scans for it) and re-applies the in-memory icon/colour sanitizer (`_sanitizeMarkupFields`), so a rolled-back boot never brings back unsafe stored values. |
| `window.Router` | `router.js` | Hash-based SPA router. Maps `#route` → `viewId`, parses `?account=` query params, dispatches `SET_VIEW`, and drives scroll reset. |
| `window.Components` | `components.js` | Reusable UI pieces (BottomNav, modals, FAB, etc.) — large file (~150KB). |
| `window.Widgets` | `widgets.js` | Home dashboard widget registry + section renderer (v0.72). `registry[type]` declares `render(instance, state)`/`attach`; `renderSection`/`attachSection` are called by `DashboardView`. |
| `window.Views` | `views.js` | The screens (~200KB). Each view is an object with `render(state) → htmlString`, optional `attachEvents(root, state)`, and optional `destroy()`. |
| `main.js` | — | Entry point. Wires init, subscribes to the store, and on every state change renders the view matching `state.activeView` into `#router-view`, then re-hydrates icons. |

### Rendering model

There is **no virtual DOM and no framework**. The render loop lives in `main.js`: `Store.subscribe` fires on emit, a `switch(state.activeView)` picks the view module, and it does `routerView.innerHTML = viewModule.render(state)` followed by `viewModule.attachEvents(...)`. Views are re-rendered wholesale on state change. If a view sets up listeners/timers, clean them up in its `destroy()` (called on view transition).

**Emits coalesce (v0.93):** `Store.emit()` batches to ONE listener pass per microtask tick — state still mutates synchronously with each `dispatch`, but N dispatches in one tick render once (a navigation that sets filters then `SET_VIEW` no longer re-renders the outgoing view per dispatch). Never dispatch and then synchronously read the freshly rendered DOM in the same tick. Boot is the one sync exception: `main.js` calls `Store.emit({ sync: true })` because splash dismissal relies on the first render having happened. `render()` and `attachEvents()` still run back-to-back in one synchronous pass, so a view may stash data computed in `render` for reuse in `attachEvents` (DashboardView `_passGraph`, AnalyticsView `_pass`, `Widgets._passMemo`) — compute heavy aggregations once per pass, not once per method.

### State & data model

- The store's `state` object holds `accounts`, `categories`, `transactions`, `budgets`, `loans`, plus UI state (active view, per-page filters for history/analytics, theme, selection mode, etc.).
- **Account balances are computed from transactions, never stored.** Use `Store.getAccountBalance(id)`.
- Transactions have a `type` of `income`, `expense`, or `opening_balance`. Creating an account auto-inserts an `opening_balance` transaction (category `cat_balance`).
- Default categories are seeded from the `DEFAULT_CATEGORIES` constant at the top of `store.js` (stable ids like `cat_salary`, `cat_groceries`).
- All mutations go through `Store.dispatch(ACTION, payload)`. To add behavior, add a `case` to the dispatch switch, mutate `this.state`, call `StackdDB.save(...)` for the affected slice, set `changed = true`, and let `emit()` re-render (coalesced — see Rendering model). The store also handles **cross-tab sync** via storage events.
- The store keeps lazy per-dispatch indexes for hot lookups — `_openingIdx` (account opening dates) and `_budgetSpendIdx` (category×month expense sums) — both nulled at the top of `dispatch` and in `_sortData`, rebuilt in one O(T) pass on next use. If you add a mutation path that bypasses `dispatch`, invalidate them there too.
- **Unpaid rows (`isPaid === false`) and rows dated before an account's opening date are excluded from every aggregate** — balances, forecasts, budgets, analytics and History START/END (1.0.1 BUG-05 routed History through `getBalanceAtDate`). New aggregates must follow the same rule.
- Every account carries an explicit `currency`; accounts whose currency differs from the base are excluded from totals (v1.02: exclude, never convert). `SET_CURRENCY` takes a code string or `{code, relabel}` (1.0.1 BUG-01: relabel moves every old-base account to the new code, label only). The Settings picker and onboarding switch only through `Components.CurrencySwitchConfirm` after `Store.currencySwitchImpact(code)`.
- `DELETE_ACCOUNT` turns each surviving transfer counterpart into a plain Uncategorized income/expense with a localized "Transfer to/from deleted account" note and hands the series generator over to it (1.0.1 BUG-14); `_healOrphanTransferLegs()` unlinks any unpaired `transferRef` at boot, before `_healRecurrenceGenerators()`.
- **1.0.2 boot heals** (`_healConvertedOpeningBalances`, `_pruneAccountRefs`, `_healSeriesSchedules`, `_healRestoredImportKeys`, `_healMultilineNotes`) are idempotent, save only the slices they changed, and their `Store.init` calls go after `_healRecurrenceGenerators()` and before `_processRecurringTransactions()`. (`_healMarkupFields` runs earlier, next to the account colour migration.)
- **Account references (1.0.2 BUG-29):** `DELETE_ACCOUNT` prunes every slice that names accounts by id through `Store._pruneAccountRefs`; it also runs as a boot heal (skipped when there are transactions but no accounts) and cross-tab for the session-only History/Analytics filters. A deleted default promotes the first primary-currency account by name. `UPDATE_FILTERS` drops unknown account ids. Account names are unique via `Store.findAccountByName` (UI-only; the store stays ungated). `RESET_APP` also resets `expandedGraphFilters` and `defaultAccountId`, and writes transactions first and growing slices last. A new id-holding slice must be added to `_pruneAccountRefs`.
- **Opening balances (1.0.2 BUG-25):** an opening balance is owned by its account — `UPDATE_TRANSACTION` pins its type, account, category and sign, and the transaction form shows a read-only panel for it (Edit Account link, no Delete). Edit Account sends an opening balance only when it is touched; an empty date means the prefilled one. `_healConvertedOpeningBalances` repairs the 1.0.1 "Adjustment" conversions it can prove. `Store.parseAmount` (BUG-50) is the reader for typed money — never `type="number"` for money inputs. A new log preselects the Default Wallet, falling back to the first account by name.
- **Currency in aggregates (1.0.2 BUG-36):** exclude-never-convert also covers explicit account selections. `Store.aggregateSelection` resolves a selection (the base currency wins; a selection with no base account uses its largest same-currency group) and new aggregates filter with `Store.aggregatePredicate`. Never feed `aggregateSelection().ids` back into an aggregate — there `[]` means every base-currency account. Lists keep every row; only sums exclude. An exactly-base expanded-graph selection is saved as `[]`.
- **Transfers across currencies (1.0.2 BUG-35):** each leg is stored in its own account's currency; `ADD_TRANSFER`/`UPDATE_TRANSFER` take an optional `receivedAmount` for the income leg across currencies. Same-currency legs mirror on an amount or account change and otherwise keep their own received side. `UPDATE_TRANSACTION`, `UPDATE_TRANSFER` and the loan re-price never copy a figure into a leg of another currency.
- **Budget spend (1.0.2 BUG-55):** `Store._categoryMonthSpend` follows the aggregate rule (no unpaid rows, no rows before the account opened, primary currency only) and also skips transfer legs; the Goals editor hint and the budget figure share these row rules.
- **Budget limits (1.0.3 BUG-140):** a budget's `amount` is its newest limit; an optional `limits: [{from:'', amount}, {from:'YYYY-MM', amount}…]` (first `from` always `''`, stored only with ≥2 entries) holds earlier ones. Read a month's limit only through `Store._budgetAmountFor(budget, ym)` (the month and the rollover carry loop). `SAVE_BUDGET {effectiveFrom}` applies a changed amount from the month viewed in Goals onward; an unchanged amount keeps the history. The budgets CSV has a 6th `Limits` JSON column; older files restore flat.
- **Opening dates (1.0.3 BUG-41/137):** `Store.openingDateImpact` / `openingDateConflicts` are the one rule; the log form (before the scope sheet) and Edit Account warn through `Components.OpeningDateSheet`. History lists pre-opening rows dimmed and uncounted via `getFilteredTransactions(page, filters, {keepBeforeOpening: true})` — only History passes it.
- **Home on a new day (1.0.3 BUG-142):** `emit` records `_renderedDay`; `ROLL_PERIODS` re-renders `dashboard` (only) when the day moved. `main.js` also rolls at local midnight while visible.
- **Reading files (1.0.3 BUG-152):** every import reads through `StackdImport._readFileText` (bytes → UTF-16 BOM / strict UTF-8 / XML-declared / Windows-1252); never call `FileReader.readAsText` directly. `_parseRow` treats `"` as a quote only at a field's start.
- **Loan simulator inputs (1.0.3 BUG-145):** money fields are `inputmode="decimal"` text read by `Store.parseAmount`; rates go through `_DebtShared.parseRate` (decimal comma or point).
- **Dates (1.0.2 BUG-38/BUG-69):** `Store._localYMD(x)` and `Store._todayYMD()` are the only local `'YYYY-MM-DD'` formatters (eslint's `no-restricted-syntax` rejects `toISOString().split/slice`); `_calculateNextRecurrenceDate` shifts dates (negative steps allowed). History/Analytics periods that contain today follow the calendar via `_rollLivePeriods`: on `SET_VIEW`, `ROLL_PERIODS` (resume, History's Today), before every filter action, and at the end of any other action taken on those screens. A page re-renders only when its own period rolled (`Store._livePageOf`); `FilterModal` never sends the period; the Custom Range sheet always applies the two picked days in order.
- **Backups / restore (1.0.2 BUG-30–33, BUG-78):**
  - Backups carry `AccountId` and `Id`, trusted only in a Stack'd export (D10) and read through `Store.fileId`; a restore keeps account and transaction ids.
  - Restore dedup order: id → a series held here → the rebased `ImportKey` → a multiset fingerprint (an opening balance is also listed under its 1.0.1 "Adjustment" form; a BUG-14 leftover leg is matched by shape, note ignored). A series or transfer already here is owned here (D11). Loans are skipped by kind + name + terms.
  - ImportKeys are mapped on restore (`_restoredKey`) and healed at boot (`_healRestoredImportKeys`).
  - Every CSV reader is RFC 4180 through `_readRecords`, which falls back to the 1.0.1 line-by-line reading for stray quotes (D8).
  - Every restore amount goes through `_parseRestoreAmount`, with one decimal convention per file.
  - Notes are one line (`_oneLine`, `_healMultilineNotes`).
  - An opening-balance row never creates a second account for a name the install already has (D13).

### Loans / debt (v0.71 rebuild)

The whole feature was rebuilt in five phases; **`docs/debt-rebuild-plan.md` is the
reference — read it before touching loan code.** In short: a loan record stores a
**LoanEngine config** as its single source of truth (`{id, name, kind: 'sim'|'active',
config, linkedSeriesId, createdAt, updatedAt}` under `stackd_v1_loans`, with an
idempotent boot migration for pre-v0.71 records). Every figure — payment, totals,
schedule, progress — is derived by `LoanEngine.simulate`, never stored. Routes:
`#debt` (hub), `#debt-sim` (simulator form), `#debt-results` (summary + schedule).
`Store.getLoanProgress` gives schedule-derived paid/remaining/next-payment;
`Store.getLoanLinkedTransactions` reads through to the linked recurring series so a
deleted series un-tracks the loan. Loans are included in CSV export/import via a
JSON `Config` column plus a `LinkedSeriesId` column (1.0.1 BUG-02): import keeps a
CSV series id unless it collides with one already in the store, and
`RELINK_LOAN_SERIES` re-links after a loans/transactions import (old backups
without the column fall back to the localized `debt.paymentNote`, all 5 languages).
Linked-series lifecycle (1.0.1): `DELETE_LOAN {deleteFuturePayments}` removes
members dated after today; after an edit to an active loan's terms the results
view offers `SYNC_LOAN_SERIES {id, prevConfig}` (amount/end date, or deleting
the future members if the loan now ends earlier); `_applyLoanFinalInstalment`
stamps the schedule's rounding-adjusted final amount on an uncapped, uniform
series tail; `nextRegularPayment` is the first instalment dated today or later.
1.0.2 (BUG-74): `amountEdited` marks an "Only this" amount change on a
loan-linked payment (the expense leg for a transfer). SYNC keeps it through
`plan.customIds`/`customCount`/`customDate`/`customC`, and the sheet names it
(`debt.sync.customKept`). Clones, scoped amount edits and a re-price drop it —
any new copy or re-price path must too. It is not exported, so a CSV restore
loses it.

### Home dashboard widgets (v0.72)

The dashboard's old static "Financial Milestone" card AND its Recent Activities
section are gone, replaced by a user-configurable widget area (9 widget types since 1.2.0 `accountBalances`).
**`docs/home-widgets-plan.md` is the reference — read its §8a–§8f "as built"
subsections before touching widget code.** A widget instance is
`{id, type, size: 'small'|'large', config, createdAt}` under `stackd_v1_homeWidgets`;
array order is display order. All rendering is driven by `window.Widgets.registry[type]`,
so adding a widget means adding a registry entry, not editing `DashboardView`.
An ABSENT `stackd_v1_homeWidgets` key (fresh install / pre-widget upgrade) seeds
one large `latest` widget on boot — the successor of Recent Activities; a
present-but-empty `[]` is a deliberate user choice and is respected. Widget
test boots pre-seed `'[]'` to opt out of the seed.
`Widgets._renderCard`/`attachSection` wrap each widget's `render`/`attach` in
try/catch and render a placeholder for unregistered types — keep that containment.
Edit mode (`state.widgetEditMode`) is transient and cleared by `SET_VIEW`.
The slice is deliberately **not** in the CSV backup (house convention for prefs).

Two rules that are easy to get wrong:
- **Know a widget's side of the MTD/EOM split (v0.94).** Month-to-date
  ("spent so far"): `categories`, `fiftyThirtyTwenty`, `latest`, Smart
  Insights — use `Widgets._monthToDateFilters` for anything built on
  `getFilteredTransactions`, or future-dated recurring members count as spent.
  Whole-calendar-month / EOM ("how the month ends up"): `incomeExpense`,
  `savings` (since v0.94), `budgets` — these use `_monthFilters` unclamped and
  carry an "End of month" caption on the large card (`def.caption`).
  `computeNetFlowData` clamps only via its explicit `clampEnd` arg.
- **Chart instances are tracked by widget id** in `Widgets._charts`, because the
  dashboard replaces every canvas on each render so `Chart.getChart(canvas)`
  can't find the old instance. Mount via `Widgets._mountChart`, never `new Chart`.

### Recurring transactions (v0.67 semantics)

- A recurrent series is **fully materialized up-front**: `_processRecurringTransactions` creates every occurrence out to `recurrence.endDate` (capped at 60 months from `startDate`) as a chain. Every member carries `recurrence: {seriesId, interval, frequency, startDate, endDate}`; exactly **one member — the chain tail — additionally holds `recurrence.nextDate`** (the live "generator"). For recurring transfers only the **expense leg** is ever armed.
- `UPDATE_TRANSACTION`/`UPDATE_TRANSFER` **merge** the payload's recurrence and preserve the member's own `nextDate` state — never accept a re-armed `nextDate` from the form for an existing series member, or you resurrect the duplicate-chain bug. Scope flags: no flags = only this member (literal date applies to it alone); `updateFuture` = propagate non-date fields to members with `date >= original date`, and if the date/schedule changed, delete those members and regenerate the chain from the edited one; `updateAll` = same, plus non-date fields to past members. **Past members' dates are never modified by any scope.** `recurrence: null` means detach (no flags), stop the series here (`updateFuture` deletes future members), or unlink every member (`updateAll`).
- Any edit-save of a series member in the transaction form must go through `Components.RecurringUpdateModal` (3 scope options, same layout family as `RecurringDeleteModal`); it accepts `onSelection(scope)` with `'single'|'future'|'all'` or the `onlyThis/thisAndFuture/allTransactions` callback shape.
- `_calculateNextRecurrenceDate` is deliberately local-time, noon-anchored string math — do not reintroduce `new Date('YYYY-MM-DD')`/`toISOString()` round-trips, they drift a day at DST boundaries.
- **v0.98 duplicate-chain hardening:** a date/schedule change with `updateFuture`/`updateAll` regenerates from the EARLIER of the old and new date (moving the 7th → 5th consumes any same-series member sitting between them, so interleaved chains can't survive a repair edit), and after regeneration every series member except the edited one is force-disarmed (a stray armed past member — old duplicate-chain / pre-v0.68 import poison — used to resurrect the old chain in the very next processing pass). `Store._healRecurrenceGenerators()` additionally enforces the one-armed-tail invariant at boot (latest-dated armed member wins, tie → expense leg, mirroring `import.js _relinkSeries`) BEFORE `_processRecurringTransactions` runs. Both `UPDATE_TRANSACTION` and `UPDATE_TRANSFER` carry the same logic — keep them in sync.
- **1.0.2 series rules (BUG-26/27):**
  1. `endDate`, `interval` and `frequency` are series-level: the armed member is the authority, and a stopped series ends on its last payment (`Store.getSeriesSchedule`). Never write `recurrence.endDate` on a single member.
  2. `_syncSeriesSchedule` runs after every `UPDATE_TRANSACTION`, `UPDATE_TRANSFER`, `DELETE_TRANSACTION` and `DELETE_BULK_TRANSACTIONS` of a member, and after SYNC `'update'` — a new delete/edit path must call it too. A deleteFuture cut also disarms the series (`_disarmSeries`).
  3. `_healSeriesSchedules` runs at boot and inside `BATCH_IMPORT_TRANSACTIONS`.
  4. The form pre-fills from `getSeriesSchedule`.
  5. "Only this" never changes the schedule (`_resolveSeriesRec`), and an untouched End Date never blocks a series edit.
  6. A regenerated member never ends before its own date; a stopped series ends at the largest `min(date, the member's own endDate copy)`.
  7. A later `future`/`all` move shifts the end by the same days (counted from the series end), except at the 60-month cap (D-U3-5a).
  8. Paid state is per occurrence and never spread by a scope (this reverses v0.82); rebuilt payments start paid, and the sheet says so (`recUpdate.rebuildPaidNote` / `paidNote`).
- **1.0.3 series rules (BUG-135/136/139/51; `docs/deep-test-fixes-1.0.3-plan.md`):**
  1. A scoped type change spreads to plain members; `propagate()` never writes `type` onto a transfer leg.
  2. Recurrent off with `future`/`all` splits at the later of the edited date and **today**: members dated today or earlier are unlinked (`recurrence: null`), only later ones are deleted. Same in `UPDATE_TRANSFER`.
  3. Gaps survive a rebuild (D1): `_seriesGaps` reads the empty slots before the drop (same interval/frequency only), `_dropSeriesGaps` removes the rebuilt members on them afterwards and hands an armed tail's `nextDate` to the previous survivor. Nothing is stored. A frequency change refills them and the sheet says so (`recUpdate.gapNote`).
  4. Months/years step from `recurrence.anchorDay` (`min(anchor, days in month)`) through `_nextSeriesDate`; never step a chain with a bare `_calculateNextRecurrenceDate`. `anchorDay` is a per-chain copy, not a schedule key (not in `_stampSchedule`, not in the CSV). It is set on creation, on enabling recurrence and on a scoped date/interval/frequency rebuild. Boot/restore heals: `_healSeriesAnchors` (proof-based re-date of drifted future payments), then `_healInferSeriesAnchors` (stamps the day each chain shows; never moves a date).
  5. `scheduleChanged` compares against the series' own end run through `_clampRecurrenceEndDate` (a 1.0.2 end past the cap is no change).

### i18n (Phase 8, v0.86–v0.92)

The app ships in **en / fr / it / es / pt**. `window.I18n` (`src/i18n.js`,
loaded after `db.js` and **before** `store.js`) holds `t()`, `locale()`,
`setLang()` and five flat dictionaries in `src/i18n/<lang>.js` — about 1,250 keys
each. **`docs/i18n-plan.md` is the reference.** Live switching is free:
`SET_LANGUAGE` sets `I18n.lang` and the emit re-renders the view.

Rules that are easy to get wrong:

- **Every new user-facing string needs a key in all five dictionaries.**
  `tests/unit/i18n.test.js` fails on a missing key, a placeholder mismatch or
  a half-defined plural, so this is enforced, not merely encouraged.
- Write `window.I18n.t('key')` in full. There is deliberately **no bare `t`
  alias** — `t` is already a common callback parameter in views/components.
- Anything varying by count gets a **whole-sentence key per plural variant**
  (`.one` / `.other`, plus an explicit `.zero` where wanted), never
  `"{n} " + noun`. French treats 0 as singular, so suffix hacks are wrong.
- **Never translate stored data.** Category names, account `type` values and
  CSV headers stay English on disk; only their *labels* are localized, by
  stable id (`Store.accountTypeLabel`, `_DebtShared.TYPES[x].label`, which
  holds a KEY not text). Translating stored values breaks CSV round-trips.
- Month/weekday names come from `I18n.monthNames()` / `weekdayInitials()`
  (Intl-derived, cached) — never dictionary keys.
- All date/number/currency formatting goes through `Store.getLocale()`.
  Percentages go through `Store.formatPercent(pct, {digits, maxDigits, signed})`
  (1.0.1 BUG-09: Intl percent, ASCII `-`, `—` for no value), never `toFixed`
  + `'%'`. `tests/unit/widgetsI18nGuard.test.js` renders every widget under a
  pseudo-locale and fails on any bare English literal in `widgets.js`.
- A structure that feeds `t()` at render time (widget registry, FAQ, manual,
  terms) must expose a **getter**, or it freezes in the boot language. Same
  reason `main.js` rebuilds the bottom nav when `state.language` changes: the
  nav is mounted once, outside the render loop.
- Unit-test `executeFile` chains must load `i18n.js` + `i18n/en.js` right
  after `db.js`.

### Sheets, dialogs and Android Back (1.0.1)

- `Components.Modal.show` options `showCancel` (default `!showDelete` — in a
  delete confirmation `saveText` IS the safe action), `saveClass` and
  `deleteText`; footer order is delete → save → cancel. Never rely on
  `#modal-cancel-btn` existing. 1.0.2 (BUG-40): `dismissible: false` makes a
  mandatory sheet (no backdrop or swipe close, an invisible handle spacer,
  `data-back-swallow` on `#active-modal`).
- Android Back (key and gesture) runs `Router.handleBack()`: top sheet → FAB
  menu → selection mode → widget edit mode → "discard changes?" on a dirty
  add/edit/edit-account/edit-category form → back; on a bare Home it
  minimizes the app. **Every new sheet needs a dismiss control —
  `#modal-cancel-btn`, `.modal-btn-close`, `[data-back-dismiss]` — or a
  backdrop-tap close**; a sheet that must ignore Back carries
  `[data-back-swallow]`. Views must not call Router's Back helpers (unit tests
  stub `Router` wholesale).
- 1.0.2 (BUG-86/87): the Goals limit editor is a step in the Back chain
  (sheet → menu → selection mode → widget edit mode → Goals limit editor →
  dirty form → back). It returns `'step'` with a view-owned dirty check
  (`BudgetView.isEditorDirty`/`closeEditor`); a changed editor gets the same
  "Discard changes?" sheet through `Router._confirmDiscard`.
- Forms and dead-end pages leave through `leaveTo(path)` (views.js) /
  `Router.leave` or `a[data-router-leave]` after save, delete or close — never
  `Router.navigate`, which pushes an entry that Back reopens. `Router.leave`
  rewrites the entry in place and routes synchronously, stepping back when
  the entry underneath already is the landing screen. Every history entry
  carries `history.state = {stackdNav, from[, left]}`; nothing but Router may
  read or write `history.state`.
- No `alert()` for validation or import results: field errors use the
  `showFieldError`/`clearFieldError(s)` helpers at the top of `views.js`;
  one-button results use `Components.NoticeSheet`. (Bank Connect, purchases
  and export still use `alert()` — tests assert it; migrate together.)

### Icons

Icons are Lucide. `main.js` calls `window.lucide.createIcons()` and also carries a large inline `EMERGENCY_ICONS` fallback map + `window.StackdHydrateIcons` so icons still render on `file://`/native where the CDN script may be unavailable. When adding a new icon name, it may need an entry in that fallback map. `StackdHydrateIcons(root)` takes an optional scope root (v0.93): the render loop passes `#router-view` and the nav rebuild passes the nav container, so anything rendering icons **outside** those subtrees (modals) must keep calling it on its own root — the existing modal call sites already do.

## Testing model

- **Unit tests** (`tests/unit/`, Vitest + jsdom): because `src/` files are plain globals (not importable modules), tests load them by reading the file and executing it with `new Function('window', 'localStorage', 'crypto', content)` against a fresh mock `global.window`. See `tests/unit/store.test.js` for the `executeFile` helper pattern — replicate it and load dependencies in the same order as `index.html`.
- **E2E** (`tests/e2e/`, Playwright): runs against `http://localhost:3000` (Chromium only), auto-starting the dev server via `npm.cmd run dev`.

## Second project: `broker/` (v1.05+, Bank Connect)

The Bank Connect broker — a TypeScript Cloudflare Worker with Durable Objects
that sits between the app and GoCardless (`docs/bank-connect-plan.md`,
`docs/bank-connect-ux-plan.md`). Own `package.json`/`tsconfig`/`vitest`/
`wrangler.toml`; run its commands from inside `broker/` (`npm run check` =
typecheck + tests + dry-run build). Nothing under `broker/` is loaded by
`index.html`, and the root `npm run lint/test` never touch it. Secrets are
wrangler secrets only — never a committed `.dev.vars`. The app side talks to
it through `window.BankConnect` (`src/bank-connect.js`), and only while the
user's Online banking toggle is on. Native devices hold a bearer token; the
web build (v1.11 B7, UX plan §16) has no token at all — it pairs with the
phone through a code and rides an HttpOnly cookie + `X-Stackd-CSRF`, and
`BankConnect.isWebSession()` / `hasWebSession()` decide between the pairing
screen and the list. `broker/README.md` is the reference.
Native wiring (v1.12 B8, UX plan §16.7): `@capacitor/browser` (the bank's
SCA page), `@aparajita/capacitor-secure-storage` (the device token — called
through its NATIVE methods `internalGetItem`/`internalSetItem`, since no
plugin JS wrapper is ever bundled) and `cordova-plugin-purchase`; the App
Links + `stackd://` intent filters are in `android/.../AndroidManifest.xml`,
the Universal Links entitlement in `ios/App/App/App.entitlements`. After
`npm install`, `npx cap sync android` regenerates the gitignored
`android/capacitor-cordova-android-plugins/` and `assets/public`.

## Import and export (1.1.0)

**`docs/import-export-plan.md` is the reference** (§9 has the IE-1…IE-7
as-built notes). Settings' Data card: Online banking, *Import and export*
(`Components.ImportExportSheet` → `#import` / `#export`), *Backup*
(`#backup`, `Views.BackupView`: the six backup exports and the old restore
input `#import-csv-file`) and Import rules.

- **Two import modes.** `StackdImport.importText(text, {mode})`:
  `'restore'` (Backup's file input) routes exactly as before 1.1.0 and never
  writes a ledger or QIF file; `'commit'` (the Review screen's Import) also
  takes ledger files (MoneyStats, Stack'd's own export) and QIF.
  `analyzeText` says what a text is without writing; `checkText` runs the
  real commit inside `Store.dryRun`, so Review's figures are the import's
  own. Nothing of a file is ever stored — the Import draft
  (`Views._ImportDraft`) lives in memory only.
- **The ledger file** (`StackdExport.buildLedger` / `exportLedger`) is
  MoneyStats' 17-column layout with headers and words (`ledger.col.*`,
  `ledger.word.*`) **in the app language** — the one deliberate exception to
  "CSV headers stay English": it is an interchange format the importer reads
  back in every language. Backups stay English. A shipped `ledger.col.*` /
  `ledger.word.*` value may only gain aliases, never change, or old exports
  stop importing. Export settings persist in `exportPrefs`
  (`SET_EXPORT_PREFS`, `getExportPrefs`); the period is per visit.
- **Bank files from `#import`** reach `#import-map` with the rows Check read
  and the settings overrides (`_ImportShared.start(…, {rows, dateOrder,
  decimal, factor})`); Backup's input still re-reads them the old way.
- `tests/e2e/import_export.spec.js` covers both screens; the ledger engine
  has `ledgerImport.test.js` / `ledgerExport.test.js`.

## Stack'd Pro — one-time unlock (v1.13)

`window.Pro` (`src/pro.js`, loaded after `bank-connect.js`) owns the free
plan and the €4.99 non-consumable `stackd_pro`. **`docs/pro-unlock.md` is the
reference.** Free plan = up to `Pro.FREE_ACCOUNT_LIMIT` (2) accounts and the
default categories; Pro lifts both. Gating is **UI-only** — `ADD_ACCOUNT` /
`ADD_CATEGORY` stay ungated in the store so imports and tests keep working;
`EditAccountView`/`EditCategoryView` render `Views._proLockedPage` in new
mode, and the transaction form's "New category" shows
`Components.ProLockModal`. Existing data is never hidden (grandfathering).
The entitlement is **local** (`state.pro` under `stackd_v1_pro`, `SET_PRO`,
kept on `RESET_APP`) — no broker: the product rides Bank Connect's
cordova-plugin-purchase session (`BankConnect.initStore` registers it and
routes its `approved` transactions to `Pro`, never to the broker). The
purchases screen is `#purchases` → `Views.PurchasesView` (one-time tab +
subscriptions tab; the subscription purchase itself stays in
`PaywallModal`). E2E stub: `window.__STACKD_PRO_STUB__`.

## Store launch (v1.14)

`docs/launch-plan.md` is the reference for the first Play/App Store release
(blockers, owner vs assistant tasks, decisions); `docs/release-checklist.md`
is the mechanical build-and-ship list for every release. Three things that
bite if forgotten:

- **`package.json` `version` is the single source of the version number.**
  `npm run version:sync` rewrites the `<title>`, the Android
  `versionName`/`versionCode` and both Xcode versions;
  `tests/unit/versionSync.test.js` fails if they drift. `versionCode` =
  `major*10000 + minor*100 + patch`, and neither store accepts a build number
  twice — a replaced upload needs a PATCH bump.
- **Any new purchase surface needs `Components._legalLinks(prefix)` +
  `_bindLegalLinks`** — both stores want *Terms of Use* and *Privacy Policy*
  reachable by those names next to a price, and a price must always name its
  period (`bank.pricePerMonth` / `bank.pricePerYear`).
- **`BankConnect.brokerUrl()` defaults to PRODUCTION.** Only a browser dev
  server on localhost falls back to staging; `window.__STACKD_BROKER_URL__` is
  the explicit override. The Capacitor WebView origins (`https://localhost`,
  `capacitor://localhost`) must stay in the broker's `ALLOWED_ORIGINS` or every
  native request fails CORS preflight.

## UX review round (1.2.0)

**`docs/ux-review-1.2-plan.md` is the reference** (item map UX-1…UX-11,
decisions, "As built"). Comment tag `// 1.2.0 (UX-N)`.

- **Home graph (UX-1/3).** `DashboardView` shows a two-pane pager
  (`#home-pager`): the balance curve from `Store.computeBalanceSeries({range,
  accountIds, categoryIds})` (ranges 1w/1m/6m/ytd/1y/max, one running-sum pass,
  every cutoff clamped to today, trend-coloured) and the 12 monthly net bars
  (EOM, "End of month" caption; tap → Analytics). Range chip and pane live on the
  view object (session only; a chip tap redraws without a dispatch). Home no
  longer calls `computeGraphBalances` and the saved `expandedGraphFilters.interval`
  only drives the expanded sheet, which keeps its per-account lines. Both charts
  are tracked on the view and destroyed before every re-create and in `destroy()`.
  `#chart-card-container` stays the expanded-sheet trigger.
- **Rings (UX-7).** Every doughnut goes through `Components.RingChart`
  (flat solid arcs since 1.2.2 HG-5 — no gradient, glow or badges; `--ring-cutout` 66 %).
  The sweep plays only on entry: `attachEvents(…, isEntry)` → `Widgets.attachSection
  (root, state, {isEntry})`; every other render uses `animation: false`.
- **Widget drag (UX-5).** Long press → edit mode with wiggle + x badges (x asks
  "Remove widget?"); the same gesture drags. The drag is DOM-only until release
  and dispatches once; `Widgets.destroyCharts()` also ends a drag. The move-up/
  down arrows stay visually hidden for keyboard and tests. `widget-card--auto`
  is the one auto-height card (`accountBalances`, large only). Preview ids are
  `__preview__[:size]` (the add-widget size rail mounts one chart per slide).
- **Tag links (UX-9).** `stackd_v1_tagLinks` = `{tag: [categoryId|null…]}`
  explicit links; `Store.getTagLinks(tag)` = explicit ∪ derived from saved rows.
  Actions `LINK_TAG`/`UNLINK_TAG`/`DELETE_TAG`/`SET_TAG_LINKS`. Every tag goes
  through `Store.normalizeTag` (rejects `__proto__`; lookups use own-property
  checks). The form's Tags field opens `Components.TagPickerSheet` (category's
  tags first, then all alphabetical; Apply links silently). The categories CSV
  has a 5th `tags` column.
- **Attachments (UX-10).** `window.Attachments` stores files outside
  localStorage: Filesystem `DATA/stackd_attachments/<id>.<ext>` on native,
  IndexedDB on the web; a transaction carries only metas
  (`attachments: [{id, name, type, size…}]`, on the expense leg of a transfer,
  first member of a series). Cleanup is a diff at `_settleChange`
  (`_dropDetachedAttachments`); the boot sweep is skipped when there are no
  transactions. Images are re-encoded; one the WebView cannot decode (HEIC on
  Android) is refused. The transactions backup has an `Attachments` metadata
  column (trusted in a Stack'd export only) — **bytes are never in a backup**.
  `StackdExport.exportReceiptsPdf` merges photos + PDFs with the vendored
  `window.PDFLib`; `_shareNative(name, text | {base64})`.
- **Amount caret (UX-8).** iOS WebKit leaves the system caret behind when a
  focused field scrolls with its container, so the big amount fields
  (`#tx-amount`, `#dsim-principal`) draw their own: `Components.AmountCaret.attach(input)`
  hides the system caret (`.amount-input--own-caret`) and blinks a bar in an
  invisible text copy laid over the input, split at the selection. A new
  `.amount-input` field must attach it too. `KeyboardManager` never scrolls a
  field that is already visible and never smooth-scrolls a focused one.
- **Backup page (UX-11).** `window.StackdBackup` (`src/backup.js`): one JSON
  bundle of the six backup CSVs (collected through `StackdExport._sink`),
  restored as ONE change by `StackdImport._restoreBundle` (`analyzeText` says
  `kind: 'bundle'`). Targets: iCloud Drive through the local
  `plugins/stackd-cloud` plugin (`Capacitor.Plugins.StackdCloud`; needs the Mac
  build + iCloud capability), else Filesystem Documents/DATA, web = download.
  Daily backup is opportunistic (open/resume ≥ 24 h, native only, guarded);
  prefs in `stackd_v1_backupPrefs`, history in `stackd_v1_backupLog` (20 rows,
  10 newest automatic files kept). After `npm install`, `npx cap sync`.

## Build 10202 round (1.2.2, in progress)

Comment tag `// 1.2.2 (HG-N)`; the CSS block is appended at the end of
`components.css`.

- **Drag-to-read on the Home graphs (HG-1).** Each Home chart has a
  `.home-scrub-zone` laid over its plot area only (`DashboardView._scrubPlugin`
  places it after every Chart.js layout), so swipes on the chips, axis labels,
  pane head and gutters still page `#home-pager`. `_wireScrub` owns the gesture:
  sideways drag or a 280 ms hold reads values (touchmove cancelled + `touch-action:
  pan-y`), a vertical drag scrolls, a plain tap keeps its click (curve → expanded
  sheet, bars → Analytics), a mouse reads on hover. The curve reads into the header
  (`#dash-total`, `.dash-var-today`, `dash.scrubSince`), the bars into the pane-head
  caption — DOM-only, never a dispatch. Both Home charts run with `events: []` and
  tooltips off. `Components.Haptics` (`@capacitor/haptics` via `Capacitor.Plugins`,
  no-op on the web) ticks per point. Real-touch e2e: `home_graph_scrub.spec.js`
  (CDP touch; wait for `#splash-screen` to detach first).
- **Add-widget size rail (HG-2).** No sunken `.widget-preview-stage` panel; the
  rail is full-bleed, each slide is its card's width (small = the true half-row
  width, wide = `100% - 88px` so the other size peeks), `::before/::after`
  spacers (from `data-first`/`data-last`) centre the end slides, and a slide's
  resting scroll position is its centre on the rail's centre — never
  `idx × clientWidth` (`slideLeft`/`nearestSlide` in the modal; the e2e helpers
  use the same formula). `paintRail` scales/fades the off-centre card from the
  scroll position; a tap on the peeking card brings it in.
- **One title line (HG-3).** Every top-level page title (and Home's "Total
  balance") starts `--space-8` (32 px) below the view area. Sticky-bar pages
  (Budget, Analytics) get it from `.history-header-sticky > .page-header`;
  History steps only its title down so its tall right column doesn't grow the
  bar. The Loans hub is a tab-level page: no back link. A new top-level page
  must land on the same line — `page_titles.spec.js` checks them all.
- **Hidden balances (HG-4).** `state.privacy = {hide, shake}` under
  `stackd_v1_privacy` (`SET_PRIVACY`, `getPrivacy`; per-device, outside the
  backup, reset by `RESET_APP`). `Store.isMoneyMasked()` = hide on AND
  `activeView === 'dashboard'`; then `formatCurrency` returns sign + symbol +
  `••••` (no length hint), so every Home surface, chart callback and sheet
  opened from Home is masked and other screens are not. Percentages stay.
  Files and prices pass `formatCurrency(v, ccy, { plain: true })` — a new
  export or price path must too. Home shows `#privacy-pill` →
  `Components.HiddenBalancesSheet` (Show / Done). `Components.PrivacyShake`
  (devicemotion, 3 jolts > 13 m/s² in 900 ms, 1.5 s cooldown) runs only while
  Home is mounted (`DashboardView._wirePrivacy`, stopped in `destroy()`); the
  Settings switch asks `DeviceMotionEvent.requestPermission` (the Capacitor iOS
  bridge grants it silently). iOS Safari gives motion only on https.
  HG-13 (`docs/hidden-balances-motion-plan.md`): on Home every hide/show goes
  through `DashboardView.setHidden` — balls pop over the digits (cascade,
  LIGHT tap per ball + HEAVY seal), then ONE `SET_PRIVACY`; the reveal (same taps)
  mirrors it. DOM-only `.money-cloak` wrappers, unwrapped after; reduced
  motion = fade. A new way to hide/show from Home must call `setHidden`.
- **Rings and legends (HG-5).** `RingChart.config` only sets cutout 66 %,
  spacing 2, radius 6, no border, and the entry sweep — no plugin, nothing
  painted over Chart.js. (HG-8: the Goals ring passes its own
  `CategoryRing.plugin()`, which only moves arc radii while drawing — keep it.)
  Legends carry the colour on the category icon (like
  the Home account tiles): Analytics rows (`.list-item-icon` `color`), the
  large categories widget (`.widget-legend-icon`) and Budget rows, whose icon
  and ring arc read one map per pass (`_passTotals.ringColors`). No colour bars
  or dots.
- **Category rings (HG-8, `docs/category-rings-plan.md`).** Colours come only
  from `Components.CategoryPalette` (8 slots ≥ 3:1 on both themes, no red —
  red means over budget; default categories fixed, other ids hashed; `assign()`
  is unique per ring and stable per set of categories; stored category colours
  are not read). `_assignColors` wraps it, so Analytics and Home follow; the
  Smart Insights split bar takes the colours (and order) of a Home categories
  ring on all accounts in Top mode through `Insights._categoryParts` (P3).
  Colours are unique per ring, so a category sharing a slot (Rent / Loan
  Payment…) can differ between rings over different sets — accepted. The
  Home categories ring has no tooltip and no Chart.js events (a tap opens
  Analytics).
  `CategoryRing.fold` caps a ring at 6 slices (5 + Others from 7, Others
  slate `#64748b`, never one member). The Goals ring: slices biggest first,
  then the remaining track (none when overspent — the red OVERSPENT centre
  carries it); row icons wear their slice colour, slate inside Others, none
  off the ring. Tap-to-focus lives on `BudgetView._ringFocus` (never
  dispatched): Chart.js `events: []`, `hoverOffset: 0`, padding 7 (resting
  size unchanged), one hit test on `#budget-ring-box` over `CategoryRing.hitZones`
  (a drawn slice always answers for itself; a slice under 24° also gets a halo over the track), real `.ring-arc-btn` buttons (pointer-events none) for
  keyboard/screen readers, a badge (icon, then icon + share of spending at 0.9 s —
  one end state on every path, at once under reduced motion; the pill grows
  away from the centre and `CategoryRing._fitBadge` keeps it inside its card,
  refitted on resize; a leaving pill fades where it is (`.is-leaving`) and
  `_resetBadge` re-arms it; root ≥ 20 px = large text: readout below the
  ring, no badges), `Components.Announcer` for pointer taps only.
  A re-render restores the focus in its final state; the tab switch and
  `destroy()` drop it and its timers. E2E: `ring_focus.spec.js` (it turns the
  suite's reduced motion off and waits for the entry slide).
  P2: the controller is shared — `CategoryRing.layout/overlayHtml/readoutHtml/
  select/wire` with a host object per ring; the Analytics donut (220 px
  `#analytics-ring-box`, `CategoryDonutChart._focus`, `dropFocus()`) uses it,
  no tooltip. A new ring = a host, not a copy. The donut binds only
  `.category-donut-card .chart-toggle-btn[data-type]` (the balance chips share
  the class).
- **One bar look (HG-6).** Every bar chart uses Home's monthly-net style
  through `NetFlowChart.barStyle(values, {emphasizeLast})` / `barFill(v, pal)`:
  solid fills in the theme trend pair at 0.9, radius 6, no outline (Home keeps
  its earlier bars at 0.55; Analytics draws them all equal). Axes that keep
  labels use `NetFlowChart.quietGrid(pal)` (hairlines, zero line = baseline).
  Analytics, Income vs Expenses and Savings follow it; a new bar chart must too.
- **Smart Insights page (HG-7, P1).** `docs/smart-insights-plan.md` is the
  reference (§11 "As built"). Insights left Home: `#insights` →
  `Views.InsightsView` → `Insights.renderPage/attachPage`, reached from a 5th
  tab (`lightbulb`). Tab and page are "Smart Insights"; other languages use
  their own words, never one close to Analytics (§3.4). A rule is `{id, family, minTier, nameKey,
  compute(facts, state)}`; `family` is the page section; items carry
  plain-text `head`/`body` built by `Insights._t` (params escaped, no markup in
  the dictionary), a `figure` from `formatPercent` /
  `formatCurrency(v, ccy, {whole: true})`, an `href` (+ optional `filters`
  applied on tap). Data tiers come from rows counted by the aggregate rule;
  attention items rank first, insights by score + a daily offset. Every
  insight is a real `<a>`; rows wrap at large text — a new row type must pass
  the 200 % reflow and focus-clearance e2e in `insights.spec.js`.
- **Smart Insights widget + tab order (HG-7, P2).** `registry.insights` is
  opt-in (no seed) and delegates to `Insights.renderWidget/attachWidget`;
  the large card shows one item per rule `group` (catalogue family), so a new
  rule needs a `group`. `autoHeight: 'large'` grows only the large card. The
  tab bar after Home is `state.navOrder` (`stackd_v1_navOrder`,
  `SET_NAV_ORDER`, `Store.NAV_TABS`/`normalizeNavOrder`, reset by
  `RESET_APP`, not in the backup); `BottomNav.TABS`/`tabs()` build the bar and
  `main.js` rebuilds it when `BottomNav.key(state)` changes. A new tab needs
  an entry in both `NAV_TABS` and `BottomNav.TABS`. Settings → Tab bar moves
  tabs with Move up/down (focus kept, `Components.Announcer` live region)
  or a grip drag.
- **Smart Insights rules (HG-7, P3).** Rules read the one facts pass
  (`Insights._facts`: month totals, pace, per-category budget fixed/linear
  spend, next-7-days, overdue unpaid) — a new rule adds to that walk rather
  than scanning the ledger again. Budget rules go through
  `Insights._budgetStatus` (Goals' `getBudgetForMonth` + a projection that
  never runs recurring/future rows on at a daily pace). An item may carry
  `actions: [[type, payload]…]` dispatched on tap (budget rules open Goals on
  this month via `SET_MONTH_FILTER`). Never put a month name after an
  eliding preposition in a dictionary value (*d'octobre*).
- **Smart Insights opening in place (HG-7, P4).** All 21 types of the plan
  are built. An item may carry `go()` instead of navigating (the balance
  graph sheet, `Components.RecurringPaymentsSheet`, Goals' limit editor via
  `BudgetView.editCategoryId`); one that opens a sheet sets `sheet: true` so
  its link carries `aria-haspopup="dialog"`. Every rule needs a `group`
  (`insights.test.js` checks the families). No article or eliding
  preposition before a placeholder value (*il {pct}*, *de {name}*,
  *a {date}*). E2E per destination: `insights_destinations.spec.js` (clock
  pinned).
- **Account icons (HG-9).** Every account list wears the Home tiles' look
  (`.wallet-card-icon-box`): the account's icon in its colour on the neutral
  circle — the Account balances widget (`.widget-balances-icon`), Settings →
  Manage accounts (`.account-icon`) and the expanded graph's account filter
  (`.account-icon--sm`, also the key to that account's line). Never a white
  icon on a colour fill, a colour square or a dot; a new account list must
  follow.

- **Period picker (HG-10, `docs/period-picker-plan.md` §0; built 2026-11-07).**
  History and Analytics show one `‹ [November 2026] ›` bar
  (`Components.PeriodBar`: `#period-prev/label/next-<page>` — since the
  2026-11-08 phone check the arrows are primary-filled circles outside the
  pill, the pill is the label alone (no chevron, min-width 176 px so month
  steps never move the arrows); Budget's month switcher wears the same
  `.period-row`/`.period-arrow`/`.period-pill` markup (its own ids); every
  sticky-bar title has 24 px under it (`page_titles.spec` checks the gap and
  that the three bars line up); ‹ › and a picked period open at the top via
  `PeriodBar.toTop()`; a context row with
  `#period-now-<page>` and one `[data-filter-kind]` chip per filter kind,
  `filterButton()` = `#btn-filter-<page>`) and one `Components.PeriodSheet`
  (Month · Year grid + a custom-range calendar step whose "‹ Period" carries
  `[data-back-dismiss]`). `main.js` restores focus by `[data-focus-key]` after
  a re-render. The old `AdvancedFilterBar` / `CustomRangeModal` /
  `PeriodPicker` are deleted (P5). The units are Month · Year only and there
  are no preset ranges (owner's decisions); legacy `week` / `today` periods
  still read. P4: `FilterModal` is a
  dialog; History's has Order at the top, Analytics' has none and sends no
  sort; Reset keeps the order; Settings has no History sort row. P1 (model): month/year periods are
  anchored on their first day (`Store._anchorPeriod`, BUG-64); ‹ › go through
  `Store.stepPeriod` (a new object; a custom range steps by its length, whole
  months by months); a replace keeps the saved sort; the Analytics bar tap
  opens the bar's own month/year and never sends a sort; hand-offs go
  through `UPDATE_FILTERS` (never write `historyFilters` directly); History
  prunes its selection to listed rows; `Store.periodLabel` /
  `currentPeriodLike` name the period and the back-to-now target. P2
  (Analytics): a custom range draws bars (`Store._customNetFlowBuckets`:
  daily ≤ 31 days, weekly ≤ 93, monthly ≤ 36 months, yearly; buckets carry
  `kind`), and the % badge names the compared window
  (`analytics.vsPeriod` + `Store.comparisonLabel`).
- **Account order (HG-12, `docs/account-order-plan.md`).** The user's
  order lives in `stackd_v1_accountOrder` (ids; per device, not in the
  backup; `SET_ACCOUNT_ORDER`, pruned by `_pruneAccountRefs`, cleared by
  `RESET_APP`). Lists on screen read `Store.orderedAccounts()` (no saved
  order = alphabetical; `state.accounts` stays alphabetical on disk); a new
  account goes to the end. Home's tiles have no DEFAULT chip — the default
  account is only a setting (New Log preselect) — and a 450 ms hold drags a
  tile (`DashboardView._wireTileDrag`, one dispatch on release).
  Settings → Manage accounts reorders with Move up / Move down + a grip
  (`OthersView._showAccountsSheet`, the Tab bar's rows). Every account list —
  `createAccountOptions`, the Filter sheet, the graph filter, widget chips,
  the balances widget inside its type groups — reads `orderedAccounts`; a new
  account list must too.
- **History rows (HG-11, `docs/history-rows-plan.md`).** No Select button:
  a 450 ms long press selects, and the row's icon turns over to a check
  (`.tx-icon-flip`; `TransactionsView._selRendered` diffs the selection so
  only a changed row flips). Every row gesture lives in
  `TransactionsView._wireRows` (pointer events, `touch-action: pan-y`, one
  non-passive touchmove that cancels only a sideways drag — without it
  Chromium eats the first tap after a swipe). Swipe actions stay hidden
  until a row opens (`.is-open`); a scroll or a tap outside closes it.
  Row amounts (P2): spending `.tx-amt-expense` (neutral), transfers
  `.text-transfer` (blue), income green — in History, Latest and Upcoming;
  `.text-expense` stays red for nets and the form. History rows pass
  `hideDate` (the day header carries it) and sit in a compact
  `.history-list`.

- **Phone widgets (HG-15, `docs/phone-widgets-plan.md`).** System widgets
  (iOS WidgetKit + Android AppWidget) draw one JSON snapshot that
  `window.StackdWidgets.buildSnapshot` (`src/widgets-native.js`) builds from
  the Home cards' own data builders — never recompute a figure there. Amounts
  are masked whenever `privacy.hide` is on (any screen); texts go through
  `_clip`. `sync()` writes through `Capacitor.Plugins.StackdWidgets` only when
  the content hash changed; without the plugin it is a no-op. A new Home-card
  rule that a widget shows must reach the snapshot through that card's builder.
  Native side: `plugins/stackd-widgets` (Android `AppWidgetProvider`s + the
  writer plugin; iOS writes to the App Group `group.com.stackd.finance`),
  `ios/App/StackdWidgets` (WidgetKit extension; its Xcode target comes from
  `tools/ios/add-widget-target.rb`, and `tools/version.cjs` expects 4 version
  lines). Taps arrive as `stackd://open?to=…` → `StackdWidgets.openUrl`
  (fixed whitelist). Android layouts and the gallery words for both
  platforms are generated by `tools/widgets/*.cjs` — edit those, not the
  XML/xcstrings. Android widgets can't use a bare `<View>` (RemoteViews).

## Shake fix, all currencies and App lock (1.3.0, in progress)

**`docs/privacy-currencies-plan.md` is the reference** (decisions D1–D7,
A1–A9, "As built"). Comment tag `// 1.3.0 (PL-N)`.

- **Shake to hide (PL-1).** `PrivacyShake.armPermission` stays armed until
  iOS answers `granted` (or a real `denied`): a thrown call — the first
  touch after a launch often ends a scroll, which iOS does not take as a
  gesture — is retried on the next click / touchend. `main.js` arms it at
  boot. On iPhone `StackdPrivacy.startShake()` (CoreMotion, no permission)
  runs next to the web listener; both end in `PrivacyShake._fire`, whose
  cooldown makes them count once. A new detector must go through `_fire`.
- **Currencies (PL-2).** `Store.CURRENCY_CODES` is every active ISO 4217
  currency except the seven that count in thousandths (D6: amounts are kept
  in cents). There are **no dictionary keys per currency**: names come from
  `Store.currencyName` / `currencyLabel` (`Intl.DisplayNames` in the app
  language; plain text — escape it), signs from `Store.getCurrencySymbol`
  (the system's narrow symbol in a fixed English locale; the five originals
  pinned; an unknown code shows the code, never `$`; always markup-safe). A
  figure is built with `Store.currencyPrefix` (a word sign takes a no-break
  space: `CHF 12.00`, `R12.00`). Anything that finds amounts in text uses
  `Store.moneySymbolPattern()`, never a literal `[$€£¥]`. `SET_CURRENCY`
  takes three capitals or nothing. `Components.CurrencyList` is the one
  searchable list (hosts: `Components.CurrencyPicker` for Settings and the
  account form — still pick-then-Done, BUG-01 — and the onboarding sheet);
  the account form's `#edit-acc-currency` select is a hidden value holder.
  Onboarding preselects `Store.regionCurrency()` (EUR when unknown; the e2e
  browser is en-US, so USD there). A sign laid over a field goes through
  `fitAmountSign` (views.js).
- **App lock (PL-3).** `window.AppLock` (`src/app-lock.js`) + `state.appLock`
  under `stackd_v1_appLock` (`SET_APP_LOCK`, `getAppLock`,
  `normalizeAppLock`; per device, outside the backup, removed by `RESET_APP`).
  A 4-digit PIN of the app's own — only its PBKDF2 hash and salt are stored —
  with biometrics as a shortcut. It is a screen gate, not encryption.
  `main.js` calls `AppLock.boot()` right after `Store.init()` (the lock is up
  before the first render) and `ready()` once the splash is gone (the
  biometric prompt). `#app-lock` sits above every sheet and makes `#app`
  `inert`, so **anything the lock itself shows must live inside `#app-lock`**
  (a Modal would be underneath). Leaving / returning: `pause` / `resume` and
  `visibilitychange` stamp the moment the app left; a return after
  `delay` (0 | 60 | 300 s, default 60) locks; nothing is stamped while a
  system prompt of ours is up. Wrong PINs count wherever typed; the 5th
  starts a wait (30 s, 1 min, 5 min, 15 min). Forgot PIN = the phone's own
  screen lock turns the lock off, offered only when `deviceSecureAtSetup`.
  `Router.handleBack` asks `AppLock.handleBack()` first. Settings →
  Privacy shows the rows only where `AppLock.available()` (the phone apps;
  the web build has none). Tests and the dev server use
  `window.__STACKD_LOCK_STUB__` (`status` / `authenticate` /
  `setPrivacyCover`).
- **`plugins/stackd-privacy` (PL-4).** `Capacitor.Plugins.StackdPrivacy`:
  `status`, `authenticate` (always resolves `{ok}` / `{ok:false, code}`),
  `setPrivacyCover`, `startShake` / `stopShake` + the `shake` event.
  Android: `androidx.biometric`; no `FLAG_SECURE` (it would block every
  screenshot) — `setRecentsScreenshotEnabled` on Android 13+. iOS:
  `NSFaceIDUsageDescription`. `nativeWiring.test.js` compares the Swift shake
  constants with `PrivacyShake`'s — change them together. After
  `npm install`, `npx cap sync`.

## 1.3.1 fix rounds (2026-11-21)

`docs/deep-test-fixes-1.3.1-plan.md` (ten gate bugs) and
`docs/deep-test-fixes-1.3.1-part2-plan.md` (five leftovers) are the references.
Comment tag `// 1.3.1 (BUG-NN)`.

- **Opening balance (BUG-179).** It cannot be deleted or selected in History:
  no bin on the row (`data-opening`), and `DELETE_TRANSACTION`,
  `DELETE_BULK_TRANSACTIONS` and the two selection actions ignore it. Only
  `UPDATE_ACCOUNT` changes it and `DELETE_ACCOUNT` removes it. Its row title is
  "Opening balance" (`export.txType.opening_balance`), never the category name.
- **Tags from files (BUG-216).** The ledger importer reads tags with
  `Store.normalizeTag` and reuses a tag held only in its pre-1.2 folded form.
  `_foldTag` is now only that lookup — never the reader.
- **Loan Track form (BUG-75).** `Views._loanTrack()` + `#tx-loan-track`; a save
  that differs from the instalment asks once (`#loan-track-mismatch`,
  `opts.loanTrackOk`). `onSave` re-entries must spread `opts`.
- **Backup restore (BUG-188).** A bundle always asks through
  `Components.RestoreChoiceSheet`. Merge = `_bundleRun.keep` (accounts and
  budgets here are not written; `differCount` reports kept items that differ).
  Replace = `importText(…, { replace: true })`: `CLEAR_LEDGER` → the bundle →
  `SETTLE_RESTORE`, one change, after a `backupNow({ kind: 'before' })` copy
  that must succeed. Categories are never emptied (their ids must survive).
  The six single CSVs still upsert with no sheet. A new ledger slice must be
  emptied in `CLEAR_LEDGER`.

## Analytics breakdown (2026-11-22)

`docs/analytics-breakdown-plan.md` is the reference. Comment tag `// 1.3.2 (AB-N)`.

- Analytics lists **every** category on its ring and in its list (no Others);
  the Home categories widget, Goals and the Insights split bar keep the fold
  (`_capData`). The ring box is sized per render (`_boxSize`, ≤ 280 px,
  cutout 58 %) and redrawn on a resize; `CategoryRing.labelPlugin(labels)`
  writes a slice's share only where it fits — Analytics only.
- `CategoryPalette` has 12 slots; `assign(ids)` takes ids in ring order and,
  past 12, never gives two neighbours one colour. A new slot must pass the
  contrast test (both cards, both icon discs, white icons).
- A category row is a `Components.SwipeRows` row (Tags / Transactions);
  tags open under it (`Components.CountRing`); a tag or the list opens
  `Components.TransactionListSheet` (rows from `Store.categoryTransactions`,
  the ring's own filter). A sheet row opens `#edit?id=…&from=analytics`, and
  the form leaves to `AddTransactionView._exitRoute()`.

## Quick add (1.4.0, branch `quick-add`)

`docs/quick-add-plan.md` is the reference (decisions Q1–Q14, rules A1–A7,
phases QA-1…QA-8). Comment tag `// 1.4.0 (QA-N)`. It replaced the dropped
"Add by voice" (`docs/voice-assistant-prd.md`, kept as a record): there is no
microphone or speech engine of our own — voice is the keyboard's own mic.

- **Engine.** `window.QuickAdd` (`src/quick-add.js`, after `store.js`):
  `parse(text, {today, lang, state})` → a draft (type, amount, account(s),
  `defaultAccountId`, category + `categoryFrom` name|word|history, date,
  tags/newTags, note, repeat, `issues` multi|repeat|future|currency). It reads
  the store and never writes. Amounts go through `Store.parseAmount`; names
  match ignoring case, accents, spaces and `_`. Word lists for the five
  languages live in `QuickAdd.W` / `CAT_WORDS` (default categories by id —
  never in the dictionaries; `docs/quick-add-words-it-pt.md` is the review
  copy). A guess prefers the user's history (`_learnIndex`, most recent use
  wins). `suggestCategories(type)` gives Q3's three picks.
- **UI.** `Components.QuickAddCard` sits at the top of the + menu
  (`BottomNav.render`); typing is DOM-only. The menu is `inert` while closed,
  widens to the screen (max 440 px), hides `.qa-tiles` while a line is typed
  and, while the line has focus, rides above the keyboard (`_place`,
  `visualViewport`; `body.keyboard-active .bottom-nav.qa-focused` keeps the bar).
  The line carries `data-kb-own`, so `KeyboardManager` never scrolls it.
- **Save** sends the same `ADD_TRANSACTION` / `ADD_TRANSFER` as New Log (opening
  dates through `OpeningDateSheet`), then `Components.Toast` (6 s, Undo; one at
  a time; pauses on focus). Undo deletes the new rows (found by id diff) and a
  moved opening date. The toast leaves the amount out while `isMoneyMasked()`.
- **Open in form** fills New Log through `window._draftTxFormState` with
  `quickAdd: true`; the form then calls `Router.markPrefilled()`, so close/Back
  ask "Discard changes?" until the route changes.
- E2E: `tests/e2e/quick_add.spec.js`; unit: `tests/unit/quickAdd.test.js`.

## Tag picker: create and manage (1.4.0)

`docs/tag-picker-plan.md` is the reference (decisions T1–T7). Comment tag `// 1.4.0 (TP-N)`.

- `Components.TagPickerSheet`: **+** opens a New tag box (focused in the tap, so iOS raises the keyboard); a search that names no tag shows `#tps-create` ("Create #name"). Nothing is saved before ✓ (created tags link on Apply, as before).
- A 450 ms press (a 10 px move cancels; right click / context-menu key / Shift+F10 too) opens `.tps-menu`: Edit (`TagEditSheet`), Remove from {category} (only in the category section; no rows → silent `UNLINK_TAG`, rows → `TagEditSheet {removeCategory}`: lose the tag or move, never keep), Delete (`#tps-del-yes`). A tag created in the picker and not yet applied has no menu.
- Everything the menu does is **silent** (`EDIT_TAG` / `DELETE_TAG` / `UNLINK_TAG` take `silent`): the form under the picker keeps its fields. `onTagsManaged({from: to|null})` lets the form follow a rename / merge / delete even when the picker is closed with ✕.
- The New tag box, Delete box and menu are their own `.modal-backdrop.tps-layer` (z 10001; `TagEditSheet` opened from the picker is 10002), so Back closes the top one first. A long-press release must not close the menu (600 ms guard on its backdrop; a visually-hidden `[data-back-dismiss]` serves Back).

## Keyboard out of the way (1.4.0)

`docs/keyboard-plan.md` is the reference (decisions K1–K4). Comment tag `// 1.4.0 (KB-N)`.

- **Sheets close the keyboard (KB-1).** `KeyboardManager._watchSheets` watches `#modal-container`: a new `.modal-backdrop` (or one turning `.open`) blurs a text field OUTSIDE it (`KeyboardManager.dismiss(except)`). A sheet that focuses its own field keeps it. New sheets get this for free — mount them in `#modal-container`.
- **Touch closes it (KB-2).** With the iOS accessory bar gone, a touch tap outside any control (`KEEP_SELECTOR`: fields, buttons, labels, roles, `.toggle-switch`, `.amount-input-group`, `[data-kb-keep]`) or a drag over 12 px that starts outside the field blurs it. Mouse use is unchanged. New log still focuses the amount on open (K1).
- **Theme colours (KB-3).** `:root { color-scheme }` follows `data-theme` (end of `components.css`), so WebKit's keyboard and native pickers follow the app theme; date/time fields `inherit` it.
- **No ‹ › ✓ bar (KB-4).** `StackdBridgeViewController.hideFormAccessoryBar()` (`ios/App/App/SceneDelegate.swift`) gives WKWebView's content view a subclass whose `inputAccessoryView` is nil — no Keyboard plugin. `nativeWiring.test.js` checks it. Only visible in an iOS build.

## Money pad (1.4.0)

`docs/money-pad-plan.md` is the reference (decisions M1–M4). Comment tag `// 1.4.0 (MP-N)`.

- **Sums.** `Store.evalMoneyInput(text)` → `{value, isSum, error: null|'div0'|'invalid'}`; `Store.parseMoneyInput` is the reader for every typed money field (+ − × ÷, `*` `/`, parentheses, × ÷ first, a leading/after-`(` minus negates, trailing operator ignored, missing `)` closed, each number through `parseAmount`). Imports and Quick add keep `parseAmount` — never read a file's amount as a sum.
- **Pad.** `Components.MoneyPad` (init in `main.js`): a field with `data-moneypad` gets a live `.mp-result` line (every device) and, on a touch screen (`(pointer: coarse)`; tests force `window.__STACKD_MONEYPAD__`), the docked `#money-pad` instead of the keyboard (`inputmode="none"` while focused, restored after). Keys insert at the caret and fire `input`; they never take focus. Last key = `=` while the field holds a sum, `✓` otherwise. Done / leaving the field / Back (`Router.handleBack` → `'pad'`, before sheets) commit the result. The pad lives in `<body>` (z 10050), not `#modal-container` (KB-1 would close it). A new money field adds `data-moneypad` and reads with `parseMoneyInput`.
- Fields: `tx-amount`, `tx-received-amount`, `bdg-amount`, `dsim-principal`, `dsim-down`, `dsim-er-amount`, `dsim-ex-amount`. Edit Account's opening balance is NOT one (it fills digits from the right and has its own sign button).

## Analytics upcoming note (1.4.0)

`docs/upcoming-note-plan.md` is the reference. Comment tag `// 1.4.0 (UN-N)`.
The note under Analytics' balance is always two centred lines: info icon +
sentence (`analytics.upcomingIncluded/Excluded`), then
`analytics.upcomingTotal` ("Upcoming total: ±amount", the amount never wraps).
Since 1.4.0 CU the period-end view shows only the first line (its figure holds
the total). Switching Today ↔ period end counts the big balance, the Net change
and the % pill from the old values to the new ones (`Components.CountUp`, 0.7 s,
none under reduced motion; `AnalyticsView._rollFigures`, only when the mode alone
changed). `docs/balance-switch-plan.md` is the reference.

## Opening-balance category (1.4.0)

`docs/opening-balance-plan.md`. `cat_balance` (stored name "Adjustment") only
holds opening balances: it belongs to the account. Every list you pick, browse
or budget from goes through `Store.pickableCategories()` (Categories, Goals,
New Log, pickers, filters, tag move targets); names go through
`Store.categoryLabel()` ("Balance correction" for an old hand-made entry).
`SAVE_BUDGET` ignores it and `_healSystemBudgets()` drops a stored limit. A new
category list must use `pickableCategories`.

## Goals limit editor header (1.4.0)

`docs/goals-editor-header-plan.md`. The limit editor wears the edit pages'
header (`.bdg-editor-head`: icon + category name on one line with …, round ✕
`#btn-bdg-back`); Save is the `#btn-bdg-save` "Save Changes" button at the end
of the form. No page keeps the old centred ← title ✓ bar.

## Goals rows (1.4.0)

`docs/goals-rows-plan.md`. Comment tag `// 1.4.0 (GR-N)`. A Goals row has no
small ring: a 24 px bar (`BudgetView._barHtml`) carries the usage % inside the
fill (`_layoutBars` moves it left of today's tick or outside a short fill;
measured, so it runs after render and on resize) and, in the current month
only, today's tick. Rollover budgets (`isCumulative && startDate`) wear ↻ and
a line "base + carried over" / "Rollover · nothing carried yet"; monthly
budgets have neither. The Home Budgets widget is unchanged.

## Name on the phone (1.5.0)

Under its icon the app is called **Finance** on iPhone and Android (owner,
2026-12-24): `CFBundleDisplayName` in `ios/App/App/Info.plist` and
`ios/App/StackdWidgets/Info.plist`, `app_name` + `title_activity_main` in
`android/app/src/main/res/values/strings.xml`, `appName` in
`capacitor.config.json`. The same in every language. The store name stays
"Stack'd Finance", the brand on the app's own screens stays "Stack'd", and so
does the iCloud Drive folder (`NSUbiquitousContainerName`). A text that sends
someone to the phone's own lists (remove the app, phone settings, a widget's
placeholder) says "Finance" or "this app", never "Stack'd":
`nativeWiring.test.js` checks both.

## App icon (1.4.0)

`docs/app-icon-plan.md` is the reference. Comment tag `// 1.4.0 (AI-N)`.
The logo is 58% of the icon's width (`LOGO_WIDTH` in `tools/assets.cjs`, the
only place the logo SVG lives). `node tools/assets.cjs icons` renders the
sources in `assets/` (light, foreground, background, dark, tinted, monochrome);
`npm run assets:gen` = @capacitor/assets (splash) **then `tools/app-icon.cjs`**,
which writes every icon file: iPhone Light / Dark (see-through) / Tinted in
`AppIcon.appiconset`, Android adaptive layers at 72 dp with a `<monochrome>`
(Themed) layer and a full-bleed background. Never run `capacitor-assets`
alone: it drops Dark, Tinted and Themed. `appIcon.test.js` guards the files.

## Launch screen (1.4.0)

`docs/launch-screen-plan.md` is the reference. Comment tag `// 1.4.0 (LS-N)`.
The launch screen is the one-line lockup (logo left of "Stack'd") in white on
pure black, in every mode, on iPhone and Android (the web build keeps its own
`#splash-screen`). `node tools/assets.cjs splash` draws it; iOS shows the
2732 px square scaled to the screen height, so the lockup is 553 px wide there
(44% of an iPhone 16 Pro). Android's launch theme (`values/styles.xml`, no
night override) shows `@drawable/splash_lockup` from `tools/launch-screen.cjs`.
iOS starts the status bar white (`Info.plist` UIStatusBarStyleLightContent);
`main.js` hands it back through `window.__stackdLaunchDone()` →
`StackdLaunch.done()` (plugin in `SceneDelegate.swift`) when it hides the
splash. `npm run assets:gen` reformats one element of `AndroidManifest.xml`:
discard that change.

## Dark theme on black (1.4.0)

`docs/dark-black-plan.md` is the reference. Comment tag `// 1.4.0 (DB-N)`.
The dark theme sits on pure black with neutral greys (no blue tint): page
`#000000`, cards and sheets `#161616`, inner tiles and inputs `#0c0c0c`, pills
`#262626`, text `#f5f5f5` / `#a1a1aa` / `#8a8a93`. It was navy (`#0b0f19`,
`#161e2e`, slate). Colours set in JS for the dark side (`_themeColors()`, the
expanded graph, ring tracks) and the phone widgets (`Snapshot.swift`,
Android `values-night`) follow the same values. `darkTheme.test.js` fails on
any navy/slate surface colour left in code. A new dark colour must keep text
≥ 4.5 : 1 on the page, the cards and the inner tiles.

## Savings Goals (1.5.0, branch `goals`)

`docs/goals-plan.md` is the reference (decisions Q1–Q16, phases GL-1…GL-7 with
"as built" notes); `docs/goals-poc/` holds the clickable POC it came from.
Comment tag `// 1.5.0 (GL-N)`. Since 1.5.0 the old "Goals" tab (budgets) is
**Budget** everywhere; **Goals** is a new 6th tab (piggy bank) right after it.

- **Tab bar (GL-1).** `Store.NAV_TAB_AFTER` puts a missing tab after its
  neighbour. When a tab would be under 48 px the pill scrolls
  (`BottomNav._layout`, `.nav-pill--scroll`, `#nav-track`): N½ tabs show, fades
  mark hidden tabs, the current tab is kept in view.
- **Model (GL-2, "simpler model").** `state.goals` under `stackd_v1_goals`; a
  goal keeps its own plan of months `{id, ym, amount, paid, txRef?, kind:
  'month'|'oneOff'|'start'}`. **Goals never use the recurring engine.** Mark
  paid creates ONE ordinary transfer (`goalId` on both legs, `txRef` = its
  transferRef); saving into the From account itself records a set-aside with no
  transaction (Q14). History stays in charge: `_syncGoalLinks` (after every
  `GOAL_TX_ACTIONS` change and at boot) un-pays a month whose transfer is gone.
  A deleted account pauses its goals (`pausedReason: 'account'`). `goalPrefs`
  (income typed, dismissed suggestions, last new-month sheet) is per device.
  `RESET_APP` and `CLEAR_LEDGER` empty goals.
- **Engine (GL-3) and reader (GL-4).** `window.Goals` (`src/goals.js`, after
  `quick-add.js`) only reads: `typical` (last 3 complete months, recurring
  income only, one-offs left out), `room`, `level` (Comfortable ≥ 25 % left,
  Tight ≥ 10 %, At risk), `plan`, `recheck`, `leftover` (each budget's own
  limit, Q16), `irregular`, and `read(text)` — one typed line in five
  languages; what it cannot read stays null and is asked. Word lists live in
  `Goals.GW`; `docs/goals-words.md` is generated by
  `node tools/goals/words-doc.cjs`.
- **Screens (GL-5).** `Views.GoalsView` (`#goals`), `GoalView` (`#goal?id=`),
  `GoalFlowView` (`#goal-new`, Edit `?edit=`; in `Router.FORM_VIEWS`). Every
  change is previewed and confirmed on the Goals screens and keeps Undo
  (`RESTORE_GOAL` restores the record; transactions are never part of it).
  Suggestions are recessed "Suggested" cards with a sparkle; the action is the
  main button. A goal's transfer shows the goal in every transaction list.
- **Free plan (Q10/Q15).** One **active** goal (`Pro.FREE_GOAL_LIMIT`,
  `Pro.canAddGoal`; UI-only — `ADD_GOAL` stays ungated). Resuming a paused goal
  while another is active offers Pro or a swap.
- **Insights and Home (GL-6).** Smart Insights has a `goals` family (section
  after Needs attention, group `goals`); items only point, never act.
  `Views._GoalMonthSheet` shows once a month on Home (goals set up before this
  month), after the splash, the App lock and any open sheet.
- **Backup (GL-7, Q5).** The bundle's 7th file is `goals.csv` (`Name, Status,
  Target, GoalData` = the record as JSON); the transactions CSV appends
  `GoalId` (trusted only in a Stack'd export, via `Store.fileId`).
  `RESTORE_GOALS` keeps ids, keeps a goal already here on Merge, and re-links a
  paid line to its transfer through the restore's ref map
  (`StackdImport._goalRefMap`) or by the leg's GoalId + month + amount.
- **Phone review round (GL-8, 2026-12-21).** A goal wears a Lucide icon from
  `Store.GOAL_ICONS` (20) and a colour from `Store.GOAL_COLORS` (the account
  palette without the reds) — never an emoji; `Views._Goals.icon(g)` draws it,
  `IconPicker.show({context: 'goal'})` picks it, an old `emoji` maps through
  `GOAL_EMOJI_ICON`. The reader names a goal with the user's own word unless
  it is the purpose's own word ("8000 Honeymoon" → Honeymoon); nothing read →
  "What is it for?". The read card has **Edit** (fields inside the card).
  Months are picked with `Components.MonthPicker` (`min`), never
  `<input type="month">` (iOS answers it by itself). Money in =
  `Goals.typical().sources`: income categories that repeat or are steady,
  switched on/off in `goalPrefs.incomeCats` (`SET_GOAL_PREFS {incomeCat}`); a
  typed figure (`incomeTyped`) only when nothing counts or the user prefers it.
- **Phone review round 2 (GL-9, 2026-12-21).** Fixed costs and repeating
  income are the series **as set up today** (`Goals._series`: still running,
  next member's amount × occurrences per month); window rows logged by hand
  that match a running series are not counted twice (`_matched`). A goal has
  one account, **Saved in**; `fromAccountId` is only the account used last.
  A month holds `parts` (payments: `{amount, txRef?, fromAccountId?, linked?}`)
  and is paid when they reach its amount, else part-paid; read money through
  `Store.goalLinePaid` / `goalLineAmount`, never `line.txRef` on a month.
  `MARK_GOAL_PAID {parts, link}` (link = `goalLinkable` transfers already in
  History) and `UNMARK_GOAL_PAID {partIds?}`. Cancel/Delete leave to `#goals`;
  a cancelled goal is a short row with Restart (`#goal-new?edit=…&restart=1`,
  `UPDATE_GOAL {restart}`). Leaving the flow drops its draft (`destroy`).
- **Phone review round 3 (GL-10, 2026-12-23).** A transfer counted for a month
  (`MARK_GOAL_PAID {link}`) **is** the payment: links run before `parts`, only fill
  what the month still needs, and a larger one is split in History
  (`_goalSplitTransfer`: the original keeps its ids, bank key, receipts and series
  as the goal's payment; the rest is a plain copy). The part remembers `restRef` +
  `whole`; `UNMARK_GOAL_PAID` joins them again (`_goalJoinTransfer`) unless a half
  was changed, deleted or used by a goal (`_goalCanJoin`). In the sheet a ticked
  transfer replaces the account rows; what is missing is offered, never added.
  Last month's suggestions on `#goals` are one row (`G.sugg(…, fold)`) that opens
  in place; `GoalsView._suggOpen` is per visit.
- Tests: `goals.store`, `goalsEngine`, `goalsRead`, `goalsInsights`,
  `goalsBackup` (unit); `goals_manage`, `goals_create`, `goals_suggestions`,
  `goals_new_month`, `tab_bar_scroll` (e2e).

## 1.5.0 deep test and fix round (2026-12-22)

`docs/deep-test-fixes-1.5.0-plan.md` is the reference (27 new bugs BUG-222–248,
59 carried ones fixed, 38 left open). Comment tag `// 1.5.0 (BUG-NN)`; next bug
id BUG-249.

- **A goal's transfer is dated through `Store._goalOpenDate`** (never before
  either account opened, BUG-222). An unpaid transfer stays linked but counts
  nothing (`_goalPaidSum`, BUG-232); one sent to another account in History
  leaves the goal (BUG-238); a copied series member never inherits `goalId`
  (BUG-246).
- **A plan always adds up to the target:** a past part-paid month closes at what
  was paid; the current month keeps its paid part; Resume plans up to the
  current target; `Store.goalPlannedEnd` is where a paused goal would end.
- **Goal money is shown in `Store.goalCurrency(goal)`** (its Saved-in account),
  never the base currency.
- `DELETE_ACCOUNT` marks converted transfer legs `wasTransfer`: they are never
  income for `Goals.irregular`.
- **Readers** (`QuickAdd`, `Goals.read`) take their money signs from the
  currency list; a number 1900–2100 is a year only where a year can stand.
- An amount put back into a field goes through `Store.amountInputText`
  (decimal sign of the language, BUG-158).
- Any text that lists what a backup holds or Replace removes must name goals.
- **Goals markup guard:** `tests/unit/escapeGuardGoals.test.js` crawls every Goals
  screen and sheet with hostile text (`escapeGuard.test.js` sweeps the rest). A new
  Goals screen or free-text field needs a row in its `SCREENS` / `REACHED`.
- The software-rendered emulator (`-gpu swiftshader_indirect`) shows false "not
  responding" dialogs on cold start; use `-gpu host` to judge start-up.

## User journey (UJ, 2026-11-08)

`docs/user-journey-plan.md` is the reference. `docs/user-journey/inventory.md`
holds every screen and the three persona journeys with stable step ids
(N/M/L); `tools/journey/capture.cjs` takes the screenshots (dev server on
:3000), `tools/journey/content.cjs` + `build.cjs` render
`docs/user-journey/index.html` and `user-journey.pdf` (self-contained, for
the designer / a claude.ai artifact). `tests/e2e/journey_*.spec.js` drive
every step through the UI — a new screen or flow should get a row in the
inventory, a shot in the capture and a step in a journey spec.

## Working conventions in this repo

- **Markup safety (1.0.2 BUG-24).** Every stored or imported text placed in markup goes through `I18n.esc` (aliases: views.js `esc`/`escapeAttr`, `Components.esc`, `Widgets._esc`, `Insights._esc`). Escape `t()` params, never `t()` output. Account colours (palette, `Store.normalizeAccountColor`) and icons (`Store.isSafeIcon`) are validated on write; icons are also healed at boot and re-sanitized in memory whenever accounts/categories are reloaded from disk. Every id read from a file goes through `Store.fileId`; `ADD_ACCOUNT`, `ADD_CATEGORY` and `BATCH_IMPORT_TRANSACTIONS` never keep an unsafe id. **Never add a top-level `esc`/`escapeAttr` binding to another src file** — the scripts share one global scope, so it throws a redeclaration SyntaxError only in the `defer` build, which unit tests cannot see. `tests/unit/markupSafety.test.js` and `escapeGuard.test.js` fail on any raw sink.
- The app version is tracked in the `<title>` of `index.html` (e.g. `Stack'd v0.60`) and referenced in comments as `v0.xx`. Feature history is threaded through inline `// vX.xx` comments — grep these to understand when/why a behavior was added. Bump it via `npm run version:sync`, not by hand.
- Post-launch changes are tagged with the public version, e.g. `// 1.0.1 (BUG-14)` (bug ids from the 2026-10-01 deep testing report, `docs/deep-test-fixes-plan.md`). Never tag new work `v1.0x`/`v1.1x`.
- 1.0.2 work is tagged `// 1.0.2 (BUG-NN)` with ids from the 2026-10-04 deep testing report of 1.0.1; `docs/deep-test-fixes-1.0.2-plan.md` is the reference (decisions D1–D16, boot heals, accepted limits) and `docs/deep-test-fixes-1.0.2-designs.md` holds the per-unit designs.
- **Native CSV export (1.0.2 BUG-37)** writes the file (with BOM) to the Filesystem cache and opens the share sheet through `@capacitor/share` (a native plugin: `npx cap sync` after `npm install`); a sheet appears only on failure. The web build still downloads through a Blob link.
- **Public version numbering restarted at 1.0 for the store launch (2026-09-27).** Every `// vX.xx` comment up to `v1.19` is an internal pre-launch iteration; the `v1.19` work is what shipped as public **1.0**. The stores show the public version with a zero patch dropped (`1.0.0` → `1.0`, `1.0.1` stays `1.0.1`) — `tools/version.cjs` owns that rule. Beware the grep collision this creates: a future public `v1.1` is not the historical `v1.10`–`v1.19`.
- `src/store.js`, `src/views.js`, and `src/components.js` are large monolithic files; new logic is added inline to the relevant global rather than split into new files, to preserve the no-bundler / global-load model.
- The `agents/` and `.agents/` folders document a Product Analyst → Architect → Vibe Engineer → QA workflow used to produce the code; they are process docs, not runtime code.
