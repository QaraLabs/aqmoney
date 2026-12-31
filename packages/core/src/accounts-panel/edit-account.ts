import type { Ledger } from "#/hooks/use-ledger.ts";
import { accountIcons } from "#/lib/device-preferences.ts";
import {
  accountGroup,
  accountInUse,
  depositToChecking,
  newRepaymentSuffix,
  otherHolder,
  repaymentSuffix,
} from "#/shared/api/zenmoney/accounts.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import { joinCandidates, joinedRows, sidesOf } from "#/shared/api/zenmoney/joined-accounts.ts";
import type { Referrers } from "#/shared/api/zenmoney/references.ts";
import { getLocale } from "#/shared/i18n/runtime.js";

import { parseSyncIds } from "./sync-ids.ts";

// What an account's settings hold, and the rows they change. A joined account is edited through its main one.

type Accounts = Pick<Ledger, "accountsById" | "joined" | "currencyOf">;

export interface AccountEdits {
  /** Without the ending that sets an account aside for loan payments. */
  readonly title: string;
  /** Turns a deposit into a bank account. */
  readonly convert: boolean;
  readonly inBalance: boolean;
  readonly savings: boolean;
  readonly reserved: boolean;
  readonly archive: boolean;
  /** As typed; read by `parseSyncIds`. */
  readonly digits: string;
  /** The accounts joined to it, by id. */
  readonly currencies: ReadonlyArray<string>;
}

/** What setting the account aside for loan payments adds to its name. */
export const reserveSuffix = (account: Account): string =>
  repaymentSuffix(account.title) ?? newRepaymentSuffix(getLocale());

export function accountEdits(account: Account, { joined }: Pick<Accounts, "joined">): AccountEdits {
  const reserved = accountGroup(account) === "reserves";
  return {
    title: reserved ? account.title.slice(0, -reserveSuffix(account).length) : account.title,
    convert: false,
    inBalance: account.inBalance,
    savings: account.savings === true,
    reserved,
    archive: account.archive,
    digits: (account.syncID ?? []).join(", "),
    currencies: sidesOf(account, joined).flatMap((a) => (a.id === account.id ? [] : [a.id])),
  };
}

/** Which of an account's settings mean something for it as it is being edited. */
export function accountFields(
  account: Account,
  edits: Pick<AccountEdits, "convert" | "currencies">,
  { joined }: Pick<Accounts, "joined">,
) {
  const deposit = account.type === "deposit";
  return {
    // cash has no number
    digits: account.type !== "cash",
    convert: deposit,
    reserved:
      (deposit || (account.type === "checking" && sidesOf(account, joined).length === 1)) &&
      edits.currencies.length === 0,
    // a deposit is savings as it is
    savings: (!deposit || edits.convert) && account.type !== "loan",
  };
}

/** The accounts of the reader's own that can be this one's other currencies. */
export const currencyCandidates = (
  account: Account,
  { accountsById, joined, users, user }: Accounts & Pick<Ledger, "users" | "user">,
): Array<Account> =>
  joinCandidates(account, accountsById.values(), joined).filter(
    (a) => otherHolder(a, users, user.id) === undefined,
  );

/** The rows to save, only those that change. The digits must be ones `parseSyncIds` reads. */
export function editedRows(
  account: Account,
  edits: AccountEdits,
  { accountsById, joined, currencyOf }: Accounts,
): Array<Account> {
  const before = accountEdits(account, { joined });
  const name = edits.title.trim();
  const savings = edits.reserved
    ? false
    : edits.savings === before.savings
      ? account.savings
      : edits.savings;
  // left as it was unless edited: another app may keep a longer one
  const ids = edits.digits === before.digits ? undefined : parseSyncIds(edits.digits);
  return joinedRows(
    {
      ...(edits.convert ? depositToChecking(account) : account),
      title: edits.reserved && !repaymentSuffix(name) ? name + reserveSuffix(account) : name,
      savings,
      syncID: ids === undefined ? account.syncID : ids.length > 0 ? ids : null,
      inBalance: !edits.reserved && edits.inBalance,
      archive: edits.archive,
    },
    sidesOf(account, joined),
    edits.currencies.flatMap((id) => accountsById.get(id) ?? []),
    (a) => currencyOf(a.instrument).shortTitle,
  ).filter((row) => {
    const saved = accountsById.get(row.id);
    return (
      row.syncID !== saved?.syncID ||
      row.type !== saved.type ||
      row.title !== saved.title ||
      row.inBalance !== saved.inBalance ||
      row.savings !== saved.savings ||
      row.archive !== saved.archive ||
      row.role !== saved.role
    );
  });
}

/** An account in use is archived, not deleted (see `accountInUse`), and one joined with others is taken apart first. */
export const accountDeletable = (
  account: Account,
  { joined }: Pick<Accounts, "joined">,
  referrers: Pick<Referrers, "transaction" | "reminder">,
): boolean =>
  account.type !== "debt" &&
  sidesOf(account, joined).length === 1 &&
  !accountInUse(referrers, account.id);

/** A deleted account leaves no icon behind in the settings. */
export function forgetAccountIcon(id: string) {
  const icons = accountIcons.atom.get();
  if (id in icons) {
    const { [id]: _, ...rest } = icons;
    accountIcons.set(rest);
  }
}
