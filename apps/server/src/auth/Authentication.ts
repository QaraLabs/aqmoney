import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import type * as Headers from "effect/http/Headers";

import type { DatabaseError } from "../persistence/Database.ts";
import type { Caller } from "../sync/access.ts";
import * as Users from "../users/Users.ts";
import * as Auth from "./Auth.ts";
import * as RateLimiter from "./RateLimiter.ts";

/** No token, or one that is neither a live session's nor a live OAuth access token. */
export class Unauthorized extends Schema.TaggedError<Unauthorized>()("Unauthorized", {
  /** A token was sent and refused, as opposed to none at all. */
  invalidToken: Schema.Boolean,
}) {
  override get message(): string {
    return this.invalidToken ? "The bearer token is not valid" : "No bearer token";
  }
}

/** The user is over the request limit. */
export class TooManyRequests extends Schema.TaggedError<TooManyRequests>()("TooManyRequests", {}) {
  override get message(): string {
    return "The user is over the request limit";
  }
}

/** Authenticated caller, with the OAuth client id when authenticated by an OAuth access token. */
export interface Authenticated extends Caller {
  readonly clientId: string | undefined;
}

/** Who calls a ZenMoney-compatible route. */
export class Authentication extends Context.Service<
  Authentication,
  {
    /**
     * The ZenMoney user of the request's `Authorization: Bearer` token and the space they work
     * in, within the user's request limit. The ZenMoney user is created the first time its
     * better-auth user shows up.
     */
    readonly authenticate: (
      headers: Headers.Headers,
    ) => Effect.Effect<
      Authenticated,
      Unauthorized | TooManyRequests | Users.CurrencyUnavailable | DatabaseError
    >;
  }
>()("aqmoney/server/auth/Authentication") {}

/**
 * The token of an `Authorization: Bearer` header: "" for another scheme, undefined when there is
 * no header.
 */
const bearerToken = (headers: Headers.Headers): string | undefined => {
  const header = headers["authorization"];
  if (header === undefined || header === "") {
    return undefined;
  }
  const space = header.indexOf(" ");
  if (space < 0 || header.slice(0, space).toLowerCase() !== "bearer") {
    return "";
  }
  return header.slice(space + 1).trim();
};

const make = Effect.gen(function* () {
  const auth = yield* Auth.Auth;
  const users = yield* Users.Users;
  const limiter = yield* RateLimiter.RateLimiter;

  return Authentication.of({
    authenticate: Effect.fn("Authentication.authenticate")(function* (headers: Headers.Headers) {
      const token = bearerToken(headers);
      if (token === undefined) {
        return yield* new Unauthorized({ invalidToken: false });
      }
      const info = token === "" ? undefined : yield* auth.tokenInfo(token);
      if (info === undefined) {
        return yield* new Unauthorized({ invalidToken: true });
      }
      const caller = yield* users.ensure(info.user);
      if (!(yield* limiter.allow(caller.user))) {
        return yield* new TooManyRequests();
      }
      return { ...caller, clientId: info.clientId };
    }),
  });
});

export const layer = Layer.effect(Authentication, make);
