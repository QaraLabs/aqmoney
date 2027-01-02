import * as Config from "effect/Config";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { Flag } from "effect/cli";

import * as ServerConfig from "../config.ts";
import * as NodeDatabase from "../persistence/NodeDatabase.ts";
import { layerRates } from "../server.ts";

/** The database every command opens. */
export const dbFlag = Flag.String("db").pipe(
  Flag.withDescription("SQLite file, created if missing (AQMONEY_DB)."),
  Flag.withFallbackConfig(Config.String("AQMONEY_DB")),
  Flag.withDefault("data/aqmoney.db"),
);

/** Environment only: a flag would show the secret in the process list. */
export const oldSecret = Config.Redacted("AQMONEY_AUTH_SECRET").pipe(Config.option);

/** Runs a command on the database at `db`, opened as `serve` opens it, with the layer's services. */
const within =
  <ROut, E1, RIn>(layer: Layer.Layer<ROut, E1, RIn | ServerConfig.ServerConfig>) =>
  (db: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const config = Layer.succeed(ServerConfig.ServerConfig, {
        host: "127.0.0.1",
        port: 0,
        dbPath: db,
        oldSecret: Option.none(),
        webOrigins: [],
        signUp: false,
        ipHeader: Option.none(),
        rateBurst: 0,
        rateEvery: Duration.zero,
        ratesEvery: Duration.zero,
      });
      return yield* Effect.provide(effect, Layer.provide(layer, config));
    });

/** For the commands about exchange rates, over a dictionary that is filled. */
export const withRates = within(layerRates);

/** For a command that wants the migrated file as it is. */
export const withDatabase = within(NodeDatabase.layer);
