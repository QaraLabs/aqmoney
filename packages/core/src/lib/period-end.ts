import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";

import { money, negate, sumConverted, sumMoney, totalConverted, transactionLegs } from "./money.ts";
import type { ConvertedTotal, Legs, InstrumentId, Money, Rate } from "./money.ts";
import { isoDate } from "./month.ts";
import type { DateRange } from "./period.ts";
import { shiftDate } from "./rates.ts";
import type { RateNote } from "./rates.ts";

// "Will the money last to the end of the period": the in-balance accounts as they stand (the
// accounts panel's Balance), plus what the period's planned operations still to happen will do to
// them. The period is the month as the user's month start day cuts it. Only the in-balance side of
// each leg counts, so a transfer between two in-balance accounts changes nothing, and one to an
// account kept out of the balance (a deposit) takes its amount away, as spending does.

export interface PeriodEnd {
  /** The accounts counted: open ones the reader keeps in the balance. */
  readonly accounts: ReadonlyArray<Account>;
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
  accounts: ReadonlyArray<Account>,
  markers: ReadonlyArray<ReminderMarker>,
  period: DateRange,
  currency: InstrumentId,
  rates: ReadonlyMap<InstrumentId, Rate>,
): PeriodEnd {
  const counted = accounts.filter((a) => a.inBalance && !a.archive);
  const inBalance = new Set(counted.map((a) => a.id));
  const income: Array<Money> = [];
  const expenses: Array<Money> = [];
  const transfers: Array<Money> = [];
  for (const mk of markers) {
    if (mk.state !== "planned" || mk.date < period.from || mk.date >= period.to) {
      continue;
    }
    const into = inBalance.has(mk.incomeAccount);
    const outOf = inBalance.has(mk.outcomeAccount);
    const legs = transactionLegs(mk);
    if (mk.incomeAccount === mk.outcomeAccount) {
      if (into && legs.income.units > 0) {
        income.push(legs.income);
      }
      if (outOf && legs.outcome.units > 0) {
        expenses.push(negate(legs.outcome));
      }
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

/** One day of the month's balance path: the in-balance accounts at the day's end. */
export interface BalanceDay {
  readonly date: string;
  readonly balance: Money;
  /** After today: what the plans still to happen would leave. */
  readonly planned: boolean;
}

/**
 * The same balance day by day through the period (DESIGN.md, Overview): the days so far worked back
 * from `end.now` through the period's transactions, the days ahead forward through its planned
 * operations, an overdue one on today, as `periodEnd` counts them. Its last day is `end.free`. Every
 * amount at the rates `end` used, so the line and the figure agree.
 *
 * shortcut: a transaction dated after the period is in `end.now` but not worked back, so the days
 * before it read that much high; pass such rows too if they become common.
 */
export function balancePath(
  end: PeriodEnd,
  transactions: ReadonlyArray<Legs & { readonly date: string }>,
  markers: ReadonlyArray<ReminderMarker>,
  period: DateRange,
  today: string,
  rates: ReadonlyMap<InstrumentId, Rate>,
): Array<BalanceDay> {
  const currency = end.free.instrument;
  const inBalance = new Set(end.accounts.map((a) => a.id));
  // what one row does to the balance, in its currency; a transfer between two accounts in it
  // nothing, as `periodEnd` counts it, so the last day is its figure to the unit
  const effect = (row: Legs): Array<Money> => {
    const into = row.incomeAccount !== null && inBalance.has(row.incomeAccount);
    const outOf = row.outcomeAccount !== null && inBalance.has(row.outcomeAccount);
    if (into && outOf && row.incomeAccount !== row.outcomeAccount) {
      return [];
    }
    const legs = transactionLegs(row);
    return [...(into ? [legs.income] : []), ...(outOf ? [negate(legs.outcome)] : [])];
  };
  const byDay = new Map<string, Array<Money>>();
  const add = (date: string, items: Array<Money>) => {
    const list = byDay.get(date) ?? [];
    list.push(...items);
    byDay.set(date, list);
  };
  // a row already in the balance, entered on its day: undone for the days before it
  const undone: Array<Money> = [];
  for (const t of transactions) {
    if (t.date < period.from || t.date >= period.to) {
      continue;
    }
    const items = effect(t);
    undone.push(...items);
    add(t.date, items);
  }
  for (const mk of markers) {
    if (mk.state !== "planned" || mk.date < period.from || mk.date >= period.to) {
      continue;
    }
    add(mk.date < today ? today : mk.date, effect(mk));
  }
  // the evening before the period: now, less every row of it already in the balance
  let balance = sumConverted(currency, [end.now.money, ...undone.map(negate)], rates);
  const days: Array<BalanceDay> = [];
  for (let date = period.from; date < period.to; date = shiftDate(date, 1)) {
    balance = sumConverted(currency, [balance, ...(byDay.get(date) ?? [])], rates);
    days.push({ date, balance, planned: date > today });
  }
  return days;
}

/**
 * The lowest end of a day from today on, when the plans dip below both today and the period's end:
 * a fall that lasts to the end is the projected figure already.
 */
export function lowestAhead(days: ReadonlyArray<BalanceDay>, today: string): BalanceDay | null {
  const ahead = days.filter((d) => d.date >= today);
  const [first] = ahead;
  const last = ahead.at(-1);
  if (!first || !last) {
    return null;
  }
  const low = ahead.reduce((a, b) => (b.balance.units < a.balance.units ? b : a));
  return low.balance.units < Math.min(first.balance.units, last.balance.units) ? low : null;
}
