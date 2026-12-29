// What this browser keeps between visits: the sign-in and the replica as the server last confirmed it, in one
// IndexedDB database (`qaramoney-data`), unencrypted. Nothing here leaves the browser; anyone who can open this
// browser profile can read it, as with any site's storage. Signing out deletes the database.
//
// Records: 'sign-in' (the token, an id that changes with every sign-in, and for an AqMoney server its address and
// refresh token; without them the token is ZenMoney's), 'mirror' (only while "Also write to ZenMoney" is on: the
// ZenMoney token and what is needed to map rows to it, see mirror.ts), 'sync' (only for a ZenMoney sign-in that syncs
// settings: the AqMoney server and its tokens), 'cursor' (the server timestamp the rows are
// current to), one 'outbox:<when>' per save not yet pushed (made while the server could not be reached), as the payload
// it will be pushed as, and one 'collection:<name>' per synced collection, each holding the collection's rows whole.
//
// Why not a TanStack DB persistence adapter: its IndexedDB collections persist a collection's own local mutations (an
// unanswered save would be stored as if confirmed), and its synced persistence keeps a stream position per collection
// on WASM SQLite. The replica moves one cursor across eleven collections, and the cursor and the rows must never
// drift apart, so the changed collections and the cursor are written in one IndexedDB transaction: a torn write
// leaves the previous state whole, and a cache that cannot be read whole is dropped for a full sync.
//
// Storage sits behind `DataStorage`: IndexedDB in the browser, a Map in tests.
import { z } from "zod/mini";

import type { Snapshot } from "./replica";
import { deletionSchema, ENTITY_NAMES, rowParsers } from "./schema";
import type { DiffPayload, Entities, EntityName } from "./schema";

/** Collections seen through one generic name, so `out[name]` keeps the row type of `K`. */
type Collections<K extends EntityName> = { [P in K]?: ReadonlyArray<Entities[P]> };

export interface DataStorage {
  /** The record under `key`, or undefined when there is none or it does not fit `schema`. */
  read<T>(key: string, schema: z.ZodMiniType<T>): Promise<T | undefined>;
  readAll(): Promise<ReadonlyMap<string, unknown>>;
  /**
   * Writes `records` in one atomic transaction: all of them or none. With `replace`, every other record is deleted
   * in the same transaction; with `remove`, those keys are. With `guard`, the transaction first reads `guard.key` and
   * writes nothing (resolving false) unless `guard.accept` returns true for it.
   */
  commit(
    records: ReadonlyMap<string, unknown>,
    options?: {
      replace?: boolean;
      remove?: ReadonlyArray<string>;
      guard?: { key: string; accept: (value: unknown) => boolean };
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

const SIGN_IN = "sign-in";
const MIRROR = "mirror";
const LINK = "sync";
const CURSOR = "cursor";
/** Prefix of the outbox's records; on its own, the one record earlier versions kept the whole outbox in. */
const OUTBOX = "outbox";
const collectionKey = (name: EntityName) => `collection:${name}`;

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

  private constructor(
    private readonly storage: DataStorage,
    private readonly id: string,
  ) {}

  /** Stores the sign-in, replacing whatever this device kept before. */
  static async create(
    storage: DataStorage,
    token: string,
    aqmoney?: AqMoneySignIn,
  ): Promise<LocalData> {
    const id = crypto.randomUUID();
    await storage.commit(new Map([[SIGN_IN, signInRecord(id, { token, aqmoney })]]), {
      replace: true,
    });
    return new LocalData(storage, id);
  }

  /** The stored sign-in, or undefined when this device has none. */
  static async open(
    storage: DataStorage,
  ): Promise<
    ({ data: LocalData; mirror: MirrorRecord | null; link: ServerLink | null } & SignIn) | undefined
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

  private guard() {
    const id = this.id;
    return {
      key: SIGN_IN,
      accept: (value: unknown) => signInSchema.safeParse(value).data?.id === id,
    };
  }

  private serial<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job);
    this.queue = run.catch(() => {});
    return run;
  }

  /**
   * The cached replica, or undefined when there is none or any part of it no longer matches the schemas (written by
   * an older version): a partial cache would leave the cursor ahead of missing rows, so it is all or nothing and a
   * full sync rebuilds it.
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
    try {
      const cursor = cursorSchema.parse(records.get(CURSOR));
      const collections: Collections<EntityName> = {};
      for (const name of ENTITY_NAMES) {
        const record = records.get(collectionKey(name));
        if (record !== undefined) {
          await readCollection(collections, name, record);
        }
      }
      const outbox = readOutbox(records);
      this.outbox = new Map(outbox.filter(([, key]) => key !== OUTBOX));
      return { cursor, collections, outbox: outbox.map(([payload]) => payload) };
    } catch {
      return undefined;
    }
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
      for (const name of ENTITY_NAMES) {
        const rows = changes.collections[name];
        if (rows) {
          records.set(collectionKey(name), rows);
        }
      }
      if (!(await this.storage.commit(records, { remove, guard: this.guard() }))) {
        throw new SignedOutError();
      }
      this.outbox = outbox;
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

async function readCollection<K extends EntityName>(
  out: Collections<K>,
  name: K,
  record: unknown,
): Promise<void> {
  const raw = z.array(z.unknown()).parse(record);
  const rows: Array<Entities[K]> = [];
  for (let start = 0; start < raw.length; start += PARSE_BATCH) {
    if (start > 0) {
      await yieldToPage();
    }
    for (const row of raw.slice(start, start + PARSE_BATCH)) {
      rows.push(rowParsers[name](row));
    }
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
      if (options.guard && !options.guard.accept(structuredClone(records.get(options.guard.key)))) {
        return false;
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

// The name predates the rename to AqMoney. Renaming it would sign everyone out and drop the cache.
export const DATABASE = "qaramoney-data";
const STORE = "records";

/** Resolves once `name` is deleted, or once the delete waits on another tab, which closes on `versionchange`. */
const deleteDatabase = (name: string) =>
  new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });

/**
 * Earlier versions kept an encrypted vault in a database named `qaramoney`. It is not migrated: the data is a copy of
 * ZenMoney's, and connecting again rebuilds it. Deleting it is a no-op once it is gone.
 */
export const deleteEncryptedVault = () => deleteDatabase("qaramoney");

/** IndexedDB storage. A connection is opened per operation and closed after, so deleting from another tab is never blocked. */
export function indexedDbStorage(name = DATABASE): DataStorage {
  /** Null when reading a database that does not exist: a read never creates it, so signed out leaves nothing. */
  const connect = (create: boolean) =>
    new Promise<IDBDatabase | null>((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      let missing = false;
      req.onupgradeneeded = () => {
        if (create) {
          req.result.createObjectStore(STORE);
        } else {
          missing = true;
          req.transaction?.abort();
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
      req.onerror = (event) => {
        if (!missing) {
          return reject(req.error);
        }
        // the aborted creation of a database nobody asked for
        event.preventDefault();
        resolve(null);
      };
    });

  async function transact<T>(
    mode: IDBTransactionMode,
    body: (store: IDBObjectStore, tx: IDBTransaction) => () => T,
    absent: () => T,
    create = mode === "readwrite",
  ): Promise<T> {
    const db = await connect(create);
    if (!db) {
      return absent();
    }
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const result = body(tx.objectStore(STORE), tx);
        tx.oncomplete = () => resolve(result());
        tx.onabort = () =>
          reject(tx.error ?? new DOMException("Transaction aborted", "AbortError"));
      });
    } finally {
      db.close();
    }
  }

  return {
    read: (key, schema) =>
      transact(
        "readonly",
        (store) => {
          const req = store.get(key);
          return () => schema.safeParse(req.result).data;
        },
        () => undefined,
      ),
    readAll: () =>
      transact(
        "readonly",
        (store) => {
          const keys = store.getAllKeys();
          const values = store.getAll();
          // every key this module writes is a string
          return () =>
            new Map(
              keys.result.flatMap((k, i): Array<[string, unknown]> =>
                typeof k === "string" ? [[k, values.result[i]]] : [],
              ),
            );
        },
        () => new Map(),
      ),
    async commit(records, options = {}) {
      let refused = false;
      try {
        await transact(
          "readwrite",
          (store, tx) => {
            const write = () => {
              if (options.replace) {
                store.clear();
              }
              for (const key of options.remove ?? []) {
                store.delete(key);
              }
              for (const [key, value] of records) {
                store.put(value, key);
              }
            };
            const { guard } = options;
            if (guard) {
              const req = store.get(guard.key);
              req.onsuccess = () => {
                if (guard.accept(req.result)) {
                  write();
                } else {
                  refused = true;
                  tx.abort();
                }
              };
            } else {
              write();
            }
            return () => undefined;
          },
          // a guarded write needs a record that is there, so it never creates the database
          () => {
            refused = true;
          },
          !options.guard,
        );
        if (refused) {
          return false;
        }
      } catch (error) {
        if (refused) {
          return false;
        }
        throw error;
      }
      return true;
    },
    destroy: () => deleteDatabase(name),
  };
}
