import { expect, test } from "vite-plus/test";

import { compactParts, numberParts, rangeText } from "./intl.ts";

const day = (text: string) => new Date(`${text}T12:00:00Z`);
// which spaces, and whether any stand around the dash, differs between ICU versions
const plain = (text: string) =>
  text.replaceAll(/[\u2009\u202f\u00a0]/g, " ").replaceAll(" – ", "–");

test.each([
  ["en-GB", "2026-03-03", "2026-03-09"],
  ["en-GB", "2026-03-30", "2026-04-04"],
  ["en-GB", "2025-12-30", "2026-01-04"],
  ["en-GB", "2026-03-03", "2026-03-03"],
  ["ru", "2026-03-03", "2026-03-09"],
  ["ru", "2026-03-30", "2026-04-04"],
  ["ru", "2025-12-30", "2026-01-04"],
  ["kk", "2026-03-03", "2026-03-09"],
  ["kk", "2026-03-30", "2026-04-04"],
])("%s writes %s to %s as Intl does", (locale, from, to) => {
  const format = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  expect(plain(rangeText(format.formatToParts(day(from)), format.formatToParts(day(to))))).toBe(
    plain(format.formatRange(day(from), day(to))),
  );
});

test.each([
  ["en", 8_400_000],
  ["en", 999.6],
  ["en", 12_345],
  ["ru", 450_000],
  ["ru", -1_250_000_000],
  ["kk", 999_999],
])("%s shortens %d as Intl does", (locale, value) => {
  const options = { maximumSignificantDigits: 4 };
  const { figure, unit } = compactParts(value, locale, 4);
  const intl = new Intl.NumberFormat(locale, { ...options, notation: "compact" }).format(value);
  expect(plain(new Intl.NumberFormat(locale, options).format(figure) + unit)).toBe(plain(intl));
});

test("cuts a number into the parts Intl names", () => {
  for (const [locale, decimal] of [
    ["en", "."],
    ["ru", ","],
  ] as const) {
    const format = new Intl.NumberFormat(locale, { minimumFractionDigits: 2 });
    expect(numberParts(format.format(-1_234_567.5), decimal)).toEqual(
      format.formatToParts(-1_234_567.5),
    );
  }
});
