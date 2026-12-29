import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// The categories screen's reading of the tags: a tree one level deep, as ZenMoney nests them, and
// how many transactions use each.

export interface CategoryNode {
  readonly tag: Tag;
  readonly children: ReadonlyArray<Tag>;
}

/**
 * Top-level categories by name, each with its subcategories by name. A subcategory whose parent is
 * gone (deleted on another device before it synced here) stands at the top, so it can still be
 * found and fixed.
 */
export function categoryTree(tags: ReadonlyArray<Tag>, locale: string): Array<CategoryNode> {
  const byName = (a: Tag, b: Tag) => a.title.localeCompare(b.title, locale);
  const ids = new Set(tags.map((t) => t.id));
  const isTop = (t: Tag) => t.parent === null || !ids.has(t.parent);
  return tags
    .filter(isTop)
    .sort(byName)
    .map((tag) => ({
      tag,
      children: tags.filter((t) => t.parent === tag.id && !isTop(t)).sort(byName),
    }));
}

/** Live transactions per tag id, a transaction counting once for each tag it carries. */
export function tagUsage(transactions: ReadonlyArray<Transaction>): Map<string, number> {
  const usage = new Map<string, number>();
  for (const t of transactions) {
    if (t.deleted) {
      continue;
    }
    for (const id of new Set(t.tag)) {
      usage.set(id, (usage.get(id) ?? 0) + 1);
    }
  }
  return usage;
}

/** A category's name as a picker lists it: "Food › Coffee" for a subcategory. */
export function categoryPath(tag: Tag, tagsById: ReadonlyMap<string, Tag>): string {
  const parent = tag.parent === null ? undefined : tagsById.get(tag.parent);
  return parent ? `${parent.title} › ${tag.title}` : tag.title;
}
