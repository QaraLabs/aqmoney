import { areaY, defineChart, lineY, rect, text } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import { chartTheme, money } from "#/components/charts/chart-theme.ts";
import {
  ChartTooltip,
  ChartTooltipLabel,
  ChartTooltipRow,
  ChartTooltipSummary,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { formatCompact } from "@aqmoney/core/lib/format-number.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { fromUnits } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo, Money } from "@aqmoney/core/lib/money.ts";
import { ACCOUNT_GROUPS, accountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { AccountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { shownAccount, shownTitle } from "@aqmoney/core/shared/api/zenmoney/joined-accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { currents, OTHER, OTHER_OWED, ownLanes, spread } from "../-lib/currents.ts";
import { lanesOf } from "../-lib/wealth.ts";
import { spanName, spanTick } from "../-lib/span-label.ts";
import type { LaneMove, Span, SpanUnit, WealthDays } from "../-lib/wealth.ts";
import { WORTH_HEIGHT } from "./worth-paint.tsx";

// Net worth as accounts side by side (DESIGN.md, Net worth): each a lane as thick as its balance, with
// a ribbon for every transfer between two of them. Into savings and between accounts is blue, out of savings
// gold, borrowed red. The lanes answer where the money is, the ribbons how it got there.

const NARROW = 620;
const GAP = 10;
/** The month names under the lanes. */
const AXIS = 28;
const TOP = 6;

type Points = ReadonlyArray<readonly [number, number]>;

/** Level at every point and bending between two at different heights. */
const bend = (points: Points) =>
  points
    .map(([x, y], i) => {
      const before = points[i - 1];
      if (!before) {
        return `${x},${y}`;
      }
      const middle = (before[0] + x) / 2;
      return `C${middle},${before[1]},${middle},${y},${x},${y}`;
    })
    .join("");
const bending = {
  line: (points: Points) => `M${bend(points)}`,
  area: (top: Points, bottom: Points) => `M${bend(top)}L${bend([...bottom].reverse())}Z`,
};

const fitted = (name: string, width: number) => {
  const most = Math.max(4, Math.floor(width / 6.9));
  return name.length > most ? `${name.slice(0, most - 1).trimEnd()}…` : name;
};

export function WorthFlow({
  days,
  spans,
  unit,
  ledger,
  currency,
  concealed,
}: {
  days: WealthDays;
  spans: ReadonlyArray<Span>;
  unit: SpanUnit;
  ledger: Ledger;
  currency: CurrencyInfo;
  /** Groups whose balances are hidden on this device: their accounts are left out. */
  concealed: ReadonlySet<AccountGroup>;
}) {
  const locale = useSelector(localeAtom);
  const { lanes, moves } = useMemo(() => {
    const shown = (id: string) => {
      const account = ledger.accountsById.get(id);
      return !account || concealed.has(accountGroup(account))
        ? null
        : shownAccount(account, ledger.joined).id;
    };
    const own = ownLanes(lanesOf(days, spans, shown).lanes, 5);
    const gathered = lanesOf(days, spans, (id) => {
      const key = shown(id);
      return key === null ? null : own(key);
    });
    const place = (key: string) => {
      const account = ledger.accountsById.get(key);
      // the everyday accounts on top, the savings on the baseline, what is owed under it
      return key === OTHER
        ? -1
        : account
          ? ["accounts", "debts", "reserves", "savings", "loans"].indexOf(accountGroup(account))
          : ACCOUNT_GROUPS.length;
    };
    const last = (values: ReadonlyArray<Money>) => values.at(-1)?.units ?? 0;
    return {
      moves: gathered.moves,
      lanes: [...gathered.lanes].sort(
        (a, b) => place(a.key) - place(b.key) || last(a.values) - last(b.values),
      ),
    };
  }, [days, spans, ledger, concealed]);

  const nameOf = useMemo(
    () => (key: string) =>
      key === OTHER
        ? m.worth_other_accounts()
        : key === OTHER_OWED
          ? m.worth_other_owed()
          : (shownTitle(key, ledger) ?? m.tx_unknown_account()),
    [ledger],
  );
  const paintOf = useMemo(() => {
    const group = (key: string) => {
      const account = ledger.accountsById.get(key);
      return account && accountGroup(account);
    };
    return ({ from, to }: LaneMove) =>
      group(from) === "loans" || from === OTHER_OWED
        ? money.negative
        : group(from) === "savings" && group(to) !== "savings"
          ? money.savings
          : money.transfer;
  }, [ledger]);

  const definition = useMemo(() => {
    const height = WORTH_HEIGHT - AXIS - TOP;
    const { shapes, ribbons } = currents({ lanes, moves, height, gap: GAP });
    return defineChart(
      ({ width }) => {
        const narrow = width < NARROW;
        const left = narrow ? 0 : 140;
        const right = narrow ? 0 : 140;
        const slot = (width - left - right) / Math.max(spans.length, 1);
        const at = (span: number, share: number) => left + slot * (span + share);
        const months = spans.map((span, i) => ({
          key: span.key,
          span,
          i,
          x: at(i, 0.5),
          x1: at(i, 0),
          x2: at(i, 1),
          top: TOP,
          bottom: TOP + height,
          label: TOP + height + 18,
        }));
        const every = Math.ceil(34 / slot);
        const labels = (end: "first" | "last") => {
          const listed = shapes
            .flatMap((shape) => {
              const edge = end === "first" ? shape.edges[0] : shape.edges.at(-1);
              const value = lanes
                .find((l) => l.key === shape.key)
                ?.values.at(end === "first" ? 0 : -1);
              const size = edge ? edge.bottom - edge.top : 0;
              return edge && value && size >= (narrow ? 18 : 1)
                ? [{ key: shape.key, y: TOP + (edge.top + edge.bottom) / 2, value }]
                : [];
            })
            .sort((a, b) => a.y - b.y);
          const ys = spread(
            listed.map((l) => l.y),
            narrow ? 0 : 32,
            TOP + height - 8,
          );
          return listed.map((l, i) => ({ ...l, y: ys[i] ?? l.y }));
        };
        const starts = labels("first");
        // on a phone the names lie on the lanes, once each: at the start, clear of the last month's ribbons
        const ends = labels("last").filter((l) => !narrow || !starts.some((s) => s.key === l.key));
        return {
          marks: [
            ...shapes.map((shape) =>
              decorative(
                areaY(
                  shape.edges.flatMap((edge, i) => {
                    const y = { top: TOP + edge.top, bottom: TOP + edge.bottom };
                    return [
                      ...(i === 0 ? [{ x: left, ...y }] : [{ x: at(i - 1, 0.82), ...y }]),
                      i === spans.length ? { x: width - right, ...y } : { x: at(i, 0.18), ...y },
                    ];
                  }),
                  {
                    id: `lane-${shape.key}`,
                    x: "x",
                    y1: "bottom",
                    y2: "top",
                    curve: bending,
                    fill: shape.owed ? money.negative : money.ink,
                    fillOpacity: shape.owed ? 0.35 : 0.14,
                  },
                ),
              ),
            ),
            ...ribbons.map((ribbon) =>
              decorative(
                lineY(
                  [
                    { x: at(ribbon.move.span, 0.08), y: TOP + ribbon.from },
                    { x: at(ribbon.move.span, 0.92), y: TOP + ribbon.to },
                  ],
                  {
                    id: `move-${ribbon.key}`,
                    x: "x",
                    y: "y",
                    curve: bending,
                    stroke: paintOf(ribbon.move),
                    strokeWidth: Math.max(ribbon.thickness, 1.5),
                    strokeOpacity: 0.75,
                    lineCap: "butt",
                  },
                ),
              ),
            ),
            rect(months, {
              id: "months",
              x: "x",
              x1: "x1",
              x2: "x2",
              y1: "top",
              y2: "bottom",
              key: "key",
              fill: money.ink,
              fillOpacity: 0,
              inset: 0,
              radius: 6,
              states: [{ when: { focus: "primary" }, style: { fillOpacity: 0.06 } }],
            }),
            decorative(
              text(
                months.filter((_, i) => i % every === 0),
                {
                  id: "month-names",
                  x: "x",
                  y: "label",
                  text: (month) => spanTick(month.span, unit, locale),
                  key: "key",
                  anchor: "middle",
                  fill: "var(--on-surface-faint)",
                  fontSize: 12,
                },
              ),
            ),
            ...(["name", "value"] as const).flatMap((line) => {
              const style = {
                fill: line === "name" ? money.ink : money.muted,
                fontSize: line === "name" ? 13 : 12,
                text: (l: { key: string; value: Money }) =>
                  line === "name"
                    ? fitted(nameOf(l.key), narrow ? 160 : 128)
                    : formatCompact(Number(fromUnits(l.value.units).toPrecision(3)), locale),
                key: "key" as const,
                y: "y" as const,
                dy: narrow ? 0 : line === "name" ? -7 : 9,
              };
              return [
                ...(narrow && line === "value"
                  ? []
                  : [
                      decorative(
                        text(ends, {
                          ...style,
                          id: `end-${line}`,
                          x: () => (narrow ? width - 8 : width - right + 12),
                          anchor: narrow ? "end" : "start",
                        }),
                      ),
                    ]),
                ...(narrow && line === "value"
                  ? []
                  : [
                      decorative(
                        text(starts, {
                          ...style,
                          id: `start-${line}`,
                          x: () => (narrow ? 8 : left - 12),
                          anchor: narrow ? "start" : "end",
                        }),
                      ),
                    ]),
              ];
            }),
          ],
          // laid out in pixels, from the top left
          scales: {
            x: { scale: scaleLinear().domain([0, width]) },
            y: { scale: scaleLinear().domain([WORTH_HEIGHT, 0]) },
          },
          guides: false,
          margin: 0,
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
  }, [lanes, moves, spans, unit, nameOf, paintOf, locale]);

  return (
    <ChartFrame>
      <Chart
        definition={definition}
        height={WORTH_HEIGHT}
        initialWidth={900}
        ariaLabel={m.worth_flow_label()}
        renderTooltipBody={({ points }) => {
          const month = points[0]?.datum;
          if (!month) {
            return null;
          }
          const moved = moves
            .filter((move) => move.span === month.i)
            .sort((a, b) => b.value.units - a.value.units)
            .slice(0, 6);
          return (
            <ChartTooltip>
              <ChartTooltipTitle>{spanName(month.span, unit, locale)}</ChartTooltipTitle>
              <ChartTooltipSummary>
                {lanes.map((lane) => {
                  const value = lane.values[month.i + 1];
                  return (
                    value &&
                    value.units !== 0 && (
                      <ChartTooltipRow key={lane.key}>
                        <ChartTooltipLabel>{nameOf(lane.key)}</ChartTooltipLabel>
                        <Amount
                          value={value}
                          currency={currency}
                          tone={value.units < 0 ? "negative" : "plain"}
                          size="label"
                        />
                      </ChartTooltipRow>
                    )
                  );
                })}
              </ChartTooltipSummary>
              {moved.map((move) => (
                <ChartTooltipRow key={`${move.from}|${move.to}`}>
                  <ChartSwatch color={paintOf(move)} shape="block" />
                  <ChartTooltipLabel>
                    {m.worth_move({ from: nameOf(move.from), to: nameOf(move.to) })}
                  </ChartTooltipLabel>
                  <Amount value={move.value} currency={currency} size="label" />
                </ChartTooltipRow>
              ))}
            </ChartTooltip>
          );
        }}
      />
    </ChartFrame>
  );
}
