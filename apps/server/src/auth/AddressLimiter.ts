import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";

import * as ServerConfig from "../config.ts";

const minute = 60 * 1000;

/** What one address may do before anyone is signed in: how many times, in how long. */
const limits = {
  /** Authorizations, token requests and revocations. A household's devices share an address. */
  oauth: { max: 120, window: minute },
  /** Passwords tried, across every account: the limit per account is in oauth/OAuth.ts. */
  signIn: { max: 30, window: 15 * minute },
  /** Sign-up forms sent, refused ones included. */
  signUp: { max: 10, window: 60 * minute },
};

/**
 * Limits by network address, in memory, for the routes that answer anyone. They take the place
 * of better-auth's own, which know no address here and would count every caller as one.
 */
export class AddressLimiter extends Context.Service<
  AddressLimiter,
  {
    /** Counts one request of the caller; false when it is over the limit. */
    readonly allow: (
      request: HttpServerRequest.HttpServerRequest,
      action: keyof typeof limits,
    ) => Effect.Effect<boolean>;
  }
>()("aqmoney/server/auth/AddressLimiter") {}

const make = Effect.gen(function* () {
  const { ipHeader } = yield* ServerConfig.ServerConfig;
  const counts = new Map<string, { count: number; until: number }>();
  let swept = 0;

  const addressOf = (request: HttpServerRequest.HttpServerRequest): string => {
    const address =
      (Option.isSome(ipHeader) ? request.headers[ipHeader.value] : undefined) ??
      Option.getOrElse(request.remoteAddress, () => "unknown");
    // One IPv6 customer holds a whole /64.
    return address.includes(":") && !address.includes(".")
      ? address.split(":").slice(0, 4).join(":")
      : address;
  };

  return AddressLimiter.of({
    allow: (request, action) =>
      Effect.map(Clock.currentTimeMillis, (now) => {
        if (now - swept >= minute) {
          swept = now;
          for (const [key, { until }] of counts) {
            if (now >= until) {
              counts.delete(key);
            }
          }
        }
        const { max, window } = limits[action];
        const key = `${action} ${addressOf(request)}`;
        const known = counts.get(key);
        const entry =
          known === undefined || now >= known.until ? { count: 0, until: now + window } : known;
        entry.count += 1;
        counts.set(key, entry);
        return entry.count <= max;
      }),
  });
});

export const layer = Layer.effect(AddressLimiter, make);
