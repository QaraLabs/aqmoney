import { readFileSync } from "node:fs";

import { expect, it } from "vite-plus/test";
import { z } from "zod/mini";

import { baseLocale, locales } from "#/shared/i18n/runtime.js";

const catalog = z.record(z.string(), z.unknown());

function messageKeys(locale: (typeof locales)[number]) {
  const file = new URL(`../../messages/${locale}.json`, import.meta.url);
  const messages = catalog.parse(JSON.parse(readFileSync(file, "utf8")));
  return Object.keys(messages)
    .filter((key) => key !== "$schema")
    .sort();
}

it.each(locales.filter((locale) => locale !== baseLocale))(
  "%s translates every message in the source catalog",
  (locale) => {
    expect(messageKeys(locale)).toEqual(messageKeys(baseLocale));
  },
);
