import { crosshair, defineChart, dot, lineY } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scaleUtc } from "@tanstack/charts/scales/time";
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
  ChartTooltipNote,
  ChartTooltipRow,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { formatDate } from "@aqmoney/core/lib/format-date.ts";
import { formatAxisDate, formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { fromUnits } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo } from "@aqmoney/core/lib/money.ts";
import { dayNumber } from "@aqmoney/core/lib/rates.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { SavingsSeries } from "../-lib/savings.ts";

/** Chart dates are UTC midnights of the calendar days, so the UTC time scale spaces them by days. */
const chartDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

/**
 * One savings account's value over the period, in its sheet. A point valued at today's rate, for want of a
 * historical one, carries a small mark.
 */
export function AccountChart({
  series,
  account,
  currency,
  hidden,
}: {
  /** The account's own series. */
  series: SavingsSeries;
  /** Its name. */
  account: string;
  currency: CurrencyInfo;
  /** Savings are hidden: axis labels and every figure become dots. */
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const definition = useMemo(() => {
    const rows = series.points.map((point) => ({
      key: point.date,
      date: chartDate(point.date),
      total: fromUnits(point.total.units),
      point,
    }));
    const first = series.points[0]?.date;
    const last = series.points.at(-1)?.date;
    const span = first && last ? dayNumber(last) - dayNumber(first) : 0;
    const current = rows.filter((r) => r.point.rates.currentRate);

    return defineChart({
      marks: [
        crosshair({ x: crosshairRule, y: false }),
        lineY(rows, {
          id: "value",
          x: "date",
          y: "total",
          key: "key",
          stroke: money.savings,
          strokeWidth: LINE_WIDTH,
        }),
        ...(current.length > 0
          ? [
              decorative(
                dot(current, {
                  x: "date",
                  y: "total",
                  r: 2.5,
                  fill: "var(--card)",
                  stroke: money.muted,
                  strokeWidth: 1.5,
                }),
              ),
            ]
          : []),
      ],
      scales: {
        x: {
          scale: scaleUtc,
          axis: {
            line: false,
            ticks: {
              size: 0,
              format: (value: Date) => formatAxisDate(value, locale, span > 75 ? "month" : "day"),
            },
            tickLabels,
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
              format: (value: number) => (hidden ? "•••" : formatCompact(value, locale)),
            },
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
  }, [series, hidden, locale]);

  return (
    <ChartFrame>
      <Chart
        definition={definition}
        height={180}
        initialWidth={372}
        ariaLabel={m.savings_account_label({ account, currency: currency.shortTitle })}
        renderTooltipBody={({ points }) => {
          const point = points[0]?.datum.point;
          return (
            point && (
              <ChartTooltip>
                <ChartTooltipTitle>{formatDate(point.date, locale)}</ChartTooltipTitle>
                <ChartTooltipRow>
                  <ChartSwatch color={money.savings} />
                  <ChartTooltipLabel>{m.savings_account_value()}</ChartTooltipLabel>
                  <Amount value={point.total} currency={currency} size="label" hidden={hidden} />
                </ChartTooltipRow>
                {point.rates.rateDate !== null && (
                  <ChartTooltipNote>
                    {point.rates.currentRate
                      ? m.savings_rates_current({ date: formatDate(point.rates.rateDate, locale) })
                      : m.savings_rates_of({ date: formatDate(point.rates.rateDate, locale) })}
                  </ChartTooltipNote>
                )}
              </ChartTooltip>
            )
          );
        }}
      />
    </ChartFrame>
  );
}
