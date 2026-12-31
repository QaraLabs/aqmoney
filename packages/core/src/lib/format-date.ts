import { dateFormat, relativeFormat } from "./intl.ts";
import { dateOf, isoDate, monthStart } from "./month.ts";
import type { Month } from "./month.ts";

// Dates in the reader's language. English dates read day first ("Monday, 30 November"), as the
// designs set them (intl.ts).

export const capitalize = (text: string, locale: string) =>
  text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

const monthText = (date: Date, locale: string) =>
  dateFormat(locale, { month: "long", year: "numeric" }).format(date);

/** A month on its own, as a heading or a control: "December 2026", "Декабрь 2026 г.". */
export function formatMonth(month: Month, locale: string): string {
  return formatMonthOfDate(monthStart(month), locale);
}

/** "Dec 2026": a month beside a screen's name on a phone. */
export function formatShortMonth(month: Month, locale: string): string {
  const name = dateFormat(locale, { month: "short" }).format(monthStart(month));
  // the abbreviation's dot says nothing here
  return `${capitalize(name.replace(".", ""), locale)} ${month.slice(0, 4)}`;
}

/** "December", or "December 2025" outside this year: a month beside a figure's name. */
export function formatMonthName(month: Month, locale: string, now: Date = new Date()): string {
  const date = monthStart(month);
  return dateFormat(locale, {
    month: "long",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  }).format(date);
}

/** `formatMonth` for the month a date falls in. */
export function formatMonthOfDate(date: Date, locale: string): string {
  return capitalize(monthText(date, locale), locale);
}

/**
 * A month inside a sentence, as the language writes it there: "December 2026", "декабрь 2026 г."
 * ("Последние операции за декабрь 2026 г.").
 */
export function formatMonthInText(month: Month, locale: string): string {
  return monthText(monthStart(month), locale);
}

/**
 * A day heading: "Today, 2 December", "Yesterday, 1 December", "Monday, 30 November", with the year only when it
 * is not this year.
 */
export function formatDay(date: string, locale: string, now: Date = new Date()): string {
  const day = dateOf(date);
  const sameYear = day.getFullYear() === now.getFullYear();
  const dayMonth = dateFormat(locale, {
    day: "numeric",
    month: "long",
    year: sameYear ? undefined : "numeric",
  }).format(day);
  const today = isoDate(now);
  const yesterday = isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const relative = relativeFormat(locale);
  const lead =
    date === today
      ? relative.format(0, "day")
      : date === yesterday
        ? relative.format(-1, "day")
        : dateFormat(locale, { weekday: "long" }).format(day);
  return `${capitalize(lead, locale)}, ${dayMonth}`;
}

/** "2 December 2026": a rate date (unix seconds) or a calendar date. */
export function formatDate(value: number | string, locale: string): string {
  const date = typeof value === "number" ? new Date(value * 1000) : dateOf(value);
  return dateFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

/** "3 December 2026 at 12:58" for a moment in unix seconds, in the reader's clock. */
export function formatDateTime(seconds: number, locale: string): string {
  return dateFormat(locale, {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(seconds * 1000));
}

/** "12:58" for a moment in unix seconds, in the reader's clock. */
export function formatTime(seconds: number, locale: string): string {
  return dateFormat(locale, { timeStyle: "short" }).format(new Date(seconds * 1000));
}

/** "now", "3 minutes ago", "2 hours ago", "yesterday" for a moment in ms. */
export function formatAgo(at: number, locale: string, now: number = Date.now()): string {
  const seconds = Math.round((at - now) / 1000);
  const relative = relativeFormat(locale);
  if (Math.abs(seconds) < 60) {
    return relative.format(0, "second");
  }
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) {
    return relative.format(minutes, "minute");
  }
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) {
    return relative.format(hours, "hour");
  }
  return relative.format(Math.round(hours / 24), "day");
}

/**
 * A month named after a preposition, as the language needs it there: "November" in "vs November",
 * "ноября" in "против ноября" (the genitive, which Intl writes in a day-and-month date).
 */
export function formatComparedMonth(month: Month, locale: string): string {
  const date = monthStart(month);
  if (locale !== "ru") {
    return dateFormat(locale, { month: "long" }).format(date);
  }
  return dateFormat("ru", { day: "numeric", month: "long" })
    .format(date)
    .replaceAll(/[\d\s]+/g, "");
}

/** "6 Sept", or "6 Sept 2025" outside this year: a date in a crowded row. */
export function formatShortDate(date: string, locale: string, now: Date = new Date()): string {
  const day = dateOf(date);
  return dateFormat(locale, {
    day: "numeric",
    month: "short",
    year: day.getFullYear() === now.getFullYear() ? undefined : "numeric",
  }).format(day);
}

/**
 * Days from `first` to `last`, both inclusive, as a crowded label writes them: "1–5 Nov", "28 Nov –
 * 2 Dec", with the year when `first` is not in `now`'s year ("1–5 Dec 2025").
 */
export function formatDayRange(
  first: string,
  last: string,
  locale: string,
  now: Date = new Date(),
): string {
  const from = dateOf(first);
  return dateFormat(locale, {
    day: "numeric",
    month: "short",
    year: from.getFullYear() === now.getFullYear() ? undefined : "numeric",
  }).formatRange(from, dateOf(last));
}

/** Months from `first` to `last` by their short names: "Sep–Nov", "сент.–нояб."; one month alone. */
export function formatMonthRange(first: Month, last: Month, locale: string): string {
  return dateFormat(locale, { month: "short" }).formatRange(monthStart(first), monthStart(last));
}
