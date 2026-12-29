import { describe, expect, it } from "vite-plus/test";

import { toUnits } from "@aqmoney/core/lib/money.ts";
import { monthSchema, shiftMonth } from "@aqmoney/core/lib/month.ts";

import { lineTrends, patternOf } from "./line-trends.ts";

const KZT = 10_543;
const kzt = (amount: number) => ({ units: toUnits(amount), instrument: KZT });
const JUN = monthSchema.parse("2026-06");

// only what lineTrends reads: each month's groups by key and total
function months(lines: Record<string, ReadonlyArray<number>>) {
  const count = Math.max(...Object.values(lines).map((v) => v.length));
  return Array.from({ length: count }, (_, i) => {
    const groups = Object.entries(lines)
      .filter(([, values]) => (values[i] ?? 0) !== 0)
      .map(([key, values]) => ({ key, total: kzt(values[i] ?? 0) }));
    return {
      month: shiftMonth(JUN, i - count + 1),
      total: kzt(0),
      groups,
    };
  });
}

describe("patternOf", () => {
  it("tells a trend from noise and from a flat line", () => {
    expect(patternOf([100, 120, 140, 160, 180, 200])).toBe("growing");
    expect(patternOf([200, 180, 170, 140, 120, 100])).toBe("falling");
    expect(patternOf([100, 300, 50, 250, 80, 280])).toBe("volatile");
    expect(patternOf([100, 102, 98, 101, 99, 100])).toBe("steady");
  });
});

describe("lineTrends", () => {
  const data = months({
    rent: [300, 300, 300, 300, 300, 300],
    food: [100, 120, 140, 160, 180, 200],
    taxi: [200, 180, 170, 140, 120, 0],
  });

  // May's totals, what June is compared with by default
  const may = new Map([
    ["rent", kzt(300)],
    ["food", kzt(180)],
    ["taxi", kzt(120)],
  ]);

  it("lists every line of the six months, by pattern, with its change from what it is compared with", () => {
    const trends = lineTrends(data, JUN, may);
    expect(trends.map((t) => [t.group.key, t.pattern, t.delta.units])).toEqual([
      ["food", "growing", toUnits(20)],
      ["taxi", "falling", toUnits(-120)],
      ["rent", "steady", 0],
    ]);
    expect(trends[1]?.series.at(-1)).toEqual(kzt(0));
    expect(trends[1]?.change).toBe(-1);
  });

  it("takes the change from the totals compared with, whatever the months before", () => {
    const typical = new Map([["food", kzt(160)]]);
    const trends = lineTrends(data, JUN, typical);
    expect(trends.find((t) => t.group.key === "food")?.delta).toEqual(kzt(40));
    // a line missing there had nothing to compare with
    expect(trends.find((t) => t.group.key === "rent")?.change).toBeNull();
  });

  it("ignores the months after the chosen one", () => {
    const trends = lineTrends(data, shiftMonth(JUN, -1), new Map());
    expect(trends.find((t) => t.group.key === "taxi")?.series).toHaveLength(5);
  });
});
