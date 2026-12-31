import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link, useElementScrollRestoration } from "@tanstack/react-router";
import { useCallback, useMemo, useRef, useState } from "react";

import { ChipCheckbox } from "#/components/ui/checkbox.tsx";
import {
  DayHeader,
  RowMenu,
  TransactionRow,
  useDayList,
} from "#/features/transaction-row/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import type { DayGroup } from "@aqmoney/core/lib/day-groups.ts";

const route = getRouteApi("/(app)/transactions/");

const ROW_HEIGHT = 60;

// The list, by day, virtualised: a month of a busy account or a search over every year stays
// fast. One row at a time is in the tab order; J and K (or the arrows inside the list) move it,
// Enter opens it, and while a transaction is open they open the next one instead.
//
// Rows are ticked for merging on their category chip: with the pointer on the chip itself, or
// keyboard focus (Tab from the current row reaches it), it turns into a checkbox, and stays one on a
// ticked row. Hovering the rest of the row only washes it, so the icons hold still.
// X ticks the current row. Shift with a click on a row or its box, or Shift+X, ticks every row
// from the last one ticked, as a file list does. ⌘ or Ctrl and a click are left to the link, so
// it still opens a new tab.
export function TransactionList({
  groups,
  ledger,
  selection,
  onToggle,
  head,
  empty,
}: {
  groups: ReadonlyArray<DayGroup>;
  ledger: Ledger;
  /** Ticked row ids. */
  selection: ReadonlySet<string>;
  /** `range`: from the last ticked row to this one, as Shift does. */
  onToggle: (id: string, range: boolean) => void;
  /** Stands over the first day and scrolls with the list. */
  head?: React.ReactNode;
  /** Stands under the head while there is nothing to list. */
  empty?: React.ReactNode;
}) {
  const { open } = route.useSearch();
  const navigate = route.useNavigate();
  const scrollRef = useRef<HTMLDivElement>(null);
  const main = ledger.currencyOf(ledger.currency);
  const { receiptCounts, openQr } = useMemo(() => {
    const counts = new Map<string, number>();
    let currentQr: string | undefined;
    for (const group of groups) {
      for (const t of group.transactions) {
        if (t.deleted) {
          continue;
        }
        const qr = t.qrCode?.trim();
        if (!qr) {
          continue;
        }
        counts.set(qr, (counts.get(qr) ?? 0) + 1);
        if (t.id === open) {
          currentQr = qr;
        }
      }
    }
    return { receiptCounts: counts, openQr: currentQr };
  }, [groups, open]);

  // Back and Forward bring the list back to the row it showed: the router keeps each history entry's
  // scroll (router.tsx), and since the rows can arrive after it restores, the list starts there itself.
  const [headHeight, setHeadHeight] = useState(0);
  const measureHead = useCallback((element: HTMLDivElement) => {
    const observer = new ResizeObserver(() => setHeadHeight(element.offsetHeight));
    observer.observe(element);
    return () => {
      observer.disconnect();
      setHeadHeight(0);
    };
  }, []);
  const restored = useElementScrollRestoration({ id: "transaction-list" });
  const { items, current, setCursor, move, virtualizer } = useDayList({
    groups,
    scrollRef,
    rowHeight: ROW_HEIGHT,
    preferred: open,
    initialOffset: restored?.scrollY,
    overscan: 10,
    before: headHeight,
    // while a transaction is open, moving opens the next one
    onMove: (next) => {
      if (open && open !== "new") {
        void navigate({
          search: (prev) => ({ ...prev, open: next }),
          replace: true,
        });
      }
    },
  });

  useHotkey(shortcuts.moveDown, () => move(1));
  useHotkey(shortcuts.moveUp, () => move(-1));
  useHotkey(shortcuts.select, () => {
    if (current !== undefined) {
      onToggle(current, false);
    }
  });
  useHotkey(shortcuts.selectRange, () => {
    if (current !== undefined) {
      onToggle(current, true);
    }
  });

  return (
    <div
      ref={scrollRef}
      data-scroll-restoration-id="transaction-list"
      className="page-bleed min-h-0 flex-1 overflow-y-auto pb-16 max-sm:pb-4"
    >
      {head && (
        <div ref={measureHead} className="px-3">
          {head}
        </div>
      )}
      {items.length === 0 && empty}
      <div
        role="list"
        aria-label={m.nav_transactions()}
        className="relative w-full"
        style={{ height: virtualizer.getTotalSize() }}
      >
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
              className="absolute top-0 left-0 w-full"
              style={{ transform: `translateY(${virtual.start - headHeight}px)` }}
              role="listitem"
            >
              {item.kind === "day" ? (
                <DayHeader group={item.group} currency={main} first={virtual.index === 0} />
              ) : (
                <RowMenu transaction={item.transaction} ledger={ledger}>
                  <div className="relative [&:has([data-slot=chip-checkbox]:hover)_[data-slot=row]:not([data-selected],[data-ticked])]:bg-accent [&:has([data-slot=chip-checkbox]:is(:hover,:focus-visible))_[data-slot=icon-chip]>*]:opacity-0">
                    {(() => {
                      const qr = item.transaction.deleted
                        ? undefined
                        : item.transaction.qrCode?.trim() || undefined;
                      const receiptCount = qr ? receiptCounts.get(qr) : undefined;
                      const sharedWithOpen =
                        open !== item.key && openQr !== undefined && qr === openQr;
                      return (
                        <TransactionRow
                          transaction={item.transaction}
                          ledger={ledger}
                          selected={open === item.key}
                          ticked={selection.has(item.key)}
                          highlighted={sharedWithOpen}
                          receiptCount={receiptCount}
                          aria-current={open === item.key ? "true" : undefined}
                          render={
                            <Link
                              to="/transactions"
                              search={(prev) => ({
                                ...prev,
                                open: item.key,
                                copy: undefined,
                              })}
                              tabIndex={current === item.key ? 0 : -1}
                              onFocus={() => setCursor(item.key)}
                              onClick={(event) => {
                                // Shift ticks a range instead of opening a new window
                                if (!event.shiftKey) {
                                  return;
                                }
                                event.preventDefault();
                                onToggle(item.key, true);
                              }}
                            />
                          }
                        />
                      );
                    })()}
                    {/* A sibling of the link, not inside it, in the place of the icon. */}
                    <ChipCheckbox
                      className="absolute top-1/2 left-3 -translate-y-1/2"
                      checked={selection.has(item.key)}
                      onCheckedChange={(_, { event }) =>
                        onToggle(item.key, "shiftKey" in event && event.shiftKey === true)
                      }
                      aria-label={m.tx_select()}
                      tabIndex={current === item.key ? 0 : -1}
                      onFocus={() => setCursor(item.key)}
                    />
                  </div>
                </RowMenu>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
