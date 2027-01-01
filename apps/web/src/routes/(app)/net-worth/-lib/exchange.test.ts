import { describe, expect, it } from "vite-plus/test";

import { interestTagIds } from "@aqmoney/core/lib/interest.ts";
import { subtractMoney, sumMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import {
  buildRateTable,
  eachDay,
  MAX_RATE_AGE_DAYS,
  rateCode,
  shiftDate,
} from "@aqmoney/core/lib/rates.ts";
import type { RateTable } from "@aqmoney/core/lib/rates.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { demoDiff } from "@aqmoney/core/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

import { bucketMonths, explainExchange } from "./exchange";
import type { ExchangeExplanation } from "./exchange";
import { savingsAccountIds, firstSavingsDate, savingsWaterfall } from "./savings";
import type { SavingsInput } from "./savings";

const USD = 1;
const RUB = 2;
const EUR = 3;
const KZT = 10_543;
const USDT = 90_001;
const changed = Date.UTC(2026, 1, 10, 12) / 1000;
const instruments = [
  { id: USD, shortTitle: "USD", rate: 110, changed },
  { id: RUB, shortTitle: "RUB", rate: 1, changed },
  { id: EUR, shortTitle: "EUR", rate: 120, changed },
  { id: KZT, shortTitle: "KZT", rate: 0.2, changed },
  { id: USDT, shortTitle: "USDT", rate: 110, changed },
];
// KZT is the display currency. USD is 500 ₸ on Dec 31 and 520 ₸ from Jan 15; USDT 500 then 510. EUR has no
// historical rate, so it is valued at the current 120 / 0.2 = 600 ₸, marked as such.
const kztRates = buildRateTable({
  base: KZT,
  instruments,
  days: [
    {
      date: "2025-12-31",
      rates: new Map([
        ["usd", 1 / 500],
        ["usdt", 1 / 500],
      ]),
    },
    {
      date: "2026-01-15",
      rates: new Map([
        ["usd", 1 / 520],
        ["usdt", 1 / 510],
      ]),
    },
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
    savings: true,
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

const instrumentOf = new Map(
  Object.entries({
    card: KZT,
    dep: KZT,
    usd: USD,
    usd2: USD,
    eur: EUR,
    usdt: USDT,
  }),
);
let n = 0;
function tx(date: string, from: string, outcome: number, to: string, income: number): Transaction {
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
  };
}

const transactions = [
  tx("2025-12-20", "card", 50_000, "usd", 100), // t01 before the period: 100 $ held all period
  tx("2026-01-10", "card", 26_000, "usd", 50), // t02 contribution at an implied 520
  tx("2026-01-16", "usd", 20, "card", 10_600), // t03 withdrawal at an implied 530
  tx("2026-01-18", "dep", 5000, "usd", 10), // t04 between savings: 10 $ are worth 5 200 ₸ that day
  tx("2026-01-20", "usd", 5, "usd", 0), // t05 paid from savings at 520
  tx("2026-01-25", "card", 60_000, "eur", 100), // t06 opens the EUR account: no historical rate
  tx("2026-01-20", "usd", 30, "usdt", 29), // t07 USD → USDT between savings: 15 600 ₸ for 14 790 ₸
  tx("2026-01-02", "card", 10_000, "dep", 10_000), // t08 KZT contribution: no exchange effect
  tx("2025-12-25", "card", 100_000, "dep", 100_000), // t09 before the period
  tx("2026-01-05", "card", 25_000, "usd2", 50), // t10 opens a second USD account mid-period
];

const accounts = [
  account({ id: "card", type: "ccard", instrument: KZT, savings: false, balance: 1_000_000 }),
  account({ id: "dep", type: "deposit", instrument: KZT, balance: 105_000 }),
  account({ id: "usd", type: "cash", instrument: USD, balance: 105 }),
  account({ id: "usd2", type: "cash", instrument: USD, balance: 50 }),
  account({ id: "eur", type: "checking", instrument: EUR, balance: 100 }),
  account({ id: "usdt", type: "checking", instrument: USDT, balance: 29 }),
];

const input = (over: Partial<SavingsInput> = {}): SavingsInput => ({
  accounts,
  transactions,
  savingsIds: savingsAccountIds(accounts),
  interestTags: new Set(),
  period: { from: "2026-01-01", to: "2026-02-01" },
  rates: kztRates,
  ...over,
});
const kzt = (units: number): Money => ({ units: Math.round(units * 10_000), instrument: KZT });

/** Every line the sheet lists, which must add up to the bar. */
function lines(x: ExchangeExplanation): Array<Money> {
  return [...x.currencies.map((c) => c.effect), ...x.transfers.map((t) => t.spread), x.rounding];
}

function expectIdentity(i: SavingsInput, x: ExchangeExplanation) {
  const bar = savingsWaterfall(i).buckets.find((b) => b.kind === "exchange-rate");
  const base = i.rates.base;
  expect(x.total).toEqual(bar?.value);
  expect(sumMoney(base, lines(x))).toEqual(x.total);
  for (const c of x.currencies) {
    expect(sumMoney(base, [c.held, c.flows])).toEqual(c.effect);
    expect(
      sumMoney(
        base,
        c.accounts.map((a) => a.effect),
      ),
    ).toEqual(c.effect);
  }
  // worth minus paid at the closing is each currency's whole revaluation, rounding included
  const gaps = x.currencies.map((c) => {
    const last = c.points.at(-1);
    return last ? subtractMoney(last.worth, last.paid) : { units: 0, instrument: base };
  });
  expect(sumMoney(base, [...gaps, x.transfersTotal])).toEqual(x.total);
}

describe("explaining the exchange-rate change", () => {
  const x = explainExchange(input());
  const usd = x.currencies.find((c) => c.instrument === USD);
  const eur = x.currencies.find((c) => c.instrument === EUR);
  const usdt = x.currencies.find((c) => c.instrument === USDT);

  it("splits it into currencies, transfers and rounding that add up to the bar exactly", () => {
    expectIdentity(input(), x);
    expect(x.rounding).toEqual(kzt(0));
    expect(x.currencies.map((c) => c.instrument)).toEqual([USD, EUR, USDT]);
  });

  it("gives each currency its holdings, rates and the split between held and moved money", () => {
    expect(usd).toMatchObject({
      opening: { units: 100 * 10_000, instrument: USD },
      closing: { units: 155 * 10_000, instrument: USD },
      start: { rate: 500, rateDate: "2025-12-31", source: "historical" },
      end: { rate: 520, rateDate: "2026-01-15", source: "historical" },
      // 100 $ held all period: 500 → 520
      held: kzt(2000),
      // the withdrawal took 20 $ counted at 530 that are worth 520 at the end: +200; the second account's 50 $ cost
      // 25 000 ₸ and are worth 26 000 ₸: +1 000; everything else was counted at 520 already
      flows: kzt(1200),
      effect: kzt(3200),
      currentRate: false,
    });
    expect(usd?.rateChange).toBeCloseTo(0.04);
    expect(usd?.accounts.map((a) => [a.account.id, a.effect.units / 10_000])).toEqual([
      ["usd", 2200],
      ["usd2", 1000],
    ]);
  });

  it("counts an account opened mid-period only from its first money", () => {
    const usd2 = usd?.accounts.find((a) => a.account.id === "usd2");
    expect(usd2).toMatchObject({
      opening: { units: 0, instrument: USD },
      held: kzt(0),
      flows: kzt(1000),
    });
  });

  it("marks a currency valued at today's rate", () => {
    expect(eur).toMatchObject({
      opening: { units: 0, instrument: EUR },
      start: { source: "current", rate: 600 },
      effect: kzt(0),
      currentRate: true,
    });
    expect(x.rates.currentRate).toBe(true);
  });

  it("lists transfers between savings accounts with the spread against the market", () => {
    expect(
      x.transfers.map((t) => [
        t.transaction.id,
        t.sentValue.money,
        t.receivedValue.money,
        t.spread,
      ]),
    ).toEqual([
      // 5 000 ₸ bought 10 $ worth 5 200 ₸
      ["t04", kzt(5000), kzt(5200), kzt(200)],
      // 30 $ (15 600 ₸) bought 29 USDT (14 790 ₸)
      ["t07", kzt(15_600), kzt(14_790), kzt(-810)],
    ]);
    expect(x.transfersTotal).toEqual(kzt(-610));
    // USDT bought on Jan 20 at 510 and still 510: no revaluation
    expect(usdt?.effect).toEqual(kzt(0));
    expect(x.total).toEqual(kzt(3200 - 610));
  });

  it("traces what each currency cost against what it is worth, stepping on the days money moved", () => {
    const points = usd?.points ?? [];
    // 100 $ at 500 on the opening day: cost and worth agree
    expect(points[0]).toEqual({ date: "2025-12-31", paid: kzt(50_000), worth: kzt(50_000) });
    // 155 $ at 520 at the closing; the gap is the currency's effect
    expect(points.at(-1)).toEqual({ date: "2026-01-31", paid: kzt(77_400), worth: kzt(80_600) });
    // every day a flow landed on is a point of its own
    const days = new Set(points.map((p) => p.date));
    expect(["2026-01-10", "2026-01-16"].every((d) => days.has(d))).toBe(true);
  });

  it("is empty for a period without foreign currency and with a zero opening", () => {
    const quiet = explainExchange(input({ savingsIds: new Set(["dep"]) }));
    expect(quiet.currencies).toEqual([]);
    expect(quiet.transfers).toEqual([]);
    expect(quiet.total).toEqual(kzt(0));
    const none = explainExchange(input({ period: { from: "2025-12-01", to: "2025-12-15" } }));
    expect(none.total).toEqual(kzt(0));
    expect(none.currencies).toEqual([]);
  });

  it("keeps the identity when values round, the remainder in rounding", () => {
    const odd = [
      tx("2026-01-03", "card", 333.33, "usd", 0.67),
      tx("2026-01-17", "usd", 0.33, "usdt", 0.31),
      tx("2026-01-19", "usdt", 0.07, "card", 35.71),
    ];
    const i = input({ transactions: [...transactions, ...odd] });
    const y = explainExchange(i);
    expectIdentity(i, y);
    // every value is rounded once: a few units (ten-thousandths of a tenge) at most
    expect(Math.abs(y.rounding.units)).toBeLessThanOrEqual(10);
  });
});

describe("bucket months", () => {
  it("groups a bucket's transactions by month, newest first, with subtotals", () => {
    const months = bucketMonths(
      input({ period: { from: "2025-12-01", to: "2026-02-01" } }),
      "contributions",
    );
    expect(months.map((g) => [g.month, g.total.units / 10_000, g.transactionIds])).toEqual([
      ["2026-01", 60_000 + 25_000 + 26_000 + 10_000, ["t06", "t02", "t10", "t08"]],
      ["2025-12", 100_000 + 50_000, ["t09", "t01"]],
    ]);
  });
});

describe("the exchange-rate change over the demo data", () => {
  it("adds up on every period, with rates that move", () => {
    const d = demoDiff(new Date(2026, 10, 18));
    const all = d.account ?? [];
    const list = d.instrument ?? [];
    const ids = savingsAccountIds(all);
    const txs = d.transaction ?? [];
    const first = firstSavingsDate(txs, ids) ?? "2026-11-18";
    for (const period of [
      { from: "2026-10-19", to: "2026-11-19" },
      { from: "2026-08-19", to: "2026-11-19" },
      { from: "2026-01-01", to: "2026-11-19" },
      { from: "2025-11-19", to: "2026-11-19" },
      { from: first, to: "2026-11-19" },
    ]) {
      const dates = eachDay(shiftDate(period.from, -1), shiftDate(period.to, -1));
      // a synthetic market: every currency drifts against the tenge, a little every day
      const days = dates.map((date, k) => ({
        date,
        rates: new Map(
          list.flatMap((i) => {
            const code = rateCode(i);
            const kztPrice = i.rate / (list.find((x) => x.id === KZT)?.rate ?? 1);
            return code === null || i.id === KZT
              ? []
              : [[code, 1 / (kztPrice * (1 + 0.003 * Math.sin(k / 3) + 0.0007 * k))] as const];
          }),
        ),
      }));
      const rates: RateTable = buildRateTable({
        base: KZT,
        instruments: list,
        days,
        maxAgeDays: MAX_RATE_AGE_DAYS,
        today: "2027-01-01",
      });
      const i: SavingsInput = {
        accounts: all,
        transactions: txs,
        savingsIds: ids,
        interestTags: interestTagIds(d.tag ?? []),
        period,
        rates,
      };
      const x = explainExchange(i);
      expectIdentity(i, x);
      expect(x.currencies.length).toBeGreaterThan(0);
      expect(x.total.units).not.toBe(0);
      expect(Math.abs(x.rounding.units)).toBeLessThanOrEqual(100);
      // the same in another display currency
      const usdRates = buildRateTable({
        base: USD,
        instruments: list,
        days: days.map((day) => ({
          date: day.date,
          rates: new Map(
            [...day.rates].map(([code, perKzt]) => [code, perKzt / (day.rates.get("usd") ?? 1)]),
          ).set("kzt", 1 / (day.rates.get("usd") ?? 1)),
        })),
        maxAgeDays: MAX_RATE_AGE_DAYS,
        today: "2027-01-01",
      });
      const u = { ...i, rates: usdRates };
      expectIdentity(u, explainExchange(u));
    }
  });
});
