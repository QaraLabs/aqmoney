import { expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { CREDIT_PAYMENTS_KEY, monthBreakdown, monthTotals, PAYEE_CHILD } from "./breakdown.ts";
import type { AnalyticsContext } from "./breakdown.ts";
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
if (!base) {
  throw new Error("fixture changed");
}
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
const on = (date: string, amount: number) => ({ ...salary(date, amount, null), date });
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

const spend = (id: string, amount: number, tag: string, date: string): Transaction => ({
  ...salary(id, 0, null),
  date,
  income: 0,
  outcome: amount,
  tag: [tag],
});

it("reads other days than the month's own when given them", () => {
  const b = monthBreakdown(
    [on("2026-09-14", 1), on("2026-09-15", 10), on("2026-10-14", 20), on("2026-10-15", 300)],
    OCT,
    "income",
    "category",
    ctx,
    {
      range: { from: "2026-09-15", to: "2026-10-15" },
      compare: [{ from: "2026-08-15", to: "2026-09-15" }],
    },
  );
  expect([b.total, b.previous]).toEqual([money(30, KZT), money(1, KZT)]);
});

it("keeps only optional categories when asked, in the month and the month before", () => {
  const T = demoIds.tag;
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

const transfer = (
  id: string,
  from: string,
  to: string,
  amount: number,
  overrides: Partial<Transaction> = {},
): Transaction => ({
  ...salary(id, amount, null),
  incomeAccount: to,
  outcomeAccount: from,
  outcome: amount,
  tag: [],
  ...overrides,
});

it("shows credit repayments separately when requested and excludes other transfers", () => {
  const { card, loan, deposit, usdCard } = demoIds.account;
  const everyday = ctx.accountsById.get(card);
  if (!everyday) {
    throw new Error("fixture changed");
  }
  const creditCard = { ...everyday, id: "credit-card", type: "ccard", creditLimit: 15_000 };
  const context = {
    ...ctx,
    accountsById: new Map([...ctx.accountsById, [creditCard.id, creditCard]]),
  };
  const rows = [
    transfer("loan", card, loan, 350),
    transfer("credit-card", card, creditCard.id, 250, {
      income: 1,
      incomeInstrument: demoIds.instrument.USD,
    }),
    transfer("ordinary-card", usdCard, card, 300),
    transfer("savings", card, deposit, 400),
    transfer("disbursement", loan, card, 700),
    transfer("refinancing", creditCard.id, loan, 900),
    transfer("deleted", card, loan, 100, { deleted: true }),
    transfer("previous", card, loan, 200, { date: "2026-09-05" }),
    transfer("purchase", card, card, 400, { income: 0, tag: [demoIds.tag.groceries] }),
  ];
  const ordinary = monthBreakdown(rows, OCT, "expense", "category", context);
  const combined = monthBreakdown(rows, OCT, "expense", "category", context, {
    includeCreditPayments: true,
  });
  expect(ordinary.total).toEqual(money(400, KZT));
  expect(combined.total).toEqual(money(1000, KZT));
  expect(combined.groups[0]).toMatchObject({
    key: CREDIT_PAYMENTS_KEY,
    total: money(600, KZT),
    previous: money(200, KZT),
    share: 0.6,
    transactionIds: ["loan", "credit-card"],
  });
  expect(combined.groups[1]?.share).toBe(0.4);
});

it("keeps repayments in the same total across groupings and comparison periods", () => {
  const { card, loan } = demoIds.account;
  const payment = {
    ...salary("payment", 120, null),
    incomeAccount: loan,
    outcomeAccount: card,
    outcome: 120,
    tag: [demoIds.tag.cafe],
  };
  const rows = [
    payment,
    { ...payment, id: "prior", date: "2026-09-10" },
    { ...payment, id: "purchase", incomeAccount: card, income: 0, outcome: 60 },
  ];
  const options = { includeCreditPayments: true };
  for (const by of ["category", "payee"] as const) {
    const report = monthBreakdown(rows, OCT, "expense", by, ctx, options);
    expect(report.total).toEqual(money(180, KZT));
    expect(report.previous).toEqual(money(120, KZT));
    expect(report.previousByKey.get(CREDIT_PAYMENTS_KEY)).toEqual(money(120, KZT));
    expect(report.largest[0]).toMatchObject({ id: "payment", groupKey: CREDIT_PAYMENTS_KEY });
    const optional = monthBreakdown(rows, OCT, "expense", by, ctx, { ...options, optional: true });
    expect(optional.total).toEqual(money(60, KZT));
    expect(optional.previous).toEqual(money(0, KZT));
    expect(monthBreakdown(rows, OCT, "income", by, ctx, options).total).toEqual(money(0, KZT));
  }
});

it("totals every month in one pass as the breakdown does one at a time", () => {
  const all = d.transaction ?? [];
  for (const kind of ["expense", "income"] as const) {
    const totals = monthTotals(all, kind, ctx, true);
    expect(totals.size).toBeGreaterThan(6);
    for (const [month, total] of totals) {
      expect(total).toEqual(
        monthBreakdown(all, month, kind, "category", ctx, { includeCreditPayments: true }).total,
      );
    }
  }
});
