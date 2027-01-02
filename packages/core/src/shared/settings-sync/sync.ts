// The app's settings across devices: one JSON value per setting on the AqMoney server, the last change winning. What
// this device and the server last agreed on (`base`) tells a change made here from one made elsewhere, also after a
// time offline or with the app closed. A setting without a base (a new sign-in) takes the server's value.

export interface SyncItem {
  readonly key: string;
  /** The value here, as JSON; undefined when it was never chosen on this device. */
  read(): string | undefined;
  /** Takes another device's value; one that does not fit this version of the app is ignored. */
  adopt(value: unknown): void;
  /** What an unchosen setting means, as JSON, for one that is stored only when it differs (the theme). */
  readonly fallback?: string;
  /** False while there is nothing to read or keep it in, such as before an account opens; it then waits. */
  ready?(): boolean;
  /** Calls `changed` whenever the value here changes; returns the unsubscribe. */
  watch(changed: () => void): () => void;
}

export interface PreferencesApi {
  preferences(): Promise<Record<string, string>>;
  savePreferences(values: Record<string, string>): Promise<void>;
}

export type Base = Record<string, string>;

/**
 * One round with the server; returns the new base, or null if `current()` became false while waiting on the network.
 * Throws, changing no base, when the server does.
 */
export function syncItems(
  api: PreferencesApi,
  items: ReadonlyArray<SyncItem>,
  base: Base,
): Promise<Base>;
export function syncItems(
  api: PreferencesApi,
  items: ReadonlyArray<SyncItem>,
  base: Base,
  current: () => boolean,
): Promise<Base | null>;
export async function syncItems(
  api: PreferencesApi,
  items: ReadonlyArray<SyncItem>,
  base: Base,
  current: () => boolean = () => true,
): Promise<Base | null> {
  if (!current()) {
    return null;
  }
  const remote = await api.preferences();
  if (!current()) {
    return null;
  }
  const next: Base = {};
  const push: Base = {};
  for (const item of items) {
    const { key } = item;
    if (item.ready && !item.ready()) {
      if (base[key] !== undefined) {
        next[key] = base[key];
      }
      continue;
    }
    const local = item.read() ?? (key in base ? item.fallback : undefined);
    const theirs = remote[key];
    const changedHere = key in base && local !== base[key];
    if (local !== undefined && (changedHere || theirs === undefined)) {
      push[key] = next[key] = local;
    } else if (theirs !== undefined) {
      // only a value that moved there: adopting the same one again would sync forever
      if (theirs !== base[key] && theirs !== local) {
        adoptJson(item, theirs);
      }
      next[key] = theirs;
    }
  }
  if (Object.keys(push).length > 0) {
    if (!current()) {
      return null;
    }
    await api.savePreferences(push);
    if (!current()) {
      return null;
    }
  }
  return next;
}

function adoptJson(item: SyncItem, json: string): void {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    // not written by this app
    return;
  }
  item.adopt(value);
}
