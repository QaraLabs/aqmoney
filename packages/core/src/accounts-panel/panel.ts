import { money, negate, sumMoney, totalConverted, transactionLegs } from "#/lib/money.ts";
import type { ConvertedTotal, InstrumentId, Money, Rate } from "#/lib/money.ts";
import { groupAccounts } from "#/shared/api/zenmoney/accounts.ts";
import type { Account, AccountGroup } from "#/shared/api/zenmoney/accounts.ts";
import type { JoinedAccount } from "#/shared/api/zenmoney/joined-accounts.ts";
import type { Merchant } from "#/shared/api/zenmoney/merchants.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// The numbers of the accounts panel (DESIGN.md, Layout): "Balance" over the in-balance accounts, a converted
// total per group, and the debts per person. Every total is converted to the main currency and keeps the date of
// the oldest rate it used. A group total adds up every open account it lists, in the balance or not; the rows
// kept out of the balance carry a mark, so the difference between Balance and the totals is accounted for.

export interface PanelGroup {
  readonly group: AccountGroup;
  /** Open accounts, by title. */
  readonly accounts: ReadonlyArray<Account>;
  /** Archived accounts, by title, for the "More accounts" expander; empty in most groups. */
  readonly archived: ReadonlyArray<Account>;
  /** Over the open accounts. */
  readonly total: ConvertedTotal;
  /** Over the archived accounts; usually zero, as an account is archived once it is emptied. */
  readonly archivedTotal: ConvertedTotal;
}

/** An account's server-computed balance, in its own currency. */
export const balanceOf = (a: Account): Money => money(a.balance, a.instrument);

/** What a joined account holds in all its currencies, in the main one's, with the date of the oldest rate used. */
export const joinedBalance = (
  { main, accounts }: JoinedAccount,
  rates: ReadonlyMap<InstrumentId, Rate>,
): ConvertedTotal =>
  totalConverted(
    main.instrument,
    // an empty currency needs no rate
    accounts.map(balanceOf).filter((balance) => balance.units !== 0),
    rates,
  );

/**
 * An open account listed in a group, and counted in its total, but left out of "Balance": its row carries a mark. The debt account is not
 * listed (Debts shows people), and an archived account is marked Archived instead.
 */
export const outOfBalance = (a: Account): boolean =>
  !a.inBalance && !a.archive && a.type !== "debt";

/**
 * "Balance" and the groups in panel order, empty ones too. Pass every account, archived ones included: they
 * are listed in their group, but stay out of the group total and of "Balance", even when one still holds money and
 * is in balance (an archived account is a closed one; it is kept for its history, not counted).
 */
export function panelGroups(
  accounts: ReadonlyArray<Account>,
  currency: InstrumentId,
  rates: ReadonlyMap<InstrumentId, Rate>,
) {
  return {
    balance: totalConverted(
      currency,
      accounts.flatMap((a) => (a.inBalance && !a.archive ? balanceOf(a) : [])),
      rates,
    ),
    groups: groupAccounts(accounts).map(({ group, accounts: open, archived }) => ({
      group,
      accounts: open,
      archived,
      total: totalConverted(currency, open.map(balanceOf), rates),
      archivedTotal: totalConverted(currency, archived.map(balanceOf), rates),
    })),
  };
}

export interface Debt {
  /** Stable for the person: one of the merchant ids or normalised names they were merged by. */
  readonly key: string;
  /** As ZenMoney shows it: the payee's current merchant title, else the payee text; '' when the rows name nobody. */
  readonly name: string;
  readonly direction: "owed-to-me" | "i-owe";
  /** What is owed, positive, in the main currency. */
  readonly amount: Money;
  /** What is owed per currency the debt was recorded in, positive, nothing settled. */
  readonly native: ReadonlyArray<Money>;
  /** Unix seconds of the oldest rate used for `amount`, or null when nothing was converted. */
  readonly rateDate: number | null;
}

/**
 * The Transactions filters behind a person's number: every row lent, borrowed or paid back, over
 * all time and on every account. Rows that name nobody are all the debts' rows.
 */
export const debtFilters = (debt: Pick<Debt, "name">) => ({
  types: ["debt" as const],
  payees: debt.name ? [debt.name] : undefined,
});

export interface Debts {
  /** "Owe me": each person once, by name. */
  readonly owedToMePeople: ReadonlyArray<Debt>;
  /** "I owe": each person once, by name. */
  readonly iOwePeople: ReadonlyArray<Debt>;
  /** Totals of the two lists, in the main currency. */
  readonly owedToMe: Money;
  readonly iOwe: Money;
  readonly rateDate: number | null;
}

/** One person under every spelling: trimmed, inner spaces collapsed, case folded. */
const normalise = (name: string) => name.trim().replaceAll(/\s+/g, " ").toLocaleLowerCase();

/**
 * Debts per person from the transactions that move money between the debt account and another one:
 * - into the debt account (out of a card or cash) is money lent, or a debt of mine paid back: owed to me;
 * - out of the debt account is money borrowed, or a loan of mine repaid to me: I owe.
 * The debt-side leg is the amount, in the currency it was recorded in. A person's debt is summed per currency and
 * only then converted, explicitly and at the current rate, so a debt lent and repaid in dollars settles to exactly
 * zero. People whose debts are settled in every currency are left out.
 *
 * A person is the payee: rows linked to the same merchant, or naming the same person in the merchant title or the
 * payee text (compared normalised), are one person, so "Alex" typed once and picked from the payees once are not
 * listed twice. Deleted rows, rows with both legs on debt accounts and the debt account's `startBalance` (it belongs
 * to nobody) are not counted.
 */
export function debtsOf(
  transactions: Iterable<Transaction>,
  debtAccounts: ReadonlySet<string>,
  merchantsById: ReadonlyMap<string, Merchant>,
  currency: InstrumentId,
  rates: ReadonlyMap<InstrumentId, Rate>,
): Debts {
  // union-find over the names and merchant ids a row ties together
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    let root = id;
    for (
      let next = parent.get(root);
      next !== undefined && next !== root;
      next = parent.get(root)
    ) {
      root = next;
    }
    parent.set(id, root);
    return root;
  };
  const union = (a: string, b: string) => parent.set(find(a), find(b));

  const rows: Array<{
    ids: Array<string>;
    date: string;
    title: string | null;
    payee: string;
    leg: Money;
  }> = [];
  for (const t of transactions) {
    if (t.deleted) {
      continue;
    }
    const into = t.incomeAccount !== null && debtAccounts.has(t.incomeAccount);
    const outOf = t.outcomeAccount !== null && debtAccounts.has(t.outcomeAccount);
    if (into === outOf) {
      continue;
    }
    const legs = transactionLegs(t);
    const title = t.merchant === null ? null : (merchantsById.get(t.merchant)?.title ?? null);
    const payee = t.payee?.trim() ?? "";
    const names = [title ?? "", payee].flatMap((name) =>
      name === "" ? [] : `name:${normalise(name)}`,
    );
    const ids = [...(t.merchant === null ? [] : [`merchant:${t.merchant}`]), ...names];
    // rows that name nobody are one "someone"
    if (ids.length === 0) {
      ids.push("name:");
    }
    for (const id of ids) {
      union(ids[0] ?? id, id);
    }
    rows.push({ ids, date: t.date, title, payee, leg: into ? legs.income : negate(legs.outcome) });
  }

  const byPerson = new Map<
    string,
    { units: Map<InstrumentId, number>; name: string; named: string; date: string }
  >();
  for (const row of rows) {
    const root = find(row.ids[0] ?? "name:");
    const person = byPerson.get(root) ?? { units: new Map(), name: "", named: "", date: "" };
    const { instrument, units } = row.leg;
    person.units.set(instrument, (person.units.get(instrument) ?? 0) + units);
    // the latest row names the person; a merchant title wins over typed text
    const name = row.title ?? row.payee;
    const rank = `${row.title === null ? 0 : 1}${row.date}`;
    if (rank >= person.named) {
      person.name = name;
      person.named = rank;
    }
    byPerson.set(root, person);
  }

  let rateDate: number | null = null;
  const people: Array<Debt> = [];
  for (const [key, { units, name }] of byPerson) {
    const owed = [...units].flatMap(([instrument, u]) => (u === 0 ? [] : { units: u, instrument }));
    if (owed.length === 0) {
      continue;
    }
    const total = totalConverted(currency, owed, rates);
    if (total.money.units === 0) {
      continue;
    }
    if (total.rateDate !== null) {
      rateDate = Math.min(rateDate ?? total.rateDate, total.rateDate);
    }
    const owedToMe = total.money.units > 0;
    people.push({
      key,
      name,
      direction: owedToMe ? "owed-to-me" : "i-owe",
      amount: owedToMe ? total.money : negate(total.money),
      // a person owed in one currency and owing in another keeps both signs: positive is their direction
      native: owed.map((m) => (owedToMe ? m : negate(m))),
      rateDate: total.rateDate,
    });
  }
  people.sort((a, b) => a.name.localeCompare(b.name));
  const owedToMePeople = people.filter((p) => p.direction === "owed-to-me");
  const iOwePeople = people.filter((p) => p.direction === "i-owe");
  return {
    owedToMePeople,
    iOwePeople,
    owedToMe: sumMoney(
      currency,
      owedToMePeople.map((p) => p.amount),
    ),
    iOwe: sumMoney(
      currency,
      iOwePeople.map((p) => p.amount),
    ),
    rateDate,
  };
}

/**
 * Everything the accounts panel and its strip show, from every account (archived too) and every transaction:
 * "Balance", the groups, and the debts per person over every debt account, archived ones included.
 */
export function accountsPanel({
  accounts,
  transactions,
  merchantsById,
  currency,
  rates,
}: {
  readonly accounts: ReadonlyArray<Account>;
  readonly transactions: Iterable<Transaction>;
  readonly merchantsById: ReadonlyMap<string, Merchant>;
  readonly currency: InstrumentId;
  readonly rates: ReadonlyMap<InstrumentId, Rate>;
}): ReturnType<typeof panelGroups> & { readonly debts: Debts } {
  const debtAccounts = new Set(accounts.flatMap((a) => (a.type === "debt" ? [a.id] : [])));
  return {
    ...panelGroups(accounts, currency, rates),
    debts: debtsOf(transactions, debtAccounts, merchantsById, currency, rates),
  };
}
