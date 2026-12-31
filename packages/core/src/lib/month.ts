import { z } from "zod/mini";

// Months as the URL carries them ('YYYY-MM') and the date ranges they cover. ZenMoney dates are local
// calendar dates ('YYYY-MM-DD') with no time zone, so everything here is string and calendar arithmetic.
//
// A month starts on the user's month start day (ZenMoney's `user.monthStartDay`, often payday), 1 for a
// calendar month. The month named 'YYYY-MM' opens on that day of it and runs to the day before the same
// day of the next month: with the 25th, 2026-12 is 25 Dec 2026 – 24 Jan 2027. A start day past a month's
// length opens that month on its last day.

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

// The months the app goes to. A link or a step past either end lands on that end, so a mistyped
// year in a URL shows an empty month instead of failing on dates the calendar cannot write.
const FIRST_YEAR = 1900;
const LAST_YEAR = 2199;
const FIRST = `${FIRST_YEAR}-01`;
const LAST = `${LAST_YEAR}-12`;

/** 'YYYY-MM', checked and kept within the app's range: every Month value went through this schema. */
export const monthSchema = z
  .pipe(
    z.string().check(z.regex(MONTH)),
    z.transform((month) => (month < FIRST ? FIRST : month > LAST ? LAST : month)),
  )
  .brand<"Month">();
export type Month = z.infer<typeof monthSchema>;

/**
 * Orders ISO dates, the earliest first. Not `localeCompare`, which asks the system's language rules about every pair:
 * over a whole ledger that alone holds a phone up.
 */
export const compareDates = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export const isMonth = (value: string): boolean => MONTH.test(value);

const pad = (n: number) => String(n).padStart(2, "0");

/** 'YYYY-MM-DD' of a local date. */
export const isoDate = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** The month a 'YYYY-MM-DD' date falls in. */
export function monthOf(date: string, startDay = 1): Month {
  const month = monthSchema.parse(date.slice(0, 7));
  return date < firstDay(month, startDay) ? shiftMonth(month, -1) : month;
}

export const currentMonth = (startDay = 1, now: Date = new Date()): Month =>
  monthOf(isoDate(now), startDay);

export const currentYear = (now: Date = new Date()): number => now.getFullYear();

function parts(month: Month): [number, number] {
  const [year = 0, m = 1] = month.split("-").map(Number);
  return [year, m];
}

/** The month `count` months later (earlier when negative), stopping at the ends of the range. */
export function shiftMonth(month: Month, count: number): Month {
  const [year, m] = parts(month);
  const index = Math.min(
    Math.max(year * 12 + (m - 1) + count, FIRST_YEAR * 12),
    LAST_YEAR * 12 + 11,
  );
  return monthSchema.parse(`${Math.floor(index / 12)}-${pad((index % 12) + 1)}`);
}

/** The months `first`..`last`, oldest first. */
export function monthsBetween(first: Month, last: Month): Array<Month> {
  const out: Array<Month> = [];
  for (let m = first; m <= last; m = shiftMonth(m, 1)) {
    out.push(m);
  }
  return out;
}

/** What a screen's period can be: a month, or three or twelve of them by the calendar's names. */
export const PERIOD_UNITS = ["month", "quarter", "year"] as const;
export type PeriodUnit = (typeof PERIOD_UNITS)[number];
export const UNIT_MONTHS: Record<PeriodUnit, number> = { month: 1, quarter: 3, year: 12 };

/** The first month of the period `month` falls in; a period is named by it. */
export function unitStart(month: Month, unit: PeriodUnit): Month {
  const [, m] = parts(month);
  return shiftMonth(month, -((m - 1) % UNIT_MONTHS[unit]));
}

/** `shiftMonth` by whole periods. */
export const shiftUnit = (month: Month, count: number, unit: PeriodUnit): Month =>
  shiftMonth(month, count * UNIT_MONTHS[unit]);

/** `monthRange` of the whole period `month` falls in. */
export function unitRange(month: Month, unit: PeriodUnit, startDay = 1) {
  const start = unitStart(month, unit);
  return {
    from: monthRange(start, startDay).from,
    to: monthRange(shiftMonth(start, UNIT_MONTHS[unit] - 1), startDay).to,
  };
}

/** The day a month opens on: `startDay`, or the month's last day when it is shorter. */
function firstDay(month: Month, startDay: number): string {
  const [year, m] = parts(month);
  const length = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return `${month}-${pad(Math.min(Math.max(startDay, 1), length))}`;
}

/** The dates of a month as a filter takes them: inclusive `from`, exclusive `to`. */
export function monthRange(month: Month, startDay = 1) {
  return { from: firstDay(month, startDay), to: firstDay(shiftMonth(month, 1), startDay) };
}

/** A local Date at noon of the first day, for Intl formatting. */
export function monthStart(month: Month): Date {
  const [year, m] = parts(month);
  return new Date(year, m - 1, 1, 12);
}

/** A local Date at noon of a 'YYYY-MM-DD' date, for Intl formatting and date pickers. */
export function dateOf(date: string): Date {
  const [year = 0, m = 1, d = 1] = date.split("-").map(Number);
  return new Date(year, m - 1, d, 12);
}
