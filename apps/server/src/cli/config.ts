import * as Config from "effect/Config";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { Flag } from "effect/cli";

import * as ServerConfig from "../config.ts";
import * as NodeDatabase from "../persistence/NodeDatabase.ts";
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
 * Where clients reach the server. Environment for every command, so that they agree: the OAuth
 * provider records it in the database as the resource its tokens are for.
 */
export const publicUrl = Config.String("AQMONEY_PUBLIC_URL").pipe(
  Config.withDefault("http://localhost:8080"),
);

/** Runs a command on the database at `db`, opened as `serve` opens it, with the layer's services. */
const within =
  <ROut, E1, RIn>(layer: Layer.Layer<ROut, E1, RIn | ServerConfig.ServerConfig>) =>
  (db: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const config = Layer.succeed(ServerConfig.ServerConfig, {
        host: "127.0.0.1",
        port: 0,
        publicUrl: (yield* publicUrl).replace(/\/+$/, ""),
        dbPath: db,
        authSecret: yield* authSecret,
        webOrigins: [],
        signUp: false,
        ipHeader: Option.none(),
        rateBurst: 0,
        rateEvery: Duration.zero,
        ratesEvery: Duration.zero,
      });
      return yield* Effect.provide(effect, Layer.provide(layer, config));
    });

/**
 * Runs a command that is not `serve` on the database at `db`. No server is started, so what
 * describes one is never read.
 */
export const withAdmin = within(layerAdmin);

/** `withAdmin` for a command that wants the migrated file as it is, with nothing seeded. */
export const withDatabase = within(NodeDatabase.layer);
