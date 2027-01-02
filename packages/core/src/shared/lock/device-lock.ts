// The lock of the app on this device. Everything the app keeps here is sealed with a random key, and that key is kept
// only sealed: by what the reader opens the app with, which is this device's Face ID, Touch ID or Windows Hello, a password
// they chose for it, or both. Neither the password nor the key leaves the device, so nobody can reset it: whoever can open
// it no more erases the copy on this device and signs in again. While the app is locked the key is not in memory either.
import {
  fromBase64,
  primitives,
  randomBytes,
  toBase64,
  utf8,
} from "@aqmoney/engine/vault/primitives.ts";
import type { Bytes } from "@aqmoney/engine/vault/primitives.ts";
import { derive, open, openJson, seal, sealJson } from "@aqmoney/engine/vault/seal.ts";
import { z } from "zod/mini";

import {
  COLLECTION_USER,
  ENTRY,
  guardsOf,
  isOutboxKey,
  LocalData,
  noteKey,
  OWNER,
  SIGN_IN,
  SIGN_INS,
  signInSchema,
} from "#/shared/api/zenmoney/storage.ts";
import type { DataStorage, EarlierAccount, Guard } from "#/shared/api/zenmoney/storage.ts";
import type { Notes } from "./private-storage.ts";

/** A secret that a face or a finger gives back. `kept` is what to ask for it with: it is stored, and is no secret itself. */
export interface Enrolled {
  readonly kept: unknown;
  readonly secret: Bytes;
}

/** A secret of the device that only its owner's face or finger gives back. */
export interface Biometrics {
  available(): Promise<boolean>;
  /** Makes the secret. */
  enrol(): Promise<Enrolled>;
  /** Shows the system's own prompt. Undefined when the reader turned it away, or the device no longer has the secret. */
  ask(kept: unknown): Promise<Bytes | undefined>;
  forget(kept: unknown): Promise<void>;
}

/**
 * - `none`: the app keeps nothing here.
 * - `unprotected`: an earlier version kept data here without a lock.
 * - `locked`: what is here opens with a face, a finger or the password.
 * - `open`: this run of the app has the key.
 */
export type LockState = "none" | "unprotected" | "locked" | "open";

/** Something was read or written while the app is locked. */
export class LockedError extends Error {
  constructor() {
    super("The app is locked");
    this.name = "LockedError";
  }
}

export const MIN_PASSWORD = 8;
/** What is wrong with a new password. Whoever copies the files can try passwords without end, so digits are too few. */
export const passwordProblem = (password: string): "short" | "digits" | undefined => {
  if (password.length < MIN_PASSWORD) {
    return "short";
  }
  return /^\d+$/.test(password) ? "digits" : undefined;
};

/** The one record that must be readable while the app is locked, beside the sign-in's id. */
const LOCK = "lock";
const lockSchema = z.object({
  /** Of the key. A tab that has another one open is locked. */
  id: z.string(),
  /** Monotonic revision for compare-and-swap updates to password/biometrics. */
  rev: z.optional(z.int().check(z.nonnegative())),
  /** One of the two at least. */
  password: z.optional(z.object({ salt: z.string(), key: z.string() })),
  biometrics: z.optional(z.object({ kept: z.unknown(), key: z.string() })),
});
type LockRecord = z.infer<typeof lockSchema>;

const keyBy = (by: "password" | "biometrics", id: string) => ["device key", by, id] as const;

const stretched = (password: string, salt: Bytes) =>
  primitives().stretch(utf8(password.normalize("NFKC")), salt);

async function byPassword(
  key: Bytes,
  id: string,
  password: string,
): Promise<NonNullable<LockRecord["password"]>> {
  const salt = randomBytes(16);
  const sealed = await seal(await stretched(password, salt), key, keyBy("password", id));
  return { salt: toBase64(salt), key: toBase64(sealed) };
}

const biometricKey = (secret: Bytes) => derive(secret, "biometrics");

async function byBiometrics(
  key: Bytes,
  id: string,
  { kept, secret }: Enrolled,
): Promise<NonNullable<LockRecord["biometrics"]>> {
  const sealed = await seal(biometricKey(secret), key, keyBy("biometrics", id));
  return { kept, key: toBase64(sealed) };
}

/** The device's key, or undefined when it was sealed by something else. */
async function opened(by: Bytes, sealed: string, how: ReturnType<typeof keyBy>) {
  try {
    return await open(by, fromBase64(sealed), how);
  } catch (error) {
    if (error instanceof Error && error.name === "Unreadable") {
      return undefined;
    }
    throw error;
  }
}

const sealedSchema = z.custom<Uint8Array>((value) => ArrayBuffer.isView(value));
/** Needed before the app is unlocked, or sealed already, by an account's own key. */
const asIs = (name: string) => name === LOCK || name === OWNER || name.startsWith(ENTRY);
const recordKey = (key: Bytes) => derive(key, "device");
const place = (name: string) => ["device", name] as const;

/** A record as it was before it was sealed. One that this key did not seal is as good as not there. */
// oxlint-disable-next-line quality/no-unknown-returns -- `DataStorage` hands out what is stored; its readers parse it
async function openRecord(by: Bytes, name: string, value: unknown): Promise<unknown> {
  const sealed = sealedSchema.safeParse(value);
  if (!sealed.success) {
    return undefined;
  }
  return openJson(by, sealed.data, place(name), (read) => ({ read })).then(
    ({ read }) => read,
    () => undefined,
  );
}

/** `raw` with every record sealed (but see `asIs`). */
function sealedStorage(
  raw: DataStorage,
  open: () => { readonly id: string; readonly key: Bytes },
  destroy: () => Promise<void>,
): DataStorage {
  return {
    keys: () => raw.keys(),
    async read(name, schema) {
      if (asIs(name)) {
        return raw.read(name, schema);
      }
      const by = recordKey(open().key);
      return schema.safeParse(await openRecord(by, name, await raw.read(name, sealedSchema))).data;
    },
    async readAll() {
      const by = recordKey(open().key);
      const records = await raw.readAll();
      const entries = [...records].map(
        async ([name, value]) =>
          [name, asIs(name) ? value : await openRecord(by, name, value)] as const,
      );
      return new Map(await Promise.all(entries));
    },
    async commit(records, options = {}) {
      const { id, key } = open();
      const by = recordKey(key);
      const sealed = new Map(
        await Promise.all(
          [...records].map(
            async ([name, value]) =>
              [name, asIs(name) ? value : await sealJson(by, value, place(name))] as const,
          ),
        ),
      );
      const commit = (accept: (lock: LockRecord | undefined) => boolean) =>
        raw.commit(sealed, {
          ...options,
          guard: [
            { key: LOCK, accept: (value) => accept(lockSchema.safeParse(value).data) },
            ...guardsOf(options.guard),
          ],
        });
      if (!options.replace) {
        return commit((lock) => lock?.id === id);
      }
      // The lock stays, as it is then: another tab may give the app another password meanwhile.
      for (;;) {
        const lock = await raw.read(LOCK, lockSchema);
        if (lock?.id !== id) {
          throw new LockedError();
        }
        sealed.set(LOCK, lock);
        const same = (now: LockRecord | undefined) => now?.id === id && now.rev === lock.rev;
        if (await commit(same)) {
          return true;
        }
        if (same(await raw.read(LOCK, lockSchema))) {
          return false;
        }
      }
    },
    destroy,
  };
}

export class DeviceLock {
  /** What the app keeps, for the time it is unlocked. Otherwise everything but `destroy` throws LockedError. */
  readonly storage: DataStorage;
  private readonly raw: DataStorage;
  private readonly biometrics: Biometrics | null;
  private unlocked: { readonly id: string; readonly key: Bytes } | undefined;
  /** Bumped on every lock or erase so an in-flight unlock, password change or enrolment cannot restore the key. */
  private lockEpoch = 0;
  /** As last read, for a prompt the browser shows only in the very moment of a click. */
  private seen: LockRecord | undefined;

  constructor(raw: DataStorage, biometrics: Biometrics | null = null) {
    this.raw = raw;
    this.biometrics = biometrics;
    this.storage = sealedStorage(
      raw,
      () => this.open(),
      () => this.erase(),
    );
  }

  async state(): Promise<LockState> {
    const lock = await this.read();
    if (lock && this.unlocked?.id === lock.id) {
      return "open";
    }
    this.unlocked = undefined;
    if (lock && (await this.raw.read(OWNER, z.string())) !== undefined) {
      return "locked";
    }
    return (await this.raw.read(SIGN_IN, signInSchema)) ? "unprotected" : "none";
  }

  /**
   * Makes this device's key, sealed by `password`, by a face or a finger (true asks for it; or what one just gave), or by
   * both, and seals with it the sign-in, the signed-in user record and the unsent saves an earlier version kept open. The
   * rest of that version's copy goes: the next sync brings it back. False when the face or finger was not taken: then the
   * password alone opens the app, and without a password nothing was done.
   */
  async protect(
    password: string | undefined,
    biometrics: boolean | Enrolled = false,
    { migrating = false, notes }: { readonly migrating?: boolean; readonly notes?: Notes } = {},
  ): Promise<boolean> {
    const epoch = this.lockEpoch;
    // before anything else: a browser shows its prompt only in the moment of a click
    const enrolled =
      biometrics === true
        ? await this.biometrics?.enrol().catch(() => undefined)
        : biometrics || undefined;
    if (password === undefined && !enrolled) {
      return false;
    }
    const forgetEnrolled = async () => {
      if (enrolled) {
        await this.biometrics?.forget(enrolled.kept).catch(() => {});
      }
    };
    const [key, id] = [randomBytes(32), crypto.randomUUID()];
    const lock: LockRecord = {
      id,
      rev: 0,
      ...(password !== undefined && { password: await byPassword(key, id, password) }),
      ...(enrolled && { biometrics: await byBiometrics(key, id, enrolled) }),
    };
    const earlier = await this.raw.readAll();
    const owner = signInSchema.safeParse(earlier.get(SIGN_IN)).data?.id;
    if (migrating && owner === undefined) {
      await forgetEnrolled();
      throw new LockedError();
    }
    const records = new Map<string, unknown>([[LOCK, lock]]);
    const by = recordKey(key);
    if (owner !== undefined) {
      records.set(OWNER, owner);
      for (const [name, value] of earlier) {
        if (SIGN_INS.includes(name) || isOutboxKey(name) || name === COLLECTION_USER) {
          records.set(name, await sealJson(by, value, place(name)));
        }
      }
      if (notes) {
        for (const [name, value] of notes) {
          const target = noteKey(name);
          records.set(target, await sealJson(by, value, place(target)));
        }
      }
    }
    if (this.lockEpoch !== epoch) {
      await forgetEnrolled();
      throw new LockedError();
    }
    if (owner !== undefined) {
      // Drop only the non-migrated legacy keys from the snapshot, never a late `outbox:*` written concurrently.
      const remove = [...earlier.keys()].filter((name) => !records.has(name));
      const guard: ReadonlyArray<Guard> = [
        { key: LOCK, accept: (value: unknown) => value === undefined },
        {
          key: SIGN_IN,
          accept: (value: unknown) => signInSchema.safeParse(value).data?.id === owner,
        },
        { key: OWNER, accept: (value: unknown) => value === undefined || value === owner },
      ];
      if (!(await this.raw.commit(records, { remove, guard }))) {
        await forgetEnrolled();
        throw new LockedError();
      }
      // Seal any late unsealed outbox entry written by an old tab between `readAll` and `commit`.
      const after = await this.raw.readAll();
      const late = new Map<string, unknown>();
      for (const [name, value] of after) {
        if (isOutboxKey(name) && !ArrayBuffer.isView(value)) {
          late.set(name, await sealJson(by, value, place(name)));
        }
      }
      if (late.size > 0) {
        await this.raw.commit(late, {
          guard: [
            { key: LOCK, accept: (value: unknown) => lockSchema.safeParse(value).data?.id === id },
            { key: OWNER, accept: (value: unknown) => value === owner },
          ],
        });
      }
    } else {
      // What an earlier version left stays until the new sign-in takes its place, and its unsent saves with it.
      const guard: Guard = { key: OWNER, accept: (value: unknown) => value === undefined };
      if (!(await this.raw.commit(records, { guard }))) {
        await forgetEnrolled();
        throw new LockedError();
      }
    }
    this.seen = lock;
    if (this.lockEpoch === epoch) {
      this.unlocked = { id, key };
    }
    return !biometrics || enrolled !== undefined;
  }

  /** What a sign-in from before accounts had keys left here: readable while open, or when there was never a lock. */
  async earlier(): Promise<EarlierAccount | undefined> {
    const state = await this.state();
    const storage = state === "open" ? this.storage : state === "none" ? this.raw : undefined;
    return storage && LocalData.earlier(storage);
  }

  /** Verifies the reader while the app is open, without changing locked state. Throws `LockedError` if locked. */
  async confirm(password?: string): Promise<boolean> {
    const epoch = this.lockEpoch;
    const { id } = this.open();
    if (password === undefined) {
      const lock = this.seen;
      if (!lock?.biometrics || lock.id !== id || !this.biometrics) {
        return false;
      }
      const secret = await this.biometrics.ask(lock.biometrics.kept);
      if (!secret) {
        return false;
      }
      const current = await this.read();
      if (this.lockEpoch !== epoch || this.unlocked?.id !== id) {
        throw new LockedError();
      }
      if (current?.id !== lock.id || current.biometrics?.key !== lock.biometrics.key) {
        return false;
      }
      const key = await opened(
        biometricKey(secret),
        current.biometrics.key,
        keyBy("biometrics", current.id),
      );
      if (this.lockEpoch !== epoch || this.unlocked?.id !== id) {
        throw new LockedError();
      }
      return key !== undefined;
    }
    const lock = await this.read();
    if (this.lockEpoch !== epoch || this.unlocked?.id !== id || lock?.id !== id) {
      throw new LockedError();
    }
    if (!lock.password) {
      return false;
    }
    const by = await stretched(password, fromBase64(lock.password.salt));
    const key = await opened(by, lock.password.key, keyBy("password", lock.id));
    // another tab may have given the app another password while this one was tried
    const now = key && (await this.read())?.password?.key;
    if (this.lockEpoch !== epoch || this.unlocked?.id !== id) {
      throw new LockedError();
    }
    return now === lock.password.key;
  }

  /** False for a wrong password. */
  async unlock(password: string): Promise<boolean> {
    const epoch = this.lockEpoch;
    const lock = await this.read();
    if (!lock?.password) {
      return false;
    }
    const by = await stretched(password, fromBase64(lock.password.salt));
    const key = await opened(by, lock.password.key, keyBy("password", lock.id));
    if (this.lockEpoch !== epoch) {
      return false;
    }
    return this.take(lock, key);
  }

  /** Asks for the face or the finger. Call it in the click itself: Safari shows the prompt only then. */
  async unlockWithBiometrics(): Promise<boolean> {
    const epoch = this.lockEpoch;
    const lock = this.seen;
    if (!lock?.biometrics || !this.biometrics) {
      return false;
    }
    const secret = await this.biometrics.ask(lock.biometrics.kept);
    if (!secret) {
      return false;
    }
    // Re-read after the prompt so disabling or replacing biometrics in another tab rejects stale credentials.
    const current = await this.read();
    if (
      this.lockEpoch !== epoch ||
      current?.id !== lock.id ||
      current.biometrics?.key !== lock.biometrics.key
    ) {
      return false;
    }
    const key = await opened(
      biometricKey(secret),
      current.biometrics.key,
      keyBy("biometrics", current.id),
    );
    if (this.lockEpoch !== epoch) {
      return false;
    }
    return this.take(current, key);
  }

  private take(lock: LockRecord, key: Bytes | undefined): boolean {
    if (key) {
      this.unlocked = { id: lock.id, key };
    }
    return key !== undefined;
  }

  /** Whether the device can ask for a face or a finger, whether it does, and whether nothing else opens the app. */
  async biometricsState(): Promise<{
    readonly available: boolean;
    readonly on: boolean;
    readonly alone: boolean;
  }> {
    const lock = await this.read();
    return {
      available: (await this.biometrics?.available()) ?? false,
      on: this.biometrics !== null && lock?.biometrics !== undefined,
      alone: lock !== undefined && !lock.password,
    };
  }

  /**
   * Gives the app another password, or its first one: ask who is there before that (`confirm`). False when `current` is not
   * the one it has. Never restores an unlocked state if locked while verifying.
   */
  async changePassword(current: string | undefined, next: string): Promise<boolean> {
    const epoch = this.lockEpoch;
    const { id, key } = this.open();
    const lock = await this.read();
    if (this.lockEpoch !== epoch || this.unlocked?.id !== id || lock?.id !== id) {
      throw new LockedError();
    }
    if (lock.password) {
      const by = await stretched(current ?? "", fromBase64(lock.password.salt));
      const verified = await opened(by, lock.password.key, keyBy("password", lock.id));
      if (this.lockEpoch !== epoch || this.unlocked?.id !== id) {
        throw new LockedError();
      }
      if (!verified) {
        return false;
      }
    }
    const password = await byPassword(key, id, next);
    if (this.lockEpoch !== epoch || this.unlocked?.id !== id) {
      throw new LockedError();
    }
    await this.write((latest) => ({ ...latest, password }));
    return true;
  }

  async setBiometrics(on: boolean): Promise<void> {
    const epoch = this.lockEpoch;
    const { id, key } = this.open();
    if (!this.biometrics) {
      throw new Error("This device has no biometrics");
    }
    const before = (await this.read())?.biometrics;
    if (on) {
      const enrolled = await this.biometrics.enrol();
      if (this.lockEpoch !== epoch || this.unlocked?.id !== id) {
        await this.biometrics.forget(enrolled.kept).catch(() => {});
        throw new LockedError();
      }
      const made = await byBiometrics(key, id, enrolled);
      try {
        await this.write((lock) => ({ ...lock, biometrics: made }));
      } catch (error) {
        await this.biometrics.forget(enrolled.kept).catch(() => {});
        throw error;
      }
    } else {
      await this.write(({ biometrics: _, ...lock }) => {
        if (!lock.password) {
          throw new Error("Nothing else opens the app");
        }
        return lock;
      });
    }
    if (before) {
      await this.biometrics.forget(before.kept);
    }
  }

  /** Lets go of the key. */
  lock(): void {
    this.lockEpoch += 1;
    this.unlocked = undefined;
  }

  /** How many saves wait on this device for the server. Their number shows while the app is locked, nothing else. */
  async unsent(): Promise<number> {
    return (await this.raw.keys()).filter(isOutboxKey).length;
  }

  /** Deletes everything the app keeps here, locked or not. */
  private async erase(): Promise<void> {
    this.lockEpoch += 1;
    const kept = (await this.read().catch(() => undefined))?.biometrics?.kept;
    this.unlocked = undefined;
    this.seen = undefined;
    await this.raw.destroy();
    if (kept !== undefined) {
      await this.biometrics?.forget(kept).catch(() => {});
    }
  }

  private open() {
    if (!this.unlocked) {
      throw new LockedError();
    }
    return this.unlocked;
  }

  private async read(): Promise<LockRecord | undefined> {
    this.seen = await this.raw.read(LOCK, lockSchema);
    return this.seen;
  }

  /** Changes the lock this device has open using compare-and-swap on `rev`, so concurrent updates never clobber each other. */
  private async write(change: (lock: LockRecord) => LockRecord): Promise<void> {
    const { id } = this.open();
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const lock = await this.read();
      if (!lock || lock.id !== id || this.unlocked?.id !== id) {
        throw new LockedError();
      }
      const beforeRev = lock.rev ?? 0;
      const next: LockRecord = { ...change(lock), rev: beforeRev + 1 };
      const guard: Guard = {
        key: LOCK,
        accept: (value: unknown) => {
          const parsed = lockSchema.safeParse(value).data;
          return parsed?.id === id && (parsed.rev ?? 0) === beforeRev;
        },
      };
      if (await this.raw.commit(new Map([[LOCK, next]]), { guard })) {
        this.seen = next;
        return;
      }
    }
    throw new LockedError();
  }
}
