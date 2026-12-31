import { payeeOf } from "@aqmoney/core/lib/breakdown.ts";
import type { AnalyticsContext } from "@aqmoney/core/lib/breakdown.ts";
import type { LifeEvent } from "@aqmoney/core/lib/device-preferences.ts";
import { categoryOf, flowOf } from "@aqmoney/core/lib/ledger.ts";
import { subtractMoney, sumMoney } from "@aqmoney/core/lib/money.ts";
import { monthOf } from "@aqmoney/core/lib/month.ts";
import { convertAt, dayNumber, noteOf, shiftDate } from "@aqmoney/core/lib/rates.ts";
import type { RateTable, Valued } from "@aqmoney/core/lib/rates.ts";
import { typicalExpenses } from "@aqmoney/core/lib/runway.ts";
import type { Lookups } from "@aqmoney/core/lib/transaction-query.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

export function eventExpense(t: Transaction, ledger: Lookups) {
  const flow = flowOf(t, ledger.accountsById, ledger.tagsById);
  return flow?.side === "expense" ? flow.amount : undefined;
}

/** Bought on the event's days. A planned payment, such as rent, would have come anyway. */
export const onEventDays = ({ days }: Pick<LifeEvent, "days">, t: Transaction) =>
  days !== undefined && t.date >= days.from && t.date <= days.to && t.reminderMarker === null;

/** Whether a transaction belongs to the event: picked by hand, or on its days and not left out. */
export function inEvent(event: LifeEvent) {
  const [picked, excluded] = [new Set(event.transactions), new Set(event.excluded)];
  return (t: Transaction) => picked.has(t.id) || (onEventDays(event, t) && !excluded.has(t.id));
}

// Read the current rows each time: a deleted purchase or one corrected to a transfer stops counting.
export function eventSummary(
  event: LifeEvent,
  transactions: ReadonlyArray<Transaction>,
  ledger: Lookups,
  rates: RateTable,
  today: string,
) {
  const byCategory = new Map<string, Array<Valued>>();
  const rows: Array<Transaction> = [];
  for (const t of transactions.filter(inEvent(event))) {
    const amount = eventExpense(t, ledger);
    if (!amount) {
      continue;
    }
    rows.push(t);
    const key = categoryOf(t, ledger.tagsById)?.id ?? "";
    const group = byCategory.get(key) ?? [];
    group.push(convertAt(amount, t.date, rates));
    byCategory.set(key, group);
  }
  const categories = Array.from(byCategory, ([id, items]) => ({
    id,
    value: sumMoney(
      rates.base,
      items.map((i) => i.money),
    ),
    rates: noteOf(items),
  })).sort((a, b) => b.value.units - a.value.units);
  const total = sumMoney(
    rates.base,
    categories.map((g) => g.value),
  );
  const budget = event.budget && convertAt(event.budget, today, rates);
  return {
    event,
    rows: rows.sort((a, b) => b.date.localeCompare(a.date)),
    total,
    categories,
    rates: noteOf(categories.map((g) => g.rates)),
    budget,
    remaining: budget && subtractMoney(budget.money, total),
  };
}

// ---- suggestions ----

/** A purchase is big from this share of a usual month's expenses, and an event from this many of them. */
const BIG = 0.1;
const EVENT = 0.5;
/** Big purchases of one category this close together are about the same thing. */
const GAP_DAYS = 60;
/** Whoever is paid this much in as many months is a habit or a bill, such as rent without a plan. */
const HABIT_MONTHS = 3;
/** How long before the first and after the last of them the small ones still belong. */
const AROUND_DAYS = 14;

export interface SuggestedEvent {
  readonly name: string;
  readonly transactions: ReadonlyArray<Transaction>;
}

/**
 * What of the past year looks like an event and is in none yet: big purchases of one category close together,
 * with the small ones and refunds around them, or a single purchase as large as many. The largest one names it.
 */
export function suggestedEvents(
  events: ReadonlyArray<LifeEvent>,
  transactions: ReadonlyArray<Transaction>,
  ctx: AnalyticsContext,
  today: string,
): Array<SuggestedEvent> {
  const payee = (t: Transaction) => payeeOf(t, ctx.merchantsById);
  const usual = typicalExpenses(transactions, ctx, today);
  if (usual <= 0) {
    return [];
  }
  const taken = events.map(inEvent);
  const byCategory = new Map<string, Array<{ t: Transaction; units: number }>>();
  for (const t of transactions) {
    const amount = eventExpense(t, ctx);
    const tag = categoryOf(t, ctx.tagsById);
    const past = t.date > shiftDate(today, -365) && t.date <= today;
    if (!amount || !tag || !past || t.reminderMarker !== null || taken.some((has) => has(t))) {
      continue;
    }
    const key = tag.parent ?? tag.id;
    const rows = byCategory.get(key) ?? [];
    rows.push({ t, units: convertAt(amount, t.date, ctx.rates).money.units });
    byCategory.set(key, rows);
  }
  return [...byCategory].flatMap(([category, rows]) => {
    rows.sort((a, b) => a.t.date.localeCompare(b.t.date));
    const large = rows.filter(({ units }) => units >= usual * BIG);
    const monthsOf = (t: Transaction) =>
      new Set(large.flatMap((row) => (payee(row.t) === payee(t) ? [monthOf(row.t.date)] : [])))
        .size;
    const groups: Array<typeof rows> = [];
    for (const row of large.filter(({ t }) => !payee(t) || monthsOf(t) < HABIT_MONTHS)) {
      const last = groups.at(-1)?.at(-1);
      if (last && dayNumber(row.t.date) - dayNumber(last.t.date) <= GAP_DAYS) {
        groups.at(-1)?.push(row);
      } else {
        groups.push([row]);
      }
    }
    return groups.flatMap((big) => {
      const [first, last] = [big[0], big.at(-1)];
      const [largest] = [...big].sort((a, b) => b.units - a.units);
      const total = big.reduce((sum, { units }) => sum + units, 0);
      if (!first || !last || !largest || total < usual * EVENT) {
        return [];
      }
      const from = shiftDate(first.t.date, -AROUND_DAYS);
      const to = shiftDate(last.t.date, AROUND_DAYS);
      return [
        {
          name:
            largest.t.comment?.trim() ||
            payee(largest.t) ||
            (ctx.tagsById.get(category)?.title ?? ""),
          transactions:
            big.length === 1
              ? [first.t]
              : rows.flatMap(({ t }) => (t.date >= from && t.date <= to ? [t] : [])),
        },
      ];
    });
  });
}
