import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import { buildTag } from "#/shared/api/zenmoney/tags.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";

import { categoryPath, categoryTree, tagUsage } from "./tree.ts";

const tag = (id: string, title: string, parent: string | null = null): Tag =>
  buildTag({ title, parent }, { user: 1, id, now: 0 });

describe("categoryTree", () => {
  it("nests subcategories under their parent, both by name", () => {
    const tags = [
      tag("t", "Transport"),
      tag("c", "Coffee", "f"),
      tag("f", "Food"),
      tag("g", "Groceries", "f"),
      tag("x", "Taxi", "t"),
    ];
    expect(categoryTree(tags, "en").map((n) => [n.tag.id, n.children.map((c) => c.id)])).toEqual([
      ["f", ["c", "g"]],
      ["t", ["x"]],
    ]);
  });

  it("puts a subcategory whose parent is gone at the top", () => {
    const tags = [tag("f", "Food"), tag("o", "Orphan", "missing")];
    expect(categoryTree(tags, "en").map((n) => [n.tag.id, n.children.length])).toEqual([
      ["f", 0],
      ["o", 0],
    ]);
  });

  it("keeps every demo category exactly once", () => {
    const tags = demoDiff(new Date(2026, 10, 18)).tag ?? [];
    const tree = categoryTree(tags, "en");
    const ids = tree.flatMap((n) => [n.tag.id, ...n.children.map((c) => c.id)]);
    expect(ids.sort()).toEqual(tags.map((t) => t.id).sort());
  });
});

describe("tagUsage", () => {
  it("counts live transactions per tag, each tag once per transaction", () => {
    const transactions = demoDiff(new Date(2026, 10, 18)).transaction ?? [];
    const usage = tagUsage(transactions);
    const T = demoIds.tag;
    expect(usage.get(T.groceries)).toBe(
      transactions.filter((t) => !t.deleted && t.tag?.includes(T.groceries)).length,
    );
    const [first] = transactions;
    if (!first) {
      throw new Error("fixture has transactions");
    }
    const twice = { ...first, tag: [T.coffee, T.coffee, T.leisure] };
    const usageOfOne = tagUsage([twice, { ...twice, id: "gone", deleted: true }]);
    expect([...usageOfOne]).toEqual([
      [T.coffee, 1],
      [T.leisure, 1],
    ]);
  });
});

describe("categoryPath", () => {
  it("names a subcategory with its parent", () => {
    const food = tag("f", "Food");
    const coffee = tag("c", "Coffee", "f");
    const byId = new Map([food, coffee].map((t) => [t.id, t]));
    expect(categoryPath(coffee, byId)).toBe("Food › Coffee");
    expect(categoryPath(food, byId)).toBe("Food");
  });
});
