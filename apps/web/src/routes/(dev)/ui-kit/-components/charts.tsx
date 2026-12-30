import { crosshair, defineChart, lineY } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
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
  money as paint,
  plotMargin,
  tickLabels,
} from "#/components/charts/chart-theme.ts";
import {
  ChartTooltip,
  ChartTooltipLabel,
  ChartTooltipNote,
  ChartTooltipSummary,
  ChartTooltipRow,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Sparkline } from "#/components/charts/sparkline.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { money } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";

import { KZT, currencyOf } from "./fixtures.ts";
import { Example, Section } from "./showcase.tsx";

// The shared chart pieces (DESIGN.md, Charts) on made-up figures: the frame, the tooltip, legend
// chips, swatches, the sparkline, and a line chart with the crosshair and the token theme.

const days = Array.from({ length: 30 }, (_, i) => ({
  day: i + 1,
  value: 1_200_000 + Math.round(Math.sin(i / 4) * 90_000 + i * 21_000),
  before: 1_150_000 + i * 18_000,
}));
const spark: Array<Money> = days.map((d) => money(d.value, KZT));

export function Charts() {
  const [shown, setShown] = useState({ value: true, before: true });
  const definition = useMemo(
    () =>
      defineChart({
        marks: [
          crosshair({ x: crosshairRule, y: false }),
          lineY(days, {
            x: "day",
            y: "before",
            stroke: paint.muted,
            strokeWidth: 1.5,
            strokeDasharray: "4 4",
            strokeOpacity: shown.before ? 1 : 0,
          }),
          lineY(days, {
            x: "day",
            y: "value",
            stroke: paint.savings,
            strokeWidth: LINE_WIDTH,
            strokeOpacity: shown.value ? 1 : 0,
          }),
        ],
        scales: {
          x: { scale: scaleLinear, axis: { line: false, ticks: { size: 0 }, tickLabels } },
          y: {
            scale: scaleLinear,
            nice: true,
            grid,
            axis: { line: false, ticks: { size: 0, count: 4 }, tickLabels },
          },
        },
        margin: plotMargin,
        theme: chartTheme,
        focus: "nearest-x",
        maxFocusDistance: Number.POSITIVE_INFINITY,
        focusRing: { ...focusRing, stroke: paint.savings },
        tooltip: {
          use: tooltip,
          portal,
          anchor: { x: "value", y: "plot-top" },
          placement: ["bottom-right", "bottom-left"],
          offset: 16,
        },
      }),
    [shown],
  );
  return (
    <Section
      id="charts"
      title="Charts"
      description="TanStack Charts with the token theme: no axis lines, the grid in outline, 12px faint labels, 2px lines, a crosshair and an exact tooltip, legends as plain names."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <Example title="Line with crosshair" className="lg:col-span-2" stage="page">
          <div className="flex w-full flex-col gap-4">
            <ChartLegend aria-label="Series">
              <ChartLegendItem
                color={paint.savings}
                pressed={shown.value}
                onPressedChange={(on) => setShown((s) => ({ ...s, value: on }))}
              >
                Savings value
              </ChartLegendItem>
              <ChartLegendItem
                color={paint.muted}
                shape="dashed"
                pressed={shown.before}
                onPressedChange={(on) => setShown((s) => ({ ...s, before: on }))}
              >
                Net contributions
              </ChartLegendItem>
            </ChartLegend>
            <ChartFrame>
              <Chart
                definition={definition}
                height={220}
                initialWidth={900}
                ariaLabel="Example savings value by day"
                renderTooltipBody={({ points }) => {
                  const d = points[0]?.datum;
                  return d ? (
                    <ChartTooltip>
                      <ChartTooltipTitle>Day {d.day}</ChartTooltipTitle>
                      <ChartTooltipRow total>
                        <ChartSwatch color={paint.savings} />
                        <ChartTooltipLabel>Savings value</ChartTooltipLabel>
                        <Amount
                          value={money(d.value, KZT)}
                          currency={currencyOf(money(0, KZT))}
                          size="label"
                        />
                      </ChartTooltipRow>
                      <ChartTooltipRow>
                        <ChartSwatch color={paint.muted} shape="dashed" />
                        <ChartTooltipLabel>Net contributions</ChartTooltipLabel>
                        <Amount
                          value={money(d.before, KZT)}
                          currency={currencyOf(money(0, KZT))}
                          size="label"
                        />
                      </ChartTooltipRow>
                    </ChartTooltip>
                  ) : null;
                }}
              />
            </ChartFrame>
          </div>
        </Example>
        <Example
          title="Tooltip"
          caption="The total first, with supporting amounts and their rate date below."
        >
          <ChartTooltip>
            <ChartTooltipTitle>1 April 2026</ChartTooltipTitle>
            <ChartTooltipSummary>
              <ChartTooltipRow>
                <ChartTooltipLabel>Total</ChartTooltipLabel>
                <Amount
                  value={money(6_044_000, KZT)}
                  currency={currencyOf(money(0, KZT))}
                  size="label"
                />
              </ChartTooltipRow>
            </ChartTooltipSummary>
            <ChartTooltipRow>
              <ChartSwatch color="var(--chart-1)" shape="block" />
              <ChartTooltipLabel>Kaspi Deposit</ChartTooltipLabel>
              <Amount
                value={money(3_768_000, KZT)}
                currency={currencyOf(money(0, KZT))}
                size="label"
              />
            </ChartTooltipRow>
            <ChartTooltipRow>
              <ChartSwatch color="var(--chart-2)" shape="block" />
              <ChartTooltipLabel>Halyk USD Savings</ChartTooltipLabel>
              <Amount
                value={money(2_276_000, KZT)}
                currency={currencyOf(money(0, KZT))}
                size="label"
              />
            </ChartTooltipRow>
            <ChartTooltipNote>Rates of 31 March 2026</ChartTooltipNote>
          </ChartTooltip>
        </Example>
        <Example
          title="Swatches, legend chips, sparkline"
          caption="A series turned off keeps its chip, unpressed and struck through; a hidden group's chip shows an eye-slash and cannot be turned on."
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-4">
              <ChartSwatch color={paint.savings} />
              <ChartSwatch color={paint.muted} shape="dashed" />
              <ChartSwatch color={paint.income} shape="block" />
            </div>
            <ChartLegend aria-label="Legend states">
              <ChartLegendItem color={paint.income} shape="block" pressed>
                Shown
              </ChartLegendItem>
              <ChartLegendItem color={paint.income} shape="block" pressed={false}>
                Off
              </ChartLegendItem>
              <ChartLegendItem color={paint.muted} shape="dashed" pressed={false}>
                Off, a line
              </ChartLegendItem>
              <ChartLegendItem color={paint.savings} shape="block" concealed>
                Hidden group
              </ChartLegendItem>
            </ChartLegend>
            <Sparkline values={spark} color={paint.savings} />
          </div>
        </Example>
      </div>
    </Section>
  );
}
