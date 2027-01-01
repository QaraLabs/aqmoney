import { IoArrowForward, IoChevronDown } from "react-icons/io5";
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { createContext, use, useCallback, useMemo, useState } from "react";

import { ArchivedToggle } from "#/components/archived-toggle.tsx";
import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "#/components/ui/card.tsx";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "#/components/ui/context-menu.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "#/components/ui/table.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useAnalyticsData } from "@aqmoney/core/hooks/use-analytics-data.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "@aqmoney/core/hooks/use-today.ts";
import { CREDIT_PAYMENTS_KEY, monthBreakdown } from "@aqmoney/core/lib/breakdown.ts";
import type { BreakdownKind } from "@aqmoney/core/lib/breakdown.ts";
import { categoryColor } from "@aqmoney/core/lib/category.ts";
import { formatMonth } from "@aqmoney/core/lib/format-date.ts";
import { dateFormat } from "@aqmoney/core/lib/intl.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import { currencyFormat, includeCreditPayments } from "@aqmoney/core/lib/device-preferences.ts";
import { amountInputText, formatMoneyParts } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { monthRange, monthSchema, shiftMonth } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import type { TransactionFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import { useBudgets, useSaveBudget } from "@aqmoney/core/shared/api/zenmoney/budgets.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "@aqmoney/core/shared/api/zenmoney/reminders.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { copiedRow, leftOfPlan } from "@aqmoney/core/budget/budget.ts";
import { budgetYear, yearMonths } from "@aqmoney/core/budget/budget-year.ts";
import type { YearCell, YearLine, YearView } from "@aqmoney/core/budget/budget-year.ts";
import { PlanField } from "./plan-field.tsx";

// The year's budget as one table (DESIGN.md, Budget): income, then expenses, each with its total and
// its categories, and income less expenses at the foot; the twelve months across. A month up to
// this one has its plan, what came in or went out, and what is left; a month ahead has its plan
// only. A plan is typed in its cell (`PlanField`), and its context menu copies it to the next
// month or to every month left in the year. The category column stays put while the months scroll.
// Figures leave the currency out; the card names it once.
//
// No figure is ever cut. Every figure column is as wide as the year's longest figure, and the
// category column takes what is left of the card's width after the whole figure columns that fit
// (CSS `mod()` against the container's width); the months snap to a column's edge as they scroll.
// So at rest the card shows whole columns only, at any width.

type Figures = Pick<YearCell, "plan" | "actual" | "inPlan">;
type NetFigures = Omit<Figures, "inPlan">;
type Part = "plan" | "actual" | "left";

type Row =
  | {
      readonly id: string;
      readonly type: "section";
      readonly kind: BreakdownKind;
      readonly cells: ReadonlyArray<Figures>;
    }
  | {
      readonly id: string;
      readonly type: "line";
      readonly kind: BreakdownKind;
      readonly line: YearLine;
      readonly cells: ReadonlyArray<YearCell>;
    }
  | { readonly id: string; readonly type: "net"; readonly cells: ReadonlyArray<NetFigures> };

const features = tableFeatures({});
const helper = createColumnHelper<typeof features, Row>();
const NO_ROWS: Array<Row> = [];

// A month's columns: what a month up to this one shows, or a month ahead.
// Under a filter only what was recorded shows, as a limit covers every account.
const partsOf = (month: Month, now: Month, filtered: boolean): ReadonlyArray<Part> =>
  filtered ? ["actual"] : month <= now ? ["plan", "actual", "left"] : ["plan"];

function columnsFor(year: number, now: Month, filtered: boolean) {
  const months = yearMonths(year);
  return helper.columns([
    helper.display({
      id: "category",
      header: () => null,
      cell: ({ row }) => <CategoryCell row={row.original} />,
    }),
    ...months
      .slice(0, filtered ? months.filter((month) => month <= now).length : 12)
      .map((month, index) =>
        helper.group({
          id: month,
          header: () => <MonthName month={month} />,
          columns: partsOf(month, now, filtered).map((part) =>
            helper.display({
              id: `${month}:${part}`,
              header: () =>
                part === "plan"
                  ? m.plan_year_plan()
                  : part === "actual"
                    ? m.plan_year_actual()
                    : m.plan_budget_left(),
              cell: ({ row }) => (
                <FigureCell row={row.original} months={months} index={index} part={part} />
              ),
            }),
          ),
        }),
      ),
  ]);
}

// What the cells read beside their row: the ledger, and the sections folded away.
const BudgetTableContext = createContext<{
  ledger: Ledger;
  collapsed: ReadonlySet<BreakdownKind>;
  toggle: (kind: BreakdownKind) => void;
} | null>(null);

function useBudgetTable() {
  const context = use(BudgetTableContext);
  if (!context) {
    throw new Error("BudgetTable cells render inside BudgetTable");
  }
  return context;
}

export function BudgetTable({
  ledger,
  base,
  year,
  filters,
}: {
  ledger: Ledger;
  base: Instrument;
  year: number;
  /** With any, only what was recorded shows, as in the month's budget. */
  filters: TransactionFilters | undefined;
}) {
  const filtered = filters !== undefined;
  const today = useToday();
  const startDay = ledger.user.monthStartDay;
  const now = useCurrentMonth(startDay);
  const first = monthSchema.parse(`${year}-01`);
  const december = monthSchema.parse(`${year}-12`);
  // actuals up to this month; a year ahead has none
  const last = now < first ? first : now < december ? now : december;
  const { transactions, ctx } = useAnalyticsData(ledger, base, first, last, today, filters);
  const budgets = useBudgets(first, december).data;
  const markers = useReminderMarkers({
    from: monthRange(first, startDay).from,
    to: monthRange(december, startDay).to,
  }).data;
  const [showArchived, setShowArchived] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<BreakdownKind>>(new Set());
  const withRepayments = useSelector(includeCreditPayments.atom);

  const view = useMemo(
    () =>
      transactions && budgets && markers
        ? budgetYear({
            year,
            monthStartDay: startDay,
            currency: ledger.currency,
            rates: ledger.instruments,
            tags: ledger.tags,
            tagsById: ledger.tagsById,
            accountsById: ledger.accountsById,
            budgets: filtered ? [] : budgets,
            markers: filtered ? [] : markers,
            repaymentRates: withRepayments ? ctx.rates : undefined,
            breakdown: (month, kind) =>
              month > now
                ? undefined
                : monthBreakdown(transactions, month, kind, "category", ctx, {
                    includeCreditPayments: withRepayments,
                  }),
          })
        : undefined,
    [transactions, budgets, markers, year, startDay, now, ledger, ctx, filtered, withRepayments],
  );
  const rows = useMemo(
    () =>
      view
        ? rowsOf(view, collapsed, showArchived).filter(
            (row) =>
              !filtered || row.type !== "line" || row.cells.some((cell) => cell.actual.units !== 0),
          )
        : NO_ROWS,
    [view, collapsed, showArchived, filtered],
  );
  const columns = useMemo(() => columnsFor(year, now, filtered), [year, now, filtered]);
  const locale = useSelector(localeAtom);
  const format = useSelector(currencyFormat.atom);
  // the widest figure, in `ch`: as the cell shows it (`Amount`, with a sign) or a plan field types
  // it. A digit or sign counts 1ch (Inter's tabular digits are a little narrower), a separator half.
  const figureCh = useMemo(() => {
    if (!view) {
      return 0;
    }
    const currency = ledger.currencyOf(ledger.currency);
    const width = (text: string) => text.length - text.replaceAll(/[\d+\u2212-]/g, "").length / 2;
    const shown = (value: Money) => {
      const parts = formatMoneyParts(value, currency, locale, { sign: "always", format });
      return width(parts.sign + parts.integer + parts.fraction);
    };
    // a plan is also typed in its field, with every decimal it has
    const figures = (cells: ReadonlyArray<NetFigures>) =>
      cells.flatMap((cell) => [
        Math.max(shown(cell.plan), width(amountInputText(cell.plan.units, locale))),
        shown(cell.actual),
      ]);
    const withLeft = (cells: ReadonlyArray<Figures>, kind: BreakdownKind) => [
      ...figures(cells),
      ...cells.map((cell) => shown(leftOfPlan(kind, cell).value)),
    ];
    const side = (kind: BreakdownKind) => [
      ...withLeft(view[kind].totals, kind),
      ...view[kind].lines.flatMap((line) => withLeft(line.cells, kind)),
    ];
    return Math.max(...side("income"), ...side("expense"), ...figures(view.net));
  }, [view, ledger, locale, format]);
  const table = useTable({ features, columns, data: rows, getRowId: (row) => row.id });
  const context = useMemo(
    () => ({
      ledger,
      collapsed,
      toggle: (kind: BreakdownKind) =>
        setCollapsed((prev) => {
          const next = new Set(prev);
          if (!next.delete(kind)) {
            next.add(kind);
          }
          return next;
        }),
    }),
    [ledger, collapsed],
  );
  // this year opens on last month and this one, the category column beside them; another on
  // January. The month's header scrolls it into place as it mounts (once per year: its id names it).
  const start = now > first && now <= december ? shiftMonth(now, -1) : first;
  const scrollTo = useCallback((th: HTMLTableCellElement | null) => {
    const container = th?.closest<HTMLElement>('[data-slot="table-container"]');
    const sticky = container?.querySelector("th");
    if (th && container) {
      container.scrollLeft = th.offsetLeft - (sticky?.offsetWidth ?? 0);
    }
  }, []);
  if (!view) {
    return null;
  }

  // a figure column fits the longest figure (or its header) and the field's and cell's padding;
  // the category column is 14rem at most, and narrows to 8rem on a small card to make room for them
  const widths: React.CSSProperties & Record<"--figure" | "--category-min" | "--category", string> =
    {
      "--figure": `calc(${Math.max(7, figureCh)}ch + 2rem + 2px)`,
      "--category-min": "clamp(8rem, 100cqw - 2 * var(--figure), 14rem)",
      "--category": "calc(var(--category-min) + mod(100cqw - var(--category-min), var(--figure)))",
    };
  const figureCount = table.getAllLeafColumns().length - 1;

  // a month opens with a rule, this month's in the primary colour: its header and its first column
  const edge = (id: string) => {
    const [month, part] = id.split(":");
    if (id === "category" || (part !== undefined && part !== (filtered ? "actual" : "plan"))) {
      return undefined;
    }
    return cn("border-l", month === now && "border-l-primary");
  };

  return (
    <BudgetTableContext value={context}>
      <Card>
        <CardHeader>
          <CardTitle>{m.plan_year_title({ year: String(year) })}</CardTitle>
          <CardDescription>
            {m.plan_year_currency({ currency: ledger.currencyOf(ledger.currency).shortTitle })}
          </CardDescription>
          {view &&
            (["income", "expense"] as const).some((kind) =>
              view[kind].lines.some((line) => line.tag?.archive),
            ) && (
              <CardAction>
                <ArchivedToggle open={showArchived} onChange={setShowArchived} />
              </CardAction>
            )}
        </CardHeader>
        <CardContent>
          {/* the table's scroll container is the child: it snaps to a column past the category */}
          <div
            style={widths}
            className="@container *:snap-x *:snap-mandatory *:scroll-ps-(--category)"
          >
            <Table
              className="table-fixed"
              style={{ width: `calc(var(--category) + ${figureCount} * var(--figure))` }}
            >
              <colgroup>
                {table.getAllLeafColumns().map((column) => (
                  <col
                    key={column.id}
                    className={column.id === "category" ? "w-(--category)" : "w-(--figure)"}
                  />
                ))}
              </colgroup>
              <TableHeader>
                {table.getHeaderGroups().map((group) => (
                  <TableRow key={group.id} className="hover:bg-transparent">
                    {group.headers.map((header) => (
                      <TableHead
                        key={header.id}
                        colSpan={header.colSpan}
                        ref={header.column.id === start ? scrollTo : undefined}
                        className={cn(
                          "h-9 px-2",
                          header.column.id === "category"
                            ? "sticky left-0 z-10 bg-card"
                            : header.subHeaders.length > 0
                              ? cn("text-center", header.column.id === now && "text-primary")
                              : "snap-start text-right type-label font-normal text-muted-foreground",
                          edge(header.column.id),
                        )}
                      >
                        {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className={cn(
                      // a total, whose sticky category cell has the same fill
                      row.original.type !== "line" &&
                        "bg-surface-raised font-medium hover:bg-surface-raised",
                    )}
                  >
                    {row.getAllCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        className={cn(
                          "h-10 px-2 py-1",
                          cell.column.id === "category"
                            ? cn(
                                "sticky left-0 z-10 overflow-hidden",
                                // over the card's own, as in the glass look the fill is see-through
                                "bg-card",
                                row.original.type !== "line" &&
                                  "bg-linear-to-r from-surface-raised to-surface-raised",
                              )
                            : "text-right",
                          edge(cell.column.id),
                        )}
                      >
                        <table.FlexRender cell={cell} />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </BudgetTableContext>
  );
}

// The rows in reading order: each side's total and, unless folded, its categories; then the net.
function rowsOf(
  view: YearView,
  collapsed: ReadonlySet<BreakdownKind>,
  showArchived: boolean,
): Array<Row> {
  const side = (kind: BreakdownKind): Array<Row> => {
    const section = view[kind];
    return [
      { id: kind, type: "section", kind, cells: section.totals },
      ...(collapsed.has(kind)
        ? []
        : section.lines
            .filter((line) => showArchived || !line.tag?.archive)
            .map((line): Row => ({
              id: `${kind}:${line.id}`,
              type: "line",
              kind,
              line,
              cells: line.cells,
            }))),
    ];
  };
  return [...side("income"), ...side("expense"), { id: "net", type: "net", cells: view.net }];
}

function MonthName({ month }: { month: Month }) {
  const locale = useSelector(localeAtom);
  const text = dateFormat(locale, {
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));
  return <>{text.charAt(0).toLocaleUpperCase(locale) + text.slice(1)}</>;
}

// The first column: a side's name with its fold button, a category, or the net.
function CategoryCell({ row }: { row: Row }) {
  const { ledger, collapsed, toggle } = useBudgetTable();
  if (row.type === "net") {
    return <span className="block truncate">{m.plan_year_net()}</span>;
  }
  if (row.type === "section") {
    const name = row.kind === "income" ? m.overview_income() : m.overview_expenses();
    const open = !collapsed.has(row.kind);
    return (
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate">{name}</span>
        <Button
          variant="quiet"
          size="icon-sm"
          aria-expanded={open}
          aria-label={open ? m.plan_year_collapse({ name }) : m.plan_year_expand({ name })}
          onClick={() => toggle(row.kind)}
        >
          <IoChevronDown className={cn("transition-transform", !open && "-rotate-90")} />
        </Button>
      </div>
    );
  }
  const { tag, role } = row.line;
  if (!tag) {
    return (
      <span className="block truncate pl-11 text-muted-foreground">
        {row.line.id === CREDIT_PAYMENTS_KEY ? m.overview_credit_payments() : m.tx_no_category()}
      </span>
    );
  }
  const archived = tag.archive && <span className="text-faint"> · {m.accounts_archived()}</span>;
  if (role === "own") {
    return (
      <span className="block truncate pl-11 text-muted-foreground">
        {m.plan_budget_own({ name: tag.title })}
        {archived}
      </span>
    );
  }
  return (
    <div className={cn("flex items-center gap-3", role === "child" && "pl-11")}>
      <IconChip size="sm" color={categoryColor(tag, ledger.tagsById)}>
        <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />
      </IconChip>
      <span className="min-w-0 truncate">
        {tag.title}
        {archived}
      </span>
    </div>
  );
}

// One figure of one month: the plan (a field where it can be typed), the actual, or what is left.
function FigureCell({
  row,
  months,
  index,
  part,
}: {
  row: Row;
  months: ReadonlyArray<Month>;
  index: number;
  part: Part;
}) {
  const { ledger } = useBudgetTable();
  const cell = row.cells[index];
  const month = months[index];
  if (!cell || !month) {
    return null;
  }
  if (row.type === "line" && part === "plan" && row.line.tag && row.line.role !== "sum") {
    return <PlanCell row={row} months={months} index={index} tag={row.line.tag.id} />;
  }
  // what is left, and spending over the plan, mean something only against a plan
  const planned = cell.plan.units !== 0;
  if (part === "left" && (row.type === "net" || !planned)) {
    return null;
  }
  // null in the net, which has no plan of its own to be over
  const figures = row.type === "net" ? null : row.cells[index];

  // what is left: an expense's plan less what was spent, negative when overspent; an income's
  // still to come, plain (falling short is not overspending), or what came in over it, in green
  const kind = row.type === "net" ? null : row.kind;
  const left = kind && figures && part === "left" ? leftOfPlan(kind, figures) : null;
  const value = left ? left.value : part === "plan" ? cell.plan : cell.actual;
  const tone =
    value.units === 0
      ? "muted"
      : kind === null
        ? value.units < 0
          ? "negative"
          : "plain"
        : left?.over
          ? kind === "expense"
            ? "negative"
            : "income"
          : kind === "expense" &&
              part === "actual" &&
              planned &&
              figures &&
              figures.inPlan.units > figures.plan.units
            ? "negative"
            : "plain";
  return <Amount value={value} currency={ledger.currencyOf(ledger.currency)} tone={tone} bare />;
}

// A category's plan for a month, typed in place, with the copy actions in its context menu.
function PlanCell({
  row,
  months,
  index,
  tag,
}: {
  row: Extract<Row, { type: "line" }>;
  months: ReadonlyArray<Month>;
  index: number;
  tag: string;
}) {
  const { ledger } = useBudgetTable();
  const locale = useSelector(localeAtom);
  const save = useSaveBudget();
  const cell = row.cells[index];
  const month = months[index];
  if (!cell || !month) {
    return null;
  }
  const name =
    row.line.role === "own"
      ? m.plan_budget_own({ name: row.line.tag?.title ?? "" })
      : (row.line.tag?.title ?? "");

  const copy = (count: number) => {
    const targets = months.slice(index + 1, index + 1 + count);
    save.mutate(
      targets.map((target, offset) =>
        copiedRow(
          { month: target, tag, kind: row.kind },
          cell.row,
          row.cells[index + 1 + offset]?.row,
          ledger.user.id,
        ),
      ),
      {
        onSuccess: () => toast.add({ title: m.plan_year_copied(), type: "success" }),
        onError: () =>
          toast.add({
            title: m.editor_save_failed(),
            description: m.editor_undone(),
            type: "error",
          }),
      },
    );
  };
  const last = index === months.length - 1;

  return (
    <ContextMenu>
      {/* the field stays selectable: the trigger's no-select would keep Safari from typing in it */}
      <ContextMenuTrigger
        render={<div />}
        // pulled out by the field's padding and border, so its figure ends on the totals' edge
        className="-mr-2.25 select-text"
      >
        <PlanField
          plan={cell.plan}
          locked={cell.locked}
          row={cell.row}
          month={month}
          tag={tag}
          kind={row.kind}
          user={ledger.user.id}
          label={m.plan_year_field({ name, month: formatMonth(month, locale) })}
        />
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem disabled={last} onClick={() => copy(1)}>
          <IoArrowForward />
          {m.plan_year_copy_next()}
        </ContextMenuItem>
        <ContextMenuItem disabled={last} onClick={() => copy(months.length)}>
          <IoArrowForward />
          {m.plan_year_copy_rest()}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
