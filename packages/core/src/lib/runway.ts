import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { flowOf } from "#/lib/ledger.ts";
import type { Money } from "#/lib/money.ts";
import { monthOf } from "#/lib/month.ts";
import type { Month } from "#/lib/month.ts";
import { convertAt, shiftDate } from "#/lib/rates.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

// How long money lasts with nothing coming in, and how that length is said.

const DAYS_IN_MONTH = 365.25 / 12;

/** The middle month's expenses over the 12 whole months before `end`: what a usual month costs. */
export function typicalExpenses(
  transactions: ReadonlyArray<Transaction>,
  ctx: AnalyticsContext,
  end: string,
): number {
  const running = monthOf(end, ctx.monthStartDay);
  const byMonth = new Map<Month, number>();
  for (const t of transactions) {
    const month = monthOf(t.date, ctx.monthStartDay);
    if (month >= running || t.date < shiftDate(end, -396)) {
      continue;
    }
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    if (flow?.side === "expense") {
      const { units } = convertAt(flow.amount, t.date, ctx.rates).money;
      byMonth.set(month, (byMonth.get(month) ?? 0) + units);
    }
  }
  const sorted = [...byMonth.values()].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** Longer than anyone plans for, and the dates after it soon run out. */
const LONGEST = 100 * 12 * DAYS_IN_MONTH;

/** How many days `money` lasts with nothing coming in. */
export const daysOfLiving = (money: Money, living: Money): number =>
  living.units > 0
    ? Math.floor(Math.min(Math.max((money.units / living.units) * DAYS_IN_MONTH, 0), LONGEST))
    : 0;

/** Two years or more, and a whole one, are said in years; "18 months" is easier than "1 year 6 months". */
const yearsAndMonths = (months: number): { years: number; months: number } =>
  months === 12 || months >= 24
    ? { years: Math.floor(months / 12), months: months % 12 }
    : { years: 0, months };

/** A length of living: "8 months", "2 years 6 months". */
export function lengthText(length: number): string {
  const { years, months } = yearsAndMonths(length);
  return [
    ...(years > 0 ? [m.projection_years({ count: years })] : []),
    ...(months > 0 || years === 0 ? [m.projection_months({ count: months })] : []),
  ].join(" ");
}

/** The same from days, which are worth naming only when there is not even a month of them. */
export const lengthOfDays = (days: number): string =>
  days < 31 ? m.projection_days({ count: days }) : lengthText(Math.floor(days / DAYS_IN_MONTH));
