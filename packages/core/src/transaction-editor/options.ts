import type { Ledger } from "#/hooks/use-ledger.ts";
import { topCategoryOf } from "#/lib/ledger.ts";
import { accountGroup, otherHolder } from "#/shared/api/zenmoney/accounts.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";

import { shownAccounts, sidesOf } from "#/shared/api/zenmoney/joined-accounts.ts";

import type { EditorKind } from "./draft.ts";

// What the editor's pickers offer. The open lists hold what a new transaction may use; the
// transaction's own choice is always among them, even when it would not be offered any more (an
// archived account or category), so a field never shows a choice its list lacks.

export interface AccountOption {
  readonly value: string;
  readonly label: string;
  /** Undefined for an id the replica no longer shows: a deleted account, or another client's data. */
  readonly account: Account | undefined;
  readonly currencies?: ReadonlyArray<CurrencyOption>;
  /** One of the few accounts this payee or category usually goes through: listed first, apart. */
  readonly frequent?: boolean;
}

/** One currency of a joined account: an account of its own. `taken` is the one a transfer's other side is on. */
export interface CurrencyOption {
  readonly value: string;
  readonly code: string;
  readonly taken: boolean;
}

/** The currencies an account holds; undefined for one, which leaves nothing to choose. */
export function currenciesOf(
  account: Account | undefined,
  ledger: Pick<Ledger, "joined" | "currencyOf">,
  other = "",
): ReadonlyArray<CurrencyOption> | undefined {
  const sides = account ? sidesOf(account, ledger.joined) : [];
  return sides.length > 1
    ? sides.map((a) => ({
        value: a.id,
        code: ledger.currencyOf(a.instrument).shortTitle,
        taken: a.id === other,
      }))
    : undefined;
}

/**
 * An option for each account as the reader has it. A joined account is one option, on the currency already chosen
 * (`current`), else on its main one, or the next when a transfer's other side (`other`) is on that.
 */
export function optionsOf(
  accounts: ReadonlyArray<Account>,
  ledger: Ledger,
  current: string,
  other = "",
): Array<AccountOption> {
  return shownAccounts(accounts, ledger.joined).map((account) => {
    const sides = sidesOf(account, ledger.joined);
    const on = sides.find((a) => a.id === current) ?? sides.find((a) => a.id !== other) ?? account;
    const currencies = currenciesOf(account, ledger, other);
    return { value: on.id, label: account.title, account, ...(currencies && { currencies }) };
  });
}

/**
 * The accounts an account field offers: the open ones, less the debt account (Lent and Borrowed
 * write to it themselves; it is never picked), then `current` when it is not
 * one of them: an archived account, the debt account an old row was entered on, or an account that
 * is gone, named "Deleted account" (`unknown`) rather than by its id. Another user's personal
 * account is offered only where money arrives (`receiving`): the server refuses anything else on it.
 */
export function accountOptions(
  ledger: Ledger,
  current: string,
  unknown: string,
  receiving = false,
  frequent: ReadonlyArray<string> = [],
  other = "",
): Array<AccountOption> {
  const mine = (a: Account) => otherHolder(a, ledger.users, ledger.user.id) === undefined;
  const offered = ledger.accounts.filter(
    (a) => !a.archive && a.type !== "debt" && (receiving || mine(a)),
  );
  const options = optionsOf(offered, ledger, current, other);
  if (current !== "" && !offered.some((a) => a.id === current)) {
    const account = ledger.accountsById.get(current);
    options.push({ value: current, label: account?.title ?? unknown, account });
  }
  // The likeliest few lead, when there are more accounts than that to look through. Then cards
  // and accounts, savings, loans, reserves; the sort is stable, so each keeps its order.
  const shown = frequent.map((id) => ledger.joined.get(id)?.main.id ?? id);
  const likely = options.length > FREQUENT ? [...new Set(shown)].slice(0, FREQUENT) : [];
  const ranked = options.map((o) =>
    likely.includes(o.account?.id ?? "") ? { ...o, frequent: true } : o,
  );
  return ranked.sort((a, b) => rank(a) - rank(b) || likelyOrder(a, b, likely));
}

const GROUPS = ["accounts", "savings", "loans", "reserves", "debts"] as const;

/** The group an option sits in; an account that is gone is a plain account. */
export const groupOf = (o: AccountOption) => (o.account ? accountGroup(o.account) : "accounts");
const rank = (o: AccountOption) => (o.frequent ? -1 : GROUPS.indexOf(groupOf(o)));
const likelyOrder = (a: AccountOption, b: AccountOption, likely: ReadonlyArray<string>) =>
  likely.indexOf(a.account?.id ?? "") - likely.indexOf(b.account?.id ?? "");
const FREQUENT = 3;

export interface CategoryOption {
  readonly value: string;
  /** "Food › Groceries" for a subcategory: what the chips show and a search matches. */
  readonly label: string;
  /** The category's own name, as the list shows it under its parent. */
  readonly title: string;
  /** The parent's id when the parent is offered too, so the list nests it; null at the top. */
  readonly parent: string | null;
}

/**
 * The categories offered for an expense or an income: the open ones shown on that side, plus every
 * chosen one (archived, or from the other side), as a tree in the reader's language: each
 * top-level category by name, then its subcategories by name. A subcategory whose parent is not
 * offered stands at the top under its full label.
 */
export function categoryOptions(
  ledger: Ledger,
  kind: EditorKind,
  chosen: ReadonlyArray<string>,
  locale: string,
): Array<CategoryOption> {
  const offered = ledger.tags.filter(
    (t) =>
      chosen.includes(t.id) || (!t.archive && (kind === "income" ? t.showIncome : t.showOutcome)),
  );
  const ids = new Set(offered.map((t) => t.id));
  const options = offered.map((t): CategoryOption => {
    const top = topCategoryOf(t, ledger.tagsById);
    const nested = top.id !== t.id;
    return {
      value: t.id,
      label: nested ? `${top.title} › ${t.title}` : t.title,
      title: t.title,
      parent: nested && ids.has(top.id) ? top.id : null,
    };
  });
  const byLabel = (a: CategoryOption, b: CategoryOption) => a.label.localeCompare(b.label, locale);
  return options
    .filter((o) => o.parent === null)
    .sort(byLabel)
    .flatMap((top) => [top, ...options.filter((o) => o.parent === top.value).sort(byLabel)]);
}
