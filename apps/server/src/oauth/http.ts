// ZenMoney's OAuth paths: /oauth2/authorize/, /oauth2/token/ and the two discovery documents,
// answered as the recordings show (probes 219-228). The revocation and the pages
// (/oauth2/login, /oauth2/signup, /oauth2/consent) are ours.
// Nothing here logs a query, a form or a Location: they carry codes, tokens and passwords.
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Cookies from "effect/http/Cookies";
import * as HttpRouter from "effect/http/HttpRouter";
import type * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as AddressLimiter from "../auth/AddressLimiter.ts";
import { consentPage, loginPage, signUpPage } from "../auth/options.ts";
import * as ServerConfig from "../config.ts";
import * as ZenMoney from "../http/zenmoney.ts";
import * as OAuth from "./OAuth.ts";
import * as Pages from "./pages.ts";

/** The headers of every authorize answer (probes 219, 220). */
const secureHeaders = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
};

/** The headers of every token answer (probes 221, 222). */
const tokenHeaders = { ...ZenMoney.allowOrigin, "Cache-Control": "no-store", Pragma: "no-cache" };

/** The cap on a form: a token request, or an email and a password. */
const maxForm = 64 << 10;

/** The query string as it was sent. */
const queryOf = (request: HttpServerRequest.HttpServerRequest): string => {
  const mark = request.url.indexOf("?");
  return mark < 0 ? "" : request.url.slice(mark + 1);
};

/** Before the client and its redirect URI are trusted, a refusal stays here (probes 219, 220). */
const refused = () => ZenMoney.json(400, '{"error":"invalid_request"}', secureHeaders);

const redirect = (next: OAuth.Redirect, status: 302 | 303) =>
  HttpServerResponse.empty({
    status,
    headers: { ...secureHeaders, Location: next.location },
    cookies: Cookies.fromSetCookie(next.cookies),
  });

const page = (status: number, html: string) =>
  HttpServerResponse.text(html, {
    status,
    contentType: "text/html; charset=utf-8",
    headers: {
      ...secureHeaders,
      // Not "no-referrer": with it a browser posts the form with "Origin: null" (Fetch, "append a
      // request Origin header"), and fromOwnPage refuses it. Other sites still get no referrer.
      "Referrer-Policy": "same-origin",
      // Nothing but the page's own style: no script, no image, no request to anywhere.
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
    },
  });

/** The log names the failure, never its content. */
const internal = (headers: Record<string, string>) => (cause: Cause.Cause<unknown>) => {
  const defect = Cause.squash(cause);
  return Effect.as(
    Effect.logError("OAuth failed", { failure: defect instanceof Error ? defect.name : "defect" }),
    ZenMoney.json(500, '{"error":"server_error"}', headers),
  );
};

/**
 * Whether a form was posted by a page of this server. The session cookie is not sent with a
 * form posted from another site, but a sign-in needs no cookie: without this, another site
 * could sign its visitor in to an account of its own choosing.
 */
const fromOwnPage = Effect.fnUntraced(function* (request: HttpServerRequest.HttpServerRequest) {
  const { publicUrl } = yield* ServerConfig.ServerConfig;
  return request.headers["origin"] === new URL(publicUrl).origin;
});

/** The page's language: the client's wish in the signed query, else the browser's. */
const localeOf = (request: HttpServerRequest.HttpServerRequest) =>
  Pages.localeOf(
    new URLSearchParams(queryOf(request)).get("ui_locales"),
    request.headers["accept-language"],
  );

const allow = Effect.fnUntraced(function* (
  request: HttpServerRequest.HttpServerRequest,
  action: "oauth" | "signIn" | "signUp",
) {
  const limiter = yield* AddressLimiter.AddressLimiter;
  return yield* limiter.allow(request, action);
});

const tooManyRequests = (headers: Record<string, string>) =>
  ZenMoney.json(429, '{"error":"too_many_requests"}', headers);

const authorize = Effect.fnUntraced(
  function* (request: HttpServerRequest.HttpServerRequest) {
    // Only GET is recorded. A guess: the others are the nginx 404, as on /v8/diff/ (probe 031).
    if (request.method !== "GET") {
      return ZenMoney.notFound();
    }
    if (!(yield* allow(request, "oauth"))) {
      return tooManyRequests(secureHeaders);
    }
    const oauth = yield* OAuth.OAuth;
    return redirect(yield* oauth.authorize(queryOf(request), request.headers["cookie"]), 302);
  },
  Effect.catchTag("AuthorizationRefused", () => Effect.succeed(refused())),
  Effect.catchCause(internal(secureHeaders)),
);

const token = Effect.fnUntraced(
  function* (request: HttpServerRequest.HttpServerRequest) {
    if (request.method === "OPTIONS") {
      return ZenMoney.preflight(request);
    }
    // A guess, as for authorize.
    if (request.method !== "POST") {
      return ZenMoney.notFound();
    }
    if (!(yield* allow(request, "oauth"))) {
      return tooManyRequests(tokenHeaders);
    }
    const oauth = yield* OAuth.OAuth;
    const form = yield* ZenMoney.readForm(request, maxForm);
    const tokens = yield* oauth.token(form, request.headers["authorization"]);
    // The four keys of ZenMoney's wiki, in its order. No recording shows a granted token.
    return ZenMoney.json(
      200,
      JSON.stringify({
        access_token: tokens.accessToken,
        token_type: "bearer",
        expires_in: tokens.expiresIn,
        refresh_token: tokens.refreshToken,
      }),
      tokenHeaders,
    );
  },
  Effect.catchTags({
    BodyTooLarge: () =>
      Effect.succeed(ZenMoney.json(400, '{"error":"invalid_request"}', tokenHeaders)),
    InvalidBody: () =>
      Effect.succeed(ZenMoney.json(400, '{"error":"invalid_request"}', tokenHeaders)),
    TokenRefused: Effect.fnUntraced(function* (error) {
      const { publicUrl } = yield* ServerConfig.ServerConfig;
      const body = JSON.stringify({ error: error.code });
      // Probe 222: 400 for credentials in the form. A refused Basic header is a 401 that names
      // the scheme (RFC 6749 §5.2).
      return error.code === "invalid_client" && error.basic
        ? ZenMoney.json(401, body, {
            ...tokenHeaders,
            "WWW-Authenticate": `Basic realm=${JSON.stringify(publicUrl)}`,
          })
        : ZenMoney.json(400, body, tokenHeaders);
    }),
  }),
  Effect.catchCause(internal(tokenHeaders)),
);

/** Ours: ZenMoney's discovery document names no revocation endpoint. Signing out ends the tokens. */
const revoke = Effect.fnUntraced(
  function* (request: HttpServerRequest.HttpServerRequest) {
    if (request.method === "OPTIONS") {
      return ZenMoney.preflight(request);
    }
    if (request.method !== "POST") {
      return ZenMoney.notFound();
    }
    if (!(yield* allow(request, "oauth"))) {
      return tooManyRequests(tokenHeaders);
    }
    const oauth = yield* OAuth.OAuth;
    const form = yield* ZenMoney.readForm(request, maxForm);
    yield* oauth.revoke(form.get("client_id") ?? "", form.get("token") ?? "");
    return ZenMoney.json(200, "{}", tokenHeaders);
  },
  Effect.catchTags({
    BodyTooLarge: () =>
      Effect.succeed(ZenMoney.json(400, '{"error":"invalid_request"}', tokenHeaders)),
    InvalidBody: () =>
      Effect.succeed(ZenMoney.json(400, '{"error":"invalid_request"}', tokenHeaders)),
  }),
  Effect.catchCause(internal(tokenHeaders)),
);

/** What better-auth refuses a sign-up with, as the page says it. */
const signUpProblems = new Map<string, Pages.Problem>(
  Object.entries({
    USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "emailTaken",
    INVALID_EMAIL: "invalidEmail",
    PASSWORD_TOO_SHORT: "invalidPassword",
    PASSWORD_TOO_LONG: "invalidPassword",
    CURRENCY_UNAVAILABLE: "currencyUnavailable",
  }),
);

/** The failures every page of ours shares. */
const pageFailures = (request: HttpServerRequest.HttpServerRequest) => {
  const expired = () => Effect.succeed(page(400, Pages.expired(localeOf(request))));
  return {
    AuthorizationExpired: expired,
    AuthorizationRefused: () => Effect.succeed(refused()),
    BodyTooLarge: expired,
    InvalidBody: expired,
  };
};

const login = Effect.fnUntraced(
  function* (request: HttpServerRequest.HttpServerRequest) {
    if (request.method !== "GET" && request.method !== "POST") {
      return ZenMoney.notFound();
    }
    const oauth = yield* OAuth.OAuth;
    const config = yield* ServerConfig.ServerConfig;
    const query = queryOf(request);
    const locale = localeOf(request);
    const pending = yield* oauth.pending(query);
    const signUp = config.signUp ? `${signUpPage}?${query}` : undefined;
    if (request.method === "GET") {
      return page(200, Pages.login(locale, pending, { signUp }));
    }
    if (!(yield* fromOwnPage(request))) {
      return page(400, Pages.expired(locale));
    }
    const form = yield* ZenMoney.readForm(request, maxForm);
    const email = form.get("email") ?? "";
    const again = (status: number, problem: Pages.Problem) =>
      page(status, Pages.login(locale, pending, { email, problem, signUp }));
    if (!(yield* allow(request, "signIn"))) {
      return again(429, "tooManyAttempts");
    }
    return yield* oauth.signIn(query, { email, password: form.get("password") ?? "" }).pipe(
      // 303, never 307: that would post the password on to the next page (RFC 9700 §4.12).
      Effect.map((next) => redirect(next, 303)),
      Effect.catchTags({
        WrongCredentials: () => Effect.succeed(again(401, "wrongCredentials")),
        TooManyAttempts: () => Effect.succeed(again(429, "tooManyAttempts")),
      }),
    );
  },
  (effect, request) => Effect.catchTags(effect, pageFailures(request)),
  Effect.catchCause(internal(secureHeaders)),
);

const signUp = Effect.fnUntraced(
  function* (request: HttpServerRequest.HttpServerRequest) {
    if (request.method !== "GET" && request.method !== "POST") {
      return ZenMoney.notFound();
    }
    const oauth = yield* OAuth.OAuth;
    const config = yield* ServerConfig.ServerConfig;
    const query = queryOf(request);
    const locale = localeOf(request);
    const signIn = `${loginPage}?${query}`;
    yield* oauth.pending(query);
    if (!config.signUp) {
      return page(403, Pages.signUpClosed(locale, signIn));
    }
    if (request.method === "GET") {
      return page(200, Pages.signUp(locale, { signIn }));
    }
    if (!(yield* fromOwnPage(request))) {
      return page(400, Pages.expired(locale));
    }
    const form = yield* ZenMoney.readForm(request, maxForm);
    const email = form.get("email") ?? "";
    const currency = form.get("currency") ?? "";
    const again = (status: number, problem: Pages.Problem) =>
      page(status, Pages.signUp(locale, { email, currency, problem, signIn }));
    if (!(yield* allow(request, "signUp"))) {
      return again(429, "tooManyAttempts");
    }
    return yield* oauth
      .signUp(query, { email, password: form.get("password") ?? "", currency })
      .pipe(
        Effect.map((next) => redirect(next, 303)),
        Effect.catchTags({
          SignUpRefused: ({ code }) =>
            Effect.succeed(again(400, signUpProblems.get(code) ?? "signUpRefused")),
          SignUpClosed: () => Effect.succeed(page(403, Pages.signUpClosed(locale, signIn))),
          WrongCredentials: () => Effect.succeed(again(400, "signUpRefused")),
          TooManyAttempts: () => Effect.succeed(again(429, "tooManyAttempts")),
        }),
      );
  },
  (effect, request) => Effect.catchTags(effect, pageFailures(request)),
  Effect.catchCause(internal(secureHeaders)),
);

const consent = Effect.fnUntraced(
  function* (request: HttpServerRequest.HttpServerRequest) {
    if (request.method !== "GET" && request.method !== "POST") {
      return ZenMoney.notFound();
    }
    const oauth = yield* OAuth.OAuth;
    const query = queryOf(request);
    const locale = localeOf(request);
    if (request.method === "GET") {
      return page(200, Pages.consent(locale, yield* oauth.pending(query)));
    }
    if (!(yield* fromOwnPage(request))) {
      return page(400, Pages.expired(locale));
    }
    const form = yield* ZenMoney.readForm(request, maxForm);
    return yield* oauth
      .decide(query, request.headers["cookie"], form.get("action") === "allow")
      .pipe(
        Effect.map((next) => redirect(next, 303)),
        // The session ended while the page was open: sign in again, for the same authorization.
        Effect.catchTag("NotSignedIn", () =>
          Effect.succeed(redirect({ location: `${loginPage}?${query}`, cookies: [] }, 303)),
        ),
      );
  },
  (effect, request) => Effect.catchTags(effect, pageFailures(request)),
  Effect.catchCause(internal(secureHeaders)),
);

/** A discovery document (probes 226, 228). A guess: methods other than GET and HEAD are the 404. */
const discovery = (document: (publicUrl: string) => object) =>
  Effect.fnUntraced(function* (request: HttpServerRequest.HttpServerRequest) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return ZenMoney.notFound();
    }
    const { publicUrl } = yield* ServerConfig.ServerConfig;
    return ZenMoney.json(200, JSON.stringify(document(publicUrl)), {
      ...ZenMoney.allowOrigin,
      "Cache-Control": "public, max-age=300",
    });
  });

/**
 * The paths are the recorded ones, slash included, as for /v8/diff/. The protected resource
 * document exists for /mcp alone: without that suffix it is ZenMoney's 404 (probe 227).
 */
export const layerRoutes = Layer.mergeAll(
  HttpRouter.add("*", "/oauth2/authorize/", authorize),
  HttpRouter.add("*", "/oauth2/token/", token),
  HttpRouter.add("*", "/oauth2/revoke/", revoke),
  HttpRouter.add("*", loginPage, login),
  HttpRouter.add("*", signUpPage, signUp),
  HttpRouter.add("*", consentPage, consent),
  HttpRouter.add(
    "*",
    "/.well-known/oauth-authorization-server",
    discovery(OAuth.authorizationServerMetadata),
  ),
  HttpRouter.add(
    "*",
    "/.well-known/oauth-protected-resource/mcp",
    discovery(OAuth.protectedResourceMetadata),
  ),
);
