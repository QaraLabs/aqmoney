// Signing in to an AqMoney server: OAuth 2.1 authorization code with PKCE (S256), as a public client. The client is
// registered by a client ID metadata document the app serves itself (routes/api/oauth-client), so it works on every
// origin the app runs on. The server's login page sends the reader back to /connect/callback; `state` and the PKCE
// verifier wait for that in this tab's sessionStorage. Access tokens last a day and refresh tokens rotate: each
// refresh token works once, so a refresh runs under a lock shared by the tabs.
import { z } from "zod/mini";

import { ZenMoneyError } from "#/shared/api/zenmoney/client.ts";

export const AQMONEY_SERVER = "https://api.aqmoney.app";

const PENDING_KEY = "aqmoney-oauth";
/** Refresh this long before the access token runs out, so a request does not race its expiry. */
const REFRESH_EARLY_MS = 60_000;

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  /** Epoch milliseconds. */
  expiresAt: number;
}

export interface TokenStore {
  /** The tokens as stored now; another tab may have rotated them. */
  read(): Promise<Tokens | undefined>;
  write(tokens: Tokens): Promise<void>;
}

/** The server refused the sign-in or the callback is not the one this tab started. `code` is OAuth's error code. */
export class OAuthError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(`AqMoney sign-in failed: ${code}`);
    this.name = "OAuthError";
    this.code = code;
  }
}

/**
 * Where a server sends the reader back to the phone app: a scheme of its own, in the reverse-domain form
 * RFC 8252 (7.1) recommends, which opens the app that asked rather than a page.
 */
export const NATIVE_REDIRECT_URI = "app.aqmoney:/connect/callback";

/** The app as an OAuth client of any AqMoney server: the metadata document's URL and the callback, per origin. */
export function oauthClient(origin: string) {
  return { clientId: `${origin}/api/oauth-client`, redirectUri: `${origin}/connect/callback` };
}

/**
 * The client ID metadata document (draft-ietf-oauth-client-id-metadata-document) for this origin. The phone app
 * serves no document, so it signs in as the client this one describes.
 */
export function clientMetadata(origin: string) {
  const { clientId, redirectUri } = oauthClient(origin);
  return {
    client_id: clientId,
    client_name: "AqMoney",
    redirect_uris: [redirectUri, NATIVE_REDIRECT_URI],
    token_endpoint_auth_method: "none",
  };
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

/** 32 random bytes as 43 base64url characters: a PKCE verifier (RFC 7636 asks for 43 to 128) or a state. */
export const randomToken = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

/** The S256 code challenge of a verifier. */
export async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

/** A sign-in that connects a ZenMoney session to a server for syncing; it opens no session of its own. */
export type SignInPurpose = "sync";

const pendingSchema = z.object({
  state: z.string(),
  verifier: z.string(),
  server: z.string(),
  purpose: z.optional(z.literal("sync")),
});
export type PendingSignIn = z.infer<typeof pendingSchema>;

interface Client {
  clientId: string;
  redirectUri: string;
}

/**
 * Remembers the request in `storage` and returns the server's page to send the reader to, login or sign-up, in their
 * language. `prompt` has the password asked for every time: a session left on the server must not sign the next
 * person in.
 */
export async function startSignIn(
  {
    server,
    page,
    locale,
    purpose,
  }: { server: string; page: "login" | "create"; locale: string; purpose?: SignInPurpose },
  client: Client,
  storage: Pick<Storage, "setItem">,
): Promise<string> {
  const verifier = randomToken();
  const state = randomToken();
  const pending: PendingSignIn = { state, verifier, server, ...(purpose && { purpose }) };
  storage.setItem(PENDING_KEY, JSON.stringify(pending));
  const url = new URL(`${server}/oauth2/authorize/`);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: client.clientId,
    redirect_uri: client.redirectUri,
    scope: "all",
    state,
    code_challenge: await codeChallenge(verifier),
    code_challenge_method: "S256",
    prompt: page,
    ui_locales: locale,
  }).toString();
  return url.toString();
}

const tokenResponseSchema = z.object({
  access_token: z.string().check(z.minLength(1)),
  refresh_token: z.string().check(z.minLength(1)),
  expires_in: z.number().check(z.positive()),
});
const tokenErrorSchema = z.object({ error: z.string() });

interface FetchOptions {
  fetch?: typeof fetch;
  now?: () => number;
}

/** POSTs a grant to the token endpoint. Refused (400/401): OAuthError; other failures: ZenMoneyError, as a diff's. */
async function grant(
  server: string,
  form: Record<string, string>,
  { fetch: fetchFn = globalThis.fetch.bind(globalThis), now = Date.now }: FetchOptions,
): Promise<Tokens> {
  const response = await fetchFn(`${server}/oauth2/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form).toString(),
    signal: AbortSignal.timeout(30_000),
  });
  const body: unknown = await response.json().catch(() => null);
  if (response.status === 400 || response.status === 401) {
    throw new OAuthError(tokenErrorSchema.safeParse(body).data?.error ?? "invalid_grant");
  }
  if (!response.ok) {
    throw new ZenMoneyError(response.status, body);
  }
  const parsed = tokenResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new OAuthError("invalid_response");
  }
  return {
    accessToken: parsed.data.access_token,
    refreshToken: parsed.data.refresh_token,
    expiresAt: now() + parsed.data.expires_in * 1000,
  };
}

/**
 * Completes the sign-in this tab started: checks `state` and the issuer (RFC 9207) before anything else, then trades
 * the code for tokens. The pending request is used once, whatever the outcome. `created`: the server made the account
 * just now, so the import is offered before it is opened.
 */
export async function finishSignIn(
  params: URLSearchParams,
  client: Client,
  storage: Pick<Storage, "getItem" | "removeItem">,
  options: FetchOptions = {},
): Promise<{ server: string; created: boolean; tokens: Tokens; purpose?: SignInPurpose }> {
  const raw = storage.getItem(PENDING_KEY);
  storage.removeItem(PENDING_KEY);
  let pending: PendingSignIn | undefined;
  try {
    pending = pendingSchema.safeParse(JSON.parse(raw ?? "null")).data;
  } catch {
    pending = undefined;
  }
  if (!pending || params.get("state") !== pending.state) {
    throw new OAuthError("state_mismatch");
  }
  if (params.get("iss") !== pending.server) {
    throw new OAuthError("issuer_mismatch");
  }
  const error = params.get("error");
  if (error) {
    throw new OAuthError(error);
  }
  const code = params.get("code");
  if (!code) {
    throw new OAuthError("invalid_request");
  }
  const tokens = await grant(
    pending.server,
    {
      grant_type: "authorization_code",
      code,
      redirect_uri: client.redirectUri,
      client_id: client.clientId,
      code_verifier: pending.verifier,
    },
    options,
  );
  return {
    server: pending.server,
    created: params.get("created") === "1",
    tokens,
    ...(pending.purpose && { purpose: pending.purpose }),
  };
}

/**
 * Ends the sign-in on the server: the refresh token and the access token it came with. Best effort, and the request
 * outlives the page: signing out of this device does not wait for the network.
 */
export function revokeSignIn(
  server: string,
  clientId: string,
  refreshToken: string,
  fetchFn: typeof fetch = globalThis.fetch.bind(globalThis),
): void {
  fetchFn(`${server}/oauth2/revoke/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, token: refreshToken }).toString(),
    keepalive: true,
  }).catch(() => {});
}

/** Runs `job` while no other tab of this site runs one under the same name (Web Locks), else just runs it. */
function withLock<T>(job: () => Promise<T>): Promise<T> {
  if (typeof navigator === "undefined" || !("locks" in navigator)) {
    return job();
  }
  return navigator.locks.request("aqmoney-token-refresh", job);
}

/**
 * A fetch that signs each request with the current access token. It refreshes the tokens shortly before they run
 * out, and once more when the server answers 401; a refresh the server refuses leaves that 401 as the answer, which
 * the session reads as an expired sign-in. A refresh first rereads the store: when another tab has rotated the tokens
 * meanwhile, its refresh token is the one that still works.
 */
export function authorizedFetch(
  server: string,
  clientId: string,
  initial: Tokens,
  store: TokenStore,
  {
    fetch: fetchFn = globalThis.fetch.bind(globalThis),
    now = Date.now,
    lock = withLock,
  }: FetchOptions & {
    lock?: <T>(job: () => Promise<T>) => Promise<T>;
  } = {},
): typeof fetch {
  let tokens = initial;
  let refreshing: Promise<Tokens | undefined> | null = null;

  const refresh = (stale: Tokens): Promise<Tokens | undefined> => {
    refreshing ??= lock(async () => {
      const stored = await store.read();
      if (stored && stored.accessToken !== stale.accessToken) {
        return stored;
      }
      try {
        const fresh = await grant(
          server,
          { grant_type: "refresh_token", refresh_token: stale.refreshToken, client_id: clientId },
          { fetch: fetchFn, now },
        );
        await store.write(fresh);
        return fresh;
      } catch (error) {
        if (error instanceof OAuthError) {
          return undefined;
        }
        throw error;
      }
    })
      .then((fresh) => {
        if (fresh) {
          tokens = fresh;
        }
        return fresh;
      })
      .finally(() => {
        refreshing = null;
      });
    return refreshing;
  };

  return async (input, init = {}) => {
    const send = (current: Tokens) => {
      const headers = new Headers(init.headers);
      headers.set("Authorization", `Bearer ${current.accessToken}`);
      return fetchFn(input, { ...init, headers });
    };
    let current = tokens;
    if (current.expiresAt - REFRESH_EARLY_MS <= now()) {
      current = (await refresh(current)) ?? current;
    }
    const response = await send(current);
    if (response.status !== 401) {
      return response;
    }
    const fresh = await refresh(current);
    return fresh ? send(fresh) : response;
  };
}
