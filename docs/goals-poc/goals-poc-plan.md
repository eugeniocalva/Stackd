# Goals POC: plan

A clickable prototype of a new **Goals** area for Stack'd. It takes the idea of the
Mira design challenge (`mira-design-handoff.md`): a sentence becomes a plan built from
your own numbers, which you adjust, approve explicitly and then manage. It is drawn
in Stack'd's own design. The current Goals page is renamed **Budget** and stays as it
is.

Status: built 2026-12-14 as `docs/goals-poc/goals-poc.html`. Nothing in `src/`
changes.

## 1. Deliverable

- One self-contained file: `docs/goals-poc/goals-poc.html`, not committed until the
  owner says so. It is also published as a private claude.ai artifact.
- It is framed like the Mira file. On a computer, a list of steps sits on the left
  and the live phone on the right. On a phone the page is full screen, with the steps
  as a row of tabs above it.
- Controls in the step list: **Restart**, **Light / Dark**, **Phone width
  430 / 390 / 360** and **Data: 6 months / New install**.
- English only. All data is fictional and built into the page. "Today" is
  13 December 2026.
- The look comes from `src/styles/variables.css`: page `#f4f7f9` / `#000`, cards
  `#fff` / `#161616`, near-black primary, green and red only for money, Inter for
  body text, Manrope for figures, the same radii, Lucide icons drawn inline.

## 2. Decisions (owner, 2026-12-14)

| # | Decision |
|---|---|
| A1–2 | Self-contained HTML, framed like the Mira file |
| B3 | Today's Goals tab becomes **Budget** |
| B4 | **Goals** is a sixth tab with the piggy-bank icon. If six tabs do not fit, the tab pill scrolls sideways and a part-visible icon at the edge shows that more tabs are there |
| C5 | Only rules that run on the device. No language model, even in the POC |
| C6 | No assistant name. The app speaks in the Smart Insights voice with its lightbulb mark |
| C7 | A guided flow: one line of free text, one question at a time as chips, a plan card, a review card and approval, all on one scrolling page with no message box |
| C8 | No new colour. A suggestion is a recessed card with a sparkle icon and a "Suggested" label; an action is the black main button |
| D9 | A goal is a share of a Savings account. Several goals can share one account. Progress is the transfers tagged to the goal |
| D10 | Approving creates a monthly recurring transfer (e.g. Main Bank → Savings) as planned entries. You mark each one paid once you have moved the money |
| D11 | Two kinds of goal: "Save X by a date" and "Emergency fund" (N months of fixed costs, no date). Debt stays in Loans |
| D12 | **Pause** skips the next planned transfers and keeps the goal. **Cancel** deletes future planned transfers and keeps what is already saved. **Edit** goes back to the review card. A finished goal moves to **Completed** with a small celebration |
| E13 | Typical month = the average of the last 3 complete months: income − fixed (recurring payments) − flexible (everything else) − what other goals already take = **room to save** |
| E14 | Comfort is the share of room to save left over: 25 % or more is **Comfortable**, 10–25 % is **Tight**, under 10 % is **At risk** |
| E15 | With under 3 complete months of data, ask for monthly income in one field and say the figure is rough because it needs at least 3 complete months |
| E16 | If a goal cannot be reached in time, offer two chips: "Move to {earliest comfortable month}" and "Lower to {amount}". "Why this number?" lists the one-off expenses it left out |
| F17 | Instead of round-ups: at month end, "You stayed €84 under your budgets. Add it to {goal}?" One tap adds a one-off transfer. The Budget page is untouched |
| F18 | Each goal card shows whether it is ahead or behind, and so does a Smart Insights item |
| F19 | An emoji per goal, milestones at 25 / 50 / 75 %, a "Done" stamp and a streak chip. No big illustrations |
| G20 | Pro is left out of the POC |
| G21 | The sample data is a Stack'd-style person like Marco (`tools/seed.cjs`). Every figure is worked out live in the page |

## 3. Tab bar (B4)

- The tabs are Home, History, **Budget** (target icon, the page that was "Goals"),
  Analytics, Smart Insights and **Goals** (piggy bank). The + button stays outside
  the pill.
- **The size check (as built).** The pill can be at most 320 px wide, with 8 px
  of padding on each side. Next to the 64 px + button, the 12 px gap and the 16 px
  margins:
  - a 430 px phone gives each of the six tabs 51 px, so they fit;
  - a 390 px phone gives each tab 44 px;
  - a 360 px phone gives each tab 39 px.

  Both of the smaller phones fall below Stack'd's 48 px target size
  (`--target-size`), so the bar scrolls on most phones.
- **The rule.** When the pill would give a tab less than 48 px, it switches to
  scrolling sideways. Tabs are sized so the bar always shows a whole number of tabs
  plus a half: 4.5 tabs at 390 px (59 px each), 4.5 at 360 px (52 px each). The
  half-visible tab at the edge, plus a 40 px fade on that edge, shows that there is
  more. The fade appears on whichever edge still has hidden tabs.
- Scrolling snaps to whole tabs. Opening a tab that is hidden brings it into view.
  The arrow keys move between tabs. A screen reader hears "tab 6 of 6".
- The POC shows both cases with the 390 / 360 control.

## 4. Sample data (Marco, July–December 2026)

Accounts: Main Bank, Revolut, Cash, Savings. Built in, about 180 entries, tuned so the
three goal kinds show every state:

- **Income** about €3,850 a month: salary €3,250, plus freelance work of €600,
  €450 and €750 in September, October and November.
- **Fixed** (recurring series) about €1,412: rent, utilities, phone, gym, transport
  pass, streaming and insurance.
- **Flexible** (everything else): groceries, dining out, shopping, fuel, health and
  so on, tuned so that **room to save comes out around €560**.
- **One-off** in October: a €480 car repair. It is more than twice the category's
  usual month, so it is left out and named under "Why this number?".
- **Budgets** with November coming in €84 under its limits in total (F17).
- **Goals already there:**
  - 🚗 **Car fund**: €4,800 by June 2027 at €400 a month since July, a 6-month
    streak. On track. (As built: this replaced the planned existing Emergency fund,
    so the Emergency fund step can create one from scratch.)
  - 💻 **New laptop**: €1,200 by February 2027 at €200 a month. October was skipped,
    so it is **€200 behind**.
  - Completed: 🧳 **Weekend in Lisbon**, €450, done September 2026, one month early.
- **Not set aside for any goal:** €6,000 of the Savings balance. The review card can
  start a goal from it ("Start with").

With the **New install** data option there is only one month of entries, which
triggers E15.

## 5. Screens (one step each in the step list)

1. **Tab bar.** Six tabs, and the scrolling version at 360 px.
2. **Goals.** Active and Completed tabs. Each goal card shows its emoji, a progress
   bar with 25 / 50 / 75 % marks, an ahead / behind / on-track line, the next planned
   transfer and the streak chip. There is a line for "€6,000 of Savings isn't set
   aside" and a black **New goal** button.
3. **New goal: say it.** A free-text line ("What are you saving for?") and example
   chips: "€3,000 for a holiday next summer", "A new bike by May", "Emergency fund".
   The line is read on the device (§6). What was understood shows back as chips you
   can change: amount, name and emoji, date.
4. **One question at a time.** Only the missing pieces are asked, as chips: which
   month ("Next summer: June, July or August?", with the suggested one marked), which
   account the money comes from (the account where the salary lands is preselected),
   and which savings account it goes into (Savings). Above them is one line: "Worked
   out from September to November, on this phone."
5. **The plan.**
   - A "typical month" card: one split bar for fixed, flexible, other goals and
     room to save, with a legend.
   - A recessed **Suggested** card: the amount a month, the number of transfers, the
     comfort badge in words, and "Why this number?" listing the one-offs left out
     plus "It's an estimate, not a guarantee."
   - When the goal does not fit in time, the two E16 chips.
   - The button **Set it up**.
6. **Review and approve.** The editable rows are goal amount, monthly transfer, first
   transfer, last transfer, from account, into account and start with. Tapping a row
   opens option chips under it, one row at a time, and the comfort badge updates
   live. Above the button: "Stack'd adds a planned transfer on the 1st of each month.
   Move the money in your bank, then mark it paid." The black button is **Approve
   and add N planned transfers**.
7. **Goal page.**
   - The goal is created, with a short confirmation.
   - Progress and milestones.
   - The planned transfers. Each due one has **Mark paid**.
   - Chips: **Edit** (goes back to review), **Pause** (turns into Resume and the
     paused transfers show as skipped) and **Cancel goal** (asks once more, deletes
     future planned transfers and says what is kept).
8. **Completed.** "Pay the rest now" in the step list marks every transfer paid. The
   goal fills, gets the Done stamp with one short animation (none with reduced
   motion) and moves to Completed.
9. **Smart Insights.** A Goals section with two items: "New laptop is €200 behind:
   catch up with €300 in January and February?" and the budget link "You stayed €84
   under your budgets in November. Add it to {goal}?". Tapping a goal chip adds a
   one-off transfer and the goal's progress moves.
10. **Emergency fund.** The same flow with "3 / 6 months of fixed costs" chips
    instead of a date, and a "full by" month instead of a deadline.
11. **New install.** The plan card asks for monthly income in one field and says:
    "Rough figure: Stack'd needs 3 complete months of entries to work this out from
    your data."

Home, History, Budget and Analytics open a simple "Unchanged in this POC" page so the
tab bar can still be tried.

## 6. Rules the page runs

- **Reading the line (English).**
  - Amounts: `€3,000`, `3000`, `3k`, `3.000`, `3 thousand`.
  - Purpose words map to a name and emoji: holiday / vacation / trip ✈️, car 🚗,
    bike 🚲, laptop / computer 💻, wedding 💍, house / deposit 🏠, gift 🎁,
    phone 📱, anything else 🎯.
  - Time: "by July", "by July 2027", "in 8 months", "next summer" (asks June, July or
    August), "next year", "for Christmas", or nothing (asks).
  - Emergency words switch the kind: emergency, rainy day, safety net, buffer.
  - What it could not read is asked, never guessed silently.
- **Typical month.** It covers September to November 2026. It counts paid entries in
  the main currency and leaves out transfer legs and entries dated before their
  account opened (the same rules as `Insights._facts`). Fixed means a row from a
  recurring series. A one-off is a single expense more than twice its category's
  average of the other months.
- **Monthly amount** = ceil((target − start with) ÷ transfers). Transfers fall on the
  1st. The first one is the next 1st (1 January 2027).
- **Comfort** = (room − monthly) ÷ room, with the E14 thresholds. A negative share is
  At risk.
- **Earliest comfortable month** = the first month where the share is 25 % or more.
  **Lower to** = the largest round amount (step €50) that is Comfortable by the chosen
  month.
- **Ahead / behind** = paid so far − what the plan expected by today.
- **Streak** = consecutive months with the planned transfer paid.
- **Budget link** = the sum over budgeted categories of the last complete month of
  (limit − spent). It is offered only when positive.

## 7. What it implies for a real build (not built here)

- A `stackd_v1_goals` slice: `{id, kind, name, emoji, target, startWith,
  savingsAccountId, fromAccountId, seriesId, status, createdAt}`. Transfers carry
  `goalId`.
- Progress is read from paid, tagged transfer legs and never stored.
- It touches the recurring-transfer rules, unpaid transfers, the backup,
  `_pruneAccountRefs`, i18n in 5 languages and the tab bar (`NAV_TABS`,
  `BottomNav.TABS`). Each of these needs its own plan.
- The free / Pro decision (G20) comes before that build.

## 8. Build steps

1. The page: frame, step list, controls, tokens for both themes, fonts and icons.
2. The sample data and the rules (§4, §6), checked against hand-worked figures.
3. The tab bar and its scrolling version.
4. The Goals list and the Completed tab.
5. The new-goal flow: the line reader, the questions, the plan, review and approve.
6. The goal page: planned transfers, mark paid, milestones, pause / edit / cancel,
   complete.
7. The Smart Insights items, the emergency-fund path and the new-install path.
8. Checks in the browser pane: every step, both themes, 390 and 360 px, keyboard,
   contrast, no console errors. Then screenshots.
9. Save the file and publish the private artifact.

## 9. Limits of the POC

- English only.
- The line reader handles the phrasings in §6, not everything.
- Nothing is kept after a reload.
- The other tabs are placeholders.
- It copies Stack'd's look and does not reuse its components, so small differences
  from the real app are expected.

## 10. Review round 1 (owner, 2026-12-16)

- **Budget leftover (F17).** It only uses the last complete month, and the page
  says so: "Suggested · last month", "In November…", and a **Why €84?** breakdown
  by category. A month in progress never counts.
- **Savings line.** It states the balance and nothing more: "Savings: €9,000 now.
  €3,000 is set aside for your goals and €6,000 isn't." There is no nudge to use
  the money.
  - The review card's **Start with** line appears only when there is free money.
  - Its amounts (€250 / €500 / €1,000 / €2,000) are never above the free money or
    the target.
- **Undo a payment.**
  - After **Mark paid**, the message at the bottom has **Undo** for 6 seconds.
  - Later, tapping a paid row (or a one-off top-up) opens a sheet with **Mark as
    not paid** / **Remove this one-off**.
  - If that takes a finished goal back under its target, the goal returns to
    Active with its remaining planned transfers.
- **Smart Insights only suggests.**
  - Its items open the goal, or the Goals page for the budget leftover. They carry
    no action buttons.
  - On the Goals pages, **catch up** and **add the leftover** first show what will
    change (old → new amounts, the effect on room to save). You then confirm, and
    the result stays on screen with **Undo**.
- **Emergency fund** is a starting choice of its own on New goal ("Or start a
  safety net"), no longer one of the example lines.

## 11. Review round 2 (owner, 2026-12-16)

- **"Why €84?"** The "only a month that has ended counts" note now sits inside
  this menu.
- **Savings card.** It shows three lines: "Savings · Balance today €9,000",
  then "Set aside in goals €3,000" and "Available in the account €6,000".
- **Stack'd's own design.**
  - The Undo message is `Components.Toast` / `.app-toast`: 100 px from the
    bottom, radius 16, `#111` on light and `#f5f5f5` on dark, a 14 px label with
    an optional smaller line, and a plain bold **Undo**.
  - The paid-row sheet is `Components.Modal`: blurred backdrop, 32 px top
    corners, 40 × 4 handle, a 24 px display title, then the red `.btn-danger`
    **Mark as not paid** above the `.btn-secondary` **Keep it** (D4f order).
  - Full-width buttons follow `.btn`: 12 px radius, weight 600, 48 px tall. The
    header **New goal** keeps the pill shape, like Home's **+ Add**.
- **Income (E13 changed).** Only recurring income counts. Irregular income
  (freelance invoices) is listed under "Why this number?" as not counted.
  - Marco's salary was raised to €3,850, so the sample keeps a €550 room to save.
  - When recurring income doesn't cover everything, the plan says "No room to
    save right now" instead of suggesting an amount.
  - Open question: a salary the user never set as a recurring payment would
    count as irregular. The real build needs a fallback, such as asking for
    income as a new install does.

## 12. Review round 3 (owner, 2026-12-16)

- **Irregular income** never funds a monthly plan. Once a month has ended, the
  Goals page offers it: "In November €750 of irregular income came in. Add some
  to a goal?"
  - You pick a goal, then an amount (€250 / Half / All), check the change and
    confirm. The result keeps **Undo**.
  - Smart Insights only points to it.
  - "Irregular" means income that isn't a recurring payment and doesn't come in
    at a steady amount every month (± 10 %).
- **A salary logged by hand** (no recurring income at all): the plan asks once,
  "Stack'd didn't find a recurring income. What comes in each month?"
  - The chip offers income that came in every month at a steady amount, here
    "€3,850 · Salary, every month since July". Freelance never qualifies.
  - The figure is stored as a Goals setting and reused for every plan, with a
    **Change** link.
  - A tip suggests setting the salary as a recurring payment, so Stack'd keeps it
    up to date.
  - New sample: **Data → Salary by hand**, and step 11.
- **The goal page never uses income.** Ahead/behind only compares payments with
  the plan. The stored income matters only when a plan is made or edited, and for
  the future monthly comfort re-check.
- **For the real build:** when the stored figure and what actually came in last
  month differ by more than 10 %, Smart Insights should suggest updating it on the
  Goals page.

## 13. Monthly comfort re-check (owner, 2026-12-16)

- **When.** Once a month, after a month ends, every active goal is measured again
  against the latest typical month (the last 3 complete months). The rules are the
  same as when planning: recurring income only, one-offs left out, other goals
  subtracted.
- **What gets flagged.** A goal is flagged only when its comfort level is
  **worse** than the level it was set up with (Comfortable → Tight → At risk).
  The level is stored on the goal (`level`).
- **Smart Insights only suggests.** The item reads "{Goal} is now Tight: with your
  latest spending, its €400 a month leaves €50 of your €450 room to save. It was
  Comfortable when you set it up." It opens the goal. When nothing got worse, a
  quiet line says every goal still fits.
- **The goal page offers three choices:**
  - **Move the end to {earliest comfortable month}**: same target, a lower
    monthly amount.
  - **Lower to {amount}**: same end date, the largest €50 step that is
    Comfortable.
  - **Keep as is**: the stored level becomes the current one, so the goal is
    flagged again only if it gets worse.

  Each choice shows the change (old → new) before **Confirm**, and the result
  keeps **Undo**.
- **Demo.** The **Spending: +€500 a month** control, or step 10. Car fund and New
  laptop drop from Comfortable to Tight.
- **Owner, follow-up.** Keep both suggestions on a goal ("€200 behind" and "now
  Tight"). They are separate problems: a missed payment and affordability.

## 14. New month on Home (owner, 2026-12-16)

- **When it appears.** The first time Home opens on or after the 1st of a month,
  and only when there is at least one goal, a sheet comes up from the bottom of
  Home. It uses Stack'd's own `Components.Modal` look. It shows once per month:
  either button, a backdrop tap or Back closes it until the next month.
- **What it says** (shown as on 1 December):
  - Title: "December has started".
  - Body: "November is over, so your goals were checked again against your latest
    three months (September to November). 2 goals need a look."
  - One row per active or paused goal: its emoji and name, its ahead / behind /
    on-track line, and its comfort badge from the re-check. When the level is
    worse than at setup, the row adds "Was Comfortable when you set it up".
  - "Also from November: €84 left under your budgets and €750 of irregular
    income, waiting on Goals."
  - Buttons: **Review goals** (opens the Goals page) above **Later**.
- **It suggests, it doesn't act.** Every change still happens on the goal page.
- **For the real build:**
  - The sheet must follow Hidden balances (`Store.isMoneyMasked()`).
  - It must wait behind the App lock and any first-run sheet.
  - It needs one stored key: the last month the sheet was shown (per device, not
    in the backup).
- **Demo.** Step 11, "New month on Home". With Spending at +€500 a month, the
  sheet shows the goals flagged by the re-check.
