import { Link } from "@tanstack/react-router";
import { useRef } from "react";

import { Button } from "#/components/ui/button.tsx";
import {
  DayHeader,
  RowMenu,
  TransactionRow,
  useDayList,
} from "#/features/transaction-row/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import type { DayGroup } from "#/lib/day-groups.ts";
import type { Month } from "#/lib/month.ts";
import { monthToSearch } from "#/lib/period.ts";
import { m } from "#/shared/i18n/messages.js";

// The Overview's list under the spending chart (DESIGN.md, Overview): every transaction of the
// month that the search lets through, or of the selected day, newest first and under a heading
// for each day (not for a selected day, which the card's title names), in a box of a fixed height, so a day with one
// transaction and a month with sixty leave the card, and everything under it, where it was.
//
// From `sm` the box is seven rows tall and scrolls inside the card, virtualised; the edge with
// more beyond it fades. One row is in the tab order and the arrow keys move through the rest,
// scrolling them into view. On a phone an inner scroller would fight the page's own, so the box is
// six rows that do not scroll, and a link under them opens the month on Transactions.

// A transaction row with its second line is 56px at every width (the phone's 52px row minimum is
// below what the two lines need), so the box is a whole number of rows; a day's 44px heading
// shifts that, and the fading edge covers the cut.
const ROW_HEIGHT = 56;

export function OverviewTransactions({
  groups,
  days,
  ledger,
  account,
  month,
  query,
  monthCount,
  empty,
}: {
  groups: readonly DayGroup[];
  /** Each day under its own heading. */
  days: boolean;
  ledger: Ledger;
  account: string | undefined;
  month: Month;
  /** The search, carried to Transactions by the links out. */
  query: string | undefined;
  /** Transactions in the whole month, for the phone's link to them. */
  monthCount: number;
  /** What the box shows when there is nothing to list. */
  empty: React.ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const main = ledger.currencyOf(ledger.currency);
  const { items, current, setCursor, virtualizer } = useDayList({
    groups,
    days,
    scrollRef,
    rowHeight: ROW_HEIGHT,
    overscan: 8,
  });

  const offset = virtualizer.scrollOffset ?? 0;
  const height = virtualizer.scrollRect?.height ?? 0;
  const total = virtualizer.getTotalSize();

  return (
    <div className="flex flex-col">
      <div
        ref={scrollRef}
        role="list"
        aria-label={m.nav_transactions()}
        data-more-start={offset > 1 ? "" : undefined}
        data-more-end={height > 0 && offset + height < total - 1 ? "" : undefined}
        className="relative h-[calc(56px*7)] overflow-y-auto px-3 [--fade-end:0px] [--fade-start:0px] [mask-image:linear-gradient(to_bottom,transparent,black_var(--fade-start),black_calc(100%-var(--fade-end)),transparent)] data-more-end:[--fade-end:--spacing(6)] data-more-start:[--fade-start:--spacing(6)] max-sm:h-[calc(56px*6)] max-sm:overflow-hidden max-sm:[mask-image:none]"
      >
        {items.length === 0 ? (
          <div className="flex h-full items-center justify-center">{empty}</div>
        ) : (
          <div className="relative w-full" style={{ height: total }}>
            {virtualizer.getVirtualItems().map((virtual) => {
              const item = items[virtual.index];
              if (!item) return null;
              return (
                <div
                  key={virtual.key}
                  data-index={virtual.index}
                  ref={virtualizer.measureElement}
                  role="listitem"
                  className="absolute top-0 left-0 w-full"
                  style={{ transform: `translateY(${virtual.start}px)` }}
                >
                  {item.kind === "day" ? (
                    <DayHeader group={item.group} currency={main} />
                  ) : (
                    <RowMenu transaction={item.transaction} ledger={ledger}>
                      <TransactionRow
                        transaction={item.transaction}
                        ledger={ledger}
                        render={
                          <Link
                            to="/overview"
                            search={(prev) => ({ ...prev, open: item.key })}
                            tabIndex={current === item.key ? 0 : -1}
                            onFocus={() => setCursor(item.key)}
                          />
                        }
                      />
                    </RowMenu>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      {/* always there, so the card keeps its height whichever day is picked */}
      {monthCount > 0 && (
        <Button
          variant="quiet"
          size="sm"
          className="mt-1 self-start sm:hidden"
          render={
            <Link
              to="/transactions"
              search={{ account, ...monthToSearch(month, ledger.user.monthStartDay), q: query }}
            />
          }
          nativeButton={false}
        >
          {m.overview_all_count({ count: monthCount })}
        </Button>
      )}
    </div>
  );
}
