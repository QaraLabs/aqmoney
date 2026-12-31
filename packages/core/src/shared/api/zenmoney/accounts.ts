// Account groups shared by the panel and reports. Another client's service data account never appears here.
import { eq, not, useLiveQuery } from "@tanstack/react-db";
import { useMutation } from "@tanstack/react-query";

import { m } from "#/shared/i18n/messages.js";
import { locales } from "#/shared/i18n/runtime.js";
import type { Locale } from "#/shared/i18n/runtime.js";

import type { Referrers } from "./references.ts";
import { deletionRow } from "./replica.ts";
import type { Account } from "./schema.ts";
import { liveResult, toRows, useCollections, useReplica } from "./session.ts";

export type { Account };

export const ACCOUNT_GROUPS = ["accounts", "savings", "debts", "loans", "reserves"] as const;
export type AccountGroup = (typeof ACCOUNT_GROUPS)[number];

// Both servers store the title. Like joined currencies, the suffix is visible in ZenMoney.
// These labels are part of saved account names. Recognise every language after a locale switch.
export const newRepaymentSuffix = (locale: Locale) =>
  ` - ${m.accounts_group_reserves({}, { locale })}`;
const repaymentSuffixes = locales.map(newRepaymentSuffix);

export const repaymentSuffix = (title: string) =>
  repaymentSuffixes.find((suffix) => title.length > suffix.length && title.endsWith(suffix));

export function accountGroup(
  a: Pick<Account, "type" | "title" | "savings" | "inBalance">,
): AccountGroup {
  if (
    (a.type === "deposit" || a.type === "checking") &&
    !a.inBalance &&
    a.savings === false &&
    repaymentSuffix(a.title)
  ) {
    return "reserves";
  }
  if (a.type === "debt") {
    return "debts";
  }
  if (a.savings || a.type === "deposit") {
    return "savings";
  }
  if (a.type === "loan") {
    return "loans";
  }
  return "accounts";
}

/**
 * A deposit's principal is metadata. Its money is already in the transaction history.
 * A checking account adds startBalance to that same history, so it must start at zero.
 */
export function depositToChecking(account: Account): Account {
  if (account.type !== "deposit") {
    return account;
  }
  return {
    ...account,
    type: "checking",
    startBalance: 0,
    capitalization: null,
    percent: null,
    startDate: null,
    endDateOffset: null,
    endDateOffsetInterval: null,
    payoffStep: null,
    payoffInterval: null,
  };
}

export interface AccountGroupRows {
  readonly group: AccountGroup;
  /** Open accounts, by title. */
  readonly accounts: ReadonlyArray<Account>;
  /** Archived accounts, by title. */
  readonly archived: ReadonlyArray<Account>;
}

const byTitle = (x: Account, y: Account) => x.title.localeCompare(y.title);

/** Accounts in the reader's own order. One it does not name, as a new one, comes after those, where it was. */
export function inOrder(accounts: ReadonlyArray<Account>, order: ReadonlyArray<string>) {
  const places = new Map(order.map((id, place) => [id, place]));
  const placeOf = ({ id }: Account) => places.get(id) ?? order.length;
  return [...accounts].sort((x, y) => placeOf(x) - placeOf(y));
}

/**
 * Keep the four standard headings even when empty. Show For repayments only when it has accounts.
 */
export function groupAccounts(accounts: Iterable<Account>): Array<AccountGroupRows> {
  const open = new Map<AccountGroup, Array<Account>>(ACCOUNT_GROUPS.map((group) => [group, []]));
  const archived = new Map<AccountGroup, Array<Account>>(
    ACCOUNT_GROUPS.map((group) => [group, []]),
  );
  for (const a of accounts) {
    (a.archive ? archived : open).get(accountGroup(a))?.push(a);
  }
  return ACCOUNT_GROUPS.flatMap((group) =>
    group !== "reserves" || open.get(group)?.length || archived.get(group)?.length
      ? [
          {
            group,
            accounts: (open.get(group) ?? []).sort(byTitle),
            archived: (archived.get(group) ?? []).sort(byTitle),
          },
        ]
      : [],
  );
}

/**
 * The other user an account is personal to, as the server decides it (docs/internals/shared-access.md): `role` names
 * a user of this account who is not `self`. Undefined for a general account, one's own, or a `role` naming nobody
 * here. The server sends such an account as its name only and refuses changes to it and to what is on it.
 */
export function otherHolder(
  account: Pick<Account, "role">,
  users: ReadonlyArray<{ readonly id: number }>,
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
        if (!collections) {
          return undefined;
        }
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
    mutationFn: (rows: Account | ReadonlyArray<Account>) =>
      replica().save({ account: toRows(rows) }),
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
