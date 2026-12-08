import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient";
import * as Drizzle from "drizzle-orm/effect-sqlite-node";
import { migrate } from "drizzle-orm/effect-sqlite-node/migrator";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as ServerConfig from "../config.ts";

/**
 * A query or transaction the database failed. It names what was being done, never the statement
 * or its values: those hold finance data.
 */
export class DatabaseError extends Schema.TaggedError<DatabaseError>()("DatabaseError", {
  operation: Schema.String,
  cause: Schema.Defect(),
}) {
  override get message(): string {
    return `The database failed to ${this.operation}`;
  }
}

/** Reports any failure of a query as a DatabaseError of the named operation. */
export const failed =
  (operation: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, DatabaseError, R> =>
    Effect.mapError(effect, (cause) => new DatabaseError({ operation, cause }));

/** Drizzle over the server's SQLite file. Its queries are Effects: `yield* db.select()...`. */
export class Database extends Context.Service<Database, Drizzle.EffectSQLiteNodeDatabase>()(
  "aqmoney/server/persistence/Database",
) {}

const make = Effect.gen(function* () {
  const path = yield* Path.Path;
  const db = yield* Drizzle.makeWithDefaults();
  // The client turns on WAL and a busy timeout itself; SQLite leaves foreign keys off.
  yield* db.$client`PRAGMA foreign_keys = ON`;
  // Written by `db:generate` (drizzle.config.ts) and committed.
  yield* migrate(db, { migrationsFolder: path.join(import.meta.dirname, "../../drizzle") });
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

export const layer = Layer.effect(Database, make).pipe(Layer.provide(layerSqliteClient));
