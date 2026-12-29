import { barY, crosshair, defineChart, lineY } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { ChartLegend, ChartLegendItem } from "#/components/charts/chart-legend.tsx";
import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import {
  chartTheme,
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
import { formatMonth } from "#/lib/format-date.ts";
import { formatAxisDate, formatCompact } from "#/lib/format-number.ts";
import { formatPercent } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import { fromUnits, ratio } from "#/lib/money.ts";
import type { CurrencyInfo } from "#/lib/money.ts";
import { m } from "#/shared/i18n/messages.js";

import type { CashflowMonth } from "../-lib/trends.ts";

// Income against expenses (DESIGN.md, Net worth): diverging monthly bars, income up in green and
// expenses down in ink, with a line for what was kept. Transfers and savings moves are neither.

type Series = "income" | "expenses" | "kept";

interface Row {
  readonly month: string;
  readonly income: number;
  readonly expenses: number;
  readonly kept: number;
  readonly flow: CashflowMonth;
}

export function CashflowChart({
  flows,
  currency,
}: {
  flows: ReadonlyArray<CashflowMonth>;
  currency: CurrencyInfo;
}) {
  const locale = useSelector(localeAtom);
  const [off, setOff] = useState<ReadonlySet<Series>>(new Set());
  const definition = useMemo(() => {
    const rows: Array<Row> = flows.map((f) => ({
      month: f.month,
      income: off.has("income") ? 0 : fromUnits(f.income.units),
      expenses: off.has("expenses") ? 0 : -fromUnits(f.expenses.units),
      kept: fromUnits(f.kept.units),
      flow: f,
    }));
    const many = flows.length > 18;
    return defineChart({
      marks: [
        crosshair({
          x: { band: { fill: "var(--on-surface)", fillOpacity: 0.05, radius: 6, inset: -3 } },
          y: false,
        }),
        decorative(
          barY(rows, {
            x: "month",
            y: "income",
            fill: money.income,
            fillOpacity: 0.7,
            radius: { end: 3 },
          }),
        ),
        decorative(
          barY(rows, {
            x: "month",
            y: "expenses",
            fill: "var(--chart-3)",
            radius: { end: 3 },
          }),
        ),
        lineY(rows, {
          x: "month",
          y: "kept",
          key: "month",
          stroke: money.ink,
          strokeWidth: LINE_WIDTH,
          strokeOpacity: off.has("kept") ? 0 : 1,
          points: !off.has("kept") && !many,
        }),
      ],
      scales: {
        x: {
          // every month of the range, whichever series are drawn
          scale: scaleBand<string>()
            .domain(flows.map((f) => f.month))
            .padding(many ? 0.15 : 0.3),
          axis: {
            line: false,
            ticks: {
              size: 0,
              format: (month: string) =>
                formatAxisDate(new Date(`${month}-01T00:00:00Z`), locale, "month"),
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
            ticks: { size: 0, count: 5, format: (v: number) => formatCompact(v, locale) },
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
  }, [flows, off, locale]);

  const toggle = (series: Series, on: boolean) =>
    setOff((prev) => {
      const next = new Set(prev);
      if (on) {
        next.delete(series);
      } else {
        next.add(series);
      }
      return next;
    });

  return (
    <div className="flex flex-col gap-4">
      <ChartLegend aria-label={m.chart_legend()}>
        <ChartLegendItem
          color={money.income}
          shape="block"
          pressed={!off.has("income")}
          onPressedChange={(on) => toggle("income", on)}
        >
          {m.overview_income()}
        </ChartLegendItem>
        <ChartLegendItem
          color="var(--chart-3)"
          shape="block"
          pressed={!off.has("expenses")}
          onPressedChange={(on) => toggle("expenses", on)}
        >
          {m.overview_expenses()}
        </ChartLegendItem>
        <ChartLegendItem
          color={money.ink}
          pressed={!off.has("kept")}
          onPressedChange={(on) => toggle("kept", on)}
        >
          {m.analytics_kept()}
        </ChartLegendItem>
      </ChartLegend>
      <ChartFrame>
        <Chart
          definition={definition}
          height={260}
          initialWidth={900}
          ariaLabel={m.analytics_cashflow_label()}
          renderTooltipBody={({ points }) => {
            const f = points[0]?.datum.flow;
            if (!f) {
              return null;
            }
            const rate = ratio(f.kept, f.income);
            return (
              <ChartTooltip>
                <ChartTooltipTitle>{formatMonth(f.month, locale)}</ChartTooltipTitle>
                <ChartTooltipRow>
                  <ChartSwatch color={money.income} shape="block" />
                  <ChartTooltipLabel>{m.overview_income()}</ChartTooltipLabel>
                  <Amount value={f.income} currency={currency} tone="income" size="label" />
                </ChartTooltipRow>
                <ChartTooltipRow>
                  <ChartSwatch color="var(--chart-3)" shape="block" />
                  <ChartTooltipLabel>{m.overview_expenses()}</ChartTooltipLabel>
                  <Amount value={f.expenses} currency={currency} size="label" />
                </ChartTooltipRow>
                <ChartTooltipRow total>
                  <ChartSwatch color={money.ink} />
                  <ChartTooltipLabel>{m.analytics_kept()}</ChartTooltipLabel>
                  <Amount
                    value={f.kept}
                    currency={currency}
                    tone={f.kept.units < 0 ? "negative" : "income"}
                    size="label"
                  />
                </ChartTooltipRow>
                {rate !== null && (
                  <ChartTooltipRow>
                    <ChartTooltipLabel>{m.analytics_kept_rate()}</ChartTooltipLabel>
                    <span>{formatPercent(rate, locale)}</span>
                  </ChartTooltipRow>
                )}
              </ChartTooltip>
            );
          }}
        />
      </ChartFrame>
    </div>
  );
}
