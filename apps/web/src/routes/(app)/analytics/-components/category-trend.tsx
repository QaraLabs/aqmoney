import { barY, crosshair, defineChart, ruleY } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { BREAKDOWN_HEIGHT, breakdownItems, REST_KEY } from "@aqmoney/core/lib/breakdown-items.ts";
import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import { chartTheme, grid, plotMargin, tickLabels } from "#/components/charts/chart-theme.ts";
import {
  ChartTooltip,
  ChartTooltipLabel,
  ChartTooltipRow,
  ChartTooltipSummary,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { MonthBreakdown } from "@aqmoney/core/lib/breakdown.ts";
import { formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { fromUnits, sumMoney } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { monthSchema } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { unitName, unitTick } from "@aqmoney/core/lib/period-label.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// Trend (DESIGN.md, Charts): the same breakdown period by period, bars stacked by the lines of the
// chosen one (the rest folded into one), with a dashed line at their average. The
// chosen one is in full colour, the others quieter. Hover lists every line of that period and
// its total.

interface Segment {
  readonly key: string;
  readonly month: Month;
  readonly group: string;
  readonly label: string;
  readonly color: string;
  readonly value: number;
  readonly money: Money;
  readonly breakdown: MonthBreakdown;
}

export function CategoryTrend({
  months,
  since,
  selected,
  focusedGroup,
  ledger,
}: {
  months: ReadonlyArray<MonthBreakdown>;
  /** The ledger's first period; earlier ones are left out of the average. */
  since: Month | undefined;
  selected: Month;
  /** Optional group key highlighted from What changed. */
  focusedGroup: string | null;
  ledger: Ledger;
}) {
  const locale = useSelector(localeAtom);
  const unit = months[0]?.unit ?? "month";
  const current = months.find((b) => b.month === selected) ?? months.at(-1);
  const definition = useMemo(() => {
    const chosen = current ? breakdownItems(current, ledger) : [];
    // every group outside the chosen month's lines folds into Other, in every month, so each bar
    // keeps its full total
    const other = { group: REST_KEY, label: m.analytics_other(), color: "var(--chart-4)" };
    const lines = chosen.some((l) => l.group === REST_KEY) ? chosen : [...chosen, other];
    const known = new Map(lines.map((l) => [l.group, l]));
    const segments: Array<Segment> = months.flatMap((b) => {
      const sums = new Map<string, Array<Money>>();
      for (const g of b.groups) {
        const key = g.key === "" ? "\u0000none" : g.key;
        const group = known.has(key) && key !== REST_KEY ? key : REST_KEY;
        sums.set(group, [...(sums.get(group) ?? []), g.total]);
      }
      return lines.flatMap((line) => {
        const parts = sums.get(line.group);
        if (!parts) {
          return [];
        }
        const money = sumMoney(b.total.instrument, parts);
        return [
          {
            key: `${b.month}:${line.group}`,
            month: b.month,
            group: line.group,
            label: line.group === REST_KEY ? m.analytics_other() : line.label,
            color: line.color,
            value: fromUnits(money.units),
            money,
            breakdown: b,
          },
        ];
      });
    });
    const totals = months
      .filter((b) => since === undefined || b.month >= since)
      .map((b) => b.total);
    const average = totals.length
      ? fromUnits(sumMoney(totals[0]?.instrument ?? 0, totals).units) / totals.length
      : 0;
    const label = (month: string) => unitTick(monthSchema.parse(month), unit, locale);
    return defineChart({
      marks: [
        crosshair({
          x: { band: { fill: "var(--on-surface)", fillOpacity: 0.05, radius: 8, inset: -4 } },
          y: false,
        }),
        barY(segments, {
          x: "month",
          y: "value",
          z: "group",
          key: "key",
          fill: (s) => s.color,
          fillOpacity: 0.85,
          states: [
            {
              when: (ctx) =>
                focusedGroup !== null &&
                ctx.datum.group !== (focusedGroup === "" ? "\u0000none" : focusedGroup),
              style: { fillOpacity: 0.16 },
            },
            {
              when: (ctx) =>
                focusedGroup === null &&
                ctx.datum.month !== selected &&
                ctx.focus.primary.datum.month !== ctx.datum.month,
              style: { fillOpacity: 0.4 },
            },
          ],
        }),
        ruleY([average], {
          stroke: "var(--on-surface-variant)",
          strokeDasharray: "4 4",
          strokeWidth: 1,
        }),
      ],
      scales: {
        x: {
          scale: () => scaleBand<string>().padding(0.2),
          axis: { line: false, ticks: { size: 0, format: label }, tickLabels },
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
      // the shared fixed margin, so the plot does not move when its labels change
      margin: plotMargin,
      theme: chartTheme,
      focus: "group-x",
      focusRing: false,
      tooltip: {
        use: tooltip,
        portal,
        anchor: { x: "value", y: "plot-top" },
        placement: ["bottom-right", "bottom-left"],
        offset: 12,
      },
    });
  }, [months, since, unit, current, selected, focusedGroup, ledger, locale]);

  return (
    <ChartFrame>
      <Chart
        definition={definition}
        height={BREAKDOWN_HEIGHT}
        initialWidth={640}
        ariaLabel={m.analytics_trend_label({ unit })}
        renderTooltipBody={({ points }) => {
          const b = points[0]?.datum.breakdown;
          if (!b) {
            return null;
          }
          const currency = ledger.currencyOf(b.total.instrument);
          return (
            <ChartTooltip>
              <ChartTooltipTitle>{unitName(b.month, unit, locale)}</ChartTooltipTitle>
              <ChartTooltipSummary>
                <ChartTooltipRow>
                  <ChartTooltipLabel>{m.savings_total()}</ChartTooltipLabel>
                  <Amount value={b.total} currency={currency} size="label" />
                </ChartTooltipRow>
              </ChartTooltipSummary>
              {[...points].reverse().map((p) => (
                <ChartTooltipRow key={p.datum.key}>
                  <ChartSwatch color={p.datum.color} shape="block" />
                  <ChartTooltipLabel>{p.datum.label}</ChartTooltipLabel>
                  <Amount value={p.datum.money} currency={currency} size="label" />
                </ChartTooltipRow>
              ))}
            </ChartTooltip>
          );
        }}
      />
    </ChartFrame>
  );
}
