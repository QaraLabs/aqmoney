// An account's documents, in memory where the account is open. They are read once from its sealed entries (vault/).
// A transaction that wrote something is kept as one more entry before anyone sees its result; when another device's
// entry came first, it undoes itself, takes that one in and runs again on the newer state.
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

/** The space of the shared dictionaries: instrument, country, company. */
export const shared = 0;

/** A document as plain JSON. */
// oxlint-disable-next-line quality/no-unsafe-dictionary-type -- the store does not know the entity schemas
export type Row = { readonly [key: string]: unknown };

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
  readonly row: Row;
}

/** What one transaction did to an account. An entry of the vault holds one, and a full copy is one from nothing. */
export interface Change {
  readonly put: ReadonlyArray<readonly [kind: string, id: string, row: Row]>;
  readonly remove: ReadonlyArray<readonly [kind: string, id: string]>;
  readonly tombstones: ReadonlyArray<Tombstone>;
}

/** The change could not be kept: no network, a refusal, a full disk. Nothing of the transaction stays. */
export class KeepFailed extends Schema.TaggedError<KeepFailed>()("KeepFailed", {
  cause: Schema.Defect(),
}) {
  override get message(): string {
    return "The change could not be kept";
  }
}

/** Where the changes of an open account go. */
export interface Keeper {
  /** Keeps a change as the account's next entry; false when another device's entry took its place. */
  readonly keep: (change: Change) => Effect.Effect<boolean, KeepFailed>;
  /** Takes into the book what others kept meanwhile. */
  readonly catchUp: Effect.Effect<void, KeepFailed>;
}

interface Held {
  readonly row: Row;
  readonly changed: number;
  /** The book's revision that last wrote it. */
  readonly at: number;
}

const changedOf = (row: Row): number => (typeof row["changed"] === "number" ? row["changed"] : 0);

const keyOf = (kind: string, id: string) => `${kind}\0${id}`;

const restore = <V>(map: Map<string, V>, key: string, before: V | undefined) => {
  if (before === undefined) {
    map.delete(key);
  } else {
    map.set(key, before);
  }
};

/** An open account: its documents and tombstones, and the shared dictionaries. */
export class Book {
  private readonly own = new Map<string, Map<string, Held>>();
  private readonly dictionary = new Map<string, Map<string, Held>>();
  private readonly buried = new Map<string, Tombstone & { readonly at: number }>();
  /** Documents that left without a tombstone, and the revision they left at: a reader that has one must drop it. */
  private readonly vanished = new Map<string, readonly [kind: string, id: string, at: number]>();
  /**
   * One transaction, or one look for others' entries, at a time. A reader takes its turn too: what an open transaction
   * wrote may still be undone.
   */
  readonly turn = Semaphore.makeUnsafe(1);
  /** Undoes the open transaction, last write first. */
  private readonly log: Array<() => void> = [];
  /** What the open transaction touched. */
  private readonly touched = new Map<string, readonly [kind: string, id: string]>();
  private readonly buriedNow = new Map<string, Tombstone>();
  /** Counts what was taken in, in this process only: what a reader of `changedSince` is up to date with. */
  private settled = 0;

  get revision(): number {
    return this.settled + (this.log.length > 0 ? 1 : 0);
  }

  kind(space: number, kind: string): ReadonlyMap<string, Held> {
    return this.kinds(space).get(kind) ?? new Map<string, Held>();
  }

  kinds(space: number): ReadonlyMap<string, ReadonlyMap<string, Held>> {
    return space === shared ? this.dictionary : this.own;
  }

  tombstone(object: string, id: string): Tombstone | undefined {
    return this.buried.get(keyOf(object, id));
  }

  /** What was deleted after `since`, with a tombstone or without. */
  deletedSince(since: number): Array<Tombstone> {
    const gone: Array<Tombstone> = [];
    for (const { at, ...tombstone } of this.buried.values()) {
      if (at > since) {
        gone.push(tombstone);
      }
    }
    for (const [object, id, at] of this.vanished.values()) {
      if (at > since && !this.buried.has(keyOf(object, id))) {
        gone.push({ object, id, stamp: 0 });
      }
    }
    return gone;
  }

  /** Takes an entry in, or a full copy of the account. */
  apply(change: Change, full = false): void {
    this.outsideTransaction();
    this.settled += 1;
    if (full) {
      for (const [kind, rows] of this.own) {
        for (const id of rows.keys()) {
          this.vanished.set(keyOf(kind, id), [kind, id, this.settled]);
        }
      }
      this.own.clear();
    }
    for (const [kind, id] of change.remove) {
      this.own.get(kind)?.delete(id);
      this.vanished.set(keyOf(kind, id), [kind, id, this.settled]);
    }
    for (const tombstone of change.tombstones) {
      this.buried.set(keyOf(tombstone.object, tombstone.id), { ...tombstone, at: this.settled });
    }
    for (const [kind, id, row] of change.put) {
      this.rowsOf(this.own, kind).set(id, { row, changed: changedOf(row), at: this.settled });
      this.vanished.delete(keyOf(kind, id));
    }
  }

  /** Replaces the shared dictionaries. A row that did not change keeps its place. */
  setDictionary(rows: ReadonlyArray<readonly [kind: string, id: string, row: Row]>): void {
    this.outsideTransaction();
    this.settled += 1;
    for (const [kind, id, row] of rows) {
      const held = this.dictionary.get(kind)?.get(id);
      if (held === undefined || JSON.stringify(held.row) !== JSON.stringify(row)) {
        this.rowsOf(this.dictionary, kind).set(id, {
          row,
          changed: changedOf(row),
          at: this.settled,
        });
      }
    }
  }

  /** The whole account as one change from nothing. */
  copy(): Change {
    return {
      put: [...this.own].flatMap(([kind, rows]) =>
        [...rows].map(([id, { row }]) => [kind, id, row] as const),
      ),
      remove: [],
      tombstones: [...this.buried.values()].map(({ object, id, stamp }) => ({ object, id, stamp })),
    };
  }

  /** Forgets everything. */
  clear(): void {
    for (const held of [this.own, this.dictionary, this.buried, this.vanished]) {
      held.clear();
    }
  }

  /** An undo would take what is written beside a transaction along. */
  private outsideTransaction(): void {
    if (this.log.length > 0) {
      throw new Error("A transaction is open");
    }
  }

  // The open transaction.

  write(kind: string, id: string, held: { readonly row: Row; readonly changed: number } | null) {
    const key = keyOf(kind, id);
    const rows = this.rowsOf(this.own, kind);
    const before = rows.get(id);
    const gone = this.vanished.get(key);
    const touched = this.touched.get(key);
    this.log.push(() => {
      restore(rows, id, before);
      restore(this.vanished, key, gone);
      restore(this.touched, key, touched);
    });
    this.touched.set(key, [kind, id]);
    if (held === null) {
      rows.delete(id);
      this.vanished.set(key, [kind, id, this.settled + 1]);
    } else {
      rows.set(id, { ...held, at: this.settled + 1 });
      this.vanished.delete(key);
    }
  }

  bury(tombstone: Tombstone) {
    const key = keyOf(tombstone.object, tombstone.id);
    const before = this.buried.get(key);
    const now = this.buriedNow.get(key);
    this.log.push(() => {
      restore(this.buried, key, before);
      restore(this.buriedNow, key, now);
    });
    this.buriedNow.set(key, tombstone);
    this.buried.set(key, { ...tombstone, at: this.settled + 1 });
  }

  mark(): number {
    return this.log.length;
  }

  /** Undoes what was written since `mark`. */
  undo(mark: number): void {
    while (this.log.length > mark) {
      this.log.pop()?.();
    }
  }

  /** What the open transaction did so far; undefined for nothing. */
  pending(): Change | undefined {
    if (this.log.length === 0) {
      return undefined;
    }
    const put: Array<readonly [string, string, Row]> = [];
    const remove: Array<readonly [string, string]> = [];
    for (const [kind, id] of this.touched.values()) {
      const held = this.own.get(kind)?.get(id);
      if (held === undefined) {
        remove.push([kind, id]);
      } else {
        put.push([kind, id, held.row]);
      }
    }
    return { put, remove, tombstones: [...this.buriedNow.values()] };
  }

  /** The open transaction was kept. */
  settle(): void {
    if (this.log.length > 0) {
      this.settled += 1;
    }
    this.log.length = 0;
    this.touched.clear();
    this.buriedNow.clear();
  }

  private rowsOf(from: Map<string, Map<string, Held>>, kind: string): Map<string, Held> {
    const rows = from.get(kind) ?? new Map<string, Held>();
    from.set(kind, rows);
    return rows;
  }
}

/**
 * The entity document store: JSON documents by (space, kind, id) and the tombstones of deleted ones. It knows nothing
 * of what a document means. An open account is one space, whose number only its own documents know, beside `shared`.
 */
export class Documents extends Context.Service<
  Documents,
  {
    readonly get: (space: number, kind: string, id: string) => Effect.Effect<Row | undefined>;
    readonly exists: (space: number, kind: string, id: string) => Effect.Effect<boolean>;
    /** Inserts or replaces a document. `changed` is the time the document itself carries. */
    readonly put: (
      space: number,
      kind: string,
      id: string,
      changed: number,
      row: Row,
    ) => Effect.Effect<void>;
    readonly remove: (space: number, kind: string, id: string) => Effect.Effect<void>;
    /** How many documents of these kinds a space holds. */
    readonly count: (space: number, kinds: ReadonlyArray<string>) => Effect.Effect<number>;
    /** Every document of these kinds a space holds. */
    readonly ofKinds: (
      space: number,
      kinds: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<Stored>>;
    /** The documents of a kind whose string property `field` is one of `values`. */
    readonly byField: (
      space: number,
      kind: string,
      field: string,
      values: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<Row>>;
    /** The documents of a kind whose `date` (YYYY-MM-DD) lies in [from, to]; a bound left out is open. */
    readonly dated: (
      space: number,
      kind: string,
      from: string | undefined,
      to: string | undefined,
    ) => Effect.Effect<ReadonlyArray<Row>>;
    /** The documents of a kind whose `tag` list holds one of `tags`. */
    readonly withAnyTag: (
      space: number,
      kind: string,
      tags: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<Row>>;
    /** The documents of a kind with the account on either side. */
    readonly onAccount: (
      space: number,
      kind: string,
      account: string,
    ) => Effect.Effect<ReadonlyArray<Row>>;
    /** What a reader that asks now is up to date with: the `since` of its next question. */
    readonly cursor: Effect.Effect<number>;
    /** The space's and the shared documents written after `since`, and every one of the `forced` kinds. */
    readonly changedSince: (
      space: number,
      since: number,
      forced: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<Stored>>;
    /** Records that an object was deleted; a second deletion of the same id moves its stamp. */
    readonly tombstone: (
      space: number,
      object: string,
      id: string,
      stamp: number,
    ) => Effect.Effect<void>;
    readonly tombstoned: (space: number, object: string, id: string) => Effect.Effect<boolean>;
    /** What was deleted after `since`; the `stamp` is 0 for what left without a tombstone. */
    readonly tombstonesSince: (
      space: number,
      since: number,
    ) => Effect.Effect<ReadonlyArray<Tombstone>>;
    /**
     * Runs the effect atomically: everything it wrote is undone when it fails, and kept as one entry when it does
     * not. It may run more than once, so it reads what it bases its writes on inside. One inside another joins it.
     */
    readonly transaction: <A, E, R>(
      effect: Effect.Effect<A, E, R>,
    ) => Effect.Effect<A, E | KeepFailed, R>;
  }
>()("aqmoney/engine/sync/Documents") {}

/** The book whose transaction the running effect is in. */
const Inside = Context.Reference<Book | undefined>("aqmoney/engine/sync/Documents/Inside", {
  defaultValue: () => undefined,
});

/** Another device can come first a few times in a row, not this many. */
const maxTries = 8;

const nothing: Change = { put: [], remove: [], tombstones: [] };

const includes = (values: ReadonlyArray<string>, value: unknown) =>
  typeof value === "string" && values.includes(value);

/** With `always` a transaction that wrote nothing is given to the keeper too. */
export const make = (book: Book, keeper: Keeper, always = false): Documents["Service"] => {
  const find = (space: number, kind: string, wanted: (row: Row) => boolean) =>
    Effect.sync(() => {
      const found: Array<Row> = [];
      for (const { row } of book.kind(space, kind).values()) {
        if (wanted(row)) {
          found.push(row);
        }
      }
      return found;
    });

  const stored = (space: number, wanted: (kind: string, held: Held) => boolean) =>
    Effect.sync(() => {
      const found: Array<Stored> = [];
      for (const [kind, rows] of book.kinds(space)) {
        for (const [id, held] of rows) {
          if (wanted(kind, held)) {
            found.push({ kind, id, changed: held.changed, row: held.row });
          }
        }
      }
      return found;
    });

  /** A write outside a transaction would never be kept. */
  const write = (space: number, work: () => void) =>
    Effect.flatMap(Inside, (inside) =>
      inside === book && space !== shared
        ? Effect.sync(work)
        : Effect.die(new Error("A document was written outside a transaction")),
    );

  const undoOnFailure = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.suspend(() => {
      const mark = book.mark();
      return Effect.onExit(effect, (exit) =>
        Effect.sync(() => {
          if (Exit.isFailure(exit)) {
            book.undo(mark);
          }
        }),
      );
    });

  /** The effect's value once what it wrote is kept; undefined when another device's entry came first. */
  const attempt = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    undoOnFailure(
      Effect.gen(function* () {
        const value = yield* Effect.provideService(effect, Inside, book);
        const change = book.pending() ?? (always ? nothing : undefined);
        if (change === undefined) {
          return { value };
        }
        return yield* Effect.uninterruptible(
          Effect.map(keeper.keep(change), (kept) => {
            if (!kept) {
              book.undo(0);
              return undefined;
            }
            book.settle();
            return { value };
          }),
        );
      }),
    );

  const run = <A, E, R>(
    effect: Effect.Effect<A, E, R>,
    tries: number,
  ): Effect.Effect<A, E | KeepFailed, R> =>
    Effect.flatMap(attempt(effect), (done) => {
      if (done !== undefined) {
        return Effect.succeed(done.value);
      }
      return tries >= maxTries
        ? Effect.fail(new KeepFailed({ cause: new Error("Other devices kept coming first") }))
        : Effect.andThen(keeper.catchUp, run(effect, tries + 1));
    });

  return Documents.of({
    get: (space, kind, id) => Effect.sync(() => book.kind(space, kind).get(id)?.row),
    exists: (space, kind, id) => Effect.sync(() => book.kind(space, kind).has(id)),
    put: (space, kind, id, changed, row) =>
      write(space, () => book.write(kind, id, { row, changed })),
    remove: (space, kind, id) => write(space, () => book.write(kind, id, null)),
    count: (space, kinds) =>
      Effect.sync(() => kinds.reduce((sum, kind) => sum + book.kind(space, kind).size, 0)),
    ofKinds: (space, kinds) => stored(space, (kind) => kinds.includes(kind)),
    byField: (space, kind, field, values) =>
      find(space, kind, (row) => includes(values, row[field])),
    dated: (space, kind, from = "", to = "9999-12-31") =>
      find(space, kind, ({ date }) => typeof date === "string" && date >= from && date <= to),
    withAnyTag: (space, kind, tags) =>
      find(
        space,
        kind,
        ({ tag }) => Array.isArray(tag) && tag.some((item) => includes(tags, item)),
      ),
    onAccount: (space, kind, account) =>
      find(
        space,
        kind,
        ({ incomeAccount, outcomeAccount }) =>
          incomeAccount === account || outcomeAccount === account,
      ),
    cursor: Effect.sync(() => book.revision),
    changedSince: (space, since, forced) =>
      Effect.zipWith(
        stored(space, (kind, held) => held.at > since || forced.includes(kind)),
        stored(shared, (kind, held) => held.at > since || forced.includes(kind)),
        (own, dictionaries) => [...own, ...dictionaries],
      ),
    tombstone: (space, object, id, stamp) => write(space, () => book.bury({ object, id, stamp })),
    tombstoned: (_space, object, id) => Effect.sync(() => book.tombstone(object, id) !== undefined),
    tombstonesSince: (_space, since) => Effect.sync(() => book.deletedSince(since)),
    transaction: (effect) =>
      Effect.flatMap(Inside, (inside) =>
        inside === book ? undoOnFailure(effect) : book.turn.withPermit(run(effect, 1)),
      ),
  });
};

export const layer = (book: Book, keeper: Keeper) =>
  Layer.sync(Documents, () => make(book, keeper));

/** Keeps nothing beyond this process: the tests, and an account that is being put together. */
export const inMemory: Keeper = { keep: () => Effect.succeed(true), catchUp: Effect.void };
