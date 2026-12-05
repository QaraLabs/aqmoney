import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import {
  applySuggestion,
  includedValues,
  matchesQuery,
  narrowsToUncategorised,
  parseQuery,
  suggest,
  tokenAt,
  tokenize,
  toggleUncategorised,
  withIncluded,
} from "./transaction-query.ts";

const d = demoDiff(new Date(2026, 10, 18));
const lookups = {
  tagsById: new Map((d.tag ?? []).map((t) => [t.id, t])),
  accountsById: new Map((d.account ?? []).map((a) => [a.id, a])),
  merchantsById: new Map((d.merchant ?? []).map((m) => [m.id, m])),
};
const base = d.transaction?.[0];
if (!base) throw new Error("fixture changed");
const groceries: Transaction = {
  ...base,
  date: "2026-01-14",
  incomeAccount: demoIds.account.card,
  outcomeAccount: demoIds.account.card,
  income: 0,
  outcome: 31240.5,
  tag: [demoIds.tag.groceries],
  merchant: demoIds.merchant.magnum,
  payee: "Magnum",
  comment: "Ёлка на праздник",
};
const card = lookups.accountsById.get(demoIds.account.card)?.title ?? "";
const category = lookups.tagsById.get(demoIds.tag.groceries);
const parent = lookups.tagsById.get(category?.parent ?? "")?.title ?? "";

const matches = (query: string) => matchesQuery(groceries, parseQuery(query), lookups);

describe("free words", () => {
  it("match payee, category, its parent, account and comment, every word", () => {
    expect(matches("magn")).toBe(true);
    expect(matches("groceries")).toBe(true);
    expect(matches("food")).toBe(true);
    expect(matches("kaspi magnum")).toBe(true);
    expect(matches("елка")).toBe(true);
    expect(matches("magnum taxi")).toBe(false);
  });

  it("match the start of an amount however it is typed", () => {
    expect(matches("31240")).toBe(true);
    expect(matches("31 240")).toBe(true);
    expect(matches("31240,5")).toBe(true);
    expect(matches("3124")).toBe(true);
    expect(matches("1240")).toBe(false);
  });

  it("combine with an amount: every word in the text, every number at an amount's start", () => {
    expect(matches("magnum 31240")).toBe(true);
    expect(matches("groceries kaspi 31 240")).toBe(true);
    expect(matches("magnum 1240")).toBe(false);
    expect(matches("taxi 31240")).toBe(false);
  });

  it("let everything through an empty query", () => {
    expect(matches("  ")).toBe(true);
  });
});

describe("qualifiers", () => {
  it("match a field by its whole name, a category by its parent too", () => {
    expect(matches(`account:"${card}"`)).toBe(true);
    expect(matches(`account:${card.slice(0, 2)}`)).toBe(false);
    expect(matches(`category:"${category?.title ?? ""}"`)).toBe(true);
    expect(matches(`category:"${parent}"`)).toBe(true);
    expect(matches("payee:magnum")).toBe(true);
    expect(matches("type:expense")).toBe(true);
    expect(matches("type:income")).toBe(false);
  });

  it("take alternatives within a key and every key together", () => {
    expect(matches("type:income type:expense")).toBe(true);
    expect(matches("type:expense payee:magnum")).toBe(true);
    expect(matches("type:expense payee:small")).toBe(false);
    expect(matches("type:expense magnum")).toBe(true);
  });

  it("exclude with a leading minus", () => {
    expect(matches("-payee:magnum")).toBe(false);
    expect(matches("-type:income")).toBe(true);
  });

  it("compare amounts in the row's currency", () => {
    expect(matches("amount:>30000")).toBe(true);
    expect(matches("amount:<30000")).toBe(false);
    expect(matches("amount:31240,5")).toBe(true);
    expect(matches("amount:30000..32000")).toBe(true);
    expect(matches("amount:..30000")).toBe(false);
    expect(matches("amount:abc")).toBe(false);
  });

  it("compare dates by the day, month or year named", () => {
    expect(matches("date:2026-01-14")).toBe(true);
    expect(matches("date:2026-01")).toBe(true);
    expect(matches("date:2026")).toBe(true);
    expect(matches("date:>2026-01")).toBe(false);
    expect(matches("date:>=2026-01-14")).toBe(true);
    expect(matches("date:2026-01-15..")).toBe(false);
  });

  it("find refunds, income in an expense category, and rows with a receipt", () => {
    const refund = { ...groceries, income: 5000, outcome: 0 };
    const salary = { ...refund, tag: [demoIds.tag.salary] };
    const is = (t: Transaction, query: string) => matchesQuery(t, parseQuery(query), lookups);
    expect(is(refund, "is:refund")).toBe(true);
    expect(is(salary, "is:refund")).toBe(false);
    expect(matches("is:refund")).toBe(false);
    expect(matches("has:receipt")).toBe(false);
    expect(is({ ...groceries, qrCode: "t=20260114T1200&s=31240.50" }, "has:receipt")).toBe(true);
    expect(matches("is:anything")).toBe(false);
  });

  it("narrow nothing while the value is still to come; an unknown key is a word", () => {
    expect(matches("account:")).toBe(true);
    expect(parseQuery("foo:bar")).toEqual({ terms: [], words: ["foo:bar"] });
  });
});

describe("category:none", () => {
  const uncategorised = { ...groceries, tag: null };
  const none = (t: Transaction, query = "category:none") =>
    matchesQuery(t, parseQuery(query), lookups);

  it("takes an expense or income with no category, or a deleted one", () => {
    expect(none(uncategorised)).toBe(true);
    expect(none({ ...uncategorised, income: 500, outcome: 0 })).toBe(true);
    expect(none({ ...groceries, tag: ["deleted-category"] })).toBe(true);
    expect(none(groceries)).toBe(false);
    expect(none(groceries, "-category:none")).toBe(true);
  });

  it("never takes a transfer or a debt", () => {
    const transfer = {
      ...uncategorised,
      incomeAccount: demoIds.account.wallet,
      income: 31240.5,
    };
    expect(none(transfer)).toBe(false);
    expect(none({ ...uncategorised, incomeAccount: demoIds.account.debt })).toBe(false);
  });

  it("goes in and out of a query as the chip toggles it", () => {
    expect(toggleUncategorised("kaspi", true)).toBe("kaspi category:none");
    expect(toggleUncategorised("", true)).toBe("category:none");
    expect(narrowsToUncategorised(parseQuery("kaspi category:None"))).toBe(true);
    expect(narrowsToUncategorised(parseQuery("-category:none"))).toBe(false);
    expect(toggleUncategorised("category:none kaspi -category:none", false)).toBe(
      "kaspi -category:none",
    );
describe("the filter panel's edits", () => {
  it("read the values a key includes, not the excluded ones", () => {
    expect(includedValues('kaspi type:expense -type:debt account:"Kaspi Gold"', "type")).toEqual([
      "expense",
    ]);
    expect(includedValues('account:"Kaspi Gold" account:Halyk', "account")).toEqual([
      "Kaspi Gold",
      "Halyk",
    ]);
  });

  it("write a key's values where the first one was, keeping words and exclusions", () => {
    const query = "coffee type:expense -payee:Wolt type:income date:2026-01";
    expect(withIncluded(query, "type", ["debt"])).toBe("coffee type:debt -payee:Wolt date:2026-01");
    expect(withIncluded(query, "type", [])).toBe("coffee -payee:Wolt date:2026-01");
    expect(withIncluded("coffee", "category", ["Eating out", "Taxi"])).toBe(
      'coffee category:"Eating out" category:Taxi',
    );
    expect(withIncluded("", "has", ["receipt"])).toBe("has:receipt");
  });
});

describe("suggestions", () => {
  it("keep a quoted value one token", () => {
    expect(tokenize('category:"Eating out" kaspi').map((t) => t.text)).toEqual([
      'category:"Eating out"',
      "kaspi",
    ]);
  });

  it("offer the keys a token could start, then the values of its key", () => {
    const candidates = { account: [card], category: ["Eating out", "Taxi"], payee: [] };
    expect(suggest(tokenAt("", 0), candidates).map((s) => s.kind)).toHaveLength(8);
    expect(suggest(tokenAt("ca", 2), candidates)).toEqual([{ kind: "key", key: "category" }]);
    expect(suggest(tokenAt("category:eat", 12), candidates)).toEqual([
      { kind: "value", key: "category", value: "Eating out" },
    ]);
    expect(suggest(tokenAt("amount:", 7), candidates)).toEqual([]);
    expect(suggest(tokenAt("is:", 3), candidates)).toEqual([
      { kind: "value", key: "is", value: "refund" },
    ]);
  });

  it("put a suggestion in place of its token, quoting a value with a space", () => {
    const query = "kaspi -cat";
    expect(applySuggestion(query, tokenAt(query, 10), { kind: "key", key: "category" })).toEqual({
      query: "kaspi -category:",
      caret: 16,
    });
    const typed = "category:eat kaspi";
    expect(
      applySuggestion(typed, tokenAt(typed, 12), {
        kind: "value",
        key: "category",
        value: "Eating out",
      }),
    ).toEqual({ query: 'category:"Eating out" kaspi', caret: 22 });
  });
});
