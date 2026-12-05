import { FilterChip, FilterChipLabel, FilterChipRemove } from "#/components/filter-chip.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import type { TransactionFilters } from "#/lib/transaction-filters.ts";
import { m } from "#/shared/i18n/messages.js";

import { accountLabel, categoryLabel, typeLabel } from "../-lib/filter-labels.ts";

// The filters that are on, as removable chips beside the search (DESIGN.md, Chip filter): one per
// value, so each comes off on its own, in the panel's order. "No category" is not here: the inbox
// toggle after the chips stands for it.

export function FilterChips({
  ledger,
  filters,
  onFiltersChange,
}: {
  ledger: Ledger;
  filters: TransactionFilters;
  onFiltersChange: (change: TransactionFilters) => void;
}) {
  const without = <T,>(values: readonly T[], value: T) => {
    const rest = values.filter((other) => other !== value);
    return rest.length ? rest : undefined;
  };
  const chips = [
    ...(filters.types ?? []).map((type) => ({
      key: `types:${type}`,
      label: typeLabel(type),
      remove: () => onFiltersChange({ types: without(filters.types ?? [], type) }),
    })),
    ...(filters.accounts ?? []).map((id) => ({
      key: `accounts:${id}`,
      label: accountLabel(id, ledger),
      remove: () => onFiltersChange({ accounts: without(filters.accounts ?? [], id) }),
    })),
    ...(filters.categories ?? []).map((id) => ({
      key: `categories:${id}`,
      label: categoryLabel(id, ledger),
      remove: () => onFiltersChange({ categories: without(filters.categories ?? [], id) }),
    })),
    ...(filters.payees ?? []).map((name) => ({
      key: `payees:${name}`,
      label: name,
      remove: () => onFiltersChange({ payees: without(filters.payees ?? [], name) }),
    })),
    ...(filters.refunds
      ? [
          {
            key: "refunds",
            label: m.tx_filter_refunds(),
            remove: () => onFiltersChange({ refunds: undefined }),
          },
        ]
      : []),
    ...(filters.receipts
      ? [
          {
            key: "receipts",
            label: m.tx_filter_receipts(),
            remove: () => onFiltersChange({ receipts: undefined }),
          },
        ]
      : []),
  ];
  return chips.map((chip) => (
    <FilterChip key={chip.key} className="shrink-0">
      <FilterChipLabel>{chip.label}</FilterChipLabel>
      <FilterChipRemove
        aria-label={m.tx_filter_remove({ filter: chip.label })}
        onClick={chip.remove}
      />
    </FilterChip>
  ));
}
