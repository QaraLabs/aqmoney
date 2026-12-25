import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link, useElementScrollRestoration } from "@tanstack/react-router";
import { useMemo, useRef } from "react";

import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  DayHeader,
  RowMenu,
  TransactionRow,
  useDayList,
} from "#/features/transaction-row/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import { m } from "#/shared/i18n/messages.js";

import type { DayGroup } from "#/lib/day-groups.ts";

const route = getRouteApi("/(app)/transactions/");

const ROW_HEIGHT = 56;

// The list, by day, virtualised, its rows 16px in from the card like every card's content: a month of a busy account or a search over every year stays
// fast. One row at a time is in the tab order; J and K (or the arrows inside the list) move it,
// Enter opens it, and while a transaction is open they open the next one instead.
//
// Rows are ticked for merging with a checkbox over the category chip: it shows on hover, on
// keyboard focus (Tab from the current row reaches its box), and stays on a ticked row; the rows
// not ticked keep their category chip.
// X ticks the current row. Shift with a click on a row or its box, or Shift+X, ticks every row
// from the last one ticked, as a file list does. ⌘ or Ctrl and a click are left to the link, so
// it still opens a new tab.
export function TransactionList({
  groups,
  ledger,
  selection,
  onToggle,
}: {
  groups: readonly DayGroup[];
  ledger: Ledger;
  /** Ticked row ids. */
  selection: ReadonlySet<string>;
  /** `range`: from the last ticked row to this one, as Shift does. */
  onToggle: (id: string, range: boolean) => void;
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
        if (t.deleted) continue;
        const qr = t.qrCode?.trim();
        if (!qr) continue;
        counts.set(qr, (counts.get(qr) ?? 0) + 1);
        if (t.id === open) currentQr = qr;
      }
    }
    return { receiptCounts: counts, openQr: currentQr };
  }, [groups, open]);

  // Back and Forward bring the list back to the row it showed: the router keeps each history entry's
  // scroll (router.tsx), and since the rows can arrive after it restores, the list starts there itself.
  const restored = useElementScrollRestoration({ id: "transaction-list" });
  const { items, current, setCursor, move, virtualizer } = useDayList({
    groups,
    scrollRef,
    rowHeight: ROW_HEIGHT,
    preferred: open,
    initialOffset: restored?.scrollY,
    overscan: 10,
    // while a transaction is open, moving opens the next one
    onMove: (next) => {
      if (open && open !== "new")
        void navigate({
          search: (prev) => ({ ...prev, open: next }),
          replace: true,
        });
    },
  });

  useHotkey(shortcuts.moveDown, () => move(1));
  useHotkey(shortcuts.moveUp, () => move(-1));
  useHotkey(shortcuts.select, () => {
    if (current !== undefined) onToggle(current, false);
  });
  useHotkey(shortcuts.selectRange, () => {
    if (current !== undefined) onToggle(current, true);
  });

  return (
    <div
      ref={scrollRef}
      data-scroll-restoration-id="transaction-list"
      // on a phone the last row scrolls clear of the floating New transaction (app-shell.tsx)
      className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 [scrollbar-gutter:stable] max-sm:pb-[calc(--spacing(3)+var(--fab-clearance,0px))]"
      role="list"
      aria-label={m.nav_transactions()}
    >
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((virtual) => {
          const item = items[virtual.index];
          if (!item) return null;
          return (
            <div
              key={virtual.key}
              data-index={virtual.index}
              ref={virtualizer.measureElement}
              className="absolute top-0 left-0 w-full"
              style={{ transform: `translateY(${virtual.start}px)` }}
              role="listitem"
            >
              {item.kind === "day" ? (
                <DayHeader group={item.group} currency={main} />
              ) : (
                <RowMenu transaction={item.transaction} ledger={ledger}>
                  <div className="group/item relative">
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
                          selected={open === item.key || selection.has(item.key)}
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
                                if (!event.shiftKey) return;
                                event.preventDefault();
                                onToggle(item.key, true);
                              }}
                            />
                          }
                        />
                      );
                    })()}
                    {/* A sibling of the link, not inside it, covering the chip in a neutral one. */}
                    <span
                      data-shown={selection.has(item.key) || undefined}
                      className="pointer-events-none absolute top-1/2 left-3 grid size-chip -translate-y-1/2 place-items-center rounded-full bg-surface-raised opacity-0 transition-opacity duration-100 group-focus-within/item:pointer-events-auto group-focus-within/item:opacity-100 group-hover/item:pointer-events-auto group-hover/item:opacity-100 data-shown:pointer-events-auto data-shown:opacity-100"
                    >
                      <Checkbox
                        checked={selection.has(item.key)}
                        onCheckedChange={(_, details) =>
                          onToggle(
                            item.key,
                            details.event instanceof MouseEvent && details.event.shiftKey,
                          )
                        }
                        aria-label={m.tx_select()}
                        tabIndex={current === item.key ? 0 : -1}
                        onFocus={() => setCursor(item.key)}
                      />
                    </span>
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
