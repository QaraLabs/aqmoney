// OAuth 2.1 as ZenMoney offers it: authorization code with PKCE, refresh rotation, clients that
// authenticate by Basic header, form fields or not at all. better-auth's OAuth provider does the
// work; this turns ZenMoney's requests into its own and its answers into ZenMoney's. What is
// recorded of ZenMoney is four refusals and the discovery documents (probes 219-228); the rest
// follows the specifications (docs/protocol/unknowns.md).
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Headers from "effect/http/Headers";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import * as Auth from "../auth/Auth.ts";
import {
  consentPage,
  loginPage,
  mcpResource,
  oauthScope,
  refreshScope,
  signUpPage,
} from "../auth/options.ts";
import * as ServerConfig from "../config.ts";

import type * as Json from "../json/Json.ts";

/**
 * The client or its redirect URI is not known, so the refusal cannot be sent to the client
 * (RFC 6749 §4.1.2.1).
 */
export class AuthorizationRefused extends Schema.TaggedError<AuthorizationRefused>()(
  "AuthorizationRefused",
  {},
) {
  override get message(): string {
    return "The authorization request names no known client and redirect URI";
  }
}

/** A page of ours was opened without an authorization the provider signed, or after it expired. */
export class AuthorizationExpired extends Schema.TaggedError<AuthorizationExpired>()(
  "AuthorizationExpired",
  {},
) {
  override get message(): string {
    return "The authorization request is not signed or has expired";
  }
}

/** No account with that email, or another password: the two are not told apart. */
export class WrongCredentials extends Schema.TaggedError<WrongCredentials>()(
  "WrongCredentials",
  {},
) {
  override get message(): string {
    return "Wrong email or password";
  }
}

/** Too many failed sign-ins to one account. */
export class TooManyAttempts extends Schema.TaggedError<TooManyAttempts>()("TooManyAttempts", {}) {
  override get message(): string {
    return "Too many failed sign-ins";
  }
}

/**
 * Follows the signed query of a consent page asked of an account made just now, so that the app can still be told
 * once the user has allowed it.
 */
const createdMark = "&created=1";
const signedPart = (query: string) =>
  query.endsWith(createdMark) ? query.slice(0, -createdMark.length) : query;
const sayCreated = (next: Redirect): Redirect => {
  if (!URL.canParse(next.location)) {
    return next;
  }
  const back = new URL(next.location);
  back.searchParams.set("created", "1");
  return { ...next, location: back.toString() };
};

/** The browser that answers the consent page has no session. */
export class NotSignedIn extends Schema.TaggedError<NotSignedIn>()("NotSignedIn", {}) {
  override get message(): string {
    return "Nobody is signed in";
  }
}

/** This server takes no new accounts. */
export class SignUpClosed extends Schema.TaggedError<SignUpClosed>()("SignUpClosed", {}) {
  override get message(): string {
    return "Sign-up is closed on this server";
  }
}

/** The token endpoint's refusal. */
export class TokenRefused extends Schema.TaggedError<TokenRefused>()("TokenRefused", {
  /** The OAuth error code (RFC 6749 §5.2). */
  code: Schema.String,
  /** The client authenticated with a Basic header, which decides the status of `invalid_client`. */
  basic: Schema.Boolean,
}) {
  override get message(): string {
    return `The token request was refused: ${this.code}`;
  }
}

/** Where the browser goes next, and the cookies it takes along (the session). */
export interface Redirect {
  readonly location: string;
  readonly cookies: ReadonlyArray<string>;
}

/** What a page of ours says about the authorization it belongs to. */
export interface Pending {
  readonly clientName: string;
  /** The host of a client that is a client ID metadata document: nobody registered its name. */
  readonly clientOrigin: string | undefined;
  /** The host the user returns to. */
  readonly returnsTo: string;
  /** The web app itself, from one of the origins the server was told of: not asked about. */
  readonly firstParty: boolean;
}

export interface Tokens {
  readonly accessToken: string;
  /** Seconds. */
  readonly expiresIn: number;
  /** Absent for a client that may not refresh: a metadata document without that grant. */
  readonly refreshToken: string | undefined;
}

export class OAuth extends Context.Service<
  OAuth,
  {
    /**
     * Starts an authorization from the query of `/oauth2/authorize/`: to the login page, to the
     * consent page, or back to the client with a code or an error. `prompt=create` opens the
     * sign-up page in place of the login page.
     */
    readonly authorize: (
      query: string,
      cookie: string | undefined,
    ) => Effect.Effect<Redirect, AuthorizationRefused>;
    /** Checks the signed query a page of ours was opened with and names its client. */
    readonly pending: (query: string) => Effect.Effect<Pending, AuthorizationExpired>;
    /** Signs the user in and carries the authorization on. */
    readonly signIn: (
      query: string,
      credentials: { readonly email: string; readonly password: string },
    ) => Effect.Effect<
      Redirect,
      AuthorizationExpired | AuthorizationRefused | WrongCredentials | TooManyAttempts
    >;
    /**
     * Creates an account and carries the authorization on as `signIn` does. Our own apps are sent
     * back with `created=1`, so that they can offer an import.
     */
    readonly signUp: (
      query: string,
      account: { readonly email: string; readonly password: string; readonly currency: string },
    ) => Effect.Effect<
      Redirect,
      | AuthorizationExpired
      | AuthorizationRefused
      | WrongCredentials
      | TooManyAttempts
      | SignUpClosed
      | Auth.SignUpRefused
    >;
    /** Records the signed-in user's answer and sends them back to the client. */
    readonly decide: (
      query: string,
      cookie: string | undefined,
      accept: boolean,
    ) => Effect.Effect<Redirect, AuthorizationExpired | AuthorizationRefused | NotSignedIn>;
    /** The token endpoint: a code or a refresh token for a new pair of tokens. */
    readonly token: (
      form: URLSearchParams,
      authorization: string | undefined,
    ) => Effect.Effect<Tokens, TokenRefused>;
    /** Ends a public client's token, and with a refresh token the access token it came with. */
    readonly revoke: (clientId: string, token: string) => Effect.Effect<void>;
  }
>()("aqmoney/server/oauth/OAuth") {}

/** ZenMoney's `/.well-known/oauth-authorization-server`, key order included (probe 228). */
export const authorizationServerMetadata = (publicUrl: string) => ({
  issuer: publicUrl,
  authorization_endpoint: `${publicUrl}/oauth2/authorize/`,
  token_endpoint: `${publicUrl}/oauth2/token/`,
  scopes_supported: [oauthScope],
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post", "none"],
  code_challenge_methods_supported: ["S256"],
  authorization_response_iss_parameter_supported: true,
  client_id_metadata_document_supported: true,
  protected_resources: [mcpResource(publicUrl)],
});

/** ZenMoney's `/.well-known/oauth-protected-resource/mcp`, key order included (probe 226). */
export const protectedResourceMetadata = (publicUrl: string) => ({
  resource: mcpResource(publicUrl),
  authorization_servers: [publicUrl],
  scopes_supported: [oauthScope],
  bearer_methods_supported: ["header"],
  resource_name: "AqMoney MCP",
});

// The limit on failed sign-ins to one account from the pages here. better-auth has none of its
// own per account, and auth/AddressLimiter.ts counts by address.
const maxFailures = 5;
const failureWindow = 15 * 60 * 1000;

/** The scopes a request names, or ZenMoney's one, with the scope refresh tokens depend on. */
const withRefresh = (scope: string | null | undefined): string =>
  [
    ...new Set([
      ...(scope === null || scope === undefined || scope.trim() === ""
        ? [oauthScope]
        : scope.split(" ").filter((name) => name !== "")),
      refreshScope,
    ]),
  ].join(" ");

/** The user and password of a well-formed Basic header, both still form-encoded (RFC 6749 §2.3.1). */
const basicCredentials = (
  authorization: string | undefined,
): { readonly user: string; readonly password: string } | undefined => {
  const match = /^basic ([A-Za-z0-9+/]*={0,2})$/i.exec(authorization ?? "");
  if (match?.[1] === undefined || match[1].length % 4 !== 0) {
    return undefined;
  }
  const text = Buffer.from(match[1], "base64").toString("utf8");
  const colon = text.indexOf(":");
  return colon < 0 ? undefined : { user: text.slice(0, colon), password: text.slice(colon + 1) };
};

const formDecode = (text: string): string | undefined => {
  try {
    return decodeURIComponent(text.replaceAll("+", " "));
  } catch {
    return undefined;
  }
};

/** better-auth's way of sending a browser on when the request is not a navigation. */
const Next = Schema.Struct({ redirect: Schema.Literal(true), url: Schema.String });
const Failure = Schema.Struct({ error: Schema.optionalKey(Schema.String) });
const PublicClient = Schema.Struct({ client_name: Schema.optionalKey(Schema.String) });
const Issued = Schema.Struct({
  access_token: Schema.String,
  expires_in: Schema.Number,
  refresh_token: Schema.optionalKey(Schema.String),
});

/** What is read of an answer of better-auth. */
interface Answer {
  readonly status: number;
  readonly location: string | undefined;
  readonly cookies: ReadonlyArray<string>;
  readonly text: string;
}

/** The body as `schema` describes it; undefined when it is something else. */
const read = <S extends Schema.Top>(answer: Answer, schema: S) =>
  Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(answer.text).pipe(
    Effect.catch(() => Effect.succeed(undefined)),
  );

const make = Effect.gen(function* () {
  const auth = yield* Auth.Auth;
  const config = yield* ServerConfig.ServerConfig;
  const { publicUrl } = config;
  /** Failed sign-ins by account: how many, and when they are forgotten. */
  const strikes = new Map<string, { count: number; until: number }>();

  /** A request to one of better-auth's endpoints, as from a page of this server. */
  const call = (
    path: string,
    options: {
      readonly method: "GET" | "POST";
      readonly cookie?: string | undefined;
      readonly contentType?: string;
      readonly body?: string;
    },
  ) =>
    auth
      .handle(
        new Request(`${publicUrl}/api/auth${path}`, {
          method: options.method,
          headers: Headers.fromInput({
            // A navigation, so the next step comes back as a redirect.
            accept: "text/html",
            origin: publicUrl,
            cookie: options.cookie,
            "content-type": options.contentType,
          }),
          body: options.body ?? null,
        }),
      )
      .pipe(
        // better-auth's own failure. The status is all that is said: its body can quote a request.
        Effect.flatMap((response) =>
          response.status >= 500
            ? Effect.die(new Error(`better-auth answered ${response.status}`))
            : Effect.map(
                Effect.promise(() => response.text()),
                (text): Answer => ({
                  status: response.status,
                  location: response.headers.get("location") ?? undefined,
                  cookies: response.headers.getSetCookie(),
                  text,
                }),
              ),
        ),
      );

  const post = (path: string, body: Json.Members, cookie?: string) =>
    call(path, {
      method: "POST",
      cookie,
      contentType: "application/json",
      body: JSON.stringify(body),
    });

  /** Where better-auth sends the browser, if it sends it anywhere. */
  const destination = Effect.fnUntraced(function* (answer: Answer) {
    const location =
      answer.status === 302
        ? answer.location
        : answer.status === 200
          ? (yield* read(answer, Next))?.url
          : undefined;
    if (location === undefined) {
      return undefined;
    }
    // To a page of ours, with the query better-auth signed.
    if (location.startsWith(`${loginPage}?`) || location.startsWith(`${consentPage}?`)) {
      return { location, cookies: answer.cookies };
    }
    // better-auth's error page: it does not trust the client or the redirect URI.
    if (location.startsWith(`${publicUrl}/api/auth/`) || !URL.canParse(location)) {
      return yield* new AuthorizationRefused();
    }
    // Back to the client, with a code or an error. better-auth names itself with its own base
    // URL, and the issuer clients know from the discovery document is this server (RFC 9207).
    // Its description of an error is dropped: it speaks of scopes and endpoints nobody was shown.
    const back = new URL(location);
    // It answers a response type it does not offer in the fragment. Only the code flow is offered
    // here, and its answers are in the query.
    for (const [name, value] of new URLSearchParams(back.hash.slice(1))) {
      back.searchParams.set(name, value);
    }
    back.hash = "";
    back.searchParams.set("iss", publicUrl);
    back.searchParams.delete("error_description");
    return { location: back.toString(), cookies: answer.cookies };
  });

  /** Whether the client is our web app or the phone app, whose metadata document the web app serves. */
  const isOurs = (query: string): boolean => {
    const client = new URLSearchParams(query).get("client_id") ?? "";
    return URL.canParse(client) && config.webOrigins.includes(new URL(client).origin);
  };

  /**
   * Whether the query is the web app's: its client ID metadata document and the address to
   * return to are both on an origin the server was told of. The provider has checked that the
   * document names the address.
   */
  const isFirstParty = (query: string): boolean => {
    const params = new URLSearchParams(query);
    const [client, back] = [params.get("client_id") ?? "", params.get("redirect_uri") ?? ""];
    return isOurs(query) && URL.canParse(back) && new URL(back).origin === new URL(client).origin;
  };

  const decide = Effect.fn("OAuth.decide")(function* (
    query: string,
    cookie: string | undefined,
    accept: boolean,
  ) {
    const signed = signedPart(query);
    const answer = yield* post("/oauth2/consent", { accept, oauth_query: signed }, cookie);
    const next = yield* destination(answer);
    if (next !== undefined) {
      return accept && signed !== query ? sayCreated(next) : next;
    }
    return yield* answer.status === 401 ? new NotSignedIn() : new AuthorizationExpired();
  });

  /**
   * After a password was accepted. The web app skips the consent page, and its browser gets no
   * session here: signing out of the app must not leave one behind.
   */
  const carryOn = Effect.fnUntraced(function* (query: string, next: Redirect) {
    if (!isFirstParty(query)) {
      return next;
    }
    if (!next.location.startsWith(`${consentPage}?`)) {
      return { ...next, cookies: [] };
    }
    const cookie = next.cookies.map((header) => header.split(";", 1)[0]).join("; ");
    const { location } = yield* decide(next.location.slice(consentPage.length + 1), cookie, true);
    return { location, cookies: [] };
  });

  const pending = Effect.fn("OAuth.pending")(function* (query: string) {
    const params = new URLSearchParams(query);
    const clientId = params.get("client_id") ?? "";
    const redirectUri = params.get("redirect_uri") ?? "";
    // The provider checks the signature and the expiry of the query before it looks the client up.
    const answer = yield* post("/oauth2/public-client-prelogin", {
      client_id: clientId,
      oauth_query: signedPart(query),
    });
    const client = answer.status === 200 ? yield* read(answer, PublicClient) : undefined;
    if (client === undefined) {
      return yield* new AuthorizationExpired();
    }
    const clientOrigin =
      clientId.startsWith("https://") && URL.canParse(clientId)
        ? new URL(clientId).host
        : undefined;
    const returnsTo = URL.canParse(redirectUri) ? new URL(redirectUri).host : "";
    return {
      clientName: client.client_name ?? clientOrigin ?? clientId,
      clientOrigin,
      // A private scheme has no host: the URI itself is what the user returns to.
      returnsTo: returnsTo === "" ? redirectUri : returnsTo,
      firstParty: isFirstParty(query),
    };
  });

  const signIn = Effect.fn("OAuth.signIn")(function* (
    query: string,
    credentials: { readonly email: string; readonly password: string },
  ) {
    const account = credentials.email.trim().toLowerCase();
    const now = yield* Clock.currentTimeMillis;
    for (const [key, strike] of strikes) {
      if (now >= strike.until) {
        strikes.delete(key);
      }
    }
    const strike = strikes.get(account) ?? { count: 0, until: now + failureWindow };
    if (strike.count >= maxFailures) {
      return yield* new TooManyAttempts();
    }
    // Counted before the password is checked, so guesses sent at once cannot all get through.
    strike.count += 1;
    strikes.set(account, strike);
    const answer = yield* post("/sign-in/email", {
      email: credentials.email.trim(),
      password: credentials.password,
      oauth_query: signedPart(query),
    });
    const next = yield* destination(answer);
    if (next !== undefined) {
      strikes.delete(account);
      return yield* carryOn(query, next).pipe(
        Effect.catchTag("NotSignedIn", () => Effect.fail(new AuthorizationExpired())),
      );
    }
    if ((yield* read(answer, Failure))?.error === "invalid_signature") {
      // Not a guess at the password.
      strike.count -= 1;
      return yield* new AuthorizationExpired();
    }
    return yield* new WrongCredentials();
  });

  return OAuth.of({
    authorize: Effect.fn("OAuth.authorize")(function* (query, cookie) {
      const params = new URLSearchParams(query);
      // A repeated scope is left for the provider to refuse.
      if (params.getAll("scope").length <= 1) {
        params.set("scope", withRefresh(params.get("scope")));
      }
      // The provider would ask to sign up again after the sign-up; as a login it asks once.
      const create = params.get("prompt") === "create";
      if (create) {
        params.set("prompt", "login");
      }
      const answer = yield* call(`/oauth2/authorize?${params.toString()}`, {
        method: "GET",
        cookie,
      });
      const next = (yield* destination(answer)) ?? (yield* new AuthorizationRefused());
      return create && next.location.startsWith(`${loginPage}?`)
        ? { ...next, location: signUpPage + next.location.slice(loginPage.length) }
        : next;
    }),
    pending,
    signIn,
    decide,

    signUp: Effect.fn("OAuth.signUp")(function* (query, account) {
      if (!config.signUp) {
        return yield* new SignUpClosed();
      }
      // Before anything is created: the query must be one the provider signed.
      yield* pending(query);
      const email = account.email.trim();
      yield* auth.createUser({
        email,
        // Nothing shows a name, and better-auth wants one.
        name: email.split("@", 1)[0] ?? "",
        password: Redacted.make(account.password),
        currency: account.currency,
        countryCode: undefined,
      });
      const next = yield* signIn(query, { email, password: account.password });
      if (!isOurs(query)) {
        return next;
      }
      return next.location.startsWith(`${consentPage}?`)
        ? { ...next, location: next.location + createdMark }
        : sayCreated(next);
    }),

    token: Effect.fn("OAuth.token")(function* (form, authorization) {
      const basic = basicCredentials(authorization);
      const refuse = (code: string) => new TokenRefused({ code, basic: basic !== undefined });
      // A parameter is sent once (RFC 6749 §3.2).
      for (const name of new Set(form.keys())) {
        if (form.getAll(name).length > 1) {
          return yield* refuse("invalid_request");
        }
      }
      // Probe 221: before the client is looked at.
      if ((form.get("grant_type") ?? "") === "") {
        return yield* refuse("invalid_request");
      }
      const fields = new URLSearchParams(form);
      if (basic !== undefined) {
        const [id, secret] = [formDecode(basic.user), formDecode(basic.password)];
        // One way of authenticating at a time.
        if (
          id === undefined ||
          secret === undefined ||
          fields.has("client_secret") ||
          (fields.has("client_id") && fields.get("client_id") !== id)
        ) {
          return yield* refuse("invalid_request");
        }
        // The provider takes one method per client and ours are registered for the form fields.
        fields.set("client_id", id);
        if (secret !== "") {
          fields.set("client_secret", secret);
        }
      }
      // A refresh that names its scope must keep the one its next refresh depends on.
      if (fields.has("scope")) {
        fields.set("scope", withRefresh(fields.get("scope")));
      }
      const answer = yield* call("/oauth2/token", {
        method: "POST",
        contentType: "application/x-www-form-urlencoded",
        body: fields.toString(),
      });
      if (answer.status === 200) {
        const issued = yield* read(answer, Issued);
        if (issued === undefined) {
          return yield* Effect.die(new Error("Unreadable token answer"));
        }
        return {
          accessToken: issued.access_token,
          expiresIn: issued.expires_in,
          refreshToken: issued.refresh_token,
        };
      }
      return yield* refuse((yield* read(answer, Failure))?.error ?? "invalid_request");
    }),

    revoke: Effect.fn("OAuth.revoke")(function* (clientId, token) {
      // Whatever the answer: an unknown token is as good as a revoked one (RFC 7009 §2.2).
      yield* call("/oauth2/revoke", {
        method: "POST",
        contentType: "application/x-www-form-urlencoded",
        body: new URLSearchParams({ client_id: clientId, token }).toString(),
      });
    }),
  });
});

export const layer = Layer.effect(OAuth, make);
