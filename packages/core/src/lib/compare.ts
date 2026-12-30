import { z } from "zod/mini";

import { monthOf, shiftMonth, shiftUnit, unitRange, unitStart } from "#/lib/month.ts";
import type { Month, PeriodUnit } from "#/lib/month.ts";
import { eachDay, shiftDate } from "#/lib/rates.ts";
import { optionalParam } from "#/lib/search-param.ts";

// What a period (a month; on Breakdown also a quarter or a year) is compared with on Overview and
// Breakdown (DESIGN.md, Compare with), as the `compare` search param spells it: the period before,
// the same period a year earlier, or a typical one, the average of the three before. Without the
// param the period stands alone.

export const COMPARE_BASES = ["previous", "year", "typical"] as const;
export type CompareBase = (typeof COMPARE_BASES)[number];

/** The `compare` search param; anything else reads as no comparison. */
export const compareSearch = optionalParam(z.enum(COMPARE_BASES));

/** How many periods before a typical one averages. */
export const TYPICAL_MONTHS = 3;

/** Dates as a filter takes them, as `monthRange` gives them: inclusive `from`, exclusive `to`. */
export interface DateRange {
  readonly from: string;
  readonly to: string;
}

export interface Comparison {
  readonly base: CompareBase;
  readonly unit: PeriodUnit;
  /** The periods compared with (their first months), oldest first; none when the ledger has nothing that early. */
  readonly months: ReadonlyArray<Month>;
  /** The days read of each of `months`: all of it, or its first `days` while the period runs. */
  readonly ranges: ReadonlyArray<DateRange>;
  /** While the period runs, how many of its days have gone by, today included; else undefined. */
  readonly days: number | undefined;
}

/**
 * What the period `month` falls in is compared with under `base`. A typical one averages the three
 * before, skipping any before the one `first`, the ledger's first month, is in, so a young ledger is
 * not averaged with periods it has nothing for; the other bases have nothing to compare with before
 * it either.
 *
 * While the period runs (today falls in it), each base is cut to as many days as have gone by,
 * so the first days of a period are not set against a whole one. A base shorter than that counts
 * whole.
 */
export function comparison(
  month: Month,
  base: CompareBase,
  {
    today,
    startDay,
    first,
    unit = "month",
  }: { today: string; startDay: number; first: Month | undefined; unit?: PeriodUnit },
): Comparison {
  const start = unitStart(month, unit);
  const candidates =
    base === "previous"
      ? [shiftUnit(start, -1, unit)]
      : base === "year"
        ? [shiftMonth(start, -12)]
        : Array.from({ length: TYPICAL_MONTHS }, (_, i) =>
            shiftUnit(start, i - TYPICAL_MONTHS, unit),
          );
  const months = candidates.filter((b) => first === undefined || b >= unitStart(first, unit));
  const own = unitRange(start, unit, startDay);
  const days = today >= own.from && today < own.to ? eachDay(own.from, today).length : undefined;
  const ranges = months.map((b) =>
    days === undefined ? unitRange(b, unit, startDay) : firstDays(b, days, startDay, unit),
  );
  return { base, unit, months, ranges, days };
}

/** The first `days` days of the period from its start day, or the whole of it when it is shorter. */
export function firstDays(
  month: Month,
  days: number,
  startDay: number,
  unit: PeriodUnit = "month",
): DateRange {
  const range = unitRange(month, unit, startDay);
  const end = shiftDate(range.from, days);
  return { from: range.from, to: end < range.to ? end : range.to };
}

/**
 * `transactions` with every period before `month`'s cut to its first `days` days (`firstDays`), so a
 * running period's ones before it read the same days, as What changed's six do. The period
 * itself and anything after it stay whole.
 */
export function sameDays<T extends { readonly date: string }>(
  transactions: ReadonlyArray<T>,
  month: Month,
  days: number,
  startDay: number,
  unit: PeriodUnit = "month",
): Array<T> {
  const start = unitRange(month, unit, startDay).from;
  const ends = new Map<Month, string>();
  return transactions.filter((t) => {
    if (t.date >= start) {
      return true;
    }
    const of = unitStart(monthOf(t.date, startDay), unit);
    let end = ends.get(of);
    if (end === undefined) {
      end = firstDays(of, days, startDay, unit).to;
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
