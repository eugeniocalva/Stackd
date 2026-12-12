# Opening balances belong to the account, not to a category (1.4.0)

Status: **built 2026-12-12, waiting for the owner's OK.** Comment tag `// 1.4.0 (OB-N)`.

## Why

Each account's opening balance is stored as a transaction in the built-in
category `cat_balance` (stored name "Adjustment"). Analytics and the Home
widgets already left it out, but it still showed up as an ordinary category:
- in the Categories list, with a page of its "transactions";
- in Goals, where you could set a monthly limit on it;
- in New Log's category list and in the filters.

The owner found both the name and the limit confusing.

Industry practice:
- **YNAB** records the starting balance as the account's first entry. The money goes to "Ready to Assign", never to a budget category. Corrections come only from reconciliation, which creates the adjustment itself
  ([Starting Balance](https://support.ynab.com/en_us/the-starting-balance-an-overview-H1uozOfJs.md),
  [Balance Adjustments](https://support.ynab.com/en_us/balance-adjustments-a-guide-rko4OwILs.md)).
- **MoneyStats-style apps** keep the starting balance on the account.

## Decisions (owner, 2026-12-12)

| # | Question | Decision |
|---|---|---|
| O1 | Where opening balances appear | **Only in History and on the account.** Each account's first row stays "Opening balance", and Edit Account changes it. Gone from Categories, Goals, New Log and the filters |
| O2 | Picking "Adjustment" by hand | **Removed.** A balance is fixed through the account's opening balance. Old hand-made entries keep working, stay out of Analytics, and read "Balance correction" |
| O3 | Goals | **Never budgeted.** A limit left from before is removed at boot |

## As built

- `Store.SYSTEM_CATEGORY` (`cat_balance`), `Store.pickableCategories(list)` and `Store.categoryLabel(cat)` ("Balance correction", key `cat.balanceCorrection`, five languages).
- **Lists that leave it out:**
  - the Categories page and its count in Others;
  - Goals (both tabs);
  - New Log's category list (an edited old correction keeps its own category);
  - the category picker sheet;
  - the History/Analytics filter;
  - the expanded graph's filter;
  - the tag editor's "move to" list.
- History rows and the transaction list sheet name it through `categoryLabel`.
- **Goals:** `SAVE_BUDGET` ignores it, and `Store._healSystemBudgets()` (boot, after `_healTagLinks`) drops a stored limit on it.
- **Unchanged:**
  - the stored category and its name "Adjustment" (backups and CSV round-trips);
  - the opening-balance rules (BUG-25/179);
  - Analytics and widget exclusions.
- Tests: `tests/unit/openingBalanceCategory.test.js` (4).
