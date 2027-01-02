import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as Json from "../json/Json.ts";
import { probes, probeTags, probeUser } from "../probes.ts";
import * as Documents from "../sync/Documents.ts";
import * as Entities from "../sync/entities.ts";
import * as Suggest from "./Suggest.ts";

const book = new Documents.Book();
book.apply({
  put: Object.entries(probeTags).map(([id, title]) => [
    "tag",
    id,
    { ...Entities.newTag, id, title, user: probeUser, showOutcome: true },
  ]),
  remove: [],
  tombstones: [],
});
const layer = Suggest.layer.pipe(Layer.provide(Documents.layer(book, Documents.inMemory)));
const items = (body: unknown): ReadonlyArray<unknown> => (Array.isArray(body) ? body : [body]);
const text = (value: unknown) => (typeof value === "string" ? value : "");

it.layer(layer)("ZenMoney's recorded suggestions", (it) => {
  it.effect("suggests a tag from the user's categories", () =>
    Effect.gen(function* () {
      const suggest = yield* Suggest.Suggest;
      const fixtures = probes("suggest");
      assert.lengthOf(fixtures, 21);
      for (const { body, answer, file } of fixtures) {
        for (const [index, item] of items(body).entries()) {
          if (!Json.isMembers(item)) {
            continue;
          }
          const expected = items(answer)[index];
          if (!Json.isMembers(expected)) {
            return yield* Effect.die(file);
          }
          const code = item["mcc"];
          const tag = yield* suggest.tag(probeUser, {
            payee: text(item["payee"]),
            originalPayee: text(item["originalPayee"]),
            mcc: typeof code === "string" ? Number(code) : (Json.integer(code) ?? null),
          });
          const recorded = expected["tag"] ?? null;
          // ZenMoney knew a venue for Magnum and guessed cafes for a nonsense payee.
          const want = file.startsWith("002-")
            ? ["b1e7546b-40fd-41dc-8775-8884a0cd0461"]
            : file.startsWith("005-") || file.startsWith("015-")
              ? null
              : recorded;
          assert.strictEqual(
            JSON.stringify(tag === undefined ? null : [tag]),
            JSON.stringify(want),
            file,
          );
        }
      }
    }),
  );
});
