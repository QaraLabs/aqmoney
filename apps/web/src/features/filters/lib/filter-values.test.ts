import { expect, it } from "vite-plus/test";

import {
  categoryTick,
  categoryTree,
  matchingRows,
  pressAccount,
  pressCategory,
  toggleCategory,
  toggleValue,
} from "./filter-values.ts";

const tag = (id: string, parent: string | null = null) => ({ id, parent, title: id });
const tags = [
  tag("transport"),
  tag("food"),
  tag("groceries", "food"),
  tag("coffee", "food"),
  tag("restaurants", "food"),
];
const food = tags[1]!;
const coffee = tags[3]!;

it("adds a value, takes it out again, and leaves nothing rather than an empty list", () => {
  expect(toggleValue(undefined, "a")).toEqual(["a"]);
  expect(toggleValue(["a", "b"], "a")).toEqual(["b"]);
  expect(toggleValue(["a"], "a")).toBeUndefined();
});

it("ticks a category's subcategories with it", () => {
  expect(categoryTick(food, ["food"], tags)).toBe("on");
  expect(categoryTick(coffee, ["food"], tags)).toBe("on");
  expect(categoryTick(coffee, [], tags)).toBe("off");
});

it("marks a category mixed while only its subcategories are picked, even all of them", () => {
  expect(categoryTick(food, ["coffee"], tags)).toBe("mixed");
  expect(categoryTick(food, ["groceries", "coffee", "restaurants"], tags)).toBe("mixed");
  expect(categoryTick(food, ["transport"], tags)).toBe("off");
});

it("replaces picked subcategories with their category when it is ticked", () => {
  expect(toggleCategory(food, ["coffee", "transport"], tags)).toEqual(["transport", "food"]);
});

it("unticks a category with its subcategories", () => {
  expect(toggleCategory(food, ["food", "transport"], tags)).toEqual(["transport"]);
  expect(toggleCategory(food, ["food"], tags)).toBeUndefined();
});

it("leaves the other subcategories picked when one of a ticked category is unticked", () => {
  expect(toggleCategory(coffee, ["transport", "food"], tags)).toEqual([
    "transport",
    "groceries",
    "restaurants",
  ]);
});

it("ticks and unticks a subcategory on its own", () => {
  expect(toggleCategory(coffee, undefined, tags)).toEqual(["coffee"]);
  expect(toggleCategory(coffee, ["coffee"], tags)).toBeUndefined();
});

it("lists categories by name, each followed by its subcategories", () => {
  expect(categoryTree(tags, "en").map((t) => t.id)).toEqual([
    "food",
    "coffee",
    "groceries",
    "restaurants",
    "transport",
  ]);
});

it("lists a subcategory whose category is gone on its own", () => {
  expect(categoryTree([tag("pets", "gone"), tag("food")], "en").map((t) => t.id)).toEqual([
    "food",
    "pets",
  ]);
});

const rows = categoryTree(tags, "en").map((t) => ({
  value: t.id,
  label: t.title,
  parent: t.parent ?? undefined,
}));
const shown = (query: string, limit?: number) =>
  matchingRows(rows, query, limit).map((r) => r.value);

it("keeps a matching subcategory under its category", () => {
  expect(shown("COF")).toEqual(["food", "coffee"]);
});

it("keeps the subcategories of a matching category", () => {
  expect(shown("food")).toEqual(["food", "coffee", "groceries", "restaurants"]);
});

it("lists every row for no text, up to the limit", () => {
  expect(shown("  ")).toHaveLength(5);
  expect(shown("", 2)).toEqual(["food", "coffee"]);
});

it("keeps an account on one list: included or left out, never both", () => {
  expect(pressAccount(["a"], { accounts: ["a", "b"] }, true)).toEqual({
    excludeAccounts: ["a"],
    accounts: ["b"],
  });
  expect(pressAccount(["a"], { excludeAccounts: ["a"] }, false)).toEqual({
    accounts: ["a"],
    excludeAccounts: undefined,
  });
});

it("picks every currency of a joined account together, the rest of a half-picked one first", () => {
  const card = ["kzt", "usd"];
  expect(pressAccount(card, { accounts: ["b", "usd"] }, false).accounts).toEqual([
    "b",
    "usd",
    "kzt",
  ]);
  expect(pressAccount(card, { accounts: ["b", "usd", "kzt"] }, false).accounts).toEqual(["b"]);
});

it("takes a category's included subcategories off when it is left out", () => {
  expect(pressCategory(food, { categories: ["coffee", "transport"] }, tags, true)).toEqual({
    excludeCategories: ["food"],
    categories: ["transport"],
  });
});

it("takes a category off the ones left out when one of its subcategories is included", () => {
  expect(pressCategory(coffee, { excludeCategories: ["food"] }, tags, false)).toEqual({
    categories: ["coffee"],
    excludeCategories: undefined,
  });
});

it("leaves one subcategory out of an included category", () => {
  expect(pressCategory(coffee, { categories: ["food"] }, tags, true)).toEqual({
    excludeCategories: ["coffee"],
    categories: ["food"],
  });
});
