// Accounts, grouped as ZenMoney groups them. Another client's service data account never appears here.
import { eq, not, useLiveQuery } from "@tanstack/react-db";
import { useMutation } from "@tanstack/react-query";

import type { Referrers } from "./references";
import { deletionRow } from "./replica";
import type { Account } from "./schema";
import { liveResult, toRows, useCollections, useReplica } from "./session";

export type { Account };

export type AccountGroup = "accounts" | "savings" | "debts" | "loans";
/** The order of the accounts panel: Cards and accounts, Savings, Debts, Loans. */
export const ACCOUNT_GROUPS: readonly AccountGroup[] = ["accounts", "savings", "debts", "loans"];

/**
 * The debt account -> debts; the savings flag or a deposit -> savings; a loan -> loans; everything else (cash, cards,
 * bank and e-money accounts) -> accounts. ZenMoney's API has no group field: `type` is one of cash, ccard, checking,
 * loan, deposit, emoney, debt, and `savings` is a flag. A deposit is savings whether or not it carries the flag, as the
 * Savings screen's default set (`defaultSavingsIds`) counts it, so the panel and that screen agree.
 */
export function accountGroup(a: Pick<Account, "type" | "savings">): AccountGroup {
  if (a.type === "debt") return "debts";
  if (a.savings || a.type === "deposit") return "savings";
  if (a.type === "loan") return "loans";
  return "accounts";
}

export interface AccountGroupRows {
  readonly group: AccountGroup;
  /** Open accounts, by title. */
  readonly accounts: readonly Account[];
  /** Archived accounts, by title. */
  readonly archived: readonly Account[];
}

/**
 * Every group in panel order, empty ones too (ZenMoney always shows all four), with the open and the archived
 * accounts of each by title.
 */
export function groupAccounts(accounts: Iterable<Account>): AccountGroupRows[] {
  const open = new Map<AccountGroup, Account[]>(ACCOUNT_GROUPS.map((group) => [group, []]));
  const archived = new Map<AccountGroup, Account[]>(ACCOUNT_GROUPS.map((group) => [group, []]));
  for (const a of accounts) (a.archive ? archived : open).get(accountGroup(a))?.push(a);
  const byTitle = (x: Account, y: Account) => x.title.localeCompare(y.title);
  return ACCOUNT_GROUPS.map((group) => ({
    group,
    accounts: (open.get(group) ?? []).sort(byTitle),
    archived: (archived.get(group) ?? []).sort(byTitle),
  }));
}

/**
 * The other user an account is personal to, as the server decides it (docs/internals/shared-access.md): `role` names
 * a user of this account who is not `self`. Undefined for a general account, one's own, or a `role` naming nobody
 * here. The server sends such an account as its name only and refuses changes to it and to what is on it.
 */
export function otherHolder(
  account: Pick<Account, "role">,
  users: readonly { readonly id: number }[],
  self: number,
): number | undefined {
  const { role } = account;
  return role !== null && role !== self && users.some((user) => user.id === role)
    ? role
    : undefined;
}

/**
 * Accounts with their server-computed `balance` (native currency). Archived ones only with `archived: true`.
 * `balance` already counts the saves the server has not answered yet, as the transactions shown do.
 */
export function useAccounts({ archived = false }: { archived?: boolean } = {}) {
  const collections = useCollections();
  return liveResult(
    useLiveQuery({
      query: (q) => {
        if (!collections) return undefined;
        const all = q.from({ a: collections.account });
        return archived ? all : all.where(({ a }) => not(a.archive));
      },
    }),
  );
}

export function useAccount(id: string | undefined) {
  const collections = useCollections();
  return liveResult(
    useLiveQuery({
      query: (q) =>
        collections && id !== undefined
          ? q
              .from({ a: collections.account })
              .where(({ a }) => eq(a.id, id))
              .findOne()
          : undefined,
    }),
  );
}

/** Saves whole edited rows (rename, archive, in-balance). */
export function useSaveAccount() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (rows: Account | readonly Account[]) => replica().save({ account: toRows(rows) }),
  });
}

/**
 * Whether any live transaction or plan names the account. The app deletes only an unused account: deleting a used one
 * would make the server drop its transactions and rewrite its transfers, so a reader archives that one instead.
 */
export function accountInUse(
  referrers: Pick<Referrers, "transaction" | "reminder">,
  id: string,
): boolean {
  const names = (row: { incomeAccount: string | null; outcomeAccount: string | null }) =>
    row.incomeAccount === id || row.outcomeAccount === id;
  return (
    referrers.transaction.some((t) => !t.deleted && names(t)) || referrers.reminder.some(names)
  );
}

export function useDeleteAccount() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (account: Account) =>
      replica().save({ deletion: [deletionRow("account", account.id, account.user)] }),
  });
}
