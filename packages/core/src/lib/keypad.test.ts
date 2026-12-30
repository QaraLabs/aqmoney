import { describe, expect, it } from "vite-plus/test";

import { pressKey } from "./keypad.ts";
import type { KeypadKey } from "./keypad.ts";
import { evaluateAmount, toUnits } from "./money.ts";

const keyOf = (char: string): KeypadKey => {
  if (char === "<") {
    return { type: "back" };
  }
  if (char === ",") {
    return { type: "decimal", mark: "," };
  }
  if (char === "÷" || char === "×" || char === "−" || char === "+") {
    return { type: "operator", operator: char };
  }
  return { type: "digit", digit: char };
};

/** The text after pressing each key in turn at the end of `text`. */
const type = (keys: string, text = "") =>
  Array.from(keys).reduce((t, char) => pressKey(t, t.length, t.length, keyOf(char)).text, text);

describe("pressKey", () => {
  it("types a sum that the amount field can work out", () => {
    const text = type("1200+350×2");
    expect(text).toBe("1 200+350×2");
    expect(evaluateAmount(text)).toBe(toUnits(1900));
    expect(evaluateAmount(type("500−120÷4"))).toBe(toUnits(470));
  });

  it("needs a number before an operator, and keeps the last operator pressed", () => {
    expect(type("+")).toBe("");
    expect(type("12+×")).toBe("12×");
  });

  it("takes one decimal mark per number, and writes the zero before it", () => {
    expect(type(",5")).toBe("0,5");
    expect(type("1,2,5")).toBe("1,25");
    expect(type("1,5+,5")).toBe("1,5+0,5");
  });

  it("replaces a lone zero, not one inside a number", () => {
    expect(type("05")).toBe("5");
    expect(type("10+07")).toBe("10+7");
    expect(type("100")).toBe("100");
  });

  it("deletes a digit together with the grouping space after it", () => {
    expect(type("<", "1 ")).toBe("");
    expect(type("<", "31 240")).toBe("3 124");
    expect(type("<")).toBe("");
  });

  it("groups thousands as they are typed, and leaves decimals alone", () => {
    expect(type("1234567")).toBe("1 234 567");
    expect(type("<", "1 900")).toBe("190");
    expect(type("1000,1234")).toBe("1 000,1234");
  });

  it("works at the caret and over a selection", () => {
    expect(pressKey("1234", 2, 2, keyOf("9"))).toEqual({ text: "12 934", caret: 4 });
    expect(pressKey("1234", 0, 4, keyOf("9"))).toEqual({ text: "9", caret: 1 });
    expect(pressKey("1234", 1, 3, keyOf("<"))).toEqual({ text: "14", caret: 1 });
    expect(pressKey("1234", 2, 2, { type: "clear" })).toEqual({ text: "", caret: 0 });
  });
});
