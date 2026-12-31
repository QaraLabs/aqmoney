import { useMemo } from "react";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { analyticsRange } from "#/lib/breakdown.ts";
import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { payeeWebsites } from "#/lib/merchant-usage.ts";
import type { Month } from "#/lib/month.ts";
import type { RateTable } from "#/lib/rates.ts";
import { shared } from "#/lib/shared.ts";
import { matchesFilters } from "#/lib/transaction-filters.ts";
import type { TransactionFilters } from "#/lib/transaction-filters.ts";
import { useRateTable } from "#/shared/api/rates/queries.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

const NONE: ReadonlyArray<Transaction> = [];

const contextOf = shared(
  (ledger: Ledger, rates: RateTable, all: ReadonlyArray<Transaction>): AnalyticsContext => ({
    accountsById: ledger.accountsById,
    tagsById: ledger.tagsById,
    merchantsById: ledger.merchantsById,
    rates,
    monthStartDay: ledger.user.monthStartDay,
    payeeDomain: payeeWebsites(ledger.merchants, all, ledger.accountsById),
  }),
);

// What Breakdown and Net worth read: every transaction, and daily rates in the main currency for the months on
// show (`analyticsRange`). The context is rebuilt when the rates arrive, so figures move from today's rate to
// the day's rate as they load. `filters` are the screen's; `transactions` are the rows they keep, `all` every row,
// for what is about the whole balance.
export function useAnalyticsData(
  ledger: Ledger,
  base: Instrument,
  first: Month,
  last: Month,
  today: string,
  filters?: TransactionFilters,
) {
  const all = useTransactions().data;
  const transactions = useMemo(
    () => (filters ? all?.filter((t) => matchesFilters(t, filters, ledger)) : all),
    [all, filters, ledger],
  );
  const startDay = ledger.user.monthStartDay;
  const range = useMemo(
    () => analyticsRange(first, last, today, startDay),
    [first, last, today, startDay],
  );
  const rates = useRateTable({ ledger, base, first: range.first, last: range.last, today });
  const ctx = contextOf(ledger, rates.table, all ?? NONE);
  return { all, transactions, ctx, pending: rates.pending, failed: rates.failed };
}
