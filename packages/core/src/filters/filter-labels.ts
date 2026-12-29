import type { Ledger } from "#/hooks/use-ledger.ts";
import { TYPE_VALUES } from "#/lib/transaction-filters.ts";
import type { TypeValue } from "#/lib/transaction-filters.ts";
import { joinedTitle } from "#/shared/api/zenmoney/joined-accounts.ts";
import { m } from "#/shared/i18n/messages.js";

import type { ValueField } from "./filter-fields.ts";

// What the filter bar calls a filter's values, in the reader's language. The URL
// keeps ids (an account, a category) and English words (a type), so a rename never breaks a link.

const TYPES = {
  expense: m.search_type_expense,
  income: m.search_type_income,
  transfer: m.search_type_transfer,
  debt: m.search_type_debt,
} satisfies Record<TypeValue, () => string>;

/** A type's name: "Expense". */
export const typeLabel = (type: TypeValue): string => TYPES[type]();

/** An account's name; one the ledger does not have (deleted, or another ledger's) says so. */
export const accountLabel = (id: string, ledger: Pick<Ledger, "accountsById">): string =>
  ledger.accountsById.get(id)?.title ?? m.filter_unknown_account();

/**
 * The accounts a filter names, as the reader knows them: a joined account once when the filter has all its currencies,
 * else each currency it has by name ("Super Card · USD").
 */
export function accountEntries(
  ids: ReadonlyArray<string>,
  ledger: Pick<Ledger, "accountsById" | "joined" | "currencyOf">,
): Array<{ readonly ids: ReadonlyArray<string>; readonly label: string }> {
  const entries = ids.map((id) => {
    const whole = ledger.joined.get(id);
    if (!whole) {
      return { ids: [id], label: accountLabel(id, ledger) };
    }
    const sides = whole.accounts.map((a) => a.id);
    if (sides.every((side) => ids.includes(side))) {
      return { ids: sides, label: whole.main.title };
    }
    const { instrument } = ledger.accountsById.get(id) ?? whole.main;
    return {
      ids: [id],
      label: joinedTitle(whole.main.title, ledger.currencyOf(instrument).shortTitle),
    };
  });
  return entries.filter((entry, i) => entries.findIndex((e) => e.ids[0] === entry.ids[0]) === i);
}

/** A category's name, a subcategory under its parent's ("Food › Groceries"). */
export function categoryLabel(id: string, ledger: Pick<Ledger, "tagsById">): string {
  const tag = ledger.tagsById.get(id);
  if (!tag) {
    return m.tx_filter_unknown_category();
  }
  const parent = tag.parent === null ? undefined : ledger.tagsById.get(tag.parent);
  return parent ? `${parent.title} › ${tag.title}` : tag.title;
}

export interface PickedValue {
  readonly id: string;
  readonly label: string;
}

/** The values picked in a field, named; a joined account once. */
export function pickedValues(
  field: ValueField,
  picked: ReadonlyArray<string>,
  ledger: Pick<Ledger, "accountsById" | "joined" | "currencyOf" | "tagsById">,
): Array<PickedValue> {
  switch (field) {
    case "accounts":
      return accountEntries(picked, ledger).flatMap(({ ids: [id], label }) =>
        id === undefined ? [] : [{ id, label }],
      );
    case "categories":
      return picked.map((id) => ({ id, label: categoryLabel(id, ledger) }));
    case "types":
      return TYPE_VALUES.filter((type) => picked.includes(type)).map((type) => ({
        id: type,
        label: typeLabel(type),
      }));
    case "payees":
      return picked.map((name) => ({ id: name, label: name }));
  }
}
