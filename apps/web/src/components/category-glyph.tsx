import { createElement } from "react";
import type { IconBaseProps } from "react-icons";

import { categoryGlyph, categoryIcon } from "#/lib/category-icon.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";

// What goes inside a category's chip, in the chip's ink: the filled glyph of its ZenMoney icon, else
// the first letter of `label` (category-icon.ts).
function CategoryGlyph({
  tag,
  tagsById,
  label,
}: {
  tag: Tag;
  tagsById: ReadonlyMap<string, Tag>;
  /** The name the initial comes from; a breakdown slice may label a category its own way. */
  label: string;
}) {
  const glyph = categoryGlyph(tag, tagsById);
  if (glyph) {
    return createElement(glyph);
  }
  return <span>{label.trim().charAt(0).toLocaleUpperCase()}</span>;
}

/** The glyph of one ZenMoney icon id, or nothing for an id without one. */
function CategoryIcon({ icon, ...props }: { icon: string | null } & IconBaseProps) {
  const glyph = categoryIcon(icon);
  return glyph ? createElement(glyph, props) : null;
}

export { CategoryGlyph, CategoryIcon };
