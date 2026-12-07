// What the tests share: a server configuration over a throwaway database.
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Redacted from "effect/Redacted";

import * as ServerConfig from "./config.ts";

/** A configuration whose database is a file in a temporary directory, removed with the scope. */
export const layerConfig = (publicUrl: string) =>
  Layer.effect(
    ServerConfig.ServerConfig,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const directory = yield* fs.makeTempDirectoryScoped();
      return {
        host: "127.0.0.1",
        port: 0,
        publicUrl,
        dbPath: path.join(directory, "test.db"),
        authSecret: Redacted.make("a secret only the tests know, long enough"),
        webOrigins: ["http://localhost:3000"],
        rateBurst: 120,
        rateEvery: Duration.millis(500),
        // Tests never reach the network.
        ratesEvery: Duration.zero,
      };
    }),
  );
