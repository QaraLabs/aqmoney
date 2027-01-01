import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";

import { Amount } from "#/components/money/amount.tsx";
import type { DayGroup } from "@aqmoney/core/lib/day-groups.ts";
import { formatDay } from "@aqmoney/core/lib/format-date.ts";
import { UNDATED } from "@aqmoney/core/lib/ledger.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import type { CurrencyInfo } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The heading over a group of transactions in a list: a muted title and, at its end, the group's
// figures (children). It stands clear of the group before it, close to its own; the first one in a
// list (`first`) has no group to clear. In the glass look it stands over its rows' card, in line with their
// text, and on a phone in ink.
export function GroupHeader({
  title,
  first = false,
  className,
  children,
  ...props
}: { title: React.ReactNode; first?: boolean } & Omit<React.ComponentProps<"div">, "title">) {
  return (
    <div
      data-slot="group-header"
      className={cn(
        "flex items-end justify-between gap-3 px-3 pb-1.5 glass:px-4 glass:pb-2.5",
        first ? "h-7 max-sm:h-15" : "h-13 max-sm:h-15",
        className,
      )}
      {...props}
    >
      <h3 className="truncate type-label text-muted-foreground max-sm:type-title max-sm:text-foreground">
        {title}
      </h3>
      <span className="flex shrink-0 items-center gap-1.5 type-label font-normal text-muted-foreground">
        {children}
      </span>
    </div>
  );
}

// A day's heading: the day ("Today", "Saturday, 31 January") and what it spent and earned in the
// main currency; transfers are in neither. Both figures stay muted, income set apart by its +
// alone: a heading in colour pulls the eye from the rows it heads. A phone, as the iPhone app, has the day alone, and
// how far off it is where the figures are.
export function DayHeader({
  group,
  currency,
  note,
  ...props
}: {
  group: DayGroup;
  currency: CurrencyInfo;
  /** After the day, how far off it is: "in 3 days". */
  note?: string | undefined;
  first?: boolean;
} & Omit<React.ComponentProps<"div">, "title">) {
  const locale = useSelector(localeAtom);
  const spent = group.expenses.money.units !== 0;
  const earned = group.income.money.units !== 0;
  return (
    <GroupHeader
      // rows without a date are opening amounts, not a day in 1970
      title={
        group.date <= UNDATED ? (
          m.tx_day_undated()
        ) : (
          <>
            {formatDay(group.date, locale)}
            {note && <span className="max-sm:hidden"> · {note}</span>}
          </>
        )
      }
      {...props}
    >
      {note && <span className="sm:hidden">{note}</span>}
      <span className="flex items-center gap-1.5 max-sm:hidden">
        {spent && (
          <Amount value={group.expenses.money} currency={currency} tone="muted" size="label" />
        )}
        {spent && earned && " · "}
        {earned && (
          <Amount value={group.income.money} currency={currency} tone="muted" size="label" signed />
        )}
      </span>
    </GroupHeader>
  );
}
