import { numberLocale } from "#/lib/intl.ts";
import { useSelector } from "@tanstack/react-store";

import { Amount } from "#/components/money/amount.tsx";
import {
  Stat,
  StatFact,
  StatFactLabel,
  StatFacts,
  StatFactValue,
  StatLabel,
  StatValue,
} from "#/components/stat.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { formatDate, formatMonthInText } from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import type { CurrencyInfo } from "#/lib/money.ts";
import { m } from "#/shared/i18n/messages.js";

import { runwayFigure, type Runway } from "../-lib/runway.ts";

// Runway beside net worth (DESIGN.md, Trends): the months the money in reach would last with no
// income, with its two inputs and where they come from on hover or focus. Hidden while the cards
// and accounts or the savings are, as the figure and the expenses would give the balance away.

export function RunwayStat({
  runway,
  currency,
  hidden,
}: {
  runway: Runway;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const count = runwayFigure(runway.months);
  const shown = new Intl.NumberFormat(numberLocale(locale), { maximumFractionDigits: 1 }).format(
    count,
  );
  const span =
    runway.first === runway.last
      ? formatMonthInText(runway.first, locale)
      : `${formatMonthInText(runway.first, locale)} – ${formatMonthInText(runway.last, locale)}`;
  const figure = m.trends_runway_months({ count, shown: hidden ? "••" : shown });

  return (
    <Stat>
      <StatLabel>{m.trends_runway_label()}</StatLabel>
      {hidden ? (
        <StatValue>
          <span className="sr-only">{m.amount_hidden()}</span>
          <span aria-hidden>{figure}</span>
        </StatValue>
      ) : (
        <Tooltip>
          <TooltipTrigger render={<StatValue tabIndex={0} />}>{figure}</TooltipTrigger>
          <TooltipContent variant="card">
            <StatFacts className="pt-0">
              <StatFact>
                <StatFactLabel>{m.trends_runway_reachable()}</StatFactLabel>
                <StatFactValue>
                  <Amount value={runway.reachable.money} currency={currency} size="label" />
                </StatFactValue>
              </StatFact>
              <StatFact>
                <StatFactLabel>{m.trends_runway_expenses()}</StatFactLabel>
                <StatFactValue>
                  <Amount value={runway.expenses} currency={currency} size="label" />
                </StatFactValue>
              </StatFact>
            </StatFacts>
            <div className="type-label font-normal text-muted-foreground">
              {m.trends_runway_expenses_note({ span })}
            </div>
            {runway.reachable.rateDate !== null && (
              <div className="type-label font-normal text-muted-foreground">
                {m.trends_runway_rate_note({
                  date: formatDate(runway.reachable.rateDate, locale),
                })}
              </div>
            )}
          </TooltipContent>
        </Tooltip>
      )}
    </Stat>
  );
}
