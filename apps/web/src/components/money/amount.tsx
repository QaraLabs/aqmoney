import { useSelector } from "@tanstack/react-store";
import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";
import { cn } from "cn";

import { currencyFormat } from "@aqmoney/core/lib/device-preferences.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { formatMoneyParts, roundUnits } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo, Money } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// An amount as DESIGN.md sets it (Amounts): tabular numerals, minor units only when they are not
// zero and in the same ink, and colour only where money changes meaning. Formatting is `formatMoneyParts`, in the
// reader's Currency format; nothing here computes. Amounts never animate.

const amountVariants = cva("inline-block whitespace-nowrap tabular-nums", {
  variants: {
    // Expenses are plain ink; income gets a leading + in green; a negative balance its U+2212
    // minus in red; savings gold; a transfer between own accounts blue; a secondary figure muted.
    tone: {
      plain: "text-foreground",
      income: "text-income",
      negative: "text-negative",
      savings: "text-savings",
      transfer: "text-transfer",
      // A secondary figure beside the main one: a converted amount, a total in a header.
      muted: "text-muted-foreground",
    },
    size: {
      // the size of the text it stands in
      inherit: "",
      label: "type-label",
      body: "type-body",
      title: "type-title",
      headline: "type-headline",
      display: "type-display",
      // the one figure a phone's screen opens with
      hero: "type-hero",
      // Year Wrapped's one figure to a card
      poster: "type-poster",
    },
    // An amount that counts nowhere, as a deleted transaction's. The row says so in words too.
    struck: { true: "line-through" },
  },
  defaultVariants: { tone: "plain", size: "body" },
});

interface AmountProps
  extends Omit<React.ComponentProps<"span">, "children">, VariantProps<typeof amountVariants> {
  value: Money;
  currency: CurrencyInfo;
  /** Replaces the digits with dots, as when the reader hides their savings. The currency stays. */
  hidden?: boolean;
  /**
   * A change rather than a balance: a leading + on a gain whatever the tone, as on a contribution
   * or a delta. Income always has it.
   */
  signed?: boolean;
  /** Without minor units, where a small or large figure has no room for them. */
  whole?: boolean;
  /**
   * Leaves the currency out, where a dense grid states it once for every figure (the year's
   * budget table). The amount still is one currency's.
   */
  bare?: boolean;
}

function Amount({
  value,
  currency,
  tone,
  size,
  struck,
  hidden = false,
  signed = false,
  whole = false,
  bare = false,
  className,
  ...props
}: AmountProps) {
  // Subscribed, so a language or format switch re-renders the amount in place.
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const shown = whole ? { ...value, units: roundUnits(value.units, 0) } : value;
  const parts = formatMoneyParts(shown, currency, locale, {
    sign: tone === "income" || signed ? "always" : "negative",
    format,
  });

  if (hidden) {
    // A fixed run of dots, so a hidden amount gives away neither its size nor its sign.
    return (
      <span
        data-slot="amount"
        data-hidden=""
        className={cn(amountVariants({ tone, size, struck }), className)}
        {...props}
      >
        <span className="sr-only">{m.amount_hidden()}</span>
        <span aria-hidden>
          {parts.prefix}••••{parts.suffix}
        </span>
      </span>
    );
  }

  return (
    <span
      data-slot="amount"
      className={cn(amountVariants({ tone, size, struck }), className)}
      {...props}
    >
      {parts.sign}
      {!bare && parts.prefix}
      {parts.integer}
      {parts.fraction}
      {!bare && parts.suffix}
    </span>
  );
}

export { Amount, amountVariants };
export type { AmountProps };
