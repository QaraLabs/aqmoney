import { describe, expect, it } from "vite-plus/test";

import { monthBreakdown } from "#/lib/breakdown.ts";
import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { money, toUnits } from "#/lib/money.ts";
import { monthSchema } from "#/lib/month.ts";
import { buildRateTable } from "#/lib/rates.ts";
import { transactionOf } from "#/lib/schedule.ts";
import { buildBudget } from "#/shared/api/zenmoney/budgets.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";

import { budgetRow, budgetView, coverOverspending, groupShape, leftOfPlan } from "./budget.ts";

const d = demoDiff(new Date(2026, 10, 18));
const NOV = monthSchema.parse("2026-11");
const KZT = demoIds.instrument.KZT;
const T = demoIds.tag;
const tags = d.tag ?? [];
const ctx: AnalyticsContext = {
  monthStartDay: 1,
  accountsById: new Map((d.account ?? []).map((a) => [a.id, a])),
  tagsById: new Map(tags.map((t) => [t.id, t])),
  merchantsById: new Map((d.merchant ?? []).map((m) => [m.id, m])),
  rates: buildRateTable({
    base: KZT,
    instruments: d.instrument ?? [],
    days: [],
    maxAgeDays: 0,
    today: "2027-01-01",
  }),
};

const sumUnits = (values: ReadonlyArray<{ units: number }>) =>
  values.reduce((sum, value) => sum + value.units, 0);

const view = (
  kind: "expense" | "income",
  budgets = d.budget ?? [],
  options: Partial<Parameters<typeof budgetView>[0]> = {},
) =>
  budgetView({
    month: NOV,
    monthStartDay: 1,
    kind,
    currency: KZT,
    rates: new Map((d.instrument ?? []).map((i) => [i.id, i])),
    tags,
    tagsById: ctx.tagsById,
    accountsById: ctx.accountsById,
    budgets: budgets.filter((b) => b.date === "2026-11-01"),
    markers: d.reminderMarker ?? [],
    breakdown: monthBreakdown(d.transaction ?? [], NOV, kind, "category", ctx),
    ...options,
  });

const limit = (tag: string, amount: number) => ({
  ...buildBudget({ month: NOV, tag, outcome: money(amount, KZT) }, { user: 1 }),
  outcomeLock: true,
});

const rentAhead = (state: "planned" | "processed") =>
  view("expense", undefined, {
    markers: (d.reminderMarker ?? []).map((mk) =>
      mk.tag?.includes(T.rent) ? { ...mk, state } : mk,
    ),
  }).groups.find((g) => g.tag.id === T.home)?.ahead.units;

describe("budget", () => {
  it("adds subcategory plans into their category and takes an unlocked plan from planned operations", () => {
    const { groups } = view("expense");
    const food = groups.find((g) => g.tag.id === T.food);
    expect(food?.plan.units).toBe(toUnits(80_000));
    expect(food?.lines.find((l) => l.tag.id === T.groceries)).toMatchObject({ locked: true });
    // rent's row is 0 and unlocked: its plan is the month's rent operation
    const rent = groups.find((g) => g.tag.id === T.home)?.lines.find((l) => l.tag.id === T.rent);
    expect(rent).toMatchObject({ locked: false, plan: { units: toUnits(180_000) } });
    // the category's actual is everything under it
    expect(rent?.actual.units).toBe(toUnits(180_000));
  });

  it("says what a category still has to pay, and counts none of it once it is recorded", () => {
    expect(rentAhead("planned")).toBe((rentAhead("processed") ?? 0) + toUnits(180_000));
  });

  it("sums the plans and shows the month's whole side as actual", () => {
    const expense = view("expense");
    // food 80 000, rent 180 000, and the gym's missed operation: an unlocked plan counts it
    expect(expense.plan.units).toBe(toUnits(285_000));
    expect(view("income").groups.find((g) => g.tag.id === T.salary)?.plan.units).toBe(
      toUnits(650_000),
    );
  });

  it("adds scheduled and recorded repayments as a separate expense line", () => {
    const [marker] = d.reminderMarker ?? [];
    if (!marker) {
      throw new Error("missing reminder marker");
    }
    const payment = {
      ...marker,
      date: "2026-11-20",
      tag: null,
      incomeAccount: demoIds.account.loan,
      outcomeAccount: demoIds.account.card,
      incomeInstrument: KZT,
      outcomeInstrument: KZT,
      income: 55_000,
      outcome: 55_000,
    };
    const recorded = transactionOf({ ...payment, income: 45_000, outcome: 45_000 }, payment.date);
    const withRepayments = view("expense", [], {
      repaymentRates: ctx.rates,
      markers: [payment, { ...payment, state: "deleted" }],
      breakdown: monthBreakdown([recorded], NOV, "expense", "category", ctx, {
        includeCreditPayments: true,
      }),
    });
    expect(withRepayments.repayments).toEqual({
      plan: money(55_000, KZT),
      actual: money(45_000, KZT),
      inPlan: money(45_000, KZT),
    });
    expect(withRepayments.plan).toEqual(money(55_000, KZT));
    expect(leftOfPlan("expense", withRepayments).value).toEqual(money(10_000, KZT));
    expect(view("expense", [], { markers: [payment] }).repayments).toBeUndefined();
  });

  it("sets one side of a row and keeps the other", () => {
    const salary = (d.budget ?? []).find((b) => b.tag === T.salary);
    const row = budgetRow(
      { month: NOV, tag: T.salary, kind: "expense", amount: toUnits(1500.5) },
      salary,
      demoIds.user,
    );
    expect(row).toMatchObject({ outcome: 1500.5, outcomeLock: true, income: 650_000 });
    expect(
      budgetRow({ month: NOV, tag: T.salary, kind: "expense", amount: null }, row, 1),
    ).toMatchObject({ outcome: 0, outcomeLock: false, incomeLock: true });
  });

  it("reads what is left by side: overspending is negative, income short of plan is still to come", () => {
    const short = { plan: money(100, KZT), inPlan: money(70, KZT) };
    const over = { plan: money(100, KZT), inPlan: money(130, KZT) };
    expect(leftOfPlan("expense", short)).toEqual({ value: money(30, KZT), over: false });
    expect(leftOfPlan("expense", over)).toEqual({ value: money(-30, KZT), over: true });
    expect(leftOfPlan("income", short)).toEqual({ value: money(30, KZT), over: false });
    expect(leftOfPlan("income", over)).toEqual({ value: money(30, KZT), over: true });
  });

  it("counts against the plans only what was recorded in the categories that have one", () => {
    const { groups, inPlan, actual } = view("expense");
    const line = (id: string) =>
      groups.flatMap((g) => [g, ...g.lines]).find((l) => l.tag.id === id)?.inPlan.units ?? 0;
    // food has plans on two of its subcategories, home on rent alone
    const food = groups.find((g) => g.tag.id === T.food);
    expect(food?.inPlan.units).toBe(line(T.groceries) + line(T.cafe));
    expect(inPlan.units).toBe(sumUnits(groups.map((g) => g.inPlan)));
    expect(inPlan.units).toBeLessThan(actual.units);
    for (const group of groups.filter((g) => g.plan.units === 0)) {
      expect(group.inPlan.units).toBe(0);
    }
  });

  it("lets a plan on a category cover everything under it", () => {
    const budgets = [
      buildBudget({ month: NOV, tag: T.food, outcome: money(90_000, KZT) }, { user: 1 }),
    ].map((b) => ({ ...b, outcomeLock: true }));
    const food = view("expense", budgets).groups.find((g) => g.tag.id === T.food);
    expect(food?.inPlan).toEqual(food?.actual);
  });

  it("folds a category to its row unless that hides a limit or an overspent part", () => {
    const shape = (tag: string, budgets: Array<ReturnType<typeof limit>>) => {
      const group = view("expense", budgets).groups.find((g) => g.tag.id === tag);
      if (!group) {
        throw new Error("missing category");
      }
      return groupShape(group, "expense");
    };
    const food = (...budgets: Array<ReturnType<typeof limit>>) => shape(T.food, budgets);
    // no limit, or one on the category itself: its row says it all, and the limit is typed there
    expect(food()).toMatchObject({ typed: true, measured: false, open: false });
    expect(food(limit(T.food, 1))).toMatchObject({ typed: true, measured: true, open: false });
    // a limit on one subcategory measures only that part
    expect(food(limit(T.groceries, 60_000))).toMatchObject({
      typed: false,
      measured: false,
      open: true,
    });
    // and the category's own limit is then typed on its own line, with nothing recorded there too
    const own = shape(T.transport, [limit(T.taxi, 1000)]).lines.find(
      (line) => line.tag.id === T.transport,
    );
    expect(own).toMatchObject({ actual: { units: 0 }, plan: { units: 0 } });
    // the whole keeps to its limit while a part of it does not
    expect(food(limit(T.food, 900_000), limit(T.groceries, 1))).toMatchObject({
      measured: true,
      open: true,
    });
  });

  it("covers overspending where the limits are, and leaves the rest alone", () => {
    const cover = (...budgets: ReadonlyArray<ReturnType<typeof limit>>) => {
      const raised = coverOverspending(view("expense", [...budgets], { markers: [] }).groups);
      const tagsRaised = new Set(raised.map(({ line }) => line.tag.id));
      const after = view(
        "expense",
        [
          ...budgets.filter((b) => b.tag === null || !tagsRaised.has(b.tag)),
          ...raised.map(({ line, amount }) =>
            budgetRow(
              { month: NOV, tag: line.tag.id, kind: "expense", amount: amount.units },
              line.row,
              1,
            ),
          ),
        ],
        { markers: [] },
      );
      expect(coverOverspending(after.groups)).toEqual([]);
      expect(after.groups.filter((g) => leftOfPlan("expense", g).over)).toEqual([]);
      return { raised: [...tagsRaised], after };
    };
    const spent = view("expense").groups.find((g) => g.tag.id === T.food)?.actual.units;

    // on the category alone: everything under it
    const whole = cover(limit(T.food, 1));
    expect(whole.raised).toEqual([T.food]);
    expect(whole.after.plan.units).toBe(spent);
    // on a subcategory alone: the category gets no limit of its own
    expect(cover(limit(T.groceries, 1)).raised).toEqual([T.groceries]);
    // on both: together exactly what was spent
    const both = cover(limit(T.food, 1), limit(T.groceries, 1));
    expect(new Set(both.raised)).toEqual(new Set([T.food, T.groceries]));
    expect(both.after.plan.units).toBe(spent);
    // within its limit: untouched
    expect(cover(limit(T.food, 900_000)).raised).toEqual([]);
  });

  it("splits the month into its categories and what has none", () => {
    const { groups, uncategorised, actual } = view("expense");
    expect(sumUnits([...groups.map((g) => g.actual), uncategorised])).toBe(actual.units);
  });
});
