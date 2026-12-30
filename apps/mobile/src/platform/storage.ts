// The phone's `DataStorage`. The copy of the data is in the encrypted SQLite file (database.ts); what signs requests
// is in the Keychain, and the file only says which Keychain item is current. So a Keychain item without its row is
// nothing: iOS keeps the Keychain when an app is deleted, and a new install must not find itself signed in.
import type { DataStorage } from "@aqmoney/core/shared/api/zenmoney/storage.ts";

/** The records that hold tokens (packages/core/src/shared/api/zenmoney/storage.ts). */
export const SECRETS: ReadonlyArray<string> = ["sign-in", "mirror", "sync"];

/** Each secret has two Keychain items. The one the row does not name is written, then the row moves to it. */
const SLOTS = ["a", "b"] as const;
const slotName = (key: string, slot: string) => `${key}.${slot}`;

export interface Rows {
  get(key: string): string | undefined;
  all(): ReadonlyArray<readonly [key: string, value: string]>;
  set(key: string, value: string): void;
  delete(key: string): void;
  clear(): void;
  /** The last step of signing out: deletes what Shortcuts left and overwrites on disk what was deleted. */
  purge(): void;
  /** Runs `body` as one transaction: when it throws, nothing it wrote stays. */
  transaction(body: () => void): void;
}

export interface Keychain {
  get(name: string): string | null;
  set(name: string, value: string): void;
  delete(name: string): Promise<void>;
}

const secret = (key: string) => SECRETS.includes(key);

export function deviceStorage(rows: Rows, keychain: Keychain): DataStorage {
  // oxlint-disable-next-line quality/no-unknown-returns -- `DataStorage` hands out what is stored; its readers parse it
  const parsed = (key: string, row: string | undefined): unknown => {
    if (row === undefined) {
      return undefined;
    }
    const text = secret(key) ? keychain.get(slotName(key, row)) : row;
    return text === null ? undefined : (JSON.parse(text) as unknown);
  };
  const value = (key: string) => parsed(key, rows.get(key));

  /** Deletes the Keychain items no row names. */
  const sweep = async () => {
    const stale = SECRETS.flatMap((key) => {
      const current = rows.get(key);
      return SLOTS.flatMap((slot) => (slot === current ? [] : [slotName(key, slot)]));
    });
    await Promise.all(stale.map((name) => keychain.delete(name)));
  };

  // one at a time: a write that names a slot must not meet an earlier one still deleting it
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const done = last.then(job);
    last = done.catch(() => {});
    return done;
  };

  return {
    read: async (key, schema) => schema.safeParse(value(key)).data,
    readAll: async () => new Map(rows.all().map(([key, row]) => [key, parsed(key, row)])),
    commit: (records, options = {}) =>
      inTurn(async () => {
        const { replace = false, remove = [], guard } = options;
        // no `await` before the end: nothing else can write between the guard's read and the rows
        if (guard && !guard.accept(value(guard.key))) {
          return false;
        }
        let secrets = replace;
        const written = [...records].map(([key, record]): [string, string] => {
          // a record set to undefined reads back as one that is not there
          const text = JSON.stringify(record) ?? "null";
          if (!secret(key)) {
            return [key, text];
          }
          secrets = true;
          const slot = rows.get(key) === SLOTS[0] ? SLOTS[1] : SLOTS[0];
          keychain.set(slotName(key, slot), text);
          return [key, slot];
        });
        rows.transaction(() => {
          if (replace) {
            rows.clear();
          }
          for (const key of remove) {
            rows.delete(key);
          }
          for (const [key, row] of written) {
            rows.set(key, row);
          }
        });
        if (secrets) {
          await sweep();
        }
        return true;
      }),
    destroy: () =>
      inTurn(async () => {
        rows.clear();
        await sweep();
        rows.purge();
      }),
  };
}
