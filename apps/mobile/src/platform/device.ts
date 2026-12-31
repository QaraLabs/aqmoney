import { deleteItemAsync, getItem, setItem } from "expo-secure-store";

import { db, KEYCHAIN } from "./database.ts";
import type { Keychain, Rows } from "./storage.ts";

export const rows: Rows = {
  get: (key) =>
    db().getFirstSync<{ value: string }>("SELECT value FROM records WHERE key = ?", key)?.value,
  all: () =>
    db()
      .getAllSync<{ key: string; value: string }>("SELECT key, value FROM records")
      .map(({ key, value }) => [key, value] as const),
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
  set: (name, value) => setItem(name, value, KEYCHAIN),
  delete: (name) => deleteItemAsync(name, KEYCHAIN),
};
