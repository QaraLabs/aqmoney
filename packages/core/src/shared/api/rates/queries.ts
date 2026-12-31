// Historical rates as TanStack Query state: the source's currency list, and one query per display currency, set of
// currencies and calendar year, every day of it. A past year never changes, so it is fetched once and kept for the
// session; this year's query names the last day it covers, so a new day is a new query. Screens that cover the same
// year share it, so a transaction is worth the same on each of them. Whatever could not be fetched falls back to
// ZenMoney's current rate inside the table, marked as such. Today itself always takes ZenMoney's current rate.
import { queryOptions, useQueries, useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { buildRateTable, MAX_RATE_AGE_DAYS, rateCode } from "#/lib/rates.ts";
import type { RatesDay, RateTable } from "#/lib/rates.ts";
import { shared } from "#/lib/shared.ts";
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

const tableOf = shared(
  (
    instruments: ReadonlyMap<number, Instrument>,
    base: number,
    today: string,
    ...years: ReadonlyArray<ReadonlyArray<RatesDay> | undefined>
  ) =>
    buildRateTable({
      base,
      instruments: instruments.values(),
      days: years.flatMap((days) => days ?? []),
      maxAgeDays: MAX_RATE_AGE_DAYS,
      today,
    }),
);

type YearResult = Pick<UseQueryResult<Array<RatesDay>>, "data" | "isPending" | "isError">;

/** The pure part of `useRateTable`, tested without React. One table for the same years, whichever screen asks. */
export function combineRateYears(
  base: Instrument,
  instruments: ReadonlyMap<number, Instrument>,
  results: ReadonlyArray<YearResult>,
  today: string,
): RateTableResult {
  return {
    table: tableOf(instruments, base.id, today, ...results.map((r) => r.data)),
    pending: results.some((r) => r.isPending),
    failed: results.some((r) => r.isError),
  };
}

const yearResults = (results: Array<UseQueryResult<Array<RatesDay>>>) =>
  results.map(({ data, isPending, isError, isLoading }) => ({
    data,
    isPending,
    isError,
    isLoading,
  }));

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
  const results = useQueries({
    queries: years.map(({ year, to }) =>
      ratesYearQuery(code ?? "", key === "" ? [] : key.split(","), year, to),
    ),
    combine: yearResults,
  });
  // The years answer one by one, and with each new table every figure on show is worked out again. So those still on
  // their way are waited for and taken together. Offline there is nothing to wait for.
  const [taken, setTaken] = useState({ years, results });
  const loading = results.some((r) => r.isLoading);
  if (taken.results !== results && (!loading || taken.years !== years)) {
    setTaken({ years, results });
  }
  const { table } = combineRateYears(base, ledger.instruments, taken.results, today);
  const result = {
    table,
    pending: results.some((r) => r.isPending),
    failed: results.some((r) => r.isError),
  };
  return {
    ...result,
    pending: listed.isPending || result.pending,
    failed: listed.isError || result.failed,
  };
}
