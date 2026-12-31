import { budgetView } from "@aqmoney/core/budget/budget.ts";
import type { AnalyticsContext, BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { categoryOf, flowOf } from "@aqmoney/core/lib/ledger.ts";
import { money, transactionLegs } from "@aqmoney/core/lib/money.ts";
import type { InstrumentId, Money, Rate, Units } from "@aqmoney/core/lib/money.ts";
import { monthOf, monthRange, shiftMonth } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { convertAt, dayNumber, eachDay, shiftDate } from "@aqmoney/core/lib/rates.ts";
import { addMonths } from "@aqmoney/core/lib/schedule.ts";
import { plannedByDay } from "@aqmoney/core/overview/spending.ts";
import { accountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { GLOBAL_BUDGET_TAG } from "@aqmoney/core/shared/api/zenmoney/budgets.ts";
import type { Budget } from "@aqmoney/core/shared/api/zenmoney/budgets.ts";
import type { ReminderMarker } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

import type { LoanEnd, ProjectedMonth } from "./projection.ts";

// The months the reader has planned (DESIGN.md, Projections). Someone who budgets ahead has already said what
// comes in and goes out, so a past year's average, which one early repayment or a big trip bends, has no say.

export interface PlannedMoney {
  /** The last month planned. After it the average of its last months goes on. */
  readonly until: Month;
  /** What each month from today leaves, a loan's repayment paid and interest apart. */
  readonly left: ReadonlyArray<Money>;
  /** What each of them costs: expenses and loan repayments. */
  readonly cost: ReadonlyArray<Money>;
  /** The plan moves money into savings, so what is left earns there too. */
  readonly saves: boolean;
  /** When each loan is paid for the last time. */
  readonly repaid: ReadonlyArray<{ readonly account: Account; readonly date: string }>;
  /** What is owed on every loan, today and after each month. */
  readonly owed: ReadonlyArray<Money>;
  /** What is set aside for repayments then, which the projection's own money leaves out. */
  readonly aside: ReadonlyArray<Money>;
}

/** The average of this many of the last planned months goes on after them. */
const LAST_MONTHS = 3;

export function plannedMoney({
  accounts,
  transactions,
  markers,
  budgets,
  tags,
  ctx,
  rates,
  interestTags,
  loans,
  today,
  months,
}: {
  accounts: ReadonlyArray<Account>;
  transactions: ReadonlyArray<Transaction>;
  markers: ReadonlyArray<ReminderMarker>;
  /** From the running month on. */
  budgets: ReadonlyArray<Budget>;
  tags: ReadonlyArray<Tag>;
  ctx: AnalyticsContext;
  rates: ReadonlyMap<InstrumentId, Rate>;
  interestTags: ReadonlySet<string>;
  loans: ReadonlyArray<LoanEnd>;
  today: string;
  /** How far to look. */
  months: number;
}): PlannedMoney | null {
  const { accountsById, tagsById, monthStartDay } = ctx;
  const base = ctx.rates.base;
  const zero = money(0, base);
  const now = monthOf(today, monthStartDay);
  const budgetsOf = (month: Month) => budgets.filter((b) => b.date === `${month}-01`);

  /** A month's plan on one side as Budget shows it, without interest: the projection earns that itself. */
  const planOf = (month: Month, kind: BreakdownKind): Units =>
    budgetView({
      month,
      kind,
      monthStartDay,
      currency: base,
      rates,
      tags,
      tagsById,
      accountsById,
      budgets: budgetsOf(month),
      markers,
      breakdown: { groups: [], total: zero },
    })
      .groups.flatMap((group) => (group.lines.length > 0 ? group.lines : [group]))
      .reduce((sum, line) => sum + (interestTags.has(line.tag.id) ? 0 : line.plan.units), 0);

  const planned: Array<{ month: Month; income: Units; expense: Units }> = [];
  for (let month = shiftMonth(now, 1); ; month = shiftMonth(month, 1)) {
    const limited = budgetsOf(month).some(
      (b) => b.outcomeLock && b.outcome > 0 && b.tag !== GLOBAL_BUDGET_TAG,
    );
    const income = limited ? planOf(month, "income") : 0;
    if (income <= 0) {
      break;
    }
    planned.push({ month, income, expense: planOf(month, "expense") });
  }
  const until = planned.at(-1)?.month;
  if (until === undefined) {
    return null;
  }

  // Everything lands on a day first, since a month from today is seldom a calendar month.
  const ends = Array.from({ length: months }, (_, i) => addMonths(today, i + 1));
  const [opens, last = today] = [dayNumber(today), ends.at(-1)];
  const size = dayNumber(last) - opens + 1;
  const left = new Float64Array(size);
  const cost = new Float64Array(size);
  const paidOff = new Float64Array(size);
  const setAside = new Float64Array(size);
  const add = (days: Float64Array, date: string, units: Units) => {
    // what is overdue is due today
    const day = Math.max(dayNumber(date) - opens, 0);
    if (day < size) {
      days[day] = (days[day] ?? 0) + units;
    }
  };
  const spread = (month: Month, income: Units, expense: Units) => {
    const { from, to } = monthRange(month, monthStartDay);
    const days = eachDay(from, shiftDate(to, -1));
    for (const day of days) {
      add(left, day, (income - expense) / days.length);
      add(cost, day, expense / days.length);
    }
  };

  const groups = new Map(accounts.map((a) => [a.id, accountGroup(a)]));
  const held = (id: string | null) => {
    const group = groups.get(id ?? "");
    return group === "accounts" || group === "savings";
  };
  const recorded = new Set(transactions.flatMap((t) => (t.deleted ? [] : [t.reminderMarker])));
  const starts = monthRange(now, monthStartDay).from;
  const ahead = [
    ...markers.filter((mk) => mk.state === "planned" && mk.date >= starts && !recorded.has(mk.id)),
    ...transactions.filter((t) => !t.deleted && t.date > today),
  ].sort((a, b) => a.date.localeCompare(b.date));

  // what is on a date already, by month, so only the rest of its plan is spread over it
  const dated = new Map<Month, { income: Units; expense: Units }>();
  const repayments = new Map<string, Array<{ date: string; paid: Units }>>();
  let saved = 0;
  for (const operation of ahead) {
    const { date } = operation;
    const month = monthOf(date, monthStartDay);
    const inBase = (value: Money) => convertAt(value, date, ctx.rates).money.units;
    const flow = flowOf(operation, accountsById, tagsById);
    const legs = transactionLegs(operation);
    if (flow === null) {
      // a transfer, a repayment or a debt: no budget covers it
      const [to, from] = [operation.incomeAccount, operation.outcomeAccount];
      if (held(to) !== held(from)) {
        add(left, date, held(to) ? inBase(legs.income) : -inBase(legs.outcome));
      }
      const into = groups.get(to ?? "");
      if (into === "loans" && to !== null) {
        add(cost, date, inBase(legs.income));
        add(paidOff, date, inBase(legs.income));
        const paid = repayments.get(to) ?? [];
        paid.push({ date, paid: legs.income.units });
        repayments.set(to, paid);
      }
      add(setAside, date, into === "reserves" ? inBase(legs.income) : 0);
      add(setAside, date, groups.get(from ?? "") === "reserves" ? -inBase(legs.outcome) : 0);
      if (into !== groups.get(from ?? "")) {
        saved += into === "savings" ? inBase(legs.income) : 0;
        saved -= groups.get(from ?? "") === "savings" ? inBase(legs.outcome) : 0;
      }
      continue;
    }
    // after the last planned month its average covers the ordinary income and expenses
    if (month > until || interestTags.has(categoryOf(operation, tagsById)?.id ?? "")) {
      continue;
    }
    const units = inBase(flow.amount);
    if (flow.side === "income") {
      add(left, date, units);
    } else if (month !== now) {
      add(left, date, -units);
      add(cost, date, units);
    }
    const sums = dated.get(month) ?? { income: 0, expense: 0 };
    sums[flow.side] += units;
    dated.set(month, sums);
  }

  // the rest of the running month is what Overview still expects of it
  for (const day of plannedByDay(markers, now, ctx, today, zero, transactions, budgetsOf(now))) {
    const units = day.expenses.units + day.budget.units;
    add(left, day.date, -units);
    add(cost, day.date, units);
  }
  for (const { month, income, expense } of planned) {
    const on = dated.get(month) ?? { income: 0, expense: 0 };
    spread(month, income - on.income, expense - on.expense);
  }
  const usual = planned.slice(-LAST_MONTHS);
  const average = (of: (month: (typeof usual)[number]) => Units) =>
    usual.reduce((sum, month) => sum + of(month), 0) / usual.length;
  const [income, expense] = [average((p) => p.income), average((p) => p.expense)];
  for (
    let month = shiftMonth(until, 1);
    monthRange(month, monthStartDay).from <= last;
    month = shiftMonth(month, 1)
  ) {
    spread(month, income, expense);
  }

  // A loan is paid until nothing is owed, however far its planned payments go.
  const repaid = loans.flatMap(({ account, payment }) => {
    const paid = repayments.get(account.id) ?? [];
    const each = paid.at(-1)?.paid ?? payment.units;
    let owed = loanOwed(account) - paid.reduce((sum, p) => sum + p.paid, 0);
    const from = paid.at(-1)?.date ?? today;
    let date = from;
    for (let i = 1; owed > 0 && each > 0 && date <= last; i++) {
      date = addMonths(from, i);
      const part = { units: Math.min(each, owed), instrument: account.instrument };
      const units = convertAt(part, date, ctx.rates).money.units;
      add(left, date, -units);
      add(cost, date, units);
      add(paidOff, date, units);
      owed -= part.units;
    }
    return owed <= 0 && date <= last ? [{ account, date }] : [];
  });

  const byMonth = (days: Float64Array) => {
    let day = 0;
    return ends.map((end) => {
      let units = 0;
      for (; day <= dayNumber(end) - opens; day++) {
        units += days[day] ?? 0;
      }
      return { units: Math.round(units), instrument: base };
    });
  };
  const totalOf = (group: string) =>
    accounts.reduce((sum, a) => {
      const counts = !a.archive && groups.get(a.id) === group;
      const value = convertAt(money(a.balance, a.instrument), today, ctx.rates).money;
      return counts ? sum + value.units : sum;
    }, 0);
  /** A balance today and after each month, never below nothing. */
  const running = (opening: Units, days: Float64Array, sign: 1 | -1) => {
    let units = opening;
    return [0, ...byMonth(days).map((month) => month.units)].map((change) => {
      units += sign * change;
      return { units: Math.max(units, 0), instrument: base };
    });
  };
  return {
    until,
    left: byMonth(left),
    cost: byMonth(cost),
    saves: saved > 0,
    repaid,
    owed: running(-totalOf("loans"), paidOff, -1),
    aside: running(totalOf("reserves"), setAside, 1),
  };
}

/** What a month of living costs without the loans, kept back this many times. */
export const CUSHION_MONTHS = 3;

/**
 * The first month whose money, with what is set aside, covers everything still owed: all of it, or with a
 * cushion left. In months from today; null when the schedule ends the loans no later.
 */
export function earlyPayoff(plan: PlannedMoney, ahead: ReadonlyArray<ProjectedMonth>) {
  const year = Math.min(plan.cost.length, 12);
  const repayments = (plan.owed[0]?.units ?? 0) - (plan.owed[year]?.units ?? 0);
  const spent = plan.cost.slice(0, year).reduce((sum, month) => sum + month.units, 0);
  const cushion = ((spent - repayments) / Math.max(year, 1)) * CUSHION_MONTHS;
  const first = (kept: Units) => {
    const month = ahead.findIndex(({ expected }, i) => {
      const owed = plan.owed[i]?.units ?? 0;
      return owed <= 0 || expected.units + (plan.aside[i]?.units ?? 0) >= owed + kept;
    });
    return month < 0 || (plan.owed[month]?.units ?? 0) <= 0 ? null : month;
  };
  return { all: first(0), cushioned: first(cushion) };
}

const loanOwed = (account: Account): Units => money(-account.balance, account.instrument).units;

/**
 * What the savings earn in a year by the rates of the deposits they are on, each by its balance; `past` for
 * one with no rate. Interest that is paid into the deposit earns too.
 */
export function savingsRate(
  accounts: ReadonlyArray<Account>,
  ctx: AnalyticsContext,
  today: string,
  past: number,
): number {
  let [total, earned] = [0, 0];
  for (const account of accounts) {
    if (account.archive || accountGroup(account) !== "savings" || account.balance <= 0) {
      continue;
    }
    const held = convertAt(money(account.balance, account.instrument), today, ctx.rates).money;
    const percent = account.percent ?? 0;
    const rate =
      percent <= 0 ? past : account.capitalization ? (1 + percent / 1200) ** 12 - 1 : percent / 100;
    total += held.units;
    earned += held.units * rate;
  }
  return total > 0 ? earned / total : past;
}
