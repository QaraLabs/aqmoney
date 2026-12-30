import { useSelector } from "@tanstack/react-store";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { useToday } from "#/hooks/use-today.ts";
import { transactionAccount } from "#/lib/device-preferences.ts";
import { addMonths } from "#/lib/schedule.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";

import { usualAccounts } from "./suggest.ts";

/**
 * The accounts a new entry starts on, the first that can be used: the default set in Settings, then
 * those of the last two months' expenses. Undefined while the transactions load.
 */
export function useDefaultAccounts(ledger: Ledger): ReadonlyArray<string> | undefined {
  const configured = useSelector(transactionAccount.atom);
  const today = useToday();
  const history = useTransactions({ from: addMonths(today, -2) }).data;
  return history && [configured, ...usualAccounts(history, ledger, today)];
}
