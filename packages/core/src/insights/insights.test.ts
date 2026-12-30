import { describe, expect, it } from "vite-plus/test";

import { monthBreakdown } from "#/lib/breakdown.ts";
import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { money } from "#/lib/money.ts";
import { monthSchema } from "#/lib/month.ts";
import { buildRateTable } from "#/lib/rates.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import {
  categoryShifts,
  mostFrequentPayee,
  regularPayments,
  standoutPurchase,
} from "./insights.ts";

const d = demoDiff(new Date(2026, 10, 18));
const { KZT, USD } = demoIds.instrument;
const ctx: AnalyticsContext = {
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
const kzt = (amount: number) => money(amount, KZT);
const TODAY = "2026-12-20";

const [template] = d.transaction ?? [];
let made = 0;
function paid(
  date: string,
  payee: string,
  outcome: number,
  more: Partial<Transaction> = {},
): Transaction {
  if (!template) {
    throw new Error("fixture changed");
  }
  return {
    ...template,
    id: `t${++made}`,
    deleted: false,
    date,
    merchant: null,
    payee,
    tag: [demoIds.tag.leisure],
    incomeAccount: demoIds.account.card,
    outcomeAccount: demoIds.account.card,
    incomeInstrument: KZT,
    outcomeInstrument: KZT,
    income: 0,
    outcome,
    opIncome: null,
    opIncomeInstrument: null,
    opOutcome: null,
    opOutcomeInstrument: null,
    ...more,
  };
}
const months = ["2026-09", "2026-10", "2026-11", "2026-12"];
const monthly = (payee: string, amounts: ReadonlyArray<number>, more?: Partial<Transaction>) =>
  amounts.map((amount, i) => paid(`${months.at(i - amounts.length)}-05`, payee, amount, more));

const on = (tag: string) => ({ tag: [tag] });

describe("regular payments", () => {
  it("are paid about once a month, up to now", () => {
    const found = regularPayments(
      [
        ...monthly("Rent", [180_000, 180_000, 180_000]),
        ...monthly("Power", [8000, 11_000, 9000]),
        // twice is a coincidence
        ...monthly("Gym", [12_000, 12_000]),
        // stopped in October
        paid("2026-08-05", "Old", 900),
        paid("2026-09-05", "Old", 900),
        paid("2026-10-05", "Old", 900),
        // a shop, not a bill
        ...["01", "08", "15"].map((day) => paid(`2026-12-${day}`, "Shop", 5000)),
      ],
      ctx,
      TODAY,
    );
    expect(found.map((each) => [each.payee, each.amount, each.before])).toEqual([
      ["Rent", kzt(180_000), null],
      ["Power", kzt(9000), null],
    ]);
  });

  it("name the old price only when it had been one price", () => {
    const [music] = regularPayments(monthly("Music", [2990, 2990, 3790]), ctx, TODAY);
    expect(music).toMatchObject({ charged: kzt(3790), before: kzt(2990) });
  });

  it("take no exchange rate for a new price", () => {
    const dollars = monthly("Cloud", [4700, 5000, 5300], {
      opOutcome: 9.99,
      opOutcomeInstrument: USD,
    });
    expect(regularPayments(dollars, ctx, TODAY)[0]).toMatchObject({
      charged: money(9.99, USD),
      before: null,
    });
  });
});

const breakdown = (transactions: ReadonlyArray<Transaction>) =>
  monthBreakdown(transactions, monthSchema.parse("2026-12"), "expense", "category", ctx);

it("names the categories that moved by enough to feel", () => {
  const { leisure, taxi, rent, coffee } = demoIds.tag;
  const shifts = categoryShifts(
    breakdown([
      paid("2026-11-02", "a", 100_000, on(rent)),
      paid("2026-12-02", "a", 104_000, on(rent)),
      paid("2026-11-03", "b", 20_000, on(leisure)),
      paid("2026-12-03", "b", 50_000, on(leisure)),
      paid("2026-11-04", "c", 30_000, on(taxi)),
      // double, and still nothing against the month
      paid("2026-11-05", "d", 500, on(coffee)),
      paid("2026-12-05", "d", 1000, on(coffee)),
    ]),
  );
  expect(shifts.map((each) => [each.delta, each.change])).toEqual([
    [kzt(30_000), 1.5],
    [kzt(-30_000), -1],
  ]);
});

it("counts a habit, and not a few visits", () => {
  const days = { from: "2026-12-01", to: "2026-12-30" };
  const visits = ["01", "03", "05", "07", "09"].map((day) =>
    paid(`2026-12-${day}`, "Coffee Boom", 1000),
  );
  expect(mostFrequentPayee(visits, ctx, days)).toMatchObject({
    payee: "Coffee Boom",
    count: 5,
    total: kzt(5000),
    average: kzt(1000),
  });
  expect(mostFrequentPayee(visits.slice(1), ctx, days)).toBeUndefined();
});

it("points at the largest purchase that does not come every month", () => {
  const list = [
    ...monthly("Rent", [180_000, 180_000, 180_000]),
    paid("2026-12-12", "Technodom", 90_000),
    paid("2026-12-13", "Shop", 5000),
  ];
  const found = standoutPurchase(
    breakdown(list),
    new Map(list.map((t) => [t.id, t])),
    ctx,
    regularPayments(list, ctx, TODAY),
  );
  expect(found).toMatchObject({ payee: "Technodom", value: kzt(90_000) });
});
