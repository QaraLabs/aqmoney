// What the reader tries and marks in the app is as private as their data: it is kept sealed beside it (LocalData), not
// in localStorage. It answers at once like localStorage: read whole when the data opens, and written behind.
export const PRIVATE_KEYS = [
  "qaramoney-projection",
  "qaramoney-events",
  "qaramoney-subscriptions",
  // what this device and the server last agreed on, those values included (shared/settings-sync)
  "qaramoney-sync-base",
] as const;

export type Notes = ReadonlyMap<string, string>;
type Save = (key: string, value: string | null) => void;

const values = new Map<string, string>();
let save: Save | undefined;

export const privateStorage = {
  getItem: (key: string): string | null => values.get(key) ?? null,
  setItem(key: string, value: string): void {
    values.set(key, value);
    save?.(key, value);
  },
  removeItem(key: string): void {
    values.delete(key);
    save?.(key, null);
  },
};

/** The open account's, or (no `write`) nobody's: nothing is kept then. */
export function openPrivateStorage(notes: Notes = new Map(), write?: Save): void {
  values.clear();
  for (const [key, value] of notes) {
    values.set(key, value);
  }
  save = write;
}

/** Reads what earlier versions kept in localStorage without removing it until sealed writes succeed. */
export function readEarlierNotes(): Notes {
  const notes = new Map<string, string>();
  for (const key of PRIVATE_KEYS) {
    try {
      const value = localStorage.getItem(key);
      if (value !== null) {
        notes.set(key, value);
      }
    } catch {
      // blocked storage kept nothing
    }
  }
  return notes;
}

/** Removes earlier plaintext notes from localStorage after they have been sealed or signed out. */
export function clearEarlierNotes(keys: Iterable<string> = PRIVATE_KEYS): void {
  for (const key of keys) {
    try {
      localStorage.removeItem(key);
    } catch {
      // blocked storage kept nothing
    }
  }
}
