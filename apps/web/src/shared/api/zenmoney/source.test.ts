import { describe, expect, it, vi } from "vite-plus/test";

import { aqmoneySource } from "./source";

describe("AqMoney source", () => {
  it("syncs and reads receipts on the chosen server with its access token", async () => {
    const fetch = vi.fn(async (url: RequestInfo | URL, _init?: RequestInit) =>
      url === "https://aq.example/parse_qr_code/"
        ? Response.json({ items: [{ name: "Milk", sum: 500 }] })
        : Response.json({ serverTimestamp: 7 }),
    );
    const signIn = {
      server: "https://aq.example",
      refreshToken: "r1",
      expiresAt: Date.now() + 3_600_000,
    };
    const store = { read: async () => undefined, write: async () => {} };
    const source = aqmoneySource("a1", signIn, store, { fetch, origin: "https://app.example" });

    expect(await source.pull(0)).toEqual({ serverTimestamp: 7 });
    expect((await source.receipt("t=1&s=2")).items).toHaveLength(1);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "https://aq.example/v8/diff/",
      "https://aq.example/parse_qr_code/",
    ]);
    for (const [, init] of fetch.mock.calls) {
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer a1");
    }
  });
});
