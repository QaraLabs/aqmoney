import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { budgetView } from "@aqmoney/core/budget/budget.ts";
import type { BudgetGroup, BudgetLine, BudgetView } from "@aqmoney/core/budget/budget.ts";
import { balanceOf, joinedBalance } from "@aqmoney/core/accounts-panel/panel.ts";
import { useAnalyticsData } from "@aqmoney/core/hooks/use-analytics-data.ts";
import { useFirstMonth } from "@aqmoney/core/hooks/use-first-month.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "@aqmoney/core/hooks/use-today.ts";
import { monthBreakdown } from "@aqmoney/core/lib/breakdown.ts";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { comparison } from "@aqmoney/core/lib/compare.ts";
import { groupByDay } from "@aqmoney/core/lib/day-groups.ts";
import { includeCreditPayments } from "@aqmoney/core/lib/device-preferences.ts";
import { isUndated } from "@aqmoney/core/lib/ledger.ts";
import { roundUnits, subtractMoney, sumMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { monthOf, monthRange, shiftMonth } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { netWorthOn } from "@aqmoney/core/lib/net-worth.ts";
import { eachDay, sampleDates, shiftDate } from "@aqmoney/core/lib/rates.ts";
import { daysOfLiving, typicalExpenses } from "@aqmoney/core/lib/runway.ts";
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

import type { ListView } from "./view.ts";

// What the screens read. Every figure comes from the same functions as the web app's screens.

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

/** The categories with a limit, the largest on top so each keeps its place all month, and the others by what they came to. None is left out. */
export function bySide(view: BudgetView) {
  return {
    limited: view.groups.filter(isLimited),
    others: view.groups
      .filter((group) => !isLimited(group))
      .sort((a, b) => b.actual.units - a.actual.units),
  };
}

/** How many months stand side by side in Budget. */
const YEAR = 12;

/**
 * What each month of the year around this one came to on one side, and from this month on what it is to come to by its
 * plans and limits; with how this one stands against the month before.
 */
export function useYear({ ledger, base }: ScreenProps, month: Month, kind: BreakdownKind) {
  const today = useToday();
  const startDay = ledger.user.monthStartDay;
  const now = useCurrentMonth(startDay);
  const since = useFirstMonth();
  // up to next month, the first one to plan, or to the month on show when that is outside
  const next = shiftMonth(now, 1);
  const last = month > next || month <= shiftMonth(next, -YEAR) ? month : next;
  const { transactions, ctx } = useAnalyticsData(
    ledger,
    base,
    shiftMonth(last, -YEAR),
    last,
    today,
  );
  const budgets = useBudgets(now, last > now ? last : now).data;
  const markers = useReminderMarkers().data;
  const withRepayments = useSelector(includeCreditPayments.atom);
  return useMemo(() => {
    if (!transactions || !budgets || !markers) {
      return undefined;
    }
    const compared = comparison(month, "previous", { today, startDay, first: since });
    const of = (each: Month) =>
      monthBreakdown(transactions, each, kind, "category", ctx, {
        includeCreditPayments: kind === "expense" && withRepayments,
        compare: each === month ? compared.ranges : [],
      });
    const expected = (each: Month, total: Money) => {
      const end = plannedByDay(
        markers,
        each,
        ctx,
        today,
        total,
        transactions,
        budgets.filter((budget) => budget.date.startsWith(each)),
        withRepayments,
      ).at(-1);
      return end && (kind === "expense" ? end.total : sumMoney(base.id, [total, end.income]));
    };
    const months = Array.from({ length: YEAR }, (_, i) => shiftMonth(last, i + 1 - YEAR)).map(
      (each) => {
        const shown = of(each);
        return {
          month: each,
          total: shown.total,
          expected: each < now ? undefined : expected(each, shown.total),
          change: shown.change,
        };
      },
    );
    return {
      months,
      /** The month it is compared with; none before the first, and none for one yet to come. */
      before: month > now ? undefined : compared.months[0],
      change: months.find((each) => each.month === month)?.change ?? null,
    };
  }, [
    transactions,
    budgets,
    markers,
    ctx,
    base,
    month,
    kind,
    now,
    last,
    since,
    startDay,
    today,
    withRepayments,
  ]);
}

export const RANGES = { month: 30, quarter: 91, year: 365, all: null } as const;
export type Range = keyof typeof RANGES;

/** The first day of a range up to today, and of the ledger: before that there is nothing to draw. */
function useStart(ledger: Ledger, range: Range) {
  const today = useToday();
  const since = useFirstMonth();
  const first = since && monthRange(since, ledger.user.monthStartDay).from;
  const back = RANGES[range];
  const wanted = back === null ? first : shiftDate(today, -back);
  return { today, first, from: first && wanted && first > wanted ? first : (wanted ?? today) };
}

/** Net worth over the last days, or since the first transaction. */
export function useWorth({ ledger, base }: ScreenProps, range: Range) {
  const { from, today } = useStart(ledger, range);
  const startDay = ledger.user.monthStartDay;
  const { all, ctx } = useAnalyticsData(
    ledger,
    base,
    monthOf(from, startDay),
    monthOf(today, startDay),
    today,
  );
  return useMemo(
    () =>
      all &&
      netWorthOn([...ledger.accountsById.values()], all, sampleDates(from, today), ctx.rates),
    [all, ctx, ledger, from, today],
  );
}

/** Where the money of the last days went, or came from, against as many days before them; and what was kept of it. */
export function useInsights({ ledger, base }: ScreenProps, range: Range, kind: BreakdownKind) {
  const { from, first, today } = useStart(ledger, range);
  const startDay = ledger.user.monthStartDay;
  const back = RANGES[range];
  const earlier = back === null ? undefined : shiftDate(from, -back);
  // half a period before is no comparison
  const before = first && earlier && earlier >= first ? earlier : undefined;
  const { transactions, ctx } = useAnalyticsData(
    ledger,
    base,
    monthOf(before ?? from, startDay),
    monthOf(today, startDay),
    today,
  );
  const withRepayments = useSelector(includeCreditPayments.atom);
  return useMemo(() => {
    if (!transactions) {
      return undefined;
    }
    const of = (side: BreakdownKind) =>
      monthBreakdown(transactions, monthOf(today, startDay), side, "category", ctx, {
        range: { from, to: shiftDate(today, 1) },
        compare: before ? [{ from: before, to: from }] : [],
        includeCreditPayments: side === "expense" && withRepayments,
      });
    const [income, expense] = [of("income"), of("expense")];
    return {
      shown: kind === "expense" ? expense : income,
      income: income.total,
      kept: subtractMoney(income.total, expense.total),
      days: { from, to: today },
      compared: before !== undefined,
    };
  }, [transactions, ctx, kind, from, before, today, startDay, withRepayments]);
}

/** What a usual month costs, and how many days `held` lasts at that; undefined while too few months are known. */
export function useRunway({ ledger, base }: ScreenProps, held: Money) {
  const today = useToday();
  const now = useCurrentMonth(ledger.user.monthStartDay);
  const since = useFirstMonth();
  const { all, ctx } = useAnalyticsData(ledger, base, shiftMonth(now, -YEAR), now, today);
  const living = useMemo(
    () => all && { units: roundUnits(typicalExpenses(all, ctx, today), 0), instrument: base.id },
    [all, ctx, today, base],
  );
  // the first month is rarely whole, and fewer than three whole ones say nothing of a usual one
  if (!living || living.units <= 0 || since === undefined || shiftMonth(since, 4) > now) {
    return undefined;
  }
  const days = daysOfLiving(held, living);
  return { living, days, until: shiftDate(today, days) };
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
