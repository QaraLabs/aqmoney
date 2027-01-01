import { IoChevronDown } from "react-icons/io5";
import { useHotkey } from "@tanstack/react-hotkeys";
import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useCallback, useRef, useState } from "react";

import { Amount } from "#/components/money/amount.tsx";
import { Row } from "#/components/row.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "#/components/ui/collapsible.tsx";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { usePhone } from "#/hooks/use-phone.ts";
import type { MonthBreakdown } from "@aqmoney/core/lib/breakdown.ts";
import { formatChange, formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import type { TransactionFilters } from "@aqmoney/core/lib/transaction-filters.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Bubbles } from "./bubbles.tsx";
import { Donut } from "./donut.tsx";
import { breakdownItems, REST_KEY, sliceOf } from "@aqmoney/core/lib/breakdown-items.ts";
import type {
  BreakdownItem,
  BreakdownSlice,
  FocusLink,
} from "@aqmoney/core/lib/breakdown-items.ts";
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
// chart moves nothing and tiles and bubbles get the room the donut does.
// From `sm` the list keeps room for eight lines, the most it shows folded, so a month or a chart type
// of fewer lines changes no height; an opened category makes it longer.

type TransactionsSearch = TransactionFilters & {
  from: string;
  to: string;
  withoutEvents?: boolean | undefined;
};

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
  into,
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
  /** The Overview's glance: a smaller ring, and the whole list at its own height. */
  short?: boolean;
  /** What Transactions opens with from a category's row on a phone, where a press has no hover to light. */
  into?: TransactionsSearch;
  className?: string;
}) {
  const locale = useSelector(localeAtom);
  const phone = usePhone();
  const items = breakdownItems(breakdown, ledger);
  const currency = ledger.currencyOf(breakdown.total.instrument);
  const tone = breakdown.kind === "income" ? "income" : "plain";
  // What the chart's own focus points at, and what the list points at; the list wins while it
  // points, so a row whose category has no mark of its own (a split tile) still reads as itself.
  const [chartActive, setChartActive] = useState<string | null>(null);
  const [listActive, setListActive] = useState<string | null>(null);
  const active = listActive ?? chartActive;
  const link = useRef<FocusLink>(null);
  const setLink = useCallback((focus: FocusLink) => {
    link.current = focus;
  }, []);
  const point = useCallback((key: string | null) => {
    setListActive(key);
    link.current?.(key);
  }, []);
  const hovered = sliceOf(items, active);
  const readout = (
    <>
      <span className="w-0 min-w-full truncate type-label font-normal text-muted-foreground max-sm:text-[0.9375rem]/5">
        {hovered?.label ?? title}
      </span>
      <Amount
        value={hovered?.total ?? breakdown.total}
        currency={currency}
        tone={tone}
        size="title"
        whole={phone}
        className="max-sm:text-[1.625rem]/8"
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
    </>
  );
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
      into={phone ? into : undefined}
    />
  );
  return (
    <div
      className={cn(
        "@container/block",
        steady && "flex flex-col",
        // eight rows are as tall as every chart beside them (`BREAKDOWN_HEIGHT`)
        steady && !short && "sm:[--spacing-row-compact:48px]",
        className,
      )}
    >
      <div
        className={cn(
          steady
            ? // Two columns, whatever the chart, so switching it moves neither the list nor the
              // chart's edge.
              "grid flex-1 grid-cols-1 items-start gap-x-12 gap-y-8 @[38rem]:grid-cols-2"
            : "grid items-center gap-6",
          !steady &&
            (wide
              ? "@3xl:grid-cols-[minmax(0,1fr)_26rem]"
              : "@[44rem]:grid-cols-[auto_minmax(0,1fr)]"),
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
              onLink={setLink}
            />
          ) : chart === "bubbles" ? (
            <Bubbles
              items={items}
              label={label}
              currency={currency}
              tone={tone}
              onActiveChange={setChartActive}
              onLink={setLink}
            />
          ) : phone ? (
            // the iPhone app's: one ring with the readout in it
            <div className="relative mx-auto w-full max-w-58">
              <Donut
                single
                items={items}
                label={label}
                onActiveChange={setChartActive}
                onLink={setLink}
              />
              <div
                aria-live="polite"
                className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-12 text-center"
              >
                {readout}
              </div>
            </div>
          ) : (
            // The readout sits beside the ring: a total of seven figures and a long name do not
            // fit in a hole, and beside it they need not shrink. It is as wide as the
            // total or 12rem, whichever is more, and its names truncate inside that, so hovering
            // from line to line moves nothing. The ring takes what the readout leaves, up to
            // `donutSize`; below 10rem it gives up the row and the readout wraps under it.
            // Its middle is on the folded list's: opening a category makes the list longer and
            // leaves the ring where it is.
            <div
              className={cn("flex flex-wrap items-center gap-6", short && "gap-4")}
              style={{ minHeight: `calc(var(--spacing-row-compact) * ${items.length})` }}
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
                <Donut
                  items={items}
                  label={label}
                  onActiveChange={setChartActive}
                  onLink={setLink}
                />
              </div>
              <div
                aria-live="polite"
                className={cn("flex flex-col gap-0.5", short ? "min-w-36" : "min-w-48")}
              >
                {readout}
              </div>
            </div>
          ))}
        <div
          className={cn(
            "list-bleed min-w-0",
            steady && !short && "sm:min-h-[calc(var(--spacing-row-compact)*8)]",
            short && "@container/ranking",
          )}
        >
          {list}
        </div>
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
  into,
}: {
  unit: MonthBreakdown["unit"];
  into: TransactionsSearch | undefined;
  items: ReadonlyArray<BreakdownItem>;
  active: BreakdownSlice | undefined;
  onPoint?: (key: string | null) => void;
  tone: "income" | "plain";
  ledger: Ledger;
  showChange: boolean;
}) {
  // a bar's length is read against the longest
  const longest = Math.max(1, ...items.map((item) => item.total.units));
  if (items.length === 0) {
    return <p className="px-3 py-2 text-muted-foreground">{m.overview_nothing({ unit })}</p>;
  }
  return (
    // One grid for the whole list, each row a subgrid of it: the name takes what is left and
    // truncates only when nothing is, and each figure column is as wide as its widest figure.
    <div
      className={cn(
        "grid min-w-0",
        showChange
          ? "grid-cols-[minmax(0,1fr)_auto_auto_auto] max-sm:grid-cols-[minmax(0,1fr)_auto]"
          : "grid-cols-[minmax(0,1fr)_auto_auto] max-sm:grid-cols-[minmax(0,1fr)_auto] @max-[19rem]/ranking:grid-cols-[minmax(0,1fr)_auto]",
      )}
      onMouseLeave={() => onPoint?.(null)}
    >
      <ol className={subgrid}>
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
              longest={longest}
              into={into}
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
                longest={longest}
                render={leaf(item, into, onPoint)}
              />
            </li>
          ),
        )}
      </ol>
    </div>
  );
}

const subgrid = "col-span-full grid grid-cols-subgrid";

/** What a row that opens nothing renders as: the way to its category's transactions, or a focusable
 *  line, so a keyboard reader can light it up in the chart as a pointer does. */
function leaf(
  slice: BreakdownSlice,
  into: TransactionsSearch | undefined,
  onPoint: ((key: string | null) => void) | undefined,
) {
  if (into && slice.tag) {
    return <Link to="/transactions" search={{ ...into, categories: [slice.tag.id] }} />;
  }
  return onPoint ? <div tabIndex={0} /> : undefined;
}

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
  longest,
  into,
}: {
  item: BreakdownItem;
  active: BreakdownSlice | undefined;
  onPoint?: (key: string | null) => void;
  tone: "income" | "plain";
  ledger: Ledger;
  showChange: boolean;
  longest: number;
  into: TransactionsSearch | undefined;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLLIElement>(null);
  // the subcategories open under the row, out of sight when it is the last one in view: bring them
  // in, scrolling no more than that
  const toggle = (next: boolean) => {
    setOpen(next);
    if (next) {
      requestAnimationFrame(() => root.current?.scrollIntoView({ block: "nearest" }));
    }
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
        longest={longest}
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
              // what stands on the category itself has no filter of its own
              render={leaf(child, child.tag?.id === item.tag?.id ? undefined : into, onPoint)}
            />
          </li>
        ))}
        {into && item.tag && (
          <li className="col-span-full pl-11">
            <Button
              variant="quiet"
              size="sm"
              nativeButton={false}
              render={<Link to="/transactions" search={{ ...into, categories: [item.tag.id] }} />}
            >
              {m.overview_all_transactions()}
            </Button>
          </li>
        )}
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
  longest,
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
  /** The list's largest total, which a phone's bar is measured against; none for a subcategory. */
  longest?: number;
  render?: React.ComponentProps<typeof Row>["render"];
}) {
  const locale = useSelector(localeAtom);
  const phone = usePhone();
  return (
    <Row
      density="compact"
      highlighted={highlighted}
      render={render}
      onMouseEnter={() => onPoint?.(slice.key)}
      onFocus={() => onPoint?.(slice.key)}
      onBlur={() => onPoint?.(null)}
      // On a narrow Overview list, put the share under the amount to keep category names readable.
      className={cn(
        subgrid,
        "gap-y-1 max-sm:py-2.75 @max-[19rem]/ranking:gap-y-0 @max-[19rem]/ranking:py-1",
      )}
    >
      <span
        className={cn(
          "flex min-w-0 items-center gap-3 @max-[19rem]/ranking:row-span-2 @max-[19rem]/ranking:gap-1.5",
          nested && "pl-11 max-sm:pl-9 @max-[19rem]/ranking:pl-3",
        )}
      >
        <LineChip slice={slice} color={chipColor ?? slice.color} bare={phone} ledger={ledger} />
        <span className="min-w-0 truncate" title={slice.label}>
          {slice.label}
        </span>
        {open !== undefined && (
          <IoChevronDown
            aria-hidden
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        )}
      </span>
      {showChange && !phone && (
        <span className="text-right type-label font-normal text-muted-foreground tabular-nums max-sm:hidden">
          {change === null ? "" : formatChange(change, locale)}
        </span>
      )}
      {!phone && (
        <span className="text-right type-label font-normal text-muted-foreground tabular-nums @max-[19rem]/ranking:col-start-2 @max-[19rem]/ranking:row-start-2">
          {slice.share === null ? "" : formatPercent(slice.share, locale)}
        </span>
      )}
      <Amount
        value={slice.total}
        currency={ledger.currencyOf(slice.total.instrument)}
        tone={tone}
        whole={phone}
        className="text-right @max-[19rem]/ranking:col-start-2 @max-[19rem]/ranking:row-start-1"
      />
      {/* under it on a phone: a bar as long as its part of the largest one, its share and how it changed */}
      {phone && longest !== undefined && (
        <span className="col-span-full flex flex-col gap-1 pl-9">
          <span
            aria-hidden
            className="h-0.75 min-w-0.75 rounded-full"
            // the runtime values: the line's size and its colour
            style={{
              width: `${(Math.max(0, slice.total.units) / longest) * 100}%`,
              background: slice.color,
            }}
          />
          <span className="flex justify-between type-label font-normal text-muted-foreground tabular-nums">
            <span>{slice.share === null ? "" : formatPercent(slice.share, locale)}</span>
            {showChange && change !== null && <span>{formatChange(change, locale)}</span>}
          </span>
        </span>
      )}
    </Row>
  );
}
