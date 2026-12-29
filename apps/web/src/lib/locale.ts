import { createAtom } from "@tanstack/react-store";

import { getLocale, setLocale } from "#/shared/i18n/runtime.js";
import type { Locale } from "#/shared/i18n/runtime.js";

// Paraglide resolves the locale on every message call but announces no change. This atom is the
// copy React can subscribe to. The root route keys the route tree on it, so a switch re-renders
// every message.
export const localeAtom = createAtom<Locale>(getLocale());

export function changeLocale(locale: Locale) {
  // Stores the choice in a cookie. `reload: false` keeps the page, and with it any unsaved
  // work, instead of Paraglide's default full reload.
  void setLocale(locale, { reload: false });
  localeAtom.set(locale);
}
