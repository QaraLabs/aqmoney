import { describe, expect, it } from "vite-plus/test";

import { sumMoney } from "#/lib/money.ts";
import { monthsBetween, monthSchema } from "#/lib/month.ts";
import { buildRateTable } from "#/lib/rates.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import { demoDiff } from "#/shared/api/zenmoney/fixture.ts";
import type { Merchant } from "#/shared/api/zenmoney/merchants.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import {
  analyticsRange,
  foldGroups,
  monthBreakdown,
  monthEnd,
  monthStrip,
} from "#/lib/breakdown.ts";
import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { netWorthByMonth } from "#/lib/net-worth.ts";
import { balanceHistoryRows, cashflowByMonth } from "./trends";

const USD = 1;
const RUB = 2;
const KZT = 10_543;
const changed = Date.UTC(2026, 1, 10, 12) / 1000;
const instruments = [
  { id: USD, shortTitle: "USD", rate: 100, changed },
  { id: RUB, shortTitle: "RUB", rate: 1, changed },
  { id: KZT, shortTitle: "KZT", rate: 0.2, changed },
];
const TODAY = "2026-02-20";
// USD is 500 ₸ at the end of January and 510 ₸ from Feb 14
const rates = buildRateTable({
  base: KZT,
  instruments,
  days: [
    { date: "2026-01-31", rates: new Map([["usd", 1 / 500]]) },
    { date: "2026-02-14", rates: new Map([["usd", 1 / 510]]) },
  ],
  maxAgeDays: 40,
  today: TODAY,
});
const JAN = monthSchema.parse("2026-01");
const FEB = monthSchema.parse("2026-02");

function account(a: Partial<Account> & Pick<Account, "id" | "type" | "instrument">): Account {
  return {
    changed,
    user: 1,
    role: null,
    company: null,
    title: a.id,
    syncID: null,
    balance: 0,
    startBalance: 0,
    creditLimit: 0,
    inBalance: true,
    savings: false,
    enableCorrection: false,
    enableSMS: false,
    archive: false,
    private: false,
    capitalization: null,
    percent: null,
    startDate: null,
    endDateOffset: null,
    endDateOffsetInterval: null,
    payoffStep: null,
    payoffInterval: null,
    ...a,
  };
}

const accounts = [
  account({ id: "card", type: "ccard", instrument: KZT, balance: 300_000 }),
  account({ id: "usd", type: "ccard", instrument: USD, balance: 90 }),
  account({ id: "dep", type: "deposit", instrument: KZT, savings: true, balance: 50_000 }),
  account({ id: "loan", type: "loan", instrument: KZT, balance: -100_000 }),
  account({ id: "debt", type: "debt", instrument: KZT, balance: 5000 }),
];
const instrumentOf = new Map(accounts.map((a) => [a.id, a.instrument]));

function tag(id: string, side: "income" | "expense" | "both", parent: string | null = null): Tag {
  return {
    id,
    changed,
    user: 1,
    title: id,
    parent,
    icon: null,
    picture: null,
    color: null,
    showIncome: side !== "expense",
    showOutcome: side !== "income",
    budgetIncome: false,
    budgetOutcome: false,
    required: null,
    archive: false,
    staticId: null,
  };
}
const tags = [
  tag("food", "expense"),
  tag("groceries", "expense", "food"),
  tag("cafe", "expense", "food"),
  tag("clothes", "expense"),
  tag("taxi", "expense"),
  tag("salary", "income"),
  tag("misc", "both"),
];
const merchants: Array<Merchant> = [
  { id: "m1", changed, user: 1, title: "Green Market", mcc: null },
];

let n = 0;
function tx(
  date: string,
  from: string,
  outcome: number,
  to: string,
  income: number,
  more: Partial<Transaction> = {},
): Transaction {
  n += 1;
  return {
    id: `t${String(n).padStart(2, "0")}`,
    changed,
    created: changed,
    user: 1,
    deleted: false,
    hold: null,
    source: null,
    qrCode: null,
    incomeBankID: null,
    outcomeBankID: null,
    incomeAccount: to,
    incomeInstrument: instrumentOf.get(to) ?? KZT,
    income,
    outcomeAccount: from,
    outcomeInstrument: instrumentOf.get(from) ?? KZT,
    outcome,
    tag: null,
    merchant: null,
    payee: null,
    originalPayee: null,
    comment: null,
    date,
    mcc: null,
    reminderMarker: null,
    opIncome: null,
    opIncomeInstrument: null,
    opOutcome: null,
    opOutcomeInstrument: null,
    latitude: null,
    longitude: null,
    ...more,
  };
}
const spend = (date: string, amount: number, category: string, more: Partial<Transaction> = {}) =>
  tx(date, "card", amount, "card", 0, { tag: [category], ...more });
const earn = (date: string, amount: number, category: string, more: Partial<Transaction> = {}) =>
  tx(date, "card", 0, "card", amount, { tag: [category], ...more });

const transactions = [
  // February
  spend("2026-02-02", 10_000, "groceries", { merchant: "m1" }), // t01
  spend("2026-02-03", 3000, "cafe", { payee: " green  market" }), // t02, the same payee
  spend("2026-02-04", 2000, "food"), // t03 on the parent itself
  spend("2026-02-05", 8000, "clothes", { payee: "Shop" }), // t04
  earn("2026-02-09", 1500, "clothes", { payee: "Shop" }), // t05 refund: nets against Clothes
  tx("2026-02-10", "usd", 10, "usd", 0, { tag: ["groceries"] }), // t06 10 $ at 500 ₸
  earn("2026-02-06", 200_000, "salary"), // t07
  earn("2026-02-07", 700, "misc"), // t08 a category on both sides keeps income as income
  tx("2026-02-12", "card", 50_000, "dep", 50_000), // t09 to savings: not an expense
  tx("2026-02-05", "card", 5000, "debt", 5000), // t10 lent: not an expense
  spend("2026-02-11", 99_999, "groceries", { deleted: true }), // t11
  // January
  spend("2026-01-10", 12_000, "groceries"), // t12
  spend("2026-01-11", 2000, "clothes"), // t13
  spend("2026-01-12", 4000, "taxi"), // t14
  earn("2026-01-06", 180_000, "salary"), // t15
];

const ctx: AnalyticsContext = {
  monthStartDay: 1,
  accountsById: new Map(accounts.map((a) => [a.id, a])),
  tagsById: new Map(tags.map((t) => [t.id, t])),
  merchantsById: new Map(merchants.map((m) => [m.id, m])),
  rates,
};
const kzt = (units: number) => ({ units: units * 10_000, instrument: KZT });

describe("month breakdown by category", () => {
  const b = monthBreakdown(transactions, FEB, "expense", "category", ctx);

  it("sums expenses by top-level category with subcategories, refunds netted, transfers left out", () => {
    expect(b.total).toEqual(kzt(26_500));
    expect(b.groups.map((g) => [g.key, g.total.units / 10_000])).toEqual([
      ["food", 20_000],
      ["clothes", 6500],
    ]);
    expect(b.groups[0]?.children.map((c) => [c.key, c.total.units / 10_000])).toEqual([
      ["groceries", 15_000],
      ["cafe", 3000],
      ["food", 2000],
    ]);
    expect(b.groups[0]?.children[0]).toMatchObject({
      share: 15_000 / 26_500,
      shareOfParent: 15_000 / 20_000,
    });
    // everything on Clothes itself: nothing to split
    expect(b.groups[1]?.children).toEqual([]);
    expect(b.groups[1]?.transactionIds).toEqual(["t04", "t05"]);
  });

  it("lists what was on the category itself after its subcategories, whatever its size", () => {
    const more = [...transactions, spend("2026-02-14", 8000, "food")];
    const food = monthBreakdown(more, FEB, "expense", "category", ctx).groups[0];
    expect(food?.children.map((c) => [c.key, c.total.units / 10_000])).toEqual([
      ["groceries", 15_000],
      ["cafe", 3000],
      ["food", 10_000],
    ]);
  });

  it("compares with the month before", () => {
    expect(b.previous).toEqual(kzt(18_000));
    expect(b.change).toBe(8500 / 18_000);
    expect(b.groups[0]).toMatchObject({
      previous: kzt(12_000),
      delta: kzt(8000),
      change: 8000 / 12_000,
    });
  });

  it("lists the largest transactions without refunds, converted on their date", () => {
    expect(b.largest.map((l) => [l.id, l.value.units / 10_000])).toEqual([
      ["t01", 10_000],
      ["t04", 8000],
      ["t06", 5000],
      ["t02", 3000],
      ["t03", 2000],
    ]);
    expect(b.largest[2]).toMatchObject({
      native: { units: 10 * 10_000, instrument: USD },
      rates: { rateDate: "2026-01-31", currentRate: false },
    });
  });

  it("keeps refunds out of income and income in a two-sided category in it", () => {
    const income = monthBreakdown(transactions, FEB, "income", "category", ctx);
    expect(income.total).toEqual(kzt(200_700));
    expect(income.groups.map((g) => g.key)).toEqual(["salary", "misc"]);
  });

  it("is empty for a month with nothing", () => {
    const empty = monthBreakdown(
      transactions,
      monthSchema.parse("2025-06"),
      "expense",
      "category",
      ctx,
    );
    expect(empty).toMatchObject({
      total: kzt(0),
      change: null,
      groups: [],
      largest: [],
    });
  });
});

describe("month breakdown by payee and the month strip", () => {
  it("groups by merchant title or payee text, case and spacing ignored", () => {
    const b = monthBreakdown(transactions, FEB, "expense", "payee", ctx);
    expect(b.groups.map((g) => [g.key, g.payee, g.total.units / 10_000])).toEqual([
      ["green market", "Green Market", 13_000],
      ["", null, 7000],
      ["shop", "Shop", 6500],
    ]);
    expect(b.groups.every((g) => g.children.length === 0)).toBe(true);
  });

  it("totals the months up to the chosen one", () => {
    expect(
      monthStrip(transactions, FEB, "expense", ctx, { count: 3 }).map((m) => [
        m.month,
        m.total.units / 10_000,
      ]),
    ).toEqual([
      ["2025-12", 0],
      ["2026-01", 18_000],
      ["2026-02", 26_500],
    ]);
  });
});

describe("folding the tail", () => {
  it("keeps short lists and folds the rest of a long one into one line", () => {
    const b = monthBreakdown(transactions, FEB, "expense", "payee", ctx);
    expect(foldGroups(b, 3)).toEqual({ top: b.groups, rest: null });
    const folded = foldGroups(b, 2);
    expect(folded.top.map((g) => g.key)).toEqual(["green market"]);
    expect(folded.rest).toEqual({
      total: kzt(13_500),
      share: 13_500 / 26_500,
      groups: b.groups.slice(1),
    });
  });
});

describe("trends", () => {
  const months = monthsBetween(JAN, FEB);

  it("reads month ends, today for the current month, and the span from the opening day", () => {
    expect(months).toEqual(["2026-01", "2026-02"]);
    expect(monthEnd(JAN, TODAY, 1)).toBe("2026-01-31");
    expect(monthEnd(FEB, TODAY, 1)).toBe(TODAY);
    expect(analyticsRange(JAN, FEB, TODAY, 1)).toEqual({ first: "2025-12-31", last: TODAY });
  });

  it("stacks net worth by account group at each month's rate", () => {
    const worth = netWorthByMonth(accounts, transactions, months, rates, TODAY, 1);
    // January: card 300 000 minus February's +124 200; 100 $ at 500
    expect([...(worth[0]?.byGroup ?? [])]).toEqual([
      ["accounts", kzt(175_800 + 50_000)],
      ["savings", kzt(0)],
      ["debts", kzt(0)],
      ["loans", kzt(-100_000)],
      ["reserves", kzt(0)],
    ]);
    expect(worth[0]?.total).toEqual(kzt(125_800));
    // February 20 is today: 90 $ at ZenMoney's current 100 / 0.2 = 500, as the accounts panel reads it, not the
    // source's 510
    expect([...(worth[1]?.byGroup ?? [])]).toEqual([
      ["accounts", kzt(300_000 + 45_000)],
      ["savings", kzt(50_000)],
      ["debts", kzt(5000)],
      ["loans", kzt(-100_000)],
      ["reserves", kzt(0)],
    ]);
    expect(worth[1]).toMatchObject({ date: TODAY, total: kzt(300_000) });
  });

  it("sets income against expenses with the amount kept", () => {
    expect(
      cashflowByMonth(transactions, months, ctx).map((m) => [
        m.month,
        m.income.units / 10_000,
        m.expenses.units / 10_000,
        m.kept.units / 10_000,
      ]),
    ).toEqual([
      ["2026-01", 180_000, 18_000, 162_000],
      ["2026-02", 200_700, 26_500, 174_200],
    ]);
  });

  it("marks months converted at the current rate when no historical one was fetched", () => {
    const offline = buildRateTable({
      base: KZT,
      instruments,
      days: [],
      maxAgeDays: 8,
      today: TODAY,
    });
    const feb = cashflowByMonth(transactions, [FEB], { ...ctx, rates: offline })[0];
    // 10 $ at today's 100 / 0.2 = 500
    expect(feb).toMatchObject({ expenses: kzt(26_500), rates: { currentRate: true } });
  });

  it("shows reserves after loans without changing the loan balance or net worth", () => {
    const reserved = accounts.map((a) =>
      a.id === "dep"
        ? { ...a, title: "Home - For repayments", savings: false, inBalance: false }
        : a,
    );
    const { blocks } = balanceHistoryRows(
      reserved,
      transactions,
      { from: "2026-02-01", to: "2026-02-21" },
      rates,
    );
    expect(blocks.map((b) => [b.group, b.overall.values.at(-1)])).toEqual([
      ["accounts", kzt(345_000)],
      ["loans", kzt(-100_000)],
      ["reserves", kzt(50_000)],
    ]);
    expect(blocks.at(-1)?.overall.values[10]).toEqual(kzt(0));
    const [worth] = netWorthByMonth(reserved, transactions, [FEB], rates, TODAY, 1);
    expect(worth?.total).toEqual(kzt(300_000));
    expect(worth?.byGroup.get("savings")).toEqual(kzt(0));
    expect(worth?.byGroup.get("reserves")).toEqual(kzt(50_000));
  });

  it("draws one block per group, overall first, then accounts by their last value", () => {
    const { dates, blocks } = balanceHistoryRows(
      accounts,
      transactions,
      { from: "2026-02-01", to: "2026-02-21" },
      rates,
    );
    expect(dates).toHaveLength(20);
    expect(blocks.map((b) => [b.group, b.overall.key, ...b.accounts.map((r) => r.key)])).toEqual([
      ["accounts", "accounts", "card", "usd"],
      ["savings", "savings", "dep"],
      ["loans", "loans", "loan"],
    ]);
    // the last day is today, at ZenMoney's current rate
    expect(blocks[0]?.overall.values.at(-1)).toEqual(kzt(345_000));
    expect(blocks[0]?.overall.values.at(-2)).toEqual(kzt(345_900));
    expect(blocks[1]?.overall.values[10]).toEqual(kzt(0)); // Feb 11, before the transfer
    expect(blocks[1]?.overall.values[11]).toEqual(kzt(50_000));
    expect(blocks[0]?.accounts[1]?.native?.[0]).toEqual({ units: 100 * 10_000, instrument: USD });
  });

  it("draws an account in several currencies as one row, converted", () => {
    const joined = accounts.map((a) => (a.id === "usd" ? { ...a, title: "card · USD" } : a));
    const { blocks } = balanceHistoryRows(
      joined,
      transactions,
      { from: "2026-02-01", to: "2026-02-21" },
      rates,
    );
    const [block] = blocks;
    expect(block?.accounts).toMatchObject([{ key: "card", native: null }]);
    expect(block?.accounts[0]?.values).toEqual(block?.overall.values);
    expect(block?.overall.values.at(-1)).toEqual(kzt(345_000));
  });

  it("leaves out accounts that held nothing all period, and a group left empty", () => {
    const paidOff = account({ id: "old-loan", type: "loan", instrument: KZT, archive: true });
    const { blocks } = balanceHistoryRows(
      [...accounts.filter((a) => a.type !== "loan"), paidOff],
      transactions.filter((t) => t.incomeAccount !== "loan" && t.outcomeAccount !== "loan"),
      { from: "2026-02-01", to: "2026-02-21" },
      rates,
    );
    expect(blocks.map((b) => b.group)).toEqual(["accounts", "savings"]);
  });
});

describe("analytics over the demo data", () => {
  it("runs on every month without throwing and keeps income apart from transfers", () => {
    const d = demoDiff(new Date(2026, 10, 18));
    const all = d.account ?? [];
    const list = d.transaction ?? [];
    const demoCtx: AnalyticsContext = {
      monthStartDay: 1,
      accountsById: new Map(all.map((a) => [a.id, a])),
      tagsById: new Map((d.tag ?? []).map((t) => [t.id, t])),
      merchantsById: new Map((d.merchant ?? []).map((m) => [m.id, m])),
      rates: buildRateTable({
        base: KZT,
        instruments: d.instrument ?? [],
        days: [],
        maxAgeDays: 8,
        today: "2026-11-18",
      }),
    };
    const last = monthSchema.parse("2026-11");
    const months = monthsBetween(monthSchema.parse("2025-12"), last);
    const flows = cashflowByMonth(list, months, demoCtx);
    for (const [i, month] of months.entries()) {
      for (const kind of ["income", "expense"] as const) {
        const b = monthBreakdown(list, month, kind, "category", demoCtx);
        expect(
          sumMoney(
            KZT,
            b.groups.map((g) => g.total),
          ),
        ).toEqual(b.total);
        expect(b.total).toEqual(kind === "income" ? flows[i]?.income : flows[i]?.expenses);
        for (const g of b.groups) {
          if (g.children.length > 0) {
            expect(
              sumMoney(
                KZT,
                g.children.map((c) => c.total),
              ),
            ).toEqual(g.total);
          }
        }
        expect(monthBreakdown(list, month, kind, "payee", demoCtx).total).toEqual(b.total);
      }
    }
    const worth = netWorthByMonth(all, list, months, demoCtx.rates, "2026-11-18", 1);
    expect(worth).toHaveLength(12);
    const rows = balanceHistoryRows(
      all,
      list,
      { from: "2025-11-19", to: "2026-11-19" },
      demoCtx.rates,
    );
    expect(rows.dates).toHaveLength(365);
    expect(monthStrip(list, last, "expense", demoCtx)).toHaveLength(12);
  });
});
