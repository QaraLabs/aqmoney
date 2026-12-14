// The app's settings across devices: one JSON value per setting on the AqMoney server, the last change winning. What
// this device and the server last agreed on (`base`) tells a change made here from one made elsewhere, also after a
// time offline or with the app closed. A setting without a base (a new sign-in) takes the server's value.

export interface SyncItem {
  readonly key: string;
  /** The value here; undefined when it was never chosen on this device. */
  read(): unknown;
  /** Takes another device's value; one that does not fit this version of the app is ignored. */
  adopt(value: unknown): void;
  /** What an unchosen setting means, for one that is stored only when it differs (the theme). */
  readonly fallback?: unknown;
  /** Calls `changed` whenever the value here changes; returns the unsubscribe. */
  watch(changed: () => void): () => void;
}

export interface PreferencesApi {
  preferences(): Promise<Record<string, string>>;
  savePreferences(values: Record<string, string>): Promise<void>;
}

export type Base = Record<string, string>;

/** One round with the server; returns the new base. Throws, changing no base, when the server does. */
export async function syncItems(
  api: PreferencesApi,
  items: readonly SyncItem[],
  base: Base,
): Promise<Base> {
  const remote = await api.preferences();
  const next: Base = {};
  const push: Base = {};
  for (const item of items) {
    const { key } = item;
    const value = item.read() ?? (key in base ? item.fallback : undefined);
    const local = value === undefined ? undefined : JSON.stringify(value);
    const theirs = remote[key];
    const changedHere = key in base && local !== base[key];
    if (local !== undefined && (changedHere || theirs === undefined)) {
      push[key] = next[key] = local;
    } else if (theirs !== undefined) {
      // only a value that moved there: adopting the same one again would sync forever
      if (theirs !== base[key] && theirs !== local) item.adopt(parse(theirs));
      next[key] = theirs;
    }
  }
  if (Object.keys(push).length > 0) await api.savePreferences(push);
  return next;
}

function parse(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
}
