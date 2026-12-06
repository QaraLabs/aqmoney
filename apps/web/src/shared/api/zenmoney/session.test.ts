import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { z } from "zod/mini";

import { ZenMoneyError } from "./client";
import { demoDiff, demoIds } from "./fixture";
import { demoReceipt } from "./receipts";
import { syncStatusQuery, zenmoneyKeys } from "./keys";
import type { DiffPayload, DiffResponse, EntityName } from "./schema";
import {
  InvalidTokenError,
  NoSessionError,
  sessionFor,
  type Session,
  type SessionDeps,
} from "./session";
import type { DataSource } from "./source";
import { memoryStorage, type AqMoneySignIn, type SignInStore } from "./storage";

const d = demoDiff(new Date(2026, 10, 18));
const T0 = d.serverTimestamp;

/** A tiny ZenMoney: the demo data plus every push, answered by cursor. */
function fakeServer() {
  const pushes: { ts: number; payload: DiffPayload }[] = [];
  let clock = T0;
  let pulls = 0;
  /** ZenMoney refuses the token (revoked or expired). */
  let refused = false;
  const since = (ts: number): DiffResponse => {
    const merged: DiffResponse = { serverTimestamp: clock };
    for (const p of pushes) {
      if (p.ts <= ts) continue;
      merged.transaction = [...(merged.transaction ?? []), ...(p.payload.transaction ?? [])];
    }
    return merged;
  };
  const source: DataSource = {
    pull: async (ts) => {
      if (refused) throw new ZenMoneyError(401, null);
      pulls++;
      if (ts === 0) {
        const full = structuredClone(d);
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
  return { source, pulls: () => pulls, refuse: (on: boolean) => void (refused = on) };
}

const sessions: Session[] = [];
let channelName = "";

/** sessionStorage of one tab: survives a reload of that tab, not shared with others. */
function tabStorage() {
  let on = false;
  return { get: () => on, set: (value: boolean) => void (on = value) };
}

function setup(shared?: {
  storage: ReturnType<typeof memoryStorage>;
  server: ReturnType<typeof fakeServer>;
  demoFlag?: ReturnType<typeof tabStorage>;
}) {
  const storage = shared?.storage ?? memoryStorage();
  const server = shared?.server ?? fakeServer();
  const demoFlag = shared?.demoFlag ?? tabStorage();
  const queryClient = new QueryClient();
  /** Every AqMoney source the session opened: what it was given, and the store it rotates tokens through. */
  const aqmoney: { token: string; aqmoney: AqMoneySignIn; store: SignInStore }[] = [];
  const deps: SessionDeps = {
    storage,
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
      return server.source;
    },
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
  return { storage, server, demoFlag, queryClient, session, state, collection, aqmoney };
}

afterEach(() => {
  for (const s of sessions.splice(0)) s.dispose();
});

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
      expect.arrayContaining(["sign-in", "cursor", "collection:transaction", "collection:account"]),
    );
    expect(await session.token()).toBe("good-token");
  });

  it("a save shows at once and stays once confirmed", async () => {
    freshChannel();
    const { session, collection } = setup();
    await session.connect({ token: "good-token" });
    const t = collection("transaction")?.toArray[0];
    if (!t) throw new Error("shown transactions");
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

describe("session across tabs", () => {
  it("another tab's connect, sync and sign-out reach this tab", async () => {
    freshChannel();
    const a = setup();
    const b = setup({ storage: a.storage, server: a.server });
    expect(await b.queryClient.fetchQuery(b.session.stateQuery)).toBe("empty");

    await a.session.connect({ token: "good-token" });
    await vi.waitFor(() => expect(b.state()).toBe("ready"));

    const t = a.collection("transaction")?.toArray[0];
    if (!t) throw new Error("shown transactions");
    await a.session.replica().save({ transaction: [{ ...t, comment: "from tab A" }] });
    // B hears "synced" and pulls incrementally
    await vi.waitFor(() =>
      expect(b.collection("transaction")?.get(t.id)?.comment).toBe("from tab A"),
    );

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
    if (!t) throw new Error("shown transactions");
    await stale.save({ transaction: [{ ...t, comment: "stale tab" }] }).catch(() => {});
    expect(a.storage.records.get("sign-in")).toEqual(signIn);
    const cached = z
      .array(z.object({ id: z.string(), comment: z.nullable(z.string()) }))
      .parse(a.storage.records.get("collection:transaction"));
    expect(cached.find((row) => row.id === t.id)?.comment).not.toBe("stale tab");
  });
});

describe("session across reloads", () => {
  /** A reload of the tab: a new QueryClient and session on the same device storage and tab storage. */
  const reload = (tab: ReturnType<typeof setup>) =>
    setup({ storage: tab.storage, server: tab.server, demoFlag: tab.demoFlag });

  /** Every state the reloaded tab published, in order. */
  function states(tab: ReturnType<typeof setup>) {
    const seen: unknown[] = [];
    tab.queryClient.getQueryCache().subscribe(() => {
      const value = tab.state();
      if (value !== undefined && seen.at(-1) !== value) seen.push(value);
    });
    return seen;
  }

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
