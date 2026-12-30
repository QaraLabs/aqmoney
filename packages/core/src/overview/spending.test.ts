import { describe, expect, it } from "vite-plus/test";

import { monthBreakdown } from "#/lib/breakdown.ts";
import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { money } from "#/lib/money.ts";
import { incomeAndExpenses } from "#/lib/month-summary.ts";
import { monthSchema } from "#/lib/month.ts";
import { transactionOf } from "#/lib/schedule.ts";
import { buildRateTable } from "#/lib/rates.ts";
import { buildBudget } from "#/shared/api/zenmoney/budgets.ts";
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
const kzt = (amount: number) => money(amount, ctx.rates.base);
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
    for (let i = 1; i < days.length; i++) {
      expect(days[i]?.total.units).toBe(
        (days[i - 1]?.total.units ?? 0) + (days[i]?.spent.units ?? 0),
      );
    }
  });
});

it("spends on a day what its transactions total, at that day's rate and less refunds", () => {
  const { KZT, USD } = demoIds.instrument;
  const base = transactions[0];
  if (!base) {
    throw new Error("fixture changed");
  }
  const row = {
    ...base,
    deleted: false,
    date: "2026-10-07",
    tag: [demoIds.tag.groceries],
    incomeAccount: demoIds.account.card,
    outcomeAccount: demoIds.account.card,
    incomeInstrument: KZT,
    outcomeInstrument: KZT,
    income: 0,
    outcome: 0,
  };
  const list = [
    {
      ...row,
      incomeAccount: demoIds.account.usdCard,
      outcomeAccount: demoIds.account.usdCard,
      incomeInstrument: USD,
      outcomeInstrument: USD,
      outcome: 10,
    },
    { ...row, income: 1000 },
  ];
  const dated: AnalyticsContext = {
    ...ctx,
    rates: buildRateTable({
      base: KZT,
      instruments: d.instrument ?? [],
      days: [{ date: "2026-10-07", rates: new Map([["usd", 1 / 400]]) }],
      maxAgeDays: 7,
      today: "2026-11-18",
    }),
  };
  expect(incomeAndExpenses(list, dated)).toEqual({ income: kzt(0), expenses: kzt(3000) });
  expect(spendingByDay(list, OCT, dated)[6]?.spent).toEqual(kzt(3000));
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
  if (!spent) {
    throw new Error("no spending");
  }

  it("runs from today to the month's end on top of what was spent", () => {
    const days = plannedByDay([], NOV, ctx, "2026-11-18", spent, []);
    expect(days.map((p) => p.day)).toEqual([18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30]);
    for (const p of days) {
      expect(p.total.units).toBe(spent.units);
    }
  });

  it("adds a coming month's planned payments on their days, and not a processed one", () => {
    const zero = { units: 0, instrument: ctx.rates.base };
    const days = plannedByDay(markers, DEC, ctx, "2026-11-18", zero, []);
    expect(days).toHaveLength(31);
    // the gym on the 2nd, iCloud on the 15th, the rent on the 16th
    const planned = days.filter((p) => p.expenses.units > 0);
    expect(planned.map((p) => p.date)).toEqual(["2026-12-02", "2026-12-15", "2026-12-16"]);
    const sum = planned.reduce((units, p) => units + p.expenses.units, 0);
    expect(days.at(-1)?.total.units).toBe(sum);
  });

  it("counts future transactions alongside overdue and upcoming plans without doubling a linked payment", () => {
    const [gym, cloud, rent] = ["2026-12-02", "2026-12-15", "2026-12-16"].map((date) =>
      markers.find(
        (marker) =>
          marker.state === "planned" &&
          marker.date === date &&
          marker.outcome > 0 &&
          marker.income === 0,
      ),
    );
    if (!gym || !cloud || !rent) {
      throw new Error("missing expense plans");
    }
    const days = plannedByDay([gym, cloud], DEC, ctx, "2026-12-10", spent, [
      transactionOf(cloud, "2026-12-15"),
      transactionOf(rent, "2026-12-16"),
      transactionOf(gym, "2026-12-10", "actual-today"),
    ]);
    expect(days.filter((p) => p.expenses.units !== 0).map((p) => p.date)).toEqual([
      "2026-12-15",
      "2026-12-16",
    ]);
    const overdue = plannedByDay([gym], DEC, ctx, "2026-12-10", spent, []);
    expect(overdue[0]?.expenses.units).toBeGreaterThan(0);
    const withoutMarker = plannedByDay([], DEC, ctx, "2026-12-10", spent, [
      transactionOf(cloud, "2026-12-15"),
      transactionOf(rent, "2026-12-16"),
    ]);
    expect(days.at(-1)?.total).toEqual(withoutMarker.at(-1)?.total);
  });

  it("reserves scheduled credit repayments once when enabled", () => {
    const [marker] = markers;
    if (!marker) {
      throw new Error("missing reminder marker");
    }
    const base = ctx.rates.base;
    const repayment = {
      ...marker,
      state: "planned" as const,
      date: "2026-12-15",
      tag: null,
      incomeAccount: demoIds.account.loan,
      outcomeAccount: demoIds.account.card,
      incomeInstrument: base,
      outcomeInstrument: base,
      income: 55_000,
      outcome: 55_000,
    };
    const today = "2026-12-18";
    const zero = money(0, base);
    const amount = money(55_000, base);
    expect(plannedByDay([repayment], DEC, ctx, today, zero, [], [], true)[0]?.expenses).toEqual(
      amount,
    );
    expect(plannedByDay([repayment], DEC, ctx, today, zero, []).at(-1)?.total).toEqual(zero);
    const recorded = transactionOf(repayment, today);
    expect(spendingByDay([recorded], DEC, ctx, today, true).at(-1)?.total).toEqual(amount);
    expect(
      plannedByDay([repayment], DEC, ctx, today, amount, [recorded], [], true).at(-1)?.total,
    ).toEqual(amount);
  });

  it("spreads the budget left after recorded and future expenses in the same category", () => {
    const marker = markers.find((m) => m.date === "2026-12-02" && m.tag?.[0] && m.outcome > 0);
    const tag = marker?.tag?.[0];
    if (!marker || !tag) {
      throw new Error("missing expense plan");
    }
    const zero = money(0, ctx.rates.base);
    const actual = { ...transactionOf(marker, "2026-12-08"), reminderMarker: null };
    const future = { ...transactionOf(marker, "2026-12-20"), reminderMarker: null };
    const actualTotal = spendingByDay([actual], DEC, ctx, "2026-12-10").at(-1)?.total ?? zero;
    const known = plannedByDay([marker], DEC, ctx, "2026-12-10", actualTotal, [actual, future]);
    const limit = {
      ...zero,
      units: (known.at(-1)?.total.units ?? 0) + money(10_000, ctx.rates.base).units,
    };
    const budget = buildBudget({ month: DEC, tag, outcome: limit }, { user: actual.user });
    const forecast = plannedByDay(
      [marker],
      DEC,
      ctx,
      "2026-12-10",
      actualTotal,
      [actual, future],
      [budget],
    );
    expect(forecast[0]?.budget).toEqual(zero);
    expect(forecast[1]?.budget.units).toBeGreaterThan(0);
    expect(forecast.at(-1)?.total).toEqual(limit);
  });

  it("counts a subcategory's expenses towards the budget of its category", () => {
    const { food, groceries } = demoIds.tag;
    const spent = transactions.find((t) => t.outcome > 0 && t.tag?.[0] === groceries);
    if (!spent) {
      throw new Error("missing groceries");
    }
    const row = { ...spent, date: "2026-12-05", outcome: 90_000 };
    const left = (...limits: Array<[string, number]>) =>
      plannedByDay(
        [],
        DEC,
        ctx,
        "2026-12-10",
        kzt(0),
        [row],
        limits.map(([tag, limit]) =>
          buildBudget({ month: DEC, tag, outcome: kzt(limit) }, { user: 1 }),
        ),
      ).at(-1)?.total;
    expect(left([food, 100_000])).toEqual(kzt(10_000));
    // the category's row plans both, and what is spent in either counts against them together
    expect(left([food, 100_000], [groceries, 50_000])).toEqual(kzt(60_000));
    // with no budget on the category, a subcategory's stands alone
    expect(left([groceries, 50_000], [demoIds.tag.cafe, 20_000])).toEqual(kzt(20_000));
  });

  it("holds what is left of a limit that adds to the month's planned operations", () => {
    const marker = markers.find((m) => m.date === "2026-12-02" && m.tag?.[0] && m.outcome > 0);
    const tag = marker?.tag?.[0];
    if (!marker || !tag) {
      throw new Error("missing expense plan");
    }
    const open = {
      ...buildBudget({ month: DEC, tag, outcome: kzt(10_000) }, { user: 1 }),
      outcomeLock: false,
    };
    const left = (list: Parameters<typeof plannedByDay>[0], rows: typeof transactions) =>
      plannedByDay(list, DEC, ctx, "2026-12-10", kzt(0), rows, [open]).at(-1)?.total;
    // the payment is still to come, and the amount typed beside it is free
    expect(left([marker], [])).toEqual(kzt(10_000 + marker.outcome));
    // paid as planned: the amount beside it is still free
    const paid = { ...transactionOf(marker, "2026-12-08"), reminderMarker: marker.id };
    expect(left([{ ...marker, state: "processed" }], [paid])).toEqual(kzt(10_000));
  });

  it("counts days from the user's month start day", () => {
    const from25 = { ...ctx, monthStartDay: 25 };
    // 2026-10 runs 25 Oct – 24 Nov
    const days = spendingByDay(transactions, OCT, from25);
    expect(days).toHaveLength(31);
    expect(days[0]?.date).toBe("2026-10-25");
    expect(days.at(-1)?.date).toBe("2026-11-24");
    const ahead = plannedByDay(markers, OCT, from25, "2026-11-18", spent, []);
    expect(ahead[0]).toMatchObject({ day: 25, date: "2026-11-18" });
    expect(ahead.at(-1)).toMatchObject({ day: 31, date: "2026-11-24" });
  });

  it("has nothing ahead in a month that has ended", () => {
    expect(plannedByDay(markers, OCT, ctx, "2026-11-18", spent, [])).toEqual([]);
  });
});
