import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { budgetView } from "@aqmoney/core/budget/budget.ts";
import type { BudgetGroup, BudgetLine, BudgetView } from "@aqmoney/core/budget/budget.ts";
import { balanceOf, joinedBalance } from "@aqmoney/core/accounts-panel/panel.ts";
import { sidesOf } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import { useAnalyticsData } from "@aqmoney/core/hooks/use-analytics-data.ts";
import { useFirstMonth } from "@aqmoney/core/hooks/use-first-month.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "@aqmoney/core/hooks/use-today.ts";
import { monthBreakdown, monthTotals } from "@aqmoney/core/lib/breakdown.ts";
import type { AnalyticsContext, BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { comparison } from "@aqmoney/core/lib/compare.ts";
import { groupByDay } from "@aqmoney/core/lib/day-groups.ts";
import { includeCreditPayments, projection } from "@aqmoney/core/lib/device-preferences.ts";
import {
  categoryShifts,
  mostFrequentPayee,
  regularPayments,
  standoutPurchase,
} from "@aqmoney/core/insights/insights.ts";
import { formatDayRange } from "@aqmoney/core/lib/format-date.ts";
import { categoryOf, isUndated } from "@aqmoney/core/lib/ledger.ts";
import {
  change,
  fromUnits,
  medianMoney,
  money,
  roundUnits,
  sumMoney,
} from "@aqmoney/core/lib/money.ts";
import { monthOf, monthRange, monthsBetween, shiftMonth } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { netWorthOn } from "@aqmoney/core/lib/net-worth.ts";
import { dayNumber, eachDay, sampleDates, shiftDate } from "@aqmoney/core/lib/rates.ts";
import type { RateTable } from "@aqmoney/core/lib/rates.ts";
import { daysOfLiving, typicalExpenses } from "@aqmoney/core/lib/runway.ts";
import { shared } from "@aqmoney/core/lib/shared.ts";
import { matchesFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import type { TransactionFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import { matchesSearch } from "@aqmoney/core/lib/transaction-query.ts";
import { plannedByDay } from "@aqmoney/core/overview/spending.ts";
import { agendaOf } from "@aqmoney/core/schedule/agenda.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { useBudgets } from "@aqmoney/core/shared/api/zenmoney/budgets.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

import type { ListView } from "./view.ts";

// What the screens read. Every figure comes from the same functions as the web app's screens. What goes through every
// transaction is `shared`: a tab, the sheet over it and the next visit read one result.

export interface ScreenProps {
  ledger: Ledger;
  /** The main currency, with its rate. */
  base: Instrument;
}

/** Where today is in the month, 0 to 1; undefined for another month. */
export function usePace(ledger: Ledger, month: Month): number | undefined {
  const today = useToday();
  const startDay = ledger.user.monthStartDay;
  return useMemo(() => {
    const range = monthRange(month, startDay);
    const days = eachDay(range.from, shiftDate(range.to, -1));
    const index = days.indexOf(today);
    return index < 0 ? undefined : (index + 1) / days.length;
  }, [month, startDay, today]);
}

/** One side of the month's budget, as the web's Budget screen has it. */
export function useBudget({ ledger, base }: ScreenProps, month: Month, kind: BreakdownKind) {
  const today = useToday();
  const { transactions, ctx } = useAnalyticsData(ledger, base, month, month, today);
  const budgets = useBudgets(month, month).data;
  const markers = useReminderMarkers().data;
  const withRepayments = useSelector(includeCreditPayments.atom);
  return useMemo(
    () =>
      transactions && budgets && markers
        ? budgetView({
            month,
            kind,
            monthStartDay: ledger.user.monthStartDay,
            currency: ledger.currency,
            rates: ledger.instruments,
            tags: ledger.tags,
            tagsById: ledger.tagsById,
            accountsById: ledger.accountsById,
            budgets,
            markers,
            repaymentRates: withRepayments ? ctx.rates : undefined,
            breakdown: monthBreakdown(transactions, month, kind, "category", ctx, {
              includeCreditPayments: withRepayments,
            }),
          })
        : undefined,
    [transactions, budgets, markers, month, kind, ledger, ctx, withRepayments],
  );
}

/** A plan, or a limit typed as 0: nothing may be spent there. */
export const isLimited = (line: BudgetLine | BudgetGroup): boolean =>
  line.plan.units > 0 || line.locked || ("lines" in line && line.lines.some((l) => l.locked));

/**
 * A side of the budget in its two parts. `limited` has the largest on top, so each keeps its place all month. `unplanned`
 * is what no limit covers: the categories without one by what they came to, the repayments when none is planned, and what
 * has no category. None is left out.
 */
export function bySide(view: BudgetView) {
  const others = view.groups
    .filter((group) => !isLimited(group))
    .sort((a, b) => b.actual.units - a.actual.units);
  const planned = view.repayments !== undefined && view.repayments.plan.units > 0;
  const loose = planned ? undefined : view.repayments;
  return {
    limited: view.groups.filter(isLimited),
    repayments: planned ? view.repayments : undefined,
    unplanned: {
      groups: others,
      repayments: loose,
      uncategorised: view.uncategorised,
      actual: sumMoney(view.actual.instrument, [
        ...others.map((group) => group.actual),
        view.uncategorised,
        ...(loose ? [loose.actual] : []),
      ]),
      empty: others.length === 0 && !loose && view.uncategorised.units === 0,
    },
  };
}

/** How many months back a usual one is read from. */
const YEAR = 12;

/** How far ahead a budget can be planned from here. */
const AHEAD = 12;

const totalsOf = shared(
  (
    all: ReadonlyArray<Transaction>,
    ctx: AnalyticsContext,
    kind: BreakdownKind,
    today: string,
    withRepayments: boolean,
  ) =>
    monthTotals(
      all.filter((t) => t.date <= today),
      kind,
      ctx,
      withRepayments,
    ),
);

/**
 * What every month there is came to on one side, and from this month on what it is to come to by its plans and
 * limits.
 */
export function useMonths({ ledger, base }: ScreenProps, kind: BreakdownKind) {
  const today = useToday();
  const startDay = ledger.user.monthStartDay;
  const now = useCurrentMonth(startDay);
  const since = useFirstMonth();
  const first = since && since < now ? since : now;
  const last = shiftMonth(now, AHEAD);
  const { all, ctx } = useAnalyticsData(ledger, base, first, last, today);
  const budgets = useBudgets(now, last).data;
  const markers = useReminderMarkers().data;
  const withRepayments = useSelector(includeCreditPayments.atom);
  const months = useMemo(() => {
    if (!all || !budgets || !markers) {
      return undefined;
    }
    const totals = totalsOf(all, ctx, kind, today, withRepayments);
    // what is to come needs this month's transactions, and the plans the earlier ones were recorded for
    const { from } = monthRange(now, startDay);
    const recent = all.filter((t) => t.date >= from || t.reminderMarker !== null);
    return monthsBetween(first, last).map((each) => {
      const total = totals.get(each) ?? { units: 0, instrument: base.id };
      if (each < now) {
        return { month: each, total };
      }
      const end = plannedByDay(
        markers,
        each,
        ctx,
        today,
        total,
        recent,
        budgets.filter((budget) => budget.date.startsWith(each)),
        withRepayments,
      ).at(-1);
      return {
        month: each,
        total,
        expected: end && (kind === "expense" ? end.total : sumMoney(base.id, [total, end.income])),
      };
    });
  }, [all, budgets, markers, ctx, base, kind, now, first, last, startDay, today, withRepayments]);
  return months;
}

/** How a month's side stands against the month before it, so far in both when it is running. */
export function useAgainst({ ledger, base }: ScreenProps, month: Month, kind: BreakdownKind) {
  const today = useToday();
  const startDay = ledger.user.monthStartDay;
  const now = useCurrentMonth(startDay);
  const since = useFirstMonth();
  const { all, ctx } = useAnalyticsData(ledger, base, shiftMonth(month, -1), month, today);
  const withRepayments = useSelector(includeCreditPayments.atom);
  return useMemo(() => {
    // none for the first month, and none for one yet to come
    const { ranges, months: before } = comparison(month, "previous", {
      today,
      startDay,
      first: since,
    });
    if (!all || month > now || before[0] === undefined) {
      return undefined;
    }
    const { change } = monthBreakdown(all, month, kind, "category", ctx, {
      includeCreditPayments: kind === "expense" && withRepayments,
      compare: ranges,
    });
    return change === null ? undefined : { month: before[0], change };
  }, [all, ctx, month, kind, now, since, startDay, today, withRepayments]);
}

/** The days a period is compared with, named: from `before` to the day before it starts. */
export const daysBefore = (before: string, from: string, locale: string): string =>
  formatDayRange(before, shiftDate(from, -1), locale);

/** The days a drawer is about, both included, and the first of as many days before them. */
export interface Period {
  readonly from: string;
  readonly to: string;
  readonly before?: string | undefined;
}

/** A median of fewer months than this says nothing of a usual one. */
const MEDIAN_MONTHS = 3;

/**
 * What `filters` come to on one side: in every month up to now, or up to `period` when that is still to come; in the
 * period itself, and in the one before it. The median is of the last whole months with anything in them, so it is the
 * same whichever month is open.
 */
export function useSpending(
  { ledger, base }: ScreenProps,
  filters: TransactionFilters,
  period: Period,
  kind: BreakdownKind,
) {
  const today = useToday();
  const startDay = ledger.user.monthStartDay;
  const now = useCurrentMonth(startDay);
  const since = useFirstMonth();
  const [opening, closing] = [monthOf(period.from, startDay), monthOf(period.to, startDay)];
  const last = closing > now ? closing : now;
  const first = [since ?? now, now, opening].reduce((a, b) => (a < b ? a : b));
  const { all, ctx } = useAnalyticsData(ledger, base, first, last, today);
  return useMemo(() => {
    if (!all) {
      return undefined;
    }
    const found = all.filter((t) => t.date <= today && matchesFilters(t, filters, ledger));
    const totals = monthTotals(found, kind, ctx);
    const sumOf = (of: (t: Transaction) => boolean) =>
      sumMoney(base.id, monthTotals(found.filter(of), kind, ctx).values());
    const within = (t: Transaction) => t.date >= period.from && t.date <= period.to;
    const { before } = period;
    const total = sumOf(within);
    const whole = [...totals].flatMap(([month, each]) =>
      month < now && month >= shiftMonth(now, -YEAR) && each.units > 0 ? [each] : [],
    );
    return {
      total,
      change:
        before === undefined
          ? undefined
          : change(
              total,
              sumOf((t) => t.date >= before && t.date < period.from),
            ),
      median: whole.length < MEDIAN_MONTHS ? null : medianMoney(base.id, whole),
      months: monthsBetween(first, last).map((month) => ({
        month,
        total: totals.get(month) ?? money(0, base.id),
        open: month >= opening && month <= closing,
      })),
      /** The subcategories of a category, the largest first. */
      partsOf: (category: string) =>
        ledger.tags
          .filter((tag) => tag.parent === category)
          .map((tag) => ({
            tag,
            total: sumOf((t) => within(t) && categoryOf(t, ledger.tagsById)?.id === tag.id),
          }))
          .filter((part) => part.total.units !== 0)
          .sort((a, b) => b.total.units - a.total.units),
    };
  }, [all, ctx, ledger, base, filters, period, kind, first, last, opening, closing, now, today]);
}

const regularOf = shared(regularPayments);

/** Everyone who is paid about once a month. */
export function useRegular({ ledger, base }: ScreenProps) {
  const today = useToday();
  const now = useCurrentMonth(ledger.user.monthStartDay);
  const { all, ctx } = useAnalyticsData(ledger, base, shiftMonth(now, -YEAR), now, today);
  return all && regularOf(all, ctx, today);
}

export const RANGES = { month: 30, quarter: 91, year: 365, all: null } as const;
export type Range = keyof typeof RANGES;

/** Into how many equal parts the bars of a finding cut a range: weeks, months, quarters. */
const PARTS = { month: 4, quarter: 3, year: 4, all: 1 } as const;

/** The first day of a range up to today, and of the ledger: before that there is nothing to draw. */
function useStart(ledger: Ledger, range: Range) {
  const today = useToday();
  const since = useFirstMonth();
  const first = since && monthRange(since, ledger.user.monthStartDay).from;
  const back = RANGES[range];
  const wanted = back === null ? first : shiftDate(today, -back);
  return { today, first, from: first && wanted && first > wanted ? first : (wanted ?? today) };
}

const worthOf = shared(
  (
    all: ReadonlyArray<Transaction>,
    ledger: Ledger,
    rates: RateTable,
    from: string,
    today: string,
    account?: Account,
  ) =>
    netWorthOn(
      account ? sidesOf(account, ledger.joined) : [...ledger.accountsById.values()],
      all,
      sampleDates(from, today),
      rates,
    ),
);

/** Net worth over the last days, or since the first transaction; and `own`, the same of one account alone. */
export function useWorth(
  { ledger, base }: ScreenProps,
  range: Range,
  account: Account | undefined,
) {
  const { from, today } = useStart(ledger, range);
  const startDay = ledger.user.monthStartDay;
  const { all, ctx } = useAnalyticsData(
    ledger,
    base,
    monthOf(from, startDay),
    monthOf(today, startDay),
    today,
  );
  return {
    days: all && worthOf(all, ledger, ctx.rates, from, today),
    own: all && account && worthOf(all, ledger, ctx.rates, from, today, account),
  };
}

const insightsOf = shared(
  (
    all: ReadonlyArray<Transaction>,
    ctx: AnalyticsContext,
    range: Range,
    from: string,
    before: string | undefined,
    today: string,
    withRepayments: boolean,
  ) => {
    const startDay = ctx.monthStartDay;
    const end = shiftDate(today, 1);
    const of = (side: BreakdownKind) =>
      monthBreakdown(all, monthOf(today, startDay), side, "category", ctx, {
        range: { from, to: end },
        compare: before ? [{ from: before, to: from }] : [],
        includeCreditPayments: side === "expense" && withRepayments,
        // enough to find one among them that does not come every month
        largestLimit: 30,
      });
    const [income, expense] = [of("income"), of("expense")];
    const days = { from, to: today, before };
    const regular = regularOf(all, ctx, today);
    const count = 2 * PARTS[range];
    const length = before ? dayNumber(end) - dayNumber(before) : 0;
    const cut = (part: number) => shiftDate(before ?? from, Math.round((length * part) / count));
    /** Spending by category in the period before and this one, each cut into the same number of parts. */
    const parts = before
      ? Array.from({ length: count }, (_, part) => {
          const { groups } = monthBreakdown(
            all,
            monthOf(today, startDay),
            "expense",
            "category",
            ctx,
            {
              range: { from: cut(part), to: cut(part + 1) },
              includeCreditPayments: withRepayments,
            },
          );
          return new Map(groups.map((group) => [group.key, group.total]));
        })
      : [];
    return {
      income,
      expense,
      days,
      regular,
      shifts: before
        ? categoryShifts(expense).map((shift) => ({
            ...shift,
            parts: parts.map((part, index) => ({
              amount: Math.max(0, fromUnits(part.get(shift.key)?.units ?? 0)),
              now: index >= count / 2,
            })),
          }))
        : [],
      frequent: mostFrequentPayee(all, ctx, days),
      standout: standoutPurchase(expense, new Map(all.map((t) => [t.id, t])), ctx, regular),
    };
  },
);

/**
 * Where the money of the last days went and came from, against as many days before them; and what of it is worth
 * noticing (`insights.ts`).
 */
export function useInsights({ ledger, base }: ScreenProps, range: Range) {
  const { from, first, today } = useStart(ledger, range);
  const startDay = ledger.user.monthStartDay;
  const back = RANGES[range];
  const earlier = back === null ? undefined : shiftDate(from, -back);
  // half a period before is no comparison
  const before = first && earlier && earlier >= first ? earlier : undefined;
  const { all, ctx } = useAnalyticsData(
    ledger,
    base,
    monthOf(before ?? from, startDay),
    monthOf(today, startDay),
    today,
  );
  const withRepayments = useSelector(includeCreditPayments.atom);
  return all && insightsOf(all, ctx, range, from, before, today, withRepayments);
}

/** What accounts and savings hold today, and what a usual month costs. */
const heldOf = shared(
  (all: ReadonlyArray<Transaction>, ledger: Ledger, ctx: AnalyticsContext, today: string) => {
    const [now] = netWorthOn([...ledger.accountsById.values()], all, [today], ctx.rates);
    const { base } = ctx.rates;
    return (
      now && {
        median: { units: roundUnits(typicalExpenses(all, ctx, today), 0), instrument: base },
        held: sumMoney(
          base,
          (["accounts", "savings"] as const).flatMap((group) => now.byGroup.get(group) ?? []),
        ),
      }
    );
  },
);

/**
 * How many days accounts and savings last with nothing coming in, at what the reader says a month costs or else at the
 * median one; undefined while too few months are known.
 */
export function useRunway({ ledger, base }: ScreenProps) {
  const today = useToday();
  const now = useCurrentMonth(ledger.user.monthStartDay);
  const since = useFirstMonth();
  const { all, ctx } = useAnalyticsData(ledger, base, shiftMonth(now, -YEAR), now, today);
  const chosen = useSelector(projection.atom, ({ living }) => living);
  const past = all && heldOf(all, ledger, ctx, today);
  // the first month is rarely whole, and fewer than three whole ones say nothing of a usual one
  if (!past || past.median.units <= 0 || since === undefined || shiftMonth(since, 4) > now) {
    return undefined;
  }
  // one typed in another main currency says nothing in this one
  const living = chosen?.instrument === base.id ? chosen : past.median;
  return { ...past, living, days: daysOfLiving(past.held, living) };
}

/** What is planned: the missed ones and the days to come. */
export function useAgenda(ledger: Ledger, filters: TransactionFilters) {
  const markers = useReminderMarkers().data;
  const today = useToday();
  return useMemo(
    () =>
      markers &&
      agendaOf(markers, {
        today,
        context: {
          currency: ledger.currency,
          rates: ledger.instruments,
          accountsById: ledger.accountsById,
        },
        matches: (t) => matchesFilters(t, filters, ledger),
      }),
    [markers, today, ledger, filters],
  );
}

/** Recorded transactions by day, latest first, narrowed by the list's view. Opening balances have no day. */
export function useFeed(ledger: Ledger, { q, filters, days }: ListView) {
  const all = useTransactions(days ? { from: days.from, to: shiftDate(days.to, 1) } : {}).data;
  return useMemo(
    () =>
      all &&
      groupByDay(
        all.filter(
          (t) => !isUndated(t) && matchesFilters(t, filters, ledger) && matchesSearch(t, q, ledger),
        ),
        {
          currency: ledger.currency,
          rates: ledger.instruments,
          accountsById: ledger.accountsById,
        },
      ),
    [all, filters, q, ledger],
  );
}

/** An account as the reader sees it: one that holds several currencies stands for all of them. */
export function shownBalance(account: Account, ledger: Ledger) {
  const whole = ledger.joined.get(account.id);
  return {
    ids: whole ? whole.accounts.map((a) => a.id) : [account.id],
    balance: whole ? joinedBalance(whole, ledger.instruments).money : balanceOf(account),
  };
}
