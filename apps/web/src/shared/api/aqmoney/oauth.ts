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

/** The app as an OAuth client of any AqMoney server: the metadata document's URL and the callback, per origin. */
export function oauthClient(origin: string) {
  return { clientId: `${origin}/api/oauth-client`, redirectUri: `${origin}/connect/callback` };
}

/** The client ID metadata document (draft-ietf-oauth-client-id-metadata-document) for this origin. */
export function clientMetadata(origin: string) {
  const { clientId, redirectUri } = oauthClient(origin);
  return {
    client_id: clientId,
    client_name: "AqMoney",
    redirect_uris: [redirectUri],
    token_endpoint_auth_method: "none",
  };
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * A server address as typed, as the base URL the server calls its issuer: https (http only on this machine, for a
 * server run locally), no query or fragment, no trailing slash. Undefined when it is not such an address.
 */
export function normalizeServer(input: string): string | undefined {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return undefined;
  }
  const secure =
    url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.has(url.hostname));
  if (!secure || url.username || url.password || url.search || url.hash) return undefined;
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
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

const pendingSchema = z.object({
  state: z.string(),
  verifier: z.string(),
  server: z.string(),
  /** The account was created just now: offer the import before opening it. */
  created: z.boolean(),
});
export type PendingSignIn = z.infer<typeof pendingSchema>;

interface Client {
  clientId: string;
  redirectUri: string;
}

/** Remembers the request in `storage` and returns the server's login page to send the reader to. */
export async function startSignIn(
  { server, created }: { server: string; created: boolean },
  client: Client,
  storage: Pick<Storage, "setItem">,
): Promise<string> {
  const verifier = randomToken();
  const state = randomToken();
  const pending: PendingSignIn = { state, verifier, server, created };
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
  if (!response.ok) throw new ZenMoneyError(response.status, body);
  const parsed = tokenResponseSchema.safeParse(body);
  if (!parsed.success) throw new OAuthError("invalid_response");
  return {
    accessToken: parsed.data.access_token,
    refreshToken: parsed.data.refresh_token,
    expiresAt: now() + parsed.data.expires_in * 1000,
  };
}

/**
 * Completes the sign-in this tab started: checks `state` and the issuer (RFC 9207) before anything else, then trades
 * the code for tokens. The pending request is used once, whatever the outcome.
 */
export async function finishSignIn(
  params: URLSearchParams,
  client: Client,
  storage: Pick<Storage, "getItem" | "removeItem">,
  options: FetchOptions = {},
): Promise<{ server: string; created: boolean; tokens: Tokens }> {
  const raw = storage.getItem(PENDING_KEY);
  storage.removeItem(PENDING_KEY);
  let pending: PendingSignIn | undefined;
  try {
    pending = pendingSchema.safeParse(JSON.parse(raw ?? "null")).data;
  } catch {
    pending = undefined;
  }
  if (!pending || params.get("state") !== pending.state) throw new OAuthError("state_mismatch");
  if (params.get("iss") !== pending.server) throw new OAuthError("issuer_mismatch");
  const error = params.get("error");
  if (error) throw new OAuthError(error);
  const code = params.get("code");
  if (!code) throw new OAuthError("invalid_request");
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
  return { server: pending.server, created: pending.created, tokens };
}

/** Runs `job` while no other tab of this site runs one under the same name (Web Locks), else just runs it. */
function withLock<T>(job: () => Promise<T>): Promise<T> {
  if (typeof navigator === "undefined" || !("locks" in navigator)) return job();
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
      if (stored && stored.accessToken !== stale.accessToken) return stored;
      try {
        const fresh = await grant(
          server,
          { grant_type: "refresh_token", refresh_token: stale.refreshToken, client_id: clientId },
          { fetch: fetchFn, now },
        );
        await store.write(fresh);
        return fresh;
      } catch (error) {
        if (error instanceof OAuthError) return undefined;
        throw error;
      }
    })
      .then((fresh) => {
        if (fresh) tokens = fresh;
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
    if (current.expiresAt - REFRESH_EARLY_MS <= now())
      current = (await refresh(current)) ?? current;
    const response = await send(current);
    if (response.status !== 401) return response;
    const fresh = await refresh(current);
    return fresh ? send(fresh) : response;
  };
}
