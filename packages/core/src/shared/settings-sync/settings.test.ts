// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vite-plus/test";

/** What the open data holds of the reader's own (shared/lock/private-storage.ts). */
const notes = new Map<string, string>();
const anotherDevice = () => {
  localStorage.clear();
  notes.clear();
};
afterEach(() => {
  anotherDevice();
  vi.resetModules();
});

async function start() {
  vi.resetModules();
  const { openPrivateStorage } = await import("#/shared/lock/private-storage.ts");
  openPrivateStorage(notes, (key, value) =>
    value === null ? notes.delete(key) : notes.set(key, value),
  );
}

async function openDevice() {
  await start();
  const { includeCreditPayments, syncGroupsOff } = await import("#/lib/device-preferences.ts");
  const { deviceSettingsSync } = await import("./settings.ts");
  return { includeCreditPayments, syncGroupsOff, sync: deviceSettingsSync() };
}

it("remembers both repayment choices and syncs them only with Layout", async () => {
  const values: Record<string, string> = {};
  const api = {
    preferences: async () => ({ ...values }),
    savePreferences: async (next: Record<string, string>) => void Object.assign(values, next),
  };
  const first = await openDevice();
  expect(first.includeCreditPayments.atom.get()).toBe(false);
  first.includeCreditPayments.set(true);
  await first.sync.run(api);
  expect((await openDevice()).includeCreditPayments.atom.get()).toBe(true);

  anotherDevice();
  const second = await openDevice();
  second.syncGroupsOff.set(["layout"]);
  await second.sync.run(api);
  expect(second.includeCreditPayments.atom.get()).toBe(false);
  second.syncGroupsOff.set([]);
  await second.sync.run(api);
  expect(second.includeCreditPayments.atom.get()).toBe(true);
  second.includeCreditPayments.set(false);
  await second.sync.run(api);
  expect(values["include-credit-payments"]).toBe("false");
  expect((await openDevice()).includeCreditPayments.stored()).toBe("false");
});

async function openEvents() {
  await start();
  const preferences = await import("#/lib/device-preferences.ts");
  const { deviceSettingsSync } = await import("./settings.ts");
  return { ...preferences, sync: deviceSettingsSync() };
}

it("syncs events for the open account, and never takes a sign-out or a demo for emptying them", async () => {
  const values: Record<string, string> = {};
  const api = {
    preferences: async () => ({ ...values }),
    savePreferences: async (next: Record<string, string>) => void Object.assign(values, next),
  };
  const event = {
    id: "7f3f7f0e-6a59-4a3c-9d0c-0c8f5a1f2b11",
    name: "Trip",
    participants: [],
    budget: null,
    transactions: ["a"],
  };
  const first = await openEvents();
  first.openLabData(1, "server");
  first.lifeEvents.set([event]);
  await first.sync.run(api);
  expect(JSON.parse(values.events ?? "")).toEqual([event]);

  first.openLabData(undefined, undefined);
  await first.sync.run(api);
  first.openLabData(1, "server");
  expect(first.lifeEvents.atom.get()).toEqual([event]);
  first.forgetLabData();
  await first.sync.run(api);
  expect(JSON.parse(values.events ?? "")).toEqual([event]);

  anotherDevice();
  const second = await openEvents();
  await second.sync.run(api);
  expect(second.lifeEvents.atom.get()).toEqual([]);
  second.openLabData(1, "server");
  await second.sync.run(api);
  expect(second.lifeEvents.atom.get()).toEqual([event]);

  // too long for the server: it stays here, and the other settings still sync
  second.lifeEvents.set([{ ...event, name: "x".repeat(20_000) }]);
  second.includeCreditPayments.set(true);
  await second.sync.run(api);
  expect(values["include-credit-payments"]).toBe("true");
  expect(JSON.parse(values.events ?? "")).toEqual([event]);

  second.lifeEvents.set([]);
  await second.sync.run(api);
  expect(values.events).toBe("[]");
});

it("drops a delayed settings response once its session is no longer current", async () => {
  const { lifeEvents, openLabData, sync } = await openEvents();
  openLabData(1, "server-a");
  let release!: (remote: Record<string, string>) => void;
  const saved: Array<Record<string, string>> = [];
  const api = {
    preferences: () =>
      new Promise<Record<string, string>>((resolve) => {
        release = resolve;
      }),
    savePreferences: async (next: Record<string, string>) => {
      saved.push(next);
    },
  };
  let active = true;
  const pending = sync.run(api, () => active);
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  // Switch to another account before account A's preferences response returns.
  active = false;
  openLabData(2, "server-b");
  release({
    events: JSON.stringify([
      {
        id: "7f3f7f0e-6a59-4a3c-9d0c-0c8f5a1f2b11",
        name: "Account A Secret",
        participants: [],
        budget: null,
        transactions: ["a"],
      },
    ]),
  });
  expect(await pending).toBe(false);
  expect(lifeEvents.atom.get()).toEqual([]);
  expect(saved).toEqual([]);
  expect(notes.has("qaramoney-sync-base")).toBe(false);
});
