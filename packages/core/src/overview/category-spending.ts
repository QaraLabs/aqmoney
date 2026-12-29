import type { AnalyticsContext, MonthBreakdown } from "#/lib/breakdown.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { averageSpending, spendingByDay } from "./spending.ts";
import type { SpendingDay } from "./spending.ts";

// A category's line on the spending chart (DESIGN.md, Overview): the running total of one
// top-level category's expenses, this month through today and in what the month is compared with.
// A category holds the transactions the breakdown grouped under it, refunds netted as everywhere,
// so its line ends at the figure Breakdown shows for it.

export interface CategorySpending {
  readonly current: Array<SpendingDay>;
  /** The base's line: one month's, or several averaged day by day; none without a base. */
  readonly previous: Array<SpendingDay>;
}

/**
 * The running totals of the category `key` in `month` (through `today`) and in `bases`, expense
 * breakdowns by category of the month and of each month it is compared with. `transactions` holds
 * all of them.
 */
export function categorySpending(
  transactions: ReadonlyArray<Transaction>,
  month: MonthBreakdown,
  bases: ReadonlyArray<MonthBreakdown>,
  key: string,
  ctx: AnalyticsContext,
  today: string,
): CategorySpending {
  const ids = new Set(
    [month, ...bases].flatMap((b) => b.groups.find((g) => g.key === key)?.transactionIds ?? []),
  );
  const picked = transactions.filter((t) => ids.has(t.id));
  return {
    current: spendingByDay(picked, month.month, ctx, today),
    previous: averageSpending(
      bases.map((b) => spendingByDay(picked, b.month, ctx)),
      ctx.rates.base,
    ),
  };
}
