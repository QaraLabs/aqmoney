import { expect, it } from "vite-plus/test";

import { overspent } from "./overspent.ts";

const at = (day: number, spent: number, income: number) => ({ day, spent, income });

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
