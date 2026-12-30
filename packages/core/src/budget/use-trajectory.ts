import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "#/hooks/use-today.ts";
import { includeCreditPayments } from "#/lib/device-preferences.ts";
import { flowOf } from "#/lib/ledger.ts";
import { fromUnits, sumMoney } from "#/lib/money.ts";
import type { Money } from "#/lib/money.ts";
import { monthRange } from "#/lib/month.ts";
import type { Month } from "#/lib/month.ts";
import { periodEnd } from "#/lib/period-end.ts";
import { convertAt, eachDay, shiftDate } from "#/lib/rates.ts";
import { safeToSpend } from "#/lib/safe-to-spend.ts";
import { plannedByDay, spendingByDay } from "#/overview/spending.ts";
import { useBudgets } from "#/shared/api/zenmoney/budgets.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";

export interface TrajectoryPoint {
  readonly key: string;
  readonly day: number;
  readonly date: string;
  readonly spent: number;
  readonly spentMoney: Money;
  readonly income: number;
  readonly incomeMoney: Money;
  readonly planned: boolean;
}

export interface TrajectoryProps {
  ledger: Ledger;
  base: Instrument;
  month: Month;
}

/**
 * What can still be spent this month and the running totals behind it: actual income and spending up to
 * today, then the rest of the month from planned operations and what is left of the category budgets.
 */
export function useTrajectory({ ledger, base, month }: TrajectoryProps) {
  const today = useToday();
  const startDay = ledger.user.monthStartDay;
  const now = useCurrentMonth(startDay);
  const isCurrent = month === now;
  const { transactions, ctx } = useAnalyticsData(ledger, base, month, month, today);
  const budgets = useBudgets(month, month).data;
  const markers = useReminderMarkers().data;
  const withRepayments = useSelector(includeCreditPayments.atom);

  const end = useMemo(
    () =>
      markers && isCurrent
        ? periodEnd(
            ledger.accounts,
            markers,
            monthRange(month, startDay),
            ledger.currency,
            ledger.instruments,
          )
        : null,
    [markers, isCurrent, ledger, month, startDay],
  );

  const series = useMemo(() => {
    if (!transactions || !markers || !budgets) {
      return null;
    }
    const range = monthRange(month, startDay);
    const allDays = eachDay(range.from, shiftDate(range.to, -1));
    const daysInMonth = allDays.length;
    const actualTx = transactions.filter((t) => !t.deleted && t.date <= today);
    const spentActual = spendingByDay(actualTx, month, ctx, today, withRepayments);
    const baseId = ctx.rates.base;
    const zero: Money = { units: 0, instrument: baseId };

    // Cumulative actual income day by day through today (or month end for past months).
    const lastActualDate = today < range.to ? today : shiftDate(range.to, -1);
    const incomeByDate = new Map<string, Array<Money>>();
    for (const t of actualTx) {
      if (t.date < range.from || t.date > lastActualDate) {
        continue;
      }
      const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
      if (flow === null || flow.side !== "income") {
        continue;
      }
      incomeByDate.set(t.date, [
        ...(incomeByDate.get(t.date) ?? []),
        convertAt(flow.amount, t.date, ctx.rates).money,
      ]);
    }
    const actualPoints: Array<TrajectoryPoint> = [];
    for (const s of spentActual) {
      const earned = sumMoney(baseId, [
        actualPoints.at(-1)?.incomeMoney ?? zero,
        ...(incomeByDate.get(s.date) ?? []),
      ]);
      actualPoints.push({
        key: s.date,
        day: s.day,
        date: s.date,
        spent: fromUnits(s.total.units),
        spentMoney: s.total,
        income: fromUnits(earned.units),
        incomeMoney: earned,
        planned: false,
      });
    }

    const lastSpent = spentActual.at(-1)?.total ?? zero;
    const received = actualPoints.at(-1)?.incomeMoney ?? zero;
    const plannedDays = plannedByDay(
      markers,
      month,
      ctx,
      today,
      lastSpent,
      transactions,
      budgets,
      withRepayments,
    );
    const plannedPoints: Array<TrajectoryPoint> = plannedDays.map((p) => {
      const incTotal = sumMoney(baseId, [received, p.income]);
      return {
        key: p.date,
        day: p.day,
        date: p.date,
        spent: fromUnits(p.total.units),
        spentMoney: p.total,
        income: fromUnits(incTotal.units),
        incomeMoney: incTotal,
        planned: true,
      };
    });

    // Anchor dotted projection to the last actual point so lines connect seamlessly.
    const anchor = actualPoints.at(-1);
    const projectedLine =
      anchor && plannedPoints.length > 0 && plannedPoints[0]?.day !== anchor.day
        ? [anchor, ...plannedPoints]
        : plannedPoints;

    // Single combined timeline for hover ownership (actual up to today, planned after).
    const byDay = new Map<number, TrajectoryPoint>();
    for (const p of actualPoints) {
      byDay.set(p.day, p);
    }
    for (const p of plannedPoints) {
      if (!byDay.has(p.day)) {
        byDay.set(p.day, p);
      }
    }
    const timeline = [...byDay.values()].sort((a, b) => a.day - b.day);

    const spentSoFar = lastSpent;

    return {
      actualPoints,
      projectedLine,
      timeline,
      daysInMonth,
      todayDay: isCurrent ? actualPoints.at(-1)?.day : undefined,
      figures: safeToSpend({ received, spent: spentSoFar, ahead: plannedDays }),
      last: shiftDate(range.to, -1),
    };
  }, [transactions, markers, budgets, month, startDay, today, ctx, isCurrent, withRepayments]);
  return { series, end, isCurrent, isPast: month < now, withRepayments };
}
