import { describe, expect, it, vi } from "vite-plus/test";

import { ZenMoneyError } from "#/shared/api/zenmoney/client.ts";

import {
  authorizedFetch,
  clientMetadata,
  codeChallenge,
  finishSignIn,
  normalizeServer,
  OAuthError,
  oauthClient,
  randomToken,
  startSignIn,
  type Tokens,
} from "./oauth";

const SERVER = "https://aq.example";
const bodyOf = (init: RequestInit | undefined) => (typeof init?.body === "string" ? init.body : "");
const href = (url: RequestInfo | URL) =>
  typeof url === "string" ? url : url instanceof URL ? url.href : url.url;
const client = oauthClient("https://app.example");

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

const tokenAnswer = (access: string, refresh: string) =>
  Response.json({
    access_token: access,
    token_type: "bearer",
    expires_in: 86400,
    refresh_token: refresh,
  });

/** Starts a sign-in and returns what the server's redirect back carries. */
async function started(created = false) {
  const storage = memoryStorage();
  const url = new URL(await startSignIn({ server: SERVER, created }, client, storage));
  const state = url.searchParams.get("state") ?? "";
  return { storage, url, state };
}

describe("PKCE", () => {
  it("makes the RFC 7636 challenge of a verifier", async () => {
    // RFC 7636, appendix B
    expect(await codeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  it("makes verifiers the server accepts", () => {
    const token = randomToken();
    expect(token).toMatch(/^[A-Za-z0-9\-._~]{43,128}$/);
    expect(randomToken()).not.toBe(token);
  });
});

describe("server address", () => {
  it("keeps https and a local http server, without a trailing slash", () => {
    expect(normalizeServer(" https://api.aqmoney.app/ ")).toBe("https://api.aqmoney.app");
    expect(normalizeServer("https://example.org/aq/")).toBe("https://example.org/aq");
    expect(normalizeServer("http://localhost:8080")).toBe("http://localhost:8080");
  });

  it("refuses what is not a server address", () => {
    expect(normalizeServer("api.aqmoney.app")).toBeUndefined();
    expect(normalizeServer("http://api.aqmoney.app")).toBeUndefined();
    expect(normalizeServer("https://u:p@api.aqmoney.app")).toBeUndefined();
    expect(normalizeServer("https://api.aqmoney.app/?x=1")).toBeUndefined();
  });
});

describe("client metadata document", () => {
  it("names the app's callback on the origin it is served from", () => {
    expect(clientMetadata("https://pr-1.example.dev")).toEqual({
      client_id: "https://pr-1.example.dev/api/oauth-client",
      client_name: "AqMoney",
      redirect_uris: ["https://pr-1.example.dev/connect/callback"],
      token_endpoint_auth_method: "none",
    });
  });
});

describe("sign-in", () => {
  it("sends the reader to the server's login page with PKCE", async () => {
    const { url, storage } = await started();
    expect(`${url.origin}${url.pathname}`).toBe(`${SERVER}/oauth2/authorize/`);
    const pending = JSON.parse(storage.items.get("aqmoney-oauth") ?? "{}");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: "code",
      client_id: client.clientId,
      redirect_uri: client.redirectUri,
      scope: "all",
      state: pending.state,
      code_challenge: await codeChallenge(pending.verifier),
      code_challenge_method: "S256",
    });
  });

  it("trades the code for tokens once state and issuer match", async () => {
    const { storage, state } = await started(true);
    const fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
      tokenAnswer("a1", "r1"),
    );
    const params = new URLSearchParams({ code: "c1", state, iss: SERVER });
    const result = await finishSignIn(params, client, storage, { fetch, now: () => 1000 });
    expect(result).toEqual({
      server: SERVER,
      created: true,
      tokens: { accessToken: "a1", refreshToken: "r1", expiresAt: 1000 + 86400_000 },
    });
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe(`${SERVER}/oauth2/token/`);
    const form = new URLSearchParams(bodyOf(init));
    expect(form.get("grant_type")).toBe("authorization_code");
    expect(form.get("code")).toBe("c1");
    expect(form.get("client_id")).toBe(client.clientId);
    expect(form.get("redirect_uri")).toBe(client.redirectUri);
    expect(form.get("code_verifier")).toMatch(/^[\w-]{43}$/);
    // the pending request is used once
    expect(storage.items.size).toBe(0);
  });

  it("refuses a callback whose state or issuer is not this tab's", async () => {
    const fetch = vi.fn();
    const wrongState = await started();
    await expect(
      finishSignIn(
        new URLSearchParams({ code: "c", state: "other", iss: SERVER }),
        client,
        wrongState.storage,
        { fetch },
      ),
    ).rejects.toMatchObject({ code: "state_mismatch" });

    const wrongIssuer = await started();
    await expect(
      finishSignIn(
        new URLSearchParams({ code: "c", state: wrongIssuer.state, iss: "https://evil.example" }),
        client,
        wrongIssuer.storage,
        { fetch },
      ),
    ).rejects.toMatchObject({ code: "issuer_mismatch" });

    // nothing pending: a callback this tab did not start
    await expect(
      finishSignIn(
        new URLSearchParams({ code: "c", state: "s", iss: SERVER }),
        client,
        memoryStorage(),
        {
          fetch,
        },
      ),
    ).rejects.toMatchObject({ code: "state_mismatch" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports the server's refusal", async () => {
    const denied = await started();
    await expect(
      finishSignIn(
        new URLSearchParams({ error: "access_denied", state: denied.state, iss: SERVER }),
        client,
        denied.storage,
      ),
    ).rejects.toMatchObject({ code: "access_denied" });

    const badCode = await started();
    const fetch = async () => Response.json({ error: "invalid_grant" }, { status: 400 });
    await expect(
      finishSignIn(
        new URLSearchParams({ code: "c", state: badCode.state, iss: SERVER }),
        client,
        badCode.storage,
        { fetch },
      ),
    ).rejects.toEqual(new OAuthError("invalid_grant"));
  });
});

describe("authorized fetch", () => {
  const fresh: Tokens = { accessToken: "a1", refreshToken: "r1", expiresAt: 10_000_000 };

  function setup(initial: Tokens, api: (token: string) => Response, refresh: () => Response) {
    let stored: Tokens | undefined = initial;
    const store = {
      read: async () => stored,
      write: vi.fn(async (tokens: Tokens) => void (stored = tokens)),
    };
    const fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (href(url).endsWith("/oauth2/token/")) return refresh();
      const auth = new Headers(init?.headers).get("Authorization") ?? "";
      return api(auth.replace("Bearer ", ""));
    });
    const signed = authorizedFetch(SERVER, client.clientId, initial, store, {
      fetch,
      now: () => 1_000_000,
    });
    return { signed, store, fetch, setStored: (t: Tokens) => void (stored = t) };
  }

  const ok = (token: string) =>
    new Response(token, { status: token === "a2" || token === "a1" ? 200 : 401 });

  it("signs requests with the access token", async () => {
    const { signed, fetch } = setup(fresh, ok, () => tokenAnswer("a2", "r2"));
    const response = await signed(`${SERVER}/v8/diff/`, { method: "POST", body: "{}" });
    expect(await response.text()).toBe("a1");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("refreshes a token about to run out, rotating the refresh token", async () => {
    const expiring = { ...fresh, expiresAt: 1_000_000 + 30_000 };
    const { signed, store, fetch } = setup(expiring, ok, () => tokenAnswer("a2", "r2"));
    const [first, second] = await Promise.all([
      signed(`${SERVER}/v8/diff/`),
      signed(`${SERVER}/v8/diff/`),
    ]);
    expect(await first.text()).toBe("a2");
    expect(await second.text()).toBe("a2");
    // one refresh for both requests
    expect(fetch.mock.calls.filter(([url]) => href(url).endsWith("/oauth2/token/"))).toHaveLength(
      1,
    );
    const form = new URLSearchParams(bodyOf(fetch.mock.calls[0]?.[1]));
    expect(Object.fromEntries(form)).toEqual({
      grant_type: "refresh_token",
      refresh_token: "r1",
      client_id: client.clientId,
    });
    expect(store.write).toHaveBeenCalledWith({
      accessToken: "a2",
      refreshToken: "r2",
      expiresAt: 1_000_000 + 86400_000,
    });
  });

  it("refreshes once on a 401 and retries", async () => {
    const api = (token: string) => new Response(token, { status: token === "a2" ? 200 : 401 });
    const { signed } = setup(fresh, api, () => tokenAnswer("a2", "r2"));
    expect(await (await signed(`${SERVER}/v8/diff/`)).text()).toBe("a2");
  });

  it("takes the tokens another tab rotated instead of spending a used refresh token", async () => {
    const api = (token: string) => new Response(token, { status: token === "a3" ? 200 : 401 });
    const refresh = vi.fn(() => tokenAnswer("never", "never"));
    const { signed, setStored } = setup(fresh, api, refresh);
    setStored({ accessToken: "a3", refreshToken: "r3", expiresAt: 10_000_000 });
    expect(await (await signed(`${SERVER}/v8/diff/`)).text()).toBe("a3");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("answers 401 when the refresh token is refused, so the session expires", async () => {
    const api = () => new Response(null, { status: 401 });
    const { signed, store } = setup(fresh, api, () =>
      Response.json({ error: "invalid_grant" }, { status: 400 }),
    );
    expect((await signed(`${SERVER}/v8/diff/`)).status).toBe(401);
    expect(store.write).not.toHaveBeenCalled();
  });

  it("reports a failing token endpoint as a server error, not an expired sign-in", async () => {
    const api = () => new Response(null, { status: 401 });
    const { signed } = setup(fresh, api, () => new Response(null, { status: 503 }));
    await expect(signed(`${SERVER}/v8/diff/`)).rejects.toBeInstanceOf(ZenMoneyError);
  });
});
