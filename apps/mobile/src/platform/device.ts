import { deleteItemAsync, getItem } from "expo-secure-store";

import { db, KEYCHAIN } from "./database.ts";
import type { Cell, Keychain, Rows } from "./storage.ts";

type SqlValue = string | Uint8Array | ArrayBuffer;

const toCell = (value: SqlValue): Cell =>
  typeof value === "string" ? value : ArrayBuffer.isView(value) ? value : new Uint8Array(value);

export const rows: Rows = {
  get(key) {
    const row = db().getFirstSync<{ value: SqlValue }>(
      "SELECT value FROM records WHERE key = ?",
      key,
    );
    return row === null ? undefined : toCell(row.value);
  },
  all: () =>
    db()
      .getAllSync<{ key: string; value: SqlValue }>("SELECT key, value FROM records")
      .map(({ key, value }) => [key, toCell(value)] as const),
  keys: () =>
    db()
      .getAllSync<{ key: string }>("SELECT key FROM records")
      .map(({ key }) => key),
  set: (key, value) =>
    void db().runSync("INSERT OR REPLACE INTO records (key, value) VALUES (?, ?)", key, value),
  delete: (key) => void db().runSync("DELETE FROM records WHERE key = ?", key),
  clear: () => db().execSync("DELETE FROM records"),
  // the accounts and payments of Shortcuts are the reader's data too (src/automation)
  // deleted rows stay readable in the write-ahead file until it is folded into the database
  purge: () =>
    db().execSync(
      `DELETE FROM shortcut_accounts; DELETE FROM shortcut_cards; DELETE FROM shortcut_payments;
       DELETE FROM settings WHERE key = 'automation-enabled';
       PRAGMA wal_checkpoint(TRUNCATE); VACUUM; PRAGMA wal_checkpoint(TRUNCATE)`,
    ),
  transaction: (body) => db().withTransactionSync(body),
};

export const keychain: Keychain = {
  get: (name) => getItem(name, KEYCHAIN),
  delete: (name) => deleteItemAsync(name, KEYCHAIN),
};
