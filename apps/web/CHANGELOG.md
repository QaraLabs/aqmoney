# @aqmoney/web

## 1.16.0

### Minor Changes

- c551836: The app is locked, and your data on the device is encrypted. Face ID, Touch ID or Windows Hello opens it, or a password you choose for that device, and it locks itself when you leave it alone. Settings, Security has the rest.
- 6168c7b: Claude and other AI assistants open an account with its key: Settings, Account, Connect an assistant has the address, the key and a command ready to copy. They no longer sign in with an email and a password, so connect each of them again. While the server answers an assistant it has the key and the account in its memory, and it keeps neither.
- 84b1ca9: Sign in with one touch. A new account needs your currency and your face or finger, and the next device nothing but that: there is no password to make up. The account key is the spare way in. The app offers to save it as a picture, and any camera pointed at it opens the account. An invitation to a shared account is a link. Build the iPhone app again from this version: an earlier one cannot open an AqMoney account any more.
- ca7be5c: AqMoney accounts are end-to-end encrypted, so the server cannot read your finances, synced settings or saved ZenMoney token. An account that has an email and a password is moved in the app, with those two and for the last time. You can delete your account yourself in Settings.

### Patch Changes

- b27a661: The page runs the app's own scripts and no others: a script someone slips into it is refused.

## 1.15.0

### Minor Changes

- 6edd167: Finish a category or a whole budget side for the month with Finish and Finish month alongside Cover and Cover all. Remaining unused limits drop to what was actually recorded, open planned operations for that month are skipped without raising overspent limits, and Undo brings both back.
- 254d873: The AqMoney server now runs on Cloudflare too, and ours has moved there; `aqmoney-server worker` moves a database either way. Bank sync and importing statements are gone, with the connections and logins the server kept: transactions you already imported stay. An AqMoney account looks up receipts of the Kazakh operators WOFD and KOFD only.
- 559016d: Cover all of a month's overspending with Cover all in the budget. It raises each overspent limit to what you spent, and you can undo it.
- 2c127ac: Cover one category's overspending with the Cover button on its row in the budget, and undo it if you change your mind.
- 6cc9292: Filter from a row that is always in sight: Account, Category, Payee and Type each open their own list and show what you picked, with its logo or icon. It is on Transactions, Overview, Breakdown, Budget and Schedule. Search on Transactions is now a field you can always see. The arrows beside its period are gone; press the period to change it. Expenses or Income on Breakdown and the currency on Net worth are pills in the same row, and Breakdown's Categories and Payees are two icons.
- bc4591d: On a phone the web app now looks and works like the iPhone app: a floating glass bar with Home, Budget and Insights, cards by day, the same transaction form with its keypad, and sheets you pull down to close. Insights is new there: net worth, how long your money lasts and what changed. On a computer, turn on Glass interface in Settings → Labs to have the same look.
- 169faf2: There is an iPhone app now, with the same budget, insights and experimental screens, and payments recorded through Shortcuts. It is not in the App Store: build it from `apps/mobile` with Xcode.
- 43ecdfc: Turn on Events in Settings → Labs. Group purchases and refunds by event, or let a trip take in everything bought on its days. Big purchases are suggested as events. Track a budget and exclude events from Breakdown.
- bb71ec4: Turn on Subscriptions in Settings → Labs. Payments in your Subscriptions category count at once, monthly or yearly. See price changes and watch for charges after cancellation.
- 4d09367: Events and the subscriptions you confirmed or left out now follow you between devices through an AqMoney server.
- fe2a1f8: The landing page shows what the app does with pictures you can try: what is still free to spend this month, who you pay the most, a receipt split by items, each month by category, the payments ahead and every account over a year. Its colours now go from lime to indigo.
- 201031d: Net worth now shows, month by month, what raised and lowered your net worth, then the same for your savings. Flow shows how money moved between your accounts.

  These charts replace the stacked bars, Income and expenses, the savings value chart and What changed. Press a figure under Savings for its transactions, and a savings account in Balance history for its details. The Accounts and Movements lists are gone.

- 169faf2: Add an account by hand with New account, under your accounts: a card, a bank account, cash, a deposit or a loan, with its bank, currency, balance and terms.
- 8183232: Open a category's or payee's transactions by pressing their count in Settings. The counts cover all time, and a category's includes its subcategories.
- ac985c0: The app is rebuilt for phones around three screens: Home, with your balance, your accounts, what is planned next and every transaction; Budget, with what is left of each limit; and Insights, which Breakdown opens from. A round button beside them adds a transaction. An account opens on its own page with its balance and its transactions. Filters wait behind one button in the header. Budget on a phone no longer shows the projected balance, the sum for each day or the table of a year; a wide screen still does.
- 3788062: Projections say when each loan ends and when your money would be enough to repay them all early.
- 5cadf1b: Projections follow your budgets, planned operations and loans once you plan ahead, with interest at your deposit rates and as much unplanned spending as last year had. The page shows what the amount is made of, with nothing to set.
- 64c6395: Projections take each deposit’s rate from the interest you planned, then from the account, then from what it was really paid, so a renewal or a new rate is counted.
- 5dec3af: Turn on Projections in Settings → Labs to forecast your accounts and savings. Test future events and see how long your money lasts without income.
- 01f374c: Drag the sidebar's edge to make it wider or narrower. Double-click the edge to reset it.
- 8f89ffb: Year Wrapped now includes a card showing how many months you saved money, with a petal for each month.

### Patch Changes

- e453f37: The button that opens an account's settings is now a gear, and it no longer overlaps the balance beside it. The balance of a card in several currencies no longer opens a tooltip over the row above.
- ebb6749: The demo and your own account no longer share what you try on Projections, the accounts that count as savings, the default account or the order of accounts. Leaving the demo no longer deletes what you tried in your own account.
- 064edd8: On a phone, Insights can leave your events out, as Breakdown does.
- caa1d97: Switching a transaction to an account in another currency no longer asks you to confirm the amount before saving. The number stays as you typed it, and only the currency beside it changes.
- 76ddcd3: Editing a planned operation that does not repeat changes it, also when it is overdue or more than a year ahead. It could stay as it was, show twice or disappear.
- 169faf2: With days picked on Overview's spending chart, the list under it adds up to the same total as the chart, refunds included.
- 12bbe42: A privacy page in English, Russian and Kazakh says what is kept, who sees it, and how to opt out or erase it. The front page and Settings, About link to it.
- f041938: Shift-click accounts in the sidebar to filter by several at once. Shift-click one again to take it out.
- 8ef08c7: Signing out now deletes your data from the browser at once. Before, it could take several seconds with the data still there.
- c4b0712: Suggest up to three likely payees under the Payee field once you enter a category or amount, ranked by category, amount similarity, account, recency, and frequency, with one-tap selection on both web and iOS.
- 8ef08c7: Undo after deleting a transaction, and Restore on a deleted one, bring it back. ZenMoney and AqMoney servers used to keep it deleted.

## 1.14.0

### Minor Changes

- acea417: The landing page is new and calmer. Payments sort themselves into categories as you scroll, and the page now shows the app's real screens.

### Patch Changes

- 3b5d39b: The petals on the Year Wrapped cover no longer run under its title and buttons.

## 1.13.0

### Minor Changes

- eeaba9a: Calmer screens. Every page is one column of the same width under its period, charts are on the left with their figures on the right, and rings are level with their lists. Icons are filled, categories sit on solid discs, and transactions are two lines. A filter has one chip for each field, however many values are picked in it, and a budget's limits look like the fields they are. Bank logos are back in the sidebar, which now keeps the accounts from 1024px and has sync and Settings as icons at its foot.

  Breakdown picks its chart and grouping in one press, and one of the charts is a cash flow diagram, from income to what was kept and each category. Plans is now two pages: Budget starts with the month's chart and what is safe to spend, then one-line tables, and Schedule's calendar has a dot for each planned operation, missed ones in yellow. Savings is now Net worth, one page without tabs, with loans and every balance's history from Trends; the forecast is gone. Categories, Payees, Banks and the ZenMoney token open inside Settings.

  Links to `/plan`, `/savings`, `/trends` and `/token` no longer open. Year Wrapped left the sidebar and opens from the command menu.

  The breakdown's payees show their logos. Long lists on Overview scroll, and the page no longer ends in empty space. Pages load as the shapes of what is coming. With "Keep accounts on every page" off, the sidebar keeps the same links and folds the same way everywhere. The button that folds the sidebar is in its top left corner and stays there, as do the page icons. Installing the app is its own section in Settings, Account.

  A new transaction starts on the account you paid from most in the last two months, unless you set a default. Right-click an account and tick "Use for new transactions" to set it; the choice in Settings is the same one, and new plans follow it too.

  Safe to spend now counts a subcategory's spending towards the limit on its category. It used to hold back too much.

  Year Wrapped is redrawn: every card fills the screen in its own colour with one sentence and a large picture of your year, from piles of banknotes to a city of your days. It plays by itself, and ends with a board you can save or copy.

## 1.12.0

### Minor Changes

- 5c951da: Redesign the app on one grid: the screens and your accounts share one sidebar, each page is a single panel without boxes inside boxes, Overview shows the whole spending list, and category colours stay readable in both themes.
- 85a1618: Cover a category’s overspending in one click by setting its monthly limit to what you spent.
- d162a4e: See scheduled and recorded credit repayments in Plans when repayment tracking is enabled. Upcoming repayments reduce the amount you can spend.
- 6cf51d5: Stop the forecast counting an earlier salary on top of the planned one, and show what paying a loan off early would take.
- ab07e6e: Forecast now uses scheduled income, expenses and loan payments on their planned dates and averages other income and spending separately.
- 77d989e: Group deposits from the same bank in the account sidebar and sheet, with a combined balance and a row per deposit.
- fcdcfb9: Set aside deposits and bank accounts for loan payments outside your balance and savings. Convert a deposit to a bank account without changing its balance or transaction history.
- 342635b: Join accounts in different currencies into one multi-currency card: one row in the accounts panel that unfolds by currency, one entry in pickers and filters with the currency chosen under it, and exchanges inside the card shown as such. It works with ZenMoney and AqMoney servers alike.
- c96dd8a: Allow editing or skipping a single occurrence of a recurring plan without changing the rest of the series, and allow selecting receipt items directly in the transaction editor and splitting a transaction across categories up to the full amount.
- c158b4a: Show transactions sharing one fiscal receipt as linked parts (count in the list, sibling highlighting while open, and a linked list with combined total in the receipt card), and accept `qrCode` in MCP `upsert_transactions` so split transactions created via MCP stay linked to the same receipt.
- fa1cd89: Remember Include repayments across Overview and Breakdown, sync it with Layout, and show common currencies in Kazakhstan alongside your own exchange rates.
- 32921ed: Show credit repayments in the Overview spending breakdown with an optional switch.

### Patch Changes

- d69b1ef: Use a hyphen before the currency code in multi-currency account names.
- 20a4f6f: Check paydays and monthly balances to show when you can pay off your loans and still cover expenses until your next regular income.
- c446788: There’s a small surprise hidden in the landing page and Settings.
- 16ec6c8: Return 404 without caching for missing static assets, prevent the service worker from caching HTML as an asset, and reload automatically if a lazy route chunk fails to load after an update.
- 4158f54: Include credit repayments in the Overview expense total and its comparison when the setting is on.
- a835a69: Refresh Year Wrapped with visible story controls and show it in navigation from December 21 through January 14.
- 2b139d6: An account's balance now counts transactions that are still waiting to be sent, so it always matches the list.

## 1.11.0

### Minor Changes

- 65436cc: Edit account names, choose bank logos or symbols, and manage balance, savings and archive settings from the accounts panel.
- bdf271e: Right-click the sidebar, the accounts panel or a page (press and hold on a touch screen) to choose what is there and in what order. The digit shortcuts and the phone bar follow the menu's order.
- 874465b: Connect banks on an AqMoney server from Settings: sync them by hand or daily, import PDF statements, and see a transfer between two banks as one transfer.
- cc9ec40: The menu names every screen, and Accounts has a place in it and on the phone bar: it opens the accounts panel beside the page you are on. The panel is calmer: whole amounts, the edit pencil on hover, and only cards and accounts unfolded. Savings is now shortcut 4 and Breakdown 5.
- 0b90a08: The projected balance on the Overview now shows the month's balance day by day, through the plans to its last day, and the lowest point ahead when the plans dip below what the month ends with.
- 5988f55: The Overview shows where the month's money went, by category. The day-by-day chart it replaces is one right-click away.
- 9c122bc: Plans opens with what is safe to spend until the month ends, in total and per day. Limits are typed in the row itself, and each row says how much is left or how far over it is.
- 1adfca0: Your settings can follow you between devices through an AqMoney server, and if you choose, your ZenMoney token too, so there is nothing to paste. Pick what each device syncs in Settings → Sync between devices.
- fb15e0e: Settings are a list of sections with the open one beside it, and Layout gathers what each page shows. Keyboard shortcuts can be reassigned or removed, with new ones for Settings, sync and receipt scanning.
- e0ed248: Trends is split into tabs: Summary, By account and Forecast.
- 75ee67d: Year Wrapped: look back on a year in a few full-screen cards, and save the summary as an image, with or without the amounts.
- 80ebfe2: Show existing ZenMoney family members and restore AqMoney backups directly into a new ZenMoney account.

### Patch Changes

- 0b21bce: What is left of a budget counts only the categories that have a limit, in the month and in the year. Spending without a limit is shown on its own line.
- d7e2683: A transaction dated ahead is saved as a plan instead of being recorded.
- 55fa7a3: Hiding savings now masks transaction amounts in What changed and hides the change percentage, account share and deposit rate.
- ea5aa57: Changes made offline are no longer lost when the server is briefly unavailable, the sign-in expires, or the app is open in another tab. Signing out says how many changes have not been sent.
- f7c8cc6: Planned payments left behind by a plan that was stopped or deleted now clear on their own at the next sync, with no need to sign out and in.

## 1.10.0

### Minor Changes

- 12a3ed6: Breakdown can show a quarter or a year as well as a month, with the comparison and the strip of periods following.
- 059ac79: Adding a transaction is quicker. The amount takes the account's currency, up to three likely categories sit under it, and a routine such as the same bus fare leads them. Split is in one place.
- b3834da: Settings → Export now also saves your accounts, categories and payees as CSV, and a full backup as one JSON file, made in your browser. A new AqMoney account can be restored from such a file right after signing up, and the server writes the same file at `GET /v1/export` and reads it at `POST /v1/import/backup`.
- 19fe098: AqMoney can be installed as an app and opens offline. Changes made without a connection are kept and sent when it returns, a new version is offered with a Reload button, and the install shortcuts add an expense or an income in one tap.
- c3046bf: The app and the server sign-in pages are now in Kazakh, and the tenge is named «казахстанский теңге» in Russian.
- 2495b36: Link a planned operation to a payment already in your transaction history.
- cf96df9: You can sign in to your own AqMoney server: pick Own server on the sign-in screen and enter its address. Ours stays the choice under AqMoney.
- 8e98637: Adding a transaction on a phone works as it does in ZenMoney's app: the whole screen, Save at the top, the likely categories as pills, and a keypad with + − × ÷ = that never covers the form. The currency of a purchase is picked beside its amount, a receipt is scanned from the payee's row, and Repeats is the last row.
- e14566d: Plans has a Schedule with every planned operation, missed ones on top, and a calendar that moves through it. Transactions now lists only what was recorded, so its Upcoming and Missed tabs and the Summary are gone.
- e16fa20: Overview shows upcoming payments beside transactions. Pick categories to compare their spending lines. Spending and net worth tooltips now show the total first, and the spending forecast includes the month-end balance.
- 6398c40: A scanned receipt fills in its shop: the name you gave it last time, when it is from the same cash register, or else the seller named on the receipt as a suggestion.
- 6b606ac: Savings lists each account with its own balance. Open one to see what it is worth, its history and what changed it.
- b08b21f: Scan receipt is one tap away on a phone: a small button over New transaction.
- bac166f: Several people can now share one AqMoney account, like ZenMoney's family users. The main user adds members in Settings → Members, each with their own login. An account can be made personal in its balance dialog, and then its transactions are hidden from everyone else, on the server too, so `/v8/diff/`, export and the MCP tools show a member only the general accounts and their own. Money can still be transferred into another member's personal account, and each transaction shows who entered it.
- 516bb5b: One Filter for Transactions, Overview, Breakdown and Trends. Pick several accounts and categories, or leave some out, and see every filter as a chip you can remove. It replaces Scope, and it stays in the link. Comparing with another month is now off until you choose a comparison in the period picker. Breakdown’s Optional only switch is in Filter.
- 7e40120: Right-click a transaction in any list to duplicate, filter or delete it, with Undo. Several selected transactions can be deleted at once.
- c1b2a35: Trends shows a forecast of your balance and savings against what is left on loans, for 6 months to 5 years ahead, and the month the first covers the second.
- 4b59281: Click an account's balance in the accounts panel to set what it actually holds, with an adjustment transaction in the category you pick, or without one.
- e6979bf: Adds a visual 4-column category icon grid with inline subcategory trays, quick category creation, and Refund switch in the transaction editor; a touch calculator operator bar, one-tap suggested payee chip, and create-time split; a today pace marker on budget bars, a monthly plan trajectory burn-up chart with safe-to-spend, and a monthly payment calendar; an accounts balance structure and currency distribution dialog; analytics account/category exclusions, spend-share comparisons, and interactive anomaly highlighting; plus receipt badges in transaction rows and an "Accounts in balance" filter.

### Patch Changes

- 5d8d229: Chart tooltips are easier to read: one text size, the total first and its parts below.
- 5cd6da6: A deleted or stopped plan's payments now disappear from the app, including ones removed through MCP. Sign out and in once to clear any already left behind.
- c1aeb79: The transaction editor suggests categories as you type a payee, even a half-typed or differently worded one, and with a category chosen it lists the places you used in it first.
- 04ebbb0: Savings hides archived accounts in the Accounts list until you press Show archived.
- 7108bae: Read calendar controls, notifications, errors, and PWA install details in the language selected in AqMoney.
- ba8d187: Overview spending forecast now includes both dated future transactions and remaining category budgets; new transactions support a configurable default account, instant amount focus, bottom-sheet account pickers on phones, and better category/payee suggestions; and the installed app automatically updates to new releases without needing a browser cache reset.
- 7108bae: Show the app update button after the editor closes so it can be used by mouse or keyboard.
- eaa6351: Hide archived accounts and categories by default while preserving historical totals and names.
- 305868b: When ZenMoney deletes something that is still here, the sync button shows a dot and opens the review when pressed.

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
