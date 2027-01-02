// A fiscal receipt's items, as ZenMoney's apps read them: POST /parse_qr_code/ with the QR text.
// ZenMoney's endpoint sends no CORS headers, so the browser reaches it through the app's own server
// (routes/api/receipt), which forwards the call and keeps nothing. For an AqMoney account its server asks the fiscal
// operator itself (aqmoney/source.ts).
import { z } from "zod/mini";

import { fromUnits, shareOf, toUnits } from "#/lib/money.ts";

// Numbers may come as strings; a missing price or quantity is left out rather than guessed.
const amount = z.union([
  z.number(),
  z.pipe(z.string().check(z.regex(/^-?\d+(\.\d+)?$/)), z.transform(Number)),
]);
export const receiptDetailsSchema = z.object({
  payee: z.nullish(z.string()),
  date: z.nullish(z.string()),
  items: z._default(
    z.array(
      z.object({
        name: z.string(),
        quantity: z.nullish(amount),
        price: z.nullish(amount),
        sum: amount,
      }),
    ),
    [],
  ),
});
export type ReceiptDetails = z.infer<typeof receiptDetailsSchema>;
export type ReceiptItem = ReceiptDetails["items"][number];

/**
 * Why the items could not be read: ZenMoney does not know the receipt (yet: the operator may
 * still be sending it), or the request failed.
 */
export class ReceiptUnavailableError extends Error {
  readonly reason: "not-found" | "failed";
  constructor(reason: ReceiptUnavailableError["reason"], status?: number) {
    super(`Receipt unavailable: ${reason}${status ? ` (HTTP ${status})` : ""}`);
    this.name = "ReceiptUnavailableError";
    this.reason = reason;
  }
}

/** What an operator answered, as a receipt; one without items is none. */
export function readReceipt(body: unknown): ReceiptDetails | undefined {
  const { data } = receiptDetailsSchema.safeParse(body);
  return data && data.items.length > 0 ? data : undefined;
}

export async function fetchReceipt(
  token: string,
  code: string,
  { fetch: fetchImpl = globalThis.fetch.bind(globalThis), url = "/api/receipt" } = {},
): Promise<ReceiptDetails> {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
    // above the server's own 50 s wait for ZenMoney
    signal: AbortSignal.timeout(55_000),
  }).catch(() => {
    throw new ReceiptUnavailableError("failed");
  });
  const body: unknown = await response.json().catch(() => null);
  // a 500 is not "no such receipt": ZenMoney fails many calls that way, often after ~30 s. The same
  // code may load on the next try, or never
  if ([400, 404, 422].includes(response.status)) {
    throw new ReceiptUnavailableError("not-found", response.status);
  }
  if (!response.ok) {
    throw new ReceiptUnavailableError("failed", response.status);
  }
  const parsed = receiptDetailsSchema.safeParse(body);
  if (!parsed.success) {
    throw new ReceiptUnavailableError("failed");
  }
  if (parsed.data.items.length === 0) {
    throw new ReceiptUnavailableError("not-found");
  }
  return parsed.data;
}

/** The demo's receipt: a few groceries that add up to the QR's total (`s`). */
export function demoReceipt(code: string): ReceiptDetails {
  const total = Number(new URLSearchParams(code.split("?").pop() ?? "").get("s"));
  if (!(total > 0)) {
    throw new ReceiptUnavailableError("not-found");
  }
  const units = toUnits(total);
  const lines: Array<[name: string, quantity: number, share: number]> = [
    ["Milk 3.2%, 1 l", 2, 22],
    ["Rye bread", 1, 9],
    ["Apples, kg", 1.25, 24],
    ["Coffee beans, 250 g", 1, 45],
  ];
  let left = units;
  const items = lines.map(([name, quantity, share], index) => {
    const sum = index === lines.length - 1 ? left : shareOf(units, share, 100);
    left -= sum;
    return { name, quantity, price: fromUnits(Math.round(sum / quantity)), sum: fromUnits(sum) };
  });
  // a receipt has the seller's legal name, not the shop's
  return { payee: "ТОО «Береке Маркет»", date: null, items };
}
