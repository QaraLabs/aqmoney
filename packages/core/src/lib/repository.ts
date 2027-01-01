import { baseLocale, getLocale } from "#/shared/i18n/runtime.js";

export const REPOSITORY = "https://github.com/QaraLabs/aqmoney";

/** What is kept, who sees it and how to erase it: PRIVACY.md, in the reader's language. */
export const privacyPage = (locale = getLocale()) =>
  `${REPOSITORY}/blob/main/PRIVACY${locale === baseLocale ? "" : `.${locale}`}.md`;
