import { fold } from "#/lib/transaction-query.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";

// What the filter menu's value lists show and what a tick writes (DESIGN.md, Filter menu). The
// lists keep no state: a row's tick is read from the filter's search param, and a press returns
// the param's next value.

type Node = Pick<Tag, "id" | "parent">;

/** A row's checkbox: `mixed` is a category with only some of its subcategories ticked. */
export type Tick = "on" | "off" | "mixed";

export interface ValueRow {
  readonly value: string;
  readonly label: string;
  readonly tick: Tick;
  /** The row this one is indented under, a subcategory's category. */
  readonly parent?: string | undefined;
}

/** The values with one added, or taken out if it was there; undefined once none are left. */
export function toggleValue<T extends string>(
  values: readonly T[] | undefined,
  value: T,
): T[] | undefined {
  const current = values ?? [];
  const next = current.includes(value)
    ? current.filter((other) => other !== value)
    : [...current, value];
  return next.length ? next : undefined;
}

/**
 * A category's tick. The filter takes a category with its subcategories, so a ticked category
 * ticks each of them; one whose subcategories alone are picked is `mixed`, all of them too, since
 * its own transactions are still left out.
 */
export function categoryTick(tag: Node, picked: readonly string[], tags: readonly Node[]): Tick {
  if (picked.includes(tag.id)) return "on";
  if (tag.parent !== null) return picked.includes(tag.parent) ? "on" : "off";
  return tags.some((t) => t.parent === tag.id && picked.includes(t.id)) ? "mixed" : "off";
}

/**
 * The categories after a press on one. A category takes its subcategories with it, on and off.
 * Unticking a subcategory of a ticked category leaves the category's other subcategories picked
 * in its place.
 */
export function toggleCategory(
  tag: Node,
  picked: readonly string[] | undefined,
  tags: readonly Node[],
): string[] | undefined {
  const current = picked ?? [];
  const family = tags.filter((t) => t.parent === (tag.parent ?? tag.id)).map((t) => t.id);
  let next: string[];
  if (tag.parent === null) {
    const rest = current.filter((id) => id !== tag.id && !family.includes(id));
    next = current.includes(tag.id) ? rest : [...rest, tag.id];
  } else if (current.includes(tag.parent)) {
    const siblings = family.filter((id) => id !== tag.id && !current.includes(id));
    next = [...current.filter((id) => id !== tag.parent && id !== tag.id), ...siblings];
  } else {
    next = toggleValue(current, tag.id) ?? [];
  }
  return next.length ? next : undefined;
}

/** The categories by name, each followed by its subcategories. */
export function categoryTree<T extends Node & Pick<Tag, "title">>(
  tags: readonly T[],
  locale: string,
): T[] {
  const byTitle = (a: T, b: T) => a.title.localeCompare(b.title, locale);
  const ids = new Set(tags.map((t) => t.id));
  return (
    tags
      // a subcategory whose category is gone stands on its own
      .filter((t) => t.parent === null || !ids.has(t.parent))
      .sort(byTitle)
      .flatMap((top) => [top, ...tags.filter((t) => t.parent === top.id).sort(byTitle)])
  );
}

/**
 * The rows that fit what is typed, at most `limit` of them: a row whose name holds the text, case
 * aside, with the row it is under and the rows under it, so a subcategory is never shown without
 * its category.
 */
export function matchingRows<R extends Pick<ValueRow, "value" | "label" | "parent">>(
  rows: readonly R[],
  query: string,
  limit = Infinity,
): R[] {
  const text = fold(query.trim());
  if (!text) return rows.slice(0, limit);
  const hits = new Set(rows.filter((r) => fold(r.label).includes(text)).map((r) => r.value));
  const above = new Set(rows.flatMap((r) => (hits.has(r.value) && r.parent ? [r.parent] : [])));
  return rows
    .filter(
      (r) =>
        hits.has(r.value) || above.has(r.value) || (r.parent !== undefined && hits.has(r.parent)),
    )
    .slice(0, limit);
}
