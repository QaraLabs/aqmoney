import { useSelector } from "@tanstack/react-store";

import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { formatDate } from "@aqmoney/core/lib/format-date.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import type { RateNote } from "@aqmoney/core/lib/rates.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Amount } from "./amount.tsx";
import type { AmountProps } from "./amount.tsx";

// A figure valued at the rates of its own day (Savings, Analytics), with the rates it used on
// hover or focus (DESIGN.md, Principles 1): the date of the oldest rate, and a warning when some
// part fell back to today's rate for want of a historical one. A figure that converted nothing is
// a plain Amount.

interface ValuedAmountProps extends AmountProps {
  rates: RateNote;
}

function ValuedAmount({ rates, ...props }: ValuedAmountProps) {
  const locale = useSelector(localeAtom);
  if (rates.rateDate === null || props.hidden) {
    return <Amount {...props} />;
  }
  const date = formatDate(rates.rateDate, locale);
  return (
    <Tooltip>
      <TooltipTrigger render={<Amount {...props} tabIndex={0} />} />
      <TooltipContent>
        {rates.currentRate
          ? m.valued_current({ currency: props.currency.shortTitle, date })
          : m.valued_at({ currency: props.currency.shortTitle, date })}
      </TooltipContent>
    </Tooltip>
  );
}

export { ValuedAmount };
