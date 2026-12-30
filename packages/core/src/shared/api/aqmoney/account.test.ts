import { describe, expect, it, vi } from "vite-plus/test";

import { AqMoneyError, importBackup, importZenMoney, setupApi, syncZenMoney } from "./account.ts";

const SERVER = "https://aq.example";
const bodyOf = (init: RequestInit | undefined) => (typeof init?.body === "string" ? init.body : "");

const answering = (status: number, body: unknown) => async () => Response.json(body, { status });

describe("backup restore", () => {
  it("sends the file with the access token and returns the counts", async () => {
    const imported = {
      account: 1,
      tag: 2,
      merchant: 0,
      reminder: 0,
      reminderMarker: 0,
      transaction: 3,
      budget: 0,
    };
    const fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({ imported }),
    );
    const file = { format: "aqmoney-backup", version: 1, entities: {} };
    expect(await importBackup(SERVER, file, { accessToken: "aq-access", fetch })).toEqual(imported);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe(`${SERVER}/v1/import/backup`);
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer aq-access");
    expect(JSON.parse(bodyOf(init))).toEqual(file);
  });

  it("keeps the code of a refused file", async () => {
    const fetch = answering(400, { error: "invalid_backup" });
    const error = await importBackup(SERVER, {}, { accessToken: "a", fetch }).catch(
      (error_: unknown) => error_,
    );
    expect(error).toMatchObject({ status: 400, code: "invalid_backup" });
  });
});

const invalid = async () =>
  Response.json(
    { error: "invalid_zenmoney_data", message: "transaction.tag: unknown" },
    { status: 422 },
  );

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
    const fetch = answering(422, { error: "unknown_instrument", codes: ["BTC", "XAU"] });
    const error = await importZenMoney(SERVER, "a", "z", { fetch }).catch(
      (error_: unknown) => error_,
    );
    expect(error).toBeInstanceOf(AqMoneyError);
    expect(error).toMatchObject({ code: "unknown_instrument", codes: ["BTC", "XAU"] });

    await expect(importZenMoney(SERVER, "a", "z", { fetch: invalid })).rejects.toMatchObject({
      code: "invalid_zenmoney_data",
      detail: "transaction.tag: unknown",
    });
  });

  it("refuses an answer that is not a summary", async () => {
    const fetch = answering(200, { imported: { account: "3" } });
    await expect(importZenMoney(SERVER, "a", "z", { fetch })).rejects.toBeInstanceOf(AqMoneyError);
  });
});

describe("sync with ZenMoney", () => {
  const counts = { account: 0, tag: 0, merchant: 0, reminder: 0, reminderMarker: 0, deletion: 0 };
  const report = {
    dryRun: true,
    pulled: { ...counts, transaction: 3 },
    pushed: { ...counts, transaction: 1, deletion: 2 },
    skipped: 1,
  };

  it("sends the ZenMoney token and whether it is a dry run, and returns the report", async () => {
    const fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
      Response.json(report),
    );
    expect(await syncZenMoney(SERVER, "zm-token", true, { fetch })).toEqual(report);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe(`${SERVER}/v1/sync/zenmoney`);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(bodyOf(init))).toEqual({ token: "zm-token", dryRun: true });
  });

  it("keeps the details of a refused sync", async () => {
    await expect(
      syncZenMoney(SERVER, "z", true, { fetch: answering(409, { error: "not_linked" }) }),
    ).rejects.toMatchObject({ status: 409, code: "not_linked" });
    await expect(
      syncZenMoney(SERVER, "z", false, {
        fetch: answering(422, { error: "zenmoney_rejected", message: "bad tag" }),
      }),
    ).rejects.toMatchObject({ code: "zenmoney_rejected", detail: "bad tag" });
    await expect(
      syncZenMoney(SERVER, "z", false, { fetch: answering(401, null) }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("refuses an answer that is not a report", async () => {
    const fetch = answering(200, { dryRun: true, skipped: "1" });
    await expect(syncZenMoney(SERVER, "z", true, { fetch })).rejects.toBeInstanceOf(AqMoneyError);
  });
});

describe("preferences ETag caching", () => {
  it("sends If-None-Match on repeat reads, reuses cached values on 304, and resets after PUT", async () => {
    const ifNoneMatch: Array<string | null> = [];
    let calls = 0;
    const fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      if (init?.method === "PUT") {
        return new Response(null, { status: 204 });
      }
      ifNoneMatch.push(headers.get("If-None-Match"));
      calls++;
      if (calls === 2 && headers.get("If-None-Match") === 'W/"abc"') {
        return new Response(null, { status: 304, headers: { ETag: 'W/"abc"' } });
      }
      return Response.json(
        { preferences: { theme: calls === 1 ? '"dark"' : '"light"' } },
        { status: 200, headers: { ETag: calls === 1 ? 'W/"abc"' : 'W/"def"' } },
      );
    });
    const api = setupApi(SERVER, { accessToken: "tok", fetch });

    expect(await api.preferences()).toEqual({ theme: '"dark"' });
    expect(await api.preferences()).toEqual({ theme: '"dark"' });
    await api.savePreferences({ theme: '"light"' });
    expect(await api.preferences()).toEqual({ theme: '"light"' });
    expect(ifNoneMatch).toEqual([null, 'W/"abc"', null]);
  });
});
