# @aqmoney/server

## 1.15.0

### Minor Changes

- 254d873: The AqMoney server now runs on Cloudflare too, and ours has moved there; `aqmoney-server worker` moves a database either way. Bank sync and importing statements are gone, with the connections and logins the server kept: transactions you already imported stay. An AqMoney account looks up receipts of the Kazakh operators WOFD and KOFD only.

### Patch Changes

- 9ff6bf0: The API reference at `/docs` loads nothing from other sites any more: its fonts came from Scalar's.
- 7ed4025: Receipts of WOFD and KOFD load again: one with an amount of 1,000 ₸ or more, a discount or a long product name was refused.

## 1.14.0

No changes in this release.

## 1.13.0

### Minor Changes

- bb57b94: Expose category `isRequired`, `budgetIncome`, `budgetOutcome`, `icon` and `color` in MCP (`list_categories` and `upsert_categories`), add `hasCategory` filter to `list_transactions`, and add `includeExcludedAccounts` option to `get_monthly_report`.

## 1.12.0

### Minor Changes

- c158b4a: Show transactions sharing one fiscal receipt as linked parts (count in the list, sibling highlighting while open, and a linked list with combined total in the receipt card), and accept `qrCode` in MCP `upsert_transactions` so split transactions created via MCP stay linked to the same receipt.

## 1.11.0

### Minor Changes

- 874465b: Connect banks on an AqMoney server from Settings: sync them by hand or daily, import PDF statements, and see a transfer between two banks as one transfer.
- 1adfca0: Your settings can follow you between devices through an AqMoney server, and if you choose, your ZenMoney token too, so there is nothing to paste. Pick what each device syncs in Settings → Sync between devices.

### Patch Changes

- d7e2683: A transaction dated ahead is saved as a plan instead of being recorded.
- 89eaa55: Sync with ZenMoney now deletes there a transaction deleted here before any sync saw it, so ZenMoney and apps that read it show the same balances.

## 1.10.0

### Minor Changes

- b3834da: Settings → Export now also saves your accounts, categories and payees as CSV, and a full backup as one JSON file, made in your browser. A new AqMoney account can be restored from such a file right after signing up, and the server writes the same file at `GET /v1/export` and reads it at `POST /v1/import/backup`.
- c3046bf: The app and the server sign-in pages are now in Kazakh, and the tenge is named «казахстанский теңге» in Russian.
- bac166f: Several people can now share one AqMoney account, like ZenMoney's family users. The main user adds members in Settings → Members, each with their own login. An account can be made personal in its balance dialog, and then its transactions are hidden from everyone else, on the server too, so `/v8/diff/`, export and the MCP tools show a member only the general accounts and their own. Money can still be transferred into another member's personal account, and each transaction shows who entered it.

### Patch Changes

- 5cd6da6: A deleted or stopped plan's payments now disappear from the app, including ones removed through MCP. Sign out and in once to clear any already left behind.
- 50b9e22: Connect assistants over MCP 2026-07-28 with a cacheable tool catalog and smaller transaction pages.

## 1.9.0

No changes in this release.
