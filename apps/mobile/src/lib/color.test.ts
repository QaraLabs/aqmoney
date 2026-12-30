import { describe, expect, it } from "vite-plus/test";

import { alpha, resolveColor } from "./color.ts";
import type { CssPalette } from "./color.ts";

const palette: CssPalette = {
  variables: { card: "#ffffff", "chart-2": "#7c7c7d" },
  categoryLightness: [0, 0.65],
};
/** As `packages/core/src/lib/category.ts` writes a category's own colour. */
const own = (color: string) =>
  `oklch(from ${color} clamp(var(--category-l-min), l, var(--category-l-max)) c h)`;

describe("resolveColor", () => {
  it("reads a variable of the palette, and says which one is missing", () => {
    expect(resolveColor("var(--chart-2)", palette)).toBe("#7c7c7d");
    expect(() => resolveColor("var(--nothing)", palette)).toThrow("var(--nothing)");
  });

  it("darkens a category's colour only when it is too light for the theme", () => {
    expect(resolveColor(own("rgb(47, 120, 196)"), palette)).toBe("#2f78c4");
    const yellow = resolveColor(own("rgb(255, 230, 0)"), palette);
    expect(yellow).not.toBe("#ffe600");
    expect(resolveColor(own(yellow), palette)).toBe(yellow);
  });

  it("mixes a tint into the surface", () => {
    expect(resolveColor("color-mix(in oklab, #000000 100%, var(--card))", palette)).toBe("#000000");
    expect(resolveColor("color-mix(in oklab, #000000 0%, var(--card))", palette)).toBe("#ffffff");
  });

  it("writes an opacity after the colour", () => {
    expect(alpha("#ffffff", 0.5)).toBe("#ffffff80");
  });
});
