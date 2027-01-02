// What this device keeps between visits: the sign-in and the replica as the server last confirmed it. Nothing here
// leaves the device, and signing out deletes it. Where it goes is each app's own `DataStorage` (IndexedDB in the
// browser, SQLite on the phone, a Map in tests), and the app's lock seals every record on the way there
// (shared/lock/device-lock.ts) but 'owner' and its own.
//
// Records: 'owner' (an id that changes with every sign-in), 'sign-in' (the token, that id, and for an AqMoney server
// its address and refresh token; without them the token is ZenMoney's), 'mirror' (only while "Also write to ZenMoney"
// is on: the ZenMoney token and what is needed to map rows to it, see mirror.ts), 'sync' (only for a ZenMoney sign-in
// that syncs settings: the AqMoney server and its tokens), 'cursor' (the server timestamp the rows are
// current to), one 'outbox:<when>' per save not yet pushed (made while the server could not be reached), as the payload
// it will be pushed as, one 'collection:<name>' per synced collection, each holding the collection's rows whole (a
// large collection in parts, see `partsOf`), and one 'note:<key>' per value of shared/lock/private-storage.ts.
//
// Why not a TanStack DB persistence adapter: its IndexedDB collections persist a collection's own local mutations (an
// unanswered save would be stored as if confirmed), and its synced persistence keeps a stream position per collection
// on WASM SQLite. The replica moves one cursor across eleven collections, and the cursor and the rows must never
// drift apart, so the changed collections and the cursor are written in one transaction: a torn write
// leaves the previous state whole, and a cache that cannot be read whole is dropped for a full sync.
import { z } from "zod/mini";

import { PRIVATE_KEYS } from "#/shared/lock/private-storage.ts";
import type { Notes } from "#/shared/lock/private-storage.ts";

import type { Snapshot } from "./replica.ts";
import { deletionSchema, ENTITY_NAMES, rowParsers } from "./schema.ts";
import type { DiffPayload, Entities, EntityName } from "./schema.ts";

/** Collections seen through one generic name, so `out[name]` keeps the row type of `K`. */
type Collections<K extends EntityName> = { [P in K]?: ReadonlyArray<Entities[P]> };

export interface Guard {
  readonly key: string;
  readonly accept: (value: unknown) => boolean;
}

const isGuard = (value: Guard | ReadonlyArray<Guard>): value is Guard => "key" in value;

export const guardsOf = (guard?: Guard | ReadonlyArray<Guard>): ReadonlyArray<Guard> =>
  guard === undefined ? [] : isGuard(guard) ? [guard] : guard;

export interface DataStorage {
  /** The record under `key`, or undefined when there is none or it does not fit `schema`. */
  read<T>(key: string, schema: z.ZodMiniType<T>): Promise<T | undefined>;
  readAll(): Promise<ReadonlyMap<string, unknown>>;
  /**
   * Writes `records` in one atomic transaction: all of them or none. With `replace`, every other record is deleted
   * in the same transaction; with `remove`, those keys are. With `guard`, the transaction first reads every guard's
   * key and writes nothing (resolving false) unless every guard accepts its value.
   */
  commit(
    records: ReadonlyMap<string, unknown>,
    options?: {
      replace?: boolean;
      remove?: ReadonlyArray<string>;
      guard?: Guard | ReadonlyArray<Guard>;
    },
  ): Promise<boolean>;
  /** Deletes every record and the database itself. */
  destroy(): Promise<void>;
}

/** Signed out (in another tab) or signed in again since this one opened the data. Nothing was written. */
export class SignedOutError extends Error {
  constructor() {
    super("The sign-in changed since this data was opened");
    this.name = "SignedOutError";
  }
}

/** The sign-in's id, which a write checks in its own transaction. It stays readable while the app is locked. */
export const OWNER = "owner";
export const SIGN_IN = "sign-in";
const MIRROR = "mirror";
const LINK = "sync";
/** What signs the requests. */
export const SIGN_INS: ReadonlyArray<string> = [SIGN_IN, MIRROR, LINK];
const CURSOR = "cursor";
/** Prefix of the outbox's records; on its own, the one record earlier versions kept the whole outbox in. */
export const OUTBOX = "outbox";
const collectionKey = (name: EntityName) => `collection:${name}`;
/** Kept across lock upgrade so an expired-token reconnect still knows whose outbox is waiting. */
export const COLLECTION_USER = collectionKey("user");
export const noteKey = (key: string) => `note:${key}`;

/**
 * Collections with thousands of rows. They are kept in up to 256 parts by the end of the row's id, so that a save
 * seals and writes one part and not every row of ten years.
 */
const LARGE: ReadonlySet<EntityName> = new Set(["transaction", "reminderMarker"]);

/** The records a collection is kept in. */
function partsOf<K extends EntityName>(
  name: K,
  rows: ReadonlyArray<Entities[K]>,
): ReadonlyMap<string, ReadonlyArray<Entities[K]>> {
  const whole = collectionKey(name);
  if (!LARGE.has(name)) {
    return new Map([[whole, rows]]);
  }
  const parts = new Map<string, Array<Entities[K]>>();
  for (const row of rows) {
    const end = "id" in row ? Number.parseInt(String(row.id).slice(-2), 16) : 0;
    const key = `${whole}:${end || 0}`;
    const part = parts.get(key);
    if (part) {
      part.push(row);
    } else {
      parts.set(key, [row]);
    }
  }
  return parts;
}

const UNREAD: ReadonlyArray<unknown> = [undefined];
const sameRows = (a: ReadonlyArray<unknown> | undefined, b: ReadonlyArray<unknown>) =>
  a?.length === b.length && b.every((row, at) => row === a[at]);

const aqmoneySchema = z.object({
  server: z.string(),
  refreshToken: z.string(),
  /** When the access token (`token`) runs out, in epoch milliseconds. */
  expiresAt: z.number(),
});
/** Signed in to an AqMoney server rather than ZenMoney: `token` is its access token. */
export type AqMoneySignIn = z.infer<typeof aqmoneySchema>;
const signInSchema = z.object({
  id: z.string(),
  token: z.string().check(z.minLength(1)),
  aqmoney: z.optional(aqmoneySchema),
});

const mirrorSchema = z.object({
  /** The ZenMoney token the mirrored pushes are sent with. */
  token: z.string().check(z.minLength(1)),
  /** The ZenMoney user the rows are written for. */
  user: z.int(),
  /** ZenMoney's currencies, to map the server's instrument ids to ZenMoney's by code. */
  instruments: z.array(z.object({ id: z.int(), code: z.string() })),
  /** A mirrored push did not reach ZenMoney since the last "Sync with ZenMoney". */
  behind: z.boolean(),
});
/** "Also write to ZenMoney" is on: where the app's pushes to an AqMoney server are also sent. */
export type MirrorRecord = z.infer<typeof mirrorSchema>;

const linkSchema = z.object({
  server: z.string(),
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresAt: z.number(),
});
/** A ZenMoney session's AqMoney server, where its settings sync. */
export type ServerLink = z.infer<typeof linkSchema>;

/** What signs the requests: a ZenMoney token, or an AqMoney server's tokens. */
export interface SignIn {
  token: string;
  aqmoney?: AqMoneySignIn;
}

/** What a new sign-in of the same account takes over from the one before it. */
export interface CarriedOver {
  readonly outbox?: ReadonlyArray<DiffPayload>;
  readonly notes?: Notes;
}

/** The stored sign-in as one tab sees it, for rotating tokens. */
export interface SignInStore {
  read(): Promise<SignIn | undefined>;
  write(signIn: SignIn): Promise<void>;
}

const signInRecord = (id: string, { token, aqmoney }: SignIn) =>
  aqmoney ? { id, token, aqmoney } : { id, token };
const cursorSchema = z.int().check(z.nonnegative());

/** Rows validated between two yields: a few milliseconds of work even on a slow phone. */
const PARSE_BATCH = 2000;

/** Lets the page handle input and paint before the next piece of work. */
const yieldToPage = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

/** The signed-in account's data on this device. */
export class LocalData {
  // Writes run one at a time, in the order the replica made them.
  private queue: Promise<unknown> = Promise.resolve();
  /** The record of each waiting save this tab wrote or read, so it never touches one only another tab knows. */
  private outbox: ReadonlyMap<DiffPayload, string> = new Map();
  private outboxCount = 0;
  /** The rows of each collection's records as this tab last read or wrote them: only what differs is written again. */
  private readonly written = new Map<string, ReadonlyArray<unknown>>();

  private constructor(
    private readonly storage: DataStorage,
    private readonly id: string,
  ) {}

  /** Stores the sign-in with what it takes over, replacing whatever this device kept before. */
  static async create(
    storage: DataStorage,
    signIn: SignIn,
    {
      link,
      notes = new Map(),
      outbox = [],
      expectedOwner,
    }: CarriedOver & {
      link?: ServerLink | null;
      /** When set (`null` means none), the commit runs only if `OWNER` still matches it. */
      expectedOwner?: string | null;
    } = {},
  ): Promise<LocalData> {
    const id = crypto.randomUUID();
    const data = new LocalData(storage, id);
    data.outbox = new Map(outbox.map((payload) => [payload, data.outboxKey()]));
    const records = new Map<string, unknown>([
      [OWNER, id],
      [SIGN_IN, signInRecord(id, signIn)],
    ]);
    if (link) {
      records.set(LINK, link);
    }
    for (const [payload, key] of data.outbox) {
      records.set(key, payload);
    }
    for (const [key, value] of notes) {
      records.set(noteKey(key), value);
    }
    const guard: Guard | undefined =
      expectedOwner === undefined
        ? undefined
        : {
            key: OWNER,
            accept: (value: unknown) => value === (expectedOwner ?? undefined),
          };
    if (!(await storage.commit(records, { replace: true, guard }))) {
      throw new SignedOutError();
    }
    return data;
  }

  /** The stored sign-in, or undefined when this device has none. */
  static async open(storage: DataStorage): Promise<
    | ({
        data: LocalData;
        mirror: MirrorRecord | null;
        link: ServerLink | null;
        notes: Notes;
      } & SignIn)
    | undefined
  > {
    const signIn = await storage.read(SIGN_IN, signInSchema);
    if (!signIn) {
      return undefined;
    }
    const { id, token, aqmoney } = signIn;
    const data = new LocalData(storage, id);
    return {
      data,
      link: await data.readLink(),
      mirror: (await storage.read(MIRROR, mirrorSchema)) ?? null,
      notes: await data.readNotes(),
      token,
      aqmoney,
    };
  }

  /** This sign-in as stored now; undefined once it was signed out or replaced. */
  async readSignIn(): Promise<SignIn | undefined> {
    const signIn = await this.storage.read(SIGN_IN, signInSchema);
    if (signIn?.id !== this.id) {
      return undefined;
    }
    const { token, aqmoney } = signIn;
    return aqmoney ? { token, aqmoney } : { token };
  }

  /** Replaces this sign-in's tokens (a refresh), unless it was signed out or replaced meanwhile. */
  writeSignIn(signIn: SignIn): Promise<void> {
    return this.serial(async () => {
      if (
        !(await this.storage.commit(new Map([[SIGN_IN, signInRecord(this.id, signIn)]]), {
          guard: this.guard(),
        }))
      ) {
        throw new SignedOutError();
      }
    });
  }

  /** Keeps the mirror's token and mapping, or (null) overwrites them with nothing, unless this sign-in was replaced meanwhile. */
  writeMirror(mirror: MirrorRecord | null): Promise<void> {
    return this.serial(async () => {
      if (!(await this.storage.commit(new Map([[MIRROR, mirror]]), { guard: this.guard() }))) {
        throw new SignedOutError();
      }
    });
  }

  async readLink(): Promise<ServerLink | null> {
    return (await this.storage.read(LINK, linkSchema)) ?? null;
  }

  /** Keeps the server link, or (null) drops it, unless this sign-in was replaced meanwhile. */
  writeLink(link: ServerLink | null): Promise<void> {
    return this.serial(async () => {
      if (!(await this.storage.commit(new Map([[LINK, link]]), { guard: this.guard() }))) {
        throw new SignedOutError();
      }
    });
  }

  /** The notes as kept, this tab's own last ones included. */
  readNotes(): Promise<Notes> {
    return this.serial(async () => {
      const notes = new Map<string, string>();
      for (const key of PRIVATE_KEYS) {
        const value = await this.storage.read(noteKey(key), z.string());
        if (value !== undefined) {
          notes.set(key, value);
        }
      }
      return notes;
    });
  }

  /** Keeps a note, or (null) drops it, unless this sign-in was replaced meanwhile. */
  writeNote(key: string, value: string | null): Promise<void> {
    return this.serial(async () => {
      const name = noteKey(key);
      const records = new Map<string, unknown>(value === null ? [] : [[name, value]]);
      const remove = value === null ? [name] : [];
      if (!(await this.storage.commit(records, { remove, guard: this.guard() }))) {
        throw new SignedOutError();
      }
    });
  }

  /** Resolves once everything asked to be written so far is. */
  async settled(): Promise<void> {
    await this.queue;
  }

  private guard() {
    const id = this.id;
    return { key: OWNER, accept: (value: unknown) => value === id };
  }

  private serial<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job);
    this.queue = run.catch(() => {});
    return run;
  }

  /**
   * The cached replica, or undefined when there is none or any part of it no longer matches the schemas (written by
   * an older version): a partial cache would leave the cursor ahead of missing rows, so it is all or nothing and a
   * full sync rebuilds it. Waiting outbox saves are still returned (at cursor 0) even when the cache itself is missing
   * or dropped, so an upgrade or a schema change never loses unsent edits.
   *
   * Every row is validated again: it costs about 20 ms per 30 000 transactions, and it is what catches rows written
   * under older schemas, with no version to keep in step by hand. The work yields to the page between collections and
   * between batches of rows, so a large cache never blocks input for long.
   */
  async loadCache(): Promise<Snapshot | undefined> {
    const records = await this.storage.readAll();
    if (signInSchema.safeParse(records.get(SIGN_IN)).data?.id !== this.id) {
      return undefined;
    }
    const outbox = readOutbox(records);
    this.outbox = new Map(outbox.filter(([, key]) => key !== OUTBOX));
    try {
      const cursor = cursorSchema.parse(records.get(CURSOR));
      const collections: Collections<EntityName> = {};
      // until it is read, a record is what the next write replaces or removes
      for (const key of records.keys()) {
        if (key.startsWith("collection:")) {
          this.written.set(key, UNREAD);
        }
      }
      for (const name of ENTITY_NAMES) {
        const whole = collectionKey(name);
        const parts = [...records].filter(
          ([key]) => key === whole || (LARGE.has(name) && key.startsWith(`${whole}:`)),
        );
        if (parts.length > 0) {
          await readCollection(collections, name, parts, this.written);
        }
      }
      return { cursor, collections, outbox: outbox.map(([payload]) => payload) };
    } catch {
      return outbox.length > 0
        ? { cursor: 0, collections: {}, outbox: outbox.map(([payload]) => payload) }
        : undefined;
    }
  }

  /** The signed-in user id and waiting saves, read independently of whether the rest of the cache is intact. */
  async loadCarryOver(): Promise<{
    readonly userId: number | undefined;
    readonly outbox: ReadonlyArray<DiffPayload>;
  }> {
    const records = await this.storage.readAll();
    if (signInSchema.safeParse(records.get(SIGN_IN)).data?.id !== this.id) {
      return { userId: undefined, outbox: [] };
    }
    const rawUsers = records.get(COLLECTION_USER);
    const userId =
      Array.isArray(rawUsers) && rawUsers.length > 0
        ? z.object({ id: z.int() }).safeParse(rawUsers[0]).data?.id
        : undefined;
    const outbox = readOutbox(records).map(([payload]) => payload);
    return { userId, outbox };
  }

  /**
   * Writes the changed collections, the cursor and what changed in this tab's outbox in one transaction, unless the
   * sign-in changed meanwhile. The saves waiting in another tab stay.
   */
  writeCache(changes: Snapshot): Promise<void> {
    return this.serial(async () => {
      const records = new Map<string, unknown>([[CURSOR, changes.cursor]]);
      const remove: Array<string> = [];
      let outbox = this.outbox;
      if (changes.outbox) {
        const waiting = changes.outbox;
        outbox = new Map(
          waiting.map((payload) => [payload, this.outbox.get(payload) ?? this.outboxKey()]),
        );
        for (const [payload, key] of outbox) {
          if (!this.outbox.has(payload)) {
            records.set(key, payload);
          }
        }
        for (const [payload, key] of this.outbox) {
          if (!outbox.has(payload)) {
            remove.push(key);
          }
        }
        // what it held was read into this outbox, and is under its own keys now
        remove.push(OUTBOX);
      }
      const parts = new Map<string, ReadonlyArray<unknown>>();
      for (const name of ENTITY_NAMES) {
        const rows = changes.collections[name];
        if (!rows) {
          continue;
        }
        const now = partsOf(name, rows);
        for (const [key, part] of now) {
          if (!sameRows(this.written.get(key), part)) {
            records.set(key, part);
            parts.set(key, part);
          }
        }
        for (const key of this.written.keys()) {
          if (key.startsWith(`${collectionKey(name)}:`) && !now.has(key)) {
            remove.push(key);
          }
        }
      }
      if (!(await this.storage.commit(records, { remove, guard: this.guard() }))) {
        throw new SignedOutError();
      }
      this.outbox = outbox;
      for (const key of remove) {
        this.written.delete(key);
      }
      for (const [key, part] of parts) {
        this.written.set(key, part);
      }
    });
  }

  /** Sorts by when the save was first written, across tabs. */
  private outboxKey(): string {
    const count = String(this.outboxCount++).padStart(6, "0");
    return `${OUTBOX}:${Date.now()}:${count}:${crypto.randomUUID()}`;
  }
}

/**
 * The waiting saves with their records' keys, oldest first. One that no longer matches the schemas (an older version
 * wrote it) is left out, not the cache.
 */
function readOutbox(records: ReadonlyMap<string, unknown>): Array<[DiffPayload, string]> {
  const earlier = records.get(OUTBOX);
  const saved: Array<[unknown, string]> = Array.isArray(earlier)
    ? earlier.map((raw: unknown) => [raw, OUTBOX])
    : [];
  const keys = [...records.keys()].filter((key) => key.startsWith(`${OUTBOX}:`)).sort();
  for (const key of keys) {
    saved.push([records.get(key), key]);
  }
  return saved.flatMap(([raw, key]): Array<[DiffPayload, string]> => {
    try {
      return [[readPayload(recordSchema.parse(raw)), key]];
    } catch {
      return [];
    }
  });
}

/** A stored record whose rows are not checked yet. */
const recordSchema = z.record(z.string(), z.unknown());
type StoredRecord = z.infer<typeof recordSchema>;

function readPayload(raw: StoredRecord): DiffPayload {
  const payload: DiffPayload = {};
  for (const name of ENTITY_NAMES) {
    readPayloadRows(payload, name, raw);
  }
  if (raw.deletion !== undefined) {
    payload.deletion = z.array(deletionSchema).parse(raw.deletion);
  }
  return payload;
}

function readPayloadRows<K extends EntityName>(
  out: { [P in K]?: Array<Entities[P]> },
  name: K,
  raw: StoredRecord,
): void {
  const rows = raw[name];
  if (rows !== undefined) {
    out[name] = z.array(z.unknown()).parse(rows).map(rowParsers[name]);
  }
}

/** Reads a collection out of its records, and notes in `written` the rows each of them holds. */
async function readCollection<K extends EntityName>(
  out: Collections<K>,
  name: K,
  records: ReadonlyArray<readonly [key: string, record: unknown]>,
  written: Map<string, ReadonlyArray<unknown>>,
): Promise<void> {
  const rows: Array<Entities[K]> = [];
  let parsed = 0;
  for (const [key, record] of records) {
    const part: Array<Entities[K]> = [];
    for (const row of z.array(z.unknown()).parse(record)) {
      if (parsed > 0 && parsed % PARSE_BATCH === 0) {
        await yieldToPage();
      }
      parsed += 1;
      part.push(rowParsers[name](row));
    }
    written.set(key, part);
    rows.push(...part);
  }
  out[name] = rows;
}

// ---- storage ----

/** In-memory storage with the same cloning and atomicity as IndexedDB. Used by tests. */
export function memoryStorage(): DataStorage & { readonly records: Map<string, unknown> } {
  const records = new Map<string, unknown>();
  return {
    records,
    read: async (key, schema) => schema.safeParse(structuredClone(records.get(key))).data,
    readAll: async () => new Map([...records].map(([k, v]) => [k, structuredClone(v)])),
    async commit(next, options = {}) {
      for (const guard of guardsOf(options.guard)) {
        if (!guard.accept(structuredClone(records.get(guard.key)))) {
          return false;
        }
      }
      const cloned = [...next].map(([k, v]): [string, unknown] => [k, structuredClone(v)]);
      if (options.replace) {
        records.clear();
      }
      for (const key of options.remove ?? []) {
        records.delete(key);
      }
      for (const [k, v] of cloned) {
        records.set(k, v);
      }
      return true;
    },
    destroy: async () => records.clear(),
  };
}
