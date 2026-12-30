import { useSelector } from "@tanstack/react-store";

import { currencyFormat } from "@aqmoney/core/lib/device-preferences.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { formatMoney, formatMoneyParts, roundUnits } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo, Money } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";

import { AppText } from "./text.tsx";
import type { AppTextProps } from "./text.tsx";

// An amount as DESIGN.md sets it (Amounts): tabular figures, colour only where money changes meaning, and one line
// always: a figure too long for its place gets smaller, never cut.

interface AmountProps extends Omit<AppTextProps, "children"> {
  value: Money;
  currency: CurrencyInfo;
  /** Dots for the digits. The currency stays. */
  hidden?: boolean;
  /** A change rather than a balance: a leading + on a gain whatever the tone. */
  signed?: boolean;
  struck?: boolean;
}

export function Amount({
  value,
  currency,
  hidden = false,
  signed = false,
  struck = false,
  tone = "text",
  style,
  ...props
}: AmountProps) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const parts = formatMoneyParts(value, currency, locale, {
    sign: tone === "income" || signed ? "always" : "negative",
    format,
  });
  return (
    <AppText
      figures
      fit
      tone={tone}
      accessibilityLabel={hidden ? m.amount_hidden() : undefined}
      {...props}
      style={[struck && { textDecorationLine: "line-through" }, style]}
    >
      {hidden
        ? `${parts.prefix}••••${parts.suffix}`
        : `${parts.sign}${parts.prefix}${parts.integer}${parts.fraction}${parts.suffix}`}
    </AppText>
  );
}

/** Without its cents, where a figure is read at a glance. */
export const whole = (value: Money): Money => ({ ...value, units: roundUnits(value.units, 0) });

/** Formats money as text, for a sentence. */
export function useMoneyText(ledger: Pick<Ledger, "currencyOf">) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  return (value: Money) =>
    formatMoney(value, ledger.currencyOf(value.instrument), locale, { format });
}
