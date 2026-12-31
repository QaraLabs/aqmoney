import { categoryOf, flowOf, isOptional, isUndated, topCategoryOf } from "#/lib/ledger.ts";
import type { DateRange } from "#/lib/compare.ts";
import {
  averageMoney,
  change,
  ratio,
  subtractMoney,
  sumMoney,
  transactionLegs,
} from "#/lib/money.ts";
import type { Money } from "#/lib/money.ts";
import { compareDates, monthOf, monthRange, shiftUnit, unitRange, unitStart } from "#/lib/month.ts";
import type { Month, PeriodUnit } from "#/lib/month.ts";
import { convertAt, convertLeg, noteOf, shiftDate } from "#/lib/rates.ts";
import type { RateNote, RateTable, Valued } from "#/lib/rates.ts";
import { accountGroup } from "#/shared/api/zenmoney/accounts.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Merchant } from "#/shared/api/zenmoney/merchants.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// Breakdown (DESIGN.md, Breakdown): one period (a month, or on Breakdown also a quarter or a year)
// of expenses or income by category or by payee, against what it is compared with (the period before
// unless told otherwise, `#/lib/compare.ts`), with each group's change, the largest transactions and
// the periods around it. The `month…` names below stand for the period; `month` is its first month.
//
// Amounts come from `flowOf`: transfers, savings moves and debts are never income or expenses, and a refund (income in
// an expense-only category) lowers that category's expenses rather than counting as income. A group's total can so
// go below zero in a month of returns. Each amount is converted at the rate of its own date.

export interface AnalyticsContext {
  /** Every account, archived too. */
  readonly accountsById: ReadonlyMap<string, Account>;
  readonly tagsById: ReadonlyMap<string, Tag>;
  readonly merchantsById: ReadonlyMap<string, Merchant>;
  /** Rates in the display currency, which is `rates.base`. */
  readonly rates: RateTable;
  /** The day the user's months start on (`user.monthStartDay`), as `monthRange` takes it. */
  readonly monthStartDay: number;
  /** The website of a payee, for its logo (`payeeWebsites`); left out where no payee is drawn. */
  readonly payeeDomain?: (payee: string) => string | null;
}

/** The day a month's balance is read on: its last day, or `today` for the current month. */
export const monthEnd = (month: Month, today: string, startDay: number): string => {
  const last = shiftDate(monthRange(month, startDay).to, -1);
  return last < today ? last : today;
};

/**
 * The days the Overview, Breakdown, Plan and Net worth value over `first`..`last`: from the day before the first month (the
 * opening balance) to the last month's end, or today.
 */
export const analyticsRange = (first: Month, last: Month, today: string, startDay: number) => ({
  first: shiftDate(monthRange(first, startDay).from, -1),
  last: monthEnd(last, today, startDay),
});

export type BreakdownKind = "income" | "expense";
export type BreakdownGrouping = "category" | "payee";

/** How a payee's part of a category starts its key, apart from any tag id. */
export const PAYEE_CHILD = "\u0000payee:";

/** Separate from both real categories and payees so changing the grouping keeps the same total. */
export const CREDIT_PAYMENTS_KEY = "\u0000credit-payments";

function isCreditAccount(account: Account): boolean {
  return account.type === "loan" || (account.type === "ccard" && (account.creditLimit ?? 0) > 0);
}

// Use the paying leg so the chart shows the cash outflow at the actual transfer rate.
export function creditPayment(
  t: Transaction | ReminderMarker,
  ctx: Pick<AnalyticsContext, "accountsById" | "rates">,
): Valued | null {
  if (("deleted" in t && t.deleted) || isUndated(t) || !t.incomeAccount || !t.outcomeAccount) {
    return null;
  }
  const to = ctx.accountsById.get(t.incomeAccount);
  const from = ctx.accountsById.get(t.outcomeAccount);
  if (!to || !from || !isCreditAccount(to) || isCreditAccount(from)) {
    return null;
  }
  if (accountGroup(from) === "debts") {
    return null;
  }
  const { income, outcome } = transactionLegs(t);
  if (income.units <= 0 || outcome.units <= 0) {
    return null;
  }
  return convertLeg(outcome, income, t.date, ctx.rates);
}

interface Item {
  readonly transaction: Transaction;
  readonly key: string;
  readonly tag: Tag | null;
  readonly payee: string | null;
  /** Subcategory key within a top-level category: the category itself when it has no parent. */
  readonly childKey: string;
  readonly childTag: Tag | null;
  /** Signed: what the transaction adds to `kind`, refunds negative. */
  readonly valued: Valued;
  readonly refund: boolean;
}

/** The key a payee groups under: the merchant's title, else the payee text, case and spacing ignored. */
export function payeeOf(t: Transaction, merchants: ReadonlyMap<string, Merchant>): string | null {
  const title = (t.merchant === null ? undefined : merchants.get(t.merchant)?.title) ?? t.payee;
  const trimmed = title?.trim().replaceAll(/\s+/g, " ");
  return trimmed ? trimmed : null;
}

function itemsOf(
  transactions: ReadonlyArray<Transaction>,
  range: { readonly from: string; readonly to: string },
  kind: BreakdownKind,
  grouping: BreakdownGrouping,
  ctx: AnalyticsContext,
  optional: boolean,
  includeCreditPayments = false,
): Array<Item> {
  const items: Array<Item> = [];
  for (const t of transactions) {
    if (t.date < range.from || t.date >= range.to) {
      continue;
    }
    if (optional && !isOptional(t, ctx.tagsById)) {
      continue;
    }
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    if (flow === null && includeCreditPayments && kind === "expense" && !optional) {
      const valued = creditPayment(t, ctx);
      if (valued) {
        items.push({
          transaction: t,
          key: CREDIT_PAYMENTS_KEY,
          tag: null,
          payee: null,
          childKey: CREDIT_PAYMENTS_KEY,
          childTag: null,
          valued,
          refund: false,
        });
      }
    }
    if (flow === null || flow.side !== kind) {
      continue;
    }
    const valued = convertAt(flow.amount, t.date, ctx.rates);
    const category = categoryOf(t, ctx.tagsById) ?? null;
    if (grouping === "category") {
      const top = category ? topCategoryOf(category, ctx.tagsById) : null;
      items.push({
        transaction: t,
        key: top?.id ?? "",
        tag: top,
        // splits a category with no subcategories by who paid or was paid (`payeeChildren`)
        payee: payeeOf(t, ctx.merchantsById),
        childKey: category?.id ?? "",
        childTag: category,
        valued,
        refund: flow.refund,
      });
    } else {
      const payee = payeeOf(t, ctx.merchantsById);
      items.push({
        transaction: t,
        key: payee?.toLocaleLowerCase() ?? "",
        tag: null,
        payee,
        childKey: "",
        childTag: null,
        valued,
        refund: flow.refund,
      });
    }
  }
  return items;
}

export interface BreakdownChild {
  /**
   * The subcategory id; the parent's own id for what was recorded on the parent itself; for a
   * category split by payee, `PAYEE_CHILD` and the lowercased payee (nothing after it for none).
   */
  readonly key: string;
  readonly tag: Tag | null;
  /** A payee's part of a category split by payee, as first written; null otherwise and for none. */
  readonly payee: string | null;
  /** The payee's website. */
  readonly domain: string | null;
  readonly total: Money;
  /** Of the month's total; null when the total is zero. */
  readonly share: number | null;
  /** Of its category's total; null when that is zero. */
  readonly shareOfParent: number | null;
  readonly transactionIds: ReadonlyArray<string>;
}

export interface BreakdownGroup {
  /** Top-level category id, or the lowercased payee; '' for no category or no payee. */
  readonly key: string;
  /** Category grouping: the top-level category; null for uncategorised and for payee grouping. */
  readonly tag: Tag | null;
  /** Payee grouping: the payee as first written; null for no payee and for category grouping. */
  readonly payee: string | null;
  /** The payee's website. */
  readonly domain: string | null;
  readonly total: Money;
  readonly share: number | null;
  /** The same group in the month before. */
  readonly previous: Money;
  readonly delta: Money;
  /** Relative change; null when the group had nothing the month before. */
  readonly change: number | null;
  /**
   * Category grouping: the subcategories with anything this month, largest first, then what was
   * recorded on the category itself (its own id as the key) when there is any. When nothing this
   * month was on a subcategory, the payees instead, when there are two or more: salary from two
   * employers reads as two lines. Empty when there is neither to split by, and for payees.
   */
  readonly children: ReadonlyArray<BreakdownChild>;
  readonly transactionIds: ReadonlyArray<string>;
  readonly rates: RateNote;
}

export interface LargestTransaction {
  readonly id: string;
  readonly date: string;
  readonly groupKey: string;
  readonly native: Money;
  readonly value: Money;
  readonly rates: RateNote;
}

export interface MonthBreakdown {
  readonly month: Month;
  readonly unit: PeriodUnit;
  readonly kind: BreakdownKind;
  readonly grouping: BreakdownGrouping;
  readonly total: Money;
  readonly previous: Money;
  /** Includes groups with no activity in the selected period, for What changed. */
  readonly previousByKey: ReadonlyMap<string, Money>;
  readonly delta: Money;
  readonly change: number | null;
  /** Groups with anything this month, largest first. */
  readonly groups: ReadonlyArray<BreakdownGroup>;
  /** The month's largest transactions on this side, refunds left out; at most `largestLimit`. */
  readonly largest: ReadonlyArray<LargestTransaction>;
  readonly rates: RateNote;
}

const groupTotals = (items: ReadonlyArray<Item>, base: number) => {
  const byKey = new Map<string, Array<Item>>();
  for (const item of items) {
    byKey.set(item.key, [...(byKey.get(item.key) ?? []), item]);
  }
  return new Map(
    [...byKey].map(([key, list]) => [
      key,
      {
        list,
        total: sumMoney(
          base,
          list.map((i) => i.valued.money),
        ),
      },
    ]),
  );
};

/**
 * The total and each group's total over `ranges`, averaged across them: what a month is compared
 * with (`comparison`). A group missing from a range counts zero there; no ranges, all zero.
 */
function periodTotals(
  transactions: ReadonlyArray<Transaction>,
  ranges: ReadonlyArray<DateRange>,
  kind: BreakdownKind,
  grouping: BreakdownGrouping,
  ctx: AnalyticsContext,
  optional = false,
  includeCreditPayments = false,
) {
  const base = ctx.rates.base;
  const zero: Money = { units: 0, instrument: base };
  const each = ranges.map((range) =>
    groupTotals(
      itemsOf(transactions, range, kind, grouping, ctx, optional, includeCreditPayments),
      base,
    ),
  );
  const keys = new Set(each.flatMap((totals) => [...totals.keys()]));
  return {
    total:
      averageMoney(
        base,
        each.map((totals) =>
          sumMoney(
            base,
            [...totals.values()].map((t) => t.total),
          ),
        ),
      ) ?? zero,
    byKey: new Map(
      [...keys].map((key) => [
        key,
        averageMoney(
          base,
          each.map((totals) => totals.get(key)?.total ?? zero),
        ) ?? zero,
      ]),
    ),
  };
}

export function monthBreakdown(
  transactions: ReadonlyArray<Transaction>,
  month: Month,
  kind: BreakdownKind,
  grouping: BreakdownGrouping,
  ctx: AnalyticsContext,
  {
    largestLimit = 10,
    includeCreditPayments = false,
    optional = false,
    unit = "month",
    range = unitRange(month, unit, ctx.monthStartDay),
    compare = [unitRange(shiftUnit(month, -1, unit), unit, ctx.monthStartDay)],
  }: {
    unit?: PeriodUnit;
    /** Other days than the period's own, such as the last 30. */
    range?: DateRange;
    largestLimit?: number;
    /** Include repayments as a separate group alongside expenses. */
    includeCreditPayments?: boolean;
    /** Only what is on categories ZenMoney marks as optional (`isOptional`). */
    optional?: boolean;
    /** The days compared with (`comparison`'s ranges), averaged; none, and nothing has a change. */
    compare?: ReadonlyArray<DateRange>;
  } = {},
): MonthBreakdown {
  const base = ctx.rates.base;
  const zero: Money = { units: 0, instrument: base };
  const current = itemsOf(
    transactions,
    range,
    kind,
    grouping,
    ctx,
    optional,
    includeCreditPayments,
  );
  const now = groupTotals(current, base);
  const then = periodTotals(
    transactions,
    compare,
    kind,
    grouping,
    ctx,
    optional,
    includeCreditPayments,
  );
  const total = sumMoney(
    base,
    current.map((i) => i.valued.money),
  );
  const previous = then.total;

  const domainOf = (payee: string | null) =>
    payee === null ? null : (ctx.payeeDomain?.(payee) ?? null);

  const childOf = (
    key: string,
    items: ReadonlyArray<Item>,
    parentTotal: Money,
    fields: Pick<BreakdownChild, "tag" | "payee">,
  ): BreakdownChild => {
    const childTotal = sumMoney(
      base,
      items.map((i) => i.valued.money),
    );
    return {
      key,
      ...fields,
      domain: domainOf(fields.payee),
      total: childTotal,
      share: ratio(childTotal, total),
      shareOfParent: ratio(childTotal, parentTotal),
      transactionIds: items.map((i) => i.transaction.id),
    };
  };

  // a category with nothing on its subcategories, by payee: largest first, no payee last
  const payeeChildren = (items: ReadonlyArray<Item>, parentTotal: Money): Array<BreakdownChild> => {
    const byPayee = new Map<string, Array<Item>>();
    for (const item of items) {
      const key = PAYEE_CHILD + (item.payee?.toLocaleLowerCase() ?? "");
      byPayee.set(key, [...(byPayee.get(key) ?? []), item]);
    }
    if (byPayee.size < 2) {
      return [];
    }
    return [...byPayee]
      .map(([key, list]) =>
        childOf(key, list, parentTotal, { tag: null, payee: list[0]?.payee ?? null }),
      )
      .sort(
        (a, b) =>
          Number(a.payee === null) - Number(b.payee === null) || b.total.units - a.total.units,
      );
  };

  const subcategories = (
    entries: ReadonlyArray<readonly [string, ReadonlyArray<Item>]>,
    key: string,
    parentTotal: Money,
  ): Array<BreakdownChild> => {
    // only the category itself: it has nothing to split
    if (entries.every(([childKey]) => childKey === key)) {
      return [];
    }
    const children = entries.map(([childKey, items]) =>
      childOf(childKey, items, parentTotal, { tag: items[0]?.childTag ?? null, payee: null }),
    );
    // the part on the category itself goes last, after its subcategories
    return children.sort(
      (a, b) => Number(a.key === key) - Number(b.key === key) || b.total.units - a.total.units,
    );
  };

  const group = (key: string): BreakdownGroup => {
    const entry = now.get(key);
    const list = entry?.list ?? [];
    const sample = list[0];
    const value = entry?.total ?? zero;
    const earlier = then.byKey.get(key) ?? zero;
    const children = new Map<string, Array<Item>>();
    if (grouping === "category") {
      for (const item of list) {
        children.set(item.childKey, [...(children.get(item.childKey) ?? []), item]);
      }
    }
    const split = subcategories([...children], key, value);
    const payee = grouping === "payee" ? (sample?.payee ?? null) : null;
    return {
      key,
      tag: sample?.tag ?? null,
      payee,
      domain: domainOf(payee),
      total: value,
      share: ratio(value, total),
      previous: earlier,
      delta: subtractMoney(value, earlier),
      change: change(value, earlier),
      children: grouping === "category" && split.length === 0 ? payeeChildren(list, value) : split,
      transactionIds: list.map((i) => i.transaction.id),
      rates: noteOf(list.map((i) => i.valued)),
    };
  };

  const groups = [...now.keys()].map(group).sort((a, b) => b.total.units - a.total.units);
  return {
    month: unitStart(month, unit),
    unit,
    kind,
    grouping,
    total,
    previous,
    previousByKey: then.byKey,
    delta: subtractMoney(total, previous),
    change: change(total, previous),
    groups,
    largest: current
      .filter((i) => !i.refund)
      .sort(
        (a, b) =>
          b.valued.money.units - a.valued.money.units ||
          compareDates(b.transaction.date, a.transaction.date),
      )
      .slice(0, largestLimit)
      .map((i) => ({
        id: i.transaction.id,
        date: i.transaction.date,
        groupKey: i.key,
        native: i.valued.source,
        value: i.valued.money,
        rates: noteOf([i.valued]),
      })),
    rates: noteOf(current.map((i) => i.valued)),
  };
}

/**
 * What every month with anything on one side came to, in one pass over the transactions: the same totals as
 * `monthBreakdown` gives a month at a time, for a row of many months.
 */
export function monthTotals(
  transactions: ReadonlyArray<Transaction>,
  kind: BreakdownKind,
  ctx: AnalyticsContext,
  includeCreditPayments = false,
): ReadonlyMap<Month, Money> {
  const totals = new Map<Month, Money>();
  for (const t of transactions) {
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    const amount =
      flow?.side === kind
        ? convertAt(flow.amount, t.date, ctx.rates).money
        : flow === null && includeCreditPayments && kind === "expense"
          ? creditPayment(t, ctx)?.money
          : undefined;
    if (amount) {
      const month = monthOf(t.date, ctx.monthStartDay);
      const before = totals.get(month);
      totals.set(month, before ? sumMoney(ctx.rates.base, [before, amount]) : amount);
    }
  }
  return totals;
}

export interface StripMonth {
  readonly month: Month;
  readonly total: Money;
  readonly rates: RateNote;
}

/** One side's totals for `count` periods ending with `last`'s, oldest first: the month strip. */
export function monthStrip(
  transactions: ReadonlyArray<Transaction>,
  last: Month,
  kind: BreakdownKind,
  ctx: AnalyticsContext,
  {
    count = 12,
    optional = false,
    unit = "month",
  }: { count?: number; optional?: boolean; unit?: PeriodUnit } = {},
): Array<StripMonth> {
  return Array.from({ length: count }, (_, i) => {
    const month = shiftUnit(unitStart(last, unit), i - count + 1, unit);
    const items = itemsOf(
      transactions,
      unitRange(month, unit, ctx.monthStartDay),
      kind,
      "category",
      ctx,
      optional,
    );
    return {
      month,
      total: sumMoney(
        ctx.rates.base,
        items.map((item) => item.valued.money),
      ),
      rates: noteOf(items.map((item) => item.valued)),
    };
  });
}

export interface FoldedGroups {
  /** The largest groups, in order. */
  readonly top: ReadonlyArray<BreakdownGroup>;
  /** Everything after them in one line, and the groups it holds; null when nothing was folded. */
  readonly rest: {
    readonly total: Money;
    readonly share: number | null;
    readonly groups: ReadonlyArray<BreakdownGroup>;
  } | null;
}

/**
 * The ranked list and the chart show at most `limit` lines: the largest `limit - 1` groups and the
 * rest in one, so a long tail of small payees does not crowd them. The folded line keeps its groups,
 * so it can open to them. Fewer groups are shown as they are.
 */
export function foldGroups(b: MonthBreakdown, limit = 8): FoldedGroups {
  if (b.groups.length <= limit) {
    return { top: b.groups, rest: null };
  }
  const top = b.groups.slice(0, limit - 1);
  const tail = b.groups.slice(limit - 1);
  const total = sumMoney(
    b.total.instrument,
    tail.map((g) => g.total),
  );
  return { top, rest: { total, share: ratio(total, b.total), groups: tail } };
}
