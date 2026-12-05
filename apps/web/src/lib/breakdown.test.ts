import { expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { monthBreakdown, PAYEE_CHILD, type AnalyticsContext } from "./breakdown.ts";
import { money } from "./money.ts";
import { monthSchema } from "./month.ts";
import { buildRateTable } from "./rates.ts";

const d = demoDiff(new Date(2026, 10, 18));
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
const base = d.transaction?.[0];
if (!base) throw new Error("fixture changed");
const KZT = demoIds.instrument.KZT;
const salary = (id: string, amount: number, payee: string | null): Transaction => ({
  ...base,
  id,
  deleted: false,
  date: "2026-10-05",
  incomeAccount: demoIds.account.card,
  outcomeAccount: demoIds.account.card,
  income: amount,
  outcome: 0,
  incomeInstrument: KZT,
  outcomeInstrument: KZT,
  tag: [demoIds.tag.salary],
  merchant: null,
  payee,
});
const OCT = monthSchema.parse("2026-10");

it("splits a category with no subcategories by payee, largest first and no payee last", () => {
  const b = monthBreakdown(
    [
      salary("a", 100, "Acme"),
      salary("b", 300, "Globex"),
      salary("c", 50, "acme "),
      salary("d", 20, null),
    ],
    OCT,
    "income",
    "category",
    ctx,
  );
  const children = b.groups[0]?.children ?? [];
  expect(children.map((c) => [c.payee, c.total])).toEqual([
    ["Globex", money(300, KZT)],
    ["Acme", money(150, KZT)],
    [null, money(20, KZT)],
  ]);
  expect(children.every((c) => c.key.startsWith(PAYEE_CHILD))).toBe(true);
});

it("leaves a category from one payee whole", () => {
  const b = monthBreakdown(
    [salary("a", 100, "Acme"), salary("b", 300, "Acme")],
    OCT,
    "income",
    "category",
    ctx,
  );
  expect(b.groups[0]?.children).toEqual([]);
});

it("keeps only optional categories when asked, in the month and the month before", () => {
  const T = demoIds.tag;
  const spend = (id: string, amount: number, tag: string, date: string): Transaction => ({
    ...salary(id, 0, null),
    date,
    income: 0,
    outcome: amount,
    tag: [tag],
  });
  const b = monthBreakdown(
    [
      spend("a", 300, T.cafe, "2026-10-03"),
      spend("b", 900, T.groceries, "2026-10-03"),
      spend("c", 100, T.cafe, "2026-09-03"),
    ],
    OCT,
    "expense",
    "category",
    ctx,
    { optional: true },
  );
  expect(b.total).toEqual(money(300, KZT));
  expect(b.previous).toEqual(money(100, KZT));
  expect(b.groups.map((g) => g.key)).toEqual([T.food]);
});
