import { describe, expect, it } from "vite-plus/test";

import { arrange, moved, phoneBar, shownScreens } from "./layout.ts";

describe("layout", () => {
  it("keeps the saved order, drops unknown ids and appends new ones", () => {
    expect(arrange(["c", "gone", "a", "c"], ["a", "b", "c"])).toEqual(["c", "a", "b"]);
  });

  it("keeps the designed phone bar until the reader reorders the menu", () => {
    expect(phoneBar([], [])).toEqual(["overview", "transactions", "networth"]);
    expect(phoneBar(["analytics"], [])).toEqual(["analytics", "overview", "transactions"]);
  });

  it("leaves an experimental screen out until it is on, in the menu and the phone bar", () => {
    const saved = ["projections", "budget"];
    expect(shownScreens(saved, [])).not.toContain("projections");
    expect(shownScreens(saved, ["projections"])[0]).toBe("projections");
    expect(phoneBar(saved, [])).toEqual(["budget", "overview", "transactions"]);
    expect(phoneBar(saved, ["projections"])).toEqual(["projections", "budget", "overview"]);
  });

  it("moves an item one step and stops at the ends", () => {
    expect(moved(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moved(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
  });
});
