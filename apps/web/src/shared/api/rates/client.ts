// Daily exchange rates from Frankfurter (frankfurter.dev, v2): reference rates from central banks and other official
// institutions, blended into one rate per currency and day, crypto included.
//
// Privacy: a request names only dates and currency codes. It carries no amount, account, token or identifier, so it
// reveals nothing of the user's finances. The API keeps no request logs.
//
// Facts checked on 2026-12-03:
// - `GET /v2/rates?base=KZT&quotes=USD,USDT&from=YYYY-MM-DD&to=YYYY-MM-DD` answers every day of the range that has a
//   rate, weekends too, as `[{ "date", "base", "quote", "rate" }]`, rate in units of `quote` per one `base`. A day not
//   published yet is simply absent; a range before a currency's coverage answers `[]`.
// - One unknown code in `base` or `quotes` fails the whole request with 422, so only codes from `/v2/currencies` are
//   asked for.
// - A year of a few currencies is about 120 kB and answers in 1–3 s uncached; ten years in one request took 20 s, so
//   ranges are asked for a calendar year at a time.
// - Crypto is limited to coins with CME futures (BTC, ETH, SOL, XRP…) plus USDT and USDC. Other coins are not listed,
//   and value at ZenMoney's current rate.
import { z } from "zod/mini";

import type { RatesDay } from "#/lib/rates.ts";

export const RATES_API = "https://api.frankfurter.dev/v2";

const currenciesSchema = z.array(z.looseObject({ iso_code: z.string() }));

const isoDate = z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/));
/** A row with an unusable rate is dropped, not fatal: one bad value must not lose the whole year. */
const rowsSchema = z.array(z.looseObject({ date: isoDate, quote: z.string(), rate: z.unknown() }));

async function getJson(url: string, fetchImpl: typeof fetch, signal?: AbortSignal) {
  const response = await fetchImpl(url, { signal });
  if (!response.ok) {
    throw new Error(`Exchange rates: HTTP ${response.status}`);
  }
  return (await response.json()) as unknown;
}

/** The codes the source has rates for, lowercase. */
export async function fetchRateCurrencies({
  fetch: fetchImpl = fetch,
  signal,
}: { fetch?: typeof fetch; signal?: AbortSignal } = {}): Promise<ReadonlySet<string>> {
  const list = currenciesSchema.parse(await getJson(`${RATES_API}/currencies`, fetchImpl, signal));
  return new Set(list.map((c) => c.iso_code.toLowerCase()));
}

/**
 * The rate sets of every day from `from` to `to` (both inclusive) that has one, in units of each of `quotes` per one
 * `base`. Codes in lowercase, as the source lists them.
 */
export async function fetchRates(
  {
    base,
    quotes,
    from,
    to,
  }: { base: string; quotes: ReadonlyArray<string>; from: string; to: string },
  { fetch: fetchImpl = fetch, signal }: { fetch?: typeof fetch; signal?: AbortSignal } = {},
): Promise<Array<RatesDay>> {
  const params = new URLSearchParams({
    base: base.toUpperCase(),
    quotes: quotes.map((q) => q.toUpperCase()).join(","),
    from,
    to,
  });
  const rows = rowsSchema.parse(await getJson(`${RATES_API}/rates?${params}`, fetchImpl, signal));
  const days = new Map<string, Map<string, number>>();
  for (const row of rows) {
    if (typeof row.rate !== "number" || !Number.isFinite(row.rate) || row.rate <= 0) {
      continue;
    }
    const day = days.get(row.date) ?? new Map<string, number>();
    day.set(row.quote.toLowerCase(), row.rate);
    days.set(row.date, day);
  }
  return [...days].map(([date, rates]) => ({ date, rates }));
}
