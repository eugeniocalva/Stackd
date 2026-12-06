# Add by voice — PRD (draft 0.5) — DROPPED 2026-12-06

> **Dropped by the owner on 2026-12-06.** Kept as a record; nothing here will
> be built. Why: as designed it was not faster than the form (account and
> category always had to be picked, D11), the scope (adds, transfers,
> recurring, accounts, edit/delete, 12 kinds of question) brought many sheets
> and branches, it was English-only in a 5-language app, and Android needed
> our own 40–140 MB speech models because many phones (the Redmi) have no
> offline recognizer. The process also went technology-first instead of
> experience-first.
>
> **What carries over to the successor, "Quick add"** (a typed line that
> fills the normal form; voice only through the keyboard's own mic):
> the phrase corpus (`docs/voice-assistant-corpus.md`) and its rules R1–R15
> as parser test material; the P0 findings (don't depend on the first word,
> read amounts in every shape: "3:20", "twelve fifty", "$54.30"; match names
> ignoring case, spaces and `_`; closest matches first, D32).
>
> Leftovers: branch `voice/p0-speech-lab` stays on GitHub as an archive
> (never merged; worktree removed); TestFlight builds 1.3.2 (10306, 10307)
> were speech tests — real 1.3.2 iOS builds start at 10308.


Opened 2026-11-29 from the owner's brief: *"when pressing the +, show an
additional card; a full offline agent living inside the app that takes inputs
like 'add [expense] to [account] with [category] and [tag]', 'add [account]
with this [initial balance]', and answers 'how much was [expense] in
[period]'."*

**Status: draft 0.5 (2026-12-04: iPhone P0 done, D30–D35; Android own-model test built). §2 holds the owner's decisions (D1–D26); §3 the nine
points I proposed and the owner agreed to (A1–A9). P0 (phrase list + speech
test build) is in progress. No design or architecture is final until the owner
agrees to it (mockups come first, §10 P1).**

Feature name: **Add by voice** (D9). Version: **1.4.0**, after the open 1.3.2
round ships (D24). Comment tag: `// 1.4.0 (VA-N)`.

---

## 1. What it is

A new wide tile in the **+** menu, *Add by voice*, opens a bottom sheet. The
user taps the mic and says one sentence, or types it. The app understands it
**on the phone, with no internet**, and then either

- opens a **card** for something to save — an expense, an income, a transfer,
  a recurring entry, a new account, an edit or a delete — where every missing
  piece must be filled in before Save, or
- shows an **answer** to a question about their money.

Nothing is written until the user taps Save. No audio, text or figure leaves
the device, and nothing of a command is kept afterwards.

### Goals

- Log an entry in one sentence instead of filling the form.
- Ask about spending, income, balances, budgets and loans without opening the
  matching screen.
- Keep the app's promise: local data, no accounts, no servers, no tracking.
- Never put a wrong figure in the ledger because of a misheard word.

### Not goals (1.4.0)

- A chat companion, advice or opinions.
- A wake word, or use while the app is closed (Siri / Google Assistant).
- Reading answers aloud (D8).
- Changing budgets, loans, settings, or importing/exporting by voice.
  (Questions *about* budgets and loans are in — D17.)
- Languages other than English (D6).
- The phone's own on-device AI model (D25: a later release).

---

## 2. Decisions (owner, 2026-11-29)

### Round 1

| # | Question | Decision |
|---|---|---|
| D1 | How the app understands a command | **Built-in rules** (a command interpreter inside the app, works on every phone); the phone's own on-device AI model is added in a later release for free-form phrasing |
| D2 | How voice is captured | **Own mic button with on-device speech recognition** where the phone supports it, **and a text box everywhere**. No online recognition, ever |
| D3 | When data is saved | **A card first.** Nothing is written until the user taps Save |
| D4 | Shape of the screen | **One-command bottom sheet.** One sentence, one result, then Done or speak again |
| D5 | Abilities | Add expense, add income, add account, questions, **transfers, recurring entries, edit / delete of entries** |
| D6 | Languages | **English first** |
| D7 | Free or Pro | **Free for everyone.** The existing free-plan limits still apply |
| D8 | Replies | **On screen only.** Nothing is read aloud |

### Round 2

| # | Question | Decision |
|---|---|---|
| D9 | Name | **"Add by voice".** The word "AI" is not used |
| D10 | Place in the + menu | **A new horizontal (wide) tile below the four existing tiles** |
| D11 | A piece that was not said | **A card opens to fill in what is missing.** Account and category are shown **empty and must be picked** — the app never fills them in by itself |
| D12 | A category or tag that doesn't exist yet | **The card offers to create it** or to pick an existing one. A new tag is free; a new category shows the Pro lock on the free plan |
| D13 | Pointing at an entry to edit or delete | **By saying it** (describing the entry in words) |
| D14 | An amount said in another currency | **The card corrects the user: it shows the amount in the account's own currency.** No conversion (the app never converts) |
| D15 | Several commands in one sentence | **All taken when they are the same kind** ("add coffee 3 and lunch 12") |
| D16 | A sentence that mixes kinds | **Nothing is taken; the sheet asks to say one kind at a time** and keeps the text |
| D17 | Which questions | **Whatever the app can already compute** (catalogue in §6) |
| D18 | Hidden balances | **Answers are not masked** when Hide balances is on |
| D19 | Mic start | **On tap**, not when the sheet opens |
| D20 | Command history | **None kept** |
| D21 | Offline language pack missing | **Fall back to English, or no mic.** No online recognition and no forced download |
| D22 | App in French / Italian / Spanish / Portuguese | The tile is shown with **a small note that it understands English** for now |
| D23 | Recurring entry with no end said | The card **suggests the longest series the app allows (5 years)**; the user can shorten it |
| D24 | Version | **1.4.0, after the 1.3.2 round has shipped** |
| D25 | Phone's own AI | **A later release** |
| D26 | Phrase list, store texts, privacy policy line | **Written by the assistant**, for the owner's review |

Test phones: **iPhone 16 Pro** and a **Redmi on Android 14 or newer**.

---

## 3. Points I filled in — agreed by the owner (A1–A9, 2026-11-29)

The owner's answers left these open; I proposed the following and the owner
agreed to all nine. Still to confirm: the three defaults listed under the
table in §5 (date = today, base currency, opening balance 0).

| # | Point | Agreed |
|---|---|---|
| A1 | Where exactly the wide tile sits (D10): there is already a wide *Others & Settings* row under the four tiles | *Add by voice* between the four tiles and the Settings row. Both variants (above / below Settings) shown as mockups |
| A2 | What "a card opens to fill in what is missing" (D11) looks like | One card: every piece on its own row, missing ones marked and empty, Save off until they are filled. Shown as mockups, with a step-by-step variant to compare |
| A3 | Several entries in one sentence (D15) | Adds: up to **5 entries** per sentence, listed on one card, saved together as one change with one Undo. Edit / delete: each entry found is shown and confirmed on its own; more than one delete per sentence is allowed only when every entry was matched without doubt |
| A4 | How far back an edit / delete looks (D13) | The whole history, newest first. One clear match → shown for confirmation. Several → a list of up to 5 with "show more". None → says so |
| A5 | Question catalogue (D17) | §6. Three groups are **figures no screen shows today** (marked ★): they are new numbers, so they can't be checked against a screen — say if you want them |
| A6 | Hidden balances (D18) | Nothing inside the Add by voice sheet is masked — neither answers nor the amounts on a card |
| A7 | No mic on this phone (D21) | The sheet shows the text box and one line saying why the mic is missing. No download prompt |
| A8 | "20 dollars" into a euro account (D14) | The card shows € 20.00 with one line: "Revolut is in euros — saved as € 20.00". The number is kept, only the currency is corrected |
| A9 | How the work is kept apart from the open 1.3.2 round | Built on its own branch from `main`; merged after 1.3.2 has shipped |

---

## 4. Facts from the code and the platforms

### In the code today

- The **+** menu is `Components.BottomNav` (`#nav-action-menu`): a 2 × 2 grid
  (New log, Add account, Loans, Add category) and one wide row (Others &
  Settings). Android Back already closes it.
- There is **no microphone or speech code** in the app or in the three native
  plugins, and no microphone permission in either native project.
- Every change goes through `Store.dispatch`. The actions Add by voice needs
  exist: `ADD_TRANSACTION`, `ADD_TRANSFER`, `ADD_ACCOUNT`, `ADD_CATEGORY`,
  `UPDATE_TRANSACTION`, `UPDATE_TRANSFER`, `DELETE_TRANSACTION`. Recurrence is
  a field of the add payloads; `Store.batch` makes several dispatches one
  change.
- The figures for answers each have one owner in the store
  (`computeAnalyticalSummary`, `computeCategoryDistribution`,
  `computeCategoryTagBreakdown`, `categoryTransactions`, `getBalanceAtDate`,
  `getAccountBalance`, `computeBalanceForecast`, `computeUpcomingImpact`,
  `getBudgetForMonth`, `getLoanProgress`). Add by voice reuses them.
- Hide balances masks money through `formatCurrency` while Home is the active
  screen, which includes sheets opened from Home. D18 / A6 need an explicit
  exception for this sheet.
- Minimum OS today: Android 7 (API 24), iOS 15.

### To confirm on your phones in P0, before anything relies on it

These come from my knowledge of the platforms, not from a test.

| Topic | What I expect |
|---|---|
| iPhone 16 Pro | The system recognizer can be forced to stay on the device; English works offline |
| Redmi, Android 14+ | Android has a guaranteed on-device recognizer from Android 12, but it is provided by Google's speech service. On a Xiaomi phone I must check that the service and the English offline pack are present |
| Android 7–11 | Offline is only a preference there, not a guarantee → no mic, text box only (D2) |
| Web build | Browser speech recognition sends audio to a server → text box only |
| Inside the web layer | No usable speech API on Android or iOS → a new native plugin, `plugins/stackd-speech` |

---

### P0 so far (2026-11-29)

- Phrase list: `docs/voice-assistant-corpus.md`, 192 phrases plus 15 reading
  rules (R1–R15) that wait for the owner's review.
- Speech test build: branch `voice/p0-speech-lab` (worktree
  `.claude/worktrees/voice-p0`, not committed, never merged). An
  "Add by voice (test)" tile under the four tiles opens a screen that reads
  the 28 P0 phrases plus the user's own names and shares the results as text.
  Android: `SpeechLabPlugin` (app-local), tested both recognizer modes.
  iPhone: `SpeechLabPlugin` in `SceneDelegate.swift` with on-device
  recognition required; uploaded to TestFlight as **1.3.2 (10306)** from the
  branch (run 46298895037). 1.3.1 was refused: Apple had approved it, so its
  train is closed.
  **Round 2 (2026-12-03, commit 8e0ed89):** the user's own account, category
  and tag names go to the recognizer as hints (iOS `contextualStrings`,
  Android `EXTRA_BIASING_STRINGS` on API 33+), run chips choose English
  (US / UK / Ireland) and hints on/off, and scoring reads every guess.
  Uploaded as **1.3.2 (10307)**; the Android APK was rebuilt the same day.
  Real 1.3.2 uploads need build **10308** or higher.
- Android test app `Stackd-VoiceTest-P0.apk` (id `com.stackd.finance.voicelab`,
  installs beside the real app with its own empty data).
- Emulator (Android 16, Google speech service): the plugin, the permission
  prompt and the result path work. **No English on-device model was
  installed**: on-device mode answered `LANGUAGE_NOT_SUPPORTED`, the default
  recognizer `LANGUAGE_UNAVAILABLE`. So "Android 12+" alone does not mean
  the mic works: the phone also needs the English offline model. This is
  the main thing the Redmi test answers (D21, A7).

### P0 results — iPhone 16 Pro, iOS 27.2.1, airplane mode (2026-12-02)

On-device English recognition is present. 28 phrases + 32 of the owner's own
names, read once each, recognizer locale `en-US`.

| Measure | Result |
|---|---|
| Words heard right (best guess) | 279 / 323 = **86 %** |
| Amounts right (best guess) | 46 / 52 = **88 %** (the scorer counted "the first" vs "1st" as wrong; it is right) |
| Amounts right somewhere in the alternatives | 50 / 52 = **96 %** |
| Time from end of speech to text | **median 170 ms** |

What went wrong, by kind (the user's own names are described, not quoted):

| Kind | Examples | Effect |
|---|---|---|
| Decimal lost | "3.20" → **320** (the alternatives have 3.20) | Wrong amount ×100 — the most dangerous error |
| Small number heard as a word | "coffee 3" → "coffee **tree**"; "the 40 fuel" → "the **fourth** fuel" (alternative right) | Amount lost or wrong |
| "Add ten" merged | "Add 10 to X" → "**Tend** to X" / "**Then** for X" ×5 (alternatives often "10 to X") | Verb and amount lost |
| Leading verb misheard | Add → **Had / At**; Bought → **Both**; Transfer → **For**; Delete → **Read** | Command word unreliable; the rest is right |
| Currency sign added by the recognizer | "54.30" → "**$**54.30" with no currency said; "20 dollars" → "$20" | A sign can't be trusted as said by the user |
| Unusual account name | the debit-card name heard as "traveled", "revolt", "Revel it" | Account not found |
| Names joined or split | one-word names heard as two words ("AB credit", "cover flex"); underscores in tags read as spaces | Fine if matching ignores spaces and `_` |
| Name in another language | a Portuguese tag heard as "Karta song" | Not matchable by an English recognizer |
| "tag" heard as "tug" / "thug" | alternatives have "tag" | Cue lost in the best guess |

What this means for the design (proposals, not decided — §3b):

1. Read **all the alternatives** the phone gives, not only the best guess, and
   take the first one that reads fully.
2. When the alternatives **disagree on the amount**, the card marks the amount
   "check this" instead of trusting the best guess (the 320 vs 3.20 case).
3. Do not depend on the leading verb: an amount plus an account / category
   cue is an add; "tend / then + to / for" at the start is read as "10".
4. A currency **sign** from the recognizer is ignored; only a currency
   **word** the user said counts (D14 still corrects it).
5. Give the recognizer the user's own account, category and tag names as
   hints (iOS `contextualStrings`, Android 13+ `EXTRA_BIASING_STRINGS`). They
   stay on the phone. Expected to fix the unusual-name cases; needs a re-test.
6. Match names ignoring case, spaces, `_` and `&`, with a small spelling
   distance; Portuguese words in names stay a known limit of English-first.

Owner's decisions on these results (2026-12-02):

| # | Question | Decision |
|---|---|---|
| D27 | The phone's guesses disagree on the amount | **Mark the amount "check this", keep the best guess**, the other readings one tap away; Save still works |
| D28 | Give the recognizer the user's names as hints | **Yes** — account, category and tag names, on the phone only |
| D29 | Next step | **A second iPhone round now**, measuring the hints and an English variant (US / UK / Ireland) |

### P0 round 2 — iPhone 16 Pro, name hints (2026-12-03, build 1.3.2 (10307))

Same 28 phrases + 32 of the owner's names, airplane mode. Only `en-US` has an
on-device model on the phone; `en-GB` and `en-IE` answered "no model" (iOS keeps
only the dictation languages the user has).

| Measure | Round 1, no hints | Round 2, hints (100 names) |
|---|---|---|
| Words right (best guess) | 280 / 323 = 87 % | 273 / 323 = 85 % |
| Amounts right (best guess) | 46 / 52 = 88 % | 48 / 52 = **92 %** |
| Guesses disagreeing on the amount (flagged, D27) | 5 | 6 |
| Median time to text | 170 ms | 172 ms |

What the hints changed:

- **Unusual account names now arrive spelled as the user wrote them** — the
  card-provider name and a one-word bank name that round 1 split in two came
  back exact; the debit-card name was right 6 times out of 7 (round 1: 5 of 7).
  Categories come back with their own capitals.
- **"Add 10" still merges into "Tend"** (2 phrases vs 3 in round 1).
- **The first word was lost or misheard more often** (22 of 60 phrases vs 16
  of 60: "12.50 groceries to …", "Yesterday's groceries 45", "My balance").
  Words-right went down only because of this. It may be the hints or the first moment of audio
  being cut; either way the parser must not need the verb (proposal 3).
- New amount shape: **"3.20" heard as the time "3:20"** — read a time-shaped
  number in an amount position as a decimal amount.
- **"tag" still heard as "tug", "thug", "tent", "to"** even with "tag" as a hint.
- Names in another language (the Portuguese tag, the family surname in a tag)
  stay unrecognisable, hints or not. In this round the symbols in tag names
  look like they were read out loud ("underscore", "dash"); a real user would
  say "car insurance" and the app matches it to `car_insurance`.

Conclusion: keep the hints (D28 confirmed by data). iPhone hearing is good
enough for a rules engine **with the card before any save** (D3): the risky
misses (a lost verb turning an edit into an add, a decimal lost) all land on a
card the user reads, and the amount flag (D27) covers the decimal case.

| # | Question | Decision |
|---|---|---|
| D30 | English accent / variant | **No accent choice anywhere.** The owner: "make it work for whatever accent". The app uses the phone's own English if it has an on-device model, else `en-US`; the user never picks a variant |
| D31 | The command word is lost or misheard | **Guess the kind from the rest and show it on the card** (amount + category = expense, two accounts with from/to = transfer, "how much" = question). The card title says what was understood ("New expense") and a switch changes it. Edit and delete still need their word said |
| D32 | A name the recognizer can't hear | **Closest matches first.** The field stays empty (D11) and the card lists the 3 closest accounts / categories / tags first; one tap fixes it. No "spoken name" setting |
| D33 | "tag" heard as tug / thug / tent | **Accept the sound-alikes before a name, and take any word that exactly matches one of the user's tags as a tag even without the cue** |
| D34 | Next step after the iPhone rounds | **Redmi round first**; the P1 mockups wait for the Android results |

### P0 — Redmi, Android 14+ (2026-12-03)

- `on-device available: false`: the phone has **no on-device speech
  recognizer** (`SpeechRecognizer.isOnDeviceRecognitionAvailable`). Android
  takes this from the phone maker's system setup, so no app download or menu
  turns it on.
- The default recognizer with "prefer offline" answered `LANGUAGE_UNAVAILABLE`
  in airplane mode: no offline English for it either. Recent Gboard versions
  no longer have the "Offline speech recognition" menu.
- So with the platform recognizers alone, **Add by voice would be text-box
  only on this Redmi** (D2).

| # | Question | Decision |
|---|---|---|
| D35 | Android phones without an on-device recognizer | **Test our own offline English model first** (owner, 2026-12-04); if it reads badly, those phones get the text box only |

### P0 round 3 — own models on Android (built 2026-12-04, commit 95586a0)

The Android test app can now run two English models of our own, inside the
app, through **sherpa-onnx** (k2-fsa, Apache-2.0). Audio never leaves the
phone; no Google or Xiaomi service is involved.

| Choice in the test | Model | License | Size on the phone | Name hints |
|---|---|---|---|---|
| Own model, small | Moonshine tiny, English (Moonshine AI) | MIT | ~43 MB | No |
| Own model, large | NeMo FastConformer transducer, English, int8 (NVIDIA, 24,500 h of speech) | CC-BY-4.0 per NVIDIA's model card — **to confirm before shipping** | ~136 MB | Yes (hotwords) |

The engine adds ~15 MB per phone type (ABI). The test APK is 259 MB
because it carries both models; a real build would carry one (or fetch it as a
Play add-on pack — to decide).

Emulator check (Windows-voice recordings of 6 corpus phrases; the emulator is
an x86 simulation, slower than a phone):

| Phrase | Small (Moonshine) | Large (NeMo, 7 hints) |
|---|---|---|
| Add 12.50 groceries to Revolut | Add 12.50 groceries to **rebel ove**. | add twelve point five zero groceries to **Revolut**. |
| Paid 3.20 for coffee with cash | Paid 3.20 for coffee with cash | paid three point two zero for coffee with cash. |
| Move 200 from Checking to Savings | Move 200 from checking to savings. | move two hundred from Checking to Savings. |
| How much did I spend this month? | How much did I spend this month? | How much did I spend this month? |
| Add 10 to Coverflex | Add 10 to cover flex. | add ten to cover flex. |
| Add 12 for lunch, tag work | **At** 12 for lunch, tag work. | add twelve for lunch, tag work. |
| Time to text after speech | **0.4–1.2 s** | **5–13 s** (+5 s first load) |

Notes: the large model writes numbers as words (the parser must read them —
it has to anyway for I12); the hints fixed the debit-card name; the small model
wrote "You" for a silent recording (a known habit of this model family — the
sheet must treat a one-word result from silence as nothing heard). Speed on the
Redmi is the open question for the large model: over ~2 s it is too slow for
the sheet.

## 5. Commands that save something

| Id | Command | Pieces | Must be known before Save |
|---|---|---|---|
| VA-1 | Add expense | amount, account, category, tags, date, note | amount, account, category |
| VA-2 | Add income | amount, account, category, tags, date, note | amount, account, category |
| VA-3 | Add transfer | amount, from account, to account, date, note, received amount (only across currencies) | amount, both accounts |
| VA-4 | Recurring | any of VA-1…3 + every N days / weeks / months / years + end | as above; end suggested at 5 years (D23) |
| VA-5 | Add account | name, type, currency, opening balance, opening date | name (unique), type |
| VA-6 | Edit an entry | which entry (D13), what changes | one entry found and confirmed |
| VA-7 | Delete an entry | which entry (D13) | one entry found and confirmed |

Defaults that are **not** "filling in for the user": date = today when no day
is said; an account's currency = the app's base currency when none is said;
opening balance = 0 when none is said. Each is shown on the card and can be
changed. (Say if any of these should also be "empty, must pick".)

### Rules

- **Missing piece (D11):** the card opens with that row empty; Save stays off.
- **Unknown category or tag (D12):** the row says the name is new and offers
  *Create* or *Pick existing*. Free plan + new category → the Pro lock.
- **Name matching:** spoken names are matched against the user's own accounts,
  categories and tags, tolerant of small recognition errors. An uncertain
  match is shown as a question on the row, never silently chosen.
- **Other currency said (D14, A8):** the amount is shown in the account's
  currency with one explaining line.
- **Several adds (D15, A3):** listed on one card, saved as one change.
- **Mixed kinds (D16):** nothing taken; the text stays for editing.
- **Free plan (D7):** a 3rd account by voice shows the same Pro lock as the
  form.
- **Edit / delete:**
  - the entry found is always shown before anything changes;
  - a member of a recurring series goes through the app's existing choice
    (only this / this and future / all);
  - an opening balance can't be edited or deleted here (same as History);
  - delete always asks for an explicit confirmation;
  - after Save, **Undo** reverts the change.

### Example phrases (the full list of 150+ is the P0 corpus, D26)

```
Add 12.50 groceries to Revolut
Add 12 for lunch, tag work                      → account and category empty
Spent 40 on fuel yesterday from Checking
Add salary 2,400 to Checking on the 27th
Got 50 from mum, category Gifts, into Cash
Add coffee 3 and lunch 12 to Revolut            → two entries, one card
Move 200 from Checking to Savings
Transfer 100 to Savings every month from the 1st
Add rent 900 every month from Checking          → end suggested: 5 years
Add account Savings with 5,000
Add a cash account called Wallet in dollars
Change yesterday's groceries to 45
Move the 40 fuel expense to Revolut
Delete the last expense
Delete the 12.50 groceries from Monday
```

---

## 6. Questions (D17: whatever the app can compute)

| Id | Group | Examples | Figure comes from |
|---|---|---|---|
| VQ-1 | Spent / earned / net in a period | "How much did I spend in October?" · "What did I earn this year?" · "Am I up or down this month?" | Analytics summary |
| VQ-2 | …for a category, a tag, an account, or a mix | "How much was groceries last month?" · "Lunch tag this year?" · "What went out of Revolut this week?" | Analytics rows |
| VQ-3 | Breakdown and ranking | "What's my biggest category this month?" · "Top 3 categories last year" · "Which tags inside groceries?" | Analytics ring and tags |
| VQ-4 | Compared with the period before | "Did I spend more than last month?" | Analytics comparison |
| VQ-5 | Balance | "What's my balance?" · "What's in Savings?" · "What was my balance on 1 March?" | Home / balance graph |
| VQ-6 | End of month | "How will the month end?" · "What's still due this month?" | Balance forecast, upcoming |
| VQ-7 | Budgets | "How much is left for groceries?" · "Am I over any budget?" | Goals |
| VQ-8 | Loans | "How much is left on the car loan?" · "When is the next payment?" · "When is it paid off?" | Loans |
| VQ-9 | Upcoming and unpaid | "What's due in the next 7 days?" · "Anything unpaid?" | Recurring payments, Smart Insights facts |
| VQ-10 ★ | Single entries | "What was my biggest expense in October?" · "When did I last pay the dentist?" | History rows (sorted — no screen shows this as a figure) |
| VQ-11 ★ | Counts | "How many times did I buy coffee this month?" | History rows (count — new figure) |
| VQ-12 ★ | Averages | "What do I spend on groceries per month on average?" | New figure, shown on no screen |

**Periods:** today, yesterday, this / last week, this / last month, a named
month (with or without a year), this / last year, a named year, the last N
days / weeks / months, since a day or month, between two days, all time.

**Rules for every answer**

- It states what it used: "Groceries · October 2026 · all accounts".
- It carries a link that opens the matching screen with those filters.
- It follows the app's own counting rule: no unpaid rows, no rows before an
  account opened, base currency only (other currencies excluded, never
  converted) — so the figure equals the screen's.
- It is never masked (D18).
- A question the app can't compute is answered with "I can't answer that",
  never with a guess.

---

## 7. Experience

1. **+** → *Add by voice* tile → the sheet opens. In a non-English app
   language the sheet carries the note of D22.
2. First time: a short explainer (what it does, that everything stays on the
   phone, three example phrases).
3. The user **taps the mic** (D19) — the system permission prompts appear on
   the first tap — or types. A live transcript is shown; it stays editable
   before it is sent, so a misheard word can be fixed by hand.
4. Result: a **card** (§5), an **answer** (§6), or **"I didn't get that"** with
   the text kept and examples shown. A sentence that isn't understood is never
   turned into a command.
5. After Save: a short confirmation with **Undo**, then speak again or Done.
6. Closing the sheet forgets everything (D20).

House rules the sheet follows: Android Back closes it, and a card with content
asks "Discard?" first; no `alert()`; every spoken or typed text is escaped
where shown; money read through `Store.parseAmount`; every string has a key in
all five dictionaries (the sheet's own words are translated even though
understanding is English-only); the mic is open only while the sheet shows it
listening and stops when the sheet closes or the app leaves the foreground.

---

## 8. Requirements

| Id | Requirement |
|---|---|
| FR-1 | The + menu shows the *Add by voice* wide tile below the four tiles |
| FR-2 | The sheet accepts typed text on every platform |
| FR-3 | On phones with guaranteed on-device recognition, a mic button gives a live transcript after a tap; elsewhere no mic, with one explaining line |
| FR-4 | Understanding runs on the device; the feature makes **zero network requests** (checked by a test) |
| FR-5 | VA-1…VA-7 open a card; nothing is saved before Save |
| FR-6 | Account and category are never filled in by the app; Save is off while a required piece is empty |
| FR-7 | The card shows exactly what will be saved; each piece can be changed there |
| FR-8 | Save uses the same store actions as the forms, as one change; Undo reverts it |
| FR-9 | An unknown category or tag is offered for creation, under the free-plan rules |
| FR-10 | Several same-kind commands in one sentence are all taken; mixed kinds are refused with the text kept |
| FR-11 | Answers show the figure the matching screen shows for the same filters, state those filters, and link to that screen |
| FR-12 | Nothing in the sheet is masked by Hide balances |
| FR-13 | Edit / delete always show the entry found and follow the series and opening-balance rules of §5 |
| FR-14 | No audio, transcript or command is stored |
| FR-15 | In a non-English app language the sheet says it understands English |

Non-functional: nothing leaves the phone; a result within about half a second
after the sentence ends; a few tens of kB added, no model download; the sheet
is a proper dialog (focus, announcements) and fully usable without the mic;
understanding is a pure function, so every corpus phrase is a unit test.

---

## 9. Architecture (proposal — needs your agreement before any code)

```
 mic (native, on-device) ─┐
                          ├─► text ─► UNDERSTAND ─► command ─► CARD / ANSWER ─► Store
 text box (everywhere)   ─┘          (rules; phone             (sheet)          (existing
                                      AI later)                                  actions)
```

1. **Speech** — a new local plugin `plugins/stackd-speech` (same family as
   `stackd-privacy`): is on-device recognition available, start, stop, partial
   and final text. iOS and Android. A stub for tests and the dev server.
2. **Understand** — a new global `window.VoiceAssistant` (`src/voice.js`),
   loaded after `insights.js`. A pure function: text + the user's data →
   `{kind, entries, missing, uncertain}` or "not understood". The English
   grammar is a table of its own, so another language is a new table.
3. **Card / answer** — `Components.VoiceSheet`. Builds the payloads, saves
   through `Store.batch`; questions call the store's existing functions.
4. **Phone AI (later, D25)** — an adapter behind the same contract: the model
   may only turn a sentence into the same command object. It never produces a
   figure; numbers always come from the store.

Choices I will bring to you as options before building: the tile, the sheet's
states, the card (A2), the answer layout, and the wording of every reply.

---

## 10. Phases

Each phase ends with something you can try and waits for your yes.

| Phase | Content | You test on |
|---|---|---|
| P0 | **Spike**: a throwaway build that only shows what the phone hears offline (amounts, your account names) on the iPhone 16 Pro and the Redmi. **Phrase corpus** written (150+ phrases with the expected result each) for your review | Phones; a document |
| P1 | **Design**: mockups of the tile, the sheet states, the card, the answers → your agreement | Pictures |
| P2 | Rules engine + sheet with the **text box**: add expense / income, several in one sentence, unknown names | Browser, phones |
| P3 | Native mic, permissions, first-run explainer, no-mic line | Phones |
| P4 | Transfers, recurring, add account | Browser, phones |
| P5 | Questions VQ-1…VQ-5 | Browser, phones |
| P6 | Questions VQ-6…VQ-12 | Browser, phones |
| P7 | Edit / delete | Browser, phones |
| P8 | Release: manual text, store and privacy texts (§12), screenshots, security review | — |
| Later | Phone AI; French, Italian, Spanish, Portuguese | — |

---

## 11. How we know it works

- **Corpus:** every phrase is either understood correctly or answered with "I
  didn't get that" — **never understood wrongly**; at least 95 % understood
  correctly.
- Every answer type is checked in a test against the store function the
  matching screen uses.
- A test asserts the feature makes no network request.
- Speech quality is the phone's recognizer, not our code: measured in P0,
  re-checked by you in P3.

---

## 12. Store and privacy texts (drafts for your review, D26)

- **iPhone, microphone prompt:** "Stack'd uses the microphone only while you
  dictate in Add by voice. Your voice is turned into text on this iPhone and is
  not recorded or sent anywhere."
- **iPhone, speech recognition prompt:** "Stack'd turns what you say into text
  on this iPhone, so you can add entries and ask questions by voice. Nothing
  is sent to Apple or to anyone else."
- **Android, microphone prompt (shown before the system one):** "Add by voice
  needs the microphone while you dictate. Your voice is turned into text on
  this phone and is not recorded or sent anywhere."
- **Privacy policy, new line:** "Add by voice: when you use it, the app
  listens through the microphone while you dictate. Speech is turned into
  text on your device by the operating system's on-device recognizer. The app
  does not record audio, does not store what you said, and sends neither audio
  nor text off the device."
- **Store privacy forms:** no data collected, no data shared; microphone
  permission declared with the purpose "voice input, processed on the device".

These sentences are true only while D2 holds (no online recognition). They
must be re-read against the built feature before release.

---

## 13. Risks

| Risk | Answer |
|---|---|
| The phone mishears amounts or names | Card before Save (D3), editable transcript, P0 measures it first |
| The Redmi has no on-device English recognizer | P0 finds out; text box still works; the mic is then tested on another Android |
| Rules too rigid for real speech | Corpus; "I didn't get that" with examples; phone AI later |
| Edit / delete hits the wrong entry | Entry always shown, explicit confirm, Undo |
| Account and category must always be picked (D11) | A short sentence still needs two taps; the card must make them fast |
| Scope: 7 commands and 12 question groups | Phases; P2 alone is already useful |
| iOS native code can't be run on this machine | CI TestFlight builds, your test on the iPhone |

---

## 14. Confidence (assistant's estimate, updated 2026-12-03 after the iPhone P0 rounds)

| Part | Confidence | What holds it back |
|---|---|---|
| Rules engine, sheet, card; adds, transfers, recurring, account (typed) | ~92 % | A2, A3 |
| Questions VQ-1…VQ-9 | ~85 % | Many phrasings per question; periods |
| Questions VQ-10…VQ-12 ★ | ~80 % | New figures with no screen to check against |
| Edit / delete | ~75 % | Finding the right entry from a description |
| Android mic | ~70 % | Xiaomi + Google speech service is unverified |
| iPhone mic | ~85 % | Measured in P0 (2 rounds); each try is still a CI build |
| How well the phones hear real speech | iPhone: good enough with the card; Redmi: unknown | Redmi round not run yet |
| **1.4.0 as scoped** | **~78 %** | Redmi, mockups |

What moves it towards 100 %: your yes or no on A1–A9; the P0 result on both
phones; your review of the corpus; your agreement on the mockups; a check by
you on the phones after each phase; and the release bar of §11 instead of
"understands everything".
