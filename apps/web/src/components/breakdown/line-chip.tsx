import { CreditCardIcon, DotsThreeIcon, ReceiptIcon } from "@phosphor-icons/react";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { CREDIT_PAYMENTS_KEY } from "#/lib/breakdown.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";

import { NONE_KEY, REST_KEY, type BreakdownSlice } from "./items.ts";

/** A breakdown line's 32px chip: its category's icon in `color`, else its initial. */
export function LineChip({
  slice,
  color,
  ledger,
}: {
  slice: Pick<BreakdownSlice, "key" | "label" | "tag">;
  color: string;
  ledger: Ledger;
}) {
  if (slice.key.endsWith(CREDIT_PAYMENTS_KEY))
    return (
      <IconChip size="sm" color={color}>
        <CreditCardIcon />
      </IconChip>
    );
  if (slice.key === REST_KEY)
    return (
      <IconChip size="sm">
        <DotsThreeIcon />
      </IconChip>
    );
  if (slice.key === NONE_KEY)
    return (
      <IconChip size="sm">
        <ReceiptIcon />
      </IconChip>
    );
  return (
    <IconChip size="sm" color={color}>
      {slice.tag ? (
        <CategoryGlyph tag={slice.tag} tagsById={ledger.tagsById} label={slice.label} />
      ) : (
        <span className="type-label">{slice.label.trim().charAt(0).toLocaleUpperCase()}</span>
      )}
    </IconChip>
  );
}
