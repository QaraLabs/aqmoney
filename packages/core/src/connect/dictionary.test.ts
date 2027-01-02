import { expect, it } from "vite-plus/test";

import { firstCurrency } from "./dictionary.ts";

const currency = (id: number, shortTitle: string) => ({
  id,
  shortTitle,
  title: shortTitle,
  symbol: shortTitle,
  rate: 1,
  changed: 1,
});
const dictionary = {
  instruments: new Map(
    [currency(398, "KZT"), currency(643, "RUB"), currency(840, "USD")].map((row) => [row.id, row]),
  ),
  countries: [{ id: 1, title: "Kazakhstan", currency: 398, domain: "kz" }],
};

it("offers the currency of the reader's country, else of their language", () => {
  expect(firstCurrency(dictionary, "ru", ["ru", "ru-KZ"])).toBe(398);
  expect(firstCurrency(dictionary, "ru", ["ru-Cyrl-KZ"])).toBe(398);
  expect(firstCurrency(dictionary, "ru", ["ru-RU"])).toBe(643);
  expect(firstCurrency(dictionary, "en", [])).toBe(840);
});
