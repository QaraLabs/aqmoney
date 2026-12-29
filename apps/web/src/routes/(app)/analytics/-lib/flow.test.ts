import { expect, it } from "vite-plus/test";

import { monthBreakdown } from "@aqmoney/core/lib/breakdown.ts";
import type { AnalyticsContext } from "@aqmoney/core/lib/breakdown.ts";
import { money } from "@aqmoney/core/lib/money.ts";
import { monthSchema } from "@aqmoney/core/lib/month.ts";
import { buildRateTable } from "@aqmoney/core/lib/rates.ts";
import { demoDiff, demoIds } from "@aqmoney/core/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

import { cashFlow, TOTAL } from "./flow.ts";

const d = demoDiff(new Date(2026, 10, 18));
const KZT = demoIds.instrument.KZT;
const T = demoIds.tag;
const OCT = monthSchema.parse("2026-10");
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
const base = d.transaction?.[0];
if (!base) {
  throw new Error("fixture changed");
}

const row = (tag: string, income: number, outcome: number, i: number): Transaction => ({
  ...base,
  id: `${tag}-${i}`,
  deleted: false,
  date: "2026-10-05",
  incomeAccount: demoIds.account.card,
  outcomeAccount: demoIds.account.card,
  income,
  outcome,
  incomeInstrument: KZT,
  outcomeInstrument: KZT,
  tag: [tag],
  merchant: null,
  payee: null,
});
/** Rows as [tag, amount]: money in above zero, money out below. */
const flowOf = (...rows: ReadonlyArray<readonly [string, number]>) => {
  const list = rows.map(([tag, amount], i) =>
    row(tag, Math.max(amount, 0), Math.max(-amount, 0), i),
  );
  return cashFlow(
    monthBreakdown(list, OCT, "income", "category", ctx),
    monthBreakdown(list, OCT, "expense", "category", ctx),
  );
};
const amounts = (flow: ReturnType<typeof flowOf>) =>
  Object.fromEntries((flow?.nodes ?? []).map((n) => [n.key, n.total]));
/** What flows into and out of the total. */
const sides = (flow: ReturnType<typeof flowOf>) => {
  const add = (end: "source" | "target") =>
    (flow?.links ?? []).filter((l) => l[end] === TOTAL).reduce((sum, l) => sum + l.total.units, 0);
  return [add("target"), add("source")];
};

it("splits income into what was kept and the categories, and those into subcategories", () => {
  const flow = flowOf([T.salary, 1000], [T.groceries, -300], [T.cafe, -100], [T.food, -50]);
  expect(amounts(flow)).toEqual({
    [`income:${T.salary}`]: money(1000, KZT),
    total: money(1000, KZT),
    kept: money(550, KZT),
    [`expense:${T.food}`]: money(450, KZT),
    [`expense:${T.food}/${T.groceries}`]: money(300, KZT),
    [`expense:${T.food}/${T.cafe}`]: money(100, KZT),
    [`expense:${T.food}/rest`]: money(50, KZT),
  });
});

it("takes what was overspent from the balance", () => {
  const flow = flowOf([T.salary, 100], [T.groceries, -300]);
  expect(amounts(flow)).toMatchObject({ balance: money(200, KZT), total: money(300, KZT) });
  expect(amounts(flow)["kept"]).toBeUndefined();
  expect(sides(flow)).toEqual([money(300, KZT).units, money(300, KZT).units]);
});

it("shows a category that got back more than it spent as refunds", () => {
  const flow = flowOf([T.salary, 1000], [T.groceries, -300], [T.transport, 50]);
  expect(amounts(flow)).toMatchObject({ refunds: money(50, KZT), kept: money(750, KZT) });
  expect(sides(flow)).toEqual([money(1050, KZT).units, money(1050, KZT).units]);
});

it("is nothing without income or expenses", () => {
  expect(flowOf()).toBeNull();
});
