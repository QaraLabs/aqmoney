import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";

import {
  money,
  negate,
  sumMoney,
  totalConverted,
  transactionLegs,
  type ConvertedTotal,
  type InstrumentId,
  type Money,
  type Rate,
} from "./money.ts";
import { isoDate } from "./month.ts";
import type { DateRange } from "./period.ts";
import type { RateNote } from "./rates.ts";

// "Will the money last to the end of the period": the in-balance accounts as they stand (the
// accounts panel's Balance), plus what the period's planned operations still to happen will do to
// them. The period is the month as the user's month start day cuts it. Only the in-balance side of
// each leg counts, so a transfer between two in-balance accounts changes nothing, and one to an
// account kept out of the balance (a deposit) takes its amount away, as spending does.

export interface PeriodEnd {
  /** The accounts counted: open ones the reader keeps in the balance. */
  readonly accounts: readonly Account[];
  /** Those accounts now: the panel's Balance. */
  readonly now: ConvertedTotal;
  /** Planned income still to come. */
  readonly income: Money;
  /** Planned expenses still to come; negative. */
  readonly expenses: Money;
  /**
   * Planned transfers to and from accounts outside the balance (savings, loans, debts); negative
   * when they take more than they bring.
   */
  readonly transfers: Money;
  /** `now` and the three together. */
  readonly free: Money;
  /** The rates `free` was converted at: ZenMoney's current ones, named by the oldest. */
  readonly rates: RateNote;
}

/**
 * Pass the open accounts and the markers of the period. A marker still `planned` counts whatever its
 * day, an overdue one too: it has not touched a balance yet. A processed one is a transaction already
 * in the balance, and a skipped one (`deleted`) will never be one.
 */
export function periodEnd(
  accounts: readonly Account[],
  markers: readonly ReminderMarker[],
  period: DateRange,
  currency: InstrumentId,
  rates: ReadonlyMap<InstrumentId, Rate>,
): PeriodEnd {
  const counted = accounts.filter((a) => a.inBalance && !a.archive);
  const inBalance = new Set(counted.map((a) => a.id));
  const income: Money[] = [];
  const expenses: Money[] = [];
  const transfers: Money[] = [];
  for (const mk of markers) {
    if (mk.state !== "planned" || mk.date < period.from || mk.date >= period.to) continue;
    const into = inBalance.has(mk.incomeAccount);
    const outOf = inBalance.has(mk.outcomeAccount);
    const legs = transactionLegs(mk);
    if (mk.incomeAccount === mk.outcomeAccount) {
      if (into && legs.income.units > 0) income.push(legs.income);
      if (outOf && legs.outcome.units > 0) expenses.push(negate(legs.outcome));
    } else if (into !== outOf) {
      transfers.push(into ? legs.income : negate(legs.outcome));
    }
  }
  const now = totalConverted(
    currency,
    counted.map((a) => money(a.balance, a.instrument)),
    rates,
  );
  const parts = [income, expenses, transfers].map((p) => totalConverted(currency, p, rates));
  const [toCome, toSpend, toMove] = parts;
  const none = money(0, currency);
  const dates = [now, ...parts].flatMap((p) => (p.rateDate === null ? [] : [p.rateDate]));
  return {
    accounts: counted,
    now,
    income: toCome?.money ?? none,
    expenses: toSpend?.money ?? none,
    transfers: toMove?.money ?? none,
    free: sumMoney(currency, [now.money, ...parts.map((p) => p.money)]),
    rates: {
      rateDate: dates.length > 0 ? isoDate(new Date(Math.min(...dates) * 1000)) : null,
      currentRate: false,
    },
  };
}
