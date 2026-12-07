import { z } from "zod/mini";

import { dateLocale } from "./format-date.ts";
import { dateOf, monthOf, monthRange, shiftMonth, type Month } from "./month.ts";
import { shiftDate } from "./rates.ts";

// The span a screen covers (Savings, Trends): a named preset, or days the reader picked. A period
// is what the URL says; `resolvePeriod` turns it into dates against today and the first date with
// data. Dates are local calendar dates ('YYYY-MM-DD') and all arithmetic is on strings.
//
// Two spellings of a span, never mixed:
// - `CustomPeriod` names its first and last day, both inclusive, as a reader says them and as the
//   URL carries them (`from=2026-01-01&to=2026-06-30`).
// - `DateRange` is what computations take: inclusive `from`, exclusive `to`, as `monthRange` gives.

/** Every preset a screen can offer, in the order a list shows them. Each screen picks its own. */
export const PERIOD_PRESETS = [
  "today",
  "yesterday",
  "month",
  "last-month",
  "1m",
  "3m",
  "ytd",
  "1y",
  "last-year",
  "3y",
  "all",
] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

/** Days the reader picked: the first and the last, both shown. */
export interface CustomPeriod {
  readonly first: string;
  readonly last: string;
}

export type Period = PeriodPreset | CustomPeriod;

// Savings and Trends cover one span between them (DESIGN.md, Period picker): the same presets, and
// the span chosen on one is the span the other opens with. Each has its own default, the span it
// shows when the URL names none.
export const RANGE_PRESETS: readonly PeriodPreset[] = [
  "1m",
  "3m",
  "ytd",
  "1y",
  "last-year",
  "3y",
  "all",
];
export const SAVINGS_DEFAULT_PERIOD = "ytd" satisfies PeriodPreset;
export const TRENDS_DEFAULT_PERIOD = "1y" satisfies PeriodPreset;

/** Inclusive `from`, exclusive `to`. */
export interface DateRange {
  readonly from: string;
  readonly to: string;
}

export const isPreset = (period: Period): period is PeriodPreset => typeof period === "string";

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar date: 2026-02-30 is not one. */
function isCalendarDate(value: string): boolean {
  const match = DATE.exec(value);
  if (!match) return false;
  const [, y, mo, d] = match.map(Number);
  const date = new Date(Date.UTC(y ?? 0, (mo ?? 1) - 1, d ?? 1));
  return date.getUTCFullYear() === y && date.getUTCMonth() + 1 === mo && date.getUTCDate() === d;
}

/**
 * The search params a period writes, for a route's `validateSearch`: `period=1y`, or
 * `from=2026-01-01&to=2026-06-30` with both days inclusive. A preset is read in any case, so links
 * from when the presets were written `1Y` and `All` keep their meaning. Anything unreadable is
 * dropped; `periodFromSearch` decides what the rest means.
 */
export const periodSearchSchema = {
  period: z.catch(
    z.optional(z.pipe(z.string().check(z.toLowerCase()), z.enum(PERIOD_PRESETS))),
    undefined,
  ),
  from: z.catch(z.optional(z.string().check(z.refine(isCalendarDate))), undefined),
  to: z.catch(z.optional(z.string().check(z.refine(isCalendarDate))), undefined),
};

export interface PeriodSearch {
  readonly period?: PeriodPreset | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
}

/**
 * The period a URL asks for, among the presets a screen offers. Days win over a preset; days in the
 * wrong order are swapped, a span that starts after today and a lone `from` or `to` are ignored,
 * and the screen's default stands in for anything it does not offer.
 */
export function periodFromSearch(
  search: PeriodSearch,
  options: { presets: readonly PeriodPreset[]; fallback: PeriodPreset; today: string },
): Period {
  const { from, to } = search;
  if (from !== undefined && to !== undefined) {
    const [first, last] = from <= to ? [from, to] : [to, from];
    if (first <= options.today) return { first, last };
  }
  const preset = search.period;
  return preset !== undefined && options.presets.includes(preset) ? preset : options.fallback;
}

/** The search params for a period: none for the screen's default, so its URL stays bare. */
export function periodToSearch(
  period: Period,
  fallback: PeriodPreset,
): { period: PeriodPreset | undefined; from: string | undefined; to: string | undefined } {
  if (!isPreset(period)) return { period: undefined, from: period.first, to: period.last };
  return { period: period === fallback ? undefined : period, from: undefined, to: undefined };
}

/** The search params that show one month as its days, for a link from a screen that goes by month. */
export function monthToSearch(month: Month, startDay: number): { from: string; to: string } {
  const { first, last } = rangeDays(monthRange(month, startDay));
  return { from: first, to: last };
}

/** The same day `months` months earlier, the day clamped to that month's length (Mar 31 → Feb 28). */
function monthsBefore(date: string, months: number): string {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  const index = y * 12 + (m - 1) - months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

const ROLLING = { "1m": 1, "3m": 3, "1y": 12, "3y": 36 } as const;

/**
 * The dates a period covers, ending with today at the latest.
 *
 * - `1m`, `3m`, `1y`, `3y` roll back from today. Counted in days (`unit: "day"`, Savings) they open
 *   the day after the same date that many months back, so a year to 2 Dec 2026 opens at the
 *   balance of 2 Dec 2025. Counted in months (`unit: "month"`, Trends) they are that many months,
 *   this one included, each opening on `startDay` (the user's month start, 1 by default).
 * - `today` and `yesterday` are that one day. `month` is this month to today and `last-month` the
 *   whole month before, each opening on `startDay`.
 * - `ytd` opens on 1 January; `last-year` is the whole of last year.
 * - `all` opens on `first`, the first date with data (its month's first day by month), or today.
 * - Picked days are kept to `first`..today: a span reaching past either is cut there, and one
 *   wholly outside shrinks to the nearest day of it.
 */
export function resolvePeriod(
  period: Period,
  options: { today: string; first: string | null; unit?: "day" | "month"; startDay?: number },
): DateRange {
  const { today, first, startDay = 1 } = options;
  const byMonth = options.unit === "month";
  const tomorrow = shiftDate(today, 1);
  const monthStart = (date: string) => monthRange(monthOf(date, startDay), startDay).from;

  if (!isPreset(period)) {
    const lower = first === null ? null : first < today ? first : today;
    const clamp = (date: string) =>
      lower !== null && date < lower ? lower : date > today ? today : date;
    return { from: clamp(period.first), to: shiftDate(clamp(period.last), 1) };
  }
  const year = today.slice(0, 4);
  switch (period) {
    case "today":
      return { from: today, to: tomorrow };
    case "yesterday":
      return { from: shiftDate(today, -1), to: today };
    case "month":
      return { from: monthStart(today), to: tomorrow };
    case "last-month":
      return monthRange(shiftMonth(monthOf(today, startDay), -1), startDay);
    case "ytd":
      return { from: `${year}-01-01`, to: tomorrow };
    case "last-year":
      return { from: `${Number(year) - 1}-01-01`, to: `${year}-01-01` };
    case "all": {
      const start = first !== null && first < today ? first : today;
      return { from: byMonth ? monthStart(start) : start, to: tomorrow };
    }
    default: {
      const months = ROLLING[period];
      const from = byMonth
        ? monthRange(shiftMonth(monthOf(today, startDay), 1 - months), startDay).from
        : shiftDate(monthsBefore(today, months), 1);
      return { from, to: tomorrow };
    }
  }
}

const monthIndex = (month: Month) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));

/**
 * The span of the same length just before (`-1`) or after (`1`) `range`, as picked days; null when
 * there is nothing there: it would end before `first`, or start after today. A span after is cut
 * at today.
 *
 * - A span that opens on a month's first day moves by its months, the month it ends in counted
 *   whole: the year to date steps back to all of last year, and that to the year before.
 * - A span between the same day of two months (the past 3 months) moves by those months.
 * - Any other span moves by its days.
 */
export function stepRange(
  range: DateRange,
  direction: -1 | 1,
  options: { today: string; first: string | null; startDay?: number },
): CustomPeriod | null {
  const { today, first, startDay = 1 } = options;
  const { from, to } = range;
  const last = shiftDate(to, -1);
  let next: DateRange;
  const opening = monthOf(from, startDay);
  if (monthRange(opening, startDay).from === from) {
    const closing = monthOf(last, startDay);
    const count = (monthIndex(closing) - monthIndex(opening) + 1) * direction;
    next = {
      from: monthRange(shiftMonth(opening, count), startDay).from,
      to: monthRange(shiftMonth(closing, count), startDay).to,
    };
  } else if (from.slice(8) === to.slice(8) && from.slice(0, 7) !== to.slice(0, 7)) {
    const count = (monthIndex(monthOf(to)) - monthIndex(monthOf(from))) * direction;
    next = { from: monthsBefore(from, -count), to: monthsBefore(to, -count) };
  } else {
    const [a, b] = [dateOf(from), dateOf(to)];
    const days = Math.round((b.getTime() - a.getTime()) / 86_400_000) * direction;
    next = { from: shiftDate(from, days), to: shiftDate(to, days) };
  }
  const end = shiftDate(next.to, -1);
  if (next.from > today) return null;
  if (first !== null && end < first) return null;
  return { first: next.from, last: end > today ? today : end };
}

/**
 * The period a step back or on from `period` shows, or null when nothing lies that way. All time
 * has nothing either side of it. A step that lands on one of the screen's presets is that preset,
 * so stepping back and on again returns to "Year to date" by name.
 */
export function stepPeriod(
  period: Period,
  direction: -1 | 1,
  options: {
    presets: readonly PeriodPreset[];
    /** The dates a period covers on this screen. */
    resolve: (period: Period) => DateRange;
    today: string;
    first: string | null;
    startDay?: number;
  },
): Period | null {
  if (period === "all") return null;
  const { presets, resolve } = options;
  const next = stepRange(resolve(period), direction, options);
  if (next === null) return null;
  const range = resolve(next);
  const same = (preset: PeriodPreset) => {
    const other = resolve(preset);
    return other.from === range.from && other.to === range.to;
  };
  return presets.find(same) ?? next;
}

/** The days of a range as a reader picks them: the first and the last, both inclusive. */
export const rangeDays = (range: DateRange): CustomPeriod => ({
  first: range.from,
  last: shiftDate(range.to, -1),
});

/**
 * A range written out in the reader's language, the shared parts once: "1 Jan – 30 Jun 2026",
 * "12 Dec 2025 – 30 Jun 2026", "3 Dec 2026" for a single day; "1 янв. – 30 июн. 2026 г.".
 */
export function formatDateRange(range: DateRange, locale: string): string {
  const { first, last } = rangeDays(range);
  return new Intl.DateTimeFormat(dateLocale(locale), {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).formatRange(dateOf(first), dateOf(last));
}
