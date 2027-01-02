import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ServerConfig from "../config.ts";

/** The limit of requests a login may make: a token bucket in memory, its size and refill set by `serve`. */
export class RateLimiter extends Context.Service<
  RateLimiter,
  {
    /** Takes one token of the login; false when its bucket is empty. */
    readonly allow: (login: string) => Effect.Effect<boolean>;
  }
>()("aqmoney/server/limits/RateLimiter") {}

const make = Effect.gen(function* () {
  const { rateBurst, rateEvery } = yield* ServerConfig.ServerConfig;
  const every = Duration.toMillis(rateEvery);
  const buckets = new Map<string, { tokens: number; last: number }>();
  /** The time an empty bucket takes to fill: after it, an untouched bucket says nothing. */
  const full = rateBurst * every;
  let swept = 0;

  return RateLimiter.of({
    allow: (login) =>
      Effect.map(Clock.currentTimeMillis, (now) => {
        if (now - swept >= full) {
          swept = now;
          for (const [idle, { last }] of buckets) {
            if (now - last >= full) {
              buckets.delete(idle);
            }
          }
        }
        const bucket = buckets.get(login) ?? { tokens: rateBurst, last: now };
        buckets.set(login, bucket);
        // A clock set back refills nothing.
        const refill = every > 0 ? Math.max(0, now - bucket.last) / every : rateBurst;
        bucket.tokens = Math.min(rateBurst, bucket.tokens + refill);
        bucket.last = now;
        if (bucket.tokens < 1) {
          return false;
        }
        bucket.tokens -= 1;
        return true;
      }),
  });
});

export const layer = Layer.effect(RateLimiter, make);
