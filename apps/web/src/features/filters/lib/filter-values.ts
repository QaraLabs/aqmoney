import type { TransactionFilters } from "#/lib/transaction-filters.ts";
import { fold } from "#/lib/transaction-query.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";

// What the filter menu's value lists show and what a tick writes (DESIGN.md, Filter menu). The
// lists keep no state: a row's tick is read from the filter's search param, and a press returns
// the param's next value.

type Node = Pick<Tag, "id" | "parent">;

/** A row's checkbox: `mixed` is a category with only some of its subcategories ticked, or a joined account with only some of its currencies. */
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
  values: ReadonlyArray<T> | undefined,
  value: T,
): Array<T> | undefined {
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
export function categoryTick(
  tag: Node,
  picked: ReadonlyArray<string>,
  tags: ReadonlyArray<Node>,
): Tick {
  if (picked.includes(tag.id)) {
    return "on";
  }
  if (tag.parent !== null) {
    return picked.includes(tag.parent) ? "on" : "off";
  }
  return tags.some((t) => t.parent === tag.id && picked.includes(t.id)) ? "mixed" : "off";
}

/**
 * The categories after a press on one. A category takes its subcategories with it, on and off.
 * Unticking a subcategory of a ticked category leaves the category's other subcategories picked
 * in its place.
 */
export function toggleCategory(
  tag: Node,
  picked: ReadonlyArray<string> | undefined,
  tags: ReadonlyArray<Node>,
): Array<string> | undefined {
  const current = picked ?? [];
  const family = tags.flatMap((t) => (t.parent === (tag.parent ?? tag.id) ? [t.id] : []));
  let next: Array<string>;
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

const without = (values: ReadonlyArray<string> | undefined, gone: ReadonlyArray<string>) => {
  const rest = values?.filter((value) => !gone.includes(value));
  return rest?.length ? rest : undefined;
};

/**
 * The account filters after a press on an account, where accounts are included or left out. One
 * account is never both: the press that adds it to one list takes it off the other. `ids` are the
 * account's own, or every currency's of a joined one, which are picked together.
 */
export function pressAccount(
  ids: ReadonlyArray<string>,
  filters: TransactionFilters,
  exclude: boolean,
): TransactionFilters {
  const [key, other] = exclude
    ? (["excludeAccounts", "accounts"] as const)
    : (["accounts", "excludeAccounts"] as const);
  const current = filters[key] ?? [];
  const next = ids.every((id) => current.includes(id))
    ? without(current, ids)
    : [...new Set([...current, ...ids])];
  return { [key]: next, [other]: without(filters[other], ids) };
}

/**
 * The category filters after a press on a category, where categories are included or left out. A
 * category left out takes its subcategories off the included ones; a subcategory included takes
 * its category off the ones left out. Leaving out one subcategory of an included category stays:
 * Food except Groceries.
 */
export function pressCategory(
  tag: Node,
  filters: TransactionFilters,
  tags: ReadonlyArray<Node>,
  exclude: boolean,
): TransactionFilters {
  const [key, other] = exclude
    ? (["excludeCategories", "categories"] as const)
    : (["categories", "excludeCategories"] as const);
  const conflicts = exclude
    ? [tag.id, ...tags.flatMap((t) => (t.parent === tag.id ? [t.id] : []))]
    : [tag.id, ...(tag.parent === null ? [] : [tag.parent])];
  return {
    [key]: toggleCategory(tag, filters[key], tags),
    [other]: without(filters[other], conflicts),
  };
}

/** The categories by name, each followed by its subcategories. */
export function categoryTree<T extends Node & Pick<Tag, "title">>(
  tags: ReadonlyArray<T>,
  locale: string,
): Array<T> {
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
  rows: ReadonlyArray<R>,
  query: string,
  limit = Infinity,
): Array<R> {
  const text = fold(query.trim());
  if (!text) {
    return rows.slice(0, limit);
  }
  const hits = new Set(rows.flatMap((r) => (fold(r.label).includes(text) ? [r.value] : [])));
  const above = new Set(rows.flatMap((r) => (hits.has(r.value) && r.parent ? [r.parent] : [])));
  return rows
    .filter(
      (r) =>
        hits.has(r.value) || above.has(r.value) || (r.parent !== undefined && hits.has(r.parent)),
    )
    .slice(0, limit);
}
