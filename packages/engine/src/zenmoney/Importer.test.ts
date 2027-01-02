import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  debt,
  layerEngine,
  importAccount,
  fullSync,
  signUp,
  space,
  transaction,
  zenmoneyAccount,
} from "./testing.ts";
import type { Call } from "./testing.ts";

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

it.effect("imports an account: instrument ids are ours, the starter data is replaced", () => {
  const calls: Array<Call> = [];
  return Effect.gen(function* () {
    yield* signUp;
    assert.deepStrictEqual(yield* importAccount(), {
      account: 2,
      tag: 1,
      merchant: 0,
      reminder: 0,
      reminderMarker: 0,
      transaction: 1,
      budget: 0,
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

    const sync = yield* Schema.decodeUnknownEffect(FullSync)(yield* fullSync);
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
      layerEngine((call) => {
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
    yield* signUp;
    yield* importAccount();
    const Taken = Schema.Struct({
      account: Schema.Array(Schema.Struct({ enableCorrection: Schema.Boolean })),
      transaction: Schema.Array(
        Schema.Struct({
          tag: Schema.NullOr(Schema.Array(Schema.String)),
          originalPayee: Schema.NullOr(Schema.String),
        }),
      ),
    });
    const sync = yield* Schema.decodeUnknownEffect(Taken)(yield* fullSync);
    assert.deepStrictEqual(
      sync.account.map((row) => row.enableCorrection),
      [false, false],
    );
    assert.deepStrictEqual(sync.transaction, [{ tag: null, originalPayee: null }]);
  }).pipe(Effect.provide(layerEngine(answering(account))));
});

it.effect("refuses a second import", () =>
  Effect.gen(function* () {
    yield* signUp;
    yield* importAccount();
    assert.strictEqual((yield* Effect.flip(importAccount()))._tag, "AccountNotEmpty");
  }).pipe(Effect.provide(layerEngine(answering(zenmoneyAccount)))),
);

it.effect("reports a token ZenMoney refuses", () =>
  Effect.gen(function* () {
    yield* signUp;
    assert.strictEqual((yield* Effect.flip(importAccount()))._tag, "TokenRejected");
  }).pipe(Effect.provide(layerEngine(() => new Response("Unauthorized", { status: 401 })))),
);

it.effect("reports ZenMoney's outage and an answer that is not a diff", () => {
  let answer = new Response("", { status: 503 });
  return Effect.gen(function* () {
    yield* signUp;
    assert.include(yield* Effect.flip(importAccount()), {
      _tag: "ZenMoneyUnavailable",
      reason: "request",
    });
    answer = new Response("<html>maintenance</html>");
    assert.include(yield* Effect.flip(importAccount()), {
      _tag: "ZenMoneyUnavailable",
      reason: "response",
    });
  }).pipe(Effect.provide(layerEngine(() => answer)));
});

it.effect("refuses an account in a currency that has no instrument here, and changes nothing", () =>
  Effect.gen(function* () {
    yield* signUp;
    for (let attempt = 0; attempt < 2; attempt++) {
      const error = yield* Effect.flip(importAccount());
      assert.strictEqual(error._tag, "UnknownInstrument");
      if (error._tag === "UnknownInstrument") {
        assert.deepStrictEqual(error.codes, ["BTC"]);
      }
    }
  }).pipe(
    Effect.provide(
      layerEngine(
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
    yield* signUp;
    yield* importAccount();
  }).pipe(
    Effect.provide(
      layerEngine(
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
    yield* signUp;
    assert.deepStrictEqual(yield* importAccount(), {
      account: 3,
      tag: 1,
      merchant: 0,
      reminder: 0,
      reminderMarker: 0,
      transaction: 2,
      budget: 0,
    });
  }).pipe(
    Effect.provide(
      layerEngine(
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
    yield* signUp;
    assert.include(yield* Effect.flip(importAccount()), {
      _tag: "InvalidZenMoneyData",
      detail:
        'Invalid property "type" in object Account 0f0f0f0f-0000-4000-8000-000000000004. Wrong value',
    });
    const sync = yield* Schema.decodeUnknownEffect(
      Schema.Struct({
        account: FullSync.fields.account,
        tag: FullSync.fields.tag,
        transaction: Schema.optionalKey(FullSync.fields.transaction),
      }),
    )(yield* fullSync);
    assert.deepStrictEqual(
      sync.account.map(({ title }) => title),
      ["Долги"],
    );
    assert.lengthOf(sync.tag, 21);
    assert.isUndefined(sync.transaction);
  }).pipe(
    Effect.provide(
      layerEngine(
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
