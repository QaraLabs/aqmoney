import { flowsOf } from "./ledger.ts";
import type { LedgerContext } from "./ledger.ts";
import type { ConvertedTotal } from "./money.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

export interface Day {
  /** 'YYYY-MM-DD'. */
  readonly date: string;
  readonly transactions: ReadonlyArray<Transaction>;
}

export interface DayGroup extends Day {
  /** The day's spending and earnings in the main currency; transfers are in neither. */
  readonly expenses: Pick<ConvertedTotal, "money">;
  readonly income: Pick<ConvertedTotal, "money">;
}

/** Transactions sorted by day, split into the days in the same order. */
export function splitByDay(transactions: ReadonlyArray<Transaction>): Array<Day> {
  const days: Array<{ date: string; transactions: Array<Transaction> }> = [];
  for (const t of transactions) {
    const last = days.at(-1);
    if (last && last.date === t.date) {
      last.transactions.push(t);
    } else {
      days.push({ date: t.date, transactions: [t] });
    }
  }
  return days;
}

/** The days with their plain sums (`flowsOf`), as the Transactions list and the schedule head them. */
export function groupByDay(
  transactions: ReadonlyArray<Transaction>,
  context: LedgerContext,
): Array<DayGroup> {
  return splitByDay(transactions).map((day) => {
    const flows = flowsOf(day.transactions, context);
    return { ...day, expenses: flows.expenses, income: flows.income };
  });
}
