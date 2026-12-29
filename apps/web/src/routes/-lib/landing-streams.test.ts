import { expect, it } from "vite-plus/test";

import { band, silhouette } from "./landing-streams.ts";

/** A path without its figures. */
const shape = (path: string) => path.replaceAll(/[\d.]+/g, "0");

it("draws a band from the first day at one edge to the last at the other", () => {
  expect(band([10, 4], [20, 20])).toBe("M0 10.0L1440 4.0L1440 20.0L0 20.0Z");
});

it("gives a band the same points whatever its amounts, so one path eases into another", () => {
  expect(shape(band([1, 2, 3], [9, 9, 9]))).toBe(shape(band([5, 5, 5], [5, 5, 5])));
});

it("leaves out of a silhouette only the days on which nothing changed", () => {
  expect(silhouette([5, 5, 5, 5, 0], 10)).toBe("M0 10L0 5.0L1080 5.0L1440 10.0L1440 10Z");
});
