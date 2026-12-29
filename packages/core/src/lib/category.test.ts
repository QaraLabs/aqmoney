import { describe, expect, it } from "vite-plus/test";

import { buildTag } from "#/shared/api/zenmoney/tags.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";

import {
  CATEGORY_PALETTE_SIZE,
  categoryColor,
  packTagColor,
  paletteIndex,
  tagColor,
  tagRgb,
} from "./category.ts";

describe("tagColor", () => {
  it("reads the RGB of a packed ZenMoney colour and ignores the top byte", () => {
    expect(tagColor(0xff_2e_7d_32)).toBe("rgb(46 125 50)");
    expect(tagColor(0x80_15_65_c0)).toBe("rgb(21 101 192)");
    expect(tagColor(0x15_65_c0)).toBe("rgb(21 101 192)");
    // the same colour written as a signed 32-bit int
    expect(tagColor(0xff_2e_7d_32 | 0)).toBe("rgb(46 125 50)");
  });

  it("has no colour for a tag without one", () => {
    expect(tagColor(null)).toBeUndefined();
    expect(tagColor(1.5)).toBeUndefined();
  });
});

describe("packTagColor", () => {
  it("writes an opaque ARGB as ZenMoney does and reads back the same RGB", () => {
    expect(packTagColor(0xe0_a1_3a)).toBe(0xff_e0_a1_3a);
    expect(tagRgb(packTagColor(0x4c_c3_8a))).toBe(0x4c_c3_8a);
    // a colour another client wrote as a signed int, or without alpha, is the same colour
    expect(tagRgb(0xff_e0_a1_3a | 0)).toBe(0xe0_a1_3a);
    expect(tagRgb(0xe0_a1_3a)).toBe(0xe0_a1_3a);
    expect(tagRgb(null)).toBeNull();
  });
});

const tag = (id: string, color: number | null, parent: string | null = null): Tag => ({
  ...buildTag({ title: id, parent }, { user: 1, id, now: 0 }),
  color,
});

describe("categoryColor", () => {
  it("uses the category's own colour, then its parent's", () => {
    const food = tag("food", 0xff_e8_a3_3d);
    const cafe = tag("cafe", null, "food");
    const bakery = tag("bakery", 0xff_11_22_33, "food");
    const byId = new Map([food, cafe, bakery].map((t) => [t.id, t]));
    expect(categoryColor(cafe, byId)).toContain("from rgb(232 163 61) ");
    expect(categoryColor(bakery, byId)).toContain("from rgb(17 34 51) ");
  });

  it("falls back to a palette token chosen by the top-level category", () => {
    const gifts = tag("20000000-0000-4000-8000-00000000000b", null);
    const flowers = tag("flowers", null, gifts.id);
    const byId = new Map([gifts, flowers].map((t) => [t.id, t]));
    const color = categoryColor(gifts, byId);
    expect(color).toMatch(/^var\(--category-[1-8]\)$/);
    expect(categoryColor(flowers, byId)).toBe(color);
  });

  it("spreads ids over the whole palette, the same way every time", () => {
    const slots = new Set(Array.from({ length: 64 }, (_, i) => paletteIndex(`tag-${i}`)));
    expect(slots.size).toBe(CATEGORY_PALETTE_SIZE);
    expect(paletteIndex("tag-1")).toBe(paletteIndex("tag-1"));
  });
});
