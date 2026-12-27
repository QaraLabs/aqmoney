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
import { pressAccount, toggleValue } from "../lib/filter-values.ts";
import {
  EXCLUDE_KEYS,
  FLAG_FIELDS,
  isExcludable,
  VALUE_FIELDS,
  type Filters,
  type ValueField,
} from "../lib/use-filters.ts";

// The filters that are on, a chip for each value, under the controls that set them (DESIGN.md,
// Filter menu): "Account | Kaspi Gold ×", "Except category | Rent ×". The chip's body opens the menu
// on its field and × takes the value off. The row is there only while a filter is on.

interface Chip {
  key: string;
  /** The field's name; none for a switch, whose label says it all. */
  field?: string;
  label: string;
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
  if (chips.length === 0) return null;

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
      {chips.map((chip, index) => (
        <li key={chip.key} className="flex max-w-full min-w-0">
          <FilterChip size="sm">
            <FilterChipTrigger
              aria-label={m.filter_edit({
                filter: chip.field ? `${chip.field}: ${chip.label}` : chip.label,
              })}
              onClick={chip.edit}
            >
              {chip.field && <FilterChipKey>{chip.field}</FilterChipKey>}
              <FilterChipLabel>{chip.label}</FilterChipLabel>
            </FilterChipTrigger>
            <FilterChipRemove
              aria-label={m.tx_filter_remove({ filter: chip.label })}
              onClick={() => remove(chip, index)}
            />
          </FilterChip>
        </li>
      ))}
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

function chipsOf({ fields, values, open }: Filters, ledger: Ledger): Chip[] {
  const labels: Record<Exclude<ValueField, "accounts" | "types">, (value: string) => string> = {
    categories: (id) => categoryLabel(id, ledger),
    payees: (name) => name,
  };
  const valueChips = VALUE_FIELDS.filter((field) => fields.includes(field)).flatMap(
    (field): Chip[] => {
      const edit = () => open(field);
      if (field === "types")
        return (values.types ?? []).map((type) => ({
          key: `types:${type}`,
          field: fieldInfo.types.label(),
          label: typeLabel(type),
          edit,
          off: { types: toggleValue(values.types, type) },
        }));
      if (field === "accounts")
        return [false, true].flatMap((except) =>
          accountEntries(values[except ? EXCLUDE_KEYS[field] : field] ?? [], ledger).map(
            ({ ids, label }) => ({
              key: `${except ? EXCLUDE_KEYS[field] : field}:${ids[0]}`,
              field: except ? exceptLabels[field]() : fieldInfo[field].label(),
              label,
              edit: () => open(field, except),
              off: pressAccount(ids, values, except),
            }),
          ),
        );
      const kept = (values[field] ?? []).map((value) => ({
        key: `${field}:${value}`,
        field: fieldInfo[field].label(),
        label: labels[field](value),
        edit,
        off: { [field]: toggleValue(values[field], value) },
      }));
      if (!isExcludable(field)) return kept;
      const param = EXCLUDE_KEYS[field];
      const left = (values[param] ?? []).map((value) => ({
        key: `${param}:${value}`,
        field: exceptLabels[field](),
        label: labels[field](value),
        edit: () => open(field, true),
        off: { [param]: toggleValue(values[param], value) },
      }));
      return [...kept, ...left];
    },
  );
  const flagChips = FLAG_FIELDS.filter((flag) => fields.includes(flag) && values[flag]).map(
    (flag) => ({
      key: flag,
      label: flagLabels[flag](),
      edit: () => open(),
      off: { [flag]: undefined },
    }),
  );
  return [...valueChips, ...flagChips];
}
