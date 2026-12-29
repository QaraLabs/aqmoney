import { describe, expect, it, vi } from "vite-plus/test";

import { aqmoneySource } from "./source.ts";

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
    const source = aqmoneySource("a1", signIn, store, {
      fetch,
      clientId: "https://app.example/api/oauth-client",
    });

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

  it("ends the latest stored sign-in on the server, whatever it answers", async () => {
    const fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => {
      throw new TypeError("Failed to fetch");
    });
    const signIn = { server: "https://aq.example", refreshToken: "r1", expiresAt: 0 };
    const store = {
      read: async () => ({ token: "a2", aqmoney: { ...signIn, refreshToken: "r2" } }),
      write: async () => {},
    };
    const source = aqmoneySource("a1", signIn, store, {
      fetch,
      clientId: "https://app.example/api/oauth-client",
    });
    await source.revoke?.();
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe("https://aq.example/oauth2/revoke/");
    expect(init?.body).toBe("client_id=https%3A%2F%2Fapp.example%2Fapi%2Foauth-client&token=r2");
  });
});
