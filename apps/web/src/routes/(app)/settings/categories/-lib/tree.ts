import type { Tag } from "#/shared/api/zenmoney/tags.ts";

// The categories screen's reading of the tags: a tree one level deep, as ZenMoney nests them.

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

/** A category's name as a picker lists it: "Food › Coffee" for a subcategory. */
export function categoryPath(tag: Tag, tagsById: ReadonlyMap<string, Tag>): string {
  const parent = tag.parent === null ? undefined : tagsById.get(tag.parent);
  return parent ? `${parent.title} › ${tag.title}` : tag.title;
}
