import { useSelector } from "@tanstack/react-store";

import { Amount } from "#/components/money/amount.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Slider } from "#/components/ui/slider.tsx";
import { currencyFormat } from "@aqmoney/core/lib/device-preferences.ts";
import { formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { formatMoney, fromUnits, toUnits } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo, Money } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { niceStep } from "../-lib/view.ts";

// The two figures a projection stands on (DESIGN.md, Projections), each on a slider: what is left each
// month and what the savings earn. They start from the reader's plan and the deposits' rates, or from the past
// year without a plan, which the line under each states, and Reset goes back to it.

export interface LeftRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
  /** An amount as the slider can hold it. */
  readonly fit: (left: Money) => Money;
}

/** From spending a usual month's worth more than comes in, to keeping twice that. */
export function leftRange(average: Money, living: Money): LeftRange {
  const size = Math.max(Math.abs(fromUnits(average.units)), fromUnits(living.units), 1);
  const step = niceStep(size);
  const [min, max] = [-Math.ceil(size / step) * step, Math.ceil((size * 2) / step) * step];
  return {
    min,
    max,
    step,
    fit: (left) => {
      const steps = Math.round(fromUnits(left.units) / step) * step;
      return { ...left, units: toUnits(Math.min(Math.max(steps, min), max)) };
    },
  };
}

const LEAST_GROWTH_TOP = 20;

export function Assumptions({
  left,
  average,
  averageOf,
  range,
  changedLeft,
  onLeft,
  growth,
  usualGrowth,
  hasSavings,
  byRates,
  changedGrowth,
  onGrowth,
  currency,
  hidden,
}: {
  left: Money;
  average: Money;
  /** How many past months the average is of; null for the average of the plan. */
  averageOf: number | null;
  range: LeftRange;
  /** The reader moved it away from the average. */
  changedLeft: boolean;
  /** Null goes back to the average. */
  onLeft: (left: Money | null) => void;
  growth: number;
  usualGrowth: number;
  hasSavings: boolean;
  /** `usualGrowth` comes from the deposits' rates and not from the past year. */
  byRates: boolean;
  changedGrowth: boolean;
  onGrowth: (growth: number | null) => void;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const text = (value: Money) =>
    hidden ? m.amount_hidden() : formatMoney(value, currency, locale, { format });
  const rate = (share: number) => formatPercent(share, locale, 1);
  return (
    <div className="grid gap-x-12 gap-y-6 sm:grid-cols-2">
      <Assumption
        label={m.projection_left()}
        value={
          <Amount
            value={left}
            currency={currency}
            tone={left.units < 0 && !hidden ? "negative" : "plain"}
            size="title"
            hidden={hidden}
          />
        }
        note={
          hidden
            ? undefined
            : averageOf === null
              ? m.projection_left_plan({ amount: text(average) })
              : m.projection_left_past({
                  months: m.projection_months({ count: averageOf }),
                  amount: text(average),
                })
        }
        changed={changedLeft}
        onReset={() => onLeft(null)}
      >
        <Slider
          aria-label={m.projection_left()}
          valueText={text(left)}
          min={range.min}
          max={range.max}
          step={range.step}
          value={fromUnits(left.units)}
          onValueChange={(next) => onLeft({ ...left, units: toUnits(next) })}
        />
      </Assumption>
      {hasSavings && (
        <Assumption
          label={m.projection_growth()}
          value={<span className="type-title tabular-nums">{rate(growth)}</span>}
          note={(byRates ? m.projection_growth_rates : m.projection_growth_past)({
            rate: rate(usualGrowth),
          })}
          changed={changedGrowth}
          onReset={() => onGrowth(null)}
        >
          <Slider
            aria-label={m.projection_growth()}
            valueText={rate(growth)}
            min={0}
            max={Math.max(LEAST_GROWTH_TOP, Math.ceil(usualGrowth * 100))}
            step={0.5}
            value={growth * 100}
            onValueChange={(next) => onGrowth(next / 100)}
          />
        </Assumption>
      )}
    </div>
  );
}

function Assumption({
  label,
  value,
  note,
  changed,
  onReset,
  children,
}: {
  label: string;
  value: React.ReactNode;
  note: string | undefined;
  changed: boolean;
  onReset: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-muted-foreground">{label}</span>
        {value}
      </div>
      {children}
      <div className="-mt-1.5 flex min-h-control-sm items-center justify-between gap-4">
        <span className="type-label font-normal text-muted-foreground">{note}</span>
        {changed && (
          <Button variant="quiet" size="sm" className="-mr-3" onClick={onReset}>
            {m.arrange_reset()}
          </Button>
        )}
      </div>
    </div>
  );
}
