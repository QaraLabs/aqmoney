import { describe, expect, it, vi } from "vite-plus/test";

import { handleWorkerRequest } from "./server-routing.ts";

const securityHeaders = {
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
} as const;

describe("handleWorkerRequest", () => {
  it("returns 404 with no-store for missing /assets/* files without calling app or assets", async () => {
    const handleApp = vi.fn(() => Promise.resolve(new Response("app")));
    const assets = {
      fetch: vi.fn((_request: Request | string | URL) => Promise.resolve(new Response("shell"))),
    };

    const res = await handleWorkerRequest(
      new Request("https://aqmoney.app/assets/stale-chunk-123.js"),
      { assets, securityHeaders, handleApp },
    );

    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(handleApp).not.toHaveBeenCalled();
    expect(assets.fetch).not.toHaveBeenCalled();
  });

  it("returns 404 with no-store for missing files with extensions and non-GET/HEAD requests", async () => {
    const handleApp = vi.fn(() => Promise.resolve(new Response("app")));
    const assets = {
      fetch: vi.fn((_request: Request | string | URL) => Promise.resolve(new Response("shell"))),
    };

    const icon = await handleWorkerRequest(new Request("https://aqmoney.app/icons/missing.svg"), {
      assets,
      securityHeaders,
      handleApp,
    });
    expect(icon.status).toBe(404);
    expect(icon.headers.get("Cache-Control")).toBe("no-store");

    const post = await handleWorkerRequest(
      new Request("https://aqmoney.app/overview", { method: "POST" }),
      { assets, securityHeaders, handleApp },
    );
    expect(post.status).toBe(404);
    expect(post.headers.get("Cache-Control")).toBe("no-store");
    expect(handleApp).not.toHaveBeenCalled();
    expect(assets.fetch).not.toHaveBeenCalled();
  });

  it("serves /app-shell with no-cache for app page navigations when ASSETS is bound", async () => {
    const handleApp = vi.fn(() => Promise.resolve(new Response("ssr")));
    const assets = {
      fetch: vi.fn((_request: Request | string | URL) =>
        Promise.resolve(
          new Response("<!doctype html>shell", {
            status: 200,
            headers: { "Content-Type": "text/html" },
          }),
        ),
      ),
    };

    const res = await handleWorkerRequest(
      new Request("https://aqmoney.app/overview?month=2026-12"),
      { assets, securityHeaders, handleApp },
    );

    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<!doctype html>shell");
    expect(res.headers.get("Cache-Control")).toBe("no-cache");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(handleApp).not.toHaveBeenCalled();
    expect(assets.fetch).toHaveBeenCalledTimes(1);
    const fetched = new Request(assets.fetch.mock.calls[0]?.[0] ?? "");
    expect(new URL(fetched.url).pathname).toBe("/app-shell");
  });

  it("serves /api/oauth-client directly with long cache headers without invoking the app handler", async () => {
    const handleApp = vi.fn(() => Promise.resolve(new Response("app")));
    const assets = {
      fetch: vi.fn((_request: Request | string | URL) => Promise.resolve(new Response("shell"))),
    };

    const res = await handleWorkerRequest(new Request("https://aqmoney.app/api/oauth-client"), {
      assets,
      securityHeaders,
      handleApp,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=86400, s-maxage=86400");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(await res.json()).toEqual({
      client_id: "https://aqmoney.app/api/oauth-client",
      client_name: "AqMoney",
      redirect_uris: ["https://aqmoney.app/connect/callback", "app.aqmoney:/connect/callback"],
      token_endpoint_auth_method: "none",
    });
    expect(handleApp).not.toHaveBeenCalled();
    expect(assets.fetch).not.toHaveBeenCalled();
  });

  it("routes /, /api/*, and /_shell to the TanStack Start handler with security headers", async () => {
    const handleApp = vi.fn((req: Request) =>
      Promise.resolve(new Response(`handled:${new URL(req.url).pathname}`)),
    );
    const assets = {
      fetch: vi.fn((_request: Request | string | URL) => Promise.resolve(new Response("shell"))),
    };

    for (const path of ["/", "/api/receipt", "/_shell"]) {
      const res = await handleWorkerRequest(new Request(`https://aqmoney.app${path}`), {
        assets,
        securityHeaders,
        handleApp,
      });
      expect(res.status).toBe(200);
      expect(await res.text()).toBe(`handled:${path}`);
      expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    }
    expect(assets.fetch).not.toHaveBeenCalled();
  });

  it("falls back to the app handler when ASSETS is absent or /app-shell is not built yet", async () => {
    const handleApp = vi.fn(() => Promise.resolve(new Response("dev-shell")));
    const missingAssets = {
      fetch: vi.fn((_request: Request | string | URL) =>
        Promise.resolve(new Response(null, { status: 404 })),
      ),
    };

    const res = await handleWorkerRequest(new Request("https://aqmoney.app/transactions"), {
      assets: missingAssets,
      securityHeaders,
      handleApp,
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("dev-shell");
    expect(handleApp).toHaveBeenCalledTimes(1);
  });
});
