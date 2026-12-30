import { describe, expect, it } from "vite-plus/test";
import { z } from "zod/mini";

import { deviceStorage } from "./storage.ts";
import type { Keychain, Rows } from "./storage.ts";

/** SQLite's rows and the Keychain, as maps. */
function setup() {
  let table = new Map<string, string>();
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
    set: (name, value) => void items.set(name, value),
    delete: async (name) => void items.delete(name),
  };
  return { rows, items, keychain, table: () => table, storage: deviceStorage(rows, keychain) };
}

const signIn = z.object({ token: z.string() });

describe("deviceStorage", () => {
  it("keeps what signs requests in the Keychain, never in the database", async () => {
    const { storage, items, table } = setup();
    await storage.commit(
      new Map<string, unknown>([
        ["sign-in", { token: "secret-1" }],
        ["mirror", { token: "secret-2" }],
        ["sync", { refreshToken: "secret-3" }],
        ["cursor", 7],
      ]),
    );
    expect([...table().values()].join(" ")).not.toContain("secret");
    expect(items.size).toBe(3);
    expect(await storage.read("sign-in", signIn)).toEqual({ token: "secret-1" });
    expect(await storage.read("cursor", z.number())).toBe(7);
    expect((await storage.readAll()).get("mirror")).toEqual({ token: "secret-2" });
  });

  it("leaves one Keychain item per secret after it changes", async () => {
    const { storage, items } = setup();
    await storage.commit(new Map([["sign-in", { token: "first" }]]));
    await storage.commit(new Map([["sign-in", { token: "second" }]]));
    expect(await storage.read("sign-in", signIn)).toEqual({ token: "second" });
    expect([...items.values()]).toEqual([JSON.stringify({ token: "second" })]);
  });

  it("keeps the old secret when the write to the database fails", async () => {
    const { storage, rows } = setup();
    await storage.commit(new Map([["sign-in", { token: "first" }]]));
    const set = rows.set;
    rows.set = () => {
      throw new Error("disk full");
    };
    await expect(storage.commit(new Map([["sign-in", { token: "second" }]]))).rejects.toThrow(
      "disk full",
    );
    rows.set = set;
    expect(await storage.read("sign-in", signIn)).toEqual({ token: "first" });
  });

  it("does not find a sign-in that outlived a deleted app", async () => {
    const { storage, items, keychain } = setup();
    await storage.commit(new Map([["sign-in", { token: "old" }]]));
    expect(items.size).toBe(1);
    const reinstalled = deviceStorage(setup().rows, keychain);
    expect(await reinstalled.read("sign-in", signIn)).toBeUndefined();
  });

  it("writes nothing when the guard refuses", async () => {
    const { storage } = setup();
    await storage.commit(new Map([["sign-in", { token: "mine" }]]));
    const written = await storage.commit(new Map([["cursor", 1]]), {
      guard: { key: "sign-in", accept: (value) => signIn.safeParse(value).data?.token === "other" },
    });
    expect(written).toBe(false);
    expect(await storage.read("cursor", z.number())).toBeUndefined();
  });

  it("deletes everything, the Keychain included", async () => {
    const { storage, items, table } = setup();
    await storage.commit(
      new Map<string, unknown>([
        ["sign-in", { token: "secret" }],
        ["account:1", { id: "1" }],
      ]),
    );
    await storage.destroy();
    expect(table().size).toBe(0);
    expect(items.size).toBe(0);
  });

  it("keeps a sign-in written while the one before it is still being cleared", async () => {
    const { storage, keychain } = setup();
    const { delete: remove } = keychain;
    keychain.delete = async (name) => {
      await new Promise((done) => {
        setTimeout(done, 5);
      });
      await remove(name);
    };
    await storage.commit(new Map([["sign-in", { token: "one" }]]));
    await Promise.all([
      storage.commit(new Map([["sign-in", { token: "two" }]])),
      storage.commit(new Map([["sign-in", { token: "three" }]])),
    ]);
    expect(await storage.read("sign-in", signIn)).toEqual({ token: "three" });
  });
});
