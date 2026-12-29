import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import {
  debt,
  layerServer,
  post,
  signUp,
  space,
  transaction,
  webOrigin,
  zenmoneyAccount,
} from "./testing.ts";
import type { Call } from "./testing.ts";

const path = "/v1/import/zenmoney";

const answering = (body: unknown) => () => new Response(JSON.stringify(body));

/** What these tests read of a full sync. */
const FullSync = Schema.Struct({
  user: Schema.Array(
    Schema.Struct({
      id: Schema.Number,
      country: Schema.NullOr(Schema.Number),
      currency: Schema.Number,
      monthStartDay: Schema.Number,
    }),
  ),
  account: Schema.Array(
    Schema.Struct({
      title: Schema.String,
      instrument: Schema.Number,
      user: Schema.Number,
      balance: Schema.Number,
    }),
  ),
  tag: Schema.Array(Schema.Struct({ title: Schema.String })),
  transaction: Schema.Array(
    Schema.Struct({ outcomeInstrument: Schema.Number, deleted: Schema.Boolean }),
  ),
});

const fullSync = <A, I>(token: string, schema: Schema.Codec<A, I>) =>
  HttpClientRequest.post("/v8/diff/").pipe(
    HttpClientRequest.bearerToken(token),
    HttpClientRequest.bodyJsonUnsafe({ currentClientTimestamp: 1_800_000_000, serverTimestamp: 0 }),
    HttpClient.execute,
    Effect.flatMap(HttpClientResponse.schemaBodyJson(schema)),
  );

it.effect("imports an account: instrument ids are ours, the starter data is replaced", () => {
  const calls: Array<Call> = [];
  return Effect.gen(function* () {
    const token = yield* signUp;
    const imported = yield* post(path, token, { token: "zenmoney-secret" });
    assert.deepStrictEqual(imported, {
      status: 200,
      json: {
        imported: {
          account: 2,
          tag: 1,
          merchant: 0,
          reminder: 0,
          reminderMarker: 0,
          transaction: 1,
          budget: 0,
        },
      },
    });
    // One request, to ZenMoney, with the token and a full sync's cursor.
    assert.deepStrictEqual(
      calls.map(({ authorization, url }) => ({ authorization, url })),
      [{ url: "https://api.zenmoney.ru/v8/diff/", authorization: "Bearer zenmoney-secret" }],
    );
    assert.deepStrictEqual(JSON.parse(calls[0]?.body ?? ""), {
      currentClientTimestamp: 1_800_000_000,
      serverTimestamp: 0,
    });

    const sync = yield* fullSync(token, FullSync);
    assert.deepStrictEqual(
      sync.account.toSorted((a, b) => a.title.localeCompare(b.title)),
      [
        { title: "Debt", instrument: 643, user: space, balance: 0 },
        // 100 at the start, less the one live expense.
        { title: "Wallet", instrument: 840, user: space, balance: 87.5 },
      ],
    );
    assert.deepStrictEqual(sync.tag, [{ title: "Imported" }]);
    // The soft-deleted transaction is left behind.
    assert.deepStrictEqual(sync.transaction, [{ outcomeInstrument: 840, deleted: false }]);
    // ZenMoney's settings under our ids; its country id means nothing here.
    assert.deepStrictEqual(sync.user, [
      { id: space, country: null, currency: 840, monthStartDay: 5 },
    ]);
  }).pipe(
    Effect.provide(
      layerServer((call) => {
        calls.push(call);
        return new Response(JSON.stringify(zenmoneyAccount));
      }),
    ),
  );
});

it.effect("takes ZenMoney's objects as they are", () => {
  // Uncategorised on purpose: a new transaction with this payee would be given the cafe category.
  const uncategorised = {
    ...transaction("0f0f0f0f-0000-4000-8000-000000000022", false),
    tag: null,
    payee: "McDonalds",
  };
  const account = {
    ...zenmoneyAccount,
    tag: zenmoneyAccount.tag.map((tag) => ({ ...tag, title: "Кафе и рестораны" })),
    account: zenmoneyAccount.account.map((row) =>
      row.type === "cash" ? { ...row, type: "emoney" } : row,
    ),
    transaction: [uncategorised],
  };
  return Effect.gen(function* () {
    const token = yield* signUp;
    assert.strictEqual((yield* post(path, token, { token: "t" })).status, 200);
    const Taken = Schema.Struct({
      account: Schema.Array(Schema.Struct({ enableCorrection: Schema.Boolean })),
      transaction: Schema.Array(
        Schema.Struct({
          tag: Schema.NullOr(Schema.Array(Schema.String)),
          originalPayee: Schema.NullOr(Schema.String),
        }),
      ),
    });
    const sync = yield* fullSync(token, Taken);
    assert.deepStrictEqual(
      sync.account.map((row) => row.enableCorrection),
      [false, false],
    );
    assert.deepStrictEqual(sync.transaction, [{ tag: null, originalPayee: null }]);
  }).pipe(Effect.provide(layerServer(answering(account))));
});

it.effect("refuses a second import", () =>
  Effect.gen(function* () {
    const token = yield* signUp;
    assert.strictEqual((yield* post(path, token, { token: "t" })).status, 200);
    assert.deepStrictEqual(yield* post(path, token, { token: "t" }), {
      status: 409,
      json: { error: "account_not_empty" },
    });
  }).pipe(Effect.provide(layerServer(answering(zenmoneyAccount)))),
);

it.effect("reports a token ZenMoney refuses", () =>
  Effect.gen(function* () {
    const token = yield* signUp;
    assert.deepStrictEqual(yield* post(path, token, { token: "bad" }), {
      status: 422,
      json: { error: "zenmoney_token_rejected" },
    });
  }).pipe(Effect.provide(layerServer(() => new Response("Unauthorized", { status: 401 })))),
);

it.effect("reports ZenMoney's outage and an answer that is not a diff", () => {
  let answer = new Response("", { status: 503 });
  return Effect.gen(function* () {
    const token = yield* signUp;
    assert.deepStrictEqual(yield* post(path, token, { token: "t" }), {
      status: 502,
      json: { error: "zenmoney_unavailable" },
    });
    answer = new Response("<html>maintenance</html>");
    assert.deepStrictEqual(yield* post(path, token, { token: "t" }), {
      status: 502,
      json: { error: "zenmoney_unexpected_response" },
    });
  }).pipe(Effect.provide(layerServer(() => answer)));
});

it.effect("refuses an account in a currency that has no instrument here, and changes nothing", () =>
  Effect.gen(function* () {
    const token = yield* signUp;
    const refused = { status: 422, json: { error: "unknown_instrument", codes: ["BTC"] } };
    assert.deepStrictEqual(yield* post(path, token, { token: "t" }), refused);
    // Not "account_not_empty": the failed import left the account as it was.
    assert.deepStrictEqual(yield* post(path, token, { token: "t" }), refused);
  }).pipe(
    Effect.provide(
      layerServer(
        answering({
          ...zenmoneyAccount,
          instrument: [{ id: 1, shortTitle: "BTC" }, zenmoneyAccount.instrument[1]],
        }),
      ),
    ),
  ),
);

it.effect("is not held up by a currency of ZenMoney's dictionary that no object uses", () =>
  Effect.gen(function* () {
    const token = yield* signUp;
    assert.strictEqual((yield* post(path, token, { token: "t" })).status, 200);
  }).pipe(
    Effect.provide(
      layerServer(
        answering({
          ...zenmoneyAccount,
          instrument: [...zenmoneyAccount.instrument, { id: 9, shortTitle: "ETH" }],
        }),
      ),
    ),
  ),
);

it.effect("imports several debt accounts as they are", () => {
  const second = { ...debt("0f0f0f0f-0000-4000-8000-000000000003", 2), user: 777 };
  const lent = {
    ...transaction("0f0f0f0f-0000-4000-8000-000000000022", false),
    incomeAccount: second.id,
  };
  return Effect.gen(function* () {
    const token = yield* signUp;
    const imported = yield* post(path, token, { token: "t" });
    assert.strictEqual(imported.status, 200);
    assert.deepInclude(imported.json, {
      imported: {
        account: 3,
        tag: 1,
        merchant: 0,
        reminder: 0,
        reminderMarker: 0,
        transaction: 2,
        budget: 0,
      },
    });
  }).pipe(
    Effect.provide(
      layerServer(
        answering({
          ...zenmoneyAccount,
          account: [...zenmoneyAccount.account, second],
          transaction: [...zenmoneyAccount.transaction, lent],
        }),
      ),
    ),
  );
});

it.effect("reports what the sync engine refuses of ZenMoney's data, and stores none of it", () =>
  Effect.gen(function* () {
    const token = yield* signUp;
    assert.deepStrictEqual(yield* post(path, token, { token: "t" }), {
      status: 422,
      json: {
        error: "invalid_zenmoney_data",
        message:
          'Invalid property "type" in object Account 0f0f0f0f-0000-4000-8000-000000000004. Wrong value',
      },
    });
    // The starter data still: the debt account, the categories and no transaction.
    const sync = yield* fullSync(
      token,
      Schema.Struct({
        account: FullSync.fields.account,
        tag: FullSync.fields.tag,
        transaction: Schema.optionalKey(FullSync.fields.transaction),
      }),
    );
    assert.deepStrictEqual(
      sync.account.map(({ title }) => title),
      ["Долги"],
    );
    assert.lengthOf(sync.tag, 21);
    assert.isUndefined(sync.transaction);
  }).pipe(
    Effect.provide(
      layerServer(
        answering({
          ...zenmoneyAccount,
          account: [
            ...zenmoneyAccount.account,
            { ...debt("0f0f0f0f-0000-4000-8000-000000000004", 2), type: "piggy" },
          ],
        }),
      ),
    ),
  ),
);

it.effect("answers bad requests without asking ZenMoney", () => {
  let asked = 0;
  return Effect.gen(function* () {
    const token = yield* signUp;
    assert.deepStrictEqual(yield* post(path, token, { token: "" }), {
      status: 400,
      json: { error: "invalid_request" },
    });
    assert.deepStrictEqual(yield* post(path, undefined, { token: "t" }), {
      status: 401,
      json: { error: "unauthorized" },
    });
    assert.deepStrictEqual(yield* post(path, "not-a-session-token", { token: "t" }), {
      status: 401,
      json: { error: "unauthorized" },
    });
    const get = yield* HttpClient.get(path, { headers: { authorization: `Bearer ${token}` } });
    assert.strictEqual(get.status, 405);
    // The web app's preflight is answered for its origin.
    const preflight = yield* HttpClientRequest.options(path).pipe(
      HttpClientRequest.setHeaders({
        origin: webOrigin,
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization,content-type",
      }),
      HttpClient.execute,
    );
    assert.strictEqual(preflight.status, 204);
    assert.strictEqual(preflight.headers["access-control-allow-origin"], webOrigin);
    assert.strictEqual(asked, 0);
  }).pipe(
    Effect.provide(
      layerServer(() => {
        asked += 1;
        return new Response(JSON.stringify(zenmoneyAccount));
      }),
    ),
  );
});
