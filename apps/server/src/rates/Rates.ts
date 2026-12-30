import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as HttpClient from "effect/http/HttpClient";

import * as ServerConfig from "../config.ts";
import * as Dictionary from "../dictionary/Dictionary.ts";
import { currencies } from "../dictionary/iso.ts";
import type { DatabaseError } from "../persistence/Database.ts";
import { bankOfRussiaUrl, currencyApiUrl, parseBankOfRussia, parseCurrencyApi } from "./sources.ts";

/** A source did not answer with rates: the request failed, or its body is not what is expected. */
export class RatesUnavailable extends Schema.TaggedError<RatesUnavailable>()("RatesUnavailable", {
  source: Schema.Literals(["bank-of-russia", "currency-api"]),
  reason: Schema.Literals(["request", "body"]),
  /** The currencies whose rate was stored all the same, from the other source. */
  stored: Schema.Number,
}) {
  override get message(): string {
    return `No exchange rates from ${this.source}`;
  }
}

/**
 * Exchange rates: ZenMoney's source and update time are not known. Ours are the Bank of Russia's
 * daily feed, with the currencies it leaves out taken from the currency API.
 */
export class Rates extends Context.Service<
  Rates,
  {
    /**
     * Fetches the rates of the current UTC day, stores them and updates the instruments. The
     * currency API is asked only for the currencies the Bank of Russia leaves out, or for all of
     * them when the Bank of Russia does not answer (its site is unreachable from some networks,
     * and without rates there is no instrument but RUB). What one source gave is stored even when
     * the other failed; the failure is still reported, the Bank of Russia's first. Answers how
     * many currencies' rates were stored.
     */
    readonly refresh: Effect.Effect<number, RatesUnavailable | DatabaseError>;
  }
>()("aqmoney/server/rates/Rates") {}

const requestTimeout = Duration.seconds(30);
/** Both documents are a few dozen kilobytes. */
const maxBody = 4 * 1024 * 1024;

export interface FetchedRates {
  readonly date: string;
  readonly rates: ReadonlyMap<string, string>;
  readonly failure:
    | {
        readonly source: RatesUnavailable["source"];
        readonly reason: RatesUnavailable["reason"];
      }
    | undefined;
}

/**
 * Fetches today's exchange rates from the Bank of Russia and falls back to the currency API for
 * omitted currencies. Touches no database so Cloudflare's outer Worker can run the network wait
 * outside the Durable Object.
 */
export const fetchPublished = Effect.gen(function* () {
  const client = yield* HttpClient.HttpClient;

  const fetchSource = (
    source: RatesUnavailable["source"],
    url: string,
    parse: (body: string) => ReadonlyMap<string, string> | undefined,
  ) =>
    Effect.gen(function* () {
      const response = yield* client.get(url, { headers: { "user-agent": "aqmoney-server" } });
      if (response.status !== 200) {
        return yield* Effect.fail("status");
      }
      let size = 0;
      const body = yield* response.stream.pipe(
        Stream.mapEffect((chunk) => {
          size += chunk.length;
          return size > maxBody ? Effect.fail("size") : Effect.succeed(chunk);
        }),
        Stream.decodeText(),
        Stream.mkString,
      );
      return body;
    }).pipe(
      Effect.scoped,
      Effect.timeout(requestTimeout),
      Effect.mapError(() => new RatesUnavailable({ source, reason: "request", stored: 0 })),
      Effect.flatMap((body) => {
        const rates = parse(body);
        return rates === undefined
          ? Effect.fail(new RatesUnavailable({ source, reason: "body", stored: 0 }))
          : Effect.succeed(rates);
      }),
    );

  const date = new Date(yield* Clock.currentTimeMillis).toISOString().slice(0, 10);
  const primary = yield* Effect.result(
    fetchSource("bank-of-russia", bankOfRussiaUrl(date), parseBankOfRussia),
  );
  const rates = new Map(Result.isSuccess(primary) ? primary.success : []);
  if (Result.isFailure(primary)) {
    // Not a failed refresh when the currency API answers, but the rates are then its own.
    yield* Effect.logWarning("No exchange rates from the Bank of Russia", {
      reason: primary.failure.reason,
    });
  }
  const missing = currencies.filter(({ code }) => code !== "RUB" && !rates.has(code));
  const fallback =
    missing.length === 0
      ? undefined
      : yield* Effect.result(fetchSource("currency-api", currencyApiUrl, parseCurrencyApi));
  if (fallback !== undefined && Result.isSuccess(fallback)) {
    for (const { code } of missing) {
      const rate = fallback.success.get(code);
      if (rate !== undefined) {
        rates.set(code, rate);
      }
    }
  }
  const failure =
    fallback !== undefined && Result.isFailure(fallback)
      ? Result.isFailure(primary)
        ? { source: primary.failure.source, reason: primary.failure.reason }
        : { source: fallback.failure.source, reason: fallback.failure.reason }
      : undefined;
  return { date, rates, failure } satisfies FetchedRates;
});

const make = Effect.gen(function* () {
  const client = yield* HttpClient.HttpClient;
  const dictionary = yield* Dictionary.Dictionary;

  return Rates.of({
    refresh: Effect.gen(function* () {
      const { date, rates, failure } = yield* fetchPublished.pipe(
        Effect.provideService(HttpClient.HttpClient, client),
      );
      const stored = yield* dictionary.storeRates(date, rates);
      if (failure !== undefined) {
        return yield* new RatesUnavailable({
          source: failure.source,
          reason: failure.reason,
          stored,
        });
      }
      return stored;
    }).pipe(Effect.withSpan("Rates.refresh")),
  });
});

export const layer = Layer.effect(Rates, make);

/**
 * Refreshes the rates when the server starts and then every `ratesEvery`, in the background: the
 * server does not wait for the network, and a failed refresh is a warning.
 */
export const layerRefresh = Layer.effectDiscard(
  Effect.gen(function* () {
    const { ratesEvery } = yield* ServerConfig.ServerConfig;
    if (Duration.isZero(ratesEvery)) {
      return;
    }
    const rates = yield* Rates;
    const once = rates.refresh.pipe(
      Effect.andThen(Effect.logInfo("Exchange rates refreshed")),
      // The tags only: an error of the HTTP client would carry the URL and the body.
      Effect.catchTags({
        RatesUnavailable: ({ reason, source }) =>
          Effect.logWarning("Exchange rates not refreshed", { source, reason }),
        DatabaseError: ({ operation }) =>
          Effect.logWarning("Exchange rates not stored", { operation }),
      }),
    );
    yield* Effect.forkScoped(once.pipe(Effect.andThen(Effect.sleep(ratesEvery)), Effect.forever));
  }),
);
