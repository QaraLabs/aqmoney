import { defineChart, link, rect } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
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
  ChartTooltipRow,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { fromUnits } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo, Money } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { changeBetween, keptOf } from "../-lib/wealth.ts";
import { spanName, spanTick } from "../-lib/span-label.ts";
import type { ChangeKind, Span, SpanUnit, WealthDays } from "../-lib/wealth.ts";
import { changeLabel, changePaint, changeTone, WORTH_HEIGHT } from "./worth-paint.tsx";

// Net worth as a staircase (DESIGN.md, Net worth): each month starts where the last one ended, goes up by
// what was earned and down by what was spent, and a thin last step is what exchange rates and closed
// accounts did. The value axis starts under the lowest step, not at zero.

/** The three columns of a month as shares of its slot: in, out, and the thin rest. */
const COLUMNS = { in: [0.08, 0.44], out: [0.46, 0.82], rest: [0.84, 0.92] } as const;

/** The least the width is divided into. */
const MIN_COLUMNS = 5;

/** How a kind of step is drawn and named. */
export interface StepLook {
  readonly place: keyof typeof COLUMNS;
  readonly paint: string;
  /** Drawn lighter, beside a kind of the same colour in its column. */
  readonly faint?: boolean;
  readonly label: () => string;
  readonly tone: (value: Money) => React.ComponentProps<typeof Amount>["tone"];
}

/** A span and what moved it: opening + Σ steps = closing. */
export interface StepsColumn<Kind extends string> {
  readonly span: Span;
  readonly opening: Money;
  readonly closing: Money;
  readonly steps: ReadonlyArray<{ readonly kind: Kind; readonly value: Money }>;
}

const LOOK: Record<ChangeKind, StepLook> = {
  income: changeLook("income", "in"),
  interest: { ...changeLook("interest", "in"), faint: true },
  expenses: changeLook("expenses", "out"),
  archived: changeLook("archived", "rest"),
  "exchange-rate": changeLook("exchange-rate", "rest"),
};
const ORDER = [
  "income",
  "interest",
  "expenses",
  "archived",
  "exchange-rate",
] as const satisfies ReadonlyArray<ChangeKind>;

function changeLook(kind: ChangeKind, place: StepLook["place"]): StepLook {
  return {
    place,
    paint: changePaint[kind],
    label: changeLabel[kind],
    tone: (value) => changeTone(kind, value),
  };
}

/** Net worth's staircase, with what was kept of each month's money on hover. */
export function WorthSteps({
  days,
  spans,
  unit,
  currency,
  hidden,
}: {
  days: WealthDays;
  spans: ReadonlyArray<Span>;
  unit: SpanUnit;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const columns = useMemo(
    () =>
      spans.map((span) => ({
        span,
        ...changeBetween(days, span.from, span.to),
      })),
    [days, spans],
  );
  return (
    <StepsChart
      columns={columns}
      kinds={ORDER}
      look={LOOK}
      unit={unit}
      currency={currency}
      hidden={hidden}
      label={m.worth_steps_label()}
      renderAfter={(change) => {
        const kept = keptOf(change);
        return (
          kept && (
            <>
              <ChartTooltipRow total>
                <ChartTooltipLabel>{m.analytics_kept()}</ChartTooltipLabel>
                <Amount
                  value={kept.value}
                  currency={currency}
                  tone={hidden ? "plain" : kept.value.units < 0 ? "negative" : "income"}
                  size="label"
                  signed
                  hidden={hidden}
                />
              </ChartTooltipRow>
              {kept.share !== null && !hidden && (
                <ChartTooltipRow>
                  <ChartTooltipLabel>{m.analytics_kept_rate()}</ChartTooltipLabel>
                  <span>{formatPercent(kept.share, locale)}</span>
                </ChartTooltipRow>
              )}
            </>
          )
        );
      }}
    />
  );
}

interface Bar<Kind extends string> {
  readonly key: string;
  readonly kind: Kind;
  readonly at: number;
  readonly x1: number;
  readonly x2: number;
  readonly start: number;
  readonly end: number;
}

export function StepsChart<Kind extends string>({
  columns: months,
  kinds,
  look,
  unit,
  currency,
  hidden,
  label,
  renderAfter,
}: {
  columns: ReadonlyArray<StepsColumn<Kind>>;
  /** In the order they stack. */
  kinds: ReadonlyArray<Kind>;
  look: Record<Kind, StepLook>;
  unit: SpanUnit;
  currency: CurrencyInfo;
  hidden: boolean;
  /** What the chart shows, read aloud. */
  label: string;
  /** More of a month's figures, under its end. */
  renderAfter?: (column: StepsColumn<Kind>) => React.ReactNode;
}) {
  const locale = useSelector(localeAtom);
  const columns = useMemo(() => months.map((column, at) => ({ ...column, at })), [months]);
  const bars = useMemo(
    () =>
      columns.flatMap(({ at, opening, steps }): Array<Bar<Kind>> => {
        let height = fromUnits(opening.units);
        const has = (place: StepLook["place"]) => steps.some((s) => look[s.kind].place === place);
        return kinds.flatMap((kind) => {
          const step = steps.find((s) => s.kind === kind);
          if (!step) {
            return [];
          }
          const start = height;
          height += fromUnits(step.value.units);
          const { place } = look[kind];
          // with nothing going the other way a step takes both columns, so the staircase has no gap in it
          const both = place !== "rest" && !(has("in") && has("out"));
          const [left, right] = both ? [COLUMNS.in[0], COLUMNS.out[1]] : COLUMNS[place];
          return [
            { key: `${at}:${kind}`, kind, at, x1: at + left, x2: at + right, start, end: height },
          ];
        });
      }),
    [columns, kinds, look],
  );

  // the line from one step to the next, through a span where nothing came in or went out
  const carried = useMemo(
    () =>
      columns.flatMap(({ at, opening, steps }, i) => {
        const still = steps.every((s) => look[s.kind].place === "rest");
        const x1 = i === 0 ? COLUMNS.in[0] : at - 1 + COLUMNS.rest[0];
        const x2 = at + (still ? COLUMNS.rest[0] : COLUMNS.in[0]);
        return x2 > x1 ? [{ x1, x2, y: fromUnits(opening.units) }] : [];
      }),
    [columns, look],
  );

  const definition = useMemo(() => {
    const heights = [
      ...bars.flatMap((bar) => [bar.start, bar.end]),
      ...columns.map((c) => fromUnits(c.closing.units)),
    ];
    const [low, high] = [Math.min(...heights), Math.max(...heights)];
    const room = Math.max(high - low, 1) * 0.06;
    // a day or two keep a column's shape instead of filling the width
    const aside = Math.max(MIN_COLUMNS - columns.length, 0) / 2;
    const domain: [number, number] = [low - room, high + room];
    return defineChart(
      () => {
        return {
          marks: [
            // the whole month takes the pointer, however short its steps are
            rect(columns, {
              id: "months",
              x1: "at",
              x2: (c) => c.at + 1,
              y1: () => domain[0],
              y2: () => domain[1],
              key: "at",
              fill: "var(--on-surface)",
              fillOpacity: 0,
              inset: 0,
              radius: 6,
              states: [{ when: { focus: "primary" }, style: { fillOpacity: 0.05 } }],
            }),
            decorative(
              link(carried, {
                id: "carried",
                x1: "x1",
                x2: "x2",
                y1: "y",
                y2: "y",
                key: "x1",
                stroke: money.muted,
                strokeOpacity: 0.7,
              }),
            ),
            ...kinds.map((kind) =>
              decorative(
                rect(
                  bars.filter((bar) => bar.kind === kind),
                  {
                    id: kind,
                    x1: "x1",
                    x2: "x2",
                    y1: "start",
                    y2: "end",
                    key: "key",
                    fill: look[kind].paint,
                    fillOpacity: look[kind].faint ? 0.5 : 0.85,
                    inset: 0,
                    radius: look[kind].place === "rest" ? 1 : 3,
                  },
                ),
              ),
            ),
          ],
          scales: {
            x: {
              scale: scaleLinear().domain([-aside, columns.length + aside]),
              axis: {
                line: false,
                ticks: {
                  size: 0,
                  values: columns.map((c) => c.at + 0.5),
                  format: (x: number) => {
                    const column = columns[Math.floor(x)];
                    return column ? spanTick(column.span, unit, locale) : "";
                  },
                },
                tickLabels,
              },
            },
            y: {
              scale: scaleLinear().domain(domain),
              grid,
              axis: {
                line: false,
                ticks: {
                  size: 0,
                  count: 5,
                  format: (value: number) => (hidden ? "•••" : formatCompact(value, locale)),
                },
                tickLabels,
              },
            },
          },
          margin: plotMargin,
          theme: chartTheme,
        };
      },
      {
        maxFocusDistance: Number.POSITIVE_INFINITY,
        focusRing: false,
        focus: "nearest-x",
        tooltip: {
          use: tooltip,
          portal,
          anchor: { x: "value", y: "plot-top" },
          placement: ["bottom-right", "bottom-left"],
          offset: 28,
        },
      },
    );
  }, [bars, carried, columns, kinds, look, unit, hidden, locale]);

  return (
    <ChartFrame>
      <Chart
        definition={definition}
        height={WORTH_HEIGHT}
        initialWidth={900}
        ariaLabel={label}
        renderTooltipBody={({ points }) => {
          const column = points[0]?.datum;
          if (!column) {
            return null;
          }
          return (
            <ChartTooltip>
              <ChartTooltipTitle>{spanName(column.span, unit, locale)}</ChartTooltipTitle>
              <ChartTooltipRow>
                <ChartTooltipLabel>{m.worth_started()}</ChartTooltipLabel>
                <Amount value={column.opening} currency={currency} size="label" hidden={hidden} />
              </ChartTooltipRow>
              {column.steps.map(({ kind, value }) => (
                <ChartTooltipRow key={kind}>
                  <ChartSwatch color={look[kind].paint} shape="block" />
                  <ChartTooltipLabel>{look[kind].label()}</ChartTooltipLabel>
                  <Amount
                    value={value}
                    currency={currency}
                    tone={hidden ? "plain" : look[kind].tone(value)}
                    size="label"
                    signed
                    hidden={hidden}
                  />
                </ChartTooltipRow>
              ))}
              <ChartTooltipRow total>
                <ChartTooltipLabel>{m.worth_ended()}</ChartTooltipLabel>
                <Amount value={column.closing} currency={currency} size="label" hidden={hidden} />
              </ChartTooltipRow>
              {renderAfter?.(column)}
            </ChartTooltip>
          );
        }}
      />
    </ChartFrame>
  );
}
