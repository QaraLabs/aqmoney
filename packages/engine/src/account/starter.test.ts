import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as Suggest from "../suggest/Suggest.ts";
import * as Documents from "../sync/Documents.ts";
import * as Sync from "../sync/Sync.ts";
import { starter } from "./starter.ts";

for (const [language, debt, transport, fuel] of [
  ["en", "Debts", "Transport", "Fuel"],
  ["ru", "Долги", "Транспорт", "Топливо"],
  ["kk", "Қарыздар", "Көлік", "Жанармай"],
] as const) {
  it.effect(`creates a complete ${language} account in one entry`, () => {
    const book = new Documents.Book();
    const layer = Sync.layer.pipe(
      Layer.provide(Suggest.layerTagSuggester),
      Layer.provideMerge(Documents.layer(book, Documents.inMemory)),
    );
    return Effect.gen(function* () {
      const id = 123;
      const caller = yield* starter({
        id,
        currency: 398,
        country: 42,
        countryCode: "KZ",
        language,
      });
      assert.deepStrictEqual(caller, { space: id, user: id });
      assert.strictEqual(book.revision, 1);
      const documents = yield* Documents.Documents;
      assert.include(yield* documents.get(id, "user", String(id)), {
        id,
        currency: 398,
        country: 42,
        countryCode: "KZ",
        email: null,
      });
      const [account] = yield* documents.ofKinds(id, ["account"]);
      assert.include(account?.row, { type: "debt", instrument: 398, title: debt });
      const tags = yield* documents.ofKinds(id, ["tag"]);
      assert.lengthOf(tags, 21);
      const parent = tags.find(({ row }) => row["title"] === transport);
      assert.isDefined(parent);
      assert.include(tags.find(({ row }) => row["title"] === fuel)?.row, {
        parent: parent?.id,
        showOutcome: true,
        showIncome: false,
      });
    }).pipe(Effect.provide(layer));
  });
}
