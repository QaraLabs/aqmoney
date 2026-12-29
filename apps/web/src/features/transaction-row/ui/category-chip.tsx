import { IoArrowDown, IoReceipt } from "react-icons/io5";
import { HandCoinsIcon, PiggyBankIcon, SwapIcon } from "#/components/icons.tsx";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { categoryColor } from "@aqmoney/core/lib/category.ts";
import { movementTone } from "@aqmoney/core/lib/ledger.ts";
import type { Movement } from "@aqmoney/core/lib/ledger.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";

// The icon in front of a transaction (DESIGN.md, Color). A category shows its icon
// (our glyph for its ZenMoney id, see category-icon.ts) or else its initial,
// in the category's colour; a transfer, a move into or out of savings and a debt show what they are
// in their money colour. A planned one is the same icon, muted.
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
  /** `sm` is for a compact row. */
  size?: "default" | "sm";
  /** A planned operation: muted, no colour. */
  planned?: boolean;
}) {
  let chip: React.ReactNode;
  if (movement === "to-savings") {
    chip = (
      <IconChip size={size} planned={planned} tone={movementTone[movement]}>
        <PiggyBankIcon />
      </IconChip>
    );
  } else if (movement === "transfer" || movement === "from-savings") {
    chip = (
      <IconChip size={size} planned={planned} tone={movementTone[movement]}>
        <SwapIcon />
      </IconChip>
    );
  } else if (movement === "debt") {
    chip = (
      <IconChip size={size} planned={planned}>
        <HandCoinsIcon />
      </IconChip>
    );
  } else if (!category) {
    chip =
      movement === "income" ? (
        <IconChip size={size} planned={planned} tone="income">
          <IoArrowDown />
        </IconChip>
      ) : (
        <IconChip size={size} planned={planned}>
          <IoReceipt />
        </IconChip>
      );
  } else {
    chip = (
      <IconChip size={size} planned={planned} color={categoryColor(category, tagsById)}>
        <CategoryGlyph tag={category} tagsById={tagsById} label={category.title} />
      </IconChip>
    );
  }

  return chip;
}
