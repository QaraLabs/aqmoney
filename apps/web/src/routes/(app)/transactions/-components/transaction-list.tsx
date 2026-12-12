import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link, useElementScrollRestoration } from "@tanstack/react-router";
import { useRef } from "react";

import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  DayHeader,
  RowMenu,
  TransactionRow,
  useDayList,
} from "#/features/transaction-row/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import { m } from "#/shared/i18n/messages.js";

import type { DayGroup } from "#/lib/day-groups.ts";

import { PlannedRow } from "./planned-row.tsx";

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
//
// Planned operations are rows of the list too (`PlannedRow`): they open their plan, and are not
// ticked or opened in the transaction editor, as there is no transaction yet.
export function TransactionList({
  groups,
  ledger,
  planned,
  today,
  selection,
  onToggle,
  onLinkPlan,
}: {
  groups: readonly DayGroup[];
  ledger: Ledger;
  /** The listed planned operations' markers, by the id their rows have. */
  planned: ReadonlyMap<string, ReminderMarker>;
  today: string;
  /** Ticked row ids. */
  selection: ReadonlySet<string>;
  /** `range`: from the last ticked row to this one, as Shift does. */
  onToggle: (id: string, range: boolean) => void;
  onLinkPlan: (marker: ReminderMarker) => void;
}) {
  const { open } = route.useSearch();
  const navigate = route.useNavigate();
  const scrollRef = useRef<HTMLDivElement>(null);
  const main = ledger.currencyOf(ledger.currency);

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
      if (open && open !== "new" && !planned.has(next))
        void navigate({
          search: (prev) => ({ ...prev, open: next, plan: undefined }),
          replace: true,
        });
    },
  });

  useHotkey("J", () => move(1));
  useHotkey("K", () => move(-1));
  useHotkey(shortcuts.select, () => {
    if (current !== undefined && !planned.has(current)) onToggle(current, false);
  });
  useHotkey(shortcuts.selectRange, () => {
    if (current !== undefined && !planned.has(current)) onToggle(current, true);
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
          const marker = item.kind === "row" ? planned.get(item.key) : undefined;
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
              ) : marker ? (
                <PlannedRow
                  marker={marker}
                  transaction={item.transaction}
                  ledger={ledger}
                  today={today}
                  current={current === item.key}
                  onFocus={() => setCursor(item.key)}
                  onLink={onLinkPlan}
                />
              ) : (
                <RowMenu transaction={item.transaction} ledger={ledger}>
                  <div className="group/item relative">
                    <TransactionRow
                      transaction={item.transaction}
                      ledger={ledger}
                      selected={open === item.key || selection.has(item.key)}
                      aria-current={open === item.key ? "true" : undefined}
                      render={
                        <Link
                          to="/transactions"
                          search={(prev) => ({
                            ...prev,
                            open: item.key,
                            copy: undefined,
                            plan: undefined,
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
