// What this device keeps between visits: the sign-in and the replica as the server last confirmed it. Nothing here
// leaves the device, and signing out deletes it. Where it goes is each app's own `DataStorage` (IndexedDB in the
// browser, SQLite on the phone, a Map in tests), and the app's lock seals every record on the way there
// (shared/lock/device-lock.ts) but 'owner' and its own.
//
// Records: 'owner' (an id that changes with every sign-in), 'sign-in' (ZenMoney's token, or an AqMoney server's address
// and the account key, and that id), 'mirror' (only while "Also write to ZenMoney"
// is on: the ZenMoney token and what is needed to map rows to it, see mirror.ts), 'sync' (only for a ZenMoney sign-in
// that syncs settings: the AqMoney server and the account key there), 'next-key' (only while an account key is replaced:
// the new one, before the server hears of it), one 'outbox:<when>' per save not yet pushed (made
// while the server could not be reached), as the payload it will be pushed as, and one 'note:<key>' per value of
// shared/lock/private-storage.ts. Then the data. Of ZenMoney's: 'cursor' (the server timestamp the rows are current to)
// and one 'collection:<name>' per synced collection, each holding the collection's rows whole (a large collection in
// parts, see `partsOf`). Of an AqMoney account: 'place' (what opens it), 'shared' (the currencies and countries) and one
// 'entry:<number>' per sealed entry (docs/internals/encryption.md).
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
  keys(): Promise<ReadonlyArray<string>>;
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
/** An account key that is to take the place of the sign-in's. */
const NEXT_KEY = "next-key";
/** What signs the requests. */
export const SIGN_INS: ReadonlyArray<string> = [SIGN_IN, MIRROR, LINK];
const CURSOR = "cursor";
const PLACE = "place";
const SHARED = "shared";
/** An entry's number in its key, so that they sort by it. Entries are sealed by the account's own key already. */
export const ENTRY = "entry:";
const entryKey = (seq: number) => ENTRY + String(seq).padStart(12, "0");
/** Prefix of the outbox's records. */
export const OUTBOX = "outbox:";
/** Legacy single-array outbox record from versions before per-save outbox keys. */
export const LEGACY_OUTBOX = "outbox";
export const isOutboxKey = (name: string) => name === LEGACY_OUTBOX || name.startsWith(OUTBOX);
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

/** What signs the requests: a ZenMoney token, or with a server the key of an account there, as base64url. */
export interface SignIn {
  token: string;
  server?: string;
}
/** A sign-in as stored. One of an account with an email and a password (`aqmoney`) opens nothing any more. */
export const signInSchema = z.object({
  id: z.string(),
  token: z.string().check(z.minLength(1)),
  server: z.optional(z.string()),
  aqmoney: z.optional(z.undefined()),
});
export const earlierSchema = z.object({ aqmoney: z.object({ server: z.string() }) });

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
  /** The key of an account there, as base64url. */
  key: z.string(),
});
/** A ZenMoney session's AqMoney server, where its settings sync. */
export type ServerLink = z.infer<typeof linkSchema>;

/** An AqMoney account as this device has it. The engine reads and writes all of it (shared/api/aqmoney/source.ts). */
export interface KeptAccount {
  readonly place: unknown;
  readonly shared: unknown;
  /** Its entries, each a frame of bytes, in order. */
  readonly entries: ReadonlyArray<Uint8Array>;
}

/** What changed in it: what is not given stays as it is. */
export interface AccountChange {
  readonly place?: unknown;
  readonly shared?: unknown;
  readonly entries: ReadonlyArray<{
    readonly seq: number;
    /** A full copy, which takes the place of every entry before it. */
    readonly copy: boolean;
    readonly bytes: Uint8Array;
  }>;
}

/** What a new sign-in of the same account takes over from the one before it. */
export interface CarriedOver {
  readonly outbox?: ReadonlyArray<DiffPayload>;
  readonly notes?: Notes;
}

/** What a sign-in with an email and a password left on this device. */
export interface EarlierAccount extends CarriedOver {
  readonly server: string;
  /** The number the account knew its person by, and their email: another account may have given someone the same number. */
  readonly member: number | undefined;
  readonly email: string | undefined;
}

const userSchema = z.array(z.object({ id: z.int(), email: z.nullish(z.string()) }));
/** Whose data the records are, and the saves of theirs that wait. */
const waitingIn = (records: ReadonlyMap<string, unknown>) => {
  // the signed-in user comes first
  const user = userSchema.safeParse(records.get(COLLECTION_USER)).data?.[0];
  return {
    userId: user?.id,
    email: user?.email ?? undefined,
    outbox: readOutbox(records).map(([payload]) => payload),
  };
};

const signInRecord = (id: string, { token, server }: SignIn) =>
  server === undefined ? { id, token } : { id, token, server };
const bytesSchema = z.custom<Uint8Array>((value) => ArrayBuffer.isView(value));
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
    const { id, token, server } = signIn;
    const data = new LocalData(storage, id);
    return {
      data,
      link: await data.readLink(),
      mirror: (await storage.read(MIRROR, mirrorSchema)) ?? null,
      notes: await data.readNotes(),
      token,
      server,
    };
  }

  /** What is here of a sign-in from before accounts had keys, which opens nothing any more: the account is moved. */
  static async earlier(storage: DataStorage): Promise<EarlierAccount | undefined> {
    const server = (await storage.read(SIGN_IN, earlierSchema))?.aqmoney.server;
    if (server === undefined) {
      return undefined;
    }
    const records = await storage.readAll();
    const { email, outbox, userId: member } = waitingIn(records);
    const notes = PRIVATE_KEYS.flatMap((key) => {
      const value = z.string().safeParse(records.get(noteKey(key))).data;
      return value === undefined ? [] : [[key, value] as const];
    });
    return { server, member, email, outbox, notes: new Map(notes) };
  }

  /**
   * Keeps an account key that the server is about to be given in the place of this one, and returns it; or the one that
   * another tab or an earlier try kept, for the server may have that already.
   */
  stageKey(token: string): Promise<string> {
    return this.serial(async () => {
      const none: Guard = { key: NEXT_KEY, accept: (value) => value === undefined };
      const records = new Map([[NEXT_KEY, token]]);
      if (await this.storage.commit(records, { guard: [this.guard(), none] })) {
        return token;
      }
      const staged = await this.storage.read(NEXT_KEY, z.string());
      const owner = await this.storage.read(OWNER, z.string());
      if (staged === undefined || owner !== this.id) {
        throw new SignedOutError();
      }
      return staged;
    });
  }

  stagedKey(): Promise<string | undefined> {
    return this.serial(() => this.storage.read(NEXT_KEY, z.string()));
  }

  /** Puts another account key in the place of this sign-in's: what is kept here is still its account's. */
  writeKey(signIn: Required<SignIn>): Promise<void> {
    return this.serial(async () => {
      const records = new Map([[SIGN_IN, signInRecord(this.id, signIn)]]);
      if (!(await this.storage.commit(records, { remove: [NEXT_KEY], guard: this.guard() }))) {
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
    this.outbox = new Map(outbox.filter(([, key]) => key !== LEGACY_OUTBOX));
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
    const { outbox, userId } = waitingIn(records);
    return { userId, outbox };
  }

  /** An AqMoney account as kept here, with the saves that wait; undefined when the sign-in changed meanwhile. */
  async readAccount(): Promise<(KeptAccount & Pick<Snapshot, "outbox">) | undefined> {
    const records = await this.storage.readAll();
    if (records.get(OWNER) !== this.id) {
      return undefined;
    }
    const outbox = readOutbox(records);
    this.outbox = new Map(outbox.filter(([, key]) => key !== LEGACY_OUTBOX));
    const entries = [...records.keys()].filter((key) => key.startsWith(ENTRY)).sort();
    return {
      place: records.get(PLACE),
      shared: records.get(SHARED),
      entries: entries.flatMap((key) => bytesSchema.safeParse(records.get(key)).data ?? []),
      outbox: outbox.map(([payload]) => payload),
    };
  }

  /**
   * Writes what changed in an AqMoney account and in this tab's outbox in one transaction, unless the sign-in changed
   * meanwhile: a save leaves the outbox together with the entry that holds it.
   */
  writeAccount(
    { entries, place, shared }: AccountChange,
    waiting: Snapshot["outbox"],
  ): Promise<void> {
    return this.serial(async () => {
      const { outbox, records, remove } = this.outboxChange(waiting);
      if (place !== undefined) {
        records.set(PLACE, place);
      }
      if (shared !== undefined) {
        records.set(SHARED, shared);
      }
      for (const { bytes, seq } of entries) {
        records.set(entryKey(seq), bytes);
      }
      const copy = entries.filter((entry) => entry.copy).at(-1);
      if (copy) {
        const before = entryKey(copy.seq);
        remove.push(
          ...(await this.storage.keys()).filter((key) => key.startsWith(ENTRY) && key < before),
        );
      }
      if (!(await this.storage.commit(records, { remove, guard: this.guard() }))) {
        throw new SignedOutError();
      }
      this.outbox = outbox;
    });
  }

  /** What to write so that the outbox's records are the saves that wait now. Those of another tab stay. */
  private outboxChange(waiting: Snapshot["outbox"]) {
    const records = new Map<string, unknown>();
    const remove: Array<string> = [];
    if (!waiting) {
      return { records, remove, outbox: this.outbox };
    }
    const outbox = new Map(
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
    remove.push(LEGACY_OUTBOX);
    return { records, remove, outbox };
  }

  /**
   * Writes the changed collections, the cursor and what changed in this tab's outbox in one transaction, unless the
   * sign-in changed meanwhile. The saves waiting in another tab stay.
   */
  writeCache(changes: Snapshot): Promise<void> {
    return this.serial(async () => {
      const { outbox, records, remove } = this.outboxChange(changes.outbox);
      records.set(CURSOR, changes.cursor);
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
    return `${OUTBOX}${Date.now()}:${count}:${crypto.randomUUID()}`;
  }
}

/**
 * The waiting saves with their records' keys, oldest first. One that no longer matches the schemas (an older version
 * wrote it) is left out, not the cache.
 */
function readOutbox(records: ReadonlyMap<string, unknown>): Array<[DiffPayload, string]> {
  const earlier = records.get(LEGACY_OUTBOX);
  const saved: Array<[unknown, string]> = Array.isArray(earlier)
    ? earlier.map((raw: unknown) => [raw, LEGACY_OUTBOX])
    : [];
  const keys = [...records.keys()].filter((key) => key.startsWith(OUTBOX)).sort();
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
    keys: async () => [...records.keys()],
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
