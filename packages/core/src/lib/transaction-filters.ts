import { z } from "zod/mini";

import { optionalParam } from "#/lib/search-param.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import { shownAccount, sidesOf } from "#/shared/api/zenmoney/joined-accounts.ts";
import type { JoinedAccounts } from "#/shared/api/zenmoney/joined-accounts.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { categoryOf, isRefund, movementOf } from "./ledger.ts";
import { fold } from "./transaction-query.ts";
import type { Lookups } from "./transaction-query.ts";

// The filters every screen shares (DESIGN.md, Filter bar): each is its own search param, so a
// filtered screen is a link, and the filter bar, the accounts panel
// and every link into a list (a person's debts, a savings bucket, a row's menu) set the same
// params. Values of one filter are alternatives; different filters, and the search text, must all
// hold. An exclusion wins over an inclusion that takes the same row. An id the ledger does not have
// matches nothing, so a link to a deleted account shows an empty screen, never every account.
//
//   types=["expense","income"]   the kind of move; a move into or out of savings is a transfer
//   accounts=[<id>]              either leg on one of these accounts; the shell's own param, which
//                                the accounts panel sets and every screen keeps
//   categories=[<id>]            the category, or any subcategory of it
//   excludeAccounts=[<id>]       neither leg on one of these accounts
//   excludeCategories=[<id>]     not in the category, nor in any subcategory of it
//   payees=["Magnum"]            the merchant or the payee as typed, case aside
//   uncategorised=true           an expense or income with no category
//   refunds=true                 income in an expense category, a returned purchase
//   receipts=true                a fiscal receipt is attached

export const TYPE_VALUES = ["expense", "income", "transfer", "debt"] as const;
export type TypeValue = (typeof TYPE_VALUES)[number];

const ids = optionalParam(z.array(z.string()));
const flag = optionalParam(z.boolean());

/** The account selection, for the shell's `validateSearch`: every screen under it has it. */
export const accountFilterSchema = { accounts: ids };

/** The filters a report takes (Overview, Breakdown, Budget, Schedule), for a route's `validateSearch`. */
export const reportFiltersSchema = {
  ...accountFilterSchema,
  categories: ids,
  excludeAccounts: ids,
  excludeCategories: ids,
};

/** Every filter's search param, for a route's `validateSearch`. */
export const transactionFiltersSchema = {
  types: optionalParam(z.array(z.enum(TYPE_VALUES))),
  ...reportFiltersSchema,
  payees: ids,
  uncategorised: flag,
  refunds: flag,
  receipts: flag,
  inBalance: flag,
};

export interface TransactionFilters {
  readonly types?: Array<TypeValue> | undefined;
  readonly accounts?: Array<string> | undefined;
  readonly categories?: Array<string> | undefined;
  readonly excludeAccounts?: Array<string> | undefined;
  readonly excludeCategories?: Array<string> | undefined;
  readonly payees?: Array<string> | undefined;
  readonly uncategorised?: boolean | undefined;
  readonly refunds?: boolean | undefined;
  readonly receipts?: boolean | undefined;
  readonly inBalance?: boolean | undefined;
}

export type FilterKey = keyof typeof transactionFiltersSchema;
export const FILTER_KEYS: ReadonlyArray<FilterKey> = z.keyof(
  z.object(transactionFiltersSchema),
).options;

/** Every filter off, to spread into a navigation that clears them. */
export const NO_FILTERS = {
  types: undefined,
  accounts: undefined,
  categories: undefined,
  excludeAccounts: undefined,
  excludeCategories: undefined,
  payees: undefined,
  uncategorised: undefined,
  refunds: undefined,
  receipts: undefined,
  inBalance: undefined,
} satisfies Record<FilterKey, undefined>;

/** How many filters are on: a filter counts once, however many values it has. */
export const activeFilters = (filters: TransactionFilters): number =>
  FILTER_KEYS.filter((key) => {
    const value = filters[key];
    return Array.isArray(value) ? value.length > 0 : value === true;
  }).length;

/** The filters in a screen's search params, for a link that carries them to another screen. */
export const pickFilters = (search: TransactionFilters): TransactionFilters =>
  Object.fromEntries(FILTER_KEYS.map((key) => [key, search[key]]));

const sameIds = (a: ReadonlyArray<string> | undefined, b: ReadonlyArray<string>): boolean =>
  a?.length === b.length && b.every((id) => a.includes(id));

/**
 * The one account a screen is narrowed to: what a new transaction starts on. A joined account counts as one, and
 * starts in its main currency.
 */
export function soleAccount(
  { accounts }: TransactionFilters,
  joined: JoinedAccounts,
): string | undefined {
  if (accounts?.length === 1) {
    return accounts[0];
  }
  const whole = joined.get(accounts?.[0] ?? "");
  return whole &&
    sameIds(
      accounts,
      whole.accounts.map((a) => a.id),
    )
    ? whole.main.id
    : undefined;
}

/**
 * The filters after a press on an account in the panel: that account alone, or no account when it
 * already was the only one. An exclusion of it goes, as the two would leave nothing. `ids` are the
 * account's own, or every currency's of a joined one.
 */
export function selectAccount<S extends TransactionFilters>(
  search: S,
  ids: ReadonlyArray<string>,
): S & Pick<TransactionFilters, "accounts" | "excludeAccounts"> {
  const rest = search.excludeAccounts?.filter((other) => !ids.includes(other));
  return {
    ...search,
    accounts: sameIds(search.accounts, ids) ? undefined : [...ids],
    excludeAccounts: rest?.length ? rest : undefined,
  };
}

/**
 * The filters after a Shift press on an account in the panel: that account added to the others, or
 * taken out when it was among them. A joined account with only some currencies selected is completed.
 */
export function toggleAccount<S extends TransactionFilters>(
  search: S,
  ids: ReadonlyArray<string>,
): S & Pick<TransactionFilters, "accounts" | "excludeAccounts"> {
  const { accounts = [], excludeAccounts } = search;
  const others = accounts.filter((id) => !ids.includes(id));
  const next = ids.every((id) => accounts.includes(id)) ? others : [...others, ...ids];
  const rest = excludeAccounts?.filter((id) => !ids.includes(id));
  return {
    ...search,
    accounts: next.length ? next : undefined,
    excludeAccounts: rest?.length ? rest : undefined,
  };
}

/** The ids the category filter finds a transaction by: its category and that one's parent. */
function categoryIdsOf(t: Transaction, lookups: Pick<Lookups, "tagsById">): Array<string> {
  const category = categoryOf(t, lookups.tagsById);
  return category ? [category.id, ...(category.parent === null ? [] : [category.parent])] : [];
}

/** The folded names the payee filter finds a transaction by: its merchant's and the one typed. */
function payeeNamesOf(t: Transaction, lookups: Pick<Lookups, "merchantsById">): Set<string> {
  const merchant = t.merchant === null ? undefined : lookups.merchantsById.get(t.merchant);
  return new Set([merchant?.title, t.payee].flatMap((name) => (name ? [fold(name)] : [])));
}

export interface FilterCounts {
  readonly category: (id: string) => number;
  readonly payee: (name: string) => number;
}

const add = (counts: Map<string, number>, key: string) =>
  counts.set(key, (counts.get(key) ?? 0) + 1);

/**
 * How many live transactions the category filter and the payee filter each find for one value, so
 * a count that links to Transactions is the number of rows it opens.
 */
export function filterCounts(
  transactions: ReadonlyArray<Transaction>,
  lookups: Pick<Lookups, "tagsById" | "merchantsById">,
): FilterCounts {
  const categories = new Map<string, number>();
  const payees = new Map<string, number>();
  for (const t of transactions) {
    if (t.deleted) {
      continue;
    }
    for (const id of categoryIdsOf(t, lookups)) {
      add(categories, id);
    }
    for (const name of payeeNamesOf(t, lookups)) {
      add(payees, name);
    }
  }
  return {
    category: (id) => categories.get(id) ?? 0,
    payee: (name) => payees.get(fold(name)) ?? 0,
  };
}

/** Whether a transaction passes every filter that is on. */
export function matchesFilters(
  t: Transaction,
  filters: TransactionFilters,
  lookups: Lookups,
): boolean {
  const { types, accounts, categories, excludeAccounts, excludeCategories, payees } = filters;
  if (types?.length && !types.includes(typeOf(t, lookups.accountsById))) {
    return false;
  }
  const onAny = (ids: ReadonlyArray<string>) =>
    [t.incomeAccount, t.outcomeAccount].some((id) => ids.includes(id ?? ""));
  if (accounts?.length && !onAny(accounts)) {
    return false;
  }
  if (excludeAccounts?.length && onAny(excludeAccounts)) {
    return false;
  }
  const inAny = (ids: ReadonlyArray<string>) =>
    categoryIdsOf(t, lookups).some((id) => ids.includes(id));
  if (categories?.length && !inAny(categories)) {
    return false;
  }
  if (excludeCategories?.length && inAny(excludeCategories)) {
    return false;
  }
  if (payees?.length) {
    const names = payeeNamesOf(t, lookups);
    if (!payees.some((payee) => names.has(fold(payee)))) {
      return false;
    }
  }
  if (filters.uncategorised && !isUncategorised(t, lookups)) {
    return false;
  }
  if (filters.refunds && !isRefund(t, lookups.accountsById, lookups.tagsById)) {
    return false;
  }
  if (filters.receipts && !t.qrCode) {
    return false;
  }
  if (filters.inBalance) {
    const touchesInBalance = [t.incomeAccount, t.outcomeAccount].some((id) => {
      if (id === null) {
        return false;
      }
      const acc = lookups.accountsById.get(id);
      return acc !== undefined && acc.inBalance && !acc.archive;
    });
    if (!touchesInBalance) {
      return false;
    }
  }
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
  /** What the filter is set to: one value, or every currency of a joined account. */
  readonly values: ReadonlyArray<string>;
  readonly label: string;
}

/**
 * The filters a transaction offers: its payee, its category, and each of its accounts, in that
 * order. The row's menu and the editor's menu both list these.
 */
export function filtersOf(
  t: Transaction,
  lookups: Lookups & { readonly joined: JoinedAccounts },
): Array<RowFilter> {
  const merchant = t.merchant === null ? undefined : lookups.merchantsById.get(t.merchant);
  const payee = merchant?.title ?? t.payee;
  const category = categoryOf(t, lookups.tagsById);
  const accounts = new Set(
    [t.outcomeAccount, t.incomeAccount].flatMap((id) => {
      const account = lookups.accountsById.get(id ?? "");
      return account ? [shownAccount(account, lookups.joined)] : [];
    }),
  );
  return [
    ...(payee
      ? [{ key: "payees" as const, values: [payee], label: m.tx_menu_payee({ payee }) }]
      : []),
    ...(category
      ? [
          {
            key: "categories" as const,
            values: [category.id],
            label: m.tx_menu_category({ category: category.title }),
          },
        ]
      : []),
    ...[...accounts].map((account) => ({
      key: "accounts" as const,
      values: sidesOf(account, lookups.joined).map((a) => a.id),
      label: m.tx_menu_account({ account: account.title }),
    })),
  ];
}

/** The search params that show only what one filter takes: the others and the search text off. */
export const onlyFilter = ({ key, values }: Pick<RowFilter, "key" | "values">) => ({
  ...NO_FILTERS,
  q: undefined,
  ...(key === "payees"
    ? { payees: [...values] }
    : key === "categories"
      ? { categories: [...values] }
      : { accounts: [...values] }),
});
