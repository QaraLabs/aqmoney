import { readFileSync } from "node:fs";

import { expect, it } from "vite-plus/test";

import { baseLocale, locales } from "#/shared/i18n/runtime.js";

import { privacyPage } from "./repository.ts";

const page = readFileSync(new URL("../../../../PRIVACY.md", import.meta.url), "utf8");

/** What the page is made of in one language: its headings, list items and table rows, in order. */
function shapeOf(locale: (typeof locales)[number]) {
  const anchor = decodeURIComponent(new URL(privacyPage(locale)).hash.slice(1));
  const section = page.split(/^## /m).find((text) => text.toLowerCase().startsWith(anchor));
  return section?.split("\n").flatMap((line) => line.match(/^(#+|-|\|)/)?.[0] ?? []);
}

it.each(locales)("the privacy page in %s says all that the English one does", (locale) => {
  expect(shapeOf(locale)).not.toHaveLength(0);
  expect(shapeOf(locale)).toEqual(shapeOf(baseLocale));
});
