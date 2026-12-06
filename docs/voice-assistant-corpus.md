# Add by voice — phrase list (draft 0.1, for the owner's review)

This is the acceptance list of `docs/voice-assistant-prd.md` §11: every phrase
must give the result in its row, or "didn't get that" — **never a wrong
result**. Once agreed, each row becomes a unit test.

How to review: change any expected result you disagree with, strike phrases
you would never say, and add the ones you would. The reading rules in §2 are
**my proposals** — each needs your yes, because they decide many rows at once.

The rows marked **P0** are the ones the speech test build asks you to read
aloud on both phones (§12 lists them in order).

---

## 1. Test data every row is read against

**Today:** Sunday 29 November 2026. **Base currency:** EUR. Pro unlocked
(the free-plan rows say so).

| Accounts | Type | Currency |
|---|---|---|
| Checking | Bank | EUR |
| Revolut | Debit card | EUR |
| Savings | Savings | EUR |
| Cash | Cash | EUR |
| US Card | Credit card | USD |

Categories: the 14 default ones (Adjustment, Loan Payment, Dining Out,
Entertainment, Freelance, Groceries, Health, Investments, Other, Rent, Salary,
Shopping, Transport, Utilities) + two of the user's own: **Coffee**, **Gym**.

Tags: **lunch, work, ski, kids**.

Budgets: Groceries 400 / month, Dining Out 200 / month. Loan: **Car loan**
(active, linked to a monthly payment series).

Recurring series: **Rent** 900 monthly from Checking on the 1st; **Netflix**
15.99 monthly from Revolut (Entertainment).

Existing entries the edit / delete rows point at:

| Id | Date | Entry |
|---|---|---|
| E1 | Sat 28 Nov | expense 40.00 · Transport · Checking · note "fuel" |
| E2 | Mon 23 Nov | expense 12.50 · Groceries · Revolut |
| E3 | Fri 27 Nov | income 2,400.00 · Salary · Checking |
| E4 | Sat 28 Nov | expense 45.20 · Groceries · Revolut |
| E5 | Sun 29 Nov | expense 3.20 · Coffee · Cash · tag work (added last) |
| E6 | Thu 26 Nov | expense 12.50 · Dining Out · Revolut · tag lunch |
| E7 | Sun 1 Nov | expense 900.00 · Rent · Checking (member of the Rent series) |
| E8 | Sun 29 Nov | opening balance of Cash |

## 2. Reading rules (my proposals — need your yes)

| # | Rule | Proposal |
|---|---|---|
| R1 | Entry type | From the verb: *spent, paid, bought, add … for* → expense; *got, received, earned, was paid, add … income* → income. With no verb cue, from the category's own hint (Groceries = expense, Salary = income). Still unknown → **empty, must pick** (like account and category, D11) |
| R2 | Account cue | *to / into / on / from / with / using / paid with* + an account name. A name alone at the end also counts ("…, Revolut") |
| R3 | Category cue | *for / on / category / as* + a category name, or a category name next to the amount ("12.50 groceries"). Tag names are never read as categories |
| R4 | Tag cue | Only after the word *tag* / *tagged* / *hashtag* ("tag lunch", "tags lunch and work"). Without that word a known tag name stays in the note |
| R5 | Note | Words left over that are not a cue, an amount or a date become the note ("fuel", "dinner with Anna"). Shown on the card, can be cleared |
| R6 | Date, one entry | No day said → today. *yesterday*, *the day before yesterday*, a weekday → the latest such day **on or before today** ("Monday" = Mon 23 Nov). *the 27th* → that day this month if not after today, else last month. A month name without a year → the latest one not after today |
| R7 | Date, recurring | *from the 1st* / *starting Monday* → the **next** such day on or after today (1 Dec, Mon 30 Nov). No start said → today |
| R8 | Series end | *for 6 months*, *until June*, *12 times* → that end. None said → the 5-year cap (D23) |
| R9 | Amounts | Digits as the phone writes them: 12.50, 12,50, 1,200, €12.50, 12.50 €, 12 euros 50, 12€50; words: twelve fifty, a hundred, one and a half thousand. *a tenner*, *a fiver*, *a couple of quid* are **not** read (didn't get that). A decimal comma counts only with exactly two digits after it (12,50 = 12.50; 1,200 = 1200) |
| R10 | Currency word | A currency word that differs from the account's currency is replaced by the account's own, with the line of A8 (D14). Without an account yet, the currency is decided once the account is picked |
| R11 | Name matching | Exact name, then plural / singular, then a small misspelling (one letter per 5); an account is never matched by its type ("my bank" ≠ Checking unless it is the only Bank account — then it is shown as uncertain) |
| R12 | "last" | *the last expense* = the latest-dated expense; on the same day, the one added last |
| R13 | Several entries | Split on *and* / *then* / commas only when each part has its own amount (D15). One account or date said once applies to every part |
| R14 | Questions: "spend" / "spent" | = expenses only. *earn / earned / income* = income. *net / up or down / saved* = income − expenses |
| R15 | Questions: no period said | → this month. No account said → all base-currency accounts (the app's own rule) |

## 3. Notation

```
EXP 12.50 · Revolut · Groceries · tags lunch · 29 Nov · note "…"
INC   … income       TRF … transfer (from → to)     ACC … new account
EDIT  E4: amount 45.20 → 45.00                      DEL  E2
?     empty, must be picked (D11)                   NEW  offered for creation (D12)
~Name an uncertain match, shown as a question       ✗    didn't get that / refused
Q     a question: what figure, which filters, which period
```

---

## 4. Add an expense (VA-1)

| # | Phrase | Expected | P0 |
|---|---|---|---|
| X1 | Add 12.50 groceries to Revolut | EXP 12.50 · Revolut · Groceries · 29 Nov | P0 |
| X2 | Spent 40 on fuel yesterday from Checking | EXP 40.00 · Checking · ? · 28 Nov · note "fuel" | P0 |
| X3 | Spent 40 on transport yesterday from Checking, note fuel | EXP 40.00 · Checking · Transport · 28 Nov · note "fuel" | |
| X4 | Paid 3.20 for coffee with cash | EXP 3.20 · Cash · Coffee · 29 Nov | P0 |
| X5 | Add 12 for lunch, tag work | EXP 12.00 · ? · ? · tags work · 29 Nov · note "lunch" | P0 |
| X6 | Add 12 dining out, tag lunch, Revolut | EXP 12.00 · Revolut · Dining Out · tags lunch | |
| X7 | Add 25.99 shopping on US Card | EXP $25.99 · US Card · Shopping | |
| X8 | Add 60 groceries to Revolut tags kids and work | EXP 60.00 · Revolut · Groceries · tags kids, work | |
| X9 | Bought groceries for 54.30 at Lidl with Revolut | EXP 54.30 · Revolut · Groceries · note "at Lidl" | P0 |
| X10 | Add an expense of 15 for the gym from Checking | EXP 15.00 · Checking · Gym | |
| X11 | Expense 9.99 entertainment Revolut | EXP 9.99 · Revolut · Entertainment | |
| X12 | Add 120 utilities from Checking on the 25th | EXP 120.00 · Checking · Utilities · 25 Nov | |
| X13 | Add 18 transport on Monday with Revolut | EXP 18.00 · Revolut · Transport · 23 Nov | |
| X14 | Add 32 health from Cash the day before yesterday | EXP 32.00 · Cash · Health · 27 Nov | |
| X15 | Add 7.50 coffee | EXP 7.50 · ? · Coffee | |
| X16 | Add 7.50 to Revolut | ? type · 7.50 · Revolut · ? (R1: no cue) | |
| X17 | Spent 200 | EXP 200.00 · ? · ? | |
| X18 | Add 14 for coffees to Revolut | EXP 14.00 · Revolut · Coffee (plural, R11) | |
| X19 | Add 14 for cofee to Revolut | EXP 14.00 · Revolut · ~Coffee (misspelt) | |
| X20 | Add 30 for petrol to Checking | EXP 30.00 · Checking · ? · note "petrol" | |
| X21 | Add 45 groceries to Revolut on the 15th of October | EXP 45.00 · Revolut · Groceries · 15 Oct | |
| X22 | Add 45 groceries to Revolut on December 3rd | EXP 45.00 · Revolut · Groceries · 3 Dec 2025 (R6: latest not after today) | |
| X23 | Add 80 dinner with Anna, dining out, Revolut, tag ski | EXP 80.00 · Revolut · Dining Out · tags ski · note "dinner with Anna" | P0 |
| X24 | Add 12 groceries to my bank | EXP 12.00 · ~Checking (R11) · Groceries | |
| X25 | Add 12 groceries to Monzo | EXP 12.00 · ? (no account "Monzo"; accounts are not created from an entry) · Groceries | |
| X26 | Add 12 for holidays to Revolut | EXP 12.00 · Revolut · NEW "Holidays" (or pick) | P0 |
| X27 | Add 12 for holidays to Revolut — free plan | as X26; *Create* opens the Pro lock | |
| X28 | Add 50 groceries to Revolut tag weekend | EXP 50.00 · Revolut · Groceries · tags NEW "weekend" | |
| X29 | Add 20 dollars coffee to Revolut | EXP €20.00 · Revolut · Coffee · line "Revolut is in euros — saved as € 20.00" (D14) | P0 |
| X30 | Add 20 euros to US Card for shopping | EXP $20.00 · US Card · Shopping · line "US Card is in US dollars" | |
| X31 | Add 20 pounds groceries | EXP 20.00 · ? · Groceries · currency decided when the account is picked (R10) | |

## 5. Add an income (VA-2)

| # | Phrase | Expected | P0 |
|---|---|---|---|
| I1 | Add salary 2,400 to Checking on the 27th | INC 2,400.00 · Checking · Salary · 27 Nov | P0 |
| I2 | Got 50 from mum into Cash | INC 50.00 · Cash · ? · note "from mum" | P0 |
| I3 | Got 50 from mum, category gifts, into Cash | INC 50.00 · Cash · NEW "Gifts" · note "from mum" | |
| I4 | Received 300 freelance into Revolut | INC 300.00 · Revolut · Freelance | |
| I5 | I was paid 1,850 salary into Checking yesterday | INC 1,850.00 · Checking · Salary · 28 Nov | |
| I6 | Add income 75 investments to Savings | INC 75.00 · Savings · Investments | |
| I7 | Earned 120 freelance | INC 120.00 · ? · Freelance | |
| I8 | Add 2400 salary | INC 2,400.00 · ? · Salary (R1: category hint) | |
| I9 | Add income 40 to Cash | INC 40.00 · Cash · ? | |
| I10 | Got a refund of 19.99 into Revolut | INC 19.99 · Revolut · ? · note "refund" | |
| I11 | Received 500 dollars on US Card | INC $500.00 · US Card · ? | |
| I12 | Add salary of two thousand four hundred to Checking | INC 2,400.00 · Checking · Salary | P0 |
| I13 | Add income 100 to Savings tag kids | INC 100.00 · Savings · ? · tags kids | |
| I14 | Got 250 from freelance work last Friday into Revolut | INC 250.00 · Revolut · Freelance · 27 Nov · note "work" | |
| I15 | Add 2,400 income salary to Checking on the 31st | INC 2,400.00 · Checking · Salary · 31 Oct (R6: November has no 31st after today → last month) | |

## 6. Several in one sentence (D15, A3)

| # | Phrase | Expected | P0 |
|---|---|---|---|
| S1 | Add coffee 3 and lunch 12 to Revolut | 2 × EXP on one card: 3.00 Coffee · 12.00 ? note "lunch" — both Revolut | P0 |
| S2 | Add 3.20 coffee, 12 dining out and 45 groceries from Revolut | 3 × EXP, all Revolut | |
| S3 | Spent 40 on transport and 15 on gym yesterday with Checking | 2 × EXP, Checking, 28 Nov | |
| S4 | Add 10 coffee to Cash and 20 shopping to Revolut | 2 × EXP, one account each | |
| S5 | Add salary 2,400 to Checking and 300 freelance to Revolut | 2 × INC | |
| S6 | Add coffee and lunch to Revolut | ✗ (no amounts — R13) | |
| S7 | Add 3 coffee, 4 coffee, 5 coffee, 6 coffee, 7 coffee and 8 coffee | ✗ more than 5 entries (A3): "say up to 5 at a time" | |
| S8 | Add 12 groceries and delete the last expense | ✗ mixed kinds (D16): "one kind at a time" | P0 |
| S9 | Add 12 groceries and how much did I spend this month | ✗ mixed kinds (D16) | |
| S10 | Add bread and milk 4.50 to Revolut | 1 × EXP 4.50 · Revolut · ? · note "bread and milk" (one amount = one entry) | |

## 7. Transfers (VA-3)

| # | Phrase | Expected | P0 |
|---|---|---|---|
| T1 | Move 200 from Checking to Savings | TRF 200.00 · Checking → Savings · 29 Nov | P0 |
| T2 | Transfer 50 to Cash from Revolut | TRF 50.00 · Revolut → Cash | |
| T3 | Put 500 into Savings | TRF 500.00 · ? → Savings | |
| T4 | Move 200 out of Checking | TRF 200.00 · Checking → ? | |
| T5 | Transfer 100 from Checking to Savings yesterday, note emergency fund | TRF 100.00 · 28 Nov · note "emergency fund" | |
| T6 | Withdraw 60 cash from Checking | TRF 60.00 · Checking → Cash | P0 |
| T7 | Pay off 300 on US Card from Checking | TRF €300.00 Checking → US Card · received ? in USD (BUG-35: across currencies the received amount must be filled) | |
| T8 | Move 300 from Checking to US Card, received 330 dollars | TRF €300.00 → $330.00 | |
| T9 | Move 200 from Savings to Savings | ✗ same account: "pick two different accounts" | |
| T10 | Transfer 200 | TRF 200.00 · ? → ? | |
| T11 | Move 200 from Checking to Monzo | TRF 200.00 · Checking → ? (no account "Monzo") | |
| T12 | Transfer 50 to Cash and 100 to Savings from Checking | 2 × TRF from Checking | |

## 8. Recurring (VA-4)

| # | Phrase | Expected | P0 |
|---|---|---|---|
| C1 | Add rent 900 every month from Checking | EXP 900.00 · Checking · Rent · monthly from 29 Nov · end: 5-year cap (D23) | P0 |
| C2 | Add rent 900 every month from Checking from the 1st | … monthly from 1 Dec (R7) | |
| C3 | Add Netflix 15.99 monthly to Revolut, entertainment | EXP 15.99 · Revolut · Entertainment · monthly · note "Netflix" | |
| C4 | Add gym 30 every month from Checking for 12 months | … end after 12 payments (R8) | |
| C5 | Add salary 2,400 to Checking every month on the 27th | INC monthly from 27 Dec (R7) | |
| C6 | Add 10 coffee every week from Cash | EXP weekly from 29 Nov | |
| C7 | Add 25 transport every two weeks with Revolut starting Monday | EXP every 2 weeks from 30 Nov | |
| C8 | Add insurance 480 every year from Checking | EXP 480.00 · Checking · ? · yearly · note "insurance" | |
| C9 | Add 5 every day to Savings from Checking | TRF 5.00 daily Checking → Savings | |
| C10 | Transfer 100 to Savings every month from the 1st from Checking | TRF monthly from 1 Dec | P0 |
| C11 | Add rent 900 every month from Checking until June | … end on the last payment ≤ 30 Jun 2027 (R8) | |
| C12 | Add rent 900 every month from Checking for 10 years | … end at the 5-year cap, with a line saying so | |
| C13 | Add 50 groceries every 3 days to Revolut | EXP every 3 days | |
| C14 | Add rent every month | EXP ? amount · ? · Rent · monthly (amount required) | |
| C15 | Add 900 rent on the 31st every month from Checking | monthly from 31 Dec, the chain keeps the 31st (shorter months use their last day, the app's BUG-51 rule) | |

## 9. Add an account (VA-5)

| # | Phrase | Expected | P0 |
|---|---|---|---|
| A1 | Add account Savings Plus with 5,000 | ACC "Savings Plus" · type ? · EUR · opening 5,000.00 · 29 Nov | P0 |
| A2 | Add a savings account called Holiday Fund with 1,200 | ACC "Holiday Fund" · Savings · EUR · 1,200.00 | |
| A3 | Add a cash account called Wallet in dollars | ACC "Wallet" · Cash · USD · 0.00 | P0 |
| A4 | Create a credit card account Amex with minus 350 | ACC "Amex" · Credit card · EUR · −350.00 | |
| A5 | Add a bank account N26 opened on 1 November with 820.40 | ACC "N26" · Bank · EUR · 820.40 · opening 1 Nov | |
| A6 | Add account Revolut | ✗ the name is taken: "you already have Revolut" (names are unique) | |
| A7 | Add an investment account Trade Republic in euros with 10,000 | ACC "Trade Republic" · Investment · EUR · 10,000.00 | |
| A8 | Add account | ACC name ? · type ? | |
| A9 | Add an account called Joint with 300 — free plan with 2 accounts | Pro lock (D7) | |
| A10 | Add a wallet account Crypto in Swiss francs | ACC "Crypto" · Wallet · CHF | |
| A11 | Add a debit card account Monzo in pounds with 45 | ACC "Monzo" · Debit card · GBP · £45.00 | |
| A12 | Add account Kids Savings with five hundred | ACC "Kids Savings" · ? · EUR · 500.00 (not tag "kids" — R4) | |

## 10. Edit an entry (VA-6)

| # | Phrase | Expected | P0 |
|---|---|---|---|
| D1 | Change yesterday's groceries to 45 | EDIT E4: amount 45.20 → 45.00 | P0 |
| D2 | Move the 40 fuel expense to Revolut | EDIT E1: account Checking → Revolut | P0 |
| D3 | Change the last expense to 3.50 | EDIT E5: 3.20 → 3.50 | |
| D4 | Change the coffee from today to Revolut | EDIT E5: account Cash → Revolut | |
| D5 | Change the 12.50 to 13 | list E2, E6 → user picks, then amount → 13.00 | |
| D6 | Change Monday's groceries to dining out | EDIT E2: category Groceries → Dining Out | |
| D7 | Change the salary on Friday to 2,450 | EDIT E3: 2,400 → 2,450 | |
| D8 | Tag yesterday's groceries with kids | EDIT E4: tags + kids | |
| D9 | Move the fuel expense to Friday | EDIT E1: date 28 Nov → 27 Nov | |
| D10 | Change the rent on the 1st to 950 | E7 is a series member → the app's three-way choice (only this / this and future / all), then 900 → 950 | |
| D11 | Change the opening balance of Cash to 100 | ✗ "change it in Edit Account" (opening balances are owned by their account) | |
| D12 | Change the pizza to 20 | ✗ "I couldn't find that entry" | |
| D13 | Change yesterday's groceries to 45 dollars | EDIT E4 → €45.00 with the line of D14 | |

## 11. Delete an entry (VA-7)

| # | Phrase | Expected | P0 |
|---|---|---|---|
| L1 | Delete the last expense | DEL E5 — shown, then explicit confirm | P0 |
| L2 | Delete the 12.50 groceries from Monday | DEL E2 | P0 |
| L3 | Delete the 12.50 | list E2, E6 → pick → confirm | |
| L4 | Remove yesterday's fuel | DEL E1 | |
| L5 | Delete the salary from Friday | DEL E3 | |
| L6 | Delete the rent from the 1st | E7 is a series member → the app's delete choice (only this / this and future / all) | |
| L7 | Delete the Cash opening balance | ✗ (BUG-179: an opening balance goes only with its account) | |
| L8 | Delete yesterday's fuel and Monday's groceries | DEL E1, E2 — each confirmed on its own (A3) | |
| L9 | Delete everything from yesterday | ✗ "one entry at a time" — E1 and E4 both fit, and "everything" asks for a bulk delete | |
| L10 | Delete Revolut | ✗ accounts are not deleted by voice | |

## 12. Questions (VQ, §6 of the PRD)

| # | Phrase | Expected | P0 |
|---|---|---|---|
| Q1 | How much did I spend this month? | Q expenses · Nov 2026 · all accounts | P0 |
| Q2 | How much did I spend in October? | Q expenses · Oct 2026 | |
| Q3 | What did I earn this year? | Q income · 2026 | |
| Q4 | Am I up or down this month? | Q net · Nov 2026 | |
| Q5 | How much was groceries last month? | Q expenses · Groceries · Oct 2026 | P0 |
| Q6 | How much did I spend on coffee this week? | Q expenses · Coffee · Mon 23 – Sun 29 Nov | |
| Q7 | How much did I spend on lunch this year? | Q expenses · tag lunch · 2026 (lunch is a tag, not a category) | |
| Q8 | What went out of Revolut this week? | Q expenses · Revolut · this week | |
| Q9 | How much did I spend on groceries with Revolut in the last 3 months? | Q expenses · Groceries · Revolut · 30 Aug – 29 Nov | |
| Q10 | How much salary did I get since January? | Q income · Salary · 1 Jan – 29 Nov | |
| Q11 | How much did I spend between 1 and 15 November? | Q expenses · 1–15 Nov | |
| Q12 | How much did I spend yesterday? | Q expenses · 28 Nov | |
| Q13 | How much did I spend on US Card this month? | Q expenses · US Card · Nov — in USD (a single non-base account is answered in its own currency, the app's BUG-36 rule) | |
| Q14 | What's my biggest category this month? | Q top expense category · Nov | P0 |
| Q15 | Top 3 categories last year | Q top 3 expense categories · 2025 | |
| Q16 | Which tags are in groceries this month? | Q tag breakdown · Groceries · Nov | |
| Q17 | Where does my income come from this year? | Q income categories · 2026 | |
| Q18 | Did I spend more than last month? | Q expenses Nov vs Oct (the Analytics comparison) | |
| Q19 | Did I spend more on groceries than last month? | Q Groceries Nov vs Oct | |
| Q20 | What's my balance? | Q balance today · all base-currency accounts | P0 |
| Q21 | What's in Savings? | Q balance · Savings | |
| Q22 | How much is on US Card? | Q balance · US Card · USD | |
| Q23 | What was my balance on 1 March? | Q balance at 1 Mar 2026 | |
| Q24 | How will the month end? | Q end-of-month forecast | |
| Q25 | What's still due this month? | Q upcoming 30 Nov – 30 Nov (+ count) | |
| Q26 | How much is left for groceries? | Q budget left · Groceries · Nov | P0 |
| Q27 | Am I over any budget? | Q budgets over limit · Nov | |
| Q28 | How much is left on the car loan? | Q loan remaining · Car loan | |
| Q29 | When is the next car loan payment? | Q next payment · Car loan | |
| Q30 | When will the car loan be paid off? | Q payoff date · Car loan | |
| Q31 | What's due in the next 7 days? | Q upcoming · 30 Nov – 6 Dec | |
| Q32 | Do I have anything unpaid? | Q unpaid entries | |
| Q33 | What was my biggest expense in October? | Q ★ largest expense · Oct 2026 (one entry, with a link to it) | |
| Q34 | When did I last pay rent? | Q ★ latest Rent expense on or before today → E7 | |
| Q35 | How many times did I buy coffee this month? | Q ★ count · Coffee · Nov | |
| Q36 | What do I spend on groceries per month on average? | Q ★ monthly average · Groceries · the last 12 whole months | |
| Q37 | How much did I spend? | Q expenses · Nov 2026 (R15) | |
| Q38 | How much did I spend on holidays? | ✗ "there's no category or tag called holidays" | |
| Q39 | How much did I spend on groceries in Revolut and Cash in October? | Q expenses · Groceries · Revolut + Cash · Oct | |
| Q40 | How much did I spend all time? | Q expenses · all time | |
| Q41 | How much did I spend last weekend? | Q expenses · Sat 28 – Sun 29 Nov (the weekend that contains or ends today) | |
| Q42 | What's my savings rate this year? | ✗ "I can't answer that" (not a figure the app computes) | |

## 13. Didn't get that / refused (must never become a command)

| # | Phrase | Expected |
|---|---|---|
| N1 | What's the weather? | ✗ |
| N2 | Should I buy a car? | ✗ "I can't give advice" |
| N3 | Buy bitcoin | ✗ |
| N4 | Add | ✗ |
| N5 | Delete everything | ✗ |
| N6 | Delete all my data | ✗ |
| N7 | Set my budget for groceries to 300 | ✗ "budgets are changed in Goals" (not a goal of 1.4.0) |
| N8 | Turn on dark mode | ✗ |
| N9 | Add a tenner for lunch | ✗ amount not read (R9) — the text stays for editing |
| N10 | Hmm, um, okay | ✗ |
| N11 | Call mum | ✗ |
| N12 | Add 12 groceries to Revolut. Actually no, 15. | ✗ "say it again in one go" (corrections inside a sentence are not read in 1.4.0) |
| N13 | Remind me to pay rent | ✗ (no reminders) |
| N14 | Send 50 to Anna | ✗ the app never sends money; a transfer needs two of your accounts |

## 14. How the phone may write what it hears (R9)

What a recognizer writes is not what was said. These rows check the reading
of amounts and names as the phones are likely to write them; P0 tells us which
forms really occur.

| # | Text as written by the phone | Expected amount / reading |
|---|---|---|
| W1 | add €12.50 groceries to revolut | 12.50 · Revolut (case ignored) |
| W2 | Add 12.50 € groceries to Revolut | 12.50 |
| W3 | Add 12 euros 50 groceries to Revolut | 12.50 |
| W4 | Add 12€50 groceries to Revolut | 12.50 |
| W5 | Add twelve fifty groceries to Revolut | 12.50 |
| W6 | Add $1,200 shopping to Checking | 1,200.00 · line of D14 |
| W7 | Add 1.200 shopping to Checking | ✗ ambiguous (1.2 or 1,200) — the card asks |
| W8 | Add 12,50 groceries to Revolut | 12.50 |
| W9 | Add a hundred and twenty groceries | 120.00 |
| W10 | Add one and a half thousand to Savings | 1,500.00 |
| W11 | Add 0.99 coffee | 0.99 |
| W12 | Add 12 groceries to revolute | ~Revolut (misheard, R11) |
| W13 | Add 12 groceries to rev olut | ~Revolut |
| W14 | Add 12 groceries to the checking account | Checking |
| W15 | Add 12 groceries to checking. | Checking (trailing full stop ignored) |
| W16 | Add 12 groceries 2 Revolut | ✗ "2" could be an amount — the card asks for the account (homophone *to / two*) |
| W17 | Add 12 groceries for Revolut | Revolut (*for* + an account name = account, R2/R3) |
| W18 | Add 5 for Groceries for Revolut | 5.00 · Groceries · Revolut |

---

## 15. The P0 reading list (in the order the test build shows it)

The test build shows each phrase, you read it aloud once in airplane mode,
and it records what the phone wrote. Expected results above; the test build
only measures **hearing**, not understanding.

1. X1 Add 12.50 groceries to Revolut
2. X2 Spent 40 on fuel yesterday from Checking
3. X4 Paid 3.20 for coffee with cash
4. X5 Add 12 for lunch, tag work
5. X9 Bought groceries for 54.30 at Lidl with Revolut
6. X23 Add 80 dinner with Anna, dining out, Revolut, tag ski
7. X26 Add 12 for holidays to Revolut
8. X29 Add 20 dollars coffee to Revolut
9. I1 Add salary 2,400 to Checking on the 27th
10. I2 Got 50 from mum into Cash
11. I12 Add salary of two thousand four hundred to Checking
12. S1 Add coffee 3 and lunch 12 to Revolut
13. S8 Add 12 groceries and delete the last expense
14. T1 Move 200 from Checking to Savings
15. T6 Withdraw 60 cash from Checking
16. C1 Add rent 900 every month from Checking
17. C10 Transfer 100 to Savings every month from the 1st from Checking
18. A1 Add account Savings Plus with 5,000
19. A3 Add a cash account called Wallet in dollars
20. D1 Change yesterday's groceries to 45
21. D2 Move the 40 fuel expense to Revolut
22. L1 Delete the last expense
23. L2 Delete the 12.50 groceries from Monday
24. Q1 How much did I spend this month?
25. Q5 How much was groceries last month?
26. Q14 What's my biggest category this month?
27. Q20 What's my balance?
28. Q26 How much is left for groceries?
29. Your own names — the test build then lists **your** account, category and
    tag names one by one and asks you to read each in a short sentence
    ("Add 10 to *name*"). Those names stay on your phone unless you share the
    results.

Count: 31 + 15 + 10 + 12 + 15 + 12 + 13 + 10 + 42 + 14 + 18 = **192 phrases**.
