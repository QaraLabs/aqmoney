// Ticking rows for merging, as a file list does: a click ticks or unticks one row; with Shift,
// every row from the anchor (the row last clicked) to this one takes the anchor's state.

/**
 * The ticked ids after a click on `id`. `order` is the rows as the list shows them. Without an
 * anchor among them, a Shift click ticks or unticks the one row.
 */
export function tickRows(
  ticked: ReadonlySet<string>,
  order: ReadonlyArray<string>,
  anchor: string | undefined,
  id: string,
  range: boolean,
): Set<string> {
  const next = new Set(ticked);
  const from = anchor === undefined ? -1 : order.indexOf(anchor);
  const to = order.indexOf(id);
  if (range && anchor !== undefined && from >= 0 && to >= 0) {
    const tick = ticked.has(anchor);
    for (const row of order.slice(Math.min(from, to), Math.max(from, to) + 1)) {
      if (tick) {
        next.add(row);
      } else {
        next.delete(row);
      }
    }
  } else if (!next.delete(id)) {
    next.add(id);
  }
  return next;
}
