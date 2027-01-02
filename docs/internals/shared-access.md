# Shared access

Several people keep one AqMoney account together, as ZenMoney's family users do (#143). This note
is the rule set the engine (`packages/engine`) enforces and the apps follow. Because AqMoney
accounts are end-to-end encrypted (`docs/internals/encryption.md`), everyone who shares an account
holds its vault key: personal accounts are hidden by the engine, not by a separate key, so someone
sharing the account who inspects the raw data can read all of it.

## What ZenMoney does

Checked on 2026-12-12 against the sources below. Nothing here was probed on a live account.

Confirmed by ZenMoney's own help and support answers:

- Only the main user adds or removes other users; each user signs in with their own login and
  password ([knowledge base][kb], [help centre][faq]).
- Accounts are general by default. "Personal account" is a checkbox in an account's settings; the
  operations of a personal account are visible to its holder only ([kb], [faq]).
- Income, expenses and debts go on one's own personal accounts or on general ones; a transfer may
  go to any account, another user's personal one included ([kb], [faq]).
- Users have equal rights to everything else. Categories, the balance and the budget (plans) are
  shared; others see a plan's limit but not a scheduled operation on a personal account (support
  answers returned by ZenMoney's MCP `search_help`, July–September 2026).
- In the wire format `user.parent` is the main user's id, and `null` for the main user, who may
  delete the others ([API wiki][wiki]).
- ZenMoney's MCP: "accounts assigned to another participant cannot be edited", and new accounts
  "are not assigned to a specific participant".

Not confirmed, and chosen by us:

- **Which field marks a personal account.** The wiki types `account.role` as `Int? -> User.id`
  and describes nothing else; every recording has `role: null` and `private: false`. We read
  `role` as the holder: an account is personal when `role` names a current user of the account,
  and general otherwise. `private` is stored as sent and means nothing.
- What others receive for an account or transaction they may not see. ZenMoney's reports total
  other users' personal accounts, so it sends something; what exactly is not recorded.
- Whether the main user sees members' personal accounts. The help says "its holder only", so
  ours does not.
- What happens to a removed user's personal accounts. The help does not say.

## The model

- Each **member** has a login on the vault (created by an invitation key from the owner, which
  their app immediately replaces with their own account key) and a ZenMoney `user` document whose
  `parent` is the main user's id. Every engine call carries the viewer's member id (`user`) and the
  main user's id (`space`). The main user is the one whose `user` equals `space`.
- A member's `user` document lives in the vault, so every client of the account lists every
  user, and a transaction's `user` names who entered it. A removed member's document stays for
  that reason; removing them starts a new vault epoch with a fresh vault key sealed only for the
  remaining members and deletes the removed member's login on the server.
- For a viewer V, the **hidden** accounts are those personal to another user. Everything below is
  in terms of that set; in a space with one user it is empty, and nothing changes.

## Reading (diff, export, local MCP)

- A hidden account is sent as a stub: id, title, type, currency, holder and archive flag, with
  zero balances, no credit limit, bank link or deposit terms, and `inBalance: false`. A transfer
  needs its other side to exist, and the stub is the account's name and nothing more.
- A transaction with both sides hidden is not sent. One with a single hidden side (a transfer, or
  a debt) is sent with its amounts and accounts only: payee, original payee, comment, category,
  merchant, receipt, location and bank ids are blanked.
- A reminder or marker with a hidden side is not sent.
- An object that becomes hidden after a client read it is sent as a `deletion` entry, so it
  disappears from that client. When an account's `role` changes, its transactions, reminders and
  markers are re-stamped, so every client reads them again under the new rule.
- Export is the viewer's own view. MCP tools read through the same rules.

## Writing

- A hidden account is never changed or deleted by V.
- `role` takes `null` or the id of a current user of the space; any other value keeps the stored
  one. Anyone may move an account they can see between general and personal.
- A transaction, reminder or marker that touches a hidden account, stored or as sent, is ignored,
  with one exception: creating a transfer from an account V sees into a hidden one. Once made,
  such a transfer is read-only for V, as it is shown blanked.
- A diff ignores what it may not apply, as ZenMoney ignores writes to another user. A server-side
  write (MCP) fails instead, so a tool reports it.
- V writes only their own `user` document. A member's `currency` follows the main user's, because
  budgets are shared and kept in the main user's currency.
- Categories, payees and budgets are shared with equal rights; members edit each other's
  transactions on general accounts.
- An object's `user` is whoever created it, and an update keeps it.

## The web app

- Members live in Settings. On AqMoney, only the main user can manage them. In a direct ZenMoney
  session, the list comes from the users returned by the replica. Membership changes take place
  in ZenMoney.
- The account dialog has a General / Personal switch once the account has a second user. Another
  user's personal account shows in the panel by name, marked, and opens nothing.
- The editor never offers another user's personal account to spend from or send from; as the
  receiving side of a transfer it is offered. A transaction's row names who entered it.
- Reports and the other screens cover what the server sends. ZenMoney's "All" adds other members'
  personal accounts to the totals, which this server never sends, so there is no "All" to choose
  and no separate "Mine": Analytics' account filter is the way to narrow to one's own accounts, as
  ZenMoney's support advises. Choosing "Mine" and "All" per screen is left out of the first version.

## Main user only

Inviting, re-inviting and removing members, restoring a backup, importing from
and syncing with ZenMoney, and deleting the whole account. Removing a member asks what becomes of
their personal accounts: made general, given to the main user, or made general and archived.

## Compatibility

- A one-user space behaves exactly as before; the replay tests of ZenMoney's recordings run
  unchanged.
- A `role` copied from a ZenMoney account names a ZenMoney user who does not exist here, so the
  account is general.
- Payee suggestions and MCP's financial context items stay per space, across members.

[kb]: https://support.zenmoney.ru/ru/knowledge-bases/2/articles/9-semejnyij-uchyot-dobavlenie-polzovatelej-nastrojka-vidimosti-schetov-i-dr
[faq]: https://zenmoney.helpshift.com/hc/en/3-zenmoney/faq/9-what-is-the-family-users
[wiki]: https://github.com/zenmoney/ZenPlugins/wiki/ZenMoney-API
