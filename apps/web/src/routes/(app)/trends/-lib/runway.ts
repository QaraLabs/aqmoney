import { balanceOf } from "#/components/blocks/accounts-panel/lib/panel.ts";
import {
  averageMoney,
  ratio,
  sumMoney,
  totalConverted,
  type ConvertedTotal,
  type InstrumentId,
  type Money,
  type Rate,
} from "#/lib/money.ts";
import { monthRange, shiftMonth, type Month } from "#/lib/month.ts";
import { noteOf, type RateNote } from "#/lib/rates.ts";
import { accountGroup, type Account } from "#/shared/api/zenmoney/accounts.ts";

import type { CashflowMonth } from "./trends.ts";

// Runway (DESIGN.md, Trends): how many months the money within reach would last with no income.
// Reachable money is what the accounts panel calls Balance (open accounts in balance) plus the open
// savings outside it, valued today at ZenMoney's current rate as the panel values it. It is divided
// by the average month's expenses over the last 12 complete months, counted as the cash-flow chart
// counts them (`flowOf`: no transfers, savings moves or debts, refunds netted).

/** How many complete months runway averages over at most. */
export const RUNWAY_MONTHS = 12;

/**
 * The complete months runway averages expenses over: up to 12 before `now`, leaving out any that
 * began before `firstDay`, the first day with a transaction, whose expenses are only partly recorded.
 * Empty when not one whole month has been recorded yet.
 */
export function runwayMonths(now: Month, firstDay: string | null, startDay: number): Month[] {
  if (firstDay === null) return [];
  const out: Month[] = [];
  for (let i = RUNWAY_MONTHS; i >= 1; i--) {
    const month = shiftMonth(now, -i);
    if (monthRange(month, startDay).from >= firstDay) out.push(month);
  }
  return out;
}

export interface Runway {
  /** Months the reachable money lasts at the average month's expenses; 0 when none is in reach. */
  readonly months: number;
  /** Open in-balance accounts and savings, at the current rate. */
  readonly reachable: ConvertedTotal;
  /** Average expenses of `flows`' months, in the main currency. */
  readonly expenses: Money;
  /** The first and the last month averaged. */
  readonly first: Month;
  readonly last: Month;
  /** The rates the expenses were valued at, each at its own day. */
  readonly rates: RateNote;
}

/** Whether an account's money is in reach: an open account in balance, or open savings. */
export const isReachable = (a: Account): boolean =>
  !a.archive && (a.inBalance || accountGroup(a) === "savings");

/**
 * Runway over `flows`, the months of `runwayMonths`. Null when there is no month to average or no
 * expenses in them, so nothing is divided by zero.
 */
export function runwayOf(
  accounts: readonly Account[],
  currency: InstrumentId,
  rates: ReadonlyMap<InstrumentId, Rate>,
  flows: readonly CashflowMonth[],
): Runway | null {
  const first = flows[0];
  const last = flows.at(-1);
  const expenses = averageMoney(
    currency,
    flows.map((f) => f.expenses),
  );
  if (!first || !last || !expenses || expenses.units <= 0) return null;
  const reachable = totalConverted(currency, accounts.filter(isReachable).map(balanceOf), rates);
  // reachable over the expenses' sum, times the months: the unrounded average
  const share = ratio(
    reachable.money,
    sumMoney(
      currency,
      flows.map((f) => f.expenses),
    ),
  );
  return {
    months: Math.max(0, (share ?? 0) * flows.length),
    reachable,
    expenses,
    first: first.month,
    last: last.month,
    rates: noteOf(flows.map((f) => f.rates)),
  };
}

/** The figure shown: one decimal under a year (4.5 months), whole months from a year on (16 months). */
export const runwayFigure = (months: number): number =>
  months < RUNWAY_MONTHS ? Math.round(months * 10) / 10 : Math.round(months);
