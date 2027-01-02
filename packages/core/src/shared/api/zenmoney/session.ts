// Session lifecycle: nothing stored, locked (the app's password opens it, shared/lock), unprotected (signed in, and the
// reader has yet to choose that password), ready (a sign-in on this device), expired (a token the server no longer accepts),
// or the demo. The server is ZenMoney, or an AqMoney server reached with OAuth tokens (shared/api/aqmoney), which
// speaks the same protocol; the stored sign-in says which. The engine lives outside React, one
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
//   On an AqMoney server a 401 first refreshes the tokens (aqmoney/oauth.ts); only a refused refresh expires.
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

import type { BackupPreview } from "#/lib/backup-file.ts";
import {
  forgetLabData,
  openChoices,
  openLabData,
  reloadLabData,
} from "#/lib/device-preferences.ts";
import { platform } from "#/platform.ts";
import { DeviceLock } from "#/shared/lock/device-lock.ts";
import {
  clearEarlierNotes,
  openPrivateStorage,
  readEarlierNotes,
} from "#/shared/lock/private-storage.ts";
import type { Notes } from "#/shared/lock/private-storage.ts";
import { deviceSettingsSync } from "#/shared/settings-sync/settings.ts";
import type { SettingsSync } from "#/shared/settings-sync/settings.ts";

import type {
  ImportSummary,
  MemberAccounts,
  MembersApi,
  SetupApi,
  ZenMoneySyncReport,
} from "#/shared/api/aqmoney/account.ts";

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
} from "./replica.ts";
import type { ReceiptDetails } from "./receipts.ts";
import { diffResponseSchema, ENTITY_NAMES } from "./schema.ts";
import type { DiffResponse } from "./schema.ts";
import { aqmoneySource, demoSource, linkedServer, zenmoneySource } from "./source.ts";
import type { DataSource, LinkedServer } from "./source.ts";
import { LocalData, memoryStorage, OWNER } from "./storage.ts";
import type {
  AqMoneySignIn,
  CarriedOver,
  MirrorRecord,
  ServerLink,
  SignIn,
  SignInStore,
} from "./storage.ts";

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
  /** An AqMoney server; `store` keeps the tokens it rotates. */
  aqmoneySource: (token: string, aqmoney: AqMoneySignIn, store: SignInStore) => DataSource;
  demoSource: () => DataSource;
  /** A ZenMoney session's server for what syncs; `data` keeps the tokens it rotates. */
  linkedServer: (link: ServerLink, data: LocalData) => LinkedServer;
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
  readonly sync: (LinkedServer & { server: string }) | null;
  readonly data: LocalData | null;
}

/** What is not kept yet, for this device has no password, or is locked. */
interface Held {
  readonly keep: () => Promise<void>;
  readonly drop: () => void;
}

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
  /** Most recent settings sync across tabs, to throttle background `/v1/preferences` polls. */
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
   * has a password: the state is `unprotected` until `protect` chose one, and this resolves after that.
   */
  async connect(signIn: SignIn, link: ServerLink | null = null): Promise<void> {
    const generation = this.close();
    const beforeOwner = (await this.deps.lock.storage.read(OWNER, z.string())) ?? null;
    if (generation !== this.generation) {
      throw new SessionChangedError();
    }
    // Tokens rotated before the sign-in is stored are kept here, then stored with it.
    let data: LocalData | null = null;
    let latest = signIn;
    const { source, mirror } = this.sourceFor(
      signIn,
      {
        read: async () => (data ? data.readSignIn() : latest),
        write: async (next) => {
          latest = next;
          await data?.writeSignIn(next);
        },
      },
      null,
      async (record) => data?.writeMirror(record),
    );
    const replica = createReplica(source, this.publishing());
    mirror?.attach(() => replica.list("instrument"));
    try {
      await replica.sync();
    } catch (error) {
      replica.dispose();
      this.clearData();
      if (error instanceof ZenMoneyError && (error.status === 401 || error.status === 403)) {
        throw new InvalidTokenError(error);
      }
      throw error;
    }
    this.assertCurrent(generation, replica);
    const keep = async () => {
      this.assertCurrent(generation, replica);
      const { notes, outbox = [] } = await this.carriedOver(signIn, replica);
      this.assertCurrent(generation, replica);
      const stored = await LocalData.create(this.deps.lock.storage, latest, {
        notes,
        outbox,
        link,
        expectedOwner: beforeOwner,
      });
      data = stored;
      this.post({ type: "signed-in-or-out" });
      this.assertCurrent(generation, replica);
      if (outbox.length > 0) {
        replica.load({ ...replica.snapshot(), outbox });
      }
      await replica.attachPersistence((changes) => stored.writeCache(changes));
      this.assertCurrent(generation, replica);
      this.openNotes(stored, notes);
      // another account: its server's settings win over what was last agreed with another
      this.deps.settings?.reset();
      this.activate("ready", replica, source, mirror, stored, link, signIn);
      void this.syncSettings();
      // the error lands in the sync status
      if (outbox.length > 0) {
        replica.sync().catch(() => {});
      }
    };
    await this.whenOpen(keep, () => replica.dispose());
  }

  /** Does `keep` now, or once the reader gave this device's password. Rejects when something else took its place. */
  private async whenOpen(keep: () => Promise<void>, drop = () => {}): Promise<void> {
    const generation = this.generation;
    const state = await this.deps.lock.state();
    if (generation !== this.generation) {
      drop();
      throw new SessionChangedError();
    }
    if (state === "open") {
      return keep();
    }
    await new Promise<void>((resolve, reject) => {
      this.held = {
        keep: () => keep().then(resolve, reject),
        drop: () => {
          drop();
          reject(new SessionChangedError());
        },
      };
      this.setState(state === "locked" ? "locked" : "unprotected");
    });
  }

  /** Connects the ZenMoney sign-in kept on this device to an AqMoney server, for syncing, and opens it again. */
  connectServer(link: ServerLink): Promise<void> {
    return this.whenOpen(async () => {
      const stored = await LocalData.open(this.deps.lock.storage);
      if (!stored || stored.aqmoney) {
        throw new Error("No ZenMoney sign-in on this device");
      }
      await stored.data.writeLink(link);
      await this.reopen();
      // what the server holds wins over what was last agreed with another
      this.deps.settings?.reset();
      void this.syncSettings();
      this.post({ type: "signed-in-or-out" });
    });
  }

  /** What the sign-in kept here leaves to a new one of the same account: the saves still waiting, and the notes. */
  private async carriedOver(signIn: SignIn, replica: Replica): Promise<CarriedOver> {
    const stored = await LocalData.open(this.deps.lock.storage);
    if (!stored || stored.aqmoney?.server !== signIn.aqmoney?.server) {
      return {};
    }
    const { userId, outbox } = await stored.data.loadCarryOver();
    // the signed-in user comes first
    return userId !== undefined && userId === replica.list("user")[0]?.id
      ? { outbox, notes: stored.notes }
      : {};
  }

  /**
   * Makes `password` this device's, and its owner's face or finger too if asked: what is kept here from now on opens
   * with them. Keeps the sign-in that waited for it, or what an earlier version kept without one. False when the
   * password is set and the face or finger is not.
   */
  async protect(password: string, withBiometrics = false): Promise<boolean> {
    const generation = this.generation;
    const migrating = this.held === null;
    const earlier = migrating ? readEarlierNotes() : new Map<string, string>();
    const whole = await this.deps.lock.protect(password, withBiometrics, {
      migrating,
      notes: earlier,
    });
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

  private async unlocked(generation: number): Promise<void> {
    const { held } = this;
    this.held = null;
    await held?.keep();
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
    const replica = createReplica(source, this.publishing());
    await replica.sync();
    this.assertCurrent(generation, replica);
    this.activate("demo", replica, source, null, null, null);
  }

  /**
   * Deletes the token and every cached row from this device, ends an AqMoney sign-in on its server and signs out the other tabs. In the demo it only ends
   * the demo: the demo never stored anything.
   */
  async signOut(): Promise<void> {
    const demo = this.active?.mode === "demo";
    const beforeOwner = demo
      ? undefined
      : await this.deps.lock.storage.read(OWNER, z.string()).catch(() => undefined);
    // a server out of reach or unreadable storage must not keep the reader signed in here
    await this.active?.source.revoke?.().catch(() => {});
    if (this.active?.data) {
      await this.active.sync?.revoke().catch(() => {});
    }
    this.close();
    forgetLabData(demo);
    if (!demo) {
      const currentOwner = await this.deps.lock.storage
        .read(OWNER, z.string())
        .catch(() => undefined);
      // Do not destroy storage if another tab replaced the sign-in while token revocation was pending.
      if (currentOwner === beforeOwner) {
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
    return stored && !stored.aqmoney ? stored.token : null;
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

  /** Disconnects a ZenMoney session from its server. What is saved there stays. */
  async stopSync(): Promise<void> {
    const active = this.active;
    if (!active?.data || !active.sync || active.source.setup) {
      throw new NoSessionError();
    }
    await active.sync.revoke().catch(() => {});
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
   * anywhere and the report says what a real run would do. The ZenMoney token is the one given, else the mirror's;
   * the AqMoney server uses it for this request only. After a real run the replica pulls what the server wrote.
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

  /** The open AqMoney account's members (docs/internals/shared-access.md). Throws without an AqMoney session. */
  members(): MembersApi {
    const members = this.active?.source.members;
    if (!members) {
      throw new NoSessionError();
    }
    return members;
  }

  /**
   * Removes a member, then pulls what the server changed: their personal accounts, disposed of as asked.
   */
  async removeMember(id: number, accounts: MemberAccounts): Promise<void> {
    await this.members().remove(id, accounts);
    // a failure lands in the sync status; the server holds the change either way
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
      const replica = createReplica(source, this.publishing());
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
    signIn: SignIn,
    store: SignInStore,
    record: MirrorRecord | null,
    save: (record: MirrorRecord | null) => Promise<void>,
  ) {
    if (!signIn.aqmoney) {
      return { source: this.deps.source(signIn.token), mirror: null };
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
    const source = mirror.wrap(this.deps.aqmoneySource(signIn.token, signIn.aqmoney, store));
    return { source, mirror };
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
    const { source, mirror } = this.sourceFor(
      signIn,
      {
        read: () => data.readSignIn(),
        write: (next) => data.writeSignIn(next),
      },
      record,
      (next) => data.writeMirror(next),
    );
    const replica = createReplica(source, {
      ...this.publishing(),
      persist: (changes) => data.writeCache(changes),
    });
    mirror?.attach(() => replica.list("instrument"));
    void replica.restore(data.loadCache());
    this.activate("ready", replica, source, mirror, data, link, signIn);
    // the error lands in the sync status
    this.syncAll({ replica, source, mirror }, false).catch(() => {});
  }

  private publishing(): Pick<ReplicaOptions, "onStatus" | "onChanged" | "onSynced"> {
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
          if (diffRowCount(diff) <= MAX_BROADCAST_ROWS) {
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
    // an AqMoney session syncs with its own server, a ZenMoney one with the server it was connected to
    const server = signIn?.aqmoney?.server ?? link?.server;
    const linked = signIn?.aqmoney
      ? source.setup && { api: source.setup, revoke: async () => {} }
      : link && data && this.deps.linkedServer(link, data);
    const sync = linked && server ? { ...linked, server } : null;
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
        openLabData(
          mode === "demo" ? undefined : replica.list("user")[0]?.id,
          signIn?.aqmoney?.server,
        );
      }
    });
    this.collectionsAtom.set(replica.collections);
    this.backendAtom.set(mode === "demo" ? null : signIn?.aqmoney ? "aqmoney" : "zenmoney");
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

  /** ZenMoney refused the stored token: keep what is open, stop syncing on its own. */
  private expire(): void {
    const active = this.active;
    if (active?.mode !== "ready") {
      return;
    }
    active.stop();
    this.active = { ...active, mode: "expired", stop: () => {}, resetBackoff: undefined };
    this.setState("expired");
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
    aqmoneySource: (token, aqmoney, store) => aqmoneySource(token, aqmoney, store),
    zenmoney: (token) => createDiffClient({ token }),
    demoSource,
    linkedServer: (link, data) =>
      linkedServer(link, { read: () => data.readLink(), write: (next) => data.writeLink(next) }),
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

export function useStopSync() {
  const session = sessionFor(useQueryClient());
  return useMutation({ mutationFn: () => session.stopSync() });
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

/** The people who share the open AqMoney account, the main user first; nothing for any other session. */
export function useMembers() {
  const session = sessionFor(useQueryClient());
  const aqmoney = useBackend() === "aqmoney";
  return useQuery({
    queryKey: zenmoneyKeys.members(),
    queryFn: () => session.members().list(),
    enabled: aqmoney,
  });
}

/** Whether the signed-in user may manage members and what else is the main user's: false for a member. */
export function useIsMainUser(): boolean {
  const { data } = useMembers();
  // until the list is in, and outside AqMoney, nobody is held back: the server refuses a member anyway
  return data?.members.find((member) => member.id === data.user)?.main ?? true;
}

/** Adds, re-passwords and removes members; each refreshes the list. Only the main user's calls go through. */
export function useManageMembers() {
  const queryClient = useQueryClient();
  const session = sessionFor(queryClient);
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: zenmoneyKeys.members() });
  return {
    add: useMutation({
      mutationFn: (member: { email: string; name: string; password: string }) =>
        session.members().add(member),
      onSuccess,
    }),
    setPassword: useMutation({
      mutationFn: (input: { id: number; password: string }) =>
        session.members().setPassword(input.id, input.password),
      onSuccess,
    }),
    remove: useMutation({
      mutationFn: (input: { id: number; accounts: MemberAccounts }) =>
        session.removeMember(input.id, input.accounts),
      onSuccess,
    }),
  };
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
