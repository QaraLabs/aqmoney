// An account as an app has it open: the rules run in the app, and this server keeps what it cannot read.
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { OpenAccount } from "@aqmoney/engine/account/OpenAccount.ts";
import { newAccountKey } from "@aqmoney/engine/vault/accountKey.ts";
import { move } from "@aqmoney/engine/account/move.ts";
import { Api } from "@aqmoney/engine/vault/api.ts";
import { randomBytes } from "@aqmoney/engine/vault/primitives.ts";
import type { Bytes } from "@aqmoney/engine/vault/primitives.ts";
import { Vault } from "@aqmoney/engine/vault/Vault.ts";
import { assert, it, vi } from "@effect/vitest";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpServer from "effect/http/HttpServer";
import * as TestClock from "effect/testing/TestClock";

import * as Database from "../persistence/Database.ts";
import * as NodeDatabase from "../persistence/NodeDatabase.ts";
import { mcpSchedules, user, zenUsers } from "../persistence/schema/old.ts";
import { layerApp } from "../server.ts";
import { addOldAccounts, fetchThroughEdge, layerConfig, oldPassword } from "../testing.ts";

const layerServer = layerApp.pipe(
  Layer.provideMerge(NodeDatabase.layer),
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provideMerge(layerConfig),
  Layer.provide(NodeServices.layer),
);

const serverUrl = HttpServer.addressFormattedWith((address) =>
  Effect.succeed(address.replace("0.0.0.0", "127.0.0.1")),
);
const promise = <A>(work: () => Promise<A>) => Effect.promise(work);
const ruble = 643;

const create = Effect.fnUntraced(function* () {
  const key = newAccountKey();
  const server = yield* serverUrl;
  const account = yield* promise(() =>
    OpenAccount.create(new Api(server, key, { fetch: fetchThroughEdge })),
  );
  yield* promise(() => account.start({ currency: ruble, language: "en" }));
  return { account, key };
});
/** What happens on the way to the server: `go` sends the request. */
type Network = (request: Request, go: () => Promise<Response>) => Promise<Response>;
const signIn = (key: Bytes, network: Network = (_request, go) => go()) =>
  Effect.flatMap(serverUrl, (server) =>
    promise(() =>
      OpenAccount.signIn(
        new Api(server, key, {
          fetch: async (input, init) => {
            const request = new Request(input, init);
            return network(request, () => fetchThroughEdge(request));
          },
        }),
      ),
    ),
  );
const isRekey = ({ method, url }: Request) => method === "PUT" && url.endsWith("/v1/account");
/** How it was refused. */
const refusal = <A>(work: () => Promise<A>) =>
  promise(() => work().then(() => "no refusal", String));

const ask = (account: OpenAccount, since: number, changes = {}) =>
  promise(() =>
    account.diff({
      ...changes,
      currentClientTimestamp: Math.floor(Date.now() / 1000),
      serverTimestamp: since,
    }),
  );

const cash = {
  id: "00000000-0000-4000-8000-000000000001",
  user: 1,
  changed: 1,
  role: null,
  private: false,
  instrument: ruble,
  title: "Wallet",
  startBalance: 100,
  balance: 100,
  type: "cash",
  company: null,
  enableSMS: false,
  syncID: null,
  archive: false,
  inBalance: true,
  creditLimit: 0,
  enableCorrection: false,
  savings: null,
  balanceCorrectionType: "request",
};
const expense = (id: string, outcome: number, changed: number) => ({
  id,
  user: 1,
  changed,
  created: changed,
  deleted: false,
  incomeInstrument: ruble,
  incomeAccount: cash.id,
  income: 0,
  outcomeInstrument: ruble,
  outcomeAccount: cash.id,
  outcome,
  tag: null,
  merchant: null,
  payee: "Shop",
  originalPayee: null,
  comment: null,
  date: "2027-01-02",
  mcc: null,
  reminderMarker: null,
  opIncome: null,
  opOutcome: null,
  opIncomeInstrument: null,
  opOutcomeInstrument: null,
  latitude: null,
  longitude: null,
  qrCode: null,
  source: null,
  viewed: false,
  incomeBankID: null,
  outcomeBankID: null,
});

const balanceOf = (account: OpenAccount) =>
  Effect.map(
    ask(account, 0),
    (all) => all.account?.find((row) => row["id"] === cash.id)?.["balance"],
  );

it.layer(layerServer)("an open account", (it) => {
  it.effect("starts like a new ZenMoney account, and follows its rules on every device", () =>
    Effect.gen(function* () {
      const { account: mac, key } = yield* create();
      const first = yield* ask(mac, 0);
      assert.lengthOf(first.tag ?? [], 21);
      assert.lengthOf(first.account ?? [], 1);
      assert.lengthOf(first.country ?? [], 248);
      assert.deepStrictEqual(
        first.user?.map((row) => [row["id"], row["currency"], row["email"]]),
        [[1, ruble, null]],
      );

      const now = Math.floor(Date.now() / 1000);
      yield* ask(mac, first.serverTimestamp, { account: [cash] });
      const answer = yield* ask(mac, first.serverTimestamp, {
        transaction: [expense("00000000-0000-4000-8000-000000000011", 30, now)],
      });
      assert.deepStrictEqual(
        answer.account?.map((row) => row["balance"]),
        [70],
      );

      const phone = yield* signIn(key);
      assert.strictEqual(yield* balanceOf(phone), 70);
      // Both write before either has seen the other's.
      yield* ask(phone, 0, {
        transaction: [expense("00000000-0000-4000-8000-000000000012", 5, now)],
      });
      yield* ask(mac, 0, {
        transaction: [expense("00000000-0000-4000-8000-000000000013", 7, now)],
      });
      yield* promise(() => phone.refresh());
      assert.strictEqual(yield* balanceOf(phone), 58);
      assert.strictEqual(yield* balanceOf(mac), 58);
      assert.deepStrictEqual(phone.copy(), mac.copy());
    }),
  );

  it.effect("opens from what the device kept, without the network", () =>
    Effect.gen(function* () {
      const { account, key } = yield* create();
      yield* ask(account, 0, { account: [cash] });
      const news = account.unstored();
      assert.isDefined(news.place);
      assert.isDefined(news.shared);
      assert.lengthOf(news.entries, 2);
      account.stored(news);
      assert.deepStrictEqual(account.unstored(), {
        place: undefined,
        entries: [],
        shared: undefined,
      });
      const offline = new Api("http://127.0.0.1:1", key);
      const again = yield* promise(() =>
        OpenAccount.reopen(offline, {
          place: news.place ?? assert.fail(),
          entries: news.entries,
          shared: news.shared,
        }),
      );
      assert.strictEqual(yield* balanceOf(again), 100);
      assert.deepStrictEqual(again.copy(), account.copy());
      // A change cannot be kept now, and nothing of it stays.
      const error = yield* promise(() =>
        again
          .diff({ account: [], tag: [], currentClientTimestamp: 1, serverTimestamp: 0 })
          .then(() =>
            again
              .diff({
                transaction: [expense("00000000-0000-4000-8000-000000000011", 30, 1)],
                currentClientTimestamp: 1,
                serverTimestamp: 0,
              })
              .then(() => "kept", String),
          ),
      );
      assert.match(error, /^TypeError/);
      assert.strictEqual(yield* balanceOf(again), 100);
    }),
  );

  it.effect("is shared by invitation, and closed to someone who is removed", () =>
    Effect.gen(function* () {
      const { account: owner } = yield* create();
      yield* ask(owner, 0, { account: [cash] });
      const invitations = [
        yield* promise(() => owner.invite("Aigul")),
        yield* promise(() => owner.invite("Timur")),
      ] as const;
      assert.deepStrictEqual(
        (yield* promise(() => owner.people())).map(({ id, name, owner: first }) => [
          id,
          name,
          first,
        ]),
        [
          [1, null, true],
          [2, "Aigul", false],
          [3, "Timur", false],
        ],
      );

      /** What an invited one's app does: opens the account and puts a key of its own in place. */
      const join = Effect.fnUntraced(function* (invitation: Bytes) {
        const guest = yield* signIn(invitation);
        assert.isTrue(guest.invited);
        const key = newAccountKey();
        yield* promise(() => guest.replaceKey(key));
        assert.match(
          yield* promise(() => guest.api.open().then(() => "", String)),
          /401: unauthorized/,
        );
        const joined = yield* signIn(key);
        assert.isFalse(joined.invited);
        assert.isFalse(joined.owner);
        return joined;
      });
      const aigul = yield* join(invitations[0]);
      const timur = yield* join(invitations[1]);

      // Aigul keeps an account of her own in it, which the app of the others does not show.
      const own = { ...cash, id: "00000000-0000-4000-8000-000000000002", user: 2, role: 2 };
      yield* ask(aigul, 0, { account: [own] });
      yield* promise(() => owner.refresh());
      const seen = (yield* ask(owner, 0)).account?.find((row) => row["id"] === own.id);
      assert.strictEqual(seen?.["balance"], 0);
      assert.match(
        yield* promise(() => aigul.removePerson(3, "general").then(() => "", String)),
        /main_user_only/,
      );

      yield* promise(() => owner.removePerson(2, "main"));
      assert.match(
        yield* promise(() => aigul.refresh().then(() => "", String)),
        /401: unauthorized/,
      );
      // Timur was handed the new key and goes on, and the account was the owner's to keep.
      yield* ask(owner, 0, {
        transaction: [expense("00000000-0000-4000-8000-000000000011", 30, 1)],
      });
      yield* promise(() => timur.refresh());
      assert.strictEqual(yield* balanceOf(timur), 70);
      const kept = (yield* ask(owner, 0)).account?.find((row) => row["id"] === own.id);
      assert.strictEqual(kept?.["role"], 1);
      assert.strictEqual(kept?.["balance"], 100);
      assert.deepStrictEqual(
        (yield* promise(() => timur.people())).map(({ id }) => id),
        [1, 3],
      );
      // A new one never takes the number of someone who left.
      yield* promise(() => owner.invite("Dana"));
      assert.deepStrictEqual(
        (yield* promise(() => owner.people())).map(({ id }) => id),
        [1, 3, 4],
      );

      // Timur lost his key: another one opens the same place in the account, and the old one nothing.
      const again = yield* join(yield* promise(() => owner.inviteAgain(3)));
      assert.strictEqual(again.member, 3);
      assert.match(
        yield* promise(() => timur.refresh().then(() => "", String)),
        /401: unauthorized/,
      );
      // He leaves by himself; then the owner deletes the whole account.
      yield* promise(() => again.remove());
      yield* promise(() => owner.refresh());
      assert.lengthOf(yield* promise(() => owner.people()), 2);
      yield* promise(() => owner.remove());
      assert.match(
        yield* promise(() => owner.refresh().then(() => "", String)),
        /401: unauthorized/,
      );
    }),
  );

  it.effect("gets another account key, which signs every other device out", () =>
    Effect.gen(function* () {
      const { account, key } = yield* create();
      yield* ask(account, 0, { account: [cash] });
      const invitation = yield* promise(() => account.invite("Aigul"));
      yield* promise(() => account.api.saveRecord("settings", 0, { theme: '"dark"' }));
      const stolen = yield* signIn(key);
      const next = newAccountKey();
      const api = yield* promise(() => account.replaceKey(next));
      assert.match(
        yield* promise(() => stolen.refresh().then(() => "", String)),
        /401: unauthorized/,
      );
      const again = yield* promise(() => OpenAccount.signIn(api));
      assert.deepStrictEqual(again.copy(), account.copy());
      const settings = yield* promise(() => api.record("settings", (value) => value ?? undefined));
      assert.deepStrictEqual(settings.value, { theme: '"dark"' });
      // The one who was invited is not left behind, and the owner can still hand keys over.
      const guest = yield* signIn(invitation);
      yield* promise(() => again.replaceKey(newAccountKey()));
      yield* promise(() => guest.refresh());
      assert.deepStrictEqual(guest.copy(), account.copy());
    }),
  );

  it.effect("lets someone go with their access, or not at all", () =>
    Effect.gen(function* () {
      const { account, key } = yield* create();
      const invitation = yield* promise(() => account.invite("Aigul"));
      let offline = false;
      const owner = yield* signIn(key, async (request, go) => {
        if (offline && isRekey(request)) {
          throw new TypeError("offline");
        }
        return go();
      });
      const guest = yield* signIn(invitation);
      offline = true;
      assert.match(yield* refusal(() => owner.removePerson(2, "general")), /offline/);
      assert.lengthOf(yield* promise(() => owner.people()), 2);
      yield* promise(() => owner.refresh());
      assert.lengthOf(yield* promise(() => owner.people()), 2);
      yield* promise(() => guest.refresh());

      offline = false;
      yield* promise(() => owner.removePerson(2, "general"));
      assert.lengthOf(yield* promise(() => owner.people()), 1);
      assert.match(yield* refusal(() => guest.refresh()), /401: unauthorized/);
    }),
  );

  it.effect("keeps everyone one of the owner's devices let in, whatever another one does", () =>
    Effect.gen(function* () {
      const { account: mac, key } = yield* create();
      const phone = yield* signIn(key);
      const guests = [
        yield* signIn(yield* promise(() => mac.invite("Aigul"))),
        // the phone has seen neither Aigul nor her key
        yield* signIn(yield* promise(() => phone.invite("Timur"))),
      ];
      const next = newAccountKey();
      yield* promise(() => mac.replaceKey(next));
      for (const guest of guests) {
        yield* promise(() => guest.refresh());
      }
      const again = yield* signIn(next);
      assert.lengthOf(yield* promise(() => again.people()), 3);

      // One device removes her while the other makes her a new key: she stays out.
      const late = yield* signIn(next);
      yield* promise(() => again.removePerson(2, "general"));
      assert.match(yield* refusal(() => late.inviteAgain(2)), /not_found/);
      const { members } = yield* promise(() => late.api.open());
      assert.deepStrictEqual(members, [1, 3]);
      yield* promise(() => guests[1]?.refresh() ?? assert.fail());
    }),
  );

  it.effect("does not bring back a token that was deleted while the key was replaced", () =>
    Effect.gen(function* () {
      const { account, key } = yield* create();
      yield* promise(() => account.api.saveRecord("setup", 0, { zenmoneyToken: "secret" }));
      let deleted = false;
      const mac = yield* signIn(key, async (request, go) => {
        if (isRekey(request) && !deleted) {
          deleted = true;
          await account.api.removeRecord("setup");
        }
        return go();
      });
      const api = yield* promise(() => mac.replaceKey(newAccountKey()));
      assert.isTrue(deleted);
      const { version } = yield* promise(() => api.record("setup", (value) => value));
      assert.strictEqual(version, 0);
    }),
  );

  it.effect("gives the device to store only a key that opens what it has", () =>
    Effect.gen(function* () {
      const key = newAccountKey();
      const server = yield* serverUrl;
      const api = new Api(server, key);
      const mac = yield* promise(() => OpenAccount.create(api));
      yield* promise(() => mac.start({ currency: ruble, language: "en" }));
      const place = mac.unstored().place ?? assert.fail();
      mac.stored(mac.unstored());

      // The phone gives the account a new key, and then another that does not fit the entry it came with.
      const { keyring } = place;
      const phone = new Vault(keyring.vault, keyring, api.store, async () => keyring);
      yield* phone.refresh;
      const rotate = (sealedBy: Bytes) =>
        phone.rotate(randomBytes(32), Effect.void, async (next, copy) => {
          const given = { ...keyring, ...next, key: sealedBy.length > 0 ? sealedBy : next.key };
          const { sealed: replaces } = await api.open();
          await api.rekey(1, { keyring: given, replaces, epoch: { copy, links: new Map() } });
          return true;
        });
      yield* rotate(new Uint8Array(0));
      yield* promise(() => mac.refresh());
      const second = mac.unstored();
      assert.strictEqual(second.place?.keyring.epoch, 2);
      assert.lengthOf(second.entries, 1);
      mac.stored(second);
      yield* rotate(randomBytes(32));
      assert.match(yield* promise(() => mac.refresh().then(() => "", String)), /^Unreadable/);
      assert.deepStrictEqual(mac.unstored(), { place: undefined, entries: [], shared: undefined });
    }),
  );

  it.effect("dates a change by the server's clock, heard while the change was under way", () =>
    Effect.gen(function* () {
      const { account, key } = yield* create();
      yield* ask(account, 0, { account: [cash] });
      const phone = yield* signIn(key);
      // It opens again without having asked the server, whose clock says 1970 in a test.
      phone.api.ahead = 0;
      // Another device has written meanwhile, so the phone's change runs a second time.
      const now = Math.floor(Date.now() / 1000);
      const id = "00000000-0000-4000-8000-000000000012";
      yield* ask(account, 0, {
        transaction: [expense("00000000-0000-4000-8000-000000000011", 1, now)],
      });
      yield* ask(phone, 0, { transaction: [expense(id, 2, now)] });
      const added = phone.copy().put.find(([, key]) => key === id);
      assert.isBelow(Number(added?.[2]["changed"]), 60);
    }),
  );

  it.effect("refuses what the rules refuse, by a code the app words", () =>
    Effect.gen(function* () {
      const { account } = yield* create();
      const refusal = yield* promise(() =>
        account
          .diff({
            transaction: [expense("00000000-0000-4000-8000-000000000011", 30, 1)],
            currentClientTimestamp: 1,
            serverTimestamp: 0,
          })
          .then(() => "kept", String),
      );
      assert.match(refusal, /^Refused: invalid_change: .*Account .* doesn't exist/);
      assert.match(
        yield* promise(() => account.syncZenMoney("token", true).then(() => "", String)),
        /not_linked/,
      );
    }),
  );
});

// With a server of their own: one address may make only so many accounts.
it.layer(layerServer)("an account that another device changes meanwhile", (it) => {
  it.effect("keeps the token that took the place of a deleted one while the key was replaced", () =>
    Effect.gen(function* () {
      const { account, key } = yield* create();
      const later = yield* Effect.context<never>();
      const wait = () => Effect.runPromiseWith(later)(TestClock.adjust("1 second"));
      yield* promise(wait);
      yield* promise(() => account.api.saveRecord("setup", 0, { zenmoneyToken: "first" }));
      let replaced = false;
      const mac = yield* signIn(key, async (request, go) => {
        if (isRekey(request) && !replaced) {
          replaced = true;
          await account.api.removeRecord("setup");
          await wait();
          await account.api.saveRecord("setup", 0, { zenmoneyToken: "second" });
        }
        return go();
      });
      const api = yield* promise(() => mac.replaceKey(newAccountKey()));
      const { value } = yield* promise(() => api.record("setup", (kept) => kept));
      assert.deepStrictEqual(value, { zenmoneyToken: "second" });
    }),
  );

  it.effect("has no new key for someone who left, though their login is still there", () =>
    Effect.gen(function* () {
      const { account } = yield* create();
      const invitation = yield* promise(() => account.invite("Aigul"));
      const guest = yield* signIn(invitation, (request, go) =>
        request.method === "DELETE" ? Promise.reject(new TypeError("offline")) : go(),
      );
      assert.match(yield* refusal(() => guest.remove()), /offline/);
      yield* promise(() => account.refresh());
      assert.lengthOf(yield* promise(() => account.people()), 1);
      yield* promise(() => guest.api.open());
      const api = yield* promise(() => account.replaceKey(newAccountKey()));
      assert.match(yield* refusal(() => guest.api.open()), /unauthorized/);
      assert.deepStrictEqual((yield* promise(() => api.open())).members, [1]);
    }),
  );

  it.effect("lets nobody in again who was removed while they were asked for a key", () =>
    Effect.gen(function* () {
      const { account, key } = yield* create();
      yield* promise(() => account.invite("Aigul"));
      let [removed, rotated] = [false, false];
      const late = yield* signIn(key, async (request, go) => {
        const asks = request.method === "GET" && request.url.endsWith("/v1/account");
        if (asks && rotated && !removed) {
          // she was still there when this device looked; another one of the owner's removes her, and this one hears of it
          removed = true;
          await account.refresh();
          await account.removePerson(2, "general");
          await late.refresh();
        }
        rotated ||= isRekey(request);
        return go();
      });
      assert.match(yield* refusal(() => late.inviteAgain(2)), /not_found/);
      assert.isTrue(removed);
      assert.deepStrictEqual((yield* promise(() => late.api.open())).members, [1]);
    }),
  );
});

/** Dana's account was made with an email, and she shares it; Timur has one of his own. */
const dana = { email: "dana@example.com", password: oldPassword };
const timur = { email: "timur@example.com", password: oldPassword };

it.layer(layerServer)("an account made with an email", (it) => {
  it.effect("is taken over whole, and deleted after that, though the answer to it is lost", () =>
    Effect.gen(function* () {
      yield* addOldAccounts;
      const db = yield* Database.Database;
      const server = yield* serverUrl;
      const key = newAccountKey();
      const { account, finish } = yield* promise(() => move(new Api(server, key), dana, true));
      // the one way back for as long as nobody has kept the new key
      assert.lengthOf(yield* db.select().from(user), 3);
      const real = globalThis.fetch;
      const fetching = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
        const answer = await real(input, init);
        if (init?.method === "DELETE" && String(input).endsWith("/v1/move")) {
          throw new TypeError("offline");
        }
        return answer;
      });
      const gone = yield* promise(finish).pipe(
        Effect.ensuring(Effect.sync(() => fetching.mockRestore())),
      );
      assert.isTrue(gone);
      assert.lengthOf(yield* db.select().from(user), 1);

      // Read back by another device, it is what the old account was.
      const again = yield* signIn(key);
      assert.deepStrictEqual(again.copy(), account.copy());
      const after = yield* ask(again, 0);
      assert.lengthOf(after.tag ?? [], 21);
      assert.sameMembers(after.transaction?.map((row) => row["outcome"]) ?? [], [30, 12.5]);
      assert.strictEqual(yield* balanceOf(again), 57.5);
      // And it goes on from there.
      const now = Math.floor(Date.now() / 1000);
      const more = expense("00000000-0000-4000-8000-000000000012", 7.5, now);
      yield* ask(again, 0, { transaction: [{ ...more, user: account.member }] });
      assert.strictEqual(yield* balanceOf(again), 50);
    }),
  );

  it.effect("is as it was when a try is cut short, and the next one takes it over", () =>
    Effect.gen(function* () {
      yield* addOldAccounts;
      const server = yield* serverUrl;
      for (const path of ["/v1/accounts", "/v1/vault"]) {
        // The server does it, and its answer is lost; then it cannot be asked either.
        let lost = false;
        const api = new Api(server, newAccountKey(), {
          fetch: async (input, init) => {
            if (lost) {
              throw new TypeError("offline");
            }
            const response = await fetch(input, init);
            lost = init?.method === "POST" && String(input).endsWith(path);
            return lost ? Promise.reject(new TypeError("offline")) : response;
          },
        });
        assert.match(yield* refusal(() => move(api, timur)), /offline/);
      }
      const next = () => move(new Api(server, newAccountKey()), timur);
      const { account, finish } = yield* promise(next);
      assert.isFalse(account.empty);
      assert.isTrue(yield* promise(finish));
      assert.match(yield* refusal(next), /wrong_credentials/);
    }),
  );

  it.effect("stays, as the new one does, when it was written to meanwhile", () =>
    Effect.gen(function* () {
      yield* addOldAccounts;
      const db = yield* Database.Database;
      const api = new Api(yield* serverUrl, newAccountKey());
      const { account, finish } = yield* promise(() => move(api, timur));
      for (const { id } of yield* db.select().from(zenUsers)) {
        yield* db.insert(mcpSchedules).values({ space: id, id: "late" });
      }
      assert.isFalse(yield* promise(finish));
      yield* promise(() => account.refresh());
      assert.lengthOf(yield* db.select().from(user).where(eq(user.email, timur.email)), 1);
    }),
  );

  it.effect("is moved with the logins of others only when that is meant", () =>
    Effect.gen(function* () {
      yield* addOldAccounts;
      const api = new Api(yield* serverUrl, newAccountKey());
      assert.match(yield* refusal(() => move(api, dana)), /has_members/);
      assert.match(yield* refusal(() => api.open()), /401: unauthorized/);
      const { account } = yield* promise(() => move(api, dana, true));
      const people = yield* promise(() => account.people());
      assert.deepStrictEqual(
        people.map(({ name, owner }) => [name, owner]),
        [
          ["dana@example.com", true],
          ["aigul@example.com", false],
        ],
      );
    }),
  );
});
