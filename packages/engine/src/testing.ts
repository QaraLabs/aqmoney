// An AqMoney server in memory, for the tests of what speaks to one: the routes of an account as apps/server serves them
// (its src/vaults), by the same rules, without a database. That the two agree is for the tests over there.
import { sha256 } from "@noble/hashes/sha2.js";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { fromFrames, toFrames } from "./vault/frames.ts";
import { fromBase64, toBase64, utf8 } from "./vault/primitives.ts";
import type { Entry } from "./vault/Vault.ts";

type Records = Map<string, { version: number; data: string }>;
type Passkeys = Map<string, { secret: string; key: string; about: string }>;
interface Login {
  readonly vault: string;
  readonly member: number;
  readonly owner: boolean;
  readonly secret: string;
  keyring: string;
  handover: string | null;
  readonly records: Records;
  readonly passkeys: Passkeys;
}
interface Vault {
  epoch: number;
  entries: ReadonlyArray<Entry>;
}

const LoginShape = Schema.Struct({ id: Schema.String, secret: Schema.String });
const NewAccount = Schema.Struct({
  vault: Schema.String,
  member: Schema.Number,
  login: LoginShape,
  keyring: Schema.String,
});
const Invitation = Schema.Struct({
  member: Schema.Number,
  login: LoginShape,
  keyring: Schema.String,
  owner: Schema.Struct({
    keyring: Schema.String,
    replaces: Schema.String,
    head: Schema.Number,
  }),
});
const Header = Schema.Struct({
  seq: Schema.Number,
  epoch: Schema.Number,
  copy: Schema.Boolean,
  prev: Schema.String,
});
const NewRecord = Schema.Struct({ version: Schema.Number, data: Schema.String });
const NewPasskey = Schema.Struct({
  id: Schema.String,
  secret: Schema.String,
  key: Schema.String,
  about: Schema.String,
});
const Rekey = Schema.Struct({
  epoch: Schema.Number,
  keyring: Schema.String,
  replaces: Schema.String,
  login: Schema.optionalKey(LoginShape),
  records: Schema.optionalKey(Schema.Record(Schema.String, NewRecord)),
  entry: Schema.optionalKey(Header),
  handovers: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
});

const refusal = (status: number, error: string) => Response.json({ error }, { status });
const done = () => new Response(null, { status: 204 });

const dictionary = {
  instrument: [
    { id: 643, title: "Ruble", shortTitle: "RUB", symbol: "₽", rate: 1, changed: 1 },
    { id: 840, title: "US Dollar", shortTitle: "USD", symbol: "$", rate: 80, changed: 1 },
  ],
  country: [{ id: 398, title: "Kazakhstan", currency: 398, domain: "kz" }],
  company: [],
};

export function memoryServer(url = "https://memory.test") {
  const vaults = new Map<string, Vault>();
  const logins = new Map<string, Login>();
  /** Set to have every request fail as without a network. */
  const state = { offline: false };
  let dated = 0;

  const append = (vault: Vault, header: typeof Header.Type, data: Uint8Array, epoch: number) => {
    const head = vault.entries.at(-1)?.seq ?? 0;
    if (header.seq !== head + 1 || header.epoch !== epoch) {
      return false;
    }
    const entry = { ...header, data: Uint8Array.from(data) };
    vault.entries = header.copy ? [entry] : [...vault.entries, entry];
    vault.epoch = epoch;
    return true;
  };

  const handle = async (request: Request): Promise<Response> => {
    const { pathname, searchParams } = new URL(request.url);
    const route = `${request.method} ${pathname}`;
    const json = async <T, E>(schema: Schema.Codec<T, E>) =>
      Schema.decodeUnknownSync(schema)(await request.json());
    if (route === "GET /v1/dictionary") {
      return Response.json(dictionary, { headers: { ETag: '"1"' } });
    }
    if (route === "POST /v1/accounts") {
      const { keyring, login, member, vault } = await json(NewAccount);
      if (vaults.has(vault) || logins.has(login.id)) {
        return refusal(409, "taken");
      }
      vaults.set(vault, { epoch: 1, entries: [] });
      const { secret } = login;
      logins.set(login.id, {
        vault,
        member,
        owner: true,
        secret,
        keyring,
        handover: null,
        records: new Map(),
        passkeys: new Map(),
      });
      return new Response(null, { status: 201 });
    }

    const [, id = "", given = ""] =
      /^Bearer ([^.]+)\.(.+)$/.exec(request.headers.get("Authorization") ?? "") ?? [];
    const proof = toBase64(sha256(utf8(given)));
    if (route === "GET /v1/passkey") {
      const passkey = [...logins.values()].map(({ passkeys }) => passkeys.get(id)).find(Boolean);
      return passkey?.secret === proof
        ? Response.json({ key: passkey.key })
        : refusal(401, "unauthorized");
    }
    const login = logins.get(id);
    const vault = login && vaults.get(login.vault);
    if (!login || !vault || login.secret !== proof) {
      return refusal(401, "unauthorized");
    }
    const others = () => [...logins].filter(([, other]) => other.vault === login.vault);
    const head = vault.entries.at(-1)?.seq ?? 0;
    const unchanged = (replaces: string) =>
      replaces === toBase64(sha256(fromBase64(login.keyring)));
    const frame = async () => fromFrames(new Uint8Array(await request.arrayBuffer()))?.[0];

    switch (route) {
      case "GET /v1/account":
        return Response.json({
          member: login.member,
          owner: login.owner,
          epoch: vault.epoch,
          members: others()
            .map(([, other]) => other.member)
            .sort((a, b) => a - b),
          keyring: login.keyring,
          handover: login.handover,
        });
      case "PUT /v1/account": {
        const sent = await frame();
        const change = Option.getOrThrow(Schema.decodeUnknownOption(Rekey)(sent?.header));
        const epoch = change.entry ? vault.epoch + 1 : vault.epoch;
        if (change.entry && !login.owner) {
          return refusal(403, "owner_only");
        }
        const records: Records = new Map(Object.entries(change.records ?? {}));
        const sameRecords =
          records.size === login.records.size &&
          [...login.records].every(([name, { version }]) => records.get(name)?.version === version);
        if (
          change.epoch !== epoch ||
          !unchanged(change.replaces) ||
          (change.login && !sameRecords)
        ) {
          return refusal(409, "behind");
        }
        if (change.entry && sent) {
          if (!append(vault, change.entry, sent.data, epoch)) {
            return refusal(409, "behind");
          }
          for (const [other, theirs] of others()) {
            const handover = change.handovers?.[theirs.member];
            if (other !== id && handover === undefined) {
              logins.delete(other);
            } else if (other !== id && handover !== undefined) {
              theirs.handover = handover;
            }
          }
        }
        login.keyring = change.keyring;
        login.handover = null;
        if (change.login) {
          logins.delete(id);
          const { secret } = change.login;
          logins.set(change.login.id, { ...login, secret, records, passkeys: new Map() });
        }
        return done();
      }
      case "DELETE /v1/account":
        if (Number(searchParams.get("head") ?? head) !== head) {
          return refusal(409, "behind");
        }
        for (const [other] of login.owner ? others() : [[id] as const]) {
          logins.delete(other);
        }
        if (login.owner) {
          vaults.delete(login.vault);
        }
        return done();
      case "POST /v1/logins": {
        const { keyring, login: made, member, owner } = await json(Invitation);
        if (!login.owner) {
          return refusal(403, "owner_only");
        }
        if (!unchanged(owner.replaces) || owner.head !== head) {
          return refusal(409, "behind");
        }
        if (others().some(([, other]) => other.member === member)) {
          return refusal(409, "taken");
        }
        const { secret } = made;
        const rest = { vault: login.vault, owner: false, handover: null };
        const kept = { records: new Map(), passkeys: new Map() };
        logins.set(made.id, { ...rest, ...kept, member, secret, keyring });
        login.keyring = owner.keyring;
        return new Response(null, { status: 201 });
      }
      case "GET /v1/vault": {
        const after = Number(searchParams.get("after"));
        const first = { head, epoch: vault.epoch, now: Date.now() };
        const entries = vault.entries.filter(({ seq }) => seq > after);
        return new Response(
          toFrames([
            { header: first, data: new Uint8Array(0) },
            ...entries.map(({ data, ...header }) => ({ header, data })),
          ]),
        );
      }
      case "GET /v1/passkeys":
        return Response.json({
          passkeys: [...login.passkeys].map(([passkey, { about }]) => ({ id: passkey, about })),
        });
      case "POST /v1/passkeys": {
        const { id: passkey, ...rest } = await json(NewPasskey);
        login.passkeys.set(passkey, rest);
        return new Response(null, { status: 201 });
      }
      case "POST /v1/vault": {
        const sent = await frame();
        const header = Option.getOrThrow(Schema.decodeUnknownOption(Header)(sent?.header));
        return sent && append(vault, header, sent.data, vault.epoch)
          ? done()
          : refusal(409, "behind");
      }
    }

    const passkey = /^\/v1\/passkeys\/([\w-]+)$/.exec(pathname)?.[1];
    if (passkey !== undefined) {
      login.passkeys.delete(passkey);
      return done();
    }
    const name = /^\/v1\/records\/(\w+)$/.exec(pathname)?.[1];
    const record = name === undefined ? undefined : login.records.get(name);
    if (name === undefined || (request.method === "GET" && !record)) {
      return refusal(404, "not_found");
    }
    if (request.method === "GET") {
      return Response.json(record);
    }
    if (request.method === "DELETE") {
      login.records.delete(name);
      return done();
    }
    const { data, version } = await json(NewRecord);
    if ((record?.version ?? 0) !== version) {
      return refusal(409, "behind");
    }
    // as the server dates a first one
    const next = version === 0 ? (dated += 1000) : version + 1;
    login.records.set(name, { version: next, data });
    return Response.json({ version: next });
  };

  const fetch: typeof globalThis.fetch = async (input, init) => {
    if (state.offline) {
      throw new TypeError("Failed to fetch");
    }
    return handle(new Request(input, init));
  };
  return { url, fetch, state, vaults, logins };
}
