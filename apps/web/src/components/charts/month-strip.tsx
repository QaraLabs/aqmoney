import { barY, defineChart } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { chartTheme, money, plotMargin, tickLabels } from "#/components/charts/chart-theme.ts";
import {
  ChartTooltip,
  ChartTooltipLabel,
  ChartTooltipRow,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { usePhone } from "#/hooks/use-phone.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { fromUnits } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo, Money } from "@aqmoney/core/lib/money.ts";
import { monthSchema } from "@aqmoney/core/lib/month.ts";
import type { Month, PeriodUnit } from "@aqmoney/core/lib/month.ts";
import { unitName, unitTick } from "@aqmoney/core/lib/period-label.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The periods around the one on show as small bars (DESIGN.md, Breakdown, Budget): the chosen one in the
// colour of its side, the rest grey, and behind a coming one what is planned for it. A bar is a way to that period: click it, or move to it with the arrow keys
// and press Enter.

export function MonthStrip({
  strip,
  unit,
  selected,
  tone,
  currency,
  height = 112,
  onPick,
}: {
  strip: ReadonlyArray<{
    readonly month: Month;
    readonly total: Money;
    /** What a running or coming one is to come to by its plans. */
    readonly expected?: Money | undefined;
  }>;
  unit: PeriodUnit;
  selected: Month;
  tone: "income" | "plain";
  currency: CurrencyInfo;
  height?: number;
  onPick: (month: Month) => void;
}) {
  const locale = useSelector(localeAtom);
  const phone = usePhone();
  const definition = useMemo(() => {
    const rows = strip.map((s) => ({
      ...s,
      value: Math.max(0, fromUnits(s.total.units)),
      ahead: s.expected ? Math.max(0, fromUnits(s.expected.units)) : 0,
    }));
    const chosen = tone === "income" ? money.income : money.ink;
    const label = (month: string) => {
      const tick = unitTick(monthSchema.parse(month), unit, locale);
      // "сент." does not fit under a bar where "май" does: three letters are enough in every language
      // and the year stands where it begins
      return unit !== "month" ? tick : month.endsWith("-01") ? month.slice(0, 4) : tick.slice(0, 3);
    };
    return defineChart({
      marks: [
        ...(rows.some((row) => row.ahead > 0)
          ? [
              decorative(
                barY(rows, {
                  x: "month",
                  y: "ahead",
                  key: "month",
                  fill: "var(--strip)",
                  fillOpacity: 0.5,
                  radius: 4,
                }),
              ),
            ]
          : []),
        barY(rows, {
          x: "month",
          y: "value",
          key: "month",
          fill: (r) => (r.month === selected ? chosen : "var(--strip)"),
          radius: 4,
          states: [{ when: { focus: "primary" }, style: { fill: "var(--chart-3)" } }],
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
              ...(phone && { fontSize: 11 }),
              thin: { keep: [selected], minGap: 2 },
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
  }, [strip, unit, selected, tone, locale, phone]);

  return (
    <ChartFrame>
      <Chart
        definition={definition}
        height={height}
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
              {s.expected && s.expected.units > s.total.units && (
                <ChartTooltipRow>
                  <ChartTooltipLabel>{m.overview_planned()}</ChartTooltipLabel>
                  <Amount value={s.expected} currency={currency} tone="muted" size="label" />
                </ChartTooltipRow>
              )}
            </ChartTooltip>
          ) : null;
        }}
      />
    </ChartFrame>
  );
}
