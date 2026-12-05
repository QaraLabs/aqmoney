import { describe, expect, it } from "vite-plus/test";

import { monthBreakdown, type AnalyticsContext } from "#/lib/breakdown.ts";
import { money, toUnits } from "#/lib/money.ts";
import { monthSchema } from "#/lib/month.ts";
import { buildRateTable } from "#/lib/rates.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";

import { budgetRow, budgetView, leftOfPlan } from "./budget.ts";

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

const view = (kind: "expense" | "income") =>
  budgetView({
    month: NOV,
    monthStartDay: 1,
    kind,
    currency: KZT,
    rates: new Map((d.instrument ?? []).map((i) => [i.id, i])),
    tags,
    tagsById: ctx.tagsById,
    accountsById: ctx.accountsById,
    budgets: (d.budget ?? []).filter((b) => b.date === "2026-11-01"),
    markers: d.reminderMarker ?? [],
    breakdown: monthBreakdown(d.transaction ?? [], NOV, kind, "category", ctx),
  });

describe("budget", () => {
  it("adds subcategory plans into their category and takes an unlocked plan from planned operations", () => {
    const { groups } = view("expense");
    const food = groups.find((g) => g.tag.id === T.food);
    expect(food?.plan.units).toBe(toUnits(80000));
    expect(food?.lines.find((l) => l.tag.id === T.groceries)).toMatchObject({ locked: true });
    // rent's row is 0 and unlocked: its plan is the month's rent operation
    const rent = groups.find((g) => g.tag.id === T.home)?.lines.find((l) => l.tag.id === T.rent);
    expect(rent).toMatchObject({ locked: false, plan: { units: toUnits(180000) } });
    // the category's actual is everything under it
    expect(rent?.actual.units).toBe(toUnits(180000));
  });

  it("sums the plans and shows the month's whole side as actual", () => {
    const expense = view("expense");
    // food 80 000, rent 180 000, and the gym's missed operation: an unlocked plan counts it
    expect(expense.plan.units).toBe(toUnits(285000));
    expect(view("income").groups.find((g) => g.tag.id === T.salary)?.plan.units).toBe(
      toUnits(650000),
    );
  });

  it("sets one side of a row and keeps the other", () => {
    const salary = (d.budget ?? []).find((b) => b.tag === T.salary);
    const row = budgetRow(
      { month: NOV, tag: T.salary, kind: "expense", amount: toUnits(1500.5) },
      salary,
      demoIds.user,
    );
    expect(row).toMatchObject({ outcome: 1500.5, outcomeLock: true, income: 650000 });
    expect(
      budgetRow({ month: NOV, tag: T.salary, kind: "expense", amount: null }, row, 1),
    ).toMatchObject({ outcome: 0, outcomeLock: false, incomeLock: true });
  });

  it("reads what is left by side: overspending is negative, income short of plan is still to come", () => {
    const short = { plan: money(100, KZT), actual: money(70, KZT) };
    const over = { plan: money(100, KZT), actual: money(130, KZT) };
    expect(leftOfPlan("expense", short)).toEqual({ value: money(30, KZT), over: false });
    expect(leftOfPlan("expense", over)).toEqual({ value: money(-30, KZT), over: true });
    expect(leftOfPlan("income", short)).toEqual({ value: money(30, KZT), over: false });
    expect(leftOfPlan("income", over)).toEqual({ value: money(30, KZT), over: true });
  });
});
