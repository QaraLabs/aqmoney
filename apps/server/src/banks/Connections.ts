import { randomUUID } from "node:crypto";

import { and, eq, isNull, lt, or } from "drizzle-orm";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import * as ServerConfig from "../config.ts";
import * as Json from "../json/Json.ts";
import * as Database from "../persistence/Database.ts";
import { bankConnections } from "../persistence/schema/banks.ts";
import { decodeKey, open, seal } from "./seal.ts";

/** AQMONEY_BANKS_KEY is set and is not 32 bytes in base64 or hex. */
export class InvalidBanksKey extends Schema.TaggedError<InvalidBanksKey>()("InvalidBanksKey", {}) {
  override get message(): string {
    return "AQMONEY_BANKS_KEY must be 32 bytes in base64 or hex (openssl rand -base64 32)";
  }
}

/** The server has no key: a bank's credentials are never stored in the clear. */
export class BanksNotConfigured extends Schema.TaggedError<BanksNotConfigured>()(
  "BanksNotConfigured",
  {},
) {
  override get message(): string {
    return "Bank sync needs AQMONEY_BANKS_KEY to store credentials";
  }
}

export class ConnectionNotFound extends Schema.TaggedError<ConnectionNotFound>()(
  "ConnectionNotFound",
  {},
) {
  override get message(): string {
    return "The user has no such bank connection";
  }
}

/** What a connection stores was sealed with another key, or changed since. */
export class ConnectionUnreadable extends Schema.TaggedError<ConnectionUnreadable>()(
  "ConnectionUnreadable",
  { connection: Schema.String },
) {
  override get message(): string {
    return `Connection ${this.connection} cannot be decrypted: is AQMONEY_BANKS_KEY the key it was made with?`;
  }
}

/** A connection as anyone may see it: never a setting's value, never the plugin's data. */
export interface Connection {
  readonly id: string;
  readonly plugin: string;
  /** The settings the connection has; null when the server has no key to open them with. */
  readonly preferenceKeys: ReadonlyArray<string> | null;
  /** The start of the last successful sync, unix seconds. */
  readonly lastSync: number | null;
  /** Synced daily by the server. */
  readonly auto: boolean;
  readonly created: number;
}

/** A connection with what it stores, opened. */
export interface Opened extends Connection {
  readonly preferences: Json.Members;
  /** The plugin's own data, as JSON text. */
  readonly data: string;
}

type Failure = ConnectionUnreadable | Database.DatabaseError;

/**
 * The users' bank connections (persistence/schema/banks.ts). The settings, which hold the bank
 * login and password, and the plugin's data, which holds its sessions, are sealed with
 * AQMONEY_BANKS_KEY before they reach the database.
 */
export class Connections extends Context.Service<
  Connections,
  {
    /** Whether the server has the key connections are sealed with. */
    readonly configured: boolean;
    readonly create: (
      space: number,
      plugin: string,
      preferences: Json.Members,
    ) => Effect.Effect<Connection, BanksNotConfigured | Database.DatabaseError>;
    readonly list: (space: number) => Effect.Effect<ReadonlyArray<Connection>, Failure>;
    readonly open: (
      space: number,
      id: string,
    ) => Effect.Effect<Opened, BanksNotConfigured | ConnectionNotFound | Failure>;
    /** Removes the connection with its credentials. What it imported stays. */
    readonly remove: (
      space: number,
      id: string,
    ) => Effect.Effect<void, ConnectionNotFound | Database.DatabaseError>;
    readonly setAuto: (
      space: number,
      id: string,
      auto: boolean,
    ) => Effect.Effect<void, ConnectionNotFound | Database.DatabaseError>;
    /** The connections synced by themselves whose last sync started before `before`. */
    readonly due: (
      before: number,
    ) => Effect.Effect<
      ReadonlyArray<{ readonly space: number; readonly id: string }>,
      Database.DatabaseError
    >;
    /** Replaces the plugin's data, given as JSON text. */
    readonly saveData: (
      id: string,
      data: string,
    ) => Effect.Effect<void, BanksNotConfigured | Database.DatabaseError>;
    /** Records a successful sync that started at `at`, unix seconds. */
    readonly synced: (id: string, at: number) => Effect.Effect<void, Database.DatabaseError>;
  }
>()("aqmoney/server/banks/Connections") {}

const { failed } = Database;

const view = ({ auto, created, id, lastSync, plugin, preferenceKeys }: Opened): Connection => ({
  auto,
  id,
  plugin,
  preferenceKeys,
  lastSync,
  created,
});

const make = Effect.gen(function* () {
  const db = yield* Database.Database;
  const { banksKey } = yield* ServerConfig.ServerConfig;
  const key = Option.isNone(banksKey) ? undefined : decodeKey(Redacted.value(banksKey.value));
  if (Option.isSome(banksKey) && key === undefined) {
    return yield* new InvalidBanksKey();
  }

  const requireKey =
    key === undefined ? Effect.fail(new BanksNotConfigured()) : Effect.succeed(key);

  type Row = typeof bankConnections.$inferSelect;

  /** The row with what it stores opened; without a key, as far as it can be read. */
  const read = (row: Row): Effect.Effect<Opened, ConnectionUnreadable> => {
    const connection = {
      id: row.id,
      plugin: row.plugin,
      lastSync: row.lastSync,
      auto: row.auto,
      created: row.created,
    };
    if (key === undefined) {
      return Effect.succeed({ ...connection, preferenceKeys: null, preferences: {}, data: "{}" });
    }
    const settings = open(key, row.preferences, `preferences:${row.id}`);
    const data = open(key, row.data, `data:${row.id}`);
    const preferences = settings === undefined ? undefined : Json.parse(settings);
    if (data === undefined || !Json.isMembers(preferences)) {
      return Effect.fail(new ConnectionUnreadable({ connection: row.id }));
    }
    const preferenceKeys = Object.keys(preferences).sort();
    return Effect.succeed({ ...connection, preferenceKeys, preferences, data });
  };

  return Connections.of({
    configured: key !== undefined,
    create: Effect.fn("Connections.create")(function* (space, plugin, preferences) {
      const sealing = yield* requireKey;
      const id = randomUUID();
      const created = Math.floor((yield* Clock.currentTimeMillis) / 1000);
      yield* db
        .insert(bankConnections)
        .values({
          id,
          space,
          plugin,
          preferences: seal(sealing, Json.stringify(preferences), `preferences:${id}`),
          data: seal(sealing, "{}", `data:${id}`),
          created,
        })
        .pipe(failed("write a bank connection"));
      return {
        id,
        plugin,
        preferenceKeys: Object.keys(preferences).sort(),
        lastSync: null,
        auto: false,
        created,
      };
    }),
    list: Effect.fn("Connections.list")(function* (space) {
      const rows = yield* db
        .select()
        .from(bankConnections)
        .where(eq(bankConnections.space, space))
        .orderBy(bankConnections.created, bankConnections.id)
        .pipe(failed("read bank connections"));
      return yield* Effect.forEach(rows, (row) => Effect.map(read(row), view));
    }),
    open: Effect.fn("Connections.open")(function* (space, id) {
      yield* requireKey;
      const rows = yield* db
        .select()
        .from(bankConnections)
        .where(and(eq(bankConnections.id, id), eq(bankConnections.space, space)))
        .pipe(failed("read a bank connection"));
      const row = rows[0];
      return row === undefined ? yield* new ConnectionNotFound() : yield* read(row);
    }),
    remove: Effect.fn("Connections.remove")(function* (space, id) {
      const removed = yield* db
        .delete(bankConnections)
        .where(and(eq(bankConnections.id, id), eq(bankConnections.space, space)))
        .returning({ id: bankConnections.id })
        .pipe(failed("remove a bank connection"));
      if (removed.length === 0) {
        return yield* new ConnectionNotFound();
      }
    }),
    setAuto: Effect.fn("Connections.setAuto")(function* (space, id, auto) {
      const set = yield* db
        .update(bankConnections)
        .set({ auto })
        .where(and(eq(bankConnections.id, id), eq(bankConnections.space, space)))
        .returning({ id: bankConnections.id })
        .pipe(failed("write a bank connection"));
      if (set.length === 0) {
        return yield* new ConnectionNotFound();
      }
    }),
    due: (before) =>
      db
        .select({ space: bankConnections.space, id: bankConnections.id })
        .from(bankConnections)
        .where(
          and(
            eq(bankConnections.auto, true),
            or(isNull(bankConnections.lastSync), lt(bankConnections.lastSync, before)),
          ),
        )
        .pipe(failed("read bank connections")),
    saveData: Effect.fn("Connections.saveData")(function* (id, data) {
      const sealing = yield* requireKey;
      yield* db
        .update(bankConnections)
        .set({ data: seal(sealing, data, `data:${id}`) })
        .where(eq(bankConnections.id, id))
        .pipe(failed("write a bank connection's data"));
    }),
    synced: (id, at) =>
      db
        .update(bankConnections)
        .set({ lastSync: at })
        .where(eq(bankConnections.id, id))
        .pipe(Effect.asVoid, failed("record a bank sync")),
  });
});

export const layer = Layer.effect(Connections, make);
