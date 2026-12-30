import { useMemo } from "react";

import { ChartTooltipLabel, ChartTooltipRow } from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { eachDay, shiftDate } from "@aqmoney/core/lib/rates.ts";
import { sumMoney } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { savingsWaterfall } from "../-lib/savings.ts";
import type { SavingsInput, SavingsWaterfall } from "../-lib/savings.ts";
import { WATERFALL_KINDS } from "../-lib/view.ts";
import type { WaterfallKind } from "../-lib/view.ts";
import { spansOf, spanUnit } from "../-lib/wealth.ts";
import { WorthFigure, WorthFigures } from "./worth-figures.tsx";
import { bucketLabel, bucketPaint, bucketTone, changeLabel } from "./worth-paint.tsx";
import { StepsChart } from "./worth-steps.tsx";
import type { StepLook } from "./worth-steps.tsx";

// The savings as the same staircase as net worth. The figures under it are the steps over the whole period,
// and each opens the transactions behind it.

const PLACE: Record<WaterfallKind, StepLook["place"]> = {
  contributions: "in",
  interest: "in",
  "other-income": "in",
  withdrawals: "out",
  expenses: "out",
  archived: "rest",
  "exchange-rate": "rest",
};

/** The short name for the rates: a figure has a column, where a sheet has a line. */
const labelOf = (kind: WaterfallKind) =>
  kind === "exchange-rate" ? changeLabel[kind]() : bucketLabel[kind]();

const look = (kind: WaterfallKind): StepLook => ({
  place: PLACE[kind],
  paint: bucketPaint[kind],
  label: () => labelOf(kind),
  tone: (value) => bucketTone(kind, value),
});

const LOOK: Record<WaterfallKind, StepLook> = {
  contributions: look("contributions"),
  interest: look("interest"),
  "other-income": { ...look("other-income"), faint: true },
  withdrawals: look("withdrawals"),
  expenses: { ...look("expenses"), faint: true },
  archived: look("archived"),
  "exchange-rate": look("exchange-rate"),
};

const stepsOf = (waterfall: SavingsWaterfall) =>
  waterfall.buckets.filter((b) => b.value.units !== 0);

export function SavingsSteps({
  input,
  whole,
  startDay,
  currency,
  hidden,
  onOpen,
}: {
  input: SavingsInput;
  /** The same over the whole period. */
  whole: SavingsWaterfall;
  startDay: number;
  currency: CurrencyInfo;
  hidden: boolean;
  onOpen: (kind: WaterfallKind) => void;
}) {
  const { from, to } = input.period;
  const { unit, columns } = useMemo(() => {
    const dates = eachDay(shiftDate(from, -1), shiftDate(to, -1));
    const step = spanUnit(dates.length - 1);
    return {
      unit: step,
      columns: spansOf(dates, step, startDay).map((span) => {
        const month = savingsWaterfall({
          ...input,
          period: {
            from: shiftDate(dates[span.from] ?? from, 1),
            to: shiftDate(dates[span.to] ?? to, 1),
          },
        });
        return {
          span,
          opening: month.opening.value,
          closing: month.closing.value,
          steps: stepsOf(month),
        };
      }),
    };
  }, [input, from, to, startDay]);

  return (
    <div className="flex flex-col gap-4">
      <StepsChart
        columns={columns}
        kinds={WATERFALL_KINDS}
        look={LOOK}
        unit={unit}
        currency={currency}
        hidden={hidden}
        label={m.savings_what_changed()}
        renderAfter={({ steps }) => {
          const grown = steps.filter((s) => s.kind === "interest" || s.kind === "exchange-rate");
          const [first] = grown;
          if (!first) {
            return null;
          }
          const value = sumMoney(
            first.value.instrument,
            grown.map((s) => s.value),
          );
          return (
            <ChartTooltipRow total>
              <ChartTooltipLabel>{m.savings_growth()}</ChartTooltipLabel>
              <Amount
                value={value}
                currency={currency}
                tone={hidden ? "plain" : value.units < 0 ? "negative" : "income"}
                size="label"
                signed
                hidden={hidden}
              />
            </ChartTooltipRow>
          );
        }}
      />
      <WorthFigures>
        {stepsOf(whole).map(({ kind, value }) => (
          <WorthFigure
            key={kind}
            color={bucketPaint[kind]}
            label={labelOf(kind)}
            value={value}
            tone={bucketTone(kind, value)}
            currency={currency}
            hidden={hidden}
            signed
            onOpen={() => onOpen(kind)}
          />
        ))}
      </WorthFigures>
    </div>
  );
}
