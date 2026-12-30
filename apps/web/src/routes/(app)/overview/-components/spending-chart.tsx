import { areaY, crosshair, defineChart, dot, lineY, ruleX, whenFocused } from "@tanstack/charts";
import type { ChartInteractionController, ChartPoint } from "@tanstack/charts";
import { controlledSignal } from "@tanstack/charts/interaction/signal";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { keyedSelection, whenSelected } from "@tanstack/charts/selection";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { useHotkey } from "@tanstack/react-hotkeys";
import { createAtom, useSelector } from "@tanstack/react-store";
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
  ChartTooltipSummary,
  ChartTooltipRow,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";

import { formatDay, formatShortDate } from "@aqmoney/core/lib/format-date.ts";
import { formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { fromUnits, negate, sumMoney } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo } from "@aqmoney/core/lib/money.ts";
import type { PeriodEnd } from "@aqmoney/core/lib/period-end.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { PlannedDay, SpendingDay } from "@aqmoney/core/overview/spending.ts";

// Category overlays are decorative. Each day owns a single tooltip and selection target.
// A past day filters the ledger, a future day opens Schedule, and a drag selects a range.
const ordered = (a: string, b: string) => (a <= b ? ([a, b] as const) : ([b, a] as const));

/** The plan's dots: shorter than the month before's dashes, so the two read apart. */
const PLAN_DASH = "2 4";

interface Point {
  readonly key: string;
  readonly day: number;
  readonly total: number;
  readonly date: string;
  /** A day that has happened; a day ahead has its plan instead. */
  readonly current: SpendingDay | undefined;
  readonly planned: PlannedDay | undefined;
  readonly previous: SpendingDay | undefined;
}

/** A picked category's line: its running totals this month and the month before. */
export interface CategoryLine {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  /** The dashed month before; a quieter step of `color`. */
  readonly previousColor: string;
  readonly current: ReadonlyArray<SpendingDay>;
  readonly previous: ReadonlyArray<SpendingDay>;
}

export function SpendingChart({
  categories,
  periodEnd,
  current,
  planned,
  previous,
  daysInMonth,
  currency,
  monthName,
  previousName,
  day,
  to,
  onDayChange,
  onRangeChange,
  onPlannedDay,
}: {
  categories: ReadonlyArray<CategoryLine>;
  periodEnd: PeriodEnd | null;
  current: ReadonlyArray<SpendingDay>;
  /** The days ahead by the plan, after the last of `current`; empty for a month that has ended. */
  planned: ReadonlyArray<PlannedDay>;
  previous: ReadonlyArray<SpendingDay>;
  daysInMonth: number;
  currency: CurrencyInfo;
  monthName: string;
  /** What the month is compared with; none without a comparison. */
  previousName: string | undefined;
  /** The selected day, or the first of a selected range, as the URL holds it. */
  day: string | undefined;
  /** The last day of a selected range. */
  to: string | undefined;
  onDayChange: (date: string | undefined) => void;
  /** A range picked by dragging or with Shift and the arrows; its first and last day, in order. */
  onRangeChange: (from: string, to: string) => void;
  /** A day still ahead was picked. */
  onPlannedDay: (date: string) => void;
}) {
  const locale = useSelector(localeAtom);
  const today = useToday();
  const frame = useRef<HTMLDivElement>(null);
  // the chart's own focus, so the arrow keys can carry the selection to the day they reach
  const focused = useRef<Point | null>(null);
  const interaction = useRef<ChartInteractionController<Point, number, number> | null>(null);
  const pinPoint = useRef<ChartPoint<Point, number, number> | null>(null);
  const hidden = useSelector(hiddenGroups.atom);
  // A drag across days: the day it started on and the day under the pointer now. `dragged` stays
  // set until the click that ends the drag, so that click does not also pick a single day.
  const dragFrom = useRef<string | null>(null);
  const dragTo = useRef<string | null>(null);
  const [dragged] = useState(() => createAtom(false));
  const [drag, setDrag] = useState<{ from: string; to: string } | null>(null);
  // the range drawn: the drag while it lasts, else the one in the URL
  const range = useMemo(() => {
    if (drag) {
      return ordered(drag.from, drag.to);
    }
    return day && to ? ([day, to] as const) : null;
  }, [drag, day, to]);
  // a range's end, the day the pin and the arrows work from
  const anchor = range ? range[0] : day;
  const select = (date: string | undefined) => {
    if (date !== day || to !== undefined) {
      onDayChange(date);
    }
  };
  const pickRange = (a: string, b: string) => {
    if (a === b) {
      return select(a);
    }
    const [from, last] = ordered(a, b);
    if (from !== day || last !== to) {
      onRangeChange(from, last);
    }
  };

  const definition = useMemo(() => {
    const points: Array<Point> = current.map((c) => ({
      key: c.date,
      day: c.day,
      total: fromUnits(c.total.units),
      date: c.date,
      current: c,
      planned: planned.find((p) => p.date === c.date),
      previous: previous[c.day - 1],
    }));
    // the last day that happened is the first one of the plan; its plan is the line's first step
    // ahead, so the dotted line starts where the solid one ends
    const last = points.at(-1);
    const ahead: Array<Point> = planned.flatMap((p) =>
      p.day > (last?.day ?? 0)
        ? [
            {
              key: p.date,
              day: p.day,
              total: fromUnits(p.total.units),
              date: p.date,
              current: undefined,
              planned: p,
              previous: previous[p.day - 1],
            },
          ]
        : [],
    );
    const all = [...points, ...ahead];
    const first = ahead[0];
    // day against day: a longer month before is cut at this month's last day
    const before = previous.flatMap((p) =>
      p.day <= daysInMonth ? [{ day: p.day, total: fromUnits(p.total.units) }] : [],
    );
    const categoryMarks = categories.map((line) => ({
      line,
      days: line.current.map((c) => ({ day: c.day, total: fromUnits(c.total.units) })),
      dots: line.current.map((c): Point => ({
        key: `${line.key}:${c.date}`,
        day: c.day,
        total: fromUnits(c.total.units),
        date: c.date,
        current: c,
        planned: undefined,
        previous: undefined,
      })),
      before: line.previous.flatMap((p) =>
        p.day <= daysInMonth ? [{ day: p.day, total: fromUnits(p.total.units) }] : [],
      ),
    }));
    const chosen = all.find((p) => p.key === day);
    const ends = range
      ? all.flatMap((p) => (p.key === range[0] || p.key === range[1] ? [p.day] : []))
      : [];
    const now = last?.key === today ? last : undefined;
    // the definition is rebuilt with the accepted day; picking the selected day again clears it
    const selection = keyedSelection<Point, string, number, number>({
      selected: controlledSignal(range ? null : (day ?? null), (next, { reason }) => {
        // the click that ends a drag has picked its range already
        if (dragged.get()) {
          dragged.set(false);
          return;
        }
        if (reason.type === "select" && next !== null && ahead.some((p) => p.key === next)) {
          onPlannedDay(next);
          return;
        }
        onDayChange(
          reason.type === "select" && (next !== day || range) ? (next ?? undefined) : undefined,
        );
      }),
      key: (p) => p.key,
    });
    const marked = [...(range ? ends : [chosen?.day]), now?.day].filter((d) => d !== undefined);
    const regular = [1, 5, 10, 15, 20, 25, daysInMonth];
    const ticks = [...regular, ...marked.filter((d) => !regular.includes(d))];
    return defineChart({
      marks: [
        ...(range
          ? [
              decorative(
                areaY(
                  points.filter((p) => p.key >= range[0] && p.key <= range[1]),
                  { x: "day", y1: 0, y2: "total", fill: money.muted, fillOpacity: 0.18 },
                ),
              ),
              decorative(ruleX(ends, { stroke: money.muted, strokeWidth: 1.5 })),
            ]
          : chosen
            ? [decorative(ruleX([chosen.day], { stroke: money.muted, strokeWidth: 1.5 }))]
            : []),
        crosshair({ x: crosshairRule, y: false }),
        // the picked categories under the month's line, each its own marks as a mark's stroke is
        // one colour; decorative, so hover, the selection and the arrow keys stay on the month's days
        ...categoryMarks.flatMap(({ line, days, dots, before: earlier }) => [
          decorative(
            lineY(earlier, {
              x: "day",
              y: "total",
              stroke: line.previousColor,
              strokeWidth: 1.5,
              strokeDasharray: "4 4",
            }),
          ),
          decorative(
            lineY(days, { x: "day", y: "total", stroke: line.color, strokeWidth: LINE_WIDTH }),
          ),
          whenFocused(
            decorative(
              // the month's point shape, so the chart's points stay one type
              dot(dots, {
                x: "day",
                y: "total",
                r: 3.5,
                fill: "var(--card)",
                stroke: line.color,
                strokeWidth: 2,
              }),
            ),
            { match: "x" },
          ),
        ]),

        decorative(
          lineY(before, {
            x: "day",
            y: "total",
            stroke: money.muted,
            strokeWidth: 1.5,
            strokeDasharray: "4 4",
          }),
        ),
        whenFocused(
          dot(
            all.filter((p) => p.previous),
            {
              x: "day",
              y: (p) => fromUnits(p.previous?.total.units ?? 0),
              r: 3.5,
              fill: "var(--card)",
              stroke: money.muted,
              strokeWidth: 2,
            },
          ),
          { match: "x" },
        ),
        lineY(points, {
          x: "day",
          y: "total",
          key: "key",
          stroke: money.ink,
          strokeWidth: LINE_WIDTH,
        }),
        ...(last && first
          ? [
              decorative(
                lineY([last, first], {
                  x: "day",
                  y: "total",
                  stroke: money.ink,
                  strokeWidth: LINE_WIDTH,
                  strokeDasharray: PLAN_DASH,
                }),
              ),
            ]
          : []),
        lineY(ahead, {
          x: "day",
          y: "total",
          key: "key",
          stroke: money.ink,
          strokeWidth: LINE_WIDTH,
          strokeDasharray: PLAN_DASH,
        }),
        whenSelected(
          dot(all, { x: "day", y: "total", key: "key", r: 4.5, fill: money.ink }),
          selection,
        ),
        ...(now && now !== chosen
          ? [decorative(dot([now], { x: "day", y: "total", r: 3.5, fill: money.ink }))]
          : []),
      ],
      scales: {
        x: {
          scale: scaleLinear().domain([1, daysInMonth]),
          axis: {
            line: false,
            ticks: {
              size: 0,
              values: ticks,
              // the date's day of the month: a month that starts on the 25th reads 25, 26, … 1, 2
              format: (value: number) =>
                value === now?.day
                  ? m.overview_today()
                  : String(Number(all.find((p) => p.day === value)?.date.slice(8) ?? value)),
            },
            tickLabels: {
              ...tickLabels,
              // the selected day's tick in bold; it and today are kept when they crowd a regular one
              fontWeight: ({ value }) =>
                (range ? ends.includes(value) : value === chosen?.day) ? 700 : 400,
              // "Today" in the month's last days ends at its tick instead of running off the plot
              anchor: ({ value }) =>
                value === now?.day && value > daysInMonth - 3 ? "end" : undefined,
              thin: marked.length > 0 ? { keep: marked } : true,
            },
          },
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
      margin: plotMargin,
      theme: chartTheme,
      focus: "nearest-x",
      maxFocusDistance: Number.POSITIVE_INFINITY,
      focusRing: { ...focusRing, stroke: money.ink },
      selection,
      tooltip: {
        use: tooltip,
        portal,
        anchor: { x: "value", y: "plot-top" },
        placement: ["bottom-right", "bottom-left"],
        offset: 16,
      },
    });
  }, [
    categories,
    current,
    planned,
    previous,
    daysInMonth,
    locale,
    day,
    onDayChange,
    onPlannedDay,
    range,
    dragged,
    today,
  ]);

  const focusSelected = () => {
    const point = pinPoint.current;
    // the arrows went past today, which the pick does not follow
    if (focused.current && !focused.current.current) {
      return;
    }
    if (day && point && focused.current?.key !== day) {
      interaction.current?.setControlledFocus(point);
    }
  };

  // With a day selected, the arrow keys move the selection: the chart moves its focus first, then
  // the day follows to where the focus landed. A day ahead has no transactions to pick: there the
  // keys move the tooltip alone, and Enter opens the schedule.
  const follow = () => {
    if (day && focused.current?.current) {
      select(focused.current.key);
    }
  };
  // Shift with an arrow stretches the selection from the day it started on to where focus lands.
  const stretch = () => {
    if (anchor && focused.current?.current) {
      pickRange(anchor, focused.current.key);
    }
  };
  const moves = { target: frame, enabled: day !== undefined, preventDefault: false } as const;
  useHotkey("ArrowLeft", follow, moves);
  useHotkey("ArrowRight", follow, moves);
  useHotkey("Home", follow, moves);
  useHotkey("End", follow, moves);
  useHotkey("Shift+ArrowLeft", stretch, moves);
  useHotkey("Shift+ArrowRight", stretch, moves);
  useHotkey("Escape", () => select(undefined), { target: frame, enabled: day !== undefined });

  return (
    <ChartFrame
      ref={frame}
      // a drag across the plot picks days, not the axis labels' text
      className="select-none"
      // Keyboard focus arriving with a day selected starts on that day, not on the 1st, and an
      // arrow key moves on from the selected day even after a click or a pointer left the chart.
      onFocus={() => {
        if (document.documentElement.dataset.focus !== "pointer") {
          focusSelected();
        }
      }}
      // A drag over the plot picks the days it crosses. It ends wherever the button is let go,
      // inside the chart or not.
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) {
          return;
        }
        dragged.set(false);
        dragFrom.current = focused.current?.key ?? null;
        const finish = (event: PointerEvent) => {
          window.removeEventListener("pointerup", finish);
          window.removeEventListener("pointercancel", finish);
          const from = dragFrom.current;
          const through = dragTo.current;
          dragFrom.current = null;
          dragTo.current = null;
          setDrag(null);
          if (event.type === "pointerup" && dragged.get() && from && through) {
            pickRange(from, through);
          }
          // the click that follows this pointerup, if any, comes first
          setTimeout(() => {
            dragged.set(false);
          });
        };
        window.addEventListener("pointerup", finish);
        window.addEventListener("pointercancel", finish);
      }}
      onPointerMove={(event) => {
        const from = dragFrom.current;
        const at = focused.current?.key;
        if (!from || !at || !(event.buttons & 1)) {
          return;
        }
        if (at !== from) {
          dragged.set(true);
        }
        if (!dragged.get() || dragTo.current === at) {
          return;
        }
        dragTo.current = at;
        setDrag({ from, to: at });
      }}
      onKeyDownCapture={(event) => {
        if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
          focusSelected();
        }
      }}
    >
      <Chart
        definition={definition}
        height={220}
        initialWidth={900}
        ariaLabel={
          previousName === undefined
            ? m.overview_spending_label_alone({ month: monthName })
            : m.overview_spending_label({ month: monthName, previous: previousName })
        }
        onFocusChange={(point) => {
          focused.current = point?.datum ?? null;
        }}
        renderTooltipBody={({ points }) => {
          const point = points[0]?.datum;
          if (!point) {
            return null;
          }
          const { current: actual, planned: plan, previous: before, date } = point;
          const at = actual ?? plan;
          if (!at) {
            return null;
          }
          const rangeDays =
            range && current.filter((d) => d.date >= range[0] && d.date <= range[1]);
          if (range && rangeDays?.length && (drag || (date >= range[0] && date <= range[1]))) {
            return (
              <ChartTooltip>
                <ChartTooltipTitle>
                  {formatShortDate(range[0], locale)} – {formatShortDate(range[1], locale)}
                </ChartTooltipTitle>
                <ChartTooltipSummary>
                  <ChartTooltipRow>
                    <ChartTooltipLabel>{m.overview_day_spent()}</ChartTooltipLabel>
                    <Amount
                      value={sumMoney(
                        at.total.instrument,
                        rangeDays.map((d) => d.spent),
                      )}
                      currency={currency}
                      size="label"
                    />
                  </ChartTooltipRow>
                </ChartTooltipSummary>
              </ChartTooltip>
            );
          }
          return (
            <ChartTooltip>
              <ChartTooltipTitle>
                {formatDay(date, locale)}
                {!actual && ` · ${m.overview_planned()}`}
              </ChartTooltipTitle>
              <ChartTooltipSummary>
                <ChartTooltipRow>
                  <ChartSwatch color={money.ink} shape={actual ? "line" : "dashed"} />
                  <ChartTooltipLabel>
                    {actual ? m.overview_spent_so_far() : m.overview_planned_spending()}
                  </ChartTooltipLabel>
                  <Amount value={at.total} currency={currency} size="label" />
                </ChartTooltipRow>
              </ChartTooltipSummary>
              {periodEnd && date >= today && (
                <ChartTooltipRow>
                  <ChartTooltipLabel>{m.period_end_title()}</ChartTooltipLabel>
                  <Amount
                    value={periodEnd.free}
                    currency={currency}
                    hidden={hidden.includes("accounts")}
                    tone={
                      periodEnd.free.units < 0 && !hidden.includes("accounts")
                        ? "negative"
                        : "plain"
                    }
                    size="label"
                  />
                </ChartTooltipRow>
              )}
              {before && previousName && (
                <ChartTooltipRow>
                  <ChartSwatch color={money.muted} shape="dashed" />
                  <ChartTooltipLabel>{previousName}</ChartTooltipLabel>
                  <Amount value={before.total} currency={currency} size="label" />
                </ChartTooltipRow>
              )}
              {actual && (
                <ChartTooltipRow>
                  <ChartTooltipLabel>{m.overview_spent_that_day()}</ChartTooltipLabel>
                  <Amount value={actual.spent} currency={currency} size="label" />
                </ChartTooltipRow>
              )}
              {plan && plan.expenses.units !== 0 && (
                <ChartTooltipRow>
                  <ChartTooltipLabel>{m.overview_planned_payments()}</ChartTooltipLabel>
                  <Amount value={plan.expenses} currency={currency} size="label" />
                </ChartTooltipRow>
              )}
              {plan && plan.budget.units !== 0 && (
                <ChartTooltipRow>
                  <ChartTooltipLabel>{m.overview_budget_allocation()}</ChartTooltipLabel>
                  <Amount value={plan.budget} currency={currency} size="label" />
                </ChartTooltipRow>
              )}
              {plan && plan.income.units !== 0 && (
                <ChartTooltipRow>
                  <ChartSwatch color={money.income} shape="block" />
                  <ChartTooltipLabel>{m.overview_planned_income()}</ChartTooltipLabel>
                  <Amount value={plan.income} currency={currency} size="label" />
                </ChartTooltipRow>
              )}
              {plan && !hidden.includes("savings") && plan.saved.units !== 0 && (
                <ChartTooltipRow>
                  <ChartSwatch color={money.savings} shape="block" />
                  <ChartTooltipLabel>
                    {plan.saved.units < 0 ? m.overview_planned_taken() : m.overview_planned_saved()}
                  </ChartTooltipLabel>
                  <Amount
                    value={plan.saved.units < 0 ? negate(plan.saved) : plan.saved}
                    currency={currency}
                    size="label"
                  />
                </ChartTooltipRow>
              )}
              {categories.map((line) => (
                <CategoryRows
                  key={line.key}
                  line={line}
                  day={point.day}
                  currency={currency}
                  previousName={previousName}
                />
              ))}
            </ChartTooltip>
          );
        }}
        onRender={({ scene, interaction: controller }) => {
          interaction.current = controller;
          pinPoint.current = scene.points.find((p) => p.datum.key === day) ?? null;
        }}
      />
    </ChartFrame>
  );
}
/** A picked category on the hovered day: spent so far, then the month before by the same day. */
function CategoryRows({
  line,
  day,
  currency,
  previousName,
}: {
  line: CategoryLine;
  day: number;
  currency: CurrencyInfo;
  previousName: string | undefined;
}) {
  const current = line.current[day - 1];
  const previous = line.previous[day - 1];
  if (!current) {
    return null;
  }
  return (
    <>
      <ChartTooltipRow>
        <ChartSwatch color={line.color} />
        <ChartTooltipLabel>{line.label}</ChartTooltipLabel>
        <Amount value={current.total} currency={currency} size="label" />
      </ChartTooltipRow>
      {previous && previousName && (
        <ChartTooltipRow>
          <ChartSwatch color={line.previousColor} shape="dashed" />
          <ChartTooltipLabel>{previousName}</ChartTooltipLabel>
          <Amount value={previous.total} currency={currency} size="label" />
        </ChartTooltipRow>
      )}
    </>
  );
}
