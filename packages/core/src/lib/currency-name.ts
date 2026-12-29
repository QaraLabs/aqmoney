import { kazakhCurrencyNames } from "#/lib/currency-names-kk.ts";
import { missingKazakh } from "#/lib/intl.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import type { Locale } from "#/shared/i18n/runtime.js";

const currencyNames = new Map<Locale, Intl.DisplayNames>();

/** Standard currency names follow the UI language. The source names other instruments. */
export function currencyName(
  { shortTitle, title }: Pick<Instrument, "shortTitle" | "title">,
  locale: Locale,
) {
  if (!/^[a-z]{3}$/i.test(shortTitle)) {
    return title;
  }
  let names = currencyNames.get(locale);
  if (!names) {
    names = new Intl.DisplayNames(locale, { type: "currency", fallback: "none" });
    currencyNames.set(locale, names);
  }
  // CLDR writes "казахский тенге"; in Russian it is "казахстанский теңге".
  if (missingKazakh(locale)) {
    return kazakhCurrencyNames.get(shortTitle.toUpperCase()) ?? title;
  }
  if (locale === "ru" && shortTitle.toUpperCase() === "KZT") {
    return "казахстанский теңге";
  }
  return names.of(shortTitle) ?? title;
}
