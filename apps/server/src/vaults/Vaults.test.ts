// The routes as an app uses them: the engine's own client and vault, over HTTP.
import { randomBytes as nodeRandomBytes } from "node:crypto";

import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { newAccountKey } from "@aqmoney/engine/vault/accountKey.ts";
import { Api, invitationLink } from "@aqmoney/engine/vault/api.ts";
import type { Keyring } from "@aqmoney/engine/vault/api.ts";
import { randomBytes } from "@aqmoney/engine/vault/primitives.ts";
import type { Bytes } from "@aqmoney/engine/vault/primitives.ts";
import { Vault } from "@aqmoney/engine/vault/Vault.ts";
import * as EngineDocuments from "@aqmoney/engine/sync/Documents.ts";
import { assert, it } from "@effect/vitest";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpServer from "effect/http/HttpServer";

import * as Database from "../persistence/Database.ts";
import { entries, logins, records, vaults } from "../persistence/schema/vaults.ts";
import { layerApp } from "../server.ts";
import { layerConfig } from "../testing.ts";
import * as NodeDatabase from "../persistence/NodeDatabase.ts";
import * as Vaults from "./Vaults.ts";

const layerServer = Layer.mergeAll(layerApp, Vaults.layer).pipe(
  Layer.provideMerge(NodeDatabase.layer),
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provide(layerConfig("http://localhost")),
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
  const api = new Api(yield* serverUrl, key);
  const keyring: Keyring = { vault: crypto.randomUUID(), epoch: 1, key: randomBytes(32) };
  yield* promise(() => api.create(1, keyring));
  return { api, key, keyring };
});

/** A device signed in with an account key. */
const device = Effect.fnUntraced(function* (key: Bytes) {
  const api = new Api(yield* serverUrl, key);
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

  it.effect("get a new key, and the old one opens nothing", () =>
    Effect.gen(function* () {
      const { key, keyring } = yield* makeAccount();
      const mac = yield* device(key);
      yield* mac.write("a", "Food");
      yield* promise(() => mac.api.saveRecord("settings", 0, { theme: '"dark"' }));
      const next = newAccountKey();
      yield* mac.vault.rotate(randomBytes(32), async (key, copy) => {
        await mac.api.rekey(1, {
          keyring: { ...keyring, ...key },
          login: { key: next, records: new Map([["settings", { theme: '"dark"' }]]) },
          epoch: { copy, links: new Map() },
        });
        return true;
      });
      assert.include(yield* refusal(() => mac.api.open()), "401: unauthorized");
      const phone = yield* device(next);
      assert.deepStrictEqual(yield* phone.titles, { a: "Food" });
      const settings = yield* promise(() => phone.api.record("settings", (value) => value));
      assert.deepStrictEqual(settings.value, { theme: '"dark"' });
    }),
  );

  it.effect("are shared by invitation, until the owner takes it back", () =>
    Effect.gen(function* () {
      const { key, keyring } = yield* makeAccount();
      const owner = yield* device(key);
      yield* owner.write("a", "Food");
      const invitation = newAccountKey();
      yield* promise(() => owner.api.invite(2, invitation, keyring));

      // The invited one's app opens it and puts a key of its own in place.
      const invited = yield* device(invitation);
      assert.deepInclude(invited.account, { member: 2, owner: false, members: [1, 2] });
      const own = newAccountKey();
      yield* promise(() =>
        invited.api.rekey(2, {
          keyring: invited.account.keyring,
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
        yield* refusal(() => member.api.invite(3, newAccountKey(), keyring)),
        "403: owner_only",
      );

      // A third person joins; then the owner removes the second. The one who stays gets the new key.
      const other = newAccountKey();
      yield* promise(() => owner.api.invite(3, other, keyring));
      const third = yield* device(other);
      const links = new Map([[3, invitationLink(other)]]);
      yield* owner.vault.rotate(randomBytes(32), async (key, copy) => {
        await owner.api.rekey(1, { keyring: { ...keyring, ...key }, epoch: { copy, links } });
        return true;
      });
      assert.include(yield* refusal(() => member.api.store.read(0)), "401: unauthorized");
      yield* owner.write("c", "Secret");
      yield* third.vault.refresh;
      assert.deepStrictEqual(yield* third.titles, { a: "Food", b: "Home", c: "Secret" });
    }),
  );

  it.effect("do not leave a member without the key the owner handed over last", () =>
    Effect.gen(function* () {
      const { key, keyring } = yield* makeAccount();
      const owner = yield* device(key);
      yield* owner.write("a", "Food");
      const invitation = newAccountKey();
      yield* promise(() => owner.api.invite(2, invitation, keyring));
      const member = yield* device(invitation);
      const links = new Map([[2, invitationLink(invitation)]]);
      const rotate = owner.vault.rotate(randomBytes(32), async (next, copy) => {
        await owner.api.rekey(1, { keyring: { ...keyring, ...next }, epoch: { copy, links } });
        return true;
      });
      yield* rotate;
      // Away for the first key, the member takes it just as the second one is handed over.
      const late = { ...member.account.keyring, epoch: 2, key: randomBytes(32) };
      yield* rotate;
      assert.include(yield* refusal(() => member.api.rekey(2, { keyring: late })), "409: behind");
      yield* member.vault.refresh;
      assert.deepStrictEqual(yield* member.titles, { a: "Food" });
      assert.strictEqual(member.vault.epoch, 3);
    }),
  );

  it.effect("do nothing for a login that was replaced while its request was on the way", () =>
    Effect.gen(function* () {
      const service = yield* Vaults.Vaults;
      const [vault, id, next] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
      const keyring = randomBytes(8);
      yield* service.create(vault, 1, { id, secret: randomBytes(32), keyring });
      const signed = yield* service.login(id);
      assert.isDefined(signed);
      yield* service.rekey(signed, {
        keyring,
        opens: 1,
        credentials: { login: { id: next, secret: randomBytes(32) }, records: new Map() },
      });
      const entry = { seq: 1, epoch: 1, copy: true, prev: "", data: randomBytes(8) };
      const epoch = { copy: { ...entry, epoch: 2 }, handovers: new Map() };
      const thief = { id: crypto.randomUUID(), secret: randomBytes(32), keyring };
      const late = [
        service.rekey(signed, { keyring, opens: 2, epoch }),
        service.invite(signed, 2, thief),
        service.append(signed, entry),
        service.saveRecord(signed, "settings", 0, keyring),
        service.removeRecord(signed, "settings"),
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
      const { api, keyring } = yield* makeAccount();
      assert.include(yield* refusal(() => api.saveRecord("other", 0, {})), "400: invalid_request");
      const long = nodeRandomBytes(400 << 10).toString("base64");
      assert.include(yield* refusal(() => api.saveRecord("settings", 0, { long })), "400");
      const large = { ...keyring, vault: nodeRandomBytes(8 << 10).toString("hex") };
      assert.include(yield* refusal(() => api.invite(2, newAccountKey(), large)), "400");
      for (let member = 2; member <= 16; member++) {
        yield* promise(() => api.invite(member, newAccountKey(), keyring));
      }
      assert.include(yield* refusal(() => api.invite(17, newAccountKey(), keyring)), "413");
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
        ];
      });
      const before = yield* count;
      const { key, keyring } = yield* makeAccount();
      const owner = yield* device(key);
      yield* owner.write("a", "Food");
      yield* promise(() => owner.api.saveRecord("settings", 0, {}));
      const invitation = newAccountKey();
      yield* promise(() => owner.api.invite(2, invitation, keyring));
      const member = yield* device(invitation);
      yield* promise(() => member.api.saveRecord("settings", 0, {}));

      // A member's goes alone.
      yield* promise(() => member.api.remove());
      assert.include(yield* refusal(() => member.api.open()), "401: unauthorized");
      assert.deepStrictEqual(yield* owner.titles, { a: "Food" });
      yield* promise(() => owner.api.invite(2, newAccountKey(), keyring));
      yield* promise(() => owner.api.remove());
      assert.include(yield* refusal(() => owner.api.open()), "401: unauthorized");
      assert.deepStrictEqual(yield* count, before);
    }),
  );
});
