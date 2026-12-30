import { crosshair, defineChart, dot, lineY, ruleX } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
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
import { StatRow, StatRowLabel, StatRows, StatRowValue } from "#/components/stat.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { useAnalyticsData } from "@aqmoney/core/hooks/use-analytics-data.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { usePhone } from "#/hooks/use-phone.ts";
import { useCurrentMonth, useToday } from "@aqmoney/core/hooks/use-today.ts";
import {
  currencyFormat,
  hiddenGroups,
  includeCreditPayments,
} from "@aqmoney/core/lib/device-preferences.ts";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { flowOf } from "@aqmoney/core/lib/ledger.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { formatMoney, fromUnits, subtractMoney, sumMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { monthRange } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { periodEnd } from "@aqmoney/core/lib/period-end.ts";
import { safeToSpend } from "@aqmoney/core/lib/safe-to-spend.ts";
import { convertAt, eachDay, shiftDate } from "@aqmoney/core/lib/rates.ts";
import { useBudgets } from "@aqmoney/core/shared/api/zenmoney/budgets.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { plannedByDay, spendingByDay } from "@aqmoney/core/overview/spending.ts";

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

// The top of Budget (DESIGN.md, Budget): what can still be spent this month and the figures it comes
// from, which are the legend of the chart beside them. The chart is a burn-up: solid actual income
// and spending up to today, continuing as dotted lines through the rest of the month from planned
// operations and remaining category budgets.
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

export function MonthSummary(props: TrajectoryProps) {
  const { ledger } = props;
  const phone = usePhone();
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  // the projected balance hides with the cards and accounts it starts from
  const hidden = useSelector(hiddenGroups.atom, (groups) => groups.includes("accounts"));
  const { series, end, isCurrent, isPast, withRepayments } = useTrajectory(props);
  const expenseLabel = withRepayments ? m.overview_expenses_with_credit() : m.overview_expenses();

  const currency = ledger.currencyOf(ledger.currency);
  const definition = useMemo(() => {
    if (!series) {
      return null;
    }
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

  if (!series || !definition) {
    return null;
  }

  const { income, spent, planned, safe, perDay } = series.figures;
  const until = formatShortDate(series.last, locale);
  // a month that is over has nothing left to spend: what it kept
  const headline = isPast ? subtractMoney(income, spent) : safe;
  const lines = [
    { label: m.overview_income(), value: income, color: money.income },
    { label: m.plan_budget_spent(), value: spent, color: money.ink },
    ...(planned.units > 0
      ? [{ label: m.plan_still_in_plans(), value: planned, color: money.transfer, dashed: true }]
      : []),
  ];

  const chart = (
    <ChartFrame>
      <Chart
        definition={definition}
        height={phone ? 176 : 240}
        ariaLabel={m.plan_trajectory_title()}
        renderTooltipBody={({ points }) => {
          const point = points[0];
          if (!point) {
            return null;
          }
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
  );
  const projected = end && (
    <StatRow>
      <StatRowLabel>{m.period_end_title()}</StatRowLabel>
      <StatRowValue>
        <Amount
          value={end.free}
          currency={currency}
          tone={end.free.units < 0 && !hidden ? "negative" : "plain"}
          hidden={hidden}
        />
      </StatRowValue>
    </StatRow>
  );

  // On a phone the month reads down one column: what was spent and what is still planned, the chart,
  // then what they leave, framed as the page's answer.
  if (phone) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-2">
            <div className="flex flex-col">
              <span className="flex items-center gap-2 type-label font-normal text-muted-foreground">
                <ChartSwatch color={money.ink} />
                {m.plan_budget_spent()}
              </span>
              <Amount value={spent} currency={currency} size="headline" />
            </div>
            {planned.units > 0 && (
              <div className="flex flex-col items-end">
                <span className="flex items-center gap-2 type-label font-normal text-muted-foreground">
                  <ChartSwatch color={money.transfer} shape="dashed" />
                  {m.plan_still_in_plans()}
                </span>
                <Amount value={planned} currency={currency} size="headline" tone="transfer" />
              </div>
            )}
          </div>
          {chart}
          <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl border border-outline-strong px-4 py-2.5">
            <div className="flex flex-col">
              <span>
                {isPast
                  ? m.analytics_kept()
                  : safe.units < 0
                    ? m.plan_safe_short({ date: until })
                    : m.plan_safe()}
              </span>
              {isCurrent && perDay && (
                <span className="type-label font-normal text-muted-foreground">
                  {m.plan_safe_per_day({
                    amount: formatMoney(perDay, currency, locale, { format }),
                  })}
                </span>
              )}
            </div>
            <Amount
              value={headline}
              currency={currency}
              size="headline"
              tone={headline.units < 0 ? "negative" : "plain"}
            />
          </div>
          <StatRows>
            <StatRow>
              <StatRowLabel>
                <ChartSwatch color={money.income} />
                {m.overview_income()}
              </StatRowLabel>
              <StatRowValue>
                <Amount value={income} currency={currency} />
              </StatRowValue>
            </StatRow>
            {projected}
          </StatRows>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="@container">
        <div className="grid items-start gap-x-12 gap-y-6 @3xl:grid-cols-[minmax(0,1fr)_20rem]">
          {/* first where it is narrow, beside the chart where there is room */}
          <div className="flex flex-col gap-5 @3xl:order-last">
            <div className="flex flex-col gap-1">
              <p className="text-muted-foreground">
                {isPast
                  ? m.analytics_kept()
                  : safe.units < 0
                    ? m.plan_safe_short({ date: until })
                    : m.plan_safe_until({ date: until })}
              </p>
              <Amount
                value={headline}
                currency={currency}
                size="headline"
                tone={headline.units < 0 ? "negative" : "plain"}
              />
              {isCurrent && perDay && (
                <p className="type-label font-normal text-muted-foreground">
                  {m.plan_safe_per_day({
                    amount: formatMoney(perDay, currency, locale, { format }),
                  })}
                </p>
              )}
            </div>
            <StatRows>
              {lines.map(({ label, value, color, dashed = false }) => (
                <StatRow key={label}>
                  <StatRowLabel>
                    <ChartSwatch color={color} shape={dashed ? "dashed" : "line"} />
                    {label}
                  </StatRowLabel>
                  <StatRowValue>
                    <Amount value={value} currency={currency} />
                  </StatRowValue>
                </StatRow>
              ))}
              {projected}
            </StatRows>
          </div>

          {chart}
        </div>
      </CardContent>
    </Card>
  );
}
