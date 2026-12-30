import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { matchesSearch } from "./transaction-query.ts";

const d = demoDiff(new Date(2026, 10, 18));
const lookups = {
  tagsById: new Map((d.tag ?? []).map((t) => [t.id, t])),
  accountsById: new Map((d.account ?? []).map((a) => [a.id, a])),
  merchantsById: new Map((d.merchant ?? []).map((m) => [m.id, m])),
};
const base = d.transaction?.[0];
if (!base) {
  throw new Error("fixture changed");
}
const groceries: Transaction = {
  ...base,
  date: "2026-01-14",
  incomeAccount: demoIds.account.card,
  outcomeAccount: demoIds.account.card,
  income: 0,
  outcome: 31_240.5,
  tag: [demoIds.tag.groceries],
  merchant: demoIds.merchant.magnum,
  payee: "Magnum",
  comment: "Ёлка на праздник",
};

const matches = (query: string) => matchesSearch(groceries, query, lookups);

describe("the search", () => {
  it("matches payee, category, its parent, account and comment, every word", () => {
    expect(matches("magn")).toBe(true);
    expect(matches("groceries")).toBe(true);
    expect(matches("food")).toBe(true);
    expect(matches("kaspi magnum")).toBe(true);
    expect(matches("елка")).toBe(true);
    expect(matches("magnum taxi")).toBe(false);
  });

  it("matches the start of an amount however it is typed", () => {
    expect(matches("31240")).toBe(true);
    expect(matches("31 240")).toBe(true);
    expect(matches("31240,5")).toBe(true);
    expect(matches("3124")).toBe(true);
    expect(matches("1240")).toBe(false);
  });

  it("combines words with an amount", () => {
    expect(matches("magnum 31240")).toBe(true);
    expect(matches("groceries kaspi 31 240")).toBe(true);
    expect(matches("magnum 1240")).toBe(false);
  });

  it("lets everything through when empty", () => {
    expect(matches("  ")).toBe(true);
  });
});
