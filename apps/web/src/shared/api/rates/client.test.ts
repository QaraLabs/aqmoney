import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vite-plus/test";

import { quoteAt } from "#/lib/rates.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";

import { fetchRateCurrencies, fetchRates } from "./client";
import { combineRateYears, rateQuotes, rateYears, ratesKeys, ratesYearQuery } from "./queries";

/** A fetch that answers every request with `answer` and records what it was asked. */
function fakeFetch(answer: unknown) {
  const calls: string[] = [];
  const impl: typeof fetch = async (input) => {
    calls.push(input instanceof Request ? input.url : input.toString());
    if (answer === "offline") throw new TypeError("Failed to fetch");
    if (typeof answer === "number") return new Response("{}", { status: answer });
    return Response.json(answer);
  };
  return { impl, calls };
}

const row = (date: string, quote: string, rate: unknown) => ({ date, base: "KZT", quote, rate });

describe("fetchRates", () => {
  it("groups the rows by day, drops unusable rates, and asks for nothing but codes and days", async () => {
    const { impl, calls } = fakeFetch([
      row("2026-01-05", "USD", 0.002),
      row("2026-01-05", "USDT", 0.00201),
      row("2026-01-05", "EUR", "x"),
      row("2026-01-06", "USD", 0),
      row("2026-01-06", "USDT", 0.00202),
    ]);
    const days = await fetchRates(
      { base: "kzt", quotes: ["usd", "usdt", "eur"], from: "2026-01-01", to: "2026-01-06" },
      { fetch: impl },
    );
    expect(days).toEqual([
      {
        date: "2026-01-05",
        rates: new Map([
          ["usd", 0.002],
          ["usdt", 0.00201],
        ]),
      },
      { date: "2026-01-06", rates: new Map([["usdt", 0.00202]]) },
    ]);
    expect(calls).toEqual([
      "https://api.frankfurter.dev/v2/rates?base=KZT&quotes=USD%2CUSDT%2CEUR&from=2026-01-01&to=2026-01-06",
    ]);
  });

  it("fails on an error status, a network failure or a body that is not rows", async () => {
    const ask = (answer: unknown) =>
      fetchRates(
        { base: "kzt", quotes: ["usd"], from: "2026-01-01", to: "2026-01-06" },
        { fetch: fakeFetch(answer).impl },
      );
    await expect(ask(422)).rejects.toThrow("HTTP 422");
    await expect(ask("offline")).rejects.toBeInstanceOf(TypeError);
    await expect(ask({ date: "2026-01-05" })).rejects.toThrow();
  });

  it("lists the source's currencies in lowercase", async () => {
    const { impl } = fakeFetch([{ iso_code: "USD", name: "US Dollar" }, { iso_code: "USDT" }]);
    expect([...(await fetchRateCurrencies({ fetch: impl }))]).toEqual(["usd", "usdt"]);
  });
});

const instrument = (id: number, shortTitle: string, rate: number): Instrument => ({
  id,
  shortTitle,
  rate,
  title: shortTitle,
  symbol: shortTitle,
  changed: Date.UTC(2026, 11, 1, 12) / 1000,
});
const KZT = instrument(10543, "KZT", 0.16);
const USD = instrument(1, "USD", 84);
const TON = instrument(7, "TON", 300);
const instruments = new Map([KZT, USD, TON].map((i) => [i.id, i]));

describe("rates queries", () => {
  it("asks for each calendar year the range touches, this year up to today", () => {
    expect(rateYears("2024-12-31", "2026-12-03", "2026-12-03")).toEqual([
      { year: 2024, to: "2024-12-31" },
      { year: 2025, to: "2025-12-31" },
      { year: 2026, to: "2026-12-03" },
    ]);
    expect(rateYears("2026-01-01", "2026-12-31", "2026-06-01")).toEqual([
      { year: 2026, to: "2026-06-01" },
    ]);
  });

  it("asks for the accounts' currencies the source lists, never the base", () => {
    const accounts = [KZT, USD, TON, USD].map((i, k) => [`a${k}`, { instrument: i.id }] as const);
    const ledger = { accountsById: new Map(accounts), instruments };
    expect(rateQuotes(KZT, ledger, new Set(["kzt", "usd", "eur"]))).toEqual(["usd"]);
  });

  it("caches one year per base and currencies for good", async () => {
    const client = new QueryClient();
    const { impl, calls } = fakeFetch([row("2026-01-05", "USD", 0.002)]);
    const options = ratesYearQuery("kzt", ["usd"], 2026, "2026-12-03", impl);
    expect(options.queryKey).toEqual(ratesKeys.year("kzt", ["usd"], 2026, "2026-12-03"));
    await client.fetchQuery(options);
    await client.fetchQuery(options);
    expect(calls).toHaveLength(1);
  });

  it("builds one table from the years that arrived; a date without a rate converts at the current one", () => {
    const result = combineRateYears(
      KZT,
      instruments,
      [
        {
          data: [{ date: "2026-01-05", rates: new Map([["usd", 0.002]]) }],
          isPending: false,
          isError: false,
        },
        { data: undefined, isPending: false, isError: true },
        { data: undefined, isPending: true, isError: false },
      ],
      "2026-12-05",
    );
    expect(result.pending).toBe(true);
    expect(result.failed).toBe(true);
    expect(quoteAt(result.table, USD.id, "2026-01-12")).toMatchObject({
      rate: 500,
      rateDate: "2026-01-05",
      source: "historical",
    });
    // more than a week after the last rate, the current one is used
    expect(quoteAt(result.table, USD.id, "2026-01-13")).toMatchObject({
      rate: 525,
      source: "current",
    });
  });
});
