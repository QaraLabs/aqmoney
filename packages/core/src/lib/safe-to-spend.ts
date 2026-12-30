import { SCALE, subtractMoney, sumMoney } from "#/lib/money.ts";
import type { Money } from "#/lib/money.ts";

// "Safe to spend" as ZenMoney's own apps word it: the month's income, planned income included, less
// what was spent and what the plans and limits still hold. Transfers are in none of the parts.

export interface SafeToSpend {
  /** Received so far and planned to the month's end. */
  readonly income: Money;
  readonly spent: Money;
  /** Planned operations still to come and what is left of the limits. */
  readonly planned: Money;
  readonly safe: Money;
  /** `safe` over the days left, today included, in whole units; null when nothing is left to spend. */
  readonly perDay: Money | null;
}

export function safeToSpend(input: {
  readonly received: Money;
  readonly spent: Money;
  /** The days ahead, today first, totals running (`plannedByDay`). */
  readonly ahead: ReadonlyArray<{ readonly total: Money; readonly income: Money }>;
}): SafeToSpend {
  const { received, spent, ahead } = input;
  const last = ahead.at(-1);
  const income = last ? sumMoney(received.instrument, [received, last.income]) : received;
  const difference = last ? subtractMoney(last.total, spent) : subtractMoney(spent, spent);
  const planned = { ...difference, units: Math.max(0, difference.units) };
  const safe = subtractMoney(income, sumMoney(received.instrument, [spent, planned]));
  return {
    income,
    spent,
    planned,
    safe,
    perDay:
      safe.units > 0 && ahead.length > 0
        ? { ...safe, units: Math.floor(safe.units / ahead.length / SCALE) * SCALE }
        : null,
  };
}
