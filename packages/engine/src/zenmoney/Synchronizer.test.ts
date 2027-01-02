import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import type * as Json from "../json/Json.ts";
import * as Documents from "../sync/Documents.ts";
import * as Sync from "../sync/Sync.ts";
import * as Links from "./Links.ts";
import * as Synchronizer from "./Synchronizer.ts";
import {
  layerEngine,
  liveTransaction,
  importAccount,
  signUp,
  space,
  tagId,
  transaction,
  walletId,
  zenmoneyAccount,
  zenmoneyUser,
} from "./testing.ts";
import type { Call } from "./testing.ts";

const kinds = ["account", "tag", "merchant", "reminder", "reminderMarker", "transaction"] as const;

const Rows = Schema.optionalKey(Schema.Array(Schema.Record(Schema.String, Schema.Unknown)));
const Request = Schema.Struct({
  serverTimestamp: Schema.Number,
  account: Rows,
  tag: Rows,
  merchant: Rows,
  reminder: Rows,
  reminderMarker: Rows,
  transaction: Rows,
  deletion: Rows,
});
const decodeRequest = Schema.decodeUnknownSync(Schema.fromJsonString(Request));

/** A stand-in for ZenMoney's diff: keeps what is pushed, answers with what changed since the cursor. */
const fakeZenMoney = () => {
  let clock = zenmoneyAccount.serverTimestamp;
  const objects = new Map<string, Json.Members>();
  const tombstones: Array<{ object: string; id: string; stamp: number }> = [];
  /** What each request wrote: the pushed objects and "object:id" of the deletions. */
  const log: Array<{ pushed: Array<Json.Members>; deleted: Array<string> }> = [];
  const seed = (kind: string, row: Json.Members) =>
    objects.set(`${kind}\0${String(row["id"])}`, row);
  for (const row of zenmoneyAccount.account) {
    seed("account", row);
  }
  for (const row of zenmoneyAccount.tag) {
    seed("tag", row);
  }
  for (const row of zenmoneyAccount.transaction) {
    seed("transaction", row);
  }

  const answer = (call: Call): Response => {
    const request = decodeRequest(call.body);
    clock += 1;
    const entry = { pushed: new Array<Json.Members>(), deleted: new Array<string>() };
    for (const kind of kinds) {
      for (const row of request[kind] ?? []) {
        seed(kind, { ...row, changed: clock });
        entry.pushed.push(row);
      }
    }
    for (const deletion of request.deletion ?? []) {
      const [object, id] = [String(deletion["object"]), String(deletion["id"])];
      objects.delete(`${object}\0${id}`);
      tombstones.push({ object, id, stamp: clock });
      entry.deleted.push(`${object}:${id}`);
    }
    if (entry.pushed.length + entry.deleted.length > 0) {
      log.push(entry);
    }
    const cursor = request.serverTimestamp;
    const changed = (kind: string) =>
      [...objects].flatMap(([key, row]) =>
        key.startsWith(`${kind}\0`) && Number(row["changed"]) >= cursor ? row : [],
      );
    return new Response(
      JSON.stringify({
        serverTimestamp: clock,
        instrument: zenmoneyAccount.instrument,
        user: cursor === 0 ? zenmoneyAccount.user : undefined,
        ...Object.fromEntries(
          kinds.flatMap((kind) => (changed(kind).length > 0 ? [[kind, changed(kind)]] : [])),
        ),
        // A full sync carries no tombstones.
        deletion: tombstones.filter(({ stamp }) => cursor > 0 && stamp >= cursor),
      }),
    );
  };
  return { answer, objects, tombstones, log, seed, now: () => clock };
};

const moved = (counts: { readonly [kind: string]: number }) =>
  Object.fromEntries(Object.entries(counts).filter(([, count]) => count !== 0));

/** One run; the counts that are not zero. */
const run = Effect.fnUntraced(function* (dryRun: boolean) {
  const service = yield* Synchronizer.Synchronizer;
  const report = yield* service.synchronize(space, Redacted.make("zenmoney-token"), dryRun);
  assert.strictEqual(report.dryRun, dryRun);
  return { pulled: moved(report.pulled), pushed: moved(report.pushed), skipped: report.skipped };
});

const nothing = { pulled: {}, pushed: {}, skipped: 0 };

/** Our stored document, as the sync engine reads a pushed one. */
const ours = Effect.fnUntraced(function* (kind: string, id: string) {
  const documents = yield* Documents.Documents;
  return yield* documents.get(space, kind, id);
});

/** A write of a client of ours. */
const push = Effect.fnUntraced(function* (payload: {
  readonly [kind: string]: ReadonlyArray<unknown>;
}) {
  const sync = yield* Sync.Sync;
  yield* sync.push(space, payload);
});

it("fingerprints canonical fields and skips recomputed values", () => {
  const row = { id: "a", title: "Wallet", balance: 20, changed: 2, user: 1, tag: ["a", "b"] };
  assert.strictEqual(
    Links.hash(row),
    Links.hash({ tag: ["a", "b"], title: "Wallet", id: "a", balance: 10, user: 2, changed: 3 }),
  );
  assert.notStrictEqual(Links.hash(row), Links.hash({ ...row, tag: ["b", "a"] }));
});

it.effect("syncs both ways: nothing to do, then changes, then deletions", () => {
  const zenmoney = fakeZenMoney();
  const ourNew = "0f0f0f0f-0000-4000-8000-000000000030";
  const theirNew = "0f0f0f0f-0000-4000-8000-000000000031";
  return Effect.gen(function* () {
    yield* signUp;
    yield* importAccount();
    // 1. Right after the import both sides are in step.
    assert.deepStrictEqual(yield* run(false), nothing);
    assert.deepStrictEqual(yield* run(false), nothing);

    // 2. Changes on both sides.
    yield* push({
      transaction: [
        { ...transaction(ourNew, false), user: space },
        { ...(yield* ours("transaction", liveTransaction)), comment: "edited here" },
      ],
    });
    zenmoney.seed("transaction", {
      ...transaction(theirNew, false),
      payee: "from ZenMoney",
      changed: zenmoney.now() + 1,
    });
    zenmoney.seed("account", {
      ...zenmoneyAccount.account[1],
      title: "Renamed in ZenMoney",
      changed: zenmoney.now() + 1,
    });

    const moved = {
      pulled: { account: 1, transaction: 1 },
      pushed: { transaction: 2 },
      skipped: 0,
    };
    assert.deepStrictEqual(yield* run(true), moved);
    // A dry run writes nothing, here or there.
    assert.strictEqual((yield* ours("account", walletId))?.["title"], "Wallet");
    assert.lengthOf(zenmoney.log, 0);

    assert.deepStrictEqual(yield* run(false), moved);
    assert.strictEqual((yield* ours("account", walletId))?.["title"], "Renamed in ZenMoney");
    assert.strictEqual((yield* ours("transaction", theirNew))?.["payee"], "from ZenMoney");
    const sent = zenmoney.log.flatMap(({ pushed }) => pushed);
    assert.sameMembers(
      sent.map((row) => row["id"]),
      [liveTransaction, ourNew],
    );
    // ZenMoney's own ids of the currency and the user went out, not ours.
    assert.deepStrictEqual(
      sent.map((row) => [row["outcomeInstrument"], row["user"]]),
      [
        [1, zenmoneyUser],
        [1, zenmoneyUser],
      ],
    );
    assert.strictEqual(
      zenmoney.objects.get(`transaction\0${liveTransaction}`)?.["comment"],
      "edited here",
    );

    // 3. Our own objects come back once (the cursor is inclusive) and then it stops.
    assert.deepStrictEqual((yield* run(true)).pushed, {});
    yield* run(false);
    assert.deepStrictEqual(yield* run(true), nothing);

    // 4. Deletions travel both ways.
    yield* push({ deletion: [{ object: "transaction", id: liveTransaction }] });
    zenmoney.objects.delete(`tag\0${tagId}`);
    zenmoney.tombstones.push({ object: "tag", id: tagId, stamp: zenmoney.now() + 1 });
    assert.deepStrictEqual(yield* run(false), {
      pulled: { deletion: 1 },
      pushed: { deletion: 1 },
      skipped: 0,
    });
    assert.deepStrictEqual(zenmoney.log.at(-1)?.deleted, [`transaction:${liveTransaction}`]);
    assert.isUndefined(yield* ours("tag", tagId));
    // The transactions that lost the tag here are not taken for edits.
    assert.deepStrictEqual(yield* run(true), nothing);
  }).pipe(Effect.provide(layerEngine(zenmoney.answer)));
});

it.effect("deletes in ZenMoney a transaction deleted here before a run saw it", () => {
  const zenmoney = fakeZenMoney();
  const ourNew = "0f0f0f0f-0000-4000-8000-000000000032";
  return Effect.gen(function* () {
    yield* signUp;
    yield* importAccount();
    // Saved here and written to ZenMoney by the app's mirror, then deleted here before a run.
    yield* push({ transaction: [{ ...transaction(ourNew, false), user: space }] });
    zenmoney.seed("transaction", transaction(ourNew, false));
    yield* push({ deletion: [{ object: "transaction", id: ourNew }] });

    assert.deepStrictEqual(yield* run(false), {
      pulled: {},
      pushed: { deletion: 1 },
      skipped: 0,
    });
    assert.isFalse(zenmoney.objects.has(`transaction\0${ourNew}`));
    // ZenMoney's tombstone comes back once, and the deletion is not sent again.
    yield* run(false);
    assert.deepStrictEqual(yield* run(true), nothing);
  }).pipe(Effect.provide(layerEngine(zenmoney.answer)));
});

it.effect("lets the newer side win an object both changed", () => {
  const zenmoney = fakeZenMoney();
  return Effect.gen(function* () {
    yield* signUp;
    yield* importAccount();
    // A cursor far in the past, so ZenMoney's old object is in its answer.
    const links = yield* Links.Links;
    const documents = yield* Documents.Documents;
    yield* documents.transaction(links.setLink(space, { cursor: 1000, zenmoneyUser }));
    yield* push({
      transaction: [{ ...(yield* ours("transaction", liveTransaction)), comment: "mine" }],
    });
    zenmoney.seed("transaction", {
      ...transaction(liveTransaction, false),
      comment: "theirs",
      changed: 1500,
    });
    assert.deepStrictEqual(yield* run(false), {
      pulled: {},
      pushed: { transaction: 1 },
      skipped: 0,
    });
    assert.strictEqual((yield* ours("transaction", liveTransaction))?.["comment"], "mine");
    assert.strictEqual(
      zenmoney.objects.get(`transaction\0${liveTransaction}`)?.["comment"],
      "mine",
    );
  }).pipe(Effect.provide(layerEngine(zenmoney.answer)));
});

it.effect("leaves out what uses a currency one side lacks", () => {
  const zenmoney = fakeZenMoney();
  const euros = "0f0f0f0f-0000-4000-8000-000000000005";
  return Effect.gen(function* () {
    yield* signUp;
    yield* importAccount();
    // An account in a currency ZenMoney's dictionary does not have under any id we know, and a
    // transaction on it.
    zenmoney.seed("account", {
      ...zenmoneyAccount.account[1],
      id: euros,
      instrument: 3,
      changed: zenmoney.now() + 1,
    });
    zenmoney.seed("transaction", {
      ...transaction("0f0f0f0f-0000-4000-8000-000000000032", false),
      outcomeAccount: euros,
      incomeAccount: euros,
      changed: zenmoney.now() + 1,
    });
    assert.deepStrictEqual(yield* run(false), { pulled: {}, pushed: {}, skipped: 2 });
    assert.isUndefined(yield* ours("account", euros));
  }).pipe(Effect.provide(layerEngine(zenmoney.answer)));
});

it.effect("reports ZenMoney's refusal of what was sent, in its words", () => {
  const zenmoney = fakeZenMoney();
  const message = "Invalid object Transaction. It was refused";
  let refuse = false;
  return Effect.gen(function* () {
    yield* signUp;
    yield* importAccount();
    yield* push({
      transaction: [{ ...(yield* ours("transaction", liveTransaction)), comment: "edited here" }],
    });
    refuse = true;
    assert.include(yield* Effect.flip(run(false)), { _tag: "ZenMoneyRejected", detail: message });
    // Nothing was marked as sent: the next run sends it again.
    refuse = false;
    assert.deepStrictEqual((yield* run(false)).pushed, { transaction: 1 });
  }).pipe(
    Effect.provide(
      layerEngine((call) =>
        refuse && call.body.includes('"transaction"')
          ? new Response(JSON.stringify({ error: { code: "validationError", message } }), {
              status: 400,
            })
          : zenmoney.answer(call),
      ),
    ),
  );
});

it.effect("refuses an account that was not imported, without asking ZenMoney", () => {
  let asked = 0;
  return Effect.gen(function* () {
    yield* signUp;
    assert.strictEqual((yield* Effect.flip(run(true)))._tag, "NotLinked");
    assert.strictEqual(asked, 0);
  }).pipe(
    Effect.provide(
      layerEngine(() => {
        asked += 1;
        return new Response("{}");
      }),
    ),
  );
});
