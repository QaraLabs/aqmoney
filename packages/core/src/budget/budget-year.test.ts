import { describe, expect, it } from "vite-plus/test";

import { monthBreakdown } from "#/lib/breakdown.ts";
import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { money, toUnits } from "#/lib/money.ts";
import { monthSchema } from "#/lib/month.ts";
import { buildRateTable } from "#/lib/rates.ts";
import { buildBudget } from "#/shared/api/zenmoney/budgets.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";

import { copiedRow } from "./budget.ts";
import { budgetYear } from "./budget-year.ts";

const d = demoDiff(new Date(2026, 10, 18));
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
const NOV = monthSchema.parse("2026-11");

const year = budgetYear({
  year: 2026,
  monthStartDay: 1,
  currency: KZT,
  rates: new Map((d.instrument ?? []).map((i) => [i.id, i])),
  tags,
  tagsById: ctx.tagsById,
  accountsById: ctx.accountsById,
  budgets: d.budget ?? [],
  markers: d.reminderMarker ?? [],
  // up to the demo's today, as the page does
  breakdown: (month, kind) =>
    month <= NOV ? monthBreakdown(d.transaction ?? [], month, kind, "category", ctx) : undefined,
});

describe("budget year", () => {
  it("lays the months side by side, a category's subcategories and own part under it", () => {
    expect(year.months).toHaveLength(12);
    const ids = year.expense.lines.map((l) => l.id);
    const food = ids.indexOf(T.food);
    expect(year.expense.lines[food]?.role).toBe("sum");
    expect(ids.indexOf(T.groceries)).toBeGreaterThan(food);
    expect(ids).toContain(`${T.food}:own`);
    // November is the month budget as Budget shows it
    const groceries = year.expense.lines.find((l) => l.id === T.groceries);
    expect(groceries?.cells[10]).toMatchObject({ locked: true, plan: { units: toUnits(60_000) } });
    expect(year.expense.totals[10]?.plan.units).toBe(toUnits(285_000));
  });

  it("compares each month's total with what was recorded in planned categories only", () => {
    const nov = year.expense.totals[10];
    const planned = year.expense.lines
      .filter((l) => l.role !== "sum" && (l.cells[10]?.plan.units ?? 0) > 0)
      .reduce((sum, l) => sum + (l.cells[10]?.actual.units ?? 0), 0);
    expect(nov?.inPlan.units).toBe(planned);
    expect(nov?.actual.units).toBeGreaterThan(planned);
  });

  it("keeps a category's row in a month without a plan, at its stored plan or nothing", () => {
    const groceries = year.expense.lines.find((l) => l.id === T.groceries);
    expect(groceries?.cells[11]).toMatchObject({ plan: { units: 0 }, actual: { units: 0 } });
    expect(groceries?.cells[11]?.row).toBeUndefined();
  });

  it("nets income against expenses", () => {
    const nov = year.net[10];
    const income = year.income.totals[10];
    const expense = year.expense.totals[10];
    expect(nov?.plan.units).toBe((income?.plan.units ?? 0) - (expense?.plan.units ?? 0));
  });

  it("copies one side's plan and lock to another month and keeps the target's other side", () => {
    const salary = (d.budget ?? []).find((b) => b.tag === T.salary);
    const rent = (d.budget ?? []).find((b) => b.tag === T.rent);
    const DEC = monthSchema.parse("2026-12");
    expect(
      copiedRow({ month: DEC, tag: T.salary, kind: "income" }, salary, undefined, 1),
    ).toMatchObject({ date: "2026-12-01", income: 650_000, incomeLock: true, outcomeLock: false });
    // an unlocked plan copies as unlocked: the target month's own planned operations
    const target = buildBudget(
      { month: DEC, tag: T.rent, outcome: money(5, KZT), income: money(7, KZT) },
      { user: 1 },
    );
    expect(copiedRow({ month: DEC, tag: T.rent, kind: "expense" }, rent, target, 1)).toMatchObject({
      outcome: 0,
      outcomeLock: false,
      income: 7,
      incomeLock: true,
    });
  });
});
