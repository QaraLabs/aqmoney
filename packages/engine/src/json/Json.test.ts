import { assert, it } from "@effect/vitest";

import * as Json from "./Json.ts";

it("round-trips nested JSON through the number schemas", () => {
  const value = { amount: -12.3456, tag: null, legs: [{ value: 0 }, 1, "2", true] };
  const parsed = Json.fromPlain(value);
  assert.strictEqual(Json.label(parsed["amount"]), "-12.3456");
  assert.deepStrictEqual(Json.toPlain(parsed), value);
  assert.deepStrictEqual(Json.toPlain(Json.parse(JSON.stringify(value))), value);
});

it("keeps source digits on supporting runtimes and replaces only lone surrogates", () => {
  assert.strictEqual(Json.label(Json.parse("1.2300")), "1.2300");
  const text = "\ud800a\udc00 🧾";
  assert.strictEqual(Json.fromPlain(text), "�a� 🧾");
  assert.strictEqual(Json.parse(JSON.stringify(text)), "�a� 🧾");
});
