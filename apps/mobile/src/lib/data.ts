import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { budgetView } from "@aqmoney/core/budget/budget.ts";
import type { BudgetGroup, BudgetLine, BudgetView } from "@aqmoney/core/budget/budget.ts";
import { balanceOf, joinedBalance } from "@aqmoney/core/accounts-panel/panel.ts";
import { useAnalyticsData } from "@aqmoney/core/hooks/use-analytics-data.ts";
import { useFirstMonth } from "@aqmoney/core/hooks/use-first-month.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "@aqmoney/core/hooks/use-today.ts";
import { monthBreakdown, monthTotals } from "@aqmoney/core/lib/breakdown.ts";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { groupByDay } from "@aqmoney/core/lib/day-groups.ts";
import { includeCreditPayments } from "@aqmoney/core/lib/device-preferences.ts";
import type { Period } from "@aqmoney/core/insights/use-insights.ts";
import { categoryOf, isUndated } from "@aqmoney/core/lib/ledger.ts";
import { change, medianMoney, money, sumMoney } from "@aqmoney/core/lib/money.ts";
import { monthOf, monthRange, monthsBetween, shiftMonth } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { eachDay, shiftDate } from "@aqmoney/core/lib/rates.ts";
import { matchesFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import type { TransactionFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import { matchesSearch } from "@aqmoney/core/lib/transaction-query.ts";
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

/** Purchases a report leaves out (`useEventExclusion`), so what it opens does too. */
type Excluded = (t: Transaction) => boolean;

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
  excluded?: Excluded,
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
    const found = all.filter(
      (t) => t.date <= today && !excluded?.(t) && matchesFilters(t, filters, ledger),
    );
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
  }, [
    all,
    ctx,
    ledger,
    base,
    filters,
    period,
    kind,
    excluded,
    first,
    last,
    opening,
    closing,
    now,
    today,
  ]);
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
export function useFeed(ledger: Ledger, { q, filters, days }: ListView, excluded?: Excluded) {
  const all = useTransactions(days ? { from: days.from, to: shiftDate(days.to, 1) } : {}).data;
  return useMemo(
    () =>
      all &&
      groupByDay(
        all.filter(
          (t) =>
            !isUndated(t) &&
            !excluded?.(t) &&
            matchesFilters(t, filters, ledger) &&
            matchesSearch(t, q, ledger),
        ),
        {
          currency: ledger.currency,
          rates: ledger.instruments,
          accountsById: ledger.accountsById,
        },
      ),
    [all, filters, q, ledger, excluded],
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
