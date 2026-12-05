import { z } from "zod/mini";

import { monthOf, monthRange, shiftMonth, type Month } from "#/lib/month.ts";
import { eachDay, shiftDate } from "#/lib/rates.ts";

// What a month is compared with on Overview and Breakdown (DESIGN.md, Compare with), as the
// `compare` search param spells it: the month before (the default, so the param is left out), the
// same month a year earlier, or a typical month, the average of the three months before.

export const COMPARE_BASES = ["previous", "year", "typical"] as const;
export type CompareBase = (typeof COMPARE_BASES)[number];

/** The `compare` search param; anything else reads as the default. */
export const compareSearch = z.catch(z.optional(z.enum(COMPARE_BASES)), undefined);

/** How many months before a typical month averages. */
export const TYPICAL_MONTHS = 3;

/** Dates as a filter takes them, as `monthRange` gives them: inclusive `from`, exclusive `to`. */
export interface DateRange {
  readonly from: string;
  readonly to: string;
}

export interface Comparison {
  readonly base: CompareBase;
  /** The months compared with, oldest first; none when the ledger has nothing that early. */
  readonly months: readonly Month[];
  /** The days read of each of `months`: all of it, or its first `days` while the month runs. */
  readonly ranges: readonly DateRange[];
  /** While the month runs, how many of its days have gone by, today included; else undefined. */
  readonly days: number | undefined;
}

/**
 * What `month` is compared with under `base`. A typical month averages the three months before,
 * skipping any before `first`, the ledger's first month, so a young ledger is not averaged with
 * months it has nothing for; the other bases have nothing to compare with before `first` either.
 *
 * While the month runs (today falls in it), each base month is cut to as many days as have gone by,
 * so the first days of a month are not set against a whole one. A base month shorter than that
 * counts whole.
 */
export function comparison(
  month: Month,
  base: CompareBase,
  { today, startDay, first }: { today: string; startDay: number; first: Month | undefined },
): Comparison {
  const candidates =
    base === "previous"
      ? [shiftMonth(month, -1)]
      : base === "year"
        ? [shiftMonth(month, -12)]
        : Array.from({ length: TYPICAL_MONTHS }, (_, i) => shiftMonth(month, i - TYPICAL_MONTHS));
  const months = candidates.filter((b) => first === undefined || b >= first);
  const own = monthRange(month, startDay);
  const days = today >= own.from && today < own.to ? eachDay(own.from, today).length : undefined;
  const ranges = months.map((b) =>
    days === undefined ? monthRange(b, startDay) : firstDays(b, days, startDay),
  );
  return { base, months, ranges, days };
}

/** The first `days` days of `month` from its start day, or the whole of it when it is shorter. */
export function firstDays(month: Month, days: number, startDay: number): DateRange {
  const range = monthRange(month, startDay);
  const end = shiftDate(range.from, days);
  return { from: range.from, to: end < range.to ? end : range.to };
}

/**
 * `transactions` with every month before `month` cut to its first `days` days (`firstDays`), so a
 * running month's months before it read the same days, as What changed's six months do. `month`
 * itself and anything after it stay whole.
 */
export function sameDays<T extends { readonly date: string }>(
  transactions: readonly T[],
  month: Month,
  days: number,
  startDay: number,
): T[] {
  const start = monthRange(month, startDay).from;
  const ends = new Map<Month, string>();
  return transactions.filter((t) => {
    if (t.date >= start) return true;
    const of = monthOf(t.date, startDay);
    let end = ends.get(of);
    if (end === undefined) {
      end = firstDays(of, days, startDay).to;
      ends.set(of, end);
    }
    return t.date < end;
  });
}

/** `comparison` under every base, for the picker to show each. */
export const comparisons = (
  month: Month,
  options: Parameters<typeof comparison>[2],
): Record<CompareBase, Comparison> => ({
  previous: comparison(month, "previous", options),
  year: comparison(month, "year", options),
  typical: comparison(month, "typical", options),
});
