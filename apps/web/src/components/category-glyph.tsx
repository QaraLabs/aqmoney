import { IconChipMask } from "#/components/icon-chip.tsx";
import { categoryGlyph } from "#/lib/category-icon.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";

// What goes inside a category's chip, in the chip's colour: ZenMoney's own icon for the category,
// else our Phosphor reading of it, else the first letter of `label` (category-icon.ts).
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
  if (glyph?.kind === "asset") return <IconChipMask src={glyph.url} />;
  if (glyph?.kind === "icon") return <glyph.icon />;
  return <span className="type-title">{label.trim().charAt(0).toLocaleUpperCase()}</span>;
}

export { CategoryGlyph };
