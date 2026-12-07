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

export class Auth extends Context.Service<
  Auth,
  {
    /** Answers better-auth's own endpoints (sign-up, sign-in, session, ...) under /api/auth. */
    readonly handle: (request: Request) => Effect.Effect<Response>;
    /** The user of a live session token sent as a bearer token; undefined for any other token. */
    readonly sessionUser: (token: string) => Effect.Effect<AuthUser | undefined>;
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
  });
});

export const layer = Layer.effect(Auth, make);
