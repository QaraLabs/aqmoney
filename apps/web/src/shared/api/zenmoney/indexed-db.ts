// The browser's `DataStorage`: one IndexedDB database (`qaramoney-data`). Anyone who can open this browser profile can
// read it, as with any site's storage, so what comes here is sealed by the app's lock (core's shared/lock).
import { guardsOf } from "@aqmoney/core/shared/api/zenmoney/storage.ts";
import type { DataStorage } from "@aqmoney/core/shared/api/zenmoney/storage.ts";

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
export async function deleteEncryptedVault() {
  try {
    await deleteDatabase("qaramoney");
  } catch {
    // nothing reads it any more, so one that stays does no harm
  }
}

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
    keys: () =>
      transact(
        "readonly",
        (store) => {
          const keys = store.getAllKeys();
          return () => keys.result.filter((key) => typeof key === "string");
        },
        () => [],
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
      const guards = guardsOf(options.guard);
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
            if (guards.length > 0) {
              let remaining = guards.length;
              for (const guard of guards) {
                const req = store.get(guard.key);
                req.onsuccess = () => {
                  if (refused) {
                    return;
                  }
                  if (!guard.accept(req.result)) {
                    refused = true;
                    tx.abort();
                    return;
                  }
                  remaining -= 1;
                  if (remaining === 0) {
                    write();
                  }
                };
              }
            } else {
              write();
            }
            return () => undefined;
          },
          // Create the database only when every guard accepts absence (e.g. first lock/sign-in), never after sign-out.
          () => {
            refused = true;
          },
          guards.every((guard) => guard.accept(undefined)),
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
