import { describe, expect, it } from "vite-plus/test";

import { activeFilters, flagOn, listFilter, setFlag, withoutPanelFilters } from "./filters.ts";

describe("the filter panel", () => {
  it("counts each key it sets once, and nothing it does not set", () => {
    expect(activeFilters("type:expense type:income account:Kaspi is:refund")).toBe(3);
    expect(activeFilters("coffee amount:>500 -type:debt")).toBe(0);
  });

  it("shows a typed value as the ledger spells it, once", () => {
    expect(listFilter("account:kaspi account:KASPI account:Cash", "account", ["Kaspi"])).toEqual([
      "Kaspi",
      "Cash",
    ]);
  });

  it("turns one value on and off, keeping the key's others", () => {
    expect(flagOn("coffee IS:Refund", "is", "refund")).toBe(true);
    expect(setFlag("coffee", "has", "receipt", true)).toBe("coffee has:receipt");
    expect(setFlag("is:refund is:deleted", "is", "refund", false)).toBe("is:deleted");
  });

  it("clears only what it sets", () => {
    expect(withoutPanelFilters("coffee type:expense amount:>500 -payee:Wolt has:receipt")).toBe(
      "coffee amount:>500 -payee:Wolt",
    );
  });
});
