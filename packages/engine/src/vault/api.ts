// The server's side of an account, as an app speaks to it: who the login is, its sealed keyring and records, and the
// vault's entries. The account key itself never leaves the device; what is sent is derived from it.
import { sha256 } from "@noble/hashes/sha2.js";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { fromFrames, toFrames } from "./frames.ts";
import { fromBase64, toBase64, utf8 } from "./primitives.ts";
import type { Bytes } from "./primitives.ts";
import { derive, openJson, sealJson } from "./seal.ts";
import type { Entry, Store, VaultKey } from "./Vault.ts";

/** The server refused. `code` is its word for why ("unknown" when it gave none). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(`The server answered ${status}: ${code}`);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

/** What a login's keyring holds. */
export interface Keyring extends VaultKey {
  readonly vault: string;
  /** Shared with the owner alone since the invitation: opens the keys they hand over later. */
  readonly link?: Bytes;
}

export interface Account {
  /** The number the account's documents know this person by. */
  readonly member: number;
  readonly owner: boolean;
  readonly epoch: number;
  /** Everyone who has a login here. */
  readonly members: ReadonlyArray<number>;
}

/** A change of keys; see the server's Vaults.Rekey. */
export interface Rekey {
  readonly keyring: Keyring;
  /** The new account key, and what the login keeps, to be sealed by it. */
  readonly login?: { readonly key: Bytes; readonly records: ReadonlyMap<string, unknown> };
  /** The account as a full copy under the keyring's key, which is handed over to those who stay. */
  readonly epoch?: { readonly copy: Entry; readonly links: ReadonlyMap<number, Bytes> };
}

const reading = <T, E>(schema: Schema.Codec<T, E>) => {
  const decode = Schema.decodeUnknownOption(schema);
  return (value: unknown): T | undefined => Option.getOrUndefined(decode(value));
};
const readRefusal = reading(
  Schema.Struct({ error: Schema.String.pipe(Schema.check(Schema.isPattern(/^[a-z_]{1,40}$/))) }),
);
const readKeyring = reading(
  Schema.Struct({
    vault: Schema.String,
    epoch: Schema.Number,
    key: Schema.String,
    link: Schema.optionalKey(Schema.String),
  }),
);
const readHandover = reading(Schema.Struct({ key: Schema.String }));
const readAccount = reading(
  Schema.Struct({
    member: Schema.Number,
    owner: Schema.Boolean,
    epoch: Schema.Number,
    members: Schema.Array(Schema.Number),
    keyring: Schema.String,
    handover: Schema.NullOr(Schema.String),
  }),
);
const readHead = reading(
  Schema.Struct({ head: Schema.Number, epoch: Schema.Number, now: Schema.Number }),
);
const readEntry = reading(
  Schema.Struct({
    seq: Schema.Number,
    epoch: Schema.Number,
    copy: Schema.Boolean,
    prev: Schema.String,
  }),
);
const readRecord = reading(Schema.Struct({ version: Schema.Number, data: Schema.String }));

/** An account made with an email and a password, as the server could read it. */
const Moved = Schema.Struct({
  member: Schema.Number,
  change: Schema.Struct({
    put: Schema.Array(
      Schema.Tuple([Schema.String, Schema.String, Schema.Record(Schema.String, Schema.Unknown)]),
    ),
    remove: Schema.Array(Schema.Tuple([Schema.String, Schema.String])),
    tombstones: Schema.Array(
      Schema.Struct({ object: Schema.String, id: Schema.String, stamp: Schema.Number }),
    ),
  }),
  settings: Schema.Record(Schema.String, Schema.String),
  setup: Schema.NullOr(Schema.Struct({ backend: Schema.String, zenmoneyToken: Schema.String })),
  /** Names this state of the account: only what was taken out may be deleted. */
  state: Schema.String,
});
export type Moved = typeof Moved.Type;
const readMoved = reading(Moved);

/** Another device was first. */
export const isBehind = (error: unknown): boolean =>
  error instanceof ApiError && error.code === "behind";

/** An answer of another shape: not our server, or a newer one. */
const unexpected = () => new ApiError(502, "unexpected_answer");

type JsonValue = string | number | Readonly<Record<string, string>>;

const SHORT = 30_000;
/** An account of any size over a slow line. */
const LONG = 180_000;

const binary = "application/octet-stream";

/** How often the owner may hand over another key while one is taken. */
const MAX_TRIES = 4;

export interface ApiOptions {
  readonly fetch?: typeof fetch;
}

/** The login an account key makes. */
function loginOf(key: Bytes) {
  const secret = toBase64(derive(key, "account auth"));
  return {
    id: toBase64(derive(key, "account id", 16)),
    secret,
    /** What the server keeps of the secret. */
    digest: toBase64(sha256(utf8(secret))),
    keyring: derive(key, "keyring"),
    records: derive(key, "records"),
  };
}

const sealKeyring = (by: Bytes, member: number, { epoch, key, link, vault }: Keyring) =>
  sealJson(by, { vault, epoch, key: toBase64(key), ...(link && { link: toBase64(link) }) }, [
    "keyring",
    member,
  ]);

async function openKeyring(by: Bytes, member: number, sealed: string): Promise<Keyring> {
  const { link, key, ...rest } = await openJson(
    by,
    fromBase64(sealed),
    ["keyring", member],
    readKeyring,
  );
  return {
    ...rest,
    key: fromBase64(key),
    ...(link !== undefined && { link: fromBase64(link) }),
  };
}

const sealHandover = (link: Bytes, vault: string, member: number, { epoch, key }: VaultKey) =>
  sealJson(derive(link, "handover"), { key: toBase64(key) }, ["handover", vault, member, epoch]);

async function openHandover(
  link: Bytes,
  vault: string,
  member: number,
  epoch: number,
  sealed: string,
): Promise<VaultKey> {
  const { key } = await openJson(
    derive(link, "handover"),
    fromBase64(sealed),
    ["handover", vault, member, epoch],
    readHandover,
  );
  return { epoch, key: fromBase64(key) };
}

/** The email and password of an account from before accounts had keys. */
export interface OldCredentials {
  readonly email: string;
  readonly password: string;
}

async function ok(response: Response): Promise<Response> {
  if (!response.ok) {
    const refusal = readRefusal(await response.json().catch(() => null));
    throw new ApiError(response.status, refusal?.error ?? "unknown");
  }
  return response;
}

const oldAccount = (
  server: string,
  method: string,
  credentials: OldCredentials & { readonly state?: string },
) =>
  globalThis
    .fetch(`${server}/v1/move`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(credentials),
      signal: AbortSignal.timeout(LONG),
    })
    .then(ok);

/** Everything the server has about an old account. */
export async function readOldAccount(server: string, credentials: OldCredentials): Promise<Moved> {
  const moved = readMoved(await (await oldAccount(server, "POST", credentials)).json());
  if (moved === undefined) {
    throw unexpected();
  }
  return moved;
}

/** Deletes an old account from the server, for good. Throws `behind` when it changed since `state` was read. */
export async function removeOldAccount(
  server: string,
  credentials: OldCredentials,
  state: string,
): Promise<void> {
  await oldAccount(server, "DELETE", { ...credentials, state });
}

/** A difference between two clocks this small is the time the answer took. */
const SAME_TIME = 5000;

export class Api {
  readonly server: string;
  /** How far the server's clock is ahead of this device's, in milliseconds. */
  ahead = 0;
  private readonly login;
  private readonly fetch: typeof fetch;

  constructor(server: string, accountKey: Bytes, options: ApiOptions = {}) {
    this.server = server;
    this.login = loginOf(accountKey);
    this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  private async send(
    method: string,
    path: string,
    {
      body,
      type = binary,
      timeout = SHORT,
    }: { body?: Bytes | string; type?: string; timeout?: number } = {},
  ): Promise<Response> {
    return ok(
      await this.fetch(`${this.server}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.login.id}.${this.login.secret}`,
          ...(body !== undefined && { "Content-Type": type }),
        },
        ...(body !== undefined && { body }),
        signal: AbortSignal.timeout(timeout),
      }),
    );
  }

  private sendJson(method: string, path: string, value: Readonly<Record<string, JsonValue>>) {
    return this.send(method, path, { body: JSON.stringify(value), type: "application/json" });
  }

  /** Makes the account: an empty vault this login owns. */
  async create(member: number, keyring: Keyring): Promise<void> {
    await this.sendJson("POST", "/v1/accounts", {
      vault: keyring.vault,
      member,
      login: { id: this.login.id, secret: this.login.digest },
      keyring: toBase64(await sealKeyring(this.login.keyring, member, keyring)),
    });
  }

  /** The login's place in the account, and the account's key. Takes a key the owner handed over. */
  async open(): Promise<Account & { readonly keyring: Keyring }> {
    for (let tries = 1; ; tries++) {
      try {
        return await this.openOnce();
      } catch (error) {
        // The owner handed over the next one while this one was taken.
        if (tries === MAX_TRIES || !isBehind(error)) {
          throw error;
        }
      }
    }
  }

  private async openOnce(): Promise<Account & { readonly keyring: Keyring }> {
    const response = await this.send("GET", "/v1/account");
    const answer = readAccount(await response.json());
    if (answer === undefined) {
      throw unexpected();
    }
    const { handover, keyring: sealed, ...account } = answer;
    const { epoch, member } = account;
    const keyring = await openKeyring(this.login.keyring, member, sealed);
    if (keyring.epoch === epoch || keyring.link === undefined || handover === null) {
      return { ...account, keyring };
    }
    const next = {
      ...keyring,
      ...(await openHandover(keyring.link, keyring.vault, member, epoch, handover)),
    };
    await this.rekey(member, { keyring: next });
    return { ...account, keyring: next };
  }

  /** Throws `behind` when the keyring is not of the account's epoch, or the copy not its next entry. */
  async rekey(member: number, { epoch, keyring, login }: Rekey): Promise<void> {
    const next = login === undefined ? this.login : loginOf(login.key);
    const handovers: Record<string, string> = {};
    for (const [other, link] of epoch?.links ?? []) {
      handovers[other] = toBase64(await sealHandover(link, keyring.vault, other, keyring));
    }
    const records: Record<string, string> = {};
    for (const [name, value] of login?.records ?? []) {
      records[name] = toBase64(await sealJson(next.records, value, ["record", name]));
    }
    const { data, ...entry } = epoch?.copy ?? { data: new Uint8Array(0) };
    await this.send("PUT", "/v1/account", {
      body: toFrames([
        {
          header: {
            epoch: keyring.epoch,
            keyring: toBase64(await sealKeyring(next.keyring, member, keyring)),
            ...(login && {
              login: { id: next.id, secret: next.digest },
              records,
            }),
            ...(epoch && { entry, handovers }),
          },
          data,
        },
      ]),
      timeout: LONG,
    });
  }

  /** Makes a login for someone else, out of an account key their app will replace with its own. */
  async invite(member: number, invitation: Bytes, keyring: Keyring): Promise<void> {
    const theirs = loginOf(invitation);
    const link = invitationLink(invitation);
    await this.sendJson("POST", "/v1/logins", {
      member,
      login: { id: theirs.id, secret: theirs.digest },
      keyring: toBase64(await sealKeyring(theirs.keyring, member, { ...keyring, link })),
    });
  }

  /** Deletes the login; an owner's takes the whole account with it. */
  async remove(): Promise<void> {
    await this.send("DELETE", "/v1/account");
  }

  readonly store: Store = {
    read: async (after) => {
      const response = await this.send("GET", `/v1/vault?after=${after}`, { timeout: LONG });
      const frames = fromFrames(new Uint8Array(await response.arrayBuffer()));
      const [first, ...rest] = frames ?? [];
      const head = readHead(first?.header);
      const entries = rest.map(({ data, header }) => {
        const entry = readEntry(header);
        if (entry === undefined) {
          throw unexpected();
        }
        return { ...entry, data };
      });
      if (head === undefined) {
        throw unexpected();
      }
      const ahead = head.now - Date.now();
      this.ahead = Math.abs(ahead) < SAME_TIME ? 0 : ahead;
      return { head: head.head, epoch: head.epoch, entries };
    },
    append: async ({ data, ...header }) => {
      try {
        await this.send("POST", "/v1/vault", { body: toFrames([{ header, data }]), timeout: LONG });
        return true;
      } catch (error) {
        if (isBehind(error)) {
          return false;
        }
        throw error;
      }
    },
  };

  /** What the login keeps under a name, as `read` makes of it; version 0 and no value for nothing. */
  async record<T>(
    name: string,
    read: (value: unknown) => T | undefined,
  ): Promise<{ readonly version: number; readonly value: T | undefined }> {
    let response: Response;
    try {
      response = await this.send("GET", `/v1/records/${name}`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return { version: 0, value: undefined };
      }
      throw error;
    }
    const answer = readRecord(await response.json());
    if (answer === undefined) {
      throw unexpected();
    }
    const sealed = fromBase64(answer.data);
    return {
      version: answer.version,
      value: await openJson(this.login.records, sealed, ["record", name], read),
    };
  }

  /** Writes over the version that was read; throws `behind` when another device wrote since. */
  async saveRecord(name: string, version: number, value: unknown): Promise<void> {
    const data = toBase64(await sealJson(this.login.records, value, ["record", name]));
    await this.sendJson("PUT", `/v1/records/${name}`, { version, data });
  }

  async removeRecord(name: string): Promise<void> {
    await this.send("DELETE", `/v1/records/${name}`);
  }

  /** The currencies and countries, unless they are still those of `etag`. Asked without the login. */
  async dictionary(
    etag: string | undefined,
  ): Promise<{ readonly etag: string; readonly rows: unknown } | undefined> {
    const response = await this.fetch(`${this.server}/v1/dictionary`, {
      headers: etag === undefined ? {} : { "If-None-Match": etag },
      signal: AbortSignal.timeout(SHORT),
    });
    if (response.status === 304) {
      return undefined;
    }
    if (!response.ok) {
      throw new ApiError(response.status, "unknown");
    }
    const next = response.headers.get("ETag") ?? "";
    return next !== "" && next === etag ? undefined : { etag: next, rows: await response.json() };
  }

  /** What the fiscal operator says of a receipt's QR code, as `read` makes of it. */
  async receipt<T>(code: string, read: (value: unknown) => T | undefined): Promise<T> {
    const receipt = read(await (await this.sendJson("POST", "/v1/receipts", { code })).json());
    if (receipt === undefined) {
      throw unexpected();
    }
    return receipt;
  }
}

/** What the owner and the one they invited both know, and the server does not. */
export const invitationLink = (invitation: Bytes): Bytes => derive(invitation, "link");
