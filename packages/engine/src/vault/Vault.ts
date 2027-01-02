// An account as its sealed entries. They are read into a book in order, and each transaction is kept as the next one.
//
// Entry n is bound to the account, its key's epoch, n, whether it is a full copy, and the digest of the chain before it
// (digest(n) = SHA-256(digest(n-1), SHA-256(entry n))). A full copy also names the digests it stands for, so a device
// that missed them can still tell that what it has seen is among them. So a server that swaps, drops or reorders
// entries, goes back to an older state, or shows two devices different histories is found out by the next entry that was
// made elsewhere. It can still hold new entries back, and show a brand new device an old state.
import * as Effect from "effect/Effect";

import { isMembers } from "../json/Json.ts";
import type { Members } from "../json/Json.ts";
import { Book, KeepFailed } from "../sync/Documents.ts";
import type { Change, Keeper } from "../sync/Documents.ts";
import { concat, fromBase64, primitives, toBase64 } from "./primitives.ts";
import type { Bytes } from "./primitives.ts";
import { derive, openJson, sealJson, Unreadable } from "./seal.ts";

/** What seals the entries of one epoch. Taking someone's access away starts the next one. */
export interface VaultKey {
  readonly epoch: number;
  readonly key: Bytes;
}

export interface Entry {
  readonly seq: number;
  readonly epoch: number;
  /** A full copy of the account: it stands for every entry before it. */
  readonly copy: boolean;
  /** The chain's digest before this entry, "" for the first. */
  readonly prev: string;
  readonly data: Bytes;
}

export interface Listing {
  readonly head: number;
  readonly epoch: number;
  readonly entries: ReadonlyArray<Entry>;
}

/** Where the sealed entries are. */
export interface Store {
  /** The entries after `seq`, or the last full copy, when it is later, and what follows it. */
  readonly read: (after: number) => Promise<Listing>;
  /** False when another device's entry has this place already. */
  readonly append: (entry: Entry) => Promise<boolean>;
}

/** The server shows an older or another history than this device has seen. */
export class HistoryBroken extends Error {
  constructor(reason: string) {
    super(`The account's history does not add up: ${reason}`);
    this.name = "HistoryBroken";
  }
}

/** An entry was made by a newer version of the app. */
export class NewerVersion extends Error {
  constructor() {
    super("The account was changed by a newer version of the app");
    this.name = "NewerVersion";
  }
}

const VERSION = 1;

/** Of each digest a full copy names, this many characters, and of the last ones only. */
const MARK = 16;
const MAX_TRAIL = 1000 * MARK;
const markOf = (digest: string) => digest.slice(0, MARK);

const context = (vault: string, { seq, epoch, copy, prev }: Omit<Entry, "data">) =>
  ["entry", vault, epoch, seq, copy, prev] as const;

/** What is sealed. */
interface Content extends Change {
  /** In a full copy, the marks of the entries before it, oldest first. */
  readonly trail?: string;
}

const isKey = ([kind, id]: ReadonlyArray<unknown>) =>
  typeof kind === "string" && typeof id === "string";
const everyOne = (list: unknown, wanted: (item: unknown) => boolean) =>
  Array.isArray(list) && list.every(wanted);

const isContent = (value: Members, copy: boolean): value is Members & Content =>
  everyOne(value["put"], (item) => Array.isArray(item) && isKey(item) && isMembers(item[2])) &&
  everyOne(value["remove"], (item) => Array.isArray(item) && isKey(item)) &&
  everyOne(
    value["tombstones"],
    (item) =>
      isMembers(item) && isKey([item["object"], item["id"]]) && typeof item["stamp"] === "number",
  ) &&
  (value["trail"] === undefined ? !copy : typeof value["trail"] === "string");

/**
 * Checked whole before any of it is taken in. Only a device of the account can have sealed it, so what its documents
 * hold is not checked here.
 */
const readContent = (copy: boolean) => (value: unknown) => {
  if (!isMembers(value) || typeof value["v"] !== "number") {
    return undefined;
  }
  if (value["v"] !== VERSION) {
    throw new NewerVersion();
  }
  return isContent(value, copy) ? value : undefined;
};

/** A step on the entries runs to its end: one cut in the middle would go on beside the next. */
const step = <A>(work: () => Promise<A>): Effect.Effect<A, KeepFailed> =>
  Effect.uninterruptible(
    Effect.tryPromise({ try: work, catch: (cause) => new KeepFailed({ cause }) }),
  );

const sameBytes = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((byte, at) => byte === b[at]);

/** How often another device may come first while the key is changed. */
const MAX_TRIES = 8;

/** Makes a new full copy worth its upload: many entries to read one by one, or as much again as the last copy. */
const MANY_ENTRIES = 200;
const MUCH_DATA = 256 << 10;

export class Vault {
  readonly id: string;
  readonly book = new Book();
  readonly keeper: Keeper;
  private key: VaultKey;
  private readonly store: Store;
  /** Asks for the account's key again, after the server told of a new epoch. */
  private readonly renewKey: () => Promise<VaultKey>;
  private seq = 0;
  private digest = "";
  /** The digests up to the last entry, as the next full copy names them. */
  private trail = "";
  private copySize = 0;
  private later = { entries: 0, size: 0 };
  /** Entries this device has not stored yet, oldest first. */
  private fresh: Array<Entry> = [];

  constructor(id: string, key: VaultKey, store: Store, renewKey: () => Promise<VaultKey>) {
    this.id = id;
    this.key = key;
    this.store = store;
    this.renewKey = renewKey;
    this.keeper = {
      keep: (change) => step(() => this.append(change, false)),
      catchUp: step(() => this.catchUp()),
    };
  }

  get head(): number {
    return this.seq;
  }

  /** The key the last entry opened with. */
  get epoch(): number {
    return this.key.epoch;
  }

  /** Reads entries this device stored: the account as it was last seen, without the network. */
  async load(entries: ReadonlyArray<Entry>): Promise<void> {
    await this.take(entries);
    this.fresh = [];
  }

  /** What to store on this device. Call it where the store's outcome decides whether they are still to be stored. */
  unstored(): ReadonlyArray<Entry> {
    return this.fresh;
  }

  stored(entries: ReadonlyArray<Entry>): void {
    this.fresh = this.fresh.filter((entry) => !entries.includes(entry));
  }

  /** Takes in what other devices did. */
  readonly refresh: Effect.Effect<void, KeepFailed> = Effect.suspend(() =>
    this.book.turn.withPermit(this.keeper.catchUp),
  );

  /** Fills an empty account with a whole one, as its first entry. */
  fill(change: Change): Effect.Effect<void, KeepFailed> {
    return this.book.turn.withPermit(
      step(async () => {
        if (this.seq !== 0 || !(await this.append(change, true))) {
          throw new Error("The account is not empty");
        }
        this.book.apply(change, true);
      }),
    );
  }

  /** Puts a full copy in place of a long list of entries. Another device coming first is no failure. */
  readonly compact: Effect.Effect<void, KeepFailed> = Effect.suspend(() => {
    const { entries, size } = this.later;
    return entries < MANY_ENTRIES && size < Math.max(MUCH_DATA, this.copySize / 2)
      ? Effect.void
      : this.book.turn.withPermit(
          step(async () => void (await this.append(this.book.copy(), true))),
        );
  });

  /**
   * Starts the next epoch under `key`: `send` gives the server the account as a full copy under it, together with the
   * key for everyone who stays. False from `send` when another device came first.
   */
  rotate(
    key: Bytes,
    send: (next: VaultKey, copy: Entry) => Promise<boolean>,
  ): Effect.Effect<void, KeepFailed> {
    return this.book.turn.withPermit(
      step(async () => {
        for (let tries = 0; tries < MAX_TRIES; tries++) {
          await this.catchUp();
          const next = { epoch: this.key.epoch + 1, key };
          const copy = await this.sealed(this.book.copy(), true, next);
          if (await send(next, copy)) {
            await this.moveTo(copy, next);
            return;
          }
        }
        throw new Error("Other devices kept coming first");
      }),
    );
  }

  /** Forgets everything it holds of the account. */
  clear(): void {
    this.book.clear();
    this.fresh = [];
  }

  private async catchUp(): Promise<void> {
    const listing = await this.store.read(this.seq);
    if (listing.head < this.seq) {
      throw new HistoryBroken("it ends before what was seen");
    }
    if (listing.epoch < this.key.epoch) {
      throw new HistoryBroken("it has an older key");
    }
    await this.take(
      listing.entries,
      listing.epoch === this.key.epoch ? this.key : await this.renewKey(),
    );
    if (this.seq !== listing.head) {
      throw new HistoryBroken("entries are missing");
    }
  }

  private async take(entries: ReadonlyArray<Entry>, key = this.key): Promise<void> {
    for (const entry of entries) {
      const next = entry.seq === this.seq + 1;
      if (!next && !(entry.copy && entry.seq > this.seq)) {
        throw new HistoryBroken("entries are out of order");
      }
      if (next && entry.prev !== this.digest) {
        throw new HistoryBroken("an entry follows another one");
      }
      const place = context(this.id, entry);
      if (entry.epoch !== key.epoch) {
        throw new Unreadable(place);
      }
      const content = await openJson(
        derive(key.key, "entries"),
        entry.data,
        place,
        readContent(entry.copy),
      );
      const { trail = this.trail } = content;
      // Where a full copy names what this device has seen last. One that was away for longer cannot compare.
      const at = trail.length - MARK * (entry.seq - this.seq);
      if (!next && this.seq > 0 && at >= 0 && !trail.startsWith(markOf(this.digest), at)) {
        throw new HistoryBroken("a full copy stands for other entries");
      }
      this.trail = trail;
      this.book.apply(content, entry.copy);
      await this.moveTo(entry, key);
    }
  }

  private async sealed(change: Change, copy: boolean, { epoch, key }: VaultKey): Promise<Entry> {
    const place = { seq: this.seq + 1, epoch, copy, prev: this.digest };
    const content = { v: VERSION, ...change, ...(copy && { trail: this.trail }) };
    const data = await sealJson(derive(key, "entries"), content, context(this.id, place));
    return { ...place, data };
  }

  private async append(change: Change, copy: boolean): Promise<boolean> {
    const entry = await this.sealed(change, copy, this.key);
    let kept: boolean;
    try {
      kept = await this.store.append(entry);
    } catch (error) {
      // The answer may be what was lost, and not the entry: then it must not be written a second time.
      const landed = await this.store.read(this.seq).catch(() => undefined);
      const first = landed?.entries[0];
      if (first === undefined || !sameBytes(first.data, entry.data)) {
        throw error;
      }
      kept = true;
    }
    if (kept) {
      await this.moveTo(entry, this.key);
    }
    return kept;
  }

  /** `entry`, which opens with `key`, is the last one now. All of it at once: what is stored meanwhile must fit. */
  private async moveTo(entry: Entry, key: VaultKey): Promise<void> {
    const before = entry.prev === "" ? new Uint8Array(0) : fromBase64(entry.prev);
    const made = await primitives().sha256(entry.data);
    this.digest = toBase64(await primitives().sha256(concat(before, made)));
    this.trail = (this.trail + markOf(this.digest)).slice(-MAX_TRAIL);
    this.key = key;
    this.seq = entry.seq;
    this.fresh = entry.copy ? [entry] : [...this.fresh, entry];
    if (entry.copy) {
      this.copySize = entry.data.length;
      this.later = { entries: 0, size: 0 };
    } else {
      this.later = {
        entries: this.later.entries + 1,
        size: this.later.size + entry.data.length,
      };
    }
  }
}
