import { dateFormat, missingKazakh, numberLocale } from "./intl.ts";

// Short forms for chart axes, where an exact amount would crowd the labels. The exact figure is in
// the tooltip; an axis label only places the grid.

/**
 * A magnitude in a few characters in the reader's language: 8.4M, 450K; 8,4 млн, 450 тыс. Up to
 * four significant digits, so the round ticks of a narrow range stay apart (2.75M beside 2.8M, not
 * 2.8M twice) while a wide one still reads 1.5M.
 */
export function formatCompact(value: number, locale: string): string {
  const text = new Intl.NumberFormat(numberLocale(locale), {
    notation: "compact",
    maximumSignificantDigits: 4,
  })
    .format(value)
    .replace("-", "−");
  // Russian writes thousands with its own word
  return missingKazakh(locale) ? text.replace("тыс.", "мың") : text;
}

const dayFormats = new Map<string, ReturnType<typeof dateFormat>>();

/**
 * A chart date (UTC midnight of a calendar day) as an axis label: the short month name for a span
 * of months ("Mar", "мар."), the day and month for a span of weeks ("14 Mar").
 */
export function formatAxisDate(date: Date, locale: string, unit: "day" | "month"): string {
  const key = `${locale}|${unit}`;
  let format = dayFormats.get(key);
  if (!format) {
    format = dateFormat(locale, {
      timeZone: "UTC",
      ...(unit === "month" ? { month: "short" } : { day: "numeric", month: "short" }),
    });
    dayFormats.set(key, format);
  }
  return format.format(date);
}
