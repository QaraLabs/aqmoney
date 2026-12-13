import type { Ledger } from "#/hooks/use-ledger.ts";
import type { TypeValue } from "#/lib/transaction-filters.ts";
import { m } from "#/shared/i18n/messages.js";

// What the filter menu and the chips call a filter's values, in the reader's language. The URL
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

/** A category's name, a subcategory under its parent's ("Food › Groceries"). */
export function categoryLabel(id: string, ledger: Pick<Ledger, "tagsById">): string {
  const tag = ledger.tagsById.get(id);
  if (!tag) return m.tx_filter_unknown_category();
  const parent = tag.parent === null ? undefined : ledger.tagsById.get(tag.parent);
  return parent ? `${parent.title} › ${tag.title}` : tag.title;
}
