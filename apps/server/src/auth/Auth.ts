import { DatabaseSync } from "node:sqlite";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/node-sqlite";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import * as ServerConfig from "../config.ts";
import * as Database from "../persistence/Database.ts";
import * as authSchema from "../persistence/schema/auth.ts";
import { authOptions } from "./options.ts";

export class Auth extends Context.Service<
  Auth,
  {
    /** Answers better-auth's own endpoints (sign-up, sign-in, session, ...) under /api/auth. */
    readonly handle: (request: Request) => Effect.Effect<Response>;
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

  const auth = betterAuth({
    ...authOptions,
    baseURL: config.publicUrl,
    secret: Redacted.value(config.authSecret),
    trustedOrigins: [...config.webOrigins],
    database: drizzleAdapter(drizzle({ client }), { provider: "sqlite", schema: authSchema }),
  });

  return Auth.of({
    // better-auth answers its own failures as responses; a rejection here is a defect.
    handle: (request) => Effect.promise(() => auth.handler(request)),
  });
});

export const layer = Layer.effect(Auth, make);
