// What the OAuth tests share: the whole server over a throwaway database, a browser that
// follows nothing by itself, and a client's side of the authorization code flow.
import { createHash, randomBytes } from "node:crypto";

import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Cookies from "effect/http/Cookies";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import * as Auth from "../auth/Auth.ts";
import * as Dictionary from "../dictionary/Dictionary.ts";
import * as Database from "../persistence/Database.ts";
import { layerApi, layerHttp, layerZenMoney } from "../server.ts";
import * as Suggest from "../suggest/Suggest.ts";
import { layerAuth, layerConfig } from "../testing.ts";

/** Where the server under test says it is: the issuer, and the origin of its pages. */
export const issuer = "http://localhost";

export const redirectUri = "https://client.test/cb";

/**
 * The whole server, served in-process. `fetch` stands for the network a client ID metadata
 * document comes from, and `publicUrl` is where the server says it is.
 */
export const layerServer = (fetch?: Parameters<typeof layerAuth>[0], publicUrl = issuer) =>
  layerHttp.pipe(
    Layer.provide(Dictionary.layerSeed),
    // The routes of the import need it; these tests never call them.
    Layer.provide(layerZenMoney),
    Layer.provideMerge(layerApi),
    Layer.provideMerge(Layer.mergeAll(layerAuth(fetch), Suggest.layerTagSuggester)),
    Layer.provideMerge(Database.layer),
    Layer.provideMerge(NodeHttpServer.layerTest),
    Layer.provide(layerConfig(publicUrl)),
    Layer.provide(NodeServices.layer),
  );

/** One answer: redirects are not followed, so a Location is there to read. */
export const send = Effect.fnUntraced(function* (request: HttpClientRequest.HttpClientRequest) {
  const response = yield* HttpClient.execute(request).pipe(
    Effect.provideService(FetchHttpClient.RequestInit, { redirect: "manual", keepalive: false }),
  );
  return {
    status: response.status,
    headers: response.headers,
    location: response.headers["location"] ?? "",
    cookie: Cookies.toCookieHeader(response.cookies),
    text: yield* response.text,
  };
});

export const get = (path: string, cookie?: string) =>
  send(HttpClientRequest.get(path, cookie === undefined ? {} : { headers: { cookie } }));

/** A form posted by a page of the server itself, unless `origin` says otherwise. */
export const postForm = (
  path: string,
  fields: Record<string, string>,
  options?: { readonly cookie?: string; readonly origin?: string | null; readonly ip?: string },
) =>
  send(
    HttpClientRequest.post(path, {
      headers: {
        // Each form from an address of its own, so that the limits by address stay out of the way.
        "x-test-ip": options?.ip ?? randomBytes(8).toString("hex"),
        ...(options?.origin === null ? {} : { origin: options?.origin ?? issuer }),
        ...(options?.cookie === undefined ? {} : { cookie: options.cookie }),
      },
    }).pipe(HttpClientRequest.bodyUrlParams(fields)),
  );

export const password = "a long test password";

/** A new account, in the one currency a server without exchange rates has. */
export const signUp = Effect.fnUntraced(function* (email: string) {
  const auth = yield* Auth.Auth;
  yield* auth.createUser({
    email,
    name: "Test",
    password: Redacted.make(password),
    currency: "RUB",
    countryCode: undefined,
  });
});

export const pkce = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

/** The query a client sends a browser to `/oauth2/authorize/` with. */
export const authorizeQuery = (clientId: string, challenge: string, redirect = redirectUri) =>
  new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirect,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: "st-1",
    scope: "all",
  });

export const authorize = (query: URLSearchParams, cookie?: string) =>
  get(`/oauth2/authorize/?${query.toString()}`, cookie);

/**
 * A browser's whole way from the client to the client: the login page, the consent page, and
 * the code the client is sent back with.
 */
export const obtainCode = Effect.fnUntraced(function* (query: URLSearchParams, email: string) {
  const started = yield* authorize(query);
  const signedIn = yield* postForm(started.location, { email, password });
  const allowed = yield* postForm(
    signedIn.location,
    { action: "allow" },
    { cookie: signedIn.cookie },
  );
  return new URL(allowed.location).searchParams.get("code") ?? "";
});

/** A request to the token endpoint; `basic` sends the client's id and secret in the header. */
export const token = Effect.fnUntraced(function* (
  fields: Record<string, string>,
  basic?: readonly [id: string, secret: string],
) {
  const answer = yield* send(
    HttpClientRequest.post("/oauth2/token/").pipe(
      basic === undefined
        ? (request) => request
        : HttpClientRequest.basicAuth(encodeURIComponent(basic[0]), encodeURIComponent(basic[1])),
      HttpClientRequest.bodyUrlParams(fields),
    ),
  );
  return answer;
});

/** The status of a sync with `accessToken` as the bearer token. */
export const diffStatus = (accessToken: string) =>
  send(
    HttpClientRequest.post("/v8/diff/").pipe(
      HttpClientRequest.bearerToken(accessToken),
      HttpClientRequest.bodyJsonUnsafe({ currentClientTimestamp: 0, serverTimestamp: 0 }),
    ),
  ).pipe(Effect.map((answer) => answer.status));
