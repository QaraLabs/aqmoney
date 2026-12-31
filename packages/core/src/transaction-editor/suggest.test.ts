import { describe, expect, it } from "vite-plus/test";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { toUnits } from "#/lib/money.ts";
import { joinAccounts } from "#/shared/api/zenmoney/joined-accounts.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import { buildTransaction } from "#/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import {
  frequentAccounts,
  offeredCategories,
  payeeFit,
  payeeScores,
  suggestCategories,
  suggestPayees,
  usualAccounts,
} from "./suggest.ts";
import type { PayeeSuggestionContext, SuggestionContext } from "./suggest.ts";

const d = demoDiff(new Date(2026, 10, 18));
const instruments = new Map((d.instrument ?? []).map((i) => [i.id, i]));
const all = d.account ?? [];
const tags = (d.tag ?? []).map((t) => (t.id === demoIds.tag.gifts ? { ...t, archive: true } : t));
const ledger: Ledger = {
  user: (d.user ?? [])[0],
  users: d.user ?? [],
  enteredBy: () => undefined,
  currency: demoIds.instrument.KZT,
  instruments,
  accounts: all.filter((a) => !a.archive),
  accountsById: new Map(all.map((a) => [a.id, a])),
  joined: joinAccounts(all),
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
    row(T.groceries, 12_000, "2026-11-17"),
    row(T.groceries, 9000, "2026-11-10"),
    row(T.groceries, 15_000, "2026-11-03"),
    row(T.coffee, 1500, "2026-11-16"),
    row(T.coffee, 1800, "2026-11-12"),
    row(T.taxi, 2500, "2026-11-15", { merchant: demoIds.merchant.yandexGo }),
    row(T.salary, 650_000, "2026-11-05", { kind: "income" }),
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
    expect(suggestCategories(history, ledger, expense({ amount: kzt(11_000) }), 1)).toEqual([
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

const day = (i: number) => `2026-11-${String((i % 17) + 1).padStart(2, "0")}`;

const lead = (rows: ReadonlyArray<Transaction>, context: SuggestionContext, of = ledger) =>
  suggestCategories(rows, of, context, 1)[0];

describe("a routine: the same amount on the same account", () => {
  const rides = [0, 1, 2].map((i) => row(T.taxi, 110, day(i)));
  const groceries = Array.from({ length: 24 }, (_, i) => row(T.groceries, 12_000, day(i)));
  const history = [...rides, ...groceries];
  const ride = expense({ amount: kzt(110), account: card.id });

  it("leads, however many unrelated rows there are", () => {
    expect(lead(history, ride)).toBe(T.taxi);
  });

  it("is neither another account's nor another amount's", () => {
    expect(lead(history, { ...ride, account: demoIds.account.wallet })).toBe(T.groceries);
    expect(lead(history, { ...ride, amount: kzt(110.01) })).toBe(T.groceries);
  });

  it("is never found through a conversion", () => {
    const usd = { units: toUnits(110), instrument: demoIds.instrument.USD };
    expect(lead(history, { ...ride, amount: usd })).toBe(T.groceries);
    // paid abroad, the amount as it was paid there counts
    const abroad = rides.map((t) => ({
      ...t,
      outcome: 52_000,
      opOutcome: 110,
      opOutcomeInstrument: demoIds.instrument.USD,
    }));
    expect(lead([...abroad, ...groceries], { ...ride, amount: usd })).toBe(T.taxi);
    expect(lead([...abroad, ...groceries], ride)).toBe(T.groceries);
  });

  it("gives way to a payee that says more", () => {
    const shop = row(T.cafe, 5000, "2026-11-16", { payee: "Magnum" });
    expect(lead([...history, shop], { ...ride, payee: "payee:Magnum" })).toBe(T.cafe);
    // a payee never seen says nothing
    expect(lead([...history, shop], { ...ride, payee: "payee:Zhuldyz" })).toBe(T.taxi);
  });

  it("takes two times and more than half of them", () => {
    expect(lead([...rides.slice(0, 1), ...groceries], ride)).toBe(T.groceries);
    const split = [row(T.coffee, 110, day(0)), row(T.cafe, 110, day(1)), row(T.cafe, 110, day(2))];
    expect(lead([...rides, ...split, ...groceries], ride)).toBe(T.groceries);
  });

  it("is never an archived category", () => {
    const tags = ledger.tags.map((t) => (t.id === T.taxi ? { ...t, archive: true } : t));
    const without = { ...ledger, tags, tagsById: new Map(tags.map((t) => [t.id, t])) };
    expect(lead(history, ride, without)).toBe(T.groceries);
  });
});

describe("offeredCategories", () => {
  it("offers the likeliest and keeps a chosen one where it is", () => {
    expect(offeredCategories(["a", "b", "c", "d"], [], 3)).toEqual(["a", "b", "c"]);
    expect(offeredCategories(["a", "b", "c", "d"], ["b"], 3)).toEqual(["a", "b", "c"]);
  });

  it("puts a chosen one that is not among them first, and never drops one", () => {
    expect(offeredCategories(["a", "b", "c", "d"], ["d"], 3)).toEqual(["d", "a", "b"]);
    expect(offeredCategories(["a", "b", "c"], ["c", "x"], 3)).toEqual(["x", "a", "c"]);
    expect(offeredCategories(["a", "b"], ["w", "x", "y", "z"], 3)).toEqual(["w", "x", "y", "z"]);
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
    const merchant = ledger.merchants[0];
    const rows = [row(T.coffee, 1000, "2026-11-17", { payee: merchant.title })];
    expect(payeeScores(rows, ledger, expense(), T.coffee).get(merchant.id)).toBeGreaterThan(0);
  });
});

const from = (account: string, t: Transaction): Transaction => ({
  ...t,
  outcomeAccount: account,
  incomeAccount: account,
});

describe("usualAccounts", () => {
  it("leads with the account most expenses were paid from, up to today", () => {
    const cash = demoIds.account.wallet;
    const rows = [
      row(T.coffee, 90_000, "2026-11-10"),
      from(cash, row(T.coffee, 100, "2026-11-11")),
      from(cash, row(T.coffee, 100, "2026-11-12")),
      row(T.coffee, 100, "2026-12-01"),
      { ...row(T.coffee, 100, "2026-11-12"), deleted: true },
    ];
    expect(usualAccounts(rows, ledger, "2026-11-18")).toEqual([cash, card.id]);
    // the same rows entered by another member of a shared account say nothing of this reader
    const others = rows.map((t) => ({ ...t, user: ledger.user.id + 1 }));
    expect(
      usualAccounts([...others, row(T.coffee, 100, "2026-11-12")], ledger, "2026-11-18"),
    ).toEqual([card.id]);
  });
});

describe("frequentAccounts", () => {
  const cash = demoIds.account.wallet;

  it("leads with the account a payee is usually paid from, ahead of one a category merely shares", () => {
    const rows = [
      row(T.coffee, 1000, "2026-11-10", { merchant: "m" }),
      row(T.coffee, 1000, "2026-11-11", { merchant: "m" }),
      from(cash, row(T.groceries, 1000, "2026-11-12")),
      from(cash, row(T.groceries, 1000, "2026-11-13")),
      from(cash, row(T.groceries, 1000, "2026-11-14")),
    ];
    const ctx = { kind: "expense" as const, today };
    expect(
      frequentAccounts(rows, ledger, ctx, { payee: "merchant:m", category: T.groceries }),
    ).toEqual([card.id, cash]);
    expect(frequentAccounts(rows, ledger, ctx, { payee: "", category: undefined })).toEqual([]);
  });
});

const payeeCtx = (over: Partial<PayeeSuggestionContext> = {}): PayeeSuggestionContext => ({
  kind: "expense",
  amount: null,
  today,
  ...over,
});

describe("suggestPayees", () => {
  const M = demoIds.merchant;
  const cash = demoIds.account.wallet;

  it("returns nothing before a category or amount is entered, or when history is empty", () => {
    const rows = [
      row(T.coffee, 1500, "2026-11-17", { merchant: M.coffeeBoom }),
      row(T.coffee, 1500, "2026-11-16", { merchant: M.coffeeBoom }),
    ];
    expect(suggestPayees(rows, ledger, payeeCtx(), 3)).toEqual([]);
    expect(suggestPayees(rows, ledger, payeeCtx({ account: card.id }), 3)).toEqual([]);
    expect(suggestPayees(rows, ledger, payeeCtx({ amount: kzt(0) }), 3)).toEqual([]);
    expect(
      suggestPayees([], ledger, payeeCtx({ category: T.coffee, amount: kzt(1500) }), 3),
    ).toEqual([]);
    expect(suggestPayees(rows, ledger, payeeCtx({ category: T.coffee }), 0)).toEqual([]);
  });

  it("ranks payees by matching category, frequency, and recency, ignoring wrong kind, deleted, and future rows", () => {
    const rows = [
      row(T.groceries, 12_000, "2026-11-17", { merchant: M.magnum }),
      row(T.groceries, 10_000, "2026-11-15", { merchant: M.magnum }),
      row(T.groceries, 9000, "2026-11-16", { merchant: M.small }),
      row(T.coffee, 1500, "2026-11-17", { merchant: M.coffeeBoom }),
      row(T.groceries, 12_000, "2026-11-17", { merchant: M.wolt, kind: "income" }),
      { ...row(T.groceries, 12_000, "2026-11-17", { merchant: M.helios }), deleted: true },
      row(T.groceries, 12_000, "2026-12-01", { merchant: M.kinopark }),
    ];
    expect(suggestPayees(rows, ledger, payeeCtx({ category: T.groceries }), 3)).toEqual([
      { value: `merchant:${M.magnum}`, label: "Magnum" },
      { value: `merchant:${M.small}`, label: "Small" },
    ]);
    // a category with no payee history never borrows payees from other categories
    expect(suggestPayees(rows, ledger, payeeCtx({ category: T.gifts }), 3)).toEqual([]);
    // income suggestions only read income history
    expect(
      suggestPayees(rows, ledger, payeeCtx({ kind: "income", category: T.groceries }), 3),
    ).toEqual([{ value: `merchant:${M.wolt}`, label: "Wolt" }]);
  });

  it("lets older habits fade with age", () => {
    const rows = [
      row(T.groceries, 10_000, "2026-01-10", { merchant: M.small }),
      row(T.groceries, 10_000, "2026-01-12", { merchant: M.small }),
      row(T.groceries, 10_000, "2026-01-14", { merchant: M.small }),
      row(T.groceries, 10_000, "2026-11-17", { merchant: M.magnum }),
    ];
    expect(suggestPayees(rows, ledger, payeeCtx({ category: T.groceries }), 1)).toEqual([
      { value: `merchant:${M.magnum}`, label: "Magnum" },
    ]);
  });

  it("re-ranks within a category by amount similarity", () => {
    const rows = [
      row(T.groceries, 20_000, "2026-11-17", { merchant: M.magnum }),
      row(T.groceries, 18_000, "2026-11-14", { merchant: M.magnum }),
      row(T.groceries, 3000, "2026-11-16", { merchant: M.small }),
    ];
    expect(
      suggestPayees(rows, ledger, payeeCtx({ category: T.groceries, amount: kzt(3200) }), 2).map(
        (p) => p.label,
      ),
    ).toEqual(["Small", "Magnum"]);
    expect(
      suggestPayees(rows, ledger, payeeCtx({ category: T.groceries, amount: kzt(19_000) }), 2).map(
        (p) => p.label,
      ),
    ).toEqual(["Magnum", "Small"]);
  });

  it("favors payees used on the selected account", () => {
    const rows = [
      row(T.groceries, 10_000, "2026-11-17", { merchant: M.magnum }),
      from(cash, row(T.groceries, 10_000, "2026-11-17", { merchant: M.small })),
    ];
    expect(
      suggestPayees(rows, ledger, payeeCtx({ category: T.groceries, account: cash }), 2).map(
        (p) => p.label,
      ),
    ).toEqual(["Small", "Magnum"]);
    expect(
      suggestPayees(rows, ledger, payeeCtx({ category: T.groceries, account: card.id }), 2).map(
        (p) => p.label,
      ),
    ).toEqual(["Magnum", "Small"]);
  });

  it("suggests from amount alone when amounts genuinely match, and leads with a routine", () => {
    const rows = [
      // many small coffee purchases must not drown out a monthly exact-amount membership
      ...Array.from({ length: 15 }, (_, i) =>
        row(T.coffee, 1200, day(i), { merchant: M.coffeeBoom }),
      ),
      row(T.sport, 25_000, "2026-10-02", { merchant: M.invictus }),
      row(T.sport, 25_000, "2026-11-02", { merchant: M.invictus }),
      row(T.utilities, 24_500, "2026-11-15", { merchant: M.alseco }),
      row(T.utilities, 24_800, "2026-11-16", { merchant: M.alseco }),
      row(T.utilities, 25_200, "2026-11-17", { merchant: M.alseco }),
    ];
    // exact routine on the same account beats even more frequent near-matches
    expect(
      suggestPayees(rows, ledger, payeeCtx({ amount: kzt(25_000), account: card.id }), 3).map(
        (p) => p.label,
      ),
    ).toEqual(["Invictus Fitness", "Alseco"]);
    // without the exact amount or on another account, Coffee Boom still never appears for 25 000
    expect(
      suggestPayees(rows, ledger, payeeCtx({ amount: kzt(25_000), account: cash }), 3).map(
        (p) => p.label,
      ),
    ).toEqual(["Alseco", "Invictus Fitness"]);
    // an amount with no similar history produces no bad guess
    expect(
      suggestPayees(rows, ledger, payeeCtx({ amount: kzt(500_000), account: card.id }), 3),
    ).toEqual([]);
  });

  it("does not treat an exact amount as a routine when most exact rows went elsewhere or had no payee", () => {
    const rows = [
      row(T.coffee, 1000, "2026-03-01", { merchant: M.coffeeBoom }),
      row(T.coffee, 1000, "2026-03-02", { merchant: M.coffeeBoom }),
      // four payee-less rows of the same exact amount mean Coffee Boom is not a majority routine
      row(T.taxi, 1000, "2026-11-10"),
      row(T.taxi, 1000, "2026-11-11"),
      row(T.taxi, 1000, "2026-11-12"),
      row(T.taxi, 1000, "2026-11-13"),
    ];
    expect(
      suggestPayees(rows, ledger, payeeCtx({ amount: kzt(1000), account: card.id }), 3),
    ).toEqual([]);
  });

  it("matches original-currency amounts without rate drift", () => {
    const eur = { units: toUnits(12), instrument: demoIds.instrument.EUR };
    const rows = [
      {
        ...row(T.cafe, 5940, "2026-11-15", { merchant: M.wolt }),
        opOutcome: 12,
        opOutcomeInstrument: demoIds.instrument.EUR,
      },
      {
        ...row(T.cafe, 5940, "2026-11-16", { merchant: M.wolt }),
        opOutcome: 12,
        opOutcomeInstrument: demoIds.instrument.EUR,
      },
    ];
    expect(suggestPayees(rows, ledger, payeeCtx({ amount: eur, account: card.id }), 1)).toEqual([
      { value: `merchant:${M.wolt}`, label: "Wolt" },
    ]);
  });

  it("includes plain-text payees, folds casing to the latest spelling, merges with known merchants, and skips deleted merchants", () => {
    const rows = [
      row(T.rent, 180_000, "2026-10-05", { payee: "landlord" }),
      row(T.rent, 180_000, "2026-11-05", { payee: "Landlord" }),
      // unlinked row whose payee matches a known merchant merges into that merchant record
      row(T.groceries, 8000, "2026-11-17", { payee: "magnum" }),
      // deleted merchant with no payee text is ignored
      row(T.groceries, 8000, "2026-11-17", { merchant: M.deletedShop }),
      // deleted merchant with payee text falls back to that text
      row(T.leisure, 4000, "2026-11-17", { merchant: M.deletedShop, payee: "Old Cinema" }),
    ];
    expect(suggestPayees(rows, ledger, payeeCtx({ category: T.rent }), 3)).toEqual([
      { value: "payee:Landlord", label: "Landlord" },
    ]);
    expect(suggestPayees(rows, ledger, payeeCtx({ category: T.groceries }), 3)).toEqual([
      { value: `merchant:${M.magnum}`, label: "Magnum" },
    ]);
    expect(suggestPayees(rows, ledger, payeeCtx({ category: T.leisure }), 3)).toEqual([
      { value: "payee:Old Cinema", label: "Old Cinema" },
    ]);
  });

  it("avoids weak guesses from stale one-offs or distant amounts", () => {
    const stale = [row(T.coffee, 1500, "2026-03-01", { merchant: M.coffeeBoom })];
    // single 8-month-old transaction is too weak even with the category chosen
    expect(suggestPayees(stale, ledger, payeeCtx({ category: T.coffee }), 3)).toEqual([]);
    // single 4-month-old transaction is too weak from amount alone
    const mediumOld = [row(T.coffee, 1500, "2026-07-15", { merchant: M.coffeeBoom })];
    expect(suggestPayees(mediumOld, ledger, payeeCtx({ amount: kzt(1500) }), 3)).toEqual([]);
    // single transaction with a 50% different amount is too weak without a category
    const loose = [row(T.coffee, 1500, "2026-10-25", { merchant: M.coffeeBoom })];
    expect(suggestPayees(loose, ledger, payeeCtx({ amount: kzt(2300) }), 3)).toEqual([]);
  });

  it("suggests real payees from the demo fixture for category, amount, and income", () => {
    const tx = d.transaction ?? [];
    expect(
      suggestPayees(tx, ledger, payeeCtx({ category: T.groceries, account: card.id }), 3).map(
        (p) => p.label,
      ),
    ).toEqual(["Magnum", "Small", "Green Bazaar"]);
    expect(
      suggestPayees(tx, ledger, payeeCtx({ category: T.rent, account: card.id }), 3).map(
        (p) => p.label,
      ),
    ).toEqual(["Landlord"]);
    expect(
      suggestPayees(tx, ledger, payeeCtx({ amount: kzt(25_000), account: card.id }), 3)[0]?.label,
    ).toBe("Invictus Fitness");
    expect(
      suggestPayees(
        tx,
        ledger,
        payeeCtx({ kind: "income", category: T.salary, account: card.id }),
        3,
      ),
    ).toEqual([{ value: "payee:Tengri Soft LLP", label: "Tengri Soft LLP" }]);
    expect(
      suggestPayees(tx, ledger, payeeCtx({ amount: kzt(500_000), account: card.id }), 3),
    ).toEqual([]);
  });
});
