import { concat, primitives, setPrimitives } from "@aqmoney/engine/vault/primitives.ts";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { z } from "zod/mini";

import { projection, savingsSet, subscriptionChoices } from "#/lib/device-preferences.ts";
import type { BackupPreview } from "#/lib/backup-file.ts";
import { DeviceLock } from "#/shared/lock/device-lock.ts";

import { ZenMoneyError } from "./client.ts";
import type { DiffClient } from "./client.ts";
import { demoDiff, demoIds } from "./fixture.ts";
import { deletionRow } from "./replica.ts";
import { demoReceipt } from "./receipts.ts";
import { syncStatusQuery, zenmoneyKeys } from "./keys.ts";
import type { DiffPayload, DiffRequest, DiffResponse, EntityName } from "./schema.ts";
import { InvalidTokenError, NoSessionError, sessionFor } from "./session.ts";
import type { Session, SessionDeps } from "./session.ts";
import type { DataSource } from "./source.ts";
import { LocalData, memoryStorage } from "./storage.ts";
import type { AqMoneySignIn, DataStorage, SignInStore } from "./storage.ts";

const d = demoDiff(new Date(2026, 10, 18));
const T0 = d.serverTimestamp;

/** A tiny ZenMoney: the demo data plus every push, answered by cursor. */
function fakeServer(initial = d) {
  const pushes: Array<{ ts: number; payload: DiffPayload }> = [];
  let clock = T0;
  let pulls = 0;
  /** ZenMoney refuses the token (revoked or expired). */
  let refused = false;
  const since = (ts: number): DiffResponse => {
    const merged: DiffResponse = { serverTimestamp: clock };
    for (const p of pushes) {
      if (p.ts <= ts) {
        continue;
      }
      merged.transaction = [...(merged.transaction ?? []), ...(p.payload.transaction ?? [])];
    }
    return merged;
  };
  const source: DataSource = {
    pull: async (ts) => {
      if (refused) {
        throw new ZenMoneyError(401, null);
      }
      pulls++;
      if (ts === 0) {
        const full = structuredClone(initial);
        const changes = since(0).transaction ?? [];
        const ids = new Set(changes.map((t) => t.id));
        return {
          ...full,
          serverTimestamp: clock,
          transaction: [...(full.transaction ?? []).filter((t) => !ids.has(t.id)), ...changes],
        };
      }
      return since(ts);
    },
    push: async (payload) => {
      clock += 1;
      pushes.push({ ts: clock, payload: structuredClone(payload) });
      return { ...structuredClone(payload), serverTimestamp: clock };
    },
    receipt: async (code) => demoReceipt(code),
  };
  return { source, pushes, pulls: () => pulls, refuse: (on: boolean) => void (refused = on) };
}

const ZENMONEY_USER = 777;

interface ZenMoneyState {
  failure: Error | null;
}

interface LinkedState {
  saved: unknown;
  revoked: number;
}

/**
 * A tiny ZenMoney for the mirror: it holds the same currencies under other ids and another user, and records what it
 * is sent. `failure` makes every call fail.
 */
function fakeZenMoney() {
  const requests: Array<{ token: string; request: DiffRequest }> = [];
  const state: ZenMoneyState = { failure: null };
  const instruments = (d.instrument ?? []).map((i) => ({ ...i, id: i.id + 1000 }));
  const user = d.user?.[0];
  if (!user) {
    throw new Error("the demo has a user");
  }
  const client = (token: string): DiffClient => ({
    diff: async (request) => {
      requests.push({ token, request: structuredClone(request) });
      if (state.failure) {
        throw state.failure;
      }
      return request.forceFetch
        ? {
            serverTimestamp: request.serverTimestamp,
            instrument: instruments,
            user: [{ ...user, id: ZENMONEY_USER }],
          }
        : { serverTimestamp: request.serverTimestamp };
    },
  });
  return { client, requests, state, instruments };
}

const sessions: Array<Session> = [];
let channelName = "";

/** sessionStorage of one tab: survives a reload of that tab, not shared with others. */
function tabStorage() {
  let on = false;
  return { get: () => on, set: (value: boolean) => void (on = value) };
}

/** A lock that is open, over records a test can read. The lock itself: shared/lock/device-lock.test.ts. */
const openLock = (storage: DataStorage): SessionDeps["lock"] => ({
  storage,
  state: async () => "open",
  protect: async () => true,
  unlock: async () => true,
  unlockWithBiometrics: async () => true,
  biometricsState: async () => ({ available: false, on: false }),
  setBiometrics: async () => {},
  changePassword: async () => true,
  unsent: async () => 0,
  lock: () => {},
});

function setup(shared?: {
  storage: ReturnType<typeof memoryStorage>;
  server: ReturnType<typeof fakeServer>;
  lock?: SessionDeps["lock"];
  demoFlag?: ReturnType<typeof tabStorage>;
  zenmoney?: ReturnType<typeof fakeZenMoney>;
}) {
  const storage = shared?.storage ?? memoryStorage();
  const server = shared?.server ?? fakeServer();
  const demoFlag = shared?.demoFlag ?? tabStorage();
  const zenmoney = shared?.zenmoney ?? fakeZenMoney();
  /** What the AqMoney server was asked to sync with ZenMoney. */
  const syncs: Array<{ token: string; dryRun: boolean }> = [];
  /** The backup files the AqMoney server was asked to restore. */
  const restores: Array<unknown> = [];
  /** What a ZenMoney session's server was asked, and what it keeps. */
  const linked: LinkedState = { saved: null, revoked: 0 };
  const queryClient = new QueryClient();
  /** Every AqMoney source the session opened: what it was given, and the store it rotates tokens through. */
  const aqmoney: Array<{ token: string; aqmoney: AqMoneySignIn; store: SignInStore }> = [];
  const deps: SessionDeps = {
    lock: shared?.lock ?? openLock(storage),
    source: (token) =>
      token === "good-token"
        ? server.source
        : {
            pull: async () => {
              throw new ZenMoneyError(401, { error: { message: "Unauthorized" } });
            },
            push: async () => {
              throw new ZenMoneyError(401, null);
            },
            receipt: async (code) => demoReceipt(code),
          },
    aqmoneySource: (token, signIn, store) => {
      aqmoney.push({ token, aqmoney: signIn, store });
      return {
        ...server.source,
        restoreBackup: async (file) => {
          restores.push(file);
          return {
            account: 1,
            tag: 0,
            merchant: 0,
            reminder: 0,
            reminderMarker: 0,
            transaction: 0,
            budget: 0,
          };
        },
        syncZenMoney: async (zenmoneyToken, dryRun) => {
          syncs.push({ token: zenmoneyToken, dryRun });
          const none = { account: 0, tag: 0, merchant: 0, reminder: 0, reminderMarker: 0 };
          return {
            dryRun,
            pulled: { ...none, transaction: 2, deletion: 0 },
            pushed: { ...none, transaction: 1, deletion: 1 },
            skipped: 0,
          };
        },
      };
    },
    zenmoney: zenmoney.client,
    linkedServer: () => ({
      api: {
        read: async () => null,
        save: async (setup) => void (linked.saved = setup),
        forget: async () => void (linked.saved = null),
        preferences: async () => ({}),
        savePreferences: async () => {},
      },
      revoke: async () => void linked.revoked++,
    }),
    settings: null,
    demoSource: () => ({
      pull: async (ts) => (ts === 0 ? structuredClone(d) : { serverTimestamp: T0 }),
      push: async (c) => ({ ...structuredClone(c), serverTimestamp: T0 + 1 }),
      receipt: async (code) => demoReceipt(code),
    }),
    channel: () => new BroadcastChannel(channelName),
    autoSync: null,
    demoFlag,
  };
  const session = sessionFor(queryClient, deps);
  sessions.push(session);
  const state = () => queryClient.getQueryData(session.stateQuery.queryKey);
  /** The open session's collection, as the entity hooks read it. */
  const collection = <K extends EntityName>(name: K) => session.collectionsAtom.get()?.[name];
  return {
    storage,
    server,
    demoFlag,
    queryClient,
    session,
    state,
    collection,
    aqmoney,
    zenmoney,
    syncs,
    restores,
    linked,
  };
}

afterEach(() => {
  for (const s of sessions.splice(0)) {
    s.dispose();
  }
});

/** The transactions as kept, out of their parts. */
const storedTransactions = ({ records }: ReturnType<typeof memoryStorage>) =>
  [...records].flatMap(([key, rows]) =>
    key.startsWith("collection:transaction:")
      ? z.array(z.object({ id: z.string(), comment: z.nullable(z.string()) })).parse(rows)
      : [],
  );

/** How many pulls the server had answered when the transactions were first shown. */
function pullsWhenShown(session: Session, pulls: () => number) {
  let seen: number | undefined;
  session.collectionsAtom.subscribe((collections) => {
    collections?.transaction.onFirstReady(() => {
      seen ??= pulls();
    });
  });
  return () => seen;
}

let n = 0;
const freshChannel = () => {
  channelName = `aqmoney-test-${n++}`;
};

describe("session", () => {
  it("probes the device: empty without a token", async () => {
    freshChannel();
    const { queryClient, session } = setup();
    expect(await queryClient.fetchQuery(session.stateQuery)).toBe("empty");
    expect(() => session.replica()).toThrow(NoSessionError);
  });

  it("a refused token is a typed error and stores nothing", async () => {
    freshChannel();
    const { session, storage, queryClient } = setup();
    await expect(session.connect({ token: "bad" })).rejects.toBeInstanceOf(InvalidTokenError);
    expect(storage.records.size).toBe(0);
    expect(queryClient.getQueryCache().findAll({ queryKey: zenmoneyKeys.all })).toHaveLength(0);
    expect(() => session.replica()).toThrow(NoSessionError);
  });

  it("connect syncs, stores the token and the replica, and shows the visible rows", async () => {
    freshChannel();
    const { session, storage, state, collection, queryClient } = setup();
    await session.connect({ token: "good-token" });
    expect(state()).toBe("ready");
    expect(collection("transaction")?.size).toBe(d.transaction?.length ?? 0);
    const accounts = collection("account");
    expect(accounts?.has(demoIds.account.wallet)).toBe(true);
    expect(accounts?.has(demoIds.account.service)).toBe(false);
    expect(collection("reminder")?.has(demoIds.reminder.service)).toBe(false);
    expect(collection("reminderMarker")?.has(demoIds.marker.service)).toBe(false);
    expect(queryClient.getQueryData(syncStatusQuery().queryKey)).toMatchObject({
      syncing: false,
      error: null,
    });
    expect([...storage.records.keys()]).toEqual(
      expect.arrayContaining(["owner", "sign-in", "cursor", "collection:account"]),
    );
    expect(storedTransactions(storage)).toHaveLength(d.transaction?.length ?? 0);
    expect(await session.token()).toBe("good-token");
  });

  it("a save shows at once and stays once confirmed", async () => {
    freshChannel();
    const { session, collection } = setup();
    await session.connect({ token: "good-token" });
    const t = collection("transaction")?.toArray[0];
    if (!t) {
      throw new Error("shown transactions");
    }
    const saving = session.replica().save({ transaction: [{ ...t, comment: "now" }] });
    expect(collection("transaction")?.get(t.id)?.comment).toBe("now");
    await saving;
    expect(collection("transaction")?.get(t.id)?.comment).toBe("now");
  });

  it("a token ZenMoney stops accepting expires the session but keeps the data shown", async () => {
    freshChannel();
    const { session, server, state, collection } = setup();
    await session.connect({ token: "good-token" });
    const shown = collection("transaction")?.size;

    server.refuse(true);
    await expect(session.replica().sync()).rejects.toBeInstanceOf(ZenMoneyError);
    expect(state()).toBe("expired");
    expect(collection("transaction")?.size).toBe(shown);
    expect(await session.token()).toBe("good-token");

    // a sync that goes through after all reopens it
    server.refuse(false);
    await session.replica().sync();
    expect(state()).toBe("ready");
  });

  it("reopens the stored account after signing in over it failed", async () => {
    freshChannel();
    const { session, state, collection } = setup();
    await session.connect({ token: "good-token" });
    const shown = collection("transaction")?.size;

    await expect(session.connect({ token: "bad" })).rejects.toBeInstanceOf(InvalidTokenError);
    expect(collection("transaction")).toBeUndefined();
    await session.reopen();
    expect(state()).toBe("ready");
    await vi.waitFor(() => expect(collection("transaction")?.size).toBe(shown));
    expect(await session.token()).toBe("good-token");
  });

  it("signing out deletes the data without waiting for a query a screen still shows", async () => {
    freshChannel();
    const { session, storage, queryClient } = setup();
    await session.connect({ token: "good-token" });
    // reads from the account's server, as the members list does, so it fails once signed out
    const queryFn = vi.fn(async () => {
      if (storage.records.size === 0 || session.backendAtom.get() === null) {
        throw new NoSessionError();
      }
      return "shown";
    });
    const observer = new QueryObserver(queryClient, { queryKey: zenmoneyKeys.members(), queryFn });
    const stop = observer.subscribe(() => {});
    await vi.waitFor(() => expect(observer.getCurrentResult().data).toBe("shown"));

    await session.signOut();
    expect(storage.records.size).toBe(0);
    expect(observer.getCurrentResult().data).toBeUndefined();
    expect(queryFn).toHaveBeenCalledTimes(1);
    stop();
  });

  it("the demo stores nothing, has no token, and signing out only ends it", async () => {
    freshChannel();
    const { session, storage, state, collection } = setup();
    await session.startDemo();
    expect(state()).toBe("demo");
    expect(collection("account")?.has(demoIds.account.service)).toBe(false);
    expect(await session.token()).toBeNull();
    expect(storage.records.size).toBe(0);
    await session.signOut();
    expect(state()).toBe("empty");
    expect(collection("account")).toBeUndefined();
  });

  it("an AqMoney sign-in keeps its server and rotated tokens and reopens on AqMoney", async () => {
    freshChannel();
    const signIn = { server: "https://aq.example", refreshToken: "refresh-1", expiresAt: 1 };
    const first = setup();
    await first.session.connect({ token: "access-1", aqmoney: signIn });
    expect(first.state()).toBe("ready");
    expect(first.session.backendAtom.get()).toBe("aqmoney");
    // there is no ZenMoney token to show
    expect(await first.session.token()).toBeNull();
    const rotated = { ...signIn, refreshToken: "refresh-2", expiresAt: 2 };
    await first.aqmoney[0]?.store.write({ token: "access-2", aqmoney: rotated });
    expect(await first.aqmoney[0]?.store.read()).toEqual({ token: "access-2", aqmoney: rotated });

    // a reload opens the same server with the rotated tokens
    const reloaded = setup({ storage: first.storage, server: first.server });
    expect(await reloaded.queryClient.fetchQuery(reloaded.session.stateQuery)).toBe("ready");
    expect(reloaded.session.backendAtom.get()).toBe("aqmoney");
    expect(reloaded.aqmoney.at(-1)).toMatchObject({ token: "access-2", aqmoney: rotated });

    await reloaded.session.signOut();
    expect(reloaded.storage.records.size).toBe(0);
    expect(reloaded.session.backendAtom.get()).toBeNull();
  });

  it("tokens rotated during the first sync are the ones stored", async () => {
    freshChannel();
    const { session, server, storage, aqmoney } = setup();
    const signIn = { server: "https://aq.example", refreshToken: "refresh-1", expiresAt: 1 };
    const pull = server.source.pull;
    server.source.pull = async (ts) => {
      await aqmoney[0]?.store.write({ token: "access-2", aqmoney: { ...signIn, expiresAt: 2 } });
      return pull(ts);
    };
    await session.connect({ token: "access-1", aqmoney: signIn });
    expect(storage.records.get("sign-in")).toMatchObject({
      token: "access-2",
      aqmoney: { expiresAt: 2 },
    });
  });

  it("a ZenMoney sign-in is on ZenMoney", async () => {
    freshChannel();
    const { session } = setup();
    await session.connect({ token: "good-token" });
    expect(session.backendAtom.get()).toBe("zenmoney");
  });

  it("signing out drops the replica from memory and deletes everything stored", async () => {
    freshChannel();
    const { session, storage, state, collection, queryClient } = setup();
    await session.connect({ token: "good-token" });
    await session.signOut();
    expect(state()).toBe("empty");
    expect(storage.records.size).toBe(0);
    expect(queryClient.getQueryCache().findAll({ queryKey: zenmoneyKeys.all })).toHaveLength(0);
    expect(collection("transaction")).toBeUndefined();
    expect(() => session.replica()).toThrow(NoSessionError);
    await expect(session.token()).rejects.toBeInstanceOf(NoSessionError);
  });
});

describe("a ZenMoney session connected to a server", () => {
  const link = {
    server: "https://aq.example",
    accessToken: "access",
    refreshToken: "refresh",
    expiresAt: 1,
  };

  it("saves its token there, stays connected across a reload, and revokes the link on sign-out", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "good-token" }, link);
    await tab.session.keepToken(true);
    expect(tab.linked.saved).toEqual({ backend: "zenmoney", zenmoneyToken: "good-token" });

    const again = setup({ storage: tab.storage, server: tab.server });
    await again.session.probe();
    expect(again.session.syncServerAtom.get()).toBe(link.server);

    await again.session.signOut();
    expect(again.linked.revoked).toBe(1);
    expect(tab.storage.records.size).toBe(0);
  });
});

describe("session across tabs", () => {
  it("another tab's connect, sync and sign-out reach this tab", async () => {
    freshChannel();
    const a = setup();
    const b = setup({ storage: a.storage, server: a.server });
    expect(await b.queryClient.fetchQuery(b.session.stateQuery)).toBe("empty");

    await a.session.connect({ token: "good-token" });
    await vi.waitFor(() => expect(b.state()).toBe("ready"));

    const t = a.collection("transaction")?.toArray[0];
    if (!t) {
      throw new Error("shown transactions");
    }
    const pullsBeforeSave = a.server.pulls();
    await a.session.replica().save({ transaction: [{ ...t, comment: "from tab A" }] });
    // B receives the confirmed diff over BroadcastChannel and applies it with zero extra server pulls.
    await vi.waitFor(() =>
      expect(b.collection("transaction")?.get(t.id)?.comment).toBe("from tab A"),
    );
    expect(a.server.pulls()).toBe(pullsBeforeSave);

    await a.session.signOut();
    await vi.waitFor(() => expect(b.state()).toBe("empty"));
    expect(b.collection("transaction")).toBeUndefined();
  });

  it("a tab still open on a replaced sign-in writes nothing over the new one", async () => {
    freshChannel();
    const a = setup();
    await a.session.connect({ token: "good-token" });
    const stale = a.session.replica();
    // another tab signs in again without this one hearing of it (no channel between them)
    freshChannel();
    const b = setup({ storage: a.storage, server: a.server });
    await b.session.connect({ token: "good-token" });
    const signIn = a.storage.records.get("sign-in");
    const t = b.collection("transaction")?.toArray[0];
    if (!t) {
      throw new Error("shown transactions");
    }
    await stale.save({ transaction: [{ ...t, comment: "stale tab" }] }).catch(() => {});
    expect(a.storage.records.get("sign-in")).toEqual(signIn);
    const cached = storedTransactions(a.storage);
    expect(cached.find((row) => row.id === t.id)?.comment).not.toBe("stale tab");
  });
});

/** A reload of the tab: a new QueryClient and session on the same device storage and tab storage. */
const reload = (tab: ReturnType<typeof setup>) =>
  setup({ storage: tab.storage, server: tab.server, demoFlag: tab.demoFlag });

/** Every state the reloaded tab published, in order. */
function states(tab: ReturnType<typeof setup>) {
  const seen: Array<unknown> = [];
  tab.queryClient.getQueryCache().subscribe(() => {
    const value = tab.state();
    if (value !== undefined && seen.at(-1) !== value) {
      seen.push(value);
    }
  });
  return seen;
}

/** What a month without income is said to cost, as it is kept for Projections. */
const living = (units: number) => ({ living: { units, instrument: 1 }, plans: [] });

describe("session across reloads", () => {
  it("restores what is private to an account from cache, isolates the demo and forgets it at sign-out", async () => {
    freshChannel();
    const saved = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
      removeItem: (key: string) => saved.delete(key),
    });
    vi.stubGlobal("window", globalThis);
    try {
      const tab = setup();
      await tab.session.connect({ token: "good-token" });
      projection.set(living(100));
      savingsSet.set(["own"]);
      subscriptionChoices.set([
        { payee: "Music", status: "cancelled", date: "2026-10-10", known: [] },
      ]);
      const note = "note:qaramoney-subscriptions";
      await vi.waitFor(() => expect(tab.storage.records.has(note)).toBe(true));
      // it is private: nothing of it is where a setting of the app is
      expect([...saved.keys()]).toEqual(["qaramoney-savings-set"]);
      await tab.session.startDemo();
      expect(subscriptionChoices.atom.get()).toEqual([]);
      expect(projection.atom.get().living).toBeNull();
      expect(savingsSet.atom.get()).toBeNull();
      subscriptionChoices.set([{ payee: "Demo", status: "active", date: "2026-10-10", known: [] }]);
      projection.set(living(200));
      savingsSet.set(["demo"]);
      await tab.session.signOut();
      await vi.waitFor(() => expect(subscriptionChoices.atom.get()[0]?.payee).toBe("Music"));
      expect(projection.atom.get()).toEqual(living(100));
      expect(savingsSet.atom.get()).toEqual(["own"]);
      const next = reload(tab);
      await next.queryClient.fetchQuery(next.session.stateQuery);
      await vi.waitFor(() => expect(next.collection("user")?.size).toBeGreaterThan(0));
      expect(subscriptionChoices.atom.get()[0]?.payee).toBe("Music");
      // signing in again to the same account keeps it
      await next.session.connect({ token: "good-token" });
      expect(subscriptionChoices.atom.get()[0]?.payee).toBe("Music");
      await next.session.signOut();
      expect(next.storage.records.size).toBe(0);
      expect(subscriptionChoices.atom.get()).toEqual([]);
      // a setting of the app, which stays as the others do
      expect(saved.get("qaramoney-savings-set")).toBe('["own"]');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("a stored token reopens after a reload, showing the cache before any network, then syncs", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "good-token" });
    const next = reload(tab);
    const seen = states(next);
    const pullsBefore = tab.server.pulls();
    const pullsAtShow = pullsWhenShown(next.session, tab.server.pulls);
    // the session opens with the token, before the cache is read; the cache follows, before any network
    expect(await next.queryClient.fetchQuery(next.session.stateQuery)).toBe("ready");
    expect(seen).toEqual(["ready"]);
    expect(() => next.session.replica()).not.toThrow();
    await vi.waitFor(() =>
      expect(next.collection("transaction")?.size).toBe(d.transaction?.length ?? 0),
    );
    expect(pullsAtShow()).toBe(pullsBefore);
    // the background sync is incremental, from the cached cursor
    await vi.waitFor(() => expect(tab.server.pulls()).toBe(pullsBefore + 1));
  });

  it("a cache that cannot be read whole is dropped for a full sync", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "good-token" });
    tab.storage.records.set("collection:tag", [{ id: 5 }]);
    const next = reload(tab);
    expect(await next.queryClient.fetchQuery(next.session.stateQuery)).toBe("ready");
    // the full sync brings every tag back, and the cache is whole again
    await vi.waitFor(() => expect(next.collection("tag")?.size).toBe(d.tag?.length ?? 0));
    await vi.waitFor(() =>
      expect(tab.storage.records.get("collection:tag")).toHaveLength(d.tag?.length ?? 0),
    );
  });

  it.each([
    ["the same account", true],
    ["another account", false],
  ])("signing in again to %s: unsent saves go out is %s", async (_, same) => {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "good-token" });
    const [t] = tab.session.replica().list("transaction");
    if (!t) {
      throw new Error("the demo has transactions");
    }
    // left by a tab that went offline
    tab.storage.records.set("outbox:1", { transaction: [{ ...t, comment: "unsent" }] });
    const user = d.user?.[0];
    if (!user) {
      throw new Error("the demo has a user");
    }
    if (!same) {
      tab.storage.records.set("collection:user", [{ ...user, id: user.id + 1 }]);
    }

    await tab.session.connect({ token: "good-token" });
    if (same) {
      await vi.waitFor(() => expect(tab.server.pushes).toHaveLength(1));
    }
    const stored = [...tab.storage.records.keys()].filter((key) => key.startsWith("outbox"));
    await vi.waitFor(() => expect(tab.session.replica().status().queued).toBe(0));
    expect(tab.server.pushes).toHaveLength(same ? 1 : 0);
    if (!same) {
      expect(stored).toEqual([]);
    }
  });

  it("signing out leaves nothing on the device", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "good-token" });
    await tab.session.signOut();
    expect(tab.storage.records.size).toBe(0);
    const next = reload(tab);
    expect(await next.queryClient.fetchQuery(next.session.stateQuery)).toBe("empty");
  });

  it("the demo survives a reload of its tab with a fresh dataset, and leaving it ends that", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.startDemo();
    const next = reload(tab);
    const seen = states(next);
    expect(await next.queryClient.fetchQuery(next.session.stateQuery)).toBe("demo");
    expect(seen).toEqual(["demo"]);
    await vi.waitFor(() =>
      expect(next.collection("account")?.has(demoIds.account.wallet)).toBe(true),
    );
    // nothing of the demo is stored on the device
    expect(next.storage.records.size).toBe(0);
    // another tab does not inherit it
    const other = setup({ storage: tab.storage, server: tab.server });
    expect(await other.queryClient.fetchQuery(other.session.stateQuery)).toBe("empty");

    await next.session.signOut();
    expect(next.state()).toBe("empty");
    const last = reload(next);
    expect(await last.queryClient.fetchQuery(last.session.stateQuery)).toBe("empty");
  });
});

/** What was pushed to ZenMoney (the pulls that turn the mirror on are not pushes). */
const pushes = (zenmoney: ReturnType<typeof fakeZenMoney>) =>
  zenmoney.requests.filter(({ request }) => !request.forceFetch);

describe("also write to ZenMoney", () => {
  const signIn = { server: "https://aq.example", refreshToken: "refresh-1", expiresAt: 1 };

  async function open() {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "access-1", aqmoney: signIn });
    const t = tab.collection("transaction")?.toArray[0];
    if (!t) {
      throw new Error("shown transactions");
    }
    return { ...tab, t };
  }

  it("keeps the ZenMoney token only while it is on, and deletes it with the sign-in", async () => {
    const { session, storage, zenmoney } = await open();
    expect(storage.records.get("mirror")).toBeUndefined();
    expect(session.mirrorAtom.get().enabled).toBe(false);

    await session.enableMirror("zm-token");
    // one pull proves the token and brings the user and the currencies
    expect(zenmoney.requests).toHaveLength(1);
    expect(zenmoney.requests[0]).toMatchObject({
      token: "zm-token",
      request: { forceFetch: ["instrument", "user"] },
    });
    expect(storage.records.get("mirror")).toMatchObject({
      token: "zm-token",
      user: ZENMONEY_USER,
      behind: false,
    });
    expect(session.mirrorAtom.get().enabled).toBe(true);

    await session.disableMirror();
    expect(JSON.stringify([...storage.records])).not.toContain("zm-token");
    expect(session.mirrorAtom.get().enabled).toBe(false);

    await session.enableMirror("zm-token");
    await session.signOut();
    expect(storage.records.size).toBe(0);
    expect(session.mirrorAtom.get().enabled).toBe(false);
  });

  it("keeps nothing when ZenMoney refuses the token", async () => {
    const { session, storage, zenmoney } = await open();
    zenmoney.state.failure = new ZenMoneyError(401, null);
    await expect(session.enableMirror("bad")).rejects.toBeInstanceOf(InvalidTokenError);
    expect(storage.records.get("mirror")).toBeUndefined();
    expect(session.mirrorAtom.get().enabled).toBe(false);
  });

  it("is for AqMoney sessions only", async () => {
    freshChannel();
    const { session } = setup();
    await session.connect({ token: "good-token" });
    await expect(session.enableMirror("zm-token")).rejects.toBeInstanceOf(NoSessionError);
  });

  it("sends every save to ZenMoney too, as ZenMoney's rows", async () => {
    const { session, zenmoney, t, server, collection } = await open();
    await session.enableMirror("zm-token");
    await session.replica().save({
      transaction: [{ ...t, comment: "both" }],
      deletion: [deletionRow("tag", "some-tag", t.user)],
    });
    await vi.waitFor(() => expect(pushes(zenmoney)).toHaveLength(1));

    const sent = pushes(zenmoney)[0];
    expect(sent?.token).toBe("zm-token");
    const row = sent?.request.transaction?.[0];
    expect(row).toMatchObject({ id: t.id, comment: "both", user: ZENMONEY_USER });
    // the currencies are ZenMoney's ids for the same codes
    expect(row?.incomeInstrument).toBe(t.incomeInstrument + 1000);
    expect(row?.outcomeInstrument).toBe(t.outcomeInstrument + 1000);
    expect(sent?.request.deletion).toEqual([
      expect.objectContaining({ id: "some-tag", object: "tag", user: ZENMONEY_USER }),
    ]);
    // the server stays primary: it got the save with its own ids, and the replica follows it alone
    expect(collection("transaction")?.get(t.id)?.comment).toBe("both");
    expect(collection("transaction")?.get(t.id)?.user).toBe(t.user);
    expect(server.pulls()).toBeGreaterThan(0);
  });

  it("never fails the save when ZenMoney cannot be reached, and says ZenMoney is behind", async () => {
    const { session, zenmoney, t, collection, storage } = await open();
    await session.enableMirror("zm-token");
    zenmoney.state.failure = new ZenMoneyError(500, null);
    await session.replica().save({ transaction: [{ ...t, comment: "primary only" }] });
    expect(collection("transaction")?.get(t.id)?.comment).toBe("primary only");
    await vi.waitFor(() => expect(session.mirrorAtom.get().behind).toBe(true));
    expect(session.mirrorAtom.get().enabled).toBe(true);
    expect(storage.records.get("mirror")).toMatchObject({ behind: true });
  });

  it("leaves a row out when ZenMoney lacks its currency, and says ZenMoney is behind", async () => {
    const { session, zenmoney, t } = await open();
    await session.enableMirror("zm-token");
    await session
      .replica()
      .save({ transaction: [{ ...t, incomeInstrument: 424_242, outcomeInstrument: 424_242 }] });
    await vi.waitFor(() => expect(session.mirrorAtom.get().behind).toBe(true));
    expect(pushes(zenmoney)).toHaveLength(0);
  });

  it("turns off, with a message, when ZenMoney stops accepting the token", async () => {
    const { session, zenmoney, t, storage } = await open();
    await session.enableMirror("zm-token");
    zenmoney.state.failure = new ZenMoneyError(403, null);
    await session.replica().save({ transaction: [{ ...t, comment: "first" }] });
    await vi.waitFor(() =>
      expect(session.mirrorAtom.get()).toMatchObject({ enabled: false, refused: true }),
    );
    expect(JSON.stringify([...storage.records])).not.toContain("zm-token");

    zenmoney.requests.length = 0;
    await session.replica().save({ transaction: [{ ...t, comment: "second" }] });
    expect(zenmoney.requests).toHaveLength(0);
  });

  it("is still on after a reload, with the same token", async () => {
    const first = await open();
    await first.session.enableMirror("zm-token");
    const reloaded = setup({
      storage: first.storage,
      server: first.server,
      zenmoney: first.zenmoney,
    });
    expect(await reloaded.queryClient.fetchQuery(reloaded.session.stateQuery)).toBe("ready");
    expect(reloaded.session.mirrorAtom.get().enabled).toBe(true);
    await vi.waitFor(() => expect(reloaded.collection("transaction")?.size).toBeGreaterThan(0));
    await reloaded.session
      .replica()
      .save({ transaction: [{ ...first.t, comment: "after reload" }] });
    await vi.waitFor(() => expect(pushes(first.zenmoney)).toHaveLength(1));
  });
});

describe("sync with ZenMoney", () => {
  const signIn = { server: "https://aq.example", refreshToken: "refresh-1", expiresAt: 1 };

  it("a dry run writes nothing; the real run then syncs the replica and levels the mirror", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "access-1", aqmoney: signIn });
    const t = tab.collection("transaction")?.toArray[0];
    if (!t) {
      throw new Error("shown transactions");
    }
    await tab.session.enableMirror("zm-token");
    tab.zenmoney.state.failure = new ZenMoneyError(500, null);
    await tab.session.replica().save({ transaction: [{ ...t, comment: "x" }] });
    await vi.waitFor(() => expect(tab.session.mirrorAtom.get().behind).toBe(true));

    const pulls = tab.server.pulls();
    const preview = await tab.session.syncWithZenMoney(true);
    expect(preview.dryRun).toBe(true);
    // the stored token is used without asking, and nothing is pulled or levelled
    expect(tab.syncs).toEqual([{ token: "zm-token", dryRun: true }]);
    expect(tab.server.pulls()).toBe(pulls);
    expect(tab.session.mirrorAtom.get().behind).toBe(true);

    await tab.session.syncWithZenMoney(false);
    expect(tab.syncs.at(-1)).toEqual({ token: "zm-token", dryRun: false });
    expect(tab.server.pulls()).toBe(pulls + 1);
    expect(tab.session.mirrorAtom.get().behind).toBe(false);
  });

  it("takes the token it is given, and keeps it nowhere", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "access-1", aqmoney: signIn });
    await tab.session.syncWithZenMoney(true, "typed-token");
    await tab.session.syncWithZenMoney(false, "typed-token");
    expect(tab.syncs.map((run) => run.token)).toEqual(["typed-token", "typed-token"]);
    expect(JSON.stringify([...tab.storage.records])).not.toContain("typed-token");
  });

  it("is for an AqMoney session", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "good-token" });
    await expect(tab.session.syncWithZenMoney(true, "t")).rejects.toThrow();
  });

  it("Sync now with Also write to ZenMoney on brings ZenMoney's changes in, then pulls them", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "access-1", aqmoney: signIn });
    await tab.session.syncNow();
    // off: the app's sync alone
    expect(tab.syncs).toEqual([]);

    await tab.session.enableMirror("zm-token");
    const pulls = tab.server.pulls();
    await tab.session.syncNow();
    expect(tab.syncs).toEqual([
      { token: "zm-token", dryRun: true },
      { token: "zm-token", dryRun: false },
    ]);
    expect(tab.server.pulls()).toBe(pulls + 2);
  });

  it("restores a backup into an AqMoney account, then pulls what the server wrote", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "access-1", aqmoney: signIn });
    const pulls = tab.server.pulls();
    const file: BackupPreview["file"] = { format: "aqmoney-backup", version: 1, entities: {} };
    expect((await tab.session.restoreBackup(file)).account).toBe(1);
    expect(tab.restores).toEqual([file]);
    expect(tab.server.pulls()).toBe(pulls + 1);
  });

  it("restores directly into a new ZenMoney account using its user and currency IDs", async () => {
    freshChannel();
    const user = d.user?.[0];
    const cash = d.account?.find((row) => row.id === demoIds.account.wallet);
    const tx = d.transaction?.find((row) => !row.deleted);
    if (!user || !cash || !tx) {
      throw new Error("Missing demo data");
    }
    const server = fakeServer({
      serverTimestamp: T0,
      user: [{ ...user, id: ZENMONEY_USER, currency: user.currency + 1000 }],
      instrument: d.instrument?.map((row) => ({ ...row, id: row.id + 1000 })),
    });
    const tab = setup({ server, storage: memoryStorage() });
    await tab.session.connect({ token: "good-token" });
    const result = await tab.session.restoreBackup({
      format: "aqmoney-backup",
      version: 1,
      entities: {
        instrument: d.instrument ?? [],
        account: [cash],
        transaction: [
          {
            ...tx,
            incomeAccount: cash.id,
            outcomeAccount: cash.id,
            incomeInstrument: cash.instrument,
            outcomeInstrument: cash.instrument,
            merchant: null,
            tag: null,
          },
        ],
      },
    });
    expect(result.account).toBe(1);
    expect(server.pushes).toHaveLength(1);
    const pushed = server.pushes[0]?.payload;
    const importedAccount = pushed?.account?.[0];
    expect(importedAccount?.id).not.toBe(cash.id);
    expect(importedAccount).toMatchObject({
      user: ZENMONEY_USER,
      instrument: cash.instrument + 1000,
    });
    expect(pushed?.transaction?.[0]).toMatchObject({
      user: ZENMONEY_USER,
      incomeAccount: importedAccount?.id,
      outcomeAccount: importedAccount?.id,
      incomeInstrument: cash.instrument + 1000,
    });
    expect(tab.restores).toEqual([]);
  });

  it("refuses to restore over existing ZenMoney data without pushing", async () => {
    freshChannel();
    const tab = setup();
    await tab.session.connect({ token: "good-token" });
    await expect(
      tab.session.restoreBackup({
        format: "aqmoney-backup",
        version: 1,
        entities: {},
      }),
    ).rejects.toMatchObject({ code: "account_not_empty" });
    expect(tab.server.pushes).toEqual([]);
    expect(tab.restores).toEqual([]);
  });
});

/** A tab of a browser: the same device, and a key of its own. */
const tabOf = (raw = memoryStorage(), server = fakeServer()) =>
  setup({ storage: raw, server, lock: new DeviceLock(raw) });

const password = "correct horse battery";
/** Signs in on a device that has no password yet, and gives it one. */
async function signInFirst(tab: ReturnType<typeof setup>) {
  const connected = tab.session.connect({ token: "good-token" });
  await vi.waitFor(() => expect(tab.state()).toBe("unprotected"));
  await tab.session.protect(password);
  await connected;
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("session behind the lock", () => {
  beforeAll(() => {
    // what a guess costs would take these tests a minute
    const real = primitives();
    setPrimitives({ ...real, stretch: (given, salt) => real.sha256(concat(given, salt)) });
  });

  it("keeps nothing of a sign-in before the device has a password", async () => {
    freshChannel();
    const tab = tabOf();
    expect(await tab.queryClient.fetchQuery(tab.session.stateQuery)).toBe("empty");
    const connected = tab.session.connect({ token: "good-token" });
    await vi.waitFor(() => expect(tab.state()).toBe("unprotected"));
    expect(await tab.session.probe()).toBe("unprotected");
    expect(tab.storage.records.size).toBe(0);
    expect(tab.session.collectionsAtom.get()).toBeNull();

    await tab.session.protect(password);
    await connected;
    expect(tab.state()).toBe("ready");
    expect(tab.collection("transaction")?.size).toBe(d.transaction?.length ?? 0);
    expect([...tab.storage.records.keys()]).toEqual(expect.arrayContaining(["lock", "sign-in"]));
    expect(await tab.session.token()).toBe("good-token");
  });

  it("drops a sign-in that the reader left for something else", async () => {
    freshChannel();
    const tab = tabOf();
    const connected = tab.session.connect({ token: "good-token" }).then(() => "kept", String);
    await vi.waitFor(() => expect(tab.state()).toBe("unprotected"));
    await tab.session.startDemo();
    expect(await connected).toMatch(/^SessionChangedError/);
    expect(tab.state()).toBe("demo");
    expect(tab.storage.records.size).toBe(0);
  });

  it("signs in again on a locked device once it is unlocked", async () => {
    freshChannel();
    const tab = tabOf();
    await signInFirst(tab);
    // the browser went to the server's own page and back
    const next = tabOf(tab.storage, tab.server);
    const connected = next.session.connect({ token: "good-token" });
    await vi.waitFor(() => expect(next.state()).toBe("locked"));
    const before = tab.storage.records.get("owner");
    expect(await next.session.unlock(password)).toBe(true);
    await connected;
    expect(next.state()).toBe("ready");
    expect(tab.storage.records.get("owner")).not.toBe(before);
  });

  it("connects a server for syncing once it is unlocked", async () => {
    freshChannel();
    const tab = tabOf();
    await signInFirst(tab);
    const next = tabOf(tab.storage, tab.server);
    const link = { server: "https://api.test", accessToken: "a", refreshToken: "r", expiresAt: 1 };
    const connected = next.session.connectServer(link);
    await vi.waitFor(() => expect(next.state()).toBe("locked"));
    await next.session.unlock(password);
    await connected;
    expect(next.state()).toBe("ready");
    expect(next.session.syncServerAtom.get()).toBe("https://api.test");
  });

  it("opens after a reload with the password alone, an unsent save included", async () => {
    freshChannel();
    const tab = tabOf();
    await signInFirst(tab);
    const [t] = tab.session.replica().list("transaction");
    if (!t) {
      throw new Error("the demo has transactions");
    }
    tab.server.refuse(true);
    const push = tab.server.source.push;
    tab.server.source.push = async () => {
      throw new TypeError("Failed to fetch");
    };
    await tab.session.replica().save({ transaction: [{ ...t, comment: "offline" }] });
    await tab.session.lock();

    const next = tabOf(tab.storage, tab.server);
    expect(await next.queryClient.fetchQuery(next.session.stateQuery)).toBe("locked");
    expect(() => next.session.replica()).toThrow(NoSessionError);
    expect(await next.session.unlock("another password")).toBe(false);
    expect(next.state()).toBe("locked");
    tab.server.refuse(false);
    tab.server.source.push = push;
    expect(await next.session.unlock(password)).toBe(true);
    expect(next.state()).toBe("ready");
    await vi.waitFor(() =>
      expect(next.collection("transaction")?.get(t.id)?.comment).toBe("offline"),
    );
    await vi.waitFor(() => expect(tab.server.pushes).toHaveLength(1));
  });

  it("locks every tab at once, and each opens on its own", async () => {
    freshChannel();
    const a = tabOf();
    await signInFirst(a);
    const b = tabOf(a.storage, a.server);
    await b.queryClient.fetchQuery(b.session.stateQuery);
    await b.session.unlock(password);
    expect(b.state()).toBe("ready");

    await a.session.lock();
    expect(a.state()).toBe("locked");
    expect(a.session.collectionsAtom.get()).toBeNull();
    await vi.waitFor(() => expect(b.state()).toBe("locked"));
    expect(b.session.collectionsAtom.get()).toBeNull();
    expect(await a.session.unlock(password)).toBe(true);
    expect(b.state()).toBe("locked");
  });

  it("asks for a password where an earlier version kept an account without one", async () => {
    freshChannel();
    const before = setup();
    await before.session.connect({ token: "good-token" });
    const user = before.session.replica().list("user")[0]?.id;
    const { storage } = before;
    storage.records.delete("owner");
    const saved = new Map([
      [
        "qaramoney-projection",
        JSON.stringify({ owner: JSON.stringify([undefined, user]), items: living(100) }),
      ],
    ]);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
      removeItem: (key: string) => saved.delete(key),
    });
    try {
      const tab = tabOf(storage, before.server);
      expect(await tab.queryClient.fetchQuery(tab.session.stateQuery)).toBe("unprotected");
      await tab.session.protect(password);
      expect(tab.state()).toBe("ready");
      await vi.waitFor(() => expect(projection.atom.get()).toEqual(living(100)));
      expect(saved.size).toBe(0);
      const kept = [...storage.records].filter(([name]) => name !== "lock" && name !== "owner");
      expect(kept.every(([, value]) => ArrayBuffer.isView(value))).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("can be erased by someone who forgot the password", async () => {
    freshChannel();
    const tab = tabOf();
    await signInFirst(tab);
    const next = tabOf(tab.storage, tab.server);
    await next.queryClient.fetchQuery(next.session.stateQuery);
    await next.session.signOut();
    expect(next.state()).toBe("empty");
    expect(next.storage.records.size).toBe(0);
  });

  it("has nothing to lock in the demo", async () => {
    freshChannel();
    const tab = tabOf();
    await tab.session.startDemo();
    await tab.session.lock();
    expect(tab.state()).toBe("demo");
  });

  it("drops the real account's device key when entering the demo", async () => {
    freshChannel();
    const tab = tabOf();
    await signInFirst(tab);
    await tab.session.startDemo();
    expect(tab.state()).toBe("demo");
    await tab.session.lock();
    await tab.session.signOut();
    expect(tab.state()).toBe("locked");
    await expect(tab.session.token()).rejects.toBeInstanceOf(NoSessionError);
  });

  it("cancels an in-flight reconnect when locked", async () => {
    freshChannel();
    const tab = tabOf();
    await signInFirst(tab);
    let releasePull!: () => void;
    const pullGate = new Promise<void>((resolve) => {
      releasePull = resolve;
    });
    const origPull = tab.server.source.pull;
    tab.server.source.pull = async (since) => {
      await pullGate;
      return origPull(since);
    };
    const pending = tab.session.connect({ token: "good-token" }).then(() => "ok", String);
    await tab.session.lock();
    releasePull();
    expect(await pending).toMatch(/^SessionChangedError/);
    expect(tab.state()).toBe("locked");
    expect(await tab.session.device.state()).toBe("locked");
  });

  it("keeps and pushes unsent saves across a lock upgrade, including after an expired token", async () => {
    freshChannel();
    const before = setup();
    await before.session.connect({ token: "good-token" });
    const [t] = before.session.replica().list("transaction");
    if (!t) {
      throw new Error("the demo has transactions");
    }
    const origPush = before.server.source.push;
    before.server.source.push = async () => {
      throw new TypeError("offline");
    };
    await before.session.replica().save({ transaction: [{ ...t, comment: "pre-upgrade" }] });
    // Also place a legacy array outbox entry to prove both formats survive upgrade.
    before.storage.records.set("outbox", [{ transaction: [{ ...t, comment: "legacy-array" }] }]);
    before.storage.records.delete("owner");
    freshChannel();
    before.server.source.push = origPush;

    // Upgrade when token still works: both waiting saves push on the first sync.
    const upgraded = tabOf(before.storage, before.server);
    expect(await upgraded.queryClient.fetchQuery(upgraded.session.stateQuery)).toBe("unprotected");
    await upgraded.session.protect(password);
    await vi.waitFor(() => expect(before.server.pushes.length).toBe(2));
    expect(before.server.pushes.map((p) => p.payload.transaction?.[0]?.comment)).toEqual([
      "legacy-array",
      "pre-upgrade",
    ]);

    // Upgrade with expired token: reconnect carries the unsent save over without cursor.
    freshChannel();
    const expiredRaw = memoryStorage();
    const beforeExpired = setup({ storage: expiredRaw, server: fakeServer() });
    await beforeExpired.session.connect({ token: "good-token" });
    const [t2] = beforeExpired.session.replica().list("transaction");
    if (!t2) {
      throw new Error("the demo has transactions");
    }
    const origPush2 = beforeExpired.server.source.push;
    beforeExpired.server.source.push = async () => {
      throw new TypeError("offline");
    };
    await beforeExpired.session
      .replica()
      .save({ transaction: [{ ...t2, comment: "carry-after-upgrade" }] });
    expiredRaw.records.delete("owner");
    freshChannel();
    beforeExpired.server.refuse(true);
    beforeExpired.server.source.push = origPush2;

    const upgraded2 = tabOf(expiredRaw, beforeExpired.server);
    expect(await upgraded2.queryClient.fetchQuery(upgraded2.session.stateQuery)).toBe(
      "unprotected",
    );
    await upgraded2.session.protect(password);
    await vi.waitFor(() => expect(upgraded2.state()).toBe("expired"));
    beforeExpired.server.refuse(false);
    await upgraded2.session.connect({ token: "good-token" });
    await vi.waitFor(() => expect(beforeExpired.server.pushes).toHaveLength(1));
    expect(beforeExpired.server.pushes[0]?.payload.transaction?.[0]?.comment).toBe(
      "carry-after-upgrade",
    );
  });

  it("stays locked if locked while final note read is pending during unlock", async () => {
    freshChannel();
    const t = tabOf();
    await signInFirst(t);
    await t.session.lock();
    const rawRead = t.storage.read;
    const started = deferred();
    const end = deferred();
    let count = 0;
    t.storage.read = async (name, schema) => {
      const result = await rawRead(name, schema);
      if (name === "note:qaramoney-sync-base" && ++count === 2) {
        started.resolve();
        await end.promise;
      }
      return result;
    };
    const unlocking = t.session.unlock(password);
    await started.promise;
    await t.session.lock(false);
    expect(t.state()).toBe("locked");
    end.resolve();
    await unlocking;
    expect(() => t.session.syncNow()).toThrow(NoSessionError);
    expect(await t.session.device.state()).toBe("locked");
    expect([t.state(), t.collection("transaction")?.size]).toEqual(["locked", undefined]);
  });

  it("stays locked if locked during biometric decryption", async () => {
    const raw = memoryStorage();
    const secret = crypto.getRandomValues(new Uint8Array(32));
    const lock = new DeviceLock(raw, {
      available: async () => true,
      enrol: async () => ({ kept: "demo", secret }),
      ask: async () => secret,
      forget: async () => {},
    });
    await lock.protect(password, true);
    await LocalData.create(lock.storage, { token: "good-token" });
    lock.lock();
    const started = deferred();
    const end = deferred();
    const prev = primitives();
    setPrimitives({
      ...prev,
      decrypt: async (...args) => {
        started.resolve();
        await end.promise;
        return prev.decrypt(...args);
      },
    });
    try {
      const unlocking = lock.unlockWithBiometrics();
      await started.promise;
      lock.lock();
      end.resolve();
      expect([await unlocking, await lock.state()]).toEqual([false, "locked"]);
    } finally {
      setPrimitives(prev);
    }
  });

  it("preserves concurrent biometrics removal during a password change", async () => {
    const raw = memoryStorage();
    const secret = crypto.getRandomValues(new Uint8Array(32));
    const bio = {
      available: async () => true,
      enrol: async () => ({ kept: "demo", secret }),
      ask: async () => secret,
      forget: async () => {},
    };
    const a = new DeviceLock(raw, bio);
    const b = new DeviceLock(raw, bio);
    await a.protect(password, true);
    await LocalData.create(a.storage, { token: "good-token" });
    await b.unlock(password);
    const commit = raw.commit;
    const started = deferred();
    const end = deferred();
    raw.commit = async (...args) => {
      raw.commit = commit;
      started.resolve();
      await end.promise;
      return commit(...args);
    };
    const pending = a.changePassword(password, "new password");
    await started.promise;
    await b.setBiometrics(false);
    expect((await b.biometricsState()).on).toBe(false);
    end.resolve();
    expect(await pending).toBe(true);
    const c = new DeviceLock(raw, bio);
    await c.state();
    expect(await c.unlockWithBiometrics()).toBe(false);
    expect(await c.unlock("new password")).toBe(true);
  });

  it("does not resurrect a legacy sign-in deleted or replaced during upgrade, and keeps late outbox edits", async () => {
    // Deleted before commit
    const deleted = memoryStorage();
    deleted.records.set("sign-in", { id: "one", token: "good-token" });
    const lock1 = new DeviceLock(deleted);
    const commit1 = deleted.commit;
    deleted.commit = async (...args) => {
      await deleted.destroy();
      return commit1(...args);
    };
    await lock1.protect(password, false, { migrating: true }).catch(() => {});
    expect([...deleted.records.keys()]).toEqual([]);

    // Replaced with a newer legacy sign-in before commit
    const replaced = memoryStorage();
    replaced.records.set("sign-in", { id: "one", token: "good-token" });
    const lock2 = new DeviceLock(replaced);
    const commit2 = replaced.commit;
    replaced.commit = async (...args) => {
      await commit2(new Map([["sign-in", { id: "two", token: "new-token" }]]), { replace: true });
      return commit2(...args);
    };
    await lock2.protect(password, false, { migrating: true }).catch(() => {});
    expect(z.object({ token: z.string() }).parse(replaced.records.get("sign-in")).token).toBe(
      "new-token",
    );

    // Late outbox edit written concurrently before commit
    const withLate = memoryStorage();
    withLate.records.set("sign-in", { id: "one", token: "good-token" });
    const lock3 = new DeviceLock(withLate);
    const commit3 = withLate.commit;
    let injected = false;
    withLate.commit = async (...args) => {
      if (!injected) {
        injected = true;
        await commit3(new Map([["outbox:late", { transaction: d.transaction?.slice(0, 1) }]]));
      }
      return commit3(...args);
    };
    await lock3.protect(password, false, { migrating: true });
    expect(await lock3.unsent()).toBe(1);
    expect(ArrayBuffer.isView(withLate.records.get("outbox:late"))).toBe(true);
    const opened = await LocalData.open(lock3.storage);
    expect((await opened?.data.loadCache())?.outbox).toHaveLength(1);
  });

  it("does not destroy a newer sign-in during a delayed sign-out", async () => {
    freshChannel();
    const a = tabOf();
    await signInFirst(a);
    const b = new DeviceLock(a.storage);
    await b.unlock(password);
    const started = deferred();
    const end = deferred();
    a.server.source.revoke = async () => {
      started.resolve();
      await end.promise;
    };
    const signingOut = a.session.signOut();
    await started.promise;
    await LocalData.create(b.storage, { token: "new-token" });
    end.resolve();
    await signingOut;
    expect((await LocalData.open(b.storage))?.token).toBe("new-token");
  });

  it("allows retrying upgrade after a note write failure without leaving a partial lock", async () => {
    freshChannel();
    const t = tabOf();
    t.storage.records.set("sign-in", { id: "one", token: "good-token" });
    const earlier = new Map([["qaramoney-projection", "[]"]]);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => earlier.get(key) ?? null,
      removeItem: (key: string) => earlier.delete(key),
    });
    try {
      await t.queryClient.fetchQuery(t.session.stateQuery);
      const commit = t.storage.commit;
      t.storage.commit = async (values, options) => {
        if (values.has("note:qaramoney-projection")) {
          throw new Error("write failure");
        }
        return commit(values, options);
      };
      await expect(t.session.protect(password)).rejects.toThrow("write failure");
      expect(earlier.size).toBe(1);
      t.storage.commit = commit;
      expect(t.state()).toBe("unprotected");
      await t.session.protect(password);
      expect(t.state()).toBe("ready");
      expect(earlier.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
