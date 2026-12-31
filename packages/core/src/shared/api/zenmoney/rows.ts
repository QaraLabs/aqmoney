// The rows of the open session's collections, as screens read them. One list per collection, whoever reads it: a live
// query of its own in every component filtered and sorted the whole ledger again for each, which on a phone took the
// better part of a second at a time.
import type { Collection } from "@tanstack/react-db";
import { createContext, use, useEffect, useRef, useSyncExternalStore } from "react";

import { shared } from "#/lib/shared.ts";

import type { Collections } from "./replica.ts";
import { useCollections } from "./session.ts";

/** A collection as a store: its rows as one array until any of them changes, saves not yet answered included. */
export class Rows<T extends object> {
  readonly #collection: Collection<T, string>;
  readonly #readers = new Set<() => void>();
  #list: ReadonlyArray<T> | undefined;

  constructor(collection: Collection<T, string>) {
    this.#collection = collection;
    const changed = () => {
      this.#list = undefined;
      for (const reader of this.#readers) {
        reader();
      }
    };
    // for as long as the collection lives; signing out empties it, and this with it
    collection.subscribeChanges(changed, { includeInitialState: false });
    collection.on("status:change", changed);
  }

  readonly subscribe = (reader: () => void) => {
    this.#readers.add(reader);
    return () => {
      this.#readers.delete(reader);
    };
  };

  /** In the collection's order; undefined until the cache or the first sync has filled it. */
  readonly all = (): ReadonlyArray<T> | undefined => {
    if (!this.#collection.isReady()) {
      return undefined;
    }
    this.#list ??= [...this.#collection.values()];
    return this.#list;
  };

  readonly one = (id: string): T | undefined => this.#collection.get(id);
}

const rowsOf = shared((collections: Collections) => ({
  account: new Rows(collections.account),
  budget: new Rows(collections.budget),
  company: new Rows(collections.company),
  instrument: new Rows(collections.instrument),
  merchant: new Rows(collections.merchant),
  reminder: new Rows(collections.reminder),
  reminderMarker: new Rows(collections.reminderMarker),
  tag: new Rows(collections.tag),
  transaction: new Rows(collections.transaction),
  user: new Rows(collections.user),
}));

type AllRows = ReturnType<typeof rowsOf>;

const never = () => () => {};
const nothing = () => undefined;

/**
 * True around a screen nobody is looking at: it keeps the rows it has, and reads the new ones once it is looked at
 * again. Else a save waits until such a screen has worked out all its figures anew.
 */
export const RowsHeld = createContext(false);

/** The rows `of` picks; undefined while no session is open or its data is not there yet. */
export function useRows<T extends object>(
  of: (all: AllRows) => Rows<T>,
): ReadonlyArray<T> | undefined {
  const collections = useCollections();
  const rows = collections && of(rowsOf(collections));
  const held = use(RowsHeld);
  const kept = useRef<ReadonlyArray<T> | undefined>(undefined);
  const shown = useSyncExternalStore(
    held ? never : (rows?.subscribe ?? never),
    // rows not there yet are not kept, but looked for
    held ? () => kept.current ?? rows?.all() : (rows?.all ?? nothing),
  );
  useEffect(() => {
    kept.current = shown;
  }, [shown]);
  return shown;
}

/** One row by its id. Without an id there is none to wait for. */
export function useRow<T extends object>(of: (all: AllRows) => Rows<T>, id: string | undefined) {
  const collections = useCollections();
  const rows = collections && of(rowsOf(collections));
  const ready = useSyncExternalStore(rows?.subscribe ?? never, () => rows?.all() !== undefined);
  const data = useSyncExternalStore(rows?.subscribe ?? never, () =>
    ready && id !== undefined ? rows?.one(id) : undefined,
  );
  return { data, isPending: id !== undefined && !ready };
}

/** Rows as the entity hooks return them. */
export const rowsResult = <T>(data: T | undefined) => ({ data, isPending: data === undefined });
