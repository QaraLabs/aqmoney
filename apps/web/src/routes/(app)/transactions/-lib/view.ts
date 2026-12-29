import { isPreset, resolvePeriod } from "@aqmoney/core/lib/period.ts";
import type { DateRange, Period, PeriodPreset } from "@aqmoney/core/lib/period.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";

// What the Transactions URL may hold besides the search. The list covers everything unless the
// reader narrows it, so a search, an account or a person's debts opens on the whole history.
export const TRANSACTIONS_PRESETS: ReadonlyArray<PeriodPreset> = [
  "all",
  "today",
  "yesterday",
  "month",
  "last-month",
  "1m",
  "3m",
  "ytd",
  "1y",
  "last-year",
];
export const TRANSACTIONS_DEFAULT_PERIOD = "all" satisfies PeriodPreset;

/**
 * The dates a period covers on Transactions. Picked days are taken as written, not kept to the
 * days with data: a month opened from another screen runs to its last day even when that is
 * still ahead, and rows dated ahead are listed.
 */
export const transactionsRange = (
  period: Period,
  options: { today: string; first: string | null; startDay?: number },
): DateRange =>
  isPreset(period)
    ? resolvePeriod(period, options)
    : { from: period.first, to: shiftDate(period.last, 1) };
