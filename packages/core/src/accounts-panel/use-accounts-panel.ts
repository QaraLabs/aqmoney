import { useMemo } from "react";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";

import { accountsPanel } from "./panel.ts";

/**
 * The panel's numbers, shared by the panel, its strip and the phone sheet. `debts` is null until the transactions
 * are loaded, so an empty list is never shown for debts that are still coming.
 */
export function useAccountsPanel(ledger: Ledger) {
  const transactions = useTransactions().data;
  const panel = useMemo(
    () =>
      accountsPanel({
        accounts: [...ledger.accountsById.values()],
        transactions: transactions ?? [],
        merchantsById: ledger.merchantsById,
        currency: ledger.currency,
        rates: ledger.instruments,
      }),
    [ledger, transactions],
  );
  return { ...panel, debts: transactions ? panel.debts : null };
}
