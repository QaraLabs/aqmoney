import { crosshair, defineChart, dot, lineY } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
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
import { ChartTooltip, ChartTooltipTitle } from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { fromUnits } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo } from "@aqmoney/core/lib/money.ts";
import type { BalanceDay } from "@aqmoney/core/lib/period-end.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The projected balance as a line (DESIGN.md, Overview): the balance at each day's end, solid up to
// today and dotted through the plans to the month's last day, where it is the figure. The lowest
// day ahead, when the plans take the balance below today's, gets a dot: it says whether the money
// lasts to the month's end, which the figure alone cannot.

const PLAN_DASH = "3 4";

export function BalancePathChart({
  days,
  today,
  lowest,
  currency,
}: {
  days: ReadonlyArray<BalanceDay>;
  today: string;
  lowest: BalanceDay | null;
  currency: CurrencyInfo;
}) {
  const locale = useSelector(localeAtom);
  const definition = useMemo(() => {
    const points = days.map((d, i) => ({
      ...d,
      key: d.date,
      day: i + 1,
      value: fromUnits(d.balance.units),
    }));
    const actual = points.filter((p) => !p.planned);
    const last = actual.at(-1);
    // the dotted part starts where the solid one ends, so the two meet
    const ahead = points.filter((p) => p.planned || p === last);
    const todayDay = points.find((p) => p.date === today)?.day;
    const low = lowest && points.find((p) => p.date === lowest.date);
    const count = points.length;
    const ticks = [...new Set([1, ...(todayDay === undefined ? [] : [todayDay]), count])];
    return defineChart({
      marks: [
        crosshair({ x: crosshairRule, y: false }),
        // hover lands on every day, past and planned
        lineY(points, { x: "day", y: "value", key: "key", stroke: "transparent", strokeWidth: 1 }),
        decorative(
          lineY(actual, { x: "day", y: "value", stroke: money.ink, strokeWidth: LINE_WIDTH }),
        ),
        ...(ahead.length > 1
          ? [
              decorative(
                lineY(ahead, {
                  x: "day",
                  y: "value",
                  stroke: money.ink,
                  strokeWidth: LINE_WIDTH,
                  strokeDasharray: PLAN_DASH,
                }),
              ),
            ]
          : []),
        ...(last
          ? [decorative(dot([last], { x: "day", y: "value", r: 3.5, fill: money.ink }))]
          : []),
        ...(low
          ? [
              decorative(
                dot([low], {
                  x: "day",
                  y: "value",
                  r: 4,
                  fill: "var(--card)",
                  stroke: low.value < 0 ? money.negative : money.ink,
                  strokeWidth: 2,
                }),
              ),
            ]
          : []),
      ],
      scales: {
        x: {
          scale: scaleLinear().domain([1, count]),
          axis: {
            line: false,
            ticks: {
              size: 0,
              values: ticks,
              format: (value: number) =>
                value === todayDay
                  ? m.overview_today()
                  : String(Number(points[value - 1]?.date.slice(8) ?? value)),
            },
            tickLabels: {
              ...tickLabels,
              thin: todayDay === undefined ? true : { keep: [todayDay] },
            },
          },
        },
        y: {
          scale: scaleLinear,
          nice: true,
          grid,
          axis: {
            line: false,
            ticks: { size: 0, count: 3, format: (v: number) => formatCompact(v, locale) },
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
        offset: 12,
      },
    });
  }, [days, today, lowest, locale]);

  return (
    <ChartFrame>
      <Chart
        definition={definition}
        height={140}
        ariaLabel={m.period_end_path()}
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
              <Amount
                value={point.datum.balance}
                currency={currency}
                tone={point.datum.balance.units < 0 ? "negative" : "plain"}
                size="label"
              />
            </ChartTooltip>
          );
        }}
      />
    </ChartFrame>
  );
}
