import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { budgetView } from "@aqmoney/core/budget/budget.ts";
import type { BudgetGroup, BudgetLine, BudgetView } from "@aqmoney/core/budget/budget.ts";
import { usedShare } from "@aqmoney/core/budget/budget.ts";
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
import { subtractMoney } from "@aqmoney/core/lib/money.ts";
import { monthOf, monthRange, shiftMonth } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { netWorthOn } from "@aqmoney/core/lib/net-worth.ts";
import { eachDay, sampleDates, shiftDate } from "@aqmoney/core/lib/rates.ts";
import { matchesFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import type { TransactionFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import { matchesSearch } from "@aqmoney/core/lib/transaction-query.ts";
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

/** How full its fullest limit is, its subcategories' included. */
const fullest = (group: BudgetGroup) =>
  Math.max(...[group, ...group.lines].map((line) => usedShare(line) ?? 0));

/** The categories with a limit, the fullest on top, and the others by what they came to. None is left out. */
export function bySide(view: BudgetView) {
  return {
    limited: view.groups
      .filter(isLimited)
      .sort((a, b) => fullest(b) - fullest(a) || b.plan.units - a.plan.units),
    others: view.groups
      .filter((group) => !isLimited(group))
      .sort((a, b) => b.actual.units - a.actual.units),
  };
}

/** How many months stand side by side in Analytics. */
const YEAR = 12;

/** One side of a month by category, the same for the year around it, and what was kept of the month. */
export function useAnalytics({ ledger, base }: ScreenProps, month: Month, kind: BreakdownKind) {
  const today = useToday();
  const startDay = ledger.user.monthStartDay;
  const now = useCurrentMonth(startDay);
  const since = useFirstMonth();
  // the year up to now, or up to the month on show once that is further back
  const last = month > shiftMonth(now, -YEAR) ? now : month;
  const { transactions, ctx } = useAnalyticsData(
    ledger,
    base,
    shiftMonth(last, -YEAR),
    last,
    today,
  );
  const withRepayments = useSelector(includeCreditPayments.atom);
  return useMemo(() => {
    if (!transactions) {
      return undefined;
    }
    const compared = comparison(month, "previous", { today, startDay, first: since });
    const of = (each: Month, side: BreakdownKind = kind) =>
      monthBreakdown(transactions, each, side, "category", ctx, {
        includeCreditPayments: side === "expense" && withRepayments,
        compare: each === month ? compared.ranges : [],
      });
    const shown = of(month);
    const other = of(month, kind === "expense" ? "income" : "expense").total;
    const [income, expense] = kind === "expense" ? [other, shown.total] : [shown.total, other];
    const kept = subtractMoney(income, expense);
    return {
      shown,
      /** The month it is compared with; none before the first. */
      before: compared.months[0],
      year: Array.from({ length: YEAR }, (_, i) => shiftMonth(last, i + 1 - YEAR)).map((each) =>
        each === month ? shown : of(each),
      ),
      /** The running month is not whole yet, so it would only pull an average down. */
      whole: (each: Month) => (since === undefined || each >= since) && each < now,
      kept,
      income,
      expense,
    };
  }, [transactions, ctx, month, kind, last, now, since, startDay, today, withRepayments]);
}

export const RANGES = { month: 30, quarter: 91, year: 365, all: null } as const;
export type Range = keyof typeof RANGES;

/** Net worth over the last days, or since the first transaction. */
export function useWorth({ ledger, base }: ScreenProps, range: Range) {
  const today = useToday();
  const startDay = ledger.user.monthStartDay;
  const since = useFirstMonth();
  const first = since && monthRange(since, startDay).from;
  const back = RANGES[range];
  const wanted = back === null ? first : shiftDate(today, -back);
  // before the first transaction there is nothing to draw
  const from = first && wanted && first > wanted ? first : (wanted ?? today);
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
