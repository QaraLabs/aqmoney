import { z } from "zod/mini";

import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { categoryOf, isRefund, movementOf } from "./ledger.ts";
import { fold, type Lookups } from "./transaction-query.ts";

// The Transactions filters (DESIGN.md, Filter panel): each is its own search param, so a filtered
// list is a link, and the Filters panel, the tokens in the search and every link into the list
// (an account, a person's debts, a savings bucket, a row's menu) set the same params. Values of one
// filter are alternatives; different filters, and the search text, must all hold.
//
//   types=["expense","income"]   the kind of move; a move into or out of savings is a transfer
//   accounts=[<id>]              either leg on one of these accounts
//   categories=[<id>]            the category, or any subcategory of it
//   payees=["Magnum"]            the merchant or the payee as typed, case aside
//   uncategorised=true           an expense or income with no category
//   refunds=true                 income in an expense category, a returned purchase
//   receipts=true                a fiscal receipt is attached
//   missed=true                  only the planned operations whose day went by unrecorded; no
//                                recorded row passes, and the page applies it to its planned rows

export const TYPE_VALUES = ["expense", "income", "transfer", "debt"] as const;
export type TypeValue = (typeof TYPE_VALUES)[number];

const ids = z.catch(z.optional(z.array(z.string())), undefined);
const flag = z.catch(z.optional(z.boolean()), undefined);

/** The filters' search params, for a route's `validateSearch`. */
export const transactionFiltersSchema = {
  types: z.catch(z.optional(z.array(z.enum(TYPE_VALUES))), undefined),
  accounts: ids,
  categories: ids,
  payees: ids,
  uncategorised: flag,
  refunds: flag,
  receipts: flag,
  missed: flag,
};

export interface TransactionFilters {
  readonly types?: TypeValue[] | undefined;
  readonly accounts?: string[] | undefined;
  readonly categories?: string[] | undefined;
  readonly payees?: string[] | undefined;
  readonly uncategorised?: boolean | undefined;
  readonly refunds?: boolean | undefined;
  readonly receipts?: boolean | undefined;
  readonly missed?: boolean | undefined;
}

export type FilterKey = keyof typeof transactionFiltersSchema;
export const FILTER_KEYS = Object.keys(transactionFiltersSchema) as FilterKey[];

/** Every filter off, to spread into a navigation that clears them. */
export const NO_FILTERS = {
  types: undefined,
  accounts: undefined,
  categories: undefined,
  payees: undefined,
  uncategorised: undefined,
  refunds: undefined,
  receipts: undefined,
  missed: undefined,
} satisfies Record<FilterKey, undefined>;

/** How many filters are on: a filter counts once, however many values it has. */
export const activeFilters = (filters: TransactionFilters): number =>
  FILTER_KEYS.filter((key) => {
    const value = filters[key];
    return Array.isArray(value) ? value.length > 0 : value === true;
  }).length;

/** Whether a transaction passes every filter that is on. */
export function matchesFilters(
  t: Transaction,
  filters: TransactionFilters,
  lookups: Lookups,
): boolean {
  const { types, accounts, categories, payees } = filters;
  // a recorded row is never missed; the page lists the missed planned operations itself
  if (filters.missed) return false;
  if (types?.length && !types.includes(typeOf(t, lookups.accountsById))) return false;
  if (
    accounts?.length &&
    ![t.incomeAccount, t.outcomeAccount].some((id) => accounts.includes(id ?? ""))
  )
    return false;
  if (categories?.length) {
    const category = categoryOf(t, lookups.tagsById);
    if (
      !category ||
      !(categories.includes(category.id) || categories.includes(category.parent ?? ""))
    )
      return false;
  }
  if (payees?.length) {
    const merchant = t.merchant === null ? undefined : lookups.merchantsById.get(t.merchant);
    const names = [merchant?.title, t.payee].flatMap((name) => (name ? [fold(name)] : []));
    if (!payees.some((payee) => names.includes(fold(payee)))) return false;
  }
  if (filters.uncategorised && !isUncategorised(t, lookups)) return false;
  if (filters.refunds && !isRefund(t, lookups.accountsById, lookups.tagsById)) return false;
  if (filters.receipts && !t.qrCode) return false;
  return true;
}

/** The type a row is filtered by: a move into or out of savings is a transfer. */
export function typeOf(t: Transaction, accountsById: ReadonlyMap<string, Account>): TypeValue {
  const movement = movementOf(t, accountsById);
  return movement === "to-savings" || movement === "from-savings" ? "transfer" : movement;
}

/**
 * An expense or income that has no category, or one since deleted. Transfers (savings moves too)
 * and debts never take a category, so they are never uncategorised.
 */
export function isUncategorised(
  t: Transaction,
  lookups: Pick<Lookups, "tagsById" | "accountsById">,
): boolean {
  const type = typeOf(t, lookups.accountsById);
  return (type === "expense" || type === "income") && !categoryOf(t, lookups.tagsById);
}

/** One filter a transaction offers to narrow the list to its kind, with the menu's words for it. */
export interface RowFilter {
  readonly key: "payees" | "categories" | "accounts";
  readonly value: string;
  readonly label: string;
}

/**
 * The filters a transaction offers: its payee, its category, and each of its accounts, in that
 * order. The row's menu and the editor's menu both list these.
 */
export function filtersOf(t: Transaction, lookups: Lookups): RowFilter[] {
  const merchant = t.merchant === null ? undefined : lookups.merchantsById.get(t.merchant);
  const payee = merchant?.title ?? t.payee;
  const category = categoryOf(t, lookups.tagsById);
  const accounts = [
    ...new Set([t.outcomeAccount, t.incomeAccount].flatMap((id) => (id === null ? [] : [id]))),
  ].flatMap((id) => {
    const account = lookups.accountsById.get(id);
    return account ? [account] : [];
  });
  return [
    ...(payee ? [{ key: "payees" as const, value: payee, label: m.tx_menu_payee({ payee }) }] : []),
    ...(category
      ? [
          {
            key: "categories" as const,
            value: category.id,
            label: m.tx_menu_category({ category: category.title }),
          },
        ]
      : []),
    ...accounts.map((account) => ({
      key: "accounts" as const,
      value: account.id,
      label: m.tx_menu_account({ account: account.title }),
    })),
  ];
}

/** The search params that show only what one filter takes: the others and the search text off. */
export const onlyFilter = ({ key, value }: Pick<RowFilter, "key" | "value">) => ({
  ...NO_FILTERS,
  q: undefined,
  ...(key === "payees"
    ? { payees: [value] }
    : key === "categories"
      ? { categories: [value] }
      : { accounts: [value] }),
});
