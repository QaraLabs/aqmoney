import { missingKazakh, numberLocale } from "./intl.ts";

/**
 * A ratio as a whole percent in the reader's language: 0.25 → "25%", "25 %". A negative ratio
 * takes the typographic minus (U+2212) that every other negative number in the app uses, where
 * `Intl` writes a hyphen.
 */
export function formatPercent(ratio: number, locale: string, digits = 0): string {
  const text = new Intl.NumberFormat(numberLocale(locale), {
    style: "percent",
    maximumFractionDigits: digits,
  })
    .format(ratio)
    .replace("-", "−");
  // Russian sets the sign apart, Kazakh does not
  return missingKazakh(locale) ? text.replace(/\s%/, "%") : text;
}

/**
 * A relative change with its sign: 0.04 → "+4%", −0.86 → "−86%" (U+2212), 0 → "0%". `digits` keeps
 * fractions of a percent, for an exchange rate's move (0.025 → "+2.5%").
 */
export function formatChange(ratio: number, locale: string, digits = 0): string {
  const text = formatPercent(Math.abs(ratio), locale, digits);
  const rounded = Math.round(Math.abs(ratio) * 100 * 10 ** digits);
  return rounded === 0 ? text : `${ratio > 0 ? "+" : "−"}${text}`;
}
