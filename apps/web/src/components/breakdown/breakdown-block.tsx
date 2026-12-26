import { CaretDownIcon } from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useCallback, useRef, useState } from "react";

import { Amount } from "#/components/money/amount.tsx";
import { Row } from "#/components/row.tsx";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "#/components/ui/collapsible.tsx";
import { ScrollArea } from "#/components/ui/scroll-area.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import type { MonthBreakdown } from "#/lib/breakdown.ts";
import { formatChange, formatPercent } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import { m } from "#/shared/i18n/messages.js";

import { Bubbles } from "./bubbles.tsx";
import { Donut } from "./donut.tsx";
import {
  breakdownItems,
  REST_KEY,
  sliceOf,
  type BreakdownItem,
  type BreakdownSlice,
  type FocusLink,
} from "./items.ts";
import { LineChip } from "./line-chip.tsx";
import { Tiles } from "./tiles.tsx";

// A month's breakdown as a chart and a ranked list side by side (DESIGN.md, Charts), never behind a
// toggle: on the Overview for income and expenses, in Analytics with a choice of chart. The two are
// linked: hovering a slice, arc, tile or bubble highlights its row (a subcategory's row, and its
// category's), and hovering or focusing a row highlights its mark. Beside the donut, a readout
// gives the hovered line or subcategory, or the total. The list gives every exact figure, so it is also the
// chart's text alternative; a category with subcategories expands to them in place. Side by side
// when the block is wide enough, the list under the chart when it is not.
//
// `steady` keeps the block one size whatever it shows (Breakdown, where a card sits beside it):
// every chart takes the same column, the width the list of at most 28rem leaves, so switching the
// chart moves nothing and tiles and bubbles get the room the donut does; the donut and its readout
// sit centred in it as one block, so a readout wrapped under the ring starts where the ring does. From `sm` the list is a box of eight lines, the most it shows folded, so
// a month or a chart type of fewer lines changes no height, and an opened category scrolls inside
// it instead of growing it. On a phone, where an inner scroller would fight the page's and empty
// rows would leave a band of nothing, the list is as long as its lines.

export type BreakdownChart = "donut" | "tiles" | "bubbles";

export function BreakdownBlock({
  breakdown,
  ledger,
  title,
  detail,
  chart = "donut",
  replacement,
  donutSize = 240,
  showChange = false,
  steady = false,
  short = false,
  className,
}: {
  breakdown: MonthBreakdown;
  ledger: Ledger;
  /** The readout's caption when nothing is hovered: "Expenses". */
  title: string;
  /** The line under the readout's total: the month. */
  detail?: string;
  chart?: BreakdownChart;
  /** A chart of another shape in the chart's place (Analytics' Trend), not linked to the list. */
  replacement?: React.ReactNode;
  donutSize?: number;
  /** Each row says how it changed against the month before. */
  showChange?: boolean;
  /** One size whatever the chart, the month or the open categories (see above). */
  steady?: boolean;
  /** The steady list is five lines before it scrolls, not eight: the Overview's glance. */
  short?: boolean;
  className?: string;
}) {
  const locale = useSelector(localeAtom);
  const items = breakdownItems(breakdown, ledger);
  const currency = ledger.currencyOf(breakdown.total.instrument);
  const tone = breakdown.kind === "income" ? "income" : "plain";
  // What the chart's own focus points at, and what the list points at; the list wins while it
  // points, so a row whose category has no mark of its own (a split tile) still reads as itself.
  const [chartActive, setChartActive] = useState<string | null>(null);
  const [listActive, setListActive] = useState<string | null>(null);
  const active = listActive ?? chartActive;
  const link = useRef<FocusLink["current"]>(null);
  const point = useCallback((key: string | null) => {
    setListActive(key);
    link.current?.(key);
  }, []);
  const hovered = sliceOf(items, active);
  const label = m.breakdown_chart_label({ title, month: detail ?? "" });

  const wide = chart !== "donut" || replacement !== undefined;
  const list = (
    <RankedList
      items={items}
      active={hovered}
      onPoint={replacement ? undefined : point}
      tone={tone}
      ledger={ledger}
      showChange={showChange}
      unit={breakdown.unit}
    />
  );
  return (
    <div className={cn("@container/block", className)}>
      <div
        className={cn(
          "grid items-center gap-6",
          short
            ? "gap-4 @[38rem]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] @[72rem]:grid-cols-[minmax(0,1fr)_28rem]"
            : steady
              ? // one split whatever the chart, so switching it moves neither the list nor the
                // chart's edge: the list no wider than its rows read well, the chart the rest
                "@3xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]"
              : wide
                ? "@3xl:grid-cols-[minmax(0,1fr)_26rem]"
                : "@[44rem]:grid-cols-[auto_minmax(0,1fr)]",
        )}
      >
        {replacement ??
          (chart === "tiles" ? (
            <Tiles
              items={items}
              label={label}
              currency={currency}
              tone={tone}
              onActiveChange={setChartActive}
              link={link}
            />
          ) : chart === "bubbles" ? (
            <Bubbles
              items={items}
              label={label}
              currency={currency}
              tone={tone}
              onActiveChange={setChartActive}
              link={link}
            />
          ) : (
            // The readout beside the ring, not in its hole: a total of seven figures and a long
            // name do not fit in a hole, and beside it they need not shrink. It is as wide as the
            // total or 12rem, whichever is more, and its names truncate inside that, so hovering
            // from line to line moves nothing. The ring takes what the readout leaves, up to
            // `donutSize`; below 10rem it gives up the row and the readout wraps under it
            // (10rem + 1.5rem gap + 12rem = 23.5rem). Centred, a wrapped readout centres under the
            // ring. Only `steady` sits in a column of its own width to query: an `auto` column
            // sizes to its content, which a query container cannot report.
            <div className={cn(steady && "@container/donut")}>
              <div
                className={cn(
                  "flex flex-wrap items-center gap-6",
                  short ? "gap-3 justify-center" : steady && "@3xl/block:justify-center",
                )}
              >
                <div
                  // grows from 10rem to `donutSize`; its intrinsic width is `donutSize`, so an `auto`
                  // grid column sizes to a full ring rather than to whatever the chart last measured
                  className={cn(
                    "grow contain-inline-size",
                    short ? "min-w-28 basis-28" : "min-w-40 basis-40",
                  )}
                  style={{ maxWidth: donutSize, containIntrinsicInlineSize: donutSize }}
                >
                  <Donut items={items} label={label} onActiveChange={setChartActive} link={link} />
                </div>
                <div
                  aria-live="polite"
                  className={cn(
                    "flex flex-col gap-0.5",
                    short
                      ? "min-w-36"
                      : "min-w-48 @3xl/block:@max-[23.5rem]/donut:items-center @3xl/block:@max-[23.5rem]/donut:text-center",
                  )}
                >
                  <span className="w-0 min-w-full truncate type-label font-normal text-muted-foreground">
                    {hovered?.label ?? title}
                  </span>
                  <Amount
                    value={hovered?.total ?? breakdown.total}
                    currency={currency}
                    tone={tone}
                    size="title"
                  />
                  <span className="w-0 min-w-full truncate type-label font-normal text-muted-foreground">
                    {hovered
                      ? hovered.share === null
                        ? ""
                        : formatPercent(hovered.share, locale)
                      : short
                        ? ""
                        : (detail ?? "")}
                  </span>
                </div>
              </div>
            </div>
          ))}
        {steady ? (
          // the hover wash runs 12px past the text either side, so the box does too; an edge with
          // more beyond it fades
          <ScrollArea
            className={cn(
              "-mx-3 [--fade-end:0px] [--fade-start:0px] data-overflow-y-end:[--fade-end:--spacing(6)] data-overflow-y-start:[--fade-start:--spacing(6)] sm:[mask-image:linear-gradient(to_bottom,transparent,black_var(--fade-start),black_calc(100%-var(--fade-end)),transparent)]",
              short
                ? "sm:h-[calc(var(--spacing-row-compact)*5)]"
                : "sm:h-[calc(var(--spacing-row-compact)*8)]",
            )}
          >
            {/* beside the chart a short list sits level with it, as the donut sits in its box */}
            <div className="flex min-h-full flex-col @3xl:justify-center">{list}</div>
          </ScrollArea>
        ) : (
          <div className="-mx-3 min-w-0">{list}</div>
        )}
      </div>
    </div>
  );
}

function RankedList({
  items,
  active,
  onPoint,
  tone,
  ledger,
  showChange,
  unit,
}: {
  unit: MonthBreakdown["unit"];
  items: readonly BreakdownItem[];
  active: BreakdownSlice | undefined;
  onPoint?: (key: string | null) => void;
  tone: "income" | "plain";
  ledger: Ledger;
  showChange: boolean;
}) {
  if (items.length === 0)
    return <p className="px-3 py-2 text-muted-foreground">{m.overview_nothing({ unit })}</p>;
  return (
    // One grid for the whole list, each row a subgrid of it: the name takes what is left and
    // truncates only when nothing is, and each figure column is as wide as its widest figure.
    <ol
      className={cn(
        "grid min-w-0",
        showChange
          ? "grid-cols-[minmax(0,1fr)_auto_auto_auto] max-sm:grid-cols-[minmax(0,1fr)_auto_auto]"
          : "grid-cols-[minmax(0,1fr)_auto_auto]",
      )}
      onMouseLeave={() => onPoint?.(null)}
    >
      {items.map((item) =>
        item.children.length > 0 ? (
          <ExpandableLine
            key={item.key}
            item={item}
            active={active}
            onPoint={onPoint}
            tone={tone}
            ledger={ledger}
            showChange={showChange}
          />
        ) : (
          <li key={item.key} className={subgrid}>
            <Line
              slice={item}
              change={item.change}
              highlighted={active?.key === item.key}
              onPoint={onPoint}
              tone={tone}
              ledger={ledger}
              showChange={showChange}
              // focusable, so a keyboard reader can light up a line in the chart as a pointer does
              render={onPoint ? <div tabIndex={0} /> : undefined}
            />
          </li>
        ),
      )}
    </ol>
  );
}

const subgrid = "col-span-full grid grid-cols-subgrid";

/**
 * A category with subcategories: its row opens and closes them in place (Enter or Space, or the
 * right and left arrows), and they follow it indented, each with its own figures.
 */
function ExpandableLine({
  item,
  active,
  onPoint,
  tone,
  ledger,
  showChange,
}: {
  item: BreakdownItem;
  active: BreakdownSlice | undefined;
  onPoint?: (key: string | null) => void;
  tone: "income" | "plain";
  ledger: Ledger;
  showChange: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLLIElement>(null);
  // the subcategories open under the row, out of sight when it is the last one in view: bring them
  // in, scrolling no more than that
  const toggle = (next: boolean) => {
    setOpen(next);
    if (next) requestAnimationFrame(() => root.current?.scrollIntoView({ block: "nearest" }));
  };
  useHotkey("ArrowRight", () => toggle(true), { target: trigger });
  useHotkey("ArrowLeft", () => toggle(false), { target: trigger });
  return (
    <Collapsible open={open} onOpenChange={toggle} render={<li ref={root} />} className={subgrid}>
      <Line
        slice={item}
        change={item.change}
        highlighted={active?.group === item.key}
        open={open}
        onPoint={onPoint}
        tone={tone}
        ledger={ledger}
        showChange={showChange}
        render={<CollapsibleTrigger ref={trigger} />}
      />
      <CollapsibleContent render={<ul />} className={cn(subgrid, "[&[hidden]]:hidden")}>
        {item.children.map((child) => (
          <li key={child.key} className={subgrid}>
            <Line
              slice={child}
              change={null}
              // the subcategory's icon in its category's colour, as ZenMoney shows it; a folded
              // line keeps its own
              chipColor={item.key === REST_KEY ? undefined : item.color}
              nested
              highlighted={active?.key === child.key}
              onPoint={onPoint}
              tone={tone}
              ledger={ledger}
              showChange={showChange}
              render={onPoint ? <div tabIndex={0} /> : undefined}
            />
          </li>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

function Line({
  slice,
  change,
  chipColor,
  nested = false,
  open,
  highlighted,
  onPoint,
  tone,
  ledger,
  showChange,
  render,
}: {
  slice: BreakdownSlice;
  change: number | null;
  /** The chip's colour when it is not the line's own. */
  chipColor?: string;
  nested?: boolean;
  /** Set for a row that opens its subcategories. */
  open?: boolean;
  highlighted: boolean;
  onPoint?: (key: string | null) => void;
  tone: "income" | "plain";
  ledger: Ledger;
  showChange: boolean;
  render?: React.ComponentProps<typeof Row>["render"];
}) {
  const locale = useSelector(localeAtom);
  return (
    <Row
      density="compact"
      highlighted={highlighted}
      render={render}
      onMouseEnter={() => onPoint?.(slice.key)}
      onFocus={() => onPoint?.(slice.key)}
      onBlur={() => onPoint?.(null)}
      className={subgrid}
    >
      <span className={cn("flex min-w-0 items-center gap-3", nested && "pl-11")}>
        <LineChip slice={slice} color={chipColor ?? slice.color} ledger={ledger} />
        <span className="min-w-0 truncate">{slice.label}</span>
        {open !== undefined && (
          <CaretDownIcon
            aria-hidden
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        )}
      </span>
      {showChange && (
        <span className="text-right type-label font-normal text-muted-foreground tabular-nums max-sm:hidden">
          {change === null ? "" : formatChange(change, locale)}
        </span>
      )}
      <span className="text-right type-label font-normal text-muted-foreground tabular-nums">
        {slice.share === null ? "" : formatPercent(slice.share, locale)}
      </span>
      <Amount
        value={slice.total}
        currency={ledger.currencyOf(slice.total.instrument)}
        tone={tone}
        className="text-right"
      />
    </Row>
  );
}
