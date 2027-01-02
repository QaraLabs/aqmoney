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
const entry = (seq: number, copy = false) => ({ seq, copy, bytes: Uint8Array.of(seq) });
const never = (): never => {
  throw new Error("fixture row");
};

/** The transactions, whatever order their parts came in. */
const byId = (cache: Pick<Snapshot, "collections"> | undefined) =>
  new Map(cache?.collections.transaction?.map((row) => [row.id, row]));

const comments = async (data: LocalData) =>
  (await data.loadCache())?.outbox?.map((payload) => payload.transaction?.[0]?.comment);

describe("local data", () => {
  it("stores the token and opens it again", async () => {
    const storage = memoryStorage();
    expect(await LocalData.open(storage)).toBeUndefined();
    await LocalData.create(storage, { token: "synthetic-token" });
    expect((await LocalData.open(storage))?.token).toBe("synthetic-token");
  });

  it("writes the changed collections with the cursor in one transaction", async () => {
    const storage = memoryStorage();
    const data = await LocalData.create(storage, { token: "t" });
    const commit = vi.spyOn(storage, "commit");
    await data.writeCache(snapshot);
    expect(commit).toHaveBeenCalledOnce();
    const names = [...(commit.mock.calls[0]?.[0].keys() ?? [])];
    expect(names.filter((name) => !name.startsWith("collection:transaction:")).sort()).toEqual([
      "collection:merchant",
      "collection:tag",
      "cursor",
    ]);
    const firstTags = storage.records.get("collection:tag");
    await data.writeCache({ cursor: d.serverTimestamp + 5, collections: { merchant: [] } });
    expect(storage.records.get("collection:tag")).toEqual(firstTags);
    const cache = await data.loadCache();
    expect(cache).toMatchObject({ cursor: d.serverTimestamp + 5, outbox: [] });
    expect(cache?.collections.tag).toEqual(snapshot.collections.tag);
    expect(cache?.collections.merchant).toEqual([]);
    expect(byId(cache)).toEqual(byId(snapshot));
  });

  it("writes only the part of a large collection that a save changed", async () => {
    const storage = memoryStorage();
    await (await LocalData.create(storage, { token: "t" })).writeCache(snapshot);
    const data = (await LocalData.open(storage))?.data ?? never();
    const rows = (await data.loadCache())?.collections.transaction ?? never();
    const commit = vi.spyOn(storage, "commit");
    const [first = never(), ...rest] = rows;
    const edited = { ...first, comment: "edited" };
    await data.writeCache({ cursor: 7, collections: { transaction: [edited, ...rest] } });
    expect([...(commit.mock.calls[0]?.[0].keys() ?? [])]).toHaveLength(2);
    const added = { ...first, id: "00000000-0000-4000-8000-0000000000zz" };
    await data.writeCache({ cursor: 8, collections: { transaction: [edited, ...rest, added] } });
    await data.writeCache({ cursor: 9, collections: { transaction: rest } });
    expect(byId(await data.loadCache())).toEqual(byId({ collections: { transaction: rest } }));
  });

  it("drops the whole cache when any part no longer parses, or there is no cursor", async () => {
    const storage = memoryStorage();
    const data = await LocalData.create(storage, { token: "t" });
    expect(await data.loadCache()).toBeUndefined();
    // a row that no longer matches the schema, as a cache from an older version could hold
    await data.writeCache({
      cursor: 5,
      collections: {
        tag: [Object.assign({}, d.tag?.[0] ?? never(), { title: 5 })],
        transaction: [Object.assign({}, d.transaction?.[0] ?? never(), { date: 5 })],
      },
    });
    expect(await data.loadCache()).toBeUndefined();
    // the next full sync takes the place of all of it, where nothing is left to write too
    await data.writeCache({ cursor: 6, collections: { tag: [], transaction: [] } });
    expect(await data.loadCache()).toMatchObject({ cursor: 6, collections: { tag: [] } });
  });

  it("reads a large collection whole, and drops it for one bad row late in it", async () => {
    const storage = memoryStorage();
    const data = await LocalData.create(storage, { token: "t" });
    const rows = Array.from({ length: 4500 }, (_, i) => ({
      ...(d.transaction?.[i % (d.transaction?.length ?? 1)] ?? never()),
      id: `row-${i}`,
    }));
    await data.writeCache({ cursor: 5, collections: { transaction: rows } });
    expect(byId(await data.loadCache())).toEqual(byId({ collections: { transaction: rows } }));

    await data.writeCache({
      cursor: 6,
      collections: { transaction: [...rows, { ...rows[0], date: "yesterday" }] },
    });
    expect(await data.loadCache()).toBeUndefined();
  });

  it("refuses to write once signed in again or signed out elsewhere", async () => {
    const storage = memoryStorage();
    const stale = await LocalData.create(storage, { token: "t" });
    const current = await LocalData.create(storage, { token: "t2" });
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
    const data = await LocalData.create(storage, { token: "t" });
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
    const a = await LocalData.create(storage, { token: "t" });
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

  it("keeps an AqMoney account as its entries, each save leaving with the entry that holds it", async () => {
    const storage = memoryStorage();
    const data = await LocalData.create(storage, { token: "key", server: "https://aq.example" });
    const save = { transaction: [d.transaction?.[0] ?? never()] };
    await data.writeAccount({ place: { member: 1 }, entries: [entry(1), entry(2)] }, [save]);
    const again = (await LocalData.open(storage))?.data ?? never();
    const kept = await again.readAccount();
    expect(kept?.place).toEqual({ member: 1 });
    expect(kept?.entries.map((bytes) => bytes[0])).toEqual([1, 2]);
    expect(kept?.outbox).toEqual([save]);

    // a full copy takes the place of what came before it, whichever tab kept that
    await again.writeAccount({ entries: [entry(10)] }, kept?.outbox);
    await data.writeAccount({ shared: { etag: "1" }, entries: [entry(11, true), entry(12)] }, []);
    const last = await again.readAccount();
    expect(last?.entries.map((bytes) => bytes[0])).toEqual([11, 12]);
    expect(last?.shared).toEqual({ etag: "1" });
    expect(last?.outbox).toEqual([]);

    await LocalData.create(storage, { token: "another" });
    expect(await again.readAccount()).toBeUndefined();
    await expect(again.writeAccount({ entries: [entry(13)] }, [])).rejects.toBeInstanceOf(
      SignedOutError,
    );
  });

  it("keeps the first of two account keys that are to come, for the server may have it", async () => {
    const storage = memoryStorage();
    const server = "https://aq.example";
    const one = await LocalData.create(storage, { token: "old", server });
    const other = (await LocalData.open(storage))?.data;
    expect(await one.stageKey("first")).toBe("first");
    expect(await other?.stageKey("second")).toBe("first");
    await one.writeKey({ token: "first", server });
    expect(await other?.stagedKey()).toBeUndefined();
    expect(await other?.stageKey("second")).toBe("second");
  });

  it("opens nothing with a sign-in from before accounts had keys, and says whose it was", async () => {
    const storage = memoryStorage();
    storage.records.set("sign-in", {
      id: "1",
      token: "access",
      aqmoney: { server: "https://aq.example", refreshToken: "r", expiresAt: 1 },
    });
    expect(await LocalData.open(storage)).toBeUndefined();
    const email = "dana@example.com";
    storage.records.set("collection:user", [{ id: 1_000_001, email }, { id: 1_000_002 }]);
    storage.records.set("outbox:1", { tag: [] });
    storage.records.set("note:qaramoney-events", "marks");
    expect(await LocalData.earlier(storage)).toEqual({
      server: "https://aq.example",
      member: 1_000_001,
      email,
      outbox: [{ tag: [] }],
      notes: new Map([["qaramoney-events", "marks"]]),
    });
  });
});
