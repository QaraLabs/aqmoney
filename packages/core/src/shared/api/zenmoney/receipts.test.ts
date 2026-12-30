import { describe, expect, it, vi } from "vite-plus/test";

import { toUnits } from "#/lib/money.ts";

import { demoReceipt, fetchReceipt, ReceiptUnavailableError } from "./receipts.ts";

const reason = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => (error instanceof ReceiptUnavailableError ? error.reason : error),
  );

const empty = async () => Response.json({ items: [] });

const answering = (code: number) => async () => new Response("{}", { status: code });

describe("receipt items", () => {
  it("asks the server with the token and reads ZenMoney's answer", async () => {
    const fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({
        payee: "Shop",
        items: [{ name: "Milk", quantity: "2", price: 250, sum: "500.00" }],
      }),
    );
    const details = await fetchReceipt("tok", "t=1&s=500", { fetch });
    expect(details.items).toEqual([{ name: "Milk", quantity: 2, price: 250, sum: 500 }]);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe("/api/receipt");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer tok");
  });

  it("names why items are unavailable", async () => {
    expect(await reason(fetchReceipt("tok", "x", { fetch: answering(404) }))).toBe("not-found");
    expect(await reason(fetchReceipt("tok", "x", { fetch: answering(502) }))).toBe("failed");
    expect(await reason(fetchReceipt("tok", "x", { fetch: empty }))).toBe("not-found");
  });

  it("gives the demo items that add up to the receipt's total", () => {
    const { items } = demoReceipt("https://consumer.wofd.kz/?i=1&f=2&s=5320.00&t=20261203T183000");
    expect(items.reduce((sum, item) => sum + toUnits(item.sum), 0)).toBe(toUnits(5320));
  });
});
