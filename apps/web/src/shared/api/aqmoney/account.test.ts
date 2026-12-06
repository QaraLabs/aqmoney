import { describe, expect, it, vi } from "vite-plus/test";

import { AqMoneyError, importZenMoney, signUp } from "./account";

const SERVER = "https://aq.example";
const bodyOf = (init: RequestInit | undefined) => (typeof init?.body === "string" ? init.body : "");

describe("sign-up", () => {
  it("posts the new account and returns its login", async () => {
    const fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({ login: "ann" }, { status: 201 }),
    );
    const input = { login: "ann", password: "12345678", currency: "KZT" };
    expect(await signUp(SERVER, input, { fetch })).toEqual({ login: "ann" });
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe(`${SERVER}/v1/signup`);
    expect(JSON.parse(bodyOf(init))).toEqual(input);
  });

  it("carries the server's error code", async () => {
    const answer = (status: number, body: unknown) => async () => Response.json(body, { status });
    const input = { login: "ann", password: "12345678", currency: "KZT" };
    await expect(
      signUp(SERVER, input, { fetch: answer(403, { error: "signup_disabled" }) }),
    ).rejects.toMatchObject({ status: 403, code: "signup_disabled" });
    await expect(
      signUp(SERVER, input, { fetch: answer(409, { error: "login_taken" }) }),
    ).rejects.toMatchObject({ code: "login_taken" });
    // not JSON at all: a proxy's error page
    await expect(
      signUp(SERVER, input, { fetch: async () => new Response("<html>", { status: 502 }) }),
    ).rejects.toMatchObject({ status: 502, code: "unknown" });
  });
});

describe("ZenMoney import", () => {
  const imported = {
    account: 3,
    tag: 20,
    merchant: 5,
    reminder: 1,
    reminderMarker: 4,
    transaction: 120,
    budget: 2,
  };

  it("sends the ZenMoney token with the AqMoney access token and returns the counts", async () => {
    const fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({ imported }),
    );
    expect(await importZenMoney(SERVER, "aq-access", "zm-token", { fetch })).toEqual(imported);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe(`${SERVER}/v1/import/zenmoney`);
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer aq-access");
    expect(JSON.parse(bodyOf(init))).toEqual({ token: "zm-token" });
  });

  it("keeps the details of a refused import", async () => {
    const fetch = async () =>
      Response.json({ error: "unknown_instrument", codes: ["BTC", "XAU"] }, { status: 422 });
    const error = await importZenMoney(SERVER, "a", "z", { fetch }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AqMoneyError);
    expect(error).toMatchObject({ code: "unknown_instrument", codes: ["BTC", "XAU"] });

    const invalid = async () =>
      Response.json(
        { error: "invalid_zenmoney_data", message: "transaction.tag: unknown" },
        { status: 422 },
      );
    await expect(importZenMoney(SERVER, "a", "z", { fetch: invalid })).rejects.toMatchObject({
      code: "invalid_zenmoney_data",
      detail: "transaction.tag: unknown",
    });
  });

  it("refuses an answer that is not a summary", async () => {
    const fetch = async () => Response.json({ imported: { account: "3" } });
    await expect(importZenMoney(SERVER, "a", "z", { fetch })).rejects.toBeInstanceOf(AqMoneyError);
  });
});
