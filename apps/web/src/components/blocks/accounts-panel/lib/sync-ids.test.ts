import { describe, expect, it } from "vite-plus/test";

import { parseSyncIds } from "./sync-ids.ts";

describe("parseSyncIds", () => {
  it("takes several, once each, and refuses what is not four digits", () => {
    expect(parseSyncIds(" 1503, 5615 1503 ")).toEqual(["1503", "5615"]);
    expect(parseSyncIds("")).toEqual([]);
    expect(parseSyncIds("150")).toBeUndefined();
    expect(parseSyncIds("KZ22722C000032085615")).toBeUndefined();
  });
});
