import { qaraAqsha } from "@aqmoney/core/lib/device-preferences.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

export function appName(qara: boolean) {
  return qara ? m.app_name_qara() : m.app_name();
}

/**
 * A page's title, for the tab and for the browser's history list: what is open, then the screen,
 * then the state that tells two entries of it apart (the month, the period), then the app's name.
 * "Transactions · December 2026 · AqMoney". Parts that do not apply are left out.
 */
export function documentTitle(...parts: Array<string | false | undefined>): string {
  return [...parts, appName(qaraAqsha.atom.get())].filter(Boolean).join(" · ");
}
