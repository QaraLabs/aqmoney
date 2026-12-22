// The AqMoney calls that are not ZenMoney's protocol: copying a ZenMoney account or a backup file into a new
// one, syncing both ways with that account afterwards, the members who share the account, and the saved setup. All answer errors as `{"error": code}`, and browsers may call
// them from the origins the server was told of (AQMONEY_WEB_ORIGINS).
import { z } from "zod/mini";

/** The server refused the call. `code` is its error code ("unknown" when the body had none). */
export class AqMoneyError extends Error {
  readonly status: number;
  readonly code: string;
  /** unknown_instrument: the currency codes the server does not have. */
  readonly codes: readonly string[];
  /** invalid_zenmoney_data: which object and property the server refused (never an amount). */
  readonly detail: string | undefined;
  /** sign_up_refused: why, as better-auth's code, such as USER_ALREADY_EXISTS. */
  readonly reason: string | undefined;
  constructor(status: number, body: unknown) {
    const parsed = errorSchema.safeParse(body).data;
    super(`AqMoney answered HTTP ${status}${parsed ? `: ${parsed.error}` : ""}`);
    this.name = "AqMoneyError";
    this.status = status;
    this.code = parsed?.error ?? "unknown";
    this.codes = parsed?.codes ?? [];
    this.detail = parsed?.message;
    this.reason = parsed?.code;
  }
}

const errorSchema = z.object({
  error: z.string(),
  /** sign_up_refused: better-auth's code. */
  code: z.optional(z.string()),
  codes: z.optional(z.array(z.string())),
  message: z.optional(z.string()),
});

export async function call(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  url: string,
  body: unknown,
  {
    fetch: fetchFn = globalThis.fetch.bind(globalThis),
    accessToken,
    timeoutMs = 30_000,
  }: CallOptions,
): Promise<unknown> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
  const response = await fetchFn(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  // 204: done, with nothing to say
  if (response.ok && response.status === 204) return null;
  const answer: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new AqMoneyError(response.status, answer);
  return answer;
}

const post = (url: string, body: unknown, options: CallOptions) => call("POST", url, body, options);

export interface CallOptions {
  fetch?: typeof fetch;
  accessToken?: string;
  timeoutMs?: number;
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

/**
 * POST /v1/import/backup: the server writes a backup file (`lib/backup-file.ts`) into the signed-in account, which must
 * be new. Errors: 400 invalid_backup, 409 account_not_empty, 422 unknown_instrument or invalid_backup_data (with a
 * message), 413 invalid_request for a file the server will not read, 401 when the AqMoney access token is not accepted.
 */
export async function importBackup(
  server: string,
  file: unknown,
  options: Pick<CallOptions, "fetch" | "accessToken">,
): Promise<ImportSummary> {
  const answer = await post(`${server}/v1/import/backup`, file, { ...options, timeoutMs: 180_000 });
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

const memberSchema = z.object({
  id: z.int(),
  name: z.string(),
  email: z.string(),
  /** The main user, who adds and removes the others. */
  main: z.boolean(),
});
export type Member = z.infer<typeof memberSchema>;
const membersSchema = z.object({
  /** The signed-in user's id. */
  user: z.int(),
  /** The main user first. */
  members: z.array(memberSchema),
});
export type Members = z.infer<typeof membersSchema>;

/** What becomes of a removed member's personal accounts: made general, given to the main user, or archived. */
export type MemberAccounts = "general" | "main" | "archive";

/**
 * The members who share one AqMoney account (docs/internals/shared-access.md). Every call goes through `options.fetch`,
 * which signs it. Only the main user may add, re-password or remove: a member gets 403 main_user_only. Errors: 400
 * sign_up_refused (with better-auth's `code`, such as PASSWORD_TOO_SHORT), 400 password_refused, 404 not_found.
 */
export function membersApi(server: string, options: Pick<CallOptions, "fetch">) {
  return {
    list: async (): Promise<Members> => {
      const parsed = membersSchema.safeParse(
        await call("GET", `${server}/v1/members`, undefined, options),
      );
      if (!parsed.success) throw new AqMoneyError(502, null);
      return parsed.data;
    },
    add: async (member: { email: string; name: string; password: string }): Promise<void> => {
      await post(`${server}/v1/members`, member, options);
    },
    setPassword: async (id: number, password: string): Promise<void> => {
      await post(`${server}/v1/members/${id}/password`, { password }, options);
    },
    remove: async (id: number, accounts: MemberAccounts): Promise<void> => {
      await call("DELETE", `${server}/v1/members/${id}`, { accounts }, options);
    },
  };
}
export type MembersApi = ReturnType<typeof membersApi>;

const setupSchema = z.object({
  /** Where the app keeps the data: ZenMoney, or the server that keeps this. */
  backend: z.enum(["zenmoney", "aqmoney"]),
  zenmoneyToken: z.string().check(z.minLength(1)),
});
export type SavedSetup = z.infer<typeof setupSchema>;

/**
 * What the reader keeps on an AqMoney server for their other devices: the ZenMoney token, encrypted there
 * (/v1/setup), and the app's settings (/v1/preferences). The server takes these calls from the app's own OAuth
 * tokens only. Every call goes through `options.fetch` or carries `options.accessToken`.
 */
export function setupApi(server: string, options: Pick<CallOptions, "fetch" | "accessToken">) {
  const url = `${server}/v1/setup`;
  return {
    read: async (): Promise<SavedSetup | null> => {
      const parsed = z
        .object({ setup: z.nullable(setupSchema) })
        .safeParse(await call("GET", url, undefined, options));
      if (!parsed.success) throw new AqMoneyError(502, null);
      return parsed.data.setup;
    },
    save: async (setup: SavedSetup): Promise<void> => {
      await call("PUT", url, setup, options);
    },
    forget: async (): Promise<void> => {
      await call("DELETE", url, undefined, options);
    },
    preferences: async (): Promise<Record<string, string>> => {
      const parsed = z
        .object({ preferences: z.record(z.string(), z.string()) })
        .safeParse(await call("GET", `${server}/v1/preferences`, undefined, options));
      if (!parsed.success) throw new AqMoneyError(502, null);
      return parsed.data.preferences;
    },
    savePreferences: async (values: Record<string, string>): Promise<void> => {
      await call("PUT", `${server}/v1/preferences`, values, options);
    },
  };
}
export type SetupApi = ReturnType<typeof setupApi>;
