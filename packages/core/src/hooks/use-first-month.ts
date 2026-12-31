import { firstDatedDay } from "#/lib/ledger.ts";
import { monthOf } from "#/lib/month.ts";
import type { Month } from "#/lib/month.ts";
import { shared } from "#/lib/shared.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { useMonthStartDay } from "#/shared/api/zenmoney/user.ts";

const firstDay = shared((transactions: ReadonlyArray<Transaction>) => firstDatedDay(transactions));

/**
 * The month of the first dated transaction, where the screens that go by month stop stepping back:
 * there is nothing to show before it. Undefined while the transactions load and when there are none.
 */
export function useFirstMonth(): Month | undefined {
  const transactions = useTransactions().data;
  const startDay = useMonthStartDay();
  const first = transactions && firstDay(transactions);
  return first ? monthOf(first, startDay) : undefined;
}
