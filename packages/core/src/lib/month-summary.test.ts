import { describe, expect, it } from "vite-plus/test";

import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { money } from "#/lib/money.ts";
import { buildRateTable } from "#/lib/rates.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { monthSummary } from "./month-summary.ts";

const d = demoDiff(new Date(2026, 10, 18));
const KZT = demoIds.instrument.KZT;
const USD = demoIds.instrument.USD;
// no historical days: every conversion is the fixture's current rate
const context: AnalyticsContext = {
  monthStartDay: 1,
  accountsById: new Map((d.account ?? []).map((a) => [a.id, a])),
  tagsById: new Map((d.tag ?? []).map((t) => [t.id, t])),
  merchantsById: new Map(),
  rates: buildRateTable({
    base: KZT,
    instruments: d.instrument ?? [],
    days: [],
    maxAgeDays: 0,
    today: "2027-01-01",
  }),
};
const A = demoIds.account;
const base = d.transaction?.[0];
if (!base) {
  throw new Error("fixture changed");
}

const row = (over: Partial<Transaction>): Transaction => ({
  ...base,
  deleted: false,
  tag: null,
  incomeInstrument: KZT,
  outcomeInstrument: KZT,
  ...over,
});
const expense = (amount: number, tag: string | null = null) =>
  row({
    incomeAccount: A.card,
    outcomeAccount: A.card,
    income: 0,
    outcome: amount,
    tag: tag ? [tag] : null,
  });
const income = (amount: number, tag: string | null = null) =>
  row({
    incomeAccount: A.card,
    outcomeAccount: A.card,
    income: amount,
    outcome: 0,
    tag: tag ? [tag] : null,
  });
const toSavings = (amount: number) =>
  row({ outcomeAccount: A.card, incomeAccount: A.deposit, outcome: amount, income: amount });

const fromSavings = (amount: number) =>
  row({ outcomeAccount: A.deposit, incomeAccount: A.card, outcome: amount, income: amount });
const toLoan = (amount: number, from: string = A.card) =>
  row({ outcomeAccount: from, incomeAccount: A.loan, outcome: amount, income: amount });

describe("month summary", () => {
  it("keeps transfers out of income and expenses and compares with the month before", () => {
    const summary = monthSummary(
      [
        income(1000),
        expense(600),
        toSavings(250),
        row({ outcomeAccount: A.card, incomeAccount: A.wallet, outcome: 50, income: 50 }),
      ],
      [[income(800), expense(750)]],
      context,
    );
    expect(summary.income.total).toEqual(money(1000, KZT));
    expect(summary.expenses.total).toEqual(money(600, KZT));
    expect(summary.income.change).toBeCloseTo(0.25);
    expect(summary.expenses.change).toBeCloseTo(-0.2);
    expect(summary.result.total).toEqual(money(400, KZT));
    expect(summary.result.inSavings).toEqual(money(250, KZT));
    expect(summary.result.onAccounts).toEqual(money(150, KZT));
  });

  it("compares with the average of several periods, and with nothing when there are none", () => {
    const summary = monthSummary(
      [income(1000), expense(600)],
      [[income(800)], [income(1200), expense(300)], [expense(900)]],
      context,
    );
    // income against (800 + 1200 + 0) / 3, expenses against (0 + 300 + 900) / 3
    expect(summary.income.change).toBeCloseTo(0.5);
    expect(summary.expenses.change).toBeCloseTo(0.5);
    expect(monthSummary([income(1000)], [], context).income.change).toBeNull();
  });

  it("leaves an opening amount dated at the epoch out of the month it is dated in", () => {
    const opening = row({
      date: "1970-01-01",
      incomeAccount: A.deposit,
      outcomeAccount: A.deposit,
      income: 5000,
      outcome: 0,
    });
    const summary = monthSummary([opening], [], context);
    expect(summary.income.total).toEqual(money(0, KZT));
    expect(summary.result.inSavings).toEqual(money(0, KZT));
  });

  it("does not change the result when income is parked on a deposit and spent from it later", () => {
    // the salary goes to a deposit the day it arrives, and part comes back to the card to spend
    const summary = monthSummary(
      [income(1000), toSavings(900), fromSavings(500), expense(700)],
      [],
      context,
    );
    expect(summary.result.total).toEqual(money(300, KZT));
    expect(summary.result.inSavings).toEqual(money(400, KZT));
    expect(summary.result.onAccounts).toEqual(money(-100, KZT));
  });

  it("counts a repayment only when the money moves from a reserve to the loan", () => {
    const accountsById = new Map(context.accountsById);
    const deposit = accountsById.get(A.deposit);
    if (!deposit) {
      throw new Error("fixture changed");
    }
    accountsById.set(A.deposit, {
      ...deposit,
      title: "Home - For repayments",
      savings: false,
      inBalance: false,
    });
    const summary = monthSummary([toSavings(400), toLoan(100, A.deposit)], [], {
      ...context,
      accountsById,
    });
    expect(summary.result.inSavings).toEqual(money(0, KZT));
    expect(summary.loans.paid).toEqual(money(100, KZT));
    expect(summary.expenses.total).toEqual(money(0, KZT));
  });

  it("counts loan payments apart from expenses, from a card or from savings", () => {
    const summary = monthSummary(
      [income(1000), expense(300), toSavings(400), toLoan(100), toLoan(50, A.deposit)],
      [],
      context,
    );
    expect(summary.expenses.total).toEqual(money(300, KZT));
    expect(summary.loans.total).toEqual(money(150, KZT));
    expect(summary.loans.paid).toEqual(money(150, KZT));
    expect(summary.loans.borrowed).toEqual(money(0, KZT));
    // 1000 − 300 − 150
    expect(summary.result.total).toEqual(money(550, KZT));
    // the payment from savings is money taken from them
    expect(summary.result.inSavings).toEqual(money(350, KZT));
    expect(summary.result.onAccounts).toEqual(money(200, KZT));
  });

  it("nets a loan paid out against what was repaid", () => {
    const summary = monthSummary(
      [row({ outcomeAccount: A.loan, incomeAccount: A.card, outcome: 600, income: 600 })],
      [],
      context,
    );
    expect(summary.loans.total).toEqual(money(-600, KZT));
    expect(summary.loans.borrowed).toEqual(money(600, KZT));
    // borrowed money is not earned, but it is on the card
    expect(summary.result.total).toEqual(money(600, KZT));
    expect(summary.result.onAccounts).toEqual(money(600, KZT));
  });

  it("is negative in a month that spent more than came in", () => {
    const summary = monthSummary([income(100), expense(160)], [], context);
    expect(summary.result.total).toEqual(money(-60, KZT));
  });

  it("nets a refund against expenses instead of counting it as income, as the donuts do", () => {
    // money back in an expense-only category
    const refund = income(40, demoIds.tag.groceries);
    const summary = monthSummary(
      [income(1000), expense(600, demoIds.tag.groceries), refund],
      [],
      context,
    );
    expect(summary.income.total).toEqual(money(1000, KZT));
    expect(summary.expenses.total).toEqual(money(560, KZT));
    expect(summary.result.total).toEqual(money(440, KZT));
  });

  it("counts interest paid onto a deposit as income that sits in savings", () => {
    const interest = row({
      incomeAccount: A.deposit,
      outcomeAccount: A.deposit,
      income: 70,
      outcome: 0,
      tag: [demoIds.tag.interest],
    });
    const summary = monthSummary(
      [income(1000), expense(600), toSavings(100), interest],
      [],
      context,
    );
    expect(summary.income.total).toEqual(money(1070, KZT));
    expect(summary.result.total).toEqual(money(470, KZT));
    expect(summary.result.inSavings).toEqual(money(170, KZT));
    expect(summary.result.onAccounts).toEqual(money(300, KZT));
  });

  it("values a move into foreign-currency savings by what left the account", () => {
    const bought = row({
      outcomeAccount: A.card,
      outcomeInstrument: KZT,
      outcome: 51_000,
      incomeAccount: A.savingsUsd,
      incomeInstrument: USD,
      income: 100,
    });
    const summary = monthSummary([income(60_000), bought], [], context);
    expect(summary.result.inSavings).toEqual(money(51_000, KZT));
    expect(summary.result.onAccounts).toEqual(money(9000, KZT));
  });
});
