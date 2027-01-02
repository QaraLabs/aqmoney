import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpMethod from "effect/http/HttpMethod";
import * as OpenApi from "effect/http-api/OpenApi";

import { layerApp } from "../server.ts";
import { layerConfig } from "../testing.ts";
import { Api } from "./Api.ts";

const layerServer = layerApp.pipe(
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provide(layerConfig),
  Layer.provide(NodeServices.layer),
);

it.layer(layerServer)("docs", (it) => {
  it.effect("serves the reference and the OpenAPI document, and sends / to the reference", () =>
    Effect.gen(function* () {
      const docs = yield* HttpClient.get("/docs");
      assert.strictEqual(docs.status, 200);
      const page = yield* docs.text;
      assert.include(page, "AqMoney API");
      // or a reader's browser would ask Scalar's servers for them
      assert.match(page, /"withDefaultFonts":\s*false/);
      assert.match(page, /"agent":\s*\{\s*"disabled":\s*true/);

      const document = yield* HttpClient.get("/openapi.json");
      assert.strictEqual(document.status, 200);
      assert.strictEqual(yield* document.text, JSON.stringify(OpenApi.fromApi(Api)));

      // The client follows the redirect.
      const root = yield* HttpClient.get("/");
      assert.strictEqual(root.status, 200);
      assert.include(yield* root.text, "AqMoney API");
    }),
  );

  // The contract only documents the routes; this keeps it from naming one that is not there.
  it.effect("documents only operations the server routes", () =>
    Effect.gen(function* () {
      const { paths } = OpenApi.fromApi(Api);
      for (const [path, operations] of Object.entries(paths)) {
        for (const method of Object.keys(operations)) {
          const verb = method.toUpperCase();
          assert.isTrue(HttpMethod.isHttpMethod(verb));
          if (!HttpMethod.isHttpMethod(verb)) {
            continue;
          }
          const url = path.replaceAll(/\{[^}]+\}/g, "x");
          const response = yield* HttpClient.execute(HttpClientRequest.make(verb)(url));
          // A route says why it refuses.
          const nothing = response.status === 404 && (yield* response.text) === "";
          assert.isFalse(nothing, `${verb} ${path} has no route`);
        }
      }
    }),
  );
});
