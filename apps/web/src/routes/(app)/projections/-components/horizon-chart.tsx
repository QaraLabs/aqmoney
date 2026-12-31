import { areaY, crosshair, defineChart, dot, lineY, ruleX, ruleY, text } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useRef, useState } from "react";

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
import { useGlide } from "#/hooks/use-glide.ts";
import { formatDate, formatMonthOfDate } from "@aqmoney/core/lib/format-date.ts";
import { formatAxisDate, formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { fromUnits, toUnits } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo, Money, Units } from "@aqmoney/core/lib/money.ts";
import { dateOf } from "@aqmoney/core/lib/month.ts";
import { addMonths } from "@aqmoney/core/lib/schedule.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { about, milestones, reaches } from "../-lib/projection.ts";
import type { PastMoney, ProjectedMonth } from "../-lib/projection.ts";
import { lengthText } from "@aqmoney/core/lib/runway.ts";

// The past year and where it goes from here (DESIGN.md, Projections): the line that was, then the amount
// expected, dashed, inside the range it is likely to end up in. Dotted lines mark round lengths of living, so the
// height reads as time and not only as money. The end of the line can be dragged: the page then keeps
// as much each month as that end takes. The slider under the chart does the same from the keyboard.

const HEIGHT = 380;
const MARGIN = { ...plotMargin, top: 12, right: 18 };
const DAYS_IN_MONTH = 365.25 / 12;

interface Point {
  readonly key: string;
  /** Months from today, before it negative. */
  readonly x: number;
  readonly y: number;
  readonly date: string;
  readonly value: Money;
  readonly ahead: ProjectedMonth | null;
}

interface View {
  readonly from: number;
  readonly to: number;
  readonly low: number;
  readonly high: number;
  readonly [name: string]: number;
}

const mixView = (a: View, b: View, progress: number): View => {
  const between = (from: number, to: number) => from + (to - from) * progress;
  return {
    from: between(a.from, b.from),
    to: between(a.to, b.to),
    low: between(a.low, b.low),
    high: between(a.high, b.high),
  };
};

export function HorizonChart({
  past,
  months,
  livingAt,
  currency,
  hidden,
  onEnd,
}: {
  past: PastMoney;
  /** From today to the end of the projection. */
  months: ReadonlyArray<ProjectedMonth>;
  /** What a month costs, so many months from today. */
  livingAt: (month: number) => Money;
  currency: CurrencyInfo;
  hidden: boolean;
  /** The end of the line was dragged to this amount. */
  onEnd: (units: Units) => void;
}) {
  const locale = useSelector(localeAtom);
  const frame = useRef<HTMLDivElement>(null);
  // the axis stands still while the line's end is held, or it would run away from the pointer
  const [held, setHeld] = useState<View | null>(null);
  const last = months.at(-1);
  // the round lengths are for the money to come, so they go by what a month costs then
  const living = livingAt(last?.month ?? 0).units;

  const line = useMemo(
    () =>
      past.dates.map((date, i): Point => {
        const value = past.total[i] ?? { ...past.savings, units: 0 };
        return {
          key: date,
          x: (i - past.dates.length + 1) / DAYS_IN_MONTH,
          y: fromUnits(value.units),
          date,
          value,
          ahead: null,
        };
      }),
    [past],
  );
  const target = useMemo((): View => {
    const values = [
      ...line.map((p) => p.y),
      ...months.flatMap((p) => [fromUnits(p.low.units), fromUnits(p.high.units)]),
    ];
    const low = Math.min(0, ...values);
    const high = Math.max(...values, 1);
    return {
      from: line[0]?.x ?? 0,
      to: last?.month ?? 12,
      low: low < 0 ? low - (high - low) * 0.05 : 0,
      high: high + (high - low) * 0.06,
    };
  }, [line, months, last]);
  const view = useGlide(held ?? target, mixView);

  const definition = useMemo(() => {
    const ahead = months.map((p): Point => ({
      key: `+${p.month}`,
      x: p.month,
      y: fromUnits(p.expected.units),
      date: p.date,
      value: p.expected,
      ahead: p,
    }));
    const range = months.map((p) => ({
      x: p.month,
      low: fromUnits(p.low.units),
      innerLow: fromUnits(p.innerLow.units),
      innerHigh: fromUnits(p.innerHigh.units),
      high: fromUnits(p.high.units),
    }));
    const opening = months[0]?.expected.units ?? 0;
    const top = toUnits(view.high);
    const steps = milestones(opening, top - (top - toUnits(view.low)) * 0.04, living, 3).map(
      ({ months: length, units }) => ({
        length,
        y: fromUnits(units),
        text: m.projection_lasts({ length: lengthText(length) }),
        at: reaches(months, units),
      }),
    );
    // only the first is dated: the next ones are further than anyone plans to the month
    const [next] = steps.flatMap(({ at, y }) =>
      at === null || at > view.to
        ? []
        : [{ x: at, y, label: formatMonthOfDate(dateOf(monthsAhead(months, at)), locale) }],
    );
    const today = months[0]?.date ?? "";
    return defineChart(
      ({ width }) => {
        const plot = width - MARGIN.left - MARGIN.right;
        const ticks = dateTicks(today, view, plot);
        const tight =
          next !== undefined && ((view.to - next.x) / (view.to - view.from)) * plot < 116;
        return {
          marks: [
            decorative(
              areaY(range, {
                id: "likely",
                x: "x",
                y1: "low",
                y2: "high",
                fill: money.ink,
                fillOpacity: 0.07,
              }),
            ),
            decorative(
              areaY(range, {
                id: "likelier",
                x: "x",
                y1: "innerLow",
                y2: "innerHigh",
                fill: money.ink,
                fillOpacity: 0.09,
              }),
            ),
            decorative(
              ruleY(steps, {
                id: "living",
                y: "y",
                stroke: money.savings,
                strokeOpacity: 0.8,
                strokeDasharray: "1 5",
                strokeWidth: 1.5,
              }),
            ),
            decorative(
              text(steps, {
                id: "living-names",
                x: () => view.from,
                y: "y",
                dy: -9,
                text: "text",
                key: "length",
                anchor: "start",
                fill: money.savings,
                fontSize: 12,
                fontWeight: 500,
              }),
            ),
            decorative(
              ruleX([{ x: 0 }], {
                id: "today",
                x: "x",
                stroke: money.muted,
                strokeOpacity: 0.35,
              }),
            ),
            lineY(line, {
              id: "past",
              x: "x",
              y: "y",
              key: "key",
              stroke: money.ink,
              strokeWidth: LINE_WIDTH,
              lineJoin: "round",
            }),
            lineY(ahead, {
              id: "ahead",
              x: "x",
              y: "y",
              key: "key",
              stroke: money.ink,
              strokeWidth: LINE_WIDTH,
              strokeDasharray: "6 5",
              lineJoin: "round",
            }),
            ...(next
              ? [
                  decorative(
                    dot([next], {
                      id: "reached",
                      x: "x",
                      y: "y",
                      r: 5,
                      fill: money.savings,
                      stroke: "var(--background)",
                      strokeWidth: 2,
                    }),
                  ),
                  decorative(
                    text([next], {
                      id: "reached-name",
                      x: "x",
                      y: "y",
                      // under the line, or over it near the right edge, where there is no room after it
                      dy: tight ? -16 : 18,
                      dx: tight ? -6 : 6,
                      text: "label",
                      anchor: tight ? "end" : "start",
                      fill: money.ink,
                      fontSize: 12,
                      fontWeight: 600,
                    }),
                  ),
                ]
              : []),
            decorative(
              dot([{ x: 0, y: fromUnits(opening) }], {
                id: "now",
                x: "x",
                y: "y",
                r: 4.5,
                fill: money.ink,
                stroke: "var(--background)",
                strokeWidth: 2,
              }),
            ),
            crosshair({ x: crosshairRule, y: false }),
          ],
          scales: {
            x: {
              scale: scaleLinear().domain([view.from, view.to]),
              axis: {
                line: false,
                ticks: {
                  size: 0,
                  values: ticks.map((t) => t.x),
                  format: (x: number) => {
                    const tick = ticks.find((t) => t.x === x);
                    return !tick
                      ? ""
                      : tick.x === 0
                        ? m.period_today()
                        : tick.year
                          ? tick.date.slice(0, 4)
                          : formatAxisDate(new Date(`${tick.date}T00:00:00Z`), locale, "month");
                  },
                },
                tickLabels: { ...tickLabels, thin: false },
              },
            },
            y: {
              scale: scaleLinear().domain([view.low, view.high]),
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
          margin: MARGIN,
          theme: chartTheme,
        };
      },
      {
        maxFocusDistance: Number.POSITIVE_INFINITY,
        focusRing: { ...focusRing, stroke: money.ink },
        focus: "nearest-x",
        tooltip: {
          use: tooltip,
          portal,
          anchor: { x: "value", y: "plot-top" },
          placement: ["bottom-right", "bottom-left"],
          offset: 16,
        },
      },
    );
  }, [line, months, living, view, hidden, locale]);

  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const end = last ? fromUnits(last.expected.units) : 0;
  const endTop = MARGIN.top + plotHeight * (1 - (end - view.low) / (view.high - view.low));
  const drag = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = frame.current?.getBoundingClientRect();
    if (!box || !held) {
      return;
    }
    const share = 1 - (event.clientY - box.top - MARGIN.top) / plotHeight;
    onEnd(toUnits(Math.round(held.low + share * (held.high - held.low))));
  };
  return (
    <div ref={frame} className="relative">
      <ChartFrame>
        <Chart
          definition={definition}
          height={HEIGHT}
          initialWidth={900}
          ariaLabel={m.projection_chart_label()}
          renderTooltipBody={({ points }) => {
            const point = points[0]?.datum;
            return point && !held ? (
              <HorizonTooltip
                point={point}
                currency={currency}
                hidden={hidden}
                living={livingAt(Math.max(point.x, 0))}
              />
            ) : null;
          }}
        />
      </ChartFrame>
      {/* for a pointer only: the slider under the chart is the same control with a name and keys */}
      <div
        aria-hidden
        className="group/end absolute size-11 translate-x-1/2 -translate-y-1/2 cursor-ns-resize touch-none"
        style={{ top: endTop, right: MARGIN.right }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          setHeld(view);
        }}
        onPointerMove={drag}
        onPointerUp={() => setHeld(null)}
        onPointerCancel={() => setHeld(null)}
      >
        <span className="absolute inset-3 rounded-full border-2 border-background bg-foreground ring-ring/50 group-hover/end:ring-4 group-active/end:ring-4" />
      </div>
    </div>
  );
}

function HorizonTooltip({
  point,
  currency,
  hidden,
  living,
}: {
  point: Point;
  currency: CurrencyInfo;
  hidden: boolean;
  living: Money;
}) {
  const locale = useSelector(localeAtom);
  const { ahead } = point;
  const length = living.units > 0 ? Math.floor(point.value.units / living.units) : 0;
  return (
    <ChartTooltip>
      <ChartTooltipTitle>{formatDate(point.date, locale)}</ChartTooltipTitle>
      {ahead && ahead.month > 0 ? (
        <>
          {(
            [
              [m.projection_high(), ahead.high],
              [m.projection_expected(), ahead.expected],
              [m.projection_low(), ahead.low],
            ] as const
          ).map(([label, value]) => (
            <ChartTooltipRow key={label}>
              <ChartSwatch
                color={value === ahead.expected ? money.ink : "var(--chart-4)"}
                shape={value === ahead.expected ? "dashed" : "block"}
              />
              <ChartTooltipLabel>{label}</ChartTooltipLabel>
              <Amount value={about(value)} currency={currency} size="label" hidden={hidden} />
            </ChartTooltipRow>
          ))}
        </>
      ) : (
        <ChartTooltipRow>
          <ChartSwatch color={money.ink} />
          <ChartTooltipLabel>{m.projection_title()}</ChartTooltipLabel>
          <Amount value={point.value} currency={currency} size="label" hidden={hidden} />
        </ChartTooltipRow>
      )}
      {length > 0 && !hidden && (
        <ChartTooltipNote>{m.projection_lasts({ length: lengthText(length) })}</ChartTooltipNote>
      )}
    </ChartTooltip>
  );
}

/** The calendar day `at` months from today, a part of a month included. */
function monthsAhead(months: ReadonlyArray<ProjectedMonth>, at: number): string {
  return months[Math.ceil(at)]?.date ?? months.at(-1)?.date ?? "";
}

/** Today, and the first of each January, or of the months between when there is room for them. */
function dateTicks(today: string, view: View, plot: number) {
  const perMonth = plot / (view.to - view.from);
  const every = [1, 2, 3, 6, 12, 24, 36].find((n) => n * perMonth >= 46) ?? 60;
  const [day = 1] = [Number(today.slice(8, 10))];
  const ticks = [{ x: 0, date: today, year: false }];
  for (let n = Math.floor(view.from); n <= Math.ceil(view.to); n++) {
    const date = `${addMonths(today, n).slice(0, 7)}-01`;
    const x = n - (day - 1) / DAYS_IN_MONTH;
    const index = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
    const inside =
      x >= view.from && (view.to - x) * perMonth > 10 && (x - view.from) * perMonth > 8;
    if (index % every === 0 && inside && Math.abs(x) * perMonth > 44) {
      ticks.push({ x, date, year: index % 12 === 0 });
    }
  }
  return ticks.sort((a, b) => a.x - b.x);
}
