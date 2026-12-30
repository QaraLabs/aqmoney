import { areaY, crosshair, defineChart, dot, lineY, whenFocused } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scaleUtc } from "@tanstack/charts/scales/time";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useMemo } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import {
  AREA_OPACITY,
  chartTheme,
  crosshairRule,
  focusRing,
  grid,
  LINE_WIDTH,
  money,
  tickLabels,
} from "#/components/charts/chart-theme.ts";
import {
  ChartTooltip,
  ChartTooltipLabel,
  ChartTooltipRow,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { formatDate } from "@aqmoney/core/lib/format-date.ts";
import { formatAxisDate, formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { fromUnits, subtractMoney } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo } from "@aqmoney/core/lib/money.ts";
import { dayNumber } from "@aqmoney/core/lib/rates.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { FxCurrency, FxPoint } from "../-lib/exchange.ts";

// One currency's exchange-rate effect over the period (DESIGN.md, Net worth 3): what its money cost
// in the display currency as a dashed line, what it is worth as a solid one, and the gap between
// them filled red where it lost and green where it gained. The cost rises on the days money came
// in, at that day's rate, so a top-up made at a high rate opens a gap as the rate falls back.
// Hover reads out the day: worth, cost and the gap.

interface Row {
  readonly key: string;
  readonly date: Date;
  readonly paid: number;
  readonly worth: number;
  /** The gap's upper edge on its losing side and its gaining side; flat where the gap is the other way. */
  readonly lossTop: number;
  readonly gainTop: number;
  readonly point: FxPoint;
}

const chartDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

export function FxChart({
  line,
  heldCode,
  currency,
  hidden,
  className,
}: {
  line: FxCurrency;
  /** The held currency's code, for the chart's name. */
  heldCode: string;
  currency: CurrencyInfo;
  /** Savings are hidden: axis labels and every figure become dots. */
  hidden: boolean;
  className?: string;
}) {
  const locale = useSelector(localeAtom);
  const rows = useMemo(
    (): Array<Row> =>
      line.points.map((point) => {
        const paid = fromUnits(point.paid.units);
        const worth = fromUnits(point.worth.units);
        return {
          key: point.date,
          date: chartDate(point.date),
          paid,
          worth,
          lossTop: worth < paid ? paid : worth,
          gainTop: worth > paid ? worth : paid,
          point,
        };
      }),
    [line],
  );

  const definition = useMemo(() => {
    const first = line.points[0]?.date;
    const last = line.points.at(-1)?.date;
    const span = first && last ? dayNumber(last) - dayNumber(first) : 0;
    return defineChart({
      marks: [
        crosshair({ x: crosshairRule, y: false }),
        // the gap: red down to worth where it is below cost, green up to worth where it is above
        decorative(
          areaY(rows, {
            x: "date",
            y1: "worth",
            y2: "lossTop",
            fill: money.negative,
            fillOpacity: AREA_OPACITY * 1.5,
          }),
        ),
        decorative(
          areaY(rows, {
            x: "date",
            y1: "paid",
            y2: "gainTop",
            fill: money.income,
            fillOpacity: AREA_OPACITY * 1.5,
          }),
        ),
        decorative(
          lineY(rows, {
            x: "date",
            y: "paid",
            stroke: money.muted,
            strokeWidth: 1.5,
            strokeDasharray: "4 4",
          }),
        ),
        whenFocused(
          dot(rows, {
            x: "date",
            y: "paid",
            r: 3.5,
            fill: "var(--card)",
            stroke: money.muted,
            strokeWidth: 2,
          }),
          { match: "x" },
        ),
        lineY(rows, {
          id: "worth",
          x: "date",
          y: "worth",
          key: "key",
          stroke: money.ink,
          strokeWidth: LINE_WIDTH,
        }),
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
          // from the lowest figure, not zero: the gap is what matters and is small against the total
          scale: scaleLinear()
            .domain([
              Math.min(...rows.flatMap((r) => [r.paid, r.worth])),
              Math.max(...rows.flatMap((r) => [r.paid, r.worth])),
            ])
            .nice(),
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
      margin: { top: 8, right: 8, bottom: 24, left: 48 },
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
  }, [rows, line, hidden, locale]);

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex flex-wrap gap-x-4 gap-y-1 type-label text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <ChartSwatch color={money.ink} />
          {m.savings_fx_worth()}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <ChartSwatch color={money.muted} shape="dashed" />
          {m.savings_fx_paid()}
        </span>
      </div>
      <ChartFrame>
        <Chart
          definition={definition}
          height={160}
          initialWidth={360}
          ariaLabel={m.savings_fx_chart_label({ currency: heldCode })}
          renderTooltipBody={({ points }) => {
            const datum = points[0]?.datum;
            if (!datum || !("point" in datum)) {
              return null;
            }
            return <FxTooltip point={datum.point} currency={currency} hidden={hidden} />;
          }}
        />
      </ChartFrame>
    </div>
  );
}

function FxTooltip({
  point,
  currency,
  hidden,
}: {
  point: FxPoint;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const gap = subtractMoney(point.worth, point.paid);
  return (
    <ChartTooltip>
      <ChartTooltipTitle>{formatDate(point.date, locale)}</ChartTooltipTitle>
      <ChartTooltipRow>
        <ChartSwatch color={money.ink} />
        <ChartTooltipLabel>{m.savings_fx_worth()}</ChartTooltipLabel>
        <Amount value={point.worth} currency={currency} size="label" hidden={hidden} />
      </ChartTooltipRow>
      <ChartTooltipRow>
        <ChartSwatch color={money.muted} shape="dashed" />
        <ChartTooltipLabel>{m.savings_fx_paid()}</ChartTooltipLabel>
        <Amount value={point.paid} currency={currency} size="label" hidden={hidden} />
      </ChartTooltipRow>
      <ChartTooltipRow total>
        <ChartSwatch color={gap.units < 0 ? money.negative : money.income} shape="block" />
        <ChartTooltipLabel>{m.savings_fx_gap()}</ChartTooltipLabel>
        <Amount
          value={gap}
          currency={currency}
          size="label"
          tone={gap.units < 0 ? "plain" : "income"}
          signed
          hidden={hidden}
        />
      </ChartTooltipRow>
    </ChartTooltip>
  );
}
