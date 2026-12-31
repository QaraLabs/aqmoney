import { CREDIT_PAYMENTS_KEY, payeeOf } from "#/lib/breakdown.ts";
import type { AnalyticsContext, MonthBreakdown } from "#/lib/breakdown.ts";
import { categoryOf, flowOf, originalAmount } from "#/lib/ledger.ts";
import { change, money, subtractMoney, sumMoney } from "#/lib/money.ts";
import type { Money } from "#/lib/money.ts";
import { compareDates } from "#/lib/month.ts";
import { convertAt, dayNumber, shiftDate } from "#/lib/rates.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

// What is worth noticing in a stretch of days: which categories moved, what recurs and what it costs now, who is
// paid most often and the one purchase that stands out. Each finding has a threshold, so a quiet period has few.

/** Someone paid about once a month. */
export interface RegularPayment {
  /** As a filter of payees takes it. */
  readonly payee: string;
  readonly tag: Tag | null;
  /** The day of the last payment. */
  readonly date: string;
  /** The last payment, in the main currency. */
  readonly amount: Money;
  /** The last payment as it was charged, and what every one before it was, when that differs. */
  readonly charged: Money;
  readonly before: Money | null;
}

export interface Shift {
  readonly key: string;
  readonly now: Money;
  readonly before: Money;
  readonly delta: Money;
  /** Null when there was nothing before. */
  readonly change: number | null;
}

export interface FrequentPayee {
  readonly payee: string;
  readonly tag: Tag | null;
  readonly count: number;
  readonly total: Money;
  readonly average: Money;
}

interface Payment {
  readonly transaction: Transaction;
  readonly payee: string;
  readonly tag: Tag | null;
  readonly value: Money;
}

/** Expenses with a payee on `from`..`to`, both included, by payee, each oldest first. Refunds are not payments. */
function paymentsByPayee(
  transactions: ReadonlyArray<Transaction>,
  ctx: AnalyticsContext,
  from: string,
  to: string,
): Map<string, Array<Payment>> {
  const byPayee = new Map<string, Array<Payment>>();
  for (const t of transactions) {
    if (t.date < from || t.date > to) {
      continue;
    }
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    const payee = payeeOf(t, ctx.merchantsById);
    if (flow?.side !== "expense" || flow.refund || payee === null) {
      continue;
    }
    const key = payee.toLocaleLowerCase();
    const list = byPayee.get(key) ?? [];
    list.push({
      transaction: t,
      payee,
      tag: categoryOf(t, ctx.tagsById) ?? null,
      value: convertAt(flow.amount, t.date, ctx.rates).money,
    });
    byPayee.set(key, list);
  }
  for (const list of byPayee.values()) {
    list.sort((a, b) => compareDates(a.transaction.date, b.transaction.date));
  }
  return byPayee;
}

/** Between two monthly payments: a short February, a weekend, a day or two late. */
export const MONTHLY = { least: 25, most: 37 };
/** How far back a payment is looked for: three of them, and one more that shows an old price. */
const REGULAR_DAYS = 190;
const REGULAR_COUNT = 3;
/** Bills move by the season; twice as much is another kind of purchase. */
const REGULAR_SPREAD = 2;
/** Below this a price is the same: a rounding, or a rate. */
const PRICE_STEP = 0.02;

/** What a payment cost where it was made: a subscription in dollars keeps its price while the rate moves. */
export const chargedFor = (t: Transaction): Money =>
  originalAmount(t, "expense") ?? money(t.outcome, t.outcomeInstrument);

/** Everyone paid monthly up to now, the dearest first. */
export function regularPayments(
  transactions: ReadonlyArray<Transaction>,
  ctx: AnalyticsContext,
  today: string,
): Array<RegularPayment> {
  const found: Array<RegularPayment> = [];
  for (const list of paymentsByPayee(
    transactions,
    ctx,
    shiftDate(today, -REGULAR_DAYS),
    today,
  ).values()) {
    const last = list.at(-1);
    if (!last || list.length < REGULAR_COUNT) {
      continue;
    }
    const days = list.map((p) => dayNumber(p.transaction.date));
    const monthly = days.every((day, i) => {
      const gap = day - (days[i - 1] ?? day - MONTHLY.least);
      return gap >= MONTHLY.least && gap <= MONTHLY.most;
    });
    const running = dayNumber(today) - (days.at(-1) ?? 0) <= MONTHLY.most;
    const values = list.map((p) => p.value.units);
    if (!monthly || !running || Math.max(...values) > Math.min(...values) * REGULAR_SPREAD) {
      continue;
    }
    const charged = list.map((p) => chargedFor(p.transaction));
    const now = charged.at(-1) ?? last.value;
    const [first, ...others] = charged.slice(0, -1);
    const same = (a: Money, b: Money) =>
      a.instrument === b.instrument && Math.abs(a.units - b.units) <= b.units * PRICE_STEP;
    found.push({
      payee: last.payee,
      tag: last.tag,
      date: last.transaction.date,
      amount: last.value,
      charged: now,
      // a bill that is never the same twice has no price to go up
      before:
        first &&
        others.every((each) => same(each, first)) &&
        first.instrument === now.instrument &&
        !same(now, first)
          ? first
          : null,
    });
  }
  return found.sort((a, b) => b.amount.units - a.amount.units);
}

/** A category moved when it did by a part of itself, and of everything spent, that can be felt. */
const SHIFT_OF_ITSELF = 0.15;
const SHIFT_OF_ALL = 0.03;

/** The categories that moved against what the period is compared with, the largest move first. */
export function categoryShifts(shown: MonthBreakdown): Array<Shift> {
  const zero: Money = { units: 0, instrument: shown.total.instrument };
  const now = new Map(shown.groups.map((group) => [group.key, group.total]));
  const all = Math.max(shown.total.units, shown.previous.units);
  return [...new Set([...now.keys(), ...shown.previousByKey.keys()])]
    .flatMap((key): Array<Shift> => {
      const value = now.get(key) ?? zero;
      const before = shown.previousByKey.get(key) ?? zero;
      const delta = subtractMoney(value, before);
      const by = change(value, before);
      const felt =
        delta.units !== 0 &&
        Math.abs(delta.units) >= all * SHIFT_OF_ALL &&
        (by === null || Math.abs(by) >= SHIFT_OF_ITSELF);
      return felt ? [{ key, now: value, before, delta, change: by }] : [];
    })
    .sort((a, b) => Math.abs(b.delta.units) - Math.abs(a.delta.units));
}

/** Fewer visits than this in a month are not a habit. */
const HABIT_A_MONTH = 5;

/** Whoever was paid most often on `from`..`to`, both included, when that is often. */
export function mostFrequentPayee(
  transactions: ReadonlyArray<Transaction>,
  ctx: AnalyticsContext,
  { from, to }: { readonly from: string; readonly to: string },
): FrequentPayee | undefined {
  const base = ctx.rates.base;
  const months = (dayNumber(to) - dayNumber(from) + 1) / 30;
  const [most] = [...paymentsByPayee(transactions, ctx, from, to).values()].sort(
    (a, b) => b.length - a.length,
  );
  const last = most?.at(-1);
  if (!most || !last || most.length < HABIT_A_MONTH * Math.max(1, months)) {
    return undefined;
  }
  const total = sumMoney(
    base,
    most.map((p) => p.value),
  );
  return {
    payee: last.payee,
    tag: last.tag,
    count: most.length,
    total,
    average: { units: Math.round(total.units / most.length), instrument: base },
  };
}

export interface StandoutPurchase {
  readonly transaction: Transaction;
  readonly payee: string | null;
  readonly tag: Tag | null;
  /** A transfer to a loan or credit card counted alongside expenses (`CREDIT_PAYMENTS_KEY`). */
  readonly repayment: boolean;
  readonly value: Money;
}

/** How a standout purchase is named in findings: credit repayments, its payee, its category, or none. */
export function standoutName(
  standout: Pick<StandoutPurchase, "payee" | "tag" | "repayment">,
): string {
  return standout.repayment
    ? m.overview_credit_payments()
    : (standout.payee ?? standout.tag?.title ?? m.tx_no_category());
}

/** How a shifted group is named in findings: credit repayments, its category, or none. */
export function shiftName(key: string, tagsById: ReadonlyMap<string, Tag>): string {
  if (key === CREDIT_PAYMENTS_KEY) {
    return m.overview_credit_payments();
  }
  return tagsById.get(key)?.title ?? m.tx_no_category();
}

/** The largest purchase of the period that does not come every month, when it is a visible part of it. */
export function standoutPurchase(
  shown: MonthBreakdown,
  transactionsById: ReadonlyMap<string, Transaction>,
  ctx: AnalyticsContext,
  regular: ReadonlyArray<RegularPayment>,
): StandoutPurchase | undefined {
  const monthly = new Set(regular.map((each) => each.payee.toLocaleLowerCase()));
  for (const each of shown.largest) {
    const transaction = transactionsById.get(each.id);
    if (!transaction) {
      continue;
    }
    const repayment = each.groupKey === CREDIT_PAYMENTS_KEY;
    const payee = repayment ? null : payeeOf(transaction, ctx.merchantsById);
    if (payee !== null && monthly.has(payee.toLocaleLowerCase())) {
      continue;
    }
    return each.value.units >= shown.total.units * SHIFT_OF_ALL
      ? {
          transaction,
          payee,
          tag: repayment ? null : (categoryOf(transaction, ctx.tagsById) ?? null),
          repayment,
          value: each.value,
        }
      : undefined;
  }
  return undefined;
}
