import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useMemo } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { currencyFormat } from "@aqmoney/core/lib/device-preferences.ts";
import { formatDate } from "@aqmoney/core/lib/format-date.ts";
import { formatAxisDate } from "@aqmoney/core/lib/format-number.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { formatMoney } from "@aqmoney/core/lib/money.ts";
import type { CurrencyInfo, Money } from "@aqmoney/core/lib/money.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { runway } from "@aqmoney/core/projections/projection.ts";
import type { DotUnit, ProjectedMonth } from "@aqmoney/core/projections/projection.ts";
import { daysOfLiving, lengthOfDays } from "@aqmoney/core/lib/runway.ts";

// How long the money lasts with nothing coming in (DESIGN.md, Projections), counted out: a dot for each
// day, by month, those today's money covers filled, those the expected money adds in a ring
// and those it would take away pale. A dot
// is something to look at a day through, which "11 months" is not.

const unitText: Record<DotUnit, () => string> = {
  day: m.projection_dot_day,
  week: m.projection_dot_week,
  month: m.projection_dot_month,
};
const columns: Record<DotUnit, string> = {
  day: "grid-cols-[repeat(auto-fill,70px)]",
  week: "grid-cols-[repeat(auto-fill,130px)]",
  month: "grid-cols-[repeat(auto-fill,60px)]",
};
/** Dots in a row of a block, and how far apart they stand. */
const ACROSS: Record<DotUnit, number> = { day: 7, week: 13, month: 6 };
// twelve months of days fit the page in one row
const PITCH = 10;
const RADIUS = 3.5;

export function RunwayCard({
  today,
  money,
  later,
  living,
  livingLater,
  currency,
  hidden,
}: {
  today: string;
  money: Money;
  /** The end of the projection. */
  later: ProjectedMonth;
  /** What a usual month costs. */
  living: Money;
  /** The same at the end of the projection, when a loan may be repaid. */
  livingLater: Money;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  const now = daysOfLiving(money, living);
  const then = daysOfLiving(later.expected, livingLater);
  const { unit, blocks } = useMemo(() => runway(today, now, then), [today, now, then]);
  const across = ACROSS[unit];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.projection_runway()}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <dl className="grid gap-x-12 gap-y-4 sm:grid-cols-2">
          <Length
            label={m.projection_runway_today()}
            swatch="bg-savings"
            value={hidden ? "••••" : lengthOfDays(now)}
            note={
              hidden
                ? undefined
                : m.projection_runway_until({
                    date: formatDate(shiftDate(today, now), locale),
                    amount: formatMoney(living, currency, locale, { format }),
                  })
            }
          />
          <Length
            label={m.projection_runway_later({ date: formatDate(later.date, locale) })}
            swatch={then > now ? "inset-ring-[1.5px] inset-ring-savings" : undefined}
            value={hidden ? "••••" : lengthOfDays(then)}
          />
        </dl>
        {!hidden && blocks.length > 0 && (
          <>
            <ol
              role="img"
              aria-label={m.projection_runway_label()}
              className={cn("grid justify-between gap-x-2.5 gap-y-5", columns[unit])}
            >
              {blocks.map((block, i) => {
                const rows = Math.ceil(block.dots.length / across);
                return (
                  <li key={block.start} className="flex flex-col gap-2">
                    <span className="type-label font-normal text-muted-foreground tabular-nums">
                      {blockName(block.start, unit, i, locale)}
                    </span>
                    <svg
                      width={across * PITCH}
                      height={rows * PITCH}
                      viewBox={`0 0 ${across * PITCH} ${rows * PITCH}`}
                      className="-ml-0.5"
                    >
                      {block.dots.map((dot, place) => (
                        <circle
                          key={place}
                          cx={((place % across) + 0.5) * PITCH}
                          cy={(Math.floor(place / across) + 0.5) * PITCH}
                          r={dot === "later" ? RADIUS - 0.6 : RADIUS}
                          strokeWidth={1.25}
                          className={cn(
                            "transition-colors duration-200",
                            dot === "later"
                              ? "fill-transparent stroke-savings"
                              : "stroke-transparent",
                            dot === "now" && "fill-savings",
                            dot === "lost" && "fill-savings/25",
                          )}
                        />
                      ))}
                    </svg>
                  </li>
                );
              })}
            </ol>
            <p className="type-label font-normal text-muted-foreground">
              {unitText[unit]()}
              {then < now &&
                `. ${m.projection_dots_lost({ date: formatDate(later.date, locale) })}`}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Length({
  label,
  swatch,
  value,
  note,
}: {
  label: string;
  /** The dots it counts; none when it counts fewer of the same. */
  swatch: string | undefined;
  value: string;
  note?: string | undefined;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="flex items-center gap-2 text-muted-foreground">
        {swatch && <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", swatch)} />}
        {label}
      </dt>
      <dd className="type-headline">{value}</dd>
      {note && <dd className="type-label font-normal text-muted-foreground">{note}</dd>}
    </div>
  );
}

/** The month, with its year where one begins; a block of a year goes by the year. */
function blockName(start: string, unit: DotUnit, place: number, locale: string): string {
  const year = start.slice(0, 4);
  if (unit !== "day") {
    return year;
  }
  const month = formatAxisDate(new Date(`${start}T00:00:00Z`), locale, "month");
  return place === 0 || start.slice(5, 7) === "01" ? `${month} ${year}` : month;
}
