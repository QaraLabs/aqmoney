import { useMemo } from "react";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { merchantUsage } from "#/lib/merchant-usage.ts";
import type { MerchantUsage } from "#/lib/merchant-usage.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";

const NONE: ReadonlyMap<string, MerchantUsage> = new Map();

/** What the transactions say about each payee (`lib/merchant-usage.ts`); empty while they load. */
export function useMerchantUsage(ledger: Ledger) {
  const transactions = useTransactions().data;
  const usage = useMemo(
    () =>
      transactions ? merchantUsage(ledger.merchants, transactions, ledger.accountsById) : NONE,
    [ledger.merchants, ledger.accountsById, transactions],
  );
  return { usage, counted: transactions !== undefined };
}
