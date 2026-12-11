import {
  areaY,
  crosshair,
  defineChart,
  dot,
  lineY,
  ruleX,
  whenFocused,
  type ChartInteractionController,
  type ChartPoint,
} from "@tanstack/charts";
import { controlledSignal } from "@tanstack/charts/interaction/signal";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { keyedSelection, whenSelected } from "@tanstack/charts/selection";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { XIcon } from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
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
import { Button } from "#/components/ui/button.tsx";
import { formatDate, formatDay, formatShortDate } from "#/lib/format-date.ts";
import { formatCompact } from "#/lib/format-number.ts";
import { localeAtom } from "#/lib/locale.ts";
import { fromUnits, negate, sumMoney, type CurrencyInfo } from "#/lib/money.ts";
import { isoDate } from "#/lib/month.ts";
import type { PeriodEnd } from "#/lib/period-end.ts";
import { m } from "#/shared/i18n/messages.js";

import type { PlannedDay, SpendingDay } from "../-lib/spending.ts";

// Spending this month (DESIGN.md, Overview): the running total of the month's expenses as a line,
// over the month before as a dashed line, day against day. Hover reads out the day: spent that day,
// so far, and the month before by the same day.
//
// Clicking a day (or Enter on it) selects it, and the list below shows its transactions. The
// selection is the URL's `day`, held here through the library's keyed selection: a solid rule at
// the day, a filled dot on the line, its tick in bold, and a pinned read-out with a clear button
// beside the rule. Hover still draws its lighter crosshair and tooltip on top. Clicking the day
// again, Esc in the chart and the read-out's × clear it; while a day is selected the arrow keys
// move it.
//
// Dragging across days picks a range of them (`day` to `to` in the URL), and so do Shift and the
// arrow keys from a selected day: the spending between them shaded under the line, a rule at each
// end, both ticks in bold, and the read-out saying what the range spent. The drag is the page's
// own gesture over the chart's focus: the day under the pointer is the chart's nearest day, so a
// drag snaps to days as hovering does.
//
// In the current or a coming month, the days ahead continue as a dotted line: what was spent plus
// the expenses ZenMoney's planned operations still hold, and hovering such a day reads out the
// plan through it: expenses, income and the net moved to savings.
//
// Categories picked in the chips above the chart each add a line in their colour, solid through
// today, over their month before dashed in a quieter step of it. They are context for the month's
// line, which still owns hover, the selection and the plan; hovering a day reads them out too.
//
// In the month running now, today and the month's last day also read out what will be free at its
// end (`periodEnd`): the in-balance accounts now plus what the plan still does to them, and under
// it that plan, signed. It is a balance, not spending, so it has no line of its own on this chart.
//
// The solid line stops at today. Its end is marked as today: a filled dot on the line and a "Today"
// tick under it, so the chart reads as a month in progress. A selected today keeps the selection's
// marks alone.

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
  readonly current: readonly SpendingDay[];
  readonly previous: readonly SpendingDay[];
}

export function SpendingChart({
  current,
  categories,
  planned,
  previous,
  daysInMonth,
  currency,
  monthName,
  previousName,
  periodEnd,
  day,
  to,
  onDayChange,
  onRangeChange,
}: {
  current: readonly SpendingDay[];
  /** The categories picked to draw beside the month's line, in the chips' order. */
  categories: readonly CategoryLine[];
  /** The days ahead by the plan, after the last of `current`; empty for a month that has ended. */
  planned: readonly PlannedDay[];
  previous: readonly SpendingDay[];
  daysInMonth: number;
  currency: CurrencyInfo;
  monthName: string;
  previousName: string;
  /** What is free at the end of the month running now; null for another month. */
  periodEnd: PeriodEnd | null;
  /** The selected day, or the first of a selected range, as the URL holds it. */
  day: string | undefined;
  /** The last day of a selected range. */
  to: string | undefined;
  onDayChange: (date: string | undefined) => void;
  /** A range picked by dragging or with Shift and the arrows; its first and last day, in order. */
  onRangeChange: (from: string, to: string) => void;
}) {
  const locale = useSelector(localeAtom);
  const frame = useRef<HTMLDivElement>(null);
  // the chart's own focus, so the arrow keys can carry the selection to the day they reach
  const focused = useRef<Point | null>(null);
  const interaction = useRef<ChartInteractionController<Point, number, number> | null>(null);
  const pinPoint = useRef<ChartPoint<Point, number, number> | null>(null);
  // where the selected day sits in the plot, measured from the rendered scene
  const [pin, setPin] = useState<{ x: number; top: number; width: number } | null>(null);
  // A drag across days: the day it started on and the day under the pointer now. `dragged` stays
  // set until the click that ends the drag, so that click does not also pick a single day.
  const dragFrom = useRef<string | null>(null);
  const dragTo = useRef<string | null>(null);
  const dragged = useRef(false);
  const [drag, setDrag] = useState<{ from: string; to: string } | null>(null);
  // the range drawn: the drag while it lasts, else the one in the URL
  const range = drag ? ordered(drag.from, drag.to) : day && to ? ([day, to] as const) : null;
  // a range's end, the day the pin and the arrows work from
  const anchor = range ? range[0] : day;
  const selected = range ? undefined : current.find((c) => c.date === day);
  const selectedPlan = range || selected ? undefined : planned.find((p) => p.date === day);
  const inRange = range ? current.filter((c) => c.date >= range[0] && c.date <= range[1]) : [];
  const pinned = range
    ? {
        date: `${formatShortDate(range[0], locale)} – ${formatShortDate(range[1], locale)}`,
        amount: sumMoney(
          current[0]?.spent.instrument ?? 0,
          inRange.map((c) => c.spent),
        ),
        label: m.overview_pin_those_days(),
      }
    : selected
      ? {
          date: formatShortDate(selected.date, locale),
          amount: selected.spent,
          label: m.overview_pin_that_day(),
        }
      : selectedPlan
        ? {
            date: formatShortDate(selectedPlan.date, locale),
            amount: sumMoney(selectedPlan.expenses.instrument, [
              selectedPlan.expenses,
              selectedPlan.budget,
            ]),
            label: m.overview_pin_planned(),
          }
        : undefined;
  const select = (date: string | undefined) => {
    if (date !== day || to !== undefined) onDayChange(date);
  };
  const pickRange = (a: string, b: string) => {
    if (a === b) return select(a);
    const [from, last] = ordered(a, b);
    if (from !== day || last !== to) onRangeChange(from, last);
  };

  const definition = useMemo(() => {
    const points: Point[] = current.map((c) => ({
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
    const ahead: Point[] = planned
      .filter((p) => p.day > (last?.day ?? 0))
      .map((p) => ({
        key: p.date,
        day: p.day,
        total: fromUnits(p.total.units),
        date: p.date,
        current: undefined,
        planned: p,
        previous: previous[p.day - 1],
      }));
    const all = [...points, ...ahead];
    const first = ahead[0];
    // day against day: a longer month before is cut at this month's last day
    const before = previous
      .filter((p) => p.day <= daysInMonth)
      .map((p) => ({ day: p.day, total: fromUnits(p.total.units) }));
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
      before: line.previous
        .filter((p) => p.day <= daysInMonth)
        .map((p) => ({ day: p.day, total: fromUnits(p.total.units) })),
    }));
    const chosen = all.find((p) => p.key === day);
    const ends = range
      ? all.filter((p) => p.key === range[0] || p.key === range[1]).map((p) => p.day)
      : [];
    const today = last?.key === isoDate(new Date()) ? last : undefined;
    // the definition is rebuilt with the accepted day; picking the selected day again clears it
    const selection = keyedSelection<Point, string, number, number>({
      selected: controlledSignal(range ? null : (day ?? null), (next, { reason }) => {
        // the click that ends a drag has picked its range already
        if (dragged.current) {
          dragged.current = false;
          return;
        }
        onDayChange(
          reason.type === "select" && (next !== day || range) ? (next ?? undefined) : undefined,
        );
      }),
      key: (p) => p.key,
    });
    const marked = [...(range ? ends : [chosen?.day]), today?.day].filter((d) => d !== undefined);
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
                fill: "var(--surface)",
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
              fill: "var(--surface)",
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
        ...(today && today !== chosen
          ? [decorative(dot([today], { x: "day", y: "total", r: 3.5, fill: money.ink }))]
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
                value === today?.day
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
                value === today?.day && value > daysInMonth - 3 ? "end" : undefined,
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
    current,
    categories,
    planned,
    previous,
    daysInMonth,
    locale,
    day,
    onDayChange,
    range?.[0],
    range?.[1],
  ]);

  const focusSelected = () => {
    const point = pinPoint.current;
    if (day && point && focused.current?.key !== day)
      interaction.current?.setControlledFocus(point);
  };

  // With a day selected, the arrow keys move the selection: the chart moves its focus first, then
  // the day follows to where the focus landed.
  const follow = () => {
    if (day && focused.current) select(focused.current.key);
  };
  // Shift with an arrow stretches the selection from the day it started on to where focus lands.
  const stretch = () => {
    if (anchor && focused.current) pickRange(anchor, focused.current.key);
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
        if (document.documentElement.dataset.focus !== "pointer") focusSelected();
      }}
      // A drag over the plot picks the days it crosses. It ends wherever the button is let go,
      // inside the chart or not.
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        dragged.current = false;
        dragFrom.current = focused.current?.key ?? null;
        const finish = (event: PointerEvent) => {
          window.removeEventListener("pointerup", finish);
          window.removeEventListener("pointercancel", finish);
          const from = dragFrom.current;
          const through = dragTo.current;
          dragFrom.current = null;
          dragTo.current = null;
          setDrag(null);
          if (event.type === "pointerup" && dragged.current && from && through)
            pickRange(from, through);
          // the click that follows this pointerup, if any, comes first
          setTimeout(() => {
            dragged.current = false;
          });
        };
        window.addEventListener("pointerup", finish);
        window.addEventListener("pointercancel", finish);
      }}
      onPointerMove={(event) => {
        const from = dragFrom.current;
        const at = focused.current?.key;
        if (!from || !at || !(event.buttons & 1)) return;
        if (at !== from) dragged.current = true;
        if (!dragged.current || dragTo.current === at) return;
        dragTo.current = at;
        setDrag({ from, to: at });
      }}
      onKeyDownCapture={(event) => {
        if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) focusSelected();
      }}
    >
      <Chart
        definition={definition}
        height={220}
        initialWidth={900}
        ariaLabel={m.overview_spending_label({ month: monthName, previous: previousName })}
        onFocusChange={(point) => {
          focused.current = point?.datum ?? null;
        }}
        onRender={({ scene, interaction: controller }) => {
          interaction.current = controller;
          const point = scene.points.find((p) => p.datum.key === day) ?? null;
          pinPoint.current = point;
          const next = point ? { x: point.x, top: scene.chart.y, width: scene.width } : null;
          setPin((prev) =>
            prev?.x === next?.x && prev?.top === next?.top && prev?.width === next?.width
              ? prev
              : next,
          );
        }}
        renderTooltipBody={({ points }) => {
          const p = points[0]?.datum;
          if (!p || !("current" in p)) return null;
          // today and the month's last day: where the month stands, and where it will end
          const end =
            periodEnd && (p.date === isoDate(new Date()) || p.day === daysInMonth) ? (
              <PeriodEndRows end={periodEnd} currency={currency} />
            ) : null;
          if (!p.current) {
            if (!p.planned) return null;
            return (
              <ChartTooltip>
                <ChartTooltipTitle>
                  {formatDay(p.date, locale)} · {m.overview_planned()}
                </ChartTooltipTitle>
                <ChartTooltipRow>
                  <ChartTooltipLabel>{m.overview_planned_payments()}</ChartTooltipLabel>
                  <Amount value={p.planned.expenses} currency={currency} size="label" />
                </ChartTooltipRow>
                {p.planned.budget.units !== 0 && (
                  <ChartTooltipRow>
                    <ChartTooltipLabel>{m.overview_budget_allocation()}</ChartTooltipLabel>
                    <Amount value={p.planned.budget} currency={currency} size="label" />
                  </ChartTooltipRow>
                )}
                <ChartTooltipRow total>
                  <ChartSwatch color={money.ink} shape="dashed" />
                  <ChartTooltipLabel>{m.overview_planned_spending()}</ChartTooltipLabel>
                  <Amount value={p.planned.total} currency={currency} size="label" />
                </ChartTooltipRow>
                <ChartTooltipRow>
                  <ChartSwatch color={money.income} shape="block" />
                  <ChartTooltipLabel>{m.overview_planned_income()}</ChartTooltipLabel>
                  <Amount value={p.planned.income} currency={currency} size="label" />
                </ChartTooltipRow>
                <ChartTooltipRow>
                  <ChartSwatch color={money.savings} shape="block" />
                  {/* a plan that pays loans from deposits takes more out than it puts in: say so instead of a negative "saved" */}
                  {p.planned.saved.units < 0 ? (
                    <>
                      <ChartTooltipLabel>{m.overview_planned_taken()}</ChartTooltipLabel>
                      <Amount value={negate(p.planned.saved)} currency={currency} size="label" />
                    </>
                  ) : (
                    <>
                      <ChartTooltipLabel>{m.overview_planned_saved()}</ChartTooltipLabel>
                      <Amount value={p.planned.saved} currency={currency} size="label" />
                    </>
                  )}
                </ChartTooltipRow>
                {p.previous && (
                  <ChartTooltipRow>
                    <ChartSwatch color={money.muted} shape="dashed" />
                    <ChartTooltipLabel>{previousName}</ChartTooltipLabel>
                    <Amount value={p.previous.total} currency={currency} size="label" />
                  </ChartTooltipRow>
                )}
                {end}
              </ChartTooltip>
            );
          }
          return (
            <ChartTooltip>
              <ChartTooltipTitle>{formatDay(p.current.date, locale)}</ChartTooltipTitle>
              <ChartTooltipRow>
                <ChartTooltipLabel>{m.overview_spent_that_day()}</ChartTooltipLabel>
                <Amount value={p.current.spent} currency={currency} size="label" />
              </ChartTooltipRow>
              <ChartTooltipRow total>
                <ChartSwatch color={money.ink} />
                <ChartTooltipLabel>{m.overview_spent_so_far()}</ChartTooltipLabel>
                <Amount value={p.current.total} currency={currency} size="label" />
              </ChartTooltipRow>
              {p.planned && (p.planned.expenses.units !== 0 || p.planned.budget.units !== 0) && (
                <ChartTooltipRow>
                  <ChartSwatch color={money.ink} shape="dashed" />
                  <ChartTooltipLabel>{m.overview_planned_spending()}</ChartTooltipLabel>
                  <Amount value={p.planned.total} currency={currency} size="label" />
                </ChartTooltipRow>
              )}
              {p.previous && (
                <ChartTooltipRow>
                  <ChartSwatch color={money.muted} shape="dashed" />
                  <ChartTooltipLabel>{previousName}</ChartTooltipLabel>
                  <Amount value={p.previous.total} currency={currency} size="label" />
                </ChartTooltipRow>
              )}
              {categories.map((line) => (
                <CategoryRows
                  key={line.key}
                  line={line}
                  day={p.day}
                  currency={currency}
                  previousName={previousName}
                />
              ))}
              {end}
            </ChartTooltip>
          );
        }}
      />
      {pinned && pin && (
        <SpendingPin
          x={pin.x}
          top={pin.top}
          side={pin.x > pin.width - 240 ? "start" : "end"}
          onClear={() => {
            select(undefined);
            // the button goes with the selection: focus stays in the chart, not on the page
            frame.current?.querySelector<SVGElement>("svg[tabindex]")?.focus();
          }}
        >
          {pinned.date} · <Amount value={pinned.amount} currency={currency} size="label" />{" "}
          {pinned.label}
        </SpendingPin>
      )}
    </ChartFrame>
  );
}

/** The selected day's read-out, pinned beside its rule at the top of the plot. */
function SpendingPin({
  x,
  top,
  side,
  onClear,
  children,
}: {
  x: number;
  top: number;
  /** Which side of the rule it sits on: after it, or before it near the plot's end. */
  side: "start" | "end";
  onClear: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="absolute flex items-center gap-1 rounded-full bg-surface-raised py-0.5 pr-0.5 pl-3 whitespace-nowrap text-foreground data-[side=start]:-translate-x-full"
      data-side={side}
      // a value measured from the chart at runtime
      style={{ left: side === "end" ? x + 8 : x - 8, top }}
    >
      <span>{children}</span>
      <Button variant="quiet" size="icon-xs" aria-label={m.overview_clear_day()} onClick={onClear}>
        <XIcon />
      </Button>
    </div>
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
  previousName: string;
}) {
  const current = line.current[day - 1];
  const previous = line.previous[day - 1];
  if (!current) return null;
  return (
    <>
      <ChartTooltipRow total>
        <ChartSwatch color={line.color} />
        <ChartTooltipLabel>{line.label}</ChartTooltipLabel>
        <Amount value={current.total} currency={currency} size="label" />
      </ChartTooltipRow>
      {previous && (
        <ChartTooltipRow>
          <ChartSwatch color={line.previousColor} shape="dashed" />
          <ChartTooltipLabel>{previousName}</ChartTooltipLabel>
          <Amount value={previous.total} currency={currency} size="label" />
        </ChartTooltipRow>
      )}
    </>
  );
}

/**
 * What is free at the month's end, apart under a rule as it is a balance and not spending, then
 * the plan still to come that it counts, signed, and the rates it was converted at.
 */
function PeriodEndRows({ end, currency }: { end: PeriodEnd; currency: CurrencyInfo }) {
  const locale = useSelector(localeAtom);
  return (
    <>
      <ChartTooltipRow total>
        <ChartTooltipLabel>{m.period_end_free()}</ChartTooltipLabel>
        <Amount
          value={end.free}
          currency={currency}
          size="label"
          tone={end.free.units < 0 ? "negative" : "plain"}
        />
      </ChartTooltipRow>
      <ChartTooltipRow>
        <ChartTooltipLabel>{m.period_end_planned()}</ChartTooltipLabel>
        <Amount value={end.planned.money} currency={currency} size="label" signed />
      </ChartTooltipRow>
      {end.rates.rateDate !== null && (
        <ChartTooltipNote>
          {m.savings_rates_of({ date: formatDate(end.rates.rateDate, locale) })}
        </ChartTooltipNote>
      )}
    </>
  );
}
