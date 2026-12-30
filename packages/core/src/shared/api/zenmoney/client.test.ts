import { describe, expect, it } from "vite-plus/test";

import {
  createDiffClient,
  entityKey,
  InvalidResponseError,
  PartialPushError,
  splitRequest,
  ZenMoneyError,
} from "./client.ts";
import { demoDiff } from "./fixture.ts";
import type { DiffRequest } from "./schema.ts";

type Reply = { status: number; body: unknown; headers?: Record<string, string> };

function fakeFetch(replies: Array<Reply>) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const fn: typeof fetch = async (input, init) => {
    calls.push({ url: new Request(input).url, init });
    const reply = replies.shift();
    if (!reply) {
      throw new TypeError("network down");
    }
    return new Response(JSON.stringify(reply.body), {
      status: reply.status,
      headers: reply.headers ?? {},
    });
  };
  return { fn, calls };
}

function recordingSleep() {
  const waits: Array<number> = [];
  return { waits, sleep: (ms: number) => (waits.push(ms), Promise.resolve()) };
}

const pull: DiffRequest = { currentClientTimestamp: 100, serverTimestamp: 0 };
const d = demoDiff(new Date(2026, 10, 30));
const transactions = d.transaction ?? [];
const deletions = d.deletion ?? [];

describe("diff client", () => {
  it("sends the bearer token and the JSON body to /v8/diff/", async () => {
    const { fn, calls } = fakeFetch([{ status: 200, body: { serverTimestamp: 5 } }]);
    const res = await createDiffClient({ token: "t0k", fetch: fn }).diff(pull);
    expect(res.serverTimestamp).toBe(5);
    expect(calls[0]?.url).toBe("https://api.zenmoney.ru/v8/diff/");
    expect(new Headers(calls[0]?.init?.headers).get("Authorization")).toBe("Bearer t0k");
    expect(calls[0]?.init?.body).toBe(JSON.stringify(pull));
  });

  it("retries 429 honouring Retry-After, then 5xx with backoff", async () => {
    const s = recordingSleep();
    const { fn, calls } = fakeFetch([
      { status: 429, body: {}, headers: { "Retry-After": "7" } },
      { status: 503, body: {} },
      { status: 200, body: { serverTimestamp: 9 } },
    ]);
    const res = await createDiffClient({ token: "t", fetch: fn, sleep: s.sleep }).diff(pull);
    expect(res.serverTimestamp).toBe(9);
    expect(calls).toHaveLength(3);
    expect(s.waits).toEqual([7000, 3000]);
  });

  it("does not retry 400 and keeps the server's message", async () => {
    const { fn, calls } = fakeFetch([
      { status: 400, body: { error: { code: "validationError", message: "bad tag" } } },
    ]);
    const error = await createDiffClient({ token: "t", fetch: fn })
      .diff(pull)
      .catch((error_: unknown) => error_);
    expect(error).toBeInstanceOf(ZenMoneyError);
    expect(error).toMatchObject({ status: 400, message: expect.stringMatching(/bad tag/) });
    expect(calls).toHaveLength(1);
  });

  it("does not retry 401", async () => {
    const { fn, calls } = fakeFetch([{ status: 401, body: null }]);
    await expect(createDiffClient({ token: "t", fetch: fn }).diff(pull)).rejects.toMatchObject({
      status: 401,
    });
    expect(calls).toHaveLength(1);
  });

  it("gives up after the retry budget on network errors", async () => {
    const { fn, calls } = fakeFetch([]);
    const client = createDiffClient({ token: "t", fetch: fn, retries: 1, sleep: async () => {} });
    await expect(client.diff(pull)).rejects.toBeInstanceOf(TypeError);
    expect(calls).toHaveLength(2);
  });

  it("validates the response: rows keep unknown fields, a malformed row fails with its path only", async () => {
    const merchant = { ...d.merchant?.[0], futureField: 42 };
    const ok = fakeFetch([
      { status: 200, body: { serverTimestamp: 1, merchant: [merchant], somethingNew: [1] } },
    ]);
    const res = await createDiffClient({ token: "t", fetch: ok.fn }).diff(pull);
    expect(res.merchant).toEqual([merchant]);
    expect(res).not.toHaveProperty("somethingNew");

    const secret = "do-not-log-me";
    const bad = fakeFetch([
      {
        status: 200,
        body: { serverTimestamp: 1, transaction: [{ ...transactions[0], income: secret }] },
      },
    ]);
    const error = await createDiffClient({ token: "t", fetch: bad.fn })
      .diff(pull)
      .catch((error_: unknown) => error_);
    expect(error).toBeInstanceOf(InvalidResponseError);
    expect(String(error)).toMatch(/transaction\.0\.income/);
    expect(String(error)).not.toContain(secret);
  });

  it("splits a big push into chunks under the byte limit, deletions last, and merges responses", async () => {
    const request: DiffRequest = { ...pull, transaction: transactions, deletion: deletions };
    const chunks = splitRequest(request, 4000);
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks) {
      expect(new TextEncoder().encode(JSON.stringify(c)).length).toBeLessThanOrEqual(4000);
    }
    expect(chunks.flatMap((c) => c.transaction ?? [])).toEqual(transactions);
    expect(chunks.at(-1)?.deletion).toEqual(deletions);
    expect(splitRequest(pull, 10)).toHaveLength(1);
    // referenced rows go first even when the caller lists them after the rows that use them
    const ordered = splitRequest(
      { ...pull, transaction: transactions, reminderMarker: d.reminderMarker, tag: d.tag },
      4000,
    );
    const kinds = ordered.flatMap((c) =>
      (["tag", "reminderMarker", "transaction"] as const).filter((k) => c[k] !== undefined),
    );
    expect(kinds.lastIndexOf("tag")).toBeLessThan(kinds.indexOf("reminderMarker"));
    expect(kinds.lastIndexOf("reminderMarker")).toBeLessThan(kinds.indexOf("transaction"));

    const replies = chunks.map((c, i) => ({
      status: 200,
      body: { serverTimestamp: 10 + i, transaction: c.transaction ?? [] },
    }));
    const { fn, calls } = fakeFetch(replies);
    const res = await createDiffClient({ token: "t", fetch: fn, chunkBytes: 4000 }).diff(request);
    expect(calls).toHaveLength(chunks.length);
    expect(res.serverTimestamp).toBe(10 + chunks.length - 1);
    expect(res.transaction).toHaveLength(transactions.length);

    // a later chunk fails: the accepted chunks' answer and the unsent rows come with the error
    const first = chunks[0]?.transaction ?? [];
    const failing = fakeFetch([
      { status: 200, body: { serverTimestamp: 10, transaction: first } },
      { status: 400, body: {} },
    ]);
    const error = await createDiffClient({ token: "t", fetch: failing.fn, chunkBytes: 4000 })
      .diff(request)
      .catch((error_: unknown) => error_);
    expect(error).toBeInstanceOf(PartialPushError);
    if (!(error instanceof PartialPushError)) {
      return;
    }
    expect(error.response.serverTimestamp).toBe(10);
    expect(error.response.transaction).toEqual(first);
    expect([...first, ...(error.unsent.transaction ?? [])]).toEqual(transactions);
    expect(error.unsent.deletion).toEqual(deletions);
  });

  it("keys rows by id, budgets by tag and month", () => {
    expect(entityKey("transaction", { id: "x" })).toBe("x");
    expect(entityKey("budget", { tag: "t", date: "2026-11-01" })).toBe("t#2026-11-01");
    expect(entityKey("budget", { tag: null, date: "2026-11-01" })).toBe("null#2026-11-01");
  });
});
