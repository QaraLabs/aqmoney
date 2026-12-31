import { describe, expect, it } from "vite-plus/test";

import type { AnalyticsContext } from "@aqmoney/core/lib/breakdown.ts";
import { fromUnits, money } from "@aqmoney/core/lib/money.ts";
import { monthSchema } from "@aqmoney/core/lib/month.ts";
import { buildRateTable } from "@aqmoney/core/lib/rates.ts";
import { buildBudget } from "@aqmoney/core/shared/api/zenmoney/budgets.ts";
import { demoDiff, demoIds } from "@aqmoney/core/shared/api/zenmoney/fixture.ts";
import type { ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";

import { earlyPayoff, plannedMoney, savingsRate } from "./plan.ts";

const today = "2026-12-31";
const demo = demoDiff(new Date(2026, 11, 31));
const { KZT } = demoIds.instrument;
const instruments = demo.instrument ?? [];
const [template, sample, label] = [demo.account?.[0], demo.reminderMarker?.[0], demo.tag?.[0]];
if (!template || !sample || !label) {
  throw new Error("Missing demo rows");
}
const account = (id: string, type: string, changes: Partial<typeof template> = {}) => ({
  ...template,
  id,
  type,
  title: id,
  instrument: KZT,
  savings: false,
  archive: false,
  balance: 0,
  ...changes,
});
const loan = account("loan", "loan", { balance: -250 });
const accounts = [
  account("card", "ccard"),
  account("deposit", "deposit", {
    savings: true,
    balance: 1000,
    percent: 12,
    capitalization: true,
  }),
  account("broker", "checking", { savings: true, balance: 1000, percent: null }),
  loan,
];
const tags = ["salary", "food", "Interest"].map((id) => ({
  ...label,
  id,
  title: id,
  parent: null,
  archive: false,
  showIncome: id !== "food",
  showOutcome: id === "food",
}));
const ctx: AnalyticsContext = {
  monthStartDay: 1,
  accountsById: new Map(accounts.map((a) => [a.id, a])),
  tagsById: new Map(tags.map((t) => [t.id, t])),
  merchantsById: new Map(),
  rates: buildRateTable({ base: KZT, instruments, days: [], maxAgeDays: 8, today }),
};
const marker = (date: string, changes: Partial<ReminderMarker>): ReminderMarker => ({
  ...sample,
  id: `${date} ${changes.incomeAccount} ${changes.tag?.join(",")}`,
  date,
  state: "planned",
  incomeInstrument: KZT,
  outcomeInstrument: KZT,
  incomeAccount: "card",
  outcomeAccount: "card",
  income: 0,
  outcome: 0,
  tag: null,
  merchant: null,
  payee: null,
  ...changes,
});
const planned = ["2027-01", "2027-02"].flatMap((month) => [
  marker(`${month}-28`, { income: 1000, tag: ["salary"] }),
  marker(`${month}-28`, { income: 30, incomeAccount: "deposit", tag: ["Interest"] }),
  marker(`${month}-10`, { outcome: 100, tag: ["food"] }),
  marker(`${month}-28`, { outcome: 300, income: 300, incomeAccount: "deposit" }),
]);
const repayment = marker("2027-01-15", { outcome: 100, income: 100, incomeAccount: "loan" });
const budgets = ["2027-01", "2027-02"].flatMap((month) => [
  buildBudget({ month, tag: "food", outcome: money(400, KZT) }, { user: 1 }),
  buildBudget({ month, tag: "Interest", income: money(30, KZT) }, { user: 1 }),
]);
const run = (changes: Partial<Parameters<typeof plannedMoney>[0]> = {}) =>
  plannedMoney({
    accounts,
    transactions: [],
    markers: [...planned, repayment],
    budgets,
    tags,
    ctx,
    rates: new Map(instruments.map((i) => [i.id, i])),
    interestTags: new Set(["Interest"]),
    loans: [{ account: loan, payment: money(80, KZT), month: monthSchema.parse("2027-04") }],
    today,
    months: 5,
    ...changes,
  });

const ahead = (amounts: ReadonlyArray<number>) =>
  amounts.map((amount, month) => {
    const expected = money(amount, KZT);
    const same = { low: expected, innerLow: expected, innerHigh: expected, high: expected };
    return { month, date: today, expected, ...same, earned: expected };
  });

describe("the plan", () => {
  it("is none without spending limits or income ahead", () => {
    expect(run({ budgets: [] })).toBeNull();
    expect(run({ markers: [repayment] })).toBeNull();
  });

  it("counts limits once, goes on after its end, and pays a loan only until it is repaid", () => {
    const plan = run();
    // 1000 in and 400 out, less 100, 100 and the last 50 of the loan; interest and savings moves are apart
    expect(plan?.left.map((m) => Math.round(fromUnits(m.units)))).toEqual([
      500, 500, 550, 600, 600,
    ]);
    expect(plan?.cost.map((m) => Math.round(fromUnits(m.units)))).toEqual([
      500, 500, 450, 400, 400,
    ]);
    expect(plan).toMatchObject({ until: "2027-02", saves: true });
    expect(plan?.repaid).toEqual([{ account: loan, date: "2027-03-15" }]);
  });

  it("knows when the money covers what is owed, before the schedule does", () => {
    const plan = run();
    if (!plan) {
      throw new Error("Expected a plan");
    }
    expect(plan.owed.map((m) => fromUnits(m.units))).toEqual([250, 150, 50, 0, 0, 0]);
    // a month of living is 400, so the cushion is 1200
    expect(earlyPayoff(plan, ahead([100, 160, 1250]))).toEqual({ all: 1, cushioned: 2 });
    expect(earlyPayoff(plan, ahead([0, 0, 0, 0]))).toEqual({ all: null, cushioned: null });
  });

  it("adds up over the same days from the middle of a month", () => {
    const from = "2027-01-10";
    const plan = run({ today: from, loans: [], markers: planned, months: 1 });
    // the salary, what is left of January's limit and ten days of February's, its planned 100 on the 10th
    const left = fromUnits(plan?.left[0]?.units ?? 0);
    expect(left).toBeCloseTo(1000 - 400 - 100 - (300 * 10) / 28, 1);
  });
});

it("takes the savings' rate from the deposits, and the past one where there is none", () => {
  expect(savingsRate(accounts, ctx, today, 0.05)).toBeCloseTo((1.01 ** 12 - 1 + 0.05) / 2, 6);
  expect(savingsRate([], ctx, today, 0.05)).toBe(0.05);
});
