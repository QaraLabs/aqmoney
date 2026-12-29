// A card that holds several currencies. ZenMoney keeps one currency per account and has no field for a group of them,
// so such a card is several accounts, one per currency, and their names say they belong together: "Super Card" and
// "Super Card - USD". The app shows them as one account. A name is the one thing every server stores and every client
// shows, so the link follows the reader to their other devices, with ZenMoney as with an AqMoney server, and reads
// well in ZenMoney's own apps. An account renamed there so that it no longer fits stands on its own again.
import { accountGroup } from "./accounts.ts";
import type { Account } from "./accounts.ts";

const SEPARATOR = " - ";

export interface JoinedAccount {
  /** The account in the main currency, whose name, icon and settings are the whole's. */
  readonly main: Account;
  /** One per currency: the main one, then the others by title. */
  readonly accounts: ReadonlyArray<Account>;
}

/** Every joined account by the id of each account in it; an account on its own is not here. */
export type JoinedAccounts = ReadonlyMap<string, JoinedAccount>;

/** The name that makes an account the `code` side of the account called `title`. */
export const joinedTitle = (title: string, code: string): string => `${title}${SEPARATOR}${code}`;

/** Cash, cards, bank and e-money accounts: a deposit and a loan have terms of their own, and debts are people's. */
const joinable = (a: Account): boolean => !["deposit", "loan", "debt"].includes(a.type);

/** Two accounts one can stand for: listed together, in different currencies. */
const fits = (main: Account, a: Account): boolean =>
  a.id !== main.id &&
  a.instrument !== main.instrument &&
  joinable(main) &&
  joinable(a) &&
  accountGroup(a) === accountGroup(main) &&
  a.archive === main.archive;

/** Reads the joined accounts out of the names. */
export function joinAccounts(accounts: Iterable<Account>): JoinedAccounts {
  const all = [...accounts].sort((a, b) => a.title.localeCompare(b.title));
  const others = new Map<Account, Array<Account>>();
  for (const a of all) {
    // Keep cards linked when their currency names were saved with the original separator.
    const title = /^(.+) [-·] [A-Z]{3,5}$/.exec(a.title)?.[1];
    // an account another member keeps to themselves is never part of one that everybody sees
    const main =
      title === undefined
        ? undefined
        : all.find((m) => m.title === title && m.role === a.role && fits(m, a));
    if (!main) {
      continue;
    }
    const sides = others.get(main) ?? [];
    // a second account in the same currency stays on its own
    if (!sides.some((side) => side.instrument === a.instrument)) {
      others.set(main, [...sides, a]);
    }
  }
  const joined = new Map<string, JoinedAccount>();
  for (const [main, sides] of others) {
    const whole = { main, accounts: [main, ...sides] };
    for (const a of whole.accounts) {
      joined.set(a.id, whole);
    }
  }
  return joined;
}

/** The accounts `account` stands for: every currency of a joined one, else itself. */
export const sidesOf = (account: Account, joined: JoinedAccounts): ReadonlyArray<Account> =>
  joined.get(account.id)?.accounts ?? [account];

/** The account the reader sees for this one: a joined one's main account, else itself. */
export const shownAccount = (account: Account, joined: JoinedAccounts): Account =>
  joined.get(account.id)?.main ?? account;

/** What the reader calls the account behind an id; undefined for one that is gone. */
export function shownTitle(
  id: string | null,
  ledger: { readonly accountsById: ReadonlyMap<string, Account>; readonly joined: JoinedAccounts },
): string | undefined {
  const account = ledger.accountsById.get(id ?? "");
  return account && shownAccount(account, ledger.joined).title;
}

/** The accounts as the reader sees them, a joined one once. */
export const shownAccounts = (
  accounts: ReadonlyArray<Account>,
  joined: JoinedAccounts,
): ReadonlyArray<Account> => accounts.filter((a) => shownAccount(a, joined) === a);

/** The accounts that can be joined to `main`: those already with it, and ones on their own in another currency. */
export const joinCandidates = (
  main: Account,
  accounts: Iterable<Account>,
  joined: JoinedAccounts,
): Array<Account> =>
  [...accounts].filter((a) => {
    const whole = joined.get(a.id);
    return fits(main, a) && (whole === undefined || whole.main.id === main.id);
  });

/**
 * The rows an edit of an account changes: `edited` itself, and every account joined to it. `picked` are the accounts
 * to be joined from now on. They take its name and its settings, as it is one account to the reader; one taken out
 * keeps its currency in its name without the separator ("Super Card USD"), so it stands on its own.
 */
export function joinedRows(
  edited: Account,
  before: ReadonlyArray<Account>,
  picked: ReadonlyArray<Account>,
  codeOf: (account: Account) => string,
): Array<Account> {
  const rows = [
    ...picked.map((a) => ({
      ...a,
      title: joinedTitle(edited.title, codeOf(a)),
      inBalance: edited.inBalance,
      // null and false are both "not savings"
      savings: (a.savings === true) === (edited.savings === true) ? a.savings : edited.savings,
      archive: edited.archive,
      role: edited.role,
    })),
    ...before.flatMap((a) =>
      a.id !== edited.id && !picked.some((p) => p.id === a.id)
        ? [{ ...a, title: `${edited.title} ${codeOf(a)}` }]
        : [],
    ),
  ];
  return [edited, ...rows];
}
