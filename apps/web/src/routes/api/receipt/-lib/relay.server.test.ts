import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { relayReceipt } from "./relay.server";
import type { RateLimit } from "./relay.server";

const APP = "https://aqmoney.example.dev";
const allow: RateLimit = { limit: async () => ({ success: true }) };

const call = (init: { body?: string; headers?: Record<string, string> } = {}, limiter = allow) =>
  relayReceipt(
    new Request(`${APP}/api/receipt`, {
      method: "POST",
      body: init.body ?? '{"code":"x"}',
      headers: {
        Origin: APP,
        "Sec-Fetch-Site": "same-origin",
        Authorization: "Bearer token-123",
        ...init.headers,
      },
    }),
    { limiter, ip: "203.0.113.7" },
  );

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("receipt relay", () => {
  it("forwards the code and token to ZenMoney and returns its answer", async () => {
    const upstream = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ items: [{ name: "Milk", quantity: 1, price: 500, sum: 500 }] }),
    );
    vi.stubGlobal("fetch", upstream);
    const response = await call({ body: JSON.stringify({ code: " t=1&s=2 " }) });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      items: [{ name: "Milk", quantity: 1, price: 500, sum: 500 }],
    });
    const [url, init] = upstream.mock.calls[0] ?? [];
    expect(url).toBe("https://api.zenmoney.ru/parse_qr_code/");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer token-123");
    expect(init?.body).toBe('{"code":"t=1&s=2"}');
    expect(init?.redirect).toBe("manual");
  });

  it("refuses requests from other sites", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    const crossSite = { Origin: "https://evil.dev", "Sec-Fetch-Site": "cross-site" };
    expect((await call({ headers: crossSite })).status).toBe(403);
    // a forged Origin does not pass when the browser says the request is from another site
    expect((await call({ headers: { "Sec-Fetch-Site": "same-site" } })).status).toBe(403);
    expect((await call({ headers: { Origin: "https://evil.dev" } })).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("rejects a bad token or code before calling ZenMoney", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    expect((await call({ headers: { Authorization: "" } })).status).toBe(401);
    expect((await call({ headers: { Authorization: "Bearer a b" } })).status).toBe(401);
    expect((await call({ body: "{}" })).status).toBe(400);
    expect((await call({ body: '{"code":"  "}' })).status).toBe(400);
    expect((await call({ body: JSON.stringify({ code: "x".repeat(3000) }) })).status).toBe(400);
    expect((await call({ body: "not json" })).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("applies the rate limit per client IP", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    const limit = vi.fn(async (_options: { key: string }) => ({ success: false }));
    const response = await call({}, { limit });
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(limit).toHaveBeenCalledWith({ key: "203.0.113.7" });
    expect(upstream).not.toHaveBeenCalled();
  });

  it("passes ZenMoney's status through", async () => {
    vi.stubGlobal("fetch", async () => new Response('{"error":"x"}', { status: 404 }));
    expect((await call()).status).toBe(404);
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 500 }));
    expect((await call()).status).toBe(500);
  });

  it("answers 502 when ZenMoney does not answer in time", async () => {
    // the 50 s timer as already run out
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockImplementation(() => AbortSignal.abort(new DOMException("", "TimeoutError")));
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      init.signal?.throwIfAborted();
      return Response.json({ items: [] });
    });
    expect((await call()).status).toBe(502);
    expect(timeout).toHaveBeenCalledWith(50_000);
  });
});
