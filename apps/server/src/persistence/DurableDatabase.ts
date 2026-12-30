// The database inside a Durable Object's own SQLite storage; NodeDatabase.ts is the one in a file.
import type { DurableObjectStorage } from "@cloudflare/workers-types";
import * as SqliteClient from "@effect/sql-sqlite-do/SqliteClient";
import { drizzle } from "drizzle-orm/durable-sqlite";
import * as Drizzle from "drizzle-orm/effect-sqlite-do";
import { migrate } from "drizzle-orm/effect-sqlite-do/migrator";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { AuthDatabase, Database, DataVersion } from "./Database.ts";
import { migrations } from "./migrations.ts";

export const layer = (storage: DurableObjectStorage) =>
  Layer.mergeAll(
    Layer.effect(
      Database,
      Effect.gen(function* () {
        const db = yield* Drizzle.makeWithDefaults({});
        yield* migrate(db, { migrations });
        return db;
      }),
    ).pipe(Layer.provide(SqliteClient.layer({ storage }))),
    Layer.succeed(AuthDatabase, drizzle(storage)),
    // The Durable Object is the sole writer to its SQLite storage, so no external writer exists.
    Layer.succeed(DataVersion, { current: Effect.succeed(0) }),
  );
