// Session lifecycle: nothing stored, locked (the app's password opens it, shared/lock), unprotected (signed in, and the
// reader has yet to choose that password), ready (a sign-in on this device), expired (a token the server no longer accepts),
// or the demo. The data is in ZenMoney, or in an AqMoney account (shared/api/aqmoney), whose rules run here and whose
// server keeps it sealed; the stored sign-in says which. The engine lives outside React, one
// per QueryClient. The open replica's TanStack DB collections are in `collectionsAtom`; the entity modules read them
// through `useRows()` (rows.ts), and get nothing while no session is open.
//
// Wiring (for the app shell):
// - Nothing to register. The controller is created lazily for the QueryClient the hooks find through
//   `useQueryClient()`, i.e. the one `src/router.tsx` already provides through its `Wrap`.
//   Non-hook code (route `beforeLoad`) reaches the same controller with `ensureSessionState(context.queryClient)`.
// - Routes that render finance data must not render on the server: set `ssr: false` on them (or on their layout).
//   The token and the data are on the device (see storage.ts), so the session state is only known there; on the
//   server `useSession()` stays 'loading'.
// - Gate routes on `useSession()` / `ensureSessionState()`: 'empty' -> connect screen (a token, or "try the demo"
//   linking to `/demo`, whose route calls `startDemo()`), 'locked' -> the lock screen, which calls `unlock()`,
//   'unprotected' -> the screen that chooses a password, which calls `protect()`, 'ready', 'expired' or 'demo' -> the
//   app. Unlocked, a stored token reopens: the cache shows first, then a background sync.
// - Expired: a sync answered 401/403. The cached data stays open, auto-sync stops, and the app asks the reader to
//   connect again, which replaces the token and the data. A later sync that succeeds (a manual one) makes it ready.
//   An AqMoney account answers so once its key was replaced or the account is gone.
// - "Also write to ZenMoney" (mirror.ts) belongs to an AqMoney session: it wraps the session's source, and its token
//   is kept with the sign-in and deleted with it. While it is on, a sync (auto or "Sync now") is followed by the
//   mirror's catch-up with ZenMoney, and the replica pulls again when that wrote something.
// - Demo mode: `startDemo(queryClient)` (the `/demo` route) loads the synthetic dataset in memory. Only "the demo is on" is kept, in
//   this tab's sessionStorage, so a reload re-enters the demo with a fresh dataset (edits made in it are lost);
//   `useSignOut()` ends it.
// - Signing out deletes the token and every cached row from this device and signs out every tab.
// - Auto-sync (start, focus, visibility, every 60 s while visible) and cross-tab catch-up start with the session and
//   stop with it. Nothing to mount.
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { createAtom, useSelector } from "@tanstack/react-store";
import { z } from "zod/mini";

import type { OpenAccount, Start } from "@aqmoney/engine/account/OpenAccount.ts";
import { fromBase64 } from "@aqmoney/engine/vault/primitives.ts";
import type { Bytes } from "@aqmoney/engine/vault/primitives.ts";

import { keyText, makeKey } from "#/connect/account-key.ts";
import type { NewKey } from "#/connect/account-key.ts";
import { refusals, setupApi } from "#/shared/api/aqmoney/account.ts";
import type {
  Disposal,
  ImportSummary,
  PasskeyNote,
  PeopleApi,
  SetupApi,
  ZenMoneySyncReport,
} from "#/shared/api/aqmoney/account.ts";
import { accountSource, linkedSetup, openApi } from "#/shared/api/aqmoney/source.ts";
import type { AccountSource } from "#/shared/api/aqmoney/source.ts";
import type { BackupPreview } from "#/lib/backup-file.ts";
import {
  forgetLabData,
  openChoices,
  openLabData,
  reloadLabData,
} from "#/lib/device-preferences.ts";
import { platform } from "#/platform.ts";
import { DeviceLock } from "#/shared/lock/device-lock.ts";
import type { Enrolled } from "#/shared/lock/device-lock.ts";
import {
  clearEarlierNotes,
  openPrivateStorage,
  readEarlierNotes,
} from "#/shared/lock/private-storage.ts";
import type { Notes } from "#/shared/lock/private-storage.ts";
import { deviceSettingsSync } from "#/shared/settings-sync/settings.ts";
import type { SettingsSync } from "#/shared/settings-sync/settings.ts";

import { createDiffClient, ZenMoneyError } from "./client.ts";
import type { DiffClient } from "./client.ts";
import { sessionKeys, syncStatusQuery, zenmoneyKeys } from "./keys.ts";
import { exclusiveZenMoneySync, MIRROR_OFF, ZenMoneyMirror } from "./mirror.ts";
import type { MirrorStatus } from "./mirror.ts";
import { createAutoSync, createReplica } from "./replica.ts";
import type {
  AutoSyncEnv,
  AutoSyncHandle,
  Collections,
  Replica,
  ReplicaOptions,
  Snapshot,
} from "./replica.ts";
import type { ReceiptDetails } from "./receipts.ts";
import { diffResponseSchema, ENTITY_NAMES } from "./schema.ts";
import type { DiffResponse } from "./schema.ts";
import { demoSource, zenmoneySource } from "./source.ts";
import type { DataSource } from "./source.ts";
import { LocalData, memoryStorage, OWNER } from "./storage.ts";
import type { CarriedOver, EarlierAccount, MirrorRecord, ServerLink, SignIn } from "./storage.ts";

export type { ServerLink, SignIn } from "./storage.ts";
/** Which server the open session talks to; null while none is open and in the demo. */
export type Backend = "zenmoney" | "aqmoney" | null;

export type SessionState =
  | "loading"
  | "empty"
  | "unprotected"
  | "locked"
  | "ready"
  | "expired"
  | "demo";
type KnownState = Exclude<SessionState, "loading">;

/** ZenMoney refused the token (HTTP 401/403). Nothing was stored. */
export class InvalidTokenError extends Error {
  constructor(cause: unknown) {
    super("ZenMoney did not accept the token", { cause });
    this.name = "InvalidTokenError";
  }
}

/** What became of an account key: its account is open now, or what comes first. */
export type Opened =
  /**
   * `mirrorOff`: "Also write to ZenMoney" was on for this account, and could not be turned on here. `invited`: the key was
   * an invitation, and the reader has one of their own now.
   */
  | { readonly next: "nothing"; readonly mirrorOff: boolean; readonly invited: boolean }
  /** Nothing is in it yet: `startAccount` fills it. */
  | { readonly next: "start" }
  /** It keeps the token of a reader of ZenMoney for their devices: `connect` takes that one. */
  | { readonly next: "choose"; readonly zenmoneyToken: string };

/** A passkey that was just made: the secret it makes (connect/passkey.ts), and what tells it from the others. */
export interface NewPasskey {
  readonly secret: Bytes;
  readonly about: PasskeyNote;
}

/** Data was read or written while no session is open. */
export class NoSessionError extends Error {
  constructor() {
    super("No open session");
    this.name = "NoSessionError";
  }
}

/** The session was signed out or replaced while this operation ran; its result was discarded. */
export class SessionChangedError extends Error {
  constructor() {
    super("The session changed while the operation ran");
    this.name = "SessionChangedError";
  }
}

export interface SessionDeps {
  /** What this device keeps, behind the app's password. */
  lock: Pick<DeviceLock, keyof DeviceLock>;
  source: (token: string) => DataSource;
  accountSource: typeof accountSource;
  demoSource: () => DataSource;
  /** What a ZenMoney session keeps on the server it was connected to. */
  linkedSetup: (link: ServerLink) => SetupApi;
  /** The app's settings across devices. Null: no syncing (tests, server). */
  settings: SettingsSync | null;
  /** A client of ZenMoney's diff API, for the mirror. */
  zenmoney: (token: string) => DiffClient;
  /** Tabs tell each other about syncs and sign-ins. Null: this tab only. */
  channel: (() => BroadcastChannel) | null;
  /** Null: no auto-sync (tests, server). */
  autoSync: AutoSyncEnv | null;
  /** "The demo is on" for this tab only (sessionStorage in the browser), so a reload re-enters it. */
  demoFlag: { get(): boolean; set(on: boolean): void };
}

/** Minimum interval between automatic remote settings checks (local edits still push at once). */
export const SETTINGS_SYNC_MS = 30 * 60_000;
/** Max rows sent directly over BroadcastChannel so sibling tabs apply small edits without HTTP. */
const MAX_BROADCAST_ROWS = 500;
const MIRROR_CATCHUP_KEY = "aqmoney:mirror-catchup";

const diffRowCount = (diff: DiffResponse): number => {
  let count = diff.deletion?.length ?? 0;
  for (const name of ENTITY_NAMES) {
    count += diff[name]?.length ?? 0;
  }
  return count;
};

const messageSchema = z.discriminatedUnion("type", [
  /** Another tab pulled or pushed changes: apply directly when carried, else catch up incrementally. */
  z.object({
    type: z.literal("synced"),
    fromCursor: z.optional(z.int().check(z.nonnegative())),
    diff: z.optional(diffResponseSchema),
  }),
  /** Another tab finished a sync (even with zero changes): push sibling poll timers forward. */
  z.object({ type: z.literal("synced-at"), at: z.number() }),
  /** Another tab synced settings recently: skip duplicate background settings pulls. */
  z.object({ type: z.literal("settings-synced"), at: z.number() }),
  /** Another tab kept something the reader tried or marked (shared/lock/private-storage.ts). */
  z.object({ type: z.literal("noted") }),
  /** Another tab signed in or out: what this tab has open may no longer be what is stored. */
  z.object({ type: z.literal("signed-in-or-out") }),
  /** The reader locked the app in another tab. */
  z.object({ type: z.literal("locked") }),
]);
type Message = z.infer<typeof messageSchema>;

interface Active {
  readonly mode: "ready" | "expired" | "demo";
  readonly replica: Replica;
  /** Holds the token; the session keeps it nowhere else. */
  readonly source: DataSource;
  /** An AqMoney session's "Also write to ZenMoney"; null on ZenMoney and in the demo. */
  readonly mirror: ZenMoneyMirror | null;
  readonly stop: () => void;
  readonly resetBackoff?: () => void;
  /** The server this session's settings and saved token are on; null without one (the demo, unconnected ZenMoney). */
  readonly sync: { readonly server: string; readonly api: SetupApi } | null;
  readonly data: LocalData | null;
}

/** Where the data of a sign-in comes from. An AqMoney account is under its mirror. */
interface Sources {
  readonly source: DataSource;
  readonly mirror: ZenMoneyMirror | null;
  readonly account: AccountSource | null;
}

/** What is not kept yet, for this device has no password, or is locked. */
interface Held {
  readonly keep: () => Promise<void>;
  readonly drop: () => void;
  /** Of an AqMoney account; else of ZenMoney. */
  readonly account: boolean;
}

/** Whose account this device kept (see LocalData.readAccount). */
const placeSchema = z.object({ member: z.int(), keyring: z.object({ vault: z.string() }) });

/** Stores the replica's changes, or in the source's own form what it has of them. */
const persistIn =
  (source: DataSource, data: LocalData) =>
  (changes: Snapshot): Promise<void> =>
    source.keep ? source.keep(data, changes) : data.writeCache(changes);

/** A write to storage that hangs must not keep the app from locking. */
const LOCK_WAIT_MS = 2000;

export class Session {
  private active: Active | null = null;
  private held: Held | null = null;
  /** Bumped on every transition; an operation that started under another generation must not activate. */
  private generation = 0;
  /** Most recent sync across this tab and sibling tabs, used to share one poll schedule. */
  private lastSyncedAt = 0;
  /** Whether the latest sync cycle changed data, reported back to adaptive auto-sync. */
  private lastSyncChanged = false;
  /** Most recent settings sync across tabs, to throttle the background pulls of them. */
  private lastSettingsSyncAt = 0;
  private readonly channel: BroadcastChannel | null;
  /** The open replica's collections; null while no session is open. */
  readonly collectionsAtom = createAtom<Collections | null>(null);
  readonly backendAtom = createAtom<Backend>(null);
  readonly mirrorAtom = createAtom<MirrorStatus>(MIRROR_OFF);
  readonly syncServerAtom = createAtom<string | null>(null);
  readonly stateQuery;
  /** The lock itself, for its settings. Opening and closing it is the session's (`unlock`, `lock`). */
  readonly device: SessionDeps["lock"];

  constructor(
    private readonly queryClient: QueryClient,
    private readonly deps: SessionDeps,
  ) {
    this.device = deps.lock;
    queryClient.setQueryDefaults(zenmoneyKeys.all, {
      staleTime: Infinity,
      gcTime: Infinity,
      structuralSharing: false,
    });
    this.stateQuery = queryOptions({
      queryKey: sessionKeys.state(),
      queryFn: (): Promise<KnownState> => this.probe(),
      networkMode: "always", // reads only this device
      staleTime: Infinity,
      gcTime: Infinity,
      retry: false,
    });
    this.channel = deps.channel?.() ?? null;
    this.channel?.addEventListener("message", (event) => {
      const parsed = messageSchema.safeParse(event.data);
      if (parsed.success) {
        void this.receive(parsed.data);
      }
    });
  }

  /** The state without the network: what is open, else what reopens on its own (this tab's demo, a stored token). */
  async probe(): Promise<KnownState> {
    const active = this.active;
    if (active) {
      return active.mode;
    }
    if (this.held) {
      return (await this.deps.lock.state()) === "locked" ? "locked" : "unprotected";
    }
    const resumed = await this.resume();
    // another transition may have opened a session meanwhile; it wins
    return this.active?.mode ?? resumed ?? "empty";
  }

  /** The open replica. Throws NoSessionError when none is open. */
  replica(): Replica {
    if (!this.active) {
      throw new NoSessionError();
    }
    return this.active.replica;
  }

  /** A receipt's items, asked of ZenMoney with this session's token. Throws NoSessionError when none is open. */
  receipt(code: string): Promise<ReceiptDetails> {
    if (!this.active) {
      throw new NoSessionError();
    }
    return this.active.source.receipt(code);
  }

  /**
   * Validates the sign-in with a first full sync, then stores it with the replica. Nothing is stored before this device
   * has a lock: the state is `unprotected` until `protect` made one, and this resolves after that. `lock` is what makes
   * it at once: the face or the finger that the reader signed in with.
   */
  async connect(
    signIn: SignIn,
    link: ServerLink | null = null,
    /** The account, for one that was just made or moved here. */
    opened?: Parameters<SessionDeps["accountSource"]>[1] & object,
    lock?: Enrolled,
  ): Promise<void> {
    const generation = this.close();
    const beforeOwner = (await this.deps.lock.storage.read(OWNER, z.string())) ?? null;
    // read now: choosing a password for this device drops what an earlier version kept here without one
    const earlier = await this.deps.lock.earlier();
    const notesOfEarlier = readEarlierNotes();
    if (generation !== this.generation) {
      throw new SessionChangedError();
    }
    let data: LocalData | null = null;
    const { source, mirror } = this.sourceFor(
      signIn,
      null,
      async (record) => data?.writeMirror(record),
      opened,
    );
    const replica = createReplica(source, this.publishing(source));
    mirror?.attach(() => replica.list("instrument"));
    try {
      await replica.sync();
    } catch (error) {
      replica.dispose();
      source.close?.();
      this.clearData();
      if (error instanceof ZenMoneyError && (error.status === 401 || error.status === 403)) {
        throw new InvalidTokenError(error);
      }
      throw error;
    }
    this.assertCurrent(generation, replica);
    const keep = async () => {
      this.assertCurrent(generation, replica);
      const { notes, outbox = [] } = await this.carriedOver(
        signIn,
        replica,
        source,
        earlier && {
          ...earlier,
          notes: new Map([...notesOfEarlier, ...(earlier.notes ?? [])]),
        },
      );
      this.assertCurrent(generation, replica);
      const stored = await LocalData.create(this.deps.lock.storage, signIn, {
        notes,
        outbox,
        link,
        expectedOwner: beforeOwner,
      });
      // sealed in the new data by now, or not this account's
      clearEarlierNotes();
      data = stored;
      this.post({ type: "signed-in-or-out" });
      this.assertCurrent(generation, replica);
      if (outbox.length > 0) {
        replica.load({ ...replica.snapshot(), outbox });
      }
      await replica.attachPersistence(persistIn(source, stored));
      this.assertCurrent(generation, replica);
      this.openNotes(stored, notes);
      // another account: its server's settings win over what was last agreed with another
      this.deps.settings?.reset();
      this.activate("ready", replica, source, mirror, stored, link, signIn);
      // before anything else is added to the login of an invitation; once the app is open again it is tried again
      await this.takeOwnKey().catch(() => {});
      void this.syncSettings();
      // the error lands in the sync status
      if (outbox.length > 0) {
        replica.sync().catch(() => {});
      }
    };
    const drop = () => {
      replica.dispose();
      source.close?.();
    };
    await this.whenOpen({ keep, drop, account: signIn.server !== undefined }, lock);
  }

  /** The id of the sign-in this device keeps. */
  private owner(): Promise<string | undefined> {
    return this.deps.lock.storage.read(OWNER, z.string()).catch(() => undefined);
  }

  /** For what takes its time to come by an account: opens it, unless the reader signed in or out since this was called. */
  private entry() {
    const { generation } = this;
    return async (
      signIn: Required<SignIn>,
      account: OpenAccount,
      lock?: Enrolled,
    ): Promise<void> => {
      if (generation !== this.generation) {
        await account.close();
        throw new SessionChangedError();
      }
      await this.connect(signIn, null, { opened: account }, lock);
    };
  }

  /**
   * Makes an account for a new key on `server`. Nothing is in it until `startAccount`, so that the reader keeps the key
   * first, and it works from the moment they see it.
   */
  async makeAccount(server?: string): Promise<NewKey> {
    const made = makeKey(server);
    await refusals(async () => {
      const { OpenAccount, api } = await openApi(made.signIn);
      await (await OpenAccount.create(api)).close();
    });
    return made;
  }

  /**
   * Fills the account of a new key and opens it: with the usual categories, or a copy of a ZenMoney account or of a
   * backup. When that fails it is as empty as before, for another try.
   */
  async startAccount(signIn: Required<SignIn>, start: Start): Promise<void> {
    const enter = this.entry();
    const account = await refusals(async () => {
      const { OpenAccount, api } = await openApi(signIn);
      const found = await OpenAccount.signIn(api);
      try {
        // else an earlier try did it, and only its answer was lost
        if (found.empty) {
          await found.start(start);
        }
      } catch (error) {
        await found.close();
        throw error;
      }
      return found;
    });
    await enter(signIn, account);
  }

  /**
   * Opens the account of a key, or says what comes first. `anyway` opens one that keeps a ZenMoney token as well, and
   * `lock` is for `connect`. "Also write to ZenMoney" goes on here when the reader's other devices have it on.
   */
  async openAccount(
    signIn: Required<SignIn>,
    { anyway = false, lock }: { anyway?: boolean; lock?: Enrolled | undefined } = {},
  ): Promise<Opened> {
    const enter = this.entry();
    const { account, saved } = await refusals(async () => {
      const { OpenAccount, api } = await openApi(signIn);
      const found = await OpenAccount.signIn(api);
      // what cannot be read of it is not worth failing for
      const setup = await setupApi(async () => api)
        .read()
        .catch(() => null);
      return { account: found, saved: setup };
    });
    const { invited } = account;
    const first = ((): Opened | undefined => {
      if (saved?.backend === "zenmoney" && !anyway) {
        return { next: "choose", zenmoneyToken: saved.zenmoneyToken };
      }
      return account.empty ? { next: "start" } : undefined;
    })();
    if (first) {
      await account.close();
      return first;
    }
    await enter(signIn, account, lock);
    const mirrorOff =
      saved?.backend === "aqmoney" &&
      (await this.enableMirror(saved.zenmoneyToken).then(
        () => false,
        () => true,
      ));
    return { next: "nothing", mirrorOff, invited };
  }

  /**
   * Moves an account that has an email and a password into an encrypted one on the same `server`, and opens it. Resolves
   * true when the old one could not be deleted and is still there. One that is shared is refused (`has_members`) unless it
   * is moved `withMembers`: their logins end with it.
   */
  async moveAccount(
    server: string,
    { withMembers, ...credentials }: { email: string; password: string; withMembers?: boolean },
  ): Promise<boolean> {
    const enter = this.entry();
    // each try has its own: what one that was cut short left behind is not to be taken for another's
    const { signIn } = makeKey(server);
    const { account, finish } = await refusals(async () => {
      const { api, move } = await openApi(signIn);
      return move(api, credentials, withMembers);
    });
    await enter(signIn, account);
    // only now that this device keeps the new key: the old account was the way back until then
    return !(await finish());
  }

  /** The sign-in to the open AqMoney account, or to the one a ZenMoney session syncs with. Null without either. */
  private async ownAccount(): Promise<Required<SignIn> | null> {
    const stored = await LocalData.open(this.deps.lock.storage);
    if (stored?.server !== undefined) {
      return { token: stored.token, server: stored.server };
    }
    return stored?.link ? { token: stored.link.key, server: stored.link.server } : null;
  }

  /** The account key as the reader keeps it. Null for a session without an account. */
  async accountKey(): Promise<string | null> {
    const own = await this.ownAccount();
    return own && keyText(fromBase64(own.token), own.server);
  }

  /** Has a passkey open the reader's account key on another device. */
  async addPasskey({ about, secret }: NewPasskey): Promise<void> {
    await this.savedSetup().addPasskey(secret, about);
  }

  /**
   * Puts another account key in place of the open account's; its other devices are signed out. This device keeps the new
   * one before the server hears of it, for the old one opens nothing from that moment on.
   */
  async replaceAccountKey(): Promise<void> {
    const account = this.accountOf();
    const { data, source, sync } = this.active ?? {};
    const made = makeKey(sync?.server).signIn;
    const signIn = { ...made, token: (await data?.stageKey(made.token)) ?? made.token };
    await account.replaceKey(fromBase64(signIn.token));
    if (data) {
      // the place in the account that came with it: an invitation is none any more
      await source?.keep?.(data, { cursor: 0, collections: {}, outbox: undefined });
    }
    await this.goOnWith(signIn, data);
  }

  /** All that this device keeps goes on with the new key, without a network too. */
  private async goOnWith(signIn: Required<SignIn>, data: Active["data"] = null): Promise<void> {
    await data?.writeKey(signIn);
    this.post({ type: "signed-in-or-out" });
    if (this.active?.data === data) {
      await this.reopen();
    }
  }

  /** The key no longer opens the account. Another may have taken its place, with only the answer to that lost. */
  private async tryStagedKey({ data, sync }: Active): Promise<void> {
    const key = await data?.stagedKey();
    if (key !== undefined && sync) {
      const { server } = sync;
      // the server may never have got it, and then the one this device has is still the one
      await this.deps.linkedSetup({ key, server }).check();
      await this.goOnWith({ token: key, server }, data);
    }
  }

  /** Whoever made an invitation knows its key, so the account gets one of this reader's own once it is open here. */
  private async takeOwnKey(): Promise<void> {
    if ((await this.active?.source.account?.who())?.invited) {
      await this.replaceAccountKey();
    }
  }

  /** Deletes the open account from its server, a member's place in it alone, and everything on this device. */
  async deleteAccount(): Promise<void> {
    const owner = await this.owner();
    await this.accountOf().remove();
    // another account that was signed in to meanwhile, here or in another tab, stays
    if (owner === (await this.owner())) {
      await this.signOut();
    }
  }

  private accountOf(): NonNullable<DataSource["account"]> {
    const account = this.active?.source.account;
    if (!account) {
      throw new NoSessionError();
    }
    return account;
  }

  /** The server of an account with an email and a password this device was signed in to, which has to be moved. */
  async earlierServer(): Promise<string | null> {
    return (await this.deps.lock.earlier())?.server ?? null;
  }

  /** Does `keep` now, or once the reader opened this device's lock or made it. Rejects when something else took its place. */
  private async whenOpen({ account, drop, keep }: Held, lock?: Enrolled): Promise<void> {
    const generation = this.generation;
    const state = await this.deps.lock.state();
    const made =
      state !== "open" &&
      state !== "locked" &&
      lock !== undefined &&
      (await this.deps.lock.protect(undefined, lock));
    if (generation !== this.generation) {
      drop();
      throw new SessionChangedError();
    }
    if (state === "open") {
      return keep();
    }
    if (made) {
      return keep().catch(async (error: unknown) => {
        await this.letGo();
        throw error;
      });
    }
    await new Promise<void>((resolve, reject) => {
      this.held = {
        account,
        keep: async () => {
          await keep().catch((error: unknown) => {
            reject(error);
            throw error;
          });
          resolve();
        },
        drop: () => {
          drop();
          reject(new SessionChangedError());
        },
      };
      this.setState(state === "locked" ? "locked" : "unprotected");
    });
  }

  /** Connects the ZenMoney sign-in kept on this device to an account on an AqMoney server, for syncing. */
  async connectServer(link: ServerLink): Promise<void> {
    const { generation } = this;
    await this.deps.linkedSetup(link).check();
    if (generation !== this.generation) {
      throw new SessionChangedError();
    }
    const stored = await LocalData.open(this.deps.lock.storage);
    if (!stored || stored.server !== undefined) {
      throw new Error("No ZenMoney sign-in on this device");
    }
    await stored.data.writeLink(link);
    await this.reopen();
    // what the server holds wins over what was last agreed with another
    this.deps.settings?.reset();
    void this.syncSettings();
    this.post({ type: "signed-in-or-out" });
  }

  /** What the sign-in kept here leaves to a new one of the same account: the saves still waiting, and the notes. */
  private async carriedOver(
    signIn: SignIn,
    replica: Replica,
    source: DataSource,
    earlier: EarlierAccount | undefined,
  ): Promise<CarriedOver> {
    const stored = await LocalData.open(this.deps.lock.storage);
    if (!stored && earlier && earlier.server === signIn.server) {
      // moved into this one, which knows its people by the same numbers and emails
      const member = (await source.account?.who())?.member;
      const me = replica.list("user").find(({ id }) => id === member);
      return me?.id === earlier.member && (me?.email ?? undefined) === earlier.email ? earlier : {};
    }
    if (!stored || stored.server !== signIn.server) {
      return {};
    }
    const { data, notes } = stored;
    if (source.account) {
      // it may be another key of the same account; another person of it is another reader
      const [who, before] = [await source.account.who(), await data.readAccount()];
      const kept = placeSchema.safeParse(before?.place).data;
      const same = kept?.keyring.vault === who.vault && kept.member === who.member;
      return same ? { outbox: before?.outbox, notes } : {};
    }
    const { userId, outbox } = await data.loadCarryOver();
    // the signed-in user comes first
    return userId !== undefined && userId === replica.list("user")[0]?.id ? { outbox, notes } : {};
  }

  /** Whether the sign-in that waits for this device's lock is to an AqMoney account. */
  get holdsAccount(): boolean {
    return this.held?.account ?? false;
  }

  /**
   * Gives this device its lock: what is kept here from now on opens with `password`, its owner's face or finger, or both.
   * Keeps the sign-in that waited for it, or what an earlier version kept without one. False when the face or finger was
   * not taken: the password alone opens the app then, and without one the app still waits for its lock.
   */
  async protect(
    password: string | undefined,
    biometrics: boolean | Enrolled = false,
  ): Promise<boolean> {
    const generation = this.generation;
    const migrating = this.held === null;
    const earlier = migrating ? readEarlierNotes() : new Map<string, string>();
    const whole = await this.deps.lock.protect(password, biometrics, { migrating, notes: earlier });
    if (!whole && password === undefined) {
      return false;
    }
    if (earlier.size > 0) {
      clearEarlierNotes(earlier.keys());
    }
    if (generation !== this.generation) {
      throw new SessionChangedError();
    }
    await this.unlocked(generation);
    return whole;
  }

  /** Seals legacy plaintext notes into `data` and removes them from localStorage only after durable writes succeed. */
  private async migrateEarlierNotes(data: LocalData): Promise<void> {
    const earlier = readEarlierNotes();
    if (earlier.size === 0) {
      return;
    }
    await Promise.all([...earlier].map(([key, value]) => data.writeNote(key, value)));
    clearEarlierNotes(earlier.keys());
  }

  /** Opens the app with its password or, without one, with a face or a finger. False when it was not the right one. */
  async unlock(password?: string): Promise<boolean> {
    const generation = this.generation;
    const { lock } = this.deps;
    const right = await (password === undefined
      ? lock.unlockWithBiometrics()
      : lock.unlock(password));
    if (right) {
      if (generation !== this.generation) {
        return false;
      }
      await this.unlocked(generation);
    }
    return right;
  }

  /** What was to be kept was not. A lock with nothing behind it goes, or the next sign-in would be put behind it. */
  private async letGo(): Promise<void> {
    if ((await this.owner()) === undefined) {
      this.deps.lock.lock();
    }
    this.setState(await this.probe());
  }

  private async unlocked(generation: number): Promise<void> {
    const { held } = this;
    this.held = null;
    try {
      await held?.keep();
    } catch (error) {
      await this.letGo();
      throw error;
    }
    if (generation !== this.generation) {
      return;
    }
    const next = await this.probe();
    if (generation === this.generation) {
      this.setState(next);
    }
  }

  /**
   * Locks the app: closes what is open (including any in-flight sign-in or reconnect) and lets go of the key, here
   * and (`everywhere`) in the other tabs. What was being written is written first. There is nothing to lock in the demo.
   */
  async lock(everywhere = true): Promise<void> {
    const active = this.active;
    if (active?.mode === "demo") {
      return;
    }
    this.close();
    if (active?.data) {
      await Promise.race([
        active.data.settled(),
        new Promise((resolve) => {
          setTimeout(resolve, LOCK_WAIT_MS);
        }),
      ]);
    }
    this.deps.lock.lock();
    this.clearMutations();
    if (everywhere) {
      this.post({ type: "locked" });
    }
    this.setState(await this.probe());
  }

  /** The reader's own notes beside the data, written as they change. */
  private openNotes(data: LocalData, notes: Notes | undefined): void {
    openPrivateStorage(notes, (key, value) => {
      // the value stays for this visit when it cannot be kept
      data.writeNote(key, value).then(
        () => this.post({ type: "noted" }),
        () => {},
      );
    });
  }

  /** Another tab changed them. */
  private async rereadNotes(): Promise<void> {
    const data = this.active?.data;
    const notes = await data?.readNotes();
    if (data && this.active?.data === data) {
      this.openNotes(data, notes);
      reloadLabData();
    }
  }

  /** The synthetic dataset, in memory only; this tab remembers that the demo is on. Drops any unlocked device key. */
  async startDemo(): Promise<void> {
    const previous = this.active?.mode === "demo" ? null : this.active?.data;
    const generation = this.close();
    if (previous) {
      await Promise.race([
        previous.settled(),
        new Promise((resolve) => {
          setTimeout(resolve, LOCK_WAIT_MS);
        }),
      ]);
    }
    this.deps.lock.lock();
    this.clearMutations();
    if (generation !== this.generation) {
      throw new SessionChangedError();
    }
    const source = this.deps.demoSource();
    const replica = createReplica(source, this.publishing(source));
    await replica.sync();
    this.assertCurrent(generation, replica);
    this.activate("demo", replica, source, null, null, null);
  }

  /**
   * Deletes the sign-in and the data from this device and signs out the other tabs. An AqMoney account stays on its
   * server, and opens with its key. In the demo it only ends the demo: the demo never stored anything.
   */
  async signOut(): Promise<void> {
    const demo = this.active?.mode === "demo";
    const beforeOwner = demo ? undefined : await this.owner();
    this.close();
    forgetLabData(demo);
    if (!demo) {
      // not what another tab signed in to meanwhile
      if ((await this.owner()) === beforeOwner) {
        clearEarlierNotes();
        this.deps.settings?.reset();
        if (typeof localStorage !== "undefined") {
          try {
            localStorage.removeItem(MIRROR_CATCHUP_KEY);
          } catch {
            // blocked storage
          }
        }
        await this.deps.lock.storage.destroy();
        await platform.clearCaches().catch(() => {});
        this.post({ type: "signed-in-or-out" });
      }
    }
    this.clearMutations();
    this.setState(await this.probe());
  }

  /** The stored ZenMoney token, for the token page; null in the demo and on AqMoney, which have none. */
  async token(): Promise<string | null> {
    if (!this.active) {
      throw new NoSessionError();
    }
    if (this.active.mode === "demo") {
      return null;
    }
    const stored = await LocalData.open(this.deps.lock.storage);
    return stored && stored.server === undefined ? stored.token : null;
  }

  /**
   * Turns on "Also write to ZenMoney" with the reader's ZenMoney token, which one ZenMoney pull proves and which is
   * kept on this device until it is turned off or the reader signs out. Rejects with InvalidTokenError for a token
   * ZenMoney refuses.
   */
  async enableMirror(token: string): Promise<void> {
    const mirror = this.mirrorOf();
    try {
      await mirror.enable(token);
    } catch (error) {
      if (error instanceof ZenMoneyError && (error.status === 401 || error.status === 403)) {
        throw new InvalidTokenError(error);
      }
      throw error;
    }
    // the other tabs reopen with the mirror on, so their saves are mirrored too
    this.post({ type: "signed-in-or-out" });
  }

  /**
   * Turns the mirror off and deletes the ZenMoney token from this device, and from the server if it was saved there.
   * A server out of reach does not keep the mirror on; Settings then still shows the token as saved.
   */
  async disableMirror(): Promise<void> {
    await this.mirrorOf().disable();
    this.post({ type: "signed-in-or-out" });
    await this.active?.sync?.api.forget().catch(() => {});
  }

  /** What the open session keeps on its server. Throws without one. */
  savedSetup(): SetupApi {
    const sync = this.active?.sync;
    if (!sync) {
      throw new NoSessionError();
    }
    return sync.api;
  }

  /** Saves this session's ZenMoney token on its server, or (false) deletes what is saved there. */
  async keepToken(keep: boolean): Promise<void> {
    const setup = this.savedSetup();
    if (!keep) {
      return setup.forget();
    }
    const mirror = this.active?.mirror;
    const zenmoneyToken = mirror ? mirror.token : await this.token();
    if (!zenmoneyToken) {
      throw new Error("No ZenMoney token to save");
    }
    await setup.save({ backend: mirror ? "aqmoney" : "zenmoney", zenmoneyToken });
  }

  /** Disconnects a ZenMoney session from its server. What is saved there stays, or (`erase`) is deleted first. */
  async stopSync(erase = false): Promise<void> {
    const active = this.active;
    if (!active?.data || !active.sync || active.source.setup) {
      throw new NoSessionError();
    }
    if (erase) {
      await active.sync.api.clear();
    }
    await active.data.writeLink(null);
    this.active = { ...active, sync: null };
    this.syncServerAtom.set(null);
    this.deps.settings?.reset();
    this.post({ type: "signed-in-or-out" });
  }

  /** One round of settings between this device and the session's server, if it has one. Never rejects. */
  async syncSettings(): Promise<void> {
    const active = this.active;
    const sync = active?.sync;
    if (!sync) {
      return;
    }
    const generation = this.generation;
    const current = () => this.generation === generation && this.active === active;
    await this.deps.settings
      ?.run(sync.api, current)
      .then((ran) => {
        if (ran && current()) {
          const at = Date.now();
          this.lastSettingsSyncAt = at;
          this.post({ type: "settings-synced", at });
        }
      })
      .catch(() => {});
  }

  /**
   * Syncs both ways with the ZenMoney account this AqMoney account was copied from. With `dryRun` nothing is written
   * anywhere and the report says what a real run would do. The ZenMoney token is the one given, else the mirror's.
   * After a real run the replica takes in what it wrote.
   */
  async syncWithZenMoney(dryRun: boolean, token?: string): Promise<ZenMoneySyncReport> {
    const active = this.active;
    if (!active) {
      throw new NoSessionError();
    }
    const run = active.source.syncZenMoney;
    const zenmoneyToken = token ?? active.mirror?.token;
    if (!run || !zenmoneyToken) {
      throw new Error("No AqMoney session or no ZenMoney token to sync with");
    }
    const report = await exclusiveZenMoneySync(() => run(zenmoneyToken, dryRun));
    if (!dryRun) {
      await active.mirror?.level();
      // a failure lands in the sync status; the two servers are level either way
      await active.replica.sync().catch(() => {});
    }
    return report;
  }

  /** The people who share the open AqMoney account (docs/internals/shared-access.md). Throws without one. */
  people(): PeopleApi {
    const people = this.active?.source.people;
    if (!people) {
      throw new NoSessionError();
    }
    return people;
  }

  /** Removes a person, then shows what became of their own accounts. */
  async removePerson(id: number, accounts: Disposal): Promise<void> {
    await this.people().remove(id, accounts);
    // a failure lands in the sync status; the account holds the change either way
    await this.active?.replica.sync().catch(() => {});
  }

  /** Restores on the active backend and refreshes the local copy. */
  async restoreBackup(file: BackupPreview["file"]): Promise<ImportSummary> {
    const active = this.active;
    if (active?.mode !== "ready") {
      throw new NoSessionError();
    }
    if (active.source.restoreBackup) {
      const imported = await active.source.restoreBackup(file);
      // A pull failure lands in sync status. The server already holds the restored data.
      await active.replica.sync().catch(() => {});
      return imported;
    }
    return active.replica.restoreBackup(file);
  }

  private mirrorOf(): ZenMoneyMirror {
    const mirror = this.active?.mirror;
    if (!mirror) {
      throw new NoSessionError();
    }
    return mirror;
  }

  /** Tests only: stops listening to other tabs. */
  dispose(): void {
    this.channel?.close();
  }

  /** Reopens without asking: this tab's demo, or, unlocked, the token stored on this device. */
  private async resume(): Promise<"ready" | "demo" | "locked" | "unprotected" | null> {
    const generation = this.generation;
    if (this.deps.demoFlag.get()) {
      const source = this.deps.demoSource();
      const replica = createReplica(source, this.publishing(source));
      try {
        await replica.sync();
      } catch {
        replica.dispose();
        this.deps.demoFlag.set(false);
        return null;
      }
      if (generation !== this.generation || this.active) {
        replica.dispose();
        return null;
      }
      this.activate("demo", replica, source, null, null, null);
      return "demo";
    }
    const state = await this.deps.lock.state();
    if (state !== "open") {
      return state === "none" ? null : state;
    }
    const stored = await LocalData.open(this.deps.lock.storage);
    if (!stored) {
      return null;
    }
    if (generation !== this.generation || this.active) {
      return null;
    }
    // Recover legacy plaintext notes if an earlier upgrade crashed between sealing storage and clearing localStorage.
    await this.migrateEarlierNotes(stored.data).catch(() => {});
    if (generation !== this.generation || this.active) {
      return null;
    }
    const notes = await stored.data.readNotes();
    if (generation !== this.generation || this.active) {
      return null;
    }
    this.openNotes(stored.data, notes);
    this.openStored(stored.data, stored, stored.mirror, stored.link);
    return "ready";
  }

  /** The source of a sign-in; an AqMoney one comes with its mirror, `record` being what this device kept of it. */
  private sourceFor(
    { server, token }: SignIn,
    record: MirrorRecord | null,
    save: (record: MirrorRecord | null) => Promise<void>,
    kept: Parameters<SessionDeps["accountSource"]>[1] = {},
  ): Sources {
    if (server === undefined) {
      return { source: this.deps.source(token), mirror: null, account: null };
    }
    const mirror: ZenMoneyMirror = new ZenMoneyMirror(record, {
      client: this.deps.zenmoney,
      save,
      publish: (status) => {
        if (this.active?.mirror === mirror) {
          this.mirrorAtom.set(status);
        }
      },
      // Share catch-up cooldown across page reloads and sibling tabs in the real browser only.
      catchUpClock:
        this.deps.autoSync && typeof localStorage !== "undefined"
          ? {
              read: () => {
                try {
                  const raw = Number(localStorage.getItem(MIRROR_CATCHUP_KEY));
                  return Number.isFinite(raw) && raw > 0 ? raw : Number.NEGATIVE_INFINITY;
                } catch {
                  return Number.NEGATIVE_INFINITY;
                }
              },
              write: (at) => {
                try {
                  localStorage.setItem(MIRROR_CATCHUP_KEY, String(at));
                } catch {
                  // blocked storage
                }
              },
              clear: () => {
                try {
                  localStorage.removeItem(MIRROR_CATCHUP_KEY);
                } catch {
                  // blocked storage
                }
              },
            }
          : undefined,
    });
    const account = this.deps.accountSource({ server, token }, kept);
    return { source: mirror.wrap(account), mirror, account };
  }

  /**
   * Opens the session as soon as the token is read, so the app shell shows while the cache is still being read. The
   * screens show their placeholders until the cache fills the collections; the sync waits for it and starts from its
   * cursor.
   */
  private openStored(
    data: LocalData,
    signIn: SignIn,
    record: MirrorRecord | null,
    link: ServerLink | null,
  ): void {
    const { account, source, mirror } = this.sourceFor(
      signIn,
      record,
      (next) => data.writeMirror(next),
      { data },
    );
    const replica = createReplica(source, {
      ...this.publishing(source),
      persist: persistIn(source, data),
    });
    mirror?.attach(() => replica.list("instrument"));
    void replica.restore(account ? account.cached() : data.loadCache());
    this.activate("ready", replica, source, mirror, data, link, signIn);
    void this.takeOwnKey().catch(() => {});
    // the error lands in the sync status
    this.syncAll({ replica, source, mirror }, false).catch(() => {});
  }

  private publishing(
    source: DataSource,
  ): Pick<ReplicaOptions, "onStatus" | "onChanged" | "onSynced"> {
    const client = this.queryClient;
    return {
      onStatus: (status) => {
        client.setQueryData(syncStatusQuery().queryKey, status);
        if (status.syncing) {
          return;
        }
        if (status.error?.code === "unauthorized") {
          this.expire();
        } else if (!status.error) {
          this.unexpire();
        }
      },
      onSynced: (at, changed) => {
        this.lastSyncedAt = Math.max(this.lastSyncedAt, at);
        this.lastSyncChanged = changed;
        if (changed) {
          this.active?.resetBackoff?.();
        }
        if (this.active?.mode === "ready") {
          this.post({ type: "synced-at", at });
        }
      },
      onChanged: ({ fromCursor, diff }) => {
        if (this.active?.mode === "ready") {
          // another tab has an AqMoney account open for itself, and counts what it took in by itself
          if (!source.account && diffRowCount(diff) <= MAX_BROADCAST_ROWS) {
            this.post({ type: "synced", fromCursor, diff });
          } else {
            this.post({ type: "synced" });
          }
        }
      },
    };
  }

  private activate(
    mode: "ready" | "demo",
    replica: Replica,
    source: DataSource,
    mirror: ZenMoneyMirror | null,
    data: LocalData | null,
    link: ServerLink | null,
    signIn?: SignIn,
  ) {
    const parts = { replica, source, mirror };
    // an AqMoney session syncs with its own account, a ZenMoney one with the server it was connected to
    const server = signIn?.server ?? link?.server;
    const api = source.setup ?? (link ? this.deps.linkedSetup(link) : undefined);
    const sync = api && server !== undefined ? { api, server } : null;
    const started = this.start(parts);
    this.active = {
      mode,
      ...parts,
      data,
      sync,
      stop: started.stop,
      resetBackoff: started.resetBackoff,
    };
    this.syncServerAtom.set(sync?.server ?? null);
    openChoices(mode === "demo");
    // A stored sign-in opens before its cached user list arrives.
    replica.collections.user.onFirstReady(() => {
      if (this.active?.replica === replica) {
        openLabData(mode === "demo" ? undefined : replica.list("user")[0]?.id, signIn?.server);
      }
    });
    this.collectionsAtom.set(replica.collections);
    this.backendAtom.set(
      mode === "demo" ? null : signIn?.server === undefined ? "zenmoney" : "aqmoney",
    );
    this.mirrorAtom.set(mirror?.status ?? MIRROR_OFF);
    if (mode === "demo") {
      this.deps.demoFlag.set(true);
    }
    this.setState(mode);
  }

  /**
   * "Sync now" in the open session: the replica, then, with "Also write to ZenMoney" on, the catch-up with ZenMoney
   * without its five-minute wait. Rejects as the replica's sync does.
   */
  syncNow(): Promise<void> {
    const active = this.active;
    if (!active) {
      throw new NoSessionError();
    }
    return this.syncAll(active, true).then(() => undefined);
  }

  private async syncAll(
    { replica, source, mirror }: Pick<Active, "replica" | "source" | "mirror">,
    force: boolean,
  ): Promise<boolean> {
    // Settings rarely change remotely; local edits already push via `settings.watch`. Pull them
    // on startup, manual "Sync now", or at most every 30 minutes in the background.
    if (force || Date.now() - this.lastSettingsSyncAt >= SETTINGS_SYNC_MS) {
      void this.syncSettings();
    }
    this.lastSyncChanged = false;
    await replica.sync();
    let changed = this.lastSyncChanged;
    const run = source.syncZenMoney;
    if (mirror && run && (await mirror.catchUp(run, force))) {
      await replica.sync();
      changed ||= this.lastSyncChanged;
    }
    return changed;
  }

  /** Auto-sync and the watch on the settings, while the session is open and accepted. */
  private start(parts: Pick<Active, "replica" | "source" | "mirror">): AutoSyncHandle {
    const autoSync = this.deps.autoSync;
    const syncHandle = autoSync
      ? createAutoSync(() => this.syncAll(parts, false), autoSync, {
          lastSyncAt: () => this.lastSyncedAt,
          hasPending: () => parts.replica.status().queued > 0,
        })
      : undefined;
    const stopWatch = this.deps.settings?.watch(() => void this.syncSettings());
    return {
      stop: () => {
        syncHandle?.stop();
        stopWatch?.();
      },
      resetBackoff: () => {
        syncHandle?.resetBackoff();
      },
    };
  }

  /** The server refused the stored sign-in: keep what is open, stop syncing on its own. */
  private expire(): void {
    const active = this.active;
    if (!active) {
      return;
    }
    if (active.mode === "ready") {
      active.stop();
      this.active = { ...active, mode: "expired", stop: () => {}, resetBackoff: undefined };
      this.setState("expired");
    }
    void this.tryStagedKey(active).catch(() => {});
  }

  /** A sync went through after all (the token works again): back to syncing on its own. */
  private unexpire(): void {
    const active = this.active;
    if (active?.mode !== "expired") {
      return;
    }
    const started = this.start(active);
    this.active = {
      ...active,
      mode: "ready",
      stop: started.stop,
      resetBackoff: started.resetBackoff,
    };
    this.setState("ready");
  }

  private assertCurrent(generation: number, replica: Replica): void {
    if (generation === this.generation) {
      return;
    }
    replica.dispose();
    throw new SessionChangedError();
  }

  /** Ends the open session, if any, and clears what it published. Returns the new generation. */
  private close(): number {
    const generation = ++this.generation;
    this.lastSyncedAt = 0;
    this.lastSettingsSyncAt = 0;
    this.held?.drop();
    this.held = null;
    const active = this.active;
    if (active) {
      this.active = null;
      openPrivateStorage();
      openLabData(undefined, undefined);
      this.collectionsAtom.set(null);
      this.backendAtom.set(null);
      this.mirrorAtom.set(MIRROR_OFF);
      this.syncServerAtom.set(null);
      if (active.mode === "demo") {
        this.deps.demoFlag.set(false);
      }
      active.stop();
      active.replica.dispose();
      active.source.close?.();
      this.clearData();
    }
    return generation;
  }

  private clearData(): void {
    // Reset first so mounted observers drop the data, then remove it from the cache. Not `resetQueries`, which also
    // refetches what is mounted: without a session that only fails, and its retries would hold up a sign-out, with the
    // data still on the device.
    const filter = { queryKey: zenmoneyKeys.all };
    for (const query of this.queryClient.getQueryCache().findAll(filter)) {
      query.reset();
    }
    this.queryClient.removeQueries(filter);
  }

  /** Removes settled mutations from the cache on lock/sign-out/demo so sensitive inputs or results are not retained. */
  private clearMutations(): void {
    const cache = this.queryClient.getMutationCache();
    for (const mutation of cache.getAll()) {
      if (mutation.state.status !== "pending") {
        cache.remove(mutation);
      }
    }
  }

  private setState(state: KnownState): void {
    this.queryClient.setQueryData(this.stateQuery.queryKey, state);
  }

  private post(message: Message): void {
    this.channel?.postMessage(message);
  }

  private async receive(message: Message): Promise<void> {
    if (message.type === "synced-at") {
      this.lastSyncedAt = Math.max(this.lastSyncedAt, message.at);
      return;
    }
    if (message.type === "settings-synced") {
      this.lastSettingsSyncAt = Math.max(this.lastSettingsSyncAt, message.at);
      await this.rereadNotes();
      return;
    }
    if (message.type === "noted") {
      await this.rereadNotes();
      return;
    }
    if (message.type === "locked") {
      await this.lock(false);
      return;
    }
    if (message.type === "synced") {
      if (this.active?.mode === "ready") {
        this.lastSyncedAt = Math.max(this.lastSyncedAt, Date.now());
        if (
          message.fromCursor !== undefined &&
          message.diff !== undefined &&
          this.active.replica.applyRemote(message.fromCursor, message.diff)
        ) {
          this.active.resetBackoff?.();
          return;
        }
        this.active.replica.sync().catch(() => {});
      }
      return;
    }
    // a demo is not tied to what is stored
    if (this.active?.mode === "demo") {
      return;
    }
    await this.reopen();
  }

  /**
   * Opens what is stored on this device now: the new sign-in, or nothing after a sign-out. Also the way back to the
   * stored account after a `connect` that failed, for an app that shows both at once.
   */
  async reopen(): Promise<void> {
    this.close();
    const state = await this.probe();
    if (state === "empty") {
      forgetLabData();
    }
    this.setState(state);
  }
}

function deviceDeps(): SessionDeps {
  const { biometrics, storage, channel, autoSync, demoFlag } = platform;
  return {
    lock: new DeviceLock(storage?.() ?? memoryStorage(), biometrics),
    source: (token) => zenmoneySource(token),
    accountSource,
    zenmoney: (token) => createDiffClient({ token }),
    demoSource,
    linkedSetup,
    settings: storage ? deviceSettingsSync() : null,
    channel,
    autoSync,
    demoFlag,
  };
}

const sessions = new WeakMap<QueryClient, Session>();

/** The session of a QueryClient, created on first use. `deps` is for tests; the app never passes it. */
export function sessionFor(queryClient: QueryClient, deps?: SessionDeps): Session {
  let session = sessions.get(queryClient);
  if (!session) {
    session = new Session(queryClient, deps ?? deviceDeps());
    sessions.set(queryClient, session);
  }
  return session;
}

/** For route guards (`beforeLoad`), in the browser only. */
export const ensureSessionState = (queryClient: QueryClient): Promise<KnownState> => {
  const session = sessionFor(queryClient);
  return queryClient.ensureQueryData(session.stateQuery);
};

/** Opens the demo, closing whatever session this tab has open; for the `/demo` route. */
export const startDemo = (queryClient: QueryClient): Promise<void> =>
  sessionFor(queryClient).startDemo();

// ---- hooks ----

export function useSession(): SessionState {
  const session = sessionFor(useQueryClient());
  const { data, isError } = useQuery(session.stateQuery);
  // no readable storage (e.g. blocked by the browser): nothing to reopen; connecting will report why
  if (isError) {
    return "empty";
  }
  return data ?? "loading";
}

/** Rejects with InvalidTokenError for a token the server refuses; other errors are network or storage failures. */
export function useConnect() {
  const session = sessionFor(useQueryClient());
  return useMutation({
    mutationFn: ({ link, ...signIn }: SignIn & { link?: ServerLink }) =>
      session.connect(signIn, link),
  });
}

/** Opens the sign-in stored on this device again, after it changed or a `connect` over it failed. */
export function useReopenSession(): () => Promise<void> {
  const session = sessionFor(useQueryClient());
  return () => session.reopen();
}

/** The server the open session syncs with; null without one. */
export function useSyncServer(): string | null {
  return useSelector(sessionFor(useQueryClient()).syncServerAtom);
}

/** Connects the ZenMoney sign-in kept on this device to an AqMoney server, for syncing. */
export function useConnectServer() {
  const session = sessionFor(useQueryClient());
  return useMutation({ mutationFn: (link: ServerLink) => session.connectServer(link) });
}

/** Stops syncing; `true` deletes what is kept on the server as well. */
export function useStopSync() {
  const session = sessionFor(useQueryClient());
  return useMutation({ mutationFn: (erase: boolean) => session.stopSync(erase) });
}

/** The ZenMoney token kept on the session's server, if any. */
export function useSavedSetup() {
  const session = sessionFor(useQueryClient());
  const server = useSyncServer();
  return useQuery({
    queryKey: zenmoneyKeys.savedSetup(),
    queryFn: () => session.savedSetup().read(),
    enabled: server !== null,
    // unlike the replica, another device changes this
    staleTime: 0,
  });
}

export function useKeepToken() {
  const client = useQueryClient();
  const session = sessionFor(client);
  return useMutation({
    mutationFn: (keep: boolean) => session.keepToken(keep),
    onSettled: () => client.invalidateQueries({ queryKey: zenmoneyKeys.savedSetup() }),
  });
}

/** Which server the open session talks to: ZenMoney or AqMoney; null in the demo and while none is open. */
export function useBackend(): Backend {
  return useSelector(sessionFor(useQueryClient()).backendAtom);
}

/** The open AqMoney session's "Also write to ZenMoney": on or off, and whether ZenMoney is behind. */
export function useMirror(): MirrorStatus {
  return useSelector(sessionFor(useQueryClient()).mirrorAtom);
}

/** Turns "Also write to ZenMoney" on with a ZenMoney token; rejects with InvalidTokenError when ZenMoney refuses it. */
export function useEnableMirror() {
  const session = sessionFor(useQueryClient());
  return useMutation({ mutationFn: (token: string) => session.enableMirror(token) });
}

export function useDisableMirror() {
  const session = sessionFor(useQueryClient());
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => session.disableMirror(),
    onSettled: () => client.invalidateQueries({ queryKey: zenmoneyKeys.savedSetup() }),
  });
}

/** One run of the two-way sync with ZenMoney, a dry run or the real one; see `Session.syncWithZenMoney`. */
export function useSyncWithZenMoney() {
  const session = sessionFor(useQueryClient());
  return useMutation({
    mutationFn: (input: { dryRun: boolean; token?: string }) =>
      session.syncWithZenMoney(input.dryRun, input.token),
  });
}

/** Writes a backup file into the open account. */
export function useRestoreBackup() {
  const session = sessionFor(useQueryClient());
  return useMutation({ mutationFn: (file: BackupPreview["file"]) => session.restoreBackup(file) });
}

/** The people who share the open AqMoney account, its owner first; nothing for any other session. */
export function usePeople() {
  const session = sessionFor(useQueryClient());
  const aqmoney = useBackend() === "aqmoney";
  return useQuery({
    queryKey: zenmoneyKeys.people(),
    queryFn: () => session.people().list(),
    enabled: aqmoney,
    networkMode: "always", // the list is in the account, which is on this device
  });
}

/** Whether the signed-in person owns the account and may do what only an owner does: false for one it is shared with. */
export function useIsOwner(): boolean {
  const { data } = usePeople();
  // until the list is in, and outside AqMoney, nobody is held back: the account refuses the others anyway
  return data?.people.find((person) => person.id === data.user)?.owner ?? true;
}

/** Invites and removes people; each refreshes the list. Only the owner's calls go through. */
export function useManagePeople() {
  const queryClient = useQueryClient();
  const session = sessionFor(queryClient);
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: zenmoneyKeys.people() });
  return {
    invite: useMutation({
      mutationFn: (name: string) => session.people().invite(name),
      onSuccess,
    }),
    inviteAgain: useMutation({
      mutationFn: (id: number) => session.people().inviteAgain(id),
      onSuccess,
    }),
    remove: useMutation({
      mutationFn: (input: { id: number; accounts: Disposal }) =>
        session.removePerson(input.id, input.accounts),
      onSuccess,
    }),
  };
}

/** Opens the account of a key, or resolves with what comes first; see `Session.openAccount`. */
export function useOpenAccount() {
  const session = sessionFor(useQueryClient());
  return useMutation({
    mutationFn: ({
      anyway = false,
      lock,
      ...signIn
    }: Required<SignIn> & { anyway?: boolean; lock?: Enrolled | undefined }) =>
      session.openAccount(signIn, { anyway, lock }),
  });
}

/** Makes an empty account on a server, ours unless another is named; see `Session.makeAccount`. */
export function useMakeAccount() {
  const session = sessionFor(useQueryClient());
  return useMutation({ mutationFn: (server: string | undefined) => session.makeAccount(server) });
}

/** Fills a new account and opens it; see `Session.startAccount`. */
export function useStartAccount() {
  const session = sessionFor(useQueryClient());
  return useMutation({
    mutationFn: ({ signIn, ...start }: Start & { signIn: Required<SignIn> }) =>
      session.startAccount(signIn, start),
  });
}

/** Moves an account with an email and a password; see `Session.moveAccount`. */
export function useMoveAccount() {
  const session = sessionFor(useQueryClient());
  return useMutation({
    mutationFn: ({
      server,
      ...credentials
    }: {
      server: string;
      email: string;
      password: string;
      withMembers?: boolean;
    }) => session.moveAccount(server, credentials),
  });
}

export function useReplaceAccountKey() {
  const session = sessionFor(useQueryClient());
  return useMutation({ mutationFn: () => session.replaceAccountKey() });
}

/** Deletes the open AqMoney account from its server, and everything on this device. */
export function useDeleteAccount() {
  const session = sessionFor(useQueryClient());
  return useMutation({ mutationFn: () => session.deleteAccount() });
}

/** The account key, or null without one. It is in memory for as long as a component shows it. */
export function useAccountKey() {
  const session = sessionFor(useQueryClient());
  return useQuery({
    queryKey: zenmoneyKeys.accountKey(),
    queryFn: () => session.accountKey(),
    networkMode: "always",
    staleTime: 0,
    gcTime: 0,
  });
}

/** The passkeys that open the reader's account key on another device. */
export function usePasskeys() {
  const session = sessionFor(useQueryClient());
  const server = useSyncServer();
  return useQuery({
    queryKey: zenmoneyKeys.passkeys(),
    queryFn: () => session.savedSetup().passkeys(),
    enabled: server !== null,
    // another device changes this
    staleTime: 0,
  });
}

/** See `Session.addPasskey`. Not a mutation: the secret is held only by what made the passkey. */
export function useAddPasskey() {
  const client = useQueryClient();
  const session = sessionFor(client);
  return async (passkey: NewPasskey): Promise<void> => {
    await session.addPasskey(passkey);
    await client.invalidateQueries({ queryKey: zenmoneyKeys.passkeys() });
  };
}

export function useRemovePasskey() {
  const client = useQueryClient();
  const session = sessionFor(client);
  return useMutation({
    mutationFn: (id: string) => session.savedSetup().removePasskey(id),
    onSettled: () => client.invalidateQueries({ queryKey: zenmoneyKeys.passkeys() }),
  });
}

/** The server of an account with an email and a password this device was signed in to: it has to be moved. */
export function useEarlierServer(): string | null {
  const session = sessionFor(useQueryClient());
  return (
    useQuery({
      queryKey: sessionKeys.earlierServer(),
      queryFn: () => session.earlierServer(),
      networkMode: "always",
    }).data ?? null
  );
}

/** Signs out, deleting everything this device stored; in the demo, ends the demo. */
export function useSignOut() {
  const session = sessionFor(useQueryClient());
  return useMutation({ mutationFn: () => session.signOut() });
}

/**
 * Reads the stored token when asked (null in the demo). Not a query: the token is held only by the component that
 * shows it, and goes when that lets it go.
 */
export function useReadToken(): () => Promise<string | null> {
  const session = sessionFor(useQueryClient());
  return () => session.token();
}

// ---- for the entity modules ----

/**
 * The open session's collections, which screens read through `rows.ts`; null while none is open. Each collection is
 * ready once the cache or the first sync has filled it.
 */
export function useCollections(): Collections | null {
  return useSelector(sessionFor(useQueryClient()).collectionsAtom);
}

/** The open replica for mutations. Throws NoSessionError when none is open. */
export function useReplica(): () => Replica {
  const session = sessionFor(useQueryClient());
  return () => session.replica();
}

const isList = <T>(value: T | ReadonlyArray<T>): value is ReadonlyArray<T> => Array.isArray(value);

/** One row or several, as the array a save takes. */
export const toRows = <T>(rows: T | ReadonlyArray<T>): Array<T> =>
  isList(rows) ? [...rows] : [rows];
