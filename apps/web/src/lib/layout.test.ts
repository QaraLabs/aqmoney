import { describe, expect, it } from "vite-plus/test";

import { arrange, moved, phoneBar } from "./layout.ts";

describe("layout", () => {
  it("keeps the saved order, drops unknown ids and appends new ones", () => {
    expect(arrange(["c", "gone", "a", "c"], ["a", "b", "c"])).toEqual(["c", "a", "b"]);
  });

  it("keeps the designed phone bar until the reader reorders the menu", () => {
    expect(phoneBar([])).toEqual(["overview", "transactions", "analytics", "savings"]);
    expect(phoneBar(["trends"])).toEqual(["trends", "overview", "transactions", "plan"]);
  });

  it("moves an item one step and stops at the ends", () => {
    expect(moved(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moved(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
  });
});
