import { db } from "./database.ts";

// packages/core keeps the settings through the browser's `localStorage`. Here it is a table in the encrypted file,
// read once at start.

export function deviceLocalStorage(): Storage {
  const values = new Map(
    db()
      .getAllSync<{ key: string; value: string }>("SELECT key, value FROM settings")
      .map(({ key, value }) => [key, value]),
  );
  return {
    get length() {
      return values.size;
    },
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem(key, value) {
      values.set(key, value);
      db().runSync("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", key, value);
    },
    removeItem(key) {
      values.delete(key);
      db().runSync("DELETE FROM settings WHERE key = ?", key);
    },
    clear() {
      values.clear();
      db().execSync("DELETE FROM settings");
    },
  };
}

/** Lasts as long as this run of the app: a sign-in waiting for its answer. */
export function memoryLocalStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
    clear: () => values.clear(),
  };
}
