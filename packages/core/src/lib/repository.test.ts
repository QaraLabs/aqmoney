import { readFileSync } from "node:fs";

import { expect, it } from "vite-plus/test";

import { baseLocale, locales } from "#/shared/i18n/runtime.js";

import { privacyPage, REPOSITORY } from "./repository.ts";

/** What a page is made of: its headings, list items and table rows, in order. */
function shapeOf(locale: (typeof locales)[number]) {
  const file = privacyPage(locale).replace(`${REPOSITORY}/blob/main/`, "../../../../");
  const lines = readFileSync(new URL(file, import.meta.url), "utf8").split("\n");
  return lines.flatMap((line) => line.match(/^(#+|-|\|)/)?.[0] ?? []);
}

it.each(locales)("the privacy page in %s says all that the English one does", (locale) => {
  expect(shapeOf(locale)).toEqual(shapeOf(baseLocale));
});
