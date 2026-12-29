// The app's only server code: the one ZenMoney call a browser cannot make itself. ZenMoney's apps
// read a fiscal receipt's items with POST /parse_qr_code/, which, unlike the sync API, sends no
// CORS headers. This forwards that call and nothing else, to that one URL. It keeps nothing: no
// storage, no logs (observability is off in alchemy.run.ts); the user's token and the receipt's QR
// text pass through and are never read beyond the checks below, or kept.
import { z } from "zod/mini";

/** Cloudflare's rate limiting binding (`receiptLimit` in worker.config.ts). */
export interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

const RECEIPT_URL = "https://api.zenmoney.ru/parse_qr_code/";
// ZenMoney asks the fiscal operator on a cache miss, which takes up to ~30 s; waiting costs no CPU
// time. The app waits a little longer (receipts.ts).
const UPSTREAM_TIMEOUT_MS = 50_000;

// A receipt QR is a short URL or query string; anything longer is not one.
const bodySchema = z.object({
  code: z.string().check(z.trim(), z.minLength(1), z.maxLength(2048)),
});

const reply = (status: number, error: string, headers: Record<string, string> = {}) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store", ...headers } });

/**
 * Only the app's own pages may spend the quota. A browser marks a request from another site with
 * `Sec-Fetch-Site` and `Origin`; the app's own call is same-origin, and a POST always has `Origin`.
 */
function isSameOrigin(request: Request): boolean {
  const site = request.headers.get("Sec-Fetch-Site");
  if (site !== null && site !== "same-origin") {
    return false;
  }
  return request.headers.get("Origin") === new URL(request.url).origin;
}

export async function relayReceipt(
  request: Request,
  { limiter, ip }: { limiter: RateLimit; ip: string },
): Promise<Response> {
  if (!isSameOrigin(request)) {
    return reply(403, "origin");
  }

  const authorization = request.headers.get("Authorization") ?? "";
  if (!/^Bearer [\w.~+/=-]{1,512}$/.test(authorization)) {
    return reply(401, "token");
  }

  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return reply(400, "code");
  }

  if (!(await limiter.limit({ key: ip })).success) {
    return reply(429, "rate-limit", { "Retry-After": "60" });
  }

  let upstream: Response;
  try {
    upstream = await fetch(RECEIPT_URL, {
      method: "POST",
      headers: {
        Authorization: authorization,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ code: body.data.code }),
      redirect: "manual",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch {
    return reply(502, "upstream");
  }
  // ZenMoney's answer as it is, status included, so the app tells "no such receipt" from a failure
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("Content-Type") ?? "application/json",
      "Cache-Control": "no-store",
    },
  });
}
