import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link, useElementScrollRestoration } from "@tanstack/react-router";
import {
  columnOrderingFeature,
  columnResizingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  createColumnHelper,
  functionalUpdate,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import type { Header, Updater } from "@tanstack/react-table";
import { useSelector } from "@tanstack/react-store";
import { IoChevronBack, IoChevronForward, IoOptions } from "react-icons/io5";
import { cn } from "cn";
import { useMemo, useRef, useState } from "react";

import { Amount } from "#/components/money/amount.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import { Label } from "#/components/ui/label.tsx";
import { Row } from "#/components/row.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import { Separator } from "#/components/ui/separator.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import {
  CategoryChip,
  DayHeader,
  transactionParts,
  useDayList,
} from "#/features/transaction-row/index.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import type { DayGroup } from "@aqmoney/core/lib/day-groups.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import { transactionColumns } from "@aqmoney/core/lib/device-preferences.ts";
import { counterAmount, originalAmount, shownAmount } from "@aqmoney/core/lib/ledger.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

const route = getRouteApi("/(app)/transactions/");

// The advanced view's list: every transaction on one line of columns, by day, virtualised like the
// standard list. TanStack Table owns the columns' order, widths and visibility, kept on the device
// (`transactionColumns`); the rows are the list's own. A header is dragged to move its column and
// its right edge to resize it; Columns in the toolbar (`ColumnsMenu`) turns them on and off and
// moves them, and a focused resize handle takes the arrow keys, so all of it works from the
// keyboard too.
// J and K (or the arrows inside the table) move the current row, Enter opens it in the pane. Each
// row is a link, as in the standard list, so it opens in a new tab too.

const features = tableFeatures({
  columnOrderingFeature,
  columnSizingFeature,
  columnResizingFeature,
  columnVisibilityFeature,
});
const helper = createColumnHelper<typeof features, Transaction>();
const columns = helper.columns([
  helper.display({ id: "category", size: 240, minSize: 120 }),
  helper.display({ id: "account", size: 180, minSize: 90 }),
  helper.display({ id: "payee", size: 200, minSize: 90 }),
  helper.display({ id: "comment", size: 260, minSize: 80 }),
  helper.display({ id: "amount", size: 160, minSize: 100 }),
]);
type ColumnId = "category" | "account" | "payee" | "comment" | "amount";
const COLUMN_IDS: ReadonlyArray<ColumnId> = ["category", "account", "payee", "comment", "amount"];

const columnLabel: Record<ColumnId, () => string> = {
  category: m.editor_category,
  account: m.editor_account,
  payee: m.editor_payee,
  comment: m.editor_comment,
  amount: m.editor_amount,
};
const isColumnId = (id: string): id is ColumnId =>
  (COLUMN_IDS as ReadonlyArray<string>).includes(id);
const labelOf = (id: string) => (isColumnId(id) ? columnLabel[id]() : id);
/** The stored order, known columns only, with any added since it was saved at its end. */
const orderOf = (stored: ReadonlyArray<string>): Array<ColumnId> => {
  const known = stored.filter(isColumnId);
  return [...known, ...COLUMN_IDS.filter((id) => !known.includes(id))];
};

const ROW_HEIGHT = 40;
const RESIZE_STEP = 16;

export function TransactionTable({
  groups,
  ledger,
}: {
  groups: ReadonlyArray<DayGroup>;
  ledger: Ledger;
}) {
  const { open } = route.useSearch();
  const navigate = route.useNavigate();
  const scrollRef = useRef<HTMLDivElement>(null);
  const main = ledger.currencyOf(ledger.currency);
  const layout = useSelector(transactionColumns.atom);

  const data = useMemo(() => groups.flatMap((group) => group.transactions), [groups]);
  const state = useMemo(
    () => ({
      columnOrder: orderOf(layout.order),
      columnSizing: layout.sizes,
      columnVisibility: Object.fromEntries(layout.hidden.map((id) => [id, false])),
    }),
    [layout],
  );
  const save = (next: Partial<typeof layout>) =>
    transactionColumns.set({ ...transactionColumns.atom.get(), ...next });
  const table = useTable({
    features,
    columns,
    data,
    getRowId: (t) => t.id,
    columnResizeMode: "onChange",
    state,
    onColumnOrderChange: (updater: Updater<Array<string>>) =>
      save({ order: functionalUpdate(updater, state.columnOrder) }),
    onColumnSizingChange: (updater: Updater<Record<string, number>>) =>
      save({ sizes: functionalUpdate(updater, state.columnSizing) }),
    onColumnVisibilityChange: (updater: Updater<Record<string, boolean>>) =>
      save({
        hidden: Object.entries(functionalUpdate(updater, state.columnVisibility))
          .filter(([, visible]) => !visible)
          .map(([id]) => id),
      }),
  });

  const visible = table.getVisibleLeafColumns();
  // Each column at its width when the card has room, the last taking what is left over so the
  // amounts end on the table's right edge. With less room the columns give way down to their
  // minimum widths (the grid shrinks a `minmax` track toward its minimum), and only then does the
  // table scroll sideways: beside the accounts panel and the form, the amounts stay in view.
  const minOf = (column: (typeof visible)[number]) => column.columnDef.minSize ?? 0;
  const template = visible
    .map((column, index) =>
      index === visible.length - 1
        ? `minmax(${minOf(column)}px, 1fr)`
        : `minmax(${minOf(column)}px, ${column.getSize()}px)`,
    )
    .join(" ");
  const gridStyle: React.CSSProperties & { "--columns": string } = {
    "--columns": template,
    // the minimums and the rows' 12px insets
    minWidth: visible.reduce((sum, column) => sum + minOf(column), 0) + 24,
  };

  const restored = useElementScrollRestoration({ id: "transaction-table" });
  const { items, rowCount, current, setCursor, move, virtualizer } = useDayList({
    groups,
    scrollRef,
    rowHeight: ROW_HEIGHT,
    preferred: open,
    initialOffset: restored?.scrollY,
    overscan: 10,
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

  // the column being dragged onto another, by id
  const [dragged, setDragged] = useState<string | null>(null);
  const moveColumn = (id: string, to: number) => {
    const order = table.getVisibleLeafColumns().map((c) => c.id);
    const rest: Array<string> = state.columnOrder.filter((c) => c !== id);
    // place it before the visible column now at `to`, or after the last one
    const target = order.filter((c) => c !== id)[to];
    const at = target === undefined ? rest.length : rest.indexOf(target);
    table.setColumnOrder([...rest.slice(0, at), id, ...rest.slice(at)]);
  };

  return (
    <div
      ref={scrollRef}
      data-scroll-restoration-id="transaction-table"
      className="mx-[calc(var(--page-gutter)*-1)] min-h-0 flex-1 overflow-auto px-[calc(var(--page-gutter)-24px)] pb-16 glass:mx-0 glass:mb-2 glass:rounded-panel glass:bg-card glass:px-3 glass:pb-3"
      role="table"
      aria-label={m.nav_transactions()}
      aria-rowcount={rowCount}
    >
      <div style={gridStyle}>
        <div
          role="row"
          className="sticky top-0 z-10 group/head grid grid-cols-(--columns) bg-card px-3"
        >
          {table.getHeaderGroups()[0]?.headers.map((header, index) => (
            <ColumnHeader
              key={header.id}
              header={header}
              index={index}
              dragging={dragged === header.id}
              onDragStart={() => setDragged(header.id)}
              onDragEnd={() => setDragged(null)}
              onDrop={() => {
                if (dragged && dragged !== header.id) {
                  moveColumn(dragged, index);
                }
                setDragged(null);
              }}
            />
          ))}
        </div>

        <div
          role="rowgroup"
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
                style={{ transform: `translateY(${virtual.start}px)` }}
              >
                {item.kind === "day" ? (
                  <div role="row">
                    <div role="cell">
                      <div className="px-3">
                        <DayHeader group={item.group} currency={main} first={virtual.index === 0} />
                      </div>
                    </div>
                  </div>
                ) : (
                  <TableRow
                    transaction={item.transaction}
                    ledger={ledger}
                    columns={visible.map((c) => c.id)}
                    selected={open === item.key}
                    render={
                      <Link
                        to="/transactions"
                        search={(prev) => ({
                          ...prev,
                          open: item.key,
                          copy: undefined,
                        })}
                        role="row"
                        aria-current={open === item.key ? "true" : undefined}
                        tabIndex={current === item.key ? 0 : -1}
                        onFocus={() => setCursor(item.key)}
                      />
                    }
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * A column's heading: dragged onto another to move there, its right edge a handle that resizes it
 * by pointer or, focused, by the arrow keys.
 */
function ColumnHeader({
  header,
  index,
  dragging,
  onDragStart,
  onDragEnd,
  onDrop,
}: {
  header: Header<typeof features, Transaction, unknown>;
  index: number;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDrop: () => void;
}) {
  const handle = useRef<HTMLDivElement>(null);
  const column = header.column;
  const label = labelOf(column.id);
  const resizeBy = (delta: number) =>
    column.getCanResize() &&
    header.getContext().table.setColumnSizing((sizes) => ({
      ...sizes,
      [column.id]: Math.max(column.columnDef.minSize ?? 0, column.getSize() + delta),
    }));
  useHotkey("ArrowLeft", () => resizeBy(-RESIZE_STEP), { target: handle });
  useHotkey("ArrowRight", () => resizeBy(RESIZE_STEP), { target: handle });
  const resize = header.getResizeHandler();

  return (
    <div
      role="columnheader"
      aria-colindex={index + 1}
      draggable
      onDragStart={(event) => {
        // a press on the resize handle resizes; it does not pick the column up
        if (column.getIsResizing()) {
          return event.preventDefault();
        }
        event.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        onDrop();
      }}
      className={cn(
        "relative flex h-10 cursor-grab items-center px-3 type-label text-muted-foreground select-none active:cursor-grabbing",
        column.id === "amount" && "justify-end",
        dragging && "opacity-50",
      )}
    >
      <span className="truncate">{label}</span>
      {/* the handle is not a control a primitive provides: a strip on the column's edge */}
      <div
        ref={handle}
        role="separator"
        aria-orientation="vertical"
        aria-label={m.tx_column_resize({ column: label })}
        aria-valuenow={column.getSize()}
        aria-valuemin={column.columnDef.minSize}
        tabIndex={0}
        onMouseDown={resize}
        onTouchStart={resize}
        onDoubleClick={() => column.resetSize()}
        className={cn(
          "absolute inset-y-2 -right-1 z-10 w-2 cursor-col-resize touch-none rounded-full outline-none after:absolute after:inset-y-0 after:left-1/2 after:w-px after:-translate-x-1/2 after:bg-border after:opacity-0 group-hover/head:after:opacity-100 focus-visible:after:opacity-100 hover:after:w-0.5 hover:after:bg-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
          column.getIsResizing() && "after:w-0.5 after:bg-ring",
        )}
      />
    </div>
  );
}

/**
 * Columns, for the toolbar: each column on or off and moved left or right, then Reset. It writes
 * the layout the table reads (`transactionColumns`), so it needs no table of its own.
 */
export function ColumnsMenu() {
  const layout = useSelector(transactionColumns.atom);
  const columns = orderOf(layout.order);
  const shownCount = columns.filter((id) => !layout.hidden.includes(id)).length;
  const save = (next: Partial<typeof layout>) => transactionColumns.set({ ...layout, ...next });
  const move = (id: ColumnId, step: 1 | -1) => {
    const next = columns.filter((c) => c !== id);
    next.splice(columns.indexOf(id) + step, 0, id);
    save({ order: next });
  };
  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <Button
                  variant="quiet"
                  size="icon-sm"
                  aria-label={m.tx_columns()}
                  className="shrink-0"
                />
              }
            />
          }
        >
          <IoOptions />
        </TooltipTrigger>
        <TooltipContent>{m.tx_columns()}</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="w-64 gap-1 p-2">
        <ul className="flex flex-col" aria-label={m.tx_columns()}>
          {columns.map((id, index) => {
            const label = columnLabel[id]();
            const on = !layout.hidden.includes(id);
            return (
              <li key={id} className="flex items-center gap-1 py-1 pr-1 pl-2">
                <Label className="flex flex-1 items-center gap-3 py-1 font-normal">
                  <Checkbox
                    checked={on}
                    // one column always stays
                    disabled={on && shownCount === 1}
                    onCheckedChange={(checked) =>
                      save({
                        hidden: checked
                          ? layout.hidden.filter((h) => h !== id)
                          : [...layout.hidden, id],
                      })
                    }
                  />
                  {label}
                </Label>
                <Button
                  variant="quiet"
                  size="icon-xs"
                  aria-label={m.tx_column_move_left({ column: label })}
                  disabled={index === 0}
                  onClick={() => move(id, -1)}
                >
                  <IoChevronBack />
                </Button>
                <Button
                  variant="quiet"
                  size="icon-xs"
                  aria-label={m.tx_column_move_right({ column: label })}
                  disabled={index === columns.length - 1}
                  onClick={() => move(id, 1)}
                >
                  <IoChevronForward />
                </Button>
              </li>
            );
          })}
        </ul>
        <Separator className="my-1" />
        <Button
          variant="ghost"
          size="sm"
          className="justify-start"
          onClick={() => transactionColumns.set({ order: [], sizes: {}, hidden: [] })}
        >
          {m.tx_columns_reset()}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

/** One transaction as a line of the visible columns, in their order. */
function TableRow({
  transaction: t,
  ledger,
  columns,
  selected,
  render,
}: {
  transaction: Transaction;
  ledger: Ledger;
  columns: ReadonlyArray<string>;
  selected: boolean;
  render: React.ComponentProps<typeof Row>["render"];
}) {
  const parts = transactionParts(t, ledger);
  const { movement } = parts;

  const cell = (id: string) => {
    switch (id) {
      case "category":
        return (
          <span className="flex min-w-0 items-center gap-3">
            <CategoryChip
              size="sm"
              movement={movement}
              category={parts.category}
              tagsById={ledger.tagsById}
            />
            <span className="truncate">{parts.label}</span>
            {/* a deleted row (`deleted=true`) is faded with its amounts struck, and says so */}
            {t.deleted && <span className="shrink-0 text-muted-foreground">{m.tx_deleted()}</span>}
          </span>
        );
      case "account":
        return <span className="truncate">{parts.account}</span>;
      case "payee":
        return <span className="truncate">{parts.payee}</span>;
      case "comment":
        return <span className="truncate text-muted-foreground">{t.comment}</span>;
      case "amount": {
        const amount = shownAmount(t, movement);
        const counter = counterAmount(t, movement);
        const paid = originalAmount(t, movement);
        const second = counter ?? paid;
        return (
          <span className="flex min-w-0 items-baseline justify-end gap-1.5 whitespace-nowrap">
            {second && (
              <Amount
                value={second}
                currency={ledger.currencyOf(second.instrument)}
                tone="muted"
                size="label"
                struck={t.deleted}
              />
            )}
            <Amount
              value={amount}
              currency={ledger.currencyOf(amount.instrument)}
              tone={movement === "income" ? "income" : "plain"}
              struck={t.deleted}
            />
          </span>
        );
      }
      default:
        return null;
    }
  };

  return (
    <Row
      density="compact"
      data-id={t.id}
      selected={selected}
      dimmed={t.deleted}
      render={render}
      className="grid grid-cols-(--columns) gap-0 py-0"
    >
      {columns.map((id) => (
        <div
          key={id}
          role="cell"
          className={cn("flex min-w-0 items-center px-3", id === "amount" && "justify-end")}
        >
          {cell(id)}
        </div>
      ))}
    </Row>
  );
}
