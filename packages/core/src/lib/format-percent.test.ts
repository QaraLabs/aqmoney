import { describe, expect, it } from "vite-plus/test";

import { formatChange, formatPercent } from "./format-percent.ts";

describe("formatPercent", () => {
  it("writes a negative share with the typographic minus in both languages", () => {
    expect(formatPercent(-0.24, "en")).toBe("−24%");
    expect(formatPercent(-0.24, "ru")).toBe("−24 %");
    expect(formatPercent(0.24, "en")).toBe("24%");
  });
});

describe("formatChange", () => {
  it("signs a change with + or the typographic minus", () => {
    expect(formatChange(0.04, "en")).toBe("+4%");
    expect(formatChange(-0.86, "en")).toBe("−86%");
    expect(formatChange(0.001, "en")).toBe("0%");
  });

  it("keeps fractions of a percent when asked", () => {
    expect(formatChange(0.0254, "en", 1)).toBe("+2.5%");
    expect(formatChange(-0.0254, "ru", 1)).toBe("−2,5\u00a0%");
    expect(formatChange(0.0004, "en", 1)).toBe("0%");
  });
});
