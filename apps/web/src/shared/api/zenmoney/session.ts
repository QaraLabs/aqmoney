// Session lifecycle: nothing stored, ready (a sign-in on this device), expired (a token the server no longer accepts),
// or the demo. The server is ZenMoney, or an AqMoney server reached with OAuth tokens (shared/api/aqmoney), which
// speaks the same protocol; the stored sign-in says which. The engine lives outside React, one
// per QueryClient. The open replica's TanStack DB collections are in `collectionsAtom`; the entity modules read them
// with live queries through `useCollections()`, and get null while no session is open.
//
// Wiring (for the app shell):
// - Nothing to register. The controller is created lazily for the QueryClient the hooks find through
//   `useQueryClient()`, i.e. the one `src/router.tsx` already provides through its `Wrap`.
//   Non-hook code (route `beforeLoad`) reaches the same controller with `ensureSessionState(context.queryClient)`.
// - Routes that render finance data must not render on the server: set `ssr: false` on them (or on their layout).
//   The token and the data are in IndexedDB (see storage.ts), so the session state is only known in the browser; on
//   the server `useSession()` stays 'loading'.
// - Gate routes on `useSession()` / `ensureSessionState()`: 'empty' -> connect screen (a token, or "try the demo"
//   linking to `/demo`, whose route calls `startDemo()`), 'ready', 'expired' or 'demo' -> the app. A stored token reopens on load: the cache
//   shows first, then a background sync.
// - Expired: a sync answered 401/403. The cached data stays open, auto-sync stops, and the app asks the reader to
//   connect again, which replaces the token and the data. A later sync that succeeds (a manual one) makes it ready.
//   On an AqMoney server a 401 first refreshes the tokens (aqmoney/oauth.ts); only a refused refresh expires.
// - Demo mode: `startDemo(queryClient)` (the `/demo` route) loads the synthetic dataset in memory. Only "the demo is on" is kept, in
//   this tab's sessionStorage, so a reload re-enters the demo with a fresh dataset (edits made in it are lost);
//   `useSignOut()` ends it.
// - Signing out deletes the token and every cached row from this device and signs out every tab.
// - Auto-sync (start, focus, visibility, every 60 s while visible) and cross-tab catch-up start with the session and
//   stop with it. Nothing to mount.
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { createAtom, useSelector } from "@tanstack/react-store";
import { z } from "zod/mini";

import { DEMO_FLAG_KEY } from "#/lib/boot.ts";

import { ZenMoneyError } from "./client";
import { sessionKeys, syncStatusQuery, zenmoneyKeys } from "./keys";
import {
  browserAutoSyncEnv,
  createReplica,
  startAutoSync,
  type AutoSyncEnv,
  type Collections,
  type Replica,
  type ReplicaOptions,
} from "./replica";
import type { ReceiptDetails } from "./receipts";
import { aqmoneySource, demoSource, zenmoneySource, type DataSource } from "./source";
import {
  deleteEncryptedVault,
  indexedDbStorage,
  LocalData,
  type AqMoneySignIn,
  type DataStorage,
  type SignIn,
  type SignInStore,
} from "./storage";

export type { SignIn } from "./storage";
/** Which server the open session talks to; null while none is open and in the demo. */
export type Backend = "zenmoney" | "aqmoney" | null;

export type SessionState = "loading" | "empty" | "ready" | "expired" | "demo";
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
  storage: DataStorage;
  source: (token: string) => DataSource;
  /** An AqMoney server; `store` keeps the tokens it rotates. */
  aqmoneySource: (token: string, aqmoney: AqMoneySignIn, store: SignInStore) => DataSource;
  demoSource: () => DataSource;
  /** Tabs tell each other about syncs and sign-ins. Null: this tab only. */
  channel: (() => BroadcastChannel) | null;
  /** Null: no auto-sync (tests, server). */
  autoSync: AutoSyncEnv | null;
  /** "The demo is on" for this tab only (sessionStorage in the browser), so a reload re-enters it. */
  demoFlag: { get(): boolean; set(on: boolean): void };
}

const messageSchema = z.discriminatedUnion("type", [
  /** Another tab pulled or pushed changes: catch up with a cheap incremental sync. */
  z.object({ type: z.literal("synced") }),
  /** Another tab signed in or out: what this tab has open may no longer be what is stored. */
  z.object({ type: z.literal("signed-in-or-out") }),
]);
type Message = z.infer<typeof messageSchema>;

interface Active {
  readonly mode: "ready" | "expired" | "demo";
  readonly replica: Replica;
  /** Holds the token; the session keeps it nowhere else. */
  readonly source: DataSource;
  readonly stop: () => void;
}

export class Session {
  private active: Active | null = null;
  /** Bumped on every transition; an operation that started under another generation must not activate. */
  private generation = 0;
  private readonly channel: BroadcastChannel | null;
  /** The open replica's collections; null while no session is open. */
  readonly collectionsAtom = createAtom<Collections | null>(null);
  readonly backendAtom = createAtom<Backend>(null);
  readonly stateQuery;

  constructor(
    private readonly queryClient: QueryClient,
    private readonly deps: SessionDeps,
  ) {
    queryClient.setQueryDefaults(zenmoneyKeys.all, {
      staleTime: Infinity,
      gcTime: Infinity,
      structuralSharing: false,
    });
    this.stateQuery = queryOptions({
      queryKey: sessionKeys.state(),
      queryFn: (): Promise<KnownState> => this.probe(),
      staleTime: Infinity,
      gcTime: Infinity,
      retry: false,
    });
    this.channel = deps.channel?.() ?? null;
    this.channel?.addEventListener("message", (event) => {
      const parsed = messageSchema.safeParse(event.data);
      if (parsed.success) void this.receive(parsed.data);
    });
  }

  /** The state without the network: what is open, else what reopens on its own (this tab's demo, a stored token). */
  async probe(): Promise<KnownState> {
    const active = this.active;
    if (active) return active.mode;
    const resumed = await this.resume();
    // another transition may have opened a session meanwhile; it wins
    return this.active?.mode ?? resumed ?? "empty";
  }

  /** The open replica. Throws NoSessionError when none is open. */
  replica(): Replica {
    if (!this.active) throw new NoSessionError();
    return this.active.replica;
  }

  /** A receipt's items, asked of ZenMoney with this session's token. Throws NoSessionError when none is open. */
  receipt(code: string): Promise<ReceiptDetails> {
    if (!this.active) throw new NoSessionError();
    return this.active.source.receipt(code);
  }

  /** Validates the sign-in with a first full sync, then stores it with the replica. */
  async connect(signIn: SignIn): Promise<void> {
    const generation = await this.close();
    // Tokens rotated before the sign-in is stored are kept here, then stored with it.
    let data: LocalData | undefined;
    let latest = signIn;
    const source = this.sourceFor(signIn, {
      read: async () => (data ? data.readSignIn() : latest),
      write: async (next) => {
        latest = next;
        await data?.writeSignIn(next);
      },
    });
    const replica = createReplica(source, this.publishing());
    try {
      await replica.sync();
    } catch (error) {
      replica.dispose();
      await this.clearData();
      if (error instanceof ZenMoneyError && (error.status === 401 || error.status === 403)) {
        throw new InvalidTokenError(error);
      }
      throw error;
    }
    this.assertCurrent(generation, replica);
    const stored = await LocalData.create(this.deps.storage, latest.token, latest.aqmoney);
    data = stored;
    this.post({ type: "signed-in-or-out" });
    this.assertCurrent(generation, replica);
    await replica.attachPersistence((changes) => stored.writeCache(changes));
    this.assertCurrent(generation, replica);
    this.activate("ready", replica, source, false, signIn);
  }

  /** The synthetic dataset, in memory only; this tab remembers that the demo is on. */
  async startDemo(): Promise<void> {
    const generation = await this.close();
    const source = this.deps.demoSource();
    const replica = createReplica(source, this.publishing());
    await replica.sync();
    this.assertCurrent(generation, replica);
    this.activate("demo", replica, source, false);
  }

  /**
   * Deletes the token and every cached row from this device and signs out the other tabs. In the demo it only ends
   * the demo: the demo never stored anything.
   */
  async signOut(): Promise<void> {
    const demo = this.active?.mode === "demo";
    await this.close();
    if (!demo) {
      await this.deps.storage.destroy();
      this.post({ type: "signed-in-or-out" });
    }
    this.setState(await this.probe());
  }

  /** The stored ZenMoney token, for the token page; null in the demo and on AqMoney, which have none. */
  async token(): Promise<string | null> {
    if (!this.active) throw new NoSessionError();
    if (this.active.mode === "demo") return null;
    const stored = await LocalData.open(this.deps.storage);
    return stored && !stored.aqmoney ? stored.token : null;
  }

  /** Tests only: stops listening to other tabs. */
  dispose(): void {
    this.channel?.close();
  }

  /** Reopens without asking: this tab's demo, or the token stored on this device. */
  private async resume(): Promise<"ready" | "demo" | null> {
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
      this.activate("demo", replica, source, false);
      return "demo";
    }
    const stored = await LocalData.open(this.deps.storage);
    if (!stored) return null;
    if (generation !== this.generation || this.active) return null;
    this.openStored(stored.data, stored);
    return "ready";
  }

  private sourceFor(signIn: SignIn, store: SignInStore): DataSource {
    return signIn.aqmoney
      ? this.deps.aqmoneySource(signIn.token, signIn.aqmoney, store)
      : this.deps.source(signIn.token);
  }

  /**
   * Opens the session as soon as the token is read, so the app shell shows while the cache is still being read. The
   * screens show their placeholders until the cache fills the collections; the sync waits for it and starts from its
   * cursor.
   */
  private openStored(data: LocalData, signIn: SignIn): void {
    const source = this.sourceFor(signIn, {
      read: () => data.readSignIn(),
      write: (next) => data.writeSignIn(next),
    });
    const replica = createReplica(source, {
      ...this.publishing(),
      persist: (changes) => data.writeCache(changes),
    });
    void replica.restore(data.loadCache());
    this.activate("ready", replica, source, true, signIn);
  }

  private publishing(): Pick<ReplicaOptions, "onStatus" | "onChanged"> {
    const client = this.queryClient;
    return {
      onStatus: (status) => {
        client.setQueryData(syncStatusQuery().queryKey, status);
        if (status.syncing) return;
        if (status.error?.code === "unauthorized") this.expire();
        else if (!status.error) this.unexpire();
      },
      onChanged: () => {
        if (this.active?.mode === "ready") this.post({ type: "synced" });
      },
    };
  }

  private activate(
    mode: "ready" | "demo",
    replica: Replica,
    source: DataSource,
    sync: boolean,
    signIn?: SignIn,
  ) {
    this.active = { mode, replica, source, stop: this.startAutoSync(replica) };
    this.collectionsAtom.set(replica.collections);
    this.backendAtom.set(mode === "demo" ? null : signIn?.aqmoney ? "aqmoney" : "zenmoney");
    if (mode === "demo") this.deps.demoFlag.set(true);
    this.setState(mode);
    // the error lands in the sync status
    if (sync) replica.sync().catch(() => {});
  }

  private startAutoSync(replica: Replica): () => void {
    const autoSync = this.deps.autoSync;
    return autoSync ? startAutoSync(() => replica.sync(), autoSync) : () => {};
  }

  /** ZenMoney refused the stored token: keep what is open, stop syncing on its own. */
  private expire(): void {
    const active = this.active;
    if (active?.mode !== "ready") return;
    active.stop();
    this.active = { ...active, mode: "expired", stop: () => {} };
    this.setState("expired");
  }

  /** A sync went through after all (the token works again): back to syncing on its own. */
  private unexpire(): void {
    const active = this.active;
    if (active?.mode !== "expired") return;
    this.active = { ...active, mode: "ready", stop: this.startAutoSync(active.replica) };
    this.setState("ready");
  }

  private assertCurrent(generation: number, replica: Replica): void {
    if (generation === this.generation) return;
    replica.dispose();
    throw new SessionChangedError();
  }

  /** Ends the open session, if any, and clears what it published. Returns the new generation. */
  private async close(): Promise<number> {
    const generation = ++this.generation;
    const active = this.active;
    if (active) {
      this.active = null;
      this.collectionsAtom.set(null);
      this.backendAtom.set(null);
      if (active.mode === "demo") this.deps.demoFlag.set(false);
      active.stop();
      active.replica.dispose();
      await this.clearData();
    }
    return generation;
  }

  private async clearData(): Promise<void> {
    // reset first so mounted observers drop the data, then remove it from the cache
    await this.queryClient.resetQueries({ queryKey: zenmoneyKeys.all });
    this.queryClient.removeQueries({ queryKey: zenmoneyKeys.all });
  }

  private setState(state: KnownState): void {
    this.queryClient.setQueryData(this.stateQuery.queryKey, state);
  }

  private post(message: Message): void {
    this.channel?.postMessage(message);
  }

  private async receive(message: Message): Promise<void> {
    if (message.type === "synced") {
      if (this.active?.mode === "ready") this.active.replica.sync().catch(() => {});
      return;
    }
    // a demo is not tied to what is stored
    if (this.active?.mode === "demo") return;
    // reopen what is stored now: the new sign-in, or nothing after a sign-out
    await this.close();
    this.setState(await this.probe());
  }
}

function defaultDeps(): SessionDeps {
  const browser = typeof window !== "undefined";
  // the encrypted vault of earlier versions is not migrated; connecting again rebuilds the data
  if (browser) deleteEncryptedVault().catch(() => {});
  return {
    storage: indexedDbStorage(),
    source: (token) => zenmoneySource(token),
    aqmoneySource: (token, aqmoney, store) => aqmoneySource(token, aqmoney, store),
    demoSource,
    channel:
      browser && typeof BroadcastChannel !== "undefined"
        ? () => new BroadcastChannel("aqmoney")
        : null,
    autoSync: browser ? browserAutoSyncEnv() : null,
    demoFlag: {
      // sessionStorage is per tab and gone with it; blocked storage (or the server) means no demo to reopen
      get: () => {
        try {
          return sessionStorage.getItem(DEMO_FLAG_KEY) === "on";
        } catch {
          return false;
        }
      },
      set: (on) => {
        try {
          if (on) sessionStorage.setItem(DEMO_FLAG_KEY, "on");
          else sessionStorage.removeItem(DEMO_FLAG_KEY);
        } catch {
          // not remembered: a reload leaves the demo
        }
      },
    },
  };
}

const sessions = new WeakMap<QueryClient, Session>();

/** The session of a QueryClient, created on first use. `deps` is for tests; the app never passes it. */
export function sessionFor(queryClient: QueryClient, deps?: SessionDeps): Session {
  let session = sessions.get(queryClient);
  if (!session) {
    session = new Session(queryClient, deps ?? defaultDeps());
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
  if (isError) return "empty";
  return data ?? "loading";
}

/** Rejects with InvalidTokenError for a token the server refuses; other errors are network or storage failures. */
export function useConnect() {
  const session = sessionFor(useQueryClient());
  return useMutation({ mutationFn: (input: SignIn) => session.connect(input) });
}

/** Which server the open session talks to: ZenMoney or AqMoney; null in the demo and while none is open. */
export function useBackend(): Backend {
  return useSelector(sessionFor(useQueryClient()).backendAtom);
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
 * The open session's collections, for live queries; null while none is open. Each collection is ready once the cache
 * or the first sync has filled it.
 */
export function useCollections(): Collections | null {
  return useSelector(sessionFor(useQueryClient()).collectionsAtom);
}

/** A live query's result as the entity hooks return it: no data until the query is ready. */
export function liveResult<T>(query: { data: T; isReady: boolean }): {
  data: T | undefined;
  isPending: boolean;
} {
  return { data: query.isReady ? query.data : undefined, isPending: !query.isReady };
}

/** The open replica for mutations. Throws NoSessionError when none is open. */
export function useReplica(): () => Replica {
  const session = sessionFor(useQueryClient());
  return () => session.replica();
}

const isList = <T>(value: T | readonly T[]): value is readonly T[] => Array.isArray(value);

/** One row or several, as the array a save takes. */
export const toRows = <T>(rows: T | readonly T[]): T[] => (isList(rows) ? [...rows] : [rows]);
