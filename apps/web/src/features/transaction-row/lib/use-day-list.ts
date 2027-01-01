import { useHotkey } from "@tanstack/react-hotkeys";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useCallback, useMemo, useState } from "react";

import type { DayGroup } from "@aqmoney/core/lib/day-groups.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

export type DayListItem =
  | { readonly kind: "day"; readonly key: string; readonly group: DayGroup }
  | {
      readonly kind: "row";
      readonly key: string;
      readonly transaction: Transaction;
      /** Its place among its day's rows (`DayRow`). */
      readonly first: boolean;
      readonly last: boolean;
    };

/** About a day's heading (DayHeader); each is measured once it renders. */
const DAY_HEIGHT = 44;

// A virtualised list of transactions by day, as Overview, the Transactions list and its table
// show them: the days' headings and their rows flattened into one list, of which only the part in
// view renders. One row at a time is in the tab order (`current`): `preferred` while it is listed
// (the open transaction), else the last one moved to, else the first. The arrow keys inside the
// scroller move it, scrolling the next row into view and focusing it once it renders; the caller
// renders each row with `data-id` set to its transaction id, and its `onFocus` calls `setCursor`.
// What scrolls over the list in the same scroller takes `measureHead` as its ref, and is `before` tall.
export function useDayList({
  groups,
  days = true,
  scrollRef,
  rowHeight,
  preferred,
  initialOffset,
  overscan,
  onMove,
}: {
  groups: ReadonlyArray<DayGroup>;
  /** Each day under its own heading. */
  days?: boolean;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  rowHeight: number;
  /** The row that holds the tab stop while it is listed. */
  preferred?: string;
  /** Where the scroller starts, as the router restores it. */
  initialOffset?: number;
  overscan: number;
  /** After a move, with the row moved to. */
  onMove?: (id: string) => void;
}) {
  const items = useMemo(
    () =>
      groups.flatMap((group): Array<DayListItem> => [
        ...(days ? [{ kind: "day", key: `day-${group.date}`, group } as const] : []),
        ...group.transactions.map((t, index, all): DayListItem => ({
          kind: "row",
          key: t.id,
          transaction: t,
          first: index === 0,
          last: index === all.length - 1,
        })),
      ]),
    [groups, days],
  );
  const rowIds = useMemo(
    () => items.flatMap((item) => (item.kind === "row" ? [item.key] : [])),
    [items],
  );
  const shown = useMemo(() => new Set(rowIds), [rowIds]);

  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const current =
    (preferred && shown.has(preferred) ? preferred : undefined) ??
    (cursor && shown.has(cursor) ? cursor : rowIds[0]);

  const [before, setBefore] = useState(0);
  const measureHead = useCallback((element: HTMLDivElement) => {
    const observer = new ResizeObserver(() => setBefore(element.offsetHeight));
    observer.observe(element);
    return () => {
      observer.disconnect();
      setBefore(0);
    };
  }, []);

  // oxlint-disable-next-line react/incompatible-library -- its functions read the scroll position, so the compiler rightly skips this component
  const virtualizer = useVirtualizer({
    count: items.length,
    initialOffset,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => (items[index]?.kind === "day" ? DAY_HEIGHT : rowHeight),
    getItemKey: (index) => items[index]?.key ?? index,
    overscan,
    scrollMargin: before,
  });

  const move = (step: 1 | -1) => {
    const at = current === undefined ? -1 : rowIds.indexOf(current);
    const next = rowIds[Math.min(Math.max(at + step, 0), rowIds.length - 1)];
    if (next === undefined) {
      return;
    }
    setCursor(next);
    virtualizer.scrollToIndex(
      items.findIndex((item) => item.key === next),
      { align: "auto" },
    );
    // the row renders once it is scrolled into the window
    requestAnimationFrame(() =>
      scrollRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next)}"]`)?.focus(),
    );
    onMove?.(next);
  };

  useHotkey("ArrowDown", () => move(1), { target: scrollRef });
  useHotkey("ArrowUp", () => move(-1), { target: scrollRef });

  return {
    items,
    rowCount: rowIds.length,
    current,
    setCursor,
    move,
    virtualizer,
    before,
    measureHead,
  };
}
