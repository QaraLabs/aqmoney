import { areaY, crosshair, defineChart, dot, lineY, ruleX } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";
import { IoChevronBack, IoChevronForward } from "react-icons/io5";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import {
  AREA_OPACITY,
  chartTheme,
  crosshairRule,
  dayLabels,
  fadingFill,
  focusRing,
  grid,
  insideLabels,
  LINE_WIDTH,
  money,
  openPlotMargin,
  plotMargin,
  tickLabels,
} from "#/components/charts/chart-theme.ts";
import {
  ChartTooltip,
  ChartTooltipLabel,
  ChartTooltipRow,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { PiggyBankIcon } from "#/components/icons.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { FigureTab, FigureTabs } from "#/components/figure-tabs.tsx";
import { MonthStrip } from "#/components/charts/month-strip.tsx";
import { StatRow, StatRowLabel, StatRows, StatRowValue } from "#/components/stat.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { usePhone } from "#/hooks/use-phone.ts";
import { useCurrentMonth } from "@aqmoney/core/hooks/use-today.ts";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { currencyFormat, hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { formatComparedMonth, formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { formatChange, formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { formatMoney, ratio, roundUnits, subtractMoney } from "@aqmoney/core/lib/money.ts";
import { shiftMonth } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { overspent } from "@aqmoney/core/budget/overspent.ts";
import { useAgainst, useMonths } from "@aqmoney/core/budget/use-months.ts";
import { useTrajectory } from "@aqmoney/core/budget/use-trajectory.ts";
import type { TrajectoryProps } from "@aqmoney/core/budget/use-trajectory.ts";

const PLAN_DASH = "3 4";
const SIDE_FILL = "budget-side";

// The top of Budget (DESIGN.md, Budget): what can still be spent this month and the figures it comes
// from, which are the legend of the chart beside them. The chart is a burn-up: solid actual income
// and spending up to today, continuing as dotted lines through the rest of the month from planned
// operations and remaining category budgets.
//
// A phone has it as the iPhone app does: the chart from edge to edge, the months to choose from under it, and its two
// sides (`PhoneMonth`), what is safe to spend, then what it kept (`KeptRow`) and the side that is on by category.
export function MonthSummary(
  props: TrajectoryProps & {
    /** The side the page is on, where it shows one at a time. */
    kind: BreakdownKind;
    onKindChange: (kind: BreakdownKind) => void;
    onMonthChange: (month: Month) => void;
    /** Whether a figure may switch the sides: both are on the page. */
    switchable: boolean;
  },
) {
  const { ledger, kind } = props;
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
    const { actualPoints, projectedLine, timeline, daysInMonth, todayDay, last } = series;
    const lastActual = actualPoints.at(-1);
    // the side that is off steps back
    const income = { stroke: money.income, dim: phone && kind !== "income" ? 0.35 : 1 };
    const spent = { stroke: money.ink, dim: phone && kind !== "expense" ? 0.35 : 1 };
    const side = phone ? kind : "expense";
    const ticks = [1, Math.round(daysInMonth / 2), daysInMonth];
    const dayOf = (day: number) => timeline.find((p) => p.day === day)?.date ?? last;
    const sideColor = side === "income" ? money.income : money.ink;
    return defineChart({
      gradients: [fadingFill(SIDE_FILL, sideColor)],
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
          areaY(actualPoints, {
            x: "day",
            y: side === "income" ? "income" : "spent",
            ...(phone
              ? { fill: `url(#${SIDE_FILL})`, fillOpacity: 1 }
              : { fill: sideColor, fillOpacity: AREA_OPACITY }),
          }),
        ),
        decorative(
          lineY(actualPoints, {
            x: "day",
            y: "income",
            stroke: income.stroke,
            strokeOpacity: income.dim,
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
                  strokeOpacity: 0.7 * income.dim,
                }),
              ),
              decorative(
                lineY(projectedLine, {
                  x: "day",
                  y: "spent",
                  stroke: spent.stroke,
                  strokeWidth: LINE_WIDTH,
                  strokeDasharray: PLAN_DASH,
                  strokeOpacity: 0.7 * spent.dim,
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
            stroke: spent.stroke,
            strokeOpacity: spent.dim,
            strokeWidth: LINE_WIDTH,
          }),
        ),
        // on a phone, as in the iPhone app, red where it runs above income
        ...(phone && kind === "expense"
          ? overspent(actualPoints).map((run) =>
              decorative(
                lineY(run, { x: "x", y: "y", stroke: money.negative, strokeWidth: LINE_WIDTH }),
              ),
            )
          : []),
        ...(lastActual && isCurrent
          ? [
              decorative(
                dot([lastActual], {
                  x: "day",
                  y: "spent",
                  r: 3.5,
                  fill: money.ink,
                  fillOpacity: spent.dim,
                }),
              ),
              decorative(
                dot([lastActual], {
                  x: "day",
                  y: "income",
                  r: 3.5,
                  fill: money.income,
                  fillOpacity: income.dim,
                }),
              ),
            ]
          : []),
      ],
      scales: {
        x: phone
          ? {
              scale: scaleLinear().domain([1, daysInMonth]),
              side: "top",
              axis: {
                line: false,
                ticks: {
                  size: 0,
                  // the month's first day, and today's unless it would stand on it
                  values: todayDay === undefined ? [1] : todayDay > 6 ? [1, todayDay] : [todayDay],
                  format: (day: number) => formatShortDate(dayOf(day), locale),
                },
                tickLabels: {
                  ...dayLabels,
                  anchor: ({ value }: { value: number }) =>
                    value === 1 ? "start" : value > daysInMonth - 4 ? "end" : "middle",
                },
              },
            }
          : {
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
                      : String(
                          Number(timeline.find((p) => p.day === value)?.date.slice(8) ?? value),
                        ),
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
            ticks: {
              size: 0,
              count: 4,
              // the foot of a phone's chart is 0, and says so by itself
              format: (v: number) => (phone && v === 0 ? "" : formatCompact(v, locale)),
            },
            tickLabels: phone ? insideLabels : tickLabels,
          },
        },
      },
      margin: phone ? openPlotMargin : plotMargin,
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
  }, [series, locale, isCurrent, phone, kind]);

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
      ? [{ label: m.plan_still_in_plans(), value: planned, color: money.ink, dashed: true }]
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

  if (phone) {
    return <PhoneMonth {...props} series={series} chart={chart} />;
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

/** Months ahead with something planned stay in reach, and no further. */
const STRIP_AHEAD = 3;

function PhoneMonth({
  ledger,
  base,
  month,
  kind,
  onKindChange,
  onMonthChange,
  switchable,
  series,
  chart,
}: React.ComponentProps<typeof MonthSummary> & {
  series: NonNullable<ReturnType<typeof useTrajectory>["series"]>;
  chart: React.ReactNode;
}) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const now = useCurrentMonth(ledger.user.monthStartDay);
  const side = { ledger, base };
  const months = useMonths(side, kind);
  const against = {
    expense: useAgainst(side, month, "expense"),
    income: useAgainst(side, month, "income"),
  };
  const currency = ledger.currencyOf(ledger.currency);
  const { figures } = series;
  const ahead = month > now;
  const received = series.actualPoints.at(-1)?.incomeMoney ?? { ...figures.spent, units: 0 };
  const [after] = [shiftMonth(month, 5), shiftMonth(now, STRIP_AHEAD)].sort();
  const last = after && after > month ? after : month;
  const strip = months?.filter((each) => each.month > shiftMonth(last, -11) && each.month <= last);
  const step = (by: -1 | 1) => (
    <Button
      variant="quiet"
      size="icon-xs"
      aria-label={by < 0 ? m.ui_previous_month() : m.ui_next_month()}
      disabled={by < 0 && month <= (months?.[0]?.month ?? month)}
      onClick={() => onMonthChange(shiftMonth(month, by))}
    >
      {by < 0 ? <IoChevronBack className="size-4" /> : <IoChevronForward className="size-4" />}
    </Button>
  );
  // of a month yet to come, what is planned
  const amounts = {
    income: ahead ? figures.income : received,
    expense: ahead ? figures.planned : figures.spent,
  };
  const detail = (of: BreakdownKind) => {
    const than = against[of];
    return ahead
      ? m.overview_planned()
      : than &&
          m.overview_vs({
            change: formatChange(than.change, locale),
            month: formatComparedMonth(than.month, locale),
          });
  };
  return (
    <div className="flex flex-col gap-3">
      {chart}
      <div className="flex min-h-20 items-center gap-1">
        {step(-1)}
        <div className="min-w-0 flex-1">
          {strip && (
            <MonthStrip
              strip={strip}
              unit="month"
              selected={month}
              tone={kind === "income" ? "income" : "plain"}
              currency={currency}
              height={80}
              onPick={onMonthChange}
            />
          )}
        </div>
        {step(1)}
      </div>
      {switchable && (
        <FigureTabs
          aria-label={m.analytics_kind()}
          values={["income", "expense"] as const}
          value={kind}
          onValueChange={onKindChange}
          longest={Math.max(
            ...Object.values(amounts).map(
              (amount) =>
                formatMoney({ ...amount, units: roundUnits(amount.units, 0) }, currency, locale, {
                  format,
                }).length + 1,
            ),
          )}
        >
          <FigureTab
            value="income"
            label={m.overview_income()}
            amount={amounts.income}
            currency={currency}
            tone="income"
            detail={detail("income")}
          />
          <FigureTab
            value="expense"
            label={m.overview_expenses()}
            amount={amounts.expense}
            currency={currency}
            detail={detail("expense")}
          />
        </FigureTabs>
      )}
      {/* another month has nothing left to spend, or nothing yet */}
      {month === now && (
        <StatRow className="py-1">
          <span className="text-muted-foreground">{m.plan_safe()}</span>
          <Amount
            value={figures.safe}
            currency={currency}
            tone={figures.safe.units < 0 ? "negative" : "muted"}
            whole
          />
        </StatRow>
      )}
    </div>
  );
}

/** What the month has kept, with the part of its income that is: first in a phone's list, in the style of its categories. */
export function KeptRow(props: TrajectoryProps) {
  const locale = useSelector(localeAtom);
  const { series } = useTrajectory(props);
  if (!series) {
    return null;
  }
  const { spent } = series.figures;
  const received = series.actualPoints.at(-1)?.incomeMoney ?? { ...spent, units: 0 };
  const kept = subtractMoney(received, spent);
  const share = ratio(kept, received);
  return (
    <div className="flex items-center gap-3.5 py-2.75">
      <PiggyBankIcon aria-hidden className="size-5.5 shrink-0" />
      <span className="flex min-w-0 flex-1 gap-1.5">
        <span className="truncate">{m.analytics_kept()}</span>
        {share !== null && share > 0 && (
          <span className="text-faint">{formatPercent(share, locale)}</span>
        )}
      </span>
      <Amount
        value={kept}
        currency={props.ledger.currencyOf(props.ledger.currency)}
        tone={kept.units < 0 ? "negative" : "plain"}
        whole
      />
    </div>
  );
}
