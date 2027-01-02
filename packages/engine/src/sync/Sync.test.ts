// Behaviours the recordings do not exercise directly; the recorded ones are in replay.test.ts.
import { assert, describe, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";

import * as Json from "../json/Json.ts";
import * as Suggest from "../suggest/Suggest.ts";
import * as Documents from "./Documents.ts";
import * as Sync from "./Sync.ts";
import { parseDate } from "./validation.ts";

const space = 1_000_001;
const acc1 = "00000000-0000-4000-8000-000000000001";
const acc2 = "00000000-0000-4000-8000-000000000002";
const tx1 = "00000000-0000-4000-8000-000000000011";
const tx2 = "00000000-0000-4000-8000-000000000012";

const now = Effect.map(Clock.currentTimeMillis, (millis) => Math.floor(millis / 1000));
const later = TestClock.adjust("10 seconds");

const dollar = { id: 840, title: "Dollar", shortTitle: "USD", symbol: "$", rate: 80, changed: 1 };

const engine = <A, E>(
  test: Effect.Effect<A, E, Sync.Sync | Documents.Documents>,
  book = new Documents.Book(),
  keeper = Documents.inMemory,
) => {
  book.setDictionary([
    [
      "instrument",
      "643",
      { id: 643, title: "Ruble", shortTitle: "RUB", symbol: "₽", rate: 1, changed: 1 },
    ],
  ]);
  book.apply({
    put: [
      [
        "user",
        String(space),
        {
          id: space,
          country: null,
          login: null,
          parent: null,
          countryCode: null,
          email: null,
          changed: 1,
          currency: 643,
          paidTill: 0,
          monthStartDay: 1,
          isForecastEnabled: true,
          planBalanceMode: "balance",
          planSettings: "[]",
          subscription: null,
          subscriptionRenewalDate: null,
        },
      ],
    ],
    remove: [],
    tombstones: [],
  });
  const layer = Sync.layer.pipe(
    Layer.provide(Suggest.layerTagSuggester),
    Layer.provideMerge(Documents.layer(book, keeper)),
  );
  return Effect.andThen(TestClock.setTime(1_800_000_000 * 1000), test).pipe(Effect.provide(layer));
};

const revision = Effect.flatMap(Documents.Documents, (documents) => documents.cursor);

type Sent = Json.Members;

const loanTerms = {
  startDate: "2026-01-01",
  endDateOffset: 12,
  endDateOffsetInterval: "month",
  capitalization: true,
  percent: 10.5,
  payoffStep: 1,
  payoffInterval: "month",
};

const account = (id: string, type: string, startBalance: number) => ({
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
  ...(type === "loan" || type === "deposit" ? loanTerms : null),
});

const transaction = (id: string, from: string, to: string, amount: number) => ({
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

const tag = (id: string, parent: string | null, changed: number) => ({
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
const Response = Schema.Struct({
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
});

/** One diff request with the cursor, what it pushes, and the client's clock (the server's unless given). */
const sync = Effect.fn("test.sync")(function* (cursor: number, extra: Sent = {}, client?: number) {
  const engine = yield* Sync.Sync;
  const body = Json.fromPlain({
    serverTimestamp: cursor,
    currentClientTimestamp: client ?? (yield* now),
    ...extra,
  });
  const result = yield* engine.diff({ user: space, space }, body);
  return yield* Schema.decodeUnknownEffect(Response)(result);
});

const decodeDocument = Schema.decodeUnknownEffect(Schema.Record(Schema.String, Schema.Unknown));

/** A stored document. */
const read = Effect.fnUntraced(function* (kind: string, id: string) {
  const documents = yield* Documents.Documents;
  return yield* decodeDocument(yield* documents.get(space, kind, id));
});

describe("Sync", () => {
  it.effect("hides internal rows and deletions and ignores attempts to remove them", () =>
    engine(
      Effect.gen(function* () {
        const service = yield* Sync.Sync;
        const documents = yield* Documents.Documents;
        const caller = { user: space, space };
        const since = yield* revision;
        const kinds = ["zenmoneyLink", "zenmoneySynced", "contextItem", "schedule", "member"];
        yield* documents.transaction(
          Effect.gen(function* () {
            for (const kind of kinds) {
              yield* documents.put(space, kind, "private", 1, { id: "private" });
              yield* documents.remove(space, kind, "gone");
              yield* documents.tombstone(space, kind, "buried", 1);
            }
          }),
        );
        const after = yield* revision;
        const request = (cursor: number, extra: Json.Members = {}) =>
          service.diff(
            caller,
            Json.fromPlain({
              currentClientTimestamp: 1_800_000_000,
              serverTimestamp: cursor,
              ...extra,
            }),
          );
        assert.deepStrictEqual(
          yield* request(since, { deletion: kinds.map((object) => ({ object, id: "private" })) }),
          { serverTimestamp: after },
        );
        assert.deepStrictEqual(Object.keys(yield* request(0)), [
          "serverTimestamp",
          "instrument",
          "user",
        ]);
        for (const kind of kinds) {
          assert.strictEqual(
            (yield* Effect.flip(request(after, { [kind]: [{ id: "private" }] })))._tag,
            "ValidationError",
          );
          assert.strictEqual(
            (yield* Effect.flip(request(after, { forceFetch: [kind] })))._tag,
            "ValidationError",
          );
          assert.deepStrictEqual(yield* documents.get(space, kind, "private"), { id: "private" });
        }
        assert.strictEqual(yield* revision, after);
      }),
    ),
  );

  it.effect("hides a current member's account and puts the viewer first", () =>
    engine(
      Effect.gen(function* () {
        const member = space + 1;
        const service = yield* Sync.Sync;
        const documents = yield* Documents.Documents;
        const setMember = (removed: boolean) =>
          documents.transaction(
            documents.put(space, "user", String(member), 1, { id: member, removed }),
          );
        yield* setMember(false);
        yield* service.push(space, {
          account: [{ ...account(acc1, "cash", 90), role: member }],
          transaction: [transaction(tx1, acc1, acc1, 5)],
        });
        const owner = yield* sync(0);
        assert.strictEqual(owner.account[0]?.balance, 0);
        assert.lengthOf(owner.transaction, 0);
        const own = yield* service.diff(
          { user: member, space },
          Json.fromPlain({ serverTimestamp: 0, currentClientTimestamp: yield* now }),
        );
        assert.strictEqual(own.user?.[0]?.["id"], member);
        assert.strictEqual(own.account?.[0]?.["balance"], 85);
        yield* setMember(true);
        assert.strictEqual((yield* sync(0)).account[0]?.balance, 85);
      }),
    ),
  );

  it.effect("rolls back a diff when the keeper fails", () =>
    engine(
      Effect.gen(function* () {
        const before = yield* revision;
        const error = yield* Effect.flip(sync(before, { account: [account(acc1, "cash", 90)] }));
        assert.strictEqual(error._tag, "KeepFailed");
        assert.strictEqual(yield* revision, before);
        assert.lengthOf((yield* sync(0)).account, 0);
      }),
      new Documents.Book(),
      {
        keep: () => Effect.fail(new Documents.KeepFailed({ cause: new Error("offline") })),
        catchUp: Effect.void,
      },
    ),
  );

  it.effect("reads its answer before the next write begins", () => {
    const answer = Deferred.makeUnsafe<void>();
    return engine(
      Effect.gen(function* () {
        const documents = yield* Documents.Documents;
        const before = yield* documents.cursor;
        const slow = Documents.Documents.of({
          ...documents,
          cursor: Effect.yieldNow.pipe(
            Effect.repeat({ times: 9 }),
            Effect.andThen(documents.cursor),
          ),
        });
        const reading = yield* Effect.forkChild(
          sync(before).pipe(
            Effect.provide(
              Layer.fresh(
                Sync.layer.pipe(
                  Layer.provide(Suggest.layerTagSuggester),
                  Layer.provide(Layer.succeed(Documents.Documents, slow)),
                ),
              ),
            ),
          ),
        );
        const writing = yield* Effect.forkChild(
          Effect.flip(sync(before, { account: [account(acc1, "cash", 90)] })),
        );
        // What the write put in place is undone once its keeper fails: the reader must not have seen it.
        const read = yield* Fiber.join(reading);
        yield* Deferred.succeed(answer, undefined);
        yield* Fiber.join(writing);
        assert.lengthOf(read.account, 0);
        assert.strictEqual(read.serverTimestamp, before);
      }),
      new Documents.Book(),
      {
        keep: () =>
          Effect.andThen(
            Deferred.await(answer),
            Effect.fail(new Documents.KeepFailed({ cause: new TypeError("offline") })),
          ),
        catchUp: Effect.void,
      },
    );
  });

  it.effect("uses revisions for two writes in the same second", () =>
    engine(
      Effect.gen(function* () {
        const first = yield* sync(0, { account: [account(acc1, "cash", 90)] });
        const second = yield* sync(first.serverTimestamp, {
          transaction: [transaction(tx1, acc1, acc1, 5)],
        });
        assert.strictEqual(second.serverTimestamp, first.serverTimestamp + 1);
        assert.strictEqual(second.account[0]?.changed, first.account[0]?.changed);
        assert.strictEqual(second.account[0]?.balance, 85);
        assert.lengthOf(second.transaction, 1);
        assert.lengthOf((yield* sync(second.serverTimestamp)).transaction, 0);
      }),
    ),
  );

  it.effect("answers a full sync, an incremental one and forceFetch", () =>
    engine(
      Effect.gen(function* () {
        yield* sync(0, {
          account: [account(acc1, "cash", 100)],
          transaction: [transaction(tx1, acc1, acc1, 5)],
        });
        yield* later;
        yield* sync(yield* revision, deletion("transaction", tx1));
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
        const none = yield* sync(yield* revision);
        assert.strictEqual(
          none.account.length + none.transaction.length + none.instrument.length,
          0,
        );
        const forced = yield* sync(yield* revision, { forceFetch: ["account"] });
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
          account: [account(acc1, "loan", 50_000), account(acc2, "cash", 0)],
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
        const response = yield* sync(yield* revision, { account: [account(acc1, "cash", 0)] });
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
        assert.strictEqual(response.serverTimestamp, yield* revision);
        assert.strictEqual(response.account[0]?.changed, server - 3600);
        assert.strictEqual(response.account[0]?.title, '"changed":5');
      }),
    ),
  );

  it.effect("applies a strict push with the same rules", () =>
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

  it.effect("fails a strict push of a stale object and writes nothing", () =>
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
          sync(1, { transaction: [{ ...lent, payee: "", changed: yield* now }] }),
        );
        assert.strictEqual(refused._tag, "ValidationError");
        yield* sync(1, deletion("transaction", tx1));
        const after = yield* sync(yield* revision, deletion("merchant", shop));
        // Deleting the merchant after soft-deleting its debt tx hard-deletes that debt tx (probe 308).
        const documents = yield* Documents.Documents;
        assert.isUndefined(yield* documents.get(space, "transaction", tx1));
        assert.lengthOf(after.deletion, 2);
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
        const response = yield* sync(yield* revision, {
          transaction: [
            { ...transaction(tx1, acc1, acc1, 0.00001), changed: yield* now },
            transaction(tx2, acc1, acc1, 0.00001),
          ],
        });
        // Updating an existing tx to tiny hard-deletes it with a tombstone (probe 331); creating a
        // tiny tx drops it without a tombstone (probe 301).
        assert.lengthOf(response.transaction, 0);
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
        const error = yield* Effect.flip(sync(1, { reminder: [plan("day", 0, [0])] }));
        assert.strictEqual(error._tag, "ValidationError");
        // Out-of-range points or non-day intervals normalize to [0] (probes 273, 289); valid day points stay.
        yield* sync(1, { reminder: [plan("day", 1, [0, 1])] });
        assert.deepStrictEqual((yield* read("reminder", id))["points"], [0]);
        yield* sync(1, { reminder: [{ ...plan("week", 1, [0, 2, 4]), changed: yield* now }] });
        assert.deepStrictEqual((yield* read("reminder", id))["points"], [0]);
        yield* sync(1, { reminder: [{ ...plan("day", 7, [0, 2, 4]), changed: yield* now }] });
        assert.deepStrictEqual((yield* read("reminder", id))["points"], [0, 2, 4]);
        yield* sync(1, { reminder: [{ ...plan(null, 1, []), changed: yield* now }] });
        const once = yield* read("reminder", id);
        assert.deepStrictEqual([once["step"], once["points"]], [0, [0]]);
      }),
    ),
  );

  it.effect("sets enableCorrection true whenever balanceCorrectionType is request", () =>
    engine(
      Effect.gen(function* () {
        const sent = { ...account(acc1, "cash", 0), balanceCorrectionType: "request" };
        const created = yield* sync(1, { account: [sent] });
        assert.isTrue(created.account[0]?.enableCorrection);
        yield* later;
        // Updating with balanceCorrectionType: "request" keeps enableCorrection true (probe 331).
        const stillTrue = yield* sync(1, {
          account: [{ ...sent, changed: yield* now, enableCorrection: false }],
        });
        assert.isTrue(stillTrue.account[0]?.enableCorrection);
        yield* later;
        // Without balanceCorrectionType: "request", enableCorrection follows what was sent.
        const disabled = yield* sync(1, {
          account: [{ ...account(acc1, "cash", 0), changed: yield* now, enableCorrection: false }],
        });
        assert.isFalse(disabled.account[0]?.enableCorrection);
      }),
    ),
  );

  it.effect(
    "converts multi-currency debt balances and converts debt + budgets when user currency changes",
    () => {
      const book = new Documents.Book();
      return engine(
        Effect.gen(function* () {
          book.setDictionary([["instrument", "840", dollar]]);
          const debt = "00000000-0000-4000-8000-000000000003";
          const cat = "00000000-0000-4000-8000-000000000021";
          yield* sync(1, {
            account: [
              account(acc1, "cash", 0),
              { ...account(acc2, "cash", 0), instrument: 840 },
              account(debt, "debt", 0),
            ],
            tag: [tag(cat, null, 1)],
            budget: [
              {
                changed: 1,
                user: space,
                tag: cat,
                date: "2026-12-01",
                income: 0,
                incomeLock: false,
                outcome: 240,
                outcomeLock: true,
              },
            ],
            transaction: [
              { ...transaction(tx1, debt, acc1, 100), payee: "Alice" },
              {
                ...transaction(tx2, debt, acc2, 10),
                incomeInstrument: 840,
                outcomeInstrument: 840,
                payee: "Bob",
              },
            ],
          });
          // -100 RUB + (-10 * 80) RUB = -900 RUB.
          assert.strictEqual((yield* read("account", debt))["balance"], -900);
          yield* later;
          yield* sync(1, {
            user: [{ id: space, changed: yield* now, currency: 840, parent: null }],
          });
          // Debt moves to USD: (-100 / 80) - 10 = -11.25 USD; budget 240 RUB -> 3 USD.
          const movedDebt = yield* read("account", debt);
          assert.deepStrictEqual([movedDebt["instrument"], movedDebt["balance"]], [840, -11.25]);
          const movedBudget = yield* read("budget", `${cat}#2026-12-01`);
          assert.strictEqual(movedBudget["outcome"], 3);
        }),
        book,
      );
    },
  );

  it.effect(
    "prunes a reminder once none of its markers is live, and refuses unknown tag parent",
    () =>
      engine(
        Effect.gen(function* () {
          const rem = "00000000-0000-4000-8000-0000000000f1";
          const mk1 = "00000000-0000-4000-8000-0000000000f2";
          const mk2 = "00000000-0000-4000-8000-0000000000f3";
          const marker = (id: string, date: string, state: string, changed: number) => ({
            ...transaction(id, acc1, acc1, 5),
            changed,
            date,
            reminder: rem,
            state,
          });
          yield* sync(1, {
            account: [account(acc1, "cash", 0)],
            reminder: [
              {
                ...transaction(rem, acc1, acc1, 5),
                startDate: "2026-12-05",
                endDate: null,
                interval: "week",
                step: 1,
                points: [0],
              },
            ],
            reminderMarker: [
              marker(mk1, "2026-12-05", "planned", 1),
              marker(mk2, "2026-12-12", "planned", 1),
            ],
          });
          yield* later;
          // One of two markers deleted: marker is stored as deleted and reminder stays.
          yield* sync(1, { reminderMarker: [marker(mk1, "2026-12-05", "deleted", yield* now)] });
          assert.strictEqual((yield* read("reminderMarker", mk1))["state"], "deleted");
          const documents = yield* Documents.Documents;
          assert.isTrue(yield* documents.exists(space, "reminder", rem));
          yield* later;
          // Deleting the last live marker removes the reminder with a tombstone (none for marker).
          const after = yield* sync(yield* revision, deletion("reminderMarker", mk2));
          assert.isFalse(yield* documents.exists(space, "reminder", rem));
          // The revision also withdraws both markers, even without tombstones.
          assert.sameMembers(
            after.deletion.map((item) => (Json.isMembers(item) ? item["id"] : null)),
            [rem, mk1, mk2],
          );

          // Unknown tag parent is a validation error; self-parent clears to null.
          const t1 = "00000000-0000-4000-8000-0000000000d1";
          const badParent = yield* Effect.flip(
            sync(1, { tag: [tag(t1, "00000000-0000-4000-8000-999999999999", 1)] }),
          );
          assert.strictEqual(badParent._tag, "ValidationError");
          assert.include(badParent.message, 'Invalid relation "parent" in object Tag.');
          yield* sync(1, { tag: [tag(t1, t1, 1)] });
          assert.isNull((yield* read("tag", t1))["parent"]);
        }),
      ),
  );

  it.effect(
    "keeps incremental account balances exact across edits, transfers, startBalance changes and deletes",
    () =>
      engine(
        Effect.gen(function* () {
          const tx3 = "00000000-0000-4000-8000-000000000013";
          // Create accounts with bogus client balances + expense + transfer.
          yield* sync(1, {
            account: [
              { ...account(acc1, "cash", 100), balance: 9999 },
              { ...account(acc2, "cash", 50), balance: -9999 },
            ],
            transaction: [
              transaction(tx1, acc1, acc1, 20), // acc1: 100 - 20 = 80
              transaction(tx2, acc1, acc2, 30), // acc1: 50, acc2: 80
            ],
          });
          assert.strictEqual((yield* read("account", acc1))["balance"], 50);
          assert.strictEqual((yield* read("account", acc2))["balance"], 80);

          yield* later;
          const t1 = yield* now;
          // Edit startBalance, move tx1 to acc2, add tx3, and push bogus client balance on acc1.
          yield* sync(yield* revision, {
            account: [{ ...account(acc1, "cash", 120), balance: 0, changed: t1 }],
            transaction: [
              { ...transaction(tx1, acc2, acc2, 15), changed: t1 }, // acc1: +20+20=90, acc2: 80-15=65
              { ...transaction(tx3, acc2, acc1, 5), changed: t1 }, // acc1: 95, acc2: 60
            ],
          });
          assert.strictEqual((yield* read("account", acc1))["balance"], 95);
          assert.strictEqual((yield* read("account", acc2))["balance"], 60);

          yield* later;
          // Soft-delete transfer tx2 (+30 to acc1 -> 125, -30 from acc2 -> 30).
          yield* sync(yield* revision, deletion("transaction", tx2));
          assert.strictEqual((yield* read("account", acc1))["balance"], 125);
          assert.strictEqual((yield* read("account", acc2))["balance"], 30);

          // Change acc1 to loan (startBalance becomes excluded: 125 - 120 = 5).
          yield* later;
          const t3 = yield* now;
          yield* sync(yield* revision, {
            account: [{ ...account(acc1, "loan", 120), changed: t3 }],
          });
          assert.strictEqual((yield* read("account", acc1))["balance"], 5);
        }),
      ),
  );

  it.effect("shifts only the timestamp and reports shared writes after empty pulls", () => {
    const book = new Documents.Book();
    return engine(
      Effect.gen(function* () {
        const server = yield* now;
        const tricky = `,"changed":${server},`;
        const created = yield* sync(
          1,
          { account: [{ ...account(acc1, "cash", 0), title: tricky }] },
          server - 120,
        );
        assert.strictEqual(created.account[0]?.title, tricky);
        assert.strictEqual(created.account[0]?.changed, server - 120);

        yield* later;
        const cursor = created.serverTimestamp;
        const empty1 = yield* sync(cursor);
        const empty2 = yield* sync(cursor);
        assert.strictEqual(empty1.account.length + empty1.instrument.length, 0);
        assert.strictEqual(empty2.account.length + empty2.instrument.length, 0);

        book.setDictionary([["instrument", "840", dollar]]);
        const afterShared = yield* sync(cursor);
        assert.lengthOf(afterShared.instrument, 1);
      }),
      book,
    );
  });
});

describe("parseDate", () => {
  it("reads the forms ZenMoney takes, the dotted one month first", () => {
    const dates = {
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
