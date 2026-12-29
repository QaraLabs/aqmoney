import { cn } from "cn";
import { useRef } from "react";

import {
  FilterChip,
  FilterChipKey,
  FilterChipLabel,
  FilterChipRemove,
  FilterChipTrigger,
} from "#/components/filter-chip.tsx";
import { Button } from "#/components/ui/button.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { m } from "#/shared/i18n/messages.js";

import { exceptLabels, fieldInfo, flagLabels } from "../lib/fields.ts";
import { accountEntries, categoryLabel, typeLabel } from "../lib/filter-labels.ts";
import { EXCLUDE_KEYS, FLAG_FIELDS, isExcludable, VALUE_FIELDS } from "../lib/use-filters.ts";
import type { Filters, ValueField } from "../lib/use-filters.ts";

// The filters that are on, a chip for each field, under the controls that set them (DESIGN.md,
// Chip filter): "Account Kaspi Gold, Wallet +3 ×", "Except category Rent ×". The chip's body opens
// the menu on its field and × takes the field off. The row is there only while a filter is on.

/** How many of a field's values its chip names; the rest are counted. */
const NAMED = 2;

interface Chip {
  key: string;
  /** The field's name; none for a switch, whose label says it all. */
  field?: string;
  labels: ReadonlyArray<string>;
  /** Opens the menu where this is set. */
  edit: () => void;
  off: Filters["values"];
}

export function FilterChips({
  filters,
  ledger,
  className,
}: {
  filters: Filters;
  ledger: Ledger;
  className?: string;
}) {
  const row = useRef<HTMLUListElement>(null);
  const chips = chipsOf(filters, ledger);
  if (chips.length === 0) {
    return null;
  }

  // The chip a reader removes takes the focus with it: it goes to the one that took its place, or
  // to Filter once none is left.
  const remove = (chip: Chip, index: number) => {
    filters.change(chip.off);
    requestAnimationFrame(() => {
      const buttons = row.current?.querySelectorAll<HTMLButtonElement>(
        "[data-slot=filter-chip-remove]",
      );
      const next =
        buttons?.[Math.min(index, buttons.length - 1)] ??
        document.querySelector<HTMLButtonElement>("[data-filter-trigger]");
      next?.focus();
    });
  };

  return (
    <ul
      ref={row}
      aria-label={m.filter_chips()}
      className={cn("flex min-w-0 flex-wrap items-center gap-2", className)}
    >
      {chips.map((chip, index) => {
        const all = chip.labels.join(", ");
        const more = chip.labels.length - NAMED;
        return (
          <li key={chip.key} className="flex max-w-full min-w-0">
            <FilterChip size="sm">
              <FilterChipTrigger
                aria-label={m.filter_edit({ filter: chip.field ? `${chip.field}: ${all}` : all })}
                title={more > 0 ? all : undefined}
                onClick={chip.edit}
              >
                {chip.field && <FilterChipKey>{chip.field}</FilterChipKey>}
                <FilterChipLabel>{chip.labels.slice(0, NAMED).join(", ")}</FilterChipLabel>
                {more > 0 && <FilterChipKey>+{more}</FilterChipKey>}
              </FilterChipTrigger>
              <FilterChipRemove
                aria-label={m.tx_filter_remove({ filter: chip.field ?? all })}
                onClick={() => remove(chip, index)}
              />
            </FilterChip>
          </li>
        );
      })}
      {chips.length > 1 && (
        <li>
          <Button variant="quiet" size="sm" onClick={filters.clear}>
            {m.filter_clear_all()}
          </Button>
        </li>
      )}
    </ul>
  );
}

function chipsOf({ fields, values, open }: Filters, ledger: Ledger): Array<Chip> {
  const labelsOf: Record<ValueField, (picked: ReadonlyArray<string>) => Array<string>> = {
    accounts: (ids) => accountEntries(ids, ledger).map(({ label }) => label),
    categories: (ids) => ids.map((id) => categoryLabel(id, ledger)),
    payees: (names) => [...names],
    types: () => (values.types ?? []).map(typeLabel),
  };
  const valueChips = VALUE_FIELDS.filter((field) => fields.includes(field)).flatMap(
    (field): Array<Chip> => {
      const picked: Chip = {
        key: field,
        field: fieldInfo[field].label(),
        labels: labelsOf[field](values[field] ?? []),
        edit: () => open(field),
        off: { [field]: undefined },
      };
      if (!isExcludable(field)) {
        return [picked];
      }
      const param = EXCLUDE_KEYS[field];
      const left: Chip = {
        key: param,
        field: exceptLabels[field](),
        labels: labelsOf[field](values[param] ?? []),
        edit: () => open(field, true),
        off: { [param]: undefined },
      };
      return [picked, left];
    },
  );
  const flagChips = FLAG_FIELDS.filter((flag) => fields.includes(flag) && values[flag]).map(
    (flag): Chip => ({
      key: flag,
      labels: [flagLabels[flag]()],
      edit: () => open(),
      off: { [flag]: undefined },
    }),
  );
  return [...valueChips.filter((chip) => chip.labels.length > 0), ...flagChips];
}
