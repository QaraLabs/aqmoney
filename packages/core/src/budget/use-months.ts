import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import { useFirstMonth } from "#/hooks/use-first-month.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "#/hooks/use-today.ts";
import { monthBreakdown, monthTotals } from "#/lib/breakdown.ts";
import type { AnalyticsContext, BreakdownKind } from "#/lib/breakdown.ts";
import { comparison } from "#/lib/compare.ts";
import { includeCreditPayments } from "#/lib/device-preferences.ts";
import { sumMoney } from "#/lib/money.ts";
import { monthRange, monthsBetween, shiftMonth } from "#/lib/month.ts";
import type { Month } from "#/lib/month.ts";
import { shared } from "#/lib/shared.ts";
import { plannedByDay } from "#/overview/spending.ts";
import { useBudgets } from "#/shared/api/zenmoney/budgets.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// Budget's months side by side, and how one stands against the month before it.

interface Side {
  ledger: Ledger;
  /** The main currency, with its rate. */
  base: Instrument;
}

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
export function useMonths({ ledger, base }: Side, kind: BreakdownKind) {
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
export function useAgainst({ ledger, base }: Side, month: Month, kind: BreakdownKind) {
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
