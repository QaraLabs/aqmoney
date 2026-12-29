import { describe, expect, it } from "vite-plus/test";

import { money } from "#/lib/money.ts";
import { monthSchema, type Month } from "#/lib/month.ts";
import { NO_RATES } from "#/lib/rates.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";

import { runwayFigure, runwayMonths, runwayOf } from "./runway.ts";
import type { CashflowMonth } from "./trends.ts";

const USD = 1;
const KZT = 10543;
const changed = Date.UTC(2026, 10, 1) / 1000;
// ZenMoney's current prices in RUB: 1 USD = 500 ₸
const rates = new Map([
  [USD, { id: USD, shortTitle: "USD", rate: 100, changed }],
  [KZT, { id: KZT, shortTitle: "KZT", rate: 0.2, changed }],
]);
const month = (m: string): Month => monthSchema.parse(m);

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

const flow = (m: string, expenses: number): CashflowMonth => ({
  month: month(m),
  income: money(0, KZT),
  expenses: money(expenses, KZT),
  kept: money(-expenses, KZT),
  rates: NO_RATES,
});

describe("runwayMonths", () => {
  it("takes the 12 complete months before this one", () => {
    const months = runwayMonths(month("2026-12"), "2020-01-05", 1);
    expect(months).toHaveLength(12);
    expect([months[0], months.at(-1)]).toEqual(["2025-12", "2026-11"]);
  });

  it("leaves out a month that history starts partway through", () => {
    expect(runwayMonths(month("2026-12"), "2026-09-14", 1)).toEqual(["2026-10", "2026-11"]);
    expect(runwayMonths(month("2026-12"), "2026-10-01", 1)).toEqual(["2026-10", "2026-11"]);
  });

  it("is empty with less than a whole month of history", () => {
    expect(runwayMonths(month("2026-12"), "2026-11-02", 1)).toEqual([]);
    expect(runwayMonths(month("2026-12"), null, 1)).toEqual([]);
  });

  it("follows the month start day", () => {
    // months start on the 10th: 2026-11 runs from 10 November
    expect(runwayMonths(month("2026-12"), "2026-11-10", 10)).toEqual(["2026-11"]);
  });
});

describe("runwayOf", () => {
  const accounts = [
    account({ id: "card", type: "ccard", instrument: KZT, balance: 400_000 }),
    account({ id: "usd", type: "ccard", instrument: USD, balance: 200 }),
    // savings outside the balance count; an archived account, debts and an account off balance do not
    account({
      id: "dep",
      type: "deposit",
      instrument: KZT,
      savings: true,
      inBalance: false,
      balance: 500_000,
    }),
    account({
      id: "reserve",
      title: "Home - For repayments",
      type: "deposit",
      instrument: KZT,
      savings: false,
      inBalance: false,
      balance: 80_000,
    }),
    account({ id: "old", type: "cash", instrument: KZT, archive: true, balance: 70_000 }),
    account({ id: "debt", type: "debt", instrument: KZT, inBalance: false, balance: 30_000 }),
    account({ id: "off", type: "cash", instrument: KZT, inBalance: false, balance: 90_000 }),
  ];

  it("divides the money in reach, at today's rate, by the average month", () => {
    const runway = runwayOf(accounts, KZT, rates, [
      flow("2026-09", 150_000),
      flow("2026-10", 250_000),
      flow("2026-11", 200_000),
    ]);
    // 400 000 + 200 × 500 + 500 000 = 1 000 000 ₸ over 200 000 ₸ a month
    expect(runway?.reachable.money.units).toBe(1_000_000 * 10_000);
    expect(runway?.reachable.rateDate).toBe(changed);
    expect(runway?.expenses.units).toBe(200_000 * 10_000);
    expect(runway?.months).toBe(5);
    expect([runway?.first, runway?.last]).toEqual(["2026-09", "2026-11"]);
  });

  it("shows nothing without a month or without expenses", () => {
    expect(runwayOf(accounts, KZT, rates, [])).toBeNull();
    expect(runwayOf(accounts, KZT, rates, [flow("2026-11", 0)])).toBeNull();
  });

  it("is zero when the money in reach is not positive", () => {
    const owing = [account({ id: "card", type: "ccard", instrument: KZT, balance: -50_000 })];
    expect(runwayOf(owing, KZT, rates, [flow("2026-11", 100_000)])?.months).toBe(0);
  });
});

describe("runwayFigure", () => {
  it("keeps one decimal under a year and whole months from a year on", () => {
    expect(runwayFigure(4.46)).toBe(4.5);
    expect(runwayFigure(11.4)).toBe(11.4);
    expect(runwayFigure(16.4)).toBe(16);
  });
});
