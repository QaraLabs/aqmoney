import { expect, it } from "vite-plus/test";

import { wrappedSeasonYear } from "./wrapped-season.ts";

it.each([
  [new Date(2026, 11, 20, 23, 59), undefined],
  [new Date(2026, 11, 21), 2026],
  [new Date(2026, 11, 31, 23, 59), 2026],
  [new Date(2027, 0, 1), 2026],
  [new Date(2027, 0, 14, 23, 59), 2026],
  [new Date(2027, 0, 15), undefined],
  [new Date(2027, 6, 1), undefined],
])("features the right year for %s", (today, year) => {
  expect(wrappedSeasonYear(today)).toBe(year);
});
