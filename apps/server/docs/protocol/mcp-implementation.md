# Our MCP server (`src/mcp`)

The tools started as ZenMoney's: `src/mcp/catalog.json` was its published list. They are ours
now, and the list differs: compatibility with ZenMoney's names is not a goal, the clients are
models. A model has to be able to make any change a person can make in the app, and every
definition and result costs it context, so both are kept short. No tool was ever called on
ZenMoney's server, so what a tool does and returns is our own; [unknowns.md](unknowns.md) lists
the open points. Financial context keeps separate tools for reading records, saving them, and
calculating goal progress, so each call has one intended effect and its own tool annotations.

## Transport

- `/mcp` uses Effect's MCP server (`effect/ai/McpServer`) over Streamable HTTP.
  The [2026-07-28 revision](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
  supports `server/discover`, `tools/list` and `tools/call` without a session, and drops `ping`.
  Effect verifies the protocol version and routing headers against the request body.
- The 2025-11-25, 2025-06-18 and 2025-03-26 revisions use `initialize` and an in-memory
  `Mcp-Session-Id`. An unknown version in `initialize` gets 2025-11-25. Clients using these
  revisions initialise again after a restart. An accepted notification is 202 without a body.
- The catalog follows its checked-in order across revisions. The 2026 revision lets clients
  cache the tool list privately for one minute. Tool calls carry no cache hint.
- `GET` is 405. `Origin`, when sent, must be the public URL (403 otherwise). A body over
  4 MiB is refused.
- Auth comes first: any bearer token `/v8/diff/` takes, a session's or an OAuth access token.
  Without one the answer is ZenMoney's 401 (probes 229, 230), with our public URL in
  `resource_metadata`; the document it names is served by `oauth/`. ZenMoney refused its diff
  token here; we do not.
- A tool that refuses answers a result with `isError: true` and one line of text. An unknown tool
  is JSON-RPC -32602. A failure of ours is the JSON-RPC internal error, and the log names the
  tool and nothing of the call.
- A result is the JSON as text, once: no `structuredContent` and no `outputSchema`. Amounts are
  printed exactly. A member that is null is left out, as are an empty `tagIds` and a false
  `hasReceipt`.
- Arguments are checked by our own schemas, which refuse an unknown property; the message starts
  with `invalid arguments:`.

## Writes

- A tool runs in one database transaction and writes through `Sync.push`, so validation,
  balances, marker processing and cascades are the diff's rules, a call is atomic, and a diff
  client sees the change at its next sync. What the engine refuses is reported as `rejected: …`.
- Idempotency: the n-th creation of a call gets the id `uuid(sha256(user, requestId, kind, n))`.
  A retry maps to the same ids: present is `already_exists`, deleted is `already_deleted`. There
  is no request table; the write itself is the record.
- Amounts: at least 0.01 before rounding and at most 999999999999999, then four places, half
  away from zero. Above 922337203685477 we refuse, as `money/` does.
- Results are in input order: `{status, id, <object>}`.

## Mapping

- Account types: the diff's `ccard` is `card`. `openingAmount` is `startBalance`. `term`
  `PnD|M|Y` is `endDateOffset` and its interval; `payoffPeriod` is `payoffStep` and
  `payoffInterval`; a loan's `repaymentType` is `capitalization` (annuity is true, our reading of
  the wiki); `institution` is `company`; `externalIds` is `syncID`. The engine refuses a new
  `emoney` account, so this tool does too.
- Debt accounts: the diff's debt account is hidden. `list_accounts` derives one account per
  counterparty (the merchant, else the normalised payee) and currency (that of the user's own
  side) from the live debt transactions. Its id is `debt:<CODE>:m:<merchantId>` or
  `debt:<CODE>:p:<payee>`, and its balance is positive when the user is owed. These ids work in
  `accountIds` filters, in `get_account_balances` and in goals.
- Transactions: one side is an income or an expense; two sides are a transfer, or a debt
  operation when one side is `account: {type: "debt", merchantId}`. The engine wants a payee on
  a debt operation, so the merchant's title is stored as one when none is given. A creation
  starts unreviewed; an update marks the transaction reviewed unless `isReviewed` says otherwise.
- Scheduled transactions: a schedule is a reminder with an interval (`unit`, `length`,
  `dayOffsets` are `interval`, `step`, `points`). A one-off payment is the marker of a reminder
  without an interval, shown with `scheduleId: null`.

## Tool notes

- `list_*`: offset cursors. Transactions sort by date, then creation, then id. `isReviewed:
  false` means unreviewed and changed since midnight seven days ago at UTC-12.
- `list_transactions`: `fields` returns only the named ones and `id`. `originalPayee` is left out
  when it equals `payee`. `hasCategory` filters for transactions with or without a category. On
  2026-07-28, the default limit is 20 and the lookup tables are included when `includeReferences`
  is true. Earlier revisions default to 30 and include the lookup tables unless
  `includeReferences` is false.
- `list_categories`: roots by name, then children by name.
- `delete`: transactions, schedules, planned payments, categories, merchants, goals, records and
  accounts in one atomic call. An account goes as a deletion in the diff, so the server does what
  ZenMoney does: its own income and expense go, a transfer becomes the other account's income or
  expense, and its plans stop. The description steers a client to archiving to keep history; the
  virtual debt accounts cannot be deleted. A category takes its subcategories and budgets and leaves its operations untagged. A merchant's
  operations are unlinked first, so its name stays as their payee. There is no merge: a client
  re-tags, then deletes.
- `update_user`: the main currency and `monthStartDay`, the two fields ZenMoney lets a client
  change. Budgets are not converted.
- `upsert_categories`: the two-level rule is checked on the state after the batch. Supports
  `budgetIncome`, `budgetOutcome`, `isRequired` (`true`/`null` mandatory, `false` optional), `icon`
  and `color`; omitted fields keep their stored value (`budgetIncome`/`budgetOutcome` default to
  `isIncome`/`isExpense` on create), and `null` clears `parentId`, `isRequired`, `icon` or `color`.
- `search_merchants`: saved merchants and past payees only, for there is no public brand base;
  `countryCode` is taken and ignored. A name is matched as written and in Latin letters: exact,
  prefix (of the name or a word), substring (every fragment), fuzzy (every fragment within a
  small edit distance of a word).
- `search_financial_institutions`: the `company` dictionary without deleted rows. A company
  matches when a word of the query is in its title or full title. Those the user's accounts use
  come first, then more words matched, then the name.
- Schedules: creating one, or changing its timing, writes its markers from today to a year ahead
  or to `endDate`. Month and year steps keep the start's day, cut to the month's length. After a
  change of the schedule, a planned marker from today on follows it: the money if it still
  equalled the old schedule's, the labels always, the comment if it was the old one. Listing or
  upserting extends the schedules made through MCP (table `mcp_schedules`) to a year ahead; other
  clients write their own markers. A payment given a category, tags, a merchant or a payee of its
  own becomes a one-off, and its slot keeps a `deleted` marker so it is not written again.
  Stopping a schedule deletes it when nothing was processed; otherwise it deletes the planned
  payments and ends the schedule yesterday.
- `get_monthly_report`: month `YYYY-MM` runs from `monthStartDay` of that month to the day before
  the next one's. Only accounts in the balance, without debts, unless `includeExcludedAccounts` is
  true (which includes out-of-balance and archived non-debt accounts, matching Plans and Breakdown). Rows, each with its children
  counted in: `income` and `expense`, `<section>:<categoryId>`, `<section>:none`, `transfers`
  with `transfers:debts|loans|deposits|other` (what crossed the balance's edge; transfers inside
  it are left out), and `net`. An income in a category that is only for expenses is a refund:
  `factWithRefund` is `fact` less the refunds. `planned` is the month's planned markers.
  `budget` is the category's budget, else the sum of its children's; a section's is the total
  budget's row, else the sum of the roots'. Every amount is converted at its own date's rate.
  `planSettings` is not applied.
- `upsert_monthly_report_budgets`: sets one side and locks it, an exact limit as the app writes
  one. 0 clears it; the row stays, unlocked with a zero amount, because the diff cannot delete a
  budget.
- `get_instrument_rates`: the last rate on or before the date, else the first later one, else
  the dictionary's; `null` when a currency has none.
- `get_transaction_receipts`: there is no receipt store. A transaction with a saved `qrCode`
  answers that alone; the others are in `notFound`.
- Financial context: table `mcp_context_items`, deleted softly. An item is `{type: "record",
  description, relatedGoals}` or `{type: "goal", goalType, title, amount, instrument, startDate,
  targetDate, accountIds | accountPresetType, completionDate}`. A new goal is in the user's
  currency and starts today. A deleted goal leaves the records that named it.
- `get_goal_progress`: balances at the end of the date. `savings` is the unarchived accounts
  marked as savings, `non_debt` the unarchived ones that are not loans. Goals that count funds
  share the positive balances, in the user's currency, in this order: the earlier `targetDate`
  (none last), DEBT first, the larger target, the id. A DEBT goal with a target of 0 or less
  measures how far the balance came from where it stood the day before `startDate`. A goal that
  has not started gets nothing; a completed one reports 1 and gives its funds back.
