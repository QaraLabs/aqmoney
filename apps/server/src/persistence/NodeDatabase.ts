// The database in a SQLite file, for the server on Node.
import { DatabaseSync } from "node:sqlite";

import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient";
import * as Drizzle from "drizzle-orm/effect-sqlite-node";
import { migrate } from "drizzle-orm/effect-sqlite-node/migrator";
import { drizzle } from "drizzle-orm/node-sqlite";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import { AuthDatabase, Database, DataVersion } from "./Database.ts";

/** How many copies `backUpBeforeMigrating` keeps. */
const backupsKept = 5;

/**
 * Copies the database aside before it is given migrations it has not had: they only go forward,
 * so the copy is the way back from a bad one. The copies sit in `backups/` beside the database
 * file, named by the time they were made, and the last five are kept. A new database, with no
 * migrations yet, has nothing to keep.
 */
const backUpBeforeMigrating = Effect.fn(function* (migrationsFolder: string) {
  const sql = yield* SqliteClient.SqliteClient;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { dbPath } = yield* ServerConfig.ServerConfig;
  // Drizzle's own record of the migrations it applied, one row each.
  const journal = yield* sql`
    SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'`;
  if (journal.length === 0) {
    return;
  }
  const [row] = yield* sql`SELECT count(*) AS applied FROM __drizzle_migrations`;
  const migrations = yield* fs.readDirectory(migrationsFolder);
  if (Number(row?.["applied"]) >= migrations.length) {
    return;
  }

  const directory = path.join(path.dirname(dbPath), "backups");
  yield* fs.makeDirectory(directory, { recursive: true });
  const name = `${DateTime.formatIso(yield* DateTime.now).replaceAll(/[:.]/g, "-")}.db`;
  yield* sql`VACUUM INTO ${path.join(directory, name)}`;
  const copies = (yield* fs.readDirectory(directory)).filter((file) => file.endsWith(".db")).sort();
  for (const old of copies.slice(0, -backupsKept)) {
    yield* fs.remove(path.join(directory, old));
  }
  yield* Effect.logInfo(`Copied the database to backups/${name} before migrating it`);
});

const make = Effect.gen(function* () {
  const path = yield* Path.Path;
  const db = yield* Drizzle.makeWithDefaults();
  // The client turns on WAL and a busy timeout itself; SQLite leaves foreign keys off.
  yield* db.$client`PRAGMA foreign_keys = ON`;
  // Written by `db:generate` (drizzle.config.ts) and committed.
  const migrationsFolder = path.join(import.meta.dirname, "../../drizzle");
  yield* backUpBeforeMigrating(migrationsFolder);
  yield* migrate(db, { migrationsFolder });
  return db;
});

const layerSqliteClient = Layer.unwrap(
  Effect.gen(function* () {
    const { dbPath } = yield* ServerConfig.ServerConfig;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    yield* fs.makeDirectory(path.dirname(dbPath), { recursive: true });
    return SqliteClient.layer({ filename: dbPath });
  }),
);

const database = Layer.effect(Database, make);

const dataVersion = Layer.effect(
  DataVersion,
  Effect.gen(function* () {
    const client = yield* SqliteClient.SqliteClient;
    return DataVersion.of({
      current: client<{ readonly data_version: number }>`PRAGMA data_version`.pipe(
        Effect.map((rows) => Number(rows[0]?.data_version ?? 0)),
        Effect.orElseSucceed(() => 0),
      ),
    });
  }),
);

const auth = Layer.effect(
  AuthDatabase,
  Effect.gen(function* () {
    const { dbPath } = yield* ServerConfig.ServerConfig;
    const client = yield* Effect.acquireRelease(
      Effect.sync(() => new DatabaseSync(dbPath)),
      (client) => Effect.sync(() => client.close()),
    );
    client.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
    return drizzle({ client });
  }),
);
export const layer = Layer.mergeAll(auth, dataVersion).pipe(
  Layer.provideMerge(database),
  Layer.provide(layerSqliteClient),
);
