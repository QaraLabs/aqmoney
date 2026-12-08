import { fileURLToPath } from "node:url";

import * as Config from "effect/Config";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import { Flag } from "effect/cli";

import * as ServerConfig from "../config.ts";
import { layerAdmin, layerBankAdmin } from "../server.ts";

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

/**
 * The ZenPlugins checkout. Environment for every command, so that `serve` and `bank` run the
 * same plugins; left out, it is the submodule of this repository, where the image has it too.
 */
export const zenPlugins = Config.String("AQMONEY_ZENPLUGINS").pipe(
  Config.withDefault(fileURLToPath(new URL("../../../../contrib/ZenPlugins", import.meta.url))),
);

/**
 * Seals the bank credentials. Environment only, as the auth secret; left out or empty, there is
 * no bank sync.
 */
export const banksKey = Config.option(Config.Redacted("AQMONEY_BANKS_KEY")).pipe(
  Config.map(Option.filter((key) => Redacted.value(key).trim() !== "")),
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
        zenPlugins: yield* zenPlugins,
        banksKey: yield* banksKey,
      });
      return yield* Effect.provide(effect, Layer.provide(layer, config));
    });

/**
 * Runs a command that is not `serve` on the database at `db`. No server is started, so what
 * describes one is never read.
 */
export const withAdmin = within(layerAdmin);

/** `withAdmin` for the `bank` commands, which also run plugins. */
export const withBankAdmin = within(layerBankAdmin);
