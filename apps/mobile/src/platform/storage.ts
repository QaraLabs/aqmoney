// The phone's `DataStorage`. Sealed records arrive from `DeviceLock` as `Uint8Array` and are stored as BLOBs in the
// SQLCipher database (database.ts); `lock` and `owner` arrive as plain JSON and are stored as TEXT. Earlier versions
// kept `sign-in`, `mirror` and `sync` in two Keychain slots (`a` and `b`) named by the row: those are read once so
// `DeviceLock.protect` takes them over, and deleted afterwards and on `destroy`.
import { guardsOf } from "@aqmoney/core/shared/api/zenmoney/storage.ts";
import type { DataStorage } from "@aqmoney/core/shared/api/zenmoney/storage.ts";

/** Keys that earlier versions stored in two Keychain slots (`a` / `b`). */
const LEGACY_SECRETS: ReadonlyArray<string> = ["sign-in", "mirror", "sync"];
const LEGACY_SLOTS = ["a", "b"] as const;
const slotName = (key: string, slot: string) => `${key}.${slot}`;

export type Cell = string | Uint8Array;

export interface Rows {
  get(key: string): Cell | undefined;
  all(): ReadonlyArray<readonly [key: string, value: Cell]>;
  keys(): ReadonlyArray<string>;
  set(key: string, value: Cell): void;
  delete(key: string): void;
  clear(): void;
  /** The last step of signing out: deletes what Shortcuts left and overwrites on disk what was deleted. */
  purge(): void;
  /** Runs `body` as one transaction: when it throws, nothing it wrote stays. */
  transaction(body: () => void): void;
}

export interface Keychain {
  get(name: string): string | null;
  delete(name: string): Promise<void>;
}

const isLegacySecret = (key: string) => LEGACY_SECRETS.includes(key);

const encode = (record: unknown): Cell => {
  if (ArrayBuffer.isView(record)) {
    return new Uint8Array(record.buffer, record.byteOffset, record.byteLength);
  }
  // a record set to undefined reads back as one that is not there
  return JSON.stringify(record) ?? "null";
};

export function deviceStorage(rows: Rows, keychain: Keychain): DataStorage {
  // oxlint-disable-next-line quality/no-unknown-returns -- `DataStorage` hands out what is stored; its readers parse it
  const parsed = (key: string, row: Cell | undefined): unknown => {
    if (row === undefined) {
      return undefined;
    }
    if (typeof row !== "string") {
      return row;
    }
    // Earlier versions stored bare `"a"` or `"b"` (never valid JSON) to point at a Keychain slot.
    if (isLegacySecret(key) && (row === "a" || row === "b")) {
      const text = keychain.get(slotName(key, row));
      return text === null ? undefined : (JSON.parse(text) as unknown);
    }
    return JSON.parse(row) as unknown;
  };
  const value = (key: string) => parsed(key, rows.get(key));

  /** Deletes every legacy Keychain slot no row still points to. */
  const sweepLegacy = async () => {
    const stale = LEGACY_SECRETS.flatMap((key) => {
      const current = rows.get(key);
      return LEGACY_SLOTS.flatMap((slot) => (current === slot ? [] : [slotName(key, slot)]));
    });
    await Promise.all(stale.map((name) => keychain.delete(name)));
  };

  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const done = last.then(job);
    last = done.catch(() => {});
    return done;
  };

  return {
    keys: async () => rows.keys(),
    read: async (key, schema) => schema.safeParse(value(key)).data,
    readAll: async () => new Map(rows.all().map(([key, row]) => [key, parsed(key, row)])),
    commit: (records, options = {}) =>
      inTurn(async () => {
        const { replace = false, remove = [], guard } = options;
        // no `await` before the end: nothing else can write between the guard's read and the rows
        for (const each of guardsOf(guard)) {
          if (!each.accept(value(each.key))) {
            return false;
          }
        }
        const written = [...records].map(([key, record]): [string, Cell] => [key, encode(record)]);
        const touchedLegacy =
          replace ||
          written.some(([key]) => isLegacySecret(key)) ||
          remove.some((key) => isLegacySecret(key));
        rows.transaction(() => {
          if (replace) {
            rows.clear();
          }
          for (const key of remove) {
            rows.delete(key);
          }
          for (const [key, cell] of written) {
            rows.set(key, cell);
          }
        });
        if (touchedLegacy) {
          await sweepLegacy();
        }
        return true;
      }),
    destroy: () =>
      inTurn(async () => {
        rows.clear();
        await sweepLegacy();
        rows.purge();
      }),
  };
}
