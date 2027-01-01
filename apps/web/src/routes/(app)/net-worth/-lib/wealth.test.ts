import { describe, expect, it } from "vite-plus/test";

import { monthBreakdown } from "@aqmoney/core/lib/breakdown.ts";
import type { AnalyticsContext } from "@aqmoney/core/lib/breakdown.ts";
import { sumMoney } from "@aqmoney/core/lib/money.ts";
import { monthSchema, monthsBetween } from "@aqmoney/core/lib/month.ts";
import { netWorthByMonth } from "@aqmoney/core/lib/net-worth.ts";
import { buildRateTable } from "@aqmoney/core/lib/rates.ts";
import { accountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { demoDiff } from "@aqmoney/core/shared/api/zenmoney/fixture.ts";

import { interestTagIds } from "@aqmoney/core/lib/interest.ts";
import { changeBetween, keptOf, lanesOf, spansOf, spanUnit, wealthDays } from "./wealth";

const KZT = 10_543;
const today = "2026-11-18";
const demo = demoDiff(new Date("2026-11-18T09:00:00Z"));
const accounts = demo.account ?? [];
const transactions = demo.transaction ?? [];
const ctx: AnalyticsContext = {
  monthStartDay: 1,
  accountsById: new Map(accounts.map((a) => [a.id, a])),
  tagsById: new Map((demo.tag ?? []).map((t) => [t.id, t])),
  merchantsById: new Map((demo.merchant ?? []).map((merchant) => [merchant.id, merchant])),
  rates: buildRateTable({
    base: KZT,
    instruments: demo.instrument ?? [],
    days: [],
    maxAgeDays: 8,
    today,
  }),
};
const days = wealthDays({
  accounts,
  transactions,
  period: { from: "2025-12-01", to: "2026-11-19" },
  ctx,
  interestTags: interestTagIds(demo.tag ?? []),
});
const spans = spansOf(days.dates, "month", 1);
const months = monthsBetween(monthSchema.parse("2025-12"), monthSchema.parse("2026-11"));

describe("net worth by day", () => {
  it("ends every month where the month chart does", () => {
    const worth = netWorthByMonth(accounts, transactions, months, ctx.rates, today, 1);
    expect(spans.map((s) => [s.month, days.total[s.to]])).toEqual(
      worth.map((w) => [w.month, w.total]),
    );
  });

  it("steps from one evening to another without a remainder", () => {
    for (const [from, to] of [
      [0, days.dates.length - 1],
      [40, 97],
      [180, 181],
    ] as const) {
      const change = changeBetween(days, from, to);
      expect(sumMoney(KZT, [change.opening, ...change.steps.map((s) => s.value)])).toEqual(
        change.closing,
      );
    }
  });

  it("counts the income and expenses the reports count", () => {
    for (const span of spans) {
      const reported = (kind: "income" | "expense") =>
        monthBreakdown(transactions, span.month, kind, "category", ctx).total.units;
      const change = changeBetween(days, span.from, span.to);
      const { steps } = change;
      const of = (...kinds: ReadonlyArray<string>) =>
        steps.reduce((sum, s) => sum + (kinds.includes(s.kind) ? s.value.units : 0), 0);
      expect(of("income", "interest")).toBe(reported("income"));
      expect(-of("expenses")).toBe(reported("expense"));
      const kept = reported("income") - reported("expense");
      expect(keptOf(change)).toEqual({
        value: { units: kept, instrument: KZT },
        share: kept / reported("income"),
      });
    }
  });

  it("draws a short period in weeks or days, from Monday, without losing a day", () => {
    const week = days.dates.slice(-31);
    expect(spanUnit(week.length - 1)).toBe("week");
    expect(spanUnit(7)).toBe("day");
    const weeks = spansOf(week, "week", 1);
    // the first and last are cut to the period: 2026-10-20 is a Tuesday, 2026-11-18 a Wednesday
    expect(weeks.map((s) => [s.first, s.last])).toEqual([
      ["2026-10-20", "2026-10-25"],
      ["2026-10-26", "2026-11-01"],
      ["2026-11-02", "2026-11-08"],
      ["2026-11-09", "2026-11-15"],
      ["2026-11-16", "2026-11-18"],
    ]);
    expect(weeks.map((s) => s.from)).toEqual([0, ...weeks.slice(0, -1).map((s) => s.to)]);
    expect(spansOf(week, "day", 1)).toHaveLength(30);
  });

  it("keeps the money in the lanes, whatever moves between them", () => {
    const { lanes, moves } = lanesOf(days, spans, (id) => {
      const account = ctx.accountsById.get(id);
      return account ? accountGroup(account) : null;
    });
    for (const [i, day] of [0, ...spans.map((s) => s.to)].entries()) {
      expect(
        sumMoney(
          KZT,
          lanes.flatMap((lane) => lane.values[i] ?? []),
        ),
      ).toEqual(days.total[day]);
    }
    expect(moves.some((move) => move.from === "accounts" && move.to === "savings")).toBe(true);
    expect(moves.every((move) => move.from !== move.to && move.value.units > 0)).toBe(true);
  });
});
