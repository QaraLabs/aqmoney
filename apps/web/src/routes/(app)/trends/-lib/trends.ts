import { balanceHistory, flowOf } from "#/lib/ledger.ts";
import { subtractMoney, sumMoney, type Money } from "#/lib/money.ts";
import { monthOf, shiftMonth, type Month } from "#/lib/month.ts";
import {
  convertAt,
  eachDay,
  noteOf,
  shiftDate,
  type RateNote,
  type RateTable,
  type Valued,
} from "#/lib/rates.ts";
import {
  ACCOUNT_GROUPS,
  accountGroup,
  type Account,
  type AccountGroup,
} from "#/shared/api/zenmoney/accounts.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { monthEnd, type AnalyticsContext } from "#/lib/breakdown.ts";

// Trends (DESIGN.md, Trends): net worth by month stacked by account group, income against
// expenses per month with the amount kept, and balance history by day. Balances are rebuilt backwards from today's
// (`balanceHistory`, which documents the limits) and converted at the rate of their own date.

/** The months `first`..`last`, oldest first. */
export function monthsBetween(first: Month, last: Month): Month[] {
  const out: Month[] = [];
  for (let m = first; m <= last; m = shiftMonth(m, 1)) out.push(m);
  return out;
}

// ---- net worth ----

export interface NetWorthMonth {
  readonly month: Month;
  /** The balances are at the end of this day. */
  readonly date: string;
  /** Converted value per account group, every group present (zero when empty). Loans and owed debts are negative. */
  readonly byGroup: ReadonlyMap<AccountGroup, Money>;
  readonly total: Money;
  readonly rates: RateNote;
}

/**
 * Net worth at each month's end, by account group (`accountGroup`: Cards and accounts, Savings, Debts, Loans).
 * Pass every account but service ones, archived too: an archived account held money while it was in use, and counts
 * as zero after its last transaction (`balanceHistory`), so today's total is the accounts panel's.
 * `end` is the last day read, today or a period's earlier last day: a month running past it is read on it.
 */
export function netWorthByMonth(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
  months: readonly Month[],
  rates: RateTable,
  end: string,
  startDay: number,
): NetWorthMonth[] {
  const dates = months.map((m) => monthEnd(m, end, startDay));
  const history = balanceHistory(accounts, transactions, dates);
  return months.map((month, i) => {
    const date = dates[i] ?? end;
    const byGroup = new Map<AccountGroup, Money>(
      ACCOUNT_GROUPS.map((g) => [g, { units: 0, instrument: rates.base }]),
    );
    const used: Valued[] = [];
    for (const a of accounts) {
      const balance = history.get(a.id)?.[i];
      if (!balance || balance.units === 0) continue;
      const valued = convertAt(balance, date, rates);
      used.push(valued);
      const group = accountGroup(a);
      const sum = byGroup.get(group)?.units ?? 0;
      byGroup.set(group, { units: sum + valued.money.units, instrument: rates.base });
    }
    return {
      month,
      date,
      byGroup,
      total: sumMoney(rates.base, byGroup.values()),
      rates: noteOf(used),
    };
  });
}

// ---- income against expenses ----

export interface CashflowMonth {
  readonly month: Month;
  /** Income net of reversed income; drawn up. */
  readonly income: Money;
  /** Expenses net of refunds, positive; drawn down. */
  readonly expenses: Money;
  /** Income minus expenses: the line. */
  readonly kept: Money;
  readonly rates: RateNote;
}

/** Income and expenses per month, refunds netted as in Breakdown; transfers and savings moves never count. */
export function cashflowByMonth(
  transactions: readonly Transaction[],
  months: readonly Month[],
  ctx: AnalyticsContext,
): CashflowMonth[] {
  const base = ctx.rates.base;
  const byMonth = new Map<string, { income: Valued[]; expenses: Valued[] }>(
    months.map((m) => [m, { income: [], expenses: [] }]),
  );
  for (const t of transactions) {
    const bucket = byMonth.get(monthOf(t.date, ctx.monthStartDay));
    if (!bucket) continue;
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    if (flow === null) continue;
    const valued = convertAt(flow.amount, t.date, ctx.rates);
    (flow.side === "income" ? bucket.income : bucket.expenses).push(valued);
  }
  return months.map((month) => {
    const { income: incomes = [], expenses: spent = [] } = byMonth.get(month) ?? {};
    const income = sumMoney(
      base,
      incomes.map((v) => v.money),
    );
    const expenses = sumMoney(
      base,
      spent.map((v) => v.money),
    );
    return {
      month,
      income,
      expenses,
      kept: subtractMoney(income, expenses),
      rates: noteOf([...incomes, ...spent]),
    };
  });
}

// ---- balance history ----

export interface BalanceRow {
  /** The group name for an overall row, the account id otherwise. */
  readonly key: string;
  readonly kind: "group" | "account";
  readonly group: AccountGroup;
  readonly account: Account | null;
  /** Native balance per day; null for an overall row, which mixes currencies. */
  readonly native: readonly Money[] | null;
  /** Converted value per day, aligned with `dates`. */
  readonly values: readonly Money[];
  readonly rates: RateNote;
}

/** One block of balance history: a group's overall row, then its accounts. */
export interface BalanceBlock {
  readonly group: BalanceGroup;
  readonly overall: BalanceRow;
  /** Accounts that held something during the period, by their last value, largest first. */
  readonly accounts: readonly BalanceRow[];
}

/** The groups balance history draws, in this order; debts are a ledger of people, not a balance. */
export const BALANCE_GROUPS = ["accounts", "savings", "loans"] as const;
export type BalanceGroup = (typeof BALANCE_GROUPS)[number];

export interface BalanceHistoryRows {
  /** Every day of the period. */
  readonly dates: readonly string[];
  /** Cards and accounts, savings, loans: each a block of its own, left out when no account in it held anything. */
  readonly blocks: readonly BalanceBlock[];
}

/**
 * Daily balances for `from`..`to` (exclusive `to`), one block per group as the accounts panel
 * groups them (`accountGroup`). An account whose balance is zero all period (typically archived) is
 * left out; an archived one that held something stays, and its row carries the account, so the
 * label can say so. A group with no account left has no block: loans show only when a loan was open.
 */
export function balanceHistoryRows(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
  period: { readonly from: string; readonly to: string },
  rates: RateTable,
): BalanceHistoryRows {
  const dates = eachDay(period.from, shiftDate(period.to, -1));
  const isTracked = (group: AccountGroup): group is BalanceGroup =>
    (BALANCE_GROUPS as readonly string[]).includes(group);
  const tracked = accounts.filter((a) => isTracked(accountGroup(a)));
  const history = balanceHistory(tracked, transactions, dates);
  const zero: Money = { units: 0, instrument: rates.base };

  const rows = tracked.flatMap((account): (BalanceRow & { group: BalanceGroup })[] => {
    const group = accountGroup(account);
    const native = history.get(account.id) ?? [];
    if (!isTracked(group) || native.every((m) => m.units === 0)) return [];
    const valued = native.map((m, i) => convertAt(m, dates[i] ?? "", rates));
    return [
      {
        key: account.id,
        kind: "account",
        group,
        account,
        native,
        values: valued.map((v) => v.money),
        rates: noteOf(valued.filter((v) => v.source.units !== 0)),
      },
    ];
  });
  const last = (r: BalanceRow) => r.values.at(-1)?.units ?? 0;

  const blocks = BALANCE_GROUPS.flatMap((group): BalanceBlock[] => {
    const members = rows
      .filter((r) => r.group === group)
      .sort(
        (a, b) =>
          last(b) - last(a) || (a.account?.title ?? "").localeCompare(b.account?.title ?? ""),
      );
    if (members.length === 0) return [];
    const overall: BalanceRow = {
      key: group,
      kind: "group",
      group,
      account: null,
      native: null,
      values: dates.map((_, i) =>
        sumMoney(
          rates.base,
          members.map((r) => r.values[i] ?? zero),
        ),
      ),
      rates: noteOf(members.map((r) => r.rates)),
    };
    return [{ group, overall, accounts: members }];
  });
  return { dates, blocks };
}
