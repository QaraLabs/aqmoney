import { barY, defineChart } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { chartTheme, plotMargin, tickLabels } from "#/components/charts/chart-theme.ts";
import {
  ChartTooltip,
  ChartTooltipLabel,
  ChartTooltipRow,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import type { StripMonth } from "@aqmoney/core/lib/breakdown.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { fromUnits } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo } from "@aqmoney/core/lib/money.ts";
import { monthSchema } from "@aqmoney/core/lib/month.ts";
import type { Month, PeriodUnit } from "@aqmoney/core/lib/month.ts";
import { unitName, unitTick } from "@aqmoney/core/lib/period-label.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The periods around the one on show as small bars (DESIGN.md, Breakdown): the chosen one in full
// ink, the rest quieter. A bar is a way to that period: click it, or move to it with the arrow keys
// and press Enter.

export function MonthStrip({
  strip,
  unit,
  selected,
  tone,
  currency,
  onPick,
}: {
  strip: ReadonlyArray<StripMonth>;
  unit: PeriodUnit;
  selected: Month;
  tone: "income" | "plain";
  currency: CurrencyInfo;
  onPick: (month: Month) => void;
}) {
  const locale = useSelector(localeAtom);
  const definition = useMemo(() => {
    const rows = strip.map((s) => ({ ...s, value: Math.max(0, fromUnits(s.total.units)) }));
    const label = (month: string) => unitTick(monthSchema.parse(month), unit, locale);
    return defineChart({
      marks: [
        barY(rows, {
          x: "month",
          y: "value",
          key: "month",
          fill: (r) => (r.month === selected ? "var(--chart-1)" : "var(--chart-3)"),
          radius: 4,
          states: [{ when: { focus: "primary" }, style: { fill: "var(--chart-2)" } }],
        }),
      ],
      scales: {
        x: {
          scale: () => scaleBand<string>().padding(0.32),
          axis: {
            line: false,
            ticks: { size: 0, format: label },
            tickLabels: {
              ...tickLabels,
              fontWeight: ({ value }: { value: string }) => (value === selected ? 600 : undefined),
            },
          },
        },
        y: { scale: scaleLinear, axis: false },
      },
      // no y axis, so no gutter; the x labels keep the shared band, so the bars never move
      margin: { ...plotMargin, left: 0, right: 0 },
      theme: chartTheme,
      focusRing: false,
      tooltip: { use: tooltip, portal, anchor: "point", placement: ["top", "bottom"] },
    });
  }, [strip, unit, selected, locale]);

  return (
    <ChartFrame>
      <Chart
        definition={definition}
        height={112}
        initialWidth={720}
        ariaLabel={m.analytics_strip_label({ unit })}
        onSelect={(point) => point && onPick(point.datum.month)}
        renderTooltipBody={({ points }) => {
          const s = points[0]?.datum;
          return s ? (
            <ChartTooltip>
              <ChartTooltipTitle>{unitName(s.month, unit, locale)}</ChartTooltipTitle>
              <ChartTooltipRow>
                <ChartTooltipLabel>{m.savings_total()}</ChartTooltipLabel>
                <Amount value={s.total} currency={currency} tone={tone} size="label" />
              </ChartTooltipRow>
            </ChartTooltip>
          ) : null;
        }}
      />
    </ChartFrame>
  );
}
