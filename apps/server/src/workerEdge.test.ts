import { assert, describe, it } from "vite-plus/test";

import { handleEdge } from "./workerEdge.ts";

const app = "https://aqmoney.app";
const ask = (path: string, init?: RequestInit) =>
  handleEdge(new Request(`https://api.aqmoney.app${path}`, init), { webOrigins: [app] });
const signed = { authorization: "Bearer id.secret" };

describe("the Worker's edge", () => {
  it("answers a browser's preflight for the app alone", () => {
    for (const path of ["/v1/vault", "/v1/records/settings", "/v1/passkeys/id", "/v1/dictionary"]) {
      const answer = ask(path, { method: "OPTIONS", headers: { origin: app } });
      assert.strictEqual(answer?.status, 204, path);
      assert.strictEqual(answer?.headers.get("access-control-allow-origin"), app);
      assert.include(answer?.headers.get("access-control-allow-methods"), "DELETE");
      assert.include(answer?.headers.get("access-control-allow-headers"), "if-none-match");
      assert.strictEqual(answer?.headers.get("access-control-max-age"), "86400");
    }
    const other = ask("/v1/vault", { method: "OPTIONS", headers: { origin: "https://a.test" } });
    assert.isFalse(other?.headers.has("access-control-allow-origin"));
  });

  it("answers the documentation, and tells the reader of an old app to update it", async () => {
    assert.strictEqual(ask("/")?.headers.get("location"), "/docs");
    assert.isUndefined(ask("/docs"));
    assert.include(await ask("/openapi.json")?.text(), '"openapi"');
    for (const path of ["/oauth2/authorize?client_id=x", "/oauth2/authorize/?client_id=x"]) {
      const page = ask(path);
      assert.strictEqual(page?.status, 410, path);
      assert.include(await page?.text(), app);
    }
  });

  it("refuses strangers, bots and what is no route", () => {
    for (const path of ["/wp-login.php", "/.env", "/v1/nope", "/v1/records/a/b", "/v8/diff/"]) {
      assert.strictEqual(ask(path)?.status, 404, path);
    }
    // The cron's own route is not for anyone outside.
    assert.strictEqual(ask("/__internal/rates", { method: "POST" })?.status, 404);
    for (const path of ["/v1/account", "/v1/vault", "/v1/records/settings", "/v1/passkey"]) {
      const answer = ask(path, { headers: { origin: app } });
      assert.strictEqual(answer?.status, 401, path);
      assert.strictEqual(answer?.headers.get("access-control-allow-origin"), app);
    }
    assert.strictEqual(ask("/v1/vault", { method: "PUT", headers: signed })?.status, 405);
  });

  it("wakes the Durable Object for the rest", () => {
    const passed: ReadonlyArray<readonly [method: string, path: string, headers?: typeof signed]> =
      [
        ["GET", "/health"],
        // Public data, and routes whose body says who asks.
        ["GET", "/v1/dictionary"],
        ["GET", "/v1/rates/840"],
        ["POST", "/v1/accounts"],
        ["POST", "/v1/move"],
        ["DELETE", "/v1/move"],
        ["GET", "/v1/vault?after=3", signed],
        ["PUT", "/v1/records/settings", signed],
        ["GET", "/v1/passkey", signed],
        ["DELETE", "/v1/passkeys/id", signed],
      ];
    for (const [method, path, headers = {}] of passed) {
      assert.isUndefined(ask(path, { method, headers }), `${method} ${path}`);
    }
  });
});
