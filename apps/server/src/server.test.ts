import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Cookies from "effect/http/Cookies";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import { layerApp } from "./server.ts";
import { layerConfig } from "./testing.ts";

const webOrigin = "http://localhost:3000";

/** The whole server, served in-process, with an HttpClient that reaches it. */
const layerServer = layerApp.pipe(
  Layer.provideMerge(NodeHttpServer.layerTest),
  // A file, not `:memory:`: better-auth opens its own connection to the same database.
  Layer.provide(layerConfig("http://localhost")),
  Layer.provide(NodeServices.layer),
);

const Session = Schema.Struct({ user: Schema.Struct({ email: Schema.String }) });
const SignedUp = Schema.Struct({ token: Schema.String });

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

it.layer(layerServer)("server", (it) => {
  it.effect("answers the health check once the database is migrated", () =>
    Effect.gen(function* () {
      const response = yield* HttpClient.get("/health");
      assert.strictEqual(response.status, 200);
      assert.strictEqual(yield* response.text, "ok");
    }),
  );

  it.effect("signs a user up and recognises their session", () =>
    Effect.gen(function* () {
      const signUp = yield* HttpClientRequest.post("/api/auth/sign-up/email").pipe(
        HttpClientRequest.setHeader("origin", webOrigin),
        HttpClientRequest.bodyJsonUnsafe({
          name: "Aigerim",
          email: "aigerim@example.com",
          password: "a long test password",
          // The one currency a server without exchange rates has.
          currency: "RUB",
        }),
        HttpClient.execute,
      );
      assert.strictEqual(signUp.status, 200);

      const session = yield* HttpClient.get("/api/auth/get-session", {
        headers: { cookie: Cookies.toCookieHeader(signUp.cookies) },
      }).pipe(Effect.flatMap(HttpClientResponse.schemaBodyJson(Session)));
      assert.strictEqual(session.user.email, "aigerim@example.com");
    }),
  );

  it.effect("syncs a new user with their session token as the bearer token", () =>
    Effect.gen(function* () {
      const signUp = yield* HttpClientRequest.post("/api/auth/sign-up/email").pipe(
        HttpClientRequest.setHeader("origin", webOrigin),
        HttpClientRequest.bodyJsonUnsafe({
          name: "Dana",
          email: "dana@example.com",
          password: "a long test password",
          currency: "RUB",
          countryCode: "KZ",
        }),
        HttpClient.execute,
      );
      const { token } = yield* HttpClientResponse.schemaBodyJson(SignedUp)(signUp);

      const first = yield* diff(token);
      assert.strictEqual(first.status, 200);
      const sync = yield* HttpClientResponse.schemaBodyJson(FirstSync)(first);
      // The seeded dictionary: the ruble (no rates are stored) and the ISO countries.
      assert.deepStrictEqual(sync.instrument, [{ id: 643, shortTitle: "RUB" }]);
      assert.lengthOf(sync.country, 248);
      // The first ZenMoney user, with the debt account and the starter categories.
      assert.deepStrictEqual(sync.user, [
        { id: 1000001, email: "dana@example.com", currency: 643 },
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

  it.effect("refuses a sign-up in a currency that does not exist", () =>
    Effect.gen(function* () {
      const signUp = yield* HttpClientRequest.post("/api/auth/sign-up/email").pipe(
        HttpClientRequest.setHeader("origin", webOrigin),
        HttpClientRequest.bodyJsonUnsafe({
          name: "Timur",
          email: "timur@example.com",
          password: "a long test password",
          currency: "ZZZ",
        }),
        HttpClient.execute,
      );
      assert.strictEqual(signUp.status, 400);
    }),
  );

  it.effect("refuses a sign-up in a currency that has no exchange rate yet", () =>
    Effect.gen(function* () {
      // No currency is the default one, USD; these tests fetch no rates.
      const signUp = yield* HttpClientRequest.post("/api/auth/sign-up/email").pipe(
        HttpClientRequest.setHeader("origin", webOrigin),
        HttpClientRequest.bodyJsonUnsafe({
          name: "Sara",
          email: "sara@example.com",
          password: "a long test password",
        }),
        HttpClient.execute,
      );
      assert.strictEqual(signUp.status, 503);
      const refusal = yield* HttpClientResponse.schemaBodyJson(
        Schema.Struct({ code: Schema.String }),
      )(signUp);
      assert.strictEqual(refusal.code, "CURRENCY_UNAVAILABLE");
    }),
  );
});
