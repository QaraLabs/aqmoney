import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { filterAnalyticsTransactions } from "#/lib/analytics-exclusions.ts";
import { analyticsRange, type AnalyticsContext } from "#/lib/breakdown.ts";
import { analyticsExclusions } from "#/lib/device-preferences.ts";
import type { Month } from "#/lib/month.ts";
import { useRateTable } from "#/shared/api/rates/queries.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";

// What Breakdown and Trends read: every transaction, and daily rates in the main currency for the months on
// show (`analyticsRange`). The context is rebuilt when the rates arrive, so figures move from today's rate to
// the day's rate as they load. By default, device-level analytics exclusions are applied.
export function useAnalyticsData(
  ledger: Ledger,
  base: Instrument,
  first: Month,
  last: Month,
  today: string,
  options?: { readonly applyExclusions?: boolean },
) {
  const raw = useTransactions().data;
  const exclusions = useSelector(analyticsExclusions.atom);
  const applyExclusions = options?.applyExclusions ?? true;
  const transactions = useMemo(
    () =>
      raw === undefined
        ? undefined
        : applyExclusions
          ? filterAnalyticsTransactions(raw, exclusions, ledger.tagsById)
          : raw,
    [raw, applyExclusions, exclusions, ledger.tagsById],
  );
  const startDay = ledger.user.monthStartDay;
  const range = useMemo(
    () => analyticsRange(first, last, today, startDay),
    [first, last, today, startDay],
  );
  const rates = useRateTable({ ledger, base, first: range.first, last: range.last, today });
  const ctx = useMemo(
    (): AnalyticsContext => ({
      accountsById: ledger.accountsById,
      tagsById: ledger.tagsById,
      merchantsById: ledger.merchantsById,
      rates: rates.table,
      monthStartDay: startDay,
    }),
    [ledger, rates.table, startDay],
  );
  return { transactions, ctx, pending: rates.pending, failed: rates.failed };
}
