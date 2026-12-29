// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vite-plus/test";

afterEach(() => {
  localStorage.clear();
  vi.resetModules();
});

async function openDevice() {
  vi.resetModules();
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

  localStorage.clear();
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
