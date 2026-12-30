import { describe, expect, it } from "vite-plus/test";

import { joinAccounts } from "#/shared/api/zenmoney/joined-accounts.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import {
  filterCounts,
  filtersOf,
  matchesFilters,
  onlyFilter,
  selectAccount,
  toggleAccount,
  soleAccount,
} from "./transaction-filters.ts";
import type { TransactionFilters } from "./transaction-filters.ts";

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
  incomeAccount: demoIds.account.card,
  outcomeAccount: demoIds.account.card,
  income: 0,
  outcome: 31_240.5,
  tag: [demoIds.tag.groceries],
  merchant: demoIds.merchant.magnum,
  payee: "Magnum",
};
const parent = lookups.tagsById.get(demoIds.tag.groceries)?.parent ?? "";

const matches = (filters: TransactionFilters, t: Transaction = groceries) =>
  matchesFilters(t, filters, lookups);

describe("filters", () => {
  it("let everything through when none is on", () => {
    expect(matches({})).toBe(true);
    expect(matches({ types: [], accounts: [] })).toBe(true);
  });

  it("take any of a filter's values and need every filter", () => {
    expect(matches({ types: ["income", "expense"] })).toBe(true);
    expect(matches({ types: ["income"] })).toBe(false);
    expect(matches({ types: ["expense"], payees: ["MAGNUM"] })).toBe(true);
    expect(matches({ types: ["expense"], payees: ["Small"] })).toBe(false);
  });

  it("find an account on either leg, and a category by itself or its parent", () => {
    expect(matches({ accounts: [demoIds.account.card] })).toBe(true);
    expect(matches({ accounts: [demoIds.account.wallet] })).toBe(false);
    expect(matches({ categories: [demoIds.tag.groceries] })).toBe(true);
    expect(matches({ categories: [parent] })).toBe(true);
    expect(matches({ categories: [demoIds.tag.taxi] })).toBe(false);
  });

  it("leave out an account on either leg, and a category with its subcategories", () => {
    const { card, wallet } = demoIds.account;
    const transfer = { ...groceries, tag: null, incomeAccount: wallet, income: 1 };
    expect(matches({ excludeAccounts: [wallet] })).toBe(true);
    expect(matches({ excludeAccounts: [wallet] }, transfer)).toBe(false);
    expect(matches({ excludeAccounts: [card] }, transfer)).toBe(false);
    expect(matches({ excludeCategories: [parent] })).toBe(false);
    expect(matches({ excludeCategories: [demoIds.tag.taxi] })).toBe(true);
    expect(matches({ excludeCategories: [parent] }, { ...groceries, tag: null })).toBe(true);
  });

  it("let an exclusion win over an inclusion", () => {
    expect(matches({ categories: [parent], excludeCategories: [demoIds.tag.groceries] })).toBe(
      false,
    );
    expect(
      matches({ accounts: [demoIds.account.card], excludeAccounts: [demoIds.account.card] }),
    ).toBe(false);
  });

  it("match nothing for an id the ledger does not have", () => {
    expect(matches({ accounts: ["gone"] })).toBe(false);
    expect(matches({ categories: ["gone"] })).toBe(false);
  });

  it("find refunds, rows with a receipt, and expenses or income with no category", () => {
    const refund = { ...groceries, income: 5000, outcome: 0 };
    expect(matches({ refunds: true }, refund)).toBe(true);
    expect(matches({ refunds: true }, { ...refund, tag: [demoIds.tag.salary] })).toBe(false);
    expect(matches({ refunds: true })).toBe(false);
    expect(matches({ receipts: true })).toBe(false);
    expect(matches({ receipts: true }, { ...groceries, qrCode: "t=20260114T1200" })).toBe(true);
    expect(matches({ uncategorised: true }, { ...groceries, tag: null })).toBe(true);
    expect(matches({ uncategorised: true }, { ...groceries, tag: ["deleted"] })).toBe(true);
    expect(matches({ uncategorised: true })).toBe(false);
    expect(matches({ inBalance: true }, groceries)).toBe(true);
    expect(
      matches(
        { inBalance: true },
        {
          ...groceries,
          outcomeAccount: demoIds.account.deposit,
          incomeAccount: demoIds.account.deposit,
        },
      ),
    ).toBe(false);
  });

  it("never count a transfer or a debt as uncategorised", () => {
    const transfer = { ...groceries, tag: null, incomeAccount: demoIds.account.wallet, income: 1 };
    expect(matches({ uncategorised: true }, transfer)).toBe(false);
    const debt = { ...transfer, incomeAccount: demoIds.account.debt };
    expect(matches({ uncategorised: true }, debt)).toBe(false);
  });
});

describe("a row's filters", () => {
  it("offer its payee, its category and its account, each taking the row", () => {
    const offered = filtersOf(groceries, { ...lookups, joined: new Map() });
    expect(offered.map((f) => [f.key, ...f.values])).toEqual([
      ["payees", "Magnum"],
      ["categories", demoIds.tag.groceries],
      ["accounts", demoIds.account.card],
    ]);
    for (const filter of offered) {
      expect(matches(onlyFilter(filter))).toBe(true);
    }
  });

  it("clear the search and every other filter", () => {
    expect(onlyFilter({ key: "accounts", values: ["a"] })).toMatchObject({
      q: undefined,
      types: undefined,
      refunds: undefined,
      accounts: ["a"],
    });
  });
});

describe("the accounts panel", () => {
  it("selects an account alone, and clears the one that already was", () => {
    expect(selectAccount({}, ["a"]).accounts).toEqual(["a"]);
    expect(selectAccount({ accounts: ["a", "b"] }, ["a"]).accounts).toEqual(["a"]);
    expect(selectAccount({ accounts: ["a"] }, ["a"]).accounts).toBeUndefined();
  });

  it("adds an account to the others with Shift, and takes it out again", () => {
    expect(toggleAccount({}, ["a"]).accounts).toEqual(["a"]);
    expect(toggleAccount({ accounts: ["a"] }, ["b"]).accounts).toEqual(["a", "b"]);
    expect(toggleAccount({ accounts: ["a", "b"] }, ["a"]).accounts).toEqual(["b"]);
    expect(toggleAccount({ accounts: ["a"] }, ["a"]).accounts).toBeUndefined();
    expect(toggleAccount({ accounts: ["a", "b"] }, ["b", "c"]).accounts).toEqual(["a", "b", "c"]);
    expect(toggleAccount({ accounts: ["a"], excludeAccounts: ["b", "c"] }, ["b"])).toEqual({
      accounts: ["a", "b"],
      excludeAccounts: ["c"],
    });
  });

  it("drops an exclusion of the account it selects and keeps the rest of the search", () => {
    expect(selectAccount({ categories: ["food"], excludeAccounts: ["a", "b"] }, ["a"])).toEqual({
      categories: ["food"],
      accounts: ["a"],
      excludeAccounts: ["b"],
    });
  });

  it("gives a new transaction the account only when it is the one selected", () => {
    const none = new Map();
    expect(soleAccount({ accounts: ["a"] }, none)).toBe("a");
    expect(soleAccount({ accounts: ["a", "b"] }, none)).toBeUndefined();
    expect(soleAccount({}, none)).toBeUndefined();
  });

  it("takes a joined account as one: selected whole, cleared whole, and new ones in its main currency", () => {
    const { freedomCard, usdCard } = demoIds.account;
    const joined = joinAccounts(lookups.accountsById.values());
    const ids = [freedomCard, usdCard];
    expect(selectAccount({}, ids).accounts).toEqual(ids);
    expect(selectAccount({ accounts: [usdCard, freedomCard] }, ids).accounts).toBeUndefined();
    expect(selectAccount({ accounts: [usdCard] }, ids).accounts).toEqual(ids);
    expect(soleAccount({ accounts: [usdCard, freedomCard] }, joined)).toBe(freedomCard);
    expect(soleAccount({ accounts: [usdCard] }, joined)).toBe(usdCard);
    expect(soleAccount({ accounts: [...ids, demoIds.account.card] }, joined)).toBeUndefined();
  });
});

describe("filterCounts", () => {
  it("counts the live transactions each filter opens", () => {
    const typed = { ...groceries, id: "typed", merchant: null, payee: "MAGNUM" };
    const all = [...(d.transaction ?? []), typed, { ...typed, id: "gone", deleted: true }];
    const counts = filterCounts(all, lookups);
    const opened = (filters: TransactionFilters) =>
      all.filter((t) => !t.deleted && matches(filters, t)).length;
    for (const id of lookups.tagsById.keys()) {
      expect(counts.category(id)).toBe(opened({ categories: [id] }));
    }
    for (const { title } of lookups.merchantsById.values()) {
      expect(counts.payee(title)).toBe(opened({ payees: [title] }));
    }
    expect(counts.category(parent)).toBeGreaterThan(counts.category(demoIds.tag.groceries));
  });
});
