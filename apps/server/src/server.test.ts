import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import { layerApp } from "./server.ts";
import { layerConfig } from "./testing.ts";

/** The whole server, served in-process, with an HttpClient that reaches it. */
const layerServer = layerApp.pipe(
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provide(layerConfig),
  Layer.provide(NodeServices.layer),
);

/** A request for the public data, as a browser sends it from the app's page. */
const dictionary = (method: "GET" | "OPTIONS" | "PUT", headers: Record<string, string>) =>
  HttpClient.execute(
    HttpClientRequest.make(method)("/v1/dictionary").pipe(
      HttpClientRequest.setHeaders({ origin: "https://app.test", ...headers }),
    ),
  );

it.layer(layerServer)("server", (it) => {
  it.effect("gives the public data to a browser that asks whether it changed", () =>
    Effect.gen(function* () {
      // `If-None-Match` makes the browser ask first.
      const preflight = yield* dictionary("OPTIONS", {
        "access-control-request-method": "GET",
        "access-control-request-headers": "if-none-match",
      });
      assert.strictEqual(preflight.status, 204);
      assert.strictEqual(preflight.headers["access-control-allow-origin"], "https://app.test");
      const etag = (yield* dictionary("GET", {})).headers["etag"] ?? assert.fail("no ETag");
      assert.strictEqual((yield* dictionary("GET", { "if-none-match": etag })).status, 304);
      assert.strictEqual((yield* dictionary("PUT", {})).status, 405);
    }),
  );

  it.effect("answers the health check once the database is migrated", () =>
    Effect.gen(function* () {
      const response = yield* HttpClient.get("/health");
      assert.strictEqual(response.status, 200);
      assert.strictEqual(yield* response.text, "ok");
    }),
  );

  it.effect("has nothing for an app that knows only the old accounts, and tells its reader", () =>
    Effect.gen(function* () {
      for (const path of ["/oauth2/authorize?client_id=x", "/oauth2/authorize/?client_id=x"]) {
        const page = yield* HttpClient.get(path);
        assert.strictEqual(page.status, 410, path);
        assert.include(yield* page.text, "https://aqmoney.app");
      }
      for (const path of ["/v8/diff/", "/mcp", "/oauth2/token/", "/v1/members"]) {
        const answer = yield* HttpClient.execute(HttpClientRequest.post(path));
        assert.strictEqual(answer.status, 404, path);
      }
    }),
  );
});
