import type { Ledger } from "#/hooks/use-ledger.ts";
import { shared } from "#/lib/shared.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { accountsPanel } from "./panel.ts";

const panelOf = shared((ledger: Ledger, transactions: ReadonlyArray<Transaction> | undefined) => {
  const panel = accountsPanel({
    accounts: [...ledger.accountsById.values()],
    transactions: transactions ?? [],
    merchantsById: ledger.merchantsById,
    currency: ledger.currency,
    rates: ledger.instruments,
  });
  return { ...panel, debts: transactions ? panel.debts : null };
});

/**
 * The panel's numbers, shared by the panel, its strip and the phone sheet. `debts` is null until the transactions
 * are loaded, so an empty list is never shown for debts that are still coming.
 */
export const useAccountsPanel = (ledger: Ledger) => panelOf(ledger, useTransactions().data);
