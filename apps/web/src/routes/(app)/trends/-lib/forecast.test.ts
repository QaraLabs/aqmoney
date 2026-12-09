import { describe, expect, it } from "vite-plus/test";

import { money } from "#/lib/money.ts";
import { monthSchema } from "#/lib/month.ts";
import { NO_RATES } from "#/lib/rates.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import { demoDiff } from "#/shared/api/zenmoney/fixture.ts";

import { forecastOf } from "./forecast.ts";
import type { CashflowMonth } from "./trends.ts";

const KZT = 10543;
const TODAY = "2026-11-18";

function account(a: Partial<Account> & Pick<Account, "id" | "type">): Account {
  return {
    changed: 0,
    user: 1,
    role: null,
    company: null,
    title: a.id,
    syncID: null,
    instrument: KZT,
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

const kept = (units: number): CashflowMonth => ({
  month: monthSchema.parse("2026-10"),
  income: money(units, KZT),
  expenses: money(0, KZT),
  kept: money(units, KZT),
  rates: NO_RATES,
});

// a plan paying 50 000 ₸ into the loan on the 20th of every month
const base = (demoDiff(new Date(2026, 10, 18)).reminder ?? [])[0];
if (!base) throw new Error("no demo reminder");
const payment = {
  ...base,
  incomeAccount: "loan",
  outcomeAccount: "card",
  incomeInstrument: KZT,
  income: 50_000,
  outcomeInstrument: KZT,
  outcome: 50_000,
  interval: "month",
  step: 1,
  points: [0],
  startDate: "2026-11-20",
  endDate: null,
};

const rates = new Map();
const card = account({ id: "card", type: "ccard", balance: 100_000 });
const loan = account({ id: "loan", type: "loan", balance: -200_000 });

describe("forecastOf", () => {
  it("is null without a complete month to average", () => {
    expect(forecastOf([card], [], KZT, rates, [], TODAY, 12)).toBeNull();
  });

  it("grows the money in reach by the amount kept and pays the loan by its plan", () => {
    const f = forecastOf([card, loan], [payment], KZT, rates, [kept(120_000)], TODAY, 12);
    const at = (i: number) => f?.points[i];
    expect(f?.points).toHaveLength(13);
    expect([at(0)?.reach.units, at(0)?.debt.units]).toEqual([100_000e4, 200_000e4]);
    // by 18 December one payment is out of the money and off the loan: +120 000 − 50 000
    expect([at(1)?.reach.units, at(1)?.debt.units]).toEqual([170_000e4, 150_000e4]);
    // the loan is gone after four payments and stops there
    expect(at(4)?.debt.units).toBe(0);
    expect(at(12)?.debt.units).toBe(0);
    expect(at(12)?.reach.units).toBe((100_000 + 12 * 120_000 - 200_000) * 1e4);
  });

  it("names the first month the money in reach covers the loans", () => {
    const f = forecastOf([card, loan], [payment], KZT, rates, [kept(120_000)], TODAY, 12);
    // 170 000 against 150 000 owed after one month
    expect(f?.crossing).toEqual({ kind: "reaches", point: f?.points[1] });
  });

  it("says when it does not happen within the horizon", () => {
    const f = forecastOf([card, loan], [], KZT, rates, [kept(1_000)], TODAY, 6);
    expect(f?.crossing).toEqual({ kind: "not-yet" });
  });

  it("tells covered and no-debt apart", () => {
    const rich = account({ id: "card", type: "ccard", balance: 900_000 });
    expect(forecastOf([rich, loan], [], KZT, rates, [kept(0)], TODAY, 3)?.crossing.kind).toBe(
      "covered",
    );
    expect(forecastOf([rich], [], KZT, rates, [kept(0)], TODAY, 3)?.crossing.kind).toBe("no-debt");
  });
});
