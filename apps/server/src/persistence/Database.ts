import type { SQLiteEffectDatabase } from "drizzle-orm/sqlite-core/effect";
import type { EffectSQLiteDoQueryEffectHKT } from "drizzle-orm/effect-sqlite-do/session";
import type { SQLiteAsyncDatabase } from "drizzle-orm/sqlite-core/async";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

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

/** Drizzle over the server’s SQLite database. Its queries are Effects: `yield* db.select()...`. */
export class Database extends Context.Service<
  Database,
  SQLiteEffectDatabase<EffectSQLiteDoQueryEffectHKT, unknown>
>()("aqmoney/server/persistence/Database") {}

/** better-auth needs a promise-compatible adapter to the same SQLite store. */
export class AuthDatabase extends Context.Service<
  AuthDatabase,
  SQLiteAsyncDatabase<"sync", unknown>
>()("aqmoney/server/AuthDatabase") {}
