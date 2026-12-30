import { and, eq, gte, inArray, or, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as Database from "../persistence/Database.ts";
import { deletions, objects } from "../persistence/schema/documents.ts";

/** The space of the shared dictionaries: instrument, country, company. */
export const shared = 0;

export interface Tombstone {
  readonly object: string;
  readonly id: string;
  readonly stamp: number;
}

/** A document with its key and the time it carries. */
export interface Stored {
  readonly kind: string;
  readonly id: string;
  readonly changed: number;
  readonly data: string;
}

/** What an account's balance is summed from: the sides of one live transaction. */
export interface Movement {
  readonly incomeAccount: string | null;
  readonly outcomeAccount: string | null;
  readonly incomeInstrument: number;
  readonly outcomeInstrument: number;
  /** The amounts as the documents write them. */
  readonly income: string;
  readonly outcome: string;
}

/**
 * The entity document store (persistence/schema/documents.ts): JSON documents by
 * (space, kind, id) and the tombstones of deleted ones. It knows nothing of what a document means;
 * the documents it returns are their JSON text.
 */
export class Documents extends Context.Service<
  Documents,
  {
    readonly get: (
      space: number,
      kind: string,
      id: string,
    ) => Effect.Effect<string | undefined, Database.DatabaseError>;
    readonly exists: (
      space: number,
      kind: string,
      id: string,
    ) => Effect.Effect<boolean, Database.DatabaseError>;
    /** Inserts or replaces a document. `changed` is the time the document itself carries. */
    readonly put: (
      space: number,
      kind: string,
      id: string,
      changed: number,
      data: string,
    ) => Effect.Effect<void, Database.DatabaseError>;
    readonly remove: (
      space: number,
      kind: string,
      id: string,
    ) => Effect.Effect<void, Database.DatabaseError>;
    /** How many documents of these kinds a space holds. */
    readonly count: (
      space: number,
      kinds: ReadonlyArray<string>,
    ) => Effect.Effect<number, Database.DatabaseError>;
    /** Every document of these kinds a space holds. */
    readonly ofKinds: (
      space: number,
      kinds: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<Stored>, Database.DatabaseError>;
    /** The documents of a kind whose string property `field` is one of `values`. */
    readonly byField: (
      space: number,
      kind: string,
      field: string,
      values: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<string>, Database.DatabaseError>;
    /** The documents of a kind whose `date` (YYYY-MM-DD) lies in [from, to]; a bound left out is open. */
    readonly dated: (
      space: number,
      kind: string,
      from: string | undefined,
      to: string | undefined,
    ) => Effect.Effect<ReadonlyArray<string>, Database.DatabaseError>;
    /** The documents of a kind whose `tag` list holds one of `tags`. */
    readonly withAnyTag: (
      space: number,
      kind: string,
      tags: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<string>, Database.DatabaseError>;
    /** The documents of a kind with the account on either side. */
    readonly onAccount: (
      space: number,
      kind: string,
      account: string,
    ) => Effect.Effect<ReadonlyArray<string>, Database.DatabaseError>;
    /** The sides of every transaction on the account that is not deleted. */
    readonly movements: (
      space: number,
      account: string,
    ) => Effect.Effect<ReadonlyArray<Movement>, Database.DatabaseError>;
    /**
     * A user's and the shared documents changed at or after `since`, and every document of the
     * `forced` kinds; newest first.
     */
    readonly changedSince: (
      space: number,
      since: number,
      forced: ReadonlyArray<string>,
    ) => Effect.Effect<
      ReadonlyArray<{ readonly kind: string; readonly data: string }>,
      Database.DatabaseError
    >;
    /** Records that an object was deleted; a second deletion of the same id moves its stamp. */
    readonly tombstone: (
      space: number,
      object: string,
      id: string,
      stamp: number,
    ) => Effect.Effect<void, Database.DatabaseError>;
    readonly tombstoned: (
      space: number,
      object: string,
      id: string,
    ) => Effect.Effect<boolean, Database.DatabaseError>;
    /** Tombstones stamped at or after `since`, in the order the objects were first deleted. */
    readonly tombstonesSince: (
      space: number,
      since: number,
    ) => Effect.Effect<ReadonlyArray<Tombstone>, Database.DatabaseError>;
    /** Runs the effect atomically: everything it wrote is undone when it fails. */
    readonly transaction: <A, E, R>(
      effect: Effect.Effect<A, E, R>,
    ) => Effect.Effect<A, E | Database.DatabaseError, R>;
  }
>()("aqmoney/server/sync/Documents") {}

const { failed } = Database;

// The two sides as the partial indexes of the table spell them, so SQLite can use the indexes.
const incomeAccount = sql<string | null>`${objects.data}->>'$.incomeAccount'`;
const outcomeAccount = sql<string | null>`${objects.data}->>'$.outcomeAccount'`;

const at = (space: number, kind: string, id: string) =>
  and(eq(objects.space, space), eq(objects.kind, kind), eq(objects.id, id));

const make = Effect.gen(function* () {
  const db = yield* Database.Database;

  const select = (space: number, kind: string) => ({
    where: (condition: ReturnType<typeof sql>) =>
      db
        .select({ data: objects.data })
        .from(objects)
        .where(and(eq(objects.space, space), eq(objects.kind, kind), condition))
        .pipe(Effect.map((rows) => rows.map((row) => row.data))),
  });

  return Documents.of({
    get: (space, kind, id) =>
      db
        .select({ data: objects.data })
        .from(objects)
        .where(at(space, kind, id))
        .pipe(
          Effect.map((rows) => rows[0]?.data),
          failed("read a document"),
        ),
    exists: (space, kind, id) =>
      db
        .select({ id: objects.id })
        .from(objects)
        .where(at(space, kind, id))
        .pipe(
          Effect.map((rows) => rows.length > 0),
          failed("look a document up"),
        ),
    put: (space, kind, id, changed, data) =>
      db
        .insert(objects)
        .values({ space, kind, id, changed, data })
        .onConflictDoUpdate({
          target: [objects.space, objects.kind, objects.id],
          set: { changed, data },
        })
        .pipe(Effect.asVoid, failed("write a document")),
    remove: (space, kind, id) =>
      db
        .delete(objects)
        .where(at(space, kind, id))
        .pipe(Effect.asVoid, failed("remove a document")),
    count: (space, kinds) =>
      db
        .$count(objects, and(eq(objects.space, space), inArray(objects.kind, [...kinds])))
        .pipe(failed("count documents")),
    ofKinds: (space, kinds) =>
      db
        .select({
          kind: objects.kind,
          id: objects.id,
          changed: objects.changed,
          data: objects.data,
        })
        .from(objects)
        .where(and(eq(objects.space, space), inArray(objects.kind, [...kinds])))
        .pipe(failed("read documents")),
    byField: (space, kind, field, values) =>
      select(space, kind)
        .where(
          sql`${objects.data}->>${`$.${field}`} IN (SELECT value FROM json_each(${JSON.stringify(values)}))`,
        )
        .pipe(failed("find documents by a property")),
    dated: (space, kind, from, to) =>
      select(space, kind)
        .where(
          // Every date sorts between the two defaults.
          sql`${objects.data}->>'$.date' BETWEEN ${from ?? ""} AND ${to ?? "9999-12-31"}`,
        )
        .pipe(failed("find documents by date")),
    withAnyTag: (space, kind, tags) =>
      select(space, kind)
        .where(
          sql`EXISTS (SELECT 1 FROM json_each(${objects.data}, '$.tag') WHERE json_each.value IN (SELECT value FROM json_each(${JSON.stringify(tags)})))`,
        )
        .pipe(failed("find documents by tag")),
    onAccount: (space, kind, account) =>
      select(space, kind)
        .where(sql`(${incomeAccount} = ${account} OR ${outcomeAccount} = ${account})`)
        .pipe(failed("find documents by account")),
    movements: (space, account) =>
      db
        .select({
          incomeAccount,
          outcomeAccount,
          incomeInstrument: sql<number>`CAST(${objects.data}->>'$.incomeInstrument' AS INTEGER)`,
          outcomeInstrument: sql<number>`CAST(${objects.data}->>'$.outcomeInstrument' AS INTEGER)`,
          // `->` keeps the number as its JSON text, so the amount is read exactly.
          income: sql<string>`${objects.data}->'$.income'`,
          outcome: sql<string>`${objects.data}->'$.outcome'`,
        })
        .from(objects)
        .where(
          and(
            eq(objects.space, space),
            eq(objects.kind, "transaction"),
            sql`${objects.data}->>'$.deleted' = 0`,
            sql`(${incomeAccount} = ${account} OR ${outcomeAccount} = ${account})`,
          ),
        )
        .pipe(
          Effect.map((rows) =>
            rows.map((row) => ({
              ...row,
              incomeInstrument: Number(row.incomeInstrument),
              outcomeInstrument: Number(row.outcomeInstrument),
            })),
          ),
          failed("read an account's transactions"),
        ),
    changedSince: (space, since, forced) =>
      db
        .select({ kind: objects.kind, data: objects.data })
        .from(objects)
        .where(
          and(
            inArray(objects.space, [space, shared]),
            forced.length === 0
              ? gte(objects.changed, since)
              : or(gte(objects.changed, since), inArray(objects.kind, [...forced])),
          ),
        )
        .orderBy(sql`${objects.changed} DESC`, objects.id)
        .pipe(failed("read changed documents")),
    tombstone: (space, object, id, stamp) =>
      db
        .insert(deletions)
        .values({ space, object, id, stamp })
        .onConflictDoUpdate({
          target: [deletions.space, deletions.object, deletions.id],
          set: { stamp },
        })
        .pipe(Effect.asVoid, failed("write a tombstone")),
    tombstoned: (space, object, id) =>
      db
        .select({ seq: deletions.seq })
        .from(deletions)
        .where(and(eq(deletions.space, space), eq(deletions.object, object), eq(deletions.id, id)))
        .pipe(
          Effect.map((rows) => rows.length > 0),
          failed("look a tombstone up"),
        ),
    tombstonesSince: (space, since) =>
      db
        .select({ object: deletions.object, id: deletions.id, stamp: deletions.stamp })
        .from(deletions)
        .where(and(eq(deletions.space, space), gte(deletions.stamp, since)))
        .orderBy(deletions.seq)
        .pipe(failed("read tombstones")),
    transaction: (effect) =>
      db
        .transaction(() => effect)
        .pipe(
          Effect.catchTag("SqlError", (cause) =>
            Effect.fail(new Database.DatabaseError({ operation: "run a transaction", cause })),
          ),
        ),
  });
});

export const layer = Layer.effect(Documents, make);
