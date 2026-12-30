import { createHash } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as Json from "../json/Json.ts";
import * as Database from "../persistence/Database.ts";
import { zenmoneyLinks, zenmoneySynced } from "../persistence/schema/zenmoney.ts";

/** Where a user's sync with ZenMoney stands. */
export interface Link {
  /** ZenMoney's `serverTimestamp` of the last pull. */
  readonly cursor: number;
  /** The user's id in ZenMoney. */
  readonly zenmoneyUser: number;
}

/** An object both sides hold, with the hash of our document as of the last sync. */
export interface Synced {
  readonly kind: string;
  readonly id: string;
  readonly hash: string;
}

// What each side computes for itself: leaving them out, a recomputation is not taken for an edit.
const ignored = new Set(["changed", "balance", "user"]);

/** The hash of an already-parsed document without the properties each side computes for itself. */
export const hashObject = (document: unknown): string => {
  const kept = Json.isMembers(document)
    ? Object.entries(document).filter(([name]) => !ignored.has(name))
    : [];
  return createHash("sha256").update(Json.stringify(kept)).digest("hex");
};

/** The hash of a stored document without the properties each side computes for itself. */
export const hash = (data: string): string => hashObject(Json.parse(data));

/**
 * What the two-way sync with ZenMoney remembers per user (persistence/schema/zenmoney.ts): the
 * link to the ZenMoney account and the objects that were in step at the last run.
 */
export class Links extends Context.Service<
  Links,
  {
    /** The user's link; undefined for an account that was not imported from ZenMoney. */
    readonly link: (space: number) => Effect.Effect<Link | undefined, Database.DatabaseError>;
    readonly setLink: (space: number, link: Link) => Effect.Effect<void, Database.DatabaseError>;
    readonly synced: (
      space: number,
    ) => Effect.Effect<ReadonlyArray<Synced>, Database.DatabaseError>;
    /** Records an object as in step under this hash of our document. */
    readonly mark: (
      space: number,
      kind: string,
      id: string,
      hash: string,
    ) => Effect.Effect<void, Database.DatabaseError>;
    /** Records many objects in batched statements, skipping rows whose hash did not change. */
    readonly markMany: (
      space: number,
      entries: ReadonlyArray<Synced>,
    ) => Effect.Effect<void, Database.DatabaseError>;
    /** Forgets an object: one of the sides no longer has it. */
    readonly clear: (
      space: number,
      kind: string,
      id: string,
    ) => Effect.Effect<void, Database.DatabaseError>;
    /** Forgets many objects, batched per kind to minimize statements under DO's parameter limit. */
    readonly clearMany: (
      space: number,
      entries: ReadonlyArray<{ readonly kind: string; readonly id: string }>,
    ) => Effect.Effect<void, Database.DatabaseError>;
  }
>()("aqmoney/server/zenmoney/Links") {}

const { failed } = Database;

const make = Effect.gen(function* () {
  const db = yield* Database.Database;

  const markMany = Effect.fn("Links.markMany")(function* (
    space: number,
    entries: ReadonlyArray<Synced>,
  ) {
    // 4 bound columns per row => 25 rows = 100 params, matching Durable Object's SQL limit.
    for (let offset = 0; offset < entries.length; offset += 25) {
      const batch = entries.slice(offset, offset + 25).map(({ kind, id, hash }) => ({
        space,
        kind,
        id,
        hash,
      }));
      yield* db
        .insert(zenmoneySynced)
        .values(batch)
        .onConflictDoUpdate({
          target: [zenmoneySynced.space, zenmoneySynced.kind, zenmoneySynced.id],
          set: { hash: sql`excluded.hash` },
          setWhere: sql`${zenmoneySynced.hash} IS NOT excluded.hash`,
        })
        .pipe(Effect.asVoid, failed("mark objects as synced"));
    }
  });

  const clearMany = Effect.fn("Links.clearMany")(function* (
    space: number,
    entries: ReadonlyArray<{ readonly kind: string; readonly id: string }>,
  ) {
    if (entries.length === 0) {
      return;
    }
    const byKind = Map.groupBy(entries, (entry) => entry.kind);
    for (const [kind, items] of byKind) {
      yield* db
        .delete(zenmoneySynced)
        .where(
          and(
            eq(zenmoneySynced.space, space),
            eq(zenmoneySynced.kind, kind),
            sql`${zenmoneySynced.id} IN (SELECT value FROM json_each(${JSON.stringify(items.map((item) => item.id))}))`,
          ),
        )
        .pipe(Effect.asVoid, failed("forget synced objects"));
    }
  });

  return Links.of({
    link: (space) =>
      db
        .select({ cursor: zenmoneyLinks.cursor, zenmoneyUser: zenmoneyLinks.zenmoneyUser })
        .from(zenmoneyLinks)
        .where(eq(zenmoneyLinks.space, space))
        .pipe(
          Effect.map((rows) => rows[0]),
          failed("read a ZenMoney link"),
        ),
    setLink: (space, link) =>
      db
        .insert(zenmoneyLinks)
        .values({ space, ...link })
        .onConflictDoUpdate({ target: zenmoneyLinks.space, set: link })
        .pipe(Effect.asVoid, failed("write a ZenMoney link")),
    synced: (space) =>
      db
        .select({ kind: zenmoneySynced.kind, id: zenmoneySynced.id, hash: zenmoneySynced.hash })
        .from(zenmoneySynced)
        .where(eq(zenmoneySynced.space, space))
        .pipe(failed("read synced objects")),
    mark: (space, kind, id, hash) =>
      db
        .insert(zenmoneySynced)
        .values({ space, kind, id, hash })
        .onConflictDoUpdate({
          target: [zenmoneySynced.space, zenmoneySynced.kind, zenmoneySynced.id],
          set: { hash },
          setWhere: sql`${zenmoneySynced.hash} IS NOT excluded.hash`,
        })
        .pipe(Effect.asVoid, failed("mark an object as synced")),
    markMany,
    clear: (space, kind, id) =>
      db
        .delete(zenmoneySynced)
        .where(
          and(
            eq(zenmoneySynced.space, space),
            eq(zenmoneySynced.kind, kind),
            eq(zenmoneySynced.id, id),
          ),
        )
        .pipe(Effect.asVoid, failed("forget a synced object")),
    clearMany,
  });
});

export const layer = Layer.effect(Links, make);
