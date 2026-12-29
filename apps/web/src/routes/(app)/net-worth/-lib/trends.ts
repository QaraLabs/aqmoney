import { balanceHistory, flowOf } from "#/lib/ledger.ts";
import { subtractMoney, sumMoney } from "#/lib/money.ts";
import type { Money } from "#/lib/money.ts";
import { monthOf } from "#/lib/month.ts";
import type { Month } from "#/lib/month.ts";
import { convertAt, eachDay, noteOf, shiftDate } from "#/lib/rates.ts";
import type { RateNote, RateTable, Valued } from "#/lib/rates.ts";
import { accountGroup } from "#/shared/api/zenmoney/accounts.ts";
import type { Account, AccountGroup } from "#/shared/api/zenmoney/accounts.ts";
import { joinAccounts, shownAccount } from "#/shared/api/zenmoney/joined-accounts.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import type { AnalyticsContext } from "#/lib/breakdown.ts";

// Net worth (DESIGN.md, Net worth): income against expenses per month with the amount kept, and balance
// history by day; net worth by month is `lib/net-worth.ts`. Balances are rebuilt backwards from today's
// (`balanceHistory`, which documents the limits) and converted at the rate of their own date.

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
  transactions: ReadonlyArray<Transaction>,
  months: ReadonlyArray<Month>,
  ctx: AnalyticsContext,
): Array<CashflowMonth> {
  const base = ctx.rates.base;
  const byMonth = new Map<string, { income: Array<Valued>; expenses: Array<Valued> }>(
    months.map((m) => [m, { income: [], expenses: [] }]),
  );
  for (const t of transactions) {
    const bucket = byMonth.get(monthOf(t.date, ctx.monthStartDay));
    if (!bucket) {
      continue;
    }
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    if (flow === null) {
      continue;
    }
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
  /** Native balance per day; null for a row that mixes currencies: an overall one, an account in several. */
  readonly native: ReadonlyArray<Money> | null;
  /** Converted value per day, aligned with `dates`. */
  readonly values: ReadonlyArray<Money>;
  readonly rates: RateNote;
}

/** One block of balance history: a group's overall row, then its accounts. */
export interface BalanceBlock {
  readonly group: BalanceGroup;
  readonly overall: BalanceRow;
  /** Accounts that held something during the period, by their last value, largest first. */
  readonly accounts: ReadonlyArray<BalanceRow>;
}

/** The groups balance history draws, in this order; debts are a ledger of people, not a balance. */
export const BALANCE_GROUPS = ["accounts", "savings", "loans", "reserves"] as const;
export type BalanceGroup = (typeof BALANCE_GROUPS)[number];

export interface BalanceHistoryRows {
  /** Every day of the period. */
  readonly dates: ReadonlyArray<string>;
  /** Accounts, savings, loans and reserves: each a block of its own, left out when no account in it held anything. */
  readonly blocks: ReadonlyArray<BalanceBlock>;
}

const last = (r: BalanceRow) => r.values.at(-1)?.units ?? 0;

/**
 * Daily balances for `from`..`to` (exclusive `to`), one block per group as the accounts panel
 * groups them (`accountGroup`). An account whose balance is zero all period (typically archived) is
 * left out; an archived one that held something stays, and its row carries the account, so the
 * label can say so. A group with no account left has no block: loans show only when a loan was open. An account joined
 * from several currencies is one row.
 */
export function balanceHistoryRows(
  accounts: ReadonlyArray<Account>,
  transactions: ReadonlyArray<Transaction>,
  period: { readonly from: string; readonly to: string },
  rates: RateTable,
): BalanceHistoryRows {
  const dates = eachDay(period.from, shiftDate(period.to, -1));
  const isTracked = (group: AccountGroup): group is BalanceGroup =>
    (BALANCE_GROUPS as ReadonlyArray<string>).includes(group);
  const tracked = accounts.filter((a) => isTracked(accountGroup(a)));
  const history = balanceHistory(tracked, transactions, dates);
  const zero: Money = { units: 0, instrument: rates.base };

  const rows = tracked.flatMap((account): Array<BalanceRow & { group: BalanceGroup }> => {
    const group = accountGroup(account);
    const native = history.get(account.id) ?? [];
    if (!isTracked(group) || native.every((m) => m.units === 0)) {
      return [];
    }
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
  const together = (parts: ReadonlyArray<BalanceRow>) => ({
    native: null,
    values: dates.map((_, i) =>
      sumMoney(
        rates.base,
        parts.map((r) => r.values[i] ?? zero),
      ),
    ),
    rates: noteOf(parts.map((r) => r.rates)),
  });

  const joined = joinAccounts(tracked);
  const byAccount = new Map<Account, Array<(typeof rows)[number]>>();
  for (const row of rows) {
    if (!row.account) {
      continue;
    }
    const shown = shownAccount(row.account, joined);
    byAccount.set(shown, [...(byAccount.get(shown) ?? []), row]);
  }
  const shownRows = [...byAccount].flatMap(([account, parts]) => {
    const [first, ...others] = parts;
    if (!first) {
      return [];
    }
    const row = { ...first, key: account.id, account };
    return others.length === 0 ? [row] : [{ ...row, ...together(parts) }];
  });

  const blocks = BALANCE_GROUPS.flatMap((group): Array<BalanceBlock> => {
    const members = shownRows
      .filter((r) => r.group === group)
      .sort(
        (a, b) =>
          last(b) - last(a) || (a.account?.title ?? "").localeCompare(b.account?.title ?? ""),
      );
    if (members.length === 0) {
      return [];
    }
    const overall: BalanceRow = {
      key: group,
      kind: "group",
      group,
      account: null,
      ...together(members),
    };
    return [{ group, overall, accounts: members }];
  });
  return { dates, blocks };
}
