import {
  ArrowDownLeftIcon,
  ArrowsLeftRightIcon,
  HandCoinsIcon,
  PiggyBankIcon,
  ReceiptIcon,
} from "@phosphor-icons/react";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { categoryColor } from "#/lib/category.ts";
import { movementTone, type Movement } from "#/lib/ledger.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";

// The 40px chip (32px at `size="sm"`) in front of a transaction (DESIGN.md, Color). A category shows its icon
// (ZenMoney's own, else our Phosphor reading of its id, see category-icon.ts) or else its initial,
// in the category's colour; a transfer, a move into or out of savings and a debt show what they are
// in their money colour. A planned one is a dashed ring around the same icon, muted.
export function CategoryChip({
  movement,
  category,
  tagsById,
  size,
  planned,
}: {
  movement: Movement;
  category: Tag | undefined;
  tagsById: ReadonlyMap<string, Tag>;
  /** `sm` is the 32px chip, for a compact row. */
  size?: "default" | "sm";
  /** A planned operation's chip: a dashed ring, no colour. */
  planned?: boolean;
}) {
  if (movement === "to-savings") {
    return (
      <IconChip size={size} planned={planned} tone={movementTone[movement]}>
        <PiggyBankIcon />
      </IconChip>
    );
  }
  if (movement === "transfer" || movement === "from-savings") {
    return (
      <IconChip size={size} planned={planned} tone={movementTone[movement]}>
        <ArrowsLeftRightIcon />
      </IconChip>
    );
  }
  if (movement === "debt") {
    return (
      <IconChip size={size} planned={planned}>
        <HandCoinsIcon />
      </IconChip>
    );
  }
  if (!category) {
    return movement === "income" ? (
      <IconChip size={size} planned={planned} tone="income">
        <ArrowDownLeftIcon />
      </IconChip>
    ) : (
      <IconChip size={size} planned={planned}>
        <ReceiptIcon />
      </IconChip>
    );
  }
  return (
    <IconChip size={size} planned={planned} color={categoryColor(category, tagsById)}>
      <CategoryGlyph tag={category} tagsById={tagsById} label={category.title} />
    </IconChip>
  );
}
