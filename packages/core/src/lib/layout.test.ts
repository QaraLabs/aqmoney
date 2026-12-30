import { describe, expect, it } from "vite-plus/test";

import { arrange, moved, shownScreens } from "./layout.ts";

describe("layout", () => {
  it("keeps the saved order, drops unknown ids and appends new ones", () => {
    expect(arrange(["c", "gone", "a", "c"], ["a", "b", "c"])).toEqual(["c", "a", "b"]);
  });

  it("leaves an experimental screen out until it is on", () => {
    const saved = ["projections", "budget"];
    expect(shownScreens(saved, [])).not.toContain("projections");
    expect(shownScreens(saved, ["projections"])[0]).toBe("projections");
  });

  it("moves an item one step and stops at the ends", () => {
    expect(moved(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moved(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
  });
});
