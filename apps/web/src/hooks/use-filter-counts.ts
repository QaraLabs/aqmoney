import { useMemo } from "react";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { filterCounts } from "@aqmoney/core/lib/transaction-filters.ts";
import { useTransactions } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

/** How many transactions of all time each category and payee filter finds; undefined while they load. */
export function useFilterCounts({ tagsById, merchantsById }: Ledger) {
  const transactions = useTransactions().data;
  return useMemo(
    () => transactions && filterCounts(transactions, { tagsById, merchantsById }),
    [transactions, tagsById, merchantsById],
  );
}
