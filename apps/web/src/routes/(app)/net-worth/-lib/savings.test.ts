import { describe, expect, it } from "vite-plus/test";

import { sumMoney } from "#/lib/money.ts";
import { matchesFilters } from "#/lib/transaction-filters.ts";
import { buildRateTable } from "#/lib/rates.ts";
import type { RateTable } from "#/lib/rates.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import { demoDiff } from "#/shared/api/zenmoney/fixture.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import {
  savingsAccountIds,
  firstSavingsDate,
  interestTagIds,
  savingsAccounts,
  savingsFlowOf,
  savingsHeadline,
  savingsMovements,
  savingsDates,
  savingsFilters,
  savingsSeries,
  savingsWaterfall,
  writeOffs,
} from "./savings";
import type { SavingsInput } from "./savings";
import { explainExchange } from "./exchange";

const USD = 1;
const RUB = 2;
const EUR = 3;
const KZT = 10_543;
const changed = Date.UTC(2026, 1, 10, 12) / 1000;
const instruments = [
  { id: USD, shortTitle: "USD", rate: 110, changed },
  { id: RUB, shortTitle: "RUB", rate: 1, changed },
  { id: EUR, shortTitle: "EUR", rate: 120, changed },
  { id: KZT, shortTitle: "KZT", rate: 0.2, changed },
];
// KZT is the display currency: USD is 500 ₸ on Dec 31 and 520 ₸ from Jan 15; EUR has no historical rate at all,
// so it converts at the current 120 / 0.2 = 600 ₸, marked.
const kztRates = buildRateTable({
  base: KZT,
  instruments,
  days: [
    { date: "2025-12-31", rates: new Map([["usd", 1 / 500]]) },
    { date: "2026-01-15", rates: new Map([["usd", 1 / 520]]) },
  ],
  maxAgeDays: 40,
  today: "2027-01-01",
});

function account(a: Partial<Account> & Pick<Account, "id" | "type" | "instrument">): Account {
  return {
    changed,
    user: 1,
    role: null,
    company: null,
    title: a.id,
    syncID: null,
    balance: 0,
    startBalance: 0,
    creditLimit: 0,
    inBalance: true,
    savings: false,
    enableCorrection: false,
    enableSMS: false,
    archive: false,
    private: false,
    capitalization: null,
    percent: null,
    startDate: null,
    endDateOffset: null,
    endDateOffsetInterval: null,
    payoffStep: null,
    payoffInterval: null,
    ...a,
  };
}

const instrumentOf = new Map(Object.entries({ card: KZT, dep: KZT, usd: USD, eur: EUR }));
let n = 0;
function tx(
  date: string,
  from: string,
  outcome: number,
  to: string,
  income: number,
  more: Partial<Transaction> = {},
): Transaction {
  n += 1;
  return {
    id: `t${String(n).padStart(2, "0")}`,
    changed,
    created: changed,
    user: 1,
    deleted: false,
    hold: null,
    source: null,
    qrCode: null,
    incomeBankID: null,
    outcomeBankID: null,
    incomeAccount: to,
    incomeInstrument: instrumentOf.get(to) ?? KZT,
    income,
    outcomeAccount: from,
    outcomeInstrument: instrumentOf.get(from) ?? KZT,
    outcome,
    tag: null,
    merchant: null,
    payee: null,
    originalPayee: null,
    comment: null,
    date,
    mcc: null,
    reminderMarker: null,
    opIncome: null,
    opIncomeInstrument: null,
    opOutcome: null,
    opOutcomeInstrument: null,
    latitude: null,
    longitude: null,
    ...more,
  };
}

const interestTag: Tag = {
  id: "interest",
  changed,
  user: 1,
  title: "Проценты",
  parent: null,
  icon: null,
  picture: null,
  color: null,
  showIncome: true,
  showOutcome: false,
  budgetIncome: true,
  budgetOutcome: false,
  required: null,
  archive: false,
  staticId: null,
};

n = 0;
const transactions = [
  tx("2025-12-10", "card", 100_000, "dep", 100_000), // t01 before the period
  tx("2025-12-20", "card", 50_000, "usd", 100), // t02 before the period
  tx("2026-01-05", "card", 20_000, "dep", 20_000), // t03 contribution, same currency
  tx("2026-01-10", "card", 26_000, "usd", 50), // t04 cross-currency contribution: 26 000 ₸ is its value
  tx("2026-01-12", "dep", 0, "dep", 1000), // t05 deposit with a rate: interest
  tx("2026-01-16", "usd", 20, "card", 10_600), // t06 withdrawal at an implied 530 ₸
  tx("2026-01-18", "dep", 5000, "usd", 10), // t07 between savings: 10 $ are worth 5 200 ₸ that day
  tx("2026-01-20", "usd", 5, "usd", 0), // t08 direct expense at 520
  tx("2026-01-22", "usd", 0, "usd", 1), // t09 other income at 520
  tx("2026-01-25", "card", 60_000, "eur", 100), // t10 into the EUR account
  tx("2026-01-07", "card", 99_999, "dep", 99_999, { deleted: true }), // t11 deleted
  tx("2026-02-03", "card", 7000, "dep", 7000), // t12 after the period
  tx("2026-01-28", "usd", 0, "usd", 2, { tag: ["interest"] }), // t13 income tagged as interest
  tx("2026-01-09", "card", 0, "card", 99_000), // t14 outside the set
];

function nth(i: number): Transaction {
  const t = transactions[i];
  if (!t) {
    throw new Error(`no transaction ${i}`);
  }
  return t;
}

const accounts = [
  account({ id: "card", type: "ccard", instrument: KZT, balance: 1_000_000 }),
  account({
    id: "dep",
    type: "deposit",
    instrument: KZT,
    savings: true,
    percent: 12,
    balance: 123_000,
  }),
  account({ id: "usd", type: "cash", instrument: USD, savings: true, balance: 138 }),
  account({ id: "eur", type: "checking", instrument: EUR, savings: true, balance: 100 }),
];

const input = (over: Partial<SavingsInput> = {}): SavingsInput => ({
  accounts,
  transactions,
  savingsIds: savingsAccountIds(accounts),
  interestTags: interestTagIds([interestTag]),
  period: { from: "2026-01-01", to: "2026-02-01" },
  rates: kztRates,
  ...over,
});
const kzt = (units: number) => ({ units: units * 10_000, instrument: KZT });

describe("the savings set and buckets", () => {
  it("excludes reserves even when they are in a saved selection", () => {
    const reserve = account({
      id: "reserve",
      title: "Home - For repayments",
      type: "deposit",
      instrument: KZT,
      inBalance: false,
      savings: false,
    });
    expect(savingsAccountIds([reserve]).size).toBe(0);
    expect([...savingsAccountIds([...accounts, reserve], ["reserve", "usd"])]).toEqual(["usd"]);
  });

  it("leaves manually tagged interest on a payment account out of savings interest", () => {
    const all = accounts.map((a) =>
      a.id === "dep"
        ? {
            ...a,
            type: "checking",
            title: "Home - На погашение",
            inBalance: false,
            savings: false,
            percent: null,
          }
        : a,
    );
    const result = savingsWaterfall(
      input({
        accounts: all,
        savingsIds: savingsAccountIds(all, ["dep", "usd", "eur"]),
        transactions: transactions.map((t) => (t.id === "t05" ? { ...t, tag: ["interest"] } : t)),
      }),
    );
    expect(result.buckets.find((b) => b.kind === "interest")).toMatchObject({
      value: kzt(1040),
      transactionIds: ["t13"],
    });
  });

  it("takes savings-flagged accounts and deposits, never the debt account", () => {
    expect([...savingsAccountIds(accounts)]).toEqual(["dep", "usd", "eur"]);
    expect(
      savingsAccountIds([account({ id: "d", type: "debt", instrument: KZT, savings: true })]).size,
    ).toBe(0);
  });

  it("finds interest categories by title, with their subcategories", () => {
    const child = { ...interestTag, id: "child", title: "Bank A", parent: "interest" };
    const other = { ...interestTag, id: "salary", title: "Salary" };
    const en = { ...interestTag, id: "en", title: "Interest" };
    expect([...interestTagIds([interestTag, child, other, en])]).toEqual([
      "interest",
      "child",
      "en",
    ]);
  });

  it("classifies by shape: interest on a deposit with a rate or in an interest category, else other income", () => {
    const byId = new Map(accounts.map((a) => [a.id, a]));
    const flow = (t: Transaction, over: Partial<SavingsInput> = {}) => {
      const i = input(over);
      return savingsFlowOf(t, i.savingsIds, byId, i.interestTags);
    };
    expect(transactions.map((t) => flow(t))).toEqual([
      "contribution",
      "contribution",
      "contribution",
      "contribution",
      "interest",
      "withdrawal",
      "internal",
      "expense",
      "other-income",
      "contribution",
      null,
      "contribution",
      "interest",
      null,
    ]);
    // without the category the tagged income is other income
    expect(flow(nth(12), { interestTags: new Set() })).toBe("other-income");
    // a deposit without a rate earns no interest by shape alone
    const noRate = new Map(byId).set(
      "dep",
      account({ id: "dep", type: "deposit", instrument: KZT, savings: true, percent: 0 }),
    );
    expect(savingsFlowOf(nth(4), input().savingsIds, noRate, new Set())).toBe("other-income");
  });
});

describe("savings waterfall", () => {
  const waterfall = savingsWaterfall(input());
  const bucket = (kind: string) => waterfall.buckets.find((b) => b.kind === kind);

  it("values opening and closing balances rebuilt from today's", () => {
    // Dec 31: 100 000 ₸ + 100 $ × 500
    expect(waterfall.opening).toMatchObject({ value: kzt(150_000), date: "2025-12-31" });
    // Jan 31: 116 000 ₸ + 138 $ × 520 + 100 € × 600 (current rate)
    expect(waterfall.closing).toMatchObject({
      value: kzt(247_760),
      date: "2026-01-31",
      rates: { rateDate: "2026-01-15", currentRate: true },
    });
  });

  it("puts every transaction in its bucket at its own date's value", () => {
    expect(bucket("contributions")).toMatchObject({
      value: kzt(20_000 + 26_000 + 60_000),
      transactionIds: ["t03", "t04", "t10"],
    });
    expect(bucket("withdrawals")).toMatchObject({ value: kzt(-10_600), transactionIds: ["t06"] });
    expect(bucket("interest")).toMatchObject({
      value: kzt(1000 + 1040),
      transactionIds: ["t05", "t13"],
    });
    expect(bucket("expenses")).toMatchObject({ value: kzt(-2600), transactionIds: ["t08"] });
    expect(bucket("other-income")).toMatchObject({ value: kzt(520), transactionIds: ["t09"] });
    expect(waterfall.internalIds).toEqual(["t07"]);
  });

  it("leaves exchange-rate change as the exact residual, internal spreads included", () => {
    // 100 $ from 500 to 520: +2 000; the withdrawal took 20 $ valued at 530 that are worth 520: +200;
    // 5 000 ₸ became 10 $ worth 5 200 ₸: +200
    expect(bucket("exchange-rate")).toMatchObject({ value: kzt(2400), transactionIds: ["t07"] });
    const sum = sumMoney(KZT, [waterfall.opening.value, ...waterfall.buckets.map((b) => b.value)]);
    expect(sum).toEqual(waterfall.closing.value);
  });

  it("takes an archived account's leftover balance out the day after its last transaction", () => {
    // usd is archived still showing 138 $; its last transaction is t13 on Jan 28
    const closed = accounts.map((a) => (a.id === "usd" ? { ...a, archive: true } : a));
    const i = input({ accounts: closed });
    const w = savingsWaterfall(i);
    expect(writeOffs(i)).toMatchObject([{ lastUsed: "2026-01-28", date: "2026-01-29" }]);
    // 138 $ × 520 leave on Jan 29; the closing has no USD; the rate bar is unchanged
    expect(w.buckets.find((b) => b.kind === "archived")?.value).toEqual(kzt(-71_760));
    expect(w.closing.value).toEqual(kzt(247_760 - 71_760));
    expect(w.buckets.find((b) => b.kind === "exchange-rate")?.value).toEqual(kzt(2400));
    expect(explainExchange(i).rounding).toEqual(kzt(0));
    const series = savingsSeries(i);
    expect(series.points.at(-1)?.native.get("usd")?.units).toBe(0);
    // a write-off outside the period leaves nothing to show
    expect(
      writeOffs(input({ accounts: closed, period: { from: "2026-02-01", to: "2026-03-01" } })),
    ).toEqual([]);
  });

  it("is all zero for an empty period and an empty set", () => {
    const quiet = savingsWaterfall(input({ period: { from: "2026-03-01", to: "2026-04-01" } }));
    expect(quiet.buckets.every((b) => b.value.units === 0)).toBe(true);
    expect(quiet.opening.value).toEqual(quiet.closing.value);
    const none = savingsWaterfall(input({ savingsIds: new Set() }));
    expect(none.closing.value).toEqual(kzt(0));
    expect(none.buckets.every((b) => b.value.units === 0 && b.transactionIds.length === 0)).toBe(
      true,
    );
  });

  it("uses the market rate when neither leg of a transfer is in the display currency", () => {
    // display in USD: 1 ₸ = 1/500 $ on Dec 31 and 1/520 $ from Jan 15
    const usdRates = buildRateTable({
      base: USD,
      instruments,
      days: [
        { date: "2025-12-31", rates: new Map([["kzt", 500]]) },
        { date: "2026-01-15", rates: new Map([["kzt", 520]]) },
      ],
      maxAgeDays: 40,
      today: "2027-01-01",
    });
    const w = savingsWaterfall(input({ rates: usdRates, savingsIds: new Set(["dep"]) }));
    // 20 000 ₸ on Jan 5 at 1/500
    expect(w.buckets[0]?.value).toEqual({ units: 40 * 10_000, instrument: USD });
    const sum = sumMoney(USD, [w.opening.value, ...w.buckets.map((b) => b.value)]);
    expect(sum).toEqual(w.closing.value);
  });
});

describe("savings series, headline and accounts", () => {
  const series = savingsSeries(input());

  it("samples from the opening day to the closing day", () => {
    expect(savingsDates({ from: "2026-01-01", to: "2026-02-01" })).toEqual(
      series.points.map((p) => p.date),
    );
    expect(series.points[0]?.date).toBe("2025-12-31");
    expect(series.points.at(-1)?.date).toBe("2026-01-31");
  });

  it("tracks value, value per account and currency, and contributions to date", () => {
    const jan5 = series.points.find((p) => p.date === "2026-01-05");
    expect(jan5?.total).toEqual(kzt(170_000));
    expect(jan5?.contributed).toEqual(kzt(170_000));
    expect(jan5?.rates.currentRate).toBe(false);
    const last = series.points.at(-1);
    expect(last?.total).toEqual(kzt(247_760));
    expect(last?.native.get("usd")).toEqual({ units: 138 * 10_000, instrument: USD });
    expect(last?.byAccount.get("usd")).toEqual(kzt(71_760));
    expect([...(last?.byCurrency ?? [])]).toEqual([
      [KZT, kzt(116_000)],
      [USD, kzt(71_760)],
      [EUR, kzt(60_000)],
    ]);
    // opening + contributions − withdrawals − expenses + other income; the gap is interest + exchange-rate change
    expect(last?.contributed).toEqual(kzt(150_000 + 106_000 - 10_600 - 2600 + 520));
    expect((last?.total.units ?? 0) - (last?.contributed.units ?? 0)).toBe((2040 + 2400) * 10_000);
    expect(series.accounts.map((a) => a.id)).toEqual(["dep", "usd", "eur"]);
    expect(series.currencies).toEqual([KZT, USD, EUR]);
  });

  it("gives the headline change and one row per account", () => {
    expect(savingsHeadline(series)).toMatchObject({
      total: kzt(247_760),
      change: kzt(97_760),
      changeRatio: 97_760 / 150_000,
    });
    const rows = savingsAccounts(series, kztRates);
    expect(rows.map((r) => r.account.id)).toEqual(["dep", "usd", "eur"]);
    expect(rows[0]).toMatchObject({
      native: kzt(116_000),
      value: kzt(116_000),
      share: 116_000 / 247_760,
      change: kzt(16_000),
    });
    expect(rows[1]).toMatchObject({ change: kzt(71_760 - 50_000) });
    expect(rows[2]).toMatchObject({ rates: { currentRate: true } });
  });

  it("explains one account alone: its parts add up to its change, its own spread included", () => {
    for (const row of savingsAccounts(series, kztRates)) {
      const own = input({ savingsIds: new Set([row.account.id]) });
      expect(savingsSeries(own).points.at(-1)?.total).toEqual(row.value);
      const parts = savingsWaterfall(own).buckets.reduce((sum, b) => sum + b.value.units, 0);
      expect(parts).toBe(row.change.units);
    }
  });

  it("is flat zero without savings and finds where All starts", () => {
    const empty = savingsSeries(input({ savingsIds: new Set() }));
    expect(empty.points.every((p) => p.total.units === 0)).toBe(true);
    expect(savingsHeadline(empty).changeRatio).toBeNull();
    expect(savingsAccounts(empty, kztRates)).toEqual([]);
    expect(firstSavingsDate(transactions, savingsAccountIds(accounts))).toBe("2025-12-10");
  });

  it("keeps an opening amount dated at the epoch in the opening balance, not on a day in 1970", () => {
    // a deposit's starting sum, as ZenMoney keeps it: income on the deposit, dated 1970-01-01
    const withOpening = [tx("1970-01-01", "dep", 0, "dep", 40_000), ...transactions];
    const ids = savingsAccountIds(accounts);
    expect(firstSavingsDate(withOpening, ids)).toBe("2025-12-10");
    const all = { from: "2025-12-10", to: "2026-02-01" };
    const w = savingsWaterfall(input({ transactions: withOpening, period: all }));
    const without = savingsWaterfall(input({ period: all }));
    expect(w.opening.date).toBe("2025-12-09");
    // nothing of it is interest or a contribution of the period
    expect(w.buckets.map((b) => b.value)).toEqual(without.buckets.map((b) => b.value));
  });
});

describe("savings periods of any length", () => {
  it("reads a single day from the balance the evening before to that evening's", () => {
    const day = { from: "2026-01-05", to: "2026-01-06" };
    expect(savingsDates(day)).toEqual(["2026-01-04", "2026-01-05"]);
    const w = savingsWaterfall(input({ period: day }));
    expect(w.opening.date).toBe("2026-01-04");
    expect(w.closing.date).toBe("2026-01-05");
  });

  it("adds up over a week across the new year and over many years", () => {
    for (const period of [
      { from: "2025-12-28", to: "2026-01-04" },
      { from: "2015-01-01", to: "2026-12-03" },
    ]) {
      const w = savingsWaterfall(input({ period }));
      const sum = sumMoney(KZT, [w.opening.value, ...w.buckets.map((b) => b.value)]);
      expect(sum).toEqual(w.closing.value);
      const series = savingsSeries(input({ period }));
      expect(series.points[0]?.total).toEqual(w.opening.value);
      expect(series.points.at(-1)?.total).toEqual(w.closing.value);
      // a long span is sampled, never drawn day by day
      expect(series.points.length).toBeLessThanOrEqual(62);
    }
  });
});

describe("savings movements", () => {
  it("lists transfers into and out of the set, newest first, with how each was valued", () => {
    const rows = savingsMovements(input());
    expect(rows.map((r) => [r.id, r.kind, r.rateSource])).toEqual([
      ["t10", "contribution", "transfer"],
      ["t06", "withdrawal", "transfer"],
      ["t04", "contribution", "transfer"],
      ["t03", "contribution", "same"],
    ]);
    expect(rows[1]).toMatchObject({
      savingsAccount: "usd",
      otherAccount: "card",
      native: { units: 20 * 10_000, instrument: USD },
      counter: kzt(10_600),
      value: kzt(10_600),
      rate: 530,
      rateDate: "2026-01-16",
    });
  });
});

const ids = (...i: Array<number>) => i.map(nth);

describe("savings filters", () => {
  const lookups = {
    accountsById: new Map(accounts.map((a) => [a.id, a])),
    tagsById: new Map([[interestTag.id, interestTag]]),
    merchantsById: new Map(),
  };
  const query = (type: Parameters<typeof savingsFilters>[0], listed: Array<Transaction>) =>
    savingsFilters(type, listed, input().savingsIds, lookups);

  it("narrows to the type and the savings accounts the rows move money on", () => {
    expect(query("transfer", ids(2, 3, 5))).toEqual({
      types: ["transfer"],
      categories: undefined,
      accounts: ["dep", "usd"],
    });
  });

  it("names the categories only when every row has one", () => {
    expect(query("income", ids(12))).toEqual({
      types: ["income"],
      categories: [interestTag.id],
      accounts: ["usd"],
    });
    expect(query("income", ids(4, 12)).categories).toBeUndefined();
  });

  it("matches every row it was made from", () => {
    for (const [type, listed] of [
      ["transfer", ids(2, 3, 5, 6)],
      ["income", ids(4, 12)],
      ["income", ids(12)],
      ["expense", ids(7)],
    ] as const) {
      const filters = query(type, [...listed]);
      expect(listed.every((t) => matchesFilters(t, filters, lookups))).toBe(true);
    }
  });
});

describe("savings over the demo data", () => {
  it("adds up on every period", () => {
    const d = demoDiff(new Date(2026, 10, 18));
    const all = d.account ?? [];
    const rates: RateTable = buildRateTable({
      base: KZT,
      instruments: d.instrument ?? [],
      days: [],
      maxAgeDays: 8,
      today: "2027-01-01",
    });
    const ids = savingsAccountIds(all);
    const from = firstSavingsDate(d.transaction ?? [], ids) ?? "2026-11-18";
    for (const period of [
      { from: "2026-11-01", to: "2026-11-19" },
      { from: "2025-11-19", to: "2026-11-19" },
      { from, to: "2026-11-19" },
    ]) {
      const i: SavingsInput = {
        accounts: all,
        transactions: d.transaction ?? [],
        savingsIds: ids,
        interestTags: interestTagIds(d.tag ?? []),
        period,
        rates,
      };
      const w = savingsWaterfall(i);
      expect(sumMoney(KZT, [w.opening.value, ...w.buckets.map((b) => b.value)])).toEqual(
        w.closing.value,
      );
      const series = savingsSeries(i);
      expect(series.points.at(-1)?.total).toEqual(w.closing.value);
      expect(series.points[0]?.total).toEqual(w.opening.value);
      // today's balances come back at the end of the last day
      const closing = series.points.at(-1);
      for (const a of all.filter((x) => ids.has(x.id))) {
        expect(closing?.native.get(a.id)?.units).toBe(Math.round(a.balance * 10_000));
      }
      expect(savingsAccounts(series, rates).length).toBeGreaterThan(0);
      expect(savingsMovements(i).length).toBeGreaterThan(0);
    }
  });
});
