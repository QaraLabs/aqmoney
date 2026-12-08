# @aqmoney/web

## 1.9.0

### Minor Changes

- 61b6838: Sign in to AqMoney instead of ZenMoney. Create an account and import your ZenMoney account into it, or start from scratch. Bring such an account level with the ZenMoney one it came from with Sync with ZenMoney, or tick Also write to ZenMoney to send every change to both and bring ZenMoney's changes here as you work.
- 6be7faf: Settings has a home page choice: the app opens on Overview or on Transactions.
- 20e0cf4: Every screen has the same period control at the end of its header: arrows step the month, the year or the span, and `←` `→` do the same. The month now follows you between Overview, Breakdown and Plans, and the span between Savings and Trends. "Compare with" moved into the month picker, Plans' year table into its Month | Year switch, the Savings currency beside the total, and the Transactions period out of Filters into the toolbar. Filters shows how many are on.

### Patch Changes

- aed1d99: AqMoney is now licensed under GPL-3.0 instead of MIT.
- 7d3d6cc: Open receipt shows the fiscal operator's page again, or a link when the operator does not allow it inside the app. When a receipt's items cannot be loaded, the error appears after the first failed try.

## 1.8.0

### Minor Changes

- 99f3ae7: Settings can change the main currency and the day months start on. Both are saved in ZenMoney, so its other apps use them too, and every screen follows at once.
- 226ec1d: Deleted transactions can be seen and restored: `deleted=true` on Transactions adds them to the list, struck through and left out of every total, and Restore brings one or a selection back. Deleting a transaction offers Undo.
- 226ec1d: The Transactions search is a filtered search, as GitLab's is: the filters sit inside the field as tokens ("Category | Food › Groceries"), and focusing it lists the fields, then a field's values, to add one without opening Filters. The text after them searches words and amounts.
- c784b65: The landing page shows the app in two sections: savings and net worth, and spending and transactions.
- 226ec1d: Planned operations are now rows in Transactions, faded and with a dashed chip: what is coming up sits above today, and a missed one stays on its day marked Missed. Save as transaction opens the editor on a plan's values to check them before saving, and Skip passes over it this time. The Missed only filter lists the overdue ones. The plan editor opens in the side pane, and switching a plan between expense and income keeps only the categories that side lists. Plans keeps Budget and Year, and old links to the planned list open Transactions.
- 765b5e2: Filter Transactions from a Filters panel beside the search: types, accounts, categories, payees, no category, refunds only, with a receipt only and missed only.
- 76a3b7e: Trends shows how many months your money would last without income, next to net worth.

### Patch Changes

- 0b3edcb: Plans: the Year table and the Budget fields never cut a number, and income short of its plan reads as still to come instead of overspending.
- a3e56fa: A day's totals in the transaction list are grey like the date, so income no longer shows green in the heading.

## 1.7.0

### Minor Changes

- 0fc2b1a: QaraMoney is now AqMoney, with a new logo: the tört qulaq, the four-petal sign of Kazakh ornament. Nothing changes for your data or settings, and you stay signed in.
- 955cdd5: Settings can export the transactions of a period, or all of them, to a CSV file. It is built in the browser; the data does not leave it.
- f9f3d8e: Overview shows how much of the month's expenses went to categories marked optional, and Breakdown can show only those.
- 353b125: The Overview's month figures are four cards: Income, Expenses, Spending rate and Net. Loans is now a line under Expenses, and Spending rate shows how much of the month's income was spent.
- f270b91: Payees have logos: the icon of the website a payee's name or bank wording names, in the transaction editor and on the Payees page. The payee field also finds a payee by the bank's wording, lists people first for a debt, and a new name typed there becomes a payee record.

### Patch Changes

- 36804df: The left and right arrow keys step to the previous and next month, in place of `[` and `]`. `T` switches Breakdown and the budget between expenses and income, in place of `\`.
- ccfd032: The app loads faster: the connect screen no longer downloads the whole app, and every screen loads the transaction editor only when it opens.
- 175654e: The landing page says plainly what AqMoney does, and its GitHub link opens the repository in a new tab.
- 908dc15: Opening amounts of deposits and loans no longer count as income or expenses or show as 1 January 1970, in the Summary pane, a month opened by its URL, the editor and the CSV export. A person's chip in the collapsed accounts strip opens their debts, an empty filtered list on Transactions offers all time, and the year on Plans stops at the first year with data.
- a37dbe8: Planned operations line up and read like the Transactions list, with each day's totals.
- 781baac: Plan moves up to third in the sidebar, after Transactions, and its shortcut is now Option or Alt and 3. Breakdown moves to 4.
- 4e15ea5: The Overview stats keep their place when you change the month: Loans no longer appears and disappears, and the net, now just "Net", keeps its height.

## 1.6.0

### Minor Changes

- c8e165b: Overview shows what went to loans, with expenses and loans together, and replaces "Added to savings" and "Left over" with the month's net: income minus expenses and loans, with how much of it sits in savings and how much on accounts. Parking income on deposits no longer reads as a loss.

## 1.5.1

### Patch Changes

- 3509326: The Breakdown and Overview donuts fit their cards at any width: the ring shrinks to leave room for its total, and only in a narrow column does the total move under it, centred.
- d009bae: A transaction whose category, account or payee is cut short in a narrow list now shows the full text on hover.

## 1.5.0

### Minor Changes

- f58ea88: On Plans, the Planned / Budget / Year switch sits beside the title and no longer moves between views, and on a phone the month and the year share the same row. The `\` key switches between expenses and income on Breakdown and the budget.

### Patch Changes

- 2eeacdd: Breakdown's tiles and bubbles get the same room beside the list as the donut, and tiles and bubbles show a category's subcategories inside it.
- 1a0baa3: On a phone, the Expenses / Income switch on Breakdown and on the Plan's budget view fills the row like the month under it.

## 1.4.0

### Minor Changes

- 43726a3: The transaction editor picks the kind with one press and offers your likeliest categories as tiles, reordered by the amount and payee you enter; Yesterday sets the date in one press.
- b065eed: On a phone, a New transaction button floats over every screen, so adding one is a single tap from anywhere.

### Patch Changes

- 7db039e: Keyboard shortcut hints are no longer shown in the phone layout.

## 1.3.1

### Patch Changes

- ecc7e5f: Settings lists each currency's latest rate from Frankfurter, the source Savings and Trends use, instead of ZenMoney's; a currency Frankfurter has no rate for still shows ZenMoney's, marked.
- c7fd636: Bitcoin is counted in µBTC, as ZenMoney counts it: amounts say µBTC, and Savings and Trends no longer value a bitcoin account a million times over.

## 1.3.0

### Minor Changes

- d649032: The transaction editor's More menu narrows the list to the transaction's payee, category or account, as the row's right-click menu does.
- b8b1523: The exchange-rate sheet in Savings shows, per currency, what the money cost against what it is worth, and says that money counts at the rate of the day it reached savings.
- d8e0ea8: A transaction opened from a Savings list lands on Transactions with the list narrowed to that kind: interest opens among the interest, a contribution among the transfers on that savings account.
- e4e7009: Savings opens on the year to date instead of the past 12 months.

### Patch Changes

- 50a80b0: Exchange rates are now every day's rate from Frankfurter, up to today. Savings and Trends no longer value a day at a rate from up to a week earlier.

## 1.2.0

### Minor Changes

- 025a1ff: An experimental advanced Transactions screen (Settings → Experiments): a full-width table with columns you can move, resize and hide, and the new-transaction form always beside it for entering many in a row.
- 85e6762: Plans has a Year view: the whole year's budget as one table, with plan, actual and what is left for every category and month, plans typed right in the cells, and a context menu that copies a plan to the next month or to the end of the year.
- a46d111: The editor's category list nests subcategories under their category, and clicking a chosen category swaps it in place.
- fddd4ca: Merge transactions: tick several rows (Shift ticks a range) and merge them into one, with the amounts netted.
- a62584d: Search words combine with an amount ("taxi 1500"), and right-clicking a transaction offers to duplicate it or list every transaction with its payee, in its category, or on its account.

## 1.1.0

### Minor Changes

- 2df213b: Search and filter transactions the way GitHub does (`category:`, `account:`, `payee:`, `type:`, `amount:`, `date:`) on Transactions and the Overview; a Summary pane beside the list in place of the totals line; day headings in the Overview's list; a range of days dragged on the spending chart, with what the picked days spent, earned and netted; transactions open over the Overview in place, starting in the amount; a category with no subcategories splits by payee; the donut's total sits beside the ring.

## 1.0.0

### Major Changes

- First release. A web client for ZenMoney: accounts across banks and currencies in one balance,
  transactions with receipt items, planned operations and budgets, breakdown and trends, and a savings
  view that separates what you put in, the interest it earned and what exchange rates did to it. It
  runs in the browser, in English and Russian, light and dark, with a demo built on Kazakh banks and
  merchants.
