import { describe, expect, it } from "vite-plus/test";

import { currents, OTHER, OTHER_OWED, ownLanes, spread } from "./currents";
import type { Lane } from "./wealth";

const kzt = (amount: number) => ({ units: amount * 10_000, instrument: 10_543 });
const lane = (key: string, ...values: ReadonlyArray<number>): Lane => ({
  key,
  values: values.map(kzt),
});
const card = lane("card", 300, 200);
const savings = lane("savings", 100, 200);
const loan = lane("loan", 0, -100);

describe("the flow of money between accounts", () => {
  it("gives every lane a thickness of its balance and the moves the same scale", () => {
    const { shapes, ribbons } = currents({
      lanes: [card, savings, loan],
      moves: [{ span: 0, from: "card", to: "savings", value: kzt(100) }],
      height: 320,
      gap: 10,
    });
    const size = (key: string, i: number) => {
      const edge = shapes.find((s) => s.key === key)?.edges[i];
      return edge ? edge.bottom - edge.top : null;
    };
    // 400 over the baseline at most and 100 under it, in 300 px
    expect([size("card", 0), size("card", 1), size("savings", 1), size("loan", 1)]).toEqual([
      180, 120, 120, 60,
    ]);
    expect(ribbons).toMatchObject([{ thickness: 60 }]);
    expect(shapes.every((s) => s.edges.every((e) => e.top >= 0 && e.bottom <= 320))).toBe(true);
    expect(shapes.map((s) => s.owed)).toEqual([false, false, true]);
  });

  it("gathers the small lanes, what is owed apart, and never only one", () => {
    const small = [lane("a", 5, 5), lane("b", 4, 4), lane("c", 3, 3)];
    const owed = [lane("x", -9, -9), lane("y", -8, -8), lane("z", -7, -7), lane("w", -6, -6)];
    const of = ownLanes([card, savings, ...small, ...owed], 2);
    expect(["card", "savings", "a", "c", "x", "z"].map(of)).toEqual([
      "card",
      "savings",
      OTHER,
      OTHER,
      "x",
      OTHER_OWED,
    ]);
    expect(ownLanes([card, savings, lane("a", 5, 5)], 2)("a")).toBe("a");
  });

  it("moves crowded labels apart without leaving the plot", () => {
    expect(spread([10, 12, 90], 16, 100)).toEqual([10, 26, 90]);
    expect(spread([90, 95, 99], 16, 100)).toEqual([68, 84, 100]);
  });
});
