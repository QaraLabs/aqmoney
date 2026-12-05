import { m } from "#/shared/i18n/messages.js";

import {
  formatDateRange,
  isPreset,
  type DateRange,
  type Period,
  type PeriodPreset,
} from "./period.ts";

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
