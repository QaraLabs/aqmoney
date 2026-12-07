import * as Config from "effect/Config";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Flag } from "effect/cli";

import * as ServerConfig from "../config.ts";
import { layerAdmin } from "../server.ts";

/** The database every command opens. */
export const dbFlag = Flag.String("db").pipe(
  Flag.withDescription("SQLite file, created if missing (AQMONEY_DB)."),
  Flag.withFallbackConfig(Config.String("AQMONEY_DB")),
  Flag.withDefault("data/aqmoney.db"),
);

/** Environment only: a flag would show the secret in the process list. */
export const authSecret = Config.Redacted("AQMONEY_AUTH_SECRET");

/**
 * Runs a command that is not `serve` on the database at `db`, which it opens as `serve` does. No
 * server is started, so what describes one is never read.
 */
export const withAdmin =
  (db: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const config = Layer.succeed(ServerConfig.ServerConfig, {
        host: "127.0.0.1",
        port: 0,
        publicUrl: "http://localhost",
        dbPath: db,
        authSecret: yield* authSecret,
        webOrigins: [],
        rateBurst: 0,
        rateEvery: Duration.zero,
        ratesEvery: Duration.zero,
      });
      return yield* Effect.provide(effect, Layer.provide(layerAdmin, config));
    });
