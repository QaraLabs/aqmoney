# What the engine does where ZenMoney is not known

The engine follows ZenMoney's rules. They come from recordings of its answers, made on a throwaway
account (`testdata/probes/`, which `src/sync/replay.test.ts` and `src/suggest/replay.test.ts`
replay), and from its wiki. Each item below is something neither settles, and says what the engine
does instead; the code marks the same places. [sources.md](sources.md) lists ZenMoney's public
repositories, their licences and how they are used.

A live call to ZenMoney is made only to answer what the recordings cannot, and only on a test
account: `ZENMONEY_TEST_TOKEN` in the file that `ZENMONEY_ENV_FILE` names. Never print, log, copy or
commit the token, and send it nowhere but `api.zenmoney.ru`. Use `tools/probe/zm.py`, one process at
a time, and keep its pacing: ZenMoney limits how often it is asked. Back the account up first, prefix
what you create with `aqprobe`, delete it afterwards and compare with the backup. Never send another
user's id, never write system entities (instrument, company, country), and do no load or security
testing. Run `tools/probe/sanitize.py` on the logs before one becomes a recording.

Two outside sources are quoted below. "zerro" is
[its notes on the diff](https://github.com/ardov/zerro/blob/fec508d617fb62757a18acfb97645d7f61efb195/src/zerro-core/internal/domain/zenmoney/sync-api.md),
observed on the same endpoint by another client's author: strong evidence, but not our recording,
and a recording wins where the two disagree. "Support" is what ZenMoney's support answers users
(July-September 2026).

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
- Dates: `YYYY-MM-DD`, an ISO date-time (date part) and `M.D.YYYY` (month first, as probe 191
  shows for `05.12.2026`) are accepted; anything else is rejected (probe 277).
- `enableCorrection`: whenever `balanceCorrectionType: "request"` is sent (creation or update),
  `enableCorrection` comes back `true` (probes 038, 087, 177, 331); without it, `enableCorrection`
  keeps what was sent.
- A stale or deleted object is dropped before its relations are checked (probe 333), so an offline
  edit of a transaction whose account another device deleted does not fail the whole push.
- Amounts that are not zero but round to zero: on creation ZenMoney drops the row without a
  tombstone (probe 301); on update of an existing transaction ZenMoney removes the row with a
  tombstone (probe 331).
- Balance rules: `startBalance` (not for `loan`/`deposit`, probe 306) + incomes - outcomes of live
  transactions; a `debt` account converts movements in other currencies at the shared instruments'
  rates and rounds to two decimals (probes 291, 298, 299). Balance correction transactions are not
  probed.
- Transactions: the suggested tag is applied on creation only (probe 331); `created` and
  `originalPayee` are kept from creation on updates (probe 331); `opIncome/opOutcome` null becomes
  0 on update only (probes 173, 331); an unknown `reminderMarker` becomes null (probe 302); `mcc`
  is written only when set (ZenMoney's responses never showed it null). A transfer between own
  accounts loses its payee (probe 217); its merchant and tags are kept.
- Tag suggestion on a new transaction: ZenMoney's model is not known; ours is described under
  Suggest below. The diff replay supplies the recorded suggestions instead, so it tests the
  diff's use of a suggestion apart from any model.
- `user` writes: only `currency`, `monthStartDay`, `isForecastEnabled`, `planBalanceMode`,
  `planSettings`, `countryCode`, `country` are taken; writes to another user id are ignored.
  Probes 284, 297, 325 and 329 establish the exact required properties: `id`, `changed`, `currency`,
  `parent`. Changing `user.currency` moves the debt account to that currency and converts existing
  budgets at the current rates rounded to whole units (probes 298, 299).
- Budgets (probes 232-264, 282): `YYYY-MM-DD` with an impossible calendar date such as `2027-02-30`
  is a 400 `Wrong value` (probe 282), while non-`YYYY-MM-DD` strings are 500 (probes 250, 252). A
  mid-month date is kept as sent, as a budget of its own (probe 234).
- Budget copying: support says the plan is copied to the next month 9 days before it starts,
  leaving out categories already edited there. Whether ZenMoney's server or its app does it is
  not known; no recording shows it, and ours does not.
- A full sync (cursor 0) carries no tombstones. Rows are ordered by `changed` descending.
- Probes 231, 313, 314, 326, 329: ZenMoney stamped account cascade tombstones 10-13 s after its own
  `serverTimestamp`; ours carry the request time. It is the one difference the replay test allows.
- JSON: property names are matched exactly; a number is written back with the digits it arrived
  with.
- Server-side writes (`Sync.push`, used for a new user's starter data) are strict: a refused
  object fails the call instead of being skipped.
- Family accounting: `parent`, `role`, `private`, invitations, shared accounts. Not probed.
  Support: categories and budgets are shared and everyone has equal rights; the transactions of a
  personal account are visible to its holder only; only the main user adds and removes others.
  Ours ([`docs/internals/shared-access.md`](../../../docs/internals/shared-access.md)): members
  share the main user's space, `user.parent` is the main user's id, an account is personal when
  `role` names a user of the space, and `private` is stored as sent. What another user receives
  of a personal account (a stub, and transfers blanked) and the `deletion` entries for what stops
  being visible are our choices. `user` writes go to the caller's own user only; a member's
  `currency` follows the main user's.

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
- Inputs: comments are not read (probe 006 shows none for a comment alone, and a diff's suggestion
  has no comment); a sent `merchant` or `tag` is preserved (probe 337); tags archived or hidden for
  expenses are never suggested.

## A new account (`src/account/starter.ts`)

- `login` is null, `paidTill` is 0 and has no effect.
- What it starts with: ours is our own Russian set of categories, plus the debt account "Долги" every
  recording shows. ZenMoney's set has no subcategories and is, by support's "roughly": Дети, Забота
  о себе, Зарплата, Здоровье и фитнес, Кафе и рестораны, Корректировка, Машина, Образование, Отдых
  и развлечения, Платежи, комиссии, Подарки, Покупки: одежда, техника, Продукты, Проезд.

## Import from ZenMoney (`src/zenmoney/Importer.ts`)

Copies the ZenMoney account behind a token with one full diff. The token is used for that one
request. Every rule is ours.

- Only into a new account (starter categories and debt account only, never imported before;
  otherwise `account_not_empty`). The starter debt account gives way when ZenMoney's data has
  one, the starter categories when it has any.
- Every object goes through the sync engine in one transaction, without the rules for new objects
  (no suggested category, `enableCorrection` and `originalPayee` as they were): an
  object the engine refuses refuses the whole import (`invalid_zenmoney_data`, with the
  engine's message).
- Every imported object's `changed` becomes the import time, so the original change times are
  lost.
- Soft-deleted transactions and reminders are skipped; tombstones are not part of a full sync
  anyway.
- ZenMoney's instrument ids are mapped to ours by currency code. A currency an object uses that
  has no instrument here (a cryptocurrency, or a currency no rate was stored for yet) refuses the
  whole import, and the refusal lists the codes
  (`unknown_instrument`).
- The user's `currency`, `monthStartDay` and the other settings a diff accepts are copied. The
  user's `country` is not (ZenMoney's country ids are not ours); `countryCode` is.
- Companies (banks) keep ZenMoney's ids, and none is seeded here, so an account's `company` points
  at nothing.
- Not imported: bank connections, receipts, anything outside the diff.
- More than one debt account in ZenMoney's data (seen in a real account): the import keeps them
  all (`Sync.push` with `mirror`); only creating a second one through a diff is refused (probe
  200), as before.
- An answer without `serverTimestamp` or a user is taken as no answer (`zenmoney_unavailable`);
  one over 64 MiB is refused (`zenmoney_account_too_large`).

## Two-way sync with ZenMoney (`src/zenmoney/Synchronizer.ts`)

A run says what it pulled, pushed and skipped, by entity; a dry one says what a real one would do.
Every rule is ours.

- Verified against the live test account: full import, `dryRun` (0 pulled/pushed/skipped), pushing
  a created tag, pulling it back once on the next run, and pushing its deletion all succeeded
  without errors. Not yet tested on a large multi-currency personal account; the first run on a
  real account should still be a `dryRun`.
- Only an account that was imported is synced (`not_linked` otherwise, before ZenMoney is
  asked): the import records ZenMoney's cursor and user id.
- Changes here are found by hashing our copy of each object at every run (`zenmoney_synced`), not
  by time, leaving out `changed`, `balance` and `user`, which each side computes for itself.
  ZenMoney's side is read by its `serverTimestamp` cursor, which is inclusive, so our own pushes
  come back once and are written again unchanged.
- Both sides' clocks are taken as equal when the newer `changed` is chosen; a deletion beats an
  edit. Every object that comes from ZenMoney gets the run's time as `changed` here.
- A transaction deleted here is sent as a deletion whether or not an earlier run saw it: one
  deleted before the next run reached ZenMoney through the app's mirror and would otherwise stay
  there. ZenMoney accepts a deletion of an id it does not have (probe 208). Once sent, it is kept
  in step as deleted, so it is not sent again.
- Budgets are not synced. An object with a currency that has no counterpart on the other side (by
  code), or one whose account neither side has, is skipped and counted.
- Our side is read, settled and written in one transaction, so no client's push comes in between.
  What ZenMoney accepted is recorded request by request (300 objects each, deletions last); after
  a refusal half-way (`zenmoney_rejected` with ZenMoney's `message`) the next run sends the
  rest.
