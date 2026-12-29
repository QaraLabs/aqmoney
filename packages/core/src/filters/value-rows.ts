import type { Ledger } from "#/hooks/use-ledger.ts";
import { TYPE_VALUES } from "#/lib/transaction-filters.ts";
import type { TransactionFilters } from "#/lib/transaction-filters.ts";
import { shownAccounts, sidesOf } from "#/shared/api/zenmoney/joined-accounts.ts";

import { accountLabel, categoryLabel, typeLabel } from "./filter-labels.ts";
import {
  categoryTick,
  categoryTree,
  pressAccount,
  pressCategory,
  toggleValue,
} from "./filter-values.ts";
import type { ValueRow } from "./filter-values.ts";
import { EXCLUDE_KEYS, isExcludable } from "./filter-fields.ts";
import type { ValueField } from "./filter-fields.ts";

interface Context {
  readonly ledger: Ledger;
  readonly filters: TransactionFilters;
  /** The rows tick what is left out, rather than what is kept. */
  readonly exclude: boolean;
}

/**
 * A field's rows, ticked as its search param says. A value the ledger does not have (a deleted
 * account, a link's payee) leads the list, so it can be unticked here.
 */
export function valueRows(
  field: ValueField,
  { ledger, filters, exclude }: Context,
  locale: string,
  showArchived: boolean,
): Array<ValueRow> {
  const picked: ReadonlyArray<string> =
    filters[exclude && isExcludable(field) ? EXCLUDE_KEYS[field] : field] ?? [];
  const flat = <T extends string>(
    options: ReadonlyArray<T>,
    labelOf: (value: T) => string,
    unknown: (value: string) => string,
  ): Array<ValueRow> => [
    ...picked.flatMap((value): ValueRow | [] =>
      options.some((option) => option === value)
        ? []
        : { value, label: unknown(value), tick: "on" },
    ),
    ...options.map((value): ValueRow => ({
      value,
      label: labelOf(value),
      tick: picked.includes(value) ? "on" : "off",
    })),
  ];
  switch (field) {
    case "types":
      return flat(TYPE_VALUES, typeLabel, (value) => value);
    case "accounts": {
      const listed = showArchived ? [...ledger.accountsById.values()] : ledger.accounts;
      const known = new Set(listed.map((account) => account.id));
      return [
        ...picked.flatMap((id): ValueRow | [] =>
          known.has(id) ? [] : { value: id, label: accountLabel(id, ledger), tick: "on" },
        ),
        ...shownAccounts(listed, ledger.joined).map((account): ValueRow => {
          const sides = sidesOf(account, ledger.joined);
          const on = sides.filter((side) => picked.includes(side.id)).length;
          return {
            value: account.id,
            label: account.title,
            tick: on === 0 ? "off" : on === sides.length ? "on" : "mixed",
          };
        }),
      ];
    }
    case "payees": {
      return flat(
        ledger.merchants.map((merchant) => merchant.title),
        String,
        String,
      );
    }
    case "categories": {
      const gone = picked.filter((id) => !ledger.tagsById.has(id));
      const offered = ledger.tags.filter(
        (tag) => showArchived || !tag.archive || picked.includes(tag.id),
      );
      const ids = new Set(offered.map((tag) => tag.id));
      return [
        ...gone.map((id) => ({ value: id, label: categoryLabel(id, ledger), tick: "on" as const })),
        ...categoryTree(offered, locale).map((tag) => ({
          value: tag.id,
          label: tag.title,
          tick: categoryTick(tag, picked, ledger.tags),
          parent: tag.parent !== null && ids.has(tag.parent) ? tag.parent : undefined,
        })),
      ];
    }
  }
}

/** The filters after a press on one of a field's rows. */
export function pressed(
  field: ValueField,
  value: string,
  { ledger, filters, exclude }: Context,
): TransactionFilters {
  switch (field) {
    case "types": {
      const type = TYPE_VALUES.find((t) => t === value);
      return type ? { types: toggleValue(filters.types, type) } : {};
    }
    case "accounts": {
      const account = ledger.accountsById.get(value);
      const ids = account ? sidesOf(account, ledger.joined).map((side) => side.id) : [value];
      return pressAccount(ids, filters, exclude);
    }
    case "payees":
      return { payees: toggleValue(filters.payees, value) };
    case "categories": {
      const tag = ledger.tagsById.get(value);
      if (tag) {
        return pressCategory(tag, filters, ledger.tags, exclude);
      }
      const key = exclude ? "excludeCategories" : "categories";
      return { [key]: toggleValue(filters[key], value) };
    }
  }
}

export const hasArchived = (field: ValueField, ledger: Ledger): boolean =>
  field === "accounts"
    ? [...ledger.accountsById.values()].some((account) => account.archive)
    : field === "categories" && ledger.tags.some((tag) => tag.archive);
