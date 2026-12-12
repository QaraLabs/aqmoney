import { balanceOf } from "#/components/blocks/accounts-panel/lib/panel.ts";
import {
  averageMoney,
  convert,
  negate,
  sumMoney,
  totalConverted,
  transactionLegs,
  type InstrumentId,
  type Money,
  type Rate,
} from "#/lib/money.ts";
import { addMonths, scheduleDates } from "#/lib/schedule.ts";
import { accountGroup, type Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Reminder } from "#/shared/api/zenmoney/reminders.ts";

import { isReachable } from "./runway.ts";
import type { CashflowMonth } from "./trends.ts";

// Forecast (DESIGN.md, Trends): where the money in reach and the loans would stand month by month
// if the average month of the last year repeats. It is arithmetic, not a prediction: the money
// in reach (`isReachable`, as runway counts it) grows by the average amount kept a month, loans
// shrink by their planned payments and stop at zero, and a payment leaves the money in reach as it
// leaves the loan. No interest on either side (ZenMoney does not split a payment), no rate changes:
// every amount is valued at today's rate.

export interface ForecastPoint {
  /** The day the figures stand on: today, then the same day of each following month. */
  readonly date: string;
  readonly reach: Money;
  /** What is still owed on open loans, never below zero. */
  readonly debt: Money;
}

export type Crossing =
  /** No open loan, so there is nothing to catch up with. */
  | { readonly kind: "no-debt" }
  /** The money in reach already covers the loans. */
  | { readonly kind: "covered" }
  /** The money in reach first covers the loans at this point. */
  | { readonly kind: "reaches"; readonly point: ForecastPoint }
  /** It does not within the horizon. */
  | { readonly kind: "not-yet" };

export interface Forecast {
  /** Today and each of the next `months` months, in order. */
  readonly points: readonly ForecastPoint[];
  /** The average month's income minus expenses that the money in reach grows by. */
  readonly kept: Money;
  readonly crossing: Crossing;
}

/**
 * The forecast over `months` months from `today`, or null when no complete month is recorded to
 * average (`flows` empty). `flows` are the months of `runwayMonths`; `reminders` are the plans,
 * whose repeats are read from their rules, so a loan plan reaches as far as the horizon does.
 */
export function forecastOf(
  accounts: readonly Account[],
  reminders: readonly Reminder[],
  currency: InstrumentId,
  rates: ReadonlyMap<InstrumentId, Rate>,
  flows: readonly CashflowMonth[],
  today: string,
  months: number,
): Forecast | null {
  const kept = averageMoney(
    currency,
    flows.map((f) => f.kept),
  );
  if (!kept) return null;
  const dates = Array.from({ length: months + 1 }, (_, i) => addMonths(today, i));

  // each loan runs in its own currency: what is owed, less the payments planned up to each date
  const loans = accounts
    .filter((a) => !a.archive && accountGroup(a) === "loans")
    .map((a) => {
      const owed = Math.max(0, negate(balanceOf(a)).units);
      const payments = reminders
        .filter((r) => r.incomeAccount === a.id && r.outcomeAccount !== a.id)
        .flatMap((r) =>
          scheduleDates(r, today, dates.at(-1) ?? today).map((date) => ({
            date,
            units: transactionLegs(r).income.units,
          })),
        );
      return { instrument: a.instrument, owed, payments };
    });
  const owedAt = (date: string): Money =>
    sumMoney(
      currency,
      loans.map((l) => {
        const paid = l.payments.filter((p) => p.date <= date).reduce((s, p) => s + p.units, 0);
        return convert(
          { units: Math.max(0, l.owed - paid), instrument: l.instrument },
          currency,
          rates,
        ).money;
      }),
    );

  // a loan is counted once, as debt: its negative balance is not taken off the money in reach too
  const reachable = accounts.filter((a) => isReachable(a) && accountGroup(a) !== "loans");
  let reach = totalConverted(currency, reachable.map(balanceOf), rates).money;
  let before = owedAt(today);
  const points: ForecastPoint[] = [{ date: today, reach, debt: before }];
  for (const date of dates.slice(1)) {
    const debt = owedAt(date);
    // the amount kept comes in, and what went to the loans this month goes out
    reach = sumMoney(currency, [reach, kept, negate(sumMoney(currency, [before, negate(debt)]))]);
    points.push({ date, reach, debt });
    before = debt;
  }

  const [now] = points;
  const reaches = (p: ForecastPoint) => p.reach.units >= p.debt.units;
  const crossing: Crossing =
    !now || now.debt.units === 0
      ? { kind: "no-debt" }
      : reaches(now)
        ? { kind: "covered" }
        : (() => {
            const point = points.find(reaches);
            return point ? { kind: "reaches", point } : { kind: "not-yet" };
          })();
  return { points, kept, crossing };
}
