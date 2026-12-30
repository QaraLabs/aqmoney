import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import * as Auth from "../auth/Auth.ts";
import {
  authorize,
  authorizeQuery,
  diffStatus,
  get,
  issuer,
  layerServer,
  obtainCode,
  password,
  pkce,
  postForm,
  redirectUri,
  send,
  signUp,
  token,
} from "./testing.ts";

const Granted = Schema.fromJsonString(
  Schema.Struct({ access_token: Schema.String, refresh_token: Schema.String }),
);
const granted = Schema.decodeUnknownEffect(Granted);

const refusal = (answer: { readonly status: number; readonly text: string }) => [
  answer.status,
  answer.text,
];
const refused = (status: number, code: string) => [status, `{"error":"${code}"}`];

/** What the client is sent back with. */
const sentBack = (location: string) => {
  const url = new URL(location);
  return {
    to: url.origin + url.pathname,
    error: url.searchParams.get("error"),
    state: url.searchParams.get("state"),
    iss: url.searchParams.get("iss"),
  };
};

const createClient = Effect.fnUntraced(function* (
  isPublic: boolean,
  ...redirectUris: ReadonlyArray<string>
) {
  const auth = yield* Auth.Auth;
  const client = yield* auth.createClient({
    name: "Test <App>",
    redirectUris: redirectUris.length === 0 ? [redirectUri] : redirectUris,
    public: isPublic,
  });
  return { id: client.id, secret: client.secret ?? "" };
});

it.layer(layerServer())("OAuth", (it) => {
  it.effect("takes a client through the authorization code flow and rotates its tokens", () =>
    Effect.gen(function* () {
      yield* signUp("alice@example.com");
      const { id, secret } = yield* createClient(false);
      const { verifier, challenge } = pkce();
      const query = authorizeQuery(id, challenge);
      query.set("resource", `${issuer}/mcp`);

      // Nobody is signed in: to the login page, which names the client and where it returns.
      const started = yield* authorize(query);
      assert.strictEqual(started.status, 302);
      assert.isTrue(started.location.startsWith("/oauth2/login?"));
      assert.strictEqual(started.headers["x-frame-options"], "DENY");
      assert.strictEqual(started.headers["cache-control"], "no-store");
      const loginPage = yield* get(started.location);
      assert.strictEqual(loginPage.status, 200);
      assert.include(loginPage.text, "Test &#60;App&#62;");
      assert.include(loginPage.text, "<strong>client.test</strong>");
      assert.strictEqual(
        loginPage.headers["content-security-policy"],
        "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      );
      // With "no-referrer" a browser posts the form with "Origin: null", which is refused.
      assert.strictEqual(loginPage.headers["referrer-policy"], "same-origin");

      // Signed in: to the consent page, with the session.
      const signedIn = yield* postForm(started.location, {
        email: "alice@example.com",
        password,
      });
      assert.strictEqual(signedIn.status, 303);
      assert.isTrue(signedIn.location.startsWith("/oauth2/consent?"));
      const consentPage = yield* get(signedIn.location, signedIn.cookie);
      assert.strictEqual(consentPage.status, 200);
      assert.include(consentPage.text, "Test &#60;App&#62;");

      // Allowed: back to the client with a code, the state and this server as the issuer.
      const allowed = yield* postForm(
        signedIn.location,
        { action: "allow" },
        { cookie: signedIn.cookie },
      );
      assert.strictEqual(allowed.status, 303);
      assert.deepStrictEqual(sentBack(allowed.location), {
        to: redirectUri,
        error: null,
        state: "st-1",
        iss: issuer,
      });
      const code = new URL(allowed.location).searchParams.get("code") ?? "";

      const exchange = {
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier,
      };
      assert.deepStrictEqual(
        refusal(yield* token({ ...exchange, code_verifier: `x${verifier}` }, [id, secret])),
        refused(400, "invalid_grant"),
      );
      assert.deepStrictEqual(
        refusal(yield* token({ ...exchange, redirect_uri: `${redirectUri}x` }, [id, secret])),
        refused(400, "invalid_grant"),
      );
      const wrongSecret = yield* token(exchange, [id, "wrong"]);
      assert.deepStrictEqual(refusal(wrongSecret), refused(401, "invalid_client"));
      assert.strictEqual(wrongSecret.headers["www-authenticate"], `Basic realm="${issuer}"`);

      // The client's secret in a Basic header. The answer has the wiki's four keys, in its order.
      const issued = yield* token(exchange, [id, secret]);
      assert.strictEqual(issued.status, 200);
      assert.match(
        issued.text,
        /^\{"access_token":"[^"]+","token_type":"bearer","expires_in":86400,"refresh_token":"[^"]+"\}$/,
      );
      assert.strictEqual(issued.headers["cache-control"], "no-store");
      assert.strictEqual(issued.headers["pragma"], "no-cache");
      assert.strictEqual(issued.headers["access-control-allow-origin"], "*");
      const first = yield* granted(issued.text);
      assert.strictEqual(yield* diffStatus(first.access_token), 200);

      // Refresh rotation, with the secret in the form this time, and a scope as a client of
      // ZenMoney names it.
      const refresh = {
        grant_type: "refresh_token",
        refresh_token: first.refresh_token,
        client_id: id,
        client_secret: secret,
        scope: "all",
      };
      const rotated = yield* token(refresh);
      assert.strictEqual(rotated.status, 200);
      const second = yield* granted(rotated.text);
      assert.notStrictEqual(second.refresh_token, first.refresh_token);
      assert.strictEqual(yield* diffStatus(second.access_token), 200);
      // The new refresh token rotates in turn.
      const again = yield* token({ ...refresh, refresh_token: second.refresh_token });
      assert.strictEqual(again.status, 200);
      const third = yield* granted(again.text);
      assert.strictEqual(yield* diffStatus(third.access_token), 200);

      // A rotated refresh token is refused, and its reuse ends everything the client holds for
      // the user.
      assert.deepStrictEqual(refusal(yield* token(refresh)), refused(400, "invalid_grant"));
      assert.strictEqual(yield* diffStatus(third.access_token), 401);
      assert.deepStrictEqual(
        refusal(yield* token({ ...refresh, refresh_token: third.refresh_token })),
        refused(400, "invalid_grant"),
      );
      // So is a second use of the code.
      assert.deepStrictEqual(
        refusal(yield* token(exchange, [id, secret])),
        refused(400, "invalid_grant"),
      );
    }),
  );

  it.effect("skips the pages for a browser that is signed in and has agreed before", () =>
    Effect.gen(function* () {
      yield* signUp("erlan@example.com");
      const { id } = yield* createClient(true);
      const { verifier, challenge } = pkce();
      const query = authorizeQuery(id, challenge);
      const started = yield* authorize(query);
      const signedIn = yield* postForm(started.location, {
        email: "erlan@example.com",
        password,
      });
      yield* postForm(signedIn.location, { action: "allow" }, { cookie: signedIn.cookie });

      const next = yield* authorize(query, signedIn.cookie);
      assert.strictEqual(next.status, 302);
      const code = new URL(next.location).searchParams.get("code") ?? "";
      const issued = yield* token({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier,
        client_id: id,
      });
      assert.strictEqual(issued.status, 200);
    }),
  );

  it.effect("authenticates a client by Basic header, by form fields or not at all", () =>
    Effect.gen(function* () {
      yield* signUp("bob@example.com");
      const open = yield* createClient(true);
      assert.strictEqual(open.secret, "");
      const { verifier, challenge } = pkce();
      const code = yield* obtainCode(authorizeQuery(open.id, challenge), "bob@example.com");
      const issued = yield* token({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier,
        client_id: open.id,
      });
      assert.strictEqual(issued.status, 200);
      // A public client refreshes without a secret.
      const { refresh_token } = yield* granted(issued.text);
      const rotated = yield* token({
        grant_type: "refresh_token",
        refresh_token,
        client_id: open.id,
      });
      assert.strictEqual(rotated.status, 200);

      // The access token opens /mcp, the resource the discovery document names.
      const { access_token } = yield* granted(rotated.text);
      const handshake = yield* send(
        HttpClientRequest.post("/mcp").pipe(
          HttpClientRequest.bearerToken(access_token),
          HttpClientRequest.setHeader("accept", "application/json, text/event-stream"),
          HttpClientRequest.bodyJsonUnsafe({
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: {
              protocolVersion: "2025-06-18",
              capabilities: {},
              clientInfo: { name: "t", version: "1" },
            },
          }),
        ),
      );
      assert.strictEqual(handshake.status, 200);
      assert.include(handshake.text, '"serverInfo"');

      const closed = yield* createClient(false);
      const basic = [closed.id, closed.secret] as const;
      const cases: ReadonlyArray<
        readonly [
          why: string,
          fields: Record<string, string>,
          basic: readonly [string, string] | undefined,
          status: number,
          code: string,
        ]
      > = [
        [
          "a confidential client without its secret",
          { grant_type: "refresh_token", refresh_token: "x", client_id: closed.id },
          undefined,
          400,
          "invalid_client",
        ],
        [
          "a public client with a secret",
          {
            grant_type: "refresh_token",
            refresh_token: "x",
            client_id: open.id,
            client_secret: "x",
          },
          undefined,
          400,
          "invalid_client",
        ],
        [
          "a wrong secret in the form",
          {
            grant_type: "refresh_token",
            refresh_token: "x",
            client_id: closed.id,
            client_secret: "wrong",
          },
          undefined,
          400,
          "invalid_client",
        ],
        [
          "a grant that is not offered",
          { grant_type: "password", client_id: open.id },
          undefined,
          400,
          "unsupported_grant_type",
        ],
        [
          "an unknown refresh token",
          { grant_type: "refresh_token", refresh_token: "nope", client_id: open.id },
          undefined,
          400,
          "invalid_grant",
        ],
        [
          "two ways of authenticating",
          { grant_type: "refresh_token", refresh_token: "x", client_secret: "x" },
          basic,
          400,
          "invalid_request",
        ],
        [
          "two clients",
          { grant_type: "refresh_token", refresh_token: "x", client_id: open.id },
          basic,
          400,
          "invalid_request",
        ],
        ["no refresh token", { grant_type: "refresh_token" }, basic, 400, "invalid_request"],
        [
          "an unknown refresh token, Basic",
          { grant_type: "refresh_token", refresh_token: "a" },
          basic,
          400,
          "invalid_grant",
        ],
        [
          "a wrong secret in the header",
          { grant_type: "refresh_token", refresh_token: "a" },
          [closed.id, "bad"],
          401,
          "invalid_client",
        ],
      ];
      for (const [why, fields, credentials, status, code] of cases) {
        assert.deepStrictEqual(
          refusal(yield* token(fields, credentials)),
          refused(status, code),
          why,
        );
      }

      const request = HttpClientRequest.post("/oauth2/token/");
      // Not Basic credentials: read as form fields, which name no client.
      const notBasic = yield* send(
        request.pipe(
          HttpClientRequest.setHeader("authorization", "Basic !!"),
          HttpClientRequest.bodyUrlParams({ grant_type: "refresh_token", refresh_token: "a" }),
        ),
      );
      assert.strictEqual(notBasic.status, 400);
      const repeated = yield* send(
        request.pipe(
          HttpClientRequest.bodyText(
            "grant_type=refresh_token&grant_type=refresh_token",
            "application/x-www-form-urlencoded",
          ),
        ),
      );
      assert.deepStrictEqual(refusal(repeated), refused(400, "invalid_request"));
      // A body that is not a form has no fields.
      const json = yield* send(
        request.pipe(HttpClientRequest.bodyJsonUnsafe({ grant_type: "refresh_token" })),
      );
      assert.deepStrictEqual(refusal(json), refused(400, "invalid_request"));

      const preflight = yield* send(
        HttpClientRequest.make("OPTIONS")("/oauth2/token/", {
          headers: { "access-control-request-headers": "content-type" },
        }),
      );
      assert.strictEqual(preflight.status, 204);
      assert.strictEqual(preflight.headers["access-control-allow-headers"], "content-type");
      assert.strictEqual((yield* get("/oauth2/token/")).status, 404);
    }),
  );

  it.effect("refuses an authorization here or at the client, by what it trusts", () =>
    Effect.gen(function* () {
      const { id } = yield* createClient(true, redirectUri, "http://127.0.0.1/cb");
      const { challenge } = pkce();
      const changed = (change: (query: URLSearchParams) => void) => {
        const query = authorizeQuery(id, challenge);
        change(query);
        return authorize(query);
      };

      // Before the client and the redirect URI are trusted, nothing is sent to them.
      const untrusted: ReadonlyArray<readonly [string, (query: URLSearchParams) => void]> = [
        ["an unknown redirect URI", (query) => query.set("redirect_uri", "https://evil.test/cb")],
        ["an unknown client", (query) => query.set("client_id", "nope")],
        ["no client", (query) => query.delete("client_id")],
      ];
      for (const [why, change] of untrusted) {
        const answer = yield* changed(change);
        assert.deepStrictEqual(refusal(answer), refused(400, "invalid_request"), why);
        assert.strictEqual(answer.location, "", why);
      }

      // After that, the client hears of it, with its state and the issuer.
      const told: ReadonlyArray<readonly [string, (query: URLSearchParams) => void, string]> = [
        ["no PKCE", (query) => query.delete("code_challenge"), "invalid_request"],
        ["plain PKCE", (query) => query.set("code_challenge_method", "plain"), "invalid_request"],
        ["a repeated parameter", (query) => query.append("scope", "all"), "invalid_request"],
        [
          "the token flow",
          (query) => query.set("response_type", "token"),
          "unsupported_response_type",
        ],
        ["an unknown scope", (query) => query.set("scope", "read"), "invalid_scope"],
        [
          "another resource",
          (query) => query.set("resource", "https://other.test/mcp"),
          "invalid_target",
        ],
      ];
      for (const [why, change, error] of told) {
        const answer = yield* changed(change);
        assert.strictEqual(answer.status, 302, why);
        assert.deepStrictEqual(
          sentBack(answer.location),
          { to: redirectUri, error, state: "st-1", iss: issuer },
          why,
        );
        // The provider's words stay here: they name a scope no client asked for.
        assert.notInclude(answer.location, "error_description", why);
      }

      // No scope is ZenMoney's one scope.
      assert.isTrue(
        (yield* changed((query) => query.delete("scope"))).location.startsWith("/oauth2/login?"),
      );
      // A native app listens on a port of its choosing (RFC 8252 §7.3).
      const loopback = yield* changed((query) =>
        query.set("redirect_uri", "http://127.0.0.1:53111/cb"),
      );
      assert.isTrue(loopback.location.startsWith("/oauth2/login?"));

      assert.strictEqual(
        (yield* send(
          HttpClientRequest.put(`/oauth2/authorize/?${authorizeQuery(id, challenge).toString()}`),
        )).status,
        404,
      );
    }),
  );

  it.effect("keeps the pages to the authorization they were opened for", () =>
    Effect.gen(function* () {
      yield* signUp("carol@example.com");
      const { id } = yield* createClient(true);
      const query = authorizeQuery(id, pkce().challenge);
      const started = yield* authorize(query);

      // A query the provider did not sign opens no page, and neither does a changed one.
      for (const path of [
        `/oauth2/login?${query.toString()}`,
        `/oauth2/consent?${query.toString()}`,
        started.location.replace("st-1", "st-2"),
      ]) {
        const page = yield* get(path);
        assert.strictEqual(page.status, 400, path.slice(0, 16));
        assert.include(page.text, "This request has expired");
      }

      // A form posted from another site signs nobody in.
      for (const origin of ["https://evil.test", null]) {
        const forged = yield* postForm(
          started.location,
          { email: "carol@example.com", password },
          { origin },
        );
        assert.strictEqual(forged.status, 400);
        assert.strictEqual(forged.location, "");
        assert.strictEqual(forged.cookie, "");
      }

      // Denied: the client hears of it.
      const signedIn = yield* postForm(started.location, {
        email: "carol@example.com",
        password,
      });
      const denied = yield* postForm(
        signedIn.location,
        { action: "deny" },
        { cookie: signedIn.cookie },
      );
      assert.strictEqual(denied.status, 303);
      assert.deepStrictEqual(sentBack(denied.location), {
        to: redirectUri,
        error: "access_denied",
        state: "st-1",
        iss: issuer,
      });

      // Without a session, the consent page's answer leads to the login page.
      const anonymous = yield* postForm(signedIn.location, { action: "allow" });
      assert.strictEqual(anonymous.status, 303);
      assert.isTrue(anonymous.location.startsWith("/oauth2/login?"));
    }),
  );

  it.effect("tells a wrong password from nothing else, and stops after five", () =>
    Effect.gen(function* () {
      yield* signUp("dana@example.com");
      const { id } = yield* createClient(true);
      const started = yield* authorize(authorizeQuery(id, pkce().challenge));

      // An account that does not exist fails as a wrong password does.
      const nobody = yield* postForm(started.location, {
        email: "nobody@example.com",
        password: "x",
      });
      assert.strictEqual(nobody.status, 401);
      assert.include(nobody.text, "Wrong email or password.");
      assert.include(nobody.text, 'value="nobody@example.com"');

      for (let attempt = 0; attempt < 5; attempt++) {
        const wrong = yield* postForm(started.location, {
          email: "dana@example.com",
          password: "wrong",
        });
        assert.strictEqual(wrong.status, 401);
      }
      // Locked, even for the right password, and in any spelling of the address.
      const locked = yield* postForm(started.location, { email: "Dana@example.com", password });
      assert.strictEqual(locked.status, 429);
      assert.include(locked.text, "Too many attempts.");
      assert.strictEqual(locked.location, "");
    }),
  );

  it.effect("limits sign-ins by address, whatever the account", () =>
    Effect.gen(function* () {
      yield* signUp("gulnara@example.com");
      const { id } = yield* createClient(true);
      const { location } = yield* authorize(authorizeQuery(id, pkce().challenge));
      const from = (ip: string, email: string, secret: string) =>
        postForm(location, { email, password: secret }, { ip });
      // One account, locked after five: the rest hash no password, yet count for the address.
      for (let attempt = 0; attempt < 30; attempt++) {
        yield* from("2001:db8:1:2::1", "nobody@x.test", "x");
      }
      // Another address of the same /64 is the same caller; another network is not.
      assert.strictEqual(
        (yield* from("2001:db8:1:2::9", "gulnara@example.com", password)).status,
        429,
      );
      assert.strictEqual((yield* from("192.0.2.7", "gulnara@example.com", password)).status, 303);
    }),
  );

  it.effect("ends the sessions and tokens of a user whose password is changed", () =>
    Effect.gen(function* () {
      yield* signUp("madi@example.com");
      const auth = yield* Auth.Auth;
      const { id } = yield* createClient(true);
      const { verifier, challenge } = pkce();
      const code = yield* obtainCode(authorizeQuery(id, challenge), "madi@example.com");
      const issued = yield* token({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier,
        client_id: id,
      });
      const { access_token, refresh_token } = yield* granted(issued.text);
      const session = Redacted.value((yield* auth.createToken("madi@example.com")).token);
      const short = yield* Effect.flip(
        auth.setPassword("madi@example.com", Redacted.make("short")),
      );
      assert.strictEqual(short._tag, "PasswordRefused");

      yield* auth.setPassword("madi@example.com", Redacted.make("another long password"));
      assert.strictEqual(yield* diffStatus(access_token), 401);
      assert.strictEqual(yield* diffStatus(session), 401);
      assert.strictEqual(
        (yield* token({ grant_type: "refresh_token", refresh_token, client_id: id })).status,
        400,
      );
      const { location } = yield* authorize(authorizeQuery(id, challenge));
      const signIn = (secret: string) =>
        postForm(location, { email: "madi@example.com", password: secret });
      assert.strictEqual((yield* signIn(password)).status, 401);
      assert.strictEqual((yield* signIn("another long password")).status, 303);
    }),
  );

  it.effect("serves the discovery documents to GET and HEAD only", () =>
    Effect.gen(function* () {
      for (const path of [
        "/.well-known/oauth-authorization-server",
        "/.well-known/oauth-protected-resource/mcp",
      ]) {
        assert.strictEqual((yield* get(path)).status, 200);
        assert.strictEqual((yield* send(HttpClientRequest.head(path))).status, 200);
        assert.strictEqual((yield* send(HttpClientRequest.post(path))).status, 404);
      }
    }),
  );

  it.effect("does not serve better-auth's own endpoints", () =>
    Effect.gen(function* () {
      for (const path of [
        "/api/auth/get-session",
        "/api/auth/sign-in/email",
        "/api/auth/sign-up/email",
        "/api/auth/oauth2/authorize",
        "/api/auth/oauth2/register",
        "/api/auth/.well-known/oauth-authorization-server",
      ]) {
        assert.strictEqual((yield* get(path)).status, 404, path);
      }
      const registration = yield* send(
        HttpClientRequest.post("/api/auth/oauth2/register").pipe(
          HttpClientRequest.bodyJsonUnsafe({ redirect_uris: [redirectUri] }),
        ),
      );
      assert.strictEqual(registration.status, 404);
    }),
  );

  it.effect("refuses a client whose redirect URI the provider does not take", () =>
    Effect.gen(function* () {
      const auth = yield* Auth.Auth;
      for (const uri of ["http://client.test/cb", "/relative", "https://client.test/cb#part"]) {
        const refusal = yield* Effect.flip(
          auth.createClient({ name: "App", redirectUris: [uri], public: false }),
        );
        assert.strictEqual(refusal._tag, "ClientRefused", uri);
      }
    }),
  );
});

const documentUrl = "https://client.example/client.json";
const document = {
  client_id: documentUrl,
  client_name: "Meta App",
  redirect_uris: [redirectUri],
  token_endpoint_auth_method: "none",
};
const webApp = {
  id: "https://app.test/api/oauth-client",
  callback: "https://app.test/connect/callback",
};
/** Where the phone app is sent back to, which the web app's document names too. */
const phoneCallback = "app.test:/connect/callback";
/** What the network holds, by URL, and how often it was asked. */
const documents = new Map(
  Object.entries({
    [documentUrl]: document,
    "https://client.example/unnamed.json": {
      client_id: "https://client.example/unnamed.json",
      redirect_uris: [redirectUri],
    },
    "https://client.example/other.json": document,
    // The web app's: its origin is one of the server's web origins.
    [webApp.id]: {
      client_id: webApp.id,
      client_name: "AqMoney",
      redirect_uris: [webApp.callback, phoneCallback],
    },
    "https://client.example/confidential.json": {
      ...document,
      client_id: "https://client.example/confidential.json",
      token_endpoint_auth_method: "client_secret_basic",
    },
    "https://client.example/relative.json": {
      ...document,
      client_id: "https://client.example/relative.json",
      redirect_uris: ["/relative"],
    },
  }),
);
let fetched = 0;

it.layer(
  layerServer((input) => {
    fetched += 1;
    const found = documents.get(new Request(input).url);
    return Promise.resolve(
      found === undefined
        ? new Response("nope", { status: 404 })
        : new Response(JSON.stringify(found), { headers: { "content-type": "application/json" } }),
    );
  }),
)("OAuth with a client ID metadata document", (it) => {
  it.effect("connects an MCP public client using its client ID metadata document", () =>
    Effect.gen(function* () {
      yield* signUp("farida@example.com");
      const { verifier, challenge } = pkce();
      const resource = `${issuer}/mcp`;
      const query = authorizeQuery(documentUrl, challenge);
      query.set("resource", resource);
      const metadata = yield* get("/.well-known/oauth-authorization-server");
      assert.strictEqual(metadata.status, 200);
      assert.include(metadata.text, '"client_id_metadata_document_supported":true');

      const started = yield* authorize(query);
      const page = yield* get(started.location);
      assert.strictEqual(page.status, 200);
      assert.include(page.text, "<strong>Meta App</strong> (from client.example)");
      assert.include(page.text, "<strong>client.test</strong>");
      // The document is fetched once and kept.
      yield* authorize(query);
      assert.strictEqual(fetched, 1);

      const code = yield* obtainCode(query, "farida@example.com");
      const exchange = {
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier,
        client_id: documentUrl,
        resource,
      };
      const issued = yield* token(exchange);
      assert.strictEqual(issued.status, 200);
      const { access_token, refresh_token } = yield* granted(issued.text);
      const discovery = yield* send(
        HttpClientRequest.post("/mcp", {
          headers: {
            authorization: `Bearer ${access_token}`,
            accept: "application/json, text/event-stream",
            "mcp-protocol-version": "2026-07-28",
            "mcp-method": "server/discover",
          },
        }).pipe(
          HttpClientRequest.bodyJsonUnsafe({
            jsonrpc: "2.0",
            id: 1,
            method: "server/discover",
            params: {
              _meta: {
                "io.modelcontextprotocol/protocolVersion": "2026-07-28",
                "io.modelcontextprotocol/clientCapabilities": {},
              },
            },
          }),
        ),
      );
      assert.strictEqual(discovery.status, 200);
      assert.include(discovery.text, '"resultType":"complete"');
      const rotated = yield* token({
        grant_type: "refresh_token",
        refresh_token,
        client_id: documentUrl,
      });
      assert.strictEqual(rotated.status, 200);
    }),
  );

  it.effect("asks a new user of the phone app for consent, then says the account is new", () =>
    Effect.gen(function* () {
      const query = authorizeQuery(webApp.id, pkce().challenge, phoneCallback);
      query.set("prompt", "create");
      const account = { email: "phone@example.com", password, currency: "RUB" };
      const created = yield* postForm((yield* authorize(query)).location, account);
      assert.isTrue(created.location.startsWith("/oauth2/consent?"));
      const { cookie } = created;
      assert.include((yield* get(created.location, cookie)).text, phoneCallback);

      const allowed = yield* postForm(created.location, { action: "allow" }, { cookie });
      const back = new URL(allowed.location);
      assert.strictEqual(back.protocol + back.pathname, phoneCallback);
      assert.isNotEmpty(back.searchParams.get("code"));
      assert.strictEqual(back.searchParams.get("created"), "1");

      // A later sign-in goes straight back, and does not say it.
      query.set("prompt", "login");
      const again = yield* postForm((yield* authorize(query)).location, account);
      assert.isNotEmpty(new URL(again.location).searchParams.get("code"));
      assert.strictEqual(new URL(again.location).searchParams.get("created"), null);
    }),
  );

  it.effect("signs a new user up for the web app without asking it for consent", () =>
    Effect.gen(function* () {
      const { verifier, challenge } = pkce();
      const query = authorizeQuery(webApp.id, challenge, webApp.callback);
      query.set("prompt", "create");
      query.set("ui_locales", "ru");
      const { location } = yield* authorize(query);
      assert.isTrue(location.startsWith("/oauth2/signup?"));
      assert.include((yield* get(location)).text, "Новый аккаунт AqMoney");

      const account = { email: "new@example.com", password, currency: "RUB" };
      const short = yield* postForm(location, { ...account, password: "short" });
      assert.strictEqual(short.status, 400);
      assert.include(short.text, "Пароль должен быть от 10 до 128 символов.");
      assert.strictEqual((yield* postForm(location, account, { origin: null })).location, "");

      // Straight back to the app, which hears that the account is new, with no session here.
      const created = yield* postForm(location, account);
      assert.strictEqual(created.status, 303);
      assert.strictEqual(created.cookie, "");
      const back = new URL(created.location);
      assert.strictEqual(back.origin + back.pathname, webApp.callback);
      assert.strictEqual(back.searchParams.get("created"), "1");
      const issued = yield* token({
        grant_type: "authorization_code",
        code: back.searchParams.get("code") ?? "",
        redirect_uri: webApp.callback,
        code_verifier: verifier,
        client_id: webApp.id,
      });
      const { access_token, refresh_token } = yield* granted(issued.text);
      assert.strictEqual(yield* diffStatus(access_token), 200);

      const taken = yield* postForm(location, account);
      assert.strictEqual(taken.status, 400);
      assert.include(taken.text, "Аккаунт с этой почтой уже есть.");

      // A later sign-in goes straight back too, and does not say the account is new.
      query.set("prompt", "login");
      const again = yield* postForm((yield* authorize(query)).location, account);
      assert.strictEqual(new URL(again.location).searchParams.get("created"), null);
      assert.strictEqual(again.cookie, "");

      // Signing out ends both tokens.
      const revoked = yield* postForm("/oauth2/revoke/", {
        client_id: webApp.id,
        token: refresh_token,
      });
      assert.strictEqual(revoked.status, 200);
      assert.strictEqual(yield* diffStatus(access_token), 401);
    }),
  );

  it.effect("names a document without a name by its host", () =>
    Effect.gen(function* () {
      const started = yield* authorize(
        authorizeQuery("https://client.example/unnamed.json", pkce().challenge),
      );
      const page = yield* get(started.location);
      assert.include(page.text, "<strong>client.example</strong> (from client.example)");
    }),
  );

  it.effect("refuses a document that is not a usable public client, without fetching more", () =>
    Effect.gen(function* () {
      const cases: ReadonlyArray<readonly [why: string, clientId: string, fetches: number]> = [
        ["a document for another client_id", "https://client.example/other.json", 1],
        ["a client with a secret", "https://client.example/confidential.json", 1],
        ["a relative redirect URI", "https://client.example/relative.json", 1],
        ["a document that is not there", "https://client.example/missing.json", 1],
        ["no path", "https://client.example/", 1],
        // Never fetched: not https, an internal address, a URL that is not in its plain form.
        ["plain http", "http://client.example/client.json", 0],
        ["a loopback address", "https://127.0.0.1/client.json", 0],
        ["a private address", "https://10.0.0.8/client.json", 0],
        ["the cloud metadata address", "https://169.254.169.254/client.json", 0],
        ["localhost", "https://localhost/client.json", 0],
        ["user info", "https://user@client.example/client.json", 0],
        ["dot segments", "https://client.example/a/../client.json", 0],
      ];
      const seen: Array<readonly [string, string, number]> = [];
      for (const [why, clientId] of cases) {
        const before = fetched;
        const answer = yield* authorize(authorizeQuery(clientId, pkce().challenge));
        assert.deepStrictEqual(refusal(answer), refused(400, "invalid_request"), why);
        seen.push([why, clientId, fetched - before]);
      }
      assert.deepStrictEqual(seen, cases);
    }),
  );
});
