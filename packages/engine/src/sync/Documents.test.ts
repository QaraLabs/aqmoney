import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";

import * as Documents from "./Documents.ts";

const space = 1;
const row = (id: string, title: string, changed = 1) => ({ id, title, changed });

const open = (keeper: Documents.Keeper = Documents.inMemory) => {
  const book = new Documents.Book();
  book.apply({
    put: [
      ["tag", "a", row("a", "Food")],
      ["tag", "b", row("b", "Home")],
    ],
    remove: [],
    tombstones: [],
  });
  return { book, documents: Documents.make(book, keeper) };
};

describe("a transaction", () => {
  it.effect("keeps everything it wrote as one entry", () => {
    const kept: Array<Documents.Change> = [];
    const { book, documents } = open({
      keep: (change) => Effect.sync(() => kept.push(change) > 0),
      catchUp: Effect.void,
    });
    return Effect.gen(function* () {
      const since = yield* documents.cursor;
      yield* documents.transaction(
        Effect.gen(function* () {
          yield* documents.put(space, "tag", "a", 2, row("a", "Groceries", 2));
          yield* documents.remove(space, "tag", "b");
          yield* documents.tombstone(space, "tag", "b", 2);
          yield* documents.transaction(
            documents.put(space, "merchant", "m", 2, row("m", "Magnum", 2)),
          );
        }),
      );
      assert.deepStrictEqual(kept, [
        {
          put: [
            ["tag", "a", row("a", "Groceries", 2)],
            ["merchant", "m", row("m", "Magnum", 2)],
          ],
          remove: [["tag", "b"]],
          tombstones: [{ object: "tag", id: "b", stamp: 2 }],
        },
      ]);
      const written = yield* documents.changedSince(space, since, []);
      assert.deepStrictEqual(
        written.map(({ id }) => id),
        ["a", "m"],
      );
      assert.deepStrictEqual(yield* documents.tombstonesSince(space, since), [
        { object: "tag", id: "b", stamp: 2 },
      ]);
      assert.deepStrictEqual(yield* documents.changedSince(space, yield* documents.cursor, []), []);
      // The copy of the account is what its entries add up to.
      const again = new Documents.Book();
      again.apply(book.copy(), true);
      assert.deepStrictEqual(again.copy(), book.copy());
    });
  });

  it.effect("keeps nothing of one inside it that failed", () => {
    const kept: Array<Documents.Change> = [];
    const { documents } = open({
      keep: (change) => Effect.sync(() => kept.push(change) > 0),
      catchUp: Effect.void,
    });
    const inner = Effect.gen(function* () {
      yield* documents.put(space, "tag", "a", 2, row("a", "Never", 2));
      yield* documents.put(space, "tag", "new", 2, row("new", "Never", 2));
      return yield* Effect.fail("no");
    });
    return Effect.gen(function* () {
      yield* documents.transaction(
        Effect.gen(function* () {
          yield* documents.put(space, "tag", "b", 2, row("b", "House", 2));
          yield* Effect.ignore(documents.transaction(inner));
        }),
      );
      assert.deepStrictEqual(kept, [
        { put: [["tag", "b", row("b", "House", 2)]], remove: [], tombstones: [] },
      ]);
    });
  });

  it.effect("that wrote nothing keeps no entry", () => {
    const { documents } = open({
      keep: () => Effect.die("nothing to keep"),
      catchUp: Effect.void,
    });
    return Effect.gen(function* () {
      const since = yield* documents.cursor;
      const found = yield* documents.transaction(documents.get(space, "tag", "a"));
      assert.deepStrictEqual(found, row("a", "Food"));
      assert.strictEqual(yield* documents.cursor, since);
    });
  });

  it.effect("leaves nothing behind when it fails, and when its entry is not kept", () => {
    const { book, documents } = open({
      keep: () => Effect.fail(new Documents.KeepFailed({ cause: new TypeError("offline") })),
      catchUp: Effect.void,
    });
    const before = book.copy();
    const change = Effect.gen(function* () {
      yield* documents.put(space, "tag", "a", 2, row("a", "Groceries", 2));
      yield* documents.remove(space, "tag", "b");
      yield* documents.tombstone(space, "tag", "b", 2);
    });
    return Effect.gen(function* () {
      const since = yield* documents.cursor;
      const refused = yield* Effect.result(
        documents.transaction(Effect.andThen(change, Effect.fail("no"))),
      );
      assert.isTrue(Result.isFailure(refused));
      assert.deepStrictEqual(book.copy(), before);
      const failed = yield* Effect.result(documents.transaction(change));
      assert.isTrue(Result.isFailure(failed) && failed.failure._tag === "KeepFailed");
      assert.deepStrictEqual(book.copy(), before);
      assert.deepStrictEqual(yield* documents.tombstonesSince(space, since), []);
    });
  });

  it.effect("runs again on the newer state when another device came first", () => {
    let others = 1;
    const { book, documents } = open({
      keep: () => Effect.sync(() => others === 0),
      catchUp: Effect.sync(() => {
        others -= 1;
        book.apply({ put: [["tag", "a", row("a", "Theirs", 5)]], remove: [], tombstones: [] });
      }),
    });
    return Effect.gen(function* () {
      const seen: Array<unknown> = [];
      yield* documents.transaction(
        Effect.gen(function* () {
          const current = yield* documents.get(space, "tag", "a");
          seen.push(current?.["title"]);
          yield* documents.put(space, "tag", "a", 6, row("a", "Ours", 6));
        }),
      );
      assert.deepStrictEqual(seen, ["Food", "Theirs"]);
      assert.deepStrictEqual(yield* documents.get(space, "tag", "a"), row("a", "Ours", 6));
    });
  });

  it.effect("waits for the one before it", () => {
    const { documents } = open();
    const rename = (suffix: string) =>
      documents.transaction(
        Effect.gen(function* () {
          const current = yield* documents.get(space, "tag", "a");
          yield* Effect.yieldNow;
          yield* documents.put(space, "tag", "a", 2, row("a", `${current?.["title"]}${suffix}`, 2));
        }),
      );
    return Effect.gen(function* () {
      yield* Effect.all([rename("1"), rename("2")], { concurrency: "unbounded" });
      assert.deepStrictEqual(yield* documents.get(space, "tag", "a"), row("a", "Food12", 2));
    });
  });
});

it.effect("a document that leaves without a tombstone still leaves its readers", () => {
  const { book, documents } = open();
  return Effect.gen(function* () {
    const since = yield* documents.cursor;
    yield* documents.transaction(documents.remove(space, "tag", "a"));
    assert.deepStrictEqual(yield* documents.tombstonesSince(space, since), [
      { object: "tag", id: "a", stamp: 0 },
    ]);
    assert.isFalse(yield* documents.tombstoned(space, "tag", "a"));
    // So does one that a full copy no longer has.
    book.apply({ put: [["tag", "c", row("c", "New")]], remove: [], tombstones: [] }, true);
    const gone = yield* documents.tombstonesSince(space, since);
    assert.deepStrictEqual(gone.map(({ id }) => id).toSorted(), ["a", "b"]);
  });
});

it.effect("nothing is taken in beside an open transaction", () => {
  const { book, documents } = open();
  const change = { put: [], remove: [], tombstones: [] };
  return documents.transaction(
    Effect.gen(function* () {
      yield* documents.put(space, "tag", "a", 2, row("a", "Groceries", 2));
      assert.throws(() => book.apply(change), "A transaction is open");
      assert.throws(() => book.setDictionary([]), "A transaction is open");
    }),
  );
});

it.effect("a write outside a transaction is a bug", () =>
  Effect.gen(function* () {
    const { documents } = open();
    const exit = yield* Effect.exit(documents.put(space, "tag", "a", 2, row("a", "Lost")));
    assert.isTrue(exit._tag === "Failure");
  }),
);
