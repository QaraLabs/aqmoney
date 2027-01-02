// Historical exchange rates fetched lazily from the AqMoney server, validated, cached with a
// 1-hour TTL, and bounded by concurrency, per-request timeout, and per-call total budget.
import { isCalendarDate } from "@aqmoney/engine/sync/validation.ts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

/** Daily rates for one currency in RUB, oldest first: `[YYYY-MM-DD, rate]`. */
export type History = ReadonlyArray<readonly [date: string, rate: number]>;

const RatesResponse = Schema.Struct({
  rates: Schema.Array(Schema.Tuple([Schema.String, Schema.Finite])),
});
const decodeRates = Schema.decodeUnknownOption(RatesResponse);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Validates that a rate history has valid ordered YYYY-MM-DD dates and finite positive rates. */
export const validateHistory = (value: unknown): History | undefined => {
  const parsed = decodeRates(value);
  if (Option.isNone(parsed)) {
    return undefined;
  }
  let previous: string | undefined;
  for (const [day, rate] of parsed.value.rates) {
    if (!DATE_RE.test(day) || !isCalendarDate(day)) {
      return undefined;
    }
    if (!Number.isFinite(rate) || !(rate > 0)) {
      return undefined;
    }
    if (previous !== undefined && day < previous) {
      return undefined;
    }
    previous = day;
  }
  return parsed.value.rates;
};

/**
 * The rate on a date from an oldest-first history: the last rate on or before the date, else the
 * first later one, else undefined when the history is empty.
 */
export const rateOn = (history: History, date: string): number | undefined => {
  let found: number | undefined;
  for (const [day, rate] of history) {
    if (day <= date) {
      found = rate;
    } else {
      return found ?? rate;
    }
  }
  return found;
};

/** Exchange rate histories by instrument id, fetched on demand. */
export class Rates extends Context.Service<
  Rates,
  {
    /** Maximum concurrent rate fetches allowed in a call. */
    readonly maxConcurrency: number;
    /** Shared total time budget (ms) across rate fetches within one tool call. */
    readonly budgetMs: number;
    /**
     * The stored rate history of an instrument, oldest first. Undefined when the fetch failed,
     * timed out, exceeded the remaining call budget, or returned invalid data, so callers fall
     * back to the instrument's current rate.
     */
    readonly history: (
      instrument: number,
      remainingBudgetMs?: number,
    ) => Effect.Effect<History | undefined>;
  }
>()("aqmoney/mcp/Rates") {}

/** Matches the server's `Cache-Control: public, max-age=3600` on `/v1/rates/:id`. */
export const DEFAULT_CACHE_TTL_MS = 60 * 60_000;
export const DEFAULT_REQUEST_TIMEOUT_MS = 5000;
export const DEFAULT_CALL_BUDGET_MS = 10_000;
export const DEFAULT_MAX_CONCURRENCY = 4;

export interface ServerRatesOptions {
  readonly fetch?: typeof fetch;
  readonly cacheTtlMs?: number;
  readonly requestTimeoutMs?: number;
  readonly callBudgetMs?: number;
  readonly maxConcurrency?: number;
}

interface CacheEntry {
  readonly rates: History;
  readonly fetchedAt: number;
}

/**
 * Fetches `GET {server}/v1/rates/{instrumentId}` without credentials. Valid non-empty histories
 * are cached for `cacheTtlMs` (1 hour); empty or failed responses are never cached permanently.
 * Concurrency and per-request / per-call timeouts bound worst-case stalls when the server is slow.
 */
export const layerFromServer = (server: string, options: ServerRatesOptions = {}) => {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
  const requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const budgetMs = options.callBudgetMs ?? DEFAULT_CALL_BUDGET_MS;
  const maxConcurrency = Math.max(1, options.maxConcurrency ?? DEFAULT_MAX_CONCURRENCY);

  return Layer.sync(Rates, () => {
    const cache = new Map<number, CacheEntry>();
    const gate = Semaphore.makeUnsafe(maxConcurrency);

    const freshCached = (instrument: number, now: number): History | undefined => {
      const entry = cache.get(instrument);
      if (entry === undefined) {
        return undefined;
      }
      if (now - entry.fetchedAt >= cacheTtlMs) {
        cache.delete(instrument);
        return undefined;
      }
      return entry.rates;
    };

    const history = Effect.fn("Rates.history")(function* (
      instrument: number,
      remainingBudgetMs?: number,
    ) {
      const started = yield* Clock.currentTimeMillis;
      const cached = freshCached(instrument, started);
      if (cached !== undefined) {
        return cached;
      }
      const budget = remainingBudgetMs ?? requestTimeoutMs;
      if (budget <= 0) {
        return undefined;
      }
      const deadline = started + budget;

      const work = gate.withPermit(
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          const hit = freshCached(instrument, now);
          if (hit !== undefined) {
            return hit;
          }
          const left = deadline - now;
          if (left <= 0) {
            return undefined;
          }
          const timeoutMs = Math.min(requestTimeoutMs, left);
          const fetched = yield* Effect.tryPromise({
            try: async (signal) => {
              const response = await fetchImpl(`${server}/v1/rates/${instrument}`, { signal });
              if (!response.ok) {
                return undefined;
              }
              return validateHistory(await response.json());
            },
            catch: () => undefined,
          }).pipe(
            Effect.catch(() => Effect.succeed(undefined)),
            Effect.timeoutOption(Duration.millis(timeoutMs)),
          );
          if (Option.isNone(fetched)) {
            return undefined;
          }
          const loaded = fetched.value;
          // Do not cache failed or empty histories permanently.
          if (loaded !== undefined && loaded.length > 0) {
            cache.set(instrument, { rates: loaded, fetchedAt: yield* Clock.currentTimeMillis });
          }
          return loaded;
        }),
      );

      // Bound waiting for a semaphore permit by the remaining call budget as well.
      const raced = yield* Effect.timeoutOption(work, Duration.millis(budget));
      return Option.isSome(raced) ? raced.value : undefined;
    });

    return Rates.of({ maxConcurrency, budgetMs, history });
  });
};

/** Fixed rate histories in memory, for tests. */
export const layerInMemory = (entries: Iterable<readonly [number, History]> = []) =>
  Layer.sync(Rates, () => {
    const stored = new Map(entries);
    return Rates.of({
      maxConcurrency: DEFAULT_MAX_CONCURRENCY,
      budgetMs: DEFAULT_CALL_BUDGET_MS,
      history: (instrument) => Effect.succeed(stored.get(instrument) ?? []),
    });
  });
