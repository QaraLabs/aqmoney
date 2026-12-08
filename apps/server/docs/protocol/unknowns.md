# Not established

What ZenMoney does here is not known from the recordings (`testdata/probes/`) or its wiki. Each
item says what this server does instead; the code marks the same places.

Two outside sources are quoted below. "zerro" is
[its notes on the diff](https://github.com/ardov/zerro/blob/fec508d617fb62757a18acfb97645d7f61efb195/src/zerro-core/internal/domain/zenmoney/sync-api.md),
observed on the same endpoint by another client's author: strong evidence, but not our recording,
and a recording wins where the two disagree. "Support" is what ZenMoney's support answers users
(July-September 2026).

## To probe next

Open questions a throwaway account can settle. Until then the server does what is said here.

- Debt account `balance` with debts in several currencies: converted (at which rate), or the bare
  numbers added up? Ours adds the bare numbers, so it means nothing once currencies mix; clients
  should sum the transactions per currency, as AqMoney does.
- A marker written with state `deleted`: zerro says ZenMoney ignores it, the wiki lists the state,
  and AqMoney skips a planned operation that way. Ours stores it. If zerro is right, skipping does
  not work in AqMoney with ZenMoney today.
- Reminder `points`: zerro got `[0]` back for every list it sent, the wiki documents `[0, 2, 4]`.
  Ours keeps the list and turns only an empty one into `[0]`.
- The words of the refusals zerro saw without quoting them: a new `emoney` account, a debt without
  a payee, a reminder between debt accounts, a repeating reminder without a positive `step` or with
  more `points` than `step`. Ours are made up.
- Deleting a merchant that has a live debt transaction: a 400 or ignored? Ours ignores it. Once
  the transaction is deleted, zerro saw the merchant's deletion remove its row too; ours keeps the
  row, soft-deleted.
- The debt account's currency when the user changes theirs: the wiki says the two are always equal,
  zerro that a client cannot change it. Ours stays as it was.
- Does renaming a merchant change the payee of its reminders and markers? Ours changes
  transactions only. Does an account's new currency reach its reminders and markers? Ours does.
- Budget copying to the next month, the rate limit, and family accounting: see below.
- zerro also saw `balanceCorrectionType: null` and a changed `user` refused. Not checked here.

## Diff (`src/sync`)

- Tie rule: the write applies (`>=`). Probe 173 is an exact tie: it sent 1796496039 with an offset
  of 6 s, and the stored time was 1796496045 in every earlier pull (124, 141, 142, 168). This
  takes the offset to be `serverTimestamp` minus the client's time, which fits every pull. The
  wiki agrees (only a newer server object is kept); zerro says an equal time is ignored.
- zerro also calls the cursor exclusive; probes 095 and 099 show it inclusive.
- Order of checks inside one object: each property in the recorded order for presence, then its
  type; relation checks follow, then object rules (both amounts zero, debt account, loan terms).
  Order across entities: user, account, tag, merchant, reminder, reminderMarker, transaction,
  budget, then deletions.
- Messages not recorded, ours follow the recorded pattern: malformed `currentClientTimestamp`
  (`Wrong format of currentClientTimestamp`), an entity field that is not an array, an unknown
  reminder on a marker (`Invalid relation "reminder" ...`), a bad marker state or date, an
  unparseable transaction date (`Invalid property "date" ... Wrong value`).
- Dates: `YYYY-MM-DD`, an ISO date-time (date part) and `M.D.YYYY` (month first, as probe 191
  shows for `05.12.2026`) are accepted; anything else is rejected.
- A pushed object whose id has a tombstone is ignored, as zerro saw too.
- `enableCorrection`: the creations that sent `balanceCorrectionType: "request"` came back `true`,
  the one without it kept `false` (probes 038, 087, 177). We set `true` only on creation; an
  update keeps what it sends.
- A stale or deleted object is dropped before its relations are checked, so an offline edit of a
  transaction whose account another device deleted does not fail the whole push.
- From zerro, not recorded by us: the debt account cannot be deleted or change currency; a renamed
  merchant renames the payee of its transactions; an account's new currency becomes that of its
  transactions, amounts untouched; payees are trimmed, and an empty payee or comment is null.
- Amounts that are not zero but round to zero remove the transaction (zerro). ZenMoney drops the
  row; ours soft-deletes it, so the two-way sync can pass the deletion on.
- Tag tree: a tag moved under another takes its children along (no third level), and a parent
  whose own parent is the tag itself is dropped (no cycle). Not recorded.
- Balance rules for loan, deposit and debt accounts; balance correction transactions. We use one
  rule: `startBalance` (not for loan/deposit) + incomes - outcomes of live transactions, which
  matches every recording, the debt account included.
- Transactions: the suggested tag is applied on creation only (an update could otherwise never
  clear a category); `originalPayee` is kept from creation on updates (zerro saw the same); `opIncome/opOutcome` null
  becomes 0 on update only (probe 173); an unknown `reminderMarker` becomes null; `mcc` is written
  only when set (ZenMoney's responses never showed it null). A transfer between own accounts loses
  its payee (probe 217); its merchant and tags are kept.
- Tag suggestion on a new transaction: ZenMoney's model is not known; ours is the one of
  `/v8/suggest/` below. The diff replay supplies the recorded suggestions instead, so it tests the
  diff's use of a suggestion apart from any model.
- `user` writes: only `currency`, `monthStartDay`, `isForecastEnabled`, `planBalanceMode`,
  `planSettings`, `countryCode`, `country` are taken; writes to another user id are ignored. Which
  user properties are required is not recorded.
- Budgets (probes 232-264): an impossible calendar date such as `2027-02-30` is assumed to fail
  like the other bad dates (500). A mid-month date is kept as sent, as a budget of its own (probe
  234).
- Budget copying: support says the plan is copied to the next month 9 days before it starts,
  leaving out categories already edited there. Whether ZenMoney's server or its app does it is
  not known; no recording shows it, and ours does not.
- Cascades not recorded, ours: a deleted tag or merchant is also removed from reminders and
  markers (zerro saw it for merchants); a deleted account deletes its reminders (tombstone) and markers; a deleted marker gets
  a tombstone; an account's already soft-deleted income/expense transactions vanish without a
  tombstone (probe 218 lists none for them).
- A full sync (cursor 0) carries no tombstones. Rows are ordered by `changed` descending.
- Probe 231: ZenMoney stamped account tombstones 13 s after its own `serverTimestamp`; ours carry
  the request time. It is the one difference the replay test allows.
- JSON: property names are matched exactly; a number is written back with the digits it arrived
  with. A value of the wrong type is named in the error as JavaScript would print it, an object or
  an array as JSON; ZenMoney's wording for those two is not recorded.
- Server-side writes (`Sync.push`, used for a new user's starter data) are strict: a refused
  object fails the call instead of being skipped.
- Family accounting: `parent`, `role`, `private`, invitations, shared accounts. Not probed.
  Support: categories and budgets are shared and everyone has equal rights; the transactions of a
  `private` account are visible to its owner only; only the main user adds and removes others. Each
  user is a separate space; `role` and `private` are stored as sent and do nothing; `user.parent`
  is always null.

## Suggest (`src/suggest`)

- Transaction suggestion model and venue base. Ours is our own and differs on purpose: history of
  the user's own payees, then MCC, then keywords, mapped to the user's tags by title; `merchant`
  and `merchantVenue` are always null (no venue base); a payee with no evidence (probe 005
  `qqzzxx-no-such-place`) gets null where ZenMoney said cafes; Magnum is groceries, not home.
- History: one transaction is enough for us to answer its tag for the same payee. Support promises
  the same, yet ZenMoney kept
  answering cafes for a payee the account had just filed under another tag (probes 042, then
  044-046 and 169-171), so the suggest recordings are replayed on an account without
  transactions.
- Inputs not recorded, our choices: comments are not read (probe 006 shows none for a comment
  alone, and a diff's suggestion has no comment); only `{}` comes back unchanged, any other object
  gets the added keys; a non-object array element or a scalar body is echoed; a given `merchant`,
  `merchantVenue` or `tag` keeps its place but gets our value; an empty `payee` is replaced like a
  missing one; tags archived or hidden for expenses are never suggested; a string `mcc` is read.
- An array holds at most 1000 elements; a longer one answers 400 `{"error":"invalid_request"}`.
  ZenMoney's limit is not recorded.
- The preflight (OPTIONS) is answered like diff's. Every other method is answered like a POST, as
  the recorded GET is (probe 012).

## Requests (`src/http/zenmoney.ts`, `src/auth`)

- The bearer token is a better-auth session token or an access token of the OAuth below; the 401
  answers are the recorded ones. The realm is the server's public URL.
- Rate-limit quota and window. Ours: a per-user token bucket in memory, 120 burst, one request per
  500 ms (`--rate-burst`, `--rate-every`), answering the recorded 429. A request is counted once
  its token is accepted, even when its body is then refused.
- Body limits: 64 MiB for an authenticated diff, 1 MiB otherwise; over the limit answers 413
  `{"error":"invalid_request"}`. Neither is ZenMoney's.
- `/v8/diff` without the trailing slash, and any path no route owns, answers the recorded nginx
  404 page.

## OAuth (`src/oauth`)

The recordings show four refusals (probes 219-222) and the two discovery documents (226, 228),
which are answered as recorded; `resource_name` is "AqMoney MCP". Nobody recorded a login, so
everything past that is better-auth's OAuth provider behind ZenMoney's paths, and our choices:

- Lifetimes: access token 24 h, refresh token 90 days from each rotation, code 10 min. Tokens are
  opaque and stored hashed; a client secret is stored encrypted under `AQMONEY_AUTH_SECRET`.
- Refresh tokens rotate. Using a rotated one again ends the refresh tokens and access tokens
  that came of it; using a code again revokes what it was exchanged for.
- Authorize: an unknown client or redirect URI answers 400 `invalid_request` and sends the
  browser nowhere (probe 219 also lacked PKCE, so which check fired there is not known). Later
  errors go to the redirect URI, in the query, with `state` and `iss` and without
  `error_description`. PKCE with S256 is required. A loopback redirect URI matches on any port
  (RFC 8252). The only `resource` taken is `<public URL>/mcp`.
- Token: a repeated parameter or a missing `grant_type` answers `invalid_request` before the
  client is authenticated. A client may send its secret in a Basic header or in the form, not
  both. A wrong secret in a Basic header answers 401 `invalid_client` with `WWW-Authenticate`, in
  the form 400 (probe 222). The answer has the wiki's four keys: `scope` is not echoed, and
  `token_type` is `bearer` in lower case.
- Scope: `all`, as the discovery document says, and the same when none is asked for.
- Methods other than the recorded ones on these paths answer the nginx 404.
- The login, sign-up and consent pages are ours, in English and Russian. A signed-in browser is
  not asked for its password again, and a client that was allowed once is not asked about again.
  The web app (a metadata document on one of `AQMONEY_WEB_ORIGINS`) is never asked about, and its
  browser keeps no session here. A wrong password is counted per account: 5 in 15 minutes, in
  memory, then 429. Sign-ins, sign-ups and OAuth requests are also counted by address.
- `/oauth2/revoke/` is ours: a public client ends its token there (RFC 7009).
- Client ID metadata documents (advertised in probe 228; how ZenMoney fetches and checks them is
  not recorded): https only, public addresses only, no redirects, 5 s, 5 KiB, kept for 5 minutes;
  an absent `token_endpoint_auth_method` is read as `none`, and only public clients are taken.
- Dynamic client registration is not offered, as ZenMoney's discovery document offers none.
  Clients are registered with `aqmoney-server client create`.

## MCP (`src/mcp`, details in [mcp-implementation.md](mcp-implementation.md))

Only the 401 (probes 229, 230) and the published tool list are known: no tool was called on
ZenMoney's server. Everything a tool does and returns is ours.

- Why ZenMoney's `/mcp` refused its diff token (audience, client or token kind). Ours takes any
  token `/v8/diff/` takes.
- Sessions, SSE and the JSON-RPC error codes. Ours keeps sessions in memory and answers what
  Effect's MCP server answers, so `initialize` and `tools/list` carry the same tools and schemas
  as ZenMoney's but are not the same bytes.
- The words of a refusal. Ours are made up, and a bad argument is described by our schema.
- Output shapes: the field names of accounts, transactions, schedules, report rows and goal
  progress; the cursor; the report's rows and transfer groups.
- "Today": the user's time zone is not stored; ours is UTC.
- Whether a transaction made through MCP is reviewed, and the defaults of accounts and
  categories made there.
- How debt accounts are derived (the counterparty's key, the currency, a debt with a payee
  only), and which category is `balanceAdjustmentCategoryId` (ours is null).
- The financial month of `YYYY-MM` when `monthStartDay` is above 1 (ours starts in that month);
  what counts as a refund for `factWithRefund`; how `planned` counts overdue payments.
- Schedules: how markers are extended (ours extends only the schedules made through MCP), what
  detaching a payment does to its slot, whether a stopped schedule keeps its reminder.
- Goals: whether a completed goal still holds funds, who is in `non_debt`, a positive DEBT
  target.
- Merchant search ranking and public brands (we have none), help articles (none), and what a
  receipt holds (ours answers the saved QR text only).
- `planSettings` values, and `planBalanceMode` values other than `balance` and
  `excludeOpeningBalance`. Neither is applied.

## Users (`src/users`)

- A person signs up through better-auth; their ZenMoney user (ids from 1000001) is created on the
  first authenticated request. `login` is null, `paidTill` is 0 and has no effect.
- New user data: ours is our own Russian set of categories, plus the debt account "Долги" every
  recording shows. ZenMoney's set has no subcategories and is, by support's "roughly": Дети, Забота
  о себе, Зарплата, Здоровье и фитнес, Кафе и рестораны, Корректировка, Машина, Образование, Отдых
  и развлечения, Платежи, комиссии, Подарки, Покупки: одежда, техника, Продукты, Проезд.
- The main currency is chosen at sign-up (ISO 4217, `USD` when absent). A currency without an
  instrument (no rate was ever stored for it) is refused at sign-up
  (`CURRENCY_UNAVAILABLE`), and a user who has one anyway gets a 500 from the diff instead of
  accounts that point at nothing.

## Dictionaries (`src/dictionary`)

- Seeded ids are ISO numeric codes (ISO 4217 for instruments, ISO 3166-1 for countries), not
  ZenMoney's own ids.
- An instrument row exists only once a positive rate is stored (RUB: always, rate 1), because
  clients reject a non-positive rate. A server that never fetched rates has the ruble alone.
  Existing rows keep their id, title and symbol; only `rate` follows the history, and `changed`
  moves only then.
- Companies are not seeded.
- Seeded country currencies are today's main currency (e.g. Bulgaria EUR); `country.domain` is the
  lower-case alpha-2 code, `uk` for GB.

## Exchange rates (`src/rates`)

- ZenMoney takes its rates from openexchangerates.org once a day, around midnight (support; the
  time zone is not known). Ours: the Bank of Russia's daily XML, with the
  currencies it leaves out taken from the fawazahmed0 currency API (`@latest`), which supplies
  every currency when the Bank of Russia does not answer. `serve` fetches at start and every
  `--rates-every` (6 hours; `0` never).
- Assumed without a check against the feed's declaration: the English XML is ASCII (the declared
  windows-1251 is read as is), `Value` has a comma decimal and is per `Nominal` units, and
  neither holds XML entities.
- A rate is stored under the UTC day it was fetched on, not the feed's own effective date; a
  later fetch the same day replaces it.
- Precious metals and other codes outside our ISO 4217 list get no instrument.

## Import from ZenMoney (`src/zenmoney/Importer.ts`, ours, not a ZenMoney endpoint)

`POST /v1/import/zenmoney` `{token}` copies the ZenMoney account behind `token` with one full
diff. The token is used for that one request and is not stored or logged. Every rule is ours.

- Only into a new account (starter categories and debt account only, never imported before;
  otherwise 409 `account_not_empty`). The starter debt account gives way when ZenMoney's data has
  one, the starter categories when it has any.
- Every object goes through the sync engine in one transaction, without the rules for new objects
  (no suggested category, `enableCorrection` and `originalPayee` as they were): an
  object the engine refuses refuses the whole import (422 `invalid_zenmoney_data`, with the
  engine's message).
- Every imported object's `changed` becomes the import time, so the original change times are
  lost.
- Soft-deleted transactions and reminders are skipped; tombstones are not part of a full sync
  anyway.
- ZenMoney's instrument ids are mapped to ours by currency code. A currency an object uses that
  has no instrument here (a cryptocurrency, or a currency no rate was stored for yet) refuses the
  whole import, and the answer lists the codes (422 `unknown_instrument`).
- The user's `currency`, `monthStartDay` and the other settings a diff accepts are copied. The
  user's `country` is not (ZenMoney's country ids are not ours); `countryCode` is.
- Companies (banks) keep ZenMoney's ids, and none is seeded here, so an account's `company` points
  at nothing.
- Not imported: bank connections, receipts, anything outside the diff.
- More than one debt account in ZenMoney's data (seen in a real account): the import keeps them
  all (`Sync.push` with `mirror`); only creating a second one through a diff is refused (probe
  200), as before.
- An answer without `serverTimestamp` or a user is taken as no answer (502
  `zenmoney_unexpected_response`); one over 64 MiB is refused (413 `zenmoney_account_too_large`).

## Two-way sync with ZenMoney (`src/zenmoney/Synchronizer.ts`, ours)

`POST /v1/sync/zenmoney` `{token, dryRun?}` answers `{dryRun, pulled, pushed, skipped}`: counts
per entity and `deletion`. The token is used for the requests of that run only.

- Not recorded against a live account: ZenMoney's real answers to our pushes (rewrites, rebalanced
  accounts, which objects it refuses) are only simulated in the tests. The first run should be a
  `dryRun`.
- Only an account that was imported is synced (409 `not_linked` otherwise, before ZenMoney is
  asked): the import records ZenMoney's cursor and user id.
- Changes here are found by hashing our copy of each object at every run (`zenmoney_synced`), not
  by time, leaving out `changed`, `balance` and `user`, which each side computes for itself.
  ZenMoney's side is read by its `serverTimestamp` cursor, which is inclusive, so our own pushes
  come back once and are written again unchanged.
- Both sides' clocks are taken as equal when the newer `changed` is chosen; a deletion beats an
  edit. Every object that comes from ZenMoney gets the run's time as `changed` here.
- Budgets are not synced. An object with a currency that has no counterpart on the other side (by
  code), or one whose account neither side has, is skipped and counted.
- Our side is read, settled and written in one transaction, so no client's push comes in between.
  What ZenMoney accepted is recorded request by request (300 objects each, deletions last); after
  a refusal half-way (422 `zenmoney_rejected` with ZenMoney's `message`) the next run sends the
  rest.

## Receipts (`src/receipts`)

`POST /parse_qr_code/` `{code}` answers a receipt by the text of its QR code. Recorded: a body
without a code (probe 223) and a code that is no receipt's (probe 224). Everything else is ours.

- The receipts come from ZenPlugins' receipt fetchers, as in ZenMoney's apps; whether ZenMoney's
  server uses them too is not known. Without a ZenPlugins checkout a code of a Russian or Kazakh
  receipt answers "not found", and nothing pretends to return items.
- The answer for a receipt that is found has the keys, in the order, of two answers ZenMoney gave
  in December 2026 to receipts of consumer.wofd.kz. Those answers hold a real purchase and are not
  kept as recordings. `inn` is filled from an identifier of scheme INN only: ZenMoney answered
  null for a Kazakh seller's BIN. `cardSum` adds cashless payments to card ones.
- A receipt that the operator does not have, or not yet, is 404
  `{"error":{"message":"Receipt not found","code":"notFound"}}`: the shape of probe 223, a guess.
- A fetcher that fails, or takes more than 60 seconds, answers as probe 224 does (500
  `{"error":"invalid_request"}`).
- ZenMoney answers this route without CORS. A request that names an `Origin` gets
  `Access-Control-Allow-Origin: *` here, and its preflight an answer, so a browser can call it.
- A code that starts with `http://` and that no fetcher takes is asked again as `https://`.
- The list of Kazakh operators that are recognised without a checkout (`src/receipts/qr.ts`) is
  from public receipt links, not verified.

## Bank sync (`src/banks`, ours, not a ZenMoney endpoint)

ZenMoney runs ZenPlugins inside its apps and merges what a plugin returns there; none of that is
public or recorded. `/v1/banks/*` and every rule below are ours.

- An account of a statement is an account here that is not the debt account, has the same
  currency and shares a `syncID` (the last four characters of a card or account number).
  ZenPlugins widens that mask when two numbers of one result end alike; this does not, so two
  such cards in one currency become one account. No match makes a new account, in the balance,
  with `balanceCorrectionType: "request"`, which the diff turns into `enableCorrection: true`.
- A plugin's `investment` account becomes `checking`. A loan or a deposit without its start date
  and term fails the whole import.
- One movement on an account of the statement is an income or an expense, two are a transfer. A
  counterparty that a plugin describes by data and not by an account is dropped: only our side
  is kept. A transaction without a movement of ours, without an amount, or of zero is skipped
  and counted.
- The amount is `|sum + fee|`. An `invoice` becomes `opIncome`/`opOutcome` when its currency has
  an instrument. The merchant's title is both `payee` and `originalPayee`; the bank's id of a
  movement is `incomeBankID`/`outcomeBankID`. The date is the calendar day in the server's time
  zone (`TZ`). A new transaction is not `viewed`, and its category is suggested as for any push.
- A transaction repeats one that has the same bank id on the same account, deleted ones included:
  what the user deleted does not come back. Without bank ids, it repeats a live one with the same
  date, accounts and amounts, each matched once. A hold that settled takes the bank's date,
  amounts and bank ids and keeps what the user set; anything else that repeats is left alone.
- An account with `enableCorrection` is made to hold the bank's balance by moving its
  `startBalance`. ZenMoney may add a correction transaction instead. Loans and deposits are not
  corrected.
- A sync asks the bank for the time since the `startDate` setting, later since the midnight 14
  days before the last successful sync, as ZenPlugins' own adapter does. Without a readable
  `startDate` it is a year.
- An account's `company` is the plugin's, when the dictionary has that company. The seeded
  dictionary has none, so it is null unless ZenMoney's companies were imported.
- Syncs are started by hand. There is no schedule: the plugins ask for SMS codes, and ZenMoney's
  apps sync when they are opened.
