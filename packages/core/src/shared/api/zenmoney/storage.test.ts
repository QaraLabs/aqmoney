import { describe, expect, it, vi } from "vite-plus/test";

import { demoDiff } from "./fixture.ts";
import { createReplica } from "./replica.ts";
import type { Snapshot } from "./replica.ts";
import { fixtureSource } from "./source.ts";
import { LocalData, memoryStorage, SignedOutError } from "./storage.ts";

const d = demoDiff(new Date(2026, 10, 18));
const snapshot: Snapshot = {
  cursor: d.serverTimestamp,
  collections: { tag: d.tag ?? [], merchant: d.merchant ?? [], transaction: d.transaction ?? [] },
};
const never = (): never => {
  throw new Error("fixture row");
};

const comments = async (data: LocalData) =>
  (await data.loadCache())?.outbox?.map((payload) => payload.transaction?.[0]?.comment);

describe("local data", () => {
  it("stores the token and opens it again", async () => {
    const storage = memoryStorage();
    expect(await LocalData.open(storage)).toBeUndefined();
    await LocalData.create(storage, "synthetic-token");
    expect((await LocalData.open(storage))?.token).toBe("synthetic-token");
  });

  it("writes the changed collections with the cursor in one transaction", async () => {
    const storage = memoryStorage();
    const data = await LocalData.create(storage, "t");
    const commit = vi.spyOn(storage, "commit");
    await data.writeCache(snapshot);
    expect(commit).toHaveBeenCalledOnce();
    expect([...(commit.mock.calls[0]?.[0].keys() ?? [])].sort()).toEqual([
      "collection:merchant",
      "collection:tag",
      "collection:transaction",
      "cursor",
    ]);
    const firstTags = storage.records.get("collection:tag");
    await data.writeCache({ cursor: d.serverTimestamp + 5, collections: { merchant: [] } });
    expect(storage.records.get("collection:tag")).toEqual(firstTags);
    expect(await data.loadCache()).toEqual({
      cursor: d.serverTimestamp + 5,
      collections: { ...snapshot.collections, merchant: [] },
      outbox: [],
    });
  });

  it("drops the whole cache when any part no longer parses, or there is no cursor", async () => {
    const storage = memoryStorage();
    const data = await LocalData.create(storage, "t");
    expect(await data.loadCache()).toBeUndefined();
    // a row that no longer matches the schema, as a cache from an older version could hold
    await data.writeCache({
      cursor: 5,
      collections: { tag: [Object.assign({}, d.tag?.[0] ?? never(), { title: 5 })] },
    });
    expect(await data.loadCache()).toBeUndefined();
  });

  it("reads a large collection whole and in order, and drops it for one bad row late in it", async () => {
    const storage = memoryStorage();
    const data = await LocalData.create(storage, "t");
    const rows = Array.from({ length: 4500 }, (_, i) => ({
      ...(d.transaction?.[i % (d.transaction?.length ?? 1)] ?? never()),
      id: `row-${i}`,
    }));
    await data.writeCache({ cursor: 5, collections: { transaction: rows } });
    expect(await data.loadCache()).toEqual({
      cursor: 5,
      collections: { transaction: rows },
      outbox: [],
    });

    await data.writeCache({
      cursor: 6,
      collections: { transaction: [...rows, { ...rows[0], date: "yesterday" }] },
    });
    expect(await data.loadCache()).toBeUndefined();
  });

  it("refuses to write once signed in again or signed out elsewhere", async () => {
    const storage = memoryStorage();
    const stale = await LocalData.create(storage, "t");
    const current = await LocalData.create(storage, "t2");
    await expect(stale.writeCache(snapshot)).rejects.toBeInstanceOf(SignedOutError);
    expect(storage.records.has("cursor")).toBe(false);
    expect(await stale.loadCache()).toBeUndefined();
    await current.writeCache(snapshot);

    await storage.destroy();
    await expect(current.writeCache(snapshot)).rejects.toBeInstanceOf(SignedOutError);
    expect(storage.records.size).toBe(0);
  });

  it("keeps what a replica saved while offline, and gives it back", async () => {
    const storage = memoryStorage();
    const data = await LocalData.create(storage, "t");
    const base = fixtureSource(d);
    const replica = createReplica(
      {
        pull: base.pull,
        push: async () => {
          throw new TypeError("Failed to fetch");
        },
      },
      { persist: (changes) => data.writeCache(changes) },
    );
    await replica.sync();
    const t = d.transaction?.[0];
    if (!t) {
      throw new Error("fixture has transactions");
    }
    await replica.save({ transaction: [{ ...t, comment: "offline" }] });
    await vi.waitFor(async () => expect((await data.loadCache())?.outbox).toHaveLength(1));
    expect((await data.loadCache())?.outbox?.[0]?.transaction?.[0]?.comment).toBe("offline");
  });

  it("keeps the saves waiting in another tab, oldest first, until the tab that has them sends them", async () => {
    const storage = memoryStorage();
    const a = await LocalData.create(storage, "t");
    const b = (await LocalData.open(storage))?.data ?? never();
    const t = d.transaction?.[0] ?? never();
    const save = (comment: string) => ({ transaction: [{ ...t, comment }] });
    const [first, second] = [save("tab A"), save("tab B")];
    const clock = vi.spyOn(Date, "now").mockReturnValue(1_000_000_000_000);
    await a.writeCache({ cursor: 5, collections: {}, outbox: [first] });
    clock.mockRestore();
    await b.writeCache({ cursor: 6, collections: {}, outbox: [] });
    await b.writeCache({ cursor: 6, collections: {}, outbox: [second] });
    const reopened = (await LocalData.open(storage))?.data ?? never();
    expect(await comments(reopened)).toEqual(["tab A", "tab B"]);
    await a.writeCache({ cursor: 7, collections: {}, outbox: [] });
    expect(await comments(reopened)).toEqual(["tab B"]);
  });

  it("moves an outbox an earlier version stored in one record", async () => {
    const storage = memoryStorage();
    const data = await LocalData.create(storage, "t");
    storage.records.set("cursor", 5);
    storage.records.set("outbox", [{ transaction: [d.transaction?.[0] ?? never()] }]);
    const outbox = (await data.loadCache())?.outbox;
    expect(outbox).toHaveLength(1);
    await data.writeCache({ cursor: 6, collections: {}, outbox });
    expect(storage.records.has("outbox")).toBe(false);
    expect((await data.loadCache())?.outbox).toEqual(outbox);
  });
});
