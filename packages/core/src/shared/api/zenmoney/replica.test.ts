import { createLiveQueryCollection } from "@tanstack/react-db";
import { describe, expect, it, vi } from "vite-plus/test";

import { PartialPushError, ZenMoneyError } from "./client.ts";
import { demoDiff, demoIds } from "./fixture.ts";
import { createAutoSync, createReplica, NotAcceptedError } from "./replica.ts";
import type { AutoSyncEnv, Replica, Snapshot } from "./replica.ts";
import type { DiffResponse, Transaction } from "./schema.ts";
import { ServiceDataWriteError } from "./service.ts";
import { demoSource, fixtureSource } from "./source.ts";
import type { SyncSource } from "./source.ts";
import { deletedTransaction, restoredTransaction } from "./transactions.ts";

const d = demoDiff(new Date(2026, 10, 18));
const T0 = d.serverTimestamp;

function tx(i: number): Transaction {
  const t = d.transaction?.[i];
  if (!t) {
    throw new Error(`fixture has transaction ${i}`);
  }
  return t;
}
const count = (name: "account" | "budget" | "transaction") => d[name]?.length ?? 0;
const failingPush: SyncSource["push"] = async () => {
  throw new Error("no");
};
/** A transaction as the app sees it: the confirmed copy with any unanswered save over it. */
const shown = (replica: Replica, id: string) => replica.collections.transaction.get(id);

/** Folds partial cache writes the way the storage does: changed collections replace, the cursor moves. */
function cacheSink() {
  let cache: Snapshot = { cursor: 0, collections: {} };
  const writes: Array<Snapshot> = [];
  return {
    writes,
    get: () => cache,
    persist: async (changes: Snapshot) => {
      writes.push(changes);
      cache = {
        cursor: changes.cursor,
        collections: { ...cache.collections, ...changes.collections },
        outbox: changes.outbox,
      };
    },
  };
}

const deletion = (id: string) => [{ id, object: "reminder", user: 1, stamp: 0 }];

/** A promise settled from outside, as a server that answers when the test says so. */
function deferred<T>() {
  let resolve: ((value: T) => void) | undefined;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve: (value: T) => resolve?.(value) };
}

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

describe("replica (ported store semantics)", () => {
  it("full sync, then incremental upserts and tombstones; unknown fields survive", async () => {
    const pulls: Array<number> = [];
    const merchant = d.merchant?.[0];
    if (!merchant) {
      throw new Error("fixture has merchants");
    }
    const extra = { ...merchant, title: "Renamed", futureField: 42 };
    const replies: Array<DiffResponse> = [
      d,
      {
        serverTimestamp: T0 + 10,
        merchant: [extra],
        deletion: [{ id: demoIds.account.wallet, object: "account", user: 1, stamp: 1 }],
      },
    ];
    const source: SyncSource = {
      pull: async (ts) => {
        pulls.push(ts);
        const reply = replies.shift();
        if (!reply) {
          throw new Error("no more replies");
        }
        return structuredClone(reply);
      },
      push: failingPush,
    };
    const cache = cacheSink();
    const replica = createReplica(source, { persist: cache.persist });

    await replica.sync();
    expect(replica.list("account")).toHaveLength(count("account"));
    expect(replica.get("budget").size).toBe(count("budget")); // keyed by tag#date
    const accounts = replica.get("account");
    const tags = replica.list("tag");

    await replica.sync();
    expect(pulls).toEqual([0, T0 - 1]);
    expect(replica.get("account").has(demoIds.account.wallet)).toBe(false);
    expect(replica.get("account")).not.toBe(accounts); // a changed collection gets a new reference
    expect(replica.list("tag")).toBe(tags); // an untouched collection keeps its reference
    expect(replica.get("merchant").get(extra.id)).toEqual(extra);
    expect(replica.collections.merchant.get(extra.id)?.title).toBe("Renamed");
    expect(replica.collections.account.has(demoIds.account.wallet)).toBe(false);
    expect(cache.get().cursor).toBe(T0 + 10);

    const copy = createReplica(source);
    copy.load(cache.get());
    expect(copy.get("merchant").get(extra.id)).toEqual(extra);
    expect(copy.get("account").has(demoIds.account.wallet)).toBe(false);
  });

  it("a sync asked for while the cache is read waits for it and pulls from its cursor", async () => {
    const pulls: Array<number> = [];
    const source: SyncSource = {
      pull: async (ts) => {
        pulls.push(ts);
        return { serverTimestamp: T0 + 1 };
      },
      push: failingPush,
    };
    const replica = createReplica(source);
    const { promise: cached, resolve: read } = deferred<Snapshot>();
    const restored = replica.restore(cached);
    const synced = replica.sync();
    await Promise.resolve();
    expect(pulls).toEqual([]);
    expect(replica.collections.transaction.isReady()).toBe(false);
    read({ cursor: T0, collections: { transaction: d.transaction } });
    await restored;
    // every collection is ready once the cache filled the replica, the ones it does not hold too
    expect(replica.collections.transaction.size).toBe(count("transaction"));
    expect(replica.collections.budget.isReady()).toBe(true);
    await synced;
    expect(pulls).toEqual([T0 - 1]);
    expect(replica.list("transaction")).toHaveLength(count("transaction"));
  });

  it("a cache that cannot be read leaves a full sync", async () => {
    const pulls: Array<number> = [];
    const replica = createReplica({
      pull: async (ts) => {
        pulls.push(ts);
        return structuredClone(d);
      },
      push: failingPush,
    });
    await replica.restore(Promise.reject(new Error("storage blocked")));
    await replica.sync();
    expect(pulls).toEqual([0]);
  });

  it("save shows at once with a fresh changed stamp, and stops showing on failure", async () => {
    const base = fixtureSource(d);
    let fail = false;
    let seen: Transaction | undefined;
    const replica = createReplica({
      pull: base.pull,
      push: async (changes, ts) => {
        seen = changes.transaction?.[0];
        if (fail) {
          throw new Error("offline");
        }
        return base.push(changes, ts);
      },
    });
    await replica.sync();
    const t = tx(4);
    const before = Math.floor(Date.now() / 1000);

    const saving = replica.save({ transaction: [{ ...t, comment: "edited" }] });
    expect(shown(replica, t.id)?.comment).toBe("edited");
    expect(replica.get("transaction").get(t.id)?.comment).toBe(t.comment); // not confirmed yet
    await saving;
    const saved = replica.get("transaction").get(t.id);
    expect(saved?.comment).toBe("edited");
    expect(saved?.changed).toBeGreaterThanOrEqual(before);
    expect(seen?.changed).toBe(saved?.changed);

    fail = true;
    const row = shown(replica, t.id);
    if (!row) {
      throw new Error("shown");
    }
    // a row read from the collection goes back without DB's virtual fields
    const failing = replica.save({ transaction: [{ ...row, comment: "lost" }] });
    expect(shown(replica, t.id)?.comment).toBe("lost");
    await expect(failing).rejects.toThrow(/offline/);
    expect(Object.keys(seen ?? {}).some((key) => key.startsWith("$"))).toBe(false);
    expect(shown(replica, t.id)?.comment).toBe("edited");
    expect(replica.status().error?.message).toBe("offline");
  });

  it("a row missing from the push echo was dropped by the server and stops showing", async () => {
    const base = fixtureSource(d);
    const replica = createReplica({
      pull: base.pull,
      push: async () => ({ serverTimestamp: T0 + 1 }),
    });
    await replica.sync();
    const t = tx(0);
    const error = await replica
      .save({
        transaction: [
          { ...t, comment: "dropped" },
          { ...t, id: "new-id" },
        ],
      })
      .catch((error_: unknown) => error_);
    expect(error).toBeInstanceOf(NotAcceptedError);
    expect(String(error)).toMatch(/did not accept 2/);
    expect(shown(replica, t.id)?.comment).toBe(t.comment);
    expect(replica.collections.transaction.has("new-id")).toBe(false);
    expect(replica.status().error?.code).toBe("not-accepted");
  });

  it("a save during a running sync shows at once and survives the older copy that sync brings back", async () => {
    const base = fixtureSource(d);
    const replica = createReplica(base);
    await replica.sync();
    const t = tx(4);
    const { promise: gate, resolve: release } = deferred<void>();
    const order: Array<string> = [];
    const slow = createReplica({
      pull: async (ts) => {
        await gate;
        order.push("pull");
        return ts === 0 ? structuredClone(d) : { serverTimestamp: T0 + 1, transaction: [t] };
      },
      push: async (c, ts) => {
        order.push("push");
        return base.push(c, ts);
      },
    });
    slow.load(replica.snapshot());
    const syncing = slow.sync();
    await pause(0); // the pull is in flight
    const saving = slow.save({ transaction: [{ ...t, comment: "now" }] });
    expect(shown(slow, t.id)?.comment).toBe("now"); // visible before the sync finishes
    release();
    await syncing;
    expect(shown(slow, t.id)?.comment).toBe("now"); // the pulled older copy does not win
    await saving;
    expect(order).toEqual(["pull", "push"]);
    expect(shown(slow, t.id)?.comment).toBe("now");
    expect(slow.get("transaction").get(t.id)?.comment).toBe("now");
  });

  it("a failed save leaves the copy a pull brought meanwhile; an unanswered save is never cached", async () => {
    const t = tx(4);
    const remote = { ...t, comment: "edited elsewhere", changed: t.changed + 5 };
    const { promise: gate, resolve: release } = deferred<void>();
    const cache = cacheSink();
    const replica = createReplica(
      {
        pull: async (ts) => {
          if (ts === 0) {
            return structuredClone(d);
          }
          await gate;
          return { serverTimestamp: T0 + 1, transaction: [remote] };
        },
        push: async () => {
          throw new Error("offline");
        },
      },
      { persist: cache.persist },
    );
    await replica.sync();
    const syncing = replica.sync(); // pull in flight, brings the remote edit
    const saving = replica.save({ transaction: [{ ...t, comment: "mine" }] });
    release();
    await syncing;
    expect(shown(replica, t.id)?.comment).toBe("mine");
    // the pull is confirmed data and is cached at once; the unanswered save is not
    expect(cache.get().collections.transaction?.find((r) => r.id === t.id)?.comment).toBe(
      "edited elsewhere",
    );
    await expect(saving).rejects.toThrow(/offline/);
    expect(shown(replica, t.id)?.comment).toBe("edited elsewhere"); // not the stale pre-save copy
    expect(cache.writes.flatMap((w) => w.collections.transaction ?? [])).not.toContainEqual(
      expect.objectContaining({ comment: "mine" }),
    );
  });

  it("changed is stamped past the local copy when that one is not older than now (server clock ahead, same second)", async () => {
    const t = tx(4);
    const ahead = Math.floor(Date.now() / 1000) + 30;
    let sent: Transaction | undefined;
    const replica = createReplica({
      pull: async () => structuredClone({ ...d, transaction: [{ ...t, changed: ahead }] }),
      push: async (c) => {
        sent = c.transaction?.[0];
        return { ...structuredClone(c), serverTimestamp: 1 };
      },
    });
    await replica.sync();
    await replica.save({ transaction: [{ ...t, comment: "x" }] });
    expect(sent?.changed).toBe(ahead + 1);
  });

  it("a split push that fails midway keeps the accepted chunk; the unsent rows stop showing", async () => {
    const [a, b] = [tx(4), tx(5)];
    const base = fixtureSource(d);
    const replica = createReplica({
      pull: base.pull,
      push: async (c) => {
        const [sent, unsent] = c.transaction ?? [];
        if (!sent || !unsent) {
          throw new Error("two rows");
        }
        throw new PartialPushError(
          { serverTimestamp: T0 + 1, transaction: [sent] },
          { transaction: [unsent], deletion: c.deletion ?? [] },
          new Error("offline"),
        );
      },
    });
    await replica.sync();
    const m = d.merchant?.[0];
    if (!m) {
      throw new Error("fixture has merchants");
    }
    await expect(
      replica.save({
        transaction: [
          { ...a, comment: "kept" },
          { ...b, comment: "unsent" },
        ],
        deletion: [{ id: m.id, object: "merchant", user: 1, stamp: 0 }],
      }),
    ).rejects.toThrow(/offline/);
    expect(shown(replica, a.id)?.comment).toBe("kept");
    expect(replica.get("transaction").get(a.id)?.comment).toBe("kept");
    expect(shown(replica, b.id)?.comment).toBe(b.comment);
    expect(replica.collections.merchant.has(m.id)).toBe(true); // an unsent deletion is undone
    expect(replica.status().error).toEqual({ code: "partial", message: "offline" });
  });

  it("deleting a category drops its budgets at once and brings them back if the push fails", async () => {
    const base = fixtureSource(d);
    let fail = true;
    const replica = createReplica({
      pull: base.pull,
      push: async (c, ts) => (fail ? Promise.reject(new Error("offline")) : base.push(c, ts)),
    });
    await replica.sync();
    const tag = d.budget?.find((b) => b.tag)?.tag;
    if (!tag) {
      throw new Error("fixture has budgets");
    }
    const budgets = () =>
      [...replica.collections.budget.values()].filter((b) => b.tag === tag).length;
    const before = budgets();
    expect(before).toBeGreaterThan(0);
    const deletion = [{ id: tag, object: "tag", user: 1, stamp: 0 }];
    const failing = replica.save({ deletion });
    expect(budgets()).toBe(0);
    await expect(failing).rejects.toThrow(/offline/);
    expect(budgets()).toBe(before);
    fail = false;
    await replica.save({ deletion });
    expect(budgets()).toBe(0);
    expect(replica.list("budget")).toHaveLength(count("budget") - before);
  });

  it("a deleted plan takes its payments with it, saved here or pulled", async () => {
    const marker = d.reminderMarker?.[0];
    const other = d.reminderMarker?.find((m) => m.reminder !== marker?.reminder);
    if (!marker || !other) {
      throw new Error("fixture has two plans");
    }
    const base = fixtureSource(d);
    let pulled = false;
    const replica = createReplica({
      pull: async (ts) =>
        pulled ? { serverTimestamp: T0 + 10, deletion: deletion(other.reminder) } : base.pull(ts),
      push: base.push,
    });
    await replica.sync();
    await replica.save({ deletion: deletion(marker.reminder) });
    expect(replica.collections.reminderMarker.has(marker.id)).toBe(false);
    pulled = true;
    await replica.sync();
    expect(replica.collections.reminderMarker.has(other.id)).toBe(false);
  });

  it("refuses a second transaction for a planned payment another client already recorded", async () => {
    const marker = d.reminderMarker?.find((m) => m.state === "planned");
    const template = d.transaction?.find((t) => !t.deleted);
    if (!marker || !template) {
      throw new Error("fixture has a planned payment");
    }
    const recorded = {
      ...template,
      id: "70000000-0000-4000-8000-0000000000a1",
      reminderMarker: marker.id,
    };
    const base = fixtureSource(d);
    let pulled = false;
    const replica = createReplica({
      pull: async (ts) =>
        pulled
          ? {
              serverTimestamp: T0 + 10,
              transaction: [recorded],
              reminderMarker: [{ ...marker, state: "processed" }],
            }
          : base.pull(ts),
      push: base.push,
    });
    await replica.sync();
    pulled = true;
    await replica.sync();
    const second = { ...recorded, id: "70000000-0000-4000-8000-0000000000a2" };
    await expect(replica.save({ transaction: [second] })).rejects.toThrow("already recorded");
    // Editing the recorded one is still fine.
    await replica.save({ transaction: [{ ...recorded, comment: "edited" }] });
  });

  it("payments of a plan that ends before them stop showing, with no deletion sent", async () => {
    const marker = d.reminderMarker?.find((m) => m.state === "planned");
    const plan = d.reminder?.find((r) => r.id === marker?.reminder);
    if (!marker || !plan) {
      throw new Error("fixture has a planned payment");
    }
    const base = fixtureSource(d);
    let stopped = false;
    const replica = createReplica({
      pull: async (ts) =>
        stopped
          ? { serverTimestamp: T0 + 10, reminder: [{ ...plan, endDate: "2000-01-01" }] }
          : base.pull(ts),
      push: base.push,
    });
    await replica.sync();
    expect(replica.collections.reminderMarker.has(marker.id)).toBe(true);
    stopped = true;
    await replica.sync();
    expect(replica.collections.reminderMarker.has(marker.id)).toBe(false);
  });

  it.skipIf(typeof navigator === "undefined" || !navigator.locks)(
    "two replicas (tabs) never talk to the server at the same time",
    async () => {
      const { promise: gate, resolve: release } = deferred<void>();
      const order: Array<string> = [];
      const a = createReplica({
        pull: async () => {
          order.push("a start");
          await gate;
          order.push("a end");
          return structuredClone(d);
        },
        push: failingPush,
      });
      const b = createReplica({
        pull: async () => {
          order.push("b");
          return structuredClone(d);
        },
        push: failingPush,
      });
      const first = a.sync();
      await pause(10);
      const second = b.sync();
      await pause(10);
      release();
      await Promise.all([first, second]);
      expect(order).toEqual(["a start", "a end", "b"]);
    },
  );

  it("two unsent edits of one row: the first fails, the second stays shown and falls back to the server copy", async () => {
    const t = tx(4);
    const base = fixtureSource(d);
    for (const secondFails of [false, true]) {
      let calls = 0;
      // the second push waits until the state after the first failure is checked
      const { promise: gate, resolve: release } = deferred<void>();
      const replica = createReplica({
        pull: base.pull,
        push: async (c, ts) => {
          if (calls++ === 0) {
            throw new Error("offline");
          }
          await gate;
          if (secondFails) {
            throw new Error("offline");
          }
          return base.push(c, ts);
        },
      });
      await replica.sync();
      const first = replica.save({ transaction: [{ ...t, comment: "first" }] });
      const second = replica.save({ transaction: [{ ...t, comment: "second" }] });
      await expect(first).rejects.toThrow(/offline/);
      expect(shown(replica, t.id)?.comment).toBe("second"); // the later edit is not lost
      release();
      if (secondFails) {
        await expect(second).rejects.toThrow(/offline/);
      } else {
        await second;
      }
      expect(shown(replica, t.id)?.comment).toBe(secondFails ? t.comment : "second");
    }
  });

  it("users keep the server's order, which puts the signed-in user first", async () => {
    const me = d.user?.[0];
    if (!me) {
      throw new Error("fixture has a user");
    }
    // a family member whose id sorts before the signed-in user's
    const member = { ...me, id: me.id - 1, parent: me.id };
    const replica = createReplica(fixtureSource({ ...d, user: [me, member] }));
    await replica.sync();
    expect(replica.collections.user.toArray.map((u) => u.id)).toEqual([me.id, member.id]);
  });
});

const unreachable = () => new TypeError("Failed to fetch");

function offlineSource() {
  const base = fixtureSource(d);
  const state = { offline: true, pushes: [] as Array<string> };
  const source: SyncSource = {
    pull: async (ts) => {
      if (state.offline) {
        throw unreachable();
      }
      return base.pull(ts);
    },
    push: async (changes, ts) => {
      if (state.offline) {
        throw unreachable();
      }
      state.pushes.push(changes.transaction?.map((t) => t.comment).join(",") ?? "");
      return base.push(changes, ts);
    },
  };
  return { state, source, base };
}

describe("replica (offline outbox)", () => {
  it("the demo loads and saves while the browser is offline: it needs no network", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    try {
      const replica = createReplica(demoSource());
      await replica.sync();
      const [t] = replica.list("transaction");
      if (!t) {
        throw new Error("the demo has transactions");
      }
      await replica.save({ transaction: [{ ...t, comment: "offline demo" }] });
      expect(replica.get("transaction").get(t.id)?.comment).toBe("offline demo");
      expect(replica.status().queued).toBeFalsy();
      expect(replica.status().error).toBeFalsy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("a save made offline stays shown, is counted, and goes out with the next sync", async () => {
    const { state, source } = offlineSource();
    const replica = createReplica(source);
    state.offline = false;
    await replica.sync();
    state.offline = true;
    const t = tx(4);

    await replica.save({ transaction: [{ ...t, comment: "offline" }] }); // resolves: kept, not lost
    expect(shown(replica, t.id)?.comment).toBe("offline");
    expect(replica.get("transaction").get(t.id)?.comment).toBe(t.comment); // confirmed rows unchanged
    expect(replica.status().queued).toBe(1);
    expect(replica.status().error?.code).toBe("network");

    // a pull that cannot be made leaves it shown and waiting
    await expect(replica.sync()).rejects.toThrow();
    expect(shown(replica, t.id)?.comment).toBe("offline");

    state.offline = false;
    await replica.sync();
    expect(state.pushes).toEqual(["offline"]);
    expect(replica.status().queued).toBe(0);
    expect(replica.get("transaction").get(t.id)?.comment).toBe("offline");
    expect(shown(replica, t.id)?.comment).toBe("offline");
  });

  it("a recorded planned payment deleted offline can be taken back before it is sent", async () => {
    const { state, source } = offlineSource();
    const replica = createReplica(source);
    state.offline = false;
    await replica.sync();
    state.offline = true;
    const recorded = d.transaction?.find((t) => !t.deleted && t.reminderMarker !== null);
    if (!recorded) {
      throw new Error("fixture has a recorded planned payment");
    }

    await replica.save({ transaction: [deletedTransaction(recorded)] });
    const again = restoredTransaction(recorded);
    await replica.save({ transaction: [again] });
    expect(shown(replica, again.id)?.reminderMarker).toBe(recorded.reminderMarker);
    // it is live again, so it still counts once
    await expect(replica.save({ transaction: [{ ...again, id: "a-second-one" }] })).rejects.toThrow(
      "already recorded",
    );

    state.offline = false;
    await replica.sync();
    expect(replica.get("transaction").get(recorded.id)?.deleted ?? true).toBe(true);
    expect(shown(replica, again.id)?.deleted).toBe(false);
  });

  it("an account's balance moves with a save at once, while it waits, and once confirmed", async () => {
    const { state, source } = offlineSource();
    const cache = cacheSink();
    const replica = createReplica(source, { persist: cache.persist });
    state.offline = false;
    await replica.sync();
    state.offline = true;
    const expense = d.transaction?.find((t) => !t.deleted && t.outcome > 0 && t.income === 0);
    const id = expense?.outcomeAccount;
    if (!expense || !id) {
      throw new Error("fixture has an expense");
    }
    const balance = (of = replica) => of.collections.account.get(id)?.balance ?? Number.NaN;
    const start = balance();
    const refund = {
      ...expense,
      id: "refund",
      incomeAccount: id,
      income: 93_300.1,
      outcome: 0,
      reminderMarker: null,
    };

    const saving = replica.save({ transaction: [refund] });
    expect(balance()).toBeCloseTo(start + 93_300.1, 4);
    await saving;
    expect(replica.status().queued).toBe(1);
    expect(balance()).toBeCloseTo(start + 93_300.1, 4);
    expect(replica.get("account").get(id)?.balance).toBe(start); // the confirmed row is the server's

    // an edit and a deletion, waiting behind it, count from what is shown
    await replica.save({ transaction: [{ ...refund, income: 100 }] });
    expect(balance()).toBeCloseTo(start + 100, 4);
    await replica.save({ transaction: [{ ...expense, deleted: true }] });
    const end = start + 100 + expense.outcome;
    expect(balance()).toBeCloseTo(end, 4);

    await vi.waitFor(() => expect(cache.get().outbox).toHaveLength(3));
    const reopened = createReplica(source);
    reopened.load(cache.get());
    expect(balance(reopened)).toBeCloseTo(end, 4);

    state.offline = false;
    await replica.sync();
    expect(replica.get("account").get(id)?.balance).toBeCloseTo(end, 4);
    expect(balance()).toBeCloseTo(end, 4);
  });

  it("a balance pulled while a save waits still counts that save; a refused save gives it back", async () => {
    const base = fixtureSource(d);
    const wallet = d.account?.find((a) => a.id === demoIds.account.wallet);
    if (!wallet) {
      throw new Error("fixture has a wallet");
    }
    let status = 401;
    let first = true;
    const replica = createReplica({
      pull: async (ts) => {
        if (first) {
          return base.pull(ts);
        }
        return {
          serverTimestamp: T0 + 5,
          account: [{ ...wallet, balance: 5000, changed: T0 + 5 }],
        };
      },
      push: async () => {
        throw first ? unreachable() : new ZenMoneyError(status, null);
      },
    });
    await replica.sync();
    const income: Transaction = {
      ...tx(4),
      id: "income",
      deleted: false,
      reminderMarker: null,
      incomeAccount: wallet.id,
      outcomeAccount: wallet.id,
      income: 250,
      outcome: 0,
    };
    await replica.save({ transaction: [income] });
    first = false;
    await replica.sync();
    expect(replica.status().queued).toBe(1);
    expect(replica.collections.account.get(wallet.id)?.balance).toBe(5250);

    status = 400;
    await replica.sync();
    expect(replica.status().queued).toBe(0);
    expect(replica.collections.account.get(wallet.id)?.balance).toBe(5000);
  });

  it("saves wait behind each other and go out in order; a new one pushes the waiting ones first", async () => {
    const { state, source } = offlineSource();
    const replica = createReplica(source);
    state.offline = false;
    await replica.sync();
    state.offline = true;
    const t = tx(4);
    await replica.save({ transaction: [{ ...t, comment: "first" }] });
    await replica.save({ transaction: [{ ...t, comment: "second" }] });
    expect(replica.status().queued).toBe(2);
    expect(shown(replica, t.id)?.comment).toBe("second");

    state.offline = false;
    await replica.save({ transaction: [{ ...t, comment: "third" }] });
    expect(state.pushes).toEqual(["first", "second", "third"]);
    expect(replica.status().queued).toBe(0);
    expect(shown(replica, t.id)?.comment).toBe("third");
  });

  it("an offline deletion hides the row until the server confirms it", async () => {
    const { state, source } = offlineSource();
    const replica = createReplica(source);
    state.offline = false;
    await replica.sync();
    state.offline = true;
    const t = tx(4);
    await replica.save({ deletion: [{ id: t.id, object: "transaction", user: 1, stamp: 0 }] });
    expect(replica.collections.transaction.has(t.id)).toBe(false);
    expect(replica.get("transaction").has(t.id)).toBe(true);
  });

  it("a save the server answers and refuses is dropped from the outbox and stops showing", async () => {
    const base = fixtureSource(d);
    let offline = true;
    const replica = createReplica({
      pull: base.pull,
      push: async () => {
        if (offline) {
          throw unreachable();
        }
        return { serverTimestamp: T0 + 1 };
      },
    });
    await replica.sync();
    const t = tx(0);
    await replica.save({ transaction: [{ ...t, comment: "refused" }] });
    expect(replica.status().queued).toBe(1);
    offline = false;
    await replica.sync();
    expect(replica.status().queued).toBe(0);
    expect(replica.status().error?.code).toBe("not-accepted");
    expect(shown(replica, t.id)?.comment).toBe(t.comment);
  });

  it.each([401, 429, 502])("a waiting save stays when the server answers %i", async (status) => {
    const base = fixtureSource(d);
    let answer: Error | null = unreachable();
    const replica = createReplica({
      pull: base.pull,
      push: async (changes, ts) => {
        if (answer) {
          throw answer;
        }
        return base.push(changes, ts);
      },
    });
    await replica.sync();
    const t = tx(4);
    await replica.save({ transaction: [{ ...t, comment: "kept" }] });
    answer = new ZenMoneyError(status, null);
    await replica.sync();
    expect(replica.status().queued).toBe(1);
    expect(shown(replica, t.id)?.comment).toBe("kept");
    answer = null;
    await replica.sync();
    expect(replica.status().queued).toBe(0);
    expect(replica.get("transaction").get(t.id)?.comment).toBe("kept");
  });

  it("is in the cache while it is still being sent, so a reload then loses nothing", async () => {
    const base = fixtureSource(d);
    const { promise: gate, resolve: release } = deferred<void>();
    const cache = cacheSink();
    const replica = createReplica(
      {
        pull: base.pull,
        push: async (changes, ts) => {
          await gate;
          return base.push(changes, ts);
        },
      },
      { persist: cache.persist },
    );
    await replica.sync();
    const saving = replica.save({ transaction: [{ ...tx(4), comment: "in flight" }] });
    await vi.waitFor(() => expect(cache.get().outbox).toHaveLength(1));
    release();
    await saving;
    expect(cache.get().outbox).toEqual([]);
  });

  it("waits in the cache and comes back after a reload", async () => {
    const { state, source } = offlineSource();
    const cache = cacheSink();
    const replica = createReplica(source, { persist: cache.persist });
    state.offline = false;
    await replica.sync();
    state.offline = true;
    const t = tx(4);
    await replica.save({ transaction: [{ ...t, comment: "kept" }] });
    await vi.waitFor(() => expect(cache.get().outbox).toHaveLength(1));

    const reopened = createReplica(source);
    reopened.load(cache.get());
    expect(shown(reopened, t.id)?.comment).toBe("kept");
    expect(reopened.status().queued).toBe(1);
    state.offline = false;
    await reopened.sync();
    expect(state.pushes).toEqual(["kept"]);
    expect(reopened.status().queued).toBe(0);
  });
});

describe("replica (hidden service data)", () => {
  it("never shows another client's service reminder, its markers or its data account", async () => {
    const replica = createReplica(fixtureSource(d));
    await replica.sync();
    const { account, reminder, reminderMarker, transaction } = replica.collections;
    expect(replica.get("account").has(demoIds.account.service)).toBe(true); // kept, so it can be persisted
    expect(account.has(demoIds.account.service)).toBe(false);
    expect(account.size).toBe(replica.get("account").size - 1);
    expect(reminder.has(demoIds.reminder.service)).toBe(false);
    expect(reminderMarker.has(demoIds.marker.service)).toBe(false);
    expect(reminder.has(demoIds.reminder.rent)).toBe(true);
    expect(transaction.size).toBe(replica.get("transaction").size);
  });

  it("refuses writes to service data before applying or sending anything", async () => {
    const pushed: Array<unknown> = [];
    const base = fixtureSource(d);
    const replica = createReplica({
      pull: base.pull,
      push: async (c, ts) => (pushed.push(c), base.push(c, ts)),
    });
    await replica.sync();
    const account = replica.get("account").get(demoIds.account.service);
    if (!account) {
      throw new Error("fixture has the service account");
    }
    const transactions = replica.get("transaction");
    await expect(
      replica.save({
        transaction: [{ ...tx(4), comment: "would be fine alone" }],
        account: [{ ...account, title: "Mine" }],
      }),
    ).rejects.toBeInstanceOf(ServiceDataWriteError);
    await expect(
      replica.save({
        deletion: [{ id: demoIds.marker.service, object: "reminderMarker", user: 1, stamp: 0 }],
      }),
    ).rejects.toBeInstanceOf(ServiceDataWriteError);
    expect(replica.get("transaction")).toBe(transactions);
    expect(shown(replica, tx(4).id)?.comment).toBe(tx(4).comment); // nothing showed either
    expect(replica.get("account").get(demoIds.account.service)?.title).toBe(account.title);
    expect(pushed).toEqual([]);
    expect(replica.status().error).toBeNull();
  });
});

describe("replica (persistence and notifications)", () => {
  it("writes only the changed collections with the cursor, and everything when attached", async () => {
    const base = fixtureSource(d);
    const cache = cacheSink();
    const replica = createReplica(base);
    await replica.sync();
    await replica.attachPersistence(cache.persist);
    expect(Object.keys(cache.writes[0]?.collections ?? {}).sort()).toEqual(
      Object.keys(replica.snapshot().collections).sort(),
    );
    expect(cache.writes[0]?.cursor).toBe(T0);

    await replica.save({ transaction: [{ ...tx(4), comment: "edited" }] });
    // the save is written down before it is sent, then the answer's rows and the cleared outbox go together
    expect(cache.writes).toHaveLength(3);
    expect(cache.writes[1]?.outbox).toHaveLength(1);
    expect(Object.keys(cache.writes[1]?.collections ?? {})).toEqual([]);
    expect(Object.keys(cache.writes[2]?.collections ?? {})).toEqual(["transaction"]);
    expect(cache.writes[2]?.outbox).toEqual([]);
    expect(cache.writes[2]?.cursor).toBe(T0 + 1);
  });

  it("keeps unwritten collections for the next write when a cache write fails", async () => {
    const base = fixtureSource(d);
    const writes: Array<Array<string>> = [];
    let fail = true;
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const replica = createReplica(base, {
      persist: async (changes) => {
        writes.push(Object.keys(changes.collections));
        if (fail) {
          throw new Error("disk full");
        }
      },
    });
    await replica.sync();
    fail = false;
    const merchant = d.merchant?.[0];
    if (!merchant) {
      throw new Error("fixture has merchants");
    }
    await replica.save({ merchant: [{ ...merchant, title: "x" }] });
    expect(writes[1]?.length).toBe(writes[0]?.length);
    expect(errors).toHaveBeenCalledOnce();
    errors.mockRestore();
  });

  it("reports changes for other tabs only when a pull or push changed something", async () => {
    let changed = 0;
    const replica = createReplica(fixtureSource(d), { onChanged: () => changed++ });
    await replica.sync();
    expect(changed).toBe(1);
    await replica.sync(); // nothing new
    expect(changed).toBe(1);
    await replica.save({ transaction: [{ ...tx(4), comment: "x" }] });
    expect(changed).toBe(2);
  });

  it("stops showing and persisting once disposed", async () => {
    let persisted = 0;
    const replica = createReplica(fixtureSource(d), { persist: async () => void persisted++ });
    replica.dispose();
    await replica.sync();
    expect(persisted).toBe(0);
    expect(replica.collections.transaction.isReady()).toBe(false);
    expect(replica.collections.transaction.size).toBe(0);
  });

  it("empties the collections on dispose while screens still read them", async () => {
    const replica = createReplica(fixtureSource(d));
    await replica.sync();
    const screen = createLiveQueryCollection((q) => q.from({ t: replica.collections.transaction }));
    const reading = screen.subscribeChanges(() => {});
    await screen.preload();
    expect(screen.size).toBe(count("transaction"));
    replica.dispose();
    await vi.waitFor(() => expect(screen.size).toBe(0));
    expect(replica.collections.transaction.size).toBe(0);
    reading.unsubscribe();
  });
});

describe("auto-sync", () => {
  it("syncs on wake after cooldown and on ticks while visible, and stops", () => {
    let visible = true;
    let clock = 100_000;
    const run = {
      wake: vi.fn<(reason?: "focus" | "visible" | "online") => void>(),
      tick: vi.fn<() => void>(),
    };
    const stopped: Array<string> = [];
    const env: AutoSyncEnv = {
      visible: () => visible,
      now: () => clock,
      onWake: (fn) => {
        run.wake.mockImplementation(fn);
        return () => stopped.push("wake");
      },
      every: (_, fn) => {
        run.tick.mockImplementation(fn);
        return () => stopped.push("timer");
      },
    };
    const sync = vi.fn(async () => {});
    const { stop } = createAutoSync(sync, env);
    run.tick();
    // Immediate focus wake within cooldown is suppressed, avoiding visibility+focus double-fires.
    run.wake("focus");
    expect(sync).toHaveBeenCalledTimes(1);
    // Online reconnect bypasses cooldown immediately.
    run.wake("online");
    expect(sync).toHaveBeenCalledTimes(2);
    // After the 30s cooldown, focus wakes sync again.
    clock += 31_000;
    run.wake("focus");
    expect(sync).toHaveBeenCalledTimes(3);
    visible = false;
    run.tick();
    expect(sync).toHaveBeenCalledTimes(3);
    stop();
    expect(stopped.sort()).toEqual(["timer", "wake"]);
  });

  it("backs off while idle, resets on changes, and defers when a sibling tab synced recently", async () => {
    let clock = 1_000_000;
    let sharedLastSync = 0;
    let changed = false;
    const scheduled: Array<{ ms: number; fn: () => void }> = [];
    let wakeFn: ((reason?: "focus" | "visible" | "online") => void) | undefined;
    const env: AutoSyncEnv = {
      visible: () => true,
      now: () => clock,
      onWake: (fn) => {
        wakeFn = fn;
        return () => {};
      },
      after: (ms, fn) => {
        const entry = { ms, fn };
        scheduled.push(entry);
        return () => {};
      },
    };
    const sync = vi.fn(async () => changed);
    const { stop } = createAutoSync(sync, env, {
      stepsMs: [120_000, 300_000, 600_000],
      lastSyncAt: () => sharedLastSync,
    });

    expect(scheduled.at(-1)?.ms).toBe(120_000);
    // Idle tick 1 -> backs off to 300s
    clock += 120_000;
    scheduled.at(-1)?.fn();
    await Promise.resolve();
    await Promise.resolve();
    expect(sync).toHaveBeenCalledTimes(1);
    expect(scheduled.at(-1)?.ms).toBe(300_000);

    // Sibling tab synced 100s ago -> timer defers the remaining 200s instead of polling early
    clock += 300_000;
    sharedLastSync = clock - 100_000;
    scheduled.at(-1)?.fn();
    expect(sync).toHaveBeenCalledTimes(1);
    expect(scheduled.at(-1)?.ms).toBe(200_000);

    // Idle tick 2 -> backs off to 600s
    clock += 200_000;
    scheduled.at(-1)?.fn();
    await Promise.resolve();
    await Promise.resolve();
    expect(sync).toHaveBeenCalledTimes(2);
    expect(scheduled.at(-1)?.ms).toBe(600_000);

    // Next tick sees data change -> resets back to 120s
    changed = true;
    clock += 600_000;
    scheduled.at(-1)?.fn();
    await Promise.resolve();
    await Promise.resolve();
    expect(sync).toHaveBeenCalledTimes(3);
    expect(scheduled.at(-1)?.ms).toBe(120_000);

    // Wake after cooldown also resets
    clock += 40_000;
    wakeFn?.("visible");
    expect(sync).toHaveBeenCalledTimes(4);
    stop();
  });

  it("sends cursor without rewinding when the source has an inclusive cursor, and applies remote diffs", async () => {
    const pulls: Array<number> = [];
    const source: SyncSource = {
      inclusive: true,
      pull: async (ts) => {
        pulls.push(ts);
        return ts === 0 ? structuredClone(d) : { serverTimestamp: T0 + 5 };
      },
      push: failingPush,
    };
    const cache = cacheSink();
    const replica = createReplica(source, { persist: cache.persist });
    await replica.sync();
    await replica.sync();
    expect(pulls).toEqual([0, T0]);

    const t = tx(0);
    const writesBefore = cache.writes.length;
    expect(
      replica.applyRemote(T0, {
        serverTimestamp: T0 + 20,
        transaction: [{ ...t, comment: "from sibling tab" }],
      }),
    ).toBe(true);
    expect(replica.collections.transaction.get(t.id)?.comment).toBe("from sibling tab");
    // Sibling tab already persisted it, so no redundant cache write occurs.
    expect(cache.writes.length).toBe(writesBefore);
    // A diff from a cursor ahead of this tab's cannot be applied without a pull.
    expect(replica.applyRemote(T0 + 50, { serverTimestamp: T0 + 60 })).toBe(false);
  });
});
