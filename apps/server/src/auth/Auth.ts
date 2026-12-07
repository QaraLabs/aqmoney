import { DatabaseSync } from "node:sqlite";

import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-sqlite";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import * as ServerConfig from "../config.ts";
import * as Database from "../persistence/Database.ts";
import * as authSchema from "../persistence/schema/auth.ts";
import { objects } from "../persistence/schema/documents.ts";
import { authOptions } from "./options.ts";

/** A signed-in better-auth user, as far as the rest of the server needs one. */
export interface AuthUser {
  readonly id: string;
  readonly email: string;
  /** ISO 4217 code of the main currency. */
  readonly currency: string;
  /** ISO 3166-1 alpha-2 code. */
  readonly countryCode: string | null;
}

/** What a sign-up takes, from the web app's form or from `user create`. */
export interface NewUser {
  readonly email: string;
  readonly name: string;
  readonly password: Redacted.Redacted<string>;
  /** ISO 4217 code of the main currency. */
  readonly currency: string;
  /** ISO 3166-1 alpha-2 code. */
  readonly countryCode: string | undefined;
}

/** A session token and the time it stops working if it is never used. */
export interface Token {
  readonly token: Redacted.Redacted<string>;
  readonly expiresAt: Date;
}

/** better-auth refused a sign-up; `code` is its error code, such as `PASSWORD_TOO_SHORT`. */
export class SignUpRefused extends Schema.TaggedError<SignUpRefused>()("SignUpRefused", {
  code: Schema.String,
}) {
  override get message(): string {
    return `The sign-up was refused: ${this.code}`;
  }
}

/** No user signed up with this email. */
export class UserNotFound extends Schema.TaggedError<UserNotFound>()("UserNotFound", {}) {
  override get message(): string {
    return "No user has this email";
  }
}

export class Auth extends Context.Service<
  Auth,
  {
    /** Answers better-auth's own endpoints (sign-up, sign-in, session, ...) under /api/auth. */
    readonly handle: (request: Request) => Effect.Effect<Response>;
    /** The user of a live session token sent as a bearer token; undefined for any other token. */
    readonly sessionUser: (token: string) => Effect.Effect<AuthUser | undefined>;
    /**
     * Signs a user up as the sign-up endpoint does, with its validation, and leaves them signed
     * out. Their ZenMoney user is created at their first API call, as after any sign-up.
     */
    readonly createUser: (user: NewUser) => Effect.Effect<void, SignUpRefused>;
    /**
     * A new session of the user with this email, for a client that cannot sign in: its token is
     * a bearer token of the ZenMoney-compatible API. It lives as a signed-in session does: until
     * `expiresAt`, moved forward while the token is in use.
     */
    readonly createToken: (email: string) => Effect.Effect<Token, UserNotFound>;
  }
>()("aqmoney/server/auth/Auth") {}

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  // Not used here, but the tables better-auth reads exist only once Database has migrated.
  yield* Database.Database;

  // better-auth awaits its adapter's queries, and the queries of Database are Effects, so it
  // gets a promise-style Drizzle on a second connection to the same file.
  const client = yield* Effect.acquireRelease(
    Effect.sync(() => new DatabaseSync(config.dbPath)),
    (client) => Effect.sync(() => client.close()),
  );
  client.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");

  const db = drizzle({ client });

  const auth = betterAuth({
    ...authOptions,
    baseURL: config.publicUrl,
    secret: Redacted.value(config.authSecret),
    trustedOrigins: [...config.webOrigins],
    database: drizzleAdapter(db, { provider: "sqlite", schema: authSchema }),
    databaseHooks: {
      user: {
        create: {
          // A currency is usable once it has an instrument, which it gets with its first exchange
          // rate (dictionary/Dictionary.ts). Refused here, so nobody signs up into an account
          // that cannot sync.
          before: async (user) => {
            const instruments = await db
              .select({ id: objects.id })
              .from(objects)
              .where(
                and(
                  eq(objects.space, 0),
                  eq(objects.kind, "instrument"),
                  eq(
                    sql`${objects.data}->>'$.shortTitle'`,
                    user["currency"] ?? authOptions.user.additionalFields.currency.defaultValue,
                  ),
                ),
              );
            if (instruments.length === 0) {
              throw new APIError("SERVICE_UNAVAILABLE", {
                code: "CURRENCY_UNAVAILABLE",
                message: "No exchange rate for this currency yet",
              });
            }
          },
        },
      },
    },
  });

  return Auth.of({
    // better-auth answers its own failures as responses; a rejection here is a defect.
    handle: (request) => Effect.promise(() => auth.handler(request)),
    sessionUser: (token) =>
      Effect.promise(() =>
        // Only this header: a session cookie is not a token of the ZenMoney-compatible API.
        auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${token}` }) }),
      ).pipe(
        Effect.map((session) =>
          session === null
            ? undefined
            : {
                id: session.user.id,
                email: session.user.email,
                currency: session.user.currency,
                countryCode: session.user.countryCode ?? null,
              },
        ),
      ),
    createUser: Effect.fn("Auth.createUser")(function* (user: NewUser) {
      const { token } = yield* Effect.tryPromise({
        try: () =>
          auth.api.signUpEmail({
            body: {
              email: user.email,
              name: user.name,
              password: Redacted.value(user.password),
              currency: user.currency,
              ...(user.countryCode === undefined ? {} : { countryCode: user.countryCode }),
            },
          }),
        catch: (cause) => cause,
      }).pipe(
        // The code only: a message may quote what was sent. Anything else is a defect.
        Effect.catch((cause) =>
          cause instanceof APIError
            ? Effect.fail(new SignUpRefused({ code: cause.body?.code ?? String(cause.status) }))
            : Effect.die(cause),
        ),
      );
      // A sign-up signs in. Nobody holds this session, so it does not stay.
      if (token !== null) {
        yield* Effect.promise(async () =>
          (await auth.$context).internalAdapter.deleteSession(token),
        );
      }
    }),
    createToken: Effect.fn("Auth.createToken")(function* (email: string) {
      const session = yield* Effect.promise(async () => {
        const { internalAdapter } = await auth.$context;
        // Emails are stored in lower case.
        const found = await internalAdapter.findUserByEmail(email.toLowerCase());
        return found === null ? undefined : internalAdapter.createSession(found.user.id);
      });
      if (session === undefined) return yield* new UserNotFound();
      return { token: Redacted.make(session.token), expiresAt: session.expiresAt };
    }),
  });
});

export const layer = Layer.effect(Auth, make);
