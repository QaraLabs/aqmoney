// The model on a user's own tags and history.
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import * as Json from "../json/Json.ts";
import * as Documents from "../sync/Documents.ts";
import * as Entities from "../sync/entities.ts";
import * as Suggest from "./Suggest.ts";

const space = 1_000_001;

const model = <A, E>(test: Effect.Effect<A, E, Suggest.Suggest | Documents.Documents>) =>
  test.pipe(
    Effect.provide(
      Suggest.layer.pipe(
        Layer.provideMerge(Documents.layer(new Documents.Book(), Documents.inMemory)),
      ),
    ),
  );

const encodeTag = Schema.encodeEffect(Entities.Tag);
const encodeTransaction = Schema.encodeEffect(Entities.Transaction);

/** A tag shown for expenses, unless `fields` say otherwise. */
const addTag = Effect.fn("test.addTag")(function* (
  id: string,
  title: string,
  fields: Partial<Entities.Tag> = {},
) {
  const documents = yield* Documents.Documents;
  const tag = yield* encodeTag({
    ...Entities.newTag,
    id,
    user: space,
    title,
    showOutcome: true,
    ...fields,
  });
  yield* documents.transaction(documents.put(space, "tag", id, 1, Json.toPlain(tag)));
});

let transactions = 0;

const addTransaction = Effect.fn("test.addTransaction")(function* (
  payee: string,
  tag: string,
  date: string,
  fields: Partial<Entities.Transaction> = {},
) {
  const documents = yield* Documents.Documents;
  transactions += 1;
  const id = `tx-${transactions}`;
  const transaction = yield* encodeTransaction({
    ...Entities.newTransaction,
    id,
    user: space,
    date,
    tag: [tag],
    payee,
    ...fields,
  });
  yield* documents.transaction(
    documents.put(space, "transaction", id, 1, Json.toPlain(transaction)),
  );
});

const suggested = Effect.fn("test.suggested")(function* (
  payee: string,
  mcc: number | null = null,
  originalPayee = "",
) {
  const suggest = yield* Suggest.Suggest;
  return yield* suggest.tag(space, { payee, originalPayee, mcc });
});

describe("Suggest", () => {
  it.effect("limits each payee range before excluding deleted rows", () =>
    model(
      Effect.gen(function* () {
        yield* addTag("first", "Home");
        yield* addTag("last", "Groceries");
        yield* addTransaction("Example Z", "last", "2026-01-01");
        for (let i = 0; i < 200; i++) {
          yield* addTransaction("Example A", "first", "2026-01-01", { deleted: i !== 0 });
        }
        assert.strictEqual(yield* suggested("Example"), "first");
        assert.strictEqual(yield* suggested("Example Z"), "last");
      }),
    ),
  );
  it.effect("breaks ties in code point order", () =>
    model(
      Effect.gen(function* () {
        yield* addTag("𐀀", "Home");
        yield* addTag("\uE000", "Home");
        yield* addTransaction("Example", "𐀀", "2026-01-01");
        yield* addTransaction("Example", "\uE000", "2026-01-01");
        assert.strictEqual(yield* suggested("Example"), "\uE000");
      }),
    ),
  );

  it.effect("prefers the user's history to keywords", () =>
    model(
      Effect.gen(function* () {
        yield* addTag("cafe", "Кафе");
        yield* addTag("food", "Продукты");
        yield* addTag("home", "Дом");
        yield* addTransaction("Magnum", "home", "2026-01-01");
        yield* addTransaction("Magnum", "home", "2026-01-02");
        yield* addTransaction("MAGNUM", "cafe", "2026-03-01");
        // A deleted transaction does not count.
        yield* addTransaction("Magnum", "cafe", "2026-03-02", { deleted: true });
        assert.strictEqual(yield* suggested("Magnum", 5411), "home"); // the most used
        // A bank's longer text: city and country are stripped, then the words match by prefix.
        assert.strictEqual(yield* suggested("", null, "MAGNUM CASH&CARRY ALMATY KZ"), "home");
        // A tie: the most recent wins.
        yield* addTransaction("Zorblat Bar", "cafe", "2026-05-01");
        yield* addTransaction("zorblat bar", "food", "2026-06-01");
        assert.strictEqual(yield* suggested("ZORBLAT BAR"), "food");
        // An exact match beats a prefix match.
        yield* addTransaction("Zorblat", "home", "2026-01-01");
        assert.strictEqual(yield* suggested("Zorblat"), "home");
        // A payee known only as the bank wrote it.
        yield* addTransaction("Coffee", "cafe", "2026-01-01", {
          payee: null,
          originalPayee: "QWERTY SHOP 12345 ASTANA KZ",
        });
        assert.strictEqual(yield* suggested("Qwerty Shop"), "cafe");
        // No history: keywords.
        assert.strictEqual(yield* suggested("Galmart"), "food");
      }),
    ),
  );

  it.effect("maps a merchant category code to the user's tag", () =>
    model(
      Effect.gen(function* () {
        yield* addTag("food", "Продукты");
        yield* addTag("transport", "Транспорт");
        yield* addTag("taxi", "Такси", { parent: "transport" });
        yield* addTag("fuel", "Топливо", { parent: "transport" });
        const want: ReadonlyArray<readonly [number, string | undefined]> = [
          [5411, "food"],
          [4121, "taxi"],
          [5541, "fuel"],
          [4111, "transport"], // no tag for public transport: its fallback
          [7523, "transport"],
          [5812, undefined],
        ];
        for (const [mcc, tag] of want) {
          assert.strictEqual(yield* suggested("ZZQX Unknown Shop", mcc), tag, `mcc ${mcc}`);
        }
        // The code beats keywords; a code without a tag falls through to them.
        assert.strictEqual(yield* suggested("Uber", 5411), "food");
        assert.strictEqual(yield* suggested("Uber", 5812), "taxi");
      }),
    ),
  );

  it.effect("maps keywords to tags by their Russian titles", () =>
    model(
      Effect.gen(function* () {
        yield* addTag("cafe", "Кафе и рестораны");
        yield* addTag("subscriptions", "Подписки");
        yield* addTag("transport", "Транспорт");
        yield* addTag("eating-out", "Еда вне дома");
        const want: ReadonlyArray<readonly [string, string | undefined]> = [
          ["McDonalds", "cafe"],
          ["NETFLIX.COM", "subscriptions"],
          ["Яндекс Такси", "transport"],
          ["qqzzxx", undefined],
          ["", undefined],
        ];
        for (const [payee, tag] of want) {
          assert.strictEqual(yield* suggested(payee), tag, payee);
        }
      }),
    ),
  );

  it.effect("maps keywords to tags by their English titles, a child before its parent", () =>
    model(
      Effect.gen(function* () {
        yield* addTag("food", "Food");
        yield* addTag("groceries", "Groceries", { parent: "food" });
        yield* addTag("restaurants", "Restaurants");
        yield* addTag("salary", "Salary");
        const want: ReadonlyArray<readonly [string, string | undefined]> = [
          ["McDonald's", "restaurants"],
          ["Супермаркет Арзан", "groceries"],
          ["Spotify", undefined],
        ];
        for (const [payee, tag] of want) {
          assert.strictEqual(yield* suggested(payee), tag, payee);
        }
      }),
    ),
  );

  it.effect("never suggests an archived tag or one hidden for expenses", () =>
    model(
      Effect.gen(function* () {
        yield* addTag("old", "Кафе", { archive: true });
        yield* addTag("income", "Рестораны", { showOutcome: false, showIncome: true });
        yield* addTransaction("Starbucks", "old", "2026-01-01");
        assert.strictEqual(yield* suggested("Starbucks"), undefined);
        yield* addTag("new", "Coffee");
        assert.strictEqual(yield* suggested("Starbucks"), "new");
      }),
    ),
  );
});
