import { assert, describe, it } from "vite-plus/test";

import { handleEdge } from "./workerEdge.ts";

const config = {
  publicUrl: "https://api.aqmoney.app",
  webOrigins: ["https://aqmoney.app"],
};

describe("workerEdge", () => {
  it("answers CORS preflights at the edge with 24h max-age without waking the DO", async () => {
    const diff = handleEdge(
      new Request("https://api.aqmoney.app/v8/diff/", {
        method: "OPTIONS",
        headers: {
          origin: "https://aqmoney.app",
          "access-control-request-headers": "authorization, content-type",
        },
      }),
      config,
    );
    assert.isDefined(diff);
    assert.strictEqual(diff?.status, 204);
    assert.strictEqual(diff?.headers.get("access-control-allow-origin"), "*");
    assert.strictEqual(diff?.headers.get("access-control-max-age"), "86400");
    assert.strictEqual(
      diff?.headers.get("access-control-allow-headers"),
      "authorization, content-type",
    );

    const prefs = handleEdge(
      new Request("https://api.aqmoney.app/v1/preferences", {
        method: "OPTIONS",
        headers: { origin: "https://aqmoney.app" },
      }),
      config,
    );
    assert.isDefined(prefs);
    assert.strictEqual(prefs?.status, 204);
    assert.strictEqual(prefs?.headers.get("access-control-allow-origin"), "https://aqmoney.app");
    assert.strictEqual(prefs?.headers.get("access-control-max-age"), "86400");
    assert.include(prefs?.headers.get("access-control-allow-headers") ?? "", "if-none-match");
    assert.strictEqual(prefs?.headers.get("access-control-expose-headers"), "etag");
  });

  it("answers discovery docs, OpenAPI, root redirect, and unknown/bot 404s without waking the DO", async () => {
    const wellKnown = handleEdge(
      new Request("https://api.aqmoney.app/.well-known/oauth-authorization-server"),
      config,
    );
    assert.strictEqual(wellKnown?.status, 200);
    assert.strictEqual(wellKnown?.headers.get("cache-control"), "public, max-age=300");
    assert.include(await wellKnown?.text(), "https://api.aqmoney.app/oauth2/token/");

    const mcpDiscovery = handleEdge(
      new Request("https://api.aqmoney.app/.well-known/oauth-protected-resource/mcp"),
      config,
    );
    assert.strictEqual(mcpDiscovery?.status, 200);
    assert.include(await mcpDiscovery?.text(), "https://api.aqmoney.app/mcp");

    const root = handleEdge(new Request("https://api.aqmoney.app/"), config);
    assert.strictEqual(root?.status, 302);
    assert.strictEqual(root?.headers.get("location"), "/docs");

    const openapi = handleEdge(new Request("https://api.aqmoney.app/openapi.json"), config);
    assert.strictEqual(openapi?.status, 200);
    assert.include(await openapi?.text(), '"openapi"');

    for (const path of ["/wp-login.php", "/.env", "/robots.txt", "/favicon.ico", "/v1/nope"]) {
      const bot = handleEdge(new Request(`https://api.aqmoney.app${path}`), config);
      assert.strictEqual(bot?.status, 404, path);
      assert.include(await bot?.text(), "nginx", path);
    }

    const internalRates = handleEdge(
      new Request("https://api.aqmoney.app/__internal/rates", { method: "POST" }),
      config,
    );
    assert.strictEqual(internalRates?.status, 404);
  });

  it("rejects wrong methods and missing Authorization on /v1/* and /mcp without waking the DO", async () => {
    const getDiff = handleEdge(new Request("https://api.aqmoney.app/v8/diff/"), config);
    assert.strictEqual(getDiff?.status, 404);

    const noAuthPrefs = handleEdge(new Request("https://api.aqmoney.app/v1/preferences"), config);
    assert.strictEqual(noAuthPrefs?.status, 401);
    assert.strictEqual(
      noAuthPrefs?.headers.get("access-control-allow-origin"),
      "https://aqmoney.app",
    );

    const wrongMethodPrefs = handleEdge(
      new Request("https://api.aqmoney.app/v1/preferences", { method: "DELETE" }),
      config,
    );
    assert.strictEqual(wrongMethodPrefs?.status, 405);

    for (const path of ["account", "vault", "records/settings", "passkeys", "passkey"]) {
      const request = new Request(`https://api.aqmoney.app/v1/${path}`);
      assert.strictEqual(handleEdge(request, config)?.status, 401, path);
    }

    const noAuthMcp = handleEdge(
      new Request("https://api.aqmoney.app/mcp", { method: "POST" }),
      config,
    );
    assert.strictEqual(noAuthMcp?.status, 401);
    assert.include(
      noAuthMcp?.headers.get("www-authenticate") ?? "",
      'resource_metadata="https://api.aqmoney.app/.well-known/oauth-protected-resource/mcp"',
    );
  });

  it("forwards stateful requests to the Durable Object", () => {
    const forwarded = [
      new Request("https://api.aqmoney.app/v8/diff/", { method: "POST" }),
      new Request("https://api.aqmoney.app/health"),
      new Request("https://api.aqmoney.app/docs"),
      new Request("https://api.aqmoney.app/oauth2/authorize/?client_id=x"),
      new Request("https://api.aqmoney.app/oauth2/token/", { method: "POST" }),
      new Request("https://api.aqmoney.app/v1/preferences", {
        headers: { authorization: "Bearer tok" },
      }),
      new Request("https://api.aqmoney.app/mcp", {
        method: "POST",
        headers: { authorization: "Bearer tok" },
      }),
      new Request("https://api.aqmoney.app/parse_qr_code/", { method: "POST" }),
      // Public data, and routes whose body says who asks.
      new Request("https://api.aqmoney.app/v1/dictionary"),
      new Request("https://api.aqmoney.app/v1/rates/840"),
      new Request("https://api.aqmoney.app/v1/accounts", { method: "POST" }),
      new Request("https://api.aqmoney.app/v1/move", { method: "DELETE" }),
      new Request("https://api.aqmoney.app/v1/records/settings", {
        method: "PUT",
        headers: { authorization: "Bearer id.secret" },
      }),
      new Request("https://api.aqmoney.app/v1/passkeys/id", {
        method: "DELETE",
        headers: { authorization: "Bearer id.secret" },
      }),
    ];
    for (const request of forwarded) {
      assert.isUndefined(handleEdge(request, config), `${request.method} ${request.url}`);
    }
  });
});
