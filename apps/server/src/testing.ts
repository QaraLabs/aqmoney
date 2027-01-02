// What the tests share: a server's configuration over a throwaway database, and accounts from before they were encrypted.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import * as ServerConfig from "./config.ts";
import * as Copy from "./persistence/copy.ts";
import { handleEdge } from "./workerEdge.ts";

/** A configuration whose database is a file in a temporary directory, removed with the scope. */
export const layerConfig = Layer.effect(
  ServerConfig.ServerConfig,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = yield* fs.makeTempDirectoryScoped();
    return {
      host: "127.0.0.1",
      port: 0,
      dbPath: path.join(directory, "test.db"),
      oldSecret: Option.some(Redacted.make("a secret only the tests know, long enough")),
      webOrigins: ["http://localhost:3000", "https://app.test"],
      signUp: true,
      ipHeader: Option.some("x-test-ip"),
      rateBurst: 120,
      rateEvery: Duration.millis(500),
      // Tests never reach the network.
      ratesEvery: Duration.zero,
    };
  }),
);

/** `fetch` as an app meets our own server, whose edge answers first: a route that is not in the contract fails here. */
export const fetchThroughEdge: typeof fetch = async (input, init) => {
  const request = new Request(input, init);
  return handleEdge(request, { webOrigins: [] }) ?? fetch(request);
};

/** The password of every old account. */
export const oldPassword = "a long test password";

/**
 * Writes into the test's database what the last server with such accounts kept of three made-up people: Dana, who shares
 * her account with Aigul and once did with Marat, and Timur, who has one of his own.
 */
export const addOldAccounts = Effect.gen(function* () {
  const { dbPath } = yield* ServerConfig.ServerConfig;
  const text = readFileSync(new URL("../testdata/old-accounts.json", import.meta.url), "utf8");
  const old = Schema.decodeUnknownSync(Schema.fromJsonString(Copy.Copy))(text);
  const file = new DatabaseSync(dbPath);
  // As the server does, or pieces of these rows stay in the file by this connection's doing.
  file.exec("PRAGMA secure_delete = ON");
  const run: Copy.Run = (statement, ...values) => file.prepare(statement).all(...values);
  file.exec("BEGIN IMMEDIATE");
  Copy.write(run, { ...Copy.read(run), ...old });
  file.exec("COMMIT");
  file.close();
});
