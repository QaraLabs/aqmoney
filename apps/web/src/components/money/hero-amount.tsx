import { useSelector } from "@tanstack/react-store";

import { Amount } from "#/components/money/amount.tsx";
import type { AmountProps } from "#/components/money/amount.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { currencyFormat } from "@aqmoney/core/lib/device-preferences.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { formatMoney } from "@aqmoney/core/lib/money.ts";

/** The one figure a phone's screen opens with, smaller the longer it is written, so it stays on one line. */
export function HeroAmount({
  value,
  ledger,
  ...props
}: Pick<AmountProps, "value" | "hidden" | "whole"> & { ledger: Pick<Ledger, "currencyOf"> }) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const currency = ledger.currencyOf(value.instrument);
  // read by `type-hero`
  const style: React.CSSProperties & Record<"--chars", number> = {
    "--chars": formatMoney(value, currency, locale, { format }).length,
  };
  return (
    <span style={style}>
      <Amount value={value} currency={currency} size="hero" {...props} />
    </span>
  );
}
