// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vite-plus/test";

import { monthSchema } from "./month.ts";

/** What the open data holds of the reader's own (shared/lock/private-storage.ts). */
const notes = new Map<string, string>();
afterEach(() => {
  localStorage.clear();
  notes.clear();
});

/** The app as it starts: everything is read from this device anew. */
async function start() {
  vi.resetModules();
  const { openPrivateStorage } = await import("#/shared/lock/private-storage.ts");
  openPrivateStorage(notes, (key, value) =>
    value === null ? notes.delete(key) : notes.set(key, value),
  );
  return import("./device-preferences.ts");
}

const nothing = { living: null, plans: [] };
const tried = (name: string) => ({
  living: { units: 30_000_000, instrument: 1 },
  plans: [
    {
      id: name,
      name,
      amount: { units: -100_000, instrument: 1 },
      month: monthSchema.parse("2027-03"),
      repeat: "once" as const,
      on: true,
    },
  ],
});

it("keeps what is tried on Projections for the open account alone", async () => {
  const app = await start();
  app.openLabData(1, "server");
  app.projection.set(tried("car"));

  app.openLabData(undefined, undefined);
  expect(app.projection.atom.get()).toEqual(nothing);
  app.projection.set(tried("boat"));
  app.forgetLabData(true);

  app.openLabData(2, "server");
  expect(app.projection.atom.get()).toEqual(nothing);
  app.openLabData(1, "server");
  expect(app.projection.atom.get()).toEqual(tried("car"));

  const later = await start();
  later.openLabData(1, "server");
  expect(later.projection.atom.get()).toEqual(tried("car"));
  later.forgetLabData();
  later.openLabData(1, "server");
  expect(later.projection.atom.get()).toEqual(nothing);
});

it("forgets it at a sign-out that comes before the account is read", async () => {
  const app = await start();
  app.openLabData(1, "server");
  app.projection.set(tried("car"));
  const later = await start();
  later.forgetLabData();
  later.openLabData(1, "server");
  expect(later.projection.atom.get()).toEqual(nothing);
});

it("gives what was tried before it had an owner to the account that opens, not to the demo", async () => {
  notes.set("qaramoney-projection", JSON.stringify(tried("car")));
  const app = await start();
  app.openLabData(undefined, undefined);
  expect(app.projection.atom.get()).toEqual(nothing);
  app.openLabData(1, "server");
  expect(app.projection.atom.get()).toEqual(tried("car"));
});

it("neither shows the demo the reader's choice of accounts nor keeps the demo's", async () => {
  const app = await start();
  app.savingsSet.set(["own"]);
  app.accountOrder.set(["own"]);
  app.transactionAccount.set("own");

  app.openChoices(true);
  expect(app.savingsSet.atom.get()).toBeNull();
  expect(app.accountOrder.atom.get()).toEqual([]);
  expect(app.transactionAccount.atom.get()).toBe("");
  app.savingsSet.set(["demo"]);
  expect(app.savingsSet.atom.get()).toEqual(["demo"]);

  expect((await start()).savingsSet.atom.get()).toEqual(["own"]);
  app.openChoices(false);
  expect(app.savingsSet.atom.get()).toEqual(["own"]);
  expect(app.accountOrder.atom.get()).toEqual(["own"]);
  expect(app.transactionAccount.atom.get()).toBe("own");
  app.savingsSet.set(["other"]);
  expect((await start()).savingsSet.atom.get()).toEqual(["other"]);
});
