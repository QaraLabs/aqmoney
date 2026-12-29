import { barY, crosshair, defineChart } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { ChartLegend, ChartLegendItem } from "#/components/charts/chart-legend.tsx";
import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import {
  chartTheme,
  grid,
  money,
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
import { Amount } from "#/components/money/amount.tsx";
import { formatDate, formatMonth } from "#/lib/format-date.ts";
import { formatAxisDate, formatCompact } from "#/lib/format-number.ts";
import { localeAtom } from "#/lib/locale.ts";
import { fromUnits } from "#/lib/money.ts";
import type { CurrencyInfo, Money } from "#/lib/money.ts";
import { ACCOUNT_GROUPS } from "#/shared/api/zenmoney/accounts.ts";
import type { AccountGroup } from "#/shared/api/zenmoney/accounts.ts";
import { m } from "#/shared/i18n/messages.js";

import type { NetWorthMonth } from "#/lib/net-worth.ts";
import { groupLabel } from "./net-worth.tsx";

// Net worth by month (DESIGN.md, Net worth): one bar per month's end, stacked by account group:
// savings in their colour, cards and accounts and what others owe in neutral steps, loans below
// zero in red. The legend chips show or hide a group. Hover leads with the total, then its groups.
//
// A group whose balances are hidden (DESIGN.md, Hiding balances) is left out of the stack and so of
// the y domain: drawn at its height, or scaling the axis, it would give away what the dots hide. Its
// chip shows it is hidden and cannot turn it on, its tooltip line is dots, and so is the total,
// which includes it. The months stay on the x axis whatever is shown, so nothing moves sideways.

export const groupColor: Record<AccountGroup, string> = {
  accounts: "var(--chart-2)",
  savings: money.savings,
  debts: "var(--chart-3)",
  loans: money.negative,
  reserves: "var(--chart-1)",
};

interface Segment {
  readonly key: string;
  readonly month: string;
  readonly group: AccountGroup;
  readonly value: number;
  readonly worth: NetWorthMonth;
}

export function NetWorthChart({
  worth,
  currency,
  concealed,
  off,
  onToggle,
}: {
  worth: ReadonlyArray<NetWorthMonth>;
  currency: CurrencyInfo;
  /** Groups whose balances are hidden on this device. */
  concealed: ReadonlySet<AccountGroup>;
  off: ReadonlySet<AccountGroup>;
  onToggle: (group: AccountGroup, on: boolean) => void;
}) {
  const locale = useSelector(localeAtom);
  const present = ACCOUNT_GROUPS.filter((g) =>
    worth.some((w) => (w.byGroup.get(g)?.units ?? 0) !== 0),
  );
  const definition = useMemo(() => {
    const segments: Array<Segment> = worth.flatMap((w) =>
      present
        .filter((g) => !off.has(g) && !concealed.has(g))
        .map((group) => ({
          key: `${w.month}:${group}`,
          month: w.month,
          group,
          value: fromUnits(w.byGroup.get(group)?.units ?? 0),
          worth: w,
        })),
    );
    const many = worth.length > 18;
    return defineChart({
      marks: [
        crosshair({
          x: { band: { fill: "var(--on-surface)", fillOpacity: 0.05, radius: 6, inset: -3 } },
          y: false,
        }),
        barY(segments, {
          x: "month",
          y: "value",
          z: "group",
          key: "key",
          fill: (s) => groupColor[s.group],
          fillOpacity: 0.7,
          radius: { end: 3 },
        }),
      ],
      scales: {
        x: {
          // every month of the range, whichever groups are drawn
          scale: scaleBand<string>()
            .domain(worth.map((w) => w.month))
            .padding(many ? 0.12 : 0.22),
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
            ticks: {
              size: 0,
              // with every group off there is nothing to scale: one line at zero, not 0 to 1.
              // Ticks take a count or values, not both.
              ...(segments.length === 0 ? { values: [0] } : { count: 4 }),
              format: (v: number) => formatCompact(v, locale),
            },
            tickLabels,
          },
        },
      },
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
  }, [worth, present, off, concealed, locale]);
  const totalHidden = present.some((g) => concealed.has(g));

  return (
    <div className="flex flex-col gap-4">
      <ChartLegend aria-label={m.chart_legend()}>
        {present.map((g) => (
          <ChartLegendItem
            key={g}
            color={groupColor[g]}
            shape="block"
            pressed={!off.has(g)}
            concealed={concealed.has(g)}
            onPressedChange={(on) => onToggle(g, on)}
          >
            {groupLabel(g)}
          </ChartLegendItem>
        ))}
      </ChartLegend>
      <ChartFrame>
        <Chart
          definition={definition}
          height={260}
          initialWidth={900}
          ariaLabel={m.analytics_net_worth_label()}
          renderTooltipBody={({ points }) => {
            const w = points[0]?.datum.worth;
            if (!w) {
              return null;
            }
            const value = (g: AccountGroup): Money =>
              w.byGroup.get(g) ?? { units: 0, instrument: w.total.instrument };
            return (
              <ChartTooltip>
                <ChartTooltipTitle>{formatMonth(w.month, locale)}</ChartTooltipTitle>
                <ChartTooltipSummary>
                  <ChartTooltipRow>
                    <ChartTooltipLabel>{m.savings_total()}</ChartTooltipLabel>
                    <Amount value={w.total} currency={currency} size="label" hidden={totalHidden} />
                  </ChartTooltipRow>
                </ChartTooltipSummary>
                {present.map((g) => (
                  <ChartTooltipRow key={g}>
                    <ChartSwatch color={groupColor[g]} shape="block" />
                    <ChartTooltipLabel>{groupLabel(g)}</ChartTooltipLabel>
                    <Amount
                      value={value(g)}
                      currency={currency}
                      tone={value(g).units < 0 ? "negative" : "plain"}
                      size="label"
                      hidden={concealed.has(g)}
                    />
                  </ChartTooltipRow>
                ))}
                {w.rates.rateDate !== null && (
                  <ChartTooltipNote>
                    {w.rates.currentRate
                      ? m.savings_rates_current({ date: formatDate(w.rates.rateDate, locale) })
                      : m.savings_rates_of({ date: formatDate(w.rates.rateDate, locale) })}
                  </ChartTooltipNote>
                )}
              </ChartTooltip>
            );
          }}
        />
      </ChartFrame>
    </div>
  );
}
