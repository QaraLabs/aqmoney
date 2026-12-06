// The AqMoney calls that are not ZenMoney's protocol: creating an account, copying a ZenMoney account into a new
// one, and syncing both ways with that account afterwards. All answer errors as `{"error": code}` with CORS open, so the browser calls them directly.
import { z } from "zod/mini";

/** The server refused the call. `code` is its error code ("unknown" when the body had none). */
export class AqMoneyError extends Error {
  readonly status: number;
  readonly code: string;
  /** unknown_instrument: the currency codes the server does not have. */
  readonly codes: readonly string[];
  /** invalid_zenmoney_data: which object and property the server refused (never an amount). */
  readonly detail: string | undefined;
  constructor(status: number, body: unknown) {
    const parsed = errorSchema.safeParse(body).data;
    super(`AqMoney answered HTTP ${status}${parsed ? `: ${parsed.error}` : ""}`);
    this.name = "AqMoneyError";
    this.status = status;
    this.code = parsed?.error ?? "unknown";
    this.codes = parsed?.codes ?? [];
    this.detail = parsed?.message;
  }
}

const errorSchema = z.object({
  error: z.string(),
  codes: z.optional(z.array(z.string())),
  message: z.optional(z.string()),
});

/** Currencies offered for a new account's main currency; ISO 4217 codes the server knows. */
export const SIGNUP_CURRENCIES = [
  "KZT",
  "RUB",
  "USD",
  "EUR",
  "UZS",
  "KGS",
  "BYN",
  "UAH",
  "GEL",
  "AMD",
  "AZN",
  "TRY",
  "CNY",
  "GBP",
] as const;

async function post(
  url: string,
  body: unknown,
  {
    fetch: fetchFn = globalThis.fetch.bind(globalThis),
    accessToken,
    timeoutMs = 30_000,
  }: CallOptions,
): Promise<unknown> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
  const response = await fetchFn(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const answer: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new AqMoneyError(response.status, answer);
  return answer;
}

interface CallOptions {
  fetch?: typeof fetch;
  accessToken?: string;
  timeoutMs?: number;
}

/**
 * POST /v1/signup. Errors: 409 login_taken, 400 unknown_currency or invalid_request, 403 signup_disabled (the
 * server's default: it creates accounts only when its operator allows it).
 */
export async function signUp(
  server: string,
  input: { login: string; password: string; currency: string },
  options: Pick<CallOptions, "fetch"> = {},
): Promise<{ login: string }> {
  const answer = await post(`${server}/v1/signup`, input, options);
  const parsed = z.object({ login: z.string() }).safeParse(answer);
  if (!parsed.success) throw new AqMoneyError(502, null);
  return parsed.data;
}

const count = z.int().check(z.nonnegative());
const importSchema = z.object({
  imported: z.object({
    account: count,
    tag: count,
    merchant: count,
    reminder: count,
    reminderMarker: count,
    transaction: count,
    budget: count,
  }),
});
export type ImportSummary = z.infer<typeof importSchema>["imported"];

/**
 * POST /v1/import/zenmoney: the server reads the ZenMoney account behind `zenmoneyToken` (this one request; it keeps
 * neither the token nor a log of it) and copies it into the signed-in account, which must be new. Errors: 409
 * account_not_empty, 422 zenmoney_token_rejected, unknown_instrument or invalid_zenmoney_data, 413
 * zenmoney_account_too_large, 502 zenmoney_unavailable, 401 when the AqMoney access token is not accepted.
 */
export async function importZenMoney(
  server: string,
  accessToken: string,
  zenmoneyToken: string,
  options: Pick<CallOptions, "fetch"> = {},
): Promise<ImportSummary> {
  // the server downloads the whole ZenMoney account first, with two minutes for that alone
  const answer = await post(
    `${server}/v1/import/zenmoney`,
    { token: zenmoneyToken },
    { ...options, accessToken, timeoutMs: 180_000 },
  );
  const parsed = importSchema.safeParse(answer);
  if (!parsed.success) throw new AqMoneyError(502, null);
  return parsed.data.imported;
}

const counts = z.object({
  account: count,
  tag: count,
  merchant: count,
  reminder: count,
  reminderMarker: count,
  transaction: count,
  deletion: count,
});
export type SyncCounts = z.infer<typeof counts>;
const syncSchema = z.object({
  dryRun: z.boolean(),
  /** Changes written into the AqMoney account from ZenMoney. */
  pulled: counts,
  /** Changes sent to ZenMoney. */
  pushed: counts,
  /** Objects left out: a currency or account the other side lacks. */
  skipped: count,
});
export type ZenMoneySyncReport = z.infer<typeof syncSchema>;

/**
 * POST /v1/sync/zenmoney: two-way sync with the ZenMoney account this one was copied from. `zenmoneyToken` is used for
 * this request only. With `dryRun` nothing is written anywhere and the report says what a real run would do. The
 * request goes through `options.fetch`, which signs it with the AqMoney access token and refreshes it. Errors: 409
 * not_linked, 422 zenmoney_token_rejected, zenmoney_rejected or invalid_zenmoney_data (both with a message), 413
 * zenmoney_account_too_large, 502 zenmoney_unavailable, 401 when the AqMoney sign-in is not accepted.
 */
export async function syncZenMoney(
  server: string,
  zenmoneyToken: string,
  dryRun: boolean,
  options: Pick<CallOptions, "fetch">,
): Promise<ZenMoneySyncReport> {
  // the server downloads the ZenMoney account first, as an import does
  const answer = await post(
    `${server}/v1/sync/zenmoney`,
    { token: zenmoneyToken, dryRun },
    { ...options, timeoutMs: 180_000 },
  );
  const parsed = syncSchema.safeParse(answer);
  if (!parsed.success) throw new AqMoneyError(502, null);
  return parsed.data;
}
