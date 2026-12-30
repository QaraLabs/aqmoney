import { describe, expect, test } from "vite-plus/test";

import { formatMoney, money } from "./money.ts";
import type { CurrencyFormat } from "./money.ts";

// The Currency format setting: each explicit format writes the same amount its own way, whatever
// the reader's language, and keeps DESIGN.md's rules on signs and whole amounts.

const KZT = { shortTitle: "KZT" };
const USDT = { shortTitle: "USDT" };
const NBSP = " ";
const at = (amount: number) => money(amount, 10_543);
const write = (amount: number, format: CurrencyFormat, currency = KZT, locale = "en") =>
  formatMoney(at(amount), currency, locale, { format });

describe("currency formats", () => {
  test.each([
    ["auto", `123${NBSP}456.78${NBSP}₸`],
    ["apostrophe", `₸${NBSP}123'456.78`],
    ["dot-comma", `123.456,78${NBSP}₸`],
    ["indian", "₸1,23,456.78"],
    ["comma-point", "₸123,456.78"],
    ["space-comma", `123${NBSP}456,78${NBSP}₸`],
  ] as const)("%s writes 123456.78 as %s", (format, expected) => {
    expect(write(123_456.78, format)).toBe(expected);
  });

  test("an explicit format ignores the language", () => {
    expect(write(123_456.78, "comma-point", KZT, "ru")).toBe("₸123,456.78");
    expect(write(123_456.78, "auto", KZT, "ru")).toBe(`123${NBSP}456,78${NBSP}₸`);
  });

  test("a negative amount leads with the minus sign, before the currency", () => {
    expect(write(-1_234_567.5, "indian")).toBe("−₸12,34,567.50");
    expect(write(-1_234_567.5, "dot-comma")).toBe(`−1.234.567,50${NBSP}₸`);
  });

  test("income keeps its plus sign", () => {
    expect(formatMoney(at(500), KZT, "en", { format: "apostrophe", sign: "always" })).toBe(
      `+₸${NBSP}500`,
    );
  });

  test("a whole amount has no minor units", () => {
    expect(write(37_300, "comma-point")).toBe("₸37,300");
    expect(write(0, "space-comma")).toBe(`0${NBSP}₸`);
    expect(write(999, "indian")).toBe("₸999");
  });

  test("a code that is not a currency sign keeps a space from the digits", () => {
    expect(write(61.4, "comma-point", USDT)).toBe(`USDT${NBSP}61.40`);
    expect(write(61.4, "dot-comma", USDT)).toBe(`61,40${NBSP}USDT`);
  });
});
