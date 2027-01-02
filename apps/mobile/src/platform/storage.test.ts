import { describe, expect, it } from "vite-plus/test";
import { z } from "zod/mini";

import { DeviceLock } from "@aqmoney/core/shared/lock/device-lock.ts";
import { LocalData } from "@aqmoney/core/shared/api/zenmoney/storage.ts";
import { concat, primitives, setPrimitives } from "@aqmoney/engine/vault/primitives.ts";

import { deviceStorage } from "./storage.ts";
import type { Cell, Keychain, Rows } from "./storage.ts";

/** SQLite's rows and the Keychain, as maps. */
function setup() {
  let table = new Map<string, Cell>();
  const items = new Map<string, string>();
  const rows: Rows = {
    get: (key) => table.get(key),
    all: () => [...table],
    set: (key, value) => void table.set(key, value),
    delete: (key) => void table.delete(key),
    clear: () => table.clear(),
    purge() {},
    transaction(body) {
      const before = new Map(table);
      try {
        body();
      } catch (error) {
        table = before;
        throw error;
      }
    },
  };
  const keychain: Keychain = {
    get: (name) => items.get(name) ?? null,
    delete: async (name) => void items.delete(name),
  };
  return { rows, items, keychain, table: () => table, storage: deviceStorage(rows, keychain) };
}

const bytesSchema = z.custom<Uint8Array>((value) => ArrayBuffer.isView(value));

describe("deviceStorage", () => {
  it("stores sealed Uint8Array records as BLOBs and plain records as JSON", async () => {
    const { storage, items, table } = setup();
    const sealed = new Uint8Array([1, 2, 3, 254, 255]);
    await storage.commit(
      new Map<string, unknown>([
        ["lock", { id: "lock-1" }],
        ["owner", "owner-1"],
        ["sign-in", sealed],
      ]),
    );
    expect(table().get("sign-in")).toBeInstanceOf(Uint8Array);
    expect(typeof table().get("lock")).toBe("string");
    expect(typeof table().get("owner")).toBe("string");
    expect(items.size).toBe(0);
    expect(await storage.read("sign-in", bytesSchema)).toEqual(sealed);
    expect(await storage.read("owner", z.string())).toBe("owner-1");
    expect(await storage.read("lock", z.object({ id: z.string() }))).toEqual({ id: "lock-1" });
    expect((await storage.readAll()).get("sign-in")).toEqual(sealed);
  });

  it("reads an earlier version's Keychain slots once and removes them when protected", async () => {
    const real = primitives();
    setPrimitives({ ...real, stretch: (given, salt) => real.sha256(concat(given, salt)) });

    const { storage, items, table } = setup();
    // Simulate commit 9ca4fd94: rows point to slot a/b and Keychain holds JSON secrets.
    table().set("sign-in", "a");
    items.set("sign-in.a", JSON.stringify({ id: "u1", token: "legacy-token" }));
    table().set("mirror", "b");
    items.set(
      "mirror.b",
      JSON.stringify({ token: "mirror-token", user: 1, instruments: [], behind: false }),
    );
    table().set("sync", "a");
    items.set(
      "sync.a",
      JSON.stringify({
        server: "https://api.aqmoney.app",
        accessToken: "at",
        refreshToken: "rt",
        expiresAt: 100,
      }),
    );
    table().set("outbox:1", JSON.stringify({ transaction: [] }));
    table().set("cursor", JSON.stringify(42));

    const lock = new DeviceLock(storage);
    expect(await lock.state()).toBe("unprotected");

    await lock.protect("correct horse battery");

    // Legacy Keychain slots are gone, and secrets are now sealed BLOBs in SQLite.
    expect(items.size).toBe(0);
    expect(table().get("sign-in")).toBeInstanceOf(Uint8Array);
    expect(table().get("mirror")).toBeInstanceOf(Uint8Array);
    expect(table().get("sync")).toBeInstanceOf(Uint8Array);
    expect(table().get("outbox:1")).toBeInstanceOf(Uint8Array);
    expect(typeof table().get("lock")).toBe("string");
    expect(typeof table().get("owner")).toBe("string");

    const opened = await LocalData.open(lock.storage);
    expect(opened?.token).toBe("legacy-token");
    expect(opened?.mirror?.token).toBe("mirror-token");
    expect(opened?.link?.server).toBe("https://api.aqmoney.app");
  });

  it("does not find a legacy sign-in whose Keychain item outlived a deleted app", async () => {
    const { items, keychain } = setup();
    items.set("sign-in.a", JSON.stringify({ id: "u1", token: "old" }));
    const reinstalled = deviceStorage(setup().rows, keychain);
    expect(await reinstalled.read("sign-in", z.object({ token: z.string() }))).toBeUndefined();
  });

  it("writes nothing when the guard refuses", async () => {
    const { storage } = setup();
    await storage.commit(new Map([["owner", "mine"]]));
    const written = await storage.commit(new Map([["cursor", new Uint8Array([9])]]), {
      guard: { key: "owner", accept: (value) => value === "other" },
    });
    expect(written).toBe(false);
    expect(await storage.read("cursor", bytesSchema)).toBeUndefined();
  });

  it("deletes everything, legacy Keychain slots included, on destroy", async () => {
    const { storage, items, table } = setup();
    table().set("sign-in", "a");
    items.set("sign-in.a", JSON.stringify({ id: "u1", token: "secret" }));
    items.set("mirror.b", JSON.stringify({ token: "mirror" }));
    table().set("lock", JSON.stringify({ id: "l1" }));
    await storage.destroy();
    expect(table().size).toBe(0);
    expect(items.size).toBe(0);
  });

  it("rolls back the table if a write fails inside a transaction", async () => {
    const { storage, rows } = setup();
    const first = new Uint8Array([1, 2, 3]);
    await storage.commit(new Map([["sign-in", first]]));
    const set = rows.set;
    rows.set = () => {
      throw new Error("disk full");
    };
    await expect(storage.commit(new Map([["sign-in", new Uint8Array([4, 5, 6])]]))).rejects.toThrow(
      "disk full",
    );
    rows.set = set;
    expect(await storage.read("sign-in", bytesSchema)).toEqual(first);
  });
});
