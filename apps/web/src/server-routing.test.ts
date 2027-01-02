import { describe, expect, it, vi } from "vite-plus/test";

import { SECURITY_HEADERS, inlineScriptHashes, parseScriptSrc } from "#/lib/csp.ts";
import { handleWorkerRequest } from "./server-routing.ts";
import type { ShellCspCache } from "./server-routing.ts";

describe("handleWorkerRequest", () => {
  it("returns 404 with no-store and strict CSP for missing /assets/* files without calling app or assets", async () => {
    const handleApp = vi.fn(() => Promise.resolve(new Response("app")));
    const assets = {
      fetch: vi.fn((_request: Request | string | URL) => Promise.resolve(new Response("shell"))),
    };

    const res = await handleWorkerRequest(
      new Request("https://aqmoney.app/assets/stale-chunk-123.js"),
      { assets, securityHeaders: SECURITY_HEADERS, handleApp },
    );

    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(parseScriptSrc(res.headers.get("Content-Security-Policy") ?? "")).toEqual(["'self'"]);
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
      securityHeaders: SECURITY_HEADERS,
      handleApp,
    });
    expect(icon.status).toBe(404);
    expect(icon.headers.get("Cache-Control")).toBe("no-store");

    const post = await handleWorkerRequest(
      new Request("https://aqmoney.app/overview", { method: "POST" }),
      { assets, securityHeaders: SECURITY_HEADERS, handleApp },
    );
    expect(post.status).toBe(404);
    expect(post.headers.get("Cache-Control")).toBe("no-store");
    expect(handleApp).not.toHaveBeenCalled();
    expect(assets.fetch).not.toHaveBeenCalled();
  });

  it("serves /app-shell with no-cache and hashed inline-script CSP for app page navigations", async () => {
    const shellHtml =
      "<!doctype html><html><head><script>theme()</script></head><body><script>boot()</script></body></html>";
    const expectedHashes = await inlineScriptHashes(shellHtml);
    const handleApp = vi.fn(() => Promise.resolve(new Response("ssr")));
    const assets = {
      fetch: vi.fn((_request: Request | string | URL) =>
        Promise.resolve(
          new Response(shellHtml, {
            status: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          }),
        ),
      ),
    };
    const shellCspCache: ShellCspCache = {};

    const res = await handleWorkerRequest(new Request("https://aqmoney.app/connect?from=landing"), {
      assets,
      securityHeaders: SECURITY_HEADERS,
      shellCspCache,
      handleApp,
    });

    expect(res.status).toBe(200);
    expect(await res.text()).toBe(shellHtml);
    expect(res.headers.get("Cache-Control")).toBe("no-cache");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    const scriptSrc = parseScriptSrc(res.headers.get("Content-Security-Policy") ?? "");
    expect(scriptSrc).toEqual(["'self'", ...expectedHashes]);
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(handleApp).not.toHaveBeenCalled();
    expect(assets.fetch).toHaveBeenCalledTimes(1);
    const fetched = new Request(assets.fetch.mock.calls[0]?.[0] ?? "");
    expect(new URL(fetched.url).pathname).toBe("/app-shell");

    // Subsequent HEAD requests reuse the cached shell CSP without needing a GET body.
    const headRes = await handleWorkerRequest(
      new Request("https://aqmoney.app/settings", { method: "HEAD" }),
      { assets, securityHeaders: SECURITY_HEADERS, shellCspCache, handleApp },
    );
    expect(headRes.status).toBe(200);
    expect(parseScriptSrc(headRes.headers.get("Content-Security-Policy") ?? "")).toEqual([
      "'self'",
      ...expectedHashes,
    ]);
    const secondFetched = new Request(assets.fetch.mock.calls[1]?.[0] ?? "");
    expect(secondFetched.method).toBe("HEAD");
  });

  it("computes shell CSP hashes even when the first request is HEAD", async () => {
    const shellHtml = "<!doctype html><script>boot()</script>";
    const expectedHashes = await inlineScriptHashes(shellHtml);
    const handleApp = vi.fn(() => Promise.resolve(new Response("ssr")));
    const assets = {
      fetch: vi.fn((_request: Request | string | URL) =>
        Promise.resolve(
          new Response(shellHtml, {
            status: 200,
            headers: { "Content-Type": "text/html" },
          }),
        ),
      ),
    };
    const shellCspCache: ShellCspCache = {};

    const res = await handleWorkerRequest(
      new Request("https://aqmoney.app/connect", { method: "HEAD" }),
      { assets, securityHeaders: SECURITY_HEADERS, shellCspCache, handleApp },
    );

    expect(res.status).toBe(200);
    expect(await res.text()).toBe("");
    expect(parseScriptSrc(res.headers.get("Content-Security-Policy") ?? "")).toEqual([
      "'self'",
      ...expectedHashes,
    ]);
  });

  it("serves /api/oauth-client directly with long cache headers and strict CSP without invoking the app handler", async () => {
    const handleApp = vi.fn(() => Promise.resolve(new Response("app")));
    const assets = {
      fetch: vi.fn((_request: Request | string | URL) => Promise.resolve(new Response("shell"))),
    };

    const res = await handleWorkerRequest(new Request("https://aqmoney.app/api/oauth-client"), {
      assets,
      securityHeaders: SECURITY_HEADERS,
      handleApp,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=86400, s-maxage=86400");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(parseScriptSrc(res.headers.get("Content-Security-Policy") ?? "")).toEqual(["'self'"]);
    expect(await res.json()).toEqual({
      client_id: "https://aqmoney.app/api/oauth-client",
      client_name: "AqMoney",
      redirect_uris: ["https://aqmoney.app/connect/callback", "app.aqmoney:/connect/callback"],
      token_endpoint_auth_method: "none",
    });
    expect(handleApp).not.toHaveBeenCalled();
    expect(assets.fetch).not.toHaveBeenCalled();
  });

  it("hashes inline scripts for HTML responses from /, /api/*, and /_shell without unsafe-inline", async () => {
    const landingHtml =
      '<!doctype html><html><head><script>redirect()</script></head><body><script src="/assets/app.js"></script></body></html>';
    const expectedHashes = await inlineScriptHashes(landingHtml);
    const handleApp = vi.fn((req: Request) => {
      const path = new URL(req.url).pathname;
      if (path === "/api/receipt") {
        return Promise.resolve(
          new Response(JSON.stringify({ ok: true }), {
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(
        new Response(landingHtml, {
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }),
      );
    });
    const assets = {
      fetch: vi.fn((_request: Request | string | URL) => Promise.resolve(new Response("shell"))),
    };

    const landing = await handleWorkerRequest(new Request("https://aqmoney.app/"), {
      assets,
      securityHeaders: SECURITY_HEADERS,
      handleApp,
    });
    expect(landing.status).toBe(200);
    expect(await landing.text()).toBe(landingHtml);
    expect(landing.headers.get("Referrer-Policy")).toBe("no-referrer");
    const landingScriptSrc = parseScriptSrc(landing.headers.get("Content-Security-Policy") ?? "");
    expect(landingScriptSrc).toEqual(["'self'", ...expectedHashes]);
    expect(landingScriptSrc).not.toContain("'unsafe-inline'");

    const receipt = await handleWorkerRequest(new Request("https://aqmoney.app/api/receipt"), {
      assets,
      securityHeaders: SECURITY_HEADERS,
      handleApp,
    });
    expect(receipt.status).toBe(200);
    expect(parseScriptSrc(receipt.headers.get("Content-Security-Policy") ?? "")).toEqual([
      "'self'",
    ]);

    const shell = await handleWorkerRequest(new Request("https://aqmoney.app/_shell"), {
      assets,
      securityHeaders: SECURITY_HEADERS,
      handleApp,
    });
    expect(shell.status).toBe(200);
    expect(parseScriptSrc(shell.headers.get("Content-Security-Policy") ?? "")).toEqual([
      "'self'",
      ...expectedHashes,
    ]);
    expect(assets.fetch).not.toHaveBeenCalled();
  });

  it("falls back to the app handler when ASSETS is absent or /app-shell is not built yet, and allows unsafe-inline only in dev", async () => {
    const handleApp = vi.fn(() =>
      Promise.resolve(
        new Response("<!doctype html><script>viteDev()</script>", {
          headers: { "Content-Type": "text/html" },
        }),
      ),
    );
    const missingAssets = {
      fetch: vi.fn((_request: Request | string | URL) =>
        Promise.resolve(new Response(null, { status: 404 })),
      ),
    };

    const devRes = await handleWorkerRequest(new Request("https://aqmoney.app/transactions"), {
      assets: missingAssets,
      securityHeaders: SECURITY_HEADERS,
      allowUnsafeInlineScripts: true,
      handleApp,
    });
    expect(devRes.status).toBe(200);
    expect(await devRes.text()).toBe("<!doctype html><script>viteDev()</script>");
    expect(parseScriptSrc(devRes.headers.get("Content-Security-Policy") ?? "")).toEqual([
      "'self'",
      "'unsafe-inline'",
    ]);
    expect(handleApp).toHaveBeenCalledTimes(1);
  });
});
