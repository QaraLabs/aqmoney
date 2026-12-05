import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { flowOf, movementOf } from "#/lib/ledger.ts";
import {
  averageMoney,
  negate,
  sumMoney,
  transactionLegs,
  type InstrumentId,
  type Money,
} from "#/lib/money.ts";
import { monthRange, type Month } from "#/lib/month.ts";
import { convertAt, eachDay, shiftDate } from "#/lib/rates.ts";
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
  transactions: readonly Transaction[],
  month: Month,
  ctx: AnalyticsContext,
  through?: string,
): SpendingDay[] {
  const { from, to } = monthRange(month, ctx.monthStartDay);
  const last = through !== undefined && through < to ? through : shiftDate(to, -1);
  const base = ctx.rates.base;
  const byDate = new Map<string, Money[]>();
  for (const t of transactions) {
    if (t.date < from || t.date > last) continue;
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    if (flow === null || flow.side !== "expense") continue;
    byDate.set(t.date, [
      ...(byDate.get(t.date) ?? []),
      convertAt(flow.amount, t.date, ctx.rates).money,
    ]);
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
  lines: readonly (readonly SpendingDay[])[],
  instrument: InstrumentId,
): SpendingDay[] {
  const longest = lines.reduce<readonly SpendingDay[]>((a, l) => (l.length > a.length ? l : a), []);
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
  /** Spent through `from`, plus every expense planned from `from` through this day: where the line is headed. */
  readonly total: Money;
  /** Income planned from `from` through this day. */
  readonly income: Money;
  /** Net planned into savings from `from` through this day; negative when the plan takes more out. */
  readonly saved: Money;
}

/**
 * The rest of `month` by ZenMoney's planned operations: every day from `from` (today, inclusive: a plan for today
 * that has not happened yet is still ahead) to the month's end, on top of `spent`, what was spent through `from`.
 * Only markers still `planned` count; a processed one is already a transaction. Empty for a month that has ended.
 * As everywhere, transfers are not spending, and savings moves count only as saved.
 */
export function plannedByDay(
  markers: readonly ReminderMarker[],
  month: Month,
  ctx: AnalyticsContext,
  from: string,
  spent: Money,
): PlannedDay[] {
  const range = monthRange(month, ctx.monthStartDay);
  const first = from > range.from ? from : range.from;
  const last = shiftDate(range.to, -1);
  if (first > last) return [];
  const base = ctx.rates.base;
  const zero: Money = { units: 0, instrument: base };
  const byDate = new Map<string, { expenses: Money[]; income: Money[]; saved: Money[] }>();
  for (const marker of markers) {
    if (marker.state !== "planned" || marker.date < first || marker.date > last) continue;
    const day = byDate.get(marker.date) ?? { expenses: [], income: [], saved: [] };
    byDate.set(marker.date, day);
    const convert = (amount: Money) => convertAt(amount, marker.date, ctx.rates).money;
    const flow = flowOf(marker, ctx.accountsById, ctx.tagsById);
    if (flow !== null) {
      day[flow.side === "expense" ? "expenses" : "income"].push(convert(flow.amount));
      continue;
    }
    const movement = movementOf(marker, ctx.accountsById);
    const legs = transactionLegs(marker);
    if (movement === "to-savings") day.saved.push(convert(legs.income));
    if (movement === "from-savings") day.saved.push(convert(negate(legs.outcome)));
  }
  let total = spent;
  let income = zero;
  let saved = zero;
  // days count from the month's first day, as `spendingByDay` counts them
  const offset = eachDay(range.from, first).length;
  return eachDay(first, last).map((date, i) => {
    const planned = byDate.get(date);
    const expenses = sumMoney(base, planned?.expenses ?? []);
    total = sumMoney(base, [total, expenses]);
    income = sumMoney(base, [income, ...(planned?.income ?? [])]);
    saved = sumMoney(base, [saved, ...(planned?.saved ?? [])]);
    return { day: offset + i, date, expenses, total, income, saved };
  });
}
