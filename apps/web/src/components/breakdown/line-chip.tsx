import { IoCard, IoEllipsisHorizontal, IoReceipt } from "react-icons/io5";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { MerchantLogo } from "#/components/merchant-glyph.tsx";
import { CREDIT_PAYMENTS_KEY, PAYEE_CHILD } from "@aqmoney/core/lib/breakdown.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";

import { NONE_KEY, REST_KEY } from "@aqmoney/core/lib/breakdown-items.ts";
import type { BreakdownSlice } from "@aqmoney/core/lib/breakdown-items.ts";

/** A breakdown line's 28px mark: its category's icon in `color`, or a payee's logo, else its initial. */
export function LineChip({
  slice,
  color,
  bare = false,
  ledger,
}: {
  slice: Pick<BreakdownSlice, "key" | "label" | "tag" | "domain">;
  color: string;
  /** Without its disc. */
  bare?: boolean;
  ledger: Ledger;
}) {
  if (slice.key.endsWith(CREDIT_PAYMENTS_KEY)) {
    return (
      <IconChip size="sm" bare={bare} color={color}>
        <IoCard />
      </IconChip>
    );
  }
  if (slice.key === REST_KEY) {
    return (
      <IconChip size="sm" bare={bare}>
        <IoEllipsisHorizontal />
      </IconChip>
    );
  }
  // no category, no payee, or a category's part with no payee, inside a folded line too
  if (slice.key.endsWith(NONE_KEY) || slice.key.endsWith(PAYEE_CHILD)) {
    return (
      <IconChip size="sm" bare={bare}>
        <IoReceipt />
      </IconChip>
    );
  }
  return (
    <IconChip size="sm" bare={bare} color={color}>
      {slice.tag ? (
        <CategoryGlyph tag={slice.tag} tagsById={ledger.tagsById} label={slice.label} />
      ) : (
        <MerchantLogo domain={slice.domain} className="size-4.5">
          <span className="type-title">{slice.label.trim().charAt(0).toLocaleUpperCase()}</span>
        </MerchantLogo>
      )}
    </IconChip>
  );
}
