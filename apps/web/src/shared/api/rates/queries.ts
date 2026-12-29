// Historical rates as TanStack Query state: the source's currency list, and one query per display currency, set of
// currencies and calendar year, every day of it. A past year never changes, so it is fetched once and kept for the
// session; this year's query names the last day it covers, so a new day is a new query. Screens that cover the same
// year share it, so a transaction is worth the same on each of them. Whatever could not be fetched falls back to
// ZenMoney's current rate inside the table, marked as such. Today itself always takes ZenMoney's current rate.
import { queryOptions, useQueries, useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { buildRateTable, MAX_RATE_AGE_DAYS, rateCode } from "#/lib/rates.ts";
import type { RatesDay, RateTable } from "#/lib/rates.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";

import { fetchRateCurrencies, fetchRates } from "./client.ts";

export const ratesKeys = {
  all: ["rates"] as const,
  currencies: () => ["rates", "currencies"] as const,
  year: (base: string, quotes: ReadonlyArray<string>, year: number, to: string) =>
    ["rates", base, quotes.join(","), year, to] as const,
};

export const rateCurrenciesQuery = (fetchImpl?: typeof fetch) =>
  queryOptions({
    queryKey: ratesKeys.currencies(),
    queryFn: ({ signal }) => fetchRateCurrencies({ fetch: fetchImpl, signal }),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 1,
  });

/** Every day of `year` up to `to` (the year's last day, or today in this year). */
export const ratesYearQuery = (
  base: string,
  quotes: ReadonlyArray<string>,
  year: number,
  to: string,
  fetchImpl?: typeof fetch,
) =>
  queryOptions({
    queryKey: ratesKeys.year(base, quotes, year, to),
    queryFn: ({ signal }) =>
      fetchRates({ base, quotes, from: `${year}-01-01`, to }, { fetch: fetchImpl, signal }),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 1,
  });

/** The calendar years from `first` to `last` (capped at today), each with the last day to ask for. */
export function rateYears(
  first: string,
  last: string,
  today: string,
): Array<{ year: number; to: string }> {
  const end = last < today ? last : today;
  const years: Array<{ year: number; to: string }> = [];
  for (let y = Number(first.slice(0, 4)); y <= Number(end.slice(0, 4)); y++) {
    const yearEnd = `${y}-12-31`;
    years.push({ year: y, to: yearEnd < today ? yearEnd : today });
  }
  return years;
}

/** The codes to ask for: the accounts' currencies the source lists, apart from the base; sorted, so the key is stable. */
export function rateQuotes(
  base: Instrument,
  ledger: {
    readonly accountsById: ReadonlyMap<string, Pick<Account, "instrument">>;
    readonly instruments: ReadonlyMap<number, Instrument>;
  },
  listed: ReadonlySet<string>,
): Array<string> {
  const codes = new Set<string>();
  for (const account of ledger.accountsById.values()) {
    const instrument = ledger.instruments.get(account.instrument);
    const code = instrument && instrument.id !== base.id ? rateCode(instrument) : null;
    if (code !== null && listed.has(code)) {
      codes.add(code);
    }
  }
  return [...codes].sort();
}

export interface RateTableResult {
  /** Always usable: dates without a fetched rate fall back to current rates, marked per conversion. */
  readonly table: RateTable;
  /** Some rates are still loading. */
  readonly pending: boolean;
  /** Some rates could not be fetched (offline, the source failing). */
  readonly failed: boolean;
}

/** The pure part of `useRateTable`, tested without React. */
export function combineRateYears(
  base: Instrument,
  instruments: ReadonlyMap<number, Instrument>,
  results: ReadonlyArray<Pick<UseQueryResult<Array<RatesDay>>, "data" | "isPending" | "isError">>,
  today: string,
): RateTableResult {
  return {
    table: buildRateTable({
      base: base.id,
      instruments: instruments.values(),
      days: results.flatMap((r) => r.data ?? []),
      maxAgeDays: MAX_RATE_AGE_DAYS,
      today,
    }),
    pending: results.some((r) => r.isPending),
    failed: results.some((r) => r.isError),
  };
}

/**
 * Daily rates in `base` (the display currency) for every day from `first` to `last`, for the currencies of the
 * ledger's accounts. Every calendar year the range touches is fetched whole.
 */
export function useRateTable({
  ledger,
  base,
  first,
  last,
  today,
}: {
  readonly ledger: Pick<Ledger, "accountsById" | "instruments">;
  readonly base: Instrument;
  readonly first: string;
  readonly last: string;
  readonly today: string;
}): RateTableResult {
  const listed = useQuery(rateCurrenciesQuery());
  const code = rateCode(base);
  // a base the source does not list is never asked for: everything converts at current rates, marked
  const usable = code !== null && listed.data?.has(code) === true;
  const quotes = useMemo(
    () => (usable && listed.data ? rateQuotes(base, ledger, listed.data) : []),
    [usable, listed.data, base, ledger],
  );
  const key = quotes.join(",");
  const years = useMemo(
    () => (key === "" ? [] : rateYears(first, last, today)),
    [key, first, last, today],
  );
  const combine = useCallback(
    (results: Array<UseQueryResult<Array<RatesDay>>>) =>
      combineRateYears(base, ledger.instruments, results, today),
    [base, ledger.instruments, today],
  );
  const result = useQueries({
    queries: years.map(({ year, to }) =>
      ratesYearQuery(code ?? "", key === "" ? [] : key.split(","), year, to),
    ),
    combine,
  });
  return {
    ...result,
    pending: listed.isPending || result.pending,
    failed: listed.isError || result.failed,
  };
}
