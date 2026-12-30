import { getLocales } from "expo-localization";

import {
  isLocale,
  overwriteGetLocale,
  overwriteSetLocale,
} from "@aqmoney/core/shared/i18n/runtime.js";
import type { Locale } from "@aqmoney/core/shared/i18n/runtime.js";

const KEY = "locale";

const deviceLocale = (): Locale =>
  getLocales()
    .map(({ languageCode }) => languageCode)
    .find((code) => isLocale(code)) ?? "en";

let picked: Locale | undefined;

export const localePicked = () => picked !== undefined;

/** The reader's choice, then the phone's languages, then English. */
export function installLocale() {
  const stored = localStorage.getItem(KEY);
  picked = isLocale(stored) ? stored : undefined;
  let current = picked ?? deviceLocale();
  overwriteGetLocale(() => current);
  overwriteSetLocale((next) => {
    picked = next;
    current = next;
    localStorage.setItem(KEY, next);
  });
}
