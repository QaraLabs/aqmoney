import type { Ledger } from "#/hooks/use-ledger.ts";
import { topCategoryOf } from "#/lib/ledger.ts";
import { accountGroup, otherHolder, type Account } from "#/shared/api/zenmoney/accounts.ts";

import type { EditorKind } from "./draft.ts";

// What the editor's pickers offer. The open lists hold what a new transaction may use; the
// transaction's own choice is always among them, even when it would not be offered any more (an
// archived account or category), so a field never shows a choice its list lacks.

export interface AccountOption {
  readonly value: string;
  readonly label: string;
  /** Undefined for an id the replica no longer shows: a deleted account, or another client's data. */
  readonly account: Account | undefined;
  /** One of the few accounts this payee or category usually goes through: listed first, apart. */
  readonly frequent?: boolean;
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
  frequent: readonly string[] = [],
): AccountOption[] {
  const mine = (a: Account) => otherHolder(a, ledger.users, ledger.user.id) === undefined;
  const offered = ledger.accounts.filter(
    (a) => !a.archive && a.type !== "debt" && (receiving || mine(a)),
  );
  const options: AccountOption[] = offered.map((a) => ({
    value: a.id,
    label: a.title,
    account: a,
  }));
  if (current !== "" && !offered.some((a) => a.id === current)) {
    const account = ledger.accountsById.get(current);
    options.push({ value: current, label: account?.title ?? unknown, account });
  }
  // The likeliest few lead, when there are more accounts than that to look through. Then cards
  // and accounts, savings, loans; the sort is stable, so each keeps its order.
  const likely = options.length > FREQUENT ? frequent.slice(0, FREQUENT) : [];
  const ranked = options.map((o) => (likely.includes(o.value) ? { ...o, frequent: true } : o));
  return ranked.sort((a, b) => rank(a) - rank(b) || likelyOrder(a, b, likely));
}

const GROUPS = ["accounts", "savings", "loans", "debts"] as const;

/** The group an option sits in; an account that is gone is a plain account. */
export const groupOf = (o: AccountOption) => (o.account ? accountGroup(o.account) : "accounts");
const rank = (o: AccountOption) => (o.frequent ? -1 : GROUPS.indexOf(groupOf(o)));
const likelyOrder = (a: AccountOption, b: AccountOption, likely: readonly string[]) =>
  likely.indexOf(a.value) - likely.indexOf(b.value);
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
  chosen: readonly string[],
  locale: string,
): CategoryOption[] {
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
