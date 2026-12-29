import { describe, expect, it } from "vite-plus/test";

import { monthBreakdown } from "#/lib/breakdown.ts";
import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { monthSchema } from "#/lib/month.ts";
import { buildRateTable } from "#/lib/rates.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";

import { categorySpending } from "./category-spending.ts";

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

describe("category spending", () => {
  it("ends each month at the category's total in the breakdown", () => {
    const nov = monthBreakdown(transactions, NOV, "expense", "category", ctx);
    const oct = monthBreakdown(transactions, OCT, "expense", "category", ctx);
    const both = nov.groups.filter((g) => g.key !== "" && oct.groups.some((o) => o.key === g.key));
    expect(both.length).toBeGreaterThan(0);
    for (const g of both) {
      const lines = categorySpending(transactions, nov, [oct], g.key, ctx, "2026-11-30");
      expect(lines.current.at(-1)?.total).toEqual(g.total);
      expect(lines.previous.at(-1)?.total).toEqual(oct.groups.find((o) => o.key === g.key)?.total);
    }
  });

  it("draws nothing to compare with when there is no base", () => {
    const nov = monthBreakdown(transactions, NOV, "expense", "category", ctx);
    const key = nov.groups.find((g) => g.key !== "")?.key ?? "";
    expect(categorySpending(transactions, nov, [], key, ctx, "2026-11-30").previous).toEqual([]);
  });
});
