// Category (ZenMoney tag) display helpers.
import { topCategoryOf } from "./ledger.ts";

import type { Tag } from "#/shared/api/zenmoney/tags.ts";

/**
 * A ZenMoney tag colour as a CSS colour, or undefined when the tag has none. ZenMoney packs the
 * colour into one integer, RGB in the low 24 bits; the top byte (alpha in some clients, often
 * 0xFF, sometimes 0, and negative when a client wrote it as a signed int) is ignored, as ZenMoney
 * and Zerro do, so a category colour is always opaque.
 */
export function tagColor(packed: number | null): string | undefined {
  if (packed === null || !Number.isInteger(packed)) return undefined;
  const rgb = packed & 0xffffff;
  return `rgb(${(rgb >> 16) & 0xff} ${(rgb >> 8) & 0xff} ${rgb & 0xff})`;
}

/**
 * The colours a category can be given here, as RGB. They are data written to ZenMoney, not the app's own paint: a
 * mid tone of each hue, so the icon reads on its 16% chip in both themes, as the palette tokens do.
 */
export const CATEGORY_COLORS: readonly number[] = [
  0xe57373, 0xf06292, 0xba68c8, 0x9b7fe6, 0x7986cb, 0x4f9ee8, 0x26a8c9, 0x4db6ac, 0x4cc38a,
  0x8bb04a, 0xe0a13a, 0xf0884f, 0xa1887f, 0x90a4ae,
];

/** An RGB colour packed as ZenMoney stores it: opaque ARGB in an unsigned 32-bit integer. */
export const packTagColor = (rgb: number): number => (0xff000000 | (rgb & 0xffffff)) >>> 0;

/** The RGB of a packed tag colour, or null for none (the top byte is ignored, as in `tagColor`). */
export const tagRgb = (packed: number | null): number | null =>
  packed === null || !Number.isInteger(packed) ? null : packed & 0xffffff;

/** How many `--category-N` colours styles.css defines for categories without their own. */
export const CATEGORY_PALETTE_SIZE = 8;

/**
 * A colour picked in ZenMoney moved into the lightness that reads on the theme's ground, its hue
 * kept: with nothing behind the icon, a deep green is lost on a dark page and a pale yellow on a
 * light one. The bounds are the theme's (`--category-l-*`, styles.css).
 */
const legible = (color: string | undefined) =>
  color && `oklch(from ${color} clamp(var(--category-l-min), l, var(--category-l-max)) c h)`;

/**
 * The colour a category is shown in (DESIGN.md, Color): its own ZenMoney colour, else its
 * parent's, both kept legible, else one of the palette tokens picked by the top-level category's id. The pick is
 * stable across sessions and devices, and a subcategory shares its parent's colour.
 */
export function categoryColor(tag: Tag, tagsById: ReadonlyMap<string, Tag>): string {
  const top = topCategoryOf(tag, tagsById);
  return (
    legible(tagColor(tag.color) ?? tagColor(top.color)) ??
    `var(--category-${paletteIndex(top.id) + 1})`
  );
}

/** A stable 0-based palette slot for an id (FNV-1a). */
export function paletteIndex(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % CATEGORY_PALETTE_SIZE;
}
