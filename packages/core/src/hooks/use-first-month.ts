import { useMemo } from "react";

import { firstDatedDay } from "#/lib/ledger.ts";
import { monthOf } from "#/lib/month.ts";
import type { Month } from "#/lib/month.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import { useMonthStartDay } from "#/shared/api/zenmoney/user.ts";

/**
 * The month of the first dated transaction, where the screens that go by month stop stepping back:
 * there is nothing to show before it. Undefined while the transactions load and when there are none.
 */
export function useFirstMonth(): Month | undefined {
  const transactions = useTransactions().data;
  const startDay = useMonthStartDay();
  return useMemo(() => {
    const first = firstDatedDay(transactions ?? []);
    return first === null ? undefined : monthOf(first, startDay);
  }, [transactions, startDay]);
}
