import { Link } from "@tanstack/react-router";
import type { LinkProps, RegisteredRouter } from "@tanstack/react-router";
import { useMemo, useRef } from "react";

import { ScrollBox } from "#/components/scroll-box.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  DayHeader,
  RowMenu,
  TransactionRow,
  useDayList,
} from "#/features/transaction-row/index.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import type { DayGroup } from "#/lib/day-groups.ts";
import { m } from "#/shared/i18n/messages.js";

// The Overview's list under the spending chart (DESIGN.md, Overview): every transaction of the
// month, or of the picked days, under a heading for each day (not for a single picked day, which
// the card's title names). It scrolls in its section; on a phone it is the first eight, and a link
// under them opens the rest on Transactions.

const ROW_HEIGHT = 60;
const PHONE_ROWS = 8;

const firstRows = (groups: ReadonlyArray<DayGroup>): Array<DayGroup> => {
  let left = PHONE_ROWS;
  return groups.flatMap((group) => {
    const transactions = group.transactions.slice(0, left);
    left -= transactions.length;
    return transactions.length > 0 ? [{ ...group, transactions }] : [];
  });
};

export function OverviewTransactions({
  groups,
  days,
  ledger,
  search,
  empty,
}: {
  groups: ReadonlyArray<DayGroup>;
  /** Each day under its own heading. */
  days: boolean;
  ledger: Ledger;
  /** What is listed, as the link to all of it on Transactions carries it. */
  search: LinkProps<"a", RegisteredRouter, string, "/transactions">["search"];
  /** What shows when there is nothing to list. */
  empty: React.ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const phone = useMediaQuery("(max-width: 639px)");
  const main = ledger.currencyOf(ledger.currency);
  const count = groups.reduce((n, group) => n + group.transactions.length, 0);
  const shown = useMemo(() => (phone ? firstRows(groups) : groups), [groups, phone]);
  const { items, current, setCursor, virtualizer } = useDayList({
    groups: shown,
    days,
    scrollRef,
    rowHeight: ROW_HEIGHT,
    overscan: PHONE_ROWS,
  });

  return (
    <>
      {count === 0 && <div className="flex flex-col items-center py-10">{empty}</div>}
      <ScrollBox
        ref={scrollRef}
        role="list"
        aria-label={m.nav_transactions()}
        className="list-bleed"
      >
        <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((virtual) => {
            const item = items[virtual.index];
            if (!item) {
              return null;
            }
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
                  <DayHeader group={item.group} currency={main} first={virtual.index === 0} />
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
      </ScrollBox>
      {count > PHONE_ROWS && (
        <Button
          variant="quiet"
          size="sm"
          className="-ml-3 self-start sm:hidden"
          render={<Link to="/transactions" search={search} />}
          nativeButton={false}
        >
          {m.overview_all_count({ count })}
        </Button>
      )}
    </>
  );
}
