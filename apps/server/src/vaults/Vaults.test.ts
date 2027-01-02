// The routes as an app uses them: the engine's own client and vault, over HTTP.
import { createHash, randomBytes as nodeRandomBytes } from "node:crypto";

import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { newAccountKey, showAccountKey } from "@aqmoney/engine/vault/accountKey.ts";
import { Api, invitationLink, keyOfPasskey } from "@aqmoney/engine/vault/api.ts";
import type { KeptRecord, Keyring, Rekey } from "@aqmoney/engine/vault/api.ts";
import { randomBytes, toBase64 } from "@aqmoney/engine/vault/primitives.ts";
import type { Bytes } from "@aqmoney/engine/vault/primitives.ts";
import { Vault } from "@aqmoney/engine/vault/Vault.ts";
import * as EngineDocuments from "@aqmoney/engine/sync/Documents.ts";
import { assert, it } from "@effect/vitest";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpServer from "effect/http/HttpServer";

import * as Database from "../persistence/Database.ts";
import { entries, logins, passkeys, records, vaults } from "../persistence/schema/vaults.ts";
import { layerApp } from "../server.ts";
import { fetchThroughEdge, layerConfig } from "../testing.ts";
import * as NodeDatabase from "../persistence/NodeDatabase.ts";
import * as Vaults from "./Vaults.ts";

const layerServer = Layer.mergeAll(layerApp, Vaults.layer).pipe(
  Layer.provideMerge(NodeDatabase.layer),
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provide(layerConfig),
  Layer.provide(NodeServices.layer),
);

const serverUrl = HttpServer.addressFormattedWith((address) =>
  Effect.succeed(address.replace("0.0.0.0", "127.0.0.1")),
);

const space = 1;
const promise = <A>(work: () => Promise<A>) => Effect.promise(work);
/** How the server refused. */
const refusal = <A>(work: () => Promise<A>) =>
  promise(() => work().then(() => "no refusal", String));

/** A record as it was saved. */
const read = (value: unknown) => value;

const makeAccount = Effect.fnUntraced(function* () {
  const key = newAccountKey();
  const api = new Api(yield* serverUrl, key, { fetch: fetchThroughEdge });
  const keyring: Keyring = { vault: crypto.randomUUID(), epoch: 1, key: randomBytes(32) };
  yield* promise(() => api.create(1, keyring));
  return { api, key, keyring };
});

/** Lets someone in, as the owner's app does; their key. `head` is the last entry the owner has seen. */
const invite = (owner: Api, member: number, head: number) =>
  promise(async () => {
    const invitation = newAccountKey();
    const mine = await owner.open();
    const links = new Map([...(mine.keyring.links ?? []), [member, invitationLink(invitation)]]);
    await owner.invite(member, invitation, { ...mine, keyring: { ...mine.keyring, links } }, head);
    return invitation;
  });

/** A device signed in with an account key. */
const device = Effect.fnUntraced(function* (key: Bytes) {
  const api = new Api(yield* serverUrl, key, { fetch: fetchThroughEdge });
  const account = yield* promise(() => api.open());
  const vault = new Vault(account.keyring.vault, account.keyring, api.store, async () => {
    const { keyring } = await api.open();
    return keyring;
  });
  const documents = EngineDocuments.make(vault.book, vault.keeper);
  yield* vault.refresh;
  return {
    api,
    account,
    vault,
    write: (id: string, title: string) =>
      documents.transaction(documents.put(space, "tag", id, 1, { id, title, changed: 1 })),
    titles: Effect.map(documents.ofKinds(space, ["tag"]), (rows) =>
      Object.fromEntries(rows.map(({ id, row }) => [id, row["title"]])),
    ),
    invite: (member: number) => Effect.suspend(() => invite(api, member, vault.head)),
    /** A new epoch: without someone, or with a new account key for the device's own login. */
    rotate: (login?: Rekey["login"], without = 0) =>
      vault.rotate(randomBytes(32), Effect.void, async (next, copy) => {
        const mine = await api.open();
        const links = new Map(mine.keyring.links);
        links.delete(without);
        await api.rekey(mine.member, {
          keyring: { ...mine.keyring, ...next, links },
          replaces: mine.sealed,
          epoch: { copy, links },
          ...(login && { login }),
        });
        return true;
      }),
  };
});
it.layer(layerServer)("accounts", (it) => {
  it.effect("are kept so that the server cannot read them, and open on another device", () =>
    Effect.gen(function* () {
      const { key } = yield* makeAccount();
      const mac = yield* device(key);
      yield* mac.write("a", "Зарплата");
      const phone = yield* device(key);
      assert.deepStrictEqual(yield* phone.titles, { a: "Зарплата" });
      yield* phone.write("b", "Аренда");
      yield* mac.write("c", "Такси");
      assert.deepStrictEqual(yield* mac.titles, { a: "Зарплата", b: "Аренда", c: "Такси" });

      const db = yield* Database.Database;
      const kept = JSON.stringify([
        yield* db.select().from(vaults),
        yield* db.select().from(logins),
        yield* db.select().from(entries),
      ]);
      const bytes = (yield* db.select().from(entries)).map(({ data }) => data.toString("latin1"));
      for (const text of ["Зарплата", "Такси", "title", "tag"]) {
        assert.notInclude(kept, text);
        assert.notInclude(bytes.join(""), Buffer.from(text).toString("latin1"));
      }
    }),
  );

  it.effect("are large", () =>
    Effect.gen(function* () {
      const { key } = yield* makeAccount();
      const mac = yield* device(key);
      // Random text hardly deflates, so this takes more than one row.
      const long = nodeRandomBytes(3 << 20).toString("base64");
      yield* mac.write("a", long);
      const phone = yield* device(key);
      assert.strictEqual((yield* phone.titles)["a"], long);
      const db = yield* Database.Database;
      assert.isNotEmpty(yield* db.select().from(entries).where(eq(entries.part, 2)));
    }),
  );

  it.effect("are open to nobody else", () =>
    Effect.gen(function* () {
      const { keyring } = yield* makeAccount();
      const stranger = new Api(yield* serverUrl, newAccountKey());
      assert.include(yield* refusal(() => stranger.open()), "401: unauthorized");
      assert.include(yield* refusal(() => stranger.store.read(0)), "401: unauthorized");
      assert.include(yield* refusal(() => stranger.remove()), "401: unauthorized");
      assert.include(yield* refusal(() => stranger.create(1, keyring)), "409: taken");
    }),
  );

  it.effect("are not open to someone with a copy of the database", () =>
    Effect.gen(function* () {
      const { api, key } = yield* makeAccount();
      yield* promise(() => api.addPasskey(key, randomBytes(32), {}));
      const db = yield* Database.Database;
      const server = yield* serverUrl;
      const asked = [
        ...(yield* db.select().from(logins)).map((row) => ({ ...row, path: "/v1/account" })),
        ...(yield* db.select().from(passkeys)).map((row) => ({ ...row, path: "/v1/passkey" })),
      ];
      assert.sameMembers(
        [...new Set(asked.map(({ path }) => path))],
        ["/v1/account", "/v1/passkey"],
      );
      for (const { id, path, secret } of asked) {
        // It has the ids, and the hashes of the secrets in their place.
        for (const given of [toBase64(secret), secret.toString("hex"), "a"]) {
          const headers = { Authorization: `Bearer ${id}.${given}` };
          const answer = yield* promise(() => fetch(server + path, { headers }));
          assert.strictEqual(answer.status, 401, path);
        }
      }
    }),
  );

  it.effect("keep what a person's devices share, without undoing each other", () =>
    Effect.gen(function* () {
      const { api } = yield* makeAccount();
      assert.deepStrictEqual(yield* promise(() => api.record("settings", read)), {
        version: 0,
        value: undefined,
      });
      yield* promise(() => api.saveRecord("settings", 0, { theme: '"dark"' }));
      assert.deepStrictEqual(yield* promise(() => api.record("settings", read)), {
        version: 1,
        value: { theme: '"dark"' },
      });
      assert.include(yield* refusal(() => api.saveRecord("settings", 0, {})), "409: behind");
      yield* promise(() => api.saveRecord("settings", 1, { theme: '"light"' }));
      yield* promise(() => api.removeRecord("settings"));
      assert.strictEqual((yield* promise(() => api.record("settings", read))).version, 0);
    }),
  );

  it.effect("do nothing for a login that was replaced while its request was on the way", () =>
    Effect.gen(function* () {
      const service = yield* Vaults.Vaults;
      const [vault, id, next] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
      const keyring = randomBytes(8);
      const mine = { keyring, replaces: createHash("sha256").update(keyring).digest() };
      yield* service.create(vault, 1, { id, secret: randomBytes(32), keyring });
      const signed = yield* service.login(id);
      assert.isDefined(signed);
      yield* service.rekey(signed, {
        ...mine,
        opens: 1,
        credentials: { login: { id: next, secret: randomBytes(32) }, records: new Map() },
      });
      const entry = { seq: 1, epoch: 1, copy: true, prev: "", data: randomBytes(8) };
      const epoch = { copy: { ...entry, epoch: 2 }, handovers: new Map() };
      const thief = { id: crypto.randomUUID(), secret: randomBytes(32), keyring };
      const late = [
        service.rekey(signed, { ...mine, opens: 2, epoch }),
        service.invite(signed, 2, thief, { ...mine, head: 0 }),
        service.append(signed, entry),
        service.saveRecord(signed, "settings", 0, keyring),
        service.removeRecord(signed, "settings"),
        service.addPasskey(signed, { ...thief, key: keyring, about: keyring }),
        service.passkeys(signed),
        service.removePasskey(signed, id),
        service.account(signed),
        service.read(signed, 0),
        service.remove(signed),
      ];
      for (const request of late) {
        assert.strictEqual((yield* Effect.flip(Effect.asVoid(request)))._tag, "LoginGone");
      }
      const own = yield* service.login(next);
      assert.isDefined(own);
      assert.deepInclude(yield* service.account(own), { epoch: 1, members: [1] });
      assert.strictEqual((yield* service.read(own, 0)).head, 0);
    }),
  );

  it.effect("do not give a login room for anything else", () =>
    Effect.gen(function* () {
      const { api } = yield* makeAccount();
      assert.include(yield* refusal(() => api.saveRecord("other", 0, {})), "400: invalid_request");
      const long = nodeRandomBytes(400 << 10).toString("base64");
      assert.include(yield* refusal(() => api.saveRecord("settings", 0, { long })), "400");
      const mine = yield* promise(() => api.open());
      const large = { ...mine.keyring, vault: nodeRandomBytes(8 << 10).toString("hex") };
      assert.include(
        yield* refusal(() => api.invite(2, newAccountKey(), { ...mine, keyring: large }, 0)),
        "400",
      );
      for (let member = 2; member <= 16; member++) {
        yield* invite(api, member, 0);
      }
      const full = yield* promise(() => api.open());
      assert.include(yield* refusal(() => api.invite(17, newAccountKey(), full, 0)), "413");
    }),
  );

  it.effect("are deleted whole", () =>
    Effect.gen(function* () {
      const db = yield* Database.Database;
      const count = Effect.gen(function* () {
        return [
          (yield* db.select().from(vaults)).length,
          (yield* db.select().from(logins)).length,
          (yield* db.select({ seq: entries.seq }).from(entries)).length,
          (yield* db.select().from(records)).length,
          (yield* db.select().from(passkeys)).length,
        ];
      });
      const before = yield* count;
      const { key } = yield* makeAccount();
      const owner = yield* device(key);
      yield* owner.write("a", "Food");
      yield* promise(() => owner.api.saveRecord("settings", 0, {}));
      yield* promise(() => owner.api.addPasskey(key, randomBytes(32), {}));
      const member = yield* device(yield* owner.invite(2));
      yield* promise(() => member.api.saveRecord("settings", 0, {}));
      yield* promise(() => member.api.addPasskey(key, randomBytes(32), {}));

      // A member's goes alone.
      yield* promise(() => member.api.remove());
      assert.include(yield* refusal(() => member.api.open()), "401: unauthorized");
      assert.deepStrictEqual(yield* owner.titles, { a: "Food" });
      yield* owner.invite(2);
      // Nor the whole account, once it is another than the one the device saw.
      assert.include(yield* refusal(() => owner.api.remove(0)), "409: behind");
      assert.include(yield* refusal(() => owner.api.remove(2)), "409: behind");
      yield* promise(() => owner.api.remove(1));
      assert.include(yield* refusal(() => owner.api.open()), "401: unauthorized");
      assert.deepStrictEqual(yield* count, before);
    }),
  );
});

// With a server of their own: one address may make only so many accounts.
it.layer(layerServer)("the keys of accounts", (it) => {
  it.effect("get a new key, and the old one opens nothing", () =>
    Effect.gen(function* () {
      const { key } = yield* makeAccount();
      const mac = yield* device(key);
      yield* mac.write("a", "Food");
      const value = { theme: '"dark"' };
      yield* promise(() => mac.api.saveRecord("settings", 0, value));
      const next = newAccountKey();
      const records = new Map([["settings", { value, version: 1 }]]);
      yield* mac.rotate({ key: next, records });
      assert.include(yield* refusal(() => mac.api.open()), "401: unauthorized");
      const phone = yield* device(next);
      assert.deepStrictEqual(yield* phone.titles, { a: "Food" });
      const settings = yield* promise(() => phone.api.record("settings", (value) => value));
      assert.deepStrictEqual(settings.value, { theme: '"dark"' });
    }),
  );

  it.effect("are opened by a passkey, and not by the server that keeps them for it", () =>
    Effect.gen(function* () {
      const server = yield* serverUrl;
      const { api, key } = yield* makeAccount();
      const other = yield* makeAccount();
      const [mac, phone] = [randomBytes(32), randomBytes(32)];
      const open = (secret: Bytes) => promise(() => keyOfPasskey(server, secret));
      assert.include(yield* refusal(() => keyOfPasskey(server, mac)), "401: unauthorized");
      yield* promise(() => api.addPasskey(key, mac, { name: "Kitchen Mac" }));
      yield* promise(() => api.addPasskey(key, phone, { name: "Phone" }));
      assert.deepStrictEqual(yield* open(mac), key);
      assert.deepStrictEqual(yield* open(phone), key);

      const db = yield* Database.Database;
      const rows = yield* db.select().from(passkeys);
      const kept = rows.flatMap((row) => [row.id, row.secret, row.key, row.about]).join("\n");
      const text = Buffer.concat(rows.flatMap((row) => [row.key, row.about])).toString("latin1");
      for (const secret of [key, mac]) {
        assert.notInclude(kept, toBase64(secret));
        assert.notInclude(text, Buffer.from(secret).toString("latin1"));
      }
      for (const word of ["Kitchen", showAccountKey(key).slice(0, 9)]) {
        assert.notInclude(kept + text, word);
      }

      // The list is the login's own, and so is what it may take away.
      const list = (from: Api) => promise(() => from.passkeys(read));
      const mine = yield* list(api);
      assert.sameDeepMembers(
        mine.map(({ about }) => about),
        [{ name: "Kitchen Mac" }, { name: "Phone" }],
      );
      assert.deepStrictEqual(yield* list(other.api), []);
      for (const { id } of mine) {
        yield* promise(() => other.api.removePasskey(id));
      }
      assert.deepStrictEqual(yield* open(mac), key);
      for (const { about, id } of mine) {
        if (JSON.stringify(about).includes("Mac")) {
          yield* promise(() => api.removePasskey(id));
        }
      }
      assert.include(yield* refusal(() => keyOfPasskey(server, mac)), "401: unauthorized");

      // A new account key ends the one that is left: whoever had the old key may have added it.
      const owner = yield* device(key);
      yield* owner.rotate({ key: newAccountKey(), records: new Map() });
      assert.include(yield* refusal(() => keyOfPasskey(server, phone)), "401: unauthorized");
      assert.deepStrictEqual(yield* db.select().from(passkeys), []);
    }),
  );

  it.effect("are given to so many passkeys, and to each once", () =>
    Effect.gen(function* () {
      const { api, key } = yield* makeAccount();
      const secret = randomBytes(32);
      const add = (by: Bytes) => () => api.addPasskey(key, by, {});
      yield* promise(add(secret));
      assert.include(yield* refusal(add(secret)), "409: taken");
      for (let count = 2; count <= 16; count++) {
        yield* promise(add(randomBytes(32)));
      }
      assert.include(yield* refusal(add(randomBytes(32))), "413: account_too_large");
    }),
  );

  it.effect("are shared by invitation, until the owner takes it back", () =>
    Effect.gen(function* () {
      const { key } = yield* makeAccount();
      const owner = yield* device(key);
      yield* owner.write("a", "Food");
      const invitation = yield* owner.invite(2);

      // The invited one's app opens it and puts a key of its own in place.
      const invited = yield* device(invitation);
      assert.deepInclude(invited.account, { member: 2, owner: false, members: [1, 2] });
      const own = newAccountKey();
      yield* promise(() =>
        invited.api.rekey(2, {
          keyring: invited.account.keyring,
          replaces: invited.account.sealed,
          login: { key: own, records: new Map() },
        }),
      );
      assert.include(yield* refusal(() => invited.api.open()), "401: unauthorized");
      const member = yield* device(own);
      yield* member.write("b", "Home");
      yield* owner.vault.refresh;
      assert.deepStrictEqual(yield* owner.titles, { a: "Food", b: "Home" });
      // They may not invite, nor start a new epoch.
      assert.include(
        yield* refusal(() => member.api.invite(3, newAccountKey(), member.account, 2)),
        "403: owner_only",
      );

      // A third person joins; then the owner removes the second. The one who stays gets the new key.
      const third = yield* device(yield* owner.invite(3));
      yield* owner.rotate(undefined, 2);
      assert.include(yield* refusal(() => member.api.store.read(0)), "401: unauthorized");
      yield* owner.write("c", "Secret");
      yield* third.vault.refresh;
      assert.deepStrictEqual(yield* third.titles, { a: "Food", b: "Home", c: "Secret" });
    }),
  );

  it.effect("do not leave a member without the key the owner handed over last", () =>
    Effect.gen(function* () {
      const { key } = yield* makeAccount();
      const owner = yield* device(key);
      yield* owner.write("a", "Food");
      const member = yield* device(yield* owner.invite(2));
      yield* owner.rotate();
      // Away for the first key, the member takes it just as the second one is handed over.
      const late = { ...member.account.keyring, epoch: 2, key: randomBytes(32) };
      yield* owner.rotate();
      const replaces = member.account.sealed;
      assert.include(
        yield* refusal(() => member.api.rekey(2, { keyring: late, replaces })),
        "409: behind",
      );
      yield* member.vault.refresh;
      assert.deepStrictEqual(yield* member.titles, { a: "Food" });
      assert.strictEqual(member.vault.epoch, 3);
    }),
  );

  it.effect("change keys only from what the login has", () =>
    Effect.gen(function* () {
      const { key } = yield* makeAccount();
      const mac = yield* device(key);
      const phone = yield* device(key);
      const before = yield* promise(() => phone.api.open());
      const member = yield* device(yield* mac.invite(2));

      // The phone has not seen the invitation: its key change would shut the member out.
      const links = before.keyring.links ?? new Map<number, Bytes>();
      const change = { keyring: before.keyring, replaces: before.sealed };
      assert.include(yield* refusal(() => phone.api.rekey(1, change)), "409: behind");
      const copy = { seq: 1, epoch: 2, copy: true, prev: "", data: randomBytes(8) };
      const next = { ...change, keyring: { ...before.keyring, epoch: 2 }, epoch: { copy, links } };
      assert.include(yield* refusal(() => phone.api.rekey(1, next)), "409: behind");
      assert.include(
        yield* refusal(() => phone.api.invite(3, newAccountKey(), before, 0)),
        "409: behind",
      );
      yield* promise(() => member.api.open());

      // Nor may someone be let in on an older state: they may have been removed since.
      yield* mac.write("a", "Food");
      assert.include(
        yield* Effect.promise(() =>
          Effect.runPromise(invite(phone.api, 3, 0)).then(() => "", String),
        ),
        "409: behind",
      );
    }),
  );

  it.effect("bring back nothing that a login no longer keeps", () =>
    Effect.gen(function* () {
      const { api } = yield* makeAccount();
      const mine = yield* promise(() => api.open());
      const replace = (kept: ReadonlyArray<readonly [string, KeptRecord]>) => {
        const login = { key: newAccountKey(), records: new Map(kept) };
        return refusal(() => api.rekey(1, { keyring: mine.keyring, replaces: mine.sealed, login }));
      };
      const token = { value: { zenmoneyToken: "secret" }, version: 1 };
      // Deleted meanwhile, written anew, or written for the first time.
      assert.include(yield* replace([["setup", token]]), "409: behind");
      yield* promise(() => api.saveRecord("setup", 0, token.value));
      yield* promise(() => api.saveRecord("setup", 1, token.value));
      assert.include(yield* replace([["setup", token]]), "409: behind");
      assert.include(yield* replace([]), "409: behind");
      assert.strictEqual(yield* replace([["setup", { ...token, version: 2 }]]), "no refusal");
    }),
  );
});
