import { Link } from "@tanstack/react-router";
import { useRef } from "react";

import { ScrollBox } from "#/components/scroll-box.tsx";
import {
  DayHeader,
  RowMenu,
  TransactionRow,
  useDayList,
} from "#/features/transaction-row/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { DayGroup } from "@aqmoney/core/lib/day-groups.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// The Overview's list under the spending chart (DESIGN.md, Overview): every transaction of the
// month, or of the picked days, under a heading for each day (not for a single picked day, which
// the card's title names). It scrolls in its section.

const ROW_HEIGHT = 60;
const OVERSCAN = 8;

export function OverviewTransactions({
  groups,
  days,
  ledger,
  empty,
}: {
  groups: ReadonlyArray<DayGroup>;
  /** Each day under its own heading. */
  days: boolean;
  ledger: Ledger;
  /** What shows when there is nothing to list. */
  empty: React.ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const main = ledger.currencyOf(ledger.currency);
  const count = groups.reduce((n, group) => n + group.transactions.length, 0);
  const { items, current, setCursor, virtualizer } = useDayList({
    groups,
    days,
    scrollRef,
    rowHeight: ROW_HEIGHT,
    overscan: OVERSCAN,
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
    </>
  );
}
