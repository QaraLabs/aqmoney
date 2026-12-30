import { createHash } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import * as Dictionary from "../dictionary/Dictionary.ts";
import * as Json from "../json/Json.ts";
import * as Money from "../money/Money.ts";
import * as Database from "../persistence/Database.ts";
import { mcpContextItems, mcpSchedules } from "../persistence/schema/mcp.ts";
import * as Access from "../sync/access.ts";
import * as Documents from "../sync/Documents.ts";
import * as Entities from "../sync/entities.ts";
import * as Sync from "../sync/Sync.ts";
import type { ValidationError } from "../sync/validation.ts";
import { fail } from "./arguments.ts";
import type { ToolError } from "./arguments.ts";

/** A bank or payment service of the shared dictionary. Only ZenMoney's own dictionary has any. */
const Company = Schema.Struct({
  id: Json.Int,
  title: Schema.String,
  fullTitle: Schema.optionalKey(Schema.NullOr(Schema.String)),
  www: Schema.optionalKey(Schema.NullOr(Schema.String)),
  countryCode: Schema.optionalKey(Schema.NullOr(Schema.String)),
  deleted: Schema.optionalKey(Schema.Boolean),
});
export type Company = typeof Company.Type;

/** A kind of document and how its text is read. */
export interface Kind<T> {
  readonly name: string;
  readonly read: (text: string) => Effect.Effect<T>;
}

const kind = <T, E>(name: string, schema: Schema.Codec<T, E>): Kind<T> => {
  const decode = Schema.decodeUnknownEffect(schema);
  // A stored document was validated when it was written.
  return {
    name,
    read: (text) => Effect.suspend(() => decode(Json.parse(text))).pipe(Effect.orDie),
  };
};

export const kinds = {
  account: kind("account", Entities.Account),
  tag: kind("tag", Entities.Tag),
  merchant: kind("merchant", Entities.Merchant),
  budget: kind("budget", Entities.Budget),
  reminder: kind("reminder", Entities.Reminder),
  reminderMarker: kind("reminderMarker", Entities.ReminderMarker),
  transaction: kind("transaction", Entities.Transaction),
};

const instrumentKind = kind("instrument", Entities.Instrument);
const userKind = kind("user", Entities.User);
const companyKind = kind("company", Company);

/** What a tool writes: whole objects by entity, and the ids of the ones it deletes. */
const Writes = Schema.Struct({
  account: Schema.optionalKey(Schema.Array(Entities.Account)),
  tag: Schema.optionalKey(Schema.Array(Entities.Tag)),
  merchant: Schema.optionalKey(Schema.Array(Entities.Merchant)),
  reminder: Schema.optionalKey(Schema.Array(Entities.Reminder)),
  reminderMarker: Schema.optionalKey(Schema.Array(Entities.ReminderMarker)),
  transaction: Schema.optionalKey(Schema.Array(Entities.Transaction)),
  budget: Schema.optionalKey(Schema.Array(Entities.Budget)),
  user: Schema.optionalKey(Schema.Array(Entities.User)),
  deletion: Schema.optionalKey(
    Schema.Array(Schema.Struct({ object: Schema.String, id: Schema.String })),
  ),
});
export type Writes = typeof Writes.Type;

const encodeWrites = Schema.encodeEffect(Writes);

/** A financial context item as it is stored: `data` is its JSON without the id and type. */
export interface ContextItem {
  readonly id: string;
  readonly type: "record" | "goal";
  readonly data: string;
  readonly created: number;
  readonly changed: number;
  readonly deleted: boolean;
}

type Read<A> = Effect.Effect<A, Database.DatabaseError>;

/** One user's data as one tool call sees it: what shared access lets them (sync/access.ts). */
export interface Call {
  readonly space: number;
  /** Server time, unix seconds. */
  readonly now: number;
  /**
   * The UTC date of `now`. ZenMoney presumably uses the user's time zone, which is not stored
   * (docs/protocol/unknowns.md).
   */
  readonly today: string;
  /** The caller's own user object. */
  readonly user: Entities.User;
  /** The user's one debt account; the tools show it split by counterparty. */
  readonly debt: Entities.Account | undefined;
  /** The currency code of an instrument. */
  readonly code: (instrument: number) => string;
  /** The instrument of a currency code. */
  readonly instrument: (code: string, field: string) => Effect.Effect<number, ToolError>;
  readonly accounts: Read<ReadonlyMap<string, Entities.Account>>;
  readonly tags: Read<ReadonlyMap<string, Entities.Tag>>;
  readonly merchants: Read<ReadonlyMap<string, Entities.Merchant>>;
  readonly companies: Read<ReadonlyArray<Company>>;
  readonly get: <T>(kind: Kind<T>, id: string) => Read<T | undefined>;
  readonly all: <T>(kind: Kind<T>) => Read<ReadonlyArray<T>>;
  /** The documents whose string property `field` is one of `values`. */
  readonly where: <T>(
    kind: Kind<T>,
    field: string,
    values: ReadonlyArray<string>,
  ) => Read<ReadonlyArray<T>>;
  /** The documents dated within [from, to]; a bound left out is open. */
  readonly dated: <T>(kind: Kind<T>, from?: string, to?: string) => Read<ReadonlyArray<T>>;
  /** Whether an object was deleted for good. */
  readonly tombstoned: (object: string, id: string) => Read<boolean>;
  /**
   * The price of one unit in RUB on a date: the last stored rate on or before it, or the first
   * later one, or, without any history, the instrument's current rate. Undefined when the
   * currency has none.
   */
  readonly rate: (instrument: number, date: string) => Read<number | undefined>;
  /**
   * An amount in another currency at the rates of a date, rounded to four places. Each
   * conversion is one multiplication; sums are taken over the rounded amounts.
   */
  readonly convert: (
    amount: Money.Money,
    from: number,
    to: number,
    date: string,
  ) => Effect.Effect<Money.Money, ToolError | Database.DatabaseError>;
  /**
   * Writes through the sync engine, so a tool's write passes the same checks and has the same
   * side effects as a client's.
   */
  readonly push: (
    writes: Writes,
  ) => Effect.Effect<
    void,
    ValidationError | Sync.ServerError | Sync.Conflict | Database.DatabaseError
  >;
  /**
   * The id of the n-th object a request creates. A retry with the same requestId gets the same
   * ids, so the write is its own idempotency record.
   */
  readonly requestId: (requestId: string, kind: string, n: number) => string;
  readonly contextItems: Read<ReadonlyArray<ContextItem>>;
  readonly saveContextItems: (items: ReadonlyArray<ContextItem>) => Read<void>;
  /** Marks items deleted. They stay, so a retried creation is told so. */
  readonly deleteContextItems: (ids: ReadonlyArray<string>) => Read<void>;
  /** The schedules made through the tools. */
  readonly schedules: Read<ReadonlyArray<string>>;
  readonly manageSchedules: (ids: ReadonlyArray<string>) => Read<void>;
}

/** Opens a user's data for the tools (mcp/). */
export class Ledger extends Context.Service<
  Ledger,
  {
    readonly open: (caller: Access.Caller) => Effect.Effect<Call, Database.DatabaseError>;
  }
>()("aqmoney/server/mcp/Ledger") {}

const make = Effect.gen(function* () {
  const db = yield* Database.Database;
  const documents = yield* Documents.Documents;
  const dictionary = yield* Dictionary.Dictionary;
  const sync = yield* Sync.Sync;

  const allOf = <T>(space: number, kind: Kind<T>) =>
    Effect.flatMap(documents.ofKinds(space, [kind.name]), (rows) =>
      Effect.forEach(rows, (row) => kind.read(row.data)),
    );

  const open = Effect.fn("Ledger.open")(function* (caller: Access.Caller) {
    const { space } = caller;
    // Who sees what changes only with a write, which resets it.
    let hidden: ReadonlySet<string> | undefined;
    const hiddenNow = Effect.suspend(() =>
      hidden !== undefined
        ? Effect.succeed(hidden)
        : Effect.map(sync.hidden(caller), (found) => {
            hidden = found;
            return found;
          }),
    );
    /** The documents as the caller may see them. */
    const readAll = <T>(kind: Kind<T>, texts: Read<ReadonlyArray<string>>) =>
      Effect.flatMap(Effect.zip(texts, hiddenNow), ([rows, hiddenSet]) =>
        Effect.forEach(
          rows.flatMap((text) => {
            const seen = Access.view(hiddenSet, kind.name, text);
            return seen === undefined ? [] : [seen];
          }),
          kind.read,
        ),
      );
    const visibleOf = <T>(kind: Kind<T>) =>
      readAll(
        kind,
        Effect.map(documents.ofKinds(space, [kind.name]), (rows) => rows.map((row) => row.data)),
      );
    const now = Math.floor((yield* Clock.currentTimeMillis) / 1000);
    const instruments = new Map(
      (yield* allOf(Documents.shared, instrumentKind)).map((instrument) => [
        instrument.id,
        instrument,
      ]),
    );
    const codes = new Map(
      [...instruments.values()].map((instrument) => [
        instrument.shortTitle.toUpperCase(),
        instrument.id,
      ]),
    );
    const stored = yield* documents.get(space, "user", String(caller.user));
    // Authentication creates the user before any tool runs.
    if (stored === undefined) {
      return yield* Effect.die(new Error("The user has no user object"));
    }
    const user = yield* userKind.read(stored);
    const code = (instrument: number) =>
      instruments.get(instrument)?.shortTitle ?? String(instrument);

    // The three small dictionaries every tool looks names up in, read once until a write.
    const forget: Array<() => void> = [];
    const byId = <T extends { readonly id: string }>(kind: Kind<T>) => {
      let known: ReadonlyMap<string, T> | undefined;
      forget.push(() => {
        known = undefined;
      });
      return Effect.suspend(() =>
        known !== undefined
          ? Effect.succeed(known)
          : Effect.map(visibleOf(kind), (items) => {
              known = new Map(items.map((item) => [item.id, item]));
              return known;
            }),
      );
    };
    const accounts = byId(kinds.account);
    const tags = byId(kinds.tag);
    const merchants = byId(kinds.merchant);
    const debt = [...(yield* accounts).values()].find((account) => account.type === "debt");

    const rates = new Map<string, number | undefined>();
    const rate = Effect.fnUntraced(function* (instrument: number, date: string) {
      const key = `${instrument}@${date}`;
      if (rates.has(key)) {
        return rates.get(key);
      }
      const known = instruments.get(instrument);
      const current = known !== undefined && known.rate > 0 ? known.rate : undefined;
      const value =
        known === undefined
          ? undefined
          : known.shortTitle === "RUB"
            ? 1
            : ((yield* dictionary.rateOn(instrument, date)) ?? current);
      rates.set(key, value);
      return value;
    });

    const call: Call = {
      space,
      now,
      today: new Date(now * 1000).toISOString().slice(0, 10),
      user,
      debt,
      code,
      instrument: (text, field) => {
        const id = codes.get(text.trim().toUpperCase());
        return id === undefined
          ? Effect.fail(fail(`${field}: unknown currency code ${JSON.stringify(text)}`))
          : Effect.succeed(id);
      },
      accounts,
      tags,
      merchants,
      companies: allOf(Documents.shared, companyKind),
      get: (kind, id) =>
        Effect.map(
          readAll(
            kind,
            Effect.map(documents.get(space, kind.name, id), (text) =>
              text === undefined ? [] : [text],
            ),
          ),
          (found) => found[0],
        ),
      all: visibleOf,
      where: (kind, field, values) =>
        readAll(kind, documents.byField(space, kind.name, field, values)),
      dated: (kind, from, to) => readAll(kind, documents.dated(space, kind.name, from, to)),
      tombstoned: (object, id) => documents.tombstoned(space, object, id),
      rate,
      convert: Effect.fnUntraced(function* (amount, from, to, date) {
        if (from === to || amount === 0n) {
          return amount;
        }
        const [rateFrom, rateTo] = [yield* rate(from, date), yield* rate(to, date)];
        if (rateFrom === undefined) {
          return yield* fail(`no exchange rate for ${code(from)}`);
        }
        if (rateTo === undefined) {
          return yield* fail(`no exchange rate for ${code(to)}`);
        }
        return yield* Option.match(Money.convert(amount, rateFrom, rateTo), {
          onNone: () => Effect.fail(fail(`no exchange rate for ${code(from)}`)),
          onSome: Effect.succeed,
        });
      }),
      push: Effect.fnUntraced(function* (writes) {
        if (Object.values(writes).every((items) => items.length === 0)) {
          return;
        }
        for (const reset of forget) {
          reset();
        }
        hidden = undefined;
        // A tool removes payments the app already holds, so it must be told about each.
        yield* sync.push(space, yield* Effect.orDie(encodeWrites(writes)), {
          user: caller.user,
          tombstoneMarkers: true,
        });
      }),
      requestId: (requestId, kind, n) => {
        const hash = createHash("sha256")
          .update(`${space}\0${requestId.toLowerCase()}\0${kind}\0${n}`)
          .digest();
        // The bits that make it a version 4 UUID.
        hash[6] = ((hash[6] ?? 0) & 0x0f) | 0x40;
        hash[8] = ((hash[8] ?? 0) & 0x3f) | 0x80;
        const hex = hash.toString("hex");
        return [
          hex.slice(0, 8),
          hex.slice(8, 12),
          hex.slice(12, 16),
          hex.slice(16, 20),
          hex.slice(20, 32),
        ].join("-");
      },
      contextItems: db
        .select()
        .from(mcpContextItems)
        .where(eq(mcpContextItems.space, space))
        .orderBy(mcpContextItems.created, mcpContextItems.id)
        .pipe(Database.failed("read financial context items")),
      saveContextItems: (items) =>
        Effect.forEach(
          items,
          (item) =>
            db
              .insert(mcpContextItems)
              .values({ space, ...item })
              .onConflictDoUpdate({
                target: [mcpContextItems.space, mcpContextItems.id],
                set: { data: item.data, changed: item.changed },
              }),
          { discard: true },
        ).pipe(Database.failed("write financial context items")),
      deleteContextItems: (ids) =>
        ids.length === 0
          ? Effect.void
          : db
              .update(mcpContextItems)
              .set({ deleted: true, changed: now })
              .where(
                and(
                  eq(mcpContextItems.space, space),
                  sql`${mcpContextItems.id} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`,
                ),
              )
              .pipe(Effect.asVoid, Database.failed("delete financial context items")),
      schedules: db
        .select({ id: mcpSchedules.id })
        .from(mcpSchedules)
        .where(eq(mcpSchedules.space, space))
        .orderBy(mcpSchedules.id)
        .pipe(
          Effect.map((rows) => rows.map((row) => row.id)),
          Database.failed("read the schedules of the tools"),
        ),
      manageSchedules: (ids) =>
        Effect.forEach(
          ids,
          (id) => db.insert(mcpSchedules).values({ space, id }).onConflictDoNothing(),
          { discard: true },
        ).pipe(Database.failed("record the schedules of the tools")),
    };
    return call;
  });

  return Ledger.of({ open });
});

export const layer = Layer.effect(Ledger, make);
