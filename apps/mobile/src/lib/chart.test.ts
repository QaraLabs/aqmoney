import { expect, it } from "vite-plus/test";

import { scaleTicks } from "./chart.ts";

it("keeps a chart's scale to a few round figures", () => {
  expect(scaleTicks(0)).toEqual([0]);
  expect(scaleTicks(873_000)).toEqual([0, 250_000, 500_000, 750_000]);
  expect(scaleTicks(100)).toEqual([0, 25, 50, 75, 100]);
  expect(scaleTicks(320)).toEqual([0, 100, 200, 300]);
  expect(scaleTicks(5_300_000, 2_900_000)).toEqual([
    3_000_000, 3_500_000, 4_000_000, 4_500_000, 5_000_000,
  ]);
  expect(scaleTicks(-40, -260)).toEqual([-250, -200, -150, -100, -50]);
});
