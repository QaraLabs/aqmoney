import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ServerConfig from "../config.ts";

/**
 * The per-user request limit: a token bucket in memory. ZenMoney answered about two requests a
 * second with 429 within a minute and one every 6 s never; its real quota and window are not
 * known, so the bucket size and the refill time are settings of `serve`.
 */
export class RateLimiter extends Context.Service<
  RateLimiter,
  {
    /** Takes one token for the user; false when the bucket is empty. */
    readonly allow: (user: number | string) => Effect.Effect<boolean>;
  }
>()("aqmoney/server/auth/RateLimiter") {}

const make = Effect.gen(function* () {
  const { rateBurst, rateEvery } = yield* ServerConfig.ServerConfig;
  const every = Duration.toMillis(rateEvery);
  const buckets = new Map<number | string, { tokens: number; last: number }>();
  /** The time an empty bucket takes to fill: after it, an untouched bucket says nothing. */
  const full = rateBurst * every;
  let swept = 0;

  return RateLimiter.of({
    allow: (user) =>
      Effect.map(Clock.currentTimeMillis, (now) => {
        if (now - swept >= full) {
          swept = now;
          for (const [idle, { last }] of buckets) {
            if (now - last >= full) {
              buckets.delete(idle);
            }
          }
        }
        const bucket = buckets.get(user) ?? { tokens: rateBurst, last: now };
        buckets.set(user, bucket);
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
