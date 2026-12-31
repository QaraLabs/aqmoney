import { accountGroup } from "#/shared/api/zenmoney/accounts.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import {
  money,
  negate,
  toUnits,
  totalConverted,
  transactionKind,
  transactionLegs,
} from "./money.ts";
import type { ConvertedTotal, InstrumentId, Legs, Money, Rate } from "./money.ts";
import { compareDates } from "./month.ts";

// What a transaction means for the reader: earned, spent, moved between own accounts, moved into or out of
// savings, or a debt. Totals are built from these meanings, so a transfer is never income or an expense, and a
// total in the main currency is always an explicit conversion that names its rate date.

export interface LedgerContext {
  /** The main currency totals are converted into. */
  readonly currency: InstrumentId;
  readonly rates: ReadonlyMap<InstrumentId, Rate>;
  /** Every account, archived too. */
  readonly accountsById: ReadonlyMap<string, Account>;
}

export type Movement = "income" | "expense" | "transfer" | "to-savings" | "from-savings" | "debt";

// The money colour of each movement (DESIGN.md, Color). Money moving between your own accounts is
// blue, and money put into savings is one of those moves; money taken out of savings is yellow,
// the colour that asks to be noticed. An expense is plain ink.
export const movementTone = {
  income: "income",
  expense: "plain",
  transfer: "transfer",
  "to-savings": "transfer",
  "from-savings": "savings",
  debt: "transfer",
} as const satisfies Record<Movement, string>;

export const isSavingsAccount = (account: Account | undefined): boolean =>
  account !== undefined && accountGroup(account) === "savings";

export function movementOf(t: Legs, accountsById: ReadonlyMap<string, Account>): Movement {
  const kind = transactionKind(t, accountsById);
  if (kind !== "transfer") {
    return kind;
  }
  const into = isSavingsAccount(accountsById.get(t.incomeAccount ?? ""));
  const outOf = isSavingsAccount(accountsById.get(t.outcomeAccount ?? ""));
  if (into && !outOf) {
    return "to-savings";
  }
  if (outOf && !into) {
    return "from-savings";
  }
  return "transfer";
}

/** The amount a row shows: what was earned for income, what left the account otherwise. */
export function shownAmount(t: Legs, movement: Movement): Money {
  const legs = transactionLegs(t);
  return movement === "income" ? legs.income : legs.outcome;
}

/** The other side of a transfer when it arrived in another currency, else null. */
export function counterAmount(t: Transaction, movement: Movement): Money | null {
  if (movement === "income" || movement === "expense") {
    return null;
  }
  const legs = transactionLegs(t);
  return legs.income.instrument === legs.outcome.instrument ? null : legs.income;
}

/** What an expense or income cost in its own currency when the account was charged in another, else null. */
export function originalAmount(t: Transaction, movement: Movement): Money | null {
  const [amount, instrument] =
    movement === "income"
      ? [t.opIncome, t.opIncomeInstrument]
      : movement === "expense"
        ? [t.opOutcome, t.opOutcomeInstrument]
        : [null, null];
  if (amount === null || instrument === null || amount <= 0) {
    return null;
  }
  const shown = shownAmount(t, movement);
  return instrument === shown.instrument ? null : money(amount, instrument);
}

/** The category: the first tag. */
export const categoryOf = (
  t: Pick<Transaction, "tag">,
  tagsById: ReadonlyMap<string, Tag>,
): Tag | undefined => (t.tag?.[0] === undefined ? undefined : tagsById.get(t.tag[0]));

/**
 * An optional expense: on a category ZenMoney marks as not required. Only `false` is optional; null
 * counts as required, as does no category. A subcategory has a mark of its own.
 */
export const isOptional = (t: Pick<Transaction, "tag">, tagsById: ReadonlyMap<string, Tag>) =>
  categoryOf(t, tagsById)?.required === false;

/** The top-level category of a tag (ZenMoney allows one parent level). */
export const topCategoryOf = (tag: Tag, tagsById: ReadonlyMap<string, Tag>): Tag =>
  (tag.parent === null ? undefined : tagsById.get(tag.parent)) ?? tag;

/**
 * The date of a row that has none: the Unix epoch's first day. It is how an opening amount is kept
 * in ZenMoney where `startBalance` cannot hold it (a deposit's or a loan's starting sum is a row on
 * the account itself, dated here). Such a row is part of every balance and belongs to no day, and
 * it is what the account started with, so it is never income or an expense of any period.
 */
export const UNDATED = "1970-01-01";

export const isUndated = (t: Pick<Transaction, "date">): boolean => t.date <= UNDATED;

export interface Flows {
  readonly income: ConvertedTotal;
  readonly expenses: ConvertedTotal;
  /** Between own accounts, savings included; never income or expenses. */
  readonly transfers: ConvertedTotal;
  /** Lent, borrowed and repaid, as the rows read: what left the paying account. */
  readonly debts: ConvertedTotal;
}

/**
 * The plain sums of a list of live transactions as its rows read, at ZenMoney's current rates: what the Transactions
 * list totals under its rows. A refund counts on the side its row is on. Reports net refunds and convert at the rate
 * of each date instead (`flowOf`). An opening amount (`isUndated`) is listed and counts in none of the sums.
 */
export function flowsOf(transactions: Iterable<Transaction>, context: LedgerContext): Flows {
  const income: Array<Money> = [];
  const expenses: Array<Money> = [];
  const transfers: Array<Money> = [];
  const debts: Array<Money> = [];
  for (const t of transactions) {
    if (t.deleted || isUndated(t)) {
      continue;
    }
    const movement = movementOf(t, context.accountsById);
    const legs = transactionLegs(t);
    switch (movement) {
      case "income":
        income.push(legs.income);
        break;
      case "expense":
        expenses.push(legs.outcome);
        break;
      case "to-savings":
      case "from-savings":
      case "transfer":
        transfers.push(legs.outcome);
        break;
      case "debt":
        debts.push(legs.outcome);
        break;
    }
  }
  const total = (items: Array<Money>) => totalConverted(context.currency, items, context.rates);
  return {
    income: total(income),
    expenses: total(expenses),
    transfers: total(transfers),
    debts: total(debts),
  };
}

// ---- reports: income and expenses with refunds ----

/** The side of a category that only ever shows on one side; null when it shows on both or neither. */
export function categorySide(tag: Tag | undefined): "income" | "expense" | null {
  if (!tag) {
    return null;
  }
  if (tag.showOutcome && !tag.showIncome) {
    return "expense";
  }
  if (tag.showIncome && !tag.showOutcome) {
    return "income";
  }
  return null;
}

/** A refund: income in an expense-only category, a returned purchase (`flowOf` nets it there). */
export const isRefund = (
  t: Transaction,
  accountsById: ReadonlyMap<string, Account>,
  tagsById: ReadonlyMap<string, Tag>,
): boolean =>
  movementOf(t, accountsById) === "income" && categorySide(categoryOf(t, tagsById)) === "expense";

export interface Flow {
  readonly side: "income" | "expense";
  /**
   * What the transaction adds to its side, in the account's currency. Negative for a refund: income in an
   * expense-only category (a returned purchase) lowers that category's expenses instead of counting as income, and
   * an expense in an income-only category lowers that income.
   */
  readonly amount: Money;
  readonly refund: boolean;
}

/**
 * Income or expense of one live transaction for reports, refunds netted against their category. Null for
 * transfers, savings moves and debts, which are never income or expenses, and for an opening amount (`isUndated`).
 * A category on both sides (or none) keeps the transaction on its own side. A planned operation (a reminder marker)
 * has the same legs and no `deleted`.
 */
export function flowOf(
  t: Legs & Pick<Transaction, "tag" | "date"> & { readonly deleted?: boolean },
  accountsById: ReadonlyMap<string, Account>,
  tagsById: ReadonlyMap<string, Tag>,
): Flow | null {
  if (t.deleted || isUndated(t)) {
    return null;
  }
  const movement = movementOf(t, accountsById);
  if (movement !== "income" && movement !== "expense") {
    return null;
  }
  const value = shownAmount(t, movement);
  const side = categorySide(categoryOf(t, tagsById));
  if (side !== null && side !== movement) {
    return { side, amount: negate(value), refund: true };
  }
  return { side: movement, amount: value, refund: false };
}

// ---- balances over time ----

/** What one transaction did to one account's balance, in the account's currency; zero when it does not touch it. */
export function balanceEffect(t: Transaction, accountId: string): number {
  if (t.deleted) {
    return 0;
  }
  const legs = transactionLegs(t);
  return (
    (t.incomeAccount === accountId ? legs.income.units : 0) -
    (t.outcomeAccount === accountId ? legs.outcome.units : 0)
  );
}

/**
 * The first day anything happened, where "All time" opens and a period calendar starts: the oldest
 * dated live row among those `touches` lets through, or null when there is none. Undated rows are
 * opening amounts, not a day to start from.
 */
export function firstDatedDay(
  transactions: Iterable<Transaction>,
  touches: (t: Transaction) => boolean = () => true,
): string | null {
  let first: string | null = null;
  for (const t of transactions) {
    if (t.deleted || isUndated(t) || !touches(t)) {
      continue;
    }
    if (first === null || t.date < first) {
      first = t.date;
    }
  }
  return first;
}

/**
 * The last day each archived account among `accounts` was in use: the date of its last live transaction, or "" when
 * it has none (it never counts). Open accounts are not in the map. `balanceHistory` counts an archived account as
 * zero after this day.
 */
export function lastUse(
  accounts: Iterable<Pick<Account, "id" | "archive">>,
  transactions: Iterable<Transaction>,
): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  for (const a of accounts) {
    if (a.archive) {
      out.set(a.id, "");
    }
  }
  for (const t of transactions) {
    if (t.deleted) {
      continue;
    }
    for (const id of [t.incomeAccount, t.outcomeAccount]) {
      const last = id === null ? undefined : out.get(id);
      if (id !== null && last !== undefined && t.date > last) {
        out.set(id, t.date);
      }
    }
  }
  return out;
}

/**
 * Native balances at the end of each of `dates` (ascending 'YYYY-MM-DD'), aligned with them, per account.
 *
 * ZenMoney keeps no balance history, only today's server-computed `balance`, which counts every live transaction,
 * future-dated ones too. So a past balance is rebuilt backwards: the current balance minus the effect of every live
 * transaction dated after that day. Limits of the method:
 * - Deleted transactions count nowhere, as on the server; a deleted row's money is gone from the past too.
 * - Before an account's first transaction the balance is its opening balance (`startBalance`), even before the
 *   account existed; ZenMoney records no opening date. Loans and deposits keep `startBalance` outside `balance`, so
 *   theirs is zero there.
 * - Changing `startBalance` later moves the whole history by the difference, as it does in ZenMoney.
 *
 * An archived account counts while it was in use, up to the day of its last transaction, and as zero after that
 * (`lastUse`): it is a closed account, kept for its history, so a balance it still shows today counts nowhere, as on
 * the accounts panel. Every screen that rebuilds balances over time reads them here, so they all agree on this.
 */
export function balanceHistory(
  accounts: Iterable<Pick<Account, "id" | "instrument" | "balance" | "archive">>,
  transactions: Iterable<Transaction>,
  dates: ReadonlyArray<string>,
): ReadonlyMap<string, ReadonlyArray<Money>> {
  const list = [...accounts];
  const running = new Map(list.map((a) => [a.id, toUnits(a.balance)]));
  const live = [...transactions]
    .filter(
      (t) =>
        !t.deleted && (running.has(t.incomeAccount ?? "") || running.has(t.outcomeAccount ?? "")),
    )
    .sort((a, b) => compareDates(b.date, a.date));
  const out = new Map(
    list.map((a) => [
      a.id,
      Array.from({ length: dates.length }, (): Money => ({ units: 0, instrument: a.instrument })),
    ]),
  );
  const closed = lastUse(list, live);
  let next = 0;
  for (let i = dates.length - 1; i >= 0; i--) {
    const date = dates[i] ?? "";
    // undo everything dated after this day
    for (; next < live.length && (live[next]?.date ?? "") > date; next++) {
      const t = live[next];
      if (!t) {
        continue;
      }
      const legs = transactionLegs(t);
      const into = running.get(t.incomeAccount ?? "");
      if (into !== undefined && t.incomeAccount !== null) {
        running.set(t.incomeAccount, into - legs.income.units);
      }
      const outOf = running.get(t.outcomeAccount ?? "");
      if (outOf !== undefined && t.outcomeAccount !== null) {
        running.set(t.outcomeAccount, outOf + legs.outcome.units);
      }
    }
    for (const a of list) {
      const series = out.get(a.id);
      const last = closed.get(a.id);
      const units = last !== undefined && date > last ? 0 : (running.get(a.id) ?? 0);
      if (series) {
        series[i] = { units, instrument: a.instrument };
      }
    }
  }
  return out;
}
