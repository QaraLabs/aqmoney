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
  /** The in-balance accounts now: the panel's Balance. */
  readonly now: ConvertedTotal;
  /** What the period's still-planned operations do to it; negative when they take more than they bring. */
  readonly planned: ConvertedTotal;
  /** `now + planned`. */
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
  const ahead: Money[] = [];
  for (const mk of markers) {
    if (mk.state !== "planned" || mk.date < period.from || mk.date >= period.to) continue;
    const legs = transactionLegs(mk);
    if (inBalance.has(mk.incomeAccount)) ahead.push(legs.income);
    if (inBalance.has(mk.outcomeAccount)) ahead.push(negate(legs.outcome));
  }
  const now = totalConverted(
    currency,
    counted.map((a) => money(a.balance, a.instrument)),
    rates,
  );
  const planned = totalConverted(currency, ahead, rates);
  const dates = [now.rateDate, planned.rateDate].flatMap((d) => (d === null ? [] : [d]));
  return {
    now,
    planned,
    free: sumMoney(currency, [now.money, planned.money]),
    rates: {
      rateDate: dates.length > 0 ? isoDate(new Date(Math.min(...dates) * 1000)) : null,
      currentRate: false,
    },
  };
}
