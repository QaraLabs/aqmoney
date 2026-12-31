import type { Ledger } from "#/hooks/use-ledger.ts";
import { CREDIT_PAYMENTS_KEY, foldGroups, PAYEE_CHILD } from "#/lib/breakdown.ts";
import type { BreakdownGroup, MonthBreakdown } from "#/lib/breakdown.ts";
import { categoryColor, paletteIndex } from "#/lib/category.ts";
import type { Money } from "#/lib/money.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import { m } from "#/shared/i18n/messages.js";

// One month's breakdown as the lines a chart and its ranked list draw: the largest groups and the
// rest folded into one line, each with its name and colour, and a category's subcategories under
// it. A category keeps its own colour (`categoryColor`); its subcategories take stepped tints of
// that colour, so they read as one group and stay apart from each other. A payee takes a palette
// colour picked by its name, so it keeps it too. The folded line holds the groups it folds as its
// children, each in its own colour, so it opens to them like a category and nothing is out of reach.

/** Every chart on Breakdown is this tall, eight 48px rows of the list beside it, so switching moves nothing. */
export const BREAKDOWN_HEIGHT = 384;

export interface BreakdownSlice {
  /** Unique across lines and subcategories. */
  readonly key: string;
  /** The line it belongs to: its own key for a line, the parent's for a subcategory. */
  readonly group: string;
  readonly label: string;
  readonly color: string;
  /** The category, or the subcategory; null for payees, uncategorised and the folded rest. */
  readonly tag: Tag | null;
  /** A payee's website, which its logo comes from. */
  readonly domain: string | null;
  readonly total: Money;
  /** Of the month's total. */
  readonly share: number | null;
}

export interface BreakdownSubcategory extends BreakdownSlice {
  /** Of the parent's total. */
  readonly shareOfParent: number | null;
  readonly parentLabel: string;
}

export interface BreakdownItem extends BreakdownSlice {
  /** Relative change against the month before; null when it had nothing then. */
  readonly change: number | null;
  readonly count: number;
  /**
   * The subcategories, for the donut's outer ring and the expandable row; for the folded rest, the
   * groups it folds. Empty when a category has nothing to split, and for payees.
   */
  readonly children: ReadonlyArray<BreakdownSubcategory>;
}

export const REST_KEY = "\u0000rest";
/** The line of what has no category, or no payee. */
export const NONE_KEY = "\u0000none";
/** Neutral series colour shared by credit repayments across charts and findings. */
export const CREDIT_PAYMENTS_COLOR = "var(--chart-2)";

/**
 * The colour of the `index`th of `count` subcategories: the parent's colour mixed into the surface,
 * from 75% down to 35% in even steps, so neighbours differ and the last still reads.
 */
export function subcategoryTint(color: string, index: number, count: number): string {
  const step = count > 1 ? 40 / (count - 1) : 0;
  const weight = Math.round(75 - index * step);
  return `color-mix(in oklab, ${color} ${weight}%, var(--card))`;
}

/** A group's key, name and colour, as its line, its marks and its chip show them. */
export function lineOf(
  b: MonthBreakdown,
  g: BreakdownGroup,
  ledger: Ledger,
): Pick<BreakdownSlice, "key" | "label" | "color" | "tag" | "domain"> {
  if (g.key === CREDIT_PAYMENTS_KEY) {
    return {
      key: g.key,
      label: m.overview_credit_payments(),
      color: CREDIT_PAYMENTS_COLOR,
      tag: null,
      domain: null,
    };
  }
  const color =
    b.grouping === "category"
      ? g.tag
        ? categoryColor(g.tag, ledger.tagsById)
        : "var(--on-surface-faint)"
      : g.payee
        ? `var(--category-${paletteIndex(g.key) + 1})`
        : "var(--on-surface-faint)";
  const label =
    b.grouping === "category"
      ? (g.tag?.title ?? m.tx_no_category())
      : (g.payee ?? m.breakdown_no_payee());
  return { key: g.key === "" ? NONE_KEY : g.key, label, color, tag: g.tag, domain: g.domain };
}

export function breakdownItems(b: MonthBreakdown, ledger: Ledger, limit = 8): Array<BreakdownItem> {
  const { top, rest } = foldGroups(b, limit);
  const items = top.map((g): BreakdownItem => {
    const { key, label, color } = lineOf(b, g, ledger);
    return {
      key,
      group: key,
      label,
      color,
      tag: g.tag,
      domain: g.domain,
      total: g.total,
      share: g.share,
      change: g.change,
      count: g.transactionIds.length,
      children: g.children.map((c, i) => ({
        key: `${key}/${c.key}`,
        group: key,
        // what was recorded on the category itself, beside its subcategories
        label: c.key.startsWith(PAYEE_CHILD)
          ? (c.payee ?? m.breakdown_no_payee())
          : c.key === g.key
            ? m.breakdown_on_category({ category: label })
            : (c.tag?.title ?? label),
        parentLabel: label,
        color: subcategoryTint(color, i, g.children.length),
        tag: c.tag,
        domain: c.domain,
        total: c.total,
        share: c.share,
        shareOfParent: c.shareOfParent,
      })),
    };
  });
  if (rest) {
    const label = m.overview_more_rows({ count: rest.groups.length });
    items.push({
      key: REST_KEY,
      group: REST_KEY,
      label,
      color: "var(--chart-4)",
      tag: null,
      domain: null,
      total: rest.total,
      share: rest.share,
      change: null,
      count: rest.groups.reduce((n, g) => n + g.transactionIds.length, 0),
      children: rest.groups.map((g) => {
        const line = lineOf(b, g, ledger);
        return {
          ...line,
          key: `${REST_KEY}/${line.key}`,
          group: REST_KEY,
          parentLabel: label,
          total: g.total,
          share: g.share,
          // "of 8 more" says nothing the month's share does not
          shareOfParent: null,
        };
      }),
    });
  }
  return items;
}

/** The line or subcategory with this key. */
export function sliceOf(
  items: ReadonlyArray<BreakdownItem>,
  key: string | null,
): BreakdownItem | BreakdownSubcategory | undefined {
  if (key === null) {
    return undefined;
  }
  for (const item of items) {
    if (item.key === key) {
      return item;
    }
    const child = item.children.find((c) => c.key === key);
    if (child) {
      return child;
    }
  }
  return undefined;
}

/**
 * Whether a mark stays lit while `focused` is: itself, its parent (a hovered subcategory keeps its
 * category lit), and a hovered category's subcategories. Everything else dims.
 */
export function litBy(focused: BreakdownSlice, slice: BreakdownSlice): boolean {
  return (
    slice.key === focused.key ||
    slice.key === focused.group ||
    (focused.key === focused.group && slice.group === focused.key)
  );
}

/**
 * How the list beside a chart lights up a line or a subcategory in it: the chart sets this when it
 * renders to a function that focuses that key's mark (through its own controlled focus, so its
 * focus states follow), or clears the focus for null.
 */
export type FocusLink = (key: string | null) => void;
