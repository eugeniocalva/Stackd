# Deep test and fix round 1.5.0 (2026-12-22)

Base: `main` at 0b8a30d (1.5.0, build 10500), Savings Goals included. Comment tag `// 1.5.0 (BUG-NN)`. Next bug id: BUG-249.

Tests: `goals150`, `readers150`, `carried150` (unit), `carried150.spec.js` and `goals_manage.spec.js` (e2e).

## New bugs, all fixed

| Bug | Severity | What was wrong | Fix |
|---|---|---|---|
| BUG-222 | high | Money saved into an account opened during the month disappears | The transfer is dated on the first day both accounts are open. |
| BUG-223 | high | A paused goal, or one whose account was deleted, cannot be edited | A paused goal knows the month it would end in; Edit starts from that, and a new account clears the "account deleted" pause. |
| BUG-224 | medium | Catching up more than once makes the plan cost more than the goal | A past month closes at what was really paid; the months ahead carry the rest. |
| BUG-225 | medium | Editing a goal in a month already part paid makes its plan too short | The current month keeps what is paid and adds its new share. |
| BUG-226 | medium | In Edit, "Change" next to the income does nothing and an untouched save can alter the plan | Change opens the income question in Edit; a save keeps the target and the level when the plan was not touched. |
| BUG-227 | medium | An extra put into a goal shows the wrong account, or loses it | Every extra keeps its own account. |
| BUG-228 | medium | A suggestion can move money from no account | The card asks for the account when it is missing, and the store refuses an extra with none. |
| BUG-229 | medium | Changing the main currency relabels goals without converting them | A goal is shown in the currency of the account it saves into and is left out of the main-currency plan when they differ. |
| BUG-230 | medium | Amounts from 1,900 to 2,100 are not read in a goal | A number is a year only where a year can stand (by 2027, June 2027). |
| BUG-231 | medium | New goal does not read amounts written with some currency signs | The reader takes signs and codes from the app's own currency list, before or after the number. |
| BUG-232 | medium | A goal still counts a transfer marked "not paid" | An unpaid transfer stays linked but adds nothing; marking it paid counts it again. |
| BUG-238 | medium | A transfer sent to a different account in History still counts for the goal | Such a transfer leaves the goal and the month can be paid again. |
| BUG-239 | medium | Quick add reads "12.5 taxi" as 5 December | It is an amount unless another amount is in the line. |
| BUG-242 | medium | Quick add misreads "3 days ago" and month names | Days, weeks and months ago, day and month names and last weekdays are read in the five languages. |
| BUG-246 | medium | Copies of a repeating transfer all claim to belong to the goal | A copied payment never inherits the goal. |
| BUG-233 | low | A goal can reach 100% and stay active | Every change that reaches the target finishes the goal, and lowering it opens it again. |
| BUG-234 | low | Transfers of a deleted goal cannot be counted for another one | The mark of a goal that no longer exists is ignored. |
| BUG-235 | low | A typed emergency-fund amount loses its cents | Only suggested amounts are rounded. |
| BUG-236 | low | The wrong number or a past month can be read in a goal | The number tied to "for" wins, and a past month is asked again. |
| BUG-237 | low | A target raised while paused is not covered after Resume | Resume plans up to the current target. |
| BUG-240 | low | A goal paused by hand does not say that its account was deleted | The reason is recorded for paused goals too. |
| BUG-241 | low | Money moved from a deleted account is offered as irregular income | Such rows are marked and never count as income for Goals. |
| BUG-243 | low | Quick add misreads amounts with spaces and other currencies | Spaced thousands, Indian grouping and every currency sign and code are read. |
| BUG-244 | low | Typing can jump to the start of a field after the page refreshes | The caret position is restored with the focus. |
| BUG-245 | low | The Change link in the plan is too small to tap | The tap area is 44 px; the look is unchanged. |
| BUG-247 | low | At 200% text the saved amount and month names break in two | At large text the percentage or amount moves under the name. |
| BUG-248 | low | The backup and the "Replace everything" warning do not mention goals | Goals are named in both texts. |

## Carried bugs fixed in this round

- **BUG-44** The category page lists newest first and keeps payments still to come in their own section.
- **BUG-48** Changing the currency of an account that has amounts is explained and confirmed once.
- **BUG-60** Changing a category from expense to income (or back) is confirmed when entries or a limit depend on it.
- **BUG-70** Leaving the loan simulator for its results keeps what was typed.
- **BUG-82** The selection bar fits a 360 px phone in all five languages.
- **BUG-83** The page declares the app language, so a screen reader uses the right voice.
- **BUG-84** The Paid, Recurrent, Time and Rollover switches and two fields have names.
- **BUG-85** Text on coloured buttons follows theme colours with enough contrast.
- **BUG-88** Rotating the phone no longer hides the bottom bar as if a keyboard were open.
- **BUG-93** Long wallet balances shrink to fit their tile.
- **BUG-95** The factory-reset text says what is really removed.
- **BUG-96** The version label now names a patch release too (1.5.1 will read 1.5.1).
- **BUG-100** An empty category reads as a prompt, not as a choice.
- **BUG-108** Removing the last widget ends edit mode.
- **BUG-109** Tapping a 50/30/20 widget with no income opens its settings.
- **BUG-110** An unpaid entry is marked in the Latest widget.
- **BUG-114** Day headers show the year when a list covers more than one.
- **BUG-116** Deleting a category also removes its limit, import rules and filters.
- **BUG-117** On one account, day totals count its transfers and add up to NET CHANGE.
- **BUG-126** Icon groups are translated, and the search finds them by name and says when nothing fits.
- **BUG-127** Small Income vs expenses cards no longer cut their amounts.
- **BUG-129** The limit editor's months are stacked, so nothing is cut in French or Portuguese.
- **BUG-131** The Positive and Negative buttons have a full-size tap area.
- **BUG-141** The graph filter's select-all button names what it does.
- **BUG-144** The net-flow bars follow the type, tag and Uncategorized filters.
- **BUG-146** Upcoming lists every loan instalment in its window, not only the next.
- **BUG-155** Closing the purchases page returns to where you were.
- **BUG-158** Amounts in a form use the decimal sign of the language.
- **BUG-163** The average hint says when it covers this month only.
- **BUG-166** Small list widgets drop the icon on narrow phones, so names stay readable.
- **BUG-167** The 50/30/20 income field reads commas and thousands like every other amount.
- **BUG-168** A transfer still to come counts as one transaction.
- **BUG-172** A default category you renamed comes back under its new name, not twice.
- **BUG-174** The bank import review shows dates in the app's own format.
- **BUG-175** Account types are recognised in any language, and an unknown one is kept.
- **BUG-178** A half-filled log survives a look at Stack'd Pro.
- **BUG-183** The weekly graph covers eleven weeks with a label on each.
- **BUG-184** "Highest balance" compares with the days before today.
- **BUG-187** The figures in the stat tiles wrap instead of being cut.
- **BUG-193** A future opening date explains that the account counts from that day.
- **BUG-194** The currency search accepts local letters (zł, đ).
- **BUG-195** Selecting both types is the same as no filter.
- **BUG-198** The note about other currencies has its own place beside the Budget title.
- **BUG-199** A limit set for other months says when it applies.
- **BUG-200** Switching rollover on starts it this month and says so.
- **BUG-201** The figure inside a ring shrinks to fit.
- **BUG-202** Budget moves to the new month by itself at midnight.
- **BUG-205** Insights says "will go over", not "is over", when bills are still to come.
- **BUG-206** Amounts on wallet tiles never break in two.
- **BUG-207** The Income ring stays on Income when the month changes.
- **BUG-208** Focus moves into the period and filter sheets and stays there.
- **BUG-209** With nothing to compare, the badge shows a dash and no arrow.
- **BUG-210** The interest-only help is a real button.
- **BUG-211** An end date before the start is refused, and the row shows both dates.
- **BUG-212** Rates typed as ".5" or "5." are read.
- **BUG-213** A one-off extra cost needs a date.
- **BUG-214** The restore line in the backup log is a full sentence.
- **BUG-215** A damaged or foreign JSON file is named as such.
- **BUG-218** Accented and German debit and credit columns are recognised.

## Still open

None is High. Most need a decision about behaviour or a larger change.

| Bug | Severity | Title | On 1.5 |
|---|---|---|---|
| BUG-43 | medium | Free plan can delete default categories, even 'Adjustment', and only Pro can re-create them | Deleting Entertainment on the free plan still removes it for good, and adding a category still needs Pro. |
| BUG-46 | medium | Typing ¥150,000 opens a yen account at ¥1,500, and renminbi amounts hide their fen | Half fixed: typing 150000 in a yen account now opens it at ¥150,000. Renminbi amounts still hide their fen: ¥6,964.55 reads ¥6,965. |
| BUG-53 | medium | Recurring series stop silently at five years, and any later end date is capped without notice | A monthly rent set to end on 1 Nov 2040 is still stored as 61 payments ending 1 Nov 2031, with no notice. |
| BUG-54 | medium | A daily series stops at its 1,001st day until relaunch, and History cannot go past mid-2029 | A five-year daily series still stops at its 1,001st payment (7 Sep 2029) until the app is opened again. |
| BUG-56 | medium | The Budget Income tab never counts income, so a €2,000.00 salary leaves Salary at 0% | Salary of €2,500.00 received in December: Budget › Income still reads "€0.00 of €2,500.00, 0%". |
| BUG-59 | medium | Goals counts bills not yet due as "Total Spent", with no end-of-month cue | On 12 December a bill dated the 20th is already in Total Spent (€98.00) with no word about it. |
| BUG-61 | medium | History counts a new account's opening balance as monthly gain; Home and Analytics do not | An account opened on 1 October with €500.00: History's NET CHANGE counts it (+€467.60), Analytics does not (−€12.40). |
| BUG-62 | medium | A balance-chart category filter changes Home's Total Balance but not the changes beside it | A "Filtered view" label and a Reset link now appear, but the big figure follows the filter (−€12.40) while the end-of-month change beside it does not. |
| BUG-66 | medium | In Today mode a tapped bar or category row opens the whole month in History, so the rows and totals differ from the figure that was tapped | Category rows are fixed: the list opened from the ring uses the ring's own dates. A tapped bar still opens the whole month in History. |
| BUG-72 | medium | A loan stays "Tracked" after its linked payments run out, hides from Upcoming and cannot resume | On 5 Dec 2031, after the last of 61 payments, the loan still shows "next 04/01/32" with nothing scheduled. |
| BUG-73 | medium | A tracked loan counts a missed (unpaid) or deleted payment as paid | With November marked not paid, the loan still counts 3 payments and €50.58 repaid. |
| BUG-76 | medium | An extra loan repayment must be logged twice, on the loan and in History, and nothing says so | Unchanged in the code: an early repayment on the loan books no expense. |
| BUG-81 | medium | English text is left in Italian, French, Spanish and Portuguese: the icon picker groups, "YTD", "EOM" and "All N transactions" | Icon groups are translated now. "YTD" and "EOM" are still English abbreviations in the other languages. |
| BUG-89 | medium | Saving a recurring series freezes the app for seconds once there are thousands of transactions | Adding a daily five-year series took 0.1 s on an almost empty profile, 2.1 s with 4,700 entries and 6.2 s with 8,300, on a desktop computer. A monthly series is quick (0.07 s with 5,000 entries). |
| BUG-102 | low | Saving a past-month transaction opens History on the current month with no confirmation | A €61.20 expense dated 5 September, saved in November, still opens History on November without it. |
| BUG-111 | low | Month labels such as "Sep 26" read like a date in widget captions | The balance graph and widget captions still read "Dec 26" for December 2026. |
| BUG-112 | low | Add-widget preview shows default settings, and the config step has no preview | Unchanged in the code: the settings step has no preview. |
| BUG-119 | low | Loan results hide the new monthly payment after a "Reduce the monthly payment" early repayment | After a €20,000.00 repayment that lowers the instalment, the results still show only the first instalment, €969.36. |
| BUG-120 | low | Upcoming widget titles tracked loan payments "Loan Payment" but shows untracked loans by name | A tracked loan still reads "Loan Payment" in Upcoming instead of its name. |
| BUG-121 | low | Tracking a loan on a USD account records the € instalment 1:1 in dollars | Unchanged in the code: the instalment is copied as it is into an account in another currency. |
| BUG-122 | low | Cancelling "Update linked payments?" leaves loan and tracked payments out of sync for good | Unchanged in the code: the question is asked once, on the edit only. |
| BUG-123 | low | Restore sheets show English error text, wrong plurals and falsely "skipped" opening balances | In Italian, a restore still says "opening balance rows are owned by the account", and a wrong file "File is empty or missing headers". |
| BUG-124 | low | CSV export writes formula text verbatim, so bank narratives become live spreadsheet formulas | A note "=1+2" is still written as it is. |
| BUG-125 | low | Loan dates and rates, French insights, currency symbols and singular counts ignore the locale | Loans still show "15/10/26" in every language; the rest was fixed earlier. |
| BUG-130 | low | Keyboard can't reach Home cards, the hidden + menu takes focus, and sheets don't hold focus | Tab still skips the wallet tiles and widget cards on Home. Sheets keep the focus now, and the closed + menu no longer takes it. |
| BUG-132 | low | A change in another tab wipes an unsaved form, and the default account doesn't sync | An amount typed in New Log is still lost when another tab changes the theme. Phones have no tabs, so this is web only. |
| BUG-134 | low | Without Play Billing the Pro price never loads, Unlock looks enabled and Restore never ends | Not re-run (it needs a phone without Google Play). The code is unchanged. |
| BUG-143 | medium | Analytics NET CHANGE for one account leaves out its transfers, so the card doesn't add up and contradicts History | For Savings alone, after €300.00 came in and €12.40 went out, Analytics reads NET CHANGE −€12.40 and History +€387.60 for the month. |
| BUG-148 | medium | Bank CSVs with info lines above the header (e.g. ING Germany) cannot be mapped, or fail with "unrecognised file" | A file with ten information lines above the header still offers only the first line's two columns. |
| BUG-150 | medium | At Android font size 200%, balances are cut off on Home, History and Analytics | At 200% text the entry's name is squeezed to one letter in History, and the Analytics balance leaves its card. Home and Goals wrap correctly. |
| BUG-151 | medium | Seven daily recurring series fill the app's storage, and after that new entries are refused | Seven daily five-year series (11,991 entries) still fill the storage; the eighth is refused with a clear message. |
| BUG-156 | low | Send a Feedback does nothing when no mail app handles mailto, and its fallback message never shows | Unchanged in the code. Needs a phone with no mail app. |
| BUG-157 | low | Settings has no Share App entry, which closed-test testers asked for | Settings still has no Share entry. |
| BUG-170 | low | Back after saving a loan simulation reopens a blank simulator form | Kept on purpose: Back from the results returns to the form with its values. After saving, the form is empty. |
| BUG-171 | low | Moving a tracked loan's first payment later leaves its last instalments untracked | Moving the first payment six months later still leaves 55 of 60 payments, ending 15 Oct 2031 instead of 15 Mar 2032. |
| BUG-173 | low | Re-importing an unchanged accounts, categories, budgets or rules file reports "Imported N" although nothing was added | Restoring an unchanged accounts file still says 3 accounts were imported. |
| BUG-186 | medium | Analytics NET CHANGE leaves out an opening balance dated in the period, so the card does not add up and History shows a different NET CHANGE for the same month | Same month, same data: Analytics NET CHANGE −€12.40, History +€467.60. |
| BUG-191 | medium | History draws every row of the period at once, so the Year view freezes for seconds and again after every save | 5,016 entries in one year: 3.7 s to draw the Year view on a desktop computer; a phone is several times slower. |

First decision to make: does money that enters an account by transfer, or as an opening balance, count as a gain? History says yes, Analytics says no (BUG-61, BUG-143, BUG-186).
