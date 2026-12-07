# Not established

What ZenMoney does here is not known from the recordings (`testdata/probes/`) or its wiki. Each
item says what this server does instead; the code marks the same places.

## Diff (`src/sync`)

- Tie rule when `incoming.changed + offset` equals the stored value exactly. We apply the write
  (`>=`).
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
- A pushed object whose id has a tombstone is ignored (as a soft-deleted transaction is).
- `enableCorrection`: the creations that sent `balanceCorrectionType: "request"` came back `true`,
  the one without it kept `false` (probes 038, 087, 177). We set `true` only on creation; an
  update keeps what it sends.
- A stale or deleted object is dropped before its relations are checked, so an offline edit of a
  transaction whose account another device deleted does not fail the whole push.
- Tag tree: a tag moved under another takes its children along (no third level), and a parent
  whose own parent is the tag itself is dropped (no cycle). Not recorded.
- Balance rules for loan, deposit and debt accounts; balance correction transactions. We use one
  rule: `startBalance` (not for loan/deposit) + incomes - outcomes of live transactions, which
  matches every recording, the debt account included.
- Transactions: the suggested tag is applied on creation only (an update could otherwise never
  clear a category); `originalPayee` is kept from creation on updates; `opIncome/opOutcome` null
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
  like the other bad dates (500). A budget's date is brought to its month's first day on creation
  and on update alike. Month-to-month copying and lock arithmetic are not done by the server at
  all (none seen).
- Cascades not recorded, ours: a deleted tag or merchant is also removed from reminders and
  markers; a deleted account deletes its reminders (tombstone) and markers; a deleted marker gets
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
- Family accounting: `parent`, `role`, `private`, invitations, shared accounts. Not probed. Each
  user is a separate space; `role` and `private` are stored as sent and do nothing; `user.parent`
  is always null.

## Suggest (`src/suggest`)

- Transaction suggestion model and venue base. Ours is our own and differs on purpose: history of
  the user's own payees, then MCC, then keywords, mapped to the user's tags by title; `merchant`
  and `merchantVenue` are always null (no venue base); a payee with no evidence (probe 005
  `qqzzxx-no-such-place`) gets null where ZenMoney said cafes; Magnum is groceries, not home.
- History: one transaction is enough for us to answer its tag for the same payee. ZenMoney kept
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

- The bearer token is a better-auth session token, not a ZenMoney OAuth token; the 401 answers are
  the recorded ones. The realm is the server's public URL.
- Rate-limit quota and window. Ours: a per-user token bucket in memory, 120 burst, one request per
  500 ms (`--rate-burst`, `--rate-every`), answering the recorded 429. A request is counted once
  its token is accepted, even when its body is then refused.
- Body limits: 64 MiB for an authenticated diff, 1 MiB otherwise; over the limit answers 413
  `{"error":"invalid_request"}`. Neither is ZenMoney's.
- `/v8/diff` without the trailing slash, and any path no route owns, answers the recorded nginx
  404 page.

## Users (`src/users`)

- A person signs up through better-auth; their ZenMoney user (ids from 1000001) is created on the
  first authenticated request. `login` is null, `paidTill` is 0 and has no effect.
- New user data: ZenMoney's starter categories are not recorded; ours are our own Russian set,
  plus the debt account "Долги" every recording shows.
- The main currency is chosen at sign-up (ISO 4217, `USD` when absent). A currency without an
  instrument (no rate was ever stored for it) is refused: sign-up answers 503
  `CURRENCY_UNAVAILABLE`, and a user who has one anyway gets a 500 from the diff instead of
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

- ZenMoney's exchange-rate source and update time. Ours: the Bank of Russia's daily XML, with the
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
- Every object goes through the sync engine, as a client's push would, in one transaction: an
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
