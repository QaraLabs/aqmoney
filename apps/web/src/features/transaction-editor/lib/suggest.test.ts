import { describe, expect, it } from "vite-plus/test";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { toUnits } from "#/lib/money.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import { buildTransaction, type Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { payeeFit, payeeScores, suggestCategories, type SuggestionContext } from "./suggest";

const d = demoDiff(new Date(2026, 10, 18));
const instruments = new Map((d.instrument ?? []).map((i) => [i.id, i]));
const all = d.account ?? [];
const tags = (d.tag ?? []).map((t) => (t.id === demoIds.tag.gifts ? { ...t, archive: true } : t));
const ledger: Ledger = {
  user: (d.user ?? [])[0]!,
  users: d.user ?? [],
  enteredBy: () => undefined,
  currency: demoIds.instrument.KZT,
  instruments,
  accounts: all.filter((a) => !a.archive),
  accountsById: new Map(all.map((a) => [a.id, a])),
  tags,
  tagsById: new Map(tags.map((t) => [t.id, t])),
  merchants: d.merchant ?? [],
  merchantsById: new Map((d.merchant ?? []).map((m) => [m.id, m])),
  currencyOf: (id) => instruments.get(id) ?? { shortTitle: "?" },
};
const { KZT } = demoIds.instrument;
const T = demoIds.tag;
const card = ledger.accountsById.get(demoIds.account.card)!;
const today = new Date(2026, 10, 18);

let next = 0;
function row(
  category: string,
  amount: number,
  date: string,
  extra: { merchant?: string; payee?: string; kind?: "expense" | "income" } = {},
): Transaction {
  next += 1;
  return buildTransaction(
    {
      kind: extra.kind ?? "expense",
      account: card,
      amount: { units: toUnits(amount), instrument: KZT },
      tags: [category],
      date,
      merchant: extra.merchant ?? null,
      payee: extra.payee ?? null,
    },
    {
      user: ledger.user.id,
      now: 0,
      id: `00000000-0000-4000-8000-${String(next).padStart(12, "0")}`,
    },
  );
}

const expense = (over: Partial<SuggestionContext> = {}): SuggestionContext => ({
  kind: "expense",
  amount: null,
  payee: "",
  today,
  ...over,
});
const kzt = (amount: number) => ({ units: toUnits(amount), instrument: KZT });

describe("suggestCategories", () => {
  const history = [
    row(T.groceries, 12000, "2026-11-17"),
    row(T.groceries, 9000, "2026-11-10"),
    row(T.groceries, 15000, "2026-11-03"),
    row(T.coffee, 1500, "2026-11-16"),
    row(T.coffee, 1800, "2026-11-12"),
    row(T.taxi, 2500, "2026-11-15", { merchant: demoIds.merchant.yandexGo }),
    row(T.salary, 650000, "2026-11-05", { kind: "income" }),
  ];

  it("leads with the categories used most, for the kind only", () => {
    expect(suggestCategories(history, ledger, expense(), 3)).toEqual([
      T.groceries,
      T.coffee,
      T.taxi,
    ]);
    expect(suggestCategories(history, ledger, expense({ kind: "income" }), 3)).toEqual([T.salary]);
  });

  it("moves the categories of similar amounts up as one is typed", () => {
    expect(suggestCategories(history, ledger, expense({ amount: kzt(1600) }), 1)).toEqual([
      T.coffee,
    ]);
    expect(suggestCategories(history, ledger, expense({ amount: kzt(11000) }), 1)).toEqual([
      T.groceries,
    ]);
  });

  it("puts the payee's usual category first", () => {
    const yandex = `merchant:${demoIds.merchant.yandexGo}`;
    expect(suggestCategories(history, ledger, expense({ payee: yandex }), 1)).toEqual([T.taxi]);
  });

  it("reads a payee that is half typed or worded differently as the same place", () => {
    const rows = [
      row(T.cafe, 3000, "2026-11-17", { payee: "Magnum Cash&Carry Almaty" }),
      // far more rows elsewhere do not outweigh the one that reads like the typed payee
      ...Array.from({ length: 20 }, (_, i) =>
        row(T.groceries, 3000, `2026-11-${String(i + 1).padStart(2, "0")}`, {
          payee: "Other Shop",
        }),
      ),
    ];
    for (const typed of ["payee:mag", "payee:Magnum", "payee:Magnum Cash Carry Astana"]) {
      expect(suggestCategories(rows, ledger, expense({ payee: typed }), 1)).toEqual([T.cafe]);
    }
    // an exact name still beats a related one
    const both = [...rows, row(T.coffee, 500, "2026-11-17", { payee: "Magnum" })];
    expect(suggestCategories(both, ledger, expense({ payee: "payee:Magnum" }), 1)).toEqual([
      T.coffee,
    ]);
  });

  it("lets a habit fade with age", () => {
    const old = [
      row(T.cafe, 5000, "2025-06-01"),
      row(T.cafe, 5000, "2025-06-02"),
      row(T.cafe, 5000, "2025-06-03"),
      row(T.shopping, 5000, "2026-11-17"),
    ];
    expect(suggestCategories(old, ledger, expense(), 1)).toEqual([T.shopping]);
  });

  it("leaves out deleted rows and archived categories", () => {
    const rows = [
      { ...row(T.cafe, 100, "2026-11-17"), deleted: true },
      row(T.gifts, 100, "2026-11-17"),
    ];
    expect(suggestCategories(rows, ledger, expense(), 3)).toEqual([]);
  });
});

describe("payee suggestions", () => {
  it("favors payees recently used with the selected category and ignores future transactions", () => {
    const coffee = demoIds.merchant.yandexGo;
    const grocery = "grocery";
    const rows = [
      row(T.groceries, 1000, "2026-11-17", { merchant: grocery }),
      row(T.coffee, 1000, "2026-11-17", { merchant: coffee }),
      row(T.coffee, 1000, "2026-12-17", { merchant: "future" }),
    ];
    const scores = payeeScores(rows, ledger, expense({ account: card.id }), T.coffee);
    expect(scores.get(coffee)).toBeGreaterThan(scores.get(grocery) ?? 0);
    expect(scores.has("future")).toBe(false);
  });
});

describe("payeeFit", () => {
  it("tells the same, a related and an unrelated payee apart", () => {
    expect(payeeFit("magnum", "magnum")).toBe(2);
    expect(payeeFit("mag", "magnum cash carry")).toBe(1);
    expect(payeeFit("magnum cash carry almaty", "magnum")).toBe(1);
    expect(payeeFit("magnum club", "magnum cash")).toBe(1);
    expect(payeeFit("m", "magnum")).toBe(0);
    expect(payeeFit("star", "starbucks")).toBe(1);
    expect(payeeFit("ma", "arman")).toBe(0);
    expect(payeeFit("", "magnum")).toBe(0);
  });
});

describe("places for a category", () => {
  it("puts the places used in the category first, however much the others are used elsewhere", () => {
    const rows = [
      ...Array.from({ length: 30 }, (_, i) =>
        row(T.groceries, 1000, `2026-11-${String(i + 1).padStart(2, "0")}`, { merchant: "big" }),
      ),
      row(T.coffee, 1000, "2026-11-01", { merchant: "small" }),
    ];
    const scores = payeeScores(rows, ledger, expense(), T.coffee);
    expect(scores.get("small")).toBeGreaterThan(scores.get("big") ?? 0);
    // with no category the most used leads
    const plain = payeeScores(rows, ledger, expense(), undefined);
    expect(plain.get("big")).toBeGreaterThan(plain.get("small") ?? 0);
  });

  it("counts a row that only has the payee's name for the payee record of that name", () => {
    const merchant = ledger.merchants[0]!;
    const rows = [row(T.coffee, 1000, "2026-11-17", { payee: merchant.title })];
    expect(payeeScores(rows, ledger, expense(), T.coffee).get(merchant.id)).toBeGreaterThan(0);
  });
});
