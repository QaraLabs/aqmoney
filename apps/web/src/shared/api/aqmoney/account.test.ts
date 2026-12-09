import { describe, expect, it, vi } from "vite-plus/test";

import { AqMoneyError, importBackup, importZenMoney, syncZenMoney } from "./account";

const SERVER = "https://aq.example";
const bodyOf = (init: RequestInit | undefined) => (typeof init?.body === "string" ? init.body : "");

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
    const fetch = async () => Response.json({ error: "invalid_backup" }, { status: 400 });
    const error = await importBackup(SERVER, {}, { accessToken: "a", fetch }).catch(
      (e: unknown) => e,
    );
    expect(error).toMatchObject({ status: 400, code: "invalid_backup" });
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
    const refused = (status: number, body: unknown) => async () => Response.json(body, { status });
    await expect(
      syncZenMoney(SERVER, "z", true, { fetch: refused(409, { error: "not_linked" }) }),
    ).rejects.toMatchObject({ status: 409, code: "not_linked" });
    await expect(
      syncZenMoney(SERVER, "z", false, {
        fetch: refused(422, { error: "zenmoney_rejected", message: "bad tag" }),
      }),
    ).rejects.toMatchObject({ code: "zenmoney_rejected", detail: "bad tag" });
    await expect(
      syncZenMoney(SERVER, "z", false, { fetch: refused(401, null) }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("refuses an answer that is not a report", async () => {
    const fetch = async () => Response.json({ dryRun: true, skipped: "1" });
    await expect(syncZenMoney(SERVER, "z", true, { fetch })).rejects.toBeInstanceOf(AqMoneyError);
  });
});
