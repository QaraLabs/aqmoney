import { randomUUID } from "expo-crypto";
import { AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY, getItem, setItem } from "expo-secure-store";
import type { SecureStoreOptions } from "expo-secure-store";
import { deleteDatabaseSync, openDatabaseSync } from "expo-sqlite";
import type { SQLiteDatabase } from "expo-sqlite";

// One SQLite file holds everything the app keeps: the copy of the data and the settings. SQLCipher encrypts it with a
// key that is in this device's Keychain and nowhere else, so a backup of the phone holds only a file nobody can read.
// The two shortcut tables are also read and written by shortcuts/PaymentsModule.swift, while the app may be closed.
const NAME = "aqmoney.db";
const KEY = "database-key";

/** Readable once the phone was unlocked after a restart, so a launch in the background can open the file. */
export const KEYCHAIN: SecureStoreOptions = {
  keychainService: "app.aqmoney",
  keychainAccessible: AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

const open = (key: string): SQLiteDatabase => {
  const db = openDatabaseSync(NAME);
  try {
    // the key is our own UUID, so it holds nothing to escape
    db.execSync(`PRAGMA key = '${key}'`);
    // fails here when the file was written with another key
    db.execSync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS records (key TEXT PRIMARY KEY NOT NULL, value BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS shortcut_accounts (id TEXT PRIMARY KEY NOT NULL, label TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS shortcut_cards (
      card_key TEXT PRIMARY KEY NOT NULL, label TEXT NOT NULL, account TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS shortcut_payments (
      id TEXT PRIMARY KEY NOT NULL, account TEXT NOT NULL, payload TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'new', stands_for TEXT
    );
  `);
  } catch (error) {
    // an open file cannot be deleted
    db.closeSync();
    throw error;
  }
  return db;
};

/**
 * Not this key's file: restored from another phone's backup, or damaged. Any other failure, as a full disk, may pass,
 * and the file may hold unsent saves.
 */
const unreadable = (error: unknown) => /file is not a database/i.test(String(error));

function connect(): SQLiteDatabase {
  // throws while the Keychain is locked, so a key that cannot be read yet is never taken for a missing one
  const stored = getItem(KEY, KEYCHAIN);
  if (stored !== null) {
    try {
      return open(stored);
    } catch (error) {
      if (!unreadable(error)) {
        throw error;
      }
      deleteDatabaseSync(NAME);
    }
  }
  const key = randomUUID();
  setItem(KEY, key, KEYCHAIN);
  try {
    return open(key);
  } catch (error) {
    // a file with no key left for it
    if (!unreadable(error)) {
      throw error;
    }
    deleteDatabaseSync(NAME);
    return open(key);
  }
}

let database: SQLiteDatabase | undefined;

export const db = (): SQLiteDatabase => (database ??= connect());
