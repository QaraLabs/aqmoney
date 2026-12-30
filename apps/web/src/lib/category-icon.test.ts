import { IoCar, IoCarSport } from "react-icons/io5";
import { describe, expect, it } from "vite-plus/test";

import { CATEGORY_ICON_IDS } from "@aqmoney/core/lib/category-icon.ts";
import { buildTag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";

import { categoryGlyph, categoryIcon } from "./category-icon";

const tag = (id: string, icon: string | null, parent: string | null = null): Tag => ({
  ...buildTag({ title: id, parent }, { user: 1, id, now: 0 }),
  icon,
});

describe("categoryIcon", () => {
  it("has nothing for an unknown id or a category without an icon", () => {
    expect(categoryIcon("0000_nothing")).toBeUndefined();
    expect(categoryIcon("constructor")).toBeUndefined();
    expect(categoryIcon(null)).toBeUndefined();
  });

  it("offers each glyph once", () => {
    const glyphs = CATEGORY_ICON_IDS.map(categoryIcon);
    expect(new Set(glyphs).size).toBe(glyphs.length);
  });
});

describe("categoryGlyph", () => {
  it("reads the category's own icon", () => {
    const taxi = tag("taxi", "3004_taxi");
    expect(categoryGlyph(taxi, new Map([[taxi.id, taxi]]))).toBe(IoCarSport);
  });

  it("uses the parent's icon for a subcategory without its own", () => {
    const parent = tag("car", "3002_cars");
    const child = tag("tyres", null, parent.id);
    const tagsById = new Map([
      [parent.id, parent],
      [child.id, child],
    ]);
    expect(categoryGlyph(child, tagsById)).toBe(IoCar);
  });

  it("has nothing when neither the category nor its parent has a known icon", () => {
    const other = tag("other", "0000_nothing");
    expect(categoryGlyph(other, new Map([[other.id, other]]))).toBeUndefined();
  });
});
