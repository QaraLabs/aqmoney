import { expect, it } from "vite-plus/test";

import { returnToSchema } from "./return-to";

it("keeps app paths and drops anything that could leave the app", () => {
  expect(returnToSchema.parse("/transactions?account=a")).toBe("/transactions?account=a");
  expect(returnToSchema.parse("//evil.example")).toBeUndefined();
  expect(returnToSchema.parse(String.raw`/\evil.example`)).toBeUndefined();
  expect(returnToSchema.parse("https://evil.example")).toBeUndefined();
  expect(returnToSchema.parse(42)).toBeUndefined();
});
