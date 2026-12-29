import { describe, expect, it } from "vite-plus/test";

import { syncItems } from "./sync.ts";
import type { Base, SyncItem } from "./sync.ts";

function server(initial: Record<string, string> = {}) {
  const values = { ...initial };
  return {
    values,
    preferences: async () => ({ ...values }),
    savePreferences: async (next: Record<string, string>) => void Object.assign(values, next),
  };
}

function device(initial?: string) {
  const state = { value: initial, adopted: 0 };
  const item: SyncItem = {
    key: "theme",
    fallback: '"system"',
    read: () => state.value && JSON.stringify(state.value),
    adopt: (value) => {
      state.adopted++;
      if (typeof value === "string") {
        state.value = value === "system" ? undefined : value;
      }
    },
    watch: () => () => {},
  };
  return {
    state,
    sync: (api: ReturnType<typeof server>, base: Base) => syncItems(api, [item], base),
  };
}

describe("syncItems", () => {
  it("gives a new device the server's value, then carries changes both ways", async () => {
    const api = server({ theme: '"dark"' });
    const { state, sync } = device("light");

    let base = await sync(api, {});
    expect(state.value).toBe("dark");

    state.value = "light";
    base = await sync(api, base);
    expect(api.values.theme).toBe('"light"');

    api.values.theme = '"dark"';
    await sync(api, base);
    expect(state.value).toBe("dark");
  });

  it("sends a return to the default, and does not adopt the same value twice", async () => {
    const api = server({ theme: '"dark"' });
    const { state, sync } = device();
    let base = await sync(api, {});

    state.value = undefined;
    base = await sync(api, base);
    expect(api.values.theme).toBe('"system"');

    await sync(api, base);
    expect(state.adopted).toBe(1);
  });

  it("sends nothing for a setting never chosen", async () => {
    const api = server();
    await device().sync(api, {});
    expect(api.values).toEqual({});
  });
});
