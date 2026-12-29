// Bank sync end to end over the made-up checkout in testdata/zenplugins: the plugins are bundled
// and run in the host process as real ones are, and reach no network.
import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import * as Json from "../json/Json.ts";
import * as Money from "../money/Money.ts";
import * as Database from "../persistence/Database.ts";
import { bankConnections } from "../persistence/schema/banks.ts";
import { layerApi, layerHttp, layerZenMoney } from "../server.ts";
import * as Suggest from "../suggest/Suggest.ts";
import * as Documents from "../sync/Documents.ts";
import * as Entities from "../sync/entities.ts";
import * as Sync from "../sync/Sync.ts";
import { layerConfig, layerProbeAuth, probeToken, probeUser, seedProbeUser } from "../testing.ts";
import * as Banks from "./Banks.ts";
import * as Connections from "./Connections.ts";
import { decodeKey, seal } from "./seal.ts";

const instrument = (id: number, code: string) =>
  `{"id":${id},"title":"${code}","shortTitle":"${code}","symbol":"${code}","rate":1,"changed":1}`;

/** The seeded login as a ZenMoney user, and three currencies to keep accounts in. */
const seed = Effect.gen(function* () {
  const documents = yield* Documents.Documents;
  yield* seedProbeUser;
  yield* documents.put(Documents.shared, "instrument", "398", 1, instrument(398, "KZT"));
  yield* documents.put(Documents.shared, "instrument", "840", 1, instrument(840, "USD"));
  yield* documents.put(Documents.shared, "instrument", "643", 1, instrument(643, "RUB"));
  yield* documents.put(
    probeUser,
    "user",
    String(probeUser),
    1,
    `{"id":${probeUser},"country":null,"login":null,"parent":null,"countryCode":null,"email":null,"changed":1,"currency":398,"paidTill":0,"monthStartDay":1,"isForecastEnabled":true,"planBalanceMode":"balance","planSettings":"[]","subscription":null,"subscriptionRenewalDate":null}`,
  );
});

/** The server with the recorded token as its only session, and its services within reach. */
const layerServer = Layer.effectDiscard(seed).pipe(
  Layer.provideMerge(layerHttp),
  Layer.provide(layerZenMoney),
  Layer.provideMerge(layerApi),
  Layer.provide(Layer.mergeAll(layerProbeAuth, Suggest.layerTagSuggester)),
  Layer.provideMerge(Database.layer),
  Layer.provideMerge(NodeHttpServer.layerTest),
  Layer.provide(layerConfig("http://localhost")),
  Layer.provideMerge(NodeServices.layer),
);

const money = (text: string) => Option.getOrThrow(Money.parse(text));

const credentials = { login: "alice", password: "secret" };

/** Answers every question of a plugin with the SMS code, and keeps what it was asked and told. */
const interaction = (code: string | null = "1234") => {
  const asked: Array<string> = [];
  const told: Array<string> = [];
  const hooks: Banks.Interaction = {
    ask: (prompt) =>
      Effect.sync(() => {
        asked.push(`${prompt.message} (${prompt.inputType})`);
        return code;
      }),
    alert: (message) => Effect.sync(() => void told.push(message)),
  };
  return { asked, told, hooks };
};

const accountsOf = Effect.gen(function* () {
  const documents = yield* Documents.Documents;
  const stored = yield* documents.ofKinds(probeUser, ["account"]);
  return yield* Effect.forEach(stored, ({ data }) =>
    Schema.decodeUnknownEffect(Entities.Account)(Json.parse(data)),
  );
});

const transactionsOf = Effect.gen(function* () {
  const documents = yield* Documents.Documents;
  const stored = yield* documents.ofKinds(probeUser, ["transaction"]);
  const all = yield* Effect.forEach(stored, ({ data }) =>
    Schema.decodeUnknownEffect(Entities.Transaction)(Json.parse(data)),
  );
  return all.toSorted((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
});

const JobView = Schema.Struct({
  id: Schema.String,
  connection: Schema.String,
  state: Schema.String,
  prompt: Schema.optionalKey(
    Schema.Struct({ id: Schema.Number, message: Schema.String, inputType: Schema.String }),
  ),
  alerts: Schema.optionalKey(Schema.Array(Schema.String)),
  error: Schema.optionalKey(
    Schema.Struct({ name: Schema.String, message: Schema.String, fatal: Schema.Boolean }),
  ),
  summary: Schema.optionalKey(Schema.Record(Schema.String, Schema.Number)),
});
const ConnectionView = Schema.Struct({
  id: Schema.String,
  plugin: Schema.String,
  preferenceKeys: Schema.Array(Schema.String),
  lastSync: Schema.NullOr(Schema.Number),
});
const Refusal = Schema.Struct({ error: Schema.String });

const call = (method: "GET" | "POST" | "DELETE", path: string, body?: unknown) =>
  HttpClientRequest.make(method)(path).pipe(
    HttpClientRequest.bearerToken(probeToken),
    body === undefined ? (request) => request : HttpClientRequest.bodyJsonUnsafe(body),
    HttpClient.execute,
  );

/** Reads the job until it is in one of the states. */
const poll = (
  id: string,
  states: ReadonlyArray<string>,
): Effect.Effect<typeof JobView.Type, unknown, HttpClient.HttpClient> =>
  Effect.gen(function* () {
    const job = yield* HttpClientResponse.schemaBodyJson(JobView)(
      yield* call("GET", `/v1/banks/jobs/${id}`),
    );
    if (states.includes(job.state)) {
      return job;
    }
    yield* Effect.sleep("50 millis");
    return yield* poll(id, states);
  });

const slow = { timeout: 60_000 };

/** Answers a plugin's question for statements with one file of these lines. */
const uploading = (lines: string) => ({
  ask: () => Effect.succeed(JSON.stringify([Buffer.from(lines).toString("base64")])),
  alert: () => Effect.void,
});

const refusal = (response: HttpClientResponse.HttpClientResponse) =>
  Effect.map(HttpClientResponse.schemaBodyJson(Refusal)(response), ({ error }) => [
    response.status,
    error,
  ]);

// Real processes and real time: no test clock.
it.layer(layerServer, { excludeTestServices: true })("bank sync", (it) => {
  it.effect("lists the plugins of the checkout with their settings forms", () =>
    Effect.gen(function* () {
      const banks = yield* Banks.Banks;
      const plugins = yield* banks.plugins;
      // `helpers` has no manifest: it is not a plugin.
      assert.deepStrictEqual(
        plugins.map((plugin) => plugin.id),
        ["fakebank", "nosybank", "pdfbank"],
      );
      const [fake, nosy] = plugins;
      assert.strictEqual(fake?.company, 4624);
      assert.deepStrictEqual(
        fake?.preferences?.map(({ key, kind, required }) => [key, kind, required]),
        [
          ["login", "text", true],
          ["password", "text", true],
          ["currency", "list", false],
          ["savings", "checkbox", false],
          ["startDate", "text", true],
        ],
      );
      assert.strictEqual(nosy?.preferences, null);
    }),
  );

  it.effect("refuses settings the form does not have, and fills the defaults", () =>
    Effect.gen(function* () {
      const banks = yield* Banks.Banks;
      const [fake] = yield* banks.plugins;
      const form = fake?.preferences ?? [];
      assert.deepStrictEqual(yield* Banks.checkPreferences(form, credentials), {
        ...credentials,
        currency: "KZT",
        savings: true,
        startDate: "2026-01-01T00:00:00.000Z",
      });
      assert.deepStrictEqual(
        yield* Banks.checkPreferences(form, { ...credentials, savings: "false", currency: "RUB" }),
        { ...credentials, currency: "RUB", savings: false, startDate: "2026-01-01T00:00:00.000Z" },
      );
      const missing = yield* Effect.flip(Banks.checkPreferences(form, { login: "alice" }));
      assert.deepStrictEqual([missing.key, missing.reason], ["password", "required"]);
      const extra = yield* Effect.flip(Banks.checkPreferences(form, { ...credentials, pin: "1" }));
      assert.deepStrictEqual([extra.key, extra.reason], ["pin", "unknown"]);
      const typed = yield* Effect.flip(Banks.checkPreferences(form, { ...credentials, login: [] }));
      assert.deepStrictEqual([typed.key, typed.reason], ["login", "type"]);

      const unknown = yield* Effect.flip(banks.connect(probeUser, "nobank", {}));
      assert.strictEqual(unknown._tag, "UnknownPlugin");
      // A path is not an id.
      const path = yield* Effect.flip(banks.connect(probeUser, "../fakebank", credentials));
      assert.strictEqual(path._tag, "UnknownPlugin");
    }),
  );

  it.effect(
    "imports a bank's accounts and transactions, then only what changed",
    () =>
      Effect.gen(function* () {
        const banks = yield* Banks.Banks;
        const db = yield* Database.Database;
        const connection = yield* banks.connect(probeUser, "fakebank", credentials);
        assert.deepStrictEqual(connection.preferenceKeys, [
          "currency",
          "login",
          "password",
          "savings",
          "startDate",
        ]);
        // Neither the settings nor the plugin's data are readable in the database.
        const sealed = Effect.map(
          db.select().from(bankConnections).where(eq(bankConnections.id, connection.id)),
          (rows) =>
            Buffer.concat(rows.flatMap((row) => [row.preferences, row.data])).toString("latin1"),
        );
        const before = yield* sealed;
        assert.notInclude(before, "alice");
        assert.notInclude(before, "secret");

        const first = interaction();
        assert.deepStrictEqual(yield* banks.sync(probeUser, connection.id, first.hooks), {
          accountsCreated: 2,
          accountsMatched: 0,
          transactionsCreated: 6,
          transactionsUpdated: 0,
          duplicates: 0,
          skipped: 1,
        });
        assert.deepStrictEqual(first.asked, ["Enter the SMS code (number)"]);
        assert.deepStrictEqual(first.told, ["Signed in"]);
        assert.notInclude(yield* sealed, "fake-session");

        const accounts = yield* accountsOf;
        const card = accounts.find((account) => account.title === "Gold card");
        const current = accounts.find((account) => account.title === "Current account");
        assert.deepStrictEqual(
          [card?.type, card?.instrument, card?.syncID, card?.inBalance, card?.company],
          // ZenMoney's companies are not in this dictionary, so the account names none.
          ["ccard", 398, ["5678"], true, null],
        );
        // A new account corrects its balance: it holds what the bank says, the difference from
        // what the transactions add up to (8330.50) being its start balance.
        assert.deepStrictEqual(
          [card?.enableCorrection, card?.balance, card?.startBalance],
          [true, money("9010.5"), money("680")],
        );
        assert.deepStrictEqual([current?.balance, current?.startBalance], [money("500"), 0n]);

        const transactions = yield* transactionsOf;
        assert.deepStrictEqual(
          transactions.map((t) => [t.date, t.income, t.outcome, t.hold, t.payee]),
          [
            ["2026-11-02", money("10000"), 0n, false, "Employer LLP"],
            ["2026-11-03", 0n, money("989.5"), false, "Cafe"],
            ["2026-11-04", money("500"), money("500"), false, null],
            ["2026-11-05", 0n, money("100"), true, "Taxi"],
            ["2026-11-06", 0n, money("50"), null, null],
            ["2026-11-07", 0n, money("30"), false, null],
          ],
        );
        const [, cafe, transfer, taxi] = transactions;
        assert.deepStrictEqual(
          [cafe?.opOutcome, cafe?.opOutcomeInstrument, cafe?.mcc, cafe?.latitude, cafe?.comment],
          [money("2"), 840, 5812, 43.25, "lunch"],
        );
        assert.deepStrictEqual(
          [cafe?.outcomeBankID, cafe?.incomeBankID, cafe?.viewed, cafe?.incomeAccount],
          ["op2", null, false, card?.id],
        );
        assert.deepStrictEqual(
          [transfer?.outcomeAccount, transfer?.incomeAccount, transfer?.outcomeBankID],
          [card?.id, current?.id, "op3"],
        );
        assert.strictEqual(transfer?.incomeBankID, "op4");

        // The user notes something on the hold.
        const sync = yield* Sync.Sync;
        const encode = Schema.encodeEffect(
          Schema.Struct({
            account: Schema.Array(Entities.Account),
            transaction: Schema.Array(Entities.Transaction),
          }),
        );
        if (card === undefined || taxi === undefined) {
          return assert.fail("nothing was imported");
        }
        yield* sync.push(
          probeUser,
          yield* encode({
            account: [],
            transaction: [{ ...taxi, comment: "to the airport", changed: taxi.changed + 1 }],
          }),
        );

        // The second run: the session is kept, so nobody is asked; the hold settled for more.
        const second = interaction(null);
        assert.deepStrictEqual(yield* banks.sync(probeUser, connection.id, second.hooks), {
          accountsCreated: 0,
          accountsMatched: 2,
          transactionsCreated: 0,
          transactionsUpdated: 1,
          duplicates: 5,
          skipped: 1,
        });
        assert.deepStrictEqual(second.asked, []);
        const settled = (yield* transactionsOf).find((t) => t.id === taxi.id);
        assert.deepStrictEqual(
          [settled?.outcome, settled?.hold, settled?.comment],
          [money("150"), false, "to the airport"],
        );
        assert.lengthOf(yield* transactionsOf, 6);
        const corrected = (yield* accountsOf).find((account) => account.id === card.id);
        assert.deepStrictEqual(
          [corrected?.balance, corrected?.startBalance],
          [money("9010.5"), money("730")],
        );

        const [listed] = yield* banks.connections(probeUser);
        assert.strictEqual(listed?.id, connection.id);
        assert.isNumber(listed?.lastSync);
        // Another user has no such connection.
        const other = yield* Effect.flip(banks.sync(probeUser + 1, connection.id, second.hooks));
        assert.strictEqual(other._tag, "ConnectionNotFound");
        yield* banks.disconnect(probeUser, connection.id);
        assert.lengthOf(yield* banks.connections(probeUser), 0);
        // What it imported stays.
        assert.lengthOf(yield* transactionsOf, 6);
      }),
    slow,
  );

  it.effect(
    "reports a plugin's failure in the plugin's words, and whether the settings are wrong",
    () =>
      Effect.gen(function* () {
        const banks = yield* Banks.Banks;
        const wrong = yield* banks.connect(probeUser, "fakebank", {
          ...credentials,
          password: "x",
        });
        const refused = yield* Effect.flip(banks.sync(probeUser, wrong.id, interaction().hooks));
        assert.deepStrictEqual(
          refused._tag === "PluginFailed" && [refused.kind, refused.detail, refused.fatal],
          ["InvalidPreferencesError", "wrong login or password", true],
        );
        // The message of the error names the class and never quotes the plugin.
        assert.strictEqual(refused.message, "The plugin failed with InvalidPreferencesError");
        yield* banks.disconnect(probeUser, wrong.id);

        const connection = yield* banks.connect(probeUser, "fakebank", credentials);
        const code = yield* Effect.flip(
          banks.sync(probeUser, connection.id, interaction("0").hooks),
        );
        assert.deepStrictEqual(
          code._tag === "PluginFailed" && [code.kind, code.detail, code.fatal],
          ["TemporaryError", "wrong SMS code", false],
        );
        // No answer at all reads as null in the plugin.
        const none = yield* Effect.flip(
          banks.sync(probeUser, connection.id, interaction(null).hooks),
        );
        assert.strictEqual(none._tag, "PluginFailed");
        yield* banks.disconnect(probeUser, connection.id);
      }),
    slow,
  );

  it.effect(
    "keeps a plugin away from the server's secrets, its files and new processes",
    () =>
      Effect.gen(function* () {
        const banks = yield* Banks.Banks;
        // The key the server would have in its environment.
        process.env["AQMONEY_BANKS_KEY"] = "in the environment of the server";
        const connection = yield* banks.connect(probeUser, "nosybank", {});
        yield* banks
          .sync(probeUser, connection.id, interaction().hooks)
          .pipe(Effect.ensuring(Effect.sync(() => delete process.env["AQMONEY_BANKS_KEY"])));
        const account = (yield* accountsOf).find(({ syncID }) => syncID?.includes("0001"));
        assert.strictEqual(
          account?.title,
          "env: read:ERR_ACCESS_DENIED write:ERR_ACCESS_DENIED spawn:ERR_ACCESS_DENIED",
        );
        yield* banks.check("fakebank");
        yield* banks.disconnect(probeUser, connection.id);
      }),
    slow,
  );

  it.effect(
    "runs a sync as a job over HTTP and never answers with a setting",
    () =>
      Effect.gen(function* () {
        const plugins = yield* call("GET", "/v1/banks/plugins");
        assert.strictEqual(plugins.status, 200);
        assert.include(yield* plugins.text, `"key":"password"`);

        const made = yield* call("POST", "/v1/banks/connections", {
          plugin: "fakebank",
          preferences: credentials,
        });
        assert.strictEqual(made.status, 201);
        const madeText = yield* made.text;
        assert.notInclude(madeText, "alice");
        assert.notInclude(madeText, "secret");
        const connection = yield* Schema.decodeUnknownEffect(ConnectionView)(JSON.parse(madeText));
        assert.include(connection.preferenceKeys, "password");

        const started = yield* call("POST", `/v1/banks/connections/${connection.id}/sync`);
        assert.strictEqual(started.status, 202);
        const job = yield* HttpClientResponse.schemaBodyJson(JobView)(started);
        assert.strictEqual(job.state, "running");
        // One sync of a connection at a time.
        const again = yield* call("POST", `/v1/banks/connections/${connection.id}/sync`);
        assert.strictEqual(again.status, 409);

        const waiting = yield* poll(job.id, ["input", "done", "failed"]);
        assert.strictEqual(waiting.state, "input");
        assert.strictEqual(waiting.prompt?.message, "Enter the SMS code");
        const prompt = waiting.prompt?.id ?? 0;
        const stale = yield* call("POST", `/v1/banks/jobs/${job.id}/input`, {
          promptId: prompt + 1,
          value: "1234",
        });
        assert.strictEqual(stale.status, 409);
        const answered = yield* call("POST", `/v1/banks/jobs/${job.id}/input`, {
          promptId: prompt,
          value: "1234",
        });
        assert.strictEqual(answered.status, 204);

        const done = yield* poll(job.id, ["done", "failed"]);
        assert.strictEqual(done.state, "done");
        assert.deepStrictEqual(done.alerts, ["Signed in"]);
        // The accounts are there from the tests above; the transactions are theirs too.
        assert.strictEqual(done.summary?.["accountsMatched"], 2);
        assert.strictEqual(done.summary?.["skipped"], 1);

        const listed = yield* call("GET", "/v1/banks/connections");
        const listedText = yield* listed.text;
        assert.notInclude(listedText, "secret");
        const [first] = yield* Schema.decodeUnknownEffect(Schema.Array(ConnectionView))(
          JSON.parse(listedText),
        );
        assert.isNumber(first?.lastSync);

        // A stored value sealed with another key is not opened, and nothing of it is shown.
        const db = yield* Database.Database;
        const otherKey = decodeKey("ab".repeat(32)) ?? Buffer.alloc(32);
        yield* db
          .update(bankConnections)
          .set({ preferences: seal(otherKey, "{}", `preferences:${connection.id}`) })
          .where(eq(bankConnections.id, connection.id));
        const unreadable = yield* call("GET", "/v1/banks/connections");
        assert.strictEqual(unreadable.status, 500);
        assert.strictEqual(yield* unreadable.text, `{"error":"internal_error"}`);

        const removed = yield* call("DELETE", `/v1/banks/connections/${connection.id}`);
        assert.strictEqual(removed.status, 204);
        const gone = yield* call("DELETE", `/v1/banks/connections/${connection.id}`);
        assert.strictEqual(gone.status, 404);
      }),
    slow,
  );

  it.effect(
    "gives a hand-typed operation the bank's id, so it is not imported again once deleted",
    () =>
      Effect.gen(function* () {
        const banks = yield* Banks.Banks;
        const sync = yield* Sync.Sync;
        const encode = Schema.encodeEffect(
          Schema.Struct({ transaction: Schema.Array(Entities.Transaction) }),
        );
        const cafe = (yield* transactionsOf).find((t) => t.outcomeBankID === "op2");
        if (cafe === undefined) {
          return assert.fail("no cafe from the tests above");
        }
        const rewrite = (change: Partial<Entities.Transaction>) =>
          Effect.flatMap(
            encode({ transaction: [{ ...cafe, ...change, changed: cafe.changed + 10 }] }),
            (writes) => sync.push(probeUser, writes),
          );
        // As if typed by hand: no bank id.
        yield* rewrite({ outcomeBankID: null });
        const connection = yield* banks.connect(probeUser, "fakebank", credentials);
        yield* banks.sync(probeUser, connection.id, interaction().hooks);
        const matched = (yield* transactionsOf).find((t) => t.id === cafe.id);
        assert.strictEqual(matched?.outcomeBankID, "op2");
        yield* banks.disconnect(probeUser, connection.id);
      }),
    slow,
  );

  it.effect(
    "syncs by itself, and stops once the bank needs its user",
    () =>
      Effect.gen(function* () {
        const banks = yield* Banks.Banks;
        const connection = yield* banks.connect(probeUser, "fakebank", credentials);
        yield* banks.setAuto(probeUser, connection.id, true);
        // A first run asks for an SMS code, and nobody is there.
        yield* banks.syncDue;
        const [stopped] = yield* banks.connections(probeUser);
        assert.deepStrictEqual([stopped?.auto, stopped?.lastSync], [false, null]);
        yield* banks.disconnect(probeUser, connection.id);
      }),
    slow,
  );

  it.effect(
    "imports statement files: equal purchases stay two, the same file again adds nothing",
    () =>
      Effect.gen(function* () {
        const banks = yield* Banks.Banks;
        const connection = yield* banks.connect(probeUser, "pdfbank", {});
        const upload = uploading("2026-10-27 -200 7777\n2026-10-27 -200 7777\n");
        const first = yield* banks.sync(probeUser, connection.id, upload);
        const again = yield* banks.sync(probeUser, connection.id, upload);
        assert.deepStrictEqual(
          [first.transactionsCreated, again.transactionsCreated, again.duplicates],
          [2, 0, 2],
        );
        yield* banks.disconnect(probeUser, connection.id);
      }),
    slow,
  );

  it.effect(
    "joins a transfer between two banks, whichever is synced first, and only once",
    () =>
      Effect.gen(function* () {
        const banks = yield* Banks.Banks;
        const one = yield* banks.connect(probeUser, "pdfbank", {});
        const two = yield* banks.connect(probeUser, "pdfbank", {});
        // The second line is a purchase and someone's payment of the same sum: no bank calls
        // either a transfer.
        const sent = uploading("2026-10-28 -5000 1111 transfer\n2026-10-28 -900 1111\n");
        const got = uploading("2026-10-28 5000 2222\n2026-10-28 900 2222\n");
        yield* banks.sync(probeUser, one.id, sent);
        const joining = yield* banks.sync(probeUser, two.id, got);
        assert.deepStrictEqual([joining.transactionsCreated, joining.transactionsUpdated], [1, 1]);
        const again = [
          yield* banks.sync(probeUser, one.id, sent),
          yield* banks.sync(probeUser, two.id, got),
        ];
        assert.deepStrictEqual(
          again.map((summary) => summary.transactionsCreated + summary.transactionsUpdated),
          [0, 0],
        );
        const added = (yield* transactionsOf).filter((t) => t.date === "2026-10-28");
        assert.lengthOf(added, 3);
        const transfers = added.filter((t) => t.incomeAccount !== t.outcomeAccount);
        assert.deepStrictEqual(
          transfers.map((t) => [t.income, t.outcome]),
          [[money("5000"), money("5000")]],
        );
        yield* banks.disconnect(probeUser, one.id);
        yield* banks.disconnect(probeUser, two.id);
      }),
    slow,
  );

  it.effect("answers what is wrong with a request by a code", () =>
    Effect.gen(function* () {
      const anonymous = yield* HttpClient.get("/v1/banks/connections");
      assert.deepStrictEqual(yield* refusal(anonymous), [401, "unauthorized"]);
      const cases: ReadonlyArray<readonly [unknown, number, string]> = [
        [{}, 400, "invalid_request"],
        [{ plugin: "nobank" }, 400, "unknown_plugin"],
        [{ plugin: "fakebank", preferences: { login: "alice" } }, 400, "invalid_preferences"],
        [
          { plugin: "fakebank", preferences: { ...credentials, pin: "1" } },
          400,
          "invalid_preferences",
        ],
      ];
      for (const [body, status, error] of cases) {
        const response = yield* call("POST", "/v1/banks/connections", body);
        assert.deepStrictEqual(yield* refusal(response), [status, error]);
      }
      const missing = "00000000-0000-4000-8000-000000000000";
      assert.deepStrictEqual(
        yield* refusal(yield* call("POST", `/v1/banks/connections/${missing}/sync`)),
        [404, "not_found"],
      );
      assert.deepStrictEqual(yield* refusal(yield* call("GET", `/v1/banks/jobs/${missing}`)), [
        404,
        "not_found",
      ]);
      assert.deepStrictEqual(yield* refusal(yield* call("POST", "/v1/banks/plugins")), [
        405,
        "method_not_allowed",
      ]);
    }),
  );
});

const layerConnections = (key: string | null) =>
  Connections.layer.pipe(
    Layer.provide(Database.layer),
    Layer.provide(layerConfig("http://localhost", key)),
    Layer.provide(NodeServices.layer),
  );

describe("bank connections without a usable key", () => {
  it.effect("stores nothing when the server has no key", () =>
    Effect.gen(function* () {
      const connections = yield* Connections.Connections;
      assert.isFalse(connections.configured);
      const refused = yield* Effect.flip(connections.create(probeUser, "fakebank", credentials));
      assert.strictEqual(refused._tag, "BanksNotConfigured");
      assert.lengthOf(yield* connections.list(probeUser), 0);
    }).pipe(Effect.provide(layerConnections(null))),
  );

  it.effect("does not start with a key that is not 32 bytes", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(
        Effect.provide(
          Effect.gen(function* () {
            yield* Connections.Connections;
          }),
          layerConnections("too short"),
        ),
      );
      assert.strictEqual(failure._tag, "InvalidBanksKey");
    }),
  );
});
