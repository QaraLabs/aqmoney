import { expect, it } from "vite-plus/test";

import { overspent, scaleTicks } from "./chart.ts";

const at = (day: number, spent: number, income: number) => ({ day, spent, income });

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

it("finds where spending runs above income, from crossing to crossing", () => {
  expect(overspent([at(1, 10, 0), at(2, 20, 0), at(3, 20, 40)])).toEqual([
    [
      { x: 1, y: 10 },
      { x: 2, y: 20 },
      { x: 2.5, y: 20 },
    ],
  ]);
  expect(overspent([at(1, 0, 10), at(2, 20, 10)])).toEqual([
    [
      { x: 1.5, y: 10 },
      { x: 2, y: 20 },
    ],
  ]);
  expect(overspent([at(1, 0, 0), at(2, 5, 9)])).toEqual([]);
});
