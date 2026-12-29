import type { Ledger } from "#/hooks/use-ledger.ts";
import { categoryOf, categorySide, movementOf } from "#/lib/ledger.ts";
import type { Movement } from "#/lib/ledger.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import { shownTitle } from "#/shared/api/zenmoney/joined-accounts.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

export interface TransactionParts {
  readonly movement: Movement;
  readonly category: Tag | undefined;
  /** What happened: the category for an expense or income, else the kind of move. */
  readonly label: string;
  /** The reader's account it touched, or `A → B` for a transfer or a debt. */
  readonly account: string;
  /** The merchant or the payee as typed; for a debt, the person. */
  readonly payee: string | null;
}

/** A transaction in words, as its row and the advanced view's columns name it. */
export function transactionParts(t: Transaction, ledger: Ledger): TransactionParts {
  const movement = movementOf(t, ledger.accountsById);
  const category = categoryOf(t, ledger.tagsById);
  const from = shownTitle(t.outcomeAccount, ledger) ?? m.tx_unknown_account();
  const to = shownTitle(t.incomeAccount, ledger) ?? m.tx_unknown_account();
  const merchant = t.merchant === null ? undefined : ledger.merchantsById.get(t.merchant);
  const payee = merchant?.title ?? t.payee;

  switch (movement) {
    case "income":
      return {
        movement,
        category,
        // income in an expense category lowers that category's spending (`flowOf`); say so
        label:
          category === undefined
            ? m.tx_income()
            : categorySide(category) === "expense"
              ? m.tx_refund({ category: category.title })
              : category.title,
        account: to,
        payee,
      };
    case "expense":
      return {
        movement,
        category,
        label: category?.title ?? m.tx_no_category(),
        account: from,
        payee,
      };
    case "debt":
      return { movement, category, label: m.tx_debt(), account: `${from} → ${to}`, payee };
    default: {
      // from one currency of an account to another of the same: nothing left the account
      const whole = ledger.joined.get(t.outcomeAccount ?? "");
      if (whole && whole === ledger.joined.get(t.incomeAccount ?? "")) {
        return { movement, category, label: m.tx_exchange(), account: from, payee };
      }
      return {
        movement,
        category,
        label:
          movement === "to-savings"
            ? m.tx_to_savings()
            : movement === "from-savings"
              ? m.tx_from_savings()
              : m.tx_transfer(),
        account: `${from} → ${to}`,
        payee,
      };
    }
  }
}
