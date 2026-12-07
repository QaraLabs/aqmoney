import { assert, describe, it } from "@effect/vitest";
import * as Option from "effect/Option";

import * as Money from "./Money.ts";

const parse = (text: string) => Option.getOrThrow(Money.parse(text));

describe("Money", () => {
  it("reads a number exactly and prints it like JavaScript", () => {
    const cases: Record<string, string> = {
      "0": "0",
      "1000": "1000",
      "-689": "-689",
      "0.5": "0.5",
      "12.34565": "12.3457",
      "-12.34565": "-12.3457",
      "12.34564": "12.3456",
      "1e3": "1000",
      "1.5e-2": "0.015",
      "0.00004": "0",
      "0.00005": "0.0001",
      "100.10": "100.1",
      "999999999999.9999": "999999999999.9999",
    };
    for (const [input, want] of Object.entries(cases)) {
      assert.strictEqual(Money.format(parse(input)), want, input);
    }
  });

  it("refuses what is not a number or is out of range", () => {
    for (const bad of ["", "abc", "1.2.3", "--1", "1e", "99999999999999999999"]) {
      assert.isTrue(Option.isNone(Money.parse(bad)), bad);
    }
  });

  it("sums without float drift", () => {
    const tenths = Array.from({ length: 1000 }, () => parse("0.1"));
    assert.strictEqual(Money.format(Option.getOrThrow(Money.sum(tenths))), "100");
    assert.deepStrictEqual(Money.sum([5n, -7n]), Option.some(-2n));
  });

  it("refuses a sum out of range", () => {
    assert.isTrue(Option.isNone(Money.sum([9223372036854775807n - 1n, 2n])));
  });
});
