// Browser client for POST /v8/diff/. API: https://github.com/zenmoney/ZenPlugins/wiki/ZenMoney-API
// The browser talks to the server directly: ZenMoney, or an AqMoney server, which speaks the same protocol. Sync never
// passes through the app's own worker.
import { apiErrorBodySchema, diffResponseSchema } from "./schema.ts";
import type { DiffPayload, DiffRequest, DiffResponse, PayloadKey, Entities } from "./schema.ts";

export const ZENMONEY_BASE_URL = "https://api.zenmoney.ru";

export interface DiffClientOptions {
  /** Absent: the injected `fetch` signs the requests (an AqMoney server's rotating tokens). */
  token?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  /** Per request, including a full sync. */
  timeoutMs?: number;
  /** Extra attempts on network errors, timeouts, 429 and 5xx. */
  retries?: number;
  /** Max JSON bytes per pushed chunk. */
  chunkBytes?: number;
  /** Injected in tests. */
  sleep?: (ms: number) => Promise<void>;
}

export interface DiffClient {
  /** Pull (no entity arrays) or push. Large pushes are split; the merged response ends with the last chunk's cursor. */
  diff(request: DiffRequest): Promise<DiffResponse>;
}

/** HTTP failure of a diff. 401 means the token is wrong or revoked. */
export class ZenMoneyError extends Error {
  readonly status: number;
  constructor(status: number, body: unknown) {
    const parsed = apiErrorBodySchema.safeParse(body);
    const message = parsed.success ? parsed.data.error.message : undefined;
    super(`ZenMoney diff failed: HTTP ${status}${message ? `: ${message}` : ""}`);
    this.name = "ZenMoneyError";
    this.status = status;
  }
}

/** HTTP 200 with a body that is not a diff. Carries the failing paths only, never the data. */
export class InvalidResponseError extends Error {
  constructor(paths: Array<string>) {
    super(`ZenMoney sent an unexpected response at ${paths.slice(0, 5).join(", ")}`);
    this.name = "InvalidResponseError";
  }
}

/** A split push failed after some chunks were accepted: `response` merges their answers, `unsent` holds the rest. */
export class PartialPushError extends Error {
  readonly response: DiffResponse;
  readonly unsent: DiffPayload;
  constructor(response: DiffResponse, unsent: DiffPayload, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = "PartialPushError";
    this.response = response;
    this.unsent = unsent;
  }
}

const sleepMs = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
const BACKOFF_MS = [1000, 3000, 10_000];

/** Concatenates the entity arrays of several payloads (requests or responses); cursors are left out. */
function mergePayloads(payloads: Array<DiffPayload>): DiffPayload {
  const merged: DiffPayload = {};
  for (const payload of payloads) {
    for (const key of PAYLOAD_KEYS) {
      appendRows(merged, payload, key);
    }
  }
  return merged;
}

/** A payload seen through one generic key, so reads and writes of `payload[key]` keep the row type of `K`. */
type Slice<K extends PayloadKey> = { [P in K]?: Array<Entities[P]> };

function appendRows<K extends PayloadKey>(target: Slice<K>, source: Slice<K>, key: K): void {
  const rows: Array<Entities[K]> | undefined = source[key];
  if (!rows) {
    return;
  }
  const existing: Array<Entities[K]> | undefined = target[key];
  target[key] = existing ? [...existing, ...rows] : [...rows];
}

/**
 * Referenced objects first, so a chunk never points at a row that only a later chunk creates. Deletions go last, so
 * new rows land before tombstones.
 */
const PAYLOAD_KEYS = [
  "instrument",
  "country",
  "company",
  "user",
  "account",
  "tag",
  "merchant",
  "reminder",
  "reminderMarker",
  "transaction",
  "budget",
  "deletion",
] as const satisfies ReadonlyArray<PayloadKey>;

export function createDiffClient(options: DiffClientOptions): DiffClient {
  const {
    token,
    baseUrl = ZENMONEY_BASE_URL,
    fetch: fetchFn = globalThis.fetch.bind(globalThis),
    timeoutMs = 60_000,
    retries = 2,
    chunkBytes = 900_000,
    sleep = sleepMs,
  } = options;
  const url = `${baseUrl.replace(/\/$/, "")}/v8/diff/`;

  async function send(body: DiffRequest): Promise<DiffResponse> {
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await fetchFn(url, {
          method: "POST",
          headers: token
            ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
            : { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        if (attempt >= retries) {
          throw error;
        }
        await sleep(BACKOFF_MS[attempt] ?? 10_000);
        continue;
      }
      if (res.ok) {
        const parsed = diffResponseSchema.safeParse(await res.json());
        if (!parsed.success) {
          throw new InvalidResponseError(parsed.error.issues.map((issue) => issue.path.join(".")));
        }
        return parsed.data;
      }
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt >= retries) {
        throw new ZenMoneyError(res.status, await res.json().catch(() => null));
      }
      const retryAfter = Number(res.headers.get("Retry-After"));
      await sleep(
        retryAfter > 0 ? Math.min(retryAfter, 120) * 1000 : (BACKOFF_MS[attempt] ?? 10_000),
      );
    }
  }

  return {
    async diff(request) {
      const chunks = splitRequest(request, chunkBytes);
      if (chunks.length === 1) {
        return send(request);
      }
      const answers: Array<DiffPayload> = [];
      let serverTimestamp = request.serverTimestamp;
      // Every chunk reads from the original cursor, so the last response already covers the earlier ones;
      // concatenating is still safe because applying a diff is idempotent and later rows win.
      for (const [i, chunk] of chunks.entries()) {
        let res: DiffResponse;
        try {
          res = await send(chunk);
        } catch (error) {
          if (i === 0) {
            throw error;
          }
          throw new PartialPushError(
            { ...mergePayloads(answers), serverTimestamp },
            mergePayloads(chunks.slice(i)),
            error,
          );
        }
        serverTimestamp = res.serverTimestamp;
        answers.push(res);
      }
      return { ...mergePayloads(answers), serverTimestamp };
    },
  };
}

const byteLength = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

/** Packs entity rows into requests of at most `maxBytes`, in dependency order. */
export function splitRequest(request: DiffRequest, maxBytes: number): Array<DiffRequest> {
  const { currentClientTimestamp, serverTimestamp, forceFetch } = request;
  const base: DiffRequest = forceFetch
    ? { currentClientTimestamp, serverTimestamp, forceFetch }
    : { currentClientTimestamp, serverTimestamp };
  const hasRows = PAYLOAD_KEYS.some((key) => (request[key]?.length ?? 0) > 0);
  if (!hasRows || byteLength(request) <= maxBytes) {
    return [request];
  }

  const chunks: Array<DiffRequest> = [];
  let chunk: DiffRequest = { ...base };
  let size = byteLength(base);
  let empty = true;
  for (const key of PAYLOAD_KEYS) {
    const rows = request[key];
    if (!rows) {
      continue;
    }
    for (const index of rows.keys()) {
      const rowSize = byteLength(rows[index]) + key.length + 4;
      if (size + rowSize > maxBytes && !empty) {
        chunks.push(chunk);
        chunk = { ...base };
        size = byteLength(base);
      }
      moveRow(chunk, request, key, index);
      empty = false;
      size += rowSize;
    }
  }
  chunks.push(chunk);
  return chunks;
}

function moveRow<K extends PayloadKey>(
  target: Slice<K>,
  source: Slice<K>,
  key: K,
  index: number,
): void {
  const row = source[key]?.[index];
  if (row === undefined) {
    return;
  }
  const existing = target[key];
  if (existing) {
    existing.push(row);
  } else {
    target[key] = [row];
  }
}

/** Identity of a row: `id`, or `tag#date` for budgets (they have no id). */
export function entityKey(
  object: string,
  row: { readonly id?: unknown; readonly tag?: unknown; readonly date?: unknown },
): string {
  if (object !== "budget") {
    return String(row.id);
  }
  return `${typeof row.tag === "string" ? row.tag : "null"}#${String(row.date)}`;
}
