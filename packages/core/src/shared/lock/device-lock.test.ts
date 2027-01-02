import {
  concat,
  primitives,
  randomBytes,
  setPrimitives,
} from "@aqmoney/engine/vault/primitives.ts";
import type { Bytes } from "@aqmoney/engine/vault/primitives.ts";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { z } from "zod/mini";

import { demoDiff } from "#/shared/api/zenmoney/fixture.ts";
import { LocalData, memoryStorage } from "#/shared/api/zenmoney/storage.ts";

import { DeviceLock, LockedError, passwordProblem } from "./device-lock.ts";
import type { Biometrics } from "./device-lock.ts";

const anything = z.unknown();
const password = "correct horse battery";

beforeAll(() => {
  // what a guess costs is scrypt's own matter, and would take these tests a minute
  const real = primitives();
  setPrimitives({ ...real, stretch: (given, salt) => real.sha256(concat(given, salt)) });
});

/** A finger that the reader puts on the sensor, or not. */
function finger() {
  const secrets = new Map<string, Bytes>();
  const state = { there: true };
  const biometrics: Biometrics = {
    available: async () => true,
    enrol: async () => {
      const secret = randomBytes(32);
      secrets.set(String(secrets.size + 1), secret);
      return { kept: { id: String(secrets.size) }, secret };
    },
    ask: async (kept) => {
      const { id } = z.object({ id: z.string() }).parse(kept);
      return state.there ? secrets.get(id) : undefined;
    },
    forget: async (kept) => {
      secrets.delete(z.object({ id: z.string() }).parse(kept).id);
    },
  };
  return { biometrics, secrets, state };
}

describe("the lock of a device", () => {
  it("seals what is kept, and opens with the password alone", async () => {
    const raw = memoryStorage();
    const lock = new DeviceLock(raw);
    expect(await lock.state()).toBe("none");
    await expect(lock.storage.read("sign-in", anything)).rejects.toBeInstanceOf(LockedError);
    await lock.protect(password);
    expect(await lock.state()).toBe("open");
    await LocalData.create(lock.storage, { token: "a-token" });

    const bytes = [...raw.records].map(([name, value]) =>
      ArrayBuffer.isView(value)
        ? `${name} ${Buffer.from(value.buffer).toString("latin1")}`
        : `${name} ${JSON.stringify(value)}`,
    );
    expect(bytes.map((line) => line.split(" ")[0]).sort()).toEqual(["lock", "owner", "sign-in"]);
    expect(bytes.join("\n")).not.toContain("a-token");
    expect(bytes.join("\n")).not.toContain(password);

    // the app again: another run of it, or another tab
    const again = new DeviceLock(raw);
    expect(await again.state()).toBe("locked");
    await expect(LocalData.open(again.storage)).rejects.toBeInstanceOf(LockedError);
    expect(await again.unlock("correct horse batter")).toBe(false);
    expect(await again.state()).toBe("locked");
    expect(await again.unlock(password)).toBe(true);
    expect((await LocalData.open(again.storage))?.token).toBe("a-token");

    again.lock();
    expect(await again.state()).toBe("locked");
    await expect(again.storage.readAll()).rejects.toBeInstanceOf(LockedError);
    await expect(again.storage.commit(new Map([["x", 1]]))).rejects.toBeInstanceOf(LockedError);
  });

  it("changes its password for the right one, and the old one opens nothing", async () => {
    const raw = memoryStorage();
    const lock = new DeviceLock(raw);
    await lock.protect(password);
    await LocalData.create(lock.storage, { token: "a-token" });
    expect(await lock.changePassword("wrong password", "another password")).toBe(false);
    expect(await lock.changePassword(password, "another password")).toBe(true);
    const again = new DeviceLock(raw);
    expect(await again.unlock(password)).toBe(false);
    expect(await again.unlock("another password")).toBe(true);
    expect((await LocalData.open(again.storage))?.token).toBe("a-token");
  });

  it("opens with a finger once the reader turned that on, and the password still does", async () => {
    const raw = memoryStorage();
    const { biometrics, secrets, state } = finger();
    const lock = new DeviceLock(raw, biometrics);
    await lock.protect(password);
    await LocalData.create(lock.storage, { token: "a-token" });
    expect(await lock.biometricsState()).toEqual({ available: true, on: false, alone: false });
    await lock.setBiometrics(true);
    expect(await lock.biometricsState()).toEqual({ available: true, on: true, alone: false });
    expect(secrets.size).toBe(1);

    const again = new DeviceLock(raw, biometrics);
    expect(await again.state()).toBe("locked");
    state.there = false;
    expect(await again.unlockWithBiometrics()).toBe(false);
    expect(await again.state()).toBe("locked");
    state.there = true;
    expect(await again.unlockWithBiometrics()).toBe(true);
    expect((await LocalData.open(again.storage))?.token).toBe("a-token");
    expect(await again.changePassword(password, "another password")).toBe(true);
    expect((await again.biometricsState()).on).toBe(true);

    await again.setBiometrics(false);
    expect(secrets.size).toBe(0);
    const last = new DeviceLock(raw, biometrics);
    expect(await last.state()).toBe("locked");
    expect(await last.unlockWithBiometrics()).toBe(false);
    expect(await last.unlock("another password")).toBe(true);
  });

  it("takes a password and a finger at once, and the password alone when the finger is not there", async () => {
    const raw = memoryStorage();
    const { biometrics } = finger();
    const lock = new DeviceLock(raw, biometrics);
    expect(await lock.protect(password, true)).toBe(true);
    await LocalData.create(lock.storage, { token: "a-token" });
    const again = new DeviceLock(raw, biometrics);
    expect(await again.state()).toBe("locked");
    expect(await again.unlockWithBiometrics()).toBe(true);

    const refused = new DeviceLock(memoryStorage(), {
      ...biometrics,
      enrol: () => Promise.reject(new DOMException("turned away", "NotAllowedError")),
    });
    expect(await refused.protect(password, true)).toBe(false);
    expect(await refused.state()).toBe("open");
    expect(await refused.unlock(password)).toBe(true);
  });

  it("opens with a finger alone, and takes a password later", async () => {
    const raw = memoryStorage();
    const { biometrics, secrets, state } = finger();
    const lock = new DeviceLock(raw, biometrics);
    expect(await lock.protect(undefined, true)).toBe(true);
    await LocalData.create(lock.storage, { token: "a-token" });
    expect(await lock.biometricsState()).toEqual({ available: true, on: true, alone: true });
    expect(await lock.confirm()).toBe(true);
    expect(await lock.confirm("")).toBe(false);

    const again = new DeviceLock(raw, biometrics);
    expect(await again.state()).toBe("locked");
    expect(await again.unlock("")).toBe(false);
    state.there = false;
    expect(await again.unlockWithBiometrics()).toBe(false);
    state.there = true;
    expect(await again.unlockWithBiometrics()).toBe(true);
    expect((await LocalData.open(again.storage))?.token).toBe("a-token");

    // what is the only way in stays
    await expect(again.setBiometrics(false)).rejects.toThrow("Nothing else opens the app");
    expect(secrets.size).toBe(1);
    expect(await again.changePassword(undefined, password)).toBe(true);
    expect(await again.changePassword(undefined, "another password")).toBe(false);
    await again.setBiometrics(false);
    const last = new DeviceLock(raw, biometrics);
    expect(await last.unlock(password)).toBe(true);
  });

  it("takes what a finger has just given, and does nothing when it was not there", async () => {
    const raw = memoryStorage();
    raw.records.set("sign-in", { id: "one", token: "a-token" });
    const { biometrics } = finger();
    const refused = new DeviceLock(raw, {
      ...biometrics,
      enrol: () => Promise.reject(new Error()),
    });
    expect(await refused.protect(undefined, true, { migrating: true })).toBe(false);
    expect(await refused.state()).toBe("unprotected");
    expect([...raw.records.keys()]).toEqual(["sign-in"]);

    const lock = new DeviceLock(raw, biometrics);
    const given = await biometrics.enrol();
    expect(await lock.protect(undefined, given, { migrating: true })).toBe(true);
    const again = new DeviceLock(raw, biometrics);
    expect(await again.state()).toBe("locked");
    expect(await again.unlockWithBiometrics()).toBe(true);
    expect((await LocalData.open(again.storage))?.token).toBe("a-token");
  });

  it("puts what an earlier version kept open behind the password", async () => {
    const raw = memoryStorage();
    raw.records.set("sign-in", { id: "one", token: "a-token" });
    raw.records.set("outbox:1", { transaction: [] });
    const [user] = demoDiff().user ?? [];
    if (!user) {
      throw new Error("demo has a user");
    }
    raw.records.set("collection:user", [user]);
    raw.records.set("collection:tag", [{ title: "Groceries" }]);
    raw.records.set("cursor", 5);
    const lock = new DeviceLock(raw);
    expect(await lock.state()).toBe("unprotected");
    await lock.protect(password, false, { migrating: true });
    expect([...raw.records.keys()].sort()).toEqual([
      "collection:user",
      "lock",
      "outbox:1",
      "owner",
      "sign-in",
    ]);
    const again = new DeviceLock(raw);
    expect(await again.unsent()).toBe(1);
    expect(await again.unlock(password)).toBe(true);
    const opened = await LocalData.open(again.storage);
    expect(opened?.token).toBe("a-token");
    // Outbox and user identity survive before the first post-upgrade sync writes a cursor.
    expect(await opened?.data.loadCache()).toEqual({
      cursor: 0,
      collections: {},
      outbox: [{ transaction: [] }],
    });
    expect(await opened?.data.loadCarryOver()).toEqual({
      userId: user.id,
      outbox: [{ transaction: [] }],
    });
    // and it can be written on
    await opened?.data.writeCache({ cursor: 6, collections: { tag: [] } });
    expect(await opened?.data.loadCache()).toMatchObject({
      cursor: 6,
      outbox: [{ transaction: [] }],
    });
  });

  it("refuses a second upgrade tab and a stale replacement commit", async () => {
    const raw = memoryStorage();
    raw.records.set("sign-in", { id: "one", token: "a-token" });
    const tabA = new DeviceLock(raw);
    const tabB = new DeviceLock(raw);
    await tabA.protect(password, false, { migrating: true });
    await expect(
      tabB.protect("second password", false, { migrating: true }),
    ).rejects.toBeInstanceOf(LockedError);
    expect((await LocalData.open(tabA.storage))?.token).toBe("a-token");

    // Stale owner guard blocks overwriting a newer sign-in.
    const firstOwner = z.string().parse(raw.records.get("owner"));
    await LocalData.create(tabA.storage, { token: "newer-token" }, { expectedOwner: firstOwner });
    await expect(
      LocalData.create(tabA.storage, { token: "stale-token" }, { expectedOwner: firstOwner }),
    ).rejects.toThrow("The sign-in changed");
    expect((await LocalData.open(tabA.storage))?.token).toBe("newer-token");
  });

  it("keeps a password that another tab changed while a sign-in was replaced", async () => {
    const raw = memoryStorage();
    const lock = new DeviceLock(raw);
    await lock.protect(password);
    await LocalData.create(lock.storage, { token: "a-token" });
    const other = new DeviceLock(raw);
    await other.unlock(password);
    const { commit } = raw;
    raw.commit = async (records, options) => {
      if (options?.replace) {
        raw.commit = commit;
        expect(await other.changePassword(password, "another password")).toBe(true);
      }
      return raw.commit(records, options);
    };
    await LocalData.create(lock.storage, { token: "another-token" });
    const again = new DeviceLock(raw);
    expect(await again.unlock(password)).toBe(false);
    expect(await again.unlock("another password")).toBe(true);
    expect((await LocalData.open(again.storage))?.token).toBe("another-token");
  });

  it("leaves what an earlier version kept until a new sign-in takes its place", async () => {
    const raw = memoryStorage();
    raw.records.set("sign-in", { id: "1", aqmoney: { server: "https://self.example" } });
    raw.records.set("outbox:1", { account: [] });
    await new DeviceLock(raw).protect(password);
    // the page was closed there
    const again = new DeviceLock(raw);
    expect(await again.state()).toBe("none");
    expect((await again.earlier())?.outbox).toHaveLength(1);
    await again.protect(password);
    await LocalData.create(again.storage, { token: "a-token" });
    expect([...raw.records.keys()].sort()).toEqual(["lock", "owner", "sign-in"]);
  });

  it("rejects stale biometric unlock after another tab disables biometrics", async () => {
    const raw = memoryStorage();
    const { biometrics } = finger();
    const tabA = new DeviceLock(raw, biometrics);
    await tabA.protect(password, true);
    await LocalData.create(tabA.storage, { token: "a-token" });

    const tabB = new DeviceLock(raw, biometrics);
    expect(await tabB.state()).toBe("locked");
    // Another tab disables biometrics while tabB already saw the old lock record.
    await tabA.setBiometrics(false);
    expect(await tabB.unlockWithBiometrics()).toBe(false);
    expect(await tabB.state()).toBe("locked");
  });

  it("does not restore an unlocked state if locked while changePassword is in flight", async () => {
    const raw = memoryStorage();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prev = primitives();
    const lock = new DeviceLock(raw);
    await lock.protect(password);
    await LocalData.create(lock.storage, { token: "a-token" });

    setPrimitives({
      ...prev,
      stretch: async (given, salt) => {
        await gate;
        return prev.stretch(given, salt);
      },
    });
    try {
      const pending = lock.changePassword(password, "new password");
      lock.lock();
      release();
      await expect(pending).rejects.toBeInstanceOf(LockedError);
      expect(await lock.state()).toBe("locked");
    } finally {
      setPrimitives(prev);
    }
  });

  it("is locked once another tab made a new one", async () => {
    const raw = memoryStorage();
    const lock = new DeviceLock(raw);
    await lock.protect(password);
    await LocalData.create(lock.storage, { token: "a-token" });
    const other = new DeviceLock(raw);
    await other.unlock(password);
    await other.storage.destroy();
    expect(raw.records.size).toBe(0);
    expect(await lock.state()).toBe("none");
    await other.protect("another password");
    await LocalData.create(other.storage, { token: "another-token" });
    expect(await lock.state()).toBe("locked");
  });

  it("confirms the reader while open without ever unlocking a locked device", async () => {
    const raw = memoryStorage();
    const { biometrics, state } = finger();
    const lock = new DeviceLock(raw, biometrics);
    await lock.protect(password, true);
    await LocalData.create(lock.storage, { token: "a-token" });

    expect(await lock.confirm("wrong password")).toBe(false);
    expect(await lock.confirm(password)).toBe(true);
    expect(await lock.confirm(undefined)).toBe(true);
    state.there = false;
    expect(await lock.confirm(undefined)).toBe(false);

    // Rejects a stale biometric prompt once another tab turned biometrics off.
    state.there = true;
    const other = new DeviceLock(raw, biometrics);
    await other.unlock(password);
    await other.setBiometrics(false);
    expect(await lock.confirm(undefined)).toBe(false);

    // Nor a password that another tab changed while it was tried.
    const before = primitives();
    setPrimitives({
      ...before,
      stretch: async (given, salt) => {
        setPrimitives(before);
        await other.changePassword(password, "new password");
        return before.stretch(given, salt);
      },
    });
    expect(await lock.confirm(password)).toBe(false);

    // Throws when already locked, never unlocking.
    lock.lock();
    await expect(lock.confirm(password)).rejects.toBeInstanceOf(LockedError);
    expect(await lock.state()).toBe("locked");
  });

  it("reports an earlier OAuth server when open or before any lock exists, never while locked", async () => {
    // Direct upgrade from a pre-lock version with an email/password AqMoney sign-in.
    const raw = memoryStorage();
    raw.records.set("sign-in", {
      id: "legacy-1",
      aqmoney: { server: "https://api.aqmoney.app", accessToken: "old" },
    });
    const unsealed = new DeviceLock(raw);
    expect(await unsealed.state()).toBe("none");
    expect((await unsealed.earlier())?.server).toBe("https://api.aqmoney.app");

    // Locked device with a sealed legacy OAuth sign-in reveals nothing until unlocked.
    const sealedRaw = memoryStorage();
    const sealed = new DeviceLock(sealedRaw);
    await sealed.protect(password);
    await sealed.storage.commit(
      new Map<string, unknown>([
        ["owner", "legacy-2"],
        ["sign-in", { id: "legacy-2", aqmoney: { server: "https://self.example" } }],
      ]),
    );
    expect((await sealed.earlier())?.server).toBe("https://self.example");
    sealed.lock();
    expect(await sealed.state()).toBe("locked");
    expect(await sealed.earlier()).toBeUndefined();
  });
});

it("does not take a password that is quickly guessed", () => {
  expect(passwordProblem("short")).toBe("short");
  expect(passwordProblem("1234567890")).toBe("digits");
  expect(passwordProblem("пароль 1")).toBeUndefined();
});
