// The server's side of an account, as an app speaks to it: who the login is, its sealed keyring and records, and the
// vault's entries. The account key itself never leaves the device; what is sent is derived from it.
import { sha256 } from "@noble/hashes/sha2.js";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { fromFrames, toFrames } from "./frames.ts";
import { fromBase64, toBase64, utf8 } from "./primitives.ts";
import type { Bytes } from "./primitives.ts";
import { derive, open, openJson, seal, sealJson } from "./seal.ts";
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
  /** The owner's side of it: each member's link. Nobody else may have them, a member who was removed least of all. */
  readonly links?: ReadonlyMap<number, Bytes>;
  /** The account key is the one the owner made and knows: the invited one's app has yet to put its own in place. */
  readonly invited?: boolean;
}

export interface Account {
  /** The number the account's documents know this person by. */
  readonly member: number;
  readonly owner: boolean;
  readonly epoch: number;
  /** Everyone who has a login here. */
  readonly members: ReadonlyArray<number>;
  /** The digest of the login's sealed keyring: the next one names it, so that two devices do not undo each other. */
  readonly sealed: string;
}

/** What a login keeps under a name, and the version it was read at. */
export interface KeptRecord {
  readonly version: number;
  readonly value: unknown;
}

/** A change of keys; see the server's Vaults.Rekey. */
export interface Rekey {
  readonly keyring: Keyring;
  /** `Account.sealed` of the keyring this one was made from. */
  readonly replaces: string;
  /** The new account key, and all that the login keeps, to be sealed by it. */
  readonly login?: { readonly key: Bytes; readonly records: ReadonlyMap<string, KeptRecord> };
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
    links: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
    invited: Schema.optionalKey(Schema.Boolean),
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
const readPasskeys = reading(
  Schema.Struct({
    passkeys: Schema.Array(Schema.Struct({ id: Schema.String, about: Schema.String })),
  }),
);
const readPasskey = reading(Schema.Struct({ key: Schema.String }));

/** An account made with an email and a password, as the server could read it. */
const Moved = Schema.Struct({
  member: Schema.Number,
  /** How many people it is shared with, whose logins end with it. */
  members: Schema.Number,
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

/** How often in a row another device may come first. */
const MAX_TRIES = 8;

/** Does `work` again, from what it reads, while another device comes first. */
export async function untilFirst<T>(work: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await work();
    } catch (error) {
      if (!isBehind(error) || tries === MAX_TRIES) {
        throw error;
      }
    }
  }
}

/** An answer of another shape: not our server, or a newer one. */
const unexpected = () => new ApiError(502, "unexpected_answer");

type JsonValue = string | number | Readonly<Record<string, string | number>>;

const SHORT = 30_000;
/** An account of any size over a slow line. */
const LONG = 180_000;

const binary = "application/octet-stream";

export interface ApiOptions {
  readonly fetch?: typeof fetch;
}

const digest = (bytes: Bytes) => toBase64(sha256(bytes));

/** What signs requests to the server, out of the key of an account or the secret of a passkey. */
function signer(key: Bytes, of: "account" | "passkey") {
  const id = toBase64(derive(key, `${of} id`, 16));
  const secret = toBase64(derive(key, `${of} auth`));
  return {
    id,
    authorization: `Bearer ${id}.${secret}`,
    /** What the server keeps of the secret. */
    digest: toBase64(sha256(utf8(secret))),
  };
}

/** The login an account key makes. */
const loginOf = (key: Bytes) => ({
  ...signer(key, "account"),
  keyring: derive(key, "keyring"),
  records: derive(key, "records"),
});

/** What a server knows the login of an account key by. */
export const loginId = (key: Bytes): string => signer(key, "account").id;

/** What the secret of a passkey makes: access to one sealed account key, and what opens that. */
const passkeyOf = (secret: Bytes) => ({
  ...signer(secret, "passkey"),
  key: derive(secret, "passkey"),
});

/** A keyring as plain JSON, which an app may keep only sealed. */
export const fromKeyring = ({ key, link, links, ...rest }: Keyring) => ({
  ...rest,
  key: toBase64(key),
  ...(link && { link: toBase64(link) }),
  ...(links && {
    links: Object.fromEntries([...links].map(([member, theirs]) => [member, toBase64(theirs)])),
  }),
});

/** Undefined when it is not one. */
export function toKeyring(value: unknown): Keyring | undefined {
  const read = readKeyring(value);
  if (read === undefined) {
    return undefined;
  }
  const { key, link, links, ...rest } = read;
  return {
    ...rest,
    key: fromBase64(key),
    ...(link !== undefined && { link: fromBase64(link) }),
    ...(links && {
      links: new Map(
        Object.entries(links).map(([member, theirs]) => [Number(member), fromBase64(theirs)]),
      ),
    }),
  };
}

/** A keyring as the server gets it, and the digest that names it. */
async function sealKeyring(by: Bytes, member: number, keyring: Keyring) {
  const bytes = await sealJson(by, fromKeyring(keyring), ["keyring", member]);
  return { keyring: toBase64(bytes), sealed: digest(bytes) };
}

const openKeyring = (by: Bytes, member: number, sealed: string): Promise<Keyring> =>
  openJson(by, fromBase64(sealed), ["keyring", member], toKeyring);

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

/** The account key that a passkey opens, for a device that does not have it. `secret` is what the passkey makes. */
export async function keyOfPasskey(server: string, secret: Bytes): Promise<Bytes> {
  const { authorization, id, key } = passkeyOf(secret);
  const response = await globalThis
    .fetch(`${server}/v1/passkey`, {
      headers: { Authorization: authorization },
      signal: AbortSignal.timeout(SHORT),
    })
    .then(ok);
  const answer = readPasskey(await response.json());
  if (answer === undefined) {
    throw unexpected();
  }
  return open(key, fromBase64(answer.key), ["passkey", id]);
}

/** A difference between two clocks this small is the time the answer took. */
const SAME_TIME = 5000;

export class Api {
  readonly server: string;
  readonly options: ApiOptions;
  /** How far the server's clock is ahead of this device's, in milliseconds. */
  ahead = 0;
  private readonly accountKey: Bytes;
  private readonly login;
  private readonly fetch: typeof fetch;

  constructor(server: string, accountKey: Bytes, options: ApiOptions = {}) {
    this.server = server;
    this.options = options;
    this.accountKey = accountKey;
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
          Authorization: this.login.authorization,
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

  /** Makes the account: an empty vault this login owns. Resolves with its `Account.sealed`, as all that change a keyring. */
  async create(member: number, mine: Keyring): Promise<string> {
    const { keyring, sealed } = await sealKeyring(this.login.keyring, member, mine);
    await this.sendJson("POST", "/v1/accounts", {
      vault: mine.vault,
      member,
      login: { id: this.login.id, secret: this.login.digest },
      keyring,
    });
    return sealed;
  }

  /** The login's place in the account, and the account's key. Takes a key the owner handed over. */
  open(): Promise<Account & { readonly keyring: Keyring }> {
    // The owner may hand over the next one while this one is taken, or another device take it first.
    return untilFirst(() => this.openOnce());
  }

  private async openOnce(): Promise<Account & { readonly keyring: Keyring }> {
    const response = await this.send("GET", "/v1/account");
    const answer = readAccount(await response.json());
    if (answer === undefined) {
      throw unexpected();
    }
    const { handover, keyring: theirs, ...account } = answer;
    const { epoch, member } = account;
    const sealed = digest(fromBase64(theirs));
    const keyring = await openKeyring(this.login.keyring, member, theirs);
    if (keyring.epoch === epoch || keyring.link === undefined || handover === null) {
      return { ...account, keyring, sealed };
    }
    const next = {
      ...keyring,
      ...(await openHandover(keyring.link, keyring.vault, member, epoch, handover)),
    };
    return {
      ...account,
      keyring: next,
      sealed: await this.rekey(member, { keyring: next, replaces: sealed }),
    };
  }

  /**
   * Throws `behind` when the keyring is not of the account's epoch, was made from another one than the server has, or
   * the copy is not the next entry.
   */
  async rekey(member: number, { epoch, login, replaces, ...change }: Rekey): Promise<string> {
    const next = login === undefined ? this.login : loginOf(login.key);
    const handovers: Record<string, string> = {};
    for (const [other, link] of epoch?.links ?? []) {
      const handover = await sealHandover(link, change.keyring.vault, other, change.keyring);
      handovers[other] = toBase64(handover);
    }
    const records: Record<string, { version: number; data: string }> = {};
    for (const [name, { value, version }] of login?.records ?? []) {
      const data = toBase64(await sealJson(next.records, value, ["record", name]));
      records[name] = { version, data };
    }
    const { keyring, sealed } = await sealKeyring(next.keyring, member, change.keyring);
    const { data, ...entry } = epoch?.copy ?? { data: new Uint8Array(0) };
    await this.send("PUT", "/v1/account", {
      body: toFrames([
        {
          header: {
            epoch: change.keyring.epoch,
            keyring,
            replaces,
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
    return sealed;
  }

  /**
   * Makes a login for someone else, out of an account key their app will replace with its own. `owner` is the signed-in
   * person's place with the new link in its keyring, and `head` the last entry they have seen: `behind` after a later
   * one, in which another device may have removed this person.
   */
  async invite(
    member: number,
    invitation: Bytes,
    owner: Account & { readonly keyring: Keyring },
    head: number,
  ): Promise<string> {
    const theirs = loginOf(invitation);
    const { epoch, key, vault } = owner.keyring;
    const link = invitationLink(invitation);
    const invited = { vault, epoch, key, link, invited: true };
    const mine = await sealKeyring(this.login.keyring, owner.member, owner.keyring);
    await this.sendJson("POST", "/v1/logins", {
      member,
      login: { id: theirs.id, secret: theirs.digest },
      keyring: (await sealKeyring(theirs.keyring, member, invited)).keyring,
      owner: { keyring: mine.keyring, replaces: owner.sealed, head },
    });
    return mine.sealed;
  }

  /** Deletes the login; an owner's takes the whole account with it. With `head`, only while that is its last entry. */
  async remove(head?: number): Promise<void> {
    await this.send("DELETE", `/v1/account${head === undefined ? "" : `?head=${head}`}`);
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

  /** Lets a passkey open the account key: `secret` is what it makes, and `about` what the reader tells it by. */
  async addPasskey(secret: Bytes, about: unknown): Promise<void> {
    const { digest: bearer, id, key } = passkeyOf(secret);
    await this.sendJson("POST", "/v1/passkeys", {
      id,
      secret: bearer,
      key: toBase64(await seal(key, this.accountKey, ["passkey", id])),
      about: toBase64(await sealJson(this.login.records, about, ["about passkey", id])),
    });
  }

  /** The passkeys that open this account key. One whose `about` cannot be read is listed without it. */
  async passkeys<T>(
    read: (value: unknown) => T | undefined,
  ): Promise<ReadonlyArray<{ readonly id: string; readonly about: T | undefined }>> {
    const answer = readPasskeys(await (await this.send("GET", "/v1/passkeys")).json());
    if (answer === undefined) {
      throw unexpected();
    }
    return Promise.all(
      answer.passkeys.map(async ({ about, id }) => ({
        id,
        about: await openJson(
          this.login.records,
          fromBase64(about),
          ["about passkey", id],
          read,
        ).catch(() => undefined),
      })),
    );
  }

  async removePasskey(id: string): Promise<void> {
    await this.send("DELETE", `/v1/passkeys/${encodeURIComponent(id)}`);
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
