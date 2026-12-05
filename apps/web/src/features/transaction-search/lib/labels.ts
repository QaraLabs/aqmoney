import type { FilterKey, HasValue, IsValue, TypeValue } from "#/lib/transaction-query.ts";
import { m } from "#/shared/i18n/messages.js";

// The values of the keys with a fixed list, in the reader's language. The query keeps them in
// English, like the keys; the search's list and the filter panel name them.
const VALUE_LABELS = {
  type: {
    expense: m.search_type_expense,
    income: m.search_type_income,
    transfer: m.search_type_transfer,
    debt: m.search_type_debt,
  } satisfies Record<TypeValue, () => string>,
  is: { refund: m.search_is_refund } satisfies Record<IsValue, () => string>,
  has: { receipt: m.search_has_receipt } satisfies Record<HasValue, () => string>,
};

/** A type's name: "Expense". */
export const typeLabel = (value: TypeValue): string => VALUE_LABELS.type[value]();

/** The name of a fixed value, or undefined for a key whose values are the ledger's or typed. */
export function fixedValueLabel(key: FilterKey, value: string): string | undefined {
  if (key !== "type" && key !== "is" && key !== "has") return undefined;
  const labels: Partial<Record<string, () => string>> = VALUE_LABELS[key];
  return labels[value]?.();
}
