import { useSelector } from "@tanstack/react-store";

import { Amount } from "#/components/money/amount.tsx";
import { DeltaPill } from "#/components/money/delta-pill.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import type { CurrencyInfo, Money } from "@aqmoney/core/lib/money.ts";
import type { RateNote } from "@aqmoney/core/lib/rates.ts";

/** What a block of the page is worth at the period's end, and what the period changed. */
export function WorthHeadline({
  total,
  change,
  changeRatio = null,
  rates,
  gain,
  currency,
  hidden,
}: {
  total: Money;
  change: Money | null;
  /** The change as a share of what the period opened with; null where it says nothing. */
  changeRatio?: number | null;
  rates: RateNote;
  /** The tone of a change upwards. */
  gain: "income" | "savings";
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const tone = change && change.units < 0 ? "negative" : gain;
  return (
    <div className="flex min-h-7 flex-wrap items-center gap-3">
      <ValuedAmount
        value={total}
        rates={rates}
        currency={currency}
        tone={total.units < 0 && !hidden ? "negative" : "plain"}
        size="headline"
        hidden={hidden}
      />
      {change && (
        <DeltaPill tone={hidden ? "neutral" : tone}>
          <Amount
            value={change}
            currency={currency}
            tone={hidden ? "plain" : tone}
            size="label"
            signed
            hidden={hidden}
          />
          {!hidden && changeRatio !== null && <span>· {formatPercent(changeRatio, locale)}</span>}
        </DeltaPill>
      )}
    </div>
  );
}
