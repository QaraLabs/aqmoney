// Behaviours the recordings do not exercise directly; the recorded ones are in replay.test.ts.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";

import * as Json from "../json/Json.ts";
import * as Database from "../persistence/Database.ts";
import { layerConfig } from "../testing.ts";
import * as Suggest from "../suggest/Suggest.ts";
import * as Documents from "./Documents.ts";
import * as Sync from "./Sync.ts";
import { parseDate } from "./validation.ts";

const space = 1000001;
const acc1 = "00000000-0000-4000-8000-000000000001";
const acc2 = "00000000-0000-4000-8000-000000000002";
const tx1 = "00000000-0000-4000-8000-000000000011";
const tx2 = "00000000-0000-4000-8000-000000000012";

/** The engine over a database of its own. */
const layerEngine = Sync.layer.pipe(
  Layer.provideMerge(Documents.layer),
  Layer.provide(Suggest.layerTagSuggester),
  Layer.provide(Database.layer),
  Layer.provide(layerConfig("http://localhost")),
  Layer.provide(NodeServices.layer),
);

const now = Effect.map(Clock.currentTimeMillis, (millis) => Math.floor(millis / 1000));
const later = TestClock.adjust("10 seconds");

/** A fresh engine with one instrument and the user, at a fixed time. */
const engine = <A, E>(test: Effect.Effect<A, E, Sync.Sync | Documents.Documents>) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(1800000000 * 1000);
    const documents = yield* Documents.Documents;
    yield* documents.put(
      Documents.shared,
      "instrument",
      "643",
      1,
      '{"id":643,"title":"Ruble","shortTitle":"RUB","symbol":"₽","rate":1,"changed":1}',
    );
    yield* documents.put(
      space,
      "user",
      String(space),
      1,
      `{"id":${space},"country":null,"login":null,"parent":null,"countryCode":null,"email":null,"changed":1,"currency":643,"paidTill":0,"monthStartDay":1,"isForecastEnabled":true,"planBalanceMode":"balance","planSettings":"[]","subscription":null,"subscriptionRenewalDate":null}`,
    );
    return yield* test;
  }).pipe(Effect.provide(layerEngine));

type Sent = Record<string, unknown>;

const account = (id: string, type: string, startBalance: number): Sent => ({
  id,
  user: space,
  role: null,
  private: false,
  changed: 1,
  instrument: 643,
  title: id,
  startBalance,
  balance: 0,
  type,
  company: null,
  enableSMS: false,
  syncID: null,
  archive: false,
  inBalance: true,
  creditLimit: 0,
  enableCorrection: false,
  ...(type === "loan" || type === "deposit"
    ? {
        startDate: "2026-01-01",
        endDateOffset: 12,
        endDateOffsetInterval: "month",
        capitalization: true,
        percent: 10.5,
        payoffStep: 1,
        payoffInterval: "month",
      }
    : {}),
});

const transaction = (id: string, from: string, to: string, amount: number): Sent => ({
  id,
  user: space,
  created: 1,
  changed: 1,
  incomeAccount: to,
  incomeInstrument: 643,
  income: from === to ? 0 : amount,
  outcomeAccount: from,
  outcomeInstrument: 643,
  outcome: amount,
  tag: null,
  merchant: null,
  payee: null,
  comment: null,
  date: "2026-12-05",
  reminderMarker: null,
  incomeBankID: null,
  outcomeBankID: null,
  opIncome: null,
  opOutcome: null,
  opIncomeInstrument: null,
  opOutcomeInstrument: null,
  latitude: null,
  longitude: null,
  deleted: false,
});

const tag = (id: string, parent: string | null, changed: number): Sent => ({
  id,
  changed,
  user: space,
  title: id,
  parent,
  showIncome: false,
  showOutcome: true,
});

const deletion = (object: string, id: string) => ({
  deletion: [{ id, object, stamp: 1, user: space }],
});

/** A list of the response; an entity without rows has no key. */
const list = <S extends Schema.Top>(item: S) =>
  Schema.Array(item).pipe(Schema.withDecodingDefaultKey(Effect.succeed([])));

/** What the tests read of a response. */
const Response = Schema.fromJsonString(
  Schema.Struct({
    serverTimestamp: Schema.Number,
    instrument: list(Schema.Unknown),
    user: list(Schema.Unknown),
    account: list(
      Schema.Struct({
        id: Schema.String,
        title: Schema.String,
        type: Schema.String,
        balance: Schema.Number,
        changed: Schema.Number,
        enableCorrection: Schema.Boolean,
      }),
    ),
    tag: list(Schema.Struct({ id: Schema.String, parent: Schema.NullOr(Schema.String) })),
    transaction: list(
      Schema.Struct({
        id: Schema.String,
        deleted: Schema.Boolean,
        tag: Schema.NullOr(Schema.Array(Schema.String)),
      }),
    ),
    deletion: list(Schema.Unknown),
  }),
);

/** One diff request with the cursor, what it pushes, and the client's clock (the server's unless given). */
const sync = Effect.fn("test.sync")(function* (cursor: number, extra: Sent = {}, client?: number) {
  const engine = yield* Sync.Sync;
  const body = Json.parse(
    JSON.stringify({
      serverTimestamp: cursor,
      currentClientTimestamp: client ?? (yield* now),
      ...extra,
    }),
  );
  assert.isTrue(Json.isMembers(body));
  const result = yield* engine.diff(space, Json.isMembers(body) ? body : {});
  return yield* Schema.decodeUnknownEffect(Response)(result.body);
});

const decodeDocument = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
);

/** A stored document. */
const read = Effect.fnUntraced(function* (kind: string, id: string) {
  const documents = yield* Documents.Documents;
  return yield* decodeDocument(yield* documents.get(space, kind, id));
});

describe("Sync", () => {
  it.effect("answers a full sync, an incremental one and forceFetch", () =>
    engine(
      Effect.gen(function* () {
        yield* sync(0, {
          account: [account(acc1, "cash", 100)],
          transaction: [transaction(tx1, acc1, acc1, 5)],
        });
        yield* later;
        yield* sync(yield* now, deletion("transaction", tx1));
        yield* later;
        const full = yield* sync(0);
        assert.deepStrictEqual(
          [full.instrument.length, full.user.length, full.account.length, full.deletion.length],
          [1, 1, 1, 0],
        );
        // The soft-deleted transaction is in a full sync.
        assert.deepStrictEqual(
          full.transaction.map((row) => row.deleted),
          [true],
        );
        const none = yield* sync(yield* now);
        assert.strictEqual(
          none.account.length + none.transaction.length + none.instrument.length,
          0,
        );
        const forced = yield* sync(yield* now, { forceFetch: ["account"] });
        assert.deepStrictEqual([forced.account.length, forced.transaction.length], [1, 0]);
      }),
    ),
  );

  it.effect(
    "gives a new transaction with a payee a suggested tag, but not a transfer or a debt",
    () =>
      engine(
        Effect.gen(function* () {
          const debt = "00000000-0000-4000-8000-000000000003";
          const cafe = "00000000-0000-4000-8000-000000000021";
          const tx3 = "00000000-0000-4000-8000-000000000013";
          const paid = (id: string, to: string) => ({
            ...transaction(id, acc1, to, 5),
            payee: "McDonalds",
          });
          const response = yield* sync(1, {
            account: [account(acc1, "cash", 0), account(acc2, "cash", 0), account(debt, "debt", 0)],
            tag: [{ ...tag(cafe, null, 1), title: "Кафе и рестораны" }],
            transaction: [paid(tx1, acc1), paid(tx2, acc2), paid(tx3, debt)],
          });
          assert.deepStrictEqual(
            Object.fromEntries(response.transaction.map((row) => [row.id, row.tag])),
            { [tx1]: [cafe], [tx2]: null, [tx3]: null },
          );
        }),
      ),
  );

  it.effect("leaves a loan's startBalance out of its balance", () =>
    engine(
      Effect.gen(function* () {
        const response = yield* sync(1, {
          account: [account(acc1, "loan", 50000), account(acc2, "cash", 0)],
          transaction: [transaction(tx1, acc2, acc1, 1000)],
        });
        assert.deepStrictEqual(
          Object.fromEntries(response.account.map((row) => [row.id, row.balance])),
          { [acc1]: 1000, [acc2]: -1000 },
        );
      }),
    ),
  );

  it.effect("stores nothing of a push that fails", () =>
    engine(
      Effect.gen(function* () {
        const error = yield* Effect.flip(
          sync(1, {
            account: [account(acc1, "cash", 0)],
            transaction: [transaction(tx1, acc1, acc1, 5), transaction(tx2, acc1, acc1, 0)],
          }),
        );
        assert.strictEqual(error._tag, "ValidationError");
        assert.match(error.message, /cannot be equal to zero/);
        const full = yield* sync(0);
        assert.strictEqual(full.account.length + full.transaction.length, 0);
      }),
    ),
  );

  it.effect("refuses an object without its required properties", () =>
    engine(
      Effect.gen(function* () {
        const error = yield* Effect.flip(sync(1, { account: [{ id: acc1 }] }));
        assert.strictEqual(error._tag, "ValidationError");
      }),
    ),
  );

  it.effect("keeps a deleted id deleted", () =>
    engine(
      Effect.gen(function* () {
        yield* sync(1, { account: [account(acc1, "cash", 0)] });
        yield* later;
        yield* sync(1, deletion("account", acc1));
        yield* later;
        const response = yield* sync((yield* now) - 1, { account: [account(acc1, "cash", 0)] });
        assert.lengthOf(response.account, 0);
      }),
    ),
  );

  it.effect("answers in the client's clock", () =>
    engine(
      Effect.gen(function* () {
        const server = yield* now;
        // A title that looks like the property must not be taken for it.
        const sent = { ...account(acc1, "cash", 0), title: '"changed":5' };
        const response = yield* sync(1, { account: [sent] }, server - 3600);
        assert.strictEqual(response.serverTimestamp, server);
        assert.strictEqual(response.account[0]?.changed, server - 3600);
        assert.strictEqual(response.account[0]?.title, '"changed":5');
      }),
    ),
  );

  it.effect("applies a server-side push with the same rules", () =>
    engine(
      Effect.gen(function* () {
        const engine = yield* Sync.Sync;
        yield* engine.push(space, {
          account: [account(acc1, "cash", 10)],
          transaction: [transaction(tx1, acc1, acc1, 2.5)],
        });
        const full = yield* sync(0);
        assert.deepStrictEqual(
          full.account.map((row) => row.balance),
          [7.5],
        );
      }),
    ),
  );

  it.effect("applies an equal time and drops an older one", () =>
    engine(
      Effect.gen(function* () {
        yield* sync(1, { account: [account(acc1, "cash", 0)] });
        const stored = yield* now;
        yield* sync(1, {
          account: [{ ...account(acc1, "cash", 0), changed: stored - 1, title: "older" }],
        });
        const response = yield* sync(0, {
          account: [{ ...account(acc1, "cash", 0), changed: stored, title: "tie" }],
        });
        assert.strictEqual(response.account[0]?.title, "tie");
      }),
    ),
  );

  it.effect("drops a stale edit of a row whose account was deleted", () =>
    engine(
      Effect.gen(function* () {
        yield* sync(1, {
          account: [account(acc1, "cash", 0), account(acc2, "cash", 0)],
          transaction: [transaction(tx1, acc1, acc2, 5)],
        });
        yield* later;
        yield* sync(1, deletion("account", acc1));
        // Another device edited the transaction offline and pushes after the deletion: it must
        // not be locked out by a relation error.
        const edit = { ...transaction(tx1, acc1, acc2, 7), changed: (yield* now) - 5 };
        yield* sync(1, { transaction: [edit] });
      }),
    ),
  );

  it.effect("fails a server-side push of a stale object and writes nothing", () =>
    engine(
      Effect.gen(function* () {
        const engine = yield* Sync.Sync;
        const start = yield* now;
        yield* sync(1, { account: [account(acc1, "cash", 0)] });
        yield* later;
        yield* sync(1, {
          account: [{ ...account(acc1, "cash", 0), changed: yield* now, title: "from a client" }],
        });
        const error = yield* Effect.flip(
          engine.push(space, {
            account: [{ ...account(acc1, "cash", 0), changed: start, title: "stale" }],
          }),
        );
        assert.strictEqual(error._tag, "Conflict");
        assert.strictEqual((yield* sync(0)).account[0]?.title, "from a client");
      }),
    ),
  );

  it.effect("keeps the tag tree at two levels", () =>
    engine(
      Effect.gen(function* () {
        const a = "00000000-0000-4000-8000-0000000000a1";
        const b = "00000000-0000-4000-8000-0000000000b1";
        const c = "00000000-0000-4000-8000-0000000000c1";
        yield* sync(1, { tag: [tag(a, null, 1), tag(b, a, 1), tag(c, null, 1)] });
        yield* later;
        yield* sync(1, { tag: [tag(a, c, yield* now)] });
        yield* later;
        const response = yield* sync(0, { tag: [tag(c, a, yield* now)] });
        // A moved tag takes its children along, and a cycle is cut.
        assert.deepStrictEqual(
          Object.fromEntries(response.tag.map((row) => [row.id, row.parent])),
          {
            [a]: c,
            [b]: c,
            [c]: null,
          },
        );
      }),
    ),
  );

  it.effect(
    "takes a child tag before its parent, and an edit of it next to the parent's move",
    () =>
      engine(
        Effect.gen(function* () {
          const a = "00000000-0000-4000-8000-0000000000a1";
          const b = "00000000-0000-4000-8000-0000000000b1";
          const c = "00000000-0000-4000-8000-0000000000c1";
          const created = yield* sync(1, { tag: [tag(b, a, 1), tag(a, null, 1), tag(c, null, 1)] });
          assert.strictEqual(created.tag.find((row) => row.id === b)?.parent, a);
          yield* later;
          // The edit was made before the push: the move must not make it stale.
          const edited = (yield* now) - 5;
          yield* sync(1, {
            tag: [tag(a, c, edited), { ...tag(b, a, edited), title: "edited" }],
          });
          const stored = yield* read("tag", b);
          assert.deepStrictEqual([stored["title"], stored["parent"]], ["edited", c]);
        }),
      ),
  );

  it.effect("keeps a debt in the currency of the account the money moved on", () =>
    engine(
      Effect.gen(function* () {
        const dollars = { ...account(acc1, "cash", 0), instrument: 840 };
        yield* sync(1, {
          account: [dollars, account(acc2, "debt", 0)],
          transaction: [{ ...transaction(tx1, acc1, acc2, 30), payee: " Masha " }],
        });
        const lent = yield* read("transaction", tx1);
        assert.deepStrictEqual(
          [lent["incomeInstrument"], lent["outcomeInstrument"], lent["payee"]],
          [840, 840, "Masha"],
        );
        yield* later;
        // The account's new currency is the debt's too.
        yield* sync(1, { account: [{ ...dollars, instrument: 398, changed: yield* now }] });
        const moved = yield* read("transaction", tx1);
        assert.deepStrictEqual([moved["incomeInstrument"], moved["outcomeInstrument"]], [398, 398]);
      }),
    ),
  );

  it.effect("protects the debt account and a debt's payee and merchant", () =>
    engine(
      Effect.gen(function* () {
        const shop = "00000000-0000-4000-8000-0000000000e1";
        const lent = { ...transaction(tx1, acc1, acc2, 30), payee: "Masha", merchant: shop };
        const merchant = { id: shop, user: space, changed: 1, title: "Masha" };
        yield* sync(1, {
          account: [account(acc1, "cash", 0), account(acc2, "debt", 0)],
          merchant: [merchant],
          transaction: [lent],
        });
        yield* later;
        yield* sync(1, deletion("account", acc2));
        yield* sync(1, deletion("merchant", shop));
        const full = yield* sync(0);
        assert.lengthOf(full.account, 2);
        assert.strictEqual((yield* read("transaction", tx1))["merchant"], shop);
        const refused = yield* Effect.flip(
          sync(1, { transaction: [{ ...lent, payee: " ", changed: yield* now }] }),
        );
        assert.strictEqual(refused._tag, "ValidationError");
        yield* sync(1, deletion("transaction", tx1));
        yield* sync(1, deletion("merchant", shop));
        assert.strictEqual((yield* read("transaction", tx1))["merchant"], null);
      }),
    ),
  );

  it.effect("renames the payee of a merchant's transactions, an edit in the same push kept", () =>
    engine(
      Effect.gen(function* () {
        const shop = "00000000-0000-4000-8000-0000000000e1";
        const merchant = { id: shop, user: space, changed: 1, title: "Old" };
        const paid = { ...transaction(tx1, acc1, acc1, 5), payee: "Old", merchant: shop };
        yield* sync(1, {
          account: [account(acc1, "cash", 0)],
          merchant: [merchant],
          transaction: [paid],
        });
        yield* later;
        const changed = (yield* now) - 5;
        yield* sync(1, {
          merchant: [{ ...merchant, changed, title: "New" }],
          transaction: [{ ...paid, changed, comment: "edited" }],
        });
        const stored = yield* read("transaction", tx1);
        assert.deepStrictEqual(
          [stored["payee"], stored["originalPayee"], stored["comment"]],
          ["New", "Old", "edited"],
        );
      }),
    ),
  );

  it.effect("removes a transaction whose amounts round to zero", () =>
    engine(
      Effect.gen(function* () {
        yield* sync(1, {
          account: [account(acc1, "cash", 10)],
          transaction: [transaction(tx1, acc1, acc1, 5)],
        });
        yield* later;
        const response = yield* sync(yield* now, {
          transaction: [
            { ...transaction(tx1, acc1, acc1, 0.00001), changed: yield* now },
            transaction(tx2, acc1, acc1, 0.00001),
          ],
        });
        assert.deepStrictEqual(
          response.transaction.map((row) => [row.id, row.deleted]),
          [[tx1, true]],
        );
        assert.strictEqual(response.account[0]?.balance, 10);
        assert.lengthOf(response.deletion, 1);
      }),
    ),
  );

  it.effect("checks a reminder's repetition and keeps its days", () =>
    engine(
      Effect.gen(function* () {
        const id = "00000000-0000-4000-8000-0000000000f1";
        const plan = (interval: string | null, step: number, points: ReadonlyArray<number>) => ({
          ...transaction(id, acc1, acc1, 5),
          startDate: "2026-12-05",
          endDate: null,
          interval,
          step,
          points,
        });
        yield* sync(1, { account: [account(acc1, "cash", 0)] });
        for (const bad of [plan("day", 0, [0]), plan("day", 1, [0, 1])]) {
          const error = yield* Effect.flip(sync(1, { reminder: [bad] }));
          assert.strictEqual(error._tag, "ValidationError");
        }
        yield* sync(1, { reminder: [plan("day", 7, [0, 2, 4])] });
        assert.deepStrictEqual((yield* read("reminder", id))["points"], [0, 2, 4]);
        yield* sync(1, { reminder: [{ ...plan(null, 1, []), changed: yield* now }] });
        const once = yield* read("reminder", id);
        assert.deepStrictEqual([once["step"], once["points"]], [0, [0]]);
      }),
    ),
  );

  it.effect("sets enableCorrection on creation only", () =>
    engine(
      Effect.gen(function* () {
        const sent = { ...account(acc1, "cash", 0), balanceCorrectionType: "request" };
        const created = yield* sync(1, { account: [sent] });
        assert.isTrue(created.account[0]?.enableCorrection);
        yield* later;
        const updated = yield* sync(1, {
          account: [{ ...sent, changed: yield* now, enableCorrection: false }],
        });
        assert.isFalse(updated.account[0]?.enableCorrection);
      }),
    ),
  );
});

describe("parseDate", () => {
  it("reads the forms ZenMoney takes, the dotted one month first", () => {
    const dates: Record<string, string> = {
      "2026-12-05": "2026-12-05",
      "2026-12-05T10:00:00Z": "2026-12-05",
      "05.12.2026": "2026-05-12",
      "5/1/2026": "2026-05-01",
    };
    for (const [input, want] of Object.entries(dates)) {
      assert.deepStrictEqual(parseDate(input), Option.some(want), input);
    }
    for (const bad of ["", "2026-02-30", "13.01.2026", "yesterday"]) {
      assert.isTrue(Option.isNone(parseDate(bad)), bad);
    }
  });
});
