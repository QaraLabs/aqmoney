import { crosshair, defineChart, dot, lineY } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scaleUtc } from "@tanstack/charts/scales/time";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { ChartLegend, ChartLegendItem } from "#/components/charts/chart-legend.tsx";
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
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Stat, StatGroup, StatLabel, StatValue } from "#/components/stat.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { currencyFormat } from "#/lib/device-preferences.ts";
import { formatDate, formatMonthInText } from "#/lib/format-date.ts";
import { dateFormat } from "#/lib/intl.ts";
import { formatCompact } from "#/lib/format-number.ts";
import { localeAtom } from "#/lib/locale.ts";
import { formatMoney, fromUnits, type CurrencyInfo } from "#/lib/money.ts";
import { m } from "#/shared/i18n/messages.js";

import type { Forecast, ForecastPoint } from "../-lib/forecast.ts";
import { FORECAST_AHEADS, type ForecastAhead } from "../-lib/view.ts";

// The forecast (DESIGN.md, Trends): the money in reach and what is left on loans, with the first day
// they can cover the loans through the next regular income marked. Both dashed
// lines project scheduled operations and the average of the rest. Left out
// while the cards and accounts, the savings or the loans are hidden on this device: the lines,
// the figures and the date would give the balances away.

interface Row {
  readonly key: string;
  readonly date: Date;
  readonly reach: number;
  readonly debt: number;
  readonly point: ForecastPoint;
}

/** Chart dates are UTC midnights of the calendar days, so the UTC time scale spaces them by days. */
const chartDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

const aheadLabel: Record<ForecastAhead, () => string> = {
  "6m": m.trends_ahead_6m,
  "1y": m.trends_ahead_1y,
  "2y": m.trends_ahead_2y,
  "5y": m.trends_ahead_5y,
};

export function ForecastCard({
  forecast,
  ahead,
  onAheadChange,
  currency,
}: {
  forecast: Forecast;
  ahead: ForecastAhead;
  onAheadChange: (next: ForecastAhead) => void;
  currency: CurrencyInfo;
}) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const { points, monthlyChange, history, crossing, early } = forecast;
  const first = points[0];
  const last = points.at(-1);
  const hasDebt = crossing.kind !== "no-debt";
  // the lines the legend leaves on; the reach line stays as an unpainted guide, it owns the hover
  const [off, setOff] = useState<ReadonlySet<"reach" | "debt">>(new Set());
  const toggle = (series: "reach" | "debt", on: boolean) =>
    setOff((prev) => {
      const next = new Set(prev);
      if (on) next.delete(series);
      else next.add(series);
      return next;
    });

  const rows = useMemo(
    (): Row[] =>
      points.map((point) => ({
        key: point.date,
        date: chartDate(point.date),
        reach: fromUnits(point.reach.units),
        debt: fromUnits(point.debt.units),
        point,
      })),
    [points],
  );

  const definition = useMemo(() => {
    const axis = dateFormat(locale, {
      timeZone: "UTC",
      month: "short",
      year: "2-digit",
    });
    const crossed =
      crossing.kind === "reaches" ? rows.filter((r) => r.key === crossing.point.date) : [];
    return defineChart({
      marks: [
        crosshair({ x: crosshairRule, y: false }),
        ...(hasDebt && !off.has("debt")
          ? [
              decorative(
                lineY(rows, {
                  x: "date",
                  y: "debt",
                  stroke: money.negative,
                  strokeWidth: LINE_WIDTH,
                  strokeDasharray: "6 4",
                }),
              ),
            ]
          : []),
        // the reach line owns the hover
        lineY(rows, {
          id: "reach",
          x: "date",
          y: "reach",
          key: "key",
          stroke: money.savings,
          strokeWidth: LINE_WIDTH,
          strokeOpacity: off.has("reach") ? 0 : 1,
          strokeDasharray: "6 4",
        }),
        decorative(
          dot(off.has("reach") ? [] : crossed, {
            x: "date",
            y: "reach",
            r: 5,
            fill: "var(--card)",
            stroke: money.savings,
            strokeWidth: 2,
          }),
        ),
      ],
      scales: {
        x: {
          scale: scaleUtc,
          axis: {
            line: false,
            ticks: { size: 0, format: (value: Date) => axis.format(value) },
            tickLabels,
          },
        },
        y: {
          scale: scaleLinear,
          nice: true,
          grid,
          axis: {
            line: false,
            ticks: { size: 0, count: 4, format: (value: number) => formatCompact(value, locale) },
            tickLabels,
          },
        },
      },
      margin: plotMargin,
      theme: chartTheme,
      focus: "nearest-x",
      maxFocusDistance: Number.POSITIVE_INFINITY,
      focusRing: { ...focusRing, stroke: money.savings },
      tooltip: {
        use: tooltip,
        portal,
        anchor: { x: "value", y: "plot-top" },
        placement: ["bottom-right", "bottom-left"],
        offset: 16,
      },
    });
  }, [rows, crossing, hasDebt, off, locale]);

  if (!first || !last) return null;
  const start = history[0];
  const end = history.at(-1);
  const span =
    start &&
    end &&
    (start === end
      ? formatMonthInText(start, locale)
      : `${formatMonthInText(start, locale)} – ${formatMonthInText(end, locale)}`);
  const verdict =
    crossing.kind === "no-debt"
      ? m.trends_forecast_no_debt()
      : crossing.kind === "not-yet"
        ? m.trends_forecast_not_yet({ date: formatDate(last.date, locale) })
        : crossing.kind === "covered"
          ? m.trends_forecast_covered()
          : m.trends_forecast_reaches({ date: formatDate(crossing.point.date, locale) });

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>{m.trends_forecast_title()}</CardTitle>
        <SegmentedControl
          aria-label={m.trends_forecast_ahead()}
          values={FORECAST_AHEADS}
          value={ahead}
          onValueChange={onAheadChange}
        >
          {FORECAST_AHEADS.map((a) => (
            <ToggleGroupItem key={a} value={a}>
              {aheadLabel[a]()}
            </ToggleGroupItem>
          ))}
        </SegmentedControl>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="type-body text-muted-foreground">
          {m.trends_forecast_at({ date: formatDate(last.date, locale) })}
        </div>
        <StatGroup layout="rows" className="sm:grid-cols-3">
          <Stat>
            <StatLabel>{m.trends_forecast_reach()}</StatLabel>
            <StatValue>
              <Amount value={last.reach} currency={currency} size="title" />
            </StatValue>
          </Stat>
          {hasDebt && (
            <Stat>
              <StatLabel>{m.trends_forecast_debt()}</StatLabel>
              <StatValue>
                <Amount value={last.debt} currency={currency} size="title" />
              </StatValue>
            </Stat>
          )}
          <Stat>
            <StatLabel>{m.trends_forecast_change()}</StatLabel>
            <StatValue>
              <Amount
                value={monthlyChange}
                currency={currency}
                tone={monthlyChange.units < 0 ? "negative" : "income"}
                signed
                size="title"
              />
            </StatValue>
          </Stat>
        </StatGroup>
        <div className="flex flex-col gap-1">
          <p className="type-body tabular-nums">
            {verdict}
            {(crossing.kind === "covered" || crossing.kind === "reaches") &&
              ` ${m.trends_forecast_minimum({
                date: formatDate(crossing.through, locale),
                amount: formatMoney(crossing.minimum, currency, locale, { format }),
              })}`}
          </p>
          <p className="type-label font-normal text-muted-foreground">
            {span ? m.trends_forecast_method({ span }) : m.trends_forecast_plans_only()}
            {early && hasDebt && ` ${m.trends_forecast_payoff()}`}
          </p>
        </div>
        <ChartLegend aria-label={m.chart_legend()}>
          <ChartLegendItem
            color={money.savings}
            shape="dashed"
            pressed={!off.has("reach")}
            onPressedChange={(on) => toggle("reach", on)}
          >
            {m.trends_forecast_reach()}
          </ChartLegendItem>
          {hasDebt && (
            <ChartLegendItem
              color={money.negative}
              shape="dashed"
              pressed={!off.has("debt")}
              onPressedChange={(on) => toggle("debt", on)}
            >
              {m.trends_forecast_debt()}
            </ChartLegendItem>
          )}
        </ChartLegend>
        <ChartFrame>
          <Chart
            definition={definition}
            height={260}
            initialWidth={900}
            ariaLabel={m.trends_forecast_label({ date: formatDate(last.date, locale) })}
            renderTooltipBody={({ points: hovered }) => {
              const point = hovered[0]?.datum.point;
              if (!point) return null;
              return (
                <ChartTooltip>
                  <ChartTooltipTitle>{formatDate(point.date, locale)}</ChartTooltipTitle>
                  <ChartTooltipRow>
                    <ChartSwatch color={money.savings} shape="dashed" />
                    <ChartTooltipLabel>{m.trends_forecast_reach()}</ChartTooltipLabel>
                    <Amount value={point.reach} currency={currency} size="label" />
                  </ChartTooltipRow>
                  {hasDebt && (
                    <ChartTooltipRow>
                      <ChartSwatch color={money.negative} shape="dashed" />
                      <ChartTooltipLabel>{m.trends_forecast_debt()}</ChartTooltipLabel>
                      <Amount value={point.debt} currency={currency} size="label" />
                    </ChartTooltipRow>
                  )}
                </ChartTooltip>
              );
            }}
          />
        </ChartFrame>
      </CardContent>
    </Card>
  );
}
