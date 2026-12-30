import { creditPayment } from "#/lib/breakdown.ts";
import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { categoryOf, flowOf, movementOf } from "#/lib/ledger.ts";
import {
  averageMoney,
  money,
  shareOf,
  subtractMoney,
  negate,
  sumMoney,
  transactionLegs,
} from "#/lib/money.ts";
import type { InstrumentId, Money } from "#/lib/money.ts";
import { monthRange } from "#/lib/month.ts";
import type { Month } from "#/lib/month.ts";
import { convertAt, eachDay, shiftDate } from "#/lib/rates.ts";
import { GLOBAL_BUDGET_TAG } from "#/shared/api/zenmoney/budgets.ts";
import type { Budget } from "#/shared/api/zenmoney/budgets.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// The Overview's spending line (DESIGN.md, Overview): a month's expenses day by day, refunds netted
// against their category as everywhere else, with the running total the line draws. Transfers and
// savings moves are not spending.

export interface SpendingDay {
  /** Day of the month, from 1 on the month's first day (`monthRange`). */
  readonly day: number;
  readonly date: string;
  /** Spent on this day. */
  readonly spent: Money;
  /** Spent from the month's first day through this day. */
  readonly total: Money;
}

/** Every day of `month` up to `through` (inclusive, when it falls inside the month), in `ctx.rates.base`. */
export function spendingByDay(
  transactions: ReadonlyArray<Transaction>,
  month: Month,
  ctx: AnalyticsContext,
  through?: string,
  withRepayments = false,
): Array<SpendingDay> {
  const { from, to } = monthRange(month, ctx.monthStartDay);
  const last = through !== undefined && through < to ? through : shiftDate(to, -1);
  const base = ctx.rates.base;
  const byDate = new Map<string, Array<Money>>();
  for (const t of transactions) {
    if (t.date < from || t.date > last) {
      continue;
    }
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    const amount =
      flow?.side === "expense"
        ? convertAt(flow.amount, t.date, ctx.rates).money
        : flow === null && withRepayments
          ? creditPayment(t, ctx)?.money
          : undefined;
    if (amount) {
      byDate.set(t.date, [...(byDate.get(t.date) ?? []), amount]);
    }
  }
  let running: Money = { units: 0, instrument: base };
  return eachDay(from, last).map((date, i) => {
    const spent = sumMoney(base, byDate.get(date) ?? []);
    running = sumMoney(base, [running, spent]);
    return { day: i + 1, date, spent, total: running };
  });
}

/**
 * Several months' lines as one, for a typical month: each day the mean of what they spent that day
 * and of their running totals, a shorter month holding its last total after its end. Dated by the
 * longest month; no lines, no days.
 */
export function averageSpending(
  lines: ReadonlyArray<ReadonlyArray<SpendingDay>>,
  instrument: InstrumentId,
): Array<SpendingDay> {
  const longest = lines.reduce<ReadonlyArray<SpendingDay>>(
    (a, l) => (l.length > a.length ? l : a),
    [],
  );
  const zero: Money = { units: 0, instrument };
  return longest.map(({ day, date }, i) => ({
    day,
    date,
    spent:
      averageMoney(
        instrument,
        lines.map((l) => l[i]?.spent ?? zero),
      ) ?? zero,
    total:
      averageMoney(
        instrument,
        lines.map((l) => (l[i] ?? l.at(-1))?.total ?? zero),
      ) ?? zero,
  }));
}

export interface PlannedDay {
  readonly day: number;
  readonly date: string;
  /** Expenses planned on this day. */
  readonly expenses: Money;
  /** Unallocated budget spread over the remaining days. */
  readonly budget: Money;
  /** Spending to date, upcoming expenses, and the allocated budget through this day. */
  readonly total: Money;
  /** Income planned from `from` through this day. */
  readonly income: Money;
  /** Net planned into savings from `from` through this day; negative when the plan takes more out. */
  readonly saved: Money;
}

/**
 * The rest of `month` by ZenMoney's planned operations: every day from `from` (today, inclusive: a plan for today
 * that has not happened yet is still ahead) to the month's end, on top of `spent`, what was spent through `from`.
 * Unrecorded plans overdue in this period are due today. Future-dated transactions count on their date.
 * A transaction linked to a marker replaces it, even when the marker still says planned.
 * Savings moves count as saved. Plans can also reserve cash for credit repayments.
 */
export function plannedByDay(
  markers: ReadonlyArray<ReminderMarker>,
  month: Month,
  ctx: AnalyticsContext,
  from: string,
  spent: Money,
  transactions: ReadonlyArray<Transaction>,
  budgets: ReadonlyArray<Budget> = [],
  withRepayments = false,
): Array<PlannedDay> {
  const range = monthRange(month, ctx.monthStartDay);
  const first = from > range.from ? from : range.from;
  const last = shiftDate(range.to, -1);
  if (first > last) {
    return [];
  }
  const base = ctx.rates.base;
  const zero: Money = { units: 0, instrument: base };
  const byDate = new Map<
    string,
    { expenses: Array<Money>; income: Array<Money>; saved: Array<Money> }
  >();
  const recorded = new Set(transactions.flatMap((t) => (!t.deleted ? [t.reminderMarker] : [])));
  const upcoming = [
    ...markers.filter((m) => m.state === "planned" && m.date >= range.from && !recorded.has(m.id)),
    ...transactions.filter((t) => !t.deleted && t.date > from && t.date >= first),
  ].flatMap((operation) =>
    operation.date <= last
      ? [operation.date < first ? { ...operation, date: first } : operation]
      : [],
  );
  const budgetLeft = remainingBudget(
    budgets,
    markers,
    [...transactions.filter((t) => t.date <= from), ...upcoming],
    range,
    ctx,
  );
  // Today's actual point stays fixed. A budget with just today left is due today.
  const budgetStart = first === from && first < last ? shiftDate(first, 1) : first;
  const days = eachDay(first, last);
  const startsTomorrow = first < budgetStart;
  const budgetDays = days.length - Number(startsTomorrow);
  let budgetThrough = zero;
  for (const operation of upcoming) {
    const { date } = operation;
    const day = byDate.get(date) ?? { expenses: [], income: [], saved: [] };
    byDate.set(date, day);
    const convert = (amount: Money) => convertAt(amount, date, ctx.rates).money;
    const flow = flowOf(operation, ctx.accountsById, ctx.tagsById);
    if (flow !== null) {
      day[flow.side === "expense" ? "expenses" : "income"].push(convert(flow.amount));
      continue;
    }
    const repayment = withRepayments ? creditPayment(operation, ctx) : null;
    if (repayment) {
      day.expenses.push(repayment.money);
    }
    const movement = movementOf(operation, ctx.accountsById);
    const legs = transactionLegs(operation);
    if (movement === "to-savings") {
      day.saved.push(convert(legs.income));
    }
    if (movement === "from-savings") {
      day.saved.push(convert(negate(legs.outcome)));
    }
  }
  let total = spent;
  let income = zero;
  let saved = zero;
  // days count from the month's first day, as `spendingByDay` counts them
  const offset = eachDay(range.from, first).length;
  return days.map((date, i) => {
    const planned = byDate.get(date);
    const expenses = sumMoney(base, planned?.expenses ?? []);
    const budgetSoFar = {
      units: shareOf(budgetLeft.units, Math.max(0, i + 1 - Number(startsTomorrow)), budgetDays),
      instrument: base,
    };
    const budget = subtractMoney(budgetSoFar, budgetThrough);
    budgetThrough = budgetSoFar;
    total = sumMoney(base, [total, expenses, budget]);
    income = sumMoney(base, [income, ...(planned?.income ?? [])]);
    saved = sumMoney(base, [saved, ...(planned?.saved ?? [])]);
    return { day: offset + i, date, expenses, budget, total, income, saved };
  });
}

/**
 * What typed expense budgets still hold: one covers the recorded and known upcoming expenses in its
 * category, and on a category with subcategories it covers theirs too, together with their own
 * budgets, as its row in Budget counts it. An unlocked one is its amount and the month's planned
 * operations in its category, done or not (`budgetView`).
 */
function remainingBudget(
  budgets: ReadonlyArray<Budget>,
  markers: ReadonlyArray<ReminderMarker>,
  operations: ReadonlyArray<Transaction | ReminderMarker>,
  range: { from: string; to: string },
  ctx: AnalyticsContext,
): Money {
  const base = ctx.rates.base;
  const zero = money(0, base);
  const entered = budgets.filter(
    // ZenMoney's month total is a limit only once it is locked
    (b) => b.outcome > 0 && (b.outcomeLock || b.tag !== GLOBAL_BUDGET_TAG),
  );
  if (entered.length === 0) {
    return zero;
  }

  const limited = new Set(entered.map((b) => b.tag));
  /** The category whose budget covers this one: its parent's, when that has one. */
  const coveredBy = (tag: string | null) => {
    const parent = tag === null ? null : (ctx.tagsById.get(tag)?.parent ?? null);
    return parent !== null && limited.has(parent) ? parent : tag;
  };
  /** The month's expenses by category, or by the one whose budget covers them. */
  const expensesBy = (
    list: ReadonlyArray<Transaction | ReminderMarker>,
    key: (tag: string | null) => string | null,
  ) => {
    const sums = new Map<string | null, Money>();
    for (const operation of list) {
      if (operation.date < range.from || operation.date >= range.to) {
        continue;
      }
      const flow = flowOf(operation, ctx.accountsById, ctx.tagsById);
      if (flow?.side !== "expense") {
        continue;
      }
      const category = key(categoryOf(operation, ctx.tagsById)?.id ?? null);
      const amount = convertAt(flow.amount, operation.date, ctx.rates).money;
      sums.set(category, sumMoney(base, [sums.get(category) ?? zero, amount]));
    }
    return sums;
  };
  const byCategory = expensesBy(operations, coveredBy);
  const planned = expensesBy(
    markers.filter((marker) => marker.state !== "deleted"),
    (tag) => tag,
  );

  const limit = (b: Budget) =>
    b.outcomeLock
      ? money(b.outcome, base)
      : sumMoney(base, [money(b.outcome, base), planned.get(b.tag) ?? zero]);
  const positiveDifference = (budget: Money, covered: Money) => {
    const difference = subtractMoney(budget, covered);
    return difference.units > 0 ? difference : zero;
  };
  const limits = new Map<string | null, Money>();
  for (const b of entered) {
    if (b.tag !== GLOBAL_BUDGET_TAG) {
      const category = coveredBy(b.tag);
      limits.set(category, sumMoney(base, [limits.get(category) ?? zero, limit(b)]));
    }
  }
  const categoryLeft = sumMoney(
    base,
    [...limits].map(([category, held]) =>
      positiveDifference(held, byCategory.get(category) ?? zero),
    ),
  );
  const global = entered.find((b) => b.tag === GLOBAL_BUDGET_TAG);
  if (!global) {
    return categoryLeft;
  }
  const covered = sumMoney(base, [sumMoney(base, byCategory.values()), categoryLeft]);
  return sumMoney(base, [categoryLeft, positiveDifference(limit(global), covered)]);
}
