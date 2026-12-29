import { barY, defineChart, ruleY } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { waterfall } from "@tanstack/charts/transform/waterfall";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";

import { ArchivedToggle } from "#/components/archived-toggle.tsx";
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
  ChartTooltipNote,
  ChartTooltipRow,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { formatDate, formatShortDate } from "#/lib/format-date.ts";
import { formatCompact } from "#/lib/format-number.ts";
import { localeAtom } from "#/lib/locale.ts";
import { fromUnits } from "#/lib/money.ts";
import type { CurrencyInfo, Money } from "#/lib/money.ts";
import type { RateNote } from "#/lib/rates.ts";
import { m } from "#/shared/i18n/messages.js";
import type { Locale } from "#/shared/i18n/runtime.js";

import type { SavingsWaterfall } from "../-lib/savings.ts";
import type { WaterfallKind } from "../-lib/view.ts";

// What changed (DESIGN.md, Net worth 3): a waterfall from the opening to the closing balance through
// what moved it, and the same steps as a list with exact figures. Each step is a button that opens
// the transactions behind it; the bars do the same on click or Enter. A step that is zero and has
// nothing behind it is left out, so the list stays short and still adds up.

type Step = "opening" | WaterfallKind | "closing";

export const bucketLabel = (kind: WaterfallKind): string =>
  ({
    contributions: m.savings_bucket_contributions(),
    withdrawals: m.savings_bucket_withdrawals(),
    interest: m.savings_bucket_interest(),
    expenses: m.savings_bucket_expenses(),
    "other-income": m.savings_bucket_other_income(),
    archived: m.savings_bucket_archived(),
    "exchange-rate": m.savings_bucket_exchange_rate(),
  })[kind];

/** The short name under a bar. */
const barLabel = (step: Step, locale: Locale): string =>
  ({
    opening: m.savings_bar_opening({}, { locale }),
    contributions: m.savings_bar_contributions({}, { locale }),
    withdrawals: m.savings_bar_withdrawals({}, { locale }),
    interest: m.savings_bar_interest({}, { locale }),
    expenses: m.savings_bar_expenses({}, { locale }),
    "other-income": m.savings_bar_other_income({}, { locale }),
    archived: m.savings_bar_archived({}, { locale }),
    "exchange-rate": m.savings_bar_exchange_rate({}, { locale }),
    closing: m.savings_bar_closing({}, { locale }),
  })[step];

/** Each step's paint: the balances neutral, money in by its meaning, money out plain ink. */
export const stepColor: Record<Step, string> = {
  opening: "var(--chart-3)",
  contributions: money.transfer,
  withdrawals: "var(--chart-2)",
  interest: money.income,
  expenses: "var(--chart-2)",
  "other-income": money.income,
  archived: "var(--chart-2)",
  "exchange-rate": money.transfer,
  closing: "var(--chart-3)",
};

const tone = (kind: WaterfallKind, value: Money) =>
  value.units < 0 ? "plain" : kind === "contributions" ? "transfer" : "income";

interface Bar {
  readonly step: Step;
  readonly label: string;
  readonly value: Money;
  readonly start: number;
  readonly end: number;
  readonly count: number;
  readonly rates: RateNote;
}

export function WhatChanged({
  waterfall: data,
  currency,
  hidden,
  onOpen,
}: {
  waterfall: SavingsWaterfall;
  currency: CurrencyInfo;
  hidden: boolean;
  onOpen: (kind: WaterfallKind) => void;
}) {
  const locale = useSelector(localeAtom);
  const [showArchived, setShowArchived] = useState(false);
  const buckets = useMemo(
    () => data.buckets.filter((b) => b.value.units !== 0 || b.transactionIds.length > 0),
    [data.buckets],
  );

  const bars = useMemo((): Array<Bar> => {
    const steps = [
      { step: "opening" as Step, money: data.opening.value, count: 0, rates: data.opening.rates },
      ...buckets.map((b) => ({
        step: b.kind as Step,
        money: b.value,
        count: b.transactionIds.length,
        rates: b.rates,
      })),
    ];
    // the library lays the steps end to end and closes them with the total
    return (
      waterfall(
        steps.map((s) => ({ ...s, amount: fromUnits(s.money.units) })),
        { value: "amount", total: true },
      )
        // Keep the adjustment in the running balance even when its bar is folded.
        .filter((row) => showArchived || row.kind === "total" || row.step !== "archived")
        .map((row) =>
          row.kind === "total"
            ? {
                step: "closing",
                label: barLabel("closing", locale),
                value: data.closing.value,
                start: 0,
                end: row.end,
                count: 0,
                rates: data.closing.rates,
              }
            : {
                step: row.step,
                label: barLabel(row.step, locale),
                value: row.money,
                start: row.start,
                end: row.end,
                count: row.count,
                rates: row.rates,
              },
        )
    );
  }, [data, buckets, showArchived, locale]);

  const definition = useMemo(
    () =>
      defineChart({
        marks: [
          barY(bars, {
            x: "label",
            y1: "start",
            y2: "end",
            key: "step",
            fill: (bar) => stepColor[bar.step],
            radius: 4,
            states: [{ when: { focus: "unmatched" }, style: { opacity: 0.55 } }],
          }),
          ruleY([0], { stroke: "var(--outline)" }),
        ],
        scales: {
          x: {
            scale: () => scaleBand<string>().padding(0.28),
            axis: { line: false, ticks: { size: 0 }, tickLabels },
          },
          y: {
            scale: scaleLinear,
            nice: true,
            grid,
            axis: {
              line: false,
              ticks: {
                size: 0,
                count: 4,
                format: (value: number) => (hidden ? "•••" : formatCompact(value, locale)),
              },
              tickLabels,
            },
          },
        },
        margin: plotMargin,
        theme: chartTheme,
        focusRing: false,
        tooltip: { use: tooltip, portal, anchor: "point", placement: ["top", "bottom"] },
      }),
    [bars, hidden, locale],
  );

  const range = `${formatDate(data.opening.date, locale)} – ${formatDate(data.closing.date, locale)}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.savings_what_changed()}</CardTitle>
      </CardHeader>
      {/* the steps beside the chart where there is room, under it where there is not */}
      <CardContent className="@container">
        <div className="grid gap-x-12 gap-y-4 @3xl:grid-cols-2">
          <ChartFrame>
            <Chart
              definition={definition}
              height={300}
              initialWidth={560}
              ariaLabel={m.savings_waterfall_label({ range })}
              onSelect={(point) => {
                const step = point?.datum.step;
                if (step && step !== "opening" && step !== "closing") {
                  onOpen(step);
                }
              }}
              renderTooltipBody={({ points }) => {
                const bar = points[0]?.datum;
                if (!bar) {
                  return null;
                }
                return (
                  <ChartTooltip>
                    <ChartTooltipTitle>
                      {bar.step === "opening" || bar.step === "closing"
                        ? formatDate(
                            bar.step === "opening" ? data.opening.date : data.closing.date,
                            locale,
                          )
                        : bucketLabel(bar.step)}
                    </ChartTooltipTitle>
                    <ChartTooltipRow>
                      <ChartSwatch color={stepColor[bar.step]} shape="block" />
                      <ChartTooltipLabel>{barLabel(bar.step, locale)}</ChartTooltipLabel>
                      <Amount
                        value={bar.value}
                        currency={currency}
                        size="label"
                        tone={
                          bar.step === "opening" || bar.step === "closing"
                            ? "plain"
                            : tone(bar.step, bar.value)
                        }
                        signed={bar.step !== "opening" && bar.step !== "closing"}
                        hidden={hidden}
                      />
                    </ChartTooltipRow>
                    {bar.count > 0 && (
                      <ChartTooltipNote>
                        {m.savings_transactions_count({ count: bar.count })}
                      </ChartTooltipNote>
                    )}
                  </ChartTooltip>
                );
              }}
            />
          </ChartFrame>
          <div>
            <div className="-mx-3 flex flex-col">
              <StepRow
                label={m.savings_opening({ date: formatShortDate(data.opening.date, locale) })}
                value={data.opening.value}
                rates={data.opening.rates}
                currency={currency}
                hidden={hidden}
                strong
              />
              {buckets
                .filter((b) => showArchived || b.kind !== "archived")
                .map((b) => (
                  <StepRow
                    key={b.kind}
                    label={bucketLabel(b.kind)}
                    color={stepColor[b.kind]}
                    detail={
                      b.transactionIds.length > 0
                        ? m.savings_transactions_count({ count: b.transactionIds.length })
                        : undefined
                    }
                    value={b.value}
                    rates={b.rates}
                    tone={tone(b.kind, b.value)}
                    currency={currency}
                    hidden={hidden}
                    onClick={() => onOpen(b.kind)}
                  />
                ))}
              <StepRow
                label={m.savings_closing({ date: formatShortDate(data.closing.date, locale) })}
                value={data.closing.value}
                rates={data.closing.rates}
                currency={currency}
                hidden={hidden}
                strong
              />
            </div>
            {buckets.some((b) => b.kind === "archived") && (
              <div className="-ml-3 pt-2 sm:-ml-3.5">
                <ArchivedToggle open={showArchived} onChange={setShowArchived} />
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function StepRow({
  label,
  detail,
  color,
  value,
  rates,
  tone: amountTone = "plain",
  currency,
  hidden,
  strong = false,
  onClick,
}: {
  label: string;
  detail?: string;
  color?: string;
  value: Money;
  rates: RateNote;
  tone?: "plain" | "income" | "transfer";
  currency: CurrencyInfo;
  hidden: boolean;
  strong?: boolean;
  onClick?: () => void;
}) {
  return (
    <Row
      density="compact"
      render={onClick ? <button type="button" onClick={onClick} /> : undefined}
      className={strong ? "font-semibold" : undefined}
    >
      {color && <ChartSwatch color={color} shape="block" />}
      <RowContent>
        <RowTitle className={strong ? "font-semibold" : undefined}>{label}</RowTitle>
        {detail && <RowDescription>{detail}</RowDescription>}
      </RowContent>
      <RowTrailing>
        <ValuedAmount
          value={value}
          rates={rates}
          currency={currency}
          tone={amountTone}
          hidden={hidden}
          signed={!strong}
          className={strong ? "font-semibold" : undefined}
        />
      </RowTrailing>
    </Row>
  );
}
