// What an AqMoney account does beside syncing (source.ts): copying ZenMoney or a backup into it, syncing both ways with
// ZenMoney, the people who share it, its key, and what the reader's devices keep there for each other. All of it runs in
// the engine on this device; the server sees sealed bytes (docs/internals/encryption.md).
import type { Disposal, Person } from "@aqmoney/engine/account/People.ts";
import type { Api } from "@aqmoney/engine/vault/api.ts";
import type { Bytes } from "@aqmoney/engine/vault/primitives.ts";
import { z } from "zod/mini";

/** The account's rules, its server or ZenMoney refused. `code` is for the app to word. */
export class AqMoneyError extends Error {
  /** The engine's `Refused` code, or the server's word, such as "unauthorized" or "wrong_credentials". */
  readonly code: string;
  /** unknown_instrument: the currency codes the account does not have. */
  readonly codes: ReadonlyArray<string>;
  /** Which object and property was refused (never an amount). */
  readonly detail: string | undefined;
  constructor(
    code: string,
    { codes = [], detail }: { codes?: ReadonlyArray<string>; detail?: string } = {},
  ) {
    super(`The account refused: ${code}${detail ? ` (${detail})` : ""}`);
    this.name = "AqMoneyError";
    this.code = code;
    this.codes = codes;
    this.detail = detail;
  }
}

const refusalSchema = z.object({
  name: z.enum(["Refused", "ApiError"]),
  code: z.string(),
  codes: z.optional(z.array(z.string())),
  detail: z.optional(z.string()),
});

/** An engine's refusal as the app words it; undefined for any other failure, such as that of the network. */
export function refusalOf(error: unknown): AqMoneyError | undefined {
  // by its name: the engine's classes are in a part of the app that is loaded later
  const refusal = refusalSchema.safeParse(error).data;
  return refusal && new AqMoneyError(refusal.code, refusal);
}

/** `work`, with its refusals as AqMoneyError. */
export async function refusals<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw refusalOf(error) ?? error;
  }
}

const count = z.int().check(z.nonnegative());
/** How many of each were copied from ZenMoney or a backup. */
export const importSchema = z.object({
  account: count,
  tag: count,
  merchant: count,
  reminder: count,
  reminderMarker: count,
  transaction: count,
  budget: count,
});
export type ImportSummary = z.infer<typeof importSchema>;

type Synced = "account" | "tag" | "merchant" | "reminder" | "reminderMarker" | "transaction";
export type SyncCounts = Readonly<Record<Synced | "deletion", number>>;
/** One run of the two-way sync with ZenMoney; a dry one says what a real one would do. */
export interface ZenMoneySyncReport {
  readonly dryRun: boolean;
  /** Changes written into the AqMoney account from ZenMoney. */
  readonly pulled: SyncCounts;
  /** Changes sent to ZenMoney. */
  readonly pushed: SyncCounts;
  /** Objects left out: a currency or account the other side lacks. */
  readonly skipped: number;
}

export type { Disposal, Person } from "@aqmoney/engine/account/People.ts";
export interface People {
  /** The signed-in person's number. */
  readonly user: number;
  /** The owner first. */
  readonly people: ReadonlyArray<Person>;
}

/** The people who share the account. All but the list is the owner's to do. */
export interface PeopleApi {
  list(): Promise<People>;
  /** Resolves with the key to give them (see connect/account-key.ts). */
  invite(name: string): Promise<string>;
  /** Another key for someone who lost theirs; the devices they had are signed out. */
  inviteAgain(id: number): Promise<string>;
  remove(id: number, accounts: Disposal): Promise<void>;
}

const setupSchema = z.object({
  /** Where the app keeps the data: ZenMoney, or the account that keeps this. */
  backend: z.enum(["zenmoney", "aqmoney"]),
  zenmoneyToken: z.string().check(z.minLength(1)),
});
export type SavedSetup = z.infer<typeof setupSchema>;
const preferencesSchema = z.record(z.string(), z.string());

const passkeySchema = z.object({
  /** The credential's id, base64url: a browser that has it makes no second one. */
  credential: z.string(),
  /** What it was made on, such as "Mac"; empty when that is not known. */
  device: z.string(),
  /** The day, as an ISO date. */
  made: z.iso.date(),
});
/** What the reader tells their passkeys apart by. */
export type PasskeyNote = z.infer<typeof passkeySchema>;

/** Another device may write a record first this many times in a row. */
const MAX_TRIES = 5;

/**
 * What the reader keeps in an account for their other devices, sealed: the ZenMoney token, and the app's settings, each
 * value as JSON text.
 */
export function setupApi(api: () => Promise<Api>) {
  const read = <T>(name: string, schema: z.ZodMiniType<T>) =>
    refusals(async () => (await api()).record(name, (value) => schema.safeParse(value).data));
  /** Writes what `change` makes of the record, again when another device was first. */
  const write = async <T>(
    name: string,
    schema: z.ZodMiniType<T>,
    change: (before: T | undefined) => T,
  ): Promise<void> => {
    for (let tries = 1; ; tries++) {
      const { value, version } = await read(name, schema);
      try {
        return await refusals(async () => (await api()).saveRecord(name, version, change(value)));
      } catch (error) {
        if (!(error instanceof AqMoneyError && error.code === "behind") || tries === MAX_TRIES) {
          throw error;
        }
      }
    }
  };
  return {
    /** Throws when the key opens no account, or is one its maker still knows. */
    check: (): Promise<void> =>
      refusals(async () => {
        const { keyring } = await (await api()).open();
        if (keyring.invited) {
          throw new AqMoneyError("unauthorized");
        }
      }),
    read: async (): Promise<SavedSetup | null> => (await read("setup", setupSchema)).value ?? null,
    save: (setup: SavedSetup): Promise<void> => write("setup", setupSchema, () => setup),
    forget: (): Promise<void> => refusals(async () => (await api()).removeRecord("setup")),
    /** What opens the account key on a device that does not have it. */
    passkeys: () =>
      refusals(async () => (await api()).passkeys((value) => passkeySchema.safeParse(value).data)),
    addPasskey: (accountKey: Bytes, secret: Bytes, about: PasskeyNote): Promise<void> =>
      refusals(async () => (await api()).addPasskey(accountKey, secret, about)),
    removePasskey: (id: string): Promise<void> =>
      refusals(async () => (await api()).removePasskey(id)),
    /** Deletes all of it, and the account with it atomically when nothing else was ever in there. */
    clear: (): Promise<void> =>
      refusals(async () => {
        const on = await api();
        await on.removeRecord("setup");
        await on.removeRecord("settings");
        try {
          await on.remove(0);
        } catch (error) {
          // Another device populated the vault meanwhile: keep the populated vault, sync records are cleared.
          if (refusalOf(error)?.code !== "behind") {
            throw error;
          }
        }
      }),
    preferences: async (): Promise<Record<string, string>> =>
      (await read("settings", preferencesSchema)).value ?? {},
    /** Sets the settings given and leaves the others, so that two devices do not undo each other. */
    savePreferences: (values: Record<string, string>): Promise<void> =>
      write("settings", preferencesSchema, (before) => ({ ...before, ...values })),
  };
}
export type SetupApi = ReturnType<typeof setupApi>;
