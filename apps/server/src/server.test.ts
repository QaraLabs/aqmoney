import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import * as Auth from "./auth/Auth.ts";
import { layerAdmin, layerApp } from "./server.ts";
import { layerConfig } from "./testing.ts";

/** The whole server, served in-process, with an HttpClient that reaches it. */
const layerServer = layerApp.pipe(
  // The same database, for the accounts the tests make.
  Layer.provideMerge(layerAdmin),
  Layer.provideMerge(NodeHttpServer.layerTest),
  // A file, not `:memory:`: better-auth opens its own connection to the same database.
  Layer.provide(layerConfig("http://localhost")),
  Layer.provide(NodeServices.layer),
);

/** A new user's session token. */
const signUp = Effect.fnUntraced(function* (email: string, currency: string, countryCode?: string) {
  const auth = yield* Auth.Auth;
  yield* auth.createUser({
    email,
    name: "Test",
    password: Redacted.make("a long test password"),
    currency,
    countryCode,
  });
  return Redacted.value((yield* auth.createToken(email)).token);
});

/** What these tests read of a first sync. */
const FirstSync = Schema.Struct({
  instrument: Schema.Array(Schema.Struct({ id: Schema.Number, shortTitle: Schema.String })),
  country: Schema.Array(Schema.Unknown),
  user: Schema.Array(
    Schema.Struct({ id: Schema.Number, email: Schema.String, currency: Schema.Number }),
  ),
  account: Schema.Array(
    Schema.Struct({ type: Schema.String, instrument: Schema.Number, balance: Schema.Number }),
  ),
  tag: Schema.Array(Schema.Unknown),
});

const diff = (token: string | undefined) =>
  HttpClientRequest.post("/v8/diff/").pipe(
    token === undefined ? (request) => request : HttpClientRequest.bearerToken(token),
    HttpClientRequest.bodyJsonUnsafe({ currentClientTimestamp: 0, serverTimestamp: 0 }),
    HttpClient.execute,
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

  it.effect("syncs a new user with their session token as the bearer token", () =>
    Effect.gen(function* () {
      const token = yield* signUp("dana@example.com", "RUB", "KZ");

      const first = yield* diff(token);
      assert.strictEqual(first.status, 200);
      const sync = yield* HttpClientResponse.schemaBodyJson(FirstSync)(first);
      // The seeded dictionary: the ruble (no rates are stored) and the ISO countries.
      assert.deepStrictEqual(sync.instrument, [{ id: 643, shortTitle: "RUB" }]);
      assert.lengthOf(sync.country, 248);
      // The first ZenMoney user, with the debt account and the starter categories.
      assert.deepStrictEqual(sync.user, [
        { id: 1_000_001, email: "dana@example.com", currency: 643 },
      ]);
      assert.deepStrictEqual(sync.account, [{ type: "debt", instrument: 643, balance: 0 }]);
      assert.lengthOf(sync.tag, 21);

      // The same user again, not a second one.
      const again = yield* HttpClientResponse.schemaBodyJson(FirstSync)(yield* diff(token));
      assert.deepStrictEqual(again.user, sync.user);
      assert.lengthOf(again.tag, 21);
    }),
  );

  it.effect("refuses a diff without a session token as ZenMoney does", () =>
    Effect.gen(function* () {
      const missing = yield* diff(undefined);
      assert.strictEqual(missing.status, 401);
      assert.strictEqual(missing.headers["www-authenticate"], 'Bearer realm="http://localhost"');
      const wrong = yield* diff("not-a-session-token");
      assert.strictEqual(wrong.status, 401);
      assert.strictEqual(
        wrong.headers["www-authenticate"],
        'Bearer realm="http://localhost", error="invalid_token"',
      );
    }),
  );

  it.effect("refuses a sign-up in a currency it cannot use", () =>
    Effect.gen(function* () {
      const unknown = yield* Effect.flip(signUp("timur@example.com", "ZZZ"));
      assert.strictEqual(unknown._tag, "SignUpRefused");
      // These tests fetch no rates, so the ruble is the one currency there is.
      const unavailable = yield* Effect.flip(signUp("sara@example.com", "USD"));
      assert.deepInclude(unavailable, { _tag: "SignUpRefused", code: "CURRENCY_UNAVAILABLE" });
    }),
  );
});
