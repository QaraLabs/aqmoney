import {
  areaY,
  crosshair,
  defineChart,
  dot,
  lineY,
  stackRowsY,
  whenFocused,
} from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scaleUtc } from "@tanstack/charts/scales/time";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import {
  AREA_OPACITY,
  chartTheme,
  crosshairRule,
  focusRing,
  grid,
  LINE_WIDTH,
  money,
  neutral,
  plotMargin,
  tickLabels,
} from "#/components/charts/chart-theme.ts";
import {
  ChartTooltip,
  ChartTooltipLabel,
  ChartTooltipNote,
  ChartTooltipRow,
  ChartTooltipSummary,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { formatDate } from "#/lib/format-date.ts";
import { formatAxisDate, formatCompact } from "#/lib/format-number.ts";
import { localeAtom } from "#/lib/locale.ts";
import { fromUnits, subtractMoney } from "#/lib/money.ts";
import type { CurrencyInfo, Money } from "#/lib/money.ts";
import { dayNumber } from "#/lib/rates.ts";
import { m } from "#/shared/i18n/messages.js";

import type { SavingsPoint, SavingsSeries } from "../-lib/savings.ts";
import type { GrowthView } from "../-lib/view.ts";

// The growth chart (DESIGN.md, Net worth 2): the value of the savings over the period as a line in
// the savings colour, over a dashed line of what was put in. The flat fill between them is growth
// nobody deposited: interest and exchange-rate change. Split by account or by currency, the value
// becomes a stack of neutral areas under the same two lines. Hover reads out the day: every
// account (or currency), the total and the contributions so far, and the rates used. A point
// valued at today's rate, for want of a historical one, carries a small mark.

/** A legend chip's series: the two lines, the growth fill, or one part of a stack. */
export type GrowthSeries = "value" | "contributed" | "growth" | `part:${string}`;

interface GrowthRow {
  readonly key: string;
  readonly date: Date;
  readonly total: number;
  readonly contributed: number;
  readonly point: SavingsPoint;
}

interface PartRow {
  readonly key: string;
  readonly date: Date;
  readonly part: string;
  readonly value: number;
}

/** Chart dates are UTC midnights of the calendar days, so the UTC time scale spaces them by days. */
const chartDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

export interface GrowthPart {
  readonly id: string;
  readonly label: string;
  readonly color: string;
}

/** The stack's parts for a view, largest closing value first, each with its neutral step. */
export function growthParts(
  series: SavingsSeries,
  view: GrowthView,
  currencyOf: (id: number) => CurrencyInfo,
  showArchived: boolean,
  archivedLabel: string,
): Array<GrowthPart> {
  if (view === "account") {
    return series.accounts.flatMap((a, i) =>
      showArchived || !a.archive
        ? [{ id: a.id, label: accountTitle(a, archivedLabel), color: neutral(i) }]
        : [],
    );
  }
  if (view === "currency") {
    return series.currencies.map((c, i) => ({
      id: String(c),
      label: currencyOf(c).shortTitle,
      color: neutral(i),
    }));
  }
  return [];
}

const accountTitle = (account: SavingsSeries["accounts"][number], archivedLabel: string) =>
  account.archive ? `${account.title} · ${archivedLabel}` : account.title;

const partValue = (point: SavingsPoint, view: GrowthView, id: string): Money | undefined =>
  view === "account" ? point.byAccount.get(id) : point.byCurrency.get(Number(id));

export function GrowthChart({
  series,
  view,
  parts,
  shown,
  showArchived,
  currency,
  hidden,
  account,
}: {
  series: SavingsSeries;
  view: GrowthView;
  parts: ReadonlyArray<GrowthPart>;
  /** The series the legend leaves on. */
  shown: ReadonlySet<GrowthSeries>;
  showArchived: boolean;
  currency: CurrencyInfo;
  /** Savings are hidden: axis labels and every figure become dots. */
  hidden: boolean;
  /** The series is this one account's, in its sheet: a lower chart that reads its value alone. */
  account?: string;
}) {
  const locale = useSelector(localeAtom);
  const rows = useMemo(
    (): Array<GrowthRow> =>
      series.points.map((point) => ({
        key: point.date,
        date: chartDate(point.date),
        total: fromUnits(point.total.units),
        contributed: fromUnits(point.contributed.units),
        point,
      })),
    [series],
  );

  const names = new Map(
    series.accounts.flatMap((a) =>
      showArchived || !a.archive ? [[a.id, accountTitle(a, m.accounts_archived())]] : [],
    ),
  );
  const definition = useMemo(() => {
    const first = series.points[0]?.date;
    const last = series.points.at(-1)?.date;
    const span = first && last ? dayNumber(last) - dayNumber(first) : 0;
    const visibleParts = parts.filter((p) => shown.has(`part:${p.id}`));
    const partRows = visibleParts.flatMap((p) =>
      rows.map((row): PartRow => {
        const value = partValue(row.point, view, p.id);
        return {
          key: `${p.id}:${row.key}`,
          date: row.date,
          part: p.id,
          value: value ? fromUnits(value.units) : 0,
        };
      }),
    );
    // stacked once here, so the parts' upper edges can be drawn as lines over the areas
    const stacked = stackRowsY(partRows, { x: "date", y: "value", z: "part" });
    const colorOf = new Map(parts.map((p) => [p.id, p.color]));
    const current = rows.filter((r) => r.point.rates.currentRate);

    return defineChart({
      marks: [
        crosshair({ x: crosshairRule, y: false }),
        ...(view === "total" && shown.has("growth")
          ? [
              decorative(
                areaY(rows, {
                  x: "date",
                  y1: "contributed",
                  y2: "total",
                  fill: money.savings,
                  fillOpacity: AREA_OPACITY,
                }),
              ),
            ]
          : []),
        ...(view !== "total"
          ? [
              decorative(
                areaY(stacked, {
                  x: "date",
                  y1: "y1",
                  y2: "y2",
                  z: "part",
                  fill: (d) => colorOf.get(d.part) ?? neutral(0),
                  fillOpacity: 0.28,
                }),
              ),
              decorative(
                lineY(stacked, {
                  x: "date",
                  y: "y2",
                  z: "part",
                  stroke: (d) => colorOf.get(d.part) ?? neutral(0),
                  strokeWidth: 1,
                }),
              ),
            ]
          : []),
        ...(shown.has("contributed")
          ? [
              decorative(
                lineY(rows, {
                  x: "date",
                  y: "contributed",
                  stroke: money.muted,
                  strokeWidth: 1.5,
                  strokeDasharray: "4 4",
                }),
              ),
              whenFocused(
                dot(rows, {
                  x: "date",
                  y: "contributed",
                  r: 3.5,
                  fill: "var(--card)",
                  stroke: money.muted,
                  strokeWidth: 2,
                }),
                { match: "x" },
              ),
            ]
          : []),
        // the value line owns the hover; hidden from the legend it stays as an unpainted guide
        lineY(rows, {
          id: "value",
          x: "date",
          y: "total",
          key: "key",
          stroke: money.savings,
          strokeWidth: LINE_WIDTH,
          strokeOpacity: shown.has("value") ? 1 : 0,
        }),
        ...(shown.has("value") && current.length > 0
          ? [
              decorative(
                dot(current, {
                  x: "date",
                  y: "total",
                  r: 2.5,
                  fill: "var(--card)",
                  stroke: money.muted,
                  strokeWidth: 1.5,
                }),
              ),
            ]
          : []),
      ],
      scales: {
        x: {
          scale: scaleUtc,
          axis: {
            line: false,
            ticks: {
              size: 0,
              format: (value: Date) => formatAxisDate(value, locale, span > 75 ? "month" : "day"),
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
              format: (value: number) => (hidden ? "•••" : formatCompact(value, locale)),
            },
            tickLabels,
          },
        },
      },
      margin: plotMargin,
      theme: chartTheme,
      focus: "nearest-x",
      maxFocusDistance: Number.POSITIVE_INFINITY,
      focusRing: { ...focusRing, stroke: money.savings },
      tooltip: {
        use: tooltip,
        portal,
        anchor: { x: "value", y: "plot-top" },
        placement: ["bottom-right", "bottom-left"],
        offset: 16,
      },
    });
  }, [rows, series, view, parts, shown, hidden, locale]);

  const first = series.points[0];
  const last = series.points.at(-1);
  return (
    <ChartFrame>
      <Chart
        definition={definition}
        height={account === undefined ? 300 : 180}
        initialWidth={account === undefined ? 900 : 372}
        ariaLabel={
          account === undefined
            ? m.savings_growth_label({ currency: currency.shortTitle })
            : m.savings_account_label({ account, currency: currency.shortTitle })
        }
        ariaDescription={
          first && last && account === undefined
            ? m.savings_growth_description({
                from: formatDate(first.date, locale),
                to: formatDate(last.date, locale),
              })
            : undefined
        }
        renderTooltipBody={({ points }) => {
          const datum = points[0]?.datum;
          if (!datum || !("point" in datum)) {
            return null;
          }
          return (
            <GrowthTooltip
              point={datum.point}
              view={view}
              parts={parts}
              names={names}
              currency={currency}
              hidden={hidden}
              alone={account !== undefined}
            />
          );
        }}
      />
    </ChartFrame>
  );
}

function GrowthTooltip({
  point,
  view,
  parts,
  names,
  currency,
  hidden,
  alone,
}: {
  point: SavingsPoint;
  view: GrowthView;
  parts: ReadonlyArray<GrowthPart>;
  /** Account titles by id, for the total view's rows. */
  names: ReadonlyMap<string, string>;
  currency: CurrencyInfo;
  hidden: boolean;
  /** One account's value, with nothing to break it into. */
  alone: boolean;
}) {
  const locale = useSelector(localeAtom);
  const growth = subtractMoney(point.total, point.contributed);
  // the total view still names every account, without swatches: it draws no part of its own
  const lines = alone
    ? []
    : view === "total"
      ? [...point.byAccount].flatMap(([id, value]) =>
          names.has(id) ? { id, value, color: undefined } : [],
        )
      : parts.map((p) => ({ id: p.id, value: partValue(point, view, p.id), color: p.color }));
  const labelOf = new Map([...names, ...parts.map((p): [string, string] => [p.id, p.label])]);
  return (
    <ChartTooltip>
      <ChartTooltipTitle>{formatDate(point.date, locale)}</ChartTooltipTitle>
      <ChartTooltipSummary>
        <ChartTooltipRow>
          <ChartSwatch color={money.savings} />
          <ChartTooltipLabel>
            {alone ? m.savings_account_value() : m.savings_total()}
          </ChartTooltipLabel>
          <Amount value={point.total} currency={currency} size="label" hidden={hidden} />
        </ChartTooltipRow>
        {!alone && (
          <>
            <ChartTooltipRow>
              <ChartSwatch color={money.muted} shape="dashed" />
              <ChartTooltipLabel>{m.savings_contributed()}</ChartTooltipLabel>
              <Amount value={point.contributed} currency={currency} size="label" hidden={hidden} />
            </ChartTooltipRow>
            <ChartTooltipRow>
              <ChartSwatch color={money.savings} shape="block" className="opacity-40" />
              <ChartTooltipLabel>{m.savings_growth()}</ChartTooltipLabel>
              <Amount
                value={growth}
                currency={currency}
                size="label"
                tone={growth.units < 0 ? "plain" : "income"}
                signed
                hidden={hidden}
              />
            </ChartTooltipRow>
          </>
        )}
      </ChartTooltipSummary>
      {lines.map(
        (line) =>
          line.value && (
            <ChartTooltipRow key={line.id}>
              {line.color && <ChartSwatch color={line.color} shape="block" />}
              <ChartTooltipLabel>{labelOf.get(line.id) ?? line.id}</ChartTooltipLabel>
              <Amount value={line.value} currency={currency} size="label" hidden={hidden} />
            </ChartTooltipRow>
          ),
      )}
      {point.rates.rateDate !== null && (
        <ChartTooltipNote>
          {point.rates.currentRate
            ? m.savings_rates_current({ date: formatDate(point.rates.rateDate, locale) })
            : m.savings_rates_of({ date: formatDate(point.rates.rateDate, locale) })}
        </ChartTooltipNote>
      )}
    </ChartTooltip>
  );
}
