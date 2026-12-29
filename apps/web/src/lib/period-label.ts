import { m } from "#/shared/i18n/messages.js";

import { formatAxisDate } from "./format-number.ts";
import { formatMonth } from "./format-date.ts";
import type { Month, PeriodUnit } from "./month.ts";
import { formatDateRange, isPreset } from "./period.ts";
import type { DateRange, Period, PeriodPreset } from "./period.ts";

// A period's name in the reader's language, as the period picker and the page title say it. Apart
// from `period.ts`, which stays free of messages.

export function presetLabel(preset: PeriodPreset, today: string): string {
  switch (preset) {
    case "today":
      return m.period_today();
    case "yesterday":
      return m.period_yesterday();
    case "month":
      return m.period_month();
    case "last-month":
      return m.period_last_month();
    case "1m":
      return m.period_1m();
    case "3m":
      return m.period_3m();
    case "ytd":
      return m.period_ytd();
    case "1y":
      return m.period_1y();
    case "last-year":
      return m.period_year({ year: String(Number(today.slice(0, 4)) - 1) });
    case "3y":
      return m.period_3y();
    case "all":
      return m.period_all();
  }
}

/** The preset's name, or the days of `range` (the period resolved) written out. */
export function periodLabel(
  period: Period,
  range: DateRange,
  today: string,
  locale: string,
): string {
  return isPreset(period) ? presetLabel(period, today) : formatDateRange(range, locale);
}

const quarterOf = (month: Month) => ({
  quarter: String(Math.ceil(Number(month.slice(5, 7)) / 3)),
  year: month.slice(0, 4),
});

/** A period named by its first month: "December 2026", "Q4 2026", "2026". */
export function unitName(month: Month, unit: PeriodUnit, locale: string): string {
  if (unit === "month") {
    return formatMonth(month, locale);
  }
  return unit === "quarter" ? m.period_quarter_name(quarterOf(month)) : month.slice(0, 4);
}

/** `unitName` as a chart's axis writes it: "Dec", "Q4", "2026". */
export function unitTick(month: Month, unit: PeriodUnit, locale: string): string {
  if (unit === "month") {
    return formatAxisDate(new Date(`${month}-01T00:00:00Z`), locale, "month");
  }
  return unit === "quarter"
    ? m.period_quarter_short({ quarter: quarterOf(month).quarter })
    : month.slice(0, 4);
}

/** A quarter or a year after "vs", as the language needs it there: "Q3", "3 квартала 2025". */
export function unitComparedName(
  month: Month,
  unit: "quarter" | "year",
  withYear: boolean,
): string {
  const { quarter, year } = quarterOf(month);
  if (unit === "year") {
    return m.period_year_vs({ year });
  }
  const name = m.period_quarter_vs({ quarter });
  return withYear ? `${name} ${year}` : name;
}
