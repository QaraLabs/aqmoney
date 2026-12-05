import { describe, expect, it } from "vite-plus/test";

import { monthBreakdown, type AnalyticsContext } from "#/lib/breakdown.ts";
import { monthSchema } from "#/lib/month.ts";
import { buildRateTable } from "#/lib/rates.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";

import { averageSpending, plannedByDay, spendingByDay } from "./spending.ts";

const d = demoDiff(new Date(2026, 10, 18));
const transactions = d.transaction ?? [];
const ctx: AnalyticsContext = {
  monthStartDay: 1,
  accountsById: new Map((d.account ?? []).map((a) => [a.id, a])),
  tagsById: new Map((d.tag ?? []).map((t) => [t.id, t])),
  merchantsById: new Map((d.merchant ?? []).map((m) => [m.id, m])),
  rates: buildRateTable({
    base: demoIds.instrument.KZT,
    instruments: d.instrument ?? [],
    days: [],
    maxAgeDays: 0,
    today: "2027-01-01",
  }),
};
const OCT = monthSchema.parse("2026-10");
const NOV = monthSchema.parse("2026-11");
const DEC = monthSchema.parse("2026-12");
const markers = d.reminderMarker ?? [];

describe("spending by day", () => {
  it("runs through every day of a past month and ends at the month's expenses", () => {
    const days = spendingByDay(transactions, OCT, ctx);
    expect(days).toHaveLength(31);
    expect(days[0]?.date).toBe("2026-10-01");
    expect(days.at(-1)?.total).toEqual(
      monthBreakdown(transactions, OCT, "expense", "category", ctx).total,
    );
  });

  it("stops at the day given and never goes down without a refund", () => {
    const days = spendingByDay(transactions, OCT, ctx, "2026-10-10");
    expect(days).toHaveLength(10);
    for (let i = 1; i < days.length; i++)
      expect(days[i]?.total.units).toBe(
        (days[i - 1]?.total.units ?? 0) + (days[i]?.spent.units ?? 0),
      );
  });
});

describe("average spending", () => {
  it("averages months day by day, a shorter month holding its last total", () => {
    const sep = monthSchema.parse("2026-09");
    const lines = [spendingByDay(transactions, sep, ctx), spendingByDay(transactions, OCT, ctx)];
    const average = averageSpending(lines, demoIds.instrument.KZT);
    expect(average).toHaveLength(31);
    expect(average[30]?.date).toBe("2026-10-31");
    const total = (i: number, j: number) => lines[i]?.[j]?.total.units ?? 0;
    expect(average[9]?.total.units).toBe(Math.round((total(0, 9) + total(1, 9)) / 2));
    expect(average[30]?.total.units).toBe(Math.round((total(0, 29) + total(1, 30)) / 2));
  });
});

describe("planned by day", () => {
  const spent = spendingByDay(transactions, NOV, ctx, "2026-11-18").at(-1)?.total;
  if (!spent) throw new Error("no spending");

  it("runs from today to the month's end on top of what was spent", () => {
    const days = plannedByDay(markers, NOV, ctx, "2026-11-18", spent);
    expect(days.map((p) => p.day)).toEqual([18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30]);
    for (const p of days) expect(p.total.units).toBe(spent.units);
  });

  it("adds a coming month's planned payments on their days, and not a processed one", () => {
    const zero = { units: 0, instrument: ctx.rates.base };
    const days = plannedByDay(markers, DEC, ctx, "2026-11-18", zero);
    expect(days).toHaveLength(31);
    // the gym on the 2nd, iCloud on the 15th, the rent on the 16th
    const planned = days.filter((p) => p.expenses.units > 0);
    expect(planned.map((p) => p.date)).toEqual(["2026-12-02", "2026-12-15", "2026-12-16"]);
    const sum = planned.reduce((units, p) => units + p.expenses.units, 0);
    expect(days.at(-1)?.total.units).toBe(sum);
  });

  it("counts days from the user's month start day", () => {
    const from25 = { ...ctx, monthStartDay: 25 };
    // 2026-10 runs 25 Oct – 24 Nov
    const days = spendingByDay(transactions, OCT, from25);
    expect(days).toHaveLength(31);
    expect(days[0]?.date).toBe("2026-10-25");
    expect(days.at(-1)?.date).toBe("2026-11-24");
    const ahead = plannedByDay(markers, OCT, from25, "2026-11-18", spent);
    expect(ahead[0]).toMatchObject({ day: 25, date: "2026-11-18" });
    expect(ahead.at(-1)).toMatchObject({ day: 31, date: "2026-11-24" });
  });

  it("has nothing ahead in a month that has ended", () => {
    expect(plannedByDay(markers, OCT, ctx, "2026-11-18", spent)).toEqual([]);
  });
});
