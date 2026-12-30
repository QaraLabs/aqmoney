import { readFileSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";
import { z } from "zod/mini";

import { locales } from "@aqmoney/core/shared/i18n/runtime.js";

const manifest = z.looseObject({
  id: z.string(),
  lang: z.string(),
  icons: z.array(z.unknown()),
  shortcuts: z.array(z.looseObject({ name: z.string(), url: z.string() })),
});
const read = (locale: string) =>
  manifest.parse(
    JSON.parse(
      readFileSync(
        new URL(
          `../../public/manifest${locale === "en" ? "" : `.${locale}`}.webmanifest`,
          import.meta.url,
        ),
        "utf8",
      ),
    ),
  );

describe("web app manifests", () => {
  const base = read("en");
  it.each(locales)("%s: its own language, the same app as the English one", (locale) => {
    const own = read(locale);
    expect(own.lang).toBe(locale);
    expect(own.id).toBe(base.id);
    expect(own.icons).toEqual(base.icons);
    expect(own.shortcuts.map((s) => s.url)).toEqual(base.shortcuts.map((s) => s.url));
  });
});
