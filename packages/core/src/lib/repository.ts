import { getLocale } from "#/shared/i18n/runtime.js";
import type { Locale } from "#/shared/i18n/runtime.js";

export const REPOSITORY = "https://github.com/QaraLabs/aqmoney";

/** The headings of PRIVACY.md, one per language. */
const SECTIONS: Record<Locale, string> = { en: "english", ru: "русский", kk: "қазақша" };

/** What is kept, who sees it and how to erase it: PRIVACY.md, at the reader's language. */
export const privacyPage = (locale: Locale = getLocale()) =>
  `${REPOSITORY}/blob/main/PRIVACY.md#${encodeURIComponent(SECTIONS[locale])}`;
