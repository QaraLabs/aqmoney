// The saved setup holds a ZenMoney token, so the tests are about who can read it.
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import * as Database from "../persistence/Database.ts";
import { savedSetups } from "../persistence/schema/users.ts";
import {
  authorize,
  authorizeQuery,
  layerServer,
  obtainCode,
  password,
  pkce,
  postForm,
  signUp,
  token,
} from "../oauth/testing.ts";

import * as Schema from "effect/Schema";

const webApp = {
  client_id: "https://app.test/api/oauth-client",
  client_name: "AqMoney",
  redirect_uris: ["https://app.test/connect/callback"],
  token_endpoint_auth_method: "none",
};
const thirdParty = {
  client_id: "https://client.example/client.json",
  client_name: "Other",
  redirect_uris: ["https://client.test/cb"],
  token_endpoint_auth_method: "none",
};

const layer = layerServer((input) => {
  const url = new Request(input).url;
  const found = [webApp, thirdParty].find((client) => client.client_id === url);
  return Promise.resolve(
    new Response(JSON.stringify(found), {
      headers: { "content-type": "application/json" },
    }),
  );
});

/** An access token of `email` for `client`; only a client that is not ours is asked for consent. */
const accessToken = Effect.fnUntraced(function* (client: typeof webApp, email: string) {
  const { verifier, challenge } = pkce();
  const redirect = client.redirect_uris[0] ?? "";
  const query = authorizeQuery(client.client_id, challenge, redirect);
  let code: string;
  if (client === webApp) {
    const started = yield* authorize(query);
    const signedIn = yield* postForm(started.location, { email, password });
    code = new URL(signedIn.location).searchParams.get("code") ?? "";
  } else {
    code = yield* obtainCode(query, email);
  }
  const issued = yield* token({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirect,
    code_verifier: verifier,
    client_id: client.client_id,
  });
  const answer: { access_token: string } = JSON.parse(issued.text);
  return answer.access_token;
});

const call = Effect.fnUntraced(function* (
  method: "GET" | "PUT" | "DELETE",
  bearer: string,
  body?: unknown,
  path = "/v1/setup",
) {
  const request = HttpClientRequest.make(method)(path).pipe(HttpClientRequest.bearerToken(bearer));
  const response = yield* HttpClient.execute(
    body === undefined ? request : HttpClientRequest.bodyJsonUnsafe(request, body),
  );
  return { status: response.status, text: yield* response.text };
});

const setup = { backend: "zenmoney", zenmoneyToken: "a-made-up-zenmoney-token" };
const decodeAnswer = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      setup: Schema.NullOr(Schema.Struct({ backend: Schema.String, zenmoneyToken: Schema.String })),
    }),
  ),
);
const saved = (answer: { text: string }) => decodeAnswer(answer.text).setup;

it.layer(layer)("saved setup", (it) => {
  it.effect("keeps each user's own, sealed, until they delete it", () =>
    Effect.gen(function* () {
      yield* signUp("a@example.com");
      yield* signUp("b@example.com");
      const mine = yield* accessToken(webApp, "a@example.com");
      const theirs = yield* accessToken(webApp, "b@example.com");

      assert.strictEqual(saved(yield* call("GET", mine)), null);
      assert.strictEqual((yield* call("PUT", mine, setup)).status, 204);
      assert.deepStrictEqual(saved(yield* call("GET", mine)), setup);
      assert.strictEqual(saved(yield* call("GET", theirs)), null);

      const db = yield* Database.Database;
      const rows = yield* db.select().from(savedSetups);
      assert.notInclude(rows[0]?.sealed.toString("latin1"), setup.zenmoneyToken);

      assert.strictEqual((yield* call("DELETE", mine)).status, 204);
      assert.strictEqual(saved(yield* call("GET", mine)), null);
    }),
  );

  it.effect("refuses a client that is not the web app, and what is not a setup", () =>
    Effect.gen(function* () {
      yield* signUp("c@example.com");
      const mine = yield* accessToken(webApp, "c@example.com");
      yield* call("PUT", mine, setup);
      const other = yield* accessToken(thirdParty, "c@example.com");

      for (const method of ["GET", "DELETE"] as const) {
        const refused = yield* call(method, other);
        assert.strictEqual(refused.status, 403);
        assert.notInclude(refused.text, setup.zenmoneyToken);
      }
      assert.strictEqual((yield* call("PUT", other, setup)).status, 403);
      assert.strictEqual((yield* call("GET", "not-a-token")).status, 401);
      assert.strictEqual((yield* call("PUT", mine, { backend: "zenmoney" })).status, 400);
      assert.deepStrictEqual(saved(yield* call("GET", mine)), setup);
    }),
  );

  it.effect("forgets a member's when the main user sets their password", () =>
    Effect.gen(function* () {
      yield* signUp("main@example.com");
      const main = yield* accessToken(webApp, "main@example.com");
      const asMain = (path: string, body: unknown) =>
        HttpClient.execute(
          HttpClientRequest.post(path).pipe(
            HttpClientRequest.bearerToken(main),
            HttpClientRequest.bodyJsonUnsafe(body),
          ),
        );
      const added = yield* asMain("/v1/members", { email: "m@example.com", name: "M", password });
      const { id }: { id: number } = JSON.parse(yield* added.text);
      const member = yield* accessToken(webApp, "m@example.com");
      yield* call("PUT", member, setup);

      const changed = yield* asMain(`/v1/members/${id}/password`, { password });
      assert.strictEqual(changed.status, 204);
      const again = yield* accessToken(webApp, "m@example.com");
      assert.strictEqual(saved(yield* call("GET", again)), null);
    }),
  );

  it.effect("merges synced settings by key, for the web app only", () =>
    Effect.gen(function* () {
      yield* signUp("p@example.com");
      const mine = yield* accessToken(webApp, "p@example.com");
      const other = yield* accessToken(thirdParty, "p@example.com");
      const path = "/v1/preferences";
      yield* call("PUT", mine, { theme: '"dark"', locale: '"ru"' }, path);
      yield* call("PUT", mine, { theme: '"light"' }, path);

      const read = yield* call("GET", mine, undefined, path);
      assert.deepStrictEqual(JSON.parse(read.text).preferences, {
        theme: '"light"',
        locale: '"ru"',
      });
      assert.strictEqual((yield* call("GET", other, undefined, path)).status, 403);
      assert.strictEqual((yield* call("PUT", mine, { theme: 1 }, path)).status, 400);

      // ETag / If-None-Match returns 304 until preferences change.
      const first = yield* HttpClient.execute(
        HttpClientRequest.get(path).pipe(HttpClientRequest.bearerToken(mine)),
      );
      const etag = first.headers["etag"];
      assert.isString(etag);
      const notModified = yield* HttpClient.execute(
        HttpClientRequest.get(path, { headers: { "if-none-match": etag ?? "" } }).pipe(
          HttpClientRequest.bearerToken(mine),
        ),
      );
      assert.strictEqual(notModified.status, 304);
      yield* call("PUT", mine, { theme: '"dark"' }, path);
      const updated = yield* HttpClient.execute(
        HttpClientRequest.get(path, { headers: { "if-none-match": etag ?? "" } }).pipe(
          HttpClientRequest.bearerToken(mine),
        ),
      );
      assert.strictEqual(updated.status, 200);
      assert.notStrictEqual(updated.headers["etag"], etag);
      assert.deepStrictEqual(JSON.parse(yield* updated.text).preferences, {
        theme: '"dark"',
        locale: '"ru"',
      });
    }),
  );
});
