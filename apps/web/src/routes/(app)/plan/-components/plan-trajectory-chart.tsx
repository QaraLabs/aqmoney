import { crosshair, defineChart, dot, lineY, ruleX } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { ChartLegend } from "#/components/charts/chart-legend.tsx";
import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import {
  chartTheme,
  crosshairRule,
  focusRing,
  grid,
  LINE_WIDTH,
  money,
  plotMargin,
  tickLabels,
} from "#/components/charts/chart-theme.ts";
import {
  ChartTooltip,
  ChartTooltipLabel,
  ChartTooltipRow,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { hiddenGroups, includeCreditPayments } from "#/lib/device-preferences.ts";
import { formatShortDate } from "#/lib/format-date.ts";
import { formatCompact } from "#/lib/format-number.ts";
import { flowOf } from "#/lib/ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import { fromUnits, sumMoney, type Money } from "#/lib/money.ts";
import { currentMonth, isoDate, monthRange, type Month } from "#/lib/month.ts";
import { periodEnd } from "#/lib/period-end.ts";
import { safeToSpend } from "#/lib/safe-to-spend.ts";
import { convertAt, eachDay, shiftDate } from "#/lib/rates.ts";
import { useBudgets } from "#/shared/api/zenmoney/budgets.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import { m } from "#/shared/i18n/messages.js";

import { SafeCard } from "./safe-card.tsx";
import { plannedByDay, spendingByDay } from "../../overview/-lib/spending.ts";

interface TrajectoryPoint {
  readonly key: string;
  readonly day: number;
  readonly date: string;
  readonly spent: number;
  readonly spentMoney: Money;
  readonly income: number;
  readonly incomeMoney: Money;
  readonly planned: boolean;
}

const PLAN_DASH = "3 4";

interface TrajectoryProps {
  ledger: Ledger;
  base: Instrument;
  month: Month;
}

// Monthly plan trajectory (burn-up): solid actual income and spending up to today, continuing as
// dotted lines through the rest of the month from planned operations and remaining category budgets,
// paired with the balance projected at month end.
function useTrajectory({ ledger, base, month }: TrajectoryProps) {
  const today = isoDate(new Date());
  const startDay = ledger.user.monthStartDay;
  const isCurrent = month === currentMonth(startDay);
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
    if (!transactions || !markers || !budgets) return null;
    const range = monthRange(month, startDay);
    const allDays = eachDay(range.from, shiftDate(range.to, -1));
    const daysInMonth = allDays.length;
    const actualTx = transactions.filter((t) => !t.deleted && t.date <= today);
    const spentActual = spendingByDay(actualTx, month, ctx, today, withRepayments);
    const baseId = ctx.rates.base;
    const zero: Money = { units: 0, instrument: baseId };

    // Cumulative actual income day by day through today (or month end for past months).
    const lastActualDate = today < range.to ? today : shiftDate(range.to, -1);
    const incomeByDate = new Map<string, Money[]>();
    for (const t of actualTx) {
      if (t.date < range.from || t.date > lastActualDate) continue;
      const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
      if (flow === null || flow.side !== "income") continue;
      incomeByDate.set(t.date, [
        ...(incomeByDate.get(t.date) ?? []),
        convertAt(flow.amount, t.date, ctx.rates).money,
      ]);
    }
    let runningIncome = zero;
    const actualPoints: TrajectoryPoint[] = spentActual.map((s) => {
      const inc = sumMoney(baseId, incomeByDate.get(s.date) ?? []);
      runningIncome = sumMoney(baseId, [runningIncome, inc]);
      return {
        key: s.date,
        day: s.day,
        date: s.date,
        spent: fromUnits(s.total.units),
        spentMoney: s.total,
        income: fromUnits(runningIncome.units),
        incomeMoney: runningIncome,
        planned: false,
      };
    });

    const lastSpent = spentActual.at(-1)?.total ?? zero;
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
    const plannedPoints: TrajectoryPoint[] = plannedDays.map((p) => {
      const incTotal = sumMoney(baseId, [runningIncome, p.income]);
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
    for (const p of actualPoints) byDay.set(p.day, p);
    for (const p of plannedPoints) {
      if (!byDay.has(p.day)) byDay.set(p.day, p);
    }
    const timeline = [...byDay.values()].sort((a, b) => a.day - b.day);

    const spentSoFar = lastSpent;
    const endSpent = plannedPoints.at(-1)?.spentMoney ?? spentSoFar;
    const stillPlanned: Money = {
      units: Math.max(0, endSpent.units - spentSoFar.units),
      instrument: baseId,
    };

    return {
      actualPoints,
      projectedLine,
      timeline,
      daysInMonth,
      todayDay: isCurrent ? actualPoints.at(-1)?.day : undefined,
      spentSoFar,
      stillPlanned,
      figures: isCurrent
        ? safeToSpend({ received: runningIncome, spent: spentSoFar, ahead: plannedDays })
        : null,
      last: shiftDate(range.to, -1),
    };
  }, [transactions, markers, budgets, month, startDay, today, ctx, isCurrent, withRepayments]);
  return { series, end, isCurrent, withRepayments };
}

/** The month running now only: another has nothing left to spend. */
export function SafeToSpendCard(props: TrajectoryProps) {
  const locale = useSelector(localeAtom);
  const { series } = useTrajectory(props);
  if (!series?.figures) return null;
  return (
    <SafeCard
      figures={series.figures}
      until={formatShortDate(series.last, locale)}
      currency={props.ledger.currencyOf(props.ledger.currency)}
    />
  );
}

export function PlanTrajectoryChart(props: TrajectoryProps) {
  const { ledger } = props;
  const locale = useSelector(localeAtom);
  // the projected balance hides with the cards and accounts it starts from
  const hidden = useSelector(hiddenGroups.atom, (groups) => groups.includes("accounts"));
  const { series, end, isCurrent, withRepayments } = useTrajectory(props);
  const expenseLabel = withRepayments ? m.overview_expenses_with_credit() : m.overview_expenses();

  const currency = ledger.currencyOf(ledger.currency);
  const definition = useMemo(() => {
    if (!series) return null;
    const { actualPoints, projectedLine, timeline, daysInMonth, todayDay } = series;
    const lastActual = actualPoints.at(-1);
    const ticks = [1, Math.round(daysInMonth / 2), daysInMonth];
    return defineChart({
      marks: [
        crosshair({ x: crosshairRule, y: false }),
        ...(todayDay !== undefined
          ? [
              decorative(
                ruleX([todayDay], {
                  stroke: "var(--outline-strong)",
                  strokeDasharray: "3 3",
                  strokeWidth: 1,
                }),
              ),
            ]
          : []),
        decorative(
          lineY(actualPoints, {
            x: "day",
            y: "income",
            stroke: money.income,
            strokeWidth: LINE_WIDTH,
          }),
        ),
        ...(projectedLine.length > 1
          ? [
              decorative(
                lineY(projectedLine, {
                  x: "day",
                  y: "income",
                  stroke: money.income,
                  strokeWidth: LINE_WIDTH,
                  strokeDasharray: PLAN_DASH,
                  strokeOpacity: 0.7,
                }),
              ),
              decorative(
                lineY(projectedLine, {
                  x: "day",
                  y: "spent",
                  stroke: money.transfer,
                  strokeWidth: LINE_WIDTH,
                  strokeDasharray: PLAN_DASH,
                }),
              ),
            ]
          : []),
        lineY(timeline, {
          x: "day",
          y: "spent",
          key: "key",
          stroke: "transparent",
          strokeWidth: 1,
        }),
        decorative(
          lineY(actualPoints, {
            x: "day",
            y: "spent",
            stroke: money.ink,
            strokeWidth: LINE_WIDTH,
          }),
        ),
        ...(lastActual && isCurrent
          ? [
              decorative(dot([lastActual], { x: "day", y: "spent", r: 3.5, fill: money.ink })),
              decorative(dot([lastActual], { x: "day", y: "income", r: 3.5, fill: money.income })),
            ]
          : []),
      ],
      scales: {
        x: {
          scale: scaleLinear().domain([1, daysInMonth]),
          axis: {
            line: false,
            ticks: {
              size: 0,
              values:
                todayDay !== undefined
                  ? [...new Set([...ticks, todayDay])].sort((a, b) => a - b)
                  : ticks,
              format: (value: number) =>
                value === todayDay
                  ? m.overview_today()
                  : String(Number(timeline.find((p) => p.day === value)?.date.slice(8) ?? value)),
            },
            tickLabels: {
              ...tickLabels,
              thin: todayDay !== undefined ? { keep: [todayDay] } : true,
            },
          },
        },
        y: {
          scale: scaleLinear,
          nice: true,
          grid,
          axis: {
            line: false,
            ticks: { size: 0, count: 4, format: (v: number) => formatCompact(v, locale) },
            tickLabels,
          },
        },
      },
      margin: plotMargin,
      theme: chartTheme,
      focus: "nearest-x",
      maxFocusDistance: Number.POSITIVE_INFINITY,
      focusRing: { ...focusRing, stroke: money.ink },
      tooltip: {
        use: tooltip,
        portal,
        anchor: { x: "value", y: "plot-top" },
        placement: ["bottom-right", "bottom-left"],
        offset: 16,
      },
    });
  }, [series, locale, isCurrent]);

  if (!series || !definition) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.plan_trajectory_title()}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {!isCurrent && (
            <div>
              <dt className="type-label text-muted-foreground">{m.plan_spent_so_far()}</dt>
              <dd>
                <Amount value={series.spentSoFar} currency={currency} size="title" />
              </dd>
            </div>
          )}
          {end && (
            <div>
              <dt className="type-label text-muted-foreground">{m.period_end_title()}</dt>
              <dd>
                <Amount
                  value={end.free}
                  currency={currency}
                  tone={end.free.units < 0 && !hidden ? "negative" : "plain"}
                  hidden={hidden}
                  size="title"
                />
              </dd>
            </div>
          )}
        </dl>

        <ChartFrame>
          <Chart
            definition={definition}
            height={200}
            ariaLabel={m.plan_trajectory_title()}
            renderTooltipBody={({ points }) => {
              const point = points[0];
              if (!point) return null;
              return (
                <ChartTooltip>
                  <ChartTooltipTitle>
                    {formatShortDate(point.datum.date, locale)}
                    {point.datum.planned ? ` · ${m.plan_trajectory_planned()}` : ""}
                  </ChartTooltipTitle>
                  <ChartTooltipRow>
                    <ChartSwatch color={money.ink} />
                    <ChartTooltipLabel>{expenseLabel}</ChartTooltipLabel>
                    <Amount value={point.datum.spentMoney} currency={currency} size="label" />
                  </ChartTooltipRow>
                  <ChartTooltipRow>
                    <ChartSwatch color={money.income} />
                    <ChartTooltipLabel>{m.overview_income()}</ChartTooltipLabel>
                    <Amount
                      value={point.datum.incomeMoney}
                      currency={currency}
                      tone="income"
                      size="label"
                    />
                  </ChartTooltipRow>
                </ChartTooltip>
              );
            }}
          />
        </ChartFrame>

        <ChartLegend>
          <span className="inline-flex items-center gap-1.5 px-2 type-label text-muted-foreground">
            <ChartSwatch color={money.income} />
            {m.overview_income()}
          </span>
          <span className="inline-flex items-center gap-1.5 px-2 type-label text-muted-foreground">
            <ChartSwatch color={money.ink} />
            {expenseLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 px-2 type-label text-muted-foreground">
            <ChartSwatch color={money.transfer} shape="dashed" />
            {m.plan_trajectory_planned()}
          </span>
        </ChartLegend>
      </CardContent>
    </Card>
  );
}
