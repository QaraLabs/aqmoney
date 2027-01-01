import { cn } from "cn";

import type { DayListItem } from "../lib/use-day-list.ts";

/**
 * Holds one row of a list by day (`useDayList`). In the glass look it is the row's piece of its day's card: the card's
 * corners on the first and the last, and a hairline to the next from where the text starts.
 */
export function DayRow({
  item,
  className,
  ...props
}: React.ComponentProps<"div"> & { item: Extract<DayListItem, { kind: "row" }> }) {
  return (
    <div
      data-first={item.first || undefined}
      data-last={item.last || undefined}
      className={cn(
        "relative glass:overflow-hidden glass:bg-card glass:data-first:rounded-t-panel glass:data-last:rounded-b-panel glass:[&_[data-slot=row]]:rounded-none glass:[&_[data-slot=row]]:px-4",
        "glass:not-data-last:after:absolute glass:not-data-last:after:right-0 glass:not-data-last:after:bottom-0 glass:not-data-last:after:left-18 glass:not-data-last:after:h-px glass:not-data-last:after:scale-y-50 glass:not-data-last:after:bg-outline-strong",
        className,
      )}
      {...props}
    />
  );
}
