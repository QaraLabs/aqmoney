// An account as an app has it open: the rules run in the app, and this server keeps what it cannot read.
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { OpenAccount } from "@aqmoney/engine/account/OpenAccount.ts";
import { newAccountKey } from "@aqmoney/engine/vault/accountKey.ts";
import { Api, readOldAccount } from "@aqmoney/engine/vault/api.ts";
import { randomBytes } from "@aqmoney/engine/vault/primitives.ts";
import type { Bytes } from "@aqmoney/engine/vault/primitives.ts";
import { Vault } from "@aqmoney/engine/vault/Vault.ts";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as HttpServer from "effect/http/HttpServer";

import * as Auth from "../auth/Auth.ts";
import * as Dictionary from "../dictionary/Dictionary.ts";
import { layerAdmin, layerApp } from "../server.ts";
import { layerConfig } from "../testing.ts";

const layerServer = layerApp.pipe(
  Layer.provideMerge(layerAdmin),
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provide(layerConfig("http://localhost")),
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
  const account = yield* promise(() => OpenAccount.create(new Api(server, key)));
  yield* promise(() => account.start(ruble, "en"));
  return { account, key };
});
const signIn = (key: Bytes) =>
  Effect.flatMap(serverUrl, (server) => promise(() => OpenAccount.signIn(new Api(server, key))));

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

const Old = Schema.fromJsonString(
  Schema.Record(
    Schema.String,
    Schema.Union([Schema.Number, Schema.Array(Schema.Record(Schema.String, Schema.Unknown))]),
  ),
);
const decodeOld = Schema.decodeUnknownSync(Old);

/** A diff of an account this server can read, as JSON text. */
const old = Effect.fnUntraced(function* (token: string, body: string) {
  const server = yield* serverUrl;
  const answer = yield* promise(async () => {
    const response = await fetch(`${server}/v8/diff/`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body,
    });
    return { status: response.status, text: await response.text() };
  });
  assert.strictEqual(answer.status, 200, answer.text);
  return decodeOld(answer.text);
});

/** Rows in a stable order, without their `changed`: a diff moves it to the clock of the one who asks. */
const sorted = (rows: unknown) =>
  (Array.isArray(rows) ? rows : [])
    .map((row) => JSON.stringify(row).replace(/"changed":\d+,/, ""))
    .toSorted((a, b) => a.localeCompare(b));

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

  it.effect("gives the device to store only a key that opens what it has", () =>
    Effect.gen(function* () {
      const key = newAccountKey();
      const server = yield* serverUrl;
      const api = new Api(server, key);
      const mac = yield* promise(() => OpenAccount.create(api));
      yield* promise(() => mac.start(ruble, "en"));
      const place = mac.unstored().place ?? assert.fail();
      mac.stored(mac.unstored());

      // The phone gives the account a new key, and then another that does not fit the entry it came with.
      const { keyring } = place;
      const phone = new Vault(keyring.vault, keyring, api.store, async () => keyring);
      const rotate = (sealedBy: Bytes) =>
        phone.rotate(randomBytes(32), async (next, copy) => {
          const given = { ...keyring, ...next, key: sealedBy.length > 0 ? sealedBy : next.key };
          await api.rekey(1, { keyring: given, epoch: { copy, links: new Map() } });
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

  it.effect("takes over an account made with an email, whole", () =>
    Effect.gen(function* () {
      const auth = yield* Auth.Auth;
      const dictionary = yield* Dictionary.Dictionary;
      yield* dictionary.storeRates("2026-12-01", new Map([["USD", "80"]]));
      yield* auth.createUser({
        email: "dana@example.com",
        name: "Dana",
        password: Redacted.make("a long test password"),
        currency: "USD",
        countryCode: undefined,
      });
      const server = yield* serverUrl;
      const token = Redacted.value((yield* auth.createToken("dana@example.com")).token);
      const now = Math.floor(Date.now() / 1000);
      const empty = { currentClientTimestamp: now, serverTimestamp: 0 };
      yield* old(token, JSON.stringify(empty));
      const before = yield* old(
        token,
        JSON.stringify({
          ...empty,
          account: [{ ...cash, user: 1_000_001 }],
          transaction: [
            { ...expense("00000000-0000-4000-8000-000000000011", 30, now), user: 1_000_001 },
          ],
        }),
      );

      const moved = yield* promise(() =>
        readOldAccount(server, { email: "dana@example.com", password: "a long test password" }),
      );
      const key = newAccountKey();
      const account = yield* promise(() => OpenAccount.moveIn(new Api(server, key), moved));
      assert.strictEqual(account.member, 1_000_001);
      // Read back by another device, it is what the old account was.
      const again = yield* signIn(key);
      assert.deepStrictEqual(again.copy(), account.copy());
      const after = yield* ask(again, 0);
      for (const kind of ["user", "account", "tag", "transaction"] as const) {
        assert.deepStrictEqual(sorted(after[kind]), sorted(before[kind]), kind);
      }
      // And it goes on from there.
      yield* ask(again, 0, {
        transaction: [
          { ...expense("00000000-0000-4000-8000-000000000012", 5, now), user: 1_000_001 },
        ],
      });
      assert.strictEqual(yield* balanceOf(again), 65);
    }),
  );
});
