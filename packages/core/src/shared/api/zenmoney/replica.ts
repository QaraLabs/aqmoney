// The sync engine: a normalized copy of the ZenMoney data as the server last confirmed it, collection -> key -> raw
// row (unknown fields kept, so rows can be sent back whole), and one TanStack DB collection per entity that the app
// reads through `rows.ts`. The engine feeds each DB collection the rows the app may see; it never hands out another
// client's service data, and refuses to write it.
//
// A save is a DB transaction: its rows show at once as optimistic state over the confirmed rows, the push runs as the
// transaction's mutation function, and the server's answer lands as confirmed rows when the push settles. A failed or
// partly refused push drops the optimistic state, leaving whatever the server confirmed. While a save is unanswered,
// DB holds the rows a pull brings for its collections and shows them when the save settles, so an older pulled copy
// never flashes over the edit. An account's balance moves with the unconfirmed transactions shown over it
// (`withUnconfirmed`), so the two always agree on screen.
//
// A save the server cannot be reached for (offline) is not lost: it waits in an outbox, still shown, is kept in the
// cache across reloads, and is pushed first by the next sync (or save) that reaches the server. A save the server
// answers and refuses is dropped, as an online one is; an answer that says nothing about the save itself (the sign-in
// expired, too many requests, a gateway error) leaves it waiting.
//
// Not for the application: screens use the hooks of the entity modules (see session.ts for how they reach the
// collections).
import { createCollection, createTransaction } from "@tanstack/react-db";
import type { Collection, SyncConfig } from "@tanstack/react-db";

import type { ImportSummary } from "#/shared/api/aqmoney/account.ts";

import type { BackupPreview } from "#/lib/backup-file.ts";
import { fromUnits, toUnits } from "#/lib/money.ts";
import { platform } from "#/platform.ts";

import { prepareRestore, ZenMoneyRestoreError } from "./restore-backup.ts";
import { entityKey, InvalidResponseError, PartialPushError, ZenMoneyError } from "./client.ts";
import { ENTITY_NAMES, isEntityName } from "./schema.ts";
import type {
  Account,
  DiffPayload,
  Reminder,
  ReminderMarker,
  Transaction,
  DiffResponse,
  Entities,
  EntityName,
  PayloadKey,
} from "./schema.ts";
import {
  assertNoServiceWrite,
  isHiddenAccount,
  isHiddenMarker,
  isHiddenReminder,
  serviceIds,
} from "./service.ts";
import type { ServiceIds } from "./service.ts";
import { accountBalance } from "./source.ts";
import type { SyncSource } from "./source.ts";

/** The live collections the app reads, one per entity, keyed as ZenMoney keys them (budget: `tag#date`). */
export type Collections = { readonly [K in EntityName]: Collection<Entities[K], string> };

export type SyncErrorCode =
  /** Fetch failed or timed out: offline, DNS, CORS, timeout. */
  | "network"
  /** HTTP 401/403: the token is wrong, expired or revoked. */
  | "unauthorized"
  /** HTTP 429 after the retries. */
  | "rate-limited"
  /** HTTP 5xx after the retries. */
  | "server"
  /** Another HTTP 4xx, e.g. a validation error on a pushed row. */
  | "bad-request"
  /** HTTP 200 with a body that is not a diff. */
  | "invalid-response"
  /** A split push stopped midway; the accepted part stays. */
  | "partial"
  /** The server answered but silently dropped some pushed rows. */
  | "not-accepted"
  /** A newer version of the app wrote to the AqMoney account. */
  | "outdated"
  /** The AqMoney server shows another history of the account than this device has seen. */
  | "history"
  | "unknown";

/** A sync failure the UI can translate by `code`. `message` is for developers, not for display. */
export interface SyncError {
  readonly code: SyncErrorCode;
  readonly message: string;
}

export interface SyncStatus {
  readonly syncing: boolean;
  /** ms since epoch of the last successful sync or save. */
  readonly lastSync: number | null;
  readonly error: SyncError | null;
  /** Saves made while the server could not be reached, waiting to be pushed. */
  readonly queued: number;
}

export const IDLE_STATUS: SyncStatus = { syncing: false, lastSync: null, error: null, queued: 0 };

/** Collections and the cursor they are complete up to. A persisted write carries only the collections that changed. */
export interface Snapshot {
  readonly cursor: number;
  readonly collections: { readonly [K in EntityName]?: ReadonlyArray<Entities[K]> };
  /** The saves waiting to be pushed, oldest first. */
  readonly outbox?: ReadonlyArray<DiffPayload>;
}

/** The server answered a push but did not keep these rows (stale `changed`, a reused deleted id, ...). */
export class NotAcceptedError extends Error {
  readonly rows: ReadonlyArray<{ readonly object: EntityName; readonly key: string }>;
  constructor(rows: ReadonlyArray<{ readonly object: EntityName; readonly key: string }>) {
    super(
      `ZenMoney did not accept ${rows.length} change(s): ${rows.map((r) => `${r.object} ${r.key}`).join(", ")}`,
    );
    this.name = "NotAcceptedError";
    this.rows = rows;
  }
}

/** What keeps an AqMoney account from being read on, by the engine's names for it (vault/Vault.ts). */
function historyError(error: unknown): SyncErrorCode | null {
  const name = error instanceof Error ? error.name : "";
  if (name === "NewerVersion") {
    return "outdated";
  }
  return name === "HistoryBroken" || name === "Unreadable" ? "history" : null;
}

export function toSyncError(error: unknown): SyncError {
  const message = error instanceof Error ? error.message : String(error);
  const code = ((): SyncErrorCode => {
    const history = historyError(error);
    if (history) {
      return history;
    }
    if (error instanceof PartialPushError) {
      return "partial";
    }
    if (error instanceof NotAcceptedError) {
      return "not-accepted";
    }
    if (error instanceof InvalidResponseError) {
      return "invalid-response";
    }
    if (error instanceof ZenMoneyError) {
      if (error.status === 401 || error.status === 403) {
        return "unauthorized";
      }
      if (error.status === 429) {
        return "rate-limited";
      }
      return error.status >= 500 ? "server" : "bad-request";
    }
    if (error instanceof TypeError) {
      return "network";
    }
    if (
      error instanceof DOMException &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      return "network";
    }
    return "unknown";
  })();
  return { code, message };
}

/** What a pull or push confirmed, for sibling tabs to apply locally without re-hitting the server. */
export interface ReplicaChange {
  /** The cursor the pull or push started from (`0` for a full sync). */
  readonly fromCursor: number;
  /** The confirmed server response that was just applied. */
  readonly diff: DiffResponse;
}

export interface ReplicaOptions {
  /** Writes changed collections and the cursor. */
  persist?: (changes: Snapshot) => Promise<void>;
  onStatus?: (status: SyncStatus) => void;
  /** After a pull or push changed data, so other tabs can catch up. */
  onChanged?: (change: ReplicaChange) => void;
  /** After any successful pull or push (even with zero changes), so sibling tabs share one poll timer. */
  onSynced?: (at: number, changed: boolean) => void;
}

export interface Replica {
  /** What the app reads. Each one is ready once the cache or the first sync has filled the replica. */
  readonly collections: Collections;
  /** Every confirmed row, including hidden service data. Engine and tests only. */
  get<K extends EntityName>(name: K): ReadonlyMap<string, Entities[K]>;
  list<K extends EntityName>(name: K): ReadonlyArray<Entities[K]>;
  status(): SyncStatus;
  /** Pulls changes since the cursor (full sync when there is none). Concurrent calls share one run. */
  sync(): Promise<void>;
  /**
   * Applies a diff already confirmed and persisted by a sibling tab, avoiding a duplicate network
   * roundtrip. Returns `false` when this tab is behind `fromCursor` and must pull from the server.
   */
  applyRemote(fromCursor: number, diff: DiffResponse): boolean;
  restoreBackup(file: BackupPreview["file"]): Promise<ImportSummary>;
  /**
   * Stamps `changed` with now (or the shown copy's + 1 if that is not older) and deletion `stamp` with now, shows the
   * change at once, then pushes (after any running sync) and applies the server's answer. Rows are whole objects; DB's
   * virtual `$` fields on rows read from a collection are dropped. On failure the change stops showing and the error
   * is rethrown, except when the server could not be reached: the change then waits in the outbox, shown, and this
   * resolves (see the top of this file). Rejects with ServiceDataWriteError, before anything shows, when the change touches another client's
   * service data.
   */
  save(changes: DiffPayload): Promise<void>;
  /** Replaces everything with a cached snapshot and shows it. */
  load(snapshot: Snapshot): void;
  /**
   * Loads a snapshot that is still being read (none: nothing to load) before any pull or push runs: those wait for
   * it, so a sync starts from its cursor. A failed read counts as none.
   */
  restore(snapshot: Promise<Snapshot | undefined>): Promise<void>;
  snapshot(): Snapshot;
  /** Starts persisting: writes every collection now, then keeps the storage up to date. */
  attachPersistence(persist: (changes: Snapshot) => Promise<void>): Promise<void>;
  /**
   * Stops persisting and empties the collections. Work in flight finishes without touching the app or the storage.
   */
  dispose(): void;
}

/** What a table reads of a row itself; the rest is the entity's (`Entities`). */
interface Row {
  readonly id?: unknown;
  readonly date?: unknown;
  readonly tag?: unknown;
  readonly reminder?: unknown;
  readonly changed?: unknown;
}

/** Rows the server removes along with another, sending no deletion for them: each names its owner. */
const OWNERS: Partial<
  Record<EntityName, { readonly object: string; readonly field: "tag" | "reminder" }>
> = {
  budget: { object: "tag", field: "tag" },
  reminderMarker: { object: "reminder", field: "reminder" },
};
const OWNED_NAMES = ["budget", "reminderMarker"] as const;
type Orphaned = (name: EntityName, row: Row) => boolean;

function orphanedBy(
  deletions: ReadonlyArray<{ readonly object: string; readonly id: string }> = [],
): Orphaned {
  const gone = new Set(deletions.map((d) => `${d.object} ${d.id}`));
  return (name, row) => {
    const owner = OWNERS[name];
    return owner !== undefined && gone.has(`${owner.object} ${String(row[owner.field])}`);
  };
}
type Feed<T extends Row> = Parameters<SyncConfig<T, string>["sync"]>[0];

/**
 * DB marks rows read from a collection with virtual `$` fields (`$key`, `$origin`, ...). They are not data, and no
 * ZenMoney field starts with `$`, so they are dropped before a row is stamped, pushed or stored.
 */
function withoutVirtual<T extends Row>(row: T): T {
  const copy = { ...row };
  for (const key of Object.keys(copy)) {
    if (key.startsWith("$")) {
      Reflect.deleteProperty(copy, key);
    }
  }
  return copy;
}

/**
 * One collection: the confirmed rows, and the DB collection that shows the visible ones. Rows are replaced as a whole
 * map per batch, so a changed collection gets a new reference and an unchanged row keeps its own.
 */
class Table<T extends Row> {
  rows: ReadonlyMap<string, T> = new Map();
  private draft: Map<string, T> | null = null;
  private listCache: ReadonlyArray<T> | null = null;
  private visibleCache: {
    rows: object;
    ids: ServiceIds | null;
    queued: object | null;
    value: ReadonlyMap<string, T>;
  } | null = null;
  /** Rows saved while offline and not yet pushed: shown over the confirmed ones, until the server answers. */
  private queued: {
    readonly put: ReadonlyMap<string, T>;
    readonly drop: ReadonlySet<string>;
  } | null = null;
  readonly collection: Collection<T, string>;
  /** The visible rows last shown; null until the replica first has data. */
  private shown: ReadonlyMap<string, T> | null = null;
  /** The running sync of the DB collection, and the rows it has been given. */
  private feed: { readonly feed: Feed<T>; written: ReadonlyMap<string, T> } | null = null;
  /** With `serverOrder`: each key's place in the order ZenMoney first sent it. */
  private readonly places = new Map<string, number>();
  private readonly hide?: (row: T, ids: ServiceIds) => boolean;
  private readonly serverOrder: boolean;

  constructor(
    readonly name: EntityName,
    options: {
      /** Rows of another client's service data, for the collections that can hold them. */
      hide?: (row: T, ids: ServiceIds) => boolean;
      /** DB orders a collection by key; this keeps ZenMoney's order instead, for the collections where it means something. */
      serverOrder?: boolean;
    } = {},
  ) {
    this.hide = options.hide;
    this.serverOrder = options.serverOrder ?? false;
    const place = (row: T) => this.places.get(this.key(row)) ?? 0;
    this.collection = createCollection<T, string>({
      getKey: (row) => this.key(row),
      compare: this.serverOrder ? (a, b) => place(a) - place(b) : undefined,
      startSync: true,
      // the replica owns the lifetime: the rows go when it is disposed, not when no screen reads them
      gcTime: 0,
      sync: {
        rowUpdateMode: "full",
        sync: (feed) => {
          const current = { feed, written: new Map<string, T>() };
          this.feed = current;
          // a restarted sync starts empty: give it everything shown so far
          if (this.shown) {
            this.write(this.shown);
          }
          return () => {
            if (this.feed === current) {
              this.feed = null;
            }
          };
        },
      },
    });
  }

  /** Rows the app may see, as the same map until the rows or the hidden ids change. */
  visible(ids: ServiceIds): ReadonlyMap<string, T> {
    const hide = this.hide && ids.reminders.size > 0 ? this.hide : undefined;
    const depends = hide ? ids : null;
    const cached = this.visibleCache;
    if (cached?.rows === this.rows && cached.ids === depends && cached.queued === this.queued) {
      return cached.value;
    }
    let value = hide ? new Map([...this.rows].filter(([, row]) => !hide(row, ids))) : this.rows;
    const queued = this.queued;
    if (queued) {
      const merged = new Map(value);
      for (const [key, row] of queued.put) {
        // a newer copy pulled meanwhile wins, as it will on the server when the save is pushed
        const confirmed = this.rows.get(key)?.changed;
        const stamp = row.changed;
        if (typeof confirmed === "number" && typeof stamp === "number" && confirmed > stamp) {
          continue;
        }
        merged.set(key, row);
      }
      for (const key of queued.drop) {
        merged.delete(key);
      }
      value = merged;
    }
    this.visibleCache = { rows: this.rows, ids: depends, queued, value };
    return value;
  }

  /** Sets the rows saved offline that show over the confirmed ones; `show` then publishes them. */
  setQueued(put: ReadonlyMap<string, T>, drop: ReadonlySet<string>): void {
    this.queued = put.size > 0 || drop.size > 0 ? { put, drop } : null;
  }

  /** Adds rows to the ones shown over the confirmed rows. */
  queueMore(rows: ReadonlyMap<string, T>): void {
    if (rows.size === 0) {
      return;
    }
    this.setQueued(new Map([...(this.queued?.put ?? []), ...rows]), this.queued?.drop ?? new Set());
  }

  /** Hands the visible rows to the DB collection, which is ready from the first call. */
  show(ids: ServiceIds): void {
    this.shown = this.visible(ids);
    this.write(this.shown);
  }

  /** Writes the difference from what the collection holds, by reference, as one sync transaction. */
  private write(next: ReadonlyMap<string, T>): void {
    const current = this.feed;
    if (!current) {
      return;
    }
    const { feed, written } = current;
    if (next !== written) {
      feed.begin();
      for (const [key, row] of next) {
        const old = written.get(key);
        if (old === undefined) {
          feed.write({ type: "insert", value: row });
        } else if (old !== row) {
          feed.write({ type: "update", value: row });
        }
      }
      for (const key of written.keys()) {
        if (!next.has(key)) {
          feed.write({ type: "delete", key });
        }
      }
      // accepted at once and always applied; while a save is unanswered it shows when that save settles
      void feed.commit();
      current.written = next;
    }
    // a second call does nothing
    feed.markReady();
  }

  /**
   * Drops every row from memory. The screens that still read the collection at this moment (signing out runs before React
   * lets go of them) are cleaned up with it, and a sync started later stays empty.
   */
  close(): void {
    this.shown = null;
    void this.collection.cleanup({ dependents: true });
  }

  /** Inside a save's transaction: shows `row` as saved. Rows are whole, so every field is assigned. */
  put(row: T): void {
    const key = this.key(row);
    if (this.collection.has(key)) {
      this.collection.update(key, (draft) => {
        Object.assign(draft, row);
      });
    } else {
      this.collection.insert(row);
    }
  }

  /** Inside a save's transaction: hides the row, when shown. */
  drop(key: string): void {
    if (this.collection.has(key)) {
      this.collection.delete(key);
    }
  }

  /** The `changed` a save must beat: of the shown copy (which may be an unanswered save) or the confirmed one. */
  changedOf(key: string): number | undefined {
    const shown = this.collection.get(key)?.changed;
    const confirmed = this.rows.get(key)?.changed;
    const values = [shown, confirmed].filter((v): v is number => typeof v === "number");
    return values.length > 0 ? Math.max(...values) : undefined;
  }

  key(row: T): string {
    return entityKey(this.name, row);
  }

  current(): ReadonlyMap<string, T> {
    return this.draft ?? this.rows;
  }

  private writable(): Map<string, T> {
    this.draft ??= new Map(this.rows);
    return this.draft;
  }

  upsert(rows: ReadonlyArray<T>): void {
    for (const row of rows) {
      const key = this.key(row);
      const old = this.current().get(key);
      if (old && JSON.stringify(old) === JSON.stringify(row)) {
        continue;
      }
      this.writable().set(key, row);
    }
  }

  remove(key: string): void {
    if (this.current().has(key)) {
      this.writable().delete(key);
    }
  }

  /** Ends a batch. True when rows changed. */
  commit(): boolean {
    if (!this.draft) {
      return false;
    }
    // a place is given once and kept, so the collection's sort order never changes under a row it holds
    if (this.serverOrder) {
      for (const key of this.draft.keys()) {
        if (!this.places.has(key)) {
          this.places.set(key, this.places.size);
        }
      }
    }
    this.rows = this.draft;
    this.draft = null;
    this.listCache = null;
    return true;
  }

  list(): ReadonlyArray<T> {
    this.listCache ??= [...this.rows.values()];
    return this.listCache;
  }

  clear(): void {
    this.draft = new Map();
  }
}

type Tables = { [K in EntityName]: Table<Entities[K]> };
/** A payload seen through one generic key, so reads and writes of `payload[key]` keep the row type of `K`. */
type Slice<K extends PayloadKey> = { [P in K]?: Array<Entities[P]> };
type ReadonlySlice<K extends PayloadKey> = { readonly [P in K]?: ReadonlyArray<Entities[P]> };
type ListSlice<K extends EntityName> = { [P in K]?: ReadonlyArray<Entities[P]> };

interface RowRef {
  readonly object: EntityName;
  readonly key: string;
}

/** The transactions a save puts or deletes. */
const transactionIds = (payload: DiffPayload): Array<string> => [
  ...(payload.transaction ?? []).map((t) => t.id),
  ...(payload.deletion ?? []).flatMap((d) => (d.object === "transaction" ? [d.id] : [])),
];

/** The accounts these transactions move money on. */
const accountsOf = (transactions: ReadonlyArray<Transaction>): Array<string> =>
  transactions
    .flatMap((t) => [t.incomeAccount, t.outcomeAccount])
    .filter((id): id is string => id !== null);

/**
 * `row` with the balance the server will answer: that of `base`, the copy before the change (none: a new account),
 * moved by what changed. Only the difference is computed, so whatever else the server counted stays.
 */
function withUnconfirmed(
  row: Account,
  base: Account | undefined,
  before: ReadonlyArray<Transaction>,
  after: ReadonlyArray<Transaction>,
): Account {
  const rest = base ? toUnits(base.balance) - toUnits(accountBalance(base, before)) : 0;
  return { ...row, balance: fromUnits(rest + toUnits(accountBalance(row, after))) };
}

/** A push the server could not be reached for (offline, a timeout): the save waits in the outbox. */
class UnreachableError extends Error {}

/** Across tabs too: one tab pulls or pushes at a time, the others wait their turn (no Web Locks: this tab only). */
const exclusive = <T>(job: () => Promise<T>): Promise<T> =>
  typeof navigator !== "undefined" && navigator.locks
    ? navigator.locks.request("aqmoney-sync", job)
    : job();

/**
 * The server did not judge the save: it refused the sign-in or the request rate, or a proxy answered in its place. A
 * plain 500 is not here: ZenMoney answers one to a row it cannot take, which would block the outbox for good.
 */
const UNJUDGED: ReadonlySet<number> = new Set([401, 403, 429, 502, 503, 504]);
const isUnjudged = (error: unknown) =>
  (error instanceof ZenMoneyError && UNJUDGED.has(error.status)) || historyError(error) !== null;

const SERVICE_SENSITIVE: ReadonlyArray<EntityName> = ["account", "reminder", "reminderMarker"];

const namesOf = (payload: DiffPayload): Array<EntityName> => {
  const names = ENTITY_NAMES.filter((name) => (payload[name]?.length ?? 0) > 0);
  // a deleted category takes its budgets with it
  for (const name of OWNED_NAMES) {
    if (payload.deletion?.some((d) => d.object === OWNERS[name]?.object)) {
      names.push(name);
    }
  }
  for (const d of payload.deletion ?? []) {
    if (isEntityName(d.object)) {
      names.push(d.object);
    }
  }
  return names;
};

export function createReplica(source: SyncSource, options: ReplicaOptions = {}): Replica {
  const tables: Tables = {
    instrument: new Table("instrument"),
    country: new Table("country"),
    company: new Table("company"),
    // the signed-in user comes first; family members, if any, follow
    user: new Table("user", { serverOrder: true }),
    account: new Table<Account>("account", { hide: isHiddenAccount }),
    tag: new Table("tag"),
    merchant: new Table("merchant"),
    budget: new Table("budget"),
    reminder: new Table<Reminder>("reminder", { hide: isHiddenReminder }),
    reminderMarker: new Table<ReminderMarker>("reminderMarker", { hide: isHiddenMarker }),
    transaction: new Table("transaction"),
  };
  const collections: Collections = {
    instrument: tables.instrument.collection,
    country: tables.country.collection,
    company: tables.company.collection,
    user: tables.user.collection,
    account: tables.account.collection,
    tag: tables.tag.collection,
    merchant: tables.merchant.collection,
    budget: tables.budget.collection,
    reminder: tables.reminder.collection,
    reminderMarker: tables.reminderMarker.collection,
    transaction: tables.transaction.collection,
  };
  let cursor = 0;
  let status: SyncStatus = IDLE_STATUS;
  let persist = options.persist;
  let disposed = false;
  /** Until the cache or the first sync filled the replica, nothing is shown and the collections are not ready. */
  let filled = false;
  /** Changed since the last successful persist. */
  const unpersisted = new Set<EntityName>();
  /** Saves made while the server could not be reached, oldest first, and whether the cache lacks the latest list. */
  let outbox: Array<DiffPayload> = [];
  let outboxUnpersisted = false;
  let hidden: { reminders: object; accounts: object; ids: ServiceIds } | null = null;

  const setStatus = (patch: Partial<Omit<SyncStatus, "queued">>) => {
    status = { ...status, ...patch, queued: outbox.length };
    if (!disposed) {
      options.onStatus?.(status);
    }
  };

  function serviceIdsNow(): ServiceIds {
    const reminders = tables.reminder.rows;
    const accounts = tables.account.rows;
    if (hidden?.reminders !== reminders || hidden.accounts !== accounts) {
      hidden = { reminders, accounts, ids: serviceIds(reminders.values(), accounts.values()) };
    }
    return hidden.ids;
  }

  /** Shows the collections that changed; the first time, all of them, which makes them ready. */
  function publish(names: ReadonlySet<EntityName>): void {
    if (disposed) {
      return;
    }
    let shown: Iterable<EntityName> = names;
    if (!filled) {
      shown = ENTITY_NAMES;
    }
    // the hidden set depends on reminders and accounts, so a change there can change what the other two show
    else if (SERVICE_SENSITIVE.some((name) => names.has(name))) {
      shown = new Set([...names, ...SERVICE_SENSITIVE]);
    }
    filled = true;
    const ids = serviceIdsNow();
    for (const name of shown) {
      tables[name].show(ids);
    }
  }

  /** Upserts rows and removes tombstones. Returns the names of the collections that changed. */
  function apply(diff: ReadonlySlice<PayloadKey>): Set<EntityName> {
    for (const name of ENTITY_NAMES) {
      upsertFrom(diff, name);
    }
    for (const d of diff.deletion ?? []) {
      if (!isEntityName(d.object)) {
        continue;
      }
      tables[d.object].remove(d.id);
    }
    const orphaned = orphanedBy(diff.deletion);
    for (const name of OWNED_NAMES) {
      for (const [key, row] of tables[name].current()) {
        if (orphaned(name, row)) {
          tables[name].remove(key);
        }
      }
    }
    // A plan stopped or deleted before the server sent tombstones for its payments (#170) leaves planned ones no
    // deletion will ever name. A payment a plan cannot hold is dropped, so no one has to sign out to clear it.
    const reminders = tables.reminder.current();
    for (const [key, marker] of tables.reminderMarker.current()) {
      if (marker.state !== "planned") {
        continue;
      }
      const owner = reminders.get(marker.reminder);
      if (owner === undefined || (owner.endDate !== null && marker.date > owner.endDate)) {
        tables.reminderMarker.remove(key);
      }
    }
    const changed = new Set<EntityName>();
    for (const name of ENTITY_NAMES) {
      if (tables[name].commit()) {
        changed.add(name);
      }
    }
    for (const name of changed) {
      unpersisted.add(name);
    }
    return changed;
  }

  function upsertFrom<K extends EntityName>(diff: ReadonlySlice<K>, name: K): void {
    const rows = diff[name];
    if (rows) {
      tables[name].upsert(rows);
    }
  }

  // Network work is serialized so a push never interleaves with a pull and the cursor moves in order.
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
    const run = queue.then(() => exclusive(job));
    queue = run.catch(() => {});
    return run;
  };
  // ZenMoney's boundary can miss same-second writes so we rewind 1s; AqMoney's server is strictly
  // inclusive inside a serialized transaction, avoiding re-downloading rows written 1s earlier.
  const readFrom = () => (cursor > 0 ? (source.inclusive ? cursor : cursor - 1) : 0);

  function snapshotOf(names: Iterable<EntityName>): Snapshot {
    const out: ListSlice<EntityName> = {};
    for (const name of names) {
      listInto(out, name);
    }
    return { cursor, collections: out, outbox: [...outbox] };
  }

  function listInto<K extends EntityName>(out: ListSlice<K>, name: K): void {
    out[name] = tables[name].list();
  }

  // The tables hold only what the server confirmed, so they can be written at any time: an unanswered save is never
  // in the cache.
  async function persistChanges(): Promise<void> {
    const waits = unpersisted.size > 0 || outboxUnpersisted || source.unkept?.();
    if (!persist || disposed || !waits) {
      return;
    }
    const names = [...unpersisted];
    const withOutbox = outboxUnpersisted;
    unpersisted.clear();
    outboxUnpersisted = false;
    try {
      await persist(snapshotOf(names));
    } catch (error) {
      for (const name of names) {
        unpersisted.add(name);
      }
      outboxUnpersisted ||= withOutbox;
      // the data is still in memory and on the server; the next change retries the write
      // oxlint-disable-next-line no-console -- the only trace of it: nothing on screen depends on this write
      console.error("cache write failed", error);
    }
  }

  async function received(
    res: DiffResponse,
    changedLocally: boolean,
    fromCursor: number,
  ): Promise<void> {
    const changed = apply(res);
    cursor = res.serverTimestamp;
    // the waiting saves show over the rows just confirmed, balances included
    showOutbox(changed);
    const at = Date.now();
    setStatus({ syncing: false, lastSync: at, error: null });
    const hasChanges = changed.size > 0 || changedLocally;
    if (!disposed) {
      options.onSynced?.(at, hasChanges);
      if (hasChanges) {
        options.onChanged?.({ fromCursor, diff: res });
      }
    }
    await persistChanges();
  }

  let running: Promise<void> | null = null;

  function stamp<K extends EntityName>(out: Slice<K>, changes: Slice<K>, name: K, now: number) {
    const rows = changes[name];
    if (!rows) {
      return;
    }
    const table: Table<Entities[K]> = tables[name];
    // the server drops a write whose `changed` is not newer than its own (same second, or its clock ahead of ours)
    out[name] = rows.map((row) => {
      const local = table.changedOf(table.key(row));
      return {
        ...withoutVirtual(row),
        changed: Math.max(now, local === undefined ? 0 : local + 1),
      };
    });
  }

  function putAll<K extends EntityName>(payload: Slice<K>, name: K): void {
    const table: Table<Entities[K]> = tables[name];
    for (const row of payload[name] ?? []) {
      table.put(row);
    }
  }

  /** Shows a stamped save; called inside its transaction. */
  function showSave(stamped: DiffPayload): void {
    const { collection } = tables.account;
    const after = stamped.transaction ?? [];
    const before = transactionIds(stamped).flatMap(
      (id) => tables.transaction.collection.get(id) ?? [],
    );
    const edited = new Map(stamped.account?.map((a) => [a.id, a]));
    const moved: Array<Account> = [];
    for (const id of new Set([...accountsOf([...before, ...after]), ...edited.keys()])) {
      const base = collection.get(id);
      const row = edited.get(id) ?? base;
      if (row) {
        moved.push(withoutVirtual(withUnconfirmed(row, base, before, after)));
      }
    }
    for (const name of ENTITY_NAMES) {
      putAll(stamped, name);
    }
    for (const row of moved) {
      tables.account.put(row);
    }
    for (const d of stamped.deletion ?? []) {
      if (!isEntityName(d.object)) {
        continue;
      }
      tables[d.object].drop(d.id);
    }
    const orphaned = orphanedBy(stamped.deletion);
    for (const name of OWNED_NAMES) {
      for (const [key, row] of tables[name].collection.entries()) {
        if (orphaned(name, row)) {
          tables[name].drop(String(key));
        }
      }
    }
  }

  /** Makes the tables show the outbox's saves over the confirmed rows, and publishes the collections they touch. */
  function showOutbox(touched: Iterable<EntityName>): void {
    const orphaned = orphanedBy(outbox.flatMap((payload) => payload.deletion ?? []));
    for (const name of ENTITY_NAMES) {
      queueOf(name, orphaned);
    }
    queueBalances();
    publish(new Set([...touched, "account"]));
  }

  /** Moves the shown balances by what the outbox does to the confirmed transactions and accounts. */
  function queueBalances(): void {
    if (outbox.length === 0) {
      return;
    }
    const ids = serviceIdsNow();
    const transactions = tables.transaction.visible(ids);
    const accounts = tables.account.visible(ids);
    const changed = [...new Set(outbox.flatMap(transactionIds))];
    const before = changed.flatMap((id) => tables.transaction.rows.get(id) ?? []);
    const after = changed.flatMap((id) => transactions.get(id) ?? []);
    const edited = outbox.flatMap((payload) => payload.account ?? []).map((a) => a.id);
    const moved = new Map<string, Account>();
    for (const id of new Set([...accountsOf([...before, ...after]), ...edited])) {
      const row = accounts.get(id);
      if (row) {
        moved.set(id, withUnconfirmed(row, tables.account.rows.get(id), before, after));
      }
    }
    tables.account.queueMore(moved);
  }

  /** What the outbox does to one table: rows put, and rows gone. */
  function queueOf<K extends EntityName>(name: K, orphaned: Orphaned): void {
    const table: Table<Entities[K]> = tables[name];
    const put = new Map<string, Entities[K]>();
    const drop = new Set<string>();
    for (const payload of outbox) {
      const rows: Slice<K> = payload;
      for (const row of rows[name] ?? []) {
        const key = table.key(row);
        put.set(key, row);
        drop.delete(key);
      }
      for (const d of payload.deletion ?? []) {
        if (d.object !== name) {
          continue;
        }
        put.delete(d.id);
        drop.add(d.id);
      }
    }
    for (const [key, row] of table.rows) {
      if (orphaned(name, row)) {
        drop.add(key);
      }
    }
    for (const [key, row] of put) {
      if (orphaned(name, row)) {
        put.delete(key);
      }
    }
    table.setQueued(put, drop);
  }

  /** Saves of this session whose `save` still waits for the answer, and the errors the server's refusals gave them. */
  const waiting = new WeakSet<DiffPayload>();
  const refused = new Map<DiffPayload, unknown>();

  /** The last refusal while the outbox was pushed, which a pull right after must not wipe from the status. */
  let refusal: SyncError | null = null;

  /** The server answered (or refused) this save: it no longer waits. */
  function settle(stamped: DiffPayload): void {
    if (!outbox.includes(stamped)) {
      return;
    }
    outbox = outbox.filter((p) => p !== stamped);
    outboxUnpersisted = true;
  }

  /**
   * Pushes the saves in the outbox, oldest first. Stops, false, at the first one the server cannot be reached for, or
   * that waited already and is not judged now (`isUnjudged`); it and the ones behind it stay shown and waiting. One the server answers and refuses is dropped, as an online save
   * is: the reader is told (`refusal`), and the save waiting for it gets the error. With `until`, stops after that save.
   */
  async function flushOutbox(until?: DiffPayload): Promise<boolean> {
    refusal = null;
    while (outbox.length > 0 && !disposed) {
      // already answered, by a sync that ran while it waited
      if (until && !outbox.includes(until)) {
        return true;
      }
      const next = outbox[0];
      if (!next) {
        break;
      }
      try {
        await pushNow(next);
      } catch (error) {
        if (error instanceof UnreachableError) {
          return false;
        }
        // a save made just now tells its screen instead, which still has what was typed
        if (!waiting.has(next) && isUnjudged(error)) {
          return false;
        }
        // whichever flush ran it, the save that is waiting for this answer gets its error
        if (waiting.has(next)) {
          refused.set(next, error);
        }
        refusal = toSyncError(error);
      }
      settle(next);
      showOutbox(namesOf(next));
      setStatus({});
      await persistChanges();
      // a save's own turn ends at that save: the ones saved after it have turns of their own
      if (next === until) {
        return true;
      }
    }
    return outbox.length === 0;
  }

  /**
   * Pushes a stamped save in its turn and applies the answer. Throws when any of it did not land, unless the server
   * could not be reached: then it waits in the outbox and this resolves.
   */
  function push(stamped: DiffPayload): Promise<void> {
    // written down at once, not when its turn comes (a pull that cannot be answered may hold the queue for a while),
    // so a reload while it waits or is in flight does not lose it
    outbox.push(stamped);
    waiting.add(stamped);
    outboxUnpersisted = true;
    const written = persistChanges();
    return enqueue(async () => {
      await written;
      // saves from before go first; while the server is out of reach this one waits behind them
      if (!(await flushOutbox(stamped))) {
        showOutbox(namesOf(stamped));
        setStatus({});
      }
      waiting.delete(stamped);
      if (refused.has(stamped)) {
        const error = refused.get(stamped);
        refused.delete(stamped);
        throw error;
      }
    });
  }

  /** The device knows it is offline: no attempt is made, and none of the client's retry delays are waited. */
  const offline = () => !source.local && !platform.online();

  async function pushNow(stamped: DiffPayload): Promise<void> {
    if (offline()) {
      setStatus({ syncing: false, error: toSyncError(new TypeError("offline")) });
      throw new UnreachableError();
    }
    setStatus({ syncing: true });
    const fromCursor = readFrom();
    let res: DiffResponse;
    let partial: PartialPushError | undefined;
    try {
      res = await source.push(stamped, fromCursor);
    } catch (error) {
      if (!(error instanceof PartialPushError)) {
        const failure = toSyncError(error);
        setStatus({ syncing: false, error: failure });
        throw failure.code === "network"
          ? new UnreachableError(undefined, { cause: error })
          : error;
      }
      // a split push failed midway: the chunks already accepted are applied, the rest stops showing
      partial = error;
      res = error.response;
    }
    // The server echoes rows it accepted (verified on a test account); a row it dropped silently (stale `changed`,
    // reused deleted id) is missing from the echo.
    const dropped: Array<RowRef> = [];
    for (const name of ENTITY_NAMES) {
      dropped.push(...missingFromEcho(stamped, res, name));
    }
    // answered: it leaves the outbox in the same cache write as the rows the answer brings
    settle(stamped);
    await received(res, true, fromCursor);
    if (partial) {
      setStatus({ error: toSyncError(partial) });
      throw partial;
    }
    if (dropped.length > 0) {
      const error = new NotAcceptedError(dropped);
      setStatus({ error: toSyncError(error) });
      throw error;
    }
  }

  const replica: Replica = {
    collections,
    get: (name) => tables[name].rows,
    list: (name) => tables[name].list(),
    status: () => status,
    sync() {
      running ??= enqueue(async () => {
        setStatus({ syncing: true });
        try {
          // the saves made offline go first, so the pull brings back what the server made of them
          await flushOutbox();
          if (offline()) {
            throw new TypeError("offline");
          }
          setStatus({ syncing: true });
          const fromCursor = readFrom();
          await received(await source.pull(fromCursor), false, fromCursor);
          if (refusal) {
            setStatus({ error: refusal });
          }
        } catch (error) {
          setStatus({ syncing: false, error: toSyncError(error) });
          throw error;
        }
      }).finally(() => {
        running = null;
      });
      return running;
    },
    applyRemote(fromCursor, diff) {
      if (disposed || !filled || fromCursor <= 0 || cursor < fromCursor) {
        return false;
      }
      if (diff.serverTimestamp < cursor) {
        return true;
      }
      const prevUnpersisted = new Set(unpersisted);
      const changed = apply(diff);
      // The sending tab already persisted these confirmed collections to shared storage.
      for (const name of changed) {
        if (!prevUnpersisted.has(name)) {
          unpersisted.delete(name);
        }
      }
      cursor = diff.serverTimestamp;
      showOutbox(changed);
      setStatus({ syncing: false, lastSync: Date.now(), error: null });
      return true;
    },
    restoreBackup(file) {
      return enqueue(async () => {
        if (disposed || outbox.length > 0) {
          throw new ZenMoneyRestoreError("account_not_empty");
        }
        const target = await source.pull(0);
        if (disposed || outbox.length > 0) {
          throw new ZenMoneyRestoreError("account_not_empty");
        }
        const changes = prepareRestore(file, target);
        const markers = new Map(target.reminderMarker?.map((row) => [row.id, row]));
        assertNoServiceWrite(
          changes,
          serviceIds(target.reminder ?? [], target.account ?? []),
          markers,
        );
        await received(target, false, 0);
        if (disposed || outbox.length > 0) {
          throw new ZenMoneyRestoreError("account_not_empty");
        }

        const stamped: DiffPayload = {};
        const now = Math.floor(Date.now() / 1000);
        for (const name of ENTITY_NAMES) {
          stamp(stamped, changes, name, now);
        }
        try {
          // Restore needs a server acknowledgement and must never enter the offline outbox.
          await pushNow(stamped);
        } catch {
          throw new ZenMoneyRestoreError("unconfirmed");
        }
        return {
          account: changes.account.length,
          tag: changes.tag.length,
          merchant: changes.merchant.length,
          reminder: changes.reminder.length,
          reminderMarker: changes.reminderMarker.length,
          transaction: changes.transaction.length,
          budget: changes.budget.length,
        };
      });
    },
    async save(changes) {
      assertNoServiceWrite(changes, serviceIdsNow(), tables.reminderMarker.rows);
      assertPlanNotRecorded(changes.transaction ?? []);
      const now = Math.floor(Date.now() / 1000);
      const stamped: DiffPayload = {};
      for (const name of ENTITY_NAMES) {
        stamp(stamped, changes, name, now);
      }
      if (changes.deletion) {
        stamped.deletion = changes.deletion.map((d) => ({ ...d, stamp: now }));
      }

      // The transaction's optimistic state is the save as shown; DB drops it when the push settles, by then replaced
      // by the server's answer, or by the confirmed rows when the push failed.
      const transaction = createTransaction({ autoCommit: false, mutationFn: () => push(stamped) });
      transaction.mutate(() => showSave(stamped));
      // With nothing to show (a deletion of rows the app never saw), DB completes the transaction without its
      // mutation function, so the push runs on its own.
      const empty = transaction.mutations.length === 0;
      await transaction.commit();
      if (empty) {
        await push(stamped);
      }
    },
    load(snapshot) {
      // Outbox-only restore (after a lock upgrade or dropped cache): queue saves for flush without publishing empty
      // collections before the full sync arrives.
      if (snapshot.cursor === 0 && Object.keys(snapshot.collections).length === 0) {
        cursor = 0;
        outbox = [...(snapshot.outbox ?? [])];
        setStatus({});
        return;
      }
      for (const name of ENTITY_NAMES) {
        tables[name].clear();
      }
      apply(snapshot.collections);
      unpersisted.clear();
      cursor = snapshot.cursor;
      outbox = [...(snapshot.outbox ?? [])];
      for (const name of ENTITY_NAMES) {
        tables[name].setQueued(new Map(), new Set());
      }
      if (outbox.length > 0) {
        showOutbox(ENTITY_NAMES);
        setStatus({});
      } else {
        publish(new Set(ENTITY_NAMES));
      }
    },
    restore(pending) {
      const run = queue.then(async () => {
        const snapshot = await pending.catch(() => undefined);
        if (snapshot && !disposed) {
          replica.load(snapshot);
        }
      });
      queue = run.catch(() => {});
      return run;
    },
    snapshot: () => snapshotOf(ENTITY_NAMES),
    attachPersistence(next) {
      return enqueue(async () => {
        persist = disposed ? undefined : next;
        for (const name of ENTITY_NAMES) {
          unpersisted.add(name);
        }
        await persistChanges();
      });
    },
    dispose() {
      disposed = true;
      persist = undefined;
      for (const name of ENTITY_NAMES) {
        tables[name].close();
      }
    },
  };

  /**
   * A planned payment records one transaction. Another client (the MCP tools) may have recorded it since the screen
   * that offers "done" last drew, so a new row tied to a marker that already has a live one is refused, not doubled.
   * One deleted offline is no longer live, though the server has yet to hear of it: undoing that delete records anew.
   */
  function assertPlanNotRecorded(rows: ReadonlyArray<Transaction>) {
    const live = tables.transaction.visible(serviceIdsNow());
    for (const t of rows) {
      const marker = t.reminderMarker;
      if (t.deleted || marker === null || live.get(t.id)?.reminderMarker === marker) {
        continue;
      }
      for (const other of live.values()) {
        if (other.id !== t.id && !other.deleted && other.reminderMarker === marker) {
          throw new Error("The planned payment is already recorded by another transaction");
        }
      }
    }
  }

  function missingFromEcho<K extends EntityName>(
    stamped: Slice<K>,
    res: Slice<K>,
    name: K,
  ): Array<RowRef> {
    const table: Table<Entities[K]> = tables[name];
    const sent = stamped[name];
    if (!sent) {
      return [];
    }
    const echoed = new Set((res[name] ?? []).map((row) => table.key(row)));
    return sent
      .map((row) => table.key(row))
      .flatMap((key) => (!echoed.has(key) ? [{ object: name, key }] : []));
  }

  return replica;
}

/** Deletion row for `save`; the engine stamps it. The id can never be reused afterwards. */
export const deletionRow = (
  object: EntityName,
  id: string,
  user: number,
): Entities["deletion"] => ({
  id,
  object,
  user,
  stamp: 0,
});

// ---- auto-sync ----

export type WakeReason = "focus" | "visible" | "online";

/** What auto-sync needs from the page; injected in tests. */
export interface AutoSyncEnv {
  visible(): boolean;
  /** Calls `wake` when the window gains focus, the page becomes visible or the network returns. Returns the unsubscribe. */
  onWake(wake: (reason?: WakeReason) => void): () => void;
  /** Calls `tick` once after `ms`. Returns the cancel. */
  after?(ms: number, tick: () => void): () => void;
  /** Legacy interval hook kept for callers/tests that inject fixed ticks. */
  every?(ms: number, tick: () => void): () => void;
  /** Current clock in ms; defaults to `Date.now`. */
  now?(): number;
}

/** Base background sync interval while visible and active. */
export const AUTO_SYNC_MS = 120_000;
/** Adaptive backoff steps while consecutive background pulls return no changes: 2m -> 5m -> 10m. */
export const AUTO_SYNC_STEPS_MS: ReadonlyArray<number> = [120_000, 300_000, 600_000];
/** Minimum gap between automatic focus/visibility wake syncs, preventing Alt-Tab/double-event storms. */
export const WAKE_COOLDOWN_MS = 30_000;

export interface AutoSyncOptions {
  /** Backoff steps in ms; defaults to `AUTO_SYNC_STEPS_MS` (or `[intervalMs]` when overridden). */
  readonly stepsMs?: ReadonlyArray<number>;
  /** Cooldown for focus/visibility wakes in ms; defaults to `WAKE_COOLDOWN_MS`. */
  readonly wakeCooldownMs?: number;
  /** Timestamp of the most recent sync (including sibling tabs), to share one poll schedule. */
  readonly lastSyncAt?: () => number;
  /** True when local unsent offline saves are waiting and must bypass wake cooldown. */
  readonly hasPending?: () => boolean;
}

export interface AutoSyncHandle {
  /** Stops all timers and listeners. */
  readonly stop: () => void;
  /** Resets the backoff interval after a local save or remote change. */
  readonly resetBackoff: () => void;
}

/**
 * Syncs on wake (with cooldown on rapid focus/visibility switches, immediate on reconnect or
 * pending outbox) and on an adaptive backoff schedule while visible. `sync` may resolve to `true`
 * when data changed (resetting backoff) or `false`/`void` when idle (stepping backoff up).
 */
export function startAutoSync(
  sync: () => Promise<boolean | void>,
  env: AutoSyncEnv,
  options: number | AutoSyncOptions = {},
): () => void {
  const handle = createAutoSync(sync, env, options);
  return handle.stop;
}

export function createAutoSync(
  sync: () => Promise<boolean | void>,
  env: AutoSyncEnv,
  options: number | AutoSyncOptions = {},
): AutoSyncHandle {
  const opts: AutoSyncOptions = typeof options === "number" ? { stepsMs: [options] } : options;
  const steps = opts.stepsMs && opts.stepsMs.length > 0 ? opts.stepsMs : AUTO_SYNC_STEPS_MS;
  const wakeCooldownMs = opts.wakeCooldownMs ?? WAKE_COOLDOWN_MS;
  const now = () => (env.now ? env.now() : Date.now());
  const lastSyncAt = () => Math.max(localLastSync, opts.lastSyncAt?.() ?? 0);

  let stopped = false;
  let step = 0;
  let resetGen = 0;
  let localLastSync = 0;
  let cancelTimer: (() => void) | undefined;

  const currentDelay = () => steps[step] ?? AUTO_SYNC_MS;

  const schedule = (delayMs = currentDelay()) => {
    cancelTimer?.();
    cancelTimer = undefined;
    if (stopped || !env.after) {
      return;
    }
    cancelTimer = env.after(Math.max(1000, delayMs), onTimer);
  };

  const run = (fromTimer: boolean) => {
    if (!env.visible()) {
      if (fromTimer) {
        schedule();
      }
      return;
    }
    const startReset = resetGen;
    localLastSync = now();
    void sync().then(
      (changed) => {
        localLastSync = now();
        if (changed) {
          step = 0;
        } else if (fromTimer && resetGen === startReset) {
          step = Math.min(step + 1, steps.length - 1);
        }
        if (env.after) {
          schedule();
        }
      },
      () => {
        if (env.after) {
          schedule();
        }
      },
    );
  };

  const onTimer = () => {
    if (!env.visible()) {
      schedule();
      return;
    }
    const elapsed = now() - lastSyncAt();
    const delay = currentDelay();
    if (elapsed < delay && !opts.hasPending?.()) {
      // Another tab or a local save synced recently: wait the remainder instead of polling early.
      schedule(delay - elapsed);
      return;
    }
    run(true);
  };

  const onWake = (reason?: WakeReason) => {
    if (!env.visible()) {
      return;
    }
    const urgent = reason === "online" || Boolean(opts.hasPending?.());
    if (!urgent && lastSyncAt() > 0 && now() - lastSyncAt() < wakeCooldownMs) {
      return;
    }
    step = 0;
    run(false);
  };

  const stopWake = env.onWake(onWake);
  if (env.after) {
    schedule();
  } else if (env.every) {
    cancelTimer = env.every(currentDelay(), () => run(true));
  }

  return {
    stop() {
      stopped = true;
      stopWake();
      cancelTimer?.();
      cancelTimer = undefined;
    },
    resetBackoff() {
      resetGen += 1;
      step = 0;
      localLastSync = now();
      if (env.after) {
        schedule();
      }
    },
  };
}
